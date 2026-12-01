import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: Scaffold(backgroundColor: Colors.transparent, body: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.today, title: 'Welcome'),
              Expanded(child: Center(child: Text('Welcome', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        )),
      );
}
