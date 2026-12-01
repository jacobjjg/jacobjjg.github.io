# Omaha Beach, 6 June 1944: German defences, beach, tide and weather

Research dossier for the Blender documentary. The structured data is in `defences.json` in this folder. Where the two disagree, the JSON is authoritative for numbers. This file explains the reasoning behind them.

**Conventions**
- All times are **British Double Summer Time (BDST, UTC+2)**, the H-Hour clock. H-Hour at Omaha was **06:30**. German summer time was also UTC+2, so German and Allied clocks read the same.
- Coordinates are WGS84 decimal degrees (west is negative). A strongpoint (WN) spreads over 100–300 m, so each coordinate is an anchor point, not a footprint.
- Tide and beach heights are in metres above the **morning low water of 6 June 1944** (z = 0), not chart datum.
- Confidence levels:
  - **high**: a primary source, or several independent sources that agree.
  - **medium**: one good source.
  - **low**: an estimate, a single enthusiast source, or sources that conflict.

**Research limitation.** This environment's network policy blocked direct page fetches for dday-overlord.com and en.wikipedia.org. Data came from search-engine extracts of the cited pages, plus the compiler's knowledge of the standard works:
- Zaloga, *Omaha Beach 1944* and *D-Day Fortifications in Normandy*
- *Omaha Beachhead* (US Army, 1945; "OB" below)
- Harrison, *Cross-Channel Attack*
- Balkoski, *Omaha Beach*

None of the books was page-checked here. Check every item marked **low** against a georeferenced 1944 BIGOT defence-overprint map before final modelling.

---

## 1. The defensive system in one paragraph

Omaha was held by 15 *Widerstandsnester* (resistance nests). They are numbered **WN60 in the east (Colleville) to WN74 in the west (Vierville / Pointe de la Percée)** and are clustered around the five valleys ("draws") that were the only vehicle exits from the beach:

| Draw | Location | Strongpoints |
|---|---|---|
| D-1 | Vierville | WN71, 72, 73 |
| D-3 | Les Moulins | WN66, 67, 68, 69 |
| E-1 | Le Ruquet | WN64, 65 |
| E-3 | Colleville | WN61, 62, 63 |
| F-1 | Cabourg | WN60 |

Guns sat in **flanking casemates** (H667, H669, H677). Each casemate's embrasure faced *along* the beach, and a thick wing wall faced the sea. That made the guns hard for ships to hit, and let them sweep the tidal flat sideways. The **two 88 mm Pak 43/41s** were placed at each end of the main beach, in H677 casemates at WN72 (Vierville) and WN61 (Colleville). Between them they could cover the whole beach in crossfire.

Mortars and machine guns in **Tobruks (Ringstände)** covered the shingle and the obstacle belt. Some Tobruks carried Renault R35 tank turrets. Rocket frames at WN67 and the 10.5 cm and 15 cm howitzers of the 352nd Artillery Regiment, 4–6 km inland, were pre-registered on the beach. Observers in the WNs, such as Frerking's party at WN62, directed their fire.

**Sector totals (medium; usually attributed to Zaloga or the US post-battle survey):**
- 8 concrete bunkers with guns of 75 mm or larger
- 35 pillboxes
- 18 anti-tank guns
- 6 mortar pits
- 35 rocket launchers
- 85 machine-gun nests
- 6 tank-turret positions

**Garrison.** Companies of **Grenadier-Regiment 726** (716th Infantry Division) manned most WNs. For example, 3./726 held WN60–64 at Colleville, and 11./726 is cited for WN71–73 at Vierville. Since March 1944 these companies had been under the **352nd Infantry Division**. Its **GR 916** (Oberst Ernst Goth, HQ Trévières) held the sector, and its II. Bataillon was interleaved in and behind the WNs.

Allied intelligence had mapped the WN layout and the obstacles well. It still believed the 352nd Division was in reserve near St-Lô (medium).

