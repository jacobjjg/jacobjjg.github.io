# Pearl Harbor, 7 December 1941: the second attack wave and the Japanese aircraft losses of the whole raid

Research dossier for the three.js reconstruction. Machine-readable companion: `wave2.json` (same directory).

All times are Hawaii local time on 7 December 1941 (UTC-10:30; Tokyo time minus 19h30m). Positions are decimal degrees WGS84, west longitudes negative. Bearings are degrees true. Names are given name first.

## 1. How far to trust this file

**Nothing in this file was checked against a source during this session.** The shared web-search budget was already used up when the work started (every query was refused), and direct fetching was blocked: j-aircraft.com, en.wikipedia.org and navweaps.com did not resolve.

The content therefore comes from two places:

- my recall of the literature listed in section 15;
- facts the sibling files (`wave1.json`, `kido_butai.json`, `warnings.json`, `people.json`) had already checked through search summaries. I reused their numbers wherever the topics overlap so the files agree.

Each JSON record carries a `basis` tag and a `confidence`:

| Tag | Meaning |
|---|---|
| D | Documented: stated in the cited literature, as I recall it |
| R | Reconstructed: my choice between conflicting sources; the conflict is in section 13 |
| M | Modelled: geometry or timing I fitted so that documented anchors are met. Not a historical track |
| X | Copied from a sibling research file |

Read "high" as "well attested in the standard literature as I remember it", not as "verified today".

What is solid, what is weak:

- **Solid:** the composition of the wave (54, 78, 35), the leaders, the targets by type, the launch and attack-order times, the list of ships hit and the times in their action reports, the 29 losses by wave, type and carrier, and the Iida, Nishikaichi, Curtiss and Wahiawa crash events.
- **Weak:** every route between Kahuku and the targets, which carrier's dive bombers attacked which ship, the Ford Island level bombing, crew names for the lost dive bombers, and the crash sites of 15 of the 29 lost aircraft.

## 2. Order of battle

167 aircraft reached Oahu of 171 planned. Lt Cdr Shigekazu Shimazaki of Zuikaku commanded the wave and led the level bombers. There were no torpedo planes.

| JSON id | Role | Carrier | Unit | Count (planned) | Leader | Weapon | Target |
|---|---|---|---|---|---|---|---|
| w2_level_zuikaku | Level bomber, B5N2 | Zuikaku | 6th Attack Unit | 27 (27) | Lt Cdr Shigekazu Shimazaki | 250 kg and 60 kg land bombs | Hickam Field |
| w2_level_shokaku_kaneohe | Level bomber, B5N2 | Shokaku | 5th Attack Unit, 1st and 2nd divisions | 18 (18) | Lt Tatsuo Ichihara | same | NAS Kaneohe Bay |
| w2_level_shokaku_ford | Level bomber, B5N2 | Shokaku | 5th Attack Unit, 3rd division | 9 (9) | Lt Yoshiaki Irikiin (unverified) | 250 kg land bombs | Ford Island NAS |
| w2_dive_soryu | Dive bomber, D3A1 | Soryu | 11th Attack Unit | 17 (18) | Lt Cdr Takashige Egusa, overall dive-bomber leader | one 250 kg bomb | Ships in the harbor |
| w2_dive_hiryu | Dive bomber, D3A1 | Hiryu | 12th Attack Unit | 17 (18) | Lt Michio Kobayashi | same | Ships in the harbor |
| w2_dive_akagi | Dive bomber, D3A1 | Akagi | 13th Attack Unit | 18 (18) | Lt Takehiko Chihaya; second chutai Lt Zenji Abe | same | Ships in the harbor |
| w2_dive_kaga | Dive bomber, D3A1 | Kaga | 14th Attack Unit | 26 (27) | Lt Saburo Makino (killed) | same | Ships in the harbor |
| w2_fighter_akagi | Fighter, A6M2 | Akagi | 1st Fighter Combat Unit | 9 (9) | Lt Saburo Shindo, overall fighter leader | 2 x 20 mm, 2 x 7.7 mm | Hickam |
| w2_fighter_kaga | Fighter, A6M2 | Kaga | 2nd Fighter Combat Unit | 9 (9) | Lt Yasushi Nikaido | same | Hickam, Ford Island |
| w2_fighter_soryu | Fighter, A6M2 | Soryu | 3rd Fighter Combat Unit | 9 (9) | Lt Fusata Iida (killed), then Lt (jg) Iyozo Fujita | same | Kaneohe |
| w2_fighter_hiryu | Fighter, A6M2 | Hiryu | 4th Fighter Combat Unit | 8 (9) | Lt Sumio Nono | same | Kaneohe, Bellows |

Totals: 54 level bombers, 78 dive bombers, 35 fighters.

**Aborts.** Four aircraft short of the plan: one dive bomber each from Kaga, Soryu and Hiryu, and one Hiryu fighter. The type totals are standard; the per-carrier split follows the usual tables. I could not establish whether each one failed to start or turned back.

**Group ids** carry a `w2_` prefix because `wave1.json` already uses `fighter_akagi` and three other ids that would collide.

**Bomb loads of the level bombers** are quoted as either two 250 kg bombs, or one 250 kg bomb with six 60 kg bombs. I could not establish which aircraft carried which.

## 3. Launch and flight to Oahu

