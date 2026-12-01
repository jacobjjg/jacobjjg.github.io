import 'package:decimal/decimal.dart';

import 'text_utils.dart';

/// Display facts for the currencies a traveller is likely to have at home.
class CurrencyMeta {
  const CurrencyMeta(this.code, this.symbol, this.decimals);
  final String code;
  final String symbol;
  final int decimals;

  static const all = <String, CurrencyMeta>{
    'USD': CurrencyMeta('USD', r'$', 2),
    'EUR': CurrencyMeta('EUR', '€', 2),
    'GBP': CurrencyMeta('GBP', '£', 2),
    'AUD': CurrencyMeta('AUD', r'A$', 2),
    'CAD': CurrencyMeta('CAD', r'C$', 2),
    'NZD': CurrencyMeta('NZD', r'NZ$', 2),
    'SGD': CurrencyMeta('SGD', r'S$', 2),
    'HKD': CurrencyMeta('HKD', r'HK$', 2),
    'CHF': CurrencyMeta('CHF', 'CHF ', 2),
    'CNY': CurrencyMeta('CNY', 'CN¥', 2),
    'KRW': CurrencyMeta('KRW', '₩', 0),
    'TWD': CurrencyMeta('TWD', r'NT$', 2),
    'THB': CurrencyMeta('THB', '฿', 2),
    'INR': CurrencyMeta('INR', '₹', 2),
    'MXN': CurrencyMeta('MXN', r'MX$', 2),
    'BRL': CurrencyMeta('BRL', r'R$', 2),
    'SEK': CurrencyMeta('SEK', 'kr ', 2),
    'PHP': CurrencyMeta('PHP', '₱', 2),
  };

  static CurrencyMeta of(String code) => all[code] ?? CurrencyMeta(code, '$code ', 2);

  /// Formats minor units, e.g. 1303 -> "$13.03".
  String format(int minor, {bool symbolOn = true}) {
    final neg = minor < 0;
    final abs = minor.abs();
    var scale = 1;
    for (var i = 0; i < decimals; i++) {
      scale *= 10;
    }
    final whole = formatInt(abs ~/ scale);
    final frac = decimals == 0 ? '' : '.${(abs % scale).toString().padLeft(decimals, '0')}';
    return '${neg ? '-' : ''}${symbolOn ? symbol : ''}$whole$frac';
  }
}

String formatYen(int yen) => '¥${formatInt(yen)}';

/// All conversion math. Never uses floating point.
abstract final class Fx {
  static Decimal _pow10(int n) => Decimal.fromInt(10).pow(n).toDecimal();

  /// [rate] is JPY per 1 unit of the home currency (e.g. 152.0).
  /// Returns home-currency minor units, rounded half up.
  static int jpyToHomeMinor(int jpy, Decimal rate, int decimals, {Decimal? feePercent}) {
    if (rate <= Decimal.zero) return 0;
    var value = (Decimal.fromInt(jpy) * _pow10(decimals) / rate).toDecimal(scaleOnInfinitePrecision: 12);
    if (feePercent != null && feePercent > Decimal.zero) {
      value = value * (Decimal.one + (feePercent / Decimal.fromInt(100)).toDecimal(scaleOnInfinitePrecision: 12));
    }
    return value.round().toBigInt().toInt();
  }

  /// Returns whole yen, rounded half up.
  static int homeMinorToJpy(int minor, Decimal rate, int decimals) {
    final value = (Decimal.fromInt(minor) * rate / _pow10(decimals)).toDecimal(scaleOnInfinitePrecision: 12);
    return value.round().toBigInt().toInt();
  }

  /// Adds consumption tax and floors to whole yen, as registers do.
  static int addTax(int jpyExTax, Decimal taxRate) =>
      (Decimal.fromInt(jpyExTax) * (Decimal.one + taxRate)).floor().toBigInt().toInt();
}
