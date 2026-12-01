import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart';
import 'add_expense_sheet.dart';

// What other features need from Money, in one import.
export 'expenses.dart' show TodaySpend, todaySpendProvider;
export 'fx.dart' show FxQuote, currentFxProvider, fxQuoteProvider;

/// Opens the quick "log an expense" sheet, optionally with an amount in yen.
Future<void> showAddExpenseSheet(BuildContext context, {int? amountJpy, String? note}) =>
    _showExpenseSheet(context, ExpenseSheet(amountJpy: amountJpy, note: note));

/// Opens the same sheet to change or delete a logged expense.
Future<void> showEditExpenseSheet(BuildContext context, Expense expense) =>
    _showExpenseSheet(context, ExpenseSheet(existing: expense));

Future<void> _showExpenseSheet(BuildContext context, Widget sheet) =>
    showModalBottomSheet<void>(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => sheet);
