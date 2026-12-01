import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/ai/openai.dart';
import '../../core/ai/usage.dart';
import '../../core/config/settings.dart';
import 'insights.dart';

class WindowLine {
  const WindowLine({required this.fromTraveller, required this.ja, required this.en});
  final bool fromTraveller;
  final String ja;
  final String en;
}

class ExtractionWindow {
  const ExtractionWindow({required this.lines, required this.city, this.destination, this.previousSteps = const []});
  final List<WindowLine> lines;
  final String city;
  final String? destination;
  final List<DirectionStep> previousSteps;
}

/// Reads finished transcript lines and returns places and directions. This is
/// a separate text call: the voice interpreter itself never gets tools.
abstract interface class InsightExtractor {
  Future<Insights> extract(ExtractionWindow window);
}

class OpenAiInsightExtractor implements InsightExtractor {
  OpenAiInsightExtractor(this._api, this._usage);
  final OpenAiApi _api;
  final UsageRepo _usage;

  static const instructions = '''
You extract places and spoken directions from a short interpreter transcript between an English-speaking tourist ("you") and a local ("them") in Japan.
Copy names exactly as written in the transcript; never translate, correct or invent. Return empty values when nothing is present.
A "place" is a specific named venue, station, landmark, shop, hotel, temple/shrine, park, neighbourhood or address that someone recommends, names as a destination, or says is worth visiting.
Do NOT list generic chain stores used as landmarks ("the 7-Eleven on the corner"), generic words ("the station", "a restaurant"), or places only mentioned in passing without a recommendation or destination role.
"directions" is present only if someone explains how to reach somewhere. Steps must be in the order spoken. If previous_steps are provided, return the full revised list (apply corrections like "no, right").
confidence is your certainty (0 to 1) that the item is a real, specific, lookup-able place or a correct step.''';

  static const Map<String, dynamic> schema = {
    'type': 'object',
    'additionalProperties': false,
    'required': ['places', 'directions'],
    'properties': {
      'places': {
        'type': 'array',
        'items': {
          'type': 'object',
          'additionalProperties': false,
          'required': ['name_ja', 'name_en', 'area_hint', 'kind', 'reason', 'confidence', 'quote_src'],
          'properties': {
            'name_ja': {'type': ['string', 'null']},
            'name_en': {'type': ['string', 'null']},
            'area_hint': {'type': ['string', 'null']},
            'kind': {
              'type': 'string',
              'enum': [
                'restaurant', 'cafe', 'bar', 'shop', 'station', 'temple_shrine', 'park', 'museum', 'hotel',
                'attraction', 'neighborhood', 'address', 'other',
              ],
            },
            'reason': {'type': 'string', 'enum': ['recommendation', 'destination', 'landmark', 'mentioned']},
            'confidence': {'type': 'number'},
            'quote_src': {'type': 'string'},
          },
        },
      },
      'directions': {
        'type': 'object',
        'additionalProperties': false,
        'required': ['present', 'destination_ja', 'destination_en', 'steps', 'confidence'],
        'properties': {
          'present': {'type': 'boolean'},
          'destination_ja': {'type': ['string', 'null']},
          'destination_en': {'type': ['string', 'null']},
          'confidence': {'type': 'number'},
          'steps': {
            'type': 'array',
            'items': {
              'type': 'object',
              'additionalProperties': false,
              'required': ['n', 'ja', 'en', 'turn', 'dist_m', 'landmark_ja', 'landmark_en'],
              'properties': {
                'n': {'type': 'integer'},
                'ja': {'type': ['string', 'null']},
                'en': {'type': 'string'},
                'turn': {
                  'type': 'string',
                  'enum': ['straight', 'left', 'right', 'u_turn', 'cross', 'up', 'down', 'other'],
                },
                'dist_m': {'type': ['integer', 'null']},
                'landmark_ja': {'type': ['string', 'null']},
                'landmark_en': {'type': ['string', 'null']},
              },
            },
          },
        },
      },
    },
  };

  static String render(ExtractionWindow w) {
    final b = StringBuffer('city: ${w.city}\n');
    if (w.destination != null) b.writeln('the tourist is asking the way to: ${w.destination}');
    if (w.previousSteps.isNotEmpty) {
      b.writeln('previous_steps: ${[for (final s in w.previousSteps) '${s.n}. ${s.ja ?? s.en}'].join(' | ')}');
    }
    b.writeln('transcript:');
    for (final l in w.lines) {
      final who = l.fromTraveller ? '(you)' : '(them)';
      if (l.ja.isNotEmpty) b.writeln('[JA] $who ${l.ja}');
      if (l.en.isNotEmpty) b.writeln('[EN] $who ${l.en}');
    }
    return b.toString();
  }

