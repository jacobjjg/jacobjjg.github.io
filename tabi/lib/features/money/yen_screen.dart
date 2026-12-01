import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/money.dart';
import '../safety/sos_sheet.dart';
import 'fx.dart';
import 'money_links.dart';
import 'yen_calculator.dart';

/// The converter: type a price in yen, read it in the home currency.
/// Everything is reachable with one thumb; the keypad is anchored at the bottom.
class YenScreen extends ConsumerStatefulWidget {
  const YenScreen({this.initialAmount, super.key});

  /// Yen to start with (deep link, or a price tapped in Price Lens).
  final int? initialAmount;

  @override
  ConsumerState<YenScreen> createState() => _YenScreenState();
}

class _YenScreenState extends ConsumerState<YenScreen> with WidgetsBindingObserver {
  /// YEN-08 rule-of-thumb amounts.
  static const _ladder = [100, 500, 1000, 5000, 10000];

  late final YenCalculator _calc = YenCalculator(initialJpy: widget.initialAmount);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didUpdateWidget(YenScreen old) {
    super.didUpdateWidget(old);
    final amount = widget.initialAmount;
    if (amount != null && amount != old.initialAmount) _calc.setJpy(amount);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // YEN-06: look for a newer rate whenever the app comes back.
    if (state == AppLifecycleState.resumed) unawaited(ref.read(fxQuoteProvider.notifier).refresh());
  }

  Decimal? _taxRateFor(TaxMode mode, TaxFreeInfo info) {
    final id = switch (mode) {
      TaxMode.included => null,
      TaxMode.standard => 'standard',
      TaxMode.reduced => 'reduced_food',
    };
    if (id == null) return null;
    for (final r in info.rates) {
      if (r.id == id) return Decimal.tryParse(r.rate);
    }
    return null;
  }

  TaxRate? _taxRow(TaxMode mode, TaxFreeInfo info) {
    final id = switch (mode) {
      TaxMode.included => null,
      TaxMode.standard => 'standard',
      TaxMode.reduced => 'reduced_food',
    };
    for (final r in info.rates) {
      if (r.id == id) return r;
    }
    return null;
  }

  void _key(bool Function() action) {
    HapticFeedback.selectionClick();
    final changed = action();
    if (changed) setState(() {});
  }

  void _swap(FxQuote quote, TaxFreeInfo info) {
    HapticFeedback.lightImpact();
    setState(() => _calc.swap(rate: quote.rate, taxRate: _taxRateFor(_calc.taxMode, info)));
  }

  void _logExpense(YenResult result) {
    HapticFeedback.mediumImpact();
    unawaited(showAddExpenseSheet(context, amountJpy: result.jpy > 0 ? result.jpy : null));
  }

