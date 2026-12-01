# Japan travel companion (Flutter): UI inspiration and visual-direction research

Prepared 2026-12-01. Screens in scope: Talk (voice interpreter), Lens (camera translate), Map, Yen (converter), Today (trip hub).

---

## 0. Read this first

### 0.1 Verification status (important)

- **Every item below is SEARCH-ONLY.** WebFetch failed for both hosts I tried, `apps.apple.com` and `www.behance.net`, with `getaddrinfo ENOTFOUND`. The error says the host is outside the session's allowed network domains or does not exist; both are real, widely used sites, so this is almost certainly the session's network allow-list. The tool's own guidance was to stop trying more sites once a second host failed the same way, so I stopped. I did not try to route around it.
- Consequence: I read **no page in full**. I never saw an `og:image` or `<img src>`, so the **Image URL column says "none found" for every row**. No image URL was guessed.
- What I saw per item is the search backend's summary of the page plus its title and URL. Where a page was only a listing (title and tags), the row says so. Where summaries conflicted, the row says so.
- The WebSearch budget (200 per turn, shared) ran out before a final check on Google Translate's 2026 redesign. That row rests on earlier snippets.
- No Google Play URLs surfaced in any search, so store links are App Store listings only.
- Muzli: nothing surfaced. UI8: no Japan or Tokyo kit surfaced, only generic travel-booking kits. Mobbin: Flighty flows surfaced, no Google Translate flows. nipponcolors.com itself did not appear in results.
- **To upgrade items to CONFIRMED and capture image URLs:** allow `apps.apple.com`, `dribbble.com`, `www.behance.net`, `medium.com`, `contra.com`, `awwwards.com`, `fonts.google.com`, `colordic.org` and the image CDNs those sites serve from, in the session's network settings, then re-run a fetch pass.
- The palettes in section 5 are **our proposals**, not sourced claims. Contrast ratios were **computed by me** with the WCAG 2.x formula (see Appendix C).

### 0.2 Best pages to open first (to SHOW the user real screens)

Official store screenshots live on the App Store pages. I could not extract the image URLs, but the pages can be opened directly.

1. Dribbble tag wall for Japan travel UI: https://dribbble.com/tags/japan_travel
2. Mobbin, Flighty iOS home flow (real screens): https://mobbin.com/explore/flows/2dd88e76-6e74-466c-856b-9716350becd4
3. Pageflows, Citymapper iOS recorded flows: https://pageflows.com/citymapper/
4. Screens Design, itinerary app roundup: https://screensdesign.com/articles/travel-itinerary-app-design-examples/
5. App Store pages with official screenshots: Apple Translate https://apps.apple.com/app/translate/id1514844618 , Google Translate https://apps.apple.com/app/414706506 , Flighty https://apps.apple.com/app/id1358823008 , Elk https://apps.apple.com/app/id1189748820 , Tripsy https://apps.apple.com/app/id1429967544
6. Tokyo Metro official subway map (line colours and codes in situ): https://www.tokyometro.jp/en/subwaymap/index.html
7. Dribbble concepts: https://dribbble.com/yukimirrorcle (red and white Japan travel app), https://dribbble.com/shots/23970378-Lingify-AI-Translator-App-UI-Kit (translator light and dark), https://dribbble.com/dima-lysenko/shots (dark converter keypad)

Legend for the Status column: CONFIRMED = I fetched or saw the page itself. SEARCH-ONLY = seen only in search results. A star after the ID marks a top pick.

---

## 1. Section A: Travel and Japan-themed UI concepts and case studies

| ID | Title | Creator / app | Platform | Page URL | Image URL | What it shows (per search listing) | Borrow | Informs | Status |
|---|---|---|---|---|---|---|---|---|---|
| A1 ★ | Travel app - Japan (red and white mobile home design) | yukimirrorcle | Dribbble (profile) | https://dribbble.com/yukimirrorcle | none found | Listing tags: dailyui, home, red, white, travel UI. Title and tags only; shot not opened. | Judge visually: red on white as a starting point for vermilion on paper. Check whether red is a fill or just an accent. | Design language, Today | SEARCH-ONLY |
| A2 | Doko (どこ), Interfaces of a Japan-Tour Application | tutu piqiu | Dribbble (profile) | https://dribbble.com/tutu-piqiu | none found | Japan tour app interface set. Tags: japan, travel app, ux, product design, mobile ui, sketch. No screenshots or description seen. | Nothing verified. Open it to judge Japan-specific layout conventions. | Today, Map | SEARCH-ONLY |
| A3 | Japantrip, Travel Guide Mobile App | ininaufal | Dribbble (shots page) | https://dribbble.com/ininaufal/shots | none found | Tags: booking, clean, ios, japan, tour guide, trip planner. Title and tags only. | Candidate for itinerary and guide card layout. Verify visually. | Today | SEARCH-ONLY |
| A4 | Kabin, Hotel Traveler App (Japanese hotel brand) | Now Then Design | Dribbble (tag page) | https://dribbble.com/nowthendesign/tags/mobile | none found | Hotel traveller app and booking experience. Tags: hotel, ios, japan, login, reservation. | Possible pattern for a "my hotel" card (name, address, phone) that feeds the show-to-local cards. Verify visually. | Today, Map | SEARCH-ONLY |
| A5 ★ | Dribbble tag walls: Japan Travel, Visit Japan, Japan UX, Travel App Japan Torii | various | Dribbble | https://dribbble.com/tags/japan_travel <br> https://dribbble.com/tags/visit_japan <br> https://dribbble.com/tags/japan-ux <br> https://dribbble.com/tags/travel_app_japan_torii | none found | Board-style listings. Search summary: card-based Japan travel layouts with weather and rating; recurring motifs of torii, Mount Fuji, sakura and neon Tokyo; glassmorphism and minimal landing concepts; a Japan AR travel-guide concept. | Fastest way to show the user a wall of real Japan-travel UI. Also a warning: torii, Fuji and sakura are clichés on this wall, so use sparingly. | Design language, Today | SEARCH-ONLY |
| A6 | Voice language translation app concept | MindInventory | Dribbble | https://dribbble.com/shots/4464140-Voice-language-translation-app-concept | none found | Per summary: record while the mic is held, translate on release; automatically switches between default and detected local language. | Optional hold-to-talk mode; automatic language switching. | Talk | SEARCH-ONLY |
| A7 ★ | Lingify, AI Translator App UI Kit | Sobakhul Munir Siroj | Dribbble | https://dribbble.com/shots/23970378-Lingify-AI-Translator-App-UI-Kit | none found | Kit covering text, voice, conversation, image, document and website translation; includes light and dark themes. | How a translator organises its modes; a paired light and dark token set. | Talk, Lens, Design language | SEARCH-ONLY |
| A8 | Mobile Currency Converter | Dima Lysenko | Dribbble (shots page) | https://dribbble.com/dima-lysenko/shots | none found | Tags: calculator ui, currency converter, currency switcher, dark mode, dark theme, keypad design. Visuals not seen. | Dark keypad with a currency switcher. Judge key size and spacing visually. | Yen | SEARCH-ONLY |
| A9 ★ | Minimalist Currency Converter for iOS | Michael Chumak | Contra | https://contra.com/p/Peob7ZoP-minimalist-currency-converter-for-i-os | none found | Case study: minimalist iOS converter with a custom numeric keypad built for fast entry; light theme with green accents. | A custom in-app keypad (not the system keyboard) and minimal chrome. | Yen | SEARCH-ONLY |
| A10 | Tokyo Tours: Three-Day Sakura Circuit (guidebook) | creator not shown | Behance | https://www.behance.net/gallery/76230065/Tokyo-Tours-guide-book | none found | Printed guidebook for a cherry-blossom tour of Tokyo. Companion app idea: scan Plus Codes with the camera, then hand off to the maps app for directions. | Editorial guidebook feel for Today ("a day is a spread"); hand off turn-by-turn to the native maps app instead of rebuilding it. | Today, Map, Design language | SEARCH-ONLY |
| A11 ★ | Case study UX/UI: Tokyo Subway Navigation App Redesign | Maria Dabek | Medium | https://medium.com/@maria.dabek92/case-study-ux-ui-tokyo-subway-navigation-app-redesign-ae77a234e39e | none found | 4 interviews and 3 low-fi tests. Findings: the map was hard to read on a phone and key controls sat out of thumb reach. Redesign enlarged fonts and moved the most important functions to the lower part of the screen. Pain points: no real-time departures, no address lookup, no route sharing. | Bottom-anchored primary actions; larger type; route sharing; address lookup. | Map, Design language | SEARCH-ONLY |
| A12 | UI/UX Design in Japan: the cultural differences and how they affect UI/UX design | ysknd | Medium | https://ysknd.medium.com/ui-ux-design-in-japan-e3e5fb7613f | none found | Argues Japanese users tend to see informative, functional designs as more trustworthy than simplified ones; notes a booking site used different search layouts for English and Japanese. | The cards shown to Japanese readers (taxi, staff) should be information-complete: name, address, phone, small map. Consider a denser variant for them. | Map (show-to-local), Design language | SEARCH-ONLY |
| A13 | Collecting Stamps on Mt. Fuji (Awwwards Site of the Day, 27 Apr 2024) | agency not shown | Awwwards | https://www.awwwards.com/sites/collecting-stamps-on-mt-fuji | none found | Award listing (score 7.33) with a typography section. Whether it uses washi or sumi is unknown. | Stamp collecting as a delight mechanic; pairs with goshuin apps (C5). Judge visually. | Today, Design language | SEARCH-ONLY |
| A14 | MiSO TONE (Awwwards Honorable Mention) | not shown | Awwwards | https://www.awwwards.com/sites/miso-tone | none found | Described as representing the Japanese aesthetic of wabi-sabi. | Mood reference for restraint and texture in "Washi & Ink". Judge visually. | Design language | SEARCH-ONLY |
| A15 | Seasonal UI of Japan Travel App (concept: theme follows seasonal scenery, cherry-blossom feel) | concept name "Japlan" per summary | Pinterest pin | https://www.pinterest.com/pin/seasonal-ui-of-japan-travel-app--661184789031314848/ | none found | Concept that changes theme with Japan's seasonal scenery. | Optional seasonal accent swap (sakura in spring, koyo in autumn) in the Today header only. | Today, Design language | SEARCH-ONLY |
| A16 | Travel itinerary app design examples | screensdesign.com | Screens Design (article) | https://screensdesign.com/articles/travel-itinerary-app-design-examples/ | none found | Roundup including Plotline and Rhyme (trip plan over an interactive map) and Tripsy's itinerary screen. | Real screens for an itinerary list sitting over a map. | Today, Map | SEARCH-ONLY |

