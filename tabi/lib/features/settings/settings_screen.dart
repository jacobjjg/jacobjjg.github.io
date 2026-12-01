import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: Scaffold(backgroundColor: Colors.transparent, body: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.today, title: 'Settings'),
              Expanded(child: Center(child: Text('Settings', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        )),
      );
}
