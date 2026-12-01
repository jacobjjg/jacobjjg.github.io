import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class YenScreen extends StatelessWidget {
  const YenScreen({this.initialAmount, super.key});
  final int? initialAmount;
  @override
  Widget build(BuildContext context) => PaperBackground(
        child: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.yen, title: 'Yen'),
              Expanded(child: Center(child: Text('Yen', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        ),
      );
}
