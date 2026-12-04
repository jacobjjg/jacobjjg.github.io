# Omaha Beach: lessons learned (review of 1-3 December 2026)

A review of the first three days of the Omaha Beach film, from the session logs, the build logs and the commit
history. Read it before starting a new round on this film or a new documentary. Times are UTC.

## What happened

| When | What | Cost | Verdict |
|---|---|---|---|
| 1 Dec 07:06 | Request: Omaha Beach, emphasis on the beach fighting, good weapon audio, movie-like | | |
| 1 Dec 07:30-18:15 | Round 1: multi-agent build of the libraries (people, motion, world, effects, craft, forts) and three test shots, from written descriptions | 13 agents, 15.6 agent-hours, 5.3 M output tokens | "Looks like garbage" (23:34; the first mock film went out at 22:26, 15 h after the request) |
| 2 Dec 01:52-13:36, then inline to 22:15 | Round 2: reference stills collected, look rules written, fix passes on men / surfaces / effects, five reference-matched shots, first mock film | 16 agents, 20.8 agent-hours, 3.4 M output tokens; the weekly usage limit was hit | "I want to be in the direction of the documentary and this show some combat" (3 Dec 00:33) |
| 3 Dec 00:35-03:45 | Round 3, inline, no agents: two combat shots, ramp shot re-staged, captions, narrator lines, sound track, 32-second cut | 3.2 h, a small fraction of the tokens | No objection to the picture; sound: "It only sounds good in this portion" (04:48) |
| 3 Dec 04:48-04:57 | Sound remix around the one clean MG 42 take, audition reel | 9 minutes, 51 credits | "That's good" |
| 3 Dec 05:08-05:29 | Narrator's voice on the cut | 21 minutes, 271 credits | not yet judged |

Totals: 46 hours of wall clock to the first approved 27 seconds. 29 agents, 36 agent-hours and 8.7 M output tokens
in the two agent rounds against 1.0 M in the main session over all three days. 36,000 lines of Python, of which
29,500 are library. Nine shots were built before round 3; four are in the cut, one of them re-staged.

## Where the time went

- **Three wrong directions, each seen late.** No references (first shown after 15 h), no fighting and no
  documentary layer (corrected a further 25 h later), and a sound mix sent without anyone having heard it. Each was put right in minutes
  to hours once the user had seen or heard it. The expensive part was never the fix: it was the hours spent
  before showing anything.
- **Libraries before pictures.** Round 1 built a complete kit bottom-up (casemates, tanks, ships, houses, trees,
  a motion library) before one frame had been approved. Much of it has not been in a shot yet. Round 3 went the
  other way - start from the frame, add to the libraries only what the frame needs - and produced the first
  pictures the user did not reject in a tenth of the time. It did stand on the kit of rounds 1 and 2, so the comparison is
  not one to one.
- **The round-2 mock failed the user's first sentence.** "Emphasis on the beach fighting" was in the request;
  the mock was five well-lit tableaux of men sheltering. Nobody checked the preview against the user's own
  words before sending it.
- **Every shot rebuilds its men.** A scene build takes 4.5-5.5 minutes; 80-90 % of it is making soldiers and
  baking their motions (c01: 266 of 320 s; r04: 234 of 290 s; the old gun-crew shot: 700 of 770 s). Nothing is
  kept between builds, so each camera or staging change that needs a rebuild pays it again.
- **One scene, one shot.** Each of the three round-3 shots was its own scene. The same sector at the same minute
  (Dog Green, 06:36-06:40) was built three times for three shots.
- **Preview frames are slow on the cloud CPU.** 49 s a frame at 384 x 216 and 16 samples (measured on c02:
  about 14 s fixed per frame, then 2.2 s a sample; keeping render data between frames did not help). A 5-second
  clip at every second or third frame is 30-60 minutes; two at once slow each other to 100 s a frame.
- **Waiting by hand.** 130 minutes of the main session went into 37 wait loops. One background render was
  stopped at the 2-hour limit with 12 of 36 frames, most of that time spent queued behind another render.
- **Small avoidable errors.** A log check that matched a harmless warning, a shadowed variable, foreground
  commands that hit the 10-minute limit, and four context compactions that each cost a re-orientation.

