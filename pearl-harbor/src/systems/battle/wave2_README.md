# Second wave (`wave2.js`, `wave2_level.js`, `wave2_dive.js`, `wave2_fighter.js`, `data/wave2.json`)

Builder module of the battle system: `export async function build(app, plan, kit)` (run by `battle/index.js` after
`fleetops` and `wave1`). It adds the 167 aircraft of the second attack wave to the plan as individual Flights, with
their ordnance, impacts, strafes, crash fires and the Shaw magazine explosion. Renderer-free; runs in node.

```
node --import ./tools/node-three.mjs tools/w2-data.mjs                      # re-bake data/wave2.json (research + ships hit timeline + tunables)
node --import ./tools/node-three.mjs tools/wave2-check.mjs [--all] [--wp] [--dump FILE] [--max N]   # tables + assertions (exit 1 on failure)
python3 tools/w2-plot.py FILE OUTDIR                                        # route.png, oahu.png, harbor.png, fields.png from the dump
node --import ./tools/node-three.mjs tools/plan-check.mjs --only wave2 --pre tools/w2-pre.mjs       # the kit's own audit
```

## What is built

| unit (group id) | carrier | aircraft | flight ids | task |
|---|---|---|---|---|
| `w2_level_zuikaku` | Zuikaku | 27 B5N2 | `w2_zuikaku_level_01..27` | Hickam: three nine-plane divisions 75 s apart, heading 319, 2,500 m, hits 09:00:00 / 09:01:15 / 09:02:30 |
| `w2_level_shokaku_kaneohe` | Shokaku | 18 B5N2 | `w2_shokaku_level_01..18` | NAS Kaneohe Bay: two divisions, heading 211, 08:56 and 08:59 (Hangar 1 burns out) |
| `w2_level_shokaku_ford` | Shokaku | 9 B5N2 | `w2_shokaku_level_19..27` | Ford Island beside Hangar 6, heading 323, 09:02:30 (most bombs in the water) |
| `w2_dive_soryu` (Egusa) | Soryu | 17 D3A1 | `w2_soryu_dive_01..17` | California (near misses), Navy Yard piers, Dry Dock One; 8 strafe Hickam and Ewa |
| `w2_dive_kaga` (Makino) | Kaga | 26 D3A1 | `w2_kaga_dive_01..26` | Nevada under way (5 hits), Battleship Row, Nevada aground, Helm; 7 strafe Wheeler |
| `w2_dive_hiryu` | Hiryu | 17 D3A1 | `w2_hiryu_dive_01..17` | Helena, Dobbin, Shaw / YFD-2, Pyro, Honolulu / St. Louis |
| `w2_dive_akagi` | Akagi | 18 D3A1 | `w2_akagi_dive_01..18` | Raleigh, Curtiss (crash on the crane + bomb), Tangier, destroyers in the west channel; 12 strafe Ewa |
| `w2_fighter_akagi` (Shindo) | Akagi | 9 A6M2 | `w2_akagi_ftr_01..09` | cover over the harbor, then Hickam |
| `w2_fighter_kaga` | Kaga | 9 A6M2 | `w2_kaga_ftr_01..09` | Hickam and the south end of Ford Island |
| `w2_fighter_soryu` (Iida) | Soryu | 9 A6M2 | `w2_soryu_ftr_01..09` | NAS Kaneohe Bay; Iida's crash; the fight with the P-36s over Kaneohe Bay |
| `w2_fighter_hiryu` | Hiryu | 8 A6M2 | `w2_hiryu_ftr_01..08` | one pass at Kaneohe, then Bellows; Nishikaichi to Niihau |

Every aircraft: deck park from 06:28, take-off from 07:15 (fighters first), form-up orbit beside its own carrier,
cruise in formation along the researched route (east of the first wave's, landfall east of Kahuku about 08:47,
deployment 08:40, attack order 08:54), its own attack, egress, rendezvous 20 nm north-west of Kaena Point, return
in formation, holding beside the carrier, recovery 11:13 to 11:57 (research window 11:15 to 12:15).

Flight meta: `side 'jp'`, `wave 2`, `role 'level_bomber' | 'dive_bomber' | 'fighter'`, `unit` = carrier id, `group`,
`tail` (research where known, else numbered: `info.tailBasis`), `name`, `info.crew`, `info.chutai`.

