# 09 · Risks, decisions and open questions

## A. Decisions the traveller owns (each has a recommended default; the Style Board's "Your call" tab collects them)

| ID | Decision | Default (used if no answer) | Why / trade-off |
|---|---|---|---|
| D-1 | **Visual direction** | Hybrid **Washi × Signage** with Sumi Night | Light-first outdoors, signage vocabulary, calm look. Alternatives: Washi & Ink (pure editorial), Tokyo Night (dark/neon), Station Signage (pure function). |
| D-2 | Platforms | iPhone **and** Android | iOS needs the custom Vision OCR module; Android uses ML Kit. Dropping a platform cuts M0/M4 work. |
| D-3 | How the OpenAI key is protected | **Supabase Edge gateway + invite code** | `own` (BYOK on the phone) is simpler but exposes the key on the device; fine for one person only. |
| D-4 | Daily interpreter cap | **$5** | A $3–10 range suits a trip; the real backstop is the OpenAI project's monthly limit. |
| D-5 | Offline Show-to-driver for saved places | **Strict** (store only place IDs and your own text; offline cards you create) | *Balanced* (cache names/addresses ≤ 30 days) is convenient but a grey area in Google's terms. |
| D-6 | Trains inside the app | **Hand off to Google Maps** | Google's Routes API excludes Japanese transit. Researching NAVITIME/Ekispert/ODPT is extra work and may cost money. |
| D-7 | App name and bundle id | **Tabi (旅)**, `com.example.tabi` placeholder | Rename before the first device build; store listings need a unique id. |
| D-8 | Trip basics | optional | Dates, cities, home currency, travellers: seeds weather, checklists, budget. |
| D-9 | Distribution | **Personal** (Xcode/TestFlight, Android install) | A public store release adds AI-data-sharing disclosure, privacy forms, review, and commercial terms (Open-Meteo, Google, ML Kit branding). |
| D-10 | Interpreter engine | **`gpt-realtime-translate`** (translation-only by design) | The prompted engine has voice/speed/politeness and proper-noun control but "may still answer questions". Keep both; switch in Settings. |
| D-11 | Topology defaults | Auto = **Dual**, Hold = **Flip** | Decided by the M1 spike (latency, reliability, echo). Costs differ ~2×. |

## B. What the traveller must provide (accounts and keys; nothing can be built around these)
1. **OpenAI**: an API key on a **dedicated project** with billing, a **monthly spend limit** and alerts (needed from M1).
2. **Google Cloud**: a project with billing, **Maps SDK for Android**, **Maps SDK for iOS**, **Places API (New)** and **Routes API** enabled; three restricted keys (05/map.md §11) and daily quotas (needed from M0/M2).
3. **Supabase** project if D-3 = gateway (needed by M7; M1–M6 can use BYOK/direct or mock).
4. **Apple**: Xcode on a Mac, or an Apple Developer account for TestFlight; **Android**: a phone with developer mode (needed at the first device test, M1).
5. A **native Japanese speaker** to read the phrasebook once (M8) and, ideally, to click through the safety numbers.

## C. Risk register (L = likelihood, I = impact; H/M/L)

