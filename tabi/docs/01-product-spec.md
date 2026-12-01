# 01 · Product spec — Tabi (旅)

> Working name: **Tabi** (旅, "journey"). Placeholder only; rename freely (the name appears in
> `pubspec.yaml`, bundle IDs, store listing, and `lib/app/brand.dart`).
> Status: **plan v1 — awaiting design-direction approval** (see `design/inspiration.md`).

## 1. Vision

A single, beautiful, one-handed pocket companion for a trip to Japan that replaces five apps:
a **live interpreter**, a **camera translator**, a **currency converter**, a **map with memory**,
and a **trip hub**. The four things the traveller asked for are the heart of the product:

1. **Talk** — speak, and a locked English⇄Japanese interpreter (OpenAI's purpose-built `gpt-realtime-translate` voice model) speaks back.
   *Translation only.* It never chats, never answers questions, never obeys what it overhears.
2. **Lens** — point the camera at a sign, menu, label or price tag and read it in English *immediately*.
3. **Yen** — the fastest possible ¥ ⇄ home-currency converter.
4. **Map** — Google Maps with saved places, directions, and "show this to the taxi driver".

…and the idea that ties them together, which is what makes this more than four tools in a trench coat:

> **The Connector.** What you hear and see becomes places on your map. A local says
> "you should try Ichiran in Shibuya" → one tap puts it on the map, with their words attached.
> A local explains the way to the station → the steps are captured, translated, and followable.

## 2. Who it's for and where it's used

**Primary user:** an English-speaking traveller with little or no Japanese, on a specific trip
(dates, cities and hotels are known), using their own phone with mobile data (eSIM / roaming / pocket Wi-Fi).
Possibly shared with 1–3 travel companions later.

| Moment | What the user needs in under 5 seconds |
|---|---|
| Train station, rush hour | Which exit? Where's the platform? → Lens on a sign; Map route; ask staff via Talk |
| Restaurant, Japanese-only menu | Read the menu, spot allergens/pork, order → Lens Menu mode → Order card |
| Convenience store / shop | Is ¥1,980 expensive? Does tax apply? → Yen / Price Lens |
| Street, lost | Ask the way and *remember* the answer → Talk + Connector (Local directions) |
| Taxi at night | "Take me here" in Japanese, big and clear → Map → Show to driver |
| Hotel front desk | Late check-in, luggage, a problem → Talk (Hotel context) |
| Pharmacy / clinic | Read a label; explain symptoms → Lens (Label), Talk (Medical context), SOS |
| Emergency | 110 / 119, where am I (in Japanese), medical card → SOS |

## 3. Product principles (use these to settle design arguments)

1. **One tap to the hero action.** Talk, Snap, Convert, Navigate. No logins, no menus in the way.
2. **Glanceable outdoors.** Big type, high contrast, ≥48 dp targets, works in glare and at night, one-handed (thumb zone).
3. **Show it to a local.** Anything a Japanese person might need to *read* has a full-screen, high-contrast "Show" mode.
4. **Degrade, don't die.** Weak signal / offline: say what still works, keep it working (see §7 offline matrix).
5. **Calm and local.** Warm, quiet, Japanese-influenced visual language; no dark patterns, no ads, no streaks.
6. **Private by default.** Data lives on the phone. Only what a feature needs is sent to OpenAI / Google, after explicit consent, and never to anything we run (our tiny proxy sees no audio, photo, or transcript).
7. **Honest about AI.** Machine translation can be wrong. Safety-critical flows (SOS, allergies, medicine) show disclaimers and prefer curated, verified content over generated text.

## 4. Scope — feature inventory

Priority: **P0** = the traveller's explicit asks (must ship in v1.0) · **P1** = completes the product (ship in v1.0 if at all possible) · **P2** = delight / later.

| ID | Feature | Pri | Module | Spec |
|---|---|---|---|---|
| TALK | Live voice interpreter EN⇄JA (OpenAI Realtime over WebRTC), locked language pair, auto + hold-to-talk, face-to-face layout, transcript, show-to-local, history, cost meter | P0 | `talk` | `features/talk.md` |
| LENS | Camera translator: Live overlay (on-device), Snap, **AI Enhance**, Menu mode + **Order card**, Prices mode, label/medicine mode | P0 | `lens` | `features/lens.md` |
| YEN | Currency converter (JPY⇄home), offline rates, 万/千 keys, tax helper, card-fee adjust, Price Lens | P0 | `money` | `features/money.md` |
| MAP | Google Map, search, saved places & lists, **walking routes in-app**, **trains and turn-by-turn via Google Maps hand-off** (Google's Routes API excludes Japanese transit), Show-to-driver, Take-me-home, nearby essentials | P0 | `map` | `features/map.md` |
| CONN | Connector: Talk/Lens → Map (place suggestions, local directions) and Map → Talk ("Ask a local") | P0 | `connector` | `features/connector.md` |
| TODAY | Trip hub: next-up, weather, quick actions, suggestions inbox, checklists, spend ring | P1 | `today` | `features/today-trip.md` |
| TRIP | Itinerary by day, reservations vault (offline docs/QR), lodging cards, leave-by reminders | P1 | `trip` | `features/today-trip.md` |
| PHRASE | Offline phrasebook (~150), TTS, show mode, allergy & dietary cards, "staff may ask you" cards | P1 | `phrasebook` | `features/phrasebook-safety.md` |
| SAFE | SOS (110/119/hotlines), Where-am-I (in Japanese), medical card, quake/typhoon guidance | P1 | `safety` | `features/phrasebook-safety.md` |
| EXP | Expense log, daily budget, cash on hand, CSV export | P1 | `money` | `features/money.md` |
| ONB | Onboarding: consent, permissions primer, trip setup, model downloads | P1 | `onboarding` | `features/settings-onboarding.md` |
| SET | Settings, privacy, diagnostics, cost meter, accessibility | P1 | `settings` | `features/settings-onboarding.md` |
| OFFL | Offline/low-connectivity behaviour + banner | P1 | `core` | `features/settings-onboarding.md` |
| GUIDE | "Japan 101" micro-guides (etiquette, konbini, trains, onsen) + contextual tips | P2 | `guide` | `features/settings-onboarding.md` |
| STAMP | Visit stamps (goshuin-style) + day journal with auto-pinned photos | P2 | `journal` | — |
| OFFTALK | Offline interpreter fallback (platform STT → ML Kit → TTS) | P2 | `talk` | `features/talk.md` §offline |
| WIDGET | Home-screen widgets, quick actions, iOS Action Button / Siri shortcut to Talk, Live Activity for navigation | P2 | `platform` | — |
| SHARE | Share lists/itinerary with companions (needs backend) | P2 | — | — |
| PACKS | Other destinations via Destination Packs (Korea, Taiwan, …) | P2 | `core/destination` | `02-architecture.md` §Destination packs |

### Non-goals for v1
Accounts/login, social features, booking/payments, ads/monetisation, interpreter languages other than EN⇄JA,
iPad/tablet-optimised layouts, Android Auto / CarPlay, wearables, Windows/macOS/web builds.

## 5. Information architecture

Bottom navigation, 5 tabs (go_router `StatefulShellRoute`, state preserved per tab). **Talk is the centre, raised.**

```
[ Today ]  [ Map ]  [ ( Talk ) ]  [ Lens ]  [ Yen ]
```

* The tab label for money comes from the destination pack (`Yen` for Japan, `Money` otherwise).
* Global affordance on every tab: a small **SOS** pill (top-right, safe-area aware) → SOS sheet (long-press not required).
* Secondary routes (pushed over tabs): Place detail, Route preview/follow, Show card (full-screen), Phrasebook, Itinerary day,
  Reservation, Expenses, Settings, Onboarding, Suggestions inbox, Local-directions follow.

```
Today ── Itinerary day ── Reservation ── Checklists ── Weather ── Suggestions inbox ── Expenses
Map ──── Search ── Place card (sheet) ── Lists ── Route preview ── Follow ── Show-to-driver ── Nearby
Talk ─── Live (chat | face-to-face) ── History ── Phrasebook (tab inside Talk) ── Show-to-local
Lens ─── Live | Snap | Menu | Prices ── Result sheet ── Order card ── History
Yen ──── Converter ── Tax-free helper ── Expenses ── Cash on hand ── Coin & bill guide
```

## 6. Key user journeys (acceptance walk-throughs for QA)

**J1 — Ask a local for directions (the Connector showcase).**
Map → select "Tokyo Station" → *Ask a local* → card shows "すみません、東京駅への行き方を教えていただけますか。" + audio →
Talk opens in *Directions* context with destination pinned → user speaks / local answers in Japanese →
translation streams (EN large, JA small) → a **Directions card** appears: ① Go straight ~100 m ② Left at the 7-Eleven ③ Station on your right →
user taps **Follow** → steps become a big-text checklist; destination is on the map with the route preview and a "Open in Google Maps" button.

**J2 — Order dinner.** Lens → Menu → shoot 2 photos → dishes list (JP, romaji, EN, ¥ and $, allergen chips) →
tap items to add → **Order card** (Japanese list, quantities, total) → show to staff → *Log expense*.

**J3 — Taxi at night.** Map → saved place → **Show to driver** (huge JP name + address, "Please take me here", Call-venue button) →
or Today → **Take me home** (hotel card). Works with no data for the hotel and for any place where the traveller saved an **offline card** (their own text; see the Google storage rules in `features/map.md` §5).

**J4 — Konbini.** Yen: type 1,980 → shows $13.xx and "(+10% if tax not included)". Price Lens: point at shelf tags → overlays.

**J5 — "Someone recommended a place."** In Talk the local says "渋谷の一蘭がおいしいですよ" → a chip appears
*"📍 Ichiran Shibuya — recommended"* → tap **Add** → pin on Map in list *Recommended by locals* with the quote saved.

**J6 — Plan tomorrow.** Today → Itinerary → Day 3 → add from saved places → drag to order → travel times between stops appear → *Leave-by* reminder set.

## 7. Non-functional requirements

### 7.1 Performance budgets (measure on a mid-range device: iPhone 12 / Pixel 6a)
| Area | Budget |
|---|---|
| Cold start → interactive Today | ≤ 2.0 s (no network in the critical path) |
| Tab switch | ≤ 100 ms, state preserved |
| Talk: open tab → stream(s) ready (mic armed) | ≤ 1.5 s p50 on LTE/5G (≤ 0.8 s with a cached secret); pre-warm on tab focus |
| Talk: first translated words after a short phrase begins | **target** ≤ 1.5 s p50 *(the interpretation model waits for enough context; measure in the M1 spike and replace this number with the measured p50/p95)* |
| Talk: first translated audio after a short phrase ends | **target** ≤ 2.0 s p50, ≤ 3.5 s p95 *(same: measure, then lock)* |
| Lens Live: overlay refresh | ≥ 4 fps; ≤ 250 ms per frame OCR+translate (Android) / ≤ 300 ms (iOS) |
| Lens Snap: shutter → on-device overlay | ≤ 600 ms |
| Lens Enhance (AI): first streamed content | ≤ 2.0 s p50, ≤ 4.0 s p95 |
| Yen: keypress → updated result | ≤ 1 frame (16 ms) |
| Map: autocomplete first results (after 250 ms debounce) | ≤ 500 ms p50 |
| Map: walking route compute | ≤ 2.0 s p50 |
| Jank | < 1% frames > 16 ms in Today/Map/Yen; Lens Live may not drop UI below 50 fps |

### 7.2 Offline matrix (what must work with **no** connection)
| Works fully offline | Degrades | Needs connection |
|---|---|---|
| Yen (cached rate + label), Phrasebook (+TTS), SOS & cards, Saved places (cached ≤30 d), Itinerary, Reservations vault, Expense log, Lens Live/Snap overlay (on-device OCR + ML Kit translate once models downloaded), Show cards | Map (tiles may be cached by the SDK transiently; no new search/routing) → show saved places list + "Open Google Maps offline area" helper; Talk → P2 offline fallback; Weather → last cached | Talk (Realtime), Lens Enhance, Connector extraction, Places search/details, Routes, FX refresh |

A persistent, unobtrusive **connectivity banner** states the current mode and what is affected (never a blocking modal).

### 7.3 Accessibility
Dynamic type to 200% without clipping (layouts must reflow; no fixed-height text), full TalkBack/VoiceOver labels,
contrast ≥ 4.5:1 body / 3:1 large (also verified in dark mode), touch targets ≥ 48×48 dp, reduce-motion respected,
haptics optional, no information by colour alone (categories pair colour + pictogram), captions for all spoken output.

### 7.4 Privacy & security (summary — details in `02-architecture.md` §Security)
No analytics SDKs. No accounts. Secrets never in source or the binary. Ephemeral OpenAI tokens only on-device.
Mic/camera indicators always visible while live. "Delete all my data" works in ≤ 2 taps.
Explicit consent screen before the first use of any cloud AI feature (also required for App Store review if distributed).

### 7.5 Platforms
iOS **16.0+** (Apple Vision Japanese OCR requires iOS 16; ML Kit requires 15.0; Google Maps SDK iOS 15+/16+), Android **8.0+ (API 26)**.
Flutter **3.50.1 stable / Dart 3.14** (verified 2026-12-01). Portrait-first; Lens/Show cards allow landscape.

## 8. Success criteria (field test checklist for the traveller)

The trip is the test. Before departure the app must pass `docs/08-testing-verification.md` §Field test:
translation round-trip in a noisy room; menu photo in dim light; converter agrees with the bank rate within the chosen margin;
saved places survive airplane mode; battery ≥ 6 h mixed use with maps on; interpreter daily cost under the user's cap.

## 9. Glossary

*Destination pack* — bundle of country data (language, currency, emergency numbers, phrasebook, tax rules) the app is configured from.
*Show card* — full-screen, high-contrast, rotate-able card meant to be read by another person.
*Enhance* — upgrading an on-device result with the cloud vision model.
*Insight* — a structured fact extracted from a transcript (place, recommendation, direction steps).
*Suggestion* — an insight awaiting the traveller's accept/dismiss.
