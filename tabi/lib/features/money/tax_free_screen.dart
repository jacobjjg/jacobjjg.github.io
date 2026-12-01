import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/failure.dart';
import '../../core/util/money.dart';
import '../../core/util/text_utils.dart';
import 'fx.dart';
import 'money_widgets.dart';
import 'tax_free.dart';

/// Tax-free shopping helper. Every rule shown here is read from the
/// destination pack (`taxfree.json`); nothing about the rules lives in code.
class TaxFreeScreen extends ConsumerWidget {
  const TaxFreeScreen({super.key});

  Future<void> _remove(BuildContext context, WidgetRef ref, TaxFreeReceipt receipt) async {
    final repo = ref.read(taxFreeRepoProvider);
    try {
      await repo.remove(receipt.id);
    } on Object {
      if (context.mounted) showTabiSnack(context, failureCopy(const UnknownFailure()));
      return;
    }
    if (!context.mounted) return;
    showTabiSnack(
      context,
      'Removed the ${receipt.shop} receipt',
      actionLabel: 'Undo',
      onAction: () => repo.restore(receipt),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final info = ref.watch(packProvider).taxFree;
    final receipts = ref.watch(taxFreeReceiptsProvider);
    final now = ref.watch(clockProvider)();

    void add() => unawaited(
          showModalBottomSheet<void>(
            context: context,
            isScrollControlled: true,
            useSafeArea: true,
            builder: (_) => const ReceiptSheet(),
          ),
        );

    return PaperBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              const MoneyHeader(title: 'Tax-free'),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 24),
                  children: [
                    TabiCard(
                      color: t.tint,
                      borderColor: t.tint,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(info.headline, style: TabiText.body(t)),
                          const SizedBox(height: 10),
                          TabiBadge(
                            'Rules as of ${formatYmd(info.asOf, year: true)}',
                            icon: LucideIcons.calendar,
                            color: t.ink,
                          ),
                        ],
                      ),
                    ),
                    const SectionLabel('The numbers'),
                    TabiCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _Fact(
                            label: 'Minimum purchase',
                            value: '${formatYen(info.minimumExTaxJpy)} excluding tax',
                          ),
                          const SizedBox(height: 10),
                          _Fact(
                            label: 'Deadline',
                            value: '${info.deadlineDays} days after the purchase date',
                          ),
                          const SizedBox(height: 12),
                          StatusBanner(
                            tone: BannerTone.warn,
                            icon: LucideIcons.triangleAlert,
                            message: info.receiptRule,
                          ),
                          const SizedBox(height: 10),
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Icon(LucideIcons.store, size: 16, color: t.ink2),
                              ),
                              const SizedBox(width: 8),
                              Expanded(child: Text(info.shopMarker, style: TabiText.body(t, size: 14))),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SectionLabel('Step by step'),
                    TabiCard(
                      child: Column(
                        children: [
                          for (var i = 0; i < info.steps.length; i++) ...[
                            if (i > 0) const SizedBox(height: 12),
                            _Step(number: i + 1, text: info.steps[i]),
                          ],
                        ],
                      ),
                    ),
                    const SectionLabel('Your receipts'),
                    if (receipts.isLoading && !receipts.hasValue)
                      const Skeleton(height: 64)
                    else if ((receipts.value ?? const []).isEmpty)
                      TabiCard(
                        child: Text(
                          'Add each tax-free receipt to see whether it reaches the minimum and the last day '
                          'for the Customs step.',
                          style: TabiText.secondary(t, size: 14),
                        ),
                      )
                    else
                      for (final r in receipts.value!) ...[
                        _ReceiptCard(
                          receipt: r,
                          status: receiptStatus(
                            amountExTaxJpy: r.amountExTaxJpy,
                            purchaseDate: r.purchaseDate,
                            info: info,
                            now: now,
                          ),
                          onRemove: () => unawaited(_remove(context, ref, r)),
                        ),
                        const SizedBox(height: 8),
                      ],
                    const SectionLabel('Official sources'),
                    Text(
                      'Check these pages, or ask the shop, if anything is unclear.',
                      style: TabiText.secondary(t),
                    ),
                    const SizedBox(height: 6),
                    for (final s in info.sources)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: Text(s, style: TabiText.secondary(t, size: 12).copyWith(color: t.ink)),
                      ),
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
                label: 'Add receipt',
                icon: LucideIcons.plus,
                kind: TabiButtonKind.primary,
                height: TabiDims.bigTarget,
                expand: true,
                onPressed: add,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TabiText.label(t, size: 12, color: t.ink2)),
          const SizedBox(height: 2),
          Text(value, style: TabiText.title(t, size: 16)),
        ],
      ),
    );
  }
}

class _Step extends StatelessWidget {
  const _Step({required this.number, required this.text});
  final int number;
  final String text;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return MergeSemantics(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 24,
            height: 24,
            decoration: BoxDecoration(color: t.ink, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: Text(
              '$number',
              textScaler: TextScaler.noScaling,
              style: TabiText.numerals(t, size: 13, color: t.bg),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TabiText.body(t, size: 15))),
        ],
      ),
    );
  }
}

