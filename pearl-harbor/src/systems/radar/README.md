# radar — the Aircraft Warning Service, Oahu, 7 December 1941

System id `radar` (update order 46). The Opana SCR-270-B in 3D, simpler sets at the other five
stations, the "invisible" drawn on the sea (range rings, main lobe, logged plots, bearing line, echo)
and the operator's A-scope as a HUD inset. Everything is a pure function of `app.time.sim`.

| file | role |
|---|---|
| `data/radar.json` | stations, Information Center, SCR-270 figures, the Opana plots, track model, antenna behaviour, timed events. Every value carries a `basis` (`recorded` / `model` / `interpolated` / `estimate`). |
| `logic.js` | **renderer-free** simulation logic (imports three for maths + core geo/math/time). Runs in node. |
| `site.js`, `kit.js` | procedural SCR-270-B: antenna (rotating), K-30 van, K-31 power truck, antenna trailer, tent, stores. One merged geometry per mesh. |
| `ground.js` | the worn earth of the Opana clearing (draped, alpha-feathered, procedural). |
| `overlay.js` | rings / lobe / plots / bearing / echo: 3 draw calls, screen-constant line widths, depth-biased against the ocean. |
| `scope.js` | A-scope + plotting sheet, canvas 2D HUD inset. |
| `index.js` | the system: builds, registers entities, LOD, per-frame uniforms, public API. |
| `tools/rad-check.mjs` | node check: tables + assertions against `research/warnings.json`. |
| `dev/scenes/rad_ground.js` | fixture: stand-in ground + sea when terrain / ocean are not loaded. |

```
node --import ./tools/node-three.mjs tools/rad-check.mjs            # stations, plots (world coords), contact, antenna, events, residuals
node tools/shot.mjs --sys radar --scene dev/scenes/rad_ground.js --t 07:20 --look opana_radar,80,200,12 --query "radar=all&scope=board"
```

## Public API — `app.getSystem('radar')`

Data (arrays of plain objects; positions are global world `THREE.Vector3`):

- `stations` → `[{ id, entityId, name, short, lat, lon, pos, groundY, movedM, uncertaintyM, layoutHeadingDeg, status: 'operating'|'uncertain', onAir: [{ t0, t1, basis }], confidence, plotted, crew }]`
  ids: `opana`, `kawailoa`, `kaaawa`, `koko_head`, `fort_shafter` (status uncertain, never counted on the air), `waianae`.
- `infoCenter` → `{ id, entityId, name, lat, lon, pos, people, uncertaintyM }`
- `plots` → `[{ i, id, track: 'wave1'|'scout', t, clock, label, rangeMi, rangeM, rangeMiAlternates, bearingDeg, pos (y = 0), lat, lon, fit, timeDoubtful, last, rangeBasis, bearingBasis, confidence, note }]`
  nine marks: scout 06:45 / 06:48 / 06:51, first wave 07:02 / 07:06 / 07:15 / 07:25 / 07:30 / 07:39.
- `events` → `[{ id, t, tEnd, clock, place (entity id), title, text, quote, who, confidence, note }]` sorted by time (the human chain; captions).
- `rings` → `[{ rangeMi, radiusM, label }]` (25 … 150 mi).

Functions (all pure in `t` = sim seconds):

