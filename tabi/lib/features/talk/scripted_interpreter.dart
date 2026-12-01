import 'dart:async';

import '../../core/config/settings.dart';
import 'interpreter.dart';

/// Demo interpreter: plays a short, realistic exchange (a recommendation, a
/// question, spoken directions) so the whole app can be tried without keys.
class ScriptedInterpreter implements InterpreterClient {
  ScriptedInterpreter({this.stepDelay = const Duration(milliseconds: 55)});

  final Duration stepDelay;
  final _events = StreamController<InterpreterEvent>.broadcast();
  final List<Timer> _timers = [];
  TalkMode _mode = TalkMode.auto;
  int _youIndex = 0;
  int _themIndex = 0;
  bool _running = false;

  static const them = <(String ja, String en)>[
    ('渋谷の一蘭がおいしいですよ。', "You should try Ichiran in Shibuya. It's really good."),
    (
      'まっすぐ100メートルくらい行って、セブンイレブンを左に曲がってください。駅は右側にあります。',
      'Go straight for about 100 meters, then turn left at the 7-Eleven. The station is on your right.',
    ),
    ('浅草寺もおすすめです。', 'I also recommend Senso-ji.'),
  ];

  static const you = <(String en, String ja)>[
    ('Where is the station?', '駅はどこですか？'),
    ('Thank you very much.', 'ありがとうございます。'),
    ('Can I pay by card?', 'カードは使えますか？'),
  ];

  @override
  Stream<InterpreterEvent> get events => _events.stream;

  @override
  Future<void> start(TalkMode mode) async {
    await stop();
    _mode = mode;
    _running = true;
    final legs = switch (mode) {
      TalkMode.auto => Leg.values,
      TalkMode.hold => [Leg.toJa],
      TalkMode.listen => [Leg.toEn],
    };
    for (final leg in legs) {
      _events.add(LinkChanged(leg, LinkPhase.connecting));
    }
    _after(const Duration(milliseconds: 400), () {
      for (final leg in legs) {
        _events.add(LinkChanged(leg, LinkPhase.open));
      }
      if (mode == TalkMode.auto) {
        var at = const Duration(milliseconds: 900);
        at = _play(Leg.toEn, at);
        at = _play(Leg.toJa, at + const Duration(milliseconds: 900));
        _play(Leg.toEn, at + const Duration(milliseconds: 900));
      } else if (mode == TalkMode.listen) {
        _play(Leg.toEn, const Duration(milliseconds: 900));
      }
    });
  }

  /// Schedules the next line of [leg] starting at [at]; returns when it ends.
  Duration _play(Leg leg, Duration at) {
    final String src, dst;
    if (leg == Leg.toEn) {
      final line = them[_themIndex++ % them.length];
      (src, dst) = line;
    } else {
      final line = you[_youIndex++ % you.length];
      (src, dst) = line;
    }
    var t = at;
    for (final piece in _pieces(src)) {
      final p = piece;
      _after(t, () => _events.add(InputDelta(leg, p)));
      t += stepDelay;
    }
    t += const Duration(milliseconds: 250);
    _after(t, () => _events.add(AudioStarted(leg)));
    for (final piece in _pieces(dst)) {
      final p = piece;
      _after(t, () => _events.add(OutputDelta(leg, p)));
      t += stepDelay;
    }
    t += const Duration(milliseconds: 300);
    _after(t, () => _events.add(AudioStopped(leg)));
    return t;
  }

  /// Splits into small chunks the way a stream would deliver them.
  static List<String> _pieces(String s) {
    final out = <String>[];
    final hasSpaces = s.contains(' ');
    if (hasSpaces) {
      final words = s.split(' ');
      for (var i = 0; i < words.length; i++) {
        out.add(i == 0 ? words[i] : ' ${words[i]}');
      }
    } else {
      final runes = s.runes.toList();
      for (var i = 0; i < runes.length; i += 3) {
        out.add(String.fromCharCodes(runes.sublist(i, i + 3 > runes.length ? runes.length : i + 3)));
      }
    }
    return out;
  }

  @override
  void hold(Leg? leg) {
    if (!_running || _mode != TalkMode.hold) return;
    if (leg != null) {
      _held = leg;
    } else if (_held != null) {
      _play(_held!, const Duration(milliseconds: 200));
      _held = null;
    }
  }

  Leg? _held;

  @override
  void setEnglishAudio({required bool on}) {}

  void _after(Duration d, void Function() f) {
    late final Timer timer;
    timer = Timer(d, () {
      _timers.remove(timer);
      if (_running && !_events.isClosed) f();
    });
    _timers.add(timer);
  }

  @override
  Future<void> stop() async {
    final wasRunning = _running;
    _running = false;
    for (final t in _timers.toList()) {
      t.cancel();
    }
    _timers.clear();
    if (wasRunning && !_events.isClosed) {
      for (final leg in Leg.values) {
        _events.add(LinkChanged(leg, LinkPhase.closed));
      }
    }
  }
}
