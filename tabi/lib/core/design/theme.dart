import 'package:material_ui/material_ui.dart';

import 'tokens.dart';

ThemeData buildTabiTheme(TabiTokens t) {
  final scheme = ColorScheme(
    brightness: t.brightness,
    primary: t.primary,
    onPrimary: t.onPrimary,
    secondary: t.accent,
    onSecondary: t.isDark ? const Color(0xFF0B1620) : Colors.white,
    error: t.bad,
    onError: t.isDark ? const Color(0xFF2A0B08) : Colors.white,
    surface: t.surface,
    onSurface: t.ink,
    outline: t.line,
    surfaceTint: Colors.transparent,
  );
  final base = TabiText.body(t);
  return ThemeData(
    useMaterial3: true,
    brightness: t.brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: t.bg,
    fontFamily: TabiFonts.ui,
    fontFamilyFallback: TabiFonts.fallback,
    splashFactory: InkSparkle.splashFactory,
    extensions: [t],
    textTheme: TextTheme(
      bodyLarge: base,
      bodyMedium: base.copyWith(fontSize: 15),
      bodySmall: TabiText.secondary(t),
      titleLarge: TabiText.display(t, size: 22),
      titleMedium: TabiText.title(t),
      titleSmall: TabiText.label(t),
      labelLarge: TabiText.label(t),
    ),
    dividerTheme: DividerThemeData(color: t.line, thickness: 1, space: 1),
    appBarTheme: AppBarTheme(
      backgroundColor: t.bg,
      foregroundColor: t.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TabiText.display(t, size: 22),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: t.surface,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(TabiDims.sheetRadius)),
      ),
      showDragHandle: true,
      dragHandleColor: t.line,
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: t.surface,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: TabiText.title(t, size: 18),
      contentTextStyle: base,
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: t.ink,
      contentTextStyle: base.copyWith(color: t.bg),
      actionTextColor: t.isDark ? TabiTokens.day.primary : TabiTokens.night.primary,
      behavior: SnackBarBehavior.floating,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: t.surface,
      hintStyle: TabiText.secondary(t, size: 15),
      labelStyle: TabiText.secondary(t, size: 15),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(TabiDims.keyRadius),
        borderSide: BorderSide(color: t.line),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(TabiDims.keyRadius),
        borderSide: BorderSide(color: t.line),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(TabiDims.keyRadius),
        borderSide: BorderSide(color: t.accent, width: 2),
      ),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? t.onPrimary : t.ink2,
      ),
      trackColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? t.primary : t.line,
      ),
    ),
    listTileTheme: ListTileThemeData(
      iconColor: t.ink2,
      titleTextStyle: base,
      subtitleTextStyle: TabiText.secondary(t),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: t.primary),
  );
}
