# Japan trip app: fact pack (research worker output)

- Retrieval date for every entry: **2026-12-01** (unless a line says otherwise).
- Audience: Flutter app developers. Phone numbers are safety-critical and flagged.
- Every fact carries a status: **VERIFIED / PARTIAL / UNVERIFIED** (legend in 0.2).

---

## 0. READ FIRST: how this was researched, and what could not be done

### 0.1 Limits (these change how far you can trust the statuses)

1. **WebFetch could not open any official page.** `www.mlit.go.jp`, `www.japan.travel` and `www.nta.go.jp`
   all failed with DNS `ENOTFOUND`. The tool says this means the host is outside this session's allowed
   network domains, and it told me to stop probing more hosts, so I did. These hosts need to be allowed in
   the session's network settings before a direct-read pass is possible (full wish-list in section 10).
2. **Official-page facts come from WebSearch restricted to official domains** (mlit.go.jp, nta.go.jp,
   customs.go.jp, mof.go.jp, jnto.go.jp, japan.travel, jma.go.jp, fdma.go.jp, kaiho.mlit.go.jp,
   keishicho.metro.tokyo.lg.jp, moj.go.jp, digital.go.jp and similar). The tool returns a model-written
   excerpt plus the page URL. Treat wording as paraphrase, not verbatim. Numbers and dates were cross-checked
   against a second official page where the status says VERIFIED.
3. **Primary documents I read directly** (curl to raw.githubusercontent.com, which you allowed):
   P2PQuake OpenAPI v2.3.0, Frankfurter README / AGENTS.md / OpenAPI v1+v2, fawazahmed0 exchange-api
   README / LICENSE / MIGRATION, Open-Meteo README, p2pquake Dart client README / pubspec / LICENSE.
4. **No live API call was possible.** curl to api.frankfurter.dev, open.er-api.com, api.open-meteo.com,
   api.p2pquake.net and cdn.jsdelivr.net all returned `CONNECT tunnel failed, response 403`. Every example
   URL below is built from docs/specs and is **untested**.
5. **The shared WebSearch budget ran out** (tool message: 200 searches per turn, shared by every agent;
   I used about 65). I did not work around it. **Not researched at all:** item 4b (customs allowances,
   JPY 1,000,000 cash declaration), item 5 (IC cards, Shinkansen baggage, ATMs, QR pay), item 6 (etiquette),
   item 7 (allergens), item 8d (sakura / autumn leaves). They are marked UNVERIFIED below, with pointers
   and (clearly tagged) leads, not filled from memory.

### 0.2 Status legend

- **VERIFIED**: an official source states it AND a second official page/domain, or a primary spec I read
  directly, agrees.
- **PARTIAL**: one official source only; or only secondary / trade press; or official sources differ on a
  detail (both versions are shown).
- **UNVERIFIED**: not retrieved, no official source, or unresolved conflict.
- **[RECALL]**: model memory only. A lead for the next verification pass. Do not ship it.
- Even for VERIFIED phone numbers: no page was fetched directly, so do one human click-through (list in
  section 10) before release.

---

## A. What changed or is surprising in 2026 (quick list)

1. **Tax-free became refund-based on 1 Nov 2026** (pay tax-inclusive, refund after Customs confirms export).
   The JPY 500,000 consumables cap and sealed bag are gone; 90-day deadline; all-or-nothing per receipt. (1.1-1.4)
2. **Departure tax tripled: JPY 1,000 -> JPY 3,000 per departure from 1 Jul 2026.** (4.3)
3. **JNTO changes:** new JNTO TIC Call Center 050-3416-0010 from 1 Apr 2026; the Tokyo walk-in counter closed
   31 Mar 2026; a March 2026 JNTO release lists Japanese on the Visitor Hotline while older JNTO pages list only
   English/Chinese/Korean. (2.2)
4. **JESTA** (pre-travel authorisation) is now law-backed but not live: target FY2028, hard deadline 31 Mar 2029. (4.4)
5. **Food consumption tax may fall to 1% from 1 Apr 2027 for two years.** Bill was still in the upper house on
   1 Dec 2026 (secondary sources). Today's rates remain 10% / 8%. (1.6)
6. **Visit Japan Web** gained the tax-refund customs step (Digital Agency notice 2 Nov 2026) and its manual was
   revised on 11 Jun, 22 Jul and 1 Nov 2026. (1.3, 4.1)
7. **Frankfurter API v2 is now a multi-provider blend, not ECB-only.** v1 is legacy ECB-only. (8a)
8. **AMDA International Medical Information Center: contradictory status** (see 2.5). Do not hardcode it.
9. JMA's main site terms are the **Public Data License v1.0** (CC BY 4.0-compatible), not Government Standard
   Terms v2.0 as you assumed (regional observatories use 2.0). (3.4)

---

## 1. Tax-free shopping (Refund Method)

Naming note: the agency is the **National Tax Agency (NTA, 国税庁)**; "Japan Tax Agency" is not an official
name. Japan Tourism Agency = **JTA (観光庁)**, pages under mlit.go.jp/kankocho. Customs = **Japan Customs**.

### 1.1 Exact date, and did it start?