- **Launch.** 07:15 (02:45 Tokyo). `kido_butai.json` puts the carriers at 25.169 N, 157.793 W at that minute, steaming about 070 into the wind. That position is dead-reckoned and good to about 20 nm.
- **Departure.** I model the wave formed up and heading south at 07:25 from 25.19 N, 157.74 W. `kido_butai.json` has it gone by 07:30. The difference only changes the cruise ground speed (153 kt against about 165 kt).
- **Course.** About 182 degrees, a few miles east of the first wave's track, aiming for the windward side of Kahuku Point.
- **Cruise.** I use 3,000 m for the level bombers, 3,500 m for the dive bombers and 4,300 m for the fighters, at 125 kt indicated. These are the first wave's figures; I found none for the second wave.
- **Radar.** None. Opana had shut down after 07:39, so there is no radar track of this wave inbound.

## 4. Arrival, deployment and the split

### Documented anchors

| Time | Event | Source |
|---|---|---|
| 08:40 | Wave arrives off Kahuku Point | Fuchida (Proceedings, 1952), via `kido_butai.json` |
| 08:54 | Shimazaki orders the attack (04:24 Tokyo) | Fuchida |
| about 09:00 | First bombs on Hickam, Kaneohe and the harbor; Bellows strafed | US base and ship reports |

### Where the 08:40 point was

I put it at 22.00 N, 157.89 W, 18 nm north-north-east of Kahuku Point, with landfall on the windward coast at about 08:47.

The reason: from a point only 10 nm off Kahuku at 08:40, every group reaches its target three minutes sooner, before the attack order was given. No ship or base records a second-wave bomb before about 08:55.

### Who went which way (modelled)

| Group | Route after landfall | Arrives |
|---|---|---|
| Dive bombers (78) with Akagi and Kaga fighters (18) | Down the windward slope of the Koolau Range, across the crest east of Pearl Harbor at about 21.395 N, 157.845 W, then west to the harbor | Soryu's unit over Halawa at 08:55:47; the others 90 seconds apart behind it |
| Zuikaku level bombers (27) | Laie, Kualoa Point, Kaneohe town, over Nuuanu Pali, Honolulu, out over Mamala Bay, then north-west on 319 degrees over Fort Kamehameha | Hickam 08:59:32 |
| Shokaku level bombers for Ford Island (9) | Same track two minutes behind, continuing on 323 degrees | Ford Island 09:02 |
| Shokaku level bombers for Kaneohe (18) with Soryu and Hiryu fighters (17) | Offshore down the windward coast, turning in from the north-north-east | Kaneohe 08:56 |

The one documented fact about these routes is Fuchida's statement that Egusa's dive bombers came in over the mountains east of Pearl Harbor. The level bombers' approach to Hickam from the south-east rests on US statements that the high-level bombers came in from the sea, and on a Japanese photograph that looks north-west across burning Hickam toward the Navy Yard. An approach from the north-east is the alternative.

### Dive-bomber track (modelled, Soryu's lead aircraft)

| Time | Lat | Lon | Alt m | Note |
|---|---|---|---|---|
| 07:25 | 25.1900 | -157.7550 | 500 | Departure |
| 08:00 | 23.7013 | -157.8250 | 3500 | Cruise |
| 08:40 | 22.0000 | -157.8900 | 3500 | Deployment |
| 08:47:08 | 21.6900 | -157.9350 | 3500 | Landfall east of Kahuku Point |
| 08:49:45 | 21.5800 | -157.9000 | 3500 | Above Punaluu |
| 08:52:31 | 21.4700 | -157.8450 | 3500 | West shore of Kaneohe Bay |
| 08:54:13 | 21.3950 | -157.8450 | 3500 | Koolau crest; attack order |
| 08:55:47 | 21.3750 | -157.9150 | 3500 | Over Halawa, 2.5 nm east of Ford Island; shotai roll in |

Hiryu's unit passes each point 1 min 30 s later, Akagi's 3 min later, Kaga's 4 min 30 s later.

## 5. Level bombers

No level bomber was lost. Fuchida says many were holed.

### Hickam Field: Zuikaku, 27 B5N2, Shimazaki

- **Time:** 09:00 to about 09:04. Hickam's records count this as the third attack on the base.
- **Geometry:** three nine-plane chutai in column about 75 seconds apart, each releasing on its leader. Track 319 degrees. Release height 2,500 m in the JSON; accounts range from 1,500 m (below cloud) to 3,000 m.
- **Result:** patterns across the hangar line, the Hawaiian Air Depot, the consolidated barracks, the parade ground and the baseball diamond, which Japanese planners believed covered fuel storage. Honolulu firemen working beside the hangars were caught in the open: three killed, six wounded (`people.json`).
- **Not established:** which chutai hit which part of the base, and whether any made a second run.

### NAS Kaneohe Bay: Shokaku, 18 B5N2, Ichihara

- **Time:** 08:56 and 08:59 in the JSON. The station's own report says about 08:20 to 08:30, which is before the second wave arrived; I follow the Japanese clock and `people.json`.
- **Geometry:** two nine-plane formations about three minutes apart. Track 211 degrees (modelled).
- **Result:** direct hits on Hangar 1, which burned out with four PBYs inside; craters on the ramp. By the end of the morning 27 of the station's 33 PBYs were destroyed and 6 damaged. Navy dead are given as 17, 18 or 19, plus two civilians.

### Ford Island: Shokaku, 9 B5N2

