# Battle system (`id: "battle"`)

Builds the battle plan (ARCHITECTURE section 7) once at init, registers its entities and publishes it as `app.plan`.
Everything in this directory is renderer-free and runs in node (`tools/plan-check.mjs`, `tools/wave1-check.mjs`, `tools/wave2-check.mjs`).

```
index.js            system + buildPlan(app, { mode, strict }); runs the builders, merges the ships' hits / fires / AA sites, freezes the plan
plan.js             BattlePlan: records, validation on add, time queries
flightkit.js        FlightKit / FlightBuilder core: cursor, connector, routes, orbits, formation flying, deck and runway operations
flightkit_attack.js torpedoRun, diveBomb, levelBombRun, dropOrdnance, strafePass, racetrack, pursue, jink, crash, ditch
flightkit_flight.js Flight (pure functions of sim time) and its segments: PathSeg, AttachSeg, FollowSeg, TrailSeg
flightkit_path.js   KnotPath, Planar (lines + arcs), Dubins connector, speed profiles
flightkit_check.js  per-flight envelope audit (speed, stall, g, climb, clearance)     validate.js  whole-plan audit
formations.js       slot generators (vic, chutai, arrowhead, columns, echelon, deck park, flight line)
ordnance.js         torpedo / bomb / shell / depth-charge models, release solvers        perf.js   aircraft performance table
fleetops.js         carrier deck operations shared by both waves + the two cruiser scouts          (builder)
wave1.js, wave1_attacks.js   the first wave (data/wave1.json)                                     (builder)
wave2*.js           the second wave - see wave2_README.md                                          (builder)
demo.js             compact demonstration plan (no builders present, or ?battle=demo)
summary.js          tables worked out once from the finished plan: plan.losses, plan.aaTimeline, plan.hitsReport
usair*.js, ground*.js   the American side in the air and on the ground - see usair_README.md
```
Tools: `tools/plan-check.mjs` (validate.js on the whole plan; registers the fleet and the installations' places itself), `tools/plan-report.mjs`
(the morning in one table, with hard checks; `--dump f.json` + `python3 tools/plan-plot.py f.json outdir` draws every track over the rasters),
`tools/wave1-check.mjs`, `tools/wave2-check.mjs`, `tools/usair-check.mjs`.

## Builders

`buildPlan` imports, in this order, whichever of `ground.js`, `fleetops.js`, `wave1.js`, `wave2.js`, `usair.js` exist; each exports
`async function build(app, plan, kit)`. `ground.js` (American side) is expected to fill `plan.parked` first so that the waves can mark
what they destroy. `?battle=wave1,usair` restricts the build, `?battle=demo` forces the demo, `?battle=none` gives an empty plan.
A builder that throws is reported in `plan.problems` (`code: 'builder'`) and the others still run. Events: `plan-ready` (the plan).
Note: a missing builder module shows as a 404 in the browser console (the existence probe); it is harmless.

## The plan (`app.plan`)

`flights[]`, `flightById`, `groups` (Map), `parked[]`, `ordnance[]`, `ordnanceById`, `impacts[]` (sorted), `fires[]`, `strafes[]`, `aa[]`,
`problems[]`, `sources[]`, `t0`, `t1`, `wind` (one constant Vector3 for the whole plan).
Add (before `freeze()`): `addGroup({ id, name, side, wave, role, unit, leaderId, info })`, `addFlight(f)` (done by `FlightBuilder.build()`),
`addParked({ id, type, base, pos, heading, fate, side })`, `addOrdnance(o)`, `addImpact({ id?, t, kind, pos, local?, targetId, surface, size, ordnanceId?, by?, note })`,
`addFire({ id, kind, attach | pos, local, t0, t1, radius, smoke, plume, intensity: [[t, 0..1]] })`, `addStrafe`, `addAASite`, `nextId(prefix)`.
Query: `impactsBetween(t0, t1)`, `firesActive(t)`, `fireIntensity(fire, t)`, `aaActivity(site, t)`, `activeFlights(t)`, `ordnanceActive(t)`,
`strafesActive(t)`, `flightsOfGroup(id)`, `nearestFlights(pos, t, n, side)`.
A `magazine_explosion` Impact may carry the `ordnanceId` of the bomb that caused it without being co-located with it (validate.js allows that link).

### The plan as one whole (what `buildPlan` does after the builders)

1. `plan.wave1.encounters.finish()` flies home the first-wave fighters that were held back for the American aircraft (below).
2. The ships system's lists are merged: fires and AA sites as they are; a hit record becomes an Impact only when the plan does not already
   deliver it. Not merged: a hit matched by a weapon of the plan (same ship, 25 s, 45 m - Impact or dud ordnance); a `crash` record where an
   aircraft of the plan falls within 50 s and 350 m of the ship (`hit_nevada_1`, `hit_avocet_1`, `hit_curtiss_2`: the aircraft's own crash
   Impact stands where it came down); a `magazine` record that is the blast of a bigger explosion on a neighbour within 180 m at the same
   moment (`hit_vestal_3` beside `hit_arizona_4`: one explosion at 08:06:07, `plan.mergeNotes`). A `crash` record on a ship under way with no
   aircraft falling there becomes Impact kind **`ramming`** (`hit_monaghan_1`; new kind, size 0.4 - no explosion, no aircraft).
3. `freeze()` (the ground builder reconciles parked aircraft and lights their fires here), entities registered.
4. `summary.js`:
   - `plan.losses` - every aircraft that did not come back, both sides, in time order: `{ n, flight, side, wave, unit, type, tail, name, kind, t, tHit, pos,
     site, cause, by: 'aa' | 'fighter' | 'ground_fire' | 'friendly_fire' | 'accident' | 'fuel' | 'unknown', byId, aaSites: [up to three AA sites firing within
     reach at tHit], basis, confidence }`. Japanese: 9 first wave + 20 second wave = 29 (checked by plan-report).
   - `plan.aaTimeline` - `{ t0, dt: 30, calibers, rows: [[rounds per second by caliber] ...], sites: [sites firing] }`, 07:45-10:15.
   - `plan.hitsReport` - the ships system's 72 hit records against the plan: `{ id, t, kind, target, delivered, by, ordnanceId, dt, dPos, why }`.
5. `plan.timing` (ms per builder and closing step), `plan.buildMs`.

`plan.aaAim(site, t, { out })` -> `{ flight, pos, range, alt, inReach } | null`: the enemy aircraft an AA site engages at t (null when silent or nothing in
reach). 5-inch / 3-inch guns take aircraft at least 350 m up within 9 / 7 km and favour what flies above 1,800 m (the horizontal bombers of the second
wave put the heavy bursts high over the harbor); .50 within 1.6 km, .30 and rifles within 800 m. The choice is a pure function of floor(t) (one shared
scan of the sky per second of sim time, then one getPosition per call), spread over the raid by a hash of site, aircraft and a six-second slot.
The activity envelopes themselves come from `ships.aaSites` and the ground builder: rifles and .30s on the airfields from 07:55, the first ship at
07:59, 44 sites firing at 07:57, 308 at 08:02, 431 at 08:10, a lull about 08:40, the heaviest fire 08:55-09:15.

## The flight kit

```js
const b = kit.flight({ id, type, load, side, role, tail, name, unit, group, wave, leader, info });   // FlightBuilder
b.onDeck(ship, [x, y, z], { from, heading, warmup }).carrierTakeoff(ship, tRelease, { wod, turn, turnAfter, lineUp, run })
 .orbit({ center, radius, alt, until, dir, speed, exitHeading })          // joins tangentially; ends on exitHeading at `until`
 .route([{ lat, lon | x, z, alt, t?, speed?, flyOver? }, ...], { speed, phase })      // fly-by corners, pinned times solved leg by leg
 .goto(point, { t, alt, heading, speed, endSpeed, bank, turn })            // one Dubins leg; too early -> hold orbits / dog-leg, too late -> 'rush'
 .followLeader(leaderFlight, [right, up, back] | keyframes, { until, from, lag, bob })      // rigid slot in the leader's levelled heading frame
 .trail(leaderFlight, delay, { until, from, lateral, vertical })           // the leader's own track `delay` s behind; see below
 .torpedoRun({ target, aim, bearing, tHit | tRelease, range, releaseAlt, steady, breakaway, breakAngle, overAlt, egressAlt, result, depth, runTo, explode })
 .levelBombRun({ target, aim | point, alt, speed, runHeading, runLength, tHit | tRelease, release: false, result, surface, after })
 .dropOrdnance({ t, kind, target + aim | point, result, surface, nudgeMax })   // wingmen releasing on their leader, from wherever they are at t
 .diveBomb({ target + aim | point, tHit, rollInAlt, diveAngle, diveHeading, rollIn, rollInAngle, releaseAlt, exit, exitAlt, result, surface })
 .strafePass({ lineStart, lineEnd, tFire, altIn, altFire, speed, exit, turn, bank, targetId, strict })     .racetrack(passes, { turn })
 .pursue(flight, { until, mode, range })  .jink({ duration, amp })  .gunFire(t0, t1)  .damage({ t, smoke, fire })
 .crash({ t, style: 'dive' | 'spin' | 'glide' | 'disintegrate', impact | target + aim, targetId, cause, fate, burn })   .ditch({ point, cause })
 .carrierLanding(ship, tTouchdown | null, { spot, until })   .earliestCarrierLanding(ship)
 .runwayTakeoff({ start, heading, tRelease })  .runwayLanding({ threshold, heading, tTouchdown })  .taxi(points)  .park(until)
 .event(type, data, t)  .phase(name, t)  .setLoad(load, t)  .low(t0, t1, clearance)
 .build({ until })                                                         // -> Flight, added to the plan
```
Every manoeuvre is planned backwards from the time history pins (`tHit`, `tRelease`, `tFire`, `tTouchdown`); the connector flies the
aircraft to the state the manoeuvre needs. `b.t`, `b.cursor()`, `b.last` (result of the last attack: `tRelease`, `tHit`, `ordnance` ...),
`b.f` (the Flight; it can be followed before `build()` over the times already built - leaders first).
`Flight`: `id, type, side, unit, group, wave, role, tail, leader, t0, t1, fate, events[], log[], notes[], ordnanceIds[]`,
`getPosition(t, out)`, `getVelocity`, `getQuaternion(t, out, res?)`, `isActive(t)`, `state(t)`, `frameAt(t)`, `phaseAt(t)`, `segKindAt(t)`.
Kit helpers: `kit.entity(id)`, `hasEntity`, `pt(spec)`, `ground(x, z)`, `floor`, `isWater`, `deckOf(ship)`, `shell(o)`, `depthCharge(o)`, `wind`,
and the modules `kit.formations`, `kit.ordnance`, `kit.perf`.

Changes made to the kit for the waves (all backward compatible):
- `trail()` / `TrailSeg`: `delay`, `lateral`, `vertical` may be **functions of t**. A delay that grows over time makes an aircraft fly its
  leader's route on its own schedule: formation at first, then dropping back to arrive at its own second. `wave1.js` exports `warp(d0, tDep, tArr, tauArr)`
  which builds such a delay (rate-limited ramp; `.rate` is the speed ratio it implies).
- `carrierTakeoff(..., { wod })`: wind over deck at the launch position (the plan wind is the trade over Oahu); the envelope check adds the
  difference to the airspeed for the first 90 s (`flight.wodBoost`). `flightkit_check` now judges stall margins on airspeed (ground speed - plan wind).
- `strafePass({ bank, strict })`: tighter turn-in for fighters; a pinned `tFire` that cannot be met is flown as soon as possible and noted (error only with `strict`).
- `_asap(..., { bank })`; the connector inserts one tighter orbit before falling back to slow flight when it arrives early.
- Builder order `ground, fleetops, wave1, wave2, usair`.

Fixed in the integration round (all checks re-run):
- `_slot()`: arrays have `Array.prototype.at` / `.keys`, so a keyframe array `[[t, [r, u, b]], ...]` was never turned into a Track (and a plain slot was
  mistaken for one once that was repaired). Keyframe arrays, `{ keys }` objects and Tracks all work now.
- `_connect()`: a connection without length (cursor already on the target, straight after a formation / deck segment) left no open path and the next
  manoeuvre crashed on `this.kp`; it now opens one at the cursor. The `b._open('air')` workarounds in wave2_dive.js are gone.
- `_connect()` arriving early: besides whole holding orbits and the classic dog-leg it now tries the same connection with wider turns, holding the
  present heading before turning in, and a detour through a free via point on either side - no more flying below the stall to lose a few seconds.
- `orbit()`: an orbit too short for the climb / descent goes only as far as the rate allows (noted on the flight) instead of squeezing the whole
  change into the arc. `orbit({ gentle: true })` never tightens the joining turn: use it for leaders of formations (a guide joining at 65 degrees of
  bank whips the inside wingmen below the stall).
- `followLeader()` / `trail()`: the join search is bounded by `until`; when the usual estimate cannot reach a slot that recedes at cruise speed a
  second search flies a real stern chase (accelerate, then close at 95 % of the type's maximum).
- `followLeader()` / `trail()` `{ exitDrop, exitOver }`: sink below the slot over the last seconds, so that an aircraft leaving a formation that flies
  on (landing pattern, dive, strafing) turns across underneath its neighbours instead of through them.
- torpedo misses: `makeTorpedo` grounds a miss sent to a point (`runTo`) where the bottom shoals first.
- perf.js: `b17e` (the arriving B-17Es are now that type), `b17d`, `cub` (aliases) and the types that only stand parked (`os2u`, `soc`, `j2f`).

Known kit limits: a rigid lateral offset on a leader whose track has a curvature step showed as a speed step (the chord frame of the
finished plan smooths it; still keep formation laterals under about 250 m where the leader turns sharply); `validate.js` reports aircraft closer than half a
span as errors - none remain in the whole plan.

## The finished plan: kinematics, drop tanks, command (second round, `bt2`)

**Kinematic finish** (`Flight.finalize()`, run for every flight by `BattlePlan.freeze()`, leaders first). While the plan is being BUILT every
getter behaves exactly as before, so no builder decision (join time, connector, release point) depends on any of this; `?kin=raw` in the
browser, `BT2_RAW=1` in node or `buildPlan(app, { raw: true })` gives the plan as the builders leave it (it reproduces the round's
baseline snapshot exactly: diagnostics and before / after comparisons only). Once frozen, all pure functions of t:
- **Bank schedule** (free-flight path segments): `bank(t) = B-spline(box(E_p(E_2p(raw))))`, `E_L` = mean of the largest L-Lipschitz function
  below and the smallest above the raw demanded bank, sampled every 1/8 s, so a step becomes a ramp centred on the turn point and the roll
  rate is capped at `perf[type].rollRate` (deg/s: a6m 140, p40 135, p36 150, f4f 130, d3a / sbd 75, sb2u 70, b5n 65, a20 55, e13a 45,
  os2u / soc / j2f 50, civil 60, b17 / b17e 32, b18 34, pby 30); box + cubic B-spline bound the roll acceleration. The angle of attack goes
  through the same box + spline. Near a join with a formation or deck segment the schedule stays inside a cone of the roll rate opening from
  that segment's bank. Evaluated in 4 s chunks cached per path segment (a cache of a pure function; ring of 4096 chunks, recycled arrays).
  `getQuaternion(t, out, res)`: `res` still carries the raw demand (`bank`, `n`, `aoa`) for the checkers, plus `res.bankDrawn`.
- **Attitude blend at segment joins**: the attitude difference at the join is a constant laid over the new segment's own attitude and faded
  out over the time the type needs to roll through it (blending toward a moving target rolled aircraft at 200+ deg/s).
- **C1 joins**: formation segments (follow, trail) and the airborne landing groove (attach, `frame: 'level'`) get a cubic Hermite correction
  over their first / last `JOIN_TAU` (5 s, at most half the segment) that lands them on the position AND velocity of the neighbouring segment;
  the formation frame takes its direction from the chord of the leader's track over +-`FRAME_LAG` (2 s); vertical kinks of air paths (a
  climb handed to a level leg inside half a second) are spread over the seconds before the knot (`easeVerticalKinks`); numeric velocities of
  formation / ship-frame segments are one-sided within 0.1 s of their ends.
- Measured (tools/bt2-jitter.mjs, every flight 05:20-13:10 at 24 fps, 172 M samples): roll rate at most 143 deg/s (P-36), Zeros 140, D3A 76,
  B5N 65-80, SBD 49, B-17 17, PBY 16 (raw plan: 345 deg/s, one-frame bank steps of 14.4 degrees at strafing roll-ins); position acceleration
  outside crashes under 9 g (fighters, dive bombers) / 4 g (others) everywhere except (a) every aircraft standing on a carrier deck at 05:50:00
  and 07:05:00 - the carriers' own tracks kink there (ships system) - and (b) Murata's trap at 10:10:00 (5.3 g, sink rate arrested in one frame).
  Raw plan: 30-60 g one-frame velocity steps at formation joins, 31 g where Murata's approach met the landing groove.
- Getter cost: random access 10-11 microseconds per aircraft (position + quaternion + state; a chunk fill per call), frame-order access is the
  cheap case (one chunk per aircraft every 4 s). Build +40 ms.

**Drop tanks and command** (`crews.js`, after freeze): every Japanese A6M2 has `state(t).load === 'tank'` from the deck until `info.tankRelease`
(event `drop_tank`), `null` after; `info.tank: true`, `info.tankBasis`. Release = 40 s before the first attack phase or first burst of fire,
whichever is earlier (no time is recorded; the renderer's convention); a flight that never attacks keeps it (the Hiryu abort). 78 release, 1 keeps.
`info.command` ('hikotaicho' | 'buntaicho' | 'shotaicho'), `info.commandNote`, `info.commandBasis` on 29 named leaders: hikotaicho Fuchida
`w1_akagi_level_01`, Murata `w1_akagi_torp_01`, Itaya `w1_akagi_fighter_01`, Takahashi `w1_shokaku_dive_01`, Hashiguchi `w1_kaga_level_01`,
Kusumi `w1_hiryu_level_01`, Shimazaki `w2_zuikaku_level_01`, Egusa `w2_soryu_dive_01`; buntaicho the Lieutenants leading the other units /
chutai (Kitajima, Nagai, Matsumura, Abe, Sakamoto, Shiga, Suganami, Okajima, Kaneko, Sato, Ichihara, Irikiin, Kobayashi, Chihaya, Zenji Abe,
Makino, Shindo, Nikaido, Iida, Nono); shotaicho Lt (jg) Fujita `w2_soryu_ftr_04`. `plan.crews` = `{ tanks, kept, command, problems }`.

**Second wave egress** (`wave2.js flyBack`): a first egress leg too short for its (modelled) time is flown as a left-hand dog-leg at about
cruise (`W.arrive`) instead of at the speed floor: Shokaku's two Kaneohe divisions (18 B5N) no longer brake from 130 to 80 kn after their runs
(the inside of each vee had fallen below the stall in the turn - the plan's one error). Their tracks change 08:55:40-09:01 only.

**Build** (node, CPU, machine load about 10 on 4 cores): 2.0-2.3 s -> 1.7-1.9 s (wave1 0.93 -> 0.73 s, wave2 0.67-0.83 -> 0.56-0.61 s,
usair 0.2-0.3 s, closing steps incl. finalize 0.11-0.17 s). `_asap` (earliest-arrival search, 0.49 -> 0.17 s): a straight-line lower bound
skips the Dubins solve where it cannot succeed, and a state function without parameters is solved once - the same grid points and answers.

**Tools**: `tools/bt2-jitter.mjs [--from --to --fps --match --list --json]` (acceleration, roll rate / acceleration, twitch per type),
`bt2-snapshot.mjs --write | --compare FILE` (ids, event times, ordnance, impacts, strafes, fires, parked fates, tracks every 20 s),
`bt2-framing.mjs --write F | --compare A B` (camera, target and subjects at the three instants script-check judges), `bt2-trace.mjs`,
`bt2-probe.mjs`, `bt2-slow.mjs` (formations below the stall after their runs), `bt2-hits.mjs` (ship hit records without a delivering aircraft).

**Loose ends checked and left** (nothing in the plan can deliver them without moving pinned events) - *all closed by the fourth round, see "Fourth round (bt3)" below*:
- Ship hit records without an aircraft: no plan bomb falls within 600 m and 10 min of any of them. `hit_detroit_1` 07:56:19, `hit_oglala_1`
  08:00:06, `hit_tangier_1` 08:00:19 (near misses, medium / interpolated): only bomb-less dive bombers and torpedo planes are near.
  `hit_california_3` 08:25:08, `hit_medusa_1` 08:35:05, `hit_curtiss_1` 08:40:18 and the bomb `hit_california_4` 08:45:14 (the ships dossier's
  timeline, high confidence: "Bomb hits California, starboard, frame 59"): no Japanese aircraft within 3 km - the lull between the waves.
- The civil Cubs (07:55:24, 07:56:13; dossier "shot down by fighters", low confidence): the nearest Japanese aircraft are Akagi's torpedo planes
  1.6-2.1 km away; every Zero is committed to pinned strafing passes then.
- American bursts without an opponent: Taylor over Ewa 09:35 (Akagi's dive bombers strafed within 200 m of the point until 09:28); Moore and
  Webster off the north shore 09:40 - Akagi's retiring fighters pass 8-11 km from Kaena Point, found by the target search, but a P-36 cannot get
  onto a Zero's tail in the 35 s the fire window leaves, so the mock fight stands ("fires on a retiring aircraft").
- 14 wingman 800 kg bombs bent 60-125 m onto their recorded strike points (release points and strike points are both pinned).

**Reconstruction notes (bt2)**: drop-tank release times (40 s before the first attack) are interpolated; that the second wave's Zeros carried
tanks is interpolated (same distance flown; the dossier names the first wave only). The command titles follow the dossiers' ranks and posts
(Lt Cdr / Cdr leading an attack unit or the wave: hikotaicho; Lt leading a carrier's unit or chutai: buntaicho). Roll rates per type are
estimates (fighters 130-150 deg/s at their fighting speeds, dive and torpedo bombers 65-75, twins and floatplanes 45-55, four-engined
aircraft and flying boats about 30). The Kaneohe divisions' dog-leg after their runs is interpolated (the waypoint and its time are modelled).

## Fourth round (bt3): the loose ends between the systems

All additive: no flight, entity or impact id is removed except the five automatic `imp_` ids below, which now carry the ids of the ship
records they deliver; no film-framed event time moves (checked against `src/systems/director/` for every id touched).

**1. The midget submarine north-west of Ford Island - one boat.** The boat that is drawn (ships entity `i22_tou`, its track baked by
`tools/shp-build.mjs midgetTrack` against Monaghan's and Curtiss's baked tracks) is the boat the plan fires at: `ground_defence.js` reads the
entity, `data/ground.json sea.monaghan` no longer has its own `subTrack` / `ramPoint` (`G.sea.monaghan.subTrack` is now the drawn boat sampled
every 10 s). Curtiss's six rounds (`times` = arrival times; the sixth hits the conning tower at 08:40:18 = `hit_curtiss_1`), Medusa's five and
Monaghan's two fall on / 12-42 m around the boat where it is when they arrive; its two torpedoes (`i22_tou_torp_1` 08:40:00, `_2` 08:42:00,
new Ordnance, Type 97 as the Type 91 model with `makeTorpedo({ plunge })` for a tube launch) leave its bow along ITS heading: the first passes
35 m astern of Curtiss and explodes in the shallows of the Pearl City shore 08:40:16.8 (`midget_ford_torpedo_1`), the second misses the oncoming
Monaghan to her right and explodes on the north-west shore of Ford Island 08:42:44.6 (`midget_ford_torpedo_2`); the ram (`hit_monaghan_1`,
08:43:05) falls on Monaghan's stem (`G.sea.monaghan.bowMiss` 0.0 m); the boat is rolled under her and lies along the line of her two depth
charges, which burst 5-6 m from it (08:43:29.65 / 08:43:33.65), and is gone (depth 9 m) by 08:44:30. Phases as drawn (the ships system's
`state(t).depth` / `.submerged`, `G.sea.monaghan.phases`): submerged until 08:28:42, conning tower awash 08:28:42-08:39:36 (seen by Zane at
08:30 and fired on from 08:37), surfaced, broached 08:39:48-08:40:12 as it fires at Curtiss, surfaced until the ram, submerged from 08:43:11.
`midget_ford` (point entity) stands at the ram point; the shells' `targetId` is now `i22_tou`. Check: `tools/bt3-midget.mjs` (exit 1 when the ram
misses the stem by > 6 m or a hit lands > 6 m from the boat); `tools/ships-check.mjs` now checks the stem at 08:43:05 (was Monaghan's centre at
08:43:00).

**2. The ship records no weapon matched** (`data/ground.json shipRecords`, `index.js reconcile()`; `plan.reconciled`, `plan.renamedImpacts`,
`impact.record` = the record's own time / kind / place). `deliver`: the record IS the Impact of that weapon, which takes the record's id.
`alias`: an effect of that weapon's arrival with no explosion of its own - a small `shell_splash` at the weapon's end point and time.

| id | record | now | what / source |
|---|---|---|---|
| hit_detroit_1 | 07:56:19 near miss astern | 07:56:28.6 alias of `w1_soryu_torp_05_torp` (shell_splash 0.3) | the torpedo aimed at Raleigh that passed close astern of Detroit and buried itself in the mud (us_ships.json Detroit damage[0]) |
| hit_oglala_1 | 08:00:06 near miss between the ships | 07:57:12 alias of `w1_soryu_torp_01_torp` (shell_splash 0.4) | the blast of Nagai's torpedo under Oglala against Helena's starboard side (us_ships.json Oglala damage[0], high; md damage table "blast only"); the 08:00 bomb (medium) has no bomber |
| hit_tangier_1 | 08:00:19 near miss | 09:12:04 = `w2_akagi_dive_14_b250` (was imp_0178) | one of Akagi's five near misses at 09:12 (wave2.md ships table) |
| hit_california_3 | 08:25:08 near miss port bow | 08:59:50 = `w2_soryu_dive_01_b250` (was imp_0221) | wave2.md note 7: US times of second-wave events run 20-30 min early |
| hit_medusa_1 | 08:35:05 near miss | 09:05:30 = `w2_akagi_dive_02_b250` (was imp_0164) | "not hit" (us_ships.json); the lull at 08:35; wave2.md notes 7 and 9 |
| hit_curtiss_1 | 08:40:18 near miss astern | 08:40:18 = `curtiss_sub_shot_6` (was imp_0024) | Curtiss's 5-inch hit on the conning tower; the record's torpedo is `i22_tou_torp_1` |
| hit_california_4 | 08:45:14 bomb frame 59 | 09:00:05 = `w2_soryu_dive_02_b250` (was imp_0222) | wave2.md table + note 12 (ship's time 08:45, the second wave about 09:00, Soryu); job made a hit in `tools/w2-data.mjs` |

`plan.hitsReport` lists them as delivered (`reconciled: 'deliver' | 'alias'`); 70 of 72 records delivered (`hit_vestal_3` is the blast of
Arizona's magazine, `hit_monaghan_1` the ramming). The ships system still shudders / lists the ships at the record times (requestsForCore).

**3. The two Cubs** (civ_cub_1 07:55:20, civ_cub_2 07:56:05; crashes 07:55:24.5 / 07:56:12.5): shot down by `w1_akagi_fighter_09`, which leaves
Akagi's fighter formation at 07:53:00 instead of making its first Ewa pass (`wave1.js CIVIL_ATTACK`; its four Ewa passes now start 07:59:00, the
Hickam passes are unchanged; no parked fate changes). It comes up astern of each Cub on the Cub's course and fires the last 3 s (327 -> 160 m, the
Cub within 3 degrees of its nose); `plan.wave1.civilAttacks`, the Cubs' `info.attackedBy`, `plan.losses[].byId`. The Cubs fly the last 40 s
straight on those courses (`usair.js cubs()`). Cub 2's point moved 1.9 km east (still off the harbor entrance).

**4. American bursts with a real opponent** (`data/usair.json`, baked by `tools/usair-data.mjs`: `script.target` / `tunables.fighters.taylor.ewa2.target`;
`C.attackRun(..., { endSpeed: true, back })` arrives just overtaking): Taylor 09:35:10 -> **09:27:56-09:28:00** on `w2_soryu_dive_08`, the last
dive bomber over Ewa (research window of his second sortie 09:20-09:35); Webster 09:40:30 -> **09:39:05-09:39:09** on the same aircraft off
Kaena Point, 43 s before Brown shoots it down (his wound from its gunner at 09:39:12); Moore 09:40:00 -> **09:41:16-09:41:20** on
`w2_akagi_ftr_09`, the last of Akagi's fighters passing Kaena Point for the rendezvous. All at 166-171 m, < 1 degree off the nose
(`tools/bt3-fights.mjs`). `plan.usair.meetings` no longer has any burst at empty sky.

**5. Dry Dock No. 1 near misses**: a non-hit bomb whose point falls on the walls or coping of a dry dock (target moored `drydock`) is aimed at
the surface there and is a `bomb_ground` (`wave2_dive.js`): `imp_0230` (y 3.4, the coping and crane) and `imp_0231` (was `bomb_water` at y 0.2;
now `bomb_ground` at y 3.2, the dock wall abreast Pennsylvania), also two near misses beside Cassin and Downes (moved 1-9 m). A pier-side
near miss stays a water burst. The merge and `wave2-check` accept a ground burst for a documented near miss.

**6. Machine guns on the ships** (`data/ground.json shipLightAA`, `index.js lightAA()`, `plan.lightAA`): the ships system keeps at most six AA
sites per ship, heaviest first, so a model with more heavy guns (and every auxiliary, whose model carries only 3-inch) had no light site and no
tracer. Every US ship with an AA envelope and no light site gets `.50` sites `aa_<ship>_mgN` (4 for BB / CA / CL, else 2) at the model's
`.50 / .30 / 1.1in` anchors, else at the bridge wings and the after superstructure (node: 34 ships, 68 sites); every light site, new or the
ships system's, opens 90 s before the ship's heavy guns (not before 07:55:30). Nevada's machine guns fire from 08:00:10 (0.53 at 08:02:30,
tracking `w1_kaga_torp_09`). Sites firing: 62 at 07:57, 388 at 08:02, 499 at 08:10 (was 44 / 308 / ~431). No 1.1-inch site is added: no
dossier lists a ship's quads for December 1941.

**7. Kido Butai guide track (C2 corners)**: nothing of the battle caches carrier positions (decks, launch slots, landing grooves and the
rendezvous are sampled from the entities at build time); `tools/bt2-jitter.mjs --from 05:45 --to 07:40 --match <carrier> --deck` for all six
carriers: no deck jump left (the 25 g one-frame steps at 05:50:00 and 07:05:00 are gone).

**Checks (bt3, end of round)**: plan-check PLAN OK, 0 errors, 233 warnings (bt2: 243; no new warning class); wave1-check, wave2-check
(now accepts a ground burst for a documented near miss on a dry dock's wall), usair-check (new: the rammed boat is the drawn i22_tou within
6 m of the stem; both midget torpedoes run ashore), plan-report, ships-check, cat-check all pass; `bt2-snapshot --compare` against the bt2
state: 155 hard differences, every one from items 1-6 (the midget action's rounds / depth charges / torpedoes, the five renamed and two
aliased records, w1_akagi_fighter_09's Ewa passes, the Cubs, the three US bursts, the Soryu dive bombers at Dry Dock 1 and California).
In the browser (`tools/shot.mjs`, all systems): battle initMs 1589 ms; `lightAA` adds 160 sites on 67 ships there (the models' anchors give
the ships system more heavy guns than in node), Nevada 4 x 5in + 2 x 3in from the ships system + `aa_nevada_mg1..4` (.50, 0.53 at 08:02:30
on `w1_kaga_torp_09`); the weapons buffer holds rounds leaving Nevada (7 in the window at 08:02:33), but light-AA tracers are hard to see in
960 x 540 software renders at 110-300 m (weapons' streak width / rate - requestsForCore).

**Tools (bt3)**: `tools/bt3-midget.mjs`, `tools/bt3-hits.mjs` (the seven records against everything near them), `tools/bt3-fights.mjs`,
`tools/bt3-warncodes.mjs` (plan-check's warnings counted by code).

**Reconstruction notes (bt3)**: the boat's in-harbour track, the seconds of fire and the torpedo launch times are interpolated (positions:
us_ships.json crossFileNotes 08:30 / 08:40; us_ships.md section 4 ramming-point note; the ram on Monaghan's stem by construction); the first
torpedo's course is laid 35 m astern of Curtiss so that it runs on to the Pearl City shore ("missed Curtiss and hit a dock at Pearl City"); the
second torpedo's course is the first that misses Monaghan to the right and reaches Ford Island. WHICH Zero shot down the Cubs, the points and
the Cubs' last courses are interpolated (airfields.json civil_cubs_soldiers: "shot down into the sea by fighters off the harbor entrance", low).
Taylor's, Webster's and Moore's opponents and the moved bursts are interpolated inside the research windows (wave2.json usFighterSorties:
Welch / Taylor sortie 2 09:20-09:35 over Wheeler, Wahiawa, Ewa and Barbers Point; north-shore pilots 09:30-09:50 Kahuku to Kaena Point in the
path of aircraft heading for the rendezvous). The record re-timings follow wave2.md notes 7 and 12 and the ships dossier's own damage details
(table above). The number and places of the added machine-gun sites are interpolated.

## Fifth round (bt5): the last loose ends

All additive for the director: no flight, entity, impact id or event time is removed or moved (Ward's `imp_0002` keeps 06:45:07;
the seven ship records keep their ids).

**1. Ward's hit on the drawn boat.** `ground_defence.js` aims No. 3 gun (`ward_shot_2`, its Impact `imp_0002` 06:45:07) at the ships
entity `i20_tou` (`target` + `aim` = the base of the conning tower, `sea.ward.towerLocal`, default `[0, 0.35, -1.5]`); the round
lands 1.5 m from the hull and the ships system's midget reaction (shell within 4 m) fires. `midget_ward` (the place) now stands on
that point (it was 34 m off). Ward's shells carry `targetId: 'i20_tou'`; her depth charges keep `midget_ward`. `tools/shp-build.mjs`
lays i20_tou 42 m off Ward's starboard beam at 06:45 (was 75 m: research "No. 3 gun at 50 yards or less", `usair-check`) and sinks it
at the centroid of Ward's four depth-charge bursts (same `makeDepthCharge` model): the charges burst 3.6-11.4 m from where it lies.
Check: `tools/bt5-ward.mjs`.

**2. Flight paths a chase camera inherits** (`flightkit_flight.js`, all pure functions of t, applied in `finalize()` only, so no
builder decision changes):
- formation joins (`makeCorr` / `addCorr`): the entry / exit corrections are quintic Hermite (position, velocity AND acceleration
  matched, C2 at both ends of the JOIN_TAU window) instead of cubic (C1: the acceleration stepped at the join and at the start of
  the window);
- joins of two free paths (`makeJoinBlend`): where the acceleration steps by more than `JOIN_STEP_G` (0.5 g) - a goto after the
  trail, the first frame of a crash, a touchdown - each side is continued past the join by its second-order Taylor extension and
  the two are mixed with a smootherstep over `JOIN_BLEND` (0.5 s either side; a touchdown / liftoff only on the airborne side, over
  1 s, so no wheel goes through the runway). The join point, its time and every event time are unchanged; `getQuaternion` slerps
  the two sides' attitudes over the same window (`flight.joinsBlended` counts them);
- `numVel` (formation / attached segments): near a segment end the central difference narrows with the distance to the end
  (it switched to a one-sided difference 0.1 s before the end: a 0.5 m/s velocity step, an 11 g jolt on a chase camera).
Results: `w1_kaga_torp_05` (br_kaga_shot) 5.3 g spike at 08:01:50.2 gone (the trail -> goto join at 08:01:48.3, reached by the chase
rig's lag kernel); `us_sbd_6s4_dickinson` crash entry 08:29:35 and `us_b17_allen` touchdown 08:16:00 blended; `fq2-motion` over the
whole film: 0 findings (br_kaga_shot aMax spike 5.3 g -> none, af_sbd and af_b17 none). Sweep: `tools/bt5-spikes.mjs` (path and a
chase probe built like the director's chase rig, 24 fps, every flight; see the hand-over report for the remaining list).

**3. The seven re-timed records** now carry the plan's times in the ships system too: `research/us_ships.json` damage[].t re-timed
(`tRecord` = the record's own time, `timeNote` per change; Tangier and Medusa also take the plan's side / place, `sideRecord`,
`alongFrac`, `offsetM`), California's 08:45 state key ("Bomb hit; fire amidships") follows the bomb to 09:00:05; `tools/shp-build.mjs`
keeps a single hit's time given to the second (no hashed offset) and honours `offsetM` for a near miss. Flooding / listing / sinking
times the research gives independently of a hit are unchanged (California's three days, Oglala's capsize 10:00). Check:
`tools/bt5-records.mjs` (0 records off the plan).

**4. Tangier's side**: the plan (starboard) is kept and the record changed: wave2.md's ships table names the side ("five near misses
to starboard", Akagi, 09:12, medium) while the us_ships.json record ("five near misses during the morning", medium) gives no detail
for its "port"; the record keeps it as `sideRecord`. Tangier's action report (HyperWar) could not be consulted (no network); if it
says port, flip `side` in research/us_ships.json and the aim of `w2_akagi_dive_14`.

**5. Machine guns**: Nevada's four `.50` sites are active (0.53) and aimed at `w1_kaga_torp_09` at 08:02:30, the weapons buffer keeps
her rounds (nearest first) and they leave her bridge wings toward the aircraft 1.3 km to the south. A battleship's machine-gun site
now stands for a pair of guns (`data/ground.json shipLightAA.rateByType` BB 18 rounds/s): her stream is twice as dense. The
estimated positions were tested by ray casts against the ship models (see the hand-over report).

**Checks (bt5)**: plan-check PLAN OK, 0 errors, 234 warnings (bt3: 233; +1 `accelerated_stall` on `w1_kaga_torp_05` at 08:01:54,
inside the crash-entry blend, the second after its fatal hit); wave1-check, wave2-check, usair-check, ships-check, cat-check,
acw-check, rad-check, bt3-midget, bt5-ward, bt5-records pass.

**Reconstruction notes (bt5)**: the boat's distance from Ward at 06:45 (42 m, inside the record's 50 yards), its resting point
(under Ward's depth charges) and the conning-tower aim point are interpolated. The pairing of a battleship's .50s two to a site
(8 guns) is interpolated. Tangier's and Medusa's near-miss places are the plan's.

## Carrier deck operations (`fleetops.js`)

```js
import * as fleetops from './fleetops.js';       // also published as plan.fleetops (bound to the kit) once the fleetops builder has run
fleetops.deckInfo(kit, 'akagi')                  // { E, deck: { y, xMin, xMax, zMin, zMax }, spots: [[x, y, z, hdg] ...] }  index 0 = aftmost
fleetops.spotDeck(kit, 'akagi', specs)           // [{ spec, spot, heading, order }]  specs in TAKE-OFF order (first off stands furthest forward)
fleetops.launchSequence(kit, 'akagi', [{ b, gap? }, ...], { tStart, interval, from, warmup, wod, turn })   // -> [{ b, tRelease, spot }]
fleetops.recover(kit, 'akagi', builders, { tFirst, interval = 45, strikeBelow = 240 })                     // -> [{ b, tTouchdown, waited }]
fleetops.queueOf(plan, 'akagi')                  // last touchdown booked on that deck (the second wave lands behind the first)
```
`launchSequence` ranges the deck load aft in take-off order on the model's `anchors.deckSpots` (a table of the same deck dimensions is used
in node), starts engines 16-20 min before release, and releases the aircraft at `interval` seconds (number, or by load / type:
`{ a6m, bomb800, torpedo, bomb250, d3a, b5n }`; each gap varies +-8 % by a hash of the id) with a left clearing turn. Afterwards every
builder is airborne at the end of its climb-out. `recover` books touchdowns in the order given, never closer than `interval` to the previous
trap on that deck; the kit flies the left-hand pattern, the trap and the taxi forward, and the aircraft is struck below (flight ends) about
four minutes later. `reserve(kit, carrier, { interval, tFirst })` books the next trap without flying it and `recoverAt(kit, carrier, b, tReserved)`
flies it later (its own time when the aircraft can make it, else the first full gap) - used for the first-wave fighters whose way home is decided
by the American air builder. `launchSequence` items may carry `abort: true`: ranged with the deck load, never released (the second wave's four
aborts). The builder also flies the two E13A scouts (`scout_chikuma`, `scout_tone`, group `scouts`, wave 0): catapult stroke at
05:30, the dossier's dead-reckoned routes, `radio_report` events at the reported times, alighting beside their ships (`fate.kind: 'landed'`).

## First wave

`wave1.js` + `wave1_attacks.js`, data `data/wave1.json` (generated by `tools/w1-data.mjs` from `research/wave1.json`, `research/kido_butai.json`
and the ships' hit timeline; edit the tables in the generator or the JSON), check `tools/wave1-check.mjs`, plots `tools/w1-plot.py`.

- **Ids**: flights `w1_<carrier>_<fighter|level|dive|torp>_NN` (NN = position in the unit, 01 = its leader: `w1_akagi_level_01` Fuchida AI-301,
  `w1_akagi_torp_01` Murata AI-311, `w1_akagi_fighter_01` Itaya AI-155, `w1_akagi_fighter_05` Hirano AI-154, `w1_shokaku_dive_01` Takahashi EI-238,
  `w1_hiryu_torp_01` Matsumura BII-320, `w1_kaga_torp_05` AII-356); groups `w1_<research group id>` (`w1_torpedo_akagi`, `w1_level_hiryu`, ...).
  Ordnance `<flight>_torp | _b800 | _b250`, strafes `<flight>_strafeN`, the Arizona magazine Impact `w1_arizona_magazine` (size 40, `ordnanceId` = `w1_hiryu_level_01_b800`).
- **`plan.wave1`**: `signals [{ t, signal, meaning, by }]` (also `flare` / `radio` events on Fuchida's flight), `launch`, `recovery` (per carrier),
  `groups [{ id, research, carrier, role, count, leaderId, memberIds }]`, `timeline [{ t, what, look }]`, `report.groups[].guide` (the route actually flown, with the researched times).
- **How it is built**: every group has a *guide* (a Flight that is never added to the plan) flying the dossier's route: left-hand form-up
  orbit ending over the 06:20 point, then the timed way-points. Aircraft `trail()` the guide with a formation offset; from the group's
  `stretchFrom` time each one drops back (or closes up) so that it reaches its break point exactly when its own attack needs it. Attacks are
  planned backwards from documented events: torpedo and bomb hits are delivered at the second and the frame of the ships dossier
  (`ships.hits`, copied into `data/wave1.json hits` for use without the ships system), first bombs and first strafing passes at the airfields
  dossier's times. Afterwards: a corridor clear of the mountains to the rendezvous (20 nm, 340 deg from Kaena Point), one return formation per
  carrier behind a home guide, an orbit beside the carrier, and `fleetops.recover` (torpedo planes, then bombers, then fighters).
- **Tunables (`data/wave1.json`)**: `launch` (start, per-carrier offsets, intervals, wind over deck, form-up radius / speed), `groups[].route`
  (way-points; `research: true` = copied from the dossier, `altResearch` where the terrain forced a higher altitude), `stretchFrom`, `retime`,
  `torpedo.aircraft[]` (per aircraft: target, hit id, result, bearing, range, release time of misses, loss), `torpedo.approaches`, `level.chutai[]`
  (runs, hits, near misses), `dive.elements[]` (targets per aircraft, dive heading, first bomb), `fighters.plans[]` (bases, first pass, passes),
  `losses[]`, `home` (rendezvous, corridors, first trap per carrier, Fuchida's stay).
- **Ground effects**: bomb Impacts carry surface `ship | water | ground | building`; one Fire per bombed building. Parked aircraft: ONE mechanism -
  every strafing pass / bomb on a parking row calls `plan.claimParked(point, radius, t, kind, { by, base, max: 1 })` of the ground builder for the
  places it covers (194 claims, `plan.wave1.parkedClaims`); the ground builder keeps the researched totals per base and type and lights exactly one
  Fire per burning aircraft at freeze. The wave adds no aircraft fates or fires itself (only without the ground builder does it burn the row's places
  from `data/installations.json`). The second wave's strafers claim the same way (`wave2_dive.js strafe()`).
- **Meeting the Americans** (`plan.wave1.encounters = { pending, lingerEwa, log, engage(victim, tHit, o), finish() }`): nine fighters (`INTERCEPT` in
  wave1.js: Akagi 07, 08 and Kaga 06 off Hickam's approach; Hiryu 03-06 and Soryu 07, 08 over the reef between Ewa and Barbers Point) break off
  strafing early, hold, and are left unbuilt with a reserved trap. The American air builder calls `engage()` for each aircraft the record has Japanese
  fighters attack between the waves: the nearest free fighter that can get there without crossing the mountains comes 300 m astern 14 s before, overtaking,
  pursues and fires the last seconds before the hit (range about 160 m), breaks away in a climbing turn and is free again. `finish()` (called by
  `buildPlan`, and at freeze) sends everyone home behind the carrier's return formation. Four dive bombers (`LINGER_EWA`: Shokaku 22-25) keep
  strafing Ewa until 08:26 and circle it at 290-400 m until 08:50: the dive bombers Welch and Taylor find there at 08:45.
- **Performance** (integration round, measured on a machine with a load average of 21 on 4 cores, so upper bounds): whole plan (413 flights, 504 ordnance,
  646 strafes) 1.2 s CPU / 1.7-2.8 s wall in node (wave1 0.6 s, wave2 0.6 s, usair 0.15 s, closing steps 0.1 s), 4.4 s `initMs` in the headless software browser
  under the same load; not re-measured on a quiet machine (the earlier figure there was 0.9 s for all builders). Getters 1.3 microseconds per aircraft
  in frame order, 2.6 random access; `plan.aaAim` one sky scan per sim second (about 18 microseconds per site), then about 1 microsecond per call.

### Check (`node --import ./tools/node-three.mjs tools/wave1-check.mjs [--quick] [--dump f.json] [--flight ID]`)

All assertions pass: 183 aircraft with the researched split; deck order and launch 06:00:00-06:13:05; 111 researched way-points with the
residual table (worst closest approach 737 m; all 16 groups off Kahuku Point within 15 s of 07:40); 36 torpedoes / 19 hits with the
per-ship table equal to the dossier and every release inside 10-30 m, 140-175 kn, 400-1,000 m; every documented torpedo hit, bomb hit,
the magazine explosion and the two aircraft crashes of the ships dossier before 08:20 matched within 30 s and 15 m (in fact 0 s and under 1 m,
crashes 45 m); 49 + 51 bombs, ten 800 kg hits by ship; first shots 07:48:20 (Kaneohe), first bomb 07:51:00 (Wheeler), first bomb on Ford Island
07:55:00; nine losses by type and carrier; 174 recovered 10:10-10:42, Fuchida at 13:00; per-second sweep of every aircraft: lowest pass 12 m,
no speed or load-factor excess, no aircraft below mast height over a ship, none below a tall structure; kit `validatePlan`.
`python3 tools/w1-plot.py dump.json outdir` draws the route, harbor, Battleship Row and airfield plots over the rasters.

### Known issues

- `validatePlan` on the complete plan (all five builders): 0 errors, about 255 warnings - 78 'slow' and 63 'climb' (seconds near the stall or above the
  sustained climb while joining up), 49 `impact_without_ordnance` (36 shells on Honolulu and two midget-submarine torpedoes of the ground builder, the
  ship records listed below), 37 proximity (within a span for a sample), 14 bombs steered 60-175 m onto their recorded points, 4 crash points.
- *(closed in bt3: every record is delivered or reconciled - see "Fourth round (bt3)")* Ship hit records no aircraft of the plan delivers (merged as Impacts without ordnance - an explosion with nothing seen to arrive): near misses
  `hit_detroit_1` 07:56:19, `hit_oglala_1` 08:00:06, `hit_tangier_1` 08:00:19 (no dive bomber of the first wave attacks ships), `hit_california_3`
  08:25:08, `hit_medusa_1` 08:35:05, `hit_curtiss_1` 08:40:18 and the bomb `hit_california_4` 08:45:14 (the ships dossier times them in the lull between
  the waves, when no Japanese bomber is over the harbor). 63 of the 72 records are delivered; `plan.hitsReport` lists each.
- *(closed in bt3)* Nobody attacks the two civil aircraft shot down off the harbor entrance at 07:55-07:56 (the fighters are not yet free), and three bursts of the
  American fighters still have no opponent in the plan: Taylor over Ewa at 09:35, Moore and Webster off the north shore at 09:40 (`plan.usair.meetings`).
- The torpedo that passes under Oglala to hit Helena is flagged `torpedo_through_ship` by the validator (it is the documented track).
- One near-miss bomb of Kaga's third chutai ends inside Maryland's hull outline; twelve wingman bombs are steered 60-200 m onto their points.
- Strafing windows as built: Kaneohe 07:48:20-08:04, Wheeler 07:52:48-08:05, Ewa 07:55:00-08:14, Hickam 07:57:52-08:16, Ford Island 07:57-08:17, Bellows 08:30 (the dossier has Hickam and Ewa strafed until about 08:20-08:25); the number of passes per base is a tunable.
- No cloud deck exists yet, so "above the clouds" cannot be checked; the flare is only an event (no renderer draws it).
- The deck park uses the first n of the model's 42 spots; with 36 aircraft Akagi's foremost fighters start about 90 m from the bow.
- The scouts alight on the open sea beside a moving ship and simply end there.

### Reconstruction notes (interpolated, `"basis": "interpolated"` in the data)

- **Launch**: intervals (fighters 11.5 s, bombers 20-27 s), per-carrier offsets of 0-16 s, the clearing turn, the form-up orbit radii and the
  individual numbering of aircraft and tail codes other than the eight documented ones.
- **Top of climb** way-points (06:31-06:36): the dossier gives only 500 / 1,000 m at 06:20 and the cruise altitude at 07:02.
- **Torpedo routes**: the dossier's times between Kahuku Point and the harbor need up to 110 m/s from loaded B5Ns; Akagi's and Kaga's guides are
  re-timed backwards from their first documented hits (07:57:00 and 08:00:28), which puts Akagi's torpedo planes about 10-15 s ahead of the
  dossier at 07:40-07:56. Way-point altitudes at Lualualei and north of Ewa are raised (500 to 1,000 m, 300 to 560 m; fighters 600 to 950 m,
  300 to 720 m) because the dossier's would fly through the Waianae ridges of the raster. The head of Southeast Loch is moved to the
  present-day shoreline, with an extra turn point east of the Navy Yard.
- **Torpedo allocation**: per aircraft, following the dossier's illustrative allocation by carrier and the ships' hit list; bearings (West
  Virginia 341-348, Oklahoma 320-326, California 293-298, Nevada 296, Utah / Raleigh 119-128, Helena 104-108) are those the present-day water
  allows, not the dossier's 310 / 320 / 130. Nagai follows his Utah element by half a minute; Kadono's four wait over the Ewa plain; Mori's
  second run is staged with a hold over Hickam. Misses pass ahead or astern and ground. Breakaways: over the target at 60 m (then 66 m),
  Utah attackers left and back over Pearl City, Helena attackers left over the south end of Ford Island (the dossier has them crossing the Akagi stream).
- **Kaga's losses**: AII-356 falls in the loch about 490 m from the dossier's estimate; the unlocated fifth aircraft is placed where the ships
  dossier logs a crash (off Avocet's berth, 08:02); the Nevada attacker falls close off her port quarter at the ships dossier's time.
- **Level bombers**: run heading 050 (axis of the row as laid out) instead of 045; which chutai dropped where is unresolved in the dossier -
  here Kaga 1 Arizona aft + Vestal (08:05:15), Hiryu 1 the magazine hit (08:06:04, explosion 08:06:07), Soryu 1 West Virginia (08:07:08), Soryu 2
  Tennessee (08:08:14), Fuchida's chutai Maryland on its second run (08:14:07), Akagi 3 the documented near miss by Arizona (08:04:11), the
  other four chutai near misses. To deliver these times Soryu's chutai arrive after Hiryu's (they fall back from 07:51:30, displaced 420 m to seaward).
- **Dive bombers**: targets per aircraft, intervals (2.7 s, 4.5 s between shotai), Hickam's first bomb at 07:56:30 instead of 07:55 (the swing
  round east of the harbor takes that long), one strafing pass each, the leaders' shotai strafing Ewa on the way out.
- **Fighters**: rows strafed, stagger, number of passes; the two Kaga fighters lost at unknown places are shown shot down in the channel between
  Ford Island and the Navy Yard (about 08:13) and ditching off Barbers Point (about 08:20); the Shokaku dive bomber ditches at sea at 09:24;
  the Bellows fighter is Shokaku's fifth, waiting over Kailua Bay.
- **Between the waves** (wave1.js `INTERCEPT`, `LINGER_EWA`; usair.js `JP_ATTACKED`): that Japanese fighters attacked the B-17s on final at Hickam and
  Enterprise's SBDs off Barbers Point and over Ewa, and when, is the research's; WHICH aircraft did it, the holding orbits and the times they left
  their strafing are interpolated. Each attack is flown by one fighter (the accounts speak of several). The dive bombers over Ewa at 08:45 are four
  Shokaku aircraft kept there 25 minutes longer than the dossier's strafing window; none is shot down (Welch's and Taylor's four claims of the first
  sortie have no Japanese loss to stand on). Missed torpedoes pass ahead or astern on whichever side leaves the longer clear run and bury themselves
  short of any other hull.
- **Return**: corridors, the 08:03-08:52 wait at the rendezvous, one formation per carrier, first traps 10:10-10:17:30 per carrier, 45 s
  intervals, Fuchida's orbit over the harbor (5.2 km radius, 3,500 m) and his wait at the rendezvous until 11:38.

## Second wave

Builder `wave2.js` (+ `wave2_level.js`, `wave2_dive.js`, `wave2_fighter.js`), data `data/wave2.json` (baked by `tools/w2-data.mjs`), check `tools/wave2-check.mjs`, plots `tools/w2-plot.py`.
Full documentation (units and flight ids, `plan.wave2`, the hand-off list for the US air module, tunables, check results, limitations, reconstruction notes): [wave2_README.md](wave2_README.md).

## Round 5 fixes (fb5) - additive

- `kit.shell({ ..., impactId })`: an optional impact id (otherwise the next `imp_NNNN`). Two more Curtiss near misses on the
  I-22 boat (data/ground.json `sea.monaghan.curtiss.extraTimes` 08:39:56.6 / 08:39:59.1, arrival times): ordnance
  `curtiss_sub_shot_x1/x2`, impacts `imp_curtiss_x1/x2` - under fb_curtiss "Curtiss opens fire on its conning tower". No existing
  id or time moved.
- Level bombers (data/wave1.json via tools/w1-data.mjs): `hit_west_virginia_9` (Turret III) and `hit_vestal_2` (aft, passed out
  through the bottom) are duds; `hit_tennessee_2` (Turret III) is low-order (`lowOrder`: the bomb's impact size 0.65 instead of 2).
  research/wave1.md sec. 6.
- Southeast Loch run: the loch route points of the Akagi / Kaga torpedo groups are lower (A2B 55 -> 38 m, A3 40 -> 24 m). Murata is
  at 44 m (was 61) mid-line of n_079 and at 23 m from 07:56:31 (was 07:56:33). Still above 'sixty feet' at the start of the line:
  the descent after the turn over the Navy Yard limits it. `torpedoRun({ lowFor })` exists (hold release height + 3 m for the last
  `lowFor` m) but is not used: it produced 5 vel_jump errors on the Hiryu loch flights.
- `kit.deckOf(e)`: a carrier's `anchors.flightDeck` (the model's flight deck) wins over the largest of `anchors.decks`; in the browser
  the landings (am_return) touched down forward of Akagi's island on another deck of the model while node (fleetops CV fallback)
  put them aft. Node is unchanged; the browser now flies the node-validated landing.
- B-17C/D flights get `info.scheme: 'army_od'` (environment.md: olive drab over neutral grey is the primary option, open question 12).
- US aircraft damage records (`usair.js damages`): smoke / fire ramp 3 -> 0.8 s, so the smoke shows at the hit (af_sbd: Dickinson's
  SBD flew on clean through its 08:27:30 hit). Visual state only; no path changes.

