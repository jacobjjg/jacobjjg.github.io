# Audio

System id `audio`, update order 70. A fully synthesised soundtrack (Web Audio API; there are no audio files apart from
optional recorded narration). Silent and inert until `start()`; a clean no-op without `AudioContext` and in
`?manual=1` / `?capture=1` (`?noaudio=1` also disables it).

| file | what |
|---|---|
| `index.js` | the system: lifecycle, listener, event scheduling from `app.plan`, voices, music cue and narration plumbing, public API |
| `engine.js` | `AudioEngine` (buses, limiter, one-shot pool, sustained loops, engine voices, beds, radio) and `Music` (the sequencer and instruments) |
| `dsp.js` | every one-shot and loop synthesised in plain JS into `Float32Array`s (32 kHz mono, seeded, deterministic); runs in node |
| `logic.js` | renderer-free logic: acoustics, the one-shot gate, gun / flak schedules, wabun Morse, bells, impact and engine tables, the score's note generator, speech-rate fit, voice choice |
| `narration.js` | recorded files or Web Speech |
| `../../../dev/audio_bench.html`, `tools/pa-audio-bench.mjs`, `tools/pa-audio-check.mjs` | offline render bench + checks |

## Public API (`app.getSystem('audio')`)

```js
await audio.start()                       // create the AudioContext + graph (needs a user gesture); true when ready.  start({ ctx }) accepts an (Offline)AudioContext
audio.suspend(); audio.resume()           // mute + suspend the context / undo (independent of the film's pause)
audio.setVolume(bus, v)                   // bus: 'ambience' | 'engines' | 'weapons' | 'explosions' | 'music' | 'narration', v 0..2
audio.setMusicCue(cue)                    // 'dawn' | 'fleet' | 'tension' | 'attack' | 'elegy' | 'silence' (null = silence); undefined or 'auto' = follow the director
audio.playOneShot(name, { pos, size, gain, surface, bus, delay })
                                          // name: an Impact kind ('bomb_hit', 'torpedo_hit', 'magazine_explosion', ...) or a buffer name of dsp.js SOUNDS;
                                          // pos (global [x,y,z] / Vector3) -> positioned, attenuated, low-passed, delayed by distance / 343 m/s
audio.getState()                          // { started, running, disabled, voices, maxVoices, oneShots, engines, guns, cue, narration, speaking, dropped, fired, jsMs, jsMsMax, settings, volume }
```

Default bus volumes: ambience 0.8, engines 0.8, weapons 0.85, explosions 1.0, music 0.55, narration 1.0.

**Events consumed** (`app.events`): `begin` (HUD opening card -> `start()`), `settings` `{ sound, voice, ... }` (sound off =
fade + suspend everything; voice off = no narration), `play` / `pause` (120 ms fade, then the context is suspended so nothing
scheduled plays on), `seek`, `mode` (pending one-shots and the radio are cancelled; narration stops on mode changes).
Without a HUD or in dev mode the first `pointerdown` / `keydown` starts audio. Hidden tab = paused. No events are emitted.

**Director contract**: `state.music = { cue, start } | null` (cue string as above, or an object with `id`; position in the cue
= `time.doc - start`, so scrubbing lands on the right bar; unknown cue names = silence - note that `script_demo.js` uses
`demo_drone`, which is not a cue). `state.narration = { id, text, start, end } | null`.

## How it decides what sounds

