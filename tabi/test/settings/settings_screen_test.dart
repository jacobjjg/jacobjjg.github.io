import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show ProviderListenable;
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/config/secrets.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/providers.dart';
import 'package:tabi/features/settings/app_info.dart';
import 'package:tabi/features/settings/settings_screen.dart';
import 'package:tabi/features/settings/trip_fields.dart';
import 'package:tabi/features/settings/usage.dart';
import 'package:tabi/features/trip/trip_data.dart';

import '../support/harness.dart';
import '../trip/support.dart';

const _trip = {
  'onboardingDone': true,
  'tripStart': '2027-03-01',
  'tripEnd': '2027-03-10',
  'tripCities': ['Kyoto', 'Osaka'],
  'homeCurrency': 'GBP',
  'dailyBudgetHome': 120,
  'openingCashJpy': 30000,
  'consentVoice': true,
  'consentPlaces': true,
  'consentGoogle': true,
};

final _version = appVersionProvider.overrideWith((ref) async => '0.1.0 (1)');
final _secrets = initialSecretsProvider.overrideWithValue(
  const Secrets(openAiKey: 'sk-fake-test-9f3a', mapsSdkKey: 'AIzaSyD-abcdefghijklmnopq7Kx2'),
);

Future<void> _seedUsage(TestEnv env) async {
  Future<void> row(DateTime ts, String kind, int micros, {int seconds = 0}) => env.db.into(env.db.usageLedger).insert(
        UsageLedgerCompanion.insert(
          ts: ts,
          kind: kind,
          model: 'test',
          costUsdMicros: Value(micros),
          streamSeconds: Value(seconds),
        ),
      );
  // Today in Japan is 3 Mar 2027 (the harness clock is 14:20 that day).
  await row(japanInstant(2027, 3, 3, 9, 30), 'translate', 4200000, seconds: 1260);
  await row(japanInstant(2027, 3, 3, 12, 5), 'vision', 310000);
  await row(japanInstant(2027, 3, 3, 12, 6), 'vision', 290000);
  await row(japanInstant(2027, 3, 3, 13), 'extract', 40000);
  // Earlier in the trip.
  await row(japanInstant(2027, 3, 2, 18), 'translate', 6100000, seconds: 1800);
}

Finder get _list => find.descendant(of: find.byType(SettingsScreen), matching: find.byType(Scrollable)).first;

/// Scrolls the settings list until [target] sits mid-screen.
Future<void> _reveal(WidgetTester tester, Finder target) async {
  await tester.scrollUntilVisible(target, 200, scrollable: _list);
  await Scrollable.ensureVisible(tester.element(target), alignment: 0.5);
  await tester.pumpAndSettle();
}

/// Scrolls so that [target] is at the top of the list (or as near as the
/// end of the list allows).
Future<void> _revealAtTop(WidgetTester tester, Finder target) async {
  await tester.scrollUntilVisible(target, 200, scrollable: _list);
  await Scrollable.ensureVisible(tester.element(target));
  await tester.pumpAndSettle();
}

