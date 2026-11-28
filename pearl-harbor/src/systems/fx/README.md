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
decals.js      scorch marks, foam rings, pressure wave on the water (one draw call)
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
`fx.EXPLOSION_TUNING`, `fx.MAGAZINE_TIMELINE`, `fx.EMITTER_DEFAULTS`, `fx.IMPACT_KINDS`, `fx.BUDGET`.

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
`magazine_explosion`: `size >= 28` plays the Arizona choreography, smaller sizes the Shaw fan (`style` overrides).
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
| `mode` | `MODE.PLUME` continuous, `MODE.BURST` all born at `t0` (+`delay`), `MODE.STREAMER` debris heads with smoke trails (`count` = streamers x 16) |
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
The last two are derived from plan data, never invented; switch them off with the two `auto*` flags if the battle
system emits those Fire entries itself.

Events: none emitted. Other systems that want the hero timing read `fx.MAGAZINE_TIMELINE`:
`{ flash: [0, 0.3], hullLift: [0.05, 1.1], fireball: 1.6, cloud300: 7.5, debris: [3.5, 16], column: 40, shockAt(r) }`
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
- **Decals**: instanced quads lifted `0.3 m + 0.0011 x distance` above the surface (log-depth safe).
- **Lights**: 4 PointLights always present (no recompiles); strongest candidates by camera-weighted score, faded near
  the cut-off so the selection never pops.

## Tunables (all in one place per file)

- `presets.js`: `COLOR` (sRGB hex albedos), `FIRE_LIGHT`, `FLASH_LIGHT`, `FIRE_KIND` (default blackness, plume height,
  flame height law, base rise speed per kind), `FIRE_TUNING`, `EMITTER_PRESETS`.
- `explosions.js`: `EXPLOSION_TUNING` (size exponent, column heights, fireball radii, shock speed, linger times),
  `MAGAZINE_TIMELINE`, and the recipes themselves.
- `index.js`: `BUDGET` (pool, rows, paths, decals, lights, `lodPx`, `scorchMax`).
- Render order: decals 880, particles 900 (after water and other transparents).

## Performance

Measured with `dev/scenes/fx_stress.js` (40 fires + 20 concurrent impacts, 1280 x 720): see the figures in the task
report. Draw calls: 2 (particles, decals) + 4 pooled lights (no draw calls). Triangles: 2 per particle.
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
- Steady emitters re-seed nothing at their wrap (seamless), but more than 1024 emitter rows or 128 attached anchors
  are refused (the fire is retried later).

## Reconstruction notes

- Smoke colours, drift and behaviour follow `research/environment.md` section 3: fuel-oil smoke near `#0F0F10` thinning
  to `#6B6259`, columns rising steeply for a few hundred metres then shearing down-wind toward 225 deg, gasoline fires
  lower and faster-spreading. The wind itself comes from `env.wind` (sky system).
- Plume heights are whatever the plan's `Fire.plume` says; my defaults (ship 700 m, oil 260 m, aircraft 110 m,
  building 170 m, fuel 300 m) are assumptions. The dossier's "about 2,000 m" top for the Arizona column is low
  confidence; the plan should set `plume` if it wants it.
- Water column heights use `H = 55 m x size^0.68` (250 kg ~55 m, 800 kg ~88 m) as the task brief specifies; the dossier
  estimates an 800 kg near miss at only about 50 m (low confidence). One constant: `EXPLOSION_TUNING.waterColumnH`.
- Torpedo column 78 m for size 2.5 (dossier: about 80 m, twice cage-mast height). Dirty white with an oil-brown core.
- Arizona: fireball / dark red cloud to ~150 m within 2 s and past 300 m by ~7 s (dossier: 150 m fireball, smoke to
  300 m "in the first seconds"); 56 debris streamers reaching 400-700 m; pressure ring at 340 m/s out to 1500 m. The
  choreography (durations, particle speeds, the low blast cloud, ember rain) is my interpretation of the Solace film
  and survivor accounts, not measured. It includes a transitional smoke plume for 5 minutes; the permanent column
  must come from `plan.fires`.
- Shaw: 96 streamers at 42-125 m/s in a near-hemisphere, yellow-white fireball ~60 m radius, arcs reaching ~250 m
  (dossier estimate from the photograph). Counts and speeds are fitted by eye to the photograph.
- Depth charge, shell splash, bomb crater and scorch sizes, all flash light powers, flame heights and ember rates are
  plausible estimates with no source.
- Automatic parked-aircraft fires burn 15-25 minutes with radius 5.5 m; the duration is an assumption.
