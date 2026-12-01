import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../ai/openai.dart' show mapDioError;
import '../config/secrets.dart';
import '../config/settings.dart';
import '../util/failure.dart';
import 'geo.dart';
import 'native_config.dart';

class PlaceHit {
  const PlaceHit({required this.placeId, required this.title, this.subtitle});
  final String placeId;
  final String title;
  final String? subtitle;
}

/// One language's view of a place (Google returns one language per call).
class PlaceInfo {
  const PlaceInfo({
    required this.placeId,
    required this.name,
    required this.location,
    this.address,
    this.type,
    this.phone,
    this.postalCode,
  });

  final String placeId;
  final String name;
  final GeoPoint location;
  final String? address;
  final String? type;
  final String? phone;
  final String? postalCode;
}

abstract interface class PlacesClient {
  Future<List<PlaceHit>> autocomplete(String input, {required GeoPoint bias, required String sessionToken});
  Future<PlaceInfo> details(String placeId, {String language = 'en', String? sessionToken});
  Future<List<PlaceInfo>> textSearch(String query, {required GeoPoint bias, String language = 'en', int max = 5});
  Future<List<PlaceInfo>> nearby(List<String> types, {required GeoPoint center, double radiusM = 1000});
}

/// Places API (New) over REST. Field masks are fixed here: they decide the
/// billing tier, so nothing outside this class can widen them.
class GooglePlacesClient implements PlacesClient {
  GooglePlacesClient(this._key, {Dio? dio})
      : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: 'https://places.googleapis.com/v1',
                connectTimeout: const Duration(seconds: 5),
                receiveTimeout: const Duration(seconds: 12),
              ),
            );

  final String _key;
  final Dio _dio;
  String? _bundleId;

  Future<Map<String, String>> _headers([String? mask]) async {
    _bundleId ??= await NativeConfig.bundleId();
    return {
      'X-Goog-Api-Key': _key,
      'X-Goog-FieldMask': ?mask,
      // Lets a key restricted to this iOS app be used for REST calls.
      'X-Ios-Bundle-Identifier': ?_bundleId,
    };
  }

  Map<String, dynamic> _circle(GeoPoint c, double radius) => {
        'circle': {
          'center': {'latitude': c.lat, 'longitude': c.lng},
          'radius': radius,
        },
      };

  PlaceInfo _info(Map<String, dynamic> p) {
    final loc = p['location'] as Map<String, dynamic>? ?? const {};
    return PlaceInfo(
      placeId: p['id'] as String,
      name: (p['displayName'] as Map?)?['text'] as String? ?? '',
      location: GeoPoint((loc['latitude'] as num?)?.toDouble() ?? 0, (loc['longitude'] as num?)?.toDouble() ?? 0),
      address: p['formattedAddress'] as String?,
      type: p['primaryType'] as String?,
      phone: p['nationalPhoneNumber'] as String?,
      postalCode: (p['postalAddress'] as Map?)?['postalCode'] as String?,
    );
  }

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw mapDioError(e, 'Google');
    }
  }

  @override
  Future<List<PlaceHit>> autocomplete(String input, {required GeoPoint bias, required String sessionToken}) =>
      _guard(() async {
        final japanese = RegExp(r'[぀-ヿ一-鿿]').hasMatch(input);
        final res = await _dio.post<Map<String, dynamic>>(
          '/places:autocomplete',
          data: {
            'input': input,
            'sessionToken': sessionToken,
            'languageCode': japanese ? 'ja' : 'en',
            'regionCode': 'JP',
            'includedRegionCodes': ['jp'],
            'locationBias': _circle(bias, 20000),
            'origin': {'latitude': bias.lat, 'longitude': bias.lng},
          },
          options: Options(headers: await _headers()),
        );
        return [
          for (final s in (res.data?['suggestions'] as List? ?? const []))
            if (s is Map && s['placePrediction'] is Map)
              PlaceHit(
                placeId: (s['placePrediction'] as Map)['placeId'] as String,
                title: (((s['placePrediction'] as Map)['structuredFormat'] as Map?)?['mainText'] as Map?)?['text']
                        as String? ??
                    ((s['placePrediction'] as Map)['text'] as Map?)?['text'] as String? ??
                    '',
                subtitle: (((s['placePrediction'] as Map)['structuredFormat'] as Map?)?['secondaryText']
                    as Map?)?['text'] as String?,
              ),
        ];
      });

  @override
  Future<PlaceInfo> details(String placeId, {String language = 'en', String? sessionToken}) => _guard(() async {
        final res = await _dio.get<Map<String, dynamic>>(
          '/places/$placeId',
          queryParameters: {'languageCode': language, 'regionCode': 'JP', 'sessionToken': ?sessionToken},
          options: Options(
            headers: await _headers(
              'id,displayName,formattedAddress,location,primaryType,nationalPhoneNumber,postalAddress',
            ),
          ),
        );
        if (res.data == null) throw const ParseFailure();
        return _info(res.data!);
      });

  @override
  Future<List<PlaceInfo>> textSearch(String query, {required GeoPoint bias, String language = 'en', int max = 5}) =>
      _guard(() async {
        final res = await _dio.post<Map<String, dynamic>>(
          '/places:searchText',
          data: {
            'textQuery': query,
            'languageCode': language,
            'regionCode': 'JP',
            'maxResultCount': max,
            'locationBias': _circle(bias, 8000),
          },
          options: Options(
            headers: await _headers(
              'places.id,places.displayName,places.formattedAddress,places.location,places.primaryType',
            ),
          ),
        );
        return [for (final p in (res.data?['places'] as List? ?? const [])) _info(p as Map<String, dynamic>)];
      });

  @override
  Future<List<PlaceInfo>> nearby(List<String> types, {required GeoPoint center, double radiusM = 1000}) =>
      _guard(() async {
        final res = await _dio.post<Map<String, dynamic>>(
          '/places:searchNearby',
          data: {
            'includedTypes': types,
            'maxResultCount': 12,
            'rankPreference': 'DISTANCE',
            'languageCode': 'en',
            'regionCode': 'JP',
            'locationRestriction': _circle(center, radiusM),
          },
          options: Options(
            headers: await _headers('places.id,places.displayName,places.location,places.primaryType'),
          ),
        );
        return [for (final p in (res.data?['places'] as List? ?? const [])) _info(p as Map<String, dynamic>)];
      });
}

