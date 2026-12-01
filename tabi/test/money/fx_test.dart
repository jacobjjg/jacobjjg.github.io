import 'dart:convert';
import 'dart:typed_data';

import 'package:decimal/decimal.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/providers.dart';
import 'package:tabi/core/util/failure.dart';
import 'package:tabi/features/money/fx.dart';

import '../support/harness.dart';
import 'money_support.dart';

/// Answers each URL from a table; anything else is a 404.
class _Adapter implements HttpClientAdapter {
  _Adapter(this.routes);
  final Map<String, Object> routes; // url -> json body | int status | Exception
  final requested = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final url = options.uri.toString();
    requested.add(url);
    final r = routes[url];
    if (r is Exception) throw r;
    if (r is int) return ResponseBody.fromString('', r);
    if (r == null) return ResponseBody.fromString('not found', 404);
    return ResponseBody.fromString(
      r is String ? r : jsonEncode(r),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Dio _dio(_Adapter adapter) => buildFxDio()..httpClientAdapter = adapter;

final _now = DateTime.utc(2027, 3, 3, 5, 20);
DateTime _clock() => _now;

Future<FxQuote> _settled(ProviderContainer c) async {
  await c.read(fxQuoteProvider.future);
  // Let the deferred background refresh (a zero timer) run.
  await Future<void>.delayed(const Duration(milliseconds: 60));
  return c.read(fxQuoteProvider).requireValue;
}

Future<void> _cache(AppDatabase db, {required String rate, required DateTime fetchedAt, String base = 'USD'}) => db
    .into(db.fxRates)
    .insertOnConflictUpdate(
      FxRatesCompanion.insert(
        base: base,
        quote: 'JPY',
        rate: rate,
        asOf: '2027-03-01',
        fetchedAt: fetchedAt,
        source: FxSource.frankfurter,
      ),
    );

void main() {
  group('FrankfurterFx', () {
    test('reads JPY per home unit from /v2/rate/{HOME}/JPY', () async {
      final adapter = _Adapter({
        'https://api.frankfurter.dev/v2/rate/USD/JPY': {
          'date': '2027-03-02',
          'base': 'USD',
          'quote': 'JPY',
          'rate': 152.34,
        },
      });
      final q = await FrankfurterFx(_dio(adapter), clock: _clock).fetch('usd');
      expect(q.rate, Decimal.parse('152.34'));
      expect(q.asOf, '2027-03-02');
      expect(q.source, FxSource.frankfurter);
      expect(q.fetchedAt, _now);
      expect(q.approximate, isFalse);
      expect(adapter.requested, ['https://api.frankfurter.dev/v2/rate/USD/JPY']);
    });

    test('skips the identity record when the answer is a list', () async {
      final adapter = _Adapter({
        FrankfurterFx.url('EUR'): [
          {'date': '2027-03-02', 'base': 'JPY', 'quote': 'JPY', 'rate': 1},
          {'date': '2027-03-02', 'base': 'EUR', 'quote': 'JPY', 'rate': 165.2},
        ],
      });
      final q = await FrankfurterFx(_dio(adapter), clock: _clock).fetch('EUR');
      expect(q.rate, Decimal.parse('165.2'));
    });

    test('maps bad answers to failures, never raw exceptions', () async {
      Future<Object> failureOf(Object route) async {
        try {
          await FrankfurterFx(_dio(_Adapter({FrankfurterFx.url('USD'): route})), clock: _clock).fetch('USD');
        } on Object catch (e) {
          return e;
        }
        return 'no failure';
      }

      expect(await failureOf(503), isA<UpstreamFailure>());
      expect(await failureOf({'date': '2027-03-02', 'rate': 0}), isA<ParseFailure>());
      expect(await failureOf({'date': '2027-03-02'}), isA<ParseFailure>());
      expect(await failureOf({'rate': 'abc'}), isA<ParseFailure>());
      expect(await failureOf('[]'), isA<ParseFailure>());
      expect(
        await failureOf(
          DioException.connectionTimeout(timeout: const Duration(seconds: 4), requestOptions: RequestOptions()),
        ),
        isA<TimeoutFailure>(),
      );
      expect(
        await failureOf(DioException.connectionError(requestOptions: RequestOptions(), reason: 'down')),
        isA<OfflineFailure>(),
      );
    });
  });

  group('CurrencyApiFx', () {
    test('reads json[home][jpy] from jsDelivr', () async {
      final urls = CurrencyApiFx.urls('USD');
      expect(urls.first, 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json');
      expect(urls.last, 'https://latest.currency-api.pages.dev/v1/currencies/usd.json');
      final adapter = _Adapter({
        urls.first: {
          'date': '2027-03-03',
          'usd': {'eur': 0.92, 'jpy': 151.87},
        },
      });
      final q = await CurrencyApiFx(_dio(adapter), clock: _clock).fetch('USD');
      expect(q.rate, Decimal.parse('151.87'));
      expect(q.asOf, '2027-03-03');
      expect(q.source, FxSource.currencyApi);
      expect(adapter.requested, [urls.first]);
    });

    test('falls back to the mirror', () async {
      final urls = CurrencyApiFx.urls('GBP');
      final adapter = _Adapter({
        urls.first: 500,
        urls.last: {
          'date': '2027-03-03',
          'gbp': {'jpy': 194.5},
        },
      });
      final q = await CurrencyApiFx(_dio(adapter), clock: _clock).fetch('GBP');
      expect(q.rate, Decimal.parse('194.5'));
      expect(adapter.requested, urls);
    });

    test('fails when both are down', () async {
      final adapter = _Adapter({});
      await expectLater(CurrencyApiFx(_dio(adapter), clock: _clock).fetch('USD'), throwsA(isA<UpstreamFailure>()));
      expect(adapter.requested, hasLength(2));
    });
  });

  group('FallbackFx', () {
    test('uses the first source that answers', () async {
      final a = FakeFx(liveQuote(_now)), b = FakeFx(liveQuote(_now, rate: '150', source: FxSource.currencyApi));
      final q = await FallbackFx([a, b]).fetch('USD');
      expect(q.source, FxSource.frankfurter);
      expect(b.calls, 0);
    });

    test('moves on when the primary fails', () async {
      final a = FakeFx(null), b = FakeFx(liveQuote(_now, rate: '150', source: FxSource.currencyApi));
      final q = await FallbackFx([a, b]).fetch('USD');
      expect(q.rate, Decimal.fromInt(150));
      expect(q.source, FxSource.currencyApi);
      expect((a.calls, b.calls), (1, 1));
    });

    test('rejects a zero rate and throws the last failure when all fail', () async {
      final zero = FakeFx(FxQuote(rate: Decimal.zero, asOf: '2027-03-03', source: 'x', fetchedAt: _now));
      final down = FakeFx(null, failure: const TimeoutFailure());
      await expectLater(FallbackFx([zero, down]).fetch('USD'), throwsA(isA<TimeoutFailure>()));
      await expectLater(const FallbackFx([]).fetch('USD'), throwsA(isA<AppFailure>()));
    });
  });

  test('FixedFx is 152.0 for USD', () async {
    final q = await FixedFx(clock: _clock).fetch('USD');
    expect(q.rate, Decimal.parse('152.0'));
    expect(q.isDemo, isTrue);
    expect(q.approximate, isFalse);
  });

  test('built-in table', () {
    expect(FxSeed.rateOf('USD'), Decimal.fromInt(152));
    expect(FxSeed.rateOf('EUR'), Decimal.fromInt(165));
    expect(FxSeed.rateOf('GBP'), Decimal.fromInt(195));
    expect(FxSeed.rateOf('AUD'), Decimal.fromInt(100));
    expect(FxSeed.rateOf('CAD'), Decimal.fromInt(110));
    expect(FxSeed.rateOf('???') > Decimal.zero, isTrue);
    expect(FxSeed.quote('USD', _now).approximate, isTrue);
  });

  group('fxQuoteProvider', () {
    test('demo mode uses the fixed rate and never the network', () async {
      final env = await TestEnv.create(settings: {'demoMode': true}, now: _now);
      addTearDown(env.dispose);
      final c = env.container();
      expect(c.read(fxClientProvider), isA<FixedFx>());
      final q = await _settled(c);
      expect(q.rate, Decimal.parse('152.0'));
      expect(q.isDemo, isTrue);
      expect(await env.db.select(env.db.fxRates).get(), isEmpty);
    });

    test('no cache: built-in rate first, then the live one, which is cached', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      final fake = FakeFx(liveQuote(_now, rate: '151.25'));
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      final seen = <FxQuote>[];
      c.listen(fxQuoteProvider, (_, next) {
        if (next.hasValue) seen.add(next.requireValue);
      });
      final q = await _settled(c);
      expect(seen.first.approximate, isTrue);
      expect(seen.first.rate, Decimal.fromInt(152));
      expect(q.rate, Decimal.parse('151.25'));
      expect(q.approximate, isFalse);
      expect(fake.asked, ['USD']);
      final row = await env.db.select(env.db.fxRates).getSingle();
      expect((row.base, row.quote, row.rate, row.source), ('USD', 'JPY', '151.25', FxSource.frankfurter));
    });

    test('no cache and every source down: approximate built-in rate, no error', () async {
      final env = await TestEnv.create(settings: {'homeCurrency': 'EUR'}, now: _now);
      addTearDown(env.dispose);
      final fake = FakeFx(null);
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      final q = await _settled(c);
      expect(fake.calls, 1);
      expect(c.read(fxQuoteProvider).hasError, isFalse);
      expect(q.rate, Decimal.fromInt(165));
      expect(q.approximate, isTrue);
      expect(q.source, FxSource.seed);
    });

    test('a fresh cache is used as is', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      await _cache(env.db, rate: '150.5', fetchedAt: _now.subtract(const Duration(hours: 5, minutes: 59)));
      final fake = FakeFx(liveQuote(_now));
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      final q = await _settled(c);
      expect(q.rate, Decimal.parse('150.5'));
      expect(q.asOf, '2027-03-01');
      expect(fake.calls, 0);
    });

    test('a cache older than 6 hours is shown, then refreshed', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      await _cache(env.db, rate: '150.5', fetchedAt: _now.subtract(const Duration(hours: 6)));
      final fake = FakeFx(liveQuote(_now, rate: '153'));
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      final first = await c.read(fxQuoteProvider.future);
      expect(first.rate, Decimal.parse('150.5'));
      final q = await _settled(c);
      expect(q.rate, Decimal.fromInt(153));
      expect(fake.calls, 1);
    });

    test('offline: the cache is kept and nothing is fetched', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      final fetchedAt = _now.subtract(const Duration(days: 2));
      await _cache(env.db, rate: '149', fetchedAt: fetchedAt);
      final fake = FakeFx(liveQuote(_now));
      final c = env.container([fxClientProvider.overrideWithValue(fake), isOnlineProvider.overrideWithValue(false)]);
      final q = await _settled(c);
      expect(q.rate, Decimal.fromInt(149));
      expect(fake.calls, 0);
      expect(fxFreshness(q, _now, online: false), FxFreshness.offline);
      expect(fxAgeLabel(q.age(_now)), '2 d');
    });

    test('a failed refresh keeps the cached rate', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      await _cache(env.db, rate: '149', fetchedAt: _now.subtract(const Duration(hours: 30)));
      final fake = FakeFx(null);
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      final q = await _settled(c);
      expect(fake.calls, 1);
      expect(q.rate, Decimal.fromInt(149));
      expect(c.read(fxQuoteProvider).hasError, isFalse);
    });

