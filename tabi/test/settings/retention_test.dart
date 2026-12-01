import 'package:drift/drift.dart' show Value;
import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/features/settings/retention.dart';
import 'package:tabi/features/trip/trip_data.dart';

import '../support/harness.dart';

void main() {
  late TestEnv env;
  final now = DateTime.utc(2027, 3, 3, 5, 20);

  setUp(() async => env = await TestEnv.create(now: now));
  tearDown(() => env.dispose());

  Future<void> session(String id, DateTime at) => env.db.into(env.db.talkSessions).insert(
        TalkSessionsCompanion.insert(id: id, startedAt: at),
      );

  Future<void> bubble(String id, String sessionId, DateTime at, {bool favorited = false}) =>
      env.db.into(env.db.talkBubbles).insert(
            TalkBubblesCompanion.insert(
              id: id,
              sessionId: sessionId,
              speaker: 'them',
              srcText: 'こんにちは',
              dstText: 'Hello',
              startedAt: at,
              favorited: Value(favorited),
            ),
          );

  Future<void> capture(String id, DateTime at) => env.db.into(env.db.lensCaptures).insert(
        LensCapturesCompanion.insert(id: id, mode: 'menu', resultJson: '{}', createdAt: at),
      );

  Future<void> seed() async {
    final old = now.subtract(const Duration(days: 40));
    final recent = now.subtract(const Duration(days: 3));
    await session('old-empty', old);
    await session('old-fav', old);
    await session('recent', recent);
    await bubble('b1', 'old-empty', old);
    await bubble('b2', 'old-fav', old);
    await bubble('b3', 'old-fav', old, favorited: true);
    await bubble('b4', 'recent', recent);
    await capture('c-old', old);
    await capture('c-recent', recent);
    await ItineraryRepository(env.db, () => old).add(day: '2027-01-20', title: 'Old plan');
  }

  test('removes old bubbles and captures, keeps favourites, recent history and plans', () async {
    await seed();
    final removed = await purgeHistory(env.db, retentionDays: 30, now: now);
    expect(removed, 4); // b1, b2, the emptied session, c-old

    expect([for (final b in await env.db.select(env.db.talkBubbles).get()) b.id]..sort(), ['b3', 'b4']);
    expect([for (final s in await env.db.select(env.db.talkSessions).get()) s.id]..sort(), ['old-fav', 'recent']);
    expect((await env.db.select(env.db.lensCaptures).get()).single.id, 'c-recent');
    expect(await env.db.select(env.db.itineraryItems).get(), hasLength(1));
  });

  test('forever (0) removes nothing', () async {
    await seed();
    expect(await purgeHistory(env.db, retentionDays: 0, now: now), 0);
    expect(await env.db.select(env.db.talkBubbles).get(), hasLength(4));
    expect(await env.db.select(env.db.lensCaptures).get(), hasLength(2));
  });

  test('the launch provider uses the setting and the clock', () async {
    await seed();
    final c = env.container();
    expect(await c.read(historyPurgeProvider.future), 4);
  });
}
