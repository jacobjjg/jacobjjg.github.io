import 'package:decimal/decimal.dart';

import '../../core/util/money.dart';
import '../../core/util/text_utils.dart';

/// How consumption tax is applied to the yen price being typed.
enum TaxMode { included, standard, reduced }

/// One finished term of a 千/万 expression, e.g. `3万` = 3 x 10,000.
class YenTerm {
  const YenTerm(this.number, this.factor);
  final int number;
  final int factor;

  int get value => number * factor;
  String get label => '${formatInt(number)}${factor == YenCalculator.man ? '万' : '千'}';
}

/// The numbers the converter shows for the current entry.
class YenResult {
  const YenResult({
    required this.jpy,
    required this.homeMinor,
    required this.isEmpty,
    this.jpyExTax,
    this.homeMinorWithFee,
  });

  /// The yen figure that is converted (tax-included when tax was added).
  final int jpy;

  /// Home-currency minor units (cents for USD).
  final int homeMinor;

  /// True when nothing (or zero) is entered: the other side shows a dash.
  final bool isEmpty;

  /// The typed, tax-excluded price. Null when tax is "Included".
  final int? jpyExTax;

  /// Home amount with the card's foreign fee. Null when no fee applies.
  final int? homeMinorWithFee;
}

/// Pure keypad logic for the Yen converter. No Flutter, no I/O, no doubles.
///
/// The traveller types into the *active* side (yen by default). In yen the
/// 千 (x1,000) and 万 (x10,000) keys close the number being typed as a term
/// and start a new one, so `3 万 5 千` is 35,000.
class YenCalculator {
  YenCalculator({this._homeDecimals = 2, int? initialJpy}) {
    if (initialJpy != null && initialJpy > 0) setJpy(initialJpy);
  }

  /// YEN-10: the largest yen amount that can be entered.
  static const maxJpy = 99999999;
  static const sen = 1000;
  static const man = 10000;
  static const _maxHomeWholeDigits = 9;

  int _homeDecimals;
  bool _jpyActive = true;
  final List<YenTerm> _terms = [];

  /// Digits being typed, with at most one '.', never with a leading zero
  /// except "0" or "0.x" on the home side.
  String _entry = '';
  TaxMode _taxMode = TaxMode.included;

  int get homeDecimals => _homeDecimals;
  bool get jpyActive => _jpyActive;
  List<YenTerm> get terms => List.unmodifiable(_terms);
  String get entry => _entry;

  /// Tax only makes sense on a yen price, so it is "Included" on the home side.
  TaxMode get taxMode => _jpyActive ? _taxMode : TaxMode.included;
  set taxMode(TaxMode mode) {
    if (_jpyActive) _taxMode = mode;
  }

  bool get isEmpty => _terms.isEmpty && _entry.isEmpty;

  /// "." is offered only when the active currency has decimals (JPY has none).
  bool get canDecimal => !_jpyActive && _homeDecimals > 0 && !_entry.contains('.');

  /// 千 and 万 are yen units.
  bool get canMultiply => _jpyActive;

  int get _termsTotal => _terms.fold(0, (sum, t) => sum + t.value);

  /// The yen typed so far (before any tax). Zero on the home side.
  int get enteredJpy => _jpyActive ? _termsTotal + (_entry.isEmpty ? 0 : int.parse(_entry)) : 0;

  /// The home amount typed so far, in minor units. Zero on the yen side.
  int get enteredHomeMinor {
    if (_jpyActive || _entry.isEmpty) return 0;
    final dot = _entry.indexOf('.');
    final whole = dot < 0 ? _entry : _entry.substring(0, dot);
    final frac = (dot < 0 ? '' : _entry.substring(dot + 1)).padRight(_homeDecimals, '0');
    return int.parse('${whole.isEmpty ? '0' : whole}$frac');
  }

  /// Text for the active field, grouped in thousands, exactly as typed
  /// ("1,234.5", "0."), or "0" when nothing is entered.
  String get activeText {
    if (_jpyActive) return formatInt(enteredJpy);
    if (_entry.isEmpty) return '0';
    final dot = _entry.indexOf('.');
    if (dot < 0) return formatInt(int.parse(_entry));
    return '${formatInt(int.parse(_entry.substring(0, dot)))}${_entry.substring(dot)}';
  }

  /// The 千/万 terms as typed, e.g. "3万 5千" or "3万 200". Empty without terms.
  String get expression {
    if (_terms.isEmpty) return '';
    return [
      for (final t in _terms) t.label,
      if (_entry.isNotEmpty) formatInt(int.parse(_entry)),
    ].join(' ');
  }

  /// Changing the home currency can change its decimals; a half-typed home
  /// amount would no longer mean the same thing, so it is cleared.
  set homeDecimals(int decimals) {
    if (decimals == _homeDecimals) return;
    _homeDecimals = decimals;
    if (!_jpyActive) _entry = '';
  }

  /// A digit key: "0".."9" or "00". Returns false when nothing changed
  /// (limit reached, leading zero, too many decimals).
  bool digit(String key) {
    var changed = false;
    for (var i = 0; i < key.length; i++) {
      if (_pushDigit(key[i])) changed = true;
    }
    return changed;
  }

