import 'dart:math' as math;

/// True when [s] contains hiragana, katakana or kanji.
bool hasJapanese(String s) {
  for (final r in s.runes) {
    if ((r >= 0x3040 && r <= 0x30FF) || (r >= 0x4E00 && r <= 0x9FFF) || (r >= 0x3400 && r <= 0x4DBF)) {
      return true;
    }
  }
  return false;
}

/// True when [s] is only kana (plus punctuation/spaces), so romaji can be made locally.
bool isKanaOnly(String s) {
  var sawKana = false;
  for (final r in s.runes) {
    if (r >= 0x3040 && r <= 0x30FF) {
      sawKana = true;
    } else if ((r >= 0x4E00 && r <= 0x9FFF) || (r >= 0x3400 && r <= 0x4DBF)) {
      return false;
    }
  }
  return sawKana;
}

/// Folds full-width ASCII (digits, letters, yen sign, comma) to half-width and
/// trims. A small stand-in for NFKC, enough for prices and codes.
String foldWidth(String s) {
  final out = StringBuffer();
  for (final r in s.runes) {
    if (r >= 0xFF01 && r <= 0xFF5E) {
      out.writeCharCode(r - 0xFEE0);
    } else if (r == 0x3000) {
      out.write(' ');
    } else if (r == 0xFFE5) {
      out.write('¥');
    } else {
      out.writeCharCode(r);
    }
  }
  return out.toString().trim();
}

/// Normalised Levenshtein similarity in 0..1.
double similarity(String a, String b) {
  if (a.isEmpty && b.isEmpty) return 1;
  if (a.isEmpty || b.isEmpty) return 0;
  final ar = a.runes.toList(), br = b.runes.toList();
  var prev = List<int>.generate(br.length + 1, (i) => i);
  for (var i = 1; i <= ar.length; i++) {
    final cur = List<int>.filled(br.length + 1, 0)..[0] = i;
    for (var j = 1; j <= br.length; j++) {
      final cost = ar[i - 1] == br[j - 1] ? 0 : 1;
      cur[j] = math.min(math.min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
    }
    prev = cur;
  }
  return 1 - prev[br.length] / math.max(ar.length, br.length);
}

String formatInt(int n) {
  final neg = n < 0;
  final s = n.abs().toString();
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
    b.write(s[i]);
  }
  return neg ? '-$b' : b.toString();
}

String ymd(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The current wall-clock time in Japan (UTC+9, no daylight saving).
DateTime japanNow(DateTime nowUtc) => nowUtc.toUtc().add(const Duration(hours: 9));