## What worked and stays

- Reference frame beside our frame for every shot, judged before it is shown.
- Shot-first, inline work for anything that needs taste; agents only for independent, fully specified work
  (the three research dossiers were the best use of them).
- Build once with `--save`, re-frame with `tools/lookdev.py` in a minute instead of rebuilding.
- The cut as data (`tools/board.py`: clip, caption, narrator line, sound cues per shot); `--audio_only` rebuilds
  the sound in seconds.
- An audition reel with every sound mix: the builder cannot listen, the user can.
- Every man who falls is hit by a burst that arrives on that frame (`battle.hits`); sound cues at scene frames.

## How the next rounds go faster without losing quality

1. **Storyboard gate before any scene.** Script lines and one reference frame per shot on a board, sent for a
   yes or no. Minutes of work; it would have caught both picture rejections before a single build.
2. **A checklist from the user's own words, run before every delivery.** For this film: fighting visible in the
   frame, weapon sound clean and in sync, place / time / narrator on screen, the scale of the beach felt.
3. **Sector scenes, several cameras.** Build one scene per place and time (about a dozen for the film) with one
   battle running in it, and take four to six shots from it with different lenses. One build instead of five,
   and the shots match each other because they are the same men and the same bursts.
4. **Keep the men between builds.** A prototype file per soldier kind and detail level, and baked motions
   stored on disk, linked into a scene instead of rebuilt. *Built for the crowd soldiers (see below); the
   closer men and the baked motions are still rebuilt.*
5. **Two preview passes.** A rough blocking pass to judge staging and timing, the 16-sample pass only for
   staging that is accepted. *Built: `tools/renderq.py --quality rough`.*
6. **A render queue.** One background job that works through a list of clips in order, skips frames that
   exist and restarts cleanly, instead of hand-started renders and wait loops. Sound, captions and script are
   done while it runs. *Built: `tools/renderq.py`.*
7. **The Mac for previews, not only for finals.** The Mac Studio's GPU would turn a 30-60 minute preview clip
   into a few minutes and allow 960 x 540 previews, where close-ups can actually be judged. It needs the Mac
   attached and the user's go-ahead for each batch.
8. **Agents late and narrow.** At most two or three, one per sector scene, once the look of the first scene is
   approved - each with its reference frames and the checklist. No library fan-outs.
9. **One film file from mock to final.** The cut spec that drives the mock also drives the final assembly; the
   only difference is the resolution of the clips. No rework between preview and film.
10. **Sound first by ear.** One clean take per weapon, approved from an audition reel, before any mixing.

Estimate, not a measurement: with points 1-6 the path to an approved cut like this one is 6-8 hours instead of
46, at roughly a tenth of the usage. For the whole film the render hardware (point 7) decides the calendar.

## What was built after the review, and what it measured (3 December)

All measured on the c01 scene (678 rigged men, 1,091 objects) on the 4-core cloud CPU at 384 x 216.

| Change | Before | After | Picture |
|---|---|---|---|
| Crowd soldiers kept on disk between builds (`people.py`, `$OMAHA_CACHE/derived/crowd_men`) | build 5.1 min | 3.2 min | same frame within render noise (0.01 % of pixels differ by more than 8/255) |
| Ground height for one point in plain Python (`world.ground_z`) | 0.8 ms a call | 0.013 ms | bit-identical on 10,000 points |
| Rough pass: 4 samples, no motion blur, render data kept (`renderq.py --quality rough`) | 49 s a frame (preview) | 17 s | hard to tell from the preview frame at this size, except for the missing blur |
| Another camera angle on a built scene (`renderq.py`, `"view"`) | a new scene: 5 min build | no build | same men, same bursts |
| Render queue (`renderq.py`) | hand-started renders, wait loops | one restartable job, `--status` for time left | - |

What did not help: two render processes side by side (18 s a frame against 19 s - the four cores are already
full), and 2 samples instead of 4 (12 s a frame, but 6 % of the pixels visibly different).

