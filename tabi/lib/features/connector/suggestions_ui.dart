import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/audio/tts.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/geo/geo.dart';
import '../map/map_controller.dart';
import 'connector_service.dart';
import 'insights.dart';

/// One suggested place with Add and Dismiss.
class SuggestionTile extends ConsumerWidget {
  const SuggestionTile({required this.suggestion, this.showQuote = false, super.key});
  final PlaceSuggestion suggestion;
  final bool showQuote;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = suggestion;
    final service = ref.read(connectorProvider);

    Future<void> add() async {
      unawaited(HapticFeedback.lightImpact());
      final placeId = await service.accept(s);
      if (context.mounted) {
        showTabiSnack(
          context,
          'Saved ${s.en.name} to Recommended by locals.',
          actionLabel: 'Undo',
          onAction: () => service.undoAccept(s, placeId),
        );
      }
    }

    Future<void> view() async {
      context.go('/map');
      await ref.read(mapProvider.notifier).select(s.en.placeId);
    }

    return TabiCard(
      color: s.accepted ? t.surface : t.tint,
      borderColor: s.accepted ? t.line : t.primary.withValues(alpha: 0.45),
      padding: const EdgeInsets.fromLTRB(12, 8, 6, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(s.accepted ? LucideIcons.bookmarkCheck : LucideIcons.mapPin, size: 18, color: t.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.en.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TabiText.label(t, size: 15),
                    ),
                    Text(
                      [
                        if (s.ja != null) s.ja!.name,
                        s.accepted ? 'saved' : (s.maybe ? 'maybe this place' : 'recommended'),
                      ].join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TabiText.secondary(t, size: 12),
                    ),
                  ],
                ),
              ),
              if (s.accepted)
                TabiButton(label: 'View', onPressed: view, height: 40)
              else ...[
                TabiButton(label: 'Add', kind: TabiButtonKind.primary, onPressed: add, height: 40),
                TabiIconButton(
                  icon: LucideIcons.x,
                  label: 'Dismiss ${s.en.name}',
                  onPressed: () => service.dismiss(s),
                  size: 40,
                  color: t.ink2,
                ),
              ],
            ],
          ),
          if (showQuote && (s.quoteEn ?? '').isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4, right: 6),
              child: Text('"${s.quoteEn}"', style: TabiText.secondary(t, size: 13)),
            ),
        ],
      ),
    );
  }
}

/// Chips and the directions card under a Talk bubble.
class BubbleSuggestions extends ConsumerWidget {
  const BubbleSuggestions({required this.bubbleId, super.key});
  final String bubbleId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final places =
        (ref.watch(recentSuggestionsProvider).value ?? const []).where((s) => s.bubbleId == bubbleId).toList();
    final directions =
        (ref.watch(capturedDirectionsProvider).value ?? const []).where((d) => d.bubbleId == bubbleId).toList();
    if (places.isEmpty && directions.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final s in places)
            Padding(padding: const EdgeInsets.only(bottom: 6), child: SuggestionTile(suggestion: s)),
          for (final d in directions)
            Padding(padding: const EdgeInsets.only(bottom: 6), child: DirectionsCard(directions: d)),
        ],
      ),
    );
  }
}

IconData turnIcon(Turn t) => switch (t) {
      Turn.straight => LucideIcons.arrowUp,
      Turn.left => LucideIcons.cornerUpLeft,
      Turn.right => LucideIcons.cornerUpRight,
      Turn.uTurn => LucideIcons.undo2,
      Turn.cross => LucideIcons.arrowUpFromLine,
      Turn.up => LucideIcons.arrowUpRight,
      Turn.down => LucideIcons.arrowDownRight,
      Turn.other => LucideIcons.flag,
    };

