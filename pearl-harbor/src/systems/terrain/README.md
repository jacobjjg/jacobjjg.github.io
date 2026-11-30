# terrain

Oahu from the baked rasters in `assets/geo/` (USGS 3DEP elevation, Sentinel-2 colour; see `terrain_meta.json`), with a
procedural near-field ground and the 1941 surfaces of the bases, roads and towns painted over the present-day imagery.

```
src/systems/terrain/
  index.js         the system: tiles + LODs, material, mountain shadow map, API
  layout41.js      the 1941 ground plan as vectors (renderer-free; runs in node)
  ground41.js      rasterises the plan into the mask atlas / zone map / road segment grid / detail noise (at init)
  groundshader.js  the fragment-shader stages (near-field detail, 1941 repaint, base surfaces, roads, shore, ambient)
tools/gnd-check.mjs   node check of the ground plan (tables + invariants)        tools/gnd-shots.mjs   review-view batch for tools/shot.mjs
```

## Geometry

Two tile sets with distance LODs and skirts: ISLAND (32 m raster, 16 x 12 tiles) and HARBOR (8 m raster, 8 x 8 tiles, replaces the
island tiles inside `RECT_HARBOR`). Vertex heights come from `app.height.at()`, so the mesh agrees with every other system's
placement. The sea floor is drawn too (reefs show through the ocean's transparent shallows).

## Cuts and prefetch (cut round)

The film cuts 130 times; every cut is a seek. What a cut needs is built ahead and never more than a frame budget of it on
the cut frame in the live loop:

- **Tile builds are resumable** (`tileJob` / `stepTile`: rows until a deadline). Tiles of one size share their index and
  up-normal buffers. Live loop: the current view's missing LODs (nearest first) within `TUNE.frameMs` (3 ms; `TUNE.cutMs`
  6 ms on a cut frame); a tile whose LOD is not built yet draws the next coarser LOD that is (the coarsest is built at
  init). Tool-stepped frames (`app.manual`: `?manual=1` / `?capture=1`) and the first 4 frames build everything at once.
- **Prefetch** (`app.prefetch`, docs/PERFORMANCE.md 5a): the LODs the next documentary shot's first camera wants and its two
  mountain-shadow bakes are built in what is left of the budget (3 ms per tool-stepped frame), never on a cut frame.
- **Merged blocks**: tiles of one LOD in the same 4 x 4 block (`TUNE.block`) are drawn as one mesh (island LOD >= 1, harbor
  LOD >= 2: `TUNE.mergeLod`), cached by block, LOD and tile set (LRU of `TUNE.mergeCache` = 64), built tile by tile within the frame budget (resumable, like the tiles). Same vertices, same
  material: the picture is that of the separate tiles; from altitude the whole island is about 16 - 20 draw calls instead
  of 217 - 236. The block meshes are frustum-culled as a whole (more triangles may be submitted, never different pixels).
- **Mountain shadow, a pure function of sim time**: bake `b` is the horizon march for the sun at sim time `b x 60 s`
  (`TUNE.shadowBucket`) seen from Ford Island; the picture at time t blends bakes `floor(t / 60)` and the next one in 32 steps
  (`TUNE.shadowBlend`). Bakes are cached (LRU of 12, 320 kB each), built in row slices within the live frame budget (the
  previous picture stays up meanwhile; during playback the bake after the next is built from the middle of each minute)
  and prefetched for the next shot. Before, the bake depended on when it had last run (re-baked when the sun had moved
  0.63 deg: up to 0.63 deg of sun difference between a played and a seeked frame) and cost 180 - 250 ms on every cut to
  another time. The march skips 8 x 8-cell blocks whose highest cell can no longer change the result (exact:
  `tools/cut-shadow-check.mjs` compares it byte for byte with the original march at 10 sun times, whole and sliced).
- **Normal maps baked on the GPU** at init from a float copy of the height raster (`bakeNormalsGPU`: same formula and the
  same truncation to bytes as the CPU bake, which stays as the fallback; `?gpunormals=0` forces it). No CPU copy is kept.
  The brief asked for an offline bake into assets/geo: a PNG of these normals would add several MB to the download for a
  bake that now costs the main thread only the upload of the height array (see Limitations).

## Shading

`MeshStandardMaterial` + `onBeforeCompile` (one program for both tile sets): satellite albedo, a baked world-space normal map,
the scene shadow map, global fog and cloud shadows for free, plus a CPU-baked **mountain shadow map** (horizon march over the
height raster, a pure function of sim time: see "Cuts and prefetch"). On top of that, in `groundshader.js`:

