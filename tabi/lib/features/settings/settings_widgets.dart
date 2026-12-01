import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

/// A titled card holding rows separated by hairlines.
class SettingsGroup extends StatelessWidget {
  const SettingsGroup({required this.title, required this.children, this.footer, super.key});
  final String title;
  final List<Widget> children;
  final String? footer;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(title),
        TabiCard(
          padding: EdgeInsets.zero,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < children.length; i++) ...[
                if (i > 0) Divider(height: 1, indent: 14, endIndent: 14, color: t.line),
                children[i],
              ],
            ],
          ),
        ),
        if (footer != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 6, 4, 0),
            child: Text(footer!, style: TabiText.secondary(t)),
          ),
      ],
    );
  }
}

/// A row that shows a name over its current value, and opens something.
class SettingsRow extends StatelessWidget {
  const SettingsRow({
    required this.title,
    this.value,
    this.hint,
    this.icon,
    this.onTap,
    this.trailing,
    this.numeric = false,
    super.key,
  });

  final String title;
  final String? value;

  /// Shows the value in the numerals face (money, rates, codes).
  final bool numeric;

  /// Small explanation under the value.
  final String? hint;
  final IconData? icon;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: onTap != null,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
            child: Row(
              children: [
                if (icon != null) ...[Icon(icon, size: 20, color: t.ink2), const SizedBox(width: 12)],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (value == null)
                        Text(title, style: TabiText.body(t))
                      else ...[
                        Text(title, style: TabiText.secondary(t)),
                        const SizedBox(height: 1),
                        Text(value!, style: numeric ? TabiText.numerals(t, size: 16) : TabiText.body(t)),
                      ],
                      if (hint != null) ...[
                        const SizedBox(height: 2),
                        Text(hint!, style: TabiText.secondary(t)),
                      ],
                    ],
                  ),
                ),
                if (trailing != null) ...[const SizedBox(width: 8), trailing!],
                if (onTap != null && trailing == null) ...[
                  const SizedBox(width: 8),
                  Icon(LucideIcons.chevronRight, size: 18, color: t.ink2),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class SettingsSwitchRow extends StatelessWidget {
  const SettingsSwitchRow({
    required this.title,
    required this.value,
    required this.onChanged,
    this.hint,
    super.key,
  });

  final String title;
  final String? hint;
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final enabled = onChanged != null;
    return MergeSemantics(
      child: InkWell(
        onTap: enabled ? () => onChanged!(!value) : null,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 8, 10, 8),
            child: Row(
              children: [
                Expanded(
                  child: Opacity(
                    opacity: enabled ? 1 : 0.5,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(title, style: TabiText.body(t)),
                        if (hint != null) ...[
                          const SizedBox(height: 2),
                          Text(hint!, style: TabiText.secondary(t)),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Switch(value: value, onChanged: onChanged),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A row with a name and a segmented choice under it.
class SettingsChoiceRow<T> extends StatelessWidget {
  const SettingsChoiceRow({
    required this.title,
    required this.values,
    required this.selected,
    required this.labelOf,
    required this.onChanged,
    this.hint,
    super.key,
  });

  final String title;
  final String? hint;
  final List<T> values;
  final T selected;
  final String Function(T) labelOf;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: TabiText.body(t)),
          if (hint != null) ...[
            const SizedBox(height: 2),
            Text(hint!, style: TabiText.secondary(t)),
          ],
          const SizedBox(height: 8),
          // Shrinks to fit at large text sizes rather than overflowing.
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Segmented<T>(
              values: values,
              selected: selected,
              labelOf: labelOf,
              onChanged: onChanged,
              semanticLabel: title,
            ),
          ),
        ],
      ),
    );
  }
}

/// A small dialog with one text field. Returns the text on Save, an empty
/// string on Remove, or null when cancelled.
Future<String?> showEditDialog(
  BuildContext context, {
  required String title,
  String initial = '',
  String? label,
  String? helper,
  TextInputType? keyboardType,
  bool secret = false,
  bool allowRemove = false,
  String? Function(String value)? validate,
}) =>
    showDialog<String>(
      context: context,
      builder: (_) => _EditDialog(
        title: title,
        initial: initial,
        label: label,
        helper: helper,
        keyboardType: keyboardType,
        secret: secret,
        allowRemove: allowRemove,
        validate: validate,
      ),
    );

class _EditDialog extends StatefulWidget {
  const _EditDialog({
    required this.title,
    required this.initial,
    required this.secret,
    required this.allowRemove,
    this.label,
    this.helper,
    this.keyboardType,
    this.validate,
  });

  final String title;
  final String initial;
  final String? label;
  final String? helper;
  final TextInputType? keyboardType;
  final bool secret;
  final bool allowRemove;
  final String? Function(String value)? validate;

  @override
  State<_EditDialog> createState() => _EditDialogState();
}

class _EditDialogState extends State<_EditDialog> {
  late final _controller = TextEditingController(text: widget.initial);
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _save() {
    final value = _controller.text.trim();
    final error = widget.validate?.call(value);
    if (error != null) {
      setState(() => _error = error);
      return;
    }
    Navigator.of(context).pop(value);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return AlertDialog(
      title: Text(widget.title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _controller,
              autofocus: true,
              obscureText: widget.secret,
              autocorrect: !widget.secret,
              enableSuggestions: !widget.secret,
              keyboardType: widget.keyboardType,
              decoration: InputDecoration(labelText: widget.label, errorText: _error, errorMaxLines: 3),
              onChanged: (_) {
                if (_error != null) setState(() => _error = null);
              },
              onSubmitted: (_) => _save(),
            ),
            if (widget.helper != null) ...[
              const SizedBox(height: 10),
              Text(widget.helper!, style: TabiText.secondary(t)),
            ],
          ],
        ),
      ),
      actionsOverflowButtonSpacing: 4,
      actions: [
        if (widget.allowRemove)
          TextButton(
            onPressed: () => Navigator.of(context).pop(''),
            child: Text('Remove', style: TabiText.label(t, color: t.bad)),
          ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text('Cancel', style: TabiText.label(t)),
        ),
        TextButton(
          onPressed: _save,
          child: Text('Save', style: TabiText.label(t, color: t.accent)),
        ),
      ],
    );
  }
}
