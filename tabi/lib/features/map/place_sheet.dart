import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/data/db.dart' show PlaceStatus;
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/geo/geo.dart';
import '../../core/util/failure.dart';
import 'map_controller.dart';
import 'map_view.dart';
import 'places_repo.dart';

/// Opens links in other apps. Overridden in tests.
final urlOpenerProvider = Provider<Future<void> Function(Uri)>(
  (ref) => (uri) async {
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok) throw const UnknownFailure('launch');
  },
);

ShowCardData driverCard(SelectedPlace p) => ShowCardData(
      headline: p.nameJa ?? p.title,
      lines: [if (p.addressJa != null) p.addressJa!, 'ここまでお願いします。'],
      caption: 'Please take me here. (${p.title})',
      phone: p.phone,
      attribution: p.saved?.hasOfflineCard ?? false ? null : 'Google Maps',
    );

/// The place card: names in both languages, walking route, trains hand-off,
/// save, ask a local, and the card to show a driver.
class PlaceSheet extends ConsumerWidget {
  const PlaceSheet({required this.place, super.key});
  final SelectedPlace place;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final state = ref.watch(mapProvider);
    final ctl = ref.read(mapProvider.notifier);
    final repo = ref.read(placesRepoProvider);
    final pack = ref.watch(packProvider);
    final saved = place.saved;
    final route = state.route;
    final here = state.here;
    final kind = saved?.row.kind ?? kindFromGoogleType(place.en.type);
    final distance = here?.distanceTo(place.location);

    Future<void> open(Uri uri, {Uri? fallback}) async {
      try {
        await ref.read(urlOpenerProvider)(uri);
      } on Object {
        if (fallback != null) {
          try {
            await ref.read(urlOpenerProvider)(fallback);
            return;
          } on Object {
            // fall through to the message
          }
        }
        if (context.mounted) showTabiSnack(context, 'Could not open the maps app.');
      }
    }

