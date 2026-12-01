import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/features/today/weather.dart';

import '../support/harness.dart';

/// Answers every request from memory and records what was asked.
class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this.reply);
  ResponseBody Function(RequestOptions options) reply;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    requests.add(options);
    return reply(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object body, {int status = 200}) => ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );

Map<String, dynamic> _reply({double temp = 11.6, int code = 61}) => {
      'current': {'time': '2027-03-03T14:15', 'temperature_2m': temp, 'weather_code': code},
      'hourly': {
        'time': [
          '2027-03-03T12:00',
          '2027-03-03T13:00',
          '2027-03-03T14:00',
          '2027-03-03T15:00',
          '2027-03-03T16:00',
          '2027-03-03T17:00',
          '2027-03-03T18:00',
        ],
        'precipitation_probability': [95, 10, 20, 70, 40, 90, 100],
      },
      'daily': {
        'time': ['2027-03-03', '2027-03-04', '2027-03-05'],
        'weather_code': [61, 3, 0],
        'temperature_2m_max': [14.4, 16.0, 17.2],
        'temperature_2m_min': [5.6, 7.0, 8.1],
        'sunrise': ['2027-03-03T06:08', '2027-03-04T06:07', '2027-03-05T06:05'],
        'sunset': ['2027-03-03T17:38', '2027-03-04T17:39', '2027-03-05T17:40'],
      },
    };

