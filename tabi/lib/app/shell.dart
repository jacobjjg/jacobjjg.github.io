import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../core/design/widgets.dart';
import '../core/destination/pack.dart';
import '../core/providers.dart';
import '../features/connector/connector_service.dart';

/// Five tabs with Talk raised in the centre. Each tab keeps its own state.
class AppShell extends ConsumerWidget {
  const AppShell({required this.shell, super.key});
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.tokens;
    // Keeps the Connector alive: it listens for finished Talk bubbles.
    ref.watch(connectorProvider);
    final online = ref.watch(isOnlineProvider);
    final yenLabel = ref.watch(packProvider).currencyTabLabel;
    final items = <(IconData, String, TabiSection)>[
      (LucideIcons.house, 'Today', TabiSection.today),
      (LucideIcons.map, 'Map', TabiSection.map),
      (LucideIcons.languages, 'Talk', TabiSection.talk),
      (LucideIcons.camera, 'Lens', TabiSection.lens),
      (LucideIcons.japaneseYen, yenLabel, TabiSection.yen),
    ];

    void go(int i) {
      HapticFeedback.selectionClick();
      shell.goBranch(i, initialLocation: i == shell.currentIndex);
    }

    return Scaffold(
      backgroundColor: t.bg,
      body: Column(
        children: [
          if (!online)
            Material(
              color: t.surface,
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 6, 12, 6),
                  child: const StatusBanner(
                    icon: LucideIcons.wifiOff,
                    message: 'Offline. Phrasebook, Yen, saved places and on-device Lens still work.',
                  ),
                ),
              ),
            ),
          Expanded(child: shell),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          color: t.surface,
          border: Border(top: BorderSide(color: t.line)),
        ),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 64,
            child: Row(
              children: [
                for (var i = 0; i < items.length; i++)
                  Expanded(
                    child: i == 2
                        ? _TalkTab(selected: shell.currentIndex == 2, onTap: () => go(2))
                        : _Tab(
                            icon: items[i].$1,
                            label: items[i].$2,
                            color: t.roundel(items[i].$3),
                            selected: shell.currentIndex == i,
                            onTap: () => go(i),
                          ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab({
    required this.icon,
    required this.label,
    required this.color,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final Color color;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      selected: selected,
      label: '$label tab',
      child: InkWell(
        onTap: onTap,
        child: ExcludeSemantics(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                height: 3,
                width: 28,
                margin: const EdgeInsets.only(bottom: 5),
                decoration: BoxDecoration(
                  color: selected ? color : Colors.transparent,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              Icon(icon, size: 22, color: selected ? t.ink : t.ink2),
              const SizedBox(height: 3),
              Text(
                label,
                style: TabiText.label(t, size: 11, color: selected ? t.ink : t.ink2),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TalkTab extends StatelessWidget {
  const _TalkTab({required this.selected, required this.onTap});
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      selected: selected,
      label: 'Talk tab, live interpreter',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: ExcludeSemantics(
          child: OverflowBox(
            maxHeight: 84,
            alignment: Alignment.bottomCenter,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 54,
                  height: 54,
                  decoration: BoxDecoration(
                    color: t.primary,
                    shape: BoxShape.circle,
                    border: Border.all(color: t.surface, width: 3),
                  ),
                  child: Icon(LucideIcons.languages, color: t.onPrimary, size: 24),
                ),
                const SizedBox(height: 2),
                Text('Talk', style: TabiText.label(t, size: 11, color: selected ? t.primary : t.ink2)),
                const SizedBox(height: 6),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