    Widget action(IconData icon, String label, VoidCallback onTap, {bool primary = false, bool active = false}) =>
        Expanded(
          child: Semantics(
            button: true,
            label: label,
            child: Material(
              color: primary ? t.primary : (active ? t.tint : t.surface),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: primary ? t.primary : (active ? t.primary : t.line)),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: onTap,
                child: SizedBox(
                  height: 64,
                  child: ExcludeSemantics(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(icon, size: 20, color: primary ? t.onPrimary : (active ? t.primary : t.ink)),
                        const SizedBox(height: 4),
                        Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TabiText.label(t, size: 12, color: primary ? t.onPrimary : t.ink),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );

    return ListView(
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 20),
      shrinkWrap: true,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(place.title, style: TabiText.display(t, size: 22)),
                  if (place.nameJa != null) Text(place.nameJa!, style: TabiText.body(t, size: 15)),
                ],
              ),
            ),
            if (saved != null) const Padding(padding: EdgeInsets.only(left: 8, top: 2), child: Stamp()),
            TabiIconButton(icon: LucideIcons.x, label: 'Close place', onPressed: ctl.clearSelection, size: 40),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            TabiBadge(labelForKind(kind), icon: iconForKind(kind)),
            if (distance != null) TabiBadge(formatDistance(distance), icon: LucideIcons.footprints),
            if (route != null) TabiBadge('Walk ${formatDuration(route.seconds)}', color: t.good),
            if (saved?.row.isLodging ?? false) TabiBadge('Staying here', color: t.accent, icon: LucideIcons.bed),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            action(LucideIcons.footprints, 'Walk route', ctl.walkToSelected, primary: true),
            const SizedBox(width: 8),
            action(
              LucideIcons.trainFront,
              'Trains',
              () => open(
                MapLinks.directions(
                  destination: place.nameJa ?? place.title,
                  destinationPlaceId: place.en.placeId.startsWith('demo-') ? null : place.en.placeId,
                ),
                fallback: MapLinks.appleDirections(place.location),
              ),
            ),
            const SizedBox(width: 8),
            action(
              saved == null ? LucideIcons.bookmark : LucideIcons.bookmarkCheck,
              saved == null ? 'Save' : 'Saved',
              () async {
                unawaited(HapticFeedback.lightImpact());
                if (saved == null) {
                  await ctl.saveSelected();
                  if (context.mounted) showTabiSnack(context, 'Saved to Want to go.');
                } else {
                  await ctl.unsaveSelected();
                  if (context.mounted) {
                    showTabiSnack(
                      context,
                      'Removed from saved places.',
                      actionLabel: 'Undo',
                      onAction: () async {
                        await repo.restore(saved.id);
                        await ctl.refreshSelected();
                      },
                    );
                  }
                }
              },
              active: saved != null,
            ),
            const SizedBox(width: 8),
            action(LucideIcons.messageCircleQuestionMark, 'Ask a local', () => showAskLocal(context, place)),
          ],
        ),
        const SizedBox(height: 6),
        Text('Trains and voice directions open in Google Maps.', style: TabiText.secondary(t, size: 12)),
        if (route != null) ...[
          const SizedBox(height: 10),
          StatusBanner(icon: LucideIcons.triangleAlert, tone: BannerTone.warn, message: pack.walkingWarning),
          const SizedBox(height: 8),
          TabiCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Walk ${formatDuration(route.seconds)} · ${formatDistance(route.metres)}',
                  style: TabiText.title(t),
                ),
                const SizedBox(height: 6),
                for (var i = 0; i < route.steps.length; i++)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 3),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        SizedBox(width: 22, child: Text('${i + 1}', style: TabiText.label(t, color: t.accent))),
                        Expanded(child: Text(route.steps[i].instruction, style: TabiText.body(t, size: 15))),
                        if (route.steps[i].distanceM > 0)
                          Text(formatDistance(route.steps[i].distanceM), style: TabiText.secondary(t)),
                      ],
                    ),
                  ),
                const SizedBox(height: 8),
                TabiButton(
                  label: 'Navigate in Google Maps',
                  icon: LucideIcons.navigation,
                  expand: true,
                  onPressed: () => open(
                    MapLinks.directions(
                      destination: '${place.location.lat},${place.location.lng}',
                      mode: 'walking',
                      navigate: true,
                    ),
                    fallback: MapLinks.appleDirections(place.location, transit: false),
                  ),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        // The card a driver or passer-by reads.
        Semantics(
          button: true,
          label: 'Show to driver. Opens the address in Japanese, full screen.',
          child: Material(
            color: t.showCard,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(TabiDims.cardRadius),
              side: BorderSide(color: t.showCardInk, width: 2),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => openShowCard(context, driverCard(place)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: ExcludeSemantics(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(LucideIcons.carTaxiFront, size: 16, color: t.showCardInk),
                          const SizedBox(width: 6),
                          Text('SHOW TO DRIVER', style: TabiText.label(t, size: 12, color: t.showCardInk)),
                          const Spacer(),
                          Icon(LucideIcons.maximize2, size: 16, color: t.showCardInk),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        place.nameJa ?? place.title,
                        style: TabiText.title(t, size: 22).copyWith(color: t.showCardInk),
                      ),
                      if (place.addressJa != null)
                        Text(place.addressJa!, style: TabiText.body(t, size: 14).copyWith(color: t.showCardInk)),
                      Text('ここまでお願いします。', style: TabiText.label(t, size: 15, color: t.showCardInk)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        if (saved != null) ...[
          const SectionLabel('Your notes'),
          if (saved.row.sourceQuoteJa != null || saved.row.sourceQuoteEn != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: TabiCard(
                color: t.tint,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Recommended by a local', style: TabiText.label(t, size: 12, color: t.ink2)),
                    if (saved.row.sourceQuoteEn != null)
                      Text('"${saved.row.sourceQuoteEn}"', style: TabiText.body(t, size: 15)),
                    if (saved.row.sourceQuoteJa != null)
                      Text(saved.row.sourceQuoteJa!, style: TabiText.secondary(t, size: 13)),
                  ],
                ),
              ),
            ),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final s in PlaceStatus.values)
                TabiChip(
                  label: switch (s) {
                    PlaceStatus.want => 'Want to go',
                    PlaceStatus.planned => 'Planned',
                    PlaceStatus.visited => 'Visited',
                    PlaceStatus.skipped => 'Skipped',
                  },
                  selected: saved.row.status == s,
                  onTap: () async {
                    await repo.setStatus(saved.id, s);
                    await ctl.refreshSelected();
                  },
                ),
            ],
          ),
          const SizedBox(height: 8),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text("I'm staying here", style: TabiText.body(t, size: 15)),
            subtitle: Text('Used by Take me home. Keeps the card on this phone.', style: TabiText.secondary(t)),
            value: saved.row.isLodging,
            onChanged: (v) async {
              await repo.setLodging(saved.id, on: v);
              await ctl.refreshSelected();
            },
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('Keep the driver card offline', style: TabiText.body(t, size: 15)),
            subtitle: Text(
              saved.hasOfflineCard
                  ? 'Saved on this phone. Works with no signal.'
                  : 'Otherwise the Japanese name and address refresh from Google and expire after 29 days.',
              style: TabiText.secondary(t),
            ),
            value: saved.hasOfflineCard,
            onChanged: saved.hasOfflineCard
                ? null
                : (v) async {
                    await repo.keepOffline(saved.id, nameJa: place.nameJa, addressJa: place.addressJa, phone: place.phone);
                    await ctl.refreshSelected();
                  },
          ),
        ],
        const SizedBox(height: 6),
        Text('Place details: Google Maps', style: TabiText.secondary(t, size: 11)),
      ],
    );
  }
}

