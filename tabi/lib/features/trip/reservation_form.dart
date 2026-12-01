import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';
import 'trip_data.dart';
import 'trip_widgets.dart';

/// Add or edit one reservation. Hotels are reservations with check-in and
/// check-out. All times are Japan time.
class ReservationFormScreen extends ConsumerStatefulWidget {
  const ReservationFormScreen({this.existing, this.initialDay, super.key});
  final Reservation? existing;

  /// Pre-fills the start date (`YYYY-MM-DD`) when adding from a day.
  final String? initialDay;

  @override
  ConsumerState<ReservationFormScreen> createState() => _ReservationFormScreenState();
}

class _ReservationFormScreenState extends ConsumerState<ReservationFormScreen> {
  late final _title = TextEditingController(text: widget.existing?.title ?? '');
  late final _code = TextEditingController(text: widget.existing?.confirmation ?? '');
  late final _address = TextEditingController(text: widget.existing?.address ?? '');
  late final _notes = TextEditingController(text: widget.existing?.notes ?? '');
  late ReservationKind _kind = widget.existing?.kind ?? ReservationKind.hotel;
  late DateTime? _start = widget.existing?.startAt;
  late DateTime? _end = widget.existing?.endAt;
  bool _busy = false;

  @override
  void dispose() {
    _title.dispose();
    _code.dispose();
    _address.dispose();
    _notes.dispose();
    super.dispose();
  }

  bool get _isHotel => _kind == ReservationKind.hotel;
  bool get _endBeforeStart => _start != null && _end != null && _end!.isBefore(_start!);
  bool get _canSave => _title.text.trim().isNotEmpty && !_endBeforeStart && !_busy;

  DateTime get _today {
    final j = japanNow(ref.read(clockProvider)());
    return DateTime.utc(j.year, j.month, j.day);
  }

  Future<void> _pick({required bool start}) async {
    DateTime? initial = start ? _start : (_end ?? _start);
    if (initial == null && widget.initialDay != null) {
      final d = parseYmd(widget.initialDay);
      if (d != null) initial = japanInstant(d.year, d.month, d.day, _isHotel ? (start ? 15 : 11) : 12);
    }
    final picked = await pickJapanDateTime(
      context,
      today: _today,
      initial: initial,
      defaultHour: _isHotel ? (start ? 15 : 11) : 12,
    );
    if (picked == null || !mounted) return;
    setState(() => start ? _start = picked : _end = picked);
  }

