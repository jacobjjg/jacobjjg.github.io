import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../core/data/db.dart';
import '../../core/geo/geo.dart';
import '../../core/geo/places.dart';
import '../../core/providers.dart';

/// A saved place plus whatever Google content is currently cached for it.
class SavedPlace {
  const SavedPlace(this.row, this.cache);
  final Place row;
  final GoogleCacheData? cache;

  String get id => row.id;
  String get title => row.userTitle;
  String? get nameJa => row.cardNameJa ?? cache?.nameJa;
  String? get addressJa => row.cardAddressJa ?? cache?.addressJa;
  String? get addressEn => cache?.addressEn;
  String? get phone => row.cardPhone ?? cache?.phone;
  bool get hasOfflineCard => row.cardNameJa != null || row.cardAddressJa != null;

  GeoPoint? get location => cache != null
      ? GeoPoint(cache!.lat, cache!.lng)
      : (row.userPinLat != null && row.userPinLng != null ? GeoPoint(row.userPinLat!, row.userPinLng!) : null);
}

PlaceKind kindFromGoogleType(String? type) {
  final t = type ?? '';
  if (t.contains('convenience')) return PlaceKind.konbini;
  if (t == 'atm' || t.contains('bank')) return PlaceKind.atm;
  if (t.contains('restaurant') || t.contains('food') || t.contains('meal')) return PlaceKind.restaurant;
  if (t.contains('cafe') || t.contains('coffee') || t.contains('bakery')) return PlaceKind.cafe;
  if (t.contains('bar') || t.contains('pub')) return PlaceKind.bar;
  if (t.contains('station')) return PlaceKind.station;
  if (t.contains('temple') || t.contains('shrine') || t.contains('worship')) return PlaceKind.templeShrine;
  if (t.contains('park') || t.contains('garden')) return PlaceKind.park;
  if (t.contains('museum') || t.contains('gallery')) return PlaceKind.museum;
  if (t.contains('hotel') || t.contains('lodging') || t.contains('inn')) return PlaceKind.hotel;
  if (t.contains('store') || t.contains('shop') || t.contains('mall') || t.contains('market')) return PlaceKind.shop;
  if (t.contains('attraction') || t.contains('landmark')) return PlaceKind.attraction;
  return PlaceKind.other;
}

/// Saved places. Follows Google's storage rules under the Balanced policy the
/// traveller chose: the place ID and the traveller's own text are kept;
/// coordinates and display text from Google are cached for at most 29 days.
class PlacesRepo {
  PlacesRepo(this._db, this._now);
  final AppDatabase _db;
  final DateTime Function() _now;

  static const maxCacheAge = Duration(days: 29);

  JoinedSelectStatement<HasResultSet, dynamic> _joined() => _db.select(_db.places).join([
        leftOuterJoin(_db.googleCache, _db.googleCache.googlePlaceId.equalsExp(_db.places.googlePlaceId)),
      ]);

  SavedPlace _map(TypedResult r) => SavedPlace(r.readTable(_db.places), r.readTableOrNull(_db.googleCache));

  Stream<List<SavedPlace>> watchSaved() {
    final q = _joined()
      ..where(_db.places.deletedAt.isNull())
      ..orderBy([OrderingTerm.desc(_db.places.createdAt)]);
    return q.watch().map((rows) => rows.map(_map).toList());
  }

  Future<SavedPlace?> byId(String id) async {
    final q = _joined()..where(_db.places.id.equals(id));
    final r = await q.getSingleOrNull();
    return r == null ? null : _map(r);
  }

  Future<SavedPlace?> byGoogleId(String googleId) async {
    final q = _joined()..where(_db.places.googlePlaceId.equals(googleId) & _db.places.deletedAt.isNull());
    final r = await q.getSingleOrNull();
    return r == null ? null : _map(r);
  }

  Future<SavedPlace?> lodging() async {
    final q = _joined()
      ..where(_db.places.isLodging.equals(true) & _db.places.deletedAt.isNull())
      ..limit(1);
    final r = await q.getSingleOrNull();
    return r == null ? null : _map(r);
  }

  /// Writes Google content to the volatile cache.
  Future<void> cache(PlaceInfo en, {PlaceInfo? ja}) => _db.into(_db.googleCache).insertOnConflictUpdate(
        GoogleCacheCompanion.insert(
          googlePlaceId: en.placeId,
          lat: en.location.lat,
          lng: en.location.lng,
          nameEn: Value(en.name),
          nameJa: Value(ja?.name),
          addressEn: Value(en.address),
          addressJa: Value(ja?.address),
          phone: Value(ja?.phone ?? en.phone),
          fetchedAt: _now(),
        ),
      );