| call | returns |
|---|---|
| `contactAt(t)` | the echo as Opana held it, or `null` before 07:02 and after 07:39: `{ t, clock, rangeMi, rangeM, bearingDeg, pos, speedMph, strength 0..1, widthMi, aircraft, altitudeM (assumed), detected, lost, extrapolated, inClutter }` |
| `getPlots(t, { track }?)` | the marks made up to `t`, oldest first (HUD minimap / plotting board) |
| `plotPosition(i, out?)` | world position of plot `i` |
| `antennaAzimuth(t, id = 'opana')` | where a station's array points, degrees true |
| `stationsOnAir(t)` | ids of the stations radiating |
| `eventAt(t, holdS = 40)` | the event to caption now, or `null` |
| `scopeState(t)` | `{ onAir, azimuthDeg, mode: 'off'|'search'|'hold'|'lost', echoes: [{ id, rangeMi, amp, drive, depthMi }], dialMi, hairlineMi, lastPlot }` |
| `compareWithPlan(plan = app.plan)` | residuals between the 1941 log and the simulated first wave (below), or `null` |
| `setOverlay({ rings, lobe, plots, bearing, labels, opacity })` | each of the first four: boolean or opacity 0..1. `labels` (default `true`): the system draws its own ring / plot labels in `app.hud`; pass `false` and use `getLabels(t)` to draw them in the HUD's own style. Returns the flags. All off by default. |
| `getLabels(t)` | `[{ kind: 'ring'|'plot', text, pos, t?, doubtful? }]` |
| `setScope({ visible, x, y, size, board, anchor, opacity })` | A-scope inset. `x`, `y`: top-left corner, CSS px (values ≤ 1 are fractions of the viewport width / height); `size`: panel width in px (≤ 1: fraction of the viewport height); `board: true` adds the plotting sheet to the right (total width 2.06 × size, height 1.24 × size); `anchor`: `'tl'` (default) `'tr'` `'bl'` `'br'` `'c'`. Hidden by default; no DOM exists until first shown and nothing is drawn while hidden. |
| `operatorPosts(t)` | where Lockard and Elliott are: `[{ id, name, pos, headingDeg, pose: 'sit_scope'|'sit_plot'|'phone'|'stand'|'away', inside }]` — hook for the people system |

More in `system.logic` (the object from `createRadarLogic(app, data)`): `trackAt(t)` (model track from 8 min before detection to 07:45, flagged `detected` / `lost` / `extrapolated`), `scoutAt(t)`, `echoesAt(t)` (everything physically returning an echo, with antenna pattern applied), `antennaState(t, id)`, `isOnAir(id, t)`, `clutterAt(rangeMi, azDeg)`, `ringPoints(rangeMi, n)`, `ringLabels(bearingDeg)`, `radarHorizonM(targetAltM)`, `minDetectableAltM(rangeM)`, `planContactAt(t, plan)`, `residualAt(t, plan)`, `leadGroupId(plan)`, `eventsBetween(t0, t1)`, `times` (`firstDetection`, `lost`, `shutdown`, …), `track` (`fix`, `courseDeg`, `cpaM`).

URL conveniences (dev / explore): `?radar=all` or `?radar=rings,plots,…`, `?scope=1`, `?scope=board`.

### Entities registered

`opana_radar`, `kawailoa_radar`, `kaaawa_radar`, `koko_head_radar`, `fort_shafter_radar`, `waianae_radar`, `info_center` (kind `place`, side `us`; `info.isOnAir(t)`, `info.antennaAzimuth(t)` on the stations) and `opana_contact` (kind `group`, side `jp`: the echo on the sea surface as plotted, active 07:02–07:39 — for framing and labels).

