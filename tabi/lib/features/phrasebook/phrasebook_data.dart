import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart' show BuildContext;
import 'package:uuid/uuid.dart';

import '../../core/audio/tts.dart';
import '../../core/data/db.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import 'phrasebook_logic.dart';

/// Returns the Japanese name of a place the traveller picked, or null.
typedef PlacePicker = Future<String?> Function(BuildContext context);

/// Override to offer saved places for `{place}` blanks. Null means free text.
final phrasePlacePickerProvider = Provider<PlacePicker?>((ref) => null);

/// Favourite and usage marks by phrase id.
final phraseMarksProvider = StreamProvider<Map<String, PhraseMark>>((ref) {
  final db = ref.watch(dbProvider);
  return db.select(db.phraseMarks).watch().map((rows) => {for (final r in rows) r.phraseId: r});
});

/// Phrases the traveller added (or kept from Talk), newest first.
final customPhrasesProvider = StreamProvider<List<CustomPhrase>>((ref) {
  final db = ref.watch(dbProvider);
  return (db.select(db.customPhrases)..orderBy([(t) => OrderingTerm.desc(t.createdAt)])).watch();
});

/// False when the phone has no voice for the pack language.
final phraseVoiceProvider = FutureProvider<bool>((ref) {
  final locale = ref.watch(packProvider).ttsLocale;
  return ref.watch(ttsProvider).hasVoice(locale);
});

Phrase customToPhrase(CustomPhrase c) =>
    Phrase(id: c.id, cat: PhrasebookStore.customCategory, ja: c.ja, romaji: c.romaji ?? '', en: c.en);

/// Writes for favourites, usage and the traveller's own phrases.
class PhrasebookStore {
  PhrasebookStore(this._db, this._now);

  static const customCategory = 'custom';
  static const customPrefix = 'my-';

  final AppDatabase _db;
  final DateTime Function() _now;

  Future<PhraseMark?> _mark(String id) =>
      (_db.select(_db.phraseMarks)..where((t) => t.phraseId.equals(id))).getSingleOrNull();

  Future<void> setFavourite(String id, {required bool favourite}) => _db.transaction(() async {
        final old = await _mark(id);
        await _db.into(_db.phraseMarks).insertOnConflictUpdate(
              PhraseMarksCompanion.insert(
                phraseId: id,
                favorite: Value(favourite),
                usedCount: Value(old?.usedCount ?? 0),
                lastUsedAt: Value(old?.lastUsedAt),
              ),
            );
      });

  /// Counts a Speak or Show, for the Recent list.
  Future<void> markUsed(String id) => _db.transaction(() async {
        final old = await _mark(id);
        await _db.into(_db.phraseMarks).insertOnConflictUpdate(
              PhraseMarksCompanion.insert(
                phraseId: id,
                favorite: Value(old?.favorite ?? false),
                usedCount: Value((old?.usedCount ?? 0) + 1),
                lastUsedAt: Value(_now()),
              ),
            );
      });

  /// Adds a phrase and returns its id. The same Japanese is not added twice.
  Future<String> addCustom({required String ja, required String en, String? romaji}) async {
    final cleanJa = ja.trim();
    final existing = await (_db.select(_db.customPhrases)..where((t) => t.ja.equals(cleanJa))).get();
    if (existing.isNotEmpty) return existing.first.id;
    final id = '$customPrefix${const Uuid().v4()}';
    await _db.into(_db.customPhrases).insert(
          CustomPhrasesCompanion.insert(
            id: id,
            ja: cleanJa,
            en: en.trim(),
            romaji: Value(_cleanRomaji(romaji) ?? romajiForKana(cleanJa)),
            createdAt: _now(),
          ),
        );
    return id;
  }

  Future<void> updateCustom(String id, {required String ja, required String en, String? romaji}) =>
      (_db.update(_db.customPhrases)..where((t) => t.id.equals(id))).write(
        CustomPhrasesCompanion(
          ja: Value(ja.trim()),
          en: Value(en.trim()),
          romaji: Value(_cleanRomaji(romaji) ?? romajiForKana(ja.trim())),
        ),
      );

  Future<void> deleteCustom(String id) => _db.transaction(() async {
        await (_db.delete(_db.customPhrases)..where((t) => t.id.equals(id))).go();
        await (_db.delete(_db.phraseMarks)..where((t) => t.phraseId.equals(id))).go();
      });

  static String? _cleanRomaji(String? s) {
    final t = s?.trim() ?? '';
    return t.isEmpty ? null : t;
  }
}

final phrasebookStoreProvider =
    Provider<PhrasebookStore>((ref) => PhrasebookStore(ref.watch(dbProvider), ref.watch(clockProvider)));

/// Keeps a Talk line in "My phrases" and stars it. Safe to call twice.
Future<void> addPhraseFromTalk(WidgetRef ref, {required String ja, required String en, String? romaji}) async {
  final store = ref.read(phrasebookStoreProvider);
  final id = await store.addCustom(ja: ja, en: en, romaji: romaji);
  await store.setFavourite(id, favourite: true);
}
