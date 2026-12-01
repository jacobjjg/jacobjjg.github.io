import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/design/show_card.dart';
import 'package:tabi/core/design/theme.dart';
import 'package:tabi/core/design/tokens.dart';
import 'package:tabi/features/phrasebook/phrasebook_data.dart';
import 'package:tabi/features/safety/safety_providers.dart';

import '../support/harness.dart';

/// Like `env.app`, but with a router (so Show cards open at `/show`) and a
/// text scale that also reaches sheets and dialogs.
Widget routedApp(
  TestEnv env,
  Widget child, {
  bool dark = false,
  double textScale = 1,
  List<Override> extra = const [],
}) {
  final router = GoRouter(
    routes: [
      GoRoute(path: '/', builder: (_, _) => child),
      GoRoute(
        path: '/show',
        pageBuilder: (_, state) => MaterialPage(
          fullscreenDialog: true,
          child: ShowCardScreen(data: state.extra! as ShowCardData),
        ),
      ),
    ],
  );
  addTearDown(router.dispose);
  return ProviderScope(
    overrides: env.overrides(extra),
    retry: (_, _) => null,
    child: MaterialApp.router(
      debugShowCheckedModeBanner: false,
      theme: buildTabiTheme(dark ? TabiTokens.night : TabiTokens.day),
      routerConfig: router,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
    ),
  );
}

/// Records every URI the app tries to open instead of calling the plugin.
class OpenerSpy {
  OpenerSpy({this.succeed = true});
  final bool succeed;
  final List<Uri> opened = [];

  Override get override => urlOpenerProvider.overrideWithValue((uri) async {
        opened.add(uri);
        return succeed;
      });
}

Override whereAmIOverride(({double lat, double lng})? fix) => whereAmIProvider.overrideWithValue(() async => fix);

/// A phone without a Japanese voice. (The harness already overrides the
/// speech service, so the answer is overridden instead.)
Override get noVoiceOverride => phraseVoiceProvider.overrideWith((ref) => false);

/// `testWidgets` for screens that watch the database: unmounts the tree at
/// the end and lets drift's stream-close timer fire, so no timer is pending.
void testScreen(String description, Future<void> Function(WidgetTester tester) body) {
  testWidgets(description, (tester) async {
    await body(tester);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
  });
}

/// The ShowCardData currently on screen.
ShowCardData shownCard(WidgetTester tester) => tester.widget<ShowCardScreen>(find.byType(ShowCardScreen)).data;

/// A screen with one button that runs [onTap], for opening sheets in tests.
class Launcher extends StatelessWidget {
  const Launcher({required this.onTap, super.key});
  final void Function(BuildContext context) onTap;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: TextButton(onPressed: () => onTap(context), child: const Text('open')),
        ),
      );
}
