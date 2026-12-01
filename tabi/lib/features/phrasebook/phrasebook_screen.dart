import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../safety/safety_providers.dart';
import '../safety/safety_widgets.dart';
import 'counters_sheet.dart';
import 'phrase_detail_sheet.dart';
import 'phrase_dialogs.dart';
import 'phrasebook_data.dart';
import 'phrasebook_logic.dart';
import 'staff_ask_card.dart';

export 'phrasebook_data.dart' show PlacePicker, addPhraseFromTalk, phrasePlacePickerProvider;

/// Curated phrases, the traveller's own, and the questions staff ask.
/// Pushed at `/phrasebook`. Everything here works offline.
class PhrasebookScreen extends ConsumerStatefulWidget {
  const PhrasebookScreen({this.placePicker, this.initialFilter, super.key});

  static const filterAll = 'all';
  static const filterFavourites = 'favourites';
  static const filterRecent = 'recent';
  static const filterMine = 'mine';
  static const filterStaff = 'staff';

  /// Filter key for a pack category, e.g. `categoryFilter('dining')`.
  static String categoryFilter(String id) => 'cat:$id';

  /// Picks a saved place for `{place}` blanks. Null falls back to
  /// [phrasePlacePickerProvider], then to typing the name.
  final PlacePicker? placePicker;

  /// One of the filter constants, to open on a given list.
  final String? initialFilter;

  @override
  ConsumerState<PhrasebookScreen> createState() => _PhrasebookScreenState();
}

const _categoryIcons = <String, IconData>{
  'chat': LucideIcons.messageCircle,
  'utensils': LucideIcons.utensils,
  'shield-alert': LucideIcons.shieldAlert,
  'train': LucideIcons.trainFront,
  'map-pin': LucideIcons.mapPin,
  'shopping-bag': LucideIcons.shoppingBag,
  'bed': LucideIcons.bed,
  'heart-pulse': LucideIcons.heartPulse,
  'landmark': LucideIcons.landmark,
  'smile': LucideIcons.smile,
};

sealed class _Row {
  const _Row();
}

class _HeaderRow extends _Row {
  const _HeaderRow(this.text);
  final String text;
}

class _PhraseRow extends _Row {
  const _PhraseRow(this.phrase);
  final Phrase phrase;
}

class _StaffRow extends _Row {
  const _StaffRow(this.ask);
  final StaffAsk ask;
}

class _PhrasebookScreenState extends ConsumerState<PhrasebookScreen> {
  late String _filter = widget.initialFilter ?? PhrasebookScreen.filterAll;
  final TextEditingController _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _addPhrase() async {
    final draft = await showPhraseEditor(context);
    if (draft == null || !mounted) return;
    await ref.read(phrasebookStoreProvider).addCustom(ja: draft.ja, en: draft.en, romaji: draft.romaji);
    if (!mounted) return;
    setState(() {
      _filter = PhrasebookScreen.filterMine;
      _query = '';
      _search.clear();
    });
  }

  List<_Row> _rows(DestinationPack pack, Map<String, PhraseMark> marks, List<Phrase> mine) {
    final q = _query;
    final searching = q.trim().isNotEmpty;
    final everything = [...pack.phrases, ...mine];
    List<_Row> phrases(Iterable<Phrase> list) => [for (final p in searchPhrases(list, q)) _PhraseRow(p)];
    List<_Row> staff() => [for (final a in pack.staffAsks) if (staffAskMatches(a, q)) _StaffRow(a)];

    switch (_filter) {
      case PhrasebookScreen.filterFavourites:
        return phrases(everything.where((p) => marks[p.id]?.favorite ?? false));
      case PhrasebookScreen.filterRecent:
        final used = everything.where((p) => marks[p.id]?.lastUsedAt != null).toList()
          ..sort((a, b) => marks[b.id]!.lastUsedAt!.compareTo(marks[a.id]!.lastUsedAt!));
        return phrases(used.take(20));
      case PhrasebookScreen.filterMine:
        return phrases(mine);
      case PhrasebookScreen.filterStaff:
        return staff();
      case PhrasebookScreen.filterAll:
        if (searching) {
          final found = phrases(everything);
          final asks = staff();
          return [...found, if (asks.isNotEmpty) const _HeaderRow('Staff may ask'), ...asks];
        }
        return [
          if (mine.isNotEmpty) ...[const _HeaderRow('My phrases'), ...phrases(mine)],
          for (final c in pack.categories) ...[
            _HeaderRow(c.en),
            ...phrases(pack.phrases.where((p) => p.cat == c.id)),
          ],
        ];
      default:
        final cat = _filter.startsWith('cat:') ? _filter.substring(4) : _filter;
        return phrases(pack.phrases.where((p) => p.cat == cat));
    }
  }

