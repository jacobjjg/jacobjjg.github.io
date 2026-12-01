# Google Maps Platform research: Flutter (iOS + Android) Japan trip app

Research date: 2026-12-01. Scope: Routes, Navigation SDK for Flutter, deep links, Places API (New), terms/caching, google_maps_flutter, offline, Japan quirks.

---------------------------------------------------------------------------

## 0. Read this first

### Status legend (used on every claim)
- **VERIFIED**: I read the primary source text myself (URL given).
- **PARTIAL**: the primary page is identified, but I only saw it through the WebSearch tool's excerpt/summary (not the page itself), or through a third-party document that cites it. Treat as probably right, confirm before committing money or architecture.
- **UNVERIFIED**: recalled, inferred, or no source found. Do not rely on it.

### Access limits that shaped this report (be aware)
1. **WebFetch cannot open developers.google.com or mapsplatform.google.com** in this sandbox (DNS `ENOTFOUND`, same as curl). The tool message says those hosts have to be allowed in the session's network settings. I did not try mirrors, readers or proxies.
2. **The WebSearch budget ran out** (limit 200 per turn, shared by all agents; about 35 of the calls were mine). Two follow-up searches (Maps SDK "Dynamic Maps"/Map ID billing wording) were refused, so that one point stays PARTIAL.
3. Therefore everything that lives only on a Google docs page (coverage tables, pricing tables, FAQ, policies, URL docs) is **PARTIAL at best**. What I could read directly (VERIFIED):
   - Google's own API definitions on GitHub: `googleapis/googleapis` (Routes API v2 and Places API v1 protos, raw files).
   - `flutter/packages` source/READMEs/CHANGELOGs and the published pub.dev archives of `google_maps_flutter*`, `google_navigation_flutter`, `url_launcher`, `map_launcher`.
   - pub.dev API metadata; Flutter release feed on storage.googleapis.com.
4. The googleapis proto snapshot (fetched 2026-12-01 from `master`) may lag or differ from the live REST docs; I could not diff them. A field missing from the proto is therefore UNVERIFIED, not "does not exist" (example: the snapshot has only `maxResultCount` on Text Search and no paging fields; whether the live docs offer paging is UNVERIFIED).
5. To upgrade PARTIAL to VERIFIED: allow-list developers.google.com, mapsplatform.google.com, cloud.google.com, support.google.com, developer.apple.com and re-run, or work through the live checklist in section 9.

### TL;DR (decision-relevant)
1. **Routes API TRANSIT in Japan: assume it does NOT work.** Google's FAQ says the Routes API supports all Google Transit partners "except the Indian Railway Catering and Tourism Corporation and those in Japan" (PARTIAL, quoted verbatim by the search tool twice; corroborated by an independent Japanese dev write-up and a Google forum thread). WALK is a supported mode (beta, mandatory on-screen warning) and Japan is listed for walking directions on the general coverage page (PARTIAL). Plan: transit and turn-by-turn = hand off to the Google Maps app by deep link; in-app = draw WALK polyline + saved places.
2. **Navigation SDK for Flutter (`google_navigation_flutter` 0.13.0, Beta, 2026-11-13): not sensible for a walking/train tourist app.** Driving/two-wheeler oriented, no transit mode, iOS 17+/SwiftPM-only/AGP 9 toolchain, per-destination Enterprise pricing, in-app Terms dialog, breaking changes in 3 of the last 8 releases.
3. **Deep links**: all four mechanisms are officially documented (Google Maps URLs, `comgooglemaps://`, Android `google.navigation:`/`geo:`, Apple Maps URLs). Android `google.navigation:` has **no transit mode**; use the https Maps URL with `travelmode=transit` for transit.
4. **Places API (New)** is plain REST; get JA and EN with two calls (`languageCode=ja` / `en`, `regionCode=JP`). Field mask is mandatory (except Autocomplete/photo media) and decides the SKU tier. Free monthly caps per SKU: Essentials 10,000 / Pro 5,000 / Enterprise 1,000. The flat $200 credit ended 2025-03-01 (PARTIAL).
5. **Caching rule for "saved places"**: store `place_id` (indefinitely; refresh if older than 12 months) plus your own user data. Places lat/lng may be cached max 30 consecutive days. Treat every other Google field as non-storable. Places data shown without a Google map needs the Google logo/attribution (PARTIAL).
6. **google_maps_flutter 2.20.0** (2026-11-30): Android minSdk 24, iOS 15+ (default impl, Maps SDK 9) or iOS 16+ (opt-in SDK 10), needs Flutter >= 3.47 / Dart >= 3.13 (current stable is Flutter 3.50.1). ClusterManager, advanced markers, `style`, `BitmapDescriptor.bytes` all VERIFIED. **Map ID is required for advanced markers and cloud styling**, and a native map loaded with a Map ID is, per the pricing docs excerpt, billed as Dynamic Maps (10,000 free then about $7/1000) instead of free/unlimited (PARTIAL).
7. **Offline**: no offline tile cache for third-party apps; Terms prohibit pre-fetch/cache (PARTIAL). Google Maps app offline areas exist, but offline navigation is driving only (transit, walking, biking unavailable offline; PARTIAL). I found no deep link that opens the offline download screen.
8. **Japan**: use `languageCode=ja` for the taxi card; ja addresses are ordered big-to-small, `en`/`ja-Latn` small-to-big (PARTIAL). Google's Place data has Plus Codes; Routes accepts a Plus Code as a waypoint `address` (VERIFIED). The Place proto has no "exit" field, but it does have a `transitStation` field (lines with short name/colours/vehicle type, and stops with `platformCode`/`signageText`) (VERIFIED in the proto); whether it is populated for Japanese stations, its SKU and its GA/preview status are UNVERIFIED and worth one live test, because it could give in-app train line info without the Routes transit API.

---------------------------------------------------------------------------

## 1. Routes API (`POST https://routes.googleapis.com/directions/v2:computeRoutes`)

