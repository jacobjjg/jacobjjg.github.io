import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class ItineraryScreen extends StatelessWidget {
  const ItineraryScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: Scaffold(backgroundColor: Colors.transparent, body: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.today, title: 'Itinerary'),
              Expanded(child: Center(child: Text('Itinerary', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        )),
      );
}
