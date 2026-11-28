# Ships

## Kit

Procedural, parametric ship modeller. No model files: every ship is generated from a compact spec (plain data) at load.
Files: `kit.js` (entry point), `kit_geom.js` (Builder + primitives), `kit_hull.js`, `kit_parts.js` (registry + structure),
`kit_weapons.js`, `kit_masts.js`, `kit_fittings.js`, `kit_textures.js`, `kit_materials.js`, `kit_util.js`, `palette.js`,
`classes/us_battleships.js`. Test fixture: `dev/scenes/ships_lineup.js` (also holds `EXAMPLE_DD`, a small annotated spec).

```
node tools/shot.mjs --out a.png --sys sky --scene dev/scenes/ships_lineup.js --query "class=arizona" --cam "150,45,-170,0,10,-20,30"
   query: class=id,id|all|test_dd  lod=0|1|2|all  variant=name[,amount]  roll=150  sink=-4  burn=0.8&zone=fwd
          layout=row|column  spacing=70  flags=0  decks=1 (draw walkable rects)  hawsers=1  sea=0
   stats: --eval "return window.__shipStats"      live objects: window.__ships[id]
```

### Public API (`kit.js`)

```js
import { initShipKit, buildShip, pickLod, registerComponent, makeHawsers, LOD, LOD_DISTANCE, PAINT, PALETTES, GUNS } from './kit.js';
import { usBattleshipSpec, US_BATTLESHIPS } from './classes/us_battleships.js';

initShipKit(app);                                   // once: binds uTime / uDayFactor / fog uniforms, picks texture size from app.quality
const ship = buildShip(spec, { name, lod: 2, prebuild: false | true | [levels], variant: null, castShadow: true });   // -> ShipModel
app.world.add(ship.object);
ship.setLod(pickLod(distance, { fov, bias, length }));   // or ship.setLodForDistance(distance, { fov })
```

`ShipModel`:

| member | meaning |
|---|---|
| `object` | `THREE.Group`, model frame (bow −Z, starboard +X, y = 0 at the waterline, origin amidships). Position / rotate this. |
| `lods` | `[hero, mid, far]` Groups (also `.hero .mid .far`); exactly one visible. Geometry for a level is generated lazily the first time it is shown (`prebuild()` to do it at load). |
| `setLod(0|1|2|'hero'|'mid'|'far'|-1)` / `setLodForDistance(d, o)` / `lod` | switch level; −1 hides. `pickLod(d, { fov = 35, bias = 1, length })`: hero < 480 m, mid < 2600 m at a 35° lens, scaled by focal length and ship length. |
| `anchors` | model-space: `bow`, `stern`, `bridge` `[x,y,z]`; `funnels[]` (top centre = smoke source), `turrets[]`, `masts[]`, `searchlights[]`, `cranes[]`, `boats[]` `[x,y,z]`; `aa[] { pos, caliber }`; `catapults[] { pos, train, length }`; `flags[] { pos, flag }`; `mooring[] { pos, side, station }` (deck-edge chocks: bow / fwd / aft / stern, both sides); `decks[] { y, xMin, xMax, zMin, zMax }` walkable rectangles (main deck, superstructure tops, platforms) with every obstacle footprint (turrets, deckhouses, guns, boats, funnels...) already subtracted. Shared between sister ships: treat as read-only. |
| `dims` | `{ length, beam (over blisters), draught, freeboard (main deck amidships), mastHeight }` |
| `parts` | `{ name: PartHandle }` for every `part:` named in the spec plus `spec.regions`. `handle.setVisible(bool)`, `handle.setTransform([dx,dy,dz], [pitch,yaw,roll] deg, pivot?)`, `handle.reset()`, `handle.pivot`. Parts stay inside the merged meshes (no extra draw calls): changing one rewrites that ship's vertex buffers (copy-on-write; cost ~ the vertex count of the level, so do it on change, not every frame for many ships). |
| `setVariant(name | null, amount = 1)` | apply `spec.variants[name]` (part transforms × amount, hides, burn zones). `amount` 0..1 makes a collapse a pure function of time. |
| `setDamage({ burn: 0..1, zone })` or array (≤ 3) | soot / scorch darkening. zone: `'all' | 'fwd' | 'mid' | 'aft' | [zMin, zMax] | { z, half }`. First call gives the ship private material instances (same GL programs). `burn: 0` clears. |
| `stats(level)` | `{ triangles, calls }` |
| `prebuild(levels)`, `dispose()` | |

