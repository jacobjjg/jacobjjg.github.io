import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/features/trip/item_sheet.dart';
import 'package:tabi/features/trip/itinerary_screen.dart';
import 'package:tabi/features/trip/reservation_form.dart';
import 'package:tabi/features/trip/trip_data.dart';

import '../support/harness.dart';
import 'support.dart';

// The harness clock is Wed 3 Mar 2027, 14:20 in Japan.
const _trip = {
  'onboardingDone': true,
  'tripStart': '2027-03-01',
  'tripEnd': '2027-03-10',
  'tripCities': ['Kyoto'],
};

Future<void> _seed(TestEnv env) async {
  final items = ItineraryRepository(env.db, () => env.now);
  final reservations = ReservationRepository(env.db, () => env.now);
  await items.add(
    day: '2027-03-03',
    title: 'Fushimi Inari shrine',
    startMin: 9 * 60,
    note: 'Go early, before the tour buses',
  );
  await items.add(day: '2027-03-03', title: 'Nishiki Market lunch', kind: ItineraryKind.meal, startMin: 12 * 60 + 30);
  await items.add(day: '2027-03-03', title: 'Train to Gion-Shijo', kind: ItineraryKind.transit, startMin: 17 * 60 + 45);
  await items.add(day: '2027-03-03', title: 'Buy omamori for Sam', kind: ItineraryKind.free);
  await items.add(
    day: '2027-03-03',
    title: 'Coffee at % Arabica',
    kind: ItineraryKind.meal,
    note: 'If the queue is short',
  );
  await reservations.add(
    kind: ReservationKind.restaurant,
    title: 'Kikunoi dinner',
    confirmation: 'KX-20931',
    startAt: japanInstant(2027, 3, 3, 19, 30),
    address: '459 Shimokawara-cho, Higashiyama',
  );
  await reservations.add(
    kind: ReservationKind.hotel,
    title: 'Hotel Granvia Kyoto',
    confirmation: 'GV-88120',
    startAt: japanInstant(2027, 3, 1, 15),
    endAt: japanInstant(2027, 3, 6, 11),
  );
  await reservations.add(kind: ReservationKind.flight, title: 'JL 44 Tokyo to London');
}

