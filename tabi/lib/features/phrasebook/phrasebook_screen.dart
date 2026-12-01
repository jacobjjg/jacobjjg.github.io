import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class PhrasebookScreen extends StatelessWidget {
  const PhrasebookScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: Scaffold(backgroundColor: Colors.transparent, body: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.talk, title: 'Phrasebook'),
              Expanded(child: Center(child: Text('Phrasebook', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        )),
      );
}