Battleship part names: `turret1..4` (Utah 1..5), `foremast`, `mainmast`, `bridge` (Pennsylvania class), `funnel1` (`funnel2`), `catapult3`, `catapult_stern`,
`crane_port`, `crane_stbd`, `crane_stern`, `aircraft` (both Kingfishers), `awnings`, `ensign`, `jack`, region `bowSection` (Pennsylvania class).
**Colours ceremony:** the ensign and jack are modelled flying; they were hoisted at 08:00, so hide them before that:
`ship.parts.ensign.setVisible(t >= T('08:00')); ship.parts.jack.setVisible(...)`.

`makeHawsers(pairs, { radius, color, origin })` → one `THREE.Mesh` of sagging mooring lines between `{ a, b, sag }` point pairs
(ship chocks from `anchors.mooring` transformed to world → quay bollards).

### Spec format

```js
{
  name: 'arizona', key: 'bb_arizona',        // ships with the same key share all geometry
  palette: 'us_ms1' | {...}, paint: { turretTop: 0x8e1f1b, ... },   // palette name + per-ship overrides (palette.js)
  paintBreak: 27,                             // optional: height where `upper` paint starts (default: top of the tallest funnel = Measure 1 rule)
  hull: { ... },                              // see below
  parts: [ { kind: 'turret', part: 'turret1', at: [x, y, z], ... }, ... ],     // built in order
  regions: { bowSection: { zMax: -40, pivot: [0, 0, -40] } },   // box-selected "parts" (zMin zMax yMin yMax xMin xMax) for breaking hulls
  variants: { arizona_wreck: { parts: { foremast: { position, rotation, pivot, visible, from }, ... }, damage: [{ burn, zone }] } },
}
```
Positions are model metres; `at: [x, null, z]` = on the main deck at that z. Every item accepts `part: 'name'` (+ `pivot`) and
`lod: n` (coarsest LOD in which it appears). `kind` may also be a function `(ctx, item) => {}`.

**hull** (`makeHull`): `length` (overall), `beam` (moulded, without blisters), `draught`, `freeboard` (number or `[[t, y], ...]`
sheer curve, t = 0 bow .. 1 stern), `break: { t, drop }` (forecastle break; `breaks: []` for several),
`bow: { type: 'straight'|'raked'|'clipper'|'ram', overhang, forefoot, ram }`, `stern: { type: 'cruiser'|'counter'|'transom', overhang, cutaway, width }`,
plan form `entrance, entranceN, run, runM, runK` (waterline) and `deckEntrance, deckEntranceN, deckRun, deckRunM, deckRunK` (deck: the
difference gives the flare), `flare` (exponent, >1 concave), `tumblehome` (m), section `bilge` (superellipse exponent amidships; 6 = boxy,
2 = round) and `bilgeEnds`, `bulge: { t0, t1, width, top, fair }` (anti-torpedo blister with a shelf; a thin one models the armour-belt step),
`bilgeKeel: { t0, t1, depth }`, `shafts` (1–4), `propDia`, `blades`, `rudders`, `boot: { lo, hi }` (boot-topping band),
`deck: 'wood'|'steel'`, `steelFwd` (t of the steel forecastle tip), `waterway`, `portholes: [{ below | y, z0, z1, spacing, skip, lit }]`.
Below the boot-topping the hull is anti-fouling red with weed/slime weathering; capsized ships show it.
Hull queries (in `ctx.hull`): `deckY(z)`, `deckEdge(z)`, `halfBreadth(z, y)`, `side(z, y) → { p, n }`, `edgeLine(z0, z1, n, inset)`, `sheer(t)`, `tAt(z)`.

### Component catalogue (`kind`)

