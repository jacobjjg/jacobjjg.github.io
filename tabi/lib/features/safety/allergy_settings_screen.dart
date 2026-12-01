import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import 'allergy_card.dart';
import 'safety_widgets.dart';

/// Settings, Safety, My allergies: what the traveller cannot eat. Feeds the
/// allergy card, the phrasebook blanks and the menu flags in Lens.
class AllergySettingsScreen extends ConsumerWidget {
  const AllergySettingsScreen({super.key});

  void _toggle(WidgetRef ref, String key, List<String> current, String id) {
    final next = current.contains(id) ? current.where((e) => e != id).toList() : [...current, id];
    unawaited(ref.read(settingsProvider.notifier).update({key: next}));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final settings = ref.watch(settingsProvider);
    final count = selectedAllergens(pack, settings).length;
    final ready = hasAllergyCard(pack, settings);

    return SubScreen(
      title: 'My allergies',
      bottom: ShowButton(
        label: ready ? 'Show allergy card' : 'Choose something to make a card',
        onPressed: ready ? () => openAllergyCard(context, ref) : null,
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 24),
        children: [
          const StatusBanner(
            tone: BannerTone.warn,
            icon: LucideIcons.triangleAlert,
            message: 'DRAFT list: confirm with staff. These names have not yet been checked against '
                "Japan's official allergen list, and a card is an aid, not a guarantee.",
          ),
          const SectionLabel('How serious'),
          TabiCard(
            padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
            child: MergeSemantics(
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Severe allergy', style: TabiText.title(t, size: 16)),
                        const SizedBox(height: 2),
                        Text(
                          settings.allergySevere
                              ? 'The card says even a small amount can be life-threatening and asks for separate utensils.'
                              : 'The card states the allergy without the life-threatening warning.',
                          style: TabiText.secondary(t),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Switch(
                    value: settings.allergySevere,
                    onChanged: (v) => unawaited(ref.read(settingsProvider.notifier).update({'allergySevere': v})),
                  ),
                ],
              ),
            ),
          ),
          SectionLabel(count == 0 ? 'Allergens' : 'Allergens · $count chosen'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final a in pack.allergens)
                TabiChip(
                  key: ValueKey('allergen-${a.id}'),
                  label: '${a.en}  ${a.ja}',
                  icon: settings.allergies.contains(a.id) ? LucideIcons.check : null,
                  selected: settings.allergies.contains(a.id),
                  onTap: () => _toggle(ref, 'allergies', settings.allergies, a.id),
                ),
            ],
          ),
          const SectionLabel('Diet'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final d in pack.dietFlags)
                TabiChip(
                  key: ValueKey('diet-${d.id}'),
                  label: d.en,
                  icon: settings.dietFlags.contains(d.id) ? LucideIcons.check : null,
                  selected: settings.dietFlags.contains(d.id),
                  onTap: () => _toggle(ref, 'dietFlags', settings.dietFlags, d.id),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            'Kept only on this iPhone. Used for the allergy card, phrases with a blank for an allergen, and menu warnings.',
            style: TabiText.secondary(t),
          ),
        ],
      ),
    );
  }
}