### 1.1 Endpoint, modes, field mask (all VERIFIED from Google's proto)
- Host/path: `routes.googleapis.com`, `POST /directions/v2:computeRoutes`. https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/routes_service.proto
- Travel modes enum `RouteTravelMode`: `DRIVE`, `BICYCLE`, `WALK`, `TWO_WHEELER`, `TRANSIT`. https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/route_travel_mode.proto
- Verbatim from the same file: "`WALK`, `BICYCLE`, and `TWO_WHEELER` routes are in beta and might sometimes be missing clear sidewalks, pedestrian paths, or bicycling paths. You must display this warning to the user for all walking, bicycling, and two-wheel routes that you display in your app."
- **Field mask is mandatory.** Verbatim from routes_service.proto: "This method requires that you specify a response field mask in the input. You can provide the response field mask by using URL parameter `$fields` or `fields`, or by using an HTTP/gRPC header `X-Goog-FieldMask`". `X-Goog-FieldMask: *` works "for manual inspection" but Google discourages `*` or top-level `routes`.
- Transit-specific request rules (VERIFIED, same file):
  - `departureTime` or `arrivalTime`, not both; transit trips "are available for up to 7 days in the past or 100 days in the future".
  - `transitPreferences` only valid with `TRANSIT`: `allowedTravelModes` (`BUS`, `SUBWAY`, `TRAIN`, `LIGHT_RAIL`, `RAIL`) and `routingPreference` (`LESS_WALKING`, `FEWER_TRANSFERS`). https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/transit_preferences.proto
  - `routingPreference` (traffic: `TRAFFIC_UNAWARE`/`TRAFFIC_AWARE`/`TRAFFIC_AWARE_OPTIMAL`) "only when the `travel_mode` is `DRIVE` or `TWO_WHEELER`, otherwise the request fails". So do not send it for WALK/TRANSIT.
  - Route matrix: origins x destinations must be <= 100 when `TRANSIT`.
  - Waypoint can be `location` (lat/lng), `placeId`, `address` ("Human readable address or a plus code. See https://plus.codes") or `navigationPointToken`. https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/waypoint.proto
  - Intermediates not supported for transit: PARTIAL (search excerpt of https://developers.google.com/maps/documentation/routes/transit-route: "Transit routes don't support intermediate waypoints").
- "No route" is an **empty `routes` array** (VERIFIED): "If the array is empty, then it means no route could be found." (routes_service.proto, `ComputeRoutesResponse`).
- Legacy Directions API is labelled "Legacy. Migrate to Routes API" (PARTIAL, https://developers.google.com/maps/documentation/directions/overview). Do not build on it.

### 1.2 Japan: is WALK / TRANSIT supported?
- **TRANSIT in Japan: very likely NOT supported.** PARTIAL (high confidence).
  - Verbatim (search-tool excerpt of the FAQ, appeared identically in two separate searches): "The Routes API supports all Google Transit partners, except the Indian Railway Catering and Tourism Corporation and those in Japan." Source: https://developers.google.com/maps/faq (the search tool's metadata called the page "about 470 days" old, measured from its crawl date, so the exact last-updated date is unknown; treat the statement as roughly 2025 vintage).
  - Independent corroboration (PARTIAL): developer write-up "train routes didn't appear in the Google Maps API ... Japan wasn't supported" https://note.com/sylvacejp/n/n89a8e8887d38 ; Google dev-forum thread of a Japan-based user getting `ZERO_RESULTS` for transit only while driving/walking/biking work https://discuss.google.dev/t/directions-api-transit-mode-returns-zero-results/378267
  - Release notes: searched for a 2026 entry adding Japan transit; none seen (only "transit added 2023-06-29"). https://developers.google.com/maps/documentation/routes/release-notes . A launch cannot be ruled out because the excerpt did not show the full changelog (UNVERIFIED negative). **Run the live test in section 9 before designing around either answer.**
  - Expected symptom if still unsupported: HTTP 200 with `{}` / empty `routes` (inferred from the proto statement above; UNVERIFIED).
- **WALK in Japan: supported, beta.** PARTIAL. General coverage page row for Japan shows driving and walking directions supported, biking directions not (search excerpt of https://developers.google.com/maps/coverage ; the page also says some data such as public transit routes "is not available and doesn't appear in this list"). The Routes-specific coverage table https://developers.google.com/maps/documentation/routes/coverage exists but **I could not read its Japan row (UNVERIFIED)**.
- **Bicycle in Japan**: general coverage page shows no biking directions for Japan (PARTIAL), and BICYCLE is beta anyway. Skip it.
- **Two-wheeler in Japan**: not seen in the excerpt (UNVERIFIED). Irrelevant for the app.
- **Driving specifics**: Japanese toll passes exist in the enum, `JP_ETC` and `JP_ETC2` (VERIFIED, https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/toll_passes.proto, toll prices only apply to DRIVE/TWO_WHEELER per PARTIAL docs excerpt). Whether toll estimates actually return for Japan: UNVERIFIED.
- **Traffic-aware routing in Japan**: UNVERIFIED for the Routes API; general coverage page lists the traffic layer for Japan (PARTIAL). Irrelevant for a walking/train app.
- **Real-time transit data in Japan**: UNVERIFIED. One search excerpt claimed `TRAFFIC_AWARE` on TRANSIT uses real-time transit data; that **conflicts** with the proto text above (routingPreference only for DRIVE/TWO_WHEELER), so ignore it.
- **Transit fares**: field exists (below) "only for routes where fare information is available for all transit steps" (VERIFIED). Japan availability UNVERIFIED (and moot if Japan transit is unsupported). Side note: Google's GTFS reference has a Japan-only `ic_price` extension (PARTIAL, https://developers.google.com/transit/gtfs/reference), which shows the Google Maps app has IC fares for Japan; it is not evidence about the Routes API.
- Large vehicle routing: Japan "Experimental" (PARTIAL, https://developers.google.com/maps/documentation/routes/lvr). Irrelevant.

### 1.3 Transit response fields useful for a UI (all VERIFIED)
Sources: https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/route.proto and .../transit.proto

| UI need | JSON path (use in field mask) | Notes |
|---|---|---|
| Line short name | `routes.legs.steps.transitDetails.transitLine.nameShort` | "normally a line number, such as M7 or 355" |
| Line full name | `...transitLine.name` | e.g. "8 Avenue Local" |
| Line colour / text colour | `...transitLine.color`, `...transitLine.textColor` | hex strings |
| Line icon | `...transitLine.iconUri` | |
| Agency | `...transitLine.agencies[].name / phoneNumber / uri` | |
| Vehicle type | `...transitLine.vehicle.type` | enum: BUS, CABLE_CAR, COMMUTER_TRAIN, FERRY, FUNICULAR, GONDOLA_LIFT, HEAVY_RAIL, HIGH_SPEED_TRAIN, INTERCITY_BUS, LONG_DISTANCE_TRAIN, METRO_RAIL, MONORAIL, OTHER, RAIL, SHARE_TAXI, SUBWAY, TRAM, TROLLEYBUS |
| Vehicle name / icon | `...vehicle.name.text`, `...vehicle.iconUri`, `...vehicle.localIconUri` | `localIconUri` is "based on the local transport signage" |
| Headsign | `...transitDetails.headsign` | "often the terminus station" |
| Departure / arrival stop | `...transitDetails.stopDetails.departureStop` / `.arrivalStop` | each `{name, location}` |
| Departure / arrival time | `...stopDetails.departureTime` / `.arrivalTime` (timestamps); `...localizedValues.departureTime.time.text` + `.timeZone` | localized text with IANA tz |
| Number of stops | `...transitDetails.stopCount` | includes arrival stop, excludes departure stop |
| Headway | `...transitDetails.headway` | duration between departures |
| Trip text | `...transitDetails.tripShortText` | |
| Fare (total) | `routes.travelAdvisory.transitFare` (Money) and `routes.localizedValues.transitFare.text` | only if fare is known for all transit steps |
| Step mode | `routes.legs.steps.travelMode` | `WALK` / `TRANSIT` |
| Walk instructions | `routes.legs.steps.navigationInstruction`, `.distanceMeters`, `.staticDuration`, `.polyline.encodedPolyline` | |
| Multi-modal summary | `routes.legs.stepsOverview.multiModalSegments[]` | only populated for TRANSIT routes |
| Totals | `routes.duration`, `routes.distanceMeters`, `routes.localizedValues.*` | |

### 1.4 SKU / pricing tier of a transit request: PARTIAL
- Compute Routes SKUs follow the same Essentials / Pro / Enterprise model. Search excerpts of https://developers.google.com/maps/documentation/routes/usage-and-billing and https://developers.google.com/maps/billing-and-pricing/sku-details/routes : the SKU is set by the request features used, "If you request any features from a higher-priced SKU, then your request is billed at the higher rate. You are only charged for one SKU per request." Travel mode, timing, alternative routes, polylines and location bias are **not** Pro triggers, so a plain TRANSIT (or WALK) request is **Compute Routes Essentials**.
- Essentials: 10,000 free events/month, then $5.00 per 1,000 up to 100,000 (PARTIAL). Pro free cap 5,000, Enterprise 1,000 (PARTIAL). Prices for Compute Routes Pro and Enterprise were not seen (recalled as $10 and $15 per 1,000: UNVERIFIED).
- Pro/Enterprise triggers named by the excerpts are traffic-aware routing preferences (DRIVE only). Two sources disagreed whether `TRAFFIC_AWARE` or only `TRAFFIC_AWARE_OPTIMAL` is Pro; irrelevant for WALK/TRANSIT.
- Whether the response field mask (as opposed to request options) can move a Routes request to a higher SKU: UNVERIFIED. The excerpts only listed request options as triggers; keep the transit mask limited to the fields in 1.3 and check Billing reports by SKU after the first calls.

### 1.5 Example request: Shinjuku Station to Senso-ji by transit
Coordinates are approximate (Shinjuku Station about 35.6909, 139.7003; Senso-ji about 35.7148, 139.7967); replace with `location` from Place Details. Not executed (no API key / host blocked), body built from VERIFIED proto field names.

```bash
curl -s -X POST 'https://routes.googleapis.com/directions/v2:computeRoutes' \
  -H 'Content-Type: application/json' \
  -H "X-Goog-Api-Key: $GOOGLE_MAPS_API_KEY" \
  -H 'X-Goog-FieldMask: routes.duration,routes.distanceMeters,routes.localizedValues,routes.travelAdvisory.transitFare,routes.legs.localizedValues,routes.legs.stepsOverview,routes.legs.steps.travelMode,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.transitDetails' \
  -d '{
    "origin":      { "location": { "latLng": { "latitude": 35.690921, "longitude": 139.700258 } } },
    "destination": { "location": { "latLng": { "latitude": 35.714765, "longitude": 139.796655 } } },
    "travelMode": "TRANSIT",
    "departureTime": "2026-12-08T01:00:00Z",
    "computeAlternativeRoutes": true,
    "transitPreferences": { "allowedTravelModes": ["SUBWAY", "TRAIN"], "routingPreference": "LESS_WALKING" },
    "languageCode": "en-US",
    "regionCode": "JP",
    "units": "METRIC"
  }'
```
Variants for the waypoints (all VERIFIED waypoint forms): `{"address": "Shinjuku Station, Tokyo, Japan"}`, `{"placeId": "<PLACE_ID>"}`, or a Plus Code string in `address`.
`2026-12-08T01:00:00Z` = 10:00 JST, inside the 100-day window.

Illustrative response SHAPE only (placeholders, not a captured response; field names from the proto):
```json
{
  "routes": [{
    "duration": "<seconds>s",
    "distanceMeters": 0,
    "localizedValues": { "distance": {"text": "..."}, "duration": {"text": "..."}, "transitFare": {"text": "..."} },
    "travelAdvisory": { "transitFare": { "currencyCode": "JPY", "units": "..." } },
    "legs": [{
      "steps": [
        { "travelMode": "WALK", "distanceMeters": 0, "staticDuration": "...s",
          "navigationInstruction": { "instructions": "..." },
          "polyline": { "encodedPolyline": "..." } },
        { "travelMode": "TRANSIT",
          "transitDetails": {
            "stopDetails": {
              "departureStop": { "name": "...", "location": { "latLng": { "latitude": 0, "longitude": 0 } } },
              "arrivalStop":   { "name": "...", "location": { "latLng": { "latitude": 0, "longitude": 0 } } },
              "departureTime": "...Z", "arrivalTime": "...Z" },
            "localizedValues": { "departureTime": { "time": {"text": "..."}, "timeZone": "Asia/Tokyo" },
                                 "arrivalTime":   { "time": {"text": "..."}, "timeZone": "Asia/Tokyo" } },
            "headsign": "...", "headway": "...s", "stopCount": 0, "tripShortText": "...",
            "transitLine": { "name": "...", "nameShort": "...", "color": "#rrggbb", "textColor": "#rrggbb",
                             "uri": "...", "iconUri": "...",
                             "agencies": [ { "name": "...", "uri": "...", "phoneNumber": "..." } ],
                             "vehicle": { "type": "SUBWAY", "name": {"text": "Subway"}, "iconUri": "...", "localIconUri": "..." } } } }
      ],
      "stepsOverview": { "multiModalSegments": [ { "stepStartIndex": 0, "stepEndIndex": 0, "travelMode": "WALK" } ] }
    }]
  }]
}
```
If Japan transit is unsupported you should instead see `{}` (empty `routes`); see section 9.

### 1.6 Walking request (supported mode; beta warning is mandatory in the UI)
```bash
curl -s -X POST 'https://routes.googleapis.com/directions/v2:computeRoutes' \
  -H 'Content-Type: application/json' -H "X-Goog-Api-Key: $GOOGLE_MAPS_API_KEY" \
  -H 'X-Goog-FieldMask: routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters' \
  -d '{ "origin": {"placeId": "<PLACE_ID_A>"}, "destination": {"placeId": "<PLACE_ID_B>"},
        "travelMode": "WALK", "languageCode": "en-US", "regionCode": "JP", "units": "METRIC" }'
```
Do not set `routingPreference` for WALK (request fails; VERIFIED).

### 1.7 What to do about transit in the app
- Primary: deep-link to Google Maps (section 3) with `travelmode=transit`; the Google Maps app does support Japanese rail (UNVERIFIED in practice, widely known; confirm on device).
- Possible partial substitute inside Google's stack: Places `transitStation` (line names/colours per station, platform stops) if populated for Japanese stations (section 8.3, UNVERIFIED for Japan).
- Not researched (outside the Google brief, UNVERIFIED): Japan-specific transit data sources such as NAVITIME API, Ekispert (Val Laboratory), ODPT / GTFS-JP open data. Worth a separate research task if in-app transit is a must.

---------------------------------------------------------------------------

## 2. Navigation SDK for Flutter (`google_navigation_flutter`)

### 2.1 Status (VERIFIED, pub.dev API + README + CHANGELOG)
- Latest **0.13.0, published 2026-11-13** (29 versions on pub.dev; eight releases between 2026-06-09 and 2026-11-13, 0.9.4 to 0.13.0). Publisher: mapsplatform.google.com (verified publisher per pub.dev page). Source: https://pub.dev/api/packages/google_navigation_flutter , https://pub.dev/packages/google_navigation_flutter , https://raw.githubusercontent.com/googlemaps/flutter-navigation-sdk/main/README.md
- README title "Google Navigation for Flutter (**Beta**)": "This package is in Beta until it reaches version 1.0 ... breaking changes may be introduced before 1.0."
- Breaking changes in recent releases (CHANGELOG): 0.11.0 (padding units), 0.12.0 (AGP 9.0.1+/Gradle 9.1+/compileSdk 36+, iOS SDK 11.3 requires iOS 17 + Xcode 26, API removals), 0.13.0 (`setDestinationsWithToken` signature). https://raw.githubusercontent.com/googlemaps/flutter-navigation-sdk/main/CHANGELOG.md
- Plugin license Apache-2.0 (LICENSE in the published archive), but README says it "is not governed by the Google Maps Platform Support ... SLA, or the Deprecation Policy (however, any Google Maps Platform services used by the library remain subject to the Google Maps Platform Terms of Service)".

### 2.2 Licensing / account requirements (VERIFIED, README)
- Needs a Google Cloud project. "If you are a **Mobility Services** developer, you must contact Sales"; otherwise follow the Navigation SDK cloud-setup doc (https://developers.google.com/maps/documentation/navigation/android-sdk/cloud-setup).
- API key restricted to "Navigation SDK", "Maps SDK for Android" and "Maps SDK for iOS" (README IMPORTANT note).
- App must show Google's terms dialog at runtime (`GoogleMapsNavigator.showTermsAndConditionsDialog`) and include Google's attributions/licensing text (README).
- EEA billing address: Google Maps Platform EEA Terms of Service apply from 2025-07-08, "Functionality varies by region" (README header).

### 2.3 Minimum platform versions (VERIFIED, README + pubspec + CHANGELOG)
- Flutter >= 3.44, Dart ^3.8. Android API 24+, compileSdk 36+, Kotlin 2.3.0+, AGP 9.0.1+, Gradle 9.1.0+, JDK 17+, Google Play services, core-library desugaring, native Navigation SDK for Android 8.1.0.
- iOS 17.0+, **Swift Package Manager only (CocoaPods unsupported)**, native Navigation SDK for iOS 11.3.0, Xcode 26, `NSMotionUsageDescription`, "App registers for location updates" background mode.

### 2.4 Travel modes
- Dart enum `NavigationTravelMode`: driving, cycling, walking, twoWheeler, taxi (VERIFIED, archive file `lib/src/types/navigation_destinations.dart`). No transit.
- Route-token flow (token from Routes API): "only `NavigationTravelMode.driving` and `NavigationTravelMode.twoWheeler` are supported" (VERIFIED, README + `DestinationsWithToken` doc). Per `route.proto` (VERIFIED), `Route.route_token` "is only available for requests that have set `ComputeRoutesRequest.routing_preference` to `TRAFFIC_AWARE` or `TRAFFIC_AWARE_OPTIMAL`", and `routing_preference` is only valid for DRIVE/TWO_WHEELER, so WALK and TRANSIT routes never yield a token: token-based navigation is a driving feature.
- Native SDK reference lists DRIVING, CYCLING, WALKING, TWO_WHEELER, TAXI (taxi marked experimental) (PARTIAL, https://developers.google.com/maps/documentation/navigation/android-sdk/reference/com/google/android/libraries/navigation/RoutingOptions.TravelMode). Navigation SDK overview says it supports "driving, walking, cycling, and two-wheel vehicles" (PARTIAL, https://developers.google.com/maps/documentation/navigation/android-sdk/overview). Whether walking guidance has equal quality/coverage: UNVERIFIED.
- Plugin docs include Android Auto and CarPlay guides (VERIFIED: `doc/android-auto.md`, `doc/carplay.md` in the archive).

### 2.5 Japan availability (PARTIAL)
- Navigation SDK coverage page has a Japan row (Android page https://developers.google.com/maps/documentation/navigation/android-sdk/coverage-nav-sdk). Search excerpts agree that Japan is covered for core driving navigation and listed for traffic/real-time disruptions, but not for two-wheeler/biking/speed limits; two excerpts disagreed on how the walking column reads, so **walking-navigation coverage in Japan is UNVERIFIED**. Large vehicle routing in Japan: Experimental.

### 2.6 Pricing model (PARTIAL)
- Single SKU "Navigation Request", Enterprise tier, billed **per destination** in a request (up to 25 destinations per request); first 1,000 destinations/month free; list tiers $25 / $20 / $15 / $8 / $2 per 1,000 starting after 1K / 100K / 500K / 1M / 5M. No separate charge for starting guidance or for reroutes. Sources (search excerpts): https://developers.google.com/maps/documentation/navigation/android-sdk/pricing , https://developers.google.com/maps/documentation/navigation/ios-sdk/pricing , https://mapsplatform.google.com/resources/blog/making-navigation-sdks-more-accessible-with-new-pricing/ , https://developers.google.com/maps/billing-and-pricing/pricing . Mobility Services contracts are priced differently.

### 2.7 Conclusion for a tourist app: NOT sensible
Reasons (each backed above):
1. No transit; a Japan trip is mostly trains plus walking. Routes API cannot supply a transit route in Japan and the SDK does not navigate transit anyway.
2. Token navigation supports only driving/two-wheeler; walking guidance via the SDK is an unverified path.
3. Beta (0.x) with breaking changes in 3 of the last 8 releases, and a very new toolchain floor (AGP 9, Gradle 9.1, Kotlin 2.3, iOS 17, SwiftPM only, Xcode 26) that will constrain every other plugin in the app.
4. Enterprise per-destination billing and a mandatory in-app Google terms dialog for a feature that a deep link to Google Maps already provides for free.
5. Use it only if you later add a rental-car/driving mode (then Android Auto/CarPlay support becomes relevant).
Recommendation: use `google_maps_flutter` for the map, Routes API `WALK` for in-app walking polylines (with the mandatory beta warning), and deep links for turn-by-turn and transit.

---------------------------------------------------------------------------

## 3. Deep links to hand off to the Google Maps app (and Apple Maps fallback)

Third-party plugin docs used as secondary evidence (written 2026-10 and citing Google/Apple pages): https://pub.dev/packages/map_launcher (v7.0.0, 2026-10-14; archive `doc/maps/google.md`, `doc/maps/apple.md`). Status of Google/Apple URL facts below is PARTIAL because I could not open Google's/Apple's own pages (search excerpts + that doc agree).

### 3.1 Google Maps URLs (cross-platform, **officially documented**, recommended by Google)
Docs: https://developers.google.com/maps/documentation/urls/get-started , quick reference https://developers.google.com/maps/documentation/urls/quick-reference
- Base: `https://www.google.com/maps/dir/?api=1&...`. `api=1` is required ("If api=1 is NOT present in the URL, all parameters are ignored"). URL max 2,048 characters. Commas must be encoded `%2C`.
- `origin`, `destination` (name, address or lat,lng); `origin_place_id`/`destination_place_id` (Google Place ID) **require** the matching `origin`/`destination` ("If you choose to specify a destination_place_id, you must also include a destination").
- `travelmode`: `driving`, `walking`, `bicycling`, `two-wheeler`, `transit`. Omitted origin = device location.
- `dir_action=navigate`: starts turn-by-turn only if the origin is the device location and device location is available, otherwise shows a route preview.
- `waypoints` (pipe-separated), `avoid` (`ferries`, `highways`, `tolls`).
- On Android/iOS the link opens the installed Google Maps app, otherwise the browser (PARTIAL). No API key needed.
```text
Transit : https://www.google.com/maps/dir/?api=1&origin=35.690921%2C139.700258&destination=Senso-ji+Temple+Tokyo&destination_place_id=<PLACE_ID>&travelmode=transit
Walking : https://www.google.com/maps/dir/?api=1&destination=35.714765%2C139.796655&destination_place_id=<PLACE_ID>&travelmode=walking&dir_action=navigate
Place   : https://www.google.com/maps/search/?api=1&query=Senso-ji+Temple&query_place_id=<PLACE_ID>
```
Dart builder (encodes for you):
```dart
Uri googleMapsDirections({
  String? origin, required String destination, String? destinationPlaceId,
  String mode = 'transit', bool navigate = false,
}) => Uri.https('www.google.com', '/maps/dir/', {
  'api': '1',
  if (origin != null) 'origin': origin,
  'destination': destination,
  if (destinationPlaceId != null) 'destination_place_id': destinationPlaceId,
  'travelmode': mode,
  if (navigate) 'dir_action': 'navigate',
});
// await launchUrl(googleMapsDirections(...), mode: LaunchMode.externalApplication);
```
Ready-made links from Places: the Place object can return `googleMapsUri` and `googleMapsLinks.{placeUri, directionsUri, writeAReviewUri, reviewsUri, photosUri}` (VERIFIED, place.proto). Per the proto, `directionsUri` "only populates the destination location and uses the default travel mode DRIVE", so for walking/transit build your own `dir/?api=1&travelmode=...` URL as above (whether you can append `travelmode` to `directionsUri` is UNVERIFIED). SKU tier of `googleMapsLinks`/`googleMapsUri`: UNVERIFIED (`googleMapsUri` is recalled as a Pro field).

### 3.2 iOS `comgooglemaps://` (officially documented)
Docs: https://developers.google.com/maps/documentation/urls/ios-urlscheme (also https://developers.google.com/maps/documentation/ios-sdk/urlscheme)
- `comgooglemaps://?saddr=<lat,lng|text, blank = current location>&daddr=<lat,lng|text>&directionsmode=<driving|transit|bicycling|walking>` (PARTIAL).
- Native scheme has no documented Place-ID fields, `dir_action` or `avoid` (PARTIAL via map_launcher doc). Google itself advises the universal https URL unless you need mobile-only features (PARTIAL).
- **`LSApplicationQueriesSchemes` requirement**: add `comgooglemaps` to Info.plist only if you call `canOpenURL`/`canLaunchUrl`; otherwise it returns false. VERIFIED mechanism: url_launcher README "Add any URL schemes passed to `canLaunchUrl` as `LSApplicationQueriesSchemes` entries in your Info.plist file, otherwise it will return false." (https://pub.dev/packages/url_launcher , archive README) and map_launcher README shows the `comgooglemaps` entry (https://pub.dev/packages/map_launcher). Opening an https link with `launchUrl` needs no plist entry.
```xml
<key>LSApplicationQueriesSchemes</key>
<array><string>comgooglemaps</string></array>
```
```text
comgooglemaps://?saddr=&daddr=35.714765,139.796655&directionsmode=transit
```

### 3.3 Android intents (officially documented)
Docs: https://developers.google.com/maps/documentation/urls/android-intents (mirror https://developer.android.com/guide/components/google-maps-intents)
- Turn-by-turn: `google.navigation:q=<lat,lng or address>&mode=<d|b|l|w>&avoid=<t|h|f combos>`; `d` driving (default), `b` bicycling, `l` two-wheeler, `w` walking. **There is no transit mode** and origin is always the current location. Target `com.google.android.apps.maps` via `setPackage`. No `?` after the colon. (PARTIAL: search excerpt + map_launcher doc.)
- Map/search: `geo:lat,lng?z=15`, `geo:0,0?q=lat,lng(Label)` (PARTIAL).
- Android 11+ package visibility: `canLaunchUrl` returns false unless the scheme is declared in `<queries>`; url_launcher advises calling `launchUrl` and handling failure instead (VERIFIED, url_launcher README).
```xml
<queries>
  <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="google.navigation"/></intent>
  <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="geo"/></intent>
  <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="https"/></intent>
</queries>
```
```text
google.navigation:q=35.714765,139.796655&mode=w
```

### 3.4 Apple Maps fallback (Apple-documented; Apple pages seen only via search excerpts and map_launcher doc: PARTIAL)
- Legacy Map Links (archived 2017 reference, still works): `https://maps.apple.com/?saddr=<addr or lat,lng>&daddr=<addr or lat,lng>&dirflg=<d|w|r>`; `d` car, `w` walking, `r` public transit; only `daddr` required, omitted `saddr` = current location. https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html
- Unified Maps URLs (iOS 18.4+, macOS 15.4+): `https://maps.apple.com/directions?source=...&destination=...&mode=<driving|walking|transit|cycling>` plus `transit-preferences=bus,subway,commuter,ferry`, `avoid`, repeated `waypoint`. https://developer.apple.com/documentation/mapkit/unified-map-urls . Apple Place IDs are not Google Place IDs.
- **`maps://`**: neither Apple reference defines a separate `maps://` contract (per map_launcher doc). Prefer https `maps.apple.com`. `maps://` itself is UNVERIFIED as documented.
- Apple's "default navigation app" mechanism (`geo-navigation://`) is documented for EU iOS 18.4+ and Japan iOS 26.2+ (PARTIAL via map_launcher doc citing https://developer.apple.com/documentation/mapkit/preparing-your-app-to-be-the-default-navigation-app); eligibility of visiting tourists is UNVERIFIED; not recommended.
- Apple Maps transit coverage in Japan: not checked (UNVERIFIED).
```text
https://maps.apple.com/?daddr=35.714765,139.796655&dirflg=r
https://maps.apple.com/directions?destination=35.714765,139.796655&mode=transit
```

### 3.5 Which are officially documented
| Mechanism | Official? | Source |
|---|---|---|
| Google Maps URLs `https://www.google.com/maps/dir/?api=1` | Yes (recommended) | https://developers.google.com/maps/documentation/urls/get-started |
| `comgooglemaps://` | Yes | https://developers.google.com/maps/documentation/urls/ios-urlscheme |
| Android `google.navigation:` / `geo:` | Yes | https://developers.google.com/maps/documentation/urls/android-intents |
| Apple `maps.apple.com` legacy + unified | Yes (Apple) | links in 3.4 |
| `maps://` | Not found in current Apple references | UNVERIFIED |
| Deep link to Google Maps offline-download screen | None found | section 7 |

Recommended flow: try the https Maps URL (works for transit and walking on both platforms and opens the Google Maps app when installed); on iOS if Google Maps is absent fall back to Apple `https://maps.apple.com/...dirflg=r`; use `google.navigation:` only for Android walking turn-by-turn if you want to skip the preview screen.

---------------------------------------------------------------------------

## 4. Places API (New)

Base host `https://places.googleapis.com`. All request shapes below are VERIFIED from https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/places/v1/places_service.proto and place.proto.

### 4.1 Endpoints
| Operation | HTTP | Notes |
|---|---|---|
| Text Search | `POST /v1/places:searchText` | `textQuery` required, `languageCode`, `regionCode`, `locationBias` (circle or rectangle) or `locationRestriction` (rectangle only), `includedType`, `rankPreference`, `maxResultCount` 1..20 (default 20) |
| Autocomplete | `POST /v1/places:autocomplete` | `input` required, `sessionToken`, `locationBias`/`locationRestriction` (circle or rectangle), `includedPrimaryTypes` (<=5), `includedRegionCodes` (<=15 CLDR codes), `languageCode` (default en-US), `regionCode`, `origin`, `inputOffset`. **No field mask needed.** |
| Place Details | `GET /v1/places/{placeId}` | query: `languageCode`, `regionCode`, `sessionToken` |
| Nearby Search | `POST /v1/places:searchNearby` | `locationRestriction.circle` **required**, `includedTypes`/`excludedTypes` (<=50 from Table A), `includedPrimaryTypes`, `rankPreference` (`DISTANCE`/`POPULARITY`), `maxResultCount` 1..20 |
| Photo media | `GET /v1/places/{id}/photos/{ref}/media` | `maxWidthPx`/`maxHeightPx` 1..4800 (at least one), `skipHttpRedirect=true` returns JSON with a "short-lived" `photoUri` |

- Field-mask rule (VERIFIED, proto header comment): "every request (except for Autocomplete and GetPhotoMedia requests) requires a field mask set outside of the request proto (`all/*`, is not assumed). The field mask can be set via the HTTP header `X-Goog-FieldMask`." Search responses wrap results in `places[]`, so masks are `places.id,places.displayName,...`; Place Details returns the Place directly, so masks are `id,displayName,...`.
- Text Search paging: proto snapshot shows only `maxResultCount` (max 20). Paging parameters in the live REST docs: UNVERIFIED.
- Limits seen in the proto: a Place returns at most 10 `photos` and at most 5 `reviews`.

### 4.2 Session tokens (VERIFIED, proto comments)
- `sessionToken`: URL/filename-safe base64, max 36 ASCII chars; UUID v4 recommended. The session "begins when the user starts typing a query, and concludes when they select a place and a call to Place Details or Address Validation is made." All requests in a session must use credentials from the same Cloud project. A token is single-use: "If the `session_token` parameter is omitted, or if you reuse a session token, the session is charged as if no session token was provided (each request is billed separately)." Pass the same token on the final Place Details call.
- Autocomplete response: `suggestions[].placePrediction.{place, placeId, text.text, structuredFormat.mainText.text / secondaryText.text, types, distanceMeters}`. Text "may be in mixed languages if the request `input` and `language_code` are in different languages".

### 4.3 Japanese AND English names/addresses
- `languageCode`: "Place details will be displayed with the preferred language if available. If the language code is unspecified or unrecognized, place details of any language may be returned, with a preference for English if such details exist." (VERIFIED). `regionCode`: CLDR two-letter code "used to display the place details, like region-specific place name ... can affect results based on applicable law"; 3-digit codes unsupported (VERIFIED). Use `regionCode: "JP"`.
- A Place response carries **one** language: `displayName` is `{text, languageCode}`; each `addressComponents[]` has its own `languageCode`; `formattedAddress`, `shortFormattedAddress`, `postalAddress` are single-language (VERIFIED structure). **To get both, make two calls** (`languageCode=ja` then `en`; also `ja-Latn` for romanised, PARTIAL). The "only one language per response" conclusion is an inference from the schema, UNVERIFIED that no multi-language option exists in the live docs.
- Japan address ordering: with `ja` addresses are large-to-small (prefecture first); with `ja-Latn` or `en` small-to-large (PARTIAL, search excerpt of https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places).
- Language list: https://developers.google.com/maps/faq#languagesupport (referenced in the proto; not opened).

### 4.4 Example requests (copy-paste; replace `$KEY`, `<PLACE_ID>`)
Text Search (Japanese query, Japanese results, biased to Asakusa):
```bash
curl -s -X POST 'https://places.googleapis.com/v1/places:searchText' \
 -H 'Content-Type: application/json' -H "X-Goog-Api-Key: $KEY" \
 -H 'X-Goog-FieldMask: places.id,places.displayName,places.formattedAddress,places.location,places.primaryType' \
 -d '{ "textQuery": "浅草寺", "languageCode": "ja", "regionCode": "JP",
       "locationBias": { "circle": { "center": {"latitude": 35.7148, "longitude": 139.7967}, "radiusMeters": 5000.0 } },
       "maxResultCount": 10 }'
```
Same place in English: change to `"textQuery": "Senso-ji", "languageCode": "en"`.

Autocomplete with session token:
```bash
curl -s -X POST 'https://places.googleapis.com/v1/places:autocomplete' \
 -H 'Content-Type: application/json' -H "X-Goog-Api-Key: $KEY" \
 -d '{ "input": "shinjuku sta", "sessionToken": "3f6c1e0a-6e1f-4b7a-9d0e-2a5c8e1b7f10",
       "languageCode": "en", "regionCode": "JP", "includedRegionCodes": ["jp"],
       "locationBias": { "circle": { "center": {"latitude": 35.6896, "longitude": 139.7006}, "radiusMeters": 20000.0 } },
       "origin": {"latitude": 35.6896, "longitude": 139.7006} }'
```
Place Details (Japanese, taxi-card fields) using the same session token:
```bash
curl -s "https://places.googleapis.com/v1/places/<PLACE_ID>?languageCode=ja&regionCode=JP&sessionToken=3f6c1e0a-6e1f-4b7a-9d0e-2a5c8e1b7f10" \
 -H "X-Goog-Api-Key: $KEY" \
 -H 'X-Goog-FieldMask: id,displayName,formattedAddress,postalAddress,addressComponents,plusCode,location,googleMapsUri'
```
Nearby Search:
```bash
curl -s -X POST 'https://places.googleapis.com/v1/places:searchNearby' \
 -H 'Content-Type: application/json' -H "X-Goog-Api-Key: $KEY" \
 -H 'X-Goog-FieldMask: places.id,places.displayName,places.location' \
 -d '{ "includedTypes": ["restaurant"], "maxResultCount": 10, "rankPreference": "DISTANCE",
       "languageCode": "en", "regionCode": "JP",
       "locationRestriction": { "circle": { "center": {"latitude": 35.7148, "longitude": 139.7967}, "radiusMeters": 800.0 } } }'
```
Photo (JSON with temporary URL):
```bash
curl -s "https://places.googleapis.com/v1/places/<PLACE_ID>/photos/<PHOTO_REF>/media?maxWidthPx=800&skipHttpRedirect=true" -H "X-Goog-Api-Key: $KEY"
```
Photos: `photos.name` comes from Place Details/Search (up to 10); results must carry `authorAttributions` display (section 5).

### 4.5 Which fields push a request into which SKU tier
- Rule (PARTIAL, search excerpt of https://developers.google.com/maps/documentation/places/web-service/usage-and-billing and https://developers.google.com/maps/billing-and-pricing/sku-details/places): "When you specify a field mask, the request is billed at the highest SKU applicable to the requested fields." So one Enterprise field (e.g. `rating`) bills the whole request as Enterprise.
- Tier names for Places: Essentials (IDs Only), Essentials, Pro, Enterprise, Enterprise + Atmosphere (PARTIAL).
- Search excerpt facts (PARTIAL):
  - IDs-Only SKUs: ID/resource name/photo references/attributions; Place Details Essentials (IDs Only) and Text Search Essentials (IDs Only) are free and unlimited.
  - Text Search / Nearby **Pro**: `places.displayName`, `places.formattedAddress`, `places.location`, `places.photos`, `businessStatus`, and similar.
  - Text Search **Enterprise**: `rating`, `priceLevel`, `websiteUri`, opening hours, phone numbers.
  - **Enterprise + Atmosphere**: reviews, review summaries, dine-in/serves-* attributes.
  - `addressDescriptor`-only masks: Place Details Essentials, but Text Search Pro.
- Recalled mapping for **Place Details**, UNVERIFIED (confirm against https://developers.google.com/maps/documentation/places/web-service/data-fields): Essentials = `addressComponents, formattedAddress, location, plusCode, postalAddress, shortFormattedAddress, types, viewport, adrFormatAddress`; Pro = `displayName, primaryType, googleMapsUri, businessStatus, utcOffsetMinutes, subDestinations, containingPlaces, accessibilityOptions, iconMaskBaseUri`; Enterprise = phone numbers, `rating`, `userRatingCount`, `priceLevel`, `regularOpeningHours`, `websiteUri`; Enterprise + Atmosphere = `reviews`, `editorialSummary`, service attributes. Note the practical consequence: in Place Details, asking for `displayName` moves you from Essentials to Pro; asking for the phone number moves you to Enterprise.
- Expected tiers for this app's calls (UNVERIFIED expectation, check in billing reports after first use):
  - Autocomplete (with session token): free (see 4.6); final Place Details `id,displayName,formattedAddress,location` = Pro.
  - Saved-place refresh `id,location` = Essentials; refresh place ID only `id` = IDs Only (free).
  - Taxi card incl. phone (`nationalPhoneNumber`) = Enterprise.

### 4.6 Current pricing tiers and free usage (PARTIAL; all USD, pay-as-you-go list prices, global accounts)
- Since **2025-03-01** Google groups core SKUs into **Essentials, Pro, Enterprise** and "replaced the USD $200 monthly credit with free monthly calls per SKU" (search excerpt of https://mapsplatform.google.com/pricing/ ; third-party confirmations: https://www.woosmap.com/blog/google-maps-api-pricing-breakdown , https://cloudfresh.com/en/blog/google-maps-platform-changes-2025/ , https://www.geoapify.com/is-google-maps-api-free/). So **the flat $200 credit no longer exists**. The Dec 2024 announcement https://9to5google.com/2024/12/09/google-maps-platform-usage-limits/ framed it as "up to $3,250 worth of free usage"; the implemented model is per-SKU caps.
- **Free usage per SKU per month**: Essentials 10,000 events (Map Tiles API is the exception at 100,000), Pro 5,000, Enterprise 1,000. Caps are per SKU, do not pool across APIs, reset monthly; above the cap billed per 1,000 events with volume tiers (PARTIAL). Pricing page title now reads "Subscriptions and Pay as you go" (subscription plans exist; not examined).
- Unit prices seen (first paid tier, per 1,000, PARTIAL, from https://developers.google.com/maps/billing-and-pricing/pricing search excerpts):
  | SKU | Free/month | First tier price |
  |---|---|---|
  | Place Details Essentials (IDs Only), Text Search Essentials (IDs Only) | unlimited | $0 |
  | Autocomplete Session Usage | unlimited | $0 |
  | Autocomplete Requests (non-session use) | 10,000 | $2.83 (older table; **a newer table on the same page omitted this SKU, so current status UNVERIFIED**) |
  | Place Details Essentials | 10,000 | $5.00 |
  | Place Details Pro | 5,000 | $17.00 |
  | Text Search Pro | 5,000 | $32.00 |
  | Nearby Search Pro | 5,000 | $32.00 (down to $2.40 at the 5M+ tier) |
  | Compute Routes Essentials (WALK/TRANSIT plain) | 10,000 | $5.00 (to 100k) |
  | Dynamic Maps (maps loaded with a Map ID) | 10,000 | $7.00 then $5.60, $4.20, $2.10, $0.53 |
  | Navigation Request | 1,000 | $25 then $20, $15, $8, $2 |
  Not seen (do not budget from this file): Place Details Enterprise / Enterprise + Atmosphere, Text Search Enterprise tiers, Compute Routes Pro/Enterprise, Place Photos. Recalled but UNVERIFIED: Place Details Enterprise $20 / Ent.+Atmos. $25, Text Search Enterprise $35 / Ent.+Atmos. $40, Compute Routes Pro $10 / Enterprise $15.
- India-billed accounts have different caps/prices (PARTIAL), EEA billing addresses follow EEA terms (VERIFIED in Navigation README header). Neither affects the list above unless the billing account is there.
- Budgeting note: a single user's trip (hundreds of calls/month) sits far inside the free caps of every SKU above; terms and attribution matter more than cost.

### 4.7 Maps SDK for Android / iOS pricing (mobile native dynamic maps)
- Your belief is **mostly confirmed (PARTIAL)**: search excerpts of Google's pricing list and https://developers.google.com/maps/documentation/ios-sdk/usage-and-billing say Maps SDK for Android/iOS map loads are **free and unlimited**.
- **Important caveat (PARTIAL, could not re-verify after search budget ran out):** the SKU definition counts a native map load as the free "Maps SDK" only when the map is *not loaded with a map ID*; a native map created with a **Map ID** is billed as **Dynamic Maps** (10,000 free/month, then $7.00 per 1,000). A Google Cloud blog from earlier years (https://cloud.google.com/blog/products/maps-platform/meet-next-generation-mobile-optimized-maps) said Dynamic Maps with Map IDs on mobile fall under normal volume pricing. Consequence: using advanced markers or cloud styling (both need a Map ID) turns a free map into a metered one, still within the 10,000 free loads/month for a personal app.

---------------------------------------------------------------------------

## 5. Terms and caching: what a "saved places" feature may store

Quotes come from search-tool excerpts of the live pages (PARTIAL: wording could differ slightly from the page; re-read before shipping).

### 5.1 Policy text
1. Place IDs: "The place ID, used to uniquely identify a place, is exempt from the caching restrictions. You can therefore store place ID values indefinitely." https://developers.google.com/maps/documentation/places/web-service/policies
2. Place ID freshness: "Google recommends refreshing place IDs if they are more than 12 months old." https://developers.google.com/maps/documentation/places/web-service/place-id (an obsolete ID can be re-resolved; Place Details with only `id` is an IDs-Only call: free per 4.6).
3. Lat/lng: the policies page says you "can temporarily cache latitude ... and longitude ... values for up to 30 consecutive calendar days, after which you must delete the cached coordinates", and lists Places API, Places UI Kit and Navigation SDK under that exception. https://developers.google.com/maps/documentation/places/web-service/policies . Terms wording: "Customer may temporarily cache latitude and longitude values from the Places API for up to 30 consecutive calendar days." (EEA Service Specific Terms https://cloud.google.com/terms/maps-platform/eea/maps-service-terms ; same rule in section 5.4 of the archived 2024 non-EEA terms https://cloud.google.com/maps-platform/terms/maps-service-terms/index-20240515 ; current non-EEA terms https://cloud.google.com/maps-platform/terms/maps-service-terms).
4. Everything else: "Content pre-fetching, caching, or storage is generally restricted, with the exception of place IDs, which can be stored indefinitely." https://developers.google.com/maps/documentation/geocoding/policies ; "you must not pre-fetch, index, store, or cache any Content except under the limited conditions stated in the Terms" https://developers.google.com/maps/optimize-web-services ; Terms: Google ID values (including `place_id` from Places, Directions, Routes) may be cached "in accordance with its Documentation" https://cloud.google.com/maps-platform/terms/maps-service-terms
5. Display with a map: "Places API results displayed on a map must be shown on a Google Map", with Google logo and third-party attributions where applicable. Without a map: show the Google logo ("Google Maps" text where space is limited, not localised or re-capitalised) and attributions. Attribution "must never be removed, hidden, obscured, or modified." https://developers.google.com/maps/documentation/places/web-service/policies
6. Third-party attributions: the Place `attributions` field is "A set of data provider that must be shown with this result" (VERIFIED, place.proto). Photos: "if the returned photo element includes a value in the authorAttributions field, you must include the additional attribution in your application wherever you display the image" (PARTIAL, https://developers.google.com/maps/documentation/places/web-service/place-photos ; `Photo.author_attributions` field VERIFIED in photo.proto). Thumbnails may omit author text only if a larger view shows it (PARTIAL).
7. Map tiles / offline: Map Tiles API policies list offline use among prohibited uses (PARTIAL, https://developers.google.com/maps/documentation/tile/policies). Terms bar bulk-downloading Google Maps tiles (PARTIAL via a Cesium forum quote of the Service Specific Terms, https://community.cesium.com/t/saving-google-map-data/31228).

### 5.2 Consequence for a saved-places feature
- You **may** persist indefinitely: the `place_id`, plus everything that is the user's own data (their label, notes, tags, day/order in the itinerary, visited flag, photos they took, their own custom pin if they dropped one).
- You **may** cache lat/lng returned by Places for **at most 30 consecutive calendar days**, then must delete it. Typical saving of places weeks before the trip therefore needs a re-fetch of `location` within 30 days of use.
- You should **not** persist other Google fields (name, address, phone, hours, rating, photos, reviews, Routes polylines/durations/transit details). Conservative reading: in-memory/session cache only. Whether short-lived caching of those non-coordinate fields is tolerated: UNVERIFIED (the current terms enumerate exceptions rather than allowing a general performance cache).
- Gray area UNVERIFIED: a user explicitly "saving" a copy of the displayed name/address. Treat it as cached Google content unless Google confirms otherwise.
- Display: Places-sourced text (including a taxi card or a plain list) shown without a Google map needs the Google logo/attribution; if shown on a map it must be a Google map (so no MapLibre/OSM map for Places pins).

### 5.3 Recommended pattern
```text
saved_place (persist forever):  id, google_place_id, user_title, notes, tags, day_index, sort_order,
                               user_pin_lat/lng (only if the user dropped it), created_at, place_id_checked_at
google_cache (volatile):       google_place_id, location_lat/lng, fetched_at   -> purge when fetched_at > 30 days (hard stop at 29)
                               (optionally the other display fields, in memory only)
On app open (online): for each visible saved place -> Place Details (languageCode=device/ja/en as needed,
                      minimal field mask) -> refresh cache; if NOT_FOUND -> re-search by user_title + user_pin.
Monthly job: place IDs older than 12 months -> Place Details with FieldMask `id` only (IDs Only, free) and replace the ID if it changed.
Offline/at-trip fallback when cache is purged and no data: show user_title/notes + button "Open in Google Maps" using
query_place_id URL (works in the Google Maps app, including its own offline areas).
Do not store Routes results; store waypoints (place IDs) and recompute.
```
Also purge the volatile Google cache on logout/account deletion.

---------------------------------------------------------------------------

## 6. google_maps_flutter (+ `_android`, `_ios*`)

### 6.1 Versions and platform floor (VERIFIED: pub.dev API + published pubspecs/READMEs)
Sources: https://pub.dev/api/packages/google_maps_flutter , https://pub.dev/api/packages/google_maps_flutter_android , https://pub.dev/api/packages/google_maps_flutter_ios_sdk9 , https://pub.dev/api/packages/google_maps_flutter_ios_sdk10 , https://pub.dev/api/packages/google_maps_flutter_ios , https://pub.dev/api/packages/google_maps_flutter_platform_interface ; README https://pub.dev/packages/google_maps_flutter ; repo https://github.com/flutter/packages/tree/main/packages/google_maps_flutter

| Package | Latest | Published | Constraint |
|---|---|---|---|
| `google_maps_flutter` | **2.20.0** | 2026-11-30 | Dart ^3.13.0, Flutter >=3.47.0 |
| `google_maps_flutter_android` | 2.21.0 | 2026-09-29 | Dart ^3.12.0, Flutter >=3.44.0; minSdk 24; play-services-maps 20.0.0; android-maps-utils 4.1.0 |
| `google_maps_flutter_ios_sdk9` (default iOS impl since 2.20.0) | 2.19.1 | 2026-11-30 | iOS 15.0; Google Maps iOS SDK 9.2.x (SPM `9.2.0..<10.0.0`, CocoaPods `~> 9.2`); Dart ^3.12 |
| `google_maps_flutter_ios_sdk10` (opt-in) | 2.19.0 | 2026-09-24 | iOS 16+; Google Maps iOS SDK 10 |
| `google_maps_flutter_ios` (legacy) | 2.18.7 | 2026-10-14 | "does not receive new features" |
| `google_maps_flutter_platform_interface` | 2.18.0 | 2026-11-12 | Dart ^3.12.0 |

- Support table in the README: "Android SDK 24+ | iOS 15+". iOS choice: "SDK 10.x (iOS 16+)" or "SDK 9.x (iOS 15+) [default]". To use SDK 10 add `google_maps_flutter_ios_sdk10` to pubspec (its README: "it will automatically replace the default implementation").
- Current Flutter stable (VERIFIED, https://storage.googleapis.com/flutter_infra_release/releases/releases_linux.json): **3.50.1** (2026-11-20, Dart 3.14.0), so the >=3.47 floor is met. 2.20.0 was released one day ago; consider pinning `2.19.0` if you hit a regression.
- Navigation plugin and maps plugin in one app: both require Flutter >= 3.44 / 3.47.

### 6.2 Feature support (VERIFIED from `google_map.dart`, `cluster_manager.dart`, `bitmap.dart`, READMEs, CHANGELOGs in the published archives)
- **Marker clustering**: `GoogleMap(clusterManagers: {ClusterManager(clusterManagerId: ..., onClusterTap: (Cluster c) {...})})` and `Marker(clusterManagerId: ...)`. `Cluster` exposes `position`, `bounds`, `markerIds`, `count`. The constructor has no styling/algorithm knobs (cluster icon look is not customisable through this API). Android uses android-maps-utils and ships an advanced-marker cluster renderer; iOS uses google-maps-ios-utils. CHANGELOG: "Adds clustering support" in `google_maps_flutter` 2.9.0 (Android impl 2.8.0, platform interface 2.6.0); Android 2.19.3 batches clustered add/remove, 2.19.6 fixes cluster info-window taps.
- **Advanced markers**: `GoogleMap(mapId: 'MY_MAP_ID', markerType: GoogleMapMarkerType.advancedMarker)` with `AdvancedMarker`; README: "Map ID is required in order to use Advanced Markers". CHANGELOG: `google_maps_flutter` 2.15.0 (platform interface 2.13.0, Android impl 2.19.0, iOS impl `_ios_sdk9` 2.18.0). README warning: "On iOS, using a PinConfig may result in the marker not showing" (https://issuetracker.google.com/issues/370536110); use an asset/bytes bitmap on iOS. `isAdvancedMarkersAvailable({required int mapId})` exists in the platform interface (returns whether advanced markers can be used with that map).
- **`style`**: `final String? style;` "The style for the map ... Set to null to clear ... generated using the map style tool https://mapstyle.withgoogle.com/". Errors surface via `GoogleMapController.getStyleError()`. Whether a JSON `style` is honoured when a `mapId` is set: UNVERIFIED (Google docs treat JSON styling and cloud styling as alternatives; test, and prefer one).
- **Basics**: `GoogleMap(initialCameraPosition:, onMapCreated: (GoogleMapController c) {...}, myLocationEnabled: true, myLocationButtonEnabled: true, markers:, polylines:, clusterManagers:, mapType:, padding:, liteModeEnabled:, trafficEnabled:, zoomControlsEnabled:, onTap:, onPointOfInterestTap: (2.19.0+))`. `GoogleMap` must sit in a bounded-size widget. `myLocationEnabled` needs `ACCESS_FINE_LOCATION`/`ACCESS_COARSE_LOCATION` (+ runtime permission, otherwise it "will fail silently") on Android and `NSLocationWhenInUseUsageDescription` on iOS (doc comment in `google_map.dart`).
- **Custom bitmaps**: `BitmapDescriptor.bytes(Uint8List png, {double? imagePixelRatio, double? width, double? height, MapBitmapScaling bitmapScaling = MapBitmapScaling.auto})` and `BitmapDescriptor.asset(ImageConfiguration, 'assets/..', {width, height, imagePixelRatio, bitmapScaling})`. Doc text: `MapBitmapScaling.auto` "automatically upscales and downscales the image to match the device's pixel ratio or the specified dimensions"; `MapBitmapScaling.none` "disables automatic scaling, which is useful when performance is a concern or if the asset is already scaled appropriately" and "can be used ... to increase performance with a large numbers of markers"; if `width` or `height` is set, `imagePixelRatio` is ignored; for sharpest rendering set `imagePixelRatio` to `MediaQuery.devicePixelRatioOf(context)`.
- Android display mode: Texture Layer Hybrid Composition is the default and recommended (`useAndroidViewSurface = false`); `GoogleMapsFlutterAndroid.warmup()` can pre-warm the SDK to avoid first-map jank (VERIFIED, Android README).

Performance tips (my recommendations derived from the verified API docs, not Google quotes):
- Render each distinct marker icon once (per category/colour), keep the `BitmapDescriptor` in a map/cache and reuse it; never regenerate bitmaps in `build`.
- Pre-scale PNGs to the exact device pixel size and use `MapBitmapScaling.none` for large marker counts; otherwise give `width`/`height` in logical pixels.
- Use `ClusterManager` once you have more than a few dozen pins; keep the `markers` set stable (identical `MarkerId`s) so only diffs are sent to the platform side.
- Avoid `AdvancedMarker`/Map ID unless you need it (billing + iOS PinConfig issue).

```dart
final controller = Completer<GoogleMapController>();
const clusterId = ClusterManagerId('saved');

GoogleMap(
  initialCameraPosition: const CameraPosition(target: LatLng(35.6812, 139.7671), zoom: 11),
  onMapCreated: controller.complete,
  myLocationEnabled: true,
  style: mapStyleJson,                       // optional; see Map ID caveat
  clusterManagers: {
    ClusterManager(clusterManagerId: clusterId, onClusterTap: (c) async {
      (await controller.future).animateCamera(CameraUpdate.newLatLngBounds(c.bounds, 64));
    }),
  },
  markers: {
    for (final p in places)
      Marker(markerId: MarkerId(p.id), position: p.latLng, clusterManagerId: clusterId,
             icon: iconCache[p.category]!,   // BitmapDescriptor.bytes(..., imagePixelRatio: dpr)
             infoWindow: InfoWindow(title: p.title)),
  },
)
```

### 6.3 API keys per platform
- **Android** (VERIFIED, `google_maps_flutter_android` README): `android/app/src/main/AndroidManifest.xml`
```xml
<application ...>
  <meta-data android:name="com.google.android.geo.API_KEY" android:value="YOUR KEY HERE"/>
</application>
```
- **iOS** (VERIFIED, `google_maps_flutter_ios_sdk9` README): `ios/Runner/AppDelegate.swift`
```swift
import UIKit
import Flutter
import GoogleMaps

@UIApplicationMain
@objc class AppDelegate: FlutterAppDelegate {
  override func application(_ application: UIApplication,
      didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    GMSServices.provideAPIKey("YOUR KEY HERE")
    GeneratedPluginRegistrant.register(with: self)
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
```
- Enable in Cloud Console: "Maps SDK for Android" and "Maps SDK for iOS" (README of `google_maps_flutter`, VERIFIED). Load keys from the Secrets Gradle Plugin / xcconfig instead of committing them (the navigation README recommends the Secrets Gradle Plugin; PARTIAL pointer to https://developers.google.com/maps/documentation/android-sdk/secrets-gradle-plugin).

### 6.4 Recommended key restrictions
- VERIFIED (Navigation README, same advice applies): "Apply API restrictions ... to limit usage to the SDKs you use ... for enhanced security and cost management" (https://developers.google.com/maps/api-security-best-practices#api-restriction , linked from https://raw.githubusercontent.com/googlemaps/flutter-navigation-sdk/main/README.md).
- UNVERIFIED (recalled, Google's API-security page was not readable): 
  - Android SDK key: application restriction "Android apps" = package name + **SHA-1 of every signing cert** (debug, upload key, and the Play App Signing key from Play Console), API restriction = Maps SDK for Android.
  - iOS SDK key: "iOS apps" = bundle identifier, API restriction = Maps SDK for iOS.
  - Use **separate keys** for Android SDK, iOS SDK and for REST calls (Places/Routes). A REST key embedded in the app can be extracted; best is to proxy Places/Routes through your own backend/edge function and restrict that key by API (and by server IP if possible). Add daily quota caps and budget alerts in Cloud Console.

### 6.5 Does the plugin require a Map ID for any feature?
- **Yes, for advanced markers** (VERIFIED README) and **for cloud-based map styling** (`mapId` = "Identifier that's associated with a specific cloud-based map style", VERIFIED doc comment). `colorScheme` is web only.
- Not needed for: JSON `style`, ClusterManager with normal `Marker`s, custom bitmaps, polylines, `myLocationEnabled`, tile overlays.
- Billing side effect of using a Map ID: section 4.7 (PARTIAL).

---------------------------------------------------------------------------

## 7. Offline

- **Third-party apps: no.** The Flutter plugin API has no offline region/tile-cache API (VERIFIED by reading the `GoogleMap` and platform-interface API; `TileOverlay` is only for your own tiles). Google's terms prohibit pre-fetching/caching/bulk-downloading map content: "Customer will not cache Google Maps Content except as expressly permitted under the Maps Service Specific Terms" and the Map Tiles API policy lists offline use as not allowed (PARTIAL, https://cloud.google.com/maps-platform/terms , https://developers.google.com/maps/documentation/tile/policies , https://developers.google.com/maps/optimize-web-services). I could not find a statement specific to Maps SDK for Android/iOS (UNVERIFIED), but nothing suggests an exception.
- **Workaround for travellers: Google Maps app "Download areas & navigate offline".** https://support.google.com/maps/answer/6291838 (PARTIAL):
  - Flow: profile picture > Offline maps > "Select your own map" > adjust > Download.
  - **Offline directions are driving only**: "transit, bicycling, or walking directions are unavailable" offline; offline driving has no live traffic or alternates. (Matters here: a walking/train trip gets no offline routing at all.)
  - Some countries/regions cannot be downloaded ("contractual limitations, language support, address formats, or other reasons"). **Japan**: older forum posts report it unavailable, 2026 travel guides say downloads work (https://real-japan-guide.com/how-to-navigate-japan-with-google-maps/ , https://novesim.com/google-maps-in-japan/) but that is anecdotal. UNVERIFIED: test on a phone before promising it.
  - Downloaded areas expire/need updating (help page mentions auto-update when about to expire on Wi-Fi), so tell travellers to download shortly before departure and refresh while on hotel Wi-Fi.
- **Deep link to the offline-download screen: none found.** Searches returned only the directions/search/place URL formats; neither the Maps URLs guide, `comgooglemaps://` nor the Android intents docs list an offline action (UNVERIFIED negative). Provide in-app instructions with screenshots ("Google Maps > profile > Offline maps > Select your own map") and a button that just opens Google Maps (`https://www.google.com/maps` or the `comgooglemaps://` scheme).
- Other traveller aids that stay within the rules: user's own notes/screenshots of routes; Google Maps saved lists that the traveller keeps in their own Google account (UNVERIFIED availability offline); a non-Google offline basemap (OSM-based, MapLibre) for an offline pin view, but Places data must not be drawn on it (section 5.2) (UNVERIFIED licensing details, not researched).

---------------------------------------------------------------------------

## 8. Japan-specific quirks

### 8.1 Japanese name/address for a "show this to the taxi driver" card
- Call Place Details with `languageCode=ja&regionCode=JP` (VERIFIED parameters) and a field mask such as `id,displayName,formattedAddress,postalAddress,addressComponents,plusCode,location` (add `nationalPhoneNumber` for the venue phone; that field is expected to be Enterprise tier: UNVERIFIED). Render `displayName.text` and `formattedAddress` large; show the postal code from `postalAddress.postalCode`, plus a "Open in Google Maps" button as fallback. Fetch the English version with a second call.
- `ja` output orders the address big-to-small (prefecture, city/ward, town, chome-banchi-go); `en`/`ja-Latn` flips to small-to-big (PARTIAL).
- Policy caveat (section 5): a card generated from Places data is not on a Google map, so it must carry the Google logo/attribution (PARTIAL), and generating it from stored Google content for offline use conflicts with the no-caching rule (UNVERIFIED how strictly applied). Practical compromise: generate it live while online; let the user add their own typed text/note to the saved place (user data, storable).
- Autocomplete: set `languageCode` to the language the user types in; mixed-language results appear if `input` language differs from `languageCode` (VERIFIED proto note).

### 8.2 Map label language
- UNVERIFIED (not read this session): the native Maps SDKs render labels in the device language (no per-map override), and Google decides per feature whether an English name exists, otherwise the local name shows. I could not confirm this behaviour or any override. Test with the device set to English and to Japanese. (Maps JavaScript API has a `language` option, see https://developers.google.com/maps/documentation/javascript/localization, which does not apply to the Flutter mobile map.)

### 8.3 Station exits and platforms
- **There is no dedicated "exit" field** in the Place proto snapshot (VERIFIED: grepped `place.proto` for exit/platform/station/entrance/gate; only `accessibilityOptions.wheelchairAccessibleEntrance` and the transit message below). Whether the Google Maps app or Places search returns individual exits (e.g. "Exit A3") as separate places in Japan: UNVERIFIED.
- **`Place.transitStation` exists (VERIFIED in the proto; field 98, https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/places/v1/place.proto and .../transit.proto)**:
  - `transitStation.displayName`, `agencies[]` (name, `url`, `fareUrl`, `icon`, `lines[]`), `stops[]`.
  - Each `lines[]` entry: `id`, `vehicleType` (RAIL, METRO_RAIL, SUBWAY, TRAM, MONORAIL, HEAVY_RAIL, COMMUTER_TRAIN, HIGH_SPEED_TRAIN, ..., BUS, FERRY, ...), `displayName`, `shortDisplayName`, `textColor`, `backgroundColor`, `url`, `icon`, `vehicleIcon`.
  - Each `stops[]` entry ("a specific location where passengers board and alight ..., such as a platform or bus bay"): `id`, `displayName`, `platformCode` (e.g. "2", "Platform 2"), `signageText` (text written on the platform signboard, e.g. "Towards Central"), `stopCode`, `location`, `wheelchairAccessibleEntrance`.
  - Not known (UNVERIFIED): whether Google populates it for Japanese stations, which SKU/field-mask tier it belongs to (path would be `transitStation`), whether it is GA or preview (it was not in the docs excerpts I saw), and its caching/attribution status. Test with one Shinjuku/Tokyo Station Place Details call (`X-Goog-FieldMask: id,displayName,transitStation`). If populated it gives line colours/names per station, which partly compensates for the missing Routes transit data.
- The Routes `Waypoint` proto mentions a `navigationPointToken` "obtained from the `SearchDestinations` method of the Geocoding API" (VERIFIED), i.e. an alpha (v4alpha) Geocoding feature that returns navigation points (entrances); Japan coverage UNVERIFIED, alpha = not for production.
- Practical: store the station as a place and keep exit/platform tips in the user's own notes (user data, storable).

### 8.4 Japanese address structure and Plus Codes
- Structure (general knowledge, partly corroborated: Japanese addresses are area/block based, usually without street names; PARTIAL via https://docs.precisely.com/docs/sftw/spectrum/22.1/en/webhelp/EnterpriseGeocoding/JPN/JPN_API/EnterpriseGeocoding/JPN/source/input_recommendations.html and https://developers.google.com/my-business/content/japan-address-format-spec): prefecture (都道府県, e.g. 東京都) > city (市) or special ward (区) > town/district (町 / 大字) > chome (丁目) > banchi (番) > go (号) + building/room. Illustration only: 東京都台東区浅草2丁目3−1 (a shorthand like "2-3-1" combines chome-banchi-go; UNVERIFIED for any specific place).
- **Why Plus Codes help**: the number-by-block system makes address text ambiguous to parse and geocode, and many places have no usable street name. A Plus Code is a deterministic ~14 x 14 m cell. Places returns `plusCode.globalCode` and `plusCode.compoundCode` (VERIFIED, place.proto), and Routes `Waypoint.address` accepts "a plus code" (VERIFIED, waypoint.proto); Android intents accept `https://plus.codes/<code>` links (PARTIAL via map_launcher doc). Honest limitation: Plus Codes are for your app's own geocoding/sharing; a Japanese taxi driver will not use them, so the taxi card should show Japanese address + phone + map link.
- No official Google statement about Plus Code adoption in Japan found (UNVERIFIED).

### 8.5 Known data differences / restricted features in Japan
- Routes API excludes Google Transit partners in Japan (section 1.2).
- Biking directions not listed for Japan on the general coverage page (PARTIAL).
- Navigation SDK: Japan covered for driving; large-vehicle routing "Experimental"; two-wheeler/speed-limit columns not marked (PARTIAL).
- Google Maps app offline: driving only; Japan download availability disputed (section 7).
- Data provenance history: Zenrin has supplied Japanese base data since 2005 and its attribution disappeared from the Maps fine print in March 2019 (news: https://www.bloomberg.com/news/articles/2019-03-22/zenrin-falls-on-speculation-that-google-maps-partnership-is-over ; PARTIAL/background). Keep Google's on-map attribution untouched whatever it says (section 5.1 item 5).
- No Japan-specific clause was found in the Maps Platform terms or SDK docs (UNVERIFIED negative; the terms pages could not be opened).

---------------------------------------------------------------------------

## 9. Live checklist to turn PARTIAL/UNVERIFIED into VERIFIED (do these before design lock-in)

1. **Routes transit in Japan** (decisive, 1 request, free tier): run the curl in 1.5 with your key. If `routes` is non-empty, check `transitDetails`, `transitFare`; if empty, plan on deep links only. Also run the WALK request in 1.6.
2. **Routes coverage page** https://developers.google.com/maps/documentation/routes/coverage and **FAQ** https://developers.google.com/maps/faq : read the Japan row and the transit FAQ text yourself.
3. **Pricing**: open https://developers.google.com/maps/billing-and-pricing/pricing and the SKU pages for Routes (https://developers.google.com/maps/billing-and-pricing/sku-details/routes) and Places (https://developers.google.com/maps/billing-and-pricing/sku-details/places) and confirm Autocomplete SKUs, Compute Routes Pro/Enterprise prices, and the Place Details field-to-SKU table (https://developers.google.com/maps/documentation/places/web-service/data-fields).
4. **Map ID billing**: https://developers.google.com/maps/documentation/android-sdk/usage-and-billing and https://developers.google.com/maps/documentation/ios-sdk/usage-and-billing . Confirm whether a Map-ID map is billed as Dynamic Maps.
5. **Caching/attribution**: read https://developers.google.com/maps/documentation/places/web-service/policies and the Service Specific Terms https://cloud.google.com/maps-platform/terms/maps-service-terms in full (5.1 quotes are excerpts), especially the Places and Routes sections and the logo rules for non-map displays.
6. **Deep links on real devices** (iOS + Android, Google Maps installed and not installed): https dir URL with `travelmode=transit` and `walking`; `comgooglemaps://` with `directionsmode=transit`; `google.navigation:q=..&mode=w`; Apple `maps.apple.com` `dirflg=r`.
7. **Offline Japan**: on a phone with a Japanese SIM/Wi-Fi, download a Tokyo area and check availability and what works offline.
8. **Label language**: device in English vs Japanese, check native map labels and Places `displayName` in `ja`/`en`.
9. **Key restrictions**: follow https://developers.google.com/maps/api-security-best-practices .
10. If you have to ship in-app Japanese transit routing, research a Japan-specific provider (NAVITIME API, Ekispert, ODPT/GTFS-JP) separately; not covered here.

---------------------------------------------------------------------------

## 10. Source index

VERIFIED (read in full or in the cited parts):
- Routes v2 protos: https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/routing/v2/ (routes_service.proto, route.proto, route_travel_mode.proto, transit.proto, transit_preferences.proto, waypoint.proto, localized_time.proto, toll_passes.proto, routing_preference.proto)
- Places v1 protos: https://raw.githubusercontent.com/googleapis/googleapis/master/google/maps/places/v1/ (places_service.proto, place.proto, photo.proto, address_descriptor.proto)
- Flutter maps source/docs: https://github.com/flutter/packages/tree/main/packages/google_maps_flutter (raw via raw.githubusercontent.com) and published archives https://pub.dev/api/archives/google_maps_flutter-2.20.0.tar.gz , google_maps_flutter_android-2.21.0 , google_maps_flutter_ios_sdk9-2.19.1 , google_maps_flutter_platform_interface-2.18.0
- Navigation plugin: https://pub.dev/packages/google_navigation_flutter , https://github.com/googlemaps/flutter-navigation-sdk (README, CHANGELOG, archive 0.13.0)
- pub.dev package JSON: https://pub.dev/api/packages/<name> for the packages above plus `url_launcher` (6.3.3) , `map_launcher` (7.0.0) , `flutter_google_places_sdk` (0.4.3, community native-Places-SDK wrapper, last release 2025-12-30; not evaluated)
- Flutter release feed: https://storage.googleapis.com/flutter_infra_release/releases/releases_linux.json

PARTIAL (Google/Apple pages seen only through search excerpts or third-party docs):
- https://developers.google.com/maps/faq , https://developers.google.com/maps/coverage , https://developers.google.com/maps/documentation/routes/coverage , https://developers.google.com/maps/documentation/routes/transit-route , https://developers.google.com/maps/documentation/routes/usage-and-billing , https://developers.google.com/maps/documentation/routes/release-notes
- https://developers.google.com/maps/billing-and-pricing/pricing , https://developers.google.com/maps/billing-and-pricing/sku-details/places , https://developers.google.com/maps/billing-and-pricing/sku-details/routes , https://mapsplatform.google.com/pricing/
- https://developers.google.com/maps/documentation/places/web-service/policies , .../place-id , .../place-photos , .../usage-and-billing , .../reference/rest/v1/places
- https://developers.google.com/maps/documentation/navigation/android-sdk/pricing , .../coverage-nav-sdk , .../overview , .../reference/.../RoutingOptions.TravelMode
- https://developers.google.com/maps/documentation/urls/get-started , .../ios-urlscheme , .../android-intents ; https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html ; https://developer.apple.com/documentation/mapkit/unified-map-urls
- https://support.google.com/maps/answer/6291838
- https://cloud.google.com/maps-platform/terms/maps-service-terms , https://cloud.google.com/terms/maps-platform/eea/maps-service-terms
- Secondary: https://note.com/sylvacejp/n/n89a8e8887d38 , https://discuss.google.dev/t/directions-api-transit-mode-returns-zero-results/378267 , https://9to5google.com/2024/12/09/google-maps-platform-usage-limits/ , https://www.woosmap.com/blog/google-maps-api-pricing-breakdown , https://real-japan-guide.com/how-to-navigate-japan-with-google-maps/ , https://novesim.com/google-maps-in-japan/
