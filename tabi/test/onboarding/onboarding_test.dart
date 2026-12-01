import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/config/secrets.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/features/onboarding/onboarding_screen.dart';
import 'package:tabi/features/settings/trip_fields.dart';

import '../support/harness.dart';
import '../trip/support.dart';

const _stepNames = ['welcome', 'keys', 'consent', 'trip', 'ready'];

void main() {
  for (final dark in [false, true]) {
    for (var step = 0; step < _stepNames.length; step++) {
      testWidgets('onboarding step ${step + 1} ${_stepNames[step]}${dark ? ' (dark)' : ''}', (tester) async {
        await phoneSurface(tester);
        final env = await TestEnv.create(
          settings: step == 3
              ? {
                  'tripStart': '2027-03-15',
                  'tripEnd': '2027-03-24',
                  'tripCities': ['Tokyo', 'Kyoto'],
                  'homeCurrency': 'GBP',
                }
              : null,
        );
        await tester.pumpWidget(env.app(OnboardingScreen(initialStep: step), dark: dark));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await expectLater(
          find.byType(OnboardingScreen),
          matchesGoldenFile('goldens/onboarding_${step + 1}_${_stepNames[step]}${dark ? '_dark' : ''}.png'),
        );
      });
    }
  }

  for (var step = 0; step < _stepNames.length; step++) {
    testWidgets('onboarding step ${step + 1} survives text scale 1.5', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await tester.pumpWidget(env.app(OnboardingScreen(initialStep: step), textScale: 1.5));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      if (step == 2) {
        await expectLater(
          find.byType(OnboardingScreen),
          matchesGoldenFile('goldens/onboarding_3_consent_scale15.png'),
        );
      }
      await unmount(tester);
    });
  }

  testWidgets('the whole flow writes keys, consents, trip basics and finishes', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    final applied = <String>[];
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const OnboardingScreen();
          },
        ),
        extra: [mapsKeyApplierProvider.overrideWithValue((key) async => applied.add(key))],
      ),
    );
    await tester.pumpAndSettle();
    final store = ref.read(secretStoreProvider);
    AppSettings settings() => ref.read(settingsProvider);

    // 1 Welcome
    expect(find.text('Bilingual'), findsOneWidget);
    expect(find.textContaining('Your pocket interpreter, guide and wallet for Japan'), findsOneWidget);
    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();

    // 2 Keys
    await tester.enterText(find.widgetWithText(TextField, 'OpenAI API key'), '  sk-test-openai-1234  ');
    await tester.enterText(find.widgetWithText(TextField, 'Google Maps key'), 'AIza-test-maps-5678');
    await tester.tap(find.text('Try with sample data'));
    await tester.pumpAndSettle();
    expect(settings().demoMode, isTrue);
    await tester.tap(find.text('Save and continue'));
    await tester.pumpAndSettle();
    expect(await store.read(Secrets.kOpenAi), 'sk-test-openai-1234');
    expect(await store.read(Secrets.kMapsSdk), 'AIza-test-maps-5678');
    expect(ref.read(secretsProvider).openAiKey, 'sk-test-openai-1234');
    expect(applied, ['AIza-test-maps-5678']);

    // 3 What leaves your phone: nothing is on until the traveller agrees.
    expect(find.text('What leaves your phone'), findsOneWidget);
    expect(settings().consentVoice, isFalse);
    expect(settings().consentGoogle, isFalse);
    await tester.tap(find.text('I understand'));
    await tester.pumpAndSettle();
    expect(settings().consentVoice, isTrue);
    expect(settings().consentPlaces, isTrue);
    expect(settings().consentGoogle, isTrue);
    expect(settings().consentPhoto, isFalse);

    // 4 Trip basics
    expect(find.text('Your trip'), findsOneWidget);
    await tester.tap(find.text('Kyoto'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Osaka'));
    await tester.pumpAndSettle();
    expect(settings().tripCities, ['Kyoto', 'Osaka']);

    await tester.tap(find.text('First day in Japan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    // The picker opens on today in Japan (the harness clock is 3 Mar 2027).
    expect(settings().tripStart, '2027-03-03');

    await tester.tap(find.text('Home currency'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('EUR €'));
    await tester.pumpAndSettle();
    expect(settings().homeCurrency, 'EUR');

    await tester.enterText(find.byType(TextField), '120');
    await tester.pumpAndSettle();
    expect(settings().dailyBudgetHome, 120);
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();

    // 5 Ready
    expect(find.text('Talk'), findsOneWidget);
    expect(find.text('Lens'), findsOneWidget);
    expect(find.text('Map'), findsOneWidget);
    expect(settings().onboardingDone, isFalse);
    await tester.tap(find.text('Start'));
    await tester.pumpAndSettle();
    expect(settings().onboardingDone, isTrue);
    await unmount(tester);
  });

  testWidgets('every step can be skipped and nothing is switched on', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const OnboardingScreen();
          },
        ),
      ),
    );
    await tester.pumpAndSettle();
    final store = ref.read(secretStoreProvider);
    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'OpenAI API key'), 'sk-not-saved');
    await tester.tap(find.text('Skip for now'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Skip this step'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Skip this step'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Start'));
    await tester.pumpAndSettle();

    final s = ref.read(settingsProvider);
    expect(s.onboardingDone, isTrue);
    expect([s.consentVoice, s.consentPhoto, s.consentPlaces, s.consentGoogle], everyElement(isFalse));
    expect(s.demoMode, isFalse);
    expect(s.tripStart, isNull);
    expect(await store.read(Secrets.kOpenAi), isNull);
    await unmount(tester);
  });

  testWidgets('a consent switch changed by hand is kept by "I understand"', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const OnboardingScreen(initialStep: 2);
          },
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lens translation'));
    await tester.pumpAndSettle();
    expect(ref.read(settingsProvider).consentPhoto, isTrue);
    await tester.tap(find.text('I understand'));
    await tester.pumpAndSettle();
    final s = ref.read(settingsProvider);
    expect(s.consentPhoto, isTrue);
    expect(s.consentVoice, isFalse, reason: 'the traveller chose by hand, so nothing else is switched on');
    expect(find.text('Your trip'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('back returns to the previous step', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    await tester.pumpWidget(env.app(const OnboardingScreen(initialStep: 2)));
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Back'));
    await tester.pumpAndSettle();
    expect(find.text('Your keys'), findsOneWidget);
    await unmount(tester);
  });
}
