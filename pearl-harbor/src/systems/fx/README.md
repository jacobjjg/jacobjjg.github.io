# fx - smoke, fire, explosions, debris, water columns

System id `fx`, update order 50. Everything it draws is a pure function of `app.time.sim` (plus camera and
quality): any sim time can be shown first, a fire that started at 08:10 looks 80 minutes old at 09:30 on the
first frame after a seek. Verified by pixel comparison (same `--t` reached directly and after other times:
0 differing pixels).

```
index.js       the system: plan binding, imperative API, lights and decal bookkeeping, BUDGET
particles.js   stateless GPU particle field (one draw call), emitter table, block LOD / culling / depth sort
atlas.js       procedural sprite atlas (4 x 4 tiles, rendered once on the GPU at init)
presets.js     TUNING: colours, fire recipes per Fire.kind, generic emitter presets
explosions.js  TUNING + recipes per Impact.kind, MAGAZINE_TIMELINE hooks
decals.js      scorch marks, foam rings, pressure wave, oil slicks, fireball glow on the water (one draw call)
lights.js      pool of 4 PointLights shared by fires and flashes
```
Dev fixtures: `dev/scenes/fx_common.js` (helpers), `fx_fire.js`, `fx_row.js`, `fx_apron.js`, `fx_explosions.js`,
`fx_stress.js`, `fx_atlas.js` (usage in each file header).

## Public API

```js
const fx = app.getSystem('fx');           // may be null in sandboxes

fx.addFire(fireSpec)      -> id           // Fire shape of ARCHITECTURE section 7
fx.addImpact(impactSpec)  -> id           // Impact shape of ARCHITECTURE section 7
fx.addEmitter(spec)       -> id           // funnel smoke, steam, dust, raw emitters
fx.remove(id)             -> bool         // anything added through the three calls above
fx.clear()                                // everything added imperatively (plan-driven effects stay)
fx.magazineTimeline()     -> MAGAZINE_TIMELINE
fx.stats                                  // { particles, blocks, emitters, groups, lights, decals, dropped, cpuMs }
fx.autoParkedFires = true                 // see "Data in"; set false BEFORE app.plan is bound to switch off
fx.autoFlightTrails = true
```
Re-exported constants: `fx.MODE`, `fx.TILE`, `fx.DECAL`, `fx.COLOR`, `fx.FIRE_KIND`, `fx.FIRE_TUNING`,
`fx.EXPLOSION_TUNING`, `fx.MAGAZINE_TIMELINE`, `fx.EMITTER_DEFAULTS`, `fx.IMPACT_KINDS`, `fx.BUDGET`,
`fx.OIL_SLICK`, `fx.SIGNAL_FLARE` (tunables of the two plan-derived effects below; edit before the plan is bound).

Passing an existing `id` replaces that effect. All times are sim seconds.

### Fire
```js
{ id?, t0, t1? /* omitted = burns for ever */, attach?: entityId, local?: [x,y,z] /* model space */, pos?: [x,y,z] /* global */,
  kind?: 'ship'|'oil'|'aircraft'|'building'|'fuel', radius? /* m, default 10 */, intensity?: [[t, 0..1], ...],
  smoke?: 0..1 /* blackness, default per kind */, plume? /* rise height m, default per kind */, trail?: bool }
```
- `attach` is resolved through `app.registry` (then `app.plan.flightById`). `entity.localToWorld(t, local, out)` is used
  when present, otherwise `getPosition` + `getQuaternion`. If the entity is not registered yet the fire waits for it
  (re-tried every 32 frames); with both `attach` and `pos`, `pos` is used until the entity appears.
- Attached fires TRAIL: every particle starts where the entity was at the particle's birth time (anchor path sampled
  on a time grid, cached, 64 samples per anchor). A ship under way or a falling aircraft leaves its smoke behind.
- `trail: true` (default when the attached entity has `kind === 'aircraft'`) selects the in-flight recipe: thin smoke
  streak + short flame instead of a standing fire.
- Radius < 9 m uses a 3-emitter "lite" recipe (smoke, fire body, flame tongues); larger fires add a base glow and embers.
- Smoke outlives `t1` by one particle lifetime (the plume detaches and drifts away); `intensity` scales opacity,
  size, rise height and light. At most 8 keys are used (longer lists are resampled).

