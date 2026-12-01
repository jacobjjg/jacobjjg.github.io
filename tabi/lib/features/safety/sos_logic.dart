import '../../core/destination/pack.dart';

/// The services the SOS sheet may list: verified and sourced only, emergency
/// numbers first, then information lines.
List<EmergencyService> sosServices(DestinationPack pack) {
  final shown = pack.emergency.where((e) => e.showable).toList();
  return [
    ...shown.where((e) => e.tier == 'primary'),
    ...shown.where((e) => e.tier == 'info'),
    ...shown.where((e) => e.tier != 'primary' && e.tier != 'info'),
  ];
}

/// A dialable `tel:` URI. Accepts a number or an existing `tel:` string and
/// percent-encodes `#` (so #9110 becomes `tel:%239110`).
Uri telUriFor(String telOrNumber) {
  var raw = telOrNumber.trim();
  if (raw.toLowerCase().startsWith('tel:')) raw = raw.substring(4);
  raw = Uri.decodeComponent(raw).replaceAll(RegExp(r'[^0-9+#*\-]'), '');
  return Uri.parse('tel:${raw.replaceAll('#', '%23')}');
}

Uri telUri(EmergencyService e) => telUriFor(e.tel.isEmpty ? e.number : e.tel);

/// True for the short free emergency numbers (110, 119, 118).
bool isEmergencyNumber(EmergencyService e) => RegExp(r'^\d{3}$').hasMatch(e.number);

/// Dialling `#` can fail on roaming phones.
bool mayFailOnForeignSim(EmergencyService e) => e.number.contains('#');

/// Opening hours as a short line, e.g. "Hours: 24 h".
String? hoursLabel(EmergencyService e) {
  final h = e.hours?.trim() ?? '';
  return h.isEmpty ? null : 'Hours: $h';
}

final _editorialRemark = RegExp(r'\s*\([^()]*\b(do not display|not verified|confirm before)\b[^()]*\)', caseSensitive: false);

/// The entry's notes for the traveller. Bracketed remarks addressed to
/// editors ("hours not verified; do not display hours") are left out.
String? publicNotes(EmergencyService e) {
  final n = (e.notes ?? '').replaceAll(_editorialRemark, '').trim();
  return n.isEmpty ? null : n;
}

/// The most recent verification date among the listed services.
String? lastVerifiedOn(DestinationPack pack) {
  String? latest;
  for (final e in sosServices(pack)) {
    final d = e.verifiedOn;
    if (d != null && (latest == null || d.compareTo(latest) > 0)) latest = d;
  }
  return latest;
}

String formatCoords(double lat, double lng) => '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}';

/// Opens Google Maps (app or web) at the given point.
Uri googleMapsUri(double lat, double lng) =>
    Uri.parse('https://www.google.com/maps/search/?api=1&query=${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}');

/// Paraphrase of JNTO / JMA guidance (docs/features/phrasebook-safety.md §2.1).
/// Keep in step with the spec; do not add points from memory.
const kQuakePoints = <String>[
  'Stay calm and protect yourself.',
  'Do not rush outside until the shaking stops.',
  'Put out flames.',
  'On a train, hold the handrails and never step onto the tracks.',
  'Near the coast, or after strong or long shaking, go to higher ground immediately. Do not wait for a warning.',
  'Stay away from the waterfront until the warning is lifted. Tsunamis come in waves for hours.',
  'Major Tsunami Warning (over 3 m), Tsunami Warning (up to 3 m) and Tsunami Advisory (up to 1 m) all mean evacuate.',
  'Find the evacuation routes when you check in.',
];

const kQuakeAlertNote =
    'This app does not send alerts. Follow official alerts and instructions from the authorities and staff around you.';

/// Spec §2.4, with the app's public name.
const kSosDisclaimer =
    'Bilingual is not an emergency service. Numbers are copied from official sources on the date shown. '
    'In an emergency call first. Machine translation can be wrong.';

String verifiedFooter(DestinationPack pack) {
  final d = lastVerifiedOn(pack);
  return d == null ? 'Numbers not yet verified.' : 'Last verified $d from official Japanese sources';
}
