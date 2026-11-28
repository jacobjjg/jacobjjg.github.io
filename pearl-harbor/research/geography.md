# Oahu and the Pearl Harbor naval complex as they were on 7 December 1941

Research dossier for the three.js reconstruction. Machine-readable companion: `geography.json` (same directory; 143 landmarks, 32 areas, 34 not-in-1941 entries, 16 road and rail paths).

Positions are decimal degrees WGS84, west longitude negative. Bearings are degrees true. Lengths and heights are metres (feet in brackets where the source figure is in feet).

## 1. How far to trust this file

**No online checking was possible.** The shared web-search quota was already used up when this dossier started (the first query was refused), and direct page fetches are blocked on this machine. Not one fact below was checked against a web page in this session.

What I could do instead was measure. The project scratchpad already held three georeferenced rasters, and most coordinates in the JSON come from them:

| Basis tag in the JSON | What it is | Typical error |
|---|---|---|
| `topo1953` | USGS 1:24,000 quadrangles surveyed 1952-54 (Puuloa, Waipahu, Honolulu, Ewa, Schofield Barracks, Haleiwa, Kahuku, Kaneohe, Mokapu, Koko Head), rendered with a WGS84 graticule and read off by eye | 10-20 m registration, plus reading error |
| `dem` | Modern USGS 3DEP elevation model and water mask on the project's 8 m grid | about 10 m |
| `s2` | Recent Sentinel-2 composite, for structures that still stand (mooring quays, hangars, the Hickam barracks, the remaining fuel tanks) | about 15 m |
| `anchor` | The anchor coordinates given in the brief | as given |
| `known` | A published coordinate or dimension I remember | not re-checked |
| `estimate` | My placement from remembered photographs and maps | 100-300 m |

Three consequences follow.

- **Shapes and positions of large fixed things are good.** Ford Island, the dry docks, 1010 Dock, the Repair Basin piers, Kuahua, the Submarine Base shore, the channel, the lochs, the airfields and the towns were all measured.
- **The 1953 sheets are twelve years late.** They show wartime construction. Where I knew a feature was post-1941 I excluded it or listed it under `notIn1941`; where I was unsure the record says so.
- **Names of individual buildings, counts, dimensions and colours are from memory.** They are graded `medium` or `low` and the JSON descriptions say which part is remembered. The USGS sheets tint built-up areas and omit individual buildings, so the hangars on the south-east side of Ford Island, the Hickam hangars and everything inside the Navy Yard could not be read from the map.

Confidence across the 143 landmarks: 39 high, 65 medium, 39 low.

## 2. Pearl Harbor

### 2.1 The water

Pearl Harbor is a drowned river system with one narrow mouth. A single dredged channel about 5.5 km long runs north through the fringing reef to Hospital Point, where it meets the main channel round Ford Island.

| Water | Centre (lat, lon) | Notes |
|---|---|---|
| Entrance channel | 21.3200, -157.9665 | Water between the shores is 450-900 m wide. The narrowest point, about 450 m, is at 21.333-21.336 between Iroquois Point and the Hickam shore (measured on the water mask). |
| East Loch | 21.376, -157.950 | Largest basin, north and east of Ford Island; destroyer and tender nests. |
| Middle Loch | 21.377, -157.985 | Between the Waipio and Pearl City peninsulas. |
| West Loch | 21.365, -158.012 | Shallow western arm; ammunition depot on the south shore. |
| Southeast Loch | 21.3555, -157.949 | Points straight at Battleship Row; the torpedo planes' lane. |
| Magazine Loch | 21.3572, -157.943 | Slip about 230 m wide between Kuahua and the Submarine Base quay. |
| Quarry Loch | 21.3546, -157.945 | Embayment in front of the Submarine Base finger piers. |
| Merry Loch | 21.3530, -157.9415 | Inlet at the head of Southeast Loch beside Merry Point. |

The assignment of the names Magazine, Quarry and Merry to those three small inlets is from memory. Magazine Loch (beside the old magazine island, Kuahua) is the safest; Quarry and Merry may be the other way round.

