import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/secrets.dart';
import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/providers.dart';
import '../../core/util/money.dart';
import '../safety/safety_links.dart';
import '../trip/trip_widgets.dart';
import 'app_info.dart';
import 'settings_widgets.dart';
import 'trip_fields.dart';
import 'usage.dart';

/// Removes everything the app has stored: the database, preferences and the
/// API keys in the Keychain. Settings are reset last because that is what
/// sends the app back to onboarding.
Future<void> deleteAllData({
  required AppDatabase db,
  required SettingsNotifier settings,
  required SecretsNotifier secrets,
}) async {
  await db.wipe();
  await secrets.clearAll();
  await settings.reset();
}

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return SubPage(
      title: 'Settings',
      body: ListView(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 32),
        children: const [
          _TripGroup(),
          _KeysGroup(),
          _InterpreterGroup(),
          _LensAndConnectorGroups(),
          _MoneyGroup(),
          _AppearanceGroup(),
          _PrivacyGroup(),
          _UsageGroup(),
          _SafetyGroup(),
          _AboutGroup(),
        ],
      ),
    );
  }
}

Future<void> _set(WidgetRef ref, String key, Object? value) =>
    ref.read(settingsProvider.notifier).update({key: value});

// ---------------------------------------------------------------------------
// Trip
// ---------------------------------------------------------------------------

