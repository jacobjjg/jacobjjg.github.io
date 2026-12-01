# Feature spec · LENS (camera translator) — P0

Module `features/lens` + `core/ocr` + `core/translate` + `core/ai/vision`. Prompts/schemas: **`05-ai-contracts.md`**.

## 1. Purpose and promise
Point at Japanese text → read English **immediately**. Two tiers, always in this order:

| Tier | Where | Speed | Quality | When |
|---|---|---|---|---|
| **1 · Instant** | On-device OCR + on-device translation | < 0.6 s | good for signs, labels, short lines; weak on stylised fonts, vertical text, handwriting | always, offline too |
| **2 · Enhance ✨** | One downscaled photo → OpenAI vision model (streamed, structured) | first content ≤ 2 s, done ≤ 4 s | context-aware, understands menus/layout, adds romaji, notes, warnings, prices, allergens | online; auto in Snap/Menu if the user allowed it, manual in Live |

Tier 1 result is shown immediately and **upgraded in place** when tier 2 arrives (no screen change, boxes gently cross-fade, a small ✨ appears).

## 2. Modes (segmented carousel above the shutter)

| Mode | Behaviour |
|---|---|
| **Live** | Continuous preview overlay from tier 1 only (no uploads). Boxes follow the text. Tap a box → bottom card with source, romaji, translation, ▶ speak, copy, **Enhance this frame**. |
| **Snap** | Shutter freezes a full-res frame. Tier-1 overlay in ≤ 600 ms; tier 2 starts automatically when *Auto-enhance* is on (Settings; default off, offered at first use). Pinch-zoom the frozen image; tap boxes; "Copy all / Share / Speak / Save". Gallery import uses the same pipeline. |
| **Menu** | Guide frame + "Add page" (up to 6 photos) + Done → tier 2 returns a **structured dish list** (streamed item-by-item). Dish card: JP name, romaji, EN name, one-line description, price (JPY + home), tags (allergens / pork / beef / fish / raw / alcohol / spicy / vegetarian-likely), **Add to order**. Offline/no-AI fallback: translated lines only, no structure. |
| **Prices** | Live tier-1 detection of prices (see §6) → small badge anchored to each price: home-currency value (and tax-included value when the tag says 税抜). Tap a badge → sends the amount to Yen or adds it to a **running basket** (total ¥ / home). |

Result **type** is auto-classified by tier 2 (`sign · menu · label · medicine · receipt · ticket · map · other`) and can be changed with a chip ("Not a menu → Label") which re-runs with the right prompt.
`medicine` and `label` results carry a fixed disclaimer ("Informational only. Ask a pharmacist.") and extract: product, purpose, dosage, warnings, ingredients, expiry.

## 3. Screen anatomy

```
┌────────────────────────────────────┐
│ ✕   ⚡︎ torch          ☁ Enhance:Auto │  ← top bar (safe-area aware); cloud icon visible whenever a photo may be uploaded
│                                    │
│           (camera preview)         │
│    ┌──────────────┐                │
│    │ Ticket gates │  ← overlay pill over the source text
│    └──────────────┘                │
│                                    │
│  Live · Snap · Menu · Prices       │  ← mode carousel
│  [🖼]        ( ○ shutter )     [✨] │  ← gallery · shutter (disabled in Live) · Enhance
└────────────────────────────────────┘
```
Result sheet (Snap/Menu): draggable bottom sheet, three detents (peek = summary line, half = items, full = everything), header shows the classified type, ✨ state, *Save*, *Share*.

## 4. Tier-1 pipeline (Live and Snap)

```
CameraImage / JPEG ─▶ OcrEngine (ML Kit [Android] | Apple Vision [iOS]) ─▶ OcrResult(blocks)
   ─▶ filter ─▶ OverlayTracker (stabilise) ─▶ TranslationPipeline (LRU cache ▶ ML Kit OnDeviceTranslator, ≤3 concurrent)
   ─▶ ValueNotifier<List<OverlayBox>> ─▶ single CustomPainter
```
* **Frame budget:** one frame in flight; drop others; target 4–5 fps (2 fps in battery saver/thermal pressure); preview itself at 30 fps is untouched.
* **Filter:** keep blocks containing any Hiragana/Katakana/Kanji; drop `height < 1.5%` of frame; drop `confidence < 0.4` when provided; in Prices mode also keep blocks matching §6 patterns.
* **Grouping:** translate at *block* level when ≤ 3 lines (better context), else per line. Vertical text (`height > 2×width` and ≥ 2 chars): translate normally, but **draw the pill horizontally beside the box** (never rotate text).
* **Tracker:** match a new box to an existing one when IoU ≥ 0.4 and normalised-text similarity ≥ 0.6; exponentially smooth coordinates (α = 0.5); keep a lost box alive 400 ms then fade; cap at 12 simultaneous boxes (largest first).
* **Cache:** LRU(500) keyed by NFKC-normalised source string; a hit costs ~0 ms; also pre-seed with ~200 high-frequency sign words (`出口 入口 改札 乗り場 禁煙 押す 引く 関係者以外立入禁止 …`) from the pack to guarantee crisp translations of the most common signs even before the models warm up.
* **Overlay style** (Settings): *Replace* (default: translucent dark pill, white text, 4 dp radius, sized to the source box, text fitted) or *Subtitle* (pill above/below the box so the original stays visible). Sampled background colours are a P2 nicety.
* **Coordinates:** convert normalised (top-left) box → preview widget space accounting for sensor rotation, preview `BoxFit.cover` crop, and device orientation; unit-test the transform with all four rotations.
* **Models:** ML Kit translation models must be present. If missing: banner "Download offline translation (≈30 MB)" → on Wi-Fi; until then fall back to cloud for Snap only.

