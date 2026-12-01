import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../core/config/settings.dart';
import '../core/design/widgets.dart';
import '../core/util/money.dart';
import '../features/map/places_repo.dart';
import '../features/money/money_links.dart';
import '../features/phrasebook/phrasebook_data.dart';

/// Where features that were built apart meet: Today's spend card, and saved
/// places offered when a phrase has a `{place}` blank.

/// Today: what has been spent so far and the cash left.
class TodaySpendCard extends ConsumerWidget {
  const TodaySpendCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final spend = ref.watch(todaySpendProvider).value;
    final meta = CurrencyMeta.of(ref.watch(settingsProvider.select((s) => s.homeCurrency)));
    final spent = spend?.spentJpy ?? 0;
    return TabiCard(
      onTap: () => context.push('/expenses'),
      child: Row(
        children: [
          const Roundel(TabiSection.yen, size: 30),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Spent today', style: TabiText.secondary(t)),
                Text(
                  spent == 0 ? 'Nothing yet' : '${formatYen(spent)} · ${meta.format(spend!.spentHomeMinor)}',
                  style: TabiText.title(t),
                ),
                if (spend != null && spend.cashOnHandJpy > 0)
                  Text('Cash on hand ${formatYen(spend.cashOnHandJpy)}', style: TabiText.secondary(t)),
              ],
            ),
          ),
          TabiIconButton(
            icon: LucideIcons.plus,
            label: 'Add an expense',
            filled: true,
            onPressed: () => showAddExpenseSheet(context),
          ),
        ],
      ),
    );
  }
}

/// Lets the traveller pick a saved place for a phrase such as
/// "Please take me to {place}". Returns its Japanese name when known.
Future<String?> pickSavedPlaceName(BuildContext context) => showModalBottomSheet<String>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (sheetContext) => Consumer(
    builder: (context, ref, _) {
      final t = context.tokens;
      final places = ref.watch(savedPlacesProvider).value ?? const <SavedPlace>[];
      return ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 16),
        children: [
          Text('Choose a saved place', style: TabiText.title(t, size: 20)),
          const SizedBox(height: 8),
          if (places.isEmpty)
            const EmptyState(
              icon: LucideIcons.mapPin,
              title: 'No saved places yet',
              message: 'Save a place on the Map tab and it will appear here.',
            ),
          for (final p in places)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: TabiCard(
                onTap: () => Navigator.of(sheetContext).pop(p.nameJa ?? p.title),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(p.title, style: TabiText.body(t)),
                    if (p.nameJa != null) Text(p.nameJa!, style: TabiText.secondary(t)),
                  ],
                ),
              ),
            ),
        ],
      );
    },
  ),
);

/// Provider overrides that connect the features. Used by the real app.
final List<Override> integrationOverrides = [phrasePlacePickerProvider.overrideWithValue(pickSavedPlaceName)];
