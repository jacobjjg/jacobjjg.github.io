import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:drift/drift.dart' as drift;
import 'package:drift/drift.dart' show Value;
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image/image.dart' as img;
import 'package:uuid/uuid.dart';

import '../../core/ai/usage.dart';
import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/ocr/ocr.dart';
import '../../core/providers.dart';
import '../../core/util/failure.dart';
import '../../core/util/text_utils.dart';
import 'lens_models.dart';
import 'lens_translate.dart';
import 'price_parser.dart';
import 'vision_translator.dart';

class LensState {
  const LensState({
    this.mode = LensMode.live,
    this.frozen = false,
    this.boxes = const [],
    this.still,
    this.imageSize,
    this.scene,
    this.reading = false,
    this.enhancing = false,
    this.notice,
    this.selectedId,
    this.basket = const [],
    this.order = const {},
  });

  final LensMode mode;

  /// A still is on screen (after the shutter or a gallery pick).
  final bool frozen;
  final List<LensBox> boxes;

  /// The frozen photo. Null in demo mode, where a painted scene stands in.
  final Uint8List? still;

  /// Upright size of the image the boxes refer to (null = fills the view).
  final ui.Size? imageSize;
  final EnhancedScene? scene;
  final bool reading;
  final bool enhancing;

  /// A short, non-blocking message ("Couldn't enhance").
  final String? notice;
  final int? selectedId;
  final List<BasketItem> basket;

  /// Dishes picked for the order card: original text to quantity.
  final Map<String, int> order;

  LensBox? get selected {
    for (final b in boxes) {
      if (b.id == selectedId) return b;
    }
    return null;
  }

  int get basketYen => basket.fold(0, (sum, i) => sum + i.yen);

  int get orderCount => order.values.fold(0, (sum, q) => sum + q);

  int get orderYen {
    var total = 0;
    for (final d in scene?.dishes ?? const <SceneItem>[]) {
      total += (d.priceJpy ?? 0) * (order[d.original] ?? 0);
    }
    return total;
  }

  LensState copyWith({
    LensMode? mode,
    bool? frozen,
    List<LensBox>? boxes,
    Object? still = _keep,
    Object? imageSize = _keep,
    Object? scene = _keep,
    bool? reading,
    bool? enhancing,
    Object? notice = _keep,
    Object? selectedId = _keep,
    List<BasketItem>? basket,
    Map<String, int>? order,
  }) => LensState(
    mode: mode ?? this.mode,
    frozen: frozen ?? this.frozen,
    boxes: boxes ?? this.boxes,
    still: identical(still, _keep) ? this.still : still as Uint8List?,
    imageSize: identical(imageSize, _keep) ? this.imageSize : imageSize as ui.Size?,
    scene: identical(scene, _keep) ? this.scene : scene as EnhancedScene?,
    reading: reading ?? this.reading,
    enhancing: enhancing ?? this.enhancing,
    notice: identical(notice, _keep) ? this.notice : notice as String?,
    selectedId: identical(selectedId, _keep) ? this.selectedId : selectedId as int?,
    basket: basket ?? this.basket,
    order: order ?? this.order,
  );
}

const _keep = Object();

/// Shrinks a photo for upload: long edge [longEdge], JPEG quality 72, upright.
Uint8List downscaleForUpload((Uint8List bytes, int longEdge) args) {
  final decoded = img.decodeImage(args.$1);
  if (decoded == null) return args.$1;
  final upright = img.bakeOrientation(decoded);
  final longest = upright.width > upright.height ? upright.width : upright.height;
  final resized = longest <= args.$2
      ? upright
      : upright.width >= upright.height
      ? img.copyResize(upright, width: args.$2)
      : img.copyResize(upright, height: args.$2);
  return img.encodeJpg(resized, quality: 72);
}

class LensController extends Notifier<LensState> {
  final OverlayTracker _tracker = OverlayTracker();
  final Set<String> _seenLastFrame = {};
  bool _translating = false;
  DateTime _lastCloud = DateTime.fromMillisecondsSinceEpoch(0);
  int _generation = 0;
  int _stillIds = 100000;

  @override
  LensState build() => const LensState();

  LensTranslator get _translator => ref.read(lensTranslatorProvider);
  AppSettings get _settings => ref.read(settingsProvider);
  DateTime get _now => ref.read(clockProvider)();

  /// Text may leave the phone only after the traveller agreed to it.
  bool get cloudAllowed => _settings.demoMode || _settings.consentPhoto;

  void setMode(LensMode mode) {
    if (mode == state.mode) return;
    _generation++;
    _tracker.reset();
    _seenLastFrame.clear();
    state = LensState(
      mode: mode,
      basket: state.basket,
      order: state.order,
      scene: mode == LensMode.menu ? state.scene : null,
    );
  }

  void select(int? id) => state = state.copyWith(selectedId: id);

  void clearNotice() => state = state.copyWith(notice: null);

  // --- Live -----------------------------------------------------------------

