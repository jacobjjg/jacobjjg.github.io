import 'dart:async';

import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kana_kit/kana_kit.dart';
import 'package:uuid/uuid.dart';

import '../../core/ai/openai.dart';
import '../../core/ai/usage.dart';
import '../../core/config/settings.dart';
import '../../core/data/db.dart' hide TalkBubble;
import '../../core/providers.dart';
import '../../core/util/failure.dart';
import '../../core/util/keep_awake.dart';
import '../../core/util/text_utils.dart';
import 'bubbles.dart';
import 'interpreter.dart';
import 'scripted_interpreter.dart';
import 'translate_interpreter.dart';

enum TalkStatus { idle, warming, live, paused, failed }

enum TalkActivity { quiet, hearing, translating, speaking }

enum TalkContext { general, food, directions, shopping, hotel, transport, medical }

class TalkViewState {
  const TalkViewState({
    this.status = TalkStatus.idle,
    this.activity = TalkActivity.quiet,
    this.mode = TalkMode.auto,
    this.layout = TalkLayout.chat,
    this.context = TalkContext.general,
    this.bubbles = const [],
    this.failure,
    this.needsConsent = false,
    this.heldLeg,
    this.destinationName,
  });

  final TalkStatus status;
  final TalkActivity activity;
  final TalkMode mode;
  final TalkLayout layout;
  final TalkContext context;
  final List<TalkBubble> bubbles;
  final AppFailure? failure;
  final bool needsConsent;
  final Leg? heldLeg;

  /// Set when Talk was opened from the map's "Ask a local".
  final String? destinationName;

  bool get running => status == TalkStatus.live || status == TalkStatus.warming;

  TalkViewState copyWith({
    TalkStatus? status,
    TalkActivity? activity,
    TalkMode? mode,
    TalkLayout? layout,
    TalkContext? context,
    List<TalkBubble>? bubbles,
    AppFailure? failure,
    bool clearFailure = false,
    bool? needsConsent,
    Leg? heldLeg,
    bool clearHeld = false,
    String? destinationName,
  }) =>
      TalkViewState(
        status: status ?? this.status,
        activity: activity ?? this.activity,
        mode: mode ?? this.mode,
        layout: layout ?? this.layout,
        context: context ?? this.context,
        bubbles: bubbles ?? this.bubbles,
        failure: clearFailure ? null : (failure ?? this.failure),
        needsConsent: needsConsent ?? this.needsConsent,
        heldLeg: clearHeld ? null : (heldLeg ?? this.heldLeg),
        destinationName: destinationName ?? this.destinationName,
      );
}

/// The interpreter in use: scripted in demo mode, OpenAI when a key is saved,
/// otherwise none (the screen then explains how to add a key).
final interpreterClientProvider = Provider<InterpreterClient?>((ref) {
  if (ref.watch(demoModeProvider)) {
    final client = ScriptedInterpreter();
    ref.onDispose(client.stop);
    return client;
  }
  final api = ref.watch(openAiApiProvider);
  if (api == null) return null;
  final keep = ref.watch(settingsProvider.select((s) => s.keepSourceTranscript));
  final usage = ref.watch(usageRepoProvider);
  final client = TranslateInterpreter(
    api: api,
    keepTranscript: keep,
    onStreamClosed: (seconds, {required withTranscript}) => unawaited(
      usage.addStream(seconds: seconds, withTranscript: withTranscript, model: AiModels.translate),
    ),
  );
  ref.onDispose(client.stop);
  return client;
});

/// Finished bubbles, for the Connector (place and direction detection).
class ClosedBubble {
  const ClosedBubble(this.bubble, this.context, this.recent);
  final TalkBubble bubble;
  final TalkContext context;

  /// The last few finished bubbles including this one, oldest first.
  final List<TalkBubble> recent;
}

final closedBubblesProvider = Provider<StreamController<ClosedBubble>>((ref) {
  final c = StreamController<ClosedBubble>.broadcast();
  ref.onDispose(c.close);
  return c;
});

class TalkController extends Notifier<TalkViewState> {
  final _assembler = BubbleAssembler(newId: () => const Uuid().v4());
  static const _kana = KanaKit();
  StreamSubscription<InterpreterEvent>? _sub;
  Timer? _ticker;
  DateTime _lastActivity = DateTime.fromMillisecondsSinceEpoch(0);
  final Set<Leg> _open = {};
  String? _sessionId;

  DateTime _now() => ref.read(clockProvider)();

  @override
  TalkViewState build() {
    final s = ref.read(settingsProvider);
    ref.onDispose(() {
      _ticker?.cancel();
      _sub?.cancel();
    });
    return TalkViewState(mode: s.talkMode, layout: s.talkLayout);
  }

