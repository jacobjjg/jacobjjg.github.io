# United States ships at Pearl Harbor, 7 December 1941

Research dossier for the Pearl Harbor reconstruction. Companion data: `us_ships.json` (same directory), which holds every position, heading, damage record and track described here.

## 0. Read this first

**No source could be consulted in this session.** The web-search budget shared by the research agents was already spent, and direct page fetches are blocked (history.navy.mil, wikipedia.org and the rest do not resolve). Every historical statement below is from memory of the literature listed in section 15 and has not been re-checked. Treat the damage logs as a careful summary of the standard accounts, not as a transcription of the action reports.

**What was measured.** The geometry was not taken from memory. It was measured on data the project already holds:

- the USGS 3DEP elevation model (modern shoreline, drydock basins);
- the 1953-54 USGS 1:24,000 topographic sheets (piers, quay walls, wreck symbols for Arizona and Utah), registered to the 3DEP shoreline;
- a Sentinel-2 composite, on which the surviving concrete mooring quays of Battleship Row, the Arizona Memorial and Missouri are visible.

**Evidence tags** used below and in the JSON `basis` fields:

| Tag | Meaning |
|---|---|
| **G** | Measured in this session on the project's geodata (about ±10 m) |
| **M** | From memory of the cited literature; not verified in this session |
| **E** | My own estimate or reconstruction |

**How solid each part is**

| Part | Status |
|---|---|
| Battleship Row (F-5 to F-8), Arizona, Drydock No. 1 | Positions G; berths and nest order M and well known. Good to about 15 m. |
| California (F-3), Neosho (F-4), Ford Island north-west side (F-10 to F-13), 1010 Dock | Structures G, identification of the berth E. Good to about 50 m, with one alternative for California (section 14). |
| Navy Yard repair basin | Pier lines G (1953). Which berth number is which pier face is E. A ship may be on the wrong side of a slip. |
| East Loch and Middle Loch buoy berths, Curtiss and Medusa | E. No chart of the buoys was available. ±300 m. |
| Submarine Base, Merry Point, West Loch, coal docks, floating drydock | Structures G where they survive on the 1953 sheet; who lay where is E. |
| Damage logs of the major ships | M. Times are the usual ones; conflicts are listed in section 14. |
| Tracks | Start and end events M; every intermediate way-point E, checked only for being in the water. |

Of 123 records, 7 have high position confidence, 15 medium and 101 low. The low figure is mostly small ships at buoys and yard piers that take no part in the main events.

**Time.** Hawaii time of 1941 (UTC−10:30).

---

## 1. Geometry: what was measured

| Quantity | Value | How |
|---|---|---|
| Centre of the Arizona Memorial | 21.36494, −157.95000 | G, Sentinel-2. Agrees with the given anchor (21.3649, −157.9500). |
| Battleship Row quay line | **051.5° / 231.5°** | G, least squares through five surviving quays over 500 m. The usual "045/225" is about 6° off. |
| Spacing of berths F-5 … F-8 | 213 m (700 ft) | G |
| Spacing of the two quays of one berth | 75 m | G |
| Quay line to Arizona's centre-line | 30 m | G (memorial centre against the quay line) |
| Quays off south-east Ford Island (California) | on 030° / 210° | G, three surviving quays |
| North-west mooring line (F-9 … F-13) | 050.6° | G, through the 1953 pier heads and the Utah anchor |
| 1010 Dock face | 032.5°, 457 m long on the 1953 sheet | G |
| Drydock No. 1 | axis 029.3°, head at 21.34994, −157.95937 | G, 3DEP basin |
| Navy Yard quay wall on Southeast Loch | 119° / 299° | G |
| Channel at Hospital Point | about 315 m wide | G |

Surviving quays measured on Sentinel-2 (±8 m):

| Quay | lat | lon |
|---|---|---|
| F-6 south | 21.36362 | −157.95228 |
| F-6 north | 21.36402 | −157.95167 |
| F-7 south | 21.36481 | −157.95066 |
| F-7 north | 21.36523 | −157.95008 (inferred; it merges with the memorial at this resolution) |
| F-8 south | 21.36600 | −157.94905 |
| F-8 north | 21.36644 | −157.94848 |
| off south-east Ford Island, north | 21.36001 | −157.95799 |
| off south-east Ford Island, middle | 21.35943 | −157.95835 |
| off south-east Ford Island, south | 21.35826 | −157.95906 |

