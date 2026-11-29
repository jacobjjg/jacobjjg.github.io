# weapons - ordnance in flight, tracers, flak, strafe strikes, wakes

System id `weapons`, update order 48. Everything that flies, runs or streaks between attacker and target, and what
moving hulls do to the water. All of it is a stateless function of sim time, read from `app.plan` (`ordnance`,
`strafes`, `aa`, `flights`) and the ship entities of `app.registry`. Explosions, water columns and fires at impact are
the fx system's job and are not duplicated here.

```
index.js   the system: plan binding, imperative API, per-frame feed, TUNING
logic.js   renderer-free generators (run in node): Targets, flakWindow, aaChunk, airChunk, strafeStrikes, WakeTrack
draw.js    OrdnanceMesh (instanced models), Streaks (tracers + muzzle flashes), Puffs (flak, dust, splashes)
wakes.js   WakeDecals: ship wakes, torpedo bubble tracks, the dark shape of a running torpedo
```
Checks: `node --import ./tools/node-three.mjs tools/acw-check.mjs [--battle demo]` (tables + invariants);
`dev/scenes/acw_perf.js` (synthetic plan, `window.__acwPerf()`).

## What is drawn (4 draw calls)

| draw call | content | how |
|---|---|---|
| `weapons-ordnance` | Type 91 Mod 2 torpedo (5.47 m x 0.45 m, dark body, wooden tail box and roll flippers until `tw`), 800 / 250 / 60 kg bombs (one unit bomb scaled to the lengths and diameters of `battle/ordnance.js`), depth charges (0.45 x 0.70 m drum) | one `InstancedMesh` of a merged geometry; a per-instance bit mask collapses the shapes that are not wanted. Position / orientation from `ordnance.getPosition(t)` / `getQuaternion(t)` every frame. 476 triangles per instance. |
| `weapons-tracers` | tracer rounds of light AA (`1.1in`, `.50`, `.30`), aircraft guns (strafes and air-to-air), shells (`kind: 'shell'`), muzzle flashes of every gun incl. the heavy ones and rifles | instanced streaks animated on the GPU from (muzzle, velocity, fire time, burn time, drag): `s(t) = ln(1 + k v0 t) / k`, gravity drop, streak length = speed x `shutter` (0.03 s), never thinner than about a pixel. Premultiplied blending so a tracer keeps its colour against a bright sky; flashes are additive. |
| `weapons-puffs` | flak bursts (flash, hot core for 0.25 s, dense black-brown puff swelling to `size` (5-inch 20 m, 3-inch 13 m) in about 3 s, drifting with `env.wind`, sheared and thinning to nothing at 55 s), dust spurts and small splashes along strafe lines, torpedo entry splashes | instanced billboards, lit with `GLSL_LIGHTING` (wrap lighting on a fake sphere normal), fogged, soft noisy edges; age computed on the GPU from the birth time; sorted back to front when the buffer is rebuilt |
| `weapons-wakes` | ship wakes (turbulent foam core behind the stern, pale "scar", Kelvin V arms from bow and stern), torpedo bubble tracks, the dark body of a running torpedo | one dynamic ribbon mesh rebuilt every frame; see "Wakes" |

Budget at `high`: 4 draw calls (limit 12); triangles: wakes <= 16 k vertices (about 6.5 k triangles with 16 hulls
and 40 torpedo tracks), puffs <= 8 k, tracers <= 4 k, ordnance 476 per item - far below 120 k.

### Statelessness
"Round k of a burst is a hash." Time is cut into windows (`WIN` = 4 s for targeting and flak, `CHUNK` = 1 s for
tracers). What a gun fires in a window depends only on (site id, window index, the plan): target = the nearest flight
of the other side in range at the window start (positions of all flights are snapshotted once per window and shared
by all guns), shot times, aiming errors and burst positions are hashes. The lists are immutable, so they are
memoised; the GPU buffers hold fire / birth times and are only rewritten when the window or chunk index changes, the
camera anchor moves (1024 m grid) or something is added. A seek shows the bursts that were fired up to 55 s earlier,
already swollen and drifted. Verified: same `--t` reached directly and after other times -> 0 differing pixels
(battle + aircraft + weapons; two times); `acw-check` compares a fresh context visited in another order.

