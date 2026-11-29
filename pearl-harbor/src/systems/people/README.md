# People

Crowds and vignettes: thousands of instanced figures (colour guards and bands at morning colours, gun crews, men going over the
side and swimming, carrier deck crews waving caps, men running across flight lines, nurses, civilians). Everything drawn is a pure
function of `app.time.sim`: a person is a list of timeline segments, generated deterministically the first time the camera comes
near, evaluated from scratch every frame. No per-frame state, no `Math.random`.

| file | role |
|---|---|
| `crowd_clips.js` | 16-bone mannequin, 43 analytic clips (pose functions with FK + two-bone IK), baked into a float pose texture. Renderer-free. |
| `behaviours.js` | timelines (`Tl`), frames (world / ship deck / boat), `evalPerson`, the deterministic generators. Renderer-free. |
| `vignettes.js` | the population: ambient groups per ship / base / carrier / town and the staged vignettes of `data/vignettes.json`. Renderer-free. |
| `crowd.js` | the renderer: three figure LODs, ground decals (sun-shadow blobs, water ripples), boats; one custom shader each. |
| `index.js` | the system: picks groups by time window and camera distance, builds lazily, evaluates, fills the instance buffers. |
| `data/vignettes.json` | all 88 research vignettes; 36 of them staged. **Generated** by `tools/ppl-build.mjs` (research facts + the staging table in that tool). |
| `tools/people-check.mjs` | node checks (continuity, positions, counts, cost). `tools/ppl-plot.py` draws the 2D QA plot. |
| `dev/scenes/ppl_dev.js` | fixture: `case=sheet | formation | deck | apron | carrier | swim | far`. |

```
node --import ./tools/node-three.mjs tools/ppl-build.mjs            # after editing the staging table -> data/vignettes.json
node --import ./tools/node-three.mjs tools/people-check.mjs [--quiet] [--dump dump.json]
python3 tools/ppl-plot.py dump.json out.png  200 2000 -700 900  0.75   # x0 x1 z0 z1 px-per-metre over harbor_color.jpg
node tools/shot.mjs --out a.png --sys sky,people --scene dev/scenes/ppl_dev.js --query "case=deck" --t 08:03:40 --cam "26,24,62,10,7,30,30"
node tools/shot.mjs --out b.png --sys sky,terrain,ocean,installations,ships,people --t 08:00:40 --look vig_nevada_band_national_anthem,42,95,20,30
```

## Public API (`app.getSystem('people')`)

| member | meaning |
|---|---|
| `listVignettes()` | `[{ id, entityId, title, t0, t1 (sim s), staged, present, confidence, camera, people }]` - all 88; `present` = staged and its ship / place exists in this session; `people` = figure count once built. |
| `getVignette(id)` | the full record of `data/vignettes.json` plus `{ group, entityId, present, standIn, skipped }`. |
| `lookAtVignette(id)` | dev helper: seeks to the vignette's `camera.t` and orbits its entity with the camera hint. |
| `addGroup(spec)` | add a group at run time. Scripted: `{ id, anchor: shipEntityId | [x, y, z], local?, radius, t0, t1, build(C, G) }` (`build` uses the generators below; `C` = build context). Posted (what the radar system uses for the Opana operators): `{ id, anchor, dress, members: [{ id, pos, headingDeg, pose }], isActive(t), posts(t) -> [{ pos, headingDeg, pose: 'sit_scope' | 'sit_plot' | 'phone' | 'stand' | 'away' }] }`. Re-adding an id replaces the group. |
| `getGroup(id)` | a `Group` (`people`, `boats`, `events`, `t0`, `t1`, `radius`, `getCenter(t)`), ids `vig_<vignette>`, `amb_<ship>`, `amb_<base>`, `amb_town_<id>`. |
| `gen` | the `behaviours.js` module (generators, `Tl`, `deckOf`, `DRESS`, `HAT`, `PROP`); `clips` = clip table. |
| `stats` | `{ groups, active, near, people (evaluated), drawn, hero, mid, far, calls, triangles, cap, built, buildMs }` |
| `lod` | `{ hero: 46, mid: 190, far: 1500 }` metres at a 35 deg lens (scaled by focal length); tunable. |

Entities: one per vignette, `kind: 'group'`, id `vig_<id>` (e.g. `vig_nevada_band_national_anthem`), `getPosition(t)` = the group's
anchor (riding the ship when it is on one), `isActive(t)` = the staged window, `info: { vignette, staged, confidence, posConfidence,
count, text, camera }`. Unstaged vignettes are registered too, at their research position. No events are emitted.

