import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Country data: language, currency, phrases, emergency numbers, tax rules.
/// The app is configured from this, so "the country you are in" is data.
class DestinationPack {
  const DestinationPack({
    required this.id,
    required this.displayName,
    required this.languageName,
    required this.languageNative,
    required this.ttsLocale,
    required this.currencyCode,
    required this.currencyTabLabel,
    required this.presets,
    required this.defaultCenter,
    required this.cityCentres,
    required this.walkingWarning,
    required this.categories,
    required this.phrases,
    required this.staffAsks,
    required this.emergency,
    required this.emergencyLinks,
    required this.allergens,
    required this.dietFlags,
    required this.checklists,
    required this.taxFree,
    required this.triggersJa,
    required this.triggersEn,
    required this.greetings,
    required this.signs,
  });

  final String id;
  final String displayName;
  final String languageName;
  final String languageNative;
  final String ttsLocale;
  final String currencyCode;
  final String currencyTabLabel;
  final List<int> presets;
  final ({double lat, double lng}) defaultCenter;
  final Map<String, ({double lat, double lng})> cityCentres;
  final String walkingWarning;
  final List<PhraseCategory> categories;
  final List<Phrase> phrases;
  final List<StaffAsk> staffAsks;
  final List<EmergencyService> emergency;
  final List<({String label, String url})> emergencyLinks;
  final List<Allergen> allergens;
  final List<Allergen> dietFlags;
  final Map<String, List<ChecklistItem>> checklists;
  final TaxFreeInfo taxFree;
  final List<String> triggersJa;
  final List<String> triggersEn;
  final List<String> greetings;

  /// Common sign words with fixed translations (instant and offline in Lens).
  final Map<String, String> signs;

  Phrase? phrase(String id) {
    for (final p in phrases) {
      if (p.id == id) return p;
    }
    return null;
  }

  Allergen? allergen(String id) {
    for (final a in [...allergens, ...dietFlags]) {
      if (a.id == id) return a;
    }
    return null;
  }

  /// Loads the pack from `assets/destinations/<id>/` (or any reader in tests).
  static Future<DestinationPack> load(Future<String> Function(String path) read, {String id = 'japan'}) async {
    final dir = 'assets/destinations/$id';
    Future<Map<String, dynamic>> j(String f) async => jsonDecode(await read('$dir/$f')) as Map<String, dynamic>;
    final pack = await j('pack.json');
    final phrases = await j('phrases.json');
    final emergency = await j('emergency.json');
    final allergens = await j('allergens.json');
    final checklists = await j('checklists.json');
    final taxFree = await j('taxfree.json');
    final triggers = await j('connector_triggers.json');
    final signs = await j('signs.json');

    ({double lat, double lng}) ll(Map<String, dynamic> m) =>
        (lat: (m['lat'] as num).toDouble(), lng: (m['lng'] as num).toDouble());
    final lang = pack['language'] as Map<String, dynamic>;
    final cur = pack['currency'] as Map<String, dynamic>;
    final map = pack['map'] as Map<String, dynamic>;
    List<String> strings(Object? v) => [for (final e in (v as List? ?? const [])) '$e'];

    return DestinationPack(
      id: pack['id'] as String,
      displayName: pack['displayName'] as String,
      languageName: lang['name'] as String,
      languageNative: lang['nativeName'] as String,
      ttsLocale: lang['ttsLocale'] as String,
      currencyCode: cur['code'] as String,
      currencyTabLabel: cur['tabLabel'] as String,
      presets: [for (final p in cur['presets'] as List) (p as num).toInt()],
      defaultCenter: ll(map['defaultCenter'] as Map<String, dynamic>),
      cityCentres: {
        for (final e in (map['cityCentres'] as Map<String, dynamic>).entries)
          e.key: ll(e.value as Map<String, dynamic>),
      },
      walkingWarning: map['walkingRoutesBetaWarning'] as String,
      categories: [
        for (final c in phrases['categories'] as List)
          PhraseCategory(id: c['id'] as String, en: c['en'] as String, icon: c['icon'] as String),
      ],
      phrases: [for (final p in phrases['phrases'] as List) Phrase.fromJson(p as Map<String, dynamic>)],
      staffAsks: [for (final a in phrases['staffAsks'] as List) StaffAsk.fromJson(a as Map<String, dynamic>)],
      emergency: [
        for (final s in emergency['services'] as List) EmergencyService.fromJson(s as Map<String, dynamic>),
      ],
      emergencyLinks: [
        for (final l in emergency['links'] as List) (label: l['label'] as String, url: l['url'] as String),
      ],
      allergens: [
        for (final a in [
          ...allergens['mandatory'] as List,
          ...allergens['possibleNewMandatory'] as List,
          ...allergens['recommended'] as List,
        ])
          Allergen.fromJson(a as Map<String, dynamic>),
      ],
      dietFlags: [for (final a in allergens['dietFlags'] as List) Allergen.fromJson(a as Map<String, dynamic>)],
      checklists: {
        for (final e in (checklists['groups'] as Map<String, dynamic>).entries)
          e.key: [for (final i in e.value as List) ChecklistItem.fromJson(i as Map<String, dynamic>)],
      },
      taxFree: TaxFreeInfo.fromJson(taxFree),
      triggersJa: strings(triggers['ja']),
      triggersEn: strings(triggers['en']),
      greetings: strings(triggers['skipGreetings']),
      signs: {for (final e in (signs['signs'] as Map<String, dynamic>).entries) e.key: '${e.value}'},
    );
  }
}

