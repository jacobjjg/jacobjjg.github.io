import 'dart:async';
import 'dart:ui' as ui;

import 'package:camera/camera.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/ocr/ocr.dart';

/// Lets the screen press the shutter and switch the torch without knowing
/// about the camera plugin. Empty until a camera is running.
class LensCameraHandle {
  Future<Uint8List?> Function()? _take;
  Future<void> Function(bool on)? _torch;

  bool get ready => _take != null;
  Future<Uint8List?> takePicture() async => _take?.call();
  Future<void> setTorch(bool on) async => _torch?.call(on);
}

enum LensCameraProblem { denied, unavailable }

/// The real camera: preview, a throttled stream of frames into [engine], and
/// stills. Releases the camera whenever [active] is false or the app is in
/// the background.
class LensCameraHost extends StatefulWidget {
  const LensCameraHost({
    required this.engine,
    required this.handle,
    required this.active,
    required this.streaming,
    required this.onFrame,
    required this.onProblem,
    super.key,
  });

  final OcrEngine engine;
  final LensCameraHandle handle;

  /// The Lens tab is on screen.
  final bool active;

  /// Feed frames to the recogniser (off while a still is shown).
  final bool streaming;
  final void Function(OcrResult result, ui.Size imageSize) onFrame;
  final void Function(LensCameraProblem? problem) onProblem;

  @override
  State<LensCameraHost> createState() => _LensCameraHostState();
}

class _LensCameraHostState extends State<LensCameraHost> with WidgetsBindingObserver {
  CameraController? _camera;
  bool _starting = false;
  bool _foreground = true;
  bool _busy = false;
  DateTime _lastFrame = DateTime.fromMillisecondsSinceEpoch(0);

  /// About five frames a second reach the recogniser; the preview is untouched.
  static const _minGap = Duration(milliseconds: 200);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.handle
      .._take = _takePicture
      .._torch = _setTorch;
    _sync();
  }

  @override
  void didUpdateWidget(LensCameraHost old) {
    super.didUpdateWidget(old);
    if (old.active != widget.active || old.streaming != widget.streaming) _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _sync();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.handle
      .._take = null
      .._torch = null;
    unawaited(_camera?.dispose());
    _camera = null;
    super.dispose();
  }

  bool get _wanted => widget.active && _foreground;

  Future<void> _sync() async {
    if (!_wanted) {
      final c = _camera;
      _camera = null;
      if (c != null) {
        if (mounted) setState(() {});
        await c.dispose();
      }
      return;
    }
    if (_camera == null) {
      await _start();
    }
    await _syncStream();
  }

  Future<void> _start() async {
    if (_starting) return;
    _starting = true;
    try {
      final cameras = await availableCameras();
      if (cameras.isEmpty) {
        widget.onProblem(LensCameraProblem.unavailable);
        return;
      }
      final back = cameras.firstWhere((c) => c.lensDirection == CameraLensDirection.back, orElse: () => cameras.first);
      final c = CameraController(
        back,
        ResolutionPreset.high,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.bgra8888,
      );
      await c.initialize();
      await c.lockCaptureOrientation(DeviceOrientation.portraitUp);
      if (!mounted || !_wanted) {
        await c.dispose();
        return;
      }
      _camera = c;
      widget.onProblem(null);
      setState(() {});
    } on CameraException catch (e) {
      final denied = e.code.contains('AccessDenied') || e.code.contains('AccessRestricted');
      widget.onProblem(denied ? LensCameraProblem.denied : LensCameraProblem.unavailable);
    } on Object {
      widget.onProblem(LensCameraProblem.unavailable);
    } finally {
      _starting = false;
    }
  }

  Future<void> _syncStream() async {
    final c = _camera;
    if (c == null || !c.value.isInitialized) return;
    try {
      if (widget.streaming && !c.value.isStreamingImages) {
        await c.startImageStream(_onImage);
      } else if (!widget.streaming && c.value.isStreamingImages) {
        await c.stopImageStream();
      }
    } on Object {
      // A stream that will not start leaves Snap working; nothing to show.
    }
  }

  void _onImage(CameraImage image) {
    if (_busy || !widget.streaming || image.planes.isEmpty) return;
    final now = DateTime.now();
    if (now.difference(_lastFrame) < _minGap) return;
    _lastFrame = now;
    _busy = true;
    // The sensor is landscape. When the frame arrives sideways, ask the
    // recogniser to turn it so boxes are relative to the upright preview.
    final sideways = image.width > image.height;
    final upright = sideways
        ? ui.Size(image.height.toDouble(), image.width.toDouble())
        : ui.Size(image.width.toDouble(), image.height.toDouble());
    final plane = image.planes.first;
    widget.engine
        .recognizeFrame(
          bytes: plane.bytes,
          width: image.width,
          height: image.height,
          bytesPerRow: plane.bytesPerRow,
          rotation: sideways ? 90 : 0,
        )
        .then((r) {
          if (r != null && mounted && widget.streaming) widget.onFrame(r, upright);
        })
        .catchError((Object _) {})
        .whenComplete(() => _busy = false);
  }

  Future<Uint8List?> _takePicture() async {
    final c = _camera;
    if (c == null || !c.value.isInitialized || c.value.isTakingPicture) return null;
    try {
      if (c.value.isStreamingImages) await c.stopImageStream();
      final file = await c.takePicture();
      return await file.readAsBytes();
    } on Object {
      return null;
    }
  }

  Future<void> _setTorch(bool on) async {
    try {
      await _camera?.setFlashMode(on ? FlashMode.torch : FlashMode.off);
    } on Object {
      // No torch on this camera.
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = _camera;
    if (c == null || !c.value.isInitialized) return const ColoredBox(color: Colors.black);
    final size = c.value.previewSize ?? const ui.Size(1280, 720);
    // previewSize is in sensor (landscape) terms; the phone is held upright.
    return ClipRect(
      child: FittedBox(
        fit: BoxFit.cover,
        child: SizedBox(width: size.height, height: size.width, child: CameraPreview(c)),
      ),
    );
  }
}
