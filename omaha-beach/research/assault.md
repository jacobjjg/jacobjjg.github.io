# Omaha Beach, 6 June 1944: the American assault

*Research dossier for the 3D documentary. Companion data: `assault.json` (sectors, draws, waves, events, scenes, each with sources and confidence).*

## 0. Conventions and limits

- **Clock.** All times use the H-Hour clock, British Double Summer Time (GMT+2), with **H = 06:30**. German summer time in 1944 was also GMT+2, so German and Allied times line up. Sunrise was 05:58, low water about 05:25 and the first high water about 11:00 (Omaha Beachhead, ch. 2). H-Hour was set on a rising tide so that the engineers had a short window to blow gaps before the obstacles flooded.
- **Coordinates.** WGS84 decimal degrees. The anchor points are surveyed modern sites:
  - WN72 at Vierville: 49.3791, -0.9028
  - the "Les Braves" sculpture: 49.3710, -0.8795
  - WN65: 49.3645, -0.8636
  - WN62: 49.3600, -0.8500
  - WN61: 49.3594, -0.8389
  - WN60: 49.3567, -0.8321

  **The sector boundaries are my interpolations (low confidence, ±100-250 m).** Before final placement, geo-reference them against the Omaha Beachhead "Landings of first wave" map or the GSGS 4250 sheets.
- **Confidence.**
  - *High*: stated in the official histories and undisputed.
  - *Medium*: one good source, or minor conflicts.
  - *Low*: estimate, derived, or conflicting.
- **Research limit.** In this session the network blocked direct fetches of ibiblio.org and history.army.mil, which host the *Omaha Beachhead* and *Cross-Channel Attack* texts. Facts from those books were checked through search-engine extracts of the same pages and against my knowledge of the texts. Items marked *(verify)* should be checked against the page before they drive a shot. To fix this, add `ibiblio.org`, `www.ibiblio.org` and `history.army.mil` to the environment's allowed hosts.

### Principal sources
- **OB**: War Dept Historical Division, *Omaha Beachhead* (American Forces in Action, 1945; CMH Pub 100-11), ch. 3-4. https://history.army.mil/books/wwii/100-11/ch3.htm (mirror: https://www.ibiblio.org/hyperwar/USA/USA-A-Omaha/)
- **CCA**: G. A. Harrison, *Cross-Channel Attack* (1951), ch. IX.
- **Balkoski**: Joseph Balkoski, *Omaha Beach: D-Day, June 6, 1944* (2004).
- **NHHC**:
  - H-Gram 031
  - Kirkland, *Destroyers at Normandy*
  - *Combat Demolition Units*
- **USCG History Office**: LCI(L)-85/-91/-92 pages and action reports.
- **Landing tables**: dday-overlord.com and americandday.org transcriptions of the assault plan.
- Wikipedia (*Omaha Beach*; 741st/743rd Tank Bn) for cross-checks only.

---

## 1. Geography: sectors and draws (west to east)

| Sector | West end | East end | ~Length | Notes |
|---|---|---|---|---|
| Charlie | 49.3915, -0.9375 (Pte de la Percée, est.) | 49.3825, -0.9105 | 2.2 km | Cliffs, no exit. Ranger C Co landed at its eastern end below WN73. |
| Dog Green | 49.3825, -0.9105 | 49.3778, -0.8975 | 1.1 km | **D-1 Vierville** (WN72 at the mouth; WN71/70 above; WN73 on the west cliff) |
| Dog White | 49.3778, -0.8975 | 49.3752, -0.8900 | 0.6 km | Hamel-au-Prêtre villas; promenade and seawall. The breakout point. |
| Dog Red | 49.3752, -0.8900 | 49.3723, -0.8815 | 0.7 km | Ends at **D-3 Les Moulins** (WN68 west, WN66 east) |
| Easy Green | 49.3723, -0.8815 | 49.3680, -0.8720 | 0.8 km | Penetration area of 3/116 |
| Easy Red | 49.3680, -0.8720 | 49.3602, -0.8480 | 2.0 km | Longest sector. **E-1 St-Laurent/Ruquet** (WN65 at the mouth, WN64 on the bluff east). Below today's US Cemetery. |
| Fox Green | 49.3602, -0.8480 | 49.3588, -0.8360 | 0.9 km | **E-3 Colleville** (WN62 west, WN61 east) |
| Fox Red | 49.3588, -0.8360 | 49.3565, -0.8255 | 0.8 km | **F-1** at its west end; WN60 on the bluff; cliffs beyond |

