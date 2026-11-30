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
| `weapons-tracers` | tracer rounds of light AA (`1.1in`, `.50`, `.30`), aircraft guns (strafes and air-to-air), shells (`kind: 'shell'`), muzzle flashes of every gun incl. the heavy ones and rifles | instanced streaks animated on the GPU from (muzzle, velocity, fire time, burn time, drag): `s(t) = ln(1 + k v0 t) / k`, gravity drop, streak length = speed x `shutter` (0.03 s), never thinner than `STREAK_TUNING.minPx` pixels. Additive HDR light tuned WITH the post system's bloom: a bright head with a white-hot core (only where the streak is resolved), an exposure trail fading to nothing behind it, brightness x `dayGain` (0.7; fs3, was 0.5) in daylight and x `nightGain` at night (`uDayFactor`). Flashes are additive. |
| `weapons-puffs` | flak bursts (flash, hot core for 0.25 s, black puff swelling to `size` (5-inch 20 m, 3-inch 13 m across) in about 3 s, drifting with `env.wind`, sheared and thinning to a grey smudge by 55 s), dust spurts and small splashes along strafe lines, torpedo entry splashes | instanced billboards. A flak burst is a 3D CLUSTER of `FLAK_TUNING.lobes` (4) billboards - a core and lobes thrown out in hashed directions that shear apart as it ages - each shaded as a lumpy sphere (sun side, sky side, darker creases) through `GLSL_LIGHTING`, fogged; age computed on the GPU from the birth time; sorted back to front when the buffer is rebuilt |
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

### Aimed at the aircraft the plan names (fw2: `plan.aaAim`)
When the plan has `aaAim(site, t)` (the battle system's stateless choice of the aircraft a site is tracking, a pure function
of floor(t)), every gun takes its target from it - heavy guns at each window start, light guns at each 1 s chunk - instead of
the nearest flight:
- heavy: each round bursts at the aircraft's TRUE position at burst time (two-step time of flight), minus the under-lead of
  `AA_AIM` (it trails the aircraft by `lag` s of its own flight and sits `low` m below it on average), plus the fuze / laying
  errors of `FLAK_ERR` scaled by `err`.  Early in the attack (until 08:30) lag 1.0-2.8 s, 55 m low, wider errors; from 09:00
  0.2-1.2 s, 15 m low: the bursts cluster behind and below the bombers over the harbor, closing up in the second wave.
- light AA: each burst aims at the aircraft's true position a share `lead` of the time of flight ahead (0.2-0.85 early,
  0.45-1.05 later) with the burst aim error and per-round cone as before, so the streams of several guns converge just
  behind a real low-flying aircraft.  `aaAim` returning null = nothing in reach = the gun is silent.
- plans without `aaAim` (the demo plan) keep the nearest-target logic below.  `w.AA_AIM` is exported (edit before the first frame).
Density is unchanged (`FLAK_TUNING.rateScale` 0.08): about 210-335 bursts alive at 08:20-09:05 in the full film.

### Flak (`logic.flakWindow`, fallback without `aaAim`)
For every heavy `AASite` (`5in`, `3in`) and window: with probability `activity(t)` per slot (`rate x
FLAK_TUNING.rateScale` rounds per second at activity 1) a shot is fired at the nearest enemy flight within the gun's
range (9 km / 6.5 km) that is ABOVE `minTargetAlt` (150 m: time-fuzed guns do not engage torpedo planes and strafers on
the deck - before this the aprons were covered in low bursts), using a linear predictor from the window start, so a
manoeuvring target is missed. The burst is placed at the predicted point plus errors (`FLAK_ERR`: along the line of
fire 40 m + 3.5 % of range, lateral 18 m + 1.4 %, vertical 18 m + 1.2 %); `salvoShare` (0.7) of the along-track error
is one fuze setting shared by all rounds of that gun in the window, so bursts come in clusters at one height. It
trails the target by 0.25-1.4 s of its flight and is never lower than `minBurstAlt` 180-300 m above the ground. 10 % of
rounds are duds (no burst). No target in range -> no fire.
`rateScale` (0.08): the plan's heavy sites sum to about 60 rounds per second at full activity (every barrel at drill
rate), which put 2 300+ puffs in the sky at once and hit the buffer cap. `research/environment.md` section 3 has "well
over a hundred black puffs at once" by the second wave; with 0.08 the full plan shows about 300 at 09:05. Result on the demo plan: 253 bursts, median miss 130 m, none within 15 m;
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
  small splash on water (`app.height.isWater`).  Inside a dry rectangle of the ocean (`logic.dryDockAt(app, x, z, t)` from
  `ocean.dryLevelAt`: Dry Dock No. 1 until it floods about 09:20) strikes are dust on the dock floor; on the flooding dock,
  splashes on the risen water.
