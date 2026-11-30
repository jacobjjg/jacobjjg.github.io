# Pearl Harbor - 7 December 1941

A real-time 3D documentary reconstruction of the Japanese attack on Pearl Harbor, written in three.js (r187, WebGL2).
Everything is drawn live in the browser from the historical record: the island and the harbor as they were in 1941, the
152 ships in harbor and at sea, the 409 flights of both attack waves and of the American aircraft that met them, the
Opana radar plot, the fires, the people on the ground. Plain ES modules, no build step, no network access at run time:
every file the film needs is in this directory.

Two ways to watch:

- **The documentary** - a directed film of 24 minutes: 130 shots in 12 chapters, 158 recorded narration lines with
  subtitles, captions, maps, labels and a running clock (Hawaii time).
- **Explore the morning** - scrub the clock from 03:30 to 10:30 Hawaii time, fly anywhere, click any
  ship, aircraft, air unit, radar site, place or group of people to see what it is doing at that moment and what the
  record says about it. **Explore from here** in the film's controls drops you into the same moment.

## Run it

Browsers do not load ES modules from `file://`, so serve the directory over http:

```
node tools/serve.mjs          # then open http://localhost:8080/
python3 -m http.server        # (any static server works; run it in this directory)
```

On GitHub Pages the film is served from the `pearl-harbor/` folder of the site once this directory is on the published
branch. A first visit downloads roughly 30 MB from this directory (terrain rasters about 14 MB, narration about 13 MB,
data files and three.js); there is no CDN and no tracking.

### URL parameters

