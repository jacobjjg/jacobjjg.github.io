# 04 · Design system

**Status: DRAFT until the traveller approves a direction on the Style Board** (link in `design/inspiration.md`). All four directions are specified as **token sets**, so changing the decision is a token swap, not a rewrite.
Build the design system once (`lib/core/design/`), drive every colour/shape/type decision from `TabiTokens`, and never hard-code a colour, radius or font in a feature.
Hex values and contrast ratios below come from the UI research (`research/ui-inspiration.md` §5 and Appendix C; ratios were computed by the research worker with the WCAG 2.x formula). Traditional-colour hex values are contested between sources, so these tokens are deliberately **our own**.

## 1. Principles (what to optimise when in doubt)
1. **Legible outdoors first.** Solid colours, high contrast, no translucency over the map, no faint greys. A manual **Outdoor mode** thickens strokes and raises contrast further.
2. **Bottom-third operation.** Primary actions live in the bottom third; target size **≥ 60 dp** for the mic, keypad keys and primary buttons; **≥ 48 dp** for everything else.
3. **One idea per screen.** Let the translated text, the amount, or the place be the hero (MUJI "emptiness" reference). No decorative chrome.
4. **Wayfinding vocabulary** (hybrid/signage): each section has a **line roundel** (letter + number) and a colour; every category pairs **colour + pictogram + word** — never colour alone.
5. **Calm motion.** Short, decelerating, purposeful; everything respects reduce-motion.

## 2. Directions (token sets). Day / Night

| Token | **Hybrid: Washi × Signage** (recommended) | **Washi & Ink** | **Tokyo Night** | **Station Signage** |
|---|---|---|---|---|
| `bg` day / night | `#F5F0E6` / `#15120F` | same as hybrid | `#E9EBF3` / `#1A1B26` | `#F4F6F7` / `#0D1114` |
| `surface` | `#FFFCF5` / `#211C17` | same | `#FFFFFF` / `#24283B` | `#FFFFFF` / `#182026` |
| `ink` | `#1E1A16` / `#F1EBDD` | same | `#1A1B26` / `#C0CAF5` | `#0E1113` / `#F4F7F8` |
| `ink2` (secondary text; ≥ 13 sp only) | `#5E564B` / `#B5AB9B` | same | `#4A5170` / `#9AA5CE` | `#3F4A52` / `#B7C2CA` |
| `primary` (label) | `#C2361B` (`#FFFFFF`) / `#FF7F57` (`#1A0E08`) | same | `#2F5BD9` (`#FFFFFF`) / `#7AA2F7` (`#0F1424`) | `#0B5CAD` (`#FFFFFF`) / `#4DA3FF` (`#06121F`) |
| `accent` | `#1E5C85` / `#7DB8DE` | same | `#7144CC` / `#BB9AF7` | `#FFD100` fill-only, black text / `#FFD21F` |
| `good` / `warn` / `bad` | `#3F7A35`·`#8F5A0C`·`#B7282E` / `#A6C97A`·`#F0B24F`·`#FF8A80` | same | `#357223`·`#8A5F0E`·`#C8244F` / `#9ECE6A`·`#E0AF68`·`#F7768E` | `#0E7A4B`·`#9A5B00`·`#C8102E` / `#3DD598`·`#FFB020`·`#FF6B6B` |
| `line` | ink at 14–16% (hairline 1 px) | same | 10–14% | **2 px solid ink** |
| `tint` ("saved") | `#FBE9E7` / `#3A2420` | same | primary at 12% | accent at 20% |
| **Show card** | `#FFD100` bg, `#1E1A16` text (11.83:1); stays bright at night | white paper + hanko corner | glow card (opaque) | `#FFD100` bg, black text |
| Roundels (day, white letter) | Today `#1E1A16` · Map `#00797F` · Talk `#1E5C85` · Lens `#6B3F73` · Yen `#A35F00` | none | none | Talk `#0B5CAD` · Lens `#0E7A4B` · Map `#C8102E` · Yen `#B34F00` · Today `#6B4FBB` |
| Roundels (night, dark letter) | Today `#F1EBDD` · Map `#5CCFCF` · Talk `#7DB8DE` · Lens `#C9A7D6` · Yen `#F0B24F` | none | none | lighter variants of the day set |
| Radii | cards 14 · sheets 24 · keys 12 · pill primary | cards 16 · sheets 28 | cards 22–24 · sheets 28 | 8–10, flat |
| Elevation | none; hairlines | none; hairlines | **glow** (primary @ 30%, blur 18) instead of shadow | none; 2 px borders |
| Texture | paper grain 3–4% (pre-rendered tileable WebP) | paper grain + faint seigaiha header tint ≤ 6% | none; soft radial glows | none |
| Type (UI / display / numerals) | Zen Kaku Gothic New / Shippori Mincho (≥ 18 sp only) / **BIZ UDPGothic** | Zen Kaku Gothic New / Shippori Mincho (22–28 sp headings) / Zen Kaku Gothic New | M PLUS Rounded 1c / — / DotGothic16 (24 sp+ only) | BIZ UDPGothic (400/700) with Noto Sans JP fallback / same / BIZ UDPGothic |