**Anti-torpedo net.** A steel net on floats closed the entrance channel, with a gate section worked by a gate vessel; the net depot was at Bishop Point. The gate opened at 04:58 for the minesweepers and stayed open until about 08:40. I could not recover its exact line. The JSON draws it at 21.3275 from -157.9709 to -157.9661 (490 m), which is a guess within the stretch between Bishop Point and Hammer Point. Confidence low.

**No nets protected the battleship berths.**

### 2.2 Ford Island

Measured outline: 2.26 km long on a 049 axis, about 1.1 km wide, nowhere higher than 8 m. The island was about 334 acres naturally and about 441 acres after 1930s dredge fill (remembered figures); the modern outline including piers measures 474 acres. There was no bridge.

- **Landing field.** One wide asphalt mat down the middle. On the 1953 sheet it is 1,340 m by 200 m (about 4,400 ft by 650 ft) on a bearing of 056, from 21.35921, -157.96667 to 21.36596, -157.95596.
- **North-west side (the former Army Luke Field).** A row of six hangars at 21.3637 to 21.3663, with a large shop complex at 21.36696, -157.96137. The Army left for Hickam in 1939-40 and the Navy used these for utility squadrons and carrier aircraft ashore.
- **South-east side (the Naval Air Station proper).** Hangars 37, 54 and 79 stand along the edge of the field at 21.3599, 21.3587 and 21.3577 (located on Sentinel-2; all three survive as the aviation museum). The operations building and its 48 m (158 ft) water-tank tower stand between 37 and 54. The tower was unfinished on the day and its red-and-white stripes are post-war.
- **South tip (seaplane base).** Hangar 6 and Hangar 38 with a concrete apron and launching ramps. The first bombs fell here at about 07:55-07:57. Both hangar positions are estimates inside the apron I could see (low confidence), and the ramp count of four is a guess.
- **North-east end.** Officers' bungalows on the highest ground ("Nob Hill"), a few hundred metres from Arizona and Nevada. Chief petty officers' bungalows along the north shore.
- **Inland of F-3 to F-5.** Dispensary, large concrete barracks and mess hall, aviation gasoline storage. Positions low confidence.

**Mooring quays.** Each berth had two free-standing concrete quays 75-125 m apart, standing in the water roughly 80 m off the shore. They were pale concrete blocks on piles with the deck 4-5 m above the water, timber fenders, bollards and the berth number in black. The inboard ship lay against the quays and the outboard ship against her.

Several quays survive and show as bright spots in the water on Sentinel-2. That gave measured positions:

| Berth | Midpoint of quay pair | Quay line | 7 Dec occupant | Basis |
|---|---|---|---|---|
| F-1 | 21.3564, -157.9600 | 030 | Avocet (air station dock) | estimate |
| F-2 | 21.3580, -157.9592 | 030 | empty | one quay seen |
| F-3 | 21.35972, -157.95816 | 030/210 | California | both quays seen |
| F-4 | 21.3615, -157.9553 | about 075 | Neosho (T-headed fuel pier) | 1953 sheet |
| F-5 | 21.3624, -157.9537 | 051/231 | Maryland, Oklahoma | from the Missouri anchor |
| F-6 | 21.36375, -157.95195 | 051/231 | Tennessee, West Virginia | both quays seen |
| F-7 | 21.36505, -157.95038 | 051/231 | Arizona, Vestal | one quay seen, one inferred |
| F-8 | 21.36622, -157.94876 | 051/231 | Nevada | both quays seen |
| F-9 | 21.3722, -157.9585 | 048 | empty | estimate |
| F-10 | 21.37095, -157.96008 | 048 | Tangier | structures seen |
| F-11 | 21.36937, -157.96175 | 033 | Utah | quay seen, memorial anchor |
| F-12 | 21.36748, -157.96420 | 053 | Raleigh | structures seen |
| F-13 | 21.36598, -157.96625 | 052 | Detroit | structures seen |