## Timelines and frames (`behaviours.js`)

```js
const tl = C.man({ t, pos: [x, y, z], frame: 0 | 1 | boatFrame, dress: 'navy_whites', hat?, prop?, face?, steady?, name? });   // -> Tl
tl.hold(clip, untilT, faceDeg?)   tl.wait(clip, seconds)   tl.go(clip, [x, y, z], { speed | dur | until, frame, fall, arc, keepFace, prop })
tl.path(clip, points)             tl.oilAt(t, amount)
evalPerson(person, t, group, out) -> bool     // out: x y z, quaternion, clipA/phaseA, clipB/phaseB, blend, hat, prop, oil, water
```
- Segment `{ t0, t1, c, f0, f1, x0..z1, h, len, k, arc }`: frame 0 = global world metres (y from `app.height`, +0.21 m on aprons and
  paved runways to clear the installation decals), frame 1 = model space of the group's ship, resolved every frame with
  `entity.localToWorld(t, ...)`, frames 2.. = the group's boats. A segment whose ends are in different frames (a jump from the rail
  into the water, stepping into a boat) blends the two world positions; `fall` makes the drop quadratic.
- Clip phase: loops run on sim time, travel clips on distance covered (one cycle per stride: feet do not skate), one-shots on
  segment progress. Consecutive segments cross-fade for 0.35 s (both poses are sent to the shader).
- On a listing deck upright clips stay gravity-vertical (yaw only), lying / sitting clips take the deck's attitude. A man whose deck
  point goes more than 0.3 m under water floats off and treads water.
- **Reactions**: when a group is built, plan impacts and strafing runs near it become events `{ t, x, z, r, dur }`; anyone within
  `r` who is standing or walking ducks 0.25-1.15 s later (hashed): standing men crouch or go prone, runners switch to the crouched
  sprint, then recover. Gun crews, bandsmen marked `steady`, swimmers and the wounded do not react.

