# American side (`ground.js`, `ground_parked.js`, `ground_defence.js`, `usair.js`, `usair_fighters.js`)

Two builder modules of the battle system (`export async function build(app, plan, kit)`, `export const ORDER`):

| module | ORDER | runs | adds to the plan |
|---|---|---|---|
| `ground.js` | 0 | **first** (before `fleetops`, `wave1`, `wave2`) | `plan.parked` (316 aircraft), `plan.claimParked`, 146 ground `AASite`s, 40 shell impacts on Honolulu, the sea incidents (33 shells / depth charges), `plan.ground` |
| `usair.js` | 4 | **last** (it reads the Japanese flights and `plan.wave2.handoff`) | 57 Flights (`us_*`, `civ_*`), air-to-air gun-fire windows, crash impacts and fires, `plan.usair` |

`battle/index.js` already runs `ground, fleetops, wave1, wave2, usair` in that order (`BUILDERS`); `ORDER` documents it.
Both modules tolerate the absence of every other builder, of the ships system (sea incidents are skipped) and of
`data/installations.json` (no parked aircraft then). Renderer-free; both run in node.

```
node tools/usair-data.mjs                                                   # re-bake data/usair.json (research usFlights + choreography tunables)
node --import ./tools/node-three.mjs tools/usair-check.mjs [--only ground,usair] [--dump FILE.json]   # tables + assertions (exit 1 on failure)
python3 tools/usa-plot.py FILE.json OUTDIR                                  # bases.png, base_<id>.png, tracks.png, harbor.png
```
Data: `data/ground.json` (hand-edited tunables: types, bases / groups / attacks, reserved slots, AA clusters, Honolulu, sea)
and `data/usair.json` (baked: do not edit by hand). Every record carries `basis` (`research` | `interpolated`) and, where the
research has one, `confidence`.

## Parked aircraft (`plan.parked`)

One record per aircraft that stood outdoors and did not fly: `{ id: 'pk_<base>_<type>_<nn>', type, base, pos: [x, y, z]
(wheels on the ground; y = terrain; 0 for a moored boat), heading, fate: { t, kind } | null, side, name, info }` with
`info = { model (true designation), standIn?, standInNote?, base, row (parking row id of data/installations.json),
rowIndex, group, span, length, tail, unitCode?, afloat?, by? (who claimed it) }`. `type` is always a model the aircraft
system can draw; `info.model` is the real type.

