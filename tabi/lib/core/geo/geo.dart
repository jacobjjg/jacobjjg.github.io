import 'dart:math' as math;

class GeoPoint {
  const GeoPoint(this.lat, this.lng);
  final double lat;
  final double lng;

  /// Great-circle distance in metres.
  double distanceTo(GeoPoint o) {
    const r = 6371000.0;
    double rad(double d) => d * math.pi / 180;
    final dLat = rad(o.lat - lat), dLng = rad(o.lng - lng);
    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(rad(lat)) * math.cos(rad(o.lat)) * math.sin(dLng / 2) * math.sin(dLng / 2);
    return 2 * r * math.asin(math.min(1, math.sqrt(a)));
  }

  @override
  bool operator ==(Object other) => other is GeoPoint && other.lat == lat && other.lng == lng;

  @override
  int get hashCode => Object.hash(lat, lng);
}

/// Decodes a Google encoded polyline (precision 5).
List<GeoPoint> decodePolyline(String encoded) {
  final points = <GeoPoint>[];
  var index = 0, lat = 0, lng = 0;
  int next() {
    var result = 0, shift = 0, b = 0;
    do {
      b = encoded.codeUnitAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    return (result & 1) != 0 ? ~(result >> 1) : (result >> 1);
  }

  while (index < encoded.length) {
    lat += next();
    if (index >= encoded.length) break;
    lng += next();
    points.add(GeoPoint(lat / 1e5, lng / 1e5));
  }
  return points;
}

String formatDistance(num metres) =>
    metres < 950 ? '${(metres / 10).round() * 10} m' : '${(metres / 1000).toStringAsFixed(1)} km';

String formatDuration(int seconds) {
  final m = (seconds / 60).ceil();
  return m < 60 ? '$m min' : '${m ~/ 60} h ${m % 60} min';
}

/// Hand-off links. Trains and turn-by-turn open in Google Maps because
/// Google's Routes API does not cover Japanese transit.
abstract final class MapLinks {
  /// Official Google Maps URL. [mode] is transit, walking or driving.
  static Uri directions({
    required String destination,
    String? destinationPlaceId,
    GeoPoint? origin,
    String mode = 'transit',
    bool navigate = false,
  }) =>
      Uri.https('www.google.com', '/maps/dir/', {
        'api': '1',
        if (origin != null) 'origin': '${origin.lat},${origin.lng}',
        'destination': destination,
        'destination_place_id': ?destinationPlaceId,
        'travelmode': mode,
        if (navigate) 'dir_action': 'navigate',
      });

  static Uri place({required String query, String? placeId}) => Uri.https('www.google.com', '/maps/search/', {
        'api': '1',
        'query': query,
        'query_place_id': ?placeId,
      });

  /// Apple Maps fallback when Google Maps is not installed. r = transit, w = walking.
  static Uri appleDirections(GeoPoint to, {bool transit = true}) => Uri.https('maps.apple.com', '/', {
        'daddr': '${to.lat},${to.lng}',
        'dirflg': transit ? 'r' : 'w',
      });
}