  Set<Leg> _needed(TalkMode mode) => switch (mode) {
        TalkMode.auto => Leg.values.toSet(),
        TalkMode.hold => {Leg.toJa},
        TalkMode.listen => {Leg.toEn},
      };

  /// Starts (or resumes) interpreting. Checks consent, key and the daily cap.
  Future<void> start() async {
    if (state.running) return;
    final settings = ref.read(settingsProvider);
    final demo = ref.read(demoModeProvider);
    if (!demo && !settings.consentVoice) {
      state = state.copyWith(needsConsent: true);
      return;
    }
    final client = ref.read(interpreterClientProvider);
    if (client == null) {
      state = state.copyWith(status: TalkStatus.failed, failure: const MissingKeyFailure('OpenAI'));
      return;
    }
    if (!demo && !ref.read(isOnlineProvider)) {
      state = state.copyWith(status: TalkStatus.failed, failure: const OfflineFailure());
      return;
    }
    if (!demo && await ref.read(usageRepoProvider).costTodayUsd() >= settings.dailyCapUsd && settings.dailyCapUsd > 0) {
      state = state.copyWith(status: TalkStatus.failed, failure: const CapReachedFailure());
      return;
    }

    state = state.copyWith(
      status: TalkStatus.warming,
      activity: TalkActivity.quiet,
      clearFailure: true,
      needsConsent: false,
      clearHeld: true,
    );
    _open.clear();
    _lastActivity = _now();
    ref.read(keepAwakeProvider).on();
    // Not awaited: a cancel future from another zone can stall under a fake clock.
    unawaited(_sub?.cancel());
    _sub = client.events.listen(_onEvent);
    _ticker?.cancel();
    _ticker = Timer.periodic(const Duration(milliseconds: 300), (_) => _tick());
    client.setEnglishAudio(on: settings.speakEnglishAloud == TriState.on);
    await _beginSession();
    await client.start(state.mode);
  }

  Future<void> _beginSession() async {
    final db = ref.read(dbProvider);
    _sessionId = const Uuid().v4();
    await db.into(db.talkSessions).insert(
          TalkSessionsCompanion.insert(
            id: _sessionId!,
            startedAt: _now(),
            context: Value(state.context.name),
            mode: Value(state.mode.name),
          ),
        );
  }

  void _onEvent(InterpreterEvent event) {
    final now = _now();
    switch (event) {
      case LinkChanged(:final leg, :final phase):
        if (phase == LinkPhase.open) {
          _open.add(leg);
          if (_open.containsAll(_needed(state.mode)) || state.mode == TalkMode.hold) {
            state = state.copyWith(status: TalkStatus.live);
          }
        } else if (phase == LinkPhase.closed) {
          _open.remove(leg);
        }
      case InputDelta():
        _lastActivity = now;
        if (state.activity == TalkActivity.quiet) state = state.copyWith(activity: TalkActivity.hearing);
      case OutputDelta():
        _lastActivity = now;
        if (state.activity != TalkActivity.speaking) state = state.copyWith(activity: TalkActivity.translating);
      case AudioStarted():
        _lastActivity = now;
        state = state.copyWith(activity: TalkActivity.speaking);
      case AudioStopped():
        _lastActivity = now;
        state = state.copyWith(activity: TalkActivity.quiet);
      case InterpreterFailed(:final failure):
        unawaited(_halt(TalkStatus.failed, failure: failure));
        return;
    }
    final closed = _assembler.apply(event, now);
    _publish(closed);
  }

  void _tick() {
    if (!state.running) return;
    final now = _now();
    _publish(_assembler.tick(now));
    final idle = ref.read(settingsProvider).idleSeconds;
    if (state.status == TalkStatus.live && now.difference(_lastActivity).inSeconds >= idle) {
      unawaited(_halt(TalkStatus.paused));
    }
  }

  void _publish(List<TalkBubble> closed) {
    for (final b in closed) {
      final romaji = _localRomaji(b.japanese);
      if (romaji != null) _assembler.update(b.id, (x) => x.copyWith(romaji: romaji));
    }
    state = state.copyWith(bubbles: _assembler.bubbles);
    if (closed.isEmpty) return;
    final done = _assembler.bubbles.where((b) => !b.open).toList();
    for (final b in closed) {
      final current = done.firstWhere((x) => x.id == b.id, orElse: () => b);
      unawaited(_persist(current));
      final i = done.indexWhere((x) => x.id == b.id);
      final recent = done.sublist(i < 3 ? 0 : i - 3, i < 0 ? done.length : i + 1);
      ref.read(closedBubblesProvider).add(ClosedBubble(current, state.context, recent));
    }
  }