All sector ends are *low* confidence because they are derived.

The draws were the only routes for vehicles off the beach:

| Draw | Location | Defences | Opened |
|---|---|---|---|
| **D-1 Vierville** | 49.3791, -0.9028 | Paved road blocked by a concrete anti-tank wall | Wall blown with about 1,100 lb TNT at 15:00 or about 17:00 (sources conflict) |
| **D-3 Les Moulins** | about 49.3720, -0.8830 (*low*) | — | Contested all day |
| **E-1 Ruquet** | about 49.3655, -0.8660 (*medium*) | — | First exit opened, after WN65 fell about 11:30-11:40 |
| **E-3 Colleville** | about 49.3597, -0.8450 (*low*) | — | Afternoon |
| **F-1** | about 49.3585, -0.8360 (*low*) | — | Steep track, usable later |

Profile of the shore: a wide, flat tidal sand beach. At H-Hour the waterline was a few hundred yards from the high-water mark, with three bands of obstacles exposed. Above that came a shingle bank, backed by a timber or masonry seawall and promenade in the Dog sectors. In Easy and Fox, dunes and marsh lay behind the shingle. Then came grassy bluffs, about 100-170 ft high. (German positions and obstacles are covered in another dossier.)

---

## 2. Why the boats landed in the wrong places

OB says the first-wave craft "veered consistently eastward", by **1,000 yards or more**. There were several causes:
- A flood-tide current ran east along the beach at up to **2.7 knots**.
- A strong NW wind and heavy swell slowed the boats.
- Smoke and dust from the bombardment, and grass fires on the bluff, hid the landmarks the coxswains steered by.

The results:
- Only **A/116** landed on its own sector (Dog Green).
- **E/116** was scattered across the 16th RCT's beaches as far east as Fox Green.
- At **07:00, Easy Red, the longest sector, had only a handful of assault infantry**. In the first wave the only infantry there were two lost boat sections of E/116 and one section each of E/16 and F/16. OB also gives four sections of E/116 there; the two figures conflict.
- **Fox Green was overcrowded** and under WN62/WN61.

This is the single most important thing for the animation to show. It is *high* confidence.

---

## 3. The landing plan and what happened

### Boat team and craft
- **LCVP** (US Navy/USCG crews): about 30-32 men per boat. A typical team was 1 officer and about 30 men in assault sections: riflemen, a BAR team, a bazooka, a flamethrower, a 60 mm mortar and demolition men (Balkoski).
- **LCA** (Royal Navy crews): about 30-32 men. Used by A/116 (from HMS *Empire Javelin*), the Ranger companies, and probably I and L/16 (from HMS *Empire Anvil*; *verify*).
- **Company**: 6 boats, so about 180-200 men.
- **First wave**: 8 companies × 6 boats = **48 craft, about 1,450-1,500 infantry** (derived count). Ranger C Co added 2 LCAs.

### 05:35-05:40: DD tanks (H-50)
- **741st Tank Bn (16th RCT zone).** 29 DD tanks were launched about 5,000-6,000 yd out (Wikipedia says about 3 mi). **27 sank.** 2 swam ashore, and 3 more were landed directly by an LCT with a damaged ramp. *High.*
- **743rd Tank Bn (116th zone).** All its tanks were carried in by LCT and landed directly from about 06:29-06:40. One LCT, carrying the Co B commander, was sunk off the beach. Co B, opposite D-1, lost all but one officer and half its DD tanks. About 40 of the 48 tanks arrived. *Medium.*
- **Company A of each battalion** (standard Shermans and tank-dozers) landed at **H-Hour** from LCTs.

### H+1 (06:31): first wave of infantry

