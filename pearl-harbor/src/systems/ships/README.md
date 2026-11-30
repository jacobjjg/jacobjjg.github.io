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
`crane_port`, `crane_stbd`, `crane_stern`, `aircraft` (both Kingfishers), `awnings` (quarterdeck + forecastle), `boomboats` (boats afloat at the
boat booms; hero LOD), `ensign`, `jack`, region `bowSection` (Pennsylvania class).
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
- No hull numbers / names on battleships and cruisers (they carried none in 1941; destroyers have their white bow numbers from the atlas digits). No Measure 5 false bow wave on Nevada.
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
- **Awnings**: quarterdeck awning on every battleship (rigged below the turret IV barrels) and a forecastle awning from the anchor gear
  to the muzzles of turret I (`BB_AWNING_FWD`), following research/us_ships.md ("rigged on quarterdecks and forecastles"); extent and
  height (2.05 / 2.3 m) are estimates. The ships system strikes them when a ship gets under way.
- **5-D albedo kept at #45474A (linear ~0.06)** (sa3): a lighter value (published light reflectance nearer 9-10 %) was
  considered to open the shadow sides; research/environment.json gives only the paint-chip hex (Snyder and Short, medium
  confidence) and no reflectance figure, so the research value stands (ARCHITECTURE section 10: no changes from memory).
  `PAINT.DARK_GRAY_5D` in palette.js is the one-line switch if a reflectance source is added to the research.
