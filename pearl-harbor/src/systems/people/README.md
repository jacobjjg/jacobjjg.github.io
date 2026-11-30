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
| `data/vignettes.json` | all 88 research vignettes; 42 of them staged. **Generated** by `tools/ppl-build.mjs` (research facts + the staging table in that tool). |
| `tools/people-check.mjs` | node checks (continuity, positions, counts, cost). `tools/ppl-plot.py` draws the 2D QA plot. |
| `dev/scenes/ppl_dev.js` | fixture: `case=sheet | formation | deck | apron | carrier | swim | far`. |
| `dev/scenes/ppq_look.js` | close-up fixture: `case=lineup` (every dress at 10 m, action clips with props, a wall throwing its shadow over half of them), `case=list` (contact shadows on a deck listing 24 deg). |
| `tools/pp2-shotlist.mjs` | prints the film's shot list (doc start, duration, id, sim, rig target) to pick `--doc` times of people shots. `tools/pp2-welch.mjs`: where the plan parks Welch's and Taylor's P-40s. `tools/pp2-vegcost.mjs`: cost of the vegetation field per cell near the vignettes. |
| `tools/ppq-who.mjs` | node helper: who is where in a vignette at a sim time (`<vignette id> <HH:MM:SS> [--all] [--decks]`). In node the ships carry one fallback deck rectangle; the real deck rectangles exist only in the browser (dump `entity.anchors.decks` with `shot.mjs --eval`). |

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
| `listVignettes()` | `[{ id, entityId, title, t0, t1 (sim s), staged, present, confidence, camera, people }]` - all 88; `title` is the proper title ("Nevada’s band plays the anthem"); `present` = staged and its ship / place exists in this session; `people` = figure count once built. |
| `getVignette(id)` | the full record of `data/vignettes.json` plus `{ group, entityId, present, standIn, skipped }`. |
| `lookAtVignette(id)` | dev helper: seeks to the vignette's `camera.t` and orbits its entity with the camera hint. |
| `listPeople()` | `[{ id, name, vignettes }]` - the named people (Miller, Fuqua, Finn, Kimmel, Bennion, Young ...); each is a registry entity of kind `person`. |
| `personPosition(idOrName, t, out?)` | global chest position of a named person at sim time `t`, `null` while he is not on stage. Pure function of `t`. |
| `lookAtPerson(idOrName, { t, dist, az, el, fov })` | dev helper: frame a named person. |
| `addGroup(spec)` | add a group at run time. Scripted: `{ id, anchor: shipEntityId | [x, y, z], local?, radius, t0, t1, build(C, G) }` (`build` uses the generators below; `C` = build context). Posted (what the radar system uses for the Opana operators): `{ id, anchor, dress, members: [{ id, pos, headingDeg, pose }], isActive(t), posts(t) -> [{ pos, headingDeg, pose: 'sit_scope' | 'sit_plot' | 'phone' | 'stand' | 'away' }] }`. Re-adding an id replaces the group. |
| `getGroup(id)` | a `Group` (`people`, `boats`, `events`, `t0`, `t1`, `radius`, `getCenter(t)`), ids `vig_<vignette>`, `amb_<ship>`, `amb_<base>`, `amb_town_<id>`. |
| `gen` | the `behaviours.js` module (generators, `Tl`, `deckOf`, `DRESS`, `HAT`, `PROP`); `clips` = clip table. |
| `stats` | `{ groups, active, near, people (evaluated), drawn, hero, mid, far, calls, triangles, cap, built, buildMs, prebuilt }` (`prebuilt`: groups built ahead of a cut by the look-ahead / prefetch) |
| `lod` | `{ hero: 46, mid: 190, far: 1500 }` metres at a 35 deg lens (scaled by focal length); tunable. |

