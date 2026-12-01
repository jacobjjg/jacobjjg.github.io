# 10 · Sources and verification log (2026-12-01)

Four research workers produced the evidence files in `research/`. They had **no access** to `developers.openai.com`, `platform.openai.com`, `developers.google.com`, official Japanese government sites, Apple developer pages, Dribbble or Behance (the research environment's network allow-list refused them), and their shared web-search budget ran out. Read each file's own "access limits" section.
**Legend:** **V** = the worker read the primary source (OpenAI/Google API specs and protos on GitHub, SDK source, pub.dev archives, READMEs) · **P** = seen only through search excerpts or third-party mirrors · **U** = unverified (memory, inference or not found). Treat P and U as to-dos for the first device/live session.

| File | Covers | Strongest evidence | Gaps to close |
|---|---|---|---|
| `research/openai.md` | Realtime translation and speech-to-speech models, auth, WebRTC flow, events, pricing, vision, extraction, retention, shutdown calendar | OpenAI's OpenAPI spec 2.3.0, openai-node 7.66, openai-python 3.61, openai-agents-js, cookbook (`realtime_translation_guide`) | pricing and audio token rates (P: via a price mirror), Realtime retention wording, rate limits for new accounts, official echo guidance, vertical-text limits, translation-session limits and GA status, Live API (`gpt-live-1.1`) not evaluated |
| `research/google-maps.md` | Routes (walk/transit in Japan), Navigation SDK, deep links, Places (New), terms and caching, `google_maps_flutter`, offline, Japan quirks | Google's Routes/Places protos on GitHub, flutter/packages source, pub.dev archives | the transit-in-Japan statement is a search excerpt of Google's FAQ (**P**, corroborated twice); pricing tables (P); caching/attribution policy text (P); Map-ID billing (P); app-restriction headers for REST keys (U); `transitStation` population for Japan (U) |
| `research/japan-facts.md` | Tax-free Refund Method, emergency contacts, quakes/typhoons, entry rules, FX/weather/quake APIs | P2PQuake spec, Frankfurter/fawazahmed0/Open-Meteo READMEs, official-domain search excerpts | no official page opened; customs allowances, IC cards, Shinkansen baggage, ATMs, etiquette, allergens, sakura forecasts **not researched**; click-through list in §10 |
| `research/ui-inspiration.md` | 64 inspiration items, three directions, hybrid recommendation, colours, fonts, contrast | search results (all SEARCH-ONLY); contrast ratios computed by the worker | no page or image was opened; hex values of traditional colours conflict across sources |

## Local verification done by the planner (this session)
* Flutter stable **3.50.1 / Dart 3.14.0** (released 2026-11-20) from Google's release feed; package versions from the pub.dev API on 2026-12-01 (`02-architecture.md` §1).
* `google_mlkit_text_recognition` 1.0.3 README: **iOS recognises Latin only; Japanese needs Android**; ML Kit iOS via SwiftPM needs `-ObjC -all_load` and resource bundles (read directly from the plugin README on GitHub).
* `flutter_webrtc` 1.7.0 README (SwiftPM default with Flutter ≥ 3.44) and `google_maps_flutter` 2.20.0 / `_ios_sdk10` / `_android` READMEs.
* Apple Vision `VNRecognizeTextRequest` revision 3 (iOS 16+) supports Japanese: **P** (WWDC22 session and developer posts via search); fast-vs-accurate language support must be queried at runtime.
* The sandbox could reach only package registries, GitHub raw, Google storage and fonts hosts: no live API call (OpenAI, Google, FX, weather) has been made by anyone during planning.

## Key primary sources (open these first)
* OpenAI: https://github.com/openai/openai-openapi (spec) · https://github.com/openai/openai-cookbook/blob/main/examples/voice_solutions/realtime_translation_guide.mdx · https://github.com/openai/openai-agents-js (`openaiRealtimeWebRtc.ts`) · https://github.com/openai/openai-node (`src/resources/realtime/*`)
* Google: https://github.com/googleapis/googleapis (`google/maps/routing/v2`, `google/maps/places/v1`) · https://developers.google.com/maps/faq (transit statement) · https://developers.google.com/maps/documentation/places/web-service/policies · https://developers.google.com/maps/documentation/urls/get-started
* Japan: https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00028.html · https://www.customs.go.jp/kaigairyoko/taxrefund.htm · https://www.japan.travel/en/plan/emergencies/ · https://www.japan.travel/en/plan/hotline/ · https://www.jnto.go.jp/safety-tips/eng/app.html · https://www.fdma.go.jp/publication/portal/items/portal001_pamphiet_english.pdf
* Flutter plugins: https://github.com/flutter-ml/google_ml_kit_flutter · https://github.com/flutter-webrtc/flutter-webrtc · https://github.com/flutter/packages/tree/main/packages/google_maps_flutter

## Consolidated "verify before release" list
1. OpenAI pricing page and audio-token rates (05 §6); `gpt-realtime-translate` GA status and limits; model availability for the account.
2. Routes TRANSIT in Japan (live test); REST-key app restrictions; Places field-to-SKU table; Map-ID billing (we avoid Map IDs).
3. Tax-free rules, emergency numbers and hours, Japan Helpline digits, Himawari hours (human click-through).
4. Allergen mandatory/recommended lists (Consumer Affairs Agency), alternate notations.
5. Phrasebook Japanese (native speaker). Earthquake text quoted from live JNTO pages.
6. JIS pictogram licensing (we draw our own). ML Kit translation branding guidelines (display requirements). Google attribution on non-map surfaces.
7. Open-Meteo terms if the app is ever distributed or monetised.