---

## 2. Strongpoints (east to west)

Coordinate confidence is shown as H, M or L. Weapon counts are quoted from the sources. Machine-gun counts per WN were **not found** in any reliable source, so the JSON gives low-confidence estimates.

| WN | Lat, Lon | Conf. | Draw / sectors | Main weapons | Bunkers | Garrison |
|---|---|---|---|---|---|---|
| **60** | 49.3566, −0.8311 | M | F-1 east headland; Fox Red, Fox Green | 2× 7.5 cm FK 235(b) (open; one source says one gun), 2 cm Flak, 2× 5 cm mortar in Tobruks, R35 turret Tobruk, flamethrowers | Field works, Tobruks | ~40 (28–40), 3./726 |
| **61** | 49.3600, −0.8425 | L | E-3 east, beach level; Fox Green, Easy Red | **8.8 cm Pak 43/41 in H677 firing west**, 2× 5 cm KwK L/42, 5 cm mortar Tobruk, R35 turret Tobruk, 2 MG/flamethrower Tobruks | H677, 1–3 Tobruks | ~12 (McManus) |
| **62** | 49.3600, −0.8475 | H | E-3 west shoulder; Easy Red east, Fox Green | 2× 7.5 cm (FK 235(b), or Czech 76.5 mm FK 17(t)) in 2× H669 (R612 per TracesOfWar), 5 cm KwK in H667, 5 cm and 8 cm mortars (Vf 69), MG 42 (Severloh), MG 34s, 2 old water-cooled MGs, flamethrowers | 2× H669, H667, Tobruks, observation bunker | 25–31 infantry (3./726) + 13 observers (1./AR 352) |
| **63** | 49.3490, −0.8430 | L | Colleville village | Command post only | Underground CP | CP staff (Lt Bauch; Maj. Lohmann cited) |
| **64** | 49.3648, −0.8600 | L | E-1 east, bluff top; Easy Red | 1× 76.2 mm gun (unfinished R612), 2× 8 cm mortars, 2 cm Flak | R612 (unfinished), Tobruks | ~20–30 (estimate) |
| **65** | 49.3662, −0.8637 | M (lon) | E-1 mouth, west side; Easy Red | 5 cm KwK in **H667 firing east**, second 5 cm gun, 3.7 cm Pak 36, 7.5 cm up the draw, 2 mortars | H667, Tobruks | ~25–35 (estimate) |
| **66** | 49.3702, −0.8770 | L | D-3 east; Easy Green, Dog Red | 2× 5 cm (one in an unfinished casemate), mortars, MGs | Unfinished casemate, Tobruks | Estimate |
| **67** | 49.3640, −0.8740 | L | Inland behind D-3 | **23–40 rocket frames (28/32 cm), wooden** | One concrete structure | ? |
| **68** | 49.3713, −0.8828 | L | D-3 west; Dog Red, Easy Green | 5 cm KwK, 4.7 cm Pak 181(f), 2× R35 turret Tobruks (+ a Pz IV-type turret per JVL) | Tobruks | Estimate ~30 |
| **69** | 49.3645, −0.8815 | L | Head of D-3 | 2 cm Flak, 2 field guns; rockets placed here by some sources | No concrete | ? |
| **70** | 49.3733, −0.8905 | L | Bluff above Hamel-au-Prêtre; Dog White, Dog Red | 8 cm FK 17(t) (76.5 mm), 2 cm Flak, 2× 8 cm mortars | Tobruks, shelters | ~30 |
| **71** | 49.3775, −0.8985 | L | D-1 east, high; Dog Green, Dog White | 2× 8 cm mortars, s.MG 34 Tobruks, 5 cm KwK double-embrasure casemate (attribution disputed with WN72) | Tobruks | 20–25, 11./726 |
| **72** | 49.3791, −0.9028 | H | D-1 mouth; Dog Green to Easy | **8.8 cm Pak 43/41 in H677 firing east** (under the National Guard Monument), 5 cm KwK double-embrasure casemate, 7.5 cm gun, R35 Tobruk, SK MG casemate, flamethrowers; **~100 ft concrete anti-tank wall across the D-1 road** | H677, double-embrasure, SK, Tobruks | Estimate 30–40, 11./726 |
| **73** | 49.3805, −0.9072 | L | D-1 west, high; Dog Green, Charlie | 7.5 cm (FK 231(f), Pak 97/38 or French 75, depending on source) in a bluff casemate, 2× 8 cm mortars | Casemate, Tobruks | Estimate ~30, 11./726 |
| **74** | 49.3840, −0.9230 | L (±1 km) | Western cliffs ("Le Bec"); Charlie, Dog Green | 2× 8 cm FK 17(t) (76.5 mm) in dug-in, roofed emplacements, MGs | Field emplacements, unfinished casemate | ? |
| **75 / StP 74a** | 49.3870, −0.9370 | L | Pointe de la Percée | Radar (Freya, 2× Würzburg-Riese, Seetakt reported), light Flak, MGs | — | Luftwaffe |

