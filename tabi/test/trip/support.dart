import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

/// Ends a widget test that showed live database queries.
///
/// Two things would otherwise trip the test binding's end-of-test checks:
///
/// * drift keeps a zero-length timer alive for a moment after a stream query
///   loses its last listener, so the tree is unmounted here and the timer is
///   allowed to fire;
/// * the first test in a process loads the bundled fonts, and the engine's
///   "fonts changed" message can arrive late and schedule one more frame, so
///   real time is given a moment and that frame is pumped first.
Future<void> unmount(WidgetTester tester) async {
  await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
  await tester.pump();
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(milliseconds: 1));
}