## `plan.wave2` (read by other builders, the director, the check)

```js
plan.wave2 = {
  counts: { aircraft, lost }, groups: [{ id, carrier, type, role, count, leaderId, timeShiftS, memberIds }],
  launch:   [{ carrier, aircraft, first, last, intervalS, onDeck, fleetops }],   recovery: [{ carrier, recovered, first, last }],
  jobs:     [{ group, flight, target, result, doc (ships hit id | null), t, pos, tLeave, tRelease, heading, dive: {...}, moving, basis, confidence }],  // 78 dive bombs
  level:    [{ group, chutai, flight, kind, t, pos, surface, building }],        // 288 bombs of the level bombers
  strafes:  [{ flight, group, target, what, t0, t1, from: [x, z], to: [x, z] }],
  losses:   [{ n (research number), flight, carrier, type, crew, tResearch, site, tFatal, tCrash, pos, surface, cause, how, by, siteBasis, confidence }],  // 20
  handoff:  [{ t, kind, victim, by, window: [t0, t1], pos, note }],              // encounters with American fighters (see below)
  damaged:  [{ flight, t, heavy }], undeliverable: [...], guides: [{ group, out: [Flight], back: Flight | null }], fleetops: bool, notes: [...]
}
```

### Hand-off to the US air module (`usair.js` runs after this module)
The American aircraft are not flown here. `plan.wave2.handoff` lists the Japanese side of each encounter; a US
flight can `pursue(plan.flightById.get(victim), ...)` inside `window` and fire at `t`:

