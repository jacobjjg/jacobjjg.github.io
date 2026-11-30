# installations

Buildings and base infrastructure of Oahu as of 7 December 1941: Ford Island, the Navy Yard, the Submarine Base
and tank farms, Hickam, Wheeler + Schofield, Kaneohe, Ewa, Bellows, Haleiwa, Honolulu, Waikiki, Fort Shafter.
System id `installations`, update order 34.

```
src/systems/installations/
  layout.js          renderer-free placement builder (ground levels, water / overlap rejection, parking fit, exports)
  sites/pearl.js     Ford Island, Navy Yard, Submarine Base, tank farms          (renderer-free)
  sites/airfields.js Hickam, Wheeler + Schofield, Kaneohe, Ewa, Bellows, Haleiwa  (renderer-free)
  sites/honolulu.js  Honolulu harbor + downtown, Waikiki, Fort Shafter            (renderer-free)
  sites/all.js       buildAll(L, R) - runs the site modules
  buildkit.js        building kit: texture array, material, MeshBuilder, prototypes
  index.js           the system: loads data/installations.json, builds meshes, culling, damage
data/installations.json     baked placement + exports (generated - do not edit by hand)
tools/ins-check.mjs         bake + invariants      tools/ins-overlay.py   2D placement QA plots
tools/wd2-quarters.mjs      quarters versus the terrain's inferred streets (cut / not fronting a street)
dev/scenes/ins_damage.js    fixture: fake plan with bomb hits on buildings
```

## Pipeline

`sites/*.js` describe what stands where, from `research/geography.json` (landmarks), `research/airfields.json`
(base layouts, runways, parking) and `research/us_ships.json` (berths). `layout.js` samples the real terrain for
ground levels, drops or slides dry structures that would stand in water, rejects overlaps, fits parking blocks on
free ground and assembles the exports. The result is **baked**:

```
node --import ./tools/node-three.mjs tools/ins-check.mjs --write   # re-bake data/installations.json + tables + invariants
node --import ./tools/node-three.mjs tools/ins-check.mjs           # check only (also: JSON in sync with the site modules)
python3 tools/ins-overlay.py OUTDIR [ford yard tanks hickam wheeler kaneohe ewa honolulu schofield bellows haleiwa waikiki]
```

The runtime only reads the JSON, so the file is exactly what is drawn and what other systems place things on.
After editing a site module, re-bake (order: `tools/h41-build.mjs --check` -> `tools/ins-check.mjs --write` ->
`tools/shp-build.mjs`). `sites/airfields.js` imports `buildGround41` from terrain/layout41.js at bake time (quarters
against the inferred streets); after a change of the terrain's street inference, re-bake and run
`node --import ./tools/node-three.mjs tools/wd2-quarters.mjs` (houses cut by a street / not fronting one).

## Public API - `app.getSystem('installations')`

| member | description |
| --- | --- |
| `data` | the parsed `data/installations.json` (see below) |
| `getSite(id)` | `{ id, name, x, z, radius, info, group, main, decal, detail, objects, ranges }` or null (`decal` is null unless decals are built, see Rendering). Site ids: `ford yard subbase hickam wheeler kaneohe ewa bellows haleiwa honolulu waikiki shafter` (site ids are not registry ids) |
| `decals` | true when this session built the draped runway / apron meshes (no terrain ground plan, or `?gnddecals=1`) |
| `getObject(id)` | layout record of one object |
| `objectAt(x, z, margin = 0)` | the building whose footprint contains the point, or null |
| `hitTime(id)` | sim time at which the object burns out (from `app.plan`), `Infinity` if never |
| `stats` | `{ initMs, objects, triangles, sites }` |

Place entities registered in `app.registry` (kind `place`, `info.text`, `info.lat/lon`, `info.rank`, only if the id is free):
`ford_island_nas, hickam_field, wheeler_field, ewa_mcas, kaneohe_nas, bellows_field, haleiwa_field, battleship_row,
navy_yard, dry_dock_1, ten_ten_dock, submarine_base, hospital_point, fuel_farm_upper, fuel_farm_lower,
harbor_entrance, aloha_tower, honolulu_city, fort_shafter, schofield_barracks`.
`info.rank` (`PLACE_RANK` in layout.js): 1 major (labelled from afar), 2 in the area, 3 close up - the scale the interface uses.
The city of Honolulu is `honolulu_city`: the id `honolulu` belongs to the cruiser USS Honolulu (CL-48) of the ships system.
Only real places are registered; survey reference points (channel points, island tips) are not.

