import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/secrets.dart';
import '../../core/config/settings.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/geo/native_config.dart';
import '../../core/providers.dart';
import '../../core/util/money.dart';
import '../../core/util/text_utils.dart';
import '../trip/trip_data.dart';

// Trip basics and key storage shared by onboarding and Settings.

/// Hands a new Maps key to the native SDK straight away (it is otherwise only
/// read at launch). Behind a provider so tests never touch the platform.
final mapsKeyApplierProvider = Provider<Future<void> Function(String key)>(
  (ref) => (key) async {
    await NativeConfig.provideMapsKey(key);
  },
);

/// Stores (or with an empty value removes) one API key in the Keychain.
Future<void> saveSecret(WidgetRef ref, String id, String? value) async {
  final clean = (value ?? '').trim();
  final apply = ref.read(mapsKeyApplierProvider);
  await ref.read(secretsProvider.notifier).set(id, clean.isEmpty ? null : clean);
  if (id == Secrets.kMapsSdk && clean.isNotEmpty) await apply(clean);
}

/// "Set · ends in ab12" or "Not set". Never shows more than four characters.
String secretStatus(String? value) {
  final v = value ?? '';
  if (v.isEmpty) return 'Not set';
  if (v.length < 12) return 'Set';
  return 'Set · ends in ${v.substring(v.length - 4)}';
}

String tripDateLabel(String? stored) {
  final d = parseYmd(stored);
  return d == null ? 'Not set' : '${weekdayShort(d)} ${formatDate(d)}';
}

/// Asks for the first or last day of the trip and stores it as `YYYY-MM-DD`.
Future<void> pickTripDate(BuildContext context, WidgetRef ref, {required bool start}) async {
  final settings = ref.read(settingsProvider);
  final notifier = ref.read(settingsProvider.notifier);
  final j = japanNow(ref.read(clockProvider)());
  final today = DateTime.utc(j.year, j.month, j.day);
  final tripStart = parseYmd(settings.tripStart);
  final tripEnd = parseYmd(settings.tripEnd);
  final first = start
      ? today.subtract(const Duration(days: 365))
      : (tripStart ?? today.subtract(const Duration(days: 365)));
  final last = today.add(const Duration(days: 365 * 3));
  var initial = (start ? tripStart : (tripEnd ?? tripStart)) ?? today;
  if (initial.isBefore(first)) initial = first;
  if (initial.isAfter(last)) initial = last;
  final picked = await showDatePicker(
    context: context,
    initialDate: initial,
    firstDate: first,
    lastDate: last,
    helpText: start ? 'First day in Japan' : 'Last day in Japan',
  );
  if (picked == null) return;
  final day = DateTime.utc(picked.year, picked.month, picked.day);
  if (start) {
    await notifier.update({
      'tripStart': ymd(day),
      // Keep the end on or after the start.
      if (tripEnd != null && tripEnd.isBefore(day)) 'tripEnd': ymd(day),
    });
  } else {
    await notifier.update({'tripEnd': ymd(day)});
  }
}

/// Multi-select chips for the cities in the destination pack. The first city
/// chosen is the one the Today header and weather use.
class CityChips extends ConsumerWidget {
  const CityChips({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cities = ref.watch(packProvider).cityCentres.keys;
    final chosen = ref.watch(settingsProvider.select((s) => s.tripCities));
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final c in cities)
          TabiChip(
            label: c,
            selected: chosen.contains(c),
            onTap: () => ref.read(settingsProvider.notifier).update({
              'tripCities': chosen.contains(c) ? [...chosen.where((x) => x != c)] : [...chosen, c],
            }),
          ),
      ],
    );
  }
}

String currencyLabel(String code) {
  final m = CurrencyMeta.of(code);
  final symbol = m.symbol.trim();
  return symbol == m.code ? m.code : '${m.code} $symbol';
}

/// Bottom sheet to pick the home currency.
Future<void> showCurrencySheet(BuildContext context, WidgetRef ref) async {
  final current = ref.read(settingsProvider).homeCurrency;
  final notifier = ref.read(settingsProvider.notifier);
  final picked = await showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (context) {
      final t = context.tokens;
      return DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        maxChildSize: 0.92,
        builder: (context, controller) => ListView(
          controller: controller,
          padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 16),
          children: [
            Semantics(header: true, child: Text('Home currency', style: TabiText.display(t, size: 22))),
            const SizedBox(height: 4),
            Text('Prices in yen are shown in this currency too.', style: TabiText.secondary(t)),
            const SizedBox(height: 8),
            for (final m in CurrencyMeta.all.values)
              Semantics(
                button: true,
                selected: m.code == current,
                child: InkWell(
                  onTap: () => Navigator.of(context).pop(m.code),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: TabiDims.minTarget),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              currencyLabel(m.code),
                              style: m.code == current ? TabiText.title(t, size: 16) : TabiText.body(t),
                            ),
                          ),
                          if (m.code == current) Icon(LucideIcons.check, size: 18, color: t.primary),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      );
    },
  );
  if (picked != null) await notifier.update({'homeCurrency': picked});
}

/// Parses a non-negative amount typed by the traveller ("1,250.50").
double? parseAmount(String text) {
  final v = double.tryParse(text.replaceAll(',', '').trim());
  return v == null || v.isNaN || v.isInfinite || v < 0 ? null : v;
}

/// "120" or "120.50": no trailing zeros for whole amounts.
String formatAmount(double v) => v == v.roundToDouble() ? formatInt(v.round()) : v.toStringAsFixed(2);
