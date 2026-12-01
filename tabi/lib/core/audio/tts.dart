import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_tts/flutter_tts.dart';

/// Device text-to-speech, used for phrases and Show cards. Works offline.
abstract interface class TtsService {
  Future<bool> hasVoice(String locale);
  Future<void> speak(String text, {required String locale, bool slow = false});
  Future<void> stop();
}

class DeviceTts implements TtsService {
  final FlutterTts _tts = FlutterTts();

  @override
  Future<bool> hasVoice(String locale) async {
    try {
      final r = await _tts.isLanguageAvailable(locale);
      return r == true || r == 1;
    } on Object {
      return false;
    }
  }

  @override
  Future<void> speak(String text, {required String locale, bool slow = false}) async {
    await _tts.stop();
    await _tts.setLanguage(locale);
    await _tts.setSpeechRate(slow ? 0.36 : 0.46);
    await _tts.speak(text);
  }

  @override
  Future<void> stop() => _tts.stop();
}

class SilentTts implements TtsService {
  final List<String> spoken = [];

  @override
  Future<bool> hasVoice(String locale) async => true;

  @override
  Future<void> speak(String text, {required String locale, bool slow = false}) async => spoken.add(text);

  @override
  Future<void> stop() async {}
}

final ttsProvider = Provider<TtsService>((ref) => DeviceTts());
