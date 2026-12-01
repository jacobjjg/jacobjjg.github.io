import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

enum TalkMode { auto, hold, listen }

enum TalkLayout { chat, faceToFace }

enum TriState { auto, on, off }

enum ThemeChoice { system, light, dark }

/// User preferences. Stored as one JSON blob in shared preferences (no secrets).
class AppSettings {
  const AppSettings({
    this.onboardingDone = false,
    this.demoMode = false,
    this.consentVoice = false,
    this.consentPhoto = false,
    this.consentPlaces = false,
    this.consentGoogle = false,
    this.theme = ThemeChoice.system,
    this.outdoorMode = false,
    this.homeCurrency = 'USD',
    this.cardFeePercent = 0,
    this.dailyCapUsd = 10,
    this.dailyBudgetHome = 0,
    this.talkMode = TalkMode.auto,
    this.talkLayout = TalkLayout.chat,
    this.speakEnglishAloud = TriState.auto,
    this.idleSeconds = 90,
    this.showRomaji = true,
    this.usePromptedEngine = false,
    this.keepSourceTranscript = true,
    this.lensAutoEnhance = false,
    this.connectorEnabled = true,
    this.connectorAutoAdd = false,
    this.allergies = const [],
    this.dietFlags = const [],
    this.allergySevere = true,
    this.travellerName = '',
    this.medicalCard = const {},
    this.retentionDays = 30,
    this.tripStart,
    this.tripEnd,
    this.tripCities = const [],
    this.openingCashJpy = 0,
    this.manualRate,
  });

  final bool onboardingDone;
  final bool demoMode;
  final bool consentVoice;
  final bool consentPhoto;
  final bool consentPlaces;
  final bool consentGoogle;
  final ThemeChoice theme;
  final bool outdoorMode;
  final String homeCurrency;
  final double cardFeePercent;
  final double dailyCapUsd;
  final double dailyBudgetHome;
  final TalkMode talkMode;
  final TalkLayout talkLayout;
  final TriState speakEnglishAloud;
  final int idleSeconds;
  final bool showRomaji;
  final bool usePromptedEngine;
  final bool keepSourceTranscript;
  final bool lensAutoEnhance;
  final bool connectorEnabled;
  final bool connectorAutoAdd;
  final List<String> allergies;
  final List<String> dietFlags;
  final bool allergySevere;
  final String travellerName;
  final Map<String, String> medicalCard;
  final int retentionDays;
  final String? tripStart; // YYYY-MM-DD
  final String? tripEnd;
  final List<String> tripCities;
  final int openingCashJpy;
  final String? manualRate; // JPY per 1 unit of home currency

  Map<String, dynamic> toJson() => {
        'onboardingDone': onboardingDone,
        'demoMode': demoMode,
        'consentVoice': consentVoice,
        'consentPhoto': consentPhoto,
        'consentPlaces': consentPlaces,
        'consentGoogle': consentGoogle,
        'theme': theme.name,
        'outdoorMode': outdoorMode,
        'homeCurrency': homeCurrency,
        'cardFeePercent': cardFeePercent,
        'dailyCapUsd': dailyCapUsd,
        'dailyBudgetHome': dailyBudgetHome,
        'talkMode': talkMode.name,
        'talkLayout': talkLayout.name,
        'speakEnglishAloud': speakEnglishAloud.name,
        'idleSeconds': idleSeconds,
        'showRomaji': showRomaji,
        'usePromptedEngine': usePromptedEngine,
        'keepSourceTranscript': keepSourceTranscript,
        'lensAutoEnhance': lensAutoEnhance,
        'connectorEnabled': connectorEnabled,
        'connectorAutoAdd': connectorAutoAdd,
        'allergies': allergies,
        'dietFlags': dietFlags,
        'allergySevere': allergySevere,
        'travellerName': travellerName,
        'medicalCard': medicalCard,
        'retentionDays': retentionDays,
        'tripStart': tripStart,
        'tripEnd': tripEnd,
        'tripCities': tripCities,
        'openingCashJpy': openingCashJpy,
        'manualRate': manualRate,
      };

  static T _enum<T extends Enum>(List<T> values, Object? name, T fallback) =>
      values.firstWhere((v) => v.name == name, orElse: () => fallback);