- Tracers, strikes and entry splashes are skipped when `|time.scale| > tuning.maxTimeScale` (time-lapse).

### Wakes (`wakes.js`, `logic.WakeTrack`)
Sources: every registry entity of kind `ship` or `boat`, every ship-like entity (`state(t)` + `length`), plus
entities passed to `addWake()`. A source leaves a wake while it moved faster than 0.4 m/s at any time in the last
`wakeSamples x wakeStep` = 180 s. The centreline is the hull's own past positions on a fixed 6 s grid
(`getPosition(K * 6 s)`: memoised, one new sample every 6 s, all 30 recomputed after a jump), so a turning ship drags
a curved wake and a ship that has stopped leaves a detached, fading one. Foam age = time since the stern passed;
strength follows the speed at that time. The fragment shader draws the foam core (e-folding 55 s), the smooth scar
(120 s) and the bow / stern Kelvin arms (tan 0.34 = 18.8 deg, fading over a few ship lengths).
A white bow wave is drawn along the forward third of the waterline (`bowFoam`), the water right behind the transom is
all white for about half a ship length at speed (stern wash - what a carrier at 24 knots drags), and the Kelvin arms
are thin feathered crests (`armGain`), not filled wedges. Inside the harbor raster (`landMask`) every ribbon vertex
that is not on water (`app.height.isWater`) gets strength 0, so a wake, its arms or a torpedo track never lie on a
shore or a quay.
Torpedoes: a 1.6-5 m wide pale, broken track (`torpTrackAlpha` 0.5) from the water-entry point to the torpedo, appearing 2.5 s after it passed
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
w.GUNS, w.AIR_GUN, w.FLAK_ERR, w.FLAK_TUNING, w.PUFF_TUNING, w.WAKE_TUNING, w.STREAK_COLORS, w.STREAK_TUNING, w.ORD_COLORS    // data tables (edit before the first frame; uniforms copy some at init)
w.logic   // the logic module (flakVisible(ctx, sites, t, ahead, cb), Targets, ...); w.ctx, w.sites for inspection
```
Data in: `plan.ordnance` (kinds `torpedo bomb800 bomb250 bomb60 depth_charge shell`; `tw` = water entry of torpedoes),
`plan.strafes`, `plan.aa` (`attach` resolved through `app.registry`, `localToWorld(t, local)` when present; a site
whose entity is not registered yet waits for it), `plan.flights` (targets, firing aircraft). No plan, the demo plan
and `plan-ready` rebuilds are tolerated (`app.plan !== bound plan` is also checked every frame).

## Performance in the assembled film (measured, full plan: 352 flights, 449 AA sites, 09:05 harbor wide, `high`, 300 frames of 1/30 s, shared software machine)
- median **0.3-0.4 ms** per frame, p90 0.4-0.7 ms once the windows are memoised; draw calls 4; 2048 tracer records, 1328 puff
  billboards (332 bursts x 4 lobes), 17 wake ribbons / 5 k triangles.
- Generation is spread out: the tracer chunk after next (449 sites, then the aircraft) and the next flak window (target
  snapshot 40 flights a frame, then the heavy sites) are produced over `tuning.prewarmFrames` (24) frames BEFORE their
  second - pure memoisation, the records are the same as when everything is generated at once, which is what still
  happens after a seek or a cut. Before this a second boundary cost up to 139 ms on this machine (23 ms typical); now
  0.4-1.6 ms on most boundaries and 3-11 ms on some 4-second window boundaries (puff buffer rebuild; the machine is
  noisy, the same pass run twice differs by 5x in the tail).
- `airChunk` asks `flight.state(t).firing` at four instants of a chunk before generating that flight's 16 rounds.
- Cut cost (fw2): `flakVisible` is now window-major, so all sites of one window share the plan's one sky scan (`aaAim` caches
  one second at a time; site-major order rescanned the sky for every site and window).  Node, full plan, load ~26 on 4 cores:
  generating every flak window of a cut 1.4-2.4 s (site-major) -> 0.10-0.27 s (window-major).  In the browser (same load) the
  worst weapons frame of a cut was 0.6-2.9 s in a 20-cut sequence before the change and 0.16-0.85 s after it (08:10, with 431
  sites firing, is the worst: the six tracer chunks of the cut, one sky scan each, plus the flak windows).  Steady frames
  0.4-0.8 ms.  Tracer chunks depend on the camera and are not looked ahead.
- Tracer buffer (fs3, `Streaks.fill`): once per second it holds the rounds that burn during that second (rounds that burnt out
  before it, and the next second's, are skipped) and, when there are more than its capacity (`2048 x quality.particles`; 1229 at
  medium), the NEAREST to the camera (one typed-array sort per second, no per-frame allocation). Before, the chunks were copied
  oldest first until the buffer was full: with battle3's 160 machine-gun sites every busy second saturated it with dead 4 s old
  rounds and future ones, so no live tracer was drawn anywhere in the film (09:05 Navy Yard: 0 live rounds of 1229 -> streams
  visible). `stats.tracersDropped` counts the rounds left out.
- Look-ahead (fs3): from `tuning.lookAhead` (20 s, was 8) before the cut, on frames that are not tool-stepped (`app.manual`) in slices until `lookAheadMs` (2.5 ms) are spent (tool frames: `lookAheadSites` per frame as before); `_lookAhead` reads the core's `app.prefetch` (`{ active, shot, seq, t, scale, camPos, inSeconds }`) and falls back
  to the director's shot list.  Never on a cut frame (`time.jumped`).  After the flak windows it generates the TRACER CHUNKS the next
  shot's first frame draws (`floor(t / CHUNK) - tracerChunksBack .. + 1`) for the next camera, `sites / prewarmFrames` AA sites per
  frame, into `_pfTr`; on the cut frame, when the camera lands in the prepared 1 km cell within 25 m of the prepared camera, those
  chunks are taken over instead of being generated at once (`stats.adopted`, `stats.lookAheadChunks`).  Same records as the
  synchronous path (the chunk content depends on the camera only through the `tracerRange` cull).  Skipped when the next shot runs
  faster than `maxTimeScale`.  Without `app.prefetch` (no camera) only the flak windows are prepared, as before.
- Documentary look-ahead (fw2, `_lookAhead`): in the last `tuning.lookAhead` (8) s of a shot the flak windows the NEXT shot
  shows on its first frame (71 s of bursts) are generated, `lookAheadSites` (24) heavy sites per frame, window by window (the
  plan's sky scan is shared per second).  Pure memoisation.  `stats.lookAhead` counts them; `stats.peakMs` (worst frame since a
  tool set it to 0) and `stats.recent` (Float32Array ring of the last 8 frames' cost) are for cut-cost measurements.

## Performance of the primitives (measured earlier, `dev/scenes/acw_perf.js`: 400 flights, 150 AA sites, 16 hulls, 40 torpedoes, 30 strafes)
- steady state **0.24 ms** per frame (ordnance matrices + 62 wake ribbons / 6.5 k triangles); budget 1.5 ms
- forced full rebuild of both GPU buffers with all six tracer chunks regenerated: 3.1 ms. In normal play one tracer
  chunk is generated per sim second and the puff buffer is rebuilt every 4 s, so the spike is a fraction of that;
  a camera cut pays the full rebuild once.
- 1000 puffs + 614 tracer records at `low` (buffer caps scale with `quality.particles`).

## Limitations / not verified
- Not checked on a real GPU at 60 fps. Tracers and flak were re-tuned in the assembled scene with the post system at
  `medium` (bloom on) in software GL; no frame of the shot list shows a light-AA burst from close by, so the tracer
  head / core balance at short range is tuned by reasoning, not by eye.
- Flak bursts are clusters of 4 billboards: lumpy and lit, with parallax between the lobes, but still billboards from
  very close; no soft-particle depth fade against geometry. Puffs are sorted only when the buffer is rebuilt (every 4 s).
- Heavy guns ignore targets below 150 m altogether (in the record 5-inch guns did fire at torpedo planes with short
  fuzes); `tools/acw-check.mjs` runs without ship entities, so its flak table covers only the shore batteries.
- The wake ribbon has 7 vertices across and one sample per 6 s of travel: in the open-sea swell it follows the long
  waves only approximately and may be clipped by steep crests (checked from the air over the demo carrier at `low`:
  no visible clipping; not checked at deck level). The Kelvin arms are a drawn pattern, not a wave simulation, and are
  not displaced into the ocean's normals. The land mask is per vertex (7 across a ship ribbon): a shoreline cuts the
  wake along the triangle edges, softened only by interpolation.
- Torpedo tracks are straight segments between eleven samples of the ordnance path, masked on land but not clipped by
  ships (the track of a miss runs on to `p1`).
- A pre-warmed tracer chunk is culled around the camera position of the frames in which it was generated (up to a
  second before it is shown); a gun exactly at the 7 km tracer range may differ from the same frame reached by a seek.
- Guns take the target `plan.aaAim` gives (spread over the raid by the battle system's hash); they have no arcs or masking,
  and nothing they fire ever hits (losses come from the plan; the plan's shoot-down times are not synchronised with a burst).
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
  on Honolulu. How dense the sky becomes follows the plan's `AASite.activity` and `rate` scaled by
  `FLAK_TUNING.rateScale` = 0.08, a value chosen so that the full plan gives the "well over a hundred puffs at once" of
  the dossier (about 300 at the peak) - it is NOT derived from an ammunition count. The 150 m engagement floor, the
  180-300 m burst floor and the shared fuze error per 4 s window are invented.
- Tracers by day are drawn at 0.7 / 1.6 of their night brightness (`STREAK_TUNING.dayGain`, was 0.5) and never thinner than 1.2 px (`minPx`, was 0.75): ship .50 streams were invisible at 110-300 m in daylight renders (battle3). Visual choices.
- Under-lead (`AA_AIM`, fw2): that the gunners trailed their targets, worst in the first half hour, is the usual account of crews
  firing in local control with hand-cut fuzes; the lags, the low offsets and the 08:30-09:00 blend are invented to match the
  dossier's "near misses" and Fuchida's "sky clouded with near misses", not measured.
- Bow wave, stern wash and arm strengths are tuned by eye from memory of aerial photographs of destroyers and
  carriers at speed; nothing is computed from hull form or Froude number.
- Tracer colours (US red, 1.1-inch red-orange, Japanese yellow-orange), tracer ratios and burn times are plausible
  values, not sourced per weapon. Burst rhythm and aiming errors of the light guns are invented.
- Wake geometry constants (foam and scar lifetimes, arm fading) are tuned by eye against aerial photographs of
  destroyers at moderate speed; strength scales with speed (nothing below 0.4 m/s, full above about 6 m/s).

## Round 5 fixes (fb5)

- Tracers (`draw.js STREAK_THIN { near: 300, far: 1600, keepFar: 0.15, clearM: 35 }`): by day (`app.env.dayFactor`) a round from a
  gun farther than `near` from the camera is kept with a probability falling to `keepFar` at `far` (hashed on the round: the same
  rounds on every frame and after a seek), and a round from such a gun whose straight path passes within `clearM` of the camera is
  dropped. `TUNING.shutter` 0.03 -> 0.045 s (longer streaks). The uniform rain of identical dashes over the harbour is thinner;
  the streams near the camera and the guns are unchanged.
- Wakes: a small source (length < 30-60 m: midgets, launches) gets soft edges and a broken, quickly fading scar (16 s instead of
  `scarLife`); a submarine at periscope depth (state.depth 1.2 - 3.2 m) leaves only a narrow feather (5 m source, 0.45 m beam);
  deeper, nothing.
- Torpedo entry: a torpedo not launched by a flight (the midgets' bow tubes) throws a 2.2 m boil (`TUNING.tubeBoil`) instead of
  the 7 m aerial entry column.
- Heavy AA muzzle flash (`logic.js aaChunk`): drawn 4.5 m out along the line of fire (ahead of the barrel, clear of the mount and
  its shield) for 0.16 s (was at the mount centre for 0.11 s: hidden by the mount in fb_forgy's daylight close-up).

## Round 6 fixes (fw6)

- **Tracers (g5-04, g3-19).** `STREAK_THIN = { near: 250, far: 1200, keepFar: 0.08, clearM: 50, keepNear: 0.5, groundY: 45, boostIn: 150,
  boostOut: 520 }`: by day the far field falls to 8 % (was 15 % at 1600 m), rounds of ship / shore guns (muzzle below 45 m, not
  firing downward) within 250 m are kept at 50 % (aircraft guns keep every round), any round passing within 50 m of the camera is
  dropped, and the rounds kept within 520 m are drawn up to 1.6x longer and 1.8x brighter (`iC.w` = 1 + boost, written by
  `Streaks.fill`; flashes keep their size there). Fewer, readable streams instead of a rain of dashes; still parallel where many
  guns aim at one aircraft (no per-gun convergence drawn).
- **Midget torpedo track (fb_curtiss request).** `buildTorpedoTrack(D, o, t, seed, tube)`: a torpedo whose `by` is not a flight
  shows its bubble track 1.9 s sooner, 2x stronger and 1.2 m wide (`WAKE_TUNING.torpTubeGain / torpTubeLead / torpTubeWidth`);
  track opacity is clamped at 0.9.

## Round 6 follow-up (fw6b)

- **Tracer rain from guns out of the picture (g5-04, g3-19).** `STREAK_THIN` adds `keepOff` 0.35, `keepCross` 0.12, `offMargin`
  0.12, `clearOff` 160: by day a round of a ship / shore gun whose muzzle is outside the picture (widened by 12 %) is kept with
  probability 0.35 when its burn-out point lies inside the picture (aimed into it - logic.aaChunk aims at plan.aaAim's aircraft)
  and 0.12 when it only crosses the frame; such rounds are also dropped when they pass within 160 m of the camera (the long
  streaks across the foreground water). Rounds from a gun in view keep the r6 rules. `Streaks.view = { m: projection x inverse
  camera (global frame), ox, oy, oz }` is set by the weapons system before each fill; the streak buffer is now also refilled on a
  cut (`time.jumped`), since the selection depends on the picture; `view.ym` is the share of the frame height the director's
  letterbox leaves visible (2.39:1 at letterbox 1), so a gun under the bar counts as out of the picture. Night (dayFactor 0):
  unchanged. br_nevada_torp 747.6: ~35 dashes over Ford Island -> ~8 faint far ones. The selection uses the camera of the frame
  that fills the buffer (once per sim second, and on a cut), like the r5 distance rules.
- **Heavy-gun muzzle flashes (g4-12).** `logic.FLASH_SHARE = 0.5`: only `FLAK_TUNING.rateScale` (8 %) of a heavy site's plan
  rate becomes a drawn burst, so a 5-inch mount flashed about once a minute. aaChunk now adds flash-only rounds at 50 % of the
  plan rate x activity, aimed at plan.aaAim's aircraft, only for sites inside `ctx.cull` (near the camera). Pure function of the
  chunk (hashed slots). Note: the browser plan's AA site locals for New Orleans (kit anchors: z -17.9, -9.5, 0, 8.1 port side)
  differ from the node plan's (catalogue anchors.aa: z -35.8, -11.9, 11.9) - node probes (tools/fw6b-aa.mjs, fw6b-flashes.mjs)
  give the right TIMES but not the browser positions.

### Wakes, round 7 (sh7, `wakes.js` only)
- **A ship that has only just got under way** (g5-08: Akagi gathering way from rest at 10:08:20, 3.5-4.1 kn in am_return) had no
  track sample clear of her hull, so `buildShipWake` returned no ribbon at all. The ribbon is now extended astern along her heading
  (to 0.6 L or 40 m behind the stern) when fewer than three points exist.
- **Screw wash when gathering way**: the gain of speed over the last 12 s (two `getVelocity` samples - stateless) gives a boost
  0..1 (fading out above 9 kn), carried in the ship ribbon's kind channel (0..0.4); the shader adds a churned boil astern
  (`exp(-ds / max(0.3 L, 40))`) independent of the speed-scaled foam.
- **Low speeds respond sooner**: `strength(v)` = max(the old curve, (1 - exp(-(v - 0.25) / 3.6)) / 0.96): 0.2 at 2 kn, 0.4 at 4 kn;
  12 kn and above unchanged.
- **Kind 3 (`KIND.HULL`)**: `buildHullFoam(D, e, t, { strength, oily, width })` - the hull-contact band the ships system draws with
  its own `WakeDecals` instance (lapping foam, or a dark slick round wrecks and burning ships). `ribbon(..., latOff)` takes the
  lateral offset of that band. The weapons system's own wake mesh is unchanged in cost.

## Round 7 (ac7): bombs, gun smoke, converging streams

- **Bomb models (g3-13).** The falling bombs were one generic ogive with two crossed plates. `draw.js` adds two shapes to the
  merged ordnance geometry (`SHAPE.AP` 16, `SHAPE.GP` 32; `index.js BOMB_SHAPE` maps `bomb800` -> AP, `bomb250` / `bomb60` -> GP;
  any other kind keeps `SHAPE.BOMB`):
  - Type 99 No. 80 Mk 5 (`bomb800`): a converted 40 / 41 cm AP shell - blunt capped ogive, long parallel body, boat-tailed base,
    a sheet-metal tail cone with four plain fins (span 1.24 x the body diameter).
  - Type 98 No. 25 land bomb / Type 97 No. 6 (`bomb250`, `bomb60`): pointed ogive, short body, long tapering tail cone, four
    fins braced by an open strut ring (1.4 x diameter), a pale band behind the nose.
  `TUNING.bombs` now uses the dimensions of the bombs the aircraft carry (aircraft `planekit_parts.js ORD`: 2.43 x 0.41, 1.8 x
  0.30, 1.0 x 0.20 m), so a bomb no longer grows at release (was 2.83 / 1.81 / 1.08 m long). 1,276 triangles per ordnance
  instance (was 476; the mask collapses the unused shapes); a few bombs are in flight at once.
- **Heavy-gun muzzle smoke (g4-12).** Every heavy round that draws a muzzle flash (drawn bursts and the r6b flash-only rounds,
  near the camera only) also writes a smoke record (`logic.COLOR.SMOKE` 5, `logic.GUN_SMOKE = { life 4.2 s, size 1.5 x
  gun.flash, out 6.5 m along the line of fire }`): a lumpy brown-grey puff, lit by sun and sky (`GLSL_LIGHTING`), that swells
  in about 0.35 s, rises 1.6 m/s, drifts with `uWind` and thins out. Drawn by the tracer material (alpha-blended through its
  premultiplied output), no new draw call; records are flash-like (zero velocity), so the day thinning of `Streaks.fill` does
  not touch them. Not fogged (the tracer material has no fog; the puffs exist only near the camera).
- **Converging light-AA streams (g5-04, g3-19).** `logic.TRACER_CONVERGE = { shareLead: true, burstErr: 0.4 }`: the share of
  lead held in a 2.5 s burst is hashed on the TARGET flight (and the burst index), not on the gun, so every gun tracking one
  aircraft (`plan.aaAim`) aims at the same point behind it; the burst's own aim error is 0.4 (was 0.8) of the gun's cone.
  The streams of several guns now meet near the aircraft instead of spreading 100 m+ along its path. Where the aircraft is
  out of the picture (sw_nevada_aground: guns under the letterbox, target off the top right) the streams still look nearly
  parallel - that is perspective, not aiming.

## Round 7b (ac7b): gun smoke and converging streams

- **Gun smoke (regressions of r7).** `logic.GUN_SMOKE` is now `{ life 3.2 s, size 0.95 x gun.flash, out 6.5 m }` (a 5-inch puff
  about 5 m in radius, swelling to ~7 m; was 4.2 s / 1.5 x). The tracer material now has `fog: true` and the smoke branch (only)
  applies `phFog`, so it sinks into the haze like the plume behind it; tracers and flashes still end with `FRAG_END_NOFOG`.
  New `draw.GUN_SMOKE_LOOK = { alpha 0.85, minPx [2.5, 9], maxFrame [0.22, 0.5], near [1.5, 4] }` (compiled in as defines):
  a puff whose radius is under 2.5 px is not drawn and fades in up to 9 px (from 1-2 km the puffs were bright white dots over
  Nevada's dark plume - they are drawn after the fx smoke); a puff whose diameter covers more than 22 % of the frame height
  fades out by 50 %, and one within 1.5-4 radii of the lens fades in (fb_miller_gun: the puffs of the 5-inch mounts next to
  the camera laid a pale veil over the burning-Arizona background). Darker albedo (0.20 -> 0.30 brown-grey, was 0.24 -> 0.42).
- **Converging streams (g5-04 / g3-19): measured, not changed further.** `tools/ac7b-conv.mjs` (node, ships + plan as in the
  browser) measures, per 1 s chunk with two or more of a ship's light guns firing, the spread of the aim points 600 m out:
  Nevada 08:55-09:12, median 26 m with a per-gun lead (pre-r7) -> 21 m with the r7 shared lead, and the share of chunks whose
  guns' mean lines of fire differ by more than 6 deg 18 % -> 15 %. The streams of one ship do converge; in sw_nevada_aground the
  aircraft is 600-1000 m away and out of the frame, and the visible first 200-300 m of streams from guns 20-40 m apart are close
  to parallel (perspective). A per-ship concentration of fire (guns borrowing the ship's common target) was tried and removed:
  it changed neither number. The fallback path (a plan without `aaAim`) now also uses the target-hashed lead share and
  `burstErr` (it kept the per-gun lead and 0.8).

### Reconstruction notes (r7)
- Bomb shapes from published drawings of the Type 99 No. 80 Mk 5 and Type 98 No. 25 (proportions only; no dimensioned drawing
  in research/). The No. 25's strut ring and the pale nose band, and the colours (dark grey shell, grey sheet-metal tail),
  are interpolated; Japanese bomb colour bands are not in the dossiers.
- Gun smoke: 5-inch / 25 and 3-inch / 50 guns fired smokeless powder; a brief brown-grey puff at the muzzle is assumed. Size,
  colour and life are by eye (r7b: smaller and shorter-lived).