---

## 2. Section B: Shipping apps to borrow from

All store links are App Store listings. Conversation-UI write-ups for Google Translate and Apple Translate are in section 4 (D1 to D4).

| ID | Title | Creator / app | Platform | Page URL | Image URL | What it shows | Borrow (precise) | Informs | Status |
|---|---|---|---|---|---|---|---|---|---|
| B1 ★ | Google Translate: conversation (split-screen) and instant camera | Google LLC | App Store listing, plus press and design write-ups | https://apps.apple.com/app/414706506 <br> https://blog.google/products/translate/google-translates-instant-camera-translation-gets-upgrade/ <br> https://www.androidcentral.com/apps-software/google-lens-will-replace-google-translate-camera-mode | none found | Listing: up to 133 languages, offline translation, instant camera translation, photo translation, bilingual conversation. Camera: overlay on the live view, auto language detection, works offline if language packs are downloaded. Android Central (date not shown in results): Translate's camera mode moved to Google Lens and Scan and Import was removed. Conversation details: see D1 to D3. | Talk: split-screen toggle, flipped top half, ice-breaker starter phrases (D1 to D3). Lens: live overlay plus auto-detect plus downloadable offline pack. | Talk, Lens | SEARCH-ONLY |
| B2 | Papago | NAVER | App Store listing, plus a travel guide | https://apps.apple.com/app/id1147874819 <br> https://sg.trip.com/guide/phone/papago-translate-app.html | none found | 14 languages including Japanese; two-way conversation mode, described by one source as split-pane. One travel guide says only text translation works offline (other sources are vaguer). Reviewers rate its Japanese output well; one calls conversation mode its best feature. | Face-to-face split-pane conversation. Lesson: state exactly what works offline ("text only") so users are not surprised. Test in airplane mode. | Talk | SEARCH-ONLY |
| B3 ★ | Apple Translate | Apple | App Store listing, plus Apple Support and MacRumors | https://apps.apple.com/app/translate/id1514844618 <br> https://support.apple.com/guide/iphone/translate-text-voice-and-conversations-iphd74cb450f/16.0/ios <br> https://www.macrumors.com/how-to/use-conversation-mode-translate-app/ | none found | Rotate to landscape for conversation view; auto-detects when you start and stop speaking; "Face to Face" view so each person sees the conversation from their own side; expand a translation into a large-text view to show someone; downloaded languages work offline and On-Device Mode exists. | Auto start/stop detection (no press and hold); face-to-face layout; large-text "show this" view; an explicit on-device toggle. | Talk, show-to-local | SEARCH-ONLY |
| B4 | DeepL Translate and DeepL Voice for Conversations | DeepL SE | App Store listing, plus DeepL academy | https://apps.apple.com/cy/app/id1552407475 <br> https://www.deepl.com/en/academy/voice-for-conversations | none found | Listing: real-time camera translation, dictation, text-to-speech, photo and file translation. Conversations guide: pick languages, switch to a face-to-face view so the phone does not have to be passed back and forth; group conversations. Sources disagree on whether Conversations is in the base app or a separate DeepL Voice product or tier. | Face-to-face view without handing the phone over. Check the tier before copying its feature set. | Talk | SEARCH-ONLY |
| B5 ★ | iTranslate Converse | iTranslate | App Store listing, plus App Store developer story | https://apps.apple.com/dm/app/id1241264761?l=en-gb <br> https://apps.apple.com/us/story/id1423244746 | none found | 2018 Apple Design Award winner. Developer interview: the team wanted the entire screen to be a button. A press review describes tap-to-speak and hold-to-translate and turning the phone upside down so the mic faces up; haptic feedback via 3D Touch; 38 languages. | Huge hit area for the mic (whole half-screen), haptics on start and stop, layout that tolerates the phone being turned around. | Talk | SEARCH-ONLY |
| B6 | SayHi Translate | SayHi | App Store listing, plus Laptop Mag review | https://apps.apple.com/us/app/id437818260 <br> https://www.laptopmag.com/reviews/apps/sayhi-translate | none found | Spare interface with an icon toolbar (favourite language, help, phrases, volume, settings). Pick two languages, tap, speak, hear the translation. A text version is also shown so users can check the app understood them. Needs internet. | Echo-back of the recognised source text; very light chrome. | Talk | SEARCH-ONLY |
| B7 ★ | VoiceTra | NICT (Japan) | App Store listing, plus official FAQ | https://apps.apple.com/app/581137577 <br> https://voicetra.nict.go.jp/en/faq.html | none found | Speech screen shows input text, then translation, then back-translation ("meaning of translation results"). Instant direction switch; AUTO (2 languages) detection; "end speech input automatically"; auto-play of speech output. Cloud-only: no offline use except the history list. | A back-translation line under each translation as a trust cue; hands-free end-of-speech detection. Warning: cloud-only, so our offline story must be explicit. | Talk | SEARCH-ONLY |
| B8 ★ | Google Lens translate | Google | Google Search Help, TechCrunch, Android Central | https://support.google.com/websearch/answer/14516623?hl=en <br> https://techcrunch.com/2019/05/28/google-rolls-out-dining-and-translation-filters-to-lens | none found | Translate filter overlays the translation on the original words in the live view; tap the shutter to capture a still for more time; select a text region and choose Copy, Listen, Translate or Search. | Live mode plus snap mode (shutter freezes the frame); select a region and get action chips. | Lens | SEARCH-ONLY |
| B9 ★ | Citymapper | Citymapper | App Store listing, Pratt critique, Econsultancy, Pageflows | https://apps.apple.com/gb/app/citymapper-your-transport-app/id469463298 <br> https://ixd.prattsi.org/2026/09/design-critique-citymapper/ <br> https://econsultancy.com/six-features-to-appreciate-about-citymappers-ux/ <br> https://pageflows.com/citymapper/ | none found | Choose mode first; route options with time, mode, ease and cost; mode filters (Classic, Walk Less, Turbo, Price, Step-Free) act as constraints; GO turn-by-turn; background GPS only in GO mode. Pageflows hosts recorded iOS flows (onboarding, planning a trip). | Route cards with time, transfers and price chips; "walk less / fewer transfers" filter chips; GPS only while actively navigating (battery). | Map | SEARCH-ONLY |
| B10 | Apple Maps | Apple | App Store listing, Apple HIG, MacRumors | https://apps.apple.com/jp/app/apple-maps/id915056765?l=en&mt=8 <br> https://developer.apple.com/design/human-interface-guidelines/maps.md <br> https://www.macrumors.com/2024/08/07/apple-maps-real-time-transit-info-tokyo/ | none found | HIG: several place-card styles including a sheet style. Transit directions live in a route card; tap fares to see IC-card or cash fares where available. Real-time transit for more than 20 Tokyo-area lines (Aug 2024). Sheet detent heights were not found. | Place card as a sheet; a fare line (IC card vs cash) inside the route card. | Map | SEARCH-ONLY |
| B11 ★ | Google Maps | Google | App Store listing, 9to5Google, Google Maps Help | https://apps.apple.com/jp/app/google-maps/id585027354?l=en <br> https://9to5google.com/2025/04/24/google-maps-sheet-redesign-android/ <br> https://support.google.com/maps/answer/7358957?hl=en | none found | Sheet-based layout (a fully expanded sheet still leaves a sliver of map); action carousel docked at the bottom (Directions, Start, Save, Share and so on); Saved/You tab with "Your lists" and carousels. Google's help page: transit, bicycling and walking directions are unavailable offline. | A sheet that never fully hides the map; a docked action row; saved-lists UX. Cache our own route cards, because Google's offline mode excludes transit. | Map | SEARCH-ONLY |
| B12 ★ | Flighty | Flighty | App Store listing, Apple Developer "Behind the Design", Mobbin | https://apps.apple.com/app/id1358823008 <br> https://developer.apple.com/news/?id=970ncww4 <br> https://mobbin.com/explore/flows/2dd88e76-6e74-466c-856b-9716350becd4 | none found | 2023 Apple Design Award. Apple's story: look mirrors time-honoured airport design conventions; Live Activities and Dynamic Island recall airport signage; one row per flight, like a board. Mobbin hosts Flighty iOS flows (home flow: 5 screens). | A departure-board row for the "next item" on Today; signage-style hierarchy; a lock-screen Live Activity for the next train. | Today, Design language | SEARCH-ONLY |
| B13 | Wanderlog | Wanderlog | App Store listing, Wanderlog site | https://apps.apple.com/us/app/wanderlog/id1476732439 <br> https://wanderlog.com/travel-maps | none found | Places pinned to a Google-Maps-based travel map; layered map; route optimizer; drive and walk times between places. Some reviews report lag on button taps. | Itinerary and map-pin sync; inter-stop travel times. Keep lists light to avoid the lag complaints. | Map, Today | SEARCH-ONLY |
| B14 ★ | Tripsy | Tripsy | App Store listing, MacStories review | https://apps.apple.com/app/id1429967544 <br> https://www.macstories.net/reviews/tripsy-review-the-ultimate-trip-planner-for-iphone-and-ipad/ | none found | MacStories: modal cards "implemented extremely well", like Apple's Maps and Shortcuts; sharp in light and dark; email import; offline; calendar sync; one-click to Waze, Google Maps or Uber; compact itinerary view; drag-to-reorder. No Apple Design Award for Tripsy appeared in results, so none is claimed. | Modal card for an itinerary item; compact vs detailed itinerary toggle; one-tap "open in maps". | Today, Map | SEARCH-ONLY |
| B15 | TripIt | TripIt | App Store listing | https://apps.apple.com/app/id311035142 | none found | Offline access to confirmation details; forward-email import; plot a trip in Apple or Google Maps; VoiceOver and Larger Text support. Reviews report parsing errors (for example AM/PM). | A "confirmations vault" readable offline with big tap-to-copy numbers; show parsed vs raw text to avoid AM/PM errors. | Today | SEARCH-ONLY |
| B16 | Currency Converter by Wise (and Wise's amount screen) | Wise | App Store listing, SaasFrame design reference | https://apps.apple.com/us/app/id1563772058 <br> https://www.saasframe.io/examples/wise-convert-money | none found | Converter app focuses on live rates and rate history. SaasFrame (a third-party design reference, not Wise's spec) describes a large amount input with a small label above and a currency selector beside the value, generous whitespace and one shared content width. Wise help shows a direction-aware label ("You send exactly"). | Big amount with a currency chip beside it; small direction label above; calm whitespace. | Yen | SEARCH-ONLY |
| B17 | XE | Xe | App Store listing, XE site | https://apps.apple.com/us/app/-/id315241195 <br> https://www.xe.com/apps/ios/ | none found | Listing: saves the most recent rates for offline viewing; monitor up to 10 currencies; rate alerts; widget (reviews mixed, some say offline view broke). | A "last updated" label plus a usable last-known rate offline; keep the watchlist tiny (JPY and home currency). | Yen | SEARCH-ONLY |
| B18 | Revolut | Revolut | App Store listing, Revolut converter page | https://apps.apple.com/bg/app/revolut/id932493382 <br> https://www.revolut.com/currency-converter/?amount=1000 | none found | Only help and marketing pages surfaced, no UI teardown. Exchange flow shows total cost and rate before converting; the public converter lets you type either the amount you start with or the amount you receive. | Two-way entry (I pay / I get) with rate transparency. Visual details not verified. | Yen | SEARCH-ONLY (low confidence on visuals) |
| B19 ★ | Elk Currency Converter | Clean Shaven Apps | App Store listing, TechCrunch (2017) | https://apps.apple.com/app/id1189748820 <br> https://techcrunch.com/2017/04/13/elk-is-a-zero-clutter-currency-converter-app/ | none found | A list of ten values in set increments with the conversion beside each; swipe left or right adds or removes a zero; picks the first two currencies from location and phone settings. Downside noted: precise amounts are harder to enter. | A "price ladder" (¥100, ¥500, ¥1,000, ¥5,000, ¥10,000 with converted values) as the glanceable default, swipe to scale by 10, plus a keypad for exact amounts. | Yen | SEARCH-ONLY |
| B20 ★ | Japan Travel by NAVITIME (App Store title "Japan Travel - Smart Transit") | NAVITIME | App Store listing, NAVITIME taxi guide | https://apps.apple.com/app/id686373726 <br> https://japantravel.navitime.com/en/area/jp/guide/NTJhowto0061-en/ | none found | Route search from a zoomable Tokyo-area map; all transport modes; saves up to 50 recent routes viewable offline; Japan Rail Pass mode; offline spot search; paid: disruption alternatives and voice navigation. Taxi guides say its website can switch an address into Japanese to show a driver. | Offline "recent routes"; pass-aware routing; an "address in Japanese" view. | Map | SEARCH-ONLY |
| B21 | Japan Official Travel App (JNTO) | Japan National Tourism Organization | JNTO site, Time Out Tokyo, AppAdvice | https://www.japan.travel/en/plan/useful-apps/ <br> https://www.timeout.com/tokyo/blog/the-jnto-has-released-a-new-travel-app-to-guide-you-around-the-country-092517 <br> https://appadvice.com/app/japan-official-travel-app/1230367186.amp | none found | Articles, maps, route search, an offline-save feature. No translation found. Launch languages Chinese (Simplified and Traditional), English, Korean per sources. A 2017 report planned offline search for Wi-Fi spots and tourist information offices (shipped or not is unconfirmed). Sources are older and secondary. | An explicit "save for offline" affordance; official information layers (tourist info offices, Wi-Fi). Low confidence. | Today, Map | SEARCH-ONLY |
| B22 | Tabelog (multilingual app) | Tabelog | App Store listing, Tabelog site | https://apps.apple.com/us/app/-/id6752922875 <br> https://tabelog.com/en/tabelog-multilingual-app | none found | Launched 17 Nov 2025 in English, Traditional Chinese and Korean; interactive map; filters for average price and private room; booking by time and party size; 800,000+ restaurants per listing. A travel article says scores are strict (about 3 percent above 3.5). One user review: 40-listing save cap, wants ratings shown on map pins. | A restaurant place card: score badge, price band, book, "show address in Japanese"; ratings on map pins. | Map | SEARCH-ONLY |

