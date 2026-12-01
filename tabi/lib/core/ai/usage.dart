import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/settings.dart';
import '../data/db.dart';
import '../providers.dart';
import '../util/text_utils.dart';

/// List prices as of 2026-12-01 (docs/05-ai-contracts.md section 6). They were
/// read through a price mirror, so treat costs as estimates and check the
/// OpenAI usage page. Single source of truth: update here when prices change.
abstract final class Pricing {
  static const asOf = '2026-12-01';
  static const translateUsdPerMinute = 0.034;
  static const sourceTranscriptUsdPerMinute = 0.017;
  static const lunaInUsdPerMillion = 0.10;
  static const lunaOutUsdPerMillion = 0.50;

  static int streamMicros(int seconds, {required bool withTranscript}) {
    final perMinute = translateUsdPerMinute + (withTranscript ? sourceTranscriptUsdPerMinute : 0);
    return (seconds * perMinute * 1e6 / 60).round();
  }

  static int tokenMicros(int inTokens, int outTokens) =>
      (inTokens * lunaInUsdPerMillion + outTokens * lunaOutUsdPerMillion).round();
}

/// Local record of what each AI call cost. Feeds the cost meter and the cap.
class UsageRepo {
  UsageRepo(this._db, this._now);
  final AppDatabase _db;
  final DateTime Function() _now;

  Future<void> addStream({required int seconds, required bool withTranscript, required String model}) =>
      _db.into(_db.usageLedger).insert(
            UsageLedgerCompanion.insert(
              ts: _now(),
              kind: 'translate',
              model: model,
              streamSeconds: Value(seconds),
              costUsdMicros: Value(Pricing.streamMicros(seconds, withTranscript: withTranscript)),
            ),
          );

  Future<void> addTokens({required String kind, required String model, required int input, required int output}) =>
      _db.into(_db.usageLedger).insert(
            UsageLedgerCompanion.insert(
              ts: _now(),
              kind: kind,
              model: model,
              inTokens: Value(input),
              outTokens: Value(output),
              costUsdMicros: Value(Pricing.tokenMicros(input, output)),
            ),
          );

  /// Spend since midnight Japan time, in US dollars.
  Future<double> costTodayUsd() async {
    final jp = japanNow(_now());
    final startUtc = DateTime.utc(jp.year, jp.month, jp.day).subtract(const Duration(hours: 9));
    final sum = _db.usageLedger.costUsdMicros.sum();
    final q = _db.selectOnly(_db.usageLedger)
      ..addColumns([sum])
      ..where(_db.usageLedger.ts.isBiggerOrEqualValue(startUtc));
    final micros = (await q.getSingle()).read(sum) ?? 0;
    return micros / 1e6;
  }
}

final usageRepoProvider = Provider<UsageRepo>((ref) => UsageRepo(ref.watch(dbProvider), ref.watch(clockProvider)));

/// True when today's estimated spend has reached the traveller's cap.
final capReachedProvider = FutureProvider.autoDispose<bool>((ref) async {
  final cap = ref.watch(settingsProvider.select((s) => s.dailyCapUsd));
  if (cap <= 0) return false;
  return await ref.watch(usageRepoProvider).costTodayUsd() >= cap;
});
