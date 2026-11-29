# Performance and robustness on real hardware

Owner files: `src/core/app.js` (quality choice, render loop, resize, context loss), `src/core/governor.js`
(frame-time governor and first-run tier choice; renderer-free), `src/main.js` (boot, loader, preload, warm-up),
`tools/pf-*.mjs`. This file documents what they do, their tunables and limits. Nobody has run the film on a real
GPU yet: everything here is built to be right by construction and checked with simulated machines
(`tools/pf-gov-check.mjs`) and the software renderer (`tools/pf-check.mjs`, `tools/pf-boot.mjs`).

## 1. Quality tier at first run

`?q=low|medium|high|ultra` (or the viewer's stored choice in the settings, which the HUD turns into `?q=`) fixes
the tier. Otherwise `chooseTier()` (governor.js) picks it, conservatively:

| GPU class (from `WEBGL_debug_renderer_info`) | tier | scene pixels to start with |
|---|---|---|
| software (SwiftShader, llvmpipe, WARP) | low | 0.6 MP |
| mobile (Android / iOS / iPadOS, Adreno, Mali, PowerVR) | low | 1.0 MP |
| integrated (Intel HD / UHD, Radeon Vega / "Radeon Graphics") | low | 1.0 MP |
| fast integrated (Iris Xe / Plus / Pro, Arc integrated, Radeon 680M / 780M) | medium | 1.5 MP |
| Apple M-series, "Apple GPU" (Safari masks the model) | medium | 2.1 MP |
| Apple M Pro / Max / Ultra | high | 3.7 MP |
| older discrete (GeForce GT / MX, unnamed Radeon) | medium | 1.5 MP |
| discrete (RTX, GTX 960+ / 10xx / 16xx, Radeon RX, Arc A / B) | high | 3.7 MP |
| unknown / masked | medium | 1.5 MP |

Then: 2 CPU cores or 2 GB of memory cap it at low, 4 cores or 4 GB at medium (`navigator.hardwareConcurrency`,
`deviceMemory`). The starting render scale `k` is chosen so the scene target holds no more pixels than the class
is trusted with before it has been measured (devicePixelRatio and canvas size enter here); the governor climbs
from there. `ultra` is never chosen automatically at first run. What an earlier session learnt on the same GPU
(`localStorage['ph.perf.v1']`: `{ gpu, tier, noUp, k, at }`, ignored after 30 days) moves the start one tier down
(it ran below 30 fps) or one tier up (it had sustained headroom and never slowed down); a GPU that was once
stepped down is not raised again by a later headroom verdict. `app.qualityChoice` = `{ tier, k, cls, why, forced, gpu }`.

## 2. Frame-time governor

`app.governor` (`Governor` in governor.js), fed once per live frame by `App._govern()`:
the rAF interval, the frame's JS time and, where `EXT_disjoint_timer_query_webgl2` exists (Chrome / Edge
desktop), the GPU time of the frame. Statistics are taken over the last second (median, 80th and 95th
percentile, so single hitches do not count) and evaluated every 0.5 s.

- **Render scale `k`** (0.5 .. 1, linear): steps down (x0.88, or x0.75 when a frame takes three or more refresh
  intervals; with a GPU timer straight to the measured budget) when the 80th-percentile interval has been above
  20.5 ms for 0.9 s; steps up (x1.07) after the 95th percentile has been below 17.6 ms for `upWait` seconds
  (4 s, doubled up to 128 s each time a step up does not hold, halved again when one does; with a GPU timer a
  step up is taken only when the measured GPU time predicts it fits). 49 .. 57 fps is the dead band. A descent
  to the floor that bought less than 10 % is undone (CPU / geometry bound) and not retried for 60 s, 120 s, ...
- **How `k` is applied**: down to 0.6 it is the post system's internal HDR target (`post.setScale`): canvas, HUD,
  grain and bloom footprint keep their size and nothing else is reallocated. Below 0.6 the canvas pixel ratio
  shrinks as well (full `resize()` chain). Without the post system the canvas pixel ratio carries all of it.
  The post system's own adaptive scale is switched off at init: there is one controller (or none with `?gov=0`).