| Company | Planned | Actual | Craft | Fate |
|---|---|---|---|---|
| A/116 | Dog Green | **Dog Green** (on target), in front of D-1 | 6 LCA | Ramps dropped at 06:36. One LCA foundered about 1,000 yd out; another was destroyed by 4 mortar hits. The company was ineffective within about 10-15 min. Casualties were "as high as two-thirds" (OB) or 90%+ (later works). 19 of the dead were from Bedford, Virginia. *High.* |
| G/116 | Dog White | Easy Green / Dog Red, about 900-1,000 yd east | 6 LCVP | This left a gap beside A/116. Losses were moderate in smoke; the company later moved west. *Medium.* |
| F/116 | Dog Red | Dog Red / Easy Green, at Les Moulins | 6 LCVP | Heavy losses under WN66/WN68. *Medium.* |
| E/116 | Easy Green | **Easy Red and Fox Green** (16th zone) | 6 LCVP | Fought with the 16th all morning. *High.* |
| E/16 | Easy Red | Mostly Fox Green; Spalding's section on Easy Red | 6 LCVP | Capa was with this company. *High.* |
| F/16 | Easy Red | Mostly Fox Green, spread over about 1,000 yd | 6 LCVP | Broken up as a unit. *High.* |
| I/16 | Fox Green | Fox Green **at 08:00** (4 surviving boats) | 6 LCA | Strayed east toward Port-en-Bessin. *Medium.* |
| L/16 | Fox Green | East end (Fox Red / left of Fox Green), **about 30 min late** | 6 LCA | Relatively sheltered under the cliffs. Monteith (Medal of Honor). *Medium.* |

### H+3 (06:33): engineers and Rangers

**Special Engineer Task Force.** 16 Gap Assault Teams, one LCM each, about 40 men per team:
- about 27-28 Army engineers;
- a Navy Combat Demolition Unit plus extra men.

The 146th Engr C Bn took the 116th's (western) zone and the 299th the 16th's (eastern) zone. Their task was to blow **16 gaps, each 50 yards wide**.
- Half the teams were 10 or more minutes late, and many drifted east.
- Results conflict: *Omaha Beachhead* is usually quoted as **6 complete and 3 partial** gaps *(verify)*. Other accounts give "5 of 16", or 8 complete and 2 partial. The 299th claims 5 of its 8 gaps by 07:15.
- NCDU losses were **31 killed and 60 wounded (52%)**.
- Most gap markers were lost, and the obstacles were not fully cleared until D+2.
- *Medium.*

**C Co, 2nd Ranger Bn (Capt Ralph Goranson).** 68 men in 2 LCAs landed at the Charlie/Dog Green junction at about 06:45. About half fell on the sand. The survivors climbed the cliff and took WN73 from behind, fighting there all day. Losses were 21 killed and 18 wounded (USASOC). *Medium.*

### H+30 (07:00)

**116th RCT:**
- **B and D/116 and 1st Bn HQ** landed on Dog Green and were cut up. Some B Co boats went west to Charlie.
- **C/116 landed on Dog White at about 07:10, almost intact**, under smoke from grass fires. It became the core of the breakout.
- **H/116 and 2nd Bn HQ** (Lt Col Sidney Bingham) landed east of Les Moulins.

**16th RCT:**
- **G/16 (Capt Joe Dawson)** and **H/16** landed on Easy Red at about 07:00.
- **K and M/16** landed on Fox Green.

### H+50 to H+60 (07:20-07:30)
- **3/116 (I, K, L, M)** was scheduled for 07:20-07:30 on Dog White, Dog Red and Easy Green. It landed up to **1,200 yd east**: K and I fairly well together on Easy Green, L and M scattered further east. It went up the bluff between D-3 and E-1. *High.*
- **16th RCT advance command group** landed on Easy Red at 07:20; Lt Col Mathews was killed. *Medium.*
- **1/16 (reserve)** landed on Easy Red at about 07:30-08:00. *Medium.*
- **116th RCT HQ** landed on **Dog White at about 07:30** in a single LCVP: **Col Canham and Brig Gen Cota**. *High.*

### H+65 to H+80 (07:35-07:50)

**Ranger Force C.** No success signal had come from Pointe du Hoc.
- **A and B/2nd Rangers** landed at Dog Green and lost about half their men.
- **The 5th Ranger Bn (about 450 men, Lt Col Max Schneider)** saw the slaughter at Dog Green and was diverted east to **Dog White**, where it landed with very few losses at about 07:45-07:50.
- *Medium.* Clock times were not confirmed in a primary extract. One popular source gives 07:15, which is probably wrong.

**LCI(L)s:**
- **LCI(L)-91** beached at the left centre of Dog White **at 07:40 (H+70)**, according to its CO's report. It was caught in the obstacles, hit a Teller mine and was shelled, and it burned. *High.*
- **LCI(L)-92** came in through her smoke and was hit at **08:10** by an explosion in troop compartment No. 1. *High.*
- **LCI(L)-85** was hit off Fox Green or Easy Red by a mine and about 25 shells. It transferred its casualties to USS *Samuel Chase* from about noon, capsized at about 14:30 and sank. 15 soldiers were killed and 30-40 wounded. Its beaching time is unknown.

