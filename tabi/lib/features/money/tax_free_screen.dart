import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class TaxFreeScreen extends StatelessWidget {
  const TaxFreeScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: Scaffold(backgroundColor: Colors.transparent, body: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.yen, title: 'Tax-free'),
              Expanded(child: Center(child: Text('Tax-free', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        )),
      );
}
