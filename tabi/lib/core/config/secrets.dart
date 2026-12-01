import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Where API keys live. On the phone this is the iOS Keychain; keys are never
/// compiled into the app, logged, or written to preferences.
abstract interface class SecretStore {
  Future<String?> read(String key);
  Future<void> write(String key, String? value);
}

class SecureSecretStore implements SecretStore {
  const SecureSecretStore();
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
  );

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String? value) =>
      value == null || value.isEmpty ? _storage.delete(key: key) : _storage.write(key: key, value: value);
}

class MemorySecretStore implements SecretStore {
  MemorySecretStore([Map<String, String>? initial]) : _values = {...?initial};
  final Map<String, String> _values;

  @override
  Future<String?> read(String key) async => _values[key];

  @override
  Future<void> write(String key, String? value) async {
    if (value == null || value.isEmpty) {
      _values.remove(key);
    } else {
      _values[key] = value;
    }
  }
}

class Secrets {
  const Secrets({this.openAiKey, this.mapsSdkKey, this.googleRestKey});
  final String? openAiKey;
  final String? mapsSdkKey;
  final String? googleRestKey;

  bool get hasOpenAi => (openAiKey ?? '').isNotEmpty;
  bool get hasMapsSdk => (mapsSdkKey ?? '').isNotEmpty;

  /// Places and Routes fall back to the SDK key when no separate key is set.
  String? get restKey => (googleRestKey ?? '').isNotEmpty ? googleRestKey : mapsSdkKey;
  bool get hasGoogleRest => (restKey ?? '').isNotEmpty;

  static const kOpenAi = 'openai_key';
  static const kMapsSdk = 'google_maps_sdk_key';
  static const kGoogleRest = 'google_rest_key';
}

final secretStoreProvider = Provider<SecretStore>((ref) => const SecureSecretStore());

/// Loaded once in bootstrap and overridden; updated through [SecretsNotifier].
final initialSecretsProvider = Provider<Secrets>((ref) => const Secrets());

class SecretsNotifier extends Notifier<Secrets> {
  @override
  Secrets build() => ref.watch(initialSecretsProvider);

  static Future<Secrets> load(SecretStore store) async => Secrets(
        openAiKey: await store.read(Secrets.kOpenAi),
        mapsSdkKey: await store.read(Secrets.kMapsSdk),
        googleRestKey: await store.read(Secrets.kGoogleRest),
      );

  Future<void> set(String key, String? value) async {
    final store = ref.read(secretStoreProvider);
    await store.write(key, value?.trim());
    state = await load(store);
  }

  Future<void> clearAll() async {
    final store = ref.read(secretStoreProvider);
    for (final k in [Secrets.kOpenAi, Secrets.kMapsSdk, Secrets.kGoogleRest]) {
      await store.write(k, null);
    }
    state = const Secrets();
  }
}

final secretsProvider = NotifierProvider<SecretsNotifier, Secrets>(SecretsNotifier.new);