**Notes on the key positions**

- **WN62.** This is the best-documented position and the cinematic anchor of the eastern half. It climbs the bluff from just above the beach road to the crest, about 40–50 m up. The two H669 gun casemates sit low on the slope. The artillery observation bunker and MG positions sit higher.
  - **Gefreiter Heinrich Severloh** (1./AR 352) manned an **MG 42**, some accounts say an MG 34, beside **Oblt./Lt. Bernhard Frerking**'s observation bunker. Frerking directed the 4× 10.5 cm leFH 18 of 1./AR 352 at Houtteville.
  - Severloh claimed about 12,000 MG rounds (some versions say 13,500) and about 400 rifle rounds by about 15:00. **His casualty claims are regarded by historians as implausible.** Use him as a character, not a statistic.
  - **Franz Gockel** (3./726), aged 18, was an MG gunner here and was wounded in the hand.
  - The garrison abandoned WN62 at about 15:00–15:30. Frerking was killed during the withdrawal.
  - The 5th Engineer Special Brigade memorial now stands on the lower casemate, and the 1st Infantry Division monument at the top (49.3592, −0.8482).
- **WN61.** Its 88 mm gun was knocked out within about 30 minutes of H-Hour by one or two Sherman DD tanks of the 741st Tank Battalion. S/Sgt Raymond Strojny (16th Infantry) largely neutralised the rest of the position (McManus). The H677 casemate is now part of a private house.
- **WN72.** The best-built position. The 88 mm under the National Guard Monument fired east along the whole beach. Sources differ on whether the gun there today is original. The D-1 anti-tank wall was blown by engineers at about 17:00.
- **WN65.** It held out until about 10:30–11:30, after which E-1 became the main US exit. The H667 casemate survives and carries the 467th AAA Battalion plaque.
- **WN60.** Taken in the morning by 3rd Battalion, 16th Infantry, climbing the cliffs on its eastern flank.
- **WN64.** Taken from the rear by Lt John Spalding's section of E Company, 16th Infantry.

**Inland support**
- 1./AR 352: 4× 10.5 cm, north of Houtteville, about 5 km south of WN62.
- I./AR 352 HQ: Château d'Étreham (Maj. Werner Pluskat), with a battery northwest of Formigny.
- II. and III./AR 352: near St-Clément and La Noé.
- IV./AR 352: 15 cm sFH 18.
- The WN67 rockets.

The flanking batteries at Longues, Maisy and Pointe du Hoc are out of scope.

### Bunker types (for modelling)

