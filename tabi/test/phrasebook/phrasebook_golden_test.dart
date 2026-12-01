import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/design/show_card.dart';
import 'package:tabi/features/phrasebook/counters_sheet.dart';
import 'package:tabi/features/phrasebook/phrase_detail_sheet.dart';
import 'package:tabi/features/phrasebook/phrasebook_screen.dart';
import 'package:tabi/features/phrasebook/staff_ask_card.dart';

import '../support/harness.dart';
import 'routed_app.dart';

void main() {
  Future<TestEnv> pumpBook(
    WidgetTester tester, {
    bool dark = false,
    double textScale = 1,
    Map<String, dynamic>? settings,
    String? filter,
    bool noVoice = false,
    PlacePicker? placePicker,
  }) async {
    await phoneSurface(tester);
    final env = await TestEnv.create(settings: settings);
    await tester.pumpWidget(
      routedApp(
        env,
        PhrasebookScreen(initialFilter: filter, placePicker: placePicker),
        dark: dark,
        textScale: textScale,
        extra: [if (noVoice) noVoiceOverride],
      ),
    );
    await tester.pumpAndSettle();
    return env;
  }

  group('list', () {
    testScreen('light', (tester) async {
      await pumpBook(tester);
      expect(find.text('Thank you.'), findsOneWidget);
      expect(find.text('ありがとうございます。'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_list.png'));
    });

    testScreen('dark', (tester) async {
      await pumpBook(tester, dark: true);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_list_dark.png'));
    });

    testScreen('text scale 1.5', (tester) async {
      await pumpBook(tester, textScale: 1.5);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_list_scale15.png'));
    });

    testScreen('search finds the restroom phrase for "toilet"', (tester) async {
      await pumpBook(tester);
      await tester.enterText(find.byKey(const ValueKey('phrasebook-search')), 'toilet');
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('phrase-ess-15')), findsOneWidget);
      expect(find.text('Thank you.'), findsNothing);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_search.png'));
    });

    testScreen('search with no result offers to add a phrase', (tester) async {
      await pumpBook(tester);
      await tester.enterText(find.byKey(const ValueKey('phrasebook-search')), 'zzqqxx');
      await tester.pumpAndSettle();
      expect(find.text('No phrase found'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_empty.png'));
    });

    testScreen('a category chip narrows the list', (tester) async {
      await pumpBook(tester, filter: PhrasebookScreen.categoryFilter('medical'));
      expect(find.text('Please call an ambulance.'), findsOneWidget);
      expect(find.text('Thank you.'), findsNothing);
    });

    testScreen('no Japanese voice: calm banner, text still shown', (tester) async {
      final opener = OpenerSpy();
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await tester.pumpWidget(
        routedApp(
          env,
          const PhrasebookScreen(),
          extra: [noVoiceOverride, opener.override],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('phrasebook-no-voice')), findsOneWidget);
      expect(find.textContaining('Settings → Accessibility → Spoken Content → Voices → Japanese'), findsOneWidget);
      expect(find.text('ありがとうございます。'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_no_voice.png'));

      await tester.tap(find.text('Settings'));
      await tester.pump();
      expect(opener.opened.single.toString(), 'app-settings:');
    });
  });

  group('favourites', () {
    testScreen('the star stores a mark and fills the Favourites list', (tester) async {
      final env = await pumpBook(tester);
      await tester.tap(find.bySemanticsLabel('Add to favourites').first);
      await tester.pumpAndSettle();
      final marks = await tester.runAsync(() => env.db.select(env.db.phraseMarks).get());
      expect(marks!.single.phraseId, 'ess-01');
      expect(marks.single.favorite, isTrue);

      await tester.tap(find.byKey(const ValueKey('filter-favourites')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('phrase-ess-01')), findsOneWidget);
      expect(find.byKey(const ValueKey('phrase-ess-02')), findsNothing);
    });

    testScreen('empty favourites explain themselves', (tester) async {
      await pumpBook(tester, filter: PhrasebookScreen.filterFavourites);
      expect(find.text('No favourites yet'), findsOneWidget);
    });
  });

  group('detail sheet', () {
    Future<TestEnv> openDetail(
      WidgetTester tester,
      String id, {
      bool dark = false,
      Map<String, dynamic>? settings,
      PlacePicker? placePicker,
      String? search,
    }) async {
      final env = await pumpBook(tester, dark: dark, settings: settings, placePicker: placePicker);
      await tester.enterText(find.byKey(const ValueKey('phrasebook-search')), search ?? env.pack.phrase(id)!.ja);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(ValueKey('phrase-$id')));
      await tester.pumpAndSettle();
      expect(find.byType(PhraseDetailSheet), findsOneWidget);
      return env;
    }

    testScreen('light, with a note', (tester) async {
      await openDetail(tester, 'din-08');
      expect(find.textContaining('Item counters'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrase_detail.png'));
    });

    testScreen('dark, with a note', (tester) async {
      await openDetail(tester, 'din-08', dark: true);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrase_detail_dark.png'));
    });

    testScreen('Speak and Slowly use the pack voice and count as used', (tester) async {
      final env = await openDetail(tester, 'ess-15');
      await tester.tap(find.byKey(const ValueKey('phrase-speak')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('phrase-slow')));
      await tester.pumpAndSettle();
      expect(env.tts.spoken, ['トイレはどこですか？', 'トイレはどこですか？']);
      final marks = await tester.runAsync(() => env.db.select(env.db.phraseMarks).get());
      expect(marks!.single.usedCount, 2);
      expect(marks.single.lastUsedAt, isNotNull);
    });

    testScreen('Show opens the card: Japanese headline, romaji, English caption', (tester) async {
      await openDetail(tester, 'ess-15');
      await tester.tap(find.byKey(const ValueKey('phrase-show')));
      await tester.pumpAndSettle();
      final card = shownCard(tester);
      expect(card.headline, 'トイレはどこですか？');
      expect(card.romaji, 'Toire wa doko desu ka?');
      expect(card.caption, 'Where is the restroom?');
    });

    testScreen('a place blank must be filled first (typed)', (tester) async {
      await openDetail(tester, 'trn-01', search: 'Station');
      expect(find.text('＿＿駅はどこですか？'), findsWidgets);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrase_detail_blank.png'));
      // Show does nothing until the blank is filled.
      await tester.tap(find.byKey(const ValueKey('phrase-show')));
      await tester.pumpAndSettle();
      expect(find.byType(ShowCardScreen), findsNothing);

      await tester.tap(find.text('Choose'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey('prompt-field')), '渋谷');
      await tester.tap(find.text('Use'));
      await tester.pumpAndSettle();
      expect(find.text('渋谷駅はどこですか？'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrase_detail_filled.png'));

      await tester.tap(find.byKey(const ValueKey('phrase-show')));
      await tester.pumpAndSettle();
      expect(shownCard(tester).headline, '渋谷駅はどこですか？');
    });

    testScreen('a place picker replaces the typed prompt', (tester) async {
      await openDetail(tester, 'trn-01', search: 'Station', placePicker: (_) async => '新宿');
      await tester.tap(find.text('Choose'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('prompt-field')), findsNothing);
      expect(find.text('新宿駅はどこですか？'), findsOneWidget);
    });

    testScreen('the allergen blank offers the traveller allergies', (tester) async {
      await openDetail(
        tester,
        'alg-03',
        search: 'contain',
        settings: {
          'allergies': ['shrimp', 'egg'],
        },
      );
      // Pack order: egg first.
      expect(find.text('これには卵が入っていますか？'), findsOneWidget);
      await tester.tap(find.text('えび  Shrimp / prawn'));
      await tester.pumpAndSettle();
      expect(find.text('これにはえびが入っていますか？'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrase_detail_allergen.png'));
    });

    testScreen('the name blank uses the traveller name from settings', (tester) async {
      await openDetail(tester, 'htl-01', search: 'under the name', settings: {'travellerName': 'Alex'});
      expect(find.text('Alexの名前で予約しています。'), findsOneWidget);
    });
  });

  group('staff may ask', () {
    testScreen('light', (tester) async {
      await pumpBook(tester, filter: PhrasebookScreen.filterStaff);
      expect(find.byType(StaffAskCard), findsWidgets);
      expect(find.text('何名様ですか？'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/staff_ask.png'));
    });

    testScreen('dark', (tester) async {
      await pumpBook(tester, filter: PhrasebookScreen.filterStaff, dark: true);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/staff_ask_dark.png'));
    });

    testScreen('tapping a reply opens the right Show card', (tester) async {
      await pumpBook(tester, filter: PhrasebookScreen.filterStaff);
      await tester.enterText(find.byKey(const ValueKey('phrasebook-search')), '袋');
      await tester.pumpAndSettle();
      expect(find.text('袋はご利用ですか？'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('reply-ask-06-1')));
      await tester.pumpAndSettle();
      final card = shownCard(tester);
      expect(card.headline, 'いいえ、大丈夫です。');
      expect(card.caption, contains('Do you need a bag?'));
    });

    testScreen('the allergy reply sends the traveller to choose allergies when none are set', (tester) async {
      await pumpBook(tester, filter: PhrasebookScreen.filterStaff);
      await tester.enterText(find.byKey(const ValueKey('phrasebook-search')), 'allergies');
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('reply-ask-10-1')));
      await tester.pumpAndSettle();
      expect(find.byType(ShowCardScreen), findsNothing);
      expect(find.text('My allergies'), findsOneWidget);
    });
  });

  group('my phrases', () {
    testScreen('add, then delete', (tester) async {
      final env = await pumpBook(tester);
      await tester.tap(find.byKey(const ValueKey('phrasebook-add')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey('editor-ja')), '窓側の席をお願いします。');
      await tester.enterText(find.byKey(const ValueKey('editor-en')), 'A window seat, please.');
      await tester.pumpAndSettle();
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrase_editor.png'));
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();

      expect(find.text('窓側の席をお願いします。'), findsOneWidget);
      var rows = await tester.runAsync(() => env.db.select(env.db.customPhrases).get());
      expect(rows!.single.en, 'A window seat, please.');
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/phrasebook_mine.png'));

      await tester.tap(find.text('窓側の席をお願いします。'));
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Delete phrase'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete'));
      await tester.pumpAndSettle();
      rows = await tester.runAsync(() => env.db.select(env.db.customPhrases).get());
      expect(rows, isEmpty);
      expect(find.text('No phrases of your own yet'), findsOneWidget);
    });

    testScreen('addPhraseFromTalk keeps a Talk line and stars it', (tester) async {
      final env = await TestEnv.create();
      late WidgetRef captured;
      await tester.pumpWidget(
        env.app(
          Consumer(
            builder: (context, ref, _) {
              captured = ref;
              return const SizedBox();
            },
          ),
        ),
      );
      await tester.runAsync(
        () => addPhraseFromTalk(captured, ja: 'おすすめは何ですか？', en: 'What do you recommend?', romaji: 'Osusume wa nan desu ka?'),
      );
      final rows = await tester.runAsync(() => env.db.select(env.db.customPhrases).get());
      expect(rows!.single.ja, 'おすすめは何ですか？');
      expect(rows.single.romaji, 'Osusume wa nan desu ka?');
      final marks = await tester.runAsync(() => env.db.select(env.db.phraseMarks).get());
      expect(marks!.single.phraseId, rows.single.id);
      expect(marks.single.favorite, isTrue);
    });
  });

  group('counters', () {
    testScreen('sheet shows items and people; a tile opens a Show card', (tester) async {
      await pumpBook(tester);
      await tester.tap(find.byKey(const ValueKey('phrasebook-counters')));
      await tester.pumpAndSettle();
      expect(find.byType(CountersSheet), findsOneWidget);
      expect(find.text('一つ'), findsOneWidget);
      expect(find.text('五人'), findsOneWidget);
      expect(find.text('futari'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/counters.png'));

      await tester.tap(find.text('三つ'));
      await tester.pumpAndSettle();
      final card = shownCard(tester);
      expect(card.headline, '三つ');
      expect(card.romaji, 'mittsu');
      expect(card.caption, '3 items');
    });
  });
}