  bool _pushDigit(String d) {
    assert(d.length == 1 && '0123456789'.contains(d), 'not a digit: $d');
    final String next;
    final dot = _entry.indexOf('.');
    if (dot >= 0) {
      if (_entry.length - dot - 1 >= _homeDecimals) return false;
      next = '$_entry$d';
    } else if (_entry.isEmpty || _entry == '0') {
      // Leading zeros collapse. On the home side a lone "0" is kept so that
      // "0.5" can be typed; in yen it means nothing.
      if (d == '0') {
        if (_jpyActive || _entry == '0') return false;
        next = '0';
      } else {
        next = d;
      }
    } else {
      next = '$_entry$d';
    }
    if (_jpyActive) {
      if (_termsTotal + int.parse(next) > maxJpy) return false;
    } else {
      final whole = next.contains('.') ? next.substring(0, next.indexOf('.')) : next;
      if (whole.length > _maxHomeWholeDigits) return false;
    }
    _entry = next;
    return true;
  }

  bool decimalPoint() {
    if (!canDecimal) return false;
    _entry = '${_entry.isEmpty ? '0' : _entry}.';
    return true;
  }

  /// 千 ([sen]) or 万 ([man]): multiplies the number being typed and starts a
  /// new term. With nothing typed it counts as one (万 alone is 10,000).
  bool multiply(int factor) {
    assert(factor == sen || factor == man, 'unsupported factor $factor');
    if (!_jpyActive) return false;
    final n = _entry.isEmpty ? 1 : int.parse(_entry);
    if (n == 0) return false;
    if (_termsTotal + n * factor > maxJpy) return false;
    _terms.add(YenTerm(n, factor));
    _entry = '';
    return true;
  }

  /// Removes the last digit, or the last whole term when no digit is pending.
  bool backspace() {
    if (_entry.isNotEmpty) {
      _entry = _entry.substring(0, _entry.length - 1);
      return true;
    }
    if (_terms.isNotEmpty) {
      _terms.removeLast();
      return true;
    }
    return false;
  }

  void clear() {
    _terms.clear();
    _entry = '';
  }

  /// Preset tap (or an amount sent from Price Lens): yen becomes active.
  void setJpy(int amount) {
    _jpyActive = true;
    _terms.clear();
    final clamped = amount.clamp(0, maxJpy);
    _entry = clamped == 0 ? '' : '$clamped';
  }

  /// Preset long-press: adds to the yen typed so far. Returns false at the limit.
  bool addJpy(int amount) {
    if (!_jpyActive) {
      setJpy(amount);
      return true;
    }
    final total = enteredJpy + amount;
    if (total > maxJpy) return false;
    setJpy(total);
    return true;
  }

  /// Flips the active side and keeps the amount's value (YEN-01): the figure
  /// that was derived becomes the typed one. Any added tax is folded in.
  void swap({required Decimal rate, Decimal? taxRate}) {
    final r = result(rate: rate, taxRate: taxRate);
    _terms.clear();
    if (_jpyActive) {
      _jpyActive = false;
      _entry = r.homeMinor <= 0 ? '' : _minorToEntry(r.homeMinor);
    } else {
      _jpyActive = true;
      _entry = r.jpy <= 0 ? '' : '${r.jpy.clamp(0, maxJpy)}';
    }
    _taxMode = TaxMode.included;
  }

  String _minorToEntry(int minor) {
    if (_homeDecimals == 0) return '$minor';
    var scale = 1;
    for (var i = 0; i < _homeDecimals; i++) {
      scale *= 10;
    }
    return '${minor ~/ scale}.${(minor % scale).toString().padLeft(_homeDecimals, '0')}';
  }

  /// Converts the entry. [rate] is JPY per 1 unit of home currency.
  /// [taxRate] is the rate for the current [taxMode] (ignored when Included);
  /// tax is added to the typed price and **floored to whole yen**, as a
  /// register does (YEN-04). Yen rounds half up, home currency rounds half up
  /// at its minor unit (YEN-07).
  YenResult result({required Decimal rate, Decimal? taxRate, Decimal? feePercent}) {
    if (!_jpyActive) {
      final minor = enteredHomeMinor;
      return YenResult(
        jpy: Fx.homeMinorToJpy(minor, rate, _homeDecimals),
        homeMinor: minor,
        isEmpty: minor == 0,
      );
    }
    final typed = enteredJpy;
    final addTax = _taxMode != TaxMode.included && taxRate != null;
    final jpy = addTax ? Fx.addTax(typed, taxRate) : typed;
    final hasFee = feePercent != null && feePercent > Decimal.zero && jpy > 0;
    return YenResult(
      jpy: jpy,
      homeMinor: Fx.jpyToHomeMinor(jpy, rate, _homeDecimals),
      isEmpty: typed == 0,
      jpyExTax: addTax ? typed : null,
      homeMinorWithFee: hasFee ? Fx.jpyToHomeMinor(jpy, rate, _homeDecimals, feePercent: feePercent) : null,
    );
  }
}

/// Text for the derived (not typed) side. A dash when there is nothing to
/// convert: never "NaN", never "-0".
String derivedText(YenResult r, {required bool jpyActive, required CurrencyMeta home}) {
  if (r.isEmpty) return '—';
  return jpyActive ? home.format(r.homeMinor, symbolOn: false) : formatInt(r.jpy);
}

/// "10" for 0.10, "8" for 0.08, "1.5" for 0.015.
String taxPercentLabel(Decimal rate) {
  final pct = rate * Decimal.fromInt(100);
  return pct.isInteger ? pct.toBigInt().toString() : pct.toString();
}