| Type | Purpose | Notes |
|---|---|---|
| **H667** | Flanking casemate for a 5 cm KwK on a pedestal mount | 2 m walls and roof (Baustärke A); footprint about 8 × 7 m (low) |
| **H669** | Flanking casemate for a light field gun (7.5 / 7.65 cm) | Footprint about 9 × 9 m (low) |
| **H677** | Flanking casemate for an 8.8 cm Pak 43/41 | Footprint about 11 × 10 m (low); wide embrasure facing along the beach, seaward wing wall |
| **R612** | Gun casemate for an infantry or field gun | Footprint about 9 × 8 m (low) |
| **Tobruk / Ringstand** | Small sunken pit with a round opening of 0.8–1.2 m | Vf 58c (MG), Vf 61a (5 cm mortar), Vf 69 (8 cm mortar); some carry an R35 tank turret on the ring |

---

## 3. Fields of fire

| From | Fire | Covers | Conf. |
|---|---|---|---|
| WN72 88 mm (H677) | Enfilade **east** along the whole western half, reaching Easy | Dog Green, Dog White, Dog Red, Easy Green | high |
| WN61 88 mm (H677) | Enfilade **west** (silenced early) | Fox Green, Easy Red | high |
| WN73 7.5 cm; WN74 2× 76.5 mm | Enfilade **east** from the western cliffs | Charlie, Dog Green, D-1 mouth | medium (WN73), low (WN74) |
| WN71 mortars and MGs | Plunging fire | Dog Green, Dog White | medium |
| WN70 | Frontal and oblique fire (largely blinded by grass-fire smoke during the first waves) | Dog White, Dog Red | medium |
| WN66 / WN68 | Crossfire into the D-3 mouth | Dog Red, Easy Green | medium |
| WN67 rockets | Area fire | Les Moulins to E-1 | medium |
| WN65 5 cm (H667) | Enfilade **east** | Easy Red | medium |
| WN64 | Plunging fire | E-1, Easy Red | low |
| WN62 | Flanking 7.5 cm, plunging MG fire (Severloh) | Easy Red east half, Fox Green, E-3 | medium |
| WN60 | Enfilade **west** from the eastern headland | Fox Red, Fox Green, F-1 | medium |
| 352nd artillery and all WN mortars | Pre-registered on obstacles, shingle and draws | Whole beach | medium |

The embrasure directions of the WN62 H669s were **not verified**. Check site photographs before orienting the models.

---

## 4. The beach

### Layout along the shore

From west to east the beach runs:
- Pointe de la Percée cliffs, about 30 m high
- **Charlie**
- **Dog Green**, containing the D-1 Vierville draw
- **Dog White**, with Hamel-au-Prêtre
- **Dog Red**
- D-3 Les Moulins draw (the Les Braves sculpture is at 49.3711, −0.8795)
- **Easy Green**
- **Easy Red**, the longest sector, with the E-1 draw in it
- E-3, with WN62 on its west shoulder
- **Fox Green**
- F-1
- **Fox Red**
- WN60 headland

The beach is about 7,000 yd (6.4 km) from end to end and about 5.6 km from D-1 to F-1. The JSON gives approximate longitude ranges for each sector and a high-water polyline, both **low** confidence. Replace the polyline with an IGN or OSM coastline for the terrain mesh.

### Cross-section, sea to bluff (Omaha Beachhead unless noted)

1. **Tidal flat.** Firm sand, on average **about 300 yd (≈275 m)** from the low-water mark to the shingle. Some sources say 300–400 yd.
   - It is gently sloping, about 1:50 on average (low). It is flatter low down and steeper near the top.
   - **Sandbars and runnels** run parallel to the shore near the low-water line. Craft grounded on the bars, and troops stepped into runnels deep enough to drown in.
   - There was **no cover** on the flat. The air bombardment fell inland, so **the beach was not cratered**.
