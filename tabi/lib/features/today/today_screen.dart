import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/widgets.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';
import '../map/map_links.dart';
import '../safety/sos_sheet.dart';
import '../settings/retention.dart';
import '../trip/trip_data.dart';
import '../trip/trip_widgets.dart';
import 'weather.dart';

/// The trip hub: what is next, the four things you reach for most, and the
/// checklist that fits the day.
class TodayScreen extends ConsumerStatefulWidget {
  const TodayScreen({this.extraCards = const [], super.key});

  /// Cards other features add after the quick actions (suggestions, spend).
  final List<Widget> extraCards;

  @override
  ConsumerState<TodayScreen> createState() => _TodayScreenState();
}

class _TodayScreenState extends ConsumerState<TodayScreen> {
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    // Keeps the clock, the countdown and "next up" current.
    _tick = Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted) setState(() {});
    });
    // Today is the first screen of every launch: apply "Keep history for" once.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) ref.read(historyPurgeProvider);
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(clockProvider)();
    final settings = ref.watch(settingsProvider);
    final trip = TripInfo.from(settings, now);
    final city = ref.watch(todayCityProvider);
    final timeline = ref.watch(timelineProvider(trip.todayKey)).value;
    final hasPlans = timeline != null && timeline.isNotEmpty;
    final showNextUp = switch (trip.phase) {
      TripPhase.during || TripPhase.unset => true,
      TripPhase.before || TripPhase.after => hasPlans,
    };
    final checklist = switch (trip.phase) {
      TripPhase.before || TripPhase.unset => (group: ChecklistRepository.preTrip, scope: null),
      TripPhase.during => (group: ChecklistRepository.daily, scope: trip.todayKey),
      TripPhase.after => null,
    };

    return PaperBackground(
      child: Material(
        type: MaterialType.transparency,
        child: SafeArea(
          bottom: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ScreenHeader(
                section: TabiSection.today,
                title: city.name,
                trailing: [
                  TabiIconButton(
                    icon: LucideIcons.settings,
                    label: 'Settings',
                    onPressed: () => context.push('/settings'),
                  ),
                  SosPill(onTap: () => showSosSheet(context)),
                ],
              ),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 28),
                  children: [
                    _DateAndWeather(now: now),
                    const SizedBox(height: 12),
                    if (trip.phase == TripPhase.before) ...[
                      _CountdownCard(trip: trip, city: city.name),
                      const SizedBox(height: 12),
                    ],
                    if (showNextUp) ...[_NextUpCard(entries: timeline, now: now), const SizedBox(height: 12)],
                    const _QuickActions(),
                    for (final card in widget.extraCards) ...[const SizedBox(height: 12), card],
                    if (checklist != null) _ChecklistCard(listKey: checklist, daily: trip.phase == TripPhase.during),
                    const SizedBox(height: 16),
                    const _Links(),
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

// ---------------------------------------------------------------------------
// Header lines
// ---------------------------------------------------------------------------

class _DateAndWeather extends ConsumerWidget {
  const _DateAndWeather({required this.now});
  final DateTime now;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final j = japanNow(now);
    final weather = ref.watch(todayWeatherProvider);
    final w = weather.value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '${formatDayLong(j)} · ${formatMinutes(j.hour * 60 + j.minute)} Japan time',
          style: TabiText.label(t, size: 14, color: t.ink2),
        ),
        if (weather.isLoading && w == null) ...[
          const SizedBox(height: 8),
          const Skeleton(height: 18, width: 180),
        ] else if (w != null) ...[
          const SizedBox(height: 6),
          Semantics(
            label: _spoken(w),
            child: ExcludeSemantics(
              child: Wrap(
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 2,
                children: [
                  Icon(w.look.icon, size: 20, color: t.ink),
                  Text('${w.tempC.round()}°C', style: TabiText.numerals(t, size: 18)),
                  Text(w.look.word, style: TabiText.secondary(t, size: 14)),
                  if (w.maxC != null && w.minC != null)
                    Text(
                      'H ${w.maxC!.round()}°  L ${w.minC!.round()}°',
                      style: TabiText.numerals(t, size: 13, color: t.ink2),
                    ),
                ],
              ),
            ),
          ),
          if (w.bringUmbrella) ...[
            const SizedBox(height: 4),
            Row(
              children: [
                Icon(LucideIcons.umbrella, size: 15, color: t.accent),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'Rain is likely in the next 3 hours (${w.rainNext3hPercent}%). Take an umbrella.',
                    style: TabiText.secondary(t, size: 13).copyWith(color: t.ink),
                  ),
                ),
              ],
            ),
          ],
          const SizedBox(height: 2),
          Text(weatherAttribution, style: TabiText.secondary(t, size: 11)),
        ],
      ],
    );
  }

  static String _spoken(Weather w) => [
    '${w.tempC.round()} degrees, ${w.look.word}',
    if (w.maxC != null && w.minC != null) 'high ${w.maxC!.round()}, low ${w.minC!.round()}',
  ].join(', ');
}

