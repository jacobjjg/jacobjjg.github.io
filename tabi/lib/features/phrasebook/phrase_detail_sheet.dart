import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/audio/tts.dart';
import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../safety/safety_links.dart';
import '../safety/safety_widgets.dart';
import 'phrase_dialogs.dart';
import 'phrasebook_data.dart';
import 'phrasebook_logic.dart';

const kNoVoiceMessage = 'No Japanese voice on this iPhone yet, so phrases are shown but not spoken. '
    'To add one: Settings → Accessibility → Spoken Content → Voices → Japanese.';

/// Opens one phrase with its big controls: Speak, Slowly and Show.
Future<void> showPhraseDetail(BuildContext context, Phrase phrase, {PlacePicker? placePicker}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => PhraseDetailSheet(phrase: phrase, placePicker: placePicker),
  );
}

class PhraseDetailSheet extends ConsumerStatefulWidget {
  const PhraseDetailSheet({required this.phrase, this.placePicker, super.key});
  final Phrase phrase;
  final PlacePicker? placePicker;

  @override
  ConsumerState<PhraseDetailSheet> createState() => _PhraseDetailSheetState();
}

class _PhraseDetailSheetState extends ConsumerState<PhraseDetailSheet> {
  String? _place;
  String? _allergenId;

  Phrase get _phrase => widget.phrase;
  bool get _isCustom => _phrase.cat == PhrasebookStore.customCategory;

  Future<void> _pickPlace() async {
    final picker = widget.placePicker ?? ref.read(phrasePlacePickerProvider);
    final value = picker != null
        ? await picker(context)
        : await promptText(
            context,
            title: 'Which place?',
            message: 'Type the name. Japanese is best, but staff can usually read English names too.',
            hint: 'e.g. 渋谷 or Shibuya',
            initial: _place ?? '',
          );
    if (value == null || value.trim().isEmpty || !mounted) return;
    setState(() => _place = value.trim());
  }

  Future<void> _askName() async {
    final name = await promptText(
      context,
      title: 'Your name',
      message: 'Used in phrases like "The name is ...". You can change it in Settings.',
      hint: 'e.g. Alex',
      initial: ref.read(settingsProvider).travellerName,
    );
    if (name == null || !mounted) return;
    unawaited(ref.read(settingsProvider.notifier).update({'travellerName': name}));
  }

  void _speak(Phrase filled, {bool slow = false}) {
    final pack = ref.read(packProvider);
    unawaited(ref.read(ttsProvider).speak(filled.ja, locale: pack.ttsLocale, slow: slow));
    unawaited(ref.read(phrasebookStoreProvider).markUsed(_phrase.id));
  }

  void _show(Phrase filled) {
    openShowCard(context, phraseShowCard(filled, locale: ref.read(packProvider).ttsLocale));
    unawaited(ref.read(phrasebookStoreProvider).markUsed(_phrase.id));
  }