---

## 3. Section C: Japanese visual language

Reference data for this section is in Appendix A (colour values) and Appendix B (fonts).

| ID | Title | Creator / app | Platform | Page URL | Image URL | What it shows | Borrow | Informs | Status |
|---|---|---|---|---|---|---|---|---|---|
| C1 | Nippon Colors: 250 traditional colours (data export and app) | Qotes/Colors (GitHub); Nippon Colors app | GitHub, App Store | https://github.com/Qotes/Colors <br> https://apps.apple.com/app/id1389937356 | none found | Export of the Nippon Colors palette, with data credited to the 2007 PIE Books volume "日本の伝統色 The Traditional Colors of Japan". App described as a curated collection of traditional Japanese colours. | Authoritative names (kanji and romaji) for our tokens: shu, ai, sumi and so on. | Design language | SEARCH-ONLY |
| C2 ★ | Colour value dictionaries: colordic.org 和色大辞典, Wikipedia, japanesecolors.com, Stefan Imhoff | various | Web | https://www.colordic.org/w <br> https://www.colordic.org/colorsample/2239 <br> https://en.wikipedia.org/wiki/Traditional_colors_of_Japan <br> https://japanesecolors.com/ <br> https://stefanimhoff.de/traditional-colors-of-japan/ | none found | Hex, RGB and CMYK for hundreds of colours. **Sources disagree widely** (Appendix A). Imhoff's page, based on Nobuyoshi Hamada's book, lists Nadeshiko #DC9FB4 and Suo #8E354A. | Pick one authority for names, treat hex as inspiration, and derive accessible tokens (a plain vermilion like #EB6101 is only 3.36:1 on white, computed). | Design language | SEARCH-ONLY |
| C3 ★ | Wagara patterns: meanings and generators | Japanese Taste; KASANE generator; Made Good; CodePen (yuhomyan) | Web | https://japanesetaste.com/blogs/japanese-taste-blog/traditional-japanese-patterns-and-their-meanings-a-complete-guide <br> https://kasane-adl.pages.dev/tools/wagara-generator <br> https://madegooddesigns.com/?p=134346 <br> https://codepen.io/yuhomyan/pen/VwKeGXg | none found | Seigaiha: overlapping semicircles, "blue ocean waves", continuing happiness. Asanoha: hemp leaf, growth. Shippo: interlocking circles, "seven treasures". Kikko: hexagonal tortoiseshell, longevity. Generators export seamless SVG and CSS for seigaiha and asanoha; the CodePen builds an asanoha-style tile from stacked CSS linear-gradients (code not read). | Very quiet tiled pattern (6 percent contrast or less) for headers and empty states. For Flutter, tile a generated SVG with flutter_svg or paint it in a CustomPainter (my engineering note). | Design language | SEARCH-ONLY |
| C4 ★ | Hanko (seal) as a UI element | react-hanko (npm); nippon.com Japan Glances; Spoon and Tamago; Stefan Imhoff design system | Web | https://npmjs.org/package/react-hanko <br> https://www.nippon.com/en/features/jg00077/hanko-and-inkan-japanese-stamps-and-personal-seals.html <br> https://www.spoon-tamago.com/shachihata-hanko-ink-colors-of-nature/ <br> https://www.stefanimhoff.de/design-system/logo/ | none found | react-hanko renders name seals with ring colour, ring size and text rotation props. Imhoff's design system draws its logo from the hanko tradition, with a 16 px minimum for favicons and 32 px for small UI. Hanko ink is traditionally vermilion (shuniku). Caveat from sources: a decorative seal must not imply it authenticates anything. | A stamp component: square vermilion seal, a few degrees of rotation, multiply blend, 32 dp or larger, used for "Saved / Visited / Paid" moments. | Design language, Today, Map | SEARCH-ONLY |
| C5 ★ | Goshuin and stamp-book apps | Tabi: Shrine, Temple and Castle; Goshuin Atlas Japan | App Store | https://apps.apple.com/app/id6744367994 <br> https://apps.apple.com/us/app/goshuin-atlas/id6746737093 | none found | Tabi: passport-style stamp book that fills page by page, stamps added automatically when you visit (490+ places), shareable stamp cards. Goshuin Atlas: map and temple database, scan your goshuin, full-screen photo viewer, route cards for the 88-temple Shikoku pilgrimage. Several listings stress offline use. | A "trip passport": stamps auto-collected at saved or visited places, a full-screen viewer, a shareable card. | Today, Map | SEARCH-ONLY |
| C6 ★ | JIS Z 8210 public information symbols (案内用図記号) | JSA / JISC; METI; MLIT; Cabinet Office | Government and standards PDFs | https://webdesk.jsa.or.jp/preview/pre_jis_z_08210_000_000_2017_j_ed10_ch.pdf <br> https://www.meti.go.jp/policy/economy/hyojun-kijun/jiskouji/pdf/2025012001-e.pdf <br> https://www.mlit.go.jp/sogoseisaku/barrierfree/content/001727468.pdf <br> https://www.bousai.go.jp/kyoiku/zukigo/pdf/symbol_02.pdf | none found | Standard for public guidance symbols, based on ISO 7001. Editions seen: 2002 (125 standard symbols), 2017, 2022. In 2025 JISC established JIS Z 8211-1 to -3 (design principles for such symbols). An MLIT accessibility document reproduces the public-facility chart including toilets. Not confirmed: the exit symbol entry, which edition is current, and reuse licensing. | Use the standard pictograms for place categories and show-to-local cards instead of custom icons. Style: heavy, filled, geometric. Check licensing before shipping. | Map, Design language | SEARCH-ONLY |
| C7 ★ | Tokyo Metro line colours, letters and numbers (and Toei) | Tokyo Metro; Toei; community hex template | Official site, community template | https://www.tokyometro.jp/en/subwaymap/index.html <br> https://www.marefa.org/%D9%82%D8%A7%D9%84%D8%A8:Ja-rail-color/doc <br> https://www.kotsu.metro.tokyo.jp/eng/subway_stations/ | none found | Station codes are a line letter plus a number, for example "G16" in an orange circle for Ueno on the Ginza Line (per a search summary of numbering coverage). Community hex from a marefa template (not official): Ginza G #FF9500, Marunouchi M #F62E36, Hibiya H #B5B5AC, Tozai T #009BBF, Chiyoda C #00BB85, Namboku N #00AC9B, Fukutoshin F #9C5E31, Yurakucho Y #C1A470; Toei A #EC6E65, I #006CB6, E #CE045B, S #B0C124 (one secondary source). Line-number sources conflict. | Colour plus letter plus number roundel to code each app section (for example "T-01 Talk"). Do not reuse the real line colours or letters, derive our own hues. | Design language | SEARCH-ONLY |
| C8 ★ | JR East station numbering and signage | JR East; Japan Today; Japan Times; Ata Distance; JRPass | News and blogs | https://japantoday.com/category/national/jr-east-to-introduce-numbering-system-at-all-stations-in-tokyo <br> https://japantimes.co.jp/news/2016/03/30/national/jr-train-stations-tokyo-get-visitor-friendly-alphanumeric-ids <br> https://atadistance.net/2016/08/23/tokyo-station-signage/ <br> https://www.jrpass.com/blog/how-to-read-japanese-train-station-signs-like-a-local | none found | Introduced Oct 2016: two-letter line codes with line colours; hub stations get three letters (UEN, TYO). Name boards put the current station centre with neighbours smaller and a notched band for direction. Yellow exit boards. Transfers follow the destination line's colour. | A "running-in board" header for route cards (current stop large, previous and next small, direction notch); yellow exit-sign chips ("Exit B3"). | Map, Design language | SEARCH-ONLY |
| C9 ★ | MUJI and Kenya Hara: "emptiness" | Dezeen; Quartz; Metropolis | Interviews and features | https://www.dezeen.com/2017/12/13/kenya-hara-exclusive-interview-muji-us-expansion-brand-aesthetic/amp/ <br> https://qz.com/quartzy/1140182/mujis-design-philosophy-is-emptiness-not-minimalism-says-kenya-hara <br> https://metropolismag.com/projects/kenya-hara-breaks-down-muji-unique-appeal/ | none found | Hara frames MUJI as "emptiness", not minimalism: the absence of heavy decoration, calm, a receptacle users fill. | One idea per screen; let the translated text be the hero; no decorative chrome; generous margins. | Design language | SEARCH-ONLY |
| C10 | Japanese poster and graphic design lineage | Cooper Hewitt; AIGA Eye on Design; Wikipedia; Awwwards | Museum and design press | https://www.cooperhewitt.org/2015/12/05/do-i-look-simple/ <br> https://eyeondesign.aiga.org/poster-picks-steven-heller-on-5-top-ikko-tanaka-designs/ <br> https://en.wikipedia.org/wiki/Yusaku_Kamekura <br> https://www.awwwards.com/inspiration/typography-in-japanese-posters | none found | Kamekura: boldly minimal, colour, light, geometry (1964 Olympics poster). Ikko Tanaka: modernism fused with Japanese tradition, playful, linked to MUJI's branding. The Awwwards collection page was seen by title only. | Bold flat colour blocks, large numerals, playful geometric accents in empty states. | Design language | SEARCH-ONLY |
| C11 ★ | Google Fonts: Japanese families (Zen collection, BIZ UD, Noto) | Google Fonts; Morisawa | Google Fonts, Google Fonts blog | https://googlefonts.github.io/japanese <br> https://fonts.googleblog.com/2021/10/say-hello-to-our-big-new-japanese.html <br> https://fonts.googleblog.com/2022/04/morisawa-biz-universal-design-ud.html | none found | Details per family in Appendix B (weights, variable status, legibility notes). The BIZ UD post says the fonts simplify letterforms (no hane or geta) to remove ambiguity; UDP variants have proportional kana. | Type pairings; BIZ UDPGothic for signage-like legibility; bundle fonts in the app for offline use. | Design language | SEARCH-ONLY |
| C12 | Tokyo Night palette reference | tokyonight.org | Web | https://tokyonight.org/palette/ | none found | Night background #1a1b26; Storm background #24283b; foreground #c0caf5; cyan #7dcfff; green #9ece6a; orange #ff9e64; yellow #e0af68; red #f7768e (palette reference). Blue #7aa2f7 and magenta #bb9af7 come from community ports. | A ready dark base for the "Tokyo Night" direction. It is a code-editor theme, "Tokyo" in name only, so adapt and check contrast. | Design language | SEARCH-ONLY |
| C13 | Paper-grain techniques (feTurbulence) | Codrops; freeCodeCamp | Tutorials | https://tympanus.net/codrops/2019/02/19/svg-filter-effects-creating-texture-with-feturbulence/ <br> https://www.freecodecamp.org/news/grainy-css-backgrounds-using-svg-filters/ | none found | SVG feTurbulence noise as a CSS background, inlined as a data URL; a performance caveat is noted. These are web techniques, not Flutter. | Washi grain in Flutter via a small pre-rendered tileable PNG or WebP (my suggestion), 3 to 4 percent strength. | Design language | SEARCH-ONLY |

