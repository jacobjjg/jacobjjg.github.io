import 'package:drift/drift.dart';

part 'db.g.dart';

// Money is stored as integer yen (JPY has no minor unit) and integer minor
// units of the home currency. FX rates are stored as decimal strings.

enum PlaceKind {
  restaurant, cafe, bar, shop, station, templeShrine, park, museum, hotel,
  attraction, konbini, atm, other,
}

enum PlaceStatus { want, planned, visited, skipped }

enum PlaceSource { search, talk, lens, manual }

enum SuggestionStatus { pending, accepted, dismissed, expired }

enum ExpenseCategory { food, transport, lodging, shopping, sights, cashOut, other }

enum PayMethod { cash, card, ic, qr, other }

enum ReservationKind { flight, hotel, train, restaurant, activity, other }

enum ItineraryKind { visit, meal, transit, lodging, reservation, free }

class Trips extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get destinationId => text().withDefault(const Constant('japan'))();
  TextColumn get startDate => text().nullable()(); // YYYY-MM-DD
  TextColumn get endDate => text().nullable()();
  TextColumn get cities => text().withDefault(const Constant(''))(); // comma separated
  TextColumn get homeCurrency => text().withDefault(const Constant('USD'))();
  IntColumn get dailyBudgetMinor => integer().nullable()();
  IntColumn get openingCashJpy => integer().withDefault(const Constant(0))();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

class Places extends Table {
  TextColumn get id => text()();
  TextColumn get googlePlaceId => text().nullable().unique()();
  TextColumn get userTitle => text()();
  TextColumn get kind => textEnum<PlaceKind>().withDefault(Constant(PlaceKind.other.name))();
  TextColumn get userNote => text().nullable()();
  TextColumn get status => textEnum<PlaceStatus>().withDefault(Constant(PlaceStatus.want.name))();
  TextColumn get source => textEnum<PlaceSource>().withDefault(Constant(PlaceSource.manual.name))();
  TextColumn get sourceQuoteJa => text().nullable()();
  TextColumn get sourceQuoteEn => text().nullable()();
  DateTimeColumn get sourceAt => dateTime().nullable()();
  RealColumn get userPinLat => real().nullable()();
  RealColumn get userPinLng => real().nullable()();
  // Offline card: the traveller's own text (prefilled once, editable).
  TextColumn get cardNameJa => text().nullable()();
  TextColumn get cardAddressJa => text().nullable()();
  TextColumn get cardPostalCode => text().nullable()();
  TextColumn get cardPhone => text().nullable()();
  BoolColumn get isLodging => boolean().withDefault(const Constant(false))();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get deletedAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {id};
}

/// Volatile cache of Google content. Purged at 29 days (Google allows 30).
/// Display fields are kept only under the Balanced policy the traveller chose.
class GoogleCache extends Table {
  TextColumn get googlePlaceId => text()();
  RealColumn get lat => real()();
  RealColumn get lng => real()();
  TextColumn get nameEn => text().nullable()();
  TextColumn get nameJa => text().nullable()();
  TextColumn get addressEn => text().nullable()();
  TextColumn get addressJa => text().nullable()();
  TextColumn get phone => text().nullable()();
  DateTimeColumn get fetchedAt => dateTime()();
  @override
  Set<Column> get primaryKey => {googlePlaceId};
}

class PlaceLists extends Table {
  TextColumn get id => text()();
  TextColumn get name => text()();
  TextColumn get systemKey => text().nullable()(); // want | locals | food | hotels | shopping | photo
  IntColumn get sortOrder => integer().withDefault(const Constant(0))();
  @override
  Set<Column> get primaryKey => {id};
}