  void _showTaxNote(TaxFreeInfo info) {
    final t = context.tokens;
    unawaited(
      showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        builder: (context) => SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('Consumption tax', style: TabiText.title(t, size: 18)),
                const SizedBox(height: 10),
                for (final r in info.rates) ...[
                  Text(
                    '${taxPercentLabel(Decimal.tryParse(r.rate) ?? Decimal.zero)}% · ${r.applies}',
                    style: TabiText.body(t, size: 15),
                  ),
                  if (r.pendingNote != null) ...[
                    const SizedBox(height: 6),
                    StatusBanner(tone: BannerTone.warn, message: r.pendingNote!),
                  ],
                  const SizedBox(height: 10),
                ],
                Text('Rates as of ${formatYmd(info.asOf, year: true)}.', style: TabiText.secondary(t)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final info = pack.taxFree;
    final settings = ref.watch(settingsProvider);
    final home = CurrencyMeta.of(settings.homeCurrency);
    final loading = ref.watch(fxQuoteProvider).isLoading && !ref.watch(fxQuoteProvider).hasValue;
    final quote = ref.watch(currentFxProvider);
    final online = ref.watch(isOnlineProvider);
    final now = ref.watch(clockProvider)();

    _calc.homeDecimals = home.decimals;
    final taxRate = _taxRateFor(_calc.taxMode, info);
    final fee = settings.cardFeePercent > 0 ? Decimal.tryParse(settings.cardFeePercent.toString()) : null;
    final result = _calc.result(rate: quote.rate, taxRate: taxRate, feePercent: fee);

    final standard = _taxRateFor(TaxMode.standard, info);
    final reduced = _taxRateFor(TaxMode.reduced, info);
    final taxModes = [TaxMode.included, if (standard != null) TaxMode.standard, if (reduced != null) TaxMode.reduced];
    final anyPending = info.rates.any((r) => r.pendingNote != null);
    final selectedTax = _taxRow(_calc.taxMode, info);

    return PaperBackground(
      child: Material(
        type: MaterialType.transparency,
        child: SafeArea(
          child: Column(
            children: [
              ScreenHeader(
                section: TabiSection.yen,
                title: pack.currencyTabLabel,
                trailing: [SosPill(onTap: () => showSosSheet(context))],
              ),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, box) {
                    final keyHeight = box.maxHeight >= 620 ? 64.0 : TabiDims.bigTarget;
                    return Column(
                      children: [
                        Expanded(
                          child: SingleChildScrollView(
                            padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 0, TabiDims.gutter, 8),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                _AmountCard(
                                  calc: _calc,
                                  result: result,
                                  home: home,
                                  pack: pack,
                                  taxRate: taxRate,
                                  feePercent: settings.cardFeePercent,
                                  onSwap: () => _swap(quote, info),
                                ),
                                const SizedBox(height: 6),
                                _RateLine(
                                  quote: quote,
                                  home: home,
                                  loading: loading,
                                  online: online,
                                  now: now,
                                  onRefresh: () {
                                    HapticFeedback.selectionClick();
                                    unawaited(ref.read(fxQuoteProvider.notifier).refresh(force: true));
                                  },
                                ),
                                const SizedBox(height: 6),
                                _TaxRow(
                                  enabled: _calc.jpyActive,
                                  modes: taxModes,
                                  selected: _calc.taxMode,
                                  labelOf: (m) => switch (m) {
                                    TaxMode.included => 'Included',
                                    TaxMode.standard => '+${taxPercentLabel(standard!)}%',
                                    TaxMode.reduced => '+${taxPercentLabel(reduced!)}%',
                                  },
                                  onChanged: (m) => setState(() => _calc.taxMode = m),
                                  onInfo: anyPending || selectedTax != null ? () => _showTaxNote(info) : null,
                                ),
                                if (selectedTax != null)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4, left: 2),
                                    child: Text(
                                      selectedTax.pendingNote == null
                                          ? 'For ${selectedTax.applies}.'
                                          : 'For ${selectedTax.applies}. This rate may change: see the info button.',
                                      style: TabiText.secondary(t, size: 12),
                                    ),
                                  ),
                                const SizedBox(height: 8),
                                _Presets(
                                  presets: pack.presets,
                                  onSet: (v) => _key(() {
                                    _calc.setJpy(v);
                                    return true;
                                  }),
                                  onAdd: (v) {
                                    HapticFeedback.mediumImpact();
                                    if (_calc.addJpy(v)) setState(() {});
                                  },
                                ),
                                const SizedBox(height: 8),
                                _Ladder(amounts: _ladder, quote: quote, home: home),
                              ],
                            ),
                          ),
                        ),
                        _Keypad(
                          keyHeight: keyHeight,
                          canDecimal: _calc.canDecimal,
                          canMultiply: _calc.canMultiply,
                          onDigit: (d) => _key(() => _calc.digit(d)),
                          onDecimal: () => _key(_calc.decimalPoint),
                          onMultiply: (f) => _key(() => _calc.multiply(f)),
                          onBackspace: () => _key(_calc.backspace),
                          onClear: () {
                            HapticFeedback.mediumImpact();
                            setState(_calc.clear);
                          },
                          onDone: () => _logExpense(result),
                        ),
                        Padding(
                          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
                          child: Row(
                            children: [
                              Expanded(
                                child: _ActionButton(
                                  icon: LucideIcons.camera,
                                  label: 'Price Lens',
                                  onTap: () => context.go('/lens?mode=prices'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _ActionButton(
                                  icon: LucideIcons.receiptText,
                                  label: 'Tax-free',
                                  onTap: () => context.push('/tax-free'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _ActionButton(
                                  icon: LucideIcons.wallet,
                                  label: 'Expenses',
                                  onTap: () => context.push('/expenses'),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AmountCard extends StatelessWidget {
  const _AmountCard({
    required this.calc,
    required this.result,
    required this.home,
    required this.pack,
    required this.taxRate,
    required this.feePercent,
    required this.onSwap,
  });

  final YenCalculator calc;
  final YenResult result;
  final CurrencyMeta home;
  final DestinationPack pack;
  final Decimal? taxRate;
  final double feePercent;
  final VoidCallback onSwap;

  static String _trimPercent(double p) => p == p.roundToDouble() ? p.toStringAsFixed(0) : '$p';

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final jpyActive = calc.jpyActive;
    final yenMeta = CurrencyMeta(pack.currencyCode, '¥', 0);
    final active = jpyActive ? yenMeta : home;
    final derived = jpyActive ? home : yenMeta;

    final notes = <String>[
      if (calc.expression.isNotEmpty) calc.expression,
      if (result.jpyExTax != null && taxRate != null && !result.isEmpty)
        '${formatYen(result.jpyExTax!)} → ${formatYen(result.jpy)} with ${taxPercentLabel(taxRate!)}% tax',
    ];
    final feeLine = result.homeMinorWithFee == null
        ? null
        : '${home.format(result.homeMinorWithFee!)} with ${_trimPercent(feePercent)}% card fee';
    final derivedValue = derivedText(result, jpyActive: jpyActive, home: home);

    return TabiCard(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            container: true,
            label: 'Amount in ${active.code}',
            value: '${active.symbol}${calc.activeText}',
            liveRegion: true,
            child: ExcludeSemantics(
              child: _AmountRow(meta: active, text: calc.activeText, size: 56, color: calc.isEmpty ? t.ink2 : t.ink),
            ),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 18),
            child: notes.isEmpty
                ? const SizedBox.shrink()
                : Text(
                    notes.join('  ·  '),
                    textAlign: TextAlign.right,
                    style: TabiText.secondary(t).copyWith(color: t.ink),
                  ),
          ),
          Row(
            children: [
              Expanded(child: Divider(color: t.line)),
              const SizedBox(width: 8),
              Semantics(
                container: true,
                child: TabiIconButton(
                  icon: LucideIcons.arrowUpDown,
                  label: 'Swap currencies',
                  onPressed: onSwap,
                  size: 38,
                  filled: true,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(child: Divider(color: t.line)),
            ],
          ),
          Semantics(
            container: true,
            button: true,
            label: 'Converted amount in ${derived.code}. Double tap to type in ${derived.code}.',
            value: result.isEmpty ? 'nothing yet' : '${derived.symbol}$derivedValue',
            child: ExcludeSemantics(
              child: InkWell(
                onTap: onSwap,
                borderRadius: BorderRadius.circular(8),
                child: _AmountRow(meta: derived, text: derivedValue, size: 40, color: t.ink2),
              ),
            ),
          ),
          if (feeLine != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                feeLine,
                textAlign: TextAlign.right,
                style: TabiText.secondary(t).copyWith(color: t.ink),
              ),
            ),
        ],
      ),
    );
  }
}

class _AmountRow extends StatelessWidget {
  const _AmountRow({required this.meta, required this.text, required this.size, required this.color});
  final CurrencyMeta meta;
  final String text;
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(meta.symbol.trim(), style: TabiText.numerals(t, size: 20, color: color)),
            const SizedBox(height: 2),
            Text(meta.code, style: TabiText.label(t, size: 12, color: t.ink2)),
          ],
        ),
        const SizedBox(width: 12),
        Expanded(
          // Tabular numerals; long amounts shrink instead of wrapping.
          child: FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerRight,
            child: Text(
              text,
              maxLines: 1,
              style: TabiText.numerals(t, size: size, color: color),
            ),
          ),
        ),
      ],
    );
  }
}

class _RateLine extends StatelessWidget {
  const _RateLine({
    required this.quote,
    required this.home,
    required this.loading,
    required this.online,
    required this.now,
    required this.onRefresh,
  });

  final FxQuote quote;
  final CurrencyMeta home;
  final bool loading;
  final bool online;
  final DateTime now;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    if (loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 8, horizontal: 2),
        child: Align(alignment: Alignment.centerLeft, child: Skeleton(height: 14, width: 220)),
      );
    }
    final freshness = fxFreshness(quote, now, online: online);
    final age = fxAgeLabel(quote.age(now));
    final (String badge, Color color, IconData icon) = switch (freshness) {
      FxFreshness.live => ('live', t.good, LucideIcons.circleCheck),
      FxFreshness.offline => ('offline · $age', t.warn, LucideIcons.wifiOff),
      FxFreshness.old => ('old rate · $age', t.bad, LucideIcons.refreshCw),
      FxFreshness.approximate => ('approximate', t.warn, LucideIcons.triangleAlert),
      FxFreshness.manual => ('your rate', t.ink2, LucideIcons.pencil),
      FxFreshness.demo => ('sample', t.ink2, LucideIcons.info),
    };
    final dated = freshness == FxFreshness.live || freshness == FxFreshness.offline || freshness == FxFreshness.old;
    final line = [
      '1 ${home.code} = ¥${formatRate(quote.rate)}',
      if (dated) FxSource.label(quote.source),
      if (dated) formatYmd(quote.asOf),
      if (freshness == FxFreshness.approximate) 'built-in rate',
    ].join(' · ');
    final hint = switch (freshness) {
      FxFreshness.old => 'This rate is over a week old. Tap to refresh.',
      FxFreshness.approximate => 'Rough built-in rate, not your card or ATM rate.',
      FxFreshness.manual => 'Your own rate from Settings.',
      _ => 'Indicative, not your card or ATM rate.',
    };
    return Semantics(
      button: true,
      label: '$line. $badge. $hint Double tap to refresh.',
      child: ExcludeSemantics(
        child: InkWell(
          onTap: onRefresh,
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(child: Text(line, style: TabiText.label(t, size: 13))),
                    const SizedBox(width: 8),
                    TabiBadge(badge, color: color, icon: icon),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  hint,
                  style: TabiText.secondary(t, size: 12).copyWith(color: freshness == FxFreshness.old ? t.bad : t.ink2),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TaxRow extends StatelessWidget {
  const _TaxRow({
    required this.enabled,
    required this.modes,
    required this.selected,
    required this.labelOf,
    required this.onChanged,
    required this.onInfo,
  });

  final bool enabled;
  final List<TaxMode> modes;
  final TaxMode selected;
  final String Function(TaxMode) labelOf;
  final ValueChanged<TaxMode> onChanged;
  final VoidCallback? onInfo;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Row(
      children: [
        Text('Tax', style: TabiText.label(t, size: 13, color: t.ink2)),
        const SizedBox(width: 10),
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: IgnorePointer(
              ignoring: !enabled,
              child: Opacity(
                opacity: enabled ? 1 : 0.45,
                child: Segmented<TaxMode>(
                  values: modes,
                  selected: selected,
                  labelOf: labelOf,
                  onChanged: onChanged,
                  semanticLabel: 'Consumption tax',
                ),
              ),
            ),
          ),
        ),
        if (onInfo != null)
          TabiIconButton(icon: LucideIcons.info, label: 'About these tax rates', onPressed: onInfo, size: 44),
      ],
    );
  }
}

class _Presets extends StatelessWidget {
  const _Presets({required this.presets, required this.onSet, required this.onAdd});
  final List<int> presets;
  final ValueChanged<int> onSet;
  final ValueChanged<int> onAdd;

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final p in presets) ...[
            Semantics(
              hint: 'Long press to add',
              child: GestureDetector(
                onLongPress: () => onAdd(p),
                child: TabiChip(label: formatYen(p), onTap: () => onSet(p)),
              ),
            ),
            const SizedBox(width: 8),
          ],
        ],
      ),
    );
  }
}

