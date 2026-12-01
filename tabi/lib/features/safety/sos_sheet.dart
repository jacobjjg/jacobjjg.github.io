import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import 'allergy_card.dart';
import 'safety_links.dart';
import 'safety_providers.dart';
import 'sos_logic.dart';

/// Opens the SOS sheet (emergency numbers, say-this cards, where am I).
/// Nothing is dialled until the traveller presses a Call button.
Future<void> showSosSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useRootNavigator: true,
    useSafeArea: true,
    builder: (_) => const FractionallySizedBox(heightFactor: 0.94, child: SosSheet()),
  );
}

enum _WhereState { idle, loading, found, unavailable }

class SosSheet extends ConsumerStatefulWidget {
  const SosSheet({super.key});

  @override
  ConsumerState<SosSheet> createState() => _SosSheetState();
}

class _SosSheetState extends ConsumerState<SosSheet> {
  _WhereState _where = _WhereState.idle;
  ({double lat, double lng})? _fix;
  String? _callFailedId;

  Future<void> _call(EmergencyService e) async {
    final ok = await ref.read(urlOpenerProvider)(telUri(e));
    if (!mounted) return;
    setState(() => _callFailedId = ok ? null : e.id);
  }

  Future<void> _locate() async {
    setState(() => _where = _WhereState.loading);
    final fix = await ref.read(whereAmIProvider)();
    if (!mounted) return;
    setState(() {
      _fix = fix;
      _where = fix == null ? _WhereState.unavailable : _WhereState.found;
    });
  }

  void _showPhrase(Phrase p) {
    final pack = ref.read(packProvider);
    openShowCard(context, ShowCardData(headline: p.ja, romaji: p.romaji, caption: p.en, locale: pack.ttsLocale));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final services = sosServices(pack);
    final bottom = MediaQuery.viewPaddingOf(context).bottom;

    return ListView(
      padding: EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 24 + bottom),
      children: [
        Row(
          children: [
            Icon(LucideIcons.shieldAlert, size: 22, color: t.bad),
            const SizedBox(width: 8),
            Expanded(
              child: Semantics(
                header: true,
                child: Text('Emergency help', style: TabiText.display(t, size: 24)),
              ),
            ),
            TabiIconButton(
              icon: LucideIcons.x,
              label: 'Close',
              filled: true,
              onPressed: () => Navigator.of(context).maybePop(),
            ),
          ],
        ),
        const SizedBox(height: 2),
        Text('In an emergency, call first. Calls start only when you press Call.', style: TabiText.secondary(t)),
        const SizedBox(height: 12),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: _ActionTile(
                  key: const ValueKey('sos-where'),
                  icon: LucideIcons.locateFixed,
                  label: 'Where am I',
                  onTap: _locate,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _ActionTile(
                  key: const ValueKey('sos-medical'),
                  icon: LucideIcons.idCard,
                  label: 'Medical card',
                  onTap: () => openMedicalCard(context),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _ActionTile(
                  key: const ValueKey('sos-allergy'),
                  icon: LucideIcons.wheatOff,
                  label: 'Allergy card',
                  onTap: () => openAllergyCard(context, ref),
                ),
              ),
            ],
          ),
        ),
        if (_where != _WhereState.idle) ...[
          const SizedBox(height: 10),
          _WhereCard(
            state: _where,
            fix: _fix,
            phrase: pack.phrase('dir-02'),
            onShow: _showPhrase,
            onRetry: _locate,
            onOpenMaps: (fix) => ref.read(urlOpenerProvider)(googleMapsUri(fix.lat, fix.lng)),
          ),
        ],
        const SizedBox(height: 4),
        for (final e in services)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: _ServiceCard(
              service: e,
              callFailed: _callFailedId == e.id,
              onCall: () => _call(e),
              onSay: _showPhrase,
            ),
          ),
        const SectionLabel('Earthquake and tsunami'),
        TabiCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final p in kQuakePoints)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(top: 8, right: 10),
                        child: Container(
                          width: 6,
                          height: 6,
                          decoration: BoxDecoration(color: t.ink, shape: BoxShape.circle),
                        ),
                      ),
                      Expanded(child: Text(p, style: TabiText.body(t, size: 15))),
                    ],
                  ),
                ),
              const SizedBox(height: 2),
              const StatusBanner(message: kQuakeAlertNote, icon: LucideIcons.siren, tone: BannerTone.warn),
            ],
          ),
        ),
        if (pack.emergencyLinks.isNotEmpty) ...[
          const SectionLabel('Official help and alerts'),
          for (final link in pack.emergencyLinks)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: TabiCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                onTap: () => ref.read(urlOpenerProvider)(Uri.parse(link.url)),
                child: Semantics(
                  link: true,
                  child: Row(
                    children: [
                      Expanded(child: Text(link.label, style: TabiText.body(t, size: 15))),
                      const SizedBox(width: 10),
                      Icon(LucideIcons.externalLink, size: 18, color: t.accent),
                    ],
                  ),
                ),
              ),
            ),
        ],
        const SizedBox(height: 12),
        Text(verifiedFooter(pack), style: TabiText.label(t, size: 13, color: t.ink2)),
        const SizedBox(height: 6),
        Text(kSosDisclaimer, style: TabiText.secondary(t)),
      ],
    );
  }
}

