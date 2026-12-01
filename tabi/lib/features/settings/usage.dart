import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';
import '../trip/trip_data.dart';

/// Totals for one kind of paid call.
class UsageTotal {
  const UsageTotal({this.costMicros = 0, this.streamSeconds = 0, this.inTokens = 0, this.outTokens = 0, this.calls = 0});
  final int costMicros;
  final int streamSeconds;
  final int inTokens;
  final int outTokens;
  final int calls;

  double get usd => costMicros / 1e6;

  UsageTotal operator +(UsageTotal o) => UsageTotal(
        costMicros: costMicros + o.costMicros,
        streamSeconds: streamSeconds + o.streamSeconds,
        inTokens: inTokens + o.inTokens,
        outTokens: outTokens + o.outTokens,
        calls: calls + o.calls,
      );
}

/// Per-kind totals plus the grand total.
class UsageSummary {
  const UsageSummary(this.byKind);
  final Map<String, UsageTotal> byKind;

  static const empty = UsageSummary({});

  UsageTotal get total => byKind.values.fold(const UsageTotal(), (a, b) => a + b);
  double get usd => total.usd;
}

/// Plain names for the ledger's `kind` column.
String usageKindLabel(String kind) => switch (kind) {
      'translate' => 'Interpreter',
      'translate_source' => 'Source transcript',
      'prompted_realtime' => 'Flexible voice engine',
      'vision' => 'Lens enhance',
      'extract' => 'Place detection',
      'reading' => 'Readings (romaji)',
      _ => 'Other',
    };

/// "$1.24" from millionths of a dollar, rounded half up to the cent.
String formatUsdMicros(int micros) {
  final cents = (micros + 5000) ~/ 10000;
  return '\$${formatInt(cents ~/ 100)}.${(cents % 100).toString().padLeft(2, '0')}';
}

class UsageRepository {
  UsageRepository(this._db);
  final AppDatabase _db;

  static UsageSummary summarise(Iterable<UsageLedgerData> rows) {
    final out = <String, UsageTotal>{};
    for (final r in rows) {
      out[r.kind] = (out[r.kind] ?? const UsageTotal()) +
          UsageTotal(
            costMicros: r.costUsdMicros,
            streamSeconds: r.streamSeconds,
            inTokens: r.inTokens,
            outTokens: r.outTokens,
            calls: 1,
          );
    }
    return UsageSummary(out);
  }

  SimpleSelectStatement<$UsageLedgerTable, UsageLedgerData> _query(DateTime? from, DateTime? to) {
    final q = _db.select(_db.usageLedger);
    if (from != null) q.where((t) => t.ts.isBiggerOrEqualValue(from));
    if (to != null) q.where((t) => t.ts.isSmallerThanValue(to));
    return q;
  }

  /// Live totals for rows with `from <= ts < to` (either bound may be open).
  Stream<UsageSummary> watch({DateTime? from, DateTime? to}) => _query(from, to).watch().map(summarise);

  /// The same totals, read once.
  Future<UsageSummary> totals({DateTime? from, DateTime? to}) async => summarise(await _query(from, to).get());

  /// One-off check of today's spend (Japan day) in US dollars, for code that
  /// must decide right now whether the daily cap allows another paid call.
  Future<double> todayCostUsd(DateTime now) async {
    final b = japanDayBounds(now);
    return (await totals(from: b.from, to: b.to)).usd;
  }
}

final usageRepositoryProvider = Provider<UsageRepository>((ref) => UsageRepository(ref.watch(dbProvider)));

/// The instants that bound "today" in Japan.
({DateTime from, DateTime to}) japanDayBounds(DateTime now) {
  final j = japanNow(now);
  final from = japanInstant(j.year, j.month, j.day);
  return (from: from, to: from.add(const Duration(days: 1)));
}

final todayUsageProvider = StreamProvider.autoDispose<UsageSummary>((ref) {
  final b = japanDayBounds(ref.watch(clockProvider)());
  return ref.watch(usageRepositoryProvider).watch(from: b.from, to: b.to);
});

/// Usage over the trip dates, or over everything when no dates are set.
final tripUsageProvider = StreamProvider.autoDispose<UsageSummary>((ref) {
  final start = parseYmd(ref.watch(settingsProvider.select((s) => s.tripStart)));
  final end = parseYmd(ref.watch(settingsProvider.select((s) => s.tripEnd)));
  return ref.watch(usageRepositoryProvider).watch(
        from: start == null ? null : japanInstant(start.year, start.month, start.day),
        to: start == null || end == null ? null : japanInstant(end.year, end.month, end.day + 1),
      );
});

/// What the paid AI features have cost today (Japan day), in US dollars.
/// Watch it to show or enforce the daily cap. For a one-off check outside a
/// widget use `ref.read(usageRepositoryProvider).todayCostUsd(now)`: a stream
/// provider nobody is listening to stays paused.
final todayCostUsdProvider = StreamProvider<double>((ref) {
  final b = japanDayBounds(ref.watch(clockProvider)());
  return ref.watch(usageRepositoryProvider).watch(from: b.from, to: b.to).map((s) => s.usd);
});
