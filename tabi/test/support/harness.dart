import 'dart:convert';
import 'dart:io';

import 'package:drift/drift.dart' show DatabaseConnection, driftRuntimeOptions;
import 'package:drift/native.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tabi/core/audio/tts.dart';
import 'package:tabi/core/config/secrets.dart';
import 'package:tabi/core/config/settings.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/design/theme.dart';
import 'package:tabi/core/design/tokens.dart';
import 'package:tabi/core/destination/pack.dart';
import 'package:tabi/core/providers.dart';
import 'package:tabi/core/util/keep_awake.dart';

bool _fontsLoaded = false;

/// Loads the real bundled fonts (and the icon font) so goldens show Japanese.
Future<void> loadTabiFonts() async {
  if (_fontsLoaded) return;
  Future<void> load(String family, List<String> paths) async {
    final loader = FontLoader(family);
    for (final p in paths) {
      final bytes = File(p).readAsBytesSync();
      loader.addFont(Future.value(ByteData.view(bytes.buffer)));
    }
    await loader.load();
  }

  await load('ZenKaku', ['assets/fonts/ZenKaku-400.ttf', 'assets/fonts/ZenKaku-700.ttf']);
  await load('Shippori', ['assets/fonts/Shippori-600.ttf']);
  await load('BizUD', ['assets/fonts/BizUD-700.ttf']);
  await load('TabiLatin', ['assets/fonts/TabiLatin-400.ttf', 'assets/fonts/TabiLatin-700.ttf']);
  final config = jsonDecode(File('.dart_tool/package_config.json').readAsStringSync()) as Map<String, dynamic>;
  for (final p in config['packages'] as List) {
    if (p['name'] == 'lucide_icons_flutter') {
      final root = Uri.parse(p['rootUri'] as String).toFilePath();
      final dir = Directory('$root/assets');
      for (final f in dir.listSync().whereType<File>().where((f) => f.path.endsWith('.ttf'))) {
        final name = f.uri.pathSegments.last.replaceAll('.ttf', '');
        await load('packages/lucide_icons_flutter/$name', [f.path]);
        // The icon font family is "Lucide" whatever the file is called.
        await load('packages/lucide_icons_flutter/Lucide', [f.path]);
      }
    }
  }
  _fontsLoaded = true;
}

DestinationPack? _pack;
Future<DestinationPack> loadTestPack() async =>
    _pack ??= await DestinationPack.load((path) async => File(path).readAsStringSync());

AppDatabase memoryDb() {
  driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
  // Closing streams synchronously avoids a stray timer at the end of widget tests.
  return AppDatabase(DatabaseConnection(NativeDatabase.memory(), closeStreamsSynchronously: true));
}

/// Everything a screen needs, with fakes for the platform.
class TestEnv {
  TestEnv._(this.pack, this.db, this.prefs, this.tts, this.now);
  final DestinationPack pack;
  final AppDatabase db;
  final SharedPreferences prefs;
  final SilentTts tts;
  DateTime now;

  static Future<TestEnv> create({Map<String, dynamic>? settings, DateTime? now}) async {
    SharedPreferences.setMockInitialValues({
      if (settings != null) 'settings_v1': jsonEncode(const AppSettings().merge(settings).toJson()),
    });
    final prefs = await SharedPreferences.getInstance();
    return TestEnv._(await loadTestPack(), memoryDb(), prefs, SilentTts(), now ?? DateTime.utc(2027, 3, 3, 5, 20));
  }

  List<Override> overrides([List<Override> extra = const []]) => [
        packProvider.overrideWithValue(pack),
        dbProvider.overrideWithValue(db),
        sharedPrefsProvider.overrideWithValue(prefs),
        ttsProvider.overrideWithValue(tts),
        clockProvider.overrideWithValue(() => now),
        onlineProvider.overrideWith((ref) => Stream.value(true)),
        secretStoreProvider.overrideWithValue(MemorySecretStore()),
        keepAwakeProvider.overrideWithValue(const NoKeepAwake()),
        ...extra,
      ];

  ProviderContainer container([List<Override> extra = const []]) {
    final c = ProviderContainer(overrides: overrides(extra), retry: (_, _) => null);
    addTearDown(c.dispose);
    return c;
  }

  /// Wraps [child] in the app theme and a provider scope.
  Widget app(Widget child, {bool dark = false, List<Override> extra = const [], double textScale = 1}) {
    return ProviderScope(
      overrides: overrides(extra),
      retry: (_, _) => null,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: buildTabiTheme(dark ? TabiTokens.night : TabiTokens.day),
        home: Builder(
          builder: (context) => MediaQuery(
            // Keep the real screen size; only the text scale changes.
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child,
          ),
        ),
      ),
    );
  }

  /// Only call from plain `test()` bodies. Inside `testWidgets` the fake clock
  /// never lets the close finish, so widget tests simply drop the database.
  Future<void> dispose() => db.close();
}

/// iPhone-sized surface for goldens.
Future<void> phoneSurface(WidgetTester tester, {Size size = const Size(390, 844)}) async {
  await loadTabiFonts();
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

/// Finds the ProviderContainer of the pumped app.
abstract final class ProviderScopeFinder {
  static ProviderContainer of(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(MaterialApp)), listen: false);
}

/// Unmounts the app and lets short timers (database streams, snack bars)
/// finish, so the test framework sees no pending work.
Future<void> settleAndDispose(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pump(const Duration(seconds: 6));
}
