# Design inspiration and the approval board

**Style Board (private page for the traveller's approval):** https://claude.ai/artifact/Wtu3HjsDZnrkZwSa5L9Hmp (private; only the owner can open it until shared)
It renders the five key screens (Talk, Lens, Map, Yen, Today) in four visual directions, lists the inspiration below, summarises the plan, and collects the traveller's decisions (`09-risks-open-questions.md` §A). **No development of UI beyond the token system starts until `design/approval.md` exists** (see `00-handoff-brief.md`).

## How these references were found (read this honestly)
These sources came from web searches. This build environment could not open the pages (their hosts are blocked here), so I have not seen the screenshots myself. Open the links to judge them visually. Where a pattern matters to Tabi, the mockups in the Directions tab rebuild it so you can judge it in context.

The full research table (64 items with "what it shows", "borrow", "informs" and status) is in `research/ui-inspiration.md`. The list below is the **top picks (starred)**, grouped by the screen they inform. IDs (A1…D13) match the board's chips ("Borrowed from: B3 · D2 …").

## The four directions (tokens in `04-design-system.md` §2)
1. **Washi × Signage with Sumi Night (recommended):** the *structure* of Japanese station signage (line roundels with letter-number codes, pictogram tiles, a black-on-yellow "show this" card, 60 dp bottom-anchored targets) with the *skin* of washi paper (warm paper, sumi-ink text, one vermilion accent, hanko stamps) and a warm-dark night theme.
2. **Washi & Ink:** the editorial paper-journal version: calmer, mincho headings, hairlines, fewer wayfinding cues.
3. **Tokyo Night:** dark-first, neon-signage accents, glows, rounded type. Great after dark; weaker in direct sun.
4. **Station Signage:** public-infrastructure clarity: flat, bold, 2 px borders, colour-coded sections.

Why the hybrid (from the research): bright light makes screens read as a dark stimulus, so favour near-black ink on solid warm paper, no translucency, a manual Outdoor mode; one hand and thumb-zone use argue for bottom-third controls and ~60 dp keys; the traveller is surrounded by line roundels, station codes and yellow exit boards, so speaking that vocabulary reduces cognitive load; one vermilion accent plus hanko stamps feels distinctive without the torii/Fuji/sakura clichés that crowd concept sites. **Test the light theme in direct sun before locking the palette** (the light-by-default choice is a judgement).


## Talk

_Live interpreter: conversation layouts, hands-free turn-taking, trust cues._

| ID | Source | What to borrow | Link |
|---|---|---|---|
| A7 | **Lingify, AI Translator App UI Kit** (Sobakhul Munir Siroj, Dribbble) | How a translator organises its modes; a paired light and dark token set. | [open](https://dribbble.com/shots/23970378-Lingify-AI-Translator-App-UI-Kit) |
| B1 | **Google Translate: conversation (split-screen) and instant camera** (Google LLC, App Store listing, plus press and design write-ups) | Talk: split-screen toggle, flipped top half, ice-breaker starter phrases (D1 to D3). Lens: live overlay plus auto-detect plus downloadable offline pack. | [open](https://apps.apple.com/app/414706506) |
| B3 | **Apple Translate** (Apple, App Store listing, plus Apple Support and MacRumors) | Auto start/stop detection (no press and hold); face-to-face layout; large-text "show this" view; an explicit on-device toggle. | [open](https://apps.apple.com/app/translate/id1514844618) |
| B5 | **iTranslate Converse** (iTranslate, App Store listing, plus App Store developer story) | Huge hit area for the mic (whole half-screen), haptics on start and stop, layout that tolerates the phone being turned around. | [open](https://apps.apple.com/dm/app/id1241264761?l=en-gb) |
| B7 | **VoiceTra** (NICT (Japan), App Store listing, plus official FAQ) | A back-translation line under each translation as a trust cue; hands-free end-of-speech detection. Warning: cloud-only, so our offline story must be explicit. | [open](https://apps.apple.com/app/581137577) |
| D1 | **Designing the UI of Google Translate** (Google Design, Medium) | First-turn starter phrases ("Hello", "Excuse me", "Do you speak English?") on an empty Talk screen. | [open](https://medium.com/google-design/134deed70268) |
| D4 | **Apple Support: translate text, voice and conversations** (Apple, Apple Support) | Auto endpointing; face-to-face; large-text view; explicit on-device mode. | [open](https://support.apple.com/guide/iphone/translate-text-voice-and-conversations-iphd74cb450f/16.0/ios) |

## Lens

_Camera translation: live overlay, snap mode, overlay stability._

| ID | Source | What to borrow | Link |
|---|---|---|---|
| B8 | **Google Lens translate** (Google, Google Search Help, TechCrunch, Android Central) | Live mode plus snap mode (shutter freezes the frame); select a region and get action chips. | [open](https://support.google.com/websearch/answer/14516623?hl=en) |
| D5 | **TranslateAR: towards style-preserving in-situ text translation in AR (UIST 2026)** (Kim et al., UW Makeability Lab, Paper (PDF)) | Lock the overlay after N consistent recognitions; anchor to the text region; keep the original's colour and weight where possible. | [open](https://makeabilitylab.cs.washington.edu/media/publications/Kim_TranslatearTowardsStylePreservingInSituTextTranslationInAugmentedReality_UIST2026.pdf) |
| D6 | **AR translation overlay patents and a student proposal** (USPTO; Stanford EE368, Patent PDFs, course proposal) | A re-translation gate; a framing guide ("fit one line in the box"); the option of a "below the original" layout when overlay would be cramped. Patents are cited for the patterns, not as advice to copy claims. | [open](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12518113) |

## Map

_Sheets, route cards, saved places, and show-to-driver cards._

| ID | Source | What to borrow | Link |
|---|---|---|---|
| A11 | **Case study UX/UI: Tokyo Subway Navigation App Redesign** (Maria Dabek, Medium) | Bottom-anchored primary actions; larger type; route sharing; address lookup. | [open](https://medium.com/@maria.dabek92/case-study-ux-ui-tokyo-subway-navigation-app-redesign-ae77a234e39e) |
| B9 | **Citymapper** (Citymapper, App Store listing, Pratt critique, Econsultancy, Pageflows) | Route cards with time, transfers and price chips; "walk less / fewer transfers" filter chips; GPS only while actively navigating (battery). | [open](https://apps.apple.com/gb/app/citymapper-your-transport-app/id469463298) |
| B11 | **Google Maps** (Google, App Store listing, 9to5Google, Google Maps Help) | A sheet that never fully hides the map; a docked action row; saved-lists UX. Cache our own route cards, because Google's offline mode excludes transit. | [open](https://apps.apple.com/jp/app/google-maps/id585027354?l=en) |
| B20 | **Japan Travel by NAVITIME (App Store title "Japan Travel - Smart Transit")** (NAVITIME, App Store listing, NAVITIME taxi guide) | Offline "recent routes"; pass-aware routing; an "address in Japanese" view. | [open](https://apps.apple.com/app/id686373726) |
| C6 | **JIS Z 8210 public information symbols (案内用図記号)** (JSA / JISC; METI; MLIT; Cabinet Office, Government and standards PDFs) | Use the standard pictograms for place categories and show-to-local cards instead of custom icons. Style: heavy, filled, geometric. Check licensing before shipping. | [open](https://webdesk.jsa.or.jp/preview/pre_jis_z_08210_000_000_2017_j_ed10_ch.pdf) |
| C8 | **JR East station numbering and signage** (JR East; Japan Today; Japan Times; Ata Distance; JRPass, News and blogs) | A "running-in board" header for route cards (current stop large, previous and next small, direction notch); yellow exit-sign chips ("Exit B3"). | [open](https://japantoday.com/category/national/jr-east-to-introduce-numbering-system-at-all-stations-in-tokyo) |
| D8 | **"Show to a local" cards: taxi QR, address in Japanese, point-and-show** (GO Pin Japan; NAVITIME; Yubisashi, App Store, guides) | One full-screen card: large Japanese name and address, phone, small map, optional QR or geo link, a "please stop here" line. Maximum brightness and keep the screen awake while shown. Also a read-aloud button. | [open](https://apps.apple.com/app/6767456958) |

## Yen

_Currency converter: big numbers, keypads, price ladders, offline honesty._

| ID | Source | What to borrow | Link |
|---|---|---|---|
| A9 | **Minimalist Currency Converter for iOS** (Michael Chumak, Contra) | A custom in-app keypad (not the system keyboard) and minimal chrome. | [open](https://contra.com/p/Peob7ZoP-minimalist-currency-converter-for-i-os) |
| B19 | **Elk Currency Converter** (Clean Shaven Apps, App Store listing, TechCrunch (2017)) | A "price ladder" (¥100, ¥500, ¥1,000, ¥5,000, ¥10,000 with converted values) as the glanceable default, swipe to scale by 10, plus a keypad for exact amounts. | [open](https://apps.apple.com/app/id1189748820) |
| D11 | **Offline UX guidelines** (web.dev; Material Design; Google Health Stack, Guidelines) | A calm banner: "Offline: translations, saved places and cards still work. Rates updated 3 h ago." Per-feature badges ("Works offline" or "Needs signal") on the five tabs. | [open](https://web.dev/articles/offline-ux-design-guidelines) |

## Today

_Trip hub: departure-board rows, itineraries, stamps._

| ID | Source | What to borrow | Link |
|---|---|---|---|
| A1 | **Travel app - Japan (red and white mobile home design)** (yukimirrorcle, Dribbble (profile)) | Judge visually: red on white as a starting point for vermilion on paper. Check whether red is a fill or just an accent. | [open](https://dribbble.com/yukimirrorcle) |
| A5 | **Dribbble tag walls: Japan Travel, Visit Japan, Japan UX, Travel App Japan Torii** (various, Dribbble) | Fastest way to show the user a wall of real Japan-travel UI. Also a warning: torii, Fuji and sakura are clichés on this wall, so use sparingly. | [open](https://dribbble.com/tags/japan_travel) |
| B12 | **Flighty** (Flighty, App Store listing, Apple Developer "Behind the Design", Mobbin) | A departure-board row for the "next item" on Today; signage-style hierarchy; a lock-screen Live Activity for the next train. | [open](https://apps.apple.com/app/id1358823008) |
| B14 | **Tripsy** (Tripsy, App Store listing, MacStories review) | Modal card for an itinerary item; compact vs detailed itinerary toggle; one-tap "open in maps". | [open](https://apps.apple.com/app/id1429967544) |
| C4 | **Hanko (seal) as a UI element** (react-hanko (npm); nippon.com Japan Glances; Spoon and Tamago; Stefan Imhoff design system, Web) | A stamp component: square vermilion seal, a few degrees of rotation, multiply blend, 32 dp or larger, used for "Saved / Visited / Paid" moments. | [open](https://npmjs.org/package/react-hanko) |
| C5 | **Goshuin and stamp-book apps** (Tabi: Shrine, Temple and Castle; Goshuin Atlas Japan, App Store) | A "trip passport": stamps auto-collected at saved or visited places, a full-screen viewer, a shareable card. | [open](https://apps.apple.com/app/id6744367994) |

## Visual language

_Washi, hanko, wagara, wayfinding systems, type and legibility._

| ID | Source | What to borrow | Link |
|---|---|---|---|
| C2 | **Colour value dictionaries: colordic.org 和色大辞典, Wikipedia, japanesecolors.com, Stefan Imhoff** (various, Web) | Pick one authority for names, treat hex as inspiration, and derive accessible tokens (a plain vermilion like #EB6101 is only 3.36:1 on white, computed). | [open](https://www.colordic.org/w) |
| C3 | **Wagara patterns: meanings and generators** (Japanese Taste; KASANE generator; Made Good; CodePen (yuhomyan), Web) | Very quiet tiled pattern (6 percent contrast or less) for headers and empty states. For Flutter, tile a generated SVG with flutter_svg or paint it in a CustomPainter (my engineering note). | [open](https://japanesetaste.com/blogs/japanese-taste-blog/traditional-japanese-patterns-and-their-meanings-a-complete-guide) |
| C7 | **Tokyo Metro line colours, letters and numbers (and Toei)** (Tokyo Metro; Toei; community hex template, Official site, community template) | Colour plus letter plus number roundel to code each app section (for example "T-01 Talk"). Do not reuse the real line colours or letters, derive our own hues. | [open](https://www.tokyometro.jp/en/subwaymap/index.html) |
| C9 | **MUJI and Kenya Hara: "emptiness"** (Dezeen; Quartz; Metropolis, Interviews and features) | One idea per screen; let the translated text be the hero; no decorative chrome; generous margins. | [open](https://www.dezeen.com/2017/12/13/kenya-hara-exclusive-interview-muji-us-expansion-brand-aesthetic/amp/) |
| C11 | **Google Fonts: Japanese families (Zen collection, BIZ UD, Noto)** (Google Fonts; Morisawa, Google Fonts, Google Fonts blog) | Type pairings; BIZ UDPGothic for signage-like legibility; bundle fonts in the app for offline use. | [open](https://googlefonts.github.io/japanese) |
| D9 | **Thumb zone and one-handed use** (Smashing Magazine (Steven Hoober); Microsoft Research, Articles and study) | Mic, keypad and primary actions in the bottom third; targets of about 9.6 mm (roughly 60 dp, since 1 dp is about 0.159 mm) for the mic and keypad keys. | [open](https://smashingmagazine.com/2016/09/the-thumb-zone-designing-for-mobile-users) |
| D12 | **Legibility in bright light** (University of Waterloo (GI 2026); GSMArena, Paper (PDF), test article) | Solid colours, large type, no faint greys or subtle tints, an "Outdoor" high-contrast toggle, and real-sunlight testing. | [open](https://cs.uwaterloo.ca/~dvogel/gi2026/papers/1075b.pdf) |

## Visual-language notes carried into the design system
* Wagara patterns (seigaiha waves, asanoha hemp leaf, shippo seven treasures, kikko tortoiseshell): at most a 6% tint in headers and empty states; draw as SVG/CustomPainter, tile, never a photograph.
* Hanko (seal) as a component: square vermilion, slight rotation, multiply blend, ≥ 32 dp; decorative, must not imply authentication.
* Station codes and roundels: our own hues and letters, **not** the official Tokyo Metro/Toei colours or codes.
* Public pictograms: draw our own in the same spirit; the official JIS Z 8210 symbols need a licence check.
* Fonts (Google Fonts, OFL): Zen Kaku Gothic New, Shippori Mincho, BIZ UDPGothic, M PLUS Rounded 1c, DotGothic16, Noto Sans JP (bundle as assets; subset CJK).