**Placement rule for the row.** A berth's centre is the midpoint of its two quays. An inboard ship's centre-line lies 13 m plus half her beam south-east of the quay line (13 m is what Arizona's wreck gives). An outboard ship lies a further two half-beams plus 3 m out. Ships are centred on their berths except Arizona, which is placed from the memorial: the memorial stands aft of amidships, so the hull centre is put 20 m south-west of it.

**Check.** With these rules the gaps between successive battleships come out at 23 to 29 m, which matches the photographs and the "about 75 feet" of the accounts. Missouri's present berth and the wharf drawn at F-5 on the 1953 sheet both fall on the computed F-5.

**Caveat for the terrain.** The modern shoreline differs from 1941. Missouri's pier covers Maryland's berth, the shipyard piers have been rebuilt, and quay walls sit up to 15 m from where the 1953 sheet has them. Ship placement code should push hulls clear of the terrain mesh, not trust the water mask.

---

## 2. Battleship Row

South-west to north-east. All battleships lay bow south-west (heading 231.5°), starboard side to the quays, port side to the channel.

| Ship | Hull | L × B (m) | Berth | lat | lon | Hdg | Conf. |
|---|---|---|---|---|---|---|---|
| California | BB-44 | 190.2 × 29.7 | F-3 | 21.35959 | −157.95794 | 210.0 | medium |
| Neosho | AO-23 | 168.6 × 22.9 | F-4, gasoline wharf | 21.36127 | −157.95527 | 259.0 | medium |
| Maryland | BB-46 | 190.2 × 32.9 | F-5 inboard | 21.36241 | −157.95340 | 231.5 | high |
| Oklahoma | BB-37 | 177.7 × 32.9 | F-5 outboard | 21.36216 | −157.95318 | 231.5 | high |
| Tennessee | BB-43 | 190.2 × 29.7 | F-6 inboard | 21.36362 | −157.95180 | 231.5 | high |
| West Virginia | BB-48 | 190.2 × 29.7 | F-6 outboard | 21.36339 | −157.95160 | 231.5 | high |
| Arizona | BB-39 | 185.3 × 32.4 | F-7 inboard | 21.36483 | −157.95015 | 231.5 | high |
| Vestal | AR-4 | 142.0 × 18.3 | F-7 outboard | 21.36470 | −157.94988 | 51.5 | medium |
| Nevada | BB-36 | 177.7 × 32.9 | F-8 | 21.36601 | −157.94858 | 231.5 | high |

Notes.

- **Vestal** lay port side to Arizona's port side, so her bow pointed north-east, opposite to the battleships. Her stern was about abreast Arizona's Turret I (E, from the high-level photographs and from her captain's report of a torpedo passing astern of her).
- **Neosho** is placed on the head of a T-shaped pier drawn on the 1953 sheet 240 m south-west of F-5. That this pier is the 1941 gasoline wharf is an inference. Her bow pointed toward California, as in the photograph of her backing clear.
- **California** is placed on the northern pair of the three quays that survive off the south-east shore. Their 74 m spacing matches the F-6 to F-8 pairs. See section 14 for the alternative.
- **Maryland's beam** is given as 32.9 m, with the blisters fitted in 1941 (M); 29.7 m as built.
- F-2 (the usual carrier berth) and F-1 were empty. **Avocet** (AVP-4) lay at the air station dock, F-1A, placed by estimate at 21.3572, −157.9592.

---

## 3. Navy Yard

### Drydock No. 1

The dock is the eastern of the two long basins in the elevation model, next to the south-west end of 1010 Dock. Bows pointed to the head of the dock (heading 209.3°).

| Ship | Hull | Position in dock | lat | lon | Conf. |
|---|---|---|---|---|---|
| Pennsylvania | BB-38 | after part, stern at the caisson | 21.35158 | −157.95839 | high |
| Downes | DD-375 | head of dock, west side | 21.35042 | −157.95916 | medium |
| Cassin | DD-372 | head of dock, east side | 21.35036 | −157.95904 | medium |

Downes is on Cassin's starboard side. This comes from the photographs taken from the head of the dock, in which Downes is on the left and Cassin has fallen to starboard against her (M).

### Floating drydock YFD-2

Shaw (DD-373) and the tug Sotoyomo (YT-9) were inside. The dock is placed at 21.3527, −157.9640, parallel to the shore between Drydock No. 2 and Hospital Point (E, ±150 m). The evidence is indirect: Nevada was bombed "abreast the floating drydock", and in the photograph of Shaw exploding Nevada's bow is at the right-hand edge, west of Shaw.

### 1010 Dock

| Ship | Hull | Berth | lat | lon | Hdg | Conf. |
|---|---|---|---|---|---|---|
| Helena | CL-50 | B-2, port side to | 21.35407 | −157.95639 | 212.5 | medium |
| Oglala | CM-4 | outboard of Helena | 21.35416 | −157.95655 | 212.5 | medium |
| Cachalot | SS-170 | B-1 | 21.35283 | −157.95716 | 212.5 | low |

Helena's bow pointed south-west toward the drydocks. Two things fix this: the torpedo hit her starboard side after passing under Oglala, and in the photographs the capsized Oglala lies astern of her, on the side away from the drydock. Helena is put at the middle of the dock face (±60 m). Oglala ended at 21.35533, −157.95551, port side to the dock.

### Repair basin

The pier lines are from the 1953 sheet. The assignment of berth numbers assumes they run in sequence along the waterfront, out along one face of each pier and back along the other. Under that assumption:

| Berth | Where | Ships |
|---|---|---|
| first slip, by the north end of 1010 Dock | pier continuing the dock | Argonne (AG-31) with Tern (AM-31) outboard |
| B-6 | first slip | Sacramento (PG-19), Mugford (DD-389), Jarvis (DD-393), in that order outward |
| marine railway | between first and second slips | Swan (AVP-7), hauled out |
| B-12 | second slip | Ramapo (AO-12), with PT-27, 29, 30, 42 on deck and PT-26, 28 on the pier |
| B-13 | second slip | Rigel (AR-11) |
| B-15 | first cruiser pier, east face, outer | Cummings (DD-365), Preble (DM-20), Tracy (DM-19) |
| B-16 | same face, inner | New Orleans (CA-32) |
| B-17 | second cruiser pier, west face, inner | San Francisco (CA-38) |
| B-18 | same face, outer | Pruitt (DM-22), Sicard (DM-21) |
| B-19/B-20 | second cruiser pier, east face | Grebe (AM-43), Schley (DD-103) |
| B-21 | east wall of the easternmost slip | Honolulu (CL-48), port side to, with St. Louis (CL-49) outboard |
| B-22 | quay wall on Southeast Loch | Bagley (DD-386), starboard side to, heading 119° |

The berth numbers and the nests are M. Their places on the piers are E, and all these ships carry low confidence except Honolulu, St. Louis and Bagley (medium). The Honolulu placement has one piece of support: "port side to, bow in" fits only the east wall of a slip, and St. Louis did back out.

Also in the yard, placed by assumption: Ontario (AT-13), Sunnadin (AT-28), yard tugs Hoga, Nokomis and Osceola near the drydock entrances, and the four minesweepers Bobolink, Vireo, Rail and Turkey nested at the coal docks (put between the floating drydock and Hospital Point).

---

## 4. Ford Island north-west side, and the ships off Pearl City

Bows north-east (heading 050.6°), starboard side to the quays, port side to the channel. That is why Utah and Raleigh were torpedoed to port and Utah rolled to port.

| Ship | Hull | L × B (m) | Berth | lat | lon | Conf. |
|---|---|---|---|---|---|---|
| Tangier | AV-8 | 150.0 × 21.2 | F-10 | 21.36754 | −157.96434 | medium |
| Utah | AG-16 | 159.0 × 32.3 | F-11 | 21.36898 | −157.96256 | medium |
| Raleigh | CL-7 | 169.4 × 16.9 | F-12 | 21.37013 | −157.96095 | medium |
| Detroit | CL-8 | 169.4 × 16.9 | F-13 | 21.37131 | −157.95941 | medium |

The piers on the 1953 sheet were built during the war; the 1941 quays are assumed to have stood on the same line. Utah is put 29 m outboard of the memorial anchor because the wreck was rolled and hauled toward the shore in 1944.

| Ship | Hull | Berth | lat | lon | Hdg | Conf. |
|---|---|---|---|---|---|---|
| Curtiss | AV-4 | X-22 | 21.36880 | −157.96900 | 070 | low |
| Medusa | AR-1 | X-23 | 21.36860 | −157.97230 | 070 | low |
| Trever, Wasmuth, Zane, Perry | DMS-16, 15, 14, 17 | D-7 nest | 21.3712 | −157.9755 | 055 | low |
| Ramsay, Breese, Montgomery, Gamble | DM-16, 18, 17, 15 | D-3 nest | 21.3745 | −157.9790 | 055 | low |

Curtiss and Medusa are placed so that the accounts fit together: the midget submarine was rammed about 250 yards off Curtiss's starboard quarter; its torpedo missed Curtiss and hit a dock at Pearl City; Monaghan, coming down the North Channel, passed close to Curtiss and after ramming ran on into a derrick barge at Beckoning Point. The ramming point that satisfies all of these is 21.3673, −157.9709 (E, ±250 m).

---

## 5. East Loch

No chart of the buoy berths was available. Positions follow the layout of the standard berthing chart as remembered and were checked only for water. All ±300 m, all low confidence, all headings assumed (055°, into the trade wind).

| Berth | lat | lon | Ships (inboard to outboard) |
|---|---|---|---|
| X-2 | 21.3738 | −157.9545 | Dobbin (AD-3); Hull, Dewey, Worden, MacDonough, Phelps |
| X-4 | 21.3712 | −157.9458 | Solace (AH-5) at 07:55 |
| X-5 | 21.3721 | −157.9412 | Allen (DD-66), Chew (DD-106); hulk Baltimore nearby |
| X-7 | 21.3790 | −157.9525 | Blue (DD-387); Helm had left at 07:26 |
| X-8 | 21.3778 | −157.9585 | Whitney (AD-4); Conyngham, Reid, Tucker, Case, Selfridge |
| X-11 | 21.3800 | −157.9495 | Henley, Patterson, Ralph Talbot |
| X-13 | 21.3757 | −157.9443 | Solace after shifting berth (about 09:00 to 09:30) |
| X-14 | 21.3782 | −157.9462 | Aylwin, Farragut, Dale, Monaghan |
| C-6 | 21.3768 | −157.9480 | Phoenix (CL-46) |

Solace's berth number is uncertain. Sources give X-13; I believe that is where she moved to, and that at 07:55 she lay closer to Battleship Row, since the film of Arizona's explosion was shot from her deck.

---

## 6. Southeast Loch, Submarine Base, West Loch

The four finger piers on the east side of Southeast Loch (1953 sheet) are taken as the Submarine Base piers, because the torpedo planes are recorded as passing about 100 yards astern of the boats moored there. Who lay at which pier is not established; the JSON gives a plausible arrangement.

| Ship | Hull | Placed at |
|---|---|---|
| Thornton, Hulbert | AVD-11, AVD-6 | finger piers 1 and 2 |
| Tautog | SS-199 | finger pier 2 |
| Narwhal, Dolphin | SS-167, SS-169 | finger pier 3 |
| Widgeon | ASR-1 | finger pier 4 |
| Sumner, Pelias | AG-32, AS-14 | quay wall north of the piers |
| PT-20 to PT-25 | | by the squadron's barge, north end of the quay |
| Castor | AKS-1 | Merry Point, head of the loch (21.35146, −157.94344) |
| Pyro | AE-1 | West Loch ammunition wharf (21.3570, −158.0090, ±500 m) |

---

## 7. Entrance and outside

| Ship | Hull | 07:55 | Basis |
|---|---|---|---|
| Helm | DD-388 | 21.3423, −157.9750, turning into the West Loch channel | medium |
| Ward | DD-139 | off the entrance, about 21.270, −157.965 | low; earlier positions copied from `warnings.json` |
| Antares | AKS-3 | off the entrance buoys with a barge in tow | low |
| Keosanqua | AT-38 | with Antares | low |
| Condor, Crossbill, Cockatoo, Reedbird | AMc-14, 9, 8, 30 | Section Base, Bishop's Point | low |
| YNg-17 | | net gate (open 04:58 to 08:46) | low |
| Navajo | AT-64 | about 12 nm out | low |
| Vega, Taney | AK-17, WPG-37 | Honolulu Harbor | low; listed for completeness |

---

## 8. Chronology

Times follow `wave1.json` where the two files overlap.

| Time | Event |
|---|---|
| 06:45 | Ward fires on and depth-charges a midget submarine off the entrance. |
| 07:26 | Helm leaves X-7 for West Loch. |
| 07:55 | Bombs on Ford Island. Helm is the only ship under way. |
| 07:56 | Torpedoes: Utah (two), Raleigh (one). |
| 07:57 | Torpedo passes under Oglala and hits Helena. First torpedoes into West Virginia and Oklahoma. |
| 08:00 | More torpedoes into Oklahoma and West Virginia; West Virginia's rudder blown off. |
| 08:02 | West Virginia at about 28° to port; counter-flooding begins. |
| 08:03 | Torpedo hits Nevada, port bow, frame 41. |
| 08:05 | Two torpedoes into California. High-level bombs hit Vestal (two) and Arizona aft. |
| 08:06 | Bomb beside Arizona's Turret II; forward magazines explode. |
| 08:07 | Two bombs hit West Virginia; neither explodes fully. |
| 08:08 | Oklahoma capsizes. Two bombs hit Tennessee's turrets; fragments mortally wound Capt. Bennion of West Virginia. |
| 08:12 | Utah capsizes. |
| 08:13 | Helm passes the net gate at 25 knots. |
| 08:14 | Two bombs hit Maryland forward. |
| 08:17 | Helm sights a midget on Tripod Reef and opens fire. |
| 08:27 | Monaghan under way from X-14. |
| 08:30 | West Virginia on the bottom, upright. |
| 08:40 | Nevada under way. Curtiss opens fire on a midget submarine. |
| 08:42 | Neosho backs clear of F-4. |
| 08:43 | Monaghan rams the midget; two depth charges at 08:44. |
| 08:45 | Vestal cuts her lines to Arizona. Bomb hits California, starboard, frame 59. |
| 08:46 | Monaghan strikes the derrick barge at Beckoning Point. |
| 08:54 | Second wave arrives. |
| 09:00–09:05 | Five bombs hit Nevada off the Navy Yard. |
| 09:05 | Burning dive bomber crashes into Curtiss; bomb hit at 09:12. |
| 09:06 | Bomb hits Pennsylvania; bombs between Cassin and Downes. |
| 09:08 | Bomb passes through Raleigh aft. |
| 09:10 | Nevada aground at Hospital Point. Vestal anchors off McGrew Point. |
| 09:12 | Three bombs hit Shaw in YFD-2. Near miss beside Pyro in West Loch. |
| 09:15 | Near misses flood Helm's bow off the entrance. |
| 09:20 | Near miss floods Honolulu forward. Drydock No. 1 being flooded. |
| 09:30 | Shaw's forward magazines explode. Oglala secured astern of Helena. Neosho at Merry Point. |
| 09:31 | St. Louis backs out. |
| 09:41 | Cassin rolls against Downes. |
| 10:00 | Oglala capsizes. Vestal aground at Aiea. |
| 10:02–10:15 | California abandoned, then re-manned. |
| 10:04 | St. Louis clears the entrance; two torpedoes explode on the reef. |
| 10:10 | Detroit and Phoenix under way (Phoenix recalled, out again at 11:15). |
| 10:45 | Nevada beached at Waipio Point. |

---

## 9. Damage by ship

Counts are the modern ones. All M.

| Ship | Torpedoes | Bombs | Result | Killed |
|---|---|---|---|---|
| Arizona | 0 (1 claimed) | 2 (8 in the 1942 report) | magazine explosion 08:06; sunk upright; burned until 9 Dec | 1,177 |
| Oklahoma | 5 (3 to 9) | 0 | capsized 08:08, about 151° to port | 429 |
| West Virginia | 7 (6 to 9) | 2, both duds | sunk upright by 08:30; burned 30 hours | 106 |
| California | 2 | 1, plus a near miss | flooded slowly; on the bottom 10 Dec, 5.5° to port | 100 |
| Nevada | 1 | 5 or more | beached at Hospital Point, then Waipio Point | 60 |
| Tennessee | 0 | 2, both low-order | fire damage aft | 5 |
| Maryland | 0 | 2 | down by the head | 4 |
| Pennsylvania | 0 | 1 | fire; in dock | 24 (15 in her report) |
| Utah | 2 | 0 | capsized 08:12, about 165° to port | 58 |
| Helena | 1 | 0 | engine room flooded | 34 |
| Raleigh | 1 | 1 | nearly capsized; kept afloat with lighters | 0 |
| Honolulu | 0 | near miss | flooded forward | 0 |
| Oglala | 0 (blast only) | near miss | capsized 10:00 | 0 |
| Curtiss | 0 | 1, plus a crashed aircraft | fires | 19 |
| Vestal | 0 | 2 | beached at Aiea | 7 |
| Cassin, Downes | 0 | several | wrecked in dock | 0, 12 |
| Shaw | 0 | 3 | bow blown off 09:30 | 24 |

Where each hit landed, as recorded in the JSON (`alongFrac` runs 0 at the bow to 1 at the stern):

- **Arizona.** Aft: glanced off Turret IV, exploded in the captain's pantry (0.86). Fatal hit: starboard side of Turret II, about frame 38 (0.26).
- **Vestal.** Starboard, frame 44 (0.38), exploded in a stores hold. Port, frame 110 (0.88), out through the bottom.
- **Nevada.** Torpedo: port, frame 41 (0.28). Bombs: forecastle frames 15 and 25, forward of Turret I, port director platform at frame 80, boat deck over the galley.
- **West Virginia.** Six torpedoes port side between about frames 43 and 97, the later ones above the belt as she heeled; one at the rudder. Bombs: through the foretop to the second deck; through the roof of Turret III.
- **Oklahoma.** Port side amidships, about frames 42 to 65, then higher as she rolled.
- **California.** Torpedoes port, frames 52 and 101. Bomb starboard, frame 59, set off an anti-aircraft magazine.
- **Tennessee.** Centre gun of Turret II; roof of Turret III.
- **Maryland.** Forecastle, frame 13; port bow under water, frame 10.
- **Pennsylvania.** Starboard boat deck, frame 83, into the casemate of 5-inch gun No. 9.
- **Helena.** Starboard, frame 75, amidships.
- **Raleigh.** Torpedo port, frame 58. Bomb aft, frame 112, out through the side.
- **Utah.** Port side, about frames 84 and 69 (frame numbers uncertain).
- **Curtiss.** Aircraft on the starboard forward crane; bomb through the boat deck beside it.
- **Honolulu.** Near miss port side, frame 40, through the pier edge.
- **Shaw.** Two through the forward machine-gun platform, one through the port bridge wing.

**List against time.** Oklahoma, Utah, West Virginia, Oglala, California and Vestal have list tables in the JSON `state` arrays. Only the end points and a few intermediate values are recorded (Utah 15° at once, 40° at 08:05; West Virginia about 28° at maximum; Oglala 20° at 09:30). The values between are interpolated and marked so. Settling depths are estimates from photographs throughout.

---

## 10. Movements

**Nevada.** Under way 08:40 with no tugs; grounded 09:10. Those two times are from her report, and they imply only about 3.2 knots over the 3.0 km. The track backs a short way, swings out round Arizona and Vestal, runs down the channel about 125 m outboard of Oklahoma's berth, passes between the dredge and 1010 Dock, takes the bomb hits between 1010 Dock and the floating drydock, and turns to port to ground at Hospital Point (21.3499, −157.9685). She is shown aground with her bow east-south-east, because in the photograph of Shaw exploding her bow points east. From 10:30 to 10:45 tugs work her stern first across to Waipio Point (21.3443, −157.9704, heading 075°). The final position and heading are estimates.

**Vestal.** 08:45 cut loose; a tug hauls her bow out; she is held back until Nevada has passed, then steams slowly north-east. 09:10 anchored off McGrew Point (21.3735, −157.9432). 09:50 under way; about 10:00 aground in Aiea Bay (21.3733, −157.9385, estimate).

**Neosho.** 08:42 backs east-south-east from F-4 across the channel, clear before Nevada comes down, then into Southeast Loch to Merry Point by about 09:30.

**Oglala.** About 09:00 two tugs move her from Helena's side astern along 1010 Dock; secured 09:30; capsized 10:00.

**Monaghan.** 08:27 under way; slow through East Loch; North Channel; 08:43 rams at 21.3673, −157.9709; 08:44 depth charges; 08:46 derrick barge at Beckoning Point; then to sea. The track clears the entrance at 09:05; her report says 09:08.

**St. Louis.** 09:31 backs out of the slip; 09:40 swings in the mouth of Southeast Loch; works up to 22 knots in the lower channel; 10:04 off the entrance buoys.

**Helm.** 07:26 from X-7 round the north of Ford Island (route assumed); 07:55 at the West Loch channel; turns; 08:13 net gate; 08:17 Tripod Reef.

**Hoga.** Vestal about 08:45, Oglala about 09:05, Nevada from about 09:50, Waipio Point 10:45, then the Arizona fire. The order is from her record; the times and way-points are estimates.

**Other sorties.** Only the time of getting under way comes from the record, and for many ships even that is uncertain. Routes and way-points are generated along the channel centre-line at 12 to 14 knots in the harbour and 20 knots in the entrance channel. Start times were shifted by up to a few minutes where two generated tracks would have run through each other.

| Ship | From | Under way (record) | Shown | Route | Confidence in the time |
|---|---|---|---|---|---|
| Henley | X-11 | 08:30 | 08:38 | North Channel | low |
| Dale | X-14 | 08:40 | 08:45 | North Channel | low |
| Blue | X-7 | 08:47 | 08:47 | North Channel | medium |
| Farragut | X-14 | 08:52 | 08:52 | North Channel | low |
| Ramsay | D-3 | 08:55 | 08:58 | west of Ford Island | low |
| Aylwin | X-14 | 08:58 | 08:58 | North Channel | medium |
| Patterson | X-11 | 09:00 | 09:00:30 | North Channel | low |
| Ralph Talbot | X-11 | 09:00 | 09:03 | North Channel | low |
| Breese | D-3 | 09:17 | 09:17 | west of Ford Island | low |
| Phelps | X-2 | 09:26 | 09:26 | North Channel | medium |
| Gamble | D-3 | 09:30 | 09:30 | west of Ford Island | low |
| MacDonough | X-2 | 09:30 | 09:30 | North Channel | low |
| Trever | D-7 | 09:32 | 09:35:30 | west of Ford Island | low |
| Bagley | B-22 | 09:40 | 09:40 | south channel | medium |
| Wasmuth | D-7 | 09:42 | 09:44:30 | west of Ford Island | low |
| Perry | D-7 | 09:48 | 09:48 | west of Ford Island | low |
| Montgomery | D-3 | 09:54 | 09:54 | west of Ford Island | low |
| Detroit | F-13 | 10:10 | 10:14 | North Channel | medium |
| Jarvis | B-6 | 10:18 | 10:18 | south channel | low |
| Cummings | B-15 | 10:40 | 10:40 | south channel | medium |
| Worden | X-2 | 10:40 | 10:40:30 | North Channel | low |
| Zane | D-7 | 10:50 | 10:50 | west of Ford Island | low |
| Mugford | B-6 | 12:14 | 12:14 | south channel | low |

Hull, Dewey, Conyngham, Reid, Tucker, Case and Selfridge were alongside the tenders with machinery opened up. They got to sea later in the day at times I cannot give, and have no track.

Each generated track ends at an "assumed offshore station" on a fan south of the entrance. Those points exist only so that ships do not pile up on the last way-point. They are not recorded positions.

---

## 11. Casualties and fates

Killed, by ship (M): Arizona 1,177; Oklahoma 429; West Virginia 106; California 100; Nevada 60; Utah 58; Helena 34; Pennsylvania 24; Shaw 24; Curtiss 19; Downes 12; Vestal 7; Tennessee 5; Maryland 4; Dobbin 4; Tracy 3; Chew 2; Pruitt 1; Sicard 1. The records in the JSON sum to 2,070. The Oahu total is 2,403 dead (2,008 Navy, 109 Marine Corps, 218 Army, 68 civilians) and 1,178 wounded.

Fates in brief:

- **Never returned to service:** Arizona (wreck at F-7), Oklahoma (righted 1943, sank under tow 1947), Utah (wreck at F-11).
- **Raised and rebuilt:** West Virginia (refloated 17 May 1942), California (25 March 1942), Nevada (12 February 1942), Oglala (1942).
- **Rebuilt round salvaged machinery:** Cassin, Downes. **New bow:** Shaw.
- **Repaired within weeks or months:** Pennsylvania, Tennessee, Maryland, Helena, Honolulu, Raleigh, Curtiss, Vestal. YFD-2 raised January 1942.

The official tally of "21 vessels sunk or damaged" is eight battleships, three light cruisers, three destroyers, Utah, Oglala, Vestal, Curtiss, Sotoyomo and YFD-2, which makes twenty. Lists differ on the twenty-first.

---

## 12. Appearance

All M, and none of it checked ship by ship.

- **Battleships and cruisers:** Measure 1. Dark Gray 5-D on hull and upperworks up to the level of the funnel tops, Light Gray 5-L above. Wood decks were still bare teak. Whether Arizona's dark colour was 5-D or the newer Sea Blue 5-S is disputed.
- **Destroyers and smaller ships:** dark gray, or the Sea Blue repaint ordered in autumn 1941. Small white hull numbers at the bow.
- **Submarines:** black.
- **Solace:** white, with a green band along the hull and red crosses.
- **Utah:** decks covered with heavy timbers against practice bombs; guns housed in steel sheds.
- **Sunday routine:** awnings were rigged on quarterdecks and forecastles. Nevada's band and Marine guard were on the fantail for colours at 08:00.
- **Pennsylvania, Cassin, Downes:** on blocks, underwater hulls exposed.
- **Rigel:** superstructure largely stripped for conversion.

---

## 13. Notes for the other datasets

1. **`warnings.json`** puts Monaghan at 21.376, −157.967 at 08:37 and at 21.3735, −157.970 at 08:43. Both points are on the Pearl City peninsula in the 3DEP land mask.
2. **`kido_butai.json`** has the I-22 midget at 21.372, −157.972 (08:30), 21.3715, −157.9705 (08:40) and 21.3712, −157.9698 (08:43). These are on land too. Positions consistent with this file: 21.3680, −157.9739 at 08:30; 21.3670, −157.9713 at 08:40; rammed at 21.3673, −157.9709; sunk at 21.3668, −157.9726.
3. **`wave1.json`** uses 045° for the level bombers' run up the row and about 310° for the torpedo run down Southeast Loch. Measured: the row is 051.5°, the loch's quay wall 299°, and a track square to the row would be 321.5°.
4. Monaghan's nest and Helm's 07:55 position agree with `warnings.json` to within 300 m and 150 m.
5. Hit times follow `wave1.json`.

---

## 14. Uncertainties and conflicts

**Positions**

1. **California's berth.** Three quays survive off south-east Ford Island. I took the northern pair as F-3. If F-3 was the next pair to the south, California lay about 220 m further south-south-west. Photographs of the row would settle it.
2. **The gasoline wharf.** F-4 is identified with a T-pier on the 1953 sheet. If the wharf was rebuilt between 1941 and 1953 Neosho's position and heading (259°) are wrong by tens of metres and perhaps 20°.
3. **North-west side.** The 1941 quays are assumed to lie on the line of the wartime piers. The ships could be 30 to 40 m nearer or farther from the shore.
4. **Repair basin.** The pier-face assignment is a reconstruction. New Orleans and San Francisco are shown facing each other across one slip; that matches my memory of the Japanese photographs but not any document I could check. Bow directions of ships in the slips are assumed, except St. Louis and Honolulu.
5. **Argonne.** Described as at the "north end of 1010 Dock" in the "first repair slip". Which face of the pier is unknown.
6. **Every buoy berth** in East Loch and Middle Loch, and X-22 and X-23, is an estimate. So are the headings of ships at buoys.
7. **Solace:** X-4 or X-13 at 07:55 (section 5).
8. **Floating drydock and coal docks:** ±150 m; orientation assumed.
9. **Submarine Base:** which boat at which pier is unknown.
10. **Nevada at Hospital Point and Waipio Point:** the two grounding positions are good to perhaps 100 and 200 m. Her heading at Hospital Point rests on one photograph as I remember it. Many accounts would have her simply nosed in heading south-west.
11. **Cassin and Downes:** which was on which side rests on photographs as remembered.

**Events and times**

12. **Arizona's explosion:** 08:06 in the modern reconstructions, 08:10 traditionally. Bomb hits: two by modern analysis, eight in the 1942 Bureau of Ships report. A torpedo hit was reported by Vestal's captain and is not supported by the hull.
13. **Utah:** her own report logs the first torpedo at 08:01. The reconstructed sequence has the Soryu aircraft attacking at 07:55 to 07:56. I used 07:56 to agree with `wave1.json` and kept her capsizing at 08:12.
14. **Oklahoma:** capsized 8, 11 or 15 minutes after the first hit depending on the account. Torpedo count 5, with 3 to 9 in other sources.
15. **West Virginia:** 7 torpedoes, with 6 to 9 in other sources.
16. **Nevada's torpedo:** 08:03 to 08:10. Bomb hits: at least five; frame numbers are approximate.
17. **Tennessee's bomb hits:** 08:08 here; some accounts put them 15 to 20 minutes later.
18. **Maryland's bomb hits:** 08:14 follows `wave1.json`. I could not check her own report.
19. **Nevada's speed.** 08:40 and 09:10 are both from her report and give about 3.2 knots. Accounts that describe her "steaming down the channel" suggest something faster with a later start or an earlier grounding.
20. **Monaghan and the derrick barge:** 08:46 here, 08:47 in some accounts.
21. **Casualty figures** vary by a few for California (98 to 105), Nevada (50 to 60), Helena (33 or 34), Curtiss (19 to 21), Utah (58 or 64), Dobbin (3 or 4) and Pennsylvania (15 to 29, depending on whether the missing and men from other ships are counted).
22. **Sortie times** for most destroyers and minecraft are from memory and marked low. The order in which they cleared the entrance should not be quoted.
23. **Honolulu's near miss** (09:20), **Raleigh's bomb** (09:08) and the **bombs in Drydock No. 1** (09:06 onward) are good to about five minutes.

**Coverage**

24. The NHHC list also names net tenders (Ash, Cinchona, Cockenoe, Marin, Wapello), the Ford Island ferries Manuwai and Nihoa, fuel and water lighters, several numbered yard tugs, patrol craft and the Coast Guard cutters Reliance and Tiger. I do not know where they were and they have no records.
25. The dredge Turbine (a contractor's vessel) is included because Nevada and St. Louis had to work round it. Its position is assumed.
26. Dimensions of YFD-2, YG-17, the coastal minesweepers, the gate vessel and the dredge are approximate.

---

## 15. Sources

None of these was opened in this session; the URLs are given from memory so that the facts can be checked.

- Naval History and Heritage Command, "Ships Present at Pearl Harbor, 0800 7 December 1941": https://www.history.navy.mil/research/library/online-reading-room/title-list-alphabetically/s/ships-present-at-pearl-harbor.html
- NHHC, Pearl Harbor ship action reports: https://www.history.navy.mil/research/archives/digital-exhibits-highlights/action-reports/wwii-pearl-harbor-attack.html
- CINCPAC report of 15 February 1942 (HyperWar): https://www.ibiblio.org/hyperwar/USN/rep/Pearl/CinCPac.html
- Ship action reports and logs (HyperWar): https://www.ibiblio.org/hyperwar/USN/ships/logs/index.html
- Joint Congressional Committee hearings, 1946: https://www.ibiblio.org/pha/
- Homer N. Wallin, *Pearl Harbor: Why, How, Fleet Salvage and Final Appraisal* (1968): https://www.ibiblio.org/hyperwar/USN/Wallin/index.html
- Bureau of Ships War Damage Reports: https://www.history.navy.mil/research/library/online-reading-room/title-list-alphabetically/w/war-damage-reports.html
- *Dictionary of American Naval Fighting Ships*: https://www.history.navy.mil/research/histories/ship-histories/danfs.html
- National Park Service, Pearl Harbor National Memorial: https://www.nps.gov/perl/index.htm
- D. J. Lenihan (ed.), *Submerged Cultural Resources Study: USS Arizona Memorial and Pearl Harbor National Historic Landmark* (NPS, 1989): https://www.nps.gov/parkhistory/online_books/usar/scrs.htm
- S. E. Morison, *The Rising Sun in the Pacific* (1948), berthing chart for 0755.
- Alan D. Zimm, *Attack on Pearl Harbor: Strategy, Combat, Myths, Deceptions* (2011).
- John F. De Virgilio, "Japanese Thunderfish", *Naval History* (Winter 1991).
- Wenger, Cressman and Di Virgilio, Pearl Harbor Tactical Studies series (Naval Institute Press).
- Gordon W. Prange, *At Dawn We Slept* (1981); Walter Lord, *Day of Infamy* (1957).
- Wikipedia, "List of United States Navy ships present at Pearl Harbor, December 7, 1941" (starting point only): https://en.wikipedia.org/wiki/List_of_United_States_Navy_ships_present_at_Pearl_Harbor,_December_7,_1941
- USGS Historical Topographic Map Collection, Puuloa, Waipahu and Honolulu quadrangles, 1953-54: https://ngmdb.usgs.gov/topoview/
- USGS 3D Elevation Program: https://www.usgs.gov/3d-elevation-program
- Copernicus Sentinel-2: https://dataspace.copernicus.eu/

---

## 16. Using the JSON

- `ships[]`: one record per vessel, 123 in all (101 commissioned ships, 12 PT boats, yard craft, one hulk, one dredge). `lat`, `lon` and `headingDeg` are the 07:55 state, except YG-17 (her fire-fighting position).
- `confidence` and `positionConfidence` grade where the ship is drawn. `eventConfidence` grades the damage log.
- `damage[]`: `t`, `type`, `side`, `location`, `detail`, plus `alongFrac` and `confidence` where known. A `t` in date form is a later day.
- `state[]`: `listDeg` is the magnitude, `listSide` the side, and `listDegSigned` uses + for starboard down. `settleM` is sinkage amidships. Entries with `basis: "interpolated"` or `"estimated"` are mine.
- `movement[]`: `basis` is `documented` (the event and its time are in the record as I remember it), `estimated`, `interpolated` (generated along the channel) or `assumed` (the offshore stations). `speedKn` is the mean speed over the leg that follows. `astern: true` marks a ship moving stern first.
- `sortie`: the recorded time of getting under way, the time shown, the route and the confidence in the time.
- `onDeckOf`, `ashore`, `hauledOut`: PT boats on Ramapo and on the pier, and Swan on the marine railway, are not afloat.
- `berths[]`: berth, quay and buoy positions, so that other ships can be placed. `landmarks[]`: points measured on the maps. `routes`: the channel way-points; every leg was checked against the water mask.
- `meta.crossFileNotes` repeats section 13.

The JSON was produced by a generator script kept in the session scratchpad (`us_ships/g0.py` to `g5.py`), not typed by hand, so the positions can be regenerated if a berth is corrected.