### Flak (`logic.flakWindow`)
For every heavy `AASite` (`5in`, `3in`) and window: with probability `activity(t)` per slot (`rate` rounds per second
at activity 1) a shot is fired at the nearest enemy flight within the gun's range (9 km / 6.5 km) using a linear
predictor from the window start, so a manoeuvring target is missed. The burst is placed at the predicted point plus
errors (`FLAK_ERR`: along the line of fire 40 m + 3.5 % of range, lateral 18 m + 1.4 %, vertical 18 m + 1.2 %) and
trails the target by 0.25-1.4 s of its flight; never lower than 35-95 m above the ground. 10 % of rounds are duds (no
burst). No target in range -> no fire. Result on the demo plan: 253 bursts, median miss 130 m, none within 15 m;
almost nothing in the first minute, a pock-marked sky once `activity` is high. With the stress fixture (150 sites,
64 of them heavy, activity 0.9-1.0): about 700-1000 bursts alive at once.
If more bursts are alive than the buffer holds (4096 x `quality.particles`, minus 160 kept for strikes) they are
thinned deterministically by their own seed.

### Tracers (`logic.aaChunk`, `logic.airChunk`)
- Light AA: bursts of about 2.5 s with pauses (hash per site), tracer rate per `GUNS[caliber].tracer` scaled by
  `rate`, aimed at the same target with only part of the correct lead (30-110 %, constant during a burst), a burst
  aim error and a per-round cone; never below the horizontal. Rifles (`rifle`) only flash.
- Aircraft: for each `plan.strafes` record rounds fly from the firing aircraft (two gun lanes 1.9 m either side of
  the centreline, position / attitude of the `by` flight at the fire time) to the swept point of the line `p0 -> p1`
  and end there; for `state(t).firing` without a strafe (air-to-air) rounds leave along the nose with the aircraft's
  velocity added. 16 tracers per second. Japanese tracers are drawn yellow-orange, US red (see notes).
- Strike effects (`logic.strafeStrikes`): about 20 strikes per second of burst in two lanes; a dust spurt on land, a
  small splash on water (`app.height.isWater`).
- Tracers, strikes and entry splashes are skipped when `|time.scale| > tuning.maxTimeScale` (time-lapse).

### Wakes (`wakes.js`, `logic.WakeTrack`)
Sources: every registry entity of kind `ship` or `boat`, every ship-like entity (`state(t)` + `length`), plus
entities passed to `addWake()`. A source leaves a wake while it moved faster than 0.4 m/s at any time in the last
`wakeSamples x wakeStep` = 180 s. The centreline is the hull's own past positions on a fixed 6 s grid
(`getPosition(K * 6 s)`: memoised, one new sample every 6 s, all 30 recomputed after a jump), so a turning ship drags
a curved wake and a ship that has stopped leaves a detached, fading one. Foam age = time since the stern passed;
strength follows the speed at that time. The fragment shader draws the foam core (e-folding 55 s), the smooth scar
(120 s) and the bow / stern Kelvin arms (tan 0.34 = 18.8 deg, fading over a few ship lengths).
Torpedoes: a 2.6-5 m wide pale track from the water-entry point to the torpedo, appearing 2.5 s after it passed
(bubbles rising), fading over 60 s and still visible after the hit; the torpedo itself is a soft dark spindle on the
surface ahead of its track (the model below the surface is hidden by the ocean).
Depth: the ribbon sits 0.12 m above still water, rides the waves through the ocean system's `GLSL_OCEAN_DISPLACE`
hook when that system is loaded, and pulls its logarithmic depth 0.35 m + 0.12 % toward the camera (polygonOffset
has no effect once `gl_FragDepth` is written).

## Public API

```js
const w = app.getSystem('weapons');
w.addOrdnance(o)   // Ordnance contract object, or a plain spec { id?, kind, t0, t1, p0, p1, v0?, tw? } (bombs ballistic, the rest linear) -> the Ordnance
w.addStrafe({ id?, by?, t0, t1, p0, p1 })                          // tracers + strikes; without a known `by` flight the rounds come down a shallow dive along the line
w.addAASite({ id?, attach?, local?, pos?, caliber, activity: [[t, 0..1], ...], rate?, side? })
w.addBurst({ pos: [x, y, z], t, size? })                           // one flak burst
w.addPuff({ pos, t, kind: w.PUFF.FLAK | DUST | SPLASH | ENTRY, size })
w.addTracer({ p0, v: [vx, vy, vz], t, life?, color? /* w.COLOR.US | US_HEAVY | JP | SHELL */, width?, k? })
w.addWake(entityOrId)                                              // small craft that are not ship entities (needs getPosition; length / beam optional)
w.clear()                                                          // everything added imperatively
w.stats   // { ordnance, tracers, puffs, flak, wakes (ribbons), wakeTris, sites, cpuMs, rebuildMs }
w.tuning  // TUNING: ordnanceRange 9 km, tracerRange 7 km, strikeRange 6 km, flakRange 45 km, wakeRange 30 km, maxTimeScale 12,
          //         shutter 0.03 s, tracerChunksBack 4, wakeSamples 30, wakeStep 6 s, bombs {kind: [diameter, length]}, depthCharge, entrySplash 7 m
w.GUNS, w.AIR_GUN, w.FLAK_ERR, w.PUFF_TUNING, w.WAKE_TUNING, w.STREAK_COLORS, w.ORD_COLORS    // data tables (edit before the first frame; uniforms copy some at init)
w.logic   // the logic module (flakVisible(ctx, sites, t, ahead, cb), Targets, ...); w.ctx, w.sites for inspection
```
Data in: `plan.ordnance` (kinds `torpedo bomb800 bomb250 bomb60 depth_charge shell`; `tw` = water entry of torpedoes),
`plan.strafes`, `plan.aa` (`attach` resolved through `app.registry`, `localToWorld(t, local)` when present; a site
whose entity is not registered yet waits for it), `plan.flights` (targets, firing aircraft). No plan, the demo plan
and `plan-ready` rebuilds are tolerated (`app.plan !== bound plan` is also checked every frame).

