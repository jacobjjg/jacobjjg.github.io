import 'dart:convert';

import '../../core/geo/geo.dart';
import '../../core/geo/places.dart';

/// A place someone recommended or named as a destination.
class PlaceInsight {
  const PlaceInsight({
    this.nameJa,
    this.nameEn,
    this.areaHint,
    required this.reason,
    required this.confidence,
    this.quote,
  });

  factory PlaceInsight.fromJson(Map<String, dynamic> j) => PlaceInsight(
        nameJa: j['name_ja'] as String?,
        nameEn: j['name_en'] as String?,
        areaHint: j['area_hint'] as String?,
        reason: j['reason'] as String? ?? 'mentioned',
        confidence: (j['confidence'] as num?)?.toDouble() ?? 0,
        quote: j['quote_src'] as String?,
      );

  final String? nameJa;
  final String? nameEn;
  final String? areaHint;
  final String reason; // recommendation | destination | landmark | mentioned
  final double confidence;
  final String? quote;

  String get query => [nameJa ?? nameEn ?? '', if (areaHint != null && !(nameJa ?? '').contains(areaHint!)) areaHint!]
      .where((s) => s.isNotEmpty)
      .join(' ');
}

enum Turn { straight, left, right, uTurn, cross, up, down, other }

class DirectionStep {
  const DirectionStep({required this.n, this.ja, required this.en, this.turn = Turn.other, this.distM});

  factory DirectionStep.fromJson(Map<String, dynamic> j) => DirectionStep(
        n: (j['n'] as num?)?.toInt() ?? 0,
        ja: j['ja'] as String?,
        en: j['en'] as String? ?? '',
        turn: switch (j['turn']) {
          'straight' => Turn.straight,
          'left' => Turn.left,
          'right' => Turn.right,
          'u_turn' => Turn.uTurn,
          'cross' => Turn.cross,
          'up' => Turn.up,
          'down' => Turn.down,
          _ => Turn.other,
        },
        distM: (j['dist_m'] as num?)?.toInt(),
      );

  final int n;
  final String? ja;
  final String en;
  final Turn turn;
  final int? distM;

  Map<String, dynamic> toJson() => {
        'n': n,
        'ja': ja,
        'en': en,
        'turn': switch (turn) { Turn.uTurn => 'u_turn', _ => turn.name },
        'dist_m': distM,
      };
}

class Insights {
  const Insights({this.places = const [], this.steps = const [], this.destJa, this.destEn, this.directionsConfidence = 0});

  /// Parses the extractor's JSON (docs/05-ai-contracts.md section 4).
  factory Insights.fromJson(Map<String, dynamic> j) {
    final d = j['directions'] as Map<String, dynamic>? ?? const {};
    final present = d['present'] == true;
    return Insights(
      places: [for (final p in (j['places'] as List? ?? const [])) PlaceInsight.fromJson(p as Map<String, dynamic>)],
      steps: present
          ? [for (final s in (d['steps'] as List? ?? const [])) DirectionStep.fromJson(s as Map<String, dynamic>)]
          : const [],
      destJa: d['destination_ja'] as String?,
      destEn: d['destination_en'] as String?,
      directionsConfidence: present ? (d['confidence'] as num?)?.toDouble() ?? 0 : 0,
    );
  }

  final List<PlaceInsight> places;
  final List<DirectionStep> steps;
  final String? destJa;
  final String? destEn;
  final double directionsConfidence;
}

/// A resolved place waiting for the traveller to add or dismiss it.
class PlaceSuggestion {
  const PlaceSuggestion({
    required this.id,
    required this.en,
    this.ja,
    required this.score,
    this.quoteJa,
    this.quoteEn,
    this.bubbleId,
    this.accepted = false,
    this.resolvedPlaceId,
  });

  final String id;
  final PlaceInfo en;
  final PlaceInfo? ja;
  final double score;
  final String? quoteJa;
  final String? quoteEn;
  final String? bubbleId;
  final bool accepted;
  final String? resolvedPlaceId;

  bool get maybe => score < 0.6;

  static Map<String, dynamic> _info(PlaceInfo p) => {
        'placeId': p.placeId,
        'name': p.name,
        'lat': p.location.lat,
        'lng': p.location.lng,
        'address': p.address,
        'type': p.type,
        'phone': p.phone,
      };

  static PlaceInfo _fromInfo(Map<String, dynamic> j) => PlaceInfo(
        placeId: j['placeId'] as String,
        name: j['name'] as String,
        location: GeoPoint((j['lat'] as num).toDouble(), (j['lng'] as num).toDouble()),
        address: j['address'] as String?,
        type: j['type'] as String?,
        phone: j['phone'] as String?,
      );

  String payload() => jsonEncode({
        'en': _info(en),
        if (ja != null) 'ja': _info(ja!),
        'quoteJa': quoteJa,
        'quoteEn': quoteEn,
      });

  static PlaceSuggestion fromRow({
    required String id,
    required String payloadJson,
    required double score,
    String? bubbleId,
    bool accepted = false,
    String? resolvedPlaceId,
  }) {
    final j = jsonDecode(payloadJson) as Map<String, dynamic>;
    return PlaceSuggestion(
      id: id,
      en: _fromInfo(j['en'] as Map<String, dynamic>),
      ja: j['ja'] == null ? null : _fromInfo(j['ja'] as Map<String, dynamic>),
      score: score,
      quoteJa: j['quoteJa'] as String?,
      quoteEn: j['quoteEn'] as String?,
      bubbleId: bubbleId,
      accepted: accepted,
      resolvedPlaceId: resolvedPlaceId,
    );
  }
}

/// Spoken directions captured from a conversation.
class CapturedDirections {
  const CapturedDirections({
    required this.id,
    required this.steps,
    this.destJa,
    this.destEn,
    this.bubbleId,
    this.followIndex = 0,
  });

  final String id;
  final List<DirectionStep> steps;
  final String? destJa;
  final String? destEn;
  final String? bubbleId;
  final int followIndex;

  static String encode(List<DirectionStep> steps, String? bubbleId) =>
      jsonEncode({'bubbleId': bubbleId, 'steps': [for (final s in steps) s.toJson()]});

  static ({List<DirectionStep> steps, String? bubbleId}) decode(String json) {
    final j = jsonDecode(json) as Map<String, dynamic>;
    return (
      steps: [for (final s in (j['steps'] as List? ?? const [])) DirectionStep.fromJson(s as Map<String, dynamic>)],
      bubbleId: j['bubbleId'] as String?,
    );
  }
}
