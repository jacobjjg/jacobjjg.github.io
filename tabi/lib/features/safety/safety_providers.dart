import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:url_launcher/url_launcher.dart';

/// Hands a URI (tel:, https:, app-settings:) to the system. Returns false
/// when nothing could open it. Tests override this so no plugin is called.
typedef UrlOpener = Future<bool> Function(Uri uri);

final urlOpenerProvider = Provider<UrlOpener>((ref) {
  return (uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } on Object {
      return false;
    }
  };
});

/// One location fix, or null when location is off, refused or unavailable.
typedef WhereAmI = Future<({double lat, double lng})?> Function();

/// Asks for permission if needed, then takes a single high-accuracy fix.
/// Falls back to the last known position. Only called while the SOS sheet's
/// "Where am I" is open.
final whereAmIProvider = Provider<WhereAmI>((ref) {
  return () async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        return null;
      }
      Position? position;
      if (await Geolocator.isLocationServiceEnabled()) {
        try {
          position = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.high,
              timeLimit: Duration(seconds: 15),
            ),
          );
        } on Object {
          position = null;
        }
      }
      position ??= await Geolocator.getLastKnownPosition();
      if (position == null) return null;
      return (lat: position.latitude, lng: position.longitude);
    } on Object {
      return null;
    }
  };
});