| kind | meaning |
|---|---|
| `kill` | `victim` (a `w2_*` flight) receives its fatal hit at `t` from `by` (`us_p40_welch` 09:21:22 over Wheeler / Wahiawa and 09:32:52 off Barbers Point; `us_p36_brown` 09:39:52 off Kaena Point; Dains (unofficial) 09:29:52 at Kaaawa; Sanders's flight 09:23 over Kaneohe Bay, Atsumi) |
| `damaged_by` | Sanders hits Fujita's Zero (`w2_soryu_ftr_04`) at 09:19:10; it smokes and comes home |
| `shoots_down`, `damages`, `strafes_takeoff` | a `w2_*` fighter (`by`) fires in `window`: Sterling's P-36 (09:21:05), Rasmussen's P-36 (09:24:10, two Zeros), Bishop's P-40 off Bellows, Whiteman's P-40 on take-off (the times are those of this module's passes, about 09:06 to 09:08; research 09:05 / 09:06) |

If the US module wants other times it should move its own aircraft: the Japanese paths are fixed once this builder has run.

### Deck operations
`fleetops.js` (first-wave agent) is imported when present: `launchSequence(kit, carrier, items, { tStart: 07:15, interval:
data.launch.intervalByType, from, warmup })` spots and launches each deck load, `recover(kit, carrier, [b], { interval })`
books every landing in the shared queue (after `queueOf(plan, carrier)`, i.e. behind the first wave). Without it the module
spots with `formations.deckPark` and sequences its own landings (40 s apart). Without carrier entities (ships system absent)
the aircraft start airborne over the launch point and end holding at the recovery position.

## How it works
- **Guides.** Each unit (each nine-plane division of the level bombers) has a guide: a Flight path built with the kit
  but never added to the plan. Members hold `[right, up]` of their formation slot beside the guide and fly the `back`
  part as a time lag (`back / data.cruise.vRef`), so a deep column follows the track through turns. The guide of a
  level-bomber division flies the whole sortie, bomb run included; dive bombers and fighters have a guide out (ending in
  a holding orbit / the let-down point) and a guide back (rendezvous orbit, way home, holding beside the carrier).
- **Level bombing.** The guide's run is `levelBombRun({ release: false })` solved for the leader's first bomb on the aim
  point. Every aircraft drops on the leader's release (plus up to 0.35 s) from its own slot: 2 x 250 kg, or 1 x 250 kg and a
  stick of 6 x 60 kg at 0.3 s. Each impact is classified against the building footprints of `data/installations.json`
  (`surface: 'building'`, `kind: 'bomb_hit'`, `impact.building` = object id); the rest crater the ground or fall in the water.
- **Dive bombing.** 78 "jobs" in time order, one per aircraft (unit leader first): 27 are the ships system's documented
  hits / near misses of 08:55 to 09:25 (time and model-space point read live from `ships.hits`, so a retimed hit is followed),
  51 are unrecorded bombs placed around the same ships (`side / off / along`, water side chosen automatically). The aircraft
  leaves its unit's holding orbit at the latest moment that still makes the dive entry, then `diveBomb({ target, aim, tHit })`:
  the kit aims at where the ship entity is at the moment of impact (Nevada, Aylwin, Patterson and Helm are under way).
- **Losses.** `data.losses[]` carries the research record plus `how`: `pullout` (hit after release, falls ahead into water,
  or onto Curtiss's crane), `observe` (Makino circles after the first hit on Nevada and is shot down), `chase` (fighter kill
  at the researched place and time), `ground_fire`, `strafing`, `iida`, `fight`, `ditch`, `niihau`.
- **Damage.** `data.damaged.count` (65, research alternative figure for wave 2) survivors are marked with `damage()`:
  shares by type follow the research table; 30 % trail heavy smoke for some minutes, the rest a thin haze. Selection by hash.
- **Shaw.** `w2_shaw_magazine`: `magazine_explosion`, size 15, no ordnance, at the ships system's time (09:30:07); the
  ships system's own record is then deduplicated by `mergeShips`.

## `data/wave2.json` (tunables; every record has `basis` / `confidence`)
`launch` (t0, intervalByType, deck times, form-up orbit), `cruise` (vRef, columnGapS), `rendezvous`, `recovery` (intervalS,
patternS, holding orbit), `damaged`, `shawMagazine`, `groups[]` (research route / egress waypoints with `hold` flags,
`timeShiftS`, `chutaiDelayS`, `hold` orbit, tail codes, `known` crews), `level.runs[]` (tHit, heading, alt, aim, load),
`dive` (`defaults`, `angle`, `jobs` per unit, `post` programmes, `points`, `holds`, `undeliverable`, `crashOnCurtiss`),
`strafe` (lines per field: centre, bearing, length), `fighters` (first pass, passes, Bellows `pattern`, Iida, the fight),
`losses[]`. Edit `tools/w2-data.mjs` and re-bake; do not edit the JSON by hand.

## Check results (`tools/wave2-check.mjs`, wave 2 alone, real terrain and ship entities)
- Counts: 167 = 54 B5N2 + 78 D3A1 + 35 A6M2, per unit as researched. Take-offs 07:15:00 to 07:21:32; recovery 11:13:42 to 11:56:59; 147 recovered.
- Route: largest miss at a timed waypoint from the deployment point on 952 m; declared time shifts Kaga -180 s, Hiryu and Akagi +90 s.
- Documented hits: 28 of 32 delivered at 0.0 s / 0.0 m (6 on ships under way); 4 precede the wave (Medusa 08:35, Curtiss 08:40,
  Monaghan's ramming 08:43, California's bomb 08:45) and are left to the ships system.
- Level bombing: 288 bombs; Hickam 18 / 63 / 63 (43 on buildings), Kaneohe 63 / 63 (Hangar 1 x14), Ford Island 18 (13 in the water).
- Strafing: 256 passes (Hickam 84, Ewa 65, Kaneohe 52, Bellows 39 from 09:05 to 09:17, Ford Island 7, Wheeler 7 at 09:20 to 09:21).
- Losses: 20 (14 D3A1, 6 A6M2; by carrier as researched), every one within 120 s of the researched time (worst: Atsumi +98 s,
  Inanaga +92 s, the Ewa wreck +89 s, Iida +84 s) and at the researched site where one is known (Kaaawa 640 m, Atsumi 2.3 km).
- Koolau crossing: least clearance 2,141 m; lowest point of any survivor over Oahu 12 m (a strafing pass at Bellows).
- validatePlan: no underground / low / jump / over-g / gap errors; 5 proximity and 7 stall errors remain (below).
- Performance: build 0.5 to 0.7 s in node; getters 1.5 to 2.6 microseconds per aircraft; at most 82 bombs in the air (09:02:12).

## Limitations / known issues
- 5 pairs of aircraft come within half a wing span of each other on a 5 s sample (three pairs of Kaga dive bombers leaving the
  holding orbit together, one Akagi pair, one Zuikaku pair in the holding pattern) and 7 aircraft dip below the stall for
  seconds (3 while joining up after take-off: the kit's join flies slowly when the climb, not the distance, sets the time).
- The form-up is over each unit's own carrier, not at the research's common departure fix (the ships system's carriers steam up
  to 14 km apart), and the 08:00 / 08:20 cruise waypoints are untimed; from 08:40 the research times are met.
- The four aborts (Kaga, Soryu, Hiryu D3A1; Hiryu A6M2) are shown: flights `w2_<carrier>_<dive|ftr>_abort` (role `abort`, `wave: null`, `info.wave: 2`) are ranged at the after end of the deck load, run up, cut their engines (event `abort`) and are struck below nine minutes after the last take-off; listed in `plan.wave2.aborts`. Which aircraft and why is interpolated.
- Aircraft waiting for a strafing run or a landing turn circle in simple orbits; holding orbits of the four dive-bomber
  units overlap over the east side of the harbor at 3,500 m.
- Niihau lies outside the terrain rasters: Nishikaichi's Zero comes down on open sea level there (surface forced to 'ground').
- No clouds or smoke are taken into account (research: units circled waiting for gaps).
- Building fires other than Kaneohe Hangar 1 (`w2_fire_kaneohe_hangar_1`) are left to the installations / ground modules.

## Reconstruction notes (basis "interpolated" unless stated)
- Which unit attacked which ship is a model choice of the research (low confidence); this module follows it, but flies Kaga
  second in the dive-bomber stream (research: last) so that her aircraft deliver Nevada's first hits at the times of the ships
  timeline (09:00:14 to 09:04:00; the research's own text has them at 09:03 to 09:07). Makino is given the first hit.
- California's 250 kg hit is carried by the ships timeline at 08:45, before the wave arrived; the Soryu shotai at 09:00 scores
  near misses only. The conflict is between `research/us_ships.json` and `research/wave2.json` (which argues for about 09:00).
- The research names Dale for the destroyers dive-bombed in the west channel; the ships system has her outside the entrance by
  09:05, so Aylwin and Patterson (in the channel at 09:08) are the targets.
- Shaw receives a third bomb (port bridge wing, 09:12:09) from the research text; it is not in the ships timeline.
- Crash sites the research could not place (10 of 20) are put in the water ahead of the dive (channel off Hospital Point, beside
  Nevada, off Ford Island, the entrance channel, Mamala Bay), in the cane north of Ewa, or at sea (Ishii ditches at 10:28).
- Bomb loads per division, aim points, the bomb-run speed (138 kn), launch intervals, the deck spotting time, all holding orbits,
  the number of strafing passes per aircraft and the strafing lines are choices of this reconstruction.
- Bellows is strafed on about 215 deg (research model: 250) in a left-hand racetrack over the beach and Waimanalo Bay, and the
  transit from Kaneohe goes round the Mokapu Peninsula by sea, because hills stand north and west of the field.
- The fight over Kaneohe Bay is a melee of hard turns between random points in the researched volume; the Zeros do not react
  to the P-36s (which do not exist when this builder runs). Atsumi falls within 2.5 km of the researched point.
- Nishikaichi circles Niihau until the research's (uncertain) 14:00 landing time.
- Tail codes are numbered in sequence within the documented blocks except EII-301 (Shimazaki), BI-231 (Egusa), AI-102 (Shindo),
  BI-151 (Iida), BII-120 (Nishikaichi).

## Integration round

- Bellows: the hand-off now follows the researched order - the fourth Hiryu fighter's first pass down the runway catches Whiteman lifting off (09:05:18;
  research 09:05-09:06), the third, coming off its second pass two minutes later, chases Bishop out over the water (09:08:19; research 09:07-09:08).
- Guides join their holding orbits at the standard rate of turn (`orbit({ gentle: true })`); aircraft leaving a formation that flies on sink 36-66 m
  below their slot first (`exitDrop`). With the kit fixes this removes every stall and proximity error of the wave (validatePlan: 0 errors;
  wave2-check now asserts that).
- Strafing passes claim parked aircraft through `plan.claimParked` (ground builder); no fires of the wave's own on parked aircraft.
- Second-wave traps are booked behind the first wave's on each deck (`fleetops.queueOf`): 32-58 minutes between the waves, never two traps closer than 40 s
  (tools/plan-report.mjs section 6).