  /// Saves (or restores) a place and files it in a system list.
  Future<String> save({
    required PlaceInfo en,
    PlaceInfo? ja,
    PlaceSource source = PlaceSource.search,
    String? quoteJa,
    String? quoteEn,
    String listKey = 'want',
  }) async {
    return _db.transaction(() async {
      await cache(en, ja: ja);
      final existing =
          await (_db.select(_db.places)..where((p) => p.googlePlaceId.equals(en.placeId))).getSingleOrNull();
      final String id;
      if (existing != null) {
        id = existing.id;
        await (_db.update(_db.places)..where((p) => p.id.equals(id))).write(
          PlacesCompanion(
            deletedAt: const Value(null),
            sourceQuoteJa: quoteJa == null ? const Value.absent() : Value(quoteJa),
            sourceQuoteEn: quoteEn == null ? const Value.absent() : Value(quoteEn),
          ),
        );
      } else {
        id = const Uuid().v4();
        await _db.into(_db.places).insert(
              PlacesCompanion.insert(
                id: id,
                googlePlaceId: Value(en.placeId),
                userTitle: en.name,
                kind: Value(kindFromGoogleType(en.type)),
                source: Value(source),
                sourceQuoteJa: Value(quoteJa),
                sourceQuoteEn: Value(quoteEn),
                sourceAt: Value(quoteJa == null && quoteEn == null ? null : _now()),
                createdAt: _now(),
              ),
            );
      }
      await _db.into(_db.placeListEntries).insertOnConflictUpdate(
            PlaceListEntriesCompanion.insert(listId: 'sys-$listKey', placeId: id, addedAt: _now()),
          );
      return id;
    });
  }

  Future<void> remove(String id) =>
      (_db.update(_db.places)..where((p) => p.id.equals(id))).write(PlacesCompanion(deletedAt: Value(_now())));

  Future<void> restore(String id) =>
      (_db.update(_db.places)..where((p) => p.id.equals(id))).write(const PlacesCompanion(deletedAt: Value(null)));

  Future<void> setStatus(String id, PlaceStatus status) =>
      (_db.update(_db.places)..where((p) => p.id.equals(id))).write(PlacesCompanion(status: Value(status)));

  Future<void> setNote(String id, String? note) => (_db.update(_db.places)..where((p) => p.id.equals(id)))
      .write(PlacesCompanion(userNote: Value(note == null || note.trim().isEmpty ? null : note.trim())));

  /// Marks where the traveller is staying. Only one place holds the flag.
  Future<void> setLodging(String id, {required bool on}) => _db.transaction(() async {
        await _db.update(_db.places).write(const PlacesCompanion(isLodging: Value(false)));
        if (on) {
          await (_db.update(_db.places)..where((p) => p.id.equals(id)))
              .write(const PlacesCompanion(isLodging: Value(true)));
          await keepOffline(id);
        }
      });

  /// Copies the Japanese name, address and phone into the traveller's own
  /// offline card, so "Show to driver" works with no signal and never expires.
  Future<void> keepOffline(String id, {String? nameJa, String? addressJa, String? phone}) async {
    final p = await byId(id);
    if (p == null) return;
    await (_db.update(_db.places)..where((x) => x.id.equals(id))).write(
      PlacesCompanion(
        cardNameJa: Value(nameJa ?? p.nameJa),
        cardAddressJa: Value(addressJa ?? p.addressJa),
        cardPhone: Value(phone ?? p.phone),
      ),
    );
  }

  /// Deletes cached Google content older than 29 days. Returns rows removed.
  Future<int> purgeStale() =>
      (_db.delete(_db.googleCache)..where((c) => c.fetchedAt.isSmallerThanValue(_now().subtract(maxCacheAge)))).go();

  Future<List<PlaceList>> lists() => (_db.select(_db.placeLists)..orderBy([(l) => OrderingTerm.asc(l.sortOrder)])).get();

  Future<Set<String>> listIdsOf(String placeId) async =>
      (await (_db.select(_db.placeListEntries)..where((e) => e.placeId.equals(placeId))).get())
          .map((e) => e.listId)
          .toSet();

  Future<void> setInList(String placeId, String listId, {required bool on}) async {
    if (on) {
      await _db.into(_db.placeListEntries).insertOnConflictUpdate(
            PlaceListEntriesCompanion.insert(listId: listId, placeId: placeId, addedAt: _now()),
          );
    } else {
      await (_db.delete(_db.placeListEntries)..where((e) => e.placeId.equals(placeId) & e.listId.equals(listId))).go();
    }
  }
}

final placesRepoProvider = Provider<PlacesRepo>((ref) => PlacesRepo(ref.watch(dbProvider), ref.watch(clockProvider)));

final savedPlacesProvider = StreamProvider<List<SavedPlace>>((ref) => ref.watch(placesRepoProvider).watchSaved());
