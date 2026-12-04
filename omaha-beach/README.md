# Omaha Beach, 6 June 1944 - the Blender pipeline

A feature-style documentary about the assault on Omaha Beach, rendered photoreal in Blender (Cycles) for YouTube.
Everything in a frame is built by Python scripts from original code and from CC0 / free-use source data whose
provenance is recorded in [ASSETS.md](ASSETS.md). There is no hand-made .blend and no third-party model, texture,
footage or music.

The historical record the scenes are built from is in `research/` (`assault`, `defences`, `forces`, each as `.md` and
`.json`). Code cites these files where it uses a fact. Where the code invents a detail (a pose, a position, a crater),
the module READMEs say so.

## Layout

```
omaha-beach/
  research/            the historical dossiers (units, waves, timings, strongpoints, beach profile, tide, weather,
                       craft and vehicle data, uniforms, kit, sound notes)
  blender/lib/         the libraries (each module starts with a README: API, quality / LOD switches, sourced vs
                       interpolated)
  blender/shots/       shot scripts: h* hero shots, t* / mo* / wo* library tests and previews
  tools/               asset fetcher, previews, regression tests, audits
```

### Module map (`blender/lib`)

| Module | What it does |
|---|---|
| `geo.py` | The one scene frame: WGS84 to local metres (origin 49.3690 N 0.8820 W, +X east, +Y north, z = 0 mean sea level). |
| `ok.py` | Small bpy helpers: reset, collections, cameras, keys (Blender 5.0 slotted actions), render setup. |
| `nb.py` | Compact node-graph builder for shader, geometry and compositor trees. |
| `world.py` + `terrain_model.py`, `world_mats.py`, `world_props.py`, `world_trees.py`, `world_houses.py` | Terrain and beach profile (bars, runnels, shingle, sea wall, bluffs, draws), the tide-driven sea and surf, the overcast dawn sky and sun track, obstacles (Element C, stakes, ramps, hedgehogs), pebbles, plants, bocage trees, villas and villages. Camera-driven LOD and instancing; deterministic world-anchored placement. |
| `fx.py` | Smoke columns, grass fires, shell bursts on sand and water, MG fire with tracers, impacts, sparks, muzzle flashes, bow spray, embers and debris. Analytic and time-parameterised, so any frame renders on its own. |
| `look.py` | The grade in the compositor: aerial perspective, halation, bleach bypass, cool grade, vignette, grain. |
| `hardsurf.py` | Hard-surface toolkit for craft and forts: mesh builder, weathered paint and metal materials, stencil lettering. |
| `craft.py` + `craft_boats.py`, `craft_ships.py`, `craft_vehicles.py`, `craft_common.py` | LCVP, LCA, LCM(3), LCT(5), LCI(L), DUKW, Sherman (gun, wading, DD, dozer), M7, jeep, Gleaves-class destroyer, USS Texas, attack transport. Ramps, doors, DD screens, run-ins, seaway bob, documented ship stations. |
| `forts.py` + `forts_guns.py` | The WN60-WN74 fortifications: H677, H669, H667, R612 casemates, Tobruks, MG pits, trenches, wire, the D-1 anti-tank wall, signs and nets; the MG 42, Lafette, Pak 43/41, FK, KwK and R35 turret. Damage states. |
| `people.py` + `people_body.py`, `people_cloth.py`, `people_garments.py`, `people_gear.py`, `people_kit.py`, `people_mat.py`, `people_pose.py`, `people_face.py`, `people_weapons.py` | US assault infantry and German defenders on MakeHuman (MPFB2, CC0) bodies: generated uniforms, kit, helmets and weapons; poses, weapon holds, wet / sand / mud / dirt states; hero, mid and crowd LODs. |
| `motion.py` + `motion_core.py`, `motion_lib.py`, `motion_acts.py` | Action library (boat idles, ramp exit, wading, running, crawling, falls, MG 42 fire and loading, two-man carries) and the crowd system (boat teams leaving LCVPs and LCAs, phase-matched gaits, foot locking, per-zone casualties, floating bodies). |
| `dressing.py` | Battlefield clutter on the sand, instanced and seeded: helmets, packs, rifles, ammunition cans and crates, lifebelts, gas-mask bags, bangalore sections, wire, paper - `dressing.scatter(s0, s1, t=, amount=)` for a stretch of beach. |
| `battle.py` | Fills a stretch of beach for a given time: grounded and approaching craft, burning wrecks, men pinned at the shingle, casualties, boat teams and men crossing the flat. |
| `shot.py` | The shot harness: arguments, preview and final quality presets, handheld and drift camera moves, rendering and a JSON manifest. |

## Setup

