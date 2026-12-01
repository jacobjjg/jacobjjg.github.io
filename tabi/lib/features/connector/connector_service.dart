import 'dart:async';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart' hide TalkBubble;
import '../../core/destination/pack.dart';
import '../../core/geo/geo.dart';
import '../../core/geo/location.dart';
import '../../core/geo/places.dart';
import '../../core/providers.dart';
import '../../core/util/failure.dart';
import '../../core/util/text_utils.dart';
import '../map/places_repo.dart';
import '../talk/interpreter.dart';
import '../talk/talk_controller.dart';
import 'extractor.dart';
import 'insights.dart';

/// The link between the interpreter and the map: recommendations become place
/// suggestions, spoken directions become steps. Never delays translation.
class ConnectorService {
  ConnectorService(this._ref);
  final Ref _ref;

  String? _lastDirectionsId;
  DateTime? _lastDirectionsAt;

  AppDatabase get _db => _ref.read(dbProvider);
  DateTime _now() => _ref.read(clockProvider)();

  /// Cheap check that saves a model call for small talk.
  bool worthExtracting(String ja, String en, TalkContext context) {
    final pack = _ref.read(packProvider);
    final text = '$ja $en'.trim();
    if (text.runes.length < 4) return false;
    if (context == TalkContext.directions) return true;
    final lower = en.toLowerCase();
    return pack.triggersJa.any(ja.contains) || pack.triggersEn.any(lower.contains);
  }

  Future<void> onBubble(ClosedBubble closed) async {
    final settings = _ref.read(settingsProvider);
    final demo = _ref.read(demoModeProvider);
    if (!settings.connectorEnabled) return;
    if (!demo && !settings.consentPlaces) return;
    if (!demo && !_ref.read(isOnlineProvider)) return;
    final extractor = _ref.read(insightExtractorProvider);
    if (extractor == null) return;
    final b = closed.bubble;
    if (!worthExtracting(b.japanese, b.english, closed.context)) return;

    final pack = _ref.read(packProvider);
    final talk = _ref.read(talkProvider);
    final within = _lastDirectionsAt != null && _now().difference(_lastDirectionsAt!).inSeconds <= 90;
    final previous = within && _lastDirectionsId != null ? await _stepsOf(_lastDirectionsId!) : const <DirectionStep>[];
    try {
      final insights = await extractor.extract(
        ExtractionWindow(
          lines: [
            for (final r in closed.recent)
              WindowLine(fromTraveller: r.speaker == Speaker.you, ja: r.japanese, en: r.english),
          ],
          city: settings.tripCities.isEmpty ? pack.displayName : settings.tripCities.first,
          destination: talk.destinationName,
          previousSteps: previous,
        ),
      );
      for (final p in insights.places) {
        if (p.reason == 'landmark' || p.reason == 'mentioned' || p.confidence < 0.35) continue;
        await _suggest(p, b.id, b.japanese, b.english, autoAdd: settings.connectorAutoAdd);
      }
      if (insights.steps.isNotEmpty && insights.directionsConfidence >= 0.5) {
        await _saveDirections(insights, b.id, b.japanese, replaceId: within ? _lastDirectionsId : null);
      }
    } on AppFailure {
      // Place detection is a convenience: fail quietly, never interrupt Talk.
    } on Object {
      // Same: a malformed reply must not surface as an error.
    }
  }

  Future<void> _suggest(PlaceInsight p, String bubbleId, String ja, String en, {required bool autoAdd}) async {
    final places = _ref.read(placesClientProvider);
    if (places == null || p.query.isEmpty) return;
    final pack = _ref.read(packProvider);
    final here = await _ref.read(locationProvider).current();
    final bias = here ?? GeoPoint(pack.defaultCenter.lat, pack.defaultCenter.lng);
    final hits = await places.textSearch(p.query, bias: bias, max: 3);
    if (hits.isEmpty) return;
    final hit = hits.first;
    PlaceInfo? jaInfo;
    try {
      jaInfo = await places.details(hit.placeId, language: 'ja');
    } on AppFailure {
      jaInfo = null;
    }
    final score = p.confidence * _match(p, hit, jaInfo);
    if (score < 0.35) return;

    // One suggestion per place per day, and none for places already saved.
    if (await _ref.read(placesRepoProvider).byGoogleId(hit.placeId) != null) return;
    final since = _now().subtract(const Duration(hours: 24));
    final recent = await (_db.select(_db.suggestions)..where((s) => s.createdAt.isBiggerThanValue(since))).get();
    for (final r in recent) {
      if (PlaceSuggestion.fromRow(id: r.id, payloadJson: r.payloadJson, score: r.score).en.placeId == hit.placeId) {
        return;
      }
    }

    final suggestion = PlaceSuggestion(
      id: const Uuid().v4(),
      en: hit,
      ja: jaInfo,
      score: score,
      quoteJa: ja,
      quoteEn: en,
      bubbleId: bubbleId,
    );
    await _db.into(_db.suggestions).insert(
          SuggestionsCompanion.insert(
            id: suggestion.id,
            payloadJson: suggestion.payload(),
            score: score,
            bubbleId: Value(bubbleId),
            createdAt: _now(),
          ),
        );
    if (autoAdd && score >= 0.8) await accept(suggestion);
  }