class _TripGroup extends ConsumerWidget {
  const _TripGroup();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = ref.watch(settingsProvider);
    final home = CurrencyMeta.of(s.homeCurrency);
    return SettingsGroup(
      title: 'Trip',
      children: [
        SettingsRow(
          title: 'First day in Japan',
          value: tripDateLabel(s.tripStart),
          icon: LucideIcons.calendarDays,
          onTap: () => pickTripDate(context, ref, start: true),
        ),
        SettingsRow(
          title: 'Last day in Japan',
          value: tripDateLabel(s.tripEnd),
          icon: LucideIcons.calendarDays,
          onTap: () => pickTripDate(context, ref, start: false),
        ),
        if (s.tripStart != null || s.tripEnd != null)
          SettingsRow(
            title: 'Clear trip dates',
            icon: LucideIcons.x,
            onTap: () => ref.read(settingsProvider.notifier).update({'tripStart': null, 'tripEnd': null}),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Cities', style: TabiText.body(t)),
              const SizedBox(height: 2),
              Text('The first one you pick sets the weather and the map.', style: TabiText.secondary(t)),
              const SizedBox(height: 8),
              const CityChips(),
            ],
          ),
        ),
        SettingsRow(
          title: 'Home currency',
          numeric: true,
          value: currencyLabel(s.homeCurrency),
          icon: LucideIcons.banknote,
          onTap: () => showCurrencySheet(context, ref),
        ),
        SettingsRow(
          title: 'Daily budget',
          numeric: true,
          value: s.dailyBudgetHome > 0 ? '${home.symbol}${formatAmount(s.dailyBudgetHome)} a day' : 'Not set',
          icon: LucideIcons.wallet,
          onTap: () async {
            final v = await showEditDialog(
              context,
              title: 'Daily budget',
              label: 'Amount in ${home.code}',
              initial: s.dailyBudgetHome > 0 ? formatAmount(s.dailyBudgetHome).replaceAll(',', '') : '',
              helper: 'Leave empty for no budget.',
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              validate: (x) => x.isEmpty || parseAmount(x) != null ? null : 'Enter an amount, for example 120',
            );
            if (v != null) await _set(ref, 'dailyBudgetHome', v.isEmpty ? 0 : parseAmount(v));
          },
        ),
        SettingsRow(
          title: 'Cash you start with',
          numeric: true,
          value: s.openingCashJpy > 0 ? formatYen(s.openingCashJpy) : 'Not set',
          icon: LucideIcons.japaneseYen,
          onTap: () async {
            final v = await showEditDialog(
              context,
              title: 'Cash you start with',
              label: 'Yen',
              initial: s.openingCashJpy > 0 ? '${s.openingCashJpy}' : '',
              helper: 'The yen in your wallet on day one. Cash spending counts down from this.',
              keyboardType: TextInputType.number,
              validate: (x) {
                if (x.isEmpty) return null;
                final n = int.tryParse(x.replaceAll(',', ''));
                return n == null || n < 0 ? 'Enter whole yen, for example 30000' : null;
              },
            );
            if (v != null) await _set(ref, 'openingCashJpy', v.isEmpty ? 0 : int.parse(v.replaceAll(',', '')));
          },
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Keys and connection
// ---------------------------------------------------------------------------

class _KeysGroup extends ConsumerWidget {
  const _KeysGroup();

  Future<void> _edit(BuildContext context, WidgetRef ref, String id, String title, String helper, bool isSet) async {
    final v = await showEditDialog(
      context,
      title: title,
      label: isSet ? 'Paste a new key' : 'Paste the key',
      helper: helper,
      secret: true,
      allowRemove: isSet,
      validate: (x) => x.isEmpty ? 'Paste a key, or cancel' : null,
    );
    if (v != null) await saveSecret(ref, id, v);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final keys = ref.watch(secretsProvider);
    final demo = ref.watch(settingsProvider.select((s) => s.demoMode));
    return SettingsGroup(
      title: 'Keys and connection',
      footer: 'Keys are kept in the iPhone Keychain. They are sent only to OpenAI and Google, never anywhere else.',
      children: [
        SettingsRow(
          title: 'OpenAI key',
          value: secretStatus(keys.openAiKey),
          icon: LucideIcons.keyRound,
          onTap: () => _edit(
            context,
            ref,
            Secrets.kOpenAi,
            'OpenAI key',
            'Powers the interpreter, Lens enhance and place detection. Set a monthly spend limit on the key in '
                'your OpenAI account.',
            keys.hasOpenAi,
          ),
        ),
        SettingsRow(
          title: 'Google Maps key',
          value: secretStatus(keys.mapsSdkKey),
          icon: LucideIcons.map,
          onTap: () => _edit(
            context,
            ref,
            Secrets.kMapsSdk,
            'Google Maps key',
            'Draws the map. If the map stays blank after a change, close and reopen Bilingual.',
            keys.hasMapsSdk,
          ),
        ),
        SettingsRow(
          title: 'Places and Routes key (optional)',
          value: (keys.googleRestKey ?? '').isEmpty
              ? (keys.hasMapsSdk ? 'Not set · using the Maps key' : 'Not set')
              : secretStatus(keys.googleRestKey),
          icon: LucideIcons.mapPin,
          onTap: () => _edit(
            context,
            ref,
            Secrets.kGoogleRest,
            'Places and Routes key',
            'Only needed if you keep search and directions on a separate Google key.',
            (keys.googleRestKey ?? '').isNotEmpty,
          ),
        ),
        SettingsSwitchRow(
          title: 'Demo mode',
          hint: 'Sample conversations, places and weather. Nothing is sent anywhere.',
          value: demo,
          onChanged: (v) => _set(ref, 'demoMode', v),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Interpreter
// ---------------------------------------------------------------------------

class _InterpreterGroup extends ConsumerWidget {
  const _InterpreterGroup();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(settingsProvider);
    return SettingsGroup(
      title: 'Interpreter',
      children: [
        SettingsChoiceRow<TalkMode>(
          title: 'Default mode',
          hint: 'Auto is hands-free both ways. Hold translates while you press. Listen shows subtitles for what '
              'is said around you.',
          values: TalkMode.values,
          selected: s.talkMode,
          labelOf: (m) => switch (m) {
            TalkMode.auto => 'Auto',
            TalkMode.hold => 'Hold',
            TalkMode.listen => 'Listen',
          },
          onChanged: (m) => _set(ref, 'talkMode', m.name),
        ),
        SettingsChoiceRow<TalkLayout>(
          title: 'Layout',
          values: TalkLayout.values,
          selected: s.talkLayout,
          labelOf: (l) => l == TalkLayout.chat ? 'Chat' : 'Face to face',
          onChanged: (l) => _set(ref, 'talkLayout', l.name),
        ),
        SettingsChoiceRow<TriState>(
          title: 'Speak English aloud',
          hint: 'Auto speaks English only when earbuds are connected.',
          values: TriState.values,
          selected: s.speakEnglishAloud,
          labelOf: (v) => switch (v) {
            TriState.auto => 'Auto',
            TriState.on => 'On',
            TriState.off => 'Off',
          },
          onChanged: (v) => _set(ref, 'speakEnglishAloud', v.name),
        ),
        SettingsChoiceRow<int>(
          title: 'Disconnect when idle',
          hint: 'Stops the paid audio stream after silence.',
          values: const [60, 90, 300],
          selected: const [60, 90, 300].contains(s.idleSeconds) ? s.idleSeconds : 90,
          labelOf: (v) => switch (v) {
            60 => '1 min',
            90 => '90 sec',
            _ => '5 min',
          },
          onChanged: (v) => _set(ref, 'idleSeconds', v),
        ),
        SettingsSwitchRow(
          title: 'Show romaji',
          hint: 'Japanese written in Latin letters under each line.',
          value: s.showRomaji,
          onChanged: (v) => _set(ref, 'showRomaji', v),
        ),
        SettingsSwitchRow(
          title: 'Keep the source transcript',
          hint: 'What was actually said, next to the translation. Place detection needs it.',
          value: s.keepSourceTranscript,
          onChanged: (v) => _set(ref, 'keepSourceTranscript', v),
        ),
        SettingsSwitchRow(
          title: 'Flexible voice engine (fallback)',
          hint: 'Use the general voice model if the interpreter model is misbehaving.',
          value: s.usePromptedEngine,
          onChanged: (v) => _set(ref, 'usePromptedEngine', v),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Lens, Connector
// ---------------------------------------------------------------------------

class _LensAndConnectorGroups extends ConsumerWidget {
  const _LensAndConnectorGroups();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(settingsProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SettingsGroup(
          title: 'Lens',
          children: [
            SettingsSwitchRow(
              title: 'Enhance automatically',
              hint: 'Sends every capture to OpenAI without asking first. Off means only when you tap Enhance.',
              value: s.lensAutoEnhance,
              onChanged: (v) => _set(ref, 'lensAutoEnhance', v),
            ),
          ],
        ),
        SettingsGroup(
          title: 'Connector',
          children: [
            SettingsSwitchRow(
              title: 'Spot places in conversations',
              hint: 'Suggests places a local mentions so you can save them.',
              value: s.connectorEnabled,
              onChanged: (v) => _set(ref, 'connectorEnabled', v),
            ),
            SettingsSwitchRow(
              title: 'Add clear matches by themselves',
              hint: 'Saves a place without asking when the match is certain.',
              value: s.connectorAutoAdd,
              onChanged: s.connectorEnabled ? (v) => _set(ref, 'connectorAutoAdd', v) : null,
            ),
          ],
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

class _MoneyGroup extends ConsumerWidget {
  const _MoneyGroup();

  static String _percent(double v) => v == v.roundToDouble() ? '${v.round()}' : v.toString();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(settingsProvider);
    return SettingsGroup(
      title: 'Money',
      children: [
        SettingsRow(
          title: 'My card\'s foreign fee',
          numeric: true,
          value: s.cardFeePercent > 0 ? '${_percent(s.cardFeePercent)}%' : 'None',
          icon: LucideIcons.creditCard,
          onTap: () async {
            final v = await showEditDialog(
              context,
              title: 'Card foreign fee',
              label: 'Percent',
              initial: s.cardFeePercent > 0 ? _percent(s.cardFeePercent) : '',
              helper: 'Added to card prices in the converter. Many cards charge 0 to 3%.',
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              validate: (x) {
                if (x.isEmpty) return null;
                final n = parseAmount(x);
                return n == null || n > 20 ? 'Enter a percent from 0 to 20' : null;
              },
            );
            if (v != null) await _set(ref, 'cardFeePercent', v.isEmpty ? 0 : parseAmount(v));
          },
        ),
        SettingsRow(
          title: 'Exchange rate',
          numeric: true,
          value: s.manualRate == null ? 'Live rate' : '1 ${s.homeCurrency} = ¥${s.manualRate} (set by you)',
          icon: LucideIcons.badgePercent,
          onTap: () async {
            final v = await showEditDialog(
              context,
              title: 'Exchange rate',
              label: 'Yen for 1 ${s.homeCurrency}',
              initial: s.manualRate ?? '',
              helper: 'Leave empty to use the live rate.',
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              allowRemove: s.manualRate != null,
              validate: (x) {
                if (x.isEmpty) return null;
                final d = Decimal.tryParse(x);
                return d == null || d <= Decimal.zero ? 'Enter a rate, for example 152.4' : null;
              },
            );
            if (v != null) await _set(ref, 'manualRate', v.isEmpty ? null : Decimal.parse(v).toString());
          },
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

class _AppearanceGroup extends ConsumerWidget {
  const _AppearanceGroup();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(settingsProvider);
    return SettingsGroup(
      title: 'Appearance',
      children: [
        SettingsChoiceRow<ThemeChoice>(
          title: 'Theme',
          values: ThemeChoice.values,
          selected: s.theme,
          labelOf: (v) => switch (v) {
            ThemeChoice.system => 'System',
            ThemeChoice.light => 'Light',
            ThemeChoice.dark => 'Dark',
          },
          onChanged: (v) => _set(ref, 'theme', v.name),
        ),
        SettingsSwitchRow(
          title: 'Outdoor mode',
          hint: 'Stronger contrast for bright sunlight.',
          value: s.outdoorMode,
          onChanged: (v) => _set(ref, 'outdoorMode', v),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Privacy and data
// ---------------------------------------------------------------------------

/// The four things that can leave the phone, with their settings keys.
const consentToggles = <({String key, String title, String hint})>[
  (
    key: 'consentVoice',
    title: 'Voice interpreter',
    hint: 'Microphone audio goes to OpenAI while the interpreter is on.',
  ),
  (
    key: 'consentPhoto',
    title: 'Photo enhance',
    hint: 'A photo goes to OpenAI only when you tap Enhance.',
  ),
  (
    key: 'consentPlaces',
    title: 'Place detection',
    hint: 'Translated text (not audio) goes to OpenAI to spot places.',
  ),
  (
    key: 'consentGoogle',
    title: 'Maps, search and directions',
    hint: 'Searches and map views go to Google.',
  ),
];

bool consentValue(AppSettings s, String key) => switch (key) {
      'consentVoice' => s.consentVoice,
      'consentPhoto' => s.consentPhoto,
      'consentPlaces' => s.consentPlaces,
      _ => s.consentGoogle,
    };

class _PrivacyGroup extends ConsumerWidget {
  const _PrivacyGroup();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(settingsProvider);
    const retention = [7, 30, 90, 0];
    return SettingsGroup(
      title: 'Privacy and data',
      children: [
        for (final c in consentToggles)
          SettingsSwitchRow(
            title: c.title,
            hint: c.hint,
            value: consentValue(s, c.key),
            onChanged: (v) => _set(ref, c.key, v),
          ),
        SettingsChoiceRow<int>(
          title: 'Keep history for',
          hint: 'Older conversations and captures are removed the next time the app opens. Favourites are kept.',
          values: retention,
          selected: retention.contains(s.retentionDays) ? s.retentionDays : 30,
          labelOf: (d) => d == 0 ? 'Forever' : '$d days',
          onChanged: (d) => _set(ref, 'retentionDays', d),
        ),
        const DeleteAllDataPanel(),
      ],
    );
  }
}

/// "Delete all my data" with a typed confirmation, inside the page.
class DeleteAllDataPanel extends ConsumerStatefulWidget {
  const DeleteAllDataPanel({super.key});

  static const confirmWord = 'DELETE';

  @override
  ConsumerState<DeleteAllDataPanel> createState() => _DeleteAllDataPanelState();
}

class _DeleteAllDataPanelState extends ConsumerState<DeleteAllDataPanel> {
  final _controller = TextEditingController();
  bool _open = false;
  bool _busy = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  bool get _confirmed => _controller.text.trim() == DeleteAllDataPanel.confirmWord;

  Future<void> _delete() async {
    if (!_confirmed || _busy) return;
    setState(() => _busy = true);
    // Read everything first: resetting settings sends the app to onboarding
    // and this page goes away.
    final db = ref.read(dbProvider);
    final settings = ref.read(settingsProvider.notifier);
    final secrets = ref.read(secretsProvider.notifier);
    await deleteAllData(db: db, settings: settings, secrets: secrets);
    if (!mounted) return;
    _controller.clear();
    setState(() {
      _busy = false;
      _open = false;
    });
    showTabiSnack(context, 'Everything was deleted from this phone.');
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    if (!_open) {
      return Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TabiButton(
              label: 'Delete all my data',
              icon: LucideIcons.trash2,
              kind: TabiButtonKind.secondary,
              onPressed: () => setState(() => _open = true),
            ),
          ],
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Delete all my data', style: TabiText.title(t)),
          const SizedBox(height: 4),
          Text(
            'This removes every place, plan, reservation, expense, conversation and setting from this phone, '
            'and your API keys from the Keychain. It cannot be undone.',
            style: TabiText.body(t, size: 14),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _controller,
            autocorrect: false,
            enableSuggestions: false,
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(labelText: 'Type ${DeleteAllDataPanel.confirmWord} to confirm'),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.end,
            children: [
              TabiButton(
                label: 'Cancel',
                onPressed: _busy
                    ? null
                    : () {
                        _controller.clear();
                        setState(() => _open = false);
                      },
              ),
              TabiButton(
                label: 'Delete everything',
                icon: LucideIcons.trash2,
                kind: TabiButtonKind.danger,
                onPressed: _confirmed && !_busy ? _delete : null,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Usage and cost
// ---------------------------------------------------------------------------

class _UsageGroup extends ConsumerWidget {
  const _UsageGroup();

  static String _detail(UsageTotal u) {
    if (u.streamSeconds >= 60) return '${(u.streamSeconds / 60).round()} min';
    if (u.streamSeconds > 0) return '${u.streamSeconds} sec';
    return u.calls == 1 ? '1 call' : '${u.calls} calls';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = ref.watch(settingsProvider);
    final today = ref.watch(todayUsageProvider).value ?? UsageSummary.empty;
    final trip = ref.watch(tripUsageProvider).value ?? UsageSummary.empty;
    final capMicros = (s.dailyCapUsd * 1e6).round();
    final spent = today.total.costMicros;
    final share = capMicros <= 0 ? 0.0 : (spent / capMicros).clamp(0.0, 1.0);
    final barColor = share >= 0.8 ? t.bad : (share >= 0.5 ? t.warn : t.good);

    List<Widget> lines(UsageSummary u) {
      // Dearest first; the name breaks ties so the order is stable.
      final kinds = u.byKind.keys.toList()
        ..sort((a, b) {
          final c = u.byKind[b]!.costMicros.compareTo(u.byKind[a]!.costMicros);
          return c != 0 ? c : a.compareTo(b);
        });
      return [
        for (final k in kinds)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(
              children: [
                Expanded(child: Text(usageKindLabel(k), style: TabiText.body(t, size: 15))),
                Text(_detail(u.byKind[k]!), style: TabiText.secondary(t)),
                const SizedBox(width: 12),
                Text(formatUsdMicros(u.byKind[k]!.costMicros), style: TabiText.numerals(t, size: 15)),
              ],
            ),
          ),
      ];
    }

    return SettingsGroup(
      title: 'Usage and cost',
      footer: 'Estimates from this phone. Your OpenAI account shows the real bill.',
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Today', style: TabiText.secondary(t)),
              const SizedBox(height: 2),
              Wrap(
                crossAxisAlignment: WrapCrossAlignment.end,
                spacing: 8,
                children: [
                  Text(formatUsdMicros(spent), style: TabiText.numerals(t, size: 28)),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Text('of ${formatUsdMicros(capMicros)} daily cap', style: TabiText.secondary(t, size: 14)),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(3),
                child: LinearProgressIndicator(
                  value: share,
                  minHeight: 6,
                  backgroundColor: t.line,
                  color: barColor,
                  semanticsLabel: 'Share of the daily cap used',
                  semanticsValue: '${(share * 100).round()}',
                ),
              ),
              if (share >= 0.5) ...[
                const SizedBox(height: 6),
                Text(
                  share >= 1
                      ? 'Daily cap reached. Paid features pause until tomorrow or until you raise the cap.'
                      : share >= 0.8
                          ? 'Over 80% of today\'s cap is used.'
                          : 'Over half of today\'s cap is used.',
                  style: TabiText.secondary(t).copyWith(color: t.ink),
                ),
              ],
              if (today.byKind.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('No paid calls yet today.', style: TabiText.secondary(t)),
                )
              else
                ...lines(today),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: Text(s.tripStart == null ? 'All time' : 'This trip', style: TabiText.secondary(t)),
                  ),
                  Text(formatUsdMicros(trip.total.costMicros), style: TabiText.numerals(t, size: 18)),
                ],
              ),
              ...lines(trip),
            ],
          ),
        ),
        SettingsRow(
          title: 'Daily cap',
          numeric: true,
          value: formatUsdMicros(capMicros),
          icon: LucideIcons.hourglass,
          onTap: () async {
            final v = await showEditDialog(
              context,
              title: 'Daily cap',
              label: 'US dollars a day',
              initial: formatAmount(s.dailyCapUsd).replaceAll(',', ''),
              helper: 'Paid features warn at 50% and 80%, and pause at the cap.',
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              validate: (x) {
                final n = parseAmount(x);
                return n == null || n <= 0 || n > 1000 ? 'Enter dollars a day, for example 10' : null;
              },
            );
            if (v != null && v.isNotEmpty) await _set(ref, 'dailyCapUsd', parseAmount(v));
          },
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Safety, About
// ---------------------------------------------------------------------------

class _SafetyGroup extends StatelessWidget {
  const _SafetyGroup();

  @override
  Widget build(BuildContext context) => SettingsGroup(
        title: 'Safety',
        children: [
          SettingsRow(
            title: 'My allergies and diet',
            hint: 'The card you show to staff.',
            icon: LucideIcons.wheatOff,
            onTap: () => openAllergySettings(context),
          ),
          SettingsRow(
            title: 'Medical card',
            hint: 'Conditions, medicines and who to call.',
            icon: LucideIcons.heartPulse,
            onTap: () => openMedicalCard(context),
          ),
        ],
      );
}

class _AboutGroup extends ConsumerWidget {
  const _AboutGroup();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final version = ref.watch(appVersionProvider).value;
    return SettingsGroup(
      title: 'About',
      children: [
        Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              const Stamp(size: 40),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(appDisplayName, style: TabiText.display(t, size: 22)),
                    Text('Version ${version ?? '…'}', style: TabiText.secondary(t)),
                  ],
                ),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Credits', style: TabiText.secondary(t)),
              const SizedBox(height: 4),
              for (final a in aboutAttributions)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(a, style: TabiText.body(t, size: 15)),
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(LucideIcons.info, size: 18, color: t.ink2),
              const SizedBox(width: 10),
              Expanded(child: Text(translationDisclaimer, style: TabiText.body(t, size: 14))),
            ],
          ),
        ),
      ],
    );
  }
}
