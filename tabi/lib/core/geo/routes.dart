import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../ai/openai.dart' show mapDioError;
import '../config/secrets.dart';
import '../config/settings.dart';
import 'geo.dart';
import 'native_config.dart';

class WalkStep {
  const WalkStep(this.instruction, this.distanceM);
  final String instruction;
  final int distanceM;
}

class WalkRoute {
  const WalkRoute({required this.seconds, required this.metres, required this.points, required this.steps});
  final int seconds;
  final int metres;
  final List<GeoPoint> points;
  final List<WalkStep> steps;
}

/// Walking routes only. Google's Routes API excludes Japanese transit, so
/// trains are handed off to the Google Maps app (see MapLinks).
abstract interface class RoutesClient {
  /// Null when no route was found.
  Future<WalkRoute?> walk(GeoPoint from, GeoPoint to);
}

class GoogleRoutesClient implements RoutesClient {
  GoogleRoutesClient(this._key, {Dio? dio})
      : _dio = dio ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 5), receiveTimeout: const Duration(seconds: 12)));
  final String _key;
  final Dio _dio;

  @override
  Future<WalkRoute?> walk(GeoPoint from, GeoPoint to) async {
    Map<String, dynamic> wp(GeoPoint p) => {
          'location': {
            'latLng': {'latitude': p.lat, 'longitude': p.lng},
          },
        };
    try {
      final bundle = await NativeConfig.bundleId();
      // No routingPreference: it is rejected for WALK.
      final res = await _dio.post<Map<String, dynamic>>(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        data: {
          'origin': wp(from),
          'destination': wp(to),
          'travelMode': 'WALK',
          'languageCode': 'en-US',
          'regionCode': 'JP',
          'units': 'METRIC',
        },
        options: Options(
          headers: {
            'X-Goog-Api-Key': _key,
            'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,'
                'routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters',
            'X-Ios-Bundle-Identifier': ?bundle,
          },
        ),
      );
      final routes = res.data?['routes'] as List? ?? const [];
      if (routes.isEmpty) return null;
      final r = routes.first as Map<String, dynamic>;
      final duration = int.tryParse('${r['duration']}'.replaceAll('s', '')) ?? 0;
      return WalkRoute(
        seconds: duration,
        metres: (r['distanceMeters'] as num?)?.toInt() ?? 0,
        points: decodePolyline(((r['polyline'] as Map?)?['encodedPolyline'] as String?) ?? ''),
        steps: [
          for (final leg in (r['legs'] as List? ?? const []))
            for (final s in ((leg as Map)['steps'] as List? ?? const []))
              if (((s as Map)['navigationInstruction'] as Map?)?['instructions'] != null)
                WalkStep(
                  (s['navigationInstruction'] as Map)['instructions'] as String,
                  (s['distanceMeters'] as num?)?.toInt() ?? 0,
                ),
        ],
      );
    } on DioException catch (e) {
      throw mapDioError(e, 'Google');
    }
  }
}

/// Demo and tests: an L-shaped walk at 80 m per minute.
class FakeRoutesClient implements RoutesClient {
  const FakeRoutesClient();

  @override
  Future<WalkRoute?> walk(GeoPoint from, GeoPoint to) async {
    final corner = GeoPoint(from.lat, to.lng);
    final metres = (from.distanceTo(corner) + corner.distanceTo(to)).round();
    return WalkRoute(
      seconds: (metres / 80 * 60).round(),
      metres: metres,
      points: [from, corner, to],
      steps: [
        WalkStep('Head ${to.lng >= from.lng ? 'east' : 'west'}', from.distanceTo(corner).round()),
        WalkStep('Turn ${to.lat >= from.lat ? 'left' : 'right'}', corner.distanceTo(to).round()),
        const WalkStep('Your destination is ahead', 0),
      ],
    );
  }
}

final routesClientProvider = Provider<RoutesClient?>((ref) {
  if (ref.watch(demoModeProvider)) return const FakeRoutesClient();
  final key = ref.watch(secretsProvider.select((s) => s.restKey));
  return (key == null || key.isEmpty) ? null : GoogleRoutesClient(key);
});
