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
  `?gov=0` switches all adaptation off.
- **Dev display**: with `?dev=1` (live loop) a one-line readout bottom left: tier, live tier, `k`, fps, median /
  p80 interval, CPU and GPU ms, what bounds the frame, number of steps, draw calls, pixel ratio, last reason.

Which `app.quality` fields are live:

| field | live? | where it is read |
|---|---|---|
| `pixelRatio`, `maxPixels` | live (core `_resize`) | - |
| `dyn.scale` (= `k`) | live (post HDR target, then canvas) | - |
| `dyn.particles`, `dyn.crowd`, `dyn.foliage`, `dyn.cloud` | published live, **not yet read by any system** | requests to fx / weapons / people / vegetation / clouds |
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
4. Production only: warm-up frames behind the loader (one view per chapter, at most 2.5 s, then the opening
   view) so shader compilation and first-use uploads happen before the title card (`?warm=0` switches it off).
5. If an essential system (director, sky, terrain, ocean, ships, battle) failed, or WebGL 2 is not there, the
   loader's failure panel says what happened and that reloading is the remedy. Other failed systems are logged
   and the film runs without them.

`window.__ph.info().boot`: `mainAt`, `importMs`, `heightMs`, `initMs`, `readyAt`, `firstFrameAt`,
`firstFrameMs`, `warmMs`, `warmFrames`, `yields`, `preload` (ms since navigation start).

## 4. Display changes, hidden tab, context loss

- Resize, orientation change, fullscreen change, a `ResizeObserver` on the canvas and a `matchMedia` watch on
  `devicePixelRatio` (another monitor, browser zoom) all queue one `_resize()` for the start of the next frame;
  nothing is reallocated when size and pixel ratio did not change.
- Hidden tab: rAF stops, so the film clock stops; the audio system suspends itself on the same event. On return
  the first interval is discarded (clock and governor). Event `visibility` `{ hidden }`.
- `webglcontextlost`: the clock is paused, a message with a reload button is shown, the position in the film is
  written to `sessionStorage['ph.resume']`. `webglcontextrestored`: the page reloads (GPU-baked data cannot be
  rebuilt in place) and, once the viewer presses "begin" again, the film continues where it was.
  `?ctxreload=0` carries on in place instead (diagnosis only). Events `contextlost`, `contextrestored`.

## 5. Tools

```
node tools/pf-gov-check.mjs                    governor against 18 simulated machines + tier table (no browser)
node tools/pf-boot.mjs [--q low] [--runs 3] [--live] [--profile] [--override src/main.js=/old/main.js]
node tools/pf-check.mjs [--q high] [--only hitch,leak,draw,live] [--out report.json]
```
`pf-check` steps the film at its 130 cuts with rasterisation discarded (update logic, LOD choice, draw
submission and shader compilation are real; pixels are not), so a 1080p `high` session takes minutes on the
software renderer. It prints the top hitches by system (first visit against a warm revisit), resource counts
over repeated tours, draw calls and triangles per system against the frame budget, and runs a live session for
resize / DPR / hidden tab / context loss.

## 6. Limits

- No measurement on a real GPU exists. The governor's thresholds are reasoned and simulated, not tuned on hardware.
- A tier step is live only for resolution; until systems read `quality.dyn`, a machine that is CPU or geometry
  bound gets help only from the next session's lower tier.
- Without the GPU timer (Firefox, Safari) headroom is found by trial: a step up that does not hold costs about
  1.5 s of missed frames before it is taken back; the back-off makes such trials rare (at most one per 128 s).
- The warm-up covers one view per chapter; shots that bring in a material for the first time later can still
  stall on a slow shader compiler (`pf-check` lists those cuts).
