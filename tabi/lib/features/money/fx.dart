import 'dart:async';
import 'dart:convert';

import 'package:decimal/decimal.dart';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show BooleanExpressionOperators;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/providers.dart';
import '../../core/util/failure.dart';
import '../../core/util/text_utils.dart';

/// A yen exchange rate and where it came from.
class FxQuote {
  const FxQuote({
    required this.rate,
    required this.asOf,
    required this.source,
    required this.fetchedAt,
    this.approximate = false,
  });

  /// JPY per 1 unit of the home currency (e.g. 152.0 for USD).
  final Decimal rate;

  /// The rate's own date, YYYY-MM-DD.
  final String asOf;

  /// One of the [FxSource] ids.
  final String source;
  final DateTime fetchedAt;

  /// True for the built-in table: good enough to think with, not to trust.
  final bool approximate;

  bool get isManual => source == FxSource.manual;
  bool get isDemo => source == FxSource.demo;

  /// How old the rate is at [now] (never negative).
  Duration age(DateTime now) {
    final d = now.difference(fetchedAt);
    return d.isNegative ? Duration.zero : d;
  }
}

abstract final class FxSource {
  static const frankfurter = 'frankfurter';
  static const currencyApi = 'currency-api';
  static const seed = 'seed';
  static const manual = 'manual';
  static const demo = 'demo';

  /// Short name shown next to the rate.
  static String label(String id) => switch (id) {
        frankfurter => 'Frankfurter',
        currencyApi => 'currency-api',
        seed => 'built-in',
        manual => 'your rate',
        demo => 'sample',
        _ => id,
      };
}

/// Built-in approximate rates, the last resort when nothing was ever fetched.
abstract final class FxSeed {
  static const _jpyPer = <String, String>{
    'USD': '152',
    'EUR': '165',
    'GBP': '195',
    'AUD': '100',
    'CAD': '110',
    'NZD': '90',
    'SGD': '115',
    'HKD': '19.5',
    'CHF': '175',
    'CNY': '21',
    'KRW': '0.11',
    'TWD': '4.8',
    'THB': '4.4',
    'INR': '1.8',
    'MXN': '8',
    'BRL': '27',
    'SEK': '15',
    'PHP': '2.6',
  };

  static Decimal rateOf(String home) => Decimal.parse(_jpyPer[home.toUpperCase()] ?? '100');

  static FxQuote quote(String home, DateTime now) => FxQuote(
        rate: rateOf(home),
        asOf: ymd(now),
        source: FxSource.seed,
        fetchedAt: now,
        approximate: true,
      );
}

/// Fetches JPY per one unit of [home]. Throws an [AppFailure] on any problem.
abstract interface class FxClient {
  Future<FxQuote> fetch(String home);
}

const _fxTimeout = Duration(seconds: 4);

Dio buildFxDio() => Dio(
      BaseOptions(
        connectTimeout: _fxTimeout,
        sendTimeout: _fxTimeout,
        receiveTimeout: _fxTimeout,
        responseType: ResponseType.json,
      ),
    );

AppFailure _fxFailure(Object e) {
  if (e is AppFailure) return e;
  if (e is TimeoutException) return const TimeoutFailure();
  if (e is DioException) {
    return switch (e.type) {
      DioExceptionType.connectionTimeout ||
      DioExceptionType.sendTimeout ||
      DioExceptionType.receiveTimeout ||
      DioExceptionType.transformTimeout =>
        const TimeoutFailure(),
      DioExceptionType.connectionError => const OfflineFailure(),
      DioExceptionType.badResponse => UpstreamFailure(e.response?.statusCode ?? 0),
      _ => const UnknownFailure(),
    };
  }
  if (e is FormatException || e is TypeError) return const ParseFailure();
  return const UnknownFailure();
}

Future<Object?> _getJson(Dio dio, String url) async {
  final res = await dio.get<Object?>(url).timeout(_fxTimeout);
  final data = res.data;
  return data is String ? jsonDecode(data) : data;
}

Decimal _positiveRate(Object? raw) {
  final rate = raw == null ? null : Decimal.tryParse('$raw');
  if (rate == null || rate <= Decimal.zero) throw const ParseFailure();
  return rate;
}

String _dateOr(Object? raw, DateTime now) {
  final s = raw is String ? raw : '';
  return RegExp(r'^\d{4}-\d{2}-\d{2}').hasMatch(s) ? s.substring(0, 10) : ymd(now);
}

