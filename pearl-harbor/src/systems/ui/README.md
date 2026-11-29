# Interface: title screen, documentary player, explore mode

Two systems live in this directory: `controls` (update order 5, the explore-mode camera) and `hud`
(order 80, everything drawn in DOM over the picture). Styles: `css/hud.css`. The static loading screen is
`index.html` + `css/app.css`. All of it is DOM / CSS / 2D canvas: no draw calls, no triangles, no textures.

| file | what |
|---|---|
| `hud.js` | the `hud` system: wiring, keyboard, public API, per-frame update |
| `controls.js` | the `controls` system: orbit / follow / fly camera, pointer, touch, wheel, keyboard, gamepad |
| `dochud.js` | documentary overlay: chapter title cards, lower third (place + time), subtitles, clock, fallback letterbox / fade |
| `bars.js` | `Scrubber`, the documentary `Transport` bar, the explore `ExploreBar` (timeline, rates, label classes) |
| `panels.js` | `GotoPanel` (index of everything), `InfoCard` (entity panel with key moments), `ChapterMenu` |
| `overlays.js` | `Opening` (title screen), `EndCard`, `About` (record and reconstruction), `Help`, `Toast` |
| `labels.js` | entity labels: priority model, declutter, pooled DOM |
| `minimap.js` | chart of Oahu with live positions; corner inset and expanded chart |
| `chart.js` | renderer-free chart helpers: decoding `data/coast1941.json`, point-in-coast, raster sampler, `placeRank` / `isAutoName` |
| `layout.js` | renderer-free film layout: `uiEm`, `shapeOf`, `matteRatio`, `matteBarPx`, `furnitureInBars`, `letterboxPx`, `lowerThirdPx`, `subtitleBudget`, `chunkNarration`, `filmLayout`, `cardFit`, `chapterKeyIndex`, `isPortraitPhone` (asserted by `tools/mu2-check.mjs`, `tools/su3-check.mjs`) |
| `ticker.js` | "what is happening now" line; loader of `research/chronology.json` (`record`) |
| `describe.js` | entities -> words: label lines, status lines, fact rows, key moments, vignette records |
| `titles.js` | **editorial**: human titles for the 88 vignettes, `displayName()`, id -> title fallback, removal of Allied reporting names |
| `constants.js` | **editorial / historical constants**: wording of the title screen and end card, timeline moments, famous viewpoints, place ranks, label model, chart inks, type tables |
| `state.js` | shared `ui` state, persisted `Settings`, the frame-exact `Projector`, `pickEntity` |
| `dom.js` | tiny DOM toolkit and the icon set |

## URL parameters