### Impact
```js
{ id?, t, kind: 'bomb_hit'|'bomb_ground'|'bomb_water'|'shell_splash'|'torpedo_hit'|'depth_charge'|'aircraft_crash'|'magazine_explosion',
  pos: [x,y,z], surface: 'ship'|'water'|'ground'|'building', size /* 1 = 250 kg bomb */, style?: 'arizona'|'shaw', soil?: 'earth' }
```
`magazine_explosion`: `size >= 28` plays the Arizona choreography, `10 <= size < 28` the Shaw fan, smaller sizes a heavy
secondary explosion (the bomb-hit recipe at size 3.2) - `style: 'arizona' | 'shaw' | 'secondary'` overrides. The plan
carries two such small records (`hit_vestal_3` at Arizona's second, `hit_downes_3` at Shaw's); drawn as fans they put
a second starburst beside each hero explosion.
Strafing hits are not handled here (weapons system).

### addEmitter
```js
{ id?, preset?: 'funnel'|'steam'|'dust'|'smoke', attach?, local?, pos?, t0? /* omitted = always on */, t1?, intensity?: keys,
  radius?, rise?, strength? /* funnel 0..1 */, smoke? /* 0..1 */, dir?, floorY?,
  def?: { ...overrides applied to every emitter of the preset },
  emitters?: [ { ...raw emitter definition } ] /* instead of a preset */ }
```
An emitter without `t0` is "steady": its clock wraps seamlessly, so it is exact at any date (carrier funnel smoke
on 26 November works). Example: `fx.addEmitter({ preset: 'funnel', attach: 'akagi', local: [9, 22, -8], radius: 2.5, strength: 0.6 })`.

### Emitter definition (raw)
Defaults and one-line documentation of every field: `EMITTER_DEFAULTS` in `particles.js`. Summary:

| field | meaning |
|---|---|
| `mode` | `MODE.PLUME` continuous, `MODE.BURST` all born at `t0` (+`delay`), `MODE.STREAMER` debris heads with smoke trails (`count` = streamers x 16 x `segs`) |
| `segs` | streamers: 16-particle blocks per streamer. One streamer = 1 burning head + `16 x segs - 1` trail puffs laid along its ballistic arc, so `segs: 3` draws a smooth curve where 1 drew fifteen straight sticks |
| `t0`, `t1`, `keys` | emission window and intensity keyframes `[[simTime, 0..1], ...]` |
| `life`, `octaves`, `count` | plume: octave z holds `count` particles living `life / 2^(octaves-1-z)`; burst: `count` particles living up to `life` |
| `radius`, `srcHeight`, `offset` | source disc, its vertical extent, offset from the anchor (world axes) |
| `dir`, `cone`, `coneMin`, `speed`, `speedPow`, `gravity`, `drag` | ballistic launch with linear drag |
| `rise`, `riseTau`, `wInf` | buoyancy: `h(a) = rise (1 - exp(-a / riseTau)) + wInf a` |
| `wind`, `windTau` | share of `env.wind` picked up and entrainment time; wind speed grows with altitude (0.7x at the surface, 1.6x aloft) and veers 0.22 rad |
| `betaH`, `betaX`, `flat`, `turb` | entrainment: plume radius per metre risen / drifted, vertical flattening, meander |
| `size`, `sizeK`, `sizeGrow`, `sizeTau`, `sizeLin`, `sizeVar`, `stretch` | sprite radius law; `stretch > 0` velocity-aligned aspect, `< 0` motion streak (s) |
| `colA`, `colB`, `colTau`, `alpha`, `fadeIn`, `fadeOut`, `densRef`, `erode`, `additive` | linear albedo young/old, opacity, dilution, age softening, blend |
| `emis`, `emisTau`, `heat` | HDR emissive and decay; `heat > 0` switches to the flame shader (`emis` = tint x scale) |
| `glow`, `glowH` | under-lighting of smoke by the fire at its source |
| `tile0`, `tiles`, `tilesOld`, `roll`, `shadow` | atlas tiles (`fx.TILE`), roll rate, self-shadow strength |
| `floorY`, `sortBias`, `lod` | surface height (soft fade + collision), layering inside one event, LOD aggressiveness (0 = never thin) |

## Data in

Every frame the system reads `app.plan` (tolerates `null`; a new plan object is re-bound automatically):
- `plan.fires` - each Fire is alive from `t0` until `t1` + its smoke lifetime.
- `plan.impactsBetween(t - 330, t + 0.5)` (falls back to filtering `plan.impacts`) - queried 4 times per sim second
  and on jumps; each impact lives for `EXPLOSION_TUNING.linger[kind]` seconds.