/// Sample places for demo mode and tests. Names and addresses are illustrative.
class FakePlacesClient implements PlacesClient {
  const FakePlacesClient();

  static const _data = <(String id, String en, String ja, double lat, double lng, String type, String addrJa)>[
    ('demo-ichiran-shibuya', 'Ichiran Shibuya', '一蘭 渋谷店', 35.6609, 139.7010, 'ramen_restaurant', '東京都渋谷区神南1丁目22-7'),
    ('demo-shibuya-station', 'Shibuya Station', '渋谷駅', 35.6580, 139.7016, 'train_station', '東京都渋谷区道玄坂1丁目1'),
    ('demo-tokyo-station', 'Tokyo Station', '東京駅', 35.6812, 139.7671, 'train_station', '東京都千代田区丸の内1丁目'),
    ('demo-sensoji', 'Senso-ji', '浅草寺', 35.7148, 139.7967, 'buddhist_temple', '東京都台東区浅草2丁目3-1'),
    ('demo-meiji', 'Meiji Jingu', '明治神宮', 35.6764, 139.6993, 'shinto_shrine', '東京都渋谷区代々木神園町1-1'),
    ('demo-hachiko', 'Hachiko Statue', '忠犬ハチ公像', 35.6590, 139.7006, 'tourist_attraction', '東京都渋谷区道玄坂2丁目1'),
    ('demo-711', '7-Eleven Shibuya Jinnan', 'セブン-イレブン 渋谷神南店', 35.6601, 139.7003, 'convenience_store', '東京都渋谷区神南1丁目'),
    ('demo-lawson', 'Lawson Shibuya', 'ローソン 渋谷店', 35.6583, 139.6990, 'convenience_store', '東京都渋谷区道玄坂2丁目'),
    ('demo-atm', 'Seven Bank ATM', 'セブン銀行ATM', 35.6602, 139.7004, 'atm', '東京都渋谷区神南1丁目'),
    ('demo-pharmacy', 'Matsumoto Kiyoshi Shibuya', 'マツモトキヨシ 渋谷店', 35.6596, 139.6999, 'pharmacy', '東京都渋谷区宇田川町22'),
    ('demo-hotel', 'Shibuya Stream Hotel', '渋谷ストリームホテル', 35.6571, 139.7030, 'hotel', '東京都渋谷区渋谷3丁目21-3'),
    ('demo-fushimi', 'Fushimi Inari Taisha', '伏見稲荷大社', 34.9671, 135.7727, 'shinto_shrine', '京都府京都市伏見区深草藪之内町68'),
    ('demo-dotonbori', 'Dotonbori', '道頓堀', 34.6687, 135.5013, 'tourist_attraction', '大阪府大阪市中央区道頓堀'),
    ('demo-yoyogi', 'Yoyogi Park', '代々木公園', 35.6717, 139.6949, 'park', '東京都渋谷区代々木神園町2-1'),
    ('demo-teamlab', 'teamLab Planets', 'チームラボプラネッツ', 35.6491, 139.7898, 'museum', '東京都江東区豊洲6丁目1-16'),
  ];

