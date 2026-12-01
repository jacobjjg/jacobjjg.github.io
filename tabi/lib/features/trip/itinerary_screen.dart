import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';
import 'item_sheet.dart';
import 'reservation_form.dart';
import 'trip_data.dart';
import 'trip_widgets.dart';

enum _Tab { plan, reservations }

/// Day-by-day plan plus the reservations vault.
class ItineraryScreen extends ConsumerStatefulWidget {
  const ItineraryScreen({this.initialDay, super.key});

  /// `YYYY-MM-DD` to open on; defaults to today when it is a trip day.
  final String? initialDay;

  @override
  ConsumerState<ItineraryScreen> createState() => _ItineraryScreenState();
}

class _ItineraryScreenState extends ConsumerState<ItineraryScreen> {
  _Tab _tab = _Tab.plan;
  late String? _day = widget.initialDay;

  Future<void> _addItem(String day) => showItemSheet(context, day: day);

  Future<void> _addReservation() => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => const ReservationFormScreen()),
      );

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(clockProvider)();
    final trip = TripInfo.from(ref.watch(settingsProvider), now);
    final days = trip.days;
    final keys = [for (final d in days) ymd(d)];
    var day = _day ?? (keys.contains(trip.todayKey) ? trip.todayKey : keys.first);
    if (!keys.contains(day)) day = keys.first;
    final date = days[keys.indexOf(day)];

    return SubPage(
      title: 'Itinerary',
      bottom: _tab == _Tab.plan
          ? TabiButton(
              label: 'Add to ${formatDayLong(date)}',
              icon: LucideIcons.plus,
              kind: TabiButtonKind.primary,
              height: TabiDims.bigTarget,
              expand: true,
              onPressed: () => _addItem(day),
            )
          : TabiButton(
              label: 'Add reservation',
              icon: LucideIcons.plus,
              kind: TabiButtonKind.primary,
              height: TabiDims.bigTarget,
              expand: true,
              onPressed: _addReservation,
            ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 10),
            child: Align(
              alignment: Alignment.centerLeft,
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Segmented<_Tab>(
                  values: _Tab.values,
                  selected: _tab,
                  semanticLabel: 'Itinerary section',
                  labelOf: (v) => v == _Tab.plan ? 'Plan' : 'Reservations',
                  onChanged: (v) => setState(() => _tab = v),
                ),
              ),
            ),
          ),
          if (_tab == _Tab.plan) ...[
            _DayChips(
              days: days,
              selected: day,
              today: trip.todayKey,
              onSelect: (d) => setState(() => _day = d),
            ),
            Expanded(child: _DayTimeline(key: ValueKey(day), day: day, date: date)),
          ] else
            const Expanded(child: _ReservationList()),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Day chips
// ---------------------------------------------------------------------------

class _DayChips extends StatefulWidget {
  const _DayChips({required this.days, required this.selected, required this.today, required this.onSelect});
  final List<DateTime> days;
  final String selected;
  final String today;
  final ValueChanged<String> onSelect;

  @override
  State<_DayChips> createState() => _DayChipsState();
}

