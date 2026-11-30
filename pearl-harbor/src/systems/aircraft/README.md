# aircraft - every aircraft of the battle plan, from sim time alone

System id `aircraft`, update order 40. Procedural models (no model files), an instanced renderer, and the system
that feeds it from `app.plan` each frame. Nothing is remembered between frames.

```
index.js            the system: plan binding, per-frame feed, shadows near the ground, API          (this pass)
glints.js           gun muzzle flashes + exhaust flames, one additive draw call
blobs.js            projected planform shadows on ground / sea where the shadow map does not reach, one draw call
smooth.js           stateless attitude smoothing for near aircraft (renderer-free)
renderer.js         AircraftRenderer (instanced, LODs, propeller discs, far specks), buildAircraft(), AIRCRAFT_TYPES, resolveVariant()
planekit.js         Kit: the modelling kit (bodies, aerofoil surfaces, canopies, joints, propellers ...)
planekit_parts.js   shared parts: Type 91 torpedo, bombs, drop tank, radial engine, nacelle, floats, hook, marking layouts
planekit_shader.js  one patched MeshStandardMaterial for every type / LOD: camouflage, weathering, markings, wrecks, joints
planekit_atlas.js   palette texture (scheme rows) and the SDF glyph atlas for tail codes
palette.js          colours, carrier markings (CARRIERS), SCHEMES
types/*.js          one module per type: `meta` + `build(k)`; types/index.js registers them and their aliases
```
Dev fixtures: `dev/scenes/air_one.js` (one aircraft), `air_sheet.js` (type sheet), `air_lod.js`, `air_form.js` (nine-plane
chutai through the renderer), `air_wreck.js` (intact / burnt / broken), `air_perf.js` (renderer stress),
`acw_perf.js` (synthetic plan: 400 flights + 400 parked through the system; `window.__acwPerf()`),
`acq_fix.js` (synthetic plan for visual review without the battle builders: three arrowheads at 3,000 m, a torpedo
plane 20 m over the loch, a Zero over Hickam's apron, a Val in its dive, every type in flight and parked intact /
burnt / broken; `window.__acq.chase(id, right, up, back, fov)`, `.park(type, state, dist, az, el)`, `.stats()`).
Node helpers: `tools/acq-info.mjs` (what the real plan holds: types, ids, phases, parked rows and fates),
`tools/acq-jitter.mjs` (film-rate smoothness of every flight's attitude and position; `--smooth 0.12` tests what the
renderer draws).

## The system (`index.js`)

```js
const air = app.getSystem('aircraft');
air.renderer            // the AircraftRenderer (air.renderer.stats: added, hero, mid, far, speck, culled, discs, buckets, cpuMs)
air.stats               // { flights, parked, static, glints, blobs, cpuMs }  numbers of the last frame (cpuMs = the whole update)
air.blobs               // BlobShadows (blobs.js)
air.tuning              // TUNING (below), live
air.types               // AIRCRAFT_TYPES
air.buildAircraft(type, opts)   air.resolveVariant(type, variant)   air.variantFor(flight, plan, leaderIdSet)
```
It tolerates no plan, the demo plan, a plan replaced at run time (`app.plan !== bound plan` is checked every frame)
and `plan-ready` events (the per-plan tables are rebuilt; the renderer is re-created only when a type needs more
instances than it was built for).

What is drawn at sim time `t`:

