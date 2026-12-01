# Feature spec · YEN (currency converter) + EXP (expenses)

Module `features/money`. Tab label from the destination pack (`Yen`). Priority: **P0** (converter), **P1** (expenses, tax-free helper, cash).

## 1. Converter — the screen that must feel instant

### Layout (portrait, thumb-zone first)
```
┌────────────────────────────┐
│ ¥  JPY            1,980    │  ← active field, 56 sp numerals, right-aligned, tabular figures
│         ⇅                  │  ← swap (haptic tick)
│ $  USD            13.03    │  ← derived, 40 sp, muted until it becomes active
│ 1 USD = ¥152.00 · ECB · today   [● live | ○ offline 3 h]│
│ [¥100][¥500][¥1,000][¥3,000][¥5,000][¥10,000] →          │  ← preset chips (horizontal scroll)
│ Tax: ( Included | +10% | +8% )                           │
│ ┌───┬───┬───┬───┐                                         │
│ │ 7 │ 8 │ 9 │ ⌫ │   long-press ⌫ = clear                  │
│ │ 4 │ 5 │ 6 │ 千 │   千 ×1,000                             │
│ │ 1 │ 2 │ 3 │ 万 │   万 ×10,000                            │
│ │ 00│ 0 │ . │ ✓ │   ✓ = "Log expense" (opens sheet)       │
│ └───┴───┴───┴───┘                                         │
│ [📷 Price Lens]            [Rule of thumb ▾] [Tax-free ▸] │
└────────────────────────────┘
```
* The keypad is **bottom-anchored and large** (key ≥ 64 dp tall); the whole screen is usable one-handed.
* `.` is enabled only when the active currency has decimals (USD yes, JPY no).
* Numerals use **tabular figures**; width never jumps while typing.
* Haptic `selectionClick` on keys, `lightImpact` on swap, `mediumImpact` on ✓.

