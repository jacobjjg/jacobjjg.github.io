import 'dart:async';
import 'dart:convert';

import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../../core/ai/openai.dart';
import '../../core/config/settings.dart';
import '../../core/util/failure.dart';
import 'interpreter.dart';

/// Live voice-to-voice interpretation with OpenAI's `gpt-realtime-translate`
/// over WebRTC. Audio goes straight from the phone to OpenAI and back.
///
/// Topologies (docs/05-ai-contracts.md section 1.4):
///  * auto   - two streams fed by the same microphone (English out, Japanese out);
///  * hold   - one stream whose output language flips with the button held;
///  * listen - one stream into English.
///
/// The model translates only. It takes no prompt and no tools.
class TranslateInterpreter implements InterpreterClient {
  TranslateInterpreter({
    required this.api,
    required this.keepTranscript,
    this.onStreamClosed,
  });

  final OpenAiApi api;
  final bool keepTranscript;

  /// Reports billable stream time when a stream ends.
  final void Function(int seconds, {required bool withTranscript})? onStreamClosed;

  final _events = StreamController<InterpreterEvent>.broadcast();
  final Map<Leg, _Link> _links = {};
  MediaStream? _micStream;
  MediaStreamTrack? _mic;
  TalkMode _mode = TalkMode.auto;
  bool _englishAudio = false;
  int _audibleSpeaking = 0;
  Timer? _gateTimer;
  Timer? _holdTail;
  int _generation = 0;

  @override
  Stream<InterpreterEvent> get events => _events.stream;

  void _emit(InterpreterEvent e) {
    if (!_events.isClosed) _events.add(e);
  }

  @override
  Future<void> start(TalkMode mode) async {
    await stop();
    final generation = ++_generation;
    _mode = mode;
    try {
      _micStream = await navigator.mediaDevices.getUserMedia({
        'audio': {'echoCancellation': true, 'noiseSuppression': true, 'autoGainControl': true},
        'video': false,
      });
    } on Object {
      _emit(const InterpreterFailed(PermissionFailure('microphone')));
      return;
    }
    if (generation != _generation) return;
    final tracks = _micStream!.getAudioTracks();
    if (tracks.isEmpty) {
      _emit(const InterpreterFailed(PermissionFailure('microphone')));
      return;
    }
    _mic = tracks.first..enabled = mode != TalkMode.hold;
    try {
      await Helper.setSpeakerphoneOn(true);
    } on Object {
      // Routing is best-effort; the system default still plays audio.
    }

    final legs = switch (mode) {
      TalkMode.auto => Leg.values,
      TalkMode.hold => [Leg.toJa],
      TalkMode.listen => [Leg.toEn],
    };
    await Future.wait([for (final leg in legs) _open(leg, generation)]);
  }

  Future<void> _open(Leg leg, int generation) async {
    _emit(LinkChanged(leg, LinkPhase.connecting));
    final link = _Link(leg);
    _links[leg] = link;
    try {
      final secret = await api.mintTranslationSecret(
        outputLanguage: leg.outputLanguage,
        transcription: keepTranscript,
      );
      if (generation != _generation) return;

      // No ICE servers: OpenAI's answer carries public (and TCP/443) candidates.
      final pc = await createPeerConnection({'sdpSemantics': 'unified-plan'});
      link.pc = pc;
      // The data channel must exist before the offer so the SDP includes it.
      final dc = await pc.createDataChannel('oai-events', RTCDataChannelInit());
      link.dc = dc;
      dc.onMessage = (m) {
        if (!m.isBinary) _onMessage(link, m.text);
      };
      dc.onDataChannelState = (s) {
        if (s == RTCDataChannelState.RTCDataChannelOpen && !link.opened) {
          link.opened = true;
          link.openedAt = DateTime.now();
          _emit(LinkChanged(link.leg, LinkPhase.open));
        }
      };
      pc.onTrack = (e) {
        if (e.track.kind == 'audio') {
          link.remote = e.track;
          _applyRemoteAudio(link);
        }
      };
      pc.onConnectionState = (s) {
        if (s == RTCPeerConnectionState.RTCPeerConnectionStateFailed ||
            s == RTCPeerConnectionState.RTCPeerConnectionStateDisconnected) {
          if (generation == _generation && !link.closing) {
            _emit(const InterpreterFailed(OfflineFailure()));
          }
        }
      };
      await pc.addTrack(_mic!, _micStream!);

      final offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      // Post immediately; do not wait for ICE gathering.
      final answer = await api.exchangeTranslationSdp(secret: secret.value, offerSdp: offer.sdp ?? '');
      if (generation != _generation) return;
      await pc.setRemoteDescription(RTCSessionDescription(answer, 'answer'));
    } on AppFailure catch (f) {
      if (generation == _generation) _emit(InterpreterFailed(f));
    } on Object catch (e) {
      if (generation == _generation) _emit(InterpreterFailed(UnknownFailure('$e')));
    }
  }

