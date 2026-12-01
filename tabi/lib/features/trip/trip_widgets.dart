import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import 'trip_data.dart';

String itineraryKindLabel(ItineraryKind k) => switch (k) {
      ItineraryKind.visit => 'Visit',
      ItineraryKind.meal => 'Meal',
      ItineraryKind.transit => 'Travel',
      ItineraryKind.lodging => 'Stay',
      ItineraryKind.reservation => 'Booking',
      ItineraryKind.free => 'Free time',
    };

IconData itineraryKindIcon(ItineraryKind k) => switch (k) {
      ItineraryKind.visit => LucideIcons.mapPin,
      ItineraryKind.meal => LucideIcons.utensils,
      ItineraryKind.transit => LucideIcons.trainFront,
      ItineraryKind.lodging => LucideIcons.bedDouble,
      ItineraryKind.reservation => LucideIcons.ticket,
      ItineraryKind.free => LucideIcons.coffee,
    };

String reservationKindLabel(ReservationKind k) => switch (k) {
      ReservationKind.flight => 'Flight',
      ReservationKind.hotel => 'Hotel',
      ReservationKind.train => 'Train',
      ReservationKind.restaurant => 'Restaurant',
      ReservationKind.activity => 'Activity',
      ReservationKind.other => 'Other',
    };

IconData reservationKindIcon(ReservationKind k) => switch (k) {
      ReservationKind.flight => LucideIcons.plane,
      ReservationKind.hotel => LucideIcons.bedDouble,
      ReservationKind.train => LucideIcons.trainFront,
      ReservationKind.restaurant => LucideIcons.utensils,
      ReservationKind.activity => LucideIcons.ticket,
      ReservationKind.other => LucideIcons.bookmark,
    };

IconData entryIcon(TimelineEntry e) =>
    e.item != null ? itineraryKindIcon(e.item!.kind) : reservationKindIcon(e.reservation!.kind);

String entryKindLabel(TimelineEntry e) =>
    e.item != null ? itineraryKindLabel(e.item!.kind) : '${reservationKindLabel(e.reservation!.kind)} booking';

/// A pushed page: paper, a back button, a mincho title, the body and an
/// optional bottom-anchored action area.
class SubPage extends StatelessWidget {
  const SubPage({required this.title, required this.body, this.trailing = const [], this.bottom, super.key});

  final String title;
  final Widget body;
  final List<Widget> trailing;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return PaperBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 4, TabiDims.gutter, 4),
                child: Row(
                  children: [
                    TabiIconButton(
                      icon: LucideIcons.arrowLeft,
                      label: 'Back',
                      onPressed: () => Navigator.of(context).maybePop(),
                    ),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Semantics(
                        header: true,
                        child: Text(
                          title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TabiText.display(t, size: 24),
                        ),
                      ),
                    ),
                    for (final w in trailing) ...[const SizedBox(width: 8), w],
                  ],
                ),
              ),
              Expanded(child: body),
              if (bottom != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 8, TabiDims.gutter, 12),
                  child: bottom,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A labelled group of form controls.
class FieldLabel extends StatelessWidget {
  const FieldLabel(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(2, 14, 2, 6),
        child: Text(text, style: TabiText.label(context.tokens, size: 13, color: context.tokens.ink2)),
      );
}

/// Picks a Japan wall-clock date and time; returns the instant, or null when
/// the traveller backs out.
Future<DateTime?> pickJapanDateTime(
  BuildContext context, {
  required DateTime today,
  DateTime? initial,
  int defaultHour = 12,
}) async {
  final start = initial?.toUtc().add(const Duration(hours: 9));
  final first = today.subtract(const Duration(days: 365));
  final last = today.add(const Duration(days: 365 * 3));
  var initialDate = start == null ? today : DateTime.utc(start.year, start.month, start.day);
  if (initialDate.isBefore(first)) initialDate = first;
  if (initialDate.isAfter(last)) initialDate = last;
  final date = await showDatePicker(
    context: context,
    initialDate: initialDate,
    firstDate: first,
    lastDate: last,
    helpText: 'Date in Japan',
  );
  if (date == null || !context.mounted) return null;
  final time = await showTimePicker(
    context: context,
    initialTime: TimeOfDay(hour: start?.hour ?? defaultHour, minute: start?.minute ?? 0),
    helpText: 'Time in Japan',
  );
  if (time == null) return null;
  return japanInstant(date.year, date.month, date.day, time.hour, time.minute);
}
