import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'tokens.dart';

export 'tokens.dart';

/// Warm paper background with a faint grain.
class PaperBackground extends StatelessWidget {
  const PaperBackground({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: t.bg,
        image: DecorationImage(
          image: const AssetImage('assets/textures/grain.png'),
          repeat: ImageRepeat.repeat,
          opacity: t.isDark ? 0.35 : 0.6,
          filterQuality: FilterQuality.none,
        ),
      ),
      child: child,
    );
  }
}

/// Hairline-bordered surface. No shadows in this direction.
class TabiCard extends StatelessWidget {
  const TabiCard({
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.color,
    this.borderColor,
    this.onTap,
    this.radius = TabiDims.cardRadius,
    super.key,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final Color? borderColor;
  final VoidCallback? onTap;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(radius),
      side: BorderSide(color: borderColor ?? t.line),
    );
    return Material(
      color: color ?? t.surface,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}

enum TabiButtonKind { primary, secondary, tonal, danger, ghost }

class TabiButton extends StatelessWidget {
  const TabiButton({
    required this.label,
    required this.onPressed,
    this.icon,
    this.kind = TabiButtonKind.secondary,
    this.height = TabiDims.minTarget,
    this.expand = false,
    super.key,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final TabiButtonKind kind;
  final double height;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final (Color bg, Color fg, Color border) = switch (kind) {
      TabiButtonKind.primary => (t.primary, t.onPrimary, t.primary),
      TabiButtonKind.secondary => (t.surface, t.ink, t.line),
      TabiButtonKind.tonal => (t.tint, t.ink, t.tint),
      TabiButtonKind.danger => (t.bad, t.isDark ? const Color(0xFF2A0B08) : Colors.white, t.bad),
      TabiButtonKind.ghost => (Colors.transparent, t.ink, Colors.transparent),
    };
    final enabled = onPressed != null;
    final child = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (icon != null) ...[Icon(icon, size: 18, color: fg), const SizedBox(width: 8)],
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TabiText.label(t, color: fg),
          ),
        ),
      ],
    );
    return Opacity(
      opacity: enabled ? 1 : 0.45,
      child: Material(
        color: bg,
        shape: StadiumBorder(side: BorderSide(color: border)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onPressed,
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: height, minWidth: height),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18),
              child: Center(widthFactor: expand ? null : 1, child: child),
            ),
          ),
        ),
      ),
    );
  }
}

/// Round icon-only button with an accessible label.
class TabiIconButton extends StatelessWidget {
  const TabiIconButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    this.size = TabiDims.minTarget,
    this.filled = false,
    this.color,
    this.background,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final double size;
  final bool filled;
  final Color? color;
  final Color? background;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      label: label,
      child: Tooltip(
        message: label,
        excludeFromSemantics: true,
        child: Material(
          color: background ?? (filled ? t.surface : Colors.transparent),
          shape: CircleBorder(side: BorderSide(color: filled ? t.line : Colors.transparent)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onPressed,
            child: SizedBox(
              width: size,
              height: size,
              child: Icon(icon, size: size * 0.42, color: color ?? t.ink),
            ),
          ),
        ),
      ),
    );
  }
}

class TabiChip extends StatelessWidget {
  const TabiChip({
    required this.label,
    this.icon,
    this.selected = false,
    this.onTap,
    this.color,
    super.key,
  });

  final String label;
  final IconData? icon;
  final bool selected;
  final VoidCallback? onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final bg = selected ? t.ink : (color ?? t.surface);
    final fg = selected ? t.bg : t.ink;
    return Semantics(
      button: onTap != null,
      selected: selected,
      child: Material(
        color: bg,
        shape: StadiumBorder(side: BorderSide(color: selected ? t.ink : t.line)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 36),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[Icon(icon, size: 15, color: fg), const SizedBox(width: 6)],
                  Text(label, style: TabiText.label(t, size: 13, color: fg)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Small status pill (not tappable).
class TabiBadge extends StatelessWidget {
  const TabiBadge(this.label, {this.color, this.icon, super.key});
  final String label;
  final Color? color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final c = color ?? t.ink2;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 12, color: c), const SizedBox(width: 4)],
          Text(label, style: TabiText.label(t, size: 12, color: c)),
        ],
      ),
    );
  }
}

class Segmented<T> extends StatelessWidget {
  const Segmented({
    required this.values,
    required this.selected,
    required this.labelOf,
    required this.onChanged,
    this.semanticLabel,
    super.key,
  });

  final List<T> values;
  final T selected;
  final String Function(T) labelOf;
  final ValueChanged<T> onChanged;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      container: true,
      label: semanticLabel,
      child: Container(
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          color: t.surface,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: t.line),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final v in values)
              Semantics(
                button: true,
                selected: v == selected,
                child: Material(
                  color: v == selected ? t.primary : Colors.transparent,
                  shape: const StadiumBorder(),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () {
                      HapticFeedback.selectionClick();
                      onChanged(v);
                    },
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 38, minWidth: 56),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        child: Center(
                          widthFactor: 1,
                          child: Text(
                            labelOf(v),
                            style: TabiText.label(
                              t,
                              size: 13,
                              color: v == selected ? t.onPrimary : t.ink,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Station-style line roundel: a letter and a two-digit code.
class Roundel extends StatelessWidget {
  const Roundel(this.section, {this.size = 34, super.key});
  final TabiSection section;
  final double size;

  static const _letters = {
    TabiSection.today: 'D',
    TabiSection.map: 'M',
    TabiSection.talk: 'T',
    TabiSection.lens: 'L',
    TabiSection.yen: 'Y',
  };

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: t.roundel(section), shape: BoxShape.circle),
        alignment: Alignment.center,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              _letters[section]!,
              style: TabiText.numerals(t, size: size * 0.38, color: t.onRoundel),
            ),
            Text('01', style: TabiText.numerals(t, size: size * 0.2, color: t.onRoundel)),
          ],
        ),
      ),
    );
  }
}