2. **Shingle bank.** Up to **about 8 ft (2.4 m)** high at the high-water mark and up to **15 yd** wide. The stones average **about 3 in (7–8 cm)**. It was impassable to vehicles, and no gaps had been opened by 08:00. One popular source says it was only about 3 ft high, so treat 8 ft as the maximum.
3. **Western third (Vierville to Les Moulins).**
   - The shingle piles against a **sea wall 4–12 ft (1.2–3.7 m)** high. The wall is **stone masonry** at the Vierville end and **wooden** (timber bulkhead or breakwater) farther east.
   - Behind it runs the **paved beach road**, with seaside **villas**: Hamel-au-Prêtre and Les Moulins. The Germans demolished many of them for fields of fire and fortified others.
   - Concertina wire ran along the wall top.
4. **Eastern two-thirds.**
   - The shingle lies against a **low sand embankment or dune line**.
   - Behind it is a flat of sand and **marshy ground**, up to about 200 yd wide (medium).
   - **Anti-tank ditches** cross the entrances to the draws: E-1, E-3, and between WN66 and WN68 at D-3. There was wire, and there were **minefields**.
5. **Bluffs.**
   - **100–170 ft (30–52 m)** high.
   - Steep at Vierville. More gradual and broken on Easy Red, with patches of brush.
   - Covered in rough grass and scrub, not woodland.
   - Gorse, bracken and bramble are plausible, but **no 1944 source names the species** (low).
   - The draws are partly wooded, with houses in D-1 and D-3.
   - Mines lay on the slopes, paths and draws, mixed with dummy fields marked with signs. Wire ran along the crests.

---

## 5. Beach obstacles

Omaha Beachhead (the primary source) describes the bands from seaward to shore as follows. Distances are measured from the high-water line or shingle.

| Band | Type | Distance | Count / spacing | Size | Mines | Conf. |
|---|---|---|---|---|---|---|
| 1 | **Element C** (Cointet "Belgian gates") | **~250 yd** (Wikipedia: 250 m) | ~200 on Omaha (Wiki/Zaloga); grouped, mean about 1 per 30 m (low) | About 3 m wide, 2.3–3 m high, braced 3–4 m rearward, on rollers, ~1.3 t | Waterproofed Teller mines lashed to the uprights | high / medium |
| 2 | **Wooden stakes**, angled seaward | ~30 m shoreward of band 1 (~217 yd) | Described as a continuous line; spacing about 3–5 m (low) | Logs 20–30 cm across, projecting 1.5–3 m | About every third post carries a Teller mine | medium |
| 3 | **Log ramps** (sloping up toward the shore on a prop) | Another ~30 m shoreward (~184 yd) | ~450 (low) | Ramp 4–6 m long, raised end 1.5–2.5 m (low) | Teller mine at the high end | medium |
| 4 | **Hedgehogs** (three or more steel rails) | **~130 yd** (OB); 150 m (Wiki) | Continuous line; spacing 5–10 m (low) | **~5.5 ft (1.7 m)** high | Generally unmined | high / medium |

- **The belts were not continuous or uniform.** They were densest in front of the draws, some sectors had only one or two bands, and more were being added in May 1944.
- **Britannica disagrees with OB.** Its cross-section shows posts and hedgehogs at the low-water line, seaward of the gates. This dossier follows OB.
- The engineers planned **16 gaps of about 50 yd**. Only about 5–6 were complete, plus a few partial ones, before the tide covered the belt (medium). In most of the scene, obstacles stand intact all morning.

**Flooding of the belt (model, medium).** The model combines the tide curve in section 6 with a linear beach. It agrees with two OB statements: the tide was "flowing into the obstacle belt by 0700, through it an hour later", and the planners expected 30–40 minutes of dry landing.

| Band | Water reaches base | Fully submerged |
|---|---|---|
| Element C | ~06:40 | ~08:15 |
| Stakes | ~07:05 | ~08:15 |
| Log ramps | ~07:25 | ~08:55 |
| Hedgehogs (164 yd) | ~07:40 | ~08:40 |
| Hedgehogs (130 yd) | ~08:00 | ~09:05 |

