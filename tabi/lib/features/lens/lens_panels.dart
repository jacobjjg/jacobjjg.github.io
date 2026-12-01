import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/audio/tts.dart';
import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/money.dart';
import '../../core/util/text_utils.dart';
import '../money/money_links.dart';
import 'lens_controller.dart';
import 'lens_models.dart';
import 'price_parser.dart';
import 'vision_translator.dart';

/// Yen to the traveller's own currency, as text ("$6.45").
final homePriceProvider = Provider<String Function(int yen)>((ref) {
  final fx = ref.watch(currentFxProvider);
  final meta = CurrencyMeta.of(ref.watch(settingsProvider.select((s) => s.homeCurrency)));
  return (yen) => meta.format(Fx.jpyToHomeMinor(yen, fx.rate, meta.decimals));
});

String _taxText(TaxNote tax) => switch (tax) {
  TaxNote.included => 'tax included',
  TaxNote.excluded => 'before tax',
  TaxNote.unknown => 'tax not stated',
};

String _sceneLabel(String type) => switch (type) {
  'menu' => 'Menu',
  'sign' => 'Sign',
  'label' => 'Label',
  'medicine' => 'Medicine',
  'ticket' => 'Ticket',
  'receipt' => 'Receipt',
  'map' => 'Map',
  _ => 'Text',
};

/// A panel that rises from the bottom of the viewfinder. [children] scroll;
/// [footer] (the actions) stays pinned so it is never below the fold.
Widget _sheetShell(BuildContext context, {required List<Widget> children, Widget? footer, double maxFraction = 0.46}) {
  final t = context.tokens;
  return Material(
    color: t.surface,
    borderRadius: const BorderRadius.vertical(top: Radius.circular(TabiDims.sheetRadius)),
    clipBehavior: Clip.antiAlias,
    child: ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * maxFraction),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Flexible(
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 14, TabiDims.gutter, 12),
              children: children,
            ),
          ),
          if (footer != null)
            DecoratedBox(
              decoration: BoxDecoration(
                border: Border(top: BorderSide(color: t.line)),
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 10, TabiDims.gutter, 12),
                child: footer,
              ),
            ),
        ],
      ),
    ),
  );
}

/// The card for one tapped piece of text.
class SelectedBoxCard extends ConsumerWidget {
  const SelectedBoxCard({required this.box, super.key});
  final LensBox box;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final price = box.price;
    return _sheetShell(
      context,
      maxFraction: 0.36,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(box.text, style: TabiText.title(t, size: 22)),
                  if (box.romaji != null && box.romaji!.isNotEmpty) Text(box.romaji!, style: TabiText.secondary(t)),
                  const SizedBox(height: 4),
                  Text(
                    box.english ?? 'Not translated yet. Take a photo and tap Enhance.',
                    style: box.english == null ? TabiText.secondary(t, size: 14) : TabiText.body(t, size: 18),
                  ),
                  if (price != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        '${formatYen(price.yen)} is about ${ref.watch(homePriceProvider)(price.yen)} (${_taxText(price.tax)})',
                        style: TabiText.secondary(t),
                      ),
                    ),
                ],
              ),
            ),
            TabiIconButton(
              icon: LucideIcons.x,
              label: 'Close',
              onPressed: () => ref.read(lensProvider.notifier).select(null),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            TabiButton(
              label: 'Hear it',
              icon: LucideIcons.volume2,
              onPressed: () => ref.read(ttsProvider).speak(box.text, locale: 'ja-JP'),
            ),
            TabiButton(
              label: 'Copy',
              icon: LucideIcons.copy,
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: '${box.text}\n${box.english ?? ''}'.trim()));
                if (context.mounted) showTabiSnack(context, 'Copied');
              },
            ),
            if (price != null)
              TabiButton(
                label: 'Add to basket',
                icon: LucideIcons.shoppingBasket,
                onPressed: () {
                  HapticFeedback.selectionClick();
                  ref.read(lensProvider.notifier).addToBasket(box);
                },
              ),
          ],
        ),
      ],
    );
  }
}

