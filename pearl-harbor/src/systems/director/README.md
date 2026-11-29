# Director

System id `director`, update order 0. It owns documentary playback: a list of **shots**, each mapping
documentary time to sim time and a **camera rig**, plus the captions, narration, labels, title cards,
transitions and looks that the HUD, audio, map and post systems render.

| file | what |
|---|---|
| `index.js` | the system: script compiler, `evaluate()`, per-frame update, validation, authoring aids, dev overlay, cross-dissolve |
| `rigs.js` | camera rigs, keyframed parameters, anchors, waypoint paths, safety, handheld, explosion shake |
| `script_demo.js` | 87 s demo reel covering every rig and feature; the fallback when `script.js` is absent |
| `script.js` | **the real film**: meta, chapters, defaults; assembles `script_part1.js` (chapters 0 - 6) and `script_part2.js` (7 - 11) |
| `script_lib.js` | authoring helpers of the film: `chapter()`, `finalize()` (lays out `say` lines as narration: ids, 2.6 words/s + a breath, no overlaps), `orbit()` / `chase()` / `vig()` shorthands, `spokenWords()` |
| `../../../dev/scenes/dir_demo.js` | dev fixture: bodies for the demo entities, plus a sea / terrain / sky when those systems are absent |

Everything is **stateless**: `evaluate(docTime)` is a pure function. Seeking, scrubbing, cutting and
frame-exact capture all give the same picture as playing through (verified by file hash, see Testing).

---

## 1. Quick start for the film editor

```js
// src/systems/director/script.js
export default {
  chapters: [{ id: 'attack', title: 'The First Wave', kicker: 'PART THREE', sub: '07:55' }],
  shots: [
    {
      id: 'wv_torpedo_run', chapter: 'attack', dur: 9,              // 9 seconds of film
      sim: ['07:56:55', '07:57:04'],                                 // 9 s of history -> real time
      rig: { type: 'chase', entity: 'w1_akagi_torp_03', back: 26, up: 5, lookAhead: 40, fov: 44 },
      caption: { place: 'Southeast Loch', time: 'auto' },
      narration: [{ id: 'n_031', at: 1.0, text: 'They came in at fifty feet.' }],
      labels: ['west_virginia'],
    },
  ],
};
```

```
node tools/shot.mjs --sys director,sky,ocean,terrain,ships,battle,aircraft --doc 4.5 --out shot.png   # a frame of the film
index.html?dev=1&shot=wv_torpedo_run&play=1                                                   # watch one shot
window.__ph.director.describe()        // table of every shot
window.__ph.director.validate()        // [{ level, shot, msg }]  - run it after every edit
```

Rules of thumb: one idea per shot, 4 - 12 s; set `sim` so the event you want is inside the span (or
anchor it to the event, section 3); pick the rig by what a real crew would have done (section 5);
run `validate()` - it catches unknown entities, typos in field names, time running backwards,
overlapping narration, missing chapters, rigs that produce NaN.

---

## 2. Script format

A plain ES module default-exporting data:

```js
export default {
  meta:     { title, version },                      // free-form
  cast:     { role: 'id' | ['id', 'fallback'] | { find: {...}, at, near, or: [...] } },   // section 7
  defaults: { letterbox: 0.6, shake: 1, ... },       // default value of any shot field
  chapters: [{ id, title, kicker, sub }],
  shots:    [ shot, shot, ... ],                     // played in order; start time = sum of earlier `dur`s
  setup(app, director) {},                           // optional hook run when the app is ready (demo only)
};
```

### Shot fields

| field | type | default | meaning |
|---|---|---|---|
| `id` | string | required | unique; `?shot=id`, `seekShot(id)`, the `cut` event |
| `chapter` | chapter id | required | shots of a chapter must be contiguous, chapters in order |
| `dur` | seconds | required | length of the shot in documentary time |
| `sim` | see section 3 | continue in real time | the span of history the shot covers |
| `rig` | see section 5 | required unless `map` | the camera |
| `transitionIn` | `'cut'` \| `{ fade: s, out: s }` \| `{ dissolve: s }` | `'cut'` | section 4 |
| `transitionOut` | `{ fade: s }` | none | fade to black at the end of this shot (last shot of the film, ends of acts) |
| `caption` | `{ place, time, sub, at, dur }` \| `'place'` \| `null` | `null` | lower third. `time`: `'auto'` = `HH:MM` of the sim clock, `'auto:s'` = `HH:MM:SS`, any other string verbatim, omitted = no time. `at` / `dur` window inside the shot (default: whole shot) |
| `title` | `{ kicker, text, sub, at, dur }` \| `'chapter'` \| `{ chapter: true, at, dur }` \| `null` | `null` | title card. `'chapter'` shows the chapter's kicker / title / sub. `dur` default 5 s |
| `narration` | `[{ id, at, text, dur }]` | `[]` | `at` = seconds into the shot. `dur` optional (estimated from the word count at 2.5 words/s + 0.6 s). A line may run past the cut; two lines may not overlap. Extra fields (`voice`, `file`, ...) are passed through |
| `labels` | `[entityIds or { id, pin, text, sub, at, dur }]` \| `{ auto: n, ids: [...], kinds, side, maxDist }` | `[]` | labels the HUD shows. `auto: n` adds the n most prominent entities in frame (re-ranked every 0.5 s, deterministic). Round 6: an entry may be an object - `pin: [x, y, z]` puts the label's pin at that point (a ship's model frame via `localToWorld`, otherwise a world-axes offset from the entity), `text` / `sub` replace the name / second line, `at` / `dur` (s into the shot) show it only in that window. `state.labels` stays a list of ids; the options go out as `state.labelOpts` (keyed by resolved id, or null) |
| `music` | any cue | sticky | **sticky**: omitted = keep the previous shot's cue, `null` = silence. State carries `{ cue, start }` (when the cue began) |
| `look` | `'colour'` \| `'newsreel'` | `'colour'` | grade applied by post |
| `letterbox` | 0..1 (keyframable) | 0 | 0 = full frame, 1 = 2.39:1 bars |
| `clock` | bool | `true` | show the sim clock |
| `tokyoClock` | bool | `false` | show Tokyo time as well |
| `mapInset` | bool | `false` | show the minimap inset |
| `map` | object \| `null` | `null` | strategic-map shot: handed to the map system as `state.map` with `u` (0..1), `t`, `dur`, `shot` added. No `rig` needed (the camera parks 600 km above Oahu, north up); give a rig to control the 3D view behind |
| `shake` | 0..1 | 1 | scale of explosion shake for this shot |
| `black` | bool \| 0..1 (keyframable) | 0 | extra black level: `true` = a card over black |
| `data` | anything | `null` | passed through as `state.data` (per-shot parameters for other systems) |
| `overlay` | `{ routes, radar, scope }` \| `null` | `null` | tactical overlays of the map and radar systems for this shot (section 5b). Also in `state.overlay` |
| `notes` | string | | for humans |

Unknown fields are reported by `validate()` (typo protection).

### Keyframed values

Wherever a number is expected in a rig (and for `letterbox`, `black`) you may give:

```js
30                                   // constant
[800, 300]                           // from -> to across the shot, linear (constant speed: cut in motion)
[800, 300, 'inOutSine']              // from -> to, eased
[[0, 800], [0.6, 300], [1, 250]]     // keyframes [u, value, easeIntoThisKey?], u = 0..1 through the shot
{ keys: [[0, 800], [4.5, 300]], unit: 's', interp: 'linear' }   // keys in seconds; interp 'linear' | 'spline' | 'step'
{ from: 800, to: 300, ease: 'outCubic' }
{ start: 205, rate: 6 }              // start + rate x seconds (azimuth in deg/s ...)
(u, sec, ctx) => value               // escape hatch
```

Three or more keys without explicit easings are joined by a smooth monotone spline (no overshoot, no
stop-and-go at the keys); keys with an easing name use eased segments. Values hold before the first
and after the last key. Vectors use arrays as values: `[x, y, z]` constant, `[[0, [x, y, z]], [1, [x, y, z]]]` keyed.
Easings: `linear inQuad outQuad inOutQuad inCubic outCubic inOutCubic inSine outSine inOutSine outExpo inOutQuint`
and the aliases `in out inOut smooth`.

---

## 3. Time: `sim`

Sim time is seconds after 1941-12-07 00:00 Hawaii time. A time may be a number, `'07:55'`, `'07:55:30.5'`,
`'1941-11-26 06:00'`, or an **event reference** `{ impact: 'id' | { target, kind, n, after, before }, offset: seconds }`
resolved against `app.plan.impacts` (so a shot stays glued to an explosion when the battle plan is retimed).