- **Where.** On the parking rows of `data/installations.json` (slot `i` of a row of `n`: `centre + axis * (i - (n - 1) / 2)
  * spacing`, the formula `wave1.js` uses, so the wave builder's row arithmetic finds the same aircraft). A slot in the
  water, inside a building footprint or fouling an aircraft already placed (true span and length, T-shaped footprint) is
  left empty and its aircraft counted as hangared. John Rodgers has no row in the installations data: nine light aircraft
  stand on one interpolated line.
- **How many.** `on hand = parked + hangared + flown` per base and type equals `research/airfields.json`
  (`bases[].aircraft[].count`); aircraft in hangars are not drawn (`plan.ground.hangared`), types without a parking position
  in the research are listed in `plan.ground.unplaced`.
- **Who flies.** `data/ground.json reserved` leaves 14 slots empty; `usair.js` parks its Flight there from 05:30 until
  take-off (`plan.ground.reserved[flightId] = { base, pos, heading, row, index }`).
- **Fates.** Per base and type the numbers destroyed and damaged equal the research (`bases[].losses`; the split of
  "all types" figures is interpolated and marked). Which aircraft: a smooth hash along each row picks runs of neighbours
  (rows burn in stretches, not as salt and pepper). When: each casualty belongs to one researched attack (weighted by
  `share`), to one of its `passes`, and is hit when that pass, travelling along `dir` at `speed`, reaches it, so a row
  lights up in sequence. `burned` (share `burnShare` of the destroyed; wreck 1 + a Fire) / `destroyed` (wreck 2) / `damaged`.
- **Fires.** One `Fire` (`fire_<parked id>`, kind `aircraft`) per burned aircraft from `fate.t + 1`: radius 0.3 x span
  (3.2 to 9 m), smoke 0.95, duration by type (fighters 15 to 25 min, bombers and flying boats 30 to 60 min, a moored PBY
  8 to 12 min), ramp 8 to 25 s. Mean duration 27 min.

### `plan.claimParked(near, radius, t, kind = 'burned', o = {})` → `[{ id, parked, pos, t, kind }]`
For the wave builders: "my bombs / guns hit what stands within `radius` of `near` at `t`". `near`: any `kit.pt` form;
`o.max` (nearest first), `o.by` (flight id, stored in `parked.info.by`), `o.base`, `o.spread` (s per m, default 0.004).
The researched totals are preserved: a planned casualty is re-timed to `t` (kind `burned` / `destroyed` as asked; a planned
`damaged` stays damaged); an aircraft planned to survive takes the place of the nearest unclaimed casualty of its base and
type (which then survives); when the quota of that base and type is spent nothing is claimed. The return value says what
was actually claimed - put effects only there. The first claim on an aircraft wins.

Writing `plan.parked[i].fate = { t, kind }` directly (what `wave1.js` does today) is accepted too: when the plan is frozen
(`plan.freeze` is wrapped on the plan instance by `ground.js`) `plan.ground.reconcile()` turns such writes into claims, removes
`w?_fire_*` aircraft fires lit under an aircraft that in the end does not burn, adds the Fires and publishes the table
`plan.ground.counts`. In the full plan 49 parked aircraft die at the first wave's own passes this way.

`plan.ground = { counts: [{ base, model, onHand, flown, parked, hangared, destroyed, damaged, outdoors: { destroyed, damaged,
burned }, research: { destroyed, damaged }, claimed }], hangared, unplaced, reserved, aa, honolulu, sea, notes, reconcile(),
footprint(x, z, heading, span, length), fouls(A, B) }`.

## Ground anti-aircraft fire, Honolulu, the sea

- **AASites** (`aa_<cluster>_<nn>`): 25 clusters, 146 sites (58 x .30, 48 x rifle, 32 x .50, 8 x 3-inch): John Finn's .50 on
  the Kaneohe apron (`aa_kaneohe_finn`, silent before 08:00), Kaneohe's .30s and rifles, Hickam's parade ground, the twelve
  .50s TSgt Hunt set in bomb craters (from 08:20, full in the second wave), hangar line and rifles, Fort Kamehameha (small
  arms, 3-inch late), Fort Weaver, Camp Malakole, Ewa (rifles, the SBD rear gun of Peters and Turner from 08:35, salvaged
  machine guns), Wheeler, the Schofield quadrangles (again at 10:44 to 10:46: Dains), Bellows (the O-47 rear guns), Ford
  Island's ramp, the Marine barracks, Navy Yard roofs, Sand Island. Each gun gets its own start offset and busyness (hash).
  All ground sites together: 0 rounds/s before 07:48, 4 at 07:55, 55 at 08:00, 186 at 08:10, 392 at 09:10, 8 at 10:00.
- **Honolulu**: 40 Impacts `hon_*` (`bomb_ground`, size 0.3, surface `ground` / `building`) between 08:10 and 10:30, four
  at the researched street corners (Nuuanu and Kukui, Judd Street, King and McCully with its block fire until noon,
  Washington Place), 36 scattered by hash inside the neighbourhoods the research names; 14 small building Fires.
- **Sea** (needs the ship entities): `ward_shot_1` (No. 1 gun, 06:45:00, over the conning tower), `ward_shot_2` (No. 3 gun,
  06:45:07, hit at the waterline 42 m off her starboard side), `ward_dc_1..4` (06:45:13 on), `ward_dc2_1..5` (07:05);
  `helm_shot_1..7` (08:20, at the reef 900 m off her starboard bow, no hits); `curtiss_sub_shot_1..6` (one hit),
  `medusa_sub_shot_1..5`, `monaghan_sub_shot_1..2`, two torpedo explosions ashore (`midget_ford_torpedo_1|2`),
  `monaghan_dc_1..2` (08:43:25). The ramming itself (08:43:05) is the ships system's `hit_monaghan_1`; Monaghan's bow is
  4.6 m from the modelled submarine at that moment. Places registered for the camera: `midget_ward`, `midget_ha19`,
  `midget_ford`. `plan.ground.sea = { ward: { tFirstShot, tHit, pos, depthCharges }, helm: {...}, monaghan: { tRam, pos, subTrack, ... } }`.

## American aircraft in the air (`usair.js`)

| flights | ids | what they do |
|---|---|---|
| 12 B-17 | `us_b17_<pilot>` | each from its first research waypoint to its landing: Hickam 8 (Barthelmess 08:10 and Swenson 08:13 straight in on the NNW runway, the rest on the east-west runway), Haleiwa 2, Bellows 1 (Richards, downwind, wrecked), Kahuku golf course 1. Swenson's is on fire from 08:12:05, lands, and becomes a broken wreck with a 45 min Fire |
| 18 SBD | `us_sbd_<side number>_<pilot>` | from Enterprise's launch position in a fan of search sectors to Barbers Point at the researched times; Vogt, Dickinson, McCarthy, Willis, Gonzalez shot down; Deacon ditches off Fort Kamehameha 08:33; Roberts lands at Hickam; Young, Teaff, Hopping at Ford Island; Gallaher, West, Hilton, Kroeger land at Ewa 08:50, take off again 09:03 and join Fogg, Dobson, Weber in the hold off Barbers Point, landing at Ford Island from 09:45; Patriarca to Kauai |
| 14 fighters | `us_p40_welch`, `us_p40_taylor`, `us_p36_sanders|rasmussen|thacker|sterling`, `us_p36_brown|rogers|webster|moore`, `us_p40_dains` + `us_p36_dains`, `us_p40_whiteman`, `us_p40_bishop` | parked on their reserved slots from 05:30; 17 sorties at the researched take-off times; see below |
| 7 PBY | `us_pby_14p1`, `us_pby_14p2`, `us_pby_14p3`, `us_pby_vp24_1..4` | 14-P-1 circles the midget, drops two depth bombs (`us_pby_14p1_depth_bomb_1|2`) along Ward's wake at 06:45:38; the others patrol |
| 6 civil | `civ_fort`, `civ_vitousek`, `civ_cub_1|2`, `civ_duncan`, `civ_gambo` | Cornelia Fort's near miss 07:53 and landing 07:58; the two rented Cubs shot down off the entrance 07:55 |

`plan.usair = { flights: [{ id, research, kind, type, takeoffs: [t], landings: [t], fate, landedAt }], byResearch, kills:
[{ by, victim, t, pos, credited, note }], firing: [{ by, target, t0, t1, kill }], meetings: [{ by, t0, t1, pos, radius, note }],
notBuilt, notes }`. Flight meta: `side 'us' | 'civ'`, `info.research` (id in research/airfields.json), `info.crew`,
`info.model`, `info.unitCode`, `tail`.

### Synchronisation with the Japanese flights
- **Kills** are flown from `plan.wave2.handoff` (`kind: 'kill'`): the American fighter is on a point 320 m behind the victim
  at `window[0]`, pursues it (`pursue`, range 170 m) and fires for the last 5 s before `t` (`gunFire` → `state(t).firing`,
  which the weapons system draws as tracers). In the full plan: Welch → `w2_kaga_dive_05` 09:21:22 (171 m astern) and
  `w2_akagi_dive_14` 09:32:52; Rasmussen → `w2_soryu_ftr_06` 09:23:18; Brown → `w2_soryu_dive_08` 09:39:52; Dains →
  `w2_hiryu_dive_17` 09:29:52 (unofficial). Sanders fires on `w2_soryu_ftr_04` (`damaged_by`, 09:19:10).
- **Losses to Zeros**: Sterling and Bishop fly 1.5 s ahead of the Zero the hand-off names, along that Zero's own path, so
  it is on their tail when its guns fire; Whiteman's take-off run is timed so that he lifts off where and when the
  strafer's burst arrives (09:07:47). Rasmussen is put in front of `w2_soryu_ftr_02` at 09:24.
- **No opponent in the plan**: the aircraft circles the researched place at the researched time, fires the researched
  bursts and the place is published in `plan.usair.meetings` (Welch and Taylor over Ewa 08:44:40 to 08:49:45 at 300 m,
  centre [-8868, 4484]; Taylor over Ewa 09:35; Moore and Webster off Kaena Point 09:39 to 09:41). A wave builder that
  sends dive bombers there at those times will be attacked automatically (`targets()` looks within 2.5 km).
- Without `wave2` everything falls back to the researched times and places.

## Check results (`tools/usair-check.mjs`, full plan, real terrain, ship entities) - all assertions pass
- Parked: 316 aircraft; per base and type `parked + hangared + flown = on hand` and destroyed / damaged equal the research:
  Wheeler 54 / 29, Hickam 19 / 15, Bellows 2 / 6, Ford Island 26 / 7, Kaneohe 27 / 6, Ewa 33 / 15 (incl. types without a
  parking position). 120 burned (91 Fires from this module, 29 from the first wave's own passes). No overlaps, none in the
  water except the four moored PBYs, none in a building; 7 stand up to 82 m outside an apron polygon.
- Flights: 57; every landing within 80 s of the research time and 885 m of the research field position (the seven SBDs the
  research lands "at 09:45" touch down 50 s apart until 09:50); B-17 and SBD totals as researched; four Army fighters lost.
- Kills: 5 of 5 hand-off kills have their attacker 130 to 175 m astern and firing. validate.js: no American aircraft under
  the terrain, no over-g / overspeed; warnings: 6 climb (wingmen joining), 3 slow, 2 crash_point, 1 too_fast.
- Performance: both modules add about 130 ms to the plan build; getters 1.1 microseconds per aircraft; at most 53 American
  flights active (08:28).

## Limitations / known issues
- No models exist for the P-26, O-47, B-24A, JRS-1, the Ewa utility types and the DC-3: 34 parked aircraft are stand-ins
  (`info.standIn`: 12 P-36 for P-26, 6 SB2U for O-47, 1 B-17D for the B-24A, 15 J2F), the DC-3 is not shown. All arriving
  B-17s are drawn with the B-17D model (the flight kit knows one `b17`); B-17Es are at least olive drab (`info.scheme`).
- Aircraft in hangars are counted, not drawn; their loss has no effect of its own (hangar fires belong to the wave /
  installations modules).
- Welch's and Taylor's first fight (08:45 over Ewa), the attackers of the SBDs (08:22 to 08:35) and of the B-17s have no
  Japanese counterpart in the present first-wave plan: the Americans fire at empty air there / fall without a visible attacker.
- Whiteman and Bishop follow the Zero passes of the second-wave builder: Bishop falls at 09:06:51, Whiteman at 09:08:01
  (research: Whiteman 09:06, then Bishop 09:08). Bishop comes down 2.8 km from the research estimate.
- The midget submarines are places, not models; Dickinson's and McCarthy's parachutes, Deacon's raft are not shown.
- Wingmen joining their leader after take-off climb faster than the type can (validate warnings).
- Evening of 7 December (the six F4Fs shot at over Ford Island at 21:00) and the Anzac Clipper are not built (`plan.usair.notBuilt`).

## Reconstruction notes (basis "interpolated" unless stated)
- Split of the "all types" damaged figures by type (Wheeler 20 / 6 / 3, Ford Island 4 / 2 / 1), of Ewa's 18 scout bombers
  (13 SBD, 5 SB2U), of Ford Island's 7 "other" destroyed (5 floatplanes, 2 utility), and all hangar shares.
- Which individual aircraft were hit, the number of passes per attack, their direction and the share of each attack.
- All AA site positions inside their field, gun counts per cluster and the activity curves between the researched times;
  Fort Weaver, Camp Malakole, the Marine barracks 3-inch guns, the Navy Yard roof guns and Sand Island are recalled, not in the dossiers.
- 36 of the 40 Honolulu impact points and all impact times except the McCully fire (09:15).
- Ward: seconds between the shots, gun positions in model space; Helm: 7 rounds and the point on the reef; the midget's track
  north-west of Ford Island before the ramming and the end points of its two torpedoes.
- B-17s: runway and direction at Hickam; research waypoint times moved 51 to 171 s earlier where they left no room for an
  approach; Richards's way back east along the south shore; Bostrom's way round Kaena Point (the research's 08:45 point lies
  on the Waianae range); Chaffin's circle west of the harbor; the Haleiwa let-down point.
- SBDs: the search-sector fan, the holding orbits off Barbers Point, Young's circle near Ewa, the 09:03 take-offs from Ewa,
  the landing order at Ford Island, the crash sites of Willis and Gonzalez.
- Fighters: Welch's climbing orbit off Waialua, all holding orbits before landing (plain south of Wheeler, Waialua Bay),
  Sanders's climbing orbit, the patrol orbits over Kahuku Point, Dains's way round Kahuku and his second sortie, the landings
  of Rogers, Webster and Moore, every burst that has no victim.
- PBY and civil routes between the researched points; John Rodgers's runway (heading 060).

## Integration round: Japanese attackers for the aircraft caught between the waves

`usair.js japaneseAttackers()` runs after every American flight is built. For each entry of `JP_ATTACKED` (the B-17s of Swenson, Richards, Thacker and
Bostrom; the SBDs of Teaff, Willis, McCarthy, Dickinson, Vogt and Gonzalez) it calls `plan.wave1.encounters.engage(victim, t)` with the time of the
damage event (the pass that sets the aircraft on fire) and a held-back first-wave fighter comes astern and fires as the hit happens. `plan.usair.attackers
= [{ victim, t, mode: 'crash' | 'damage', by, range, note }]`; the bursts are also in `plan.usair.firing`. All ten are served at about 160 m. Which
Japanese aircraft did it is interpolated. Welch and Taylor's first fight over Ewa finds real dive bombers (four of Shokaku's kept over Ewa until 08:50),
so those two `meetings` are gone; still without an opponent: Taylor at 09:35, Moore and Webster at 09:40. The arriving B-17Es are type `b17e`
(perf.js has the record; the aircraft system draws its B-17E model); flights of the C / D model keep type `b17`.