/// Primary source. `GET /v2/rate/{HOME}/JPY` answers `{date, base, quote, rate}`
/// where rate is already JPY per one unit of the home currency.
class FrankfurterFx implements FxClient {
  FrankfurterFx(this._dio, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final Dio _dio;
  final DateTime Function() _clock;

  static String url(String home) => 'https://api.frankfurter.dev/v2/rate/${home.toUpperCase()}/JPY';

  @override
  Future<FxQuote> fetch(String home) async {
    try {
      var json = await _getJson(_dio, url(home));
      if (json is List) {
        // The list form includes an identity record (base = quote): skip it.
        json = json.firstWhere(
          (e) => e is Map && e['quote'] == 'JPY' && e['base'] != 'JPY',
          orElse: () => throw const ParseFailure(),
        );
      }
      if (json is! Map) throw const ParseFailure();
      final now = _clock();
      return FxQuote(
        rate: _positiveRate(json['rate']),
        asOf: _dateOr(json['date'], now),
        source: FxSource.frankfurter,
        fetchedAt: now,
      );
    } on Object catch (e) {
      throw _fxFailure(e);
    }
  }
}

/// Fallback source (CC0, daily) on jsDelivr with a Cloudflare Pages mirror.
/// `{date, <home>: {jpy: <rate>, ...}}`.
class CurrencyApiFx implements FxClient {
  CurrencyApiFx(this._dio, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final Dio _dio;
  final DateTime Function() _clock;

  static List<String> urls(String home) {
    final h = home.toLowerCase();
    return [
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/$h.json',
      'https://latest.currency-api.pages.dev/v1/currencies/$h.json',
    ];
  }

  @override
  Future<FxQuote> fetch(String home) async {
    AppFailure last = const UnknownFailure();
    for (final url in urls(home)) {
      try {
        final json = await _getJson(_dio, url);
        if (json is! Map) throw const ParseFailure();
        final table = json[home.toLowerCase()];
        if (table is! Map) throw const ParseFailure();
        final now = _clock();
        return FxQuote(
          rate: _positiveRate(table['jpy']),
          asOf: _dateOr(json['date'], now),
          source: FxSource.currencyApi,
          fetchedAt: now,
        );
      } on Object catch (e) {
        last = _fxFailure(e);
      }
    }
    throw last;
  }
}

/// Tries each client in order and returns the first good answer.
class FallbackFx implements FxClient {
  const FallbackFx(this.clients);
  final List<FxClient> clients;

  @override
  Future<FxQuote> fetch(String home) async {
    AppFailure last = const UnknownFailure();
    for (final c in clients) {
      try {
        final q = await c.fetch(home);
        if (q.rate > Decimal.zero) return q;
        last = const ParseFailure();
      } on Object catch (e) {
        last = _fxFailure(e);
      }
    }
    throw last;
  }
}

/// Scripted rates for demo mode and tests: 152.0 yen to the US dollar.
class FixedFx implements FxClient {
  const FixedFx({this.clock});
  final DateTime Function()? clock;

  @override
  Future<FxQuote> fetch(String home) async => quote(home);

  FxQuote quote(String home) {
    final now = (clock ?? DateTime.now)();
    return FxQuote(rate: FxSeed.rateOf(home), asOf: ymd(now), source: FxSource.demo, fetchedAt: now);
  }
}

final fxClientProvider = Provider<FxClient>((ref) {
  final clock = ref.watch(clockProvider);
  if (ref.watch(demoModeProvider)) return FixedFx(clock: clock);
  final dio = buildFxDio();
  ref.onDispose(dio.close);
  return FallbackFx([FrankfurterFx(dio, clock: clock), CurrencyApiFx(dio, clock: clock)]);
});

/// The rate the whole Money feature converts with.
///
/// Order of trust: the traveller's own rate (Settings) > last good fetch in
/// `fx_rates` > built-in table flagged approximate. A cached or built-in rate
/// is shown at once and refreshed in the background when the phone is online
/// and the rate is older than [staleAfter]. This provider never errors.
class FxQuoteNotifier extends AsyncNotifier<FxQuote> {
  static const staleAfter = Duration(hours: 6);

  int _generation = 0;
  int? _refreshingGeneration;

  DateTime _now() => ref.read(clockProvider)();

  @override
  Future<FxQuote> build() async {
    final generation = ++_generation;
    final home = ref.watch(settingsProvider.select((s) => s.homeCurrency));
    final manual = ref.watch(settingsProvider.select((s) => s.manualRate));
    final client = ref.watch(fxClientProvider);
    final now = _now();

    final own = manual == null ? null : Decimal.tryParse(manual.trim());
    if (own != null && own > Decimal.zero) {
      return FxQuote(rate: own, asOf: ymd(now), source: FxSource.manual, fetchedAt: now);
    }
    if (client is FixedFx) return client.quote(home);

    // While the app stays in the foreground, look again every six hours and
    // whenever the connection comes back.
    final periodic = Timer.periodic(staleAfter, (_) => unawaited(refresh()));
    ref.onDispose(periodic.cancel);
    ref.listen(isOnlineProvider, (previous, next) {
      if (next && previous == false) unawaited(refresh());
    });

    FxQuote? cached;
    try {
      cached = await _readCache(home);
    } on Object {
      cached = null;
    }
    final current = cached ?? FxSeed.quote(home, now);
    if (_isStale(current, now)) {
      // Deferred so this build's own result is committed first.
      final kick = Timer(Duration.zero, () => unawaited(_refresh(generation, home, client)));
      ref.onDispose(kick.cancel);
    }
    return current;
  }

