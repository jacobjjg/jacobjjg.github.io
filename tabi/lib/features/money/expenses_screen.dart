import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/providers.dart';
import '../../core/util/failure.dart';
import '../../core/util/money.dart';
import '../../core/util/text_utils.dart';
import 'expenses.dart';
import 'fx.dart';
import 'money_links.dart';
import 'money_widgets.dart';

/// EXP-02..06: what was spent, by day, with the budget, the cash left and a
/// category breakdown.
class ExpensesScreen extends ConsumerStatefulWidget {
  const ExpensesScreen({super.key});

  @override
  ConsumerState<ExpensesScreen> createState() => _ExpensesScreenState();
}

class _ExpensesScreenState extends ConsumerState<ExpensesScreen> {
  /// Rows swiped away but not yet gone from the stream.
  final _hidden = <String>{};

  Future<void> _delete(Expense e) async {
    setState(() => _hidden.add(e.id));
    final repo = ref.read(expenseRepoProvider);
    try {
      await repo.softDelete(e.id);
    } on Object {
      if (!mounted) return;
      setState(() => _hidden.remove(e.id));
      showTabiSnack(context, failureCopy(const UnknownFailure()));
      return;
    }
    if (!mounted) return;
    showTabiSnack(
      context,
      'Deleted ${formatYen(e.amountJpy)} · ${expenseCategoryLabel(e.category)}',
      actionLabel: 'Undo',
      onAction: () async {
        await repo.restore(e.id);
        if (mounted) setState(() => _hidden.remove(e.id));
      },
    );
  }

  Future<void> _export(List<Expense> rows) async {
    final day = japanDayOf(ref.read(clockProvider)());
    try {
      await ref.read(shareCsvProvider)(expensesCsv(rows), 'expenses-$day.csv');
    } on Object {
      if (mounted) showTabiSnack(context, failureCopy(const UnknownFailure()));
    }
  }