### Behaviour
| ID | Requirement | Acceptance |
|---|---|---|
| YEN-01 | JPY ⇄ home currency (from trip, default USD); swap flips which field is active and keeps the amount's *value*. | Type 1980 → shows $13.03 at fixed rate 152.0; swap → active is USD 13.03, JPY shows ¥1,981 (rounding rule below). |
| YEN-02 | **千 / 万 keys** act as multipliers on the number being typed, then start a new term: `3 万 5 千` = 35,000. Expression line shows `3万 5千`. | Typing 3,万,5,千 → ¥35,000 → $230.26. ⌫ removes last term/digit. |
| YEN-03 | Presets set the amount (tap) or add to it (long-press). | Tap ¥5,000 → 5,000. |
| YEN-04 | Tax segmented control: *Included* (default) / *+Standard* / *+Reduced* (takeout food). **Rates are data with validity dates** (`taxfree.json` → `taxRates`): standard **10%**; reduced food **8% today**, with a **pending cut to 1% from 2027-04-01** that was *not enacted as of 2026-12-01* **[P]**. The labels and values come from the rate valid on the **purchase date** (today), never hard-coded; when a pending change exists show a small "rate may change on 1 Apr 2027" note. Eat-in food and alcohol are 10% even in a food shop **[V]**. When not Included, show both the tax-excluded and tax-included prices ("¥1,800 → ¥1,980 with 10% tax") and convert the tax-included figure. Rounding: **floor to yen** (document in code). | 1,800 +10% → ¥1,980. |
| YEN-05 | **Card-fee adjust**: Settings → Money → "My card's foreign fee %" (default 0). When > 0, show second line "≈ $13.42 with 3% fee". | 13.0263 × 1.03 = $13.42. |
| YEN-06 | Rates: fetch on app open and every 6 h while foreground; cache last good in `fx_rates`; always show source + age; if age > 24 h show amber "offline rate"; if > 7 d, red + prompt to refresh. Manual override ("Use my own rate") in Settings. | Airplane mode → still converts; badge says offline with age. |
| YEN-07 | Rounding: JPY → integer (half-up); USD/EUR/GBP → 2 dp half-up; others per ISO minor-unit table (use `intl`'s `NumberFormat.simpleCurrency`). Math in `Decimal`. | Table-driven unit tests below. |
| YEN-08 | **Rule-of-thumb strip** (collapsible): ¥100 · ¥500 · ¥1,000 · ¥5,000 · ¥10,000 · ¥50,000 in home currency at the current rate. | Values match rate. |
| YEN-09 | **Price Lens**: opens `lens` in *Prices* mode; tapping an overlay badge sends that amount back to the converter. | See `lens.md` §Prices. |
| YEN-10 | Max entry ¥99,999,999; leading zeros collapse; pasting is not supported. | — |
| YEN-11 | **Multi-currency (P2)**: up to 2 extra currencies shown as small rows under the pair (for travel companions from other countries). | — |
| YEN-12 | Quick action ("Convert") on the app icon and a deep link `tabi://yen?amount=1980`. | — |

### FX sources and fallback chain (read from the specs; **no live call was possible from the research sandbox**, so test each URL in M5) — details `research/japan-facts.md` §8a
1. **Primary: Frankfurter v2** (open source, no key, daily) **[V spec]**: `GET https://api.frankfurter.dev/v2/rate/JPY/USD` → `{date, base, quote, rate}`; or `GET https://api.frankfurter.dev/v2/rates?base=JPY&quotes=USD,EUR,GBP` → a flat list of `{date, base, quote, rate}` that **includes an identity record (base = quote, rate 1): filter it out**. v2 is a **multi-provider blend**; pin `providers=ecb` if ECB parity is wanted. v1 (`/v1/latest?base=JPY&symbols=USD`) is the legacy ECB-only API. Rate-limit numbers and commercial terms for the data are not stated: cache 12–24 h and do not hammer.
2. **Fallback: `@fawazahmed0/currency-api`** via jsDelivr (CC0, "no rate limits", daily) **[V README]**: `GET https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/jpy.json` → read `json['jpy']['usd']`; mirror `https://latest.currency-api.pages.dev/v1/currencies/jpy.json`. Upstream sources are undisclosed and history has gaps **[P]**: fallback only.
3. **Second fallback: open.er-api.com** `GET https://open.er-api.com/v6/latest/JPY` (keyless, daily, **attribution required** "Rates By Exchange Rate API" with a link, caching allowed, redistribution not) **[P]**.
4. **Avoid:** exchangerate.host (key required; free tier is 100 requests/month and non-commercial).
5. **Last resort:** `fx_rates` cache → built-in seed rate with a visible "approximate" flag.
Timeout 4 s per source; never block the UI; render from cache first, then update in place. Always show the rate date and the words "indicative, not your card or ATM rate".

### Test vectors (rate 152.0 JPY per USD; card fee 0 unless stated)
| Input | Expected |
|---|---|
| ¥1,980 | $13.03 |
| ¥10,000 | $65.79 |
| 3万 5千 | ¥35,000 → $230.26 |
| ¥1,800 +10% | ¥1,980 → $13.03 |
| ¥1,800 +reduced (8% today) | ¥1,944 → $12.79 |
| ¥1,980 @3% fee | $13.42 |
| $100 (swap) | ¥15,200 |
| ¥0 / empty | `—` (no NaN, no negative zero) |

## 2. Tax-free shopping helper (P1) — **the rules changed on 1 November 2026**
Content: `docs/content/taxfree.json` (copy to `assets/destinations/japan/`), derived from `research/japan-facts.md` §1 (**the official pages could not be opened by the research sandbox; re-read the Japan Tourism Agency, Customs and National Tax Agency pages before release and update `verifiedOn`**). *Do not* use the pre-November-2026 rules (point-of-sale exemption, the ¥500,000 consumables cap and the sealed bag are gone **[V]**).
**The new "Refund Method":** pay the **tax-inclusive** price with your passport; Customs confirms export at departure; the shop refunds the tax by the method you registered (bank transfer, card, app, or cash at the port; varies by shop; no fixed timing) **[V]**.
Numbers **[V]**: minimum **¥5,000 or more excluding tax, same store, same day**; no maximum; **Customs confirmation within 90 days** counted from the day after purchase (`purchaseDate + 90 days`); **all items on one receipt must be present**, otherwise none of that receipt is refunded; goods must be carried out by you, not in checked baggage before the Customs step; consumables used up in Japan are not eligible; do the step **before check-in** at the tax-free terminal (Green = done, Red = take goods to Customs inspection) or via **Visit Japan Web** at New Chitose, Narita, Haneda, Chubu Centrair, Kansai, Fukuoka, Naha **[V]**. Look for the "Japan. Tax-free Shop" mark but ask staff, because not every shop shows it **[V]**.
**UI (P1):** (1) a 6-step explainer; (2) **receipt tracker**: add a receipt (shop, date, amount excluding tax) → shows "eligible / needs ¥X more", **deadline = purchase date + 90 days** with a countdown and a reminder notification 14 days before; an *all-or-nothing* warning; (3) "Before you fly" checklist (passport, goods in carry-on, arrive early for the terminal, Visit Japan Web set up); (4) "Last verified" date and a link to the official page. Unverified details (combining several stores' purchases; a store-side QR from Visit Japan Web; goods bought before 1 Nov leaving after it) are shown as "ask the shop" and **never promised**.

## 3. Expenses (P1)
| ID | Requirement |
|---|---|
| EXP-01 | **Quick add** from the converter ✓ key or the Expenses screen FAB: amount (prefilled), category chips (Food · Transport · Lodging · Shopping · Sights · Cash out · Other, each with pictogram + colour), method (Cash · Card · IC card · QR · Other), note, optional place (nearest saved/visited place suggested), optional receipt photo (stored as attachment). Saved in ≤ 3 taps. |
| EXP-02 | List grouped by day (trip timezone) with day totals in JPY and home currency (using each expense's stored rate). Swipe left = delete with Undo snackbar; tap = edit. |
| EXP-03 | **Budget**: optional total and daily budget (home currency). Today screen and Expenses show a progress ring; amber at 80%, red over. |
| EXP-04 | **Cash on hand** card: opening cash + ATM withdrawals (*Cash out* expenses add cash) − cash spends. Low-cash nudge below a user threshold ("Time to find a 7-Eleven ATM"). |
| EXP-05 | Charts (fl_chart or `CustomPainter`): stacked daily bars and category donut; both with text alternatives for screen readers. |
| EXP-06 | **Export CSV** (date, time, JPY, home, rate, category, method, note, place name) via share sheet. |
| EXP-07 | Edit/delete preserves `fxRate` of the original record unless the user taps "Recalculate at today's rate". |

## 4. Coin & bill guide (P2 content card)
Vector illustrations of ¥1/5/10/50/100/500 coins (5 and 50 have holes; 500 is the largest) and ¥1,000/5,000/10,000 notes (redesigned July 2024), plus tips:
coins are common, carry a coin purse, many small shops still prefer cash, tipping is not expected. Verify the note series details at build time.

## 5. States and errors
Loading rate (skeleton shimmer on the rate chip only), offline (amber chip), all sources failed (use cache silently), no cache (seed + "approximate"),
invalid input (impossible via keypad), storage full (snackbar). Copy for each lives in `failure_copy.dart`.