### H+90 (about 08:00): artillery and vehicles
- **111th FA Bn**: 13 DUKWs planned for Easy Green. It lost all 12 of its howitzers to the sea (army.mil), or all but one in other tellings. Its commander, Lt Col Thornton Mullins, was killed rallying troops on the beach. *Medium.*
- **58th and 62nd Armored FA Bns** fired from their LCTs during the run-in. The **7th FA Bn** (1st Div) also lost DUKW-borne howitzers. Numbers are *unverified (low)*.
- **Beach organisation**:
  - **6th Engineer Special Brigade** with the **7th Naval Beach Bn** in the west (Dog sectors to Easy Green).
  - **5th ESB** with the **6th Naval Beach Bn** in the east (Easy Red, Fox Green, Fox Red).
  - Accounts of the exact boundary conflict. *Medium.*
- **About 08:30**: the beachmasters **halted vehicle landings**. Assault infantry kept landing. *Medium.*

### Follow-up regiments
- **18th RCT**: 2/18 was scheduled for 09:45 and was ashore at Easy Red/E-1 by **10:00**. 1/18 began disembarking at 12:45 and 3/18 at 13:30.
- **115th RCT**: planned for Dog Red / Easy Green, it came in east on Easy Red in late morning. At 11:31 it was ordered against the high ground toward St-Laurent.
- **26th RCT**: landed in the evening.

---

## 4. Timeline of key events (H-Hour clock)

| Time | Event | Conf. |
|---|---|---|
| 04:15-05:00 | Boats loaded about 11 nmi out; a run-in of about 3 hours in heavy swell | med |
| 05:35-05:40 | 741st DD launch; 27 of 29 sink | high |
| 06:00-06:25 | B-24 bombs fall inland; beach defences untouched | high |
| 06:29-06:40 | 743rd tanks land directly from LCTs on the Dog sectors | med |
| 06:36 | A/116 ramps drop at Dog Green | high |
| 06:31-06:45 | First wave lands 1,000-2,000 yd east of plan; Easy Red nearly empty, Fox Green crowded | high |
| 06:33-07:15 | Gap teams work the obstacles; only a minority of gaps cleared | high (count: med) |
| about 06:45 | C/2nd Rangers land at Charlie; cliff climb, then WN73 | med |
| 06:40-09:00 | Spalding's E/16 section goes up between WN62 and WN64, then west to WN64 | med |
| about 07:00 | L/16 lands late at the east end; G/16 (Dawson) at Easy Red | med |
| about 07:10 | C/116 lands intact at Dog White | high |
| 07:20-07:30 | 3/116 lands up to 1,200 yd east; 16th advance HQ on Easy Red | high |
| about 07:30 | Cota and Canham land at Dog White; Canham wounded in the wrist | high |
| 07:35-07:50 | Ranger Force C: A/B 2nd Rangers at Dog Green, 5th Rangers at Dog White | med |
| 07:40 | LCI(L)-91 beaches at Dog White and burns | high |
| 07:50-08:30 | Bangalore breach at Dog White; C/116 and 5th Rangers climb the bluff; "Rangers, lead the way!" | med |
| 08:00 | I/16's 4 remaining boats land on Fox Green | med |
| 08:10 | LCI(L)-92 explodes | high |
| about 08:15 | Col Taylor lands on Easy Red: "two kinds of people…" | med |
| about 08:30 | Vehicle landings halted | med |
| 08:00-12:00 | Bradley, on USS *Augusta*, privately considers evacuating Omaha or diverting follow-up forces | med |
| about 09:00 | Capt Sanders (*Frankford*) orders the destroyers inshore | med |
| 09:50 | All destroyers ordered to close the beach; Bryant: "Get on them, men!" | med |
| 09:00-12:00 | Vierville entered; 116th command group through Vierville about noon | med |
| about 10:00 | 2/18 lands at E-1 | med |
| 11:30-11:40 | WN65 neutralised and taken; E-1 opening begins | med |
| 11:31 | 115th ordered to clear the high ground SW of Easy Red | med |
| 12:23 | USS *Texas* fires into D-1 at about 3,000 yd; about 30 Germans taken prisoner | med |
| 12:00-14:00 | E-1 exit road built; first vehicles go inland | low |
| 13:30 | V Corps to Bradley: "Troops formerly pinned down on beaches Easy Red, Easy Green, Fox Red advancing up heights behind beaches" | med |
| about 14:30 | LCI(L)-85 capsizes alongside *Samuel Chase* | high |
| 15:00 or 17:00 | D-1 anti-tank wall blown | med |
| afternoon | E-3 taken; D-3 still contested | low |
| 17:00 | Surviving 741st tanks ordered inland via E-1 | med |
| nightfall | 2,374 casualties (V Corps; 1st Div 1,190, 29th 743, corps troops 441); beachhead at most about 1.5 mi deep | med |

