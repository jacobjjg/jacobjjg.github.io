import 'package:decimal/decimal.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/util/failure.dart';
import 'package:tabi/features/money/fx.dart';

/// A scripted [FxClient]: answers with [quote], or throws when it is null.
class FakeFx implements FxClient {
  FakeFx(this.quote, {this.failure = const OfflineFailure()});
  FxQuote? quote;
  final AppFailure failure;
  int calls = 0;
  final asked = <String>[];

  @override
  Future<FxQuote> fetch(String home) async {
    calls++;
    asked.add(home);
    final q = quote;
    if (q == null) throw failure;
    return q;
  }
}

FxQuote liveQuote(DateTime now, {String rate = '152.0', String source = FxSource.frankfurter}) => FxQuote(
      rate: Decimal.parse(rate),
      asOf: '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}',
      source: source,
      fetchedAt: now,
    );

Expense expense({
  required String id,
  required int jpy,
  required DateTime at,
  ExpenseCategory category = ExpenseCategory.food,
  PayMethod method = PayMethod.cash,
  int? homeMinor,
  String rate = '152.0',
  String? note,
  DateTime? deletedAt,
}) =>
    Expense(
      id: id,
      amountJpy: jpy,
      amountHomeMinor: homeMinor ?? (jpy * 100 / 152).round(),
      homeCurrency: 'USD',
      fxRate: rate,
      category: category,
      method: method,
      note: note,
      spentAt: at,
      deletedAt: deletedAt,
    );