void main() {
  for (final dark in [false, true]) {
    final suffix = dark ? '_dark' : '';

    testWidgets('itinerary day${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: _trip);
      await _seed(env);
      await tester.pumpWidget(env.app(const ItineraryScreen(), dark: dark));
      await tester.pumpAndSettle();
      expect(find.text('Wed 3 Mar'), findsOneWidget);
      expect(find.text('6 plans'), findsOneWidget);
      expect(find.text('Kikunoi dinner'), findsOneWidget, reason: 'the reservation is on its day');
      expect(find.text('Anytime'), findsOneWidget);
      await expectLater(find.byType(ItineraryScreen), matchesGoldenFile('goldens/itinerary_day$suffix.png'));
      await unmount(tester);
    });

    testWidgets('add item sheet${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: _trip);
      await tester.pumpWidget(env.app(const ItineraryScreen(), dark: dark));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add to Wed 3 Mar'));
      await tester.pumpAndSettle();
      expect(find.byType(ItemSheet), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextField, 'What'), 'Kiyomizu-dera');
      await tester.tap(find.text('Meal'));
      await tester.pumpAndSettle();
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/itinerary_add_sheet$suffix.png'));
      await unmount(tester);
    });

    testWidgets('reservations tab${dark ? ' (dark)' : ''}', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: _trip);
      await _seed(env);
      await tester.pumpWidget(env.app(const ItineraryScreen(), dark: dark));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Reservations'));
      await tester.pumpAndSettle();
      expect(find.text('Hotel Granvia Kyoto'), findsOneWidget);
      await expectLater(find.byType(ItineraryScreen), matchesGoldenFile('goldens/itinerary_reservations$suffix.png'));
      await unmount(tester);
    });
  }

  testWidgets('itinerary day and empty day at text scale 1.5', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await _seed(env);
    await tester.pumpWidget(env.app(const ItineraryScreen(), textScale: 1.5));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await expectLater(find.byType(ItineraryScreen), matchesGoldenFile('goldens/itinerary_day_scale15.png'));
    await tester.tap(find.bySemanticsLabel('Thu 4 Mar'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Nothing planned for Thu 4 Mar'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('reservation form', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    final r = await ReservationRepository(env.db, () => env.now).add(
      kind: ReservationKind.hotel,
      title: 'Hotel Granvia Kyoto',
      confirmation: 'GV-88120',
      startAt: japanInstant(2027, 3, 1, 15),
      endAt: japanInstant(2027, 3, 6, 11),
      address: 'JR Kyoto Station, Karasuma Chuo-guchi',
    );
    await tester.pumpWidget(env.app(ReservationFormScreen(existing: r)));
    await tester.pumpAndSettle();
    await expectLater(find.byType(ReservationFormScreen), matchesGoldenFile('goldens/reservation_form.png'));

    // The copy button puts the confirmation code on the clipboard.
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String?;
      return null;
    });
    await tester.tap(find.bySemanticsLabel('Copy confirmation code'));
    await tester.pumpAndSettle();
    expect(copied, 'GV-88120');
    await unmount(tester);
  });

  testWidgets('with no trip dates the next seven days are offered', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true});
    await tester.pumpWidget(env.app(const ItineraryScreen()));
    await tester.pumpAndSettle();
    for (final label in ['Wed 3 Mar, today', 'Thu 4 Mar', 'Tue 9 Mar']) {
      expect(find.bySemanticsLabel(label), findsOneWidget);
    }
    expect(find.bySemanticsLabel('Wed 10 Mar'), findsNothing);
    expect(find.text('Nothing planned for Wed 3 Mar'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('adding an item puts it on the selected day', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await tester.pumpWidget(env.app(const ItineraryScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Thu 4 Mar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add to Thu 4 Mar'));
    await tester.pumpAndSettle();

    // Nothing can be added without a title.
    await tester.tap(find.text('Add'));
    await tester.pumpAndSettle();
    expect(find.byType(ItemSheet), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'What'), 'Arashiyama bamboo grove');
    await tester.enterText(find.widgetWithText(TextField, 'Note (optional)'), 'Rent bikes at the station');
    await tester.tap(find.text('Travel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add'));
    await tester.pumpAndSettle();

    expect(find.byType(ItemSheet), findsNothing);
    expect(find.text('Arashiyama bamboo grove'), findsOneWidget);
    final row = (await env.db.select(env.db.itineraryItems).get()).single;
    expect(row.day, '2027-03-04');
    expect(row.kind, ItineraryKind.transit);
    expect(row.note, 'Rent bikes at the station');
    expect(row.startMin, isNull);
    await unmount(tester);
  });

  testWidgets('swipe to delete, then Undo brings the item back', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await _seed(env);
    await tester.pumpWidget(env.app(const ItineraryScreen()));
    await tester.pumpAndSettle();

    await tester.drag(find.text('Nishiki Market lunch'), const Offset(-360, 0));
    await tester.pumpAndSettle();
    expect(find.text('Nishiki Market lunch'), findsNothing);
    expect(find.text('5 plans'), findsOneWidget);
    expect(find.text('Removed "Nishiki Market lunch"'), findsOneWidget);
    final repo = ItineraryRepository(env.db, () => env.now);
    expect(await repo.day('2027-03-03'), hasLength(4));

    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(find.text('Nishiki Market lunch'), findsOneWidget);
    expect(await repo.day('2027-03-03'), hasLength(5));

    // A reservation in the timeline cannot be swiped away by accident.
    await tester.drag(find.text('Kikunoi dinner'), const Offset(-360, 0));
    await tester.pumpAndSettle();
    expect(find.text('Kikunoi dinner'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('dragging reorders the Anytime items and the order is stored', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await _seed(env);
    await tester.pumpWidget(env.app(const ItineraryScreen()));
    await tester.pumpAndSettle();
    final repo = ItineraryRepository(env.db, () => env.now);
    List<String> anytime(List<ItineraryItem> rows) => [
      for (final r in rows)
        if (r.startMin == null) r.title,
    ];
    expect(anytime(await repo.day('2027-03-03')), ['Buy omamori for Sam', 'Coffee at % Arabica']);

    final handle = find.bySemanticsLabel('Drag to reorder Coffee at % Arabica');
    await tester.ensureVisible(handle);
    await tester.pumpAndSettle();
    final gesture = await tester.startGesture(tester.getCenter(handle));
    await tester.pump(const Duration(milliseconds: 100));
    await gesture.moveBy(const Offset(0, -30));
    await tester.pump();
    await gesture.moveBy(const Offset(0, -70));
    await tester.pump();
    await gesture.up();
    await tester.pumpAndSettle();

    expect(anytime(await repo.day('2027-03-03')), ['Coffee at % Arabica', 'Buy omamori for Sam']);
    final first = tester.getTopLeft(find.text('Coffee at % Arabica')).dy;
    final second = tester.getTopLeft(find.text('Buy omamori for Sam')).dy;
    expect(first, lessThan(second));
    await unmount(tester);
  });

  testWidgets('tapping an item edits it; Delete in the sheet can be undone', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await _seed(env);
    await tester.pumpWidget(env.app(const ItineraryScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fushimi Inari shrine'));
    await tester.pumpAndSettle();
    expect(find.text('Edit plan'), findsOneWidget);
    expect(find.text('09:00'), findsWidgets);
    await tester.enterText(find.widgetWithText(TextField, 'What'), 'Fushimi Inari at dawn');
    await tester.tap(find.text('No time'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    final repo = ItineraryRepository(env.db, () => env.now);
    final edited = (await repo.day('2027-03-03')).firstWhere((r) => r.title == 'Fushimi Inari at dawn');
    expect(edited.startMin, isNull);

    await tester.tap(find.text('Fushimi Inari at dawn'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete'));
    await tester.pumpAndSettle();
    expect(find.text('Fushimi Inari at dawn'), findsNothing);
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(find.text('Fushimi Inari at dawn'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('a new reservation is saved from the form', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: _trip);
    await tester.pumpWidget(env.app(const ItineraryScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reservations'));
    await tester.pumpAndSettle();
    expect(find.text('No reservations yet'), findsOneWidget);
    await tester.tap(find.text('Add reservation'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Train'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Title'), 'Nozomi 225 to Tokyo');
    await tester.enterText(find.widgetWithText(TextField, 'Confirmation code'), 'ex-7781');
    await tester.pumpAndSettle();

    // Pick the start: the date picker opens on today in Japan, then the time.
    await tester.tap(find.text('Starts'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    expect(find.text('3 Mar, 12:00'), findsOneWidget);

    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.text('Nozomi 225 to Tokyo'), findsOneWidget);
    final saved = (await env.db.select(env.db.reservations).get()).single;
    expect(saved.kind, ReservationKind.train);
    expect(saved.confirmation, 'ex-7781');
    expect(saved.startAt!.toUtc(), japanInstant(2027, 3, 3, 12));

    // And it is now on that day's plan.
    await tester.tap(find.text('Plan'));
    await tester.pumpAndSettle();
    expect(find.text('Nozomi 225 to Tokyo'), findsOneWidget);
    expect(find.text('12:00'), findsOneWidget);
    await unmount(tester);
  });
}
