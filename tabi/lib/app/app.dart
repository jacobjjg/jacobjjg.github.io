import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/config/settings.dart';
import '../core/design/theme.dart';
import '../core/design/tokens.dart';
import 'router.dart';

class TabiApp extends ConsumerWidget {
  const TabiApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final choice = ref.watch(settingsProvider.select((s) => s.theme));
    return MaterialApp.router(
      title: 'Bilingual',
      debugShowCheckedModeBanner: false,
      theme: buildTabiTheme(TabiTokens.day),
      darkTheme: buildTabiTheme(TabiTokens.night),
      themeMode: switch (choice) {
        ThemeChoice.system => ThemeMode.system,
        ThemeChoice.light => ThemeMode.light,
        ThemeChoice.dark => ThemeMode.dark,
      },
      routerConfig: ref.watch(routerProvider),
      builder: (context, child) {
        // Follow the system text size up to 200%.
        final mq = MediaQuery.of(context);
        return MediaQuery(
          data: mq.copyWith(textScaler: mq.textScaler.clamp(minScaleFactor: 1, maxScaleFactor: 2)),
          child: child!,
        );
      },
    );
  }
}