  Future<void> _edit() async {
    final draft = await showPhraseEditor(
      context,
      existing: (ja: _phrase.ja, en: _phrase.en, romaji: _phrase.romaji.isEmpty ? null : _phrase.romaji),
    );
    if (draft == null || !mounted) return;
    await ref
        .read(phrasebookStoreProvider)
        .updateCustom(_phrase.id, ja: draft.ja, en: draft.en, romaji: draft.romaji);
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _delete() async {
    final ok = await confirmDelete(context, title: 'Delete this phrase?', message: _phrase.ja);
    if (!ok || !mounted) return;
    await ref.read(phrasebookStoreProvider).deleteCustom(_phrase.id);
    if (mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final settings = ref.watch(settingsProvider);
    final favourite = ref.watch(phraseMarksProvider).value?[_phrase.id]?.favorite ?? false;
    final hasVoice = ref.watch(phraseVoiceProvider).value ?? true;

    final slots = openSlots(_phrase);
    final myAllergens = allergensFor(pack, settings.allergies);
    final allergen = myAllergens.where((a) => a.id == _allergenId).firstOrNull ?? myAllergens.firstOrNull;
    final name = settings.travellerName.trim();

    final filled = fillPhrase(_phrase, {
      if (_place != null) kSlotPlace: SlotValue.same(_place!),
      if (allergen != null) kSlotAllergen: allergenSlot([allergen]),
      if (name.isNotEmpty) kSlotName: SlotValue.same(name),
    });
    final ready = !hasOpenSlots(filled);
    final shown = blankSlots(filled);

    Widget slotRow({required String label, required String? value, required String action, required VoidCallback onTap}) =>
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: TabiCard(
            padding: const EdgeInsets.fromLTRB(14, 8, 8, 8),
            borderColor: value == null ? t.primary : null,
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: TabiText.label(t, size: 12, color: t.ink2)),
                      const SizedBox(height: 2),
                      Text(value ?? 'Fill in the blank', style: TabiText.title(t, size: 16)),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                TabiButton(
                  label: action,
                  kind: value == null ? TabiButtonKind.primary : TabiButtonKind.secondary,
                  onPressed: onTap,
                ),
              ],
            ),
          ),
        );

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.only(top: 12),
                            child: Text(shown.en, style: TabiText.label(t, size: 15, color: t.ink2)),
                          ),
                        ),
                        if (_isCustom) ...[
                          TabiIconButton(icon: LucideIcons.pencil, label: 'Edit phrase', onPressed: _edit),
                          TabiIconButton(icon: LucideIcons.trash2, label: 'Delete phrase', onPressed: _delete),
                        ],
                        FavouriteButton(
                          favourite: favourite,
                          onPressed: () => unawaited(
                            ref.read(phrasebookStoreProvider).setFavourite(_phrase.id, favourite: !favourite),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(shown.ja, style: TabiText.title(t, size: 28).copyWith(height: 1.35)),
                    if (shown.romaji.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(shown.romaji, style: withMacrons(TabiText.secondary(t, size: 15))),
                    ],
                    if (slots.contains(kSlotPlace))
                      slotRow(
                        label: 'Place',
                        value: _place,
                        action: _place == null ? 'Choose' : 'Change',
                        onTap: _pickPlace,
                      ),
                    if (slots.contains(kSlotName))
                      slotRow(
                        label: 'Your name',
                        value: name.isEmpty ? null : name,
                        action: name.isEmpty ? 'Add' : 'Change',
                        onTap: _askName,
                      ),
                    if (slots.contains(kSlotAllergen)) ...[
                      const SizedBox(height: 12),
                      Text('Allergen', style: TabiText.label(t, size: 12, color: t.ink2)),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          for (final a in myAllergens)
                            TabiChip(
                              label: '${a.ja}  ${a.en}',
                              selected: a.id == allergen?.id,
                              onTap: () => setState(() => _allergenId = a.id),
                            ),
                          TabiChip(
                            label: myAllergens.isEmpty ? 'Choose my allergies' : 'Edit list',
                            icon: LucideIcons.pencil,
                            color: myAllergens.isEmpty ? t.tint : null,
                            onTap: () => openAllergySettings(context),
                          ),
                        ],
                      ),
                    ],
                    if (_phrase.note != null) ...[
                      const SizedBox(height: 12),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Icon(LucideIcons.info, size: 15, color: t.ink2),
                          ),
                          const SizedBox(width: 8),
                          Expanded(child: Text(_phrase.note!, style: withMacrons(TabiText.secondary(t, size: 14)))),
                        ],
                      ),
                    ],
                    if (!hasVoice) ...[
                      const SizedBox(height: 12),
                      const StatusBanner(message: kNoVoiceMessage, icon: LucideIcons.volumeX),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: TabiButton(
                    key: const ValueKey('phrase-speak'),
                    label: 'Speak',
                    icon: LucideIcons.volume2,
                    kind: TabiButtonKind.primary,
                    height: TabiDims.bigTarget,
                    expand: true,
                    onPressed: ready && hasVoice ? () => _speak(filled) : null,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TabiButton(
                    key: const ValueKey('phrase-slow'),
                    label: 'Slowly',
                    icon: LucideIcons.turtle,
                    height: TabiDims.bigTarget,
                    expand: true,
                    onPressed: ready && hasVoice ? () => _speak(filled, slow: true) : null,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            ShowButton(
              key: const ValueKey('phrase-show'),
              label: 'Show',
              onPressed: ready ? () => _show(filled) : null,
            ),
          ],
        ),
      ),
    );
  }
}

/// Star toggle. Lucide icons are outlines, so "on" is the vermilion star on
/// a tinted disc.
class FavouriteButton extends StatelessWidget {
  const FavouriteButton({required this.favourite, required this.onPressed, this.size = TabiDims.minTarget, super.key});
  final bool favourite;
  final VoidCallback onPressed;
  final double size;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      toggled: favourite,
      child: TabiIconButton(
        icon: LucideIcons.star,
        label: favourite ? 'Remove from favourites' : 'Add to favourites',
        size: size,
        color: favourite ? t.primary : t.ink2,
        background: favourite ? t.tint : null,
        onPressed: onPressed,
      ),
    );
  }
}