1. **Near-field detail, tiling-free.** One 256 x 256 tileable noise texture (RG gradient, B height, A cells) is sampled as two
   neighbouring bands of a *distance ladder* (tile size 2.5 m x 6^n, n chosen from the fragment's distance, every other level
   turned 37 deg, cross-faded). The ground therefore has grain at 2 m, 30 m, 300 m and 3 km without a visible repeat and without
   more than two lookups. The satellite pixel is classified by colour (grass / forest / red soil / sand) to pick contrast, tuft
   colour and bump strength; the grain's slope tilts the baked normal (micro-normal, fades out by ~260 m). Steep slopes (baked
   normal.y < 0.8) add one side-projected lookup and show bare rock. Wet sand: the band within ~0.5 m of sea level is darkened
   and glossy.
2. **1941 repaint.** `zoneTex` (80 m / texel over the island, from `research/geography.json`): R town, G cane, B pineapple,
   min(G, B) military base. Present-day built-up land (class raster >= 6) is repainted by zone: cane blocks with red haul roads
   (some blocks cut), pineapple rows on red soil, kiawe scrub, mown base turf (khaki on the coral fill of the harbor, greener
   sod on the plateau), or the **low-rise town fabric** (street grid, 22 m lots, iron / shingle roofs under trees - Honolulu,
   Waikiki and the country towns no longer show modern roofs or high-rises). Inside the compact footprint of every modelled
   base (hull of its buildings and runways + 90 m) *all* ground is repainted, not only the built-up pixels.
   Where the 1941 shoreline corrections made water of present-day fill (reef runway, later piers) the sea floor is drawn in
   place of the modern land colour.
3. **Base surfaces** from the **mask atlas** (2.5 m / texel patches round Ford Island + Navy Yard + Submarine Base, Hickam,
   Wheeler + Schofield, Kaneohe, Ewa, Bellows, Haleiwa; drawn at init from the live `data/installations.json`):
   R concrete (aprons, hangar and shop hardstands, the paved Navy Yard, seaplane ramps, dock copings: 25 ft slabs along the
   base's own axis, tar joints, stains), G asphalt (runways, base streets: bleached mat, patches), B unpaved (coral / sand
   strips, tank-farm berm earth, tent camps: crushed coral below ~25 m elevation, red dirt above ~110 m).
4. **Roads and the railway** as exact line segments: `roadTex` is an RGBA32F grid (256 m cells, up to 8 segments per cell) of
   the smoothed research paths; the shader measures the distance to each segment of its cell: two-lane highway (6.7 m asphalt
   between dirt shoulders), plantation / local / mountain roads (coral or red dirt with ruts), the OR&L narrow-gauge line
   (ballast bed, sleepers, two rails 0.914 m apart). Crisp at any range, anti-aliased by pixel footprint, faded out 10-16 km.
5. **Shadowed ground.** See below.

### Shadowed ground (the "saturated dark blue" defect)

Cause: with the environment map on, built-in materials get all their sky light from `scene.environment`; the terrain material
had `envMapIntensity: 0.35` (set to keep a rough ground plane from shining at grazing angles), which also cut its *diffuse*
sky light to 35 %, and the sky cube is a clear-sky dome (B/R about 2.8 for an upward normal, sky / sun-normal irradiance about
0.095 at 07:55 - roughly half of a real clear sky and a third of one with 4/10 cumulus). Shadows were therefore both too dark
and pure zenith blue. Fix, local to this material (`uGndLight`): diffuse sky light x 1.6, its colour pulled 75 % toward a
slightly warm neutral, the mirror-like environment term kept at 0.35; `uAlbedoGain` 0.86 -> 0.78 so that sunlit ground keeps
its former brightness. The sky system's ambient is reported as a request, not changed here.
**Lighting round 2:** the sky now supplies that light at the source (cloud light + ground bounce, ambient / sun 0.23 with
B/R 1.4 at 07:55), so the local fix is off: `uGndLight` = (1.0, 0.0, 0.35) and `uAlbedoGain` back to 0.86 (both set by the
lighting engineer; only those constants changed).

## Who draws the aprons and runways

**The terrain does.** The installations system drapes decal meshes (`site.decal`: aprons, runways, strips) 0.16-0.2 m above
the terrain; this system paints the same rectangles from the same `data/installations.json` in the ground itself (soft edges,
no depth bias, wheels and feet at `app.height`), so in `update()` it sets `site.decal.visible = false` on every installations
site. Nothing in `src/systems/installations/` was edited. `?gnddecals=1` keeps their decals, `?gnd41=0` turns the 1941 base
ground and the roads off (A / B).

