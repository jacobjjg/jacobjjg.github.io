# Omaha Beach, 6 June 1944: forces, craft, kit, sound and terrain data

Research dossier for the Omaha Beach reconstruction. The companion file `forces.json` (same directory) holds every entry below in structured form: positions, dimensions, events, sources and a confidence grade for each.

This dossier covers the naval forces, the landing craft and vehicles, the uniforms, equipment and weapons of both sides (with sound notes), and the terrain and imagery data sources. The assault timeline and the German defences are covered in other dossiers.

## 0. Read this first

**How the sources were checked.** Web search worked in this session, but every direct page fetch was blocked. NHHC, ibiblio/HyperWar, Wikipedia, archive.org and IGN could not be opened. So every fact was checked only through search-engine summaries of the cited pages. Three key sources were not read directly:

- Morison, vol. XI;
- the Force O operation order;
- *Omaha Beachhead* (1945).

Where a statement rests on my own knowledge of the standard literature (Zaloga, Balkoski, Harrison, Morison, Osprey titles) and was not re-verified, the JSON cites it as `MEM`.

**Time.** All times are British Double Summer Time (UTC+2). The Allies used it, and German forces also kept UTC+2. H-Hour at Omaha was 06:30.

**Positions.** No source gave a latitude/longitude fix for any Force O ship. Each ship position in the JSON is **computed**: a documented distance (where one exists) along an assumed bearing from a reference landmark. Each one is labelled `ESTIMATE` and graded low confidence. Use them as a layout guide, not as fact.

**Beach geometry (computed).**

| Quantity | Value |
|---|---|
| Line from Vierville draw (D-1) to F-1 | 114.6° / 294.6° |
| Length of that line | 5.87 km |
| Seaward normal | 024.6° (NNE) |
| Beach centre (between D-3 and E-1) | 49.3687, −0.8715 |
| Pointe du Hoc | 49.3964, −0.9886 |
| Port-en-Bessin harbour entrance | 49.3485, −0.7560 |

The landmark coordinates are my own, accurate to about ±150 m. Check them against RGE ALTI or BD ORTHO before relying on them.

---

## 1. Naval forces

### 1.1 Organisation

- **Assault Force O** was commanded by Rear Admiral John L. Hall, in USS *Ancon*. *Ancon* also carried Maj. Gen. Gerow of V Corps.
- **The Bombardment Group** (Bombarding Force C) was commanded by Rear Admiral Carleton F. Bryant, in USS *Texas*.
- **Destroyer Squadron 18** was commanded by Capt. Harry Sanders, in USS *Frankford*.
- **The French cruisers** were under Contre-amiral Jaujard.

### 1.2 Battleships and cruisers

