import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/util/failure.dart';
import '../../core/util/money.dart';
import 'expenses.dart';
import 'fx.dart';
import 'money_widgets.dart';

/// EXP-01 quick add (and EXP-02/07 edit): amount, category, how it was paid,
/// a note. With the amount prefilled from the converter it saves in two taps.
class ExpenseSheet extends ConsumerStatefulWidget {
  const ExpenseSheet({this.amountJpy, this.note, this.existing, super.key});
  final int? amountJpy;
  final String? note;
  final Expense? existing;

  @override
  ConsumerState<ExpenseSheet> createState() => _ExpenseSheetState();
}

class _ExpenseSheetState extends ConsumerState<ExpenseSheet> {
  late final TextEditingController _amount;
  late final TextEditingController _note;
  late ExpenseCategory _category;
  late PayMethod _method;
  bool _recalculate = false;
  bool _saving = false;
  String? _error;

  Expense? get _existing => widget.existing;

  @override
  void initState() {
    super.initState();
    final e = _existing;
    final amount = e?.amountJpy ?? widget.amountJpy;
    _amount = TextEditingController(text: amount == null || amount <= 0 ? '' : formatYen(amount).substring(1));
    _note = TextEditingController(text: e?.note ?? widget.note ?? '');
    _category = e?.category ?? ExpenseCategory.food;
    _method = e?.method ?? PayMethod.cash;
  }

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final amount = parseYenField(_amount.text);
    if (amount == null || amount <= 0) {
      setState(() => _error = 'Enter the amount in yen.');
      return;
    }
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    unawaited(HapticFeedback.mediumImpact());
    final repo = ref.read(expenseRepoProvider);
    final quote = ref.read(currentFxProvider);
    final homeCurrency = ref.read(settingsProvider).homeCurrency;
    final existing = _existing;
    try {
      if (existing == null) {
        await repo.add(
          amountJpy: amount,
          category: _category,
          method: _method,
          rate: quote.rate,
          homeCurrency: homeCurrency,
          note: _note.text,
        );
      } else {
        await repo.edit(
          existing,
          amountJpy: amount,
          category: _category,
          method: _method,
          note: _note.text,
          recalculateAt: _recalculate ? quote.rate : null,
          homeCurrency: homeCurrency,
        );
      }
      if (!mounted) return;
      showTabiSnack(
        context,
        '${existing == null ? 'Logged' : 'Saved'} ${formatYen(amount)} · ${expenseCategoryLabel(_category)}',
      );
      Navigator.of(context).pop();
    } on Object {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = failureCopy(const UnknownFailure());
      });
    }
  }

  Future<void> _delete() async {
    final existing = _existing;
    if (existing == null || _saving) return;
    setState(() => _saving = true);
    final repo = ref.read(expenseRepoProvider);
    try {
      await repo.softDelete(existing.id);
      if (!mounted) return;
      showTabiSnack(
        context,
        'Deleted ${formatYen(existing.amountJpy)}',
        actionLabel: 'Undo',
        onAction: () => repo.restore(existing.id),
      );
      Navigator.of(context).pop();
    } on Object {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = failureCopy(const UnknownFailure());
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final existing = _existing;
    final quote = ref.watch(currentFxProvider);
    final settings = ref.watch(settingsProvider);
    final amount = parseYenField(_amount.text) ?? 0;

    // An edit keeps the rate the expense was logged at unless asked otherwise.
    final keepOriginal = existing != null && !_recalculate;
    final currency = keepOriginal ? existing.homeCurrency : settings.homeCurrency;
    final meta = CurrencyMeta.of(currency);
    final rate = keepOriginal ? (Decimal.tryParse(existing.fxRate) ?? quote.rate) : quote.rate;
    final homeText = amount <= 0 ? '—' : meta.format(Fx.jpyToHomeMinor(amount, rate, meta.decimals));

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(existing == null ? 'Log expense' : 'Edit expense', style: TabiText.display(t, size: 22)),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _amount,
              autofocus: amount <= 0,
              keyboardType: TextInputType.number,
              inputFormatters: const [YenInputFormatter()],
              textAlign: TextAlign.right,
              style: TabiText.numerals(t, size: 34),
              onChanged: (_) => setState(() => _error = null),
              decoration: InputDecoration(
                labelText: 'Amount in yen',
                floatingLabelBehavior: FloatingLabelBehavior.always,
                prefixIcon: Padding(
                  padding: const EdgeInsets.only(left: 14, right: 6),
                  child: Text('¥', style: TabiText.numerals(t, size: 24, color: t.ink2)),
                ),
                prefixIconConstraints: const BoxConstraints(),
                hintText: '0',
                hintStyle: TabiText.numerals(t, size: 34, color: t.ink2.withValues(alpha: 0.5)),
                errorText: _error,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '$homeText at 1 ${meta.code} = ¥${formatRate(rate)}',
              textAlign: TextAlign.right,
              style: TabiText.secondary(t),
            ),
            const SectionLabel('Category'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final c in ExpenseCategory.values)
                  TabiChip(
                    icon: expenseCategoryIcon(c),
                    label: expenseCategoryLabel(c),
                    selected: c == _category,
                    onTap: () {
                      HapticFeedback.selectionClick();
                      setState(() => _category = c);
                    },
                  ),
              ],
            ),
            const SectionLabel('Paid with'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final m in PayMethod.values)
                  TabiChip(
                    icon: payMethodIcon(m),
                    label: payMethodLabel(m),
                    selected: m == _method,
                    onTap: () {
                      HapticFeedback.selectionClick();
                      setState(() => _method = m);
                    },
                  ),
              ],
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _note,
              textCapitalization: TextCapitalization.sentences,
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'Note (optional)', counterText: ''),
            ),
            if (existing != null) ...[
              const SizedBox(height: 8),
              MergeSemantics(
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        "Recalculate at today's rate",
                        style: TabiText.body(t, size: 15),
                      ),
                    ),
                    Switch(value: _recalculate, onChanged: (v) => setState(() => _recalculate = v)),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            Row(
              children: [
                if (existing != null) ...[
                  TabiButton(
                    label: 'Delete',
                    icon: LucideIcons.trash2,
                    kind: TabiButtonKind.ghost,
                    height: TabiDims.bigTarget,
                    onPressed: _saving ? null : _delete,
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: TabiButton(
                    label: existing == null ? 'Save' : 'Save changes',
                    icon: LucideIcons.check,
                    kind: TabiButtonKind.primary,
                    height: TabiDims.bigTarget,
                    expand: true,
                    onPressed: _saving ? null : _save,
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
