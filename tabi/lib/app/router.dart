import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../core/config/settings.dart';
import '../core/design/show_card.dart';
import '../features/connector/suggestions_ui.dart';
import '../features/lens/lens_screen.dart';
import '../features/map/map_screen.dart';
import '../features/money/expenses_screen.dart';
import '../features/money/tax_free_screen.dart';
import '../features/money/yen_screen.dart';
import '../features/onboarding/onboarding_screen.dart';
import '../features/phrasebook/phrasebook_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/talk/talk_screen.dart';
import '../features/today/today_screen.dart';
import '../features/trip/itinerary_screen.dart';
import 'integration.dart';
import 'shell.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final onboarded = ref.watch(settingsProvider.select((s) => s.onboardingDone));
  return GoRouter(
    initialLocation: '/today',
    redirect: (context, state) {
      final atOnboarding = state.matchedLocation == '/onboarding';
      if (!onboarded && !atOnboarding) return '/onboarding';
      if (onboarded && atOnboarding) return '/today';
      return null;
    },
    routes: [
      GoRoute(path: '/onboarding', builder: (_, _) => const OnboardingScreen()),
      StatefulShellRoute.indexedStack(
        builder: (_, _, shell) => AppShell(shell: shell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/today',
                builder: (_, _) => const TodayScreen(extraCards: [SuggestionsCard(), TodaySpendCard()]),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/map', builder: (_, _) => const MapScreen())],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/talk',
                builder: (_, state) => TalkScreen(
                  initialContext: state.uri.queryParameters['context'],
                  destinationPlaceId: state.uri.queryParameters['dest'],
                  destinationName: state.uri.queryParameters['destName'],
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/lens',
                builder: (_, state) => LensScreen(initialMode: state.uri.queryParameters['mode']),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/yen',
                builder: (_, state) =>
                    YenScreen(initialAmount: int.tryParse(state.uri.queryParameters['amount'] ?? '')),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: '/show',
        pageBuilder: (_, state) =>
            MaterialPage(fullscreenDialog: true, child: ShowCardScreen(data: state.extra! as ShowCardData)),
      ),
      GoRoute(path: '/settings', builder: (_, _) => const SettingsScreen()),
      GoRoute(path: '/phrasebook', builder: (_, _) => const PhrasebookScreen()),
      GoRoute(path: '/expenses', builder: (_, _) => const ExpensesScreen()),
      GoRoute(path: '/tax-free', builder: (_, _) => const TaxFreeScreen()),
      GoRoute(path: '/itinerary', builder: (_, _) => const ItineraryScreen()),
    ],
  );
});
