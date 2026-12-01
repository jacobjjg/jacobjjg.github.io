# Feature spec · TODAY (trip hub) + TRIP (itinerary, reservations, checklists)

Modules `features/today`, `features/trip`. Priority **P1**. These make the four hero features feel like one product.

## 1. Trip setup (first run and Settings → Trip)

A 4-step wizard, skippable at every step (everything has sane defaults; the app is fully usable with no trip configured):

1. **Where & when** — destination (Japan, fixed in v1), start/end dates (date-range picker), cities (multi-select: Tokyo · Kyoto · Osaka · Hakone · Nara · Hiroshima · Hokkaido · Okinawa · Other) — used only to set the default map camera, weather locations and checklist hints.
2. **You** — home currency (default from device locale, else USD), UI/interpreter "your language" (English only in v1, shown as a locked chip), units (°C/°F, km/mi), daily budget (optional).
3. **Where you're staying** — add lodging(s) via Places search with date ranges → creates `reservations(kind=hotel)` + a `place` (kind `hotel`) with Japanese name/address cached for Show cards. Skip allowed.
4. **Get ready** — downloads (ML Kit ja⇄en models on Wi-Fi), permission primers (see `settings-onboarding.md`).

## 2. Today screen (hub)

Scrollable column of cards, each independently loading (skeletons, never a full-screen spinner). Order (top → bottom), each card hides itself when empty:

| # | Card | Content / behaviour |
|---|---|---|
| 0 | **Header** | City + local date/time ("Kyoto · Tue 3 Mar · 14:20"), home-time chip ("home 00:20"), weather glyph + temp (Open-Meteo, cached 1 h), **SOS** pill. Greeting is time-of-day aware and generic (no name). |
| 1 | **Next up** | The next itinerary item today (time, title, place, travel-time-from-here, **Navigate** and **Leave by 14:40** chip). Empty → "Nothing planned. Explore nearby?" → Map nearby. |
| 2 | **Quick actions** (4 big tiles) | **Talk** · **Lens** · **Convert** · **Take me home** (opens the lodging Show card with a *Navigate* button). Tiles are the same size as the tab icons' targets and always visible without scrolling. |
| 3 | **Suggestions** | "3 places from your conversations" (Connector inbox) → swipe through chips, Add/Dismiss inline; tap header → full inbox. |
| 4 | **Today's spend** | Ring (spent / daily budget in home currency) + cash on hand + "Add expense". Hidden until the first expense or a budget is set. |
| 5 | **Checklist** | Contextual: before departure → *Pre-trip* (Visit Japan Web, passport validity, eSIM, plug adapter, cash, insurance, Suica plan); during trip → *Daily* ("Hotel key · cash · umbrella · charged phone · today's reservations"). Progress bar; tap row to toggle; "Edit" to add custom items. |
| 6 | **Tip of the day** (P2 GUIDE) | One short cultural/practical tip (rotating, offline). |
| 7 | **Itinerary preview** | Today's remaining items as a compact timeline; tap → Itinerary day. |

Pre-trip mode (before `startDate`): Header shows **countdown** ("12 days to Tokyo"), Next up is replaced by *Flights & first night* (from reservations), checklist first.
Post-trip mode: spend summary + export prompt.

## 3. Itinerary (TRIP)

| ID | Requirement | Acceptance |
|---|---|---|
| TRIP-01 | Day tabs (horizontally scrolling date chips) → vertical **timeline** of items with time, title, place thumbnail, kind icon, duration. Items without a time sit in an "Anytime" group. | Create 5 items; order persists across restarts. |
| TRIP-02 | **Add**: from saved places (multi-select sheet), from search, or free text. Long-press + drag to reorder (`ReorderableListView`), swipe to delete with Undo. | — |
| TRIP-03 | **Travel time between consecutive placed items.** Walking (< 1.5 km, or when the traveller picks it): Routes API WALK, memory cache ≤ 10 min. **Trains: Google's Routes API excludes Japanese transit (`features/map.md` §2)**, so show a clearly labelled **estimate** ("≈ 25 min by train", straight-line `15 min + 2 min/km`) with **Check in Google Maps** (opens the transit URL); no per-leg line/transfer detail unless the M0 probe enables `GoogleRoutesTransit`. Offline → estimate only. | Add two placed items 8 km apart → connector row shows an estimate and the Check link ≤ 1 s; 600 m apart → real walking time ≤ 3 s. |
| TRIP-04 | **Day map**: toggle to see the day's items as numbered pins with a faint connecting polyline; tap pin → place card. | — |
| TRIP-05 | **Leave-by reminders** (local notifications; `flutter_local_notifications` + `timezone`): user toggles per item; fire at `startTime − travelTime − 10 min` (recomputed when travel time refreshes); permission requested on first toggle only. | Schedule persists across app restarts; delivered in Asia/Tokyo time. |
| TRIP-06 | "Plan my day" assist (P2): propose an order for a day's items minimising travel (nearest-neighbour using cached travel times). | — |

## 4. Reservations & vault

| ID | Requirement |
|---|---|
| RES-01 | Add reservation: kind (Flight · Hotel · Train · Restaurant · Activity · Other), title, confirmation code, start/end (with timezone), place (optional), notes, **attachments** (image/PDF via `file_picker`/`image_picker`; copied to app storage; works offline), optional **QR/barcode** image flagged "Show QR" (opens full-screen with max brightness restored on exit). |
| RES-02 | Reservations with dates appear in the itinerary on that day automatically (as `reservation` items) and in Today's *Next up*. |
| RES-03 | **Lodging cards**: the active hotel (by dates) powers **Take me home** and the *Show to driver* card ("ホテル名 · 住所 · 電話"). Japanese name/address are required fields for hotels — if missing, offer to fetch via Places (languageCode `ja`) or paste manually. |
| RES-04 | Share-sheet import (P2): "Share to Tabi" from Gmail/Safari/Maps (text/URL) → pre-fills a reservation or a place (Google Maps URLs resolved through Places). |
| RES-05 | Everything in the vault is excluded from cloud backup by default; Settings → Privacy can include it. |

## 5. Weather
`WeatherClient` (Open-Meteo, optionally `&models=jma_seamless` for JMA data; check that `precipitation_probability` exists for that model or omit `models`): current + 7-day + hourly precipitation for the active city (or GPS if within Japan). **Terms:** the free tier is for **non-commercial** use, fair-use limits (< 10,000 calls/day), and requires a **visible CC BY 4.0 attribution link** next to the data ("Weather data by Open-Meteo.com"): put it in the weather card footer and About; if the app is ever monetised or distributed publicly, buy a plan. Request only needed variables
(`temperature_2m, precipitation_probability, weather_code, wind_speed_10m`, daily `sunrise, sunset, temperature_2m_max/min, precipitation_sum`), `timezone=Asia/Tokyo`.
Cache 1 h in `kv_cache`. Surface: Today header, a small "umbrella" nudge when rain probability ≥ 60% in the next 3 h, itinerary day header glyph. Terms/limits: see `research/japan-facts.md` (verify the free-tier terms before shipping).

## 6. Acceptance summary
Cold start shows Today in ≤ 2 s from local data only; every card works offline from cache; empty states are written, illustrated and actionable; no card ever blocks the quick-action row.