  bool _isStale(FxQuote q, DateTime now) => q.approximate || q.age(now) >= staleAfter;

  /// Fetches a new rate when the current one is stale (or always with [force]).
  /// Safe to call at any time; failures keep the rate already shown.
  Future<void> refresh({bool force = false}) async {
    final current = state.value;
    if (current == null || current.isManual || current.isDemo) return;
    final client = ref.read(fxClientProvider);
    if (client is FixedFx) return;
    if (!force && !_isStale(current, _now())) return;
    await _refresh(_generation, ref.read(settingsProvider).homeCurrency, client);
  }

  Future<void> _refresh(int generation, String home, FxClient client) async {
    if (_refreshingGeneration == generation || generation != _generation) return;
    if (!ref.read(isOnlineProvider)) return;
    _refreshingGeneration = generation;
    try {
      final fresh = await client.fetch(home);
      if (generation != _generation || !ref.mounted) return;
      if (fresh.rate <= Decimal.zero) return;
      state = AsyncData(fresh);
      await _writeCache(home, fresh);
    } on Object {
      // All sources failed: keep converting with what we have.
    } finally {
      if (_refreshingGeneration == generation) _refreshingGeneration = null;
    }
  }

  Future<FxQuote?> _readCache(String home) async {
    final db = ref.read(dbProvider);
    final row = await (db.select(db.fxRates)
          ..where((r) => r.base.equals(home) & r.quote.equals('JPY')))
        .getSingleOrNull();
    if (row == null) return null;
    final rate = Decimal.tryParse(row.rate);
    if (rate == null || rate <= Decimal.zero) return null;
    return FxQuote(
      rate: rate,
      asOf: row.asOf,
      source: row.source,
      fetchedAt: row.fetchedAt,
      approximate: row.source == FxSource.seed,
    );
  }

  Future<void> _writeCache(String home, FxQuote q) async {
    final db = ref.read(dbProvider);
    await db.into(db.fxRates).insertOnConflictUpdate(
          FxRatesCompanion.insert(
            base: home,
            quote: 'JPY',
            rate: q.rate.toString(),
            asOf: q.asOf,
            fetchedAt: q.fetchedAt,
            source: q.source,
          ),
        );
  }
}

final fxQuoteProvider = AsyncNotifierProvider<FxQuoteNotifier, FxQuote>(FxQuoteNotifier.new);

/// The rate to convert with right now: the provider's value, or the built-in
/// table for the instant before the cache has been read.
final currentFxProvider = Provider<FxQuote>((ref) {
  final quote = ref.watch(fxQuoteProvider).value;
  if (quote != null) return quote;
  return FxSeed.quote(ref.watch(settingsProvider.select((s) => s.homeCurrency)), ref.watch(clockProvider)());
});

enum FxFreshness { live, offline, old, approximate, manual, demo }

/// YEN-06: amber "offline" after 24 hours (or with no connection), red after
/// seven days.
FxFreshness fxFreshness(FxQuote q, DateTime now, {required bool online}) {
  if (q.isManual) return FxFreshness.manual;
  if (q.isDemo) return FxFreshness.demo;
  if (q.approximate) return FxFreshness.approximate;
  final age = q.age(now);
  if (age > const Duration(days: 7)) return FxFreshness.old;
  if (!online || age > const Duration(hours: 24)) return FxFreshness.offline;
  return FxFreshness.live;
}

/// "now", "3 h", "2 d".
String fxAgeLabel(Duration age) {
  if (age.inMinutes < 60) return 'now';
  if (age.inHours < 48) return '${age.inHours} h';
  return '${age.inDays} d';
}

/// "152.00", or more digits for small rates ("0.1100").
String formatRate(Decimal rate) => rate >= Decimal.fromInt(10) ? rate.toStringAsFixed(2) : rate.toStringAsFixed(4);

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/// "2027-03-03" -> "3 Mar 2027" (or "Wed 3 Mar" with [weekday]). Returns the
/// input unchanged when it is not a date.
String formatYmd(String ymdText, {bool year = false, bool weekday = false}) {
  final d = parseYmd(ymdText);
  if (d == null) return ymdText;
  final base = '${d.day} ${_months[d.month - 1]}';
  return '${weekday ? '${_weekdays[d.weekday - 1]} ' : ''}$base${year ? ' ${d.year}' : ''}';
}

/// Parses YYYY-MM-DD as a UTC midnight, or null.
DateTime? parseYmd(String s) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(s);
  if (m == null) return null;
  final y = int.parse(m[1]!), mo = int.parse(m[2]!), d = int.parse(m[3]!);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return DateTime.utc(y, mo, d);
}