The quay pairs at F-6 and F-8 lie on a 051/231 line, so the ships at F-5 to F-8 headed about 231, not 225. California at F-3 headed about 210. The ships dossier governs ship positions; these are the quays.

### 2.3 The Navy Yard

Measured on the elevation model and the 1953 sheet:

| Feature | Position | Size and axis | Notes |
|---|---|---|---|
| Dry Dock No. 1 | 21.35112, -157.95876 | 305 m (1,001 ft) by 42 m, axis 033/213 | Gate at the north-north-east end (21.35223, -157.95799). Pennsylvania, with Cassin and Downes at the head. A ship bow-in pointed about 213. |
| Dry Dock No. 2 | 21.35107, -157.96015 | about 305 m, axis 033 | Immediately west of No. 1. Built 1939-41; empty on the day. |
| Floating dock YFD-2 | 21.3526, -157.9652 | about 160 m by 38 m | Estimate. Shaw and the tug Sotoyomo. |
| 1010 Dock | 21.35401, -157.95616 | face 440 m on 028 | From 21.35225, -157.95716 to 21.35577, -157.95516. Named for its original 1,010 ft. Helena with Oglala outboard. |
| Repair Basin | 21.3550, -157.9528 | five piers, 150-320 m long | Piers measured on the 1953 sheet; the two narrow ones may be wartime. |
| Yard quay on Southeast Loch | from 21.35419, -157.95046 south-east to 21.3502, -157.9437 | straight | Ends at Merry Point. |
| Hospital Point | 21.3494, -157.9672 | | Naval Hospital at 21.3485, -157.9667. |

Dry Docks 3 (1942) and 4 (1943) did not exist; both are in the modern elevation model and must be filled. The terrain pipeline already does this.

Not measurable, placed from memory (all low confidence): the 200-ton hammerhead crane (on the pier at the north end of 1010 Dock, about 21.3562, -157.9546, roughly 60 m tall); the signal tower on the yard water tank (21.3510, -157.9547); the district administration building; the Marine Barracks; the coal docks; the main gate.

**Berths B-1 to B-22.** I remember the numbering as running from 1010 Dock (B-1 nearest Dry Dock 1, B-2 the middle, B-3 the north end) anticlockwise through the Repair Basin to the Southeast Loch quay (B-22). I could not check the 1941 berthing plan. The JSON gives interpolated positions along the measured quay line, three graded medium and the rest low, and they must give way to the ships dossier.

**Shops.** A dense block of steel-framed shops between Dry Dock 1 and the Repair Basin, with saw-tooth north-light roofs, corrugated or concrete walls, tall steel-sash windows and rail tracks in the streets.

### 2.4 Submarine Base, Kuahua and the fuel

- **Kuahua** (21.3586, -157.9462) was the old magazine island, joined to the shore by fill, and in 1941 the Naval Supply Depot: long warehouses and wharves.
- **Submarine Base** (21.3552, -157.9415) sat on the next peninsula south. A straight quay 385 m long faces Magazine Loch. Four short finger piers on the south-west shore point into Southeast Loch (21.3538-21.3551, -157.9432).
- **Pacific Fleet headquarters** was in a Submarine Base building in 1941, not at Makalapa. The Makalapa headquarters dates from 1942. Building position is an estimate.
- **Merry Point Landing** (21.3523, -157.9437) was the fleet boat landing at the head of Southeast Loch.

**Fuel tank farms.** From the caption of the Navy aerial of 13 October 1941 as I remember it: 16 tanks in the lower group and 10 in the upper. Together they held about 4.5 million barrels and were not attacked.

| Farm | Centre | Ground level | 1941 tanks |
|---|---|---|---|
| Lower | 21.3570, -157.9405 | about 5 m | 16 |
| Upper | 21.3583, -157.9382 | about 14 m | 10 |

