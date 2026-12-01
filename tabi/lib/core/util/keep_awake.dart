import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

/// Keeps the screen on while a Show card or the interpreter is in use.
abstract interface class KeepAwake {
  void on();
  void off();
}

class DeviceKeepAwake implements KeepAwake {
  const DeviceKeepAwake();

  @override
  void on() => WakelockPlus.enable().catchError((Object _) {});

  @override
  void off() => WakelockPlus.disable().catchError((Object _) {});
}

class NoKeepAwake implements KeepAwake {
  const NoKeepAwake();

  @override
  void on() {}

  @override
  void off() {}
}

final keepAwakeProvider = Provider<KeepAwake>((ref) => const DeviceKeepAwake());
