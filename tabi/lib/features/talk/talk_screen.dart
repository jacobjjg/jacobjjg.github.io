import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class TalkScreen extends StatelessWidget {
  const TalkScreen({this.initialContext, this.destinationPlaceId, super.key});
  final String? initialContext;
  final String? destinationPlaceId;
  @override
  Widget build(BuildContext context) => PaperBackground(
        child: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.talk, title: 'Talk'),
              Expanded(child: Center(child: Text('Talk', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        ),
      );
}
