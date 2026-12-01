import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../audio/tts.dart';
import '../util/keep_awake.dart';
import 'widgets.dart';

/// Content for a full-screen card meant to be read by another person.
class ShowCardData {
  const ShowCardData({
    required this.headline,
    this.lines = const [],
    this.caption,
    this.romaji,
    this.phone,
    this.attribution,
    this.speakText,
    this.locale = 'ja-JP',
  });

  /// Large text in the other person's language.
  final String headline;
  final List<String> lines;

  /// What it means, for the traveller (small, in English).
  final String? caption;
  final String? romaji;
  final String? phone;

  /// e.g. "Google Maps" when the text came from Places.
  final String? attribution;
  final String? speakText;
  final String locale;

  String get spoken => speakText ?? [headline, ...lines].join('。');
}

void openShowCard(BuildContext context, ShowCardData data) => context.push('/show', extra: data);

/// Full-screen, high-contrast, black on yellow. Rotates 180 degrees so the
/// person opposite can read it; speaks it aloud; keeps the screen awake.
class ShowCardScreen extends ConsumerStatefulWidget {
  const ShowCardScreen({required this.data, super.key});
  final ShowCardData data;

  @override
  ConsumerState<ShowCardScreen> createState() => _ShowCardScreenState();
}

class _ShowCardScreenState extends ConsumerState<ShowCardScreen> {
  bool _flipped = false;
  late final KeepAwake _awake = ref.read(keepAwakeProvider);

  @override
  void initState() {
    super.initState();
    _awake.on();
  }

  @override
  void dispose() {
    _awake.off();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final d = widget.data;
    final ink = t.showCardInk;
    // Headline and lines scale down together, so a long card (an order with
    // many dishes, a full allergy list) always fits and never overflows.
    final card = Padding(
      padding: const EdgeInsets.fromLTRB(24, 24, 24, 12),
      child: Center(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 340),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  d.headline,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontFamily: TabiFonts.ui,
                    fontFamilyFallback: TabiFonts.fallback,
                    fontWeight: FontWeight.w700,
                    fontSize: d.headline.runes.length > 18 ? 38 : 52,
                    height: 1.2,
                    color: ink,
                  ),
                ),
                if (d.lines.isNotEmpty) const SizedBox(height: 14),
                for (final line in d.lines)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(
                      line,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontFamily: TabiFonts.ui,
                        fontFamilyFallback: TabiFonts.fallback,
                        fontWeight: FontWeight.w700,
                        fontSize: 24,
                        height: 1.3,
                        color: ink,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );

    Widget control(IconData icon, String label, VoidCallback onTap) => Expanded(
      child: Semantics(
        button: true,
        label: label,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, color: ink, size: 24),
                const SizedBox(height: 4),
                ExcludeSemantics(
                  child: Text(
                    label,
                    style: TextStyle(fontFamily: TabiFonts.ui, fontWeight: FontWeight.w700, fontSize: 12, color: ink),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: t.showCard,
        body: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: RotatedBox(quarterTurns: _flipped ? 2 : 0, child: card),
              ),
              if (d.caption != null || d.romaji != null)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: Text(
                    [if (d.romaji != null) d.romaji!, if (d.caption != null) d.caption!].join('\n'),
                    textAlign: TextAlign.center,
                    maxLines: 5,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontFamily: TabiFonts.ui,
                      fontFamilyFallback: TabiFonts.fallback,
                      fontSize: 14,
                      height: 1.35,
                      color: ink,
                    ),
                  ),
                ),
              if (d.attribution != null)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    d.attribution!,
                    style: TextStyle(fontFamily: TabiFonts.ui, fontSize: 11, color: ink.withValues(alpha: 0.7)),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
                child: Container(
                  decoration: BoxDecoration(
                    border: Border.all(color: ink, width: 2),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Row(
                    children: [
                      control(LucideIcons.x, 'Close', () => context.pop()),
                      control(LucideIcons.rotateCw, 'Rotate', () => setState(() => _flipped = !_flipped)),
                      control(
                        LucideIcons.volume2,
                        'Speak',
                        () => ref.read(ttsProvider).speak(d.spoken, locale: d.locale),
                      ),
                      control(
                        LucideIcons.turtle,
                        'Slowly',
                        () => ref.read(ttsProvider).speak(d.spoken, locale: d.locale, slow: true),
                      ),
                      if (d.phone != null)
                        control(
                          LucideIcons.phone,
                          'Call',
                          () => launchUrl(Uri.parse('tel:${d.phone!.replaceAll(RegExp(r'[^0-9+]'), '')}')),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
