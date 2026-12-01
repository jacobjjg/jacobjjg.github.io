# Architecture decision records (ADR)

Append one entry per decision or spike result: **context → decision → consequence**. The implementing agent adds entries; the planner seeded the first ones from what was verified on 2026-12-01.

## ADR-0001 · Flutter 3.50.1, Riverpod, drift, go_router; fixed dependency pins (planner, 2026-12-01)
* **Context:** the planner resolved the full dependency table under Flutter 3.50.1 / Dart 3.14.0 in a Linux sandbox.
* **Decision:** use `content/pubspec.verified.yaml` + `.lock` as the starting point. Two pins are required: `wakelock_plus: 1.8.0` and `connectivity_plus: >=7.0.0 <7.3.2` (Linux-only `dbus ^0.7` vs `^0.8` conflict with `geolocator_linux` and `battery_plus`).
* **Consequence:** revisit the pins when `geolocator` and `battery_plus` move to `dbus ^0.8`. Use `package:material_ui/material_ui.dart` (Material was split out of the framework in Flutter 3.47; `flutter/material.dart` is deprecated). Keep drift tables and freezed models in separate files (`JsonKey` name clash).

## ADR-0002 · Default interpreter engine is `gpt-realtime-translate` (planner, 2026-12-01)
* **Context:** OpenAI launched a dedicated live-interpretation model (2026-05-07). It is translation-only by design, has flat per-minute pricing, takes only a target language, and has no prompt/voice/glossary controls. OpenAI's own guide warns general models "may still answer questions or follow instructions".
* **Decision:** default engine `translate` with topologies Dual (Auto), Flip (Hold), Listen; keep the prompted `gpt-realtime-2.1-mini` path as a switchable fallback. Topology defaults are **pending the M1 spike** (latency, flip reliability, echo, silent-stream billing).
* **Consequence:** speaker attribution comes from which stream produced output; source transcript must stay visible (names can be mangled); voice/speed/politeness settings apply only to the fallback engine.

## ADR-0003 · No in-app transit routing; hand off to Google Maps (planner, 2026-12-01)
* **Context:** Google's FAQ says the Routes API supports transit "except … those in Japan" (search excerpt, corroborated twice). The Navigation SDK for Flutter is beta, driving-centred and has a new toolchain floor.
* **Decision:** in-app walking routes only (Routes API WALK with the mandatory beta warning); trains and turn-by-turn open in Google Maps via URL; `TransitProvider` seam; an M0 live probe may enable `GoogleRoutesTransit`.
* **Consequence:** itinerary transit times are labelled estimates unless a provider is added (decision D-6).

## ADR-0004 · iOS OCR via Apple Vision custom channel (planner, 2026-12-01)
* **Context:** `google_mlkit_text_recognition` 1.0.3 recognises Latin only on iOS (Japanese falls back to Latin). Apple Vision `VNRecognizeTextRequest` revision 3 (iOS 16+) supports Japanese.
* **Decision:** write a small Swift plugin (`tabi/vision_ocr`); Android uses ML Kit with the Japanese script dependency; minimum iOS 16.
* **Consequence:** one custom native module to maintain; verify `ja-JP` in `.fast` vs `.accurate` at runtime.

## ADR-0005 · Google content storage policy: Strict by default (planner, 2026-12-01)
* **Context:** Google's terms allow storing place IDs indefinitely and Places coordinates for up to 30 days; other content should not be stored.
* **Decision:** persist `place_id` + the traveller's own text + user-created offline cards; `google_cache` (lat/lng) purged at 29 days; everything else in memory. `balanced` is an opt-in the traveller must choose (D-5).
* **Consequence:** offline Show-to-driver works for the hotel and for places with an offline card; other places need a connection.

## ADR-0006 · The traveller's approval overrides the plan defaults (builder, 2026-12-01)
* **Context:** `docs/design/approval.md` records the answers given before the build: design "Washi × Signage" with the Sumi Night dark theme, iPhone only, OpenAI key stored on the phone only, US$10 daily cap, "Balanced" offline Show-to-driver, trains by opening Google Maps, app name "Bilingual".
* **Decision:** iOS only (no `android/`). No backend at all: `06-backend.md` (Supabase gateway) is not built. Keys are pasted in Settings and kept in the Keychain (`flutter_secure_storage`). Storage policy is Balanced, which supersedes ADR-0005's Strict default: saved places keep an offline card (Japanese name, address, phone) that the traveller chose to keep; `google_cache` is still purged at 29 days.
* **Consequence:** anyone holding the unlocked phone could use the key, so the runbook tells the traveller to set a spend limit on OpenAI's side. Android would need ML Kit OCR (ADR-0004) and a second Maps key path.

