import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/features/money/expenses.dart';

import '../support/harness.dart';
import 'money_support.dart';

// 2027-03-03 14:20 in Japan.
final _now = DateTime.utc(2027, 3, 3, 5, 20);

void main() {
  final rows = [
    expense(id: 'a', jpy: 1200, at: DateTime.utc(2027, 3, 3, 3), homeMinor: 789, note: 'Ramen'),
    expense(
      id: 'b',
      jpy: 2000,
      at: DateTime.utc(2027, 3, 3, 1),
      category: ExpenseCategory.transport,
      method: PayMethod.card,
      homeMinor: 1316,
    ),
    expense(
      id: 'c',
      jpy: 10000,
      at: DateTime.utc(2027, 3, 3, 0, 30),
      category: ExpenseCategory.cashOut,
      method: PayMethod.card,
      homeMinor: 6579,
    ),
    // 2027-03-02 23:30 UTC is already 3 March in Japan.
    expense(id: 'd', jpy: 480, at: DateTime.utc(2027, 3, 2, 23, 30), method: PayMethod.ic, homeMinor: 316),
    // 14:59 UTC on 2 March is 23:59 on 2 March in Japan.
    expense(
      id: 'e',
      jpy: 14000,
      at: DateTime.utc(2027, 3, 2, 14, 59),
      category: ExpenseCategory.lodging,
      method: PayMethod.card,
      homeMinor: 9459,
      rate: '148.0',
    ),
    expense(id: 'f', jpy: 900, at: DateTime.utc(2027, 3, 2, 4), homeMinor: 608, rate: '148.0'),
    expense(id: 'x', jpy: 99999, at: DateTime.utc(2027, 3, 3, 2), deletedAt: _now),
  ];

  test('groups by Japan-local day with totals at each row\'s stored rate', () {
    final days = groupExpensesByDay(rows);
    expect([for (final d in days) d.day], ['2027-03-03', '2027-03-02']);
    expect([for (final e in days[0].items) e.id], ['a', 'b', 'c', 'd']);
    expect([for (final e in days[1].items) e.id], ['e', 'f']);
    // Cash out and deleted rows are not spending.
    expect(days[0].spentJpy, 1200 + 2000 + 480);
    expect(days[0].spentHomeMinor, 789 + 1316 + 316);
    expect(days[1].spentJpy, 14900);
    expect(days[1].spentHomeMinor, 9459 + 608);
    expect(groupExpensesByDay(const []), isEmpty);
  });

  test('cash on hand = opening + cash out - cash spends', () {
    // 30,000 + 10,000 (ATM) - 1,200 - 900 (cash). Card, IC and deleted rows do not count.
    expect(cashOnHandJpy(30000, rows), 37900);
    expect(cashOnHandJpy(0, const []), 0);
    expect(cashOnHandJpy(1000, [expense(id: 'z', jpy: 2500, at: _now)]), -1500);
  });

  test('today\'s spend for the Today screen', () {
    final t = todaySpendOf(rows, now: _now, openingCashJpy: 30000);
    expect(t.spentJpy, 3680);
    expect(t.spentHomeMinor, 2421);
    expect(t.cashOnHandJpy, 37900);
    // Just after midnight in Japan the day starts empty.
    final next = todaySpendOf(rows, now: DateTime.utc(2027, 3, 3, 15, 1), openingCashJpy: 30000);
    expect((next.spentJpy, next.spentHomeMinor), (0, 0));
    expect(next.cashOnHandJpy, 37900);
  });

  test('category totals, largest first, without cash out', () {
    final totals = categoryTotals(rows);
    expect(
      [for (final t in totals) (t.category, t.jpy)],
      [(ExpenseCategory.lodging, 14000), (ExpenseCategory.food, 2580), (ExpenseCategory.transport, 2000)],
    );
  });

  test('budget: amber from 80%, red when over', () {
    expect(budgetMinor(60, 2), 6000);
    expect(budgetMinor(19.99, 2), 1999);
    expect(budgetMinor(5000, 0), 5000);
    expect(budgetMinor(0, 2), 0);
    expect(budgetMinor(-4, 2), 0);
    expect(budgetLevel(100, 0), BudgetLevel.none);
    expect(budgetLevel(4799, 6000), BudgetLevel.ok);
    expect(budgetLevel(4800, 6000), BudgetLevel.near);
    expect(budgetLevel(6000, 6000), BudgetLevel.near);
    expect(budgetLevel(6001, 6000), BudgetLevel.over);
  });

  test('CSV export', () {
    final csv = expensesCsv([
      ...rows,
      expense(id: 'q', jpy: 150000, at: DateTime.utc(2027, 3, 4, 2), homeMinor: 98684, note: 'Camera, "used"\nBic'),
      expense(id: 'r', jpy: 300, at: DateTime.utc(2027, 3, 4, 3), homeMinor: 197, note: '=SUM(A1)'),
    ]);
    final lines = csv.split('\r\n');
    expect(lines.first, 'date,time,jpy,home,currency,rate,category,method,note');
    // Oldest first, Japan-local date and time, deleted rows left out.
    expect(lines[1], '2027-03-02,13:00,900,6.08,USD,148.0,Food,Cash,');
    expect(lines[2], '2027-03-02,23:59,14000,94.59,USD,148.0,Lodging,Card,');
    expect(lines[3], '2027-03-03,08:30,480,3.16,USD,152.0,Food,IC card,');
    expect(lines[4], '2027-03-03,09:30,10000,65.79,USD,152.0,Cash out,Card,');
    expect(csv, contains('2027-03-03,12:00,1200,7.89,USD,152.0,Food,Cash,Ramen\r\n'));
    expect(csv, contains('2027-03-04,11:00,150000,986.84,USD,152.0,Food,Cash,"Camera, ""used""\nBic"\r\n'));
    expect(csv, contains(",'=SUM(A1)\r\n"));
    expect(csv, isNot(contains('99999')));
    expect(csv.endsWith('\r\n'), isTrue);
  });

  group('ExpenseRepo', () {
    final rate = Decimal.parse('152.0');

    test('add stores the rate and the converted amount', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      final repo = ExpenseRepo(env.db, () => env.now);
      await repo.add(
        amountJpy: 1980,
        category: ExpenseCategory.food,
        method: PayMethod.cash,
        rate: rate,
        homeCurrency: 'USD',
        note: '  Lunch ',
      );
      final e = (await repo.all()).single;
      expect((e.amountJpy, e.amountHomeMinor, e.fxRate, e.homeCurrency), (1980, 1303, '152', 'USD'));
      expect(e.note, 'Lunch');
      expect(japanDayOf(e.spentAt), '2027-03-03');
      expect(japanTimeOf(e.spentAt), '14:20');
    });

    test('EXP-07: an edit keeps the original rate unless recalculated', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      final repo = ExpenseRepo(env.db, () => env.now);
      await repo.add(
        amountJpy: 1980,
        category: ExpenseCategory.food,
        method: PayMethod.cash,
        rate: rate,
        homeCurrency: 'USD',
      );
      var e = (await repo.all()).single;

      // Category only: nothing about the money changes.
      await repo.edit(e, amountJpy: 1980, category: ExpenseCategory.shopping, method: PayMethod.card, note: 'Gift');
      e = (await repo.all()).single;
      expect((e.category, e.method, e.note), (ExpenseCategory.shopping, PayMethod.card, 'Gift'));
      expect((e.amountHomeMinor, e.fxRate), (1303, '152'));

      // New amount: converted at the stored rate, not today's.
      await repo.edit(e, amountJpy: 10000, category: e.category, method: e.method, note: e.note);
      e = (await repo.all()).single;
      expect((e.amountJpy, e.amountHomeMinor, e.fxRate), (10000, 6579, '152'));

      // "Recalculate at today's rate".
      await repo.edit(
        e,
        amountJpy: 10000,
        category: e.category,
        method: e.method,
        recalculateAt: Decimal.parse('160'),
        homeCurrency: 'USD',
      );
      e = (await repo.all()).single;
      expect((e.amountHomeMinor, e.fxRate, e.note), (6250, '160', null));
    });

    test('delete is soft and can be undone', () async {
      final env = await TestEnv.create(now: _now);
      addTearDown(env.dispose);
      final repo = ExpenseRepo(env.db, () => env.now);
      final id = await repo.add(
        amountJpy: 500,
        category: ExpenseCategory.food,
        method: PayMethod.cash,
        rate: rate,
        homeCurrency: 'USD',
      );
      await repo.softDelete(id);
      expect(await repo.all(), isEmpty);
      final raw = await env.db.select(env.db.expenses).getSingle();
      expect(raw.deletedAt, isNotNull);
      await repo.restore(id);
      expect((await repo.all()).single.id, id);
    });

    test('todaySpendProvider follows the table', () async {
      final env = await TestEnv.create(settings: {'openingCashJpy': 20000}, now: _now);
      addTearDown(env.dispose);
      final c = env.container();
      final seen = <TodaySpend>[];
      c.listen(todaySpendProvider, (_, next) {
        if (next.hasValue) seen.add(next.requireValue);
      }, fireImmediately: true);
      final repo = c.read(expenseRepoProvider);
      await c.read(todaySpendProvider.future);
      await repo.add(
        amountJpy: 1980,
        category: ExpenseCategory.food,
        method: PayMethod.cash,
        rate: rate,
        homeCurrency: 'USD',
      );
      await repo.add(
        amountJpy: 10000,
        category: ExpenseCategory.cashOut,
        method: PayMethod.card,
        rate: rate,
        homeCurrency: 'USD',
      );
      await repo.add(
        amountJpy: 700,
        category: ExpenseCategory.food,
        method: PayMethod.card,
        rate: rate,
        homeCurrency: 'USD',
        spentAt: _now.subtract(const Duration(days: 1)),
      );
      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(seen.first, (spentJpy: 0, spentHomeMinor: 0, cashOnHandJpy: 20000));
      expect(seen.last, (spentJpy: 1980, spentHomeMinor: 1303, cashOnHandJpy: 28020));
    });
  });
}
