# Pearl Harbor, 7 December 1941: master chronology, background and aftermath

Research dossier for the three.js reconstruction: the spine of the narration. The machine-readable companion is `chronology.json` in the same directory; every table below marked "from the JSON" is generated from it, so the two cannot drift apart.

## 0. How far to trust this file

**Nothing in this dossier was checked on the web in this session.** The search allowance shared by all research agents was already used up when this dossier started: every query was refused. Direct page fetches also failed (en.wikipedia.org and www.history.navy.mil did not resolve).

The file therefore rests on two things:

- **The standard published record as I know it**: the Joint Congressional Committee report and hearings, the CINCPAC report of 15 February 1942, ship action reports, Prange, Lord, Arakaki and Kuborn, Zimm, Agawa, Layton, Morton, Kirby and Heinl.
- **The sibling dossiers in this directory** (`warnings`, `wave1`, `wave2`, `kido_butai`, `people`, `environment`). Some of their items were confirmed from search results earlier in the run. No clock time here contradicts them.

How to read the confidence levels:

| Level | Meaning |
|---|---|
| high | The standard accounts agree on it. It was not re-read in a primary source today. |
| medium | Well attested, but the minute, the count or the wording varies between sources, or it is recalled without a cross-check. |
| low | An estimate, an approximate hour, or a position placed by geometry or place-name. |

Three cautions for whoever writes the narration:

1. **Quotations.** Each quote in the JSON carries `wordingVerified`. Where it is `false` the wording is from memory of the cited source and must be checked before it goes on screen. Section 7 marks which quotes are safe.
2. **Positions.** Carrier-force positions are the dead-reckoned estimates of `kido_butai.json`. Enterprise and Lexington are placed from stated distances, not logged positions. Ship and airfield coordinates reuse the approximations in `people.json` and `wave2.json`; the ship-position dataset should override them.
3. **Foreign clock times.** Washington, Tokyo and the Asian landings are converted to Hawaii time. The conversions are arithmetic; the local hours they start from are, in several cases, good only to half an hour (section 9).

## 1. Conventions

- Times are Hawaii local time on 7 December 1941 (UTC−10:30) unless a date is given. Tokyo = Hawaii + 19 h 30 min. Washington (EST) = Hawaii + 5 h 30 min. GMT = Hawaii + 10 h 30 min.
- Positions are decimal degrees WGS84, west longitudes negative.
- In the tables, **D** marks a disputed time; section 3 gives the alternatives and the value adopted.
- Every timeline entry in the JSON has a stable `id` (`chr_001` onward, in chronological order) so that narration and shot lists can point at it. The tables below are in the same order.
- `place` in the JSON is an id from its `places` list for fixed sites. Moving units (`kido_butai`, `first_wave`, `second_wave`, `enterprise`) carry their own latitude and longitude in each record.

The three numbers the narration will use most:

| | First wave | Second wave | Total |
|---|---|---|---|
| Aircraft that reached Oahu | 183 (of 189 planned) | 167 (of 171 planned) | **350** |
| Lost | 9 | 20 | 29 |

The popular "353 aircraft" counts planes that were planned or that aborted. Say 350.

## 2. Master timeline

The JSON timeline has **192 entries**: 17 for the prelude, 171 for 7 December and 4 for 8 December. **137** fall between 03:42 and 10:00 on the 7th. 39 are flagged as disputed. Confidence: 57 high, 117 medium, 18 low.

### 2.1 Prelude: 25 November to 6 December

| Date | Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|---|
| 25 Nov 1941 | 10:30 **D** | Hitokappu (Tankan) Bay, Etorofu, Kuril Islands | 44.95, 147.68 | The Kido Butai - six carriers, two battleships, two heavy cruisers, one light cruiser, nine destroyers, three submarines and seven tankers - sorties from Hitokappu Bay in the Kurils under radio silence (06:00 on 26 November, Tokyo time). | high | SS10 via Prange; PHA Report |
| 26 Nov 1941 | 11:30 | Department of State (State, War and Navy Building), Washington | 38.8976, -77.0391 | Secretary of State Cordell Hull hands Ambassadors Nomura and Kurusu the ten-point 'Hull note' demanding Japan's withdrawal from China and Indochina - about 25 hours after the strike force sailed. *(17:00 EST)* | medium | FRUS |
| 27 Nov 1941 | 13:07 | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | Washington originates the Navy 'war warning' to Kimmel and Hart; the Army's message No. 472 reaches General Short the same afternoon and he orders Alert No. 1, defence against sabotage only. | high | PHA; sibling warnings.json (time of origin 272337 GCT) |
| 28 Nov 1941 | n/a | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | Task Force 8 (Vice Adm William F. Halsey in USS Enterprise) leaves Pearl Harbor to ferry twelve Marine F4F-3 Wildcats of VMF-211 to Wake Island. | high | NHHC; Prange |
| 30 Nov 1941 | 18:35 | Tokyo (Imperial Palace) | 35.6852, 139.7528 | Imperial Conference in Tokyo: in the Emperor's presence the government formally decides on war with the United States, Britain and the Netherlands. *(14:05 JST, 1 December)* | medium | Prange; Ike, Japan's Decision for War |
| 1 Dec 1941 | 22:00 | Hashirajima anchorage, Inland Sea (Combined Fleet flagship Nagato) | 33.98, 132.42 | From the battleship Nagato, Admiral Yamamoto's headquarters signals the fleet 'Niitakayama nobore 1208' - Climb Mount Niitaka 1208: hostilities will open on 8 December, Tokyo date. *(17:30 JST, 2 December)* | high | SS10 via Prange; sibling warnings.json |
| 2 Dec 1941 | n/a | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | Told that radio intelligence has lost track of four Japanese carriers, Kimmel asks his intelligence officer Edwin Layton whether they could be rounding Diamond Head without his knowing it. | medium | Layton testimony, PHA; Layton, And I Was There |
| 3 Dec 1941 | n/a | Wake Island | 19.28, 166.65 | Enterprise flies off VMF-211's twelve Wildcats to Wake and turns for home; heavy weather delays her return, planned for the evening of 6 December, into the 7th. *(4 December, Wake date)* | medium | NHHC; Cressman, A Magnificent Fight |
| 5 Dec 1941 | n/a | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | Task Force 12 (Rear Adm John H. Newton in USS Lexington) leaves Pearl Harbor to ferry eighteen SB2U-3 Vindicators of VMSB-231 to Midway. No aircraft carrier remains in port. | high | NHHC; Prange |
| 5 Dec 1941 | 18:15 | Gulf of Siam, south of Cape Cambodia | 8, 106.1 | An RAAF Hudson from Kota Bharu sights Japanese invasion convoys south of Cape Cambodia steering west into the Gulf of Siam. *(about 12:15 on 6 December, Malaya time)* | low | Gillison, Royal Australian Air Force 1939-1942 |
| 6 Dec 1941 | 11:30 | Kido Butai (at sea) | 32.711, -158.07 | Refuelling complete and the tankers sent away, the Kido Butai turns due south and works up to 24 knots for the final run-in; Yamamoto's message is read to all hands and the 'Z' flag is hoisted in Akagi. | medium | SS10 via Prange; sibling kido_butai.json |
| 6 Dec 1941 | 15:30 | The White House, Washington | 38.8977, -77.0365 | President Roosevelt's personal appeal for peace to Emperor Hirohito is dispatched to Tokyo; delayed there by the censors, it reaches the Emperor only as the attack begins. *(21:00 EST)* | medium | FRUS; Prange |
| 6 Dec 1941 | 16:00 | The White House, Washington | 38.8977, -77.0365 | Roosevelt reads the first thirteen parts of Japan's intercepted fourteen-part reply and tells Harry Hopkins: 'This means war.' No warning goes to Hawaii. *(about 21:30 EST)* | high | Testimony of Cdr Lester R. Schulz, PHA; sibling warnings.json |
| 6 Dec 1941 | 18:00 | Japanese Consulate General, 1742 Nuuanu Avenue | 21.3216, -157.8537 | The Honolulu consulate cables Takeo Yoshikawa's last ship report: nine battleships in harbour, the carriers and heavy cruisers gone, no barrage balloons, no sign of air patrols. | medium | PHA exhibits; sibling warnings.json |
| 6 Dec 1941 | 18:30 | Hamilton Field, California | 38.06, -122.51 | B-17s of the 38th and 88th Reconnaissance Squadrons begin taking off from Hamilton Field, California, for Hickam - unarmed, low on fuel, the first leg of a ferry flight to the Philippines. Twelve will reach Oahu in mid-attack. *(about 21:00 PST)* | low | A&K |
| 6 Dec 1941 | 21:35 | Navy intercept station, Bainbridge Island, Washington State | 47.63, -122.52 | The Navy's Bainbridge Island station intercepts Part 14 of the Japanese memorandum, which breaks off negotiations. *(03:05 EST, 7 December)* | medium | PHA; sibling warnings.json |
| 6 Dec 1941 | 23:07 | Navy intercept station, Bainbridge Island, Washington State | 47.63, -122.52 | A second intercept instructs Nomura to deliver the reply at 1:00 p.m. Washington time - 7:30 a.m. in Hawaii. *(04:37 EST, 7 December)* | high | PHA; sibling warnings.json |

### 2.2 7 December, midnight to the launch (00:00 to 05:59)

| Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|
| 00:42 | Off the harbour entrance | 21.2092, -158.0149 | Submarine I-16 releases the first of five Type A midget submarines about 7 nautical miles off the harbour entrance. | medium | SS10 via combinedfleet.com; sibling kido_butai.json |
| 01:16 | Off the harbour entrance | 21.167, -157.967 | I-22 launches her midget (Lt Naoji Iwasa, senior officer of the five). | medium | combinedfleet.com; sibling kido_butai.json |
| 02:15 | Off the harbour entrance | 21.1294, -157.8508 | I-18 launches her midget. | medium | combinedfleet.com; sibling kido_butai.json |
| 02:57 | Off the harbour entrance | 21.2317, -157.9425 | I-20 launches her midget - the boat USS Ward will sink at 06:45. | medium | combinedfleet.com; sibling kido_butai.json |
| 03:00 | Kido Butai (at sea) | 26.511, -158.07 | Aboard the six carriers, some 360 nautical miles north of Oahu, the aircrews are roused; aircraft are armed and brought up to the flight decks. | low | Prange; sibling kido_butai.json |
| 03:33 | Off the harbour entrance | 21.25, -158.1405 | I-24 launches the last midget, Ensign Kazuo Sakamaki's, with a broken gyrocompass. | medium | combinedfleet.com; Sakamaki, I Attacked Pearl Harbor |
| 03:42 | Off the harbour entrance | 21.2727, -157.9821 | The minesweeper USS Condor sights a periscope in the dark about 1.75 nautical miles south of the entrance buoys - the first contact of the day. | high | PHA; AR USS Ward; sibling warnings.json |
| 03:57 | Off the harbour entrance | 21.28, -157.975 | Condor signals the patrol destroyer USS Ward by blinker light: 'Sighted submerged submarine on westerly course, speed 9 knots.' | high | PHA; sibling warnings.json |
| 04:00 | Opana radar site | 21.6856, -158.01 | The Army's mobile radar stations begin their daily 04:00-07:00 watch; Opana is on the air by about 04:15. Lt Kermit Tyler takes the pursuit officer's seat at the Fort Shafter Information Center. | high | PHA; sibling warnings.json |
| 04:08 | Off the harbour entrance | 21.275, -157.98 | Ward goes to general quarters and searches by sonar for about an hour; she finds nothing and makes no report. | medium | AR USS Ward; sibling warnings.json |
| 04:30 | The White House, Washington | 38.8977, -77.0365 | Roosevelt is handed Part 14 and remarks that the Japanese appear to be about to break off negotiations. *(about 10:00 EST)* | medium | Testimony of Capt John R. Beardall, PHA |
| 04:58 | Anti-torpedo net gate, entrance channel | 21.33, -157.9695 | The anti-torpedo net gate across the entrance channel is opened for the returning minesweepers. It will stay open for nearly four hours. | medium | PHA; sibling warnings.json |
| 05:00 | Kido Butai (at sea) | 25.711, -158.07 | The Kido Butai shifts into its launch formation, the carriers in two columns of three. *(00:30 JST, 8 December)* | medium | Genda memoir; sibling kido_butai.json |
| 05:08 | Anti-torpedo net gate, entrance channel | 21.33, -157.9695 | USS Crossbill passes in through the open gate. | medium | PHA; sibling warnings.json |
| 05:20 | Off the harbour entrance | 21.275, -157.98 | Ward and Condor discuss the sighting by voice radio; the Bishop's Point radio station hears the exchange and passes nothing on. | medium | PHA; sibling warnings.json |
| 05:30 | Kido Butai (at sea) | 25.511, -158.07 | The cruisers Tone and Chikuma each catapult a reconnaissance floatplane: Chikuma's for Pearl Harbor, Tone's for the Lahaina anchorage off Maui. *(01:00 JST)* | high | SS10 via Prange; sibling kido_butai.json |
| 05:32 | Anti-torpedo net gate, entrance channel | 21.33, -157.9695 | Condor enters harbour. With the tug Keosanqua due out and Antares due in, the gate is left open. | medium | PHA; sibling warnings.json |
| 05:50 | Kido Butai (at sea) | 25.378, -158.07 | The carriers turn east into the wind at 24 knots, decks pitching in a heavy swell. *(01:20 JST)* | medium | SS10 via Prange; sibling kido_butai.json |
| 05:55 | War Department, Munitions Building, Constitution Avenue | 38.892, -77.0445 | General Marshall, back from his Sunday ride, reads the fourteen-part message and the 1:00 p.m. delivery instruction and begins drafting a warning to the Pacific commands. *(11:25 EST)* | medium | PHA; sibling warnings.json |

### 2.3 Launch and approach (06:00 to 07:54)

| Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|
| 06:00 **D** | Kido Butai (at sea) | 25.4, -158.001 | About 230 nautical miles north of Oahu the first wave begins to launch, fighters first. *(01:30 JST)* | high | SS10 via Prange and Zimm; sibling wave1.json |
| 06:15 | Kido Butai (at sea) | 25.435, -157.897 | 183 of a planned 189 aircraft are airborne in about fifteen minutes: 49 level bombers, 40 torpedo bombers, 51 dive bombers and 43 fighters. | high | SS10; sibling wave1.json |
| 06:18 **D** | USS Enterprise (at sea) | 21.2, -161.8 | USS Enterprise, about 215 nautical miles west of Oahu, launches eighteen SBD Dauntlesses to scout ahead and land at Ford Island. They will arrive in the middle of the attack. | medium | Enterprise action report; Stafford, The Big E; Cressman & Wenger, Steady Nerves and Stout Hearts |
| 06:20 | Kido Butai (at sea) | 25.446, -157.862 | Formed up behind Commander Mitsuo Fuchida, the first wave sets course south for Oahu. | medium | Fuchida; sibling wave1.json |
| 06:25 **D** | Kota Bharu landing beaches (Sabak / Badang), Kelantan, Malaya | 6.17, 102.31 | Off Kota Bharu in northern Malaya, Japanese warships open fire on the beach defences: the Pacific War begins here, about ninety minutes before the first bomb falls on Pearl Harbor. *(about 00:25 on 8 December, Malaya time)* | medium | Kirby, The War Against Japan vol. I; Tsuji |
| 06:26 | Honolulu (city centre) | 21.3069, -157.8583 | Sunrise at Honolulu. The first wave is climbing above a solid layer of cloud. | high | Computed (environment.json); Prange |
| 06:30 | Off the harbour entrance | 21.258, -157.978 | The stores ship USS Antares, arriving with a barge in tow, sights what looks like a small conning tower following her and alerts Ward. | medium | PHA; AR USS Antares; sibling warnings.json |
| 06:30 | War Department, Munitions Building, Constitution Avenue | 38.892, -77.0445 | Marshall's warning is filed at the War Department Signal Center. Atmospheric conditions block the Army radio circuit to Honolulu, so it goes by commercial telegraph. *(12:00 EST)* | high | PHA; sibling warnings.json |
| 06:33 | Off the harbour entrance | 21.255, -157.977 | Navy PBY 14-P-1 (Ensign William Tanner) sees the object and drops smoke pots to mark it. | medium | PHA; sibling warnings.json |
| 06:37 | Off the harbour entrance | 21.253, -157.979 | Ward's watch officer sights the conning tower astern of Antares and calls Lieutenant Outerbridge to the bridge. | high | AR USS Ward; sibling warnings.json |
| 06:40 | Off the harbour entrance | 21.252, -157.977 | Ward goes to general quarters and rings up 25 knots. | high | AR USS Ward |
| 06:45 | USS Ward's attack on the midget submarine | 21.25, -157.975 | The first American shots of the war: Ward fires two rounds at point-blank range - the second holes the conning tower - and drops depth charges. The midget submarine sinks in 400 metres of water. | high | AR USS Ward; PHA; Hawaii Undersea Research Laboratory (2002) |
| 06:45 | Opana radar site | 21.6856, -158.01 | Opana and two other northern radar stations plot a single aircraft about 130 miles north, heading south - one of the cruiser floatplanes. No one is alarmed. | medium | PHA; sibling warnings.json |
| 06:47 | War Department, Munitions Building, Constitution Avenue | 38.892, -77.0445 | Marshall's warning leaves Washington by Western Union, bound for San Francisco and RCA's circuit to Honolulu. It carries no priority marking. *(12:17 EST)* | high | PHA; sibling warnings.json |
| 06:48 | Off the harbour entrance | 21.255, -157.97 | Ward intercepts a motor sampan inside the restricted area; its crew wave a white flag. | medium | AR USS Ward; sibling warnings.json |
| 06:51 | USS Ward's attack on the midget submarine | 21.252, -157.974 | Ward radios the Fourteenth Naval District: 'We have dropped depth charges upon subs operating in defensive sea area.' | high | AR USS Ward; PHA |
| 06:53 | USS Ward's attack on the midget submarine | 21.252, -157.974 | Outerbridge sends a stronger report: 'We have attacked, fired upon, and dropped depth charges upon submarine operating in defensive sea area.' | high | AR USS Ward; PHA |
| 07:00 | Opana radar site | 21.6856, -158.01 | The radar watch ends. Five stations shut down and the plotters leave the Information Center; at Opana, Privates Lockard and Elliott keep the set running for practice while they wait for the breakfast truck. | high | PHA; sibling warnings.json |
| 07:00 | Off the harbour entrance | 21.25, -157.975 | PBY 14-P-1 reports in code that it has sunk a submarine one mile south of the entrance; decoding and a request for confirmation swallow half an hour. | medium | PHA; sibling warnings.json |
| 07:00 | First wave (in flight) | 23.68, -157.9 | Fuchida tunes his direction finder to Honolulu station KGMB, corrects his course by five degrees and hears the weather over Oahu: partly cloudy, visibility good. | medium | Fuchida, 'I Led the Air Attack on Pearl Harbor' (1952); sibling wave1.json |
| 07:02 | Opana radar site | 21.6856, -158.01 | Opana picks up the largest echo its operators have ever seen: a mass of aircraft 132 miles out, three degrees east of north. | high | PHA (Lockard and Elliott testimony); sibling warnings.json |
| 07:03 | Off the harbour entrance | 21.26, -157.97 | Ward gains a second sonar contact and at 07:05 drops more depth charges; an oil slick comes up. | medium | AR USS Ward; sibling warnings.json |
| 07:06 **D** | Aircraft Information Center, Fort Shafter | 21.347, -157.8865 | Private Elliott telephones the Information Center; the switchboard operator, Private Joseph McDonald, takes the message. | medium | PHA; NPS; sibling warnings.json |
| 07:12 | Headquarters, Fourteenth Naval District, Navy Yard | 21.355, -157.956 | Ward's report, delayed in decoding, reaches the district duty officer, Lt Cdr Harold Kaminski, who starts telephoning his seniors. | medium | PHA; sibling warnings.json |
| 07:15 | Kido Butai (at sea) | 25.169, -157.793 | The second wave begins to launch: 54 level bombers, 78 dive bombers and 35 fighters - 167 of a planned 171 - under Lt Cdr Shigekazu Shimazaki. *(02:45 JST)* | high | SS10; sibling wave2.json |
| 07:15 | Headquarters, Fourteenth Naval District, Navy Yard | 21.355, -157.956 | Captain Earle and Admiral Bloch discuss Ward's report and, after months of false submarine alarms, decide to wait for confirmation. | medium | PHA; sibling warnings.json |
| 07:20 | Aircraft Information Center, Fort Shafter | 21.347, -157.8865 | Lieutenant Tyler, assuming the echo is the flight of B-17s due from California, tells Opana: 'Well, don't worry about it.' | high | Tyler testimony, Roberts Commission and PHA; sibling warnings.json |
| 07:25 | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | The Ward report reaches the fleet duty officer, Commander Vincent Murphy. Opana's echo is now 62 miles out. | medium | PHA; sibling warnings.json |
| 07:30 | Department of State (State, War and Navy Building), Washington | 38.8976, -77.0391 | One o'clock in Washington: the hour Tokyo set for delivering its note passes. The embassy is still typing; Nomura has asked for a postponement to 1:45. *(13:00 EST)* | high | PHA; FRUS |
| 07:30 | First wave (in flight) | 22.36, -157.96 | Through a break in the cloud Fuchida sights surf on the north shore of Oahu. | medium | Fuchida (1952); sibling wave1.json |
| 07:30 **D** | Kido Butai (at sea) | 25.203, -157.689 | The second wave is formed up and gone. Nagumo keeps the carriers heading south to shorten the flight home. | low | sibling kido_butai.json and wave2.json |
| 07:33 | RCA office, 223 South King Street, Honolulu | 21.3078, -157.8612 | Marshall's warning arrives at the RCA office in Honolulu, 22 minutes before the first bombs, and is sorted for routine delivery by motorcycle messenger. | high | PHA; sibling warnings.json |
| 07:35 **D** | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | Chikuma's floatplane, unseen above the harbour, reports the fleet in port - nine battleships, one heavy cruiser, six light cruisers - with wind and cloud over the target. *(about 03:05 JST)* | medium | SS10 via Prange; sibling warnings.json |
| 07:35 | Lahaina Roads, Maui | 20.86, -156.72 | Tone's floatplane reports the Lahaina anchorage empty: the whole fleet is in Pearl Harbor. | medium | SS10 via Prange; sibling warnings.json |
| 07:39 | Opana radar site | 21.6856, -158.01 | Opana loses the echo about 20 miles out, in the clutter of the island's own mountains. | high | PHA; sibling warnings.json |
| 07:40 **D** | First wave (in flight) | 21.9, -157.99 | Off Kahuku Point Fuchida fires one signal flare for 'surprise achieved', then a second when the fighters fail to respond. The dive bombers read two flares as 'surprise lost' and race in ahead of the torpedo planes. *(03:10 JST)* | high | Fuchida (1952); Prange; Zimm; sibling wave1.json |
| 07:40 | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | Murphy telephones Admiral Kimmel at his quarters on Makalapa with the Ward report. Kimmel: 'I'll be right down.' | medium | PHA; Prange |
| 07:45 | Opana radar site | 21.6856, -158.01 | Lockard and Elliott shut down the set and leave by truck for breakfast. | medium | PHA; sibling warnings.json |
| 07:48 **D** | NAS Kaneohe Bay | 21.445, -157.766 | The first blow of the air raid falls on the windward shore: eleven Zeros strafe the flying boats at Naval Air Station Kaneohe Bay. | medium | AR NAS Kaneohe Bay; Wenger, Cressman & Di Virgilio, No One Avoided Danger; sibling wave1.json |
| 07:49 | First wave (in flight) | 21.635, -158.19 | Fuchida has his radioman tap out 'To, To, To' - the order to charge. *(03:19 JST)* | high | Fuchida (1952); SS10; sibling wave1.json |
| 07:51 **D** | Wheeler Field | 21.4856, -158.0385 | Twenty-five dive bombers from Zuikaku fall on Wheeler Field, where the Army's fighters stand wingtip to wingtip against sabotage. | medium | A&K; sibling wave1.json |
| 07:51 | Destroyer nest in East Loch, north of Ford Island (USS Monaghan) | 21.376, -157.946 | The ready-duty destroyer USS Monaghan is ordered to sea to join Ward. | high | AR USS Monaghan; sibling warnings.json |
| 07:53 | First wave (in flight) | 21.48, -158.245 | Fuchida radios 'Tora, Tora, Tora' - surprise achieved. The signal is heard aboard Akagi and, by a freak of propagation, aboard Yamamoto's flagship in Japan. *(03:23 JST)* | high | Fuchida (1952); SS10; sibling wave1.json |

### 2.4 The first wave (07:55 to 08:39)

| Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|
| 07:55 **D** | NAS Ford Island, seaplane ramp and Hangar 6 (south-west end) | 21.3592, -157.9628 | The first bomb on Pearl Harbor: a dive bomber from Shokaku hits the seaplane ramp and Hangar 6 at the south end of Ford Island. | high | CINCPAC; PHA; Prange |
| 07:55 | Hickam Field (flight line) | 21.3295, -157.9565 | Shokaku's remaining dive bombers hit the Hawaiian Air Depot and the hangar line at Hickam Field; Zeros strafe the parked bombers. | high | A&K; sibling wave1.json |
| 07:55 **D** | Marine Corps Air Station Ewa | 21.325, -158.0444 | Zeros from Akagi and Kaga begin strafing the Marine aircraft at Ewa; 33 of 48 will be destroyed. | medium | Cressman & Wenger, Infamous Day; sibling wave1.json |
| 07:55 | USS Utah, quay F-11 | 21.3688, -157.9624 | The first torpedoes of the raid: Soryu's planes, sweeping in from the west over the carrier berths and finding no carriers, launch at the old target ship Utah and the cruiser Raleigh. | medium | Di Virgilio; Zimm; sibling wave1.json |
| 07:55 | USS Nevada, quay F-8 | 21.3662, -157.9483 | Aboard the ships the blue 'prep' flag is run up five minutes before morning colours. On Nevada's fantail the band forms up; it will play the national anthem through to the end under strafing. | medium | Lord; sibling people.json |
| 07:55 | Main channel at the West Loch turn (USS Helm at 07:55) | 21.342, -157.974 | USS Helm, the only warship under way in the harbour, turns for the open sea. | medium | AR USS Helm; sibling warnings.json |
| 07:56 **D** | USS Utah, quay F-11 | 21.3688, -157.9624 | Two torpedoes hit Utah and one hits Raleigh. | medium | AR USS Raleigh; AR USS Utah; sibling wave1.json |
| 07:57 | USS West Virginia, quay F-6 outboard | 21.3632, -157.9517 | Lt Cdr Shigeharu Murata's Akagi torpedo planes, running down Southeast Loch at 20 metres, put the first torpedoes into West Virginia and Oklahoma. | medium | Di Virgilio; Zimm; sibling wave1.json |
| 07:57 | 1010 Dock (USS Helena, with USS Oglala outboard) | 21.3547, -157.9535 | A torpedo passes under the minelayer Oglala and explodes against the cruiser Helena at 1010 Dock; the blast opens Oglala's hull as well. On her bridge Rear Admiral Furlong hoists 'All ships in harbor sortie.' | medium | AR USS Helena; AR USS Oglala; sibling wave1.json |
| 07:58 | Patrol Wing Two headquarters, Ford Island | 21.3603, -157.9612 | From Ford Island Lt Cdr Logan Ramsey broadcasts in plain language: 'AIR RAID, PEARL HARBOR. THIS IS NOT DRILL.' | high | PHA; sibling warnings.json |
| 08:00 | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | CINCPAC repeats the alarm to Washington, the Atlantic Fleet and the Asiatic Fleet: 'AIR RAID ON PEARL HARBOR X THIS IS NOT DRILL.' | high | PHA (dispatch 071830 GCT); sibling warnings.json |
| 08:00 | Hickam Field (flight line) | 21.329, -157.957 | The first of twelve unarmed B-17s from California arrive over Hickam in the middle of the attack; they scatter to Hickam, Haleiwa, Bellows and a golf course at Kahuku. | medium | A&K |
| 08:00 | USS Oklahoma, quay F-5 outboard | 21.362, -157.9532 | Kaga's twelve torpedo planes, last in line, run into gunfire that is now awake; five are shot down in the next few minutes. | medium | Zimm; sibling wave1.json |
| 08:00 | Manila | 14.6, 120.98 | A Navy radio operator in Manila copies the Pearl Harbor alarm; Admiral Hart is woken about 03:00 and General MacArthur about 03:30 local time. *(about 02:30 on 8 December, Manila time)* | medium | Morton, The Fall of the Philippines |
| 08:00 **D** | North Pacific, about 1,000 nm north-east of Oahu (Cynthia Olson) | 33.7, -145.48 | About 1,000 nautical miles north-east of Honolulu, submarine I-26 surfaces and opens fire on the Army-chartered lumber steamer Cynthia Olson, the first American merchant ship sunk in the Pacific war. All 35 aboard are lost. | low | combinedfleet.com (I-26 TROM); Burlingame, Advance Force Pearl Harbor |
| 08:02 | Battleship Row, south-west end (level bombers' entry point) | 21.358, -157.9575 | Forty-nine level bombers, each carrying one 800-kilogram armour-piercing bomb made from a battleship shell, begin their runs up Battleship Row from the south-west at 3,000 metres. | medium | Fuchida (1952); Zimm; sibling wave1.json |
| 08:02 | USS Nevada, quay F-8 | 21.3662, -157.9483 | Nevada's machine guns open fire on torpedo planes coming in on her port beam and bring one down. | medium | AR USS Nevada |
| 08:03 **D** | USS Nevada, quay F-8 | 21.3662, -157.9483 | A torpedo from a Kaga plane tears a hole in Nevada's port bow. | medium | AR USS Nevada; sibling wave1.json |
| 08:04 | KGMB radio studio, Honolulu | 21.2925, -157.838 | Station KGMB interrupts its Sunday music to order all Army, Navy and Marine personnel to report for duty; the call is repeated at 08:15 and 08:30. | medium | Lord; Prange |
| 08:05 | USS California, quay F-3 | 21.3592, -157.9573 | Two torpedoes hit California, moored alone at the head of the row with her watertight doors open for an inspection. | medium | AR USS California; sibling wave1.json |
| 08:05 | USS Arizona, quay F-7 | 21.3649, -157.95 | Kaga's level bombers hit Arizona aft and put two bombs into the repair ship Vestal alongside her. | medium | AR USS Vestal; Di Virgilio; sibling wave1.json |
| 08:05 | Hickam Field (flight line) | 21.3325, -157.955 | The Honolulu Fire Department receives Hickam's call for help and sends three engine companies; three of its firefighters will be killed there by the second wave. | medium | Honolulu Fire Department history; sibling people.json |
| 08:05 **D** | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | Kimmel, who watched the first torpedoes from his lawn on Makalapa, reaches his headquarters at the Submarine Base. | low | Prange |
| 08:06 **D** | USS Arizona, quay F-7 | 21.3649, -157.95 | An 800-kilogram bomb from a Hiryu level bomber strikes Arizona beside her No. 2 turret. Seconds later her forward magazines explode. 1,177 men die - nearly half of all the Americans killed that day. | medium | BuShips War Damage Report; Stillwell, Battleship Arizona; Di Virgilio; sibling wave1.json |
| 08:08 **D** | USS Oklahoma, quay F-5 outboard | 21.362, -157.9532 | Oklahoma, hit by at least five torpedoes, rolls over until her masts dig into the mud. 429 of her crew are lost; hundreds are trapped inside the hull. | medium | AR USS Oklahoma; NPS; sibling wave1.json |
| 08:08 | USS Tennessee, quay F-6 inboard | 21.3636, -157.9517 | Armour-piercing bombs hit two of Tennessee's turrets; fragments from one mortally wound Captain Mervyn Bennion on the bridge of West Virginia alongside. | medium | AR USS Tennessee; AR USS West Virginia; sibling wave1.json |
| 08:10 | The White House, Washington | 38.8977, -77.0365 | Navy Secretary Frank Knox telephones the President, who is lunching at his desk with Harry Hopkins, and reads him the Pearl Harbor dispatch. *(about 13:40 EST)* | high | Hopkins memorandum of 7 December 1941, in Sherwood, Roosevelt and Hopkins |
| 08:10 | Headquarters Hawaiian Department, Fort Shafter | 21.3456, -157.8881 | The Hawaiian Department goes to Alert No. 3, full deployment; anti-aircraft batteries begin drawing ammunition from the depots. | medium | PHA; sibling warnings.json |
| 08:10 | Fort Kamehameha | 21.3235, -157.9585 | A Zero from Akagi, hit by ground fire, crashes at Fort Kamehameha - among the first Japanese aircraft lost. | medium | A&K; sibling wave1.json |
| 08:10 | Honolulu (city centre) | 21.3147, -157.8597 | Explosions begin in Honolulu, six miles from the harbour. Nearly all are American anti-aircraft shells falling back with fuses unset; they will cause most of the civilian deaths. | medium | Lord; Hawaii War Records Depository; sibling environment.json |
| 08:12 | USS Utah, quay F-11 | 21.3688, -157.9624 | Utah capsizes at her berth; 58 men die. Knocking is heard from inside the hull and one man is cut free. | high | AR USS Utah; NPS |
| 08:12 | CINCPAC headquarters, Submarine Base | 21.356, -157.942 | Kimmel signals the fleet and Washington: 'Hostilities with Japan commenced with air raid on Pearl Harbor.' | medium | PHA; Prange |
| 08:13 | Anti-torpedo net gate, entrance channel | 21.33, -157.9695 | Helm passes the gate vessel outbound at 25 knots. | high | AR USS Helm; sibling warnings.json |
| 08:14 | USS Maryland, quay F-5 inboard (Missouri's berth today) | 21.3622, -157.9534 | Fuchida's own flight, on its second run, drops on Maryland. | low | Fuchida (1952); sibling wave1.json |
| 08:17 | Pearl Harbor entrance sea buoys | 21.3, -157.966 | Outside the channel Helm sights a midget submarine hung up on the reef - Sakamaki's - and at 08:20 opens fire; it slides off and escapes. | medium | AR USS Helm; sibling warnings.json |
| 08:20 **D** | West of Oahu | 21.3, -158.15 | Enterprise's scout bombers fly into the battle. Ensign Manuel Gonzalez is heard on the radio - 'Please don't shoot! This is an American plane' - and is never seen again. Six of the eighteen are lost and eight airmen killed. | medium | Enterprise action report; Cressman & Wenger, Steady Nerves and Stout Hearts; sibling people.json |
| 08:25 | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | The first wave begins to withdraw toward its rendezvous north-west of Kaena Point. Over the harbour there is a lull of about half an hour, broken by stragglers. | medium | CINCPAC; sibling wave1.json |
| 08:27 **D** | Destroyer nest in East Loch, north of Ford Island (USS Monaghan) | 21.376, -157.946 | Monaghan gets under way and heads down the channel west of Ford Island. | high | AR USS Monaghan; sibling warnings.json |
| 08:30 **D** | Haleiwa auxiliary field | 21.6042, -158.1036 | Second Lieutenants George Welch and Kenneth Taylor, who have driven ten miles from Wheeler in a Buick, take off from the Haleiwa strip in two P-40s. Between them they will be credited with six aircraft. | medium | A&K; sibling wave2.json |
| 08:30 | USS Curtiss, off Pearl City / Middle Loch | 21.372, -157.972 | The minesweeper Zane sights a midget submarine inside the harbour, 200 yards astern of the tender Medusa. | medium | AR USS Zane; sibling kido_butai.json |
| 08:30 | Singora (Songkhla), Thailand | 7.2, 100.6 | The main body of General Yamashita's 25th Army begins landing at Singora and Patani in southern Thailand, the springboard for the drive on Singapore. *(about 02:00 on 8 December, Thai time (04:00 JST))* | medium | Kirby, The War Against Japan vol. I |
| 08:32 | USS Nevada, quay F-8 | 21.3662, -157.9485 | Chief Boatswain Edwin Hill jumps to the mooring quay under fire, casts off Nevada's lines and swims back to the ship. | medium | Medal of Honor citation; sibling people.json |
| 08:35 | Department of State (State, War and Navy Building), Washington | 38.8976, -77.0391 | Nomura and Kurusu arrive at the State Department, an hour late. Roosevelt has just telephoned Hull with the news from Hawaii. *(14:05 EST)* | high | FRUS; Hull, Memoirs |
| 08:37 **D** | USS Curtiss, off Pearl City / Middle Loch | 21.3722, -157.9722 | The seaplane tender Curtiss and Medusa open fire on the midget's conning tower; it fires a torpedo that misses and explodes ashore. | medium | AR USS Curtiss; sibling warnings.json |

### 2.5 The second wave (08:40 to 10:00)

| Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|
| 08:40 **D** | USS Nevada, quay F-8 | 21.3662, -157.9483 | Nevada gets under way - the only battleship to do so - and stands down the channel past the burning Arizona, her flag flying, with a junior officer at the conn. | high | AR USS Nevada; sibling wave2.json |
| 08:40 | KGMB radio studio, Honolulu | 21.2925, -157.838 | Honolulu radio tells the public for the first time that Oahu is under attack. Announcer Webley Edwards: 'This is no maneuver. This is the real McCoy!' | medium | Lord; sibling people.json |
| 08:40 | Second wave (in flight) | 21.85, -157.97 | The second wave makes its landfall off Kahuku Point. | medium | SS10 via Prange; sibling wave2.json |
| 08:42 | Gasoline wharf F-4 (USS Neosho) | 21.3607, -157.9553 | The fleet oiler Neosho, loaded with aviation gasoline, backs clear of the Ford Island fuel wharf between California and the burning Oklahoma. | medium | AR USS Neosho |
| 08:43 | Where USS Monaghan rammed the midget submarine | 21.3735, -157.97 | Monaghan rams the midget submarine and finishes it with two depth charges. | high | AR USS Monaghan; sibling warnings.json |
| 08:45 **D** | USS California, quay F-3 | 21.3592, -157.9573 | A bomb penetrates California's upper deck and sets off anti-aircraft ammunition, killing about fifty men. | medium | AR USS California; sibling wave2.json |
| 08:45 | USS Arizona, quay F-7 | 21.3647, -157.9497 | Vestal, on fire and listing, gets under way from alongside Arizona on the orders of Commander Cassin Young, who had been blown overboard and swam back. | medium | AR USS Vestal; sibling people.json |
| 08:46 **D** | Anti-torpedo net gate, entrance channel | 21.33, -157.9695 | The net gate is finally closed. | medium | PHA; sibling warnings.json |
| 08:47 | Destroyer berth in East Loch (USS Blue) | 21.376, -157.944 | The destroyer Blue gets under way with four ensigns in command; by 09:10 she is clear of the channel and hunting submarines. | medium | AR USS Blue |
| 08:50 | Department of State (State, War and Navy Building), Washington | 38.8976, -77.0391 | Hull receives the two envoys, reads the note he already knows and dismisses them: he has never seen a document 'more crowded with infamous falsehoods and distortions'. *(14:20 EST)* | high | FRUS (memorandum of conversation, 7 December 1941) |
| 08:50 | Wheeler Field | 21.4856, -158.0385 | Four P-36s led by Lt Lewis Sanders take off from Wheeler and climb toward Kaneohe; one pilot, Lt Philip Rasmussen, is still in his pyjamas. | medium | A&K; sibling wave2.json |
| 08:52 | The White House, Washington | 38.8977, -77.0365 | Press secretary Stephen Early announces the attack to the wire services. Within minutes radio networks across the United States break into their Sunday programmes. *(14:22 EST)* | high | White House press release; Prange |
| 08:54 | Second wave (in flight) | 21.6, -157.88 | Shimazaki orders the second wave to attack. There are no torpedo planes this time: level bombers go for the airfields, dive bombers for the ships. *(04:24 JST)* | high | SS10 via Prange; sibling wave2.json |
| 08:56 | NAS Kaneohe Bay | 21.445, -157.766 | Eighteen level bombers from Shokaku bomb Kaneohe, destroying a hangar; Zeros follow. Of the station's 36 PBYs, 27 are destroyed and six damaged; only the three out on patrol escape. | medium | AR NAS Kaneohe Bay; No One Avoided Danger; sibling wave2.json |
| 08:57 | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | Seventy-eight dive bombers led by Lt Cdr Takashige Egusa come over the Koolau Range from the east and dive through smoke and heavy fire on the ships that still look undamaged. | medium | Zimm; sibling wave2.json |
| 09:00 | Hickam Field (flight line) | 21.332, -157.9528 | Twenty-seven level bombers from Zuikaku pattern-bomb Hickam: the hangars, the mess hall and the great consolidated barracks. Hickam's dead will number about 189. | medium | A&K; sibling wave2.json |
| 09:00 | CBS studios, New York | 40.759, -73.979 | On CBS, John Daly reads the bulletin to the nation: 'The Japanese have attacked Pearl Harbor, Hawaii, by air, President Roosevelt has just announced.' *(about 14:30 EST)* | medium | CBS broadcast recording, 7 December 1941 |
| 09:00 | Honolulu Harbor | 21.307, -157.868 | The Dutch liner Jagersfontein, arriving off Honolulu, opens fire with her own guns - the first of America's allies to join the battle. | low | Lord |
| 09:03 **D** | Channel off the Navy Yard | 21.353, -157.964 | Dive bombers single out Nevada, hoping to sink her in the channel and bottle up the harbour. The first of at least five bombs hits her off the Navy Yard. | medium | AR USS Nevada; sibling wave2.json |
| 09:04 | Bellows Field | 21.368, -157.713 | Zeros from Hiryu strafe Bellows Field. Lt George Whiteman is shot down as his P-40 lifts off; Lt Hans Christiansen is killed climbing into his cockpit. | medium | A&K; sibling wave2.json |
| 09:05 | USS Curtiss, off Pearl City / Middle Loch | 21.3722, -157.9722 | A dive bomber hit by gunfire crashes into Curtiss's starboard crane and burns. | high | AR USS Curtiss; sibling wave2.json |
| 09:06 | Dry Dock No. 1 (Pennsylvania, Cassin, Downes) | 21.3517, -157.9567 | A bomb hits the fleet flagship Pennsylvania in Dry Dock No. 1; others set the destroyers Cassin and Downes ablaze at the head of the dock. | high | AR USS Pennsylvania; sibling wave2.json |
| 09:08 | USS Raleigh, quay F-12 | 21.3703, -157.9608 | A bomb passes clean through Raleigh's stern and explodes on the harbour bottom. Her crew, jettisoning topweight, keep her from capsizing. | medium | AR USS Raleigh; sibling wave2.json |
| 09:10 **D** | Hospital Point (Nevada's first grounding) | 21.3487, -157.9662 | Nevada, her forecastle wrecked and burning, is run aground at Hospital Point to keep the channel clear. | medium | AR USS Nevada; BuShips War Damage Report No. 17; sibling wave2.json |
| 09:12 | Floating drydock YFD-2 (USS Shaw, tug Sotoyomo) | 21.3505, -157.9603 | Three bombs hit the destroyer Shaw in the floating drydock and start fires that cannot be fought. | high | AR USS Shaw; sibling wave2.json |
| 09:12 | USS Curtiss, off Pearl City / Middle Loch | 21.3722, -157.9722 | A bomb hits Curtiss and explodes below decks; about twenty of her men are killed. | high | AR USS Curtiss; sibling wave2.json |
| 09:15 **D** | NAS Kaneohe Bay | 21.449, -157.756 | Lt Fusata Iida of Soryu, his Zero streaming fuel, turns back and dives into the ground at Kaneohe. | low | No One Avoided Danger; sibling wave2.json |
| 09:15 | Pearl Harbor entrance sea buoys | 21.295, -157.965 | Two bombs near-miss Helm outside the entrance, flooding her forward compartments. | medium | AR USS Helm; sibling wave2.json |
| 09:20 **D** | Navy Yard piers (berth B-21: Honolulu and St. Louis) | 21.3562, -157.9492 | A bomb bursts under water beside the cruiser Honolulu at the Navy Yard piers, opening her hull. In Dry Dock No. 1 the dock is flooded to fight the fires. | medium | AR USS Honolulu; sibling wave2.json |
| 09:30 **D** | Floating drydock YFD-2 (USS Shaw, tug Sotoyomo) | 21.3505, -157.9603 | Shaw's forward magazines explode in a vast ball of fire - the most famous photograph of the day. Her bow is blown off; the floating drydock sinks. | high | AR USS Shaw; sibling wave2.json |
| 09:30 | Chequers, Buckinghamshire (the Prime Minister's country house) | 51.743, -0.782 | At Chequers, Winston Churchill hears of the attack on the BBC nine o'clock news and telephones Roosevelt, who tells him: 'We are all in the same boat now.' *(21:00 British time)* | medium | Churchill, The Grand Alliance |
| 09:30 | Shanghai (Huangpu River, the Bund) | 31.24, 121.49 | At Shanghai, Japanese forces sink the British gunboat HMS Peterel and seize the American gunboat USS Wake at her moorings. *(about 04:00 on 8 December, Shanghai time)* | low | Morison, The Rising Sun in the Pacific |
| 09:31 | Navy Yard piers (berth B-21: Honolulu and St. Louis) | 21.3562, -157.9492 | The cruiser St. Louis backs out of her berth and heads for the sea at 22 knots. | high | AR USS St. Louis; sibling wave2.json |
| 09:37 **D** | Dry Dock No. 1 (Pennsylvania, Cassin, Downes) | 21.3517, -157.9567 | Torpedo warheads and magazines on Downes explode; Cassin slips from her keel blocks and rolls against her. | medium | AR USS Pennsylvania; AR USS Downes; sibling wave2.json |
| 09:45 | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | The last attacks on the harbour end and the second wave withdraws. The raid has lasted one hour and fifty minutes. | medium | CINCPAC; sibling wave2.json |
| 09:45 **D** | Aiea Shoal (Vestal beached) | 21.3745, -157.9425 | Vestal, settling by the stern, is run aground on Aiea Shoal to save her. | medium | AR USS Vestal |
| 10:00 | 1010 Dock (USS Helena, with USS Oglala outboard) | 21.3547, -157.9535 | Oglala, towed clear of Helena, capsizes against 1010 Dock. The last Japanese aircraft leave their rendezvous for the carriers; Fuchida is still circling to assess the damage. | medium | AR USS Oglala; sibling wave2.json |

### 2.6 The rest of the day (10:01 to midnight)

| Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|
| 10:02 | USS California, quay F-3 | 21.3592, -157.9573 | With burning oil drifting down on her, California is ordered abandoned; at 10:15 the order is cancelled and the crew return, but she goes on settling for three days. | medium | AR USS California |
| 10:04 **D** | Pearl Harbor entrance sea buoys | 21.297, -157.961 | St. Louis clears the channel at speed; two torpedoes fired by a midget submarine explode on the reef beside her. | medium | AR USS St. Louis; sibling wave2.json |
| 10:10 | Kido Butai (at sea) | 24.703, -157.689 | About 190 nautical miles north of Oahu the first returning aircraft land on the carriers in a rising sea. | low | Prange; sibling kido_butai.json |
| 10:15 | Singapore | 1.29, 103.85 | Japanese naval bombers from Indochina raid Singapore, a city with its street lights still burning; 61 people are killed. *(about 04:15 on 8 December, Singapore time)* | medium | Kirby, The War Against Japan vol. I |
| 10:30 | Tokyo (Imperial Palace) | 35.6852, 139.7528 | Imperial General Headquarters announces that Japan has entered a state of war with American and British forces in the western Pacific 'before dawn today'. *(06:00 JST, 8 December)* | medium | Japanese press and radio, 8 December 1941 |
| 10:45 **D** | Waipio Point (Nevada's final beaching) | 21.351, -157.9735 | Tugs pull Nevada off Hospital Point and beach her stern-first on Waipio Point, clear of the channel. | medium | AR USS Nevada; sibling wave2.json |
| 11:15 | Iolani Palace (Territorial Governor's office) | 21.3068, -157.8587 | Territorial Governor Joseph Poindexter goes on station KGU to proclaim a state of emergency. | medium | Lord; Allen, Hawaii's War Years; sibling people.json |
| 11:15 | Kido Butai (at sea) | 24.752, -157.539 | The second wave begins landing on the carriers. | low | sibling kido_butai.json and wave2.json |
| 11:42 | Honolulu (city centre) | 21.3069, -157.8583 | The Army orders Honolulu's radio stations off the air so that their signals cannot guide enemy aircraft; they return only for official announcements. | medium | Lord |
| 11:45 | Headquarters Hawaiian Department, Fort Shafter | 21.3456, -157.8881 | RCA messenger Tadao Fuchikami, delayed by roadblocks, delivers Marshall's warning - still in code - to the Fort Shafter signal office. | high | PHA; sibling warnings.json |
| 11:57 | Guam (Apra Harbor / Sumay) | 13.44, 144.66 | Japanese aircraft from Saipan bomb Guam, sinking the minesweeper USS Penguin. *(08:27 on 8 December, Guam time)* | medium | Morison; Lodge, The Recapture of Guam (USMC) |
| 12:00 | Davao, Mindanao | 7.07, 125.61 | Aircraft from the light carrier Ryujo attack Davao in the southern Philippines - the first Japanese strike on the islands. *(about 06:30 on 8 December, Philippine time)* | low | Morton, The Fall of the Philippines |
| 12:15 | Kido Butai (at sea) | 24.798, -157.401 | The second wave is aboard, less twenty aircraft. Twenty-nine in all have failed to return. | low | sibling kido_butai.json and wave2.json |
| 13:00 **D** | Kido Butai (at sea) | 24.832, -157.298 | Fuchida, the last man back, lands on Akagi and reports to Admiral Nagumo: four battleships sunk, four damaged. | low | Fuchida; Prange; Parshall (2010); sibling kido_butai.json |
| 13:00 **D** | Hong Kong (Kai Tak airfield) | 22.33, 114.19 | Japanese aircraft bomb Kai Tak airfield at Hong Kong, destroying the colony's handful of RAF aircraft, as the 38th Division crosses the frontier. *(08:00 on 8 December, Hong Kong time)* | medium | Kirby, The War Against Japan vol. I |
| 13:28 | Wake Island | 19.28, 166.65 | Thirty-six bombers from the Marshall Islands catch Wake Island without warning, destroying seven of the twelve Wildcats Enterprise delivered four days earlier. *(11:58 on 8 December, Wake time)* | medium | Heinl, The Defense of Wake (USMC) |
| 13:30 | Kido Butai (at sea) | 24.855, -157.229 | Nagumo hoists the signal to withdraw. The fuel tanks, the repair shops and the submarine base at Pearl Harbor are untouched, and the American carriers have not been found. | medium | Prange; Zimm; sibling kido_butai.json |
| 14:00 **D** | Niihau | 21.897, -160.16 | A damaged Zero from Hiryu crash-lands on the private island of Niihau; its pilot, Shigenori Nishikaichi, will be killed by islanders six days later. | low | Beekman, The Niihau Incident; sibling wave2.json |
| 14:58 | Headquarters Hawaiian Department, Fort Shafter | 21.3456, -157.8881 | Marshall's warning, decoded at last, reaches General Short - seven hours after the attack began. | high | PHA; sibling warnings.json |
| 15:00 | The White House, Washington | 38.8977, -77.0365 | Roosevelt meets his Cabinet, calling it the most serious such meeting since Lincoln's in 1861, and then the leaders of Congress. *(20:30 EST)* | medium | Stimson diary; Perkins, The Roosevelt I Knew |
| 15:30 | Iolani Palace (Territorial Governor's office) | 21.3068, -157.8587 | Governor Poindexter signs the proclamation placing Hawaii under martial law; General Short becomes military governor. It is announced at 16:25 and will last until October 1944. | medium | Allen, Hawaii's War Years; sibling people.json |
| 16:10 | Tokyo (Imperial Palace) | 35.6852, 139.7528 | The Imperial Rescript declaring war on the United States and the British Empire is issued in Tokyo - more than eight hours after the first bomb. *(about 11:40 JST, 8 December)* | medium | Japan Times & Advertiser, 8 December 1941 |
| 17:00 | USS Enterprise (at sea) | not established | Acting on a false sighting of Japanese ships south of Oahu, Enterprise launches a strike of torpedo planes, dive bombers and six Wildcats. It finds nothing. | low | Enterprise action report |
| 17:20 | Honolulu (city centre) | 21.3069, -157.8583 | Sunset. Oahu is blacked out; fires still burn along Battleship Row and rumours of landings and parachutists sweep the island. | high | Computed (environment.json); Lord |
| 18:05 | Clark Field, Luzon | 15.186, 120.56 | Ten hours after Pearl Harbor, bombers and Zeros from Formosa catch MacArthur's air force on the ground at Clark and Iba Fields; half of it, including twelve B-17s, is destroyed. *(about 12:35 on 8 December, Philippine time)* | medium | Morton, The Fall of the Philippines |
| 21:00 **D** | NAS Ford Island landing field | 21.36, -157.962 | Six Wildcats from Enterprise, cleared to land at Ford Island, are fired on by every gun in the harbour. Four are shot down and three pilots killed. | medium | Enterprise action report; Lord; sibling people.json |
| 22:05 **D** | Midway Atoll (Sand Island) | 28.21, -177.37 | The destroyers Ushio and Sazanami shell Midway for about half an hour. Marine Lt George Cannon, mortally wounded, refuses to leave his post and earns the first Marine Medal of Honor of the war. *(about 21:35, Midway time)* | low | Heinl, Marines at Midway (USMC) |
| 22:41 | Off the harbour entrance | not established | Submarine I-16 receives a radio message from her midget reporting the attack a success; a last message at 00:51 says it can no longer navigate. | medium | combinedfleet.com; sibling kido_butai.json |

### 2.7 8 December

| Date | Time | Place | Lat, lon | Event | Conf. | Source |
|---|---|---|---|---|---|---|
| 8 Dec 1941 | 05:40 | Waimanalo Beach, off Bellows Field | 21.3655, -157.7065 | Ensign Kazuo Sakamaki, washed ashore from his wrecked midget submarine, is captured on Waimanalo Beach by Corporal David Akui of the Hawaii National Guard: the first Japanese prisoner of war. | medium | Sakamaki; sibling people.json |
| 8 Dec 1941 | 07:00 | United States Capitol | 38.8899, -77.0091 | Roosevelt addresses a joint session of Congress: 'Yesterday, December 7th, 1941 - a date which will live in infamy...' *(12:30 EST)* | high | National Archives; Congressional Record |
| 8 Dec 1941 | 07:40 | United States Capitol | 38.8899, -77.0091 | Congress declares war on Japan: 82 to 0 in the Senate, 388 to 1 in the House. Roosevelt signs the resolution at 4:10 p.m. Washington time. *(about 13:10 EST)* | high | US Senate; US House of Representatives |
| 8 Dec 1941 | 17:30 | Pearl Harbor (Ford Island centre) | 21.3639, -157.9603 | Enterprise enters Pearl Harbor at dusk through the oil and wreckage, refuels through the night and is back at sea before dawn. | medium | Enterprise war diary; Halsey, Admiral Halsey's Story |

## 3. Disputed times, and the value adopted

| Question | Alternatives | Adopted | Why | Conf. |
|---|---|---|---|---|
| When did the attack begin? | **07:48**: Zeros strafe NAS Kaneohe Bay - the first shots of the air raid, but not at Pearl Harbor<br>**07:51**: dive bombers at Wheeler Field (Army accounts say about 08:02)<br>**07:53**: Fuchida's 'Tora, Tora, Tora' signal; sometimes misquoted as the first bomb<br>**07:55**: first bomb on the Ford Island seaplane ramp and first torpedoes - the Navy's official time<br>**07:57**: Ramsey's own estimate of the bomb he saw | 07:55 | The CINCPAC report, the 07:58 broadcast and the logs of ships in the harbour agree on 07:55 within a minute or two. Narration should say the attack on the harbour began 'at 7:55' and that Kaneohe was hit 'a few minutes earlier'. | high |
| When did Arizona's magazines explode? | **08:06**: later scholarship and most current reference works<br>**08:10**: Bureau of Ships damage report (1942) and older histories, a rounded figure | 08:06 | The level bombers' runs began about 08:02 and Hiryu's unit was fourth of four over the row; nearby ships' logs cluster at 08:05-08:08. Use 'about 8:06'. Not re-verified this session. | medium |
| When did Oklahoma capsize? | **08:08**: 'within twelve minutes' of the first hit at 07:56<br>**08:10**: rounded<br>**08:14-08:16**: 'fifteen to twenty minutes' in some survivor accounts | 08:08 | The twelve-minute figure is the one the Navy and the Park Service use; show the roll as a process from about 08:00 to 08:08. | medium |
| When was Utah hit? | **07:56**: consistent with Raleigh's log and the Soryu flight<br>**08:01**: Utah's action report | 07:56 | One flight hit both ships. Her capsizing at 08:12 is not in dispute. | medium |
| When was Wheeler Field first bombed? | **07:51**: reconstructions from Japanese records<br>**08:02**: Wheeler's own report and several Army accounts | 07:51 | Kept for consistency with wave1.json; flag as +/- 5 minutes. | low |
| When did Nevada get under way and ground? | **08:40 under way, bombed 09:03-09:08, aground 09:10**: ship's action report<br>**bombed 09:50, aground 10:30**: some reference works | 08:40 / 09:10 / moved to Waipio Point 10:45 | The second wave was over the harbour from about 08:55 to 09:45; a 09:50 bombing is too late. The 10:30-10:45 figures describe her second beaching, at Waipio Point. | medium |
| When did Shaw explode? | **09:30**: ship's report: hit 09:12, abandoned 09:25, magazines 09:30<br>**shortly after 09:30**: some accounts | 09:30 | Ship's own report. | high |
| When did the first wave launch? | **06:00**: Japanese record, 01:30 Tokyo<br>**06:10-06:20**: American secondary accounts | 06:00 start, 06:15 complete, 06:20 departure | Japanese records. | high |
| When did Fuchida land on Akagi? | **about 12:00**: some accounts<br>**13:00**: others | 13:00 | Kept for consistency with kido_butai.json; low confidence. | low |
| Did the Malaya landing precede Pearl Harbor? | **06:25**: shelling begins, 00:25 local on 8 December<br>**06:45**: first troops ashore, 00:45 local, 02:15 Tokyo | 06:25 shelling, 06:45 landing | Yes, by 70 to 90 minutes. Conversion assumes Malaya time UTC+7:30. | medium |

Three points deserve a sentence each in the narration.

- **The first bomb.** The attack on the harbour began at 07:55. Kaneohe, on the far side of the island, was strafed about seven minutes earlier. "07:53" is the time of the "Tora, Tora, Tora" signal, not of a bomb.
- **Nevada.** Some reference works put her bombing at 09:50 and her grounding at 10:30. By then the Japanese had left the harbour. Her own report (under way 08:40, bombed from about 09:03, aground at Hospital Point 09:10) fits the second wave, and the later hour belongs to her second beaching, at Waipio Point.
- **Arizona.** "About 8:06" is the safer wording. The older 08:10 is a rounded figure from the 1942 damage report.

## 4. Strategic background

### 4.1 The road to war in brief

Japan had been at war in China since July 1937 and could not end it. To cut China's supply lines it moved into northern Indochina in September 1940, and that month signed the Tripartite Pact with Germany and Italy. Washington answered each step with tighter trade controls.

The break came in July 1941. Japan occupied southern Indochina, which put its bombers within reach of Malaya, Singapore and the Philippines. On 26 July Roosevelt froze Japanese assets, and by 1 August the freeze had become a complete oil embargo, joined by Britain and the Netherlands. Japan imported about nine-tenths of its oil, most of it from the United States, and held perhaps eighteen months to two years of reserves. Its leaders saw two choices: give up China, or seize the oil of the Dutch East Indies and fight the powers that stood in the way.

The Pacific Fleet stood on the flank of that southward advance. It had been at Pearl Harbor since May 1940, when it was ordered to stay in Hawaii after its spring exercises instead of returning to California. Its commander, Admiral James O. Richardson, protested that the base was exposed and was relieved; Admiral Husband E. Kimmel took over on 1 February 1941.

### 4.2 Yamamoto's plan

Admiral Isoroku Yamamoto, commanding the Combined Fleet, opposed war with the United States and believed that if it came Japan's only chance was to cripple the American fleet on the first day. He set the idea out in a letter to the Navy Minister on 7 January 1941.

- **Precedent.** On the night of 11 November 1940 twenty-one British Swordfish biplanes from HMS Illustrious had disabled three Italian battleships at Taranto with torpedoes dropped in a harbour about 12 metres deep. Pearl Harbor is about the same depth.
- **Genda's study.** In February 1941 Rear Admiral Takijiro Onishi asked Commander Minoru Genda to assess the idea. Genda judged it difficult but not impossible. His conditions were complete surprise, every available fleet carrier, a strike at dawn, and the American carriers as first target.
- **The force.** On 10 April 1941 the Navy grouped its fleet carriers in the First Air Fleet under Vice Admiral Chuichi Nagumo.
- **The torpedo problem.** A standard aerial torpedo dived too deep for a 12-metre harbour. Wooden breakaway tail fins and a roll stabiliser on the Type 91 torpedo solved it, only weeks before sailing. Crews practised through the autumn over Kagoshima Bay, which resembles Pearl Harbor, dropping at 10 to 20 metres and about 160 knots.
- **The bomb problem.** Level bombers could not pierce battleship deck armour with ordinary bombs. Battleship shells of 41 cm were machined into 800-kilogram armour-piercing bombs. One of them destroyed Arizona.
- **Approval.** The Naval General Staff thought the plan too risky. It gave way on 19 October 1941 after Yamamoto threatened to resign, and agreed to all six fleet carriers.

### 4.3 The last weeks

Imperial Conferences on 6 September and 5 November set deadlines for diplomacy. The strike force assembled at Hitokappu Bay in the Kurils on 22 November and sailed on the morning of 26 November, Tokyo time.

About 25 hours later, in Washington, Secretary of State Hull handed the Japanese envoys his ten-point note asking Japan to leave China and Indochina. Tokyo treated it as an ultimatum, but the fleet was already at sea and could have been recalled. On 1 December an Imperial Conference sanctioned war. The next day the fleet received "Climb Mount Niitaka 1208".

Washington had read enough Japanese diplomatic traffic to know war was days away. On 27 November it sent "war warnings" to the Pacific commands. Every indication pointed to South-East Asia, and Hawaii was not named.

### 4.4 Background events for the Pacific map (from the JSON)

| Date | Place | Lat, lon | Event | Numbers | Conf. |
|---|---|---|---|---|---|
| 7 Jul 1937 | Marco Polo Bridge, near Beijing | 39.849, 116.213 | A clash between Japanese and Chinese troops opens full-scale war in China. Japan takes the coast and the great cities but cannot end the war. | japanese troops in china by 1941: roughly 600,000-800,000, excluding Manchuria (approximate) | medium |
| 12 Dec 1937 | Yangtze River above Nanjing | 32.1, 118.7 | Japanese aircraft sink the US gunboat Panay; Nanjing falls the next day. American opinion hardens against Japan. | panay dead: 3 | medium |
| 7 May 1940 | Pearl Harbor, Oahu | 21.3639, -157.9603 | After its spring exercises the US Fleet is ordered to stay at Pearl Harbor instead of returning to its California bases, as a deterrent to Japan. Its commander, Admiral Richardson, protests that the base is exposed and is relieved; Admiral Kimmel takes over the renamed Pacific Fleet on 1 February 1941. | nm from san pedro: 2230; nm from tokyo: 3400; previous base: San Pedro / Long Beach, California (33.73, -118.27) | high |
| 22 Sep 1940 | Northern French Indochina (Hanoi / Haiphong) | 21.03, 105.85 | Japan moves troops into northern Indochina to cut China's supply line. Washington answers on 26 September with an embargo on scrap iron and steel. |  | high |
| 27 Sep 1940 | Berlin | 52.52, 13.405 | Japan signs the Tripartite Pact with Germany and Italy: each will come to the aid of the others if attacked by a power not yet in the war - meaning the United States. |  | high |
| 11 Nov 1940 | Taranto, Italy | 40.45, 17.2 | Twenty-one Swordfish biplanes from HMS Illustrious attack the Italian fleet at anchor by night and disable three battleships with torpedoes dropped in a harbour only about 12 metres deep. Japanese officers study the result closely. | aircraft: 21; torpedoes dropped: 11; battleships disabled: 3; aircraft lost: 2; harbor depth m: 12 | high |
| 7 Jan 1941 | Combined Fleet flagship Nagato, Inland Sea | 33.98, 132.42 | Admiral Isoroku Yamamoto, Commander-in-Chief of the Combined Fleet, sets out in a letter to the Navy Minister his idea of opening a war by destroying the US fleet at Pearl Harbor with carrier aircraft. |  | high |
| 27 Jan 1941 | US Embassy, Tokyo | 35.6686, 139.7433 | Ambassador Joseph Grew cables Washington a rumour picked up from the Peruvian minister: in the event of trouble Japan plans a surprise mass attack on Pearl Harbor. Naval Intelligence discounts it. |  | high |
| Feb 1941 | Kanoya and Kagoshima, Kyushu | 31.37, 130.84 | At Yamamoto's request Rear Admiral Takijiro Onishi asks Commander Minoru Genda to study the idea. Genda's report, finished in about two weeks, calls it difficult but not impossible: it demands every fleet carrier, complete surprise and a dawn strike aimed first at the American carriers. | carriers in final plan: 6 | medium |
| 31 Mar 1941 | Pearl Harbor, Oahu | 21.3639, -157.9603 | The Martin-Bellinger report, by the Army and Navy air commanders in Hawaii, predicts that the most likely and dangerous attack on Oahu is a dawn air raid from carriers approaching within 300 miles. It is filed; the long-range patrols it calls for are never flown. | predicted launch range nm: 300 | high |
| 10 Apr 1941 | Japan (First Air Fleet) | 34.24, 132.56 | The Japanese Navy concentrates its fleet carriers in a single command, the First Air Fleet, under Vice Admiral Chuichi Nagumo - the most powerful carrier force in the world. |  | high |
| 24 Jul 1941 | Southern French Indochina (Saigon / Cam Ranh Bay) | 10.78, 106.7 | Japanese forces move into southern Indochina, within bombing range of Malaya, Singapore and the Philippines. | troops approx: 40000; note: Order of magnitude; 40,000 to 50,000 in different accounts | low |
| 26 Jul 1941 | Washington | 38.8977, -77.0365 | Roosevelt freezes Japanese assets in the United States; Britain and the Netherlands follow. By 1 August the freeze has become a complete oil embargo on a country that imports about nine-tenths of its oil, most of it from America. | share of japans oil from us: about 80 percent; japanese oil stockpile: about 43 million barrels (US Strategic Bombing Survey, from memory) - roughly eighteen months to two years of war; oil fields coveted: Dutch East Indies: Palembang (-2.99, 104.76), Balikpapan (-1.27, 116.83), Tarakan (3.30, 117.63) | medium |
| 6 Sep 1941 | Tokyo | 35.6852, 139.7528 | An Imperial Conference resolves to complete war preparations by late October and to go to war if diplomacy has not succeeded by then. |  | high |
| Sep 1941 | Kagoshima Bay, Kyushu | 31.6, 130.56 | Because the bay resembles Pearl Harbor, torpedo crews train here through the autumn, skimming the city's rooftops and dropping in shallow water. Standard aerial torpedoes dive too deep for a 12-metre harbour; wooden breakaway tail fins and a roll stabiliser on the Type 91 torpedo solve the problem only weeks before the fleet sails. For the level bombers, 41-centimetre battleship shells are machined into 800-kilogram armour-piercing bombs. | pearl harbor depth m: 12; torpedo drop height m: 10-20; torpedo drop speed kn: 160; modified torpedoes delivered: about 100, the last loaded in Kaga at Sasebo in mid-November; ap bomb kg: 800 | medium |
| 18 Oct 1941 | Tokyo | 35.6852, 139.7528 | General Hideki Tojo becomes Prime Minister. The next day, after Yamamoto threatens to resign, the Naval General Staff accepts his Hawaii plan with all six fleet carriers. |  | medium |
| 5 Nov 1941 | Tokyo | 35.6852, 139.7528 | An Imperial Conference sets a deadline for diplomacy at the end of November. The same day Yamamoto issues Combined Fleet Operation Order No. 1; on 7 November the opening day is fixed as 8 December, a Sunday in Hawaii. |  | high |
| 17 Nov 1941 | Saeki Bay, Kyushu | 32.97, 131.92 | Yamamoto addresses Nagumo's officers aboard Akagi. Over the next days the ships slip away singly for the Kurils; the five submarines carrying midget submarines sail from Kure. | midget submarines: 5 | medium |
| 22 Nov 1941 | Hitokappu Bay, Etorofu | 44.95, 147.68 | The strike force assembles in a fog-bound bay in the Kurils. It will cross about 3,500 nautical miles of empty North Pacific in twelve days. | carriers: 6; battleships: 2; heavy cruisers: 2; light cruisers: 1; destroyers: 9; submarines: 3; tankers: 7; aircraft embarked approx: 400; distance nm approx: 3500 | medium |
| 26 Nov 1941 | Washington | 38.8976, -77.0391 | The Hull note: the United States asks Japan to withdraw from China and Indochina. Tokyo treats it as an ultimatum - but the strike force is already at sea. | points: 10; hours after sortie: 25 | high |
| 1 Dec 1941 | Tokyo | 35.6852, 139.7528 | The Imperial Conference sanctions war. The next day the fleet receives 'Climb Mount Niitaka 1208'. | mount niitaka: Yu Shan, Taiwan (23.47, 120.96), then the highest peak in the Japanese empire, 3,952 m | high |
| 8 Dec 1941 | South-East Asia and the Pacific | 6.17, 102.31 | Pearl Harbor is the flank guard of a far larger plan: within sixteen hours Japan strikes Malaya, Hawaii, Thailand, Shanghai, Singapore, Guam, the Philippines, Hong Kong, Wake and Midway. The prize is the oil of the Dutch East Indies. | places struck within 16 h: 10; span hours hst: 06:25 to 22:05 on 7 December | high |

## 5. The simultaneous operations of 7/8 December

Pearl Harbor was one of ten places struck within about sixteen hours. All but Hawaii and Midway lie west of the date line, so their local date was 8 December. The table converts each to Hawaii time.

| Hawaii time | Local time | Place | Lat, lon | Minutes from the first bomb | Event | Conf. |
|---|---|---|---|---|---|---|
| 06:25 | 00:25 on 8 December (shelling); about 00:45 first troops ashore (UTC+07:30) | Kota Bharu, Malaya | 6.17, 102.31 | -90 | The Takumi Detachment (about 5,300 men of the 18th Division) lands against the 8th Indian Brigade. RAAF Hudsons sink the transport Awazisan Maru. The first battle of the Pacific War, before Pearl Harbor. | medium |
| 06:45 | 06:45 (UTC-10:30) | USS Ward, off Pearl Harbor | 21.25, -157.975 | -70 | First American shots: a midget submarine sunk off the harbour entrance. | high |
| 07:55 | 07:55 (03:25 on 8 December, Tokyo) (UTC-10:30) | Pearl Harbor and the Oahu airfields | 21.3639, -157.9603 | 0 | 350 carrier aircraft in two waves, 07:55 to about 09:45. | high |
| 08:00 | about 08:00 Hawaii time (UTC-10:30) | North Pacific, 1,000 nm north-east of Oahu | 33.7, -145.48 | +5 | Submarine I-26 sinks the freighter Cynthia Olson; 35 dead. Exact minute disputed. | low |
| 08:30 | about 02:00 on 8 December (UTC+07:00) | Singora and Patani, Thailand | 7.2, 100.6 | +35 | Main landings of the 25th Army (5th Division); Thailand ceases resistance within hours. | medium |
| 09:30 | about 04:00 on 8 December (UTC+08:00) | Shanghai | 31.24, 121.49 | +95 | HMS Peterel sunk, USS Wake captured; the International Settlement occupied. | low |
| 10:15 | about 04:15 on 8 December (UTC+07:30) | Singapore | 1.29, 103.85 | +140 | First air raid, by 17 naval bombers from southern Indochina; 61 killed. | medium |
| 11:57 | 08:27 on 8 December (UTC+10:00) | Guam | 13.44, 144.66 | +242 | Air attack from Saipan; USS Penguin sunk. The island is invaded and surrenders on 10 December. | medium |
| 12:00 | about 06:30 on 8 December (UTC+08:00) | Davao, Mindanao, Philippines | 7.07, 125.61 | +245 | Ryujo's aircraft attack Davao and the seaplane tender William B. Preston. Hour approximate. | low |
| 13:00 | 08:00 on 8 December (UTC+08:30) | Hong Kong | 22.33, 114.19 | +305 | Kai Tak bombed; the 38th Division crosses the frontier. The colony surrenders on 25 December. | medium |
| 13:28 | 11:58 on 8 December (UTC+12:00) | Wake Island | 19.28, 166.65 | +333 | 36 bombers from Roi destroy seven of twelve Wildcats on the ground. The garrison repels a landing on 11 December and falls on 23 December. | medium |
| 18:05 | about 12:35 on 8 December (UTC+08:00) | Clark Field and Iba, Luzon, Philippines | 15.186, 120.56 | +610 | About 190 bombers and fighters from Formosa, delayed by fog, destroy half the Far East Air Force on the ground - ten hours after Manila heard of Pearl Harbor. | medium |
| 22:05 | about 21:35 on 7 December (UTC-11:00) | Midway Atoll | 28.21, -177.37 | +850 | Destroyers Ushio and Sazanami shell the air station; four killed. Hawaii time uncertain by an hour. | low |

Points for the narration:

- **Malaya came first.** Japanese ships began shelling the beaches at Kota Bharu about 90 minutes before the first bomb on Pearl Harbor, and troops were ashore about 70 minutes before it. Britain received no note of any kind.
- **A coincidence worth a map cut.** On these conversions the first Japanese troops reached the beach at Kota Bharu at 06:45 Hawaii time, the minute USS Ward opened fire on the midget submarine. Both times are approximate; say "at about the same moment".
- **The Philippines had ten hours' warning.** Manila heard of Pearl Harbor at about 08:00 Hawaii time. MacArthur's air force was destroyed on the ground at about 18:05.
- **Roosevelt listed them.** His address the next day named Malaya, Hong Kong, Guam, the Philippines, Wake and Midway in turn (section 6.8), which gives the documentary a ready-made voice track for this map.

## 6. Aftermath

### 6.1 American casualties

| | Killed | Wounded |
|---|---|---|
| Navy | 2,008 | 710 |
| Marine Corps | 109 | 69 |
| Army (including Army Air Forces) | 218 | 364 |
| Civilians | 68 | 35 |
| **Total** | **2,403** | **1,178** |

These are the long-standing official figures and they add up exactly. Confidence: high.

- **Arizona** accounts for 1,177 of the dead (1,104 Navy, 73 Marines), which is 49 percent of the total. **Oklahoma** lost 429.
- **Range in the literature.** 2,335 (military only) to 2,403. The National Park Service's name-by-name list totals 2,390, with 49 civilians named instead of 68. 2,388 and 2,402 also appear. Use 2,403.
- **Civilians.** Most died in Honolulu from American anti-aircraft shells that failed to burst in the air. Hospital counts put civilian injured as high as about 280.

### 6.2 Ships sunk or damaged (from the JSON)

Twenty-one ships were sunk or damaged, out of about a hundred present. The older figure of "18 sunk or seriously damaged" leaves out Helm, Sotoyomo and the floating drydock.

| Ship | Type | What happened | Killed | Refloated | Back in service | Later | Conf. |
|---|---|---|---|---|---|---|---|
| USS Arizona (BB-39) | battleship | Sunk at her berth. Hit by 800-kg armour-piercing bombs (four in the usual modern count); forward magazines exploded. Total loss. | 1177 | n/a | **never** | Struck from the Navy list 1 December 1942; superstructure removed; hull remains as a war grave beneath the memorial. | high |
| USS Oklahoma (BB-37) | battleship | Capsized after at least five torpedo hits (counts run to nine). Total loss. | 429 | Righted March-June 1943, drydocked 28 December 1943 | **never** | Decommissioned 1 September 1944, sold for scrap 1946, sank under tow about 540 miles north-east of Hawaii on 17 May 1947. | high |
| USS West Virginia (BB-48) | battleship | Sunk upright at her berth: seven torpedoes (counts run from six to nine) and two bombs. Counter-flooding stopped her capsizing. | 106 | 1942-05-17 | 1944-07 | Rebuilt at Puget Sound; fought at Surigao Strait, Iwo Jima and Okinawa; present in Tokyo Bay at the surrender. | high |
| USS California (BB-44) | battleship | Sank slowly at her berth over three days: two torpedoes and one bomb. | 100 | 1942-03-25 | 1944-01 | Rebuilt at Puget Sound (completed 31 January 1944); fought at Surigao Strait. | high |
| USS Nevada (BB-36) | battleship | Beached: one torpedo and at least five bombs (six to ten in some counts). The only battleship to get under way. | 50 | 1942-02-12 | 1942-10 | Modernised at Puget Sound; Attu, Normandy (Utah Beach), southern France, Iwo Jima, Okinawa. | high |
| USS Pennsylvania (BB-38) | battleship | Damaged in Dry Dock No. 1: one bomb hit amidships. | 18 | n/a | 1942-03 | Repaired at San Francisco by 30 March 1942. | medium |
| USS Tennessee (BB-43) | battleship | Damaged: two bombs on her turrets; scorched by burning oil; wedged against the quay by West Virginia until 16 December. | 5 | n/a | 1942-02 | Repaired at Puget Sound by late February 1942; rebuilt 1942-43. | high |
| USS Maryland (BB-46) | battleship | Damaged: two bombs forward. Sheltered from torpedoes by Oklahoma. | 4 | n/a | 1942-02 | Repaired at Pearl Harbor and Puget Sound by 26 February 1942. | high |
| USS Utah (AG-16) | target ship former battleship | Capsized after two torpedo hits, in a berth normally used by carriers. Total loss. | 58 | Partly righted 1944, not raised | **never** | Wreck remains off Ford Island as a war grave and memorial. | high |
| USS Helena (CL-50) | light cruiser | One torpedo hit amidships. | 33 | n/a | 1942-06 | Repaired at Mare Island; sunk at Kula Gulf, 6 July 1943. | medium |
| USS Honolulu (CL-48) | light cruiser | Hull opened by a near-miss bomb that exploded under water alongside. | 0 | n/a | 1942-01 | Repaired at Pearl Harbor by 12 January 1942. | medium |
| USS Raleigh (CL-7) | light cruiser | One torpedo and one bomb; kept afloat by her crew. | 0 | n/a | 1942-07 | Repaired at Mare Island. | medium |
| USS Cassin (DD-372) | destroyer | Burned and capsized against Downes in Dry Dock No. 1. | 0 | n/a | 1944-02 | Hull scrapped; machinery built into a new hull at Mare Island; recommissioned 6 February 1944. | medium |
| USS Downes (DD-375) | destroyer | Burned out in Dry Dock No. 1; torpedo warheads exploded. | 12 | n/a | 1943-11 | Hull scrapped; machinery built into a new hull at Mare Island; recommissioned 15 November 1943. | medium |
| USS Shaw (DD-373) | destroyer | Three bombs; forward magazines exploded in the floating drydock; bow destroyed. | 24 | n/a | 1942-08 | Fitted with a temporary bow, steamed to Mare Island in February 1942; back at Pearl Harbor 31 August 1942. | medium |
| USS Helm (DD-388) | destroyer | Minor damage from two near-miss bombs outside the entrance. | 0 | n/a | 1942-01 | Stayed in service; drydocked for repair in January 1942. | medium |
| USS Oglala (CM-4) | minelayer | Capsized: hull opened by the torpedo that hit Helena alongside and by a near-miss bomb. | 0 | 1942 | 1944-02 | Raised in 1942 and rebuilt as an engine repair ship (ARG-1). | medium |
| USS Vestal (AR-4) | repair ship | Two bombs while alongside Arizona; beached on Aiea Shoal. | 7 | n/a | 1942-02 | Repaired at Pearl Harbor; served through the war. | medium |
| USS Curtiss (AV-4) | seaplane tender | Hit by a crashing dive bomber and one bomb. | 19 | n/a | 1942-01 | Repaired at San Diego; back at Pearl Harbor 13 January 1942. | medium |
| USS Sotoyomo (YT-9) | harbor tug | Burned and sunk in the floating drydock with Shaw. | 0 | 1942 | 1942-08 | Raised and rebuilt. | medium |
| Floating drydock YFD-2 (YFD-2) | floating drydock | Sunk by bombs and Shaw's explosion. | 0 | 1942-01-09 | 1942-01 | Raised and back in use by 25 January 1942. | medium |

Deaths per ship follow `people.json`; several vary by a few between lists.

Battleships: five sunk or beached (Arizona, Oklahoma, West Virginia, California, Nevada) and three damaged (Pennsylvania, Tennessee, Maryland). Two were lost for good.

### 6.3 American aircraft

| | Destroyed | Damaged |
|---|---|---|
| Navy and Marine Corps | 92 | 31 |
| Army | 96 | 128 |
| **Total** | **188** | **159** |

This is the Joint Committee figure and the one most references use. Confidence: medium.

- The Army's 96 includes aircraft written off or cannibalised later. Counting only those destroyed outright gives 77 Army and a total of 169. The Army Air Forces' official history says 64. The range in print is 164 to 188.
- **Kaneohe:** 27 of 36 PBYs destroyed and six damaged; the three on patrol survived. **Ewa:** 33 of 48 Marine aircraft destroyed.
- **In the air:** Enterprise lost about six of eighteen scout bombers in the morning (five to seven in different counts; eight airmen killed) and four of six Wildcats to American guns that night (three pilots killed). One of twelve arriving B-17s was destroyed.
- About fourteen Army fighter pilots got airborne and were credited with about ten aircraft.

### 6.4 Japanese losses

| | Number | Confidence |
|---|---|---|
| Aircraft lost | 29 (9 first wave, 20 second) | high |
| By type | 9 fighters, 15 dive bombers, 5 torpedo bombers | high |
| Aircraft damaged | 74 (111 in some counts) | medium |
| Airmen killed | 55 | medium |
| Midget submarines lost | 5 of 5 | high |
| Midget submariners killed | 9 | high |
| **Total dead** | **64** | medium |
| Prisoners | 1 (Ensign Kazuo Sakamaki) | high |
| Ships of the strike force damaged | 0 | high |

The fleet submarine **I-70** was sunk north-east of Oahu on 10 December by a dive bomber from Enterprise, with all hands (93 in the usual count). She was the first Japanese fleet unit sunk by American aircraft.

"129 killed" appears in some compilations. I could not establish how it is made up; it does not equal 64 plus I-70's crew. Use 64.

### 6.5 What was not hit (from the JSON)

- **Fuel oil tank farms (upper and lower)** (21.359, -157.938). About 4.5 million barrels of fuel oil in above-ground steel tanks beside the Submarine Base and the Navy Yard - the Pacific Fleet's entire reserve. Not attacked. Nimitz later said its loss would have prolonged the war by two years. *Position: Approximate centre of the upper tank farm; the lower farm lay beside the Navy Yard near 21.354, -157.946.* Confidence: high.
- **Pearl Harbor Navy Yard: shops, cranes, power plant and dry docks** (21.352, -157.955). The machine shops, foundries, the hammerhead crane and the power station were untouched, and Dry Dock No. 1 itself was undamaged. The yard began repairing the fleet the same afternoon. Confidence: high.
- **Submarine Base** (21.3553, -157.9435). The four submarines in port (Narwhal, Dolphin, Cachalot, Tautog), their tender and the base were not attacked. US submarines went on to sink more than half of Japan's merchant fleet. Confidence: high.
- **Naval ammunition depots, West Loch and Lualualei** (21.43, -158.15). Not attacked. *Position: Lualualei; West Loch depot near 21.350, -158.000.* Confidence: medium.
- **CINCPAC headquarters and the radio intelligence unit (Station Hypo)** (21.355, -157.956). The command and the codebreakers who would give Nimitz the Japanese plan for Midway six months later were unharmed. Confidence: high.
- **USS Enterprise (CV-6)** (21.2, -161.8). Task Force 8 under Halsey, returning from delivering Marine fighters to Wake; about 215 nautical miles west of Oahu at dawn, a day late because of weather. *Position: Estimate from the stated distance, not a logged position.* Confidence: medium.
- **USS Lexington (CV-2)** (25.8, -170). Task Force 12 under Newton, about 420 nautical miles south-east of Midway, ferrying Marine dive bombers there; recalled before flying them off. *Position: Estimate from the stated distance, not a logged position.* Confidence: low.
- **USS Saratoga (CV-3)** (32.7, -117.19). Entering San Diego after a refit at Puget Sound to embark her air group; she sailed for Hawaii the next day. Confidence: high.
- **Cruisers, destroyers and trained crews** (21.3639, -157.9603). Of about a hundred ships present, twenty-one were hit. Both heavy cruisers in port, three of six light cruisers and twenty-six of thirty destroyers were undamaged, and because the battleships sank in shallow water at their berths most of their crews survived and six of eight were raised. Confidence: medium.

### 6.6 Nagumo's decision

Nagumo ordered the withdrawal at about 13:30. His reasons, as the standard accounts give them:

- The two waves had done what the plan asked. The American battle line was out of action.
- The American carriers had not been found and might be within range.
- Losses had more than doubled in the second wave, 20 against 9, as the defences woke up.
- Another strike would have had to land after dark in a rising sea.
- The tankers had gone ahead and the destroyers were short of fuel.
- Some land-based bombers were thought to survive on Oahu.

**What to avoid.** The familiar scene has Fuchida and Genda pleading on Akagi's bridge for a third wave against the oil tanks and repair shops. It rests on Fuchida's post-war accounts. Parshall (2010) and Zimm (2011) show that no third strike was in the plan, that tank farms and shops were not on the target list, and that the bridge argument is probably invented.

The narration can truthfully say that Nagumo judged the mission accomplished and withdrew, and that the fuel and the shipyard, which were never his targets, turned out to matter more than the battleships.

### 6.7 Salvage

A Salvage Division under Captain Homer N. Wallin, formed in January 1942, raised every sunken ship except Arizona and Utah. Divers made about 5,000 dives totalling some 20,000 hours.

| Date | Event |
|---|---|
| 20 December 1941 | Pennsylvania, Maryland and Tennessee sail for West Coast yards |
| 12 February 1942 | Nevada refloated; back in service October 1942 |
| 25 March 1942 | California refloated; reconstruction complete 31 January 1944 |
| 17 May 1942 | West Virginia refloated; she leaves the yard in July 1944, the last to return |
| 16 June 1943 | Oklahoma righted by 21 shore winches; never repaired |
| 17 May 1947 | Oklahoma's hulk sinks under tow, about 540 miles north-east of Hawaii |

Six of the eight battleships fought again. Five of them (West Virginia, Tennessee, California, Maryland and Pennsylvania) took part in sinking the battleship Yamashiro at Surigao Strait on 25 October 1944. West Virginia was in Tokyo Bay for the surrender. Nevada bombarded Utah Beach on D-Day.

Dates of return are given to the month because definitions differ (repairs complete, recommissioning, rejoining the fleet). Confidence: medium.

### 6.8 Roosevelt's address and the declarations of war

Roosevelt spoke to a joint session of Congress at 12:30 p.m. on Monday 8 December (07:00 Hawaii time) for about six and a half minutes. The text is in the public domain. The opening, as delivered:

> Mr. Vice President, Mr. Speaker, Members of the Senate, and of the House of Representatives:
>
> Yesterday, December 7th, 1941—a date which will live in infamy—the United States of America was suddenly and deliberately attacked by naval and air forces of the Empire of Japan.
>
> The United States was at peace with that nation and, at the solicitation of Japan, was still in conversation with its government and its emperor looking toward the maintenance of peace in the Pacific.

The passage that fits the map of simultaneous attacks:

> Yesterday the Japanese government also launched an attack against Malaya. Last night Japanese forces attacked Hong Kong. Last night Japanese forces attacked Guam. Last night Japanese forces attacked the Philippine Islands. Last night the Japanese attacked Wake Island. And this morning the Japanese attacked Midway Island.

And the close:

> I ask that the Congress declare that since the unprovoked and dastardly attack by Japan on Sunday, December 7th, 1941, a state of war has existed between the United States and the Japanese Empire.

The wording is from memory and should be set against the National Archives text before it is shown. The dashes are editorial. Roosevelt's first draft read "a date which will live in world history".

| Step | Result |
|---|---|
| Senate | 82 to 0 |
| House | 388 to 1 (Jeannette Rankin of Montana) |
| Signed | 4:10 p.m. EST, 8 December (10:40 Hawaii time) |
| Britain | Declared war on Japan a few hours before Congress voted |
| Japan | Imperial Rescript issued about 11:40 a.m. Tokyo time on 8 December, more than eight hours after the first bomb |
| Germany and Italy | Declared war on the United States on 11 December; Congress replied the same day (Senate 88–0 and 90–0, House 393–0 and 399–0) |

The note Nomura and Kurusu handed to Hull at 2:20 p.m. on 7 December was not a declaration of war. It broke off negotiations and said nothing of attack.

### 6.9 Yamamoto's reaction

**The "sleeping giant" line is not genuine.** "I fear all we have done is to awaken a sleeping giant and fill him with a terrible resolve" was written for the 1970 film *Tora! Tora! Tora!*. No letter, diary or witness records it. Do not show it as a quotation.

What is documented: Yamamoto was displeased that the attack had come before Japan's notice was delivered and that the carriers had escaped. On 9 January 1942 he wrote to Taketora Ogata that a military man can scarcely pride himself on having "smitten a sleeping enemy", and that the enemy, angered and outraged, would soon launch a determined counter-attack (Agawa, *The Reluctant Admiral*; wording to be checked).

### 6.10 The USS Arizona Memorial

- Dedicated on 30 May 1962. Designed by Alfred Preis. A white structure 184 feet long that spans the sunken hull without touching it.
- The shrine wall carries the names of the 1,177 dead. More than 900 of them are still inside the ship (some National Park Service statements say 1,102).
- **The oil.** Arizona had taken on nearly 1.5 million gallons of fuel the day before. An estimated 500,000 gallons remain, and between about two and nine quarts still rise to the surface each day. Visitors call the drops the "black tears" of the Arizona.
- More than forty survivors of her crew have had their ashes placed inside the hull by Navy divers. The last survivor, Lou Conter, died on 1 April 2024.
- The ship is not in commission; she was struck from the Navy list on 1 December 1942.
- USS Missouri, on whose deck Japan surrendered, has been moored at quay F-5 since 1998, bow toward Arizona.

Confidence: medium. The oil figures and the number still aboard vary between Park Service statements.

### 6.11 Later events (from the JSON)

| Date | Event | Conf. |
|---|---|---|
| 7 Dec 1941, 15:30 | Martial law in Hawaii (to 24 October 1944). | high |
| 8 Dec 1941, 07:00 | Roosevelt's address to Congress (12:30 EST). Congress declares war on Japan within the hour: Senate 82-0, House 388-1 (Jeannette Rankin of Montana dissenting). Signed 4:10 p.m. EST. Britain had declared war on Japan a few hours earlier. | high |
| 10 Dec 1941 | Enterprise aircraft sink submarine I-70 north-east of Oahu. Off Malaya, Japanese naval aircraft sink HMS Prince of Wales and HMS Repulse. Guam surrenders. | high |
| 11 Dec 1941 | Germany and Italy declare war on the United States; Congress replies the same day without a dissenting vote (Senate 88-0 and 90-0, House 393-0 and 399-0). The Wake garrison repels the first Japanese landing. | high |
| 13 Dec 1941 | The Niihau incident ends: the downed Zero pilot is killed by Benehakaka Kanahele after taking hostages with the help of a local resident of Japanese descent. | medium |
| 17 Dec 1941 | Admiral Kimmel and General Short are relieved of command. | high |
| 23 Dec 1941 | Wake Island falls. The Kido Butai anchors in the Inland Sea. In the sunken West Virginia the last trapped men die about this date. | medium |
| 25 Dec 1941 | Hong Kong surrenders. | high |
| 31 Dec 1941 | Admiral Chester W. Nimitz takes command of the Pacific Fleet on the deck of the submarine Grayling at Pearl Harbor. | high |
| 23 Jan 1942 | The Roberts Commission reports, charging Kimmel and Short with dereliction of duty. Seven further inquiries follow, ending with the Joint Congressional Committee of 1945-46. | medium |
| 19 Feb 1942 | Executive Order 9066: about 120,000 people of Japanese descent, two-thirds of them American citizens, are removed from the West Coast. No act of sabotage by Japanese Americans in Hawaii or on the mainland was ever established. | high |
| 18 Apr 1942 | The Doolittle raid: sixteen Army bombers from the carrier Hornet bomb Tokyo. | high |
| 4 Jun 1942 | Midway: four of the six carriers that attacked Pearl Harbor - Akagi, Kaga, Soryu and Hiryu - are sunk by aircraft from Enterprise and Yorktown. Shokaku and Zuikaku are sunk in 1944. | high |
| 18 Apr 1943 | Yamamoto is killed when his aircraft is shot down over Bougainville. | high |
| 25 Oct 1944 | Surigao Strait: five battleships raised or repaired after Pearl Harbor take part in sinking the battleship Yamashiro. | high |
| 2 Sep 1945 | Japan signs the surrender aboard USS Missouri in Tokyo Bay. West Virginia is among the ships present. | high |
| 30 May 1962 | The USS Arizona Memorial, designed by Alfred Preis, is dedicated. A 184-foot white structure spanning the sunken hull without touching it, it lists the names of the 1,177 dead; more than 900 of them are still inside the ship. | high |
| 29 Jan 1999 | USS Missouri, on whose deck the war ended, opens as a museum at quay F-5, bow to bow with Arizona. | medium |
| 28 Aug 2002 | University of Hawaii submersibles find the midget submarine sunk by USS Ward, with a shell hole in its conning tower, in 400 metres of water. | high |
| 1 Apr 2024 | Lou Conter, the last survivor of Arizona's crew, dies aged 102. | medium |

## 7. Quotations for the screen (from the JSON)

**Status** says what kind of evidence stands behind each quote. *documentary*: in an official record or dispatch. *recorded*: a sound recording exists. *attested*: reported by the speaker or a witness afterwards. *translation*: genuine, but the English wording varies between translators. *doubtful*, *apocryphal*, *distorted*: do not use as a quotation.

**Checked** is "yes" only where a sibling dossier confirmed the wording earlier in this run. Everything else must be checked against the source before it is shown.

| # | Quotation | Speaker | When (Hawaii time) | Source | Status | Checked |
|---|---|---|---|---|---|---|
| 1 | "Yesterday, December 7th, 1941 - a date which will live in infamy - the United States of America was suddenly and deliberately attacked by naval and air forces of the Empire of Japan." | President Franklin D. Roosevelt, to Congress | 8 Dec 1941, 07:00 | National Archives; sound recording | recorded | no |
| 2 | "AIR RAID, PEARL HARBOR. THIS IS NOT DRILL." *CINCPAC's version at 08:00 reads 'AIR RAID ON PEARL HARBOR X THIS IS NOT DRILL'; some captions print 'no drill'.* | Lt Cdr Logan C. Ramsey, Patrol Wing Two, Ford Island (plain-language broadcast) | 7 Dec 1941, 07:58 | PHA; sibling warnings.json | documentary | yes |
| 3 | "We have attacked, fired upon, and dropped depth charges upon submarine operating in defensive sea area." | USS Ward (Lt William W. Outerbridge), by radio | 7 Dec 1941, 06:53 | USS Ward action report; PHA | documentary | yes |
| 4 | "Well, don't worry about it." | 1st Lt Kermit Tyler, to the Opana radar operators | 7 Dec 1941, 07:20 | Tyler's testimony, Roberts Commission and PHA | documentary | yes |
| 5 | "Tora! Tora! Tora!" *'Tiger' - the code for 'surprise achieved', not an order to attack.* | Cdr Mitsuo Fuchida, by radio | 7 Dec 1941, 07:53 | Fuchida; Japanese records | documentary | yes |
| 6 | "Niitakayama nobore 1208. (Climb Mount Niitaka 1208.)" | Combined Fleet headquarters (Admiral Yamamoto) | 1 Dec 1941, 22:00 | Japanese records via Prange | documentary | yes |
| 7 | "This despatch is to be considered a war warning." | Chief of Naval Operations to the Pacific and Asiatic Fleets | 27 Nov 1941, 13:07 | PHA | documentary | yes |
| 8 | "Japanese are presenting at one p.m. Eastern Standard Time today what amounts to an ultimatum also they are under orders to destroy their code machine immediately. Just what significance the hour set may have we do not know but be on alert accordingly." *Delivered to General Short at 14:58.* | General George C. Marshall, warning to the Pacific commands | 7 Dec 1941, 06:30 | PHA; sibling warnings.json | documentary | yes |
| 9 | "This means war." | President Roosevelt, to Harry Hopkins, on reading the intercepted Japanese note | 6 Dec 1941, 16:00 | Testimony of Cdr Lester R. Schulz, PHA | attested | yes |
| 10 | "This time we mean it, that the deadline absolutely cannot be changed. After that things are automatically going to happen." | Tokyo to Ambassador Nomura (intercepted by MAGIC) | 22 Nov 1941 | PHA, exhibit of intercepted diplomatic messages | documentary | no |
| 11 | "The Japanese Government regrets to have to notify hereby the American Government that in view of the attitude of the American Government it cannot but consider that it is impossible to reach an agreement through further negotiations." *It broke off talks; it did not declare war.* | Japanese memorandum, Part 14 | 7 Dec 1941, 08:50 | FRUS; sibling warnings.json | documentary | yes |
| 12 | "In all my fifty years of public service I have never seen a document that was more crowded with infamous falsehoods and distortions - infamous falsehoods and distortions on a scale so huge that I never imagined until today that any Government on this planet was capable of uttering them." | Secretary of State Cordell Hull, to Nomura and Kurusu | 7 Dec 1941, 08:50 | State Department memorandum of conversation, FRUS | documentary | no |
| 13 | "My God, this can't be true. This must mean the Philippines." | Secretary of the Navy Frank Knox, on reading the Pearl Harbor dispatch | 7 Dec 1941, 08:05 | PHA; Prange | attested | no |
| 14 | "We are all in the same boat now." | President Roosevelt, by telephone to Winston Churchill | 7 Dec 1941, 09:30 | Churchill, The Grand Alliance (1950) | attested | no |
| 15 | "Do you mean to say that they could be rounding Diamond Head and you wouldn't know it?" | Admiral Husband E. Kimmel, to Lt Cdr Edwin Layton | 2 Dec 1941 | Layton's testimony, PHA; Layton, And I Was There | attested | no |
| 16 | "It would have been merciful had it killed me." | Admiral Kimmel, after a spent bullet struck his chest at his headquarters window | 7 Dec 1941, 09:00 | Prange, At Dawn We Slept; sibling people.json | attested | no |
| 17 | "Hostilities with Japan commenced with air raid on Pearl Harbor." | Admiral Kimmel, to the Pacific Fleet | 7 Dec 1941, 08:12 | CINCPAC message file, PHA | documentary | no |
| 18 | "All ships in harbor sortie." | Rear Admiral William R. Furlong, flag hoist from USS Oglala | 7 Dec 1941, 07:57 | Furlong's report; sibling people.json | documentary | no |
| 19 | "Please don't shoot! This is an American plane." *Heard by other pilots; wording varies ('Please don't shoot! This is six-baker-three, an American plane!').* | Ensign Manuel Gonzalez, USS Enterprise scout pilot, last radio call | 7 Dec 1941, 08:20 | Enterprise air group reports; sibling people.json | attested | no |
| 20 | "Praise the Lord and pass the ammunition." *Said to the men passing shells by hand; the time is approximate.* | Chaplain Howell M. Forgy, USS New Orleans | 7 Dec 1941, 08:30 | Forgy, ...And Pass the Ammunition (1944); shipmates' statements | attested | no |
| 21 | "This is no maneuver. This is the real McCoy!" | Webley Edwards, announcer, station KGMB Honolulu | 7 Dec 1941, 08:40 | Lord; sibling people.json | attested | no |
| 22 | "It is no joke. It is a real war." *Time approximate; the call was cut off by a telephone operator.* | KGU Honolulu reporter, live to NBC from the roof of the Advertiser building | 7 Dec 1941, 09:30 | NBC broadcast recording, 7 December 1941 | recorded | no |
| 23 | "The Japanese have attacked Pearl Harbor, Hawaii, by air, President Roosevelt has just announced." | John Daly, CBS radio | 7 Dec 1941, 09:00 | CBS broadcast recording | recorded | no |
| 24 | "WAR! OAHU BOMBED BY JAPANESE PLANES" | Honolulu Star-Bulletin, 1st Extra (headline) | 7 Dec 1941 | Honolulu Star-Bulletin, 7 December 1941 | documentary | no |
| 25 | "It wasn't hard. I just pulled the trigger and she worked fine." | Mess Attendant Doris Miller, USS West Virginia, on manning a machine gun he had never been trained to fire | 7 Dec 1941 | Navy press interviews, 1942; NHHC | attested | no |
| 26 | "We hereby declare war on the United States of America and the British Empire." | Imperial Rescript of Emperor Hirohito | 7 Dec 1941, 16:10 | Official English text, Japan Times & Advertiser, 8 December 1941 | documentary | no |
| 27 | "As a woman I can't go to war, and I refuse to send anyone else." | Rep. Jeannette Rankin, the only vote against the declaration of war | 8 Dec 1941 | US House of Representatives, Office of the Historian | attested | no |
| 28 | "Before we're through with them, the Japanese language will be spoken only in hell." *Reported by Halsey himself; use with care.* | Vice Admiral William F. Halsey, on seeing the harbour from Enterprise's bridge | 8 Dec 1941, 17:30 | Halsey and Bryan, Admiral Halsey's Story (1947) | attested | no |
| 29 | "If war eventuates with Japan, it is believed easily possible that hostilities would be initiated by a surprise attack upon the Fleet or the Naval Base at Pearl Harbor." | Secretary of the Navy Frank Knox, letter to the Secretary of War | 24 Jan 1941 | PHA | documentary | no |
| 30 | "A member of the Embassy was told by my Peruvian colleague that from many quarters, including a Japanese one, he had heard that a surprise mass attack on Pearl Harbor was planned by the Japanese military forces, in case of 'trouble' between Japan and the United States." | Ambassador Joseph C. Grew, telegram from Tokyo | 27 Jan 1941 | FRUS (published paraphrase of telegram 125) | documentary | no |
| 31 | "The question was how we should maneuver them into the position of firing the first shot without allowing too much danger to ourselves." *Often quoted by conspiracy theories. Stimson was writing about who would bear the blame for a war expected to begin in South-East Asia, not about Hawaii.* | Secretary of War Henry L. Stimson, diary | 25 Nov 1941 | Stimson diary, PHA | documentary | no |
| 32 | "If I am told to fight regardless of the consequences, I shall run wild for the first six months or a year, but I have utterly no confidence for the second or third year." *Reported by Konoe; English wording varies between translators.* | Admiral Isoroku Yamamoto, to Prime Minister Konoe | Sep 1940 | Konoe's memoir, via Agawa, The Reluctant Admiral | translation | no |
| 33 | "A military man can scarcely pride himself on having 'smitten a sleeping enemy'; it is more a matter of shame, simply, for the one smitten." | Admiral Yamamoto, letter to Taketora Ogata | 9 Jan 1942 | Agawa, The Reluctant Admiral (trans. Bester) | translation | no |
| 34 | "The fate of the Empire rests on this enterprise. Every man must devote himself totally to the task in hand." *English wording varies widely between translators; the Japanese original is documented.* | Admiral Yamamoto, message to the fleet read out before the attack | 6 Dec 1941, 11:30 | Japanese records via Prange and Agawa | translation | no |
| 35 | "Notify all planes to launch attacks." *Fuchida's own account written eleven years later.* | Cdr Mitsuo Fuchida, to his radioman | 7 Dec 1941, 07:49 | Fuchida, 'I Led the Air Attack on Pearl Harbor', US Naval Institute Proceedings, September 1952 | translation | no |
| 36 | "We had about four and a half million barrels of oil out there and all of it was vulnerable to .50-caliber bullets. Had the Japanese destroyed the oil it would have prolonged the war another two years." | Fleet Admiral Chester W. Nimitz (later reflection) | undated | Quoted in Prange, At Dawn We Slept | attested | no |
| 37 | "We may then conclude that anticipated results have been achieved." *Rests only on Fuchida, whose account of this meeting is disputed (Parshall 2010). Do not present as verbatim.* | Vice Admiral Chuichi Nagumo, on Fuchida's report | 7 Dec 1941, 13:00 | Fuchida's post-war accounts | **doubtful (not genuine as quoted)** | no |
| 38 | "I fear all we have done is to awaken a sleeping giant and fill him with a terrible resolve." *No documentary source. Do not use as a quotation.* | Attributed to Admiral Yamamoto | undated | Screenplay of Tora! Tora! Tora! (1970) | **apocryphal (not genuine as quoted)** | yes |
| 39 | "I shall not be content merely to capture Guam and the Philippines and occupy Hawaii and San Francisco... I am looking forward to dictating peace to the United States in the White House at Washington." *A truncated and misleading rendering. In the letter Yamamoto was warning that to win, Japan would have to march to Washington - and asking whether those who talked lightly of war were prepared for that.* | Attributed to Admiral Yamamoto | 24 Jan 1941 | Wartime propaganda version of a private letter to Ryoichi Sasakawa | **distorted (not genuine as quoted)** | no |

## 8. Myths to keep out of the narration (from the JSON)

| # | Myth | What the record shows |
|---|---|---|
| 1 | Yamamoto said: 'I fear all we have done is to awaken a sleeping giant.' | The line was written for the 1970 film Tora! Tora! Tora!. No document or witness records it. His real letters express a similar unease in different words. |
| 2 | 'Tora, Tora, Tora' was the order to attack. | It was the report that surprise had been achieved, sent at 07:53. The attack order was 'To, To, To' at 07:49. |
| 3 | Japan declared war and the declaration was merely delivered late. | The fourteen-part note handed to Hull at 2:20 p.m. only broke off negotiations; it contained no declaration of war or threat of attack. Japan's declaration was issued in Tokyo more than eight hours after the first bomb, and Britain was attacked in Malaya with no note at all. |
| 4 | Pearl Harbor was the first Japanese attack of the Pacific War. | Japanese troops were landing at Kota Bharu in Malaya some 70 to 90 minutes before the first bomb fell on Oahu, and an American destroyer had sunk a Japanese submarine off the harbour entrance at 06:45. |
| 5 | Roosevelt (or Churchill) knew the attack was coming and let it happen. | Washington expected war within days and expected it in South-East Asia. No intercepted message named Pearl Harbor as a target, the Japanese naval operational code was not being read, and the carrier force kept radio silence. Ten official inquiries found failures of judgement and communication, not a plot. |
| 6 | The aircraft carriers were sent away from Pearl Harbor to save them. | Enterprise and Lexington were ferrying aircraft to Wake and Midway on Kimmel's own orders, and Enterprise was due back on 6 December; only bad weather kept her out. Saratoga was on the West Coast after a refit. In 1941 both navies still rated battleships as the main target. |
| 7 | A bomb went down Arizona's funnel. | The fatal bomb struck beside No. 2 turret, penetrated the armoured deck and set off the forward magazines. The funnel story came from the first hurried reports. |
| 8 | The Pacific Fleet was destroyed. | Twenty-one of about a hundred ships were sunk or damaged. Only Arizona, Oklahoma and Utah never served again; six of eight battleships returned, and no carrier, heavy cruiser, submarine, fuel tank or repair shop was lost. |
| 9 | Admiral Nagumo cancelled a planned third wave that would have destroyed the fuel tanks and the shipyard. | No third strike was in the plan, and oil tanks and repair shops were not on the target list. The story of airmen pleading for one comes from Mitsuo Fuchida's post-war accounts, which modern historians distrust. |
| 10 | The radar warning was simply ignored. | The Opana operators did report the echo. The lone officer on duty, on his second day in an information centre that was still a training set-up, reasonably took it for a flight of B-17s due from California on almost the same bearing. He had no way to tell friend from foe and no one to pass the report to. |
| 11 | American aircraft were lined up wingtip to wingtip through carelessness. | They were parked close together on purpose, under the anti-sabotage alert General Short had ordered on 27 November, so that they could be guarded. |
| 12 | Japanese residents of Hawaii helped the attackers with sabotage and signals. | There was not one confirmed act of sabotage or fifth-column activity on 7 December. The intelligence came from a naval officer attached to the Japanese consulate. Stories of arrows cut in the cane fields and of blocked roads were investigated and found false. |
| 13 | Japanese planes bombed Honolulu. | Of some forty explosions in the city, nearly all were American anti-aircraft shells that failed to burst in the air. They caused most of the 68 civilian deaths. |
| 14 | The Japanese deliberately strafed hospitals and civilians. | Targets were ships and airfields. Stray rounds and crashing aircraft hit the naval hospital area and civilian cars and houses near the bases, but there was no plan to attack them. |
| 15 | No American fighters got into the air. | About fourteen Army pilots took off during the raid, from Haleiwa and Wheeler, and were credited with about ten aircraft; Japanese records suggest eight to eleven lost to fighters. |
| 16 | 353 aircraft attacked Pearl Harbor. | 350 reached Oahu: 183 in the first wave and 167 in the second. The larger figures count aircraft that were planned or aborted. |
| 17 | The ships were 'at anchor'. | The battleships were moored to concrete quays along Ford Island, most of them in pairs; ships in the inner berths could not be torpedoed and could not move. |
| 18 | USS Arizona is still a commissioned warship. | She was struck from the Navy list on 1 December 1942. The flag flown above her is a mark of honour, not of commission. |
| 19 | The band of the Arizona won the 'Battle of Music' the night before. | The Arizona's band had already qualified for the finals and was in the audience on 6 December; the contest that night was won by another ship's band. All 21 of Arizona's bandsmen died at their battle stations in the forward magazine. |
| 20 | A midget submarine torpedoed a battleship. | It has been argued from a photograph that one fired at Battleship Row, but there is no accepted proof. Four of the five midgets are accounted for without any hit to their credit. |
| 21 | The Hull note forced Japan to attack. | The strike force had left the Kurils about 25 hours before the note was handed over, and the decision for war if talks failed dated from the Imperial Conferences of September and November. |
| 22 | Doris Miller shot down several Japanese aircraft. | He carried his wounded captain to shelter and then fired a .50-calibre machine gun until ordered to abandon ship. He himself thought he might have hit one; no kills were confirmed. His Navy Cross was for courage, not a score. |

## 9. Uncertainties and conflicts

The largest uncertainty is the first one: no source could be opened or searched in this session.

- **Verification.** No web source could be consulted in this session; see meta.researchLimits. Treat every 'medium' and 'low' record as needing a check before it is quoted on screen.
- **First bomb.** 07:55 adopted; sources give 07:48 to 07:57 for different events.
- **Arizona explosion.** 08:06 adopted against 08:10; +/- 2 minutes.
- **Oklahoma capsize.** 08:08 adopted; accounts range from 08:04 to 08:16.
- **Utah torpedo hits.** 07:56 adopted against the ship's 08:01.
- **Wheeler Field.** 07:51 against 08:02 in Army accounts.
- **Nevada.** Under way 08:40, aground 09:10 (ship's report) against 09:50 and 10:30 in some reference works; number of bomb hits five to ten.
- **California bomb hit.** 08:45 by the ship's report, about 09:00 on second-wave timing.
- **Fuchida's return and the third-strike argument.** Noon or 13:00; the argument itself is doubtful.
- **Aircraft losses.** US: 188 destroyed (Joint Committee) against 169 (Army 77) and lower; Army Air Forces history says 64 destroyed outright. Japanese damaged: 74 or 111.
- **Casualties.** 2,403 dead is official; the Park Service list has 2,390 with 49 civilians rather than 68. Japanese '129 killed' in some compilations is unexplained; 64 is standard.
- **Torpedo and bomb hit counts.** West Virginia 6-9 torpedoes, Oklahoma 5-9, Arizona 2-8 bombs depending on the analysis.
- **Time zones of the simultaneous operations.** Conversions assume Malaya UTC+7:30, Thailand UTC+7, Hong Kong UTC+8:30, Philippines and Shanghai UTC+8, Guam UTC+10, Wake UTC+12, Midway UTC-11. Hong Kong and Midway are uncertain by 30 and 60 minutes; the local clock times themselves are approximate for Davao, Shanghai and Singora.
- **Carrier and task-force positions.** Kido Butai positions are dead reckoning from kido_butai.json; Enterprise and Lexington positions are estimates from stated distances.
- **Washington and Tokyo clock times.** Hull note (17:00 EST), Imperial Conference (14:05 JST), Roosevelt's appeal (21:00 EST), Knox's call (13:40 EST) and the Rescript (11:40 JST) are recalled, not re-read; each is good to about half an hour.
- **Dates of return to service.** Given to the month; definitions differ (repairs complete, recommissioning, rejoining the fleet).
- **Quotations.** Wording of all quotes marked wordingVerified false is from memory of the cited source. Translations from Japanese vary between translators.
- **Background numbers.** Japanese troop strength in China, the oil stockpile and the size of the Indochina occupation force are order-of-magnitude figures.

What someone with library or unrestricted web access should check first, in order:

1. The exact wording of every quotation marked "no" in section 7, against the source named.
2. The casualty table against the Naval History and Heritage Command and National Park Service pages, and the aircraft table against the Joint Committee report.
3. The action reports of Nevada, Arizona, Oklahoma, Utah, California and Shaw for the disputed minutes in section 3.
4. The Washington and Tokyo clock times (Hull note, Imperial Conference, Roosevelt's appeal to the Emperor, Knox's call, the Rescript).
5. The local times and time zones of the Kota Bharu, Singora, Shanghai, Davao, Hong Kong and Midway attacks.
6. The return-to-service dates in section 6.2 against the *Dictionary of American Naval Fighting Ships*.

## 10. Sources

None of these pages was fetched in this session; the URLs are given from memory so that they can be checked. Books carry no URL.

- [Joint Committee on the Investigation of the Pearl Harbor Attack, Hearings (39 parts) and Report, 79th Congress, 1946 (transcriptions at ibiblio)](https://www.ibiblio.org/pha/)
- [CINCPAC, Report of Japanese Raid on Pearl Harbor, 7 December 1941 (15 February 1942), HyperWar](https://www.ibiblio.org/hyperwar/USN/rep/Pearl/CinCPac.html)
- [Naval History and Heritage Command, Pearl Harbor Attack (overview, ships present, action reports, casualty lists)](https://www.history.navy.mil/browse-by-topic/wars-conflicts-and-operations/world-war-ii/1941/pearl-harbor.html)
- [National Park Service, Pearl Harbor National Memorial: history and culture](https://www.nps.gov/perl/learn/historyculture/index.htm)
- [US Army Center of Military History, Guarding the United States and Its Outposts, ch. VII: The Pearl Harbor Attack](https://history.army.mil/books/wwii/Guard-US/ch7.htm)
- [Arakaki and Kuborn, 7 December 1941: The Air Force Story (Pacific Air Forces, 1991), HyperWar](https://www.ibiblio.org/hyperwar/AAF/7Dec41/index.html)
- [Cressman and Wenger, Infamous Day: Marines at Pearl Harbor (USMC, 1992), HyperWar](https://www.ibiblio.org/hyperwar/USMC/USMC-C-Pearl/index.html)
- [Wallin, Pearl Harbor: Why, How, Fleet Salvage and Final Appraisal (Naval History Division, 1968), HyperWar](https://www.ibiblio.org/hyperwar/USN/Wallin/index.html)
- [Foreign Relations of the United States: Japan, 1931-1941, vol. II (Hull note, 7 December memoranda)](https://history.state.gov/historicaldocuments/frus1931-41v02)
- [National Archives, Joint Address to Congress Leading to a Declaration of War Against Japan (1941)](https://www.archives.gov/milestone-documents/joint-address-to-congress-leading-to-a-declaration-of-war-against-japan)
- [US Senate, Official Declarations of War by Congress (votes)](https://www.senate.gov/about/powers-procedures/declarations-of-war.htm)
- [Avalon Project (Yale Law School), World War II documents](https://avalon.law.yale.edu/subject_menus/wwii.asp)
- [combinedfleet.com, tabular records of movement (Akagi, I-70, midget submarines)](http://www.combinedfleet.com/akagi.htm)
- [combinedfleet.com, IJN Submarine I-70: Tabular Record of Movement](http://www.combinedfleet.com/I-70.htm)
- [NavWeaps, Order of Battle: Pearl Harbor](http://www.navweaps.com/index_oob/OOB_WWII_Pacific/OOB_WWII_Pearl_Harbor.php)
- [Jonathan Parshall, 'Reflecting on Fuchida, or A Tale of Three Whoppers', Naval War College Review 63:2 (2010)](https://digital-commons.usnwc.edu/nwc-review/vol63/iss2/10/)
- [Wikipedia, Attack on Pearl Harbor (starting point only)](https://en.wikipedia.org/wiki/Attack_on_Pearl_Harbor)
- [Wikipedia, Isoroku Yamamoto's sleeping giant quote](https://en.wikipedia.org/wiki/Isoroku_Yamamoto%27s_sleeping_giant_quote)
- [Wikipedia, Japanese invasion of Malaya / Battle of Kota Bharu (starting point only)](https://en.wikipedia.org/wiki/Battle_of_Kota_Bharu)
- [Wikipedia, Battle of Taranto (starting point only)](https://en.wikipedia.org/wiki/Battle_of_Taranto)
- Gordon W. Prange with Goldstein and Dillon, At Dawn We Slept (McGraw-Hill, 1981)
- Walter Lord, Day of Infamy (Henry Holt, 1957)
- Alan D. Zimm, Attack on Pearl Harbor: Strategy, Combat, Myths, Deceptions (Casemate, 2011)
- John F. Di Virgilio, 'Japanese Thunderfish', Naval History 5:4 (Winter 1991)
- Wenger, Cressman and Di Virgilio, Pearl Harbor Tactical Studies: No One Avoided Danger (2015), This Is No Drill (2018), They're Killing My Boys (2019), Naval Institute Press
- Paul Stillwell, Battleship Arizona: An Illustrated History (Naval Institute Press, 1991)
- Hiroyuki Agawa, The Reluctant Admiral: Yamamoto and the Imperial Navy, trans. John Bester (Kodansha, 1979)
- Edwin T. Layton with Pineau and Costello, And I Was There (William Morrow, 1985)
- Mitsuo Fuchida, 'I Led the Air Attack on Pearl Harbor', US Naval Institute Proceedings 78:9 (September 1952)
- Goldstein and Dillon (eds.), The Pearl Harbor Papers: Inside the Japanese Plans (Brassey's, 1993)
- Louis Morton, The Fall of the Philippines (US Army in World War II, 1953)
- S. Woodburn Kirby, The War Against Japan, vol. I: The Loss of Singapore (HMSO, 1957)
- Robert D. Heinl, The Defense of Wake and Marines at Midway (USMC Historical Section, 1947-48)
- Gwenfread Allen, Hawaii's War Years, 1941-1945 (University of Hawaii Press, 1950)
- Sibling dossiers in this directory: warnings, wave1, wave2, kido_butai, people, environment (.md and .json)
