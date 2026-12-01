import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/geo/geo.dart';
import 'package:tabi/core/geo/places.dart';
import 'package:tabi/features/map/map_controller.dart';
import 'package:tabi/features/map/map_screen.dart';
import 'package:tabi/features/map/places_repo.dart';

import '../support/harness.dart';

void main() {
  test('polyline decoder (Google reference vector)', () {
    final pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(pts.length, 3);
    expect(pts[0].lat, closeTo(38.5, 1e-5));
    expect(pts[0].lng, closeTo(-120.2, 1e-5));
    expect(pts[2].lat, closeTo(43.252, 1e-5));
    expect(pts[2].lng, closeTo(-126.453, 1e-5));
  });

  test('hand-off links', () {
    final u = MapLinks.directions(destination: '一蘭 渋谷店', destinationPlaceId: 'abc', mode: 'transit');
    expect(u.host, 'www.google.com');
    expect(u.queryParameters['api'], '1');
    expect(u.queryParameters['travelmode'], 'transit');
    expect(u.queryParameters['destination'], '一蘭 渋谷店');
    expect(u.toString(), contains('%E4%B8%80%E8%98%AD'));
    expect(u.toString().length, lessThan(2048));
    final w = MapLinks.directions(destination: '35.1,139.2', mode: 'walking', navigate: true);
    expect(w.queryParameters['dir_action'], 'navigate');
    expect(w.queryParameters.containsKey('destination_place_id'), isFalse);
    expect(MapLinks.appleDirections(const GeoPoint(35, 139)).queryParameters['dirflg'], 'r');
  });

  test('distance and formatting', () {
    const a = GeoPoint(35.6590, 139.7006), b = GeoPoint(35.6609, 139.7010);
    expect(a.distanceTo(b), closeTo(214, 6));
    expect(formatDistance(214), '210 m');
    expect(formatDistance(1530), '1.5 km');
    expect(formatDuration(400), '7 min');
  });

  group('PlacesRepo (Google storage rules)', () {
    late TestEnv env;
    late PlacesRepo repo;
    const client = FakePlacesClient();
    setUp(() async {
      env = await TestEnv.create();
      repo = PlacesRepo(env.db, () => env.now);
    });
    tearDown(() => env.dispose());

    test('save, list membership, soft delete and restore', () async {
      final en = await client.details('demo-ichiran-shibuya');
      final ja = await client.details('demo-ichiran-shibuya', language: 'ja');
      final id = await repo.save(en: en, ja: ja, quoteJa: '一蘭がおいしい', listKey: 'locals');
      final p = (await repo.byId(id))!;
      expect(p.title, 'Ichiran Shibuya');
      expect(p.nameJa, '一蘭 渋谷店');
      expect(p.location, isNotNull);
      expect(await repo.listIdsOf(id), {'sys-locals'});
      expect(await repo.save(en: en), id, reason: 'saving again reuses the row');
      await repo.remove(id);
      expect(await repo.byGoogleId('demo-ichiran-shibuya'), isNull);
      await repo.restore(id);
      expect(await repo.byGoogleId('demo-ichiran-shibuya'), isNotNull);
    });

    test('cached Google content is purged after 29 days; the offline card survives', () async {
      final en = await client.details('demo-hotel');
      final ja = await client.details('demo-hotel', language: 'ja');
      final id = await repo.save(en: en, ja: ja);
      await repo.setLodging(id, on: true); // also keeps the card offline
      env.now = env.now.add(const Duration(days: 28));
      expect(await repo.purgeStale(), 0);
      env.now = env.now.add(const Duration(days: 2));
      expect(await repo.purgeStale(), 1);
      final p = (await repo.byId(id))!;
      expect(p.cache, isNull, reason: 'coordinates and Google text are gone');
      expect(p.location, isNull);
      expect(p.nameJa, '渋谷ストリームホテル', reason: "the traveller's own card is kept");
      expect((await repo.lodging())!.id, id);
    });

    test('only one lodging at a time', () async {
      final a = await repo.save(en: await client.details('demo-hotel'));
      final b = await repo.save(en: await client.details('demo-sensoji'));
      await repo.setLodging(a, on: true);
      await repo.setLodging(b, on: true);
      expect((await repo.lodging())!.id, b);
    });
  });

  group('map goldens', () {
    Future<(TestEnv, ProviderContainer)> pumpMap(WidgetTester tester, {bool dark = false}) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: {'demoMode': true});
      await tester.pumpWidget(env.app(const Scaffold(body: MapScreen()), dark: dark));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(milliseconds: 100));
      return (env, ProviderScopeFinder.of(tester));
    }

    testWidgets('empty map with nearby chips', (tester) async {
      final (_, c) = await pumpMap(tester);
      await c.read(mapProvider.notifier).toggleChip(NearbyChip.all[1]);
      await tester.pump(const Duration(milliseconds: 100));
      expect(c.read(mapProvider).nearby, isNotEmpty);
      await expectLater(find.byType(MapScreen), matchesGoldenFile('goldens/map_nearby.png'));
      await settleAndDispose(tester);
    });

    for (final dark in [false, true]) {
      testWidgets('place card with walking route ${dark ? 'night' : 'day'}', (tester) async {
        final (_, c) = await pumpMap(tester, dark: dark);
        await c.read(mapProvider.notifier).select('demo-ichiran-shibuya');
        await c.read(mapProvider.notifier).saveSelected();
        await c.read(mapProvider.notifier).walkToSelected();
        await tester.pump(const Duration(milliseconds: 200));
        await tester.pump(const Duration(milliseconds: 200));
        expect(find.text('Ichiran Shibuya'), findsOneWidget);
        expect(find.text('一蘭 渋谷店'), findsWidgets);
        expect(c.read(mapProvider).route, isNotNull);
        await expectLater(
          find.byType(MapScreen),
          matchesGoldenFile('goldens/map_place_${dark ? 'night' : 'day'}.png'),
        );
        await settleAndDispose(tester);
      });
    }
  });
}