class _DayChipsState extends State<_DayChips> {
  final _selectedKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _selectedKey.currentContext;
      if (ctx != null) Scrollable.ensureVisible(ctx, alignment: 0.5);
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: TabiDims.gutter),
      child: Row(
        children: [
          for (final d in widget.days) ...[
            Builder(
              builder: (context) {
                final key = ymd(d);
                final selected = key == widget.selected;
                final isToday = key == widget.today;
                final fg = selected ? t.bg : t.ink;
                return Semantics(
                  key: selected ? _selectedKey : null,
                  button: true,
                  selected: selected,
                  label: '${formatDayLong(d)}${isToday ? ', today' : ''}',
                  child: Material(
                    color: selected ? t.ink : t.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(TabiDims.keyRadius),
                      side: BorderSide(color: selected ? t.ink : t.line),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () {
                        HapticFeedback.selectionClick();
                        widget.onSelect(key);
                      },
                      child: ExcludeSemantics(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minWidth: 52, minHeight: 60),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  isToday ? 'Today' : weekdayShort(d),
                                  style: TabiText.label(t, size: 12, color: selected ? t.bg : t.ink2),
                                ),
                                const SizedBox(height: 2),
                                Text('${d.day}', style: TabiText.numerals(t, size: 20, color: fg)),
                                Text(monthShort(d), style: TabiText.label(t, size: 11, color: selected ? t.bg : t.ink2)),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
            const SizedBox(width: 8),
          ],
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// One day's timeline
// ---------------------------------------------------------------------------

class _DayTimeline extends ConsumerStatefulWidget {
  const _DayTimeline({required this.day, required this.date, super.key});
  final String day;
  final DateTime date;

  @override
  ConsumerState<_DayTimeline> createState() => _DayTimelineState();
}

class _DayTimelineState extends ConsumerState<_DayTimeline> {
  /// Swiped-away ids, hidden until the database stream catches up.
  final _hidden = <String>{};

  /// The order just dragged into place, shown until the stream confirms it.
  List<String>? _pendingOrder;

  Future<void> _remove(ItineraryItem item) async {
    final repo = ref.read(itineraryRepositoryProvider);
    setState(() => _hidden.add(item.id));
    await repo.softDelete(item.id);
    if (!mounted) return;
    showTabiSnack(
      context,
      'Removed "${item.title}"',
      actionLabel: 'Undo',
      onAction: () async {
        await repo.restore(item.id);
        if (mounted) setState(() => _hidden.remove(item.id));
      },
    );
  }

  Future<void> _open(TimelineEntry e) async {
    final item = e.item;
    if (item != null) {
      final result = await showItemSheet(context, day: widget.day, existing: item);
      if (result == ItemSheetResult.deleted && mounted) {
        final repo = ref.read(itineraryRepositoryProvider);
        showTabiSnack(
          context,
          'Removed "${item.title}"',
          actionLabel: 'Undo',
          onAction: () => repo.restore(item.id),
        );
      }
    } else {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => ReservationFormScreen(existing: e.reservation)),
      );
    }
  }

  void _reorder(List<TimelineEntry> anytime, int oldIndex, int newIndex) {
    final ids = [for (final e in anytime) e.item!.id];
    ids.insert(newIndex, ids.removeAt(oldIndex));
    HapticFeedback.selectionClick();
    setState(() => _pendingOrder = ids);
    ref.read(itineraryRepositoryProvider).reorder(widget.day, ids);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    ref.listen(timelineProvider(widget.day), (_, _) {
      if (_pendingOrder != null) setState(() => _pendingOrder = null);
    });
    final all = ref.watch(timelineProvider(widget.day)).value;
    if (all == null) {
      return const Padding(
        padding: EdgeInsets.all(TabiDims.gutter),
        child: Column(children: [Skeleton(height: 56), SizedBox(height: 10), Skeleton(height: 56)]),
      );
    }
    final entries = [
      for (final e in all)
        if (e.item == null || !_hidden.contains(e.item!.id)) e,
    ];
    if (entries.isEmpty) {
      return SingleChildScrollView(
        child: EmptyState(
          icon: LucideIcons.calendarPlus,
          title: 'Nothing planned for ${formatDayLong(widget.date)}',
          message: 'Add a stop, a meal or a train. Reservations with a date appear here by themselves.',
        ),
      );
    }
    final timed = [for (final e in entries) if (e.startMin != null) e];
    var anytime = [for (final e in entries) if (e.startMin == null) e];
    final order = _pendingOrder;
    if (order != null) {
      int at(TimelineEntry e) {
        final i = order.indexOf(e.item!.id);
        return i < 0 ? order.length : i;
      }

      anytime = [...anytime]..sort((a, b) => at(a).compareTo(at(b)));
    }

    Widget row(TimelineEntry e, List<TimelineEntry> group, {Widget? handle}) {
      final item = e.item;
      final child = _TimelineRow(
        entry: e,
        onTap: () => _open(e),
        first: identical(e, group.first),
        last: identical(e, group.last),
        handle: handle,
      );
      if (item == null) return child;
      return Dismissible(
        key: ValueKey('swipe-${e.key}'),
        direction: DismissDirection.endToStart,
        background: Container(
          alignment: Alignment.centerRight,
          padding: const EdgeInsets.only(right: 20),
          color: t.bad.withValues(alpha: 0.14),
          child: Icon(LucideIcons.trash2, color: t.bad, size: 20),
        ),
        onDismissed: (_) => _remove(item),
        child: child,
      );
    }

    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 14, TabiDims.gutter, 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(formatDayLong(widget.date), style: TabiText.display(t, size: 20)),
                  ),
                ),
                Text(
                  entries.length == 1 ? '1 plan' : '${entries.length} plans',
                  style: TabiText.secondary(t),
                ),
              ],
            ),
          ),
        ),
        SliverList.list(children: [for (final e in timed) row(e, timed)]),
        if (anytime.isNotEmpty) ...[
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: TabiDims.gutter),
              child: SectionLabel(
                'Anytime',
                trailing: anytime.length > 1
                    ? Text('Hold and drag to reorder', style: TabiText.secondary(t, size: 12))
                    : null,
              ),
            ),
          ),
          SliverReorderableList(
            itemCount: anytime.length,
            onReorderItem: (a, b) => _reorder(anytime, a, b),
            proxyDecorator: (child, _, _) => Material(color: t.surface, elevation: 3, child: child),
            itemBuilder: (context, i) {
              final e = anytime[i];
              return ReorderableDelayedDragStartListener(
                key: ValueKey(e.key),
                index: i,
                child: row(
                  e,
                  anytime,
                  handle: anytime.length > 1
                      ? ReorderableDragStartListener(
                          index: i,
                          child: Semantics(
                            container: true,
                            label: 'Drag to reorder ${e.title}',
                            child: SizedBox(
                              width: TabiDims.minTarget,
                              height: TabiDims.minTarget,
                              child: Icon(LucideIcons.gripVertical, size: 18, color: t.ink2),
                            ),
                          ),
                        )
                      : null,
                ),
              );
            },
          ),
        ],
        const SliverToBoxAdapter(child: SizedBox(height: 16)),
      ],
    );
  }
}

