import 'dart:async';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';

const _uuid = Uuid();

// ---------------------------------------------------------------------------
// Japan time. Every time in the itinerary is a wall-clock time in Japan.
// ---------------------------------------------------------------------------

/// The instant of a Japan wall-clock date and time.
DateTime japanInstant(int year, int month, int day, [int hour = 0, int minute = 0]) =>
    DateTime.utc(year, month, day, hour, minute).subtract(const Duration(hours: 9));

/// Parses `YYYY-MM-DD` into a UTC-flagged calendar date, or null.
DateTime? parseYmd(String? s) {
  if (s == null) return null;
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(s);
  if (m == null) return null;
  return DateTime.utc(int.parse(m[1]!), int.parse(m[2]!), int.parse(m[3]!));
}

/// The Japan calendar day (`YYYY-MM-DD`) an instant falls on.
String japanDayOf(DateTime instant) => ymd(japanNow(instant));

/// Minutes after midnight, Japan time.
int japanMinutesOf(DateTime instant) {
  final j = japanNow(instant);
  return j.hour * 60 + j.minute;
}

/// "09:05" for 545.
String formatMinutes(int minutes) =>
    '${(minutes ~/ 60).toString().padLeft(2, '0')}:${(minutes % 60).toString().padLeft(2, '0')}';

const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String weekdayShort(DateTime d) => _weekdays[d.weekday - 1];
String monthShort(DateTime d) => _months[d.month - 1];

/// "Wed 3 Mar".
String formatDayLong(DateTime d) => '${weekdayShort(d)} ${d.day} ${monthShort(d)}';

/// "3 Mar 2027".
String formatDate(DateTime d) => '${d.day} ${monthShort(d)} ${d.year}';

/// "3 Mar, 15:00" for an instant, in Japan time.
String formatJapanDateTime(DateTime instant) {
  final j = japanNow(instant);
  return '${j.day} ${monthShort(j)}, ${formatMinutes(j.hour * 60 + j.minute)}';
}

// ---------------------------------------------------------------------------
// Trip phase
// ---------------------------------------------------------------------------

enum TripPhase { unset, before, during, after }

/// Where "today" sits relative to the trip dates in Settings.
class TripInfo {
  const TripInfo({required this.phase, required this.today, this.start, this.end, this.daysToStart = 0});

  factory TripInfo.from(AppSettings s, DateTime now) {
    final j = japanNow(now);
    final today = DateTime.utc(j.year, j.month, j.day);
    final start = parseYmd(s.tripStart);
    var end = parseYmd(s.tripEnd);
    if (start != null && end != null && end.isBefore(start)) end = start;
    if (start == null) return TripInfo(phase: TripPhase.unset, today: today, end: end);
    if (today.isBefore(start)) {
      return TripInfo(
        phase: TripPhase.before,
        today: today,
        start: start,
        end: end,
        daysToStart: start.difference(today).inDays,
      );
    }
    if (end != null && today.isAfter(end)) {
      return TripInfo(phase: TripPhase.after, today: today, start: start, end: end);
    }
    return TripInfo(phase: TripPhase.during, today: today, start: start, end: end);
  }

  final TripPhase phase;

  /// Today's calendar date in Japan (UTC-flagged).
  final DateTime today;
  final DateTime? start;
  final DateTime? end;
  final int daysToStart;

  String get todayKey => ymd(today);

  /// The days to plan: the trip dates, or the next seven days when none are set.
  List<DateTime> get days {
    final s = start;
    if (s == null) return [for (var i = 0; i < 7; i++) today.add(Duration(days: i))];
    final e = end ?? s.add(const Duration(days: 6));
    final count = (e.difference(s).inDays + 1).clamp(1, 60);
    return [for (var i = 0; i < count; i++) s.add(Duration(days: i))];
  }
}

final tripInfoProvider = Provider<TripInfo>(
  (ref) => TripInfo.from(ref.watch(settingsProvider), ref.watch(clockProvider)()),
);

// ---------------------------------------------------------------------------
// Itinerary
// ---------------------------------------------------------------------------

class ItineraryRepository {
  ItineraryRepository(this._db, this._now);
  final AppDatabase _db;
  final DateTime Function() _now;

