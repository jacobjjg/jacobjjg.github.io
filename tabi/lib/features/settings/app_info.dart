import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// The user-facing app name (approval D-7).
const appDisplayName = 'Bilingual';

/// Credits and notices shown in About.
const aboutAttributions = <String>[
  'Maps and places: Google Maps',
  'Weather data by Open-Meteo.com',
  'Exchange rates: Frankfurter',
];

const translationDisclaimer =
    'Machine translation can be wrong. For emergencies, medicine or legal matters, use SOS and ask a person.';

/// "0.1.0 (1)". Wraps the platform plugin so tests can override it.
final appVersionProvider = FutureProvider<String>((ref) async {
  try {
    final info = await PackageInfo.fromPlatform();
    return info.buildNumber.isEmpty ? info.version : '${info.version} (${info.buildNumber})';
  } on Object {
    return 'unknown';
  }
});