- **Listener** = `app.camera` (position, orientation for stereo pan, velocity per sim second for Doppler).
- **One-shots** fire only while `time.playing && !time.jumped && dSim > 0 && 0.25 <= scale <= 4` (`logic.oneShotsAllowed`).
  Each frame the window `[previous sim, sim)` is scanned: `plan.impactsBetween`, the heavy AA guns' deterministic shot
  schedules, the flak bed, the two radio messages and eight bells. A sound is scheduled `distance / 343` sim seconds later
  (divided by the time scale): an explosion 2 km away is heard 5.83 s after the flash (bench: 6.84 s for an event at 1.00 s).
  In time-lapse, bullet time, reverse or after a seek nothing fires and the engines / weapons / explosions buses are gated
  shut; ambience and music carry on. After a **cut with continuous sim time** (the director marks cuts as jumps) the sounds
  still in flight or still ringing from the last 16 s are re-derived for the new camera position and resumed at the right
  offset, so an explosion's roll carries across the cut. After a real seek nothing from the past is heard.
- **Distance**: gain `1 / (1 + (d / d0)^1.15)` with a reference distance per source (bomb 380 m x sqrt(size), magazine 2.6 km,
  engine 150 m, machine gun 130-220 m); air absorption as a low-pass, 10 kHz at 250 m, 3.2 kHz at 1 km, 0.5 kHz at 5 km;
  sources behind the camera lose a little more treble. Slow motion lowers pitch gently (`scale^0.3`).
- **Voices** (budget 40): 8 beds (wind, sea wash, lapping, slipstream, fire roar, fire crackle, formation drone, radio) +
  up to 8 engine voices + 12 one-shots + 3 automatic-weapon loops + 8 music voices (+1 for a melody note). When the one-shot
  pool is full the quietest voice is stolen, or the new sound is dropped if it is quieter than all of them (`state.dropped`).
- A limiter (-9 dB, 12:1) and a soft brick wall keep the sum below full scale; an 18 Hz high-pass removes any offset.

## The sounds

Everything below is synthesised; nothing is sampled. Buffers: 12.6 MB of 32 kHz mono floats, rendered once at `start()`
(about 0.7 s of main-thread time in total, one buffer per task).