class _ActionTile extends StatelessWidget {
  const _ActionTile({required this.icon, required this.label, required this.onTap, super.key});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      child: TabiCard(
        onTap: onTap,
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 22, color: t.ink),
            const SizedBox(height: 6),
            Text(label, textAlign: TextAlign.center, maxLines: 2, style: TabiText.label(t, size: 13)),
          ],
        ),
      ),
    );
  }
}

class _WhereCard extends StatelessWidget {
  const _WhereCard({
    required this.state,
    required this.fix,
    required this.phrase,
    required this.onShow,
    required this.onRetry,
    required this.onOpenMaps,
  });

  final _WhereState state;
  final ({double lat, double lng})? fix;
  final Phrase? phrase;
  final void Function(Phrase) onShow;
  final VoidCallback onRetry;
  final void Function(({double lat, double lng})) onOpenMaps;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final ask = phrase;
    final askButton = ask == null
        ? null
        : _SayButton(phrase: ask, onTap: () => onShow(ask), key: const ValueKey('sos-where-show'));

    return TabiCard(
      key: const ValueKey('sos-where-card'),
      borderColor: t.accent,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (state == _WhereState.loading)
            Row(
              children: [
                SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: t.accent),
                ),
                const SizedBox(width: 10),
                Expanded(child: Text('Finding where you are…', style: TabiText.body(t, size: 15))),
              ],
            ),
          if (state == _WhereState.found && fix != null) ...[
            Text('Your position', style: TabiText.label(t, size: 13, color: t.ink2)),
            const SizedBox(height: 6),
            Semantics(
              label: 'Latitude ${fix!.lat.toStringAsFixed(5)}, longitude ${fix!.lng.toStringAsFixed(5)}',
              child: ExcludeSemantics(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(formatCoords(fix!.lat, fix!.lng), style: TabiText.numerals(t, size: 30)),
                ),
              ),
            ),
            const SizedBox(height: 4),
            Text('Read these numbers to the operator, or open the map.', style: TabiText.secondary(t)),
            const SizedBox(height: 10),
            TabiButton(
              key: const ValueKey('sos-where-maps'),
              label: 'Open in Google Maps',
              icon: LucideIcons.externalLink,
              expand: true,
              onPressed: () => onOpenMaps(fix!),
            ),
          ],
          if (state == _WhereState.unavailable) ...[
            StatusBanner(
              tone: BannerTone.warn,
              icon: LucideIcons.locateFixed,
              message: "Can't get your location. Check that Location is allowed for this app in iPhone Settings.",
              actionLabel: 'Retry',
              onAction: onRetry,
            ),
          ],
          if (state != _WhereState.loading && askButton != null) ...[
            const SizedBox(height: 10),
            Text('Ask someone nearby', style: TabiText.label(t, size: 12, color: t.ink2)),
            const SizedBox(height: 6),
            askButton,
          ],
        ],
      ),
    );
  }
}

