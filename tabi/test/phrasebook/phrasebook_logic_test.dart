import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/core/destination/pack.dart';
import 'package:tabi/features/phrasebook/phrasebook_data.dart';
import 'package:tabi/features/phrasebook/phrasebook_logic.dart';
import 'package:tabi/features/phrasebook/staff_ask_card.dart';

import '../support/harness.dart';

void main() {
  late DestinationPack pack;
  setUpAll(() async => pack = await loadTestPack());

  List<String> ids(String query) => [for (final p in searchPhrases(pack.phrases, query)) p.id];

  group('content', () {
    test('phrase ids are unique and every phrase has all three scripts', () {
      final seen = <String>{};
      for (final p in pack.phrases) {
        expect(seen.add(p.id), isTrue, reason: 'duplicate ${p.id}');
        expect(p.ja.trim(), isNotEmpty, reason: p.id);
        expect(p.romaji.trim(), isNotEmpty, reason: p.id);
        expect(p.en.trim(), isNotEmpty, reason: p.id);
      }
      expect(pack.phrases, hasLength(140));
      expect(pack.staffAsks, hasLength(14));
    });

    test('only known blanks are used', () {
      for (final p in pack.phrases) {
        for (final s in openSlots(p)) {
          expect([kSlotPlace, kSlotAllergen, kSlotName], contains(s), reason: p.id);
        }
      }
    });
  });

  group('search', () {
    test('an empty query keeps everything', () {
      expect(searchPhrases(pack.phrases, ''), hasLength(pack.phrases.length));
      expect(searchPhrases(pack.phrases, '   '), hasLength(pack.phrases.length));
    });

    test('English: "toilet" finds the restroom phrase (ess-15)', () {
      expect(ids('toilet'), contains('ess-15'));
      expect(ids('restroom'), contains('ess-15'));
      expect(ids('Toilet'), contains('ess-15'));
    });

    test('English: several words must all match', () {
      expect(ids('english menu'), ['din-05']);
      expect(ids('reservation'), containsAll(['din-02', 'din-03', 'htl-01']));
    });

    test('kanji', () {
      expect(ids('予約'), containsAll(['din-02', 'din-03', 'htl-01']));
      expect(ids('救急車'), isNotEmpty);
      expect(ids('免税'), contains('shp-05'));
    });

    test('kana: katakana and hiragana are interchangeable', () {
      expect(ids('トイレ'), contains('ess-15'));
      expect(ids('といれ'), contains('ess-15'));
      expect(ids('ありがとう'), contains('ess-01'));
    });

    test('kana typed for a phrase written in kanji matches by reading', () {
      expect(ids('よやく'), containsAll(['din-02', 'din-03']));
      expect(ids('めんぜい'), contains('shp-05'));
    });

    test('romaji: macrons, long vowels and spaces do not matter', () {
      expect(ids('toire'), contains('ess-15'));
      expect(ids('arigato'), contains('ess-01'));
      expect(ids('arigatou'), contains('ess-01'));
      expect(ids('Arigatō'), contains('ess-01'));
      expect(ids('toire wa doko'), contains('ess-15'));
      expect(ids('menzei'), contains('shp-05'));
    });

    test('nothing matches nonsense', () {
      expect(ids('zzqqxx'), isEmpty);
      expect(ids('ぬぬぬぬ'), isEmpty);
    });

    test('staff asks are searchable by question and by reply', () {
      final bag = pack.staffAsks.firstWhere((a) => a.id == 'ask-06');
      expect(staffAskMatches(bag, 'bag'), isTrue);
      expect(staffAskMatches(bag, '袋'), isTrue);
      expect(staffAskMatches(bag, 'daijobu'), isTrue);
      expect(staffAskMatches(bag, 'passport'), isFalse);
    });

    test('foldRomaji', () {
      expect(foldRomaji('Tōkyō'), 'tokyo');
      expect(foldRomaji('toukyou'), 'tokyo');
      expect(foldRomaji('Kyūkyū desu.'), 'kyukyudesu');
    });
  });

  group('slots', () {
    test('trn-01 with a Japanese place renders 渋谷駅はどこですか？', () {
      final p = pack.phrase('trn-01')!;
      expect(openSlots(p), [kSlotPlace]);
      final filled = fillPhrase(p, {kSlotPlace: const SlotValue.same('渋谷')});
      expect(filled.ja, '渋谷駅はどこですか？');
      expect(filled.romaji, '渋谷-eki wa doko desu ka?');
      expect(filled.en, 'Where is 渋谷 Station?');
      expect(hasOpenSlots(filled), isFalse);
    });

    test('the allergen blank takes the pack name, a reading and the English', () {
      final shrimp = pack.allergen('shrimp')!;
      final filled = fillPhrase(pack.phrase('alg-03')!, {
        kSlotAllergen: allergenSlot([shrimp]),
      });
      expect(filled.ja, 'これにはえびが入っていますか？');
      expect(filled.romaji, 'Kore ni wa ebi ga haitte imasu ka?');
      expect(filled.en, 'Does this contain shrimp / prawn?');
    });

    test('several allergens are joined', () {
      final v = allergenSlot(allergensFor(pack, ['crab', 'egg', 'not-a-thing']));
      expect(v.ja, '卵、かに');
      expect(v.en, 'egg, crab');
    });

    test('the name blank', () {
      final filled = fillPhrase(pack.phrase('din-03')!, {kSlotName: const SlotValue.same('Alex')});
      expect(filled.ja, '予約しています。Alexです。');
      expect(filled.en, 'I have a reservation. The name is Alex.');
    });

    test('a blank without a value stays open and is drawn as a rule', () {
      final p = pack.phrase('trn-01')!;
      final still = fillPhrase(p, {kSlotName: const SlotValue.same('Alex')});
      expect(hasOpenSlots(still), isTrue);
      expect(blankSlots(still).ja, '＿＿駅はどこですか？');
      expect(blankSlots(still).en, 'Where is ___ Station?');
    });

    test('show card: headline Japanese, romaji, English caption', () {
      final card = phraseShowCard(pack.phrase('ess-15')!);
      expect(card.headline, 'トイレはどこですか？');
      expect(card.romaji, 'Toire wa doko desu ka?');
      expect(card.caption, 'Where is the restroom?');
    });
  });

  group('staff asks', () {
    test('each reply routes to a card with the Japanese reply', () {
      final bag = pack.staffAsks.firstWhere((a) => a.id == 'ask-06');
      expect(bag.ja, '袋はご利用ですか？');
      expect([for (final r in bag.replies) staffReplyCard(bag, r).headline], ['はい、お願いします。', 'いいえ、大丈夫です。']);
      final card = staffReplyCard(bag, bag.replies[1]);
      expect(card.romaji, bag.replies[1].romaji);
      expect(card.caption, contains(bag.replies[1].en));
      expect(card.caption, contains('Do you need a bag?'));
    });

    test('the allergy reply is filled from My allergies', () {
      final ask = pack.staffAsks.firstWhere((a) => a.id == 'ask-10');
      final reply = ask.replies.firstWhere(hasOpenSlots);
      final none = prefillReply(reply, pack, const AppSettings());
      expect(openSlots(none), [kSlotAllergen]);
      final some = prefillReply(
        reply,
        pack,
        const AppSettings().merge({
          'allergies': ['shrimp', 'crab'],
        }),
      );
      expect(some.ja, 'はい、えび、かにアレルギーです。');
      expect(hasOpenSlots(some), isFalse);
    });

    test('the reservation reply uses the traveller name', () {
      final ask = pack.staffAsks.firstWhere((a) => a.id == 'ask-13');
      final reply = ask.replies.firstWhere(hasOpenSlots);
      final filled = prefillReply(reply, pack, const AppSettings().merge({'travellerName': 'Alex'}));
      expect(filled.ja, 'はい、Alexです。');
    });
  });

  group('counters', () {
    test('items and people, one to five, with readings from the pack', () {
      final c = countersOf(pack);
      expect([for (final x in c.items) x.ja], ['一つ', '二つ', '三つ', '四つ', '五つ']);
      expect([for (final x in c.items) x.romaji], ['hitotsu', 'futatsu', 'mittsu', 'yottsu', 'itsutsu']);
      expect([for (final x in c.people) x.ja], ['一人', '二人', '三人', '四人', '五人']);
      expect([for (final x in c.people) x.romaji], ['hitori', 'futari', 'san-nin', 'yo-nin', 'go-nin']);
      expect([for (final x in c.people) x.n], [1, 2, 3, 4, 5]);
    });
  });

  group('store', () {
    test('favourites and usage are kept in PhraseMarks', () async {
      final env = await TestEnv.create();
      addTearDown(env.dispose);
      final store = PhrasebookStore(env.db, () => env.now);

      await store.setFavourite('ess-15', favourite: true);
      await store.markUsed('ess-15');
      await store.markUsed('ess-15');
      var mark = (await env.db.select(env.db.phraseMarks).get()).single;
      expect(mark.phraseId, 'ess-15');
      expect(mark.favorite, isTrue);
      expect(mark.usedCount, 2);
      expect(mark.lastUsedAt, isNotNull);

      await store.setFavourite('ess-15', favourite: false);
      mark = (await env.db.select(env.db.phraseMarks).get()).single;
      expect(mark.favorite, isFalse);
      expect(mark.usedCount, 2, reason: 'un-starring keeps the usage count');
    });

    test('my phrases: add, edit, delete', () async {
      final env = await TestEnv.create();
      addTearDown(env.dispose);
      final store = PhrasebookStore(env.db, () => env.now);

      final id = await store.addCustom(ja: ' おすすめはなんですか ', en: 'What do you recommend?');
      var rows = await env.db.select(env.db.customPhrases).get();
      expect(rows.single.ja, 'おすすめはなんですか');
      expect(rows.single.romaji, isNotEmpty, reason: 'kana-only Japanese gets a reading');
      expect(
        await store.addCustom(ja: 'おすすめはなんですか', en: 'again'),
        id,
        reason: 'no duplicates',
      );
      expect(await env.db.select(env.db.customPhrases).get(), hasLength(1));

      await store.updateCustom(
        id,
        ja: '窓側の席をお願いします',
        en: 'A window seat, please.',
        romaji: 'Madogawa no seki o onegai shimasu',
      );
      rows = await env.db.select(env.db.customPhrases).get();
      expect(rows.single.en, 'A window seat, please.');
      expect(customToPhrase(rows.single).cat, PhrasebookStore.customCategory);

      await store.setFavourite(id, favourite: true);
      await store.deleteCustom(id);
      expect(await env.db.select(env.db.customPhrases).get(), isEmpty);
      expect(await env.db.select(env.db.phraseMarks).get(), isEmpty);
    });
  });
}
