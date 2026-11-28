# What it looked like — research dossier

Pearl Harbor, 7 December 1941: light, weather, sea, smoke, paint, markings, uniforms and sound. Companion to `environment.json` (same directory), which holds the same findings in machine-readable form with fuller tables.

**Conventions.** Times are Hawaii local time (HST, then UTC−10:30) on 7 December 1941 unless a date is given. Tokyo = HST + 19 h 30 m. Azimuths and bearings are degrees true, clockwise from north. Wind is given as the direction it blows *from*; smoke drift as the direction it moves *toward*. Metres, knots, °C; feet are quoted where the source used them. Hex values are sRGB approximations for diffuse colour.

**How far to trust this.** The web-search allowance for this run was already used up when this topic started, so no search succeeded, and direct page fetches are blocked (ibiblio.org and wikipedia.org failed to resolve). Nothing here was re-checked online in this session. Three kinds of content follow, and each table says which is which:

- **Computed** — the astronomy (PyEphem 4.2.1, re-verified row by row after writing) and the tide (a harmonic hindcast from tidal constants I recalled from memory). Astronomy is high confidence. The tide is low confidence.
- **Recalled** — facts from the standard literature (Fuchida, Prange, Lord, Zimm, NHHC photo captions, the camouflage and markings references). Quotations are from memory of the published text and must be checked before being shown on screen as verbatim.
- **Estimate** — my own figure where no source gives one (cloud tops, plume heights, burst sizes, most hex values). These exist so the renderer has a number; they are not history.

---

## 1. Astronomy (computed)

Site: USS Arizona Memorial, 21.3649, −157.9500. Central Honolulu differs by under 30 seconds.

| Event | HST | Note |
|---|---|---|
| Moonrise (6 Dec) | 20:05 | |
| Moon transit | 02:46 | 85.7° up, nearly overhead |
| Astronomical twilight begins | 05:08 | sun −18° |
| Nautical twilight begins | 05:35 | sun −12° |
| Civil twilight begins | 06:03 | sun −6° |
| **Sunrise** | **06:27** (06:26:56) | azimuth 114.0°; Honolulu 06:26:27, matching the 06:26 of the standard accounts |
| First direct sun on Ford Island | about 06:35–06:40 | **estimate**: the sun rose behind the south-eastern Koolau ridges, a terrain horizon of roughly 1.0–1.5° |
| Moonset | 09:25 | azimuth 288° |
| Solar noon | 11:53 | sun 46.0° up |
| Sunset | 17:20 | azimuth 245.9° |
| Civil / nautical / astronomical twilight ends | 17:44 / 18:12 / 18:39 | |

Sun declination −22.6°. Local time was UTC−10:30, so these clock times run 30 minutes behind a modern UTC−10 almanac for the same instant.

### Sun position at Pearl Harbor

| HST | Azimuth | Elevation | What was happening |
|---|---|---|---|
| 06:00 | 111.7° | −6.6° | First wave begins launching, about 230 nmi north |
| 06:30 | 114.3° | +0.3° | Three minutes after sunrise |
| 06:45 | 115.7° | 3.2° | Ward fires on the midget submarine |
| 07:00 | 117.2° | 6.2° | |
| 07:40 | 121.7° | 14.3° | First wave off Kahuku Point |
| 07:49 | 122.8° | 16.0° | "To-To-To" |
| **07:55** | **123.6°** | **17.2°** | Attack begins. Shadows 3.2 × object height, toward 303.6° |
| 08:10 | 125.6° | 20.1° | Arizona explodes (08:06–08:10) |
| 08:54 | 132.5° | 28.0° | Second wave attacks |
| 09:00 | 133.6° | 29.0° | |
| 09:30 | 139.4° | 33.8° | Shaw explodes |
| 09:45 | 142.7° | 36.0° | Attack over the harbor ends |
| 10:30 | 154.0° | 41.5° | |

The JSON carries the full table at 10-minute steps from 05:00 to 11:00, with apparent and geometric elevation. Elevation is the apparent elevation of the sun's centre.

At 07:55 the sun bore 124°. Torpedo aircraft running in across Southeast Loch toward Battleship Row were heading about north-west, so the low sun was almost directly behind them and in the eyes of gunners looking down the loch.

### Moon