No events are emitted. The system tolerates `app.plan === null` and picks a plan up when the battle system sets it.

## data/installations.json

World frame (metres, +x east, +z south, origin Ford Island), headings degrees true.

```js
{
  meta, sites: [{ id, name, x, z, radius, info, count }],
  places:  [{ id, name, x, y, z, lat, lon, radius, rank, info }],
  objects: [{ id, site, name?, kind, type, x, z, y, y0?, h, L, W, H, lat, lon, src, basis, ...kit options }],
  quays:   [{ id, x, z, headingDeg, blocks: [objectId], onQuayLine, shipSideBearingDeg?, confidence, note }],
  dryDocks:[{ id, x, z, headingDeg, length, width, floorY, copingY, note }],
  aprons:  [{ id, base, polygon: [[x, z] x 4], surface }],
  parkingRows: [{ id, base, type, x, y, z, headingDeg /* row direction */, aircraftHeadingDeg, length, count, spacing, shiftM, basis, afloat? }],
  runways: [{ id, base, x1, z1, x2, z2, width, surface: 'asphalt'|'coral'|'sand'|'grass', headingDeg, basis }],
  targets: [{ id, base /* site id */, kind: 'hangar'|'barracks'|'tank'|'shop'|'warehouse'|'hospital'|'tower'|'building'|'hq', x, y, z, headingDeg, length, width, height, name }],
}
```

- `objects[].kind` is the meaning (hangar, barracks, tank, shop, warehouse, hospital, tower, quarters, house, tent, pier,
  quay, drydock, crane, ramp, apron, runway, flagpole, vehicle, hotel, hq, building); `type` is the kit prototype
  (`hangar hangar2 shed saw block hipblock quad house tent tank tower pier quay drydock gantry hammerhead ramp flag vehicle apron runway`).
  `h` = heading of the long axis (`L`); `W` across; `H` height; `y` = floor / deck level, `y0` = bottom of the plinth.
  `src` = research id (`geography:<id>`, `airfields:<base>.<id>`, `us_ships:<berth>`), `map reading` or `interpolated`;
  `basis` repeats the research basis / says what was interpolated.
- `quays`: one entry per berth (F-1..F-13, B-1..B-3, S-1..S-4). For `onQuayLine: true` the point is on the quay line
  and a ship's centre-line lies 13 m plus half her beam toward `shipSideBearingDeg` (us_ships.json convention).
- `dryDocks`: `x, z` is the basin centre; the head (closed end) is at `-length/2` and the caisson at `+length/2` along
  `headingDeg`; a ship bow-in points `headingDeg + 180`. `floorY` -10.4 m, `copingY` the wall top, `dry` true for Dry Dock
  No. 1 (pumped out at 07:55; the ships system owns the flooding schedule and tells the ocean - `ships.docks`,
  `ocean.setDryRects`), false for No. 2 (drawn full behind its caisson).
- `parkingRows`: one entry per row; aircraft `i` of `count` stands at `(x, z) + dir(headingDeg) * (i - (count-1)/2) * spacing`.
  `shiftM` > 0 means the researched block centre was moved to free dry ground. `afloat: true` = moored flying boats
  (Kaneohe), `count` aircraft spread over `length` in the bay.
- `aprons` are the paved rectangles (clipped at the shore when drawn). Grass fields (Wheeler) have a `runways` entry with
  `surface: 'grass'` and no decal.

## Rendering

- Materials (`buildkit.js makeMaterial`): `MeshStandardMaterial`, vertex colours, roughness 0.85, `envMapIntensity` 1.0 like
  terrain and ships (sa3: it was 0.55, which with three's IBL also scaled the diffuse sky light, so building shade was darker
  than every other material under the same sky).
