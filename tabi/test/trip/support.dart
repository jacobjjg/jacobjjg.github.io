import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

/// Ends a widget test that showed live database queries.
///
/// drift keeps a zero-length timer alive for a moment after a stream query
/// loses its last listener. Unmounting here and letting that timer fire keeps
/// the test binding's "no pending timers" check happy.
Future<void> unmount(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(milliseconds: 1));
}
