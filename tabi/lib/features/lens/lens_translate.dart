import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/ai/openai.dart';
import '../../core/ai/usage.dart';
import '../../core/config/settings.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';

/// Translates short Japanese strings for the camera overlay.
///
/// Order: the built-in sign dictionary (instant, offline), then a memory
/// cache, then one batched cloud call for what is left. With no connection or
/// key the unknown strings simply stay untranslated.
class LensTranslator {
  LensTranslator({required this.signs, this.api, this.usage, this.cloudAllowed = true});

  final Map<String, String> signs;
  final OpenAiApi? api;
  final UsageRepo? usage;
  final bool cloudAllowed;
  final Map<String, String> _cache = {};
  static const _maxCache = 500;

  static String normalise(String s) => foldWidth(s).replaceAll(RegExp(r'\s+'), ' ').trim();

  /// Dictionary or cache hit, without any network. Also handles a sign word
  /// followed by an arrow or a number ("出口 →", "出口 B3").
  String? instant(String raw) {
    final s = normalise(raw);
    final direct = signs[s] ?? _cache[s];
    if (direct != null) return direct;
    final m = RegExp(r'^(.+?)\s*([→←↑↓A-Za-z0-9\-]+)$').firstMatch(s);
    if (m != null) {
      final head = signs[m.group(1)!.trim()];
      if (head != null) return '$head ${m.group(2)}';
    }
    return null;
  }

  bool get canUseCloud => api != null && cloudAllowed;

  /// Translates every string, using the cloud only for the unknown ones.
  /// Returns a map from the original string to English (missing = unknown).
  Future<Map<String, String>> translateAll(List<String> texts) async {
    final out = <String, String>{};
    final unknown = <String>[];
    for (final t in texts) {
      final hit = instant(t);
      if (hit != null) {
        out[t] = hit;
      } else if (hasJapanese(t)) {
        unknown.add(t);
      }
    }
    if (unknown.isEmpty || !canUseCloud) return out;
    final batch = unknown.toSet().take(24).toList();
    try {
      final res = await api!.responsesJson(
        model: AiModels.extract,
        instructions:
            'Translate each Japanese string from a sign, menu or label into short natural English for a tourist. '
            'Keep prices, numbers and names. Return the translations in the same order, one per input string.',
        input: [for (var i = 0; i < batch.length; i++) '${i + 1}. ${batch[i]}'].join('\n'),
        schemaName: 'translations',
        schema: const {
          'type': 'object',
          'additionalProperties': false,
          'required': ['translations'],
          'properties': {
            'translations': {
              'type': 'array',
              'items': {'type': 'string'},
            },
          },
        },
        maxOutputTokens: 500,
      );
      await usage?.addTokens(
        kind: 'lens_text',
        model: AiModels.extract,
        input: res.usage.input,
        output: res.usage.output,
      );
      final list = [for (final e in (res.json['translations'] as List? ?? const [])) '$e'];
      for (var i = 0; i < batch.length && i < list.length; i++) {
        if (list[i].trim().isEmpty) continue;
        out[batch[i]] = list[i].trim();
        if (_cache.length >= _maxCache) _cache.remove(_cache.keys.first);
        _cache[normalise(batch[i])] = list[i].trim();
      }
    } on Object {
      // Leave the rest untranslated: the overlay shows what it can.
    }
    return out;
  }
}

final lensTranslatorProvider = Provider<LensTranslator>((ref) {
  final demo = ref.watch(demoModeProvider);
  return LensTranslator(
    signs: {
      ...ref.watch(packProvider).signs,
      // The demo scene's price lines, so demo mode shows a full overlay.
      if (demo) ...const {'¥980(税込)': '¥980 (tax included)', '餃子 450円': 'Dumplings ¥450', 'ビール 600円': 'Beer ¥600'},
    },
    api: demo ? null : ref.watch(openAiApiProvider),
    usage: ref.watch(usageRepoProvider),
    cloudAllowed: ref.watch(isOnlineProvider),
  );
});