  factory AppSettings.fromJson(Map<String, dynamic> j) {
    const d = AppSettings();
    List<String> strings(Object? v) => [for (final e in (v as List? ?? const [])) '$e'];
    return AppSettings(
      onboardingDone: j['onboardingDone'] as bool? ?? d.onboardingDone,
      demoMode: j['demoMode'] as bool? ?? d.demoMode,
      consentVoice: j['consentVoice'] as bool? ?? d.consentVoice,
      consentPhoto: j['consentPhoto'] as bool? ?? d.consentPhoto,
      consentPlaces: j['consentPlaces'] as bool? ?? d.consentPlaces,
      consentGoogle: j['consentGoogle'] as bool? ?? d.consentGoogle,
      theme: _enum(ThemeChoice.values, j['theme'], d.theme),
      outdoorMode: j['outdoorMode'] as bool? ?? d.outdoorMode,
      homeCurrency: j['homeCurrency'] as String? ?? d.homeCurrency,
      cardFeePercent: (j['cardFeePercent'] as num?)?.toDouble() ?? d.cardFeePercent,
      dailyCapUsd: (j['dailyCapUsd'] as num?)?.toDouble() ?? d.dailyCapUsd,
      dailyBudgetHome: (j['dailyBudgetHome'] as num?)?.toDouble() ?? d.dailyBudgetHome,
      talkMode: _enum(TalkMode.values, j['talkMode'], d.talkMode),
      talkLayout: _enum(TalkLayout.values, j['talkLayout'], d.talkLayout),
      speakEnglishAloud: _enum(TriState.values, j['speakEnglishAloud'], d.speakEnglishAloud),
      idleSeconds: (j['idleSeconds'] as num?)?.toInt() ?? d.idleSeconds,
      showRomaji: j['showRomaji'] as bool? ?? d.showRomaji,
      usePromptedEngine: j['usePromptedEngine'] as bool? ?? d.usePromptedEngine,
      keepSourceTranscript: j['keepSourceTranscript'] as bool? ?? d.keepSourceTranscript,
      lensAutoEnhance: j['lensAutoEnhance'] as bool? ?? d.lensAutoEnhance,
      connectorEnabled: j['connectorEnabled'] as bool? ?? d.connectorEnabled,
      connectorAutoAdd: j['connectorAutoAdd'] as bool? ?? d.connectorAutoAdd,
      allergies: strings(j['allergies']),
      dietFlags: strings(j['dietFlags']),
      allergySevere: j['allergySevere'] as bool? ?? d.allergySevere,
      travellerName: j['travellerName'] as String? ?? d.travellerName,
      medicalCard: {
        for (final e in (j['medicalCard'] as Map? ?? const {}).entries) '${e.key}': '${e.value}',
      },
      retentionDays: (j['retentionDays'] as num?)?.toInt() ?? d.retentionDays,
      tripStart: j['tripStart'] as String?,
      tripEnd: j['tripEnd'] as String?,
      tripCities: strings(j['tripCities']),
      openingCashJpy: (j['openingCashJpy'] as num?)?.toInt() ?? d.openingCashJpy,
      manualRate: j['manualRate'] as String?,
    );
  }

  AppSettings merge(Map<String, dynamic> patch) => AppSettings.fromJson({...toJson(), ...patch});

  bool get consentAll => consentVoice && consentGoogle;
}

/// Overridden in bootstrap with the real instance.
final sharedPrefsProvider = Provider<SharedPreferences>((ref) => throw UnimplementedError());

class SettingsNotifier extends Notifier<AppSettings> {
  static const _key = 'settings_v1';

  @override
  AppSettings build() {
    final raw = ref.watch(sharedPrefsProvider).getString(_key);
    if (raw == null) return const AppSettings();
    try {
      return AppSettings.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } on Object {
      return const AppSettings();
    }
  }

  /// Patch by JSON key, e.g. `update({'demoMode': true})`.
  Future<void> update(Map<String, dynamic> patch) async {
    state = state.merge(patch);
    await ref.read(sharedPrefsProvider).setString(_key, jsonEncode(state.toJson()));
  }

  Future<void> reset() async {
    state = const AppSettings();
    await ref.read(sharedPrefsProvider).remove(_key);
  }
}

final settingsProvider = NotifierProvider<SettingsNotifier, AppSettings>(SettingsNotifier.new);

/// True when the app should use scripted sample data instead of live services.
const kMockFlag = bool.fromEnvironment('TABI_MOCK');
final demoModeProvider = Provider<bool>((ref) => kMockFlag || ref.watch(settingsProvider).demoMode);
