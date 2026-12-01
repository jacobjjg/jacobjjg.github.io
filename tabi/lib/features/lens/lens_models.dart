import 'dart:math' as math;
import 'dart:ui';

import '../../core/ocr/ocr.dart';
import '../../core/util/text_utils.dart';
import 'price_parser.dart';

enum LensMode {
  live('Live'),
  snap('Snap'),
  menu('Menu'),
  prices('Prices');

  const LensMode(this.label);
  final String label;

  static LensMode parse(String? s) => LensMode.values.firstWhere((m) => m.name == s, orElse: () => LensMode.live);

  /// Live and Prices read the moving preview; Snap and Menu work on a still.
  bool get continuous => this == live || this == prices;
}

/// One piece of text on screen with what we know about it so far.
class LensBox {
  const LensBox({
    required this.id,
    required this.text,
    required this.box,
    this.english,
    this.romaji,
    this.price,
    this.enhanced = false,
    this.fading = false,
  });

  final int id;
  final String text;

  /// Normalised 0..1, top-left origin, in the upright image.
  final Rect box;
  final String? english;
  final String? romaji;
  final ParsedPrice? price;
  final bool enhanced;

  /// Lost from the last frame and about to disappear.
  final bool fading;

  bool get vertical => box.height > box.width * 2 && text.runes.length >= 2;

  LensBox copyWith({Rect? box, String? text, String? english, String? romaji, bool? enhanced, bool? fading}) => LensBox(
    id: id,
    text: text ?? this.text,
    box: box ?? this.box,
    english: english ?? this.english,
    romaji: romaji ?? this.romaji,
    price: price,
    enhanced: enhanced ?? this.enhanced,
    fading: fading ?? this.fading,
  );
}

/// Maps a normalised box in an image shown with `BoxFit.cover` to widget
/// pixels. With no [imageSize] the image is taken to fill the widget exactly.
Rect coverRect(Rect normalised, Size widget, {Size? imageSize}) {
  if (imageSize == null || imageSize.isEmpty || widget.isEmpty) {
    return Rect.fromLTWH(
      normalised.left * widget.width,
      normalised.top * widget.height,
      normalised.width * widget.width,
      normalised.height * widget.height,
    );
  }
  final scale = math.max(widget.width / imageSize.width, widget.height / imageSize.height);
  final dx = (widget.width - imageSize.width * scale) / 2;
  final dy = (widget.height - imageSize.height * scale) / 2;
  return Rect.fromLTWH(
    dx + normalised.left * imageSize.width * scale,
    dy + normalised.top * imageSize.height * scale,
    normalised.width * imageSize.width * scale,
    normalised.height * imageSize.height * scale,
  );
}

double iou(Rect a, Rect b) {
  final i = a.intersect(b);
  if (i.width <= 0 || i.height <= 0) return 0;
  final inter = i.width * i.height;
  final union = a.width * a.height + b.width * b.height - inter;
  return union <= 0 ? 0 : inter / union;
}

/// Keeps live boxes steady from frame to frame: matches each new block to an
/// existing box, smooths its position, and keeps a lost box briefly so the
/// overlay does not flicker.
class OverlayTracker {
  OverlayTracker({this.maxBoxes = 12, this.keepAlive = const Duration(milliseconds: 400), this.alpha = 0.5});

  final int maxBoxes;
  final Duration keepAlive;
  final double alpha;

  final List<_Track> _tracks = [];
  int _nextId = 1;

  void reset() => _tracks.clear();

  /// Blocks worth showing: Japanese text (or a price when [prices] is on),
  /// not tiny, not low-confidence.
  static List<OcrBlock> filter(List<OcrBlock> blocks, {bool prices = false}) => [
    for (final b in blocks)
      if (b.box.height >= 0.015 &&
          b.confidence >= 0.4 &&
          (hasJapanese(b.text) || (prices && PriceParser.parse(b.text) != null)))
        b,
  ];

  List<LensBox> update(List<OcrBlock> blocks, DateTime now) {
    final unmatched = [..._tracks];
    final next = <_Track>[];
    for (final b in blocks) {
      _Track? best;
      var bestScore = 0.0;
      for (final t in unmatched) {
        final overlap = iou(t.box, b.box);
        if (overlap < 0.4) continue;
        if (similarity(t.text, b.text) < 0.6) continue;
        if (overlap > bestScore) {
          bestScore = overlap;
          best = t;
        }
      }
      if (best != null) {
        unmatched.remove(best);
        best
          ..box = Rect.lerp(best.box, b.box, alpha)!
          ..text = b.text
          ..seen = now;
        next.add(best);
      } else {
        next.add(_Track(_nextId++, b.text, b.box, now));
      }
    }
    for (final t in unmatched) {
      if (now.difference(t.seen) <= keepAlive) next.add(t);
    }
    next.sort((a, b) => (b.box.width * b.box.height).compareTo(a.box.width * a.box.height));
    _tracks
      ..clear()
      ..addAll(next.take(maxBoxes));
    return [
      for (final t in _tracks)
        LensBox(id: t.id, text: t.text, box: t.box, price: PriceParser.parse(t.text), fading: t.seen != now),
    ];
  }
}

class _Track {
  _Track(this.id, this.text, this.box, this.seen);
  final int id;
  String text;
  Rect box;
  DateTime seen;
}

class BasketItem {
  const BasketItem({required this.yen, required this.label, this.tax = TaxNote.unknown});
  final int yen;
  final String label;
  final TaxNote tax;
}