  /// Timed items first in time order, then the "Anytime" items in the
  /// traveller's own order.
  static List<ItineraryItem> sorted(Iterable<ItineraryItem> rows) {
    int byOrder(ItineraryItem a, ItineraryItem b) {
      final c = a.sortOrder.compareTo(b.sortOrder);
      return c != 0 ? c : a.createdAt.compareTo(b.createdAt);
    }

    final timed = rows.where((r) => r.startMin != null).toList()
      ..sort((a, b) {
        final c = a.startMin!.compareTo(b.startMin!);
        return c != 0 ? c : byOrder(a, b);
      });
    final anytime = rows.where((r) => r.startMin == null).toList()..sort(byOrder);
    return [...timed, ...anytime];
  }

  SimpleSelectStatement<$ItineraryItemsTable, ItineraryItem> _dayQuery(String day) =>
      _db.select(_db.itineraryItems)..where((t) => t.day.equals(day) & t.deletedAt.isNull());

  Stream<List<ItineraryItem>> watchDay(String day) => _dayQuery(day).watch().map(sorted);

  Future<List<ItineraryItem>> day(String day) async => sorted(await _dayQuery(day).get());

  Future<ItineraryItem> add({
    required String day,
    required String title,
    ItineraryKind kind = ItineraryKind.visit,
    int? startMin,
    String? note,
    String? placeId,
  }) async {
    final max = _db.itineraryItems.sortOrder.max();
    final q = _db.selectOnly(_db.itineraryItems)
      ..addColumns([max])
      ..where(_db.itineraryItems.day.equals(day));
    final last = (await q.getSingle()).read(max);
    final cleanNote = note?.trim();
    final row = ItineraryItem(
      id: _uuid.v4(),
      day: day,
      startMin: startMin,
      kind: kind,
      title: title.trim(),
      placeId: placeId,
      note: (cleanNote ?? '').isEmpty ? null : cleanNote,
      sortOrder: (last ?? -1) + 1,
      createdAt: _now(),
    );
    await _db.into(_db.itineraryItems).insert(row);
    return row;
  }

  Future<void> edit(
    String id, {
    required String title,
    required ItineraryKind kind,
    required int? startMin,
    required String? note,
  }) {
    final cleanNote = note?.trim();
    return (_db.update(_db.itineraryItems)..where((t) => t.id.equals(id))).write(
      ItineraryItemsCompanion(
        title: Value(title.trim()),
        kind: Value(kind),
        startMin: Value(startMin),
        note: Value((cleanNote ?? '').isEmpty ? null : cleanNote),
      ),
    );
  }

  /// Sets or clears (null) the start time, in minutes after midnight.
  Future<void> setTime(String id, int? startMin) =>
      (_db.update(_db.itineraryItems)..where((t) => t.id.equals(id)))
          .write(ItineraryItemsCompanion(startMin: Value(startMin)));

  /// Stores the given order for a day. Ids not listed keep their position
  /// after the listed ones.
  Future<void> reorder(String day, List<String> orderedIds) => _db.transaction(() async {
        for (var i = 0; i < orderedIds.length; i++) {
          await (_db.update(_db.itineraryItems)..where((t) => t.id.equals(orderedIds[i]) & t.day.equals(day)))
              .write(ItineraryItemsCompanion(sortOrder: Value(i)));
        }
      });

  Future<void> softDelete(String id) => (_db.update(_db.itineraryItems)..where((t) => t.id.equals(id)))
      .write(ItineraryItemsCompanion(deletedAt: Value(_now())));

  /// Undo for [softDelete].
  Future<void> restore(String id) => (_db.update(_db.itineraryItems)..where((t) => t.id.equals(id)))
      .write(const ItineraryItemsCompanion(deletedAt: Value(null)));
}

// ---------------------------------------------------------------------------
// Reservations (hotels are reservations of kind hotel with start and end)
// ---------------------------------------------------------------------------

class ReservationRepository {
  ReservationRepository(this._db, this._now);
  final AppDatabase _db;
  final DateTime Function() _now;

  /// Dated reservations first in date order, undated ones last.
  static List<Reservation> sorted(Iterable<Reservation> rows) => rows.toList()
    ..sort((a, b) {
      final sa = a.startAt, sb = b.startAt;
      if (sa != null && sb != null) {
        final c = sa.compareTo(sb);
        if (c != 0) return c;
      } else if (sa != null) {
        return -1;
      } else if (sb != null) {
        return 1;
      }
      return a.createdAt.compareTo(b.createdAt);
    });

  Stream<List<Reservation>> watchAll() {
    final q = _db.select(_db.reservations)..where((t) => t.deletedAt.isNull());
    return q.watch().map(sorted);
  }

  Future<Reservation?> byId(String id) =>
      (_db.select(_db.reservations)..where((t) => t.id.equals(id))).getSingleOrNull();

