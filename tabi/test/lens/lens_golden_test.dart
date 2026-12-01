import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/features/lens/lens_controller.dart';
import 'package:tabi/features/lens/lens_models.dart';
import 'package:tabi/features/lens/lens_panels.dart';
import 'package:tabi/features/lens/lens_screen.dart';

import '../support/harness.dart';

Future<ProviderContainer> pumpLens(
  WidgetTester tester, {
  bool dark = false,
  Map<String, dynamic> settings = const {},
  double textScale = 1,
}) async {
  await phoneSurface(tester);
  final env = await TestEnv.create(settings: {'demoMode': true, 'homeCurrency': 'USD', ...settings});
  await tester.pumpWidget(
    env.app(
      const Scaffold(body: LensScreen()),
      dark: dark,
      textScale: textScale,
    ),
  );
  await tester.pump(const Duration(milliseconds: 100));
  await tester.pump(const Duration(milliseconds: 100));
  return ProviderScopeFinder.of(tester);
}

void main() {
  testWidgets('live: translations sit over the signs', (tester) async {
    final c = await pumpLens(tester);
    expect(c.read(lensProvider).boxes.length, 5);
    expect(find.text('Exit'), findsOneWidget);
    expect(find.text('Ramen'), findsOneWidget);
    await expectLater(find.byType(LensScreen), matchesGoldenFile('goldens/lens_live.png'));

    await tester.tap(find.text('Exit'));
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(SelectedBoxCard), findsOneWidget);
    expect(find.text('Hear it'), findsOneWidget);
    await expectLater(find.byType(LensScreen), matchesGoldenFile('goldens/lens_live_selected.png'));
    await settleAndDispose(tester);
  });

  for (final dark in [false, true]) {
    testWidgets('prices: badges in home currency and a basket ${dark ? 'night' : 'day'}', (tester) async {
      final c = await pumpLens(tester, dark: dark);
      await tester.tap(find.text('Prices'));
      await tester.pump(const Duration(milliseconds: 100));
      expect(c.read(lensProvider).mode, LensMode.prices);
      expect(find.text(r'$6.45'), findsOneWidget);
      expect(find.text('Point at price tags'), findsOneWidget);
      await tester.tap(find.text(r'$6.45'));
      await tester.tap(find.text(r'$2.96'));
      await tester.pump(const Duration(milliseconds: 100));
      expect(c.read(lensProvider).basketYen, 1430);
      expect(find.text('Log as expense'), findsOneWidget);
      await expectLater(
        find.byType(LensScreen),
        matchesGoldenFile('goldens/lens_prices_${dark ? 'night' : 'day'}.png'),
      );
      await settleAndDispose(tester);
    });
  }

  testWidgets('snap: on-device result, then enhanced', (tester) async {
    final c = await pumpLens(tester);
    await tester.tap(find.text('Snap'));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.bySemanticsLabel('Take photo'));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(c.read(lensProvider).frozen, isTrue);
    expect(find.text('On this phone'), findsOneWidget);
    expect(find.text('Enhance'), findsOneWidget);
    await expectLater(find.byType(LensScreen), matchesGoldenFile('goldens/lens_snap.png'));

    await tester.tap(find.text('Enhance'));
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(c.read(lensProvider).scene, isNotNull);
    expect(find.text('Enhanced'), findsOneWidget);
    await expectLater(find.byType(LensScreen), matchesGoldenFile('goldens/lens_snap_enhanced.png'));
    await settleAndDispose(tester);
  });

  for (final scale in [1.0, 1.5]) {
    testWidgets('menu: dishes, allergy warning and an order (scale $scale)', (tester) async {
      final c = await pumpLens(
        tester,
        settings: {
          'allergies': ['wheat'],
        },
        textScale: scale,
      );
      await tester.tap(find.text('Menu'));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Fit one menu page in the frame'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Take photo'));
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      final s = c.read(lensProvider);
      expect(s.scene?.dishes.length, 3);
      expect(find.text('Ramen (pork-bone broth)'), findsOneWidget);
      expect(find.text('May contain wheat'), findsWidgets);
      expect(find.text('Ask staff'), findsWidgets);

      c.read(lensProvider.notifier)
        ..setQty(s.scene!.dishes[0], 2)
        ..setQty(s.scene!.dishes[2], 1);
      await tester.pump(const Duration(milliseconds: 100));
      await expectLater(
        find.byType(LensScreen),
        matchesGoldenFile('goldens/lens_menu${scale == 1 ? '' : '_scale15'}.png'),
      );

      final card = orderCard(c.read(lensProvider), c.read(homePriceProvider));
      expect(card.headline, '注文をお願いします。');
      expect(card.lines, ['ラーメン × 2', 'ビール × 1', '以上です。']);
      expect(card.caption, contains('¥2,560'));
      await settleAndDispose(tester);
    });
  }
}
