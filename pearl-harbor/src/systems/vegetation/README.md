# vegetation

Trees, palms, shrubs and standing cane of Oahu on 7 December 1941. System id `vegetation`, update order 36.

```
src/systems/vegetation/
  field.js    renderer-free placement field: what grows where (runs in node)
  kit.js      procedural kit: five model groups (morph pairs), leaf sprite sheet, impostor atlas baked from the models
  index.js    the system: lazy cells, instancing, GPU level of detail, shading, wind, shadows
tools/veg-check.mjs          placement tables + invariants + plots (node)
dev/scenes/veg_lineup.js     fixture: every kind as full model and as card, side by side
```

## What is drawn

| kind | model group | where it comes from |
| --- | --- | --- |
| coconut palm, royal palm | `palm` (morph pair) | bases, quarters, hospital lawns, avenues, leeward and town shores, the groves the research names |
| monkeypod, banyan | `broad` (morph pair) | shade trees of quarters and towns, Iolani grounds, some avenues |
| kiawe | `kiawe` | dry leeward lowland: Ewa plain, Hickam / Fort Kamehameha fringe, Punchbowl, leeward shores |
| ironwood | `ironwood` | windward and north shores, Bellows, Haleiwa, windbreaks across the pineapple |
| koa / ohia forest tree, eucalyptus | `forest` (morph pair) | mountain forest, gulches, Schofield / Wheeler avenues (eucalyptus also stands in for Norfolk pine) |
| hibiscus shrub / hedge, banana clump | cards only | house foundations and barracks walls, back yards |
| wild scrub bush (koa haole, lantana) | cards only | dry and mesic open country, kiawe scrub |
| sugar cane (a piece of the standing crop: jointed stalks, dry trash below, arching leaf crowns, 3-4.2 m) | cards only | cane land within about 150 m of the camera, in the terrain's blocks, off its haul roads |

The **mountain forest canopy** is not a separate layer: within 440 m of the camera the forest class is filled with
close-set trees (one per 9 m or so; cards, a hashed few of them full models) whose crowns close over the forest-green
terrain; farther out only the thinned tier-0 trees remain and the terrain texture carries the rest.

Levels of detail, chosen per instance on the GPU (no per-instance CPU work per frame):

- **full model** inside the instance's *near range* (at most 250 m; in dense stands only a hashed share of the trees
  become models, the nearer the more). One draw call per model group, plus one each in the shadow pass.
- **card**: two crossed side views and a top view from the impostor atlas, out to the instance's *far range* (isolated
  trees 2.4 km, members of dense stands 250 m - 1.2 km, thinning with distance so that screen density stays about
  constant). The side views are baked from the model itself, the pair of views follows the lean of the coconut trunk,
  the top view takes over when seen from above. One draw call for every card of every kind.
- **ground shadow**: a soft ellipse thrown along the sun (length from the sun's height, crown and trunk separately, a
  contact patch under wide crowns) for everything the real shadow map does not cover; its four corners are put on the
  height field (`app.height.texture`), it is never drawn on water and fades with fog, cloud shadow and mountain
  shadow. One draw call (transparent, depth-biased like the installation decals).
- Cross-fades are ordered dither with complementary thresholds (model in = card out), so nothing pops or doubles.
  Beyond the far range nothing is drawn: the terrain texture carries the forest; cards drift toward the terrain colour
  under them as they near their far range (where the land class is vegetation and the terrain shows the imagery).

Shading (custom `ShaderMaterial` on the core chunks: log depth, global fog, `GLSL_LIGHTING`): wrap-lit two-sided leaves,
light through the leaves toward the sun, baked occlusion in the vertex colours, bark from vertex colour and noise,
alpha-to-coverage where the tier has MSAA (alpha test otherwise). Foliage reads the scene's sun shadow map by hand
(one hardware-PCF tap pushed 0.8 m toward the sun: crowns shade themselves and stand in building shadows), the
terrain's baked mountain shadow per instance, and the cloud-shadow hook. Wind: trunk bend with slow gusts and leaf
flutter in the vertex shader from `uVegT` = sim time modulo one hour (all sway frequencies are whole cycles per hour,
so the wrap is seamless: a pure function of sim time, the same frame after any seek) and `uWind` (`app.env.wind`; trade
wind from about 040); the amplitude is divided by max(1, |time.scale| / 2) so time-lapse shots do not look frantic.

