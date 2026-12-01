import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/features/trip/trip_data.dart';

import '../support/harness.dart';

void main() {
  late TestEnv env;
  late ItineraryRepository items;
  late ReservationRepository reservations;

  setUp(() async {
    env = await TestEnv.create();
    items = ItineraryRepository(env.db, () => env.now);
    reservations = ReservationRepository(env.db, () => env.now);
  });

  tearDown(() => env.dispose());

  group('itinerary', () {
    test('timed items come first in time order, then Anytime items in the order added', () async {
      await items.add(day: '2027-03-03', title: 'Souvenirs');
      await items.add(day: '2027-03-03', title: 'Dinner', kind: ItineraryKind.meal, startMin: 19 * 60);
      await items.add(day: '2027-03-03', title: 'Postcards');
      await items.add(day: '2027-03-03', title: 'Shrine', startMin: 9 * 60);
      await items.add(day: '2027-03-04', title: 'Another day', startMin: 8 * 60);

      final day = await items.day('2027-03-03');
      expect([for (final i in day) i.title], ['Shrine', 'Dinner', 'Souvenirs', 'Postcards']);
      expect((await items.day('2027-03-04')).single.title, 'Another day');
    });

    test('add trims text, drops an empty note and appends to the end', () async {
      final a = await items.add(day: '2027-03-03', title: '  Shrine  ', note: '   ');
      final b = await items.add(day: '2027-03-03', title: 'Market', note: ' cash only ');
      expect(a.title, 'Shrine');
      expect(a.note, isNull);
      expect(b.note, 'cash only');
      expect(b.sortOrder, greaterThan(a.sortOrder));
      expect(a.kind, ItineraryKind.visit);
    });

    test('reorder persists the new order of the Anytime items', () async {
      final a = await items.add(day: '2027-03-03', title: 'A');
      final b = await items.add(day: '2027-03-03', title: 'B');
      final c = await items.add(day: '2027-03-03', title: 'C');
      final d = await items.add(day: '2027-03-03', title: 'D');
      final e = await items.add(day: '2027-03-03', title: 'E');

      await items.reorder('2027-03-03', [e.id, c.id, a.id, d.id, b.id]);
      expect([for (final i in await items.day('2027-03-03')) i.title], ['E', 'C', 'A', 'D', 'B']);

      // A new item still lands at the end.
      await items.add(day: '2027-03-03', title: 'F');
      expect([for (final i in await items.day('2027-03-03')) i.title], ['E', 'C', 'A', 'D', 'B', 'F']);
    });

    test('reorder ignores ids from another day', () async {
      final a = await items.add(day: '2027-03-03', title: 'A');
      final other = await items.add(day: '2027-03-04', title: 'Other');
      await items.reorder('2027-03-03', [other.id, a.id]);
      expect((await items.day('2027-03-04')).single.sortOrder, other.sortOrder);
    });

    test('soft delete hides an item and undo brings it back in place', () async {
      final a = await items.add(day: '2027-03-03', title: 'A');
      final b = await items.add(day: '2027-03-03', title: 'B');
      await items.add(day: '2027-03-03', title: 'C');

      await items.softDelete(b.id);
      expect([for (final i in await items.day('2027-03-03')) i.title], ['A', 'C']);
      // The row is kept so it can come back.
      final raw = await env.db.select(env.db.itineraryItems).get();
      expect(raw, hasLength(3));
      expect(raw.firstWhere((r) => r.id == b.id).deletedAt, isNotNull);

      await items.restore(b.id);
      expect([for (final i in await items.day('2027-03-03')) i.title], ['A', 'B', 'C']);
      expect(a.id, isNot(b.id));
    });

    test('set time moves an item between Anytime and the timeline', () async {
      final a = await items.add(day: '2027-03-03', title: 'A');
      await items.add(day: '2027-03-03', title: 'B', startMin: 600);

      await items.setTime(a.id, 540);
      var day = await items.day('2027-03-03');
      expect([for (final i in day) (i.title, i.startMin)], [('A', 540), ('B', 600)]);

      await items.setTime(a.id, null);
      day = await items.day('2027-03-03');
      expect([for (final i in day) (i.title, i.startMin)], [('B', 600), ('A', null)]);
    });

    test('edit changes title, kind, time and note', () async {
      final a = await items.add(day: '2027-03-03', title: 'A', note: 'old');
      await items.edit(a.id, title: 'Lunch', kind: ItineraryKind.meal, startMin: 750, note: '');
      final row = (await items.day('2027-03-03')).single;
      expect(row.title, 'Lunch');
      expect(row.kind, ItineraryKind.meal);
      expect(row.startMin, 750);
      expect(row.note, isNull);
    });

    test('watchDay emits again when the day changes', () async {
      final seen = <List<String>>[];
      final sub = items.watchDay('2027-03-03').listen((rows) => seen.add([for (final r in rows) r.title]));
      await pumpEventQueue();
      await items.add(day: '2027-03-03', title: 'A');
      await pumpEventQueue();
      expect(seen.first, isEmpty);
      expect(seen.last, ['A']);
      await sub.cancel();
    });
  });

  group('reservations', () {
    test('CRUD with soft delete', () async {
      final hotel = await reservations.add(
        kind: ReservationKind.hotel,
        title: ' Hotel Gracery ',
        confirmation: ' HG-1 ',
        startAt: japanInstant(2027, 3, 3, 15),
        endAt: japanInstant(2027, 3, 6, 11),
        address: 'Kabukicho 1-19-1',
        notes: '',
      );
      expect(hotel.title, 'Hotel Gracery');
      expect(hotel.confirmation, 'HG-1');
      expect(hotel.notes, isNull);

      await reservations.edit(
        hotel.id,
        kind: ReservationKind.hotel,
        title: 'Hotel Gracery Shinjuku',
        confirmation: 'HG-2',
        startAt: hotel.startAt,
        endAt: japanInstant(2027, 3, 7, 11),
        address: hotel.address,
        notes: 'Late check-in agreed',
      );
      final edited = await reservations.byId(hotel.id);
      expect(edited!.title, 'Hotel Gracery Shinjuku');
      expect(edited.confirmation, 'HG-2');
      expect(japanDayOf(edited.endAt!), '2027-03-07');
      expect(edited.notes, 'Late check-in agreed');

      await reservations.softDelete(hotel.id);
      expect(await reservations.watchAll().first, isEmpty);
      await reservations.restore(hotel.id);
      expect((await reservations.watchAll().first).single.id, hotel.id);
    });

    test('dated reservations are listed in date order, undated last', () async {
      await reservations.add(kind: ReservationKind.other, title: 'Undated');
      await reservations.add(kind: ReservationKind.train, title: 'Later', startAt: japanInstant(2027, 3, 5, 9));
      await reservations.add(kind: ReservationKind.flight, title: 'Sooner', startAt: japanInstant(2027, 3, 1, 9));
      expect([for (final r in await reservations.watchAll().first) r.title], ['Sooner', 'Later', 'Undated']);
    });
  });

  group('day timeline', () {
    test('a reservation shows up on its start day, in time order with the plans', () async {
      final timeline = TimelineRepository(items, reservations);
      await items.add(day: '2027-03-03', title: 'Shrine', startMin: 9 * 60);
      await items.add(day: '2027-03-03', title: 'Stroll');
      await items.add(day: '2027-03-03', title: 'Late drinks', startMin: 22 * 60);
      await reservations.add(
        kind: ReservationKind.restaurant,
        title: 'Kikunoi',
        confirmation: 'KX-1',
        startAt: japanInstant(2027, 3, 3, 19, 30),
      );
      await reservations.add(kind: ReservationKind.train, title: 'Other day', startAt: japanInstant(2027, 3, 4, 8));
      await reservations.add(kind: ReservationKind.other, title: 'No date');

      final day = await timeline.watchDay('2027-03-03').first;
      expect([for (final e in day) e.title], ['Shrine', 'Kikunoi', 'Late drinks', 'Stroll']);
      final booking = day[1];
      expect(booking.isReservation, isTrue);
      expect(booking.startMin, 19 * 60 + 30);
      expect(booking.note, 'Ref KX-1');
      expect((await timeline.watchDay('2027-03-04').first).single.title, 'Other day');
    });

    test('the day is the Japan calendar day, whatever the phone clock says', () async {
      // 00:30 on 4 Mar in Japan is still 3 Mar in UTC.
      final r = await reservations.add(
        kind: ReservationKind.flight,
        title: 'Red-eye',
        startAt: japanInstant(2027, 3, 4, 0, 30),
      );
      expect(r.startAt!.toUtc().day, 3);
      expect(buildTimeline('2027-03-04', const [], [r]).single.title, 'Red-eye');
      expect(buildTimeline('2027-03-03', const [], [r]), isEmpty);
    });

    test('a hotel appears at check-in and again at check-out', () async {
      final hotel = await reservations.add(
        kind: ReservationKind.hotel,
        title: 'Hotel Gracery',
        startAt: japanInstant(2027, 3, 3, 15),
        endAt: japanInstant(2027, 3, 6, 11),
      );
      final checkIn = buildTimeline('2027-03-03', const [], [hotel]).single;
      expect(checkIn.title, 'Check in: Hotel Gracery');
      expect(checkIn.startMin, 15 * 60);
      expect(buildTimeline('2027-03-04', const [], [hotel]), isEmpty);
      final checkOut = buildTimeline('2027-03-06', const [], [hotel]).single;
      expect(checkOut.title, 'Check out: Hotel Gracery');
      expect(checkOut.startMin, 11 * 60);
      expect(checkOut.key, isNot(checkIn.key));
    });

    test('a deleted reservation leaves the timeline and the stream updates', () async {
      final timeline = TimelineRepository(items, reservations);
      final r = await reservations.add(
        kind: ReservationKind.activity,
        title: 'teamLab',
        startAt: japanInstant(2027, 3, 3, 13),
      );
      final seen = <List<String>>[];
      final sub = timeline.watchDay('2027-03-03').listen((e) => seen.add([for (final x in e) x.title]));
      await pumpEventQueue();
      expect(seen.last, ['teamLab']);
      await reservations.softDelete(r.id);
      await pumpEventQueue();
      expect(seen.last, isEmpty);
      await sub.cancel();
    });
  });

  group('checklists', () {
    test('pack items are merged with what has been ticked', () async {
      final repo = ChecklistRepository(env.db, env.pack);
      final packIds = [for (final i in env.pack.checklists[ChecklistRepository.preTrip]!) i.id];
      var list = await repo.watchGroup(ChecklistRepository.preTrip).first;
      expect([for (final e in list) e.item.id], packIds, reason: 'pack order is kept');
      expect(list.every((e) => !e.done), isTrue);

      await repo.setDone('pre-passport', true);
      await repo.setDone('pre-cash', true);
      await repo.setDone('pre-cash', false);
      // A state for an item the pack no longer has is ignored.
      await repo.setDone('pre-retired-item', true);

      list = await repo.watchGroup(ChecklistRepository.preTrip).first;
      expect(
        [
          for (final e in list)
            if (e.done) e.item.id,
        ],
        ['pre-passport'],
      );
      expect(list, hasLength(packIds.length));
    });

    test('the daily list starts fresh each day', () async {
      final repo = ChecklistRepository(env.db, env.pack);
      await repo.setDone(ChecklistRepository.stateIdFor('day-key', '2027-03-03'), true);

      final today = await repo.watchGroup(ChecklistRepository.daily, scope: '2027-03-03').first;
      expect(today.firstWhere((e) => e.item.id == 'day-key').done, isTrue);
      expect(today.firstWhere((e) => e.item.id == 'day-key').stateId, 'day-key@2027-03-03');

      final tomorrow = await repo.watchGroup(ChecklistRepository.daily, scope: '2027-03-04').first;
      expect(tomorrow.every((e) => !e.done), isTrue);
    });

    test('an unknown group is empty', () async {
      final repo = ChecklistRepository(env.db, env.pack);
      expect(await repo.watchGroup('nope').first, isEmpty);
    });
  });

  group('trip info', () {
    final now = DateTime.utc(2027, 3, 3, 5, 20); // 14:20 on 3 Mar in Japan

    test('before, during and after the trip', () {
      final before = TripInfo.from(const AppSettings(tripStart: '2027-03-15', tripEnd: '2027-03-24'), now);
      expect(before.phase, TripPhase.before);
      expect(before.daysToStart, 12);
      expect(before.days, hasLength(10));

      final during = TripInfo.from(const AppSettings(tripStart: '2027-03-01', tripEnd: '2027-03-03'), now);
      expect(during.phase, TripPhase.during);
      expect(during.todayKey, '2027-03-03');

      final after = TripInfo.from(const AppSettings(tripStart: '2027-02-01', tripEnd: '2027-02-10'), now);
      expect(after.phase, TripPhase.after);
    });

    test('no dates: the next seven days from today in Japan', () {
      final unset = TripInfo.from(const AppSettings(), now);
      expect(unset.phase, TripPhase.unset);
      expect(unset.days, hasLength(7));
      expect(unset.days.first, DateTime.utc(2027, 3, 3));
      expect(unset.days.last, DateTime.utc(2027, 3, 9));
    });

    test('today follows the Japan date near midnight', () {
      // 16:00 UTC on 2 Mar is 01:00 on 3 Mar in Japan.
      final info = TripInfo.from(const AppSettings(tripStart: '2027-03-03'), DateTime.utc(2027, 3, 2, 16));
      expect(info.phase, TripPhase.during);
      expect(info.todayKey, '2027-03-03');
    });

    test('an end before the start is treated as a one-day trip', () {
      final info = TripInfo.from(const AppSettings(tripStart: '2027-03-10', tripEnd: '2027-03-01'), now);
      expect(info.days, [DateTime.utc(2027, 3, 10)]);
    });
  });

  test('time helpers', () {
    expect(formatMinutes(545), '09:05');
    expect(formatMinutes(0), '00:00');
    expect(parseYmd('2027-03-03'), DateTime.utc(2027, 3, 3));
    expect(parseYmd('3 March'), isNull);
    expect(parseYmd(null), isNull);
    expect(formatDayLong(DateTime.utc(2027, 3, 3)), 'Wed 3 Mar');
    expect(formatJapanDateTime(japanInstant(2027, 3, 3, 15)), '3 Mar, 15:00');
    expect(japanMinutesOf(DateTime.utc(2027, 3, 3, 5, 20)), 14 * 60 + 20);
  });
}