class PhraseCategory {
  const PhraseCategory({required this.id, required this.en, required this.icon});
  final String id;
  final String en;
  final String icon;
}

class Phrase {
  const Phrase({
    required this.id,
    required this.cat,
    required this.ja,
    required this.romaji,
    required this.en,
    this.note,
    this.slots = const [],
  });

  factory Phrase.fromJson(Map<String, dynamic> j) => Phrase(
        id: j['id'] as String,
        cat: j['cat'] as String,
        ja: j['ja'] as String,
        romaji: j['romaji'] as String,
        en: j['en'] as String,
        note: j['note'] as String?,
        slots: [for (final s in (j['slots'] as List? ?? const [])) '$s'],
      );

  final String id;
  final String cat;
  final String ja;
  final String romaji;
  final String en;
  final String? note;
  final List<String> slots;

  /// Replaces `{place}`, `{allergen}`, `{name}` in all three scripts.
  Phrase fill(Map<String, String> values) {
    String sub(String s) {
      var out = s;
      values.forEach((k, v) => out = out.replaceAll(k, v));
      return out;
    }

    return Phrase(id: id, cat: cat, ja: sub(ja), romaji: sub(romaji), en: sub(en), note: note);
  }
}

class StaffAsk {
  const StaffAsk({required this.id, required this.ja, required this.romaji, required this.en, required this.replies});

  factory StaffAsk.fromJson(Map<String, dynamic> j) => StaffAsk(
        id: j['id'] as String,
        ja: j['ja'] as String,
        romaji: j['romaji'] as String,
        en: j['en'] as String,
        replies: [
          for (final r in j['replies'] as List)
            Phrase(
              id: '${j['id']}-r',
              cat: 'reply',
              ja: r['ja'] as String,
              romaji: r['romaji'] as String,
              en: r['en'] as String,
            ),
        ],
      );

  final String id;
  final String ja;
  final String romaji;
  final String en;
  final List<Phrase> replies;
}

class EmergencyService {
  const EmergencyService({
    required this.id,
    required this.tier,
    required this.verified,
    required this.verifiedOn,
    required this.labelEn,
    required this.labelJa,
    required this.number,
    required this.tel,
    required this.hours,
    required this.notes,
    required this.scope,
    required this.sayThis,
    required this.script,
    required this.sources,
  });

  factory EmergencyService.fromJson(Map<String, dynamic> j) {
    final label = j['label'] as Map<String, dynamic>;
    final amb = j['ambulanceScript'] as Map<String, dynamic>?;
    return EmergencyService(
      id: j['id'] as String,
      tier: j['tier'] as String,
      verified: j['verified'] as bool? ?? false,
      verifiedOn: j['verifiedOn'] as String?,
      labelEn: label['en'] as String,
      labelJa: label['ja'] as String,
      number: j['number'] as String,
      tel: j['tel'] as String,
      hours: j['hours'] as String?,
      notes: j['notes'] as String?,
      scope: j['scope'] as String?,
      sayThis: [
        for (final s in (j['sayThis'] as List? ?? const []))
          Phrase(
            id: '${j['id']}-say',
            cat: 'sos',
            ja: s['ja'] as String,
            romaji: s['romaji'] as String,
            en: s['en'] as String,
          ),
      ],
      script: [for (final s in (amb?['steps'] as List? ?? const [])) '$s'],
      sources: [for (final s in (j['sources'] as List? ?? const [])) '$s'],
    );
  }