| kind | parameters |
|---|---|
| `deckhouse` | `outline` [[x,z]..] or `shape` (`plan.block`: `z0, z1, w | w0, w1, front/back: 'flat'|'round'|'bevel'|'point', rf, rb`), `y0`, `h | y1`, `top: 'steel'|'wood'|'none'`, `rail: true|false|'dodger'`, `windows: [{ y, h, faces, lit }]`, `portholes: [{ y, spacing, faces, lit }]`, `doors`, `doorFaces`, `walk`, `color`. faces = `'front,sides,aft'` |
| `platform` | `outline|shape`, `y`, `t`, `rail`, `braces: [[x, z, x2, z2]..]`, `drop` |
| `cyl` | `at`, `r | rx, rz`, `h`, `r1..`, `tub` (open top), `slits` (conning tower), `top` |
| `box` | `at` (centre of base), `size: [w,h,d]`, `yaw`, `mirror`, `obstacle` |
| `funnel` | `at`, `height`, `rx`, `rz`, `rx1`, `rz1`, `rake` (deg aft), `cap: { h, grow }`, `casing: { h, grow }`, `pipes: [[x, z, r, below]..]`, `platform: { y, grow }` |
| `turret` | `at` (barbette top), `train` (0 bow, 180 aft), `guns`, `caliber` (in), `size: { w, l, h }`, `barrelOut`, `spacing`, `elev`, `barbette: { r, h }`, `rangefinder`, `topColor`, `profile` |
| `gun` | `type` (key of `GUNS` or a preset object), `at`, `train`, `elev`, `tub: { r, h }`, `mirror`. Presets: `5in25 5in51 5in38 5in38open 4in50 3in50 3in23 1.1in .50 .30 12.7cm_twin_aa 25mm_twin 25mm_triple 14cm 15cm` — add your own: `GUNS.name = { barrels, spacing, len, r, r1, trunnion, base, baseR, shield, house, breech, platform, caliber, aa, elev }` |
| `casemate` | `type`, `at` (x null = hull side), `facing` (deg), `train`, `open: [w, h]`, `mirror` |
| `director` | `type: 'rangefinder'|'mk19'|'mk33'|'mk37'|'mk28'|'box'`, `at`, `yaw`, `span`, `cab` |
| `searchlight` | `at`, `yaw`, `elev`, `size` |
| `mast_tripod` | `at`, `height`, `legR`, `strutR`, `spread: [dx, dz]` (dz > 0 struts aft), `top` (fighting top: `levels: [{ w, d, h, shape: 'oct'|'rect'|'round', floor, gap, windows }]`, `roofRail`, `rangefinder`, `birdbath`), `platforms: [{ y, shape, lights: [[x,z,yaw]..] }]`, `topmast: { h, r, z }`, `yards: [{ y, span }]`, `halyardTo`, `stays` |
| `mast_cage` | hyperboloid lattice mast: `at`, `height`, `rBase` (top radius 0.45 rBase, waist 0.34 rBase at 76 % height), `top`, `platforms: [{ y, grow, lights: n }]`, `topmast`, `yards`, `halyardTo`, `stays` |
| `mast_pole` | `at`, `height`, `r`, `r1`, `rake`, `crow: { y, r }`, `gaff: { y, len }`, `yards` (y from the base), `stays`, `platforms` |
| `rigging` | `lines: [[p0, p1, sag]..]`, `partB` (part of the far end) |
| `radar` | `type: 'cxam'|'sc'|'mattress'`, `at`, `w`, `h`, `yaw`, `pedestal` |
| `boat` | `type` (`BOATS`: `launch50 launch40 launch36 motorboat40 motorboat35 whaleboat26 punt cutter9m daihatsu`), `at`, `yaw`, `cover`, `cradle` |
| `crane` | `type: 'boat'|'aircraft'`, `at`, `post`, `postR`, `jib`, `jibAngle`, `jibFrom`, `train`, `depth`, `house` |
| `catapult` | `at`, `length`, `train`, `height`, `width`, `plane: 'os2u'`, `planeAt`, `planeYaw`, `planePart` |
| `floatplane` | OS2U Kingfisher on deck: `at`, `yaw` |
| `awning` | `z0`, `z1`, `height`, `ridge`, `inset`, `halfWidth`, `spacing`, `y` |
| `flagstaff` | `at`, `height`, `rake`, `flag: 'us48'|'jack48'|'ijn'|'hinomaru'`, `size: [fly, hoist]`, `fly`, `flagPart` |
| `groundTackle` | anchors, hawse pipes, chain, capstans: `z`, `y`, `sides`, `capstanZ`, `lockerZ` |
| `bitts`, `vents`, `deckItems`, `ladder`, `accomLadder`, `boom`, `rail`, `wall` | `zs`; `type: 'mushroom'|'cowl', at: [[x,y,z,h,r,yaw]..]`; `hatches, lockers`; `from, to, n`; `side, z, len`; `side, z, len`; `deckEdge: [z0, z1] | pts`; `pts, h` |
| `anchor`, `custom` | `{ name, at }` → `anchors[name]`; `{ build(ctx, item) }` |