Where a sample's time goes (2.3 s a sample at this size): about 80 % is the smoke - every blast jet and
smoke puff alive on the frame is its own volume with a procedural shader, and each costs about 6 ms a sample
(frame 20: 69 alive, 1.4 s a sample; frame 100: 352 alive, 3.2 s). Coarser volume steps barely help (2.5 s at
rate 4, 2.1 s at rate 16); with plain grey materials everywhere a sample takes 0.2 s. So a shot's render cost
is set by how much is exploding in it, and the cheap way to a faster frame would be fewer, larger smoke
volumes - a change to the look, not done.

What still costs time, in order: the frame floor of the cloud CPU (about 10 s of scene export before the first
sample, even in rough mode); the closer, individually built men (about 80 s of a build, not cached yet); the
ground material (about 28 s of a build).

**What a turnaround looks like now, on the cloud machine alone.** A new 30-second cut of six shots: builds
about 20 minutes (less when several shots share a scene), a rough pass at every third frame about 60-70
minutes, sound, captions and assembly during the render. So a *rough* cut in about two hours is realistic. The
same cut at preview quality (16 samples, motion blur, every second frame) is a further 4-5 hours of rendering
here - or minutes on the Mac Studio's GPU. A dependable two-hour turnaround at the quality of the mock that was
approved therefore needs the Mac for the preview renders (point 7).

## The Mac Studio, measured (3 December, same scene)

The Mac (M4 Max, Blender 5.0.1) was attached again and the same c01 scene built and rendered
there from the repository at the reviewed commit.

| | Cloud CPU (4 cores) | Mac Studio CPU (16 cores) |
|---|---|---|
| Scene build, empty cache | 5.1 min | 1.8 min (c02 with the soldier cache warm: 1.0 min) |
| Preview frame, 384 x 216, 16 samples, motion blur | 49 s | 8-10 s |
| Preview frame, 640 x 360 | about 110 s (by the per-sample cost) | 9-23 s |
| Preview frame, 960 x 540 | about 230 s (by the per-sample cost) | 38-49 s |
| Rough frame (4 samples, no blur), 384 / 640 / 960 wide | 17 s / - / - | 3 s / 5-6 s / 9-12 s |

Correction: these Mac numbers were first written down as GPU numbers. They are CPU numbers: `shot.py` set the
device to CPU for preview quality and the saved scene kept it. On the GPU proper (Metal, switched on by
`renderq.py`): 640 x 360 preview 21-26 s a frame (the first frame 43 s), 960 x 540 32-38 s, 1920 x 1080 at 64
samples 163 s. So the GPU is no faster than the 16 CPU cores at preview sizes and about a quarter faster at
960 x 540. The cost still rises with the number of pixels and with the smoke alive on the frame, as in the cloud.

So the two-hour turnaround of a 30-second, six-shot cut is realistic on the Mac at 640 x 360 with preview
settings (252 frames, 35-80 minutes), where the cloud alone needs that long for a rough pass at 384 x 216.
How the Mac is driven from a cloud session: a background command there stops after 30 minutes and does not
report back, so the queue is started again and `renderq.py --status` is read until it says done; the Metal
device is switched on with `--python-expr` on Blender's command line (or by `renderq.py` itself from the
commit after `ebf6e9a`).

**The whole cut on the Mac, timed.** The six shots of the approved cut were rebuilt and rendered on the Mac from
a checkout with nothing but the 72 MB of downloaded body and motion data: six scene builds 6.5 minutes in total
(44-110 s each), 252 frames at 640 x 360 with preview settings 79 minutes of wall clock (8-24 s a frame; about
11 of those minutes were lost at the two 30-minute stops before the queue was started again), assembly with
sound and narrator 1 minute. From the fast-forward to the finished 26.5-second film: about 1 hour 30 minutes,
with the picture at 2.8 times the pixels of the cloud mock. All six shots came out as in the cloud cut.

## The whole film as a rough cut (3-4 December)

The film file (`film/omaha.json`, 35 pieces, 3:57.6) was rendered rough on the Mac - every second frame at
640 x 360, 4 samples, three scripts side by side (`film.py sh --shard K/3`) - and assembled with sound and the
narrator by `board.py`.

