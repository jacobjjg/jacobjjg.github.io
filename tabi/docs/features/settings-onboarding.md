# Feature spec · ONB (onboarding), SET (settings & privacy), OFFL (offline), A11Y, GUIDE (P2)

Modules `features/onboarding`, `features/settings`, `core/net` (connectivity). Priority **P1**.

## 1. Onboarding (first launch; ≤ 90 seconds to a usable app)

| Step | Screen | Rules |
|---|---|---|
| 1 | **Welcome** — logo, one line ("Your pocket interpreter, guide and wallet for Japan"), *Get started*. | No sign-up. Language chip shows English (locked v1). |
| 2 | **Connect** — pick how AI features are powered: **Tabi server** (enter invite code) or **My own OpenAI key** (paste; stored in Keychain/Keystore). "Skip for now" = offline-capable mode (Yen, Phrasebook, Map saved places, Lens on-device). | Validate with a cheap call (mint a Realtime secret / list models). Show friendly errors. |
| 3 | **What leaves your phone** — the consent screen (copy below). One toggle per capability: *Voice interpreter (audio → OpenAI)*, *Photo enhance (photo → OpenAI, only when you tap Enhance or enable auto)*, *Place detection (transcript text → OpenAI)*, *Place search & directions (queries → Google)*. Defaults ON for the first and last two only after the user taps *I understand*; photo auto-enhance default OFF. | Required for App Store review if distributed; store consent version + timestamp. |
| 4 | **Trip** — the wizard in `today-trip.md` §1 (skippable). | |
| 5 | **Permissions primers** — one screen per permission *just before first use*, not all at once: Microphone (when first opening Talk), Camera (first Lens open), Location (first Map open / "Near me"), Notifications (first reminder toggle). Each primer: icon, one sentence, "Not now" always available. | |
| 6 | **Downloads and checks** — "Offline translation (ja⇄en, ~30–40 MB per model)" with Wi-Fi-only default, progress, retry, size shown; the app is usable while it downloads. Also: **Japanese voice check** (is a `ja-JP` TTS voice installed? if not, show the system steps) and an **optional prompt to install JNTO's Safety tips app** (earthquake/tsunami alerts). | `OnDeviceTranslatorModelManager`, `isWifiRequired: true` (Android enforces). |
| 7 | **Ready** — three tiles (Talk / Lens / Map) with a 1-line hint each. | |

### Consent copy (final wording; keep plain and short)
> **What leaves your phone**
> Tabi works best online. To translate your voice, Tabi streams microphone audio to OpenAI while the interpreter is on. To enhance a photo, it sends that photo to OpenAI only when you tap **Enhance**. To spot places in a conversation, it sends the translated text (not audio) to OpenAI. Maps, search and directions use Google. Nothing is sent to Tabi's own server except a small request to start a session. Your history stays on this phone.
> Machine translation can be wrong. For emergencies, medicine or legal matters, use the SOS tab and ask a person.

### Permission rationale copy
* Microphone: "Tabi listens only while the interpreter is on, so it can translate what you and the other person say."
* Camera: "Tabi reads signs, menus and prices through the camera. Photos stay on your phone unless you tap Enhance."
* Location: "Tabi uses your location to find places near you, show you on the map and tell staff where you are. It never tracks you in the background."
* Notifications: "To remind you when it's time to leave for your next stop."

## 2. Settings (information architecture)

```
Settings
├─ Trip                      (dates, cities, lodging, budget, home currency)
├─ Interpreter               engine (Interpreter ✓ = gpt-realtime-translate / Flexible = prompted speech-to-speech), mode default (Auto / Hold / Listen), layout default,
│                            speak English aloud (Auto/On/Off), idle disconnect (60/90/300 s), keep screen awake, romaji on/off, keep source transcripts on (needed for place detection),
│                            [engine Flexible only] voice (marin/cedar/…), speaking speed (0.8–1.2×, default 0.95), politeness (Polite ✓ / Casual)
├─ Lens                      auto-enhance (off), save photos (off), overlay style (Replace / Subtitle), language packs (status + delete), battery saver
├─ Money                     my card's foreign fee %, rounding display, manual rate, tax defaults
├─ Map                       trains open in (Google Maps ✓ / Apple Maps), units, map style (Day/Night/Auto), Google content policy (Strict ✓ / Balanced), Offline help (how to save areas in Google Maps)
├─ Privacy & data            consent toggles, retention (7/30/90/forever), keep photos, include vault in backup, export my data (JSON/CSV), **Delete all my data**
├─ Usage & cost              today / trip totals per feature, daily cap (default $5, editable), cap behaviour (warn / block)
├─ Appearance & access.      theme (Light / Dark / Auto-by-sunset), text size follows system + in-app multiplier, reduce motion, haptics, high-contrast
├─ Connection                gateway (Tabi server / My key), invite code, key test, "What works offline"
├─ Safety                    medical card, emergency contact, embassy
└─ About                     version (tap ×7 → Demo mode & Diagnostics), licences, **Google Maps attribution**, ML Kit translation attribution, **Open-Meteo attribution link**, JMA / P2PQuake credits if used, data sources, "Report a problem" (copies redacted diagnostics)
```

## 3. Offline & connectivity (OFFL)
* `ConnectivityService` merges `connectivity_plus` with a **reachability probe** (cheap HEAD to the gateway/`1.1.1.1`-class endpoint every 20 s while foreground, 3 s timeout): state ∈ `online | weak | offline`.
* A 28 dp **banner** slides under the status bar on change: *"Weak signal — voice may lag"* / *"Offline — Lens (on-device), Phrasebook, Yen and saved places still work."* Tapping opens the offline matrix (`01-product-spec.md` §7.2). Never a modal.
* Features check capabilities via `ref.watch(capabilitiesProvider)` and disable only what's impossible (with an explanatory disabled-state label), never hide.
* Requests that fail while offline are **queued** only when idempotent and cheap (extraction, reading); Talk never queues audio.
* "Download offline map" helper: a button in Map settings that opens Google Maps (deep link) with instructions to save an offline area (Google's SDK terms disallow caching tiles ourselves — see `map.md`).

## 4. Accessibility (A11Y) — checklist per screen (part of Definition of Done)
Semantics labels on every icon button and custom painter overlay (`Semantics(label:…)`), reading order logical, focus visible, dynamic type 100–200% passes golden tests at 1.0/1.5/2.0 text scales,
contrast verified for both themes by a unit test that checks token pairs (≥ 4.5:1 text, ≥ 3:1 large/graphics), motion honours `MediaQuery.disableAnimations`,
all gestures have button alternatives (e.g., swipe-to-delete also in an overflow menu), voice states announced (`SemanticsService.announce`: "Listening", "Translating", "Speaking").

## 5. GUIDE — "Japan 101" (P2)
Card-based micro-guides (offline, ≤ 60 words each + pictogram): *Trains & IC cards · Konbini · Vending machines · Eating etiquette · Onsen · Shrines & temples · Trash · Tipping & cash · Tax-free · Earthquakes*.
Contextual surfacing: opens at the right moment (e.g., arrive at a station → "How to tap in/out"). Content is written from official/JNTO sources (see `research/japan-facts.md`) and shown with "Last verified".
