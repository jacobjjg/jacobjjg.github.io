import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

import '../config/settings.dart';
import 'geo.dart';

/// Foreground location only. Never tracks in the background.
abstract interface class LocationService {
  /// Null when permission is denied or no fix is available.
  Future<GeoPoint?> current();
}

class DeviceLocation implements LocationService {
  @override
  Future<GeoPoint?> current() async {
    try {
      var p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
      if (p == LocationPermission.denied || p == LocationPermission.deniedForever) return null;
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 8)),
      );
      return GeoPoint(pos.latitude, pos.longitude);
    } on Object {
      return null;
    }
  }
}

/// Demo and tests: standing at Shibuya's Hachiko exit.
class FixedLocation implements LocationService {
  const FixedLocation([this.point = const GeoPoint(35.6590, 139.7006)]);
  final GeoPoint point;

  @override
  Future<GeoPoint?> current() async => point;
}

final locationProvider = Provider<LocationService>(
  (ref) => ref.watch(demoModeProvider) ? const FixedLocation() : DeviceLocation(),
);