/// Spoken directions as numbered steps.
class DirectionsCard extends StatelessWidget {
  const DirectionsCard({required this.directions, super.key});
  final CapturedDirections directions;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final d = directions;
    return TabiCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(LucideIcons.route, size: 16, color: t.accent),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  d.destEn == null ? 'Directions from a local' : 'Directions to ${d.destEn}',
                  style: TabiText.label(t, size: 14),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          for (final s in d.steps)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(
                children: [
                  Container(
                    width: 22,
                    height: 22,
                    decoration: BoxDecoration(color: t.accent, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: Text(
                      '${s.n}',
                      style: TabiText.label(t, size: 12, color: t.isDark ? const Color(0xFF0B1620) : Colors.white),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(child: Text(s.en, style: TabiText.body(t, size: 15))),
                  Icon(turnIcon(s.turn), size: 18, color: t.accent),
                ],
              ),
            ),
          const SizedBox(height: 8),
          Row(
            children: [
              TabiButton(
                label: 'Follow',
                icon: LucideIcons.footprints,
                kind: TabiButtonKind.primary,
                height: 44,
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => DirectionsFollowScreen(directions: d)),
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: TabiButton(
                  label: 'Check in Japanese',
                  height: 44,
                  onPressed: () => openShowCard(
                    context,
                    ShowCardData(
                      headline: 'こういうことですか？',
                      lines: [for (final s in d.steps) '${s.n}. ${s.ja ?? s.en}'],
                      caption: 'Is this what you mean? (Lets them confirm you understood.)',
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// One big step at a time, for walking with the phone in one hand.
class DirectionsFollowScreen extends ConsumerStatefulWidget {
  const DirectionsFollowScreen({required this.directions, super.key});
  final CapturedDirections directions;

  @override
  ConsumerState<DirectionsFollowScreen> createState() => _DirectionsFollowScreenState();
}

class _DirectionsFollowScreenState extends ConsumerState<DirectionsFollowScreen> {
  late int _i = widget.directions.followIndex.clamp(0, widget.directions.steps.length - 1);

  void _go(int i) {
    final n = widget.directions.steps.length;
    setState(() => _i = i.clamp(0, n - 1));
    HapticFeedback.selectionClick();
    ref.read(connectorProvider).setFollowIndex(widget.directions.id, _i);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final steps = widget.directions.steps;
    final s = steps[_i];
    final last = _i == steps.length - 1;
    return Scaffold(
      appBar: AppBar(title: Text(widget.directions.destEn == null ? 'Directions' : 'To ${widget.directions.destEn}')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(TabiDims.gutter),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Step ${_i + 1} of ${steps.length}', style: TabiText.label(t, color: t.ink2)),
              const SizedBox(height: 6),
              LinearProgressIndicator(value: (_i + 1) / steps.length, minHeight: 6, backgroundColor: t.line),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(turnIcon(s.turn), size: 96, color: t.accent),
                    const SizedBox(height: 16),
                    Text(s.en, textAlign: TextAlign.center, style: TabiText.display(t, size: 30)),
                    if (s.distM != null) ...[
                      const SizedBox(height: 6),
                      Text(formatDistance(s.distM!), style: TabiText.numerals(t, size: 24, color: t.ink2)),
                    ],
                    if (s.ja != null) ...[
                      const SizedBox(height: 14),
                      Text(s.ja!, textAlign: TextAlign.center, style: TabiText.secondary(t, size: 16)),
                    ],
                  ],
                ),
              ),
              Text(
                'These steps come from what someone told you. Check the map if they seem off.',
                textAlign: TextAlign.center,
                style: TabiText.secondary(t, size: 12),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  TabiIconButton(
                    icon: LucideIcons.volume2,
                    label: 'Read this step aloud',
                    filled: true,
                    size: TabiDims.bigTarget,
                    onPressed: () => ref.read(ttsProvider).speak(s.en, locale: 'en-US'),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TabiButton(
                      label: 'Back',
                      height: TabiDims.bigTarget,
                      expand: true,
                      onPressed: _i == 0 ? null : () => _go(_i - 1),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 2,
                    child: TabiButton(
                      label: last ? 'Arrived' : 'Next step',
                      kind: TabiButtonKind.primary,
                      height: TabiDims.bigTarget,
                      expand: true,
                      onPressed: last ? () => Navigator.of(context).pop() : () => _go(_i + 1),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Map banner: "2 new places from conversations".
class SuggestionsBanner extends ConsumerWidget {
  const SuggestionsBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pending = ref.watch(pendingSuggestionsProvider);
    if (pending.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Align(
        alignment: Alignment.centerLeft,
        child: Material(
          color: t.surface,
          shape: StadiumBorder(side: BorderSide(color: t.primary)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => showSuggestionsSheet(context),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(LucideIcons.mapPin, size: 15, color: t.primary),
                  const SizedBox(width: 6),
                  Text(
                    '${pending.length} new ${pending.length == 1 ? 'place' : 'places'} from conversations',
                    style: TabiText.label(t, size: 13),
                  ),
                  const SizedBox(width: 4),
                  Icon(LucideIcons.chevronRight, size: 15, color: t.ink2),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Future<void> showSuggestionsSheet(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const SafeArea(child: _SuggestionsList()),
    );

class _SuggestionsList extends ConsumerWidget {
  const _SuggestionsList();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final all = ref.watch(recentSuggestionsProvider).value ?? const [];
    return ListView(
      shrinkWrap: true,
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 16),
      children: [
        Text('From your conversations', style: TabiText.display(t, size: 22)),
        const SizedBox(height: 4),
        Text('Places people recommended or that you asked about.', style: TabiText.secondary(t, size: 14)),
        const SizedBox(height: 10),
        if (all.isEmpty) Text('Nothing new.', style: TabiText.body(t)),
        for (final s in all)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: SuggestionTile(suggestion: s, showQuote: true),
          ),
      ],
    );
  }
}

/// Today card: the newest pending suggestions.
class SuggestionsCard extends ConsumerWidget {
  const SuggestionsCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pending = ref.watch(pendingSuggestionsProvider);
    if (pending.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(
          '${pending.length} ${pending.length == 1 ? 'place' : 'places'} from your conversations',
          trailing: pending.length > 2
              ? TextButton(onPressed: () => showSuggestionsSheet(context), child: const Text('See all'))
              : null,
        ),
        for (final s in pending.take(2))
          Padding(padding: const EdgeInsets.only(bottom: 6), child: SuggestionTile(suggestion: s, showQuote: true)),
      ],
    );
  }
}
