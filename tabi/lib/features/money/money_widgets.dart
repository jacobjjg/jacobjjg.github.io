import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart';
import '../../core/design/widgets.dart';
import '../../core/util/text_utils.dart';

IconData expenseCategoryIcon(ExpenseCategory c) => switch (c) {
      ExpenseCategory.food => LucideIcons.utensils,
      ExpenseCategory.transport => LucideIcons.trainFront,
      ExpenseCategory.lodging => LucideIcons.bedDouble,
      ExpenseCategory.shopping => LucideIcons.shoppingBag,
      ExpenseCategory.sights => LucideIcons.landmark,
      ExpenseCategory.cashOut => LucideIcons.banknote,
      ExpenseCategory.other => LucideIcons.ellipsis,
    };

/// One colour per category, taken from the tokens so both themes keep contrast.
Color expenseCategoryColor(TabiTokens t, ExpenseCategory c) => switch (c) {
      ExpenseCategory.food => t.primary,
      ExpenseCategory.transport => t.accent,
      ExpenseCategory.lodging => t.roundel(TabiSection.lens),
      ExpenseCategory.shopping => t.roundel(TabiSection.yen),
      ExpenseCategory.sights => t.roundel(TabiSection.map),
      ExpenseCategory.cashOut => t.good,
      ExpenseCategory.other => t.ink2,
    };

IconData payMethodIcon(PayMethod m) => switch (m) {
      PayMethod.cash => LucideIcons.coins,
      PayMethod.card => LucideIcons.creditCard,
      PayMethod.ic => LucideIcons.nfc,
      PayMethod.qr => LucideIcons.qrCode,
      PayMethod.other => LucideIcons.ellipsis,
    };

/// Heading for the pushed Money screens: back, roundel, title, actions.
class MoneyHeader extends StatelessWidget {
  const MoneyHeader({required this.title, this.trailing = const [], super.key});
  final String title;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 8, TabiDims.gutter, 8),
      child: Row(
        children: [
          TabiIconButton(
            icon: LucideIcons.arrowLeft,
            label: 'Back',
            onPressed: () => Navigator.of(context).maybePop(),
          ),
          const SizedBox(width: 2),
          const Roundel(TabiSection.yen),
          const SizedBox(width: 10),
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
    );
  }
}

/// Groups thousands while typing whole yen ("12,345"), up to [maxDigits].
class YenInputFormatter extends TextInputFormatter {
  const YenInputFormatter({this.maxDigits = 8});
  final int maxDigits;

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length > maxDigits) digits = digits.substring(0, maxDigits);
    final text = digits.isEmpty ? '' : formatInt(int.parse(digits));
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}

/// Whole yen in a text field that may contain commas. Null when empty.
int? parseYenField(String text) {
  final digits = text.replaceAll(RegExp(r'\D'), '');
  return digits.isEmpty ? null : int.tryParse(digits);
}

/// Progress ring for the daily budget. [fraction] may exceed 1.
class BudgetRing extends StatelessWidget {
  const BudgetRing({required this.fraction, required this.color, this.size = 60, super.key});
  final double fraction;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final pct = (fraction * 100).round();
    return ExcludeSemantics(
      child: SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _RingPainter(fraction: fraction.clamp(0, 1).toDouble(), color: color, track: t.line),
          child: Center(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Text(
                  '${math.min(pct, 999)}%',
                  textScaler: TextScaler.noScaling,
                  style: TabiText.numerals(t, size: 14, color: color),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter({required this.fraction, required this.color, required this.track});
  final double fraction;
  final Color color;
  final Color track;

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 6.0;
    final rect = (Offset.zero & size).deflate(stroke / 2);
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = track;
    canvas.drawArc(rect, 0, math.pi * 2, false, base);
    if (fraction <= 0) return;
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..color = color;
    canvas.drawArc(rect, -math.pi / 2, math.pi * 2 * fraction, false, arc);
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.fraction != fraction || old.color != color || old.track != track;
}