/// Global SOS pill shown on every tab.
class SosPill extends StatelessWidget {
  const SosPill({required this.onTap, super.key});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final fg = t.isDark ? const Color(0xFF2A0B08) : Colors.white;
    return Semantics(
      button: true,
      label: 'SOS, emergency numbers and help',
      child: Material(
        color: t.bad,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(LucideIcons.shieldAlert, size: 15, color: fg),
                const SizedBox(width: 5),
                Text('SOS', style: TabiText.label(t, size: 13, color: fg)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Screen heading: roundel, mincho title and trailing actions.
class ScreenHeader extends StatelessWidget {
  const ScreenHeader({
    required this.section,
    required this.title,
    this.trailing = const [],
    super.key,
  });

  final TabiSection section;
  final String title;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 8, TabiDims.gutter, 8),
      child: Row(
        children: [
          Roundel(section),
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

/// Hanko-style stamp. Decorative only: it never implies authentication.
class Stamp extends StatelessWidget {
  const Stamp({this.glyph = '旅', this.size = 32, this.angleDegrees = -4, super.key});
  final String glyph;
  final double size;
  final double angleDegrees;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return ExcludeSemantics(
      child: Transform.rotate(
        angle: angleDegrees * math.pi / 180,
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            border: Border.all(color: t.primary, width: 2),
            borderRadius: BorderRadius.circular(4),
          ),
          alignment: Alignment.center,
          child: Text(
            glyph,
            style: TextStyle(
              fontFamily: TabiFonts.display,
              fontFamilyFallback: TabiFonts.fallback,
              fontSize: size * 0.58,
              fontWeight: FontWeight.w600,
              color: t.primary,
              height: 1,
            ),
          ),
        ),
      ),
    );
  }
}

enum BannerTone { neutral, warn, bad, good }

/// Calm inline status banner. Never a blocking modal.
class StatusBanner extends StatelessWidget {
  const StatusBanner({
    required this.message,
    this.tone = BannerTone.neutral,
    this.icon,
    this.actionLabel,
    this.onAction,
    super.key,
  });

  final String message;
  final BannerTone tone;
  final IconData? icon;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final c = switch (tone) {
      BannerTone.neutral => t.ink2,
      BannerTone.warn => t.warn,
      BannerTone.bad => t.bad,
      BannerTone.good => t.good,
    };
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: c.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: c.withValues(alpha: 0.35)),
        ),
        child: Row(
          children: [
            Icon(icon ?? LucideIcons.info, size: 16, color: c),
            const SizedBox(width: 8),
            Expanded(child: Text(message, style: TabiText.body(t, size: 13).copyWith(color: t.ink))),
            if (actionLabel != null)
              TextButton(
                onPressed: onAction,
                child: Text(actionLabel!, style: TabiText.label(t, size: 13, color: t.accent)),
              ),
          ],
        ),
      ),
    );
  }
}

/// Section label used inside scrolling screens.
class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {this.trailing, super.key});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 14, 2, 6),
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              header: true,
              child: Text(text, style: TabiText.label(t, size: 13, color: t.ink2)),
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

/// Friendly empty or error state with one action.
class EmptyState extends StatelessWidget {
  const EmptyState({
    required this.icon,
    required this.title,
    this.message,
    this.actionLabel,
    this.onAction,
    super.key,
  });

  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 36, color: t.ink2),
            const SizedBox(height: 12),
            Text(title, textAlign: TextAlign.center, style: TabiText.title(t)),
            if (message != null) ...[
              const SizedBox(height: 6),
              Text(message!, textAlign: TextAlign.center, style: TabiText.secondary(t, size: 14)),
            ],
            if (actionLabel != null) ...[
              const SizedBox(height: 16),
              TabiButton(label: actionLabel!, onPressed: onAction, kind: TabiButtonKind.primary),
            ],
          ],
        ),
      ),
    );
  }
}

/// Shimmer-free skeleton block (respects reduce-motion by being static).
class Skeleton extends StatelessWidget {
  const Skeleton({this.height = 16, this.width, super.key});
  final double height;
  final double? width;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Container(
      height: height,
      width: width,
      decoration: BoxDecoration(color: t.line, borderRadius: BorderRadius.circular(6)),
    );
  }
}

void showTabiSnack(BuildContext context, String message, {String? actionLabel, VoidCallback? onAction}) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(message),
        duration: const Duration(seconds: 5),
        action: actionLabel == null
            ? null
            : SnackBarAction(label: actionLabel, onPressed: onAction ?? () {}),
      ),
    );
}