| parameter | effect |
|---|---|
| `?q=low\|medium\|high\|ultra` | fix the quality tier (otherwise it is chosen from the GPU and the frame-time governor adapts the resolution) |
| `?gov=0` | no frame-time governor (fixed tier and resolution); `?pr=1.0` forces the pixel ratio (also turns the governor off) |
| `?doc=SECONDS` / `?docu=SECONDS` | start the film at a documentary time; `?shot=ID` start at a shot (ids in `src/systems/director/script_part*.js`) |
| `?t=07:55:30` | start in explore mode at a sim time (Hawaii time, 1941) |
| `?look=id,dist,az,el[,fov]` | orbit an entity (e.g. `?look=arizona,800,135,12`); `?cam=x,y,z,tx,ty,tz[,fov]` a camera in world metres |
| `?dev=1` | developer mode: no title screen, explore mode, paused; dev panels and keys (PageUp / PageDown shots, `` ` `` film / explore) |
| `?play=1`, `?rate=60` | keep the clock running in dev mode; explore-mode sim seconds per second |
| `?hud=0` (`?ui=0`) | clean picture: no interface at all |
| `?noaudio=1`, `?nopost=1`, `?bloom=0` | no sound; no post-processing (raw scene); no bloom |
| `?sys=a,b` / `?nosys=a,b` | load only / skip these systems (ids in `src/systems/index.js`; the app tolerates any subset) |
| `?script=demo` | the short demonstration reel instead of the film |
| `?manual=1`, `?capture=1` | tool-stepped frames (screenshot and capture tools): no animation loop, nothing adaptive |
| `?prefetch=0`, `?warm=0`, `?preload=0` | diagnosis: no next-shot prefetch, no shader warm-up behind the loader, no early downloads |

The full list is at the top of `src/main.js` and in each system's README (`?shot`, `?docu`, `?diroverlay` in the director's).

### Keyboard (film)

Space play / pause · Left / Right -10 s / +10 s (Shift: 1 min) · `[` `]` speed 0.5x / 1x / 2x · `1`-`9`, `0`, `-`, `=`
chapters 1-12 · `N` / `P` next / previous chapter · `G` chapter menu · `M` map inset · `L` labels · `C` subtitles ·
`F` fullscreen · `H` hide the interface · `I` record and reconstruction sheet · `?` help. Explore mode has its own camera
keys (`W A S D`, `Q` `E`, mouse, touch, gamepad); the full table is in `src/systems/ui/README.md`.

## The film

| # | chapter | starts | what it covers |
|---|---|---|---|
| 0 | Sunday Morning | 0:00 | Oahu at 07:46, the harbor, Battleship Row, bands forming up for colours |
| 1 | The Road to War | 0:54 | Japan's expansion 1931-41, the embargo, the fleet at Pearl Harbor, Yamamoto's plan, shallow-water torpedoes |
| 2 | Kido Butai | 2:39 | the carrier force's voyage from Hitokappu Bay, 26 November - 6 December |
| 3 | First Shots | 3:57 | Condor's periscope, Antares, Ward sinks a midget submarine at 06:45, the warning that goes nowhere |
| 4 | Launch | 5:44 | the carriers turn into the wind; the first wave takes off and forms up |
| 5 | A Blip at Opana | 7:04 | the SCR-270 radar's plot at 07:02 (132 miles, bearing 3 degrees), the Information Center, the contact lost |
| 6 | Tora, Tora, Tora | 8:47 | landfall, the flare, the deployment, Kaneohe and Wheeler struck first |
| 7 | Battleship Row | 10:27 | the torpedo runs, the level bombers, the Arizona's magazine explosion (08:06), Oklahoma capsizes |
| 8 | The Airfields | 15:07 | Wheeler, Hickam, Ewa, Kaneohe; the arriving B-17s and Enterprise's SBDs |
| 9 | Fighting Back | 16:50 | gun crews, Welch and Taylor, Monaghan rams the midget, Curtiss |
| 10 | The Second Wave | 18:41 | Nevada's sortie and beaching, the dry dock, Shaw's explosion |
| 11 | Aftermath | 20:49 | the recovery, the toll, what was not hit, the next morning, the sources |

The shot list (documentary start, length, id, chapter, sim time) is printed by `node --import ./tools/node-three.mjs
tools/f5-shotlist.mjs`. The script is `src/systems/director/script.js` (`script_part1.js` + `script_part2.js`); the
director README explains its format and camera rigs.

**Narration** is a synthetic voice (ElevenLabs), recorded once, line by line, from the final script
(`assets/audio/narration/`, with its ledger and README). Without the recordings the audio system falls back to the
browser's speech synthesis. The narration text is frozen; its timing is checked against the measured clips by
`tools/narrate-check.mjs`, `tools/fq1-check.mjs --timing` and `tools/fq2-timing.mjs`. Sound effects and music are
synthesised in the browser; there are no archive recordings.

## What is record and what is reconstruction

The film says it on its closing card, and the info panels grade every entity ("Documented position", "Documented ship,
reconstructed track", "Reconstructed path", "From the record, staged"):

- **From the record**: the geography (USGS 3DEP elevation and Sentinel-2 imagery of Oahu, with the 1941 shoreline, piers
  and dry docks restored and the land repainted toward its 1941 use), which ships were present and their berths, the
  Kido Butai's track and launch point (dead-reckoned estimates, low confidence), unit strengths, routes, altitudes and
  targets of each attack group, the times of hits, explosions, capsizings and losses, the Opana radar log, and the
  documented actions of named people. Sun, moon and stars are computed for the date and place.
- **Interpolated**: the exact path, place in formation, aim and fate of each individual aircraft (a deterministic
  flight model flies each one so that the documented hits, losses and times come out), every step and gesture of
  individual people between documented incidents, ship tracks between documented positions, seconds of event times,
  radar bearings after the first plot, and model details where no drawings were available.
- Where sources disagree the research adopts one value and says why; the narration words disputed points as disputed
  and leaves out what the research marks weak (the "sleeping giant" quotation is not used).

The factual basis is `research/` (ten dossiers with confidence levels, source lists and "Uncertainties" sections).
`docs/SOURCES.md` is the film's source list, the line-by-line fact check of the narration, and the plain statement of the
boundary between record and reconstruction, including the limits of the research itself (first drafts from the
published record; no library check against Prange, Lord or Zimm). Each system README lists what it interpolated under
"Reconstruction notes".

## Layout

```
index.html, css/        shell, loader and interface styles
src/main.js             boot, URL parameters, loader, preload, shader warm-up
src/core/               app, clocks, geodesy + astronomy, floating origin, atmosphere chunks, height field, governor, maths
src/systems/index.js    the system manifest (19 systems: ids, paths, update order)
src/systems/<name>/     one directory per system, each with a README documenting its public API
  director/             the film: shots, camera rigs, narration, chapters
  sky/ (sky, clouds) terrain/ ocean/ installations/ vegetation/        the world
  ships/                152 hulls: class catalogue, berths, tracks, damage timelines
  battle/               the battle plan: every flight, ordnance, impact, fire, strafe and AA site
  aircraft/ people/ radar/ weapons/ fx/ map/ audio/ post/ ui/ (controls, hud)
data/                   baked simulation data (ships, waves, installations, vignettes, map ...) - generated by tools/
research/               the historical dossiers (*.md) and their data (*.json)
assets/geo/             terrain rasters, the 1941 harbor corrections, map data    assets/audio/narration/   the recorded narration
docs/                   ARCHITECTURE.md (the contract), SOURCES.md (sources and fact check), PERFORMANCE.md (tiers, governor, budgets)
dev/scenes/             dev fixtures (?scene=dev/scenes/x.js)
tools/                  local server, headless screenshots, capture, data bakers, checks, film QA tools
vendor/three/           three.js r187
```

Everything drawn is a pure function of simulation time (`docs/ARCHITECTURE.md` section 3, "the stateless rule"), so the
film can cut, scrub and jump freely and a frame looks the same however it was reached.

## Tools and checks

Renderer-free checks run in node in seconds (`'three'` resolves to the vendored build):

```
node --import ./tools/node-three.mjs tools/<name>.mjs
```

| check | what it asserts |
|---|---|
| `plan-check` | the battle plan builds and validates (0 errors required; warnings are listed by code) |
| `wave1-check`, `wave2-check`, `usair-check` | each builder against its research file: routes, groups, hits, losses, parked aircraft, ground defence |
| `ships-check`, `cat-check` | every ship floats, no hull intersects another, nests in order, capsizes on time; every class builds within budget and to research dimensions |
| `script-check` | the film script against the real registry: entities, rigs, framing, continuity, motion, narration layout, the cloud scan of every shot |
| `fq1-check --timing --motion`, `fq2-timing --all`, `fq2-motion` | narration against the measured recordings (slack, silences, cuts during speech); camera motion and framing at 24 fps |
| `narrate-check --problems` | every recorded clip present, current and inside its slot (must read 158 ok, 0 over, 0 missing, 0 stale) |
| `acw-check`, `fw2-check` | weapons and effects logic: tracers and flak aimed at real aircraft, splashes only where there is water, dry docks |
| `rad-check`, `people-check`, `veg-check`, `ins-check`, `gnd-check` | radar plots against the log; people on decks / land / water; vegetation and installations placement; the 1941 ground plan |
| `cld-check`, `cl2-check`, `lit-check`, `su3-check` | cloud field and keep-clear sight lines; lighting and exposure at the key times; light under cloud; film layout |
| `map-check`, `mu2-check`, `uiq-check` | map logic; every string the interface can show; chapters, keys, titles |
| `pa-audio-check`, `pf-gov-check`, `pf-seacache-check`, `cut-shadow-check` | audio logic and buffers; the frame-time governor on simulated machines; caches equal fresh bakes |

In a headless browser (Playwright + software WebGL; slow - seconds to minutes a frame):

```
node tools/shot.mjs --out a.png --doc 817.8 --q medium --w 960 --h 540         # a film frame (documentary seconds)
node tools/shot.mjs --out a.png --t 08:06:12 --look arizona,800,130,12          # explore mode
node tools/shot.mjs --shots batch.json --nosys controls --timeout 1200          # a batch in one browser session
node --import ./tools/node-three.mjs tools/fq1-shots.mjs --out DIR --from co_island --to end_card --at 0.5   # contact-sheet batches
python3 tools/film-sheet.py OUT DIR/*.png                                       # tile frames into contact sheets
node tools/capture.mjs --out film.mp4 --from 0 --to 60 --fps 24                 # frame-exact video capture (ffmpeg)
node tools/pf-check.mjs [--q high]                                              # cut hitches, leaks, draw calls of the assembled film
```

`shot.mjs` prints per-system init status and update time, draw calls, triangles, frame time and page errors (exit 1 on
errors). Data bakers (`shp-build`, `w1-data`, `w2-data`, `usair-data`, `ppl-build`, `map-build`, `h41-build`,
`ins-check --write`) regenerate `data/*.json` from `research/`; the order matters (`docs/ARCHITECTURE.md` section 2).
The other `tools/*.mjs` are probes and diagnostics of the polish rounds (each starts with a comment saying what it does).

## Quality and performance

Tiers `low`, `medium`, `high`, `ultra` scale pixel count, shadows, particles, crowds, foliage, ocean, terrain and cloud
detail. The target is 60 fps at 1080p on a mid-range discrete GPU at `high` and 30 fps on integrated graphics at `low`;
the whole-frame budget at `high` is 450 draw calls, 3 M triangles and 80 k particles. The first-run tier comes from the GPU
class and a frame-time governor adjusts resolution and tier live (`docs/PERFORMANCE.md`).

## Verification status and known limitations

What was checked in the closing pass of round 7 (the detail round; 30 November 2026, on a shared 4-core machine with
software WebGL):

- every node check listed above passes: 27 `*-check` tools plus `fq1-check --timing --motion`, `fq2-timing --all`,
  `fq2-motion` and `narrate-check --problems` (158 ok, 0 over, 0 missing, 0 stale); `plan-check` 0 errors (237 warnings),
  `script-check` 0 errors (5 warnings, all by design), its 24 fps cloud scan clean; results identical to round 6;
- the assembled application with all 19 systems loads and renders with no page error, no failed system and no shader
  compile error at `high` (1280x720, six film times: Battleship Row at 07:48, the Opana echo, the Arizona's explosion,
  Miller's gun, Shaw's explosion, the evening), at `low` (three times), `medium` (two) and - for the first time - `ultra`
  (two): 41-142 draw calls and 0.64-1.30 M triangles at `high`, 144-164 calls and 1.74-1.83 M at `ultra`, 31-93 calls and
  0.42-0.62 M at `low` (budget 450 / 3 M);
- `low` is unchanged by round 7: the same draw calls as before the round on every frame measured, at most 0.2 % more
  triangles (the modelled bombs, a few hundred), and frame times within the noise of an interleaved before/after comparison against a copy of the tree from the start of the round;
  `medium` costs a few more draw calls (the FXAA pass, near hangar detail, the hull band) and its frame time stayed within
  the noise of the same comparison (the ships update reads 2-4 ms higher at `sw_past_arizona`, where oil, fire light and
  hull band all apply);
- the stateless rule: three frames this round changed (Shaw's trails, the torn Wheeler hangar roof, Akagi's wake), each
  rendered twice in one session after seeks in different orders, are pixel-identical (0 differing pixels of 518,400 each);
- a contact sheet of all 130 shots at the middle of each shot (640x360, medium, interface on) and a second one at `high`
  (960x540) of the 30 shots that changed most: no broken frame, no page error, no failed system; 17-224 draw calls and up
  to 1.6 M triangles a frame; against round 6, 17 frames changed strongly (mostly the reshaped clouds, Shaw's explosion,
  the capsized Utah and Miller's gun crew), 57 slightly (anti-aliasing and colour stock at `medium`) and 56 not at all;
- each round-7 change was rendered by its engineer, checked by a second reviewer on stills, and the reviewers' findings
  were fixed in a follow-up pass that this closing pass rendered again.

**Not checked**: the film has never run on a real GPU (all frame times are software-rendered and say nothing about real
frame rates; the `high` / `ultra` cloud and ship shading added in round 7 is the first thing to time on hardware); no
real phone; no human has listened to the narration in the film (a machine speech-recognition pass found no clip cut
short); the film has been judged on stills, not watched in motion with sound from start to end (camera motion is checked
numerically at 24 fps, sound timing against the measured clips); portrait phones and touch were tested only in headless
emulation.

Known limitations (details and owners in each system README and in the round reports):

- `sw_past_arizona` (about 18:53): the labels are right (USS ARIZONA on her burning forward section, USS VESTAL on the
  repair ship), but Arizona's sunken hull cannot be seen: Vestal lies alongside and the fire's smoke covers the wreck.
- Lines whose action is shown only in part or named rather than shown: `af_hickam` ("Fighters strafe the line": tracers
  into the parked bombers, but the strafing aircraft does not stand out), `tr_tora` (the harbor is a strip of haze 12 km
  out, named by a label), `am_hospital` (Honolulu is not in the picture), `br_oil` (the swimmers do not read at that
  distance), `fs_condor` (the periscope is a small labelled post at night, no feather), `af_sbd` (Dickinson's smoke does
  not show), `ln_deck` (a smooth sea and no visible pitch under "the sea is rough": a larger seaway would move the
  deck-launched flight paths), `ln_kgmb` (the camera is outside the canopy: no windscreen frame or crew).
- Clouds: near cumulus still read as upright columns with flat sides and vertical streaks (`op_echo`, the undersides in
  `tr_toto` / `fb_takeoff`, the box-like near cloud in `af_sbd`); `ln_stream` keeps a 1-4 pixel orange line on the sea
  horizon. (Round 7 removed the stair-steps, the square holes, the flat-cut deck tops, the stippled smoke and the
  daylight-blue pre-dawn holes.)
- Shaw's fireball is lobed but still a large orange mass; at +2 s the debris trails are straight, evenly bright streaks;
  the black crown is above the frame.
- AA tracers now share an aim point per target, but in the film frames the tracked aircraft is off the picture, so the
  streams still look parallel.
- Capsized Oklahoma and Utah are dark and weathered and their edges are anti-aliased at `medium`, but the upturned hulls
  still read smooth from a distance.
- Oil on the water reads weakly at grazing angles and does not drift; there are no fire reflections in the water.
- Smaller items: flat card-like tree crowns at Opana; a saw-toothed waterline at the near shore in `br_loch_run` (the
  ocean surface meeting a gentle bank); blotchy distant whitecaps from above (`am_return`); the B5N2 in `br_west_torp`
  reads pale (bare-metal or light-grey undersides, which the research supports); the torn Wheeler hangar roof reads
  mottled at the film's framing; people's clothing detail is not visible at film range; near-camera palms and cane were
  not reworked; installation detail (trusses, poles, wires) casts no shadow and thin members fade out beyond about
  100 m by design; map labels that would fall under the subtitles fade out rather than move.
- Interpolated in round 7 (each README's reconstruction notes): aircraft position lights during the pre-dawn form-up,
  bomb nose bands and colours, gun-smoke size and colour, Shaw's fireball lobes and trail shapes, oil-leak start and
  spread, plate sizes, firelight colour, power-pole lines along the base streets, hangar trusses and ventilators,
  gun-crew helmets after closing up, the period colour stock.
- The anti-torpedo net at the harbor entrance follows a line through the gate vessel's position; its exact 1941 line is
  not recovered (low confidence).
- Tracers near the edge of the picture may differ between a direct seek and playback through the same second (their
  selection uses the camera of the frame that fills the tracer buffer); node probes place ships' AA guns at the catalogue
  anchors while the browser uses the drawn mounts.
- Individual aircraft paths, crowd movement and ship tracks between documented positions are interpolated (above).
