import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class MapScreen extends StatelessWidget {
  const MapScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.map, title: 'Map'),
              Expanded(child: Center(child: Text('Map', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        ),
      );
}