| | Measured |
|---|---|
| Rough render, 27 rendered shots, 1,933 frames + 1,056 map frames | about 3 hours of wall clock (10-80 frames a minute; the bluff and ship scenes are the slow ones) |
| The same three ship shots on an idle machine | 312 frames in 8 minutes |
| Assembly of the 3:58 cut (grade, captions, 266 sounds, 29 narrator lines) | 3.5 minutes |
| Narration, 29 lines | 2,218 ElevenLabs credits; sea, engine and naval-gun recordings 51 |

What the pass found, none of which a still had shown:

1. **Settings with a negative value never reached ten shots.** `film.py` writes them as `--key=-value`; the
   shot scripts' parser (`ok.args`) only knew `--key value` and took the whole string as a flag name. Camera
   positions of five shots, the exposure of four and a hedgehog position were silently the defaults - two shots
   were the same angle as their neighbours, three late shots a stop too bright - and the stills had been
   accepted that way. Found only because a re-render with a new exposure came out pixel-identical. The parser now
   reads both forms. Rule: after changing a setting, check that the picture changed (a mean brightness or a
   pixel difference is enough), and compare each shot's still with its neighbours' for duplicates.
2. **One setting was wrong all along and the bug had hidden it**: the second machine-gun shot's site put the
   camera inside the bluff (black frame). The film file now keeps the default site, the view that was reviewed.
3. **Foam lines as chalk scribbles.** The swash front and residue arcs are drawn by height above the water; on
   truly displaced megaripples (3 cm = 1.5 m on the 1:50 flat) the contours zigzagged. The displacement now
   fades out in the swash zone (`world_mats.ground_material`).
4. **The limiter did not limit.** `tanh(0.8 m) / tanh(0.8) * 0.89` runs to 1.34 for loud input; the cut clipped
   at one moment. It is now a knee with a real ceiling of 0.89. The AAC encode still overshoots the WAV's peak
   by about 2 dB on gunfire.
5. **Brightness across the film.** A table of each shot's middle frame (mean, linear mean) showed the outliers
   at once; by eye on a contact sheet they had passed.

How the Mac is driven, additions: a session can lose the Mac mid-command (it did once; background jobs there
stop with it) - every script must be restartable, and the state is read from files, never assumed. Large
outputs do not cross from the Mac to the cloud session (a command's output is cut at 29 KB), so a video made
on the Mac can only be watched there.

## Final quality, tested shot by shot before the long render (3 December)

Before a render of days, every shot was rendered once at the final settings (`film.py sh --mode final --probe 1`:
only the middle frame of each shot, one line of seconds per shot) and the 27 frames were read on contact sheets
(`tools/sheet.py`). That one pass of about 80 minutes found what the rough cut at 960x540 could not show:

1. **The open sea was pyramids.** At 1080p the Ocean modifier's surface was sparse spikes on a flat plane. The
   cause was one number: `fetch_jonswap=60` puts the spectrum's peak below the grid spacing, so almost no energy
   lands on the grid (height rms 0.09 m, spikes to 0.9 m). With a fetch of 400 the same sea rolls (rms 0.18 m);
   3,000 and more reads flat, 30,000 foams everywhere. Measured first (`rms`, min, max of the displaced mesh),
   then looked at in a sea-only scene that renders in 39 s instead of the shot's 6 minutes.
2. **No whitecaps, twice.** The modifier's foam is uniform on a gentle sea, so crests are whitened in geometry
   nodes from wave height and a moving noise. The first version never showed: the height was read after Set
   Position, where it includes sea level (-2.24 m), so the term was always zero. Fields are evaluated where
   they are consumed. Found by wiring each intermediate value into the stored attribute and printing its range.
3. **Bow spray as white balls.** Drops of 6-25 mm that lay on the surface for their whole life; now 3-14 mm with
   most near the small end, a finer mist, a slam pulse, and drops die at the surface.
4. **A long lens ran out of memory.** At final detail the two 300 mm machine-gun shots displaced the whole
   terrain truly; over 120 mm the relief is now a bump map (nothing in the silhouette at that distance).
5. **Light transport that could be bought back.** 8 bounces, 1 volume bounce, volume step 2 and adaptive
   sampling at 0.01 against the full settings: no visible difference side by side, 1.5 times faster.

Seconds per frame at 1920x1080, 64 samples, on the Mac's GPU (after the scene is built, which costs 17-107 s
once per shot): the run-in 32-79, the ramp and wading shots 66-82, the bluff and gun shots 75-152, the wide
beach shots with hundreds of men, smoke and fire 180-370. Over the film's 3,866 frames that is about 160 hours.
A shot's cost is its volumes and its crowd, not its geometry; the cheapest way to halve the render is half the
samples, and 1280x720 costs 0.44 of 1080p.