Six tanks about 48 m across stand on the upper site today (seen on Sentinel-2). Tank height about 12.8 m is an estimate. **Colour matters here:** the same caption says the tanks were already camouflaged in October 1941, two painted to look like buildings and others in terrain patterns. They should not be rendered white or aluminium.

### 2.5 Round the shores

| Place | Position | 1941 character |
|---|---|---|
| Waipio Point | 21.3417, -157.9716 | Where Nevada was finally beached. |
| Beckoning Point | 21.3660, -157.9772 | Scrub and cane; the Navy pier is wartime. |
| Waipio peninsula | 21.3661, -157.9942 | Almost all sugar cane, fishponds on the shore. |
| Pearl City peninsula | tip 21.3701, -157.9696 | Beach houses, palms, a yacht club. |
| Pan American Clipper base | 21.3728, -157.9670 | Terminal and float on the peninsula. Which shore is uncertain (see section 7). |
| McGrew Point | 21.3762, -157.9412 | Fishponds and a few houses. |
| Aiea Landing | 21.3740, -157.9340 | Liberty-boat landing beside the highway. |
| West Loch ammunition depot | 21.3526, -158.0048 | Wharf and scattered magazines in kiawe. |
| Iroquois Point | 21.3335, -157.9735 | Bare coral and kiawe. |
| Bishop Point | 21.3305, -157.9672 | Section base, net depot. |
| Fort Kamehameha | 21.3205, -157.9580 | Bungalows on the beach, low concrete batteries. |
| Fort Weaver | 21.3180, -157.9830 | Two 16-inch guns in kiawe. Position approximate. |

### 2.6 Hickam Field

The hangar line and apron run on a bearing of about 055. Four double hangars lie between 21.3308, -157.9642 and 21.3352, -157.9570; the two end positions were seen on Sentinel-2 and the middle two are interpolated. The depot hangars are at 21.3404, -157.9530. The great barracks is at 21.3365, -157.9582 (seen on both the map and Sentinel-2). The water tower (52 m, 171 ft) is placed at 21.3392, -157.9584, good to about 100 m.

The 1941 runway layout was not re-checked. The JSON records the triangle of runways on the 1953 sheet with low confidence.

## 3. Honolulu

A low-rise city of about 180,000 in a strip between the mountains and the sea. Nothing was taller than Aloha Tower.

| Place | Position | Notes |
|---|---|---|
| Aloha Tower | 21.3071, -157.8660 | 56 m (184 ft), 1926, cream-white on the day. |
| Honolulu Harbor entrance | 21.2975, -157.8691 | |
| Sand Island | 21.3040, -157.8730 | Much smaller than today; quarantine station at the east end. |
| Kewalo Basin | 21.2932, -157.8572 | Sampan harbor. |
| Railway depot, Iwilei | 21.3155, -157.8655 | Start of the Oahu Railway. |
| Dole pineapple water tank | 21.3154, -157.8710 | 59 m, yellow with a green crown. |
| Iolani Palace | 21.3068, -157.8588 | Territorial capitol. |
| Punchbowl | 21.3131, -157.8470 | Bare crater; no cemetery until 1949. |
| Fort Shafter | 21.3456, -157.8862 | Army headquarters round Palm Circle. |
| Tripler hospital, 1941 | 21.3398, -157.8880 | Wooden wards on the flats below Fort Shafter. |
| Fort DeRussy | 21.2815, -157.8345 | Battery Randolph on the Waikiki shore. |
| Royal Hawaiian Hotel | 21.2774, -157.8292 | Six storeys, pink. |
| Moana Hotel | 21.2765, -157.8265 | White. |
| Diamond Head summit | 21.2599, -157.8118 | 232 m (761 ft). |
| Fort Ruger | 21.2690, -157.7992 | North and east flanks of Diamond Head. |
| John Rodgers Airport | 21.324, -157.913 | Small civil field on Keehi Lagoon. Layout unknown. |
| Salt Lake | 21.3506, -157.9058 | A lake 1.3 km across in 1941. |

