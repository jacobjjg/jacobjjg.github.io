# 07 · Roadmap, milestones and definition of done

Order is **risk-first** (the hardest, most valuable unknowns early) and ends each milestone with something the traveller can install and try.
Sizes: S ≈ a focused session, M ≈ 2–3, L ≈ 4+. M1 and M2 are independent and may run in parallel; M3 needs both; M4 and M5 are independent of M3.

```
M0 Foundations & spikes ─┬─ M1 Talk ───────┐
                         ├─ M2 Map core ───┴─ M3 Connector
                         ├─ M4 Lens
                         └─ M5 Yen + Expenses
                                   M6 Today · Trip · Phrasebook · Safety
                                   M7 Backend · Onboarding · Settings · Polish
                                   M8 Hardening & field test
```

## Global definition of done (applies to every milestone)
1. `dart format` clean · `flutter analyze` **0 issues** · `flutter test` green (unit + widget + golden) · CI green on ubuntu **and** macOS.
2. Every new screen has goldens: light + dark, text scale 1.0 and 1.5, plus loading/empty/error states. Goldens were **viewed** and compared against the approved design board (see 08 §UI self-review).
3. Works in **mock mode** end-to-end (no keys) and, where applicable, with real keys on a device (record results in the milestone demo file).
4. Offline behaviour matches `01-product-spec.md` §7.2; failures use `failure_copy.dart`; no raw exceptions in UI.
5. Accessibility checklist (`features/settings-onboarding.md` §4) ticked for each screen.
6. `docs/ADR.md`, `docs/CHANGELOG.md` and the feature spec updated if reality diverged; `docs/demos/Mx.md` lists exact steps to see the milestone working (mock + real).
7. No secrets in the repo (`tool/check_no_secrets.sh`). A **NEEDS USER** list is appended to the milestone summary (keys, IDs, device tests only the traveller can do).

## M0 — Foundations & spikes (L)
* `flutter create` (**iOS only per `design/approval.md`**; originally iOS + Android) at `tabi/`; package id placeholder; min iOS 16 / Android 26; flavors `dev`/`prod`; lints; `.gitignore`; `env/*.example.json`; `tool/` scripts. **Start from `docs/content/pubspec.verified.yaml` + `.lock`** (resolves on Flutter 3.50.1; keep the two `dbus`-related pins; use `material_ui`, not `flutter/material.dart`).
* **CI** (`.github/workflows/ci.yml`): ubuntu (analyze/test/APK debug) + macOS (`flutter build ios --debug --no-codesign`).
* **Design system** from the approved direction: tokens → `ThemeData` (light/dark), bundled fonts, core widgets (`TabiButton`, `TabiCard`, `TabiSheet`, `TabiChip`, `Segmented`, `Keypad`, `ShowCard`, `StatusBanner`, `SosPill`, `Orb`), golden harness (`alchemist`) loading real fonts.
* **App shell:** `StatefulShellRoute` with five tabs, SOS pill, connectivity banner, placeholder screens that already look designed.
* **Data:** drift schema v1, DAOs, seeds, migration test. **Destination pack** loader + Japan pack JSON (copy `docs/content/*`).
* **Mock infrastructure:** all interfaces from `02-architecture.md` §5 with fakes; `TABI_MOCK` switch; Demo mode.
* **Spikes** (time-boxed; write results into `docs/ADR.md` with go/no-go): ① `flutter_webrtc` links + audio-session routing on both CI builds; ② `google_mlkit_translation` ja⇄en + Android JP OCR; iOS `VisionOcrPlugin` returns Japanese blocks for a fixture image; ③ `google_maps_flutter` + `…_ios_sdk10` renders with a restricted key; ④ Places (New) + Routes REST work from Dart with app-restriction headers; ⑤ `flutter_tts` finds a `ja-JP` voice on both OSes; ⑥ SwiftPM/CocoaPods mix builds clean.
* **Runbook** `docs/RUNBOOK.md` for the traveller: create Google Cloud project + keys, Apple/Android signing basics, OpenAI key / Supabase project, how to run on a phone, how to toggle mock mode.
* **DoD extra:** the five-tab shell runs in mock mode; spike table filled; RUNBOOK reviewed.

## M1 — Talk (L) — spec `features/talk.md`, protocol `05-ai-contracts.md`
`AiGateway` (Direct/BYOK first), `TranslateInterpreter` (mint → WebRTC → data channel → delta events; topologies Dual/Flip/Listen) with `PromptedInterpreter` as the fallback, link/aggregate state machines, bubble assembler from deltas, chat + face-to-face UI, Auto/Hold modes, audio routing + half-duplex + feedback guard, show-to-local, history, usage ledger + cost chip, idle/keep-warm policy, `ScriptedInterpreter`, eval harness `tool/eval_interpreter.dart`.
**Demo:** speak English → hear Japanese within ~1 s; the local's Japanese appears as English; adversarial corpus 100% translation-only.

