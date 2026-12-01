import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/util/failure.dart';
import '../safety/sos_sheet.dart';
import 'bubbles.dart';
import 'interpreter.dart';
import 'talk_controller.dart';
import 'talk_widgets.dart';

/// Live interpreter. English and Japanese only, fixed by the trip: there is no
/// language picker and no chat.
class TalkScreen extends ConsumerStatefulWidget {
  const TalkScreen({this.initialContext, this.destinationPlaceId, this.destinationName, super.key});
  final String? initialContext;
  final String? destinationPlaceId;
  final String? destinationName;

  @override
  ConsumerState<TalkScreen> createState() => _TalkScreenState();
}

class _TalkScreenState extends ConsumerState<TalkScreen> {
  final _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    final initial = widget.initialContext;
    if (initial != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final ctx = TalkContext.values.firstWhere((c) => c.name == initial, orElse: () => TalkContext.general);
        ref.read(talkProvider.notifier).setContext(ctx, destinationName: widget.destinationName);
      });
    }
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(talkProvider);
    final pack = ref.watch(packProvider);
    final ctl = ref.read(talkProvider.notifier);
    ref.listen(
      talkProvider.select((s) => s.bubbles.fold<int>(s.bubbles.length, (sum, b) => sum + b.dstText.length)),
      (_, _) => _scrollToEnd(),
    );

    return PaperBackground(
      child: SafeArea(
        bottom: false,
        child: Column(
          children: [
            ScreenHeader(
              section: TabiSection.talk,
              title: 'Talk',
              trailing: [
                _Menu(state: state),
                SosPill(onTap: () => showSosSheet(context)),
              ],
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: TabiDims.gutter),
              child: Row(
                children: [
                  Semantics(
                    label: 'English and ${pack.languageName}. The language pair is set by your trip.',
                    child: Tooltip(
                      message: 'Set by your trip',
                      child: ExcludeSemantics(
                        child: TabiChip(label: 'English  ⇄  ${pack.languageNative}', icon: LucideIcons.lock),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  _StatusDot(status: state.status),
                  const Spacer(),
                  _ContextChip(current: state.context),
                ],
              ),
            ),
            if (state.destinationName != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 8, TabiDims.gutter, 0),
                child: StatusBanner(
                  icon: LucideIcons.mapPin,
                  message: 'Asking the way to ${state.destinationName}. Directions you hear are saved as steps.',
                ),
              ),
            const SizedBox(height: 8),
            Expanded(
              child: state.layout == TalkLayout.faceToFace
                  ? _FaceToFace(state: state)
                  : _Chat(state: state, scroll: _scroll),
            ),
            _Controls(state: state, ctl: ctl),
          ],
        ),
      ),
    );
  }
}

class _StatusDot extends StatelessWidget {
  const _StatusDot({required this.status});
  final TalkStatus status;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final (color, label) = switch (status) {
      TalkStatus.live => (t.good, 'Live'),
      TalkStatus.warming => (t.warn, 'Connecting'),
      TalkStatus.failed => (t.bad, 'Stopped'),
      TalkStatus.paused => (t.ink2, 'Paused'),
      TalkStatus.idle => (t.ink2, 'Off'),
    };
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
        const SizedBox(width: 5),
        Text(label, style: TabiText.label(t, size: 12, color: color)),
      ],
    );
  }
}

class _ContextChip extends ConsumerWidget {
  const _ContextChip({required this.current});
  final TalkContext current;

  static String label(TalkContext c) => switch (c) {
        TalkContext.general => 'General',
        TalkContext.food => 'Food',
        TalkContext.directions => 'Directions',
        TalkContext.shopping => 'Shopping',
        TalkContext.hotel => 'Hotel',
        TalkContext.transport => 'Transport',
        TalkContext.medical => 'Medical',
      };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    return PopupMenuButton<TalkContext>(
      tooltip: 'What the conversation is about',
      color: t.surface,
      onSelected: (c) => ref.read(talkProvider.notifier).setContext(c),
      itemBuilder: (_) => [
        for (final c in TalkContext.values)
          PopupMenuItem(value: c, child: Text(label(c), style: TabiText.body(t, size: 15))),
      ],
      child: TabiChip(label: label(current), icon: LucideIcons.chevronDown),
    );
  }
}