**At 06:30** every band was dry. The water's edge lay about 260 yd from the shingle, 10–30 yd seaward of the Element C line. Allow ±15 minutes of variation along the beach.

---

## 6. Tide, sea and current

**Tide timing**
- **Low water: 05:23** (Olson et al., *Sky & Telescope*, a computed reconstruction) or **05:25** (OB). High confidence.
- **High water: 10:12** (Olson) versus **"first high water 1100"** (OB). Medium confidence. Normandy flood tides are asymmetric: fast in mid-flood, with a long stand near high water.
- **Range: about 5.5 m (18 ft)**, close to spring tides; the moon was full on 6 June.

**Rate of rise**
- **2.4 ft between 06:30 and 07:00** (Olson).
- About **1 ft per 10 minutes (≈1.8 m/h)** in mid-flood.
- OB says the water rose **8 ft between 07:00 and 08:00**. The cosine model gives only about 5.7 ft. A slightly steeper mid-flood, up to about 2.4 m/h, is defensible for animation.

**At H-Hour** the water stood about 0.7 m above low water and was rising about 1.2 m/h.

**Model tide curve.** h = 2.75·(1 − cos(π·(t − 05:23)/289 min)) m. The full 10-minute table is in the JSON.

| Time | Height above LW | Waterline from shingle |
|---|---|---|
| 05:23 | 0.0 m | ~300 yd |
| 06:00 | 0.2 m (0.7 ft) | 288 yd |
| **06:30** | **0.7 m (2.3 ft)** | **262 yd** |
| 07:00 | 1.4 m (4.6 ft) | 224 yd |
| 07:30 | 2.2 m (7.3 ft) | 178 yd |
| 08:00 | 3.1 m (10.2 ft) | 130 yd |
| 08:30 | 4.0 m (13.0 ft) | 83 yd |
| 09:00 | 4.7 m (15.4 ft) | 44 yd |
| 09:30 | 5.2 m (17.1 ft) | 15 yd |
| 10:12 | 5.5 m (18 ft) | at the shingle |

At high water the sea reached the shingle and the sea wall, leaving only a few yards of beach.

**Current.** The flood stream set **east** along the beach, at up to **about 2.7 knots** roughly 5 miles offshore. The NW wind strengthened it. Almost all craft landed **east** of their targets. The destroyer *Satterlee* had to steer 20–30° up-current to hold station. High confidence.

**Sea state.**
- Wind **NW, 10–18 kt** (Force 4, locally 5).
- Waves averaged **3–4 ft** in the transport area about 11 miles offshore, with occasional 6 ft. The sea was short and choppy.
- Moderate surf on the beach, estimated at 3–4 ft (medium).

---

## 7. Weather, light, smoke

**Weather**
- **Visibility:** about 10 miles (OB); another account gives 8 miles. Reduced locally by smoke along the bluffs.
- **Cloud:** partial to heavy **overcast**. The B-24s bombed through cloud on H2X radar with a deliberate safety delay, so their bombs fell up to about 3 miles inland. **Beach and bluffs were left essentially unbombed** (high).
- **Cloud base: not found in any source.** Best estimate is broken-to-overcast stratocumulus at about 1,500–4,000 ft, breaking later in the morning (low).
- **Temperature:** about 10–13 °C air and about 13–14 °C sea (low; climatology estimate).

**Light** (computed with the NOAA solar algorithm for 49.37° N, 0.87° W, and checked against *Sky & Telescope*)

| Event | BDST |
|---|---|
| Nautical dawn | 04:17 |
| Civil dawn | 05:17 |
| Naval bombardment | 05:50–06:25 |
| **Sunrise** | **05:58 ±2 min** (computed 05:59–06:00 at sea level; S&T 05:57) |
| Moonset (full moon, 99%) | 06:02, WSW |
| **H-Hour sun** | **altitude 3.3°, azimuth 58° (ENE)** |
| 08:00 | 16.7°, az 74° |
| 10:00 | 36°, az 97° |
| 12:00 | 54°, az 127° |

