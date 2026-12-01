import 'package:kana_kit/kana_kit.dart';

import '../../core/design/show_card.dart';
import '../../core/destination/pack.dart';
import '../../core/util/text_utils.dart';

const _kana = KanaKit();

const kSlotPlace = '{place}';
const kSlotAllergen = '{allergen}';
const kSlotName = '{name}';

final _slotPattern = RegExp(r'\{[a-z]+\}');

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/// English words travellers type that the phrases spell differently.
const _synonyms = <Set<String>>[
  {'toilet', 'toilets', 'restroom', 'bathroom', 'washroom', 'wc', 'loo'},
  {'bill', 'check', 'cheque'},
  {'subway', 'metro', 'underground', 'train'},
  {'cab', 'taxi'},
  {'chemist', 'drugstore', 'pharmacy'},
  {'hi', 'hello'},
  {'thanks', 'thank'},
  {'sick', 'ill', 'unwell'},
  {'takeaway', 'takeout', 'to go'},
  {'suitcase', 'baggage', 'luggage'},
  {'wifi', 'wi-fi'},
  {'cop', 'cops', 'police'},
  {'photo', 'picture'},
  {'store', 'shop'},
  {'bathhouse', 'onsen', 'bath'},
];

/// Katakana to hiragana, so トイレ and といれ compare equal.
String _toHiragana(String s) {
  final out = StringBuffer();
  for (final r in s.runes) {
    out.writeCharCode(r >= 0x30A1 && r <= 0x30F6 ? r - 0x60 : r);
  }
  return out.toString();
}

/// Japanese text reduced to what matters for matching: no spaces or
/// punctuation, kana in one script.
String normaliseJa(String s) => _toHiragana(foldWidth(s))
    .replaceAll(RegExp(r'[\s、。？！?!・「」（）()\[\]〔〕／/.,]'), '');

/// Romaji reduced for matching: lower case, no macrons, no spaces, long
/// vowels collapsed (so `Tōkyō`, `toukyou` and `tokyo` all agree).
String foldRomaji(String s) {
  const macrons = {'ā': 'a', 'ī': 'i', 'ū': 'u', 'ē': 'e', 'ō': 'o', 'â': 'a', 'î': 'i', 'û': 'u', 'ê': 'e', 'ô': 'o'};
  final b = StringBuffer();
  for (final ch in s.toLowerCase().split('')) {
    b.write(macrons[ch] ?? ch);
  }
  return b
      .toString()
      .replaceAll(RegExp('[^a-z0-9]'), '')
      .replaceAll('ou', 'o')
      .replaceAllMapped(RegExp('([aiueo])\\1+'), (m) => m[1]!);
}

/// True when [query] matches the Japanese, the romaji or the English.
/// An empty query matches everything.
bool textMatches({required String ja, required String romaji, required String en, required String query}) {
  final q = foldWidth(query).trim();
  if (q.isEmpty) return true;

  if (hasJapanese(q)) {
    final nq = normaliseJa(q);
    if (nq.isEmpty) return true;
    if (normaliseJa(ja).contains(nq)) return true;
    // Kana typed for a phrase written in kanji: compare by reading.
    if (isKanaOnly(q)) {
      final reading = foldRomaji(_kana.toRomaji(_toHiragana(q)));
      if (reading.length >= 2 && foldRomaji(romaji).contains(reading)) return true;
    }
    return false;
  }

  final enLower = en.toLowerCase();
  final romajiFolded = foldRomaji(romaji);
  // The whole query as one romaji run ("toire wa doko").
  final whole = foldRomaji(q);
  if (whole.length >= 2 && romajiFolded.contains(whole)) return true;

  for (final token in q.toLowerCase().split(RegExp(r'\s+')).where((t) => t.isNotEmpty)) {
    if (enLower.contains(token)) continue;
    final folded = foldRomaji(token);
    if (folded.length >= 2 && romajiFolded.contains(folded)) continue;
    final group = _synonyms.where((g) => g.contains(token));
    if (group.any((g) => g.any((w) => w != token && _hasWord(enLower, w)))) continue;
    return false;
  }
  return true;
}

bool _hasWord(String haystack, String word) =>
    RegExp('(^|[^a-z])${RegExp.escape(word)}([^a-z]|\$)').hasMatch(haystack);

bool phraseMatches(Phrase p, String query) => textMatches(ja: p.ja, romaji: p.romaji, en: p.en, query: query);

bool staffAskMatches(StaffAsk a, String query) =>
    textMatches(ja: a.ja, romaji: a.romaji, en: a.en, query: query) || a.replies.any((r) => phraseMatches(r, query));

