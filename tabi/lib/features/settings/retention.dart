import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/providers.dart';

/// Applies "Keep history for" (Settings, Privacy and data): removes
/// interpreter bubbles and Lens captures older than [retentionDays].
///
/// Favourited bubbles are kept, as are places, plans, reservations and
/// expenses, which never expire. Zero or less means "forever". Returns how
/// many rows went.
Future<int> purgeHistory(AppDatabase db, {required int retentionDays, required DateTime now}) async {
  if (retentionDays <= 0) return 0;
  final cutoff = now.subtract(Duration(days: retentionDays));
  return db.transaction(() async {
    var removed = 0;
    removed += await (db.delete(db.talkBubbles)
          ..where((t) => t.startedAt.isSmallerThanValue(cutoff) & t.favorited.equals(false)))
        .go();
    // Sessions that are old and now empty.
    final kept = db.selectOnly(db.talkBubbles)..addColumns([db.talkBubbles.sessionId]);
    removed += await (db.delete(db.talkSessions)
          ..where((t) => t.startedAt.isSmallerThanValue(cutoff) & t.id.isNotInQuery(kept)))
        .go();
    removed += await (db.delete(db.lensCaptures)..where((t) => t.createdAt.isSmallerThanValue(cutoff))).go();
    return removed;
  });
}

/// Runs the purge once per app launch (read it once, early). Never throws.
final historyPurgeProvider = FutureProvider<int>((ref) async {
  try {
    return await purgeHistory(
      ref.read(dbProvider),
      retentionDays: ref.read(settingsProvider).retentionDays,
      now: ref.read(clockProvider)(),
    );
  } on Object {
    return 0;
  }
});