Generators (all deterministic from `rng(hash(group id))`): `formation`, `scatter`, `walkAbout`, `crowdLookUp`, `runOnDeck` (rail
route round turrets and deckhouses), `band` / `colourGuard`, `manStations` (crews at `anchors.aa`), `abandonShip` (`mode: 'jump'`
or `'capsize'` driven by the ship's list history: early jumpers from the high side, sliders off the low side, men over the high
rail who walk the side plating round onto the bottom), `swimAshore` / `findShore`, `swimmers`, `boatCrew` (hull + coxswain + rowers
or passengers on a timed track), `deckCrewCheer` (carrier), `listProfile`, `collectEvents`, `validateGroup`; in `vignettes.js`
`GEN.baseRush` (flight-line guards and mechanics, then the rush from barracks; uses the installations' parking rows and aprons).
`deckOf(entity)` wraps `anchors.decks` (weather-deck rectangles within 3.1 m of the lowest large one, or the flight deck); without
anchors a plane at 6 m.

Clips (`crowd_clips.js`): idle, stand_ease, attention, salute, look_up, point_sky, walk, run, sprint_crouch, climb, crouch, prone,
jump, dive, fall, swim, tread, cling, float_dead, gunner, loader, carry_box, stretcher_front / _rear, push, wave_cap, cheer, row_r /
row_l, sit, sit_ground, operate, lie_wounded, lie_dead, collapse_fwd / _back, play, slide, kneel, fire_rifle, hose, haul,
hand_over_hand. Dress: navy_whites, skivvies, dungarees, navy_khaki, army_khaki, marine_khaki, band, civilian_m, civilian_f,
jp_deck, jp_aircrew, nurse, dark_uniform, officer_whites, coveralls, pyjamas, evening, army_helmet (colours: `DRESS_COLORS` in
crowd.js, from `research/people.json` crowdFacts.dress). Hats: none, sailor, helmet (M1917 dish), cap, flying, brim, nurse. Props:
cap, rifle, box, instrument, oar, plank, shell, stretcher, hose. Oil-blackened swimmers are any dress with `oilAt`.

## data/vignettes.json

`{ meta, ambient, vignettes: [...] }`. Per vignette: `id`, `researchId`, `title`, `t0`, `t1` (staged window, HST clock strings),
`research { t, tEnd, shipId, baseId, detail, count, countNote, actions, dress, who, outcome, confidence, posConfidence, source }`
(copied from the dossier), `frame` (`{ entity, spot }` or `{ world: anchor }`), `anchor { lat, lon, x, z }`, `fallback` (research
berth pose used as a stand-in deck when the ship entity is absent), `radius`, `cast`, `directives`, `camera { dist, az, el, fov, t }`,
`staged`, `basis`, `notes`. Directives (`gen`): `men` (n, at, r, dress, steps), `band`, `gun`, `abandon`, `swimmers`, `boat`, `cheer`,
`stretcher`, `line`, `baseRush`, `operators`. Steps: `{ hold, until, jitter, face }`, `{ go: anchor | { away: m } | { row: base }, r, clip }`,
`{ lookUp }`, `{ wander, until }`, `{ pace, until }`, `{ abandon }`, `{ end }`. Anchors: `{ spot: 'fantail' | 'quarterdeck' | 'forecastle' |
'bow' | 'midships' | 'bridge', dx, dz }`, `{ local }`, `{ hull }` (dry spot on a capsized bottom), `{ obj }` / `{ place }` / `{ apron, u, v }` /
`{ row }` (installations), `{ ship, local, t }`, `{ anchor: true, dx, dz }`. `ambient`: figures per metre of ship by type, carrier
crews and launch windows, per-base counts and alarm times, town clusters.

Staged (36): Kido Butai deck crews (Akagi; the other five carriers ambient), Ward's gun crews, Opana operators, Kaneohe ramp and
John Finn, church and liberty boats, Ford Island seaplane ramp, morning colours (ambient on every ship), Nevada's band, Arizona's
band, Leslie Short, Oklahoma's hull, Utah capsizing and the Vaessen rescue party, Fuqua on Arizona's quarterdeck, Shapley's
Marines, Bennion, Doris Miller, Tennessee's hose parties, California's ammunition line, Nevada's line handlers, Solace's launches,
boats in the oil fires, New Orleans / Forgy, Marine Barracks parade ground, Hospital Point nurses, Kimmel at Makalapa, Hickam
flight line / parade ground / Hunt's guns, Wheeler tent city, Welch and Taylor at Haleiwa, Schofield, Ewa, Bellows, church-goers.

## Rendering (`crowd.js`)

- Figures: hero 346 triangles (separate pelvis, torso, head, hair, hat, upper / lower arms, hands, upper / lower legs, feet, prop),
  mid 186, far 36; nothing beyond 1.5 km (at a 35 deg lens). Per vertex: bone, part, hat ring. Per instance (5 vec4): position +
  scale, quaternion, clip A / phase A / clip B / phase B, blend + dress + hat + prop, oil + skin + variation + in-water flag.
- The vertex shader fetches the bone's quaternion + translation from the pose texture (32 x 1419 RGBA32F, 33 samples per clip,
  `texelFetch`, nlerp with hemisphere fix), poses the vertex for both clips and mixes. Hats are one mesh reshaped per type; props
  are one box scaled per type; dress colours come from a uniform table; civilians get hashed shirt hues.
- `ShaderMaterial` with the atmosphere chunks (log depth, fog) and `GLSL_LIGHTING` (wrap-lit). Swimmers are clipped at the water
  line. The far LOD thickens figures by up to x2.1 beyond 220 m so a distant crowd does not sparkle away.
- Draw calls: hero, mid, far, decals (sun-shadow blobs under figures within 130 m, ripple rings round swimmers within 320 m),
  boats = **5**. Instance cap `4000 x app.quality.crowd` (low 1,200, high 4,000); nearest groups first, vignettes before ambient.

## Performance (measured)

| | |
|---|---|
| evaluation, node | 4,014 people in 108 groups at 08:03: 1.0-1.5 ms per frame |
| `people.update`, headless Chromium (software GL, shared box), `--q high` | 4,000 people in one group, 3,776 drawn: median 1.3 ms, worst 2.3 ms |
| real scene, 08:07 at Oklahoma (704 drawn) / 07:54 Battleship Row from 330 m (563 drawn) | 0.6 ms |
| build | all 162 groups, 5,750 people, 194 k segments: 200-235 ms in node; worst single group 15-25 ms (a 150-man carrier crew or Oklahoma) |
| triangles | 3,776 far figures = 136 k; 180 hero + 25 mid at colours = 102 k |