bt5: `opana_van` (kind `place`: the K-30 van's open rear doorway, 1.5 m above its floor; `info.vanHeadingDeg` 62, `info.doorFacingDeg` 242, `info.centre`) and `opana_operators` (kind `group`: midpoint of Lockard's and Elliott's heads from `operatorPosts(t)`, active until they leave about 07:45) - registry anchors the director can `lookAtEntity` / follow. A camera on the door side, e.g. `lookAtEntity('opana_operators', { dist: 10, az: 240, el: 7, fov: 42 })`, looks through the open rear door at the men. `operatorPosts(t)` is now computed from the site's position and heading only (`_siteToGlobal`: no matrixWorld, no floating origin).

### Comparison with the simulated first wave

`compareWithPlan()` → `{ rows: [{ id, clock, recordedMi, modelBearingDeg, planMi, planBearingDeg, dRangeMi, dBearingDeg, dPosKm, groupId, count, centroidRangeMi, centroidBearingDeg, used }], rmsRangeMi, rmsBearingDeg, maxAbsRangeMi, n }`.
The plan side is the centroid of the **leading group** of `plan.flights` with `side === 'jp'` and `wave === 1` (ids `w1_…` also accepted), found by `data.track.leadGroupHint` (default regex `fuchida|level_akagi|akagi_level|…` on id / name / unit / group) or, failing that, the group nearest Opana at 07:02; the whole-formation centroid is given alongside. `d…` = plan minus log. The doubtful 07:06 plot is listed but not in the rms. `tools/rad-check.mjs` prints the table (with a stand-in built from `research/wave1.json` when no plan can be built in node: rms 2.0 mi / 0.2°, worst −4.3 mi at 07:39, where wave1.json deliberately puts the deployment point 3 nm south of the radar plot).

## Data model and what the functions compute

- **World positions of plots**: range × 1609.344 m along the bearing from the Opana site, in the world plane (y = 0). They agree with the research's great-circle latitudes / longitudes to 0.2–0.9 km.
- **Range between plots**: monotone cubic through the plots marked `fit: true` (07:02 132 mi, 07:15 92, 07:25 62, 07:30 47, 07:39 22). Ground speed comes out at 165–185 mph. The 07:06 / 113-mile plot is kept as a (dimmer) mark but not fitted; the fit reads 113 mi at 07:08:10.
- **Bearing**: only 07:02 (003°) is recorded. Later bearings come from the research's straight track (course 182.3° true from the 07:02 fix): 3.3° at 07:15 … 6.5° at 07:39.
- **Echo strength**: voltage ∝ √N / R², soft-limited (`1 − e^−x`), x = 1.2 for 183 aircraft at 132 mi; a single floatplane at 135 mi gives 0.08 — just above the grass. Rises out of the noise between 140 and 131 mi.
- **Antenna** (`data.antennaBehaviour`): sector search across the seaward arc at the 1 rpm slewing rate, steadied (with a degree or two of hunting) on the scout 06:44–06:52 and on the first wave from 07:01:56; a slow search around the last bearing after 07:39; stopped at 07:42. Off the air the array stands still; each later operating period starts from where it stopped.
- **Radar horizon**: 4/3-earth, `d = 4.124 km (√h₁ + √h₂)`; from Opana (array centre 173 m) a target at 3000 m is above the horizon to 174 mi, so the formation (2800–4300 m) was power-limited, not horizon-limited; at 132 mi it had to be above 1.5 km.
- **Scope**: trace 0–150 mi; main bang, permanent echoes to about 20–22 mi (a fixed pattern that changes with azimuth, stronger looking inland), pips with a ragged, fluttering top, grass. The hairline and the range dial follow the pip being tracked (dial 132 at 07:02, 92 at 07:15, 22 at 07:39). Pips show only while the beam is on the bearing.

## Rendering notes / tunables

- **LOD** by camera distance scaled with the lens (`LOD_NEAR 150`, `LOD_MID 1500`, `LOD_FAR 9000` m at 35° fov, in `index.js`): hero (Opana only, 34 k triangles incl. interior of the van), mid (10 k), far silhouette (1 k), then culled. The other stations use mid / far.
- **Draw calls**: Opana close-up 3 (static set, rotating antenna, ground pad) + overlay 3 (lines, marks, lobe) = 6; each other station in range adds 2; shadows add one depth pass per shadow-casting mesh.
- **Material**: one `MeshStandardMaterial` for all equipment (`kit.js`): vertex colour + per-vertex roughness / metalness / emissive / dust (`aSurf`), procedural weathering in object space. `uGlow` lights the van's lamp and the tube before sunrise (driven by `env.dayFactor` and by whether the set is manned).
- **Overlay depth**: shaders write the logarithmic depth biased toward the camera by `max((uPull + footprint) × dist / cameraHeight, 6e-4 × dist)` (`uPull` 4.5 m ≈ largest wave amplitude). Lines therefore never z-fight the sea and still vanish behind land. Fades: within 30–320 m of the lens, and with grazing angle (`dist / cameraHeight`: rings gone above about 420, track / bearing above 3000–6000), so from ground level only the lobe and the bearing line remain, from altitude everything.
- **Overlay colours**: chart ink `(0.86, 0.82, 0.68)` for rings / north line / stations, pale phosphor `(0.80, 0.97, 0.80)` for plots, track, bearing, echo. Normal blending, values < 1 (no bloom).
- **Scope**: `NOISE_HZ` 18 trace frames per sim second, two frames of afterglow; redraws only when the trace frame changes.
- Site layout: `LAYOUT` in `site.js` (site-local metres, −Z = `layoutHeadingDeg` of the station in `data/radar.json`). The K-30's
  open rear door faces the tent (van heading 54° site-local = 062° true at Opana; sa3: it was 96°, the doorway 42° away from
  the tent): from the film's Opana cameras (op_operators az 216-236°, op_echo 196-214°) one looks into the lit van at the
  scope and the two operators. Film editors: op_operators (--doc 438) now has the men in view through the doorway.

## Performance (measured headless, software GL, 960×540)

See the system report for current numbers; typical: init 230–300 ms, `update` 0.1–0.3 ms with overlays on, scope redraw 0.3–0.5 ms on the frames it redraws (18 Hz of sim time), 6 draw calls for site + overlays (shadows off on the `low` tier).

## Limitations

- The ground pad and every vehicle sit on `app.height.at()`. If the terrain system's near-field mesh deviates from it by more than a few centimetres the wheels will float or sink; the clearing should also be kept free of trees by the terrain / installations systems (45 m around `opana_radar`).
- The world is a flat tangent plane: the rings are drawn at true range on that plane; from ground level they compress into the horizon (a real 150-mile ring is below it).
- No breakfast truck, no generator exhaust, no people of our own: the two operators come from the people system through `operatorPosts(t)` (see below).
- Label de-clutter is a simple greedy overlap test.
- With a 16-bit depth buffer the overlay's depth bias (0.06 % of the distance) is at the limit; all tested configurations had 24 bits.

## People hook

At init, if `app.getSystem('people')` exists and has `addGroup`, the system registers one group `opana_operators` (2 men, anchored at `opana_radar`, with a `posts(t)` callback = `operatorPosts(t)`). Otherwise nothing is drawn and the people system (or a vignette) can call `app.getSystem('radar').operatorPosts(t)` itself: seats at the oscilloscope and the plotting table inside the K-30 van, who is on the telephone when (Elliott 07:06–07:10, Lockard about 07:20), both gone three minutes after shut-down.

## Reconstruction notes (what is not in the record)

1. **Site layout at Opana.** Documented: an SCR-270-B (antenna trailer, operating truck, power truck — "two trucks and a trailer") on the hilltop at 532 ft. Invented: which vehicle stood where, their headings, the tent, drums, crates, telephone on a crate, pole line for the transmission line and field wire, wheel ruts, the size of the bare clearing. The set is placed 51 m from the NHL coordinate (its stated ±150 m) on the flat crown inside the 160 m contour, antenna toward the sea.
2. **Vehicles.** The K-30 / K-31 are modelled as coach-built van bodies on a 1½-ton 4×2 conventional-cab chassis of the period; the exact chassis make, the body details and the interior arrangement (transmitter cabinet, receiver bench, oscilloscope, plotting table) are generic, not from drawings. The K-22 trailer (flat bed, four outriggers with screw jacks, slewing pedestal) likewise.
3. **Antenna.** 36 dipoles 4 × 9, 16.8 m overall and the array size (6.0 × 12.5 m, itself the research's estimate) are from the research; the lattice mast section, cross-arms, stays, feeder harness and the quarter-wave reflector rods are a plausible construction, not a copy of the drawings.
4. **Antenna motion** — see above: sector search instead of continuous rotation is a choice (`data.antennaBehaviour.search.note`); the moments it steadies are tied to the logged plots.
5. **Scout echo.** Only 06:45 (130–135 mi, "north") is recorded. 06:48 and 06:51 are filled in at 150 mph, azimuth 000 assumed, and the echo is dropped after 06:52. (`research/kido_butai.json` dead-reckons Chikuma's floatplane far closer at that time; the radar log is followed.)
6. **Bearings after 07:02** and the whole track after 07:39 are model output.
7. **Fringe of detection.** The first-wave echo is made to rise out of the noise between 140 and 131 miles so that nothing is on the trace at 06:55 and a full pip stands at 07:02, as the record has it; physically the set's 150-mile time base would have shown it a few minutes earlier had anyone been looking at the right moment.
8. **Operating periods** after the attack began (Opana from 09:00, the others from 08:30) are approximate. Fort Shafter's set is shown dark.
9. **Other stations and the Information Center** stand at the research's place-name estimates (±1–3 km), nudged at run time to the nearest dry, level ground; their layout headings (the "seaward" side) are chosen by eye.
10. **Operators' movements** inside the van (who sits where when) follow the testimony only loosely.
11. **Scope graticule.** The mile scale engraved under the trace is a legibility aid; the real set read range off a mechanical dial with a hairline, which is also shown.

## Round 5 fixes (fb5)

- `operatorPosts(t)`: a post may carry `seat` (the seat point) besides `pos`. While Lockard stands beside Elliott (07:00 - 07:02:40,
  pose `stand`) `pos` is `site.posts.plotterStand` - the van floor in the aisle in front of the plotter's stool - instead of the stool
  top (he stood 0.55 m up with his head through the roof). The `opana_operators` anchor still uses the seats (`seat || pos`), so the
  director's framing of op_operators does not move. New site post: `posts.plotterStand`.
- `scopeState(t)`: `dialMi` reads the pip the operator follows (`Math.round(contact.rangeMi)`; the scout track keeps the hairline),
  so the dial shows 132 while n_031 says "132 miles"; new optional `readoutAzDeg` = the plotted bearing (003) while the antenna is
  held on the first-wave pip - the hunting moves only the trace. scope.js prints `readoutAzDeg` when present.
- Plot / ring labels (`overlay.drawLabels(list, clip)`): clipped to the picture inside the director's letterbox (same matte
  formula as the HUD, `ui/layout.js matteBarPx`) and kept off the HUD clock and the entity-label boxes (`.ph-clock.ph-on`,
  visible `.ph-label-text`), which are pre-seeded into the de-clutter; labels that would fall outside or on them are dropped.
  `tools/fb5-radar.mjs` prints the read-outs over the op_echo line.

## Round 6 fixes (fw6)

- **The lost echo (g2-12, op_lost).** After the loss (07:39:00, `data/radar.json` `track.lost`; the comment in `index.js` that says 07:39:10 is
  out of date) the echo's glow fades in `LOST_FADE` = 6 s (was 20 s) and the
  last first-wave plot reads '07:39 · 22 MI · LOST', dimmed to `LOST_DIM` = 0.5 over 3 s.
- **Renderer-free van anchors.** New module `anchors.js` (three + site.js only): `siteToGlobal`, `operatorPostsAt(site, times, t)`,
  `vanAnchorEntities(getSite, times)`, `buildOpanaPosts(app, logic, spec)`. `logic.registerEntities(registry, { vanAnchors })`
  now also registers `opana_van` / `opana_operators` from a node build of the Opana site (127 ms) unless `vanAnchors: false`;
  the browser system passes false and registers the same entities from its own site build (same functions; the van door
  is at (-5147.44, 162.94, -35493.10) in both). `operatorPosts(t)` and `_siteToGlobal` delegate to anchors.js. Probe: tools/fw6-radar.mjs.
