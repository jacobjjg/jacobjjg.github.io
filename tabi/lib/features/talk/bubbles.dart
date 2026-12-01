import 'interpreter.dart';

class TalkBubble {
  const TalkBubble({
    required this.id,
    required this.speaker,
    required this.srcText,
    required this.dstText,
    required this.startedAt,
    this.open = true,
    this.romaji,
    this.favorited = false,
    this.reported = false,
  });

  final String id;
  final Speaker speaker;

  /// What was actually said (source language).
  final String srcText;

  /// The translation.
  final String dstText;
  final DateTime startedAt;
  final bool open;
  final String? romaji;
  final bool favorited;
  final bool reported;

  /// The Japanese side of this exchange, whichever direction it went.
  String get japanese => speaker == Speaker.you ? dstText : srcText;
  String get english => speaker == Speaker.you ? srcText : dstText;

  TalkBubble copyWith({
    String? srcText,
    String? dstText,
    bool? open,
    String? romaji,
    bool? favorited,
    bool? reported,
  }) =>
      TalkBubble(
        id: id,
        speaker: speaker,
        srcText: srcText ?? this.srcText,
        dstText: dstText ?? this.dstText,
        startedAt: startedAt,
        open: open ?? this.open,
        romaji: romaji ?? this.romaji,
        favorited: favorited ?? this.favorited,
        reported: reported ?? this.reported,
      );
}

/// Builds chat bubbles from the translation streams. The model has no turns,
/// so a bubble is one leg's contiguous output: it opens at the first output
/// delta and closes when that leg's audio stops or after a pause.
class BubbleAssembler {
  BubbleAssembler({required this.newId, this.gap = const Duration(milliseconds: 1400)});

  final String Function() newId;
  final Duration gap;

  final List<TalkBubble> _bubbles = [];
  final Map<Leg, int> _openIndex = {};
  final Map<Leg, DateTime> _lastOutput = {};
  final Map<Leg, StringBuffer> _pendingInput = {};
  final Map<Leg, DateTime> _lastInput = {};

  List<TalkBubble> get bubbles => List.unmodifiable(_bubbles);

  /// Applies an event. Returns the bubbles that just closed, if any.
  List<TalkBubble> apply(InterpreterEvent event, DateTime now) {
    final closed = <TalkBubble>[];
    switch (event) {
      case InputDelta(:final leg, :final text):
        final i = _openIndex[leg];
        if (i != null) {
          _bubbles[i] = _bubbles[i].copyWith(srcText: _bubbles[i].srcText + text);
        } else {
          (_pendingInput[leg] ??= StringBuffer()).write(text);
        }
        _lastInput[leg] = now;
      case OutputDelta(:final leg, :final text):
        var i = _openIndex[leg];
        if (i == null) {
          _bubbles.add(
            TalkBubble(
              id: newId(),
              speaker: leg.speaker,
              srcText: (_pendingInput.remove(leg)?.toString() ?? '').trimLeft(),
              dstText: '',
              startedAt: now,
            ),
          );
          i = _bubbles.length - 1;
          _openIndex[leg] = i;
        }
        _bubbles[i] = _bubbles[i].copyWith(dstText: _bubbles[i].dstText + text);
        _lastOutput[leg] = now;
      case AudioStopped(:final leg):
        final c = _close(leg);
        if (c != null) closed.add(c);
      case LinkChanged(:final leg, :final phase):
        if (phase == LinkPhase.closed) {
          final c = _close(leg);
          if (c != null) closed.add(c);
        }
      case AudioStarted() || InterpreterFailed():
        break;
    }
    return closed;
  }

  /// Call a few times a second: closes bubbles after a pause and drops source
  /// text from a leg that stayed silent (it heard its own target language).
  List<TalkBubble> tick(DateTime now) {
    final closed = <TalkBubble>[];
    for (final leg in Leg.values) {
      final last = _lastOutput[leg];
      if (_openIndex[leg] != null && last != null && now.difference(last) >= gap) {
        final lastIn = _lastInput[leg];
        // Still receiving source text: the speaker has not finished.
        if (lastIn != null && now.difference(lastIn) < gap) continue;
        final c = _close(leg);
        if (c != null) closed.add(c);
      }
      final lastIn = _lastInput[leg];
      if (_openIndex[leg] == null && lastIn != null && now.difference(lastIn) >= const Duration(seconds: 4)) {
        _pendingInput.remove(leg);
        _lastInput.remove(leg);
      }
    }
    return closed;
  }

  TalkBubble? _close(Leg leg) {
    final i = _openIndex.remove(leg);
    _lastOutput.remove(leg);
    if (i == null) return null;
    final b = _bubbles[i];
    if (b.dstText.trim().isEmpty) {
      _bubbles.removeAt(i);
      _reindexAfterRemoval(i);
      return null;
    }
    _bubbles[i] = b.copyWith(open: false, srcText: b.srcText.trim(), dstText: b.dstText.trim());
    return _bubbles[i];
  }

  void _reindexAfterRemoval(int removed) {
    for (final leg in _openIndex.keys.toList()) {
      final i = _openIndex[leg]!;
      if (i > removed) _openIndex[leg] = i - 1;
    }
  }

  void update(String id, TalkBubble Function(TalkBubble) change) {
    final i = _bubbles.indexWhere((b) => b.id == id);
    if (i >= 0) _bubbles[i] = change(_bubbles[i]);
  }

  void clear() {
    _bubbles.clear();
    _openIndex.clear();
    _lastOutput.clear();
    _pendingInput.clear();
    _lastInput.clear();
  }
}
