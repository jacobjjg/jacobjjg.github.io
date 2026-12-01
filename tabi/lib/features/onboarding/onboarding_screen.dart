import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/secrets.dart';
import '../../core/config/settings.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/util/money.dart';
import '../settings/app_info.dart';
import '../settings/settings_screen.dart' show consentToggles, consentValue;
import '../settings/settings_widgets.dart';
import '../settings/trip_fields.dart';

/// First launch: five short steps, each one skippable, about a minute in all.
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({this.initialStep = 0, super.key});

  /// 0 welcome, 1 keys, 2 what leaves your phone, 3 trip, 4 ready.
  final int initialStep;

  static const steps = 5;

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  late final _pages = PageController(initialPage: widget.initialStep);
  late int _step = widget.initialStep;
  final _openAi = TextEditingController();
  final _maps = TextEditingController();
  late final _budget = TextEditingController(
    text: () {
      final b = ref.read(settingsProvider).dailyBudgetHome;
      return b > 0 ? formatAmount(b).replaceAll(',', '') : '';
    }(),
  );
  bool _consentTouched = false;
  bool _busy = false;

  @override
  void dispose() {
    _pages.dispose();
    _openAi.dispose();
    _maps.dispose();
    _budget.dispose();
    super.dispose();
  }

  void _go(int step) {
    FocusScope.of(context).unfocus();
    final target = step.clamp(0, OnboardingScreen.steps - 1);
    setState(() => _step = target);
    if (MediaQuery.disableAnimationsOf(context)) {
      _pages.jumpToPage(target);
    } else {
      _pages.animateToPage(target, duration: const Duration(milliseconds: 260), curve: Curves.easeOutCubic);
    }
  }

  Future<void> _saveKeysAndContinue() async {
    if (_busy) return;
    setState(() => _busy = true);
    if (_openAi.text.trim().isNotEmpty) await saveSecret(ref, Secrets.kOpenAi, _openAi.text);
    if (_maps.text.trim().isNotEmpty) await saveSecret(ref, Secrets.kMapsSdk, _maps.text);
    if (!mounted) return;
    _openAi.clear();
    _maps.clear();
    setState(() => _busy = false);
    _go(2);
  }

  Future<void> _acceptConsent() async {
    // Until the traveller changes a switch by hand, "I understand" turns on
    // the three recommended ones. Photo enhance stays their own choice.
    if (!_consentTouched) {
      await ref.read(settingsProvider.notifier).update({
        'consentVoice': true,
        'consentPlaces': true,
        'consentGoogle': true,
      });
    }
    if (mounted) _go(3);
  }

  Future<void> _finish() => ref.read(settingsProvider.notifier).update({'onboardingDone': true});

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final (String label, IconData icon, VoidCallback? action) = switch (_step) {
      0 => ('Get started', LucideIcons.arrowRight, () => _go(1)),
      1 => ('Save and continue', LucideIcons.arrowRight, _busy ? null : _saveKeysAndContinue),
      2 => ('I understand', LucideIcons.check, _acceptConsent),
      3 => ('Continue', LucideIcons.arrowRight, () => _go(4)),
      _ => ('Start', LucideIcons.arrowRight, _finish),
    };
    final canSkip = _step >= 1 && _step <= 3;

    return PaperBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 12, TabiDims.gutter, 4),
                child: _Progress(step: _step),
              ),
              Expanded(
                child: PageView(
                  controller: _pages,
                  // Moving on is always a button, so a half-typed key is never lost to a swipe.
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    const _WelcomePage(),
                    _KeysPage(openAi: _openAi, maps: _maps),
                    _ConsentPage(touched: _consentTouched, onTouched: () => setState(() => _consentTouched = true)),
                    _TripPage(budget: _budget),
                    const _ReadyPage(),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 8, TabiDims.gutter, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        if (_step > 0) ...[
                          TabiIconButton(
                            icon: LucideIcons.arrowLeft,
                            label: 'Back',
                            filled: true,
                            size: TabiDims.bigTarget,
                            onPressed: () => _go(_step - 1),
                          ),
                          const SizedBox(width: 10),
                        ],
                        Expanded(
                          child: TabiButton(
                            label: label,
                            icon: icon,
                            kind: TabiButtonKind.primary,
                            height: TabiDims.bigTarget,
                            expand: true,
                            onPressed: action,
                          ),
                        ),
                      ],
                    ),
                    if (canSkip)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: TabiButton(
                          label: _step == 1 ? 'Skip for now' : 'Skip this step',
                          kind: TabiButtonKind.ghost,
                          onPressed: () => _go(_step + 1),
                        ),
                      )
                    else
                      SizedBox(
                        height: TabiDims.minTarget + 4,
                        child: Center(
                          child: Text(
                            _step == 0 ? 'About a minute. Every step can be skipped.' : 'You can change all of this in Settings.',
                            textAlign: TextAlign.center,
                            style: TabiText.secondary(t),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Progress extends StatelessWidget {
  const _Progress({required this.step});
  final int step;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      label: 'Step ${step + 1} of ${OnboardingScreen.steps}',
      child: Row(
        children: [
          for (var i = 0; i < OnboardingScreen.steps; i++) ...[
            if (i > 0) const SizedBox(width: 6),
            Expanded(
              child: Container(
                height: 4,
                decoration: BoxDecoration(
                  color: i <= step ? t.primary : t.line,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Scrolling body shared by the steps: a mincho heading, then the content.
class _StepBody extends StatelessWidget {
  const _StepBody({required this.title, required this.children, this.lead});
  final String title;
  final String? lead;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return ListView(
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 20, TabiDims.gutter, 16),
      children: [
        Semantics(header: true, child: Text(title, style: TabiText.display(t, size: 28))),
        if (lead != null) ...[
          const SizedBox(height: 8),
          Text(lead!, style: TabiText.body(t)),
        ],
        const SizedBox(height: 8),
        ...children,
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// 1 Welcome
// ---------------------------------------------------------------------------

class _WelcomePage extends ConsumerWidget {
  const _WelcomePage();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Stamp(size: 96),
            const SizedBox(height: 28),
            Semantics(
              header: true,
              child: Text(appDisplayName, textAlign: TextAlign.center, style: TabiText.display(t, size: 44)),
            ),
            const SizedBox(height: 12),
            Text(
              'Your pocket interpreter, guide and wallet for ${pack.displayName}',
              textAlign: TextAlign.center,
              style: TabiText.body(t, size: 18),
            ),
            const SizedBox(height: 20),
            TabiBadge('English ⇄ ${pack.languageNative}', icon: LucideIcons.languages),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// 2 Keys
// ---------------------------------------------------------------------------

class _KeysPage extends ConsumerWidget {
  const _KeysPage({required this.openAi, required this.maps});
  final TextEditingController openAi;
  final TextEditingController maps;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final keys = ref.watch(secretsProvider);
    final demo = ref.watch(settingsProvider.select((s) => s.demoMode));

    Widget field(TextEditingController c, String label, bool saved) => TextField(
          controller: c,
          obscureText: true,
          autocorrect: false,
          enableSuggestions: false,
          textInputAction: TextInputAction.next,
          decoration: InputDecoration(
            labelText: label,
            helperText: saved ? 'A key is saved. Leave this empty to keep it.' : null,
            helperMaxLines: 2,
          ),
        );

    return _StepBody(
      title: 'Your keys',
      lead: 'Bilingual uses your own OpenAI and Google keys. There is no Bilingual server in between.',
      children: [
        const SizedBox(height: 8),
        field(openAi, 'OpenAI API key', keys.hasOpenAi),
        const SizedBox(height: 12),
        field(maps, 'Google Maps key', keys.hasMapsSdk),
        const SizedBox(height: 12),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(LucideIcons.lock, size: 16, color: t.ink2),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Keys stay in the iPhone Keychain. They are never uploaded anywhere except to OpenAI and Google '
                'themselves, when you use a feature that needs them.',
                style: TabiText.secondary(t, size: 14),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        TabiCard(
          padding: EdgeInsets.zero,
          child: SettingsSwitchRow(
            title: 'Try with sample data',
            hint: 'No keys yet? Look around with scripted conversations and places. Nothing is sent anywhere.',
            value: demo,
            onChanged: (v) => ref.read(settingsProvider.notifier).update({'demoMode': v}),
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// 3 What leaves your phone
// ---------------------------------------------------------------------------

class _ConsentPage extends ConsumerWidget {
  const _ConsentPage({required this.touched, required this.onTouched});
  final bool touched;
  final VoidCallback onTouched;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = ref.watch(settingsProvider);
    return _StepBody(
      title: 'What leaves your phone',
      lead: 'Bilingual works best online. Your phone talks straight to OpenAI and Google. You choose what it may send.',
      children: [
        const SizedBox(height: 4),
        TabiCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              for (var i = 0; i < consentToggles.length; i++) ...[
                if (i > 0) Divider(height: 1, indent: 14, endIndent: 14, color: t.line),
                SettingsSwitchRow(
                  title: consentToggles[i].title,
                  hint: consentToggles[i].hint,
                  value: consentValue(s, consentToggles[i].key),
                  onChanged: (v) {
                    onTouched();
                    ref.read(settingsProvider.notifier).update({consentToggles[i].key: v});
                  },
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 8),
        Text(
          touched
              ? 'Your choices above are saved as they are.'
              : '"I understand" turns on voice, place detection and Google. Photo enhance stays off until you '
                  'switch it on.',
          style: TabiText.secondary(t).copyWith(color: t.ink),
        ),
        const SizedBox(height: 12),
        Text(
          'Your history stays on this phone. The weather line asks Open-Meteo for the forecast of your trip city, '
          'never your own location.',
          style: TabiText.secondary(t, size: 14),
        ),
        const SizedBox(height: 8),
        Text(translationDisclaimer, style: TabiText.secondary(t, size: 14)),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// 4 Trip basics
// ---------------------------------------------------------------------------

class _TripPage extends ConsumerWidget {
  const _TripPage({required this.budget});
  final TextEditingController budget;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = ref.watch(settingsProvider);
    final home = CurrencyMeta.of(s.homeCurrency);
    return _StepBody(
      title: 'Your trip',
      lead: 'All optional. It sets the countdown, the weather and your budget.',
      children: [
        const SizedBox(height: 4),
        TabiCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              SettingsRow(
                title: 'First day in Japan',
                value: tripDateLabel(s.tripStart),
                icon: LucideIcons.calendarDays,
                onTap: () => pickTripDate(context, ref, start: true),
              ),
              Divider(height: 1, indent: 14, endIndent: 14, color: t.line),
              SettingsRow(
                title: 'Last day in Japan',
                value: tripDateLabel(s.tripEnd),
                icon: LucideIcons.calendarDays,
                onTap: () => pickTripDate(context, ref, start: false),
              ),
            ],
          ),
        ),
        const SectionLabel('Cities'),
        const CityChips(),
        const SectionLabel('Money'),
        TabiCard(
          padding: EdgeInsets.zero,
          child: SettingsRow(
            title: 'Home currency',
            numeric: true,
            value: currencyLabel(s.homeCurrency),
            icon: LucideIcons.banknote,
            onTap: () => showCurrencySheet(context, ref),
          ),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: budget,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(
            labelText: 'Daily budget in ${home.code} (optional)',
            prefixText: home.symbol,
          ),
          onChanged: (text) {
            final v = text.trim().isEmpty ? 0.0 : parseAmount(text);
            if (v != null) ref.read(settingsProvider.notifier).update({'dailyBudgetHome': v});
          },
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// 5 Ready
// ---------------------------------------------------------------------------

class _ReadyPage extends ConsumerWidget {
  const _ReadyPage();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final hasKey = ref.watch(secretsProvider.select((k) => k.hasOpenAi));
    final demo = ref.watch(settingsProvider.select((s) => s.demoMode));

    Widget hint(TabiSection section, String title, String text) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: TabiCard(
            child: Row(
              children: [
                Roundel(section, size: 44),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: TabiText.title(t)),
                      const SizedBox(height: 2),
                      Text(text, style: TabiText.secondary(t, size: 14)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );

    return _StepBody(
      title: 'You\'re ready',
      lead: 'Three places to start:',
      children: [
        const SizedBox(height: 4),
        hint(TabiSection.talk, 'Talk', 'Tap the red button and speak. It interprets both ways, out loud.'),
        hint(TabiSection.lens, 'Lens', 'Point the camera at a menu, sign or price to read it in English.'),
        hint(TabiSection.map, 'Map', 'Save places and show a driver where to go, written in Japanese.'),
        if (!hasKey && !demo)
          const StatusBanner(
            icon: LucideIcons.keyRound,
            message: 'No OpenAI key yet. Talk and Lens enhance need one. Add it any time in Settings.',
          ),
      ],
    );
  }
}
