import 'package:material_ui/material_ui.dart';

/// Place and direction chips shown under a Talk bubble. Filled in by the Connector.
class BubbleSuggestions extends StatelessWidget {
  const BubbleSuggestions({required this.bubbleId, super.key});
  final String bubbleId;

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