/// Running total in Prices mode.
class BasketBar extends ConsumerWidget {
  const BasketBar({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = ref.watch(lensProvider);
    final home = ref.watch(homePriceProvider);
    final c = ref.read(lensProvider.notifier);
    if (s.basket.isEmpty) {
      return _sheetShell(
        context,
        children: [
          Text('Point at price tags', style: TabiText.title(t)),
          const SizedBox(height: 2),
          Text(
            'Each price shows in your currency. Tap one to add it to a running total.',
            style: TabiText.secondary(t),
          ),
        ],
      );
    }
    return _sheetShell(
      context,
      maxFraction: 0.4,
      children: [
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Basket · ${s.basket.length} ${s.basket.length == 1 ? 'item' : 'items'}',
                    style: TabiText.secondary(t),
                  ),
                  Text('${formatYen(s.basketYen)}  ≈ ${home(s.basketYen)}', style: TabiText.numerals(t, size: 24)),
                ],
              ),
            ),
            TabiButton(label: 'Clear', kind: TabiButtonKind.ghost, onPressed: c.clearBasket),
          ],
        ),
        SizedBox(
          height: 40,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: s.basket.length,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (_, i) =>
                TabiChip(label: formatYen(s.basket[i].yen), icon: LucideIcons.x, onTap: () => c.removeFromBasket(i)),
          ),
        ),
        const SizedBox(height: 8),
        if (s.basket.any((i) => i.tax == TaxNote.excluded))
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text('Some prices are before tax: expect about 10% more at the till.', style: TabiText.secondary(t)),
          ),
        TabiButton(
          label: 'Log as expense',
          icon: LucideIcons.receiptText,
          kind: TabiButtonKind.primary,
          expand: true,
          onPressed: () => showAddExpenseSheet(context, amountJpy: s.basketYen, note: 'Price Lens basket'),
        ),
      ],
    );
  }
}

/// What a frozen photo says: on-device lines first, the enhanced reading once
/// it arrives, and a dish list with an order card in Menu mode.
class ResultPanel extends ConsumerWidget {
  const ResultPanel({required this.onEnhance, required this.onAddPage, super.key});
  final VoidCallback onEnhance;
  final VoidCallback onAddPage;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final s = ref.watch(lensProvider);
    final c = ref.read(lensProvider.notifier);
    final home = ref.watch(homePriceProvider);
    final scene = s.scene;
    final menu = s.mode == LensMode.menu;
    final dishes = scene?.dishes ?? const <SceneItem>[];
    final lines = scene != null
        ? [
            for (final i in scene.items)
              if (!menu || !i.isMenuItem) i,
          ]
        : [
            for (final b in s.boxes)
              SceneItem(
                kind: 'other',
                original: b.text,
                romaji: b.romaji ?? '',
                english: b.english ?? '',
                priceJpy: b.price?.yen,
                tax: b.price?.tax ?? TaxNote.unknown,
              ),
          ];

    String copyAll() => [
      for (final i in [...dishes, ...lines])
        '${i.original}${i.english.isEmpty ? '' : ' = ${i.english}'}${i.priceJpy == null ? '' : ' (${formatYen(i.priceJpy!)})'}',
    ].join('\n');