class _TimelineRow extends StatelessWidget {
  const _TimelineRow({
    required this.entry,
    required this.onTap,
    required this.first,
    required this.last,
    this.handle,
  });
  final TimelineEntry entry;
  final VoidCallback onTap;

  /// First and last in their group: the line starts and ends at the marker.
  final bool first;
  final bool last;
  final Widget? handle;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final min = entry.startMin;
    final line = t.roundel(TabiSection.today);
    final timeWidth = MediaQuery.textScalerOf(context).scale(16) * 3.9;
    final note = entry.note;
    return Semantics(
      button: true,
      label: [
        if (min != null) formatMinutes(min),
        entryKindLabel(entry),
        entry.title,
        ?note,
      ].join(', '),
      child: InkWell(
        onTap: onTap,
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(width: TabiDims.gutter),
              SizedBox(
                width: timeWidth,
                child: Padding(
                  padding: const EdgeInsets.only(top: 13),
                  child: ExcludeSemantics(
                    child: Text(
                      min == null ? '' : formatMinutes(min),
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.visible,
                      style: TabiText.numerals(t, size: 16),
                    ),
                  ),
                ),
              ),
              // Station-map line with a stop marker.
              SizedBox(
                width: 22,
                child: Stack(
                  alignment: Alignment.topCenter,
                  children: [
                    if (!first) Positioned(top: 0, height: 21, child: Container(width: 3, color: line)),
                    if (!last) Positioned(top: 21, bottom: 0, child: Container(width: 3, color: line)),
                    Positioned(
                      top: 14,
                      child: Container(
                        width: 14,
                        height: 14,
                        decoration: BoxDecoration(
                          color: entry.isReservation ? t.primary : t.surface,
                          shape: BoxShape.circle,
                          border: Border.all(color: entry.isReservation ? t.primary : line, width: 3),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ExcludeSemantics(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(entry.title, style: TabiText.title(t, size: 16)),
                        const SizedBox(height: 2),
                        Row(
                          children: [
                            Icon(entryIcon(entry), size: 14, color: entry.isReservation ? t.primary : t.ink2),
                            const SizedBox(width: 5),
                            Expanded(
                              child: Text(
                                entryKindLabel(entry),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TabiText.label(
                                  t,
                                  size: 12,
                                  color: entry.isReservation ? t.primary : t.ink2,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (note != null) ...[
                          const SizedBox(height: 3),
                          Text(
                            note,
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: TabiText.secondary(t, size: 14),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
              if (handle != null) Center(child: handle) else const SizedBox(width: TabiDims.gutter),
            ],
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Reservations
// ---------------------------------------------------------------------------

class _ReservationList extends ConsumerWidget {
  const _ReservationList();

  static String _when(Reservation r) {
    final s = r.startAt, e = r.endAt;
    if (s == null && e == null) return 'No date';
    if (s != null && e != null) return '${formatJapanDateTime(s)} to ${formatJapanDateTime(e)}';
    return s != null ? formatJapanDateTime(s) : 'Until ${formatJapanDateTime(e!)}';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final list = ref.watch(reservationsProvider).value;
    if (list == null) {
      return const Padding(
        padding: EdgeInsets.all(TabiDims.gutter),
        child: Column(children: [Skeleton(height: 72), SizedBox(height: 10), Skeleton(height: 72)]),
      );
    }
    if (list.isEmpty) {
      return const SingleChildScrollView(
        child: EmptyState(
          icon: LucideIcons.ticket,
          title: 'No reservations yet',
          message: 'Keep flights, hotels and bookings here. They stay on this phone and work offline.',
        ),
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 16),
      itemCount: list.length,
      separatorBuilder: (_, _) => const SizedBox(height: 10),
      itemBuilder: (context, i) {
        final r = list[i];
        final code = r.confirmation;
        return TabiCard(
          padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => ReservationFormScreen(existing: r)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: t.tint, shape: BoxShape.circle),
                child: Icon(reservationKindIcon(r.kind), size: 18, color: t.primary),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(r.title, style: TabiText.title(t, size: 16)),
                    const SizedBox(height: 2),
                    Text('${reservationKindLabel(r.kind)} · ${_when(r)}', style: TabiText.secondary(t, size: 13)),
                    if (code != null) ...[
                      const SizedBox(height: 4),
                      Text('Ref $code', style: TabiText.numerals(t, size: 15)),
                    ],
                  ],
                ),
              ),
              if (code != null)
                TabiIconButton(
                  icon: LucideIcons.copy,
                  label: 'Copy confirmation code',
                  onPressed: () async {
                    await Clipboard.setData(ClipboardData(text: code));
                    if (context.mounted) showTabiSnack(context, 'Confirmation code copied');
                  },
                )
              else
                const SizedBox(width: 8),
            ],
          ),
        );
      },
    );
  }
}
