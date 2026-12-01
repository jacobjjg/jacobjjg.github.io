import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/design/show_card.dart';
import 'package:tabi/features/safety/allergy_card.dart';
import 'package:tabi/features/safety/allergy_settings_screen.dart';
import 'package:tabi/features/safety/medical_card_screen.dart';
import 'package:tabi/features/safety/safety_links.dart';
import 'package:tabi/features/safety/sos_sheet.dart';

import '../phrasebook/routed_app.dart';
import '../support/harness.dart';

const _medical = {
  'name': 'Alex Morgan',
  'bloodType': 'A+',
  'allergies': 'Penicillin',
  'medications': 'Salbutamol inhaler, 100 mcg as needed',
  'conditions': 'Asthma',
  'insurer': 'Globe Cover',
  'policyNumber': 'GC-123456',
  'insurerPhone': '+1 555 0100',
  'embassyPhone': '+81 3 5555 0100',
  'emergencyContact': 'Sam Morgan +1 555 0199',
};

void main() {
  group('SOS sheet', () {
    Future<(TestEnv, OpenerSpy)> openSos(
      WidgetTester tester, {
      bool dark = false,
      double textScale = 1,
      Size size = const Size(390, 844),
      Map<String, dynamic>? settings,
      ({double lat, double lng})? fix = (lat: 35.6595, lng: 139.70056),
      bool callsWork = true,
    }) async {
      await phoneSurface(tester, size: size);
      final env = await TestEnv.create(settings: settings);
      final opener = OpenerSpy(succeed: callsWork);
      await tester.pumpWidget(
        routedApp(
          env,
          const Launcher(onTap: showSosSheet),
          dark: dark,
          textScale: textScale,
          extra: [opener.override, whereAmIOverride(fix)],
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.byType(SosSheet), findsOneWidget);
      return (env, opener);
    }

    Future<void> reveal(WidgetTester tester, Finder finder) async {
      await tester.scrollUntilVisible(finder, 200, scrollable: find.byType(Scrollable).last);
      await tester.pumpAndSettle();
    }

    testScreen('light', (tester) async {
      await openSos(tester);
      expect(find.text('110'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_sheet.png'));
    });

    testScreen('dark', (tester) async {
      await openSos(tester, dark: true);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_sheet_dark.png'));
    });

    testScreen('text scale 1.5', (tester) async {
      await openSos(tester, textScale: 1.5);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_sheet_scale15.png'));
    });

    testScreen('whole sheet on a tall surface: verified entries only', (tester) async {
      final (env, _) = await openSos(tester, size: const Size(390, 4200));
      for (final e in env.pack.emergency) {
        final card = find.byKey(ValueKey('sos-service-${e.id}'));
        expect(card, e.showable ? findsOneWidget : findsNothing, reason: e.id);
      }
      expect(find.text('0570-000-911'), findsNothing);
      expect(find.textContaining('Japan Helpline'), findsNothing);
      expect(find.text('Dial 119.'), findsOneWidget);
      expect(find.text('May not work with foreign SIMs.'), findsOneWidget);
      expect(find.text('Last verified 2026-12-01 from official Japanese sources'), findsOneWidget);
      expect(find.textContaining('is not an emergency service'), findsOneWidget);
      expect(find.textContaining('Follow official alerts'), findsOneWidget);
      for (final link in env.pack.emergencyLinks) {
        expect(find.text(link.label), findsOneWidget);
      }
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_sheet_full.png'));
    });

    testScreen('whole sheet, dark, text scale 1.5', (tester) async {
      await openSos(tester, size: const Size(390, 6400), dark: true, textScale: 1.5);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_sheet_full_dark_scale15.png'));
    });

    testScreen('nothing is dialled until Call is pressed; Call hands over the tel URI', (tester) async {
      final (_, opener) = await openSos(tester);
      expect(opener.opened, isEmpty);
      await tester.tap(find.byKey(const ValueKey('sos-call-police')));
      await tester.pumpAndSettle();
      expect(opener.opened.single.toString(), 'tel:110');

      await reveal(tester, find.byKey(const ValueKey('sos-call-fire_ambulance')));
      await tester.tap(find.byKey(const ValueKey('sos-call-fire_ambulance')));
      await tester.pumpAndSettle();
      expect(opener.opened.last.toString(), 'tel:119');
    });

    testScreen('#9110 is dialled as %239110', (tester) async {
      final (_, opener) = await openSos(tester, size: const Size(390, 4200));
      await tester.tap(find.byKey(const ValueKey('sos-call-police_nonemergency')));
      await tester.pumpAndSettle();
      expect(opener.opened.single.toString(), 'tel:%239110');
    });

    testScreen('a call that cannot start says so and shows the number', (tester) async {
      await openSos(tester, callsWork: false);
      await tester.tap(find.byKey(const ValueKey('sos-call-police')));
      await tester.pumpAndSettle();
      expect(find.textContaining('Dial 110 on the keypad'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_call_failed.png'));
    });

    testScreen('Say this opens a Show card', (tester) async {
      await openSos(tester);
      await tester.tap(find.text('事故です。'));
      await tester.pumpAndSettle();
      final card = shownCard(tester);
      expect(card.headline, '事故です。');
      expect(card.romaji, 'Jiko desu.');
      expect(card.caption, "It's an accident.");
    });

    testScreen('Where am I: coordinates, map link and a card to ask a passer-by', (tester) async {
      final (_, opener) = await openSos(tester);
      await tester.tap(find.byKey(const ValueKey('sos-where')));
      await tester.pumpAndSettle();
      expect(find.text('35.65950, 139.70056'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_where.png'));

      await tester.tap(find.byKey(const ValueKey('sos-where-maps')));
      await tester.pumpAndSettle();
      expect(
        opener.opened.single.toString(),
        'https://www.google.com/maps/search/?api=1&query=35.659500,139.700560',
      );

      await tester.tap(find.byKey(const ValueKey('sos-where-show')));
      await tester.pumpAndSettle();
      expect(shownCard(tester).headline, 'ここはどこですか？');
    });

    testScreen('Where am I without a fix stays calm and still offers the card', (tester) async {
      await openSos(tester, fix: null);
      await tester.tap(find.byKey(const ValueKey('sos-where')));
      await tester.pumpAndSettle();
      expect(find.textContaining("Can't get your location"), findsOneWidget);
      expect(find.byKey(const ValueKey('sos-where-show')), findsOneWidget);
      expect(find.byKey(const ValueKey('sos-where-maps')), findsNothing);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sos_where_unavailable.png'));
    });

    testScreen('Medical card and Allergy card buttons', (tester) async {
      await openSos(
        tester,
        settings: {
          'allergies': ['shrimp'],
        },
      );
      await tester.tap(find.byKey(const ValueKey('sos-allergy')));
      await tester.pumpAndSettle();
      expect(shownCard(tester).headline, contains('えび'));
      await tester.tap(find.bySemanticsLabel('Close'));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const ValueKey('sos-medical')));
      await tester.pumpAndSettle();
      expect(find.byType(MedicalCardScreen), findsOneWidget);
    });

    testScreen('an official link opens through the launcher', (tester) async {
      final (env, opener) = await openSos(tester, size: const Size(390, 4200));
      final link = env.pack.emergencyLinks.first;
      await tester.tap(find.text(link.label));
      await tester.pumpAndSettle();
      expect(opener.opened.single.toString(), link.url);
    });
  });

  group('allergy settings', () {
    Future<TestEnv> pumpAllergies(WidgetTester tester, {bool dark = false, Map<String, dynamic>? settings}) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: settings);
      await tester.pumpWidget(routedApp(env, const AllergySettingsScreen(), dark: dark));
      await tester.pumpAndSettle();
      return env;
    }

    const chosen = {
      'allergies': ['egg', 'shrimp', 'crab'],
      'dietFlags': ['no_pork'],
      'allergySevere': true,
    };

    testScreen('light', (tester) async {
      await pumpAllergies(tester, settings: chosen);
      expect(find.textContaining('DRAFT list: confirm with staff'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/allergy_settings.png'));
    });

    testScreen('dark', (tester) async {
      await pumpAllergies(tester, settings: chosen, dark: true);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/allergy_settings_dark.png'));
    });

    testScreen('nothing chosen', (tester) async {
      await pumpAllergies(tester);
      expect(find.text('Choose something to make a card'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/allergy_settings_empty.png'));
    });

    testScreen('choices are stored in settings', (tester) async {
      final env = await pumpAllergies(tester);
      await tester.tap(find.byKey(const ValueKey('allergen-egg')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('allergen-shrimp')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('allergen-egg')));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();
      await tester.drag(find.byType(ListView), const Offset(0, -900));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('diet-vegan')));
      await tester.pumpAndSettle();

      final saved = jsonDecode(env.prefs.getString('settings_v1')!) as Map<String, dynamic>;
      expect(saved['allergies'], ['shrimp']);
      expect(saved['dietFlags'], ['vegan']);
      expect(saved['allergySevere'], isFalse);
    });

    testScreen('the card for three allergens, severe', (tester) async {
      final env = await pumpAllergies(tester, settings: chosen);
      await tester.tap(find.text('Show allergy card'));
      await tester.pumpAndSettle();
      final card = shownCard(tester);
      for (final id in ['egg', 'shrimp', 'crab']) {
        expect(card.headline, contains(env.pack.allergen(id)!.ja));
      }
      expect(allergyCardSentences(card), contains(env.pack.phrase('alg-05')!.ja));
      expect(allergyCardSentences(card), contains(env.pack.phrase('alg-07')!.ja));
      await expectLater(find.byType(ShowCardScreen), matchesGoldenFile('goldens/allergy_card.png'));
    });

    testScreen('the card for one allergen, mild', (tester) async {
      await pumpAllergies(
        tester,
        settings: {
          'allergies': ['buckwheat'],
          'allergySevere': false,
        },
      );
      await tester.tap(find.text('Show allergy card'));
      await tester.pumpAndSettle();
      await expectLater(find.byType(ShowCardScreen), matchesGoldenFile('goldens/allergy_card_mild.png'));
    });

    testScreen('the card stays inside a small phone with many choices', (tester) async {
      await phoneSurface(tester, size: const Size(375, 667));
      final env = await TestEnv.create(
        settings: {
          'allergies': ['egg', 'milk', 'wheat', 'buckwheat', 'peanut', 'shrimp', 'crab', 'walnut'],
          'dietFlags': ['no_pork', 'no_beef', 'no_alcohol', 'no_fish_stock', 'vegan'],
          'allergySevere': true,
        },
      );
      await tester.pumpWidget(
        routedApp(
          env,
          Consumer(
            builder: (context, ref, _) => Launcher(onTap: (c) => openAllergyCard(c, ref)),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await expectLater(find.byType(ShowCardScreen), matchesGoldenFile('goldens/allergy_card_many_small.png'));
    });

    for (final size in const [Size(375, 667), Size(390, 844)]) {
      for (final scale in const [1.0, 1.3, 2.0]) {
        testScreen('the card never overflows: ${size.width.toInt()}x${size.height.toInt()} at text scale $scale', (
          tester,
        ) async {
          await phoneSurface(tester, size: size);
          for (final choice in const [
            {
              'allergies': ['egg', 'shrimp', 'crab'],
              'dietFlags': ['no_pork'],
            },
            {
              'allergies': ['egg', 'milk', 'wheat', 'buckwheat', 'peanut', 'shrimp', 'crab', 'walnut'],
              'dietFlags': ['no_alcohol', 'no_fish_stock', 'vegan'],
            },
          ]) {
            final env = await TestEnv.create(settings: choice);
            await tester.pumpWidget(
              routedApp(
                env,
                Consumer(builder: (context, ref, _) => Launcher(onTap: (c) => openAllergyCard(c, ref))),
                textScale: scale,
              ),
            );
            await tester.tap(find.text('open'));
            await tester.pumpAndSettle();
            expect(find.byType(ShowCardScreen), findsOneWidget);
            expect(tester.takeException(), isNull, reason: '$choice');
            await tester.pumpWidget(const SizedBox());
            await tester.pump(const Duration(seconds: 1));
          }
        });
      }
    }

    testScreen('openAllergySettings pushes the screen', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await tester.pumpWidget(routedApp(env, const Launcher(onTap: openAllergySettings)));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.byType(AllergySettingsScreen), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Back'));
      await tester.pumpAndSettle();
      expect(find.byType(AllergySettingsScreen), findsNothing);
    });
  });

  group('medical card', () {
    Future<TestEnv> pumpMedical(WidgetTester tester, {bool dark = false, Map<String, dynamic>? settings}) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: settings);
      await tester.pumpWidget(routedApp(env, const Launcher(onTap: openMedicalCard), dark: dark));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.byType(MedicalCardScreen), findsOneWidget);
      return env;
    }

    testScreen('light', (tester) async {
      await pumpMedical(tester, settings: {'medicalCard': _medical});
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/medical_card.png'));
    });

    testScreen('dark', (tester) async {
      await pumpMedical(tester, settings: {'medicalCard': _medical}, dark: true);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/medical_card_dark.png'));
    });

    testScreen('empty, with fallbacks from settings', (tester) async {
      await pumpMedical(
        tester,
        settings: {
          'travellerName': 'Alex',
          'allergies': ['shrimp', 'egg'],
        },
      );
      expect(find.textContaining('the card uses My allergies: Egg, Shrimp / prawn'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/medical_card_empty.png'));
    });

    testScreen('typing saves to settings.medicalCard', (tester) async {
      final env = await pumpMedical(tester);
      expect(find.text('Fill in a field to make the card'), findsOneWidget);
      await tester.enterText(find.byKey(const ValueKey('medical-name')), 'Alex Morgan');
      await tester.enterText(find.byKey(const ValueKey('medical-bloodType')), 'A+');
      await tester.pumpAndSettle();
      final saved = jsonDecode(env.prefs.getString('settings_v1')!) as Map<String, dynamic>;
      expect(saved['medicalCard'], {'name': 'Alex Morgan', 'bloodType': 'A+'});
      expect(find.text('Show card'), findsOneWidget);
    });

    testScreen('Show produces the card with Japanese labels', (tester) async {
      await pumpMedical(tester, settings: {'medicalCard': _medical});
      await tester.tap(find.text('Show card'));
      await tester.pumpAndSettle();
      final card = shownCard(tester);
      for (final label in ['氏名', '血液型', 'アレルギー', '服用中の薬', '持病', '保険会社', '緊急連絡先']) {
        expect(card.headline, contains('$label：'));
      }
      expect(card.headline, contains('氏名：Alex Morgan'));
      await expectLater(find.byType(ShowCardScreen), matchesGoldenFile('goldens/medical_show_card.png'));
    });
  });
}