**Salt Lake is the one large terrain correction outside the harbor.** The 1953 sheet shows open water from 21.3447 to 21.3565 and -157.9119 to -157.8996. It was filled in the 1960s-70s, so the modern elevation model reads 3.5 m of land there. The polygon is in `areas.salt_lake_1941`.

The built-up polygon (`honolulu_urban_1941`, about 47 sq km) is drawn slightly inside the 1953 tint, because the city grew by roughly 70,000 people between 1940 and 1950.

**Routes to Pearl Harbor.** The two-lane Kamehameha Highway and the narrow-gauge Oahu Railway were the only links. Near the harbor the highway was read from the 1953 sheet: it passes 21.3487, -157.9349, then 21.357, -157.9363, then 21.3684, -157.9375 on its way to Aiea. The railway ran just west of it past the tank farms.

## 4. The rest of Oahu

| Place | Position | Elevation | Notes |
|---|---|---|---|
| Schofield Barracks | 21.4955, -158.0610 | 270 m | Quadrangle barracks on the Leilehua plateau. |
| Wheeler Field hangar line | 21.4813, -158.0471 to 21.4853, -158.0353 | 255 m | Faces south-south-east; grass landing field in 1941. |
| Wahiawa | 21.5020, -158.0240 | 287 m | |
| Kolekole Pass | 21.4747, -158.1155 | about 525 m | See below. |
| Haleiwa | 21.5879, -158.1082 | | |
| Haleiwa landing strip | 21.6018, -158.1028 | 2 m | Unpaved, behind the beach at Puaena Point. Length and bearing estimated. |
| Waialua mill | 21.5745, -158.1265 | | |
| Kahuku Point | 21.7130, -157.9820 | | No airfield until 1942. |
| Kahuku mill | 21.6798, -157.9502 | | Railway terminus. |
| Opana radar site | 21.6856, -158.0092 | 160 m | Elevation model gives 160 m, matching the published 532 ft. |
| Kaneohe air station hangars | 21.4416 to 21.4446, -157.7656 to -157.7722 | 3 m | Five positions on the 1953 sheet; three hangars existed in 1941. |
| Kailua | 21.395, -157.740 | | Beach village. |
| Bellows Field | 21.368, -157.714 | 4 m | One short strip and a tent camp. |
| Waimanalo mill | 21.3472, -157.7173 | | |
| Barbers Point | 21.2960, -158.1060 | | White lighthouse; the air station was a construction site. |
| Ewa mill | 21.3395, -158.0357 | | |
| Ewa Mooring Mast Field | 21.3260, -158.0428 | 12 m | Runway lines on the 1953 sheet are in the JSON. |
| Mount Kaala | 21.5075, -158.1430 | 1,227 m | Highest point of Oahu. |
| Nuuanu Pali | 21.3670, -157.7930 | 362 m | One winding road, no tunnels. |

**The Kolekole Pass myth.** The attackers did not fly through Kolekole Pass. The first wave made landfall near Kahuku Point; the groups bound for Wheeler came south across the central plain and the rest ran down the north-west and west coasts. The picture of aircraft pouring through the notch comes from the 1970 film *Tora! Tora! Tora!*, which was shot there. The pass is real and an Army road built in 1937 crosses it, so it belongs in the terrain, with no aircraft in it. The wave dossiers govern the actual routes.

**Land use.** Rough polygons are in `areas`:

- **Sugar cane** filled the lowlands up to about 200 m: Ewa Plantation on the Ewa plain, Oahu Sugar round Waipahu and on the Waipio peninsula, Honolulu Plantation behind Aiea, Waialua on the north-west plain, Kahuku round the north-east corner, Waimanalo on the windward side.
- **Pineapple** covered the plateau above the cane line round Wahiawa, Kunia, Poamoho and Helemano, and the uplands above Waialua.
- **Kiawe thicket** covered the raised coral of the Ewa plain, Barbers Point and Iroquois Point. The Ewa and Barbers Point airfields were clearings in it.
- **Forest** was confined to the Koolau crest and windward cliffs and the Waianae summits.

