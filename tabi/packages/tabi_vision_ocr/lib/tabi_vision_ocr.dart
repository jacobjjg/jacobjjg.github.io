import 'package:flutter/services.dart';

/// One recognised run of text. Coordinates are normalised 0..1, top-left origin.
class VisionTextBlock {
  const VisionTextBlock({
    required this.text,
    required this.confidence,
    required this.x,
    required this.y,
    required this.w,
    required this.h,
  });

  factory VisionTextBlock.fromMap(Map<Object?, Object?> map) {
    final box = (map['box'] as Map<Object?, Object?>?) ?? const {};
    double d(Object? v) => (v as num?)?.toDouble() ?? 0;
    return VisionTextBlock(
      text: (map['text'] as String?) ?? '',
      confidence: d(map['confidence']),
      x: d(box['x']),
      y: d(box['y']),
      w: d(box['w']),
      h: d(box['h']),
    );
  }

  final String text;
  final double confidence;
  final double x;
  final double y;
  final double w;
  final double h;
}

class VisionOcrResult {
  const VisionOcrResult({
    required this.imageWidth,
    required this.imageHeight,
    required this.elapsedMs,
    required this.blocks,
  });

  factory VisionOcrResult.fromMap(Map<Object?, Object?> map) {
    final raw = (map['blocks'] as List<Object?>?) ?? const [];
    return VisionOcrResult(
      imageWidth: (map['imageWidth'] as num?)?.toInt() ?? 0,
      imageHeight: (map['imageHeight'] as num?)?.toInt() ?? 0,
      elapsedMs: (map['elapsedMs'] as num?)?.toInt() ?? 0,
      blocks: [
        for (final b in raw)
          if (b is Map<Object?, Object?>) VisionTextBlock.fromMap(b),
      ],
    );
  }

  final int imageWidth;
  final int imageHeight;
  final int elapsedMs;
  final List<VisionTextBlock> blocks;
}

/// Thin wrapper over the `tabi/vision_ocr` channel.
class TabiVisionOcr {
  const TabiVisionOcr({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel('tabi/vision_ocr');

  final MethodChannel _channel;

  Future<List<String>> supportedLanguages({String level = 'accurate'}) async {
    final list = await _channel.invokeListMethod<String>(
      'supportedLanguages',
      {'level': level},
    );
    return list ?? const [];
  }

  /// Recognise text in an encoded image (JPEG or PNG).
  /// Returns null only when [dropIfBusy] is true and a request is in flight.
  Future<VisionOcrResult?> recognizeEncoded(
    Uint8List bytes, {
    int orientation = 0,
    List<String> languages = const ['ja-JP', 'en-US'],
    String level = 'accurate',
    double minTextHeight = 0,
    bool dropIfBusy = false,
  }) async {
    final map = await _channel.invokeMapMethod<Object?, Object?>('recognize', {
      'bytes': bytes,
      'orientation': orientation,
      'languages': languages,
      'level': level,
      'minTextHeight': minTextHeight,
      'dropIfBusy': dropIfBusy,
    });
    return map == null ? null : VisionOcrResult.fromMap(map);
  }

  /// Recognise text in a raw BGRA8888 camera frame.
  Future<VisionOcrResult?> recognizeBgra({
    required Uint8List bytes,
    required int width,
    required int height,
    required int bytesPerRow,
    int orientation = 0,
    List<String> languages = const ['ja-JP', 'en-US'],
    String level = 'accurate',
    double minTextHeight = 0,
    bool dropIfBusy = true,
  }) async {
    final map = await _channel.invokeMapMethod<Object?, Object?>('recognize', {
      'pixels': {
        'bytes': bytes,
        'width': width,
        'height': height,
        'bytesPerRow': bytesPerRow,
        'format': 'bgra8888',
      },
      'orientation': orientation,
      'languages': languages,
      'level': level,
      'minTextHeight': minTextHeight,
      'dropIfBusy': dropIfBusy,
    });
    return map == null ? null : VisionOcrResult.fromMap(map);
  }
}
