import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/ai/openai.dart';
import '../../core/ai/usage.dart';
import '../../core/config/settings.dart';
import 'price_parser.dart';

class SceneItem {
  const SceneItem({
    required this.kind,
    required this.original,
    required this.romaji,
    required this.english,
    this.notes,
    this.priceJpy,
    this.tax = TaxNote.unknown,
    this.allergensStated = const [],
    this.allergensLikely = const [],
  });

  factory SceneItem.fromJson(Map<String, dynamic> j) => SceneItem(
    kind: j['kind'] as String? ?? 'other',
    original: j['original'] as String? ?? '',
    romaji: j['romaji'] as String? ?? '',
    english: j['english'] as String? ?? '',
    notes: j['notes'] as String?,
    priceJpy: (j['price_jpy'] as num?)?.toInt(),
    tax: switch (j['tax_note']) {
      'included' => TaxNote.included,
      'excluded' => TaxNote.excluded,
      _ => TaxNote.unknown,
    },
    allergensStated: [for (final a in (j['allergens_stated'] as List? ?? const [])) '$a'],
    allergensLikely: [for (final a in (j['allergens_likely'] as List? ?? const [])) '$a'],
  );

  final String kind;
  final String original;
  final String romaji;
  final String english;
  final String? notes;
  final int? priceJpy;
  final TaxNote tax;
  final List<String> allergensStated;
  final List<String> allergensLikely;

  bool get isMenuItem => kind == 'menu_item';

  Map<String, dynamic> toJson() => {
    'kind': kind,
    'original': original,
    'romaji': romaji,
    'english': english,
    'notes': notes,
    'price_jpy': priceJpy,
    'tax_note': tax.name,
    'allergens_stated': allergensStated,
    'allergens_likely': allergensLikely,
  };
}

class EnhancedScene {
  const EnhancedScene({
    required this.sceneType,
    required this.summary,
    required this.items,
    this.warnings = const [],
    this.notes,
    this.unreadable = false,
  });

  factory EnhancedScene.fromJson(Map<String, dynamic> j) => EnhancedScene(
    sceneType: j['scene_type'] as String? ?? 'other',
    summary: j['summary'] as String? ?? '',
    items: [for (final i in (j['items'] as List? ?? const [])) SceneItem.fromJson(i as Map<String, dynamic>)],
    warnings: [for (final w in (j['warnings'] as List? ?? const [])) '$w'],
    notes: j['overall_notes'] as String?,
    unreadable: j['unreadable'] == true,
  );

  final String sceneType;
  final String summary;
  final List<SceneItem> items;
  final List<String> warnings;
  final String? notes;
  final bool unreadable;

  bool get isMedical => sceneType == 'medicine' || sceneType == 'label';
  List<SceneItem> get dishes => [
    for (final i in items)
      if (i.isMenuItem) i,
  ];

  Map<String, dynamic> toJson() => {
    'scene_type': sceneType,
    'summary': summary,
    'items': [for (final i in items) i.toJson()],
    'warnings': warnings,
    'overall_notes': notes,
    'unreadable': unreadable,
  };

  /// Menu pages add up: a second page appends its dishes to the first.
  EnhancedScene merge(EnhancedScene next) {
    final seen = {for (final i in items) '${i.original}|${i.priceJpy}'};
    return EnhancedScene(
      sceneType: sceneType,
      summary: summary,
      items: [
        ...items,
        for (final i in next.items)
          if (seen.add('${i.original}|${i.priceJpy}')) i,
      ],
      warnings: {...warnings, ...next.warnings}.toList(),
      notes: notes ?? next.notes,
      unreadable: unreadable && next.unreadable,
    );
  }
}

/// "Enhance": one downscaled photo to a vision model, structured result back.
abstract interface class VisionTranslator {
  Future<EnhancedScene> enhance(Uint8List jpeg, {List<String> ocrHints, List<String> allergies, String city});
}

class OpenAiVisionTranslator implements VisionTranslator {
  OpenAiVisionTranslator(this._api, this._usage);
  final OpenAiApi _api;
  final UsageRepo _usage;

  static const _allergens = [
    'egg',
    'milk',
    'wheat',
    'buckwheat',
    'peanut',
    'shrimp',
    'crab',
    'walnut',
    'cashew',
    'soy',
    'sesame',
    'fish',
    'shellfish',
    'pork',
    'beef',
    'chicken',
    'alcohol',
  ];

