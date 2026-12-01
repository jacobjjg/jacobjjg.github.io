import 'package:decimal/decimal.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/design/tokens.dart';
import 'package:tabi/core/util/money.dart';
import 'package:tabi/core/util/text_utils.dart';

import 'support/harness.dart';

double _lum(Color c) {
  double ch(double v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055).pow(2.4);
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

extension on double {
  double pow(double e) => _pow(this, e);
}

double _pow(double b, double e) => b <= 0 ? 0 : _exp(e * _ln(b));
double _exp(double x) {
  var sum = 1.0, term = 1.0;
  for (var i = 1; i < 40; i++) {
    term *= x / i;
    sum += term;
  }
  return sum;
}

double _ln(double x) {
  // ln via atanh series, fine for 0 < x <= 1.
  final y = (x - 1) / (x + 1);
  var sum = 0.0, term = y;
  for (var i = 1; i < 200; i += 2) {
    sum += term / i;
    term *= y * y;
  }
  return 2 * sum;
}

double contrast(Color a, Color b) {
  final la = _lum(a), lb = _lum(b);
  final hi = la > lb ? la : lb, lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

void main() {
  group('tokens', () {
    for (final t in [TabiTokens.day, TabiTokens.night]) {
      test('text contrast meets WCAG AA (${t.brightness.name})', () {
        expect(contrast(t.ink, t.bg), greaterThanOrEqualTo(4.5));
        expect(contrast(t.ink, t.surface), greaterThanOrEqualTo(4.5));
        expect(contrast(t.ink2, t.bg), greaterThanOrEqualTo(4.5));
        expect(contrast(t.onPrimary, t.primary), greaterThanOrEqualTo(4.5));
        expect(contrast(t.showCardInk, t.showCard), greaterThanOrEqualTo(7));
        expect(contrast(t.bad, t.bg), greaterThanOrEqualTo(4.5));
        expect(contrast(t.good, t.bg), greaterThanOrEqualTo(4.5));
        expect(contrast(t.warn, t.bg), greaterThanOrEqualTo(4.5));
        for (final s in TabiSection.values) {
          expect(contrast(t.onRoundel, t.roundel(s)), greaterThanOrEqualTo(4.5), reason: s.name);
        }
      });
    }
  });

  group('money', () {
    final rate = Decimal.parse('152.0');
    test('plan test vectors', () {
      expect(Fx.jpyToHomeMinor(1980, rate, 2), 1303);
      expect(Fx.jpyToHomeMinor(10000, rate, 2), 6579);
      expect(Fx.jpyToHomeMinor(35000, rate, 2), 23026);
      expect(Fx.addTax(1800, Decimal.parse('0.10')), 1980);
      expect(Fx.addTax(1800, Decimal.parse('0.08')), 1944);
      expect(Fx.jpyToHomeMinor(1944, rate, 2), 1279);
      expect(Fx.jpyToHomeMinor(1980, rate, 2, feePercent: Decimal.parse('3')), 1342);
      expect(Fx.homeMinorToJpy(10000, rate, 2), 15200);
      expect(Fx.jpyToHomeMinor(0, rate, 2), 0);
    });
    test('formatting', () {
      expect(CurrencyMeta.of('USD').format(1303), r'$13.03');
      expect(CurrencyMeta.of('KRW').format(18500), '₩18,500');
      expect(formatYen(35000), '¥35,000');
    });
  });

  group('text', () {
    test('script detection', () {
      expect(hasJapanese('駅はどこですか'), isTrue);
      expect(hasJapanese('Where is the station?'), isFalse);
      expect(isKanaOnly('ありがとう'), isTrue);
      expect(isKanaOnly('駅はどこ'), isFalse);
    });
    test('width folding and similarity', () {
      expect(foldWidth('１，９８０円'), '1,980円');
      expect(similarity('abc', 'abc'), 1);
      expect(similarity('kitten', 'sitting'), closeTo(0.571, 0.01));
    });
  });

  test('settings round-trip', () {
    final s = const AppSettings().merge({
      'dailyCapUsd': 10,
      'talkMode': 'hold',
      'allergies': ['shrimp'],
    });
    final back = AppSettings.fromJson(s.toJson());
    expect(back.talkMode, TalkMode.hold);
    expect(back.allergies, ['shrimp']);
    expect(back.dailyCapUsd, 10);
  });

  test('pack loads with verified-only SOS entries', () async {
    final pack = await loadTestPack();
    expect(pack.phrases.length, 140);
    expect(pack.staffAsks.length, 14);
    final shown = pack.emergency.where((e) => e.showable).map((e) => e.id);
    expect(shown, containsAll(['police', 'fire_ambulance', 'visitor_hotline']));
    expect(shown, isNot(contains('japan_helpline')));
    expect(pack.taxFree.minimumExTaxJpy, 5000);
    expect(pack.taxFree.deadlineDays, 90);
  });

  test('database opens, seeds lists and wipes', () async {
    final db = memoryDb();
    expect((await db.select(db.placeLists).get()).length, AppDatabase.systemLists.length);
    await db
        .into(db.places)
        .insert(PlacesCompanion.insert(id: 'p1', userTitle: 'Ichiran', createdAt: DateTime.utc(2027)));
    await db.wipe();
    expect(await db.select(db.places).get(), isEmpty);
    expect((await db.select(db.placeLists).get()).length, AppDatabase.systemLists.length);
    await db.close();
  });
}