1. Blender 5.0.x: the app on the Mac, or the `bpy` wheel (here: `/opt/bpy311/bin/python`, bpy 5.0.1).
2. Fetch the third-party source data once into a local cache. It is not stored in git. Only PyPI and npm are needed:

   ```
   python3 omaha-beach/tools/fetch_assets.py            # -> $OMAHA_CACHE or ~/.cache/omaha-film
   export OMAHA_CACHE=~/.cache/omaha-film
   ```

   The script writes `SOURCES.json` (URLs, sha256, licences) into the cache. Derived caches go in the same folder: the
   baked terrain (`world/`), tree prototypes and the mocap idle (`derived/`). They are rebuilt automatically when
   missing.

## Running shots

Every hero shot takes the same arguments (see `blender/lib/shot.py`):

```
OMAHA_CACHE=... python <shot.py> -- --out DIR
      [--quality preview|final]      preview: CPU, 640x360, ~20 samples, denoised, a few stills
                                     final:   Mac Studio GPU (Metal), 3840x2160, 1024 samples, full volumes,
                                              lod 'final', 16-bit PNG sequence of the whole shot
      [--frames A-B | a,b,c]         the shot range, or stills inside it
      [--t HH:MM]                    documentary clock (BDST) at frame 1: tide, sun, light and the battle follow it
      [--res WxH] [--samples N] [--seed N] [--save shot.blend] [--anim]
```

Preview here (Linux, CPU):

```
OMAHA_CACHE=/opt/omaha-cache /opt/bpy311/bin/python omaha-beach/blender/shots/h01_ramp.py -- --out /tmp/h01 --frames 30,70,110,150
```

Final on the Mac Studio, either directly:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
    -P omaha-beach/blender/shots/h01_ramp.py -- --quality final --out ~/renders/h01
