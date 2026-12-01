import 'package:flutter_test/flutter_test.dart';
import 'package:tabi/core/destination/pack.dart';
import 'package:tabi/features/money/tax_free.dart';

import '../support/harness.dart';

void main() {
  late TaxFreeInfo info;
  setUpAll(() async => info = (await loadTestPack()).taxFree);

  // 2027-03-03 14:20 in Japan.
  final now = DateTime.utc(2027, 3, 3, 5, 20);
  ReceiptStatus status(int amount, String date, {DateTime? at}) =>
      receiptStatus(amountExTaxJpy: amount, purchaseDate: date, info: info, now: at ?? now);

  test('the numbers come from the pack', () {
    expect(info.minimumExTaxJpy, 5000);
    expect(info.deadlineDays, 90);
    expect(info.steps, hasLength(6));
    expect(info.rateOf('standard'), '0.1');
    expect(info.rateOf('reduced_food'), '0.08');
  });

  test('eligibility: the minimum is on the amount excluding tax', () {
    expect(status(5000, '2027-03-01').eligible, isTrue);
    expect(status(5000, '2027-03-01').shortfallJpy, 0);
    final short = status(4999, '2027-03-01');
    expect(short.eligible, isFalse);
    expect(short.shortfallJpy, 1);
    expect(status(3400, '2027-03-01').shortfallJpy, 1600);
    expect(status(250000, '2027-03-01').eligible, isTrue);
  });

  test('deadline = purchase date + deadlineDays', () {
    // The pack's own example: bought 1 Nov 2026, last day 30 Jan 2027.
    expect(status(8000, '2026-11-01').deadline, '2027-01-30');
    expect(status(8000, '2027-03-03').deadline, '2027-06-01');
    expect(status(8000, '2026-12-31').deadline, '2027-03-31');
    // Across a leap day (2028-02-29).
    expect(status(8000, '2027-12-15').deadline, '2028-03-14');
  });

  test('days left count Japan-local days', () {
    expect(status(8000, '2027-03-03').daysLeft, 90);
    expect(status(8000, '2026-12-10').deadline, '2027-03-10');
    expect(status(8000, '2026-12-10').daysLeft, 7);
    expect(status(8000, '2026-12-03').daysLeft, 0);
    expect(status(8000, '2026-12-03').expired, isFalse);
    final late = status(8000, '2026-12-02');
    expect(late.daysLeft, -1);
    expect(late.expired, isTrue);
    // 15:00 UTC is already the next day in Japan.
    expect(status(8000, '2026-12-10', at: DateTime.utc(2027, 3, 3, 14, 59)).daysLeft, 7);
    expect(status(8000, '2026-12-10', at: DateTime.utc(2027, 3, 3, 15)).daysLeft, 6);
  });

  test('other numbers in the pack change the answers (nothing is hard-coded)', () {
    final other = TaxFreeInfo(
      asOf: info.asOf,
      headline: info.headline,
      minimumExTaxJpy: 8000,
      deadlineDays: 30,
      receiptRule: info.receiptRule,
      steps: info.steps,
      shopMarker: info.shopMarker,
      rates: info.rates,
      sources: info.sources,
    );
    final s = receiptStatus(amountExTaxJpy: 6000, purchaseDate: '2027-03-01', info: other, now: now);
    expect(s.shortfallJpy, 2000);
    expect(s.deadline, '2027-03-31');
    expect(s.daysLeft, 28);
  });

  test('receipts are stored, listed newest purchase first, removed and restored', () async {
    final env = await TestEnv.create(now: now);
    addTearDown(env.dispose);
    final repo = TaxFreeRepo(env.db, () => env.now);
    final a = await repo.add(shop: ' Bic Camera ', amountExTaxJpy: 12800, purchaseDate: '2027-02-20');
    await repo.add(shop: 'Don Quijote', amountExTaxJpy: 3400, purchaseDate: '2027-03-02');
    var all = await repo.watchAll().first;
    expect([for (final r in all) r.shop], ['Don Quijote', 'Bic Camera']);
    final removed = all.firstWhere((r) => r.id == a);
    await repo.remove(a);
    expect(await repo.watchAll().first, hasLength(1));
    await repo.restore(removed);
    all = await repo.watchAll().first;
    expect(all.last.amountExTaxJpy, 12800);
  });
}
