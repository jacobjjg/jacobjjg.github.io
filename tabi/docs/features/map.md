# Feature spec · MAP — P0

Module `features/map` + `core/geo`. Evidence for every Google claim below is in `research/google-maps.md` (read §1–§5 before coding). Status tags: **[V]** verified from primary sources, **[P]** partial (search excerpts), **[U]** unverified: test it.

## 1. What the map is for
A **spatial memory** for the trip (saved places, recommendations, the hotel), a **walking guide** inside the app, and a **launcher** for the things Google Maps does better (trains, turn-by-turn). It must make "Show this to the taxi driver" and "Take me home" one tap.

## 2. The big constraint: trains in Japan
* Google's own FAQ says the **Routes API supports transit "except … those in Japan"** **[P]** (corroborated by a Japanese developer write-up and a Google forum thread). Assume **no in-app transit routing** until the M0 probe says otherwise. WALK is supported (beta) **[P]**.
* Therefore: **Trains and turn-by-turn open in the Google Maps app** via URL (which supports Japanese rail, and offers voice navigation); Tabi draws **walking** routes and keeps the user's places.
* `TransitProvider` interface in `core/geo`: `GoogleRoutesTransit` (enabled **only if** the M0 probe returns routes), `HandoffTransit` (default: builds the URL), later `NavitimeTransit` / `EkispertTransit` / `OdptTransit` (separate research, possibly paid; see decisions in `09-risks-open-questions.md`).
* **M0 probe (1 request, free):** run the Shinjuku Station → Sensō-ji TRANSIT request in `research/google-maps.md` §1.5 with the real key. Non-empty `routes` ⇒ enable `GoogleRoutesTransit` behind the flag `transitInApp`; empty `{}` ⇒ keep hand-off. Record the result in `docs/ADR.md`.
* **Not used:** Navigation SDK for Flutter (`google_navigation_flutter` 0.13.0, Beta, driving/two-wheeler route tokens only, iOS 17+/SwiftPM-only/AGP 9, per-destination Enterprise billing) **[V]**. Revisit only for a rental-car mode.

## 3. Screen anatomy

```
┌────────────────────────────────────┐
│ [ Search places ………………… ]  [SOS] │  ← search pill (Autocomplete), SOS pill
│ Saved · Food · Konbini · ATM · Station →   ← chips (nearby essentials + list filters)
│ ┌ 2 new places from conversations ┐        ← Connector banner (connector.md)
│            (Google map)            │
│    pins · clusters · you · route   │            [◎ locate]
├────────────────────────────────────┤
│ ═══  sheet: peek │ half │ full     │  ← 3 snap points; map camera padded by sheet height; the sheet never fully hides the map
│ Ichiran Shibuya   一蘭 渋谷店        │
│ Ramen · Open until 04:00 · 7 min walk │
│ [ Walk route ] [ Trains ▸ Google Maps ] [ ♡ Save ] [ Ask a local ]
│ ┌ Show to driver ───────────────┐   │
└────────────────────────────────────┘
```
* **Map widget abstraction:** `TabiMap` (interface) with `GoogleTabiMap` (real) and `PaintedTabiMap` (a static vector map used by mock mode, goldens and tests: the `GoogleMap` platform view cannot render in the headless sandbox). All map UI is tested against `PaintedTabiMap`.
* Default camera: trip city centre (pack default Tokyo Station `35.6812, 139.7671`) until a location fix. Location permission denied ⇒ map still works; "Near me" chips ask again via a primer.
* Style: Google **JSON `style`** (`assets/map_styles/day.json|night.json`, generated in the Google map-style tool to match the approved design) — **no Map ID** (a Map ID is needed only for advanced markers / cloud styling and moves billing from free "Maps SDK" to metered "Dynamic Maps" **[P]**; advanced markers also have an iOS PinConfig issue **[V]**).
* Markers: category/status icons rendered once to PNG (`BitmapDescriptor.bytes`, `imagePixelRatio = devicePixelRatio` or `MapBitmapScaling.none` with pre-scaled bitmaps) and cached; **never create bitmaps in `build`**. Use `ClusterManager` when > ~30 pins (cluster icon is not customisable via the API) **[V]**.
* `onPointOfInterestTap` (plugin ≥ 2.19) selects a Google POI by placeId → place card.
* Android: keep Texture-Layer Hybrid Composition (default); call `GoogleMapsFlutterAndroid.warmup()` at startup to avoid first-map jank **[V]**. iOS: add `google_maps_flutter_ios_sdk10` (Maps SDK 10, iOS 16) **[V]**.
* A **list view** toggle (accessibility + low-data): the same places as a sorted list.