- **Time:** 09:02 (modelled).
- **Result:** no hangar destroyed. Bombs fell on open ground on the island and in the water off its south-east shore.
- **The dispensary crater.** A bomb cratered the courtyard of the Ford Island dispensary without killing anyone. It is explained either as one of this unit's bombs or as a miss aimed at California, and some accounts time it in the first wave. The modelled 323-degree run passes over 1010 Dock, quay F-3 and the dispensary before reaching the hangars. That is a hypothesis.
- This is the weakest attack record in the file.

## 6. Dive bombers

### What is documented and what is not

Documented: 78 aircraft under Egusa came over the Koolau from the east; cloud and smoke hid much of the harbor; crews attacked the ships that were putting up the most fire; the ships below were hit at the times shown; 14 dive bombers were lost.

Not established here: which carrier's aircraft attacked which ship. Published reconstructions disagree. Older accounts have Egusa's own Soryu unit attack Nevada; later work credits Kaga's. I follow the later reading, and I mark every unit-to-target pairing in the JSON as illustrative.

### Dive profile

Roll-in from about 3,000 to 3,500 m, 50 to 55 degree dive, release at about 450 m. This is doctrine. Several ship reports (Raleigh's among them) describe shallower "glide bombing" under the cloud base, so 45 degrees is used for the attacks north-west of Ford Island.

### Ships attacked, in time order

| Time | Ship | Where | Result | Unit in the model | Confidence in the result |
|---|---|---|---|---|---|
| 09:00 | California | Quay F-3 | One 250 kg bomb, starboard side about frame 59, burst on the second deck; about 50 killed. Ship's report says 08:45 | Soryu (3) | medium |
| 09:02 | Helena | 1010 Dock | Near misses | Hiryu (3) | low |
| 09:03 to 09:08 | Nevada | Under way off the Navy Yard | At least five hits: three on the forecastle, one through the port director platform to the base of the stack, one over the galley amidships | Kaga (16) | medium |
| 09:05 | New Orleans, Rigel | Navy Yard piers | Near misses, fragment damage | Soryu (5) | low |
| 09:05 | Curtiss | Berth X-22 off Pearl City | A dive bomber hit by her guns crashes into the starboard forward crane | Akagi (6) | high |
| 09:06 | Pennsylvania | Drydock One | One hit, starboard boat deck about frame 83, burst in casemate 9 | Soryu (9) | high |
| 09:06 to 09:08 | Cassin, Downes | Drydock One, ahead of Pennsylvania | Bombs on and between the two destroyers; oil fires; abandoned about 09:15 | Soryu | medium |
| 09:08 | Raleigh | Berth F-12 | One bomb through the stern about frame 112, out through the side, burst on the bottom | Akagi (5) | medium |
| 09:08 | Dale and other destroyers | Under way west of Ford Island | Near misses | Akagi (2) | low |
| 09:08 | Maryland and Battleship Row | Quays F-5 to F-6 | Near misses only | Kaga (6) | low |
| 09:10 | Dobbin | Berth X-2, north-east of Ford Island | Three near misses; three or four men killed at the after 3-inch gun | Hiryu (3) | medium |
| 09:12 | Shaw | Floating drydock YFD-2 | Three hits forward: two through the machine-gun platform, one through the port bridge wing | Hiryu (6) | high |
| 09:12 | Curtiss | Berth X-22 | One hit, starboard boat deck, burst on the main deck; 19 to 21 dead | Akagi | high |
| 09:12 | Tangier | Berth F-10 | Five near misses to starboard; three wounded | Akagi (5) | medium |
| 09:15 | Helm | Outside the entrance | Two bombs close off the bow; forward flooding | Kaga (4, with Nevada aground) | medium |
| 09:20 | Honolulu | Berth B-21 | Bomb through the pier edge, burst under water off the port side about frame 40; flooding, no deaths | Hiryu (5) | high |

Hits in this table: Nevada 5, California 1, Pennsylvania 1, Cassin 1, Downes 2, Shaw 3, Raleigh 1, Curtiss 1. That is 15 hits from 78 bombs, about 19 percent, which matches the figure I recall from Zimm.

### What followed

| Time | Event |
|---|---|
| 09:20 | Drydock One is flooded to fight the fires; burning oil rises with the water |
| 09:25 | Shaw abandoned |
| 09:30 | Shaw's forward magazines explode. The bow is destroyed; YFD-2 and the tug Sotoyomo sink |
| 09:31 | St. Louis backs out of Berth B-21 |
| 09:37 to 09:41 | Torpedo warheads and magazines on Downes explode |
| about 09:45 | Cassin rolls off her keel blocks against Downes (time approximate) |
| 10:00 | Oglala capsizes at 1010 Dock from first-wave damage |
| 10:04 | St. Louis clears the channel entrance and evades two torpedoes from a midget submarine |

### Strafing on the way out

After bombing, dive bombers strafed Hickam, Ewa and Wheeler on their way to the rendezvous. The JSON models Soryu and Akagi aircraft at Ewa from 09:12 to 09:33 and seven Kaga aircraft crossing Wheeler in one pass at 09:20. The events are documented; the units are guesses.

## 7. Nevada's sortie

| Time | Event | Lat | Lon | Confidence |
|---|---|---|---|---|
| 08:40 | Under way from quay F-8 | 21.3667 | -157.9480 | high for the time |
| 08:47 | Passing Arizona | 21.3640 | -157.9489 | low |
| 08:52 | Passing Oklahoma and West Virginia | 21.3605 | -157.9530 | low |
| 08:56 | Abeam California, turning west | 21.3572 | -157.9565 | low |
| 09:00 | Off 1010 Dock; dive bombers begin | 21.3550 | -157.9612 | low |
| 09:04 | Abeam the floating drydock, being hit | 21.3538 | -157.9638 | low |
| 09:10 | Aground at Hospital Point | 21.3487 | -157.9662 | medium for the time |
| 10:45 | Moved by tugs to Waipio Point | 21.3510 | -157.9735 | low |

- **Attackers:** 14 to 18 dive bombers (Zimm). The JSON uses 16.
- **Hits:** at least five (NHHC and the Bureau of Ships damage report); six to ten in other accounts. The minute assigned to each hit is a model spread between "about 09:00" and the 09:10 grounding. Frame numbers are from memory of the damage report and should be checked before close-up rendering.
- **Casualties:** 50 dead in the NPS table; 60 killed and 109 wounded in the common total.
- **Positions** are my estimates along the channel. The ship-position dataset should own this track; the JSON attacks carry `targetId: "nevada"` so bombs can be attached to the moving ship.

## 8. Fighters

No American fighter was airborne over Pearl Harbor when the wave arrived, so all four units went down to strafe.

| Field | Unit | Time | Passes | Note |
|---|---|---|---|---|
| Hickam | Akagi, 9 (Shindo) | 09:02 to 09:14 | 3 | After the level bombers. Shindo then circled the harbor to assess damage. No losses |
| Hickam, Ford Island | Kaga, 9 (Nikaido) | 09:03 to 09:15 | 3 | Two lost; where and how is not established |
| Kaneohe | Soryu, 9 (Iida) | 09:00 to 09:14 | 4 | Iida's crash, then the P-36 fight. Three lost |
| Kaneohe | Hiryu, 8 (Nono) | 09:00 to 09:03 | 1 | Then to Bellows |
| Bellows | Hiryu, 8 | 09:04 to 09:18 | 5 | Whiteman and Bishop shot down; Christiansen killed boarding. One lost later (Nishikaichi) |

### Iida at Kaneohe

Lt Fusata Iida had told his pilots that he would crash a crippled aircraft into an enemy target. Ground fire at Kaneohe holed his fuel tank at about 09:10. He signalled that he was out of fuel, pointed to the ground, turned back alone and dived on the station with his guns firing. His Zero, BI-151, hit a hillside road cut near the married officers' quarters, about a kilometre east of the hangars. The station's sailors buried him with their own dead the next day.

- **Time:** 09:15 in this file. `people.json` has 09:20 to 09:30. Both are estimates; I put it earlier so that it precedes the P-36 fight, as Fujita's account requires.
- **Position:** 21.4478 N, 157.7590 W, my estimate, good to about 500 m.
- **Target:** hangar or armory, depending on the account.

### Bellows

US accounts count nine fighters at about 09:00. Hiryu had eight. Older accounts name Iida's Soryu unit; later work, as I recall it, names Nono's Hiryu unit and credits the two P-40s to PO1c Tsugio Matsuyama's shotai. Fujita's recollections have Soryu's fighters also visit Bellows between passes at Kaneohe. I model Hiryu at Bellows and do not model a Soryu visit.

### Wheeler

The Air Force history describes one pass by seven aircraft from the south, lasting under five minutes, and times it at about 09:00. Second-wave aircraft could not have finished at Pearl Harbor and reached Wheeler by then, so I place it at 09:20. Taylor was wounded by a rear gunner in this encounter, so at least some of the seven were dive bombers.

## 9. American fighters

| Pilots | Aircraft | From | Take-off | Fight | Result |
|---|---|---|---|---|---|
| Welch, Taylor (47th Pursuit Sqn), first sortie | 2 P-40B | Haleiwa | 08:30 | Over Ewa, 08:45 to 08:55 | Claims: Taylor 2, Welch 2. Landed Wheeler 09:00 |
| Welch, Taylor, second sortie | 2 P-40B | Wheeler | 09:20 | Wheeler, Wahiawa, then Ewa, to 09:35 | Welch 2 more: the Wahiawa dive bomber at 09:22 and one off Barbers Point about 09:33. Taylor wounded |
| Sanders, Rasmussen, Thacker, Sterling (46th Pursuit Sqn) | 4 P-36A | Wheeler | 08:50 | Kaneohe Bay, 09:18 to 09:28 | Credits: Sanders 1, Rasmussen 1, Sterling 1. Sterling killed |
| Brown, Rogers, Webster, Dains, Moore | P-36A and P-40B, singly and in pairs | Haleiwa and Wheeler | from about 09:10 | Kahuku Point to Kaena Point, 09:30 to 09:50 | Brown 1 credited. Dains possibly the Kaaawa dive bomber. Dains was later killed by American anti-aircraft fire |
| Whiteman, Bishop, Christiansen (44th Pursuit Sqn) | P-40 | Bellows | 09:05 | On take-off | Whiteman and Christiansen killed; Bishop shot down and wounded |

Ten victories were officially credited: Welch 4, Taylor 2, Brown 1, Rasmussen 1, Sanders 1, Sterling 1. Japanese losses cannot support ten. This file assigns five to fighters and treats a sixth (Ishii's Zero) as probable.

## 10. Anti-aircraft fire

The first wave met almost no fire for its first five minutes. The second wave met every gun that could bear: ships' 5-inch, 3-inch, 1.1-inch and machine guns; Army 3-inch batteries at Fort Kamehameha, Fort Weaver and Sand Island; rifles and machine guns at every airfield.

| | Aircraft | Lost | Rate |
|---|---|---|---|
| First wave | 183 | 9 | 4.9 percent |
| Second wave | 167 | 20 | 12.0 percent |
| Second-wave dive bombers | 78 | 14 | 17.9 percent |

The JSON carries a relative intensity curve for animation (`aaFire.intensity`): 0.05 at 07:55, 0.6 by 08:10, a lull at 0.4 from 08:25, a peak of 1.0 at 09:05, falling to 0.15 by 09:45. It is a model shaped by the phases of the attack, not a measured rate of fire.

Most of the roughly 40 explosions in Honolulu were Navy 5-inch shells that failed to burst in the air.

## 11. Withdrawal and recovery

- **Rendezvous:** 21.8880 N, 158.4038 W, 20 nm bearing 340 degrees from Kaena Point, at 1,000 m (from the Japanese plan, via `wave1.json`). Bombers were to lead the fighters home from there. Whether every second-wave unit used it is not documented.
- **Leaving Oahu:** level bombers first, from about 09:05. Dive bombers between 09:15 and 09:35. Fighters last. The JSON has the last unit leaving the rendezvous at 10:00.
- **Radar:** Army radar plotted aircraft withdrawing north from about 10:02 to 10:39 (`warnings.json`). Nobody acted on it.
- **Return leg:** about 180 nm on about 015 degrees. At 110 kt over the ground, the speed the first-wave file implies, that takes 98 minutes.
- **Recovery:** 11:15 to 12:15 is recalled from Prange and carried in `kido_butai.json`. Per-group landing times in the JSON (11:13 to 11:40) are modelled inside that window.
- **Fuchida** landed at about 13:00; some accounts say about noon.

## 12. Japanese losses, whole raid

### Totals (documented)

29 aircraft: 9 in the first wave, 20 in the second.

| Carrier | A6M2 | D3A1 | B5N2 | Total |
|---|---|---|---|---|
| Akagi | 1 | 4 | 0 | 5 |
| Kaga | 4 | 6 | 5 | 15 |
| Soryu | 3 | 2 | 0 | 5 |
| Hiryu | 1 | 2 | 0 | 3 |
| Shokaku | 0 | 1 | 0 | 1 |
| Zuikaku | 0 | 0 | 0 | 0 |
| **Total** | **9** | **15** | **5** | **29** |

- **Aircrew killed:** 55 in the standard literature. The 29 aircraft carried 54 men, one of whom (Nishikaichi) survived the day. The balance is men killed aboard aircraft that got back; I did not identify them.
- **Damaged:** 74 in Fuchida, Prange and the Strategic Bombing Survey (23 fighters, 41 dive bombers, 10 attack bombers, as I recall the split). More recent work using the carriers' own reports gives 111 damaged, of which about 20 were beyond repair. The by-wave split of the 111 (46 and 65) is also from memory. Confidence low on all the splits.

### The 29 aircraft

Coordinates are estimates from place descriptions. A blank means no crash site was established in this research: 15 of the 29.

| # | Wave | Carrier | Type | Crew | Time | Lat | Lon | Cause and place | Conf. |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 | Akagi | A6M2 AI-154 | PO1c Takeshi Hirano | 08:10 | 21.3215 | -157.9590 | Anti-aircraft fire; struck Building 52, Fort Kamehameha | medium |
| 2 | 1 | Kaga | A6M2 | PO2c Seinoshin Sano | | | | Failed to return | low |
| 3 | 1 | Kaga | A6M2 | PO2c Toru Haneda | | | | Failed to return | low |
| 4 | 1 | Shokaku | D3A1 | 2 men (possibly Iwatsuki and Kumakura) | | | | Failed to return; lost at sea per Lansdale | low |
| 5 | 1 | Kaga | B5N2 AII-356 | 3 men (possibly Lt Mimori Suzuki's crew) | 08:02 | 21.3562 | -157.9432 | Anti-aircraft fire; Southeast Loch; salvaged | low |
| 6 | 1 | Kaga | B5N2 | 3 men | 08:03 | 21.3465 | -157.9650 | Anti-aircraft fire; Naval Hospital grounds | low |
| 7 | 1 | Kaga | B5N2 | 3 men | 08:03 | 21.3668 | -157.9472 | Shot down by Nevada; off her port quarter | low |
| 8 | 1 | Kaga | B5N2 | 3 men | 08:05 | 21.3330 | -157.9870 | Anti-aircraft fire; north of Fort Weaver | low |
| 9 | 1 | Kaga | B5N2 | 3 men | 08:04 | | | Anti-aircraft fire | low |
| 10 | 2 | Soryu | A6M2 BI-151 | Lt Fusata Iida | 09:15 | 21.4478 | -157.7590 | Ground fire; deliberate crash at NAS Kaneohe Bay | medium |
| 11 | 2 | Soryu | A6M2 | PO1c Takashi Atsumi | 09:22 | 21.4700 | -157.8000 | Shot down by P-36s over Kaneohe Bay | low |
| 12 | 2 | Soryu | A6M2 | PO2c Saburo Ishii | 10:30 | | | Failed to return; lost at sea | low |
| 13 | 2 | Kaga | A6M2 | PO1c Ippei Goto | 09:10 | | | Failed to return | low |
| 14 | 2 | Kaga | A6M2 | PO1c Tomio Inanaga | 09:12 | | | Failed to return | low |
| 15 | 2 | Hiryu | A6M2 BII-120 | PO1c Shigenori Nishikaichi | 14:00 | 21.8970 | -160.1600 | Fuel tank holed; crash-landed on Niihau | medium |
| 16 | 2 | Akagi (guess) | D3A1 | 2 men | 09:05 | 21.3722 | -157.9722 | Hit by Curtiss; crashed into her starboard crane | medium |
| 17 | 2 | Akagi (guess) | D3A1 | 2 men | 09:10 | 21.3700 | -157.9750 | Shot down by ships; channel west of Curtiss | low |
| 18 | 2 | Akagi (guess) | D3A1 | 2 men | 09:33 | 21.2700 | -158.1500 | Shot down by Welch; sea off Barbers Point | low |
| 19 | 2 | Akagi | D3A1 | 2 men | 09:20 | | | Anti-aircraft or ground fire | low |
| 20 | 2 | Kaga | D3A1 | Lt Saburo Makino, WO Sueo Sukida | 09:08 | | | Failed to return | low |
| 21 | 2 | Kaga (guess) | D3A1 | 2 men | 09:22 | 21.5010 | -158.0255 | Shot down by Welch; 711 Neal Avenue, Wahiawa | medium |
| 22 to 25 | 2 | Kaga | D3A1 | 2 men each | 09:06 to 09:14 | | | Anti-aircraft fire | low |
| 26 | 2 | Soryu | D3A1 | 2 men | 09:07 | | | Anti-aircraft fire | low |
| 27 | 2 | Soryu (guess) | D3A1 | 2 men | 09:40 | 21.6000 | -158.3300 | Shot down by an Army fighter, probably Brown; off Kaena Point | low |
| 28 | 2 | Hiryu (guess) | D3A1 | 2 men | 09:30 | 21.5570 | -157.8450 | Shot down by an Army fighter, attributed to Dains; Kaaawa | low |
| 29 | 2 | Hiryu | D3A1 | 2 men | 09:15 | | | Anti-aircraft fire or fighters | low |

How to read "guess" in the carrier column: the crash event is documented, the per-carrier totals are documented, but I could not tie that wreck to that carrier. I assigned wrecks to carriers so the totals come out right.

Rows 1 to 9 are copied from `wave1.json`.

### Niihau

PO1c Shigenori Nishikaichi of Hiryu, in A6M2 BII-120, had his fuel tank holed over Oahu. Niihau had been named to aircrew as an emergency landing ground where a submarine would collect them. He crash-landed in a field near Puuwai village (about 21.897 N, 160.16 W; time uncertain, 14:00 in the JSON to match `people.json`).

Hawila Kaleohano, who had not heard of the attack, took his pistol and papers. Over six days Nishikaichi, helped by Yoshio Harada, tried to get the papers back; they burned the aircraft and Kaleohano's house and took hostages. On 13 December Ben Kanahele, shot three times by the pilot, killed him with his wife Ella's help. Harada shot himself.

## 13. Uncertainties and conflicts

1. **No verification this session.** See section 1. Everything is from memory or from sibling files.
2. **Count of the wave.** 167 here (54, 78, 35). Accounts also give 168, 170 and 171. The per-carrier aborts are the usual table, not checked.
3. **Departure time and 08:40 position.** Both modelled. `kido_butai.json` uses 07:30 for the departure. Carrier positions are themselves good to about 20 nm.
4. **Routes over Oahu.** Only "dive bombers from the east over the mountains" is documented. Everything else is fitted.
5. **Hickam approach direction.** South-east (319-degree track) adopted; north-east is the alternative and is carried in the JSON as `approachAlternativeDeg`.
6. **Level-bombing height.** 1,500 m to 3,000 m in different accounts. 2,500 m used.
7. **Kaneohe bombing time.** Station report: about 08:20 to 08:30. Japanese clock: after 08:54. I use 08:56. US reports of second-wave events are often 20 to 30 minutes early (Kaneohe, Hickam's "second attack", California's bomb, the CINCPAC report's "horizontal bombers from 08:40").
8. **Ford Island level bombing.** Unit and target are standard. Time, direction, leader's name and results are weak.
9. **Which dive-bomber unit attacked which ship.** Not established. The allocation in the JSON is illustrative: Soryu on California and the Navy Yard drydock, Hiryu on Shaw, Honolulu and Dobbin, Akagi on the north-west moorings, Kaga on Nevada. Abe's memoir has his Akagi chutai dive on a battleship, which the allocation does not reflect.
10. **Who attacked Nevada.** Egusa's Soryu unit in older accounts; Kaga's in later work. Kaga adopted. The stream order (Soryu, Hiryu, Akagi, Kaga) is an assumption.
11. **Nevada hits.** At least five; six to ten in some accounts. Per-hit minutes and frame numbers are approximate.
12. **California's bomb.** Ship's time 08:45. I attribute it to the second wave at about 09:00 because the first wave's dive bombers attacked only airfields. The attributing unit is a guess.
13. **Cassin and Downes.** One to three bomb hits each, depending on the account. Downes's explosion is timed 09:30, 09:37 or 09:41. The time Cassin rolled over was not found.
14. **Raleigh hit time.** 09:00 to 09:10; 09:08 used.
15. **Welch and Taylor's clock.** This is the largest open question in the file.
    - *Official clock* (Air Force history, `people.json`): take-off 08:30, fight over Ewa about 08:45, land at Wheeler 09:00, second take-off during the strafing pass at Wheeler.
    - *Problem:* at 08:45 the aircraft over Ewa can only be first-wave dive bombers, and the first wave lost one dive bomber all day. The four claims of the first sortie would then correspond to one loss at most.
    - *Alternative:* research on the Japanese losses holds that the twelve dive bombers strafing Ewa were second-wave aircraft. That moves the first fight to about 09:15 to 09:25 and the second sortie to about 09:45.
    - *What I did:* kept the official clock, placed the Wheeler pass at 09:20, and assigned two second-wave dive bombers to Welch's second sortie. Under the alternative, loss 18 and possibly loss 19 move to Taylor and Welch's first sortie at about 09:15 to 09:20 near Ewa, and the Wahiawa crash moves to about 09:45.
16. **Wheeler second attack.** US time about 09:00; 09:20 here. Type and unit of the seven aircraft not established.
17. **Bellows attackers.** Hiryu (eight) adopted; US accounts count nine; older accounts name Soryu.
18. **Iida's crash time.** 09:15 here, 09:20 to 09:30 in `people.json`. His target (hangar or armory) differs by account.
19. **Soryu's other two fighters.** Atsumi shot down in the P-36 fight; Ishii failed to return. Crash positions unknown. The Niihau connection for Ishii is from one account.
20. **Kaga's fighter losses.** Four in the raid, two per wave. The split of the four names between waves is from memory. No crash sites.
21. **Dive-bomber crash sites and crews.** Six sites are placed (Curtiss, the channel west of her, Wahiawa, off Barbers Point, off Kaena Point, Kaaawa); eight are not. No dive-bomber crew is named except Makino's, and his observer's name is from memory. The carrier given for each placed wreck is a guess.
22. **Makino's fate.** Anti-aircraft fire over the harbor in this file; some accounts say fighters near Ewa.
23. **Aircrew dead and damaged aircraft.** 55 dead is standard. 74 against 111 damaged: both appear in print.
24. **Rendezvous and recovery.** The rendezvous is the plan's. Recovery positions are dead-reckoned in `kido_butai.json`. Landing times are modelled.
25. **Nishikaichi's landing time.** Late morning to 14:00.
26. **Unverified names and codes.** Irikiin, Hagiwara, Ikeda, Nakagawa and Sukida are from memory. Tail codes EII-301 (Shimazaki), BI-231 (Egusa) and AI-102 (Shindo) are from standard references, not rechecked. Egusa's red-tailed aircraft is a disputed depiction.
27. **Ship and airfield coordinates.** Estimates from the project anchors and chart memory. Use the project's ship and installation datasets where they differ.

**To close these gaps**, someone with library or unrestricted web access should check, in this order: Lansdale's loss and crash-site pages on j-aircraft.com (crews, tail codes, sites); the Wenger, Cressman and Di Virgilio volumes on Kaneohe, Ford Island, Hickam and Wheeler/Bellows/Haleiwa (unit-level timings and routes); Zimm chapters on the second wave (dive-bomber target table); the action reports of Nevada, Pennsylvania, Cassin, Downes, Shaw, Curtiss, Raleigh and Honolulu; and Arakaki and Kuborn chapters 4 to 6 for the American fighter sorties.

## 14. Master timeline

| Time | Event |
|---|---|
| 07:15 | Second wave begins launching |
| 07:25 | Wave formed up and heading south (07:30 in `kido_butai.json`) |
| 08:30 | Welch and Taylor take off from Haleiwa (official clock) |
| 08:40 | Wave off Kahuku Point. Nevada gets under way |
| 08:47 | Wave crosses the windward coast and splits |
| 08:50 | Four P-36s take off from Wheeler |
| 08:54 | Attack order |
| 08:56 | Kaneohe bombed; Hangar 1 destroyed |
| 08:57 | First dive bombers attack ships in the harbor |
| 09:00 | Hickam bombed. California hit. Zeros strafe Kaneohe |
| 09:02 | Ford Island bombed. Zeros strafe Hickam |
| 09:03 | First bomb hits Nevada |
| 09:04 | Zeros strafe Bellows |
| 09:05 | Dive bomber crashes into Curtiss. Whiteman shot down |
| 09:06 | Pennsylvania hit; bombs among Cassin and Downes |
| 09:08 | Raleigh hit |
| 09:10 | Nevada aground at Hospital Point. Dobbin near-missed |
| 09:12 | Shaw hit three times. Curtiss hit. Tangier near-missed |
| 09:15 | Iida crashes at Kaneohe. Helm near-missed |
| 09:18 | P-36s and Soryu's Zeros fight over Kaneohe Bay, to 09:28 |
| 09:20 | Honolulu near-missed. Wheeler strafed in one pass |
| 09:22 | Welch shoots down a dive bomber; it crashes in Wahiawa |
| 09:30 | Shaw's magazines explode. Dive bomber crashes at Kaaawa |
| 09:31 | St. Louis under way |
| 09:37 | Downes's warheads explode (to 09:41) |
| 09:40 | Army fighters engage retiring aircraft off Kaena Point |
| 09:45 | Attacks on the harbor end |
| 10:00 | Last second-wave aircraft leave the rendezvous. Oglala capsizes |
| 10:02 | Radar plots aircraft withdrawing north, to 10:39 |
| 10:04 | St. Louis clears the channel |
| 10:45 | Nevada moved to Waipio Point |
| 11:15 | Second wave begins landing |
| 12:15 | Second wave aboard |
| 13:00 | Fuchida lands |
| 14:00 | Nishikaichi crash-lands on Niihau (time uncertain) |

## 15. Sources

None of these was opened in this session. URLs marked "sibling" were returned by searches run for the sibling research files. The others are from memory and may have moved. Books without a URL are cited from memory.

Official and primary

- Fuchida, "I Led the Air Attack on Pearl Harbor", Proceedings, Sept 1952 (sibling): https://www.usni.org/magazines/proceedings/1952/september/i-led-air-attack-pearl-harbor
- Japanese attack plan, Pearl Harbor Attack hearings part 12 (sibling): https://www.ibiblio.org/pha/pha/pt_12/x12-008.html
- Japanese Monograph No. 97, Pearl Harbor Operations (sibling): https://www.ibiblio.org/pha/monos/097/index.html
- CINCPAC report of the Pearl Harbor attack, NHHC (sibling): https://www.history.navy.mil/research/library/online-reading-room/title-list-alphabetically/c/cincpac-report.html
- Joint Congressional Committee report (1946), Part II (sibling): https://www.ibiblio.org/pha/pha/congress/part_2.html
- USS Nevada action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/BB/bb36-Pearl.html
- USS Pennsylvania action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/BB/bb38-Pearl.html
- USS California action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/BB/bb44-Pearl.html
- USS Shaw action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/DD/dd373-Pearl.html
- USS Cassin action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/DD/dd372-Pearl.html
- USS Raleigh action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/CL/cl7-Pearl.html
- USS Honolulu action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/CL/cl48-Pearl.html
- USS Curtiss action report (from memory): https://www.ibiblio.org/hyperwar/USN/ships/logs/AV/av4-Pearl.html
- NHHC action-report collection, index (from memory): https://www.history.navy.mil/research/archives/digital-exhibits-highlights/action-reports/wwii-pearl-harbor-attack.html
- NavSource, deck-log extracts (sibling): https://www.navsource.org/Naval/logs.htm
- Bureau of Ships, War Damage Report No. 17, USS Nevada (no URL)
- Wallin, Pearl Harbor: Why, How, Fleet Salvage and Final Appraisal, ch. 6 (sibling): https://www.ibiblio.org/hyperwar/USN/Wallin/Wallin-6.html
- Arakaki and Kuborn, 7 December 1941: The Air Force Story, chapters 4 and 5 (sibling): https://www.ibiblio.org/hyperwar/AAF/7Dec41/7Dec41-4.html and https://www.ibiblio.org/hyperwar/AAF/7Dec41/7Dec41-5.html
- Arakaki and Kuborn, chapter 6, Bellows (URL by pattern): https://www.ibiblio.org/hyperwar/AAF/7Dec41/7Dec41-6.html
- Cressman and Wenger, Infamous Day: Marines at Pearl Harbor (sibling): https://www.ibiblio.org/hyperwar/USMC/USMC-C-Pearl/
- NPS, Pearl Harbor timeline (sibling): https://www.nps.gov/perl/learn/historyculture/timeline.htm
- NHHC, Japanese aircraft during and after the raid (sibling): https://history.navy.mil/our-collections/photography/wars-and-events/world-war-ii/pearl-harbor-raid/japanese-forces-in-the-pearl-harbor-attack/japanese-aircraft-during-and-after-the-raid.html

Losses

- Lansdale, Japanese Losses at Pearl Harbor (sibling): https://j-aircraft.com/research/jimlansdale/japanese_losses_ph/Japanese_losses_Pearl_Harbor.htm
- Lansdale, crash sites (sibling): https://j-aircraft.com/research/jimlansdale/ph_crashsite/ph_crash_4.html
- Axis History Forum thread quoting the crash-site list (sibling): https://forum.axishistory.com/viewtopic.php?t=82379
- Pacific Wrecks, A6M2 3277, Iida (URL by pattern): https://pacificwrecks.com/aircraft/a6m2/3277.html
- Pacific Wrecks, A6M2 2266, Nishikaichi (URL by pattern): https://pacificwrecks.com/aircraft/a6m2/2266.html
- NavWeaps order of battle (sibling): https://www.navweaps.com/index_oob/OOB_WWII_Pacific/OOB_WWII_Pearl_Harbor.php
- combinedfleet.com tabular records of movement for the six carriers (sibling): https://www.combinedfleet.com/Akagi.htm

Scholarship and memoir, no URL

- Zimm, Attack on Pearl Harbor: Strategy, Combat, Myths, Deceptions (2011)
- Wenger, Cressman and Di Virgilio, Pearl Harbor Tactical Studies: No One Avoided Danger (Kaneohe); This Is No Drill (Ford Island); They're Killing My Boys (Hickam); A Pitiful, Unholy Mess (Wheeler, Bellows, Haleiwa)
- Prange, Goldstein and Dillon, At Dawn We Slept (1981)
- Lord, Day of Infamy (1957)
- Hata and Izawa, Japanese Naval Aces and Fighter Units in World War II
- Abe, The Emperor's Sea Eagle
- Smith, Fist from the Sky (Egusa)
- Aiken, articles on Pearl Harbor air combat and Japanese losses
- Beekman, The Niihau Incident

Starting points only

- Wikipedia: order of battle (sibling) https://en.wikipedia.org/wiki/Attack_on_Pearl_Harbor_order_of_battle ; Niihau incident https://en.wikipedia.org/wiki/Niihau_incident ; Kenneth M. Taylor https://en.wikipedia.org/wiki/Kenneth_M._Taylor

Sibling files used: `wave1.json`, `kido_butai.json`, `warnings.json`, `people.json`.
