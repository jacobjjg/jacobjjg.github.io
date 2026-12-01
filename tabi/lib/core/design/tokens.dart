import 'package:material_ui/material_ui.dart';

/// Font families bundled in assets/fonts (subset: kana + JIS level 1/2 + Latin).
abstract final class TabiFonts {
  static const ui = 'ZenKaku';
  static const display = 'Shippori';
  static const numerals = 'BizUD';
  static const fallback = <String>['TabiLatin', 'Hiragino Sans', 'Noto Sans CJK JP', 'sans-serif'];
}

/// The five sections, each with a letter roundel in its own colour.
enum TabiSection { today, map, talk, lens, yen }

/// Design tokens for the approved direction: Washi x Signage with Sumi Night.
@immutable
class TabiTokens extends ThemeExtension<TabiTokens> {
  const TabiTokens({
    required this.brightness,
    required this.bg,
    required this.surface,
    required this.ink,
    required this.ink2,
    required this.primary,
    required this.onPrimary,
    required this.accent,
    required this.good,
    required this.warn,
    required this.bad,
    required this.line,
    required this.tint,
    required this.showCard,
    required this.showCardInk,
    required this.onRoundel,
    required this.roundels,
    required this.overlay,
  });

  final Brightness brightness;
  final Color bg;
  final Color surface;
  final Color ink;
  final Color ink2;
  final Color primary;
  final Color onPrimary;
  final Color accent;
  final Color good;
  final Color warn;
  final Color bad;
  final Color line;
  final Color tint;
  final Color showCard;
  final Color showCardInk;
  final Color onRoundel;
  final Map<TabiSection, Color> roundels;

  /// Dark translucent pill used over the camera.
  final Color overlay;

  bool get isDark => brightness == Brightness.dark;
  Color roundel(TabiSection s) => roundels[s]!;

  static const day = TabiTokens(
    brightness: Brightness.light,
    bg: Color(0xFFF5F0E6),
    surface: Color(0xFFFFFCF5),
    ink: Color(0xFF1E1A16),
    ink2: Color(0xFF5E564B),
    primary: Color(0xFFC2361B),
    onPrimary: Color(0xFFFFFFFF),
    accent: Color(0xFF1E5C85),
    good: Color(0xFF3F7A35),
    warn: Color(0xFF8F5A0C),
    bad: Color(0xFFB7282E),
    line: Color(0x261E1A16),
    tint: Color(0xFFFBE9E7),
    showCard: Color(0xFFFFD100),
    showCardInk: Color(0xFF1E1A16),
    onRoundel: Color(0xFFFFFFFF),
    roundels: {
      TabiSection.today: Color(0xFF1E1A16),
      TabiSection.map: Color(0xFF00797F),
      TabiSection.talk: Color(0xFF1E5C85),
      TabiSection.lens: Color(0xFF6B3F73),
      TabiSection.yen: Color(0xFFA35F00),
    },
    overlay: Color(0xE61E1A16),
  );

  static const night = TabiTokens(
    brightness: Brightness.dark,
    bg: Color(0xFF15120F),
    surface: Color(0xFF211C17),
    ink: Color(0xFFF1EBDD),
    ink2: Color(0xFFB5AB9B),
    primary: Color(0xFFFF7F57),
    onPrimary: Color(0xFF1A0E08),
    accent: Color(0xFF7DB8DE),
    good: Color(0xFFA6C97A),
    warn: Color(0xFFF0B24F),
    bad: Color(0xFFFF8A80),
    line: Color(0x29F1EBDD),
    tint: Color(0xFF3A2420),
    showCard: Color(0xFFFFD100),
    showCardInk: Color(0xFF1E1A16),
    onRoundel: Color(0xFF15120F),
    roundels: {
      TabiSection.today: Color(0xFFF1EBDD),
      TabiSection.map: Color(0xFF5CCFCF),
      TabiSection.talk: Color(0xFF7DB8DE),
      TabiSection.lens: Color(0xFFC9A7D6),
      TabiSection.yen: Color(0xFFF0B24F),
    },
    overlay: Color(0xE6000000),
  );

  @override
  TabiTokens copyWith() => this;

  @override
  TabiTokens lerp(ThemeExtension<TabiTokens>? other, double t) =>
      (other is TabiTokens && t >= 0.5) ? other : this;
}

extension TabiTokensX on BuildContext {
  TabiTokens get tokens => Theme.of(this).extension<TabiTokens>()!;
}

/// Shared measurements.
abstract final class TabiDims {
  static const cardRadius = 14.0;
  static const sheetRadius = 24.0;
  static const keyRadius = 12.0;
  static const minTarget = 48.0;
  static const bigTarget = 60.0;
  static const gutter = 16.0;
}

/// Text styles by role. Sizes follow docs/04-design-system.md.
abstract final class TabiText {
  static TextStyle display(TabiTokens t, {double size = 24}) => TextStyle(
        fontFamily: TabiFonts.display,
        fontFamilyFallback: TabiFonts.fallback,
        fontWeight: FontWeight.w600,
        fontSize: size,
        height: 1.2,
        color: t.ink,
      );

  static TextStyle title(TabiTokens t, {double size = 17}) => TextStyle(
        fontFamily: TabiFonts.ui,
        fontFamilyFallback: TabiFonts.fallback,
        fontWeight: FontWeight.w700,
        fontSize: size,
        height: 1.3,
        color: t.ink,
      );

  static TextStyle body(TabiTokens t, {double size = 16}) => TextStyle(
        fontFamily: TabiFonts.ui,
        fontFamilyFallback: TabiFonts.fallback,
        fontWeight: FontWeight.w400,
        fontSize: size,
        height: 1.4,
        color: t.ink,
      );

  static TextStyle secondary(TabiTokens t, {double size = 13}) => TextStyle(
        fontFamily: TabiFonts.ui,
        fontFamilyFallback: TabiFonts.fallback,
        fontWeight: FontWeight.w400,
        fontSize: size,
        height: 1.35,
        color: t.ink2,
      );

  static TextStyle label(TabiTokens t, {double size = 14, Color? color}) => TextStyle(
        fontFamily: TabiFonts.ui,
        fontFamilyFallback: TabiFonts.fallback,
        fontWeight: FontWeight.w700,
        fontSize: size,
        height: 1.2,
        color: color ?? t.ink,
      );

  static TextStyle numerals(TabiTokens t, {double size = 40, Color? color}) => TextStyle(
        fontFamily: TabiFonts.numerals,
        fontFamilyFallback: TabiFonts.fallback,
        fontWeight: FontWeight.w700,
        fontSize: size,
        height: 1.05,
        color: color ?? t.ink,
        fontFeatures: const [FontFeature.tabularFigures()],
      );
}