  /// Romaji for kana-only text is made on the phone. Text with kanji gets its
  /// reading later from the reading service, when one is available.
  String? _localRomaji(String japanese) {
    if (!isKanaOnly(japanese)) return null;
    try {
      return _kana.toRomaji(japanese);
    } on Object {
      return null;
    }
  }

  Future<void> _persist(TalkBubble b) async {
    final id = _sessionId;
    if (id == null) return;
    final db = ref.read(dbProvider);
    await db.into(db.talkBubbles).insertOnConflictUpdate(
          TalkBubblesCompanion.insert(
            id: b.id,
            sessionId: id,
            speaker: b.speaker.name,
            srcText: b.srcText,
            dstText: b.dstText,
            romaji: Value(b.romaji),
            startedAt: b.startedAt,
            favorited: Value(b.favorited),
            reported: Value(b.reported),
          ),
        );
  }

  Future<void> _halt(TalkStatus status, {AppFailure? failure}) async {
    _ticker?.cancel();
    _ticker = null;
    unawaited(_sub?.cancel());
    _sub = null;
    await ref.read(interpreterClientProvider)?.stop();
    ref.read(keepAwakeProvider).off();
    _publish(_assembler.tick(_now().add(const Duration(seconds: 10))));
    final id = _sessionId;
    if (id != null) {
      final db = ref.read(dbProvider);
      await (db.update(db.talkSessions)..where((t) => t.id.equals(id)))
          .write(TalkSessionsCompanion(endedAt: Value(_now())));
    }
    state = state.copyWith(
      status: status,
      activity: TalkActivity.quiet,
      failure: failure,
      clearFailure: failure == null,
      clearHeld: true,
      bubbles: _assembler.bubbles,
    );
  }

  /// Stops and releases the microphone. The transcript stays on screen.
  Future<void> pause() => _halt(TalkStatus.paused);

  Future<void> toggle() => state.running ? pause() : start();

  Future<void> grantConsent() async {
    await ref.read(settingsProvider.notifier).update({'consentVoice': true});
    state = state.copyWith(needsConsent: false);
    await start();
  }

  void dismissConsent() => state = state.copyWith(needsConsent: false);

  Future<void> setMode(TalkMode mode) async {
    if (mode == state.mode) return;
    final wasRunning = state.running;
    if (wasRunning) await _halt(TalkStatus.paused);
    state = state.copyWith(mode: mode);
    await ref.read(settingsProvider.notifier).update({'talkMode': mode.name});
    if (wasRunning) await start();
  }

  Future<void> setLayout(TalkLayout layout) async {
    state = state.copyWith(layout: layout);
    await ref.read(settingsProvider.notifier).update({'talkLayout': layout.name});
  }

  void setContext(TalkContext context, {String? destinationName}) =>
      state = state.copyWith(context: context, destinationName: destinationName);

  /// Hold mode: a direction button went down ([leg]) or up (null).
  Future<void> hold(Leg? leg) async {
    if (state.mode != TalkMode.hold) return;
    if (leg != null && !state.running) await start();
    ref.read(interpreterClientProvider)?.hold(leg);
    _lastActivity = _now();
    state = leg == null ? state.copyWith(clearHeld: true) : state.copyWith(heldLeg: leg);
  }

  void setEnglishAudio({required bool on}) => ref.read(interpreterClientProvider)?.setEnglishAudio(on: on);

  Future<void> toggleFavorite(String id) async {
    _assembler.update(id, (b) => b.copyWith(favorited: !b.favorited));
    state = state.copyWith(bubbles: _assembler.bubbles);
    final b = _assembler.bubbles.firstWhere((x) => x.id == id);
    await _persist(b);
  }

  Future<void> report(String id) async {
    _assembler.update(id, (b) => b.copyWith(reported: true));
    state = state.copyWith(bubbles: _assembler.bubbles);
    await _persist(_assembler.bubbles.firstWhere((x) => x.id == id));
  }

  void setRomaji(String id, String romaji) {
    _assembler.update(id, (b) => b.copyWith(romaji: romaji));
    state = state.copyWith(bubbles: _assembler.bubbles);
  }

  Future<void> clearTranscript() async {
    if (state.running) await _halt(TalkStatus.idle);
    _assembler.clear();
    state = state.copyWith(bubbles: const [], status: TalkStatus.idle, clearFailure: true);
  }
}

final talkProvider = NotifierProvider<TalkController, TalkViewState>(TalkController.new);