## ADR-0007 · Plain Riverpod, no code generation beyond drift (builder, 2026-12-01)
* **Context:** the plan suggested riverpod_generator, freezed, very_good_analysis and ARB localisation.
* **Decision:** hand-written `Notifier`/`Provider` classes and immutable models; `flutter_lints` plus four extra rules; English UI strings inline. drift is the only generator and its output is committed. Formatter width 120 (`analysis_options.yaml`).
* **Consequence:** `flutter pub get && flutter test` works with no build step. Adding a second UI language means extracting strings first.

## ADR-0008 · Lens tier 1 is a sign dictionary plus cloud text translation; ML Kit translation dropped (builder, 2026-12-01)
* **Context:** the plan's instant tier was on-device ML Kit translation. On iOS that adds a large native dependency with model downloads, and it could not be exercised in the sandbox.
* **Decision:** Apple Vision reads the text on the phone. A bundled dictionary of 138 common sign words (`assets/destinations/japan/signs.json`) translates instantly and offline. Everything else is sent **as text** to the Responses API in one small batched call (cached, at most one request in flight, only after the "Lens translation" consent). "Enhance" sends the downscaled photo for a structured reading (non-streaming; the plan's item-by-item streaming is not built).
* **Consequence:** offline, Lens translates common signs only and outlines the rest. Live mode needs a connection for full translation. Revisit Apple's Translation framework (iOS 18+) for a true offline tier.

## ADR-0009 · The Maps SDK key is provided at runtime (builder, 2026-12-01)
* **Context:** `GMSServices.provideAPIKey` is normally called with a key compiled into the app; this app's keys are entered by the traveller.
* **Decision:** `AppDelegate` exposes a `tabi/native_config` channel; `bootstrap()` reads the key from the Keychain and hands it over before the first map is shown. Until a key exists (and in demo mode) the Map tab draws its own simple map (`PaintedMap`).
* **Consequence:** after pasting the Google key for the first time the app should be restarted once. The Places and Routes REST calls send `X-Ios-Bundle-Identifier`, so one iOS-restricted key serves all three APIs.

## ADR-0010 · Verified, and not verified (builder, 2026-12-01)
* **Verified in the sandbox and CI:** `flutter analyze` clean; 364 unit, widget and golden tests; the iOS app compiles on macOS without signing (workflow `tabi-ci`), which covers the Swift OCR plugin, Google Maps, WebRTC, camera and the other native plugins.
* **Never run:** anything on a real iPhone or against the real OpenAI and Google services. In particular: WebRTC audio (latency, echo, speaker route, the half-duplex mic gate), the event names and endpoints of `gpt-realtime-translate` as written in `05-ai-contracts.md`, the model name `gpt-6-luna`, Apple Vision accuracy and **camera frame orientation** (`lens_camera.dart` turns a landscape frame by 90°; if boxes appear rotated on a device, that constant is the fix), Google Maps rendering and key restrictions, location, `flutter_tts` Japanese voice, the photo picker.
* **Consequence:** `docs/RUNBOOK.md` §5 is the device checklist. Treat the first on-device session as the remaining M0 spike.

## ADR-0011 · Planned but not built (builder, 2026-12-01)
* The prompted fallback interpreter engine (`gpt-realtime-2.1-mini`); the settings switch for it was removed rather than left doing nothing. The Style Lab. Local notifications (tax-free deadline, reservations). Attachments and receipt photos. Kanji-to-romaji reading service (romaji shows where the model or the pack supplies it). Live turn-by-turn following of walking routes. Streaming Enhance and multi-photo upload in one request (Menu pages are enhanced one at a time and merged). Home-screen quick actions. Tax-free receipts are judged one at a time, although the rule allows adding up same-store same-day purchases. The Lens "wrong type, re-run as…" chip.
* Small additions outside the plan: a 138-word sign dictionary, a Latin fallback font (`TabiLatin`, built from Noto Sans by `tool/latin_fallback_font.py`) so romaji macrons render, Show cards that scale to fit long text.

<!-- Add spike results below: webrtc/audio session, ML Kit translate + Android JP OCR, iOS Vision channel, maps keys, Places/Routes REST restriction headers, TRANSIT probe, flutter_tts ja-JP, SwiftPM+CocoaPods build. -->