  Widget _empty() {
    if (_query.trim().isNotEmpty) {
      return EmptyState(
        icon: LucideIcons.search,
        title: 'No phrase found',
        message: 'Try another word, in English, romaji or Japanese. Or add your own.',
        actionLabel: 'Add a phrase',
        onAction: _addPhrase,
      );
    }
    return switch (_filter) {
      PhrasebookScreen.filterFavourites => const EmptyState(
          icon: LucideIcons.star,
          title: 'No favourites yet',
          message: 'Tap the star on a phrase to keep it here.',
        ),
      PhrasebookScreen.filterMine => EmptyState(
          icon: LucideIcons.pencil,
          title: 'No phrases of your own yet',
          message: 'Add one here, or star a line in Talk to keep it.',
          actionLabel: 'Add a phrase',
          onAction: _addPhrase,
        ),
      PhrasebookScreen.filterRecent => const EmptyState(
          icon: LucideIcons.history,
          title: 'Nothing used yet',
          message: 'Phrases you speak or show appear here.',
        ),
      _ => const EmptyState(icon: LucideIcons.bookOpen, title: 'Nothing here yet'),
    };
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final marks = ref.watch(phraseMarksProvider).value ?? const <String, PhraseMark>{};
    final mine = [for (final c in ref.watch(customPhrasesProvider).value ?? const <CustomPhrase>[]) customToPhrase(c)];
    final hasVoice = ref.watch(phraseVoiceProvider).value ?? true;
    final showRomaji = ref.watch(settingsProvider.select((s) => s.showRomaji));
    final hasRecent = marks.values.any((m) => m.lastUsedAt != null);
    final rows = _rows(pack, marks, mine);

    Widget chip(String key, String label, [IconData? icon]) => Padding(
          padding: const EdgeInsets.only(right: 8),
          child: TabiChip(
            key: ValueKey('filter-$key'),
            label: label,
            icon: icon,
            selected: _filter == key,
            onTap: () => setState(() => _filter = key),
          ),
        );

    return SubScreen(
      title: 'Phrasebook',
      bottom: Row(
        children: [
          TabiButton(
            key: const ValueKey('phrasebook-counters'),
            label: 'Counters',
            icon: LucideIcons.hash,
            height: TabiDims.bigTarget,
            onPressed: () => showCountersSheet(context),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: TabiButton(
              key: const ValueKey('phrasebook-add'),
              label: 'Add phrase',
              icon: LucideIcons.plus,
              kind: TabiButtonKind.primary,
              height: TabiDims.bigTarget,
              expand: true,
              onPressed: _addPhrase,
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 2, TabiDims.gutter, 8),
            child: TextField(
              key: const ValueKey('phrasebook-search'),
              controller: _search,
              onChanged: (v) => setState(() => _query = v),
              style: TabiText.body(t),
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Search in English, romaji or Japanese',
                prefixIcon: Icon(LucideIcons.search, size: 18, color: t.ink2),
                suffixIcon: _query.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        icon: Icon(LucideIcons.x, size: 18, color: t.ink2),
                        onPressed: () => setState(() {
                          _search.clear();
                          _query = '';
                        }),
                      ),
              ),
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, 8, 8),
            child: Row(
              children: [
                chip(PhrasebookScreen.filterAll, 'All'),
                chip(PhrasebookScreen.filterFavourites, 'Favourites', LucideIcons.star),
                chip(PhrasebookScreen.filterStaff, 'Staff may ask', LucideIcons.messagesSquare),
                chip(PhrasebookScreen.filterMine, 'My phrases', LucideIcons.pencil),
                if (hasRecent || _filter == PhrasebookScreen.filterRecent)
                  chip(PhrasebookScreen.filterRecent, 'Recent', LucideIcons.history),
                for (final c in pack.categories)
                  chip(PhrasebookScreen.categoryFilter(c.id), c.en, _categoryIcons[c.icon]),
              ],
            ),
          ),
          if (!hasVoice)
            Padding(
              padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 8),
              child: StatusBanner(
                key: const ValueKey('phrasebook-no-voice'),
                message: kNoVoiceMessage,
                icon: LucideIcons.volumeX,
                actionLabel: 'Settings',
                onAction: () => unawaited(ref.read(urlOpenerProvider)(Uri.parse('app-settings:'))),
              ),
            ),
          Expanded(
            child: rows.isEmpty
                ? SingleChildScrollView(child: _empty())
                : ListView.builder(
                    keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 16),
                    itemCount: rows.length,
                    itemBuilder: (context, i) => switch (rows[i]) {
                      _HeaderRow(:final text) => SectionLabel(text),
                      _PhraseRow(:final phrase) => Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: _PhraseTile(
                            phrase: phrase,
                            showRomaji: showRomaji,
                            favourite: marks[phrase.id]?.favorite ?? false,
                            onTap: () => showPhraseDetail(context, phrase, placePicker: widget.placePicker),
                            onFavourite: () => unawaited(
                              ref
                                  .read(phrasebookStoreProvider)
                                  .setFavourite(phrase.id, favourite: !(marks[phrase.id]?.favorite ?? false)),
                            ),
                          ),
                        ),
                      _StaffRow(:final ask) => Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: StaffAskCard(ask: ask, showRomaji: showRomaji),
                        ),
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// One phrase in the list: the meaning as the label, Japanese large, the
/// reading small.
class _PhraseTile extends StatelessWidget {
  const _PhraseTile({
    required this.phrase,
    required this.showRomaji,
    required this.favourite,
    required this.onTap,
    required this.onFavourite,
  });

  final Phrase phrase;
  final bool showRomaji;
  final bool favourite;
  final VoidCallback onTap;
  final VoidCallback onFavourite;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final p = blankSlots(phrase);
    return TabiCard(
      key: ValueKey('phrase-${phrase.id}'),
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(14, 10, 4, 10),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(p.en, style: TabiText.label(t, size: 13, color: t.ink2)),
                const SizedBox(height: 3),
                Text(p.ja, style: TabiText.title(t, size: 20)),
                if (showRomaji && p.romaji.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(p.romaji, style: withMacrons(TabiText.secondary(t))),
                ],
              ],
            ),
          ),
          FavouriteButton(favourite: favourite, onPressed: onFavourite, size: 44),
        ],
      ),
    );
  }
}
