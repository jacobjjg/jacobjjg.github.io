import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class TodayScreen extends StatelessWidget {
  const TodayScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.today, title: 'Today'),
              Expanded(child: Center(child: Text('Today', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        ),
      );
}