---

## 4. Section D: UX patterns for our specific problems

| ID | Title | Creator / app | Platform | Page URL | Image URL | What it shows | Borrow | Informs | Status |
|---|---|---|---|---|---|---|---|---|---|
| D1 ★ | Designing the UI of Google Translate | Google Design | Medium | https://medium.com/google-design/134deed70268 | none found | The old conversation UI had three buttons with a big central mic. An "ice breaker" screen was added after studies showed the start of a conversation was the most awkward part; speech translation usage rose. Only fragments were returned, so speaker-highlight and split-screen details are not confirmed here. | First-turn starter phrases ("Hello", "Excuse me", "Do you speak English?") on an empty Talk screen. | Talk | SEARCH-ONLY |
| D2 | Google Translate conversation redesign (v8.0, Feb 2024) | 9to5Google | Press | https://9to5google.com/2024/02/01/google-translate-conversation-redesign/ | none found | A chat-bubble icon at the top starts a split-screen mode: the bottom half is oriented for you, the top half shows text to the other person in their orientation. | A top-bar toggle into split-screen; a 180 degree rotated top half. | Talk | SEARCH-ONLY |
| D3 | Google Translate conversation redesign (APK teardown) | Android Authority | Press | https://www.androidauthority.com/google-translate-conversation-mode-redesign-apk-teardown-3578323 | none found | Upcoming UI highlights which speaker is speaking, adds language-switch suggestion chips for the second speaker, and clearer inline translations. Android Police reportedly noted the same speaker clarity. | Active-speaker highlight (glow or fill on the speaking half); a chip to correct the detected language. | Talk | SEARCH-ONLY |
| D4 ★ | Apple Support: translate text, voice and conversations | Apple | Apple Support | https://support.apple.com/guide/iphone/translate-text-voice-and-conversations-iphd74cb450f/16.0/ios | none found | Rotate to landscape for the conversation view; speech start and stop detected automatically; Face to Face view; a large-text view to show a translation to someone; conversations work offline for downloaded languages or in On-Device Mode. | Auto endpointing; face-to-face; large-text view; explicit on-device mode. | Talk, show-to-local | SEARCH-ONLY |
| D5 ★ | TranslateAR: towards style-preserving in-situ text translation in AR (UIST 2026) | Kim et al., UW Makeability Lab | Paper (PDF) | https://makeabilitylab.cs.washington.edu/media/publications/Kim_TranslatearTowardsStylePreservingInSituTextTranslationInAugmentedReality_UIST2026.pdf | none found | Argues Google Lens, Apple Live Text and Microsoft Translator show floating overlays in a default font, losing the original style. Prototype replaces text with style-preserving translations anchored to the surface. It locks onto text once the same content is recognised consistently, which reduces jitter. | Lock the overlay after N consistent recognitions; anchor to the text region; keep the original's colour and weight where possible. | Lens | SEARCH-ONLY |
| D6 ★ | AR translation overlay patents and a student proposal | USPTO; Stanford EE368 | Patent PDFs, course proposal | https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12518113 <br> https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9037450 <br> https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8965129 <br> https://web.stanford.edu/class/ee368/Project_Autumn_1617/Proposals/proposal_chen_xu_zhou.pdf | none found | 12518113: when the device moves only slightly, reuse the last translation and place it by tracking; re-translate only when the pose change passes a threshold, to avoid drift, mismatch and font-size jumping. 9037450: align orientation of overlay text to the source text. 8965129: a target box sized to a single line of text. Stanford proposal: reflection and tilt hurt recognition; show the translation below the original rather than over it. | A re-translation gate; a framing guide ("fit one line in the box"); the option of a "below the original" layout when overlay would be cramped. Patents are cited for the patterns, not as advice to copy claims. | Lens | SEARCH-ONLY |
| D7 | Modeling and improving text stability in live captions | Google Research | Blog | https://research.google/blog/modeling-and-improving-text-stability-in-live-captions/ | none found | Layout changes are a major source of jitter. Fixes: show an interim speech result only if confidence is above 0.85; smooth scrolling and fade-in of new tokens. | Talk bubbles: interim text in a muted style, commit when confident, fade tokens in, never reflow committed lines. | Talk | SEARCH-ONLY |
| D8 ★ | "Show to a local" cards: taxi QR, address in Japanese, point-and-show | GO Pin Japan; NAVITIME; Yubisashi | App Store, guides | https://apps.apple.com/app/6767456958 <br> https://japantravel.navitime.com/en/area/jp/guide/NTJhowto0061-en/ <br> https://apps.apple.com/app/id811094280 | none found | GO Pin Japan: drop a pin, show a QR code, the driver scans it and the route opens in Google Maps. Guides advise carrying the destination in Japanese, and NAVITIME's site can switch an address into Japanese. Yubisashi apps are point-and-show phrasebooks (tap a picture, native audio plays). | One full-screen card: large Japanese name and address, phone, small map, optional QR or geo link, a "please stop here" line. Maximum brightness and keep the screen awake while shown. Also a read-aloud button. | Map, Talk | SEARCH-ONLY |
| D9 ★ | Thumb zone and one-handed use | Smashing Magazine (Steven Hoober); Microsoft Research | Articles and study | https://smashingmagazine.com/2016/09/the-thumb-zone-designing-for-mobile-users <br> https://smashingmagazine.com/2020/02/design-mobile-apps-one-hand-usage/ <br> https://www.microsoft.com/en-us/research/?p=155150 | none found | Hoober observed over 1,300 people and found three basic grips; the thumb zone is anchored to the bottom of the screen but changes with phone size. A 2006 MobileHCI study found 9.2 mm (discrete) and 9.6 mm (serial) targets sufficient for one-handed thumb use. Newer guidance is more cautious about the zone on large phones. | Mic, keypad and primary actions in the bottom third; targets of about 9.6 mm (roughly 60 dp, since 1 dp is about 0.159 mm) for the mic and keypad keys. | All | SEARCH-ONLY |
| D10 | Big-number keypads: evidence roll-up | Currency Converter Plus listing, plus A8, A9, B16, B19 | App Store | https://apps.apple.com/us/app/id504557931?mt=8 | none found | Listing advertises a specially designed big keyboard. Concepts A8 and A9 add a dark keypad and a custom numpad; Elk (B19) replaces typing with a swipeable ladder. | Keypad with 12 keys at 60 dp or more, a double-zero key (¥ amounts), haptic tick, the result always visible above the keypad, and a ladder for common prices. | Yen | SEARCH-ONLY |
| D11 ★ | Offline UX guidelines | web.dev; Material Design; Google Health Stack | Guidelines | https://web.dev/articles/offline-ux-design-guidelines <br> https://m1.material.io/patterns/offline-states.html <br> https://developers.google.com/open-health-stack/design/offline-sync-guideline?authuser=0 | none found | Tell users what state their data is in (synced or not) without overloading them; avoid the bare word "offline" because it does not say what still works; do not grey out the whole UI; a neutral grey status beats a red error style; show retry timing and reassure that pending changes will upload. Oracle and Next.js docs show a banner with a queued-changes count. | A calm banner: "Offline: translations, saved places and cards still work. Rates updated 3 h ago." Per-feature badges ("Works offline" or "Needs signal") on the five tabs. | All, Yen, Talk | SEARCH-ONLY |
| D12 ★ | Legibility in bright light | University of Waterloo (GI 2026); GSMArena | Paper (PDF), test article | https://cs.uwaterloo.ca/~dvogel/gi2026/papers/1075b.pdf <br> https://m.gsmarena.com/gsmarena_labs_announces_sunlit_legibility_display_test-news-4105.php | none found | Situational visual impairment: in bright outdoor settings the screen can read as a relatively dark stimulus within a bright surround; brighter screens or higher contrast alone do not solve it; guidelines should consider surroundings. GSMArena stresses reflectance as well as contrast. | Solid colours, large type, no faint greys or subtle tints, an "Outdoor" high-contrast toggle, and real-sunlight testing. | Design language | SEARCH-ONLY |
| D13 | Map bottom sheet specs | Mapbox; shadcn.io | Docs and component block | https://docs.mapbox.com/android/search/guides/search-ui/place-card <br> https://www.shadcn.io/blocks/map-bottom-sheet | none found | Mapbox place card: name, address, distance and navigate, share and favourite actions that can each be toggled. shadcn block: sheet snaps to peek, half and full; picking a place from peek lifts the sheet to half; the map camera is padded by the sheet height so the chosen place stays visible. | Three snap points; camera padding equal to sheet height; action row of navigate, save, show-to-driver. | Map | SEARCH-ONLY |