  static String? _clean(String? s) {
    final v = s?.trim() ?? '';
    return v.isEmpty ? null : v;
  }

  Future<Reservation> add({
    required ReservationKind kind,
    required String title,
    String? confirmation,
    DateTime? startAt,
    DateTime? endAt,
    String? address,
    String? notes,
    String? placeId,
  }) async {
    final row = Reservation(
      id: _uuid.v4(),
      kind: kind,
      title: title.trim(),
      confirmation: _clean(confirmation),
      startAt: startAt,
      endAt: endAt,
      placeId: placeId,
      address: _clean(address),
      notes: _clean(notes),
      createdAt: _now(),
    );
    await _db.into(_db.reservations).insert(row);
    return row;
  }

  Future<void> edit(
    String id, {
    required ReservationKind kind,
    required String title,
    required String? confirmation,
    required DateTime? startAt,
    required DateTime? endAt,
    required String? address,
    required String? notes,
  }) =>
      (_db.update(_db.reservations)..where((t) => t.id.equals(id))).write(
        ReservationsCompanion(
          kind: Value(kind),
          title: Value(title.trim()),
          confirmation: Value(_clean(confirmation)),
          startAt: Value(startAt),
          endAt: Value(endAt),
          address: Value(_clean(address)),
          notes: Value(_clean(notes)),
        ),
      );

  Future<void> softDelete(String id) => (_db.update(_db.reservations)..where((t) => t.id.equals(id)))
      .write(ReservationsCompanion(deletedAt: Value(_now())));

  Future<void> restore(String id) => (_db.update(_db.reservations)..where((t) => t.id.equals(id)))
      .write(const ReservationsCompanion(deletedAt: Value(null)));
}

// ---------------------------------------------------------------------------
// Day timeline: itinerary items plus the reservations that fall on the day
// ---------------------------------------------------------------------------

class TimelineEntry {
  const TimelineEntry.item(ItineraryItem this.item)
      : reservation = null,
        checkout = false;
  const TimelineEntry.reservation(Reservation this.reservation, {this.checkout = false}) : item = null;

  final ItineraryItem? item;
  final Reservation? reservation;

  /// True for the end of a hotel stay shown on its last day.
  final bool checkout;

  bool get isReservation => reservation != null;
  String get key => item != null ? 'i-${item!.id}' : 'r-${reservation!.id}${checkout ? '-out' : ''}';

  int? get startMin {
    if (item != null) return item!.startMin;
    final at = checkout ? reservation!.endAt : reservation!.startAt;
    return at == null ? null : japanMinutesOf(at);
  }

  String get title {
    if (item != null) return item!.title;
    final r = reservation!;
    if (r.kind != ReservationKind.hotel) return r.title;
    return checkout ? 'Check out: ${r.title}' : 'Check in: ${r.title}';
  }

  String? get note {
    if (item != null) return item!.note;
    final r = reservation!;
    final parts = [
      if ((r.confirmation ?? '').isNotEmpty) 'Ref ${r.confirmation}',
      if ((r.address ?? '').isNotEmpty) r.address!,
      if ((r.notes ?? '').isNotEmpty) r.notes!,
    ];
    return parts.isEmpty ? null : parts.join(' · ');
  }
}

/// Builds one day's timeline. Timed entries come first in time order
/// (reservations before plans at the same minute), then the Anytime items.
List<TimelineEntry> buildTimeline(String day, List<ItineraryItem> items, List<Reservation> reservations) {
  final timed = <TimelineEntry>[];
  for (final r in reservations) {
    if (r.deletedAt != null) continue;
    final startDay = r.startAt == null ? null : japanDayOf(r.startAt!);
    if (startDay == day) timed.add(TimelineEntry.reservation(r));
    if (r.kind == ReservationKind.hotel && r.endAt != null) {
      final endDay = japanDayOf(r.endAt!);
      if (endDay == day && endDay != startDay) timed.add(TimelineEntry.reservation(r, checkout: true));
    }
  }
  final sortedItems = ItineraryRepository.sorted(items.where((i) => i.day == day && i.deletedAt == null));
  final anytime = <TimelineEntry>[];
  for (final i in sortedItems) {
    (i.startMin == null ? anytime : timed).add(TimelineEntry.item(i));
  }
  // A stable sort keeps reservations ahead of items at the same minute and
  // keeps items in their stored order.
  final indexed = [for (var i = 0; i < timed.length; i++) (i, timed[i])]
    ..sort((a, b) {
      final c = a.$2.startMin!.compareTo(b.$2.startMin!);
      return c != 0 ? c : a.$1.compareTo(b.$1);
    });
  return [for (final e in indexed) e.$2, ...anytime];
}

