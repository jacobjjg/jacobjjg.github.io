import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart' show PlaceKind;
import '../../core/design/widgets.dart';
import '../../core/geo/native_config.dart';
import '../../core/geo/places.dart';
import '../../core/util/failure.dart';
import '../connector/suggestions_ui.dart';
import '../safety/sos_sheet.dart';
import 'map_controller.dart';
import 'map_view.dart';
import 'place_sheet.dart';
import 'places_repo.dart';

/// Whether the native Google map can be shown. Overridden in tests.
final googleMapReadyProvider = Provider<bool>(
  (ref) => NativeConfig.mapsReady && !ref.watch(demoModeProvider),
);

class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});

  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => ref.read(mapProvider.notifier).locate(),
    );
  }

  Future<void> _search() async {
    final hit = await Navigator.of(context)
        .push<({String placeId, String token})>(
          MaterialPageRoute(
            builder: (_) => const PlaceSearchPage(),
            fullscreenDialog: true,
          ),
        );
    if (hit != null)
      await ref
          .read(mapProvider.notifier)
          .select(hit.placeId, sessionToken: hit.token);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final state = ref.watch(mapProvider);
    final ctl = ref.read(mapProvider.notifier);
    final saved = ref.watch(savedPlacesProvider).value ?? const <SavedPlace>[];
    final useGoogle = ref.watch(googleMapReadyProvider);
    final hasPlaces = ref.watch(placesClientProvider) != null;
    final sel = state.selected;

    final pins = <MapPin>[
      for (final p in saved)
        if (p.location != null && p.row.googlePlaceId != sel?.placeId)
          MapPin(
            id: 's:${p.id}',
            point: p.location!,
            kind: p.row.kind,
            label: p.title,
            saved: true,
          ),
      for (final n in state.nearby)
        if (n.placeId != sel?.placeId &&
            !saved.any((s) => s.row.googlePlaceId == n.placeId))
          MapPin(
            id: 'g:${n.placeId}',
            point: n.location,
            kind: kindFromGoogleType(n.type),
            label: n.name,
          ),
      if (sel != null)
        MapPin(
          id: 'g:${sel.placeId}',
          point: sel.location,
          kind: sel.saved?.row.kind ?? kindFromGoogleType(sel.en.type),
          label: sel.title,
          saved: sel.saved != null,
          selected: true,
        ),
    ];

    void onPin(String id) {
      if (id.startsWith('s:')) {
        final p = saved.firstWhere((s) => s.id == id.substring(2));
        unawaited(ctl.selectSaved(p));
      } else {
        unawaited(ctl.select(id.substring(2)));
      }
    }

    final failure = state.failure;
    final sheetMax = MediaQuery.sizeOf(context).height * 0.52;

    return ColoredBox(
      color: t.bg,
      child: Column(
        children: [
          Expanded(
            child: Stack(
              children: [
                Positioned.fill(
                  child: TabiMapView(
                    center: state.center,
                    pins: pins,
                    useGoogle: useGoogle,
                    here: state.here,
                    route: state.route?.points ?? const [],
                    onPinTap: onPin,
                    onEmptyTap: sel == null ? null : ctl.clearSelection,
                  ),
                ),
                SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(
                      TabiDims.gutter,
                      8,
                      TabiDims.gutter,
                      0,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Semantics(
                                button: true,
                                label: 'Search places',
                                child: Material(
                                  color: t.surface,
                                  shape: StadiumBorder(
                                    side: BorderSide(color: t.line),
                                  ),
                                  clipBehavior: Clip.antiAlias,
                                  child: InkWell(
                                    onTap: _search,
                                    child: SizedBox(
                                      height: 48,
                                      child: ExcludeSemantics(
                                        child: Row(
                                          children: [
                                            const SizedBox(width: 14),
                                            Icon(
                                              LucideIcons.search,
                                              size: 18,
                                              color: t.ink2,
                                            ),
                                            const SizedBox(width: 8),
                                            Text(
                                              'Search places',
                                              style: TabiText.body(
                                                t,
                                                size: 15,
                                              ).copyWith(color: t.ink2),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            SosPill(onTap: () => showSosSheet(context)),
                          ],
                        ),
                        const SizedBox(height: 8),
                        SizedBox(
                          height: 38,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: [
                              for (final chip in NearbyChip.all)
                                Padding(
                                  padding: const EdgeInsets.only(right: 6),
                                  child: TabiChip(
                                    label: chip.label,
                                    selected: state.chip == chip.label,
                                    onTap: () => ctl.toggleChip(chip),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 8),
                        const SuggestionsBanner(),
                        if (!hasPlaces)
                          StatusBanner(
                            icon: LucideIcons.keyRound,
                            message: 'Add a Google Maps key to search and see the real map.',
                            actionLabel: 'Settings',
                            onAction: () => context.push('/settings'),
                          )
                        else if (failure != null)
                          StatusBanner(
                            tone: BannerTone.warn,
                            icon: LucideIcons.circleAlert,
                            message:
                                failure is UpstreamFailure &&
                                    failure.status == 404
                                ? 'No walking route found. Try Trains in Google Maps.'
                                : failureCopy(failure),
                          ),
                      ],
                    ),
                  ),
                ),
                Positioned(
                  right: TabiDims.gutter,
                  bottom: 12,
                  child: TabiIconButton(
                    icon: LucideIcons.locateFixed,
                    label: 'Show where I am',
                    filled: true,
                    background: t.surface,
                    onPressed: () {
                      ctl.clearSelection();
                      ctl.locate();
                    },
                  ),
                ),
                if (state.busy)
                  const Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: LinearProgressIndicator(minHeight: 3),
                  ),
              ],
            ),
          ),
          // Bottom panel: the open place, or the saved list.
          Material(
            color: t.surface,
            shape: Border(top: BorderSide(color: t.line)),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: sheetMax),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 36,
                    height: 4,
                    margin: const EdgeInsets.only(top: 8, bottom: 6),
                    decoration: BoxDecoration(
                      color: t.line,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  Flexible(
                    child: sel != null
                        ? PlaceSheet(place: sel)
                        : _SavedList(saved: saved),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SavedList extends ConsumerWidget {
  const _SavedList({required this.saved});
  final List<SavedPlace> saved;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    if (saved.isEmpty) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(
          TabiDims.gutter,
          4,
          TabiDims.gutter,
          18,
        ),
        child: Row(
          children: [
            Icon(LucideIcons.bookmark, color: t.ink2),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                'Places you save, and places locals recommend in a conversation, appear here.',
                style: TabiText.secondary(t, size: 14),
              ),
            ),
          ],
        ),
      );
    }
    return ListView.separated(
      shrinkWrap: true,
      padding: const EdgeInsets.fromLTRB(
        TabiDims.gutter,
        0,
        TabiDims.gutter,
        12,
      ),
      itemCount: saved.length + 1,
      separatorBuilder: (_, _) => Divider(color: t.line),
      itemBuilder: (context, i) {
        if (i == 0) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Text(
              'Saved places',
              style: TabiText.label(t, size: 13, color: t.ink2),
            ),
          );
        }
        final p = saved[i - 1];
        return InkWell(
          onTap: () => ref.read(mapProvider.notifier).selectSaved(p),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              children: [
                Icon(
                  iconForKind(p.row.kind),
                  size: 20,
                  color: t.roundel(TabiSection.map),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        p.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TabiText.title(t, size: 16),
                      ),
                      Text(
                        [
                          if (p.nameJa != null) p.nameJa!,
                          if (p.row.sourceQuoteJa != null ||
                              p.row.sourceQuoteEn != null)
                            'recommended by a local',
                        ].join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TabiText.secondary(t),
                      ),
                    ],
                  ),
                ),
                if (p.row.isLodging)
                  Icon(LucideIcons.bed, size: 18, color: t.accent),
                Icon(LucideIcons.chevronRight, size: 18, color: t.ink2),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Search-as-you-type. One session token per search keeps Google's billing to
/// a single session.
class PlaceSearchPage extends ConsumerStatefulWidget {
  const PlaceSearchPage({super.key});

  @override
  ConsumerState<PlaceSearchPage> createState() => _PlaceSearchPageState();
}

class _PlaceSearchPageState extends ConsumerState<PlaceSearchPage> {
  final _token = const Uuid().v4();
  final _text = TextEditingController();
  Timer? _debounce;
  List<PlaceHit> _hits = const [];
  AppFailure? _failure;
  bool _busy = false;
  int _seq = 0;

  @override
  void dispose() {
    _debounce?.cancel();
    _text.dispose();
    super.dispose();
  }

  void _changed(String value) {
    _debounce?.cancel();
    _debounce = Timer(
      const Duration(milliseconds: 250),
      () => _run(value.trim()),
    );
  }

  Future<void> _run(String q) async {
    final client = ref.read(placesClientProvider);
    if (q.length < 2 || client == null) {
      setState(() => _hits = const []);
      return;
    }
    final seq = ++_seq;
    setState(() => _busy = true);
    try {
      final hits = await client.autocomplete(
        q,
        bias: ref.read(mapProvider).center,
        sessionToken: _token,
      );
      if (!mounted || seq != _seq) return;
      setState(() {
        _hits = hits;
        _failure = null;
        _busy = false;
      });
    } on AppFailure catch (f) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _failure = f;
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final hasClient = ref.watch(placesClientProvider) != null;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: TextField(
          controller: _text,
          autofocus: true,
          textInputAction: TextInputAction.search,
          onChanged: _changed,
          onSubmitted: _run,
          style: TabiText.body(t),
          decoration: const InputDecoration(
            hintText: 'Station, restaurant, temple…',
            border: InputBorder.none,
            filled: false,
          ),
        ),
        bottom: _busy
            ? const PreferredSize(
                preferredSize: Size.fromHeight(3),
                child: LinearProgressIndicator(minHeight: 3),
              )
            : null,
      ),
      body: !hasClient
          ? const EmptyState(
              icon: LucideIcons.keyRound,
              title: 'Search needs a Google Maps key',
              message:
                  'Add it in Settings, or turn on sample data to try the app.',
            )
          : _failure != null
          ? EmptyState(
              icon: LucideIcons.circleAlert,
              title: failureCopy(_failure!),
            )
          : ListView.separated(
              itemCount: _hits.length + 1,
              separatorBuilder: (_, _) => Divider(color: t.line, indent: 52),
              itemBuilder: (context, i) {
                if (i == _hits.length) {
                  return Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      'Search results: Google Maps',
                      style: TabiText.secondary(t, size: 11),
                    ),
                  );
                }
                final h = _hits[i];
                return ListTile(
                  leading: Icon(iconForKind(PlaceKind.other), color: t.ink2),
                  title: Text(h.title, style: TabiText.title(t, size: 16)),
                  subtitle: h.subtitle == null
                      ? null
                      : Text(h.subtitle!, style: TabiText.secondary(t)),
                  onTap: () =>
                      Navigator.of(context)
                          .pop((placeId: h.placeId, token: _token)),
                );
              },
            ),
    );
  }
}
