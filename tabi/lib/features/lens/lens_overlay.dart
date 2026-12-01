import 'package:material_ui/material_ui.dart';

import '../../core/design/tokens.dart';
import '../../core/ocr/ocr.dart';
import 'lens_models.dart';

/// Translations drawn over the text they belong to. Each box is a real widget
/// (there are at most a dozen), so it can be tapped and read by VoiceOver.
class LensOverlay extends StatelessWidget {
  const LensOverlay({
    required this.boxes,
    required this.mode,
    required this.onTap,
    this.imageSize,
    this.selectedId,
    this.priceLabel,
    super.key,
  });

  final List<LensBox> boxes;
  final LensMode mode;
  final Size? imageSize;
  final int? selectedId;
  final void Function(LensBox box) onTap;

  /// Home-currency text for a yen amount ("$6.45"); used for price badges.
  final String Function(int yen)? priceLabel;

  @override
  Widget build(BuildContext context) {
    final lens = context.tokens.roundel(TabiSection.lens);
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = constraints.biggest;
        return Stack(clipBehavior: Clip.hardEdge, children: [for (final b in boxes) ..._box(b, size, lens)]);
      },
    );
  }

  List<Widget> _box(LensBox b, Size size, Color lens) {
    final r = coverRect(b.box, size, imageSize: imageSize);
    if (r.right < 0 || r.bottom < 0 || r.left > size.width || r.top > size.height) return const [];
    final selected = b.id == selectedId;
    final showPrice = mode == LensMode.prices && b.price != null && priceLabel != null;

    if (showPrice) {
      // The original price stays visible; the badge sits just above it.
      const h = 30.0;
      final top = (r.top - h - 4).clamp(0.0, size.height - h);
      final left = r.left.clamp(0.0, size.width - 60);
      return [
        Positioned.fromRect(
          rect: r.inflate(3),
          child: _Outline(color: lens),
        ),
        Positioned(
          left: left,
          top: top,
          height: h,
          child: _Pill(
            label: priceLabel!(b.price!.yen),
            semantics: '${priceLabel!(b.price!.yen)}, ${b.price!.yen} yen. Add to basket.',
            color: lens,
            numerals: true,
            opacity: b.fading ? 0.5 : 1,
            onTap: () => onTap(b),
          ),
        ),
      ];
    }

    final english = b.english;
    if (english == null) {
      // Seen but not translated yet (or not translatable offline).
      return [
        Positioned.fromRect(
          rect: r.inflate(3),
          child: GestureDetector(
            onTap: () => onTap(b),
            child: Semantics(
              button: true,
              label: 'Untranslated text: ${b.text}',
              child: _Outline(color: selected ? lens : Colors.white70),
            ),
          ),
        ),
      ];
    }

    Rect pill;
    if (b.vertical) {
      // Vertical Japanese: never rotate the English, put it beside the column.
      const h = 30.0;
      final roomRight = size.width - r.right - 8;
      final w = (roomRight >= 90 ? roomRight : r.left - 8).clamp(60.0, 190.0);
      final left = roomRight >= 90 ? r.right + 4 : (r.left - 4 - w).clamp(0.0, size.width - w);
      pill = Rect.fromLTWH(left, r.top, w, h);
    } else {
      final h = r.height.clamp(22.0, 64.0);
      final w = r.width.clamp(56.0, size.width);
      final left = (r.center.dx - w / 2).clamp(0.0, size.width - w);
      pill = Rect.fromLTWH(left, r.center.dy - h / 2, w, h);
    }
    return [
      if (b.vertical)
        Positioned.fromRect(
          rect: r.inflate(3),
          child: _Outline(color: Colors.white70),
        ),
      Positioned.fromRect(
        rect: pill.inflate(2),
        child: _Pill(
          label: english,
          semantics: '$english. Japanese: ${b.text}',
          color: selected ? lens : const Color(0xE6101418),
          sparkle: b.enhanced,
          opacity: b.fading ? 0.5 : 1,
          onTap: () => onTap(b),
        ),
      ),
    ];
  }
}