- `plan.impacts` with `surface: 'ground'` - permanent crater scorch decals (largest 400), gated by time in the shader.
- `plan.parked` with `fate.kind === 'burned'` and no plan Fire within 14 m - an automatic aircraft fire (15-25 min).
- `plan.flights` with `fate.kind` `shot_down` / `crashed` and no plan Fire attached - an automatic smoke/flame trail
  driven by `flight.state(t).smoke / .fire` sampled over the last 90 s before `fate.t`.
- `plan.flights[].events` of type `flare` - a signal flare fired from that aircraft at the event time: one streamer
  with a dark smoke trail (`SIGNAL_FLARE`: muzzle velocity in the aircraft's frame added to its own velocity, drag,
  burn time, smoke life). Fuchida's two "black dragons" (`w1_akagi_level_01`, 07:40:00 and 07:40:10) are the only ones.
- `plan.impacts` of kind `torpedo_hit` on a ship, and magazine explosions of size >= 10 - fuel oil on the water: per
  ship four `SLICK` decals released over 55 minutes that spread and drift down-wind (`OIL_SLICK`; `on: false` disables).
The last four are derived from plan data, never invented; switch the first two off with the `auto*` flags if the
battle system emits those Fire entries itself.

After a seek the effects of the old time are released BEFORE those of the new time are created, and a failed creation
is retried on the next jump, so the first frame after a cut is complete (it used to depend on free emitter rows).

Events: none emitted. Other systems that want the hero timing read `fx.MAGAZINE_TIMELINE`:
`{ flash: [0, 0.3], hullLift: [0.05, 1.1], fireball: 1.5, cloud300: 7, debris: [2.5, 14], column: 40, shockAt(r) }`
(seconds after `Impact.t`; `shockAt(r) = r / 340`). The forward hull lifting is the ships system's job - `hullLift` is its window.

## How it works

- **One instanced draw call** for every sprite. A particle is `gl_InstanceID`: 16 consecutive instances form a BLOCK;
  a block table texture maps each block to an emitter row (24 RGBA32F texels of parameters) plus octave / slot
  offset / fade. The vertex shader derives birth time, age, position, size, rotation, opacity and colour from
  integer-hashed per-particle constants and the emitter's local clock (sim time minus `t0`, written per emitter
  each frame in double precision - equivalent to `uSimTime - t0` but exact far from the 08:00 shader epoch).
- **Octaves** keep the base of a plume dense and the far end sparse: the particle count per metre of plume falls as
  the puffs grow, so a 7 km plume costs ~500 particles. Slot j of an octave is always the j-th youngest particle, so a
  block is a fixed segment of the plume: blocks are frustum-culled and depth-sorted on the CPU (far to near, one
  `Uint32Array.sort`), giving correct blending between crossing plumes, fires and explosions without per-particle
  CPU work and without popping while the camera orbits.
- **LOD**: with distance the short octaves fade out and the minimum sprite size rises; bursts use a prefix of their
  particles. If the pool overflows the farthest blocks are dropped (`stats.dropped`).
- **Kinematics** (shader, mirrored on the CPU for block centres): ballistic launch with drag, buoyant rise, wind shear
  and veer with altitude, entrainment (plume radius grows with rise and drift), cross-wind / vertical meander coherent
  by birth time, heat-driven roll that decays, sparse old puffs stretched along the trail so they join up.
- **Look**: noise-eroded sprites with baked pseudo-normals (cauliflower domes) lit through `GLSL_LIGHTING`
  (wrap-lit sun/moon + hemisphere ambient), self-shadow from the particle's position inside the plume relative to
  the sun, crevice AO, fire under-lighting, incandescence that retreats into the crevices as a fireball cools,
  premultiplied "over" blending with an additive share for flames, soft fade at the water / ground plane, global
  fog through the standard chunks, log depth.
- **Decals**: instanced quads lifted `0.3 m + 0.0011 x distance` above the surface (log-depth safe), premultiplied
  blending. Types (`fx.DECAL`): `SCORCH`, `FOAM` `[spread tau, patch share]`, `SHOCK` `[speed, front width, max radius]`
  (a broken line of ruffled water, not a ring), `SLICK` `[grow time, drift x, drift z (m/s), drift time limit]` (the
  vertex shader grows and moves the quad from sim time), `GLOW` `[decay tau, rise time]` (additive HDR: the light of a
  fireball on the water; magazine explosions only).