Waning gibbous, **87% illuminated**, 18.7 days old, 3.8 days past full (full moon 3 December 10:21 HST). The Japanese planners' own figure of "moon age 19" for 8 December Tokyo time agrees (recalled).

| HST | Pearl Harbor az / el | Launch point az / el |
|---|---|---|
| 03:30 | 249° / 79° | 230° / 77° |
| 05:00 | 268° / 59° | 260° / 58° |
| 06:00 | 273° / 45° | 268° / 45° |
| 07:00 | 277° / 31° | 274° / 32° |
| 07:55 | 281° / 19° | — |
| 09:00 | 286° / 5° | — |

A bright moon stood high in the west through the pre-dawn hours. It lit the Condor's 03:42 periscope sighting. During the attack it was a pale daytime moon low in the west-north-west over the Waianae range, and it set in the middle of the second wave. Seen looking west, the lit limb is the upper-left one, about 30–35° left of straight up; the thin unlit edge is at the lower right.

### At the launch point

Computed for 26.0 N, 158.0 W. This is a round figure used only for the sky; take the plotted position from the fleet-track dataset. The result moves about one minute per half-degree of latitude.

| Event | HST |
|---|---|
| Nautical twilight begins | 05:43 |
| First aircraft rolls | 06:00 — sun 8.3° below the horizon |
| Civil twilight begins | 06:11 |
| Sea-level sunrise | 06:36 |
| Sunrise as seen from 3,000 m over a cloud deck at 2,000 m | about 06:28–06:32 |
| Second wave begins launching | 07:15 — sun 7° up |

So the first wave left the decks in nautical twilight: a visible horizon, a glow in the east-south-east, and moonlight from the west where the cloud let it through. The last aircraft took off in early dawn. The sunrise Fuchida described breaking over the cloud layer came some ten to fifteen minutes after the formation set course.

---

## 2. Weather

### Over Oahu

A fine trade-wind morning: cumulus banked on the mountains, mostly clear over the Pearl Harbor basin at 07:55, excellent visibility, a light north-easterly breeze, no rain.

The one numerical weather statement in the standard literature is the Honolulu radio report Fuchida says he heard while homing on KGMB (recalled from his 1952 *Proceedings* article):

> "averaging partly cloudy, with clouds mostly over the mountains. Cloud base at 3,500 feet. Visibility good. Wind north, 10 knots."

It is one man's post-war recollection, but it fits the photographs. It also explains his decision to abandon the planned approach over the eastern mountains and come in around the west side.

| Area | Cloud | Base | Tops | Cover | Confidence | Basis |
|---|---|---|---|---|---|---|
| Koolau range | cumulus and stratocumulus banked on the windward ridge | 800 m | 2,100 m | 0.7 | medium | Fuchida; base at the crest and tops are estimates |
| Waianae range | cumulus, cap cloud on Mt Kaala | 1,000 m | 2,000 m | 0.5 | low | estimate |
| North shore, Kahuku | broken | 1,000 m | 2,000 m | 0.7 | medium | Fuchida found the coast through a break, seeing the surf line |
| Central plateau, Wheeler | scattered | 1,070 m | 1,800 m | 0.3 | low | estimate; Japanese photos show clear air |
| Pearl Harbor, 07:55 | scattered fair-weather cumulus | 1,070 m (3,500 ft) | 1,800 m | 0.25 | medium | radio report; one of Fuchida's own bombing runs was spoiled by a drifting cloud |
| Pearl Harbor, 08:54–09:45 | scattered to broken, plus the smoke pall | 1,070 m | 2,000 m | 0.5 | low | second-wave crews reported cloud and smoke hiding targets; the fraction is an estimate |
| Kaneohe, windward coast | broken | 900 m | 2,000 m | 0.6 | low | estimate |
| Honolulu, Hickam | few to scattered | 1,070 m | 1,800 m | 0.2 | low | estimate |
| Ocean north of Oahu | dense cumulus/stratocumulus layer | 1,200 m | 2,000 m | 0.8 | medium | Fuchida flew over thick cloud at 2,000 m, cruising at 3,000 m |

**Wind: from about 040° at 10 knots** (range 000–060°, 5–15 kn). Medium confidence. This is a compromise between two pieces of evidence that disagree — see section 7.

**Winds aloft** were not found in any source. The JSON carries a plain trade-wind profile (045°/15 kn at 1,000 m, 050°/15 kn at 2,000 m, 040°/12 kn at 3,000 m) at low confidence.

