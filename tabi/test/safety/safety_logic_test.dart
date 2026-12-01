import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/core/destination/pack.dart';
import 'package:tabi/features/safety/allergy_card.dart';
import 'package:tabi/features/safety/medical_card_screen.dart';
import 'package:tabi/features/safety/sos_logic.dart';

import '../support/harness.dart';

void main() {
  late DestinationPack pack;
  setUpAll(() async => pack = await loadTestPack());

  AppSettings settings(Map<String, dynamic> patch) => const AppSettings().merge(patch);

  group('allergy card', () {
    test('severe, one allergen: life-threatening line, alternates, dishes, utensils', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['shrimp'],
          'allergySevere': true,
        }),
      );
      expect(card.headline, '私はえび（海老、エビ）アレルギーです。少量でも命に関わります。');
      expect(card.lines, ['えびが入っていない料理を教えてください。', '調理器具も別にしてもらえますか？']);
      expect(card.caption, contains('Severe allergy: shrimp / prawn.'));
      expect(card.caption, contains(kAllergyCardFooter));
      expect(card.locale, 'ja-JP');
    });

    test('mild: plain statement, no life-threatening line, no utensils line', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['shrimp'],
          'allergySevere': false,
        }),
      );
      expect(card.headline, '私はえび（海老、エビ）アレルギーです。');
      expect(card.headline, isNot(contains('命')));
      expect(card.lines, ['えびが入っていない料理を教えてください。']);
      expect(card.caption, contains('Allergy: shrimp / prawn.'));
    });

    test('three allergens, severe: each named with its other spellings, in pack order', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['crab', 'egg', 'shrimp'],
          'allergySevere': true,
        }),
      );
      expect(card.headline, '私は卵（玉子、たまご、エッグ、卵黄、卵白）、えび（海老、エビ）、かに（蟹、カニ）アレルギーです。少量でも命に関わります。');
      expect(card.lines, ['卵、えび、かにが入っていない料理を教えてください。', '調理器具も別にしてもらえますか？']);
      expect(card.caption, contains('Severe allergy: egg, shrimp / prawn, crab.'));
    });

    test('three allergens, mild', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['crab', 'egg', 'shrimp'],
          'allergySevere': false,
        }),
      );
      expect(card.headline, '私は卵（玉子、たまご、エッグ、卵黄、卵白）、えび（海老、エビ）、かに（蟹、カニ）アレルギーです。');
      expect(card.lines, ['卵、えび、かにが入っていない料理を教えてください。']);
    });

    test('an allergen without alternates has no brackets', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['almond'],
          'allergySevere': false,
        }),
      );
      expect(card.headline, '私はアーモンドアレルギーです。');
    });

    test('many allergens: every name stays, other spellings give way to larger text', () {
      final ids = ['egg', 'milk', 'wheat', 'shrimp', 'crab'];
      final card = buildAllergyCard(pack, settings({'allergies': ids, 'allergySevere': true}));
      expect(card.headline, '私は卵、乳、小麦、えび、かにアレルギーです。少量でも命に関わります。');
      expect(card.caption, contains('Other spellings are left off'));
      expect(card.caption, contains(kAllergyCardFooter));
      final few = buildAllergyCard(
        pack,
        settings({
          'allergies': ['egg', 'shrimp', 'crab'],
          'allergySevere': true,
        }),
      );
      expect(few.caption, isNot(contains('Other spellings')));
    });

    test('lines that do not fit move up into the auto-fitting headline, in order', () {
      final many = settings({
        'allergies': ['egg', 'milk', 'wheat', 'buckwheat', 'peanut', 'shrimp', 'crab', 'walnut'],
        'dietFlags': ['no_pork', 'no_alcohol', 'no_fish_stock'],
        'allergySevere': true,
      });
      final roomy = buildAllergyCard(pack, many, maxLineRows: 12);
      final tight = buildAllergyCard(pack, many, maxLineRows: 4);
      final none = buildAllergyCard(pack, many, maxLineRows: 0);
      expect(roomy.headline.split('\n'), hasLength(1));
      expect(tight.lines.length, lessThan(roomy.lines.length));
      expect(tight.lines.last, pack.phrase('alg-06')!.ja);
      expect(none.lines, isEmpty);
      for (final card in [tight, none]) {
        expect(allergyCardSentences(card), allergyCardSentences(roomy), reason: 'same sentences, same order');
        expect(card.spoken, roomy.spoken);
      }
      final sentences = allergyCardSentences(roomy);
      expect(sentences.first, startsWith('私は卵、乳、小麦、そば、落花生、えび、かに、くるみアレルギーです。'));
      expect(sentences, contains(pack.phrase('alg-05')!.ja));
      expect(sentences, contains(pack.phrase('alg-07')!.ja));
    });

    test('room for lines follows the screen and the text size', () {
      MediaQueryData media(double h, {double scale = 1}) =>
          MediaQueryData(size: Size(390, h), textScaler: TextScaler.linear(scale));
      expect(allergyCardLineRows(media(844)), greaterThanOrEqualTo(7));
      expect(allergyCardLineRows(media(667)), lessThan(allergyCardLineRows(media(844))));
      expect(allergyCardLineRows(media(844, scale: 2)), lessThan(allergyCardLineRows(media(844))));
      expect(allergyCardLineRows(media(300)), 0);
    });

    test('the spoken text leaves out the bracketed spellings', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['shrimp'],
          'allergySevere': true,
        }),
      );
      expect(card.spoken, startsWith('私はえびアレルギーです。'));
      expect(card.spoken, isNot(contains('（')));
    });

    test('diet flags add their lines after the allergy lines', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'allergies': ['shrimp'],
          'allergySevere': false,
          'dietFlags': ['no_alcohol', 'no_pork'],
        }),
      );
      expect(card.lines, ['えびが入っていない料理を教えてください。', pack.phrase('alg-07')!.ja, pack.phrase('alg-08')!.ja]);
      expect(card.caption, contains('Diet: no pork, no alcohol.'));
    });

    test('diet only: vegetarian leads; its "no meat" line covers pork and beef', () {
      final card = buildAllergyCard(
        pack,
        settings({
          'dietFlags': ['no_pork', 'no_beef', 'vegetarian', 'no_alcohol'],
        }),
      );
      expect(card.headline, pack.phrase('alg-09')!.ja);
      expect(card.lines, [pack.phrase('alg-08')!.ja]);
      expect(card.caption, isNot(contains('allergy')));
    });

    test('vegan replaces vegetarian; fish stock and beef use pack templates', () {
      final vegan = buildAllergyCard(
        pack,
        settings({
          'dietFlags': ['vegetarian', 'vegan', 'no_fish_stock'],
        }),
      );
      expect(vegan.headline, pack.phrase('alg-10')!.ja);
      expect(vegan.lines, [pack.phrase('alg-06')!.ja]);

      final beef = buildAllergyCard(
        pack,
        settings({
          'dietFlags': ['no_beef'],
        }),
      );
      expect(beef.headline, 'これには牛肉が入っていますか？');
    });

    test('unknown ids are ignored; nothing chosen means no card', () {
      expect(
        hasAllergyCard(
          pack,
          settings({
            'allergies': ['unobtainium'],
          }),
        ),
        isFalse,
      );
      expect(hasAllergyCard(pack, const AppSettings()), isFalse);
      expect(
        hasAllergyCard(
          pack,
          settings({
            'dietFlags': ['vegan'],
          }),
        ),
        isTrue,
      );
      expect(buildAllergyCard(pack, const AppSettings()).lines, isEmpty);
    });

    test('every allergen has a Japanese name', () {
      for (final a in [...pack.allergens, ...pack.dietFlags]) {
        expect(a.ja.trim(), isNotEmpty, reason: a.id);
        expect(a.en.trim(), isNotEmpty, reason: a.id);
      }
    });
  });

  group('SOS list', () {
    test('only verified, sourced entries; the unverified helpline is absent', () {
      final ids = [for (final e in sosServices(pack)) e.id];
      expect(ids, isNot(contains('japan_helpline')));
      expect(ids, isNot(contains('tokyo_lost_property')));
      for (final e in sosServices(pack)) {
        expect(e.verified, isTrue, reason: e.id);
        expect(e.sources, isNotEmpty, reason: e.id);
        expect(e.verifiedOn, isNotNull, reason: e.id);
      }
      // The pack does carry it, so the filter is what hides it.
      expect(pack.emergency.map((e) => e.id), contains('japan_helpline'));
    });

    test('emergency numbers first, information lines last', () {
      final list = sosServices(pack);
      expect([for (final e in list.take(3)) e.number], ['110', '119', '118']);
      final tiers = [for (final e in list) e.tier];
      expect(tiers.lastIndexOf('primary'), lessThan(tiers.indexOf('info')));
      expect(list.last.id, 'jnto_tic');
    });

    test('tel URIs', () {
      String tel(String id) => telUri(pack.emergency.firstWhere((e) => e.id == id)).toString();
      expect(tel('police'), 'tel:110');
      expect(tel('fire_ambulance'), 'tel:119');
      expect(tel('coast_guard'), 'tel:118');
      expect(tel('visitor_hotline'), 'tel:+81-50-3816-2787');
      expect(tel('police_nonemergency'), 'tel:%239110');
      expect(tel('tokyo_himawari'), 'tel:+81-3-5285-8181');
    });

    test('the tel builder encodes # and strips noise', () {
      expect(telUriFor('#9110').toString(), 'tel:%239110');
      expect(telUriFor('tel:%239110').toString(), 'tel:%239110');
      expect(telUriFor('tel:#9110').toString(), 'tel:%239110');
      expect(telUriFor('050-3816-2787').toString(), 'tel:050-3816-2787');
      expect(telUriFor(' +81 (50) 3816 2787 ').toString(), 'tel:+815038162787');
      expect(telUriFor('110').scheme, 'tel');
    });

    test('#9110 carries the foreign SIM warning; three-digit numbers are emergencies', () {
      final byId = {for (final e in pack.emergency) e.id: e};
      expect(mayFailOnForeignSim(byId['police_nonemergency']!), isTrue);
      expect(mayFailOnForeignSim(byId['police']!), isFalse);
      expect(isEmergencyNumber(byId['fire_ambulance']!), isTrue);
      expect(isEmergencyNumber(byId['visitor_hotline']!), isFalse);
    });

    test('notes shown to the traveller leave out remarks meant for editors', () {
      final byId = {for (final e in pack.emergency) e.id: e};
      final notes = publicNotes(byId['police_nonemergency']!)!;
      expect(notes, contains('Tokyo alternative: 03-3501-0110.'));
      expect(notes, isNot(contains('do not display')));
      expect(publicNotes(byId['police']!), byId['police']!.notes);
      expect(hoursLabel(byId['police']!), 'Hours: 24 h');
    });

    test('the ambulance entry carries its script and say-this lines', () {
      final amb = sosServices(pack).firstWhere((e) => e.id == 'fire_ambulance');
      expect(amb.script, hasLength(6));
      expect(amb.script.first, 'Dial 119.');
      expect(amb.sayThis.first.ja, '救急です。');
    });

    test('footer date is the latest verification date', () {
      expect(lastVerifiedOn(pack), '2026-12-01');
      expect(verifiedFooter(pack), 'Last verified 2026-12-01 from official Japanese sources');
    });

    test('Google Maps link and coordinate text', () {
      expect(
        googleMapsUri(35.6595, 139.70056).toString(),
        'https://www.google.com/maps/search/?api=1&query=35.659500,139.700560',
      );
      expect(formatCoords(35.6595, 139.70056), '35.65950, 139.70056');
    });

    test('earthquake guidance and disclaimer are the reviewed text', () {
      expect(kQuakePoints, hasLength(8));
      expect(kQuakePoints.join(' '), contains('higher ground immediately'));
      expect(kQuakePoints.join(' '), contains('never step onto the tracks'));
      expect(kSosDisclaimer, contains('is not an emergency service'));
      expect(kSosDisclaimer, contains('In an emergency call first.'));
      expect(kSosDisclaimer, contains('Machine translation can be wrong.'));
    });
  });

  group('medical card', () {
    test('Japanese labels, then the traveller text', () {
      final card = buildMedicalCard(
        pack,
        settings({
          'medicalCard': {
            'name': 'Alex Morgan',
            'bloodType': 'A+',
            'allergies': 'Penicillin',
            'medications': 'Salbutamol 100 mcg',
            'conditions': 'Asthma',
            'insurer': 'Globe Cover',
            'policyNumber': 'GC-123456',
            'insurerPhone': '+1 555 0100',
            'embassyPhone': '+81 3 5555 0100',
            'emergencyContact': 'Sam Morgan +1 555 0199',
          },
        }),
      )!;
      expect(card.headline.split('\n'), [
        '氏名：Alex Morgan',
        '血液型：A+',
        'アレルギー：Penicillin',
        '服用中の薬：Salbutamol 100 mcg',
        '持病：Asthma',
        '保険会社：Globe Cover / GC-123456 / +1 555 0100',
        '緊急連絡先：Sam Morgan +1 555 0199',
      ]);
      expect(card.caption, contains('Embassy: +81 3 5555 0100'));
    });

    test('blank fields are left out; name and allergies fall back to settings', () {
      final card = buildMedicalCard(
        pack,
        settings({
          'travellerName': 'Alex',
          'allergies': ['shrimp'],
          'medicalCard': {'bloodType': 'O-'},
        }),
      )!;
      expect(card.headline.split('\n'), ['氏名：Alex', '血液型：O-', 'アレルギー：えび (Shrimp / prawn)']);
    });

    test('nothing entered means no card', () {
      expect(buildMedicalCard(pack, const AppSettings()), isNull);
    });
  });
}