| sound | design |
|---|---|
| **Radial engine** (per aircraft, nearest 8) | Two custom periodic waves plus noise. *Propeller*: fundamental at the blade-pass frequency (crank rpm x reduction x 3 blades, 55-75 Hz) with ten falling harmonics. *Exhaust*: fundamental at the crank half-order (16-20 Hz) with energy at the firing order (cylinders / 2 per rev: 250 Hz for a 14-cylinder, 147 Hz for the 9-cylinder Cyclone) and weaker uneven half-orders, which gives the loping throb of a radial (the V-12 Allison table is smoother). *Rasp*: white noise ring-modulated by the exhaust wave through a band-pass. rpm follows the flight phase and speed (a dive overspeeds the propeller: the rising howl), each aircraft is detuned up to 3 % so neighbours beat. The voice hears the aircraft where it was `d / c` ago and is Doppler-shifted by `(c - v_listener.n) / (c - v_source.n)` |
| **Formation drone** | six detuned propeller-wave oscillators (70-74 Hz and 142-147 Hz) + band-passed brown noise: slow beating. Level follows the distance-weighted number of aircraft within 6 km |
| **Bomb on a ship** (`bomb_ship_s/l`) | 1 ms shock, high-passed noise crack (35-50 ms), sine thump sweeping 95 -> 38 Hz, three damped hull modes (150-515 Hz), low-passed brown-noise roll with a slow wobble, a sprinkle of metallic fragments. The large (800 kg) version is lower, longer and has a second inner detonation 110 ms later |
| **Bomb on the ground** (`bomb_ground_s/l`) | dry crack, earth thump, roll, a falling band of dirt hiss and 3-4 s of noisy debris clicks |
| **Bomb / shell in the water** (`bomb_water`, `shell_splash`) | muffled thud, the column: band-passed hiss sweeping upward over 0.7 s and decaying, then tonal droplets as it falls back |
| **Torpedo hit** | heavy double blow (shock, then the gas bubble 190 ms later), 62 -> 26 Hz thump, hull modes at 96-262 Hz, long roll, a 1 s rising column and 4 s of fall-back |
| **Magazine explosion** | sharp first concussion, a 1.5x greater second one 0.42 s later, 58 -> 21 Hz thump with a 0.85 s decay, and a roll of five successively duller, later returns (2.1 .. 9.6 s) under falling debris: 15 s in all |
| **Aircraft crash** (`crash`, `crash_water`) | tearing-metal clicks and high body modes, then a soft-attack low whoomp (fuel); the water version replaces the fire with a splash |
| **Depth charge** | sub thump with no crack, plume 0.7 s later |
| **Heavy AA gun** (`gun_heavy`: 5 in; 3 in = same at 1.28x) | hard muzzle crack (22 ms), 150 -> 55 Hz chest thump, a slap-back echo at 0.31 s. Each site within 2.5 km fires on a deterministic schedule (`logic.gunShots`: shot k near `k / rate`, fires when a hash < activity) |
| **Automatic weapons** (loops) | per shot: band-passed noise crack, a short thump, a faint action click. `mg77_loop` 15 rounds/s (Type 97 7.7 mm), `cannon20_loop` 8.5 rounds/s, heavier and duller (Type 99 20 mm; used for strafing A6Ms), `mg50_loop` 9 rounds/s (.50 M2; 1.1 in = same at 0.62x). Loudest three sources: `plan.strafes` (at the aircraft) and automatic AA sites within 1.8 km, gated in 1.9 s bursts by activity |
| **Flak bed** | AA beyond 1.5 km is summed into a rate; `logic.flakPops` turns it into soft low-passed pops (`flak_pop`) with random pan |
| **Fire** | *roar*: brown noise through a 340 Hz low-pass fluttered at 5.3 and 0.9 Hz; *crackle*: 34 noisy snaps/s at 1.2-6.5 kHz plus 3.5 heavier pops/s. Level = root-sum-square over `plan.firesActive` of intensity x radius x distance gain, panned to the weighted direction |
| **Ambience** | *wind*: band-passed noise, centre 260 Hz at the surface rising with height and listener speed, gusting; *sea wash*: low-passed brown noise + hiss under two slow swell LFOs (open water, near the surface); *harbor lapping*: irregular soft band-swept laps with an occasional slap and drip (sheltered water, low); *slipstream*: high-passed noise when the camera flies. Mix from height above the surface, water / land and distance to shore (`logic.ambienceMix`) |
| **Radio** | 760 Hz CW through a narrow receiver filter with band noise while the carrier is up. 07:49 `ト ト ト` (to = `..-..`, nine times); 07:53 `トラ トラ トラ` twice (ra = `...`); wabun code, 17 wpm. Routed to the music bus (it is an editorial sound, not positioned) |
| **Eight bells** (08:00) | ten inharmonic partials of a struck bell (810 Hz prime, hum an octave below, tierce 1.18) with a clapper click, rung in four pairs from the nearest US ship within 2.5 km (else Ford Island) |
| **Score** | see below |

## Music

Original and restrained; generated bar by bar from a hash of (cue, bar index) (`logic.cueBar`), so the same film time always
gives the same notes. Cues cross-fade over 2.5 s; a hall (generated impulse response) glues the instruments.
Instruments: string pad (detuned saws, one voice per chord), bass, a soft horn with delayed vibrato, a breathy end-blown
flute with a pitch scoop, a struck bell tone, a large low drum and a wood tick.

| cue | character |
|---|---|
| `dawn` | 46 bpm, D major: add9 / major-seventh pads changing every two bars, sparse rising horn notes from the pentatonic, an occasional high bell |
| `fleet` | 58 bpm: D drone, a slow drum, a breath-flute line in a five-note D scale with flattened second and sixth, open-fifth pad |
| `tension` | 72 bpm: a clock-like tick, high minor-second pads swelling over eight bars, a pulsing low D, a drum on every fourth bar |
| `attack` | 126 bpm: a low eighth-note ostinato around D, drums, minor chords every two bars, a long horn note every fourth bar - kept under the effects |
| `elegy` | 48 bpm: an eight-bar chorale in D minor (i - VI - III - VII - iv - i - V - i) with a slow horn melody and a bell at the head of each phrase |
| `silence` | fades the music out |

