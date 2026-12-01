import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/app/router.dart';
import 'package:tabi/core/design/theme.dart';
import 'package:tabi/core/design/tokens.dart';
import 'package:tabi/features/onboarding/onboarding_screen.dart';
import 'package:tabi/features/settings/app_info.dart';
import 'package:tabi/features/settings/settings_screen.dart';
import 'package:tabi/features/today/today_screen.dart';
import 'package:tabi/features/today/weather.dart';
import 'package:tabi/features/trip/itinerary_screen.dart';

import '../support/harness.dart';
import '../trip/support.dart';

Widget _app(TestEnv env) => ProviderScope(
      overrides: env.overrides([
        weatherClientProvider.overrideWithValue(const FakeWeather()),
        appVersionProvider.overrideWith((ref) async => '0.1.0 (1)'),
      ]),
      retry: (_, _) => null,
      child: Consumer(
        builder: (context, ref, _) => MaterialApp.router(
          debugShowCheckedModeBanner: false,
          theme: buildTabiTheme(TabiTokens.day),
          routerConfig: ref.watch(routerProvider),
        ),
      ),
    );

void main() {
  testWidgets('Today opens Settings and Itinerary, and Back returns', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true});
    await tester.pumpWidget(_app(env));
    await tester.pumpAndSettle();
    expect(find.byType(TodayScreen), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Settings'));
    await tester.pumpAndSettle();
    expect(find.byType(SettingsScreen), findsOneWidget);
    expect(find.text('Keys and connection'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Back'));
    await tester.pumpAndSettle();
    expect(find.byType(SettingsScreen), findsNothing);

    await tester.tap(find.text('Open itinerary'));
    await tester.pumpAndSettle();
    expect(find.byType(ItineraryScreen), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Back'));
    await tester.pumpAndSettle();
    expect(find.byType(ItineraryScreen), findsNothing);
    expect(find.text('Take me home'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('a first launch shows onboarding, and Start lands on Today', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    await tester.pumpWidget(_app(env));
    await tester.pumpAndSettle();
    expect(find.byType(OnboardingScreen), findsOneWidget);
    expect(find.byType(TodayScreen), findsNothing);

    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Skip for now'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('I understand'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Start'));
    await tester.pumpAndSettle();

    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(TodayScreen), findsOneWidget);
    expect(find.text('Take me home'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('deleting all data from Settings sends the app back to onboarding', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true, 'tripCities': ['Kyoto']});
    await tester.pumpWidget(_app(env));
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Settings'));
    await tester.pumpAndSettle();

    final list = find.descendant(of: find.byType(SettingsScreen), matching: find.byType(Scrollable)).first;
    await tester.scrollUntilVisible(find.text('Delete all my data'), 300, scrollable: list);
    await Scrollable.ensureVisible(tester.element(find.text('Delete all my data')), alignment: 0.3);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete all my data'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Type DELETE to confirm'), 'DELETE');
    await tester.pumpAndSettle();
    await Scrollable.ensureVisible(tester.element(find.text('Delete everything')), alignment: 0.5);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete everything'));
    await tester.pumpAndSettle();

    expect(find.byType(OnboardingScreen), findsOneWidget);
    expect(find.byType(SettingsScreen), findsNothing);
    await unmount(tester);
  });
}