Entities: one per vignette, `kind: 'group'`, id `vig_<id>` (e.g. `vig_nevada_band_national_anthem`), `getPosition(t)` = the group's
anchor (riding the ship when it is on one) **or its subject** when the camera hint names one (`camera.focus: { person: name } | { boat: i }`:
the entity then follows Miller, Finn, the rescue launch ...), `isActive(t)` = the staged window, `name` and `info.title` = the proper title (baked into `data/vignettes.json` from the
interface's editorial table `src/systems/ui/titles.js`), `info: { vignette, title, staged, confidence, posConfidence, count, text, camera }`. Unstaged vignettes are registered too, at their research position.
Named people: `kind: 'person'`, id `person_<name>` (`person_doris_miller`, `person_samuel_g_fuqua`, `person_john_w_finn`,
`person_husband_e_kimmel`, `person_mervyn_s_bennion`, `person_cassin_young`, `person_leslie_v_short`, `person_kermit_a_tyler` ...;
`listPeople()` gives them all), `getPosition(t)` = the man himself (falls back to his vignette's anchor while he is off stage),
`isActive(t)`, `info.vignettes`, `info.title` (= the name). Camera hints are sun-side (`az` 60-200 in the morning): the first hints looked into the glitter and
lost the figures. No events are emitted.

## Timelines and frames (`behaviours.js`)

```js
const tl = C.man({ t, pos: [x, y, z], frame: 0 | 1 | boatFrame, dress: 'navy_whites', hat?, prop?, face?, steady?, name? });   // -> Tl
tl.hold(clip, untilT, faceDeg?)   tl.wait(clip, seconds)   tl.go(clip, [x, y, z], { speed | dur | until, frame, fall, arc, keepFace, prop })
tl.path(clip, points)             tl.oilAt(t, amount)
evalPerson(person, t, group, out) -> bool     // out: x y z, quaternion, clipA/phaseA, clipB/phaseB, blend, hat, prop, oil, water
```
- Segment `{ t0, t1, c, f0, f1, x0..z1, h, len, k, arc, g, g0, g1 }`: frame 0 = global world metres (y from `app.height`, the 1941
  field; +0.03 m on open ground and on the terrain's painted aprons, +0.21 m on aprons only while the installations' raised decals are
  drawn, `?gnddecals=1`). A walk or run across open ground follows the height field between its end points (`g = 1`: ground under
  the man + the end points' clearance, interpolated); a wading or stepping segment never goes below the ground (`g = 2`), frame 1 = model space of the group's ship, resolved every frame with
  `entity.localToWorld(t, ...)`, frames 2.. = the group's boats. A segment whose ends are in different frames (a jump from the rail
  into the water, stepping into a boat) blends the two world positions; `fall` makes the drop quadratic.
- Clip phase: loops (idling, working, playing, cheering) run on `app.time.visual`, so a time-lapse does not make men fidget at
  60 x speed (`group.prepare(t, tv)`; without `tv`, as in the node checks, on sim time); travel clips run on distance covered (one
  cycle per stride: feet do not skate), one-shots on segment progress. Which clip plays, and where the man is, is always a pure
  function of sim time. Consecutive segments cross-fade for 0.35 s (both poses are sent to the shader).
- On a listing deck upright clips stay gravity-vertical (yaw only), lying / sitting clips take the deck's attitude. A man whose deck
  point goes more than 0.3 m under water floats off and treads water.
- **Reactions**: when a group is built, plan impacts and strafing runs near it become events `{ t, x, z, r, dur }`; anyone within
  `r` who is standing or walking ducks 0.25-1.15 s later (hashed): standing men crouch or go prone, runners switch to the crouched
  sprint, then recover. Gun crews, bandsmen marked `steady`, swimmers and the wounded do not react.

Generators (all deterministic from `rng(hash(group id))`; `GEN.car` - a motor car on a timed track with seated riders who get out
and run to their own destinations - is the one vehicle): `formation`, `scatter`, `walkAbout`, `crowdLookUp`, `runOnDeck` (rail
route round turrets and deckhouses), `band` / `colourGuard`, `manStations` (crews at `anchors.aa`), `abandonShip` (`mode: 'jump'`
or `'capsize'` driven by the ship's list history: early jumpers from the high side, sliders off the low side, men over the high
rail who walk the side plating round onto the bottom), `swimAshore` / `findShore`, `swimmers`, `boatCrew` (hull + coxswain + rowers
or passengers on a timed track), `deckCrewCheer` (carrier), `listProfile`, `collectEvents`, `validateGroup`; in `vignettes.js`
`GEN.baseRush` (flight-line guards and mechanics, then the rush from barracks; uses the installations' parking rows and aprons),
`GEN.stretcher` (litter parties: loaded trips with a casualty between the bearers, who is left lying at the dressing station; empty
trips back), `GEN.carry` (one documented casualty carried by named men), `GEN.overboard` (men blown over the side who swim back and
climb aboard), `GEN.pushCrews` (crews of 4-5 heaving at parked aircraft that the battle plan leaves undestroyed).
`deckOf(entity)` wraps `anchors.decks` (weather-deck rectangles within 3.1 m of the lowest large one, or the flight deck); without
anchors a plane at 6 m.

Clips (`crowd_clips.js`): idle, stand_ease, attention, salute, look_up, point_sky, walk, run, sprint_crouch, climb, crouch, prone,
jump, dive, fall, swim, tread, cling, float_dead, gunner, loader, carry_box, stretcher_front / _rear, push, wave_cap, cheer, row_r /
row_l, sit, sit_ground, operate, lie_wounded, lie_dead, collapse_fwd / _back, play, slide, kneel, fire_rifle, hose, haul,
hand_over_hand, phone, sit_phone, direct (an officer pointing men where to go). Dress: navy_whites, skivvies, dungarees, navy_khaki, army_khaki, marine_khaki, band, civilian_m, civilian_f,
jp_deck, jp_aircrew, nurse, dark_uniform, officer_whites, coveralls, pyjamas, evening, army_helmet (colours: `DRESS_COLORS` in
crowd.js, from `research/people.json` crowdFacts.dress: undress whites and white hats, chambray and denim dungarees, light-tan cotton
khaki, skivvies, nurses' whites with skirts, brown Japanese flight suits, white deck-crew fatigues with hashed cap colours). Hats: none,
sailor, helmet (M1917 dish: olive drab on soldiers and Marines, grey on sailors), cap, flying, brim (campaign / field hat, olive
drab felt; straw on civilians), nurse. Props (`PROP_PARTS` in crowd.js, up to three boxes each): cap, rifle, box, instrument, oar,
plank, shell, stretcher, hose, mg (a water-cooled .50 on a pedestal: the improvised gunners' mount; it pivots with the `gunner`
clip), handset, desk (table + seat for a seated figure). Oil-blackened swimmers are any dress with `oilAt`.

## data/vignettes.json

`{ meta, ambient, vignettes: [...] }`. Per vignette: `id`, `researchId`, `title`, `t0`, `t1` (staged window, HST clock strings),
`research { t, tEnd, shipId, baseId, detail, count, countNote, actions, dress, who, outcome, confidence, posConfidence, source }`
(copied from the dossier), `frame` (`{ entity, spot }` or `{ world: anchor }`), `anchor { lat, lon, x, z }`, `fallback` (research
berth pose used as a stand-in deck when the ship entity is absent), `radius`, `cast`, `directives`, `camera { dist, az, el, fov, t }`,
`staged`, `basis`, `notes`. `camera.focus` (`{ person }` / `{ boat }` / `{ role }` / `{ first: true }` / `{ entity }` - another system's entity, e.g. the Opana
set) names the subject the vignette's entity follows. Directives
(`gen`): `men` (n, at, r, dress, steps, name, skin), `band`, `gun` (a crew at an improvised machine gun: the gunner gets the `mg` prop),
`abandon`, `swimmers`, `boat`, `cheer`, `stretcher`, `carry`, `overboard`, `pushCrews`, `line`, `baseRush`, `operators`, `car`
(`{ path: [[anchor, 'HH:MM:SS'], ...], riders: { name, dress, go: [anchor per rider], climb, face, steps } }`). Steps: `{ hold, until, jitter, face }`, `{ go: anchor | { away: m } | { row: base }, r, clip }`,
`{ lookUp }`, `{ wander, until, rest, pause }`, `{ pace, until }`, `{ abandon }`, `{ end }`. Anchors: `{ spot: 'fantail' | 'quarterdeck' | 'forecastle' |
'bow' | 'midships' | 'bridge', dx, dz }`, `{ local }`, `{ hull }` (dry spot on a capsized bottom), `{ obj }` / `{ place }` / `{ apron, u, v }` /
`{ row }` (installations), `{ ship, local, t }`, `{ anchor: true, dx, dz }`. Ship-frame anchors are snapped onto the deck rectangle or
platform of their level (`onDeck`), so nobody stands in the air beside a bridge wing or inside a bulkhead. `ambient`: figures per metre of ship by type, carrier
crews and launch windows, per-base counts and alarm times, town clusters.

Staged (42): Kido Butai deck crews and aircrews manning their aircraft (Akagi; the other five carriers ambient), Ward's gun crews,
Opana operators, Tyler and McDonald (cutaway), Kaneohe ramp and John Finn, church and liberty boats, Ford Island seaplane ramp,
morning colours (ambient on every ship), Nevada's band, Arizona's band, Leslie Short, Oklahoma's hull, Utah capsizing and the Vaessen
rescue party, DeCastro's cutting parties on Oklahoma's bottom, Fuqua on Arizona's quarterdeck, Shapley's Marines, Vestal's men blown overboard and Cassin Young swimming back, Bennion
carried by Miller and White, Doris Miller at the machine gun, Tennessee's hose parties, California's ammunition line, Nevada's line
handlers, Solace's launches, boats in the oil fires, New Orleans / Forgy, Marine Barracks parade ground, Hospital Point nurses, Kimmel at
Makalapa, Hickam flight line / mess hall / parade ground / Hunt's guns / station hospital (Annie Fox), Wheeler tent city and the crews
rolling aircraft clear, Welch and Taylor at Haleiwa, Schofield, Ewa, Bellows, Tripler, church-goers.

## Rendering (`crowd.js`)

- Figures: hero 370 triangles (hip block, torso, neck, jaw and skull, hair, hat, upper / lower arms, hands, upper / lower legs,
  feet, three prop boxes), mid 210, far 36; nothing beyond 1.5 km (at a 35 deg lens). Per vertex: bone, part, hat ring / prop box. Per
  instance (5 vec4): position + scale, quaternion, clip A / phase A / clip B / phase B, blend + dress + hat + prop, oil + skin +
  variation + in-water flag. Clothing volume is added in the shader from the dress flags: sleeves, bell-bottomed trouser legs, skirts
  (nurses, women); hair is flattened under headgear and the back of the skull is hair-coloured.
- The vertex shader fetches the bone's quaternion + translation from the pose texture (32 x 1518 RGBA32F, 33 samples per clip,
  `texelFetch`, nlerp with hemisphere fix), poses the vertex for both clips and mixes. Hats are one mesh reshaped per type; props are
  three boxes shaped per type (riding the prop bone, upright at its pivot, or fixed in the figure's model space).
- **Light and shadow.** `ShaderMaterial` with the atmosphere chunks (log depth, fog), `lights: true` and three.js' shadow-map chunks:
  every figure fragment samples the key light's shadow map (the lookup point is pushed 0.5 m toward the light, so shadow edges do
  not shift) and the cloud-shadow hook (`phCloudShadow`). A man under an awning, behind a turret or in the lee of a hangar is lit by
  the sky only. Figures do not cast into the shadow map (a man is 1.5-3 texels wide in it); instead each one within 130 m gets an
  analytic **contact shadow** decal in the plane he stands on: the silhouette of a standing man (legs, trunk, shoulders, head)
  projected along the sun direction, or a low blob for sitting / kneeling / lying figures. The plane is the ground, the deck (the
  decal carries the deck's normal: shadows stay on a listing deck and stretch or shrink as it heels), the side plating or the bottom
  of a capsized hull. Its darkness is the direct share of the light on that surface (from `env.sunColor` / `env.ambientSky`), and it
  fades where the shadow map or a cloud already shades the spot. Swimmers are clipped at the water line and get faint, broken ripple rings (weaker on oil).
- The far LOD thickens figures by up to x2.1 beyond 220 m so a distant crowd does not sparkle away.
- Draw calls: hero, mid, far, decals (contact shadows within 130 m, ripple rings round swimmers within 320 m), boats = **5**, plus
  **1 for cars** while one is in range (only Welch and Taylor's Buick at Haleiwa, 08:21:36-08:32); no shadow-pass draws. Boats and
  the car are lit like the figures: the sun term is shaded by the shadow map and the cloud shadows (`phDirect()`).
- Car: a late-1930s sedan in boxes (body, bonnet, glass cabin with painted roof, wings, bumpers, octagonal wheels), 140 triangles,
  same shader as the boats (`PH_CAR` define); it stands on `app.height` (no pitch on slopes, wheels do not turn).
- Live relief: `app.quality.dyn.crowd` (frame-time governor, <= 1) scales the figure cap every frame.
- Look-ahead (documentary playback): in the last 8 s of a shot the groups around the next shot's rig target at its first sim time are
  built, one group per frame (a group build is 1-25 ms), so the cut does not stall on a crowd build (builds are deterministic: when one happens never changes
  the picture). Instance cap `4000 x app.quality.crowd` (low 1,200, high 4,000); nearest groups first, vignettes before ambient.
- On tiers without shadows (`low`) the shadow lookups compile away and figures are lit as before.

## Performance (measured)

Measured in the polish round on a shared 4-core box under heavy load (load average 12-15, software GL); the same shot measured
12 ms before the round's changes, so absolute times here are several times what an idle machine gives.

| | |
|---|---|
| evaluation, node | 4,011 people in 95 groups at 08:03: best 0.98 ms, median 1.5-2.2 ms per frame (`people-check` asserts on the best of 30 frames) |
| `people.update`, assembled scene, headless Chromium, `--q high`, 56 vignette shots | 0.1-4.9 ms with 0-1,131 figures drawn; 7-26 ms on the first frame after a cut that builds several groups (Oklahoma: 11 ms) |
| draw calls | **1-5** in every shot (hero, mid, far, decals, boats); no shadow-pass draws |
| triangles | 0.8-82 k (worst: Arizona's fantail at colours, 66 hero + 97 mid + 968 far figures) |
| build | all 167 groups, 6,289 people, 218 k segments: about 770 ms in node under load (200-235 ms on an idle machine before the round, with 5,750 people); worst single group 74 ms (Oklahoma) |
| fragment cost | one 5-tap PCF shadow lookup + the cloud-shadow lookup per figure / decal fragment (figures cover little of the screen) |

Second round (pp2), same loaded box (load average 10-12, three headless browsers at once), full application, all systems:

| | |
|---|---|
| evaluation, node (`people-check`) | 4,009 people in 95 groups: best 0.9-1.4 ms; cost ratio to the calibration workload 0.35-0.54 (asserted < 1.6) |
| `people.update`, 8 consecutive frames, `--q medium` | Arizona's fantail 07:54:30, 1,106 drawn: 1.4-6.0 ms (median 3.2); fb_miller_gun, 299 drawn: 0.8-1.6 ms; Oklahoma 08:03:30, 732 drawn: 0.8-8.9 ms (first two frames 8.9 / 3.9) |
| `people.update`, 8 consecutive frames, `--q high` | Arizona's fantail 1,106 drawn: 0.9-3.2 ms (median 1.45); Oklahoma 732 drawn: 0.7-2.0 ms; fb_miller_gun 299 drawn: 0.6-1.3 ms, with 5.1 / 8.6 ms on the two frames that built a group of the next shot (look-ahead) |
| draw calls / triangles | 1-5 (+1 while the Buick is in range); 0.5-82 k triangles in 60 vignette and film frames |
| ground following | one `app.height.at` per walking / running man on land per frame; deck figures unaffected |
| look-ahead | one group build per frame while a documentary shot plays: the groups active at the next shot's first sim time within figure range of its camera or 700 m of its target (`app.prefetch`, docs/PERFORMANCE.md 5a; falls back to the director's next shot in the last 8 s without it); never on a cut frame (`stats.prebuilt`) |

The 1.5 ms target holds as a median at `high` for the heaviest crowd (1,100 figures) and in scenes up to about 500 figures; single
frames on this loaded box reach 2-6 ms, and a look-ahead group build costs one 5-9 ms frame before a cut (instead of the cut frame).

Group shells cost nothing until the camera is within 1.5 km and the clock inside the window; a cut to a new place builds a few
groups in that frame.

## Limitations

- Contact shadows are analytic decals, not shadow-map casts: they do not fall on other figures, on bulkheads or over a deck edge,
  overlapping shadows darken twice, and they follow the stance (standing / low), not the limbs. On terrain the plane is horizontal.
- Figures do not receive shadows on the `low` tier (no shadow map there).
- Rigid segments: elbows and knees show small gaps at hero distance closer than ~15 m. No faces, no fingers, no cloth.
- Routing is a rail route on decks and straight lines on land (rejecting buildings and water at the end points, and for the
  airfield rush along the way). Men do not avoid each other, aircraft or vehicles. Boats avoid land (way-point detours) but not ships
  that move, and are simple open hulls drawn by this system (not the ships system's launches).
- Improvised guns (Finn, Miller, Short, Hickam, Hunt, the Marine barracks) are one generic water-cooled .50 on a pedestal; no tracer or
  muzzle flash is drawn here (the weapons system owns AA fire). Ship AA mounts are the ship kit's own models.
- Aircraft do not move when the push crews heave at them (the aircraft system owns parked aircraft): the men rock them 0.4 m.
- Cap-waving on the carriers is not synchronised with individual take-offs. Reactions need `app.plan` at build time.
- Deck figures follow `anchors.decks`; where a kit model has clutter the rectangles do not know about (awnings, boats on chocks)
  men may stand under or against it. Hull walkers assume a box section amidships (they are kept within +-27 % of the length).
- The car is the only vehicle: no trucks, fire engines or tractors (Kaneohe, Hickam); Kimmel's car and the Opana truck are not drawn.
- Quay tops are not walkable (Hill's party on the F-8 quays is shown as line handlers on Nevada's own deck).
- No ladders: men change deck level (and Vestal's swimmers climb her side) along straight lines.
- Interiors are not modelled. The Information Center (Tyler) is a cutaway in the open; other indoor scenes are not staged.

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
- Not staged (46 of 88): indoor scenes, airborne scenes (Fuchida over the harbor, the Enterprise SBDs), Niihau, events after noon,
  and vignettes that would need props this system does not have (Hoga, Monaghan, the Curtiss crane, fire engines, cars, trucks).
- **Added in the polish round (all interpolated in detail):**
  - *Bennion and Miller*: Bennion falls at 08:08 on the open bridge platform; at 08:10:20 Miller and Lt Cdr White carry him on a
    litter about 8 m to the platform's port forward corner ("a sheltered spot"), then go to two machine guns on the superstructure
    deck abaft the foremast (08:12-08:27). The ship model has no .50-calibre mounts; the people system draws two pedestal guns.
    Miller's and White's figures are handed over between the two vignettes at 08:11 (a few metres' jump, hidden by the change of deck).
  - *Vestal*: at 08:06:07 24 men (for "about 100") are thrown over the starboard (channel) side; three in four swim back and climb
    the plating amidships within two to three minutes, Cassin Young first, who then orders the men at the rail back to their stations
    until 08:14. The ambient generator no longer treats the blast as Vestal's own magazine explosion.
  - *Hickam mess hall*: bomb taken at 08:01; 46 men run out of the barracks, 10 wounded lie outside, four litter parties carry
    casualties about 220 m to the station hospital lawn. *Station hospital (Annie Fox)* and *Tripler*: nurses moving between wounded
    who arrive over an hour, litter parties, medics, volunteer wives / blood donors; lawn positions and all counts are schematic.
  - *Information Center*: a CUTAWAY. Tyler sits at a table with the handset 07:20-07:22:30, McDonald walks over from the
    switchboard; both stand in the open at the radar system's Information Center position because the building is not modelled.
  - *Kido Butai*: 29 aircrew in brown flight suits cross Akagi's deck to the aircraft pack 05:46-05:56 and climb in. Deck crews wear
    white fatigues; about 45 % of their caps are khaki, red, yellow or blue (hashed) - the brief asked for coloured caps, the dossier
    only says "soft caps" (confidence low).
  - *Colours*: on every ship the two-man ensign detail runs the flag up for 9-14 s at the alarm before leaving the fantail (the
    record gives 08:00 for colours and has several ensigns flying through the attack; the hasty hoist is an inference).
  - *Looking up*: 55 % of the men on deck stop and look or point at the sky for 3-10 s before running to their stations (was 25 %).
  - *Wheeler and the other fields*: crews of 4-5 heave at parked aircraft that the battle plan leaves undestroyed (Wheeler six
    crews from 07:59, ambient fields 1-3 crews from 2.5 minutes after their alarm); lone men pushing nothing were removed.
  - *Litters*: every loaded trip of a stretcher party carries a casualty (no wound drawn) who stays lying where he is set down.
- **Added in the second round (pp2; interpolated in detail):**
  - *Welch and Taylor*: a dark late-1930s sedan stands for the Buick of the research ("drive a Buick 16 km"; model, colour and who
    drove are not in the dossier, Taylor is put at the wheel). It comes up behind the Haleiwa P-40 row from the south-west end of the
    strip 08:21:36-08:22:08 and stops 16 m behind the last two aircraft, the ones the battle plan flies as `us_p40_welch` /
    `us_p40_taylor`; the pilots, in dinner-dress trousers and white shirts, get out, run to the port wing roots and climb in by 08:22:22.
  - *Doris Miller*: the two .50-calibre pedestal guns are on the outboard platforms of the superstructure deck (port: Miller and
    Delano; starboard: White) between the 5-inch mounts, 12 m abaft the conning tower; the first staging put them on the centreline
    deck where the boats on chocks hid them.
  - *Forgy*: the hand line (34 men) runs along New Orleans' port main-deck walkway to the forward port 5-inch mount, with Forgy
    pacing beside it; the first staging ran it through the boat stowage.
  - *Feet*: walks over open ground follow the 1941 height field; on the terrain-painted aprons men stand on the surface.
  - *DeCastro's cutting parties* (newly staged): three parties of yard workers and sailors (14 figures for about 20) kneel at their
    cuts on Oklahoma's upturned bottom from 09:30 / 10:05 / 11:20 to 18:30 (start times of the second and third interpolated); the
    hoses, compressors on Maryland and chipping hammers are not drawn. Hull-spot men now stay on the plating (they were snapped onto
    the submerged deck and trod water).
  - *Airfield rushes* (Ford Island ramp, Hickam flight line, Kaneohe, Ewa): a vignette's men go to the parking rows within its radius
    + 60 m of its anchor (`rowsWithin`), not to every row of the base (Ford Island's spread over 950 m).
  - *Gun pits ashore* (Hunt's guns, the Marine barracks gun, Finn) are moved to the nearest spot clear of building footprints.
  - *Akagi's deck crews* bunch in knots along the deck edge (a hashed wave on the spacing, up to three deep) instead of an even file.
  - *Opana*: the vignette entity follows the radar system's `opana_radar` (the research anchor is 140 m off the modelled set).

## Round 5 fixes (fb5)

- `line` directive: optional `every` (seconds between successive men; default 1.5).
- `stretcher` directive: optional `bRow { step: [x, z], row: [x, z], perRow }` lays the casualties set down at `b` in spaced rows,
  one slot each in the order the parties arrive (default: scattered within `rb`).
- naval_hospital_nurses: the 12 wounded are three rows of four lying men (4 m apart, rows 3.4 m apart, arriving 08:27 - 08:45)
  and the litter parties set theirs down in two more rows; they had been scattered within 16 m and lay through each other.

## Round 6 fixes (fw6)

- **Distant swimmers (g3-08, br_oil).** Beyond 70 m a swimmer also draws decal type 3: an UPRIGHT, camera-facing patch of broken
  white water held at about 4 px (`SPLASH = { near: 70, far: 800, px: 4, minM: 1.4, alpha: 0.75 }`, dimmer in oil). A flat
  patch on the water is foreshortened to under a pixel from the film's low cameras. In br_oil (doc 880.8) only one swimmer is
  within 200 m of the camera (now a white speck); the others in frame are 480-750 m away near the fire, so the line still needs
  a closer framing (director).

## Round 7 (gr7)

- **Hero detail** (`PH_HERO` material for the hero LOD, medium and up; `low` keeps the shared material; no extra draw call):
  clothing and face painted in the fragment shader from the rest-pose position (so it rides the limbs): belts with a brass
  buckle on tucked-in dress (dungarees, khaki, Marines, Army, civilians, evening), the undress jumper's V-neck over the white
  undershirt, the lower edge of its collar flap and its waistband (whites, bandsmen), breast pockets with flaps and a button
  placket on khaki and chambray shirts, rolled-up dungaree cuffs, cloth folds on trousers, brows / eye sockets and a mouth line.
- **Helmets later in the morning**: every man of a ship's gun crew (`manStations`) changes his white hat for the grey M1917
  steel helmet 3-12 minutes (hashed per man, without touching the group's random stream: positions and timings unchanged)
  after he closes up at the gun (`p.helmetT`, evaluated in `evalPerson`: a pure function of sim time). Interpolated: the
  dossier does not time when helmets reached the guns.