Rules that came out of it:

- Test one frame of every shot at the final settings before the long render; a preview resolution hides
  aliasing-scale faults (the sea) and memory limits (the long lens).
- For a look problem in one element, build a scene with only that element. Twenty variants in the time of two
  full shots.
- When a procedural term does nothing, print its range before changing its constants.
- A render the session drives is cut every 30 minutes; the script is restartable (one `.done` marker per shot,
  existing frames skipped), and each restart costs one scene build and the frame in flight. For a render of
  days, one command in the Mac's own Terminal is the better tool.

## Where a final frame's time really goes (4 December, during the final render)

The 160-hour figure above was wrong, and the way it was wrong is the lesson: it multiplied the time of the
**first** frame of each shot by the shot's frame count. A first frame carries costs the others do not (the GPU
kernels are loaded and specialised once per Blender process: 27-85 s), and nobody had looked at what the
remaining seconds were. Three findings, each measured:

1. **The sea shots were preparation, not rendering.** A run-in frame took 27-75 s of which sampling was 2-5 s.
   The sea (4.5 M vertices, Ocean modifier plus geometry nodes) was evaluated four times a frame and exported
   again, the terrain (4.3 M) re-tessellated every frame. Now both are built at full detail only where the shot's
   cameras look (the union of the view over the shot's frames, widened), coarse elsewhere: 0.5-2 M vertices, the
   same picture (mean difference 0.02-0.17 of 255 on nine shots, `tools/framediff.py`), 5-10 s a frame.
   `OMAHA_FULL_WORLD=1` builds the old way for a comparison.
2. **The combat shots are shading.** With every surface plain grey the ramp frame samples 6 times faster on a
   CPU and 13 times faster on the Mac's GPU. No family is the culprit: hiding the men, the craft, the effects or
   the lights one at a time changes nothing, the world (sand, sea) is the largest single share (a third), fewer
   bounces change nothing, the smoke and haze cost a little. Every material in the film is a deep procedural
   graph (layers of noise, bump evaluated three times). The occlusion and bevel nodes looked guilty (4-8 extra
   rays per shading point) and were not: off, or limited to camera rays (`OMAHA_RT_CAMERA=1`, same picture), the
   time is the same.
3. **The device is an open question.** At 960x540 the Mac's CPU sampled the ramp frame 2.6 times faster than
   its GPU and both together 3 times faster; at 1920x1080 with the final settings both together were slower
   than the GPU alone - measured while the real render was using the same machine, so neither number is clean.
   `OMAHA_DEVICES=gpu|cpu|both` (default gpu) is there for a test on an idle machine: three frames of one sea
   shot and one combat shot each way (`film.py sh ... --probe 3`), read the `STATS` lines.

Tools that came out of it: every final frame logs `STATS` (seconds per renderer phase); `film.py sh --profile 1`
(where a frame's time goes besides sampling) and `--profile 1 --profile_samples 8` (one frame, sampling seconds
with volumes off, surfaces grey, each material and each family off; `--profile_devices 1` compares devices);
`--probe N` renders N frames from the middle of each shot; `tools/framediff.py` says whether a change altered
the picture.

Rules:

- An estimate is frames times the **steady** time per frame: render three consecutive frames and use the last.
- Before a render of days, read where one frame's seconds go. Preparation that repeats every frame (modifiers,
  tessellation, export) is invisible in a one-frame test and was most of the sea shots.
- Profile on an idle machine, or in the container. Two renders on one Mac gave timings that swung by half from
  one run to the next, sent me after two causes that were not causes, and slowed the real render.
- One variable at a time, on one fixed frame, with the baseline repeated at the end. The first profile changed
  the frame with every variant and measured the frame, not the variant.
- For the next film: hand-built procedural shaders on everything are the largest render cost. Bake the crowd's
  and the ground's materials to textures, or give distant men and far ground a plain shader.