- **Fireballs**: emissive smoke particles get a black-body shift per pixel - the lumps of a billow cool to deep red and
  black first while the crevices between them stay yellow-orange - so a fireball boils instead of reading as one disc.
- **Lights**: 4 PointLights always present (no recompiles); strongest candidates by camera-weighted score, faded near
  the cut-off so the selection never pops.

## Tunables (all in one place per file)

- `presets.js`: `COLOR` (sRGB hex albedos), `FIRE_LIGHT`, `FLASH_LIGHT`, `FIRE_KIND` (default blackness, plume height,
  flame height law, base rise speed per kind), `FIRE_TUNING`, `EMITTER_PRESETS`. Smoke opacity: `densRef` in
  `buildFire` (sprite radius above which a puff dilutes: `sSize x (3.5 + 6 x smoke)`, aircraft fires `2.5 + 4 x smoke`)
  and `erode` (how far old puffs soften into haze); lower `densRef` = a thinner pall with more sky through it.
- `particles.js`: `flameRamp()` (flame colours by daylight: deep orange, yellow only in the hottest cores).
- `explosions.js`: `EXPLOSION_TUNING` (size exponent, column heights, fireball radii, shock speed, linger times),
  `MAGAZINE_TIMELINE`, and the recipes themselves.
- `index.js`: `BUDGET` (pool, rows, paths, decals, lights, `lodPx`, `scorchMax`), `OIL_SLICK`, `SIGNAL_FLARE`.
- Render order: decals 880, particles 900 (after water and other transparents).

## Performance

Assembled film, full plan (measured on the shared software machine): 09:05 harbor wide at `high` 9.7 k particles, 141
emitters, 313 decals, CPU median 0.2-0.4 ms per frame (p90 0.4-0.5 ms; a frame that creates the groups of new impacts
1-5 ms, the first frame after a seek 5-15 ms); Hickam flight line 08:10 at `high` 21.6 k particles (the maximum seen;
pool 60 k), Arizona 08:06:10 13.8 k. At `medium` the same views use 6.7 k / 11.6 k / 10.8 k.
Draw calls: 2 (particles, decals) + 4 pooled lights (no draw calls). Triangles: 2 per particle.
Streamers cost `16 x segs` particles each: Arizona 36 x 48 = 1 728, Shaw 72 x 48 = 3 456, a bomb hit 10 x 32 = 320.
Nothing is allocated per frame by this system (plan queries allocate inside the plan, at most 4 per sim second).
Pool: 60 000 particles x `quality.particles` (18 000 at low, 96 000 cap at ultra). Emitter rows: 1024.
The emitter table (393 KB) is re-uploaded every frame.

## Known limitations

- No depth-buffer soft particles (no scene depth texture is exposed): sprites cut hard where they pass behind
  geometry. Bases are kept dense and small, and sprites fade softly at the water / ground plane instead.
- Particles neither cast nor receive shadows; plumes do not shadow each other or the ground.
- Within a 16-particle block the order is by age, not depth; visible only as slight mixing inside very thick smoke.
- Impacts are fixed in the world: the 40-60 s of smoke after a hit on a ship under way stays where the hit happened.
- `env.wind` is assumed steady: a change of wind re-bends every plume at once.
- Decals assume flat ground / calm water; on slopes a scorch mark floats or clips.
- Plumes end after one particle lifetime (max 1000 s, ~6-7 km down-wind at 10 kn) instead of filling the island.
- The pall is drawn by sprites up to 300 m across; from directly underneath it is a soft grey-brown ceiling without
  the ragged detail of the photographs. Particles are not shadowed, so the ground under the pall stays sunlit.
- The cloud system composites all clouds either before (camera below the deck) or after (above) every smoke sprite:
  a column that rises through the cloud deck is not interleaved with it.
- Oil slicks and the fireball glow are flat decals at sea level: they do not follow the swell, are hidden by land only
  through the depth test, and the slick does not avoid hulls or the shore while drifting.
- The oil FIRES on the water are the plan's three static `oil` Fire records; nothing here makes them drift toward
  California (the slick does; a drifting fire needs a moving record from the ships system).
- Signal flare: the head burns 50-100 % of `SIGNAL_FLARE.burn` (the streamer hash), not a fixed time.
- Steady emitters re-seed nothing at their wrap (seamless), but more than 1024 emitter rows or 128 attached anchors
  are refused (the fire is retried later).

