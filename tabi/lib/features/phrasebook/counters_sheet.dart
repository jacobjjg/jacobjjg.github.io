import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../safety/safety_widgets.dart';
import 'phrasebook_logic.dart';

/// "How many": items (一つ…五つ) and people (一人…五人), from the pack.
Future<void> showCountersSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => const CountersSheet(),
  );
}

class CountersSheet extends ConsumerWidget {
  const CountersSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final counters = countersOf(pack);

    Widget row(List<Counter> list, String unitOne, String unitMany) => Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final (i, c) in list.indexed) ...[
              if (i > 0) const SizedBox(width: 8),
              Expanded(
                child: _CounterTile(
                  counter: c,
                  meaning: '${c.n} ${c.n == 1 ? unitOne : unitMany}',
                  onTap: () => openShowCard(
                    context,
                    ShowCardData(
                      headline: c.ja,
                      romaji: c.romaji,
                      caption: '${c.n} ${c.n == 1 ? unitOne : unitMany}',
                      locale: pack.ttsLocale,
                    ),
                  ),
                ),
              ),
            ],
          ],
        );

    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Semantics(header: true, child: Text('How many', style: TabiText.display(t, size: 22))),
            const SizedBox(height: 2),
            Text('Tap one to show it. Holding up fingers works too.', style: TabiText.secondary(t)),
            if (counters.items.isNotEmpty) ...[
              const SectionLabel('Things'),
              row(counters.items, 'item', 'items'),
            ],
            if (counters.people.isNotEmpty) ...[
              const SectionLabel('People'),
              row(counters.people, 'person', 'people'),
            ],
          ],
        ),
      ),
    );
  }
}

class _CounterTile extends StatelessWidget {
  const _CounterTile({required this.counter, required this.meaning, required this.onTap});
  final Counter counter;
  final String meaning;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    Widget fit(Widget child) => FittedBox(fit: BoxFit.scaleDown, child: child);
    return Semantics(
      button: true,
      label: '$meaning, ${counter.romaji}',
      excludeSemantics: true,
      onTap: onTap,
      child: TabiCard(
        onTap: onTap,
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
        child: Column(
          children: [
            fit(Text('${counter.n}', style: TabiText.numerals(t, size: 14, color: t.ink2))),
            const SizedBox(height: 4),
            fit(Text(counter.ja, maxLines: 1, style: TabiText.title(t, size: 22))),
            const SizedBox(height: 2),
            fit(Text(counter.romaji, maxLines: 1, style: withMacrons(TabiText.secondary(t, size: 12)))),
          ],
        ),
      ),
    );
  }
}
