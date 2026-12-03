# Weapon and battle sounds

Generated with ElevenLabs sound effects v3 (`eleven_text_to_sound_v3`), one take each, 17 credits a take.
`tools/soundmix.py` cuts and places them; nobody has listened to them inside this pipeline yet - only their
onsets, levels and spectra were measured.

| File | Prompt |
|---|---|
| `mg42_bursts.mp3` | German MG42 machine gun firing a six-second series of short bursts outdoors on an open beach, extremely fast cyclic rate like tearing canvas, 1200 rounds per minute, sharp dry cracks with open-air echo off a bluff, no music, no voices |
| `m1_garand_shots.mp3` | M1 Garand rifle, five loud single aimed shots fired outdoors at irregular intervals over six seconds, sharp crack with open-air echo, ending with the metallic ping of the empty clip ejecting, no music, no voices |
| `mortar_burst.mp3` | A single mortar shell exploding on a wet sand beach close by: a very short incoming whistle, a heavy concussive blast, then sand and debris raining down for two seconds, outdoors, no music, no voices |
| `incoming_rounds.mp3` | Incoming machine-gun bullets on a beach heard from the receiving end: supersonic cracks snapping past close overhead, rapid thuds of bullets striking wet sand and splashing into shallow water, occasional ricochet whine off steel, five seconds, no music, no voices |
| `battle_ambience.mp3` | World War Two beach battle ambience heard from the sand: continuous distant machine-gun fire and rifle shots, low rumble of naval gunfire and far explosions, surf breaking, wind, indistinct shouting of men far away, twelve seconds, steady with no single loud event, no music |
| `ramp_drop.mp3` | Inside a steel landing craft at sea: diesel engine throbbing and waves slapping the hull, then the heavy steel bow ramp is released, chain rattling, and slams down into the water with a huge metallic clang and splash, bullets ringing off the steel, six seconds, no music, no voices |
| `craft_fire.mp3` | A large fuel fire burning on a wrecked steel boat in shallow surf: roaring and crackling flames, popping, small waves washing around the hull, eight seconds, steady, no music, no voices |

What came back (measured): the MG 42 take is one burst of about 1.9 s at roughly 17 rounds a second (the mixer
plays it 1.2 times faster); the M1 take has two shots, not five; the ambience is four groups of bursts with
silence between them, so the mixer lays filtered noise (wind and surf) under it.