Rules for the hybrid: **red is reserved for primary and danger; green only for success**, so roundel hues avoid both. Do **not** reuse the official Tokyo Metro or Toei line colours or letters (derive our own hues). The yellow Show card colour is *fill only* with black text (yellow on white is 1.35:1).
Tokyo Night glass: use **sheets ≥ 92% opaque** or solid surfaces with a glow border; real blur over a bright map dropped light text to 3.87:1 in the research test.
**Computed contrast (WCAG):** hybrid day: ink on bg 15.22, ink2 on bg 6.36, white on primary 5.47, accent 6.32, good 4.57, warn 5.09, bad 5.51; hybrid night: ink on bg 15.70, primary-label 7.59, accent/good/warn/bad 8.69/10.00/9.94/8.17; Tokyo Night dark: text 10.59, primary 6.79, accent 7.39, danger 6.46; Signage day: text 17.48, white on primary 6.67, black on yellow 12.97; roundels with white text ≥ 5.0. The amber roundel `#A35F00` on the washi background is 4.41:1, so use it for icons/roundels and `#8F5A0C` for amber *text*. **A unit test asserts every token pair used for text meets ≥ 4.5:1 (≥ 3:1 for large text and graphics) in both modes.**

## 3. Typography
| Role | Hybrid default | Size / weight |
|---|---|---|
| Display (Show cards, big headings) | Shippori Mincho SemiBold | ≥ 22 sp (never below 18 sp: hairlines vanish in glare) |
| Title / UI | Zen Kaku Gothic New 500/700 | 20 / 17 sp |
| Body | Zen Kaku Gothic New 400 | 16 sp (Japanese body 15–16; secondary ≥ 13; nothing lighter than 400, 500 on dark) |
| Numerals (Yen, prices, roundel codes) | BIZ UDPGothic Bold (check tabular figures; else Zen Kaku Gothic New with `FontFeature.tabularFigures()`) | 56 / 40 / 24 sp |
| Latin fallback | the same families (all include Latin); system fallback list `['Hiragino Sans','Noto Sans CJK JP','sans-serif']` for rare kanji | |
* **Bundle fonts as assets** (no runtime fetch; `GoogleFonts.config.allowRuntimeFetching = false` or no `google_fonts` at all). Fetch with `tool/fetch_fonts.sh` from `raw.githubusercontent.com/google/fonts/main/ofl/<family>/…` (reachable from the build sandbox). Register OFL licences with `LicenseRegistry`.
* CJK fonts are large. **Measured full-coverage TTF sizes (2026-12-01):** Zen Kaku Gothic New 2.3 MB per weight; BIZ UDPGothic 4.6 MB per weight; **Shippori Mincho SemiBold 8.7 MB**; M PLUS Rounded 1c 3.4–3.5 MB per weight; DotGothic16 2.1 MB; Noto Sans JP is larger still. The unsubsetted hybrid set (Zen Kaku 400/500/700 + Shippori Mincho 600 + BIZ UDPGothic 700) is **≈ 20 MB**, too heavy to ship as is. **Subset** with `pyftsubset` (fonttools) to kana + JIS Level 1/2 kanji + Latin + the symbols we use (typically 70–85 % smaller **[estimate: measure]**), and rely on the system fallback list for rare kanji in place names. Budget ≤ 12 MB total fonts; limit weights (UI 400/700, mincho 600 only for display, numerals 700). Record the measured subset sizes in the ADR.
* Never put mincho under 18 sp; never set `ink2` under 13 sp; follow the system text scale up to 200% (layouts must reflow; no fixed-height text).