---

## 5. Three visual directions

All hex values here are proposals. Contrast ratios are computed (WCAG 2.x) and listed in Appendix C. Traditional colour names are used as inspiration, with values deepened for accessibility.

### Direction 1: Washi & Ink (和紙と墨)

**Mood.** A well-made paper travel journal. Warm unbleached paper, sumi-ink type, and a single vermilion accent used the way a hanko is used: on the primary action, the mic, and "stamped" moments (saved, visited, converted). Calm and editorial; MUJI-style emptiness (C9) over decoration. Wagara patterns appear only as a 6 percent tint on headers and empty states.

| Role | Light name | Light hex | Dark name ("Sumi Night 墨夜") | Dark hex |
|---|---|---|---|---|
| Background | Washi 和紙 | #F5F0E6 | Sumi night | #15120F |
| Surface | Kinari 生成り | #FFFCF5 | Ink stone 硯 | #211C17 |
| Text | Sumi 墨 | #1E1A16 | Washi light | #F1EBDD |
| Primary | Shu 朱 (deepened) | #C2361B | Shu glow | #FF7F57 |
| Accent | Ai 藍 | #1E5C85 | Ai mist | #7DB8DE |
| Success | Matcha 抹茶 (deepened) | #3F7A35 | Matcha light | #A6C97A |
| Warning | Kincha 金茶 (deepened) | #8F5A0C | Kincha glow | #F0B24F |
| Danger | Akane 茜 | #B7282E | Akane light | #FF8A80 |