### Medals of Honor for Omaha, 6 June
- **1Lt Jimmie W. Monteith Jr.** (L/16), near Colleville; killed.
- **T/5 John J. Pinder Jr.** (HQ Co, 16th Inf), a radioman; mortally wounded near Colleville. Probably on Easy Red or Fox Green (*low*).
- **S/Sgt Carlton W. Barrett** (18th Inf), near St-Laurent; carried wounded through the surf.

---

## 5. Where accounts disagree

1. **Gaps blown by the engineers.** Figures range from 5 to 8 complete gaps, against 16 planned. Casualty percentages also vary.
2. **A/116 losses.** OB says "as high as two-thirds"; later counts say about 90%+, with 18 of about 230 unhurt. The Bedford toll is 19 or 20.
3. **5th Rangers landing time.** 07:15 in one source, about 07:45-07:50 in most. "Rangers, lead the way" has several wordings and timings, and it is not in OB.
4. **Taylor's landing and quote.** OB gives 08:15 (*verify*); some secondary sources say about 08:00. The wording varies.
5. **"Gentlemen, we are being killed on the beaches…"** It is usually attributed to Cota. It is not in the official histories, and some loosely attribute it to Canham.
6. **D-1 wall breach.** 15:00 or 17:00.
7. **Capa.** First wave or later; Easy Red or Fox Green; left the beach on LCI-94 or LCI-85.
8. **LCI(L)-91 wreck position.** Dog White in the CO's report; Easy Red in a USCG caption.
9. **111th FA guns.** 12 of 12 or 11 of 12 lost.
10. **5th/6th ESB boundary**, and which naval beach battalion served with which brigade.
11. **Casualty totals.** 2,374 is the official V Corps D-Day figure, and HistoryNet gives the 1st Div 1,036 instead of 1,190. "About 2,400" is the usual round figure; some modern estimates are higher.

---

## 6. Cinematic scenes

The full list is in `assault.json` under `scenes`. Each entry has a time, coordinates, what is visible and who is there.

1. **05:40** The 741st's DD tanks founder about 5.5 km off Easy Red.
2. **06:36** Ramps drop for A/116 at Dog Green, with the Vierville draw ahead.
3. **06:45-07:30** C/2nd Rangers climb the cliff below WN73.
4. **06:33-07:00** Gap teams lash charges among the Element C gates as the tide rises.
5. **06:31-06:45** Overhead view: planned boat tracks against actual ones, with the drift east.
6. **07:00-08:00** Spalding's section in file up the re-entrant below today's cemetery.
7. **07:10** C/116 comes in unseen through grass-fire smoke at Dog White.
8. **07:30-07:50** Cota and Canham walk upright along the Dog White seawall.
9. **07:40-08:10** LCI(L)-91 burns; LCI-92 comes in through her smoke and explodes.
10. **07:50-08:30** The bangalore breach and "Rangers, lead the way" up the burning bluff.
11. **about 07:00-07:30** Capa's frames among the hedgehogs (low confidence on place and time).
12. **08:15** Taylor on the Easy Red shingle.
13. **08:30** The beach jams; craft circle offshore.
14. **09:50-11:00** Destroyers at the 3-fathom line, seen from the beach.
15. **11:30** WN65 falls to the halftrack and naval fire.
16. **12:23** *Texas* fires into the Vierville draw; Germans surrender.
17. **15:00-17:00** Engineers blow the D-1 wall.
18. **Evening** Traffic climbs E-1 past the wrecks.

---

## 7. Gaps worth closing next

The highest value would come from fetching OB ch. 3-4 and CCA ch. IX directly:
- the exact LCT, LCM and DUKW counts per wave;
- the gap-count sentence;
- Taylor's landing time;
- the 1/16 and 115th landing times;
- the 58th AFA and 7th FA losses.

Beyond those, the Omaha Beachhead map "Landings of first wave" and the 116th/16th after-action reports (NARA RG 407; the 29th Division combat interviews on DocsTeach) would let each boat section be placed individually.
