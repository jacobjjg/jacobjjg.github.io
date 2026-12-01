import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/secrets.dart';
import '../util/failure.dart';

/// Model IDs are configuration, never literals scattered in code. OpenAI
/// retires models often (see docs/05-ai-contracts.md section 0); override at
/// build time with --dart-define when one is replaced.
abstract final class AiModels {
  static const translate = String.fromEnvironment('TRANSLATE_MODEL', defaultValue: 'gpt-realtime-translate');
  static const sourceTranscribe =
      String.fromEnvironment('SOURCE_TRANSCRIBE_MODEL', defaultValue: 'gpt-realtime-whisper');
  static const vision = String.fromEnvironment('VISION_MODEL', defaultValue: 'gpt-6-luna');
  static const extract = String.fromEnvironment('EXTRACT_MODEL', defaultValue: 'gpt-6-luna');
}

class TokenUsage {
  const TokenUsage(this.input, this.output);
  final int input;
  final int output;
}

/// Thin client for the three OpenAI calls the app makes with the traveller's
/// own key: mint a short-lived Realtime secret, exchange WebRTC SDP, and the
/// Responses API (structured JSON, optionally streamed).
class OpenAiApi {
  OpenAiApi(this._key, {Dio? dio})
      : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: 'https://api.openai.com/v1',
                connectTimeout: const Duration(seconds: 6),
                receiveTimeout: const Duration(seconds: 25),
              ),
            );

  final String _key;
  final Dio _dio;

  Map<String, String> get _auth => {'Authorization': 'Bearer $_key'};

  /// A secret (`ek_...`) for one live-translation stream into [outputLanguage].
  Future<({String value, DateTime expiresAt})> mintTranslationSecret({
    required String outputLanguage,
    bool transcription = true,
    bool headset = false,
  }) async {
    final body = {
      'expires_after': {'anchor': 'created_at', 'seconds': 600},
      'session': {
        'model': AiModels.translate,
        'audio': {
          'input': {
            if (transcription) 'transcription': {'model': AiModels.sourceTranscribe},
            'noise_reduction': {'type': headset ? 'near_field' : 'far_field'},
          },
          'output': {'language': outputLanguage},
        },
      },
    };
    final res = await _guard(
      () => _dio.post<Map<String, dynamic>>(
        '/realtime/translations/client_secrets',
        data: body,
        options: Options(headers: _auth),
      ),
    );
    final data = res.data ?? const {};
    final value = data['value'] as String?;
    if (value == null || value.isEmpty) throw const ParseFailure();
    final exp = (data['expires_at'] as num?)?.toInt();
    return (
      value: value,
      expiresAt: exp == null
          ? DateTime.now().add(const Duration(minutes: 9))
          : DateTime.fromMillisecondsSinceEpoch(exp * 1000),
    );
  }

  /// Posts the WebRTC offer and returns the answer SDP. Uses the short-lived
  /// secret, not the account key.
  Future<String> exchangeTranslationSdp({required String secret, required String offerSdp}) async {
    final res = await _guard(
      () => _dio.post<String>(
        '/realtime/translations/calls',
        data: offerSdp,
        options: Options(
          headers: {'Authorization': 'Bearer $secret', 'Content-Type': 'application/sdp'},
          responseType: ResponseType.plain,
          sendTimeout: const Duration(seconds: 8),
          receiveTimeout: const Duration(seconds: 8),
        ),
      ),
    );
    final sdp = res.data;
    if (sdp == null || !sdp.contains('v=0')) throw const ParseFailure();
    return sdp;
  }

  Map<String, dynamic> _responsesBody({
    required String model,
    required String instructions,
    required Object input,
    required String schemaName,
    required Map<String, dynamic> schema,
    required int maxOutputTokens,
    bool stream = false,
    bool flex = false,
  }) =>
      {
        'model': model,
        'store': false,
        'reasoning': {'effort': 'none'},
        'max_output_tokens': maxOutputTokens,
        'instructions': instructions,
        'input': input,
        if (stream) 'stream': true,
        if (flex) 'service_tier': 'flex',
        'text': {
          'verbosity': 'low',
          'format': {'type': 'json_schema', 'name': schemaName, 'strict': true, 'schema': schema},
        },
      };

  /// One structured-output call. Returns the decoded JSON object and usage.
  Future<({Map<String, dynamic> json, TokenUsage usage})> responsesJson({
    required String model,
    required String instructions,
    required Object input,
    required String schemaName,
    required Map<String, dynamic> schema,
    int maxOutputTokens = 600,
    bool flex = false,
  }) async {
    final res = await _guard(
      () => _dio.post<Map<String, dynamic>>(
        '/responses',
        data: _responsesBody(
          model: model,
          instructions: instructions,
          input: input,
          schemaName: schemaName,
          schema: schema,
          maxOutputTokens: maxOutputTokens,
          flex: flex,
        ),
        options: Options(headers: _auth),
      ),
    );
    final data = res.data ?? const {};
    final text = StringBuffer();
    for (final item in (data['output'] as List? ?? const [])) {
      if (item is Map && item['type'] == 'message') {
        for (final c in (item['content'] as List? ?? const [])) {
          if (c is Map && c['type'] == 'output_text') text.write(c['text'] ?? '');
        }
      }
    }
    try {
      return (json: jsonDecode(text.toString()) as Map<String, dynamic>, usage: _usage(data['usage']));
    } on Object {
      throw const ParseFailure();
    }
  }

  /// Streams output text deltas of a structured-output call (for first paint).
  /// [onUsage] fires once when the response completes.
  Stream<String> responsesStream({
    required String model,
    required String instructions,
    required Object input,
    required String schemaName,
    required Map<String, dynamic> schema,
    int maxOutputTokens = 1200,
    void Function(TokenUsage usage)? onUsage,
  }) async* {
    final res = await _guard(
      () => _dio.post<ResponseBody>(
        '/responses',
        data: _responsesBody(
          model: model,
          instructions: instructions,
          input: input,
          schemaName: schemaName,
          schema: schema,
          maxOutputTokens: maxOutputTokens,
          stream: true,
        ),
        options: Options(headers: _auth, responseType: ResponseType.stream),
      ),
    );
    final lines = res.data!.stream.cast<List<int>>().transform(utf8.decoder).transform(const LineSplitter());
    await for (final line in lines) {
      if (!line.startsWith('data:')) continue;
      final payload = line.substring(5).trim();
      if (payload.isEmpty || payload == '[DONE]') continue;
      Map<String, dynamic> event;
      try {
        event = jsonDecode(payload) as Map<String, dynamic>;
      } on Object {
        continue;
      }
      switch (event['type']) {
        case 'response.output_text.delta':
          final delta = event['delta'];
          if (delta is String && delta.isNotEmpty) yield delta;
        case 'response.completed':
          onUsage?.call(_usage((event['response'] as Map?)?['usage']));
        case 'response.failed' || 'error':
          throw const UpstreamFailure(500);
      }
    }
  }

  static TokenUsage _usage(Object? u) => u is Map
      ? TokenUsage((u['input_tokens'] as num?)?.toInt() ?? 0, (u['output_tokens'] as num?)?.toInt() ?? 0)
      : const TokenUsage(0, 0);

  Future<Response<T>> _guard<T>(Future<Response<T>> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw mapDioError(e, 'OpenAI');
    }
  }
}

/// Maps transport errors to [AppFailure] without leaking response bodies.
AppFailure mapDioError(DioException e, String service) {
  switch (e.type) {
    case DioExceptionType.connectionError:
      return const OfflineFailure();
    case DioExceptionType.connectionTimeout || DioExceptionType.sendTimeout || DioExceptionType.receiveTimeout:
      return const TimeoutFailure();
    case DioExceptionType.badResponse:
      String? code;
      final body = e.response?.data;
      Object? decoded = body;
      if (body is String) {
        try {
          decoded = jsonDecode(body);
        } on Object {
          decoded = null;
        }
      }
      if (decoded is Map && decoded['error'] is Map) code = (decoded['error'] as Map)['code'] as String?;
      return failureFromStatus(e.response?.statusCode ?? 500, service, code: code);
    default:
      return UnknownFailure(e.type.name);
  }
}

/// Null until the traveller has saved an OpenAI key.
final openAiApiProvider = Provider<OpenAiApi?>((ref) {
  final key = ref.watch(secretsProvider.select((s) => s.openAiKey));
  return (key == null || key.isEmpty) ? null : OpenAiApi(key);
});