## Public API - `app.getSystem('terrain')`

| member | description |
| --- | --- |
| `getClassAt(x, z)` | present-day land class: 0 deep water, 1 shallow, 2 beach, 3 forest, 4 grass / scrub, 5 bare soil, 6 built-up, 7 pavement |
| `getColorTexture('island' \| 'harbor')` | the satellite colour texture |
| `sunShadowAt(x, z)` | 0 (in mountain shadow) .. 1 (sunlit) for the current sun (what is shown: the blend of the two bakes around the sim time) |
| `paintsAprons` | true when the terrain paints the 1941 aprons / runways / hardstands itself and hides the installations' draped decals (people use it for the feet lift) |
| `shadowTex` | the mountain-shadow texture (R8 640 x 512 over `RECT_ISLAND`; vegetation samples it) |
| `regions.island\|harbor` | `{ name, rect, normal, color, builtTex, cls: { data, w, h }, lods, material }` (vegetation reads `cls`) |
| `TUNE` | the cut / prefetch / merge / shadow tunables (below) |
| `surfaceAt(x, z)` | painted 1941 surface: `'concrete' \| 'asphalt' \| 'unpaved' \| 'road' \| 'rail' \| null` (vector test, for dust / wheels / footsteps) |
| `roads` | `[{ id, name, kind, k, width, confidence, basis, pts: [[x, z]..] }]` cross-country roads and the railway |
| `ground` | `{ layout: { shapes, streets, patches, atlas, hulls, joints, roads, segments, surfaceAt }, maskTex, zoneTex, roadTex, detailTex, uniforms, stats }` |
| `shared` | the material uniforms (`uGndTune`, `uGndLight`, `uAlbedoGain`, ...) |
| `stats` | `{ tiles, triangles, calls (terrain draw calls before frustum culling), builds, merges, complete (current view fully built), prefetchDone, shadowMs (total bake ms), shadowBakes, normals ('gpu' \| 'cpu'), ground: {...}, initMs: {...} }` |

## Tunables

- `index.js` `TUNE` (cut round): `frameMs` 3, `cutMs` 6 (live build budget per frame / on a cut frame), `prefetchMs` 3 (per
  tool-stepped frame), `shadowBucket` 60 s, `shadowBlend` 32, `shadowCache` 12, `block` 4, `mergeLod` { island 1, harbor 2 },
  `mergeCache` 64.
- `index.js`: `ISLAND_LODS`, `HARBOR_LODS`; `uAlbedoGain` (0.86 since lighting round 2; was 0.78); `uGndTune` = (albedo detail, normal detail, 1941 base ground on,
  roads on); `uGndLight` = (sky-light scale 1.0, sky-light desaturation 0, specular environment scale 0.35) since lighting round 2 (was 1.6, 0.75, 0.35).
- `layout41.js`: `MASK_MPP` (2.5 m), `PATCH_SITES`, hardstand margins per building type (`shapesOf`), street spacing
  `SMIN` / `SMAX` and widths (`inferStreets`), `ROAD_WIDTH`, the Douglas-Peucker tolerance and minimum piece length of roads.
- `groundshader.js`: ladder base tile (2.5 m) and ratio (6), material colours, slab size (7.62 m), town block / lot sizes.

## Performance (measured, headless software GL on the shared 4-core machine)

| | before | after |
| --- | --- | --- |
| own texture lookups per fragment | 6 (colour, baked normal, class, built-up, zones, mountain shadow) | 7 always (colour, baked normal, built-up, zones, mountain shadow, detail x 2) + 1 road-grid probe on land within 16 km + 1 inside a base patch; + up to 7 more in a grid cell that holds roads (typically 2-4), + 1 on steep slopes |
| hash-noise evaluations per fragment | about 16 everywhere | 0 on natural ground, 1-3 where the 1941 repaint applies |
| draw calls / triangles, whole application, medium (Navy Yard eye level; Hickam 150 m; Ford Island 150 m; island from 30 km) | 345 / 1,008 k; 197 / 645 k; 252 / 873 k; 302 / 516 k | 343 / 982 k; 193 / 636 k; 249 / 865 k; 299 / 508 k (the terrain's tiles are unchanged; the installations decals are no longer drawn) |
| `update()` CPU | 0-0.2 ms | 0-0.2 ms |
| GPU textures | - | + mask atlas 3248 x 1840 RGBA8 with mips 31.9 MB, + road grid 320 x 2048 RGBA32F 10.0 MB, + detail 0.35 MB; - the two class-id textures (9.4 MB, now CPU only): net + 32.8 MB |
| init | 1.2 s in a full session | main-thread work about 0.5 s under load (normals 160-190, shadow 75-110, tiles 40-50, built masks 20-65, 1941 ground about 190 = layout 46 + rasterising 24 + grid and detail 117 ms); measured totals 0.57 s (4-system session, quieter machine), 1.09 s (final full-application session: normals 138, shadow 60, tiles 23, built masks 20, 1941 ground 92, waiting for loads 851 ms) and 1.2-2.6 s (sessions run while three other headless sessions were rendering, load average 13-14 on 4 cores) |

The spread in the init totals is not the terrain's own work: timed in isolation, the first `fetch` of a class PNG from the
test tool's local server took 1.5 s on the loaded machine and 11 ms when repeated (inflate 33 ms, `createImageBitmap` 36 ms,
`getImageData` 40 ms). The 1.5 s budget is therefore met by the system's own work, but could not be demonstrated end to end
under those conditions.