**Visibility:** reported only as "good". I use 40 km. Japanese crews saw the ships at their berths from the north-west coast, more than 30 km away.

**Temperature:** about 23 °C at 08:00, rising to 26–27 °C by late morning. This is a climatological estimate; I did not find the station record for the day.

**Sea around Oahu (estimate):** slight, 0.5–1 m, off the south shore and harbor entrance; 1.5–2.5 m with a white surf line on the north shore reefs.

### At the launch point

Firm, qualitatively: the sea was rough enough that a peacetime launch would have been postponed. The decks were pitching, the carriers rolled to something like 10–15°, spray came over the forward flight decks, and aircraft were released at the top of the pitch. The carriers turned to port onto an easterly heading and worked up to 24 knots into the wind, which puts the wind in the east to north-east.

| Item | Value | Confidence |
|---|---|---|
| Wind | from about 075°, about 20 kn (range 045–090°, 15–25 kn) | low |
| Sea | rough, about Douglas 5, on a long heavy swell | medium (qualitative) |
| Swell height | about 3.5 m | low — estimate |
| Cloud | broken to overcast, base about 1,200 m, tops 2,000 m, cover 0.7 | low |
| Air temperature | about 21 °C | low — estimate |

I recall figures of about 10–13 m/s for the wind in Japanese accounts but could not confirm them.

### Harbor water and tide

Depth about 12 m (40 ft) at the Battleship Row quays and 13.7 m (45 ft) in the dredged channels, over soft mud — the well-known figures behind the shallow-water torpedo problem. The water was sheltered and nearly flat, turbid grey-green (`#4A5F58`, estimate), turning brown where torpedoes and bombs stirred the bottom.

**Tide: ebbing throughout the attack** (low confidence).

| HST | Height above MLLW |
|---|---|
| 05:45 | 0.63 m — high water |
| 07:00 | 0.59 m |
| 08:00 | 0.51 m |
| 09:00 | 0.39 m |
| 10:00 | 0.27 m |
| 13:20 | 0.06 m — low water |

This is an eight-constituent harmonic hindcast for Honolulu that I computed from constants recalled from memory, not taken from NOAA. The same code reproduces remembered modern king-tide predictions for Honolulu to within about 30 minutes and 0.1 ft, which is the only reason it is offered. Expect errors of 40 minutes and 0.1 m, and check it against NOAA station 1612340 before quoting it. The total fall during the attack is about 0.25 m, which is invisible at harbor scale.

What matters visually is direction. The falling tide and the breeze both pushed floating oil south-west along the Ford Island shore, and that matches the record: burning oil engulfed the sterns of West Virginia and Tennessee and reached California about 10:00.

---

## 3. Smoke, anti-aircraft bursts and oil

### Smoke drift

**Toward about 225° (south-west), range 205–250°.** Medium confidence, recalled from the photographic record rather than re-examined:

1. Views from the Pearl City side show the Battleship Row column leaning to the right, toward the south-west.
2. Arizona's smoke rolled down the row over Tennessee, West Virginia and Maryland and across the southern end of Ford Island, hampering later bombing runs.
3. Burning oil travelled the same way and forced California's crew over the side at 10:02.

Oil-fire columns rose almost vertically for the first few hundred metres in the light wind, then leaned and sheared downwind, merging into one pall over the channel, the south end of Ford Island, the Navy Yard and on toward Ewa. Gasoline fires on the airfields made lower, faster-spreading smoke that lay across the hangar lines.

### Heights

| Source | Top | Confidence | Basis |
|---|---|---|---|
| Arizona fireball | 150 m | medium | Lord: fire and smoke "mushroomed 500 feet into the air" (recalled) |
| Arizona, dark red smoke in the first seconds | 300 m | low | Fuchida in *Proceedings*: "rose to 1,000 feet"; other printings say 1,000 metres |
| Arizona and West Virginia oil-fire column | about 2,000 m | low | estimate: large oil fire under an inversion near 2,000 m; Japanese crews at 3,000 m looked down on it |
| Shaw fireball and debris arcs | about 250 m | low | estimate from the photograph |
| Torpedo-hit water column | about 80 m | low | estimate from the Japanese photograph, about twice cage-mast height |
| 800 kg near-miss splash | about 50 m | low | estimate |
| Airfield fires | about 800 m | low | estimate |

