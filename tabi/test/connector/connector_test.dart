import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/geo/geo.dart';
import 'package:tabi/core/geo/places.dart';
import 'package:tabi/features/connector/connector_service.dart';
import 'package:tabi/features/connector/extractor.dart';
import 'package:tabi/features/connector/insights.dart';
import 'package:tabi/features/connector/suggestions_ui.dart';
import 'package:tabi/features/map/places_repo.dart';
import 'package:tabi/features/talk/talk_controller.dart';
import 'package:tabi/features/talk/talk_screen.dart';

import '../support/harness.dart';

void main() {
  test('extractor JSON maps to insights', () {
    final i = Insights.fromJson({
      'places': [
        {
          'name_ja': '一蘭',
          'name_en': 'Ichiran',
          'area_hint': '渋谷',
          'kind': 'restaurant',
          'reason': 'recommendation',
          'confidence': 0.9,
          'quote_src': '渋谷の一蘭がおいしいですよ。',
        },
      ],
      'directions': {
        'present': true,
        'destination_ja': '渋谷駅',
        'destination_en': 'Shibuya Station',
        'confidence': 0.8,
        'steps': [
          {
            'n': 1,
            'ja': 'まっすぐ',
            'en': 'Go straight',
            'turn': 'straight',
            'dist_m': 100,
            'landmark_ja': null,
            'landmark_en': null,
          },
          {
            'n': 2,
            'ja': '左',
            'en': 'Turn left',
            'turn': 'left',
            'dist_m': null,
            'landmark_ja': 'セブンイレブン',
            'landmark_en': '7-Eleven',
          },
        ],
      },
    });
    expect(i.places.single.query, '一蘭 渋谷');
    expect(i.steps.map((s) => s.turn), [Turn.straight, Turn.left]);
    expect(i.steps.first.distM, 100);
    final round = CapturedDirections.decode(CapturedDirections.encode(i.steps, 'b1'));
    expect(round.bubbleId, 'b1');
    expect(round.steps.last.en, 'Turn left');
    expect(const Insights().steps, isEmpty);
    expect(
      Insights.fromJson({
        'places': <Object>[],
        'directions': {'present': false, 'steps': <Object>[]},
      }).steps,
      isEmpty,
    );
  });

  test('rule-based extractor: recommendation and directions, no chain-store pins', () async {
    const x = RuleBasedExtractor();
    final rec = await x.extract(
      const ExtractionWindow(
        city: 'Tokyo',
        lines: [WindowLine(fromTraveller: false, ja: '渋谷の一蘭がおいしいですよ。', en: 'Try Ichiran in Shibuya.')],
      ),
    );
    expect(rec.places.single.nameJa, '一蘭');
    final dir = await x.extract(
      const ExtractionWindow(
        city: 'Tokyo',
        lines: [
          WindowLine(fromTraveller: false, ja: 'まっすぐ100メートルくらい行って、セブンイレブンを左に曲がってください。駅は右側にあります。', en: 'Go straight...'),
        ],
      ),
    );
    expect(dir.places, isEmpty, reason: 'the 7-Eleven is a landmark, not a recommendation');
    expect(dir.steps.map((s) => s.en), [
      'Go straight, about 100 m',
      'Turn left at the 7-Eleven',
      'It is on your right',
    ]);
  });

  test('suggestion payload round-trips', () {
    const s = PlaceSuggestion(
      id: 's1',
      en: PlaceInfoFixture.en,
      ja: PlaceInfoFixture.ja,
      score: 0.81,
      quoteJa: '一蘭がおいしい',
      quoteEn: 'Ichiran is good',
    );
    final back = PlaceSuggestion.fromRow(id: 's1', payloadJson: s.payload(), score: 0.81, bubbleId: 'b');
    expect(back.en.placeId, 'demo-ichiran-shibuya');
    expect(back.ja!.name, '一蘭 渋谷店');
    expect(back.quoteJa, '一蘭がおいしい');
    expect(back.maybe, isFalse);
  });

  test('demo conversation: a recommendation becomes a pin, directions become steps', () {
    fakeAsync((fa) {
      late TestEnv env;
      TestEnv.create(settings: {'demoMode': true}).then((e) => env = e);
      fa.flushMicrotasks();
      final c = env.container();
      c.read(connectorProvider);
      c.listen(recentSuggestionsProvider, (_, _) {});
      c.listen(capturedDirectionsProvider, (_, _) {});
      c.read(talkProvider.notifier).start();
      for (var i = 0; i < 90; i++) {
        env.now = env.now.add(const Duration(milliseconds: 300));
        fa.elapse(const Duration(milliseconds: 300));
      }
      final suggestions = c.read(recentSuggestionsProvider).value!;
      expect(suggestions.map((s) => s.en.name), ['Ichiran Shibuya']);
      expect(suggestions.single.bubbleId, c.read(talkProvider).bubbles.first.id);
      final directions = c.read(capturedDirectionsProvider).value!;
      expect(directions.single.steps.length, 3);
      expect(directions.single.bubbleId, c.read(talkProvider).bubbles[2].id);

      // Accept -> saved in "Recommended by locals" with the quote; undo removes it.
      String? placeId;
      c.read(connectorProvider).accept(suggestions.single).then((id) => placeId = id);
      fa.elapse(const Duration(milliseconds: 50));
      SavedPlace? saved;
      c.read(placesRepoProvider).byId(placeId!).then((p) => saved = p);
      fa.elapse(const Duration(milliseconds: 50));
      expect(saved!.row.sourceQuoteJa, contains('一蘭'));
      expect(c.read(recentSuggestionsProvider).value!.single.accepted, isTrue);
      c.read(connectorProvider).undoAccept(suggestions.single, placeId!);
      fa.elapse(const Duration(milliseconds: 50));
      expect(c.read(pendingSuggestionsProvider).length, 1);
      c.read(talkProvider.notifier).pause();
      fa.elapse(const Duration(seconds: 1));
    });
  });

  testWidgets('Talk shows the Add chip and the directions card', (tester) async {
    await phoneSurface(tester, size: const Size(390, 1100));
    final env = await TestEnv.create(settings: {'demoMode': true});
    await tester.pumpWidget(env.app(const Scaffold(body: TalkScreen())));
    await tester.pump();
    ProviderScopeFinder.of(tester).read(connectorProvider);
    await tester.tap(find.bySemanticsLabel('Start interpreter'));
    for (var i = 0; i < 90; i++) {
      env.now = env.now.add(const Duration(milliseconds: 300));
      await tester.pump(const Duration(milliseconds: 300));
    }
    expect(find.text('Ichiran Shibuya'), findsOneWidget);
    expect(find.text('Add'), findsOneWidget);
    expect(find.text('Directions from a local'), findsOneWidget);
    expect(find.text('Turn left at the 7-Eleven'), findsOneWidget);
    await expectLater(find.byType(TalkScreen), matchesGoldenFile('goldens/talk_with_connector.png'));
    await tester.tap(find.text('Add'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('View'), findsOneWidget);
    await ProviderScopeFinder.of(tester).read(talkProvider.notifier).pause();
    await settleAndDispose(tester);
  });

  testWidgets('follow screen', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    await tester.pumpWidget(
      env.app(
        const DirectionsFollowScreen(
          directions: CapturedDirections(
            id: 'd1',
            destEn: 'Shibuya Station',
            steps: [
              DirectionStep(
                n: 1,
                ja: 'まっすぐ100メートルくらい行って',
                en: 'Go straight, about 100 m',
                turn: Turn.straight,
                distM: 100,
              ),
              DirectionStep(n: 2, ja: 'セブンイレブンを左に曲がってください', en: 'Turn left at the 7-Eleven', turn: Turn.left),
            ],
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('Next step'));
    await tester.pump();
    expect(find.text('Turn left at the 7-Eleven'), findsOneWidget);
    expect(find.text('Arrived'), findsOneWidget);
    await expectLater(find.byType(DirectionsFollowScreen), matchesGoldenFile('goldens/directions_follow.png'));
    await settleAndDispose(tester);
  });
}

abstract final class PlaceInfoFixture {
  static const en = PlaceInfo(
    placeId: 'demo-ichiran-shibuya',
    name: 'Ichiran Shibuya',
    location: GeoPoint(35.6609, 139.7010),
  );
  static const ja = PlaceInfo(placeId: 'demo-ichiran-shibuya', name: '一蘭 渋谷店', location: GeoPoint(35.6609, 139.7010));
}