  @override
  Future<Insights> extract(ExtractionWindow window) async {
    final res = await _api.responsesJson(
      model: AiModels.extract,
      instructions: instructions,
      input: render(window),
      schemaName: 'transcript_insights',
      schema: schema,
      maxOutputTokens: 500,
    );
    await _usage.addTokens(kind: 'extract', model: AiModels.extract, input: res.usage.input, output: res.usage.output);
    return Insights.fromJson(res.json);
  }
}

/// Demo mode: a few known names and simple direction words, no network.
class RuleBasedExtractor implements InsightExtractor {
  const RuleBasedExtractor();

  static const _names = <(String ja, String en)>[
    ('一蘭', 'Ichiran'),
    ('浅草寺', 'Senso-ji'),
    ('明治神宮', 'Meiji Jingu'),
    ('東京駅', 'Tokyo Station'),
    ('代々木公園', 'Yoyogi Park'),
    ('伏見稲荷', 'Fushimi Inari'),
  ];
  static final _recommend = RegExp('おすすめ|オススメ|おいしい|美味しい|有名|行ってみて');
  static final _direction = RegExp('まっすぐ|左|右|曲が|信号|交差点');
  static const _landmarks = {'セブンイレブン': 'the 7-Eleven', '信号': 'the traffic light', '角': 'the corner', '交差点': 'the intersection'};

  @override
  Future<Insights> extract(ExtractionWindow window) async {
    if (window.lines.isEmpty) return const Insights();
    final last = window.lines.last;
    final ja = last.ja;
    final places = <PlaceInsight>[];
    if (!last.fromTraveller && _recommend.hasMatch(ja)) {
      for (final (nameJa, nameEn) in _names) {
        if (ja.contains(nameJa)) {
          places.add(
            PlaceInsight(
              nameJa: nameJa,
              nameEn: nameEn,
              areaHint: ja.contains('渋谷') ? '渋谷' : null,
              reason: 'recommendation',
              confidence: 0.9,
              quote: ja,
            ),
          );
        }
      }
    }
    final steps = <DirectionStep>[];
    if (!last.fromTraveller && _direction.hasMatch(ja)) {
      for (final clause in ja.split(RegExp('[、。]')).map((c) => c.trim()).where((c) => c.isNotEmpty)) {
        final metres = RegExp(r'(\d+)\s*メートル').firstMatch(clause);
        String? landmark;
        _landmarks.forEach((k, v) {
          if (clause.contains(k)) landmark ??= v;
        });
        final at = landmark == null ? '' : ' at $landmark';
        final DirectionStep? step;
        if (clause.contains('まっすぐ')) {
          step = DirectionStep(
            n: steps.length + 1,
            ja: clause,
            en: 'Go straight${metres == null ? '' : ', about ${metres.group(1)} m'}',
            turn: Turn.straight,
            distM: metres == null ? null : int.tryParse(metres.group(1)!),
          );
        } else if (clause.contains('左側') || clause.contains('右側')) {
          final right = clause.contains('右側');
          step = DirectionStep(n: steps.length + 1, ja: clause, en: 'It is on your ${right ? 'right' : 'left'}');
        } else if (clause.contains('左')) {
          step = DirectionStep(n: steps.length + 1, ja: clause, en: 'Turn left$at', turn: Turn.left);
        } else if (clause.contains('右')) {
          step = DirectionStep(n: steps.length + 1, ja: clause, en: 'Turn right$at', turn: Turn.right);
        } else {
          step = null;
        }
        if (step != null) steps.add(step);
      }
    }
    return Insights(places: places, steps: steps, destEn: window.destination, directionsConfidence: steps.isEmpty ? 0 : 0.8);
  }
}

/// Null when there is no way to extract (no key and not in demo mode).
final insightExtractorProvider = Provider<InsightExtractor?>((ref) {
  if (ref.watch(demoModeProvider)) return const RuleBasedExtractor();
  final api = ref.watch(openAiApiProvider);
  return api == null ? null : OpenAiInsightExtractor(api, ref.watch(usageRepoProvider));
});