### Colours

| What | Hex | Note |
|---|---|---|
| Fuel-oil fire | `#0F0F10` | dense, opaque, roiling black; orange-red flame at the base |
| Arizona blast, first seconds | `#7A2A1C` | orange-red fireball, then dark red-brown, then black |
| Flame | `#F26A1B` | largely masked by smoke |
| Shaw explosion | `#FFC94A` | yellow-white core, white-hot fragments trailing long smoke arcs |
| Burning aircraft and hangars | `#1C1B1A` | black, with grey-white where magnesium and aluminium burned |
| Spray and steam | `#E9ECEC` | dirty brown at the base in the shallow harbor |
| Thinned pall downwind | `#6B6259` | brown-grey haze |

### Anti-aircraft bursts

Navy 5-inch time-fuzed shells burst as **black puffs** (`#161616`), about 12 m across at first, spreading to about 30 m and lasting about a minute; 3-inch bursts were smaller. Machine guns and the 1.1-inch quads showed as red-orange tracer with no air bursts. Sizes and lifetimes are estimates.

There was almost no fire for the first two to five minutes. Machine guns opened first, 5-inch within about five minutes, and the fire was heavy by 08:10–08:20. By the second wave, photographs show the whole sky over the harbor pockmarked with well over a hundred black puffs at once, drifting slowly south-west and thinning into a grey layer. Fuchida described dark grey bursts until the sky was clouded with near misses.

About 40 explosions in Honolulu were Navy 5-inch shells that came down unexploded in the air; many of the 68 civilian deaths came from them.

### Oil on the water

Thick black-brown bunker fuel (`#16110D`) from Arizona, West Virginia, Oklahoma, California, Utah and Nevada, with a rainbow sheen at the edges. It burned around Arizona, between and astern of West Virginia and Tennessee, along the Ford Island shore, in a patch that drifted down on California at about 10:00, and in Drydock No. 1 around Cassin and Downes. Men came out of the water coated black.

---

## 4. Paint and markings

All hex values are approximations from published colour matches and descriptions, good to perhaps ±8% in lightness.

### US Navy ships

| Scheme | Hex | Applies to | Confidence |
|---|---|---|---|
| **Measure 1**, Dark Gray 5-D: hull and all vertical surfaces up to funnel-top level | `#45474A` | The Pacific Fleet standard through 1941: the battleships (see below for the two exceptions), cruisers, destroyers, auxiliaries | medium |
| Measure 1, Light Gray 5-L: masts and tops above funnel-top level | `#A9AEAF` | The same ships. Light tops are plain in the photographs of West Virginia, Tennessee and Phoenix | medium |
| **Sea Blue 5-S** in place of 5-D (Measure 11, or a Measure 1 pattern repainted with 5-S) | `#566173` | Arizona (**disputed**), West Virginia (recalled) | low |
| Hospital ship: white, green hull band, red crosses | `#F2F1EA` / `#2E7D4F` / `#B5231F` | Solace | medium |
| Submarines: black | `#1B1C1E` | Narwhal, Dolphin, Cachalot, Tautog | medium |
| Underwater hull: red-brown anti-fouling, black boot-topping | `#7A2E26` / `#111111` | all — and it shows on the capsized Oklahoma and Utah | medium |

**The Arizona question.** The traditional reconstruction, and most older models, show Measure 1 in 5-D Dark Gray. Later research by modeller-historians argues she was repainted in 5-S Sea Blue, with 5-L tops, around her October–November 1941 dry-docking, when 5-D was no longer being issued; the case rests on survivor testimony and paint evidence. I recall that research favouring 5-S but could not re-read it in this session. Black-and-white photographs cannot tell the two colours apart. The JSON sets Arizona to 5-S at **low** confidence and gives the 5-D value as a one-line alternative.

**Markings.** Destroyers and smaller ships carried small plain white bow numbers (Shaw 373, Cassin 372, Downes 375, Ward 139); battleships and cruisers carried none. Stern names were painted over. The ensign had 48 stars. The blue-and-white PREP flag went up at 07:55, and most ships hoisted their colors under fire at 08:00. White canvas awnings were spread over the quarterdecks of the big ships for Sunday.

### US decks and turret tops