class TimelineRepository {
  TimelineRepository(this._items, this._reservations);
  final ItineraryRepository _items;
  final ReservationRepository _reservations;

  Stream<List<TimelineEntry>> watchDay(String day) {
    late final StreamController<List<TimelineEntry>> controller;
    StreamSubscription<List<ItineraryItem>>? a;
    StreamSubscription<List<Reservation>>? b;
    List<ItineraryItem>? items;
    List<Reservation>? reservations;
    void emit() {
      if (items != null && reservations != null) controller.add(buildTimeline(day, items!, reservations!));
    }

    controller = StreamController<List<TimelineEntry>>(
      onListen: () {
        a = _items.watchDay(day).listen(
          (v) {
            items = v;
            emit();
          },
          onError: controller.addError,
        );
        b = _reservations.watchAll().listen(
          (v) {
            reservations = v;
            emit();
          },
          onError: controller.addError,
        );
      },
      // Both are cancelled in the same turn (no gap between them).
      onCancel: () => Future.wait([?a?.cancel(), ?b?.cancel()]),
    );
    return controller.stream;
  }
}

// ---------------------------------------------------------------------------
// Checklists: pack items merged with what the traveller has ticked
// ---------------------------------------------------------------------------

class ChecklistEntry {
  const ChecklistEntry({required this.item, required this.stateId, required this.done});
  final ChecklistItem item;

  /// Row id in the states table. Daily lists add the date so they start
  /// fresh each morning.
  final String stateId;
  final bool done;
}

class ChecklistRepository {
  ChecklistRepository(this._db, this._pack);
  final AppDatabase _db;
  final DestinationPack _pack;

  static const preTrip = 'pre_trip';
  static const daily = 'daily';
  static const packing = 'packing';

  static String stateIdFor(String itemId, String? scope) => scope == null ? itemId : '$itemId@$scope';

  static List<ChecklistEntry> merge(List<ChecklistItem> items, Iterable<ChecklistState> states, {String? scope}) {
    final done = {for (final s in states) s.itemId: s.done};
    return [
      for (final i in items)
        ChecklistEntry(
          item: i,
          stateId: stateIdFor(i.id, scope),
          done: done[stateIdFor(i.id, scope)] ?? false,
        ),
    ];
  }

  /// [scope] is a day (`YYYY-MM-DD`) for lists that reset daily.
  Stream<List<ChecklistEntry>> watchGroup(String group, {String? scope}) {
    final items = _pack.checklists[group] ?? const <ChecklistItem>[];
    final ids = [for (final i in items) stateIdFor(i.id, scope)];
    final q = _db.select(_db.checklistStates)..where((t) => t.itemId.isIn(ids));
    return q.watch().map((states) => merge(items, states, scope: scope));
  }

  Future<void> setDone(String stateId, bool done) => _db
      .into(_db.checklistStates)
      .insertOnConflictUpdate(ChecklistStatesCompanion.insert(itemId: stateId, done: Value(done)));
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

final itineraryRepositoryProvider = Provider<ItineraryRepository>(
  (ref) => ItineraryRepository(ref.watch(dbProvider), ref.watch(clockProvider)),
);

final reservationRepositoryProvider = Provider<ReservationRepository>(
  (ref) => ReservationRepository(ref.watch(dbProvider), ref.watch(clockProvider)),
);

final timelineRepositoryProvider = Provider<TimelineRepository>(
  (ref) => TimelineRepository(ref.watch(itineraryRepositoryProvider), ref.watch(reservationRepositoryProvider)),
);

final checklistRepositoryProvider = Provider<ChecklistRepository>(
  (ref) => ChecklistRepository(ref.watch(dbProvider), ref.watch(packProvider)),
);

/// One day's timeline (`YYYY-MM-DD`, Japan time).
final timelineProvider = StreamProvider.autoDispose.family<List<TimelineEntry>, String>(
  (ref, day) => ref.watch(timelineRepositoryProvider).watchDay(day),
);

final reservationsProvider = StreamProvider.autoDispose<List<Reservation>>(
  (ref) => ref.watch(reservationRepositoryProvider).watchAll(),
);

typedef ChecklistKey = ({String group, String? scope});

final checklistProvider = StreamProvider.autoDispose.family<List<ChecklistEntry>, ChecklistKey>(
  (ref, key) => ref.watch(checklistRepositoryProvider).watchGroup(key.group, scope: key.scope),
);
