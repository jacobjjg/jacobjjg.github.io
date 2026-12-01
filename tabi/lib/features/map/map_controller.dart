import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/destination/pack.dart';
import '../../core/geo/geo.dart';
import '../../core/geo/location.dart';
import '../../core/geo/places.dart';
import '../../core/geo/routes.dart';
import '../../core/util/failure.dart';
import 'places_repo.dart';

/// The place currently open in the sheet.
class SelectedPlace {
  const SelectedPlace({required this.en, this.ja, this.saved});
  final PlaceInfo en;
  final PlaceInfo? ja;
  final SavedPlace? saved;

  String get placeId => en.placeId;
  String get title => saved?.title ?? en.name;
  String? get nameJa => saved?.nameJa ?? ja?.name;
  String? get addressJa => saved?.addressJa ?? ja?.address;
  String? get phone => saved?.phone ?? ja?.phone ?? en.phone;
  GeoPoint get location => en.location;

  SelectedPlace withSaved(SavedPlace? s) => SelectedPlace(en: en, ja: ja, saved: s);
}

class NearbyChip {
  const NearbyChip(this.label, this.types);
  final String label;
  final List<String> types;

  static const all = [
    NearbyChip('Food', ['restaurant', 'ramen_restaurant']),
    NearbyChip('Konbini', ['convenience_store']),
    NearbyChip('ATM', ['atm']),
    NearbyChip('Station', ['train_station', 'subway_station']),
    NearbyChip('Pharmacy', ['pharmacy']),
  ];
}

class MapViewState {
  const MapViewState({
    required this.center,
    this.here,
    this.selected,
    this.nearby = const [],
    this.chip,
    this.route,
    this.busy = false,
    this.failure,
  });

  final GeoPoint center;
  final GeoPoint? here;
  final SelectedPlace? selected;
  final List<PlaceInfo> nearby;
  final String? chip;
  final WalkRoute? route;
  final bool busy;
  final AppFailure? failure;

  MapViewState copyWith({
    GeoPoint? center,
    GeoPoint? here,
    SelectedPlace? selected,
    bool clearSelected = false,
    List<PlaceInfo>? nearby,
    String? chip,
    bool clearChip = false,
    WalkRoute? route,
    bool clearRoute = false,
    bool? busy,
    AppFailure? failure,
    bool clearFailure = false,
  }) =>
      MapViewState(
        center: center ?? this.center,
        here: here ?? this.here,
        selected: clearSelected ? null : (selected ?? this.selected),
        nearby: nearby ?? this.nearby,
        chip: clearChip ? null : (chip ?? this.chip),
        route: clearRoute ? null : (route ?? this.route),
        busy: busy ?? this.busy,
        failure: clearFailure ? null : (failure ?? this.failure),
      );
}

class MapController extends Notifier<MapViewState> {
  @override
  MapViewState build() {
    final c = ref.watch(packProvider).defaultCenter;
    return MapViewState(center: GeoPoint(c.lat, c.lng));
  }

  PlacesRepo get _repo => ref.read(placesRepoProvider);

  /// Finds the traveller and tidies the Google cache. Safe to call often.
  Future<void> locate({bool recenter = true}) async {
    unawaited(_repo.purgeStale());
    final here = await ref.read(locationProvider).current();
    if (here == null) return;
    state = state.copyWith(here: here, center: recenter && state.selected == null ? here : null);
  }

  Future<void> select(String placeId, {String? sessionToken}) async {
    final client = ref.read(placesClientProvider);
    if (client == null) {
      state = state.copyWith(failure: const MissingKeyFailure('Google'));
      return;
    }
    state = state.copyWith(busy: true, clearFailure: true, clearRoute: true);
    try {
      final en = await client.details(placeId, sessionToken: sessionToken);
      PlaceInfo? ja;
      try {
        ja = await client.details(placeId, language: 'ja');
      } on AppFailure {
        ja = null; // The English card still works without the Japanese one.
      }
      final saved = await _repo.byGoogleId(placeId);
      if (saved != null) await _repo.cache(en, ja: ja);
      state = state.copyWith(
        selected: SelectedPlace(en: en, ja: ja, saved: saved),
        center: en.location,
        busy: false,
      );
    } on AppFailure catch (f) {
      state = state.copyWith(busy: false, failure: f);
    }
  }

  /// Opens a saved place. Works offline from the cache or the offline card.
  Future<void> selectSaved(SavedPlace p) async {
    final loc = p.location;
    final googleId = p.row.googlePlaceId;
    if (googleId != null && ref.read(placesClientProvider) != null && p.cache == null) {
      await select(googleId);
      if (state.selected != null) return;
    }
    if (loc == null) {
      state = state.copyWith(failure: const OfflineFailure());
      return;
    }
    state = state.copyWith(
      selected: SelectedPlace(
        en: PlaceInfo(placeId: googleId ?? p.id, name: p.title, location: loc, address: p.addressEn),
        saved: p,
      ),
      center: loc,
      clearRoute: true,
      clearFailure: true,
    );
  }

  void clearSelection() => state = state.copyWith(clearSelected: true, clearRoute: true, clearFailure: true);

  Future<void> toggleChip(NearbyChip chip) async {
    if (state.chip == chip.label) {
      state = state.copyWith(clearChip: true, nearby: const []);
      return;
    }
    final client = ref.read(placesClientProvider);
    if (client == null) {
      state = state.copyWith(failure: const MissingKeyFailure('Google'));
      return;
    }
    state = state.copyWith(chip: chip.label, busy: true, clearFailure: true);
    try {
      final hits = await client.nearby(chip.types, center: state.here ?? state.center, radiusM: 1200);
      state = state.copyWith(nearby: hits, busy: false);
    } on AppFailure catch (f) {
      state = state.copyWith(busy: false, failure: f, nearby: const []);
    }
  }

  Future<void> walkToSelected() async {
    final sel = state.selected;
    final client = ref.read(routesClientProvider);
    if (sel == null) return;
    if (client == null) {
      state = state.copyWith(failure: const MissingKeyFailure('Google'));
      return;
    }
    state = state.copyWith(busy: true, clearFailure: true);
    final from = state.here ?? await ref.read(locationProvider).current();
    if (from == null) {
      state = state.copyWith(busy: false, failure: const PermissionFailure('location'));
      return;
    }
    try {
      final route = await client.walk(from, sel.location);
      state = route == null
          ? state.copyWith(busy: false, failure: const UpstreamFailure(404))
          : state.copyWith(busy: false, route: route, here: from);
    } on AppFailure catch (f) {
      state = state.copyWith(busy: false, failure: f);
    }
  }

  /// Saves the open place. Returns its id (for Undo).
  Future<String?> saveSelected() async {
    final sel = state.selected;
    if (sel == null) return null;
    final id = await _repo.save(en: sel.en, ja: sel.ja);
    state = state.copyWith(selected: sel.withSaved(await _repo.byId(id)));
    return id;
  }

  Future<void> unsaveSelected() async {
    final sel = state.selected;
    final saved = sel?.saved;
    if (sel == null || saved == null) return;
    await _repo.remove(saved.id);
    state = state.copyWith(selected: sel.withSaved(null));
  }

  Future<void> refreshSelected() async {
    final sel = state.selected;
    if (sel == null) return;
    state = state.copyWith(selected: sel.withSaved(await _repo.byGoogleId(sel.placeId)));
  }
}

final mapProvider = NotifierProvider<MapController, MapViewState>(MapController.new);
