# 02 · Architecture

Everything here is a **decision**, not a menu. If reality contradicts a decision (a package won't resolve, an API changed),
fix it, then record the deviation in `docs/ADR.md` (one paragraph each: context → decision → consequence).

## 1. Stack and pinned versions

Verified against pub.dev and Google's release feed on **2026-12-01**. Treat as the starting lockfile; run
`flutter pub get`, accept the resolver's answer if a transitive conflict appears, and log it in `docs/ADR.md`.

* **Flutter 3.50.1 stable · Dart 3.14.0** (released 2026-11-20). `pubspec.yaml`: `sdk: ^3.14.0`, `flutter: ">=3.50.0"`.
* **Approved scope: iOS 16.0+ only** (see `design/approval.md`); Android below is future-facing. Targets: **iOS 16.0+**, **Android minSdk 26** (compile/target 36 per ML Kit README). Flutter ≥3.44 builds iOS plugins with **Swift Package Manager by default**.

| Concern | Package | Pin | Notes |
|---|---|---|---|
| State | `flutter_riverpod` + `riverpod_annotation` + `riverpod_generator` (dev) | ^3.5.0 / ^4.0.8 / ^4.0.10 | `@riverpod` codegen; optional `riverpod_lint ^3.2.0` |
| Routing | `go_router` | ^18.1.5 | `StatefulShellRoute.indexedStack` for the 5 tabs |
| Models | `freezed` (dev) + `freezed_annotation`, `json_serializable` (dev) + `json_annotation`, `build_runner` (dev) | ^4.0.3 / ^3.1.0, ^6.15.2 / ^4.12.0, ^2.17.1 | immutable models, sealed unions |
| Local DB | `drift` + `drift_flutter`, `drift_dev` (dev) | ^2.35.4, ^0.3.1, ^2.35.3 | SQLite; typed DAOs; migrations tested |
| KV / secrets | `shared_preferences`, `flutter_secure_storage` | ^2.5.6, ^11.2.0 | secrets (BYOK key, invite code) only in secure storage |
| Files | `path_provider`, `file_picker`, `share_plus` | ^2.1.6, ^13.4.1, ^13.3.1 | reservations vault, exports |
| HTTP | `dio` | ^5.11.1 | one configured client per upstream; interceptors for retry/logging/headers |
| Realtime voice | `flutter_webrtc` | ^1.7.0 | WebRTC + data channel to OpenAI; SPM + CocoaPods supported |
| Audio session | `audio_session`, `permission_handler`, `wakelock_plus` | ^0.2.4, ^13.0.2, **1.8.0 (exact)** | route to speaker/BT, keep screen awake in Talk/Show. **`wakelock_plus` ≥ 1.8.1 needs `dbus ^0.8` and conflicts with `geolocator`/`battery_plus` (`dbus ^0.7`); see §1.1** |
| TTS / STT | `flutter_tts` (v1), `speech_to_text` (P2 offline fallback) | ^4.2.5, ^7.5.0 | ja-JP voices on device |
| Camera / images | `camera`, `image_picker`, `image`, `flutter_image_compress` | ^0.12.2, ^1.2.4, ^4.13.1, ^2.5.1 | downscale + JPEG before upload |
| OCR (Android) | `google_mlkit_text_recognition` (+ Japanese script dep) | ^1.0.3 | **Android only** for Japanese (see §9) |
| OCR (iOS) | **custom Swift plugin over Apple Vision** (`tabi/vision_ocr`) | — | iOS ML Kit plugin is Latin-only today |
| On-device translate | `google_mlkit_translation`, `google_mlkit_commons` | ^1.0.3 | ja⇄en models downloaded on Wi-Fi at onboarding |
| Maps | `google_maps_flutter` + **`google_maps_flutter_ios_sdk10`** | ^2.20.0, ^2.19.0 | SDK10 variant = iOS 16+ (default is SDK9/iOS 15+) |
| Location / links | `geolocator`, `url_launcher` | ^14.1.2, ^6.3.3 | foreground location only |
| Money | `decimal` | ^3.2.7 | never use `double` for money |
| Kana | `kana_kit` | ^2.1.1 | kana↔romaji only (no kanji readings) |
| UI | `flutter_svg`, `flutter_animate`, `lucide_icons_flutter`, `fl_chart`, `flutter_slidable`, `gap` | ^2.5.1, ^4.5.2, ^4.0.5, ^1.3.2, ^5.2.0, ^3.1.0 | fonts bundled as assets (no runtime Google Fonts fetch) |
| Platform | `connectivity_plus`, `package_info_plus`, `quick_actions`, `flutter_local_notifications`, `timezone`, `battery_plus` | **>=7.0.0 <7.3.2** (resolves 7.3.1), ^10.2.2, ^1.1.1, ^23.0.4, ^0.11.2, ^7.1.2 | `connectivity_plus` ≥ 7.3.2 needs `nm ^0.6` → `dbus ^0.8` (same conflict) |
| UI toolkit | **`material_ui`** (and `cupertino_ui` only if Cupertino widgets are used) | ^1.12.0 (`cupertino_ui` ^1.1.7) | **Since Flutter 3.47 Material/Cupertino are separate packages and `package:flutter/material.dart` is deprecated.** Import `package:material_ui/material_ui.dart` everywhere (and in tests). The design system is custom, but `Scaffold`, `Material`, `InkWell`, `TextField`, dialogs and pickers still come from here |
| Backend client | `supabase_flutter` | ^2.18.3 | only when `GATEWAY=edge` |
| Util | `intl`, `uuid`, `collection`, `logger` | ^0.20.3, ^4.6.0, ^1.19.1, ^2.8.0 | |
| Test | `flutter_test`, `integration_test` (sdk), `mocktail`, `alchemist` | —, —, ^1.0.5, ^0.15.0 | golden tests for every screen |
| Lints | `very_good_analysis` (Dart ≥3.14 ✔) | ^11.1.0 | `flutter analyze` must be clean |

### 1.1 Verified on 2026-12-01 (the planner actually ran these in a Linux sandbox)
* **Resolution:** the full table above resolves with `flutter pub get` under **Flutter 3.50.1 / Dart 3.14.0** *only with the two pins* (`wakelock_plus: 1.8.0`, `connectivity_plus: ">=7.0.0 <7.3.2"`). Without them pub fails on the Linux-only `dbus` chain (`wakelock_plus ≥1.8.1` and `connectivity_plus ≥7.3.2` want `dbus ^0.8`; `geolocator_linux`, `battery_plus`/`upower` want `dbus ^0.7`). A working pubspec and lockfile are saved as `content/pubspec.verified.yaml` and `content/pubspec.verified.lock`; **start from them**, and relax the two pins only when `geolocator`/`battery_plus` move to `dbus ^0.8`.
* **Code generation:** `riverpod_generator 4.0.10` + `freezed 4.0.3` (+ `freezed_annotation 3.1.0`) + `json_serializable 6.15.2` + `drift_dev 2.35.3` run together under `build_runner 2.17.1` (first build ≈ 50 s on the sandbox). **Gotcha:** `package:drift/drift.dart` and `package:json_annotation` both export `JsonKey`; a file importing both breaks code generation with "Could not resolve annotation". Keep drift tables/databases and freezed models in **separate files**. Files that use `@freezed` with `fromJson` should import `json_annotation` too.
* **Analyzer config:** `very_good_analysis 11.1.0` works with Dart 3.14. Switch off `public_member_api_docs` for app code; it flags the deprecated `flutter/material.dart` import (use `material_ui`).
* **Golden tests run headless**, including **Japanese text with a real font** (load with `FontLoader` in test setup, see `08-testing-verification.md` §2). Measured: `flutter analyze` ≈ 10 s, `flutter test` golden ≈ 8–11 s. `Zen Kaku Gothic New Bold.ttf` (full Japanese coverage) is **2.3 MB** per weight.
* **SDK install:** the 1.5 GB Flutter archive downloads from `storage.googleapis.com` and extracts in about a minute. Extract as the current user or `chown -R $(id -u):$(id -g)` the folder, otherwise git reports "dubious ownership" and `flutter --version` fails.

**Deliberately not used:** `google_navigation_flutter` (0.13.0, pre-1.0, driving-centred, extra licensing — see `features/map.md`),
`google_polyline_algorithm` (last updated 2021, Dart-2 only → write the 25-line decoder), `apple_vision_recognize_text`
(0.1.0, third-party, no language option), Firebase/analytics SDKs, any runtime font download, any state manager besides Riverpod.

## 2. Repository layout (Flutter project root = `tabi/`)

```
tabi/
├─ pubspec.yaml · analysis_options.yaml · l10n.yaml · README.md · .gitignore
├─ env/                       # dev.example.json · prod.example.json (real *.json are git-ignored)
├─ assets/
│  ├─ destinations/japan/     # pack.json phrases.json emergency.json allergens.json taxfree.json checklists.json guide.json
│  ├─ fonts/                  # bundled TTF/OTF (see 04-design-system.md §Type)
│  ├─ icons/                  # SVG pictograms (JIS-style)
│  ├─ textures/               # paper grain (tiling PNG, ≤ 60 KB)
│  └─ map_styles/             # day.json night.json (Google JSON styles)
├─ lib/
│  ├─ main.dart · bootstrap.dart            # env, DB, providers, error zones
│  ├─ app/                    # app.dart router.dart shell/ brand.dart
│  ├─ core/
│  │  ├─ design/              # tokens, themes, TabiButton/Card/Sheet/ShowCard… (the design system)
│  │  ├─ ai/                  # ai_gateway.dart · realtime/ · vision/ · insight/ · reading/
│  │  ├─ geo/                 # places_client · routes_client · location_service · polyline.dart · deep_links.dart
│  │  ├─ fx/                  # fx_client · fx_repository
│  │  ├─ ocr/                 # ocr_engine.dart · mlkit_ocr_engine.dart · vision_ocr_engine.dart
│  │  ├─ translate/           # on_device_translator.dart · translation_cache.dart
│  │  ├─ audio/               # tts_service.dart · audio_routing.dart
│  │  ├─ data/                # drift: tables, daos, migrations, db.dart
│  │  ├─ destination/         # pack models + loader
│  │  ├─ net/                 # dio factory, interceptors, connectivity
│  │  ├─ platform/            # permissions, haptics, wakelock, quick actions, notifications
│  │  └─ util/                # result, debouncer, throttler, lru, formatters, units, clock
│  └─ features/
│     └─ {today,trip,talk,lens,money,map,connector,phrasebook,safety,settings,onboarding}/
│        └─ {data,domain,presentation}/
├─ ios/Runner/VisionOcrPlugin.swift         # the one piece of custom native code
├─ android/                                  # manifest placeholders for keys; ML Kit JP dep
├─ test/ · integration_test/ · tool/         # tool/: fetch_fonts.sh, check_no_secrets.sh, gen_icon.sh
├─ backend/supabase/                         # functions/{realtime-token,vision-translate,extract-insights}/ · migrations/
└─ docs/                                     # this plan (keep updating: ADR.md, CHANGELOG.md)
```

## 3. Layers and conventions

* **presentation** (widgets, controllers) → **domain** (entities, use-cases, repository *interfaces*) ← **data** (drift, dio, platform channels).
  Presentation never imports `data`. Domain imports nothing from Flutter.
* Riverpod: one `@riverpod` provider per use-case/repository; screens `ref.watch` an `AsyncValue`/state class, side-effects via `ref.listen`.
  Long-lived objects (WebRTC session, camera controller) are `keepAlive` providers with explicit `ref.onDispose` teardown.
* Models: `freezed` immutable classes; sealed unions for state machines (`TalkSession.idle|connecting|ready|listening|…`).
* Errors: a sealed `AppFailure` (`Offline`, `Timeout`, `Unauthorized`, `RateLimited`, `QuotaExceeded`, `PermissionDenied`, `Upstream(code)`, `Parse`, `Unknown`)
  mapped to **human copy in one place** (`core/util/failure_copy.dart`). No raw exception text in UI.
* Time: inject a `Clock` (fake in tests). Money: `Decimal` + currency-aware rounding (JPY 0 dp; USD/EUR 2 dp). Never `double` money.
* Strings: all UI copy in ARB (`lib/l10n/app_en.arb`); the Japanese *content* (phrases, show cards) lives in destination-pack JSON, not ARB.
* Files ≤ ~400 lines; widgets small and const where possible; no `print` (use `logger` with a redacting wrapper).

## 4. Navigation (go_router)

```
/onboarding                    first launch gate
/ (shell)                      StatefulShellRoute.indexedStack
   /today   /map   /talk   /lens   /yen
/place/:id                     place card full screen (sheet on Map)
/route?to=<placeId>&mode=      route preview → /route/follow
/show/:kind                    full-screen Show cards: driver | hotel | phrase | order | allergy | medical | text
/phrasebook   /itinerary/:date   /reservation/:id   /expenses   /suggestions   /directions/:id   /sos   /settings/*
```
Deep links: `tabi://talk?context=directions&dest=<placeId>` (used by quick actions/shortcuts/widgets later).

## 5. Service boundaries (interfaces in `domain`, two implementations each)

Every external dependency sits behind an interface with a **real** and a **mock** implementation. `TABI_MOCK=true` swaps all mocks in
(`bootstrap.dart`), which is also the *Demo mode* a user can toggle in Settings → About (press version 7×) and what screenshots/goldens use.

| Interface | Real | Mock |
|---|---|---|
| `AiGateway` (mints Realtime secrets, proxies vision/extract) | `EdgeGateway` (Supabase) · `DirectGateway` (BYOK key in secure storage) | `FakeGateway` |
| `InterpreterClient` (one or two WebRTC streams to OpenAI; emits `InterpreterEvent`s) | `TranslateInterpreter` (`gpt-realtime-translate`, default; topologies Dual/Flip/Listen) · `PromptedInterpreter` (`gpt-realtime-2.1-mini` fallback) | `ScriptedInterpreter` (plays canned JA directions / recommendation scenarios as recorded delta streams with realistic delays) |
| `VisionTranslator` (image → structured items, streamed) | `OpenAiVisionTranslator` | `FakeVisionTranslator` (canned menu/sign) |
| `InsightExtractor` (transcript → places/directions JSON) | `OpenAiInsightExtractor` | `RuleBasedInsightExtractor` (regex + gazetteer) |
| `OcrEngine` | `MlKitOcrEngine` (Android) · `VisionOcrEngine` (iOS) · `CloudOcrEngine` (fallback) | `FakeOcrEngine` |
| `OnDeviceTranslator` | ML Kit | `DictionaryTranslator` |
| `GoogleRestGateway` (carries Places/Routes REST) | `DirectRest` (device key + app-restriction headers, if the M0 spike shows Google honours them) · `ProxyRest` (Edge function holds the key) | `FakeRest` |
| `PlacesClient` / `RoutesClient` (walking only) | Google Places API (New) / Routes API over `GoogleRestGateway` | `FakePlacesClient` (≈60 Tokyo/Kyoto/Osaka POIs), `FakeRoutesClient` |
| `TransitProvider` | `HandoffTransit` (default: builds the Google Maps / Apple Maps URL; Google's Routes API excludes Japanese transit) · `GoogleRoutesTransit` (only if the M0 probe succeeds, flag `transitInApp`) · later NAVITIME / Ekispert / ODPT | `FakeTransit` |
| `FxClient` | Frankfurter v2 (`/v2/rate/JPY/USD`) → jsDelivr `@fawazahmed0/currency-api` (+ `pages.dev` mirror) → open.er-api.com (attribution) | `FixedFx(152.0)` |
| `LocationService` | `geolocator` | `ScriptedLocation` (walks a polyline) |
| `TtsService` | `flutter_tts` | `SilentTts` |
| `WeatherClient` | Open-Meteo (free tier is **non-commercial** and needs a visible CC BY 4.0 attribution link) | `FakeWeather` |
| `ReadingService` (romaji) | `OpenAiReadingService` (+ `kana_kit` for pure kana) | `KanaOnlyReading` |

## 6. Destination packs (so "the country you are in" is data, not code)

`assets/destinations/<id>/pack.json` (Japan ships in v1; the schema is the extension point for later countries):

```jsonc
{
  "id": "japan", "country": "JP", "displayName": "Japan", "timezone": "Asia/Tokyo",
  "language": { "code": "ja", "name": "Japanese", "nativeName": "日本語",
                "ttsLocale": "ja-JP", "sttLocale": "ja-JP", "script": "japanese", "needsRomaji": true,
                "mlkit": "ja", "defaultPoliteness": "polite" },
  "currency": { "code": "JPY", "symbol": "¥", "decimals": 0, "tabLabel": "Yen", "bigUnits": [{"glyph":"千","factor":1000},{"glyph":"万","factor":10000}] },
  "tax": { "consumptionStandard": 0.10, "consumptionReduced": 0.08, "taxFreeFile": "taxfree.json" },
  "map": { "defaultCenter": {"lat":35.6812,"lng":139.7671}, "regionCode": "JP", "styleDay": "map_styles/day.json", "styleNight": "map_styles/night.json" },
  "emergency": "emergency.json", "phrasebook": "phrases.json", "allergens": "allergens.json",
  "plug": "A/B 100V", "tipping": "not expected"
}
```
The Talk system prompt, the Lens vision prompt, the extractor prompt, the Yen keypad, and the SOS screen are all rendered **from the pack**.
v1 never shows a language picker: the pair is `userLanguage (en) ⇄ pack.language`. A future "arrived in <country>" geofence only *suggests* switching packs.

## 7. Configuration, flavors, secrets

* Flavors: `dev` (mock-enabled, verbose logs, diagnostics tab) and `prod`. Same code, different `--dart-define-from-file=env/<flavor>.json`.
* `env/*.example.json` (committed) documents every key; real files are git-ignored. **CI fails if a secret-shaped string is committed** (`tool/check_no_secrets.sh`).

```jsonc
{ "TABI_MOCK": false, "GATEWAY": "edge",              // "edge" | "direct"
  "SUPABASE_URL": "", "SUPABASE_ANON_KEY": "",          // anon key is public by design; Edge function enforces invite code + caps
  "GOOGLE_PLACES_KEY": "", "GOOGLE_ROUTES_KEY": "",     // restricted keys (bundle id / package+SHA-1 / API list)
  "INTERPRETER_ENGINE": "translate", "TRANSLATE_MODEL": "", "PROMPTED_REALTIME_MODEL": "", "SOURCE_TRANSCRIBE_MODEL": "",
  "VISION_MODEL": "", "EXTRACT_MODEL": "", "GOOGLE_REST_MODE": "direct",                 // defaults and shutdown dates: 05-ai-contracts.md §0 (prod reads GET /config instead)
  "DAILY_COST_CAP_USD": 5 }
```
* Native map keys: iOS `ios/Flutter/Secrets.xcconfig` (git-ignored) → `Info.plist` `GMSApiKey = $(GMS_API_KEY)` → read in `AppDelegate`
  (`GMSServices.provideAPIKey(Bundle.main.object(forInfoDictionaryKey: "GMSApiKey") as! String)`); Android `android/secrets.properties` → `manifestPlaceholders`
  → `<meta-data android:name="com.google.android.geo.API_KEY" android:value="${MAPS_API_KEY}"/>`.
* BYOK key (mode `direct`): entered in Settings, stored with `flutter_secure_storage` (Keychain / Keystore), never logged, never in `shared_preferences`.

## 8. Platform setup checklist (do in M0, before features)

**iOS** (`ios/Runner/Info.plist`): `NSMicrophoneUsageDescription`, `NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription`,
`NSPhotoLibraryUsageDescription`, `LSApplicationQueriesSchemes` = `comgooglemaps`, `maps`; `UIBackgroundModes` = none (no background audio/location in v1);
deployment target 16.0; ML Kit via SwiftPM needs `OTHER_LDFLAGS = -ObjC -all_load` and the resource bundles
(`LatinOCRResources.bundle` is **not** needed for Japanese on iOS because iOS uses Vision; `MLKitTranslate_resource.bundle` **is** needed) —
follow the plugin READMEs and script it in `tool/` so it is reproducible. Add `PrivacyInfo.xcprivacy` declarations (required API reasons for UserDefaults, file timestamps, etc.).

**Android** (`AndroidManifest.xml`): `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_NETWORK_STATE`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `CAMERA`,
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `BLUETOOTH_CONNECT` (headset routing), `POST_NOTIFICATIONS`, `<queries>` for `https`, `geo`, `google.navigation`, and the Google Maps package;
Gradle: `minSdk 26`, `compileSdk/targetSdk 36`, add `com.google.mlkit:text-recognition-japanese` (see ML Kit plugin README), R8 keep-rules for flutter_webrtc per its README;
Google Maps display mode: keep the default Texture-Layer Hybrid Composition.

**Both:** request permissions *just in time* with a one-sentence rationale screen first (never a cold system prompt on launch).

## 9. The one custom native module: iOS Vision OCR

Why: `google_mlkit_text_recognition` 1.0.3 on iOS recognises **Latin only** (Japanese silently falls back to Latin). Apple's Vision
`VNRecognizeTextRequest` (revision 3, **iOS 16+**) supports Japanese. Write a ~150-line Swift plugin, channel **`tabi/vision_ocr`**:

```
recognize({ bytes: Uint8List /* JPEG */ | pixels: {w,h,bytesPerRow,format:"bgra8888",bytes}, orientation: 0|90|180|270,
            languages: ["ja-JP","en-US"], level: "accurate"|"fast", minTextHeight: 0.015 })
  → { imageWidth, imageHeight, elapsedMs,
      blocks: [ { text, confidence, box:{x,y,w,h} /* normalised 0..1, TOP-LEFT origin */, corners:[{x,y}×4] } ] }
supportedLanguages({ level }) → [String]     // call at startup; log; assert "ja-JP" ∈ list for "accurate"
```
Rules: reuse a single request instance; run on a serial background queue; **drop** frames while busy (never queue); convert Vision's bottom-left origin to top-left;
set `recognitionLanguages` explicitly, `usesLanguageCorrection = true`; prefer `.accurate` for Japanese — **verify at runtime** whether `.fast` supports `ja-JP`
(the docs are ambiguous) via `supportedLanguages`. Dart side: `VisionOcrEngine implements OcrEngine`. Unit-test the Dart mapping with a fake channel; the Swift is verified by the macOS CI job + manual device test.

Cross-platform contract (`core/ocr/ocr_engine.dart`):
```dart
abstract interface class OcrEngine {
  Future<OcrResult> recognizeFrame(CameraFrame frame);                      // live: may return null/stale if busy
  Future<OcrResult> recognizeJpeg(Uint8List jpeg, {int rotation = 0});      // snap
  Future<void> dispose();
}
class OcrResult { final Size imageSize; final List<OcrBlock> blocks; final Duration elapsed; }
class OcrBlock  { final String text; final Rect box /*0..1 top-left*/; final List<Offset>? corners; final double? confidence; final bool vertical; }
```

## 10. Concurrency and performance rules

* UI isolate does **no** image work: decode/resize/JPEG-encode in `compute()`/`Isolate.run` (or `flutter_image_compress` native).
* Camera frames: process at most one in flight; drop others; target 4–5 fps; skip frames when the thermal/battery state is poor (`battery_plus` low-power mode ⇒ 2 fps).
* Overlay painting is a single `CustomPainter` fed by a `ValueListenable<List<OverlayBox>>` — no widget rebuild per box.
* Cache translations: LRU(500) keyed by normalised source string; persisted for the session; hit rate shown in diagnostics.
* Map: markers rebuilt only on data change; custom marker bitmaps rendered once per (category,state) and reused; cluster at zoom < 13.
* Network: dio timeouts (connect 5 s, receive 20 s, vision 12 s, Realtime SDP 8 s); jittered exponential retry only on idempotent calls; every upstream call logs `{route, ms, bytes, status}` (no bodies).
* Memory: release camera + OCR + translator on tab blur; Talk keeps its WebRTC session only while the tab is visible or the user opts into "keep listening" (foreground only).

## 11. Security and privacy architecture

```
 Phone ──(1) mint secret(s) (invite code + anon JWT)──▶ Edge Function ──▶ OpenAI /realtime/translations/client_secrets   (ephemeral key, TTL 10–600 s; one per stream, two in Dual mode)
 Phone ◀─────────────── ephemeral key ───────────────┘
 Phone ══(2) WebRTC audio + data channel — direct ═══════════════════▶ OpenAI Realtime   (our server never sees audio)
 Phone ──(3) JPEG / transcript text ──▶ Edge Function (rate limit + cost ledger) ──▶ OpenAI Responses   (vision / extraction)
 Phone ──(4) Places/Routes REST with app-restricted keys ───────────▶ Google
```
* **Mode `direct` (BYOK)** collapses (1)(3) into on-device calls with the user's own key — acceptable for a single-user build, never for distribution.
* Edge function rules: verify Supabase JWT (anonymous sign-in) **and** a shared **invite code** (compared in constant time); per-device and global daily caps from a `usage_ledger`
  table; refuse with `429 quota_exceeded` + friendly copy; never log request bodies; CORS closed (mobile only). Details: `06-backend.md`.
* Google keys are extractable from the binary. Use **three keys**: Android SDK (package + SHA-1 of every signing cert), iOS SDK (bundle id), and a **REST key** for Places + Routes (API restriction to exactly those two). Set **daily quotas** and budget alerts in Cloud Console as the hard financial cap.
  Whether Places/Routes REST honour *app* restrictions via `X-Ios-Bundle-Identifier` / `X-Android-Package` + `X-Android-Cert` headers is **unverified**: the M0 spike decides between `DirectRest` and `ProxyRest` (`features/map.md` §11).
* **Realtime audio minutes are invisible to our server** (audio goes phone → OpenAI). The hard financial backstop is a **monthly spend limit and alerts on the OpenAI project**; the Edge function adds per-device mint limits; the app's ledger adds the soft daily cap.
* Consent: first launch shows what leaves the device per feature (voice → OpenAI, photo-on-Enhance → OpenAI, transcript text → OpenAI, place queries → Google). Per-feature toggles live in Settings → Privacy.
* On-device data: SQLite in app sandbox; excluded from iCloud backup for `translations_history` and `attachments` by default (user can opt in); full wipe action.
* **Google content rules (enforced in the data layer):** persist only `place_id` + the traveller's own data; cache Places `lat/lng` for at most 29 days in a volatile `google_cache` table; keep other Google fields in memory only; never store photos, reviews or route polylines; offline "cards" are user-created text (`features/map.md` §5, `03-data-model.md`).

## 12. Observability (local only)

`UsageLedger` (drift): each AI call records `{ts, kind, model, inTokens, outTokens, audioSecIn, audioSecOut, estCostUsd}` → Settings → *Usage & cost*
(today / trip, per feature, with the daily cap bar). `DiagnosticsScreen` (dev flavor + hidden in prod): last 200 log lines (redacted), service health,
latency histograms for Talk/Lens/Places/Routes, OCR fps, mock-mode toggle, "copy report" for bug reports. No remote crash reporting by default
(optional `sentry_flutter`, off, behind a consent toggle, only if the traveller wants it).

## 13. CI/CD (GitHub Actions) — the compiler Fable doesn't have

A build container for Fable can install Flutter (the SDK download host is reachable) and run `flutter analyze` + `flutter test` (including golden tests),
but typically **cannot** install the Android SDK (`dl.google.com` blocked) and never has Xcode. Therefore:

* `.github/workflows/ci.yml` — **ubuntu**: `flutter pub get` → `dart run build_runner build` → `dart format --set-exit-status` → `flutter analyze` → `flutter test --coverage` → `tool/check_no_secrets.sh` → `flutter build apk --debug` (mock flavor).
* **macos**: `flutter build ios --debug --no-codesign` (mock flavor) — proves SwiftPM/ML Kit/WebRTC/Maps/Vision plugin all link.
* Push early and often; after each push read the result with `gh api repos/<owner>/<repo>/actions/runs` (REST works; GraphQL does not) and fix red builds before starting the next task.
* Release builds (signing, TestFlight, Play internal testing) are the **traveller's** job on their machine; `docs/RELEASE.md` (Fable writes it in M8) gives exact commands.

## 14. Fonts and localisation

Bundle fonts as assets (a travel app is often offline; no runtime fetching): fetch with `tool/fetch_fonts.sh` from the `google/fonts` repo on GitHub
(`raw.githubusercontent.com/google/fonts/main/ofl/...`, reachable from the build sandbox). Family choices come from the approved direction (`04-design-system.md`).
Japanese glyph coverage is mandatory for any family used for show cards. UI strings: ARB + `flutter_gen_l10n`; only `en` ships in v1 but nothing is hard-coded.