| ID | Risk | L | I | Mitigation / owner |
|---|---|---|---|---|
| R-01 | **iOS cannot read Japanese with ML Kit** (plugin 1.0.3 is Latin-only on iOS) | certain | M | Custom Swift Vision channel (`tabi/vision_ocr`, `02-architecture.md` §9); Android uses ML Kit. M0 spike. |
| R-02 | **Google Routes API excludes Japanese transit** **[P]** | high | H | Hand-off to Google Maps (URL), in-app WALK only, `TransitProvider` seam, M0 live probe, optional paid provider (D-6). |
| R-03 | `gpt-realtime-translate` unknowns: GA/preview status, rate/concurrency limits for new accounts, mangled names, no voice/glossary control, flip reliability, billing during silence | med | H | M1 spikes (talk.md §12); fallback engine B (05 §2); source transcript always visible; evals. |
| R-04 | **Cost overrun** (Dual doubles streams; hot streams may bill while silent) | med | M | Idle disconnect 90 s, ledger + daily cap, monthly OpenAI limit, Hold uses one stream, mint limits. |
| R-05 | **Echo / feedback loop** on speakerphone | high | M | Half-duplex gate, headset routing, per-stream remote track mute, feedback guard, earbuds tip; device tests. |
| R-06 | **Google storage terms** (only place IDs and ≤ 30-day coordinates may be kept) | high | M | Strict policy, offline cards the traveller creates, attribution on non-map surfaces (map.md §5); D-5. |
| R-07 | **Build sandbox cannot compile native apps** (no Android SDK host, no Xcode) | certain | M | GitHub Actions ubuntu + macOS is the compiler; M0 builds *all* plugins early; push often; read CI via `gh api`. |
| R-08 | Plugin/toolchain friction: ML Kit via SwiftPM needs linker flags + resource bundles; flutter_webrtc audio session; Maps `ios_sdk10`; Flutter 3.50 + AGP/Gradle versions; **Linux-only `dbus` version conflicts between `wakelock_plus`/`connectivity_plus` and `geolocator`/`battery_plus` (found and pinned by the planner)**; `material_ui` replaces `flutter/material.dart` | med | M | M0 spike table, verified pubspec + lock (`content/pubspec.verified.*`, `02` §1.1), ADR entries, no `google_navigation_flutter` (AGP 9/iOS 17/SwiftPM-only floor). |
| R-09 | **Model churn:** `gpt-5-mini` etc. shut down 2026-12-11; `gpt-realtime*` 2027-01-20; transcription models 2027-02-26 | high | M | IDs in config / `GET /config`; no model literals in code; shutdown calendar in 05 §0; friendly "model retired" error. |
| R-10 | **Safety-critical content wrong** (emergency numbers, allergens, tax rules) | low | H | Sourced, dated data files; `verified` gate in UI; CI content tests; human click-through list; hide unverified numbers. |
| R-11 | AI translation or allergen guesses cause harm | med | H | Source text shown; Report button; "AI guess" labels; curated cards for safety; disclaimers; no medical advice in Lens medicine mode. |
| R-12 | Privacy/store review: audio, photos and transcripts go to third parties | med | M | Explicit consent screen with per-feature toggles, privacy manifests, no analytics, local-only history, wipe. (If distributed publicly, Apple expects explicit permission for sharing personal data with third-party AI **[U: re-read the current App Review Guidelines]**.) |
| R-13 | Phrasebook Japanese is AI-authored | med | M | `reviewStatus: DRAFT` until a native speaker signs off (CI warns). |
| R-14 | Battery and heat (camera + OCR + maps + WebRTC) | med | M | Frame dropping, 2 fps in battery saver, release camera on blur, wake lock only when needed. |
| R-15 | Connectivity: Talk, Enhance, search and routing need data; Google offline = driving only | high | M | eSIM advice in checklists, offline matrix, banner, on-device Lens, Phrasebook, saved places, offline cards. |
| R-16 | Vision quality on vertical/handwritten Japanese **[U]** | med | M | Explicit prompt, A/B vs `gpt-6.1-terra`, tier-1 on-device result remains. |
| R-17 | Open-Meteo free tier is non-commercial and needs attribution | low | L | Attribution link; buy a plan if monetised/published. |
| R-18 | Inspiration links were found by search but never opened by the researchers | high | L | Marked SEARCH-ONLY; the board rebuilds the patterns; the traveller can click through. |
| R-19 | Food-tax rate may change on 2027-04-01 | med | L | Tax rates are dated data; show "may change" note. |
| R-20 | Realtime over WebRTC blocked by restrictive Wi-Fi | low | M | OpenAI's SDP offers TCP/443 candidates **[V]**; show a "try mobile data" hint; a WebSocket path would need PCM capture (out of scope). |

## D. Open questions to close early (with who can answer)
| Q | Answer by | How |
|---|---|---|
| Does `gpt-realtime-translate` accept the same-secret multi-session pattern, and is flipping `audio.output.language` mid-stream instant? | M1 spike | device test with a real key |
| Does one transcription stream cover both directions in Dual? | M1 spike | compare transcripts |
| Does Google's Routes API return transit for Japan now? | M0 probe | the one-request test (map.md §2) |
| Do Places/Routes REST accept app-restricted keys with the bundle/package headers? | M0 spike | try, else use the proxy |
| Does Places `transitStation` come back populated for Japanese stations? | M2 probe | one Details call |
| Is a Japanese TTS voice installed on the traveller's phone? | onboarding | `flutter_tts` voice list |
| Is the cashew nut mandatory yet? macadamia recommended? | before M6 ships | Consumer Affairs Agency page |
| JNTO "Safety tips API" terms? | optional P2 | email JNTO |
| Customs allowances and the ¥1,000,000 cash declaration; IC cards; Shinkansen oversize-baggage rule; ATM acceptance; etiquette sources | before the Guide (P2) | the research left these unverified (`research/japan-facts.md` §4.2, §5, §6) |
