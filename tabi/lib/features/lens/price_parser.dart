import '../../core/util/text_utils.dart';

enum TaxNote { included, excluded, unknown }

class ParsedPrice {
  const ParsedPrice(this.yen, this.tax);
  final int yen;
  final TaxNote tax;
}

/// Finds yen prices in recognised text: "¥1,980", "1,980円", "1.2万円",
/// full-width digits, with 税込 / 税抜 / 本体価格 notes.
abstract final class PriceParser {
  static final _yenSign = RegExp(r'[¥￥]\s?(\d{1,3}(?:,\d{3})+|\d+)');
  static final _man = RegExp(r'(\d+(?:\.\d+)?)\s?万円?');
  static final _en = RegExp(r'(\d{1,3}(?:,\d{3})+|\d+)\s?円');

  static TaxNote _tax(String s) {
    if (s.contains('税込')) return TaxNote.included;
    if (s.contains('税抜') || s.contains('本体価格') || s.contains('税別')) return TaxNote.excluded;
    return TaxNote.unknown;
  }

  /// The first price in [raw], or null. Plain numbers without ¥ or 円 are
  /// ignored: they are usually phone numbers, times or addresses.
  static ParsedPrice? parse(String raw) {
    final s = foldWidth(raw);
    int? yen;
    final man = _man.firstMatch(s);
    if (man != null) {
      yen = (double.parse(man.group(1)!) * 10000).round();
    } else {
      final m = _yenSign.firstMatch(s) ?? _en.firstMatch(s);
      if (m != null) yen = int.tryParse(m.group(1)!.replaceAll(',', ''));
    }
    if (yen == null || yen <= 0 || yen > 99999999) return null;
    return ParsedPrice(yen, _tax(s));
  }
}