## 4. Places API (New): endpoints, language, SKUs, session tokens
Base `https://places.googleapis.com`; all REST shapes **[V]** from Google's protos. **Field mask is mandatory** (`X-Goog-FieldMask`) except Autocomplete and photo media; search responses wrap results in `places[]` (masks `places.id,…`), Details returns the Place directly (`id,…`). The request is billed at the **highest SKU of the requested fields** **[P]**.

| Use | Call | Field mask / params | Expected tier **[U]** |
|---|---|---|---|
| Search-as-you-type | `POST /v1/places:autocomplete` | `input`, `sessionToken` (UUIDv4), `languageCode` (`ja` if the query has CJK, else `en`), `regionCode:"JP"`, `includedRegionCodes:["jp"]`, `locationBias.circle` (map centre, 20 km), `origin` | session usage free |
| Select suggestion | `GET /v1/places/{id}?languageCode=en&regionCode=JP&sessionToken=…` | `id,displayName,formattedAddress,location,primaryType,types,googleMapsUri` | Pro |
| Place card extras (on open, not stored) | same endpoint | `currentOpeningHours,rating,userRatingCount,nationalPhoneNumber,websiteUri` | Enterprise |
| **Japanese card for Show-to-driver** | `GET /v1/places/{id}?languageCode=ja&regionCode=JP` | `id,displayName,formattedAddress,postalAddress,plusCode,location` (+`nationalPhoneNumber`) | Pro/Enterprise |
| Nearby essentials | `POST /v1/places:searchNearby` | `includedTypes`, `rankPreference:"DISTANCE"`, `locationRestriction.circle` (required, 600–1500 m), `maxResultCount ≤ 20`, mask `places.id,places.displayName,places.location,places.primaryType` | Pro |
| Connector resolution | `POST /v1/places:searchText` | `textQuery`, `languageCode`, `regionCode`, `locationBias.circle`, `maxResultCount 3–5`, mask `places.id,places.displayName,places.formattedAddress,places.location,places.primaryType` | Pro |
| Refresh a saved pin | `GET /v1/places/{id}` | `id,location` | Essentials |
| Refresh an old place ID (> 12 months) | `GET /v1/places/{id}` | `id` | IDs Only (free) |

* A Place response carries **one language**; to show both English and Japanese make **two calls** (`languageCode=en`, `ja`) **[V structure]**. `ja` addresses are big-to-small, `en` small-to-big **[P]**. Autocomplete may mix languages if `input` and `languageCode` differ.
* **Session tokens:** one UUIDv4 per search session, reused on the final Details call; a reused/omitted token bills each request separately **[V]**. Debounce 250 ms, min 2 characters, cancel in-flight requests.
* **Pricing (2026):** the flat $200 credit ended 2025-03-01; free monthly caps per SKU: Essentials 10,000 · Pro 5,000 · Enterprise 1,000 **[P]**. A one-person trip stays far inside them; set **daily quotas** in Cloud Console as the hard limit anyway.
* Types for nearby chips (verify names against Places Table A at build time): `convenience_store`, `atm`, `pharmacy`, `train_station`, `subway_station`, `transit_station`, `hospital`, `police`; toilets/coin lockers/Wi-Fi via Text Search ("public toilet", "coin locker") **[U]**.
* Photos: **off in v1** (billing + mandatory author attribution). If added later, show `authorAttributions` wherever the image is displayed **[P]**.