## Narration

`assets/audio/narration/manifest.json` (optional): `{ "base": "assets/audio/narration/", "files": { "<line id>": "n_001.mp3" | { "file": "...", "gain": 1 } } }`.
The manifest is read when the system initialises (one GET, no HEAD probe), before the viewer's click. The current line and
the next two (within 45 documentary seconds) are fetched ahead of time: bytes before the AudioContext exists, decoded once
it does (10 decoded buffers kept). A listed line plays on the narration bus from the offset `time.doc - start`; while its
file is still on its way the line waits and then starts at the right offset (it does not fall back to speech). A playing
line follows the picture: a speed change retunes it, a drift over 0.6 s (a context the browser held back) restarts it at
the right offset. A pause stops a recorded line and the resume starts it again at the picture's offset (the context is
only suspended 220 ms after the fade). Seeks come from the app's `seek` event (or the clock running backwards): a slow
frame is not a seek. After a seek the line starts on the next frame, in step with the picture. The manifest and the line
files are fetched with a timeout and retried (3 tries); a line whose file failed is spoken by Web Speech that time and its
file is tried again after 15 s; a manifest that failed for a network reason is retried in the background. The narrator does not wait for the effect buffers: `start()` opens the narration bus first
(`voiceReady`), so lines play while the sounds are still being made.

Only a line with no recording, or whose recording failed to load, is spoken with the Web Speech API (when the viewer's
`voice` setting is on): the best English
voice is chosen deterministically (`logic.pickVoice`: preferred names, then en-US / en-GB, ties by name), the rate
(0.8-1.4) is fitted to the line's window, and a line is not started more than 1.2 s / 30 % late. Pause -> `speechSynthesis.pause()`,
resume -> `resume()`; a jump of the documentary clock, a mode change or the next line cancels; `cancel()` always precedes
`speak()`, so two lines never overlap. A camera cut does not interrupt a line. While a voice is audible the other buses are
ducked to 42 % (100 ms attack, 450 ms release).

## Performance (measured, headless Chromium)

- JS per `update`: 0.03-0.08 ms for single scenes, 0.13 ms with 45 aircraft, 0.22-0.24 ms in the stress mix (30 aircraft,
  27 impacts, 60 AA sites, fire, music); live app with the battle plan as it stood at build time (167 flights, 387 impacts) 0.09-0.30 ms. Budget 0.7 ms. Single frames
  after a seek reach 1.5-3 ms (full rescan of flights and AA sites).
- Voices: 8 (idle beds) .. 37 in the stress mix (budget 40), 84 one-shots stolen or dropped there by design.
- Flight and AA-site distances are refreshed in slices (24 flights, 20 sites per frame); fire and ambience at 10 Hz.

## Testing

```
node --import ./tools/node-three.mjs tools/pa-audio-check.mjs      # logic + every buffer: peak, RMS, DC, clipping, determinism, loop seams, Morse, schedules, score
node tools/pa-audio-bench.mjs --out /path/dir [--filter music]     # 51 offline renders through the real system + a live smoke test of the app; writes spectrogram sheets
```
The bench (`dev/audio_bench.html`, also usable by hand: Run, then select a name in the table to hear it) drives the real
`AudioSystem` frame by frame on an `OfflineAudioContext` with a fake app and asserts: no clipping (peak < 1), |DC| < 0.004,
not silent, arrival times within 0.12 s of `t + d / 343`, gates (time-lapse, seek) silent with 0 one-shots, the cut case
resumes the roll, <= 40 voices, < 0.7 ms JS per frame. The live test loads `index.html?dev=1&play=1&sys=battle,audio`, starts a
real context and checks play / pause (suspended) / resume / seek / API / settings without app errors.