- **Paint as drawn** (the brief asked to say what was chosen): Measure 1 - 5-D Dark Gray (#45474A) on hull and upperworks to funnel-top
  level, 5-L Light Gray (#A9AEAF) above - on Nevada, Oklahoma, Pennsylvania, Tennessee, California, Maryland, Utah; **Arizona and West
  Virginia in 5-S Sea Blue** (#566173) with 5-L tops, as research/environment.json sets them (low confidence there: `BB_PAINT` is the
  one-line switch). Weather decks unpainted holystoned teak (#BBAA88), steel decks dark deck grey, black boot-topping, no hull numbers,
  no names. Turret tops per the research table (Arizona, Nevada, Oklahoma red; Pennsylvania, Tennessee, California white; Maryland and
  West Virginia dark) - only Arizona's red is reasonably supported.
- **Range clocks** on the cage masts of Tennessee, California, Maryland and West Virginia (white dials 2.6 m across, forward face of the
  foremast and after face of the mainmast, 84 % up the lattice): carried through the 1930s; whether each ship still had both on
  7 December is not verified (`BB_RANGE_CLOCKS`). None on the tripod-masted ships.
- **Boat booms and ladders** only on the clear side (`BB_SIDES`): Nevada, Oklahoma, California, West Virginia, Utah to port; none on the
  inboard ships and on Pennsylvania in dock. Two boats (40-ft launch, 26-ft whaleboat) lie at each boom - number and types are indicative.
- **Lights**: 15-30 % of the hull ports and half of the bridge windows lit, anchor lights on jack staff and ensign staff, a lamp at each
  gangway. Which ports were lit is a hash; that the fleet was lit at all before dawn is the peacetime routine (ships in port were not
  darkened on the night of 6-7 December).
- **Oklahoma vs Nevada**: smaller tops, shorter funnel and rangefinder, no bridge searchlights/birdbath on Oklahoma — illustrative differences, not documented ones.
- **Pennsylvania vs Arizona**: Pennsylvania has the two-level flag conning tower, 3in/50s and CXAM; Arizona the mainmast-top "birdbath" and 5in/25 shields.
- **Utah (AG-16)**: five gunless turret houses, cage foremast, pole mainmast, timber-covered decks and box "dog-house" covers over the AA guns — the 1941 fit is low confidence.
- **Wreck variant** `arizona_wreck`: forward hull section sagged 3.4 m, turrets I/II dropped ~6–7 m, foremast + bridge toppled forward 41°, forward two thirds burnt. Settling on the bottom is the ships system's `sink`.
- Anti-fouling red (#6F2A22), boat types and stowage, vents, lockers, bitts positions, crane dimensions, catapult length (20.7 m deck, 18.9 m turret) are estimates.

### Hero-quality round (assembled scene) - what changed in the kit

- **Hull grid follows the length**: `kit_hull.js` builds `112 * min(1, L / 180)` columns at hero (min 20), `30 * ...` at mid (min 10),
  fewer rows under 45 m. A 30 m tug's hero hull fell from ~7 k to ~1.5 k triangles; ships of 180 m and more are unchanged.
- **Underwater appendages scale with the hull** (`sl = min(1, L / 180)`): shaft length and radius, strut and rudder size; the propeller
  radius is capped at 44 % of the draught. No shaft or screw protrudes from a small hull any more.
- **Far LOD keeps planked tops planked**: `deckhouse { top: 'wood' }` used the steel deck colour at far LOD (the boat deck of every
  battleship turned dark grey at the mid -> far switch); it now uses the palette's teak.
- **Night lighting**: lit portholes / bridge windows (`aux` > 0) glow by `(1 - uDayFactor) * uShipLights`; `setShipLights(0 | 1)` (kit.js)
  is the master switch (the ships system: 1 until 07:58, 0 = blackout after). A palette with `lights: 0` (all `ijn_*` palettes: the
  force steamed darkened) bakes `aux = 0`, so those ships never show a light. Mid LOD now draws the LIT hull ports (0.8 m decals) so an
  anchored ship still shows lights from a mile off; far LOD shows none. New fittings: `flagstaff { light: true }` = all-round anchor
  light on the staff head (battleships: jack staff and ensign staff), a gangway lamp at the head of every `accomLadder`
  (helper `lampAt(b, p, size, pal)` in `kit_fittings.js`, atlas cell `lamp`).
- **Boats at the booms**: `boom { boats: true | [BOATS keys] }` floats ship's boats on their painters under the boom (part `boomboats`,
  hero LOD; drawn at the model waterline, so the ships system hides the part as soon as the ship lists, settles or moves).
- **Per-ship outfit sides**: `BB_SIDES` (us_battleships.js) says on which sides booms and accommodation ladders are rigged - nothing is
  rigged into the ship alongside, onto a mooring quay or over the dry-dock floor (Arizona, Maryland, Tennessee, Pennsylvania: none).
- **Forecastle awnings** on all battleships (`BB_AWNING_FWD`), **range clocks** on the four cage-masted ships (`BB_RANGE_CLOCKS`, atlas
  cell `clock`: forward face of the foremast, after face of the mainmast).
- Carriers: anchor `windSteam [x, y, z]` (apex of the wind-indicator fan) for the steam jet the ships system hands to fx.

### Round 4 (fs3): effects presets, plan-driven reactions, prefetch

- **Steam and funnel smoke** are the fx presets made for the ships (fx README, `addEmitter`): the carriers' wind-indicator jets are
  `deck_steam` (`WIND_STEAM`: radius 0.32 m, strength 0.6); the Kido Butai's funnels `funnel_haze` (`FUNNEL_HAZE` strength by type:
  CV 0.5, BB 0.8, CA / CL 0.5 - colours and opacity live in the preset); US ships under way `funnel_smoke_underway` (`FUNNEL_US.strength`:
  BB 0.5, CA / CL 0.35, destroyers 0.2 from the middle of the funnel row, radius growing with the number of funnels, rise 30 m). Emitter
  ids unchanged (`ships_steam_<id>_launch|recovery`, `ships_funnel_<id>`).
- **Hull shudder on the plan's time**: when the battle plan holds an Impact with a record's id (`hit_<ship>_<n>`, `plan.impactById`),
  the shudder uses its time (seven records were re-timed by the battle reconciliation, e.g. `hit_tangier_1` 08:00:19 -> 09:12:04);
  a record the plan gives to another target (`hit_curtiss_1`: Curtiss's own shell hitting the midget) shakes nothing.
  `ships.retimed` lists what moved. The list / sink keys of `data/ships.json` still follow the record times (data, not code).
- **Depth charges lift the stern** of the ship that dropped them when they burst within `length / 2 + 40 m` (plan Impact
  `depth_charge` whose Ordnance is `by` that ship: Monaghan 08:43:29.65 and 08:43:33.65): stern up ~1.3 deg, damped in ~3 s.
- **Midget submarines react to the plan** (`_bindPlanReactions`, transients on top of the track's position / heading / depth,
  pure functions of t): a `shell_splash` within 4 m of the boat shakes it (Curtiss's conning-tower hit 08:40:18); a `ramming`
  Impact within 15 m (Monaghan, `hit_monaghan_1`, 08:43:05) heels it ~50 deg away from the stem within a second (the side
  follows the rammer's heading), puts it 9 deg down by the head and shoves it 0.5 m under while the track takes it down
  (depth 0.3 -> 1.8 m by 08:43:15). The conning tower shows whenever the track's depth is under ~1.3 m (`isActive` while < 6 m).
- **Prefetch**: `_nextViews` reads the core's `app.prefetch` (`{ active, t, camPos, quat, fov }`; also the older
  `{ sim, position, quaternion }` and arrays) as the first view, then the director's `evaluate()` at the end of this shot and
  the middle / end of the next; the hero / mid levels those views need are built in `PREFETCH_MS` slices on live frames
  that built nothing and are not cuts. Tool-stepped frames still build everything at once.

## Catalogue

Every ship of the reconstruction that is not a US battleship: `classes/ijn.js` (Kido Butai, screen, submarines, midgets, oilers),
`classes/us_combatants.js` (cruisers, destroyers and their conversions, submarines), `classes/us_auxiliaries.js` (auxiliaries, minecraft,
tugs, yard craft, boats).  `classes/cat_common.js` holds what they share (extra kit components, gun / turret presets, the parametric
`merchantSpec`); importing any of the three files registers those components.  Nothing in the kit was edited.

```js
import { IJN_SHIPS, ijnSpec, SHIPS } from './classes/ijn.js';                       // also: IJN_CLASSES, CV_DATA, IJN_PALETTE, CARDIV5_LETTERS
import { US_COMBATANTS, usCombatantSpec, SHIPS } from './classes/us_combatants.js';  // also: US_COMBATANT_LIST, US_COMBATANT_PAINT, BOW_NUMBER_H
import { US_AUXILIARIES, usAuxiliarySpec, SHIPS } from './classes/us_auxiliaries.js';// also: US_AUXILIARY_LIST, HOSPITAL
// every file also exports the neutral aliases  { ids, spec, classes }  (what fleet_catalogue.js looks for)
const akagi = buildShip(ijnSpec('akagi'));          // spec(id) takes a ship id or a class id and is cached
```

`SHIPS[id] = { classId, options }` for every individual ship (ids = `research/kido_butai.json` / `research/us_ships.json` ids, plus
`i16_tou .. i24_tou_ha19` midgets, the aliases `shiranui`, `i24_tou`, and the generic boats `motor_launch_50`, `motor_whaleboat_26`).
`options`: `side` ('us' | 'jp' | 'civ'), `type` (CV BB CA CL DD DM DMS AVD SS SSm AO AR AV AD AS AH CM AG AKS AK AE PG WPG AM AVP ASR AT YT
AMc PT YFD YG YNg dredge hulk boat), `name`, `hull` (US hull designation), `heroLod: 1` (small craft < 40 m; the midgets carry 0 since r5: the finest level
worth showing is the kit's mid LOD - see Limitations), `standIn` (text: the ship is shown with another class), `wreckVariant` (name of the
spec variant that belongs to this ship).  Sister ships share one spec (`spec.key`) and all geometry, except US destroyers and
flush-deckers: they carry their white bow number, so each has its own key (`us_dd_mahan_373`).

Checks: `node --import ./tools/node-three.mjs tools/cat-check.mjs [ijn|us_combatants|us_auxiliaries] [--quiet]` builds every spec at
every LOD with the kit's Builder (no WebGL) and asserts: exports, budgets, no NaN, geometry inside the hull length, length / beam against
the research files, hull numbers, every research ship has a class, carrier anchors (island side, funnel side, deck size, >= 40 spots on
the after two thirds).  Fixture: `dev/scenes/cat_lineup.js` (`class=akagi,kaga | all:ijn|usc|usa`, `layout=sheet|row`, `lod=all`,
`variants=a,b` parallel to the class list, `spots=1&load=36` dummy deck load).

### Aircraft carriers (`ijn.js`)

Extra anchors (model space, read-only): `flightDeck { y, xMin, xMax, zMin, zMax }` (the flat part, without the round-downs),
`deckSpots [[x, y, z, headingDeg], ...]` (42 per ship, index 0 = AFTMOST; rows of two alternating with one on the centreline so that the
wings overlap the tails of the row ahead; a deck load of n aircraft uses `deckSpots[0 .. n-1]` and takes off from index n-1 down to 0, so
fighters get the highest indices), `takeoffRun { start, end }` (centreline, from 6 m ahead of the foremost spot to the forward edge),
`island [x, y, z]` (= `bridge`), `funnels [[x, y, z]..]` (the mouths: smoke sources, all to starboard, below deck level).
`anchors.decks` contains the flight deck as walkable rectangles.  Parts: `island` (with mast), `funnel1` (`funnel2`), `ensign`.

| | L x B, deck (m) | island | funnels | letter | hero tris / calls | mid | far |
|---|---|---|---|---|---|---|---|
| Akagi | 260.7 x 31.3, 249 x 30.5 at 20.2 | port, amidships | 1 large, starboard | ア | 17.3 k / 5 | 5.2 k / 3 | 280 / 1 |
| Kaga | 247.7 x 32.5, 249 x 30.5 at 21.2 | starboard, forward | 1, starboard | カ | 18.0 k / 5 | 5.4 k / 3 | 280 / 1 |
| Soryu | 227.5 x 21.3, 217 x 26.0 at 12.8 | starboard, forward | 2, starboard | サ | 14.8 k / 5 | 4.4 k / 3 | 346 / 1 |
| Hiryu | 227.4 x 22.3, 217 x 27.0 at 12.9 | port, amidships | 2, starboard | ヒ | 15.9 k / 5 | 5.1 k / 3 | 346 / 1 |
| Shokaku / Zuikaku | 257.5 x 26.0, 242 x 29.0 at 14.2 | starboard, forward | 2, starboard | シ / ス | 16.6 k / 5 | 5.5 k / 3 | 346 / 1 |

Flight deck: planking tinted `PAINT.IJN_DECK_WOOD`, white centre / edge lines and wind-indicator fan (`DECK_WHITE` #EDEBE2), red-and-white
striped round-down aft (`DECK_RED` #A8271E), three lifts, arrester wires, no hinomaru (December 1941).  Open forecastle and quarterdeck
under the overhangs with pillars; boats under the after overhang; 12.7 cm twin AA on sponsons, 25 mm mounts in deck-edge galleries.

### Other classes (triangles / draw calls, from tools/cat-check.mjs = the numbers `ship.stats()` returns)

| class (ships) | L x B (m) | hero | mid | far |
|---|---|---|---|---|
| `kongo_hiei`, `kongo_kirishima` (Hiei: tower mast, Kirishima: open pagoda) | 222 x 31.0 | 21.9 k / 5, 22.5 k / 5 | 6.1 k / 3, 6.5 k / 3 | 432 / 1 |
| `tone` (Tone, Chikuma) | 201.6 x 19.4 | 16.9 k / 4 | 4.6 k / 2 | 358 / 1 |
| `nagara` (Abukuma) | 162.2 x 14.2 | 13.2 k / 4 | 3.3 k / 2 | 352 / 1 |
| `kagero` (8), `asashio` (2 + Ushio, Sazanami as stand-ins) | 118.5 x 10.8 | 11.7 k / 4 | 2.8 k / 2 | 384 / 1 |
| `sub_b1` (I-19, 21, 23), `sub_c1` (I-16 .. I-24, part `midget`) | 109 x 9.3 | 7.4 k / 3, 7.6 k / 3 | 1.4 k / 2, 1.5 k / 2 | 208 / 1, 264 / 1 |
| `midget_a` (5 boats) | 23.9 x 1.85 | (6.9 k / 2) | 1.1 k / 1 | 208 / 1 |
| `ijn_tanker` (7 oilers + Shiriya stand-in) | 160 x 20 | 10.9 k / 4 | 2.3 k / 2 | 410 / 1 |
| `new_orleans` (New Orleans, San Francisco) | 179.2 x 19.0 | 17.9 k / 5 | 4.9 k / 3 | 442 / 1 |
| `brooklyn` (Phoenix, Honolulu), `st_louis` (St. Louis, Helena) | 185.4 x 19.0 | 17.7 k / 5, 17.1 k / 5 | 4.8 k / 3 | 458 / 1 |
| `omaha` (Raleigh, Detroit) | 169.4 x 16.9 | 15.9 k / 5 | 3.9 k / 3 | 452 / 1 |
| `farragut` (8), `mahan` (8), `porter` (2), `bagley` (8) | 104 x 10.4-10.8 (Porter 116.2 x 11.3) | 12.0 k, 12.3 k, 12.8 k, 11.6 k / 4 | 2.6-3.1 k / 2 | 320-384 / 1 |
| `flush_dd` (Ward, Schley, Chew), `sampson` (Allen), `flush_dm` (8), `flush_dms` (4), `flush_avd` (2) | 95.8 x 9.4 | 10.7-12.6 k / 4 | 2.1-2.8 k / 2 | 244-348 / 1 |
| `sub_narwhal`, `sub_dolphin`, `sub_cachalot`, `sub_tambor` | 83-113 | 7.1-7.2 k / 4 | 1.2 k / 2 | 168 / 1 |
| `vestal`, `medusa`, `dobbin` (+ Whitney), `curtiss`, `neosho`, `ramapo`, `solace`, `oglala`, `tangier`, `pelias`, `castor`, `pyro`, `argonne`, `rigel`, `hog_islander` (Antares, Vega), `sumner`, `taney`, `sacramento` | 69-169 | 9.5-12.2 k / 4 | 1.5-2.8 k / 2 | 214-452 / 1 |
| `baltimore` (hulk), `yfd_2`, `dredge`, `lighter` (the barge Antares towed) | 41-160 | 6.6-7.2 k / 3 | 1.0-1.3 k / 2 | 138-222 / 1 |
| `bird_am` (6), `bird_avp` (2), `bird_asr`, `tug_sonoma`, `tug_bagaduce` (2), `tug_navajo` | 48-62 | 9.0-10.3 k / 4 | 1.4-1.9 k / 2 | 200-246 / 1 |
| small craft: `yard_tug` (3), `yard_tug_small`, `amc` (4), `pt_elco77` (12), `yg`, `yng`, `motor_launch_50`, `motor_whaleboat_26` | 8-36 | (6.4-7.4 k) | 0.9-1.5 k / 2 | 112-240 / 1 |

Budgets (capital hero <= 45 k / 8, destroyer hero <= 15 k / 5, far <= 600 / 1, small craft hero <= 2 k) are met with small craft drawn at
`heroLod` 1.  The Japanese launch force with its oilers (30 hulls) at far LOD: ~11 k triangles, 30 calls.  Build time in node (same code as the browser):
specs of all three files 10 ms, far LOD of all 103 distinct geometries 140 ms (0.8-3.5 ms each), one hero 26-46 ms, one mid 6-15 ms.

Part names: cruisers `turret1..5`, `foremast`, `mainmast`, `funnel1..4`, `catapult_stbd|port`, `crane_stbd|port|stern`, `aircraft`, `awnings`,
`ensign`, `jack`; destroyers `mount1..5`, `tubes1`, `tubes2`, `foremast`, `mainmast`, `funnel1`, `funnel2`; IJN `turret1..4`, `foremast` (pagoda),
`mainmast`, `mount1..3`, `tubes1..2`, `aircraft`, `aircraft2`, `midget` (C1 boats: hide it once the midget has been launched), `ensign`.
The IJN ensign is a part too (`ensign`); US ships follow the kit's colours-at-08:00 convention.  The Kongo class has no awnings (at sea).

Variants: `shaw_bow_blown_off`, `cassin_capsized`, `downes_burned` (every Mahan-class spec has all three; the names say whose they are),
`oglala_capsized`.  The capsize variants rotate the region `whole` (45 deg to starboard for Cassin, 88 deg to port for Oglala):
do not ALSO apply the same angle through the entity's `list` / `capsized` state.

### Components and presets added by `cat_common.js`

`cv_flightdeck`, `cv_hangar` (walls following the hull side), `cv_pillars`, `cv_funnel` (bent, downward-curved trunk), `cv_gallery`
(sponson + guns), `pagoda` (`tower: true` = Hiei / Tone style), `ttubes` (torpedo mounts, `shield` for IJN), `hull_number` (white digits on
both bows, from the atlas cells `d0..d9`), `kingposts`, `derrick`, `catwalk`, `cigar` (horizontal body of revolution), `sub_sail`,
`hullband` + `hullmark` (hospital-ship band and crosses), `dock_walls`, `davits`.  Guns: `12.7cm_twin_dd`, `14cm_shield`, `5in38twin`, `6in53`,
`13mm`, `8cm_aa`.  `TURRETS`: `36cm_twin`, `20cm_twin`, `8in55_triple`, `6in47_triple`, `6in53_twin` (spread into a `turret` item).
`merchantSpec(o)`: parametric auxiliary / merchant / small craft (raised forecastle / poop, stacked houses, funnels, masts with booms,
kingposts, guns, cranes, boats); `capsizeVariant(name, rollDeg, o)`; `carrierDeckSpots(fd, o)`; `skinRings(b, rings)`, `deckLine(...)`.
Historically sensitive constants are at the top of each class file (`CV_DATA`, `IJN_PALETTE`, `US_COMBATANT_LIST`, `US_COMBATANT_PAINT`,
`BOW_NUMBER_H`, `US_AUXILIARY_LIST`, `HOSPITAL`).

### Limitations

- The kit's hero hull is ~7 k triangles whatever the ship's size, so a 30 m tug at hero LOD costs as much as a destroyer hull: small craft
  carry `options.heroLod = 1` and should not be shown finer than mid (the ships system has to honour it; see the kit request in the report).
- Medium fidelity: silhouettes, proportions, armament, funnels, masts and paint; no hull-side detail beyond portholes, generic fittings.
- Floatplanes are the kit's Kingfisher in Japanese colours (stand-in for the E13A1 / E8N2 / E7K2); the SOC Seagulls of the US cruisers likewise.
- Region variants (Shaw's bow, the capsizes) stretch the triangles that straddle the cut and are meant to be seen through smoke.
- The midget submarine is a body of revolution around a thin kit hull; it is modelled awash, not diving.
- Ushio, Sazanami (Fubuki class) use the Asashio model and Shiriya a scaled merchant tanker (`options.standIn`).
- Not looked at in a browser: every US destroyer individually (they differ only in the bow number), night lighting of portholes.

### Reconstruction notes (assumptions to review)

- **Dimensions** (length, beam, flight-deck size, island side, funnel count) follow the research files; everything else - positions of
  turrets, funnels, masts, lifts, islands and gun sponsons as fractions of the length, deck heights, superstructure shapes - is from memory
  of general-arrangement drawings and photographs, not measured ("basis": interpolated).  Flight-deck heights (Akagi 20.2, Kaga 21.2,
  Soryu 12.8, Hiryu 12.9, Shokaku 14.2 m) and all draughts are estimates.
- **Deck letters**: ア カ サ ヒ as in the research; シ (Shokaku) and ス (Zuikaku) are medium confidence there - `CARDIV5_LETTERS = false`
  removes them.  Letter position (port side aft, read from astern) and size (6.5-7.5 m) are estimates.
- **Deck spots**: 42 spots at 5.3-5.6 m pitch is denser than the real deck loads (24-36 aircraft); with a real load the pack ends about
  amidships.  On the narrow Soryu / Hiryu decks adjacent B5N wings overlap in plan (the real decks did the same with tails under wings).
- **Soryu** has two funnels as stated in the research file (the brief did not specify).  **Arsenal greys** per ship (`IJN_PALETTE`) are a
  plausible assignment, not documented; carrier steel decks are painted grey, cruiser / destroyer decks linoleum brown.
- **AA fits** of the carriers (number and position of 12.7 cm and 25 mm mounts), Akagi's and Kaga's after casemates, the Kongo class's
  secondary battery and boats are indicative.  Tone and Chikuma share one model; Kagero and Asashio differ only in beam and bridge.
- **Type C1 mother boats** carry the midget in cradles aft (part `midget`); **Type B1** boats show the hangar and catapult forward.
- **Oilers**: one requisitioned-tanker class, 160 m overall (research: about 153 m between perpendiculars), deep laden, grey.
- **US cruisers**: Brooklyn class with 8 single 5in/25, St. Louis / Helena with four twin 5in/38 houses and the mainmast directly abaft the
  second funnel; turret III of the Brooklyns trained aft; New Orleans class with the hangar abaft the catapult towers; Omaha class with
  twin turrets, two tiers of bow casemates, four funnels.  Light AA (1.1in, 3in/50, .50) is indicative.  No radar on any of them.
- **US destroyers**: Farragut and Mahan with five 5in/38 (two shielded forward), Mahan with the raised centreline tubes and tripod foremast,
  Porter with four twin houses and two tripods, Bagley type with the single trunked funnel and four quadruple mounts; white bow numbers
  1.15 m high (`BOW_NUMBER_H`; size and exact position are estimates).  All in Measure 1 5-D (`US_COMBATANT_PAINT` to switch a ship to 5-S).
- **Flush-deckers**: destroyers with four funnels and four triple tubes; light minelayers (DM) with four funnels, mine tracks and a deck
  load of mines, no tubes; fast minesweepers (DMS) with three funnels and sweep gear; seaplane tenders (AVD) with two funnels and a long
  bridge house.  Allen (Sampson class) is the flush-decker model with a raised forecastle.
- **Auxiliaries**: Vestal (tall thin funnel, two tall masts, kingposts), Neosho (T3 tanker: bridge forward of amidships, funnel aft,
  catwalks), Curtiss (high forecastle hull, one big funnel, hangar block, stern crane, two side cranes), Oglala (slab-sided passenger
  steamer house, one thin funnel), YFD-2 (160 x 38 m as in the research file - the brief said about 180 m - U section with 14.5 m wing walls)
  are individual; the rest are families of `merchantSpec`.  **Solace has ONE funnel here** (the liner Iroquois had two; I believe one was
  removed in the 1940-41 conversion - low confidence), three red crosses per side and one on each side of the funnel (number unverified).
- **Paint**: Measure 1 for auxiliaries, black submarines, PT boats and Taney light / Navy grey, yard craft dark grey, dredge Turbine with
  buff upperworks, ships' boats #6F7376 - per the research file where it says anything, otherwise estimates.
- **Stand-ins / generic**: Rigel is shown part-stripped (she was converting); Baltimore is a bare hulk with a shed; YG-17, YNg-17 and the
  dredge are schematic.  50-ft motor launch and 26-ft whaleboat are decked-over hulls with thwarts, not open boats.

## System

The ships system proper: where every ship is, what state she is in and what is drawn of her at sim time `t`.
Files: `index.js` (rendering system, id `ships`, update order 12), `fleet.js` (renderer-free logic: entities, motion, capsizes, lists
for the battle plan), `fleet_generic.js` (parametric stand-in specs for classes not in the catalogue), `fleet_catalogue.js` (tolerant
loader for `classes/*.js`), `data/ships.json` (the runtime ship list, generated), `tools/shp-build.mjs` (generator: research -> data,
with position verification), `tools/ships-check.mjs` (node checks).

```
node --import ./tools/node-three.mjs tools/shp-build.mjs            # research/*.json -> data/ships.json (prints the corrections)
node --import ./tools/node-three.mjs tools/ships-check.mjs [--kit]  # tables + assertions; --kit builds every model spec headless
node tools/shot.mjs --out a.png --sys sky,terrain,ocean,ships --t 08:30 --look oklahoma,400,150,12
   URL: shipsgeneric=1 (ignore the catalogues)  dockdry=0|1 (default 1: Dry Dock No. 1 dry)  shipslod=0|1|2  shipslines=0
```

### Public API

```js
const ships = app.getSystem('ships');
ships.getShip(id) -> entity | null        ships.list('us' | 'jp' | null) -> entity[]
ships.fires    // Fire[]   (ARCHITECTURE 7; attach = ship id, local = model space; plus 3 unattached oil-on-water fires with pos)
ships.aaSites  // AASite[] { id, attach, local, caliber, activity: [[t, 0..1]], rate }  (<= 6 per ship, from the model's anchors.aa)
ships.hits     // [{ id, t, kind: 'torpedo'|'bomb'|'near_miss'|'crash'|'magazine', targetId, side, local, pos (world, resolved at t), size, surface, note, confidence }]
ships.voyageTrack   // [{ t, lat, lon, x, z, courseDeg, speedKn, event }] Hitokappu Bay -> launch area (for the map; x/z use an unwrapped longitude)
ships.force         // Kido Butai guide: centre(t, out), velocity(t, out), course(t), speed(t), event(t), knots
ships.docks         // [{ id: 'drydock1', x, z, axisDeg, length, width, floorY, blocksM, water: [[t, y]] }]   ships.fleet.dockWater(id, t)
                    // at init the system hands these to ocean.setDryRects(...) so the sea is shut out of the dock (see "Dry Dock No. 1")
ships.berths / ships.berth('F-7')   // research berth table in world metres { id, x, z, headingDeg, note, confidence }
ships.places        // launch point, recovery area, Enterprise (estimate), harbor landmarks - also registered as place entities
ships.sources       // { shipId: 'catalogue' | 'generic' | 'bare' }      ships.stats // { ships, visible, hidden, lods: [hero, mid, far], builds }
ships.fleet         // the renderer-free fleet (same lists, byId, notInScene, setAnchors, buildLists)
```
The battle system reads `fires`, `aaSites`, `hits` at its init (ships is initialised before it). No events are emitted.

**Entity** (registered in `app.registry`, kind `ship`): the ARCHITECTURE section 6 fields plus
`state(t)` -> `{ heading, speed (m/s), speedKn, list, trim, sink, capsized 0..1, afloat, underway, pitch, roll (incl. seaway), depth, submerged, aa (0..1) }`,
`localToWorld(t, [x,y,z], out)`, `worldToLocal(t, v, out)`, `isActive(t)` (false for a submerged or not-yet-released submarine),
`anchors` (the kit's, once the model is built; a dimension-based fallback in node), `rec` (the raw record), `model` (Object3D), `ship` (kit `ShipModel`),
`track` (`KnotTrack` | null), `moves`, `draught`, `classId`, `info` (hull, class, berth, commander, casualties, fate, confidence ...).
Renderer-free use: `const fleet = await createFleet(app)` (`app` = `createNodeApp()`); helpers `footprint(e, t, inset)`, `quadsOverlap`, `HULL_SAMPLES`, `KnotTrack`, `keyAt`.

### data/ships.json (generated - edit the research or the tables in tools/shp-build.mjs, then re-run)

`meta`, `classModules` (catalogue modules present at generation time - the browser cannot list a directory: re-run the generator or add the
name after adding a class file), `docks`, `berths`, `places`, `fires` (unattached), `kidoButai { guide, baseCourseDeg, track }`, `voyageTrack`,
`corrections [{ id, kind: 'nest'|'berth'|'track'|'ashore'|'unresolved', dist, t, reason }]`, `ships[]`:

```js
{ id, name, hull, side: 'us'|'jp', type: 'BB'|'CA'|'CL'|'DD'|'DM'|'DMS'|'AVD'|'CV'|'SS'|'AO'|..., typeName, classId, className,
  options: { template, layout, funnels, flightDeck, islandSide, palette, commissioned, armed, midget ... },   // for the generic stand-in
  length, beam, draught, berth, x, z, headingDeg,                       // corrected berth pose (world metres, bow direction)
  research: { lat, lon, x, z, headingDeg },                             // the uncorrected research position
  mooring: { kind: 'quay'|'pier'|'buoy'|'nest'|'drydock'|'floating_dock'|'anchor'|'underway'|'cargo'|'ashore', with, order, side, abreast, dock, note },
  track: [{ t, x, z, headingDeg, speedKn, astern?, straight?, depth?, note?, basis? }],   // ships that move
  formation: { dx, dz, lagS },  seaway: { rollDeg, pitchDeg, heaveM, swellFromDeg },   // Kido Butai (earth-frame offset from Akagi)
  attach: { to, local, headingOffset },                                 // deck cargo, ships in the floating dock, the towed lighter
  state: [{ t, listDeg (+ starboard), trimDeg (+ bow down), sinkM, capsized? }],  capsize: { showM, shiftM },  groundedAt,
  variants: [{ t, name, dur }],  hits: [...],  fires: [{ t0, t1, local, radius, intensity, smoke, plume }],  aa: [[t, 0..1]],
  active: [t0, t1], inScene: false (listed only), casualties, fate, info, basis, confidence }
```
Times are `HH:MM:SS` Hawaii time of 7 December (other days `YYYY-MM-DD HH:MM:SS`).

### How positions were verified (tools/shp-build.mjs)

The terrain the app draws is the present-day raster (8 m per pixel) with the 1941 shoreline corrections of
`assets/geo/harbor1941.json` burnt in by `HeightField` (generator + checks: `tools/h41-build.mjs`, QA plots: `tools/h41-plot.py`):
the Missouri pier and the landings on Ford Island's south-east shore, the wartime wharves on its north-west side, 1010 Dock on the
researched line, the repair-basin slips and piers of the 1953 sheet, the Submarine Base pier front, both dry docks.  Bake order:
`h41-build` -> `ins-check --write` -> `shp-build`.  What the mask still gets wrong is corrected by the generator, which: (1) rebuilds every nest side by side from the nest order (centre spacing = half beams + 2.6 m between big ships,
1.6 m otherwise); (2) moves each moored group by the smallest translation that puts every hull in water (2 m margin), clear of the hulls
already placed and - for ships that had to move anyway - clear of the channels other ships will use; (3) lets track knots near a
corrected berth follow it, snaps knots whose hull would touch land to the nearest clear water, and adds way-points where the
interpolated path would cross land or another hull (side chosen once per obstacle); (4) gives a ship leaving a nest or quay a straight
"slide" knot along her own heading (1.25 ship lengths, ahead or astern, whichever is clear) and casts her off early enough to gather
way; (5) limits heading changes between knots to 2.2 deg/s (1.1 deg/s for hulls over 150 m); (6) lays tug Hoga alongside Oglala and
Nevada from their settled tracks. Every change is listed in `corrections` with its reason.
Berth corrections after the 1941 terrain corrections (22 hulls, largest 21 m; before them 57, median 30 m, largest 171 m): none on Battleship
Row (California, Neosho, Maryland + Oklahoma, Tennessee + West Virginia, Arizona + Vestal, Nevada all lie at the research
positions, one line on 231.5 deg, inboard hulls 13 m off the quay line), none at 1010 Dock, in Dry Dock No. 1 or on Ford Island's
north-west side, none at the Submarine Base quay (PT-20 .. PT-25, Sumner, Pelias).  Still moved: Castor 21 m (Merry Point),
Nokomis 15 m, Rigel 12 m and Sacramento's nest 9 m (laid alongside the two narrow piers their berth points lie on), Pyro 12 m
(West Loch), Argonne + Tern and Ramapo 9 m, the rest (Dolphin, Thornton, Pruitt + Sicard, Cockatoo, Bagley, San Francisco, Grebe,
Osceola, Crossbill, Reedbird, PT-23) 3-6 m - all off a quay wall the 8 m mask draws a few metres too far out.  Swan stands hauled out on the cradle of the marine railway (12.6 m from
her research point, on the centre line between the two narrow piers).  PT-26 / PT-28 stand on pier ground 5-6 m from theirs.

### Motion and state model (fleet.js) - all pure functions of t

- **Tracks**: cubic Hermite through the timed knots, C1 in position and heading; zero velocity at knots with `speedKn: 0`; tangents
  clamped to 1.5 x the shorter neighbouring chord (no overshoot); `straight` knots move along the ship's own heading.
- **Kido Butai**: guide (Akagi) on the researched legs (course / speed per leg, corners rounded over 150 s); every ship keeps its
  earth-frame offset from the guide and all ships turn together (research: "rotate headings, not the pattern"), each with a 0-14 s lag.
  Before 7 December the guide follows the voyage track. Supply group, Midway unit and the scouting submarines are listed, not placed.
- **Seaway**: roll / pitch / heave as two beating sines; pitch period 0.55 sqrt(L) s, roll period 2.6 sqrt(B) s; amplitude from
  `seaway` scaled by the angle between the ship's head and the swell (from 050 deg): carriers roll up to 10 deg in the beam swell on
  course 180 and about 4 deg while launching on 070. Harbor ships do not move.
- **Capsizing** (Oklahoma, Utah, Oglala): roll about the waterline centre while afloat; between 55 and 115 deg of list the hull settles
  until only `showM` of it stands above water (upperworks in the mud), sliding `shiftM` toward the low side. `capsized` = smoothstep(40, 100, |list|).
  `showM` is measured to the rounded bilge (superellipse of exponent 4), not to the corner of the hull's bounding box: with the box
  corner the wrecks lay 2-3 m too low (Oklahoma showed 3.4 m instead of 5.5 m and her starboard screw stayed under water).
- **Dry Dock No. 1**: keel on the blocks (`floorY + blocksM`) until the water in the dock (`docks[].water`) would float the ship.
  The dock record is the researched head and caisson (the points the installations system builds the dock from).  The dock is dry
  by default (`fleet.options.dockDry = true`): the basin is cut into the terrain, the installations system draws floor, altars,
  keel blocks and caisson, and at init this system calls `ocean.setDryRects([{ id, x, z, axisDeg, length, width, floorY, water }])`
  so the sea is not drawn inside; from 09:20 the ocean draws the rising water level in the dock (-10.4 -> -4.6 m by 09:45).  At
  that level Cassin (draught 3.6 m) is afloat and rolls 45 deg against Downes, who stays on the floor (flooded: `sinkM` 0.8);
  Pennsylvania (9.2 m) stays on the blocks.  `?dockdry=0` floats the three ships at sea level (no ocean system: dry as well).
- **Attached**: PT boats on Ramapo's deck, Shaw and Sotoyomo on the blocks of YFD-2 (they sink with it), the lighter towed by Antares.
- **Submarines**: `track[].depth` submerges the hull; `isActive` is false below 6 m and outside `active`.

### Rendering (index.js)

Models: catalogue spec for the ship id, else for its `classId`, else the generic template of `fleet_generic.js`, else a bare hull
(logged once at init; a catalogue model more than 8 % off the ship's length is replaced by the generic hull). Far LOD is built at
init, mid / hero lazily (at most two builds per frame while playing; all at once after a seek). LOD by `pickLod` with 8 % hysteresis;
ships under 1.6 px are not drawn. Per frame: transform from `state(t)`; hull shudder (damped roll + heave for 4 s after each
documented hit, bow lift during the magazine explosion); wreck variants blended by `(t - variant.t) / dur` (quantised to 1/24);
soot from the integrated fire history through `setDamage`; ensign and jack hidden before 08:00 on ships in harbor; mooring lines
(breast lines between nest neighbours; for a ship at a researched berth F-n / B-n / S-n four lines from her bow, forward, after
and stern chocks to the nearest bollards of that berth's mooring quays or wharf - `installations.data.quays[].blocks`; lines to the
quay wall where the terrain has one within 26 m; bow / stern lines to instanced mooring buoys otherwise) drawn within 1.3 km and
parted when a ship gets under way, capsizes or sinks.

### Hero-quality round - what the system does now (index.js)

- **LOD floor per ship**: `SHIPS[id].options.heroLod` (catalogue; 1 for small craft, 0 for the midgets since r5) is the finest level ever shown; generic
  stand-ins under 40 m get the same floor. A yard tug in close-up is its mid LOD (564 triangles, 2 calls).
- **Build staggering**: while playing, a frame spends at most `BUILD_BUDGET` = 2 build units (hero = 2, mid = 1), i.e. never more than
  one hero build in a frame; on a frame that needed none, the nearest ship within 1.6 x its next switch distance has its finer level
  built ahead of time, so the switch itself costs nothing. A seek or a camera cut still builds everything it needs at once.
- **Night**: `setShipLights(t < 07:58 ? 1 : 0)` - peacetime lighting until the attack, blackout after (also the following night).
  `harbor_lights`: one additive `THREE.Points` draw call (night only; `ships.lights.points`) with the anchor lights (forward and aft;
  one light for craft under 50 m) and two quarterdeck / gangway lamps (ships over 140 m) of every US ship that lies still until the
  blackout; 2-7 px, dimming with distance. `?shipslights=0` removes it. Japanese ships show nothing (palette `lights: 0`).
- **In-port outfit as a function of t**: `boomboats` shown while |list| < 2.5 deg, sink < 0.6 m and the ship has not moved; `awnings`
  struck from the moment a ship first moves (Nevada 08:40); ensign and jack as before (08:00).
- **Steam and funnel haze through `fx.addEmitter`** (first update, when the fx system is present; `?shipsfx=0` to switch off; ids
  `ships_steam_<id>_launch|recovery`, `ships_funnel_<id>`): wind-indicator steam at each carrier's `anchors.windSteam` from 05:52 to
  06:22, 07:05 to 07:32 and 10:10 to 13:30; thin funnel haze for the carriers, Hiei, Kirishima, Tone, Chikuma, Abukuma (steady
  emitters: right at any date); funnel smoke for US battleships / cruisers with a track and Monaghan, Helm, Ward, Blue, Aylwin from two
  minutes before they move until a minute after they stop. 32 emitters in all (tunables `WIND_STEAM`, `FUNNEL_HAZE`, `FUNNEL_US`).
- **Soot** (kit material): burnt zones are char with patches of scorched steel / burnt paint instead of flat black.

### Performance (ships only, tier `high`, 1280 x 720, tools/shot.mjs on the shared software-GL box)

| view | draw calls | triangles | budget |
|---|---|---|---|
| whole harbor from 3 km (126 ships drawn: 124 far, 2 mid) | 119 | 39 k | 140 / 1.2 M |
| Battleship Row from 600 m (72 mid, 54 far in the harbor) | 62 | 79 k | 90 |
| Battleship Row from 300 m (5 hero, 68 mid, 53 far) | 74 | 178 k | - |
| Kido Butai from 2 km (18 ships, 17 far) | 5 | 6 k | 60 |

(Re-measured after the hero-quality round by counting the visible, in-frustum meshes of the ships group; the night `harbor_lights`
Points add one call before 07:58 while it is dark. Update cost 0.1-0.8 ms per frame in every assembled shot of the round.)

Init 0.4 s alone (0.9-1.5 s with sky, terrain and ocean loading beside it on the busy machine): far LODs of 152 ships, entities,
lists, 246 static + 44 partable mooring-line sets (one merged mesh + one small mesh per ship that can leave), 67 instanced buoys.
Per frame: one pose evaluation per ship (a few hundred microseconds in total); vertex buffers are rewritten only when a variant
amount, a soot level or a flag changes. Tunables at the top of `index.js`: `CULL_PX`, `LINES_RANGE`, `SHUDDER`; in `fleet.js`:
seaway periods, capsize thresholds, `AA_RATE`; in `tools/shp-build.mjs`: gaps, margins, `CAPSIZE`, `EXTRA_STATE`, `FIRE`, `AA_OVERRIDE`,
`EXTRA_KNOTS`, `ASSIST`, the dock record.

### Third round (sa3) - cut stalls, draw calls, the Kido Butai track

- **Incremental builds** (kit): a level is built by a generator (`buildLodSteps`: hull shell, decks, bulkheads, appendages, then
  one step per spec item); `buildLod` runs it to the end, `stepLod(cls, lod, ms)` / `ship.buildAhead(level, ms)` advance it by
  about `ms` milliseconds (at least one step) and return true once it is ready; `ship.isReady(level)` says whether the class
  geometry exists. Same code, same order: the geometry is identical to a build at once. The largest single steps are a hull
  shell (15 - 60 ms on the shared box) and the biggest components (deckhouse / casemate / gun groups, up to ~15 ms).
- **Build budget in the live loop, cut frames included**: a live frame (`app._live`, not `manual` / `capture`, after the
  first 4 frames) builds at most `BUILD_BUDGET` = 2 units (hero 2, mid 1; a level whose class geometry a sister or the prefetch already built
  costs `READY_COST` 0.25: its meshes, and before 08:00 the private buffers that strike the colours, are not free - a live
  co_row cut made 41 such levels visible in one 979 ms frame on the loaded box before this), biggest ship on screen first; the others keep the level they have (far always exists) and get theirs in the next
  frames. Tool-stepped frames (screenshots, capture, the warm-up behind the loader) still build everything a frame needs at
  once, so they are exact. `stats.deferred` counts the ships left waiting.
- **Prefetch** (`?shipsprefetch=0` switches it off): on frames that built nothing and are not cuts, `PREFETCH_MS` = 4 ms of
  incremental building for the levels the coming views need - the core's `app.prefetch` hook when it exists (`{ sim, position,
  fov, quaternion? }` or an array; accepted shapes in `_nextViews`), else the director's pure `evaluate()` at the end of the
  current shot and at the start, middle and end of the next one (`PREFETCH_AT`), in that order, biggest on screen first, ships
  outside the view cone skipped; several entries per frame while the slice lasts (a sister's level only needs its meshes).
  The queue is rebuilt when the shot changes. Live check (`tools/sa3-probe.mjs`, low, loaded box): 30 frames of co_harbor
  before the cut to co_row left 5 builds + 8 deferred on the cut frame (17 ms), all levels shown two frames later; without
  the budget the same cut was one 500 - 980 ms frame. With nothing queued, the nearest ship the camera
  is approaching gets its finer level (the earlier anticipation). Prefetched levels stay hidden until shown, so a frame never
  depends on whether prefetching ran (proof: identical screenshots with and without it, see the sa3 report).
- **No hero off screen**: a ship outside the view cone (half diagonal + her angular size + 3 deg) is drawn at most at mid -
  she may still cast into the frame's shadow map. A long lens had put 32 heroes into br_first_bomb's first frame, of
  which 7 meshes were on screen (and 197 k shadow-pass triangles).
- **Shadow casters**: the hero level casts from every surface; the mid level only from `steel` (deck planking lies inside the
  steel silhouette, cut-out rails and decals are too fine at mid distance) - 3 shadow-pass calls per mid ship became 1. Ships
  under 70 m cast no shadow beyond 350 m (`SMALL_SHADOW`; `ship.setCastShadow(on)` in the kit).
- **Far batch** (`?shipsbatch=0` switches it off): the far level of every harbour ship is also an instance of one
  `THREE.BatchedMesh` (`ships_far_batch`, the shared `far` material, one geometry per class key); a ship shows her far level
  from the batch while she has the shared material and geometry, and her own far mesh once she has private materials (soot)
  or geometry (a wreck variant). One draw call with `WEBGL_multi_draw` (Chrome / Edge / Safari); without the extension three
  issues the draws in a loop (no state changes between them). The Kido Butai keeps its own meshes (moving, 400 km away).
- **Kido Butai guide C2**: `force.centre(t)` rounded the legs' corners with three delta taps (0.25 / 0.5 / 0.25 at -75, 0,
  +75 s): continuous but with velocity steps - 10 m/s in one instant at 05:50:00 and 07:05:00, a 25 g jolt for every aircraft
  standing on a deck (`tools/bt2-jitter.mjs --match akagi --deck`). Now a triangle kernel of half-width 112.5 s, integrated
  exactly (Simpson per linear piece): same first moment, so the corner apexes at the knot times and the straight legs are
  unchanged; inside +-112 s of a corner the track lies up to 80 m from the old one; the largest acceleration of the guide is
  0.018 g (a 24-knot carrier turning). Deck aircraft now peak at the flight kit's own values (< 3 g, in the air).

Measured (`node tools/sa3-cuts.mjs --fast 250`, tier high 1920 x 1080, RASTERIZER_DISCARD, manual mode - so every cut still
builds what prefetching left undone at once; `--fast 250` grants the previous shot 250 prefetch slices, about 1 s of building,
less than a viewer's 10 s shot gives it; one run each on a box at load 20 - 33, so read the ms as rough):

| shot (doc s) | ships cut ms before -> after | builds on the cut | ships draw calls main / shadow before -> after | shadow-pass tris |
|---|---|---|---|---|
| co_harbor (9) | 74 -> 4 | 5 -> 0 | 124 / 45 -> 44 / 16 | 76 k -> 71 k |
| co_row (16.5) | 124 -> 14 | 8 -> 2 | 65 / 133 -> 42 / 42 | 145 k -> 123 k |
| co_arizona_band (26) | 418 -> 149 | 19 -> 5 | 122 / 21 -> 104 / 19 | 110 k -> 110 k |
| br_first_bomb (626.8) | 930 -> 17 | 52 -> 19 (mid) | 7 / 75 -> 2 / 22 | 219 k -> 61 k |
| tr_church (597) | 7 -> 1 | 0 | 66 / 30 -> 57 / 24 | |
| br_cockpit (672.8) | 13 -> 0.5 | 0 | 133 / 79 -> 78 / 30 | 98 k -> 89 k |
| fs_chain (329.4) | 11 -> 0.7 | 0 | 131 / 77 -> 64 / 23 | |
| co_black (46.5) | 148 -> 1 | 2 -> 0 | 66 / 134 -> 41 / 40 | 153 k -> 117 k |
| br_harbor_burning (894.8) | 19 -> 2 | 0 | 135 / 60 -> 61 / 22 | |

Every listed frame is now within the ships budget of 140 calls including shadows (worst 123, co_arizona_band: 85 ships at
mid). Neutrality: the same frames with `?shipsbatch=0&shipsprefetch=0` (low, 960 x 540): br_cockpit identical, fs_chain
max 2 levels, co_harbor one pixel off by 21 levels (batched matrices vs object matrices).

### Checks (tools/ships-check.mjs) - last run: 0 failures, 0 warnings

Ship count by side and type (167 records: 124 US, 43 Japanese; 152 in the scene); every static hull in water (13-point hull pattern);
every moving ship in water at every 10 s sample 05:00-11:00 with max speed, turn rate, least depth and path length per ship; no two
hulls intersect at any sample (footprints inset 0.6 m; hosts and their deck cargo / docked ships and the midgets excepted);
Battleship Row order and inboard / outboard pairs with gaps; Pennsylvania astern of Cassin and Downes inside the dock rectangle; Shaw
on YFD-2; capsize / sinking table (Oklahoma 151 deg by 08:08, Utah 165 deg by 08:12, Oglala 90 deg at 10:00, Arizona on the bottom
by 08:20); Nevada's sortie table and her two groundings; Monaghan and Ward against their midgets; Kido Butai course 070 / 24 kn in
both launches, 221 nm north of Kahuku Point at 06:00; torpedo hits = research total (19); list shapes for the battle plan; `--kit`
builds every model spec headless (stub canvas) and compares model length with the record.

### Known limitations

- Wakes are the weapons system's (from `getVelocity`); there is no bow wave or hull-side foam in the ship model itself. No gangways (brows) to the quays or the dock side.
- Lights: far-LOD hulls show no lit ports (the `harbor_lights` points carry the night look at a distance); US ships under way before the
  attack (Ward, Condor, Antares, Helm) show the lit ports of their class model although they would have been darkened or dimmed.
- The LOD staggering and the anticipatory builds only run in the live loop; the screenshot tool (`manual=1`) builds everything a frame
  needs at once, so that path has not been timed in a browser.
- Hawsers to the mooring quays need the installations system (its `data.quays`); without it the Row falls back to mooring buoys.
- The gap between an inboard battleship and her quays is the research's 13 m from the quay line (8.5 m of water between hull and block).
- Cassin floats level before she rolls (her list is a keyframe track, not hydrostatics); bombs that fall in the dock splash like any other until fx / weapons ask `ocean.dryLevelAt(x, z)`.
- Seaway motion is the fleet's own deterministic function; it is not tied to the ocean system's surface (`heightAt`), so a hull can sit a little proud of or deep in an individual wave.
- LOD changes pop (no cross-fade). The hull shudder is drawn only; it is not part of `state(t)`.
- Harbor tracks are the research's dead-reckoned legs (destroyers at up to about 30 kn in the channels); only their geometry was made consistent with the terrain and with each other.
- Cassin's roll against Downes is the entity's list (45 deg), not the catalogue's `cassin_capsized` variant; Shaw's severed bow and Downes's burnt state use the catalogue variants when present.
- `crew` is null everywhere (the research gives casualties, not complements).

### Reconstruction notes (system) - everything below is `basis: interpolated` or a schematic choice

- **Berths**: 22 berth corrections (largest: Castor, 21 m); see `corrections` and the list above.
  Swan is drawn level on a cradle with her keel 3.3 m above the water (interpolated).
- **Dry dock**: floor at -10.4 m, blocks 1.4 m, flooded from 09:20 to -4.6 m by 09:45 (level and rate are estimates; the research gives "being flooded" at 09:20); Downes kept on the floor by `sinkM` 0.8.
- **Capsize geometry**: `showM` (Oklahoma 5.5, Utah 4, Oglala 3.4) and `shiftM` (8, 6, 3); list timelines are the research's.
- **States the research leaves open**: Shaw (list -6, trim +5, sink 3 after the explosion), YFD-2 (list 5, sink 5), Sotoyomo, Downes (list 3), Nevada's trim by the head (1.0-1.4 deg).
- **Hits**: records with a count are spread 28 s (torpedoes) or 16 s (bombs) apart and 7 % of the length apart; positions from `alongFrac`, torpedoes 3.4 m below the waterline on the named side, bombs on the deck, near misses 10-24 m off the side. The torpedo that ran under Oglala is recorded once, on Helena.
- **Fires**: start / end from the research; radius, plume height and blackness from the table `FIRE`; three burning-oil patches on the water off Arizona, West Virginia and Tennessee.
- **AA**: first rounds between 07:58 and 08:05 (hashed per ship), 0.8 in the first wave, a lull at 0.2-0.25 from 08:35, 0.9-1.0 from 08:55 to 09:40, silent by 10:10; cut off for ships that capsized, sank or were abandoned (`AA_OVERRIDE`).
- **Tracks**: slide knots, early cast-off times, heading-rate limit, way-points added to pass land and hulls; Ward's 06:12 knot (clear of Antares) and her patrol after 07:55; Solace's way-point west of Vestal; Hoga laid alongside Oglala and on Nevada's port bow; Condor starts at sea.
- **Midgets**: I-20's boat is laid 75 m off Ward's starboard beam at 06:45 on course 020 at 5 kn (the two dossiers disagree by about 1 km); I-22's boat follows the channel way-points submerged and uses the in-harbor positions suggested in `us_ships.json`; I-16's and I-18's boats exist only at their release; I-24's (Ha-19) to 18:00. Mother submarines lie surfaced at the release points until five minutes after release.
- **Steam and funnel haze**: the wind-indicator steam is on for the whole of each into-the-wind leg (05:52-06:22, 07:05-07:32,
  10:10-13:30); opacity and length are judged by eye. Funnel haze strengths (thin grey for the oil-fired Japanese ships at 24 kn,
  heavier for US ships raising steam in a hurry) are estimates; destroyers of the Kido Butai and US auxiliaries get none.
- **Kido Butai, the wait in the recovery area** (09:00 - 10:10): the research gives one position for the whole wait, which drew the
  force stopped dead for 70 minutes (no wake). `tools/shp-build.mjs` now inserts two knots (`basis: interpolated`): the guide steams
  north on 000 at 10 kn until 09:32:30, comes back on 180, is at the researched point at 10:05 and holds there until 10:10 - from
  10:06 on position, velocity and course are exactly as before, so the recovery is untouched (first- and second-wave checks unchanged).
  It stays 180 - 186 nm north of Kahuku Point, inside the researched band.
- **Kido Butai**: swell from 050 deg; seaway amplitudes by type (carriers roll 10 deg, pitch 1.5 deg peak); turn lag 0-14 s per ship; supply groups, the Midway unit and I-19 / I-21 / I-23 are listed but not placed. `enterprise_tf8` (21.35 N 161.82 W) is an estimate from "about 215 nm west of Oahu".
- **Deck cargo and others**: PT boats on Ramapo's deck at 4.7 m + their draught; PT-26 and PT-28 on dry ground beside her; the lighter towed by Antares rides 180 m astern as a rigid tow; mooring-buoy positions are schematic.

### fs3 reconstruction notes
- The midget's reaction to the ram (heel ~50 deg away from the stem, 9 deg down by the head, 0.5 m shove) is interpolated from
  "rammed a glancing blow at the conning tower, rode over it"; the track (battle3) carries the rest (depth 0.3 -> 1.8 m by 08:43:15).
- The stern lift from Monaghan's own depth charges (~1.3 deg, damped in ~3 s) follows the record ("which lift her stern") in
  amplitude chosen by eye; Ward's depth charges at about 06:46 lift her stern the same way (same rule).

## Round 5 fixes (fb5)

- Midgets (`i16_tou` .. `i24_tou_ha19`): `heroLod: 0` (was 1) - the hero LOD (body of revolution, sail, scope, net-cutter wire;
  6.9 k triangles / 2 calls) is drawn near the camera in fs_midget / fs_ward_* / fb_curtiss / fb_ram; only one or two are ever close.
- `i20_tou` track (tools/shp-build.mjs): at 03:40:40 - 03:44:10 it runs at periscope depth (2.2 m: only the scope shows, with the
  weapons system's feather) 42-51 m off Condor's starboard bow (warnings.md: periscope sighted close aboard at 03:42), then goes
  down (3.6 m); at 06:30 it is 1,370 m (1,500 yd) on Antares' starboard quarter at 150 deg relative (was 3.1 km astern), and
  closes Ward's hit point (06:45, unchanged) at about 1 kn. **Reconstruction note**: which boat Condor saw is unknown; the 06:30 -
  06:45 speed follows from the two researched positions (Antares' quarter at 06:30, Ward's hit at 06:45), not from a source.
- Nevada: second fire `fire_nevada_2` (09:00:22 - 14:00, local z = mean of the forecastle bomb hits, -60 m): the forecastle fire
  after the three forecastle hits (wave2.json; us_ships.json state 09:05). `fire_nevada_1` (09:05, amidships) unchanged.
  shp-build `EXTRA_FIRES` holds such fires; they are appended after the state-log fire so existing fire ids do not move.
- Japanese class strings: `className` without the bracketed history (`Akagi`, `Kongo`, `Fubuki` ...); the bracket is in
  `classNote` and `info.classNote` (the label read "Akagi (converted Amagi-class battlecruiser, rebuilt 1935-38) aircraft carrier").
- Kido Butai seaway (shp-build `SEA`): pitch / heave raised (CV 3.5 deg / 2.0 m, BB 3.0 / 1.8, CA 4.0, CL 4.5, DD 5.5); roll
  amplitudes unchanged. kido_butai.md 5.1: rough sea, heavy swell, decks tilting up to 15 deg.
- Formation spacing (`fleet.js FORMATION_SPACING`): the formation offsets (the LAUNCH disposition, 5-7 km) are drawn at 0.21 of their
  size (about 1.5 km between carriers, kido_butai.md 'Crossing formation', low confidence) until 1941-12-06 18:00 and open out to
  the launch box by 1941-12-07 02:00 (interpolated). Pure function of sim time.
- Hull shader (`kit_materials.js`, steel / far): the deep bottom (model y < -1.5 m) carries long fore-and-aft fouling / oil streaks
  and mottled growth (darkens up to 85 %). It shows in the dry dock; it does NOT reach the capsized hulls (g3-02 not fixed): renders
  of br_okla_over at medium and high (08:08) still show Oklahoma's upturned bottom as a flat red slab - apparently the capsized
  region variant bakes the roll into its vertex positions, so `vShipPos.y` of the bottom is positive there. A fix needs the
  pre-roll model coordinates as an attribute (or the capsize applied as a transform).
- Not done: darkened-ship lighting for ships at sea before sunrise (g1-17: lit ports are baked per class); the capsized hulls'
  waterline edge still aliases (no foam / oil fringe).
- Darkened at sea (`index.js DARKENED_AT_SEA`: ward, condor, antares): built from a `:dark` copy of their class with palette
  `lights: 0` - no lit ports, windows or lamps (g1-17; the README limitation above no longer applies to them). Costs one extra class
  build each (only the LODs actually drawn are built).

## Round 6 fixes (fw6)

- **Exposed underwater body (g3-02).** `kit_materials.js` (steel and far kinds): a new varying `vShipWY` (the fragment's height
  above the sea: `modelMatrix` x position, with `batchingMatrix` for the far batch, plus the shared `uOrigin.y` as `uPhsOrigin`)
  selects the plating that is BELOW the boot top in the model frame (model y < -1..-3 m) and ABOVE the sea in the world: the
  upturned bottoms of Oklahoma and Utah, Oglala on her side, Cassin rolled over. There the anti-fouling is drawn dried and dull
  (x 0.47 / 0.40 / 0.38), with 10-20 m fouling / rust patches, plating butts every 7.3 m and strake seams every 2.4 m
  (anti-aliased with `fwidth`, faded under a pixel) and a wet, oil-black band up to about 2.4 m above the water with a ragged edge
  (lower roughness 0.5 there: a wet sheen). A ship floating upright never shows it (her underwater body is below the sea).
  The r5 fine streaks stay for close views. Why r5's attempt never showed: at the grazing angles of the film the 1.8 m-wide
  streaks averaged to a flat colour; the fix works with large shapes and height above the water instead.
- **Awnings on a rolling ship (g3-09).** `AWNING_LIST_MAX = 30` (index.js): the awnings of a ship whose researched state lists
  past 30 deg are hidden while `|list| >= 30` (Oklahoma from about 08:00:30); they no longer stand up like white boards.

## Round 6 follow-up (fw6b)

- **Exposed bottom at the waterline (g3-02).** `phsFilm` (kit_materials.js): the last ~0.7 m of an exposed underwater body above
  the sea (same `expo` mask as r6) is awash - near-black and glossy (roughness 0.14), so it mirrors the sky like the sea and the
  hull's waterline edge has less contrast. The geometric edge itself still aliases at medium (no MSAA): that needs an AA pass (post).

## Round 7 (sh7) - detail and quality pass

All additive; no entity id, event time, track or data file changed.

- **Hero level further out at the higher tiers** (`index.js HERO_BIAS` = { low 1, medium 1, high 1.6, ultra 2.0 }): the hero / mid
  decision uses `distance / HERO_BIAS[tier]` (mid / far unchanged, so the far batch and the draw-call count of distant ships do not
  move). At high a carrier or battleship shows her portholes, galleries, rails, boats and rigging out to about 770 m (35 deg lens,
  180 m hull) instead of 480 m; kb_akagi / am_return showed Akagi as a plain mid-LOD box at 600-900 m. Low and medium unchanged.
- **Hull-contact band** (`HULL_FOAM`, medium and above; `?shipsfoam=0` off): one extra draw call - a `weapons/wakes.js WakeDecals`
  instance owned by this system, kind 3 ribbons (`buildHullFoam`) round the waterline of every ship within 1.8 km that is at least
  60 px long: a broken band of lapping foam (harbour strength 0.42, open sea 0.85, 2.2 / 5 m wide) where the sea meets the hull, and
  a dark oil slick instead (twice as wide) round wrecks, capsized hulls and ships whose fire is burning. It rides the ocean's
  waves (the ocean's displacement hook). Ships in the dry dock, on a cradle or carried by another hull get none.
- **Oil on the water** (`OIL`, medium and above; `?shipsoil=0` off): the ships system now feeds `ocean.setOilPatches()` every frame
  (nobody did before: the ocean's oil shading was never used). Sources: every US ship without a track that settles, lists or
  capsizes, from her first state key with sink >= 0.5 m or |list| >= 4 deg (Oklahoma 07:59, Utah 07:58, West Virginia 08:00,
  California 08:05, Arizona 08:10 ...), and the three burning-oil fires (`data/ships.json fires`). Radius r0 20 m + 7.5 m x
  sqrt(seconds), capped at 260 m or 0.95 x the hull length (fires: 3.2 x their radius); strength 0.62 (fires 0.8), faded in over
  90 s; the 16 nearest the camera. A pure function of t. The slick stays (photographs of the afternoon and of 8 December).
- **Upturned bottoms** (g3-02, `kit_materials.js`, the `expo` mask of r6): every bottom plate (7.3 x 2.4 m) has its own tone
  (+-17 %) and one in six is rust-scaled, and the flat keel strip along the centreline is darker - a plated patchwork that reads
  where the 10 cm seams fade under a pixel.
- **Fire light on burning plating** (`kit.js ShipModel.setFireGlow([{ z, half, y, intensity }])`, `kit_materials.js` define
  `PHS_GLOW`, uniform `uGlow[3]`; medium and above, `?shipsglow=0` off): while a ship's fire burns (`data/ships.json` fire
  intensity keys, quantised to 1/16) the surfaces turned toward the flames take their light (round 7b: directional firelight,
  replacing r7's ember patches, see below; `GLOW_GAIN` 0.55 in index.js). Uniform writes only; low compiles none of it.
- **Exposed bottoms desaturated**: the dried anti-fouling of an upturned hull is mixed 42 % toward grey and darkened (x 0.78) -
  in the low sun r6's colour still rendered a saturated barn red (br_okla_over, br_utah_over).
- **Seaway (g2-05) NOT changed**: raising the floor of the roll / pitch beating envelope (0.24 -> 0.5, so Akagi pitched +-1.5-1.9
  deg through ln_deck instead of +-1.2) was tried and reverted: the battle plan launches aircraft from the deck pose, and the
  changed motion moved the first-wave flight paths (plan-check: w1_hiryu_level_08 / 09 4.2 m apart at 06:07:45). A larger seaway
  needs the battle builder to launch from an unpitched deck, or a re-check of the formation spacing.

### Round 7b (sh7b) - fixes after the skeptic's review
- **Fire light rewritten** (regression fix, `kit_materials.js` `PHS_GLOW`): r7's thresholded "ember" value noise drew a hard-edged,
  blocky orange-and-black rectangle on the OUTSIDE wall of floating dock YFD-2 and on Shaw's bow (sw_shaw_burns). The glow is now
  firelight: a line source along the fire zone on the centreline, 2 m below the top of the flames (`uGlow.w`); each surface is lit
  by Lambert (`dot(N, L)`, from a new model-space normal varying `vShipN`) with a smooth 1 / (1 + d^2 / R^2) fall-off (R = 5 m +
  0.45 x the zone's half length) and a slow, low-frequency flicker; no thresholds. Surfaces that face away from the fire (a hull
  side, the outside of a dock wall) get nothing; the inside of a dock wall, a bridge front, a deckhouse face toward the fire glow.
  The emissive term is reflected light (x (0.18 + 2.4 x albedo)), not a self-lit block. Railings / lattice (detail, double sided)
  use |N.L|. API, uniforms, `GLOW_GAIN`, tiers and `?shipsglow=0` unchanged; still medium and above only.
- **Plating at high / ultra** (`PHS_PLATES`, steel material only; `?shipsplates=0` off; low and medium compile none of it): on
  side-facing plating above the boot-top - strake seams every 2.3 m and butts every 7.6 m staggered strake by strake, each plate
  its own shade (+-5 %, paint touch-ups), and thin weep / rust runs below deck drains. Lines are anti-aliased against the pixel
  footprint (`fwidth`) and fade before the plate grid reaches the pixel scale, so nothing shimmers at a distance; the plate tones
  remain and break up a plain hull side at 500-900 m (Akagi in kb_akagi / am_return). No geometry, no draw calls.
- **Oil sheen** (ocean shaders, regression fix, see the ocean README).
- **Capsized Oklahoma / Utah (g3-02) - investigated, geometry not changed**: the hero hull already carries the blister, 0.9 m
  bilge keels (0.8 m Utah), the shafts, screws and rudders of each class (Nevada class 2 shafts, Utah 4: `classes/us_battleships.js`).
  At the documented roll (Oklahoma -151 deg with 5.5 m of hull above water, Utah -165 deg / 4 m) the exposed band is the starboard
  bilge and the plating either side of it: the starboard bilge keel stands at the top (+4.7 m) and reads only as a faint line, the
  screws sit at the waterline (Oklahoma: centre about -0.2 m) and the rudder is 0.3-5 m under water, so close looks at both ends
  (`sh7b/after/diag_okla_end1.png`, `end2`) show a plain rounded end. Making screws or a rudder stand clear would mean rolling the
  wrecks further than the record supports, so nothing was invented; the remaining flatness is lighting / AA (post) and the plate
  patchwork of r7.
- Cost (sh7b, full application, 960 x 540, A/B against a copy of the tree with only kit_materials.js and ocean/shaders.js reverted):
  draw calls and triangles identical at every tier and frame (low 84 / 462 k, 84 / 647 k, 20 / 84 k; medium 129 / 875 k, 124 /
  985 k, 36 / 174 k; high 136 / 1.277 M, 102 / 1.223 M, 36 / 0.271 M). Low compiles none of it: the ship programs at low are
  preprocessor-identical (glow and plates are behind `#ifdef`), and the ocean's oil branch is not taken (no patches at low).
  Frame ms on the shared software-GL box are noise-dominated; see the hand-over report r7_shipsb.json for the runs.
- Tool: `tools/sh7b-capsize.mjs id HH:MM:SS` - world height of the keel, bilges, bilge keel, screws and rudder of a rolled hull
  (Oklahoma 08:20: list -151 deg, starboard bilge +5.2 m, bilge keel +4.7 m, outer starboard screw +2.1 m above the sea).

### Cost (round 7, full application, 960 x 540, SwiftShader on a shared box - frame ms are noisy)
- low (br_az_hit 817.8 / br_okla_over 860.8 / am_return 1255.05): draw calls and triangles identical before and after (84 / 462 k,
  84 / 647 k, 20 / 84 k; +264 triangles at am_return = Akagi's wake, which now exists); frame ms before 21.1 & 40.8 / 23.8 & 35.1 /
  5.8 & 7.2, after 29.9 & 29.5 / 30.9 & 42.5 / 8.6 & 5.2 (two runs each: within the run-to-run spread). Nothing of round 7 except
  the wake fix and the exposed-bottom shading runs at low.
- medium: 125 -> 126, 120 -> 121, 34 -> 35 calls (+1: hull band), +6.4 k / +0.4 k triangles; frame ms 36.1 -> 20.9, 39.8 -> 33.5,
  10.0 -> 4.7 (noise dominates).
- high: 127 -> 133, 121 -> 122, 34 -> 35 calls; 1.196 -> 1.241 M, 1.453 -> 1.460 M, 0.270 -> 0.271 M triangles (HERO_BIAS: more
  hero levels at br_az_hit). Ships update on a tool-stepped first frame 4.9 -> 16.5 ms at br_az_hit (more hero builds at once;
  the live loop staggers builds, BUILD_BUDGET) and 4.6 ms on a re-render of br_okla_over.
- Tools: `tools/sh7-probe.mjs id t0 t1 step` (ship state table), `tools/sh7-wake.mjs t ids` (which ships get a wake ribbon, strength,
  boost).

### Reconstruction notes (round 7)
- sh7b plating: strake height 2.3 m and plate length 7.6 m are typical of riveted / welded warship plating of the period, not
  measured for each class; the per-plate tone spread (+-5 %) and the weep runs are judged by eye from harbour photographs of
  1941 (basis: interpolated). Firelight colour and fall-off by eye.
- Oil: start times follow the state keys, not a source on when each ship began to leak; spread rate, size and the slick's darkness
  are judged by eye from the photographs of the burning row (basis: interpolated). The slick does not drift with wind or tide.
- The hull-contact band uses an approximate plan form from length and beam (fine entrance from 0.38 L forward, fuller run aft), not
  the kit hull's waterline.
