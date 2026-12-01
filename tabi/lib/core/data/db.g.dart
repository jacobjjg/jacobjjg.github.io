// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'db.dart';

// ignore_for_file: type=lint
class $TripsTable extends Trips with TableInfo<$TripsTable, Trip> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $TripsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _nameMeta = const VerificationMeta('name');
  @override
  late final GeneratedColumn<String> name = GeneratedColumn<String>(
    'name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _destinationIdMeta = const VerificationMeta(
    'destinationId',
  );
  @override
  late final GeneratedColumn<String> destinationId = GeneratedColumn<String>(
    'destination_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultValue: const Constant('japan'),
  );
  static const VerificationMeta _startDateMeta = const VerificationMeta(
    'startDate',
  );
  @override
  late final GeneratedColumn<String> startDate = GeneratedColumn<String>(
    'start_date',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _endDateMeta = const VerificationMeta(
    'endDate',
  );
  @override
  late final GeneratedColumn<String> endDate = GeneratedColumn<String>(
    'end_date',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _citiesMeta = const VerificationMeta('cities');
  @override
  late final GeneratedColumn<String> cities = GeneratedColumn<String>(
    'cities',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultValue: const Constant(''),
  );
  static const VerificationMeta _homeCurrencyMeta = const VerificationMeta(
    'homeCurrency',
  );
  @override
  late final GeneratedColumn<String> homeCurrency = GeneratedColumn<String>(
    'home_currency',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultValue: const Constant('USD'),
  );
  static const VerificationMeta _dailyBudgetMinorMeta = const VerificationMeta(
    'dailyBudgetMinor',
  );
  @override
  late final GeneratedColumn<int> dailyBudgetMinor = GeneratedColumn<int>(
    'daily_budget_minor',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _openingCashJpyMeta = const VerificationMeta(
    'openingCashJpy',
  );
  @override
  late final GeneratedColumn<int> openingCashJpy = GeneratedColumn<int>(
    'opening_cash_jpy',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    name,
    destinationId,
    startDate,
    endDate,
    cities,
    homeCurrency,
    dailyBudgetMinor,
    openingCashJpy,
    createdAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'trips';
  @override
  VerificationContext validateIntegrity(
    Insertable<Trip> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('name')) {
      context.handle(
        _nameMeta,
        name.isAcceptableOrUnknown(data['name']!, _nameMeta),
      );
    } else if (isInserting) {
      context.missing(_nameMeta);
    }
    if (data.containsKey('destination_id')) {
      context.handle(
        _destinationIdMeta,
        destinationId.isAcceptableOrUnknown(
          data['destination_id']!,
          _destinationIdMeta,
        ),
      );
    }
    if (data.containsKey('start_date')) {
      context.handle(
        _startDateMeta,
        startDate.isAcceptableOrUnknown(data['start_date']!, _startDateMeta),
      );
    }
    if (data.containsKey('end_date')) {
      context.handle(
        _endDateMeta,
        endDate.isAcceptableOrUnknown(data['end_date']!, _endDateMeta),
      );
    }
    if (data.containsKey('cities')) {
      context.handle(
        _citiesMeta,
        cities.isAcceptableOrUnknown(data['cities']!, _citiesMeta),
      );
    }
    if (data.containsKey('home_currency')) {
      context.handle(
        _homeCurrencyMeta,
        homeCurrency.isAcceptableOrUnknown(
          data['home_currency']!,
          _homeCurrencyMeta,
        ),
      );
    }
    if (data.containsKey('daily_budget_minor')) {
      context.handle(
        _dailyBudgetMinorMeta,
        dailyBudgetMinor.isAcceptableOrUnknown(
          data['daily_budget_minor']!,
          _dailyBudgetMinorMeta,
        ),
      );
    }
    if (data.containsKey('opening_cash_jpy')) {
      context.handle(
        _openingCashJpyMeta,
        openingCashJpy.isAcceptableOrUnknown(
          data['opening_cash_jpy']!,
          _openingCashJpyMeta,
        ),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Trip map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Trip(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      name: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}name'],
      )!,
      destinationId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}destination_id'],
      )!,
      startDate: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}start_date'],
      ),
      endDate: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}end_date'],
      ),
      cities: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}cities'],
      )!,
      homeCurrency: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}home_currency'],
      )!,
      dailyBudgetMinor: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}daily_budget_minor'],
      ),
      openingCashJpy: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}opening_cash_jpy'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $TripsTable createAlias(String alias) {
    return $TripsTable(attachedDatabase, alias);
  }
}

class Trip extends DataClass implements Insertable<Trip> {
  final String id;
  final String name;
  final String destinationId;
  final String? startDate;
  final String? endDate;
  final String cities;
  final String homeCurrency;
  final int? dailyBudgetMinor;
  final int openingCashJpy;
  final DateTime createdAt;
  const Trip({
    required this.id,
    required this.name,
    required this.destinationId,
    this.startDate,
    this.endDate,
    required this.cities,
    required this.homeCurrency,
    this.dailyBudgetMinor,
    required this.openingCashJpy,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['name'] = Variable<String>(name);
    map['destination_id'] = Variable<String>(destinationId);
    if (!nullToAbsent || startDate != null) {
      map['start_date'] = Variable<String>(startDate);
    }
    if (!nullToAbsent || endDate != null) {
      map['end_date'] = Variable<String>(endDate);
    }
    map['cities'] = Variable<String>(cities);
    map['home_currency'] = Variable<String>(homeCurrency);
    if (!nullToAbsent || dailyBudgetMinor != null) {
      map['daily_budget_minor'] = Variable<int>(dailyBudgetMinor);
    }
    map['opening_cash_jpy'] = Variable<int>(openingCashJpy);
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  TripsCompanion toCompanion(bool nullToAbsent) {
    return TripsCompanion(
      id: Value(id),
      name: Value(name),
      destinationId: Value(destinationId),
      startDate: startDate == null && nullToAbsent
          ? const Value.absent()
          : Value(startDate),
      endDate: endDate == null && nullToAbsent
          ? const Value.absent()
          : Value(endDate),
      cities: Value(cities),
      homeCurrency: Value(homeCurrency),
      dailyBudgetMinor: dailyBudgetMinor == null && nullToAbsent
          ? const Value.absent()
          : Value(dailyBudgetMinor),
      openingCashJpy: Value(openingCashJpy),
      createdAt: Value(createdAt),
    );
  }

  factory Trip.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Trip(
      id: serializer.fromJson<String>(json['id']),
      name: serializer.fromJson<String>(json['name']),
      destinationId: serializer.fromJson<String>(json['destinationId']),
      startDate: serializer.fromJson<String?>(json['startDate']),
      endDate: serializer.fromJson<String?>(json['endDate']),
      cities: serializer.fromJson<String>(json['cities']),
      homeCurrency: serializer.fromJson<String>(json['homeCurrency']),
      dailyBudgetMinor: serializer.fromJson<int?>(json['dailyBudgetMinor']),
      openingCashJpy: serializer.fromJson<int>(json['openingCashJpy']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'name': serializer.toJson<String>(name),
      'destinationId': serializer.toJson<String>(destinationId),
      'startDate': serializer.toJson<String?>(startDate),
      'endDate': serializer.toJson<String?>(endDate),
      'cities': serializer.toJson<String>(cities),
      'homeCurrency': serializer.toJson<String>(homeCurrency),
      'dailyBudgetMinor': serializer.toJson<int?>(dailyBudgetMinor),
      'openingCashJpy': serializer.toJson<int>(openingCashJpy),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  Trip copyWith({
    String? id,
    String? name,
    String? destinationId,
    Value<String?> startDate = const Value.absent(),
    Value<String?> endDate = const Value.absent(),
    String? cities,
    String? homeCurrency,
    Value<int?> dailyBudgetMinor = const Value.absent(),
    int? openingCashJpy,
    DateTime? createdAt,
  }) => Trip(
    id: id ?? this.id,
    name: name ?? this.name,
    destinationId: destinationId ?? this.destinationId,
    startDate: startDate.present ? startDate.value : this.startDate,
    endDate: endDate.present ? endDate.value : this.endDate,
    cities: cities ?? this.cities,
    homeCurrency: homeCurrency ?? this.homeCurrency,
    dailyBudgetMinor: dailyBudgetMinor.present
        ? dailyBudgetMinor.value
        : this.dailyBudgetMinor,
    openingCashJpy: openingCashJpy ?? this.openingCashJpy,
    createdAt: createdAt ?? this.createdAt,
  );
  Trip copyWithCompanion(TripsCompanion data) {
    return Trip(
      id: data.id.present ? data.id.value : this.id,
      name: data.name.present ? data.name.value : this.name,
      destinationId: data.destinationId.present
          ? data.destinationId.value
          : this.destinationId,
      startDate: data.startDate.present ? data.startDate.value : this.startDate,
      endDate: data.endDate.present ? data.endDate.value : this.endDate,
      cities: data.cities.present ? data.cities.value : this.cities,
      homeCurrency: data.homeCurrency.present
          ? data.homeCurrency.value
          : this.homeCurrency,
      dailyBudgetMinor: data.dailyBudgetMinor.present
          ? data.dailyBudgetMinor.value
          : this.dailyBudgetMinor,
      openingCashJpy: data.openingCashJpy.present
          ? data.openingCashJpy.value
          : this.openingCashJpy,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Trip(')
          ..write('id: $id, ')
          ..write('name: $name, ')
          ..write('destinationId: $destinationId, ')
          ..write('startDate: $startDate, ')
          ..write('endDate: $endDate, ')
          ..write('cities: $cities, ')
          ..write('homeCurrency: $homeCurrency, ')
          ..write('dailyBudgetMinor: $dailyBudgetMinor, ')
          ..write('openingCashJpy: $openingCashJpy, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    name,
    destinationId,
    startDate,
    endDate,
    cities,
    homeCurrency,
    dailyBudgetMinor,
    openingCashJpy,
    createdAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Trip &&
          other.id == this.id &&
          other.name == this.name &&
          other.destinationId == this.destinationId &&
          other.startDate == this.startDate &&
          other.endDate == this.endDate &&
          other.cities == this.cities &&
          other.homeCurrency == this.homeCurrency &&
          other.dailyBudgetMinor == this.dailyBudgetMinor &&
          other.openingCashJpy == this.openingCashJpy &&
          other.createdAt == this.createdAt);
}

class TripsCompanion extends UpdateCompanion<Trip> {
  final Value<String> id;
  final Value<String> name;
  final Value<String> destinationId;
  final Value<String?> startDate;
  final Value<String?> endDate;
  final Value<String> cities;
  final Value<String> homeCurrency;
  final Value<int?> dailyBudgetMinor;
  final Value<int> openingCashJpy;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const TripsCompanion({
    this.id = const Value.absent(),
    this.name = const Value.absent(),
    this.destinationId = const Value.absent(),
    this.startDate = const Value.absent(),
    this.endDate = const Value.absent(),
    this.cities = const Value.absent(),
    this.homeCurrency = const Value.absent(),
    this.dailyBudgetMinor = const Value.absent(),
    this.openingCashJpy = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  TripsCompanion.insert({
    required String id,
    required String name,
    this.destinationId = const Value.absent(),
    this.startDate = const Value.absent(),
    this.endDate = const Value.absent(),
    this.cities = const Value.absent(),
    this.homeCurrency = const Value.absent(),
    this.dailyBudgetMinor = const Value.absent(),
    this.openingCashJpy = const Value.absent(),
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       name = Value(name),
       createdAt = Value(createdAt);
  static Insertable<Trip> custom({
    Expression<String>? id,
    Expression<String>? name,
    Expression<String>? destinationId,
    Expression<String>? startDate,
    Expression<String>? endDate,
    Expression<String>? cities,
    Expression<String>? homeCurrency,
    Expression<int>? dailyBudgetMinor,
    Expression<int>? openingCashJpy,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (name != null) 'name': name,
      if (destinationId != null) 'destination_id': destinationId,
      if (startDate != null) 'start_date': startDate,
      if (endDate != null) 'end_date': endDate,
      if (cities != null) 'cities': cities,
      if (homeCurrency != null) 'home_currency': homeCurrency,
      if (dailyBudgetMinor != null) 'daily_budget_minor': dailyBudgetMinor,
      if (openingCashJpy != null) 'opening_cash_jpy': openingCashJpy,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  TripsCompanion copyWith({
    Value<String>? id,
    Value<String>? name,
    Value<String>? destinationId,
    Value<String?>? startDate,
    Value<String?>? endDate,
    Value<String>? cities,
    Value<String>? homeCurrency,
    Value<int?>? dailyBudgetMinor,
    Value<int>? openingCashJpy,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return TripsCompanion(
      id: id ?? this.id,
      name: name ?? this.name,
      destinationId: destinationId ?? this.destinationId,
      startDate: startDate ?? this.startDate,
      endDate: endDate ?? this.endDate,
      cities: cities ?? this.cities,
      homeCurrency: homeCurrency ?? this.homeCurrency,
      dailyBudgetMinor: dailyBudgetMinor ?? this.dailyBudgetMinor,
      openingCashJpy: openingCashJpy ?? this.openingCashJpy,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (name.present) {
      map['name'] = Variable<String>(name.value);
    }
    if (destinationId.present) {
      map['destination_id'] = Variable<String>(destinationId.value);
    }
    if (startDate.present) {
      map['start_date'] = Variable<String>(startDate.value);
    }
    if (endDate.present) {
      map['end_date'] = Variable<String>(endDate.value);
    }
    if (cities.present) {
      map['cities'] = Variable<String>(cities.value);
    }
    if (homeCurrency.present) {
      map['home_currency'] = Variable<String>(homeCurrency.value);
    }
    if (dailyBudgetMinor.present) {
      map['daily_budget_minor'] = Variable<int>(dailyBudgetMinor.value);
    }
    if (openingCashJpy.present) {
      map['opening_cash_jpy'] = Variable<int>(openingCashJpy.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('TripsCompanion(')
          ..write('id: $id, ')
          ..write('name: $name, ')
          ..write('destinationId: $destinationId, ')
          ..write('startDate: $startDate, ')
          ..write('endDate: $endDate, ')
          ..write('cities: $cities, ')
          ..write('homeCurrency: $homeCurrency, ')
          ..write('dailyBudgetMinor: $dailyBudgetMinor, ')
          ..write('openingCashJpy: $openingCashJpy, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PlacesTable extends Places with TableInfo<$PlacesTable, Place> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PlacesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _googlePlaceIdMeta = const VerificationMeta(
    'googlePlaceId',
  );
  @override
  late final GeneratedColumn<String> googlePlaceId = GeneratedColumn<String>(
    'google_place_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _userTitleMeta = const VerificationMeta(
    'userTitle',
  );
  @override
  late final GeneratedColumn<String> userTitle = GeneratedColumn<String>(
    'user_title',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  late final GeneratedColumnWithTypeConverter<PlaceKind, String> kind =
      GeneratedColumn<String>(
        'kind',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
        defaultValue: Constant(PlaceKind.other.name),
      ).withConverter<PlaceKind>($PlacesTable.$converterkind);
  static const VerificationMeta _userNoteMeta = const VerificationMeta(
    'userNote',
  );
  @override
  late final GeneratedColumn<String> userNote = GeneratedColumn<String>(
    'user_note',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  late final GeneratedColumnWithTypeConverter<PlaceStatus, String> status =
      GeneratedColumn<String>(
        'status',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
        defaultValue: Constant(PlaceStatus.want.name),
      ).withConverter<PlaceStatus>($PlacesTable.$converterstatus);
  @override
  late final GeneratedColumnWithTypeConverter<PlaceSource, String> source =
      GeneratedColumn<String>(
        'source',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
        defaultValue: Constant(PlaceSource.manual.name),
      ).withConverter<PlaceSource>($PlacesTable.$convertersource);
  static const VerificationMeta _sourceQuoteJaMeta = const VerificationMeta(
    'sourceQuoteJa',
  );
  @override
  late final GeneratedColumn<String> sourceQuoteJa = GeneratedColumn<String>(
    'source_quote_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _sourceQuoteEnMeta = const VerificationMeta(
    'sourceQuoteEn',
  );
  @override
  late final GeneratedColumn<String> sourceQuoteEn = GeneratedColumn<String>(
    'source_quote_en',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _sourceAtMeta = const VerificationMeta(
    'sourceAt',
  );
  @override
  late final GeneratedColumn<DateTime> sourceAt = GeneratedColumn<DateTime>(
    'source_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _userPinLatMeta = const VerificationMeta(
    'userPinLat',
  );
  @override
  late final GeneratedColumn<double> userPinLat = GeneratedColumn<double>(
    'user_pin_lat',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _userPinLngMeta = const VerificationMeta(
    'userPinLng',
  );
  @override
  late final GeneratedColumn<double> userPinLng = GeneratedColumn<double>(
    'user_pin_lng',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _cardNameJaMeta = const VerificationMeta(
    'cardNameJa',
  );
  @override
  late final GeneratedColumn<String> cardNameJa = GeneratedColumn<String>(
    'card_name_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _cardAddressJaMeta = const VerificationMeta(
    'cardAddressJa',
  );
  @override
  late final GeneratedColumn<String> cardAddressJa = GeneratedColumn<String>(
    'card_address_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _cardPostalCodeMeta = const VerificationMeta(
    'cardPostalCode',
  );
  @override
  late final GeneratedColumn<String> cardPostalCode = GeneratedColumn<String>(
    'card_postal_code',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _cardPhoneMeta = const VerificationMeta(
    'cardPhone',
  );
  @override
  late final GeneratedColumn<String> cardPhone = GeneratedColumn<String>(
    'card_phone',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _isLodgingMeta = const VerificationMeta(
    'isLodging',
  );
  @override
  late final GeneratedColumn<bool> isLodging = GeneratedColumn<bool>(
    'is_lodging',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("is_lodging" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtMeta = const VerificationMeta(
    'deletedAt',
  );
  @override
  late final GeneratedColumn<DateTime> deletedAt = GeneratedColumn<DateTime>(
    'deleted_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    googlePlaceId,
    userTitle,
    kind,
    userNote,
    status,
    source,
    sourceQuoteJa,
    sourceQuoteEn,
    sourceAt,
    userPinLat,
    userPinLng,
    cardNameJa,
    cardAddressJa,
    cardPostalCode,
    cardPhone,
    isLodging,
    createdAt,
    deletedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'places';
  @override
  VerificationContext validateIntegrity(
    Insertable<Place> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('google_place_id')) {
      context.handle(
        _googlePlaceIdMeta,
        googlePlaceId.isAcceptableOrUnknown(
          data['google_place_id']!,
          _googlePlaceIdMeta,
        ),
      );
    }
    if (data.containsKey('user_title')) {
      context.handle(
        _userTitleMeta,
        userTitle.isAcceptableOrUnknown(data['user_title']!, _userTitleMeta),
      );
    } else if (isInserting) {
      context.missing(_userTitleMeta);
    }
    if (data.containsKey('user_note')) {
      context.handle(
        _userNoteMeta,
        userNote.isAcceptableOrUnknown(data['user_note']!, _userNoteMeta),
      );
    }
    if (data.containsKey('source_quote_ja')) {
      context.handle(
        _sourceQuoteJaMeta,
        sourceQuoteJa.isAcceptableOrUnknown(
          data['source_quote_ja']!,
          _sourceQuoteJaMeta,
        ),
      );
    }
    if (data.containsKey('source_quote_en')) {
      context.handle(
        _sourceQuoteEnMeta,
        sourceQuoteEn.isAcceptableOrUnknown(
          data['source_quote_en']!,
          _sourceQuoteEnMeta,
        ),
      );
    }
    if (data.containsKey('source_at')) {
      context.handle(
        _sourceAtMeta,
        sourceAt.isAcceptableOrUnknown(data['source_at']!, _sourceAtMeta),
      );
    }
    if (data.containsKey('user_pin_lat')) {
      context.handle(
        _userPinLatMeta,
        userPinLat.isAcceptableOrUnknown(
          data['user_pin_lat']!,
          _userPinLatMeta,
        ),
      );
    }
    if (data.containsKey('user_pin_lng')) {
      context.handle(
        _userPinLngMeta,
        userPinLng.isAcceptableOrUnknown(
          data['user_pin_lng']!,
          _userPinLngMeta,
        ),
      );
    }
    if (data.containsKey('card_name_ja')) {
      context.handle(
        _cardNameJaMeta,
        cardNameJa.isAcceptableOrUnknown(
          data['card_name_ja']!,
          _cardNameJaMeta,
        ),
      );
    }
    if (data.containsKey('card_address_ja')) {
      context.handle(
        _cardAddressJaMeta,
        cardAddressJa.isAcceptableOrUnknown(
          data['card_address_ja']!,
          _cardAddressJaMeta,
        ),
      );
    }
    if (data.containsKey('card_postal_code')) {
      context.handle(
        _cardPostalCodeMeta,
        cardPostalCode.isAcceptableOrUnknown(
          data['card_postal_code']!,
          _cardPostalCodeMeta,
        ),
      );
    }
    if (data.containsKey('card_phone')) {
      context.handle(
        _cardPhoneMeta,
        cardPhone.isAcceptableOrUnknown(data['card_phone']!, _cardPhoneMeta),
      );
    }
    if (data.containsKey('is_lodging')) {
      context.handle(
        _isLodgingMeta,
        isLodging.isAcceptableOrUnknown(data['is_lodging']!, _isLodgingMeta),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    if (data.containsKey('deleted_at')) {
      context.handle(
        _deletedAtMeta,
        deletedAt.isAcceptableOrUnknown(data['deleted_at']!, _deletedAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Place map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Place(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      googlePlaceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}google_place_id'],
      ),
      userTitle: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_title'],
      )!,
      kind: $PlacesTable.$converterkind.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}kind'],
        )!,
      ),
      userNote: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_note'],
      ),
      status: $PlacesTable.$converterstatus.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}status'],
        )!,
      ),
      source: $PlacesTable.$convertersource.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}source'],
        )!,
      ),
      sourceQuoteJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}source_quote_ja'],
      ),
      sourceQuoteEn: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}source_quote_en'],
      ),
      sourceAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}source_at'],
      ),
      userPinLat: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}user_pin_lat'],
      ),
      userPinLng: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}user_pin_lng'],
      ),
      cardNameJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}card_name_ja'],
      ),
      cardAddressJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}card_address_ja'],
      ),
      cardPostalCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}card_postal_code'],
      ),
      cardPhone: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}card_phone'],
      ),
      isLodging: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}is_lodging'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
      deletedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}deleted_at'],
      ),
    );
  }

  @override
  $PlacesTable createAlias(String alias) {
    return $PlacesTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<PlaceKind, String, String> $converterkind =
      const EnumNameConverter<PlaceKind>(PlaceKind.values);
  static JsonTypeConverter2<PlaceStatus, String, String> $converterstatus =
      const EnumNameConverter<PlaceStatus>(PlaceStatus.values);
  static JsonTypeConverter2<PlaceSource, String, String> $convertersource =
      const EnumNameConverter<PlaceSource>(PlaceSource.values);
}

class Place extends DataClass implements Insertable<Place> {
  final String id;
  final String? googlePlaceId;
  final String userTitle;
  final PlaceKind kind;
  final String? userNote;
  final PlaceStatus status;
  final PlaceSource source;
  final String? sourceQuoteJa;
  final String? sourceQuoteEn;
  final DateTime? sourceAt;
  final double? userPinLat;
  final double? userPinLng;
  final String? cardNameJa;
  final String? cardAddressJa;
  final String? cardPostalCode;
  final String? cardPhone;
  final bool isLodging;
  final DateTime createdAt;
  final DateTime? deletedAt;
  const Place({
    required this.id,
    this.googlePlaceId,
    required this.userTitle,
    required this.kind,
    this.userNote,
    required this.status,
    required this.source,
    this.sourceQuoteJa,
    this.sourceQuoteEn,
    this.sourceAt,
    this.userPinLat,
    this.userPinLng,
    this.cardNameJa,
    this.cardAddressJa,
    this.cardPostalCode,
    this.cardPhone,
    required this.isLodging,
    required this.createdAt,
    this.deletedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    if (!nullToAbsent || googlePlaceId != null) {
      map['google_place_id'] = Variable<String>(googlePlaceId);
    }
    map['user_title'] = Variable<String>(userTitle);
    {
      map['kind'] = Variable<String>($PlacesTable.$converterkind.toSql(kind));
    }
    if (!nullToAbsent || userNote != null) {
      map['user_note'] = Variable<String>(userNote);
    }
    {
      map['status'] = Variable<String>(
        $PlacesTable.$converterstatus.toSql(status),
      );
    }
    {
      map['source'] = Variable<String>(
        $PlacesTable.$convertersource.toSql(source),
      );
    }
    if (!nullToAbsent || sourceQuoteJa != null) {
      map['source_quote_ja'] = Variable<String>(sourceQuoteJa);
    }
    if (!nullToAbsent || sourceQuoteEn != null) {
      map['source_quote_en'] = Variable<String>(sourceQuoteEn);
    }
    if (!nullToAbsent || sourceAt != null) {
      map['source_at'] = Variable<DateTime>(sourceAt);
    }
    if (!nullToAbsent || userPinLat != null) {
      map['user_pin_lat'] = Variable<double>(userPinLat);
    }
    if (!nullToAbsent || userPinLng != null) {
      map['user_pin_lng'] = Variable<double>(userPinLng);
    }
    if (!nullToAbsent || cardNameJa != null) {
      map['card_name_ja'] = Variable<String>(cardNameJa);
    }
    if (!nullToAbsent || cardAddressJa != null) {
      map['card_address_ja'] = Variable<String>(cardAddressJa);
    }
    if (!nullToAbsent || cardPostalCode != null) {
      map['card_postal_code'] = Variable<String>(cardPostalCode);
    }
    if (!nullToAbsent || cardPhone != null) {
      map['card_phone'] = Variable<String>(cardPhone);
    }
    map['is_lodging'] = Variable<bool>(isLodging);
    map['created_at'] = Variable<DateTime>(createdAt);
    if (!nullToAbsent || deletedAt != null) {
      map['deleted_at'] = Variable<DateTime>(deletedAt);
    }
    return map;
  }

  PlacesCompanion toCompanion(bool nullToAbsent) {
    return PlacesCompanion(
      id: Value(id),
      googlePlaceId: googlePlaceId == null && nullToAbsent
          ? const Value.absent()
          : Value(googlePlaceId),
      userTitle: Value(userTitle),
      kind: Value(kind),
      userNote: userNote == null && nullToAbsent
          ? const Value.absent()
          : Value(userNote),
      status: Value(status),
      source: Value(source),
      sourceQuoteJa: sourceQuoteJa == null && nullToAbsent
          ? const Value.absent()
          : Value(sourceQuoteJa),
      sourceQuoteEn: sourceQuoteEn == null && nullToAbsent
          ? const Value.absent()
          : Value(sourceQuoteEn),
      sourceAt: sourceAt == null && nullToAbsent
          ? const Value.absent()
          : Value(sourceAt),
      userPinLat: userPinLat == null && nullToAbsent
          ? const Value.absent()
          : Value(userPinLat),
      userPinLng: userPinLng == null && nullToAbsent
          ? const Value.absent()
          : Value(userPinLng),
      cardNameJa: cardNameJa == null && nullToAbsent
          ? const Value.absent()
          : Value(cardNameJa),
      cardAddressJa: cardAddressJa == null && nullToAbsent
          ? const Value.absent()
          : Value(cardAddressJa),
      cardPostalCode: cardPostalCode == null && nullToAbsent
          ? const Value.absent()
          : Value(cardPostalCode),
      cardPhone: cardPhone == null && nullToAbsent
          ? const Value.absent()
          : Value(cardPhone),
      isLodging: Value(isLodging),
      createdAt: Value(createdAt),
      deletedAt: deletedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAt),
    );
  }

  factory Place.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Place(
      id: serializer.fromJson<String>(json['id']),
      googlePlaceId: serializer.fromJson<String?>(json['googlePlaceId']),
      userTitle: serializer.fromJson<String>(json['userTitle']),
      kind: $PlacesTable.$converterkind.fromJson(
        serializer.fromJson<String>(json['kind']),
      ),
      userNote: serializer.fromJson<String?>(json['userNote']),
      status: $PlacesTable.$converterstatus.fromJson(
        serializer.fromJson<String>(json['status']),
      ),
      source: $PlacesTable.$convertersource.fromJson(
        serializer.fromJson<String>(json['source']),
      ),
      sourceQuoteJa: serializer.fromJson<String?>(json['sourceQuoteJa']),
      sourceQuoteEn: serializer.fromJson<String?>(json['sourceQuoteEn']),
      sourceAt: serializer.fromJson<DateTime?>(json['sourceAt']),
      userPinLat: serializer.fromJson<double?>(json['userPinLat']),
      userPinLng: serializer.fromJson<double?>(json['userPinLng']),
      cardNameJa: serializer.fromJson<String?>(json['cardNameJa']),
      cardAddressJa: serializer.fromJson<String?>(json['cardAddressJa']),
      cardPostalCode: serializer.fromJson<String?>(json['cardPostalCode']),
      cardPhone: serializer.fromJson<String?>(json['cardPhone']),
      isLodging: serializer.fromJson<bool>(json['isLodging']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
      deletedAt: serializer.fromJson<DateTime?>(json['deletedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'googlePlaceId': serializer.toJson<String?>(googlePlaceId),
      'userTitle': serializer.toJson<String>(userTitle),
      'kind': serializer.toJson<String>(
        $PlacesTable.$converterkind.toJson(kind),
      ),
      'userNote': serializer.toJson<String?>(userNote),
      'status': serializer.toJson<String>(
        $PlacesTable.$converterstatus.toJson(status),
      ),
      'source': serializer.toJson<String>(
        $PlacesTable.$convertersource.toJson(source),
      ),
      'sourceQuoteJa': serializer.toJson<String?>(sourceQuoteJa),
      'sourceQuoteEn': serializer.toJson<String?>(sourceQuoteEn),
      'sourceAt': serializer.toJson<DateTime?>(sourceAt),
      'userPinLat': serializer.toJson<double?>(userPinLat),
      'userPinLng': serializer.toJson<double?>(userPinLng),
      'cardNameJa': serializer.toJson<String?>(cardNameJa),
      'cardAddressJa': serializer.toJson<String?>(cardAddressJa),
      'cardPostalCode': serializer.toJson<String?>(cardPostalCode),
      'cardPhone': serializer.toJson<String?>(cardPhone),
      'isLodging': serializer.toJson<bool>(isLodging),
      'createdAt': serializer.toJson<DateTime>(createdAt),
      'deletedAt': serializer.toJson<DateTime?>(deletedAt),
    };
  }

  Place copyWith({
    String? id,
    Value<String?> googlePlaceId = const Value.absent(),
    String? userTitle,
    PlaceKind? kind,
    Value<String?> userNote = const Value.absent(),
    PlaceStatus? status,
    PlaceSource? source,
    Value<String?> sourceQuoteJa = const Value.absent(),
    Value<String?> sourceQuoteEn = const Value.absent(),
    Value<DateTime?> sourceAt = const Value.absent(),
    Value<double?> userPinLat = const Value.absent(),
    Value<double?> userPinLng = const Value.absent(),
    Value<String?> cardNameJa = const Value.absent(),
    Value<String?> cardAddressJa = const Value.absent(),
    Value<String?> cardPostalCode = const Value.absent(),
    Value<String?> cardPhone = const Value.absent(),
    bool? isLodging,
    DateTime? createdAt,
    Value<DateTime?> deletedAt = const Value.absent(),
  }) => Place(
    id: id ?? this.id,
    googlePlaceId: googlePlaceId.present
        ? googlePlaceId.value
        : this.googlePlaceId,
    userTitle: userTitle ?? this.userTitle,
    kind: kind ?? this.kind,
    userNote: userNote.present ? userNote.value : this.userNote,
    status: status ?? this.status,
    source: source ?? this.source,
    sourceQuoteJa: sourceQuoteJa.present
        ? sourceQuoteJa.value
        : this.sourceQuoteJa,
    sourceQuoteEn: sourceQuoteEn.present
        ? sourceQuoteEn.value
        : this.sourceQuoteEn,
    sourceAt: sourceAt.present ? sourceAt.value : this.sourceAt,
    userPinLat: userPinLat.present ? userPinLat.value : this.userPinLat,
    userPinLng: userPinLng.present ? userPinLng.value : this.userPinLng,
    cardNameJa: cardNameJa.present ? cardNameJa.value : this.cardNameJa,
    cardAddressJa: cardAddressJa.present
        ? cardAddressJa.value
        : this.cardAddressJa,
    cardPostalCode: cardPostalCode.present
        ? cardPostalCode.value
        : this.cardPostalCode,
    cardPhone: cardPhone.present ? cardPhone.value : this.cardPhone,
    isLodging: isLodging ?? this.isLodging,
    createdAt: createdAt ?? this.createdAt,
    deletedAt: deletedAt.present ? deletedAt.value : this.deletedAt,
  );
  Place copyWithCompanion(PlacesCompanion data) {
    return Place(
      id: data.id.present ? data.id.value : this.id,
      googlePlaceId: data.googlePlaceId.present
          ? data.googlePlaceId.value
          : this.googlePlaceId,
      userTitle: data.userTitle.present ? data.userTitle.value : this.userTitle,
      kind: data.kind.present ? data.kind.value : this.kind,
      userNote: data.userNote.present ? data.userNote.value : this.userNote,
      status: data.status.present ? data.status.value : this.status,
      source: data.source.present ? data.source.value : this.source,
      sourceQuoteJa: data.sourceQuoteJa.present
          ? data.sourceQuoteJa.value
          : this.sourceQuoteJa,
      sourceQuoteEn: data.sourceQuoteEn.present
          ? data.sourceQuoteEn.value
          : this.sourceQuoteEn,
      sourceAt: data.sourceAt.present ? data.sourceAt.value : this.sourceAt,
      userPinLat: data.userPinLat.present
          ? data.userPinLat.value
          : this.userPinLat,
      userPinLng: data.userPinLng.present
          ? data.userPinLng.value
          : this.userPinLng,
      cardNameJa: data.cardNameJa.present
          ? data.cardNameJa.value
          : this.cardNameJa,
      cardAddressJa: data.cardAddressJa.present
          ? data.cardAddressJa.value
          : this.cardAddressJa,
      cardPostalCode: data.cardPostalCode.present
          ? data.cardPostalCode.value
          : this.cardPostalCode,
      cardPhone: data.cardPhone.present ? data.cardPhone.value : this.cardPhone,
      isLodging: data.isLodging.present ? data.isLodging.value : this.isLodging,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
      deletedAt: data.deletedAt.present ? data.deletedAt.value : this.deletedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Place(')
          ..write('id: $id, ')
          ..write('googlePlaceId: $googlePlaceId, ')
          ..write('userTitle: $userTitle, ')
          ..write('kind: $kind, ')
          ..write('userNote: $userNote, ')
          ..write('status: $status, ')
          ..write('source: $source, ')
          ..write('sourceQuoteJa: $sourceQuoteJa, ')
          ..write('sourceQuoteEn: $sourceQuoteEn, ')
          ..write('sourceAt: $sourceAt, ')
          ..write('userPinLat: $userPinLat, ')
          ..write('userPinLng: $userPinLng, ')
          ..write('cardNameJa: $cardNameJa, ')
          ..write('cardAddressJa: $cardAddressJa, ')
          ..write('cardPostalCode: $cardPostalCode, ')
          ..write('cardPhone: $cardPhone, ')
          ..write('isLodging: $isLodging, ')
          ..write('createdAt: $createdAt, ')
          ..write('deletedAt: $deletedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    googlePlaceId,
    userTitle,
    kind,
    userNote,
    status,
    source,
    sourceQuoteJa,
    sourceQuoteEn,
    sourceAt,
    userPinLat,
    userPinLng,
    cardNameJa,
    cardAddressJa,
    cardPostalCode,
    cardPhone,
    isLodging,
    createdAt,
    deletedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Place &&
          other.id == this.id &&
          other.googlePlaceId == this.googlePlaceId &&
          other.userTitle == this.userTitle &&
          other.kind == this.kind &&
          other.userNote == this.userNote &&
          other.status == this.status &&
          other.source == this.source &&
          other.sourceQuoteJa == this.sourceQuoteJa &&
          other.sourceQuoteEn == this.sourceQuoteEn &&
          other.sourceAt == this.sourceAt &&
          other.userPinLat == this.userPinLat &&
          other.userPinLng == this.userPinLng &&
          other.cardNameJa == this.cardNameJa &&
          other.cardAddressJa == this.cardAddressJa &&
          other.cardPostalCode == this.cardPostalCode &&
          other.cardPhone == this.cardPhone &&
          other.isLodging == this.isLodging &&
          other.createdAt == this.createdAt &&
          other.deletedAt == this.deletedAt);
}

class PlacesCompanion extends UpdateCompanion<Place> {
  final Value<String> id;
  final Value<String?> googlePlaceId;
  final Value<String> userTitle;
  final Value<PlaceKind> kind;
  final Value<String?> userNote;
  final Value<PlaceStatus> status;
  final Value<PlaceSource> source;
  final Value<String?> sourceQuoteJa;
  final Value<String?> sourceQuoteEn;
  final Value<DateTime?> sourceAt;
  final Value<double?> userPinLat;
  final Value<double?> userPinLng;
  final Value<String?> cardNameJa;
  final Value<String?> cardAddressJa;
  final Value<String?> cardPostalCode;
  final Value<String?> cardPhone;
  final Value<bool> isLodging;
  final Value<DateTime> createdAt;
  final Value<DateTime?> deletedAt;
  final Value<int> rowid;
  const PlacesCompanion({
    this.id = const Value.absent(),
    this.googlePlaceId = const Value.absent(),
    this.userTitle = const Value.absent(),
    this.kind = const Value.absent(),
    this.userNote = const Value.absent(),
    this.status = const Value.absent(),
    this.source = const Value.absent(),
    this.sourceQuoteJa = const Value.absent(),
    this.sourceQuoteEn = const Value.absent(),
    this.sourceAt = const Value.absent(),
    this.userPinLat = const Value.absent(),
    this.userPinLng = const Value.absent(),
    this.cardNameJa = const Value.absent(),
    this.cardAddressJa = const Value.absent(),
    this.cardPostalCode = const Value.absent(),
    this.cardPhone = const Value.absent(),
    this.isLodging = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PlacesCompanion.insert({
    required String id,
    this.googlePlaceId = const Value.absent(),
    required String userTitle,
    this.kind = const Value.absent(),
    this.userNote = const Value.absent(),
    this.status = const Value.absent(),
    this.source = const Value.absent(),
    this.sourceQuoteJa = const Value.absent(),
    this.sourceQuoteEn = const Value.absent(),
    this.sourceAt = const Value.absent(),
    this.userPinLat = const Value.absent(),
    this.userPinLng = const Value.absent(),
    this.cardNameJa = const Value.absent(),
    this.cardAddressJa = const Value.absent(),
    this.cardPostalCode = const Value.absent(),
    this.cardPhone = const Value.absent(),
    this.isLodging = const Value.absent(),
    required DateTime createdAt,
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       userTitle = Value(userTitle),
       createdAt = Value(createdAt);
  static Insertable<Place> custom({
    Expression<String>? id,
    Expression<String>? googlePlaceId,
    Expression<String>? userTitle,
    Expression<String>? kind,
    Expression<String>? userNote,
    Expression<String>? status,
    Expression<String>? source,
    Expression<String>? sourceQuoteJa,
    Expression<String>? sourceQuoteEn,
    Expression<DateTime>? sourceAt,
    Expression<double>? userPinLat,
    Expression<double>? userPinLng,
    Expression<String>? cardNameJa,
    Expression<String>? cardAddressJa,
    Expression<String>? cardPostalCode,
    Expression<String>? cardPhone,
    Expression<bool>? isLodging,
    Expression<DateTime>? createdAt,
    Expression<DateTime>? deletedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (googlePlaceId != null) 'google_place_id': googlePlaceId,
      if (userTitle != null) 'user_title': userTitle,
      if (kind != null) 'kind': kind,
      if (userNote != null) 'user_note': userNote,
      if (status != null) 'status': status,
      if (source != null) 'source': source,
      if (sourceQuoteJa != null) 'source_quote_ja': sourceQuoteJa,
      if (sourceQuoteEn != null) 'source_quote_en': sourceQuoteEn,
      if (sourceAt != null) 'source_at': sourceAt,
      if (userPinLat != null) 'user_pin_lat': userPinLat,
      if (userPinLng != null) 'user_pin_lng': userPinLng,
      if (cardNameJa != null) 'card_name_ja': cardNameJa,
      if (cardAddressJa != null) 'card_address_ja': cardAddressJa,
      if (cardPostalCode != null) 'card_postal_code': cardPostalCode,
      if (cardPhone != null) 'card_phone': cardPhone,
      if (isLodging != null) 'is_lodging': isLodging,
      if (createdAt != null) 'created_at': createdAt,
      if (deletedAt != null) 'deleted_at': deletedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PlacesCompanion copyWith({
    Value<String>? id,
    Value<String?>? googlePlaceId,
    Value<String>? userTitle,
    Value<PlaceKind>? kind,
    Value<String?>? userNote,
    Value<PlaceStatus>? status,
    Value<PlaceSource>? source,
    Value<String?>? sourceQuoteJa,
    Value<String?>? sourceQuoteEn,
    Value<DateTime?>? sourceAt,
    Value<double?>? userPinLat,
    Value<double?>? userPinLng,
    Value<String?>? cardNameJa,
    Value<String?>? cardAddressJa,
    Value<String?>? cardPostalCode,
    Value<String?>? cardPhone,
    Value<bool>? isLodging,
    Value<DateTime>? createdAt,
    Value<DateTime?>? deletedAt,
    Value<int>? rowid,
  }) {
    return PlacesCompanion(
      id: id ?? this.id,
      googlePlaceId: googlePlaceId ?? this.googlePlaceId,
      userTitle: userTitle ?? this.userTitle,
      kind: kind ?? this.kind,
      userNote: userNote ?? this.userNote,
      status: status ?? this.status,
      source: source ?? this.source,
      sourceQuoteJa: sourceQuoteJa ?? this.sourceQuoteJa,
      sourceQuoteEn: sourceQuoteEn ?? this.sourceQuoteEn,
      sourceAt: sourceAt ?? this.sourceAt,
      userPinLat: userPinLat ?? this.userPinLat,
      userPinLng: userPinLng ?? this.userPinLng,
      cardNameJa: cardNameJa ?? this.cardNameJa,
      cardAddressJa: cardAddressJa ?? this.cardAddressJa,
      cardPostalCode: cardPostalCode ?? this.cardPostalCode,
      cardPhone: cardPhone ?? this.cardPhone,
      isLodging: isLodging ?? this.isLodging,
      createdAt: createdAt ?? this.createdAt,
      deletedAt: deletedAt ?? this.deletedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (googlePlaceId.present) {
      map['google_place_id'] = Variable<String>(googlePlaceId.value);
    }
    if (userTitle.present) {
      map['user_title'] = Variable<String>(userTitle.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>(
        $PlacesTable.$converterkind.toSql(kind.value),
      );
    }
    if (userNote.present) {
      map['user_note'] = Variable<String>(userNote.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(
        $PlacesTable.$converterstatus.toSql(status.value),
      );
    }
    if (source.present) {
      map['source'] = Variable<String>(
        $PlacesTable.$convertersource.toSql(source.value),
      );
    }
    if (sourceQuoteJa.present) {
      map['source_quote_ja'] = Variable<String>(sourceQuoteJa.value);
    }
    if (sourceQuoteEn.present) {
      map['source_quote_en'] = Variable<String>(sourceQuoteEn.value);
    }
    if (sourceAt.present) {
      map['source_at'] = Variable<DateTime>(sourceAt.value);
    }
    if (userPinLat.present) {
      map['user_pin_lat'] = Variable<double>(userPinLat.value);
    }
    if (userPinLng.present) {
      map['user_pin_lng'] = Variable<double>(userPinLng.value);
    }
    if (cardNameJa.present) {
      map['card_name_ja'] = Variable<String>(cardNameJa.value);
    }
    if (cardAddressJa.present) {
      map['card_address_ja'] = Variable<String>(cardAddressJa.value);
    }
    if (cardPostalCode.present) {
      map['card_postal_code'] = Variable<String>(cardPostalCode.value);
    }
    if (cardPhone.present) {
      map['card_phone'] = Variable<String>(cardPhone.value);
    }
    if (isLodging.present) {
      map['is_lodging'] = Variable<bool>(isLodging.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (deletedAt.present) {
      map['deleted_at'] = Variable<DateTime>(deletedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PlacesCompanion(')
          ..write('id: $id, ')
          ..write('googlePlaceId: $googlePlaceId, ')
          ..write('userTitle: $userTitle, ')
          ..write('kind: $kind, ')
          ..write('userNote: $userNote, ')
          ..write('status: $status, ')
          ..write('source: $source, ')
          ..write('sourceQuoteJa: $sourceQuoteJa, ')
          ..write('sourceQuoteEn: $sourceQuoteEn, ')
          ..write('sourceAt: $sourceAt, ')
          ..write('userPinLat: $userPinLat, ')
          ..write('userPinLng: $userPinLng, ')
          ..write('cardNameJa: $cardNameJa, ')
          ..write('cardAddressJa: $cardAddressJa, ')
          ..write('cardPostalCode: $cardPostalCode, ')
          ..write('cardPhone: $cardPhone, ')
          ..write('isLodging: $isLodging, ')
          ..write('createdAt: $createdAt, ')
          ..write('deletedAt: $deletedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $GoogleCacheTable extends GoogleCache
    with TableInfo<$GoogleCacheTable, GoogleCacheData> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $GoogleCacheTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _googlePlaceIdMeta = const VerificationMeta(
    'googlePlaceId',
  );
  @override
  late final GeneratedColumn<String> googlePlaceId = GeneratedColumn<String>(
    'google_place_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _latMeta = const VerificationMeta('lat');
  @override
  late final GeneratedColumn<double> lat = GeneratedColumn<double>(
    'lat',
    aliasedName,
    false,
    type: DriftSqlType.double,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _lngMeta = const VerificationMeta('lng');
  @override
  late final GeneratedColumn<double> lng = GeneratedColumn<double>(
    'lng',
    aliasedName,
    false,
    type: DriftSqlType.double,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _nameEnMeta = const VerificationMeta('nameEn');
  @override
  late final GeneratedColumn<String> nameEn = GeneratedColumn<String>(
    'name_en',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _nameJaMeta = const VerificationMeta('nameJa');
  @override
  late final GeneratedColumn<String> nameJa = GeneratedColumn<String>(
    'name_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _addressEnMeta = const VerificationMeta(
    'addressEn',
  );
  @override
  late final GeneratedColumn<String> addressEn = GeneratedColumn<String>(
    'address_en',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _addressJaMeta = const VerificationMeta(
    'addressJa',
  );
  @override
  late final GeneratedColumn<String> addressJa = GeneratedColumn<String>(
    'address_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _phoneMeta = const VerificationMeta('phone');
  @override
  late final GeneratedColumn<String> phone = GeneratedColumn<String>(
    'phone',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _fetchedAtMeta = const VerificationMeta(
    'fetchedAt',
  );
  @override
  late final GeneratedColumn<DateTime> fetchedAt = GeneratedColumn<DateTime>(
    'fetched_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    googlePlaceId,
    lat,
    lng,
    nameEn,
    nameJa,
    addressEn,
    addressJa,
    phone,
    fetchedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'google_cache';
  @override
  VerificationContext validateIntegrity(
    Insertable<GoogleCacheData> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('google_place_id')) {
      context.handle(
        _googlePlaceIdMeta,
        googlePlaceId.isAcceptableOrUnknown(
          data['google_place_id']!,
          _googlePlaceIdMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_googlePlaceIdMeta);
    }
    if (data.containsKey('lat')) {
      context.handle(
        _latMeta,
        lat.isAcceptableOrUnknown(data['lat']!, _latMeta),
      );
    } else if (isInserting) {
      context.missing(_latMeta);
    }
    if (data.containsKey('lng')) {
      context.handle(
        _lngMeta,
        lng.isAcceptableOrUnknown(data['lng']!, _lngMeta),
      );
    } else if (isInserting) {
      context.missing(_lngMeta);
    }
    if (data.containsKey('name_en')) {
      context.handle(
        _nameEnMeta,
        nameEn.isAcceptableOrUnknown(data['name_en']!, _nameEnMeta),
      );
    }
    if (data.containsKey('name_ja')) {
      context.handle(
        _nameJaMeta,
        nameJa.isAcceptableOrUnknown(data['name_ja']!, _nameJaMeta),
      );
    }
    if (data.containsKey('address_en')) {
      context.handle(
        _addressEnMeta,
        addressEn.isAcceptableOrUnknown(data['address_en']!, _addressEnMeta),
      );
    }
    if (data.containsKey('address_ja')) {
      context.handle(
        _addressJaMeta,
        addressJa.isAcceptableOrUnknown(data['address_ja']!, _addressJaMeta),
      );
    }
    if (data.containsKey('phone')) {
      context.handle(
        _phoneMeta,
        phone.isAcceptableOrUnknown(data['phone']!, _phoneMeta),
      );
    }
    if (data.containsKey('fetched_at')) {
      context.handle(
        _fetchedAtMeta,
        fetchedAt.isAcceptableOrUnknown(data['fetched_at']!, _fetchedAtMeta),
      );
    } else if (isInserting) {
      context.missing(_fetchedAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {googlePlaceId};
  @override
  GoogleCacheData map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return GoogleCacheData(
      googlePlaceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}google_place_id'],
      )!,
      lat: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}lat'],
      )!,
      lng: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}lng'],
      )!,
      nameEn: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}name_en'],
      ),
      nameJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}name_ja'],
      ),
      addressEn: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}address_en'],
      ),
      addressJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}address_ja'],
      ),
      phone: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}phone'],
      ),
      fetchedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}fetched_at'],
      )!,
    );
  }

  @override
  $GoogleCacheTable createAlias(String alias) {
    return $GoogleCacheTable(attachedDatabase, alias);
  }
}

class GoogleCacheData extends DataClass implements Insertable<GoogleCacheData> {
  final String googlePlaceId;
  final double lat;
  final double lng;
  final String? nameEn;
  final String? nameJa;
  final String? addressEn;
  final String? addressJa;
  final String? phone;
  final DateTime fetchedAt;
  const GoogleCacheData({
    required this.googlePlaceId,
    required this.lat,
    required this.lng,
    this.nameEn,
    this.nameJa,
    this.addressEn,
    this.addressJa,
    this.phone,
    required this.fetchedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['google_place_id'] = Variable<String>(googlePlaceId);
    map['lat'] = Variable<double>(lat);
    map['lng'] = Variable<double>(lng);
    if (!nullToAbsent || nameEn != null) {
      map['name_en'] = Variable<String>(nameEn);
    }
    if (!nullToAbsent || nameJa != null) {
      map['name_ja'] = Variable<String>(nameJa);
    }
    if (!nullToAbsent || addressEn != null) {
      map['address_en'] = Variable<String>(addressEn);
    }
    if (!nullToAbsent || addressJa != null) {
      map['address_ja'] = Variable<String>(addressJa);
    }
    if (!nullToAbsent || phone != null) {
      map['phone'] = Variable<String>(phone);
    }
    map['fetched_at'] = Variable<DateTime>(fetchedAt);
    return map;
  }

  GoogleCacheCompanion toCompanion(bool nullToAbsent) {
    return GoogleCacheCompanion(
      googlePlaceId: Value(googlePlaceId),
      lat: Value(lat),
      lng: Value(lng),
      nameEn: nameEn == null && nullToAbsent
          ? const Value.absent()
          : Value(nameEn),
      nameJa: nameJa == null && nullToAbsent
          ? const Value.absent()
          : Value(nameJa),
      addressEn: addressEn == null && nullToAbsent
          ? const Value.absent()
          : Value(addressEn),
      addressJa: addressJa == null && nullToAbsent
          ? const Value.absent()
          : Value(addressJa),
      phone: phone == null && nullToAbsent
          ? const Value.absent()
          : Value(phone),
      fetchedAt: Value(fetchedAt),
    );
  }

  factory GoogleCacheData.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return GoogleCacheData(
      googlePlaceId: serializer.fromJson<String>(json['googlePlaceId']),
      lat: serializer.fromJson<double>(json['lat']),
      lng: serializer.fromJson<double>(json['lng']),
      nameEn: serializer.fromJson<String?>(json['nameEn']),
      nameJa: serializer.fromJson<String?>(json['nameJa']),
      addressEn: serializer.fromJson<String?>(json['addressEn']),
      addressJa: serializer.fromJson<String?>(json['addressJa']),
      phone: serializer.fromJson<String?>(json['phone']),
      fetchedAt: serializer.fromJson<DateTime>(json['fetchedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'googlePlaceId': serializer.toJson<String>(googlePlaceId),
      'lat': serializer.toJson<double>(lat),
      'lng': serializer.toJson<double>(lng),
      'nameEn': serializer.toJson<String?>(nameEn),
      'nameJa': serializer.toJson<String?>(nameJa),
      'addressEn': serializer.toJson<String?>(addressEn),
      'addressJa': serializer.toJson<String?>(addressJa),
      'phone': serializer.toJson<String?>(phone),
      'fetchedAt': serializer.toJson<DateTime>(fetchedAt),
    };
  }

  GoogleCacheData copyWith({
    String? googlePlaceId,
    double? lat,
    double? lng,
    Value<String?> nameEn = const Value.absent(),
    Value<String?> nameJa = const Value.absent(),
    Value<String?> addressEn = const Value.absent(),
    Value<String?> addressJa = const Value.absent(),
    Value<String?> phone = const Value.absent(),
    DateTime? fetchedAt,
  }) => GoogleCacheData(
    googlePlaceId: googlePlaceId ?? this.googlePlaceId,
    lat: lat ?? this.lat,
    lng: lng ?? this.lng,
    nameEn: nameEn.present ? nameEn.value : this.nameEn,
    nameJa: nameJa.present ? nameJa.value : this.nameJa,
    addressEn: addressEn.present ? addressEn.value : this.addressEn,
    addressJa: addressJa.present ? addressJa.value : this.addressJa,
    phone: phone.present ? phone.value : this.phone,
    fetchedAt: fetchedAt ?? this.fetchedAt,
  );
  GoogleCacheData copyWithCompanion(GoogleCacheCompanion data) {
    return GoogleCacheData(
      googlePlaceId: data.googlePlaceId.present
          ? data.googlePlaceId.value
          : this.googlePlaceId,
      lat: data.lat.present ? data.lat.value : this.lat,
      lng: data.lng.present ? data.lng.value : this.lng,
      nameEn: data.nameEn.present ? data.nameEn.value : this.nameEn,
      nameJa: data.nameJa.present ? data.nameJa.value : this.nameJa,
      addressEn: data.addressEn.present ? data.addressEn.value : this.addressEn,
      addressJa: data.addressJa.present ? data.addressJa.value : this.addressJa,
      phone: data.phone.present ? data.phone.value : this.phone,
      fetchedAt: data.fetchedAt.present ? data.fetchedAt.value : this.fetchedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('GoogleCacheData(')
          ..write('googlePlaceId: $googlePlaceId, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('nameEn: $nameEn, ')
          ..write('nameJa: $nameJa, ')
          ..write('addressEn: $addressEn, ')
          ..write('addressJa: $addressJa, ')
          ..write('phone: $phone, ')
          ..write('fetchedAt: $fetchedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    googlePlaceId,
    lat,
    lng,
    nameEn,
    nameJa,
    addressEn,
    addressJa,
    phone,
    fetchedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is GoogleCacheData &&
          other.googlePlaceId == this.googlePlaceId &&
          other.lat == this.lat &&
          other.lng == this.lng &&
          other.nameEn == this.nameEn &&
          other.nameJa == this.nameJa &&
          other.addressEn == this.addressEn &&
          other.addressJa == this.addressJa &&
          other.phone == this.phone &&
          other.fetchedAt == this.fetchedAt);
}

class GoogleCacheCompanion extends UpdateCompanion<GoogleCacheData> {
  final Value<String> googlePlaceId;
  final Value<double> lat;
  final Value<double> lng;
  final Value<String?> nameEn;
  final Value<String?> nameJa;
  final Value<String?> addressEn;
  final Value<String?> addressJa;
  final Value<String?> phone;
  final Value<DateTime> fetchedAt;
  final Value<int> rowid;
  const GoogleCacheCompanion({
    this.googlePlaceId = const Value.absent(),
    this.lat = const Value.absent(),
    this.lng = const Value.absent(),
    this.nameEn = const Value.absent(),
    this.nameJa = const Value.absent(),
    this.addressEn = const Value.absent(),
    this.addressJa = const Value.absent(),
    this.phone = const Value.absent(),
    this.fetchedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  GoogleCacheCompanion.insert({
    required String googlePlaceId,
    required double lat,
    required double lng,
    this.nameEn = const Value.absent(),
    this.nameJa = const Value.absent(),
    this.addressEn = const Value.absent(),
    this.addressJa = const Value.absent(),
    this.phone = const Value.absent(),
    required DateTime fetchedAt,
    this.rowid = const Value.absent(),
  }) : googlePlaceId = Value(googlePlaceId),
       lat = Value(lat),
       lng = Value(lng),
       fetchedAt = Value(fetchedAt);
  static Insertable<GoogleCacheData> custom({
    Expression<String>? googlePlaceId,
    Expression<double>? lat,
    Expression<double>? lng,
    Expression<String>? nameEn,
    Expression<String>? nameJa,
    Expression<String>? addressEn,
    Expression<String>? addressJa,
    Expression<String>? phone,
    Expression<DateTime>? fetchedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (googlePlaceId != null) 'google_place_id': googlePlaceId,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      if (nameEn != null) 'name_en': nameEn,
      if (nameJa != null) 'name_ja': nameJa,
      if (addressEn != null) 'address_en': addressEn,
      if (addressJa != null) 'address_ja': addressJa,
      if (phone != null) 'phone': phone,
      if (fetchedAt != null) 'fetched_at': fetchedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  GoogleCacheCompanion copyWith({
    Value<String>? googlePlaceId,
    Value<double>? lat,
    Value<double>? lng,
    Value<String?>? nameEn,
    Value<String?>? nameJa,
    Value<String?>? addressEn,
    Value<String?>? addressJa,
    Value<String?>? phone,
    Value<DateTime>? fetchedAt,
    Value<int>? rowid,
  }) {
    return GoogleCacheCompanion(
      googlePlaceId: googlePlaceId ?? this.googlePlaceId,
      lat: lat ?? this.lat,
      lng: lng ?? this.lng,
      nameEn: nameEn ?? this.nameEn,
      nameJa: nameJa ?? this.nameJa,
      addressEn: addressEn ?? this.addressEn,
      addressJa: addressJa ?? this.addressJa,
      phone: phone ?? this.phone,
      fetchedAt: fetchedAt ?? this.fetchedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (googlePlaceId.present) {
      map['google_place_id'] = Variable<String>(googlePlaceId.value);
    }
    if (lat.present) {
      map['lat'] = Variable<double>(lat.value);
    }
    if (lng.present) {
      map['lng'] = Variable<double>(lng.value);
    }
    if (nameEn.present) {
      map['name_en'] = Variable<String>(nameEn.value);
    }
    if (nameJa.present) {
      map['name_ja'] = Variable<String>(nameJa.value);
    }
    if (addressEn.present) {
      map['address_en'] = Variable<String>(addressEn.value);
    }
    if (addressJa.present) {
      map['address_ja'] = Variable<String>(addressJa.value);
    }
    if (phone.present) {
      map['phone'] = Variable<String>(phone.value);
    }
    if (fetchedAt.present) {
      map['fetched_at'] = Variable<DateTime>(fetchedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('GoogleCacheCompanion(')
          ..write('googlePlaceId: $googlePlaceId, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('nameEn: $nameEn, ')
          ..write('nameJa: $nameJa, ')
          ..write('addressEn: $addressEn, ')
          ..write('addressJa: $addressJa, ')
          ..write('phone: $phone, ')
          ..write('fetchedAt: $fetchedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PlaceListsTable extends PlaceLists
    with TableInfo<$PlaceListsTable, PlaceList> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PlaceListsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _nameMeta = const VerificationMeta('name');
  @override
  late final GeneratedColumn<String> name = GeneratedColumn<String>(
    'name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _systemKeyMeta = const VerificationMeta(
    'systemKey',
  );
  @override
  late final GeneratedColumn<String> systemKey = GeneratedColumn<String>(
    'system_key',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _sortOrderMeta = const VerificationMeta(
    'sortOrder',
  );
  @override
  late final GeneratedColumn<int> sortOrder = GeneratedColumn<int>(
    'sort_order',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  @override
  List<GeneratedColumn> get $columns => [id, name, systemKey, sortOrder];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'place_lists';
  @override
  VerificationContext validateIntegrity(
    Insertable<PlaceList> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('name')) {
      context.handle(
        _nameMeta,
        name.isAcceptableOrUnknown(data['name']!, _nameMeta),
      );
    } else if (isInserting) {
      context.missing(_nameMeta);
    }
    if (data.containsKey('system_key')) {
      context.handle(
        _systemKeyMeta,
        systemKey.isAcceptableOrUnknown(data['system_key']!, _systemKeyMeta),
      );
    }
    if (data.containsKey('sort_order')) {
      context.handle(
        _sortOrderMeta,
        sortOrder.isAcceptableOrUnknown(data['sort_order']!, _sortOrderMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  PlaceList map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return PlaceList(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      name: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}name'],
      )!,
      systemKey: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}system_key'],
      ),
      sortOrder: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}sort_order'],
      )!,
    );
  }

  @override
  $PlaceListsTable createAlias(String alias) {
    return $PlaceListsTable(attachedDatabase, alias);
  }
}

class PlaceList extends DataClass implements Insertable<PlaceList> {
  final String id;
  final String name;
  final String? systemKey;
  final int sortOrder;
  const PlaceList({
    required this.id,
    required this.name,
    this.systemKey,
    required this.sortOrder,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['name'] = Variable<String>(name);
    if (!nullToAbsent || systemKey != null) {
      map['system_key'] = Variable<String>(systemKey);
    }
    map['sort_order'] = Variable<int>(sortOrder);
    return map;
  }

  PlaceListsCompanion toCompanion(bool nullToAbsent) {
    return PlaceListsCompanion(
      id: Value(id),
      name: Value(name),
      systemKey: systemKey == null && nullToAbsent
          ? const Value.absent()
          : Value(systemKey),
      sortOrder: Value(sortOrder),
    );
  }

  factory PlaceList.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return PlaceList(
      id: serializer.fromJson<String>(json['id']),
      name: serializer.fromJson<String>(json['name']),
      systemKey: serializer.fromJson<String?>(json['systemKey']),
      sortOrder: serializer.fromJson<int>(json['sortOrder']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'name': serializer.toJson<String>(name),
      'systemKey': serializer.toJson<String?>(systemKey),
      'sortOrder': serializer.toJson<int>(sortOrder),
    };
  }

  PlaceList copyWith({
    String? id,
    String? name,
    Value<String?> systemKey = const Value.absent(),
    int? sortOrder,
  }) => PlaceList(
    id: id ?? this.id,
    name: name ?? this.name,
    systemKey: systemKey.present ? systemKey.value : this.systemKey,
    sortOrder: sortOrder ?? this.sortOrder,
  );
  PlaceList copyWithCompanion(PlaceListsCompanion data) {
    return PlaceList(
      id: data.id.present ? data.id.value : this.id,
      name: data.name.present ? data.name.value : this.name,
      systemKey: data.systemKey.present ? data.systemKey.value : this.systemKey,
      sortOrder: data.sortOrder.present ? data.sortOrder.value : this.sortOrder,
    );
  }

  @override
  String toString() {
    return (StringBuffer('PlaceList(')
          ..write('id: $id, ')
          ..write('name: $name, ')
          ..write('systemKey: $systemKey, ')
          ..write('sortOrder: $sortOrder')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(id, name, systemKey, sortOrder);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is PlaceList &&
          other.id == this.id &&
          other.name == this.name &&
          other.systemKey == this.systemKey &&
          other.sortOrder == this.sortOrder);
}

class PlaceListsCompanion extends UpdateCompanion<PlaceList> {
  final Value<String> id;
  final Value<String> name;
  final Value<String?> systemKey;
  final Value<int> sortOrder;
  final Value<int> rowid;
  const PlaceListsCompanion({
    this.id = const Value.absent(),
    this.name = const Value.absent(),
    this.systemKey = const Value.absent(),
    this.sortOrder = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PlaceListsCompanion.insert({
    required String id,
    required String name,
    this.systemKey = const Value.absent(),
    this.sortOrder = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       name = Value(name);
  static Insertable<PlaceList> custom({
    Expression<String>? id,
    Expression<String>? name,
    Expression<String>? systemKey,
    Expression<int>? sortOrder,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (name != null) 'name': name,
      if (systemKey != null) 'system_key': systemKey,
      if (sortOrder != null) 'sort_order': sortOrder,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PlaceListsCompanion copyWith({
    Value<String>? id,
    Value<String>? name,
    Value<String?>? systemKey,
    Value<int>? sortOrder,
    Value<int>? rowid,
  }) {
    return PlaceListsCompanion(
      id: id ?? this.id,
      name: name ?? this.name,
      systemKey: systemKey ?? this.systemKey,
      sortOrder: sortOrder ?? this.sortOrder,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (name.present) {
      map['name'] = Variable<String>(name.value);
    }
    if (systemKey.present) {
      map['system_key'] = Variable<String>(systemKey.value);
    }
    if (sortOrder.present) {
      map['sort_order'] = Variable<int>(sortOrder.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PlaceListsCompanion(')
          ..write('id: $id, ')
          ..write('name: $name, ')
          ..write('systemKey: $systemKey, ')
          ..write('sortOrder: $sortOrder, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PlaceListEntriesTable extends PlaceListEntries
    with TableInfo<$PlaceListEntriesTable, PlaceListEntry> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PlaceListEntriesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _listIdMeta = const VerificationMeta('listId');
  @override
  late final GeneratedColumn<String> listId = GeneratedColumn<String>(
    'list_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'REFERENCES place_lists (id)',
    ),
  );
  static const VerificationMeta _placeIdMeta = const VerificationMeta(
    'placeId',
  );
  @override
  late final GeneratedColumn<String> placeId = GeneratedColumn<String>(
    'place_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'REFERENCES places (id)',
    ),
  );
  static const VerificationMeta _addedAtMeta = const VerificationMeta(
    'addedAt',
  );
  @override
  late final GeneratedColumn<DateTime> addedAt = GeneratedColumn<DateTime>(
    'added_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [listId, placeId, addedAt];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'place_list_entries';
  @override
  VerificationContext validateIntegrity(
    Insertable<PlaceListEntry> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('list_id')) {
      context.handle(
        _listIdMeta,
        listId.isAcceptableOrUnknown(data['list_id']!, _listIdMeta),
      );
    } else if (isInserting) {
      context.missing(_listIdMeta);
    }
    if (data.containsKey('place_id')) {
      context.handle(
        _placeIdMeta,
        placeId.isAcceptableOrUnknown(data['place_id']!, _placeIdMeta),
      );
    } else if (isInserting) {
      context.missing(_placeIdMeta);
    }
    if (data.containsKey('added_at')) {
      context.handle(
        _addedAtMeta,
        addedAt.isAcceptableOrUnknown(data['added_at']!, _addedAtMeta),
      );
    } else if (isInserting) {
      context.missing(_addedAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {listId, placeId};
  @override
  PlaceListEntry map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return PlaceListEntry(
      listId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}list_id'],
      )!,
      placeId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}place_id'],
      )!,
      addedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}added_at'],
      )!,
    );
  }

  @override
  $PlaceListEntriesTable createAlias(String alias) {
    return $PlaceListEntriesTable(attachedDatabase, alias);
  }
}

class PlaceListEntry extends DataClass implements Insertable<PlaceListEntry> {
  final String listId;
  final String placeId;
  final DateTime addedAt;
  const PlaceListEntry({
    required this.listId,
    required this.placeId,
    required this.addedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['list_id'] = Variable<String>(listId);
    map['place_id'] = Variable<String>(placeId);
    map['added_at'] = Variable<DateTime>(addedAt);
    return map;
  }

  PlaceListEntriesCompanion toCompanion(bool nullToAbsent) {
    return PlaceListEntriesCompanion(
      listId: Value(listId),
      placeId: Value(placeId),
      addedAt: Value(addedAt),
    );
  }

  factory PlaceListEntry.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return PlaceListEntry(
      listId: serializer.fromJson<String>(json['listId']),
      placeId: serializer.fromJson<String>(json['placeId']),
      addedAt: serializer.fromJson<DateTime>(json['addedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'listId': serializer.toJson<String>(listId),
      'placeId': serializer.toJson<String>(placeId),
      'addedAt': serializer.toJson<DateTime>(addedAt),
    };
  }

  PlaceListEntry copyWith({
    String? listId,
    String? placeId,
    DateTime? addedAt,
  }) => PlaceListEntry(
    listId: listId ?? this.listId,
    placeId: placeId ?? this.placeId,
    addedAt: addedAt ?? this.addedAt,
  );
  PlaceListEntry copyWithCompanion(PlaceListEntriesCompanion data) {
    return PlaceListEntry(
      listId: data.listId.present ? data.listId.value : this.listId,
      placeId: data.placeId.present ? data.placeId.value : this.placeId,
      addedAt: data.addedAt.present ? data.addedAt.value : this.addedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('PlaceListEntry(')
          ..write('listId: $listId, ')
          ..write('placeId: $placeId, ')
          ..write('addedAt: $addedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(listId, placeId, addedAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is PlaceListEntry &&
          other.listId == this.listId &&
          other.placeId == this.placeId &&
          other.addedAt == this.addedAt);
}

class PlaceListEntriesCompanion extends UpdateCompanion<PlaceListEntry> {
  final Value<String> listId;
  final Value<String> placeId;
  final Value<DateTime> addedAt;
  final Value<int> rowid;
  const PlaceListEntriesCompanion({
    this.listId = const Value.absent(),
    this.placeId = const Value.absent(),
    this.addedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PlaceListEntriesCompanion.insert({
    required String listId,
    required String placeId,
    required DateTime addedAt,
    this.rowid = const Value.absent(),
  }) : listId = Value(listId),
       placeId = Value(placeId),
       addedAt = Value(addedAt);
  static Insertable<PlaceListEntry> custom({
    Expression<String>? listId,
    Expression<String>? placeId,
    Expression<DateTime>? addedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (listId != null) 'list_id': listId,
      if (placeId != null) 'place_id': placeId,
      if (addedAt != null) 'added_at': addedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PlaceListEntriesCompanion copyWith({
    Value<String>? listId,
    Value<String>? placeId,
    Value<DateTime>? addedAt,
    Value<int>? rowid,
  }) {
    return PlaceListEntriesCompanion(
      listId: listId ?? this.listId,
      placeId: placeId ?? this.placeId,
      addedAt: addedAt ?? this.addedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (listId.present) {
      map['list_id'] = Variable<String>(listId.value);
    }
    if (placeId.present) {
      map['place_id'] = Variable<String>(placeId.value);
    }
    if (addedAt.present) {
      map['added_at'] = Variable<DateTime>(addedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PlaceListEntriesCompanion(')
          ..write('listId: $listId, ')
          ..write('placeId: $placeId, ')
          ..write('addedAt: $addedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $SuggestionsTable extends Suggestions
    with TableInfo<$SuggestionsTable, Suggestion> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SuggestionsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadJsonMeta = const VerificationMeta(
    'payloadJson',
  );
  @override
  late final GeneratedColumn<String> payloadJson = GeneratedColumn<String>(
    'payload_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _scoreMeta = const VerificationMeta('score');
  @override
  late final GeneratedColumn<double> score = GeneratedColumn<double>(
    'score',
    aliasedName,
    false,
    type: DriftSqlType.double,
    requiredDuringInsert: true,
  );
  @override
  late final GeneratedColumnWithTypeConverter<SuggestionStatus, String> status =
      GeneratedColumn<String>(
        'status',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
        defaultValue: Constant(SuggestionStatus.pending.name),
      ).withConverter<SuggestionStatus>($SuggestionsTable.$converterstatus);
  static const VerificationMeta _bubbleIdMeta = const VerificationMeta(
    'bubbleId',
  );
  @override
  late final GeneratedColumn<String> bubbleId = GeneratedColumn<String>(
    'bubble_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _resolvedPlaceIdMeta = const VerificationMeta(
    'resolvedPlaceId',
  );
  @override
  late final GeneratedColumn<String> resolvedPlaceId = GeneratedColumn<String>(
    'resolved_place_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    payloadJson,
    score,
    status,
    bubbleId,
    resolvedPlaceId,
    createdAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'suggestions';
  @override
  VerificationContext validateIntegrity(
    Insertable<Suggestion> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('payload_json')) {
      context.handle(
        _payloadJsonMeta,
        payloadJson.isAcceptableOrUnknown(
          data['payload_json']!,
          _payloadJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadJsonMeta);
    }
    if (data.containsKey('score')) {
      context.handle(
        _scoreMeta,
        score.isAcceptableOrUnknown(data['score']!, _scoreMeta),
      );
    } else if (isInserting) {
      context.missing(_scoreMeta);
    }
    if (data.containsKey('bubble_id')) {
      context.handle(
        _bubbleIdMeta,
        bubbleId.isAcceptableOrUnknown(data['bubble_id']!, _bubbleIdMeta),
      );
    }
    if (data.containsKey('resolved_place_id')) {
      context.handle(
        _resolvedPlaceIdMeta,
        resolvedPlaceId.isAcceptableOrUnknown(
          data['resolved_place_id']!,
          _resolvedPlaceIdMeta,
        ),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Suggestion map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Suggestion(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      payloadJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_json'],
      )!,
      score: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}score'],
      )!,
      status: $SuggestionsTable.$converterstatus.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}status'],
        )!,
      ),
      bubbleId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}bubble_id'],
      ),
      resolvedPlaceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}resolved_place_id'],
      ),
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $SuggestionsTable createAlias(String alias) {
    return $SuggestionsTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<SuggestionStatus, String, String> $converterstatus =
      const EnumNameConverter<SuggestionStatus>(SuggestionStatus.values);
}

class Suggestion extends DataClass implements Insertable<Suggestion> {
  final String id;
  final String payloadJson;
  final double score;
  final SuggestionStatus status;
  final String? bubbleId;
  final String? resolvedPlaceId;
  final DateTime createdAt;
  const Suggestion({
    required this.id,
    required this.payloadJson,
    required this.score,
    required this.status,
    this.bubbleId,
    this.resolvedPlaceId,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['payload_json'] = Variable<String>(payloadJson);
    map['score'] = Variable<double>(score);
    {
      map['status'] = Variable<String>(
        $SuggestionsTable.$converterstatus.toSql(status),
      );
    }
    if (!nullToAbsent || bubbleId != null) {
      map['bubble_id'] = Variable<String>(bubbleId);
    }
    if (!nullToAbsent || resolvedPlaceId != null) {
      map['resolved_place_id'] = Variable<String>(resolvedPlaceId);
    }
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  SuggestionsCompanion toCompanion(bool nullToAbsent) {
    return SuggestionsCompanion(
      id: Value(id),
      payloadJson: Value(payloadJson),
      score: Value(score),
      status: Value(status),
      bubbleId: bubbleId == null && nullToAbsent
          ? const Value.absent()
          : Value(bubbleId),
      resolvedPlaceId: resolvedPlaceId == null && nullToAbsent
          ? const Value.absent()
          : Value(resolvedPlaceId),
      createdAt: Value(createdAt),
    );
  }

  factory Suggestion.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Suggestion(
      id: serializer.fromJson<String>(json['id']),
      payloadJson: serializer.fromJson<String>(json['payloadJson']),
      score: serializer.fromJson<double>(json['score']),
      status: $SuggestionsTable.$converterstatus.fromJson(
        serializer.fromJson<String>(json['status']),
      ),
      bubbleId: serializer.fromJson<String?>(json['bubbleId']),
      resolvedPlaceId: serializer.fromJson<String?>(json['resolvedPlaceId']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'payloadJson': serializer.toJson<String>(payloadJson),
      'score': serializer.toJson<double>(score),
      'status': serializer.toJson<String>(
        $SuggestionsTable.$converterstatus.toJson(status),
      ),
      'bubbleId': serializer.toJson<String?>(bubbleId),
      'resolvedPlaceId': serializer.toJson<String?>(resolvedPlaceId),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  Suggestion copyWith({
    String? id,
    String? payloadJson,
    double? score,
    SuggestionStatus? status,
    Value<String?> bubbleId = const Value.absent(),
    Value<String?> resolvedPlaceId = const Value.absent(),
    DateTime? createdAt,
  }) => Suggestion(
    id: id ?? this.id,
    payloadJson: payloadJson ?? this.payloadJson,
    score: score ?? this.score,
    status: status ?? this.status,
    bubbleId: bubbleId.present ? bubbleId.value : this.bubbleId,
    resolvedPlaceId: resolvedPlaceId.present
        ? resolvedPlaceId.value
        : this.resolvedPlaceId,
    createdAt: createdAt ?? this.createdAt,
  );
  Suggestion copyWithCompanion(SuggestionsCompanion data) {
    return Suggestion(
      id: data.id.present ? data.id.value : this.id,
      payloadJson: data.payloadJson.present
          ? data.payloadJson.value
          : this.payloadJson,
      score: data.score.present ? data.score.value : this.score,
      status: data.status.present ? data.status.value : this.status,
      bubbleId: data.bubbleId.present ? data.bubbleId.value : this.bubbleId,
      resolvedPlaceId: data.resolvedPlaceId.present
          ? data.resolvedPlaceId.value
          : this.resolvedPlaceId,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Suggestion(')
          ..write('id: $id, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('score: $score, ')
          ..write('status: $status, ')
          ..write('bubbleId: $bubbleId, ')
          ..write('resolvedPlaceId: $resolvedPlaceId, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    payloadJson,
    score,
    status,
    bubbleId,
    resolvedPlaceId,
    createdAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Suggestion &&
          other.id == this.id &&
          other.payloadJson == this.payloadJson &&
          other.score == this.score &&
          other.status == this.status &&
          other.bubbleId == this.bubbleId &&
          other.resolvedPlaceId == this.resolvedPlaceId &&
          other.createdAt == this.createdAt);
}

class SuggestionsCompanion extends UpdateCompanion<Suggestion> {
  final Value<String> id;
  final Value<String> payloadJson;
  final Value<double> score;
  final Value<SuggestionStatus> status;
  final Value<String?> bubbleId;
  final Value<String?> resolvedPlaceId;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const SuggestionsCompanion({
    this.id = const Value.absent(),
    this.payloadJson = const Value.absent(),
    this.score = const Value.absent(),
    this.status = const Value.absent(),
    this.bubbleId = const Value.absent(),
    this.resolvedPlaceId = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SuggestionsCompanion.insert({
    required String id,
    required String payloadJson,
    required double score,
    this.status = const Value.absent(),
    this.bubbleId = const Value.absent(),
    this.resolvedPlaceId = const Value.absent(),
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       payloadJson = Value(payloadJson),
       score = Value(score),
       createdAt = Value(createdAt);
  static Insertable<Suggestion> custom({
    Expression<String>? id,
    Expression<String>? payloadJson,
    Expression<double>? score,
    Expression<String>? status,
    Expression<String>? bubbleId,
    Expression<String>? resolvedPlaceId,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (payloadJson != null) 'payload_json': payloadJson,
      if (score != null) 'score': score,
      if (status != null) 'status': status,
      if (bubbleId != null) 'bubble_id': bubbleId,
      if (resolvedPlaceId != null) 'resolved_place_id': resolvedPlaceId,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SuggestionsCompanion copyWith({
    Value<String>? id,
    Value<String>? payloadJson,
    Value<double>? score,
    Value<SuggestionStatus>? status,
    Value<String?>? bubbleId,
    Value<String?>? resolvedPlaceId,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return SuggestionsCompanion(
      id: id ?? this.id,
      payloadJson: payloadJson ?? this.payloadJson,
      score: score ?? this.score,
      status: status ?? this.status,
      bubbleId: bubbleId ?? this.bubbleId,
      resolvedPlaceId: resolvedPlaceId ?? this.resolvedPlaceId,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (payloadJson.present) {
      map['payload_json'] = Variable<String>(payloadJson.value);
    }
    if (score.present) {
      map['score'] = Variable<double>(score.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(
        $SuggestionsTable.$converterstatus.toSql(status.value),
      );
    }
    if (bubbleId.present) {
      map['bubble_id'] = Variable<String>(bubbleId.value);
    }
    if (resolvedPlaceId.present) {
      map['resolved_place_id'] = Variable<String>(resolvedPlaceId.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SuggestionsCompanion(')
          ..write('id: $id, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('score: $score, ')
          ..write('status: $status, ')
          ..write('bubbleId: $bubbleId, ')
          ..write('resolvedPlaceId: $resolvedPlaceId, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $LocalDirectionsTable extends LocalDirections
    with TableInfo<$LocalDirectionsTable, LocalDirection> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $LocalDirectionsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _destPlaceIdMeta = const VerificationMeta(
    'destPlaceId',
  );
  @override
  late final GeneratedColumn<String> destPlaceId = GeneratedColumn<String>(
    'dest_place_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _destNameJaMeta = const VerificationMeta(
    'destNameJa',
  );
  @override
  late final GeneratedColumn<String> destNameJa = GeneratedColumn<String>(
    'dest_name_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _destNameEnMeta = const VerificationMeta(
    'destNameEn',
  );
  @override
  late final GeneratedColumn<String> destNameEn = GeneratedColumn<String>(
    'dest_name_en',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _quoteJaMeta = const VerificationMeta(
    'quoteJa',
  );
  @override
  late final GeneratedColumn<String> quoteJa = GeneratedColumn<String>(
    'quote_ja',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _stepsJsonMeta = const VerificationMeta(
    'stepsJson',
  );
  @override
  late final GeneratedColumn<String> stepsJson = GeneratedColumn<String>(
    'steps_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _followIndexMeta = const VerificationMeta(
    'followIndex',
  );
  @override
  late final GeneratedColumn<int> followIndex = GeneratedColumn<int>(
    'follow_index',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _doneMeta = const VerificationMeta('done');
  @override
  late final GeneratedColumn<bool> done = GeneratedColumn<bool>(
    'done',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("done" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    destPlaceId,
    destNameJa,
    destNameEn,
    quoteJa,
    stepsJson,
    followIndex,
    done,
    createdAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'local_directions';
  @override
  VerificationContext validateIntegrity(
    Insertable<LocalDirection> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('dest_place_id')) {
      context.handle(
        _destPlaceIdMeta,
        destPlaceId.isAcceptableOrUnknown(
          data['dest_place_id']!,
          _destPlaceIdMeta,
        ),
      );
    }
    if (data.containsKey('dest_name_ja')) {
      context.handle(
        _destNameJaMeta,
        destNameJa.isAcceptableOrUnknown(
          data['dest_name_ja']!,
          _destNameJaMeta,
        ),
      );
    }
    if (data.containsKey('dest_name_en')) {
      context.handle(
        _destNameEnMeta,
        destNameEn.isAcceptableOrUnknown(
          data['dest_name_en']!,
          _destNameEnMeta,
        ),
      );
    }
    if (data.containsKey('quote_ja')) {
      context.handle(
        _quoteJaMeta,
        quoteJa.isAcceptableOrUnknown(data['quote_ja']!, _quoteJaMeta),
      );
    }
    if (data.containsKey('steps_json')) {
      context.handle(
        _stepsJsonMeta,
        stepsJson.isAcceptableOrUnknown(data['steps_json']!, _stepsJsonMeta),
      );
    } else if (isInserting) {
      context.missing(_stepsJsonMeta);
    }
    if (data.containsKey('follow_index')) {
      context.handle(
        _followIndexMeta,
        followIndex.isAcceptableOrUnknown(
          data['follow_index']!,
          _followIndexMeta,
        ),
      );
    }
    if (data.containsKey('done')) {
      context.handle(
        _doneMeta,
        done.isAcceptableOrUnknown(data['done']!, _doneMeta),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  LocalDirection map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalDirection(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      destPlaceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}dest_place_id'],
      ),
      destNameJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}dest_name_ja'],
      ),
      destNameEn: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}dest_name_en'],
      ),
      quoteJa: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}quote_ja'],
      ),
      stepsJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}steps_json'],
      )!,
      followIndex: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}follow_index'],
      )!,
      done: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}done'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $LocalDirectionsTable createAlias(String alias) {
    return $LocalDirectionsTable(attachedDatabase, alias);
  }
}

class LocalDirection extends DataClass implements Insertable<LocalDirection> {
  final String id;
  final String? destPlaceId;
  final String? destNameJa;
  final String? destNameEn;
  final String? quoteJa;
  final String stepsJson;
  final int followIndex;
  final bool done;
  final DateTime createdAt;
  const LocalDirection({
    required this.id,
    this.destPlaceId,
    this.destNameJa,
    this.destNameEn,
    this.quoteJa,
    required this.stepsJson,
    required this.followIndex,
    required this.done,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    if (!nullToAbsent || destPlaceId != null) {
      map['dest_place_id'] = Variable<String>(destPlaceId);
    }
    if (!nullToAbsent || destNameJa != null) {
      map['dest_name_ja'] = Variable<String>(destNameJa);
    }
    if (!nullToAbsent || destNameEn != null) {
      map['dest_name_en'] = Variable<String>(destNameEn);
    }
    if (!nullToAbsent || quoteJa != null) {
      map['quote_ja'] = Variable<String>(quoteJa);
    }
    map['steps_json'] = Variable<String>(stepsJson);
    map['follow_index'] = Variable<int>(followIndex);
    map['done'] = Variable<bool>(done);
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  LocalDirectionsCompanion toCompanion(bool nullToAbsent) {
    return LocalDirectionsCompanion(
      id: Value(id),
      destPlaceId: destPlaceId == null && nullToAbsent
          ? const Value.absent()
          : Value(destPlaceId),
      destNameJa: destNameJa == null && nullToAbsent
          ? const Value.absent()
          : Value(destNameJa),
      destNameEn: destNameEn == null && nullToAbsent
          ? const Value.absent()
          : Value(destNameEn),
      quoteJa: quoteJa == null && nullToAbsent
          ? const Value.absent()
          : Value(quoteJa),
      stepsJson: Value(stepsJson),
      followIndex: Value(followIndex),
      done: Value(done),
      createdAt: Value(createdAt),
    );
  }

  factory LocalDirection.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalDirection(
      id: serializer.fromJson<String>(json['id']),
      destPlaceId: serializer.fromJson<String?>(json['destPlaceId']),
      destNameJa: serializer.fromJson<String?>(json['destNameJa']),
      destNameEn: serializer.fromJson<String?>(json['destNameEn']),
      quoteJa: serializer.fromJson<String?>(json['quoteJa']),
      stepsJson: serializer.fromJson<String>(json['stepsJson']),
      followIndex: serializer.fromJson<int>(json['followIndex']),
      done: serializer.fromJson<bool>(json['done']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'destPlaceId': serializer.toJson<String?>(destPlaceId),
      'destNameJa': serializer.toJson<String?>(destNameJa),
      'destNameEn': serializer.toJson<String?>(destNameEn),
      'quoteJa': serializer.toJson<String?>(quoteJa),
      'stepsJson': serializer.toJson<String>(stepsJson),
      'followIndex': serializer.toJson<int>(followIndex),
      'done': serializer.toJson<bool>(done),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  LocalDirection copyWith({
    String? id,
    Value<String?> destPlaceId = const Value.absent(),
    Value<String?> destNameJa = const Value.absent(),
    Value<String?> destNameEn = const Value.absent(),
    Value<String?> quoteJa = const Value.absent(),
    String? stepsJson,
    int? followIndex,
    bool? done,
    DateTime? createdAt,
  }) => LocalDirection(
    id: id ?? this.id,
    destPlaceId: destPlaceId.present ? destPlaceId.value : this.destPlaceId,
    destNameJa: destNameJa.present ? destNameJa.value : this.destNameJa,
    destNameEn: destNameEn.present ? destNameEn.value : this.destNameEn,
    quoteJa: quoteJa.present ? quoteJa.value : this.quoteJa,
    stepsJson: stepsJson ?? this.stepsJson,
    followIndex: followIndex ?? this.followIndex,
    done: done ?? this.done,
    createdAt: createdAt ?? this.createdAt,
  );
  LocalDirection copyWithCompanion(LocalDirectionsCompanion data) {
    return LocalDirection(
      id: data.id.present ? data.id.value : this.id,
      destPlaceId: data.destPlaceId.present
          ? data.destPlaceId.value
          : this.destPlaceId,
      destNameJa: data.destNameJa.present
          ? data.destNameJa.value
          : this.destNameJa,
      destNameEn: data.destNameEn.present
          ? data.destNameEn.value
          : this.destNameEn,
      quoteJa: data.quoteJa.present ? data.quoteJa.value : this.quoteJa,
      stepsJson: data.stepsJson.present ? data.stepsJson.value : this.stepsJson,
      followIndex: data.followIndex.present
          ? data.followIndex.value
          : this.followIndex,
      done: data.done.present ? data.done.value : this.done,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalDirection(')
          ..write('id: $id, ')
          ..write('destPlaceId: $destPlaceId, ')
          ..write('destNameJa: $destNameJa, ')
          ..write('destNameEn: $destNameEn, ')
          ..write('quoteJa: $quoteJa, ')
          ..write('stepsJson: $stepsJson, ')
          ..write('followIndex: $followIndex, ')
          ..write('done: $done, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    destPlaceId,
    destNameJa,
    destNameEn,
    quoteJa,
    stepsJson,
    followIndex,
    done,
    createdAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalDirection &&
          other.id == this.id &&
          other.destPlaceId == this.destPlaceId &&
          other.destNameJa == this.destNameJa &&
          other.destNameEn == this.destNameEn &&
          other.quoteJa == this.quoteJa &&
          other.stepsJson == this.stepsJson &&
          other.followIndex == this.followIndex &&
          other.done == this.done &&
          other.createdAt == this.createdAt);
}

class LocalDirectionsCompanion extends UpdateCompanion<LocalDirection> {
  final Value<String> id;
  final Value<String?> destPlaceId;
  final Value<String?> destNameJa;
  final Value<String?> destNameEn;
  final Value<String?> quoteJa;
  final Value<String> stepsJson;
  final Value<int> followIndex;
  final Value<bool> done;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const LocalDirectionsCompanion({
    this.id = const Value.absent(),
    this.destPlaceId = const Value.absent(),
    this.destNameJa = const Value.absent(),
    this.destNameEn = const Value.absent(),
    this.quoteJa = const Value.absent(),
    this.stepsJson = const Value.absent(),
    this.followIndex = const Value.absent(),
    this.done = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  LocalDirectionsCompanion.insert({
    required String id,
    this.destPlaceId = const Value.absent(),
    this.destNameJa = const Value.absent(),
    this.destNameEn = const Value.absent(),
    this.quoteJa = const Value.absent(),
    required String stepsJson,
    this.followIndex = const Value.absent(),
    this.done = const Value.absent(),
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       stepsJson = Value(stepsJson),
       createdAt = Value(createdAt);
  static Insertable<LocalDirection> custom({
    Expression<String>? id,
    Expression<String>? destPlaceId,
    Expression<String>? destNameJa,
    Expression<String>? destNameEn,
    Expression<String>? quoteJa,
    Expression<String>? stepsJson,
    Expression<int>? followIndex,
    Expression<bool>? done,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (destPlaceId != null) 'dest_place_id': destPlaceId,
      if (destNameJa != null) 'dest_name_ja': destNameJa,
      if (destNameEn != null) 'dest_name_en': destNameEn,
      if (quoteJa != null) 'quote_ja': quoteJa,
      if (stepsJson != null) 'steps_json': stepsJson,
      if (followIndex != null) 'follow_index': followIndex,
      if (done != null) 'done': done,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  LocalDirectionsCompanion copyWith({
    Value<String>? id,
    Value<String?>? destPlaceId,
    Value<String?>? destNameJa,
    Value<String?>? destNameEn,
    Value<String?>? quoteJa,
    Value<String>? stepsJson,
    Value<int>? followIndex,
    Value<bool>? done,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return LocalDirectionsCompanion(
      id: id ?? this.id,
      destPlaceId: destPlaceId ?? this.destPlaceId,
      destNameJa: destNameJa ?? this.destNameJa,
      destNameEn: destNameEn ?? this.destNameEn,
      quoteJa: quoteJa ?? this.quoteJa,
      stepsJson: stepsJson ?? this.stepsJson,
      followIndex: followIndex ?? this.followIndex,
      done: done ?? this.done,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (destPlaceId.present) {
      map['dest_place_id'] = Variable<String>(destPlaceId.value);
    }
    if (destNameJa.present) {
      map['dest_name_ja'] = Variable<String>(destNameJa.value);
    }
    if (destNameEn.present) {
      map['dest_name_en'] = Variable<String>(destNameEn.value);
    }
    if (quoteJa.present) {
      map['quote_ja'] = Variable<String>(quoteJa.value);
    }
    if (stepsJson.present) {
      map['steps_json'] = Variable<String>(stepsJson.value);
    }
    if (followIndex.present) {
      map['follow_index'] = Variable<int>(followIndex.value);
    }
    if (done.present) {
      map['done'] = Variable<bool>(done.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('LocalDirectionsCompanion(')
          ..write('id: $id, ')
          ..write('destPlaceId: $destPlaceId, ')
          ..write('destNameJa: $destNameJa, ')
          ..write('destNameEn: $destNameEn, ')
          ..write('quoteJa: $quoteJa, ')
          ..write('stepsJson: $stepsJson, ')
          ..write('followIndex: $followIndex, ')
          ..write('done: $done, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $TalkSessionsTable extends TalkSessions
    with TableInfo<$TalkSessionsTable, TalkSession> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $TalkSessionsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _startedAtMeta = const VerificationMeta(
    'startedAt',
  );
  @override
  late final GeneratedColumn<DateTime> startedAt = GeneratedColumn<DateTime>(
    'started_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _endedAtMeta = const VerificationMeta(
    'endedAt',
  );
  @override
  late final GeneratedColumn<DateTime> endedAt = GeneratedColumn<DateTime>(
    'ended_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _contextMeta = const VerificationMeta(
    'context',
  );
  @override
  late final GeneratedColumn<String> context = GeneratedColumn<String>(
    'context',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultValue: const Constant('general'),
  );
  static const VerificationMeta _modeMeta = const VerificationMeta('mode');
  @override
  late final GeneratedColumn<String> mode = GeneratedColumn<String>(
    'mode',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultValue: const Constant('auto'),
  );
  static const VerificationMeta _streamSecondsMeta = const VerificationMeta(
    'streamSeconds',
  );
  @override
  late final GeneratedColumn<int> streamSeconds = GeneratedColumn<int>(
    'stream_seconds',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    startedAt,
    endedAt,
    context,
    mode,
    streamSeconds,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'talk_sessions';
  @override
  VerificationContext validateIntegrity(
    Insertable<TalkSession> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('started_at')) {
      context.handle(
        _startedAtMeta,
        startedAt.isAcceptableOrUnknown(data['started_at']!, _startedAtMeta),
      );
    } else if (isInserting) {
      context.missing(_startedAtMeta);
    }
    if (data.containsKey('ended_at')) {
      context.handle(
        _endedAtMeta,
        endedAt.isAcceptableOrUnknown(data['ended_at']!, _endedAtMeta),
      );
    }
    if (data.containsKey('context')) {
      context.handle(
        _contextMeta,
        this.context.isAcceptableOrUnknown(data['context']!, _contextMeta),
      );
    }
    if (data.containsKey('mode')) {
      context.handle(
        _modeMeta,
        mode.isAcceptableOrUnknown(data['mode']!, _modeMeta),
      );
    }
    if (data.containsKey('stream_seconds')) {
      context.handle(
        _streamSecondsMeta,
        streamSeconds.isAcceptableOrUnknown(
          data['stream_seconds']!,
          _streamSecondsMeta,
        ),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  TalkSession map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return TalkSession(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      startedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}started_at'],
      )!,
      endedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}ended_at'],
      ),
      context: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}context'],
      )!,
      mode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}mode'],
      )!,
      streamSeconds: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}stream_seconds'],
      )!,
    );
  }

  @override
  $TalkSessionsTable createAlias(String alias) {
    return $TalkSessionsTable(attachedDatabase, alias);
  }
}

class TalkSession extends DataClass implements Insertable<TalkSession> {
  final String id;
  final DateTime startedAt;
  final DateTime? endedAt;
  final String context;
  final String mode;
  final int streamSeconds;
  const TalkSession({
    required this.id,
    required this.startedAt,
    this.endedAt,
    required this.context,
    required this.mode,
    required this.streamSeconds,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['started_at'] = Variable<DateTime>(startedAt);
    if (!nullToAbsent || endedAt != null) {
      map['ended_at'] = Variable<DateTime>(endedAt);
    }
    map['context'] = Variable<String>(context);
    map['mode'] = Variable<String>(mode);
    map['stream_seconds'] = Variable<int>(streamSeconds);
    return map;
  }

  TalkSessionsCompanion toCompanion(bool nullToAbsent) {
    return TalkSessionsCompanion(
      id: Value(id),
      startedAt: Value(startedAt),
      endedAt: endedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(endedAt),
      context: Value(context),
      mode: Value(mode),
      streamSeconds: Value(streamSeconds),
    );
  }

  factory TalkSession.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return TalkSession(
      id: serializer.fromJson<String>(json['id']),
      startedAt: serializer.fromJson<DateTime>(json['startedAt']),
      endedAt: serializer.fromJson<DateTime?>(json['endedAt']),
      context: serializer.fromJson<String>(json['context']),
      mode: serializer.fromJson<String>(json['mode']),
      streamSeconds: serializer.fromJson<int>(json['streamSeconds']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'startedAt': serializer.toJson<DateTime>(startedAt),
      'endedAt': serializer.toJson<DateTime?>(endedAt),
      'context': serializer.toJson<String>(context),
      'mode': serializer.toJson<String>(mode),
      'streamSeconds': serializer.toJson<int>(streamSeconds),
    };
  }

  TalkSession copyWith({
    String? id,
    DateTime? startedAt,
    Value<DateTime?> endedAt = const Value.absent(),
    String? context,
    String? mode,
    int? streamSeconds,
  }) => TalkSession(
    id: id ?? this.id,
    startedAt: startedAt ?? this.startedAt,
    endedAt: endedAt.present ? endedAt.value : this.endedAt,
    context: context ?? this.context,
    mode: mode ?? this.mode,
    streamSeconds: streamSeconds ?? this.streamSeconds,
  );
  TalkSession copyWithCompanion(TalkSessionsCompanion data) {
    return TalkSession(
      id: data.id.present ? data.id.value : this.id,
      startedAt: data.startedAt.present ? data.startedAt.value : this.startedAt,
      endedAt: data.endedAt.present ? data.endedAt.value : this.endedAt,
      context: data.context.present ? data.context.value : this.context,
      mode: data.mode.present ? data.mode.value : this.mode,
      streamSeconds: data.streamSeconds.present
          ? data.streamSeconds.value
          : this.streamSeconds,
    );
  }

  @override
  String toString() {
    return (StringBuffer('TalkSession(')
          ..write('id: $id, ')
          ..write('startedAt: $startedAt, ')
          ..write('endedAt: $endedAt, ')
          ..write('context: $context, ')
          ..write('mode: $mode, ')
          ..write('streamSeconds: $streamSeconds')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode =>
      Object.hash(id, startedAt, endedAt, context, mode, streamSeconds);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is TalkSession &&
          other.id == this.id &&
          other.startedAt == this.startedAt &&
          other.endedAt == this.endedAt &&
          other.context == this.context &&
          other.mode == this.mode &&
          other.streamSeconds == this.streamSeconds);
}

class TalkSessionsCompanion extends UpdateCompanion<TalkSession> {
  final Value<String> id;
  final Value<DateTime> startedAt;
  final Value<DateTime?> endedAt;
  final Value<String> context;
  final Value<String> mode;
  final Value<int> streamSeconds;
  final Value<int> rowid;
  const TalkSessionsCompanion({
    this.id = const Value.absent(),
    this.startedAt = const Value.absent(),
    this.endedAt = const Value.absent(),
    this.context = const Value.absent(),
    this.mode = const Value.absent(),
    this.streamSeconds = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  TalkSessionsCompanion.insert({
    required String id,
    required DateTime startedAt,
    this.endedAt = const Value.absent(),
    this.context = const Value.absent(),
    this.mode = const Value.absent(),
    this.streamSeconds = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       startedAt = Value(startedAt);
  static Insertable<TalkSession> custom({
    Expression<String>? id,
    Expression<DateTime>? startedAt,
    Expression<DateTime>? endedAt,
    Expression<String>? context,
    Expression<String>? mode,
    Expression<int>? streamSeconds,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (startedAt != null) 'started_at': startedAt,
      if (endedAt != null) 'ended_at': endedAt,
      if (context != null) 'context': context,
      if (mode != null) 'mode': mode,
      if (streamSeconds != null) 'stream_seconds': streamSeconds,
      if (rowid != null) 'rowid': rowid,
    });
  }

  TalkSessionsCompanion copyWith({
    Value<String>? id,
    Value<DateTime>? startedAt,
    Value<DateTime?>? endedAt,
    Value<String>? context,
    Value<String>? mode,
    Value<int>? streamSeconds,
    Value<int>? rowid,
  }) {
    return TalkSessionsCompanion(
      id: id ?? this.id,
      startedAt: startedAt ?? this.startedAt,
      endedAt: endedAt ?? this.endedAt,
      context: context ?? this.context,
      mode: mode ?? this.mode,
      streamSeconds: streamSeconds ?? this.streamSeconds,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (startedAt.present) {
      map['started_at'] = Variable<DateTime>(startedAt.value);
    }
    if (endedAt.present) {
      map['ended_at'] = Variable<DateTime>(endedAt.value);
    }
    if (context.present) {
      map['context'] = Variable<String>(context.value);
    }
    if (mode.present) {
      map['mode'] = Variable<String>(mode.value);
    }
    if (streamSeconds.present) {
      map['stream_seconds'] = Variable<int>(streamSeconds.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('TalkSessionsCompanion(')
          ..write('id: $id, ')
          ..write('startedAt: $startedAt, ')
          ..write('endedAt: $endedAt, ')
          ..write('context: $context, ')
          ..write('mode: $mode, ')
          ..write('streamSeconds: $streamSeconds, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $TalkBubblesTable extends TalkBubbles
    with TableInfo<$TalkBubblesTable, TalkBubble> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $TalkBubblesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _sessionIdMeta = const VerificationMeta(
    'sessionId',
  );
  @override
  late final GeneratedColumn<String> sessionId = GeneratedColumn<String>(
    'session_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'REFERENCES talk_sessions (id)',
    ),
  );
  static const VerificationMeta _speakerMeta = const VerificationMeta(
    'speaker',
  );
  @override
  late final GeneratedColumn<String> speaker = GeneratedColumn<String>(
    'speaker',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _srcTextMeta = const VerificationMeta(
    'srcText',
  );
  @override
  late final GeneratedColumn<String> srcText = GeneratedColumn<String>(
    'src_text',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _dstTextMeta = const VerificationMeta(
    'dstText',
  );
  @override
  late final GeneratedColumn<String> dstText = GeneratedColumn<String>(
    'dst_text',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _romajiMeta = const VerificationMeta('romaji');
  @override
  late final GeneratedColumn<String> romaji = GeneratedColumn<String>(
    'romaji',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _startedAtMeta = const VerificationMeta(
    'startedAt',
  );
  @override
  late final GeneratedColumn<DateTime> startedAt = GeneratedColumn<DateTime>(
    'started_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _favoritedMeta = const VerificationMeta(
    'favorited',
  );
  @override
  late final GeneratedColumn<bool> favorited = GeneratedColumn<bool>(
    'favorited',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("favorited" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _reportedMeta = const VerificationMeta(
    'reported',
  );
  @override
  late final GeneratedColumn<bool> reported = GeneratedColumn<bool>(
    'reported',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("reported" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    sessionId,
    speaker,
    srcText,
    dstText,
    romaji,
    startedAt,
    favorited,
    reported,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'talk_bubbles';
  @override
  VerificationContext validateIntegrity(
    Insertable<TalkBubble> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('session_id')) {
      context.handle(
        _sessionIdMeta,
        sessionId.isAcceptableOrUnknown(data['session_id']!, _sessionIdMeta),
      );
    } else if (isInserting) {
      context.missing(_sessionIdMeta);
    }
    if (data.containsKey('speaker')) {
      context.handle(
        _speakerMeta,
        speaker.isAcceptableOrUnknown(data['speaker']!, _speakerMeta),
      );
    } else if (isInserting) {
      context.missing(_speakerMeta);
    }
    if (data.containsKey('src_text')) {
      context.handle(
        _srcTextMeta,
        srcText.isAcceptableOrUnknown(data['src_text']!, _srcTextMeta),
      );
    } else if (isInserting) {
      context.missing(_srcTextMeta);
    }
    if (data.containsKey('dst_text')) {
      context.handle(
        _dstTextMeta,
        dstText.isAcceptableOrUnknown(data['dst_text']!, _dstTextMeta),
      );
    } else if (isInserting) {
      context.missing(_dstTextMeta);
    }
    if (data.containsKey('romaji')) {
      context.handle(
        _romajiMeta,
        romaji.isAcceptableOrUnknown(data['romaji']!, _romajiMeta),
      );
    }
    if (data.containsKey('started_at')) {
      context.handle(
        _startedAtMeta,
        startedAt.isAcceptableOrUnknown(data['started_at']!, _startedAtMeta),
      );
    } else if (isInserting) {
      context.missing(_startedAtMeta);
    }
    if (data.containsKey('favorited')) {
      context.handle(
        _favoritedMeta,
        favorited.isAcceptableOrUnknown(data['favorited']!, _favoritedMeta),
      );
    }
    if (data.containsKey('reported')) {
      context.handle(
        _reportedMeta,
        reported.isAcceptableOrUnknown(data['reported']!, _reportedMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  TalkBubble map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return TalkBubble(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      sessionId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}session_id'],
      )!,
      speaker: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}speaker'],
      )!,
      srcText: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}src_text'],
      )!,
      dstText: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}dst_text'],
      )!,
      romaji: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}romaji'],
      ),
      startedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}started_at'],
      )!,
      favorited: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}favorited'],
      )!,
      reported: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}reported'],
      )!,
    );
  }

  @override
  $TalkBubblesTable createAlias(String alias) {
    return $TalkBubblesTable(attachedDatabase, alias);
  }
}

class TalkBubble extends DataClass implements Insertable<TalkBubble> {
  final String id;
  final String sessionId;
  final String speaker;
  final String srcText;
  final String dstText;
  final String? romaji;
  final DateTime startedAt;
  final bool favorited;
  final bool reported;
  const TalkBubble({
    required this.id,
    required this.sessionId,
    required this.speaker,
    required this.srcText,
    required this.dstText,
    this.romaji,
    required this.startedAt,
    required this.favorited,
    required this.reported,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['session_id'] = Variable<String>(sessionId);
    map['speaker'] = Variable<String>(speaker);
    map['src_text'] = Variable<String>(srcText);
    map['dst_text'] = Variable<String>(dstText);
    if (!nullToAbsent || romaji != null) {
      map['romaji'] = Variable<String>(romaji);
    }
    map['started_at'] = Variable<DateTime>(startedAt);
    map['favorited'] = Variable<bool>(favorited);
    map['reported'] = Variable<bool>(reported);
    return map;
  }

  TalkBubblesCompanion toCompanion(bool nullToAbsent) {
    return TalkBubblesCompanion(
      id: Value(id),
      sessionId: Value(sessionId),
      speaker: Value(speaker),
      srcText: Value(srcText),
      dstText: Value(dstText),
      romaji: romaji == null && nullToAbsent
          ? const Value.absent()
          : Value(romaji),
      startedAt: Value(startedAt),
      favorited: Value(favorited),
      reported: Value(reported),
    );
  }

  factory TalkBubble.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return TalkBubble(
      id: serializer.fromJson<String>(json['id']),
      sessionId: serializer.fromJson<String>(json['sessionId']),
      speaker: serializer.fromJson<String>(json['speaker']),
      srcText: serializer.fromJson<String>(json['srcText']),
      dstText: serializer.fromJson<String>(json['dstText']),
      romaji: serializer.fromJson<String?>(json['romaji']),
      startedAt: serializer.fromJson<DateTime>(json['startedAt']),
      favorited: serializer.fromJson<bool>(json['favorited']),
      reported: serializer.fromJson<bool>(json['reported']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'sessionId': serializer.toJson<String>(sessionId),
      'speaker': serializer.toJson<String>(speaker),
      'srcText': serializer.toJson<String>(srcText),
      'dstText': serializer.toJson<String>(dstText),
      'romaji': serializer.toJson<String?>(romaji),
      'startedAt': serializer.toJson<DateTime>(startedAt),
      'favorited': serializer.toJson<bool>(favorited),
      'reported': serializer.toJson<bool>(reported),
    };
  }

  TalkBubble copyWith({
    String? id,
    String? sessionId,
    String? speaker,
    String? srcText,
    String? dstText,
    Value<String?> romaji = const Value.absent(),
    DateTime? startedAt,
    bool? favorited,
    bool? reported,
  }) => TalkBubble(
    id: id ?? this.id,
    sessionId: sessionId ?? this.sessionId,
    speaker: speaker ?? this.speaker,
    srcText: srcText ?? this.srcText,
    dstText: dstText ?? this.dstText,
    romaji: romaji.present ? romaji.value : this.romaji,
    startedAt: startedAt ?? this.startedAt,
    favorited: favorited ?? this.favorited,
    reported: reported ?? this.reported,
  );
  TalkBubble copyWithCompanion(TalkBubblesCompanion data) {
    return TalkBubble(
      id: data.id.present ? data.id.value : this.id,
      sessionId: data.sessionId.present ? data.sessionId.value : this.sessionId,
      speaker: data.speaker.present ? data.speaker.value : this.speaker,
      srcText: data.srcText.present ? data.srcText.value : this.srcText,
      dstText: data.dstText.present ? data.dstText.value : this.dstText,
      romaji: data.romaji.present ? data.romaji.value : this.romaji,
      startedAt: data.startedAt.present ? data.startedAt.value : this.startedAt,
      favorited: data.favorited.present ? data.favorited.value : this.favorited,
      reported: data.reported.present ? data.reported.value : this.reported,
    );
  }

  @override
  String toString() {
    return (StringBuffer('TalkBubble(')
          ..write('id: $id, ')
          ..write('sessionId: $sessionId, ')
          ..write('speaker: $speaker, ')
          ..write('srcText: $srcText, ')
          ..write('dstText: $dstText, ')
          ..write('romaji: $romaji, ')
          ..write('startedAt: $startedAt, ')
          ..write('favorited: $favorited, ')
          ..write('reported: $reported')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    sessionId,
    speaker,
    srcText,
    dstText,
    romaji,
    startedAt,
    favorited,
    reported,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is TalkBubble &&
          other.id == this.id &&
          other.sessionId == this.sessionId &&
          other.speaker == this.speaker &&
          other.srcText == this.srcText &&
          other.dstText == this.dstText &&
          other.romaji == this.romaji &&
          other.startedAt == this.startedAt &&
          other.favorited == this.favorited &&
          other.reported == this.reported);
}

class TalkBubblesCompanion extends UpdateCompanion<TalkBubble> {
  final Value<String> id;
  final Value<String> sessionId;
  final Value<String> speaker;
  final Value<String> srcText;
  final Value<String> dstText;
  final Value<String?> romaji;
  final Value<DateTime> startedAt;
  final Value<bool> favorited;
  final Value<bool> reported;
  final Value<int> rowid;
  const TalkBubblesCompanion({
    this.id = const Value.absent(),
    this.sessionId = const Value.absent(),
    this.speaker = const Value.absent(),
    this.srcText = const Value.absent(),
    this.dstText = const Value.absent(),
    this.romaji = const Value.absent(),
    this.startedAt = const Value.absent(),
    this.favorited = const Value.absent(),
    this.reported = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  TalkBubblesCompanion.insert({
    required String id,
    required String sessionId,
    required String speaker,
    required String srcText,
    required String dstText,
    this.romaji = const Value.absent(),
    required DateTime startedAt,
    this.favorited = const Value.absent(),
    this.reported = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       sessionId = Value(sessionId),
       speaker = Value(speaker),
       srcText = Value(srcText),
       dstText = Value(dstText),
       startedAt = Value(startedAt);
  static Insertable<TalkBubble> custom({
    Expression<String>? id,
    Expression<String>? sessionId,
    Expression<String>? speaker,
    Expression<String>? srcText,
    Expression<String>? dstText,
    Expression<String>? romaji,
    Expression<DateTime>? startedAt,
    Expression<bool>? favorited,
    Expression<bool>? reported,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (sessionId != null) 'session_id': sessionId,
      if (speaker != null) 'speaker': speaker,
      if (srcText != null) 'src_text': srcText,
      if (dstText != null) 'dst_text': dstText,
      if (romaji != null) 'romaji': romaji,
      if (startedAt != null) 'started_at': startedAt,
      if (favorited != null) 'favorited': favorited,
      if (reported != null) 'reported': reported,
      if (rowid != null) 'rowid': rowid,
    });
  }

  TalkBubblesCompanion copyWith({
    Value<String>? id,
    Value<String>? sessionId,
    Value<String>? speaker,
    Value<String>? srcText,
    Value<String>? dstText,
    Value<String?>? romaji,
    Value<DateTime>? startedAt,
    Value<bool>? favorited,
    Value<bool>? reported,
    Value<int>? rowid,
  }) {
    return TalkBubblesCompanion(
      id: id ?? this.id,
      sessionId: sessionId ?? this.sessionId,
      speaker: speaker ?? this.speaker,
      srcText: srcText ?? this.srcText,
      dstText: dstText ?? this.dstText,
      romaji: romaji ?? this.romaji,
      startedAt: startedAt ?? this.startedAt,
      favorited: favorited ?? this.favorited,
      reported: reported ?? this.reported,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (sessionId.present) {
      map['session_id'] = Variable<String>(sessionId.value);
    }
    if (speaker.present) {
      map['speaker'] = Variable<String>(speaker.value);
    }
    if (srcText.present) {
      map['src_text'] = Variable<String>(srcText.value);
    }
    if (dstText.present) {
      map['dst_text'] = Variable<String>(dstText.value);
    }
    if (romaji.present) {
      map['romaji'] = Variable<String>(romaji.value);
    }
    if (startedAt.present) {
      map['started_at'] = Variable<DateTime>(startedAt.value);
    }
    if (favorited.present) {
      map['favorited'] = Variable<bool>(favorited.value);
    }
    if (reported.present) {
      map['reported'] = Variable<bool>(reported.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('TalkBubblesCompanion(')
          ..write('id: $id, ')
          ..write('sessionId: $sessionId, ')
          ..write('speaker: $speaker, ')
          ..write('srcText: $srcText, ')
          ..write('dstText: $dstText, ')
          ..write('romaji: $romaji, ')
          ..write('startedAt: $startedAt, ')
          ..write('favorited: $favorited, ')
          ..write('reported: $reported, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $LensCapturesTable extends LensCaptures
    with TableInfo<$LensCapturesTable, LensCapture> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $LensCapturesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _modeMeta = const VerificationMeta('mode');
  @override
  late final GeneratedColumn<String> mode = GeneratedColumn<String>(
    'mode',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _sceneTypeMeta = const VerificationMeta(
    'sceneType',
  );
  @override
  late final GeneratedColumn<String> sceneType = GeneratedColumn<String>(
    'scene_type',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _summaryMeta = const VerificationMeta(
    'summary',
  );
  @override
  late final GeneratedColumn<String> summary = GeneratedColumn<String>(
    'summary',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _resultJsonMeta = const VerificationMeta(
    'resultJson',
  );
  @override
  late final GeneratedColumn<String> resultJson = GeneratedColumn<String>(
    'result_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _enhancedMeta = const VerificationMeta(
    'enhanced',
  );
  @override
  late final GeneratedColumn<bool> enhanced = GeneratedColumn<bool>(
    'enhanced',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("enhanced" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    mode,
    sceneType,
    summary,
    resultJson,
    enhanced,
    createdAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'lens_captures';
  @override
  VerificationContext validateIntegrity(
    Insertable<LensCapture> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('mode')) {
      context.handle(
        _modeMeta,
        mode.isAcceptableOrUnknown(data['mode']!, _modeMeta),
      );
    } else if (isInserting) {
      context.missing(_modeMeta);
    }
    if (data.containsKey('scene_type')) {
      context.handle(
        _sceneTypeMeta,
        sceneType.isAcceptableOrUnknown(data['scene_type']!, _sceneTypeMeta),
      );
    }
    if (data.containsKey('summary')) {
      context.handle(
        _summaryMeta,
        summary.isAcceptableOrUnknown(data['summary']!, _summaryMeta),
      );
    }
    if (data.containsKey('result_json')) {
      context.handle(
        _resultJsonMeta,
        resultJson.isAcceptableOrUnknown(data['result_json']!, _resultJsonMeta),
      );
    } else if (isInserting) {
      context.missing(_resultJsonMeta);
    }
    if (data.containsKey('enhanced')) {
      context.handle(
        _enhancedMeta,
        enhanced.isAcceptableOrUnknown(data['enhanced']!, _enhancedMeta),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  LensCapture map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LensCapture(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      mode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}mode'],
      )!,
      sceneType: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}scene_type'],
      ),
      summary: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}summary'],
      ),
      resultJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}result_json'],
      )!,
      enhanced: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}enhanced'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $LensCapturesTable createAlias(String alias) {
    return $LensCapturesTable(attachedDatabase, alias);
  }
}

class LensCapture extends DataClass implements Insertable<LensCapture> {
  final String id;
  final String mode;
  final String? sceneType;
  final String? summary;
  final String resultJson;
  final bool enhanced;
  final DateTime createdAt;
  const LensCapture({
    required this.id,
    required this.mode,
    this.sceneType,
    this.summary,
    required this.resultJson,
    required this.enhanced,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['mode'] = Variable<String>(mode);
    if (!nullToAbsent || sceneType != null) {
      map['scene_type'] = Variable<String>(sceneType);
    }
    if (!nullToAbsent || summary != null) {
      map['summary'] = Variable<String>(summary);
    }
    map['result_json'] = Variable<String>(resultJson);
    map['enhanced'] = Variable<bool>(enhanced);
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  LensCapturesCompanion toCompanion(bool nullToAbsent) {
    return LensCapturesCompanion(
      id: Value(id),
      mode: Value(mode),
      sceneType: sceneType == null && nullToAbsent
          ? const Value.absent()
          : Value(sceneType),
      summary: summary == null && nullToAbsent
          ? const Value.absent()
          : Value(summary),
      resultJson: Value(resultJson),
      enhanced: Value(enhanced),
      createdAt: Value(createdAt),
    );
  }

  factory LensCapture.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LensCapture(
      id: serializer.fromJson<String>(json['id']),
      mode: serializer.fromJson<String>(json['mode']),
      sceneType: serializer.fromJson<String?>(json['sceneType']),
      summary: serializer.fromJson<String?>(json['summary']),
      resultJson: serializer.fromJson<String>(json['resultJson']),
      enhanced: serializer.fromJson<bool>(json['enhanced']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'mode': serializer.toJson<String>(mode),
      'sceneType': serializer.toJson<String?>(sceneType),
      'summary': serializer.toJson<String?>(summary),
      'resultJson': serializer.toJson<String>(resultJson),
      'enhanced': serializer.toJson<bool>(enhanced),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  LensCapture copyWith({
    String? id,
    String? mode,
    Value<String?> sceneType = const Value.absent(),
    Value<String?> summary = const Value.absent(),
    String? resultJson,
    bool? enhanced,
    DateTime? createdAt,
  }) => LensCapture(
    id: id ?? this.id,
    mode: mode ?? this.mode,
    sceneType: sceneType.present ? sceneType.value : this.sceneType,
    summary: summary.present ? summary.value : this.summary,
    resultJson: resultJson ?? this.resultJson,
    enhanced: enhanced ?? this.enhanced,
    createdAt: createdAt ?? this.createdAt,
  );
  LensCapture copyWithCompanion(LensCapturesCompanion data) {
    return LensCapture(
      id: data.id.present ? data.id.value : this.id,
      mode: data.mode.present ? data.mode.value : this.mode,
      sceneType: data.sceneType.present ? data.sceneType.value : this.sceneType,
      summary: data.summary.present ? data.summary.value : this.summary,
      resultJson: data.resultJson.present
          ? data.resultJson.value
          : this.resultJson,
      enhanced: data.enhanced.present ? data.enhanced.value : this.enhanced,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LensCapture(')
          ..write('id: $id, ')
          ..write('mode: $mode, ')
          ..write('sceneType: $sceneType, ')
          ..write('summary: $summary, ')
          ..write('resultJson: $resultJson, ')
          ..write('enhanced: $enhanced, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    mode,
    sceneType,
    summary,
    resultJson,
    enhanced,
    createdAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LensCapture &&
          other.id == this.id &&
          other.mode == this.mode &&
          other.sceneType == this.sceneType &&
          other.summary == this.summary &&
          other.resultJson == this.resultJson &&
          other.enhanced == this.enhanced &&
          other.createdAt == this.createdAt);
}

class LensCapturesCompanion extends UpdateCompanion<LensCapture> {
  final Value<String> id;
  final Value<String> mode;
  final Value<String?> sceneType;
  final Value<String?> summary;
  final Value<String> resultJson;
  final Value<bool> enhanced;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const LensCapturesCompanion({
    this.id = const Value.absent(),
    this.mode = const Value.absent(),
    this.sceneType = const Value.absent(),
    this.summary = const Value.absent(),
    this.resultJson = const Value.absent(),
    this.enhanced = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  LensCapturesCompanion.insert({
    required String id,
    required String mode,
    this.sceneType = const Value.absent(),
    this.summary = const Value.absent(),
    required String resultJson,
    this.enhanced = const Value.absent(),
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       mode = Value(mode),
       resultJson = Value(resultJson),
       createdAt = Value(createdAt);
  static Insertable<LensCapture> custom({
    Expression<String>? id,
    Expression<String>? mode,
    Expression<String>? sceneType,
    Expression<String>? summary,
    Expression<String>? resultJson,
    Expression<bool>? enhanced,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (mode != null) 'mode': mode,
      if (sceneType != null) 'scene_type': sceneType,
      if (summary != null) 'summary': summary,
      if (resultJson != null) 'result_json': resultJson,
      if (enhanced != null) 'enhanced': enhanced,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  LensCapturesCompanion copyWith({
    Value<String>? id,
    Value<String>? mode,
    Value<String?>? sceneType,
    Value<String?>? summary,
    Value<String>? resultJson,
    Value<bool>? enhanced,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return LensCapturesCompanion(
      id: id ?? this.id,
      mode: mode ?? this.mode,
      sceneType: sceneType ?? this.sceneType,
      summary: summary ?? this.summary,
      resultJson: resultJson ?? this.resultJson,
      enhanced: enhanced ?? this.enhanced,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (mode.present) {
      map['mode'] = Variable<String>(mode.value);
    }
    if (sceneType.present) {
      map['scene_type'] = Variable<String>(sceneType.value);
    }
    if (summary.present) {
      map['summary'] = Variable<String>(summary.value);
    }
    if (resultJson.present) {
      map['result_json'] = Variable<String>(resultJson.value);
    }
    if (enhanced.present) {
      map['enhanced'] = Variable<bool>(enhanced.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('LensCapturesCompanion(')
          ..write('id: $id, ')
          ..write('mode: $mode, ')
          ..write('sceneType: $sceneType, ')
          ..write('summary: $summary, ')
          ..write('resultJson: $resultJson, ')
          ..write('enhanced: $enhanced, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PhraseMarksTable extends PhraseMarks
    with TableInfo<$PhraseMarksTable, PhraseMark> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PhraseMarksTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _phraseIdMeta = const VerificationMeta(
    'phraseId',
  );
  @override
  late final GeneratedColumn<String> phraseId = GeneratedColumn<String>(
    'phrase_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _favoriteMeta = const VerificationMeta(
    'favorite',
  );
  @override
  late final GeneratedColumn<bool> favorite = GeneratedColumn<bool>(
    'favorite',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("favorite" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _usedCountMeta = const VerificationMeta(
    'usedCount',
  );
  @override
  late final GeneratedColumn<int> usedCount = GeneratedColumn<int>(
    'used_count',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _lastUsedAtMeta = const VerificationMeta(
    'lastUsedAt',
  );
  @override
  late final GeneratedColumn<DateTime> lastUsedAt = GeneratedColumn<DateTime>(
    'last_used_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    phraseId,
    favorite,
    usedCount,
    lastUsedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'phrase_marks';
  @override
  VerificationContext validateIntegrity(
    Insertable<PhraseMark> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('phrase_id')) {
      context.handle(
        _phraseIdMeta,
        phraseId.isAcceptableOrUnknown(data['phrase_id']!, _phraseIdMeta),
      );
    } else if (isInserting) {
      context.missing(_phraseIdMeta);
    }
    if (data.containsKey('favorite')) {
      context.handle(
        _favoriteMeta,
        favorite.isAcceptableOrUnknown(data['favorite']!, _favoriteMeta),
      );
    }
    if (data.containsKey('used_count')) {
      context.handle(
        _usedCountMeta,
        usedCount.isAcceptableOrUnknown(data['used_count']!, _usedCountMeta),
      );
    }
    if (data.containsKey('last_used_at')) {
      context.handle(
        _lastUsedAtMeta,
        lastUsedAt.isAcceptableOrUnknown(
          data['last_used_at']!,
          _lastUsedAtMeta,
        ),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {phraseId};
  @override
  PhraseMark map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return PhraseMark(
      phraseId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}phrase_id'],
      )!,
      favorite: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}favorite'],
      )!,
      usedCount: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}used_count'],
      )!,
      lastUsedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}last_used_at'],
      ),
    );
  }

  @override
  $PhraseMarksTable createAlias(String alias) {
    return $PhraseMarksTable(attachedDatabase, alias);
  }
}

class PhraseMark extends DataClass implements Insertable<PhraseMark> {
  final String phraseId;
  final bool favorite;
  final int usedCount;
  final DateTime? lastUsedAt;
  const PhraseMark({
    required this.phraseId,
    required this.favorite,
    required this.usedCount,
    this.lastUsedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['phrase_id'] = Variable<String>(phraseId);
    map['favorite'] = Variable<bool>(favorite);
    map['used_count'] = Variable<int>(usedCount);
    if (!nullToAbsent || lastUsedAt != null) {
      map['last_used_at'] = Variable<DateTime>(lastUsedAt);
    }
    return map;
  }

  PhraseMarksCompanion toCompanion(bool nullToAbsent) {
    return PhraseMarksCompanion(
      phraseId: Value(phraseId),
      favorite: Value(favorite),
      usedCount: Value(usedCount),
      lastUsedAt: lastUsedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(lastUsedAt),
    );
  }

  factory PhraseMark.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return PhraseMark(
      phraseId: serializer.fromJson<String>(json['phraseId']),
      favorite: serializer.fromJson<bool>(json['favorite']),
      usedCount: serializer.fromJson<int>(json['usedCount']),
      lastUsedAt: serializer.fromJson<DateTime?>(json['lastUsedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'phraseId': serializer.toJson<String>(phraseId),
      'favorite': serializer.toJson<bool>(favorite),
      'usedCount': serializer.toJson<int>(usedCount),
      'lastUsedAt': serializer.toJson<DateTime?>(lastUsedAt),
    };
  }

  PhraseMark copyWith({
    String? phraseId,
    bool? favorite,
    int? usedCount,
    Value<DateTime?> lastUsedAt = const Value.absent(),
  }) => PhraseMark(
    phraseId: phraseId ?? this.phraseId,
    favorite: favorite ?? this.favorite,
    usedCount: usedCount ?? this.usedCount,
    lastUsedAt: lastUsedAt.present ? lastUsedAt.value : this.lastUsedAt,
  );
  PhraseMark copyWithCompanion(PhraseMarksCompanion data) {
    return PhraseMark(
      phraseId: data.phraseId.present ? data.phraseId.value : this.phraseId,
      favorite: data.favorite.present ? data.favorite.value : this.favorite,
      usedCount: data.usedCount.present ? data.usedCount.value : this.usedCount,
      lastUsedAt: data.lastUsedAt.present
          ? data.lastUsedAt.value
          : this.lastUsedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('PhraseMark(')
          ..write('phraseId: $phraseId, ')
          ..write('favorite: $favorite, ')
          ..write('usedCount: $usedCount, ')
          ..write('lastUsedAt: $lastUsedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(phraseId, favorite, usedCount, lastUsedAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is PhraseMark &&
          other.phraseId == this.phraseId &&
          other.favorite == this.favorite &&
          other.usedCount == this.usedCount &&
          other.lastUsedAt == this.lastUsedAt);
}

class PhraseMarksCompanion extends UpdateCompanion<PhraseMark> {
  final Value<String> phraseId;
  final Value<bool> favorite;
  final Value<int> usedCount;
  final Value<DateTime?> lastUsedAt;
  final Value<int> rowid;
  const PhraseMarksCompanion({
    this.phraseId = const Value.absent(),
    this.favorite = const Value.absent(),
    this.usedCount = const Value.absent(),
    this.lastUsedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PhraseMarksCompanion.insert({
    required String phraseId,
    this.favorite = const Value.absent(),
    this.usedCount = const Value.absent(),
    this.lastUsedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : phraseId = Value(phraseId);
  static Insertable<PhraseMark> custom({
    Expression<String>? phraseId,
    Expression<bool>? favorite,
    Expression<int>? usedCount,
    Expression<DateTime>? lastUsedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (phraseId != null) 'phrase_id': phraseId,
      if (favorite != null) 'favorite': favorite,
      if (usedCount != null) 'used_count': usedCount,
      if (lastUsedAt != null) 'last_used_at': lastUsedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PhraseMarksCompanion copyWith({
    Value<String>? phraseId,
    Value<bool>? favorite,
    Value<int>? usedCount,
    Value<DateTime?>? lastUsedAt,
    Value<int>? rowid,
  }) {
    return PhraseMarksCompanion(
      phraseId: phraseId ?? this.phraseId,
      favorite: favorite ?? this.favorite,
      usedCount: usedCount ?? this.usedCount,
      lastUsedAt: lastUsedAt ?? this.lastUsedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (phraseId.present) {
      map['phrase_id'] = Variable<String>(phraseId.value);
    }
    if (favorite.present) {
      map['favorite'] = Variable<bool>(favorite.value);
    }
    if (usedCount.present) {
      map['used_count'] = Variable<int>(usedCount.value);
    }
    if (lastUsedAt.present) {
      map['last_used_at'] = Variable<DateTime>(lastUsedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PhraseMarksCompanion(')
          ..write('phraseId: $phraseId, ')
          ..write('favorite: $favorite, ')
          ..write('usedCount: $usedCount, ')
          ..write('lastUsedAt: $lastUsedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $CustomPhrasesTable extends CustomPhrases
    with TableInfo<$CustomPhrasesTable, CustomPhrase> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $CustomPhrasesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _jaMeta = const VerificationMeta('ja');
  @override
  late final GeneratedColumn<String> ja = GeneratedColumn<String>(
    'ja',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _romajiMeta = const VerificationMeta('romaji');
  @override
  late final GeneratedColumn<String> romaji = GeneratedColumn<String>(
    'romaji',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _enMeta = const VerificationMeta('en');
  @override
  late final GeneratedColumn<String> en = GeneratedColumn<String>(
    'en',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [id, ja, romaji, en, createdAt];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'custom_phrases';
  @override
  VerificationContext validateIntegrity(
    Insertable<CustomPhrase> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('ja')) {
      context.handle(_jaMeta, ja.isAcceptableOrUnknown(data['ja']!, _jaMeta));
    } else if (isInserting) {
      context.missing(_jaMeta);
    }
    if (data.containsKey('romaji')) {
      context.handle(
        _romajiMeta,
        romaji.isAcceptableOrUnknown(data['romaji']!, _romajiMeta),
      );
    }
    if (data.containsKey('en')) {
      context.handle(_enMeta, en.isAcceptableOrUnknown(data['en']!, _enMeta));
    } else if (isInserting) {
      context.missing(_enMeta);
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  CustomPhrase map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return CustomPhrase(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      ja: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}ja'],
      )!,
      romaji: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}romaji'],
      ),
      en: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}en'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $CustomPhrasesTable createAlias(String alias) {
    return $CustomPhrasesTable(attachedDatabase, alias);
  }
}

class CustomPhrase extends DataClass implements Insertable<CustomPhrase> {
  final String id;
  final String ja;
  final String? romaji;
  final String en;
  final DateTime createdAt;
  const CustomPhrase({
    required this.id,
    required this.ja,
    this.romaji,
    required this.en,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['ja'] = Variable<String>(ja);
    if (!nullToAbsent || romaji != null) {
      map['romaji'] = Variable<String>(romaji);
    }
    map['en'] = Variable<String>(en);
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  CustomPhrasesCompanion toCompanion(bool nullToAbsent) {
    return CustomPhrasesCompanion(
      id: Value(id),
      ja: Value(ja),
      romaji: romaji == null && nullToAbsent
          ? const Value.absent()
          : Value(romaji),
      en: Value(en),
      createdAt: Value(createdAt),
    );
  }

  factory CustomPhrase.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return CustomPhrase(
      id: serializer.fromJson<String>(json['id']),
      ja: serializer.fromJson<String>(json['ja']),
      romaji: serializer.fromJson<String?>(json['romaji']),
      en: serializer.fromJson<String>(json['en']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'ja': serializer.toJson<String>(ja),
      'romaji': serializer.toJson<String?>(romaji),
      'en': serializer.toJson<String>(en),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  CustomPhrase copyWith({
    String? id,
    String? ja,
    Value<String?> romaji = const Value.absent(),
    String? en,
    DateTime? createdAt,
  }) => CustomPhrase(
    id: id ?? this.id,
    ja: ja ?? this.ja,
    romaji: romaji.present ? romaji.value : this.romaji,
    en: en ?? this.en,
    createdAt: createdAt ?? this.createdAt,
  );
  CustomPhrase copyWithCompanion(CustomPhrasesCompanion data) {
    return CustomPhrase(
      id: data.id.present ? data.id.value : this.id,
      ja: data.ja.present ? data.ja.value : this.ja,
      romaji: data.romaji.present ? data.romaji.value : this.romaji,
      en: data.en.present ? data.en.value : this.en,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('CustomPhrase(')
          ..write('id: $id, ')
          ..write('ja: $ja, ')
          ..write('romaji: $romaji, ')
          ..write('en: $en, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(id, ja, romaji, en, createdAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is CustomPhrase &&
          other.id == this.id &&
          other.ja == this.ja &&
          other.romaji == this.romaji &&
          other.en == this.en &&
          other.createdAt == this.createdAt);
}

class CustomPhrasesCompanion extends UpdateCompanion<CustomPhrase> {
  final Value<String> id;
  final Value<String> ja;
  final Value<String?> romaji;
  final Value<String> en;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const CustomPhrasesCompanion({
    this.id = const Value.absent(),
    this.ja = const Value.absent(),
    this.romaji = const Value.absent(),
    this.en = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  CustomPhrasesCompanion.insert({
    required String id,
    required String ja,
    this.romaji = const Value.absent(),
    required String en,
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       ja = Value(ja),
       en = Value(en),
       createdAt = Value(createdAt);
  static Insertable<CustomPhrase> custom({
    Expression<String>? id,
    Expression<String>? ja,
    Expression<String>? romaji,
    Expression<String>? en,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (ja != null) 'ja': ja,
      if (romaji != null) 'romaji': romaji,
      if (en != null) 'en': en,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  CustomPhrasesCompanion copyWith({
    Value<String>? id,
    Value<String>? ja,
    Value<String?>? romaji,
    Value<String>? en,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return CustomPhrasesCompanion(
      id: id ?? this.id,
      ja: ja ?? this.ja,
      romaji: romaji ?? this.romaji,
      en: en ?? this.en,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (ja.present) {
      map['ja'] = Variable<String>(ja.value);
    }
    if (romaji.present) {
      map['romaji'] = Variable<String>(romaji.value);
    }
    if (en.present) {
      map['en'] = Variable<String>(en.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('CustomPhrasesCompanion(')
          ..write('id: $id, ')
          ..write('ja: $ja, ')
          ..write('romaji: $romaji, ')
          ..write('en: $en, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ReservationsTable extends Reservations
    with TableInfo<$ReservationsTable, Reservation> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ReservationsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  late final GeneratedColumnWithTypeConverter<ReservationKind, String> kind =
      GeneratedColumn<String>(
        'kind',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: true,
      ).withConverter<ReservationKind>($ReservationsTable.$converterkind);
  static const VerificationMeta _titleMeta = const VerificationMeta('title');
  @override
  late final GeneratedColumn<String> title = GeneratedColumn<String>(
    'title',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _confirmationMeta = const VerificationMeta(
    'confirmation',
  );
  @override
  late final GeneratedColumn<String> confirmation = GeneratedColumn<String>(
    'confirmation',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _startAtMeta = const VerificationMeta(
    'startAt',
  );
  @override
  late final GeneratedColumn<DateTime> startAt = GeneratedColumn<DateTime>(
    'start_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _endAtMeta = const VerificationMeta('endAt');
  @override
  late final GeneratedColumn<DateTime> endAt = GeneratedColumn<DateTime>(
    'end_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _placeIdMeta = const VerificationMeta(
    'placeId',
  );
  @override
  late final GeneratedColumn<String> placeId = GeneratedColumn<String>(
    'place_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _addressMeta = const VerificationMeta(
    'address',
  );
  @override
  late final GeneratedColumn<String> address = GeneratedColumn<String>(
    'address',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _notesMeta = const VerificationMeta('notes');
  @override
  late final GeneratedColumn<String> notes = GeneratedColumn<String>(
    'notes',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtMeta = const VerificationMeta(
    'deletedAt',
  );
  @override
  late final GeneratedColumn<DateTime> deletedAt = GeneratedColumn<DateTime>(
    'deleted_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    kind,
    title,
    confirmation,
    startAt,
    endAt,
    placeId,
    address,
    notes,
    createdAt,
    deletedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'reservations';
  @override
  VerificationContext validateIntegrity(
    Insertable<Reservation> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('title')) {
      context.handle(
        _titleMeta,
        title.isAcceptableOrUnknown(data['title']!, _titleMeta),
      );
    } else if (isInserting) {
      context.missing(_titleMeta);
    }
    if (data.containsKey('confirmation')) {
      context.handle(
        _confirmationMeta,
        confirmation.isAcceptableOrUnknown(
          data['confirmation']!,
          _confirmationMeta,
        ),
      );
    }
    if (data.containsKey('start_at')) {
      context.handle(
        _startAtMeta,
        startAt.isAcceptableOrUnknown(data['start_at']!, _startAtMeta),
      );
    }
    if (data.containsKey('end_at')) {
      context.handle(
        _endAtMeta,
        endAt.isAcceptableOrUnknown(data['end_at']!, _endAtMeta),
      );
    }
    if (data.containsKey('place_id')) {
      context.handle(
        _placeIdMeta,
        placeId.isAcceptableOrUnknown(data['place_id']!, _placeIdMeta),
      );
    }
    if (data.containsKey('address')) {
      context.handle(
        _addressMeta,
        address.isAcceptableOrUnknown(data['address']!, _addressMeta),
      );
    }
    if (data.containsKey('notes')) {
      context.handle(
        _notesMeta,
        notes.isAcceptableOrUnknown(data['notes']!, _notesMeta),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    if (data.containsKey('deleted_at')) {
      context.handle(
        _deletedAtMeta,
        deletedAt.isAcceptableOrUnknown(data['deleted_at']!, _deletedAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Reservation map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Reservation(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      kind: $ReservationsTable.$converterkind.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}kind'],
        )!,
      ),
      title: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}title'],
      )!,
      confirmation: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}confirmation'],
      ),
      startAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}start_at'],
      ),
      endAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}end_at'],
      ),
      placeId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}place_id'],
      ),
      address: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}address'],
      ),
      notes: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}notes'],
      ),
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
      deletedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}deleted_at'],
      ),
    );
  }

  @override
  $ReservationsTable createAlias(String alias) {
    return $ReservationsTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<ReservationKind, String, String> $converterkind =
      const EnumNameConverter<ReservationKind>(ReservationKind.values);
}

class Reservation extends DataClass implements Insertable<Reservation> {
  final String id;
  final ReservationKind kind;
  final String title;
  final String? confirmation;
  final DateTime? startAt;
  final DateTime? endAt;
  final String? placeId;
  final String? address;
  final String? notes;
  final DateTime createdAt;
  final DateTime? deletedAt;
  const Reservation({
    required this.id,
    required this.kind,
    required this.title,
    this.confirmation,
    this.startAt,
    this.endAt,
    this.placeId,
    this.address,
    this.notes,
    required this.createdAt,
    this.deletedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    {
      map['kind'] = Variable<String>(
        $ReservationsTable.$converterkind.toSql(kind),
      );
    }
    map['title'] = Variable<String>(title);
    if (!nullToAbsent || confirmation != null) {
      map['confirmation'] = Variable<String>(confirmation);
    }
    if (!nullToAbsent || startAt != null) {
      map['start_at'] = Variable<DateTime>(startAt);
    }
    if (!nullToAbsent || endAt != null) {
      map['end_at'] = Variable<DateTime>(endAt);
    }
    if (!nullToAbsent || placeId != null) {
      map['place_id'] = Variable<String>(placeId);
    }
    if (!nullToAbsent || address != null) {
      map['address'] = Variable<String>(address);
    }
    if (!nullToAbsent || notes != null) {
      map['notes'] = Variable<String>(notes);
    }
    map['created_at'] = Variable<DateTime>(createdAt);
    if (!nullToAbsent || deletedAt != null) {
      map['deleted_at'] = Variable<DateTime>(deletedAt);
    }
    return map;
  }

  ReservationsCompanion toCompanion(bool nullToAbsent) {
    return ReservationsCompanion(
      id: Value(id),
      kind: Value(kind),
      title: Value(title),
      confirmation: confirmation == null && nullToAbsent
          ? const Value.absent()
          : Value(confirmation),
      startAt: startAt == null && nullToAbsent
          ? const Value.absent()
          : Value(startAt),
      endAt: endAt == null && nullToAbsent
          ? const Value.absent()
          : Value(endAt),
      placeId: placeId == null && nullToAbsent
          ? const Value.absent()
          : Value(placeId),
      address: address == null && nullToAbsent
          ? const Value.absent()
          : Value(address),
      notes: notes == null && nullToAbsent
          ? const Value.absent()
          : Value(notes),
      createdAt: Value(createdAt),
      deletedAt: deletedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAt),
    );
  }

  factory Reservation.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Reservation(
      id: serializer.fromJson<String>(json['id']),
      kind: $ReservationsTable.$converterkind.fromJson(
        serializer.fromJson<String>(json['kind']),
      ),
      title: serializer.fromJson<String>(json['title']),
      confirmation: serializer.fromJson<String?>(json['confirmation']),
      startAt: serializer.fromJson<DateTime?>(json['startAt']),
      endAt: serializer.fromJson<DateTime?>(json['endAt']),
      placeId: serializer.fromJson<String?>(json['placeId']),
      address: serializer.fromJson<String?>(json['address']),
      notes: serializer.fromJson<String?>(json['notes']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
      deletedAt: serializer.fromJson<DateTime?>(json['deletedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'kind': serializer.toJson<String>(
        $ReservationsTable.$converterkind.toJson(kind),
      ),
      'title': serializer.toJson<String>(title),
      'confirmation': serializer.toJson<String?>(confirmation),
      'startAt': serializer.toJson<DateTime?>(startAt),
      'endAt': serializer.toJson<DateTime?>(endAt),
      'placeId': serializer.toJson<String?>(placeId),
      'address': serializer.toJson<String?>(address),
      'notes': serializer.toJson<String?>(notes),
      'createdAt': serializer.toJson<DateTime>(createdAt),
      'deletedAt': serializer.toJson<DateTime?>(deletedAt),
    };
  }

  Reservation copyWith({
    String? id,
    ReservationKind? kind,
    String? title,
    Value<String?> confirmation = const Value.absent(),
    Value<DateTime?> startAt = const Value.absent(),
    Value<DateTime?> endAt = const Value.absent(),
    Value<String?> placeId = const Value.absent(),
    Value<String?> address = const Value.absent(),
    Value<String?> notes = const Value.absent(),
    DateTime? createdAt,
    Value<DateTime?> deletedAt = const Value.absent(),
  }) => Reservation(
    id: id ?? this.id,
    kind: kind ?? this.kind,
    title: title ?? this.title,
    confirmation: confirmation.present ? confirmation.value : this.confirmation,
    startAt: startAt.present ? startAt.value : this.startAt,
    endAt: endAt.present ? endAt.value : this.endAt,
    placeId: placeId.present ? placeId.value : this.placeId,
    address: address.present ? address.value : this.address,
    notes: notes.present ? notes.value : this.notes,
    createdAt: createdAt ?? this.createdAt,
    deletedAt: deletedAt.present ? deletedAt.value : this.deletedAt,
  );
  Reservation copyWithCompanion(ReservationsCompanion data) {
    return Reservation(
      id: data.id.present ? data.id.value : this.id,
      kind: data.kind.present ? data.kind.value : this.kind,
      title: data.title.present ? data.title.value : this.title,
      confirmation: data.confirmation.present
          ? data.confirmation.value
          : this.confirmation,
      startAt: data.startAt.present ? data.startAt.value : this.startAt,
      endAt: data.endAt.present ? data.endAt.value : this.endAt,
      placeId: data.placeId.present ? data.placeId.value : this.placeId,
      address: data.address.present ? data.address.value : this.address,
      notes: data.notes.present ? data.notes.value : this.notes,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
      deletedAt: data.deletedAt.present ? data.deletedAt.value : this.deletedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Reservation(')
          ..write('id: $id, ')
          ..write('kind: $kind, ')
          ..write('title: $title, ')
          ..write('confirmation: $confirmation, ')
          ..write('startAt: $startAt, ')
          ..write('endAt: $endAt, ')
          ..write('placeId: $placeId, ')
          ..write('address: $address, ')
          ..write('notes: $notes, ')
          ..write('createdAt: $createdAt, ')
          ..write('deletedAt: $deletedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    kind,
    title,
    confirmation,
    startAt,
    endAt,
    placeId,
    address,
    notes,
    createdAt,
    deletedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Reservation &&
          other.id == this.id &&
          other.kind == this.kind &&
          other.title == this.title &&
          other.confirmation == this.confirmation &&
          other.startAt == this.startAt &&
          other.endAt == this.endAt &&
          other.placeId == this.placeId &&
          other.address == this.address &&
          other.notes == this.notes &&
          other.createdAt == this.createdAt &&
          other.deletedAt == this.deletedAt);
}

class ReservationsCompanion extends UpdateCompanion<Reservation> {
  final Value<String> id;
  final Value<ReservationKind> kind;
  final Value<String> title;
  final Value<String?> confirmation;
  final Value<DateTime?> startAt;
  final Value<DateTime?> endAt;
  final Value<String?> placeId;
  final Value<String?> address;
  final Value<String?> notes;
  final Value<DateTime> createdAt;
  final Value<DateTime?> deletedAt;
  final Value<int> rowid;
  const ReservationsCompanion({
    this.id = const Value.absent(),
    this.kind = const Value.absent(),
    this.title = const Value.absent(),
    this.confirmation = const Value.absent(),
    this.startAt = const Value.absent(),
    this.endAt = const Value.absent(),
    this.placeId = const Value.absent(),
    this.address = const Value.absent(),
    this.notes = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ReservationsCompanion.insert({
    required String id,
    required ReservationKind kind,
    required String title,
    this.confirmation = const Value.absent(),
    this.startAt = const Value.absent(),
    this.endAt = const Value.absent(),
    this.placeId = const Value.absent(),
    this.address = const Value.absent(),
    this.notes = const Value.absent(),
    required DateTime createdAt,
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       kind = Value(kind),
       title = Value(title),
       createdAt = Value(createdAt);
  static Insertable<Reservation> custom({
    Expression<String>? id,
    Expression<String>? kind,
    Expression<String>? title,
    Expression<String>? confirmation,
    Expression<DateTime>? startAt,
    Expression<DateTime>? endAt,
    Expression<String>? placeId,
    Expression<String>? address,
    Expression<String>? notes,
    Expression<DateTime>? createdAt,
    Expression<DateTime>? deletedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (kind != null) 'kind': kind,
      if (title != null) 'title': title,
      if (confirmation != null) 'confirmation': confirmation,
      if (startAt != null) 'start_at': startAt,
      if (endAt != null) 'end_at': endAt,
      if (placeId != null) 'place_id': placeId,
      if (address != null) 'address': address,
      if (notes != null) 'notes': notes,
      if (createdAt != null) 'created_at': createdAt,
      if (deletedAt != null) 'deleted_at': deletedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ReservationsCompanion copyWith({
    Value<String>? id,
    Value<ReservationKind>? kind,
    Value<String>? title,
    Value<String?>? confirmation,
    Value<DateTime?>? startAt,
    Value<DateTime?>? endAt,
    Value<String?>? placeId,
    Value<String?>? address,
    Value<String?>? notes,
    Value<DateTime>? createdAt,
    Value<DateTime?>? deletedAt,
    Value<int>? rowid,
  }) {
    return ReservationsCompanion(
      id: id ?? this.id,
      kind: kind ?? this.kind,
      title: title ?? this.title,
      confirmation: confirmation ?? this.confirmation,
      startAt: startAt ?? this.startAt,
      endAt: endAt ?? this.endAt,
      placeId: placeId ?? this.placeId,
      address: address ?? this.address,
      notes: notes ?? this.notes,
      createdAt: createdAt ?? this.createdAt,
      deletedAt: deletedAt ?? this.deletedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>(
        $ReservationsTable.$converterkind.toSql(kind.value),
      );
    }
    if (title.present) {
      map['title'] = Variable<String>(title.value);
    }
    if (confirmation.present) {
      map['confirmation'] = Variable<String>(confirmation.value);
    }
    if (startAt.present) {
      map['start_at'] = Variable<DateTime>(startAt.value);
    }
    if (endAt.present) {
      map['end_at'] = Variable<DateTime>(endAt.value);
    }
    if (placeId.present) {
      map['place_id'] = Variable<String>(placeId.value);
    }
    if (address.present) {
      map['address'] = Variable<String>(address.value);
    }
    if (notes.present) {
      map['notes'] = Variable<String>(notes.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (deletedAt.present) {
      map['deleted_at'] = Variable<DateTime>(deletedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ReservationsCompanion(')
          ..write('id: $id, ')
          ..write('kind: $kind, ')
          ..write('title: $title, ')
          ..write('confirmation: $confirmation, ')
          ..write('startAt: $startAt, ')
          ..write('endAt: $endAt, ')
          ..write('placeId: $placeId, ')
          ..write('address: $address, ')
          ..write('notes: $notes, ')
          ..write('createdAt: $createdAt, ')
          ..write('deletedAt: $deletedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $AttachmentsTable extends Attachments
    with TableInfo<$AttachmentsTable, Attachment> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $AttachmentsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _reservationIdMeta = const VerificationMeta(
    'reservationId',
  );
  @override
  late final GeneratedColumn<String> reservationId = GeneratedColumn<String>(
    'reservation_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _displayNameMeta = const VerificationMeta(
    'displayName',
  );
  @override
  late final GeneratedColumn<String> displayName = GeneratedColumn<String>(
    'display_name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _localPathMeta = const VerificationMeta(
    'localPath',
  );
  @override
  late final GeneratedColumn<String> localPath = GeneratedColumn<String>(
    'local_path',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    reservationId,
    displayName,
    localPath,
    createdAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'attachments';
  @override
  VerificationContext validateIntegrity(
    Insertable<Attachment> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('reservation_id')) {
      context.handle(
        _reservationIdMeta,
        reservationId.isAcceptableOrUnknown(
          data['reservation_id']!,
          _reservationIdMeta,
        ),
      );
    }
    if (data.containsKey('display_name')) {
      context.handle(
        _displayNameMeta,
        displayName.isAcceptableOrUnknown(
          data['display_name']!,
          _displayNameMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_displayNameMeta);
    }
    if (data.containsKey('local_path')) {
      context.handle(
        _localPathMeta,
        localPath.isAcceptableOrUnknown(data['local_path']!, _localPathMeta),
      );
    } else if (isInserting) {
      context.missing(_localPathMeta);
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Attachment map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Attachment(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      reservationId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}reservation_id'],
      ),
      displayName: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}display_name'],
      )!,
      localPath: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}local_path'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $AttachmentsTable createAlias(String alias) {
    return $AttachmentsTable(attachedDatabase, alias);
  }
}

class Attachment extends DataClass implements Insertable<Attachment> {
  final String id;
  final String? reservationId;
  final String displayName;
  final String localPath;
  final DateTime createdAt;
  const Attachment({
    required this.id,
    this.reservationId,
    required this.displayName,
    required this.localPath,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    if (!nullToAbsent || reservationId != null) {
      map['reservation_id'] = Variable<String>(reservationId);
    }
    map['display_name'] = Variable<String>(displayName);
    map['local_path'] = Variable<String>(localPath);
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  AttachmentsCompanion toCompanion(bool nullToAbsent) {
    return AttachmentsCompanion(
      id: Value(id),
      reservationId: reservationId == null && nullToAbsent
          ? const Value.absent()
          : Value(reservationId),
      displayName: Value(displayName),
      localPath: Value(localPath),
      createdAt: Value(createdAt),
    );
  }

  factory Attachment.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Attachment(
      id: serializer.fromJson<String>(json['id']),
      reservationId: serializer.fromJson<String?>(json['reservationId']),
      displayName: serializer.fromJson<String>(json['displayName']),
      localPath: serializer.fromJson<String>(json['localPath']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'reservationId': serializer.toJson<String?>(reservationId),
      'displayName': serializer.toJson<String>(displayName),
      'localPath': serializer.toJson<String>(localPath),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  Attachment copyWith({
    String? id,
    Value<String?> reservationId = const Value.absent(),
    String? displayName,
    String? localPath,
    DateTime? createdAt,
  }) => Attachment(
    id: id ?? this.id,
    reservationId: reservationId.present
        ? reservationId.value
        : this.reservationId,
    displayName: displayName ?? this.displayName,
    localPath: localPath ?? this.localPath,
    createdAt: createdAt ?? this.createdAt,
  );
  Attachment copyWithCompanion(AttachmentsCompanion data) {
    return Attachment(
      id: data.id.present ? data.id.value : this.id,
      reservationId: data.reservationId.present
          ? data.reservationId.value
          : this.reservationId,
      displayName: data.displayName.present
          ? data.displayName.value
          : this.displayName,
      localPath: data.localPath.present ? data.localPath.value : this.localPath,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Attachment(')
          ..write('id: $id, ')
          ..write('reservationId: $reservationId, ')
          ..write('displayName: $displayName, ')
          ..write('localPath: $localPath, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode =>
      Object.hash(id, reservationId, displayName, localPath, createdAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Attachment &&
          other.id == this.id &&
          other.reservationId == this.reservationId &&
          other.displayName == this.displayName &&
          other.localPath == this.localPath &&
          other.createdAt == this.createdAt);
}

class AttachmentsCompanion extends UpdateCompanion<Attachment> {
  final Value<String> id;
  final Value<String?> reservationId;
  final Value<String> displayName;
  final Value<String> localPath;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const AttachmentsCompanion({
    this.id = const Value.absent(),
    this.reservationId = const Value.absent(),
    this.displayName = const Value.absent(),
    this.localPath = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  AttachmentsCompanion.insert({
    required String id,
    this.reservationId = const Value.absent(),
    required String displayName,
    required String localPath,
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       displayName = Value(displayName),
       localPath = Value(localPath),
       createdAt = Value(createdAt);
  static Insertable<Attachment> custom({
    Expression<String>? id,
    Expression<String>? reservationId,
    Expression<String>? displayName,
    Expression<String>? localPath,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (reservationId != null) 'reservation_id': reservationId,
      if (displayName != null) 'display_name': displayName,
      if (localPath != null) 'local_path': localPath,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  AttachmentsCompanion copyWith({
    Value<String>? id,
    Value<String?>? reservationId,
    Value<String>? displayName,
    Value<String>? localPath,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return AttachmentsCompanion(
      id: id ?? this.id,
      reservationId: reservationId ?? this.reservationId,
      displayName: displayName ?? this.displayName,
      localPath: localPath ?? this.localPath,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (reservationId.present) {
      map['reservation_id'] = Variable<String>(reservationId.value);
    }
    if (displayName.present) {
      map['display_name'] = Variable<String>(displayName.value);
    }
    if (localPath.present) {
      map['local_path'] = Variable<String>(localPath.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('AttachmentsCompanion(')
          ..write('id: $id, ')
          ..write('reservationId: $reservationId, ')
          ..write('displayName: $displayName, ')
          ..write('localPath: $localPath, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ItineraryItemsTable extends ItineraryItems
    with TableInfo<$ItineraryItemsTable, ItineraryItem> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ItineraryItemsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _dayMeta = const VerificationMeta('day');
  @override
  late final GeneratedColumn<String> day = GeneratedColumn<String>(
    'day',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _startMinMeta = const VerificationMeta(
    'startMin',
  );
  @override
  late final GeneratedColumn<int> startMin = GeneratedColumn<int>(
    'start_min',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  @override
  late final GeneratedColumnWithTypeConverter<ItineraryKind, String> kind =
      GeneratedColumn<String>(
        'kind',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
        defaultValue: Constant(ItineraryKind.visit.name),
      ).withConverter<ItineraryKind>($ItineraryItemsTable.$converterkind);
  static const VerificationMeta _titleMeta = const VerificationMeta('title');
  @override
  late final GeneratedColumn<String> title = GeneratedColumn<String>(
    'title',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _placeIdMeta = const VerificationMeta(
    'placeId',
  );
  @override
  late final GeneratedColumn<String> placeId = GeneratedColumn<String>(
    'place_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _noteMeta = const VerificationMeta('note');
  @override
  late final GeneratedColumn<String> note = GeneratedColumn<String>(
    'note',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _sortOrderMeta = const VerificationMeta(
    'sortOrder',
  );
  @override
  late final GeneratedColumn<int> sortOrder = GeneratedColumn<int>(
    'sort_order',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtMeta = const VerificationMeta(
    'deletedAt',
  );
  @override
  late final GeneratedColumn<DateTime> deletedAt = GeneratedColumn<DateTime>(
    'deleted_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    day,
    startMin,
    kind,
    title,
    placeId,
    note,
    sortOrder,
    createdAt,
    deletedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'itinerary_items';
  @override
  VerificationContext validateIntegrity(
    Insertable<ItineraryItem> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('day')) {
      context.handle(
        _dayMeta,
        day.isAcceptableOrUnknown(data['day']!, _dayMeta),
      );
    } else if (isInserting) {
      context.missing(_dayMeta);
    }
    if (data.containsKey('start_min')) {
      context.handle(
        _startMinMeta,
        startMin.isAcceptableOrUnknown(data['start_min']!, _startMinMeta),
      );
    }
    if (data.containsKey('title')) {
      context.handle(
        _titleMeta,
        title.isAcceptableOrUnknown(data['title']!, _titleMeta),
      );
    } else if (isInserting) {
      context.missing(_titleMeta);
    }
    if (data.containsKey('place_id')) {
      context.handle(
        _placeIdMeta,
        placeId.isAcceptableOrUnknown(data['place_id']!, _placeIdMeta),
      );
    }
    if (data.containsKey('note')) {
      context.handle(
        _noteMeta,
        note.isAcceptableOrUnknown(data['note']!, _noteMeta),
      );
    }
    if (data.containsKey('sort_order')) {
      context.handle(
        _sortOrderMeta,
        sortOrder.isAcceptableOrUnknown(data['sort_order']!, _sortOrderMeta),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    if (data.containsKey('deleted_at')) {
      context.handle(
        _deletedAtMeta,
        deletedAt.isAcceptableOrUnknown(data['deleted_at']!, _deletedAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  ItineraryItem map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return ItineraryItem(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      day: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}day'],
      )!,
      startMin: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}start_min'],
      ),
      kind: $ItineraryItemsTable.$converterkind.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}kind'],
        )!,
      ),
      title: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}title'],
      )!,
      placeId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}place_id'],
      ),
      note: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}note'],
      ),
      sortOrder: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}sort_order'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
      deletedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}deleted_at'],
      ),
    );
  }

  @override
  $ItineraryItemsTable createAlias(String alias) {
    return $ItineraryItemsTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<ItineraryKind, String, String> $converterkind =
      const EnumNameConverter<ItineraryKind>(ItineraryKind.values);
}

class ItineraryItem extends DataClass implements Insertable<ItineraryItem> {
  final String id;
  final String day;
  final int? startMin;
  final ItineraryKind kind;
  final String title;
  final String? placeId;
  final String? note;
  final int sortOrder;
  final DateTime createdAt;
  final DateTime? deletedAt;
  const ItineraryItem({
    required this.id,
    required this.day,
    this.startMin,
    required this.kind,
    required this.title,
    this.placeId,
    this.note,
    required this.sortOrder,
    required this.createdAt,
    this.deletedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['day'] = Variable<String>(day);
    if (!nullToAbsent || startMin != null) {
      map['start_min'] = Variable<int>(startMin);
    }
    {
      map['kind'] = Variable<String>(
        $ItineraryItemsTable.$converterkind.toSql(kind),
      );
    }
    map['title'] = Variable<String>(title);
    if (!nullToAbsent || placeId != null) {
      map['place_id'] = Variable<String>(placeId);
    }
    if (!nullToAbsent || note != null) {
      map['note'] = Variable<String>(note);
    }
    map['sort_order'] = Variable<int>(sortOrder);
    map['created_at'] = Variable<DateTime>(createdAt);
    if (!nullToAbsent || deletedAt != null) {
      map['deleted_at'] = Variable<DateTime>(deletedAt);
    }
    return map;
  }

  ItineraryItemsCompanion toCompanion(bool nullToAbsent) {
    return ItineraryItemsCompanion(
      id: Value(id),
      day: Value(day),
      startMin: startMin == null && nullToAbsent
          ? const Value.absent()
          : Value(startMin),
      kind: Value(kind),
      title: Value(title),
      placeId: placeId == null && nullToAbsent
          ? const Value.absent()
          : Value(placeId),
      note: note == null && nullToAbsent ? const Value.absent() : Value(note),
      sortOrder: Value(sortOrder),
      createdAt: Value(createdAt),
      deletedAt: deletedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAt),
    );
  }

  factory ItineraryItem.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return ItineraryItem(
      id: serializer.fromJson<String>(json['id']),
      day: serializer.fromJson<String>(json['day']),
      startMin: serializer.fromJson<int?>(json['startMin']),
      kind: $ItineraryItemsTable.$converterkind.fromJson(
        serializer.fromJson<String>(json['kind']),
      ),
      title: serializer.fromJson<String>(json['title']),
      placeId: serializer.fromJson<String?>(json['placeId']),
      note: serializer.fromJson<String?>(json['note']),
      sortOrder: serializer.fromJson<int>(json['sortOrder']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
      deletedAt: serializer.fromJson<DateTime?>(json['deletedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'day': serializer.toJson<String>(day),
      'startMin': serializer.toJson<int?>(startMin),
      'kind': serializer.toJson<String>(
        $ItineraryItemsTable.$converterkind.toJson(kind),
      ),
      'title': serializer.toJson<String>(title),
      'placeId': serializer.toJson<String?>(placeId),
      'note': serializer.toJson<String?>(note),
      'sortOrder': serializer.toJson<int>(sortOrder),
      'createdAt': serializer.toJson<DateTime>(createdAt),
      'deletedAt': serializer.toJson<DateTime?>(deletedAt),
    };
  }

  ItineraryItem copyWith({
    String? id,
    String? day,
    Value<int?> startMin = const Value.absent(),
    ItineraryKind? kind,
    String? title,
    Value<String?> placeId = const Value.absent(),
    Value<String?> note = const Value.absent(),
    int? sortOrder,
    DateTime? createdAt,
    Value<DateTime?> deletedAt = const Value.absent(),
  }) => ItineraryItem(
    id: id ?? this.id,
    day: day ?? this.day,
    startMin: startMin.present ? startMin.value : this.startMin,
    kind: kind ?? this.kind,
    title: title ?? this.title,
    placeId: placeId.present ? placeId.value : this.placeId,
    note: note.present ? note.value : this.note,
    sortOrder: sortOrder ?? this.sortOrder,
    createdAt: createdAt ?? this.createdAt,
    deletedAt: deletedAt.present ? deletedAt.value : this.deletedAt,
  );
  ItineraryItem copyWithCompanion(ItineraryItemsCompanion data) {
    return ItineraryItem(
      id: data.id.present ? data.id.value : this.id,
      day: data.day.present ? data.day.value : this.day,
      startMin: data.startMin.present ? data.startMin.value : this.startMin,
      kind: data.kind.present ? data.kind.value : this.kind,
      title: data.title.present ? data.title.value : this.title,
      placeId: data.placeId.present ? data.placeId.value : this.placeId,
      note: data.note.present ? data.note.value : this.note,
      sortOrder: data.sortOrder.present ? data.sortOrder.value : this.sortOrder,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
      deletedAt: data.deletedAt.present ? data.deletedAt.value : this.deletedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('ItineraryItem(')
          ..write('id: $id, ')
          ..write('day: $day, ')
          ..write('startMin: $startMin, ')
          ..write('kind: $kind, ')
          ..write('title: $title, ')
          ..write('placeId: $placeId, ')
          ..write('note: $note, ')
          ..write('sortOrder: $sortOrder, ')
          ..write('createdAt: $createdAt, ')
          ..write('deletedAt: $deletedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    day,
    startMin,
    kind,
    title,
    placeId,
    note,
    sortOrder,
    createdAt,
    deletedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is ItineraryItem &&
          other.id == this.id &&
          other.day == this.day &&
          other.startMin == this.startMin &&
          other.kind == this.kind &&
          other.title == this.title &&
          other.placeId == this.placeId &&
          other.note == this.note &&
          other.sortOrder == this.sortOrder &&
          other.createdAt == this.createdAt &&
          other.deletedAt == this.deletedAt);
}

class ItineraryItemsCompanion extends UpdateCompanion<ItineraryItem> {
  final Value<String> id;
  final Value<String> day;
  final Value<int?> startMin;
  final Value<ItineraryKind> kind;
  final Value<String> title;
  final Value<String?> placeId;
  final Value<String?> note;
  final Value<int> sortOrder;
  final Value<DateTime> createdAt;
  final Value<DateTime?> deletedAt;
  final Value<int> rowid;
  const ItineraryItemsCompanion({
    this.id = const Value.absent(),
    this.day = const Value.absent(),
    this.startMin = const Value.absent(),
    this.kind = const Value.absent(),
    this.title = const Value.absent(),
    this.placeId = const Value.absent(),
    this.note = const Value.absent(),
    this.sortOrder = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ItineraryItemsCompanion.insert({
    required String id,
    required String day,
    this.startMin = const Value.absent(),
    this.kind = const Value.absent(),
    required String title,
    this.placeId = const Value.absent(),
    this.note = const Value.absent(),
    this.sortOrder = const Value.absent(),
    required DateTime createdAt,
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       day = Value(day),
       title = Value(title),
       createdAt = Value(createdAt);
  static Insertable<ItineraryItem> custom({
    Expression<String>? id,
    Expression<String>? day,
    Expression<int>? startMin,
    Expression<String>? kind,
    Expression<String>? title,
    Expression<String>? placeId,
    Expression<String>? note,
    Expression<int>? sortOrder,
    Expression<DateTime>? createdAt,
    Expression<DateTime>? deletedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (day != null) 'day': day,
      if (startMin != null) 'start_min': startMin,
      if (kind != null) 'kind': kind,
      if (title != null) 'title': title,
      if (placeId != null) 'place_id': placeId,
      if (note != null) 'note': note,
      if (sortOrder != null) 'sort_order': sortOrder,
      if (createdAt != null) 'created_at': createdAt,
      if (deletedAt != null) 'deleted_at': deletedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ItineraryItemsCompanion copyWith({
    Value<String>? id,
    Value<String>? day,
    Value<int?>? startMin,
    Value<ItineraryKind>? kind,
    Value<String>? title,
    Value<String?>? placeId,
    Value<String?>? note,
    Value<int>? sortOrder,
    Value<DateTime>? createdAt,
    Value<DateTime?>? deletedAt,
    Value<int>? rowid,
  }) {
    return ItineraryItemsCompanion(
      id: id ?? this.id,
      day: day ?? this.day,
      startMin: startMin ?? this.startMin,
      kind: kind ?? this.kind,
      title: title ?? this.title,
      placeId: placeId ?? this.placeId,
      note: note ?? this.note,
      sortOrder: sortOrder ?? this.sortOrder,
      createdAt: createdAt ?? this.createdAt,
      deletedAt: deletedAt ?? this.deletedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (day.present) {
      map['day'] = Variable<String>(day.value);
    }
    if (startMin.present) {
      map['start_min'] = Variable<int>(startMin.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>(
        $ItineraryItemsTable.$converterkind.toSql(kind.value),
      );
    }
    if (title.present) {
      map['title'] = Variable<String>(title.value);
    }
    if (placeId.present) {
      map['place_id'] = Variable<String>(placeId.value);
    }
    if (note.present) {
      map['note'] = Variable<String>(note.value);
    }
    if (sortOrder.present) {
      map['sort_order'] = Variable<int>(sortOrder.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (deletedAt.present) {
      map['deleted_at'] = Variable<DateTime>(deletedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ItineraryItemsCompanion(')
          ..write('id: $id, ')
          ..write('day: $day, ')
          ..write('startMin: $startMin, ')
          ..write('kind: $kind, ')
          ..write('title: $title, ')
          ..write('placeId: $placeId, ')
          ..write('note: $note, ')
          ..write('sortOrder: $sortOrder, ')
          ..write('createdAt: $createdAt, ')
          ..write('deletedAt: $deletedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ChecklistStatesTable extends ChecklistStates
    with TableInfo<$ChecklistStatesTable, ChecklistState> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ChecklistStatesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _itemIdMeta = const VerificationMeta('itemId');
  @override
  late final GeneratedColumn<String> itemId = GeneratedColumn<String>(
    'item_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _doneMeta = const VerificationMeta('done');
  @override
  late final GeneratedColumn<bool> done = GeneratedColumn<bool>(
    'done',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("done" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  @override
  List<GeneratedColumn> get $columns => [itemId, done];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'checklist_states';
  @override
  VerificationContext validateIntegrity(
    Insertable<ChecklistState> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('item_id')) {
      context.handle(
        _itemIdMeta,
        itemId.isAcceptableOrUnknown(data['item_id']!, _itemIdMeta),
      );
    } else if (isInserting) {
      context.missing(_itemIdMeta);
    }
    if (data.containsKey('done')) {
      context.handle(
        _doneMeta,
        done.isAcceptableOrUnknown(data['done']!, _doneMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {itemId};
  @override
  ChecklistState map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return ChecklistState(
      itemId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}item_id'],
      )!,
      done: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}done'],
      )!,
    );
  }

  @override
  $ChecklistStatesTable createAlias(String alias) {
    return $ChecklistStatesTable(attachedDatabase, alias);
  }
}

class ChecklistState extends DataClass implements Insertable<ChecklistState> {
  final String itemId;
  final bool done;
  const ChecklistState({required this.itemId, required this.done});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['item_id'] = Variable<String>(itemId);
    map['done'] = Variable<bool>(done);
    return map;
  }

  ChecklistStatesCompanion toCompanion(bool nullToAbsent) {
    return ChecklistStatesCompanion(itemId: Value(itemId), done: Value(done));
  }

  factory ChecklistState.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return ChecklistState(
      itemId: serializer.fromJson<String>(json['itemId']),
      done: serializer.fromJson<bool>(json['done']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'itemId': serializer.toJson<String>(itemId),
      'done': serializer.toJson<bool>(done),
    };
  }

  ChecklistState copyWith({String? itemId, bool? done}) =>
      ChecklistState(itemId: itemId ?? this.itemId, done: done ?? this.done);
  ChecklistState copyWithCompanion(ChecklistStatesCompanion data) {
    return ChecklistState(
      itemId: data.itemId.present ? data.itemId.value : this.itemId,
      done: data.done.present ? data.done.value : this.done,
    );
  }

  @override
  String toString() {
    return (StringBuffer('ChecklistState(')
          ..write('itemId: $itemId, ')
          ..write('done: $done')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(itemId, done);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is ChecklistState &&
          other.itemId == this.itemId &&
          other.done == this.done);
}

class ChecklistStatesCompanion extends UpdateCompanion<ChecklistState> {
  final Value<String> itemId;
  final Value<bool> done;
  final Value<int> rowid;
  const ChecklistStatesCompanion({
    this.itemId = const Value.absent(),
    this.done = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ChecklistStatesCompanion.insert({
    required String itemId,
    this.done = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : itemId = Value(itemId);
  static Insertable<ChecklistState> custom({
    Expression<String>? itemId,
    Expression<bool>? done,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (itemId != null) 'item_id': itemId,
      if (done != null) 'done': done,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ChecklistStatesCompanion copyWith({
    Value<String>? itemId,
    Value<bool>? done,
    Value<int>? rowid,
  }) {
    return ChecklistStatesCompanion(
      itemId: itemId ?? this.itemId,
      done: done ?? this.done,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (itemId.present) {
      map['item_id'] = Variable<String>(itemId.value);
    }
    if (done.present) {
      map['done'] = Variable<bool>(done.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ChecklistStatesCompanion(')
          ..write('itemId: $itemId, ')
          ..write('done: $done, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ExpensesTable extends Expenses with TableInfo<$ExpensesTable, Expense> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ExpensesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _amountJpyMeta = const VerificationMeta(
    'amountJpy',
  );
  @override
  late final GeneratedColumn<int> amountJpy = GeneratedColumn<int>(
    'amount_jpy',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _amountHomeMinorMeta = const VerificationMeta(
    'amountHomeMinor',
  );
  @override
  late final GeneratedColumn<int> amountHomeMinor = GeneratedColumn<int>(
    'amount_home_minor',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _homeCurrencyMeta = const VerificationMeta(
    'homeCurrency',
  );
  @override
  late final GeneratedColumn<String> homeCurrency = GeneratedColumn<String>(
    'home_currency',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _fxRateMeta = const VerificationMeta('fxRate');
  @override
  late final GeneratedColumn<String> fxRate = GeneratedColumn<String>(
    'fx_rate',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  late final GeneratedColumnWithTypeConverter<ExpenseCategory, String>
  category = GeneratedColumn<String>(
    'category',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  ).withConverter<ExpenseCategory>($ExpensesTable.$convertercategory);
  @override
  late final GeneratedColumnWithTypeConverter<PayMethod, String> method =
      GeneratedColumn<String>(
        'method',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: true,
      ).withConverter<PayMethod>($ExpensesTable.$convertermethod);
  static const VerificationMeta _noteMeta = const VerificationMeta('note');
  @override
  late final GeneratedColumn<String> note = GeneratedColumn<String>(
    'note',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _placeIdMeta = const VerificationMeta(
    'placeId',
  );
  @override
  late final GeneratedColumn<String> placeId = GeneratedColumn<String>(
    'place_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _spentAtMeta = const VerificationMeta(
    'spentAt',
  );
  @override
  late final GeneratedColumn<DateTime> spentAt = GeneratedColumn<DateTime>(
    'spent_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtMeta = const VerificationMeta(
    'deletedAt',
  );
  @override
  late final GeneratedColumn<DateTime> deletedAt = GeneratedColumn<DateTime>(
    'deleted_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    amountJpy,
    amountHomeMinor,
    homeCurrency,
    fxRate,
    category,
    method,
    note,
    placeId,
    spentAt,
    deletedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'expenses';
  @override
  VerificationContext validateIntegrity(
    Insertable<Expense> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('amount_jpy')) {
      context.handle(
        _amountJpyMeta,
        amountJpy.isAcceptableOrUnknown(data['amount_jpy']!, _amountJpyMeta),
      );
    } else if (isInserting) {
      context.missing(_amountJpyMeta);
    }
    if (data.containsKey('amount_home_minor')) {
      context.handle(
        _amountHomeMinorMeta,
        amountHomeMinor.isAcceptableOrUnknown(
          data['amount_home_minor']!,
          _amountHomeMinorMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_amountHomeMinorMeta);
    }
    if (data.containsKey('home_currency')) {
      context.handle(
        _homeCurrencyMeta,
        homeCurrency.isAcceptableOrUnknown(
          data['home_currency']!,
          _homeCurrencyMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_homeCurrencyMeta);
    }
    if (data.containsKey('fx_rate')) {
      context.handle(
        _fxRateMeta,
        fxRate.isAcceptableOrUnknown(data['fx_rate']!, _fxRateMeta),
      );
    } else if (isInserting) {
      context.missing(_fxRateMeta);
    }
    if (data.containsKey('note')) {
      context.handle(
        _noteMeta,
        note.isAcceptableOrUnknown(data['note']!, _noteMeta),
      );
    }
    if (data.containsKey('place_id')) {
      context.handle(
        _placeIdMeta,
        placeId.isAcceptableOrUnknown(data['place_id']!, _placeIdMeta),
      );
    }
    if (data.containsKey('spent_at')) {
      context.handle(
        _spentAtMeta,
        spentAt.isAcceptableOrUnknown(data['spent_at']!, _spentAtMeta),
      );
    } else if (isInserting) {
      context.missing(_spentAtMeta);
    }
    if (data.containsKey('deleted_at')) {
      context.handle(
        _deletedAtMeta,
        deletedAt.isAcceptableOrUnknown(data['deleted_at']!, _deletedAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Expense map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Expense(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      amountJpy: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}amount_jpy'],
      )!,
      amountHomeMinor: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}amount_home_minor'],
      )!,
      homeCurrency: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}home_currency'],
      )!,
      fxRate: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}fx_rate'],
      )!,
      category: $ExpensesTable.$convertercategory.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}category'],
        )!,
      ),
      method: $ExpensesTable.$convertermethod.fromSql(
        attachedDatabase.typeMapping.read(
          DriftSqlType.string,
          data['${effectivePrefix}method'],
        )!,
      ),
      note: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}note'],
      ),
      placeId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}place_id'],
      ),
      spentAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}spent_at'],
      )!,
      deletedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}deleted_at'],
      ),
    );
  }

  @override
  $ExpensesTable createAlias(String alias) {
    return $ExpensesTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<ExpenseCategory, String, String>
  $convertercategory = const EnumNameConverter<ExpenseCategory>(
    ExpenseCategory.values,
  );
  static JsonTypeConverter2<PayMethod, String, String> $convertermethod =
      const EnumNameConverter<PayMethod>(PayMethod.values);
}

class Expense extends DataClass implements Insertable<Expense> {
  final String id;
  final int amountJpy;
  final int amountHomeMinor;
  final String homeCurrency;
  final String fxRate;
  final ExpenseCategory category;
  final PayMethod method;
  final String? note;
  final String? placeId;
  final DateTime spentAt;
  final DateTime? deletedAt;
  const Expense({
    required this.id,
    required this.amountJpy,
    required this.amountHomeMinor,
    required this.homeCurrency,
    required this.fxRate,
    required this.category,
    required this.method,
    this.note,
    this.placeId,
    required this.spentAt,
    this.deletedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['amount_jpy'] = Variable<int>(amountJpy);
    map['amount_home_minor'] = Variable<int>(amountHomeMinor);
    map['home_currency'] = Variable<String>(homeCurrency);
    map['fx_rate'] = Variable<String>(fxRate);
    {
      map['category'] = Variable<String>(
        $ExpensesTable.$convertercategory.toSql(category),
      );
    }
    {
      map['method'] = Variable<String>(
        $ExpensesTable.$convertermethod.toSql(method),
      );
    }
    if (!nullToAbsent || note != null) {
      map['note'] = Variable<String>(note);
    }
    if (!nullToAbsent || placeId != null) {
      map['place_id'] = Variable<String>(placeId);
    }
    map['spent_at'] = Variable<DateTime>(spentAt);
    if (!nullToAbsent || deletedAt != null) {
      map['deleted_at'] = Variable<DateTime>(deletedAt);
    }
    return map;
  }

  ExpensesCompanion toCompanion(bool nullToAbsent) {
    return ExpensesCompanion(
      id: Value(id),
      amountJpy: Value(amountJpy),
      amountHomeMinor: Value(amountHomeMinor),
      homeCurrency: Value(homeCurrency),
      fxRate: Value(fxRate),
      category: Value(category),
      method: Value(method),
      note: note == null && nullToAbsent ? const Value.absent() : Value(note),
      placeId: placeId == null && nullToAbsent
          ? const Value.absent()
          : Value(placeId),
      spentAt: Value(spentAt),
      deletedAt: deletedAt == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAt),
    );
  }

  factory Expense.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Expense(
      id: serializer.fromJson<String>(json['id']),
      amountJpy: serializer.fromJson<int>(json['amountJpy']),
      amountHomeMinor: serializer.fromJson<int>(json['amountHomeMinor']),
      homeCurrency: serializer.fromJson<String>(json['homeCurrency']),
      fxRate: serializer.fromJson<String>(json['fxRate']),
      category: $ExpensesTable.$convertercategory.fromJson(
        serializer.fromJson<String>(json['category']),
      ),
      method: $ExpensesTable.$convertermethod.fromJson(
        serializer.fromJson<String>(json['method']),
      ),
      note: serializer.fromJson<String?>(json['note']),
      placeId: serializer.fromJson<String?>(json['placeId']),
      spentAt: serializer.fromJson<DateTime>(json['spentAt']),
      deletedAt: serializer.fromJson<DateTime?>(json['deletedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'amountJpy': serializer.toJson<int>(amountJpy),
      'amountHomeMinor': serializer.toJson<int>(amountHomeMinor),
      'homeCurrency': serializer.toJson<String>(homeCurrency),
      'fxRate': serializer.toJson<String>(fxRate),
      'category': serializer.toJson<String>(
        $ExpensesTable.$convertercategory.toJson(category),
      ),
      'method': serializer.toJson<String>(
        $ExpensesTable.$convertermethod.toJson(method),
      ),
      'note': serializer.toJson<String?>(note),
      'placeId': serializer.toJson<String?>(placeId),
      'spentAt': serializer.toJson<DateTime>(spentAt),
      'deletedAt': serializer.toJson<DateTime?>(deletedAt),
    };
  }

  Expense copyWith({
    String? id,
    int? amountJpy,
    int? amountHomeMinor,
    String? homeCurrency,
    String? fxRate,
    ExpenseCategory? category,
    PayMethod? method,
    Value<String?> note = const Value.absent(),
    Value<String?> placeId = const Value.absent(),
    DateTime? spentAt,
    Value<DateTime?> deletedAt = const Value.absent(),
  }) => Expense(
    id: id ?? this.id,
    amountJpy: amountJpy ?? this.amountJpy,
    amountHomeMinor: amountHomeMinor ?? this.amountHomeMinor,
    homeCurrency: homeCurrency ?? this.homeCurrency,
    fxRate: fxRate ?? this.fxRate,
    category: category ?? this.category,
    method: method ?? this.method,
    note: note.present ? note.value : this.note,
    placeId: placeId.present ? placeId.value : this.placeId,
    spentAt: spentAt ?? this.spentAt,
    deletedAt: deletedAt.present ? deletedAt.value : this.deletedAt,
  );
  Expense copyWithCompanion(ExpensesCompanion data) {
    return Expense(
      id: data.id.present ? data.id.value : this.id,
      amountJpy: data.amountJpy.present ? data.amountJpy.value : this.amountJpy,
      amountHomeMinor: data.amountHomeMinor.present
          ? data.amountHomeMinor.value
          : this.amountHomeMinor,
      homeCurrency: data.homeCurrency.present
          ? data.homeCurrency.value
          : this.homeCurrency,
      fxRate: data.fxRate.present ? data.fxRate.value : this.fxRate,
      category: data.category.present ? data.category.value : this.category,
      method: data.method.present ? data.method.value : this.method,
      note: data.note.present ? data.note.value : this.note,
      placeId: data.placeId.present ? data.placeId.value : this.placeId,
      spentAt: data.spentAt.present ? data.spentAt.value : this.spentAt,
      deletedAt: data.deletedAt.present ? data.deletedAt.value : this.deletedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Expense(')
          ..write('id: $id, ')
          ..write('amountJpy: $amountJpy, ')
          ..write('amountHomeMinor: $amountHomeMinor, ')
          ..write('homeCurrency: $homeCurrency, ')
          ..write('fxRate: $fxRate, ')
          ..write('category: $category, ')
          ..write('method: $method, ')
          ..write('note: $note, ')
          ..write('placeId: $placeId, ')
          ..write('spentAt: $spentAt, ')
          ..write('deletedAt: $deletedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    amountJpy,
    amountHomeMinor,
    homeCurrency,
    fxRate,
    category,
    method,
    note,
    placeId,
    spentAt,
    deletedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Expense &&
          other.id == this.id &&
          other.amountJpy == this.amountJpy &&
          other.amountHomeMinor == this.amountHomeMinor &&
          other.homeCurrency == this.homeCurrency &&
          other.fxRate == this.fxRate &&
          other.category == this.category &&
          other.method == this.method &&
          other.note == this.note &&
          other.placeId == this.placeId &&
          other.spentAt == this.spentAt &&
          other.deletedAt == this.deletedAt);
}

class ExpensesCompanion extends UpdateCompanion<Expense> {
  final Value<String> id;
  final Value<int> amountJpy;
  final Value<int> amountHomeMinor;
  final Value<String> homeCurrency;
  final Value<String> fxRate;
  final Value<ExpenseCategory> category;
  final Value<PayMethod> method;
  final Value<String?> note;
  final Value<String?> placeId;
  final Value<DateTime> spentAt;
  final Value<DateTime?> deletedAt;
  final Value<int> rowid;
  const ExpensesCompanion({
    this.id = const Value.absent(),
    this.amountJpy = const Value.absent(),
    this.amountHomeMinor = const Value.absent(),
    this.homeCurrency = const Value.absent(),
    this.fxRate = const Value.absent(),
    this.category = const Value.absent(),
    this.method = const Value.absent(),
    this.note = const Value.absent(),
    this.placeId = const Value.absent(),
    this.spentAt = const Value.absent(),
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ExpensesCompanion.insert({
    required String id,
    required int amountJpy,
    required int amountHomeMinor,
    required String homeCurrency,
    required String fxRate,
    required ExpenseCategory category,
    required PayMethod method,
    this.note = const Value.absent(),
    this.placeId = const Value.absent(),
    required DateTime spentAt,
    this.deletedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       amountJpy = Value(amountJpy),
       amountHomeMinor = Value(amountHomeMinor),
       homeCurrency = Value(homeCurrency),
       fxRate = Value(fxRate),
       category = Value(category),
       method = Value(method),
       spentAt = Value(spentAt);
  static Insertable<Expense> custom({
    Expression<String>? id,
    Expression<int>? amountJpy,
    Expression<int>? amountHomeMinor,
    Expression<String>? homeCurrency,
    Expression<String>? fxRate,
    Expression<String>? category,
    Expression<String>? method,
    Expression<String>? note,
    Expression<String>? placeId,
    Expression<DateTime>? spentAt,
    Expression<DateTime>? deletedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (amountJpy != null) 'amount_jpy': amountJpy,
      if (amountHomeMinor != null) 'amount_home_minor': amountHomeMinor,
      if (homeCurrency != null) 'home_currency': homeCurrency,
      if (fxRate != null) 'fx_rate': fxRate,
      if (category != null) 'category': category,
      if (method != null) 'method': method,
      if (note != null) 'note': note,
      if (placeId != null) 'place_id': placeId,
      if (spentAt != null) 'spent_at': spentAt,
      if (deletedAt != null) 'deleted_at': deletedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ExpensesCompanion copyWith({
    Value<String>? id,
    Value<int>? amountJpy,
    Value<int>? amountHomeMinor,
    Value<String>? homeCurrency,
    Value<String>? fxRate,
    Value<ExpenseCategory>? category,
    Value<PayMethod>? method,
    Value<String?>? note,
    Value<String?>? placeId,
    Value<DateTime>? spentAt,
    Value<DateTime?>? deletedAt,
    Value<int>? rowid,
  }) {
    return ExpensesCompanion(
      id: id ?? this.id,
      amountJpy: amountJpy ?? this.amountJpy,
      amountHomeMinor: amountHomeMinor ?? this.amountHomeMinor,
      homeCurrency: homeCurrency ?? this.homeCurrency,
      fxRate: fxRate ?? this.fxRate,
      category: category ?? this.category,
      method: method ?? this.method,
      note: note ?? this.note,
      placeId: placeId ?? this.placeId,
      spentAt: spentAt ?? this.spentAt,
      deletedAt: deletedAt ?? this.deletedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (amountJpy.present) {
      map['amount_jpy'] = Variable<int>(amountJpy.value);
    }
    if (amountHomeMinor.present) {
      map['amount_home_minor'] = Variable<int>(amountHomeMinor.value);
    }
    if (homeCurrency.present) {
      map['home_currency'] = Variable<String>(homeCurrency.value);
    }
    if (fxRate.present) {
      map['fx_rate'] = Variable<String>(fxRate.value);
    }
    if (category.present) {
      map['category'] = Variable<String>(
        $ExpensesTable.$convertercategory.toSql(category.value),
      );
    }
    if (method.present) {
      map['method'] = Variable<String>(
        $ExpensesTable.$convertermethod.toSql(method.value),
      );
    }
    if (note.present) {
      map['note'] = Variable<String>(note.value);
    }
    if (placeId.present) {
      map['place_id'] = Variable<String>(placeId.value);
    }
    if (spentAt.present) {
      map['spent_at'] = Variable<DateTime>(spentAt.value);
    }
    if (deletedAt.present) {
      map['deleted_at'] = Variable<DateTime>(deletedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ExpensesCompanion(')
          ..write('id: $id, ')
          ..write('amountJpy: $amountJpy, ')
          ..write('amountHomeMinor: $amountHomeMinor, ')
          ..write('homeCurrency: $homeCurrency, ')
          ..write('fxRate: $fxRate, ')
          ..write('category: $category, ')
          ..write('method: $method, ')
          ..write('note: $note, ')
          ..write('placeId: $placeId, ')
          ..write('spentAt: $spentAt, ')
          ..write('deletedAt: $deletedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $TaxFreeReceiptsTable extends TaxFreeReceipts
    with TableInfo<$TaxFreeReceiptsTable, TaxFreeReceipt> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $TaxFreeReceiptsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _shopMeta = const VerificationMeta('shop');
  @override
  late final GeneratedColumn<String> shop = GeneratedColumn<String>(
    'shop',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _amountExTaxJpyMeta = const VerificationMeta(
    'amountExTaxJpy',
  );
  @override
  late final GeneratedColumn<int> amountExTaxJpy = GeneratedColumn<int>(
    'amount_ex_tax_jpy',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _purchaseDateMeta = const VerificationMeta(
    'purchaseDate',
  );
  @override
  late final GeneratedColumn<String> purchaseDate = GeneratedColumn<String>(
    'purchase_date',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    shop,
    amountExTaxJpy,
    purchaseDate,
    createdAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'tax_free_receipts';
  @override
  VerificationContext validateIntegrity(
    Insertable<TaxFreeReceipt> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('shop')) {
      context.handle(
        _shopMeta,
        shop.isAcceptableOrUnknown(data['shop']!, _shopMeta),
      );
    } else if (isInserting) {
      context.missing(_shopMeta);
    }
    if (data.containsKey('amount_ex_tax_jpy')) {
      context.handle(
        _amountExTaxJpyMeta,
        amountExTaxJpy.isAcceptableOrUnknown(
          data['amount_ex_tax_jpy']!,
          _amountExTaxJpyMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_amountExTaxJpyMeta);
    }
    if (data.containsKey('purchase_date')) {
      context.handle(
        _purchaseDateMeta,
        purchaseDate.isAcceptableOrUnknown(
          data['purchase_date']!,
          _purchaseDateMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_purchaseDateMeta);
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  TaxFreeReceipt map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return TaxFreeReceipt(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      shop: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}shop'],
      )!,
      amountExTaxJpy: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}amount_ex_tax_jpy'],
      )!,
      purchaseDate: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}purchase_date'],
      )!,
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
    );
  }

  @override
  $TaxFreeReceiptsTable createAlias(String alias) {
    return $TaxFreeReceiptsTable(attachedDatabase, alias);
  }
}

class TaxFreeReceipt extends DataClass implements Insertable<TaxFreeReceipt> {
  final String id;
  final String shop;
  final int amountExTaxJpy;
  final String purchaseDate;
  final DateTime createdAt;
  const TaxFreeReceipt({
    required this.id,
    required this.shop,
    required this.amountExTaxJpy,
    required this.purchaseDate,
    required this.createdAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['shop'] = Variable<String>(shop);
    map['amount_ex_tax_jpy'] = Variable<int>(amountExTaxJpy);
    map['purchase_date'] = Variable<String>(purchaseDate);
    map['created_at'] = Variable<DateTime>(createdAt);
    return map;
  }

  TaxFreeReceiptsCompanion toCompanion(bool nullToAbsent) {
    return TaxFreeReceiptsCompanion(
      id: Value(id),
      shop: Value(shop),
      amountExTaxJpy: Value(amountExTaxJpy),
      purchaseDate: Value(purchaseDate),
      createdAt: Value(createdAt),
    );
  }

  factory TaxFreeReceipt.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return TaxFreeReceipt(
      id: serializer.fromJson<String>(json['id']),
      shop: serializer.fromJson<String>(json['shop']),
      amountExTaxJpy: serializer.fromJson<int>(json['amountExTaxJpy']),
      purchaseDate: serializer.fromJson<String>(json['purchaseDate']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'shop': serializer.toJson<String>(shop),
      'amountExTaxJpy': serializer.toJson<int>(amountExTaxJpy),
      'purchaseDate': serializer.toJson<String>(purchaseDate),
      'createdAt': serializer.toJson<DateTime>(createdAt),
    };
  }

  TaxFreeReceipt copyWith({
    String? id,
    String? shop,
    int? amountExTaxJpy,
    String? purchaseDate,
    DateTime? createdAt,
  }) => TaxFreeReceipt(
    id: id ?? this.id,
    shop: shop ?? this.shop,
    amountExTaxJpy: amountExTaxJpy ?? this.amountExTaxJpy,
    purchaseDate: purchaseDate ?? this.purchaseDate,
    createdAt: createdAt ?? this.createdAt,
  );
  TaxFreeReceipt copyWithCompanion(TaxFreeReceiptsCompanion data) {
    return TaxFreeReceipt(
      id: data.id.present ? data.id.value : this.id,
      shop: data.shop.present ? data.shop.value : this.shop,
      amountExTaxJpy: data.amountExTaxJpy.present
          ? data.amountExTaxJpy.value
          : this.amountExTaxJpy,
      purchaseDate: data.purchaseDate.present
          ? data.purchaseDate.value
          : this.purchaseDate,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('TaxFreeReceipt(')
          ..write('id: $id, ')
          ..write('shop: $shop, ')
          ..write('amountExTaxJpy: $amountExTaxJpy, ')
          ..write('purchaseDate: $purchaseDate, ')
          ..write('createdAt: $createdAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode =>
      Object.hash(id, shop, amountExTaxJpy, purchaseDate, createdAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is TaxFreeReceipt &&
          other.id == this.id &&
          other.shop == this.shop &&
          other.amountExTaxJpy == this.amountExTaxJpy &&
          other.purchaseDate == this.purchaseDate &&
          other.createdAt == this.createdAt);
}

class TaxFreeReceiptsCompanion extends UpdateCompanion<TaxFreeReceipt> {
  final Value<String> id;
  final Value<String> shop;
  final Value<int> amountExTaxJpy;
  final Value<String> purchaseDate;
  final Value<DateTime> createdAt;
  final Value<int> rowid;
  const TaxFreeReceiptsCompanion({
    this.id = const Value.absent(),
    this.shop = const Value.absent(),
    this.amountExTaxJpy = const Value.absent(),
    this.purchaseDate = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  TaxFreeReceiptsCompanion.insert({
    required String id,
    required String shop,
    required int amountExTaxJpy,
    required String purchaseDate,
    required DateTime createdAt,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       shop = Value(shop),
       amountExTaxJpy = Value(amountExTaxJpy),
       purchaseDate = Value(purchaseDate),
       createdAt = Value(createdAt);
  static Insertable<TaxFreeReceipt> custom({
    Expression<String>? id,
    Expression<String>? shop,
    Expression<int>? amountExTaxJpy,
    Expression<String>? purchaseDate,
    Expression<DateTime>? createdAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (shop != null) 'shop': shop,
      if (amountExTaxJpy != null) 'amount_ex_tax_jpy': amountExTaxJpy,
      if (purchaseDate != null) 'purchase_date': purchaseDate,
      if (createdAt != null) 'created_at': createdAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  TaxFreeReceiptsCompanion copyWith({
    Value<String>? id,
    Value<String>? shop,
    Value<int>? amountExTaxJpy,
    Value<String>? purchaseDate,
    Value<DateTime>? createdAt,
    Value<int>? rowid,
  }) {
    return TaxFreeReceiptsCompanion(
      id: id ?? this.id,
      shop: shop ?? this.shop,
      amountExTaxJpy: amountExTaxJpy ?? this.amountExTaxJpy,
      purchaseDate: purchaseDate ?? this.purchaseDate,
      createdAt: createdAt ?? this.createdAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (shop.present) {
      map['shop'] = Variable<String>(shop.value);
    }
    if (amountExTaxJpy.present) {
      map['amount_ex_tax_jpy'] = Variable<int>(amountExTaxJpy.value);
    }
    if (purchaseDate.present) {
      map['purchase_date'] = Variable<String>(purchaseDate.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('TaxFreeReceiptsCompanion(')
          ..write('id: $id, ')
          ..write('shop: $shop, ')
          ..write('amountExTaxJpy: $amountExTaxJpy, ')
          ..write('purchaseDate: $purchaseDate, ')
          ..write('createdAt: $createdAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $FxRatesTable extends FxRates with TableInfo<$FxRatesTable, FxRate> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $FxRatesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _baseMeta = const VerificationMeta('base');
  @override
  late final GeneratedColumn<String> base = GeneratedColumn<String>(
    'base',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _quoteMeta = const VerificationMeta('quote');
  @override
  late final GeneratedColumn<String> quote = GeneratedColumn<String>(
    'quote',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _rateMeta = const VerificationMeta('rate');
  @override
  late final GeneratedColumn<String> rate = GeneratedColumn<String>(
    'rate',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _asOfMeta = const VerificationMeta('asOf');
  @override
  late final GeneratedColumn<String> asOf = GeneratedColumn<String>(
    'as_of',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _fetchedAtMeta = const VerificationMeta(
    'fetchedAt',
  );
  @override
  late final GeneratedColumn<DateTime> fetchedAt = GeneratedColumn<DateTime>(
    'fetched_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _sourceMeta = const VerificationMeta('source');
  @override
  late final GeneratedColumn<String> source = GeneratedColumn<String>(
    'source',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    base,
    quote,
    rate,
    asOf,
    fetchedAt,
    source,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'fx_rates';
  @override
  VerificationContext validateIntegrity(
    Insertable<FxRate> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('base')) {
      context.handle(
        _baseMeta,
        base.isAcceptableOrUnknown(data['base']!, _baseMeta),
      );
    } else if (isInserting) {
      context.missing(_baseMeta);
    }
    if (data.containsKey('quote')) {
      context.handle(
        _quoteMeta,
        quote.isAcceptableOrUnknown(data['quote']!, _quoteMeta),
      );
    } else if (isInserting) {
      context.missing(_quoteMeta);
    }
    if (data.containsKey('rate')) {
      context.handle(
        _rateMeta,
        rate.isAcceptableOrUnknown(data['rate']!, _rateMeta),
      );
    } else if (isInserting) {
      context.missing(_rateMeta);
    }
    if (data.containsKey('as_of')) {
      context.handle(
        _asOfMeta,
        asOf.isAcceptableOrUnknown(data['as_of']!, _asOfMeta),
      );
    } else if (isInserting) {
      context.missing(_asOfMeta);
    }
    if (data.containsKey('fetched_at')) {
      context.handle(
        _fetchedAtMeta,
        fetchedAt.isAcceptableOrUnknown(data['fetched_at']!, _fetchedAtMeta),
      );
    } else if (isInserting) {
      context.missing(_fetchedAtMeta);
    }
    if (data.containsKey('source')) {
      context.handle(
        _sourceMeta,
        source.isAcceptableOrUnknown(data['source']!, _sourceMeta),
      );
    } else if (isInserting) {
      context.missing(_sourceMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {base, quote};
  @override
  FxRate map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return FxRate(
      base: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}base'],
      )!,
      quote: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}quote'],
      )!,
      rate: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}rate'],
      )!,
      asOf: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}as_of'],
      )!,
      fetchedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}fetched_at'],
      )!,
      source: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}source'],
      )!,
    );
  }

  @override
  $FxRatesTable createAlias(String alias) {
    return $FxRatesTable(attachedDatabase, alias);
  }
}

class FxRate extends DataClass implements Insertable<FxRate> {
  final String base;
  final String quote;
  final String rate;
  final String asOf;
  final DateTime fetchedAt;
  final String source;
  const FxRate({
    required this.base,
    required this.quote,
    required this.rate,
    required this.asOf,
    required this.fetchedAt,
    required this.source,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['base'] = Variable<String>(base);
    map['quote'] = Variable<String>(quote);
    map['rate'] = Variable<String>(rate);
    map['as_of'] = Variable<String>(asOf);
    map['fetched_at'] = Variable<DateTime>(fetchedAt);
    map['source'] = Variable<String>(source);
    return map;
  }

  FxRatesCompanion toCompanion(bool nullToAbsent) {
    return FxRatesCompanion(
      base: Value(base),
      quote: Value(quote),
      rate: Value(rate),
      asOf: Value(asOf),
      fetchedAt: Value(fetchedAt),
      source: Value(source),
    );
  }

  factory FxRate.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return FxRate(
      base: serializer.fromJson<String>(json['base']),
      quote: serializer.fromJson<String>(json['quote']),
      rate: serializer.fromJson<String>(json['rate']),
      asOf: serializer.fromJson<String>(json['asOf']),
      fetchedAt: serializer.fromJson<DateTime>(json['fetchedAt']),
      source: serializer.fromJson<String>(json['source']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'base': serializer.toJson<String>(base),
      'quote': serializer.toJson<String>(quote),
      'rate': serializer.toJson<String>(rate),
      'asOf': serializer.toJson<String>(asOf),
      'fetchedAt': serializer.toJson<DateTime>(fetchedAt),
      'source': serializer.toJson<String>(source),
    };
  }

  FxRate copyWith({
    String? base,
    String? quote,
    String? rate,
    String? asOf,
    DateTime? fetchedAt,
    String? source,
  }) => FxRate(
    base: base ?? this.base,
    quote: quote ?? this.quote,
    rate: rate ?? this.rate,
    asOf: asOf ?? this.asOf,
    fetchedAt: fetchedAt ?? this.fetchedAt,
    source: source ?? this.source,
  );
  FxRate copyWithCompanion(FxRatesCompanion data) {
    return FxRate(
      base: data.base.present ? data.base.value : this.base,
      quote: data.quote.present ? data.quote.value : this.quote,
      rate: data.rate.present ? data.rate.value : this.rate,
      asOf: data.asOf.present ? data.asOf.value : this.asOf,
      fetchedAt: data.fetchedAt.present ? data.fetchedAt.value : this.fetchedAt,
      source: data.source.present ? data.source.value : this.source,
    );
  }

  @override
  String toString() {
    return (StringBuffer('FxRate(')
          ..write('base: $base, ')
          ..write('quote: $quote, ')
          ..write('rate: $rate, ')
          ..write('asOf: $asOf, ')
          ..write('fetchedAt: $fetchedAt, ')
          ..write('source: $source')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(base, quote, rate, asOf, fetchedAt, source);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is FxRate &&
          other.base == this.base &&
          other.quote == this.quote &&
          other.rate == this.rate &&
          other.asOf == this.asOf &&
          other.fetchedAt == this.fetchedAt &&
          other.source == this.source);
}

class FxRatesCompanion extends UpdateCompanion<FxRate> {
  final Value<String> base;
  final Value<String> quote;
  final Value<String> rate;
  final Value<String> asOf;
  final Value<DateTime> fetchedAt;
  final Value<String> source;
  final Value<int> rowid;
  const FxRatesCompanion({
    this.base = const Value.absent(),
    this.quote = const Value.absent(),
    this.rate = const Value.absent(),
    this.asOf = const Value.absent(),
    this.fetchedAt = const Value.absent(),
    this.source = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  FxRatesCompanion.insert({
    required String base,
    required String quote,
    required String rate,
    required String asOf,
    required DateTime fetchedAt,
    required String source,
    this.rowid = const Value.absent(),
  }) : base = Value(base),
       quote = Value(quote),
       rate = Value(rate),
       asOf = Value(asOf),
       fetchedAt = Value(fetchedAt),
       source = Value(source);
  static Insertable<FxRate> custom({
    Expression<String>? base,
    Expression<String>? quote,
    Expression<String>? rate,
    Expression<String>? asOf,
    Expression<DateTime>? fetchedAt,
    Expression<String>? source,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (base != null) 'base': base,
      if (quote != null) 'quote': quote,
      if (rate != null) 'rate': rate,
      if (asOf != null) 'as_of': asOf,
      if (fetchedAt != null) 'fetched_at': fetchedAt,
      if (source != null) 'source': source,
      if (rowid != null) 'rowid': rowid,
    });
  }

  FxRatesCompanion copyWith({
    Value<String>? base,
    Value<String>? quote,
    Value<String>? rate,
    Value<String>? asOf,
    Value<DateTime>? fetchedAt,
    Value<String>? source,
    Value<int>? rowid,
  }) {
    return FxRatesCompanion(
      base: base ?? this.base,
      quote: quote ?? this.quote,
      rate: rate ?? this.rate,
      asOf: asOf ?? this.asOf,
      fetchedAt: fetchedAt ?? this.fetchedAt,
      source: source ?? this.source,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (base.present) {
      map['base'] = Variable<String>(base.value);
    }
    if (quote.present) {
      map['quote'] = Variable<String>(quote.value);
    }
    if (rate.present) {
      map['rate'] = Variable<String>(rate.value);
    }
    if (asOf.present) {
      map['as_of'] = Variable<String>(asOf.value);
    }
    if (fetchedAt.present) {
      map['fetched_at'] = Variable<DateTime>(fetchedAt.value);
    }
    if (source.present) {
      map['source'] = Variable<String>(source.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('FxRatesCompanion(')
          ..write('base: $base, ')
          ..write('quote: $quote, ')
          ..write('rate: $rate, ')
          ..write('asOf: $asOf, ')
          ..write('fetchedAt: $fetchedAt, ')
          ..write('source: $source, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $UsageLedgerTable extends UsageLedger
    with TableInfo<$UsageLedgerTable, UsageLedgerData> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $UsageLedgerTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _tsMeta = const VerificationMeta('ts');
  @override
  late final GeneratedColumn<DateTime> ts = GeneratedColumn<DateTime>(
    'ts',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _kindMeta = const VerificationMeta('kind');
  @override
  late final GeneratedColumn<String> kind = GeneratedColumn<String>(
    'kind',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _modelMeta = const VerificationMeta('model');
  @override
  late final GeneratedColumn<String> model = GeneratedColumn<String>(
    'model',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _inTokensMeta = const VerificationMeta(
    'inTokens',
  );
  @override
  late final GeneratedColumn<int> inTokens = GeneratedColumn<int>(
    'in_tokens',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _outTokensMeta = const VerificationMeta(
    'outTokens',
  );
  @override
  late final GeneratedColumn<int> outTokens = GeneratedColumn<int>(
    'out_tokens',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _streamSecondsMeta = const VerificationMeta(
    'streamSeconds',
  );
  @override
  late final GeneratedColumn<int> streamSeconds = GeneratedColumn<int>(
    'stream_seconds',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _costUsdMicrosMeta = const VerificationMeta(
    'costUsdMicros',
  );
  @override
  late final GeneratedColumn<int> costUsdMicros = GeneratedColumn<int>(
    'cost_usd_micros',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    ts,
    kind,
    model,
    inTokens,
    outTokens,
    streamSeconds,
    costUsdMicros,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'usage_ledger';
  @override
  VerificationContext validateIntegrity(
    Insertable<UsageLedgerData> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('ts')) {
      context.handle(_tsMeta, ts.isAcceptableOrUnknown(data['ts']!, _tsMeta));
    } else if (isInserting) {
      context.missing(_tsMeta);
    }
    if (data.containsKey('kind')) {
      context.handle(
        _kindMeta,
        kind.isAcceptableOrUnknown(data['kind']!, _kindMeta),
      );
    } else if (isInserting) {
      context.missing(_kindMeta);
    }
    if (data.containsKey('model')) {
      context.handle(
        _modelMeta,
        model.isAcceptableOrUnknown(data['model']!, _modelMeta),
      );
    } else if (isInserting) {
      context.missing(_modelMeta);
    }
    if (data.containsKey('in_tokens')) {
      context.handle(
        _inTokensMeta,
        inTokens.isAcceptableOrUnknown(data['in_tokens']!, _inTokensMeta),
      );
    }
    if (data.containsKey('out_tokens')) {
      context.handle(
        _outTokensMeta,
        outTokens.isAcceptableOrUnknown(data['out_tokens']!, _outTokensMeta),
      );
    }
    if (data.containsKey('stream_seconds')) {
      context.handle(
        _streamSecondsMeta,
        streamSeconds.isAcceptableOrUnknown(
          data['stream_seconds']!,
          _streamSecondsMeta,
        ),
      );
    }
    if (data.containsKey('cost_usd_micros')) {
      context.handle(
        _costUsdMicrosMeta,
        costUsdMicros.isAcceptableOrUnknown(
          data['cost_usd_micros']!,
          _costUsdMicrosMeta,
        ),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  UsageLedgerData map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return UsageLedgerData(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      ts: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}ts'],
      )!,
      kind: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}kind'],
      )!,
      model: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}model'],
      )!,
      inTokens: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}in_tokens'],
      )!,
      outTokens: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}out_tokens'],
      )!,
      streamSeconds: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}stream_seconds'],
      )!,
      costUsdMicros: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}cost_usd_micros'],
      )!,
    );
  }

  @override
  $UsageLedgerTable createAlias(String alias) {
    return $UsageLedgerTable(attachedDatabase, alias);
  }
}

class UsageLedgerData extends DataClass implements Insertable<UsageLedgerData> {
  final int id;
  final DateTime ts;
  final String kind;
  final String model;
  final int inTokens;
  final int outTokens;
  final int streamSeconds;
  final int costUsdMicros;
  const UsageLedgerData({
    required this.id,
    required this.ts,
    required this.kind,
    required this.model,
    required this.inTokens,
    required this.outTokens,
    required this.streamSeconds,
    required this.costUsdMicros,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['ts'] = Variable<DateTime>(ts);
    map['kind'] = Variable<String>(kind);
    map['model'] = Variable<String>(model);
    map['in_tokens'] = Variable<int>(inTokens);
    map['out_tokens'] = Variable<int>(outTokens);
    map['stream_seconds'] = Variable<int>(streamSeconds);
    map['cost_usd_micros'] = Variable<int>(costUsdMicros);
    return map;
  }

  UsageLedgerCompanion toCompanion(bool nullToAbsent) {
    return UsageLedgerCompanion(
      id: Value(id),
      ts: Value(ts),
      kind: Value(kind),
      model: Value(model),
      inTokens: Value(inTokens),
      outTokens: Value(outTokens),
      streamSeconds: Value(streamSeconds),
      costUsdMicros: Value(costUsdMicros),
    );
  }

  factory UsageLedgerData.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return UsageLedgerData(
      id: serializer.fromJson<int>(json['id']),
      ts: serializer.fromJson<DateTime>(json['ts']),
      kind: serializer.fromJson<String>(json['kind']),
      model: serializer.fromJson<String>(json['model']),
      inTokens: serializer.fromJson<int>(json['inTokens']),
      outTokens: serializer.fromJson<int>(json['outTokens']),
      streamSeconds: serializer.fromJson<int>(json['streamSeconds']),
      costUsdMicros: serializer.fromJson<int>(json['costUsdMicros']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'ts': serializer.toJson<DateTime>(ts),
      'kind': serializer.toJson<String>(kind),
      'model': serializer.toJson<String>(model),
      'inTokens': serializer.toJson<int>(inTokens),
      'outTokens': serializer.toJson<int>(outTokens),
      'streamSeconds': serializer.toJson<int>(streamSeconds),
      'costUsdMicros': serializer.toJson<int>(costUsdMicros),
    };
  }

  UsageLedgerData copyWith({
    int? id,
    DateTime? ts,
    String? kind,
    String? model,
    int? inTokens,
    int? outTokens,
    int? streamSeconds,
    int? costUsdMicros,
  }) => UsageLedgerData(
    id: id ?? this.id,
    ts: ts ?? this.ts,
    kind: kind ?? this.kind,
    model: model ?? this.model,
    inTokens: inTokens ?? this.inTokens,
    outTokens: outTokens ?? this.outTokens,
    streamSeconds: streamSeconds ?? this.streamSeconds,
    costUsdMicros: costUsdMicros ?? this.costUsdMicros,
  );
  UsageLedgerData copyWithCompanion(UsageLedgerCompanion data) {
    return UsageLedgerData(
      id: data.id.present ? data.id.value : this.id,
      ts: data.ts.present ? data.ts.value : this.ts,
      kind: data.kind.present ? data.kind.value : this.kind,
      model: data.model.present ? data.model.value : this.model,
      inTokens: data.inTokens.present ? data.inTokens.value : this.inTokens,
      outTokens: data.outTokens.present ? data.outTokens.value : this.outTokens,
      streamSeconds: data.streamSeconds.present
          ? data.streamSeconds.value
          : this.streamSeconds,
      costUsdMicros: data.costUsdMicros.present
          ? data.costUsdMicros.value
          : this.costUsdMicros,
    );
  }

  @override
  String toString() {
    return (StringBuffer('UsageLedgerData(')
          ..write('id: $id, ')
          ..write('ts: $ts, ')
          ..write('kind: $kind, ')
          ..write('model: $model, ')
          ..write('inTokens: $inTokens, ')
          ..write('outTokens: $outTokens, ')
          ..write('streamSeconds: $streamSeconds, ')
          ..write('costUsdMicros: $costUsdMicros')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    ts,
    kind,
    model,
    inTokens,
    outTokens,
    streamSeconds,
    costUsdMicros,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is UsageLedgerData &&
          other.id == this.id &&
          other.ts == this.ts &&
          other.kind == this.kind &&
          other.model == this.model &&
          other.inTokens == this.inTokens &&
          other.outTokens == this.outTokens &&
          other.streamSeconds == this.streamSeconds &&
          other.costUsdMicros == this.costUsdMicros);
}

class UsageLedgerCompanion extends UpdateCompanion<UsageLedgerData> {
  final Value<int> id;
  final Value<DateTime> ts;
  final Value<String> kind;
  final Value<String> model;
  final Value<int> inTokens;
  final Value<int> outTokens;
  final Value<int> streamSeconds;
  final Value<int> costUsdMicros;
  const UsageLedgerCompanion({
    this.id = const Value.absent(),
    this.ts = const Value.absent(),
    this.kind = const Value.absent(),
    this.model = const Value.absent(),
    this.inTokens = const Value.absent(),
    this.outTokens = const Value.absent(),
    this.streamSeconds = const Value.absent(),
    this.costUsdMicros = const Value.absent(),
  });
  UsageLedgerCompanion.insert({
    this.id = const Value.absent(),
    required DateTime ts,
    required String kind,
    required String model,
    this.inTokens = const Value.absent(),
    this.outTokens = const Value.absent(),
    this.streamSeconds = const Value.absent(),
    this.costUsdMicros = const Value.absent(),
  }) : ts = Value(ts),
       kind = Value(kind),
       model = Value(model);
  static Insertable<UsageLedgerData> custom({
    Expression<int>? id,
    Expression<DateTime>? ts,
    Expression<String>? kind,
    Expression<String>? model,
    Expression<int>? inTokens,
    Expression<int>? outTokens,
    Expression<int>? streamSeconds,
    Expression<int>? costUsdMicros,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (ts != null) 'ts': ts,
      if (kind != null) 'kind': kind,
      if (model != null) 'model': model,
      if (inTokens != null) 'in_tokens': inTokens,
      if (outTokens != null) 'out_tokens': outTokens,
      if (streamSeconds != null) 'stream_seconds': streamSeconds,
      if (costUsdMicros != null) 'cost_usd_micros': costUsdMicros,
    });
  }

  UsageLedgerCompanion copyWith({
    Value<int>? id,
    Value<DateTime>? ts,
    Value<String>? kind,
    Value<String>? model,
    Value<int>? inTokens,
    Value<int>? outTokens,
    Value<int>? streamSeconds,
    Value<int>? costUsdMicros,
  }) {
    return UsageLedgerCompanion(
      id: id ?? this.id,
      ts: ts ?? this.ts,
      kind: kind ?? this.kind,
      model: model ?? this.model,
      inTokens: inTokens ?? this.inTokens,
      outTokens: outTokens ?? this.outTokens,
      streamSeconds: streamSeconds ?? this.streamSeconds,
      costUsdMicros: costUsdMicros ?? this.costUsdMicros,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (ts.present) {
      map['ts'] = Variable<DateTime>(ts.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>(kind.value);
    }
    if (model.present) {
      map['model'] = Variable<String>(model.value);
    }
    if (inTokens.present) {
      map['in_tokens'] = Variable<int>(inTokens.value);
    }
    if (outTokens.present) {
      map['out_tokens'] = Variable<int>(outTokens.value);
    }
    if (streamSeconds.present) {
      map['stream_seconds'] = Variable<int>(streamSeconds.value);
    }
    if (costUsdMicros.present) {
      map['cost_usd_micros'] = Variable<int>(costUsdMicros.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('UsageLedgerCompanion(')
          ..write('id: $id, ')
          ..write('ts: $ts, ')
          ..write('kind: $kind, ')
          ..write('model: $model, ')
          ..write('inTokens: $inTokens, ')
          ..write('outTokens: $outTokens, ')
          ..write('streamSeconds: $streamSeconds, ')
          ..write('costUsdMicros: $costUsdMicros')
          ..write(')'))
        .toString();
  }
}

class $KvCacheTable extends KvCache with TableInfo<$KvCacheTable, KvCacheData> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $KvCacheTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _keyMeta = const VerificationMeta('key');
  @override
  late final GeneratedColumn<String> key = GeneratedColumn<String>(
    'key',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _valueJsonMeta = const VerificationMeta(
    'valueJson',
  );
  @override
  late final GeneratedColumn<String> valueJson = GeneratedColumn<String>(
    'value_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _expiresAtMeta = const VerificationMeta(
    'expiresAt',
  );
  @override
  late final GeneratedColumn<DateTime> expiresAt = GeneratedColumn<DateTime>(
    'expires_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [key, valueJson, expiresAt];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'kv_cache';
  @override
  VerificationContext validateIntegrity(
    Insertable<KvCacheData> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('key')) {
      context.handle(
        _keyMeta,
        key.isAcceptableOrUnknown(data['key']!, _keyMeta),
      );
    } else if (isInserting) {
      context.missing(_keyMeta);
    }
    if (data.containsKey('value_json')) {
      context.handle(
        _valueJsonMeta,
        valueJson.isAcceptableOrUnknown(data['value_json']!, _valueJsonMeta),
      );
    } else if (isInserting) {
      context.missing(_valueJsonMeta);
    }
    if (data.containsKey('expires_at')) {
      context.handle(
        _expiresAtMeta,
        expiresAt.isAcceptableOrUnknown(data['expires_at']!, _expiresAtMeta),
      );
    } else if (isInserting) {
      context.missing(_expiresAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {key};
  @override
  KvCacheData map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return KvCacheData(
      key: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}key'],
      )!,
      valueJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}value_json'],
      )!,
      expiresAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}expires_at'],
      )!,
    );
  }

  @override
  $KvCacheTable createAlias(String alias) {
    return $KvCacheTable(attachedDatabase, alias);
  }
}

class KvCacheData extends DataClass implements Insertable<KvCacheData> {
  final String key;
  final String valueJson;
  final DateTime expiresAt;
  const KvCacheData({
    required this.key,
    required this.valueJson,
    required this.expiresAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['key'] = Variable<String>(key);
    map['value_json'] = Variable<String>(valueJson);
    map['expires_at'] = Variable<DateTime>(expiresAt);
    return map;
  }

  KvCacheCompanion toCompanion(bool nullToAbsent) {
    return KvCacheCompanion(
      key: Value(key),
      valueJson: Value(valueJson),
      expiresAt: Value(expiresAt),
    );
  }

  factory KvCacheData.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return KvCacheData(
      key: serializer.fromJson<String>(json['key']),
      valueJson: serializer.fromJson<String>(json['valueJson']),
      expiresAt: serializer.fromJson<DateTime>(json['expiresAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'key': serializer.toJson<String>(key),
      'valueJson': serializer.toJson<String>(valueJson),
      'expiresAt': serializer.toJson<DateTime>(expiresAt),
    };
  }

  KvCacheData copyWith({String? key, String? valueJson, DateTime? expiresAt}) =>
      KvCacheData(
        key: key ?? this.key,
        valueJson: valueJson ?? this.valueJson,
        expiresAt: expiresAt ?? this.expiresAt,
      );
  KvCacheData copyWithCompanion(KvCacheCompanion data) {
    return KvCacheData(
      key: data.key.present ? data.key.value : this.key,
      valueJson: data.valueJson.present ? data.valueJson.value : this.valueJson,
      expiresAt: data.expiresAt.present ? data.expiresAt.value : this.expiresAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('KvCacheData(')
          ..write('key: $key, ')
          ..write('valueJson: $valueJson, ')
          ..write('expiresAt: $expiresAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(key, valueJson, expiresAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is KvCacheData &&
          other.key == this.key &&
          other.valueJson == this.valueJson &&
          other.expiresAt == this.expiresAt);
}

class KvCacheCompanion extends UpdateCompanion<KvCacheData> {
  final Value<String> key;
  final Value<String> valueJson;
  final Value<DateTime> expiresAt;
  final Value<int> rowid;
  const KvCacheCompanion({
    this.key = const Value.absent(),
    this.valueJson = const Value.absent(),
    this.expiresAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  KvCacheCompanion.insert({
    required String key,
    required String valueJson,
    required DateTime expiresAt,
    this.rowid = const Value.absent(),
  }) : key = Value(key),
       valueJson = Value(valueJson),
       expiresAt = Value(expiresAt);
  static Insertable<KvCacheData> custom({
    Expression<String>? key,
    Expression<String>? valueJson,
    Expression<DateTime>? expiresAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (key != null) 'key': key,
      if (valueJson != null) 'value_json': valueJson,
      if (expiresAt != null) 'expires_at': expiresAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  KvCacheCompanion copyWith({
    Value<String>? key,
    Value<String>? valueJson,
    Value<DateTime>? expiresAt,
    Value<int>? rowid,
  }) {
    return KvCacheCompanion(
      key: key ?? this.key,
      valueJson: valueJson ?? this.valueJson,
      expiresAt: expiresAt ?? this.expiresAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (key.present) {
      map['key'] = Variable<String>(key.value);
    }
    if (valueJson.present) {
      map['value_json'] = Variable<String>(valueJson.value);
    }
    if (expiresAt.present) {
      map['expires_at'] = Variable<DateTime>(expiresAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('KvCacheCompanion(')
          ..write('key: $key, ')
          ..write('valueJson: $valueJson, ')
          ..write('expiresAt: $expiresAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$AppDatabase extends GeneratedDatabase {
  _$AppDatabase(QueryExecutor e) : super(e);
  $AppDatabaseManager get managers => $AppDatabaseManager(this);
  late final $TripsTable trips = $TripsTable(this);
  late final $PlacesTable places = $PlacesTable(this);
  late final $GoogleCacheTable googleCache = $GoogleCacheTable(this);
  late final $PlaceListsTable placeLists = $PlaceListsTable(this);
  late final $PlaceListEntriesTable placeListEntries = $PlaceListEntriesTable(
    this,
  );
  late final $SuggestionsTable suggestions = $SuggestionsTable(this);
  late final $LocalDirectionsTable localDirections = $LocalDirectionsTable(
    this,
  );
  late final $TalkSessionsTable talkSessions = $TalkSessionsTable(this);
  late final $TalkBubblesTable talkBubbles = $TalkBubblesTable(this);
  late final $LensCapturesTable lensCaptures = $LensCapturesTable(this);
  late final $PhraseMarksTable phraseMarks = $PhraseMarksTable(this);
  late final $CustomPhrasesTable customPhrases = $CustomPhrasesTable(this);
  late final $ReservationsTable reservations = $ReservationsTable(this);
  late final $AttachmentsTable attachments = $AttachmentsTable(this);
  late final $ItineraryItemsTable itineraryItems = $ItineraryItemsTable(this);
  late final $ChecklistStatesTable checklistStates = $ChecklistStatesTable(
    this,
  );
  late final $ExpensesTable expenses = $ExpensesTable(this);
  late final $TaxFreeReceiptsTable taxFreeReceipts = $TaxFreeReceiptsTable(
    this,
  );
  late final $FxRatesTable fxRates = $FxRatesTable(this);
  late final $UsageLedgerTable usageLedger = $UsageLedgerTable(this);
  late final $KvCacheTable kvCache = $KvCacheTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [
    trips,
    places,
    googleCache,
    placeLists,
    placeListEntries,
    suggestions,
    localDirections,
    talkSessions,
    talkBubbles,
    lensCaptures,
    phraseMarks,
    customPhrases,
    reservations,
    attachments,
    itineraryItems,
    checklistStates,
    expenses,
    taxFreeReceipts,
    fxRates,
    usageLedger,
    kvCache,
  ];
}

typedef $$TripsTableCreateCompanionBuilder = TripsCompanion Function({
  required String id,
  required String name,
  Value<String> destinationId,
  Value<String?> startDate,
  Value<String?> endDate,
  Value<String> cities,
  Value<String> homeCurrency,
  Value<int?> dailyBudgetMinor,
  Value<int> openingCashJpy,
  required DateTime createdAt,
  Value<int> rowid,
});
typedef $$TripsTableUpdateCompanionBuilder = TripsCompanion Function({
  Value<String> id,
  Value<String> name,
  Value<String> destinationId,
  Value<String?> startDate,
  Value<String?> endDate,
  Value<String> cities,
  Value<String> homeCurrency,
  Value<int?> dailyBudgetMinor,
  Value<int> openingCashJpy,
  Value<DateTime> createdAt,
  Value<int> rowid,
});

class $$TripsTableFilterComposer extends Composer<_$AppDatabase, $TripsTable> {
  $$TripsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get destinationId => $composableBuilder(
    column: $table.destinationId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get startDate => $composableBuilder(
    column: $table.startDate,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get endDate => $composableBuilder(
    column: $table.endDate,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get cities => $composableBuilder(
    column: $table.cities,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get homeCurrency => $composableBuilder(
    column: $table.homeCurrency,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get dailyBudgetMinor => $composableBuilder(
    column: $table.dailyBudgetMinor,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get openingCashJpy => $composableBuilder(
    column: $table.openingCashJpy,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$TripsTableOrderingComposer
    extends Composer<_$AppDatabase, $TripsTable> {
  $$TripsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get destinationId => $composableBuilder(
    column: $table.destinationId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get startDate => $composableBuilder(
    column: $table.startDate,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get endDate => $composableBuilder(
    column: $table.endDate,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get cities => $composableBuilder(
    column: $table.cities,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get homeCurrency => $composableBuilder(
    column: $table.homeCurrency,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get dailyBudgetMinor => $composableBuilder(
    column: $table.dailyBudgetMinor,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get openingCashJpy => $composableBuilder(
    column: $table.openingCashJpy,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$TripsTableAnnotationComposer
    extends Composer<_$AppDatabase, $TripsTable> {
  $$TripsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get name =>
      $composableBuilder(column: $table.name, builder: (column) => column);

  GeneratedColumn<String> get destinationId => $composableBuilder(
    column: $table.destinationId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get startDate =>
      $composableBuilder(column: $table.startDate, builder: (column) => column);

  GeneratedColumn<String> get endDate =>
      $composableBuilder(column: $table.endDate, builder: (column) => column);

  GeneratedColumn<String> get cities =>
      $composableBuilder(column: $table.cities, builder: (column) => column);

  GeneratedColumn<String> get homeCurrency => $composableBuilder(
    column: $table.homeCurrency,
    builder: (column) => column,
  );

  GeneratedColumn<int> get dailyBudgetMinor => $composableBuilder(
    column: $table.dailyBudgetMinor,
    builder: (column) => column,
  );

  GeneratedColumn<int> get openingCashJpy => $composableBuilder(
    column: $table.openingCashJpy,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$TripsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $TripsTable,
          Trip,
          $$TripsTableFilterComposer,
          $$TripsTableOrderingComposer,
          $$TripsTableAnnotationComposer,
          $$TripsTableCreateCompanionBuilder,
          $$TripsTableUpdateCompanionBuilder,
          (Trip, BaseReferences<_$AppDatabase, $TripsTable, Trip>),
          Trip,
          PrefetchHooks Function()
        > {
  $$TripsTableTableManager(_$AppDatabase db, $TripsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$TripsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$TripsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$TripsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> name = const Value.absent(),
                Value<String> destinationId = const Value.absent(),
                Value<String?> startDate = const Value.absent(),
                Value<String?> endDate = const Value.absent(),
                Value<String> cities = const Value.absent(),
                Value<String> homeCurrency = const Value.absent(),
                Value<int?> dailyBudgetMinor = const Value.absent(),
                Value<int> openingCashJpy = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TripsCompanion(
                id: id,
                name: name,
                destinationId: destinationId,
                startDate: startDate,
                endDate: endDate,
                cities: cities,
                homeCurrency: homeCurrency,
                dailyBudgetMinor: dailyBudgetMinor,
                openingCashJpy: openingCashJpy,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String name,
                Value<String> destinationId = const Value.absent(),
                Value<String?> startDate = const Value.absent(),
                Value<String?> endDate = const Value.absent(),
                Value<String> cities = const Value.absent(),
                Value<String> homeCurrency = const Value.absent(),
                Value<int?> dailyBudgetMinor = const Value.absent(),
                Value<int> openingCashJpy = const Value.absent(),
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => TripsCompanion.insert(
                id: id,
                name: name,
                destinationId: destinationId,
                startDate: startDate,
                endDate: endDate,
                cities: cities,
                homeCurrency: homeCurrency,
                dailyBudgetMinor: dailyBudgetMinor,
                openingCashJpy: openingCashJpy,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$TripsTable, Trip>(table),
                  BaseReferences<_$AppDatabase, $TripsTable, Trip>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$TripsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $TripsTable,
      Trip,
      $$TripsTableFilterComposer,
      $$TripsTableOrderingComposer,
      $$TripsTableAnnotationComposer,
      $$TripsTableCreateCompanionBuilder,
      $$TripsTableUpdateCompanionBuilder,
      (Trip, BaseReferences<_$AppDatabase, $TripsTable, Trip>),
      Trip,
      PrefetchHooks Function()
    >;
typedef $$PlacesTableCreateCompanionBuilder = PlacesCompanion Function({
  required String id,
  Value<String?> googlePlaceId,
  required String userTitle,
  Value<PlaceKind> kind,
  Value<String?> userNote,
  Value<PlaceStatus> status,
  Value<PlaceSource> source,
  Value<String?> sourceQuoteJa,
  Value<String?> sourceQuoteEn,
  Value<DateTime?> sourceAt,
  Value<double?> userPinLat,
  Value<double?> userPinLng,
  Value<String?> cardNameJa,
  Value<String?> cardAddressJa,
  Value<String?> cardPostalCode,
  Value<String?> cardPhone,
  Value<bool> isLodging,
  required DateTime createdAt,
  Value<DateTime?> deletedAt,
  Value<int> rowid,
});
typedef $$PlacesTableUpdateCompanionBuilder = PlacesCompanion Function({
  Value<String> id,
  Value<String?> googlePlaceId,
  Value<String> userTitle,
  Value<PlaceKind> kind,
  Value<String?> userNote,
  Value<PlaceStatus> status,
  Value<PlaceSource> source,
  Value<String?> sourceQuoteJa,
  Value<String?> sourceQuoteEn,
  Value<DateTime?> sourceAt,
  Value<double?> userPinLat,
  Value<double?> userPinLng,
  Value<String?> cardNameJa,
  Value<String?> cardAddressJa,
  Value<String?> cardPostalCode,
  Value<String?> cardPhone,
  Value<bool> isLodging,
  Value<DateTime> createdAt,
  Value<DateTime?> deletedAt,
  Value<int> rowid,
});

final class $$PlacesTableReferences
    extends BaseReferences<_$AppDatabase, $PlacesTable, Place> {
  $$PlacesTableReferences(super.$_db, super.$_table, super.$_typedResult);

  static MultiTypedResultKey<$PlaceListEntriesTable, List<PlaceListEntry>>
  _placeListEntriesRefsTable(_$AppDatabase db) => MultiTypedResultKey.fromTable(
    db.placeListEntries,
    aliasName: 'places__id__place_list_entries__place_id',
  );

  $$PlaceListEntriesTableProcessedTableManager get placeListEntriesRefs {
    final manager = $$PlaceListEntriesTableTableManager(
      $_db,
      $_db.placeListEntries,
    ).filter((f) => f.placeId.id.sqlEquals($_itemColumn<String>('id')!));

    final cache = $_typedResult.readTableOrNull(
      _placeListEntriesRefsTable($_db),
    );
    return ProcessedTableManager(
      manager.$state.copyWith(prefetchedData: cache),
    );
  }
}

class $$PlacesTableFilterComposer
    extends Composer<_$AppDatabase, $PlacesTable> {
  $$PlacesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get googlePlaceId => $composableBuilder(
    column: $table.googlePlaceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userTitle => $composableBuilder(
    column: $table.userTitle,
    builder: (column) => ColumnFilters(column),
  );

  ColumnWithTypeConverterFilters<PlaceKind, PlaceKind, String> get kind =>
      $composableBuilder(
        column: $table.kind,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<String> get userNote => $composableBuilder(
    column: $table.userNote,
    builder: (column) => ColumnFilters(column),
  );

  ColumnWithTypeConverterFilters<PlaceStatus, PlaceStatus, String> get status =>
      $composableBuilder(
        column: $table.status,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnWithTypeConverterFilters<PlaceSource, PlaceSource, String> get source =>
      $composableBuilder(
        column: $table.source,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<String> get sourceQuoteJa => $composableBuilder(
    column: $table.sourceQuoteJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get sourceQuoteEn => $composableBuilder(
    column: $table.sourceQuoteEn,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get sourceAt => $composableBuilder(
    column: $table.sourceAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get userPinLat => $composableBuilder(
    column: $table.userPinLat,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get userPinLng => $composableBuilder(
    column: $table.userPinLng,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get cardNameJa => $composableBuilder(
    column: $table.cardNameJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get cardAddressJa => $composableBuilder(
    column: $table.cardAddressJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get cardPostalCode => $composableBuilder(
    column: $table.cardPostalCode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get cardPhone => $composableBuilder(
    column: $table.cardPhone,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get isLodging => $composableBuilder(
    column: $table.isLodging,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnFilters(column),
  );

  Expression<bool> placeListEntriesRefs(
    Expression<bool> Function($$PlaceListEntriesTableFilterComposer f) f,
  ) {
    final $$PlaceListEntriesTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.placeListEntries,
      getReferencedColumn: (t) => t.placeId,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListEntriesTableFilterComposer(
            $db: $db,
            $table: $db.placeListEntries,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$PlacesTableOrderingComposer
    extends Composer<_$AppDatabase, $PlacesTable> {
  $$PlacesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get googlePlaceId => $composableBuilder(
    column: $table.googlePlaceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userTitle => $composableBuilder(
    column: $table.userTitle,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userNote => $composableBuilder(
    column: $table.userNote,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get source => $composableBuilder(
    column: $table.source,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get sourceQuoteJa => $composableBuilder(
    column: $table.sourceQuoteJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get sourceQuoteEn => $composableBuilder(
    column: $table.sourceQuoteEn,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get sourceAt => $composableBuilder(
    column: $table.sourceAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get userPinLat => $composableBuilder(
    column: $table.userPinLat,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get userPinLng => $composableBuilder(
    column: $table.userPinLng,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get cardNameJa => $composableBuilder(
    column: $table.cardNameJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get cardAddressJa => $composableBuilder(
    column: $table.cardAddressJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get cardPostalCode => $composableBuilder(
    column: $table.cardPostalCode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get cardPhone => $composableBuilder(
    column: $table.cardPhone,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get isLodging => $composableBuilder(
    column: $table.isLodging,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$PlacesTableAnnotationComposer
    extends Composer<_$AppDatabase, $PlacesTable> {
  $$PlacesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get googlePlaceId => $composableBuilder(
    column: $table.googlePlaceId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get userTitle =>
      $composableBuilder(column: $table.userTitle, builder: (column) => column);

  GeneratedColumnWithTypeConverter<PlaceKind, String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<String> get userNote =>
      $composableBuilder(column: $table.userNote, builder: (column) => column);

  GeneratedColumnWithTypeConverter<PlaceStatus, String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumnWithTypeConverter<PlaceSource, String> get source =>
      $composableBuilder(column: $table.source, builder: (column) => column);

  GeneratedColumn<String> get sourceQuoteJa => $composableBuilder(
    column: $table.sourceQuoteJa,
    builder: (column) => column,
  );

  GeneratedColumn<String> get sourceQuoteEn => $composableBuilder(
    column: $table.sourceQuoteEn,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get sourceAt =>
      $composableBuilder(column: $table.sourceAt, builder: (column) => column);

  GeneratedColumn<double> get userPinLat => $composableBuilder(
    column: $table.userPinLat,
    builder: (column) => column,
  );

  GeneratedColumn<double> get userPinLng => $composableBuilder(
    column: $table.userPinLng,
    builder: (column) => column,
  );

  GeneratedColumn<String> get cardNameJa => $composableBuilder(
    column: $table.cardNameJa,
    builder: (column) => column,
  );

  GeneratedColumn<String> get cardAddressJa => $composableBuilder(
    column: $table.cardAddressJa,
    builder: (column) => column,
  );

  GeneratedColumn<String> get cardPostalCode => $composableBuilder(
    column: $table.cardPostalCode,
    builder: (column) => column,
  );

  GeneratedColumn<String> get cardPhone =>
      $composableBuilder(column: $table.cardPhone, builder: (column) => column);

  GeneratedColumn<bool> get isLodging =>
      $composableBuilder(column: $table.isLodging, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);

  GeneratedColumn<DateTime> get deletedAt =>
      $composableBuilder(column: $table.deletedAt, builder: (column) => column);

  Expression<T> placeListEntriesRefs<T extends Object>(
    Expression<T> Function($$PlaceListEntriesTableAnnotationComposer a) f,
  ) {
    final $$PlaceListEntriesTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.placeListEntries,
      getReferencedColumn: (t) => t.placeId,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListEntriesTableAnnotationComposer(
            $db: $db,
            $table: $db.placeListEntries,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$PlacesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $PlacesTable,
          Place,
          $$PlacesTableFilterComposer,
          $$PlacesTableOrderingComposer,
          $$PlacesTableAnnotationComposer,
          $$PlacesTableCreateCompanionBuilder,
          $$PlacesTableUpdateCompanionBuilder,
          (Place, $$PlacesTableReferences),
          Place,
          PrefetchHooks Function({bool placeListEntriesRefs})
        > {
  $$PlacesTableTableManager(_$AppDatabase db, $PlacesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PlacesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PlacesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PlacesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String?> googlePlaceId = const Value.absent(),
                Value<String> userTitle = const Value.absent(),
                Value<PlaceKind> kind = const Value.absent(),
                Value<String?> userNote = const Value.absent(),
                Value<PlaceStatus> status = const Value.absent(),
                Value<PlaceSource> source = const Value.absent(),
                Value<String?> sourceQuoteJa = const Value.absent(),
                Value<String?> sourceQuoteEn = const Value.absent(),
                Value<DateTime?> sourceAt = const Value.absent(),
                Value<double?> userPinLat = const Value.absent(),
                Value<double?> userPinLng = const Value.absent(),
                Value<String?> cardNameJa = const Value.absent(),
                Value<String?> cardAddressJa = const Value.absent(),
                Value<String?> cardPostalCode = const Value.absent(),
                Value<String?> cardPhone = const Value.absent(),
                Value<bool> isLodging = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PlacesCompanion(
                id: id,
                googlePlaceId: googlePlaceId,
                userTitle: userTitle,
                kind: kind,
                userNote: userNote,
                status: status,
                source: source,
                sourceQuoteJa: sourceQuoteJa,
                sourceQuoteEn: sourceQuoteEn,
                sourceAt: sourceAt,
                userPinLat: userPinLat,
                userPinLng: userPinLng,
                cardNameJa: cardNameJa,
                cardAddressJa: cardAddressJa,
                cardPostalCode: cardPostalCode,
                cardPhone: cardPhone,
                isLodging: isLodging,
                createdAt: createdAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                Value<String?> googlePlaceId = const Value.absent(),
                required String userTitle,
                Value<PlaceKind> kind = const Value.absent(),
                Value<String?> userNote = const Value.absent(),
                Value<PlaceStatus> status = const Value.absent(),
                Value<PlaceSource> source = const Value.absent(),
                Value<String?> sourceQuoteJa = const Value.absent(),
                Value<String?> sourceQuoteEn = const Value.absent(),
                Value<DateTime?> sourceAt = const Value.absent(),
                Value<double?> userPinLat = const Value.absent(),
                Value<double?> userPinLng = const Value.absent(),
                Value<String?> cardNameJa = const Value.absent(),
                Value<String?> cardAddressJa = const Value.absent(),
                Value<String?> cardPostalCode = const Value.absent(),
                Value<String?> cardPhone = const Value.absent(),
                Value<bool> isLodging = const Value.absent(),
                required DateTime createdAt,
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PlacesCompanion.insert(
                id: id,
                googlePlaceId: googlePlaceId,
                userTitle: userTitle,
                kind: kind,
                userNote: userNote,
                status: status,
                source: source,
                sourceQuoteJa: sourceQuoteJa,
                sourceQuoteEn: sourceQuoteEn,
                sourceAt: sourceAt,
                userPinLat: userPinLat,
                userPinLng: userPinLng,
                cardNameJa: cardNameJa,
                cardAddressJa: cardAddressJa,
                cardPostalCode: cardPostalCode,
                cardPhone: cardPhone,
                isLodging: isLodging,
                createdAt: createdAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$PlacesTable, Place>(table),
                  $$PlacesTableReferences(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: ({placeListEntriesRefs = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [
                if (placeListEntriesRefs) db.placeListEntries,
              ],
              addJoins: null,
              getPrefetchedDataCallback: (items) async {
                return [
                  if (placeListEntriesRefs)
                    await $_getPrefetchedDataByColumns<
                      Place,
                      $PlacesTable,
                      PlaceListEntry,
                      $PlaceListEntriesTable
                    >(
                      currentTable: table,
                      referencedTable: $$PlacesTableReferences
                          ._placeListEntriesRefsTable(db),
                      managerFromTypedResult: (p0) => $$PlacesTableReferences(
                        db,
                        table,
                        p0,
                      ).placeListEntriesRefs,
                      currentColumn: 'id',
                      referencedColumn: 'place_id',
                      typedResults: items,
                    ),
                ];
              },
            );
          },
        ),
      );
}

typedef $$PlacesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $PlacesTable,
      Place,
      $$PlacesTableFilterComposer,
      $$PlacesTableOrderingComposer,
      $$PlacesTableAnnotationComposer,
      $$PlacesTableCreateCompanionBuilder,
      $$PlacesTableUpdateCompanionBuilder,
      (Place, $$PlacesTableReferences),
      Place,
      PrefetchHooks Function({bool placeListEntriesRefs})
    >;
typedef $$GoogleCacheTableCreateCompanionBuilder =
    GoogleCacheCompanion Function({
      required String googlePlaceId,
      required double lat,
      required double lng,
      Value<String?> nameEn,
      Value<String?> nameJa,
      Value<String?> addressEn,
      Value<String?> addressJa,
      Value<String?> phone,
      required DateTime fetchedAt,
      Value<int> rowid,
    });
typedef $$GoogleCacheTableUpdateCompanionBuilder =
    GoogleCacheCompanion Function({
      Value<String> googlePlaceId,
      Value<double> lat,
      Value<double> lng,
      Value<String?> nameEn,
      Value<String?> nameJa,
      Value<String?> addressEn,
      Value<String?> addressJa,
      Value<String?> phone,
      Value<DateTime> fetchedAt,
      Value<int> rowid,
    });

class $$GoogleCacheTableFilterComposer
    extends Composer<_$AppDatabase, $GoogleCacheTable> {
  $$GoogleCacheTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get googlePlaceId => $composableBuilder(
    column: $table.googlePlaceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get lat => $composableBuilder(
    column: $table.lat,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get lng => $composableBuilder(
    column: $table.lng,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get nameEn => $composableBuilder(
    column: $table.nameEn,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get nameJa => $composableBuilder(
    column: $table.nameJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get addressEn => $composableBuilder(
    column: $table.addressEn,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get addressJa => $composableBuilder(
    column: $table.addressJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get phone => $composableBuilder(
    column: $table.phone,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$GoogleCacheTableOrderingComposer
    extends Composer<_$AppDatabase, $GoogleCacheTable> {
  $$GoogleCacheTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get googlePlaceId => $composableBuilder(
    column: $table.googlePlaceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get lat => $composableBuilder(
    column: $table.lat,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get lng => $composableBuilder(
    column: $table.lng,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get nameEn => $composableBuilder(
    column: $table.nameEn,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get nameJa => $composableBuilder(
    column: $table.nameJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get addressEn => $composableBuilder(
    column: $table.addressEn,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get addressJa => $composableBuilder(
    column: $table.addressJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get phone => $composableBuilder(
    column: $table.phone,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$GoogleCacheTableAnnotationComposer
    extends Composer<_$AppDatabase, $GoogleCacheTable> {
  $$GoogleCacheTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get googlePlaceId => $composableBuilder(
    column: $table.googlePlaceId,
    builder: (column) => column,
  );

  GeneratedColumn<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => column);

  GeneratedColumn<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => column);

  GeneratedColumn<String> get nameEn =>
      $composableBuilder(column: $table.nameEn, builder: (column) => column);

  GeneratedColumn<String> get nameJa =>
      $composableBuilder(column: $table.nameJa, builder: (column) => column);

  GeneratedColumn<String> get addressEn =>
      $composableBuilder(column: $table.addressEn, builder: (column) => column);

  GeneratedColumn<String> get addressJa =>
      $composableBuilder(column: $table.addressJa, builder: (column) => column);

  GeneratedColumn<String> get phone =>
      $composableBuilder(column: $table.phone, builder: (column) => column);

  GeneratedColumn<DateTime> get fetchedAt =>
      $composableBuilder(column: $table.fetchedAt, builder: (column) => column);
}

class $$GoogleCacheTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $GoogleCacheTable,
          GoogleCacheData,
          $$GoogleCacheTableFilterComposer,
          $$GoogleCacheTableOrderingComposer,
          $$GoogleCacheTableAnnotationComposer,
          $$GoogleCacheTableCreateCompanionBuilder,
          $$GoogleCacheTableUpdateCompanionBuilder,
          (
            GoogleCacheData,
            BaseReferences<_$AppDatabase, $GoogleCacheTable, GoogleCacheData>,
          ),
          GoogleCacheData,
          PrefetchHooks Function()
        > {
  $$GoogleCacheTableTableManager(_$AppDatabase db, $GoogleCacheTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$GoogleCacheTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$GoogleCacheTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$GoogleCacheTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> googlePlaceId = const Value.absent(),
                Value<double> lat = const Value.absent(),
                Value<double> lng = const Value.absent(),
                Value<String?> nameEn = const Value.absent(),
                Value<String?> nameJa = const Value.absent(),
                Value<String?> addressEn = const Value.absent(),
                Value<String?> addressJa = const Value.absent(),
                Value<String?> phone = const Value.absent(),
                Value<DateTime> fetchedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => GoogleCacheCompanion(
                googlePlaceId: googlePlaceId,
                lat: lat,
                lng: lng,
                nameEn: nameEn,
                nameJa: nameJa,
                addressEn: addressEn,
                addressJa: addressJa,
                phone: phone,
                fetchedAt: fetchedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String googlePlaceId,
                required double lat,
                required double lng,
                Value<String?> nameEn = const Value.absent(),
                Value<String?> nameJa = const Value.absent(),
                Value<String?> addressEn = const Value.absent(),
                Value<String?> addressJa = const Value.absent(),
                Value<String?> phone = const Value.absent(),
                required DateTime fetchedAt,
                Value<int> rowid = const Value.absent(),
              }) => GoogleCacheCompanion.insert(
                googlePlaceId: googlePlaceId,
                lat: lat,
                lng: lng,
                nameEn: nameEn,
                nameJa: nameJa,
                addressEn: addressEn,
                addressJa: addressJa,
                phone: phone,
                fetchedAt: fetchedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$GoogleCacheTable, GoogleCacheData>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $GoogleCacheTable,
                    GoogleCacheData
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$GoogleCacheTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $GoogleCacheTable,
      GoogleCacheData,
      $$GoogleCacheTableFilterComposer,
      $$GoogleCacheTableOrderingComposer,
      $$GoogleCacheTableAnnotationComposer,
      $$GoogleCacheTableCreateCompanionBuilder,
      $$GoogleCacheTableUpdateCompanionBuilder,
      (
        GoogleCacheData,
        BaseReferences<_$AppDatabase, $GoogleCacheTable, GoogleCacheData>,
      ),
      GoogleCacheData,
      PrefetchHooks Function()
    >;
typedef $$PlaceListsTableCreateCompanionBuilder = PlaceListsCompanion Function({
  required String id,
  required String name,
  Value<String?> systemKey,
  Value<int> sortOrder,
  Value<int> rowid,
});
typedef $$PlaceListsTableUpdateCompanionBuilder = PlaceListsCompanion Function({
  Value<String> id,
  Value<String> name,
  Value<String?> systemKey,
  Value<int> sortOrder,
  Value<int> rowid,
});

final class $$PlaceListsTableReferences
    extends BaseReferences<_$AppDatabase, $PlaceListsTable, PlaceList> {
  $$PlaceListsTableReferences(super.$_db, super.$_table, super.$_typedResult);

  static MultiTypedResultKey<$PlaceListEntriesTable, List<PlaceListEntry>>
  _placeListEntriesRefsTable(_$AppDatabase db) => MultiTypedResultKey.fromTable(
    db.placeListEntries,
    aliasName: 'place_lists__id__place_list_entries__list_id',
  );

  $$PlaceListEntriesTableProcessedTableManager get placeListEntriesRefs {
    final manager = $$PlaceListEntriesTableTableManager(
      $_db,
      $_db.placeListEntries,
    ).filter((f) => f.listId.id.sqlEquals($_itemColumn<String>('id')!));

    final cache = $_typedResult.readTableOrNull(
      _placeListEntriesRefsTable($_db),
    );
    return ProcessedTableManager(
      manager.$state.copyWith(prefetchedData: cache),
    );
  }
}

class $$PlaceListsTableFilterComposer
    extends Composer<_$AppDatabase, $PlaceListsTable> {
  $$PlaceListsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get systemKey => $composableBuilder(
    column: $table.systemKey,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get sortOrder => $composableBuilder(
    column: $table.sortOrder,
    builder: (column) => ColumnFilters(column),
  );

  Expression<bool> placeListEntriesRefs(
    Expression<bool> Function($$PlaceListEntriesTableFilterComposer f) f,
  ) {
    final $$PlaceListEntriesTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.placeListEntries,
      getReferencedColumn: (t) => t.listId,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListEntriesTableFilterComposer(
            $db: $db,
            $table: $db.placeListEntries,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$PlaceListsTableOrderingComposer
    extends Composer<_$AppDatabase, $PlaceListsTable> {
  $$PlaceListsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get systemKey => $composableBuilder(
    column: $table.systemKey,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get sortOrder => $composableBuilder(
    column: $table.sortOrder,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$PlaceListsTableAnnotationComposer
    extends Composer<_$AppDatabase, $PlaceListsTable> {
  $$PlaceListsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get name =>
      $composableBuilder(column: $table.name, builder: (column) => column);

  GeneratedColumn<String> get systemKey =>
      $composableBuilder(column: $table.systemKey, builder: (column) => column);

  GeneratedColumn<int> get sortOrder =>
      $composableBuilder(column: $table.sortOrder, builder: (column) => column);

  Expression<T> placeListEntriesRefs<T extends Object>(
    Expression<T> Function($$PlaceListEntriesTableAnnotationComposer a) f,
  ) {
    final $$PlaceListEntriesTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.placeListEntries,
      getReferencedColumn: (t) => t.listId,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListEntriesTableAnnotationComposer(
            $db: $db,
            $table: $db.placeListEntries,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$PlaceListsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $PlaceListsTable,
          PlaceList,
          $$PlaceListsTableFilterComposer,
          $$PlaceListsTableOrderingComposer,
          $$PlaceListsTableAnnotationComposer,
          $$PlaceListsTableCreateCompanionBuilder,
          $$PlaceListsTableUpdateCompanionBuilder,
          (PlaceList, $$PlaceListsTableReferences),
          PlaceList,
          PrefetchHooks Function({bool placeListEntriesRefs})
        > {
  $$PlaceListsTableTableManager(_$AppDatabase db, $PlaceListsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PlaceListsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PlaceListsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PlaceListsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> name = const Value.absent(),
                Value<String?> systemKey = const Value.absent(),
                Value<int> sortOrder = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PlaceListsCompanion(
                id: id,
                name: name,
                systemKey: systemKey,
                sortOrder: sortOrder,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String name,
                Value<String?> systemKey = const Value.absent(),
                Value<int> sortOrder = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PlaceListsCompanion.insert(
                id: id,
                name: name,
                systemKey: systemKey,
                sortOrder: sortOrder,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$PlaceListsTable, PlaceList>(table),
                  $$PlaceListsTableReferences(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: ({placeListEntriesRefs = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [
                if (placeListEntriesRefs) db.placeListEntries,
              ],
              addJoins: null,
              getPrefetchedDataCallback: (items) async {
                return [
                  if (placeListEntriesRefs)
                    await $_getPrefetchedDataByColumns<
                      PlaceList,
                      $PlaceListsTable,
                      PlaceListEntry,
                      $PlaceListEntriesTable
                    >(
                      currentTable: table,
                      referencedTable: $$PlaceListsTableReferences
                          ._placeListEntriesRefsTable(db),
                      managerFromTypedResult: (p0) =>
                          $$PlaceListsTableReferences(
                            db,
                            table,
                            p0,
                          ).placeListEntriesRefs,
                      currentColumn: 'id',
                      referencedColumn: 'list_id',
                      typedResults: items,
                    ),
                ];
              },
            );
          },
        ),
      );
}

typedef $$PlaceListsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $PlaceListsTable,
      PlaceList,
      $$PlaceListsTableFilterComposer,
      $$PlaceListsTableOrderingComposer,
      $$PlaceListsTableAnnotationComposer,
      $$PlaceListsTableCreateCompanionBuilder,
      $$PlaceListsTableUpdateCompanionBuilder,
      (PlaceList, $$PlaceListsTableReferences),
      PlaceList,
      PrefetchHooks Function({bool placeListEntriesRefs})
    >;
typedef $$PlaceListEntriesTableCreateCompanionBuilder =
    PlaceListEntriesCompanion Function({
      required String listId,
      required String placeId,
      required DateTime addedAt,
      Value<int> rowid,
    });
typedef $$PlaceListEntriesTableUpdateCompanionBuilder =
    PlaceListEntriesCompanion Function({
      Value<String> listId,
      Value<String> placeId,
      Value<DateTime> addedAt,
      Value<int> rowid,
    });

final class $$PlaceListEntriesTableReferences
    extends
        BaseReferences<_$AppDatabase, $PlaceListEntriesTable, PlaceListEntry> {
  $$PlaceListEntriesTableReferences(
    super.$_db,
    super.$_table,
    super.$_typedResult,
  );

  static $PlaceListsTable _listIdTable(_$AppDatabase db) =>
      db.placeLists.createAlias('place_list_entries__list_id__place_lists__id');

  $$PlaceListsTableProcessedTableManager get listId {
    final $_column = $_itemColumn<String>('list_id')!;

    final manager = $$PlaceListsTableTableManager(
      $_db,
      $_db.placeLists,
    ).filter((f) => f.id.sqlEquals($_column));
    final item = $_typedResult.readTableOrNull(_listIdTable($_db));
    if (item == null) return manager;
    return ProcessedTableManager(
      manager.$state.copyWith(prefetchedData: [item]),
    );
  }

  static $PlacesTable _placeIdTable(_$AppDatabase db) =>
      db.places.createAlias('place_list_entries__place_id__places__id');

  $$PlacesTableProcessedTableManager get placeId {
    final $_column = $_itemColumn<String>('place_id')!;

    final manager = $$PlacesTableTableManager(
      $_db,
      $_db.places,
    ).filter((f) => f.id.sqlEquals($_column));
    final item = $_typedResult.readTableOrNull(_placeIdTable($_db));
    if (item == null) return manager;
    return ProcessedTableManager(
      manager.$state.copyWith(prefetchedData: [item]),
    );
  }
}

class $$PlaceListEntriesTableFilterComposer
    extends Composer<_$AppDatabase, $PlaceListEntriesTable> {
  $$PlaceListEntriesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<DateTime> get addedAt => $composableBuilder(
    column: $table.addedAt,
    builder: (column) => ColumnFilters(column),
  );

  $$PlaceListsTableFilterComposer get listId {
    final $$PlaceListsTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.listId,
      referencedTable: $db.placeLists,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListsTableFilterComposer(
            $db: $db,
            $table: $db.placeLists,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }

  $$PlacesTableFilterComposer get placeId {
    final $$PlacesTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.placeId,
      referencedTable: $db.places,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlacesTableFilterComposer(
            $db: $db,
            $table: $db.places,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$PlaceListEntriesTableOrderingComposer
    extends Composer<_$AppDatabase, $PlaceListEntriesTable> {
  $$PlaceListEntriesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<DateTime> get addedAt => $composableBuilder(
    column: $table.addedAt,
    builder: (column) => ColumnOrderings(column),
  );

  $$PlaceListsTableOrderingComposer get listId {
    final $$PlaceListsTableOrderingComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.listId,
      referencedTable: $db.placeLists,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListsTableOrderingComposer(
            $db: $db,
            $table: $db.placeLists,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }

  $$PlacesTableOrderingComposer get placeId {
    final $$PlacesTableOrderingComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.placeId,
      referencedTable: $db.places,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlacesTableOrderingComposer(
            $db: $db,
            $table: $db.places,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$PlaceListEntriesTableAnnotationComposer
    extends Composer<_$AppDatabase, $PlaceListEntriesTable> {
  $$PlaceListEntriesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<DateTime> get addedAt =>
      $composableBuilder(column: $table.addedAt, builder: (column) => column);

  $$PlaceListsTableAnnotationComposer get listId {
    final $$PlaceListsTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.listId,
      referencedTable: $db.placeLists,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlaceListsTableAnnotationComposer(
            $db: $db,
            $table: $db.placeLists,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }

  $$PlacesTableAnnotationComposer get placeId {
    final $$PlacesTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.placeId,
      referencedTable: $db.places,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$PlacesTableAnnotationComposer(
            $db: $db,
            $table: $db.places,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$PlaceListEntriesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $PlaceListEntriesTable,
          PlaceListEntry,
          $$PlaceListEntriesTableFilterComposer,
          $$PlaceListEntriesTableOrderingComposer,
          $$PlaceListEntriesTableAnnotationComposer,
          $$PlaceListEntriesTableCreateCompanionBuilder,
          $$PlaceListEntriesTableUpdateCompanionBuilder,
          (PlaceListEntry, $$PlaceListEntriesTableReferences),
          PlaceListEntry,
          PrefetchHooks Function({bool listId, bool placeId})
        > {
  $$PlaceListEntriesTableTableManager(
    _$AppDatabase db,
    $PlaceListEntriesTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PlaceListEntriesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PlaceListEntriesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PlaceListEntriesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> listId = const Value.absent(),
                Value<String> placeId = const Value.absent(),
                Value<DateTime> addedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PlaceListEntriesCompanion(
                listId: listId,
                placeId: placeId,
                addedAt: addedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String listId,
                required String placeId,
                required DateTime addedAt,
                Value<int> rowid = const Value.absent(),
              }) => PlaceListEntriesCompanion.insert(
                listId: listId,
                placeId: placeId,
                addedAt: addedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$PlaceListEntriesTable, PlaceListEntry>(table),
                  $$PlaceListEntriesTableReferences(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: ({listId = false, placeId = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [],
              addJoins:
                  <
                    T extends TableManagerState<
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic
                    >
                  >(state) {
                    if (listId) {
                      state = state.withJoin(
                        currentTable: table,
                        currentColumn: table.listId,
                        referencedTable: $$PlaceListEntriesTableReferences
                            ._listIdTable(db),
                        referencedColumn: $$PlaceListEntriesTableReferences
                            ._listIdTable(db)
                            .id,
                      ) as T;
                    }
                    if (placeId) {
                      state = state.withJoin(
                        currentTable: table,
                        currentColumn: table.placeId,
                        referencedTable: $$PlaceListEntriesTableReferences
                            ._placeIdTable(db),
                        referencedColumn: $$PlaceListEntriesTableReferences
                            ._placeIdTable(db)
                            .id,
                      ) as T;
                    }

                    return state;
                  },
              getPrefetchedDataCallback: (items) async {
                return [];
              },
            );
          },
        ),
      );
}

typedef $$PlaceListEntriesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $PlaceListEntriesTable,
      PlaceListEntry,
      $$PlaceListEntriesTableFilterComposer,
      $$PlaceListEntriesTableOrderingComposer,
      $$PlaceListEntriesTableAnnotationComposer,
      $$PlaceListEntriesTableCreateCompanionBuilder,
      $$PlaceListEntriesTableUpdateCompanionBuilder,
      (PlaceListEntry, $$PlaceListEntriesTableReferences),
      PlaceListEntry,
      PrefetchHooks Function({bool listId, bool placeId})
    >;
typedef $$SuggestionsTableCreateCompanionBuilder =
    SuggestionsCompanion Function({
      required String id,
      required String payloadJson,
      required double score,
      Value<SuggestionStatus> status,
      Value<String?> bubbleId,
      Value<String?> resolvedPlaceId,
      required DateTime createdAt,
      Value<int> rowid,
    });
typedef $$SuggestionsTableUpdateCompanionBuilder =
    SuggestionsCompanion Function({
      Value<String> id,
      Value<String> payloadJson,
      Value<double> score,
      Value<SuggestionStatus> status,
      Value<String?> bubbleId,
      Value<String?> resolvedPlaceId,
      Value<DateTime> createdAt,
      Value<int> rowid,
    });

class $$SuggestionsTableFilterComposer
    extends Composer<_$AppDatabase, $SuggestionsTable> {
  $$SuggestionsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get score => $composableBuilder(
    column: $table.score,
    builder: (column) => ColumnFilters(column),
  );

  ColumnWithTypeConverterFilters<SuggestionStatus, SuggestionStatus, String>
  get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnWithTypeConverterFilters(column),
  );

  ColumnFilters<String> get bubbleId => $composableBuilder(
    column: $table.bubbleId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get resolvedPlaceId => $composableBuilder(
    column: $table.resolvedPlaceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$SuggestionsTableOrderingComposer
    extends Composer<_$AppDatabase, $SuggestionsTable> {
  $$SuggestionsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get score => $composableBuilder(
    column: $table.score,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get bubbleId => $composableBuilder(
    column: $table.bubbleId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get resolvedPlaceId => $composableBuilder(
    column: $table.resolvedPlaceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$SuggestionsTableAnnotationComposer
    extends Composer<_$AppDatabase, $SuggestionsTable> {
  $$SuggestionsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => column,
  );

  GeneratedColumn<double> get score =>
      $composableBuilder(column: $table.score, builder: (column) => column);

  GeneratedColumnWithTypeConverter<SuggestionStatus, String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<String> get bubbleId =>
      $composableBuilder(column: $table.bubbleId, builder: (column) => column);

  GeneratedColumn<String> get resolvedPlaceId => $composableBuilder(
    column: $table.resolvedPlaceId,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$SuggestionsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $SuggestionsTable,
          Suggestion,
          $$SuggestionsTableFilterComposer,
          $$SuggestionsTableOrderingComposer,
          $$SuggestionsTableAnnotationComposer,
          $$SuggestionsTableCreateCompanionBuilder,
          $$SuggestionsTableUpdateCompanionBuilder,
          (
            Suggestion,
            BaseReferences<_$AppDatabase, $SuggestionsTable, Suggestion>,
          ),
          Suggestion,
          PrefetchHooks Function()
        > {
  $$SuggestionsTableTableManager(_$AppDatabase db, $SuggestionsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SuggestionsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SuggestionsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SuggestionsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> payloadJson = const Value.absent(),
                Value<double> score = const Value.absent(),
                Value<SuggestionStatus> status = const Value.absent(),
                Value<String?> bubbleId = const Value.absent(),
                Value<String?> resolvedPlaceId = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SuggestionsCompanion(
                id: id,
                payloadJson: payloadJson,
                score: score,
                status: status,
                bubbleId: bubbleId,
                resolvedPlaceId: resolvedPlaceId,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String payloadJson,
                required double score,
                Value<SuggestionStatus> status = const Value.absent(),
                Value<String?> bubbleId = const Value.absent(),
                Value<String?> resolvedPlaceId = const Value.absent(),
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => SuggestionsCompanion.insert(
                id: id,
                payloadJson: payloadJson,
                score: score,
                status: status,
                bubbleId: bubbleId,
                resolvedPlaceId: resolvedPlaceId,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$SuggestionsTable, Suggestion>(table),
                  BaseReferences<_$AppDatabase, $SuggestionsTable, Suggestion>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$SuggestionsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $SuggestionsTable,
      Suggestion,
      $$SuggestionsTableFilterComposer,
      $$SuggestionsTableOrderingComposer,
      $$SuggestionsTableAnnotationComposer,
      $$SuggestionsTableCreateCompanionBuilder,
      $$SuggestionsTableUpdateCompanionBuilder,
      (
        Suggestion,
        BaseReferences<_$AppDatabase, $SuggestionsTable, Suggestion>,
      ),
      Suggestion,
      PrefetchHooks Function()
    >;
typedef $$LocalDirectionsTableCreateCompanionBuilder =
    LocalDirectionsCompanion Function({
      required String id,
      Value<String?> destPlaceId,
      Value<String?> destNameJa,
      Value<String?> destNameEn,
      Value<String?> quoteJa,
      required String stepsJson,
      Value<int> followIndex,
      Value<bool> done,
      required DateTime createdAt,
      Value<int> rowid,
    });
typedef $$LocalDirectionsTableUpdateCompanionBuilder =
    LocalDirectionsCompanion Function({
      Value<String> id,
      Value<String?> destPlaceId,
      Value<String?> destNameJa,
      Value<String?> destNameEn,
      Value<String?> quoteJa,
      Value<String> stepsJson,
      Value<int> followIndex,
      Value<bool> done,
      Value<DateTime> createdAt,
      Value<int> rowid,
    });

class $$LocalDirectionsTableFilterComposer
    extends Composer<_$AppDatabase, $LocalDirectionsTable> {
  $$LocalDirectionsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get destPlaceId => $composableBuilder(
    column: $table.destPlaceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get destNameJa => $composableBuilder(
    column: $table.destNameJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get destNameEn => $composableBuilder(
    column: $table.destNameEn,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get quoteJa => $composableBuilder(
    column: $table.quoteJa,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get stepsJson => $composableBuilder(
    column: $table.stepsJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get followIndex => $composableBuilder(
    column: $table.followIndex,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get done => $composableBuilder(
    column: $table.done,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$LocalDirectionsTableOrderingComposer
    extends Composer<_$AppDatabase, $LocalDirectionsTable> {
  $$LocalDirectionsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get destPlaceId => $composableBuilder(
    column: $table.destPlaceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get destNameJa => $composableBuilder(
    column: $table.destNameJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get destNameEn => $composableBuilder(
    column: $table.destNameEn,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get quoteJa => $composableBuilder(
    column: $table.quoteJa,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get stepsJson => $composableBuilder(
    column: $table.stepsJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get followIndex => $composableBuilder(
    column: $table.followIndex,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get done => $composableBuilder(
    column: $table.done,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$LocalDirectionsTableAnnotationComposer
    extends Composer<_$AppDatabase, $LocalDirectionsTable> {
  $$LocalDirectionsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get destPlaceId => $composableBuilder(
    column: $table.destPlaceId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get destNameJa => $composableBuilder(
    column: $table.destNameJa,
    builder: (column) => column,
  );

  GeneratedColumn<String> get destNameEn => $composableBuilder(
    column: $table.destNameEn,
    builder: (column) => column,
  );

  GeneratedColumn<String> get quoteJa =>
      $composableBuilder(column: $table.quoteJa, builder: (column) => column);

  GeneratedColumn<String> get stepsJson =>
      $composableBuilder(column: $table.stepsJson, builder: (column) => column);

  GeneratedColumn<int> get followIndex => $composableBuilder(
    column: $table.followIndex,
    builder: (column) => column,
  );

  GeneratedColumn<bool> get done =>
      $composableBuilder(column: $table.done, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$LocalDirectionsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $LocalDirectionsTable,
          LocalDirection,
          $$LocalDirectionsTableFilterComposer,
          $$LocalDirectionsTableOrderingComposer,
          $$LocalDirectionsTableAnnotationComposer,
          $$LocalDirectionsTableCreateCompanionBuilder,
          $$LocalDirectionsTableUpdateCompanionBuilder,
          (
            LocalDirection,
            BaseReferences<
              _$AppDatabase,
              $LocalDirectionsTable,
              LocalDirection
            >,
          ),
          LocalDirection,
          PrefetchHooks Function()
        > {
  $$LocalDirectionsTableTableManager(
    _$AppDatabase db,
    $LocalDirectionsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$LocalDirectionsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$LocalDirectionsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$LocalDirectionsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String?> destPlaceId = const Value.absent(),
                Value<String?> destNameJa = const Value.absent(),
                Value<String?> destNameEn = const Value.absent(),
                Value<String?> quoteJa = const Value.absent(),
                Value<String> stepsJson = const Value.absent(),
                Value<int> followIndex = const Value.absent(),
                Value<bool> done = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => LocalDirectionsCompanion(
                id: id,
                destPlaceId: destPlaceId,
                destNameJa: destNameJa,
                destNameEn: destNameEn,
                quoteJa: quoteJa,
                stepsJson: stepsJson,
                followIndex: followIndex,
                done: done,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                Value<String?> destPlaceId = const Value.absent(),
                Value<String?> destNameJa = const Value.absent(),
                Value<String?> destNameEn = const Value.absent(),
                Value<String?> quoteJa = const Value.absent(),
                required String stepsJson,
                Value<int> followIndex = const Value.absent(),
                Value<bool> done = const Value.absent(),
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => LocalDirectionsCompanion.insert(
                id: id,
                destPlaceId: destPlaceId,
                destNameJa: destNameJa,
                destNameEn: destNameEn,
                quoteJa: quoteJa,
                stepsJson: stepsJson,
                followIndex: followIndex,
                done: done,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$LocalDirectionsTable, LocalDirection>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $LocalDirectionsTable,
                    LocalDirection
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$LocalDirectionsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $LocalDirectionsTable,
      LocalDirection,
      $$LocalDirectionsTableFilterComposer,
      $$LocalDirectionsTableOrderingComposer,
      $$LocalDirectionsTableAnnotationComposer,
      $$LocalDirectionsTableCreateCompanionBuilder,
      $$LocalDirectionsTableUpdateCompanionBuilder,
      (
        LocalDirection,
        BaseReferences<_$AppDatabase, $LocalDirectionsTable, LocalDirection>,
      ),
      LocalDirection,
      PrefetchHooks Function()
    >;
typedef $$TalkSessionsTableCreateCompanionBuilder =
    TalkSessionsCompanion Function({
      required String id,
      required DateTime startedAt,
      Value<DateTime?> endedAt,
      Value<String> context,
      Value<String> mode,
      Value<int> streamSeconds,
      Value<int> rowid,
    });
typedef $$TalkSessionsTableUpdateCompanionBuilder =
    TalkSessionsCompanion Function({
      Value<String> id,
      Value<DateTime> startedAt,
      Value<DateTime?> endedAt,
      Value<String> context,
      Value<String> mode,
      Value<int> streamSeconds,
      Value<int> rowid,
    });

final class $$TalkSessionsTableReferences
    extends BaseReferences<_$AppDatabase, $TalkSessionsTable, TalkSession> {
  $$TalkSessionsTableReferences(super.$_db, super.$_table, super.$_typedResult);

  static MultiTypedResultKey<$TalkBubblesTable, List<TalkBubble>>
  _talkBubblesRefsTable(_$AppDatabase db) => MultiTypedResultKey.fromTable(
    db.talkBubbles,
    aliasName: 'talk_sessions__id__talk_bubbles__session_id',
  );

  $$TalkBubblesTableProcessedTableManager get talkBubblesRefs {
    final manager = $$TalkBubblesTableTableManager(
      $_db,
      $_db.talkBubbles,
    ).filter((f) => f.sessionId.id.sqlEquals($_itemColumn<String>('id')!));

    final cache = $_typedResult.readTableOrNull(_talkBubblesRefsTable($_db));
    return ProcessedTableManager(
      manager.$state.copyWith(prefetchedData: cache),
    );
  }
}

class $$TalkSessionsTableFilterComposer
    extends Composer<_$AppDatabase, $TalkSessionsTable> {
  $$TalkSessionsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get startedAt => $composableBuilder(
    column: $table.startedAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get endedAt => $composableBuilder(
    column: $table.endedAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get context => $composableBuilder(
    column: $table.context,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get mode => $composableBuilder(
    column: $table.mode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get streamSeconds => $composableBuilder(
    column: $table.streamSeconds,
    builder: (column) => ColumnFilters(column),
  );

  Expression<bool> talkBubblesRefs(
    Expression<bool> Function($$TalkBubblesTableFilterComposer f) f,
  ) {
    final $$TalkBubblesTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.talkBubbles,
      getReferencedColumn: (t) => t.sessionId,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$TalkBubblesTableFilterComposer(
            $db: $db,
            $table: $db.talkBubbles,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$TalkSessionsTableOrderingComposer
    extends Composer<_$AppDatabase, $TalkSessionsTable> {
  $$TalkSessionsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get startedAt => $composableBuilder(
    column: $table.startedAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get endedAt => $composableBuilder(
    column: $table.endedAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get context => $composableBuilder(
    column: $table.context,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get mode => $composableBuilder(
    column: $table.mode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get streamSeconds => $composableBuilder(
    column: $table.streamSeconds,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$TalkSessionsTableAnnotationComposer
    extends Composer<_$AppDatabase, $TalkSessionsTable> {
  $$TalkSessionsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<DateTime> get startedAt =>
      $composableBuilder(column: $table.startedAt, builder: (column) => column);

  GeneratedColumn<DateTime> get endedAt =>
      $composableBuilder(column: $table.endedAt, builder: (column) => column);

  GeneratedColumn<String> get context =>
      $composableBuilder(column: $table.context, builder: (column) => column);

  GeneratedColumn<String> get mode =>
      $composableBuilder(column: $table.mode, builder: (column) => column);

  GeneratedColumn<int> get streamSeconds => $composableBuilder(
    column: $table.streamSeconds,
    builder: (column) => column,
  );

  Expression<T> talkBubblesRefs<T extends Object>(
    Expression<T> Function($$TalkBubblesTableAnnotationComposer a) f,
  ) {
    final $$TalkBubblesTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.talkBubbles,
      getReferencedColumn: (t) => t.sessionId,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$TalkBubblesTableAnnotationComposer(
            $db: $db,
            $table: $db.talkBubbles,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$TalkSessionsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $TalkSessionsTable,
          TalkSession,
          $$TalkSessionsTableFilterComposer,
          $$TalkSessionsTableOrderingComposer,
          $$TalkSessionsTableAnnotationComposer,
          $$TalkSessionsTableCreateCompanionBuilder,
          $$TalkSessionsTableUpdateCompanionBuilder,
          (TalkSession, $$TalkSessionsTableReferences),
          TalkSession,
          PrefetchHooks Function({bool talkBubblesRefs})
        > {
  $$TalkSessionsTableTableManager(_$AppDatabase db, $TalkSessionsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$TalkSessionsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$TalkSessionsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$TalkSessionsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<DateTime> startedAt = const Value.absent(),
                Value<DateTime?> endedAt = const Value.absent(),
                Value<String> context = const Value.absent(),
                Value<String> mode = const Value.absent(),
                Value<int> streamSeconds = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TalkSessionsCompanion(
                id: id,
                startedAt: startedAt,
                endedAt: endedAt,
                context: context,
                mode: mode,
                streamSeconds: streamSeconds,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required DateTime startedAt,
                Value<DateTime?> endedAt = const Value.absent(),
                Value<String> context = const Value.absent(),
                Value<String> mode = const Value.absent(),
                Value<int> streamSeconds = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TalkSessionsCompanion.insert(
                id: id,
                startedAt: startedAt,
                endedAt: endedAt,
                context: context,
                mode: mode,
                streamSeconds: streamSeconds,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$TalkSessionsTable, TalkSession>(table),
                  $$TalkSessionsTableReferences(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: ({talkBubblesRefs = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [if (talkBubblesRefs) db.talkBubbles],
              addJoins: null,
              getPrefetchedDataCallback: (items) async {
                return [
                  if (talkBubblesRefs)
                    await $_getPrefetchedDataByColumns<
                      TalkSession,
                      $TalkSessionsTable,
                      TalkBubble,
                      $TalkBubblesTable
                    >(
                      currentTable: table,
                      referencedTable: $$TalkSessionsTableReferences
                          ._talkBubblesRefsTable(db),
                      managerFromTypedResult: (p0) =>
                          $$TalkSessionsTableReferences(
                            db,
                            table,
                            p0,
                          ).talkBubblesRefs,
                      currentColumn: 'id',
                      referencedColumn: 'session_id',
                      typedResults: items,
                    ),
                ];
              },
            );
          },
        ),
      );
}

typedef $$TalkSessionsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $TalkSessionsTable,
      TalkSession,
      $$TalkSessionsTableFilterComposer,
      $$TalkSessionsTableOrderingComposer,
      $$TalkSessionsTableAnnotationComposer,
      $$TalkSessionsTableCreateCompanionBuilder,
      $$TalkSessionsTableUpdateCompanionBuilder,
      (TalkSession, $$TalkSessionsTableReferences),
      TalkSession,
      PrefetchHooks Function({bool talkBubblesRefs})
    >;
typedef $$TalkBubblesTableCreateCompanionBuilder =
    TalkBubblesCompanion Function({
      required String id,
      required String sessionId,
      required String speaker,
      required String srcText,
      required String dstText,
      Value<String?> romaji,
      required DateTime startedAt,
      Value<bool> favorited,
      Value<bool> reported,
      Value<int> rowid,
    });
typedef $$TalkBubblesTableUpdateCompanionBuilder =
    TalkBubblesCompanion Function({
      Value<String> id,
      Value<String> sessionId,
      Value<String> speaker,
      Value<String> srcText,
      Value<String> dstText,
      Value<String?> romaji,
      Value<DateTime> startedAt,
      Value<bool> favorited,
      Value<bool> reported,
      Value<int> rowid,
    });

final class $$TalkBubblesTableReferences
    extends BaseReferences<_$AppDatabase, $TalkBubblesTable, TalkBubble> {
  $$TalkBubblesTableReferences(super.$_db, super.$_table, super.$_typedResult);

  static $TalkSessionsTable _sessionIdTable(_$AppDatabase db) => db.talkSessions
      .createAlias('talk_bubbles__session_id__talk_sessions__id');

  $$TalkSessionsTableProcessedTableManager get sessionId {
    final $_column = $_itemColumn<String>('session_id')!;

    final manager = $$TalkSessionsTableTableManager(
      $_db,
      $_db.talkSessions,
    ).filter((f) => f.id.sqlEquals($_column));
    final item = $_typedResult.readTableOrNull(_sessionIdTable($_db));
    if (item == null) return manager;
    return ProcessedTableManager(
      manager.$state.copyWith(prefetchedData: [item]),
    );
  }
}

class $$TalkBubblesTableFilterComposer
    extends Composer<_$AppDatabase, $TalkBubblesTable> {
  $$TalkBubblesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get speaker => $composableBuilder(
    column: $table.speaker,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get srcText => $composableBuilder(
    column: $table.srcText,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get dstText => $composableBuilder(
    column: $table.dstText,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get romaji => $composableBuilder(
    column: $table.romaji,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get startedAt => $composableBuilder(
    column: $table.startedAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get favorited => $composableBuilder(
    column: $table.favorited,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get reported => $composableBuilder(
    column: $table.reported,
    builder: (column) => ColumnFilters(column),
  );

  $$TalkSessionsTableFilterComposer get sessionId {
    final $$TalkSessionsTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.sessionId,
      referencedTable: $db.talkSessions,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$TalkSessionsTableFilterComposer(
            $db: $db,
            $table: $db.talkSessions,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$TalkBubblesTableOrderingComposer
    extends Composer<_$AppDatabase, $TalkBubblesTable> {
  $$TalkBubblesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get speaker => $composableBuilder(
    column: $table.speaker,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get srcText => $composableBuilder(
    column: $table.srcText,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get dstText => $composableBuilder(
    column: $table.dstText,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get romaji => $composableBuilder(
    column: $table.romaji,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get startedAt => $composableBuilder(
    column: $table.startedAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get favorited => $composableBuilder(
    column: $table.favorited,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get reported => $composableBuilder(
    column: $table.reported,
    builder: (column) => ColumnOrderings(column),
  );

  $$TalkSessionsTableOrderingComposer get sessionId {
    final $$TalkSessionsTableOrderingComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.sessionId,
      referencedTable: $db.talkSessions,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$TalkSessionsTableOrderingComposer(
            $db: $db,
            $table: $db.talkSessions,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$TalkBubblesTableAnnotationComposer
    extends Composer<_$AppDatabase, $TalkBubblesTable> {
  $$TalkBubblesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get speaker =>
      $composableBuilder(column: $table.speaker, builder: (column) => column);

  GeneratedColumn<String> get srcText =>
      $composableBuilder(column: $table.srcText, builder: (column) => column);

  GeneratedColumn<String> get dstText =>
      $composableBuilder(column: $table.dstText, builder: (column) => column);

  GeneratedColumn<String> get romaji =>
      $composableBuilder(column: $table.romaji, builder: (column) => column);

  GeneratedColumn<DateTime> get startedAt =>
      $composableBuilder(column: $table.startedAt, builder: (column) => column);

  GeneratedColumn<bool> get favorited =>
      $composableBuilder(column: $table.favorited, builder: (column) => column);

  GeneratedColumn<bool> get reported =>
      $composableBuilder(column: $table.reported, builder: (column) => column);

  $$TalkSessionsTableAnnotationComposer get sessionId {
    final $$TalkSessionsTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.sessionId,
      referencedTable: $db.talkSessions,
      getReferencedColumn: (t) => t.id,
      builder:
          (
            joinBuilder, {
            $addJoinBuilderToRootComposer,
            $removeJoinBuilderFromRootComposer,
          }) => $$TalkSessionsTableAnnotationComposer(
            $db: $db,
            $table: $db.talkSessions,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer:
                $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$TalkBubblesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $TalkBubblesTable,
          TalkBubble,
          $$TalkBubblesTableFilterComposer,
          $$TalkBubblesTableOrderingComposer,
          $$TalkBubblesTableAnnotationComposer,
          $$TalkBubblesTableCreateCompanionBuilder,
          $$TalkBubblesTableUpdateCompanionBuilder,
          (TalkBubble, $$TalkBubblesTableReferences),
          TalkBubble,
          PrefetchHooks Function({bool sessionId})
        > {
  $$TalkBubblesTableTableManager(_$AppDatabase db, $TalkBubblesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$TalkBubblesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$TalkBubblesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$TalkBubblesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> sessionId = const Value.absent(),
                Value<String> speaker = const Value.absent(),
                Value<String> srcText = const Value.absent(),
                Value<String> dstText = const Value.absent(),
                Value<String?> romaji = const Value.absent(),
                Value<DateTime> startedAt = const Value.absent(),
                Value<bool> favorited = const Value.absent(),
                Value<bool> reported = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TalkBubblesCompanion(
                id: id,
                sessionId: sessionId,
                speaker: speaker,
                srcText: srcText,
                dstText: dstText,
                romaji: romaji,
                startedAt: startedAt,
                favorited: favorited,
                reported: reported,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String sessionId,
                required String speaker,
                required String srcText,
                required String dstText,
                Value<String?> romaji = const Value.absent(),
                required DateTime startedAt,
                Value<bool> favorited = const Value.absent(),
                Value<bool> reported = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TalkBubblesCompanion.insert(
                id: id,
                sessionId: sessionId,
                speaker: speaker,
                srcText: srcText,
                dstText: dstText,
                romaji: romaji,
                startedAt: startedAt,
                favorited: favorited,
                reported: reported,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$TalkBubblesTable, TalkBubble>(table),
                  $$TalkBubblesTableReferences(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: ({sessionId = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [],
              addJoins:
                  <
                    T extends TableManagerState<
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic
                    >
                  >(state) {
                    if (sessionId) {
                      state = state.withJoin(
                        currentTable: table,
                        currentColumn: table.sessionId,
                        referencedTable: $$TalkBubblesTableReferences
                            ._sessionIdTable(db),
                        referencedColumn: $$TalkBubblesTableReferences
                            ._sessionIdTable(db)
                            .id,
                      ) as T;
                    }

                    return state;
                  },
              getPrefetchedDataCallback: (items) async {
                return [];
              },
            );
          },
        ),
      );
}

typedef $$TalkBubblesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $TalkBubblesTable,
      TalkBubble,
      $$TalkBubblesTableFilterComposer,
      $$TalkBubblesTableOrderingComposer,
      $$TalkBubblesTableAnnotationComposer,
      $$TalkBubblesTableCreateCompanionBuilder,
      $$TalkBubblesTableUpdateCompanionBuilder,
      (TalkBubble, $$TalkBubblesTableReferences),
      TalkBubble,
      PrefetchHooks Function({bool sessionId})
    >;
typedef $$LensCapturesTableCreateCompanionBuilder =
    LensCapturesCompanion Function({
      required String id,
      required String mode,
      Value<String?> sceneType,
      Value<String?> summary,
      required String resultJson,
      Value<bool> enhanced,
      required DateTime createdAt,
      Value<int> rowid,
    });
typedef $$LensCapturesTableUpdateCompanionBuilder =
    LensCapturesCompanion Function({
      Value<String> id,
      Value<String> mode,
      Value<String?> sceneType,
      Value<String?> summary,
      Value<String> resultJson,
      Value<bool> enhanced,
      Value<DateTime> createdAt,
      Value<int> rowid,
    });

class $$LensCapturesTableFilterComposer
    extends Composer<_$AppDatabase, $LensCapturesTable> {
  $$LensCapturesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get mode => $composableBuilder(
    column: $table.mode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get sceneType => $composableBuilder(
    column: $table.sceneType,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get summary => $composableBuilder(
    column: $table.summary,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get resultJson => $composableBuilder(
    column: $table.resultJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get enhanced => $composableBuilder(
    column: $table.enhanced,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$LensCapturesTableOrderingComposer
    extends Composer<_$AppDatabase, $LensCapturesTable> {
  $$LensCapturesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get mode => $composableBuilder(
    column: $table.mode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get sceneType => $composableBuilder(
    column: $table.sceneType,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get summary => $composableBuilder(
    column: $table.summary,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get resultJson => $composableBuilder(
    column: $table.resultJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get enhanced => $composableBuilder(
    column: $table.enhanced,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$LensCapturesTableAnnotationComposer
    extends Composer<_$AppDatabase, $LensCapturesTable> {
  $$LensCapturesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get mode =>
      $composableBuilder(column: $table.mode, builder: (column) => column);

  GeneratedColumn<String> get sceneType =>
      $composableBuilder(column: $table.sceneType, builder: (column) => column);

  GeneratedColumn<String> get summary =>
      $composableBuilder(column: $table.summary, builder: (column) => column);

  GeneratedColumn<String> get resultJson => $composableBuilder(
    column: $table.resultJson,
    builder: (column) => column,
  );

  GeneratedColumn<bool> get enhanced =>
      $composableBuilder(column: $table.enhanced, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$LensCapturesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $LensCapturesTable,
          LensCapture,
          $$LensCapturesTableFilterComposer,
          $$LensCapturesTableOrderingComposer,
          $$LensCapturesTableAnnotationComposer,
          $$LensCapturesTableCreateCompanionBuilder,
          $$LensCapturesTableUpdateCompanionBuilder,
          (
            LensCapture,
            BaseReferences<_$AppDatabase, $LensCapturesTable, LensCapture>,
          ),
          LensCapture,
          PrefetchHooks Function()
        > {
  $$LensCapturesTableTableManager(_$AppDatabase db, $LensCapturesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$LensCapturesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$LensCapturesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$LensCapturesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> mode = const Value.absent(),
                Value<String?> sceneType = const Value.absent(),
                Value<String?> summary = const Value.absent(),
                Value<String> resultJson = const Value.absent(),
                Value<bool> enhanced = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => LensCapturesCompanion(
                id: id,
                mode: mode,
                sceneType: sceneType,
                summary: summary,
                resultJson: resultJson,
                enhanced: enhanced,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String mode,
                Value<String?> sceneType = const Value.absent(),
                Value<String?> summary = const Value.absent(),
                required String resultJson,
                Value<bool> enhanced = const Value.absent(),
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => LensCapturesCompanion.insert(
                id: id,
                mode: mode,
                sceneType: sceneType,
                summary: summary,
                resultJson: resultJson,
                enhanced: enhanced,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$LensCapturesTable, LensCapture>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $LensCapturesTable,
                    LensCapture
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$LensCapturesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $LensCapturesTable,
      LensCapture,
      $$LensCapturesTableFilterComposer,
      $$LensCapturesTableOrderingComposer,
      $$LensCapturesTableAnnotationComposer,
      $$LensCapturesTableCreateCompanionBuilder,
      $$LensCapturesTableUpdateCompanionBuilder,
      (
        LensCapture,
        BaseReferences<_$AppDatabase, $LensCapturesTable, LensCapture>,
      ),
      LensCapture,
      PrefetchHooks Function()
    >;
typedef $$PhraseMarksTableCreateCompanionBuilder =
    PhraseMarksCompanion Function({
      required String phraseId,
      Value<bool> favorite,
      Value<int> usedCount,
      Value<DateTime?> lastUsedAt,
      Value<int> rowid,
    });
typedef $$PhraseMarksTableUpdateCompanionBuilder =
    PhraseMarksCompanion Function({
      Value<String> phraseId,
      Value<bool> favorite,
      Value<int> usedCount,
      Value<DateTime?> lastUsedAt,
      Value<int> rowid,
    });

class $$PhraseMarksTableFilterComposer
    extends Composer<_$AppDatabase, $PhraseMarksTable> {
  $$PhraseMarksTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get phraseId => $composableBuilder(
    column: $table.phraseId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get favorite => $composableBuilder(
    column: $table.favorite,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get usedCount => $composableBuilder(
    column: $table.usedCount,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get lastUsedAt => $composableBuilder(
    column: $table.lastUsedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$PhraseMarksTableOrderingComposer
    extends Composer<_$AppDatabase, $PhraseMarksTable> {
  $$PhraseMarksTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get phraseId => $composableBuilder(
    column: $table.phraseId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get favorite => $composableBuilder(
    column: $table.favorite,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get usedCount => $composableBuilder(
    column: $table.usedCount,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get lastUsedAt => $composableBuilder(
    column: $table.lastUsedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$PhraseMarksTableAnnotationComposer
    extends Composer<_$AppDatabase, $PhraseMarksTable> {
  $$PhraseMarksTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get phraseId =>
      $composableBuilder(column: $table.phraseId, builder: (column) => column);

  GeneratedColumn<bool> get favorite =>
      $composableBuilder(column: $table.favorite, builder: (column) => column);

  GeneratedColumn<int> get usedCount =>
      $composableBuilder(column: $table.usedCount, builder: (column) => column);

  GeneratedColumn<DateTime> get lastUsedAt => $composableBuilder(
    column: $table.lastUsedAt,
    builder: (column) => column,
  );
}

class $$PhraseMarksTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $PhraseMarksTable,
          PhraseMark,
          $$PhraseMarksTableFilterComposer,
          $$PhraseMarksTableOrderingComposer,
          $$PhraseMarksTableAnnotationComposer,
          $$PhraseMarksTableCreateCompanionBuilder,
          $$PhraseMarksTableUpdateCompanionBuilder,
          (
            PhraseMark,
            BaseReferences<_$AppDatabase, $PhraseMarksTable, PhraseMark>,
          ),
          PhraseMark,
          PrefetchHooks Function()
        > {
  $$PhraseMarksTableTableManager(_$AppDatabase db, $PhraseMarksTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PhraseMarksTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PhraseMarksTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PhraseMarksTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> phraseId = const Value.absent(),
                Value<bool> favorite = const Value.absent(),
                Value<int> usedCount = const Value.absent(),
                Value<DateTime?> lastUsedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PhraseMarksCompanion(
                phraseId: phraseId,
                favorite: favorite,
                usedCount: usedCount,
                lastUsedAt: lastUsedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String phraseId,
                Value<bool> favorite = const Value.absent(),
                Value<int> usedCount = const Value.absent(),
                Value<DateTime?> lastUsedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PhraseMarksCompanion.insert(
                phraseId: phraseId,
                favorite: favorite,
                usedCount: usedCount,
                lastUsedAt: lastUsedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$PhraseMarksTable, PhraseMark>(table),
                  BaseReferences<_$AppDatabase, $PhraseMarksTable, PhraseMark>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$PhraseMarksTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $PhraseMarksTable,
      PhraseMark,
      $$PhraseMarksTableFilterComposer,
      $$PhraseMarksTableOrderingComposer,
      $$PhraseMarksTableAnnotationComposer,
      $$PhraseMarksTableCreateCompanionBuilder,
      $$PhraseMarksTableUpdateCompanionBuilder,
      (
        PhraseMark,
        BaseReferences<_$AppDatabase, $PhraseMarksTable, PhraseMark>,
      ),
      PhraseMark,
      PrefetchHooks Function()
    >;
typedef $$CustomPhrasesTableCreateCompanionBuilder =
    CustomPhrasesCompanion Function({
      required String id,
      required String ja,
      Value<String?> romaji,
      required String en,
      required DateTime createdAt,
      Value<int> rowid,
    });
typedef $$CustomPhrasesTableUpdateCompanionBuilder =
    CustomPhrasesCompanion Function({
      Value<String> id,
      Value<String> ja,
      Value<String?> romaji,
      Value<String> en,
      Value<DateTime> createdAt,
      Value<int> rowid,
    });

class $$CustomPhrasesTableFilterComposer
    extends Composer<_$AppDatabase, $CustomPhrasesTable> {
  $$CustomPhrasesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get ja => $composableBuilder(
    column: $table.ja,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get romaji => $composableBuilder(
    column: $table.romaji,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get en => $composableBuilder(
    column: $table.en,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$CustomPhrasesTableOrderingComposer
    extends Composer<_$AppDatabase, $CustomPhrasesTable> {
  $$CustomPhrasesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get ja => $composableBuilder(
    column: $table.ja,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get romaji => $composableBuilder(
    column: $table.romaji,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get en => $composableBuilder(
    column: $table.en,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$CustomPhrasesTableAnnotationComposer
    extends Composer<_$AppDatabase, $CustomPhrasesTable> {
  $$CustomPhrasesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get ja =>
      $composableBuilder(column: $table.ja, builder: (column) => column);

  GeneratedColumn<String> get romaji =>
      $composableBuilder(column: $table.romaji, builder: (column) => column);

  GeneratedColumn<String> get en =>
      $composableBuilder(column: $table.en, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$CustomPhrasesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $CustomPhrasesTable,
          CustomPhrase,
          $$CustomPhrasesTableFilterComposer,
          $$CustomPhrasesTableOrderingComposer,
          $$CustomPhrasesTableAnnotationComposer,
          $$CustomPhrasesTableCreateCompanionBuilder,
          $$CustomPhrasesTableUpdateCompanionBuilder,
          (
            CustomPhrase,
            BaseReferences<_$AppDatabase, $CustomPhrasesTable, CustomPhrase>,
          ),
          CustomPhrase,
          PrefetchHooks Function()
        > {
  $$CustomPhrasesTableTableManager(_$AppDatabase db, $CustomPhrasesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$CustomPhrasesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$CustomPhrasesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$CustomPhrasesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> ja = const Value.absent(),
                Value<String?> romaji = const Value.absent(),
                Value<String> en = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => CustomPhrasesCompanion(
                id: id,
                ja: ja,
                romaji: romaji,
                en: en,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String ja,
                Value<String?> romaji = const Value.absent(),
                required String en,
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => CustomPhrasesCompanion.insert(
                id: id,
                ja: ja,
                romaji: romaji,
                en: en,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$CustomPhrasesTable, CustomPhrase>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $CustomPhrasesTable,
                    CustomPhrase
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$CustomPhrasesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $CustomPhrasesTable,
      CustomPhrase,
      $$CustomPhrasesTableFilterComposer,
      $$CustomPhrasesTableOrderingComposer,
      $$CustomPhrasesTableAnnotationComposer,
      $$CustomPhrasesTableCreateCompanionBuilder,
      $$CustomPhrasesTableUpdateCompanionBuilder,
      (
        CustomPhrase,
        BaseReferences<_$AppDatabase, $CustomPhrasesTable, CustomPhrase>,
      ),
      CustomPhrase,
      PrefetchHooks Function()
    >;
typedef $$ReservationsTableCreateCompanionBuilder =
    ReservationsCompanion Function({
      required String id,
      required ReservationKind kind,
      required String title,
      Value<String?> confirmation,
      Value<DateTime?> startAt,
      Value<DateTime?> endAt,
      Value<String?> placeId,
      Value<String?> address,
      Value<String?> notes,
      required DateTime createdAt,
      Value<DateTime?> deletedAt,
      Value<int> rowid,
    });
typedef $$ReservationsTableUpdateCompanionBuilder =
    ReservationsCompanion Function({
      Value<String> id,
      Value<ReservationKind> kind,
      Value<String> title,
      Value<String?> confirmation,
      Value<DateTime?> startAt,
      Value<DateTime?> endAt,
      Value<String?> placeId,
      Value<String?> address,
      Value<String?> notes,
      Value<DateTime> createdAt,
      Value<DateTime?> deletedAt,
      Value<int> rowid,
    });

class $$ReservationsTableFilterComposer
    extends Composer<_$AppDatabase, $ReservationsTable> {
  $$ReservationsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnWithTypeConverterFilters<ReservationKind, ReservationKind, String>
  get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnWithTypeConverterFilters(column),
  );

  ColumnFilters<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get confirmation => $composableBuilder(
    column: $table.confirmation,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get startAt => $composableBuilder(
    column: $table.startAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get endAt => $composableBuilder(
    column: $table.endAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get placeId => $composableBuilder(
    column: $table.placeId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get address => $composableBuilder(
    column: $table.address,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get notes => $composableBuilder(
    column: $table.notes,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$ReservationsTableOrderingComposer
    extends Composer<_$AppDatabase, $ReservationsTable> {
  $$ReservationsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get confirmation => $composableBuilder(
    column: $table.confirmation,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get startAt => $composableBuilder(
    column: $table.startAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get endAt => $composableBuilder(
    column: $table.endAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get placeId => $composableBuilder(
    column: $table.placeId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get address => $composableBuilder(
    column: $table.address,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get notes => $composableBuilder(
    column: $table.notes,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$ReservationsTableAnnotationComposer
    extends Composer<_$AppDatabase, $ReservationsTable> {
  $$ReservationsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumnWithTypeConverter<ReservationKind, String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<String> get title =>
      $composableBuilder(column: $table.title, builder: (column) => column);

  GeneratedColumn<String> get confirmation => $composableBuilder(
    column: $table.confirmation,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get startAt =>
      $composableBuilder(column: $table.startAt, builder: (column) => column);

  GeneratedColumn<DateTime> get endAt =>
      $composableBuilder(column: $table.endAt, builder: (column) => column);

  GeneratedColumn<String> get placeId =>
      $composableBuilder(column: $table.placeId, builder: (column) => column);

  GeneratedColumn<String> get address =>
      $composableBuilder(column: $table.address, builder: (column) => column);

  GeneratedColumn<String> get notes =>
      $composableBuilder(column: $table.notes, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);

  GeneratedColumn<DateTime> get deletedAt =>
      $composableBuilder(column: $table.deletedAt, builder: (column) => column);
}

class $$ReservationsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $ReservationsTable,
          Reservation,
          $$ReservationsTableFilterComposer,
          $$ReservationsTableOrderingComposer,
          $$ReservationsTableAnnotationComposer,
          $$ReservationsTableCreateCompanionBuilder,
          $$ReservationsTableUpdateCompanionBuilder,
          (
            Reservation,
            BaseReferences<_$AppDatabase, $ReservationsTable, Reservation>,
          ),
          Reservation,
          PrefetchHooks Function()
        > {
  $$ReservationsTableTableManager(_$AppDatabase db, $ReservationsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$ReservationsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$ReservationsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ReservationsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<ReservationKind> kind = const Value.absent(),
                Value<String> title = const Value.absent(),
                Value<String?> confirmation = const Value.absent(),
                Value<DateTime?> startAt = const Value.absent(),
                Value<DateTime?> endAt = const Value.absent(),
                Value<String?> placeId = const Value.absent(),
                Value<String?> address = const Value.absent(),
                Value<String?> notes = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ReservationsCompanion(
                id: id,
                kind: kind,
                title: title,
                confirmation: confirmation,
                startAt: startAt,
                endAt: endAt,
                placeId: placeId,
                address: address,
                notes: notes,
                createdAt: createdAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required ReservationKind kind,
                required String title,
                Value<String?> confirmation = const Value.absent(),
                Value<DateTime?> startAt = const Value.absent(),
                Value<DateTime?> endAt = const Value.absent(),
                Value<String?> placeId = const Value.absent(),
                Value<String?> address = const Value.absent(),
                Value<String?> notes = const Value.absent(),
                required DateTime createdAt,
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ReservationsCompanion.insert(
                id: id,
                kind: kind,
                title: title,
                confirmation: confirmation,
                startAt: startAt,
                endAt: endAt,
                placeId: placeId,
                address: address,
                notes: notes,
                createdAt: createdAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ReservationsTable, Reservation>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $ReservationsTable,
                    Reservation
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ReservationsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $ReservationsTable,
      Reservation,
      $$ReservationsTableFilterComposer,
      $$ReservationsTableOrderingComposer,
      $$ReservationsTableAnnotationComposer,
      $$ReservationsTableCreateCompanionBuilder,
      $$ReservationsTableUpdateCompanionBuilder,
      (
        Reservation,
        BaseReferences<_$AppDatabase, $ReservationsTable, Reservation>,
      ),
      Reservation,
      PrefetchHooks Function()
    >;
typedef $$AttachmentsTableCreateCompanionBuilder =
    AttachmentsCompanion Function({
      required String id,
      Value<String?> reservationId,
      required String displayName,
      required String localPath,
      required DateTime createdAt,
      Value<int> rowid,
    });
typedef $$AttachmentsTableUpdateCompanionBuilder =
    AttachmentsCompanion Function({
      Value<String> id,
      Value<String?> reservationId,
      Value<String> displayName,
      Value<String> localPath,
      Value<DateTime> createdAt,
      Value<int> rowid,
    });

class $$AttachmentsTableFilterComposer
    extends Composer<_$AppDatabase, $AttachmentsTable> {
  $$AttachmentsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get reservationId => $composableBuilder(
    column: $table.reservationId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get displayName => $composableBuilder(
    column: $table.displayName,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get localPath => $composableBuilder(
    column: $table.localPath,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$AttachmentsTableOrderingComposer
    extends Composer<_$AppDatabase, $AttachmentsTable> {
  $$AttachmentsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get reservationId => $composableBuilder(
    column: $table.reservationId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get displayName => $composableBuilder(
    column: $table.displayName,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get localPath => $composableBuilder(
    column: $table.localPath,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$AttachmentsTableAnnotationComposer
    extends Composer<_$AppDatabase, $AttachmentsTable> {
  $$AttachmentsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get reservationId => $composableBuilder(
    column: $table.reservationId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get displayName => $composableBuilder(
    column: $table.displayName,
    builder: (column) => column,
  );

  GeneratedColumn<String> get localPath =>
      $composableBuilder(column: $table.localPath, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$AttachmentsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $AttachmentsTable,
          Attachment,
          $$AttachmentsTableFilterComposer,
          $$AttachmentsTableOrderingComposer,
          $$AttachmentsTableAnnotationComposer,
          $$AttachmentsTableCreateCompanionBuilder,
          $$AttachmentsTableUpdateCompanionBuilder,
          (
            Attachment,
            BaseReferences<_$AppDatabase, $AttachmentsTable, Attachment>,
          ),
          Attachment,
          PrefetchHooks Function()
        > {
  $$AttachmentsTableTableManager(_$AppDatabase db, $AttachmentsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$AttachmentsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$AttachmentsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$AttachmentsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String?> reservationId = const Value.absent(),
                Value<String> displayName = const Value.absent(),
                Value<String> localPath = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => AttachmentsCompanion(
                id: id,
                reservationId: reservationId,
                displayName: displayName,
                localPath: localPath,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                Value<String?> reservationId = const Value.absent(),
                required String displayName,
                required String localPath,
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => AttachmentsCompanion.insert(
                id: id,
                reservationId: reservationId,
                displayName: displayName,
                localPath: localPath,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$AttachmentsTable, Attachment>(table),
                  BaseReferences<_$AppDatabase, $AttachmentsTable, Attachment>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$AttachmentsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $AttachmentsTable,
      Attachment,
      $$AttachmentsTableFilterComposer,
      $$AttachmentsTableOrderingComposer,
      $$AttachmentsTableAnnotationComposer,
      $$AttachmentsTableCreateCompanionBuilder,
      $$AttachmentsTableUpdateCompanionBuilder,
      (
        Attachment,
        BaseReferences<_$AppDatabase, $AttachmentsTable, Attachment>,
      ),
      Attachment,
      PrefetchHooks Function()
    >;
typedef $$ItineraryItemsTableCreateCompanionBuilder =
    ItineraryItemsCompanion Function({
      required String id,
      required String day,
      Value<int?> startMin,
      Value<ItineraryKind> kind,
      required String title,
      Value<String?> placeId,
      Value<String?> note,
      Value<int> sortOrder,
      required DateTime createdAt,
      Value<DateTime?> deletedAt,
      Value<int> rowid,
    });
typedef $$ItineraryItemsTableUpdateCompanionBuilder =
    ItineraryItemsCompanion Function({
      Value<String> id,
      Value<String> day,
      Value<int?> startMin,
      Value<ItineraryKind> kind,
      Value<String> title,
      Value<String?> placeId,
      Value<String?> note,
      Value<int> sortOrder,
      Value<DateTime> createdAt,
      Value<DateTime?> deletedAt,
      Value<int> rowid,
    });

class $$ItineraryItemsTableFilterComposer
    extends Composer<_$AppDatabase, $ItineraryItemsTable> {
  $$ItineraryItemsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get day => $composableBuilder(
    column: $table.day,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get startMin => $composableBuilder(
    column: $table.startMin,
    builder: (column) => ColumnFilters(column),
  );

  ColumnWithTypeConverterFilters<ItineraryKind, ItineraryKind, String>
  get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnWithTypeConverterFilters(column),
  );

  ColumnFilters<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get placeId => $composableBuilder(
    column: $table.placeId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get sortOrder => $composableBuilder(
    column: $table.sortOrder,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$ItineraryItemsTableOrderingComposer
    extends Composer<_$AppDatabase, $ItineraryItemsTable> {
  $$ItineraryItemsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get day => $composableBuilder(
    column: $table.day,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get startMin => $composableBuilder(
    column: $table.startMin,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get placeId => $composableBuilder(
    column: $table.placeId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get sortOrder => $composableBuilder(
    column: $table.sortOrder,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$ItineraryItemsTableAnnotationComposer
    extends Composer<_$AppDatabase, $ItineraryItemsTable> {
  $$ItineraryItemsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get day =>
      $composableBuilder(column: $table.day, builder: (column) => column);

  GeneratedColumn<int> get startMin =>
      $composableBuilder(column: $table.startMin, builder: (column) => column);

  GeneratedColumnWithTypeConverter<ItineraryKind, String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<String> get title =>
      $composableBuilder(column: $table.title, builder: (column) => column);

  GeneratedColumn<String> get placeId =>
      $composableBuilder(column: $table.placeId, builder: (column) => column);

  GeneratedColumn<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => column);

  GeneratedColumn<int> get sortOrder =>
      $composableBuilder(column: $table.sortOrder, builder: (column) => column);

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);

  GeneratedColumn<DateTime> get deletedAt =>
      $composableBuilder(column: $table.deletedAt, builder: (column) => column);
}

class $$ItineraryItemsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $ItineraryItemsTable,
          ItineraryItem,
          $$ItineraryItemsTableFilterComposer,
          $$ItineraryItemsTableOrderingComposer,
          $$ItineraryItemsTableAnnotationComposer,
          $$ItineraryItemsTableCreateCompanionBuilder,
          $$ItineraryItemsTableUpdateCompanionBuilder,
          (
            ItineraryItem,
            BaseReferences<_$AppDatabase, $ItineraryItemsTable, ItineraryItem>,
          ),
          ItineraryItem,
          PrefetchHooks Function()
        > {
  $$ItineraryItemsTableTableManager(
    _$AppDatabase db,
    $ItineraryItemsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$ItineraryItemsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$ItineraryItemsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ItineraryItemsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> day = const Value.absent(),
                Value<int?> startMin = const Value.absent(),
                Value<ItineraryKind> kind = const Value.absent(),
                Value<String> title = const Value.absent(),
                Value<String?> placeId = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<int> sortOrder = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ItineraryItemsCompanion(
                id: id,
                day: day,
                startMin: startMin,
                kind: kind,
                title: title,
                placeId: placeId,
                note: note,
                sortOrder: sortOrder,
                createdAt: createdAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String day,
                Value<int?> startMin = const Value.absent(),
                Value<ItineraryKind> kind = const Value.absent(),
                required String title,
                Value<String?> placeId = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<int> sortOrder = const Value.absent(),
                required DateTime createdAt,
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ItineraryItemsCompanion.insert(
                id: id,
                day: day,
                startMin: startMin,
                kind: kind,
                title: title,
                placeId: placeId,
                note: note,
                sortOrder: sortOrder,
                createdAt: createdAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ItineraryItemsTable, ItineraryItem>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $ItineraryItemsTable,
                    ItineraryItem
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ItineraryItemsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $ItineraryItemsTable,
      ItineraryItem,
      $$ItineraryItemsTableFilterComposer,
      $$ItineraryItemsTableOrderingComposer,
      $$ItineraryItemsTableAnnotationComposer,
      $$ItineraryItemsTableCreateCompanionBuilder,
      $$ItineraryItemsTableUpdateCompanionBuilder,
      (
        ItineraryItem,
        BaseReferences<_$AppDatabase, $ItineraryItemsTable, ItineraryItem>,
      ),
      ItineraryItem,
      PrefetchHooks Function()
    >;
typedef $$ChecklistStatesTableCreateCompanionBuilder =
    ChecklistStatesCompanion Function({
      required String itemId,
      Value<bool> done,
      Value<int> rowid,
    });
typedef $$ChecklistStatesTableUpdateCompanionBuilder =
    ChecklistStatesCompanion Function({
      Value<String> itemId,
      Value<bool> done,
      Value<int> rowid,
    });

class $$ChecklistStatesTableFilterComposer
    extends Composer<_$AppDatabase, $ChecklistStatesTable> {
  $$ChecklistStatesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get itemId => $composableBuilder(
    column: $table.itemId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get done => $composableBuilder(
    column: $table.done,
    builder: (column) => ColumnFilters(column),
  );
}

class $$ChecklistStatesTableOrderingComposer
    extends Composer<_$AppDatabase, $ChecklistStatesTable> {
  $$ChecklistStatesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get itemId => $composableBuilder(
    column: $table.itemId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get done => $composableBuilder(
    column: $table.done,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$ChecklistStatesTableAnnotationComposer
    extends Composer<_$AppDatabase, $ChecklistStatesTable> {
  $$ChecklistStatesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get itemId =>
      $composableBuilder(column: $table.itemId, builder: (column) => column);

  GeneratedColumn<bool> get done =>
      $composableBuilder(column: $table.done, builder: (column) => column);
}

class $$ChecklistStatesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $ChecklistStatesTable,
          ChecklistState,
          $$ChecklistStatesTableFilterComposer,
          $$ChecklistStatesTableOrderingComposer,
          $$ChecklistStatesTableAnnotationComposer,
          $$ChecklistStatesTableCreateCompanionBuilder,
          $$ChecklistStatesTableUpdateCompanionBuilder,
          (
            ChecklistState,
            BaseReferences<
              _$AppDatabase,
              $ChecklistStatesTable,
              ChecklistState
            >,
          ),
          ChecklistState,
          PrefetchHooks Function()
        > {
  $$ChecklistStatesTableTableManager(
    _$AppDatabase db,
    $ChecklistStatesTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$ChecklistStatesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$ChecklistStatesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ChecklistStatesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> itemId = const Value.absent(),
                Value<bool> done = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ChecklistStatesCompanion(
                itemId: itemId,
                done: done,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String itemId,
                Value<bool> done = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ChecklistStatesCompanion.insert(
                itemId: itemId,
                done: done,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ChecklistStatesTable, ChecklistState>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $ChecklistStatesTable,
                    ChecklistState
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ChecklistStatesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $ChecklistStatesTable,
      ChecklistState,
      $$ChecklistStatesTableFilterComposer,
      $$ChecklistStatesTableOrderingComposer,
      $$ChecklistStatesTableAnnotationComposer,
      $$ChecklistStatesTableCreateCompanionBuilder,
      $$ChecklistStatesTableUpdateCompanionBuilder,
      (
        ChecklistState,
        BaseReferences<_$AppDatabase, $ChecklistStatesTable, ChecklistState>,
      ),
      ChecklistState,
      PrefetchHooks Function()
    >;
typedef $$ExpensesTableCreateCompanionBuilder = ExpensesCompanion Function({
  required String id,
  required int amountJpy,
  required int amountHomeMinor,
  required String homeCurrency,
  required String fxRate,
  required ExpenseCategory category,
  required PayMethod method,
  Value<String?> note,
  Value<String?> placeId,
  required DateTime spentAt,
  Value<DateTime?> deletedAt,
  Value<int> rowid,
});
typedef $$ExpensesTableUpdateCompanionBuilder = ExpensesCompanion Function({
  Value<String> id,
  Value<int> amountJpy,
  Value<int> amountHomeMinor,
  Value<String> homeCurrency,
  Value<String> fxRate,
  Value<ExpenseCategory> category,
  Value<PayMethod> method,
  Value<String?> note,
  Value<String?> placeId,
  Value<DateTime> spentAt,
  Value<DateTime?> deletedAt,
  Value<int> rowid,
});

class $$ExpensesTableFilterComposer
    extends Composer<_$AppDatabase, $ExpensesTable> {
  $$ExpensesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get amountJpy => $composableBuilder(
    column: $table.amountJpy,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get amountHomeMinor => $composableBuilder(
    column: $table.amountHomeMinor,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get homeCurrency => $composableBuilder(
    column: $table.homeCurrency,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get fxRate => $composableBuilder(
    column: $table.fxRate,
    builder: (column) => ColumnFilters(column),
  );

  ColumnWithTypeConverterFilters<ExpenseCategory, ExpenseCategory, String>
  get category => $composableBuilder(
    column: $table.category,
    builder: (column) => ColumnWithTypeConverterFilters(column),
  );

  ColumnWithTypeConverterFilters<PayMethod, PayMethod, String> get method =>
      $composableBuilder(
        column: $table.method,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get placeId => $composableBuilder(
    column: $table.placeId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get spentAt => $composableBuilder(
    column: $table.spentAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$ExpensesTableOrderingComposer
    extends Composer<_$AppDatabase, $ExpensesTable> {
  $$ExpensesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get amountJpy => $composableBuilder(
    column: $table.amountJpy,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get amountHomeMinor => $composableBuilder(
    column: $table.amountHomeMinor,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get homeCurrency => $composableBuilder(
    column: $table.homeCurrency,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get fxRate => $composableBuilder(
    column: $table.fxRate,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get category => $composableBuilder(
    column: $table.category,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get method => $composableBuilder(
    column: $table.method,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get placeId => $composableBuilder(
    column: $table.placeId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get spentAt => $composableBuilder(
    column: $table.spentAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get deletedAt => $composableBuilder(
    column: $table.deletedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$ExpensesTableAnnotationComposer
    extends Composer<_$AppDatabase, $ExpensesTable> {
  $$ExpensesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<int> get amountJpy =>
      $composableBuilder(column: $table.amountJpy, builder: (column) => column);

  GeneratedColumn<int> get amountHomeMinor => $composableBuilder(
    column: $table.amountHomeMinor,
    builder: (column) => column,
  );

  GeneratedColumn<String> get homeCurrency => $composableBuilder(
    column: $table.homeCurrency,
    builder: (column) => column,
  );

  GeneratedColumn<String> get fxRate =>
      $composableBuilder(column: $table.fxRate, builder: (column) => column);

  GeneratedColumnWithTypeConverter<ExpenseCategory, String> get category =>
      $composableBuilder(column: $table.category, builder: (column) => column);

  GeneratedColumnWithTypeConverter<PayMethod, String> get method =>
      $composableBuilder(column: $table.method, builder: (column) => column);

  GeneratedColumn<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => column);

  GeneratedColumn<String> get placeId =>
      $composableBuilder(column: $table.placeId, builder: (column) => column);

  GeneratedColumn<DateTime> get spentAt =>
      $composableBuilder(column: $table.spentAt, builder: (column) => column);

  GeneratedColumn<DateTime> get deletedAt =>
      $composableBuilder(column: $table.deletedAt, builder: (column) => column);
}

class $$ExpensesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $ExpensesTable,
          Expense,
          $$ExpensesTableFilterComposer,
          $$ExpensesTableOrderingComposer,
          $$ExpensesTableAnnotationComposer,
          $$ExpensesTableCreateCompanionBuilder,
          $$ExpensesTableUpdateCompanionBuilder,
          (Expense, BaseReferences<_$AppDatabase, $ExpensesTable, Expense>),
          Expense,
          PrefetchHooks Function()
        > {
  $$ExpensesTableTableManager(_$AppDatabase db, $ExpensesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$ExpensesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$ExpensesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ExpensesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<int> amountJpy = const Value.absent(),
                Value<int> amountHomeMinor = const Value.absent(),
                Value<String> homeCurrency = const Value.absent(),
                Value<String> fxRate = const Value.absent(),
                Value<ExpenseCategory> category = const Value.absent(),
                Value<PayMethod> method = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<String?> placeId = const Value.absent(),
                Value<DateTime> spentAt = const Value.absent(),
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ExpensesCompanion(
                id: id,
                amountJpy: amountJpy,
                amountHomeMinor: amountHomeMinor,
                homeCurrency: homeCurrency,
                fxRate: fxRate,
                category: category,
                method: method,
                note: note,
                placeId: placeId,
                spentAt: spentAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required int amountJpy,
                required int amountHomeMinor,
                required String homeCurrency,
                required String fxRate,
                required ExpenseCategory category,
                required PayMethod method,
                Value<String?> note = const Value.absent(),
                Value<String?> placeId = const Value.absent(),
                required DateTime spentAt,
                Value<DateTime?> deletedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ExpensesCompanion.insert(
                id: id,
                amountJpy: amountJpy,
                amountHomeMinor: amountHomeMinor,
                homeCurrency: homeCurrency,
                fxRate: fxRate,
                category: category,
                method: method,
                note: note,
                placeId: placeId,
                spentAt: spentAt,
                deletedAt: deletedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ExpensesTable, Expense>(table),
                  BaseReferences<_$AppDatabase, $ExpensesTable, Expense>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ExpensesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $ExpensesTable,
      Expense,
      $$ExpensesTableFilterComposer,
      $$ExpensesTableOrderingComposer,
      $$ExpensesTableAnnotationComposer,
      $$ExpensesTableCreateCompanionBuilder,
      $$ExpensesTableUpdateCompanionBuilder,
      (Expense, BaseReferences<_$AppDatabase, $ExpensesTable, Expense>),
      Expense,
      PrefetchHooks Function()
    >;
typedef $$TaxFreeReceiptsTableCreateCompanionBuilder =
    TaxFreeReceiptsCompanion Function({
      required String id,
      required String shop,
      required int amountExTaxJpy,
      required String purchaseDate,
      required DateTime createdAt,
      Value<int> rowid,
    });
typedef $$TaxFreeReceiptsTableUpdateCompanionBuilder =
    TaxFreeReceiptsCompanion Function({
      Value<String> id,
      Value<String> shop,
      Value<int> amountExTaxJpy,
      Value<String> purchaseDate,
      Value<DateTime> createdAt,
      Value<int> rowid,
    });

class $$TaxFreeReceiptsTableFilterComposer
    extends Composer<_$AppDatabase, $TaxFreeReceiptsTable> {
  $$TaxFreeReceiptsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get shop => $composableBuilder(
    column: $table.shop,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get amountExTaxJpy => $composableBuilder(
    column: $table.amountExTaxJpy,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get purchaseDate => $composableBuilder(
    column: $table.purchaseDate,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$TaxFreeReceiptsTableOrderingComposer
    extends Composer<_$AppDatabase, $TaxFreeReceiptsTable> {
  $$TaxFreeReceiptsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get shop => $composableBuilder(
    column: $table.shop,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get amountExTaxJpy => $composableBuilder(
    column: $table.amountExTaxJpy,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get purchaseDate => $composableBuilder(
    column: $table.purchaseDate,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$TaxFreeReceiptsTableAnnotationComposer
    extends Composer<_$AppDatabase, $TaxFreeReceiptsTable> {
  $$TaxFreeReceiptsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get shop =>
      $composableBuilder(column: $table.shop, builder: (column) => column);

  GeneratedColumn<int> get amountExTaxJpy => $composableBuilder(
    column: $table.amountExTaxJpy,
    builder: (column) => column,
  );

  GeneratedColumn<String> get purchaseDate => $composableBuilder(
    column: $table.purchaseDate,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);
}

class $$TaxFreeReceiptsTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $TaxFreeReceiptsTable,
          TaxFreeReceipt,
          $$TaxFreeReceiptsTableFilterComposer,
          $$TaxFreeReceiptsTableOrderingComposer,
          $$TaxFreeReceiptsTableAnnotationComposer,
          $$TaxFreeReceiptsTableCreateCompanionBuilder,
          $$TaxFreeReceiptsTableUpdateCompanionBuilder,
          (
            TaxFreeReceipt,
            BaseReferences<
              _$AppDatabase,
              $TaxFreeReceiptsTable,
              TaxFreeReceipt
            >,
          ),
          TaxFreeReceipt,
          PrefetchHooks Function()
        > {
  $$TaxFreeReceiptsTableTableManager(
    _$AppDatabase db,
    $TaxFreeReceiptsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$TaxFreeReceiptsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$TaxFreeReceiptsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$TaxFreeReceiptsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> shop = const Value.absent(),
                Value<int> amountExTaxJpy = const Value.absent(),
                Value<String> purchaseDate = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TaxFreeReceiptsCompanion(
                id: id,
                shop: shop,
                amountExTaxJpy: amountExTaxJpy,
                purchaseDate: purchaseDate,
                createdAt: createdAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String shop,
                required int amountExTaxJpy,
                required String purchaseDate,
                required DateTime createdAt,
                Value<int> rowid = const Value.absent(),
              }) => TaxFreeReceiptsCompanion.insert(
                id: id,
                shop: shop,
                amountExTaxJpy: amountExTaxJpy,
                purchaseDate: purchaseDate,
                createdAt: createdAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$TaxFreeReceiptsTable, TaxFreeReceipt>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $TaxFreeReceiptsTable,
                    TaxFreeReceipt
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$TaxFreeReceiptsTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $TaxFreeReceiptsTable,
      TaxFreeReceipt,
      $$TaxFreeReceiptsTableFilterComposer,
      $$TaxFreeReceiptsTableOrderingComposer,
      $$TaxFreeReceiptsTableAnnotationComposer,
      $$TaxFreeReceiptsTableCreateCompanionBuilder,
      $$TaxFreeReceiptsTableUpdateCompanionBuilder,
      (
        TaxFreeReceipt,
        BaseReferences<_$AppDatabase, $TaxFreeReceiptsTable, TaxFreeReceipt>,
      ),
      TaxFreeReceipt,
      PrefetchHooks Function()
    >;
typedef $$FxRatesTableCreateCompanionBuilder = FxRatesCompanion Function({
  required String base,
  required String quote,
  required String rate,
  required String asOf,
  required DateTime fetchedAt,
  required String source,
  Value<int> rowid,
});
typedef $$FxRatesTableUpdateCompanionBuilder = FxRatesCompanion Function({
  Value<String> base,
  Value<String> quote,
  Value<String> rate,
  Value<String> asOf,
  Value<DateTime> fetchedAt,
  Value<String> source,
  Value<int> rowid,
});

class $$FxRatesTableFilterComposer
    extends Composer<_$AppDatabase, $FxRatesTable> {
  $$FxRatesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get base => $composableBuilder(
    column: $table.base,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get quote => $composableBuilder(
    column: $table.quote,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get rate => $composableBuilder(
    column: $table.rate,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get asOf => $composableBuilder(
    column: $table.asOf,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get source => $composableBuilder(
    column: $table.source,
    builder: (column) => ColumnFilters(column),
  );
}

class $$FxRatesTableOrderingComposer
    extends Composer<_$AppDatabase, $FxRatesTable> {
  $$FxRatesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get base => $composableBuilder(
    column: $table.base,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get quote => $composableBuilder(
    column: $table.quote,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get rate => $composableBuilder(
    column: $table.rate,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get asOf => $composableBuilder(
    column: $table.asOf,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get source => $composableBuilder(
    column: $table.source,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$FxRatesTableAnnotationComposer
    extends Composer<_$AppDatabase, $FxRatesTable> {
  $$FxRatesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get base =>
      $composableBuilder(column: $table.base, builder: (column) => column);

  GeneratedColumn<String> get quote =>
      $composableBuilder(column: $table.quote, builder: (column) => column);

  GeneratedColumn<String> get rate =>
      $composableBuilder(column: $table.rate, builder: (column) => column);

  GeneratedColumn<String> get asOf =>
      $composableBuilder(column: $table.asOf, builder: (column) => column);

  GeneratedColumn<DateTime> get fetchedAt =>
      $composableBuilder(column: $table.fetchedAt, builder: (column) => column);

  GeneratedColumn<String> get source =>
      $composableBuilder(column: $table.source, builder: (column) => column);
}

class $$FxRatesTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $FxRatesTable,
          FxRate,
          $$FxRatesTableFilterComposer,
          $$FxRatesTableOrderingComposer,
          $$FxRatesTableAnnotationComposer,
          $$FxRatesTableCreateCompanionBuilder,
          $$FxRatesTableUpdateCompanionBuilder,
          (FxRate, BaseReferences<_$AppDatabase, $FxRatesTable, FxRate>),
          FxRate,
          PrefetchHooks Function()
        > {
  $$FxRatesTableTableManager(_$AppDatabase db, $FxRatesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$FxRatesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$FxRatesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$FxRatesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> base = const Value.absent(),
                Value<String> quote = const Value.absent(),
                Value<String> rate = const Value.absent(),
                Value<String> asOf = const Value.absent(),
                Value<DateTime> fetchedAt = const Value.absent(),
                Value<String> source = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => FxRatesCompanion(
                base: base,
                quote: quote,
                rate: rate,
                asOf: asOf,
                fetchedAt: fetchedAt,
                source: source,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String base,
                required String quote,
                required String rate,
                required String asOf,
                required DateTime fetchedAt,
                required String source,
                Value<int> rowid = const Value.absent(),
              }) => FxRatesCompanion.insert(
                base: base,
                quote: quote,
                rate: rate,
                asOf: asOf,
                fetchedAt: fetchedAt,
                source: source,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$FxRatesTable, FxRate>(table),
                  BaseReferences<_$AppDatabase, $FxRatesTable, FxRate>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$FxRatesTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $FxRatesTable,
      FxRate,
      $$FxRatesTableFilterComposer,
      $$FxRatesTableOrderingComposer,
      $$FxRatesTableAnnotationComposer,
      $$FxRatesTableCreateCompanionBuilder,
      $$FxRatesTableUpdateCompanionBuilder,
      (FxRate, BaseReferences<_$AppDatabase, $FxRatesTable, FxRate>),
      FxRate,
      PrefetchHooks Function()
    >;
typedef $$UsageLedgerTableCreateCompanionBuilder =
    UsageLedgerCompanion Function({
      Value<int> id,
      required DateTime ts,
      required String kind,
      required String model,
      Value<int> inTokens,
      Value<int> outTokens,
      Value<int> streamSeconds,
      Value<int> costUsdMicros,
    });
typedef $$UsageLedgerTableUpdateCompanionBuilder =
    UsageLedgerCompanion Function({
      Value<int> id,
      Value<DateTime> ts,
      Value<String> kind,
      Value<String> model,
      Value<int> inTokens,
      Value<int> outTokens,
      Value<int> streamSeconds,
      Value<int> costUsdMicros,
    });

class $$UsageLedgerTableFilterComposer
    extends Composer<_$AppDatabase, $UsageLedgerTable> {
  $$UsageLedgerTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get ts => $composableBuilder(
    column: $table.ts,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get model => $composableBuilder(
    column: $table.model,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get inTokens => $composableBuilder(
    column: $table.inTokens,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get outTokens => $composableBuilder(
    column: $table.outTokens,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get streamSeconds => $composableBuilder(
    column: $table.streamSeconds,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get costUsdMicros => $composableBuilder(
    column: $table.costUsdMicros,
    builder: (column) => ColumnFilters(column),
  );
}

class $$UsageLedgerTableOrderingComposer
    extends Composer<_$AppDatabase, $UsageLedgerTable> {
  $$UsageLedgerTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get ts => $composableBuilder(
    column: $table.ts,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get model => $composableBuilder(
    column: $table.model,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get inTokens => $composableBuilder(
    column: $table.inTokens,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get outTokens => $composableBuilder(
    column: $table.outTokens,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get streamSeconds => $composableBuilder(
    column: $table.streamSeconds,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get costUsdMicros => $composableBuilder(
    column: $table.costUsdMicros,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$UsageLedgerTableAnnotationComposer
    extends Composer<_$AppDatabase, $UsageLedgerTable> {
  $$UsageLedgerTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<DateTime> get ts =>
      $composableBuilder(column: $table.ts, builder: (column) => column);

  GeneratedColumn<String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<String> get model =>
      $composableBuilder(column: $table.model, builder: (column) => column);

  GeneratedColumn<int> get inTokens =>
      $composableBuilder(column: $table.inTokens, builder: (column) => column);

  GeneratedColumn<int> get outTokens =>
      $composableBuilder(column: $table.outTokens, builder: (column) => column);

  GeneratedColumn<int> get streamSeconds => $composableBuilder(
    column: $table.streamSeconds,
    builder: (column) => column,
  );

  GeneratedColumn<int> get costUsdMicros => $composableBuilder(
    column: $table.costUsdMicros,
    builder: (column) => column,
  );
}

class $$UsageLedgerTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $UsageLedgerTable,
          UsageLedgerData,
          $$UsageLedgerTableFilterComposer,
          $$UsageLedgerTableOrderingComposer,
          $$UsageLedgerTableAnnotationComposer,
          $$UsageLedgerTableCreateCompanionBuilder,
          $$UsageLedgerTableUpdateCompanionBuilder,
          (
            UsageLedgerData,
            BaseReferences<_$AppDatabase, $UsageLedgerTable, UsageLedgerData>,
          ),
          UsageLedgerData,
          PrefetchHooks Function()
        > {
  $$UsageLedgerTableTableManager(_$AppDatabase db, $UsageLedgerTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$UsageLedgerTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$UsageLedgerTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$UsageLedgerTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<DateTime> ts = const Value.absent(),
                Value<String> kind = const Value.absent(),
                Value<String> model = const Value.absent(),
                Value<int> inTokens = const Value.absent(),
                Value<int> outTokens = const Value.absent(),
                Value<int> streamSeconds = const Value.absent(),
                Value<int> costUsdMicros = const Value.absent(),
              }) => UsageLedgerCompanion(
                id: id,
                ts: ts,
                kind: kind,
                model: model,
                inTokens: inTokens,
                outTokens: outTokens,
                streamSeconds: streamSeconds,
                costUsdMicros: costUsdMicros,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required DateTime ts,
                required String kind,
                required String model,
                Value<int> inTokens = const Value.absent(),
                Value<int> outTokens = const Value.absent(),
                Value<int> streamSeconds = const Value.absent(),
                Value<int> costUsdMicros = const Value.absent(),
              }) => UsageLedgerCompanion.insert(
                id: id,
                ts: ts,
                kind: kind,
                model: model,
                inTokens: inTokens,
                outTokens: outTokens,
                streamSeconds: streamSeconds,
                costUsdMicros: costUsdMicros,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$UsageLedgerTable, UsageLedgerData>(table),
                  BaseReferences<
                    _$AppDatabase,
                    $UsageLedgerTable,
                    UsageLedgerData
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$UsageLedgerTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $UsageLedgerTable,
      UsageLedgerData,
      $$UsageLedgerTableFilterComposer,
      $$UsageLedgerTableOrderingComposer,
      $$UsageLedgerTableAnnotationComposer,
      $$UsageLedgerTableCreateCompanionBuilder,
      $$UsageLedgerTableUpdateCompanionBuilder,
      (
        UsageLedgerData,
        BaseReferences<_$AppDatabase, $UsageLedgerTable, UsageLedgerData>,
      ),
      UsageLedgerData,
      PrefetchHooks Function()
    >;
typedef $$KvCacheTableCreateCompanionBuilder = KvCacheCompanion Function({
  required String key,
  required String valueJson,
  required DateTime expiresAt,
  Value<int> rowid,
});
typedef $$KvCacheTableUpdateCompanionBuilder = KvCacheCompanion Function({
  Value<String> key,
  Value<String> valueJson,
  Value<DateTime> expiresAt,
  Value<int> rowid,
});

class $$KvCacheTableFilterComposer
    extends Composer<_$AppDatabase, $KvCacheTable> {
  $$KvCacheTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get valueJson => $composableBuilder(
    column: $table.valueJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get expiresAt => $composableBuilder(
    column: $table.expiresAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$KvCacheTableOrderingComposer
    extends Composer<_$AppDatabase, $KvCacheTable> {
  $$KvCacheTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get valueJson => $composableBuilder(
    column: $table.valueJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get expiresAt => $composableBuilder(
    column: $table.expiresAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$KvCacheTableAnnotationComposer
    extends Composer<_$AppDatabase, $KvCacheTable> {
  $$KvCacheTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get key =>
      $composableBuilder(column: $table.key, builder: (column) => column);

  GeneratedColumn<String> get valueJson =>
      $composableBuilder(column: $table.valueJson, builder: (column) => column);

  GeneratedColumn<DateTime> get expiresAt =>
      $composableBuilder(column: $table.expiresAt, builder: (column) => column);
}

class $$KvCacheTableTableManager
    extends
        RootTableManager<
          _$AppDatabase,
          $KvCacheTable,
          KvCacheData,
          $$KvCacheTableFilterComposer,
          $$KvCacheTableOrderingComposer,
          $$KvCacheTableAnnotationComposer,
          $$KvCacheTableCreateCompanionBuilder,
          $$KvCacheTableUpdateCompanionBuilder,
          (
            KvCacheData,
            BaseReferences<_$AppDatabase, $KvCacheTable, KvCacheData>,
          ),
          KvCacheData,
          PrefetchHooks Function()
        > {
  $$KvCacheTableTableManager(_$AppDatabase db, $KvCacheTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$KvCacheTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$KvCacheTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$KvCacheTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> key = const Value.absent(),
                Value<String> valueJson = const Value.absent(),
                Value<DateTime> expiresAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => KvCacheCompanion(
                key: key,
                valueJson: valueJson,
                expiresAt: expiresAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String key,
                required String valueJson,
                required DateTime expiresAt,
                Value<int> rowid = const Value.absent(),
              }) => KvCacheCompanion.insert(
                key: key,
                valueJson: valueJson,
                expiresAt: expiresAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$KvCacheTable, KvCacheData>(table),
                  BaseReferences<_$AppDatabase, $KvCacheTable, KvCacheData>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$KvCacheTableProcessedTableManager =
    ProcessedTableManager<
      _$AppDatabase,
      $KvCacheTable,
      KvCacheData,
      $$KvCacheTableFilterComposer,
      $$KvCacheTableOrderingComposer,
      $$KvCacheTableAnnotationComposer,
      $$KvCacheTableCreateCompanionBuilder,
      $$KvCacheTableUpdateCompanionBuilder,
      (KvCacheData, BaseReferences<_$AppDatabase, $KvCacheTable, KvCacheData>),
      KvCacheData,
      PrefetchHooks Function()
    >;

class $AppDatabaseManager {
  final _$AppDatabase _db;
  $AppDatabaseManager(this._db);
  $$TripsTableTableManager get trips =>
      $$TripsTableTableManager(_db, _db.trips);
  $$PlacesTableTableManager get places =>
      $$PlacesTableTableManager(_db, _db.places);
  $$GoogleCacheTableTableManager get googleCache =>
      $$GoogleCacheTableTableManager(_db, _db.googleCache);
  $$PlaceListsTableTableManager get placeLists =>
      $$PlaceListsTableTableManager(_db, _db.placeLists);
  $$PlaceListEntriesTableTableManager get placeListEntries =>
      $$PlaceListEntriesTableTableManager(_db, _db.placeListEntries);
  $$SuggestionsTableTableManager get suggestions =>
      $$SuggestionsTableTableManager(_db, _db.suggestions);
  $$LocalDirectionsTableTableManager get localDirections =>
      $$LocalDirectionsTableTableManager(_db, _db.localDirections);
  $$TalkSessionsTableTableManager get talkSessions =>
      $$TalkSessionsTableTableManager(_db, _db.talkSessions);
  $$TalkBubblesTableTableManager get talkBubbles =>
      $$TalkBubblesTableTableManager(_db, _db.talkBubbles);
  $$LensCapturesTableTableManager get lensCaptures =>
      $$LensCapturesTableTableManager(_db, _db.lensCaptures);
  $$PhraseMarksTableTableManager get phraseMarks =>
      $$PhraseMarksTableTableManager(_db, _db.phraseMarks);
  $$CustomPhrasesTableTableManager get customPhrases =>
      $$CustomPhrasesTableTableManager(_db, _db.customPhrases);
  $$ReservationsTableTableManager get reservations =>
      $$ReservationsTableTableManager(_db, _db.reservations);
  $$AttachmentsTableTableManager get attachments =>
      $$AttachmentsTableTableManager(_db, _db.attachments);
  $$ItineraryItemsTableTableManager get itineraryItems =>
      $$ItineraryItemsTableTableManager(_db, _db.itineraryItems);
  $$ChecklistStatesTableTableManager get checklistStates =>
      $$ChecklistStatesTableTableManager(_db, _db.checklistStates);
  $$ExpensesTableTableManager get expenses =>
      $$ExpensesTableTableManager(_db, _db.expenses);
  $$TaxFreeReceiptsTableTableManager get taxFreeReceipts =>
      $$TaxFreeReceiptsTableTableManager(_db, _db.taxFreeReceipts);
  $$FxRatesTableTableManager get fxRates =>
      $$FxRatesTableTableManager(_db, _db.fxRates);
  $$UsageLedgerTableTableManager get usageLedger =>
      $$UsageLedgerTableTableManager(_db, _db.usageLedger);
  $$KvCacheTableTableManager get kvCache =>
      $$KvCacheTableTableManager(_db, _db.kvCache);
}
