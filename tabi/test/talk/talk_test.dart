import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/features/talk/bubbles.dart';
import 'package:tabi/features/talk/interpreter.dart';
import 'package:tabi/features/talk/talk_controller.dart';
import 'package:tabi/features/talk/talk_screen.dart';

import '../support/harness.dart';

void main() {
  group('BubbleAssembler', () {
    late BubbleAssembler a;
    var n = 0;
    final t0 = DateTime.utc(2027, 3, 3, 5);
    DateTime at(int ms) => t0.add(Duration(milliseconds: ms));
    setUp(() {
      n = 0;
      a = BubbleAssembler(newId: () => 'b${n++}');
    });

    test('speaker comes from the stream that produced output', () {
      a.apply(const InputDelta(Leg.toJa, 'Where is'), at(0));
      a.apply(const InputDelta(Leg.toEn, 'Where is'), at(10)); // other leg hears it too
      a.apply(const InputDelta(Leg.toJa, ' the station?'), at(200));
      a.apply(const OutputDelta(Leg.toJa, '駅は'), at(600));
      a.apply(const OutputDelta(Leg.toJa, 'どこですか？'), at(700));
      final closed = a.apply(const AudioStopped(Leg.toJa), at(1500));
      expect(closed.single.speaker, Speaker.you);
      expect(closed.single.srcText, 'Where is the station?');
      expect(closed.single.dstText, '駅はどこですか？');
      expect(closed.single.japanese, '駅はどこですか？');
      expect(a.bubbles.length, 1, reason: 'the silent leg must not create a bubble');
    });

    test('silent leg input is dropped after a pause', () {
      a.apply(const InputDelta(Leg.toEn, 'Hello'), at(0));
      a.tick(at(5000));
      a.apply(const OutputDelta(Leg.toEn, 'Good morning.'), at(6000));
      expect(a.bubbles.single.srcText, isEmpty);
    });

    test('closes after a gap and opens a new bubble', () {
      a.apply(const OutputDelta(Leg.toEn, 'One.'), at(0));
      expect(a.tick(at(500)), isEmpty);
      expect(a.tick(at(1600)).single.dstText, 'One.');
      a.apply(const OutputDelta(Leg.toEn, 'Two.'), at(2000));
      expect(a.bubbles.length, 2);
      expect(a.bubbles.last.open, isTrue);
    });

    test('appends deltas verbatim without adding spaces', () {
      a.apply(const OutputDelta(Leg.toEn, 'Go'), at(0));
      a.apply(const OutputDelta(Leg.toEn, ' straight'), at(50));
      a.apply(const OutputDelta(Leg.toEn, '.'), at(90));
      expect(a.bubbles.single.dstText, 'Go straight.');
    });

    test('both legs can be open at once', () {
      a.apply(const OutputDelta(Leg.toEn, 'A'), at(0));
      a.apply(const OutputDelta(Leg.toJa, 'あ'), at(10));
      expect(a.bubbles.map((b) => b.speaker), [Speaker.them, Speaker.you]);
    });
  });

  group('TalkController with the scripted interpreter', () {
    test('needs consent before the first real session', () async {
      final env = await TestEnv.create();
      final c = env.container();
      await c.read(talkProvider.notifier).start();
      expect(c.read(talkProvider).needsConsent, isTrue);
      expect(c.read(talkProvider).status, TalkStatus.idle);
      await c.read(settingsProvider.notifier).update({'consentVoice': true});
      await c.read(talkProvider.notifier).start();
      expect(c.read(talkProvider).status, TalkStatus.failed, reason: 'no key saved and not in demo mode');
      await env.dispose();
    });

    test('demo conversation produces bubbles, events and saved history', () {
      fakeAsync((fa) {
        late TestEnv env;
        TestEnv.create(settings: {'demoMode': true}).then((e) => env = e);
        fa.flushMicrotasks();
        final c = env.container();
        final closed = <ClosedBubble>[];
        c.read(closedBubblesProvider).stream.listen(closed.add);
        c.read(talkProvider.notifier).start();
        fa.elapse(const Duration(milliseconds: 600));
        expect(c.read(talkProvider).status, TalkStatus.live);
        for (var i = 0; i < 80; i++) {
          env.now = env.now.add(const Duration(milliseconds: 300));
          fa.elapse(const Duration(milliseconds: 300));
        }
        final s = c.read(talkProvider);
        expect(s.bubbles.length, 3);
        expect(s.bubbles[0].speaker, Speaker.them);
        expect(s.bubbles[0].srcText, contains('一蘭'));
        expect(s.bubbles[1].speaker, Speaker.you);
        expect(s.bubbles[1].dstText, '駅はどこですか？');
        expect(closed.length, 3);
        expect(closed.last.recent.length, 3);
        c.read(talkProvider.notifier).pause();
        fa.elapse(const Duration(seconds: 1));
        expect(c.read(talkProvider).status, TalkStatus.paused);
      });
    });

    test('pauses itself after the idle time', () {
      fakeAsync((fa) {
        late TestEnv env;
        TestEnv.create(settings: {'demoMode': true, 'idleSeconds': 60, 'talkMode': 'hold'}).then((e) => env = e);
        fa.flushMicrotasks();
        final c = env.container();
        c.read(talkProvider.notifier).start();
        fa.elapse(const Duration(seconds: 1));
        expect(c.read(talkProvider).status, TalkStatus.live);
        env.now = env.now.add(const Duration(seconds: 61));
        fa.elapse(const Duration(seconds: 1));
        expect(c.read(talkProvider).status, TalkStatus.paused);
      });
    });
  });

  group('Talk screen goldens', () {
    Future<TestEnv> pumpTalk(WidgetTester tester, {bool dark = false, Map<String, dynamic>? settings}) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: {'demoMode': true, ...?settings});
      await tester.pumpWidget(env.app(const Scaffold(body: TalkScreen()), dark: dark));
      await tester.pump();
      return env;
    }

    Future<void> run(WidgetTester tester, TestEnv env, int steps) async {
      for (var i = 0; i < steps; i++) {
        env.now = env.now.add(const Duration(milliseconds: 300));
        await tester.pump(const Duration(milliseconds: 300));
      }
    }

    testWidgets('empty', (tester) async {
      await pumpTalk(tester);
      await expectLater(find.byType(TalkScreen), matchesGoldenFile('goldens/talk_empty.png'));
    });

    for (final dark in [false, true]) {
      testWidgets('conversation ${dark ? 'night' : 'day'}', (tester) async {
        final env = await pumpTalk(tester, dark: dark);
        await tester.tap(find.bySemanticsLabel('Start interpreter'));
        await run(tester, env, 80);
        expect(find.textContaining('Ichiran'), findsOneWidget);
        await expectLater(
          find.byType(TalkScreen),
          matchesGoldenFile('goldens/talk_chat_${dark ? 'night' : 'day'}.png'),
        );
        final container = ProviderScopeFinder.of(tester);
        await container.read(talkProvider.notifier).pause();
        await tester.pump(const Duration(seconds: 1));
      });
    }

    testWidgets('hold mode', (tester) async {
      await pumpTalk(tester, settings: {'talkMode': TalkMode.hold.name});
      expect(find.text('I speak'), findsOneWidget);
      expect(find.text('They speak'), findsOneWidget);
      await expectLater(find.byType(TalkScreen), matchesGoldenFile('goldens/talk_hold.png'));
    });

    testWidgets('face to face', (tester) async {
      final env = await pumpTalk(tester, settings: {'talkLayout': TalkLayout.faceToFace.name});
      await tester.tap(find.bySemanticsLabel('Start interpreter'));
      await run(tester, env, 80);
      await expectLater(find.byType(TalkScreen), matchesGoldenFile('goldens/talk_face.png'));
      await ProviderScopeFinder.of(tester).read(talkProvider.notifier).pause();
      await tester.pump(const Duration(seconds: 1));
    });
  });
}