/// YEN-08: what round yen prices are worth at the current rate.
class _Ladder extends StatelessWidget {
  const _Ladder({required this.amounts, required this.quote, required this.home});
  final List<int> amounts;
  final FxQuote quote;
  final CurrencyMeta home;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      container: true,
      label: 'Rule of thumb',
      child: TabiCard(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: IntrinsicHeight(
            child: Row(
              children: [
                for (var i = 0; i < amounts.length; i++) ...[
                  if (i > 0) VerticalDivider(width: 1, color: t.line),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: MergeSemantics(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(formatYen(amounts[i]), style: TabiText.secondary(t, size: 12)),
                          const SizedBox(height: 2),
                          Text(
                            home.format(Fx.jpyToHomeMinor(amounts[i], quote.rate, home.decimals)),
                            style: TabiText.numerals(t, size: 15),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Keypad extends StatelessWidget {
  const _Keypad({
    required this.keyHeight,
    required this.canDecimal,
    required this.canMultiply,
    required this.onDigit,
    required this.onDecimal,
    required this.onMultiply,
    required this.onBackspace,
    required this.onClear,
    required this.onDone,
  });

  final double keyHeight;
  final bool canDecimal;
  final bool canMultiply;
  final ValueChanged<String> onDigit;
  final VoidCallback onDecimal;
  final ValueChanged<int> onMultiply;
  final VoidCallback onBackspace;
  final VoidCallback onClear;
  final VoidCallback onDone;

  static const _gap = 6.0;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    Widget digit(String d) => _Key(height: keyHeight, label: d, semantics: d, onTap: () => onDigit(d));
    final rows = <List<Widget>>[
      [
        digit('7'),
        digit('8'),
        digit('9'),
        _Key(
          height: keyHeight,
          icon: LucideIcons.delete,
          semantics: 'Backspace. Long press to clear.',
          onTap: onBackspace,
          onLongPress: onClear,
        ),
      ],
      [
        digit('4'),
        digit('5'),
        digit('6'),
        _Key(
          height: keyHeight,
          label: '千',
          caption: '×1,000',
          semantics: 'Thousand',
          color: t.tint,
          onTap: canMultiply ? () => onMultiply(YenCalculator.sen) : null,
        ),
      ],
      [
        digit('1'),
        digit('2'),
        digit('3'),
        _Key(
          height: keyHeight,
          label: '万',
          caption: '×10,000',
          semantics: 'Ten thousand',
          color: t.tint,
          onTap: canMultiply ? () => onMultiply(YenCalculator.man) : null,
        ),
      ],
      [
        digit('00'),
        digit('0'),
        _Key(height: keyHeight, label: '.', semantics: 'Decimal point', onTap: canDecimal ? onDecimal : null),
        _Key(
          height: keyHeight,
          icon: LucideIcons.check,
          semantics: 'Log expense',
          color: t.primary,
          foreground: t.onPrimary,
          onTap: onDone,
        ),
      ],
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: Column(
        children: [
          for (var r = 0; r < rows.length; r++) ...[
            if (r > 0) const SizedBox(height: _gap),
            Row(
              children: [
                for (var c = 0; c < rows[r].length; c++) ...[
                  if (c > 0) const SizedBox(width: _gap),
                  Expanded(child: rows[r][c]),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Key extends StatelessWidget {
  const _Key({
    required this.height,
    required this.semantics,
    required this.onTap,
    this.label,
    this.caption,
    this.icon,
    this.color,
    this.foreground,
    this.onLongPress,
  });

  final double height;
  final String semantics;
  final VoidCallback? onTap;
  final String? label;
  final String? caption;
  final IconData? icon;
  final Color? color;
  final Color? foreground;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final fg = foreground ?? t.ink;
    final enabled = onTap != null;
    return Semantics(
      button: true,
      enabled: enabled,
      label: semantics,
      child: ExcludeSemantics(
        child: Opacity(
          opacity: enabled ? 1 : 0.35,
          child: Material(
            color: color ?? t.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(TabiDims.keyRadius),
              side: BorderSide(color: color == null ? t.line : Colors.transparent),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: onTap,
              onLongPress: enabled ? onLongPress : null,
              child: SizedBox(
                height: height,
                child: Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                      child: icon != null
                          ? Icon(icon, size: 26, color: fg)
                          : Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  label!,
                                  style: caption == null
                                      ? TabiText.numerals(t, size: 26, color: fg)
                                      : TabiText.title(t, size: 22).copyWith(color: fg, height: 1.1),
                                ),
                                if (caption != null)
                                  Text(caption!, style: TabiText.secondary(t, size: 10).copyWith(height: 1.1)),
                              ],
                            ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Bottom-row shortcut. The label shrinks before it is ever cut off.
class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      label: label,
      child: ExcludeSemantics(
        child: Material(
          color: t.surface,
          shape: StadiumBorder(side: BorderSide(color: t.line)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () {
              HapticFeedback.selectionClick();
              onTap();
            },
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: TabiDims.minTarget),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                child: Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(icon, size: 17, color: t.ink),
                        const SizedBox(width: 6),
                        Text(label, maxLines: 1, style: TabiText.label(t, size: 13)),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