## Limitations

- Nobody has listened to it: the build machine has no audio output. Levels, spectra and timing are verified; whether the
  engines, explosions and the score *sound* right needs ears and probably a round of tuning.
- The 0.7 s of buffer synthesis at `start()` runs on the main thread (longest single buffer about 90 ms); a Worker would hide it.
- Web Speech cannot be routed through the graph: its level is only `utterance.volume`, and voices differ per browser / OS.
- Browser rules: the context is created in the viewer's click on the opening card. iOS mutes Web Audio with the ring /
  silent switch unless a media element is playing: `navigator.audioSession.type = 'playback'` is set (it works in a
  top-level page, not from a cross-origin iframe such as the published preview), and on iOS a looping silent `<audio>`
  element (an in-memory 0.5 s WAV) is started in the same click and kept playing while the film's sound is on. A context
  the browser keeps suspended is resumed on the next click / tap / key (that click does not also pause the film: the
  HUD's `_swallowTap`), and after 1.5 s the HUD says so ("The browser is holding the sound back - click or tap anywhere to
  turn it on"). Not checked on a real iPhone.
- No occlusion, no cockpit / interior filtering, no reverberation for diegetic sounds (only the built-in returns of the
  magazine explosion and the heavy gun). One-shots are not Doppler-shifted and their delay is fixed when the event happens.
- Engine timbre varies only by cylinder count (14 / 9 / V-12), rpm, propeller gearing and number of engines.
- Music keeps its own tempo when the documentary plays at a rate other than 1; each pause costs about 0.2 s of music-to-picture
  drift, corrected by a short restart of the cue once it exceeds 0.8 s.

## Tables updated in fw2 (logic.js only)
- `impactSound('ramming', ...)`: a hull collision (Monaghan ramming the midget submarine, 08:43:05) plays the existing
  `crash_water` voice (tearing metal + water rush) at rate 0.6 (a destroyer's stem, lower and longer than an aircraft), gain
  0.75, d0 320 m - never an explosion.  Before, an unknown kind fell through to the bomb default.  Every Impact kind in the
  plan now has an explicit sound (`tools/fw2-probe.mjs` lists them).
- `ENGINES` has `b17d`, `b17e` (as `b17`: four R-1820s) and the types the plan has only on the ground (b18, a20, j2f, sb2u,
  os2u, soc, civil / cub), so every aircraft type of the plan has an entry; `strafeGun` treats every `b17*` as a .50.
  The civil light aircraft (a direct-drive flat four, ~75 Hz firing) is voiced as a six so its firing frequency stays inside
  the 100-320 Hz the engine voice is built for (`pa-audio-check`).

## Reconstruction notes

- Radio times (07:49 "To, To, To", 07:53 "Tora, Tora, Tora") are from `research/chronology.md` / `warnings.md` (high /
  confirmed). The keying speed, tone pitch, number of repetitions and the 0.4 s lead-in are invented (`"basis": "interpolated"`).
- Eight bells at 08:00 is ordinary watch routine; no source in `research/` says a particular ship struck them during the
  attack (`"basis": "interpolated"`).
- Engine rpm, reduction ratios and blade counts (`logic.ENGINES`) and the rates of fire (`logic.GUNS`, gun loops) are
  typical service figures quoted from memory, not from the dossiers; treat them as estimates.
- All explosion designs are interpretations: the film of the attack is silent. The brief asked for the magazine explosion as
  a double concussion with a long roll; survivor accounts (as I recall them, unverified against `research/`) more often
  describe a deep "whoom" than a sharp crack, so the crack may deserve to be softened when someone can listen.
- Distances are compressed for audibility (levels fall as about 1/d^1.15 from generous reference distances); the speed of
  sound is 343 m/s (20 degC; about 346 m/s at that morning's temperature - the difference is 50 ms per 2 km).
- The score is original and quotes no period music.