| `sim` | effect |
|---|---|
| `['07:55:00', '07:55:08']` with `dur: 8` | real time |
| `['07:40', '07:52']` with `dur: 7` | time-lapse (x103) |
| `['08:06:19', '08:06:21']` with `dur: 8` | slow motion (x0.25) |
| `'08:06:20'` or `{ at: '08:06:20' }` | freeze: the world stands still, the camera may move (bullet time) |
| `{ from: '07:55' }` / `{ at: '07:55', scale: 1 }` | run from a time at `scale` sim-seconds per second (default 1) |
| `{ from, to, ease: 'inQuad' }` or `[t0, t1, 'inQuad']` | eased span (time accelerates / decelerates) |
| omitted, `'continue'`, `{ continue: true, scale: 0.5 }` | carry on from where the previous shot ended (multi-camera coverage of one action) |
| `{ keys: [[0, '08:06:17'], [0.4, '08:06:19.8'], [0.8, '08:06:20.4'], [1, '08:06:24']] }` | speed ramp (`unit: 's'` for keys in seconds) |
| `{ impact: { target: 'arizona', kind: 'magazine_explosion' }, offset: -4, scale: 1 }` | start 4 s before an event |
| `[{ impact: 'imp_0421', offset: -2 }, { impact: 'imp_0421', offset: 1 }]` | span around an event |

Time must not run backwards inside a shot (error). Stepping back between shots is allowed (reported as `info`).

The director sets, every documentary frame: `app.time.sim`, `app.time.scale` (the shot's scale x playback
rate; 0 while paused or after the end) and `app.time.visual` = the integral of `clamp(|scale|, 0, 2)` over
documentary time, tabulated per shot (so waves and flags move calmly in time-lapse and stop in a freeze,
and the value is identical however the frame was reached).

---

## 4. Transitions

| `transitionIn` | behaviour |
|---|---|
| `'cut'` | hard cut |
| `{ fade: 2 }` | previous shot fades to black over its last 2 s, this shot fades up over its first 2 s. `{ fade: 2, out: 0 }` = cut to black, then fade up. On the first shot: fade up from black |
| `{ dissolve: 1.4 }` | **Same sim time on both sides** (the previous shot ends at the instant this one starts): a true cross-dissolve - the outgoing camera keeps running (its rig is evaluated past its end) and is blended over the first 1.4 s of this shot. **Different sim times**: there is only one world, so it becomes a dip through black (0.7 s out, 0.7 s in). `describe()` prints `(cross)` or `(dip)` |

`transitionOut: { fade: s }` fades the end of a shot to black. `state.fade` (0..1 black) is eased with a
smoothstep; post (or the HUD fallback) applies it. `black: true` holds a shot black (title cards over black).

Every shot change emits `cut` and marks the frame as a discontinuity (`app.time.jumped = true`), so
history-keeping systems (trails, temporal filters, exposure adaptation) reset even when sim time is continuous.

**Cross-dissolve implementation**: while it runs, the scene is rendered a second time from the outgoing
camera into a half-float target and laid over the frame as a camera-attached quad (`Object3D` named
`director-dissolve`, `renderOrder 1e9`, no depth test) with falling opacity, so it passes through the same
tone mapping / post chain as everything else. It is installed lazily by wrapping `app.renderFn`. If it throws
once it switches itself off and dissolves dip through black. `director.options.trueDissolve = false` disables it.

---

## 5. Camera rigs

`rig: { type, ...parameters }`. Angles in degrees, distances in metres. World frame: +X east, +Y up,
+Z south; compass bearings clockwise from north. Model frame of an entity: nose / bow -Z, starboard +X, up +Y.

### Parameters every rig accepts

| field | meaning |
|---|---|
| `fov` | vertical field of view in degrees (default 35), keyframable = zoom |
| `lens` | focal length in mm on a 36 x 24 mm gate instead of `fov` (`lens: [[0, 135], [1, 50]]` zooms out) |
| `fill` | tracking zoom: fraction of the frame height the subject's bounding diameter should occupy (uses the entity's `radius`, or `fillRadius`) |
| `roll` | horizon roll, + = clockwise (right side down) |
| `compose` | `[x, y]` where the target sits in the frame, -1..1 (x right, y up): `[-0.33, 0]` = left third |
| `handheld` | `0.6` or `{ amp, freq, breathe, seed }`: procedural operator sway (rotation + a few cm of drift + breathing), a function of shot time |
| `ease` | easing applied to the whole move (re-times every keyframed parameter of the rig) |
| `safety` | `false`, or `{ clearance: m, solid: bool, solidScale, margin }` (below) |
| `shake` | multiplier on the shot's explosion shake for this rig |

### Anchors - "where"

Any field that names a place or subject (`target`, `pos`, `lookAt`, `base`, ...) takes an anchor:

```js
'arizona'                               // an entity id (registry entity, flight id or ordnance id of app.plan)
'@lead_kate'                            // a cast role (section 7)
[1037, 12, 11]                          // world metres
{ lat: 21.3649, lon: -157.9500, alt: 12 }      // geographic; `agl: 1.7` instead of alt = metres above terrain / sea
{ entity: 'arizona', offset: [0, 28, -40] }    // model-frame offset (x starboard, y up, z astern); ships honour list / trim / sinking
{ entity: 'arizona', at: 'bridge' }            // a named ship anchor (bow, stern, bridge)
{ entity: 'w1_akagi_torp_03', lead: 1.5 }      // where it will be in 1.5 s (negative = where it was)
{ blend: ['w1_akagi_torp_03', 'oklahoma'], k: [[0.2, 0], [0.9, 1]] }   // slides from A (k = 0) to B (k = 1)
{ centroid: ['maryland', 'oklahoma', 'tennessee', 'west_virginia'] }   // the middle of a group
{ impact: { target: 'arizona', kind: 'magazine_explosion' } }          // where an impact of the plan happens
{ path: [[x, y, z], [x, y, z]], frame: 'nevada' }                      // a point travelling along waypoints over the shot
[[0, [x, y, z]], [1, [x, y, z]]]                                       // keyframed world point
```

Object forms also take `world: [x, y, z]` (a keyframable world-axes offset) and `ground: metres` (keep at
least that far above terrain / sea).