Extras: secondary text #5E564B (light) and #B5AB9B (dark); on-primary #FFFFFF (light) and #1A0E08 (dark); sakura tint #FBE9E7 for "saved" states.

- **Type.** Shippori Mincho (headings 20 sp and up, Medium or SemiBold) plus Zen Kaku Gothic New (UI and body, 400, 500, 700). Never set mincho below about 18 sp.
- **Shape.** Cards 14 to 16 dp radius; mic and primary button pill-shaped; hairline 1 px borders in sumi at 12 to 16 percent opacity instead of shadows; paper grain at 3 to 4 percent; a rotated square hanko stamp component (32 dp or larger).
- **Iconography.** 1.75 dp rounded stroke icons with slightly squared terminals (MUJI-pictogram feel), filled when active. JIS Z 8210 pictograms (C6) for place categories.
- **Motion.** "Paper and ink": an ink-bleed radial ripple on mic press (about 220 ms); cards slide with decelerate easing (200 to 260 ms); a stamp "thunk" (scale 1.15 to 1.0, small rotation, haptic tick) for saved or visited; no parallax; honour reduce-motion.
- **Supporting references.** A1 (red and white Japan app), C2 (traditional colour dictionaries), C4 (hanko), C5 (goshuin apps), C9 (MUJI emptiness).

### Direction 2: Tokyo Night (東京の夜)

**Mood.** After-hours Tokyo: a deep indigo-black like a rain-slick street, with neon-signage accents (electric blue, violet, sodium amber), soft glows under the key controls and frosted sheets over a night map. Premium and a little cinematic; at its best in the evening and good for OLED battery life. The day variant exists but is secondary.

| Role | Light name ("Tokyo Day 東京の昼") | Light hex | Dark name (default) | Dark hex |
|---|---|---|---|---|
| Background | Mist | #E9EBF3 | Night | #1A1B26 |
| Surface | White | #FFFFFF | Storm | #24283B |
| Text | Midnight | #1A1B26 | Moonlit lavender | #C0CAF5 |
| Primary | Deep neon blue | #2F5BD9 | Neon blue | #7AA2F7 |
| Accent | Violet | #7144CC | Neon violet | #BB9AF7 |
| Success | Signal green | #357223 | Signal green | #9ECE6A |
| Warning | Sodium amber | #8A5F0E | Sodium amber | #E0AF68 |
| Danger | Neon coral | #C8244F | Neon coral | #F7768E |

Dark values come from the Tokyo Night palette reference (C12). Extras: secondary text #4A5170 (light) and #9AA5CE (dark); decorative neon orange #FF9E64.

**Glass caveat (computed).** A translucent sheet over a bright map tile at 72 percent opacity drops lavender text to 3.87:1. Use sheets that are 92 percent opaque or more, or solid surfaces with a glow border, not real blur, if this direction is chosen.

- **Type.** M PLUS Rounded 1c (7 styles; rounded terminals suit glow) for UI and body, plus DotGothic16 as an LED-board accent for big numerals and the destination ticker, 24 sp and up only. Alternative: Zen Maru Gothic. On dark, avoid weights below 400.
- **Shape.** Radii 20 to 24 dp; 1 px inner borders at 10 percent white; glows (blur 16 to 24, 25 to 35 percent alpha) in place of shadows; a gradient rim (primary to accent) on the active mic.
- **Iconography.** Two-tone filled icons with a coloured glow when active; 2 dp line weight for secondary icons; katakana "neon" lettering only as decoration.
- **Motion.** A breathing glow while listening (about 1.2 s cycle); a short neon "power-on" flicker (about 150 ms) on first mic activation; sheet spring with damping near 0.85; disable continuous glows when battery saver is on.
- **Supporting references.** C12 (palette), A5 (Dribbble tag wall: neon Tokyo motifs and glassmorphism), A7 (Lingify, light and dark translator kit), A8 (dark converter keypad), B5 (iTranslate Converse: haptics and whole-screen mic).