  /// A recognised preview frame. Cheap: dictionary and cache only; unknown
  /// text is translated in the background and appears on a later frame.
  void onFrame(OcrResult result, {ui.Size? imageSize}) {
    if (state.frozen || !state.mode.continuous) return;
    final prices = state.mode == LensMode.prices;
    final tracked = _tracker.update(OverlayTracker.filter(result.blocks, prices: prices), _now);
    final boxes = [
      for (final b in tracked)
        if (!prices || b.price != null) b.copyWith(english: _translator.instant(b.text)),
    ];
    state = state.copyWith(
      boxes: boxes,
      imageSize: imageSize,
      selectedId: boxes.any((b) => b.id == state.selectedId) ? state.selectedId : null,
    );
    if (prices) return;
    final stable = [
      for (final b in boxes)
        if (b.english == null && _seenLastFrame.contains(b.text)) b.text,
    ];
    _seenLastFrame
      ..clear()
      ..addAll(boxes.map((b) => b.text));
    if (stable.isNotEmpty) unawaited(_translateInBackground(stable));
  }

  Future<void> _translateInBackground(List<String> texts) async {
    if (_translating || !cloudAllowed || !_translator.canUseCloud) return;
    if (_now.difference(_lastCloud) < const Duration(milliseconds: 1500)) return;
    _translating = true;
    _lastCloud = _now;
    try {
      if (await ref.read(capReachedProvider.future)) return;
      final gen = _generation;
      final out = await _translator.translateAll(texts);
      if (gen != _generation || state.frozen) return;
      state = state.copyWith(
        boxes: [
          for (final b in state.boxes) b.english == null && out[b.text] != null ? b.copyWith(english: out[b.text]) : b,
        ],
      );
    } on Object {
      // The next frame tries again.
    } finally {
      _translating = false;
    }
  }

  // --- Snap / Menu ----------------------------------------------------------

  /// Freezes on a photo (or the demo scene when [bytes] is null), reads it on
  /// the device, then translates what the dictionary does not know.
  Future<void> capture(Uint8List? bytes) async {
    final gen = ++_generation;
    final keepScene = state.mode == LensMode.menu ? state.scene : null;
    state = state.copyWith(
      frozen: true,
      still: bytes,
      imageSize: null,
      boxes: const [],
      scene: keepScene,
      reading: true,
      notice: null,
      selectedId: null,
    );
    try {
      final size = bytes == null ? null : await _sizeOf(bytes);
      final result = await ref.read(ocrEngineProvider).recognizeImage(bytes ?? Uint8List(0));
      if (gen != _generation) return;
      final blocks = OverlayTracker.filter(result.blocks, prices: true);
      var boxes = [
        for (final b in blocks)
          LensBox(
            id: _stillIds++,
            text: b.text,
            box: b.box,
            english: _translator.instant(b.text),
            price: PriceParser.parse(b.text),
          ),
      ];
      state = state.copyWith(boxes: boxes, imageSize: size, reading: false);
      if (cloudAllowed && _translator.canUseCloud && !await ref.read(capReachedProvider.future)) {
        final out = await _translator.translateAll([
          for (final b in boxes)
            if (b.english == null) b.text,
        ]);
        if (gen != _generation) return;
        boxes = [
          for (final b in state.boxes) b.english == null && out[b.text] != null ? b.copyWith(english: out[b.text]) : b,
        ];
        state = state.copyWith(boxes: boxes);
      }
      final auto = state.mode == LensMode.menu || _settings.lensAutoEnhance;
      if (auto && cloudAllowed) {
        await enhance();
      } else if (boxes.isEmpty) {
        state = state.copyWith(notice: 'No Japanese text found. Try closer, or tap Enhance.');
      }
    } on Object catch (e) {
      if (gen != _generation) return;
      state = state.copyWith(reading: false, notice: 'Could not read this photo. ${_copy(e)}');
    }
  }

  /// Back to the moving preview.
  void retake() {
    _generation++;
    _tracker.reset();
    state = LensState(
      mode: state.mode,
      basket: state.basket,
      order: state.order,
      scene: state.mode == LensMode.menu ? state.scene : null,
    );
  }

  /// Back to the preview with nothing carried over (a new menu, a new photo).
  void reset() {
    _generation++;
    _tracker.reset();
    state = LensState(mode: state.mode, basket: state.basket);
  }

