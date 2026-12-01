import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tabi/core/data/db.dart';
import 'package:tabi/core/design/theme.dart';
import 'package:tabi/core/design/tokens.dart';
import 'package:tabi/core/design/widgets.dart' show PaperBackground;
import 'package:tabi/core/providers.dart';
import 'package:tabi/features/money/expenses.dart';
import 'package:tabi/features/money/expenses_screen.dart';
import 'package:tabi/features/money/fx.dart';
import 'package:tabi/features/money/money_links.dart';
import 'package:tabi/features/money/tax_free.dart';
import 'package:tabi/features/money/tax_free_screen.dart';
import 'package:tabi/features/money/yen_screen.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../support/harness.dart';
import 'money_support.dart';

// 2027-03-03 14:20 in Japan (the harness default).
final _now = DateTime.utc(2027, 3, 3, 5, 20);

List<Override> _live() => [fxClientProvider.overrideWithValue(FakeFx(liveQuote(_now)))];

/// Pumps [app] and waits for the paper grain to decode, so a golden looks
/// the same whether its test runs first or last.
Future<void> _pump(WidgetTester tester, Widget app) async {
  await tester.pumpWidget(app);
  final paper = find.byType(PaperBackground);
  if (paper.evaluate().isNotEmpty) {
    await tester.runAsync(
      () => precacheImage(const AssetImage('assets/textures/grain.png'), tester.element(paper.first)),
    );
  }
  await tester.pumpAndSettle();
}

/// Drift keeps a zero-length timer alive when a query stream is cancelled.
/// Unmounting inside the test lets the fake clock run it.
Future<void> _unmount(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pump(const Duration(milliseconds: 1));
}

Future<void> _seedExpenses(WidgetTester tester, TestEnv env) async {
  final repo = ExpenseRepo(env.db, () => env.now);
  final rate = Decimal.parse('152.0');
  Future<void> add(int jpy, ExpenseCategory c, PayMethod m, String? note, DateTime at, {String r = '152.0'}) =>
      repo.add(
        amountJpy: jpy,
        category: c,
        method: m,
        rate: r == '152.0' ? rate : Decimal.parse(r),
        homeCurrency: 'USD',
        note: note,
        spentAt: at,
      );
  await tester.runAsync(() async {
    await add(1200, ExpenseCategory.food, PayMethod.cash, 'Ramen lunch', DateTime.utc(2027, 3, 3, 3, 5));
    await add(2000, ExpenseCategory.transport, PayMethod.ic, 'Suica top-up', DateTime.utc(2027, 3, 3, 1, 40));
    await add(10000, ExpenseCategory.cashOut, PayMethod.card, '7-Eleven ATM', DateTime.utc(2027, 3, 3, 0, 15));
    await add(3800, ExpenseCategory.sights, PayMethod.card, null, DateTime.utc(2027, 3, 3, 4, 30));
    await add(
      14000,
      ExpenseCategory.lodging,
      PayMethod.card,
      'Ryokan, one night',
      DateTime.utc(2027, 3, 2, 6, 0),
      r: '150.4',
    );
    await add(
      2640,
      ExpenseCategory.shopping,
      PayMethod.qr,
      'Tenugui towels',
      DateTime.utc(2027, 3, 2, 8, 20),
      r: '150.4',
    );
    await add(480, ExpenseCategory.food, PayMethod.cash, 'Coffee', DateTime.utc(2027, 3, 2, 1, 0), r: '150.4');
  });
}

Future<void> _seedReceipts(WidgetTester tester, TestEnv env) async {
  final repo = TaxFreeRepo(env.db, () => env.now);
  await tester.runAsync(() async {
    await repo.add(shop: 'Bic Camera Shinjuku', amountExTaxJpy: 12800, purchaseDate: '2027-02-20');
    await repo.add(shop: 'Don Quijote Shibuya', amountExTaxJpy: 3400, purchaseDate: '2027-03-02');
    await repo.add(shop: 'Uniqlo Ginza', amountExTaxJpy: 9900, purchaseDate: '2026-12-10');
  });
}

