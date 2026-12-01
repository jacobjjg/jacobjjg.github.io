import 'dart:convert';

import 'package:decimal/decimal.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uuid/uuid.dart';

import '../../core/config/settings.dart';
import '../../core/data/db.dart';
import '../../core/providers.dart';
import '../../core/util/money.dart';
import '../../core/util/text_utils.dart';

String expenseCategoryLabel(ExpenseCategory c) => switch (c) {
      ExpenseCategory.food => 'Food',
      ExpenseCategory.transport => 'Transport',
      ExpenseCategory.lodging => 'Lodging',
      ExpenseCategory.shopping => 'Shopping',
      ExpenseCategory.sights => 'Sights',
      ExpenseCategory.cashOut => 'Cash out',
      ExpenseCategory.other => 'Other',
    };

String payMethodLabel(PayMethod m) => switch (m) {
      PayMethod.cash => 'Cash',
      PayMethod.card => 'Card',
      PayMethod.ic => 'IC card',
      PayMethod.qr => 'QR',
      PayMethod.other => 'Other',
    };

/// Japan-local calendar day (YYYY-MM-DD) an expense belongs to.
String japanDayOf(DateTime at) => ymd(japanNow(at));

/// "14:20" in Japan time.
String japanTimeOf(DateTime at) {
  final j = japanNow(at);
  return '${j.hour.toString().padLeft(2, '0')}:${j.minute.toString().padLeft(2, '0')}';
}

/// A *Cash out* row is an ATM withdrawal: it moves money into the wallet and
/// is not spending, so it is left out of every "spent" total.
bool isSpend(Expense e) => e.category != ExpenseCategory.cashOut;

class ExpenseDay {
  const ExpenseDay({required this.day, required this.items, required this.spentJpy, required this.spentHomeMinor});
  final String day; // YYYY-MM-DD, Japan time
  final List<Expense> items; // newest first
  final int spentJpy;

  /// Sum of each row's stored home amount (the rate on the day it was logged).
  final int spentHomeMinor;
}

/// Groups by Japan-local day, newest day first, newest row first within a day.
List<ExpenseDay> groupExpensesByDay(Iterable<Expense> rows) {
  final sorted = rows.where((e) => e.deletedAt == null).toList()..sort((a, b) => b.spentAt.compareTo(a.spentAt));
  final byDay = <String, List<Expense>>{};
  for (final e in sorted) {
    byDay.putIfAbsent(japanDayOf(e.spentAt), () => []).add(e);
  }
  final days = byDay.keys.toList()..sort((a, b) => b.compareTo(a));
  return [
    for (final d in days)
      ExpenseDay(
        day: d,
        items: byDay[d]!,
        spentJpy: byDay[d]!.where(isSpend).fold(0, (s, e) => s + e.amountJpy),
        spentHomeMinor: byDay[d]!.where(isSpend).fold(0, (s, e) => s + e.amountHomeMinor),
      ),
  ];
}

/// EXP-04: opening cash + ATM withdrawals (*Cash out*) - things paid in cash.
int cashOnHandJpy(int openingCashJpy, Iterable<Expense> rows) {
  var cash = openingCashJpy;
  for (final e in rows) {
    if (e.deletedAt != null) continue;
    if (e.category == ExpenseCategory.cashOut) {
      cash += e.amountJpy;
    } else if (e.method == PayMethod.cash) {
      cash -= e.amountJpy;
    }
  }
  return cash;
}

/// Spending per category in yen, largest first. Categories with nothing are
/// left out; *Cash out* is never included.
List<({ExpenseCategory category, int jpy})> categoryTotals(Iterable<Expense> rows) {
  final sums = <ExpenseCategory, int>{};
  for (final e in rows) {
    if (e.deletedAt != null || !isSpend(e)) continue;
    sums[e.category] = (sums[e.category] ?? 0) + e.amountJpy;
  }
  final out = [for (final e in sums.entries) (category: e.key, jpy: e.value)]
    ..sort((a, b) => b.jpy != a.jpy ? b.jpy.compareTo(a.jpy) : a.category.index.compareTo(b.category.index));
  return out;
}

