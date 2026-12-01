import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/app/integration.dart';
import 'package:tabi/app/router.dart';
import 'package:tabi/core/design/show_card.dart';
import 'package:tabi/core/design/theme.dart';
import 'package:tabi/core/design/tokens.dart';
import 'package:tabi/features/lens/lens_controller.dart';
import 'package:tabi/features/lens/lens_screen.dart';
import 'package:tabi/features/map/map_screen.dart';
import 'package:tabi/features/money/yen_screen.dart';
import 'package:tabi/features/settings/app_info.dart';
import 'package:tabi/features/talk/talk_screen.dart';
import 'package:tabi/features/today/today_screen.dart';

import 'support/harness.dart';
import 'trip/support.dart';

/// The whole app in demo mode, through the real router and tab shell.
void main() {
  testWidgets('every tab opens, and a Lens menu order reaches the Show card', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true, 'demoMode': true});
    await tester.pumpWidget(
      ProviderScope(
        overrides: env.overrides([
          appVersionProvider.overrideWith((ref) async => '0.1.0 (1)'),
          ...integrationOverrides,
        ]),
        retry: (_, _) => null,
        child: Consumer(
          builder: (context, ref, _) => MaterialApp.router(
            debugShowCheckedModeBanner: false,
            theme: buildTabiTheme(TabiTokens.day),
            routerConfig: ref.watch(routerProvider),
          ),
        ),
      ),
    );
    Future<void> settle() async {
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await settle();
    expect(find.byType(TodayScreen), findsOneWidget);
    expect(find.text('Spent today'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Map tab'));
    await settle();
    expect(find.byType(MapScreen), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Talk tab, live interpreter'));
    await settle();
    expect(find.byType(TalkScreen), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Yen tab'));
    await settle();
    expect(find.byType(YenScreen), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Lens tab'));
    await settle();
    expect(find.byType(LensScreen), findsOneWidget);
    expect(find.text('Exit'), findsOneWidget);

    await tester.tap(find.text('Menu'));
    await settle();
    await tester.tap(find.bySemanticsLabel('Take photo'));
    await settle();
    final c = ProviderScope.containerOf(tester.element(find.byType(LensScreen)), listen: false);
    final dishes = c.read(lensProvider).scene!.dishes;
    expect(dishes, hasLength(3));
    c.read(lensProvider.notifier).setQty(dishes.first, 2);
    await settle();
    await tester.tap(find.textContaining('Show order (2)'));
    await settle();
    expect(find.byType(ShowCardScreen), findsOneWidget);
    expect(find.text('注文をお願いします。'), findsOneWidget);
    expect(find.text('ラーメン × 2'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Close'));
    await settle();
    expect(find.byType(ShowCardScreen), findsNothing);
    expect(find.byType(LensScreen), findsOneWidget);
    await unmount(tester);
  });
}
