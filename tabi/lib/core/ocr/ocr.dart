import 'dart:typed_data';
import 'dart:ui' show Rect;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:tabi_vision_ocr/tabi_vision_ocr.dart';

import '../config/settings.dart';

/// A run of recognised text. [box] is normalised 0..1 with a top-left origin,
/// relative to the upright image.
class OcrBlock {
  const OcrBlock({required this.text, required this.box, this.confidence = 1});
  final String text;
  final Rect box;
  final double confidence;

  /// Tall, narrow boxes are vertical Japanese: label them beside the text.
  bool get vertical => box.height > box.width * 2 && text.runes.length >= 2;
}

class OcrResult {
  const OcrResult({required this.blocks, this.elapsedMs = 0});
  final List<OcrBlock> blocks;
  final int elapsedMs;
}

/// On-device text recognition. iOS uses Apple Vision (Japanese needs iOS 16).
abstract interface class OcrEngine {
  /// A still image (JPEG or PNG bytes).
  Future<OcrResult> recognizeImage(Uint8List bytes, {int rotation = 0});

  /// A live camera frame in BGRA. Returns null when the engine is still busy
  /// with the previous frame (frames are dropped, never queued).
  Future<OcrResult?> recognizeFrame({
    required Uint8List bytes,
    required int width,
    required int height,
    required int bytesPerRow,
    int rotation = 0,
  });
}

class VisionOcrEngine implements OcrEngine {
  const VisionOcrEngine([this._plugin = const TabiVisionOcr()]);
  final TabiVisionOcr _plugin;

  static OcrResult _map(VisionOcrResult r) => OcrResult(
    elapsedMs: r.elapsedMs,
    blocks: [
      for (final b in r.blocks)
        if (b.text.trim().isNotEmpty)
          OcrBlock(text: b.text.trim(), box: Rect.fromLTWH(b.x, b.y, b.w, b.h), confidence: b.confidence),
    ],
  );

  @override
  Future<OcrResult> recognizeImage(Uint8List bytes, {int rotation = 0}) async =>
      _map((await _plugin.recognizeEncoded(bytes, orientation: rotation))!);

  @override
  Future<OcrResult?> recognizeFrame({
    required Uint8List bytes,
    required int width,
    required int height,
    required int bytesPerRow,
    int rotation = 0,
  }) async {
    final r = await _plugin.recognizeBgra(
      bytes: bytes,
      width: width,
      height: height,
      bytesPerRow: bytesPerRow,
      orientation: rotation,
      minTextHeight: 0.015,
    );
    return r == null ? null : _map(r);
  }
}

/// Demo and tests: the text in the sample street scene.
class FakeOcrEngine implements OcrEngine {
  const FakeOcrEngine();

  static const scene = OcrResult(
    elapsedMs: 180,
    blocks: [
      OcrBlock(text: 'ラーメン', box: Rect.fromLTWH(0.13, 0.22, 0.20, 0.06)),
      OcrBlock(text: '出口', box: Rect.fromLTWH(0.52, 0.20, 0.22, 0.08)),
      OcrBlock(text: '¥980(税込)', box: Rect.fromLTWH(0.08, 0.56, 0.30, 0.06)),
      OcrBlock(text: '餃子 450円', box: Rect.fromLTWH(0.50, 0.55, 0.38, 0.05)),
      OcrBlock(text: 'ビール 600円', box: Rect.fromLTWH(0.50, 0.63, 0.38, 0.05)),
    ],
  );

  @override
  Future<OcrResult> recognizeImage(Uint8List bytes, {int rotation = 0}) async => scene;

  @override
  Future<OcrResult?> recognizeFrame({
    required Uint8List bytes,
    required int width,
    required int height,
    required int bytesPerRow,
    int rotation = 0,
  }) async => scene;
}

final ocrEngineProvider = Provider<OcrEngine>(
  (ref) => ref.watch(demoModeProvider) ? const FakeOcrEngine() : const VisionOcrEngine(),
);