## Placement (field.js)

`createField(env)` → `generate(cx, cz, tier)` returns the instances of one 192 m cell: a pure function of position
(hashed jittered grids: 9.6 m for trees, 4.8 m for close detail). Inputs:

- the land-class rasters (`assets/geo/*_class.png`) - forest, grass, bare soil, built-up, pavement, beach;
- the 1941 land-use polygons of `research/geography.json` rasterised at 64 m (towns and bases, cane, pineapple, kiawe
  scrub, wetland / fishpond / Salt Lake, `notIn1941` "remove" polygons), with hashed edge softening;
- a rainfall proxy (320 m raster): elevation + a mountain barrier down the trade wind (windward, wet) - a barrier up
  the wind (rain shadow) + spill-over close behind a crest. `< 0.24` dry (kiawe), `< 0.5` mesic, above wet forest;
- `data/installations.json`: site table (what a base or town grows, how old its plantings are), and *authored*
  plantings derived from the buildings - a yard tree, foundation shrubs and now and then a banana clump per house;
  rows of palms and a hedge line along barracks, wards and quadrangles; a shade tree off their ends;
- the terrain's 1941 ground plan (`terrain.ground.layout`, optional): avenue trees along the inferred base streets
  (one species per street, set back so that a full-grown crown stays off the asphalt), roadside trees along the
  cross-country roads through field and open country (likewise set back);
- the plantings the research names (`GROVES` and the blocks below it in field.js).

Rules in short: no trees in cane or pineapple except along roads, in the gulches (forest class) and ironwood /
eucalyptus windbreak rows across the pineapple at right angles to the trade wind; standing cane as tufts within about
150 m of the camera; airfields and yards stay open (only authored plantings and existing woods); towns get street and
garden trees on built-up land, dense trees on wooded land; the commercial waterfront is bare; Pearl Harbor's own shores
get no belt (mud flat, fishpond and cane in 1941 - today's mangrove is modern); windward and north shores get ironwood
and coconut, leeward shores kiawe and coconut.

Every instance is rejected if it stands in water or below +0.75 m, on a slope too steep for it, within its clearance
of a building footprint, or closer than 2.6 m to another trunk (8 m when one of the two has a wide crown). Against
paved and working ground the test counts the plant's **visible extent** (`KINDS[k].cr` x height x width: the crown
radius of a tree, the card half-width + 2 m of cane, + 0.5 m of other cards): no crown or cane card reaches onto a road
or the railway (drawn half-width + 0.6 m), a base street, an apron, a runway's flight strip (55 m either side, 130 m
beyond the ends; 70 m for grass fields), a parking row, a dry dock, quay, ship berth (`data/ships.json`), radar site
(58 m) or the terrain's hardstands, ramps, berms and yard paving; a crown may shade a building's paved skirt (20 % of
it counts). Kept clear for **people and guns**: every point a vignette's crowd stands at, gathers at or runs to (its
directives' `at` / `go` / stretcher ends / gun positions, each with its radius + 4 m, resolved from installation
objects, places, aprons and parking rows), the anchors of ship vignettes, the ambient town crowds, the small ground AA
clusters of `data/ground.json` whole and, at run time, every ground gun site of the battle plan (`plan.aa`, 8 m;
14 m for 3 and 5 inch). `tools/veg-check.mjs` asserts all of it independently of the spatial hash at 23 viewpoints,
including eight points round every plant within 500 m tested with the terrain's `surfaceAt` (no crown or card on
road, rail or asphalt) and the keep-clear discs.