  PlaceInfo _info((String, String, String, double, double, String, String) d, String language) => PlaceInfo(
        placeId: d.$1,
        name: language == 'ja' ? d.$3 : d.$2,
        location: GeoPoint(d.$4, d.$5),
        address: language == 'ja' ? d.$7 : 'Tokyo, Japan',
        type: d.$6,
        phone: '03-0000-0000',
      );

  bool _match((String, String, String, double, double, String, String) d, String q) {
    final n = q.toLowerCase().replaceAll(RegExp(r'[\s\-]'), '');
    if (n.isEmpty) return false;
    final en = d.$2.toLowerCase().replaceAll(RegExp(r'[\s\-]'), '');
    final ja = d.$3.replaceAll(' ', '');
    return en.contains(n) || n.contains(en) || ja.contains(n) || n.contains(ja.split('店').first);
  }

  @override
  Future<List<PlaceHit>> autocomplete(String input, {required GeoPoint bias, required String sessionToken}) async =>
      [
        for (final d in _data)
          if (_match(d, input)) PlaceHit(placeId: d.$1, title: d.$2, subtitle: d.$3),
      ];

  @override
  Future<PlaceInfo> details(String placeId, {String language = 'en', String? sessionToken}) async {
    for (final d in _data) {
      if (d.$1 == placeId) return _info(d, language);
    }
    throw const UpstreamFailure(404);
  }

  @override
  Future<List<PlaceInfo>> textSearch(String query, {required GeoPoint bias, String language = 'en', int max = 5}) async {
    final hits = [
      for (final d in _data)
        if (_match(d, query)) _info(d, language),
    ]..sort((a, b) => a.location.distanceTo(bias).compareTo(b.location.distanceTo(bias)));
    return hits.take(max).toList();
  }

  @override
  Future<List<PlaceInfo>> nearby(List<String> types, {required GeoPoint center, double radiusM = 1000}) async {
    final hits = [
      for (final d in _data)
        if (types.contains(d.$6) && GeoPoint(d.$4, d.$5).distanceTo(center) <= radiusM) _info(d, 'en'),
    ]..sort((a, b) => a.location.distanceTo(center).compareTo(b.location.distanceTo(center)));
    return hits;
  }
}

/// Null when no Google key is saved (the map then explains how to add one).
final placesClientProvider = Provider<PlacesClient?>((ref) {
  if (ref.watch(demoModeProvider)) return const FakePlacesClient();
  final key = ref.watch(secretsProvider.select((s) => s.restKey));
  return (key == null || key.isEmpty) ? null : GooglePlacesClient(key);
});
