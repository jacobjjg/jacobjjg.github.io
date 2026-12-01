# Bilingual: a pocket interpreter, camera translator, map and wallet for a Japan trip

A Flutter app for iPhone (iOS 16+). Internal code name `tabi`. It talks straight to OpenAI and Google with **your own keys**, which are stored only in the iPhone Keychain. There is no server and no account.

**To install it and put your keys in, read [`docs/RUNBOOK.md`](docs/RUNBOOK.md).**

## What it does

| Tab | |
|---|---|
| **Talk** | Live English ⇄ Japanese voice interpreter on OpenAI's `gpt-realtime-translate` (translation only, never chat). Auto (hands-free), Hold-to-talk, Listen (subtitles), face-to-face split screen, full-screen text to show someone. Stops by itself when idle and tracks cost against a daily cap. |
| **Lens** | Point the camera at Japanese. Common signs translate instantly on the phone; other text and **Enhance** use the AI. Menu mode builds a dish list with allergen warnings and a Japanese order card. Prices mode shows each price in your currency and keeps a basket. |
| **Yen** | Fast ¥ ⇄ home-currency keypad with tax and card-fee adjust, offline rates, expenses, and a tax-free refund helper. |
| **Map** | Google Maps with saved places, walking routes, trains by hand-off to Google Maps, **Show to driver**, **Take me home**, **Ask a local**. |
| **Connector** | When someone recommends a place or gives directions in Talk, it appears as a suggestion to add to the map, or as a step-by-step directions card. |
| **Today** | Trip overview, weather, itinerary, checklists, spend so far, SOS with emergency numbers, allergy and medical cards, a 140-phrase phrasebook. |

**Demo mode** (Settings → Demo mode) runs every screen with sample data and sends nothing anywhere. Use it to look around before adding keys.

## Where things are

| Path | |
|---|---|
| `lib/app/` | App root, router, tab shell, cross-feature wiring |
| `lib/core/` | Design system, database, settings, keys, OpenAI and Google clients, OCR |
| `lib/features/` | One folder per feature: `talk`, `lens`, `map`, `connector`, `money`, `today`, `trip`, `phrasebook`, `safety`, `settings`, `onboarding` |
| `packages/tabi_vision_ocr/` | Small Swift plugin: Apple Vision text recognition (Japanese) |
| `assets/destinations/japan/` | Phrases, sign dictionary, emergency numbers, allergens, tax-free rules, checklists |
| `test/` | Unit, widget and screenshot ("golden") tests. `flutter test` runs them all. |
| `docs/` | The plan this was built from, [`RUNBOOK.md`](docs/RUNBOOK.md), and [`ADR.md`](docs/ADR.md) (decisions, and where the build differs from the plan) |

## Develop

```bash
cd tabi
flutter pub get
flutter analyze
flutter test                      # add --update-goldens after an intended visual change
flutter run --dart-define=TABI_MOCK=true   # demo data, no keys needed
```

Flutter 3.50.1. The only generated code is the drift database (`dart run build_runner build`, output committed). CI (`.github/workflows/tabi-ci.yml`) analyses, tests, and compiles the iOS app without signing.