  /// Tier 2: sends the frozen photo to the vision model and upgrades the
  /// result in place. Needs a still, consent, a connection and budget.
  Future<void> enhance() async {
    if (!state.frozen || state.enhancing) return;
    final vision = ref.read(visionTranslatorProvider);
    if (vision == null) {
      state = state.copyWith(notice: 'Add your OpenAI key in Settings to enhance photos.');
      return;
    }
    if (!cloudAllowed) {
      state = state.copyWith(notice: 'Enhance is off until you allow photos to be sent.');
      return;
    }
    if (!ref.read(isOnlineProvider)) {
      state = state.copyWith(notice: 'Offline. Enhance needs a connection.');
      return;
    }
    if (await ref.read(capReachedProvider.future)) {
      state = state.copyWith(notice: "Today's AI budget is used up. Raise it in Settings to enhance.");
      return;
    }
    final gen = _generation;
    state = state.copyWith(enhancing: true, notice: null);
    try {
      final still = state.still;
      final menu = state.mode == LensMode.menu;
      final jpeg = still == null ? Uint8List(0) : await compute(downscaleForUpload, (still, menu ? 1568 : 1280));
      final scene = await vision
          .enhance(
            jpeg,
            ocrHints: [for (final b in state.boxes) b.text],
            allergies: _settings.allergies,
            city: _settings.tripCities.isEmpty ? 'Japan' : _settings.tripCities.first,
          )
          .timeout(const Duration(seconds: 25));
      if (gen != _generation) return;
      final merged = menu && state.scene != null ? state.scene!.merge(scene) : scene;
      state = state.copyWith(
        enhancing: false,
        scene: merged,
        boxes: _upgrade(state.boxes, scene),
        notice: scene.unreadable ? (scene.notes ?? 'Parts of this photo could not be read.') : null,
      );
      await _save(merged, enhanced: true);
    } on Object catch (e) {
      if (gen != _generation) return;
      state = state.copyWith(enhancing: false, notice: "Couldn't enhance. ${_copy(e)}");
    }
  }

  /// Replaces tier-1 translations with the model's where the text matches.
  static List<LensBox> _upgrade(List<LensBox> boxes, EnhancedScene scene) => [
    for (final b in boxes)
      () {
        SceneItem? best;
        var score = 0.0;
        for (final i in scene.items) {
          if (i.original.isEmpty) continue;
          final s = b.text.contains(i.original) || i.original.contains(b.text) ? 0.9 : similarity(b.text, i.original);
          final exact = b.text == i.original ? 1.0 : s;
          if (exact > score) {
            score = exact;
            best = i;
          }
        }
        if (best == null || score < 0.6) return b;
        // A price line stays a price line: keep the box text, add the name.
        return b.copyWith(english: best.english, romaji: best.romaji, enhanced: true);
      }(),
  ];

  Future<void> _save(EnhancedScene scene, {required bool enhanced}) async {
    try {
      final db = ref.read(dbProvider);
      await db
          .into(db.lensCaptures)
          .insert(
            LensCapturesCompanion.insert(
              id: const Uuid().v4(),
              mode: state.mode.name,
              sceneType: Value(scene.sceneType),
              summary: Value(scene.summary),
              resultJson: jsonEncode(scene.toJson()),
              enhanced: Value(enhanced),
              createdAt: _now,
            ),
          );
    } on Object {
      // History is a convenience; never fail the translation over it.
    }
  }

  /// Re-opens a saved result (no photo is kept, only the text).
  void openSaved(LensCapture row) {
    _generation++;
    final scene = EnhancedScene.fromJson(jsonDecode(row.resultJson) as Map<String, dynamic>);
    state = LensState(
      mode: LensMode.parse(row.mode) == LensMode.menu ? LensMode.menu : LensMode.snap,
      frozen: true,
      scene: scene,
      basket: state.basket,
      order: state.order,
    );
  }

  // --- Prices ---------------------------------------------------------------

  void addToBasket(LensBox box) {
    final p = box.price;
    if (p == null) return;
    state = state.copyWith(
      basket: [
        ...state.basket,
        BasketItem(yen: p.yen, label: box.english ?? box.text, tax: p.tax),
      ],
    );
  }

  void removeFromBasket(int index) => state = state.copyWith(basket: [...state.basket]..removeAt(index));

  void clearBasket() => state = state.copyWith(basket: const []);

  // --- Menu order -----------------------------------------------------------

  void setQty(SceneItem dish, int qty) {
    final next = {...state.order};
    if (qty <= 0) {
      next.remove(dish.original);
    } else {
      next[dish.original] = qty > 20 ? 20 : qty;
    }
    state = state.copyWith(order: next);
  }

  void clearOrder() => state = state.copyWith(order: const {});

  static String _copy(Object e) => e is AppFailure ? failureCopy(e) : 'Try again.';

  static Future<ui.Size?> _sizeOf(Uint8List bytes) async {
    try {
      final codec = await ui.instantiateImageCodec(bytes);
      final frame = await codec.getNextFrame();
      final size = ui.Size(frame.image.width.toDouble(), frame.image.height.toDouble());
      frame.image.dispose();
      codec.dispose();
      return size;
    } on Object {
      return null;
    }
  }
}

final lensProvider = NotifierProvider<LensController, LensState>(LensController.new);

/// Saved results, newest first.
final lensHistoryProvider = StreamProvider.autoDispose<List<LensCapture>>((ref) {
  final db = ref.watch(dbProvider);
  return (db.select(db.lensCaptures)
        ..orderBy([(t) => drift.OrderingTerm.desc(t.createdAt)])
        ..limit(30))
      .watch();
});