  /// How well the search result matches the name that was spoken (0..1).
  double _match(PlaceInsight p, PlaceInfo en, PlaceInfo? ja) {
    double one(String? said, String? found) {
      if (said == null || found == null || said.isEmpty || found.isEmpty) return 0;
      final a = said.toLowerCase().replaceAll(RegExp(r'[\s\-・]'), '');
      final b = found.toLowerCase().replaceAll(RegExp(r'[\s\-・]'), '');
      if (a == b) return 1;
      if (b.contains(a) || a.contains(b)) return 0.9;
      return similarity(a, b);
    }

    return [one(p.nameJa, ja?.name), one(p.nameEn, en.name), one(p.nameJa, en.name), one(p.nameEn, ja?.name)]
        .reduce((a, b) => a > b ? a : b);
  }

  Future<List<DirectionStep>> _stepsOf(String id) async {
    final row = await (_db.select(_db.localDirections)..where((d) => d.id.equals(id))).getSingleOrNull();
    return row == null ? const [] : CapturedDirections.decode(row.stepsJson).steps;
  }

  Future<void> _saveDirections(Insights insights, String bubbleId, String quoteJa, {String? replaceId}) async {
    final steps = [
      for (var i = 0; i < insights.steps.length; i++)
        DirectionStep(
          n: i + 1,
          ja: insights.steps[i].ja,
          en: insights.steps[i].en,
          turn: insights.steps[i].turn,
          distM: insights.steps[i].distM,
        ),
    ];
    final id = replaceId ?? const Uuid().v4();
    final existingBubble = replaceId == null ? null : CapturedDirections.decode((await _rowOf(id))?.stepsJson ?? '{}').bubbleId;
    await _db.into(_db.localDirections).insertOnConflictUpdate(
          LocalDirectionsCompanion.insert(
            id: id,
            destNameJa: Value(insights.destJa),
            destNameEn: Value(insights.destEn ?? _ref.read(talkProvider).destinationName),
            quoteJa: Value(quoteJa),
            stepsJson: CapturedDirections.encode(steps, existingBubble ?? bubbleId),
            createdAt: _now(),
          ),
        );
    _lastDirectionsId = id;
    _lastDirectionsAt = _now();
  }

  Future<LocalDirection?> _rowOf(String id) =>
      (_db.select(_db.localDirections)..where((d) => d.id.equals(id))).getSingleOrNull();

  /// Saves the suggested place to "Recommended by locals". Returns the place id.
  Future<String> accept(PlaceSuggestion s) async {
    final placeId = await _ref.read(placesRepoProvider).save(
          en: s.en,
          ja: s.ja,
          source: PlaceSource.talk,
          quoteJa: s.quoteJa,
          quoteEn: s.quoteEn,
          listKey: 'locals',
        );
    await (_db.update(_db.suggestions)..where((x) => x.id.equals(s.id))).write(
      SuggestionsCompanion(status: const Value(SuggestionStatus.accepted), resolvedPlaceId: Value(placeId)),
    );
    return placeId;
  }

  Future<void> undoAccept(PlaceSuggestion s, String placeId) async {
    await _ref.read(placesRepoProvider).remove(placeId);
    await (_db.update(_db.suggestions)..where((x) => x.id.equals(s.id))).write(
      const SuggestionsCompanion(status: Value(SuggestionStatus.pending), resolvedPlaceId: Value(null)),
    );
  }

  Future<void> dismiss(PlaceSuggestion s) => (_db.update(_db.suggestions)..where((x) => x.id.equals(s.id)))
      .write(const SuggestionsCompanion(status: Value(SuggestionStatus.dismissed)));

  Future<void> setFollowIndex(String id, int index) => (_db.update(_db.localDirections)..where((d) => d.id.equals(id)))
      .write(LocalDirectionsCompanion(followIndex: Value(index)));
}

/// Created once (the app shell watches it) and listens for finished bubbles.
final connectorProvider = Provider<ConnectorService>((ref) {
  final service = ConnectorService(ref);
  final sub = ref.watch(closedBubblesProvider).stream.listen((b) => unawaited(service.onBubble(b)));
  ref.onDispose(sub.cancel);
  return service;
});

/// Suggestions from the last 24 hours that are pending or accepted.
final recentSuggestionsProvider = StreamProvider<List<PlaceSuggestion>>((ref) {
  final db = ref.watch(dbProvider);
  final since = ref.watch(clockProvider)().subtract(const Duration(hours: 24));
  final q = db.select(db.suggestions)
    ..where(
      (s) =>
          s.createdAt.isBiggerThanValue(since) &
          s.status.isIn([SuggestionStatus.pending.name, SuggestionStatus.accepted.name]),
    )
    ..orderBy([(s) => OrderingTerm.desc(s.createdAt)]);
  return q.watch().map(
        (rows) => [
          for (final r in rows)
            PlaceSuggestion.fromRow(
              id: r.id,
              payloadJson: r.payloadJson,
              score: r.score,
              bubbleId: r.bubbleId,
              accepted: r.status == SuggestionStatus.accepted,
              resolvedPlaceId: r.resolvedPlaceId,
            ),
        ],
      );
});

final pendingSuggestionsProvider = Provider<List<PlaceSuggestion>>(
  (ref) => (ref.watch(recentSuggestionsProvider).value ?? const []).where((s) => !s.accepted).toList(),
);

final capturedDirectionsProvider = StreamProvider<List<CapturedDirections>>((ref) {
  final db = ref.watch(dbProvider);
  final q = db.select(db.localDirections)
    ..orderBy([(d) => OrderingTerm.desc(d.createdAt)])
    ..limit(20);
  return q.watch().map((rows) {
    return [
      for (final r in rows)
        () {
          final d = CapturedDirections.decode(r.stepsJson);
          return CapturedDirections(
            id: r.id,
            steps: d.steps,
            destJa: r.destNameJa,
            destEn: r.destNameEn,
            bubbleId: d.bubbleId,
            followIndex: r.followIndex,
          );
        }(),
    ];
  });
});
