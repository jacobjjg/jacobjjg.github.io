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
smokeshadow.js the smoke shadow on the world: CPU map of the plumes' optical depth + GLSL phSmokeShadow (see "Smoke shadow")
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
fx.stats                                  // { particles, blocks, emitters, groups, lights, decals, dropped, cpuMs, shadowMs, shadowBlobs,
                                          //   peakMs (worst frame since a tool set it to 0), recent (Float32Array ring of the last 8 frames) }
fx.smokeShadow.stats                      // { blobs, texels, ms, splatMs, upMs, encMs, rebuilt, strength, span }
fx.autoParkedFires = true                 // see "Data in"; set false BEFORE app.plan is bound to switch off
fx.autoFlightTrails = true
```
Re-exported constants: `fx.MODE`, `fx.TILE`, `fx.DECAL`, `fx.COLOR`, `fx.FIRE_KIND`, `fx.FIRE_TUNING`,
`fx.EXPLOSION_TUNING`, `fx.MAGAZINE_TIMELINE`, `fx.EMITTER_DEFAULTS`, `fx.IMPACT_KINDS`, `fx.BUDGET`,
`fx.OIL_SLICK`, `fx.SIGNAL_FLARE`, `fx.OIL_DRIFT` (tunables of the plan-derived effects below; edit before the plan is bound),
`fx.SMOKE_SHADOW`, `fx.SMOKE_SHADOW_TUNING`, `fx.GLSL_SMOKE_SHADOW`, `fx.smokeShadowUniforms` (see "Smoke shadow").

Passing an existing `id` replaces that effect. All times are sim seconds.

### Fire
```js
{ id?, t0, t1? /* omitted = burns for ever */, attach?: entityId, local?: [x,y,z] /* model space */, pos?: [x,y,z] /* global */,
  kind?: 'ship'|'oil'|'aircraft'|'building'|'fuel', radius? /* m, default 10 */, intensity?: [[t, 0..1], ...],
  smoke?: 0..1 /* blackness, default per kind */, plume? /* rise height m, default per kind */, trail?: bool,
  path?: [[t, x, z], ...] /* a fire that moves over the water (burning oil): linear between keys, clamped; y = pos[1] or 0 */ }
```
- `path` (additive, fw2): the anchor is a pure function of sim time along the keys; the smoke trails from where the fire was
  when each puff was born (the same path machinery as attached fires).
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
{ id?, t, kind: 'bomb_hit'|'bomb_ground'|'bomb_water'|'shell_splash'|'torpedo_hit'|'depth_charge'|'aircraft_crash'|'magazine_explosion'|'ramming',
  pos: [x,y,z], surface: 'ship'|'water'|'ground'|'building', size /* 1 = 250 kg bomb */, style?: 'arizona'|'shaw', soil?: 'earth' }
```
`magazine_explosion`: `size >= 28` plays the Arizona choreography, `10 <= size < 28` the Shaw fan, smaller sizes a heavy
secondary explosion (the bomb-hit recipe at size 3.2) - `style: 'arizona' | 'shaw' | 'secondary'` overrides. The plan
carries two such small records (`hit_vestal_3` at Arizona's second, `hit_downes_3` at Shaw's); drawn as fans they put
a second starburst beside each hero explosion.
Strafing hits are not handled here (weapons system).

- `ramming` (`hit_monaghan_1`, 08:43:05, Monaghan rides over the midget submarine): a hull collision - a burst of white water
  thrown out to both sides of the stem at the waterline, a sheet up the stem, spray mist and a ragged foam patch; no flash, no
  fire, no debris, no light.  The depth charges that follow are their own `depth_charge` impacts.  An Impact of any OTHER
  unknown kind draws nothing (`buildImpact` returns null).