  static const Map<String, dynamic> schema = {
    'type': 'object',
    'additionalProperties': false,
    'required': ['scene_type', 'summary', 'items', 'warnings', 'overall_notes', 'unreadable'],
    'properties': {
      'scene_type': {
        'type': 'string',
        'enum': ['menu', 'sign', 'label', 'medicine', 'ticket', 'receipt', 'map', 'other'],
      },
      'summary': {'type': 'string'},
      'items': {
        'type': 'array',
        'items': {
          'type': 'object',
          'additionalProperties': false,
          'required': [
            'kind',
            'original',
            'romaji',
            'english',
            'notes',
            'price_jpy',
            'tax_note',
            'allergens_stated',
            'allergens_likely',
          ],
          'properties': {
            'kind': {
              'type': 'string',
              'enum': ['menu_item', 'sign_line', 'label_field', 'price', 'address', 'place_name', 'other'],
            },
            'original': {'type': 'string'},
            'romaji': {'type': 'string'},
            'english': {'type': 'string'},
            'notes': {
              'type': ['string', 'null'],
            },
            'price_jpy': {
              'type': ['integer', 'null'],
            },
            'tax_note': {
              'type': 'string',
              'enum': ['included', 'excluded', 'unknown'],
            },
            'allergens_stated': {
              'type': 'array',
              'items': {'type': 'string', 'enum': _allergens},
            },
            'allergens_likely': {
              'type': 'array',
              'items': {'type': 'string', 'enum': _allergens},
            },
          },
        },
      },
      'warnings': {
        'type': 'array',
        'items': {'type': 'string'},
      },
      'overall_notes': {
        'type': ['string', 'null'],
      },
      'unreadable': {'type': 'boolean'},
    },
  };

  static String instructions({required String city, required List<String> allergies, required List<String> hints}) =>
      '''
You translate photos of Japanese signs, menus, labels, tickets and receipts for an English-speaking tourist.
Read ALL visible text, including vertical text (tategaki: read columns right-to-left, top-to-bottom), small print and handwriting.
Output one entry per menu item or distinct sign line, in reading order. "original" is the exact Japanese as printed. "romaji" is Hepburn romanisation of "original". "english" is a natural, concise translation.
Put prices in yen as an integer in price_jpy when clear, else null; set tax_note to "included" when the text says 税込, "excluded" for 税抜 or 本体価格, otherwise "unknown".
List allergens_stated ONLY if the sign explicitly lists them; list plausible hidden ones for the dish in allergens_likely (these are guesses).
Warnings (prohibitions, staff-only, danger, medicine cautions) go in "warnings" as short English sentences.
Addresses and business names that could be looked up on a map go in items with kind "address" or "place_name".
Never invent text you cannot read: set unreadable true and explain in overall_notes. If this is medicine or a health product, scene_type is "medicine", and you must not give medical advice.
Context: city=$city. User allergies to watch for: ${allergies.isEmpty ? 'none given' : allergies.join(', ')}. OCR hints (may contain errors): ${hints.isEmpty ? 'none' : hints.take(30).join(' | ')}''';

  @override
  Future<EnhancedScene> enhance(
    Uint8List jpeg, {
    List<String> ocrHints = const [],
    List<String> allergies = const [],
    String city = 'Japan',
  }) async {
    final res = await _api.responsesJson(
      model: AiModels.vision,
      instructions: instructions(city: city, allergies: allergies, hints: ocrHints),
      input: [
        {
          'role': 'user',
          'content': [
            {'type': 'input_text', 'text': 'Translate everything readable in this photo.'},
            // Always set detail explicitly: "auto" can mean full resolution on newer models.
            {'type': 'input_image', 'image_url': 'data:image/jpeg;base64,${base64Encode(jpeg)}', 'detail': 'high'},
          ],
        },
      ],
      schemaName: 'japan_scene',
      schema: schema,
      maxOutputTokens: 2000,
    );
    await _usage.addTokens(kind: 'vision', model: AiModels.vision, input: res.usage.input, output: res.usage.output);
    return EnhancedScene.fromJson(res.json);
  }
}

/// Demo and tests: the sample street scene, read "by AI".
class FakeVisionTranslator implements VisionTranslator {
  const FakeVisionTranslator();

  static const scene = EnhancedScene(
    sceneType: 'menu',
    summary: 'A ramen shop front: an exit sign, a lunch price and a small menu board.',
    items: [
      SceneItem(kind: 'sign_line', original: 'ラーメン', romaji: 'rāmen', english: 'Ramen'),
      SceneItem(kind: 'sign_line', original: '出口', romaji: 'deguchi', english: 'Exit'),
      SceneItem(
        kind: 'menu_item',
        original: 'ラーメン',
        romaji: 'rāmen',
        english: 'Ramen (pork-bone broth)',
        notes: 'House special. Rich tonkotsu soup.',
        priceJpy: 980,
        tax: TaxNote.included,
        allergensLikely: ['wheat', 'pork', 'egg', 'soy'],
      ),
      SceneItem(
        kind: 'menu_item',
        original: '餃子',
        romaji: 'gyōza',
        english: 'Pan-fried dumplings',
        priceJpy: 450,
        allergensLikely: ['wheat', 'pork', 'soy'],
      ),
      SceneItem(
        kind: 'menu_item',
        original: 'ビール',
        romaji: 'bīru',
        english: 'Beer',
        priceJpy: 600,
        allergensStated: ['alcohol'],
      ),
    ],
  );

  @override
  Future<EnhancedScene> enhance(
    Uint8List jpeg, {
    List<String> ocrHints = const [],
    List<String> allergies = const [],
    String city = 'Japan',
  }) async => scene;
}

final visionTranslatorProvider = Provider<VisionTranslator?>((ref) {
  if (ref.watch(demoModeProvider)) return const FakeVisionTranslator();
  final api = ref.watch(openAiApiProvider);
  return api == null ? null : OpenAiVisionTranslator(api, ref.watch(usageRepoProvider));
});
