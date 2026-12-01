import Flutter
import GoogleMaps
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var mapsKeyProvided = false

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)

    // The Google Maps key is never compiled into the app. The traveller pastes it in
    // Settings, it is kept in the Keychain, and Dart hands it over here before the
    // first map is created.
    guard let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "TabiNativeConfig")
    else { return }
    let channel = FlutterMethodChannel(
      name: "tabi/native_config", binaryMessenger: registrar.messenger())
    channel.setMethodCallHandler { [weak self] call, result in
      switch call.method {
      case "provideMapsKey":
        guard let key = call.arguments as? String, !key.isEmpty else {
          result(false)
          return
        }
        if self?.mapsKeyProvided == true {
          result(true)
          return
        }
        self?.mapsKeyProvided = GMSServices.provideAPIKey(key)
        result(self?.mapsKeyProvided ?? false)
      case "bundleId":
        result(Bundle.main.bundleIdentifier)
      default:
        result(FlutterMethodNotImplemented)
      }
    }
  }
}
