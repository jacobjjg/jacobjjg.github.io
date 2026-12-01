import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../safety/safety_links.dart';
import '../safety/safety_widgets.dart';
import 'phrase_dialogs.dart';
import 'phrasebook_logic.dart';

/// Fills what is already known (the traveller's allergies and name) into a
/// staff-ask reply. Blanks that are not known stay open.
Phrase prefillReply(Phrase reply, DestinationPack pack, AppSettings settings) {
  final allergens = allergensFor(pack, settings.allergies);
  final name = settings.travellerName.trim();
  return fillPhrase(reply, {
    if (allergens.isNotEmpty) kSlotAllergen: allergenSlot(allergens),
    if (name.isNotEmpty) kSlotName: SlotValue.same(name),
  });
}

/// A question staff often ask, large in Japanese with its meaning, and the
/// replies the traveller can show. Reusable from Lens and Yen.
class StaffAskCard extends ConsumerWidget {
  const StaffAskCard({required this.ask, this.showRomaji = true, super.key});
  final StaffAsk ask;
  final bool showRomaji;

  Future<void> _reply(BuildContext context, WidgetRef ref, Phrase reply) async {
    final pack = ref.read(packProvider);
    var filled = prefillReply(reply, pack, ref.read(settingsProvider));
    final open = openSlots(filled);
    if (open.contains(kSlotAllergen)) {
      showTabiSnack(context, 'Choose your allergies first.');
      openAllergySettings(context);
      return;
    }
    if (open.contains(kSlotName)) {
      final name = await promptText(
        context,
        title: 'Your name',
        message: 'Used in phrases like "The name is ...". You can change it in Settings.',
        hint: 'e.g. Alex',
      );
      if (name == null || !context.mounted) return;
      unawaited(ref.read(settingsProvider.notifier).update({'travellerName': name}));
      filled = fillPhrase(filled, {kSlotName: SlotValue.same(name)});
    }
    if (hasOpenSlots(filled) || !context.mounted) return;
    openShowCard(context, staffReplyCard(ask, filled, locale: pack.ttsLocale));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final settings = ref.watch(settingsProvider);
    return TabiCard(
      key: ValueKey('staff-${ask.id}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(LucideIcons.messagesSquare, size: 14, color: t.ink2),
              const SizedBox(width: 6),
              Expanded(child: Text('They ask: ${ask.en}', style: TabiText.label(t, size: 13, color: t.ink2))),
            ],
          ),
          const SizedBox(height: 6),
          Text(ask.ja, style: TabiText.title(t, size: 22)),
          if (showRomaji) ...[
            const SizedBox(height: 2),
            Text(ask.romaji, style: withMacrons(TabiText.secondary(t))),
          ],
          const SizedBox(height: 12),
          Text('Your reply', style: TabiText.label(t, size: 12, color: t.ink2)),
          for (final (i, reply) in ask.replies.indexed)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: _ReplyButton(
                key: ValueKey('reply-${ask.id}-$i'),
                reply: blankSlots(prefillReply(reply, pack, settings)),
                onTap: () => _reply(context, ref, reply),
              ),
            ),
        ],
      ),
    );
  }
}

class _ReplyButton extends StatelessWidget {
  const _ReplyButton({required this.reply, required this.onTap, super.key});
  final Phrase reply;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      hint: 'Opens a card to show',
      child: Material(
        color: t.showCard,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(TabiDims.keyRadius)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 52),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(reply.ja, style: TabiText.label(t, size: 17, color: t.showCardInk)),
                        const SizedBox(height: 2),
                        Text(
                          reply.en,
                          style: TabiText.secondary(t, size: 13).copyWith(color: t.showCardInk),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  Icon(LucideIcons.maximize2, size: 18, color: t.showCardInk),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