## Performance (measured, headless software GL machine, `dev/scenes/acw_perf.js`: 400 flights, 150 AA sites, 16 hulls, 40 torpedoes, 30 strafes)
- steady state **0.24 ms** per frame (ordnance matrices + 62 wake ribbons / 6.5 k triangles); budget 1.5 ms
- forced full rebuild of both GPU buffers with all six tracer chunks regenerated: 3.1 ms. In normal play one tracer
  chunk is generated per sim second and the puff buffer is rebuilt every 4 s, so the spike is a fraction of that;
  a camera cut pays the full rebuild once.
- 1000 puffs + 614 tracer records at `low` (buffer caps scale with `quality.particles`).

## Limitations / not verified
- Not checked on a real GPU at 60 fps, with the post system (bloom) or with the real wave builders (they did not exist
  yet); only the demo plan and the synthetic fixture. Tracer brightness was tuned without bloom.
- Flak puffs are single billboards: soft and lit, but a burst seen from very close is a flat sprite; no soft-particle
  depth fade against geometry. Puffs are sorted only when the buffer is rebuilt (every 4 s).
- The wake ribbon has 7 vertices across and one sample per 6 s of travel: in the open-sea swell it follows the long
  waves only approximately and may be clipped by steep crests (checked from the air over the demo carrier at `low`:
  no visible clipping; not checked at deck level). The Kelvin arms are a drawn pattern, not a wave simulation, and are
  not displaced into the ocean's normals. Wakes do not know about land: a hull whose path crosses land drags foam over it.
- Torpedo tracks are straight segments between six samples of the ordnance path and are not clipped by ships or shore
  (the demo's third torpedo misses and its track runs on until `t1`).
- AA guns pick the nearest target only; fire is not distributed, guns have no arcs or masking, and nothing they fire
  ever hits (losses come from the plan; the plan's shoot-down times are not synchronised with a burst).
- The aircraft-gun muzzle positions are generic (two lanes 1.9 m from the centreline) for every type.
- Shells are drawn as a streak from `p0` to `p1`; the demo's two shells have zero flight time and show only a flash.
- Dust / splash choice uses the height field's water mask, not the ships: bullets "striking" a ship produce splashes.

## Reconstruction notes (what is interpolated)
- Type 91 Mod 2 colours (dark body, darker warhead, plywood tail) and the shape of the wooden stabiliser box are
  schematic; dimensions 5.47 m x 0.45 m as briefed. Run depth, speed (about 42 kn; the demo runs measure 43-45 kn),
  water entry and the plunge come from `battle/ordnance.js`.
- The bubble-track timing (surfacing delay 2.5 s, fading over about a minute, widening 1.3 -> 3.7 m half width) is a
  visual estimate from wartime footage descriptions, not a measured quantity.
- Bomb dimensions follow `battle/ordnance.js` (800 kg: 2.83 m x 0.41 m; the brief quotes 2.4 m); the shape is one
  generic ogive body with four fins for all three bombs.
- Flak: the error model (`FLAK_ERR`), the 10 % dud share, puff sizes and the 55 s lifetime are interpolated. The
  research (wave2.md section 10) gives only a relative intensity curve and notes that unburst Navy 5-inch shells fell
  on Honolulu; how dense the sky becomes is decided by the plan's `AASite.activity` and `rate`, not here.
- Tracer colours (US red, 1.1-inch red-orange, Japanese yellow-orange), tracer ratios and burn times are plausible
  values, not sourced per weapon. Burst rhythm and aiming errors of the light guns are invented.
- Wake geometry constants (foam and scar lifetimes, arm fading) are tuned by eye against aerial photographs of
  destroyers at moderate speed; strength scales with speed (nothing below 0.4 m/s, full above about 6 m/s).