**Cane blocks**: the terrain paints the 1941 cane as 330 x 250 m blocks (rotated 20 deg, warped by noise) with haul
roads along the block edges and about one block in eight cut to red soil. field.js evaluates the same function in
float32 (`caneBlockAt`, a copy of the shader's `phHash12` / `phNoise2`), so the standing cane stays 2 m (card edge) off
the painted haul roads and cut blocks stay bare.

**Open pasture**: around Opana (research: "pasture on a spur ... with an open view north") natural trees thin to 5 %
within 900 m of a point 250 m north of the radar, back to normal over the outer quarter (`OPEN`, `openAt`).

```
node --import ./tools/node-three.mjs tools/veg-check.mjs                                   # tables + invariants
node --import ./tools/node-three.mjs tools/veg-check.mjs --plot hickam --span 1100 --out /tmp/veg.png   # plan view
```

Instance record (12 floats, see the header of field.js): position (relative to the cell), height, rotation, seed,
kind (+0.5 = may tint toward the terrain), width multiplier, near range, far range, ground slope (for the shadow).

## Runtime (index.js)

- Cells are generated lazily around the camera: tier 0 (trees) out to the far range, tier 1 (close detail) out to
  440 m, with a 150 m prefetch ring, nearest first. Everything at once on the first frames and in screenshot mode
  (`manual=1`). After a live cut (`time.jumped`) or a camera jump of more than 160 m: the cells within `cutNear` (300 m; was 700 m)
  at once, the rest within `cutBudget` (3 ms) per frame, the buffers re-filled every fifth frame meanwhile, so far trees
  arrive nearest first over a few frames instead of stalling the cut frame (perf round: 100-780 ms cut frames). Live
  otherwise: cells within the same 3 ms budget per frame (at least one). Cells sort their instances by far range, so "what is visible
  from distance d" is a prefix. Cached cells are bounded (`TUNE.maxCells`, least recently needed dropped first).
- The instance buffers (one interleaved buffer for cards + shadows, one per model group) are re-filled when the camera
  has moved 24 m or a cell arrived; positions are written relative to an anchor snapped to 1024 m (floating-origin
  rule). Nothing else happens per frame except a dozen uniform updates.
- Stateless: what a cell holds is a pure function of position (and of the battle plan's gun sites); sim time enters
  through the sun and `uVegT`. Only how many cells a live frame makes depends on the clock (never their content).

### Public API - `app.getSystem('vegetation')`

| member | description |
| --- | --- |
| `stats` | `{ initMs, kitMs, cards, models, modelsByGroup[5], cells, cached, generated, rebuilds, rebuildMs, genMs, triangles, drawCalls, maxSurveyMs, maxGenMs, maxRebuildMs }` |
| `field` | the placement field: `generate(cx, cz, tier)`, `blockedAt(x, z, pad, ext)`, `addKeepClear([[x, z, r]..])`, `keepClear` (the people / gun discs), `openAt(x, z)`, `wetAt(x, z)`, `maskAt(x, z)`, `classAt(x, z)`, `siteAt`, `groveAt`, `stats` |
| `treesNear(x, z, r)` | plants of the generated cells within `r` metres: `[{ x, y, z, h, kind }]` (kind = index into `KINDS` of field.js) |
| `clearOf(pos, radius = 1.5, out?)` | for the film's cameras: true when a sphere round the global point is clear of every trunk and crown (crown ellipsoids from `KINDS.cr` / `cb`, cards as boxes). With `out` (Vector3) it also writes the nearest clear position (pushed sideways out of the crown, or lifted over it when that is shorter). Pure function of the position: missing cells are generated on demand, whatever the renderer has cached |
| `kit` | `{ groups, leafTex, atlas, KA, KB }` |
| `TUNE` | tunables (below) |

Module exports for tools: field.js `createField`, `caneBlockAt(x, z)` (the terrain's cane block: `{ tone, edge }`),
`KINDS` (with `cr` crown radius / height and `cb` crown bottom / height), `KIND`, `CELL`, `STRIDE`, `NEAR_MAX`,
`FAR_MAX`, `DETAIL_MAX`, `hash`; kit.js `buildKit`, `BUILDERS` (the five geometry builders: `metrics()` of each shape).

No events. Tolerates a missing terrain system (loads the class rasters itself; no ground plan, no terrain tint, no
mountain shadow), missing installations (no authored plantings, no exclusions), a missing sky (no shadow-map lookups).
It reads three things of the terrain system that are not in its README: `regions.<name>.cls` (the class rasters, to
avoid decoding them twice), `shadowTex` (the baked mountain shadow) and `ground.layout` (the 1941 ground plan).

### Tunables

`TUNE` in index.js: `step`, `margin`, `cardCap` (x `quality.foliage`, x the live governor's `quality.dyn.foliage`),
`modelCap`, `maxCells` (4000), `cutNear` (300 m) / `cutBudget` (3 ms), `prefetchBudget` (2 ms, the next shot's cells), `prefetch`, `farScale` / `nearScale` per tier,
`wind`, `tint`, `shadowOpacity`. field.js: `CELL`, `NEAR_MAX`, `FAR_MAX`,
`DETAIL_MAX`, `KINDS` (heights, widths, clearances), the species tables `T`, the site table `SITE`, `GROVES`, the
densities in `generate`. kit.js: the builders (`buildPalm`, `buildBroad`, ...), sprite painters, `SHADOW` (crown
bottom, opacity, contact occlusion per kind).

Quality tiers: `low` = palms and big trees near bases and towns only (no close detail, no scatter in open country),
far / near ranges x 0.4 / 0.55, no shadow maps (ground shadows for everything), impostor atlas baked without
supersampling; `medium` ranges x 0.75 / 0.8; `high` and `ultra` full ranges, `ultra` 1.5 x the card cap.

### Cuts and prefetch (cut round)

- **Prefetch** (`app.prefetch`, docs/PERFORMANCE.md 5a): once per shot the next shot's first camera is surveyed into a
  second need list; its cells (both tiers) are generated nearest first within `TUNE.prefetchBudget` (2 ms) on live frames
  that did no other generation or re-fill, and 2 ms per tool-stepped frame. A documentary cut then finds its cells made and
  only surveys and re-fills the buffers. Cells are a pure function of position: when they are made changes nothing drawn.
  `stats.prefetched` counts the cells made ahead.
- **Live cut frames** generate only the cells within `cutNear` (300 m, was 700 m) at once, the rest within `cutBudget` per
  frame; tool-stepped frames (`app.manual`, i.e. `?manual=1` and now also `?capture=1`) generate everything at once.
- **Atlas on the GPU**: the supersampled impostor render is resolved by three full-screen passes (2 x 2 alpha-weighted box
  filter + painted tiles; per-tile mean colour of the opaque texels into a 36 x 1 float target; transparent texels take the
  mean) into an sRGB render target with mip-maps whose texture is the atlas (`kit.atlas`, name `veg-atlas`). The integer byte
  arithmetic and truncations of the CPU path are reproduced; no `readRenderTargetPixels`, no 32 MB CPU array. Without
  `EXT_color_buffer_float`, or with `?vegatlas=cpu`, the CPU read-back path is used.
- Measured (`tools/cut-gpu-check.mjs`, medium, software GL): the GPU-resolved atlas equals the CPU read-back atlas byte for
  byte (0 of 8.4 M bytes differ); `buildKit` 924 ms -> 236 ms.
- **Live foliage multiplier**: `app.quality.dyn.foliage` (frame-time governor) scales the card cap; a change re-fills the buffers.

## Performance (measured, headless software GL on a shared 4-core machine, 960 x 540, all systems loaded)

| | low | medium | high |
| --- | --- | --- | --- |
| init (field + kit incl. atlas bake; read-back until the cut round, see below) | 1.2-1.6 s | 2.2 s | 2.0-3.9 s |
| card instances in view | 120-500 | 870-4,200 | 560-10,500 |
| full models in view | 0-85 | 0-204 | 0-492 |
| vegetation draw calls (incl. shadow pass) | 2-5 | 2-12 | 2-12 |
| vegetation triangles submitted | 1-44 k | 10-113 k | 5-197 k |

Worst cases at `high`: 12 draw calls in a Honolulu street (all five model groups, each also in the shadow pass, plus
cards and ground shadows); 197 k triangles inside the Manoa forest (10.5 k cards, 492 models); Opana 151 k; Hickam
parade ground 148 k. Budget: 12 draw calls, 350 k triangles, 22 k cards (`TUNE.cardCap`), 60 k instances alive.
Triangles are what is submitted: instances outside their range are collapsed in the vertex shader but still counted.

CPU (`update`): 0.0004-0.001 ms per frame with the camera at rest; flying at 100 m/s for 30 s (1,800 frames at 60 Hz)
0.02-0.26 ms per frame on average. A live frame does at most one of: survey (which cells matter), generate one cell,
re-fill the instance buffers. On the loaded test machine each of those showed outliers (survey up to 5 ms, one cell
up to 8 ms, re-fill up to 5 ms; 12 of 1,800 frames above 4 ms at `high`); unloaded, in node, a tree cell takes
0.13 ms (median) / 0.6 ms (99 %), a detail cell 0.6 ms / 2.5 ms. The hitch budget of 4 ms is therefore met in the
typical case but not demonstrated on real hardware - measure there before relying on it.

## Reconstruction notes

Nothing here is surveyed: there is no 1941 tree map of Oahu in the research. What is drawn follows these rules.

- **Land cover** is the present-day class raster read through the research's rough 1941 land-use polygons (the same
  ones the terrain repaints with). A wood standing today inside a 1941 base or town is drawn as a wood; modern suburbs
  outside the 1941 towns become cane (bare of trees), pineapple (windbreak rows only) or scrub with kiawe.
- **Rainfall zones** are a proxy from the elevation model and a 040 trade wind, not rainfall data.
- **Species by place** follow `research/geography.json` (`character.vegetation` and landmark descriptions): kiawe on
  the Ewa plain and the fringes of Hickam and Fort Kamehameha; coconut palms at Waikiki, the Pearl City peninsula,
  the Fort Kamehameha shore, Haleiwa and the windward beaches; royal palms at Fort Shafter; monkeypod and banyan in
  towns; eucalyptus, Norfolk pine and ironwood rows at Schofield, Wheeler, Wahiawa, Kahuku and Bellows; ohia and koa
  on the Koolau and Waianae heights. Shares, densities, heights and the exact stands are interpolated.
- **Authored plantings** (trees per house, palm rows and hedges along barracks and wards, avenue trees on the inferred
  base streets) are interpolated from the building layout; the streets themselves are the terrain system's
  interpolation. Hickam and Kaneohe were new in 1941: plantings there are scaled to 0.6 of mature height.
- **Named plantings**: Palm Circle at Fort Shafter is an oval of 46 royal palms 300 x 124 m on the site's 040 axis
  (size interpolated); Iolani Palace has royal palms along four drives (interpolated; skipped if the installations
  have no object with `iolani` in its id); the Hickam parade ground (research: 300 x 120 m, long axis 120, at the
  flagpole - low confidence, it overlaps the barracks as placed) gets a border of young palms where there is room;
  the groves in `GROVES` (Pearl City peninsula, Fort Kamehameha, Haleiwa, Fort DeRussy, Royal Hawaiian, Moana, Iolani
  grounds, Naval Hospital lawns, Ford Island "Nob Hill") use the research positions with interpolated radii.
- **Hickam and Kaneohe** were new (1935-41): plantings at 0.5 of mature height, today's woods inside the base at 12 %
  (Hickam) / 20 % (Kaneohe), street trees are young coconut and royal palms (research: "tree-lined boulevards"), no
  monkeypod avenues on the flight line.
- **Haleiwa Field** ("grass strip behind the beach"): the woods within 1.1 km are north-shore strand - ironwood, coconut,
  kiawe - instead of the forest class of today's raster (grove `haleiwa_field_strand`, `woodsOnly`: open ground stays
  open; interpolated).
- **Opana** stands in pasture with an open view north (research): today's forest round it is thinned to 5 % within 900 m.
- **Sugar cane** in December is 12-20 months old: 3-4.2 m, stalks with dry trash, arching green crowns; the field blocks
  and haul roads are the terrain's (interpolated there).
- **Eucalyptus** is drawn with the dark fibrous bark of the swamp mahogany (E. robusta), the common plantation species.
- **Crowns**: monkeypod / banyan crowns are leaf clumps over the boughs with sky between them; kiawe is a multi-stem,
  crooked, flat-topped tree with see-through foliage pads (both from photographs in general knowledge of the species,
  not from the research).
- **Norfolk Island pine** has no model of its own: eucalyptus and ironwood stand in for it. Mango, kukui, hala,
  plumeria, breadfruit, taro and rice are not modelled; the koa / ohia tree stands in for garden and gulch trees.
- **Windbreak rows** across the pineapple are a hashed pattern (rows 430 m apart at right angles to the trade wind,
  under half of them present, in 380 m pieces), not mapped rows.
- **Pearl Harbor shores** carry no mangrove (it spread later) - the modern mangrove fringe in the class raster is
  thinned to a few trees.
- The wind is the scene's `env.wind`; sway amplitudes are tuned by eye for a 10-knot breeze.

## Limitations

- Far cards are lit with a rounded pseudo normal, not a baked normal map; under a very low sun a card crown is
  flatter than the model it replaces.
- Cards do not cast into the shadow map: beyond the model range a tree throws only its soft ground shadow, which does
  not fall on walls, decks or other trees and is one quad (it cuts through bumps shorter than itself). On the `low`
  tier (no shadow maps) palms have only these soft shadows; at eye level they are faint.
- Trunk spacing is enforced inside a cell only; crowns of big trees in neighbouring cells can interpenetrate.
- `clearOf` knows the plants, not the cards' exact silhouettes: crowns are ellipsoids, cards boxes.
- Plantings know the people only through data/vignettes.json (directive points) and the battle plan's gun sites;
  crowds placed by other rules at run time can still meet a tree; `blockedAt` / `treesNear` / `clearOf` are there to query.
- Trees are not damaged, burnt or blown by blast; palms do not react to explosions.
- Cane is cards near the camera only (crossed planes: fine from eye level across the field, weak when the camera
  stands inside the crop); pineapple rows, taro, lawns and hedgerows are left to the terrain texture.
- Shrubs, scrub, banana and cane have no full model: within a few metres they are visibly crossed planes.
- Checked on the headless software renderer only (`low`, `medium`, `high`); GPU frame times are not measured.
- Wind sway, the dithered cross-fades and the lazy generation were checked in still frames only, not in motion.

## Round 7 (gr7)

- **Sky sparkle through minified crowns** (g2-18): `vegMipA` scales a sprite's alpha with its mip level (x (1 + 0.3 x level))
  before the alpha test / alpha-to-coverage, for model leaves, their depth pass and the impostor cards: distant crowns keep their
  coverage instead of opening pixel-sized holes onto the bright sky (the "white specks").
- **Cross-fade band** model <-> card narrowed from 0.88-1.0 to 0.94-1.0 of the near range (cards, models and the ground-shadow
  hand-over alike), so far fewer trees are caught mid-dither in a still. The dither itself is unchanged (interleaved gradient
  noise, complementary thresholds).
- **NaN guard**: a model fragment with a zero interpolated normal (degenerate leaf / twig faces) normalised to NaN and rendered
  as a white or black speck; the normal now falls back to up and a non-finite colour to the ambient term.
- Finding (g2-18, partial): with the cards hidden the remaining pale points on Opana's eucalyptus belong to the full models -
  sunlit twig tubes poking through the leaf clumps under the low morning sun, not dither; the cards are clean.