| Ship | Class / size | Main guns | Station (estimate) | Fire on D-Day | Conf. |
|---|---|---|---|---|---|
| **USS Texas (BB-35)** | New York class; 573 ft × 106 ft (174.7 × 32.4 m) | 10 × 14in/45 in 5 twin turrets | Western fire-support lane, 12,000–13,000 yd off Pointe du Hoc (≈49.492, −0.949) | **05:50** opens on Pointe du Hoc (NHHC's firing-plan page says 06:00 on target T1). Ceases at **06:24**: 255 × 14in rounds in 34 min. Then fires on the D-1 (Vierville) draw and inland targets. **About 12:23** closes to about 3,000 yd and fires into the D-1 draw. The 12:23 time and the range are low confidence. | medium |
| **USS Arkansas (BB-33)** | Wyoming class; 562 ft × 106 ft | 12 × 12in/50 in 6 twin turrets | Reported 4,000 yd off Omaha, eastern/central sector. That is suspiciously close; see §7. | **05:52** opens fire. About 70 × 12in rounds on Les Moulins (D-3). Joins the French cruisers against the Longues / Port-en-Bessin batteries. | medium |
| **HMS Glasgow** | Town class; 591 ft 6 in × 61 ft 8 in | 6in triple turrets (whether X turret was still fitted in June 1944 is not confirmed) | With Texas in the western lane | From 05:50, targets on and behind the western beaches. COMINCH praises her "quick and accurate support". | medium |
| **Georges Leygues** (FNFL) | La Galissonnière class; 179.5 m × 17.5 m | 9 × 152 mm in 3 triple turrets (2 forward, 1 aft) | About 8,000 m off the Port-en-Bessin jetty | **05:37** opens with all 152 mm guns on the Longues battery (French source). Then Port-en-Bessin and eastern Omaha targets. | medium |
| **Montcalm** (FNFL) | same class | same | Beside Georges Leygues | Fires on the Port-en-Bessin and Longues batteries and eastern Omaha targets. The Longues battery fired about 115 rounds on D-Day; one casemate was knocked out and two damaged. | medium |

**Silhouettes**

- **Texas:** a single funnel between two **tripod masts**, with a heavy fire-control top. Five turrets, with No. 3 aft of the funnel. Casemate gun ports low on the hull. Anti-torpedo bulges.
- **Arkansas:** a single funnel, a tripod foremast (fitted 1942) and only a light mast aft. **Six turrets**, which make her deck look crowded. The turret count is the quickest way to tell her from Texas.
- **Glasgow:** two widely spaced raked funnels with the hangar block between them, and tripod masts.
- **French cruisers:** a long, low hull with two closely spaced funnels and a tall tower bridge. They were refitted in the USA in 1943, with US light anti-aircraft guns and radar added.

**Paint (camouflage measures)**

- **Texas:** **Measure 22** at Normandy (medium confidence). That is Navy Blue 5-N on the hull up to a horizontal line at the lowest point of the main-deck sheer, and Haze Gray 5-H above it. Decks are Deck Blue 20-B. The dazzle scheme 31a/8B and Measure 33 belong to her autumn-1944 refit; do not use them.
- **Arkansas:** the Measure 31a/7B drawing is dated **11 October 1944**, so that dazzle is **post-Normandy**. In June 1944 she was probably in Measure 22 or overall Measure 21 (low confidence).
- **Glasgow and the French cruisers:** unknown (low confidence). For Glasgow, use the Admiralty Standard Scheme: light grey 507C with a darker hull panel. For the French ships, a US-style dark blue-grey is plausible.

### 1.3 Destroyers (close-in fire from about 08:00, ordered at 09:50)

**The nine US destroyers.** All nine are **Gleaves class**, mostly of the Bristol group:

- 348 ft 3 in × 36 ft 1 in (106.2 × 11.0 m);
- 4 × 5in/38 guns in single enclosed mounts, two forward and two aft;
- two funnels.

Funnel shape varies by builder. I believe the Seattle-Tacoma-built ships had flat-sided funnels, while Emmons (built by Bath) had round ones. Check a photo of each ship.

**The Hunt Type III escorts** (*Talybont*, *Tanatside*, *Melbreak*):

- 280 ft × 31 ft 6 in;
- two twin 4-inch mounts;
- one upright funnel;
- torpedo tubes amidships.

**Fire support areas.**

- **FSA 3 (west):** Thompson, McCook and Carmick, in that order from west to east (Kirkland). Satterlee and HMS Talybont covered Pointe du Hoc.
- **FSA 4 (east):** Harding, Baldwin, HMS Tanatside and HMS Melbreak, once the area had been swept for mines. Doyle and Emmons also fought at the east end. Frankford, the squadron flagship, roamed the whole beach.

**When they closed in.** The destroyers fired their scheduled program from **05:50 to about 06:25**. They were then under orders to hold fire over the beaches; Kirkland notes Carmick's "one clear target" and some outside-the-zone shooting by Thompson and Doyle. From about 08:00 several captains closed in on their own initiative.

At **09:50** Admiral Bryant, in Texas, radioed DesRon 18: *"Get on them, men, get on them! They are raising hell with the men on the beach, and we can't have any more of that!"* The destroyers then ran in to 800–1,200 yd, in places touching bottom. Because the shore fire-control parties were out of action, they picked targets by watching where tanks were firing and how the troops moved.

| Ship | Hull | D-Day highlights | Conf. |
|---|---|---|---|
| Satterlee | DD-626 | Fired on Pointe du Hoc. After the Rangers landed late (about 07:10) she fired on the cliff top all day, called by Ranger signals including a blinker lamp. | medium |
| Thompson | DD-627 | Fired on Pointe et Raz de la Percée. Later relieved Satterlee (low confidence). | medium |
| McCook | DD-496 | Supported the 116th RCT (Dog beaches). Engaged guns at Pointe de la Percée and in the D-1 draw. A German gun reportedly toppled off the cliff; which ship hit it is not settled. | medium/low |
| Carmick | DD-493 | Fired **1,127 of her ~1,500** 5-inch rounds, in under an hour by one account, at the D-1 and D-3 draws and the bluffs, following the tanks' fire. | medium |
| Harding | DD-625 | FSA 4. With Baldwin, fired on the guns at Port-en-Bessin. Often credited with toppling the Vierville church steeple; not verified. | low |
| Baldwin | DD-624 | Counter-battery fire on Port-en-Bessin. Hit twice by light artillery; silenced her opponent. | medium |
| Doyle | DD-494 | East end, at E-3 and F-1. Came under artillery fire from the Port-en-Bessin area. | medium |
| Emmons | DD-457 | Demolished the **Colleville church steeple**, a suspected observation post. | medium |
| Frankford | DD-497 | DesRon 18 flagship. Fired on the eastern exits; Army spotters later directed her onto German troop concentrations. The story of a disabled tank "spotting" for her is not verified. | medium |
| HMS Talybont, Tanatside, Melbreak | L18, L69, L73 | Talybont at Pointe du Hoc and La Percée; the other two in FSA 4. Kirkland: the British destroyers withdrew from close support after about the first hour. | medium |

**Destroyer paint.** Not established for any of these ships. The default is **Measure 22**, with **Measure 21** (overall Navy Blue) as the alternative (low confidence).

### 1.4 Transport area (about 11 nm / 23,000 yd out)

USS *Ancon* (AGC-4) **anchored at 02:51, 23,000 yd off Omaha** (*Omaha Beachhead*). Sources give the transport area as about 11 nautical miles or about 12 miles out. Boats were lowered from about 03:00 to 04:30. The run-in took about three hours, in a heavy sea.

| Group | Ships (hull) | Troops | Approx. length |
|---|---|---|---|
| O-1 (east) | USS Samuel Chase (APA-26, Coast Guard-manned), USS Henrico (APA-45), HMS Empire Anvil (LSI(L)) | 16th RCT, 1st Infantry Division | 489–492 ft; Empire Anvil about 397 ft (estimate) |
| O-2 (west) | USS Thomas Jefferson (APA-30), USS Charles Carroll (APA-28), HMS Empire Javelin (LSI(L)) | 116th RCT, 29th Infantry Division. Co. A, 116th went to Dog Green in Empire Javelin's LCAs. | about 491–492 ft; Empire Javelin about 397 ft |
| Rangers | HMS Prince Charles, Prince Leopold (LSI(S)); HMS Ben Machree, Amsterdam (LSI(H)) | 5th Rangers and Co. C, 2nd Rangers (Dog Green / Charlie); Cos. D, E and F, 2nd Rangers (Pointe du Hoc) | ferries, about 350–360 ft (estimate) |

**How the attack transports looked.** They were C2/C3 cargo-liner hulls with:

- high freeboard;
- one funnel;
- heavy davits in two or three tiers along both sides, carrying LCVPs;
- kingposts and booms for LCMs.

*Robert Sargent's photograph "Into the Jaws of Death" was taken from one of Samuel Chase's LCVPs.*

In the JSON the transport positions are a line across the approach. O-2 ships are placed west of Ancon and O-1 ships east of it, about 900 m apart. All are low confidence.

### 1.5 Rocket, gun and support craft

| Craft | What | Omaha D-Day | Conf. |
|---|---|---|---|
| **LCT(R)** | British-manned LCT Mk 3 hull roofed with launch rails for about 1,000–1,100 rockets (5-inch class, 29 lb HE). The range was fixed at about 3,500 yd, so the whole craft was aimed. | About 9 craft. Salvos at about **06:15–06:27**: NHHC says the rocket fire began at 06:17; Combined Ops says British craft fired at H-10 and US-manned craft at H-2. **Many fell short** into the surf and on the tidal flat. | medium |
| **LCG(L)** | LCT hull with 2 × 4.7in guns plus Oerlikons, with Royal Marine gun crews | About 5 planned | low |
| **LCT(A)/(HE)** | Armoured LCT Mk 5 with 2 Shermans and a dozer; the tanks were to fire over the ramp during the run-in | 16 planned | low |
| **LCT(F)** | Flak LCT | 7 planned | low |
| **LCS(S)** | 36 ft support boat with .50 cal guns and 4.5in rocket racks, alongside the first waves | Number unknown | low |
| **LCTs carrying M7 Priests** | The 58th and 62nd Armored Field Artillery Battalions' self-propelled 105 mm howitzers, chained down and firing over the bow during the approach | Times and effect not established | low |

## 2. Air

- **B-24 strike, about 05:55–06:14** (high/medium confidence).
  - Eighth Air Force, 2nd Bombardment Division, led by the 446th Bomb Group.
  - **446 dispatched, 329 attacked**, dropping over 13,000 bombs.
  - Solid overcast forced radar (Pathfinder, H2X) bombing. Crews were told to delay release so as not to hit the landing craft.
  - Bombs fell from a few hundred yards to **3 miles inland**. The beach defences and the beach itself were untouched, so there were no bomb craters for cover.
  - Above the cloud the bombers were heard, not seen: a long heavy drone, then distant rumbling and flashes on the cloud base behind the bluffs.
- **Fighter cover.**
  - Over the beaches: Spitfires low, with P-47s above them.
  - Over the shipping lanes: relays of **P-38s**, whose twin-boom shape the ships' gunners could not mistake.
  - The Western Task Force reported patrols at three levels between **5,000 and 32,000 ft**.
  - On D-Day 15 squadrons flew shipping cover, 54 beach cover and 33 escort or sweeps.
  - **Invasion stripes:** three white and two black bands around the wings and rear fuselage; 18 in each on single-engine aircraft and 24 in on twin-engine aircraft (standard order, from memory). The stripes were often hand-painted and rough.
  - Daytime Luftwaffe activity over Omaha was negligible.
- **Barrage balloons.**
  - The **320th Barrage Balloon Battalion (Very Low Altitude)**, an African-American unit, landed mostly on Omaha.
  - About 20 balloons got ashore. The first was up at about **23:15**, and 11 more by the next morning.
  - The unit claimed a Ju 88 that hit a balloon cable.
  - Balloons were about 35 ft long, hydrogen-filled, flown to about 2,000 ft (figures from memory, low confidence).
  - Many LSTs, LCTs and ships also flew their own small balloons.

## 3. Craft and vehicles: dimensions and modelling

| Craft | Length × beam | Power | Load / crew | Armour / arms | Conf. |
|---|---|---|---|---|---|
| **LCVP (Higgins)** | 36 ft 3 in × 10 ft 10 in (11.05 × 3.30 m); 18,000 lb light | **Gray Marine 6-71 two-stroke diesel**, 225 hp max (165 hp continuous), single screw; some boats had a Hall-Scott petrol engine (250 hp); about 9–12 kn | 36 troops, or 8,100 lb cargo, or a 6,000 lb vehicle; crew 4 (coxswain, engineer, bowman, sternman) | ¼ in steel on the **ramp and around the aft cockpits only**; plywood hull sides; 2 × .30 cal aft | high |
| **LCA** | 41 ft 6 in × 10 ft (12.65 × 3.05 m); about 9 tons | 2 × Ford V-8 petrol engines, 65 hp each; 7 kn loaded, 10 kn light | 36 troops; crew 4 | Armoured sides, bulkheads and partial canopy; coxswain in an armoured position forward starboard; Bren gun | medium |
| **LCM(3)** | 50 ft × 14 ft 1 in | 2 × 6-71 diesels | 1 medium tank or 60 troops; crew 4 | Light armour at the stern conn | medium |
| **LCT Mk 5** | 117 ft 6 in × 32 ft (35.8 × 9.75 m) | 3 × Gray Marine 6-71 diesels (225 hp each); 7–8 kn | 4–5 Shermans; crew 12–13 | 2 × 20 mm; wheelhouse aft starboard; full-width bow ramp | medium |
| **LCT Mk 6** | 119 ft 1 in × 32 ft 8 in | as Mk 5 | as Mk 5 | Split superstructure and a stern gate for drive-through loading | medium |
| **LCI(L)** | 158 ft 6 in × 23 ft 3 in | 8 × GM 6-71 diesels in two banks of four, twin variable-pitch propellers; 14–16 kn | about 190–200 troops (from memory) | 4–5 × 20 mm; two bow gangways; square conning tower (round on LCI(L)-351 onward) | medium |
| **LST Mk 2** | 328 ft × 50 ft | 2 × GM 12-567 diesels | — | Bow doors; balloon at the stern | medium |

**LCVP modelling.**

- The bow is a single steel ramp, worked by winch cable from the stern.
- The troop well amidships is open to the sky.
- The engine sits under a low deck aft.
- The coxswain stands aft, head and shoulders above the gunwale. Two gunners stand in small cockpits at the aft corners.
- Bow markings give the parent ship and boat number, e.g. "PA26-xx" for Samuel Chase.
- The boats were soaked with spray, and the men crouched below the gunwale.

**DUKW.** 31 ft × 8 ft 3 in. GMC six-cylinder petrol engine of 91–94 hp; one propeller; 5–6 kn afloat.

- At Omaha, the 111th Field Artillery (29th Division) loaded each DUKW with a 105 mm howitzer, 14 men, ammunition and sandbags. Most foundered.
- At Pointe du Hoc, four DUKWs carried London Fire Brigade extension ladders (sources give both 80 ft and 100 ft) with machine guns at the top. They could not get close enough on the rocky foreshore.

**M4 / M4A1 Sherman DD (Duplex Drive).** Hull 19 ft 2 in long, about 32–33 t. Continental R975 radial petrol engine.

- **Screen up:** waterproofed canvas raised by **36 rubber air tubes** and steel hoops and struts. The tank rides below the waterline. Only the canvas "tub" shows, with the commander standing on the rear deck to steer. Freeboard was about 3 ft in calm water (unverified). Two propellers at the rear; about 4 kn.
- **Screen down:** the canvas is folded around the hull at track-guard level and the struts lie flat.

**What happened to the DD tanks at Omaha.**

- The **741st Tank Battalion** launched 29 of its 32 DD tanks at about **6,000 yd** (5,500 yd also quoted), around 05:35–05:45. **27 sank** and 2 swam ashore. 3 more landed from an LCT that could not lower its ramp at sea.
- The **743rd** was landed straight onto the beach by its LCTs.
- DRASSM has confirmed **22 tank wrecks** off Omaha. One lies in about 19 m of water, about 4 km out, pointing at the beach. Usable for the seabed scene.

**Other vehicles.**

- **Sherman with wading trunks:** a box-section air intake and an exhaust stack rising above the engine deck, jettisoned after landing.
- **Tank dozer:** a Sherman with the M1 dozer blade (about 10 ft wide).
- **Armoured Caterpillar D7 bulldozers.** Of the 16 armoured dozers planned for the special engineer task force, only a handful (often quoted as 6) worked on the beach.
- **M7 Priest:** 6.02 × 2.88 × 2.54 m; open-topped, with a 105 mm howitzer and the round machine-gun "pulpit" at the right front.
- **Jeep (Willys MB / Ford GPW):** 132 in × 62 in, 69.75 in high with the top up; 60 hp "Go Devil" four-cylinder. Fitted with a fording snorkel and exhaust extension.
- **GMC CCKW 2½-ton truck:** waterproofed, with tall exhaust stacks. Later waves.

## 4. US soldier kit (1st and 29th Infantry Divisions, Rangers)

**Helmet.**

- The M1 helmet, shell plus liner, weighed about 2.85 lb. Paint was textured olive drab.
- Nets were common, in large British mesh or small mesh. Chinstraps were often unbuckled.

**Unit markings on the helmet.**

- **29th Division:** the blue-and-grey "yin-yang" insignia painted on the **front** (required by division order).
- **Rangers:** an **orange diamond on the back**, with a black "2" or "5" for the battalion.
- **1st Division:** helmets were generally **plain**. The red "1" was a shoulder patch, not a helmet marking.
- **Officers and NCOs (ETO practice):** officers had a vertical white bar on the back of the helmet, NCOs a horizontal one.
- **Medics:** red crosses on white discs.
- **Engineer Special Brigade:** a white or grey arc around the helmet (low confidence, from photographs).

**Clothing.**

- Wool olive-drab shirt and trousers **impregnated against blister gas** (CC-2 in a wax binder). The cloth was stiff and clammy, smelled acrid, and stayed cold once wet. Impregnated leggings, gloves and hood were also issued.
- The M1941 field jacket, light khaki-tan poplin.
- M1938 canvas leggings over rough-out service shoes.
- A paper **gas-detector armband** on the upper arm.

**The assault vest.**

- Issued days before D-Day to the first waves of the 1st, 4th and 29th Divisions and the Rangers, in place of the haversack.
- An olive-drab canvas vest with large pockets for ammunition, TNT, grenades and rations.
- About 14,000 were made, and they were never issued again.
- In the water the soaked straps swelled, and many men cut the vest off.

**Equipment.**

- **US Navy inflatable life belt** (two CO2 cartridges; often called M1926). Worn too low with a heavy load, it could tip a man face-down.
- **M5-11-7 assault gas mask** in the **M7 rubberised waterproof bag**, worn on the chest or hip.
- **Web gear:** M1923 cartridge belt (80 rounds) on M1936 suspenders, cotton bandoliers (48 rounds each), canteen, entrenching tool and bayonet.
- **Grenades and explosives:** Mk II grenades and half-pound TNT blocks.
- **Rations:** D and K rations.
- **Waterproofing:** rifles in clear Pliofilm bags.
- **Total load:** about 60–70 lb for a rifleman; 80–90 lb or more for weapons crews and engineers.

**Weapons**

| Weapon | Weight | Rate / feed | How carried | Sound |
|---|---|---|---|---|
| M1 Garand | 9.5 lb; 43.6 in | 8-round en-bloc clip; muzzle velocity ≈ 2,800 ft/s | Slung, often in a plastic bag | Heavy, hard crack. The empty clip ejects with a metallic **"ping"**, audible only within a few metres in battle; the idea that Germans listened for it is mostly folklore. |
| M1 carbine | 5.2 lb | 15-round magazine; ≈ 1,990 ft/s | Officers, NCOs, crews | Lighter "pop-crack" |
| BAR M1918A2 | ≈ 19.4–20 lb | 20-round magazine; 300–450 or 500–650 rpm | BAR belt with 12 magazines | Slow, heavy "chug-chug"; individual shots audible |
| Thompson M1A1 | 10.45 lb | 20/30-round magazine; ≈ 600–700 rpm; **subsonic** .45 | NCOs, Rangers | Thudding rattle; **no crack** downrange |
| M1919A4 | 31 lb gun + 14 lb M2 tripod | 250-round belts; 400–600 rpm | Weapons platoons | Measured "tat-tat-tat", about 8 rounds per second |
| M1919A6 | 32.5 lb | — | — | Presence at Omaha uncertain; leave it out (low) |
| 60 mm mortar M2 | 42 lb | Range 1,985 yd | Weapons platoon | Hollow "thunk" launch; short whistle on the way in |
| 81 mm mortar M1 | 136 lb in 3 loads | Range ≈ 3,290 yd (light HE) | Heavy weapons companies | Deeper "whump" |
| Bazooka M1A1 | 12.75 lb; 54 in | 3.4 lb HEAT rocket; ≈ 150 yd effective | Two-man team | "Whoosh-bang", hiss of back-blast |
| Bangalore M1A1 | 5 ft sections, 13 lb each (≈ 9 lb explosive); kits of 10 | — | Engineers and assault sections | Huge flat blast, flying wire |
| Flamethrower M1A1 | ≈ 65–72 lb filled | 40–50 yd; ≈ 8–10 s of fire | Assault sections, engineers | Hissing roar, "whump" of ignition, black smoke |
| Demolitions | ½ lb and 1 lb TNT blocks; 2.5 lb tetrytol (M1 chain = 8 blocks); Navy "Hagensen pack" (≈ 2 lb C-2 in canvas); 10–30 lb satchels | — | Gap assault teams, engineers | Big single blasts. Planned warning signals were purple smoke and whistles. |

## 5. German soldier kit

**Helmets and uniform.**

- **Helmets:** a mix of M35, M40 and M42; the M42 has a raw, unrolled rim. Field-grey or slate paint, decals mostly gone. Often wrapped in chicken wire, a net or straps.
- **Tunics:** a mix of M40 (pleated pockets, scalloped flaps) and M43 (plain pockets, straight flaps) in field-grey wool, whose shade varied. Many wore the splinter-pattern Zeltbahn as a rain cape.
- **Footwear:** jackboots, or ankle boots with **Gamaschen** (anklets) and M43 trousers.

**Field equipment.** Y-straps; two triple ammunition pouches (60 rounds); bread bag and canteen; fluted gas-mask canister; entrenching tool and bayonet. Machine-gun teams also carried barrel cases and ammunition boxes.

**Who manned the strongpoints.** The strongpoints (*Widerstandsnester*, WN) were held by:

- II. Battalion, Grenadier-Regiment 916 (352. Infanterie-Division);
- companies of Grenadier-Regiment 726 (716. Infanterie-Division), under 352. ID command.

Sources disagree on which regiment held which strongpoint.

**Osttruppen.** Ost-Bataillon 439 was attached to GR 726, and the 352nd had many volunteer auxiliaries from the USSR ("Hiwis") in support roles. Evidence that Osttruppen manned the Omaha strongpoints on 6 June is **thin** (low confidence). Model the defenders as mostly German, with a few eastern auxiliaries possible.

**Weapons**

| Weapon | Data | Sound |
|---|---|---|
| **MG 42** | 11.6 kg with bipod. **About 1,200 rpm cyclic** (900–1,500); about 150 rpm practical. Metal belts in 50-round sections joined into 250-round belts. Barrel change 5–10 s, with a glove, after about 150–250 rounds. **Lafette 42 tripod** (about 20.5 kg) with optical sight. Fired from strongpoint embrasures and open ring-mount pits ("Tobruks"). Gefreiter Heinrich Severloh fired one at WN62; his claim of about 12,000 rounds is disputed. | 20 rounds per second fuse into **one continuous tearing "brrrp"**, like canvas ripping: "**Hitler's buzz saw**". Fired in short bursts of 5–10 rounds. Downrange, the supersonic cracks merge into a snapping hiss overhead before the gun's sound arrives. On water, walking lines of splashes; on steel ramps, a hail-like clanging. |
| **MG 34** | 12.1 kg; 800–900 rpm; belts, 50-round drums and 75-round saddle drums; Lafette 34 tripod | A very fast rattle that sounds like zipping rather than tearing |
| Kar98k | 3.7–4.1 kg; 5-round clips; ≈ 760 m/s | Sharp crack; bolt worked between shots |
| MP 40 | 4.0 kg; 32 rounds; 500–550 rpm | Slow, even "brrrt"; individual shots audible |
| Stielhandgranate 24 | ≈ 595 g; ≈ 170 g of explosive; 4–5 s fuse, pull cord under the end cap | Flat bang, little fragmentation |
| 8 cm Granatwerfer 34 (mortar) | 62 kg; 3.5 kg bomb; range 2,400 m; ranges pre-registered on the beach | Muffled "plop" at launch. The bombs arrive almost unheard, with only a short swish. |
| 7.5 cm Pak 40 | 1,425 kg; ≈ 790 m/s | Sharp crack; near-instant impact |
| **8.8 cm Pak 43/41** | In flanking casemates at **WN72** (Vierville, D-1) and **WN61** (Fox Green), enfilading the whole beach. WN61's gun was knocked out early by a DD tank; WN72's is still in place. | The shell outruns its sound: **the crack and impact come first, then the gun's report**. Men described "no warning". |

## 6. Sound: what a listener on the beach hears

- **Speed of sound:** about 340 m/s at 11–15 °C, i.e. about 3 s per km.
- **Crack, then thump.** A supersonic bullet's crack arrives before the muzzle report. For rifle-calibre fire, the gap is about **0.4 s at 300 m** and **0.75 s at 500 m**. The crack seems to come from overhead; the thump points to the gun. That is how men located the German positions.
- **Rate of fire becomes a tone.** Shots faster than about 15–20 per second blur into a tone:

  | Weapon | Shots per second |
  |---|---|
  | MG 42 | 20: tears |
  | MG 34 | 13–15: rattles very fast |
  | Thompson | 10–12 |
  | MP 40 | ≈ 9 |
  | M1919 | 7–10 |
  | BAR | 5–11 |

  This arithmetic is solid; it is why only the MG 42 "tears".
- **Texas firing from about 11 km.**
  - The flash is seen at once. The shell lands about 18–20 s later, and the gun's report reaches the beach about **32 s** after the flash, after the impact.
  - Men in boats under the trajectory heard a low, heavy rushing rumble pass overhead (the "freight train" simile is common in WWII accounts but was not found for Omaha specifically). Near the ship they felt the muzzle blast as a pressure thump.
- **Destroyers at about 1,000 yd.**
  - The 5-inch report arrives about 2.7 s after the flash, and the shell about 1.3 s after firing.
  - Each gun fires 12–15 rounds a minute, so each ship gives a fast hammering cadence.
- **Rocket salvos:** a seconds-long rushing roar, then a rolling crackle of hundreds of small bursts on the tidal flat.
- **Landing craft engines.**
  - LCVP, LCM, LCT and LCI: two-stroke Detroit diesels with a harsh, buzzing roar and a blower whine.
  - British LCAs: two petrol V-8s, a much quieter, smooth rumble.
  - DD Shermans: radial engines with a throaty, uneven roar, muffled while afloat.
- **Distances.** From the low-tide waterline at 06:30 (roughly 300–400 m below the shingle; check the environment dossier) to the bluff-top strongpoints is about 400–700 m. Over that distance the machine-gun crack-to-thump gap is about 0.5–1 s, and mortar bombs give almost no warning.

## 7. Terrain and imagery sources

**Elevation**

| Dataset | Resolution / type | Licence | Access |
|---|---|---|---|
| **IGN RGE ALTI 1 m** (v2.0) | Bare-earth terrain model (DTM), 1 m; Lambert-93 / IGN69; 1 km tiles | **Licence Ouverte / Etalab 2.0** | https://geoservices.ign.fr/rgealti. Department packages are on data.geopf.fr with the pattern `RGEALTI_2-0_1M_ASC_LAMB93-IGN69_D014_<date>`; the Calvados (D014) link was **not** confirmed. Point API: `https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=…&lat=…&resource=ign_rge_alti_wld&zonly=true` (IGN may list it as deprecated; test it). WMTS/WMS: `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetCapabilities`. Google Earth Engine asset `IGN/RGE_ALTI/1M/2_0`. |
| IGN RGE ALTI 5 m | DTM, 5 m | Etalab 2.0 | Same page |
| **IGN LiDAR HD** | DTM/DSM at 50 cm plus point clouds, 1 km GeoTIFF tiles | Etalab 2.0 | https://www.data.gouv.fr/datasets/mnt-lidar-hd. Check whether Calvados has been delivered: https://macarte.ign.fr/carte/mThSup/diffusionMNxLiDARHD |
| **Litto3D Normandie & Hauts-de-France 2016–18** (SHOM marine part + IGN land part) | Seamless land-and-seabed lidar model of the intertidal flat and shallows | **Licence Ouverte 2.0** | SHOM record `BATHYMETRIE_L3D_MAR_NHDF_2016_2018`; download via https://diffusion.shom.fr |
| SHOM coastal bathymetry models / EMODnet DTM (~115 m) | Offshore seabed | Licence Ouverte (SHOM); EMODnet CC BY 4.0 (from memory) | https://data.shom.fr, https://emodnet.ec.europa.eu |
| **Copernicus DEM GLO-30** | Surface model (DSM, includes buildings and trees), 30 m | Copernicus DEM licence (free, attribution required) | `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N49_00_W001_00_DEM/Copernicus_DSM_COG_10_N49_00_W001_00_DEM.tif` |
| SRTM GL1 v3 | 30 m | Public domain | `N49W001` tile via NASA Earthdata (login required). Fallback only. |

**Imagery and maps**

- **IGN BD ORTHO 20 cm.** Etalab licence. https://geoservices.ign.fr/bdortho; WMTS layer `ORTHOIMAGERY.ORTHOPHOTOS`.
- **IGN BD ORTHO Historique, Calvados 1955.** The closest open orthophoto to 1944. Data.gouv lists Calvados 1955, 1972, 1984 and 1991; the national WMTS layer is `ORTHOIMAGERY.ORTHOPHOTOS.1950-1965`.
- **IGN "Remonter le temps"**, https://remonterletemps.ign.fr. Historic air photos from 1947 onward; whether 1944 coverage exists there is unconfirmed.
- **1944 reconnaissance photos.**
  - NCAP (ncap.org.uk) holds Omaha verticals of 6 June 1944, e.g. sortie US7/1744, frame 4013. **NCAP's copies are licensed, not free.**
  - The same US-flown photographs from the **US National Archives** are **public domain** as US federal works; many are on Wikimedia Commons. This includes the 10th Photo Reconnaissance Group's low-level obliques of the beach obstacles, flown from 6 May 1944.
  - UK Crown-copyright photographs taken before June 1957 are out of copyright.
- **1944 maps.**
  - GSGS 4250 1:50,000 sheet **6E/6 Isigny**, which covers Omaha.
  - GSGS 4347 1:25,000 sheets with the defence overprint.
  - The US "BIGOT" Omaha maps.
  - The maps in *Omaha Beachhead*.

  Crown copyright on the GSGS sheets has expired, and the US maps are public domain. Scans: normandywarguide.com, McMaster University.

**How 1944 differed from today.** Model the 1944 state; remove the modern features listed here.

- **Shingle bank.** A bank of rounded stones (galets) up to about 2.5 m high ran along the top of the beach. It stood against the sea wall in the west and against a low sand embankment in the east. It blocked vehicles and gave the first waves their only cover. **It has largely gone today and is in no modern elevation model**, so build it from the 1944 photographs. Why it disappeared (engineers taking the stone, later quarrying, or erosion) is not confirmed.
- **Sea wall and beach road.** A sea wall (1.2–3.6 m) and a paved promenade road ran only from **Vierville to Les Moulins**. East of that was sand flat, marsh and the low embankment, with no road. The present coastal road and the rebuilt sea wall are post-war.
- **Villas.** Summer villas stood 50–100 yd apart at Hamel-au-Prêtre and Les Moulins. Most were **demolished by the Germans in 1943–44** to clear fields of fire, and a few ruins remained on 6 June. Modern seafront houses are post-war.
- **Draws.**
  - D-1 (Vierville) was a paved road, blocked at the beach end by an anti-tank wall.
  - D-3, E-1 and E-3 were dirt tracks; F-1 was a track.
  - Engineers rebuilt them from D-Day afternoon onward.
- **Bluffs.** Long grass and gorse with few trees; grass fires drifted smoke along them. The slopes are more wooded today.
- **Mulberry A** was built off St-Laurent and Vierville **from D+1**, starting with the blockships on 7 June. It was wrecked by the gale of 19–22 June. **It was not there on 6 June.**
- **Normandy American Cemetery.** A temporary cemetery opened at St-Laurent on 7/8 June 1944. The permanent cemetery on the bluff between E-1 and E-3 was dedicated on **19 July 1956**. In 1944 the site was open fields; remove it.
- **Other modern features:** Les Braves (2004), the National Guard memorial on the WN72 casemate, the museums and the car parks.
- **Intertidal flat.** The runnels and sandbars change every season, so modern lidar bars are only indicative. Cliff retreat at Pointe du Hoc and La Percée since 1944 is local, metres to tens of metres.

---

## 8. Main sources

- **Kirkland, *Destroyers at Normandy*** (NHHC / Naval Historical Foundation, 1994). Destroyer stations and actions, the 09:50 signal, Carmick's ammunition figure.
- **US War Department, *Omaha Beachhead*** (1945). Ancon's anchorage, transport area, B-24 numbers, DUKW losses.
- **COMINCH, *Invasion of Northern France*** (1944). Bombardment group assignments.
- **Texas:** NHHC firing-plan page, battleshiptexas.info, Battleship Texas Foundation.
- **Arkansas:** USNI *Naval History* June 2009; DANFS.
- **Camouflage:** NHHC camouflage drawings (Arkansas 31a/7B, Oct 1944); usndazzle.com (Texas).
- **French cruisers:** French Ministère des Armées, *Chemins de mémoire*.
- **British destroyers:** naval-history.net; uboat.net.
- **Fire-support craft:** Combined Ops (LCT(R)); Herrick (Omaha fire-support plan).
- **Air:** IWM American Air Museum, mission 394; USAF Historical Division / Craven & Cate; US Army and Smithsonian (320th Barrage Balloon Battalion).
- **Landing craft:** ONI 226; Wikipedia LCVP, LCA, LCT, LCI and Gray Marine 6-71 pages; USCG / NavSource LCI pages.
- **DD tanks and wrecks:** DRASSM *Épaves du Débarquement*; UNH CCOM survey.
- **German weapons and units:** Lone Sentry (*Tactical and Technical Trends*, MG 42); Wikipedia and 352-inf-div.org (352. ID); dday-overlord.com strongpoint pages; National WWII Museum (WN61).
- **Cemetery:** ABMC.
- **Terrain data:** IGN geoservices and data.gouv.fr; SHOM catalogue; Copernicus DEM on AWS.
- **Imagery and maps:** NCAP; Normandy War Guide and McMaster (GSGS maps).

Full URLs are in `forces.json` → `sourceList`, and on every entry.