Group shells cost nothing until the camera is within 1.5 km and the clock inside the window; a cut to a new place builds a few
groups in that frame (a few ms each).

## Limitations

- No real shadows: figures neither cast into nor receive the sun shadow map (they stay lit under awnings and in the shade of
  superstructure); the blob decal is flat and is dropped on decks listing more than 5 deg.
- Rigid segments: elbows and knees show small gaps at hero distance closer than ~15 m. No faces, no fingers, no cloth.
- Routing is a rail route on decks and straight lines on land (rejecting buildings and water at the end points, and for the
  airfield rush along the way). Men do not avoid each other, aircraft or vehicles. Boats avoid land (way-point detours) but not ships
  that move, and are simple open hulls drawn by this system (not the ships system's launches).
- Improvised guns (Finn, Hickam, Hunt) have no mount model: the gunner holds the generic long prop.
- Cap-waving on the carriers is not synchronised with individual take-offs. Reactions need `app.plan` at build time.
- Deck figures follow `anchors.decks`; where a kit model has clutter the rectangles do not know about (awnings, boats on chocks)
  men may stand under or against it. Hull walkers assume a box section amidships (they are kept within +-27 % of the length).
- Quay tops are not walkable (Hill's party on the F-8 quays is shown as line handlers on Nevada's own deck).

## Reconstruction notes (assumptions to review)

- **Counts are scaled.** A battleship shows about 115 figures of 1,300-1,500 men (0.62 per metre of length; cruisers 0.36,
  destroyers 0.2): most of a crew was below. Vignette counts follow the dossier where it gives one (checked by `people-check`);
  "hundreds" are shown as 60-150. All interpolated counts are listed in each vignette's `notes`.
- **Alarm times**: each ship's men react at 07:55:30 + up to 70 s (hashed) or 20 s before her first recorded AA activity
  (`ships.json` `aa` keys), whichever is earlier. Base alarms: Kaneohe 07:48:30, Wheeler 07:51:20, Hickam and Ford Island 07:55:20,
  Ewa 07:55:40, Bellows 08:30:30 (from the vignette times in `research/people.json`; seconds interpolated).
- **Sunday routine before the alarm** (men at ease, a colour detail of three aft and a jack party of two forward from 07:50, a
  16-piece band and four Marines on each battleship without her own vignette) is generic, from crowdFacts.routine.
- **After the alarm** half the men on deck run to a hatch and vanish (battle stations below), gun crews of 2-4 per mount man up
  to ~11 % of the figures' worth of AA mounts, the rest carry ammunition or stand by hoses. Which mounts are manned is hashed.
- **Abandon ship** follows `entity.state(t).list`: capsizing ships (Oklahoma, Utah) use the hull-walk; a ship with a magazine hit
  (Arizona) loses everyone within 36 % of her length of the hit at that instant (they simply cease to be drawn), the rest are
  thrown down, lie 25-115 s and go over the side; moored ships that settle more than 4 m upright (West Virginia, California) are
  left gradually 5-40 minutes later. Ships in dock and ships under way (Nevada, Vestal) are not abandoned. Shares (34 % jump
  early, 18 % slide, 48 % walk the hull, a fifth of those slip off later) are invented.
- **Swimmers** head for the nearest shore weighted toward Ford Island, rounding the nearer end of their own ship when the shore
  is on the other side; they do not avoid neighbouring hulls or burning oil. Swimming speed 0.7-1.05 m/s. Oil level is hashed.
- **Respectful staging**: the dead are shown only as figures that fall and lie still (Hickam's two machine-gun crews, Bennion,
  men near Arizona's explosion who lie stunned); no wounds, no bodies in the water (`float_dead` exists but is unused).
- Per-vignette staging assumptions (positions on deck, minute-level timings, who stands where) are in `data/vignettes.json`
  `notes`; all positions marked `posConfidence: low` in the dossier are schematic. Kimmel's lawn, the nurses' quarters, the Marine
  barracks side, Hunt's crater positions, Finn's place on the ramp and the Haleiwa car arrival are interpolated.
- Honolulu is sparse by design: two clusters of 16-18 civilians, the church-goers vignette (26) and 24 men on Ford Island's shore.
- Not staged (52 of 88): indoor scenes, airborne scenes (Fuchida, the Enterprise SBDs), Niihau, events after noon, and vignettes
  that would need props this system does not have (Hoga, Monaghan, the Curtiss crane, fire engines, cars).
