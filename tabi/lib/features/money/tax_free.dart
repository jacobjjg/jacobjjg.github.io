import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../core/data/db.dart';
import '../../core/destination/pack.dart';
import '../../core/providers.dart';
import '../../core/util/text_utils.dart';
import 'fx.dart';

/// Where one receipt stands against the pack's tax-free numbers.
class ReceiptStatus {
  const ReceiptStatus({
    required this.eligible,
    required this.shortfallJpy,
    required this.deadline,
    required this.daysLeft,
  });

  /// The amount (excluding tax) reaches the pack's minimum.
  final bool eligible;

  /// Yen still needed to reach the minimum (0 when eligible).
  final int shortfallJpy;

  /// Last day for the Customs step, YYYY-MM-DD: purchase date + deadlineDays.
  final String deadline;

  /// Whole days from today (Japan time) to [deadline]; negative once passed.
  final int daysLeft;

  bool get expired => daysLeft < 0;
}

/// All numbers come from [info] (the destination pack), never from code.
ReceiptStatus receiptStatus({
  required int amountExTaxJpy,
  required String purchaseDate,
  required TaxFreeInfo info,
  required DateTime now,
}) {
  final shortfall = info.minimumExTaxJpy - amountExTaxJpy;
  final bought = parseYmd(purchaseDate);
  final j = japanNow(now);
  final today = DateTime.utc(j.year, j.month, j.day);
  // Calendar arithmetic in UTC so daylight saving can never shift a day.
  final last = bought == null ? today : DateTime.utc(bought.year, bought.month, bought.day + info.deadlineDays);
  return ReceiptStatus(
    eligible: shortfall <= 0,
    shortfallJpy: shortfall > 0 ? shortfall : 0,
    deadline: ymd(last),
    daysLeft: last.difference(today).inDays,
  );
}

class TaxFreeRepo {
  TaxFreeRepo(this._db, this._clock);
  final AppDatabase _db;
  final DateTime Function() _clock;

  static const _uuid = Uuid();

  /// Most recent purchase first.
  Stream<List<TaxFreeReceipt>> watchAll() => (_db.select(
    _db.taxFreeReceipts,
  )..orderBy([(r) => OrderingTerm.desc(r.purchaseDate), (r) => OrderingTerm.desc(r.createdAt)])).watch();

  Future<String> add({required String shop, required int amountExTaxJpy, required String purchaseDate}) async {
    final id = _uuid.v4();
    await _db
        .into(_db.taxFreeReceipts)
        .insert(
          TaxFreeReceiptsCompanion.insert(
            id: id,
            shop: shop.trim(),
            amountExTaxJpy: amountExTaxJpy,
            purchaseDate: purchaseDate,
            createdAt: _clock(),
          ),
        );
    return id;
  }

  Future<void> remove(String id) => (_db.delete(_db.taxFreeReceipts)..where((r) => r.id.equals(id))).go();

  /// Puts a removed receipt back (Undo).
  Future<void> restore(TaxFreeReceipt receipt) => _db.into(_db.taxFreeReceipts).insertOnConflictUpdate(receipt);
}

final taxFreeRepoProvider = Provider<TaxFreeRepo>(
  (ref) => TaxFreeRepo(ref.watch(dbProvider), ref.watch(clockProvider)),
);

final taxFreeReceiptsProvider = StreamProvider<List<TaxFreeReceipt>>(
  (ref) => ref.watch(taxFreeRepoProvider).watchAll(),
);
