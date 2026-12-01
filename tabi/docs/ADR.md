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

<!-- Add spike results below: webrtc/audio session, ML Kit translate + Android JP OCR, iOS Vision channel, maps keys, Places/Routes REST restriction headers, TRANSIT probe, flutter_tts ja-JP, SwiftPM+CocoaPods build. -->