| source | rule |
|---|---|
| `plan.flights` with `t0 <= t <= t1` and `state(t).phase !== 'gone'` | position / quaternion from the flight's getters at exactly `t` (an aircraft on a carrier deck therefore follows the ship exactly: the plan's attach segment and the ship are evaluated at the same time) |
| `state(t).load` | the weapon is visible until release (`'torpedo' 'bomb800' 'bomb250' 'bomb60'`, any key of `AIRCRAFT_TYPES[type].loads`) |
| drop tank | the plan's `state(t).load === 'tank'` (battle/crews.js: every Japanese `a6m` from the deck until `info.tankRelease`, null = kept). Only for a plan without tank state (no `info.tank` / `info.tankRelease`: dev scenes, older plans) the renderer infers it: shown until `dropTankLead` (40 s) before the first `attack` phase found on a 15 s scan |
| attitude | aircraft nearer than the mid-LOD distance are drawn with `smoothQuaternion()` (seven taps over +-`smooth` s, see below); farther ones and aircraft on a deck use the plan's quaternion as it is |
| `state(t).gear / flaps / hook / brake` | passed through (0..1) |
| propeller | `throttle <= 0.01` stopped (blades), idle = `tuning.idleProp` (blades through a faint disc), full power = disc; an aircraft in the air never shows less than 0.5 |
| canopy | open in phases `deck` and `takeoff` |
| `plan.parked` | static instance at `pos` (wheels on the ground: the type's resting height and pitch are added; seaplanes on water float, on land they sit on beaching gear); at `fate.t`: `burned` -> wreck 1 (burnt out: undercarriage gone, centre section a heap of ash, skin burnt through, wings and tail sagging), `destroyed` -> wreck 2 (one undercarriage leg collapsed so the aircraft lies on a wing tip, back broken behind the wing, tail lying skewed), `damaged` -> unchanged |
| flights with `fate.kind === 'landed'` after `t1` | left where they stopped, propeller still |
| flights with `fate.kind` `crashed` / `shot_down` whose last position is on land and within 30 m of the ground | a wreck at the crash site after `t1` (heading = last direction of flight): `shot_down` -> burnt out (1); `crashed` with a `fate.cause` that mentions burning -> burnt in two on its wheels (3, Swenson's B-17C at Hickam); other crashes -> broken (2) |

Markings (`variantFor`): Japanese aircraft take `unit` (or `info.carrier`) as the carrier (`akagi kaga soryu hiryu
shokaku zuikaku tone chikuma` pick prefix and fuselage bands; an unknown unit falls back to Akagi's bands), `tail`
as the full tail code when it contains letters (`'AI-311'`) or as the aircraft number; command stripes from
`info.stripes` (0..3) or `info.command` (`'hikotaicho'` 3 | `'buntaicho'` 2 | `'shotaicho'` 1). When the plan names its
leaders (any flight with `info.command`: battle/crews.js gives it to the 29 leaders the dossiers name) nobody else wears
stripes; only for a plan without command titles are they inferred: 2 for the leader of a plan group with more than one
member, 1 for a flight other flights name as `leader`, 0 for wingmen. US aircraft:
`tail` is the number, `info.unitCode` (or a `unit` of at most four characters) the unit text. `info.scheme` selects
a camouflage scheme. Parked aircraft: `info.tail`, `info.unitCode`, `info.scheme` (a deterministic number otherwise).
US Navy / Marine side codes are composed by `navyCode(unit, number)` (renderer.js): `6-S` + 4 -> `6-S-4`, `21P` + 7 ->
`21-P-7`, a Marine squadron given by number takes its mission letters (`232` -> `232-MB-4`, `211` -> `211-MF-7`,
`252` -> `252-MJ-1`); at most eight glyphs (two-digit numbers of Marine squadrons drop the first hyphen).
White fuselage bands and command stripes (Shokaku, Zuikaku) on grey aircraft carry a thin red edging (`MARK_BIT.EDGE`).

Level of detail: the renderer chooses by projected span; aircraft inside the hero distance are handed over
nearest-first so the per-type hero capacity (24) always goes to the closest ones.
Shadows: a type's hero / mid meshes cast shadows only while one of its aircraft is within `shadowRange` of the camera
and lower than `shadowAgl` above the ground (parked aircraft always count).
Blob shadows (`blobs.js`): every flight lower than `blobAgl` above the ground or sea (not in phase `deck`) and every
parked / landed / wrecked aircraft within `blobRange` gets its planform (wing, fuselage, tailplane) projected along
`env.sunDir` onto the ground (terrain height and slope from `app.height`) or the sea, with the sun's penumbra
(softness grows with the slant distance, so a shadow dissolves by about 150 m above ground at a low sun) and a
darkness derived from `env.sunColor` / `env.ambientSky`. Where the sky system's shadow map covers the aircraft
(`sky.shadow.center / radius / texel`: inside the area, texel finer than about 1/14 span, aircraft at hero / mid LOD
and inside `shadowRange`) the blob fades out and the real shadow is used. The ocean does not receive shadow-map
shadows, so over water the blob is always used (x `blobWater`). No blobs when the sun is below 2.6 degrees.
Attitude smoothing (`smooth.js`): `smoothQuaternion(flight, t, half, out)` = normalised weighted sum of
`getQuaternion` at seven times in `t +- half` (triangle weights). Pure function of `t`; a bank step at a segment
join (up to 14 degrees in one 24 fps frame in the first wave's strafing roll-ins, see `tools/acq-jitter.mjs`)
becomes a roll spread over a quarter second (largest frame-to-frame change 3.2 degrees).
Glints: while `state(t).firing` a flickering four-pointed flash at each gun anchor (within `glintRange`); before
sunrise (`env.dayFactor < exhaustDay`) a small flame at each exhaust of a running engine (within `exhaustRange`).

`TUNING`: `heroRange 1.25`, `shadowAgl 260 m`, `shadowRange 3500 m`, `glintRange 2200 m`, `exhaustRange 700 m`,
`exhaustDay 0.6`, `idleProp 0.28`, `blobAgl 240 m`, `blobRange 7500 m`, `blobWater 0.5`, `smooth 0.12 s`,
`dropTankLead 40 s` (fallback rule only), `deckHeroRange 150 m` (aircraft spotted on a flight deck farther than this are drawn at most at the mid level: a full deck at ln_deck was 300 k triangles of hero aircraft; `renderer.add({ maxDetail })` is the per-instance cap, 2 hero / 1 mid / 0 far).

### Performance (measured, headless software GL on a shared machine)
Real plan (409 flights, 316 parked), `--q high`, 960 x 540, systems `battle,ships,sky,terrain,aircraft`, 60 updates
timed after 8 warm-up updates (average / minimum; the machine ran at a load of about 11 on 4 cores, so the minimum is
the uncontended figure and the average includes pre-emption):

| sim time, camera | update ms avg / min | flights / parked processed | draw calls (+ shadow casters) |
|---|---|---|---|
| 07:57 harbor wide (1,900 m up) | 1.88 / 0.6 | 396 / 316 | 2 (+0): 329 specks, 29 blobs |
| 07:57 low over the loch | 2.62 / 0.7 | 396 / 316 | 6 (+0): 27 far, 219 specks, 140 blobs |
| 08:10 harbor wide | 1.66 / 0.5 | 393 / 316 | 2 |
| 09:05 harbor wide / low | 0.81 / 0.4, 1.02 / 0.5 | 391 / 316 | 2, 3 |
| 05:55 decks full, 700 m / 160 m from Akagi | 0.31 / 0.1, 0.38 / 0.1 | 199 / 0 | 4, 5 (+2) |
| 06:15 (first wave airborne, forming up) | 0.25 / 0.1 | 202 / 0 | 0 in view |
| 07:50 low over Wheeler's line | 3.26 / 0.6 | 397 / 316 | 4 (+1) |

(measured before the early frustum test for far flights was added, which removes the attitude / state getters of
out-of-view aircraft). Of the update, the renderer's own `end()` is 0.03-0.25 ms; most of the rest is the plan's getters
(position 0.1-0.3 ms, attitude 0.15-0.55 ms, state 0.05-0.3 ms for all active flights, formation members being the
dearest). Draw calls: one per (type, LOD) bucket in view + 1 hero glazing per type + 1 propeller discs + 1 specks
(the renderer merges LODs to stay within `maxDrawCalls` 40) + 1 glints + 1 blob shadows; the shadow pass adds one per
hero / mid bucket of a type with an aircraft near the ground. All of a plan's types are built at bind time (about
0.3 s once) so that a type's first appearance does not cost a 20-60 ms hitch.
Synthetic stress (`dev/scenes/acw_perf.js`, 400 flights + 400 parked): 1.14 ms per update in the previous pass.

Draw order of the transparent parts: blob shadows -90 (after the ocean at -100), hero glazing -5, specks 1 (they write
depth, so the cloud composite and smoke sort against them like against geometry), propeller discs 955 and glints 956
(after smoke at 900 and the cloud composite at 860 / 950, which writes its own depth).

## AircraftRenderer (`renderer.js`)

```js
const r = new AircraftRenderer(app, { capacityPerType = 64 | { a6m: 80, default: 32 }, heroCapacity = 24,
                                      shadows = 'near' | 'all' | false, maxDrawCalls = 40, types = null, maxAircraft = 1024 });
r.begin();
r.add({ type, position /* Vector3, global, centre of gravity */, quaternion, variant, load, gear, prop, wreck,
        flaps, brake, canopy, hook, crew, beach, alpha });        // -> false when the type is unknown or the list is full
r.end(camera);            // cull, choose LODs, write instance buffers
r.stats; r.lodPx; r.root /* Group in app.world, re-anchored near the camera every frame */; r.dispose();
```
- `type`: `a6m b5n d3a e13a p40 p36 b17d b17e b18 a20 pby sbd f4f sb2u os2u soc j2f cub` or an alias (`zero kate val
  jake b17 b17c catalina dauntless wildcat vindicator kingfisher seagull duck civil trainer j3 p40b p40c p36a b18a a20a
  pby5 sbd2 sbd3 f4f3`); `resolveType(name)` returns the id or null.
- `variant`: `{ carrier | unit, number | tail | code, leader (0..3 | 'hikotaicho' ...), scheme, seed, ring }`. Keep the
  same object from frame to frame: the resolved marking parameters are cached on it (`variant.__ac`; delete that
  after changing a variant in place).
- `load`: string, string[] or `{ station: bool }`; `gear` 0 up .. 1 down; `prop` 0 stopped .. 1 full; `wreck` 0 | 1
  burnt out | 2 broken, lying on one wing | 3 burnt in two behind the wing, standing on its wheels (parked attitude expected); `flaps`, `brake` (dive brakes), `canopy`, `hook` 0..1;
  `crew` bool (default: `prop > 0` and not a wreck); `beach` bool (beaching gear of seaplanes); `alpha` speck fade.
- LODs by projected wing span in pixels (`lodPx`: hero 150, mid 34, far 5, cull 0.2, scaled by quality tier):
  hero (4-8 k triangles, glazing with crew), mid (about 1-1.7 k), far (100-240), then a two-triangle speck.
- Propeller discs: a faint veil (blade area / circumference) plus soft stroboscopic blade ghosts; Japanese naval
  propellers show polished faces from the front and dark painted backs from behind; a thin red (US: yellow) tip band.
- Glazing: hero canopies are a separate transparent mesh (dark glass, alpha rising at grazing angles and with
  highlights) with opaque frames of true width (4 cm); at mid / far LOD the glass is an opaque dark reflective
  surface with the same frame lines, so the tone does not change at the LOD switch. Canopy line field: 1 at a frame
  that begins a panel, 2 at a frame that ends it, 1.5 elsewhere; a field that is constant over a panel draws nothing.
- Under surfaces: the local fill (0.34 x the sky ambient) is set to 0 since lighting round 2 (`planekit_shader.js`, the factor in
  `FRAG_ENV_FALLBACK`): the sky system's environment cube now holds the ground / sea bounce and the cloud light, so undersides get
  the same ambient as every other material (down-facing irradiance about 0.08 of the sun's at 07:55, slightly warm).
- Specks are double-sided (seen from below their screen-space basis is mirrored).
- One `InstancedMesh` per (type, LOD) with per-instance attributes `iA..iD`, one for all propeller discs, one for
  all specks. Instance matrices are written relative to `r.root.position` (camera snapped to 1024 m).

`buildAircraft(type, { app, detail = 2, variant, load, gear, prop, wreck, flaps, brake, canopy, hook, crew, beach, shadows })`
returns a Group (model frame: nose -Z, right wing +X, origin at the centre of gravity) for close-ups and static
props; `group.userData = { type, setState(partial), state, anchors, ground, triangles }`.

`AIRCRAFT_TYPES[id]`: `{ name, side, span, length, height, cruiseKn, maxKn, crew, gearTrack, propDiameter, engines,
schemes[], loads[], fixedGear, floatplane, water: { y, pitch } | null, ground: { y, pitch } /* resting attitude: height
of the origin above the ground, nose-up degrees */, anchors: { engines[], cockpit, wingTanks[], guns[], exhausts[],
loadStations{} } /* model space */, triangles: [far, mid, hero] }`.

| id | type | triangles far / mid / hero | schemes | loads |
|---|---|---|---|---|
| a6m | Mitsubishi A6M2 Model 21 | 130 / 1071 / 4186 | ijn_ameiro | tank |
| b5n | Nakajima B5N2 | 152 / 1349 / 5922 | ijn_green, ijn_green_brown, ijn_green_grey, ijn_green_redtail | torpedo, bomb800, bomb250, bomb60 |
| d3a | Aichi D3A1 | 154 / 1383 / 5328 | ijn_grey, ijn_grey_redtail | bomb250, bomb60 |
| e13a | Aichi E13A1 | 194 / 1067 / 4482 | ijn_grey | - |
| p40 / p36 | Curtiss P-40B/C, P-36A | 150 / 1099 / 4078, 114 / 954 / 3698 | army_od (p36 also army_metal) | - |
| b17d / b17e | Boeing B-17C/D, B-17E | 152 / 1742 / 8000, 164 / 1782 / 7876 | army_metal, army_od | - |
| b18, a20 | Douglas B-18, A-20A | 152 / 1306 / 5632, 160 / 1214 / 5276 | army_od (b18 also army_metal) | - |
| pby | Consolidated PBY-5 | 240 / 1582 / 6520 | navy_bluegray, navy_lightgray | depth |
| sbd, f4f, sb2u | SBD-2/3, F4F-3, SB2U-3 | 126 / 1064 / 4350, 102 / 862 / 3654, 130 / 1068 / 4230 | navy_bluegray, navy_lightgray | sbd: bomb500, bomb100; sb2u: bomb500 |
| os2u, soc, j2f | OS2U, SOC, J2F | 186 / 1006 / 3906, 178 / 1178 / 4336, 222 / 1394 / 5324 | navy schemes (j2f also navy_prewar) | - |
| cub | light civil trainer | 136 / 950 / 3192 | civil_yellow, civil_blue, civil_red | - |

## The kit (`planekit.js`), for adding a type

A type module exports `meta` and `build(k)`; register it in `types/index.js` (`MODULES`, optional `ALIASES`).
```js
export const meta = { id, name, side: 'jp'|'us'|'civ', nat: 'jp'|'army'|'navy'|'civil', span, length, height, cruiseKn, maxKn, crew,
  gearTrack, propDiameter, engines, schemes: [...], loads: { torpedo: VIS.LOAD_A, ... }, loadAlso, fixedGear, floatplane,
  water: { y, pitch }, defaultUnit, wreck: { rootX, zA, zB }, marks: ijnMarks({...}) | usArmyMarks({...}) | usNavyMarks({...}) };
export function build(k) { ... }      // called once per level of detail: k.detail 0 far, 1 mid, 2 hero (k.far, k.hero)
```
Kit calls: `k.body({ st: [[z, y, halfW, up, down, opts]...], deck, lines, dem, capA, zPart })` lofted fuselages / floats,
`k.surf(...)` aerofoil surfaces (taper, dihedral, tips, control-surface lines), `k.canopy(profile, o)`, `k.crew(x, y, z)`,
`k.lathe`, `k.tube`, `k.ellipsoid`, `k.box`, `k.plate`, `k.cowl`, `k.prop({ c, dia, n, spinner, chord })` (registers a
spinning disc), `k.gearLeg`, `k.wheel`, `k.tailWheel`, `k.joint({ pivot, axis, a0, a1, ch: CH.GEAR|FLAP|BRAKE|CANOPY|HOOK|PROP|AUX })`
for animated rigid sub-parts (at most 24 joints), `k.with({ part: PART.X, vis: VIS.X, mirror }, fn)`, `k.at({ t, rx, ry, rz, s }, fn)`,
`k.anchors` (fill `cockpit`, `wingTanks`, `loadStations`; guns / exhausts / engines are recorded by `gun()`,
`exhaustStubs()`, `k.cowl` / `nacelle()`), `k.finish()` -> `{ geometry, glass, joints, props, anchors, ground, beach, bellyY, triangles }`.
Vertex format: `aA = (part id, upper/lower camouflage field, line field X, line field Y)`, `aB = (shade, joint + 1,
visibility group, flag)`; per-instance `iA = (scheme row, seed, visibility bits, wreck)`, `iB = (gear, flap, brake,
canopy)`, `iC = (hook, prop angle, aux, -)`, `iD = (code glyphs 1-4, 5-8, second line, marking bits)`.
Visibility groups (`VIS`): `GEAR`, `BLADES` (static blades, hidden when the disc takes over), `LOAD_A..D`, `BEACH`, `CREW`.

## Limitations
- Blob shadows are flat quads tilted to the terrain slope: they do not wrap over buildings, ships or sharp relief,
  and where the shadow map and the blob hand over (texel about 1/28 .. 1/14 of the span) both are partly visible.
  Aircraft on carrier decks get no blob (the deck is not the sea); the shadow map covers them when the view is close.
- Attitude smoothing applies inside the mid-LOD distance only; at the hand-over distance an aircraft that happens to
  be in a bank step shows the unsmoothed attitude one LOD further out (sub-pixel at that size). Positions are not
  smoothed: `tools/acq-jitter.mjs` still reports one-frame velocity steps (30-48 g for one 24 fps frame) on some
  formation members of the first wave - a battle-kit matter (rigid formation offsets on a leader whose track kinks).
- The drop-tank rule knows only the plan's phases: a Zero whose first `attack` phase is a strafing run 100 km from its
  launch point keeps the tank until 40 s before it; the falling tank is not drawn.
- The exhaust-flame positions come from one anchor per engine bank (mirrored); multi-engine types without exhaust
  anchors (B-17, PBY) use a point under each engine. The flames were only checked with the daylight override
  (`tuning.exhaustDay = 5`), not in a real pre-dawn launch (the demo plan launches at 07:50).
- A propeller disc in front of smoke that lies between it and the camera is drawn over the smoke (discs are drawn
  after the smoke so that they are right against cloud); the disc is faint, the error small.
- Flights farther than 4 km that are outside the view frustum are skipped before their attitude and state are
  evaluated: their blob shadow is not drawn even if it would fall inside the frame.
- Hero ordering sorts only the candidates inside the hero distance; mid / far capacity overflows fall back to the next
  LOD or a speck in plan order.
- A `landed` aircraft stays for the rest of the day; a `recovered` carrier aircraft disappears at `t1` (struck below).
- Wrecks of aircraft that crash into water or blow up in the air are not drawn (fx shows the crash).
- Type ids unknown to the renderer are skipped with one console warning.

## Reconstruction notes
- Drop tanks: the dossier says first-wave Zeros carried the 330 l tank; when each was released is not recorded. Shown
  from launch until 40 s before the aircraft's first attack phase, for both waves (interpolated).
- Marine squadron side codes (`232-MB-n`, `231-MB-n`, `211-MF-n`, `252-MJ-n`) follow the pre-war Navy system from
  the squadron designations; the individual numbers come from the ground builder (deterministic, not from the record).
- Red edging of the white bands / stripes of Shokaku and Zuikaku aircraft: from research/environment.md (medium
  confidence there); its width (about 3 cm) is this system's choice.
- Japanese propellers: dark backs per research/environment.md; the exact colour (a dark brown-black) is assumed.
- "Destroyed" parked aircraft all take the same kind of wreck (collapsed leg, broken back) with hashed side, angle
  and skew; "burned" ones the burnt-out state from `fate.t` on at once (the fire itself is the fx system's).
- The under-surface fill light and the blob-shadow darkness are rendering choices, not measurements.
- Command stripes come from the plan's `info.command` (research: wave1.json group leaders, wave2.md unit table); the
  stripe count per title (3 / 2 / 1) is this system's convention. Inferred stripes (group structure) only for plans without titles.
- An unknown Japanese unit (the demo carrier) is drawn with Akagi's single red band; US parked aircraft without
  `info.tail` get a deterministic two-digit number. Both are placeholders for missing plan data, not history.
- Canopies open on deck and during the take-off run: common practice for carrier launches, applied to every type.
- Colour schemes, carrier bands, number blocks and the per-type notes are documented in `palette.js` and the type
  modules by the engineer who built them (not re-verified in this pass).

## Round 5 fixes (fb5)

- Parked aircraft with a `burned` fate keep their intact model for 2-4 min after `fate.t` (hashed per aircraft, `BURN_DELAY`)
  while their fire burns, then become wreck 1. `destroyed` stays immediate.
- `ijn_green` / `ijn_green_brown` lower surfaces (`ijnBareMetal`): roughness 0.38 -> 0.6, metalness 0.85 -> 0.6 (weathered, dull
  aluminium; banked B5Ns mirrored the bright sky as white-and-chrome).
- `b17d` schemes: `army_od` first (was `army_metal`), so the B-17C/Ds (Swenson's 40-2063 in af_b17, the parked 5th Group B-17Ds)
  are olive drab over neutral grey without rudder stripes. **Reconstruction note**: research/environment.md lines 294-304 and
  open question 12: olive drab over neutral grey is the primary option for the B-17C/D, bare metal only 'possibly' (low
  confidence); camouflaged Army aircraft carried no rudder stripes.

## Round 6 fixes (fw6)

- **IJN bare-metal undersides (g3-12).** `ijnBareMetal` #B5B8BA -> #A8ABAC and the lower surfaces of ijn_green / ijn_green_brown /
  the third IJN scheme roughness 0.6 -> 0.68, metalness 0.6 -> 0.45 (oxidised aluminium). In br_west_torp (650.05) the B5N2 seen
  from below in a hard bank still reads light: it IS bare metal in sunlight; showing its upper camouflage is a framing matter (director).

## Round 6 follow-up (fw6b)

- **B5N2 upper finish (g3-12).** `GREEN_ROUGH = 0.82` (palette.js, exported): the field-applied dark green of the ijn_green*
  schemes was roughness 0.55 (frames 0.5); a torpedo plane seen from behind and above toward the low morning sun reflected the
  bright sky near the sun at a grazing angle and its upper wing read white (br_west_torp 647.67 / 650.05). Now dark olive-grey
  with a soft sheen. The long greenhouse canopy still mirrors the sky (glass).

## Round 7 (ac7): detail and far aircraft

- **Far aircraft (g2-11).** Aircraft beyond the far-LOD size were drawn (`specks`), but at 2-8 km in the pre-dawn launch a
  sub-pixel dark cross took the full height fog and vanished into the sky. Now: the speck's minimum half size is 1.0 px
  (was 0.8), and a speck seen against the sky (view ray above the horizon) takes only `SPECK_SKY_FOG` (0.62, exported by
  `planekit_shader.js`) of the fog, so a formation reads as dark points against the sky; against ground or sea the fog
  is unchanged. Cost: none (same draw call, a few ALU ops).
- **Position lights before sunrise.** Every aircraft in the air (not on deck, not crashing) within `navRange` (12 km)
  shows a red port and a blue-green starboard wing-tip lamp and a white tail lamp while `env.dayFactor < navDay` (0.42),
  fading in below it (`TUNING.navDay / navRange / navSize / navMinPx / navGain / navFloor / navExt`). A far lamp is drawn
  at least `navMinPx` (2.2) pixels in radius with its intensity falling with the square of the enlargement, never below
  `navFloor` (0.16) of its near value, and dimmed by `exp(-d / navExt)`. They are glints (additive, the existing draw
  call; the glint buffer is now 1024). Off by day: no cost in the attack (dayFactor > 0.42 from about 06:20).
- **Exhaust staining.** Single-engine types (`meta.engines === 1`) get soot / lead streaks from their exhaust stubs back
  along the lower fuselage sides (`planekit_shader.js uExh`: aft of the first stub the hero build records, on the fuselage sides in a band from just below the stub to about 0.5 m above it, widening aft;
  `renderer.js EXHAUST_STAIN` 0.8 = strength, 0 = off): widening and fading over about 2 m aft, streaky, matte. Shader
  only, every tier.
- **Glazing from inside (g2-17).** The hero canopy glass is `DoubleSide`, so its frames and tint are seen from inside the
  cockpit. The film's `ln_kgmb` mount (director) sits above and ahead of the B5N2's windscreen (pos [0.1, 1.25, -1.2]; the
  pilot sits at z -0.45, Fuchida at z 0.85), so nothing of the canopy or the crew is in that view; a camera at about
  [0.12, 1.08, 1.05] (Fuchida's seat) shows the pilot's head and the frames (checked with a still, see the r7 report).

### Reconstruction notes (r7)
- Position lights: the dossiers do not say whether the first wave formed up with navigation lights on. Lit position lights
  for a night / twilight form-up of a large formation are assumed (common practice); red port / blue-green starboard /
  white tail and their intensity are this system's choice (IJN aircraft are often described with a blue starboard lamp;
  low confidence). They are switched off by `dayFactor` alone, not by a recorded order.
- Exhaust stains: radial-engined aircraft in service carried exhaust staining; these were months-old aircraft, so the
  stain is moderate. Its shape and strength are interpolated, not taken from a photograph of a particular aircraft.
- r7 measured (SwiftShader, full app, 960x540): ln_stream 382 at high 38 -> 39 draw calls, 0.312 M triangles unchanged,
  aircraft update 1.6 -> 2.7 ms (about 180 flights write three lamps each); at low 24 calls / 0.112 M before and after.
  Stateless: doc 1235.5 and 1020.3 rendered twice after other seeks at medium - 0 differing pixels.
