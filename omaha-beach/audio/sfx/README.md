# Weapon and battle sounds

Generated with ElevenLabs sound effects v3 (`eleven_text_to_sound_v3`), one take each, 17 credits a take.
`tools/soundmix.py` cuts and places them.  Nobody can listen inside this pipeline - only onsets, levels, spectra
and rates of fire are measured - so the takes are judged by the user from an audition reel
(`python3 omaha-beach/tools/audition.py OUT.mp4`: each take alone under a lettered card).

| File | Prompt |
|---|---|
| `mg42_bursts.mp3` | German MG42 machine gun firing a six-second series of short bursts outdoors on an open beach, extremely fast cyclic rate like tearing canvas, 1200 rounds per minute, sharp dry cracks with open-air echo off a bluff, no music, no voices |
| `m1_garand_shots.mp3` | M1 Garand rifle, five loud single aimed shots fired outdoors at irregular intervals over six seconds, sharp crack with open-air echo, ending with the metallic ping of the empty clip ejecting, no music, no voices |
| `mortar_burst.mp3` | A single mortar shell exploding on a wet sand beach close by: a very short incoming whistle, a heavy concussive blast, then sand and debris raining down for two seconds, outdoors, no music, no voices |
| `incoming_rounds.mp3` | Incoming machine-gun bullets on a beach heard from the receiving end: supersonic cracks snapping past close overhead, rapid thuds of bullets striking wet sand and splashing into shallow water, occasional ricochet whine off steel, five seconds, no music, no voices |
| `battle_ambience.mp3` | World War Two beach battle ambience heard from the sand: continuous distant machine-gun fire and rifle shots, low rumble of naval gunfire and far explosions, surf breaking, wind, indistinct shouting of men far away, twelve seconds, steady with no single loud event, no music |
| `ramp_drop.mp3` | Inside a steel landing craft at sea: diesel engine throbbing and waves slapping the hull, then the heavy steel bow ramp is released, chain rattling, and slams down into the water with a huge metallic clang and splash, bullets ringing off the steel, six seconds, no music, no voices |
| `m1_single.mp3` | One single M1 Garand rifle shot fired outdoors close to the microphone, a loud sharp powerful crack with a long rolling echo across open ground, then silence, no music, no voices |
| `shell_burst_heavy.mp3` | A deep heavy artillery shell explosion on a beach, massive low-end boom that shakes the ground, followed by sand and debris raining down, cinematic war film sound, four seconds, no music, no voices |
| `mg42_distant.mp3` | A German MG42 machine gun firing three short bursts heard from 300 metres away across an open beach, extremely fast rate of fire like tearing cloth, clear and punchy with a slapback echo off a bluff, six seconds, no music, no voices |
| `craft_fire.mp3` | A large fuel fire burning on a wrecked steel boat in shallow surf: roaring and crackling flames, popping, small waves washing around the hull, eight seconds, steady, no music, no voices |

What came back (measured): the MG 42 take is one burst of about 1.9 s at roughly 15 rounds a second (the mixer
plays it 1.2 times faster); the M1 take has two shots, not five; the ambience is four groups of bursts with
silence between them, so the mixer lays filtered noise (wind and surf) under it.

The second batch (measured): `m1_single` is one shot 0.18 s in with a long echo; `shell_burst_heavy` starts on the
blast and has more than twice the low end of `mortar_burst` (30 % of its energy under 200 Hz against 13 %);
`mg42_distant` is one two-second burst at 11 rounds a second - too slow for an MG 42, so it is not used.

Verdicts by ear (the user's):
- 2026-12-03, first mix of the combat cut: "It only sounds good in this portion" - the bluff shot, where the
  `mg42_bursts` take plays clean and loud in sync with the muzzle flash.  Everywhere else the same take had been
  low-passed to 1.2 kHz, dropped 7 dB and laid under `incoming_rounds`.  Since then every machine-gun burst is the
  clean take (distance = level, a mild low-pass and a slapback echo), `incoming_rounds` is out of the cut, the M1
  shots are `m1_single`, close bursts are `shell_burst_heavy`, and the bed carries the ambience take far lower.
  Which of the other takes are good is still open (audition reel sent the same day).
- 2026-12-03, the remix (and the audition reel with it): "That's good".  The mix rule stands; no take was named
  as bad.