### Direction 3: Station Signage (駅の案内)

**Mood.** Public-infrastructure clarity, readable at arm's length in glare. Hard-edged rounded rectangles, bold sans type, coloured line roundels with letter and number codes ("T-01 Talk"), and a black-on-yellow exit-board treatment for show-to-local cards. It feels native to the environment the traveller is standing in.

| Role | Light name ("Daytime concourse") | Light hex | Dark name ("Night platform") | Dark hex |
|---|---|---|---|---|
| Background | Platform grey | #F4F6F7 | Tunnel | #0D1114 |
| Surface | Sign white | #FFFFFF | Panel | #182026 |
| Text | Signal black | #0E1113 | Sign white | #F4F7F8 |
| Primary | Guide-sign blue | #0B5CAD | Guide-sign blue (light) | #4DA3FF |
| Accent | Exit-board yellow (fill only, black text) | #FFD100 | Exit-board yellow | #FFD21F |
| Success | Board green | #0E7A4B | Board green (light) | #3DD598 |
| Warning | Caution amber | #9A5B00 | Caution amber (light) | #FFB020 |
| Danger | Signal red | #C8102E | Signal red (light) | #FF6B6B |

Screen roundels (white text, light theme): Talk #0B5CAD, Lens #0E7A4B, Map #C8102E, Yen #B34F00, Today #6B4FBB. The yellow accent is only ever a fill with black text (12.97:1); as text on white it is 1.35:1.

- **Type.** BIZ UDPGothic (Regular 400 and Bold 700) for UI and big numbers, with Noto Sans JP (variable weight) as fallback and for mid-weights. Two weights only, as real signage does.
- **Shape.** Radii 8 to 12 dp; 2 dp solid borders; no shadows (flat, print-like); full-width colour bands like station name boards; a "running-in board" header on route cards (C8); buttons 56 dp or taller.
- **Iconography.** JIS Z 8210-style pictograms (C6): heavy, filled, geometric, on a 24, 32, 48 dp grid; arrows from the signage vocabulary.
- **Motion.** Crisp and functional: 120 to 180 ms ease-out; split-flap "departure board" digit flips (200 to 250 ms) when the Yen total changes; no bounce; screen changes slide horizontally as if moving along a line.
- **Supporting references.** B12 (Flighty: airport signage), C6 (JIS Z 8210), C7 (Tokyo Metro codes), C8 (JR East signage), A11 (Tokyo subway redesign: bigger type, bottom controls).

---

## 6. Recommendation: hybrid "Washi x Signage, with Sumi Night"

**Recommend a hybrid:** the *structure* of Station Signage, the *skin* of Washi & Ink, and the *night theme* from Washi & Ink's Sumi Night. Keep Tokyo Night as an optional theme pack later (it is only a token swap).

**Why it best satisfies "beautiful AND very easy outdoors in daylight and at night":**

1. **Daylight.** One paper on situational visual impairment (D12) argues that in bright surroundings the screen reads as a relatively dark stimulus, and that brighter screens or higher contrast alone do not solve it. So: near-black sumi text (about 15:1), solid colours, no faint tints, no translucency, a warm paper background (my judgement that it is less glaring than pure white; untested), and a manual "Outdoor" toggle that thickens strokes and raises contrast. My computed glass test shows light text on 72 percent translucent glass over a bright map falling to 3.87:1, which is why Tokyo Night's glass is a poor default outdoors.
2. **One hand, on the move.** Primary actions in the bottom third and targets of about 60 dp (D9, A11). The mic is a half-screen hit area with haptics (B5).
3. **Native wayfinding vocabulary.** The traveller is surrounded by line roundels, station codes and yellow exit boards (C7, C8). Coding Talk, Lens, Map, Yen and Today with letter-number roundels, using JIS pictograms (C6) and a black-on-yellow "show this" card (D8), makes the app feel like part of the environment. It also reduces cognitive load.
4. **Beauty and identity.** One vermilion hanko accent on warm paper looks distinctive and avoids the torii, Fuji and sakura clichés that crowd concept sites (A5). Stamps for saved and visited places (C4, C5) give a memorable delight moment without costing legibility.
5. **Night.** Sumi Night is a warm near-black with a glowing vermilion primary; all text pairs computed at 7:1 or better. It switches automatically with the system theme.

**Working token set (computed contrast in Appendix C):**

| Role | Light | Dark |
|---|---|---|
| Background / Surface | #F5F0E6 / #FFFCF5 | #15120F / #211C17 |
| Text / secondary | #1E1A16 / #5E564B | #F1EBDD / #B5AB9B |
| Primary (shu) | #C2361B, white label (5.47:1) | #FF7F57, dark label (7.59:1) |
| Accent (ai) | #1E5C85 | #7DB8DE |
| Success / Warning / Danger | #3F7A35 / #8F5A0C / #B7282E | #A6C97A / #F0B24F / #FF8A80 |
| Show-to-local card | #FFD100 background, #1E1A16 text (11.83:1) | same, it must stay bright |
| Screen roundels (white text) | Talk #1E5C85, Lens #6B3F73, Map #00797F, Yen #A35F00, Today #1E1A16 | Talk #7DB8DE, Lens #C9A7D6, Map #5CCFCF, Yen #F0B24F, Today #F1EBDD (dark label) |

Red is reserved for primary and danger; green only for success, so roundel hues avoid both. Do not reuse official Tokyo Metro or Toei line colours or letters (C7).

**Type:** Shippori Mincho for a few large headings only, Zen Kaku Gothic New for UI, and BIZ UDPGothic for the Yen keypad and any signage-style numbers (check tabular figures; see Appendix B).

**If the user wants a single pure direction:** choose Station Signage for pure function, Washi & Ink for pure beauty. Choose Tokyo Night only if evening use dominates.

**Risks and checks:** JIS symbol reuse licensing is not verified (C6). Hex values of traditional colours are contested (Appendix A), so our tokens are deliberately our own. Test the light theme on a real phone in direct sun before locking the palette, since the evidence on light vs dark outdoors is mixed and my light-by-default choice is a judgement.

---

## 7. Suggested next steps

1. Allow the fetch hosts (section 0.1) so the top-pick rows can be upgraded to CONFIRMED and their images captured.
2. Build one three-screen comp per direction (Talk with split-screen, Yen keypad with price ladder, Map with a place sheet and a show-to-driver card) for the user to approve.
3. Prototype the show-to-local card and the Outdoor toggle early; they carry the most weight in real use.

---

## Appendix A: Traditional colour values as reported (sources disagree)

The same name maps to different hex values across sites, so none of these is treated as authoritative. One guide in the results warns that each traditional colour name carries a caveat about what the modern hex represents. Sources: colordic.org (C2), Wikipedia (C2), japanesecolors.com (C2), color-term.com https://color-term.com/traditional-color-of-japan/3/ , note.com https://note.com/azumimusuhi/n/n4167399bae15?hl=en , and Stefan Imhoff (C2). Values marked "per summary" were relayed in search summaries, not read on the page.

