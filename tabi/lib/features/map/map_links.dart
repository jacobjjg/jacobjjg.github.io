import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design/show_card.dart';
import '../../core/design/widgets.dart';
import 'places_repo.dart';

/// Opens the Show card for where the traveller is staying ("Take me home").
Future<void> openTakeMeHome(BuildContext context, WidgetRef ref) async {
  final home = await ref.read(placesRepoProvider).lodging();
  if (!context.mounted) return;
  if (home == null) {
    showTabiSnack(
      context,
      "Tell Bilingual where you're staying: open your hotel on the map and turn on \"I'm staying here\".",
      actionLabel: 'Open map',
      onAction: () => context.go('/map'),
    );
    return;
  }
  openShowCard(
    context,
    ShowCardData(
      headline: home.nameJa ?? home.title,
      lines: [if (home.addressJa != null) home.addressJa!, 'ここまでお願いします。'],
      caption: 'Please take me here. (${home.title})',
      phone: home.phone,
    ),
  );
}