The polygons are drawn from the white (cultivated) and green (woodland) tints of the 1950s sheets and from memory of the plantation boundaries. They are good for colouring terrain at a distance and no better.

## 5. What exists today and did not in 1941

Full list with actions in `notIn1941`. The ones that change the picture most:

| Remove | Since | What was there |
|---|---|---|
| Honolulu airport Reef Runway | 1977 | Reef flat and open water. |
| Honolulu airport itself | 1940s on | Small John Rodgers Airport, cane, kiawe. |
| Keehi Lagoon seaplane runways | 1941-44 | Reef flat; dredging had only begun. |
| Arizona, Utah and Oklahoma memorials, Battleship Missouri, visitor centre | 1962-2007 | The ships at their berths; open water. |
| Ford Island Bridge | 1998 | Open water. |
| Dry Docks 3 and 4 | 1942, 1943 | Yard ground; Naval Hospital shore. |
| Makalapa fleet headquarters | 1942 | Open crater being filled. |
| H-1, H-2, H-3, Moanalua Freeway, Pali and Wilson tunnels, rail viaduct | 1950s-2023 | Two-lane roads and a railway. |
| Aloha Stadium | 1975 | Cane. |
| Tripler pink hospital | 1948 | Bare ridge. |
| Punchbowl cemetery | 1949 | Dry grass and kiawe. |
| Salt Lake fill | 1960s-70s | The lake. |
| All high-rises; Ala Moana Center; Magic Island | 1959 on | Low-rise city; open reef. |
| Barbers Point air station, Kapolei, Ko Olina, Campbell industrial park | 1942 on | Kiawe and cane. |
| Mililani, Waipio, Waikele, Pearlridge, Ewa Beach suburbs | 1960s on | Cane and pineapple. |
| Kahuku airfield, Turtle Bay, wind farms | 1942 on | Dunes, pasture, cane. |
| Wheeler paved runway, Bellows crossed runways, Kaneohe runway extension | wartime | Grass field; one short strip. |

## 6. Building character and colour

All colour values in `character.colors` are my estimates of typical tones. None was measured from period colour film.

- **Hickam.** Reinforced concrete, flat roofs, cream to warm white. Not yet camouflaged.
- **Schofield and Wheeler.** Cream concrete quadrangle barracks with arcaded verandas; light grey steel hangars; eucalyptus and Norfolk pine avenues.
- **Navy Yard.** Buff and grey shops with saw-tooth roofs, dark grey cranes, rail tracks.
- **Ford Island.** Pale grey to cream hangars with blue-green glass.
- **Fuel tanks.** Camouflage greens, browns and greys (section 2.4).
- **Warehouses, pier sheds and sugar mills.** Corrugated iron, bare silver-grey, rust-streaked or red-oxide; tall mill stacks.
- **Plantation camps and country towns.** Board-and-batten cottages on posts with iron roofs; wooden false-front stores.
- **Roads.** Asphalt or concrete on the main highways; red dirt on the plateau and in the cane; white crushed coral on the Ewa plain and the bases.
- **Ground.** Brick-red soil on the plateau and the slopes; pale coral on the south coast.
- **Cane** is dense grass 2-4 m tall in large blocks. **Pineapple** is knee-high grey-green rows on red soil. **Kiawe** is feathery grey-green thorn 4-8 m tall.
- **Water.** Murky green-brown inside the lochs; deep blue outside; turquoise over the reef flat.

## 7. Uncertainties and conflicts