| Role | Name (kanji, romaji) | Values reported | Our use |
|---|---|---|---|
| Vermilion | 朱色 shuiro | #EB6101 (colordic.org); #FF3500 (Wikipedia, per summary); #EF454A (japanesecolors.com) | Primary, deepened to #C2361B. #EB6101 is only 3.36:1 on white (computed). |
| Indigo | 藍色 aiiro | #165E83 (colordic.org and japanesecolors.com); #264348 and #004C71 (other sources) | Accent #1E5C85 (close to #165E83). |
| Sumi ink | 墨 sumi | #595857 (colordic.org, per summary); #1C1C1C (ColorFYI, per summary); 墨色 #313131 (japanesecolors.com) | Text #1E1A16 (a warm near-black, our choice). |
| Natural white | 生成り kinari | #FBFAF5 (note.com); #F7F6EB (shikisai101, per summary) | Surface #FFFCF5. |
| Shell white | 胡粉色 gofun | #FFFFFC (several sites); #FFFAF0 (coloracci.ai, per summary) | Not used. |
| Soft white | 白練 shironeri | #FCFAF2; #F3F3F2 or #F3F3F3 (other sites) | Not used. |
| Egg-shell paper | 鳥の子色 torinoko | #FFF1CF (colordic.org) | Inspiration for the warm washi background. |
| Matcha | 抹茶色 matcha-iro | #C5C56A (colordic.org); #BEC23F (ColorFYI, per summary) | Pale: only 1.82:1 on white (computed), so success uses a deepened green #3F7A35. |
| Cherry blossom | 桜色 sakura-iro | #FEF4F4 (colordic.org); #FEEEED (japanesecolors.com) | Tint #FBE9E7 for "saved". |
| Gold-brown | 金茶 kincha | #F39800 (colordic.org colorsample/2239); #C7802D (color-term.com); #C66B27 (Wikipedia, per summary) | Warning, deepened to #8F5A0C for text; glow #F0B24F in dark. |
| Madder red | 茜色 akane-iro | #B7282E (note.com); #CB1B45 (coloracci.ai, per summary) | Danger #B7282E (6.26:1 on white, computed). |
| Pink | 撫子色 nadeshiko | #DC9FB4 (Stefan Imhoff) | Not used. |
| Dark red | 蘇芳 suo | #8E354A (Stefan Imhoff) | Not used. |

## Appendix B: Japanese-capable Google Fonts

Facts are from search summaries of Google Fonts pages; "no axis seen" means no variable axis was reported, not a confirmed negative. Legibility notes marked (judgement) are my rules of thumb, not from a fetched source.

| Family | Suggested role | Styles (as seen) | Variable? | Legibility and notes | Page |
|---|---|---|---|---|---|
| Noto Sans JP | Fallback, body, mid-weights | multiple weights | Yes, listed as "Variable (1 axis)" (weight) | Neutral, wide coverage. Large files, so bundle one variable file rather than many statics. (judgement) | https://fonts.google.com/noto/specimen/Noto+Sans+JP |
| Noto Serif JP | Display or quotes | named styles ExtraLight (200) through Bold (700) seen | Yes, "Variable (1 axis)"; exact range not confirmed | Avoid light weights below 18 sp. (judgement) | https://fonts.google.com/specimen/Noto+Serif+JP?selection.family=M+PLUS+1p%7CNoto+Sans+JP%7CNoto+Serif+JP&selection.subset=japanese&subset=japanese |
| Zen Kaku Gothic New | UI and body | 5 styles; a share link shows weights 300, 400, 500, 700, 900 | no axis seen | Contemporary gothic by Yoshimichi Ohira. Good UI body at 400 or 500. | https://fonts.google.com/specimen/Zen+Kaku+Gothic+New |
| Zen Maru Gothic | Friendly rounded UI | 5 styles | no axis seen | Rounded counterpart in the Zen collection; thin weight described as versatile. Avoid the thinnest weight below 16 sp. (judgement) | https://fonts.google.com/specimen/Zen+Maru+Gothic/about |
| Shippori Mincho | Large headings | 5 weights: Regular, Medium, SemiBold, Bold, ExtraBold | no axis seen | Regular intended for long-form text, ExtraBold for titles. Hairlines vanish in glare, so 18 sp and up only. | https://fonts.google.com/specimen/Shippori+Mincho/about |
| Zen Old Mincho | Optional serif accent | weights not confirmed | no axis seen | Classic mincho; same size caution as above. | https://fonts.google.com/specimen/Zen%2BOld%2BMincho/about |
| M PLUS Rounded 1c | Rounded UI (Tokyo Night) | 7 styles | no axis seen; one third-party blog claimed some M PLUS families are variable, unverified | Uniform stroke holds up at small sizes. Designed by Coji Morishita and the M+ Fonts Project. | https://fonts.google.com/?query=+1c |
| BIZ UDPGothic | Signage-style UI and numbers | Regular 400, Bold 700 | no | Universal design: simplified letterforms (no hane or geta) to remove ambiguity; P means proportional kana; OFL license. | https://fonts.google.com/specimen/BIZ+UDPGothic/about |
| DotGothic16 | LED-board accent | one style (page seen by title only) | no | Display use only, 24 sp and up. (judgement) | https://fonts.google.com/specimen/DotGothic16?subset=japanese |
| Kosugi Maru | Rounded alternative | not confirmed in results (believed single weight, verify) | no axis seen | Verify weights before relying on it. | https://fonts.google.com/specimen/Kosugi+Maru?preview.text=%E6%97%A5%E6%9C%AC%E8%AA%9E%E3%83%95%E3%82%A9%E3%83%B3%E3%83%88+&amp=&preview.text_type=custom&amp=&query=kosugi |

**Flutter notes** (from the google_fonts package documentation summaries in search results):
- Font files bundled as assets are prioritised over HTTP fetching, which suits an offline-first travel app. Files must keep the names the Google Fonts API gives them, and OFL licenses should be registered with Flutter's LicenseRegistry.
- Import `package:google_fonts/google_fonts_lite.dart` rather than the full file to allow tree-shaking of unused fonts.
- For custom axes on variable fonts, Flutter uses the `FontVariation` class.
- CJK fonts are large (my general knowledge, not from these results); check file sizes on fonts.google.com before bundling.
- For mixed text, set a Latin-first font with a Japanese fallback via `fontFamilyFallback` (general Flutter practice). Check tabular-figure support in whichever font renders the Yen keypad digits.
- Small-size rule of thumb (judgement): Japanese body at 15 to 16 sp, secondary text no smaller than 13 sp, and no weight below 400 (500 on dark).

## Appendix C: Computed contrast checks (WCAG 2.x, my calculation)

| Pair | Ratio |
|---|---|
| Washi & Ink light: text on background / on surface | 15.22 / 16.87 |
| Washi & Ink light: secondary text on background | 6.36 |
| Washi & Ink light: white label on primary #C2361B | 5.47 |
| Washi & Ink light: primary on background | 4.82 |
| Washi & Ink light: accent, success, warning, danger on background | 6.32, 4.57, 5.09, 5.51 |
| Washi & Ink dark: text on background | 15.70 |
| Washi & Ink dark: dark label on primary #FF7F57 / primary on background | 7.59 / 7.49 |
| Washi & Ink dark: accent, success, warning, danger on background | 8.69, 10.00, 9.94, 8.17 |
| Tokyo Night dark: text on background / surface | 10.59 / 9.02 |
| Tokyo Night dark: primary, accent, success, warning, danger on background | 6.79, 7.39, 9.35, 8.55, 6.46 |
| Tokyo Night light: text on background | 14.36 |
| Tokyo Night light: primary, accent, success, warning, danger on background | 4.87, 5.19, 4.92, 4.74, 4.62 |
| Station Signage light: text on background | 17.48 |
| Station Signage light: white label on primary #0B5CAD | 6.67 |
| Station Signage light: black on yellow #FFD100 / yellow on background | 12.97 / 1.35 |
| Station Signage dark: text on background | 17.61 |
| Station Signage roundels, white text: blue, green, red, orange, purple | 6.67, 5.38, 5.88, 5.20, 6.07 |
| Hybrid roundels, white text: ai blue, plum, teal, amber, sumi | 7.18, 8.13, 5.20, 5.01, 17.29 |
| Hybrid roundels, dark label on light fill: Talk, Lens, Map, Yen, Today | 8.69, 8.87, 10.02, 9.94, about 15.7 |
| Hybrid show-to-local card: sumi #1E1A16 on yellow #FFD100 | 11.83 |
| Glass test: lavender #C0CAF5 on 72 percent #24283B over a #F0F0F0 tile | 3.87 |
| Glass test: lavender on 88 percent #24283B over bright blue #7AA2F7 | 7.29 |
| Traditional values on white: #EB6101, #165E83, #B7282E, #C7802D, #C5C56A | 3.36, 7.09, 6.26, 3.20, 1.82 |

Notes: Yen amber #A35F00 on the washi background is 4.41:1, so use it for icons and roundels and use #8F5A0C for amber text. Vermilion primary on the sakura tint #FBE9E7 is 4.67:1.
