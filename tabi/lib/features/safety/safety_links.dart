import 'package:material_ui/material_ui.dart';

import 'allergy_settings_screen.dart';
import 'medical_card_screen.dart';

/// Entry points other features use to reach safety screens.
void openAllergySettings(BuildContext context) {
  Navigator.of(context, rootNavigator: true).push(
    MaterialPageRoute<void>(builder: (_) => const AllergySettingsScreen()),
  );
}

void openMedicalCard(BuildContext context) {
  Navigator.of(context, rootNavigator: true).push(
    MaterialPageRoute<void>(builder: (_) => const MedicalCardScreen()),
  );
}