/// Reads a provider's first value while keeping it listened to (a stream
/// provider with no listener stays paused).
Future<T> _first<T>(ProviderContainer c, ProviderListenable<AsyncValue<T>> provider) async {
  final sub = c.listen(provider, (_, _) {});
  for (var i = 0; i < 200 && !sub.read().hasValue; i++) {
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
  final value = sub.read().requireValue;
  sub.close();
  return value;
}

void main() {
  for (final dark in [false, true]) {
    testWidgets('settings top and scrolled${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: _trip);
      await _seedUsage(env);
      await tester.pumpWidget(env.app(const SettingsScreen(), dark: dark, extra: [_version, _secrets]));
      await tester.pumpAndSettle();
      expect(find.text('Set · ends in 9f3a'), findsOneWidget);
      expect(find.textContaining('sk-proj'), findsNothing, reason: 'a key is never shown in full');
      final suffix = dark ? '_dark' : '';
      await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_top$suffix.png'));

      await _revealAtTop(tester, find.text('Interpreter'));
      await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_interpreter$suffix.png'));

      await _revealAtTop(tester, find.text('Privacy and data'));
      await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_privacy$suffix.png'));

      await _revealAtTop(tester, find.text('Usage and cost'));
      await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_usage$suffix.png'));

      await tester.scrollUntilVisible(find.text('Weather data by Open-Meteo.com'), 300, scrollable: _list);
      await tester.drag(_list, const Offset(0, -600));
      await tester.pumpAndSettle();
      for (final line in aboutAttributions) {
        expect(find.text(line), findsOneWidget);
      }
      expect(find.text('Bilingual'), findsOneWidget);
      expect(find.text('Version 0.1.0 (1)'), findsOneWidget);
      expect(find.textContaining('Machine translation can be wrong'), findsOneWidget);
      await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_about$suffix.png'));
      await unmount(tester);
    });
  }

  testWidgets('settings at text scale 1.5, top and scrolled', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await _seedUsage(env);
    await tester.pumpWidget(env.app(const SettingsScreen(), textScale: 1.5, extra: [_version, _secrets]));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_top_scale15.png'));

    await _revealAtTop(tester, find.text('Interpreter'));
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_interpreter_scale15.png'));

    await _revealAtTop(tester, find.text('Privacy and data'));
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_privacy_scale15.png'));

    await _revealAtTop(tester, find.text('Usage and cost'));
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_usage_scale15.png'));

    // Walk the whole page: nothing may overflow at this text size.
    await tester.drag(_list, const Offset(0, 20000));
    await tester.pumpAndSettle();
    for (var i = 0; i < 24; i++) {
      await tester.drag(_list, const Offset(0, -500));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    }
    await unmount(tester);
  });

  testWidgets('switches and choices write the documented settings keys', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true});
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const SettingsScreen();
          },
        ),
        extra: [_version],
      ),
    );
    await tester.pumpAndSettle();
    AppSettings s() => ref.read(settingsProvider);

    Future<void> tapText(String text) async {
      await _reveal(tester, find.text(text));
      await tester.tap(find.text(text));
      await tester.pumpAndSettle();
    }

    await tapText('Demo mode');
    expect(s().demoMode, isTrue);
    await tapText('Hold');
    expect(s().talkMode, TalkMode.hold);
    await tapText('Face to face');
    expect(s().talkLayout, TalkLayout.faceToFace);
    await tapText('5 min');
    expect(s().idleSeconds, 300);
    await tapText('Show romaji');
    expect(s().showRomaji, isFalse);
    await tapText('Keep the source transcript');
    expect(s().keepSourceTranscript, isFalse);
    await tapText('Flexible voice engine (fallback)');
    expect(s().usePromptedEngine, isTrue);
    await tapText('Enhance automatically');
    expect(s().lensAutoEnhance, isTrue);
    await tapText('Spot places in conversations');
    expect(s().connectorEnabled, isFalse);
    await tapText('Dark');
    expect(s().theme, ThemeChoice.dark);
    await tapText('Outdoor mode');
    expect(s().outdoorMode, isTrue);
    await tapText('Voice interpreter');
    expect(s().consentVoice, isTrue);
    await tapText('Photo enhance');
    expect(s().consentPhoto, isTrue);
    await tapText('Place detection');
    expect(s().consentPlaces, isTrue);
    await tapText('Maps, search and directions');
    expect(s().consentGoogle, isTrue);
    await tapText('Forever');
    expect(s().retentionDays, 0);
    await tapText('90 days');
    expect(s().retentionDays, 90);
    await unmount(tester);
  });

  testWidgets('keys are edited in a dialog and only the last four characters show', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true});
    final applied = <String>[];
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const SettingsScreen();
          },
        ),
        extra: [_version, mapsKeyApplierProvider.overrideWithValue((k) async => applied.add(k))],
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Not set'), findsWidgets);

    await _reveal(tester, find.text('OpenAI key'));
    await tester.tap(find.text('OpenAI key'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'sk-fake-test-WXYZ');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(ref.read(secretsProvider).openAiKey, 'sk-fake-test-WXYZ');
    expect(find.text('Set · ends in WXYZ'), findsOneWidget);
    expect(find.textContaining('sk-live'), findsNothing);

    await tester.tap(find.text('Google Maps key'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'AIza-0123456789abcdQRST');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(ref.read(secretsProvider).mapsSdkKey, 'AIza-0123456789abcdQRST');
    expect(applied, ['AIza-0123456789abcdQRST']);
    expect(find.text('Not set · using the Maps key'), findsOneWidget);

    await tester.tap(find.text('Places and Routes key (optional)'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'AIza-rest-0123456789LMNO');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(ref.read(secretsProvider).googleRestKey, 'AIza-rest-0123456789LMNO');

    // Remove the OpenAI key again.
    await tester.tap(find.text('OpenAI key'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();
    expect(ref.read(secretsProvider).hasOpenAi, isFalse);
    await unmount(tester);
  });

  testWidgets('money and trip values are edited in dialogs', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true});
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const SettingsScreen();
          },
        ),
        extra: [_version],
      ),
    );
    await tester.pumpAndSettle();
    AppSettings s() => ref.read(settingsProvider);

    Future<void> edit(String row, String value) async {
      await _reveal(tester, find.text(row));
      await tester.tap(find.text(row));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), value);
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
    }

    await edit('Daily budget', '150');
    expect(s().dailyBudgetHome, 150);
    await edit('Cash you start with', '30,000');
    expect(s().openingCashJpy, 30000);
    await edit('My card\'s foreign fee', '2.5');
    expect(s().cardFeePercent, 2.5);
    await edit('Exchange rate', '152.40');
    expect(s().manualRate, '152.4');
    expect(find.text('1 USD = ¥152.4 (set by you)'), findsOneWidget);

    // A bad rate is refused with a plain message and nothing changes.
    await tester.tap(find.text('Exchange rate'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'abc');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.text('Enter a rate, for example 152.4'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(s().manualRate, '152.4');

    await edit('Daily cap', '25');
    expect(s().dailyCapUsd, 25);
    await unmount(tester);
  });

  testWidgets('delete all my data needs the typed word, then wipes database, settings and keys', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await _seedUsage(env);
    await ItineraryRepository(env.db, () => env.now).add(day: '2027-03-03', title: 'Fushimi Inari');
    late WidgetRef ref;
    await tester.pumpWidget(
      env.app(
        Consumer(
          builder: (context, r, _) {
            ref = r;
            return const SettingsScreen();
          },
        ),
        extra: [_version],
      ),
    );
    await tester.pumpAndSettle();
    await ref.read(secretsProvider.notifier).set(Secrets.kOpenAi, 'sk-fake-test-WXYZ');
    await ref.read(secretsProvider.notifier).set(Secrets.kMapsSdk, 'AIza-0123456789abcdQRST');
    final store = ref.read(secretStoreProvider);

    await _reveal(tester, find.text('Delete all my data'));
    await tester.tap(find.text('Delete all my data'));
    await tester.pumpAndSettle();
    await _reveal(tester, find.text('Delete everything'));
    await expectLater(find.byType(SettingsScreen), matchesGoldenFile('goldens/settings_delete_confirm.png'));

    // The button does nothing until the word is typed exactly.
    await tester.tap(find.text('Delete everything'));
    await tester.pumpAndSettle();
    expect(ref.read(settingsProvider).tripStart, '2027-03-01');
    await tester.enterText(find.widgetWithText(TextField, 'Type DELETE to confirm'), 'delete');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete everything'));
    await tester.pumpAndSettle();
    expect(await env.db.select(env.db.itineraryItems).get(), hasLength(1));

    await tester.enterText(find.widgetWithText(TextField, 'Type DELETE to confirm'), 'DELETE');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete everything'));
    await tester.pumpAndSettle();

    expect(await env.db.select(env.db.itineraryItems).get(), isEmpty);
    expect(await env.db.select(env.db.usageLedger).get(), isEmpty);
    expect(await env.db.select(env.db.placeLists).get(), hasLength(AppDatabase.systemLists.length));
    final s = ref.read(settingsProvider);
    expect(s.onboardingDone, isFalse);
    expect(s.tripStart, isNull);
    expect(s.consentVoice, isFalse);
    expect(env.prefs.getString('settings_v1'), isNull);
    expect(ref.read(secretsProvider).hasOpenAi, isFalse);
    expect(await store.read(Secrets.kOpenAi), isNull);
    expect(await store.read(Secrets.kMapsSdk), isNull);
    await unmount(tester);
  });

  test('deleteAllData clears the three stores', () async {
    final env = await TestEnv.create(settings: _trip);
    final c = env.container();
    await ItineraryRepository(env.db, () => env.now).add(day: '2027-03-03', title: 'Fushimi Inari');
    await c.read(secretsProvider.notifier).set(Secrets.kGoogleRest, 'AIza-rest');
    await deleteAllData(
      db: c.read(dbProvider),
      settings: c.read(settingsProvider.notifier),
      secrets: c.read(secretsProvider.notifier),
    );
    expect(await env.db.select(env.db.itineraryItems).get(), isEmpty);
    expect(c.read(settingsProvider).homeCurrency, 'USD');
    expect(c.read(secretsProvider).googleRestKey, isNull);
    await env.dispose();
  });

  test('usage totals are grouped per kind for today and the trip', () async {
    final env = await TestEnv.create(settings: _trip);
    await _seedUsage(env);
    // Outside the trip dates: must not count towards the trip.
    await env.db.into(env.db.usageLedger).insert(
          UsageLedgerCompanion.insert(
            ts: japanInstant(2027, 2, 20, 10),
            kind: 'translate',
            model: 'test',
            costUsdMicros: const Value(9000000),
          ),
        );
    final c = env.container();
    final today = await _first(c, todayUsageProvider);
    expect(today.byKind.keys.toSet(), {'translate', 'vision', 'extract'});
    expect(today.byKind['vision']!.calls, 2);
    expect(today.byKind['vision']!.costMicros, 600000);
    expect(today.byKind['translate']!.streamSeconds, 1260);
    expect(today.total.costMicros, 4840000);
    expect(await _first(c, todayCostUsdProvider), closeTo(4.84, 1e-9));
    expect(await c.read(usageRepositoryProvider).todayCostUsd(env.now), closeTo(4.84, 1e-9));

    final trip = await _first(c, tripUsageProvider);
    expect(trip.total.costMicros, 4840000 + 6100000);
    expect(trip.byKind['translate']!.costMicros, 10300000);
    // Stop listening before closing the database, or the close waits for ever.
    c.dispose();
    await env.dispose();
  });

  test('today is bounded by the Japan day, not the UTC day', () async {
    final env = await TestEnv.create();
    Future<void> row(DateTime ts) => env.db.into(env.db.usageLedger).insert(
          UsageLedgerCompanion.insert(ts: ts, kind: 'vision', model: 'test', costUsdMicros: const Value(1000000)),
        );
    await row(japanInstant(2027, 3, 3, 0, 5)); // 15:05 UTC on 2 Mar: today in Japan
    await row(japanInstant(2027, 3, 2, 23, 55)); // yesterday in Japan
    await row(japanInstant(2027, 3, 4, 0, 1)); // tomorrow in Japan
    final c = env.container();
    expect(await _first(c, todayCostUsdProvider), closeTo(1, 1e-9));
    // With no trip dates the second total covers everything.
    expect((await _first(c, tripUsageProvider)).total.costMicros, 3000000);
    c.dispose();
    await env.dispose();
  });

  test('usage helpers', () {
    expect(formatUsdMicros(0), r'$0.00');
    expect(formatUsdMicros(4840000), r'$4.84');
    expect(formatUsdMicros(4995000), r'$5.00');
    expect(formatUsdMicros(1234560000), r'$1,234.56');
    expect(usageKindLabel('translate'), 'Interpreter');
    expect(usageKindLabel('something_new'), 'Other');
    expect(secretStatus(null), 'Not set');
    expect(secretStatus('short'), 'Set');
    expect(secretStatus('sk-fake-test-9f3a'), 'Set · ends in 9f3a');
    expect(parseAmount('1,250.50'), 1250.5);
    expect(parseAmount('-3'), isNull);
    expect(parseAmount('abc'), isNull);
    expect(formatAmount(120), '120');
    expect(formatAmount(120.5), '120.50');
  });
}