  final String id;
  final String tier; // primary | info | hidden_until_verified
  final bool verified;
  final String? verifiedOn;
  final String labelEn;
  final String labelJa;
  final String number;
  final String tel;
  final String? hours;
  final String? notes;
  final String? scope;
  final List<Phrase> sayThis;
  final List<String> script;
  final List<String> sources;

  /// Only verified, sourced entries may appear in the SOS list.
  bool get showable => verified && sources.isNotEmpty && tier != 'hidden_until_verified';
}

class Allergen {
  const Allergen({required this.id, required this.en, required this.ja, this.alt = const [], this.note});

  factory Allergen.fromJson(Map<String, dynamic> j) => Allergen(
        id: j['id'] as String,
        en: j['en'] as String,
        ja: j['ja'] as String,
        alt: [for (final a in (j['alt'] as List? ?? const [])) '$a'],
        note: j['note'] as String?,
      );

  final String id;
  final String en;
  final String ja;
  final List<String> alt;
  final String? note;
}

class ChecklistItem {
  const ChecklistItem({required this.id, required this.title, this.detail});

  factory ChecklistItem.fromJson(Map<String, dynamic> j) =>
      ChecklistItem(id: j['id'] as String, title: j['title'] as String, detail: j['detail'] as String?);

  final String id;
  final String title;
  final String? detail;
}

/// A traveller-facing line for a tax rate that may change. The pack's own
/// note is written for developers and is never shown.
String? _pendingRateNote(Map<String, dynamic>? change, String asOf) {
  final from = change?['from'] as String?;
  if (from == null) return null;
  return 'This rate may change from $from. The change was proposed but not law when this was last checked '
      '($asOf). Your receipt always shows the rate you paid.';
}

class TaxRate {
  const TaxRate({required this.id, required this.rate, required this.applies, this.pendingNote});
  final String id;
  final String rate; // decimal string, e.g. "0.10"
  final String applies;
  final String? pendingNote;
}

class TaxFreeInfo {
  const TaxFreeInfo({
    required this.asOf,
    required this.headline,
    required this.minimumExTaxJpy,
    required this.deadlineDays,
    required this.receiptRule,
    required this.steps,
    required this.shopMarker,
    required this.rates,
    required this.sources,
  });

  factory TaxFreeInfo.fromJson(Map<String, dynamic> j) {
    final n = j['numbers'] as Map<String, dynamic>;
    return TaxFreeInfo(
      asOf: j['asOf'] as String,
      headline: j['headline'] as String,
      minimumExTaxJpy: (n['minimumPurchaseJpyExcludingTax'] as num).toInt(),
      deadlineDays: (n['deadlineDays'] as num).toInt(),
      receiptRule: n['receiptRule'] as String,
      steps: [for (final s in j['steps'] as List) s['en'] as String],
      shopMarker: (j['shops'] as Map<String, dynamic>)['marker'] as String,
      rates: [
        for (final r in j['taxRates'] as List)
          TaxRate(
            id: r['id'] as String,
            rate: '${r['rate']}',
            applies: r['applies'] as String,
            pendingNote: _pendingRateNote(r['pendingChange'] as Map<String, dynamic>?, j['asOf'] as String),
          ),
      ],
      sources: [for (final s in j['sources'] as List) '$s'],
    );
  }

  final String asOf;
  final String headline;
  final int minimumExTaxJpy;
  final int deadlineDays;
  final String receiptRule;
  final List<String> steps;
  final String shopMarker;
  final List<TaxRate> rates;
  final List<String> sources;

  String rateOf(String id) => rates.firstWhere((r) => r.id == id).rate;
}

/// Overridden in bootstrap (and in tests) with the loaded pack.
final packProvider = Provider<DestinationPack>((ref) => throw UnimplementedError('pack not loaded'));