    test('a broken cache row falls back to the built-in rate', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      await _cache(env.db, rate: 'oops', fetchedAt: _now);
      final c = env.container([fxClientProvider.overrideWithValue(FakeFx(null))]);
      final q = await _settled(c);
      expect(q.approximate, isTrue);
    });

    test('the traveller\'s own rate wins and is never refreshed', () async {
      final env = await TestEnv.create(settings: {'manualRate': '148.5'}, now: _now);
      addTearDown(env.dispose);
      final fake = FakeFx(liveQuote(_now));
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      final q = await _settled(c);
      expect(q.rate, Decimal.parse('148.5'));
      expect(q.isManual, isTrue);
      await c.read(fxQuoteProvider.notifier).refresh(force: true);
      expect(fake.calls, 0);
      expect(fxFreshness(q, _now, online: true), FxFreshness.manual);
    });

    test('a nonsense manual rate is ignored', () async {
      final env = await TestEnv.create(settings: {'manualRate': '-3'}, now: _now);
      addTearDown(env.dispose);
      final c = env.container([fxClientProvider.overrideWithValue(FakeFx(liveQuote(_now)))]);
      expect((await _settled(c)).rate, Decimal.parse('152.0'));
    });

    test('refresh(force) fetches again; refresh() does not while fresh', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      final fake = FakeFx(liveQuote(_now, rate: '151'));
      final c = env.container([fxClientProvider.overrideWithValue(fake)]);
      await _settled(c);
      expect(fake.calls, 1);
      await c.read(fxQuoteProvider.notifier).refresh();
      expect(fake.calls, 1);
      fake.quote = liveQuote(_now, rate: '155');
      await c.read(fxQuoteProvider.notifier).refresh(force: true);
      expect(fake.calls, 2);
      expect(c.read(fxQuoteProvider).requireValue.rate, Decimal.fromInt(155));
      expect(c.read(currentFxProvider).rate, Decimal.fromInt(155));
    });
  });

  group('freshness and labels (YEN-06)', () {
    FxQuote aged(Duration age) => liveQuote(_now.subtract(age));
    test('live, offline after 24 h, old after 7 d', () {
      expect(fxFreshness(aged(const Duration(hours: 3)), _now, online: true), FxFreshness.live);
      expect(fxFreshness(aged(const Duration(hours: 3)), _now, online: false), FxFreshness.offline);
      expect(fxFreshness(aged(const Duration(hours: 25)), _now, online: true), FxFreshness.offline);
      expect(fxFreshness(aged(const Duration(days: 8)), _now, online: true), FxFreshness.old);
      expect(fxFreshness(FxSeed.quote('USD', _now), _now, online: true), FxFreshness.approximate);
      expect(fxFreshness(const FixedFx(clock: _clock).quote('USD'), _now, online: true), FxFreshness.demo);
    });

    test('age, rate and date text', () {
      expect(fxAgeLabel(const Duration(minutes: 20)), 'now');
      expect(fxAgeLabel(const Duration(hours: 3, minutes: 59)), '3 h');
      expect(fxAgeLabel(const Duration(hours: 47)), '47 h');
      expect(fxAgeLabel(const Duration(days: 9)), '9 d');
      expect(aged(const Duration(hours: -2)).age(_now), Duration.zero);
      expect(formatRate(Decimal.parse('152')), '152.00');
      expect(formatRate(Decimal.parse('0.11')), '0.1100');
      expect(formatYmd('2027-03-03'), '3 Mar');
      expect(formatYmd('2027-03-03', weekday: true), 'Wed 3 Mar');
      expect(formatYmd('2026-12-01', year: true), '1 Dec 2026');
      expect(formatYmd('soon'), 'soon');
    });
  });
}
