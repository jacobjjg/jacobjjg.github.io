import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import 'safety_links.dart';

/// Above this many allergens the card uses one sentence that lists them all,
/// so the text stays large enough to read across a counter.
const kAllergyCardPerAllergenMax = 3;

const kAllergyCardFooter = 'A phone cannot guarantee safety. Please confirm with the staff.';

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
  final out = <String?>[
    if (flags.contains('vegan')) line('alg-10') else if (flags.contains('vegetarian')) line('alg-09'),
    if (flags.contains('no_pork')) line('alg-07'),
    // No dedicated beef line in the pack: the "does this contain" template
    // with the pack's own word for beef.
    if (flags.contains('no_beef') && pack.allergen('no_beef') != null)
      _fill(pack.phrase('alg-03'), pack.allergen('no_beef')!.ja),
    if (flags.contains('no_alcohol')) line('alg-08'),
    if (flags.contains('no_fish_stock')) line('alg-06'),
  ];
  return [for (final l in out) if (l != null && l.isNotEmpty) l];
}

/// Composes the card to show kitchen or serving staff. Every Japanese line is
/// a pack template (alg-01…alg-10) filled with pack allergen names.
ShowCardData buildAllergyCard(DestinationPack pack, AppSettings settings) {
  final allergens = selectedAllergens(pack, settings);
  final severe = settings.allergySevere;
  final statement = pack.phrase(severe ? 'alg-01' : 'alg-02');
  final plainNames = allergens.map((a) => a.ja).join('、');

  final statements = <String>[];
  final spokenStatements = <String>[];
  if (allergens.isNotEmpty) {
    if (allergens.length <= kAllergyCardPerAllergenMax) {
      for (final a in allergens) {
        statements.add(_fill(statement, allergenWithAlternates(a)));
        spokenStatements.add(_fill(statement, a.ja));
      }
    } else {
      statements.add(_fill(statement, allergens.map(allergenWithAlternates).join('、')));
      spokenStatements.add(_fill(statement, plainNames));
    }
  }

  final requests = <String>[
    if (allergens.isNotEmpty) _fill(pack.phrase('alg-04'), plainNames),
    if (allergens.isNotEmpty && severe && pack.phrase('alg-05') != null) pack.phrase('alg-05')!.ja,
  ];
  final diet = _dietLines(pack, settings);

  final dietNames = [for (final d in pack.dietFlags) if (settings.dietFlags.contains(d.id)) d.en];
  final captionParts = <String>[
    if (allergens.isNotEmpty)
      '${severe ? 'Severe allergy' : 'Allergy'}: ${allergens.map((a) => a.en.toLowerCase()).join(', ')}.',
    if (dietNames.isNotEmpty) 'Diet: ${dietNames.join(', ').toLowerCase()}.',
    kAllergyCardFooter,
  ];

  if (statements.isEmpty && diet.isEmpty) {
    // Nothing chosen yet. [openAllergyCard] never shows this.
    return const ShowCardData(headline: 'No allergies or diet set', caption: 'Choose them in Settings, My allergies.');
  }

  final String headline;
  final List<String> lines;
  if (statements.isNotEmpty) {
    headline = statements.join('\n');
    lines = [...requests, ...diet];
  } else {
    headline = diet.first;
    lines = diet.sublist(1);
  }

  return ShowCardData(
    headline: headline,
    lines: lines,
    caption: captionParts.join(' '),
    speakText: [...(spokenStatements.isEmpty ? [headline] : spokenStatements), ...lines].join(' '),
    locale: pack.ttsLocale,
  );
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
  openShowCard(context, buildAllergyCard(pack, settings));
}