### `orbit` - around an entity or point
`target`, `az` (compass bearing from the target to the camera), `el` (elevation), `dist`, optional
`azRate` (deg/s added to `az`), `height` (camera height above the target instead of `el`; `dist` is then
horizontal), `relative: true` (`az` measured from the subject's heading: 0 = dead ahead, 90 = starboard beam),
`lookAt` (aim somewhere other than the pivot).
```js
{ type: 'orbit', target: 'arizona', az: { start: 140, rate: 5 }, el: [8, 16], dist: [520, 380], fov: 30 }
```

### `chase` - flying / sailing with an entity
`entity`, `back`, `up`, `side` (+ starboard), `lookAhead` (aim that many metres ahead of the subject),
`lookUp`, `lag` (s, default 0.6: the camera swings round late in turns - computed from the subject's past
positions), `slack` (s, default 0.35: falls behind under acceleration, swings wide in turns), `bank` (0..1,
how much the horizon follows the subject's bank, default 0.25), `frame: 'body'` (offsets in the full attitude
frame instead of the level velocity frame). Works on aircraft, ships, bombs and torpedoes. `lookAt` (anchor) with `aim` (0..1, keyframable): turn the view that
fraction of the way from ahead of the subject toward the anchor.
```js
{ type: 'chase', entity: 'w1_akagi_torp_03', back: 27, up: [6, 3.5], side: [7, -5], lookAhead: 40, lag: 0.7, bank: 0.35, fov: 44 }
```

### `mount` - bolted to an entity (cockpit, bomb bay, deck)
`entity`, `pos` (model frame), then either `look` (model-frame direction, default forward) with `yaw`
(+ = pan right) and `pitch` (+ = up), or `lookAt` (an anchor: the mount tracks something else). `level` 0..1
= horizon stabilisation (0 rigid with the airframe / hull, 1 level). No safety push-out (it is meant to be inside).
```js
{ type: 'mount', entity: 'w1_akagi_torp_03', pos: [0, 1.1, -2.5], look: [0, -0.1, -1], yaw: [[0, -28], [0.6, 6], [1, 14]], fov: 58, handheld: 0.5 }
{ type: 'mount', entity: 'nevada', pos: [3.5, 22, -30], lookAt: 'w2_d3a_12', level: 1, fov: [34, 20] }
```

### `flyby` - a fixed point the subject passes, camera locked on
`target`, and either `pos` (anchor) or automatic placement `place: { side, ahead, up, ground, at }`: the
camera is put `side` metres to starboard (+) / port (-) of the subject's track and `ahead` metres along it,
relative to where the subject is at fraction `at` of the shot (default 0.5); `ground: 2` stands it 2 m above
the terrain / water there, otherwise `up` metres above the subject's height. `lag` (default 0.12 s).
```js
{ type: 'flyby', target: 'w1_akagi_torp_03', place: { side: -42, ahead: 12, ground: 2.2 }, fill: [0.3, 0.42] }
```

### `tripod` - a fixed camera with a human operator
`pos`, `target`, `lag` (s, default 0.45), `maxRate` (deg/s pan / tilt limit, default 40), `height` (metres
above ground at `pos`). The operator trails a fast subject and catches up; with a low `maxRate` the subject
outruns the frame, as in period footage. Stateless: the follow is re-integrated from the start of the shot on
a fixed 15 Hz grid on every call (pre-rolled so the operator is already tracking at the cut).
```js
{ type: 'tripod', pos: { lat: 21.36211, lon: -157.954697, agl: 1.7 }, target: 'w1_akagi_torp_03', lag: 0.5, maxRate: 14, lens: [135, 50], handheld: 0.9 }
```

### `fixed` - locked-off
`pos`, `target` (both anchors, so either may be keyed, blended, or an entity). No operator.
```js
{ type: 'fixed', pos: { lat: 21.3596, lon: -157.9441, agl: 40 }, target: { blend: ['@plane', '@ship'], k: [[0.2, 0], [0.85, 1, 'inOutSine']] }, fov: [9, 15] }
```

### `dolly` (alias `track`) - along a path
`path`: waypoints `[x, y, z]` | `{ lat, lon, alt | agl }` | `{ p: <either>, u: 0..1 | s: seconds, v: [vx, vy, vz] }`
joined by a `TimedPath` (untimed waypoints are spread evenly). `frame: 'entity'` makes the waypoints offsets
in that entity's frame so the whole path travels with it (`frameMode: 'heading'` default - level horizon;
`'full'` - also pitch / roll / list; `'position'` - world axes). `lookAt`: an anchor, or omit / `'ahead'` to
look along the path (`lookAhead` seconds, default 1.5).
```js
{ type: 'dolly', frame: 'nevada', path: [[-72, 3, -118], [-46, 6, -12], [-64, 19, 88]], lookAt: { entity: 'nevada', at: 'bridge' }, compose: [[0, [0.25, 0]], [1, [-0.2, 0.1]]], ease: 'inOutSine' }
```

### `crane` - a jib arm
`base` (pivot foot), `pivot` (height of the pivot, default 2), `arm` (length), `swing` (bearing of the arm),
`boom` (elevation of the arm); or `reach` / `height` directly. `relative: true` measures `swing` from the base
entity's heading. `lookAt` (or `target`); without one it looks out along the arm with `pan` / `tilt`.
```js
{ type: 'crane', base: { entity: 'arizona', offset: [-70, 0, 30] }, relative: true, arm: 46, swing: [230, 262], boom: [[0, -1], [1, 52, 'inOutSine']], lookAt: { entity: 'arizona', offset: [0, 14, -20] } }
```

### `topdown` (aliases `overhead`, `map`) - vertical view
`target`, `height` or `span` (metres of ground across the frame width), `heading` (the bearing at the top of
the screen; `northUp: true` = 0), `tilt` (degrees away from vertical), `relative: true` (heading follows the
subject: track-up).
```js
{ type: 'topdown', target: { lat: 21.47, lon: -157.99 }, span: [98000, 64000], northUp: true, fov: 30 }
{ type: 'topdown', target: 'nevada', height: [240, 430], tilt: 52, heading: 215 }
```

### 5b. Tactical overlays: shot field `overlay`

The route ribbons of the map system and the radar system's sea overlay / A-scope are switched by method calls,
not by director state. A shot asks for them with `overlay`; the director calls the systems when the wanted set
changes (a pure function of the current shot: seeking into a shot switches them on, a shot without `overlay`
switches off whatever the director had switched on, and so does leaving the film for explore mode; overlays the
viewer switched on by URL are left alone).

```js
overlay: {
  routes: 'wave1' | 'wave2' | [groupIds] | { routes: 'wave1', mode: 'all' | 'flown' | 'dim', from: '07:40', to: '07:55', width: 6, opacity: 0.9 },   // -> map.setOverlay
  radar:  true | { rings, lobe, plots, bearing, labels, opacity },        // -> radar.setOverlay (true = rings + lobe + plots + bearing)
  scope:  true | { visible: true, board: false, anchor: 'br', x: 0.03, y: 0.2, size: 0.46 },   // -> radar.setScope (the A-scope inset)
}
```
`routes.from` / `to` accept any sim-time form. With `mode: 'flown'` and a time-lapse `sim` the ribbons grow through the shot.
Unknown fields are reported by `validate()`. Missing systems are ignored.

### Safety (automatic)

After the rig places the camera and before it is aimed:
1. it is pushed out of the bounding volume of the subject and of the entity it is framed on - ships (when they
   carry `length` / `beam`): a tapered hull box up to deck level (`freeboard`), so deck-level and alongside
   shots are legal; aircraft: a sphere of `radius`; plus `margin` (1.5 m);
2. it is kept `clearance` (1 m) above `max(app.height.at, sea level)` with a soft floor (no kink in the path).

`mount` rigs skip both. `safety: false` switches it off; `safety: { clearance: 0.3, solid: false }` tunes it.

### Explosion shake (automatic)

A pure function of sim time and camera position: every impact of `app.plan.impacts` in the last 5 s adds
`sqrt(size) / (1 + (distance / 220 m)^2)` degrees of rattle (11 Hz noise + an initial kick), hitting at once
and decaying in `0.28 x size^0.3 + 0.12` s. Scaled by `shot.shake` x `rig.shake`;
faded out for time scales above 1 (none from x2). A 250 kg bomb at 200 m is about half a degree; the Arizona
magazine at 800 m about the same, for a second.

**Shock-front delay** (third round): for the impact kinds in `RIG_DEFAULTS.shake.shockKinds` (default
`['magazine_explosion']`: Arizona 08:06:07, Shaw 09:30:07) the shake starts when the pressure wave reaches the camera,
`fx.MAGAZINE_TIMELINE.shockAt(r)` seconds of sim time after the impact (r / 340 m/s; `shockSpeed` is the fallback
when the fx system is absent, e.g. in node), the same instant the audio system's speed-of-sound delay
(`audio/logic.js soundDelay`) brings the bang. At 900 m that is 2.6 s of sim time - in a slow-motion shot it is
correspondingly more documentary time (br_az_hit: flash at 7.4 s, shock at about 14.3 s). Other impact kinds still hit
at once (bombs are mostly close; unchanged from before). `shockMaxDelay` (12 s) bounds the look-back.
Compiled rigs also expose `rig.subject` (the Anchor the rig frames, or null) for tools.

---

## 6. What the director exposes

```js
const d = app.getSystem('director');      // also window.__ph.director
d.duration                 // seconds
d.chapters                 // [{ id, title, kicker, sub, start, end, index }]
d.shots                    // compiled shots [{ id, index, chapter, start, end, dur, sim: { t0, t1, at(u), scaleAt(u), mode, mean }, rigType, ... }]
d.narration                // every line, sorted: [{ id, text, start, end, shot, estimated, ...extra }] (documentary seconds)
d.state                    // below; a neutral { mode: 'explore', ... } object in explore mode
d.evaluate(docSeconds)     // PURE -> { shot, index, u, tau, sim, scale, visual, pose: { position, quaternion, target, fov, roll, shake }, state, ended }
d.loadScript(obj, { name })   // replace the script at run time -> problems
d.validate()               // -> [{ level: 'error' | 'warn' | 'info', shot, msg }]
d.describe()               // prints and returns the shot table
d.previewRig(rigSpec, simTime, seconds, { fps, scale, shake })   // -> [{ sec, u, sim, position, target, quaternion, fov, roll }]
d.seekShot(id | index, offset)   d.seekChapter(id | index)   d.nextShot()   d.prevShot()   d.nextChapter()   d.prevChapter()
d.shot(id)   d.shotAt(docTime)   d.chapterAt(docTime)   d.narrationAt(docTime)   d.docTimeOfSim(sim, shotId?)
d.findImpacts(query)   d.castList()   d.resolveId('@role')
d.refresh()                // re-run setup / recompile / re-validate after entities or app.plan arrive late
d.reload()                 // re-import the script module (authoring: edit, reload, keep your place)
d.options.trueDissolve     // false = every dissolve dips through black
d.pendingStart             // { shot } | { t } from ?shot= / ?docu= until applied
```