/// Phrases matching [query], in their original order.
List<Phrase> searchPhrases(Iterable<Phrase> phrases, String query) =>
    [for (final p in phrases) if (phraseMatches(p, query)) p];

// ---------------------------------------------------------------------------
// Slots
// ---------------------------------------------------------------------------

/// What goes into a blank, per script.
class SlotValue {
  const SlotValue({required this.ja, required this.romaji, required this.en});

  /// The same text in all three lines (a typed place or name).
  const SlotValue.same(String text) : ja = text, romaji = text, en = text;

  final String ja;
  final String romaji;
  final String en;
}

/// The blanks still open in [p], in order of first appearance.
List<String> openSlots(Phrase p) {
  final seen = <String>[];
  for (final m in _slotPattern.allMatches(p.ja)) {
    if (!seen.contains(m[0])) seen.add(m[0]!);
  }
  return seen;
}

bool hasOpenSlots(Phrase p) => _slotPattern.hasMatch(p.ja);

/// Substitutes the given blanks; blanks without a value stay as they are.
Phrase fillPhrase(Phrase p, Map<String, SlotValue> values) {
  var ja = p.ja, romaji = p.romaji, en = p.en;
  values.forEach((slot, v) {
    ja = ja.replaceAll(slot, v.ja);
    romaji = romaji.replaceAll(slot, v.romaji);
    en = en.replaceAll(slot, v.en);
  });
  return Phrase(id: p.id, cat: p.cat, ja: ja, romaji: romaji, en: en, note: p.note, slots: p.slots);
}

/// For display in lists: open blanks drawn as a rule instead of `{place}`.
Phrase blankSlots(Phrase p) => Phrase(
      id: p.id,
      cat: p.cat,
      ja: p.ja.replaceAll(_slotPattern, '＿＿'),
      romaji: p.romaji.replaceAll(_slotPattern, '___'),
      en: p.en.replaceAll(_slotPattern, '___'),
      note: p.note,
      slots: p.slots,
    );

/// One or more allergens as a blank value. Japanese names come from the pack.
SlotValue allergenSlot(List<Allergen> allergens) => SlotValue(
      ja: allergens.map((a) => a.ja).join('、'),
      romaji: allergens.map((a) => isKanaOnly(a.ja) ? _kana.toRomaji(_toHiragana(a.ja)) : a.ja).join(', '),
      en: allergens.map((a) => a.en.toLowerCase()).join(', '),
    );

/// The traveller's allergens (not diet flags), in pack order.
List<Allergen> allergensFor(DestinationPack pack, List<String> ids) =>
    [for (final a in pack.allergens) if (ids.contains(a.id)) a];

/// Romaji for kana-only Japanese (used for phrases the traveller adds).
String? romajiForKana(String ja) => isKanaOnly(ja) ? _kana.toRomaji(_toHiragana(ja)) : null;

// ---------------------------------------------------------------------------
// Show cards
// ---------------------------------------------------------------------------

ShowCardData phraseShowCard(Phrase p, {String locale = 'ja-JP'}) => ShowCardData(
      headline: p.ja,
      romaji: p.romaji.isEmpty ? null : p.romaji,
      caption: p.en,
      locale: locale,
    );

/// The card shown when the traveller answers a staff question.
ShowCardData staffReplyCard(StaffAsk ask, Phrase reply, {String locale = 'ja-JP'}) => ShowCardData(
      headline: reply.ja,
      romaji: reply.romaji,
      caption: '${reply.en}\nAnswering: ${ask.en}',
      locale: locale,
    );

// ---------------------------------------------------------------------------
// Counters
// ---------------------------------------------------------------------------

class Counter {
  const Counter({required this.n, required this.ja, required this.romaji});
  final int n;
  final String ja;
  final String romaji;
}

final _counterPattern = RegExp(r'([一二三四五六七八九十]+)([つ人])\s+([A-Za-zāīūēō\-]+)');

/// Item (一つ…) and people (一人…) counters, read from the pack's phrase notes.
({List<Counter> items, List<Counter> people}) countersOf(DestinationPack pack) {
  final items = <Counter>[], people = <Counter>[];
  for (final p in pack.phrases) {
    final note = p.note;
    if (note == null) continue;
    for (final m in _counterPattern.allMatches(note)) {
      final list = m[2] == 'つ' ? items : people;
      if (list.any((c) => c.ja == '${m[1]}${m[2]}')) continue;
      list.add(Counter(n: list.length + 1, ja: '${m[1]}${m[2]}', romaji: m[3]!));
    }
  }
  return (items: items, people: people);
}
