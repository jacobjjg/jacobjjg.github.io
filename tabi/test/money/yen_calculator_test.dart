import 'package:decimal/decimal.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/util/money.dart';
import 'package:tabi/features/money/yen_calculator.dart';

final _rate = Decimal.parse('152.0');
final _usd = CurrencyMeta.of('USD');
final _standard = Decimal.parse('0.1');
final _reduced = Decimal.parse('0.08');

YenCalculator _typed(String digits, {int homeDecimals = 2}) {
  final c = YenCalculator(homeDecimals: homeDecimals);
  for (final d in digits.split('')) {
    expect(c.digit(d), isTrue, reason: 'digit $d of $digits');
  }
  return c;
}

String _home(YenCalculator c, {Decimal? taxRate, Decimal? fee}) {
  final r = c.result(rate: _rate, taxRate: taxRate, feePercent: fee);
  return derivedText(r, jpyActive: c.jpyActive, home: _usd);
}

void main() {
  group('spec test vectors (152.0 JPY per USD)', () {
    test('¥1,980 -> \$13.03', () {
      final c = _typed('1980');
      expect(c.activeText, '1,980');
      expect(_home(c), '13.03');
    });

    test('¥10,000 -> \$65.79', () {
      expect(_home(_typed('10000')), '65.79');
    });

    test('3万 5千 -> ¥35,000 -> \$230.26', () {
      final c = YenCalculator()
        ..digit('3')
        ..multiply(YenCalculator.man)
        ..digit('5')
        ..multiply(YenCalculator.sen);
      expect(c.expression, '3万 5千');
      expect(c.enteredJpy, 35000);
      expect(c.activeText, '35,000');
      expect(_home(c), '230.26');
    });

    test('¥1,800 +10% -> ¥1,980 -> \$13.03', () {
      final c = _typed('1800')..taxMode = TaxMode.standard;
      final r = c.result(rate: _rate, taxRate: _standard);
      expect(r.jpyExTax, 1800);
      expect(r.jpy, 1980);
      expect(r.homeMinor, 1303);
    });

    test('¥1,800 +reduced 8% -> ¥1,944 -> \$12.79', () {
      final c = _typed('1800')..taxMode = TaxMode.reduced;
      final r = c.result(rate: _rate, taxRate: _reduced);
      expect(r.jpy, 1944);
      expect(r.homeMinor, 1279);
    });

    test('¥1,980 with a 3% card fee -> \$13.42', () {
      final r = _typed('1980').result(rate: _rate, feePercent: Decimal.fromInt(3));
      expect(r.homeMinor, 1303);
      expect(r.homeMinorWithFee, 1342);
    });

    test('\$100 after swap -> ¥15,200', () {
      final c = YenCalculator()..swap(rate: _rate);
      expect(c.jpyActive, isFalse);
      for (final d in ['1', '0', '0']) {
        c.digit(d);
      }
      final r = c.result(rate: _rate);
      expect(r.homeMinor, 10000);
      expect(r.jpy, 15200);
      expect(derivedText(r, jpyActive: false, home: _usd), '15,200');
    });

    test('¥0 or empty shows a dash, never NaN or -0', () {
      final empty = YenCalculator();
      expect(empty.activeText, '0');
      expect(_home(empty), '—');
      expect(empty.result(rate: _rate).homeMinor, 0);
      expect(_home(empty, taxRate: _standard, fee: Decimal.fromInt(3)), '—');
      expect(empty.result(rate: _rate, feePercent: Decimal.fromInt(3)).homeMinorWithFee, isNull);
      // A zero or negative rate must not divide by zero.
      final c = _typed('500');
      expect(c.result(rate: Decimal.zero).homeMinor, 0);
      final home = YenCalculator()..swap(rate: _rate);
      expect(derivedText(home.result(rate: _rate), jpyActive: false, home: _usd), '—');
    });
  });

  group('千 / 万', () {
    test('a multiplier with nothing typed counts as one', () {
      final c = YenCalculator()..multiply(YenCalculator.man);
      expect(c.enteredJpy, 10000);
      expect(c.expression, '1万');
      c.multiply(YenCalculator.sen);
      expect(c.enteredJpy, 11000);
      expect(c.expression, '1万 1千');
    });

    test('digits after a term add to it and show in the expression', () {
      final c = YenCalculator()
        ..digit('3')
        ..multiply(YenCalculator.man)
        ..digit('2')
        ..digit('00');
      expect(c.enteredJpy, 30200);
      expect(c.expression, '3万 200');
      expect(c.activeText, '30,200');
    });

    test('multi-digit terms: 12万 5千 = 125,000', () {
      final c = YenCalculator()
        ..digit('1')
        ..digit('2')
        ..multiply(YenCalculator.man)
        ..digit('5')
        ..multiply(YenCalculator.sen);
      expect(c.enteredJpy, 125000);
      expect(c.expression, '12万 5千');
    });

    test('backspace removes the last digit, then the last term', () {
      final c = YenCalculator()
        ..digit('3')
        ..multiply(YenCalculator.man)
        ..digit('5')
        ..multiply(YenCalculator.sen)
        ..digit('4')
        ..digit('2');
      expect(c.enteredJpy, 35042);
      expect(c.backspace(), isTrue);
      expect(c.enteredJpy, 35004);
      expect(c.backspace(), isTrue);
      expect(c.enteredJpy, 35000);
      expect(c.backspace(), isTrue); // removes 5千
      expect(c.enteredJpy, 30000);
      expect(c.expression, '3万');
      expect(c.backspace(), isTrue); // removes 3万
      expect(c.isEmpty, isTrue);
      expect(c.backspace(), isFalse);
    });

    test('are refused past the maximum and on the home side', () {
      final c = _typed('9999');
      expect(c.multiply(YenCalculator.man), isTrue); // 99,990,000
      expect(c.multiply(YenCalculator.man), isFalse); // +10,000 would pass the cap
      expect(c.enteredJpy, 99990000);
      final big = _typed('10000');
      expect(big.multiply(YenCalculator.man), isFalse);
      expect(big.enteredJpy, 10000);

      final home = YenCalculator()..swap(rate: _rate);
      expect(home.canMultiply, isFalse);
      home.digit('5');
      expect(home.multiply(YenCalculator.sen), isFalse);
      expect(home.enteredHomeMinor, 500);
    });
  });

  group('entry rules', () {
    test('YEN-10: at most ¥99,999,999', () {
      final c = _typed('99999999');
      expect(c.digit('9'), isFalse);
      expect(c.enteredJpy, YenCalculator.maxJpy);
      expect(c.activeText, '99,999,999');
    });

    test('YEN-10: leading zeros collapse', () {
      final c = YenCalculator();
      expect(c.digit('0'), isFalse);
      expect(c.digit('00'), isFalse);
      expect(c.isEmpty, isTrue);
      c
        ..digit('5')
        ..digit('00');
      expect(c.enteredJpy, 500);
    });

    test('"00" adds as many zeros as still fit', () {
      final c = _typed('9999999'); // 7 digits
      expect(c.digit('00'), isTrue);
      expect(c.enteredJpy, 99999990);
    });

    test('no decimal point in yen', () {
      final c = _typed('12');
      expect(c.canDecimal, isFalse);
      expect(c.decimalPoint(), isFalse);
      expect(c.enteredJpy, 12);
    });

    test('home side: one decimal point and at most two decimals', () {
      final c = YenCalculator()..swap(rate: _rate);
      expect(c.canDecimal, isTrue);
      expect(c.decimalPoint(), isTrue);
      expect(c.activeText, '0.');
      expect(c.decimalPoint(), isFalse);
      expect(c.digit('5'), isTrue);
      expect(c.digit('0'), isTrue);
      expect(c.digit('9'), isFalse);
      expect(c.activeText, '0.50');
      expect(c.enteredHomeMinor, 50);
      expect(c.result(rate: _rate).jpy, 76);
    });

    test('home side groups thousands as typed', () {
      final c = YenCalculator()..swap(rate: _rate);
      for (final d in ['1', '2', '3', '4']) {
        c.digit(d);
      }
      c
        ..decimalPoint()
        ..digit('5');
      expect(c.activeText, '1,234.5');
      expect(c.enteredHomeMinor, 123450);
    });

    test('a currency without decimals has no decimal point', () {
      final c = YenCalculator(homeDecimals: 0)..swap(rate: Decimal.parse('0.11'));
      expect(c.canDecimal, isFalse);
      c
        ..digit('9')
        ..digit('00');
      expect(c.enteredHomeMinor, 900);
      expect(c.result(rate: Decimal.parse('0.11')).jpy, 99);
    });

    test('changing the home decimals clears a half-typed home amount', () {
      final c = YenCalculator()..swap(rate: _rate);
      c
        ..digit('1')
        ..decimalPoint()
        ..digit('5');
      c.homeDecimals = 0;
      expect(c.isEmpty, isTrue);
      final yen = _typed('1980')..homeDecimals = 0;
      expect(yen.enteredJpy, 1980);
    });
  });

  group('swap (YEN-01)', () {
    test('keeps the value: ¥1,980 -> \$13.03 -> ¥1,981', () {
      final c = _typed('1980')..swap(rate: _rate);
      expect(c.jpyActive, isFalse);
      expect(c.activeText, '13.03');
      final r = c.result(rate: _rate);
      expect(r.homeMinor, 1303);
      expect(r.jpy, 1981); // 13.03 x 152 = 1980.56, half up
      c.swap(rate: _rate);
      expect(c.jpyActive, isTrue);
      expect(c.enteredJpy, 1981);
    });

    test('folds added tax into the value and returns to Included', () {
      final c = _typed('1800')
        ..taxMode = TaxMode.standard
        ..swap(rate: _rate, taxRate: _standard);
      expect(c.activeText, '13.03');
      expect(c.taxMode, TaxMode.included);
      c.taxMode = TaxMode.standard; // ignored on the home side
      expect(c.taxMode, TaxMode.included);
    });

    test('collapses 千/万 terms', () {
      final c = YenCalculator()
        ..digit('3')
        ..multiply(YenCalculator.man)
        ..swap(rate: _rate);
      expect(c.terms, isEmpty);
      expect(c.activeText, '197.37');
    });
  });

  group('presets (YEN-03)', () {
    test('tap sets, long-press adds', () {
      final c = _typed('120')..setJpy(5000);
      expect(c.enteredJpy, 5000);
      expect(c.addJpy(1000), isTrue);
      expect(c.enteredJpy, 6000);
      expect(c.addJpy(YenCalculator.maxJpy), isFalse);
      expect(c.enteredJpy, 6000);
    });

    test('a preset switches back to yen', () {
      final c = YenCalculator()
        ..swap(rate: _rate)
        ..digit('7')
        ..setJpy(3000);
      expect(c.jpyActive, isTrue);
      expect(c.enteredJpy, 3000);
    });

    test('initial amount (deep link, Price Lens)', () {
      expect(YenCalculator(initialJpy: 1980).enteredJpy, 1980);
      expect(YenCalculator(initialJpy: -5).isEmpty, isTrue);
      expect(YenCalculator(initialJpy: 1 << 40).enteredJpy, YenCalculator.maxJpy);
    });
  });

  group('tax (YEN-04)', () {
    test('tax is floored to whole yen', () {
      // 999 x 1.08 = 1078.92 -> 1,078 (a register drops the fraction).
      final c = _typed('999')..taxMode = TaxMode.reduced;
      expect(c.result(rate: _rate, taxRate: _reduced).jpy, 1078);
    });

    test('Included ignores any rate passed in', () {
      final r = _typed('1800').result(rate: _rate, taxRate: _standard);
      expect(r.jpy, 1800);
      expect(r.jpyExTax, isNull);
    });

    test('percent labels', () {
      expect(taxPercentLabel(Decimal.parse('0.1')), '10');
      expect(taxPercentLabel(Decimal.parse('0.08')), '8');
      expect(taxPercentLabel(Decimal.parse('0.01')), '1');
      expect(taxPercentLabel(Decimal.parse('0.015')), '1.5');
    });
  });

  test('clear empties the entry but keeps the tax choice', () {
    final c = _typed('1800')
      ..taxMode = TaxMode.standard
      ..clear();
    expect(c.isEmpty, isTrue);
    expect(c.taxMode, TaxMode.standard);
  });
}
