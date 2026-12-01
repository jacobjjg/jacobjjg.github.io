import 'package:material_ui/material_ui.dart';

import '../../core/design/widgets.dart';

class ExpensesScreen extends StatelessWidget {
  const ExpensesScreen({super.key});

  @override
  Widget build(BuildContext context) => PaperBackground(
        child: Scaffold(backgroundColor: Colors.transparent, body: SafeArea(
          child: Column(
            children: [
              const ScreenHeader(section: TabiSection.yen, title: 'Expenses'),
              Expanded(child: Center(child: Text('Expenses', style: TabiText.secondary(context.tokens)))),
            ],
          ),
        )),
      );
}
