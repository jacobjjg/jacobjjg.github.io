import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import 'safety_links.dart';

const kAllergyCardFooter = 'A phone cannot guarantee safety. Please confirm with the staff.';

/// The Show card draws `lines` at a fixed size and cannot scroll, so only a
/// few rows of text go there. What does not fit joins the headline, which
/// the Show card scales down to fit.
const kAllergyCardMaxLineRows = 7;

/// Longer than this, the allergy statement lists the main names only.
const kAllergyStatementMaxChars = 64;
const _charsPerRow = 13;

/// The traveller's allergens (not diet flags), in pack order.
List<Allergen> selectedAllergens(DestinationPack pack, AppSettings settings) =>
    [for (final a in pack.allergens) if (settings.allergies.contains(a.id)) a];

/// True when there is something to put on an allergy card.
bool hasAllergyCard(DestinationPack pack, AppSettings settings) =>
    selectedAllergens(pack, settings).isNotEmpty ||
    pack.dietFlags.any((d) => settings.dietFlags.contains(d.id));

/// The allergen as a cook would see it written: the main name, then the
/// other spellings in brackets (so it can be matched against a menu).
String allergenWithAlternates(Allergen a) => a.alt.isEmpty ? a.ja : '${a.ja}（${a.alt.join('、')}）';

String _fill(Phrase? template, String allergen) => (template?.ja ?? '').replaceAll('{allergen}', allergen);

/// Japanese diet lines from the pack templates, in a fixed order.
List<String> _dietLines(DestinationPack pack, AppSettings settings) {
  final flags = settings.dietFlags.toSet();
  String? line(String id) => pack.phrase(id)?.ja;
  // The vegetarian and vegan lines already say "no meat".
  final noMeat = flags.contains('vegan') || flags.contains('vegetarian');
  final out = <String?>[
    if (flags.contains('vegan')) line('alg-10') else if (flags.contains('vegetarian')) line('alg-09'),
    if (flags.contains('no_pork') && !noMeat) line('alg-07'),
    // No dedicated beef line in the pack: the "does this contain" template
    // with the pack's own word for beef.
    if (flags.contains('no_beef') && !noMeat && pack.allergen('no_beef') != null)
      _fill(pack.phrase('alg-03'), pack.allergen('no_beef')!.ja),
    if (flags.contains('no_alcohol')) line('alg-08'),
    if (flags.contains('no_fish_stock')) line('alg-06'),
  ];
  return [for (final l in out) if (l != null && l.isNotEmpty) l];
}

/// Composes the card to show kitchen or serving staff. Every Japanese line is
/// a pack template (alg-01…alg-10) filled with pack allergen names.
///
/// The statement (alg-01 when severe, alg-02 when mild) names every allergen,
/// with its other spellings in brackets while that stays readable. Then: which dishes are safe
/// (alg-04), separate utensils when severe (alg-05), and the diet lines.
/// [maxLineRows] is how many rows of fixed-size text the screen has room for
/// under the headline; [openAllergyCard] works it out from the screen.
ShowCardData buildAllergyCard(
  DestinationPack pack,
  AppSettings settings, {
  int maxLineRows = kAllergyCardMaxLineRows,
}) {
  final allergens = selectedAllergens(pack, settings);
  final severe = settings.allergySevere;
  final template = pack.phrase(severe ? 'alg-01' : 'alg-02');
  final plainNames = allergens.map((a) => a.ja).join('、');

  // Other spellings help a cook match a menu, but naming every allergen in
  // text large enough to read comes first.
  final full = _fill(template, allergens.map(allergenWithAlternates).join('、'));
  final spellingsDropped = full.length > kAllergyStatementMaxChars && full != _fill(template, plainNames);
  final statement = allergens.isEmpty ? null : (spellingsDropped ? _fill(template, plainNames) : full);
  final requests = <String>[
    if (allergens.isNotEmpty) _fill(pack.phrase('alg-04'), plainNames),
    if (allergens.isNotEmpty && severe && pack.phrase('alg-05') != null) pack.phrase('alg-05')!.ja,
  ];
  final diet = _dietLines(pack, settings);

  if (statement == null && diet.isEmpty) {
    // Nothing chosen yet. [openAllergyCard] never shows this.
    return const ShowCardData(headline: 'No allergies or diet set', caption: 'Choose them in Settings, My allergies.');
  }

  final dietNames = [for (final d in pack.dietFlags) if (settings.dietFlags.contains(d.id)) d.en];
  final caption = [
    if (allergens.isNotEmpty)
      '${severe ? 'Severe allergy' : 'Allergy'}: ${allergens.map((a) => a.en.toLowerCase()).join(', ')}.',
    if (dietNames.isNotEmpty) 'Diet: ${dietNames.join(', ').toLowerCase()}.',
    if (allergens.isNotEmpty && spellingsDropped) 'Other spellings are left off to keep the text large.',
    kAllergyCardFooter,
  ].join(' ');

  final all = [?statement, ...requests, ...diet];
  // The first sentence is the headline. Later ones stay as lines while there
  // is room; otherwise they move up into the headline, earliest first.
  var split = 1;
  int rows(Iterable<String> lines) => lines.fold(0, (n, l) => n + (l.length / _charsPerRow).ceil());
  while (split < all.length && rows(all.skip(split)) > maxLineRows) {
    split++;
  }

  return ShowCardData(
    headline: all.take(split).join('\n'),
    lines: all.sublist(split),
    caption: caption,
    // Read aloud without the bracketed spellings.
    speakText: [if (statement != null) _fill(template, plainNames), ...requests, ...diet].join(' '),
    locale: pack.ttsLocale,
  );
}

/// Every Japanese sentence on the card, top to bottom.
List<String> allergyCardSentences(ShowCardData card) => [...card.headline.split('\n'), ...card.lines];

/// Rows of line text a screen can give the card: about half of what is left
/// after the controls and the caption, at the current text size.
int allergyCardLineRows(MediaQueryData media) {
  final scale = media.textScaler.scale(24) / 24;
  // Controls and margins, plus the caption, which grows with the text size.
  final usable = media.size.height - media.padding.vertical - 150 - 110 * scale;
  final rowsOnScreen = usable * 0.5 / (32 * scale);
  // Larger text also means fewer characters per row.
  return (rowsOnScreen / scale).floor().clamp(0, 12);
}

/// Shows the allergy card, or sends the traveller to choose allergies first.
void openAllergyCard(BuildContext context, WidgetRef ref) {
  final pack = ref.read(packProvider);
  final settings = ref.read(settingsProvider);
  if (!hasAllergyCard(pack, settings)) {
    showTabiSnack(context, 'Choose your allergies first.');
    openAllergySettings(context);
    return;
  }
  openShowCard(context, buildAllergyCard(pack, settings, maxLineRows: allergyCardLineRows(MediaQuery.of(context))));
}