- Per site up to three merged meshes on one material family: `main` (buildings, tanks, piers, cranes; casts and receives
  shadows), `detail` (bollards, fenders, flagpoles, vehicles, crane cables; hidden beyond 2.6 km) and, only when the
  terrain system has no 1941 ground plan (a dev sandbox without it) or with `?gnddecals=1`, `decal` (runways / aprons
  draped on `app.height` at 16 m (harbor) or 28 m steps, +0.16-0.2 m, depth-biased by 0.1 % of the view distance in the
  log-depth fragment stage). In the full application the terrain paints runways, aprons, hardstands and base streets
  into the ground itself (`terrain.ground`, from this file's `aprons` / `runways` / objects), so no decal mesh is built.
- Tank-farm berms are earth of the terrain's unpaved colour at that elevation (`bermColour` in buildkit.js: the
  terrain's crushed coral below 25 m, red dirt above 110 m), so the berm meets the painted ground under it in one colour.
- Surfaces: one procedurally generated `DataArrayTexture` (10 layers of 256 x 256: painted concrete, corrugated iron,
  window wall, industrial glazing, roofing, concrete paving, asphalt, lattice truss (alpha-tested), 48-star flag, earth).
  Layer = vertex attribute `aL`, tint = vertex colour, roughness = texture alpha. UVs are in metres / tile size.
- Colours: `PALETTE` in `buildkit.js` (cream concrete and dark roofs at Hickam, red-brown hip roofs at Wheeler /
  Schofield / hospital, pale grey hangars with blue-green glazing on Ford Island, camouflaged tanks per the research).
- Damage (stateless): every vertex carries `aDmg = (burn-out time - SIM_EPOCH, roof flag)`. `_applyPlan()` gives every
  building whose footprint (+3 m) contains a plan `Impact` with `surface: 'building'` the earliest such time; the shader
  compares it with `uSimTime`, eats the roof away and soots the walls. Works for every building, not only hangars.
- Culling: sites further than 42 km from the camera are hidden; three.js frustum-culls the per-site meshes.

Tunables: `FAR`, `DETAIL` (index.js); `PALETTE`, `TILE`, texture functions `LAYER_FN`, decal bias `0.9990` (buildkit.js);
`SCHOFIELD_QUADS` (sites/all.js); per-object kit options in the site modules (`col`, `roof`, `bays`, `frame`, `berm`,
`bollards`, `wood`, `style`).

## Performance (measured, headless software GL)

| | |
| --- | --- |
| objects / triangles (whole island) | about 1,200 objects, 50 k triangles |
| init | 180 ms loaded alone; 780-980 ms in a sky+ocean+terrain+installations session on the shared software-GL machine |
| whole harbor in view from 3 km, `high`, installations only | 9 draw calls, 26 k triangles (no shadow pass in that run: sky system absent) |
| budget | 80 draw calls / 900 k triangles / 2.5 s |

With the sky system's shadow pass every visible `main` mesh is drawn once more (about +4 calls over the harbor).

## Checks (tools/ins-check.mjs)

No layout warnings; no dry structure in water; plinths; unique ids; 16 + 10 tanks; 5 Hickam double hangars, 4 Wheeler
and 3 Kaneohe hangars; 12 yard shops; 22 mooring quay blocks, every one standing in water; all 20 places; parking places = the 326 modelled places
of airfields.json (John Rodgers not built), every one on dry ground and clear of buildings; baked JSON in sync.

## Limitations

- Dry Dock No. 1 is dry only when the ships system is loaded (it passes the dock to `ocean.setDryRects`); with
  installations + ocean alone the basin holds sea water. The caisson is a plain steel box; no dock pumps, capstans or
  shores between the dock walls and the hulls. The altars are three generic steps, not the dock's real section.
- The heads of the repair-basin slips and most of the yard waterfront are terrain banks, not built quay walls.
- The terrain shows blurred modern satellite imagery under and between the 1941 buildings; nothing here hides it.
- Roads, the railway and base streets are painted by the terrain system; trees, palms, hedges and cane are the
  vegetation system's (it keeps building footprints, aprons, runways, parking rows, quays and docks clear). Not built
  here: fences, interiors (hangar doors are closed), gangways / brows to ships alongside (the ships system does not
  expose a time-dependent brow anchor; ships at quays have hawsers only).
- Flags are static (shaped to stream down the trade wind, no animation). Lattice structures thin out with distance
  (alpha-tested mip-maps) and cast solid shadows.
- Shadows of burnt-out roofs are still cast (the depth pass does not know the damage state).
- Not built: John Rodgers airport, Bishop Point section base, coast-artillery batteries, sugar mills, plantation and
  country towns, the class-raster town fabric (brief item g), YFD-2 (a ship); the anti-torpedo net is built since r6 (net.js). Radar sites are
  left clear for the radar system.
- Checked only on the headless software renderer (`low`, `medium`, `high`); frame times on a real GPU not measured.

## Reconstruction notes

Everything below is recorded per object in `basis` / `src`.

- **Ford Island hangars.** The two dossiers disagree. Used geography.json: Hangars 37, 54, 79 are the three surviving
  roofs it measured on Sentinel-2 along the south-east side, the tower between 37 and 54, Hangars 6 and 38 (estimates)
  on the seaplane apron. airfields.json's "Hangar 79" position coincides with geography.json's barracks and is drawn as
  the barracks. The dispensary follows geography.json.
- **Landing mat** 150 m wide (dossiers: 90 m and 200 m), ends from the 1953 sheet.
- **Ford Island parking** could not stand where airfields.json models it (inside the hangars as placed): the 24 PBY
  places are two rows of eight between the hangars and the south shore plus one row along the west side of the tip;
  the OS2U and J2F rows sit on interpolated apron strips in front of the hangar lines.
- **Mooring quays.** F-3, F-6, F-7, F-8 and one F-2 quay are the Sentinel-2 positions from us_ships.json; the F-2
  partner and the pairs of F-5 and F-9..F-13 are interpolated 37.5 m either side of the berth centre (the measured pair
  spacing is 75 m). Berth numbering on the north-west side follows us_ships.json (geography.json numbers them the other
  way). All 22 blocks stand in water: the terrain is the present-day raster with the 1941 corrections of
  `assets/geo/harbor1941.json` (tools/h41-build.mjs) - re-bake with `ins-check --write` after changing them. Block
  size 16 x 9 x 4.8 m is the research estimate; two bollards per block, which the ships system runs its hawsers to.
  F-4's T-head is set 9 m inshore of the berth line; the F-1 dock is an estimate.
- **Dry docks.** Both from us_ships.json (head, caisson, axis 029.3) and geography.json (width). Floor -10.4 m (the
  ships system's dock record), coping at yard level, three altar steps, a 17 m coping apron (it hides the terrain bank
  round the basin, which the 8 m raster cannot draw vertical), caisson 0.5-6 m inside the mouth. Keel blocks (and
  bilge blocks under Pennsylvania) lie under the three ships of Dry Dock No. 1 at their researched positions. No. 2 is
  drawn full of water behind its caisson: the research says "complete and empty", not whether it was pumped out.
- **Marine railway.** us_ships.json puts it between the first and second repair slips; geography.json shows two narrow
  piers 21 m apart there ("existence in this form in 1941 not confirmed"). They are read as the railway's approach
  jetties: inclined ways (60 x 19 m) on the centre line between them, a timber cradle with Swan hauled out on it.
- **Navy Yard.** Twelve shops are generic saw-tooth / gabled sheds fitted into the researched block; dock and pier
  cranes, the transit detail and the Marine Barracks U-plan are interpolated; hammerhead crane position is the
  dossier's low-confidence estimate; piers B and C (the narrow pair, see "Marine railway") exist only on the 1953 sheet.
- **Tank farms.** Upper: six tanks at the positions of today's six, four interpolated beside them. Lower: sixteen on
  an interpolated 70 m grid east of the Submarine Base quay. Diameters 37-48 m, camouflage and berms per the research.
- **Submarine Base.** Barracks U-plan, shops and headquarters footprint interpolated; finger piers placed between the
  researched submarine berth centres.
- **Hickam.** Hangar line from airfields.json (geography.json spaces it differently). Hale Makai is a spine, a central
  mess hall and ten wings (plan interpolated inside the researched footprint). The water tower stands on the barracks
  mall axis 290 m north-west of the barracks because the two dossier positions are estimates 480 m apart. Apron
  lengthened 240 m to front all six flight-line buildings. Runways are the 1953 triangle (low confidence). The 70
  quarters stand on a street grid (`layout.grid`: streets 60 m apart along the base axis 057, houses on both sides
  with their long side to the street, centre 20 m from the street centre line, lots 24 m wide in blocks of five with a
  22 m cross-street gap); the grid is laid out against the street inference of the terrain (terrain/layout41.js, run at
  bake time) so that every house fronts an inferred street and none is cut by one (tools/wd2-quarters.mjs). The real
  1941 plan (curving officers' streets, NCO rows) is not in the research. The Fort Kamehameha bungalows are scattered
  deterministically along the beach.
- **Wheeler / Schofield.** Four hangars, three barracks, tents and club per airfields.json (low confidence); the 44
  quarters on a straight street grid behind the barracks like Hickam's (the research says "curving streets": curves not
  drawn); four Schofield quadrangles read off the Sentinel-2 island raster (about 30 m).
- **Kaneohe.** Three hangars, the third as a bare steel frame; ramps moved along 207/027 to the raster shoreline; apron
  enlarged to reach hangars and shore; the landplane runway is drawn although its completion on 7 December is not
  verified; barracks interpolated.
- **Ewa, Bellows, Haleiwa.** Runways per airfields.json (Ewa's are the 1953 extents); tent rows and frame buildings
  interpolated; Haleiwa's strip is a sand-coloured decal.
- **Honolulu.** Aloha Tower, Iolani Palace, railway depot, Dole water tower, Royal Hawaiian and Moana at researched
  positions; pier sheds are set algorithmically along the raster quay edge within 1,150 m of the tower (not the real
  pier plan); downtown blocks and houses are procedural. Fort Shafter's Palm Circle ring and the Tripler wards are
  interpolated.
- Building heights, bay counts, roof forms and all colours not given by the research are kit defaults.

## Round 5 fixes (fb5)

- `buildkit.poly()`: when the three-point face normal is zero (a repeated vertex: `hip()` on a square footprint has a zero-length
  ridge, so one long side of every pyramid tent and of the square `tower` roofs had a (0,0,0) normal and rendered black) the
  normal is taken with Newell's method over all vertices. Every other face keeps its old normal.
- New building `fort_shafter_info_center` (site `shafter`, type `shed`, 32 x 11 m, white with a green roof): the Aircraft Warning
  Service Information Center. **Reconstruction note**: the temporary frame building was never located on a plan; it is placed at
  the radar data's estimate (`data/radar.json infoCenter`, 21.347 N 157.8865 W, +-400 m); size and orientation assumed.
- Not done: the anti-torpedo net's float line across the channel (g1-05) is still not built.

## Round 6 fixes (fw6)

- **Anti-torpedo net (g1-05).** `net.js`: a line of steel floats (1.8 m drums every 6.5 m) across the entrance channel through the
  gate vessel YNg-17 (ships entity `yng_17`) on the shortest shore-to-shore crossing through her (bearing 064, 416 m on the 1941
  height field); the 60 m gate section on her far side is drawn swung 78 deg toward the harbour while the gate stood open
  (04:58 - 08:46, research/chronology.md), in line otherwise (`gateOpenAt(t)`). Built once when the ships system has registered
  the gate vessel (3 draw calls when near, about 9 k triangles); hidden beyond 9 km. Reconstruction: the net's real line is not
  recovered (research/geography.md, low confidence); float size and spacing interpolated. Probe: tools/fw6-net.mjs.

## Round 7 (gr7): close-range detail and real damage

- **Fine mesh** (`site.fine`, one more merged mesh per site on the `detail` material): built on `medium` and up only (`FINE` in
  index.js: not built on `low`; drawn within 800 m (medium) / 1,700 m (high) / 2,400 m (ultra) of the site's nearest edge, camera
  below that height + 400 m); `receiveShadow`, no shadow-pass draw. It holds:
  - gabled hangars (`hangar`): pitched steel roof trusses every ~6.5 m and purlins under the roof, door leaves (steel mullions
    proud of the glazing, a door track along the head, the kick panel's top rail), a ridge cap and roof ventilators every 10 m,
    end-wall pilasters; the doors themselves now have a 2.2 m steel kick panel under the glazing (main mesh, all tiers);
  - Hickam's arched double hangars (`hangar2`): arched steel ribs, tie rods and purlins in each bay, a ridge cap;
  - fuel tanks: a stair winding up the shell with its handrail, a handrail round the roof edge, the gauge hatch;
  - lattice water tanks (`tower` style `watertank`): balcony with railing and a ladder up the leg;
  - power / telephone poles with crossarms and two sagging wires, every ~42 m on one side of the terrain's inferred base streets
    (`terrain.ground.layout.streets`), 2.5 m off the street edge; skipped on concrete / asphalt / rail (`terrain.surfaceAt`), near
    runways (60 m), aprons (8 m), parking rows, piers, quays, ramps, dry docks, tanks and buildings (`addPoles` in buildkit.js).
- **Damage** (stateless, all tiers): the vertex attribute `aDmg.y` is now a surface role - 0 wall, 1 roof, 2 wreckage (drawn
  only once the building has burnt), 3 inner structure (trusses: charred, not removed), 4 floor. A burnt roof is torn by a
  3-octave value noise in world space: ragged holes that open at the hit (52 % threshold) and widen over 150 s (to 43 %), with
  charred rims; the remaining sheeting darkens over 400 s. Walls keep their soot streaks; the trusses, ribs and wreckage
  (fallen roof sheets, fallen chords leaning on the floor - 18-22 pieces, hashed per building) show through the holes; every
  hangar has a floor slab (2 triangles, main mesh) that turns to ash and soot. Replaces the round-5 pattern of 2.6 m square
  holes ("scattered black squares", fin6 tr_wheeler_dive).
- **Kaneohe's unfinished hangar** (`frame: 1`) is built member by member in the main mesh (columns on every bay line, pitched
  trusses, purlins, eave girders, end-wall bracing; about 2.5 k triangles) instead of alpha-tested lattice planes, which minified
  into a black speckled blob (tr_kaneohe).
- `addObject` now returns `[main0, main1, fine0, fine1]`; `_applyPlan` writes the burn-out time into both meshes.

Reconstruction notes (r7): truss spacing and form, door-leaf widths, ventilator rows, tank stairs, the water-tank balcony and the
pole lines are generic period practice, not from the research (no plans or photographs of these details are in research/);
the poles follow the terrain's interpolated streets. Not added for lack of evidence: fences, hangar numbers / signage, extra
vehicles. Limitations: wreckage and trusses cast no shadow; a burnt roof's shadow is still cast whole.

## Round 7b (gr7b): fine mesh in cells, fade instead of pop, burnt-wall soot

- **Fine cells.** The fine mesh of a site is split into `FINE_CELL` (900 m) cells on the site's anchor grid, one mesh each
  (`ins:<site>:fine:<i>,<j>`), on their own material `mats.fine`. `site.fine` is now a `THREE.Group` holding them (or null on
  `low`), and `site.fineCells = [{ key, mesh, box }]` (box: world-space Box3). A cell is drawn while the camera is within the
  tier's fine radius (`FINE`: 800 / 1,700 / 2,400 m) of its bounding box. Before, a whole site's fine mesh switched on within
  800 m of the site's *edge* - with site radii of 1.3-2.6 km that drew the Navy Yard's and Hickam's fine meshes at the Naval
  Hospital (am_hospital, +2 draw calls at medium, found with a per-draw tally of `renderer.renderBufferDirect`).
  An object goes to the cell of its centre; a pole and its wires to the cell of the pole. `addObject` ranges carry `.cell`.
- **No popping, no sparkle.** `makeMaterial(app, tex, 'fine', { r, px })` thins every part toward its pivot in the vertex shader
  (`MeshBuilder({ pivots: true })` writes `aPiv`: a beam's axis, a box's long axis, a face's centroid):
  `k = smoothstep(px.x, px.y, projected width in px) * (1 - smoothstep(r.x, r.y, distance))`, vertex = pivot + (vertex - pivot) * k.
  So members fade out over the last 28 % of the fine radius (`FINE_FADE` 0.72) instead of switching on at once on a fly-in, and a
  member narrower than `FINE_PX` on screen (medium 0.45-1.1 px, high / ultra 0.25-0.75 px) collapses to degenerate triangles
  instead of aliasing into a dotted, flickering line (wires, thin truss members at distance). Collapsed parts produce no fragments.
  Tunables: `FINE`, `FINE_CELL`, `FINE_FADE`, `FINE_PX` in index.js.
- **Burnt walls**: the soot on a burnt-out wall is now soft vertical streaks (two value-noise taps, run along the wall's
  dominant horizontal axis, picked from the face's world normal `vInsNxz`; no derivatives, so `low` pays no more), instead of 1.1 m x 4 m hashed blocks that read as a blocky low-resolution texture close up
  (cam_wheeler_ground, 7 m above the ground at 08:20).
- **Poles** are kept out of people vignettes' staging areas (data/vignettes.json): within 0.8 x the vignette radius (at most
  120 m) of its frame object (or anchor), and within 45 m of every staging point given relative to an object (`{ obj, dx, dz }`
  in the directives). A pole and its wires stood on the Naval Hospital lawn among the casualties (am_hospital).
- Limitations: cell edges are a grid, so a hangar row can span two cells (two draws when both are near); the size fade depends on
  the drawing-buffer height and the lens, so a member visible in a 1080p frame can be absent in a 540p one (by design).
- Cost (gr7b, 960x540, same frames, frozen copy of the tree as the baseline): `low` unchanged (no fine mesh; calls and triangles
  identical; the soot change has no derivatives and one tap fewer). `medium`: am_hospital 60 -> 61 calls, 592 k -> 564 k triangles
  (the Hickam fine mesh no longer draws there); other film frames +0 / +1 call and -1 % to -2 % triangles. `high`: +0 to +4 calls
  (more, smaller cells), 1-3 % fewer triangles; worst seen cam_hickam_tower 79 calls / 1.44 M.
