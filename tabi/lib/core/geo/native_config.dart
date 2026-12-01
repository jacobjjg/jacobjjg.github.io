import 'package:flutter/services.dart';

/// Small bridge to AppDelegate: hands the Maps key to the native SDK at
/// runtime so it is never compiled into the app.
abstract final class NativeConfig {
  static const _channel = MethodChannel('tabi/native_config');
  static bool mapsReady = false;

  static Future<bool> provideMapsKey(String key) async {
    try {
      mapsReady = await _channel.invokeMethod<bool>('provideMapsKey', key) ?? false;
    } on Object {
      mapsReady = false;
    }
    return mapsReady;
  }

  static Future<String?> bundleId() async {
    try {
      return await _channel.invokeMethod<String>('bundleId');
    } on Object {
      return null;
    }
  }
}