void main() {
  group('YenScreen', () {
    for (final dark in [false, true]) {
      testWidgets('converter ${dark ? 'dark' : 'light'}', (tester) async {
        await phoneSurface(tester);
        final env = await TestEnv.create(settings: {'cardFeePercent': 3.0});
        await _pump(
          tester,
          env.app(
            const Scaffold(body: YenScreen(initialAmount: 1980)),
            dark: dark,
            extra: _live(),
          ),
        );
        expect(find.text('1,980'), findsOneWidget);
        expect(find.text('13.03'), findsOneWidget);
        expect(find.text('\$13.42 with 3% card fee'), findsOneWidget);
        expect(find.text('live'), findsOneWidget);
        expect(find.textContaining('1 USD = ¥152.00 · Frankfurter · 3 Mar'), findsOneWidget);
        await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/yen_${dark ? 'dark' : 'light'}.png'));
      });
    }

    testWidgets('converter at text scale 1.5', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await _pump(
        tester,
        env.app(const Scaffold(body: YenScreen(initialAmount: 12800)), textScale: 1.5, extra: _live()),
      );
      await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/yen_scale15.png'));
    });

    testWidgets('keypad: 千/万 terms, tax from the pack, swap', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await _pump(tester, env.app(const Scaffold(body: YenScreen()), extra: _live()));
      expect(find.text('—'), findsOneWidget);

      // Keys are at least 60 logical pixels tall.
      for (final label in ['7', '0', 'Thousand', 'Log expense', 'Decimal point']) {
        expect(tester.getSize(find.bySemanticsLabel(label)).height, greaterThanOrEqualTo(60), reason: label);
      }

      Future<void> tap(String label) async {
        await tester.tap(find.bySemanticsLabel(label));
        await tester.pump();
      }

      await tap('3');
      await tap('Ten thousand');
      await tap('5');
      await tap('Thousand');
      expect(find.text('3万 5千'), findsOneWidget);
      expect(find.text('35,000'), findsOneWidget);
      expect(find.text('230.26'), findsOneWidget);

      await tester.longPress(find.bySemanticsLabel('Backspace. Long press to clear.'));
      await tester.pump();
      expect(find.text('—'), findsOneWidget);

      for (final d in ['1', '8', '00']) {
        await tap(d);
      }
      // Labels are built from the pack's rates (0.10 and 0.08).
      await tester.tap(find.text('+10%'));
      await tester.pump();
      expect(find.text('¥1,800 → ¥1,980 with 10% tax'), findsOneWidget);
      expect(find.text('13.03'), findsOneWidget);
      await tester.tap(find.text('+8%'));
      await tester.pump();
      expect(find.text('¥1,800 → ¥1,944 with 8% tax'), findsOneWidget);
      expect(find.text('12.79'), findsOneWidget);
      expect(find.textContaining('This rate may change'), findsOneWidget);
      await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/yen_tax_reduced.png'));

      await tester.tap(find.text('Included'));
      await tester.pump();
      // Each preset also appears in the rule-of-thumb strip: the chip is first.
      await tester.tap(find.text('¥5,000').first);
      await tester.pump();
      expect(find.text('5,000'), findsOneWidget);
      await tester.longPress(find.text('¥1,000').first);
      await tester.pump();
      expect(find.text('6,000'), findsOneWidget);

      await tester.longPress(find.bySemanticsLabel('Backspace. Long press to clear.'));
      await tester.pump();
      for (final d in ['1', '9', '8', '0']) {
        await tap(d);
      }
      await tap('Swap currencies');
      expect(find.text('13.03'), findsOneWidget);
      expect(find.text('1,981'), findsOneWidget);
      await tap('Decimal point'); // already has one
      expect(find.text('13.03'), findsOneWidget);
      await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/yen_swapped.png'));
    });

    testWidgets('no rate yet: built-in rate, flagged approximate, still converts offline', (tester) async {
      await phoneSurface(tester, size: const Size(390, 700));
      final env = await TestEnv.create();
      await _pump(
        tester,
        env.app(
          const Scaffold(body: YenScreen(initialAmount: 10000)),
          extra: [fxClientProvider.overrideWithValue(FakeFx(null)), isOnlineProvider.overrideWithValue(false)],
        ),
      );
      expect(find.text('65.79'), findsOneWidget);
      expect(find.text('approximate'), findsOneWidget);
      await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/yen_compact_approximate.png'));
    });

    testWidgets('real clients with every source failing: settles on the built-in rate', (tester) async {
      // No fx override: under flutter_test every HTTP request answers 400, so
      // this walks Frankfurter -> jsDelivr -> mirror and must leave no timers.
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await _pump(tester, env.app(const Scaffold(body: YenScreen(initialAmount: 10000))));
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.text('65.79'), findsOneWidget);
      expect(find.text('approximate'), findsOneWidget);
      expect(await env.db.select(env.db.fxRates).get(), isEmpty);
    });

    testWidgets('the info button shows the pack\'s rates and its pending-change note', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await _pump(tester, env.app(const Scaffold(body: YenScreen()), extra: _live()));
      await tester.tap(find.bySemanticsLabel('About these tax rates'));
      await tester.pumpAndSettle();
      final rates = env.pack.taxFree.rates;
      final pending = rates.firstWhere((r) => r.pendingNote != null);
      expect(find.text(pending.pendingNote!), findsOneWidget);
      for (final r in rates) {
        expect(find.textContaining(r.applies), findsOneWidget);
      }
      expect(find.text('Rates as of 1 Dec 2026.'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/yen_tax_info.png'));
    });

    testWidgets('offline with an old cached rate shows its age', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await tester.runAsync(
        () => env.db
            .into(env.db.fxRates)
            .insert(
              FxRatesCompanion.insert(
                base: 'USD',
                quote: 'JPY',
                rate: '150',
                asOf: '2027-02-28',
                fetchedAt: _now.subtract(const Duration(hours: 51)),
                source: FxSource.frankfurter,
              ),
            ),
      );
      await _pump(
        tester,
        env.app(
          const Scaffold(body: YenScreen(initialAmount: 3000)),
          extra: [fxClientProvider.overrideWithValue(FakeFx(null)), isOnlineProvider.overrideWithValue(false)],
        ),
      );
      expect(find.text('20.00'), findsOneWidget);
      expect(find.text('offline · 2 d'), findsOneWidget);
      expect(find.textContaining('1 USD = ¥150.00 · Frankfurter · 28 Feb'), findsOneWidget);
    });

    testWidgets('buttons go to Price Lens, Tax-free and Expenses; the tick opens the sheet', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      final router = GoRouter(
        initialLocation: '/yen',
        routes: [
          GoRoute(
            path: '/yen',
            builder: (_, _) => const Scaffold(body: YenScreen(initialAmount: 1980)),
          ),
          GoRoute(
            path: '/lens',
            builder: (_, s) => Scaffold(body: Text('lens ${s.uri.queryParameters['mode']}')),
          ),
          GoRoute(
            path: '/tax-free',
            builder: (_, _) => const Scaffold(body: Text('tax-free route')),
          ),
          GoRoute(
            path: '/expenses',
            builder: (_, _) => const Scaffold(body: Text('expenses route')),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: env.overrides(_live()),
          retry: (_, _) => null,
          child: MaterialApp.router(theme: buildTabiTheme(TabiTokens.day), routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.bySemanticsLabel('Tax-free'));
      await tester.pumpAndSettle();
      expect(find.text('tax-free route'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();

      await tester.tap(find.bySemanticsLabel('Expenses'));
      await tester.pumpAndSettle();
      expect(find.text('expenses route'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();

      await tester.tap(find.bySemanticsLabel('Price Lens'));
      await tester.pumpAndSettle();
      expect(find.text('lens prices'), findsOneWidget);
      router.go('/yen');
      await tester.pumpAndSettle();

      await tester.tap(find.bySemanticsLabel('Log expense'));
      await tester.pumpAndSettle();
      expect(find.text('Log expense'), findsOneWidget);
      expect(find.text('1,980'), findsNWidgets(2)); // converter + sheet field
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      final saved = await env.db.select(env.db.expenses).getSingle();
      expect(
        (saved.amountJpy, saved.amountHomeMinor, saved.category, saved.method),
        (1980, 1303, ExpenseCategory.food, PayMethod.cash),
      );
    });
  });

  group('add-expense sheet', () {
    for (final dark in [false, true]) {
      testWidgets('quick add ${dark ? 'dark' : 'light'}', (tester) async {
        await phoneSurface(tester);
        final env = await TestEnv.create();
        await _pump(
          tester,
          env.app(
            Scaffold(
              body: Builder(
                builder: (context) => Center(
                  child: TextButton(
                    onPressed: () => showAddExpenseSheet(context, amountJpy: 1980, note: 'Lunch set'),
                    child: const Text('open'),
                  ),
                ),
              ),
            ),
            dark: dark,
            extra: _live(),
          ),
        );
        await tester.tap(find.text('open'));
        await tester.pumpAndSettle();
        expect(find.text('\$13.03 at 1 USD = ¥152.00'), findsOneWidget);
        await tester.tap(find.text('Shopping'));
        await tester.tap(find.text('Card'));
        await tester.pumpAndSettle();
        await expectLater(
          find.byType(MaterialApp),
          matchesGoldenFile('goldens/add_expense_${dark ? 'dark' : 'light'}.png'),
        );
        await tester.tap(find.text('Save'));
        await tester.pumpAndSettle();
        expect(find.text('Log expense'), findsNothing);
        final saved = await env.db.select(env.db.expenses).getSingle();
        expect(
          (saved.amountJpy, saved.amountHomeMinor, saved.fxRate, saved.category, saved.method, saved.note),
          (1980, 1303, '152', ExpenseCategory.shopping, PayMethod.card, 'Lunch set'),
        );
      });
    }

    testWidgets('needs an amount before it saves', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create();
      await _pump(
        tester,
        env.app(
          Scaffold(
            body: Builder(
              builder: (context) =>
                  TextButton(onPressed: () => showAddExpenseSheet(context), child: const Text('open')),
            ),
          ),
          extra: _live(),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(find.text('Enter the amount in yen.'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, '12800');
      await tester.pumpAndSettle();
      expect(find.text('12,800'), findsOneWidget);
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect((await env.db.select(env.db.expenses).getSingle()).amountJpy, 12800);
    });
  });

  group('ExpensesScreen', () {
    for (final dark in [false, true]) {
      testWidgets('with sample rows ${dark ? 'dark' : 'light'}', (tester) async {
        await phoneSurface(tester);
        final env = await TestEnv.create(settings: {'dailyBudgetHome': 60.0, 'openingCashJpy': 30000});
        await _seedExpenses(tester, env);
        await _pump(tester, env.app(const ExpensesScreen(), dark: dark, extra: _live()));
        // Today: 1,200 + 2,000 + 3,800 (the ATM withdrawal is not spending).
        expect(find.text('¥7,000'), findsOneWidget);
        expect(find.text('\$46.05 of \$60.00 daily budget'), findsOneWidget);
        // 30,000 + 10,000 - 1,200 - 480.
        expect(find.text('¥38,320'), findsOneWidget);
        await expectLater(
          find.byType(ExpensesScreen),
          matchesGoldenFile('goldens/expenses_${dark ? 'dark' : 'light'}.png'),
        );
        await tester.drag(find.byType(ListView), const Offset(0, -420));
        await tester.pumpAndSettle();
        await expectLater(
          find.byType(ExpensesScreen),
          matchesGoldenFile('goldens/expenses_list_${dark ? 'dark' : 'light'}.png'),
        );
        await _unmount(tester);
      });
    }

    testWidgets('empty state at text scale 1.5', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: {'dailyBudgetHome': 40.0});
      await _pump(tester, env.app(const ExpensesScreen(), textScale: 1.5, extra: _live()));
      expect(find.text('Nothing logged yet'), findsOneWidget);
      await expectLater(find.byType(ExpensesScreen), matchesGoldenFile('goldens/expenses_empty_scale15.png'));
      await _unmount(tester);
    });

    testWidgets('rows at text scale 1.5, over budget', (tester) async {
      await phoneSurface(tester);
      final env = await TestEnv.create(settings: {'dailyBudgetHome': 40.0});
      await _seedExpenses(tester, env);
      await _pump(tester, env.app(const ExpensesScreen(), textScale: 1.5, extra: _live()));
      expect(find.textContaining('over'), findsOneWidget);
      await expectLater(find.byType(ExpensesScreen), matchesGoldenFile('goldens/expenses_scale15.png'));
      await tester.drag(find.byType(ListView), const Offset(0, -700));
      await tester.pumpAndSettle();
      expect(find.text('Ramen lunch'), findsOneWidget);
      await expectLater(find.byType(ExpensesScreen), matchesGoldenFile('goldens/expenses_list_scale15.png'));
      await _unmount(tester);
    });

    testWidgets('swipe deletes with Undo, tap edits, export shares a CSV', (tester) async {
      await phoneSurface(tester, size: const Size(390, 1500));
      final env = await TestEnv.create();
      await _seedExpenses(tester, env);
      final shared = <(String, String)>[];
      await _pump(
        tester,
        env.app(
          const ExpensesScreen(),
          extra: [..._live(), shareCsvProvider.overrideWithValue((csv, name) async => shared.add((csv, name)))],
        ),
      );

      await tester.drag(find.text('Coffee'), const Offset(-360, 0));
      await tester.pumpAndSettle();
      expect(find.text('Coffee'), findsNothing);
      expect(find.text('Deleted ¥480 · Food'), findsOneWidget);
      var rows = await env.db.select(env.db.expenses).get();
      expect(rows.where((e) => e.deletedAt != null).single.note, 'Coffee');
      await tester.tap(find.text('Undo'));
      await tester.pumpAndSettle();
      expect(find.text('Coffee'), findsOneWidget);
      rows = await env.db.select(env.db.expenses).get();
      expect(rows.where((e) => e.deletedAt != null), isEmpty);

      await tester.tap(find.text('Ryokan, one night'));
      await tester.pumpAndSettle();
      expect(find.text('Edit expense'), findsOneWidget);
      // The row keeps the rate it was logged at (150.4), not today's 152.
      expect(find.text('\$93.09 at 1 USD = ¥150.40'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, '15000');
      await tester.pumpAndSettle();
      expect(find.text('\$99.73 at 1 USD = ¥150.40'), findsOneWidget);
      await tester.tap(find.text('Save changes'));
      await tester.pumpAndSettle();
      final edited = (await env.db.select(env.db.expenses).get()).firstWhere((e) => e.note == 'Ryokan, one night');
      expect((edited.amountJpy, edited.amountHomeMinor, edited.fxRate), (15000, 9973, '150.4'));

      await tester.tap(find.bySemanticsLabel('Export as CSV'));
      await tester.pumpAndSettle();
      expect(shared.single.$2, 'expenses-2027-03-03.csv');
      expect(shared.single.$1.split('\r\n').first, 'date,time,jpy,home,currency,rate,category,method,note');
      expect(shared.single.$1, contains('2027-03-02,15:00,15000,99.73,USD,150.4,Lodging,Card,"Ryokan, one night"'));
      await _unmount(tester);
    });
  });

  group('TaxFreeScreen', () {
    for (final dark in [false, true]) {
      testWidgets('explainer and receipts ${dark ? 'dark' : 'light'}', (tester) async {
        await phoneSurface(tester);
        final env = await TestEnv.create();
        await _seedReceipts(tester, env);
        await _pump(tester, env.app(const TaxFreeScreen(), dark: dark));
        expect(find.text(env.pack.taxFree.headline), findsOneWidget);
        expect(find.text('¥5,000 excluding tax'), findsOneWidget);
        expect(find.text('90 days after the purchase date'), findsOneWidget);
        expect(find.text('Rules as of 1 Dec 2026'), findsOneWidget);
        await expectLater(
          find.byType(TaxFreeScreen),
          matchesGoldenFile('goldens/tax_free_${dark ? 'dark' : 'light'}.png'),
        );
        await tester.scrollUntilVisible(find.text('Official sources'), 300, scrollable: find.byType(Scrollable).first);
        await tester.pumpAndSettle();
        expect(find.text('Needs ¥1,600 more'), findsOneWidget);
        expect(find.text('Customs step by 21 May 2027'), findsOneWidget);
        expect(find.text('7 days left'), findsOneWidget);
        await expectLater(
          find.byType(TaxFreeScreen),
          matchesGoldenFile('goldens/tax_free_receipts_${dark ? 'dark' : 'light'}.png'),
        );
        await _unmount(tester);
      });
    }

    testWidgets('every step and source in the pack is shown; text scale 1.5 fits', (tester) async {
      await phoneSurface(tester, size: const Size(390, 5000));
      final env = await TestEnv.create();
      await _seedReceipts(tester, env);
      await _pump(tester, env.app(const TaxFreeScreen(), textScale: 1.5));
      final info = env.pack.taxFree;
      for (final s in [...info.steps, ...info.sources, info.receiptRule, info.shopMarker]) {
        expect(find.text(s), findsOneWidget, reason: s);
      }
      await _unmount(tester);
    });

    testWidgets('add a receipt, then remove it with Undo', (tester) async {
      await phoneSurface(tester, size: const Size(390, 1800));
      final env = await TestEnv.create();
      await _pump(tester, env.app(const TaxFreeScreen()));
      await tester.tap(find.text('Add receipt'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save receipt'));
      await tester.pumpAndSettle();
      expect(find.text('Enter the shop name.'), findsOneWidget);
      await tester.enterText(find.byType(TextField).at(0), 'Loft Shibuya');
      await tester.enterText(find.byType(TextField).at(1), '4200');
      await tester.pumpAndSettle();
      expect(find.text('Needs ¥800 more'), findsOneWidget);
      expect(find.text('Bought Wed 3 Mar 2027'), findsOneWidget);
      expect(find.text('Customs step by 1 Jun 2027.'), findsOneWidget);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/tax_free_add_receipt.png'));
      await tester.tap(find.text('Save receipt'));
      await tester.pumpAndSettle();
      final row = await env.db.select(env.db.taxFreeReceipts).getSingle();
      expect((row.shop, row.amountExTaxJpy, row.purchaseDate), ('Loft Shibuya', 4200, '2027-03-03'));
      expect(find.text('Loft Shibuya'), findsOneWidget);
      expect(find.text('90 days left'), findsOneWidget);

      await tester.tap(find.bySemanticsLabel('Remove the Loft Shibuya receipt'));
      await tester.pumpAndSettle();
      expect(await env.db.select(env.db.taxFreeReceipts).get(), isEmpty);
      await tester.tap(find.text('Undo'));
      await tester.pumpAndSettle();
      expect((await env.db.select(env.db.taxFreeReceipts).getSingle()).shop, 'Loft Shibuya');
      await _unmount(tester);
    });
  });
}