class _Menu extends ConsumerWidget {
  const _Menu({required this.state});
  final TalkViewState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final settings = ref.watch(settingsProvider);
    final aloud = settings.speakEnglishAloud == TriState.on;
    return PopupMenuButton<String>(
      tooltip: 'More',
      color: t.surface,
      icon: Icon(LucideIcons.ellipsis, color: t.ink),
      onSelected: (v) async {
        switch (v) {
          case 'phrasebook':
            await context.push('/phrasebook');
          case 'aloud':
            await ref.read(settingsProvider.notifier).update({'speakEnglishAloud': aloud ? 'off' : 'on'});
            ref.read(talkProvider.notifier).setEnglishAudio(on: !aloud);
          case 'romaji':
            await ref.read(settingsProvider.notifier).update({'showRomaji': !settings.showRomaji});
          case 'clear':
            await ref.read(talkProvider.notifier).clearTranscript();
          case 'settings':
            await context.push('/settings');
        }
      },
      itemBuilder: (_) => [
        const PopupMenuItem(value: 'phrasebook', child: Text('Phrasebook')),
        PopupMenuItem(value: 'aloud', child: Text(aloud ? 'Stop speaking English aloud' : 'Speak English aloud too')),
        PopupMenuItem(value: 'romaji', child: Text(settings.showRomaji ? 'Hide romaji' : 'Show romaji')),
        if (state.bubbles.isNotEmpty) const PopupMenuItem(value: 'clear', child: Text('Clear this conversation')),
        const PopupMenuItem(value: 'settings', child: Text('Settings')),
      ],
    );
  }
}

class _Chat extends ConsumerWidget {
  const _Chat({required this.state, required this.scroll});
  final TalkViewState state;
  final ScrollController scroll;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notice = _Notice(state: state);
    if (state.bubbles.isEmpty) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 12),
        children: [notice, const _Starters()],
      );
    }
    return ListView.builder(
      controller: scroll,
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 12),
      itemCount: state.bubbles.length + 1,
      itemBuilder: (_, i) => i == state.bubbles.length ? notice : BubbleView(bubble: state.bubbles[i]),
    );
  }
}