## 5. Tier-2 (Enhance) pipeline
1. Take the frozen full-res frame (or Menu page). Downscale in an isolate: **long edge 1280 px, JPEG q≈72** (target ≤ 350 KB; Menu pages may use 1568 px for small print).
2. Send via `VisionTranslator` with: the image, tier-1 OCR text as *hints* (helps the model verify rather than guess), mode, city, local time, user's allergy profile (if any), pack language.
3. Response is a strict JSON object (schema in 05) streamed; a tiny incremental scanner emits each completed `items[]` object as it arrives so cards appear one by one.
4. Merge: items replace the tier-1 overlay pills by best IoU/text match; unmatched items appear only in the sheet. Mark `enhanced`.
5. Failure/timeout (12 s) → keep tier-1 result, small non-blocking "Couldn't enhance · Retry".
6. Log a `usage_ledger` row; photo bytes are **not** persisted unless *Save photo* is on (default: thumbnail + extracted text only).

## 6. Prices mode details
* Patterns (apply to NFKC-normalised text): `[¥￥]\s?\d{1,3}(?:,\d{3})*(?:\.\d+)?` · `\d{1,3}(?:,\d{3})*\s?円` · `\d+(?:\.\d+)?\s?万円?` · standalone `\d{3,6}` **only** next to `円|¥|税込|税抜|(本体)?価格` within the same block or ≤ 1 line away.
* Tax words: `税込` = tax included (show as is) · `税抜|本体価格` = excluding tax (show +10% too) · `(軽減)?8%` hints at reduced rate. Default assumption when unlabeled: *tax included*, shown with a small "?" badge. **Whether Japanese law requires tax-inclusive price display is UNVERIFIED** (the research could not retrieve the total-price-display rule), so never state it as fact in the UI; the badge says "tax not stated" and the tap-through offers +10% / +8% (rates from `taxfree.json`, by date).
* Badge format: `$13.03` (home) with a small `¥1,980` source on tap; fee-adjusted value optional.
* Basket: tap badge = +item (haptic); sheet shows list, total ¥ and home, "Log as expense", "Clear".

## 7. Menu mode → Order card
* Dish cards are generated from tier 2. **Allergen tags are AI estimates** from dish names/descriptions, shown with a "AI guess — confirm with staff" footnote.
  If the traveller has set allergies (Settings → Safety → My allergies), dishes with a possible match show a red chip (e.g. "May contain shrimp · えび") and the card offers **Ask staff** → Show card:
  "これには[えび]が入っていますか？ アレルギーがあります。" (verified phrasing in `content/phrases.seed.json`).
* **Add to order** toggles with a qty stepper. **Order card** (`/show/order`): big black-on-white list "料理名 × 数量", header "注文をお願いします。", footer "以上です。", total in ¥ and home, *Done → Log expense?*.
* Menu pages with multi-column layouts or photos: the model is instructed to read in logical order and skip decorative text.

## 8. Permissions, lifecycle, privacy
* Camera permission primer on first open; denied → empty state with *Open Settings*; gallery import still works.
* Dispose camera/OCR/translator on tab blur and on `AppLifecycleState.paused`; resume on focus.
* A persistent **☁** indicator is shown whenever a frame may be uploaded; first Enhance shows a one-time confirmation sheet ("Send this photo to OpenAI to translate it?" — *Send* / *Always for Snap* / *Not now*).
* History: `lens_captures` (thumbnail, OCR/enhanced JSON); tapping re-opens the result sheet; swipe to delete; retention per Settings.
* Quick action "Scan" on the app icon opens Lens in Snap.

## 9. Test plan
1. **Fixtures:** generate synthetic test images with Japanese text (ImageMagick/Skia with Noto Sans JP) under `test/fixtures/lens/*.png`: sign (`出口`), vertical shop sign (`営業中`), menu page, price tags (`¥1,980`, `1,980円(税込)`, `本体価格1,800円`), medicine-like label. Plus **recorded OcrResult JSON** for each (so overlay/tracker/painter are tested without ML Kit).
2. **Unit:** overlay tracker (stability, fade, cap), coordinate transforms (4 rotations × cover/contain), price regex table, translation cache, incremental JSON scanner (chunk boundaries inside strings/escapes), merge logic.
3. **Golden:** overlay painter over fixture backgrounds; Menu result sheet; Order card; Prices badges; light/dark; text scale 1.5.
4. **Device (manual, real keys):** Android ML Kit JP and iOS Vision JP on a real sign; low light; glare; vertical text; handwritten menu; 5-minute Live soak (heat/battery); Enhance latency (record p50/p95 in Diagnostics).
5. **CI:** analyzer + unit + golden; native OCR code paths are exercised only by the macOS/Android build (compile) and the manual checklist.