  Future<void> _editOpeningCash(int current) async {
    final value = await showDialog<int>(
      context: context,
      builder: (_) => _OpeningCashDialog(current: current),
    );
    if (value == null) return;
    await ref.read(settingsProvider.notifier).update({'openingCashJpy': value});
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final settings = ref.watch(settingsProvider);
    final home = CurrencyMeta.of(settings.homeCurrency);
    final rowsAsync = ref.watch(expensesProvider);
    final rows = [
      for (final e in rowsAsync.value ?? const <Expense>[])
        if (!_hidden.contains(e.id)) e,
    ];
    final now = ref.watch(clockProvider)();
    final days = groupExpensesByDay(rows);
    final today = todaySpendOf(rows, now: now, openingCashJpy: settings.openingCashJpy);
    final totals = categoryTotals(rows);

    return PaperBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              MoneyHeader(
                title: 'Expenses',
                trailing: [
                  TabiIconButton(
                    icon: LucideIcons.share,
                    label: 'Export as CSV',
                    filled: true,
                    onPressed: rows.isEmpty ? null : () => unawaited(_export(rows)),
                  ),
                ],
              ),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 24),
                  children: [
                    _SummaryCard(
                      today: today,
                      home: home,
                      budget: budgetMinor(settings.dailyBudgetHome, home.decimals),
                      onEditCash: () => unawaited(_editOpeningCash(settings.openingCashJpy)),
                    ),
                    if (rowsAsync.isLoading && !rowsAsync.hasValue)
                      const Padding(padding: EdgeInsets.only(top: 16), child: Skeleton(height: 64))
                    else if (rows.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(top: 24),
                        child: EmptyState(
                          icon: LucideIcons.receipt,
                          title: 'Nothing logged yet',
                          message: 'Use the tick key on the converter, or Add expense below, each time you pay.',
                        ),
                      )
                    else ...[
                      const SectionLabel('Where it went'),
                      _Breakdown(totals: totals),
                      for (final d in days) ...[
                        SectionLabel(
                          formatYmd(d.day, weekday: true),
                          trailing: Text(
                            '${formatYen(d.spentJpy)} · ${home.format(d.spentHomeMinor)}',
                            style: TabiText.numerals(t, size: 13),
                          ),
                        ),
                        TabiCard(
                          padding: EdgeInsets.zero,
                          child: Column(
                            children: [
                              for (var i = 0; i < d.items.length; i++) ...[
                                if (i > 0) Divider(height: 1, color: t.line),
                                _ExpenseRow(
                                  expense: d.items[i],
                                  onTap: () => unawaited(showEditExpenseSheet(context, d.items[i])),
                                  onDelete: () => unawaited(_delete(d.items[i])),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
        bottomNavigationBar: SafeArea(
          minimum: const EdgeInsets.fromLTRB(TabiDims.gutter, 8, TabiDims.gutter, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TabiButton(
                label: 'Add expense',
                icon: LucideIcons.plus,
                kind: TabiButtonKind.primary,
                height: TabiDims.bigTarget,
                expand: true,
                onPressed: () => unawaited(showAddExpenseSheet(context)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.today, required this.home, required this.budget, required this.onEditCash});
  final TodaySpend today;
  final CurrencyMeta home;
  final int budget;
  final VoidCallback onEditCash;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final level = budgetLevel(today.spentHomeMinor, budget);
    final levelColor = switch (level) {
      BudgetLevel.over => t.bad,
      BudgetLevel.near => t.warn,
      _ => t.good,
    };
    final budgetLine = switch (level) {
      BudgetLevel.none => '${home.format(today.spentHomeMinor)} today',
      BudgetLevel.over =>
        '${home.format(today.spentHomeMinor)} of ${home.format(budget)} · ${home.format(today.spentHomeMinor - budget)} over',
      _ => '${home.format(today.spentHomeMinor)} of ${home.format(budget)} daily budget',
    };
    return TabiCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
            child: MergeSemantics(
              child: Row(
                children: [
                  if (budget > 0) ...[
                    BudgetRing(fraction: today.spentHomeMinor / budget, color: levelColor),
                    const SizedBox(width: 14),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Spent today', style: TabiText.label(t, size: 13, color: t.ink2)),
                        const SizedBox(height: 4),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.centerLeft,
                          child: Text(formatYen(today.spentJpy), style: TabiText.numerals(t, size: 30)),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          budgetLine,
                          style: TabiText.secondary(t).copyWith(color: level == BudgetLevel.over ? t.bad : t.ink2),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          Divider(height: 1, color: t.line),
          Semantics(
            container: true,
            button: true,
            label: 'Cash on hand ${formatYen(today.cashOnHandJpy)}. Double tap to set the cash you started with.',
            child: ExcludeSemantics(
              child: InkWell(
                onTap: onEditCash,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
                  child: Row(
                    children: [
                      Icon(LucideIcons.banknote, size: 18, color: t.ink2),
                      const SizedBox(width: 8),
                      Expanded(child: Text('Cash on hand', style: TabiText.body(t, size: 15))),
                      Text(
                        formatYen(today.cashOnHandJpy),
                        style: TabiText.numerals(t, size: 17, color: today.cashOnHandJpy < 0 ? t.bad : t.ink),
                      ),
                      const SizedBox(width: 6),
                      Icon(LucideIcons.pencil, size: 15, color: t.ink2),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// EXP-05 as plain bars: every bar has its amount and share written out, so
/// nothing depends on colour or on seeing the chart.
class _Breakdown extends StatelessWidget {
  const _Breakdown({required this.totals});
  final List<({ExpenseCategory category, int jpy})> totals;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final total = totals.fold<int>(0, (s, e) => s + e.jpy);
    final largest = totals.isEmpty ? 0 : totals.first.jpy;
    if (total <= 0) {
      return TabiCard(child: Text('No spending yet, only cash withdrawals.', style: TabiText.secondary(t)));
    }
    return TabiCard(
      child: Column(
        children: [
          for (var i = 0; i < totals.length; i++) ...[
            if (i > 0) const SizedBox(height: 10),
            MergeSemantics(
              child: Column(
                children: [
                  Row(
                    children: [
                      Icon(
                        expenseCategoryIcon(totals[i].category),
                        size: 15,
                        color: expenseCategoryColor(t, totals[i].category),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(expenseCategoryLabel(totals[i].category), style: TabiText.label(t, size: 13)),
                      ),
                      Text(
                        '${formatYen(totals[i].jpy)} · ${(totals[i].jpy * 100 / total).round()}%',
                        style: TabiText.numerals(t, size: 13),
                      ),
                    ],
                  ),
                  const SizedBox(height: 5),
                  ExcludeSemantics(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: SizedBox(
                        height: 8,
                        width: double.infinity,
                        child: ColoredBox(
                          color: t.line,
                          child: FractionallySizedBox(
                            alignment: Alignment.centerLeft,
                            widthFactor: (totals[i].jpy / largest).clamp(0.02, 1).toDouble(),
                            heightFactor: 1,
                            child: ColoredBox(color: expenseCategoryColor(t, totals[i].category)),
                          ),
                        ),
                      ),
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
}

class _ExpenseRow extends StatelessWidget {
  const _ExpenseRow({required this.expense, required this.onTap, required this.onDelete});
  final Expense expense;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final e = expense;
    final meta = CurrencyMeta.of(e.homeCurrency);
    final color = expenseCategoryColor(t, e.category);
    final cashOut = e.category == ExpenseCategory.cashOut;
    final category = expenseCategoryLabel(e.category);
    final title = e.note ?? category;
    final detail = [
      if (e.note != null) category,
      if (!cashOut) payMethodLabel(e.method),
      japanTimeOf(e.spentAt),
    ].join(' · ');
    final danger = t.isDark ? const Color(0xFF2A0B08) : Colors.white;

    return Dismissible(
      key: ValueKey(e.id),
      direction: DismissDirection.endToStart,
      onDismissed: (_) {
        HapticFeedback.mediumImpact();
        onDelete();
      },
      background: ColoredBox(
        color: t.bad,
        child: Align(
          alignment: Alignment.centerRight,
          child: Padding(
            padding: const EdgeInsets.only(right: 18),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(LucideIcons.trash2, size: 18, color: danger),
                const SizedBox(width: 6),
                Text('Delete', style: TabiText.label(t, color: danger)),
              ],
            ),
          ),
        ),
      ),
      child: Material(
        color: t.surface,
        child: Semantics(
          container: true,
          button: true,
          label:
              '$title, ${formatYen(e.amountJpy)}, ${meta.format(e.amountHomeMinor)}, $detail. '
              'Double tap to edit.',
          child: ExcludeSemantics(
            child: InkWell(
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 14, 10),
                child: Row(
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(color: color.withValues(alpha: 0.14), shape: BoxShape.circle),
                      child: Icon(expenseCategoryIcon(e.category), size: 17, color: color),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TabiText.body(t, size: 15).copyWith(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 2),
                          Text(detail, style: TabiText.secondary(t, size: 12)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          '${cashOut ? '+' : ''}${formatYen(e.amountJpy)}',
                          style: TabiText.numerals(t, size: 16, color: cashOut ? t.good : t.ink),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          cashOut ? 'to wallet' : meta.format(e.amountHomeMinor),
                          style: TabiText.secondary(t, size: 12),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _OpeningCashDialog extends StatefulWidget {
  const _OpeningCashDialog({required this.current});
  final int current;

  @override
  State<_OpeningCashDialog> createState() => _OpeningCashDialogState();
}

class _OpeningCashDialogState extends State<_OpeningCashDialog> {
  late final _controller = TextEditingController(text: widget.current > 0 ? formatInt(widget.current) : '');

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return AlertDialog(
      title: const Text('Cash you started with'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Yen in your wallet before the first expense. Cash out adds to it, cash payments take from it.',
            style: TabiText.secondary(t, size: 14),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _controller,
            autofocus: true,
            keyboardType: TextInputType.number,
            inputFormatters: const [YenInputFormatter()],
            style: TabiText.numerals(t, size: 24),
            decoration: const InputDecoration(prefixText: '¥ ', hintText: '0'),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
        TextButton(
          onPressed: () => Navigator.of(context).pop(parseYenField(_controller.text) ?? 0),
          child: const Text('Save'),
        ),
      ],
    );
  }
}
