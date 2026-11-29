# Recorded narration

The film's narrator, recorded line by line with ElevenLabs. The audio system (`src/systems/audio/narration.js`) plays a
line from here when `manifest.json` lists it and falls back to the browser's speech synthesis when it does not.

| file | what |
|---|---|
| `voice.json` | the voice, the model, the flow the generations land on, the audio targets, the measured pace |
| `pronounce.json` | spoken-text overrides: clock times, phrases, names (synthesis only; subtitles keep the script's spelling) |
| `lines.json` | the narration lines of the current script with their slots (written by `tools/narrate-lines.mjs`; never edit) |
| `state.json` | the ledger: every recording, the text it was made from, where it came from, what it measures |
| `manifest.json` | what the film plays: `{ "base": "assets/audio/narration/", "files": { "n_001": "t_<take>.mp3" } }` (appears with the first recorded line) |
| `t_<take>.mp3` | one line: mono, 44.1 kHz, 96 kbit/s, -18 LUFS, true peak under -1.5 dB |

## Voice

- **Chuck Miller - Deep, Raspy, American**, voice id `HIGUfNOdjuWQwwapnTRW` - chosen by the user from the second audition round (clip A, as recorded, no pitch shift).
- First audition, not used: **Christian - Warm Documentary Narrator**, voice id `KMLpM4tgKxYUlv81Ue0p` (ElevenLabs voice library; American, low baritone,
  measured, warm without theatre). Runner-up, should it not please: Michael - Deep Documentary Narrator, `ZuYe1w4DF55rHtH80pN1`.
- Model **`eleven_v4`**, one take per line (`generations_count: 1` - the tool's own default is 2 and would double the cost),
  no voice settings (the model's defaults; `stability` 0.7 or more is the lever if lines differ too much from one another).
- 1 credit per character sent. The whole script as it stands is printed by `narrate-lines.mjs` (about 14,700 characters on
  29 November; 20,000 characters = 20,000 credits).
- All generations land on one flow, "Documentary narration" (`voice.json` `flowId`).

## How the film uses a clip - and why length matters

A clip starts at the line's `start` and is **stopped at the line's `end`** (a 30 ms fade): the director reports no narration
after `end`, and the audio system cancels the clip. A clip whose speech is longer than its slot (`end - start`) loses its
last syllables. Slots are sized by the script at 2.6 words per second plus 0.45 s; the audition measured this voice at
**2.32 words per second all in** (2.69 between pauses, 0.34-0.52 s after a sentence, 0.12-0.17 s at a comma), so lines of
two or three sentences tend to run a few tenths over. Three ways out, in order of preference:

1. the script gives those lines more time (`narrate-lines.mjs --forecast` before recording, `narrate-check.mjs` after);
2. `narrate-ingest.mjs --fit`: shortens the pauses inside the clip (never below 0.30 s), then speeds it up with the pitch
   kept (never more than 6 %) - only for clips that would overrun, only as much as needed;
3. the audio system lets a file finish when no other line is due (`room` in `lines.json` is the time to the next line).

## Spoken text

`tools/narrate-lib.mjs` `speak()` turns a line of the script into the text that is sent:

- clock times are written out: `07:55` -> "oh-seven fifty-five", `08:00` -> "oh-eight hundred" (`pronounce.json` `clock`:
  `military` | `plain` ("seven fifty-five", "eight o'clock") | `keep`);
- `replace`: literal phrases - "To, to, to" -> "Toh, toh, toh"; `1208` -> "twelve oh eight";
- `names` with `"apply": true`: the model reads IPA between slashes (`Ewa` -> `/ˈɛvə/`); models other than
  `eleven_v3` / `eleven_v4` get the `respell` instead. Entries with `"apply": false` are the reference pronunciation of
  names the voice is expected to know (Oahu, Nagumo, Fuchida, Yamamoto, Akagi, Kaga, Tora): switch one on if a listener
  finds it wrong.

Other figures (years, counts, "B-17") are left to the model. `narrate-lines.mjs --digits` prints every line with figures
next to its spoken form; `--names` lists the capitalised words and marks the ones an override covers.

## The ledger

`state.json`: `lines` (`lineId -> { textHash, spoken, voiceId, model, flowId, generationId, take, file, seconds, speech,
slot, overrun }`), `takes` (the recordings themselves, by take key), `pending` (generations started and not yet ingested),
`auditions` (samples; their spend is on record too).

- `textHash` = the line's text in the script. `take` = spoken text + voice + model; it names the file.
- A line is generated only when no take exists for its `textHash` with this voice and model. Line ids are sequence
  numbers and shift when a line is inserted: `narrate-plan.mjs --sync` finds every recording again by its hash and
  rewrites the manifest, at no cost.
- A line whose text changed is taken out of the manifest by `--sync` (it is spoken by the browser until recorded), so the
  film never plays words the subtitle does not show.
- Paying twice takes an explicit flag: `--respoken` (pronunciation override edited) or `--rerecord id` (a bad take).
- Ingesting is free and repeatable; only generating costs. `speech` = where the last sound ends in the clip;
  `overrun` = `speech - slot` when positive.

## The full run

Working directory: `pearl-harbor/`. `NARRATION_SCRATCH=<a scratch folder outside the project>` for downloads and work files.

```
node --import ./tools/node-three.mjs tools/narrate-lines.mjs --forecast --digits --names   # 1. the lines of the final script
node tools/narrate-plan.mjs --sync                                                         # 2. link what exists, drop what changed
node tools/narrate-plan.mjs                                                                #    how much there is to generate
node tools/narrate-plan.mjs --next 8 --json                                                # 3. the next batch of jobs
```

4. For each job, one call of the connector's `creative_generate_speech` with exactly the job's `flow_id`, `model_id`,
   `voice_id`, `prompt` and `generations_count: 1`. The call returns `node_id` and `session_ids` when the generation
   *starts*. **At once**, before anything else:
   `node tools/narrate-plan.mjs --started <id> --flow <flow_id> --sessions <session_id> --node <node_id>`
5. Poll `creative_get_flow_run_status` with the `flow_id` and the batch's `session_ids` (up to 20 in one call), waiting
   `poll_after_seconds` between calls, until `all_completed` or `has_failures`.
6. For each finished generation, its audio is at `generations[].content_url` (the same address as `media[].url` and
   `media[].master_url`): a signed https URL on `elevenlabsusercontent.com`, `.../content_generation/<session id>/<generation id>/content.mp3`,
   128 kbit/s MP3, valid for about two hours (a later status call gives a fresh one). Then
   `node tools/narrate-ingest.mjs --url "<content_url>" --fit`
   which downloads it, finds its line through the session id, and writes the MP3, the ledger and the manifest.
7. `node tools/narrate-check.mjs --problems` after every batch; repeat from 3 until `narrate-plan.mjs` says 0 to generate.
8. At the end: `node tools/narrate-check.mjs --probe`, hand the OVER rows to the script's editor, and have someone
   listen - first to the lines marked `pace?`, then to every line that carries an override (`lines.json` `overrides`).

Rules that are not negotiable:

- **Never call the generation tool again to retry.** A second call is a second, charged generation. If the session is
  interrupted, `narrate-plan.mjs` lists the pending generations with their flow and session ids: poll those.
- If a generation is reported failed, stop and say so; `narrate-plan.mjs --failed <id>` (which allows a new generation of
  that line) is run only once whoever pays has agreed.
- If the download is refused by the network proxy, `narrate-ingest.mjs` prints the host name and exits 3. Report the
  host; do not retry, do not route around it. The audio stays on the flow and can be fetched later at no cost.
- Nothing that identifies the user goes into flow names, prompts or requests. The prompt is the line's spoken text and
  nothing else. The signed URLs carry a workspace id: they are not written to any file here.

## Re-recording changed lines

After the script changed: steps 1 and 2 above. `narrate-plan.mjs` then lists only lines whose text is new; steps 3-7
record those. Unchanged lines keep their recordings even when their ids, shots or times moved (`--sync` also refreshes
`slot` and `overrun`; if a re-timed line no longer fits, ingest its saved download again with `--force --fit`, or fetch it
again from the flow - the ledger has its flow, session and generation ids).

- A name sounds wrong: edit `pronounce.json`, run `narrate-lines.mjs`, then
  `narrate-plan.mjs --next 8 --respoken --json` lists the affected lines (marked `paysAgain`).
- One take is bad: `narrate-plan.mjs --next 1 --rerecord n_042 --json`, `--started ... --rerecord`, and
  `narrate-ingest.mjs ... --force`.
- Another voice or model: edit `voice.json`; every line then needs a new take (the old ones stay in the ledger).
- `narrate-plan.mjs --prune` deletes recordings that no line of the current script uses.

## The audition (29 November 2026)

One generation, 228 characters = 228 credits, flow `bwDvLnh1SyWb1OfoAduN`, generation `iQTb6T2TOHqfI0dr5gio`:

> Sunday, the seventh of December, 1941. North of Oahu, six carriers of the Kido Butai turn into the wind. 06:20.
> Commander Mitsuo Fuchida leads 183 aircraft south, toward Kaneohe, Ewa and Pearl Harbor.

sent with "Oh-six twenty." and IPA for Kido Butai, Kaneohe and Ewa. Result after ingest: 17.03 s, speech ends at 16.84 s,
39 words as the script counts them = 2.32 words/s; median pitch about 117 Hz; -18.0 LUFS, true peak -1.7 dB.
The timing of each phrase is what the words should take, so nothing was spelled out or skipped - but **nobody has
listened to it**: the build machine has no audio output and no speech recogniser. Whether the IPA names and
"oh-six twenty" sound right needs ears before the full run.

### Second round: deeper, raspier (same day)

The listener asked for a deeper, raspier voice. Two more auditions of the same text, same model, 228 credits each
(`state.json` `auditions`): **A** Chuck Miller - Deep, Raspy, American (`HIGUfNOdjuWQwwapnTRW`, generation
`rBbdRPlcvemltSztcDZ4`) and **B** Fortune-Deep Raspy Narration Storyteller (`9hIc6Q4DjdpE5CcN4R6z`, generation
`tGubl5FrTaGrPlisYD81`). `voice.json` was left alone until one is chosen.

| | median pitch | pace, all in | between pauses | clip |
|---|---|---|---|---|
| Christian (first audition) | 115 Hz | 2.32 words/s | 2.69 | 17.0 s |
| A Chuck Miller | 111 Hz | 2.24 words/s | 2.76 | 17.7 s |
| B Fortune | 124 Hz | 2.08 words/s | 2.69 | 19.0 s |

Worth knowing before another round: the library preview clips of these voices measure 82-94 Hz, but `eleven_v4` read
all three 20-50 % higher. The voice alone does not set the register with this model. Levers not yet tried: the model's
own voice-quality tags (`[deep voice]`, `[raspy]`), a higher `similarity` setting, another model
(`eleven_multilingual_v2`, `eleven_v3`), or lowering the pitch in ingest (free; 2 semitones takes A to 99 Hz).

## Machine listening check (29 November 2026)

No person had heard the recording, so `tools/narrate-listen.py` ran an offline recogniser (pocketsphinx, its bundled
US-English model) over all 158 clips. It compares what it hears with the spoken text, and measures each clip's start
and end with ffmpeg.

- **No clip is cut short or cut off:** every clip ends in silence (the last 60 ms below -45 dB). Speech starts 40-90 ms
  in, so no clip starts mid-word.
- **No clipping:** peaks are 0.60-0.84 of full scale.
- **The words are there:** the recogniser's median word match is 0.79. Every miss checked is a recogniser error
  (proper nouns, homophones, "oh-eight" heard as "oh wait"), not a missing or added word.
- **Pace outliers:** `narrate-check` lists n_006, n_056, n_060, n_094 and n_118 as far from the voice's usual pace.
  All five are complete. The recogniser hears n_006 and n_094 word for word.
- **Not checked:** how proper nouns are pronounced (Kaneohe, Haleiwa, Kolekole, fo'c'sle, Chuichi, Kido Butai,
  Hitokappu). A weak recogniser cannot judge that; a person should listen to those lines.

## Limits

- Lines are generated one by one; the model does not hear the previous line, so tone and pace can differ a little from
  line to line.
- The pace figures come from one 17 s sample.
- A re-record of unchanged text keeps its file name: a browser may play the old file until its cache expires.
- `state.json` and `voice.json` are published with the site; they hold ElevenLabs flow, session and generation ids
  (no credentials, no account or workspace identifiers).