The morning light was grey, flat and low in contrast under the overcast. The beach faces NNW, so seen from the sea the faces of the bluffs and bunkers were in shade. The sun rose over the land to the east, to the left of a German gunner looking out to sea.

**Smoke and dust**
- **Grass and brush fires** on the bluffs, apparently started by naval shells and rocket craft, covered several hundred yards of bluff **west of Les Moulins**: Dog Red and Dog White, around WN70. The smoke spoiled German aim there but also hid landmarks from the coxswains (high).
- With a NW wind the smoke would have drifted southeast, inland and along the bluffs (low; inference).
- Rocket-craft salvos fell largely short, into the surf and the tidal flat.
- From about 07:00, burning craft and vehicles on the flat gave off black oil smoke.

---

## 8. The five most uncertain points

1. **Coordinates** of WN61, WN64, WN66–71, WN73, WN74 and the Pointe de la Percée radar are estimates from draw geography, accurate to about 100–300 m (WN74 to about 1 km). Well-anchored positions: WN60, WN62, WN72 (the H677) and the longitude of WN65.
2. **Machine-gun counts per WN** (MG 34 versus MG 42): no per-strongpoint inventory was found. Only the sector total of about 85 MG nests is sourced.
3. **Gun types at WN60, 62, 64 and 73** conflict between sources: Belgian FK 235(b) 75 mm, Czech FK 17(t) 76.5 mm, or French 75. So do the H669/R612 identification at WN62 and whether the 5 cm double-embrasure casemate belongs to WN71 or WN72.
4. **High-water time and peak rate of rise:** 10:12 versus 11:00, and 5.7 versus 8 ft per hour between 07:00 and 08:00. This changes when the obstacles drown by about 15–30 minutes.
5. **Obstacle spacing and counts per band.** Only about 200 Element C and about 450 ramps are quoted, and there is a Britannica/OB disagreement over the order of the bands. The cloud base and surf height at 06:30 are also unsourced.

---

## 9. Sources

- *Omaha Beachhead (6 June–13 June 1944)*, American Forces in Action, US Army Historical Division, 1945. Ch. 2–3: <https://www.ibiblio.org/hyperwar/USA/USA-A-Omaha/USA-A-Omaha-2.html>, <https://www.history.army.mil/books/wwii/100-11/ch3.htm>
- Zaloga, *Omaha Beach 1944* (Osprey Campaign 100) and *D-Day Fortifications in Normandy* (Osprey Fortress 37). Not page-checked.
- Balkoski, *Omaha Beach* (2004). Weather excerpt.
- D. Olson et al., "Astronomy and D-Day", *Sky & Telescope*: <https://skyandtelescope.org/astronomy-news/astronomy-d-day-sun-moon-tides/>
- tide-and-time.uk, "Tidal predictions for the D-Day landings"; B. Parker, *Physics Today* (2011)
- dday-overlord.com strongpoint pages Wn 60–75: <https://www.dday-overlord.com/en/d-day/atlantic-wall/strongpoints>
- J. C. McManus, "The Taking of WN61": <https://www.nationalww2museum.org/war/articles/wn61-omaha-beach-fox-green-sector>
- Jewish Virtual Library, "Map of German Defenses at Omaha Beach": <https://www.jewishvirtuallibrary.org/map-of-german-defenses-at-omaha-beach>
- TracesOfWar.com WN entries; atlantikwall.co.uk; normandywarguide.com; hmdb.org markers; worldwar2-sof.com
- Wikipedia, "Heinrich Severloh" and "Omaha Beach"; Warfare History Network articles; Naval History and Heritage Command, "D-Day: Omaha Beach"; Britannica, "Omaha Beach typical cross-section"