## Reconstruction notes

- Smoke colours, drift and behaviour follow `research/environment.md` section 3: fuel-oil smoke thinning to `#6B6259`,
  columns rising steeply for a few hundred metres then shearing down-wind toward 225 deg, gasoline fires lower and
  faster-spreading. The wind itself comes from `env.wind` (sky system). The dossier's `#0F0F10` for young oil smoke is
  the colour the shadowed column photographs as; used as an ALBEDO it left the sunlit billows without any relief (a
  flat black cut-out from every distance), so the albedo is `#403B38` (about 5 %): lit billows render near sRGB 75,
  shadowed ones near 25. My judgement from the colour stills of the burning Row, not a measurement.
- Flames by daylight are drawn deep orange and largely masked by the smoke (dossier: flame `#F26A1B`, "largely masked").
- Plume heights are whatever the plan's `Fire.plume` says; my defaults (ship 700 m, oil 260 m, aircraft 110 m,
  building 170 m, fuel 300 m) are assumptions. The dossier's "about 2,000 m" top for the Arizona column is low
  confidence; the plan should set `plume` if it wants it.
- Water column heights use `H = 55 m x size^0.68` (250 kg ~55 m, 800 kg ~88 m) as the task brief specifies; the dossier
  estimates an 800 kg near miss at only about 50 m (low confidence). One constant: `EXPLOSION_TUNING.waterColumnH`.
- Torpedo column 78 m for size 2.5 (dossier: about 80 m, twice cage-mast height). Dirty white with an oil-brown core.
- Arizona: an orange-red fireball about 150 m across within a second, streaked with black from the start; it rolls up
  on a stalk into a dark red-brown, then black mushroom (top past 300 m by about 7 s, 450-500 m at half a minute)
  that leans down-wind; flame jets in the first half second; 36 fragments leaving at 60-230 m/s and stopped by air
  drag (0.5 /s), so they fly curved arcs 100-300 m high with a burning head, a short glowing stretch and a thin dark
  trail; dark plating fragments and embers raining for about 13 s; spray torn off the water racing out low; a ruffled
  pressure front on the water at 340 m/s fading by 1.5 km; an orange glow on the water for about 5 s; a PointLight
  flash. (Dossier: fireball 150 m, dark red smoke to 300 m "in the first seconds", colours orange-red, then dark
  red-brown, then black.) All of it - durations, speeds, counts, the drag, the mushroom height - is my reading, from
  memory, of the film shot from Solace and of survivor accounts; nothing is measured. The recipe also burns the forward
  half of the ship from +1.5 s and carries a transitional smoke plume for 5 minutes; the permanent column must come
  from `plan.fires` (which starts at +1 s with intensity 0 and ramps for 90 s).
- Shaw: a yellow-white fireball about 60 m in radius with an additive white-hot heart for one second, and 72 fragments
  at 50-215 m/s over a near-hemisphere with drag 0.6 /s: arcs to about 250 m, each with a long luminous trail that
  pales to light smoke (dossier: "yellow-white core, white-hot fragments trailing long smoke arcs", about 250 m,
  estimated from the photograph). Counts, speeds and trail brightness are fitted by eye to my memory of the photograph.
- Camera shake: none is emitted from here; the director already derives it from `plan.impacts` (`rigs.js explosionShake`).
- Oil on the water (`OIL_SLICK`): the dossier says oil from the torpedoed ships was pushed south-west along the Ford
  Island shore and reached California about 10:00. Drawn as four patches per leaking ship (released 0, 12, 30 and
  55 min after its first hit), radius 46 m + 13 m per torpedo, spreading over 25 min and drifting at 0.14 m/s toward
  the plan wind (Row to California, about 950 m, in the 110 min the dossier allows). Patch sizes, release times and the
  single drift vector are invented; colour `#16110D` from the dossier.
- Signal flares: the dossier gives the time, the place and "black dragon" smoke flare; that it left the aircraft
  upward and to the side at about 65 m/s, burned about 6 s and left a black trail hanging for 50 s is invented.
- Depth charge, shell splash, bomb crater and scorch sizes, all flash light powers, flame heights and ember rates are
  plausible estimates with no source. Depth-charge plumes shrink with the depth of the burst (`pos[1]`): Ward's four
  charges at 30 m throw about 25 m of water each, a shallow one about 40 m.
- Automatic parked-aircraft fires burn 15-25 minutes with radius 5.5 m; the duration is an assumption.