## 5. What we may store (Google's terms) — the rule set the data layer enforces
Policy text (quotes in `research/google-maps.md` §5) **[P]**: Place IDs may be stored indefinitely (refresh after 12 months); **latitude/longitude from Places may be cached up to 30 consecutive calendar days**; other Google content (names, addresses, phone, hours, ratings, photos, reviews, route polylines/durations) is **not to be pre-fetched, cached or stored**; Places data shown outside a Google map needs the Google logo/attribution.

| Class | What | Where | Lifetime |
|---|---|---|---|
| **User data** | `googlePlaceId`, the user's own title/notes/tags/status/list membership/order, a pin the user dropped, **offline cards** the user creates (see below), source quotes from conversations | `places`, `place_list_entries` | indefinite |
| **Volatile Google cache** | `lat`,`lng`, `fetchedAt` keyed by `googlePlaceId` | `google_cache` | **hard-purge at 29 days**; refresh whenever online |
| **Memory only** | display name, address, hours, rating, phone, website, nearby results, route steps | Riverpod caches (TTL ≤ 10 min) | session |
| **Never stored** | photos, reviews, polylines | — | — |

* **Offline "Show to driver":** the **offline card** is a *user-created* record: at creation time the app prefills Japanese name/address/phone from the live Google call and asks "Save a card for offline use?"; the user may edit; it is then the user's own text. For the **hotel and bookings** the fields come from the user's confirmation (typed/pasted). *Approved policy = **Balanced*** (traveller's choice, `design/approval.md` D-5): also cache Google display fields (name, address, phone) up to 29 days in `google_cache`. *Strict* is the table above. *Balanced* (also cache display fields 30 days) is a grey area in Google's terms and is a user decision (`09-risks-open-questions.md` D-5); implement `GoogleContentPolicy { strict, balanced }` and default to strict.
* When the volatile cache is purged and the device is offline: show the title/notes and an **Open in Google Maps** button (`…/maps/search/?api=1&query=…&query_place_id=<id>`).
* **Attribution:** every surface that shows Places-derived text without a Google map (lists, suggestion cards, Show cards) carries the text "Google Maps" in the footer (do not alter capitalisation or hide it) **[P]**. Pins from Places may only be drawn on a **Google** map (no MapLibre/OSM).

## 6. Saved places and lists
* System lists (seeded): **Recommended by locals** (`locals`), **Want to go** (`want`), Food, Hotels, Shopping, Photo spots. User lists with icon + colour token. A place can be in many lists.
* One-tap **Save** (♡) from any place card: default list *Want to go*; long-press chooses lists. Saved state shows a **hanko stamp** (design system) for 600 ms (respect reduce-motion).
* Place status: *Want · Planned · Visited · Skipped*; notes; "Add to itinerary day…".
* Filters: list chips, status, *Open now* (needs live hours), *Near me* (≤ 1.5 km). Sort: distance / recently added / manual (drag).
* Export: JSON/CSV (user data only: ids, titles, notes, lists). KML/My Maps export is P2.
* **Undo** snackbars on delete; soft delete.

## 7. Directions
### 7.1 Walking (in-app)
`POST https://routes.googleapis.com/directions/v2:computeRoutes` **[V]**, `travelMode:"WALK"`, `languageCode:"en-US"`, `regionCode:"JP"`, `units:"METRIC"`; **do not send `routingPreference`** (it fails for WALK) **[V]**. Mask: `routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration`.
Empty `routes` = no route. **You must display a warning on every walking route** (beta; may lack sidewalks): "Walking routes are in beta and may miss sidewalks or paths. Stay aware of your surroundings." **[V proto text]**. Decode the polyline with a ~25-line decoder (`core/geo/polyline.dart`, golden vectors); do not store routes (store waypoints and recompute).
**Route preview:** polyline, ETA/distance, step list, *Start*. **Follow-lite:** foreground location stream (`distanceFilter 10 m`, high accuracy only while following), next-step banner (distance to the next step's start point), haptic on step change, optional TTS, off-route if > 50 m away for > 10 s (recompute once, then ask), arrival at < 25 m; wake lock on; stops itself after arrival. Bottom-anchored controls (thumb zone).
### 7.2 Trains and turn-by-turn (hand-off)
Buttons **Trains ▸ Google Maps** and **Navigate ▸ Google Maps** call `launchUrl(uri, mode: LaunchMode.externalApplication)` with the **officially documented** Maps URL **[P]**:
`https://www.google.com/maps/dir/?api=1&origin=<lat,lng|omit>&destination=<name or lat,lng>&destination_place_id=<id>&travelmode=transit|walking|driving[&dir_action=navigate]` (`api=1` required; 2,048-char limit; encode commas; `destination_place_id` requires `destination`).
```dart
Uri googleMapsDirections({String? origin, required String destination, String? destinationPlaceId, String mode = 'transit', bool navigate = false}) =>
  Uri.https('www.google.com', '/maps/dir/', {'api': '1', if (origin != null) 'origin': origin, 'destination': destination,
    if (destinationPlaceId != null) 'destination_place_id': destinationPlaceId, 'travelmode': mode, if (navigate) 'dir_action': 'navigate'});
```
* iOS fallbacks if Google Maps is absent: Apple Maps `https://maps.apple.com/?daddr=<lat,lng>&dirflg=r` (transit) / `w` / `d` **[P]**. Optional `comgooglemaps://?saddr=&daddr=<lat,lng>&directionsmode=transit` needs `LSApplicationQueriesSchemes: comgooglemaps` **only** if you call `canLaunchUrl`; prefer calling `launchUrl` and handling failure. Android `google.navigation:q=<lat,lng>&mode=w` has **no transit mode** (use the https URL for trains).
* Places `googleMapsLinks.directionsUri` defaults to DRIVE; build your own URL for walking/transit **[V]**.
* After returning from Google Maps nothing special happens (v1). Copy under the buttons: "Opens Google Maps for trains and voice directions."
### 7.3 Itinerary travel times
Walking times from Routes (cached ≤ 10 min in memory). **Transit estimates** (no Google transit): show a *rough* "≈ 25 min by train" computed from straight-line distance (`15 min + 2 min/km`, urban-Japan heuristic) **clearly labelled "estimate"**, with a **Check in Google Maps** link. `GoogleRoutesTransit` replaces this if the probe succeeds.
### 7.4 Station info (P2 probe)
Test `GET /v1/places/<station>?fields=id,displayName,transitStation` — if populated for Japanese stations it yields line names/colours and platform stop codes (`platformCode`, `signageText`) **[U]**, which would let the app show "Yamanote Line · Platform 2". Exit/entrance data does not exist in the Place schema **[V]**; keep exit tips in user notes.

## 8. Show to driver · Take me home (the Japan killers)
* **Show to driver** (`/show/driver`): full-screen, **black on yellow `#FFD100`** in the hybrid/signage directions (or the approved equivalent), landscape-friendly. Content: Japanese **name** (huge), **address** (ja, big-to-small order), **postal code**, venue **phone** with a *Call* button, the line **「ここまでお願いします。」**, a small map thumbnail (Google static tile is not allowed offline: use the live map only when online) and footer "Google Maps". Buttons: *Rotate 180°*, *Speak (ja-JP)*, *Open in Google Maps*, *Brightness max* (restore on exit). Source: live ja Details call → *or* the user's offline card. Keeps the screen awake.
* **Take me home** (Today quick action and a Map FAB): picks the active lodging by date (`reservations(kind=hotel)`) → opens that lodging's Show card with *Navigate (walk)* and *Trains ▸ Google Maps*. Lodging name/address/phone are **user-entered** fields (works offline).
* **Where am I (SOS)**: reverse geocode with `languageCode=ja` when online; offline show last known coordinates and the nearest saved landmarks from the volatile cache.

## 9. Nearby essentials
Chips under the search bar run Nearby Search around the map centre/you: **Konbini · ATM · Station · Pharmacy · Toilet · Coin locker · Kōban**; results as pins + sorted list (distance, open-now when available); tap → place card (Walk / Trains ▸ Maps / Save). Cache 10 minutes in memory. Offline: chips disabled with a tooltip.

## 10. Offline
Google's terms prohibit pre-fetching/caching map content for third-party apps **[P]**; the SDK has no offline-region API **[V]**. What works offline: saved lists/titles/notes, user cards, volatile coordinates ≤ 29 days (pins on whatever tiles the SDK still has), itinerary, Show cards. The Google Maps app has its own offline areas but **offline directions are driving-only** and Japan availability is anecdotal **[P/U]**. Provide **Settings → Map → Offline help**: steps (Google Maps → profile → Offline maps → Select your own map), a button that opens Google Maps, and copy "Download before you fly and refresh on hotel Wi-Fi. Offline directions work for driving only." No deep link to the offline screen exists **[U]**.

## 11. Keys, restrictions, setup
* Enable in Cloud Console: **Maps SDK for Android**, **Maps SDK for iOS**, **Places API (New)**, **Routes API**. Billing on; set daily quotas and budget alerts.
* **Three keys**: Android SDK key (restricted to *Android apps*: package + SHA-1 of **every** signing cert — debug, upload, Play App Signing — and API = Maps SDK for Android), iOS SDK key (*iOS apps*: bundle id; API = Maps SDK for iOS), and a **REST key** for Places + Routes (API restriction = Places API (New) + Routes API). A key embedded in an app is extractable **[V reasoning]**.
* REST key options (M0 spike decides): (a) **Direct** from Dart with an app-restricted key and the matching `X-Ios-Bundle-Identifier` / `X-Android-Package` + `X-Android-Cert` headers **[U that Places/Routes honour app restrictions]**; (b) **Proxy** through the Edge function (`places-proxy`, `routes-proxy`: key stays server-side, per-device limits) — preferred for anything shared. Implement `GoogleRestGateway` with both.
* Native key injection without committing keys: iOS `Secrets.xcconfig` → `Info.plist` `GMSApiKey` → `AppDelegate` `GMSServices.provideAPIKey(...)`; Android `secrets.properties` → manifest placeholder → `com.google.android.geo.API_KEY` **[V]**.

## 12. Japan quirks
Japanese addresses are area/block based (prefecture → city/ward → town → chōme → banchi → gō) and often have no street names; Plus Codes (`plusCode.globalCode/compoundCode`) are deterministic ~14 × 14 m cells and Routes accepts one as a waypoint `address` **[V]**, but a taxi driver will not use them: the Show card shows Japanese address + phone. Native map labels follow the device language; there is no per-map override for the Flutter SDK **[U]** — test with the phone in English and Japanese. Zenrin-era data differences are not documented; keep Google's on-map attribution untouched.

## 13. Acceptance and tests
1. **Unit:** polyline decoder (golden vectors), Routes WALK response → `RouteModel` (fixtures incl. empty `routes`), URL builders (Japanese names, commas, 2,048 limit), field-mask builders, `PlaceContentJanitor` (fake clock: 29/30 days), list DAOs, session-token lifecycle, nearby type mapping, Strict/Balanced policy switch.
2. **Golden (`PaintedTabiMap`):** default, search results, place card (peek/half/full), saved list, route preview with beta banner, follow banner, Show-to-driver (light/dark), Take-me-home, empty/denied/offline states.
3. **Integration (mock):** J3 (driver card from a saved place), J1 end-to-end with the Connector, airplane-mode transitions.
4. **M0/M2 live checklist (real key; record in ADR):** ① Routes TRANSIT Shinjuku→Sensō-ji; ② WALK request; ③ Places `transitStation` for Shinjuku; ④ REST key with app-restriction headers; ⑤ URL hand-off on iOS and Android with and without Google Maps installed (`travelmode=transit|walking`); ⑥ native map label language (device en vs ja); ⑦ Japanese Details call for 10 real places (names/addresses sane); ⑧ billing report shows the expected SKUs after 50 calls; ⑨ whether Japan offline areas download in Google Maps.