`init()` starts every image / JSON load first and bakes normals, the mountain shadow and the tile geometry while they arrive;
the class PNGs are decoded without a canvas (`decodeGrayPNG`: native inflate + scan-line filters, canvas fallback)
(`stats.initMs`: `normals, shadow, tiles, waited, builtAndMaterials, classDecode, classRead, classCopy, total`; `stats.ground`:
`jsonMs, layoutMs, rasterMs, texMs, atlas, patches, shapes, streets, roads, roadSegments, gpuMB`).
Not measured: frame time on a real GPU (the shader was only run on SwiftShader).

### Cut round (measured, software GL, shared machine at load 17-30)

| | before | after |
| --- | --- | --- |
| whole-frame draw calls / triangles at medium 960 x 540 (same frames, tool-stepped): co_row --doc 20; tr_landfall 532; tr_routes 568; af_map 913 | 184 / 0.87 M; 238 / 0.48 M; 256 / 0.48 M; 239 / 0.45 M | 130 / 0.87 M; 40 / 0.52 M (earlier tree); 36 / 0.48 M; 35 / 0.45 M |
| normal maps at init (main thread) | CPU bake 197 ms harbor + 123 ms island | GPU bake 80 + 70 ms (float upload + one pass); 12 of 37.7 M bytes differ by 1 from the CPU bake |
| live-loop cut frame, `pf-check --only livecut` at high (all 129 cuts, 2 s lead / 16 frames; 10 heavy cuts, 6 s lead / 90 frames) | worst 1859 ms, mean 117 ms; 10 cuts: worst 489, mean 152 ms | worst 82 ms, mean 6.7 ms; 10 cuts: worst 10.6, mean 5.9 ms (2 of 10 drew a coarser LOD somewhere on the cut frame) |
| mountain shadow on a cut to another time | 180 - 250 ms on the cut frame, every time | live: 0 on the cut frame when prefetched (row slices while the previous shot plays), cached across revisits; tool-stepped: up to two bakes on a first visit |

## Checks

```
node --import ./tools/node-three.mjs tools/gnd-check.mjs      # ground plan tables + invariants (atlas size, roads on dry land, grid overflow)
node --import ./tools/node-three.mjs tools/cut-shadow-check.mjs   # mountain-shadow bake = the original march, byte for byte (whole and sliced)
node tools/cut-gpu-check.mjs                                  # GPU normal bake vs CPU bake (and the vegetation atlas), in Chromium
node tools/cut-frames.mjs --docs 20,150,532,568,913,1050 --out DIR [--query prefetch=0] [--order reverse]; --compare A B
node tools/gnd-shots.mjs OUTDIR tag [views] > shots.json && node tools/shot.mjs --shots shots.json --q medium --nosys hud,controls
```

## Limitations

- Live loop only: right after a seek that the prefetch did not foresee (scrubbing, explore-mode jumps) near tiles can show
  their coarser LOD for some frames and the mountain shadow can lag its sun by up to a bake (about 40 - 150 frames of 2 - 5 ms
  on this machine); tool-stepped frames are exact.
- The mountain shadow is the sun's at the two whole minutes around the sim time, as seen from Ford Island (not from the
  camera), blended: at most a few metres of shadow-edge difference against an exact bake; it is now the same whether a
  frame is played or reached by a seek.
- In tool-stepped frames a cut to a new minute bakes two shadows (both blend partners) at once: tool-mode cut frames pay up
  to twice the old single bake on a first visit (cached afterwards). Viewers' live playback prefetches them.
- No offline normal bake: the GPU bake needs float textures (WebGL 2 core) and falls back to the CPU bake otherwise.

