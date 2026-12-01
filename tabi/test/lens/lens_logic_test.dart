import 'dart:typed_data';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/ocr/ocr.dart';
import 'package:tabi/features/lens/lens_controller.dart';
import 'package:tabi/features/lens/lens_models.dart';
import 'package:tabi/features/lens/lens_translate.dart';
import 'package:tabi/features/lens/price_parser.dart';
import 'package:tabi/features/lens/vision_translator.dart';

import '../support/harness.dart';

void main() {
  group('PriceParser', () {
    test('reads the common price formats', () {
      expect(PriceParser.parse('¥1,980')!.yen, 1980);
      expect(PriceParser.parse('￥１，９８０')!.yen, 1980);
      expect(PriceParser.parse('1,980円')!.yen, 1980);
      expect(PriceParser.parse('餃子 450円')!.yen, 450);
      expect(PriceParser.parse('1.2万円')!.yen, 12000);
      expect(PriceParser.parse('3万')!.yen, 30000);
    });

    test('reads the tax note', () {
      expect(PriceParser.parse('1,980円(税込)')!.tax, TaxNote.included);
      expect(PriceParser.parse('本体価格1,800円')!.tax, TaxNote.excluded);
      expect(PriceParser.parse('1,800円 税抜')!.tax, TaxNote.excluded);
      expect(PriceParser.parse('¥500')!.tax, TaxNote.unknown);
    });

    test('ignores numbers that are not prices', () {
      expect(PriceParser.parse('03-1234-5678'), isNull);
      expect(PriceParser.parse('営業時間 11:00'), isNull);
      expect(PriceParser.parse('出口'), isNull);
    });
  });

  group('coverRect', () {
    const box = Rect.fromLTWH(0.25, 0.25, 0.5, 0.5);

    test('fills the view when the image size is unknown', () {
      expect(coverRect(box, const Size(400, 800)), const Rect.fromLTWH(100, 200, 200, 400));
    });

    test('crops the sides of a wide image', () {
      // 1600x800 shown in 400x800: scale 1, 600 px cropped from each side.
      final r = coverRect(box, const Size(400, 800), imageSize: const Size(1600, 800));
      expect(r, const Rect.fromLTWH(-200, 200, 800, 400));
    });

    test('crops top and bottom of a tall image', () {
      // 400x1600 shown in 400x800: scale 1, 400 px cropped top and bottom.
      final r = coverRect(box, const Size(400, 800), imageSize: const Size(400, 1600));
      expect(r, const Rect.fromLTWH(100, 0, 200, 800));
    });

    test('scales a matching aspect ratio', () {
      final r = coverRect(box, const Size(400, 800), imageSize: const Size(200, 400));
      expect(r, const Rect.fromLTWH(100, 200, 200, 400));
    });
  });

  group('OverlayTracker', () {
    final t0 = DateTime.utc(2027, 3, 3, 5);
    OcrBlock block(String text, double x, double y) => OcrBlock(text: text, box: Rect.fromLTWH(x, y, 0.2, 0.06));

    test('keeps the same id and smooths movement', () {
      final tracker = OverlayTracker();
      final a = tracker.update([block('出口', 0.10, 0.10)], t0).single;
      final b = tracker.update([block('出口', 0.12, 0.10)], t0.add(const Duration(milliseconds: 200))).single;
      expect(b.id, a.id);
      expect(b.box.left, closeTo(0.11, 1e-9));
    });

    test('a different word in the same place is a new box', () {
      final tracker = OverlayTracker();
      final a = tracker.update([block('出口', 0.10, 0.10)], t0).single;
      final b = tracker.update([block('禁煙', 0.10, 0.10)], t0.add(const Duration(milliseconds: 200)));
      expect(b.where((x) => !x.fading).single.id, isNot(a.id));
    });

    test('a lost box lingers briefly, then goes', () {
      final tracker = OverlayTracker();
      tracker.update([block('出口', 0.10, 0.10)], t0);
      final soon = tracker.update(const [], t0.add(const Duration(milliseconds: 300)));
      expect(soon.single.fading, isTrue);
      expect(tracker.update(const [], t0.add(const Duration(milliseconds: 500))), isEmpty);
    });

    test('caps the number of boxes, largest first', () {
      final tracker = OverlayTracker(maxBoxes: 3);
      final out = tracker.update([
        for (var i = 0; i < 6; i++) OcrBlock(text: '出口$i', box: Rect.fromLTWH(0.1, 0.1 * i, 0.1 + 0.05 * i, 0.05)),
      ], t0);
      expect(out.length, 3);
      expect(out.first.text, '出口5');
    });

    test('filter drops tiny, faint and non-Japanese text', () {
      final kept = OverlayTracker.filter(const [
        OcrBlock(text: '出口', box: Rect.fromLTWH(0, 0, 0.2, 0.05)),
        OcrBlock(text: '出口', box: Rect.fromLTWH(0, 0, 0.2, 0.01)),
        OcrBlock(text: '入口', box: Rect.fromLTWH(0, 0, 0.2, 0.05), confidence: 0.2),
        OcrBlock(text: 'EXIT', box: Rect.fromLTWH(0, 0, 0.2, 0.05)),
        OcrBlock(text: '¥500', box: Rect.fromLTWH(0, 0, 0.2, 0.05)),
      ]);
      expect(kept.map((b) => b.text), ['出口']);
      expect(
        OverlayTracker.filter(const [OcrBlock(text: '¥500', box: Rect.fromLTWH(0, 0, 0.2, 0.05))], prices: true),
        hasLength(1),
      );
    });

    test('vertical text is recognised by its shape', () {
      expect(const LensBox(id: 1, text: '営業中', box: Rect.fromLTWH(0.1, 0.1, 0.05, 0.3)).vertical, isTrue);
      expect(const LensBox(id: 1, text: '営業中', box: Rect.fromLTWH(0.1, 0.1, 0.3, 0.05)).vertical, isFalse);
    });
  });

  group('LensTranslator', () {
    test('the pack dictionary answers instantly and offline', () async {
      final pack = await loadTestPack();
      final tr = LensTranslator(signs: pack.signs);
      expect(pack.signs.length, greaterThan(100));
      expect(tr.instant('出口'), isNotNull);
      expect(tr.instant(' 出口 '), tr.instant('出口'));
      expect(tr.instant('出口 B3'), '${tr.instant('出口')} B3');
      expect(tr.instant('出口 →'), '${tr.instant('出口')} →');
      expect(tr.instant('謎の言葉'), isNull);
      expect(tr.canUseCloud, isFalse);
      expect(await tr.translateAll(['出口', '謎の言葉']), {'出口': tr.instant('出口')});
    });
  });

  group('EnhancedScene', () {
    test('survives a JSON round trip', () {
      final back = EnhancedScene.fromJson(FakeVisionTranslator.scene.toJson());
      expect(back.sceneType, 'menu');
      expect(back.dishes.map((d) => d.original), ['ラーメン', '餃子', 'ビール']);
      expect(back.dishes.first.priceJpy, 980);
      expect(back.dishes.first.tax, TaxNote.included);
      expect(back.dishes.first.allergensLikely, contains('wheat'));
    });

    test('a second menu page adds only new dishes', () {
      const page2 = EnhancedScene(
        sceneType: 'menu',
        summary: 'Page 2',
        items: [
          SceneItem(kind: 'menu_item', original: '餃子', romaji: 'gyōza', english: 'Dumplings', priceJpy: 450),
          SceneItem(kind: 'menu_item', original: '枝豆', romaji: 'edamame', english: 'Edamame', priceJpy: 380),
        ],
        warnings: ['Cash only'],
      );
      final merged = FakeVisionTranslator.scene.merge(page2);
      expect(merged.dishes.map((d) => d.original), ['ラーメン', '餃子', 'ビール', '枝豆']);
      expect(merged.warnings, ['Cash only']);
    });

    test('the request schema is strict', () {
      void check(Map<String, dynamic> node) {
        if (node['type'] == 'object') {
          expect(node['additionalProperties'], isFalse);
          final props = (node['properties'] as Map<String, dynamic>).keys.toSet();
          expect((node['required'] as List).toSet(), props);
          for (final p in (node['properties'] as Map<String, dynamic>).values) {
            check(p as Map<String, dynamic>);
          }
        }
        if (node['items'] is Map<String, dynamic>) check(node['items'] as Map<String, dynamic>);
      }

      check(OpenAiVisionTranslator.schema);
      final prompt = OpenAiVisionTranslator.instructions(city: 'Tokyo', allergies: ['shrimp'], hints: ['出口']);
      expect(prompt, contains('shrimp'));
      expect(prompt, contains('出口'));
    });
  });

  group('LensController (demo)', () {
    test('live frames get dictionary translations, steady ids', () async {
      final env = await TestEnv.create(settings: {'demoMode': true});
      final c = env.container();
      final lens = c.read(lensProvider.notifier);
      lens.onFrame(FakeOcrEngine.scene);
      final first = c.read(lensProvider).boxes;
      lens.onFrame(FakeOcrEngine.scene);
      final second = c.read(lensProvider).boxes;
      expect(first.length, 5);
      expect(second.map((b) => b.id), first.map((b) => b.id));
      expect(second.firstWhere((b) => b.text == '出口').english, 'Exit');
      expect(second.every((b) => b.english != null), isTrue);
      await env.dispose();
    });

    test('prices mode keeps only prices and fills a basket', () async {
      final env = await TestEnv.create(settings: {'demoMode': true});
      final c = env.container();
      final lens = c.read(lensProvider.notifier)..setMode(LensMode.prices);
      lens.onFrame(FakeOcrEngine.scene);
      final boxes = c.read(lensProvider).boxes;
      expect(boxes.map((b) => b.price!.yen).toSet(), {980, 450, 600});
      lens
        ..addToBasket(boxes.firstWhere((b) => b.price!.yen == 980))
        ..addToBasket(boxes.firstWhere((b) => b.price!.yen == 450));
      expect(c.read(lensProvider).basketYen, 1430);
      lens.removeFromBasket(0);
      expect(c.read(lensProvider).basketYen, 450);
      lens.clearBasket();
      expect(c.read(lensProvider).basket, isEmpty);
      await env.dispose();
    });

    test('menu capture enhances, saves the text and builds an order card', () async {
      final env = await TestEnv.create(settings: {'demoMode': true});
      final c = env.container();
      final lens = c.read(lensProvider.notifier)..setMode(LensMode.menu);
      await lens.capture(null);
      var s = c.read(lensProvider);
      expect(s.frozen, isTrue);
      expect(s.scene, isNotNull);
      expect(s.scene!.dishes.length, 3);
      expect(s.boxes.firstWhere((b) => b.text == '出口').enhanced, isTrue);

      final saved = await env.db.select(env.db.lensCaptures).get();
      expect(saved.single.enhanced, isTrue);
      expect(saved.single.mode, 'menu');

      lens
        ..setQty(s.scene!.dishes[0], 2)
        ..setQty(s.scene!.dishes[2], 1);
      s = c.read(lensProvider);
      expect(s.orderCount, 3);
      expect(s.orderYen, 980 * 2 + 600);

      lens.retake();
      expect(c.read(lensProvider).frozen, isFalse);
      expect(c.read(lensProvider).scene, isNotNull, reason: 'Add page keeps the dishes so far');
      lens.reset();
      expect(c.read(lensProvider).scene, isNull);
      expect(c.read(lensProvider).order, isEmpty);
      await env.dispose();
    });

    test('snap without auto-enhance stays on-device until asked', () async {
      final env = await TestEnv.create(settings: {'demoMode': true});
      final c = env.container();
      final lens = c.read(lensProvider.notifier)..setMode(LensMode.snap);
      await lens.capture(null);
      expect(c.read(lensProvider).scene, isNull);
      expect(c.read(lensProvider).boxes.length, 5);
      await lens.enhance();
      expect(c.read(lensProvider).scene, isNotNull);
      await env.dispose();
    });

    test('a saved scan reopens as text', () async {
      final env = await TestEnv.create(settings: {'demoMode': true});
      final c = env.container();
      final lens = c.read(lensProvider.notifier)..setMode(LensMode.menu);
      await lens.capture(null);
      lens.reset();
      final row = (await env.db.select(env.db.lensCaptures).get()).single;
      lens.openSaved(row);
      expect(c.read(lensProvider).frozen, isTrue);
      expect(c.read(lensProvider).scene!.dishes.length, 3);
      await env.dispose();
    });
  });

  test('downscaleForUpload returns the bytes untouched when they are not an image', () {
    final junk = Uint8List.fromList([1, 2, 3]);
    expect(downscaleForUpload((junk, 1280)), junk);
  });
}