  Future<void> _copyCode() async {
    final code = _code.text.trim();
    if (code.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: code));
    if (mounted) showTabiSnack(context, 'Confirmation code copied');
  }

  Future<void> _save() async {
    if (!_canSave) return;
    setState(() => _busy = true);
    final repo = ref.read(reservationRepositoryProvider);
    final existing = widget.existing;
    if (existing == null) {
      await repo.add(
        kind: _kind,
        title: _title.text,
        confirmation: _code.text,
        startAt: _start,
        endAt: _end,
        address: _address.text,
        notes: _notes.text,
      );
    } else {
      await repo.edit(
        existing.id,
        kind: _kind,
        title: _title.text,
        confirmation: _code.text,
        startAt: _start,
        endAt: _end,
        address: _address.text,
        notes: _notes.text,
      );
    }
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _delete() async {
    final existing = widget.existing!;
    setState(() => _busy = true);
    final repo = ref.read(reservationRepositoryProvider);
    final messenger = ScaffoldMessenger.maybeOf(context);
    await repo.softDelete(existing.id);
    if (!mounted) return;
    Navigator.of(context).pop();
    messenger
      ?..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text('Deleted "${existing.title}"'),
          duration: const Duration(seconds: 5),
          action: SnackBarAction(label: 'Undo', onPressed: () => repo.restore(existing.id)),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final editing = widget.existing != null;
    return SubPage(
      title: editing ? 'Reservation' : 'Add reservation',
      bottom: Row(
        children: [
          if (editing) ...[
            TabiButton(
              label: 'Delete',
              icon: LucideIcons.trash2,
              kind: TabiButtonKind.ghost,
              height: TabiDims.bigTarget,
              onPressed: _busy ? null : _delete,
            ),
            const SizedBox(width: 8),
          ],
          Expanded(
            child: TabiButton(
              label: 'Save',
              icon: LucideIcons.check,
              kind: TabiButtonKind.primary,
              height: TabiDims.bigTarget,
              expand: true,
              onPressed: _canSave ? _save : null,
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 16),
        children: [
          const FieldLabel('Kind'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final k in ReservationKind.values)
                TabiChip(
                  label: reservationKindLabel(k),
                  icon: reservationKindIcon(k),
                  selected: k == _kind,
                  onTap: () => setState(() => _kind = k),
                ),
            ],
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _title,
            textCapitalization: TextCapitalization.words,
            decoration: InputDecoration(
              labelText: _isHotel ? 'Hotel name' : 'Title',
              hintText: _isHotel ? 'Hotel Gracery Shinjuku' : 'JL 44 London to Tokyo',
            ),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _code,
            autocorrect: false,
            enableSuggestions: false,
            textCapitalization: TextCapitalization.characters,
            decoration: InputDecoration(
              labelText: 'Confirmation code',
              suffixIcon: Padding(
                padding: const EdgeInsets.only(right: 4),
                child: TabiIconButton(
                  icon: LucideIcons.copy,
                  label: 'Copy confirmation code',
                  onPressed: _code.text.trim().isEmpty ? null : _copyCode,
                ),
              ),
            ),
            onChanged: (_) => setState(() {}),
          ),
          FieldLabel(_isHotel ? 'Check-in and check-out (Japan time)' : 'Starts and ends (Japan time)'),
          _WhenRow(
            label: _isHotel ? 'Check-in' : 'Starts',
            value: _start,
            onPick: () => _pick(start: true),
            onClear: () => setState(() => _start = null),
          ),
          const SizedBox(height: 8),
          _WhenRow(
            label: _isHotel ? 'Check-out' : 'Ends',
            value: _end,
            onPick: () => _pick(start: false),
            onClear: () => setState(() => _end = null),
          ),
          if (_endBeforeStart)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: StatusBanner(
                tone: BannerTone.warn,
                message: _isHotel ? 'Check-out is before check-in.' : 'The end is before the start.',
              ),
            ),
          const SizedBox(height: 14),
          TextField(
            controller: _address,
            minLines: 1,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Address (optional)'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _notes,
            textCapitalization: TextCapitalization.sentences,
            minLines: 2,
            maxLines: 5,
            decoration: const InputDecoration(labelText: 'Notes (optional)'),
          ),
          const SizedBox(height: 10),
          Text(
            'A reservation with a start date shows up in that day\'s plan.',
            style: TabiText.secondary(t),
          ),
        ],
      ),
    );
  }
}

class _WhenRow extends StatelessWidget {
  const _WhenRow({required this.label, required this.value, required this.onPick, required this.onClear});
  final String label;
  final DateTime? value;
  final VoidCallback onPick;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return TabiCard(
      onTap: onPick,
      padding: const EdgeInsets.fromLTRB(14, 6, 6, 6),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: TabiDims.minTarget),
        child: Row(
          children: [
            Icon(LucideIcons.calendarClock, size: 18, color: t.ink2),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(label, style: TabiText.secondary(t, size: 12)),
                  Text(
                    value == null ? 'Not set' : formatJapanDateTime(value!),
                    style: value == null ? TabiText.body(t).copyWith(color: t.ink2) : TabiText.label(t, size: 16),
                  ),
                ],
              ),
            ),
            if (value != null)
              TabiIconButton(icon: LucideIcons.x, label: 'Clear $label', onPressed: onClear)
            else
              Padding(
                padding: const EdgeInsets.only(right: 10),
                child: Icon(LucideIcons.chevronRight, size: 18, color: t.ink2),
              ),
          ],
        ),
      ),
    );
  }
}