typedef TodaySpend = ({int spentJpy, int spentHomeMinor, int cashOnHandJpy});

TodaySpend todaySpendOf(Iterable<Expense> rows, {required DateTime now, required int openingCashJpy}) {
  final today = japanDayOf(now);
  var jpy = 0, home = 0;
  for (final e in rows) {
    if (e.deletedAt != null || !isSpend(e) || japanDayOf(e.spentAt) != today) continue;
    jpy += e.amountJpy;
    home += e.amountHomeMinor;
  }
  return (spentJpy: jpy, spentHomeMinor: home, cashOnHandJpy: cashOnHandJpy(openingCashJpy, rows));
}

/// The daily budget (a home-currency amount from Settings) in minor units.
int budgetMinor(double budgetHome, int decimals) {
  if (budgetHome <= 0 || budgetHome.isNaN || budgetHome.isInfinite) return 0;
  var scale = 1;
  for (var i = 0; i < decimals; i++) {
    scale *= 10;
  }
  return (budgetHome * scale).round();
}

enum BudgetLevel { none, ok, near, over }

/// EXP-03: amber from 80% of the budget, red once over it.
BudgetLevel budgetLevel(int spentMinor, int budget) {
  if (budget <= 0) return BudgetLevel.none;
  if (spentMinor > budget) return BudgetLevel.over;
  if (spentMinor * 5 >= budget * 4) return BudgetLevel.near;
  return BudgetLevel.ok;
}

String _csvCell(String raw) {
  // A leading = + - @ would be run as a formula by spreadsheet apps.
  final s = RegExp(r'^[=+\-@\t\r]').hasMatch(raw) ? "'$raw" : raw;
  return RegExp('[",\n\r]').hasMatch(s) ? '"${s.replaceAll('"', '""')}"' : s;
}

/// EXP-06. Dates and times are Japan-local; `home` is in major units.
String expensesCsv(Iterable<Expense> rows) {
  final sorted = rows.where((e) => e.deletedAt == null).toList()..sort((a, b) => a.spentAt.compareTo(b.spentAt));
  final out = StringBuffer('date,time,jpy,home,currency,rate,category,method,note\r\n');
  for (final e in sorted) {
    final meta = CurrencyMeta.of(e.homeCurrency);
    out
      ..writeAll(
        [
          japanDayOf(e.spentAt),
          japanTimeOf(e.spentAt),
          '${e.amountJpy}',
          meta.format(e.amountHomeMinor, symbolOn: false).replaceAll(',', ''),
          e.homeCurrency,
          e.fxRate,
          expenseCategoryLabel(e.category),
          payMethodLabel(e.method),
          e.note ?? '',
        ].map(_csvCell),
        ',',
      )
      ..write('\r\n');
  }
  return out.toString();
}

/// Reads and writes the `expenses` table. Deleting is soft (`deletedAt`) so
/// Undo can bring a row back.
class ExpenseRepo {
  ExpenseRepo(this._db, this._clock);
  final AppDatabase _db;
  final DateTime Function() _clock;

  static const _uuid = Uuid();

  Stream<List<Expense>> watchAll() => (_db.select(_db.expenses)
        ..where((e) => e.deletedAt.isNull())
        ..orderBy([(e) => OrderingTerm.desc(e.spentAt)]))
      .watch();

  Future<List<Expense>> all() => (_db.select(_db.expenses)
        ..where((e) => e.deletedAt.isNull())
        ..orderBy([(e) => OrderingTerm.desc(e.spentAt)]))
      .get();