## M2 — Map core (L) — spec `features/map.md`
Map screen + themed styles, location, `PlacesClient` (Autocomplete/Text/Details/Nearby with field masks and session tokens), search UI, place card sheet, save/lists/clustering/status, nearby chips, `RoutesClient` (**walking only**, with the mandatory beta warning; the M0 TRANSIT probe decides whether `GoogleRoutesTransit` is enabled) + route preview + step cards + follow-lite, `TransitProvider` hand-off to Google Maps (URL builders + Apple Maps fallback), **Show to driver** (+ user-created offline cards), **Take me home**, `google_cache` 29-day janitor, `PaintedTabiMap` for mock/golden mode, mock data (≈60 POIs).
**Demo:** search "Senso-ji", save it, route by transit from Shinjuku Station, open the driver card.

## M3 — Connector (M) — spec `features/connector.md`
`InsightExtractor`, `PlaceResolver`, suggestions repository + UI (Talk chip, Map banner, Today card, inbox), local-directions capture + Follow mode + Show-in-Japanese, **Ask a local**, Lens→Map hook, gold-set eval script.
**Demo:** the J1 and J5 journeys end-to-end in mock mode, then with real keys.

## M4 — Lens (L) — spec `features/lens.md`
Camera + permissions, `OcrEngine` implementations (ML Kit Android, Vision iOS, cloud fallback), on-device translation + model manager, overlay tracker/painter, Snap, Enhance (streamed JSON scanner), Menu + Order card, Prices + basket, history, Lens Lab diagnostic screen, fixtures.
**Demo:** read a real sign live; snap a menu and build an order card.

## M5 — Yen + Expenses (M) — spec `features/money.md`
Keypad converter incl. 千/万, FX clients + cache + fallbacks, tax and card-fee logic with the test vectors, rule-of-thumb strip, Price-Lens wiring, expense log, budget/cash, charts, CSV export, tax-free helper (verified content), coin & bill guide (P2 if time).
**Demo:** convert, log, export.

## M6 — Today · Trip · Phrasebook · Safety (L) — specs `features/today-trip.md`, `features/phrasebook-safety.md`
Trip wizard, Today hub cards, itinerary + travel times + reminders, reservations vault (+ Show QR), phrasebook (TTS, show mode, favourites, staff-ask cards), allergy cards + profile, SOS, Where-am-I, medical card, weather.
**Demo:** a full planned day; an allergy card in Japanese; SOS dial sheet.

## M7 — Onboarding · Settings · Polish (M)  *(approved scope: **no backend**; skip the Supabase gateway, invite code and Edge functions; BYOK only)* — specs `06-backend.md`, `features/settings-onboarding.md`
Supabase Edge functions + migration + `EdgeGateway` + invite code + caps; consent screens; onboarding; settings & usage/cost; privacy wipe/export; accessibility pass; performance pass against budgets (record numbers); battery saver; app icon/splash; copy review; localisation scaffolding; Diagnostics.
**Demo:** fresh install → onboarding → working app with invite-code gateway; kill the network → graceful.

## M8 — Hardening & field test (S–M)
Bug bash from `08 §Field test`; fix top issues; `docs/RELEASE.md` (signing, TestFlight/Play internal testing or direct install, versioning); README; known-issues list; final goldens; tag `v1.0.0`.

## Cut lines if time runs short
Drop in this order: STAMP/GUIDE/WIDGET/SHARE/PACKS (already P2) → itinerary travel-time connectors & day map → expense charts → Lens Subtitle style/bg sampling → Prices basket → face-to-face landscape → weather nudge. **Never cut:** Talk guardrails, SOS, consent, offline Yen, Show cards, 30-day Places rule, secret hygiene.

## Working agreements for the implementing agent
* Read in order: `README` → `00-handoff-brief` → `01` → `02` → `03` → `04` → the feature file you're building → `05/06/08` as needed. Everything else is reference.
* Small commits, conventional messages (`feat(talk): …`), push after every green checkpoint; read CI results with `gh api` (REST only) before moving on.
* Do not invent API facts. If a doc in this plan disagrees with the provider's current docs or with observed behaviour, trust the provider, record it in `docs/ADR.md`, and fix the plan file in the same commit.
* When a decision belongs to the traveller (keys, IDs, trip data, design swap, scope cut) put it in **NEEDS USER** instead of guessing.
