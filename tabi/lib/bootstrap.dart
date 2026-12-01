import 'dart:async';

import 'package:drift_flutter/drift_flutter.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app/app.dart';
import 'app/integration.dart';
import 'core/config/secrets.dart';
import 'core/config/settings.dart';
import 'core/data/db.dart';
import 'core/destination/pack.dart';
import 'core/geo/native_config.dart';
import 'core/providers.dart';

Future<void> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final pack = await DestinationPack.load(rootBundle.loadString);
  final db = AppDatabase(driftDatabase(name: 'tabi'));
  const store = SecureSecretStore();
  Secrets secrets;
  try {
    secrets = await SecretsNotifier.load(store);
  } on Object {
    secrets = const Secrets();
  }
  // The Maps SDK key lives in the Keychain and is handed to the native SDK here.
  if (secrets.hasMapsSdk) {
    unawaited(NativeConfig.provideMapsKey(secrets.mapsSdkKey!));
  }

  runApp(
    ProviderScope(
      overrides: [
        sharedPrefsProvider.overrideWithValue(prefs),
        packProvider.overrideWithValue(pack),
        dbProvider.overrideWithValue(db),
        secretStoreProvider.overrideWithValue(store),
        initialSecretsProvider.overrideWithValue(secrets),
        ...integrationOverrides,
      ],
      child: const TabiApp(),
    ),
  );
}