| Surface | Hex | Confidence | Note |
|---|---|---|---|
| Battleship and cruiser weather decks: unpainted teak | `#BBAA88` | medium | Japanese vertical photographs show light decks; Deck Blue went on after the attack |
| Steel decks, gun platforms, destroyer decks: dark grey | `#4B4E51` | medium | |
| Deck Blue 20-B | `#3E4656` | low | only on ships already repainted to Measure 11 |
| Utah's decks: bare 6 × 12 inch timbers | `#A8946E` | medium | laid against practice bombs; she looked flat-topped from the air |
| Canvas awnings and covers | `#E6E3D8` | medium | |

Turret tops were painted to identify ships to their own spotting aircraft.

| Division | Ships | Colour | Confidence |
|---|---|---|---|
| BatDiv 1 | Arizona, Nevada, Oklahoma | red `#8E1F1B` | Arizona medium-low; the other two low |
| BatDiv 2 | Tennessee, California, Pennsylvania | white `#D8D8D2` | low — unverified |
| BatDiv 4 | West Virginia, Maryland | black or dark blue `#2A2D33` | low — unverified |

Only Arizona's red is reasonably supported. The division scheme comes from modelling references that tie the colours to the old observation-squadron colours. The safe fallback is Arizona red and every other battleship in dark deck grey.

### Japanese ships

| Item | Hex | Confidence | Note |
|---|---|---|---|
| Hull and upperworks: warship grey | `#5D6468` | medium | medium neutral grey with a faint blue cast |
| Arsenal variants | Kure `#5D6468`, Sasebo `#6A7377`, Yokosuka `#565D64`, Maizuru `#737A77` | low | which arsenal last painted each ship was not established |
| Carrier flight decks: unpainted wood planking, fore and aft | `#A8987A` | medium | darker when wet, as at the launch |
| Flight-deck markings: white centre and edge lines, a fan of white lines round the bow steam vent, **red and white stripes on the stern round-down** | `#EDEBE2` / `#A8271E` | medium | |
| Flight-deck kana, port quarter aft | Akagi ア, Kaga カ, Soryu サ, Hiryu ヒ, Shokaku シ, Zuikaku ス | low | documented for 1942; not confirmed for December 1941 |
| Large hinomaru on the flight deck | — | medium | **not present**; added for Midway |
| Cruiser and destroyer decks: red-brown linoleum with brass strips | `#7A4A32` / `#B08D3C` | medium | Tone, Chikuma, Abukuma, destroyers |
| Battleship decks: wood | `#B5A483` | medium | Hiei, Kirishima |
| Underwater hull | `#6E2F27` | medium | |
| Bow crest: gold chrysanthemum | `#C9A227` | medium | battleships, carriers, cruisers; not destroyers |

Peacetime hull-side names and bow numbers on destroyers were painted out. Akagi's island was hung with rolled mattresses as splinter protection, and she hoisted a Z flag before the launch. Deck crews wore light work uniforms, mostly white, and waved their caps as each aircraft rolled.

### Japanese aircraft

| Type | Upper | Lower | Cowl | Confidence | Note |
|---|---|---|---|---|---|
| A6M2 Zero | `#9C987C` | same | `#17191E` | medium | olive-tinged grey-green ("ame-iro"), semi-gloss, same above and below; blue-black cowl; chalks toward `#B4B3A6` |
| D3A1 "Val" | `#A3A28D` | same | `#141414` | medium | light grey-green; black cowl carried back as an anti-glare panel |
| B5N2 "Kate" | `#2F3F33`, some with red-brown `#6B4A32` | bare metal `#B5B8BA` or grey `#A3A28D` | `#141414` | low | fleet-applied dark green over bare metal, often rough and chipping; varied by carrier |
| E13A1 floatplane | `#A3A28D` | same | `#141414` | low | assumed |

Hinomaru (`#A8271E`) in six positions, with no white border on the grey aircraft. Propellers were bare polished metal with dark backs and thin red tip stripes; the Zero's spinner was bare metal. First-wave Zeros carried a grey 330-litre drop tank. The yellow wing leading-edge strip was **not** yet in use.

**Tail codes.** Division letter, ship numeral, then a three-digit number: 1xx fighters, 2xx dive bombers, 3xx attack bombers. Coloured bands round the rear fuselage, aft of the hinomaru, repeat the ship.

