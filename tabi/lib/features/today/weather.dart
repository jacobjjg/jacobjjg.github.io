import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart' show IconData;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';

/// Shown next to any weather data (CC BY 4.0 requirement).
const weatherAttribution = 'Weather data by Open-Meteo.com';

/// A WMO weather code as a short word and an icon.
class WeatherLook {
  const WeatherLook(this.word, this.icon);
  final String word;
  final IconData icon;
}

/// Maps WMO weather interpretation codes (as used by Open-Meteo).
WeatherLook weatherLook(int code, {bool night = false}) => switch (code) {
      0 => WeatherLook('Clear', night ? LucideIcons.moon : LucideIcons.sun),
      1 => WeatherLook('Mostly clear', night ? LucideIcons.moon : LucideIcons.sun),
      2 => WeatherLook('Partly cloudy', night ? LucideIcons.cloudMoon : LucideIcons.cloudSun),
      3 => const WeatherLook('Cloudy', LucideIcons.cloud),
      45 || 48 => const WeatherLook('Fog', LucideIcons.cloudFog),
      51 || 53 || 55 => const WeatherLook('Drizzle', LucideIcons.cloudDrizzle),
      56 || 57 => const WeatherLook('Freezing drizzle', LucideIcons.cloudDrizzle),
      61 || 63 || 65 => const WeatherLook('Rain', LucideIcons.cloudRain),
      66 || 67 => const WeatherLook('Freezing rain', LucideIcons.cloudHail),
      71 || 73 || 75 || 77 => const WeatherLook('Snow', LucideIcons.cloudSnow),
      80 || 81 || 82 => const WeatherLook('Showers', LucideIcons.cloudRainWind),
      85 || 86 => const WeatherLook('Snow showers', LucideIcons.cloudSnow),
      95 => const WeatherLook('Thunderstorm', LucideIcons.cloudLightning),
      96 || 99 => const WeatherLook('Thunder and hail', LucideIcons.cloudLightning),
      _ => const WeatherLook('Weather', LucideIcons.thermometer),
    };

/// What the Today header shows.
class Weather {
  const Weather({
    required this.tempC,
    required this.code,
    this.maxC,
    this.minC,
    this.rainNext3hPercent,
    this.night = false,
  });

  final double tempC;
  final int code;
  final double? maxC;
  final double? minC;

  /// Highest chance of rain in the next three hours, 0..100.
  final int? rainNext3hPercent;
  final bool night;

  WeatherLook get look => weatherLook(code, night: night);
  bool get bringUmbrella => (rainNext3hPercent ?? 0) >= 60;

  /// Reads an Open-Meteo forecast reply. [japanNow] is the Japan wall clock,
  /// used to pick the next hours and day or night. Returns null when the
  /// reply does not have the expected shape.
  static Weather? fromOpenMeteo(Map<String, dynamic> j, DateTime japanNow) {
    try {
      final current = j['current'] as Map<String, dynamic>;
      final temp = (current['temperature_2m'] as num).toDouble();
      final code = (current['weather_code'] as num).toInt();
      final daily = j['daily'] as Map<String, dynamic>?;
      final today = ymd(japanNow);
      double? max, min;
      var night = false;
      if (daily != null) {
        final days = [for (final d in daily['time'] as List? ?? const []) '$d'];
        final i = days.indexOf(today);
        if (i >= 0) {
          num? at(String key) {
            final list = daily[key] as List?;
            return list != null && i < list.length ? list[i] as num? : null;
          }

          max = at('temperature_2m_max')?.toDouble();
          min = at('temperature_2m_min')?.toDouble();
          String? text(String key) {
            final list = daily[key] as List?;
            return list != null && i < list.length ? list[i] as String? : null;
          }

          final nowKey = _hourKey(japanNow, minutes: true);
          final rise = text('sunrise'), set = text('sunset');
          if (rise != null && set != null) {
            night = nowKey.compareTo(rise) < 0 || nowKey.compareTo(set) >= 0;
          }
        }
      }
      int? rain;
      final hourly = j['hourly'] as Map<String, dynamic>?;
      if (hourly != null) {
        final times = [for (final t in hourly['time'] as List? ?? const []) '$t'];
        final probs = hourly['precipitation_probability'] as List? ?? const [];
        final from = _hourKey(japanNow);
        final to = _hourKey(japanNow.add(const Duration(hours: 3)));
        for (var i = 0; i < times.length && i < probs.length; i++) {
          final p = probs[i] as num?;
          if (p == null) continue;
          if (times[i].compareTo(from) >= 0 && times[i].compareTo(to) < 0) {
            rain = rain == null || p > rain ? p.toInt() : rain;
          }
        }
      }
      return Weather(tempC: temp, code: code, maxC: max, minC: min, rainNext3hPercent: rain, night: night);
    } on Object {
      return null;
    }
  }