// ---------------------------------------------------------------------------
// Countdown (before the trip)
// ---------------------------------------------------------------------------

class _CountdownCard extends StatelessWidget {
  const _CountdownCard({required this.trip, required this.city});
  final TripInfo trip;
  final String city;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final n = trip.daysToStart;
    final start = trip.start!;
    final end = trip.end;
    final range = end == null || end == start
        ? formatDate(start)
        : '${start.day} ${monthShort(start)} to ${formatDate(end)}';
    return Semantics(
      label: '$n ${n == 1 ? 'day' : 'days'} to $city. $range',
      child: ExcludeSemantics(
        child: TabiCard(
          child: Row(
            children: [
              Text('$n', style: TabiText.numerals(t, size: 52, color: t.primary)),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${n == 1 ? 'day' : 'days'} to $city', style: TabiText.display(t, size: 20)),
                    const SizedBox(height: 2),
                    Text(range, style: TabiText.secondary(t, size: 14)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Stamp(size: 36),
            ],
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Next up (departure-board row)
// ---------------------------------------------------------------------------

class _NextUpCard extends StatelessWidget {
  const _NextUpCard({required this.entries, required this.now});
  final List<TimelineEntry>? entries;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final list = entries;
    if (list == null) {
      return const TabiCard(child: Skeleton(height: 44));
    }
    final nowMin = japanMinutesOf(now);
    // Still to come: timed entries from a quarter of an hour ago onwards,
    // then anything without a time.
    final upcoming = [
      for (final e in list)
        if (e.startMin == null || e.startMin! >= nowMin - 15) e,
    ];

    if (upcoming.isEmpty) {
      return TabiCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(LucideIcons.calendarDays, size: 22, color: t.ink2),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(list.isEmpty ? 'Nothing planned' : 'Nothing more today', style: TabiText.title(t)),
                      Text(
                        list.isEmpty
                            ? 'Add a stop or a booking and it shows up here.'
                            : 'Everything on today\'s plan is behind you.',
                        style: TabiText.secondary(t, size: 14),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TabiButton(
              label: 'Open itinerary',
              icon: LucideIcons.calendarPlus,
              kind: TabiButtonKind.tonal,
              onPressed: () => context.push('/itinerary'),
            ),
          ],
        ),
      );
    }

    final next = upcoming.first;
    final later = upcoming.skip(1).take(2).toList();
    final board = t.roundel(TabiSection.today);
    final onBoard = t.onRoundel;
    final min = next.startMin;
    final spoken = [
      'Next up',
      if (min != null) 'at ${formatMinutes(min)}' else 'any time',
      next.title,
      if (next.note != null) next.note!,
    ].join(', ');

    return TabiCard(
      padding: EdgeInsets.zero,
      onTap: () => context.push('/itinerary'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            button: true,
            label: spoken,
            child: ExcludeSemantics(
              child: IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      color: board,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'NEXT UP',
                            style: TabiText.label(t, size: 11, color: onBoard).copyWith(letterSpacing: 1),
                          ),
                          const SizedBox(height: 4),
                          if (min != null)
                            Text(
                              formatMinutes(min),
                              // Already large: let it grow a little, not push the title out.
                              textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.2),
                              style: TabiText.numerals(t, size: 30, color: onBoard),
                            )
                          else
                            Text('Anytime', style: TabiText.label(t, size: 18, color: onBoard)),
                          if (min != null) ...[
                            const SizedBox(height: 2),
                            Text(_until(min - nowMin), style: TabiText.label(t, size: 12, color: onBoard)),
                          ],
                        ],
                      ),
                    ),
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Icon(entryIcon(next), size: 16, color: t.ink2),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    entryKindLabel(next),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TabiText.label(t, size: 12, color: t.ink2),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              next.title,
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                              style: TabiText.title(t, size: 18),
                            ),
                            if (next.note != null)
                              Text(
                                next.note!,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TabiText.secondary(t, size: 14),
                              ),
                          ],
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.only(right: 10),
                      child: Icon(LucideIcons.chevronRight, size: 18, color: t.ink2),
                    ),
                  ],
                ),
              ),
            ),
          ),
          for (final e in later) ...[
            Divider(height: 1, color: t.line),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
              child: Row(
                children: [
                  Text(
                    e.startMin == null ? 'Any' : formatMinutes(e.startMin!),
                    style: TabiText.numerals(t, size: 15, color: t.ink2),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      e.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TabiText.body(t, size: 15),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  static String _until(int minutes) {
    if (minutes <= 0) return 'now';
    if (minutes < 60) return 'in $minutes min';
    final h = minutes ~/ 60, m = minutes % 60;
    return m == 0 ? 'in $h h' : 'in $h h $m min';
  }
}

// ---------------------------------------------------------------------------
// Quick actions
// ---------------------------------------------------------------------------

class _QuickActions extends ConsumerWidget {
  const _QuickActions();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Widget tile(String label, IconData icon, TabiSection section, VoidCallback onTap) => Expanded(
      child: _QuickTile(label: label, icon: icon, section: section, onTap: onTap),
    );
    return Column(
      children: [
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              tile('Talk', LucideIcons.languages, TabiSection.talk, () => context.go('/talk')),
              const SizedBox(width: 10),
              tile('Lens', LucideIcons.camera, TabiSection.lens, () => context.go('/lens')),
            ],
          ),
        ),
        const SizedBox(height: 10),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              tile('Convert', LucideIcons.japaneseYen, TabiSection.yen, () => context.go('/yen')),
              const SizedBox(width: 10),
              tile('Take me home', LucideIcons.house, TabiSection.map, () => openTakeMeHome(context, ref)),
            ],
          ),
        ),
      ],
    );
  }
}

