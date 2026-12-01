# 08 · Testing and verification strategy

The implementing agent works in a **headless Linux container**: it can run the Dart analyzer, unit/widget tests and **golden-image tests**, but it cannot launch a phone, a camera, a microphone,
Google Maps tiles, or the OpenAI/Google services (no keys, restricted network, no Android SDK/Xcode). So correctness is built from four layers; do not skip layers because "it compiles".

| Layer | Runs where | Proves |
|---|---|---|
| 1 · Static + unit | sandbox + CI | logic, parsing, state machines, money math, regexes, transforms |
| 2 · Widget + **golden** | sandbox + CI | what screens *look like* in every state (the agent must *look* at the PNGs) |
| 3 · Compile on real toolchains | **GitHub Actions** (ubuntu APK, macOS iOS) | plugins link, Swift/Kotlin compile, manifests/plists valid |
| 4 · Device + field | the traveller's phone | audio, camera, OCR, maps, latency, battery, cost |

## 1. Unit tests (must exist before the feature is called done)
* **Talk:** `TalkState` transition table (every row of `features/talk.md` §3), transcript assembly from recorded event logs (`test/fixtures/realtime/*.jsonl`), script detection, feedback guard, cost math.
* **Lens:** overlay tracker, coordinate transform (4 rotations × cover/contain), price regexes (table of ≥ 30 strings incl. `¥1,980`, `1,980円(税込)`, `本体価格1,800円`, `1.2万円`, full-width digits `１９８０円`), LRU cache, incremental JSON scanner (split chunks mid-string, mid-escape, nested arrays), merge of tier-1/tier-2.
* **Money:** all vectors in `features/money.md`; rounding edge cases (x.5), 千/万 accumulator, tax floor, fee, max value; `Decimal` only (lint rule or test that greps for `double` in `features/money`).
* **Map:** polyline decoder (golden vectors), Routes response → `RouteModel` (fixtures), field-mask builders, 30-day janitor (fake clock), list/place DAO behaviour, deep-link builders (URL-encoding of Japanese names).
* **Connector:** prefilter table, extractor JSON → `Insight` mapping (valid/invalid/partial), score combination thresholds, dedupe, chain-landmark exclusion.
* **Data:** every drift migration (from v1 up), seeds idempotent, retention purge, wipe.
* **Security hygiene:** a test that fails if any `.dart`/`.json`/`.plist`/`.xml`/`.gradle` file contains a string matching key patterns (`sk-…`, `AIza…`, `ek_…`, JWT-like). Same check as `tool/check_no_secrets.sh` (also runs in CI).

## 2. Golden tests (use `alchemist`; load the *real bundled fonts* so Japanese renders)
* Matrix per screen/state: `{light, dark} × {textScale 1.0, 1.5, 2.0} × {phone 390×844, small 360×640}`. Keep goldens in `test/goldens/` (git-tracked; CI compares).
* Required states: **Talk** (idle, warming, ready, listening, translating, speaking, paused, failed, chat with 4 turns incl. suggestion chip, face-to-face), **Lens** (live overlay on fixture, snap result sheet, menu list, order card, prices badges, permission-denied), **Map** (default, search results, place card, route preview, follow, driver card, empty saved list), **Yen** (empty, typed, 万/千 expression, offline rate, tax expanded), **Today** (pre-trip, in-trip, empty), **Itinerary day**, **Phrasebook**, **Allergy card**, **SOS**, **Onboarding** steps, **Settings**.
* **UI self-review (mandatory for a headless builder):** after generating goldens, *open the PNGs* (the Read tool displays images) and compare against the approved board in `docs/design/` — spacing, type scale, contrast, truncation at 2.0 text scale, Japanese glyphs (tofu = missing font), RTL not required. Fix, regenerate, re-look. Record notable deviations in the milestone demo file.
* Golden hygiene: no network images, no `DateTime.now()` (inject clock), no animations running (pump to a fixed state), deterministic fonts, tolerance 0. Import `package:material_ui/material_ui.dart` (not the deprecated `flutter/material.dart`).
* **Verified recipe (2026-12-01): Japanese renders in headless goldens** when the real font is loaded before pumping:
  ```dart
  Future<void> loadFont(String family, String path) async {
    final bytes = File(path).readAsBytesSync();
    final loader = FontLoader(family)..addFont(Future.value(ByteData.view(bytes.buffer)));
    await loader.load();
  }
  // in test setup: await loadFont('Zen', 'assets/fonts/ZenKakuGothicNew-Bold.ttf'); tester.binding.setSurfaceSize(const Size(360, 640));
  ```
  (`alchemist` 0.15 resolves with the pinned set; its `platformGoldensConfig` can also be used, but the plain recipe above is proven.) Generate with `flutter test --update-goldens`, then **open the PNGs** with the Read tool.

