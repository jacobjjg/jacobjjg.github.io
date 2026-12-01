import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

/// Asks for one short line of text. Returns null when cancelled or empty.
Future<String?> promptText(
  BuildContext context, {
  required String title,
  String? message,
  String? hint,
  String initial = '',
  String confirmLabel = 'Use',
}) {
  return showDialog<String>(
    context: context,
    builder: (_) => _PromptDialog(
      title: title,
      message: message,
      hint: hint,
      initial: initial,
      confirmLabel: confirmLabel,
    ),
  );
}

class _PromptDialog extends StatefulWidget {
  const _PromptDialog({
    required this.title,
    required this.message,
    required this.hint,
    required this.initial,
    required this.confirmLabel,
  });

  final String title;
  final String? message;
  final String? hint;
  final String initial;
  final String confirmLabel;

  @override
  State<_PromptDialog> createState() => _PromptDialogState();
}

class _PromptDialogState extends State<_PromptDialog> {
  late final TextEditingController _c = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  void _submit() {
    final v = _c.text.trim();
    Navigator.of(context).pop(v.isEmpty ? null : v);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return AlertDialog(
      scrollable: true,
      title: Text(widget.title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (widget.message != null) ...[
            Text(widget.message!, style: TabiText.secondary(t, size: 14)),
            const SizedBox(height: 12),
          ],
          TextField(
            key: const ValueKey('prompt-field'),
            controller: _c,
            autofocus: true,
            style: TabiText.body(t),
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _submit(),
            decoration: InputDecoration(hintText: widget.hint),
          ),
        ],
      ),
      actions: [
        TabiButton(label: 'Cancel', kind: TabiButtonKind.ghost, onPressed: () => Navigator.of(context).pop()),
        TabiButton(label: widget.confirmLabel, kind: TabiButtonKind.primary, onPressed: _submit),
      ],
    );
  }
}

/// What the traveller typed for a phrase of their own.
typedef PhraseDraft = ({String ja, String en, String? romaji});

/// Add or edit one of "My phrases". Returns null when cancelled.
Future<PhraseDraft?> showPhraseEditor(BuildContext context, {PhraseDraft? existing}) {
  return showDialog<PhraseDraft>(context: context, builder: (_) => _PhraseEditor(existing: existing));
}

class _PhraseEditor extends StatefulWidget {
  const _PhraseEditor({this.existing});
  final PhraseDraft? existing;

  @override
  State<_PhraseEditor> createState() => _PhraseEditorState();
}

class _PhraseEditorState extends State<_PhraseEditor> {
  late final TextEditingController _ja = TextEditingController(text: widget.existing?.ja ?? '');
  late final TextEditingController _en = TextEditingController(text: widget.existing?.en ?? '');
  late final TextEditingController _romaji = TextEditingController(text: widget.existing?.romaji ?? '');

  @override
  void dispose() {
    _ja.dispose();
    _en.dispose();
    _romaji.dispose();
    super.dispose();
  }

  bool get _valid => _ja.text.trim().isNotEmpty && _en.text.trim().isNotEmpty;

  void _submit() {
    if (!_valid) return;
    final romaji = _romaji.text.trim();
    Navigator.of(context).pop((ja: _ja.text.trim(), en: _en.text.trim(), romaji: romaji.isEmpty ? null : romaji));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    Widget field(String key, String label, TextEditingController c, String hint, {bool last = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TabiText.label(t, size: 13)),
              const SizedBox(height: 6),
              TextField(
                key: ValueKey(key),
                controller: c,
                style: TabiText.body(t),
                minLines: 1,
                maxLines: 3,
                textInputAction: last ? TextInputAction.done : TextInputAction.next,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(hintText: hint, isDense: true),
              ),
            ],
          ),
        );

    return AlertDialog(
      scrollable: true,
      title: Text(widget.existing == null ? 'Add a phrase' : 'Edit phrase'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          field('editor-ja', 'Japanese', _ja, 'What to say or show'),
          field('editor-en', 'Meaning', _en, 'What it means to you'),
          field('editor-romaji', 'Reading (optional)', _romaji, 'How to pronounce it', last: true),
        ],
      ),
      actions: [
        TabiButton(label: 'Cancel', kind: TabiButtonKind.ghost, onPressed: () => Navigator.of(context).pop()),
        TabiButton(label: 'Save', kind: TabiButtonKind.primary, onPressed: _valid ? _submit : null),
      ],
    );
  }
}

/// A yes/no question before something is removed.
Future<bool> confirmDelete(BuildContext context, {required String title, String? message}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: message == null ? null : Text(message),
      actions: [
        TabiButton(label: 'Keep', kind: TabiButtonKind.ghost, onPressed: () => Navigator.of(context).pop(false)),
        TabiButton(label: 'Delete', kind: TabiButtonKind.danger, onPressed: () => Navigator.of(context).pop(true)),
      ],
    ),
  );
  return ok ?? false;
}