/// Ready-made Japanese requests for directions, then the interpreter.
/// The sentences are fixed templates, never generated.
Future<void> showAskLocal(BuildContext context, SelectedPlace place) {
  final name = place.nameJa ?? place.title;
  final phrases = <(String ja, String en)>[
    ('すみません、$nameへの行き方を教えていただけますか。', 'Excuse me, could you tell me how to get to ${place.title}?'),
    ('$nameはここから歩いて行けますか。', 'Can I walk to ${place.title} from here?'),
    ('$nameの一番近い駅はどこですか。', 'Which station is closest to ${place.title}?'),
    ('この場所へ行きたいです。', 'I want to go to this place.'),
  ];
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (sheetContext) {
      final t = sheetContext.tokens;
      return SafeArea(
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 16),
          children: [
            Text('Ask a local', style: TabiText.display(t, size: 22)),
            const SizedBox(height: 4),
            Text(
              'Show or play one of these, then let the interpreter translate the answer. Directions you hear are saved as steps.',
              style: TabiText.secondary(t, size: 14),
            ),
            const SizedBox(height: 10),
            for (final p in phrases)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: TabiCard(
                  onTap: () => openShowCard(sheetContext, ShowCardData(headline: p.$1, caption: p.$2)),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(p.$1, style: TabiText.title(t, size: 16)),
                            Text(p.$2, style: TabiText.secondary(t)),
                          ],
                        ),
                      ),
                      Icon(LucideIcons.maximize2, size: 18, color: t.ink2),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 4),
            TabiButton(
              label: 'Start interpreter',
              icon: LucideIcons.languages,
              kind: TabiButtonKind.primary,
              height: TabiDims.bigTarget,
              expand: true,
              onPressed: () {
                Navigator.of(sheetContext).pop();
                context.go(
                  Uri(
                    path: '/talk',
                    queryParameters: {'context': 'directions', 'dest': place.placeId, 'destName': place.title},
                  ).toString(),
                );
              },
            ),
          ],
        ),
      );
    },
  );
}