- The ground is flat paint: cane, kiawe, lawns and town roofs have no height. From eye level a cane field is a striped green
  plane (the vegetation system would have to stand plants on it); town roofs are for views from about 300 m up.
- Road and railway alignments are the research's low / medium-confidence paths (see below); they are draped on the 8 / 32 m
  raster, so they have no cuttings, embankments or bridges, and they cross gulches as paint.
- Base streets are inferred, not surveyed; where quarters are scattered rather than in rows a street may clip a house.
- Patch atlas resolution is 2.5 m: edges of aprons and streets are smooth but corners are rounded by about that much.
- Outside the patches (Honolulu, Fort Shafter, Barbers Point ...) there is no mask: only the zone repaint and the roads.
- Present-day non-built pixels outside the base footprints keep the satellite colour (modern golf courses, parks, reservoirs).
- Dry-dock cut-outs, cloud shadows and vegetation instances belong to other systems.

## Reconstruction notes

- **Roads and railway**: the 16 paths of `research/geography.json` (`roads`), smoothed (Chaikin), points that fell in the water
  moved to the nearest dry ground within 480 m, simplified to pieces of at least 70 m. The research itself rates most of them
  low confidence ("snapped inland by script, can be 100-400 m off"); the stretch of Kamehameha Highway past the harbor is the
  measured one. Widths (6.7 m highway, 5 m plantation road, 4.2 m mountain road, 2.6 m railway bed) and surfaces (asphalt
  highways; coral on the plain and red dirt on the plateau for the rest, per the dossier's "character" section) are interpolated.
- **Base streets**: interpolated. Per base and building-heading class, streets are laid in the emptiest lanes between the
  building rows (56-150 m apart) and round the block, only as far as there are buildings beside them. Paved (asphalt) at Ford
  Island, the Navy Yard, the Submarine Base, Hickam, Wheeler / Schofield and Kaneohe; coral tracks at Ewa, Bellows, Haleiwa.
- **Hardstands**: a concrete margin of 9-11 m round hangars, 6.5 m round shops and warehouses, 3 m round barracks and
  headquarters; 24 m round the dry docks; the paved Navy Yard is the hull of the shops, the dry docks and the hammerhead crane
  + 26 m. All interpolated from the building footprints, not from a survey.
- **Tank farms**: a disc of bare earth (tank radius + 15 m) under every tank and its berm; streets between the tanks unpaved.
- **Base turf**: every base is shown as mown grass - khaki and worn on the coral fill round the harbor and at Ewa, greener on
  the Schofield plateau, with dry swathes and worn patches at fixed 40-170 m scales - with no attempt at individual lawns or
  parade-ground edges. The Hickam parade ground, the Wheeler sod field and the courts of the Schofield quadrangles are this turf.
- **Runway surfaces** follow `data/installations.json` (`surface`): asphalt drawn as a bleached, coral-aggregate mat (period
  photographs show the mats lighter than the grass); Ewa coral; Haleiwa sand; Wheeler sod (base turf, no edge).
- **Slab joints** (25 ft squares along each base's main apron heading) are a period-typical pattern, not measured.
- **Towns**: the fabric is procedural (88 x 132 m blocks turned 33 deg, 22 m lots, roof colours per the dossier: red-oxide,
  green, bare iron, white); its extent is the research's `urban_1941` polygon plus discs round the listed towns and mills.
- **Cane and pineapple**: block size, the share of cut blocks and row spacing are generic (as before).

## Round 7 (gr7)

- **Close-range ground detail** (`#define GND_HQ`, compiled in on `high` / `ultra` only: program key `terrain-ground41-hq`; low and
  medium run the unchanged shader). Within ~150 m (faded 60-150 m, and per pixel by its ground footprint so nothing finer than a
  pixel is drawn): on concrete slabs oil and grease blots on about a third of the slabs, drips, rubber streaks, recessed
  tie-down rings at half the slab corners, aggregate showing through; asphalt aggregate; pebbles and wheel-polished patches on
  crushed coral / dirt; on grass and the bases' mown turf blades, straw-coloured dry stalks, clover patches and worn spots with
  a matching micro-normal. Fine noise uses metres local to a 64 m cell (float precision far from the origin). Interpolated.
- **Shore tiles** (g3-11): a tile that sea level crosses gets its own index buffer whose quads cut by the waterline are split
  along the diagonal that avoids the odd corner (`shoreIndex`): the mesh is still exactly `app.height`. Finding: the remaining
  saw-tooth of br_loch_run is not the terrain - rendered with the ocean system off, the terrain's shore is smooth; the teeth are
  where the ocean surface (its waves / shore fade sampled from the 8 m height texture) meets the gentle bank (ocean request).
