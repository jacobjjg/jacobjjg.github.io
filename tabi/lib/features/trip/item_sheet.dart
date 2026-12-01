import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import 'trip_data.dart';
import 'trip_widgets.dart';

/// What the sheet did, so the screen can offer Undo after a delete.
enum ItemSheetResult { saved, deleted }

/// Opens the add or edit sheet for one itinerary item on [day] (`YYYY-MM-DD`).
Future<ItemSheetResult?> showItemSheet(BuildContext context, {required String day, ItineraryItem? existing}) =>
    showModalBottomSheet<ItemSheetResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => ItemSheet(day: day, existing: existing),
    );

class ItemSheet extends ConsumerStatefulWidget {
  const ItemSheet({required this.day, this.existing, super.key});
  final String day;
  final ItineraryItem? existing;

  @override
  ConsumerState<ItemSheet> createState() => _ItemSheetState();
}

class _ItemSheetState extends ConsumerState<ItemSheet> {
  static const _kinds = [
    ItineraryKind.visit,
    ItineraryKind.meal,
    ItineraryKind.transit,
    ItineraryKind.lodging,
    ItineraryKind.free,
  ];

  late final _title = TextEditingController(text: widget.existing?.title ?? '');
  late final _note = TextEditingController(text: widget.existing?.note ?? '');
  late ItineraryKind _kind = widget.existing?.kind ?? ItineraryKind.visit;
  late int? _startMin = widget.existing?.startMin;
  bool _busy = false;

  @override
  void dispose() {
    _title.dispose();
    _note.dispose();
    super.dispose();
  }

  bool get _canSave => _title.text.trim().isNotEmpty && !_busy;

  Future<void> _pickTime() async {
    final m = _startMin;
    final picked = await showTimePicker(
      context: context,
      initialTime: m == null ? const TimeOfDay(hour: 10, minute: 0) : TimeOfDay(hour: m ~/ 60, minute: m % 60),
      helpText: 'Time in Japan',
    );
    if (picked != null && mounted) setState(() => _startMin = picked.hour * 60 + picked.minute);
  }

  Future<void> _save() async {
    if (!_canSave) return;
    setState(() => _busy = true);
    final repo = ref.read(itineraryRepositoryProvider);
    final existing = widget.existing;
    if (existing == null) {
      await repo.add(day: widget.day, title: _title.text, kind: _kind, startMin: _startMin, note: _note.text);
    } else {
      await repo.edit(existing.id, title: _title.text, kind: _kind, startMin: _startMin, note: _note.text);
    }
    if (mounted) Navigator.of(context).pop(ItemSheetResult.saved);
  }

  Future<void> _delete() async {
    setState(() => _busy = true);
    await ref.read(itineraryRepositoryProvider).softDelete(widget.existing!.id);
    if (mounted) Navigator.of(context).pop(ItemSheetResult.deleted);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final editing = widget.existing != null;
    final date = parseYmd(widget.day);
    final dayLabel = date == null ? 'this day' : formatDayLong(date);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(editing ? 'Edit plan' : 'Add to $dayLabel', style: TabiText.display(t, size: 22)),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _title,
              autofocus: !editing,
              textCapitalization: TextCapitalization.sentences,
              textInputAction: TextInputAction.next,
              decoration: const InputDecoration(labelText: 'What', hintText: 'Senso-ji, ramen, train to Kyoto'),
              onChanged: (_) => setState(() {}),
            ),
            const FieldLabel('Kind'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final k in _kinds)
                  TabiChip(
                    label: itineraryKindLabel(k),
                    icon: itineraryKindIcon(k),
                    selected: k == _kind,
                    onTap: () => setState(() => _kind = k),
                  ),
              ],
            ),
            const FieldLabel('Time (optional, Japan time)'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                TabiButton(
                  label: _startMin == null ? 'Set a time' : formatMinutes(_startMin!),
                  icon: LucideIcons.clock,
                  onPressed: _pickTime,
                ),
                if (_startMin != null)
                  TabiButton(
                    label: 'No time',
                    icon: LucideIcons.x,
                    kind: TabiButtonKind.ghost,
                    onPressed: () => setState(() => _startMin = null),
                  ),
              ],
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _note,
              textCapitalization: TextCapitalization.sentences,
              minLines: 1,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Note (optional)'),
            ),
            const SizedBox(height: 18),
            Row(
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
                    label: editing ? 'Save' : 'Add',
                    icon: editing ? LucideIcons.check : LucideIcons.plus,
                    kind: TabiButtonKind.primary,
                    height: TabiDims.bigTarget,
                    expand: true,
                    onPressed: _canSave ? _save : null,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