| Carrier | Prefix | Fuselage bands |
|---|---|---|
| Akagi | AI | 1 red |
| Kaga | AII | 2 red |
| Soryu | BI | 1 blue (`#2B4E9B`) |
| Hiryu | BII | 2 blue |
| Shokaku | EI | 1 white, thin red edging on grey aircraft |
| Zuikaku | EII | 2 white, thin red edging on grey aircraft |

Commonly cited individual aircraft: AI-301 (Fuchida), AI-311 (Murata), AI-155 (Itaya), AI-154 (Hirano, crashed at Fort Kamehameha), AII-356 (Kaga B5N2 recovered from the harbor), BI-151 (Iida, crashed at Kaneohe), BII-120 (Nishikaichi, Niihau), EI-238 (Shokaku D3A1 in the well-known photograph). The system is medium confidence and matches the wreck photographs.

Command stripes on the fin: three for a group leader, two for a division leader, one for a section leader. Their colour is in conflict between references (section 7). Fuchida's AI-301 is traditionally shown with a red tail and three yellow stripes, which is plausible but not proven.

### US aircraft

| Type | Scheme | Upper / lower | Confidence |
|---|---|---|---|
| P-40B/C, P-36A | Dark Olive Drab 41 over Neutral Gray 43 | `#4D4B36` / `#6E7479` | medium |
| B-17E (arriving) | factory Olive Drab over Neutral Gray | same | high |
| B-17C/D | Olive Drab over Neutral Gray; some possibly still bare metal `#C3C6C8` | same | **low** |
| B-18, A-20A | Olive Drab over Neutral Gray | same | medium |
| PBY-5, SBD-2/3, F4F-3 | Blue Gray over Light Gray | `#5D7183` / `#B4B6AC` | medium |
| OS2U, SOC on catapults | Blue Gray over Light Gray, or still overall Light Gray | same | low |
| JRS-1, J2F utility aircraft | pre-war aluminium with coloured tails | `#C3C6C8` | low |

The national insignia for both services was a white star on a dark blue disc with a **red centre disc** (blue `#1B2845`, red `#A7261F`). Camouflaged Army aircraft carried it in four places — upper left wing, lower right wing, both fuselage sides — with "U.S. ARMY" under the wings and **no rudder stripes**. Navy aircraft carried small white squadron codes (6-S-4, 14-P-1) and also had no rudder stripes; those came in January 1942.

The B-17Ds reached Hawaii in May 1941 in bare metal and were camouflaged during the year. I could not establish how many, if any, were still bare on 7 December.

### Ordnance

| Weapon | Size | Appearance | Confidence |
|---|---|---|---|
| Type 91 Mod 2 torpedo | 5.47 m × 0.45 m, 838 kg, 205 kg warhead, 42 kn | steel-grey body, near-black warhead, pale wooden breakaway plates on the tail fins, small anti-roll flippers; leaves a white bubble wake | medium (dimensions), low (colours) |
| Type 99 No. 80 Mk 5 armour-piercing bomb | 2.43 m × 0.41 m, 797 kg | a 40 cm shell machined into a bomb; long, pointed, grey | medium |
| Type 99 No. 25 ordinary bomb | 1.73 m × 0.30 m, 250 kg | grey, streamlined | low |
| Type 98 No. 25 land bomb | 1.82 m × 0.30 m, 242 kg | grey, blunt nose | low |
| Type 97 No. 6 land bomb | 1.0 m × 0.20 m, 60 kg | small, grey | low |

Japanese naval bombs carried narrow coloured identification bands. I could not confirm the colours per type and left them out.

### Uniforms

- **US Navy enlisted:** undress whites, or blue chambray shirt and dark dungarees; very many in white shorts and undershirts, straight from their bunks.
- **US Navy officers:** khaki working uniform or tropical whites.
- **Bands and colour guards at 08:00:** whites for bandsmen, khaki for Marines.
- **Marines and soldiers:** cotton khaki, with the flat M1917A1 steel helmet once issued. The M1 helmet had not reached Hawaii in quantity.
- **Survivors from the water:** black with fuel oil.
- **Japanese aircrew:** dark brown one-piece flying suit, fur-lined leather helmet, olive-khaki kapok life jacket, white scarf, often a white hachimaki. Fuchida and Murata wore red shirts underneath.

---

## 5. Sound

The JSON holds 35 timed entries. The ones that most shape a soundtrack:

