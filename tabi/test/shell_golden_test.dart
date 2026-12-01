import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/app/router.dart';
import 'package:tabi/core/design/show_card.dart';
import 'package:tabi/core/design/theme.dart';
import 'package:tabi/core/design/tokens.dart';

import 'support/harness.dart';

void main() {
  testWidgets('shell renders five tabs', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: {'onboardingDone': true});
    await tester.pumpWidget(
      ProviderScope(
        overrides: env.overrides(),
        child: Consumer(
          builder: (context, ref, _) => MaterialApp.router(
            debugShowCheckedModeBanner: false,
            theme: buildTabiTheme(TabiTokens.day),
            routerConfig: ref.watch(routerProvider),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Talk'), findsWidgets);
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/shell_day.png'));
    await tester.tap(find.bySemanticsLabel('Yen tab'));
    await tester.pumpAndSettle();
    expect(find.text('Yen'), findsWidgets);
  });

  testWidgets('show card', (tester) async {
    await phoneSurface(tester);
    final env = await TestEnv.create();
    await tester.pumpWidget(
      env.app(
        const ShowCardScreen(
          data: ShowCardData(
            headline: '一蘭 渋谷店',
            lines: ['東京都渋谷区神南1丁目22-7', 'ここまでお願いします。'],
            caption: 'Please take me here.',
            phone: '03-1234-5678',
            attribution: 'Google Maps',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await expectLater(find.byType(ShowCardScreen), matchesGoldenFile('goldens/show_card.png'));
    await tester.tap(find.bySemanticsLabel('Speak'));
    await tester.pump();
    expect(env.tts.spoken.single, contains('一蘭'));
  });
}
