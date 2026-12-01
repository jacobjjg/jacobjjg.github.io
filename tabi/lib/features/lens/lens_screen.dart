import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../core/config/settings.dart';
import '../../core/design/widgets.dart';
import '../../core/ocr/ocr.dart';
import '../../core/providers.dart';
import 'lens_camera.dart';
import 'lens_controller.dart';
import 'lens_models.dart';
import 'lens_overlay.dart';
import 'lens_panels.dart';

/// Picks a photo from the library. Null when the traveller cancels.
final lensGalleryProvider = Provider<Future<Uint8List?> Function()>((ref) {
  return () async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2400, maxHeight: 2400);
    return file?.readAsBytes();
  };
});

/// Camera translator: instant on-device overlay, optional AI "Enhance", a
/// dish list with an order card for menus, and price badges in your currency.
class LensScreen extends ConsumerStatefulWidget {
  const LensScreen({this.initialMode, super.key});
  final String? initialMode;

  @override
  ConsumerState<LensScreen> createState() => _LensScreenState();
}

class _LensScreenState extends ConsumerState<LensScreen> {
  final LensCameraHandle _camera = LensCameraHandle();
  GoRouter? _router;
  bool _active = true;
  bool _torch = false;
  LensCameraProblem? _problem;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (widget.initialMode != null) ref.read(lensProvider.notifier).setMode(LensMode.parse(widget.initialMode));
      _feedDemo();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final router = GoRouter.maybeOf(context);
    if (router != _router) {
      _router?.routerDelegate.removeListener(_onRoute);
      _router = router;
      router?.routerDelegate.addListener(_onRoute);
      _active = _isActive();
    }
  }

  @override
  void didUpdateWidget(LensScreen old) {
    super.didUpdateWidget(old);
    if (widget.initialMode != null && widget.initialMode != old.initialMode) {
      final mode = LensMode.parse(widget.initialMode);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        ref.read(lensProvider.notifier).setMode(mode);
        _feedDemo();
      });
    }
  }

  @override
  void dispose() {
    _router?.routerDelegate.removeListener(_onRoute);
    super.dispose();
  }

  /// The camera only runs while this tab is the page on top.
  bool _isActive() {
    final config = _router?.routerDelegate.currentConfiguration;
    if (config == null || config.isEmpty) return true;
    return config.last.matchedLocation == '/lens';
  }

  void _onRoute() {
    final now = _isActive();
    if (now == _active || !mounted) return;
    setState(() {
      _active = now;
      if (!now) _torch = false;
    });
  }

  bool get _demo => ref.read(demoModeProvider);

  /// Demo mode has no camera: hand the painted scene's text to the controller
  /// as if a frame had just been read (twice, so it counts as steady).
  void _feedDemo() {
    if (!_demo) return;
    final c = ref.read(lensProvider.notifier);
    c.onFrame(FakeOcrEngine.scene);
    c.onFrame(FakeOcrEngine.scene);
  }

  void _setMode(LensMode mode) {
    HapticFeedback.selectionClick();
    ref.read(lensProvider.notifier).setMode(mode);
    _feedDemo();
  }

  Future<void> _shutter() async {
    final c = ref.read(lensProvider.notifier);
    final mode = ref.read(lensProvider).mode;
    unawaited(HapticFeedback.mediumImpact());
    if (mode.continuous) c.setMode(LensMode.snap);
    if (_demo) {
      await c.capture(null);
      return;
    }
    final bytes = await _camera.takePicture();
    if (bytes == null) {
      if (mounted) showTabiSnack(context, 'The camera is not ready yet.');
      return;
    }
    await c.capture(bytes);
  }

  Future<void> _gallery() async {
    final c = ref.read(lensProvider.notifier);
    try {
      final bytes = await ref.read(lensGalleryProvider)();
      if (bytes == null) return;
      if (ref.read(lensProvider).mode.continuous) c.setMode(LensMode.snap);
      await c.capture(bytes);
    } on Object {
      if (mounted) showTabiSnack(context, 'Could not open that photo.');
    }
  }

  /// Enhance uploads the photo, so the first use asks.
  Future<void> _enhance() async {
    final c = ref.read(lensProvider.notifier);
    if (!c.cloudAllowed) {
      final ok = await _askConsent();
      if (!ok) return;
    }
    await c.enhance();
  }

  Future<bool> _askConsent() async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (sheetContext) {
        final t = sheetContext.tokens;
        return ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 16),
          children: [
            Text('Send to OpenAI to translate?', style: TabiText.title(t, size: 20)),
            const SizedBox(height: 6),
            Text(
              'Common signs are translated on this phone. For everything else, Lens sends the text it reads, and '
              'photos you choose to enhance, to OpenAI using your own key. Photos are not kept by this app.',
              style: TabiText.body(t, size: 15),
            ),
            const SizedBox(height: 14),
            TabiButton(
              label: 'Allow',
              kind: TabiButtonKind.primary,
              expand: true,
              onPressed: () => Navigator.of(sheetContext).pop('allow'),
            ),
            const SizedBox(height: 8),
            TabiButton(
              label: 'Allow, and enhance every photo',
              expand: true,
              onPressed: () => Navigator.of(sheetContext).pop('always'),
            ),
            const SizedBox(height: 8),
            TabiButton(
              label: 'Not now',
              kind: TabiButtonKind.ghost,
              expand: true,
              onPressed: () => Navigator.of(sheetContext).pop(),
            ),
          ],
        );
      },
    );
    if (choice == null) return false;
    await ref.read(settingsProvider.notifier).update({
      'consentPhoto': true,
      if (choice == 'always') 'lensAutoEnhance': true,
    });
    return true;
  }

  void _addPage() {
    ref.read(lensProvider.notifier).retake();
    _feedDemo();
  }

  void _toggleTorch() {
    setState(() => _torch = !_torch);
    unawaited(_camera.setTorch(_torch));
  }

  void _tapBox(LensBox box) {
    final c = ref.read(lensProvider.notifier);
    if (ref.read(lensProvider).mode == LensMode.prices && box.price != null) {
      HapticFeedback.selectionClick();
      c.addToBasket(box);
      return;
    }
    c.select(box.id);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final s = ref.watch(lensProvider);
    final c = ref.read(lensProvider.notifier);
    final demo = ref.watch(demoModeProvider);
    final consent = ref.watch(settingsProvider.select((x) => x.consentPhoto));
    final online = ref.watch(isOnlineProvider);
    final home = ref.watch(homePriceProvider);
    final lens = t.roundel(TabiSection.lens);

    ref.listen(lensProvider.select((x) => x.frozen), (was, now) {
      // Back from a still: demo mode needs its "frame" again.
      if (was == true && now == false) _feedDemo();
    });

    final cloudOn = demo || (consent && online);
    final Widget viewfinder;
    if (s.frozen && s.still != null) {
      viewfinder = Image.memory(s.still!, fit: BoxFit.cover, gaplessPlayback: true);
    } else if (s.frozen && !demo) {
      viewfinder = const ColoredBox(color: Color(0xFF14110F));
    } else if (demo) {
      viewfinder = const DemoStreetScene();
    } else if (_problem != null) {
      viewfinder = _CameraProblem(problem: _problem!, onGallery: _gallery);
    } else {
      viewfinder = const SizedBox.expand();
    }

    final Widget? panel = s.frozen
        ? ResultPanel(onEnhance: _enhance, onAddPage: _addPage)
        : s.selected != null
        ? SelectedBoxCard(box: s.selected!)
        : s.mode == LensMode.prices
        ? const BasketBar()
        : null;

    return ColoredBox(
      color: Colors.black,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (!demo)
            Offstage(
              offstage: s.frozen,
              child: LensCameraHost(
                engine: ref.watch(ocrEngineProvider),
                handle: _camera,
                active: _active,
                streaming: _active && !s.frozen && s.mode.continuous,
                onFrame: (result, size) => c.onFrame(result, imageSize: size),
                onProblem: (p) {
                  if (mounted && p != _problem) setState(() => _problem = p);
                },
              ),
            ),
          viewfinder,
          if (s.mode == LensMode.menu && !s.frozen) const _MenuGuide(),
          LensOverlay(
            boxes: s.boxes,
            mode: s.mode,
            imageSize: s.imageSize,
            selectedId: s.selectedId,
            priceLabel: home,
            onTap: _tapBox,
          ),
          // Top bar.
          Positioned(
            left: 0,
            right: 0,
            top: 0,
            child: DecoratedBox(
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0xCC000000), Color(0x00000000)],
                ),
              ),
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 8, 18),
                  child: Row(
                    children: [
                      const Roundel(TabiSection.lens, size: 30),
                      const SizedBox(width: 8),
                      Text('Lens', style: TabiText.title(t, size: 19).copyWith(color: Colors.white)),
                      const SizedBox(width: 10),
                      Flexible(
                        child: _CloudChip(
                          on: cloudOn,
                          label: demo
                              ? 'Demo scene'
                              : !online
                              ? 'Offline: signs only'
                              : consent
                              ? 'AI translation on'
                              : 'On-device only',
                          onTap: demo || consent || !online ? null : _askConsent,
                        ),
                      ),
                      const Spacer(),
                      if (!demo)
                        _GlassButton(
                          icon: _torch ? LucideIcons.flashlight : LucideIcons.flashlightOff,
                          label: _torch ? 'Torch off' : 'Torch on',
                          onTap: _toggleTorch,
                        ),
                      _GlassButton(
                        icon: LucideIcons.history,
                        label: 'Recent scans',
                        onTap: () => showLensHistory(context),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          // Bottom: notice, panel, mode switch, shutter.
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (s.notice != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                    child: StatusBanner(
                      message: s.notice!,
                      tone: BannerTone.warn,
                      actionLabel: 'OK',
                      onAction: c.clearNotice,
                    ),
                  ),
                ?panel,
                if (!s.frozen)
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: panel == null ? null : t.surface,
                      gradient: panel != null
                          ? null
                          : const LinearGradient(
                              begin: Alignment.bottomCenter,
                              end: Alignment.topCenter,
                              colors: [Color(0xE6000000), Color(0x00000000)],
                            ),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(12, 14, 12, 12),
                      child: Column(
                        children: [
                          Segmented<LensMode>(
                            values: LensMode.values,
                            selected: s.mode,
                            labelOf: (m) => m.label,
                            onChanged: _setMode,
                            semanticLabel: 'Lens mode',
                          ),
                          if (s.mode != LensMode.prices) const SizedBox(height: 12),
                          if (s.mode != LensMode.prices)
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                              children: [
                                _GlassButton(
                                  icon: LucideIcons.image,
                                  label: 'Choose a photo',
                                  onTap: _gallery,
                                  dark: panel == null,
                                ),
                                _Shutter(color: lens, onTap: _shutter),
                                _GlassButton(
                                  icon: LucideIcons.sparkles,
                                  label: 'Take a photo and enhance it',
                                  dark: panel == null,
                                  onTap: () async {
                                    await _shutter();
                                    if (mounted && ref.read(lensProvider).scene == null) await _enhance();
                                  },
                                ),
                              ],
                            ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CloudChip extends StatelessWidget {
  const _CloudChip({required this.on, required this.label, this.onTap});
  final bool on;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: onTap != null,
    child: GestureDetector(
      onTap: onTap,
      child: DecoratedBox(
        decoration: BoxDecoration(color: const Color(0x99000000), borderRadius: BorderRadius.circular(999)),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(on ? LucideIcons.cloud : LucideIcons.cloudOff, size: 14, color: Colors.white),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFamily: TabiFonts.ui,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _GlassButton extends StatelessWidget {
  const _GlassButton({required this.icon, required this.label, required this.onTap, this.dark = true});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return TabiIconButton(
      icon: icon,
      label: label,
      onPressed: onTap,
      color: dark ? Colors.white : t.ink,
      background: dark ? const Color(0x66000000) : t.tint,
    );
  }
}

class _Shutter extends StatelessWidget {
  const _Shutter({required this.color, required this.onTap});
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'Take photo',
    child: GestureDetector(
      onTap: onTap,
      child: Container(
        width: 72,
        height: 72,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: Colors.white, width: 4),
          color: const Color(0x33000000),
        ),
        padding: const EdgeInsets.all(5),
        child: DecoratedBox(
          decoration: BoxDecoration(shape: BoxShape.circle, color: color),
        ),
      ),
    ),
  );
}

/// Corner marks that show where to hold the menu.
class _MenuGuide extends StatelessWidget {
  const _MenuGuide();

  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: Center(
      child: FractionallySizedBox(
        widthFactor: 0.86,
        heightFactor: 0.56,
        alignment: const Alignment(0, -0.35),
        child: DecoratedBox(
          decoration: BoxDecoration(
            border: Border.all(color: Colors.white70, width: 2),
            borderRadius: BorderRadius.circular(14),
          ),
          child: const Align(
            alignment: Alignment.bottomCenter,
            child: Padding(
              padding: EdgeInsets.all(10),
              child: Text(
                'Fit one menu page in the frame',
                style: TextStyle(
                  fontFamily: TabiFonts.ui,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class _CameraProblem extends StatelessWidget {
  const _CameraProblem({required this.problem, required this.onGallery});
  final LensCameraProblem problem;
  final VoidCallback onGallery;

  @override
  Widget build(BuildContext context) {
    final denied = problem == LensCameraProblem.denied;
    return PaperBackground(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 24, 24, 200),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              EmptyState(
                icon: LucideIcons.cameraOff,
                title: denied ? 'Lens needs the camera' : 'No camera available',
                message: denied
                    ? 'Allow camera access in Settings to translate signs and menus. You can still pick a photo.'
                    : 'You can still translate a photo from your library.',
                actionLabel: denied ? 'Open Settings' : null,
                onAction: denied ? openAppSettings : null,
              ),
              const SizedBox(height: 8),
              TabiButton(label: 'Choose a photo', icon: LucideIcons.image, onPressed: onGallery),
            ],
          ),
        ),
      ),
    );
  }
}