    return _sheetShell(
      context,
      maxFraction: 0.56,
      children: [
        Row(
          children: [
            TabiBadge(
              scene == null ? 'On this phone' : _sceneLabel(scene.sceneType),
              color: t.roundel(TabiSection.lens),
            ),
            const SizedBox(width: 6),
            if (scene != null) TabiBadge('Enhanced', icon: LucideIcons.sparkles, color: t.good),
            const Spacer(),
            if (lines.isNotEmpty || dishes.isNotEmpty)
              TabiIconButton(
                icon: LucideIcons.copy,
                label: 'Copy all',
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: copyAll()));
                  if (context.mounted) showTabiSnack(context, 'Copied');
                },
              ),
          ],
        ),
        if (scene != null && scene.summary.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(scene.summary, style: TabiText.body(t, size: 15)),
          ),
        if (s.reading)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text('Reading…', style: TabiText.secondary(t)),
          ),
        if (s.enhancing)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Row(
              children: [
                const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                const SizedBox(width: 10),
                Expanded(child: Text('Enhancing with AI…', style: TabiText.secondary(t))),
              ],
            ),
          ),
        for (final w in scene?.warnings ?? const <String>[])
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: StatusBanner(message: w, tone: BannerTone.warn, icon: LucideIcons.triangleAlert),
          ),
        if (scene?.isMedical ?? false)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: StatusBanner(message: 'Informational only. Ask a pharmacist before you rely on this.'),
          ),
        if (dishes.isNotEmpty) ...[
          const SizedBox(height: 10),
          for (final d in dishes) _DishCard(dish: d),
          Text(
            'Allergen tags marked "likely" are AI guesses. Always confirm with staff.',
            style: TabiText.secondary(t, size: 12),
          ),
        ],
        if (lines.isNotEmpty) const SizedBox(height: 8),
        for (final i in lines)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        i.english.isEmpty ? 'Not translated yet' : i.english,
                        style: i.english.isEmpty ? TabiText.secondary(t, size: 15) : TabiText.body(t),
                      ),
                      Text([i.original, if (i.romaji.isNotEmpty) i.romaji].join(' · '), style: TabiText.secondary(t)),
                      if (i.notes != null && i.notes!.isNotEmpty)
                        Text(i.notes!, style: TabiText.secondary(t, size: 12)),
                    ],
                  ),
                ),
                if (i.priceJpy != null)
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(home(i.priceJpy!), style: TabiText.label(t)),
                      Text(_taxText(i.tax), style: TabiText.secondary(t, size: 11)),
                    ],
                  ),
              ],
            ),
          ),
        if (!s.reading && !s.enhancing && lines.isEmpty && dishes.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(
              menu
                  ? 'Fit the menu in the frame, then Enhance to get a dish list.'
                  : 'No Japanese text found in this photo.',
              style: TabiText.secondary(t),
            ),
          ),
      ],
      footer: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (s.orderCount > 0)
            TabiButton(
              label: 'Show order (${s.orderCount}) · ${formatYen(s.orderYen)}',
              icon: LucideIcons.utensils,
              kind: TabiButtonKind.primary,
              onPressed: () => openShowCard(context, orderCard(s, home)),
            ),
          if (scene == null && !s.enhancing && !s.reading && (s.still != null || ref.watch(demoModeProvider)))
            TabiButton(
              label: 'Enhance',
              icon: LucideIcons.sparkles,
              kind: s.orderCount > 0 ? TabiButtonKind.secondary : TabiButtonKind.primary,
              onPressed: onEnhance,
            ),
          if (menu && scene != null) TabiButton(label: 'Add page', icon: LucideIcons.plus, onPressed: onAddPage),
          TabiButton(
            label: menu && scene != null ? 'New menu' : 'Retake',
            icon: LucideIcons.rotateCcw,
            onPressed: c.reset,
          ),
        ],
      ),
    );
  }
}

/// The card to hand to staff: every picked dish and how many.
ShowCardData orderCard(LensState s, String Function(int yen) home) {
  final picked = [
    for (final d in s.scene?.dishes ?? const <SceneItem>[])
      if ((s.order[d.original] ?? 0) > 0) d,
  ];
  return ShowCardData(
    headline: '注文をお願いします。',
    lines: [for (final d in picked) '${d.original} × ${s.order[d.original]}', '以上です。'],
    caption:
        'Order: ${[for (final d in picked) '${d.english} ×${s.order[d.original]}'].join(', ')}.'
        '${s.orderYen > 0 ? ' About ${formatYen(s.orderYen)} (${home(s.orderYen)}).' : ''}',
    speakText: '注文をお願いします。${[for (final d in picked) '${d.original}を${s.order[d.original]}つ'].join('、')}。以上です。',
  );
}