/// Badges and wording for one receipt's standing.
List<Widget> receiptBadges(TabiTokens t, ReceiptStatus s) {
  final String days;
  final Color daysColor;
  if (s.expired) {
    days = 'Deadline passed';
    daysColor = t.bad;
  } else if (s.daysLeft == 0) {
    days = 'Last day today';
    daysColor = t.bad;
  } else {
    days = '${s.daysLeft} ${s.daysLeft == 1 ? 'day' : 'days'} left';
    daysColor = s.daysLeft <= 14 ? t.warn : t.ink2;
  }
  return [
    if (s.eligible)
      TabiBadge('Reaches the minimum', color: t.good, icon: LucideIcons.circleCheck)
    else
      TabiBadge('Needs ${formatYen(s.shortfallJpy)} more', color: t.warn, icon: LucideIcons.circleAlert),
    TabiBadge(days, color: daysColor, icon: LucideIcons.clock),
  ];
}

class _ReceiptCard extends StatelessWidget {
  const _ReceiptCard({required this.receipt, required this.status, required this.onRemove});
  final TaxFreeReceipt receipt;
  final ReceiptStatus status;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return TabiCard(
      padding: const EdgeInsets.fromLTRB(14, 8, 6, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  receipt.shop,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TabiText.title(t, size: 16),
                ),
              ),
              TabiIconButton(
                icon: LucideIcons.trash2,
                label: 'Remove the ${receipt.shop} receipt',
                onPressed: onRemove,
                size: 44,
                color: t.ink2,
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${formatYen(receipt.amountExTaxJpy)} excluding tax · bought '
                  '${formatYmd(receipt.purchaseDate, year: true)}',
                  style: TabiText.body(t, size: 14),
                ),
                const SizedBox(height: 2),
                Text(
                  'Customs step by ${formatYmd(status.deadline, year: true)}',
                  style: TabiText.body(t, size: 14).copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Wrap(spacing: 6, runSpacing: 6, children: receiptBadges(t, status)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Add a receipt: shop, purchase date, amount excluding tax.
class ReceiptSheet extends ConsumerStatefulWidget {
  const ReceiptSheet({super.key});

  @override
  ConsumerState<ReceiptSheet> createState() => _ReceiptSheetState();
}

class _ReceiptSheetState extends ConsumerState<ReceiptSheet> {
  final _shop = TextEditingController();
  final _amount = TextEditingController();
  late DateTime _date; // Japan-local calendar day, as a UTC midnight
  String? _error;
  bool _saving = false;

  DateTime get _today {
    final j = japanNow(ref.read(clockProvider)());
    return DateTime.utc(j.year, j.month, j.day);
  }

  @override
  void initState() {
    super.initState();
    _date = _today;
  }

  @override
  void dispose() {
    _shop.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final today = _today;
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(_date.year, _date.month, _date.day),
      firstDate: DateTime(today.year - 1, today.month, today.day),
      lastDate: DateTime(today.year, today.month, today.day),
      helpText: 'Purchase date',
    );
    if (picked == null || !mounted) return;
    setState(() => _date = DateTime.utc(picked.year, picked.month, picked.day));
  }

  Future<void> _save() async {
    final amount = parseYenField(_amount.text);
    if (_shop.text.trim().isEmpty) {
      setState(() => _error = 'Enter the shop name.');
      return;
    }
    if (amount == null || amount <= 0) {
      setState(() => _error = 'Enter the amount excluding tax.');
      return;
    }
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    unawaited(HapticFeedback.mediumImpact());
    try {
      await ref.read(taxFreeRepoProvider).add(shop: _shop.text, amountExTaxJpy: amount, purchaseDate: ymd(_date));
      if (mounted) Navigator.of(context).pop();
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
    final info = ref.watch(packProvider).taxFree;
    final amount = parseYenField(_amount.text);
    final status = amount == null || amount <= 0
        ? null
        : receiptStatus(
            amountExTaxJpy: amount,
            purchaseDate: ymd(_date),
            info: info,
            now: ref.watch(clockProvider)(),
          );

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(header: true, child: Text('Add receipt', style: TabiText.display(t, size: 22))),
            const SizedBox(height: 12),
            TextField(
              controller: _shop,
              autofocus: true,
              textCapitalization: TextCapitalization.words,
              maxLength: 80,
              onChanged: (_) => setState(() => _error = null),
              decoration: const InputDecoration(labelText: 'Shop', counterText: ''),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _amount,
              keyboardType: TextInputType.number,
              inputFormatters: const [YenInputFormatter()],
              style: TabiText.numerals(t, size: 24),
              onChanged: (_) => setState(() => _error = null),
              decoration: const InputDecoration(
                labelText: 'Amount excluding tax',
                prefixText: '¥ ',
              ),
            ),
            const SizedBox(height: 10),
            TabiButton(
              label: 'Bought ${formatYmd(ymd(_date), year: true, weekday: true)}',
              icon: LucideIcons.calendar,
              expand: true,
              onPressed: _pickDate,
            ),
            const SizedBox(height: 12),
            if (status != null) ...[
              Wrap(spacing: 6, runSpacing: 6, children: receiptBadges(t, status)),
              const SizedBox(height: 6),
              Text(
                'Customs step by ${formatYmd(status.deadline, year: true)}.',
                style: TabiText.secondary(t, size: 14),
              ),
            ] else
              Text(
                'The minimum is ${formatYen(info.minimumExTaxJpy)} excluding tax.',
                style: TabiText.secondary(t, size: 14),
              ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: TabiText.label(t, size: 13, color: t.bad)),
            ],
            const SizedBox(height: 16),
            TabiButton(
              label: 'Save receipt',
              icon: LucideIcons.check,
              kind: TabiButtonKind.primary,
              height: TabiDims.bigTarget,
              expand: true,
              onPressed: _saving ? null : _save,
            ),
          ],
        ),
      ),
    );
  }
}
