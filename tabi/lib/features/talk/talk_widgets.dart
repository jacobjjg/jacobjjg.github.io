import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/audio/tts.dart';
import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../connector/suggestions_ui.dart';
import '../phrasebook/phrasebook_data.dart';
import 'bubbles.dart';
import 'interpreter.dart';
import 'talk_controller.dart';

/// The big microphone button. Rings pulse while the interpreter is live.
class Orb extends StatefulWidget {
  const Orb({required this.status, required this.activity, required this.onTap, this.size = 88, super.key});
  final TalkStatus status;
  final TalkActivity activity;
  final VoidCallback onTap;
  final double size;

  @override
  State<Orb> createState() => _OrbState();
}

class _OrbState extends State<Orb> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(Orb old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final animate = widget.status == TalkStatus.live && !MediaQuery.disableAnimationsOf(context);
    if (animate && !_c.isAnimating) {
      _c.repeat();
    } else if (!animate && _c.isAnimating) {
      _c.stop();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final live = widget.status == TalkStatus.live;
    final speaking = widget.activity == TalkActivity.speaking;
    final ringColor = speaking ? t.accent : t.primary;
    final label = switch (widget.status) {
      TalkStatus.live => 'Pause interpreter',
      TalkStatus.warming => 'Connecting',
      _ => 'Start interpreter',
    };
    return Semantics(
      button: true,
      label: label,
      child: GestureDetector(
        onTap: () {
          HapticFeedback.mediumImpact();
          widget.onTap();
        },
        child: SizedBox(
          width: widget.size + 28,
          height: widget.size + 28,
          child: AnimatedBuilder(
            animation: _c,
            builder: (context, child) => CustomPaint(
              painter: _RingPainter(progress: live ? _c.value : 0, color: ringColor, live: live),
              child: child,
            ),
            child: Center(
              child: Container(
                width: widget.size,
                height: widget.size,
                decoration: BoxDecoration(
                  color: live || widget.status == TalkStatus.warming ? t.primary : t.surface,
                  shape: BoxShape.circle,
                  border: Border.all(color: t.primary, width: 2),
                ),
                child: widget.status == TalkStatus.warming
                    ? Padding(
                        padding: const EdgeInsets.all(28),
                        child: CircularProgressIndicator(strokeWidth: 3, color: t.onPrimary),
                      )
                    : Icon(
                        live ? LucideIcons.mic : LucideIcons.micOff,
                        size: 34,
                        color: live ? t.onPrimary : t.primary,
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter({required this.progress, required this.color, required this.live});
  final double progress;
  final Color color;
  final bool live;

  @override
  void paint(Canvas canvas, Size size) {
    if (!live) return;
    final center = size.center(Offset.zero);
    final base = size.shortestSide / 2 - 14;
    for (var i = 0; i < 2; i++) {
      final p = (progress + i * 0.5) % 1.0;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = color.withValues(alpha: (1 - p) * 0.55);
      canvas.drawCircle(center, base + p * 14, paint);
    }
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.progress != progress || old.color != color || old.live != live;
}

/// A press-and-hold button for Hold mode.
class HoldButton extends StatelessWidget {
  const HoldButton({
    required this.leg,
    required this.held,
    required this.onChanged,
    required this.title,
    required this.subtitle,
    this.height = 92,
    super.key,
  });

  final Leg leg;
  final bool held;
  final ValueChanged<bool> onChanged;
  final String title;
  final String subtitle;
  final double height;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final color = leg == Leg.toJa ? t.primary : t.accent;
    final on = leg == Leg.toJa ? t.onPrimary : (t.isDark ? const Color(0xFF0B1620) : Colors.white);
    return Semantics(
      button: true,
      label: '$title. Hold to talk.',
      child: Listener(
        onPointerDown: (_) {
          HapticFeedback.selectionClick();
          onChanged(true);
        },
        onPointerUp: (_) => onChanged(false),
        onPointerCancel: (_) => onChanged(false),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 120),
          height: height,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          decoration: BoxDecoration(
            color: held ? color : t.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: color, width: 2),
          ),
          child: ExcludeSemantics(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(held ? LucideIcons.mic : LucideIcons.hand, color: held ? on : color, size: 22),
                const SizedBox(height: 4),
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TabiText.label(t, size: 15, color: held ? on : t.ink),
                ),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TabiText.secondary(t, size: 12).copyWith(color: held ? on : t.ink2),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// One exchange: the translation large, what was actually said beneath it.
class BubbleView extends ConsumerWidget {
  const BubbleView({required this.bubble, super.key});
  final TalkBubble bubble;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final you = bubble.speaker == Speaker.you;
    final showRomaji = ref.watch(settingsProvider.select((s) => s.showRomaji));
    final big = bubble.dstText.isEmpty ? '…' : bubble.dstText;
    final bigStyle = TabiText.title(
      t,
      size: you ? 22 : 18,
    ).copyWith(color: bubble.open ? t.ink2 : t.ink, fontWeight: bubble.open ? FontWeight.w400 : FontWeight.w700);

    Widget action(IconData icon, String label, VoidCallback onTap, {Color? color}) =>
        TabiIconButton(icon: icon, label: label, onPressed: onTap, size: 40, color: color ?? t.ink2);

    final card = TabiCard(
      color: you ? t.tint : t.surface,
      borderColor: you ? t.primary.withValues(alpha: 0.35) : t.line,
      padding: const EdgeInsets.fromLTRB(14, 12, 8, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(big, style: bigStyle),
                if (bubble.srcText.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(you ? 'You said: ${bubble.srcText}' : bubble.srcText, style: TabiText.secondary(t, size: 14)),
                ],
                if (showRomaji && bubble.romaji != null && bubble.romaji!.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(bubble.romaji!, style: TabiText.secondary(t, size: 13).copyWith(fontStyle: FontStyle.italic)),
                ],
              ],
            ),
          ),
          if (!bubble.open)
            Row(
              children: [
                action(
                  LucideIcons.volume2,
                  'Speak the Japanese',
                  () => ref.read(ttsProvider).speak(bubble.japanese, locale: 'ja-JP'),
                ),
                action(
                  LucideIcons.maximize2,
                  'Show the Japanese full screen',
                  () => openShowCard(
                    context,
                    ShowCardData(headline: bubble.japanese, caption: bubble.english, romaji: bubble.romaji),
                  ),
                ),
                action(
                  bubble.favorited ? LucideIcons.starOff : LucideIcons.star,
                  bubble.favorited ? 'Remove the star' : 'Save to my phrases',
                  () {
                    // A starred line is also kept in the phrasebook for next time.
                    if (!bubble.favorited && bubble.japanese.trim().isNotEmpty) {
                      unawaited(addPhraseFromTalk(ref, ja: bubble.japanese, en: bubble.english, romaji: bubble.romaji));
                    }
                    unawaited(ref.read(talkProvider.notifier).toggleFavorite(bubble.id));
                  },
                  color: bubble.favorited ? t.warn : null,
                ),
                const Spacer(),
                if (bubble.reported)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: Text('Reported', style: TabiText.secondary(t, size: 12)),
                  )
                else
                  action(LucideIcons.flag, 'Report a bad translation', () {
                    ref.read(talkProvider.notifier).report(bubble.id);
                    showTabiSnack(context, 'Marked as a bad translation. Thanks.');
                  }),
              ],
            )
          else
            const SizedBox(height: 8),
        ],
      ),
    );

    return Align(
      alignment: you ? Alignment.centerRight : Alignment.centerLeft,
      child: FractionallySizedBox(
        widthFactor: 0.9,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(label: you ? 'You, translated to Japanese' : 'Them, translated to English', child: card),
              if (!bubble.open) BubbleSuggestions(bubbleId: bubble.id),
            ],
          ),
        ),
      ),
    );
  }
}

/// One half of the face-to-face layout: very large text for one reader.
class FacePane extends StatelessWidget {
  const FacePane({required this.label, required this.text, required this.placeholder, this.flipped = false, super.key});
  final String label;
  final String? text;
  final String placeholder;
  final bool flipped;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final empty = text == null || text!.isEmpty;
    final content = Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(label, style: TabiText.label(t, size: 12, color: t.ink2)),
          Expanded(
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 330),
                  child: Text(
                    empty ? placeholder : text!,
                    textAlign: TextAlign.center,
                    style: TabiText.title(t, size: 34).copyWith(color: empty ? t.ink2 : t.ink, height: 1.25),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
    return RotatedBox(quarterTurns: flipped ? 2 : 0, child: content);
  }
}

/// Quiet animated dots after the status word.
class StatusLine extends StatelessWidget {
  const StatusLine(this.text, {this.color, super.key});
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      liveRegion: true,
      child: Text(text, style: TabiText.label(t, size: 14, color: color ?? t.ink2)),
    );
  }
}

double degToRad(double d) => d * math.pi / 180;