### `state` (documentary mode, rebuilt every frame)

```js
{ mode: 'doc',
  shot: 'wv_torpedo_run', shotIndex: 41, chapter: 'attack', chapterIndex: 2,
  t: 312.4 /* doc s */, u: 0.38 /* 0..1 in the shot */, duration, sim, scale,
  caption:   { id, place, time, date, sub, tokyo } | null,      // same object until its text changes
  narration: { id, text, start, end, shot, estimated } | null,  // start / end in documentary seconds
  labels:    ['west_virginia', ...],                            // entity ids, cast roles resolved
  title:     { id, kicker, text, sub, start, end } | null,
  letterbox: 0..1, fade: 0..1 /* black */, look: 'colour' | 'newsreel',
  mapInset: bool, clockVisible: bool, tokyoClock: bool,
  music:     { cue, start } | null,
  map:       { ...the shot's map object, u, t, dur, shot } | null,
  dissolve:  { from, to, mix: 0..1, pose } | null,              // while a cross-dissolve runs
  focus:     metres from the camera to what it is aimed at (for depth of field),
  data:      the shot's `data`,
  ended:     bool }
```

Events on `app.events`:
`cut` `{ shot, from, index, chapter, t, sim, transition }` on every shot change (also the first frame and after seeks),
`chapter` `{ chapter, index, t }`, `ended` `{ t }` once when the film reaches its end (re-armed by seeking back),
`director-script` `{ name, duration, chapters }` when a script is loaded.

At the end the director clamps `app.time.doc` to `duration`, holds the last frame (scale 0), sets
`state.ended`. It does not loop and does not pause the app. In explore mode it does nothing.

### URL parameters and dev aids

