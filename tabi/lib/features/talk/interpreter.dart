import '../../core/config/settings.dart';
import '../../core/util/failure.dart';

/// One translation stream. [toJa] speaks Japanese for the traveller's English,
/// so its output belongs to "you"; [toEn] produces English for what the other
/// person said, so its output belongs to "them".
enum Leg { toJa, toEn }

enum Speaker { you, them }

extension LegX on Leg {
  Speaker get speaker => this == Leg.toJa ? Speaker.you : Speaker.them;
  String get outputLanguage => this == Leg.toJa ? 'ja' : 'en';
}

enum LinkPhase { connecting, open, closed }

sealed class InterpreterEvent {
  const InterpreterEvent();
}

class LinkChanged extends InterpreterEvent {
  const LinkChanged(this.leg, this.phase);
  final Leg leg;
  final LinkPhase phase;
}

/// Translated text. Append verbatim: the model sends its own spacing.
class OutputDelta extends InterpreterEvent {
  const OutputDelta(this.leg, this.text);
  final Leg leg;
  final String text;
}

/// Source-language transcript of what was heard on this leg.
class InputDelta extends InterpreterEvent {
  const InputDelta(this.leg, this.text);
  final Leg leg;
  final String text;
}

class AudioStarted extends InterpreterEvent {
  const AudioStarted(this.leg);
  final Leg leg;
}

class AudioStopped extends InterpreterEvent {
  const AudioStopped(this.leg);
  final Leg leg;
}

class InterpreterFailed extends InterpreterEvent {
  const InterpreterFailed(this.failure);
  final AppFailure failure;
}

/// The live interpreter. The only job is translation: there is no prompt, no
/// tools and no chat. Implementations: the OpenAI translation model over
/// WebRTC, and a scripted demo.
abstract interface class InterpreterClient {
  Stream<InterpreterEvent> get events;

  /// Opens the streams the mode needs (auto: both legs; hold/listen: one).
  Future<void> start(TalkMode mode);

  /// Hold mode: [leg] while a button is held, null on release.
  void hold(Leg? leg);

  /// Whether English translations are spoken as well as shown.
  void setEnglishAudio({required bool on});

  Future<void> stop();
}