| HST | Place | What was heard | Confidence |
|---|---|---|---|
| 06:00 | Carriers | A green lamp swung in a circle; engines at full power; banzai shouts; an aircraft off each deck every few seconds for fifteen minutes | medium |
| 06:45 | Harbor entrance | Ward's two 4-inch shots, then four depth charges | high |
| 07:00 | KGMB | Light music and Hawaiian songs; on all night as a beacon for the B-17s, and used by Fuchida the same way | medium |
| 07:49 | Radio | Morse: the kana TO repeated (·· — ··) | high |
| 07:53 | Radio | Morse: TO RA, TO RA, TO RA (·· — ·· , ···) | high |
| 07:55 | Pearl Harbor | Sunday quiet, church bells across the water, bugles sounding first call to colors; then engines very low and close | medium |
| 07:55 | Ford Island | Dive bombers pulling out with a rising engine howl — no sirens — then bombs on the seaplane ramp | high |
| 07:56 | Battleship Row | Muffled underwater thuds that lift the ships, each followed by a falling column of water; rear gunners strafing as they pass | high |
| 07:58 | Radio | "AIR RAID, PEARL HARBOR. THIS IS NOT DRILL." | high |
| 08:00 | Nevada | The band plays the national anthem through a strafing run, then runs for battle stations | medium |
| 08:04 | KGMB | Music interrupted: all service personnel report for duty | medium |
| 08:06 | Battleship Row | Arizona: by most accounts less a bang than a huge "whoom" and a pressure wave, then debris raining down | medium |
| 08:40 | KGMB | Webley Edwards: this is no exercise; "the real McCoy" | medium |
| 08:54 | Harbor | Second wave; anti-aircraft fire at its heaviest, an unbroken wall of sound | medium |
| 09:30 | YFD-2 | Shaw's magazine: one enormous flat explosion | medium |
| 11:42 | Radio | Honolulu stations go silent on Army orders | medium |

Engines: all three Japanese types had 14-cylinder radials (Sakae 12 in the Zero, Sakae 11 in the B5N2, Kinsei 43/44 in the D3A1) — a deep, slightly uneven drone. The P-40's Allison V-12 was a smoother, higher whine. Guns: 5-inch anti-aircraft guns gave hard, ear-splitting cracks; the 1.1-inch quad a steady pom-pom-pom; the Zero's 20 mm cannon a slow heavy thump.

---

## 6. Lighting guidance (estimate)

Derived from the computed sun elevation and generic clear-sky values. The colours are rendering suggestions, not observations.

| HST | Sun | Light | Note |
|---|---|---|---|
| 05:35 | −12° | moonlight only | cool key light from the west, 51° up |
| 06:03 | −6° | orange band in the east-south-east | ships are silhouettes |
| 06:27 | 0° | `#FF8A3C` | Ford Island still in mountain shadow for 8–13 minutes |
| 07:00 | 6° | `#FFB66E` | very long shadows |
| 07:55 | 17° | `#FFDDB0` | low golden sun; shadows 3.2 × height toward west-north-west |
| 09:00 | 29° | `#FFEFD6` | the pall now shades the Navy Yard and the south end of Ford Island |
| 10:30 | 42° | `#FFF6E6` | full morning light above the smoke, brown twilight under it |

The JSON also carries a small landscape palette (cane fields, red soil, concrete, fuel tanks).

---

## 7. Uncertainties and conflicts