/// Consent request or the current failure, with one clear action.
class _Notice extends ConsumerWidget {
  const _Notice({required this.state});
  final TalkViewState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final ctl = ref.read(talkProvider.notifier);
    if (state.needsConsent) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TabiCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Send your voice to OpenAI?', style: TabiText.title(t)),
              const SizedBox(height: 6),
              Text(
                'While the interpreter is on, Bilingual streams microphone audio straight to OpenAI to translate it. '
                'Nothing is recorded on this phone except the text you see. Machine translation can be wrong.',
                style: TabiText.body(t, size: 14),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TabiButton(label: 'Not now', onPressed: ctl.dismissConsent, expand: true),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TabiButton(
                      label: 'Allow',
                      kind: TabiButtonKind.primary,
                      onPressed: ctl.grantConsent,
                      expand: true,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }
    final failure = state.failure;
    if (state.status != TalkStatus.failed || failure == null) return const SizedBox.shrink();
    final (String label, VoidCallback action) = switch (failure) {
      MissingKeyFailure() || UnauthorizedFailure() => ('Open Settings', () => context.push('/settings')),
      CapReachedFailure() => ('Open Settings', () => context.push('/settings')),
      PermissionFailure() => ('Open iOS Settings', () => launchUrl(Uri.parse('app-settings:'))),
      OfflineFailure() => ('Phrasebook', () => context.push('/phrasebook')),
      _ => ('Try again', ctl.start),
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TabiCard(
        borderColor: t.bad.withValues(alpha: 0.5),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(LucideIcons.circleAlert, color: t.bad, size: 18),
                const SizedBox(width: 8),
                Expanded(child: Text(failureCopy(failure), style: TabiText.body(t, size: 15))),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                TabiButton(label: label, kind: TabiButtonKind.primary, onPressed: action),
                if (failure is MissingKeyFailure) ...[
                  const SizedBox(width: 10),
                  TabiButton(
                    label: 'Try the demo',
                    onPressed: () async {
                      await ref.read(settingsProvider.notifier).update({'demoMode': true});
                      await ctl.start();
                    },
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// First-turn helpers: the start of a conversation is the awkward part.
class _Starters extends ConsumerWidget {
  const _Starters();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final starters = [for (final id in const ['ess-02', 'ess-09', 'dir-12']) pack.phrase(id)].nonNulls.toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 4),
        Text(
          'Tap the microphone and speak. Bilingual says it in Japanese, and shows you what the other person says in English.',
          style: TabiText.body(t, size: 15).copyWith(color: t.ink2),
        ),
        const SectionLabel('Break the ice'),
        for (final p in starters)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: TabiCard(
              onTap: () => openShowCard(context, ShowCardData(headline: p.ja, romaji: p.romaji, caption: p.en)),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(p.ja, style: TabiText.title(t, size: 18)),
                        Text(p.en, style: TabiText.secondary(t, size: 14)),
                      ],
                    ),
                  ),
                  Icon(LucideIcons.maximize2, size: 18, color: t.ink2),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _FaceToFace extends ConsumerWidget {
  const _FaceToFace({required this.state});
  final TalkViewState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    TalkBubble? last(Speaker s) {
      for (final b in state.bubbles.reversed) {
        if (b.speaker == s) return b;
      }
      return null;
    }

    final you = last(Speaker.you);
    final them = last(Speaker.them);
    final ctl = ref.read(talkProvider.notifier);
    return Column(
      children: [
        if (state.needsConsent || state.status == TalkStatus.failed)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: TabiDims.gutter),
            child: _Notice(state: state),
          ),
        // The top half faces the other person, so it is upside down for you.
        Expanded(
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: TabiDims.gutter),
            decoration: BoxDecoration(
              color: t.surface,
              borderRadius: BorderRadius.circular(TabiDims.cardRadius),
              border: Border.all(color: t.line),
            ),
            child: Column(
              children: [
                if (state.mode == TalkMode.hold)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
                    child: RotatedBox(
                      quarterTurns: 2,
                      child: HoldButton(
                        leg: Leg.toEn,
                        held: state.heldLeg == Leg.toEn,
                        onChanged: (down) => ctl.hold(down ? Leg.toEn : null),
                        title: '押しながら話す',
                        subtitle: '日本語 → English',
                        height: 72,
                      ),
                    ),
                  ),
                Expanded(
                  child: FacePane(
                    label: '日本語',
                    text: you?.dstText,
                    placeholder: 'ここに日本語が表示されます',
                    flipped: true,
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        Expanded(
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: TabiDims.gutter),
            decoration: BoxDecoration(
              color: t.tint,
              borderRadius: BorderRadius.circular(TabiDims.cardRadius),
              border: Border.all(color: t.line),
            ),
            child: FacePane(
              label: 'English',
              text: them?.dstText,
              placeholder: 'What they say appears here in English',
            ),
          ),
        ),
        const SizedBox(height: 8),
      ],
    );
  }
}

class _Controls extends StatelessWidget {
  const _Controls({required this.state, required this.ctl});
  final TalkViewState state;
  final TalkController ctl;

  String get _statusText {
    if (state.mode == TalkMode.hold && state.status == TalkStatus.live) {
      return state.heldLeg == null ? 'Hold a button and speak' : 'Listening…';
    }
    return switch (state.status) {
      TalkStatus.idle => 'Tap the microphone to start',
      TalkStatus.warming => 'Connecting…',
      TalkStatus.paused => 'Paused to save battery. Tap to resume',
      TalkStatus.failed => 'Stopped',
      TalkStatus.live => switch (state.activity) {
          TalkActivity.quiet => state.mode == TalkMode.listen ? 'Listening to the room…' : 'Listening…',
          TalkActivity.hearing => 'Hearing you…',
          TalkActivity.translating => 'Translating…',
          TalkActivity.speaking => 'Speaking…',
        },
    };
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final face = state.layout == TalkLayout.faceToFace;
    return Container(
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 8, TabiDims.gutter, 30),
      decoration: BoxDecoration(
        color: t.bg.withValues(alpha: 0.96),
        border: Border(top: BorderSide(color: t.line)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          StatusLine(_statusText, color: state.status == TalkStatus.live ? t.ink : t.ink2),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Segmented<TalkMode>(
                semanticLabel: 'Interpreter mode',
                values: TalkMode.values,
                selected: state.mode,
                labelOf: (m) => switch (m) {
                  TalkMode.auto => 'Auto',
                  TalkMode.hold => 'Hold',
                  TalkMode.listen => 'Listen',
                },
                onChanged: ctl.setMode,
              ),
              TabiIconButton(
                icon: face ? LucideIcons.messagesSquare : LucideIcons.flipVertical2,
                label: face ? 'Chat layout' : 'Face-to-face layout',
                filled: true,
                onPressed: () => ctl.setLayout(face ? TalkLayout.chat : TalkLayout.faceToFace),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (state.mode == TalkMode.hold)
            Row(
              children: [
                if (!face) ...[
                  Expanded(
                    child: HoldButton(
                      leg: Leg.toEn,
                      held: state.heldLeg == Leg.toEn,
                      onChanged: (down) => ctl.hold(down ? Leg.toEn : null),
                      title: 'They speak',
                      subtitle: '日本語 → English',
                    ),
                  ),
                  const SizedBox(width: 10),
                ],
                Expanded(
                  child: HoldButton(
                    leg: Leg.toJa,
                    held: state.heldLeg == Leg.toJa,
                    onChanged: (down) => ctl.hold(down ? Leg.toJa : null),
                    title: 'I speak',
                    subtitle: 'English → 日本語',
                  ),
                ),
              ],
            )
          else
            Orb(status: state.status, activity: state.activity, onTap: ctl.toggle),
        ],
      ),
    );
  }
}