| | |
|---|---|
| `ui=0` or `hud=0` | start with the whole interface hidden: a completely clean frame (also hides DOM other systems put into `#hud`). `H` brings it back. |
| `dev=1` | allows dev banners of other systems (the director's panel); they are hidden otherwise, and placed top-centre so they never cover the clock. |
| `q=low\|medium\|high\|ultra` | the quality selector of the title screen reloads with this parameter (and remembers it in `localStorage`). |

Core's own parameters (`t`, `doc`, `cam`, `look`, `sys`, `manual`, ...) are listed in `src/main.js`. With `manual=1`
(the screenshot tool) the interface runs in *instant* mode: no fades, labels settle in one frame.

## The three screens

### 1. Loading and title screen
`index.html` shows date, title, the one-line statement of what this is, a progress bar, the stage in words
("The battle plan", "Harbor and airfields" ...) and a list of the stages done. `src/main.js` writes
`Loading <system id>…` into `#loader-text` and the bar width from core's `progress` events; a small inline script
translates the ids. The same script tests for **WebGL 2** before the engine starts and replaces the progress bar by
a plain message (and a reload button) when it is missing, when a module fails to load, or when boot reports failure.

A system id the stage table does not know is shown as words generated from the id (`human()`: `tide_gauges` -> "Tide gauges").

When core emits `boot-complete` the HUD shows `Opening` - same layout, same metrics, so the loader cross-fades
into it. Buttons **Watch the documentary** (with its running time) and **Explore the morning**; quality selector,
sound / narration voice / subtitle switches; keyboard hints (touch hints on touch devices). Either button emits
`begin { mode }` from inside the click handler - the user gesture the audio system needs for `start()`.
Behind the card the controls system slowly orbits the establishing view (`OPENING.exploreView`).
Keyboard on the title screen: the film button has the focus; Left / Up -> film, Right / Down -> explore, Enter / Space starts
the focused one, `E` explores, `I` opens the record sheet (focus returns to the film button when it closes). The running time
reads "24 minutes · 12 chapters" from `director.duration` / `chapters`. On a portrait phone (`ph-portrait`: narrower than
560 px and taller than 1.2 x wide) a "Turn your phone sideways" note sits above the title; the film still plays in portrait
(clock, lower third, subtitles go into the black above and below the picture band).

**Record and reconstruction** (`About`, key `I`): the statement the film closes on, the three grades the info panels use
(documented / reconstructed / interpolated), the toll as `research/chronology.json` gives it (2,403 killed, 1,178 wounded,
29 Japanese aircraft lost ...) and the principal sources with a link to `docs/SOURCES.md`. Reachable from the title screen,
the help sheet, every info panel, the explore bar and the end card.

### 2. Documentary player (mode `doc`)
Renders `director.state`:
- **lower third**: place (serif) and time / sub (tracked small caps), lower-left, from `state.caption`;
- **title cards** from `state.title`; the **clock** (`state.clockVisible`, Tokyo line with `state.tokyoClock`);
- **subtitles** for `state.narration` - always available (`C`), chunked to two lines and timed across the line's window, whether the audio system speaks, plays a recording, or is silent;
- **labels** for `state.labels` (ids, or `{ id, text, sub }`);
- **transport**: play / pause, -10 s / +10 s, scrubber with chapter ticks and a hover tooltip (chapter, time), running time, current chapter (click: chapter menu), speed 0.5x / 1x / 2x, subtitles, narration voice, sound, labels, map, **Chapters**, **Explore from here**, help, fullscreen. It hides after 3.2 s without input while the film plays (the cursor too) and returns on any pointer or key activity; a click on the picture plays / pauses;
- **chapter menu** (`G` or the button): number, kicker, title, sub, start time, length; the current chapter is marked; keys `1`-`9`, `0`, `-`, `=` jump to chapters 1-12 (each lands on the chapter's first shot), `N` / `P` (or Page Down / Up) next / previous (previous first returns to the start of the running chapter when it began more than 3 s ago);
- **Explore from here**: `app.setMode('explore')` at the current sim time and camera - nothing moves; **Return to documentary** resumes where the film was left;
- **end card** when `state.ended`, i.e. only after the script's own closing shots (`end_note`, `end_sources`, `end_card`) have run out: it repeats none of their words or figures and only offers **Watch again** (focused; Enter) / **Explore the morning**, the chapter menu and the record sheet;
- **film furniture layout** (`layout.js`, `--ph-subs-b`, `--ph-subs-lift`, `--ph-subs-band`, `--ph-card-shift`): the subtitle band sits on the letterbox bar, or above the transport bar while that is up (paused / pointer active); the lower third sits above the band; a title card is centred in what remains. Subtitles are at most two lines (character budget from the viewport, font >= 13 px at 844 x 390) and never cover the lower third, clock or labels (they are keep-out boxes for the label declutter). While a card whose text would not fit above the band is up (`end_note`, `end_sources` on small screens), the subtitles are hidden (`cardFit().hideSubs`) - the card carries the words. Swaps snap without a cross-fade when sim time jumps (seek, cut).
- **no voice, still words**: when no narration voice can sound (no audio system, or neither recordings nor speech synthesis once audio has started) subtitles show even if switched off. The film never waits for audio: `begin` is emitted inside the gesture and listener errors cannot stop it.

Letterbox and fades are drawn by the post system. The HUD reads `state.letterbox` and computes the bars with post's own matte
formula (`layout.js matteRatio / matteBarPx`: picture ratio `mix(0.8, 2.39, smoothstep(0.6, 1.2, aspect))` - 2.39:1 on every
landscape screen, easing to 4:5 on a portrait one; keep the two identical). Where the bars are thin (16:9 and wider) clock,
lower third and subtitles sit inside the picture just above / below them (`--ph-lbx` = the bar). On tall screens
(`furnitureInBars`: aspect under 1.2, or full bars over 16 % of the height - portrait phones and tablets, 4:3, 5:4, 16:10)
`letterboxPx` is 0, the clock sits at the top of the screen in the top bar, and `filmLayout` centres the subtitle band plus the
lower third above it in the bottom bar (`lowerThirdPx` estimates the lower third from the CSS). Round 4 (was: bars from 2.39:1
everywhere, so on a 390 x 844 phone the lower third stood over the bottom of post's 4:5 picture): at 390 x 844 the bar is 178 px
and the lower third tops out at 142 px; at 768 x 1024 the bar is 146 px, lower third top 131 px; 1280 x 720 and 1920 x 1080 are
unchanged (subtitles 104 / 152 px above the bottom edge, as before). A shot with letterbox < 1 or a raised transport bar can still
put the band over the picture.

### 3. Explore mode
- **Camera** (`controls.js`): drag = orbit, wheel / pinch = dolly (3 m - 150 km, exponential), right-drag or two fingers = slide the focus, `W A S D` / up / down = fly, `Q` / `E` down / up, Shift fast, `Z` / `X` lens, double-click = fly to (and follow aircraft), `V` chase frame while following. Fly speed = `max(6, max(distance to focus, 1.5 x height above ground) x 0.85)` m/s: metres per second on a pier, kilometres per second over the island. The camera is kept 2 m above terrain and sea and the focus point rides on the terrain, so it cannot pass through either. Optional gamepad (standard mapping): left stick fly, right stick look, triggers down / up, bumpers closer / farther; polled only after a `gamepadconnected` event.
- **Timeline** 03:30 - 10:30 with a histogram of `plan.impacts`, major explosions in brass, six labelled moments that seek (their times come from the plan when it has the event), hour ticks, time rates 1x / 5x / 30x / 120x.
- **Ticker** - "what is happening now": the latest entry at or before the clock from `research/chronology.json` (171 entries on 7 December), `plan.wave1.timeline` and `ships.hits` (hits on one ship within 20 s read as one line). Since round 4 every hit record is read
through `describe.planHit(app, h)`: where the battle plan has an impact of the record's id, its time and kind win (seven records
re-timed by the battle round, e.g. hit_california_3 08:25:08 -> 08:59:50), `'ramming'` reads "USS Monaghan rams the midget
submarine." and a record whose plan impact lands on another entity is the ship's own fire ("USS Curtiss hits Type A midget
submarine (I-22) with gunfire.", 08:40:18). Click: fly to where it happens. Above 8x only chronology-grade entries are shown. A pure function of sim time.
- **Labels** - see the model below. The label button opens the class switches: all / ships / aircraft / places / people and moments.
- **Selection**: click or tap any entity (nearest projected disc, places last) -> **info panel**: kind, name, class / unit, what it is doing *now* (heading, speed, list, phase, load ...), **key moments** as buttons that seek and re-frame (ships: hits by kind from `ships.hits`, getting under way, capsizing, settling; aircraft and air units: take-off, each ordnance release with target and result, fate; vignettes: begins / best seen / ends with the people system's camera hint; places: their entries in the chronology), a **provenance line** ("Documented position", "Documented ship, reconstructed track", "Reconstructed path", "From the record, staged" ...) with the research confidence and basis and a link to the record sheet (`describe.provenance()`), then the researched record (`entity.info`; ships lead with their 1941 berth, e.g. "F-7 (inboard)"; for vignettes the full record of `data/vignettes.json`: when, where, who, what the record says, outcome, decoration, confidence, staging, source), position. Buttons: Focus, Follow, Chase.
- **Go to** (`G`): famous viewpoints, follow an attack (first torpedo / dive / level bombing runs from `plan.ordnance`), U.S. and Japanese ships by type, airfields, places, air units, **People and moments** (the vignettes in the order of the morning), with a search field.
- **Minimap** (`M`: off -> inset -> expanded -> off): relief from the elevation rasters and the **1941 coast** as vectors from `data/coast1941.json` (baked by `tools/map-oahu.mjs` from the corrected height field the 3D world uses: no Missouri pier, no post-war fill; the chart falls back to the raster mask until it loads), place names drawn above the ship and aircraft marks, 1941 names by rank, ships to scale when large enough (hollow outline = capsized or on the bottom), one chevron per air unit, Opana's sweep, range ring and logged plots (`radar.getMinimap`), the camera wedge, the selection ring. Four scales chosen from the camera position (North of Oahu / Oahu / Pearl Harbor / Ford Island - Navy Yard, the last one where berths are readable) or with - / +. The expanded chart ends above the explore bar's event tags / the transport bar (measured heights). Click: fly there.
- **Famous viewpoints**: keys `1`-`9` (`BOOKMARKS` in `constants.js`); with Shift the clock also jumps to the viewpoint's moment.

## Keyboard

| key | film | exploring |
|---|---|---|
| Space | play / pause | run / pause time |
| Left / Right | -10 s / +10 s (Shift: 1 min) | -1 min / +1 min (Shift: 10 min) |
| `[` `]` | slower / faster (0.5x 1x 2x) | slower / faster (1x 5x 30x 120x) |
| `1`-`9`, `0`, `-`, `=` | chapters 1-12 | `1`-`9` famous viewpoints (Shift: at their moment) |
| `N` `P` (Page Down / Up) | next / previous chapter | - |
| `I` | record and reconstruction sheet | same |
| `G` | chapter menu | Go-to index |
| `M` | map inset on / off | map: off -> inset -> expanded |
| `L` `C` `F` | labels, subtitles, fullscreen | same |
| `H` | hide / show the whole interface | same |
| `?` `Esc` | help; close panel / selection | same |
| `W A S D`, Up / Down, `Q` `E`, Shift, `Z` `X`, `V` | - | camera (above) |

Touch: one finger orbits, two fingers slide and pinch, tap selects; a tap brings a hidden interface back.

## Label model (explore mode)

Tunables: `LABELS`, `PLACES` in `constants.js`. A label needs all of:
1. **its class switched on** (ships / aircraft / places / people);
2. **its own visibility rule** (each fades across its threshold, nothing pops):
   - *ships* by projected size: carriers and battleships from 6 px of radius (about 11 km at a 35 deg lens on a 720 px frame), cruisers 11 px, destroyers and submarines 20 px, auxiliaries and yard craft 24 px;
   - *places* by rank and by `reach` = the distance from the camera to what it looks at: rank 1 within `3.2 x reach` (at least 2.5 km), rank 2 within `1.6 x reach` (1.5 km), rank 3 within `0.55 x reach` (0.5 km), rank 4 (survey reference points) never. So from 900 m over Battleship Row you get Ford Island, Battleship Row, the Navy Yard - not Wheeler Field on the horizon;
   - *vignettes* only within 3 x their own camera-hint distance (`camera.dist` of the people system, 60 m when it has none; never less than 120 m), i.e. roughly when the figures are recognisable;
   - *air units*: one label per unit (on its leader) between 0.8 and 30 km; *individual aircraft* only inside 700 m or once they span 16 px;
3. **a place among the best** `max` = 12 (one per 62,000 px2 on smaller screens, at least 5) by priority (carriers 90, battleships 86, vignettes in range 76, major places 72, cruisers 60, aircraft close up 52-58, minor places 50, air units 42, destroyers 34, auxiliaries 26), size on screen and closeness to the centre, with a quota per class (ships 8, places 4, aircraft 5, people 3) and a bonus for labels already shown (no flicker);
4. **no collision**: four stacking levels on either side of the anchor with hysteresis, otherwise suppressed until free.

Always shown: documentary labels, the selection, the followed entity. The secondary line (class, unit) appears
for the selection, for air units, and once an entity spans 170 px (a real close-up). Names never show ids or Allied reporting names
(`titles.js`).

## Stateless interface

What the interface shows is a function of sim time, camera, viewport and settings, whatever happened before:
- `hud.update` treats `app.time.jumped` (seek, cut, chapter jump) or a mode change as a **snap**: `labels.reset()` forgets every
  label record, the next pass scans the whole registry at once (a *pure* pass: no stickiness bonus, no second-line hysteresis,
  stacking slots assigned from scratch in priority order) and shows the result without fades; the chart redraws at once and
  takes its automatic scale without the half-second delay; caption / card swaps replace their content without a cross-fade.
- While time runs or the camera moves, hysteresis keeps labels from flickering; as soon as the view stands still one pure pass
  replaces that state, so a paused frame never depends on how it was reached. Capture frames (`manual=1`) are always pure.
- The chart's cached layer of moored ships is drawn for the start of the current 30 s bucket.
`node tools/mu2-ui.mjs seek` proves it: the same sim time and camera reached three times (after other times, views and 2.5 s
of 30x time-lapse in between) give identical labels (ids, text, slots, opacity), chart pixels, ticker and clock, in capture
frames and in the real animation loop. (The fx report's differing label at 08:06:10 does not reproduce in this test; the likely cause was the stickiness bonus and slot hysteresis carried over from earlier frames, which a seek now clears.)

## Public API

```js
const hud = app.getSystem('hud');
hud.settings.get(k) / set(k, v) / toggle(k)      // sound voice subtitles labels map quality lblShips lblAircraft lblPlaces lblPeople (persisted)
hud.select(id | null); hud.selectedId
hud.begin('doc' | 'explore'); hud.showOpening(); hud.replay()
hud.exploreFromHere(); hud.returnToDocumentary()
hud.goTo({ id, seek?, follow?, view?: { dist, az, el, fov }, window? })
hud.goBookmark(i, withTime); hud.skip(seconds); hud.stepRate(+1 | -1)
hud.toggleMap(); hud.cycleMap(); hud.map.setBig(bool)
hud.togglePanel('goto' | 'chapters' | 'labels', on?); hud.toggleHelp(on?); hud.toggleAbout(on?); hud.toggleFullscreen()
hud.goChapter(i) / hud.goChapter(0, +1 | -1)     // film: chapter i (0-based) or next / previous; returns { ...chapter, index } | null
hud.map.setCoast(json)                           // data/coast1941.json (loaded by the HUD at init; optional)
hud.setHidden(bool); hud.wake(); hud.idle(); hud.toast(text, seconds)

const controls = app.getSystem('controls');
controls.focus(idOrPoint, { dist, az, el, fov, follow, immediate, duration })
controls.follow(id | null, { frame: 'heading' | 'world' }); controls.setFollowFrame(frame)
controls.getState(); controls.setState(state, { immediate }); controls.followId; controls.busy; controls.tune
```

Events emitted: `begin { mode }`, `settings { sound, voice, subtitles, labels, map, labelClasses }`, `select { id }` (hud);
`camera-user { source }`, `camera-follow { id, frame }`, `view-click { x, y, pointerType }`, `view-pick { id, x, y }` (controls).
Consumed: `boot-complete`, `ready`, `mode`, `view-click`, `view-pick`.

What the HUD reads from other systems, all optional: `director` (`state`, `chapters`, `duration`), `app.plan`
(`impacts`, `flights`, `flightById`, `ordnance`, `ordnanceById`, `wave1.timeline`), `ships.hits`,
`people.getVignette(id)`, `radar.getMinimap(t)`, `app.height.raster()`, `post` (presence only), `research/chronology.json`.

### Round 6 additions (fd6)

- Documentary labels take per-label options from the director (`state.labelOpts`, passed to `Labels.update` as
  `docLabelOpts`): `pin` (a ship's model-frame point through `localToWorld`, otherwise a world-axes offset from the entity's
  position) replaces the automatic ship anchor; `text` / `sub` replace the name lines. Entries of `docLabels` may also be such
  objects themselves (as before).
- `layout.js keepDesignations(text)`: a hyphen between a letter or digit and a digit gets a U+2060 word joiner after it, so
  'P-40', 'B-17', 'SBD-3', 'YNg-17' never break across subtitle lines ('two P-' / '40 fighters'). Applied to subtitles, the
  lower third and title cards (display only; lines.json is untouched). The word joiner keeps the face's own hyphen glyph.

## Performance

Budget: HUD update <= 0.8 ms per frame at 60 fps. Measured in headless Chromium (software GL on a shared 4-core
machine at load 13 - 16; JS cost is what counts here), full application, 736 registered entities (152 ships, 413
aircraft, 127 groups, 44 places), `stats.system.hud`. "Instant" is the screenshot tool (`manual=1`); "real time" is
600 - 1200 consecutive updates at 1/60 s with the clock running and the camera gliding.

| | before this round | now |
|---|---|---|
| instant, 1280 x 720 low, 07:58 over Battleship Row | 7.7 ms in the frame, 2.4 ms mean of 20 updates | 0.2 - 0.6 ms (2.7 ms on the very first frame of a session: chart and label caches are built) |
| instant, 09:05 | not measured | 0.1 - 0.3 ms |
| real time, 1280 x 720 low, 07:58 | not measured | mean 0.43 - 0.44, median 0.1 - 0.2, p95 0.6 - 0.9, p99 4.0 - 5.7 ms |
| real time, 1280 x 720 low, 09:05 | not measured | mean 0.25 (0.71 in a run with one 274 ms stall; 0.09 without the top 1 %), median 0.1, p95 0.3 - 0.7, p99 1.1 - 3.8 ms |
| real time, 1280 x 720 high, 07:58 / 09:05 | not measured | mean 0.79 (one 106 ms stall included) / 0.28, median 0.2 / 0.1, p95 1.9 / 0.5 ms |
| real time, 1920 x 1080 medium, 07:45 | not measured | mean 0.62, median 0.2, p95 3.1 ms - measured before the radar range ring was culled and the chart went to 5 Hz |
| `ui=0` | interface not hidden | 0.1 ms |
| draw calls / triangles added by the interface | 0 / 0 | 0 / 0 |

The p95 is the chart redraw (5 - 10 Hz). The p99 values and the isolated stalls (10 - 274 ms) could not be attributed:
the machine was rendering for other tasks during every measurement, and the browser's garbage collector is a candidate.
The quality tier does not change what the interface does; differences between tiers above are measurement noise.

How it stays cheap:
- **Labels**: the registry is scanned in slices of 96 entities per frame (a full pass in 8 frames); nothing is scanned
  while sim time, camera and switches are unchanged since the last finished pass; per frame only the <= 12 - 28 active
  labels are projected. DOM nodes are pooled and written with `transform` / `opacity` only, and only when the value changed;
  text widths come from a 2D canvas (`measureText`), never from layout.
- **Minimap**: static chart cached per scale and size; moored ships cached in a layer rebuilt every 30 sim-seconds;
  live layer (ships that can move, 39 air units instead of 413 aircraft, radar, camera wedge) redrawn at 5 Hz (10 Hz
  while the camera turns or time runs faster than 5x) and not at all while nothing moved. The radar range ring is
  drawn only where it crosses the chart.
- **Ticker** 5 Hz, binary search. **Info panel** live block 4 Hz; key moments computed once per selection
  (a 30 s scan of a ship's morning: about 900 `state()` calls, 1 - 2 ms once).
- Bars: one `transform` per frame for the scrubber; the impact histogram is drawn once per plan / width.
- With `ui=0` the update returns after two class checks.

## Testing

```
node tools/shot.mjs --query "script=demo&diroverlay=0" --t 07:58 --look arizona,900,160,12 --w 1280 --h 720 --out explore.png
node tools/shot.mjs --query "script=demo&diroverlay=0" --doc 13 --out doc.png --eval "app.getSystem('hud').idle()"
node tools/shot.mjs ... --eval "app.getSystem('hud').showOpening()"                      # title screen
node tools/shot.mjs ... --doc 40 --eval "app.getSystem('hud').togglePanel('chapters', true)"
node tools/shot.mjs ... --t 08:07 --eval "app.getSystem('hud').select('arizona')"         # info panel
node tools/shot.mjs ... --eval "app.getSystem('hud').map.setBig(true)"                    # expanded chart
node tools/shot.mjs --sys hud,controls --scene dev/scenes/ui_demo.js --t 07:58 --look arizona,900,160,12   # fixture, 2 s
node --import ./tools/node-three.mjs tools/uiq-check.mjs                                   # names, titles, key moments, ticker (node, no browser)
node tools/uiq-boot.mjs --out DIR                                                          # production boot path: loader -> title -> explore -> H -> film -> end card
node --import ./tools/node-three.mjs tools/mu2-check.mjs [--list]   # 1941 coast vs height field and berths; every string of every entity / flight / impact; chapters and keys; subtitle fit; STAGES
node tools/mu2-ui.mjs film --w 1920 --h 1080 [--out DIR]           # film furniture measured at every card and a sample of shots, paused and playing; every narration chunk <= 2 lines
node tools/mu2-ui.mjs prod --w 1280 --h 720 [--touch] [--out DIR]   # production path: loader, title (keys / touch), about, begin, space, chapter keys, menu, scrubber, ending, watch again, explore, panel
node tools/mu2-ui.mjs seek --w 1280 --h 720 [--t 08:06:10]          # the stateless rule for labels, chart, ticker and clock
node tools/mu2-probe.mjs --w 1280 --h 720 "i Escape ArrowRight Enter"   # debug aid: key presses on the title screen, focus and events
```
Run `mu2-ui` at 1920x1080, 1280x720, 960x540 and 844x390 (`film`), and `prod --touch` at 844x390 and 390x844.
`tools/uiq-check.mjs` asserts: every vignette has a hand-written title and no displayed name looks like an id or
carries a reporting name; every bookmark target exists; the label model's static description covers every entity kind;
key moments are sorted and inside the day; the ticker list is sorted.

## Limitations

- The title screen's loading stages are a table in `index.html`; a system added to the manifest shows a name generated from its id until it is added there (`mu2-check` fails until then).
- The minimap's 1941 coast is traced on the 8 m harbor raster (40 m for the island): quay walls are smoothed to about a pixel of that grid; piers narrower than one cell are not drawn.
- Interface timers (toast, transport auto-hide, caption / card cross-fades) run on wall-clock time (`performance.now`) so they keep their length on machines below 10 fps, where the core clamps the frame dt; in capture mode (`manual=1`) they use the frame dt. They time only DOM fades, never the 3D picture or anything the stateless rule covers.
- Info panels turn plumbing into words generically (sim seconds in keys ending `At` / `Time` / `Release` -> clock time, snake_case codes -> words, `...M` keys -> metres, `info.command` / `info.tank*` of the plan's crews pass -> one row each); a new data field with an unusual shape can still read awkwardly - `mu2-check` flags raw decimals and bare snake_case values.
- Subtitles hidden during a long card: on small screens the `end_note` narration is not subtitled while its card (which carries the same statement) is up.
- The chapter menu has titles and times, no thumbnails (a frame per chapter would have to be rendered and shipped).
- Subtitles are timed by proportional chunking of the line across `narration.start..end`; they do not follow the actual speech rate of a browser voice.
- Picking and labels use registry positions and radii, not geometry: a ship behind a hill can still be picked and labelled.
- Air-unit labels sit on the unit leader; once a unit breaks up to attack, the label marks the leader only.
- Place histories on info panels match chronology entries by place id (with a small alias table in `describe.js`); entries filed under moving units (`first_wave`, `kido_butai`) appear only on the ticker.
- The clean frame (`ui=0`) hides the HUD's fallback letterbox / fade too; they are only used when no post system is loaded.
- Gamepad support is written to the standard mapping and has not been tested with hardware.
- `H` hides DOM that other systems put into `#hud` (radar labels and scope) as well: a clean frame is clean.
- Small viewports (seen at 640x360 in the round-6 final contact sheet, not at 960x540): the clock's keep-out rectangle in
  `hud.js _keepOut` is `edge + 17 em` wide, narrower than the date line under the clock at that size, so a documentary
  label can sit on "HAWAII TIME" (`fs_condor`, `tr_tora`); `af_map`'s Haleiwa label is not shown at that size (cause not traced). Widening that rect to
  the date line's measured width would fix it (not changed in the closing round).

## Reconstruction notes

Nothing here changes what the reconstruction shows; the interface only names and explains it. Editorial choices:
- **Vignette titles** (`titles.js`) are written for this interface from `data/vignettes.json` (`research.detail`, `who`); they add no facts. The people system's own titles are its ids with spaces.
- **Allied reporting names** ('Kate', 'Val', 'Zeke') were assigned in 1942-43; they are stripped from every displayed name. "Zero" is kept (Type 0, the designation in use).
- **Famous viewpoints** are camera positions chosen for this interface. No. 1 looks at Battleship Row from the north-east at about 860 m (under the modelled cloud base), roughly the direction of the Japanese photographs taken during the torpedo attack; the others are plain establishing views. Their clock times point at moments of the reconstruction (`07:57` first torpedoes on the Row, `08:05:30` before the explosion in Arizona, `07:02` the Opana contact, `06:02` the launch).
- **Timeline moments**: `Arizona explodes` and `Shaw explodes` take their time from the battle plan's magazine explosions when present; the fallbacks are 08:10 (traditional) and 09:30.
- **End-card figures** are read from `research/chronology.json` (`losses`) at run time: U.S. killed and wounded, ships sunk or damaged, U.S. aircraft destroyed, Japanese aircraft and men lost, with that file's caveats (no independent fact-check).
- **Ticker wording** is the chronology's own text, the plan's milestone notes, and for hits "<kind> on <ship> - <note of the hit list>".
- **Place ranks** and short names (`PLACES`) are editorial; rank 4 hides survey reference points the installations system registers for its own use, and names that look generated from survey ids ("Kuahua Sw Corner", "... Tip", "... Corner") rank 3-4 at most (`chart.placeRank`), so they are never major labels.
- **Provenance lines** on info panels restate the research's own grading (`confidence`, `basis`, `berthConfidence` ...) in three words: documented / reconstructed / interpolated. They add no claims.
- **Berths** shown on ship panels are the 1941 berth names carried by `data/ships.json` (`info.berth`).
- **Round 5 (fa5).** Ship pins: above the superstructure along the hull's own up axis, blending as `state.capsized` rises onto
  the upturned bottom, `0.55 x capsize.showM` above the water (on the red bottom) (the entity position already carries sink and `shiftM`): the
  Oklahoma / Utah / Oglala pins sit on the hull that shows. Label text never goes onto the letterbox matte (`lbxTop` /
  `lbxBottom` options of `labels.update`, the matte's bar from `layout.matteBarPx`); a label that has no free slot inside the
  picture is hidden. Sub-lines drop a class name that repeats the ship's name or type ('Akagi (converted ...)', 'gate vessel')
  and put a descriptive class after the type ('coastal minesweeper · converted purse seiner'); mixed-case hull designations
  (YNg-17) are not upper-cased (`.ph-label-asis`). Subtitles: no sentence-end page break inside an open quotation; the orphan
  rebalance picks the break nearest the middle, preferring one after punctuation. The clock and lower-third scrims are masked
  to fade to 0 on all four edges (they ended in hard lines over bright sky).