1. **No online verification.** No search or fetch succeeded for this topic. Only the astronomy and the tide were computed. Everything else is recalled or estimated, and is graded accordingly.
2. **Wind direction over Oahu.** The radio report quoted by Fuchida says north. The smoke and the drifting oil went south-west, which needs a north-easterly. I chose 040° as the value that satisfies both, with smoke toward 225°. If the photographs are re-examined and show a more southerly drift, move both together.
3. **USS Arizona's colour.** 5-D Dark Gray (traditional) against 5-S Sea Blue (later research). Default is 5-S at low confidence. This is the single most visible paint decision in the scene and deserves a proper check.
4. **Which other ships wore 5-S.** West Virginia is recalled as 5-S; some writers add Nevada or Maryland. Not verified.
5. **Turret-top colours.** Only Arizona's red is reasonably supported.
6. **Height of the Arizona column.** Fuchida gives 1,000 feet in one printing and 1,000 metres in another; Lord gives a 500-foot fireball.
7. **Time of the Arizona explosion.** 08:06 (National Park Service) against 08:10 (older accounts).
8. **Start of the Wheeler attack.** 07:51 in Japanese-derived accounts, 08:02 in US Army accounts. The event timeline should rule.
9. **Launch-point numbers.** Wind speed, swell height and cloud base are estimates around firm evidence of a rough sea and an easterly wind.
10. **Tide.** The direction (ebbing) is more trustworthy than the heights.
11. **Temperature and winds aloft.** No observation found; both are estimates.
12. **B-17C and B-17D finish.** Olive drab or bare metal on the day was not established.
13. **Japanese command-stripe colours.** Older references show yellow on every carrier. Later reconstructions give the carrier's own band colour on grey aircraft and yellow or white on dark green tails. Unresolved.
14. **B5N2 camouflage by carrier.** The green-and-brown patterns for Soryu and Hiryu and the patchy green of Shokaku and Zuikaku are reconstructions.
15. **Flight-deck kana.** Documented for 1942; not confirmed for the Hawaii operation.
16. **Every hex value** is an approximation.
17. **Plume, splash and burst dimensions** are my estimates from photographs I could not re-open.

Network note: `www.ibiblio.org` and `en.wikipedia.org` would need to be allowed in this session's network settings before the recalled items can be checked by direct fetch.

---

## 8. Sources

None of the web sources below was opened in this session. URLs are given so the items can be checked.

**Computed**
- PyEphem 4.2.1 — https://rhodesmill.org/pyephem/
- For independent checking: US Naval Observatory, Complete Sun and Moon Data for One Day — https://aa.usno.navy.mil/data/RS_OneDay
- For checking the tide: NOAA Tides and Currents, station 1612340 Honolulu — https://tidesandcurrents.noaa.gov/stationhome.html?id=1612340

**Recalled — primary and official**
- Mitsuo Fuchida, "I Led the Air Attack on Pearl Harbor", *US Naval Institute Proceedings*, September 1952 — https://www.usni.org/magazines/proceedings/1952/september/i-led-air-attack-pearl-harbor
- Naval History and Heritage Command, Pearl Harbor Raid photograph collection and captions — https://www.history.navy.mil/our-collections/photography/wars-and-events/world-war-ii/pearl-harbor-raid.html
- Naval History and Heritage Command, ship action reports — https://www.history.navy.mil/research/archives/digital-exhibits-highlights/action-reports/wwii-pearl-harbor-attack.html
- National Park Service, Pearl Harbor National Memorial — https://www.nps.gov/perl/index.htm
- Joint Congressional Committee, *Pearl Harbor Attack* hearings and report (1946) — https://www.ibiblio.org/pha/
- HyperWar, Pearl Harbor documents — https://www.ibiblio.org/hyperwar/
- Bureau of Ships, SHIPS-2 *Ship Camouflage Instructions* (January 1941; Revision 1, September 1941), and Snyder and Short paint-chip research — http://www.shipcamouflage.com/
- US War Department TM 9-1985-4, *Japanese Explosive Ordnance* (1953)

**Recalled — secondary**
- Walter Lord, *Day of Infamy* (1957)
- Gordon W. Prange, Donald Goldstein and Katherine Dillon, *At Dawn We Slept* (1981)
- Alan D. Zimm, *Attack on Pearl Harbor: Strategy, Combat, Myths, Deceptions* (2011)
- Leatrice Arakaki and John Kuborn, *7 December 1941: The Air Force Story* (1991)
- J. Michael Wenger, Robert Cressman and John Di Virgilio, Pearl Harbor Tactical Studies series (Naval Institute Press)
- Tracy White, Researcher at Large, on USS Arizona and Pacific Fleet camouflage — http://www.researcheratlarge.com/
- CombinedFleet.com tabular records of movement — http://www.combinedfleet.com/kaigun.htm
- j-aircraft.com and Nick Millman's Aviation of Japan, on Japanese naval aircraft colours — https://www.j-aircraft.com/
- Donald W. Thorpe, *Japanese Naval Air Force Camouflage and Markings, World War II* (1977)
- John M. Elliott, *The Official Monogram US Navy and Marine Corps Aircraft Color Guide*, vol. 2; Dana Bell, *Air Force Colors*, vol. 1