  /// `YYYY-MM-DDTHH:00`, the format Open-Meteo uses for local times.
  static String _hourKey(DateTime d, {bool minutes = false}) =>
      '${ymd(d)}T${d.hour.toString().padLeft(2, '0')}:${minutes ? d.minute.toString().padLeft(2, '0') : '00'}';
}

abstract interface class WeatherClient {
  /// The forecast for a point, or null when it cannot be had right now.
  Future<Weather?> forecast({required double lat, required double lng});
}

/// Open-Meteo (free tier, non-commercial, attribution required). Replies are
/// cached for an hour in the key-value cache table.
class OpenMeteoWeather implements WeatherClient {
  OpenMeteoWeather({required this.dio, required this.db, required this.clock});

  final Dio dio;
  final AppDatabase db;
  final DateTime Function() clock;

  static const endpoint = 'https://api.open-meteo.com/v1/forecast';
  static const ttl = Duration(hours: 1);
  static const timeout = Duration(seconds: 5);

  static String cacheKey(double lat, double lng) => 'weather:${lat.toStringAsFixed(2)},${lng.toStringAsFixed(2)}';

  @override
  Future<Weather?> forecast({required double lat, required double lng}) async {
    final now = clock();
    final key = cacheKey(lat, lng);
    try {
      final cached = await (db.select(db.kvCache)..where((t) => t.key.equals(key))).getSingleOrNull();
      if (cached != null && cached.expiresAt.isAfter(now)) {
        final hit = Weather.fromOpenMeteo(jsonDecode(cached.valueJson) as Map<String, dynamic>, japanNow(now));
        if (hit != null) return hit;
      }
      final res = await dio.get<Map<String, dynamic>>(
        endpoint,
        queryParameters: {
          'latitude': lat.toStringAsFixed(4),
          'longitude': lng.toStringAsFixed(4),
          'current': 'temperature_2m,weather_code',
          'hourly': 'precipitation_probability',
          'daily': 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset',
          'timezone': 'Asia/Tokyo',
          'forecast_days': 3,
        },
        options: Options(
          sendTimeout: timeout,
          receiveTimeout: timeout,
          responseType: ResponseType.json,
        ),
      );
      final data = res.data;
      if (data == null) return null;
      final weather = Weather.fromOpenMeteo(data, japanNow(now));
      if (weather == null) return null;
      await db.into(db.kvCache).insertOnConflictUpdate(
            KvCacheCompanion.insert(key: key, valueJson: jsonEncode(data), expiresAt: now.add(ttl)),
          );
      return weather;
    } on Object {
      // No signal, a timeout or an odd reply: the header just hides weather.
      return null;
    }
  }
}

/// Scripted weather for demo mode and tests. No network.
class FakeWeather implements WeatherClient {
  const FakeWeather([this.weather = sample]);
  final Weather? weather;

  static const sample = Weather(tempC: 12, code: 2, maxC: 15, minC: 6, rainNext3hPercent: 20);

  @override
  Future<Weather?> forecast({required double lat, required double lng}) async => weather;
}

final weatherDioProvider = Provider<Dio>((ref) {
  final dio = Dio(BaseOptions(connectTimeout: OpenMeteoWeather.timeout, receiveTimeout: OpenMeteoWeather.timeout));
  ref.onDispose(dio.close);
  return dio;
});

final weatherClientProvider = Provider<WeatherClient>((ref) {
  if (ref.watch(demoModeProvider)) return const FakeWeather();
  return OpenMeteoWeather(
    dio: ref.watch(weatherDioProvider),
    db: ref.watch(dbProvider),
    clock: ref.watch(clockProvider),
  );
});

/// The city the Today header is about: the first trip city, else the pack's
/// default (never the traveller's own location).
final todayCityProvider = Provider<({String name, double lat, double lng})>((ref) {
  final pack = ref.watch(packProvider);
  final cities = ref.watch(settingsProvider.select((s) => s.tripCities));
  for (final c in cities) {
    final centre = pack.cityCentres[c];
    if (centre != null) return (name: c, lat: centre.lat, lng: centre.lng);
  }
  for (final e in pack.cityCentres.entries) {
    if (e.value.lat == pack.defaultCenter.lat && e.value.lng == pack.defaultCenter.lng) {
      return (name: e.key, lat: e.value.lat, lng: e.value.lng);
    }
  }
  return (name: pack.displayName, lat: pack.defaultCenter.lat, lng: pack.defaultCenter.lng);
});

final todayWeatherProvider = FutureProvider.autoDispose<Weather?>((ref) {
  final city = ref.watch(todayCityProvider);
  return ref.watch(weatherClientProvider).forecast(lat: city.lat, lng: city.lng);
});