  /// Logs an expense, converting at [rate] and storing that rate on the row.
  Future<String> add({
    required int amountJpy,
    required ExpenseCategory category,
    required PayMethod method,
    required Decimal rate,
    required String homeCurrency,
    String? note,
    DateTime? spentAt,
  }) async {
    final id = _uuid.v4();
    final meta = CurrencyMeta.of(homeCurrency);
    await _db.into(_db.expenses).insert(
          ExpensesCompanion.insert(
            id: id,
            amountJpy: amountJpy,
            amountHomeMinor: Fx.jpyToHomeMinor(amountJpy, rate, meta.decimals),
            homeCurrency: homeCurrency,
            fxRate: rate.toString(),
            category: category,
            method: method,
            note: Value(_clean(note)),
            spentAt: spentAt ?? _clock(),
          ),
        );
    return id;
  }

  /// EXP-07: an edit keeps the row's original rate (the home amount is
  /// recomputed with it) unless [recalculateAt] gives today's rate.
  Future<void> edit(
    Expense original, {
    required int amountJpy,
    required ExpenseCategory category,
    required PayMethod method,
    String? note,
    Decimal? recalculateAt,
    String? homeCurrency,
  }) async {
    final currency = recalculateAt == null ? original.homeCurrency : (homeCurrency ?? original.homeCurrency);
    final rate = recalculateAt ?? Decimal.tryParse(original.fxRate) ?? Decimal.zero;
    final unchanged = recalculateAt == null && amountJpy == original.amountJpy;
    await (_db.update(_db.expenses)..where((e) => e.id.equals(original.id))).write(
      ExpensesCompanion(
        amountJpy: Value(amountJpy),
        amountHomeMinor: Value(
          unchanged
              ? original.amountHomeMinor
              : Fx.jpyToHomeMinor(amountJpy, rate, CurrencyMeta.of(currency).decimals),
        ),
        homeCurrency: Value(currency),
        fxRate: Value(recalculateAt == null ? original.fxRate : rate.toString()),
        category: Value(category),
        method: Value(method),
        note: Value(_clean(note)),
      ),
    );
  }

  Future<void> softDelete(String id) => (_db.update(_db.expenses)..where((e) => e.id.equals(id)))
      .write(ExpensesCompanion(deletedAt: Value(_clock())));

  Future<void> restore(String id) => (_db.update(_db.expenses)..where((e) => e.id.equals(id)))
      .write(const ExpensesCompanion(deletedAt: Value(null)));

  static String? _clean(String? note) {
    final s = note?.trim() ?? '';
    return s.isEmpty ? null : s;
  }
}

final expenseRepoProvider =
    Provider<ExpenseRepo>((ref) => ExpenseRepo(ref.watch(dbProvider), ref.watch(clockProvider)));

/// Every expense that is not deleted, newest first.
final expensesProvider = StreamProvider<List<Expense>>((ref) => ref.watch(expenseRepoProvider).watchAll());

/// What was spent on the current Japan-local day, and the cash left, for the
/// Today screen.
final todaySpendProvider = StreamProvider<TodaySpend>((ref) {
  final clock = ref.watch(clockProvider);
  final opening = ref.watch(settingsProvider.select((s) => s.openingCashJpy));
  return ref
      .watch(expenseRepoProvider)
      .watchAll()
      .map((rows) => todaySpendOf(rows, now: clock(), openingCashJpy: opening));
});

/// Hands a CSV to the iOS share sheet. Behind a provider so tests never touch
/// the plugin.
typedef ShareCsv = Future<void> Function(String csv, String fileName);

Future<void> _shareCsvWithPlugin(String csv, String fileName) async {
  await SharePlus.instance.share(
    ShareParams(
      files: [XFile.fromData(utf8.encode(csv), mimeType: 'text/csv', name: fileName)],
      fileNameOverrides: [fileName],
      subject: 'Trip expenses',
    ),
  );
}

final shareCsvProvider = Provider<ShareCsv>((ref) => _shareCsvWithPlugin);
