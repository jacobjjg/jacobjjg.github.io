import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/design/widgets.dart';
import 'package:tabi/features/today/today_screen.dart';
import 'package:tabi/features/today/weather.dart';
import 'package:tabi/features/trip/trip_data.dart';

import '../support/harness.dart';
import '../trip/support.dart';

// The harness clock is 2027-03-03 05:20 UTC, which is Wed 3 Mar 14:20 in Japan.

const _preTrip = {
  'tripStart': '2027-03-15',
  'tripEnd': '2027-03-24',
  'tripCities': ['Tokyo', 'Kyoto'],
};

const _inTrip = {
  'tripStart': '2027-03-01',
  'tripEnd': '2027-03-10',
  'tripCities': ['Kyoto', 'Osaka'],
};

final _weather = weatherClientProvider.overrideWithValue(const FakeWeather());

Future<void> _seedDay(TestEnv env) async {
  final items = ItineraryRepository(env.db, () => env.now);
  final reservations = ReservationRepository(env.db, () => env.now);
  await items.add(day: '2027-03-03', title: 'Fushimi Inari shrine', kind: ItineraryKind.visit, startMin: 9 * 60);
  await items.add(
    day: '2027-03-03',
    title: 'Nishiki Market lunch',
    kind: ItineraryKind.meal,
    startMin: 15 * 60,
    note: 'Try the tamagoyaki stall near the east gate',
  );
  await items.add(day: '2027-03-03', title: 'Gion evening walk', kind: ItineraryKind.visit, startMin: 18 * 60 + 30);
  await items.add(day: '2027-03-03', title: 'Buy omamori for Sam', kind: ItineraryKind.free);
  await reservations.add(
    kind: ReservationKind.restaurant,
    title: 'Kikunoi dinner',
    confirmation: 'KX-20931',
    startAt: japanInstant(2027, 3, 3, 20),
  );
  final checklist = ChecklistRepository(env.db, env.pack);
  await checklist.setDone('day-key@2027-03-03', true);
  await checklist.setDone('day-cash@2027-03-03', true);
}

void main() {
  for (final dark in [false, true]) {
    final suffix = dark ? '_dark' : '';

    testWidgets('today before the trip${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: _preTrip);
      await ChecklistRepository(env.db, env.pack).setDone('pre-passport', true);
      await tester.pumpWidget(env.app(const TodayScreen(), dark: dark, extra: [_weather]));
      await tester.pumpAndSettle();
      expect(find.text('days to Tokyo'), findsOneWidget);
      expect(find.text('12'), findsOneWidget);
      expect(find.text(weatherAttribution), findsOneWidget);
      await expectLater(find.byType(TodayScreen), matchesGoldenFile('goldens/today_pretrip$suffix.png'));
      await unmount(tester);
    });

    testWidgets('today during the trip${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: _inTrip);
      await _seedDay(env);
      await tester.pumpWidget(env.app(const TodayScreen(), dark: dark, extra: [_weather]));
      await tester.pumpAndSettle();
      expect(find.text('Nishiki Market lunch'), findsOneWidget);
      expect(find.text('15:00'), findsOneWidget);
      await expectLater(find.byType(TodayScreen), matchesGoldenFile('goldens/today_intrip$suffix.png'));
      await unmount(tester);
    });

    testWidgets('today with nothing set up${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await tester.pumpWidget(
        env.app(
          const TodayScreen(),
          dark: dark,
          extra: [weatherClientProvider.overrideWithValue(const FakeWeather(null))],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Nothing planned'), findsOneWidget);
      expect(find.text(weatherAttribution), findsNothing);
      await expectLater(find.byType(TodayScreen), matchesGoldenFile('goldens/today_empty$suffix.png'));
      await unmount(tester);
    });
  }

  testWidgets('today at text scale 1.5 keeps the quick actions on screen', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _inTrip);
    await _seedDay(env);
    await tester.pumpWidget(env.app(const TodayScreen(), textScale: 1.5, extra: [_weather]));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(TodayScreen), matchesGoldenFile('goldens/today_intrip_scale15.png'));
    await unmount(tester);
  });

  testWidgets('today before the trip at text scale 1.5', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _preTrip);
    await tester.pumpWidget(env.app(const TodayScreen(), textScale: 1.5, extra: [_weather]));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(TodayScreen), matchesGoldenFile('goldens/today_pretrip_scale15.png'));
    await unmount(tester);
  });

  testWidgets('quick actions are visible without scrolling at 390x844', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _inTrip);
    await _seedDay(env);
    await tester.pumpWidget(env.app(const TodayScreen(), extra: [_weather]));
    await tester.pumpAndSettle();
    // The tab bar takes 64 px plus the home indicator; leave room for both.
    for (final label in ['Talk', 'Lens', 'Convert', 'Take me home']) {
      final rect = tester.getRect(find.widgetWithText(TabiCard, label));
      expect(rect.bottom, lessThan(844 - 64 - 34), reason: '$label tile is below the fold');
    }
    await unmount(tester);
  });

  testWidgets('tapping a checklist row toggles it and extra cards are shown', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _preTrip);
    await tester.pumpWidget(
      env.app(
        const TodayScreen(extraCards: [TabiCard(child: Text('Coordinator card'))]),
        extra: [_weather],
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Coordinator card'), findsOneWidget);
    expect(find.text('0 of 14'), findsOneWidget);
    final row = find.textContaining('Check your passport');
    await tester.ensureVisible(row);
    await tester.pumpAndSettle();
    await tester.tap(row);
    await tester.pumpAndSettle();
    expect(find.text('1 of 14'), findsOneWidget);
    await tester.tap(row);
    await tester.pumpAndSettle();
    expect(find.text('0 of 14'), findsOneWidget);
    await unmount(tester);
  });
}