class _QuickTile extends StatelessWidget {
  const _QuickTile({required this.label, required this.icon, required this.section, required this.onTap});
  final String label;
  final IconData icon;
  final TabiSection section;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      child: TabiCard(
        onTap: onTap,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: t.roundel(section), shape: BoxShape.circle),
                child: Icon(icon, size: 21, color: t.onRoundel),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: TabiText.title(t, size: 16)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

class _ChecklistCard extends ConsumerStatefulWidget {
  const _ChecklistCard({required this.listKey, required this.daily});
  final ChecklistKey listKey;
  final bool daily;

  @override
  ConsumerState<_ChecklistCard> createState() => _ChecklistCardState();
}

class _ChecklistCardState extends ConsumerState<_ChecklistCard> {
  static const _collapsed = 5;
  bool _all = false;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final entries = ref.watch(checklistProvider(widget.listKey)).value;
    if (entries == null || entries.isEmpty) return const SizedBox.shrink();
    final done = entries.where((e) => e.done).length;
    final shown = _all || widget.daily ? entries : entries.take(_collapsed).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(
          widget.daily ? 'Before you head out' : 'Before you go',
          trailing: Text('$done of ${entries.length}', style: TabiText.label(t, size: 13, color: t.ink2)),
        ),
        TabiCard(
          padding: EdgeInsets.zero,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 14, 14, 6),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(3),
                  child: LinearProgressIndicator(
                    value: done / entries.length,
                    minHeight: 6,
                    backgroundColor: t.line,
                    color: t.good,
                    semanticsLabel: 'Checklist progress, $done of ${entries.length} done',
                    semanticsValue: '${(100 * done / entries.length).round()}',
                  ),
                ),
              ),
              for (final e in shown)
                _ChecklistRow(
                  entry: e,
                  showDetail: _all || widget.daily,
                  onTap: () => ref.read(checklistRepositoryProvider).setDone(e.stateId, !e.done),
                ),
              if (!widget.daily && entries.length > _collapsed)
                Padding(
                  padding: const EdgeInsets.fromLTRB(6, 0, 6, 6),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: TabiButton(
                      label: _all ? 'Show fewer' : 'Show all ${entries.length}',
                      icon: _all ? LucideIcons.chevronUp : LucideIcons.chevronDown,
                      kind: TabiButtonKind.ghost,
                      onPressed: () => setState(() => _all = !_all),
                    ),
                  ),
                )
              else
                const SizedBox(height: 6),
            ],
          ),
        ),
      ],
    );
  }
}

class _ChecklistRow extends StatelessWidget {
  const _ChecklistRow({required this.entry, required this.showDetail, required this.onTap});
  final ChecklistEntry entry;
  final bool showDetail;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final done = entry.done;
    return Semantics(
      checked: done,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: TabiDims.minTarget),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  // Centres the mark on the first line of text at any text size.
                  padding: EdgeInsets.only(
                    top: ((MediaQuery.textScalerOf(context).scale(15) * 1.4 - 22) / 2).clamp(0, 20),
                  ),
                  child: Icon(
                    done ? LucideIcons.circleCheckBig : LucideIcons.circle,
                    size: 22,
                    color: done ? t.good : t.ink2,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        entry.item.title,
                        style: TabiText.body(t, size: 15).copyWith(
                          color: done ? t.ink2 : t.ink,
                          decoration: done ? TextDecoration.lineThrough : null,
                          decorationColor: t.ink2,
                        ),
                      ),
                      if (showDetail && entry.item.detail != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Text(entry.item.detail!, style: TabiText.secondary(t, size: 13)),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

class _Links extends StatelessWidget {
  const _Links();

  @override
  Widget build(BuildContext context) {
    Widget link(String label, IconData icon, String route) =>
        TabiButton(label: label, icon: icon, onPressed: () => context.push(route));
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        link('Phrasebook', LucideIcons.bookOpen, '/phrasebook'),
        link('Itinerary', LucideIcons.calendarDays, '/itinerary'),
        link('Expenses', LucideIcons.wallet, '/expenses'),
        link('Tax-free', LucideIcons.receiptText, '/tax-free'),
      ],
    );
  }
}