class _Outline extends StatelessWidget {
  const _Outline({required this.color});
  final Color color;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border.all(color: color, width: 1.5),
      borderRadius: BorderRadius.circular(5),
    ),
  );
}

class _Pill extends StatelessWidget {
  const _Pill({
    required this.label,
    required this.semantics,
    required this.color,
    required this.onTap,
    this.sparkle = false,
    this.numerals = false,
    this.opacity = 1,
  });

  final String label;
  final String semantics;
  final Color color;
  final VoidCallback onTap;
  final bool sparkle;
  final bool numerals;
  final double opacity;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: semantics,
    excludeSemantics: true,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: AnimatedOpacity(
        opacity: opacity,
        duration: const Duration(milliseconds: 200),
        child: DecoratedBox(
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(5)),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                label,
                maxLines: 1,
                style: TextStyle(
                  fontFamily: numerals ? TabiFonts.numerals : TabiFonts.ui,
                  fontFamilyFallback: TabiFonts.fallback,
                  fontSize: 18,
                  height: 1.15,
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

/// Demo mode's stand-in for the camera: a painted ramen-shop front whose text
/// sits exactly where [FakeOcrEngine.scene] says it is.
class DemoStreetScene extends StatelessWidget {
  const DemoStreetScene({super.key});

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final size = constraints.biggest;
      Rect at(int i) => coverRect(FakeOcrEngine.scene.blocks[i].box, size);
      Widget sign(int i, {required Color bg, required Color fg, double pad = 10, Border? border}) {
        final r = at(i).inflate(pad);
        return Positioned.fromRect(
          rect: r,
          child: DecoratedBox(
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(4), border: border),
            child: Padding(
              padding: EdgeInsets.all(pad),
              child: FittedBox(
                child: Text(
                  FakeOcrEngine.scene.blocks[i].text,
                  style: TextStyle(
                    fontFamily: TabiFonts.ui,
                    fontFamilyFallback: TabiFonts.fallback,
                    fontWeight: FontWeight.w700,
                    color: fg,
                  ),
                ),
              ),
            ),
          ),
        );
      }

      final board = at(3).expandToInclude(at(4)).inflate(18);
      return ExcludeSemantics(
        child: Stack(
          children: [
            const Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0xFF1B2430), Color(0xFF3A342E), Color(0xFF191715)],
                    stops: [0, 0.55, 1],
                  ),
                ),
              ),
            ),
            // Shop front: awning, doorway, pavement.
            Positioned(
              left: 0,
              right: 0,
              top: size.height * 0.34,
              height: size.height * 0.05,
              child: const ColoredBox(color: Color(0xFF7A1F1F)),
            ),
            Positioned(
              left: size.width * 0.06,
              width: size.width * 0.36,
              top: size.height * 0.39,
              bottom: size.height * 0.2,
              child: const DecoratedBox(
                decoration: BoxDecoration(
                  color: Color(0xFF2B2622),
                  border: Border.fromBorderSide(BorderSide(color: Color(0xFF5A4A3A), width: 3)),
                ),
              ),
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: size.height * 0.2,
              child: const ColoredBox(color: Color(0xFF24211E)),
            ),
            Positioned.fromRect(
              rect: board,
              child: const DecoratedBox(
                decoration: BoxDecoration(
                  color: Color(0xFF14110F),
                  border: Border.fromBorderSide(BorderSide(color: Color(0xFF8A6A3A), width: 3)),
                ),
              ),
            ),
            sign(0, bg: const Color(0xFFB3261E), fg: Colors.white),
            sign(
              1,
              bg: const Color(0xFF0B7A3B),
              fg: Colors.white,
              border: Border.all(color: Colors.white, width: 2),
            ),
            sign(2, bg: const Color(0xFFF2E6C8), fg: const Color(0xFF1A1A1A), pad: 6),
            sign(3, bg: Colors.transparent, fg: const Color(0xFFF2E6C8), pad: 2),
            sign(4, bg: Colors.transparent, fg: const Color(0xFFF2E6C8), pad: 2),
          ],
        ),
      );
    },
  );
}
