import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class LensScreen extends StatelessWidget {
  const LensScreen({this.initialMode, super.key});
  final String? initialMode;
  @override
  Widget build(BuildContext context) => PaperBackground(
        child: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.lens, title: 'Lens'),
              Expanded(child: Center(child: Text('Lens', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        ),
      );
}