- **Purchases made on or after 1 Nov 2026 (令和8年11月1日) use the Refund Method.** Shops charge the
  tax-inclusive price; the consumption-tax amount is refunded after Customs confirms the goods leave Japan.
  **VERIFIED.** Sources: [JTA English traveller page](https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00028.html) ·
  [Japan Customs](https://www.customs.go.jp/kaigairyoko/taxrefund.htm) ·
  [NTA/Customs leaflet (EN, "From November 2026")](https://www.nta.go.jp/publication/pamph/shohi/menzei/201805/pdf/caution_en.pdf) ·
  [NTA Q&A, Refund Method, dated July 2026](https://www.nta.go.jp/publication/pamph/shohi/menzei/201805/pdf/0026006-152_01.pdf) ·
  [MOF FY2025 tax reform highlights](https://www.mof.go.jp/english/policy/tax_policy/tax_reform/fy2025/07keyhighlight.pdf)
- **No transition period running old and new systems in parallel.** **PARTIAL** (NTA Q&A excerpt; second
  official page not seen; several secondary sites agree). Source: NTA Q&A link above.
- **It actually started.** **VERIFIED (date) / PARTIAL (how it is going).** Official post-launch evidence:
  [Digital Agency notice dated 2 Nov 2026 about the VJW "Tax Refund procedure"](https://services.digital.go.jp/en/visit-japan-web/news/20261102-01/).
  Trade press / news (secondary): Haneda, Narita, Naha "Self Tax Refund" cash machines from 1 Nov
  ([AviationWire](https://www.aviationwire.jp/archives/352831)); "出国時に返金 新免税制度が開始"
  ([Yahoo! News](https://news.yahoo.co.jp/pickup/6600900)); department-store duty-free sales fell by roughly
  10-30% in the first month ([WWD Japan](https://wwdjapan.com/articles/2566031)). **No first-day queue or
  kiosk-failure reports found.**
- Goods bought tax-exempt **before** 1 Nov 2026 but leaving after that date: rules **UNVERIFIED** (not retrieved).

### 1.2 Tourist steps (as the official pages describe them)

1. In a tax-free shop, show the passport and buy at the **tax-inclusive price** (no exemption at the till).
   **VERIFIED** ([JTA](https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00028.html), [Customs](https://www.customs.go.jp/kaigairyoko/taxrefund.htm), NTA leaflet above).
2. Register how you want the refund. Methods named by JTA: bank transfer, credit-card refund, app-based refund,
   or cash at the port of departure after Customs confirmation. **Which are offered varies by shop; no fixed
   refund timing.** **VERIFIED** ([JTA FAQ for travellers (Refund Method)](https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00027.html) ·
   Customs page: refund is issued by the shop through the method you registered).
3. Keep the goods on you: only quantities you can **personally carry out**; do **not** put them in checked
   baggage before the Customs step; consumables (food, drink, cosmetics) that are **consumed in Japan** are
   not eligible. **VERIFIED** (NTA/Customs leaflet · Customs page · JTA FAQ).
4. At the departure airport/port, **before check-in / baggage drop**: present the passport at the **tax-free
   procedure terminal** (international departure lobby). Screen result **Green = done; Red = take goods to the
   Customs inspection area.** **VERIFIED** ([Customs](https://www.customs.go.jp/kaigairyoko/taxrefund.htm), [JTA FAQ](https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00027.html)).
5. Alternative: do the same step online via **Visit Japan Web** at 7 airports: New Chitose, Narita, Haneda,
   Chubu Centrair, Kansai, Fukuoka, Naha. VJW must be set up before the Customs step; if it fails, use the
   kiosk. **VERIFIED** ([Customs: online procedure](https://www.customs.go.jp/kaigairyoko/taxrefund/vjw.html) ·
   [Digital Agency notice 2 Nov 2026](https://services.digital.go.jp/en/visit-japan-web/news/20261102-01/)).
   The dedicated Wi-Fi name `Customs_WiFi_For_TaxRefund` appears only on a travel blog: **UNVERIFIED**.
6. After confirmation, the shop (or its refund provider) pays you. Confirmed goods must be exported without
   delay or the tax can be clawed back with a penalty. **PARTIAL** (NTA leaflet excerpt only for the penalty line).

### 1.3 Numbers and rules

- **Minimum: JPY 5,000 or more, tax excluded, same store, same day.** **VERIFIED**
  ([JTA FAQ](https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00027.html) · [Customs](https://www.customs.go.jp/kaigairyoko/taxrefund.htm) · NTA leaflet).
  A JTA excerpt says purchases at several stores the same day can be combined only when shops use a shared
  "procedure counter"; whether that still applies under the Refund Method is **UNVERIFIED**.
- **Maximum: none in the Refund Method.** The JPY 500,000 consumables cap and the "special packaging" (sealed
  bag) rule are **abolished**, as is the general-goods vs consumables split. **VERIFIED**
  ([MOF FY2025 reform](https://www.mof.go.jp/english/policy/tax_policy/tax_reform/fy2025/07keyhighlight.pdf) ·
  [JTA comparison PDF](https://www.mlit.go.jp/kankocho/tax-free/content/001977883.pdf) ·
  [JTA FAQ (JP)](https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00023.html)).
  Old system (until 31 Oct 2026): consumables JPY 5,000-500,000 per store per day plus sealed bag
  ([Customs FAQ 5004](https://www.customs.go.jp/english/c-answer_e/extsukan/5004_e.htm)).
- **Deadline: Customs confirmation at departure within 90 days, counted from the day after purchase.**
  Bought 1 Nov 2026 -> last day 30 Jan 2027. In code: `purchaseDate.add(Duration(days: 90))`. **VERIFIED**
  ([NTA leaflet](https://www.nta.go.jp/publication/pamph/shohi/menzei/201805/pdf/caution_en.pdf) · JTA FAQ · NTA JP page
  [format/002.htm](https://www.nta.go.jp/publication/pamph/shohi/menzei/201805/format/002.htm)).
  (My Customs-only search excerpt did not mention the 90 days; NTA and JTA do.)
- **Receipt rule: all items on one receipt / purchase transaction must be present; if one is missing or
  consumed, none of that receipt is refunded.** **VERIFIED** (Customs + JTA FAQ).
- **Transit:** shops inside the airport transit area are not covered; for a domestic-to-international
  connection, do the step at the last airport you leave Japan from. **PARTIAL** (NTA excerpt only).

### 1.4 Who is eligible, documents

- Non-residents whose landing status is **Temporary Visitor, Diplomat or Official** (since 1 Apr 2023; cruise
  "landing permission" still eligible); foreign nationals must have been in Japan **under 6 months**; shop
  checks the **passport**. **VERIFIED** ([Customs FAQ 5004](https://www.customs.go.jp/english/c-answer_e/extsukan/5004_e.htm) ·
  [JTA PDF](https://www.mlit.go.jp/kankocho/tax-free/content/001587676.pdf) ·
  [JTA PDF: statuses](https://www.mlit.go.jp/kankocho/tax-free/content/001990235.pdf)).
- Japanese nationals living abroad 2+ years may qualify with supporting documents; a My Number card issued
  to people who moved abroad was added as proof. **PARTIAL** (JTA FAQ + NTA Japanese excerpt; documents list not read).

### 1.5 Which stores participate

- **64,127 tax-free shops as of 31 Mar 2026** (372 fewer than 30 Sep 2025). **PARTIAL** (single official
  statistic): [JTA count by prefecture](https://www.mlit.go.jp/kankocho/topics02_00030.html).
- NTA: existing permit holders were treated as permitted from 1 Nov 2026; shops that had **not** completed the
  electronic procedures by 31 Oct 2026 lost their permit. **PARTIAL** (NTA excerpt only).
- Identify shops by the **"Japan. Tax-free Shop" symbol mark**, but **not every tax-free shop shows it: ask
  staff.** JNTO's tax-free shop locator and the Japan Official Travel App list shops, but shops self-register,
  so absence from the list does not prove a shop is not tax-free. **VERIFIED**
  ([JTA symbol mark page](https://www.mlit.go.jp/kankocho/tax-free/symbolmark.html) ·
  [JNTO Shopping Q&A](https://www.japan.travel/en/guide/shopping-q-and-a/)).
- An older JTA page described generating a tax-free **QR code in VJW to show in the store**. Whether that
  store-side QR still exists after 1 Nov 2026 is **UNVERIFIED**. Do not promise it in the app.

### 1.6 Consumption tax rates, 税込 vs 税抜

- **Standard 10%; reduced 8%** for food and non-alcoholic drink (takeout) and for newspapers on subscription
  (2+ issues a week). **Eat-in is 10%** (restaurants and store seating areas, including convenience-store eat-in);
  **alcohol is 10%**. **VERIFIED** ([MOF consumption tax](https://www.mof.go.jp/english/policy/tax_policy/consumption_tax/index.html) ·
  [MOF reduced-rate coverage PDF](https://www.mof.go.jp/english/policy/tax_policy/tax_system/consumption/05_4.pdf)).
- **税込 (zeikomi) = price including tax; 税抜 (zeinuki) = price before tax.** The JPY 5,000 test uses the
  **税抜** amount (VERIFIED, Customs/JTA). The legal "total price display" rule behind tax-inclusive tags:
  **UNVERIFIED** (not retrieved).
- **Pending change:** food rate **8% -> 1% from 1 Apr 2027 to 31 Mar 2029** (remaining 1 point offset by
  income-linked cash benefit). **PARTIAL.** Official: [PM press conference 30 Jul 2026](https://www.kantei.go.jp/jp/105/statement/2026/0730kaiken.html);
  [Cabinet approval 5 Aug 2026 (Nippon.com/Jiji)](https://www.nippon.com/en/news/yjj2026080500718/).
  Diet status (secondary tax-advisor sites only): bill submitted 9 Oct, passed the lower house 6 Nov, in the
  upper house since 11 Nov, session ends 12 Dec; **not enacted as of 1 Dec 2026**
  ([Crefty](https://media.crefty.jp/column/food-consumption-tax-cut-bill-lower-house-2026/),
  [Seikei Focus](https://seikeifocus.jp/politics/article/68539/)).
  App: keep tax rates in remote config; show "as of" date.

### 1.7 What a travel app could usefully show (derived, not a source claim)

- A 6-step checklist (shop -> pay inclusive -> pick refund method -> keep goods on you -> terminal before
  check-in -> Green/Red).
- A **deadline calculator** (purchase date + 90 days) and a per-receipt tracker (all-or-nothing).
- "Do not open or use consumables / do not pack in checked bags" warning.
- JPY 5,000 (excl. tax) per store per day reminder; 税込/税抜 explainer.
- Airport list for the VJW option; note that kiosks may queue and refund method/timing is shop-specific.

---

## 2. Emergency and support contacts

### 2.1 Main table (safety-critical)

| Service | Number | Notes | Status | Official sources |
|---|---|---|---|---|
| Police | **110** | Crime/accident. Tokyo MPD: non-Japanese speakers get a police interpreter on the line. | VERIFIED | [JNTO Staying Safe](https://www.japan.travel/en/plan/emergencies/) · [TMPD: How do I contact the police?](https://www.keishicho.metro.tokyo.lg.jp/multilingual/english/finding_services/living_guide/living_guide_e_1.html) |
| Fire / ambulance | **119** | Free call. Operator asks fire vs emergency; for an ambulance answer 救急です (kyūkyū desu). | VERIFIED | JNTO Staying Safe · [FDMA ambulance guide (EN PDF)](https://www.fdma.go.jp/publication/portal/items/portal001_pamphiet_english.pdf) |
| Coast Guard | **118** | Incidents/accidents at sea; in service since 1 May 2000; NET118 (text) and Live118 (video, since Jan 2025) for callers who cannot speak. English-speaking operators: UNVERIFIED. | VERIFIED (number) | [JCG 118 page](https://www.kaiho.mlit.go.jp/doc/hakkou/toukei/tel118.html) · [JCG 118 (JP)](https://www.kaiho.mlit.go.jp/doc/tel118.html) · [JCG English: saving lives](https://www.kaiho.mlit.go.jp/e/mission/saving_lives.html) |
| Police non-emergency | **#9110** | National consultation line, routes to the prefectural police General Advisory Center. Tokyo: Japanese, English, Chinese, Korean. Osaka police note rotary/dial lines and some IP phones cannot reach #. Outside Tokyo, English availability varies. | VERIFIED (Tokyo) / PARTIAL (nationwide) | [TMPD: For Visitors to Tokyo](https://www.keishicho.metro.tokyo.lg.jp/multilingual/english/safe_society/victim_of_crime/ninpo.html) · [TMPD hotline info](https://www.keishicho.metro.tokyo.lg.jp/multilingual/english/finding_services/help_desk/hotline_info.html) · [Osaka Pref. Police FAQ](https://www.police.pref.osaka.lg.jp/sodan/faq/others/chiiki/3338.html) |
| Tokyo police advisory (when # cannot be dialled) | 03-3501-0110 | TMPD says it connects to the General Advisory Center for Tokyo; English available. **Hours not found**; one excerpt claimed 24 h / 365, a second search found no hours. | PARTIAL | [TMPD hotline info](https://www.keishicho.metro.tokyo.lg.jp/multilingual/english/finding_services/help_desk/hotline_info.html) |
| **JNTO Japan Visitor Hotline** | **050-3816-2787** (from abroad **+81-50-3816-2787**) | 24 h, 365 days. Illness, accident, disaster help plus general tourist info. **Languages disagree**, see 2.2. | VERIFIED (number, hours) / PARTIAL (languages) | [JNTO hotline page](https://www.japan.travel/en/plan/hotline/) · [MLIT tools page](https://www.mlit.go.jp/kankocho/seisaku_seido/kihonkeikaku/jizoku_kankochi/anzenkakuho/inbound/tool.html) · [Tokyo Metropolitan Govt page](https://www.hokeniryo.metro.tokyo.lg.jp/iryo/iryo_hoken/medical_info_eng/japan_visitor_hotline) |
| JNTO TIC Call Center (not an emergency line) | 050-3416-0010 | 09:00-17:00 daily (JST), English/Chinese/Korean/Japanese, started 1 Apr 2026. | VERIFIED | [JNTO press release 13 Mar 2026](https://www.jnto.go.jp/news/press/20260313.html) · [JNTO TIC page](https://www.jnto.go.jp/projects/visitor-support/tic.html) |
| Japan Helpline | 0570-000-911 | Run by **JHELP.COM, a private non-profit, not the government**. Says "24 hours", any topic from questions to emergencies. **Languages not confirmed.** Digit warning in 2.4. | PARTIAL | [jhelp.com](https://jhelp.com/help/) · [jhelp.com history post](https://jhelp.com/2019/12/01/42-years-of-helpline-service-to-those-in-service/) |
| Tokyo "Himawari" medical info line | 03-5285-8181 | Daily 09:00-20:00. English, Chinese, Korean, Spanish, Thai. Directs you to foreign-language-capable medical institutions. Free consultation; you pay the call charge. | VERIFIED | [TMG English page](https://www.byouin.metro.tokyo.lg.jp/english/medical_information/) · [TMG health bureau](https://www.hokeniryo.metro.tokyo.lg.jp/iryo/iryo_hoken/medical_info/himawari) · [Tokyo Support Navi](https://www.support-navi.metro.tokyo.lg.jp/detail/1/vuBnkAmoPZ7UhzlyS) |
| TMPD Lost Property Center | 0570-550-142 | Phone weekdays 08:30-17:15; counter weekdays to 16:30; closed public holidays and 29 Dec-3 Jan; 1-9-11 Koraku, Bunkyo-ku. | PARTIAL | [TMPD information map](https://www.keishicho.metro.tokyo.lg.jp/multilingual/english/finding_services/lost_and_found/information_map.html) · [TMPD lost & found](https://www.keishicho.metro.tokyo.lg.jp/multilingual/english/finding_services/lost_and_found/lost_found.html) |

Cross-check results: 110/119 matched across JNTO + TMPD/FDMA. The Visitor Hotline number matched across JNTO,
MLIT and Tokyo Metropolitan Government pages. A **legacy hotline number 0120-565-653** still appears on old
COVID-era JNTO notices: **do not use it** (PARTIAL: from an excerpt, page not read).

### 2.2 Japan Visitor Hotline: language conflict (show both)

- **English / Chinese / Korean only:** JNTO hotline page and emergency pages, JNTO organisation overview,
  JNTO 2026 tips PDF ([JNTO emergency guide (JP)](https://www.jnto.go.jp/emergency/jpn/mi_guide.html)).
- **English / Chinese / Korean / Japanese:** JNTO press release 13 Mar 2026 (newest) and the MLIT tools page.
- Recommendation: display "English, Chinese, Korean (Japanese also listed since March 2026)". Re-check on release.

### 2.3 How to call an ambulance as an English speaker (FDMA guide, primary national source)

Source: [FDMA "Guide for Ambulance"](https://www.fdma.go.jp/publication/portal/items/portal001_pamphiet_english.pdf)
(also [FDMA "Making the most of the ambulance service"](https://www.fdma.go.jp/publication/portal/items/portal002_english.pdf)). **VERIFIED** with city pages as second source.

1. Dial **119**. The operator asks fire or emergency: answer **救急です (kyūkyū desu)** = ambulance.
2. Give the **location starting with the city/town/village**; if unsure, name a nearby building or intersection.
3. Say who is ill/injured, what happened, how they are now, whether they are conscious and breathing, and age
   (an estimate such as "60s" is fine).
4. Give your name and a **phone number that works after the call**; the crew may call back.
5. Stay calm, answer slowly; ask Japanese speakers nearby to help; have the medication list ready; send
   someone to meet the ambulance.
6. **You cannot choose the hospital** ([JNTO "Guide for when you are feeling ill"](https://www.jnto.go.jp/emergency/eng/mi_guide.html)).
7. Phone interpretation (three-way call) on 119 exists in some cities: Osaka (English, Chinese, Korean,
   Portuguese, Spanish), Yokohama (adds Vietnamese). **Availability varies by city; confirm per destination.**
   ([Yokohama](https://www.city.yokohama.lg.jp/lang/residents/en/about-us/other/disaster/dialing_119/foreign119.html) ·
   [Osaka](https://www.city.osaka.lg.jp/contents/wdu020/enjoy/en/content_a.html)).
8. Not sure it is an emergency? FDMA lists **#8000** (children's medical advice, mainly nights/holidays) and
   **#7119** alongside 119. Which regions run #7119: **UNVERIFIED**.

### 2.4 Japan Helpline caveats (do not hardcode blindly)

- One search excerpt rendered the number as "0570 00 911" (9 digits) while every other listing, and your brief,
  show **0570-000-911** (10 digits). Probably an excerpt artefact, but this is a phone number: **confirm the exact
  digits on jhelp.com before shipping.**
- Older listings also show 0990-54-0953 and 0120-461-997 (third-party). Do not use.
- A third-party list shows the Ministry of Foreign Affairs at 03-3580-3311 beside the Helpline; that MOFA
  endorses or runs the Helpline is **UNVERIFIED**.
- "0570" numbers often cannot be dialled from abroad or from some IP phones: **UNVERIFIED**; put the Visitor
  Hotline first.

### 2.5 Hospital finder, interpreters

- **JNTO "Guide for when you are feeling ill" medical-institution search** (English, Chinese, Korean, Japanese):
  filter by area, language, department, accepted credit cards; up to 30 results sorted by distance from you;
  JMIP-certified hospitals carry the JMIP mark; check hours and language with the facility; basic data only.
  **VERIFIED** ([JNTO EN guide](https://www.jnto.go.jp/emergency/eng/mi_guide.html) ·
  [JTA multilingual list of foreign-patient-accepting institutions](https://www.mlit.go.jp/kankocho/page08_000168.html)).
- **AMDA International Medical Information Center: UNVERIFIED, sources contradict.**
  - Still in service per Hiroshima city (updated Feb 2025), Naha city (Apr 2026) and MHLW Dec 2025 slides:
    **03-6233-9266**, weekdays 10:00-16:00, language by weekday; remote medical interpreting 10:00-15:00
    ([Hiroshima](https://www.city.hiroshima.lg.jp/site/yasashii/153561.html) ·
    [Naha](https://www.city.naha.okinawa.jp/kurasitetuduki/soudan/1002347/1008502.html) ·
    [MHLW PDF](https://www.mhlw.go.jp/content/10800000/001630716.pdf)).
  - Other numbers seen: 0120-339-266 (not found again), +81-3-5285-8088 / +81-6-4395-0555 (AMDA English page).
  - **amda-imic.com says the Center closed in 2024**; the site is now an independently run archive
    ([About](https://amda-imic.com/japan/about-amda/)) and is **not** an official source.
  - Recommendation: do not hardcode AMDA. Link to the JNTO search and the Visitor Hotline instead.
- Insurance with an interpreter service is the other route JNTO mentions.

### 2.6 Lost and found, embassies

- Lost property in Japan: report to the **nearest police station or koban**; #9110 can help identify who to
  contact; police cannot take reports for items lost abroad; collecting needs ID and the reference number.
  **PARTIAL** (TMPD English pages above; other prefectures not checked). Transit operators hold items lost on
  trains: [TMPD JR list](https://www.keishicho.metro.tokyo.lg.jp/sodan/otoshimono/welcome/tour134.html) (title only seen).
- Embassy contact lookup: JNTO's Safe Travel page says it links to the Safety tips site "weather, news and
  embassy contacts" ([JNTO Safe Travel Information](https://www.japan.travel/en/japan-safe-travel-information/)).
  **PARTIAL.** A MOFA embassy directory was **not retrieved: UNVERIFIED**.

### 2.7 Japan Safe Travel / "Safety tips" app (JNTO)

- Name note: "Japan Safe Travel Information" is the JNTO website; the app is **"Safety tips"**.
- Pushes earthquake early warnings (local quakes of intensity 4+ per the store listing), tsunami, volcano,
  emergency warnings, heat-illness warnings and civil-protection information; choose up to 5 locations;
  evacuation flowchart, helpful phrases, past-quake list, shelter info.
- Platforms: iOS 13.0+ and Android 5.0+ per the JNTO page. **Languages conflict:** JNTO page says 16 languages;
  App Store listing says 5 (probably stale). Latest App Store version seen: 3.17.1 (22 Dec 2025).
- **VERIFIED** ([JNTO Safety tips app page](https://www.jnto.go.jp/safety-tips/eng/app.html) ·
  [App Store listing](https://apps.apple.com/us/app/safety-tips/id858357174)).
- JNTO also offers a **"Safety tips API"** so other apps can reuse its disaster information. Terms,
  endpoint and licence were **not retrieved: UNVERIFIED.** Worth a direct enquiry to JNTO for the Flutter app.

---

## 3. Earthquake / tsunami / typhoon

### 3.1 How visitors receive alerts

- JMA says EEWs and tsunami warnings reach people through TV, radio, mobile phones and tsunami flags
  ([JMA tsunami leaflet](https://www.jma.go.jp/jma/kishou/know/jishin/tsunami_bosai/img/leaflet_tsunami_bosai_en.pdf) ·
  [JMA EEW](https://www.jma.go.jp/jma/en/Activities/eew.html)). **VERIFIED.** JMA also notes EEWs may not arrive
  before the shaking and accuracy is limited.
- **Safety tips app** (2.7) and the **Japan Official Travel App** (JNTO) push disaster notifications; Cabinet
  Office's English guide lists apps and sites ([Cabinet Office guide](https://www.bousai.go.jp/kokusai/web/img/02_bousai_guidebook_Web_EN.pdf)).
  **PARTIAL.**
- **J-Alert / phone cell-broadcast emergency alerts, Yahoo! Japan Disaster app: UNVERIFIED** (no official source
  retrieved this session).
- **Typhoon alerts (JMA typhoon pages, warning levels): UNVERIFIED** (not retrieved).

### 3.2 Five-line what-to-do (my synthesis of official JNTO and JMA excerpts)

1. Stay calm and protect yourself first. Most buildings are earthquake-resistant: do not rush outside until
   the shaking stops; follow staff instructions.
2. Fire is the worst secondary hazard: put out naked flames as fast as you safely can.
3. On a train or in a vehicle hold the handrails; never step down onto the tracks on your own.
4. Near the coast, or if shaking was strong or weak-but-long: **go to higher ground immediately**, do not wait
   for a warning and do not judge the danger yourself.
5. Stay away from the waterfront until the warning is lifted: tsunamis arrive repeatedly over many hours.
   Major Tsunami Warning (over 3 m), Tsunami Warning (up to 3 m) and Advisory (up to 1 m) all mean evacuate.
   When you check in anywhere, locate the evacuation route.

**VERIFIED** as to content ([JNTO: when an earthquake occurs](https://www.jnto.go.jp/safety-tips/eng/emergency/earthquake/e11.html) ·
[JNTO: tsunami warning](https://www.jnto.go.jp/safety-tips/eng/emergency/tsunami/t04.html) ·
[JMA: Earthquake! Tsunami! Evacuate immediately!](https://www.jma.go.jp/jma/kishou/know/jishin/tsunami_bosai/img/leaflet_tsunami_bosai_en.pdf)).
Caveat: the JNTO excerpt I got did **not** include "drop, cover, hold on"; I did not add it. Re-read the live
JNTO pages and quote them if the app shows this text.

### 3.3 Free machine-readable feeds: summary and reliability ranking

| Feed | Official? | Cost / commercial | Reliability notes |
|---|---|---|---|
| JMA disaster-prevention XML (Atom, pull) | Yes (source of truth) | Free; no commercial restriction | Authoritative; XML is heavy; pull only |
| P2PQuake JSON API v2 | No (volunteer project relaying JMA) | Free, commercial and non-commercial | **No warranty**; rate limits; good JSON |
| Wolfx Open API | No (independent hobby project) | Free; commercial use not addressed | No numeric limits published; placeholder fields; avoid for production |
| JNTO "Safety tips API" | Yes (JNTO) | Unknown | Terms not retrieved: UNVERIFIED |

Do not alter or re-issue warnings as your own; relay with attribution and a "check official sources" note.

### 3.4 JMA XML and JMA terms

- **PULL only; PUSH delivery ended 1 Sep 2020.** JMA offers two Atom feed types with different update cycles,
  and the feeds are grouped into four categories (scheduled, as-needed, earthquake/volcano, other).
  **No restriction on commercial use**; secondary use is
  generally unrestricted if not contrary to the Meteorological Service Act; credit per JMA site terms.
  **VERIFIED** ([xml.kishou.go.jp](https://xml.kishou.go.jp/) · [xmlpull](https://xml.kishou.go.jp/xmlpull.html) ·
  [Q&A](https://xml.kishou.go.jp/qanda.html) · [considerations PDF](https://xml.kishou.go.jp/open_trial/considerationforxml.pdf)).
  Exact feed URLs: read xmlpull.html (not copied here to avoid unverified URLs).
- **Legal caution (PARTIAL):** JMA states that obtaining the public XML does **not** by itself satisfy
  Meteorological Service Act Art. 18(1)(i)-(ii). Producing your own forecasts or warnings can need a JMA
  licence; relaying JMA content is the safe lane. Get a legal read before generating any alerts yourself.
- **JMA website terms: Public Data License v1.0**, compatible with CC BY 4.0. Credit as
  **「出典：気象庁ホームページ（当該ページのURL）」**; if you modify, say so separately. **VERIFIED**
  ([EN terms](https://www.jma.go.jp/jma/en/copyright.html) · [JP terms](https://www.jma.go.jp/jma/kishou/info/coment.html)).
  Regional observatories (Kyoto, Akita) state Government Standard Terms v2.0, so your assumption holds only there.
- **JMA website JSON (www.jma.go.jp/bosai/...json)**: not an official API as far as found; stability and terms
  **UNVERIFIED**. Prefer XML or P2PQuake.

### 3.5 P2PQuake JSON API v2 (primary spec read directly)

Spec: [json-api-v2.yaml (v2.3.0)](https://raw.githubusercontent.com/p2pquake/epsp-specifications/master/json-api-v2.yaml) ·
[docs](https://www.p2pquake.net/develop/json_api_v2/) · [secondary-use page](https://www.p2pquake.net/secondary_use/).

- Base **`https://api.p2pquake.net/v2`**. **VERIFIED** (spec).
- Example: `https://api.p2pquake.net/v2/history?codes=551&limit=10` (earthquake info, 10 newest). **Untested.**
  Codes: 551 earthquake info, 552 tsunami forecast, 554 EEW detection, 555 peers per region, 556 EEW warning,
  561 user quake reports, 9611 their analysis. `/jma/quake`, `/jma/tsunami` give JMA history from 2015-01-10
  (about 60 s delay; for history UIs, not live).
- **Free for commercial and non-commercial use; no key.** **No warranty.** Code 554 text: "content and delivery
  quality not guaranteed; not recommended as an EEW". **VERIFIED** (spec).
- **Rate limits (per IP):** `/history` 60 req/min, `/jma` 10 req/min; exceeding can give HTTP 429. The docs page
  also says WebSocket `/ws` allows 2 connections per IP (**PARTIAL**: not in the YAML). `/history` may not
  return items older than about 1 week. WebSocket is about 0.5 s faster than `/history`; dedupe by `id`.
- Parsing notes (spec): `earthquake.maxScale` is intensity x10 (10..40; 45 = 5-, 50 = 5+, 55 = 6-, 60 = 6+,
  70 = 7; -1 = none); hypocenter lat/lon -200 and depth -1 mean "no hypocenter info"; tsunami `areas[].grade`
  is MajorWarning / Warning / Watch / Unknown; `cancelled: true` means areas is empty.
- **Attribution:** secondary-use page (excerpt) asks you to state that JMA information is used and credit GSI
  tiles if you show their maps; wording for post-April-2021 data was not confirmed. **PARTIAL.** Credit
  "気象庁 / Japan Meteorological Agency" and "P2P地震情報".
- **Dart client:** [p2pquake/web-api-v2-client-dart](https://github.com/p2pquake/web-api-v2-client-dart) is MIT but
  pre-null-safety (`sdk: '>=2.0.0 <3.0.0'`, `http ^0.13`) and **not published on pub.dev** (pub.dev API returned
  HTTP 404 for `p2pquake_api_v2` on 2026-12-01; README installs it from git). **Do not use in a modern Flutter
  app**; a small `http` + `jsonDecode` wrapper over the spec is simpler.

### 3.6 Wolfx Open API

- `https://api.wolfx.jp/jma_eew.json` (GET) and `wss://ws-api.wolfx.jp/jma_eew`.
  **PARTIAL** ([open-api docs](https://wolfx.jp/en/docs/open-api) · [terms](https://wolfx.jp/en/legal/terms/) ·
  [WebSocket docs](https://wolfx.jp/en/docs/websocket/)).
- Independent, unofficial, "public-interest" project; free, no registration. ToS: may set rate/connection limits
  (no numbers published in what I retrieved); bypassing limits and clearly excessive load are prohibited; rights in
  JMA/CENC/USGS data stay with them; commercial use **not addressed in what I saw: UNVERIFIED**.
- Several fields are compatibility placeholders (magnitude/depth placeholders, a misspelt `Magunitude` duplicate,
  `OriginTime` may hold detection time). Docs tell users to defer to authorities in an emergency.

---

## 4. Arrival and entry

### 4.1 Visit Japan Web (VJW)

- Digital Agency web service: register the **Disembarkation Card for foreigners** (immigration) and the
  **Customs declaration**, then scan the QR codes at the airport; also used for the tax-refund Customs step (1.2).
  **VERIFIED** ([Digital Agency VJW](https://services.digital.go.jp/en/visit-japan-web/) ·
  [how to use](https://services.digital.go.jp/en/visit-japan-web/guide/) ·
  [VJW manual](https://www.vjw.digital.go.jp/manual/main/visitjapanweb_manual_en.html)).
- QR codes from the old **Customs Declaration App stopped being valid on 25 Jan 2024**; paper customs forms are
  still available on planes and at Customs. **VERIFIED** ([Customs declaration page](https://www.customs.go.jp/english/passenger/declaration/declaration_app.html)).
- **Required or optional?** **UNVERIFIED / unresolved.** Customs "recommends" electronic declaration; the manual
  describes the web card as "necessary for immigration clearance" but no 2026 official line says paper cards are
  discontinued or that VJW is legally mandatory. Treat as optional-but-strongly-recommended and re-check ISA/Digital
  Agency pages. A new-format foreigner disembarkation card exists
  ([ISA PDF](https://www.moj.go.jp/isa/content/930002122.pdf), date not read).
- 2026: the VJW manual lists revisions on **11 Jun, 22 Jul and 1 Nov 2026** (immigration and customs chapters).

### 4.2 Customs duty-free allowances and the JPY 1,000,000 cash declaration

**UNVERIFIED: not retrieved (search budget ran out).** Official pages that surfaced and should be read:
[Japan Customs passenger clearance](https://www.customs.go.jp/english/summary/passenger.htm) ·
[JNTO Customs & Duty](https://www.japan.travel/en/plan/customs-and-duty/).
**Lead:** MOF's FY2026 tax-reform explanation has a tobacco-tax item on "cigarettes imported by entering
persons" ([MOF PDF](https://www.mof.go.jp/tax_policy/tax_reform/outline/fy2026/explanation/PDF/p0861-0886.pdf)):
a possible 2026 change to the traveller tobacco allowance. Contents not read.

### 4.3 Departure tax (International Tourist Tax)

- **JPY 3,000 per departure from Japan, for departures on or after 1 Jul 2026** (was JPY 1,000). **VERIFIED**
  ([JTA rate PDF](https://www.mlit.go.jp/kankocho/content/001996464.pdf) ·
  [NTA Q&A, revised Apr 2026](https://www.nta.go.jp/publication/pamph/kansetsu/kanko/pdf/01.pdf) ·
  [MOF 2026 reform feature](https://www.mof.go.jp/public_relations/finance/202604/202604c.html)).
- Transitional rule (excerpt): departures on/after the date with a transport contract concluded **before** it and
  a departure date fixed before it keep the old rate; open tickets or changed dates can trigger the new rate
  (NTA Q&A). **PARTIAL.** Who is exempt and how it is collected (normally via the ticket): **UNVERIFIED.**

### 4.4 JESTA

- **Not operating.** The 2026 Immigration Control Act amendment sets JESTA in force on a date fixed by cabinet
  order **no later than 31 Mar 2029**; the government targets **FY2028**; design/development began Apr 2026.
  For visa-exempt nationals. **VERIFIED** ([ISA: 2026 amendment page](https://www.moj.go.jp/isa/01_00643.html) ·
  [ISA "Zero Illegal Foreign Residents" plan](https://www.moj.go.jp/isa/content/001446181.pdf)).
- Fee, validity, portal date: not announced (secondary sources). Sites selling "JESTA" now are not legitimate
  (secondary). The month the Act passed (May 2026) is from secondary sites: **PARTIAL.**
- App: "JESTA not required for 2026-27 trips; beware of lookalike sites."

---

## 5. Getting around and paying: UNVERIFIED (not researched)

No facts recorded. To verify next pass (user hypotheses from the brief, not findings): Welcome Suica, PASMO
Passport, ICOCA; Suica in Apple Wallet for non-Japanese iPhones; Android situation; Shinkansen oversize-baggage
reservation rule and dimensions; Seven Bank / Japan Post Bank / Aeon ATM foreign-card acceptance and limits; cash
vs card; tourist QR payments.
Candidate official domains **[RECALL]**: jreast.co.jp, pasmo.co.jp, jr-odekake.net, jr-central.co.jp,
sevenbank.co.jp, jp-bank.japanpost.jp, aeonbank.co.jp, plus JNTO payments pages on japan.travel.
**[RECALL lead]:** Tokaido/Sanyo/Kyushu Shinkansen require reserving a seat with the oversized-baggage area when
the three sides total 160-250 cm (since May 2020), and above 250 cm is not allowed. NOT verified; confirm on JR
Central and check whether the rule now covers other lines.

## 6. Etiquette: UNVERIFIED (not researched)

Leads: official JNTO 2026 PDF [10 Smart Travel Tips for Japan](https://asset.japan.travel/image/upload/v1780970938/pdf/JNTO_10SmartTravelTipsforJapan_2026.pdf)
(surfaced in results, **not read**) and the [JNTO local-laws FAQ](https://faq.japan-travel.jnto.go.jp/en/plan/local-laws/)
(not read). Topics to source: trains, shoes off, onsen and tattoos, trash, tipping, eating while walking, chopsticks.

## 7. Allergen labelling: UNVERIFIED (not researched)

- Your hypothesis (not confirmed): 8 mandatory items (egg, milk, wheat, buckwheat, peanut, shrimp, crab, walnut).
  Whether a ninth was added and the exact "recommended" list: **UNVERIFIED**; no CAA page was retrieved.
- **[RECALL lead, do not ship]:** CAA may have amended the Food Labeling Standards (about March 2025) to make
  **cashew nut (カシューナッツ)** mandatory with a multi-year transition (to about 2028) and added macadamia nut
  (マカダミアナッツ) as recommended. Verify on the CAA site first.
- Common Japanese terms for a scanner starter list **[RECALL, unverified vocabulary]:** 卵 / 玉子 / たまご;
  乳 / 牛乳 / ミルク; 小麦 / こむぎ; そば / 蕎麦; 落花生 / ピーナッツ; えび / 海老 / エビ; かに / 蟹 / カニ;
  くるみ / クルミ / 胡桃. Also collect the CAA's official alternative-notation tables before relying on this.
- Safety note: a scanner is an aid, not a guarantee. Packaged-food labelling rules differ from restaurant menus.

---

## 8. Free data APIs (all example URLs untested: curl to these hosts is blocked here)

### 8a. FX rates for JPY (summary)

| API | Key | Update | Terms / limits | Verdict |
|---|---|---|---|---|
| Frankfurter v2 | none | daily | Free, open source (MIT); no numeric rate limit published | **Primary choice** |
| fawazahmed0 (jsDelivr + Cloudflare) | none | daily | CC0 repo; "no rate limits"; undisclosed upstream | Fallback |
| open.er-api.com | none | every 24 h | Attribution required; rate limited; cache OK, no redistribution | Second fallback |
| exchangerate.host | **key required** | daily | Free = 100 req/month, non-commercial | Avoid |

**Frankfurter** ([README](https://raw.githubusercontent.com/lineofflight/frankfurter/main/README.md) ·
[AGENTS.md](https://raw.githubusercontent.com/lineofflight/frankfurter/main/AGENTS.md) ·
[OpenAPI v2](https://raw.githubusercontent.com/lineofflight/frankfurter/main/lib/public/v2/openapi.json) ·
[OpenAPI v1](https://raw.githubusercontent.com/lineofflight/frankfurter/main/lib/public/v1/openapi.json) ·
[frankfurter.dev](https://frankfurter.dev/)). **VERIFIED** (read directly):
- **v2 (multi-provider blend)**, server `https://api.frankfurter.dev/v2`:
  `https://api.frankfurter.dev/v2/rates?base=JPY&quotes=USD,EUR,GBP`. Returns a flat list of
  `{date, base, quote, rate}` records and **includes an identity record (base = quote, rate 1): filter it out.**
  Single pair: `https://api.frankfurter.dev/v2/rate/JPY/USD` -> `{date, base, quote, rate}`.
  Params: `base` (default EUR), `quotes`, `providers` (pin e.g. `providers=ecb`), `date`, `from`, `to`, `group`, `expand`.
  README: "over 200 currencies from over 100 central banks and other official sources", "rates update daily".
- **v1 (legacy, ECB-only)**: `https://api.frankfurter.dev/v1/latest?base=JPY&symbols=USD,EUR`.
- No API key (ECB provider page: free, no key or account; **PARTIAL**, search excerpt). Rate limit number:
  **UNVERIFIED** (only "rate-limited to stop abuse" from a third party). Commercial-use terms for the data:
  **UNVERIFIED**. Exact publish time: **UNVERIFIED** (a pinned provider can trail the blend by a day).
- Self-hostable: `docker run -d --init -p 8080:8080 lineofflight/frankfurter` (README).

**fawazahmed0 currency-api** ([README](https://raw.githubusercontent.com/fawazahmed0/exchange-api/main/README.md) ·
[LICENSE](https://raw.githubusercontent.com/fawazahmed0/exchange-api/main/LICENSE)). **VERIFIED** (read directly):
- `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/jpy.json`; parse as
  `json['jpy']['usd']` (MIGRATION.md). Date pin: `@2024-03-06`. 200+ currencies incl. crypto; "no rate limits";
  "daily updated"; `.min.json` variants.
- **Fallback (README says include it):** `https://latest.currency-api.pages.dev/v1/currencies/jpy.json`.
- License **CC0 1.0**. Third-party reviews (**PARTIAL**, secondary): upstream sources undisclosed, history starts
  2024-03-02 with gaps, some stale rates. Use as fallback only.

**open.er-api.com / ExchangeRate-API** ([open-access docs](https://www.exchangerate-api.com/docs/free) ·
[terms](https://www.exchangerate-api.com/terms)). **PARTIAL:**
- `https://open.er-api.com/v6/latest/JPY`; new data every 24 h; **attribution required** ("Rates By Exchange Rate
  API" link); may cache, may **not** redistribute; rate limited (one excerpt mentioned HTTP 429 and a 20-minute
  block; a second search could not confirm). Response shape not retrieved: **UNVERIFIED**.
- Conflict: keyed free plan is listed as "no attribution", quota shown as "1.5K API Requests p/m": **unit
  ambiguous (per month vs per minute); not resolved.**

**exchangerate.host** ([pricing](https://exchangerate.host/pricing) · [FAQ](https://exchangerate.host/faq)). **PARTIAL:**
API key required; free plan 100 requests/month, daily updates, **non-commercial**; commercial use starts at the
paid Basic plan (USD 14.99/month, 10,000 requests). Sources disagree on overages (FAQ says fees; APILayer guide says
hard limit with error 104 on the free plan).

App notes: cache 12-24 h; show the rate date and "indicative, not your card/ATM rate"; fallback chain
Frankfurter -> fawazahmed0 (jsDelivr, then pages.dev) -> open.er-api.com. JPY has no minor unit (display choice).

### 8b. Weather: Open-Meteo (JMA models)

Sources: [README](https://raw.githubusercontent.com/open-meteo/open-meteo/main/README.md) (read directly) ·
[Terms](https://open-meteo.com/en/terms) · [Pricing](https://open-meteo.com/en/pricing) ·
[JMA API docs](https://open-meteo.com/en/docs/jma-api) · [Forecast docs](https://open-meteo.com/en/docs).

- Example (Tokyo; coordinates illustrative; **untested**):
  `https://api.open-meteo.com/v1/forecast?latitude=35.6895&longitude=139.6917&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset,daylight_duration,uv_index_max&timezone=Asia%2FTokyo&forecast_days=7`
- **JMA models:** add `&models=jma_seamless` (or `jma_msm`, `jma_gsm`). `jma_gsm` = global 0.5 deg (~55 km),
  6-hourly, 11 days, no radiation / gusts / CAPE / snow; `jma_msm` = Japan regional 0.05 deg (~5 km), hourly,
  updated every 3 h (forecast length: JMA page says 4 days, main docs list 11: **conflict**);
  `jma_seamless` = MSM then GSM. A dedicated `https://api.open-meteo.com/v1/jma` endpoint is named in a Japanese
  guide (secondary). **PARTIAL.** Docs warn: "due to data licence restrictions only a limited version of data is
  available" for JMA. Variables confirmed in docs excerpts: `sunrise`, `sunset` (ISO 8601), `daylight_duration`
  (seconds), `weather_code` (WMO), `temperature_2m_max/min`, `uv_index_max`. `precipitation_probability_max` was
  confirmed only on the GFS page: **check it exists for JMA models** (or omit `models`).
- **Free tier terms. VERIFIED** (README read directly + Terms page excerpt + Pricing page excerpt):
  - Free for **non-commercial** use, **no key**; fair use; "commercial use: contact us / subscription".
  - Terms page: under **10,000 calls/day, 5,000/hour, 600/minute**. Pricing page adds **300,000 calls/month**
    (not on the Terms page). README: contact them above 10,000 requests/day; they may block misuse. **Conflict, shown both ways.**
  - "Commercial" includes sites/apps with subscriptions or ads; a maintainer reply says even a business website
    showing weather needs a subscription ([GitHub discussion #2245](https://github.com/open-meteo/open-meteo/discussions/2245)).
    Paid plans use `customer-api.open-meteo.com` with a key.
  - **Data licence CC BY 4.0: put a visible attribution link next to displayed data**, e.g.
    `<a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>`. Data is "as-is without warranty".
  - Reliability: open source (AGPLv3), GeoDNS servers in Europe and North America, no SLA. Whether your free,
    ad-free app counts as non-commercial is your call; if you monetise, assume a paid plan.

### 8c. Sunrise / sunset

From Open-Meteo `daily=sunrise,sunset,daylight_duration` (above). **PARTIAL** (docs excerpts only; no alternative
source researched).

### 8d. Cherry blossom / autumn leaves forecasts

**UNVERIFIED, not researched.** No free official or documented API was found or checked; assume websites only
(Japan Meteorological Corporation, Weathernews) until verified. Do not scrape.
**[RECALL lead]** JMA once published sakura forecasts but stopped long ago; JMA phenological observation data
(past blooming dates) may be downloadable. Verify before use.

---

## 9. Conflicts register (where sources disagree)

| Topic | Version A | Version B | What I'd do |
|---|---|---|---|
| Visitor Hotline languages | EN/ZH/KO (JNTO hotline + emergency pages) | EN/ZH/KO/JA (JNTO press 13 Mar 2026, MLIT) | Show EN/ZH/KO; mention JA; re-check |
| Tokyo police 03-3501-0110 hours | "24 h / 365" (one excerpt) | no hours on TMPD page | Hide hours until verified |
| AMDA | Active, 03-6233-9266 (cities, MHLW) | Closed 2024 (amda-imic.com, unofficial) | Do not hardcode |
| Japan Helpline digits | 0570-000-911 | "0570 00 911" (one excerpt) | Confirm on jhelp.com |
| Safety tips languages | 16 (JNTO) | 5 (App Store) | Say "many languages" |
| JMA terms basis | Public Data License v1.0 (HQ) | Gov. Standard Terms v2.0 (regional) | Credit "出典：気象庁ホームページ" |
| Open-Meteo free limits | <10,000/day, 5,000/h, 600/min (Terms) | + 300,000/month (Pricing); README "contact above 10,000/day" | Design for <10k/day, cache |
| Open-Meteo MSM horizon | 4 days (JMA page) | 11 days (main docs) | Test and read `forecast_days` result |
| ExchangeRate-API free quota | "1.5K p/m" | per minute vs per month unclear | Use keyless endpoint + attribution or other API |
| Frankfurter | ECB-only (v1, legacy) | multi-provider blend (v2) | Pin `providers=ecb` if ECB parity needed |
| VJW required? | "necessary for immigration clearance" (manual) | "recommended" (Customs) | Optional but recommended |
| Tax-free consumables | Old: JPY 500k cap + sealed bag | New: abolished | Use new rules after 1 Nov 2026 |

---

## 10. To finish this properly (verification pass)

**Hosts to allow for WebFetch / direct reads (this session blocks them):** www.mlit.go.jp, www.japan.travel,
www.nta.go.jp (these three failed), plus www.customs.go.jp, www.jnto.go.jp, www.jma.go.jp, xml.kishou.go.jp,
www.fdma.go.jp, www.kaiho.mlit.go.jp, www.keishicho.metro.tokyo.lg.jp, www.moj.go.jp, services.digital.go.jp,
www.caa.go.jp, www.mof.go.jp, www.p2pquake.net, wolfx.jp, open-meteo.com, frankfurter.dev,
www.exchangerate-api.com, exchangerate.host, jhelp.com. For live API tests, also allow api.frankfurter.dev,
api.open-meteo.com, api.p2pquake.net, open.er-api.com and cdn.jsdelivr.net.

**Human click-through list before release (safety-critical):**
1. 110 / 119 / 118 (JNTO "Staying Safe in Japan", FDMA guide, JCG page).
2. Japan Visitor Hotline 050-3816-2787 and its languages (JNTO hotline page + 13 Mar 2026 press release).
3. #9110 and the Tokyo 03-3501-0110 hours (TMPD page).
4. Japan Helpline exact digits (jhelp.com).
5. Himawari 03-5285-8181 hours (Tokyo Metropolitan Government).
6. Refund Method rules: 90 days, JPY 5,000, VJW airport list (JTA, Customs, NTA pages).

**Re-run next (not done here):** 4.2 customs allowances and JPY 1,000,000 declaration; section 5 (IC cards,
Shinkansen baggage, ATMs, QR pay); 6 etiquette; 7 allergens (CAA); 8d sakura/koyo; J-Alert / cell broadcast /
Yahoo! Disaster app; typhoon; embassy directory; Safety tips API terms; tax-free rules for pre-1-Nov purchases;
total-price display rule.
