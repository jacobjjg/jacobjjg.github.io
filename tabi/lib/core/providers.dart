import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'data/db.dart';

/// Overridden in bootstrap with the on-disk database.
final dbProvider = Provider<AppDatabase>((ref) => throw UnimplementedError('db not opened'));

/// Injectable clock so tests are deterministic.
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

/// True when the phone reports any network. Features degrade, never hide.
final onlineProvider = StreamProvider<bool>((ref) async* {
  final c = Connectivity();
  bool on(List<ConnectivityResult> r) => r.any((e) => e != ConnectivityResult.none);
  yield on(await c.checkConnectivity());
  yield* c.onConnectivityChanged.map(on);
});

final isOnlineProvider = Provider<bool>((ref) => ref.watch(onlineProvider).value ?? true);