class PlaceListEntries extends Table {
  TextColumn get listId => text().references(PlaceLists, #id)();
  TextColumn get placeId => text().references(Places, #id)();
  DateTimeColumn get addedAt => dateTime()();
  @override
  Set<Column> get primaryKey => {listId, placeId};
}

class Suggestions extends Table {
  TextColumn get id => text()();
  TextColumn get payloadJson => text()(); // a serialised PlaceSuggestion
  RealColumn get score => real()();
  TextColumn get status =>
      textEnum<SuggestionStatus>().withDefault(Constant(SuggestionStatus.pending.name))();
  TextColumn get bubbleId => text().nullable()();
  TextColumn get resolvedPlaceId => text().nullable()();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

class LocalDirections extends Table {
  TextColumn get id => text()();
  TextColumn get destPlaceId => text().nullable()();
  TextColumn get destNameJa => text().nullable()();
  TextColumn get destNameEn => text().nullable()();
  TextColumn get quoteJa => text().nullable()();
  TextColumn get stepsJson => text()();
  IntColumn get followIndex => integer().withDefault(const Constant(0))();
  BoolColumn get done => boolean().withDefault(const Constant(false))();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

class TalkSessions extends Table {
  TextColumn get id => text()();
  DateTimeColumn get startedAt => dateTime()();
  DateTimeColumn get endedAt => dateTime().nullable()();
  TextColumn get context => text().withDefault(const Constant('general'))();
  TextColumn get mode => text().withDefault(const Constant('auto'))();
  IntColumn get streamSeconds => integer().withDefault(const Constant(0))();
  @override
  Set<Column> get primaryKey => {id};
}

class TalkBubbles extends Table {
  TextColumn get id => text()();
  TextColumn get sessionId => text().references(TalkSessions, #id)();
  TextColumn get speaker => text()(); // you | them
  TextColumn get srcText => text()();
  TextColumn get dstText => text()();
  TextColumn get romaji => text().nullable()();
  DateTimeColumn get startedAt => dateTime()();
  BoolColumn get favorited => boolean().withDefault(const Constant(false))();
  BoolColumn get reported => boolean().withDefault(const Constant(false))();
  @override
  Set<Column> get primaryKey => {id};
}

class LensCaptures extends Table {
  TextColumn get id => text()();
  TextColumn get mode => text()();
  TextColumn get sceneType => text().nullable()();
  TextColumn get summary => text().nullable()();
  TextColumn get resultJson => text()(); // items: original, romaji, english, price...
  BoolColumn get enhanced => boolean().withDefault(const Constant(false))();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

/// Favourites, usage counts and the traveller's own phrases. The curated
/// phrasebook itself is read from the destination pack.
class PhraseMarks extends Table {
  TextColumn get phraseId => text()();
  BoolColumn get favorite => boolean().withDefault(const Constant(false))();
  IntColumn get usedCount => integer().withDefault(const Constant(0))();
  DateTimeColumn get lastUsedAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {phraseId};
}

class CustomPhrases extends Table {
  TextColumn get id => text()();
  TextColumn get ja => text()();
  TextColumn get romaji => text().nullable()();
  TextColumn get en => text()();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

class Reservations extends Table {
  TextColumn get id => text()();
  TextColumn get kind => textEnum<ReservationKind>()();
  TextColumn get title => text()();
  TextColumn get confirmation => text().nullable()();
  DateTimeColumn get startAt => dateTime().nullable()();
  DateTimeColumn get endAt => dateTime().nullable()();
  TextColumn get placeId => text().nullable()();
  TextColumn get address => text().nullable()();
  TextColumn get notes => text().nullable()();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get deletedAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {id};
}

class Attachments extends Table {
  TextColumn get id => text()();
  TextColumn get reservationId => text().nullable()();
  TextColumn get displayName => text()();
  TextColumn get localPath => text()();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

class ItineraryItems extends Table {
  TextColumn get id => text()();
  TextColumn get day => text()(); // YYYY-MM-DD in the destination timezone
  IntColumn get startMin => integer().nullable()(); // minutes after midnight
  TextColumn get kind => textEnum<ItineraryKind>().withDefault(Constant(ItineraryKind.visit.name))();
  TextColumn get title => text()();
  TextColumn get placeId => text().nullable()();
  TextColumn get note => text().nullable()();
  IntColumn get sortOrder => integer().withDefault(const Constant(0))();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get deletedAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {id};
}

class ChecklistStates extends Table {
  TextColumn get itemId => text()();
  BoolColumn get done => boolean().withDefault(const Constant(false))();
  @override
  Set<Column> get primaryKey => {itemId};
}

class Expenses extends Table {
  TextColumn get id => text()();
  IntColumn get amountJpy => integer()();
  IntColumn get amountHomeMinor => integer()();
  TextColumn get homeCurrency => text()();
  TextColumn get fxRate => text()(); // JPY per 1 unit of home currency, as used
  TextColumn get category => textEnum<ExpenseCategory>()();
  TextColumn get method => textEnum<PayMethod>()();
  TextColumn get note => text().nullable()();
  TextColumn get placeId => text().nullable()();
  DateTimeColumn get spentAt => dateTime()();
  DateTimeColumn get deletedAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {id};
}

class TaxFreeReceipts extends Table {
  TextColumn get id => text()();
  TextColumn get shop => text()();
  IntColumn get amountExTaxJpy => integer()();
  TextColumn get purchaseDate => text()(); // YYYY-MM-DD
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {id};
}

class FxRates extends Table {
  TextColumn get base => text()();
  TextColumn get quote => text()();
  TextColumn get rate => text()();
  TextColumn get asOf => text()();
  DateTimeColumn get fetchedAt => dateTime()();
  TextColumn get source => text()();
  @override
  Set<Column> get primaryKey => {base, quote};
}

class UsageLedger extends Table {
  IntColumn get id => integer().autoIncrement()();
  DateTimeColumn get ts => dateTime()();
  TextColumn get kind => text()(); // translate | translate_source | prompted_realtime | vision | extract | reading
  TextColumn get model => text()();
  IntColumn get inTokens => integer().withDefault(const Constant(0))();
  IntColumn get outTokens => integer().withDefault(const Constant(0))();
  IntColumn get streamSeconds => integer().withDefault(const Constant(0))();
  IntColumn get costUsdMicros => integer().withDefault(const Constant(0))();
}

class KvCache extends Table {
  TextColumn get key => text()();
  TextColumn get valueJson => text()();
  DateTimeColumn get expiresAt => dateTime()();
  @override
  Set<Column> get primaryKey => {key};
}

@DriftDatabase(
  tables: [
    Trips, Places, GoogleCache, PlaceLists, PlaceListEntries, Suggestions,
    LocalDirections, TalkSessions, TalkBubbles, LensCaptures, PhraseMarks,
    CustomPhrases, Reservations, Attachments, ItineraryItems, ChecklistStates,
    Expenses, TaxFreeReceipts, FxRates, UsageLedger, KvCache,
  ],
)
class AppDatabase extends _$AppDatabase {
  AppDatabase(super.e);

  @override
  int get schemaVersion => 1;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) async {
          await m.createAll();
          await _seedLists();
        },
      );

  static const systemLists = <(String key, String name)>[
    ('want', 'Want to go'),
    ('locals', 'Recommended by locals'),
    ('food', 'Food'),
    ('hotels', 'Hotels'),
    ('shopping', 'Shopping'),
    ('photo', 'Photo spots'),
  ];

  Future<void> _seedLists() async {
    for (var i = 0; i < systemLists.length; i++) {
      final (key, name) = systemLists[i];
      await into(placeLists).insertOnConflictUpdate(
        PlaceListsCompanion.insert(id: 'sys-$key', name: name, systemKey: Value(key), sortOrder: Value(i)),
      );
    }
  }

  /// Deletes every row. Used by "Delete all my data".
  Future<void> wipe() async {
    await transaction(() async {
      for (final table in allTables) {
        await delete(table).go();
      }
      await _seedLists();
    });
  }
}