**Writing a component**: `registerComponent('name', (ctx, o) => { ... })`. `ctx = { b, lod, hull, pal, spec, paint(y), anchor(kind, v), obstacle(rect),
deck(rect), frag(key, fn), deckY(z), pos(at) }`. Record anchors / obstacles outside any LOD branch. `ctx.paint(y)` gives the Measure-1 colour for a height.
`Builder` (`b`): state `mat('steel'|'deck'|'detail'|'cloth')`, `color(hex | [r,g,b] linear)`, `part(name, fn, pivot)`, `push/pop/translate/yaw/pitch/roll/scale`,
`at(x,y,z, fn, yaw)`, `mirror(fn)` (port + starboard); primitives `box, prism (plan outline), cyl, tube, pipe, lathe, loft, sphere, quad, triangle`;
atlas helpers `decal(cell, p, n, w, h)`, `ribbon(A, B, band)`, `fence(pts)`; rigging `line, polyline, catenary`; instancing `capture(fn)` / `stamp(frag)`
(or `ctx.frag(key, fn)`). In LOD 2 everything is redirected to the single `far` bucket; in LOD 1 cloth goes to steel and lines are dropped.
Detail atlas (alpha cut-out, hand-drawn mip chain so thin members never vanish): bands `rail rail2 ladder truss mesh windows cage`;
cells `porthole window door hatch star hinomaru grille dark hole redcross ring plate usflag jpflag lamp vent d0..d9`.

### Materials, textures, palette

Six shared materials (`getShipMaterials()`): `steel` (plating albedo + normal + roughness, vertex colour = paint), `deck` (planks), `detail`
(atlas, alphaTest, double sided; decal glass glows at night when its `aux` > 0, scaled by `1 − uDayFactor`), `cloth` (awnings, flags; flutter from
`uTime`), `lines` (rigging, alpha fades with distance), `far` (vertex colour only). All patched with object-space weathering noise (hides tiling),
a waterline scum band, underwater weed and the burn zones. Textures are canvases generated once (1024² at medium+, 512² on `low`; ~60 ms).
All paint constants are in `palette.js` (`PAINT`, `PALETTES`: `us_ms1`, `us_ms1_5s`, `us_ms11`, `us_peace`, `us_hospital`, `ijn_kure/sasebo/yokosuka/maizuru`);
hex values follow `research/environment.json`. Battleship dimensions, paint, light AA and radar fits: `BB_DATA`, `BB_PAINT`, `BB_LIGHT_AA`, `BB_RADAR`, `TURRET`
at the top of `classes/us_battleships.js`.

Tunables: `LOD_DISTANCE` (kit.js), `STEEL_TILE` 9.6 m / `DECK_TILE` 3.2 m (kit_geom.js), `CAGE` (rods 24, twist 110°; kit_textures.js), `MAX_BURN_ZONES` 3.

### Performance (measured with tools/shot.mjs, software GL)