class _ServiceCard extends StatelessWidget {
  const _ServiceCard({
    required this.service,
    required this.callFailed,
    required this.onCall,
    required this.onSay,
  });

  final EmergencyService service;
  final bool callFailed;
  final VoidCallback onCall;
  final void Function(Phrase) onSay;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final e = service;
    final emergency = isEmergencyNumber(e);
    final detail = [
      if (e.hours != null && e.hours!.isNotEmpty) e.hours!,
      if (e.notes != null && e.notes!.isNotEmpty) e.notes!,
    ].join(' · ');

    return TabiCard(
      key: ValueKey('sos-service-${e.id}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(e.labelEn, style: TabiText.title(t, size: 16)),
                    if (e.labelJa != e.labelEn) Text(e.labelJa, style: TabiText.secondary(t)),
                  ],
                ),
              ),
              if (e.scope != null) ...[const SizedBox(width: 8), TabiBadge(e.scope!, icon: LucideIcons.mapPin)],
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(e.number, style: TabiText.numerals(t, size: emergency ? 46 : 30)),
                ),
              ),
              const SizedBox(width: 12),
              Semantics(
                button: true,
                label: 'Call ${e.labelEn}, ${e.number}',
                excludeSemantics: true,
                onTap: onCall,
                child: TabiButton(
                  key: ValueKey('sos-call-${e.id}'),
                  label: 'Call',
                  icon: LucideIcons.phone,
                  kind: emergency ? TabiButtonKind.danger : TabiButtonKind.secondary,
                  height: 52,
                  onPressed: onCall,
                ),
              ),
            ],
          ),
          if (callFailed) ...[
            const SizedBox(height: 8),
            StatusBanner(
              tone: BannerTone.bad,
              icon: LucideIcons.phone,
              message: "This phone couldn't start the call. Dial ${e.number} on the keypad.",
            ),
          ],
          if (detail.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(detail, style: TabiText.secondary(t)),
          ],
          if (mayFailOnForeignSim(e)) ...[
            const SizedBox(height: 6),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Icon(LucideIcons.triangleAlert, size: 14, color: t.warn),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text('May not work with foreign SIMs.', style: TabiText.label(t, size: 13, color: t.warn)),
                ),
              ],
            ),
          ],
          if (e.sayThis.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text('Say this', style: TabiText.label(t, size: 12, color: t.ink2)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [for (final p in e.sayThis) _SayButton(phrase: p, onTap: () => onSay(p))],
            ),
          ],
          if (e.script.isNotEmpty) ...[
            const SizedBox(height: 14),
            Text('Calling an ambulance, step by step', style: TabiText.label(t, size: 12, color: t.ink2)),
            const SizedBox(height: 8),
            for (final (i, step) in e.script.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 22,
                      height: 22,
                      margin: const EdgeInsets.only(right: 10),
                      decoration: BoxDecoration(color: t.ink, shape: BoxShape.circle),
                      alignment: Alignment.center,
                      child: Text(
                        '${i + 1}',
                        textScaler: TextScaler.noScaling,
                        style: TabiText.numerals(t, size: 12, color: t.bg),
                      ),
                    ),
                    Expanded(child: Text(step, style: TabiText.body(t, size: 15))),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}

/// A Japanese line with its meaning; opens a Show card.
class _SayButton extends StatelessWidget {
  const _SayButton({required this.phrase, required this.onTap, super.key});
  final Phrase phrase;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      hint: 'Opens a card to show',
      child: Material(
        color: t.tint,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(TabiDims.keyRadius)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: TabiDims.minTarget),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(phrase.ja, style: TabiText.label(t, size: 16)),
                  const SizedBox(height: 2),
                  Text(phrase.en, style: TabiText.secondary(t, size: 12)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