- **Tier step (live)**: below ~28 fps (median above 36 ms) for 4 s with nothing left to give, never in the first
  second of a shot and at most every 8 s: `liveTier` goes one down. Live effects: the pixel ceilings
  (`pixelRatio`, `maxPixels`) of the lower tier, the floor of `k` x0.8 (0.5 -> 0.4 -> 0.32), and
  `app.quality.dyn = { tier, scale, particles, crowd, foliage, cloud }` (multipliers <= 1 relative to the built
  tier). The event `quality` `{ type, tier, liveTier, recommend, scale, needsReload }` is emitted. Everything else
  of a tier is read once at init and needs a reload (table below), so the lower tier is stored and becomes the
  starting tier of the next session. After 30 s of headroom at full resolution the live tier steps back up
  toward the built tier.
- **Never touches picture content**: only resolution and (through `quality.dyn`, for systems that adopt it)
  counts. Tool-stepped frames (`?manual=1`, `?capture=1`: `tools/shot.mjs`, `tools/capture.mjs`) bypass it
  entirely, as do `?pr=` and `?scale=`. `?q=` fixes the tier (the governor then only adapts resolution);
  `?gov=0` switches all adaptation off and renders at the tier's full resolution (the first-run start scale is
  not applied either).
- **Dev display**: with `?dev=1` (live loop) a one-line readout bottom left: tier, live tier, `k`, fps, median /
  p80 interval, CPU and GPU ms, what bounds the frame, number of steps, draw calls, pixel ratio, last reason.

Which `app.quality` fields are live:

| field | live? | where it is read |
|---|---|---|
| `pixelRatio`, `maxPixels` | live (core `_resize`) | - |
| `dyn.scale` (= `k`) | live (post HDR target, then canvas) | - |
| `dyn.crowd` | live | people: figure cap x `dyn.crowd` every frame |
| `dyn.foliage` | live | vegetation: card cap x `dyn.foliage` (the instance buffers are re-filled when it changes) |
| `dyn.cloud` | live | clouds: march scale (sky/clouds.js) |
| `dyn.particles` | live | fx (plume LOD) and weapons (spawn counts) |
| `msaa`, `bloom`, `post` | reload | post init (render target samples, shader define), vegetation alpha-to-coverage |
| `shadows`, `shadowMap` | reload | sky init (light + map), radar, aircraft, vegetation |
| `particles` | reload | fx pool size, weapons caps (init) |
| `crowd` | reload | people cap (init) |
| `foliage` | reload | vegetation card cap (init) |
| `oceanDetail`, `terrainDetail`, `cloudDetail` | reload | ocean / terrain meshes, cloud march tier (init) |
| `anisotropy`, `envMapSize` | reload | textures at init, sky environment map |

## 3. Boot

1. `main.js` declares the big rasters and data files as `<link rel="preload">` at once (production boot only;
   table `PRELOAD`, kept honest by `tools/pf-boot.mjs --live`), so their downloads overlap the module loading
   and the first systems instead of queueing behind one another. `?preload=0` switches it off.
2. All system modules are probed and imported in parallel; registration keeps the manifest order.
3. `App.init()` yields to the browser between systems (when the previous one took more than 24 ms) so the
   loader paints; `progress` events carry `{ label, id, done, total }` at the start of a system and
   `{ ..., ms, failed, finished: true }` at its end. The bar is weighted by typical init cost (`WEIGHT`).