- Where an impact falls (`_placeImpact`, every plan impact and every `addImpact`): inside a dry rectangle of the ocean
  (`ocean.dryLevelAt(x, z, t)`; Dry Dock No. 1 is dry until about 09:20) a water effect, a ground burst or a water-surface
  record becomes a ground burst ON THE DOCK FLOOR (coral-concrete dust, debris, scorch) - no water column, no foam; while the
  dock floods the water effects stand on the risen water level.  A water effect whose point is land (`app.height.isWater`:
  the plan has `imp_0231`, a bomb_water record on the dock coping) is a ground burst at the surface; a ground burst is never
  drawn below the terrain (the plan's dock-side records carry y = 0 on ground 3.4 m high).  The dock floor is
  `ocean.dryLevelAt(x, z, -1e9)` (the level before any flooding).

### addEmitter
```js
{ id?, preset?: 'funnel'|'steam'|'dust'|'smoke'|'deck_steam'|'funnel_haze'|'funnel_smoke_underway', attach?, local?, pos?, t0? /* omitted = always on */, t1?, intensity?: keys,
  radius?, rise?, strength? /* funnel 0..1 */, smoke? /* 0..1 */, dir?, floorY?,
  def?: { ...overrides applied to every emitter of the preset },
  emitters?: [ { ...raw emitter definition } ] /* instead of a preset */ }
```
An emitter without `t0` is "steady": its clock wraps seamlessly, so it is exact at any date (carrier funnel smoke
on 26 November works). Example: `fx.addEmitter({ preset: 'funnel', attach: 'akagi', local: [9, 22, -8], radius: 2.5, strength: 0.6 })`.

Ship presets (fw2; meant for the ships system's `ships_steam_*` / `ships_funnel_*` emitters, which still override 'steam' /
'funnel' - see the hand-over request):
| preset | what | parameters |
|---|---|---|
| `deck_steam` | wind-indicator steam jet at a carrier's bow: a thin white wisp laid flat aft by the wind over the deck, torn off within ~3 s | `radius` nozzle (0.3), `strength` 0..1 (0.6), `rise` (1.5 m) |
| `funnel_haze` | oil-fired boilers at steady high power: a faint grey-brown veil (Kido Butai at 24 kn), alpha 0.035-0.095 | `radius` funnel (2.2), `strength` 0..1 (0.5 carrier, 1 battleship), `rise` (20 m) |
| `funnel_smoke_underway` | raising steam / getting under way (Nevada's sortie, destroyers): brown-grey, leaning down-wind, trailing the ship; opacity 0.02 + 0.12 k + 0.4 k^2 and life 50 + 120 k s (fs3), so a destroyer at 0.2 is a thin light haze of wisps (alpha 0.06) and a battleship at 0.5 a plume (0.18) | `radius` (2.0), `strength` 0..1 (0.5; 0.2 for a destroyer at speed), `rise` (45 m) |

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
- `OIL_DRIFT` (fw2): burning oil drifting from the plan fire `oil_arizona_wv` down the Row onto California: four patches let
  go 5, 20, 40 and 60 minutes after it ignites, each an `oil` fire on a `path` through open water outboard of Oklahoma /
  Maryland and the F-4 wharf to California's berth (F-3), the first arriving at 10:00; they thin to 55 % on the way and keep
  burning where they stop for 45 minutes.  The path is checked against `app.height.isWater` (with the lateral offsets) and keeps
  40-60 m off every hull, so no flame stands on a deck or the shore.  `on: false` disables.
The last five are derived from plan data, never invented; switch the first two off with the `auto*` flags if the
battle system emits those Fire entries itself.

After a seek the effects of the old time are released BEFORE those of the new time are created, and a failed creation
is retried on the next jump, so the first frame after a cut is complete (it used to depend on free emitter rows).

Events: none emitted. Other systems that want the hero timing read `fx.MAGAZINE_TIMELINE`:
`{ flash: [0, 0.3], hullLift: [0.05, 1.1], fireball: 1.5, cloud300: 7, debris: [2.5, 14], column: 40, shockAt(r) }`
(seconds after `Impact.t`; `shockAt(r) = r / 340`). The forward hull lifting is the ships system's job - `hullLift` is its window.

## Smoke shadow (fw2)

The pall and the big columns take the sun (or moon) off the ground, the sea, the ships and the smoke below them.
`smokeshadow.js` rebuilds a top-down map of the smoke's optical depth every `quantum` (1 s) of sim time and on every cut, from the
ANALYTIC plume shapes of the active emitters (the CPU mirror of the particle kinematics: centreline, plume radius, sprite size,
opacity, octave densities, fades; bursts such as the Arizona mushroom as one blob), never by rendering particles:
- the map lies on the plane y = 0, every point projected along the light: `q = xz + B.xy * y`, `B.xy = -L.xz / L.y`, so a
  receiver looks up the texel its own light ray passes through.  192 x 192 RGBA8 = transmittance in four height bands
  (below 150 m, 150-450, 450-1100, above 1100): a receiver counts only the smoke above it (aircraft over the pall stay lit).
- each plume is sampled at 4-10 ages (log-spaced), segments subdivided until the projected blobs overlap; each sample is an
  anisotropic gaussian (long axis along the light's azimuth: the vertical spread projects that way) whose integral is the
  projected opaque area of the particles it stands for (`n(a) * da * -ln(1 - alpha) * pi * s^2`).  Blobs are drawn into a
  4-level pyramid where they span about a texel, then summed up (bilinear) - the cost per blob is bounded.
- the map frame follows the camera: centre where the view meets the ground (at most `lead` x span ahead), side 18-48 km by
  camera height in quarter-octave steps, snapped to 8 texels.  Pure function of (quantized sim time, map frame, light): a seek
  and playback give the same map.  Strength fades in with the light's elevation (2-6 deg); by moonlight x 0.85 x illumination.

Uniforms + GLSL (shared objects; `GLSL_SMOKE_SHADOW` is guarded by `#ifndef PH_SMOKE_SHADOW`):
```js
import { smokeShadowUniforms, GLSL_SMOKE_SHADOW } from '../fx/smokeshadow.js';    // no fx instance needed (module-level objects)
uniforms: app.makeUniforms({ ...smokeShadowUniforms(), ... })                    // phSmokeTex, phSmokeA, phSmokeB
fragment: `${FRAG_PARS} ${GLSL_SMOKE_SHADOW} ... sun *= phSmokeShadow(vFogViewPos);`   // with fog: true
          phSmokeShadowAt(renderPos)            any render-space point (no fog varyings needed)
          phSmokeShadowAbove(renderPos, gap)    only the smoke more than `gap` m above the point (smoke particles use 220 m)
```
Without the fx system (or before the first frame) strength is 0 and every lookup returns 1.  The particles take
`mix(1, phCloudShadow, 0.8) * phSmokeShadowAbove(p, 220)^0.75`.

**Core hook (adopted)**: `src/core/atmosphere.js` owns the hook. It exports `smokeShadow = { tex: { value }, a: Float32Array(4),
b: Float32Array(4) }` (fx fills `tex.value` at module load) and `GLSL_SMOKE_SHADOW` (this module re-exports the core's text),
adds `phSmokeTex / phSmokeA / phSmokeB` to every fog uniform set, and in `fog_pars_fragment` defines `phCloudShadowOnly()` (the
cloud alone), the smoke GLSL, `#define PH_CLOUD_SHADOW_HAS_SMOKE` and `phCloudShadow(vp) = phCloudShadowOnly(vp) * phSmokeShadow(vp)`.
So every material that takes the cloud shadow - built-in materials through the lighting chunk (terrain, ships, installations,
aircraft), and the custom shaders that call `phCloudShadow` (ocean, vegetation, people crowds, aircraft blobs) - takes the smoke
shadow with no change of its own.  Built-in materials hold CLONES of the texture uniform; they share the one GL texture (same
source and parameters), which fx uploads with `renderer.initTexture` right after each rebuild.  A/B: set
`SMOKE_SHADOW_TUNING.on = false` and seek (the map is rebuilt on every cut).  `dev/scenes/fw2_smokeshadow.js` is now a no-op patch
kept for A/B renders.

Tunables: `SMOKE_SHADOW_TUNING` (`size`, `spanMin/Max/PerAlt`, `lead`, `quantum`, `gain` (1 = what the particles draw),
`profile`, `maxTau`, `minLife` (shorter-lived emitters cast nothing), `samples`, `maxSub`, `minElev/fullElev`, `bands`).
Cost: one rebuild per sim second and per cut: 1-2 k blobs at the peak of the attack, 3-25 ms on this loaded software machine
(load 10-20; see the hand-over), no draw call, 147 KB texture upload.  Limitations: a receiver inside a band counts the share
of that band above it (uniform within the band); smoke trails of aircraft in flight and emitters living under 18 s cast none;
the map ends 18-48 km across (edge faded over 14 %); a column's own slice cannot be told from smoke between a puff and the sun,
hence the 220 m gap for particles.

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

- **Flames close up (fs3)**: a flame particle (`heat > 0`) samples its tongue tile through a domain warp that flows up
  through the sprite (`uTime`, the director's ambient clock, so time-lapse shots do not race; per-particle phase `vFl.x`):
  the root stays put, the upper half whips about and tears into licks; each tongue flickers on its own (+-16 %). Heat falls
  from the root (x1.26: the white-yellow core, a new top step of `flameRamp`) to the tip (x0.45: deep orange-red) with
  turbulence; where a tip has cooled below ~0.36 it turns into opaque soot (dark, lit by the ambient light and the fire's
  under-glow, not additive) that fades with the particle's age. Stateless: a pure function of sim time, `uTime` and hashed
  per-particle constants. No heat shimmer (it would need a refraction pass).
- **Debris fragments (fs3)**: particles of the DEBRIS tile tumble at a steady 5-18 rad/s (they do not settle like smoke) and
  turn edge-on and face-on (width x 0.22-1, brightness x 0.55-1). The Arizona magazine throws 48 fast pieces (40-150 m/s, drag
  0.42) and 112 heavy slow ones (10-55 m/s, drag 0.5) that arc over and rain back around the hull, with short motion streaks;
  24 unequal smoke-trailed streamers (was 36 thin dark ones: a regular 'hedgehog' of radial dashes) whose trails swell into
  soft smoke and fade within ~6 s.
- **Ramming (fs3)**: k 2.2 at the default size: a 160-drop burst out to both sides of the stem, a sheet up the stem as the
  forefoot rides over the boat, heavy drops falling back, a 9 s boil of churned white water where the boat was forced under,
  mist, a foam patch and a longer-lived second foam patch. Still no flash, fire or light.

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
Streamers cost `16 x segs` particles each: Arizona 24 x 48 = 1 152 (fs3; was 36), Shaw 72 x 48 = 3 456, a bomb hit 10 x 32 = 320. Arizona debris chunks 48 + 112 (was 96).
Nothing is allocated per frame by this system (plan queries allocate inside the plan, at most 4 per sim second).
fw2, full application at `medium`, load 24-26 on the shared 4-core machine: steady frames 0.6-0.9 ms; smoke-shadow rebuild
(once per sim second and on a cut) 1.6-30 ms with 200-2 150 blobs (median about 8 ms; expect a third of that unloaded);
the worst fx frame of a cut (group creation + shadow rebuild) 13-71 ms in a 20-cut sequence through the attack chapters.
Draw calls unchanged (2); the shadow map adds one 147 KB texture upload per rebuild and one texture tap per lit fragment.
Pool: 60 000 particles x `quality.particles` (18 000 at low, 96 000 cap at ultra). Emitter rows: 1024.
The emitter table (393 KB) is re-uploaded every frame.

## Known limitations

- No depth-buffer soft particles (no scene depth texture is exposed): sprites cut hard where they pass behind
  geometry. Bases are kept dense and small, and sprites fade softly at the water / ground plane instead.
- Particles do not cast sun-shadow-map shadows; the smoke shadow map (above) shades the world and the smoke below the pall.
  Built-in and other systems' materials receive it only once the core hook is adopted (or the system adds the chunk).
- Within a 16-particle block the order is by age, not depth; visible only as slight mixing inside very thick smoke.
- Impacts are fixed in the world: the 40-60 s of smoke after a hit on a ship under way stays where the hit happened.
- `env.wind` is assumed steady: a change of wind re-bends every plume at once.
- Decals assume flat ground / calm water; on slopes a scorch mark floats or clips.
- Plumes end after one particle lifetime (max 1000 s, ~6-7 km down-wind at 10 kn) instead of filling the island.
- The pall is drawn by sprites up to 300 m across; from directly underneath it is a soft grey-brown ceiling without
  the ragged detail of the photographs.
- The cloud system composites all clouds either before (camera below the deck) or after (above) every smoke sprite:
  a column that rises through the cloud deck is not interleaved with it.
- Oil slicks and the fireball glow are flat decals at sea level: they do not follow the swell, are hidden by land only
  through the depth test, and the slick does not avoid hulls or the shore while drifting.
- The plan's three `oil` Fire records stay where the plan puts them (two of them overlap hulls); the drifting patches
  (`OIL_DRIFT`) follow a fixed path, not a current field, and do not spread as one sheet (four separate patches).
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
- Burning oil drift (`OIL_DRIFT`, fw2): environment.md has the ebb and the breeze pushing the oil south-west along the Ford
  Island shore, engulfing the sterns of West Virginia and Tennessee and reaching California about 10:00 (chronology 10:02:
  California abandoned "with burning oil drifting down on her").  The route outboard of Oklahoma, Maryland and the F-4 wharf,
  the four release times, sizes, thinning and the 45 minutes of burning at California are my assumptions; the speed
  (0.12 m/s, 690 m in 100 minutes) follows from the two documented ends.
- Ramming: Monaghan's bow riding over the midget submarine - spray heights and foam size are estimates (no photograph).
- Dry dock: the effect of a bomb on the dry dock floor (coral-concrete dust, scorch) is the ground-burst recipe; no source.

### fs3 additions (interpolated, visual choices)
- Flame turbulence speed (2.3 sprite-heights per s of `uTime`), the root/tip heat factors (1.26 / 0.45), the soot threshold and the
  per-tongue flicker (+-16 %) are chosen by eye against colour footage of oil and ship fires; no measurement.
- The ram's spray, drops and boil are sized for legibility at the film's 170 - 230 m, larger than a glancing blow at the plan's
  ~6 kn would throw; the record says only that Monaghan rammed the boat and rode over it.
- Near-miss column variety (height x0.7-1.25, width x0.8-1.2, 0-0.35 s late, lean <= 8 deg) stands for fuse delay, burst depth and
  the bomb's angle of entry; the plan's impact times are kept, the visible rise starts up to 0.35 s after them.
- Arizona debris: 24 streamers, 48 fast + 112 slow fragments; the split and the drags (0.42 / 0.5 per s, i.e. 15 - 25 m/s falling)
  are assumptions. `funnel_smoke_underway` opacity 0.02 + 0.12 k + 0.4 k^2 is a visual choice (destroyers 0.2 -> 0.06).
- Signal flares: head 0.3 m, trail glow [1.2, 0.3, 0.03] for 0.08 s - a smaller bright projectile; the trail was not seen in the
  two tr_flare frames rendered (doc 540.5 / 547.2), so the change is unconfirmed on screen.

## Round 5 fixes (fb5)

- `torpedo_hit`: the after-smoke is a short, low grey-brown haze of spray, mud and oil (19 s, 24 m, blackness 0.42, life <= 20 s)
  instead of a 42 s, 80 m brown-black column: the Row read as burning at 07:57 although the plan has no fire there before 08:10, and
  the Japanese photograph of the torpedo attack shows white water and spreading oil. The black columns are the plan's fires.
- `aircraft_crash`: every crash of the day is a single-engine aircraft. Into the water: fireball `EXPLOSION_TUNING.crashFireballWater`
  6 m (x max(0.8, k)), 0.5 s burn, 2.2 s life, the splash leading, a 14 s fuel fire of radius 2.6 k, a weaker flash light; on land
  `crashFireball` 10 m (was 15 m everywhere - at Nevada's side at 08:03:07 it read as an explosion aboard her).
- Shaw (`magazineShaw`): 20 streamers of 96 overlapping, larger trail puffs (was 72 x 48 thin ones), slower and wider (they curve),
  28 + 36 sparks with half the streak length (was 80 + 96: the "sparkler" of needles), the fireball denser and longer (144 puffs,
  10 s) rolling into black, plus a black billow that rises into the column.
- Signal flares: a 0.35 s muzzle flash and a puff of powder smoke at the observer's seat, so a still at the shot shows which
  aircraft fired (the trail's foot is left behind in the air).
- Not done: the horizontal banding of the long overnight plumes in am_dec8 (g5-03; the smoke-shadow map was ruled out by the
  review, the cause - octave boundaries or flat puff layers - is not identified); the straight edges of large ship-fire flame
  blocks (g5-09); a warm reflection of the Arizona flash on the water (g3-17, ocean).

## Round 6 fixes (fw6)

- **Banded plumes under a low sun (g5-03, am_dec8).** Cause found: not the smoke-shadow map but the CLOUD shadow lookup of every
  smoke particle - under a 7 deg sun it moves ~8 m sideways per metre of height, so the pall sampled alternating clouds in
  horizontal bands. `particles.js`: the cloud shadow on smoke fades in with the key light's elevation (`CLOUD_SH_ELEV` = sin 4 deg ->
  sin 15 deg); the shots after about 07:45 are unchanged. (A render with the term removed showed the bands gone; the fix keeps it
  above 15 deg.)
- **Flash light on the water (g3-17).** The beige / lilac wash was the additive GLOW decal (decals.js), not the point lights (the
  ocean shader does not use them). The glow is now a rough-sea specular lobe toward the fireball (`GLOW_HEIGHT` 0.2 of the decal
  radius, mean square slope `GLOW_SLOPE2` 0.03, Fresnel) - a warm glitter column on the camera's side of the fire - plus a small
  pool under the fire. Seen at br_az_hit 817.8 and sw_shaw_explodes 1232.05.
- **Shaw's trails (g5-05).** Streamer trail puffs are evenly spaced along the flight (small jitter only; fully random slots left
  gaps of two spacings = beads), overlap more (`TRAIL_OVERLAP` 1.05 -> 1.7) and Shaw's meander less (turb 0.12); new streamer option
  `skip` (m, emitter field `trailSkip`, stored in the streamer-only slot eAux.z) drops the trail puffs inside the fireball (Shaw: 50 m).
- **Water spray reads white (fb_ram request).** Bright neutral particles (water spray, steam: min albedo > 0.35, not warm) are lit as
  a scattering medium: sunlight regardless of the sprite normal (x `SPRAY_SCATTER.x` 0.85, with the cloud / smoke shadow) plus
  sky light (x 1.35). The Monaghan ram burst and the Curtiss near-miss columns read white instead of grey-brown.
- **Flame-card edges (g5-09).** Flame tongues shrink toward the rim of their source (`FLAME_RIM` 0.6 from 62 % of the radius out):
  the ends of a fire block taper instead of ending in a straight vertical edge.

## Round 6 follow-up (fw6b)

- **Spray form (regression of r6's SPRAY_SCATTER).** The r6 scatter term replaced the lit shading of every bright neutral particle
  (spray, steam) and kept only 0.8 + 0.2 AO of its texture: sunlit near-miss columns lost their streaky jets and read as flat white
  blobs (br_tenn 871.5: region mean 194, std 15). `SPRAY_FORM = vec4(0.55, 0.6, 0.6, 0.4)`: x share of the scattered sun that
  follows the sprite normal (wrap), y share of the texture's crevice AO kept, z share of the lit shading replaced for spray /
  steam, w the same for streamer smoke trails (the vertex shader marks a trail puff with `vFl.x = -1`; vFl.x is a flame phase
  only). br_tenn 871.5 now: mean 166, std 17 (r5 grey 127), white with its jets; fb_ram and the Curtiss shell splashes keep form.
- **Shaw (g5-05).** Fireball `burn` 2.0 -> 1.3, and the fireball emitter gets intensity `keys` (1 -> 0.2 at +4 s -> 0.04 at
  +7 s): a burst's fire under-light (`glow`, scaled by the emitter's CURRENT intensity) stayed at full strength for its whole
  10 s life and lit the smoke orange. At +5.5 s (doc 1238.6) the centre is now dark brown-black smoke behind the trails, and the
  trails (wet share 0.4) are shaded grey with lit tops instead of flat cotton white. Still: at +2 s the trails read as chains
  of round puffs, and the black crown over the fireball is above the frame in sw_shaw_explodes.
  A soot crown emitter and wisp-tile trails were tried and removed (the crown is above the frame in sw_shaw_explodes, sorted in
  front it covered the fireball; wisp tiles broke the trails into flakes). Streamers accept `tile0` / `tiles` / `roll` options.

## Round 7 (ac7): Shaw

- **Streamer trails (g5-05).** A streamer's trail puff (the shader's `vFl.x = -1` marker) is drawn as a soft tube section along
  the head's flight instead of the lumpy puff silhouette (`particles.js TRAIL_TUBE` 0.65 = share of the alpha taken from the tube
  profile), it is always aligned along the flight and at least 1.7 x as long as it is wide, so neighbouring puffs merge into one
  trail (grown puffs closer than their size were drawn round: the chains of white beads at +2 s). Shaw's trails are thinner
  (size 3.0 -> 2.4 m, growth 9 -> 6.5 m) and greyer (trail colour = structOld / steam 0.55, was 0.7).
- **Shaw's fireball (g5-05).** The one 58 m ball read as a round orange disc; it is now four fireballs - a main ball (48 m, 70
  puffs) and three lobes at fixed offsets (30 m low along the dock, 26 m high on the other side, a 22 m rising jet), 144 puffs as
  before, the same keys, burn and colours - an irregular, lumpy mass.

## Round 7b (ac7b): Shaw

- **Trails (g5-05, r7 left them as fat bright fingers with round glowing tips at +5 s and beaded at low).** Shaw now throws 28
  streamers of 64 puffs (was 20 x 96: 1,792 particles, was 1,920), trail size 1.5 m growing 3.6 m over 3 s (was 2.4 / 6.5 / 2.5),
  burning heads 1.1 m (was 2.0), trail glow `emisTau` 0.5 s (was 0.8), and intensity keys on the streamer (1 -> 0.8 at +1.5 s ->
  0.32 at +3.5 s -> 0.12 at +6 s): a trail puff laid late is smaller, fainter and cooler, so each trail tapers as its fragment
  burns out. `streamers()` accepts `keys`. In the fragment shader a trail puff takes `TRAIL_SMOOTH` (0.75) of its shading normal
  and crevice texture from a smooth cylinder across its axis (each puff's own lumps drew the sections as beads at every tier;
  inside a branch taken by trail fragments only), and `TRAIL_TUBE` 0.65 -> 0.8. The decisive fix: `STREAMER_COHERE` (1.0) - a
  trail puff takes its point in the source sphere and its rise from its STREAMER (`rS = rnd3(streamer, 94, seed)`), not from
  its own hash: every puff of a trail drew its own point within the 8 m source radius, so a thin trail was scattered metres off
  its path into separate dashes / beads. Now head and trail share one path and the trails read as continuous thin arcs, as in
  the photograph. Applies to every streamer (Arizona, bomb hits).
- **Fireball (g5-05).** Main ball 48 -> 40 m (48 puffs), five lobes (was three: + a 20 m lobe low across the dock, + an 18 m
  lobe up on the far side), 138 puffs (was 144, so the fill cost of the screen-filling ball does not grow); intensity keys 1 -> 0.75 at +1.2 s -> 0.17 at +3.2 s -> 0.03 at +6 s (was
  0.8 / +1.5, 0.2 / +4, 0.04 / +7): wider than high and ragged, and it goes over to smoke sooner.
- Reconstruction notes: the trail taper and the fireball lobes are matched by eye to the photograph taken from Ford Island;
  fragment count and sizes are not documented.