## 4. Iconography
UI icons: `lucide_icons_flutter` (1.75–2 dp rounded stroke, filled when active). **Place/category pictograms:** our own heavy, filled, geometric set on a 24/32/48 dp grid (konbini, station, ATM, toilet, temple/shrine, food, hotel, shop, info, hospital, police, park, coin locker), drawn as SVG (`flutter_svg`). They echo Japanese public signage; **do not copy the official JIS Z 8210 symbols** (reuse licensing unverified). Roundel = filled circle, letter + 2-digit code ("T-01"), 28–36 dp.

## 5. Components (all in `core/design/widgets/`, each with a golden and a widget test)
`TabiScaffold` · `TabiTabBar` (5 tabs, **Talk centre raised**, roundels in hybrid/signage) · `SosPill` · `TabiButton` (primary/secondary/tonal/danger/ghost × 48/56/60) · `TabiChip` · `Segmented` · `TabiCard` · `TabiSheet` (peek/half/full detents; map stays visible) ·
`Orb` (idle/hearing/translating/speaking, rings from level) · `Bubble` (them/you, streaming text style, source line, actions) · `Keypad` (4×4, haptics, ≥ 60 dp keys, tabular) · `AmountDisplay` · `PriceLadder` · `ShowCard` (yellow/paper; rotate/auto-fit/brightness) · `Stamp` (hanko: square vermilion seal, 4° rotation, multiply blend, ≥ 32 dp; decorative, never implies authentication) ·
`Roundel` · `PictogramTile` · `StatusBanner` (offline/weak/cap; calm grey, never red) · `Skeleton` · `RouteBoard` (running-in-board header: current stop large, neighbours small, direction notch) · `BoardRow` (departure-board row for Today "Next up") · `OverlayPill` (Lens) · `SuggestionChip` (Connector) · `CostChip`.

## 6. Motion and haptics
Durations 120–260 ms; curves `easeOutCubic`/decelerate; sheet spring damping ≈ 0.85; orb idle breathing ~1.2 s loop (disable when battery saver); washi: ink-bleed radial ripple on mic press (~220 ms); night: gradient-rim glow, 150 ms power-on on first mic activation; signage: split-flap digit flips (200–250 ms) on Yen totals; **stamp "thunk"** (scale 1.15 → 1.0, ±4–6° rotation, `lightImpact`) on Saved/Visited/Paid. Haptics: `selectionClick` keys, `lightImpact` swap/stamp, `mediumImpact` confirm, `heavyImpact` never. `MediaQuery.disableAnimations` ⇒ crossfades only.

## 7. Outdoor mode and themes
* Theme mode: Light / Dark / **Auto by sunset** (uses the pack timezone + weather client's sunrise/sunset; falls back to system). Direction selection is a build-time default; a hidden **Style Lab** (dev flavor, About ×7) lets the traveller flip all four directions on real screens.
* **Outdoor mode** (Settings → Appearance): raises `ink2` to `ink`, thickens hairlines to 2 px, forces solid surfaces (no tints/gradients), enlarges minimum text to 16 sp, and boosts map label contrast; recommended to test in direct sun before locking the palette (research: the light-by-default choice is a judgement, evidence on light vs dark outdoors is mixed).

## 8. Flutter implementation notes
* `@immutable class TabiTokens extends ThemeExtension<TabiTokens>` (colours, radii, border widths, durations, text styles, roundel colours, map colours). `ThemeData.extensions` carries it; `context.tokens` extension. Build `ColorScheme` from tokens for Material widgets that remain (dialogs, pickers).
* `enum TabiDirection { hybrid, washi, night, signage }`; one `TabiTokens` factory per `(direction, brightness)`; the approved one is the default.
* Text: define `TextTheme` from the role table with `fontFamilyFallback`; use `FontFeature.tabularFigures()` wherever digits align.
* Screens never read `Colors.*` or literal `Color(0x…)` (lint/test greps `lib/features`).
* Map styles `assets/map_styles/day.json|night.json` are derived from tokens (land = bg, water = accent tint, parks = good tint, roads = surface, labels = ink2; reduce business POI clutter; keep attractions and our categories); generate with Google's map-style tool and commit the JSON.
* Goldens use the **real bundled fonts** (load via `FontLoader` in test setup) so Japanese renders; test at text scales 1.0/1.5/2.0 in both modes.

## 9. Voice and copy
Plain, short, human. Name things by what the traveller recognises ("Show to driver", not "Address card"). Errors say what happened and what to do, without apology or blame. No emoji in UI chrome. Numbers and units exact. Japanese content is data (packs), never improvised in code.