1. **Nothing was verified online.** Every remembered date, count and dimension should be treated as needing a check before it is quoted in narration.
2. **Battleship Row axis.** The brief gives 045/225. Surviving quay pairs measure 051/231. I used the measurement.
3. **Arizona and her quays.** Only one F-7 quay separates from the Memorial on 10 m imagery. The second is inferred 80 m along the 051 line.
4. **F-5.** Missouri's pier hides the original quays. The midpoint is derived from the Missouri anchor.
5. **F-9 and F-1** were not seen and are placed by berth spacing.
6. **Navy Yard berth numbers** are remembered, not checked (section 2.3).
7. **Repair Basin piers** are the 1953 layout. Two narrow piers may be wartime.
8. **Hammerhead crane, signal tower, YFD-2, coal docks, Marine Barracks, administration building, Fleet headquarters building, escape tower** are placed from memory within 100-300 m.
9. **Tank counts** (16 and 10) rest on one remembered photograph caption. Other accounts give different totals for the whole fuel system.
10. **Loch names.** Quarry Loch and Merry Loch may be transposed.
11. **Net position** is a guess along a known stretch of channel.
12. **Pan American base.** I have placed it on the East Loch shore of the Pearl City peninsula near the tip. It may have been on the Middle Loch shore. Low confidence either way.
13. **Ford Island south tip.** Hangar 6, Hangar 38 and the ramps are estimates. Whether Hangars 6 and 38 stand today was not checked, so their `existsToday` flags are guesses.
14. **Ford Island runway in 1941** may have been shorter than the 1953 mat.
15. **Hickam runways, John Rodgers Airport, Ewa runways, Bellows strip, Haleiwa strip.** Sites are measured; 1941 runway lengths and bearings are not established.
16. **Kaneohe hangars.** Five positions are measured; which three existed in 1941 is not established.
17. **Old Tripler.** I take the large complex on the 1953 sheet below Fort Shafter to be the 1941 hospital. Medium confidence.
18. **Land-use polygons and coastal roads** are rough. Road paths away from the measured stretches were snapped inland by script and can be 100-400 m off.
19. **Sand Island's 1941 shoreline** was not drawn. Only its position and character are given.
20. **Modern shoreline is used throughout** except where corrected. Small differences from 1941 remain round the Navy Yard, Kuahua, the Halawa shore and Bishop Point.

## 8. Sources

Measured directly in this session:

- USGS Historical Topographic Map Collection, Oahu 1:24,000 quadrangles surveyed 1952-54. https://ngmdb.usgs.gov/topoview/
- USGS 3D Elevation Program elevation model of Oahu. https://www.usgs.gov/3d-elevation-program
- Copernicus Sentinel-2 imagery. https://dataspace.copernicus.eu/
- Project file `tools/geo/hist1941.py` (Reef Runway and dry dock geometry).

Drawn on from memory; URLs given so they can be checked, none fetched:

- Naval History and Heritage Command, Pearl Harbor attack photograph collection, including aerial 80-G-451125 of 13 October 1941. https://www.history.navy.mil/our-collections/photography/wars-and-events/world-war-ii/pearl-harbor-raid.html
- National Park Service, Pearl Harbor National Memorial. https://www.nps.gov/perl/index.htm
- Hawaii Department of Transportation, Hawaii Aviation history pages. https://aviation.hawaii.gov/
- Joint Congressional Committee, *Pearl Harbor Attack* hearings (1946). https://www.ibiblio.org/pha/congress/
- US Army Center of Military History, *Guarding the United States and Its Outposts*, chapter 7. https://history.army.mil/books/wwii/Guard-US/ch7.htm
- Leatrice R. Arakaki and John R. Kuborn, *7 December 1941: The Air Force Story* (1991).
- Robert J. Cressman and J. Michael Wenger, *Infamous Day: Marines at Pearl Harbor* (1992).
- Gordon W. Prange, *At Dawn We Slept* (1981); Walter Lord, *Day of Infamy* (1957); Alan D. Zimm, *Attack on Pearl Harbor: Strategy, Combat, Myths, Deceptions* (2011).
- Wikipedia articles on Ford Island, Pearl Harbor Naval Shipyard, Hickam Field, Wheeler Army Airfield, Kolekole Pass, Opana Radar Site, Aloha Tower, the Oahu Railway and Land Company, and Salt Lake. https://en.wikipedia.org/wiki/Ford_Island