  void _onMessage(_Link link, String text) {
    Map<String, dynamic> m;
    try {
      m = jsonDecode(text) as Map<String, dynamic>;
    } on Object {
      return;
    }
    switch (m['type']) {
      case 'session.output_transcript.delta':
        final d = m['delta'];
        if (d is String && d.isNotEmpty) _emit(OutputDelta(link.leg, d));
      case 'session.input_transcript.delta':
        final d = m['delta'];
        if (d is String && d.isNotEmpty) _emit(InputDelta(link.leg, d));
      case 'output_audio_buffer.started':
        _emit(AudioStarted(link.leg));
        if (_isAudible(link.leg)) _gate(speaking: true);
      case 'output_audio_buffer.stopped' || 'output_audio_buffer.cleared':
        _emit(AudioStopped(link.leg));
        if (_isAudible(link.leg)) _gate(speaking: false);
      case 'error':
        // Most errors are recoverable; only a stream that never opened is fatal.
        if (!link.opened) {
          final code = (m['error'] as Map?)?['code'] as String?;
          _emit(InterpreterFailed(failureFromStatus(400, 'OpenAI', code: code)));
        }
    }
  }

  bool _isAudible(Leg leg) => leg == Leg.toJa || _englishAudio;

  /// Half-duplex on the loudspeaker: while a translation is playing, the mic
  /// is muted so the two streams never re-translate each other's output.
  void _gate({required bool speaking}) {
    if (_mode == TalkMode.hold) return;
    _audibleSpeaking = (_audibleSpeaking + (speaking ? 1 : -1)).clamp(0, 2);
    _gateTimer?.cancel();
    if (_audibleSpeaking > 0) {
      _mic?.enabled = false;
    } else {
      _gateTimer = Timer(const Duration(milliseconds: 300), () => _mic?.enabled = true);
    }
  }

  /// Japanese is always spoken (the other person must hear it). English is
  /// spoken only when the traveller asked for it; otherwise it is text only.
  void _applyRemoteAudio(_Link link) => link.remote?.enabled = _isAudible(link.leg);

  @override
  void setEnglishAudio({required bool on}) {
    _englishAudio = on;
    for (final link in _links.values) {
      _applyRemoteAudio(link);
    }
  }

  @override
  void hold(Leg? leg) {
    if (_mode != TalkMode.hold) return;
    final link = _links.values.isEmpty ? null : _links.values.first;
    if (link == null) return;
    _holdTail?.cancel();
    if (leg != null) {
      if (link.leg != leg) {
        // Flip the single stream's output language for this press.
        _links.remove(link.leg);
        link.leg = leg;
        _links[leg] = link;
        _send(link, {
          'type': 'session.update',
          'session': {
            'audio': {
              'output': {'language': leg.outputLanguage},
            },
          },
        });
        _applyRemoteAudio(link);
      }
      _mic?.enabled = true;
    } else {
      // Keep listening briefly so the model hears the end of the sentence.
      _holdTail = Timer(const Duration(milliseconds: 1600), () => _mic?.enabled = false);
    }
  }

  void _send(_Link link, Map<String, dynamic> event) {
    try {
      link.dc?.send(RTCDataChannelMessage(jsonEncode(event)));
    } on Object {
      // The channel may already be closing.
    }
  }

  @override
  Future<void> stop() async {
    _generation++;
    _gateTimer?.cancel();
    _holdTail?.cancel();
    _audibleSpeaking = 0;
    final links = _links.values.toList();
    _links.clear();
    for (final link in links) {
      link.closing = true;
      if (link.opened) {
        _send(link, {'type': 'session.close'});
        final seconds = DateTime.now().difference(link.openedAt ?? DateTime.now()).inSeconds;
        onStreamClosed?.call(seconds < 1 ? 1 : seconds, withTranscript: keepTranscript);
      }
      try {
        await link.dc?.close();
        await link.pc?.close();
      } on Object {
        // Already closed.
      }
      _emit(LinkChanged(link.leg, LinkPhase.closed));
    }
    final stream = _micStream;
    _micStream = null;
    _mic = null;
    if (stream != null) {
      try {
        for (final t in stream.getTracks()) {
          await t.stop();
        }
        await stream.dispose();
      } on Object {
        // Nothing to release.
      }
    }
  }
}

class _Link {
  _Link(this.leg);
  Leg leg;
  RTCPeerConnection? pc;
  RTCDataChannel? dc;
  MediaStreamTrack? remote;
  bool opened = false;
  bool closing = false;
  DateTime? openedAt;
}
