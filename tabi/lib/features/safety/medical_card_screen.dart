import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/settings.dart';
import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import '../../core/destination/pack.dart';
import 'allergy_card.dart';
import 'safety_widgets.dart';

/// One editable line of the medical card. [ja] is the label printed on the
/// Show card; fields without one are folded into another line or the caption.
class MedicalField {
  const MedicalField(this.key, this.label, {this.ja, this.hint, this.phone = false, this.lines = 1});
  final String key;
  final String label;
  final String? ja;
  final String? hint;
  final bool phone;
  final int lines;
}

const kMedicalGroups = <(String, List<MedicalField>)>[
  (
    'About me',
    [
      MedicalField('name', 'Name', ja: '氏名', hint: 'As in your passport'),
      MedicalField('bloodType', 'Blood type', ja: '血液型', hint: 'e.g. A+'),
    ],
  ),
  (
    'Health',
    [
      MedicalField('allergies', 'Allergies', ja: 'アレルギー', hint: 'Food, medicine, other', lines: 2),
      MedicalField('medications', 'Medications', ja: '服用中の薬', hint: 'Name and dose', lines: 2),
      MedicalField('conditions', 'Conditions', ja: '持病', hint: 'e.g. asthma, diabetes', lines: 2),
    ],
  ),
  (
    'Travel insurance',
    [
      MedicalField('insurer', 'Insurer', ja: '保険会社', hint: 'Company name'),
      MedicalField('policyNumber', 'Policy number'),
      MedicalField('insurerPhone', '24 h assistance phone', phone: true),
    ],
  ),
  (
    'Contacts',
    [
      MedicalField('emergencyContact', 'Emergency contact', ja: '緊急連絡先', hint: 'Name and phone'),
      MedicalField('embassyPhone', 'Embassy phone', hint: "Your country's embassy in Japan", phone: true),
    ],
  ),
];

/// The card to hand to a doctor, nurse or police officer: Japanese labels,
/// then the traveller's own words. Null when there is nothing to show.
ShowCardData? buildMedicalCard(DestinationPack pack, AppSettings settings) {
  final card = settings.medicalCard;
  String v(String key) => (card[key] ?? '').trim();

  final name = v('name').isNotEmpty ? v('name') : settings.travellerName.trim();
  final ownAllergies = v('allergies');
  final allergies = ownAllergies.isNotEmpty
      ? ownAllergies
      : selectedAllergens(pack, settings).map((a) => '${a.ja} (${a.en})').join('、');
  final insurance = [v('insurer'), v('policyNumber'), v('insurerPhone')].where((s) => s.isNotEmpty).join(' / ');

  final rows = <(String, String)>[
    ('氏名', name),
    ('血液型', v('bloodType')),
    ('アレルギー', allergies),
    ('服用中の薬', v('medications')),
    ('持病', v('conditions')),
    ('保険会社', insurance),
    ('緊急連絡先', v('emergencyContact')),
  ].where((r) => r.$2.isNotEmpty).toList();
  if (rows.isEmpty) return null;

  final embassy = v('embassyPhone');
  return ShowCardData(
    // One block so the card scales every line to fit the screen.
    headline: rows.map((r) => '${r.$1}：${r.$2}').join('\n'),
    caption: [
      'Name, blood type, allergies, medications, conditions, insurance, emergency contact.',
      if (embassy.isNotEmpty) 'Embassy: $embassy',
    ].join('\n'),
    speakText: rows.map((r) => '${r.$1}、${r.$2}').join('。'),
    locale: pack.ttsLocale,
  );
}

/// Medical and emergency-contact details the traveller types in. Stored in
/// settings on this phone only.
class MedicalCardScreen extends ConsumerStatefulWidget {
  const MedicalCardScreen({super.key});

  @override
  ConsumerState<MedicalCardScreen> createState() => _MedicalCardScreenState();
}

class _MedicalCardScreenState extends ConsumerState<MedicalCardScreen> {
  final Map<String, TextEditingController> _controllers = {};

  @override
  void initState() {
    super.initState();
    final saved = ref.read(settingsProvider).medicalCard;
    for (final (_, fields) in kMedicalGroups) {
      for (final f in fields) {
        _controllers[f.key] = TextEditingController(text: saved[f.key] ?? '');
      }
    }
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _save() {
    final map = <String, String>{
      for (final e in _controllers.entries)
        if (e.value.text.trim().isNotEmpty) e.key: e.value.text.trim(),
    };
    unawaited(ref.read(settingsProvider.notifier).update({'medicalCard': map}));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final pack = ref.watch(packProvider);
    final settings = ref.watch(settingsProvider);
    final card = buildMedicalCard(pack, settings);
    final myAllergens = selectedAllergens(pack, settings);

    Widget field(MedicalField f) {
      String? helper;
      if (f.key == 'allergies' && _controllers[f.key]!.text.trim().isEmpty && myAllergens.isNotEmpty) {
        helper = 'Left blank, the card uses My allergies: ${myAllergens.map((a) => a.en).join(', ')}.';
      }
      if (f.key == 'name' && _controllers[f.key]!.text.trim().isEmpty && settings.travellerName.trim().isNotEmpty) {
        helper = 'Left blank, the card uses ${settings.travellerName.trim()}.';
      }
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Flexible(child: Text(f.label, style: TabiText.label(t, size: 13))),
                if (f.ja != null) ...[
                  const SizedBox(width: 8),
                  Text(f.ja!, style: TabiText.secondary(t, size: 12)),
                ],
              ],
            ),
            const SizedBox(height: 6),
            TextField(
              key: ValueKey('medical-${f.key}'),
              controller: _controllers[f.key],
              onChanged: (_) => _save(),
              minLines: 1,
              maxLines: f.lines,
              keyboardType: f.phone ? TextInputType.phone : (f.lines > 1 ? TextInputType.multiline : TextInputType.text),
              textCapitalization: f.phone ? TextCapitalization.none : TextCapitalization.sentences,
              style: TabiText.body(t),
              decoration: InputDecoration(hintText: f.hint, isDense: true),
            ),
            if (helper != null) ...[
              const SizedBox(height: 4),
              Text(helper, style: TabiText.secondary(t, size: 12)),
            ],
          ],
        ),
      );
    }

    return SubScreen(
      title: 'Medical card',
      bottom: ShowButton(
        label: card == null ? 'Fill in a field to make the card' : 'Show card',
        onPressed: card == null ? null : () => openShowCard(context, card),
      ),
      body: ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(TabiDims.gutter, 4, TabiDims.gutter, 24),
        children: [
          Text(
            'For a doctor, nurse or police officer. The card shows Japanese labels with your own words beside them. '
            'Kept only on this iPhone.',
            style: TabiText.secondary(t, size: 14),
          ),
          for (final (title, fields) in kMedicalGroups) ...[
            SectionLabel(title),
            TabiCard(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 2),
              child: Column(children: [for (final f in fields) field(f)]),
            ),
          ],
        ],
      ),
    );
  }
}