class _DishCard extends ConsumerWidget {
  const _DishCard({required this.dish});
  final SceneItem dish;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final home = ref.watch(homePriceProvider);
    final mine = ref.watch(settingsProvider.select((s) => s.allergies)).toSet();
    final qty = ref.watch(lensProvider.select((s) => s.order[dish.original] ?? 0));
    final c = ref.read(lensProvider.notifier);
    final all = {...dish.allergensStated, ...dish.allergensLikely};
    final hits = all.where(mine.contains).toList();
    String en(String id) => pack.allergen(id)?.en ?? id;

    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: TabiCard(
        borderColor: hits.isEmpty ? null : t.bad,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(dish.english, style: TabiText.title(t)),
                      Text(
                        [dish.original, if (dish.romaji.isNotEmpty) dish.romaji].join(' · '),
                        style: TabiText.secondary(t),
                      ),
                    ],
                  ),
                ),
                if (dish.priceJpy != null)
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(formatYen(dish.priceJpy!), style: TabiText.label(t)),
                      Text('about ${home(dish.priceJpy!)}', style: TabiText.secondary(t, size: 12)),
                    ],
                  ),
              ],
            ),
            if (dish.notes != null && dish.notes!.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(dish.notes!, style: TabiText.secondary(t)),
              ),
            if (all.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    for (final a in hits)
                      TabiBadge('May contain ${en(a).toLowerCase()}', color: t.bad, icon: LucideIcons.triangleAlert),
                    for (final a in dish.allergensStated.where((a) => !mine.contains(a)))
                      TabiBadge(en(a), color: t.warn),
                    for (final a in dish.allergensLikely.where(
                      (a) => !mine.contains(a) && !dish.allergensStated.contains(a),
                    ))
                      TabiBadge('${en(a)} likely', color: t.ink2),
                  ],
                ),
              ),
            const SizedBox(height: 6),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 6,
              children: [
                if (hits.isNotEmpty)
                  TabiButton(
                    label: 'Ask staff',
                    icon: LucideIcons.messageCircleQuestionMark,
                    kind: TabiButtonKind.danger,
                    height: 40,
                    onPressed: () {
                      final ja = [for (final a in hits) pack.allergen(a)?.ja ?? a].join('・');
                      openShowCard(
                        context,
                        ShowCardData(
                          headline: 'これには$jaが入っていますか？',
                          lines: ['アレルギーがあります。', '料理：${dish.original}'],
                          caption:
                              'Does this contain ${[for (final a in hits) en(a).toLowerCase()].join(' or ')}? I have an allergy. (${dish.english})',
                        ),
                      );
                    },
                  ),
                if (qty > 0)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TabiIconButton(
                        icon: LucideIcons.minus,
                        label: 'One fewer ${dish.english}',
                        size: 40,
                        onPressed: () => c.setQty(dish, qty - 1),
                      ),
                      SizedBox(
                        width: 28,
                        child: Text('$qty', textAlign: TextAlign.center, style: TabiText.label(t, size: 16)),
                      ),
                      TabiIconButton(
                        icon: LucideIcons.plus,
                        label: 'One more ${dish.english}',
                        size: 40,
                        onPressed: () => c.setQty(dish, qty + 1),
                      ),
                    ],
                  )
                else
                  TabiButton(
                    label: 'Add to order',
                    icon: LucideIcons.plus,
                    height: 40,
                    onPressed: () {
                      HapticFeedback.selectionClick();
                      c.setQty(dish, 1);
                    },
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Saved results (text only). Tap to reopen.
Future<void> showLensHistory(BuildContext context) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (sheetContext) => Consumer(
    builder: (context, ref, _) {
      final t = context.tokens;
      final rows = ref.watch(lensHistoryProvider).value ?? const <LensCapture>[];
      return ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 16),
        children: [
          Text('Recent scans', style: TabiText.title(t, size: 20)),
          const SizedBox(height: 4),
          Text('Only the text is kept, never the photo.', style: TabiText.secondary(t)),
          const SizedBox(height: 8),
          if (rows.isEmpty)
            const EmptyState(
              icon: LucideIcons.scanText,
              title: 'Nothing saved yet',
              message: 'Enhanced photos show up here so you can read them again.',
            ),
          for (final r in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: TabiCard(
                onTap: () {
                  ref.read(lensProvider.notifier).openSaved(r);
                  Navigator.of(sheetContext).pop();
                },
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            r.summary?.isNotEmpty ?? false ? r.summary! : 'Scan',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TabiText.body(t, size: 15),
                          ),
                          Text(
                            '${_sceneLabel(r.sceneType ?? 'other')} · ${ymd(r.createdAt)}',
                            style: TabiText.secondary(t),
                          ),
                        ],
                      ),
                    ),
                    TabiIconButton(
                      icon: LucideIcons.trash2,
                      label: 'Delete',
                      size: 40,
                      onPressed: () {
                        final db = ref.read(dbProvider);
                        (db.delete(db.lensCaptures)..where((x) => x.id.equals(r.id))).go();
                      },
                    ),
                  ],
                ),
              ),
            ),
        ],
      );
    },
  ),
);