4. Production only, behind the loader (`?warm=0` switches it off): the opening view is rendered once, then
   **every material in the world is handed to the shader compiler at once** (`renderer.compileAsync(scene)`, which
   covers invisible objects too: with `KHR_parallel_shader_compile` the driver links them on its own threads while the
   loader animates), then each program's first use is forced (`program.getUniforms()`) so that browsers without the
   extension (Safari, software GL) take the link stall here and not on the first frame of a shot (budget 4 s, the
   loader paints every 0.1 s). The compile is done against the post system's HDR target: three.js builds a
   different program variant for a render target (no tone mapping, linear output) than for the canvas, and a
   first attempt that compiled for the canvas produced 38 programs of which none was ever used. Then every shot of
   the cold open (the film's first minute had the worst first-visit hitches: hero hulls, crowds, terrain tiles) and
   the first shot of each later chapter are rendered once, for lazily built objects, shadow / post programs and
   first-use texture and buffer uploads; then the opening view again. The whole warm-up stops starting new work
   after 7 s (`WARM_TOTAL_MS`), and a device whose opening frame took more than 1.5 s (`WARM_SLOW_MS`: software
   GL, a very weak GPU) skips it entirely (`boot.warmSkipped`; `?warm=all` forces it). Compiling and visiting
   change nothing in the picture (stateless rule). `window.__ph.precompile(budgetMs)` runs the compile step on
   demand (`tools/pf-check.mjs --warm`). Measured (high, software GL, 14 representative cuts): programs compiled
   on cut frames 27 -> 11; the rest belong to objects that are built lazily at their first visit (ship hero
   decks / cloth / rigging lines, two custom shaders, shadow-depth variants).
5. If an essential system (director, sky, terrain, ocean, ships, battle) failed, or WebGL 2 is not there, the
   loader's failure panel says what happened and that reloading is the remedy. Other failed systems are logged
   and the film runs without them.

`window.__ph.info().boot`: `mainAt`, `importMs`, `heightMs`, `initMs`, `readyAt`, `firstFrameAt`,
`firstFrameMs`, `warmMs`, `warmFrames`, `compileMs`, `compiled` (programs added by the precompile), `linked`,
`yields`, `preload` (ms since navigation start), `failed` (systems the film runs without; the event
`boot-degraded` `{ failed }` carries the same list for the HUD).

## 4. Display changes, hidden tab, context loss

- Resize, orientation change, fullscreen change, a `ResizeObserver` on the canvas, a `matchMedia` watch on
  `devicePixelRatio` (another monitor, browser zoom) and a per-frame read of `devicePixelRatio` (the media query
  did not fire for an emulated 2 -> 1 change at constant CSS size) all queue one `_resize()` for the start of the
  next frame; nothing is reallocated when size and pixel ratio did not change.
- Film clock and sound: `time.dt` (smoothing, UI fades) is clamped to 0.1 s per frame, but in doc mode the
  documentary clock is advanced by the full frame interval up to 4 s (`DOC_CATCHUP_S` in app.js). Narration plays
  on the audio clock in real time; a film clock that lost the excess of every slow frame (the original behaviour)
  ran at 0.8x on an 8 fps machine and fell 0.1 - 0.5 s further behind the voice at every cut that hitched. Longer
  gaps (debugger, system sleep) are a suspension and are not caught up. A seek (scrub, chapter jump, mode change)
  restarts the film at exactly the requested time: the seek frame does not advance it and the next frame does not
  catch up the time the seek frame took (a narration line starting there is only started after that frame).
  Tool-stepped frames (`app.frame(dt)`) are unaffected: all of this exists only in the live loop.
- Hidden tab: rAF stops, so the film clock stops; the audio system suspends itself on the same event. On return
  the first interval is discarded (clock and governor). Event `visibility` `{ hidden }`.
- `webglcontextlost`: the clock is paused, a message with a reload button is shown, the position in the film is
  written to `sessionStorage['ph.resume']`. `webglcontextrestored`: the page reloads (GPU-baked data cannot be
  rebuilt in place) and, once the viewer presses "begin" again, the film continues where it was.
  `?ctxreload=0` carries on in place instead (diagnosis only). Events `contextlost`, `contextrestored`.

## 5. Edits made in other systems (performance only, output identical)

- `src/systems/ocean/seastate.js`, `SeaState.bake()`: the shelter-map bake (about 0.25 - 0.4 s of CPU) is a pure
  function of the wind direction; every cut between two times or places whose wind rounds to different 5-degree
  steps paid it again (pf-check: `ocean` 240 - 275 ms on every seek at kb_niitaka / am_return). The last four
  directions are now kept (`BAKE_CACHE`, about 1.5 MB each). Proof: `tools/pf-seacache-check.mjs` (cached data and
  texture bytes equal a fresh bake: 375 ms -> 0.2 ms) and identical PNG md5 for a fresh bake, a cache hit and the
  frame before the change (doc 1255).

## 5a. Cuts: prefetch and frame budgets

The film has 130 cuts and every cut is a seek. What a cut frame would have to build (terrain tiles of a new area, the
mountain shadow of another sun, vegetation cells, crowds) is prepared while the previous shot plays, and in the live loop
no cut frame does more than a frame budget of building.

**`app.prefetch`** (core, `App._updatePrefetch`, after the director's update every frame):
`{ enabled, active, shot, index, docT, inSeconds, t, scale, camPos, target, fov, seq }`: the first frame of the director's
next shot (its sim time, sim rate and camera), taken once per shot from the director's pure `evaluate(nextShot.start)`.
`active` is true in doc mode while a next shot exists; `inSeconds` counts down to the cut; `seq` changes whenever the target
changes. A pure function of documentary time. `?prefetch=0` keeps it inactive (the comparison switch). Consumers:

| system | what it builds ahead | budget |
|---|---|---|
| terrain | tile LODs the next shot's camera wants (nearest first, resumable row slices), its two mountain-shadow bakes | what is left of `TUNE.frameMs` (3 ms) live; `TUNE.prefetchMs` (3 ms) per tool-stepped frame; never on a cut frame |
| vegetation | the cells the next camera surveys (both tiers) | `TUNE.prefetchBudget` (2 ms) on live frames that did nothing else; 2 ms per tool-stepped frame |
| people | crowd groups active at the next sim time within figure range of the next camera or 700 m of its target | one group per frame, not on a cut frame |
| weapons (own look-ahead, not changed here) | flak windows of the next shot | its own `lookAhead` |

**The rule**: prefetching changes only WHEN something is built, never what is drawn. Tool-stepped frames (`?manual=1`,
`?capture=1`) still build everything their view needs at once, so screenshots are exact whatever was built before; the
proof is `tools/cut-frames.mjs` (same film frames with `?prefetch=0` and on, reached by different seek orders: identical
bytes).

**Live-loop budgets** (not in tool-stepped frames, not in the first 4 frames): terrain builds within 3 ms per frame (6 ms on
a cut frame) and draws the next coarser LOD that exists until the wanted one is built (the coarsest LOD of every tile is
built at init); a mountain-shadow bake not yet in the cache keeps the previous picture up until its row slices are done.
Vegetation generates the cells within `cutNear` (300 m) on a cut frame and the rest within 3 ms per frame (every 5th frame
shows what has arrived).

**Measured** (high 1920 x 1080, software GL, machine load 17 - 33 on 4 cores; before = the original files served with
`--override-dir`, run in parallel with after): all 129 cuts with a 2 s lead in 16 frames: terrain worst cut frame 1859 ->
82 ms (mean 117.5 -> 6.7), vegetation 694 -> 265 ms (mean 15.9 -> 5.5), people 255 -> 169 ms (mean 7.8 -> 3.3); ten heavy
cuts with a 6 s lead in 90 frames: terrain 489 -> 10.6 ms (mean 152 -> 5.9), vegetation 276 -> 8.4 (mean 70.9 -> 2.6),
people 183 -> 6.0 (mean 29.4 -> 1.05). Only one run each could be made at that load (the brief asked for three).
Tool-stepped cut frames are exact and therefore pay up to two mountain-shadow bakes on a first visit to a minute.

**Measuring**: `tools/pf-check.mjs --only livecut` plays the last 3 s before every cut (45 frames) in the live-loop code paths
(no `?manual`, the rAF loop stopped and frames driven by the tool) and reports the cut frame per system and the worst lead-in
frame (what the prefetch costs while the previous shot plays). `--query prefetch=0` gives the same without prefetch,
`--override-dir DIR` serves a snapshot of files over the tree (before / after in one tree state).

## 6. Tools

```
node tools/pf-gov-check.mjs                    governor against 18 simulated machines + tier table (no browser)
node tools/pf-boot.mjs [--q low] [--runs 3] [--live] [--profile] [--override src/main.js=/old/main.js]
node tools/pf-check.mjs [--q high] [--only hitch,leak,draw,live] [--out report.json] [--warm]
node tools/pf-probe.mjs [--query "manual=1&dev=1&q=low"] [--override a=b] [--eval "js"]   one boot, info + errors + an eval
node --import ./tools/node-three.mjs tools/pf-seacache-check.mjs                         sea-state bake cache = fresh bake
node tools/pf-check.mjs --only livecut [--query prefetch=0] [--override-dir DIR] [--cuts id,id]   live-loop cut frames (5a)
node --import ./tools/node-three.mjs tools/cut-shadow-check.mjs                          terrain mountain-shadow bake = the original march, byte for byte
node tools/cut-frames.mjs ...                                                            prefetch / seek-order neutrality (identical PNG bytes)
```
`pf-check` steps the film at its 130 cuts with rasterisation discarded (update logic, LOD choice, draw
submission and shader compilation are real; pixels are not), so a 1080p `high` session takes minutes on the
software renderer. It prints the top hitches by system (first visit against a warm revisit), resource counts
over repeated tours, draw calls and triangles per system against the frame budget, and runs a live session for
resize / DPR / hidden tab / context loss.

## 7. Limits

- No measurement on a real GPU exists. The governor's thresholds are reasoned and simulated, not tuned on hardware.
- A tier step is live for resolution and for the crowd, foliage, cloud and particle counts; everything else of a tier
  (shadow maps, MSAA, mesh detail) follows only at the next session's lower tier.
- Without the GPU timer (Firefox, Safari) headroom is found by trial: a step up that does not hold costs about
  1.5 s of missed frames before it is taken back; the back-off makes such trials rare (at most one per 128 s).
- The warm-up covers one view per chapter; shots that bring in a material for the first time later can still
  stall on a slow shader compiler (`pf-check` lists those cuts).

## 8. Measurements (2026-11-29, software GL on a shared 4-core machine; load 1 - 18, so read medians and ranges)

Boot, `tools/pf-boot.mjs --q low --runs 3` (960x540, tool-stepped), init ms per system, median of 3 cold runs:

| | original core (`--override`) | now | | original | now |
|---|---|---|---|---|---|
| battle | 1866 | 1244 - 1944 | terrain | 1338 | 1146 - 1641 |
| vegetation | 1266 | 925 - 1468 | clouds | 569 | 410 - 547 |
| ocean | 545 | 494 - 615 | map | 764 | 304 - 437 |
| aircraft | 714 | 350 - 522 | ships | 442 | 356 - 602 |
| sky | 444 | 294 - 387 | installations | 303 | 211 - 454 |
| sum of init | 8948 | 5968 - 8945 | modules (parallel import) | - | 214 - 411 |

The system inits are other owners' code and unchanged by this work: the spread is machine load. What the core
changed: modules are imported in parallel (one HEAD + import per system in sequence before), the loader paints
between systems (14 yields), the production boot preloads 22 files at once and warms up behind the loader. CPU self
time during boot (profile, low): native 11 s (of which shader link on first use 2.8 s, texture uploads 0.8 s,
one GPU read-back 0.7 s), three.js 4.6 s, battle plan 1.4 s, terrain 0.6 s, heightfield 0.36 s, aircraft kit 0.36 s,
ocean sea state 0.32 s, cloud noise 0.26 s, sky model 0.25 s (requests in the pf report).

Hitches, `tools/pf-check.mjs --q high` (1920x1080, first frame of all 130 shots in film order): 16 cuts compiled 33
shader programs; the precompile (now behind the loader) cuts the programs compiled on 14 representative cut frames
from 27 to 11. Every-seek costs: terrain mountain-shadow bake 180 - 250 ms, ocean sea-state bake 240 - 275 ms
(fixed: cache), vegetation cell generation 100 - 200 ms. First-visit costs: terrain tiles, ships hero hulls,
vegetation cells, people, weapons windows: 200 - 1200 ms on this machine.

Resources: 1516 geometries / 62 textures / 60 programs back at the start of the film after each of three tours of
30 cuts (the first tour fills caches with 12 geometries; nothing after): no leak. Draw budget at high: 152 film
frames, none over 450 calls / 3 M triangles (max 361 calls at br_cockpit, 1.63 M triangles at fb_forgy; mean 157
calls, 0.94 M), shadow passes included.

Live (`--only live`): film clock = frame clock (doc +0.73 s over 0.73 s), a seek lands exactly on its time (then
+0.100 s, then catch-up), resize, portrait, DPR 1 -> 2 -> 1, fullscreen event, hidden tab, governor, narration after a
seek (when headless Chromium starts an AudioContext), context lost -> message -> restored -> reload -> picture back:
all pass, no page error.