| | |
|---|---|
| `?shot=<id>` | start at a shot |
| `?docu=<seconds>` | start at a documentary time (core's `?doc=` does the same at boot) |
| `?script=demo` \| `?script=<path under pearl-harbor/>` | force the demo reel / another script module |
| `?diroverlay=0` | hide the dev info panel |
| `?dirpreview=1` \| `0` | force / hide the dev preview of caption, narration, title, labels, letterbox and fade (on by default only while no HUD system is loaded) |

In dev mode (`app.dev`): an info panel (shot, u, sim clock, scale, rig, camera, target, fade, letterbox, shake),
keys `PageUp` / `PageDown` previous / next shot (with `Shift`: chapter), `` ` `` documentary <-> explore, and the script is
validated on the first documentary frame with every problem written to the console (`console.error` for errors).
In production `?shot=` / `?docu=` take effect when the film is started.

---

## 7. Cast

`cast` gives roles to entities so shots do not hard-code ids. Refer to a role as `'@role'` anywhere an
entity id is accepted (rigs, anchors, labels).

```js
cast: {
  lead_kate: 'w1_akagi_torp_03',                          // one id
  ship: ['helm', 'demo_ship'],                            // the first that exists
  striker: { find: { kind: 'aircraft', side: 'jp', type: 'b5n' }, at: '07:57', near: 'west_virginia', or: ['w1_akagi_torp_01'] },
}                                                         // nearest matching entity active at that time
```
`find` matches fields on the entity or its `info` (strings or RegExp). `d.castList()` shows what each role
resolved to; `validate()` warns when a role has no living candidate.

---

## 7b. The film (`script.js`)

`node --import ./tools/node-three.mjs tools/script-check.mjs` loads the film through this director against the real
registry built in node (ships, places, battle plan, radar, vignettes) and prints chapter lengths and narration
statistics, the director's `validate()` problems, framing sanity for every shot (subject in frame and active, camera
above ground and outside hulls, no teleports) and a determinism test of `evaluate()`. `--table` prints `describe()`,
`--narration` every line with its timing, `--frames` the camera table, `--shots DIR` writes `tools/shot.mjs` batch
files rendering one frame per shot (contact sheets: `python3 tools/film-sheet.py OUT frames...`).
Other editor's tools: `tools/film-ids.mjs` (every entity id, vignette, hit and impact the film can point at),
`tools/film-trace.mjs` (phase / position trace of a flight or ship, ordnance of a flight, impacts by regex),
`tools/film-sources.py` (builds `docs/SOURCES.md`, including the narration fact check).

The film as it stands: 130 shots in 12 chapters, 24:00; 158 narration lines, 2,464 written words (2,594 counted as
spoken: clock times and figures read out), 75 % of the running time; the centrepiece (bomb release to Arizona's
explosion, about 45 s) is silent. Slots are sized by `script_lib.lineDur()`: 2.6 words/s + 0.45 s, plus 0.3 s for every
sentence break and 0.1 s for every comma after the first (the pauses measured on the recorded voice).

Conventions of the film script:
- narration is written as `say` on a shot (a string, or an array of strings / `[at, text]`) and turned into `narration`
  by `finalize()`: a line starts at its `at` or right after the previous line, whichever is later, so lines never overlap;
- every rig is framed on registry entities, cast-free (`'arizona'`, `'w1_akagi_torp_01'`, `'vig_...'`) or on impacts of
  the plan; shots cut on an explosion take their sim time from the plan (`{ impact: {...}, offset }`);
- over Oahu the camera stays below the cloud base (about 1,000 m) or far above the weather (overheads from 60 km up);
- chapter cards: `title: { chapter: true, at: 0.4, dur: 3.2 }`, narration from 3.6 s.

Limitations of the film (state of this round):
- **Checked by contact sheet, not in motion**: every shot was rendered once (most at 55 % of the shot, event shots also
  near their end) at 640 x 360, tier `medium`, and judged from sheets; camera moves were checked numerically only
  (`script-check`: continuity, subject in frame, clearances). Nobody has watched it play in real time with sound.
- **Overheads** (`tr_routes`, `af_map`, `sw_routes`, `op_overlay`, `op_lost`) look down through the cloud layer from
  70 - 480 km. They work as tactical plates, not as photographs: since round 5 the cumulus fades to 20 % opacity from that
  height (an editorial choice, sky README `CLOUDS.overview`), so the island and the routes read; op_lost, looking at the ocean
  north of the island through a long slant, still shows a light grey mottle.
- **Narration** is about 2,460 words, under the brief's 2,700: at the recorded voice's pace (2.3 words/s all in) more
  words would not fit 24 minutes without talking over the centrepiece. Lines are sized for that voice (`lineDur`).
- **Smoke**: after 08:06 the plume of Arizona drifts south-west over the channel and the Navy Yard; shots there are
  framed from upwind or from the channel side. If the wind or the plume model changes, re-check `sw_*` and `am_yard`.
- The safety push-out knows hulls and terrain, not masts, cranes or buildings; deck-level vignette shots
  (`co_*_band`, `fb_forgy`, `fb_miller*`) rely on the vignette's own camera hint staying clear.
- `br_bomb_fall` (riding the bomb) and `br_bombsight` were dim and hazy at 3,000 m - and the bombardier's line of sight
  ran through a cumulus; since the third round `br_bombsight` films the release beside the formation and `br_bomb_fall`
  starts under the cloud base. `kb_saturday` and `am_wv` shoot into the sun.
- Third round (second half): judged on renders at three instants per shot (640 x 360, tier medium, HUD on, transport
  bar hidden) and re-rendered after each fix; camera motion checked at 24 fps in node (`tools/fq2-motion.mjs`), narration
  against the measured clips (`tools/fq2-timing.mjs`). Still not watched in real time with sound.

### Film QA tools (third round, second half)

- `tools/fq2-motion.mjs` (also run by `script-check`, `--nomotion` skips, `--motion-table` prints): every shot evaluated
  at 24 fps - isolated acceleration spikes (velocity kinks), angular steps, pan rates (shake excluded; flyby whips
  allowed), platform speeds (ground / boat / helicopter rigs, scaled by subject distance), hard starts / stops, and the
  rig's subject inside the 2.39:1 action-safe area and out of the subtitle band on every frame.
- `tools/fq2-timing.mjs [--all] [--events]`: narration against the RECORDED clips (`assets/audio/narration/state.json`
  speech lengths): slot >= speech + 0.1 s, >= 0.35 s from the end of speech to the next line, cuts / music changes
  while a line speaks (watched lines: the recording check's pace outliers and possible clipped starts), silences;
  `--events` lists the plan's impacts on each shot's subjects at their documentary second, next to the line speaking.
- After a timing change: `node --import ./tools/node-three.mjs tools/narrate-lines.mjs ; node tools/narrate-plan.mjs --sync ;
  node tools/narrate-check.mjs --problems` (0 over their slot, 0 missing, 0 stale).

Second-half decisions of the third round (script_part2.js; ids, flight / impact ids and event times unchanged):
- line slots from the measured clips: 21 lines got an explicit `dur` (speech + 0.1 s at least; n_126 was 0.04 s
  shorter than its clip); lines moved onto their image: n_080 (torpedoes strike WV / Oklahoma, hits at 7.0 s), n_088
  (Nevada's torpedo, hit at 12.0 s), n_123 (Monaghan's ram at 6.0 s);
- sim times moved inside the documented windows so the hit lands under its words: br_california (+3 s), br_tenn
  (+3 s), sw_drydock (+3.5 s), sw_hickam (+2 s), fb_ram (+3 s), fb_taylor (Taylor's burst 08:45:41 instead of no
  burst), br_kaga_shot (-1.2 s: the shot ends before the aircraft is gone), af_sbd (08:27:18: Dickinson's SBD clean,
  then hit by the fighters at 12 s under 'About six are lost'; later it is a ball of fire, and the fatal turn at
  08:29:35 is a kink a chase cannot follow), am_return (Akagi's port beam, Murata trapping aboard at 10.5 s);
- rigs: af_b17 is a tripod beside Hickam's runway at the touchdown (the chase inherited the touchdown's 6 g step),
  sw_nevada_aground orbits a fixed point of Nevada's track (lead keyframes) instead of slewing with a 22x time-lapse,
  br_level_high looks down less (the bomber sat under the top letterbox bar), fb_miller swung to West Virginia's port
  beam (Miller's platform), br_az_hit / sw_shaw_explodes speed ramps are splines (no rate step);
- from the renders: br_first_bomb films from a boat in the channel 470 m ESE of the seaplane ramp (from the ferry landing
  the hangars hid the burst); br_ramsey and af_toll from upwind (they started inside smoke); br_loch_run lookUp -10 (the
  aircraft sat under the subtitles); br_okla_roll on the hull vignette's own hint and ending before the near misses by
  Maryland; **br_bombsight** is now beside Hiryu's lead at the release (08:05:38 at 6.5 s): the bombardier's line of sight
  to Arizona ran through 750 - 840 m of cumulus (clouds.insideAt), which contradicts a visual drop; br_bomb_fall starts
  under the cloud base (08:05:58.4) with the camera 7 m behind and 3.5 m beside the bomb; br_az_close is a slow-motion
  replay ending before the second Hiryu group's five identical near-miss columns (08:06:16); br_oil frames the boats and
  Arizona's burning oil together; af_b17 long lens composed above the lower third; fb_forgy composed above the lower
  third; fb_curtiss 8 - 5.5 deg lens on the conning tower; sw_shaw_explodes from Ford Island's south shore at 450 m (from
  760 m a burning hangar stood in front of the blast), sw_shaw_burns from the east so the two Shaw shots differ by 80 deg.

### Film QA tools and decisions (third round, first half: `script_part1.js`)

- `tools/fq1-check.mjs [--timing] [--motion] [--only ids] [--from id --to id]`: `--timing` lists every line against its
  MEASURED clip (slot vs speech + 0.1 s, silence before the next line, how far the speech runs past its cut, cuts and music
  changes inside a spoken line, the recording check's flagged lines); `--motion` evaluates every frame at 24 fps: speed,
  g, angular rate, the largest frame-to-frame velocity / angular-velocity steps, and where EVERY subject of the rig (not
  only the aim point) sits in the frame (share of frames outside the safe area of the 2.39:1 frame and the subtitle band).
- `tools/fq1-narr.mjs --set '{"n_044": {"dur": 4.6}}' | --fit`: sets a line's `at` / `dur` in `script_part1.js` by finding
  its exact text literal (the text, and so the recording's link, cannot change); `--fit` gives every part-1 line a slot of
  at least its measured speech + 0.1 s.
- `tools/fq1-shots.mjs --out DIR [--at 0.1,0.5,0.9] [--only ids]`: `tools/shot.mjs` batches with the HUD on and the dev
  banner hidden (`document.documentElement.classList.remove('ph-dev')`).

First-half decisions (ids, entity / flight / impact ids, event times and the part-1 running time 626.8 s unchanged, so
part 2's documentary times did not move):
- narration: every line's slot >= its measured speech + 0.1 s (22 explicit `dur`s; n_001 was 0.04 s shorter than its
  clip); no line runs past its cut into the next line or a music change any more (kb_niitaka +0.6 / kb_akagi -0.6,
  ln_stream +1.1 / ln_deck -0.7 / ln_first -0.4, tr_church +0.9 / tr_routes -0.9 s); `finalize()` never starts a line
  earlier than 0.7 s into its shot, whatever its `at`;
- time-lapse near ships: the ships' seaway is a function of sim time (Akagi rolls about 9 deg at 05:50, Zuikaku 8 deg),
  so a x30 - x40 time-lapse turns it into a shiver: ln_turn x2.9 (was x38), ln_stream x4.5 (x39), ln_second_spot and
  fs_ward_search real time; ln_sunrise real time (it orbited a flying aircraft at 2.5 km/s);
- rigs: fs_report chases Ward in her hull frame (drifting at about 1 kn, the velocity frame flipped at the 0.5 m/s
  threshold: a 107 m/s one-frame jump); fs_ward_fires is a deck mount abaft Ward's bridge looking down at the midget
  30 - 45 m off her starboard bow (the old camera on her port bow had Ward between it and the submarine) with spline sim
  keys; ln_first stands on Akagi's flight deck edge (it was 3 m below the deck, looking at the hull); op_overlay /
  op_lost are framed so that radar and contact both stay in the safe area (a 212 km echo cannot fit a 330 km-wide
  letterboxed frame with north up); co_prep runs from 07:54:53.2 (the line is spoken at 07:54:55, the shot ends 0.8 s
  before the first bomb); kb_carriers' map camera ends at [1, 28, 203, 1.95, 0] (San Diego inside the frame);
  co_nevada_band from the port quarter, rd_fleet from over Aiea, rd_shallow over the loch's water, kb_niitaka on a long
  lens off Akagi's starboard bow, fs_first closer,  tr_kaneohe from upwind over the bay (the first fire's smoke was between lens and ramp);
- truth on screen: ln_sunrise moved to 06:31:10, when Fuchida (2,450 m) is above the tops (<= 2,115 m; at 06:27 he was
  inside the layer and the frame was cloud walls) - caption 'First wave, above the cloud' with the sunrise time as sub;
  op_echo runs in real time from 07:01:58 so the scope reads 132 miles while the line says it (x3.3 ran it to 130);
  op_plot is a spline speed ramp whose keys put 07:15 / 07:25 / 07:30 (92 / 62 / 47 miles on scope and board) under
  the spoken figures.
- known data mismatch: Ward's 06:45:07 hit (impact on `midget_ward`, a fixed place) lies 34 m from the drawn midget
  (`i20_tou`); fs_ward_fires is shot from Ward's starboard bridge wing, where the two line up.

### Fifth round (f5): loose ends and camera / cloud

- **Camera and cloud**: `node --import ./tools/node-three.mjs tools/f5-cloudscan.mjs [--table] [--lens] [--only ids]` samples every
  shot at 24 fps (about 29,000 frames in 1 s) against the clouds system's own density law, evaluated in node by
  `tools/f5-cloudlib.mjs` (`makeNodeClouds(app)`: `insideAt`, `cloudAlong(a, b, t)`): INSIDE (camera in cloud), NEAR (cloud within
  150 m of the camera), SIGHT (more than 100 m of cloud between the camera and the rig's subject; the topdown plates look
  through the layer by design and are listed apart), LENS (`--lens`: cloud within 400 m of the lens on five rays across the
  picture) and LINE (`SIGHTLINES`: lines of sight the record says were clear - the Hiryu formation to Arizona, 08:05:27-50).
  `script-check` runs it (`--noclouds` skips): INSIDE / SIGHT / LINE are errors, NEAR a warning. A changed camera that flies
  in the layer needs a camera break in the clouds' `KEEP_CLEAR` (sky README) or a reframe.
- `fb_curtiss` runs in real time from 08:39:54.5: the midget's torpedo (`i22_tou_torp_1`, 08:40:00) leaves the boat at 5.5 s,
  under "The submarine fires a torpedo" (n_122 speaks 0.7 - 7.5 s); the long lens widens 7.2 -> 12.5 deg so its wake stays in
  frame. Curtiss's own rounds of 08:37 and her hit at 08:40:18 are not in the shot (the line's first sentence plays over the
  conning tower in her sights).
- `fb_ram` is filmed off Monaghan's port bow quarter, the sunlit side, 150 -> 125 m from her stem (was 170 - 230 m off the
  starboard quarter): the boat sits ahead of the stem, the stem strikes it at frame centre at 6.0 s.
- `tr_flare` is a chase off Fuchida's port bow, 115 -> 150 m out and 14 m below, the aircraft low left (`compose`): both flares
  (07:40:00 at 1.3 s, 07:40:10 at 8.0 s) rise into the upper frame and the first one's smoke stays in frame about 4 s (from 44 m
  the flare left the frame in a quarter of a second). Written as a chase, not an orbit: the camera ship flies with the formation.
- `fs_ward_fires` aims at the drawn boat (`i20_tou`): the battle plan's No. 3 gun hit (`ward_shot_2`, 06:45:07) now lands on its
  conning tower (round 5, battle), so the blend toward the old hit point 34 m away is gone.
- `op_operators` looks through the K-30 van's open rear door (it faces 242 deg) at the two men, from 8.5 -> 6.5 m and a little
  below their heads: Elliott at the scope, Lockard standing beside him (his head is cut by the door lintel; from higher up it
  showed through the van's roof, a model fault reported to the radar owner). The anchor is the radar system's `opana_operators`
  (round 5) through the script's first **cast** role, `opana_men: ['opana_operators', 'opana_radar']`: the radar system
  registers the van anchors in the browser only, so the node tools (script-check, the motion and cloud scans) check this shot
  on the fallback, the radar station.
- Overheads (`tr_routes`, `op_lost`, `op_overlay`, `af_map`, `sw_routes`): the clouds now fade to 20 % opacity seen from 20 - 80 km
  up (clouds `CLOUDS.overview`, sky README), so the island and the routes read through the cumulus speckle.
- `tools/f5-shotlist.mjs [OUT]` writes the shot list (documentary start, duration, id, chapter, sim).

### Fifth round, final fixes (fa5)
Picture-only changes for the final review's confirmed findings (no id, doc start, length, narration text or timing changed):
- **chase rig: `lookAt` + `aim`** (additive). `lookAt` is an anchor, `aim` (0..1, keyframable, default 1) the fraction of the
  angle by which the view turns from "ahead of the subject" toward it. `tr_tora` turns 0.6 of the way to Ford Island (from
  Murata's starboard quarter: aircraft right, harbor left); `tr_wheeler_dive` tilts onto imp_0134 (07:51:00) during the pull-out
  (`aim [[0.5, 0], [0.79, 0.88]]`; script-check warns 'subject behind the camera' there by design).
- `fs_gate`: `clock: false`, caption time 'Gate open since 04:58' (the clock read 05:46 under 'is opened'). `fs_ward_fires`:
  caption 'From USS Ward' (a point-of-view shot). `co_arizona_band`: az 30-38 (az 44-60 stood over Nevada's jackstaff).
- `rd_expansion`: camera keys keep Indochina above the subtitles for n_009 / n_010 and end on rd_embargo's first key; the map's
  territory has five stages (north Indochina 1940, south 1941). `rd_embargo` ends over the Indies (oilfield markers).
  `rd_yamamoto`: the route is an undated ghost line fading in with n_017 (no sortie, ticks, Niitaka note, marker). `kb_voyage`:
  `track.run [0.285, 0.96]` - the sortie under 'leaves Hitokappu Bay', 7 December 06:00 by doc 188.
- `ln_stream` unchanged: a lift / zoom onto the aircraft climbing out ahead of Akagi was tried (they are 1-5 km ahead at
  240-540 m at 06:08 and stay specks in the twilight at any lens that keeps the carrier in frame).
  `ln_formup` / `tr_landfall`: chase 115-150 m behind and 28-42 m above the leader (fov 46): his V between lens and leader.
- `op_lost`: sim keys 07:33:00 / 07:37:50 / 07:39:18 (spline) - the echo goes into the clutter (07:39:00) and is lost (07:39:10)
  on screen. `tr_routes`: route mode `dim` (whole plan faint, flown part bright).
- `br_ramp` from 07:55:14 (imp_0111 / imp_0112 fall under 'Eight more follow it'). `br_utah_hit` orbits the centroid of Utah and
  Raleigh off their port sides, 580-640 m, both hulls and both hits in frame. `br_okla_roll` from her starboard quarter, high
  (az -4 -> 8, el 26-22): the rising starboard side and bilge. `br_bombsight` 110-125 m behind and above Kusumi: the V of five.
  `br_oil` 165-195 m SSW of the small boats, fov 26, Arizona's burning oil behind them.
  `am_hospital` from the north and higher (el 30-25, above the trees): the wards behind the nurses. `am_yard` unchanged (a pan
  onto the empty carrier berth F-9 was tried: from the south it lies behind Ford Island and the smoke).

## 7c. Sixth round (fd6): the review findings round 5 left open

Additive API: label entries `{ id, pin, text, sub, at, dur }` (shot field `labels`, section 2), `state.labelOpts`; the HUD
(`ui/labels.js`) honours `pin`, `ui/layout.js keepDesignations()` keeps 'P-40' / 'B-17' / 'SBD-3' together in subtitles,
lower thirds and cards (a word joiner after the hyphen; the narration text is unchanged). Ids, doc starts, lengths and
narration timing unchanged; only sim windows, rigs, lenses, labels and captions moved. Probes: `tools/fd6-probe.mjs`
(project ids / impacts / strafes / every flight into the director's pose at doc times, 960x540 with the 2.39:1 picture),
`tools/fd6-occl.mjs` (is a model-frame point of one ship hidden by another's hull box), `tools/fd6-geo.mjs`,
`tools/fd6-events.mjs`, `tools/fd6-imps.mjs`, `tools/fd6-parked.mjs`, `tools/fd6-anch.mjs`.

| shot | change |
|---|---|
| sw_past_arizona | sim 08:46:45-08:47:40 (was 08:45:10-08:46:10), mount on Nevada's foretop `[14, 34, -30]` looking at Arizona's forward half; labels Arizona (pin `[0, 12, -58]`, her burning forward section, clear of Vestal) and Vestal. The USS ARIZONA marker no longer sits on Vestal |
| af_wheeler_attack | chase down the dive of `w1_zuikaku_dive_08` (release 07:51:23): the burning hangar line and the bursts below the D3A, the pull-out and the divers ahead |
| af_hickam | orbit from south of the apron (rows in front of the hangar line), sim speed ramp 07:56:27 -> 07:56:35.5 (5.2 s) -> 07:57:44 (7.4 s) -> 07:58:01: the first hangar hits in real time, the rest under 'Dive bombers hit the hangars', the strafing pass along the line (07:57:52, `w1_shokaku_dive_11`) under 'Fighters strafe the line' |
| af_kaneohe | orbit on the PBY apron (parked-block centre) from upwind |
| af_map | plate north and wider (k 0.25, span 118-110 km): Haleiwa clears the top bar, Ewa / Hickam stay above the subtitles |
| fb_takeoff | sim 08:30:08-08:30:21 (was from 08:30:04): Welch lifts off at 4.3 s and climbs away; Taylor rolls behind him |
| fb_dogfight | Welch's label `dur: 3.8` (gone before his burst at 5 s), fov 40 (was 46): the D3A ahead reads |
| am_return | sim from 10:09:52.5 (was 10:09:49.5), absolute bearings 262-268 from Akagi's after deck (starboard quarter): Murata crosses onto the after deck, touchdown at 8 s, stopped by 9.5 s. (`relative: true` followed her drift, not her bow: she makes 4 kn on a track 60 deg off her heading) |
| am_yard | one frame from the south-west over the entrance channel: Navy Yard, Submarine Base and the empty carrier berth F-2 (labelled 'Berth F-2 / carrier berth - empty' with a pin on `ford_island_nas`) under 'None was in port' |
| am_hospital | under n_147 the camera rises and turns to Honolulu, 11 km east-south-east (label from 9.5 s); the blend factor follows tan() so the pan is even (**reverted by fd6b**, below) |
| tr_kaneohe | sim from 07:48:17 (was 07:49:30): a hand-held tripod at the south edge of the PBY rows follows `w1_shokaku_fighter_02` down its strafing run (07:48:23-26) (reframed by fd6b, below) |
| fs_antares | fixed camera low on the water beyond `i20_tou` (1,370 m on Antares' starboard quarter): the conning tower in front, Antares and her barge beyond; labels both |
| fs_condor | fixed camera low beyond the periscope and its feather (42-51 m off Condor's bow), Condor behind it |
| op_overlay / op_lost | plates wider and further north: the plot labels of 06:45-07:30 stay below the top bar |
| op_second | caption 'Carrier Zuikaku, 200 nautical miles north' |
| tr_tora | aim 0.7 (was 0.6) toward Ford Island and a label 'Pearl Harbor / Ford Island and Battleship Row' on `ford_island_nas`: the harbor 12 km out in the haze is named while 'The harbor is in sight' is spoken |

Not changed by fd6 (reasons): kb_niitaka / kb_akagi already hold three / two ships of the force since round 5's crossing
formation (1.47 km spacing; rendered at doc 195.5 / 206.5). ln_stream: the 28 first-wave aircraft in the picture are 2-8 km
out and do not render visibly in the twilight; a label on them was tried and reverted (it named empty sky and crowded the
clock). af_sbd: the attacker flies about 130 m astern of the SBD, behind the chase camera; a pull-back behind the Zero was
tried and reverted (motion check: 5 g step from the 200 m lever arm; the Zero sat under the subtitles). br_okla_over: a
higher camera (el 19-15) gave no visible gain on the flat upturned bottom (a hull-shader matter) and put the pin on
Maryland - reverted. sw_hickam ('At Kaneohe, a hangar is destroyed' over Hickam) stays, as the verifier allowed.
| sw_dive_nevada / sw_nevada_aground / sw_shaw_burns | cameras 3-4 deg higher: no stray funnels / nested destroyers at the bottom edge |

### Sixth round, follow-up (fd6b): the skeptic's open items on fd6

Same rules (ids, doc starts, lengths, narration text and timing unchanged; script and labels only). Probes:
`tools/fd6b-pts.mjs` (project entities, flights and world points `name:x:y:z` into a shot at a step),
`tools/fd6b-inframe.mjs` (every registry entity that projects into the picture at doc times),
`tools/fd6b-rel.mjs` (one flight in another's level frame: back / side / up), `tools/fd6b-kan.mjs` (Kaneohe fires, parked fates,
strafes and the fighter's track around tr_kaneohe).

| shot | change |
|---|---|
| fb_takeoff | the tracking zoom lets go after the pass: `fill` 0.2 -> 0.28 (pass) -> 0.24 -> 0.1 at the cut (fov about 34 deg instead of 12), `compose` puts Welch in the upper half for the last 2.6 s: he climbs away over the tree line instead of a long lens blowing up the near cumulus behind him |
| am_hospital | fd6's rise-and-pan to Honolulu (11 km of haze, dithered tree crowns in the foreground, the nurses gone) reverted to the round-5 move on the nurses, the wounded and the wards; the HONOLULU label removed |
| tr_kaneohe | sim from 07:48:20 (was 07:48:17); `compose` keyed so the fighter enters on the left third with the PBY rows across the frame; the tripod's target blends (`k` 0.66 -> 0.97, inOutSine) from `w1_shokaku_fighter_02` to the burning rows (PBYs 04 / 13) once it has passed, and the next fighter (`_03`) enters at the cut |
| sw_nevada_aground | pivot lead 70 s at the start (was 140), el 14 -> 10: Nevada whole and centred from the first frame, no nested ships at the bottom edge |
| sw_past_arizona | Arizona's pin `[0, 12, -72]` (130+ px clear of Vestal's fire-lit stern), Vestal's pin on her after part `[0, 12, 55]` (the red stern beside the fire carries her name), the yard tug in the foreground labelled (YT-142 Nokomis, 'yard tug', from 2.5 s) |
| af_sbd | a `dolly` with world-axes offsets (`frameMode: 'position'`) instead of the chase: from 2.2 s the camera plane breaks out to starboard (160 m by 9 s) and turns until the view centres between Dickinson's SBD and `w1_hiryu_fighter_03` 155 m astern: the Zero and its tracers on the left, the SBD on the right at 08:27:27-30 under 'About six are lost'. (A chase with the same offsets put a 160 m lever on the SBD's rotating frame: the end of her 5 deg/s turn at 08:27:27 became a 4 g kink) |
| af_hickam | the last 4.4 s at x2.7 (sim key 7.4 s = 07:57:47, end 07:57:59) and `lookAt` blending (k 0 -> 0.75) to the middle of the strafed stretch of the line, fov 40 -> 34: tracers into the parked bombers at 9.5 s, two of them burning by 11 s, under 'Fighters strafe the line' |
| fs_condor | the periscope post named when the line reaches it: `{ id: 'i20_tou', pin: [0, 2.8, -2.1], text: 'Periscope', sub: 'close aboard', at: 7.4 }` |

Tried and reverted: ln_stream - a tilt-and-zoom (fov 15) onto Akagi's level bombers 1-8 km ahead: 16 flights project into
the picture but only the nearest (1.2 km) is drawn (aircraft side), so the zoom showed empty sky.

### Sixth round, final check (fin6)

- `tr_wheeler_dive`: the fa5 tilt onto the burst (`lookAt` imp_0134 at [-8673, 265, -12915], `aim` 0 -> 0.88) took the
  view through the nadir at doc 624.4-624.6 while the aircraft passed over the burst, where the chase's up vector (world up
  blended with the aircraft's) is degenerate: the picture rolled 148 deg in three frames (98 deg in one; `fq1-check
  --motion` w-step, wmax 2349 deg/s). `lookAt` is now keyed: 80 m +z of the burst until u 0.78 (the view stays about 20 deg
  off the vertical), back on the burst by u 0.84. The overpass is now a continuous turn of about 8 deg a frame for 0.6 s
  (wmax 206 deg/s, no w-step) - still a fast whip, not watched in motion; from doc 625.5 the burst sits where fa5 put it,
  at 07:51:00 (doc 625.0) it is at NDC (-0.15, 0.32). A rig-level fix (blend `up` toward the subject's forward when the
  view is near vertical) would remove the roll for any chase; not done (it changes every chase rig). Probe: `tools/fin6-wstep.mjs SHOT_ID`.

## 8. Demo reel (`script_demo.js`)

```
script_demo.js: 13 shots, 2 chapters, 1:27.0 (87.0 s), 13 narration lines

 #   start  dur  shot           chapter   sim span (HST)       scale  mode         rig      in                    caption
--  ------  ---  -------------  --------  -------------------  -----  -----------  -------  --------------------  -----------------
 1  0:00.0  7.0  open_oahu      approach  07:40:00 > 07:52:00   x103  time-lapse   topdown  fade 2
 2  0:07.0  4.0  map_pacific    approach  07:52:00                 0  freeze       map      cut                   North Pacific
 3  0:11.0  8.0  kate_chase     approach  07:56:06 > 07:56:14  x1.00  real time    chase    cut                   Over Hickam Field
 4  0:19.0  6.0  kate_cockpit   approach  07:56:14 > 07:56:20  x1.00  real time    mount    cut
 5  0:25.0  6.0  kate_flyby     approach  07:56:54 > 07:56:57  x0.50  slow motion  flyby    cut                   Southeast Loch
 6  0:31.0  8.0  row_crane      harbor    07:56:20 > 07:56:28  x1.00  real time    crane    fade 1.6              Battleship Row
 7  0:39.0  8.0  ship_orbit     harbor    07:56:28 > 07:56:36  x1.00  real time    orbit    cut                   Main channel
 8  0:47.0  7.0  ship_dolly     harbor    07:56:36 > 07:56:43  x1.00  real time    dolly    cut
 9  0:54.0  6.0  deck_mount     harbor    07:56:57 > 07:57:03  x1.00  real time    mount    cut                   Bridge wing
10  1:00.0  7.0  shore_tripod   harbor    07:57:04 > 07:57:11  x1.00  real time    tripod   cut                   Ford Island
11  1:07.0  6.0  freeze_orbit   harbor    07:57:09                 0  freeze       orbit    cut                   Time stopped
12  1:13.0  7.0  blend_pan      harbor    07:57:09 > 07:57:16  x1.00  real time    fixed    dissolve 1.4 (cross)
13  1:20.0  7.0  channel_lapse  harbor    07:52:00 > 08:04:00   x103  time-lapse   topdown  dissolve 1 (dip)      Pearl Harbor
```

Also in it: a custom title card and a chapter title card, captions with `auto` / `auto:s` clocks, 13 narration
lines, explicit and automatic labels, sticky music then silence, the newsreel look, letterbox changes, a map
shot, lens zoom, tracking zoom (`fill`), `compose`, handheld, horizon roll, a target blend, rig easing,
explosion shake (the dev fixture's demo bomb at 07:57:07 during `shore_tripod`), `transitionOut`.

It runs on real entities when they exist (`cast`: `w1_akagi_torp_03`, `helm`, `west_virginia`) and otherwise
registers three stand-ins - `demo_plane`, `demo_ship`, `demo_battleship` (pure math, no meshes). The dev
fixture gives them bodies:

```
node tools/shot.mjs --sys director --scene dev/scenes/dir_demo.js --query script=demo --doc 65.5 --out tripod.png
index.html?dev=1&sys=director&scene=dev/scenes/dir_demo.js&script=demo&docu=0&play=1
```

---

## 9. Testing

- Headless frames: `node tools/shot.mjs ... --doc SEC` (the dev panel in the corner proves shot / u / sim).
- **Determinism**: 20 documentary times rendered in two different orders in two browser sessions gave
  byte-identical PNGs (sha256), including a frame inside the cross-dissolve, inside a fade, and 0.1 s after an
  impact (shake). In node, `evaluate()` over 36 times forward / reverse / shuffled is identical.
- **Continuity**: every demo shot evaluated at 60 fps - no positional or angular jumps except the intended
  jolt of the explosion shake.
- **Tripod**: measured peak pan rate 20.9 deg/s with `maxRate: 20`, 8.9 with `maxRate: 8` (25.6 deg/s unlimited at that camera position).
- **Validation**: a deliberately broken script produced 39 problems (29 errors), did not throw, and still
  evaluated to finite poses everywhere.
- Integration: with the real `ocean` and `hud` systems the HUD rendered the title card, caption, narration,
  labels, clock, chapter ticks and letterbox from `state` unchanged.

The engine has no DOM dependencies outside the dev overlay and the dissolve, so it can be unit-tested in
node with an import hook that maps `three` to `vendor/three/build/three.module.js`.

---

## 10. Tunables

`RIG_DEFAULTS` (top of `rigs.js`): default lens, film gate, clearance and softness, solid margin, chase
lag / slack / bank / sample count, tripod lag / rate limit / integration grid, handheld amplitudes and
frequency, explosion-shake window / reference distance / amplitude / frequency / decay.
`DIRECTOR_DEFAULTS` (top of `index.js`): default shot fields, narration length estimate (2.5 words/s + 0.6 s,
min 1.6 s), title duration, auto-label step, visual-clock table rate, the map-shot camera, the fallback rig.

## 11. Performance

The director draws nothing. Measured in headless software GL (JS cost is hardware-independent enough):

| | draw calls | triangles | `stats.system.director` |
|---|---|---|---|
| ordinary shot (low and high tier) | 0 | 0 | 0.1 - 0.3 ms |
| tripod shot (operator re-integration, up to 24 + 15/s steps) | 0 | 0 | 0.2 - 1.2 ms |
| `labels: { auto }` shot | 0 | 0 | one pass over the registry every 0.5 s |
| cross-dissolve (only while it runs) | +1 quad, and the scene is rendered twice | x2 | 0.2 - 0.3 ms |

Script compile: a few ms for hundreds of shots. No per-frame allocation in the pose path (scratch pools);
the state object is reused.

## 12. Known limitations

- **Cross-dissolve**: other systems updated for the incoming camera only, so camera-following geometry (sky
  dome, ocean grid, LODs, shadow fit) is slightly wrong in the outgoing image, and it needs both cameras in
  the same floating-origin cell (always true within 90 km of Ford Island). The overlay quad is in the scene:
  a post pass that renders with an override material should hide `director-dissolve` or set
  `options.trueDissolve = false`. Not tested against the post system (absent at the time of writing).
- **Tripod** operator memory starts a few lag-times before the shot; with a rate limit the cost grows with
  shot length (capped at 480 steps). Lag and rate are in sim seconds: invisible in time-lapse.
- **Chase lag** samples 8 past positions per frame (plus velocities by finite difference for entities without
  `getVelocity`).
- **Safety** knows terrain, sea level and the subject's bounding volume only - not buildings, masts or other
  ships. Ship hull boxes need `length` / `beam` on the entity, otherwise ships are not treated as solids.
- **Narration** lengths are estimates unless `dur` is given; the audio system should supply real durations
  to the editor, who then sets `dur`.
- `?shot=` / `?docu=` in production rely on the HUD starting the film with `app.seekDoc`.
- Probing for `script.js` makes one `HEAD` request; while the film does not exist the browser logs a 404
  (use `?script=demo` in tests to avoid it).
- A map shot without a rig parks the 3D camera 600 km above Oahu; the map system is expected to cover the frame.
- Round 5 (f5), judged on stills only (960 x 540 medium, HUD on; one high-tier batch): `fb_curtiss` shows the launch plume and
  a faint wake, not Curtiss's gunfire (her rounds of 08:37 and the 08:40:18 hit lie outside a 9 s real-time window that holds
  the launch); `fb_ram`'s ram burst reads grey-brown rather than white spray (fx); `tr_flare`'s aircraft is small (150 m) so
  the trails fit; in its first second the first trail starts where Fuchida was when he fired, which the next aircraft of the
  formation then flies through, so on a still it can look as if the second aircraft fired; `fs_ward_fires` is shot from Ward
  (her hull is not in frame; she is seen in the shots before and after).

## 13. Reconstruction notes

- fd6b, sw_past_arizona: the yard tug labelled in Nevada's foreground is YT-142 Nokomis; research/us_ships.md and data/ships.json
  put her off Arizona's bow from 08:30 ('first tug at Arizona according to her record'; start position assumed, way-points
  estimated, confidence low / event confidence medium).
- fd6b, fs_condor: the 'Periscope - close aboard' label marks the drawn periscope of `i20_tou`; which boat Condor saw is unknown
  (research warnings.md sec. 5: a periscope close aboard, about 50 yards); the label names no boat.
- fd6b, af_hickam: the strafing shown under 'Fighters strafe the line' is the plan's first strafing pass on the Hickam line, a
  D3A (`w1_shokaku_dive_11`, 07:57:52-54); the plan's first fighter strafe there is at 08:07:00. The narration text is frozen.
- fd6b, af_sbd: the attacker framed at 08:27:27-30 is the plan's `w1_hiryu_fighter_03` (gunfire on Dickinson's SBD from 150-160 m
  astern); the plan's damage event on the SBD is 08:27:30 (smoke from 08:27:31).

- The demo entities (`demo_plane`, `demo_ship`, `demo_battleship`) are test stand-ins, **not history**. The
  plane's track follows the general line of the Akagi torpedo group (down the west side, over Hickam, north-west
  along Southeast Loch at about 160 kt and 20 m, release about 900 m from Battleship Row); every waypoint and
  time is invented (`info.basis: 'interpolated'`). The destroyer's track down the main channel is checked against
  the baked harbor raster for water but corresponds to no ship's log (Helm, the one ship under way at 07:55, was
  in West Loch). The battleship stand-in sits at about West Virginia's berth.
- Demo narration states only two historical facts: six carriers crossed the North Pacific, and seven battleships
  lay along the south-east shore of Ford Island.
- Camera behaviour is cinematography, not record: operator lag (0.45 s), pan limits, handheld amplitudes and the
  explosion-shake law are chosen to look like period hand-cranked / tripod footage, with no measured basis.
- Shake arrives with the flash, not with the sound (deliberate: the brief asks for an immediate hit).
- Round 5: `fb_curtiss` moved to 08:39:54.5 inside its event (Curtiss's fight with the midget, 08:36 - 08:43): the line's two
  sentences are a summary, the picture holds the torpedo launch. The flare chase, the ram's vantage and the van vantage are
  cinematography.