```

or build once and render the saved scene: `... -- --quality final --save ~/renders/h01.blend --norender`, then
`Blender -b ~/renders/h01.blend -a`.

| Shot | Scene | Shot-specific arguments |
|---|---|---|
| `h01_ramp.py` | A/116 boat team, Dog Green, 06:36: the ramp drops into MG 42 fire from WN71 / WN72, men go off into the runnel (28 mm, handheld, from the stern). | `--craft lca` (historical: A/116 came in British LCAs) or `lcvp`; `--s` shore position; `--exit` ramp frame; `--men`; `--neighbours 0/1` |
| `h02_easy_red_wide.py` | Easy Red and Fox Green at 07:00 from 150 m up and 400 m out: dozens of craft, burning wrecks, hundreds of men, obstacles awash, the bluff and the E-1 / E-3 draws, destroyers (35 mm, slow drift). | `--cam_s --out_m --alt --tgt_s`; `--ships auto/initial/close`; `--men` scale |
| `h03_wn62.py` | Behind an MG 42 team in WN62 at 06:45, firing down on the first wave (50 mm, shallow depth of field). | `--pit_s --pit_d --aim_s`; `--fstop`; `--beach 0/1`; `--men` scale |

### Round 2: reference-matched shots

Round 1's shots were judged against film stills and did not hold up, so the round-2 shots are each built against a
reference frame (`LOOK.md` lists the frames and the rules; `tools/fetch_refs.py` downloads them into the cache,
never into git). Render neutral, then grade and compare:

```
OMAHA_CACHE=... python omaha-beach/blender/shots/r02_hedgehogs.py -- --out DIR --stills 13,34,66 --res 960x540 --samples 32
python3 omaha-beach/tools/compare.py $OMAHA_CACHE/refs/spr/spr013.jpg DIR/r02_f0034.png sheet.png     # reference | graded | as rendered
python3 omaha-beach/tools/grade.py --dir DIR OUT --look beach                                          # the film look
python3 omaha-beach/tools/lookdev.py -- --blend shot.blend --out f.png --cam_sdh=S,D,H --aim_sdh=S,D,H  # re-frame a saved scene
python3 omaha-beach/tools/board.py spec.json OUT                                                       # review board + rough mock film
```

| Shot | Reference | Scene |
|---|---|---|
| `r01_mg_view.py` | R1 `spr014` | Over an MG 42 on the bluff at Dog Green, 08:00: 250 mm down onto the flat, hedgehogs in the wash, about 60 men in frame, two bursts. |
| `r02_hedgehogs.py` | R4 `spr013` | Ground level among the hedgehogs, Easy Red, 07:30: 85 mm, an aid man over a casualty, men in the lee of the steel, a burst across the sand, two runners. |
| `r03_burning_craft.py` | R3 `spr011` | An LCVP burning in the wash at Dog White, 08:00, past a prone man's helmet: 70 mm, fire, oil smoke, strikes in the water. |
| `r04_ramp.py` | R7 `dday/barge.jpg` | `h01_ramp.py` re-shot by the round-2 rules: 35 mm among the boat team as the ramp drops, 06:36. |
| `r05_obstacle_low.py` | R2 `spr006` | One hedgehog of the inner row from the wash against the sky, 08:10: 24 mm, the row behind fading into haze. |

Test shots of the round-2 libraries: `s2_surface_test.py` (sand, pools, water's edge, obstacles, air),
`s2_men_test.py` (poses, knots, cloth), `s2_fx_test.py` (strikes, muzzle, bursts, fire, veils).

Known limits (see the review notes in the shot docstrings): faces and cloth do not hold up closer than about 5 m;
foam and surf are a thin line; the preview renders here are CPU, 16-32 samples. Several shots loaded at once need
more than 15 GB of memory: render one saved scene at a time.

Library tests and previews: `tools/craft_tests.py`, `tools/motion_tests.py`, `tools/motion_audit.py`,
`blender/shots/wo1_determinism.py`, and the preview tools `tools/*_preview.py`, `blender/shots/wo1_*.py`,
`mo1_crowd_test.py`, `mo2_landing_beats.py`.

### Round 3: combat shots and the mock film with sound

The round-2 shots were tableaux; these two are the fighting itself.

| Shot | What happens |
|---|---|
| `c01_flat_under_fire.py` | Dog Green 06:40. 45 men cross the flat toward a 60 mm lens 2.6 m up. Every man who is hit is hit by a burst laid to reach him on the frame his fall starts (`battle.hits`); two mortar bombs burst among them. |
| `c02_shingle_fire.py` | Dog White 07:45. Riflemen at the shingle bank fire M1s at the bluff, every shot with its muzzle flash taken from the man's own firing action; more men run in, dive and fire; a gun on the bluff rakes the sand. |
| `r04_ramp.py` (re-timed) | The boat team is hit on the ramp and in the first metres of water, tracers come in through the open bow, the camera stands over the well. |

The mock film (`tools/board.py`) now carries the documentary layer and a sound track: per shot a `caption`
(place, time, unit), a `sub` (the narrator's line as a subtitle until it is recorded) and `audio` cues at scene
frames, which `tools/soundmix.py` cuts from the takes in `audio/sfx/` (prompts in `audio/sfx/README.md`).
Clips rendered every n-th frame are held n frames, so the cut runs in real time and the sounds stay in sync.
`--audio_only 1` lays a new sound track on the picture of the last build in seconds.  The rule of the mix (from the
user's verdict on the first one, see `audio/sfx/README.md`): the clean MG 42 take leads every shot with
machine-gun fire, in sync with the picture; distance is level and echo, never a muffle; few distinct sounds rather
than layers.  `tools/audition.py` builds a reel of the takes, each alone under a lettered card, for judging by ear.
A shot's `vo` puts a recorded narrator's line on it (the subtitle goes, the effects duck 11 dB under the voice and
come back between lines); the five lines of the mock cut are in `audio/vo_mock/` (not the film's script).

### Rendering clips: the queue

```bash
OMAHA_CACHE=/opt/omaha-cache python omaha-beach/tools/renderq.py -- QUEUE.json --quality rough   # blocking pass, 15-17 s a frame
OMAHA_CACHE=/opt/omaha-cache python omaha-beach/tools/renderq.py -- QUEUE.json                   # preview pass, 49 s a frame
python3 omaha-beach/tools/renderq.py --status QUEUE.json                                         # frames done, time left
```

`tools/renderq.py` renders a list of clips from saved shot scenes as one background job: finished frames are
skipped, so a stopped queue is simply started again. A job's `"view"` takes another camera angle on a scene that
is already built (same men, same bursts, no build). The file's header has the queue format and the measured
costs. Crowd soldiers are kept in `$OMAHA_CACHE/derived/crowd_men` between builds (a build of c01 takes 3.2
minutes instead of 5.1); the cache key covers the soldier code, so a change there rebuilds them, and
`OMAHA_NO_MEN_CACHE=1` switches the cache off.

### The whole film: one film file

```bash
python3 omaha-beach/tools/film.py list omaha-beach/film/omaha.json            # every piece, its length, its narrator's line
python3 omaha-beach/tools/film.py sh   omaha-beach/film/omaha.json --mode stills --work WORK > stills.sh   # one frame a shot
python3 omaha-beach/tools/film.py sh   omaha-beach/film/omaha.json --mode rough  --work WORK --shard 1/3 > rough_1.sh
python3 omaha-beach/tools/film.py spec omaha-beach/film/omaha.json --mode rough  --work WORK > cut.json
python3 omaha-beach/tools/board.py cut.json OUT_DIR                            # the cut: picture, captions, sound, narrator
```

`film/omaha.json` is the film: its pieces in order. A piece is a shot (a script in `blender/shots/` with its
arguments, so a new angle or a second take is one more entry), a text card (`"card": [lines]`) or a map
(`"map": "beach|drift|breach"`, drawn by `tools/maps.py` from the real terrain and the first wave's planned and
actual landing places). `"vo"` puts a narrator's line on a piece (`"vo_at"` the second it starts; a list of
`[line, second]` pairs for several); the text of every line is under `"narration"`, the recordings are
`audio/vo/<line>.mp3` (voice: ElevenLabs "Chuck Miller", model `eleven_v4`, one take a line), and until a line is
recorded its text shows as a subtitle. `film.py list` warns when two lines would overlap.

`film.py sh` writes a bash script that builds and renders every shot, one Blender process each, in one of four
modes: `stills` (one frame a shot, to check framing: do this for every new or changed shot before anything
else), `rough` (every second frame, small), `preview` and `final`. The script can be stopped and started again
(finished shots and frames are skipped); `--shard K/N` splits the shots over N scripts to run side by side, and
`--only id,id` or `--only SCENE` takes a part of the film. Every sound in a shot (machine-gun bursts, shells,
rifle shots, fires, engines, naval guns) is logged by `fx.py` while the scene is built and written to the shot's
manifest; `film.py spec` turns those into the cut's sound cues, with level, distance and side taken from where
each one is in relation to the camera, so the mix follows the picture without hand-made cue lists.

### The final render

Measured on the Mac Studio (M4 Max, GPU): the preset's 3840 x 2160 at 1024 samples is out of reach for a whole
film on one machine, so the final is rendered at 1920 x 1080, 64 samples with the denoiser, 8-bit frames, and a
cheaper light transport that gave the same picture in a side-by-side test (`LESSONS.md`, "Final quality"):

```bash
cd ~/jacobjjg.github.io
mkdir -p ~/omaha-final
python3 omaha-beach/tools/film.py sh omaha-beach/film/omaha.json --mode final --res 1920x1080 --samples 64 \
    --depth 8 --bounces 8 --vbounces 1 --vstep 2 --adaptive 0.01 --work ~/omaha-final > ~/omaha-final.sh
caffeinate -i bash ~/omaha-final.sh        # days, not hours; stop it with Ctrl-C and run the same line again to go on
python3 omaha-beach/tools/film.py spec omaha-beach/film/omaha.json --mode final --work ~/omaha-final > ~/omaha-final/cut.json
python3 omaha-beach/tools/board.py ~/omaha-final/cut.json ~/omaha-final/cut --size 1920x1080      # -> cut/mock.mp4
```

Before a render of days, test every shot with one frame: add `--probe 1` to the `film.py sh` line (and another
`--work`), run the script, and look at the frames on one sheet:
`python3 omaha-beach/tools/sheet.py sheet.jpg --work WORK --mode final --cols 3`. Each line of a script prints
`<shot> 1 <seconds>s` when its shot is done (`0`: it failed, the reason is in `WORK/<shot>/final.log`).
`--only id,id` renders some shots only; `--samples`, `--res` and the light-transport options trade time for
quality (half the samples is half the time).

How far a render is, and whether a stop left a half-written frame behind (run `--fix 1` only while no render is
running, then start the render script again):

```
python3 omaha-beach/tools/film.py status omaha-beach/film/omaha.json --mode final --work ~/omaha-final
python3 omaha-beach/tools/film.py status omaha-beach/film/omaha.json --mode final --work ~/omaha-final --fix 1
```

## Storyboard

`STORYBOARD.md`: the draft of the whole film, twelve scenes, with the picture, a draft narrator line and a
reference frame per scene. The film file follows its scenes; the first cut built from it runs just under four
minutes (the storyboard's 9:10 needs about twice as many shots, each one more entry in the film file).

## Lessons learned

`LESSONS.md`: a review of the first three days (measured timeline, where the time went, what changes for the
next rounds). Read it before starting a new round or a new film.

## Conventions

- Units are metres. The frame comes from `geo.py`. The shore frame is `world.shore_xy(s, d)`: `s` is metres along the
  shingle toe (0 at the D-3 mouth, positive east), `d` is metres seaward of the toe.
- Time is the H-Hour clock (BDST), given as `'HH:MM'`. The tide, sun and light come from `world.set_time`.
- All randomness is seeded from world-anchored keys. A shot renders identically on any machine, frame by frame.
- Blender 5.0 API notes: use `ok.fcurves` (slotted actions). Modifier properties are keyed on the object. The
  compositor is `scene.compositing_node_group`.
- Credits the film must carry: "Motion capture data obtained from mocap.cs.cmu.edu, created with funding from NSF
  EIA-0196217", and MakeHuman / MPFB (CC0; credit is courtesy, not required). See ASSETS.md.
