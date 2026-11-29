# map - the strategic picture

System id `map`, update order 60. Two things:

- **A. Pacific map sequences** on a relief-shaded globe, drawn in the system's own `THREE.Scene` with its own camera and shown
  through `app.setView()` while the director's `state.map` is set (or `show()` is called). Everything drawn is a pure function
  of the map spec `{ view, u, ... }` - no history, safe to cut and scrub.
- **B. Tactical overlays** in the 3D world over Oahu: the routes of attack groups as flowing ribbons at altitude, `setOverlay()`.

Files: `index.js` (system, globe, layers), `batches.js` (ribbon / label / overlay batching, display-colour output),
`logic.js` (renderer-free: great circles, the voyage, views, layer timing, camera pose, land triangulation, route extraction).
Data: `data/map.json` (history), `assets/geo/ne_land.json` (coastlines, country outlines), `assets/geo/pacific_relief.jpg` (relief).

## 1. Public API (`app.getSystem('map')`)

```js
map.show(spec)            // show a map regardless of the director (dev / explore mode); spec as in section 2
map.hide()                // back to the 3D world
map.views()               // ['pacific_overview', 'japan_expansion', 'voyage', 'hawaii_approach', 'simultaneous_ops', 'aftermath']
map.active                // true while the map scene is the app view (app.worldVisible is then false)
map.state                 // the evaluated view while active: { view, u, cam: { lat, lon, alt, tilt, fov }, L: { layer: { a, p, t, cfg } | null }, stages }
map.setOverlay({ routes, mode, from, to, width, opacity })   // section 4; returns { groups, source: 'plan' | 'research', vertices, ids }
map.getOverlay()
map.scene, map.camera     // the map's own scene / camera (what app.view points at while active)
map.style                 // MAP_STYLE (colours, label scale, grain) - edit before init or change uniforms yourself
```
Event: `app.events` emits `'map'` with `{ active: bool, view }` when a map sequence starts / ends.
URL: `?routes=wave1 | wave2 | id,id` and `&routemode=all|flown|dim` switch the overlay on at boot.
In doc mode the director's `state.map` drives the map; `show()` overrides it until `hide()`.

Dev fixture: `?scene=dev/scenes/map_demo.js&sys=map&view=voyage&u=0.6` (`&spec={...}` extra spec fields as JSON, `&anim=20` sweeps u).

## 2. The map spec (director shot field `map`; the director adds `u`, `t`, `dur`, `shot`)