void main() {
  group('weather codes', () {
    test('every WMO code Open-Meteo uses maps to a word and an icon', () {
      const expected = {
        0: 'Clear',
        1: 'Mostly clear',
        2: 'Partly cloudy',
        3: 'Cloudy',
        45: 'Fog',
        48: 'Fog',
        51: 'Drizzle',
        53: 'Drizzle',
        55: 'Drizzle',
        56: 'Freezing drizzle',
        57: 'Freezing drizzle',
        61: 'Rain',
        63: 'Rain',
        65: 'Rain',
        66: 'Freezing rain',
        67: 'Freezing rain',
        71: 'Snow',
        73: 'Snow',
        75: 'Snow',
        77: 'Snow',
        80: 'Showers',
        81: 'Showers',
        82: 'Showers',
        85: 'Snow showers',
        86: 'Snow showers',
        95: 'Thunderstorm',
        96: 'Thunder and hail',
        99: 'Thunder and hail',
      };
      for (final e in expected.entries) {
        expect(weatherLook(e.key).word, e.value, reason: 'code ${e.key}');
        expect(weatherLook(e.key).icon, isNot(LucideIcons.thermometer), reason: 'code ${e.key}');
      }
    });

    test('icons', () {
      expect(weatherLook(0).icon, LucideIcons.sun);
      expect(weatherLook(0, night: true).icon, LucideIcons.moon);
      expect(weatherLook(2).icon, LucideIcons.cloudSun);
      expect(weatherLook(2, night: true).icon, LucideIcons.cloudMoon);
      expect(weatherLook(63).icon, LucideIcons.cloudRain);
      expect(weatherLook(75).icon, LucideIcons.cloudSnow);
      expect(weatherLook(95).icon, LucideIcons.cloudLightning);
    });

    test('an unknown code still gives something to show', () {
      expect(weatherLook(1234).word, 'Weather');
      expect(weatherLook(-1).icon, LucideIcons.thermometer);
    });
  });

  group('reading a forecast', () {
    test('current, high and low, and the rain chance for the next three hours', () {
      final w = Weather.fromOpenMeteo(_reply(), DateTime.utc(2027, 3, 3, 14, 20))!;
      expect(w.tempC, 11.6);
      expect(w.code, 61);
      expect(w.look.word, 'Rain');
      expect(w.maxC, 14.4);
      expect(w.minC, 5.6);
      // 14:00, 15:00 and 16:00 count; the 95% at noon and 90% at 17:00 do not.
      expect(w.rainNext3hPercent, 70);
      expect(w.bringUmbrella, isTrue);
      expect(w.night, isFalse);
    });

    test('night is after sunset or before sunrise', () {
      expect(Weather.fromOpenMeteo(_reply(code: 0), DateTime.utc(2027, 3, 3, 18, 30))!.night, isTrue);
      expect(Weather.fromOpenMeteo(_reply(code: 0), DateTime.utc(2027, 3, 3, 5))!.night, isTrue);
      expect(Weather.fromOpenMeteo(_reply(code: 0), DateTime.utc(2027, 3, 3, 12))!.look.icon, LucideIcons.sun);
    });

    test('a reply without the extras still works, and junk gives null', () {
      final w = Weather.fromOpenMeteo(
        {
          'current': {'temperature_2m': 20, 'weather_code': 0},
        },
        DateTime.utc(2027, 3, 3, 14, 20),
      )!;
      expect(w.tempC, 20);
      expect(w.maxC, isNull);
      expect(w.rainNext3hPercent, isNull);
      expect(w.bringUmbrella, isFalse);
      expect(Weather.fromOpenMeteo({'error': true, 'reason': 'bad'}, DateTime.utc(2027)), isNull);
      expect(Weather.fromOpenMeteo({'current': 'nope'}, DateTime.utc(2027)), isNull);
    });
  });

  group('Open-Meteo client', () {
    late TestEnv env;
    late _FakeAdapter adapter;
    late OpenMeteoWeather client;

    setUp(() async {
      env = await TestEnv.create();
      adapter = _FakeAdapter((_) => _json(_reply()));
      final dio = Dio()..httpClientAdapter = adapter;
      client = OpenMeteoWeather(dio: dio, db: env.db, clock: () => env.now);
    });

    tearDown(() => env.dispose());

    test('asks only for what the header needs, in Japan time', () async {
      final w = await client.forecast(lat: 35.0116, lng: 135.7681);
      expect(w!.tempC, 11.6);
      final uri = adapter.requests.single.uri;
      expect(uri.host, 'api.open-meteo.com');
      expect(uri.path, '/v1/forecast');
      expect(uri.queryParameters, {
        'latitude': '35.0116',
        'longitude': '135.7681',
        'current': 'temperature_2m,weather_code',
        'hourly': 'precipitation_probability',
        'daily': 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset',
        'timezone': 'Asia/Tokyo',
        'forecast_days': '3',
      });
      expect(uri.toString(), contains('timezone=Asia%2FTokyo'));
    });

    test('caches for one hour, then asks again', () async {
      await client.forecast(lat: 35.0116, lng: 135.7681);
      expect(adapter.requests, hasLength(1));
      final cached = await env.db.select(env.db.kvCache).getSingle();
      expect(cached.key, OpenMeteoWeather.cacheKey(35.0116, 135.7681));
      expect(cached.expiresAt.toUtc(), env.now.add(const Duration(hours: 1)));

      // 59 minutes later: served from the cache even though the network would fail.
      adapter.reply = (_) => _json({'error': true}, status: 500);
      env.now = env.now.add(const Duration(minutes: 59));
      final again = await client.forecast(lat: 35.0116, lng: 135.7681);
      expect(again!.tempC, 11.6);
      expect(adapter.requests, hasLength(1));

      // Past the hour: a fresh request, and the cache is replaced.
      adapter.reply = (_) => _json(_reply(temp: 3.2, code: 71));
      env.now = env.now.add(const Duration(minutes: 2));
      final fresh = await client.forecast(lat: 35.0116, lng: 135.7681);
      expect(fresh!.tempC, 3.2);
      expect(fresh.look.word, 'Snow');
      expect(adapter.requests, hasLength(2));
      expect(await env.db.select(env.db.kvCache).get(), hasLength(1));
    });

    test('each city has its own cache entry', () async {
      await client.forecast(lat: 35.0116, lng: 135.7681);
      await client.forecast(lat: 35.6812, lng: 139.7671);
      await client.forecast(lat: 35.6812, lng: 139.7671);
      expect(adapter.requests, hasLength(2));
    });

    test('failures give null and cache nothing', () async {
      adapter.reply = (_) => _json({'error': true, 'reason': 'boom'}, status: 500);
      expect(await client.forecast(lat: 35, lng: 135), isNull);

      adapter.reply = (_) => throw DioException.connectionTimeout(
            timeout: OpenMeteoWeather.timeout,
            requestOptions: RequestOptions(),
          );
      expect(await client.forecast(lat: 35, lng: 135), isNull);

      adapter.reply = (_) => _json({'unexpected': 'shape'});
      expect(await client.forecast(lat: 35, lng: 135), isNull);

      expect(await env.db.select(env.db.kvCache).get(), isEmpty);
    });

    test('the timeout is five seconds', () {
      expect(OpenMeteoWeather.timeout, const Duration(seconds: 5));
      expect(OpenMeteoWeather.ttl, const Duration(hours: 1));
    });
  });

  group('providers', () {
    test('demo mode uses the scripted weather, never the network', () async {
      final env = await TestEnv.create(settings: {'demoMode': true});
      final c = env.container();
      expect(c.read(weatherClientProvider), isA<FakeWeather>());
      final sub = c.listen(todayWeatherProvider, (_, _) {});
      final w = await c.read(todayWeatherProvider.future);
      sub.close();
      expect(w, same(FakeWeather.sample));
      await env.dispose();
    });

    test('live mode uses Open-Meteo', () async {
      final env = await TestEnv.create();
      expect(env.container().read(weatherClientProvider), isA<OpenMeteoWeather>());
      await env.dispose();
    });

    test('the header city is the first trip city, else the pack default', () async {
      var env = await TestEnv.create(settings: {'tripCities': ['Kyoto', 'Osaka']});
      var city = env.container().read(todayCityProvider);
      expect(city.name, 'Kyoto');
      expect(city.lat, env.pack.cityCentres['Kyoto']!.lat);
      await env.dispose();

      env = await TestEnv.create();
      city = env.container().read(todayCityProvider);
      expect(city.name, 'Tokyo');
      expect(city.lat, env.pack.defaultCenter.lat);
      expect(const AppSettings().tripCities, isEmpty);
      await env.dispose();
    });
  });
}