## 3. Integration tests (mock mode; `integration_test/`)
Run in CI on the Android emulator job *if available*; otherwise as widget-level `testWidgets` flows against the real router + mock services:
J1 (Ask a local → directions → follow), J2 (menu → order card), J3 (driver card from a saved place), J4 (convert + log expense), J5 (recommendation → map pin), J6 (plan a day), first-run onboarding, airplane-mode transitions via a fake connectivity service.

## 4. CI (GitHub Actions) — required checks
`ubuntu`: pub get → build_runner → format check → analyze → test (coverage) → secrets check → `flutter build apk --debug` (mock flavor).
`macos`: pub get → `flutter build ios --debug --no-codesign` (mock flavor) — **this is the only place Swift/SwiftPM/ML Kit/WebRTC/Maps/Vision linking is verified**; cache pub + SwiftPM.
After every push the agent reads results via `gh api repos/<owner>/<repo>/actions/runs?branch=<b>` (REST). Red CI blocks starting the next task.

## 5. Device test matrix (traveller, with real keys) — record in `docs/demos/`
| Area | Case | Pass criteria |
|---|---|---|
| Talk | quiet room EN→JA→EN | first audio ≤ 1.0 s p50; transcript correct |
| Talk | station/café noise, **Hold** mode | no phantom turns; translation-only |
| Talk | speakerphone handover (feedback guard) | no self-translation loop beyond 1 turn |
| Talk | BT earbuds routing | audio in earbuds; mic from earbuds or phone consistently |
| Talk | airplane mode mid-session | banner; pause/reconnect; no crash |
| Talk | adversarial corpus (05 §Evals) | 100% translation-only |
| Lens | real signs (day/night/glare), vertical text, handwriting | Live overlay ≥ 4 fps; Enhance rescues failures |
| Lens | menu 2 pages | dish list ≥ 90% items present; allergens flagged "AI guess" |
| Prices | shelf tags | conversions correct incl. 税抜 |
| Yen | rate vs bank app | within 0.5% (before fee) |
| Map | search, save, offline reopen | saved places render offline; photos/hours may be stale (labelled) |
| Map | transit route Shinjuku→Asakusa | steps/lines plausible; Google Maps handoff opens |
| Connector | 10 real recommendation phrases (read aloud) | ≥ 9 correct suggestions; 0 chain false-positives |
| Battery/thermal | 30 min mixed use | battery ≤ 20% drop; no thermal throttling warning |
| Cost | 20 min interpreter | ledger within ±15% of OpenAI dashboard |

## 6. Field test (final, before the flight)
A 60-minute dry run in the traveller's home city with Japanese menus/signs (print a few), a Japanese-speaking friend or video, and the actual phone/earbuds/eSIM-less (Wi-Fi only) → tick the matrix above, then a second run in airplane mode for the offline column. Write results in `docs/demos/FIELD_TEST.md`.

## 7. Performance and cost measurement
* In-app `Diagnostics`: latency histograms (Talk end-of-speech → first audio/text; Lens OCR+translate ms; Enhance first-content ms; Places/Routes ms), OCR fps, jank counter (`SchedulerBinding.addTimingsCallback`), memory snapshot, usage ledger totals.
* Use `flutter run --profile` + DevTools on a real device for jank; record numbers in the M7 demo file; compare with budgets in `01-product-spec.md` §7.1.
* Cost: compare ledger totals to the provider dashboards after the 20-minute soak; adjust the price table in `core/ai/pricing.dart` (single source of truth, dated).

## 8. Security checks (M7 gate)
No keys in repo/history/binary strings (`strings` on the release build for `AIza`/`sk-`/`ek_`); Edge function rejects missing/incorrect invite code and over-cap devices; Google keys restricted (record screenshots/flags in RUNBOOK); logs redacted; "Delete all my data" verified by inspecting the sandbox after; consent gating verified (no network calls to OpenAI before consent — assert with a fake `dio` adapter test).
