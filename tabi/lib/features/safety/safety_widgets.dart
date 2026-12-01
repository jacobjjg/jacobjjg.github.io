import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

/// The UI font subset has no macron vowels (ā ī ū ē ō), which romaji needs.
/// On the phone the system fonts in the fallback list supply them; where
/// those are missing (tests), the bundled numerals font does.
TextStyle withMacrons(TextStyle style) =>
    style.copyWith(fontFamilyFallback: const [...TabiFonts.fallback, TabiFonts.numerals]);

/// A pushed screen: paper background, back button, mincho title, and an
/// optional bar of big controls anchored at the bottom.
class SubScreen extends StatelessWidget {
  const SubScreen({
    required this.title,
    required this.body,
    this.trailing = const [],
    this.bottom,
    super.key,
  });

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
          bottom: false,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(6, 4, TabiDims.gutter, 4),
                child: Row(
                  children: [
                    TabiIconButton(
                      icon: LucideIcons.arrowLeft,
                      label: 'Back',
                      onPressed: () => Navigator.of(context).maybePop(),
                    ),
                    const SizedBox(width: 2),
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
            ],
          ),
        ),
        bottomNavigationBar: bottom == null ? null : BottomBar(child: bottom!),
      ),
    );
  }
}

/// Bottom-anchored strip for the main controls of a screen or sheet.
class BottomBar extends StatelessWidget {
  const BottomBar({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: t.surface,
        border: Border(top: BorderSide(color: t.line)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 10, TabiDims.gutter, 10),
          // The column keeps the bar as short as its buttons.
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [child],
          ),
        ),
      ),
    );
  }
}

/// The yellow "show this to someone" button, matching the Show card.
class ShowButton extends StatelessWidget {
  const ShowButton({required this.label, required this.onPressed, this.height = TabiDims.bigTarget, super.key});
  final String label;
  final VoidCallback? onPressed;
  final double height;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Opacity(
      opacity: onPressed == null ? 0.45 : 1,
      child: Material(
        color: t.showCard,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onPressed,
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: height),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(LucideIcons.maximize2, size: 18, color: t.showCardInk),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TabiText.label(t, color: t.showCardInk),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