| ship | hero tris / calls | mid | far |
|---|---|---|---|
| Nevada / Oklahoma | 23.4 k / 5 · 23.1 k / 5 | 5.8 k / 3 · 5.7 k / 3 | 466 / 1 |
| Pennsylvania / Arizona | 24.4 k / 5 · 24.2 k / 5 | 6.1 k / 3 · 6.2 k / 3 | 466 / 1 |
| Tennessee / California | 25.4 k / 5 · 25.6 k / 5 | 6.3 k / 3 | 500 / 1 · 518 / 1 |
| Maryland / West Virginia | 25.9 k / 5 · 25.1 k / 5 | 6.5 k / 3 · 6.0 k / 3 | 500 / 1 |
| Utah | 15.6 k / 5 | 3.2 k / 3 | 340 / 1 |

Hero = steel + deck + detail + cloth + lines. Build time (JS, after warm-up, shared 4-core box): far 2–5 ms (this is all `buildShip` does at load, incl.
anchors and walkable rects), mid 4–12 ms, hero 14–30 ms; first ship ~20 ms more (JIT). Sister ships with the same `key` cost ~0.1 ms.
With shadows on, ships are drawn again into the sun shadow map (hero and mid cast; far does not).

### Known limitations

- Parts are vertex ranges in merged meshes, not scene-graph nodes: no per-frame skeletal animation of many parts (turrets do not train; fine for 7 December).
- Region parts (`bowSection`) stretch the triangles that straddle the cut; keep the relative motion small (a few metres).
- The Kingfisher, boats and guns are deliberately simple (hundreds of triangles); they are not meant for frame-filling close-ups.
- The cage-mast lattice is an alpha-tested texture on the hyperboloid surface (correct ruled-surface geometry, reads at any distance), not tube geometry.
- Hull form is a parametric family, not offsets from lines plans: sections are plausible, not surveyed; underwater appendages are generic.
- No hull numbers / names (painted out or tiny in 1941; digits `d0..d9` exist in the atlas for a later pass). No Measure 5 false bow wave on Nevada.
- Mid LOD drops rigging lines; far LOD drops guns, boats, catapults, railings.
- Hidden parts collapse to a point below the waterline (their triangles are still submitted).

### Reconstruction notes (assumptions to review)

- **Layouts** (turret, mast, funnel, break positions as fractions of length; deck and level heights; mast heights ~37–41 m) are from memory of the
  general-arrangement drawings and 1941 photographs, not measured from plans. `research/us_ships.json` did not exist when this was written.
- **Paint**: Measure 1 (5-D, 5-L above funnel-top level) for all; Arizona and West Virginia default to 5-S per `research/environment.json`
  (low confidence) — switch in `BB_PAINT`. Turret tops follow the research table (BatDiv 1 red, BatDiv 2 white, BatDiv 4 dark; low confidence). Wood decks natural teak.
- **Maryland** is modelled with the 1941 blister (beam 32.9 m); West Virginia, Tennessee, California unblistered. Verify.
- **Light AA**: Arizona none (5in/25 + .50 cal only, with 5in/25 splinter shields); Maryland 4 × quad 1.1in; the others 4 × 3in/50. Low confidence per ship.
- **CXAM** on California, West Virginia and Pennsylvania (foremast top); antenna 5.2 × 5.5 m.
- **Awnings**: quarterdeck awning on every battleship (rigged below the turret IV barrels); none on the forecastle (`awningFwd` option exists).
- **Oklahoma vs Nevada**: smaller tops, shorter funnel and rangefinder, no bridge searchlights/birdbath on Oklahoma — illustrative differences, not documented ones.
- **Pennsylvania vs Arizona**: Pennsylvania has the two-level flag conning tower, 3in/50s and CXAM; Arizona the mainmast-top "birdbath" and 5in/25 shields.
- **Utah (AG-16)**: five gunless turret houses, cage foremast, pole mainmast, timber-covered decks and box "dog-house" covers over the AA guns — the 1941 fit is low confidence.
- **Wreck variant** `arizona_wreck`: forward hull section sagged 3.4 m, turrets I/II dropped ~6–7 m, foremast + bridge toppled forward 41°, forward two thirds burnt. Settling on the bottom is the ships system's `sink`.
- Anti-fouling red (#6F2A22), boat types and stowage, vents, lockers, bitts positions, crane dimensions, catapult length (20.7 m deck, 18.9 m turret) are estimates.