```js
{ view: 'voyage',                 // preset id (aliases: north_pacific, pacific, overview -> pacific_overview; expansion; hawaii; ops; withdrawal)
  u: 0..1,                        // progress through the shot - the ONLY animation input
  layers: { territory: false, ops: { run: [0.2, 0.9] }, track: true },   // per-layer override merged over the preset: false = off, true = on, object = parameters
  show: ['kido_butai_track'], hide: ['carriers'],                        // shorthand switches (aliases: kido_butai_track / voyage -> track, us_carriers, simultaneous_ops, labels -> places, expansion -> territory, opana / radar_range -> radar, distance_scale, dates -> clock)
  from: '1941-11-26 06:00', to: '1941-12-07 06:00',   // time window of the clocked layers (track, ops, waves, withdrawal). HAWAII time, like all sim times; 'sortie' = the moment of the sortie
  camera: { lat, lon, alt, tilt } | [[u, lat, lon, alt, tilt], ...],     // camera override (see below)
  ease: 'linear',                 // camera keys are smoothstep-eased by default
  fov: 22,                        // degrees (default 22)
  labels: ['core', 'asia'],       // place-label sets instead of the preset's (sets: core, asia, voyage, hawaii, ops, aftermath, mandates, malaya)
  clock: false | { x: -0.93, y: 0.74 } }              // hide the running date / time text, or move it (NDC of its top-left corner)
```
**Camera keys** `[u, lat, lon, alt, tilt]`: the point of the globe at the centre of the frame (`lon` in degrees east 0..360, so
160 W = 200), `alt` = camera height above the surface in Earth radii (0.25 frames about 5.5 deg of latitude, 1 about 22 deg, above
about 2.3 the globe's limb enters the frame), `tilt` = degrees the camera leans back toward the south (0 = straight down). North is up.

### Views (presets in `logic.js` `VIEWS`)

| view | camera (u 0 -> 1) | layers and timing |
|---|---|---|
| `pacific_overview` | 29 N 176 W, alt 2.75 -> 33 N 172 W, alt 2.35 | graticule, places `core`; territory fades in over u 0.25-0.55 (all stages, 80 %). Track off (switch on with `show: ['kido_butai_track']`) |
| `japan_expansion` | Japan (alt 1.05) -> pulls back to East Asia and the Mandates (alt 2.05) | places `asia`; territory revealed in four stages over u 0.04-0.86: empire before 1931, Manchuria 1931-33, China 1937-41, Indochina 1940-41, with dated notes |
| `voyage` | Hitokappu Bay (alt 0.8) -> mid-Pacific -> north of Hawaii (29 N 164 W, alt 1.7: Pearl Harbor clear of the subtitle band) | track draws itself over u 0.06-0.94 from the sortie to 06:00 on 7 December with noon date ticks, the fleet marker, three notes; running date (no clock time) |
| `hawaii_approach` | 23.0 N 158.25 W, alt 0.34 -> 22.85 N 158.2 W, alt 0.32 (framed for the film's 2.39:1 letterbox: Oahu about a fifth of the picture above the bottom bar, clear of two subtitle lines) | one clock 05:55 -> 09:00 over u 0.08-0.95 drives: fleet marker and launch manoeuvres, both waves with arrowheads, Enterprise; radar ring fades in at u 0.22-0.36, the 07:02 contact appears at its time; distance scale; 1 deg graticule |
| `simultaneous_ops` | 17 N 150 E, alt 2.75 -> 2.6 | clock 05:30 -> 22:30 (7 Dec, Hawaii) over u 0.06-0.94: each operation's arrow grows during the 7 % of the window before its time, then burst + `HH:MM place` label (Hawaii time); territory 75 % |
| `aftermath` | Hawaii (alt 0.9) -> whole North Pacific (alt 2.2) | approach track as a faint ghost; clock 13:30 7 Dec -> 23 Dec over u 0.05-0.92: withdrawal (solid, research), return to Hashirajima (dashed, schematic), Wake detachment, Midway shelling; US carriers |

### Layers (`LAYERS`), common parameters `fade: [u0, u1]` (alpha 0 -> 1), `out: [u0, u1]` (1 -> 0), `run: [u0, u1]` (progress 0 -> 1)

| layer | parameters | draws |
|---|---|---|
| `graticule` | `step: 1` for the 1 deg grid around Hawaii (default 10 deg) | grid, dashed 180th meridian ("Date Line") |
| `places` | `sets: [...]` | canvas labels + markers from `data/map.json` `places` |
| `territory` | `all: true` (all stages together) or staged by `run`, or by `windows: [[u0, u1] x 5]` (shot progress); `strength` 0..1; `notes: true` | soft tint of Japanese-controlled areas (land) and of the mandated islands (sea); five stages: empire, Manchuria 1931, China 1937, Tonkin (north Indochina) Sept. 1940, southern Indochina July 1941 |
| `track` | `from`, `to`, `ticks`, `marker`, `strike` (also the 06:00-13:30 manoeuvres), `ghost` (whole track, faint) | Kido Butai approach track, date ticks, notes, fleet marker, launch point |
| `carriers` | `clock: 'waves'` (move with that layer's clock; default: positions at 08:00) | Enterprise, Lexington, Saratoga |
| `ops` | `from`, `to` | simultaneous operations of 7 / 8 December |
| `waves` | `from`, `to` | first and second wave from the carriers to Pearl Harbor |
| `radar` | - | Opana, the 132-mile ring, the 07:02 contact (needs `waves` for its time) |
| `scale` | - (position fixed: `VIEWS.hawaii_approach.layers.scale`) | 0-200 nautical mile bar |
| `withdrawal` | `from`, `to` | withdrawal, return track, Wake detachment, Midway shelling |
| `clock` | `time: false` (date only), `from: 'ops'` (which layer's clock), `x`, `y` | running "7 December 1941  07:55 Hawaii time / Tokyo 8 December 03:25" |

Layers that share a view must share a time window if they are to agree (the presets do). Keep the HUD clock off during map
shots (`clock: false` on the director shot) unless the shot's sim-time mapping matches the map's window.

## 3. Data

- `data/map.json` (built by `node tools/map-build.mjs` from the research + authored cartography): `places`, `territory`
  (`stages`, `areas` of type `country` / `clip` (country outline inside a hand polygon) / `sea`, `labels`), `voyage` (`points` with the
  research's own `basis` / `confidence`, `return` (schematic), `launch`, `sortie`), `carriers`, `ops` (research `simultaneousOps`
  + `from` origin with its basis), `waves`, `radar`, `routes` (research group routes, fallback for the overlay). `t` = sim seconds.
- `assets/geo/ne_land.json` (`node tools/map-data.mjs --atlas <node_modules with world-atlas + topojson-client>`): Natural Earth
  1:50m land (1:10m for Hawaii, Midway, the Kurils, Wake, the Marianas) and 15 country outlines, delta-encoded integer rings. 414 KB.
- `data/coast1941.json` (`node --import ./tools/node-three.mjs tools/map-oahu.mjs`, `--check` exits 1 when stale, `--svg DIR` QA plots):
  the **1941 coast of Oahu**, traced by marching squares on the corrected height field the 3D world uses (present-day rasters +
  `assets/geo/harbor1941.json`: no Missouri pier, no wartime / post-war wharves or fill, 1941 quays and dry-dock basins). Three
  levels: `harbor` (8 m grid, Pearl Harbor), `island` (40 m grid, all of Oahu) for the HUD chart, and `globe` (lon / lat rings like
  `ne_land.json`) which `logic.landWith1941()` swaps for Natural Earth's present-day Oahu on this map. Optional: without the file
  the Natural Earth outline stays. Bake order after a shoreline change: `h41-build -> ins-check --write -> shp-build -> map-oahu`.
- `assets/geo/pacific_relief.jpg` (`python3 -I tools/map-relief.py <tiles_dir>`): 4096 x 2048 plate carree, lon 85 E..85 W,
  lat 70 N..25 S, from zoom-5 terrarium elevation tiles. R = elevation code, G = hill-shade, B = local relief. 3.4 MB.
- Checks: `node --import ./tools/node-three.mjs tools/map-check.mjs` (voyage table, distances, views, land mesh, routes, the 1941
  Oahu on the globe: channel off Battleship Row, East Loch, Middle Loch and the entrance are water); `tools/mu2-check.mjs` (section A:
  the coast file against the height field, every moored ship in water on the chart, Battleship Row along Ford Island's south-east shore);
  `python3 tools/map-plot.py <dir>` (2D QA plots: coastline over raster land, voyage / ops / polygons, routes over Oahu).

## 4. Tactical overlays

`setOverlay({ routes: 'wave1' | 'wave2' | [groupIds] | null, mode: 'all' | 'flown' | 'dim', from, to, width: 7, opacity: 0.92 })`
- Routes are the group leaders' paths sampled from `app.plan` (every 6 s, simplified to 12 m); if the plan has no matching group the
  research routes in `data/map.json` are used (sparse waypoints, rounded with a Catmull-Rom spline). Rebuilt when the plan appears.
- `from` / `to` (sim times) keep only that part of each route; `mode: 'flown'` shows the part flown up to the current sim time,
  `'dim'` dims the part still ahead.
- One mesh, one draw call: camera-facing ribbons of constant pixel width, chevron dashes that flow along the direction of flight
  (ambient clock), depth-tested against the world (log depth, no depth write), faded out within 1.4 km of the camera, not fogged.
  Colours by role: torpedo yellow, level bombers cream, dive bombers orange, fighters rose.

## 5. Look and tunables (`MAP_STYLE` in `index.js`)

Sea and land colour ramps (depth / height -> sRGB), hill-shade strength, coastline and graticule colour / alpha, territory tint and
amount, the Japanese / US / ink / paper colours, paper grain, `labelScale` (1.35: all labels and markers). Label fonts are generic
serif / sans stacks drawn into a 2048 x 1024 canvas atlas. Land is vector (crisp at any zoom); sea-floor and land shading come
from the raster (about 5 km per texel - soft in `hawaii_approach`). The map is authored in display colours: `mapOut()` in
`batches.js` inverts the ACES curve and the current exposure, so it looks the same at any time of day, with or without post.

## 6. Performance (measured, headless software GL)

Map scene: 5-8 draw calls (sea sphere, land, coast, graticule, date line, ribbons, labels, clock), about 100 k triangles, init
240-390 ms, update < 2 ms. GPU textures about 59 MB (relief 44.7 with mipmaps, labels 8.4, mask 5.6, clock 0.5). Overlay: 1 draw call
(2.5-8 k vertices). Budgets: <= 30 calls / <= 60 MB / <= 10 calls.

## 7. Limitations

- Label keep-out (fa5): every text label (`avoid: true`, the default of the `label()` helper) fades out while its box overlaps the
  running date block or, in documentary mode, the film's subtitle band (`ui/layout.js filmLayout`, reserved for the whole map
  shot). `LabelBatch.setKeepOut(camera, rects)` (NDC rectangles) is called by `_apply` each frame. There is still no label-to-label
  collision handling: offsets are authored per label for the presets; custom cameras may overlap labels.
- GL lines (coast, graticule) are 1 px at any resolution; ribbons and labels scale with frame height.
- The relief raster ends at 85 E / 85 W / 70 N / 25 S; beyond it the globe is flat-coloured (soft edge, visible over Tibet).
- At most 56 ribbon paths (uniform arrays) - currently 24.
- The scale bar's position is baked at init; the tactical overlay has no labels.

## Reconstruction notes

- **Oahu's outline** on the globe and on the HUD chart is the 3D world's own 1941 shoreline (`data/coast1941.json`), so the two can
  never disagree; where `harbor1941.json` interpolates a quay line, so does the map.
- **Voyage.** Every position between the sortie and the launch is the research's dead-reckoned estimate (confidence low; see each
  point in `data/map.json`); the map interpolates between them along great circles. Sortie to launch = 3,093 nm, 10.9 kn made good.
- **Dates.** Track ticks are 12:00 positions labelled with Hawaii dates; the sortie note gives Tokyo time (06:00, 26 November =
  10:30, 25 November in Hawaii). Spec times are Hawaii time.
- **Return to Japan** (`voyage.return`, basis interpolated, confidence low): the research has no positions after 23:59 on 7 December,
  only the Wake detachment (16 December JST) and the arrival at Hashirajima (23 December). Six schematic waypoints are drawn dashed
  and labelled "(return track schematic)"; the point where the Wake group leaves is schematic too.
- **Launch manoeuvres** (06:00-13:30) are the research's dead-reckoned legs; drawn with corners rounded (+-6 min mean).
- **Territory.** Modern coastlines and borders. Manchukuo, Inner Mongolia and the occupied zones of China are generalised hand
  polygons clipped to modern China (basis interpolated, confidence low); fronts in China were never continuous lines. The mandate
  is a schematic sea envelope of the Marianas, Carolines and Marshalls (Guam lies inside it). Thailand is not tinted.
- **Operations.** Places and Hawaii times are the research's `simultaneousOps`. Origins of the arrows are from the research text
  where it names them (Saipan, Roi, Formosa, southern Indochina, Ryujo, Ushio / Sazanami, the Kido Butai) with interpolated map
  positions; Samah (Hainan) for the Malaya / Thailand convoys and Canton for Hong Kong are authored here (interpolated).
- **Waves on the strategic map** follow the lead group's research route to the deployment point, then a straight line to Pearl
  Harbor at 07:55 / 08:54. The launch note says "about 230 nautical miles north of Oahu" (Japanese record; round 6: nautical miles, as the narration and the chart scale); the plotted point is the
  research's adopted 25.4 N 158.0 W (242 nm from Pearl Harbor, +-20 nm).
- **Radar ring** = range of the 07:02 plot (132 statute miles), not the limit of the SCR-270.
- **US carriers**: research positions derived from stated distances (Enterprise low / medium, Lexington low).
- **Relief and names.** Modern bathymetry / topography and Natural Earth coastlines; place names in 1941 English usage.
- The "about 3,500 (statute) miles" sanity range in `tools/map-check.mjs` is a figure from general histories, not from the research.
- **Round 5 (fa5).** Territory stage 3 is Tonkin (Vietnam north of 19.6 N, occupied September 1940), stage 4 the rest of French
  Indochina (July 1941); the mask cannot tell Laos from Vietnam, so the shader splits the B channel by place (north of 19.6 N and
  east of 103.3 E = Tonkin) - a strip of northern Laos shades with Tonkin. The Netherlands East Indies label sits on Borneo
  (1 N 114 E). Tarakan, Balikpapan and Palembang (set `asia`) are the oilfields of the chronology, at general-reference positions.
