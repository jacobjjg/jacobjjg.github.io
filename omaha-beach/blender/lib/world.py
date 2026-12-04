"""world.py - Omaha Beach, 6 June 1944: terrain, beach, sea, sky and light for every shot (Blender 5.0, Cycles).

README
======
    import world
    W = world.build(camera=cam, frames=(1, 120), t='06:35', lod='preview')   # everything a shot needs, for this camera
    world.set_time('06:41', frame=1)                             # tide, sun, sky, burn scars; keyable per frame
    z = world.ground_z(x, y)                                     # ground height (scalar or numpy arrays), matches mesh
    x, y = world.landmark('WN71')                                # research places, 'high' strongpoints on the crest

Frame: geo.py (origin 49.3690 N 0.8820 W, +X east, +Y north, z = 0 mean sea level).  Time: the H-Hour clock (BDST),
given as 'HH:MM[:SS]' or minutes after midnight.

Round 2 - the reference-driven look (LOOK.md; test frames: shots/s2_surface_test.py).  A reference-matched shot calls
    world_props.set_density([(s0, s1, 1.0)])                     # before placing men behind obstacles (optional)
    W = world.build(camera=cam, frames=(f0, f1), t=T, lod=S.lod,
                    air=dict(visibility_km=2.0, smoke=0.35),     # in-render aerial perspective + drifting veils
                    pools=1.0, trample=0.6,                      # standing water on the flat; boot prints / churn
                    sand_patch=True,                             # true relief on the sand in front of a LOW camera
                    wet_reach=1.0, swash=0.28,                   # how far up the sand is dark; run-up of the swash
                    obstacle_density=[(s0, s1, 1.0)])            # thicken the recorded bands locally
    world.add_trample([(s0, s1, d0, d1, 0.9)])                   # paint churned sand where a boat team crossed
    dressing.scatter(s0, s1, t=T, amount=1.3, view=W['view'])    # helmets, packs, rifles, cans, lifebelts ...
    look.setup(sc, preset='neutral')                             # no look in the render: tools/grade.py --look beach
  What the reference frames asked for, and where it is (materials, sky and light apply to EVERY shot; the build()
  parameters default to the round-1 behaviour):
  * the flat (world_mats.ground_material): wetness by height above the water (scene['omaha_wet_reach'], m: dark
    saturated sand to that height - 1.0 = the dark foreshore of R1, ~50 m up the flat; 0.2 = pale sand a few metres
    from the edge, R5 - then pale drained sand, R4); crisp-edged amoeba pools and shore-parallel runnels with a dark
    wet halo, ~28 % cover near the edge, thinning out up the beach (scene['omaha_pools']); the swash zone on the
    phase of the sea mesh: water sheet, white lacy foam front, lace behind it, the glossy band it has just left
    (scene['omaha_swash'] = build_sea(swash=)); megaripples, 9 cm ripple marks, grain, pocks; boot prints in
    left / right stride chains, drag marks, lumps and churn in lanes (scene['omaha_trample'], attribute 'w_tramp').
    Plain sand has NO specular coat (a coat mirrors a third of the sky at the 3-10 degree angles the flat is seen at).
  * true relief (build_sand_patch / build(sand_patch=True)): a fine fan-shaped mesh in front of the camera carrying
    the same heights as real displacement - at a grazing angle the churned sand only reads as geometry;
  * the air (build_air): absorbing / emitting slabs = noise-free aerial perspective at any sample count, a dense
    beach layer under clearer air, drifting veils that lie on the ground and are placed nearest the shot (with a
    camera less than 12 m above the ground and a lens under ~170 mm at least three cross the view between 20 and
    200 m).  The haze has the
    colour of the low sky (world_mats.HORIZON).  A camera looking DOWN from the bluff at 200 m wants
    air=dict(visibility_km=4, smoke=0.12): at 2 km the haze is brighter than wet sand and the frame goes grey, and
    seen from above a veil is paler than the sand under it and blankets the whole of a long-lens frame (measured:
    wet sand 0.45 at smoke 0.35, 0.30 at smoke 0, where R1 holds 0.35);
  * the sky and the light (world_mats.sky_world, light_state): a darker, bluer low sky under the brighter deck; what
    the camera sees of the upper sky is held back ('omaha_sky_hold'); the sky LIGHTS the ground 1.6 times more than
    it looks ('omaha_sky_light' - a deliberate fill, so sand stands under a stop below the sky as in the
    references); the veiled sun is three times round 1 (SUN_GAIN) so that relief casts soft shadows;
  * the sea (world_mats.sea_material): wavelets too small for a pixel are carried by roughness with distance, so
    reflections break up instead of standing as glassy smears;
  * obstacles (world_props): heavy notched hedgehogs with chamfered edges, near-black steel with rust blooms
    (world_mats.rust_steel), every one tilted, one in fourteen toppled and half buried; local density regions;
  * clutter: dressing.py.
  Cost (640x360, 24 samples, 4 CPU cores): see the measured table in the round-2b report; the air adds 5-15 %,
  veils in view 30-50 %, the sand patch 10-50 % depending on how much of the frame it fills.

build(camera=, frames=) is the normal call: terrain and sea LOD rings centre on the camera and near-field instances
(pebbles, plants) fill the union of its frusta over the shot with a soft distance falloff (world_props.View).
build(focus=(x, y)) is the older single-point mode.  Every instance is hashed from world-anchored integers, so the
same stone / hedgehog / tree is identical in every shot (world_props README; test: shots/wo1_determinism.py).

Pieces (each callable on its own; build() calls them all):
  build_terrain(focus, lod|rings)   ground mesh in square LOD rings around focus; the whole film area (10 x 6 km) plus
                                    a far skirt to the horizon.  Vertex attributes w_* (surface classes) and d_shore /
                                    s_shore drive the ground material (world_mats.ground_material).
  build_sea(focus, lod, t)          ocean surface: Ocean modifier (3-4 ft Channel chop, wind NW 15 kn) + 'SeaSurf2'
                                    geometry nodes (tide level, shoaling, oblique skewed breakers that pitch forward
                                    over the bars, swash, foam and depth attributes).  The last centimetres of swash
                                    are drawn by the ground shader (wet film on the same surf phase), not by geometry.
                                    Craft: put a closed proxy of each hull in sea_cutters() and the water inside it is
                                    removed (the collection is linked but hidden from render).
  build_sky(t) / set_time(t, frame) overcast stratocumulus dawn sky (sun 05:58 rise, 06:30 alt 3.3 deg az 58 deg), weak
                                    soft sun lamp, scene props omaha_sea_z / omaha_burn / omaha_sun_* (keyed if frame).
  world_props.build_obstacles(...)  Element C, stakes (every third mined), log ramps (mined), hedgehogs - bands and counts
                                    from research/defences.json, densest before the draws; obstacles() lists them with
                                    their hashed lean / height / broken state; scour hollows around each.
  world_props.build_shingle(...)    real pebble instances in the camera frusta (to 40 / 65 m) + gravel at the lens.
  world_props.build_vegetation(...) grass, bracken, gorse, bramble, marram, rushes in the frusta (to 120 / 180 m).
  world_props.build_trees(...)      bocage: continuous hedgerow shrubs on banks with standard trees every 5-15 m, draw
                                    copses, orchards, bluff scrub masses (world_trees: procedural branching trees).
  world_props.build_structures(...) sea wall (masonry then timber) + concertina wire, beach-road villas (most ruined),
                                    houses up the draws, Vierville / St-Laurent / Colleville (world_houses).
  build_air(visibility_km, smoke)   ROUND 2: the in-render aerial perspective of the reference frames - analytic
                                    (absorb + emit) haze slabs and drifting smoke veils; build(air=...) at any lod.
  build_sand_patch(view, far=30)    ROUND 2: a fine mesh of the sand in front of a low camera with true displacement
                                    (boot prints, lumps, churn); build(sand_patch=True | dict(far=, cols=, row=)).
  add_trample(regions)              paint churned sand / boot prints on the terrain and the sand patch ('w_tramp').
  build_haze()                      (round 1) scattering aerial-perspective volume; added for lod='final' when no
                                    air= is given (then
                                    look.setup uses haze_mode='volume' and skips the Depth-pass haze, which is not
                                    anti-aliased).  Previews use the compositor haze (faster, no volume noise).
  look.py                           the grade (compositor): haze, halation, bleach bypass, cool grade, vignette, grain.

LOD / quality: lod='preview' (fast CPU previews) | 'final' (Mac Studio).  rings=[(half_size_m, step_m), ...] overrides
the terrain rings; radius={part: metres} overrides instance ranges.  Final turns on zero-mean shader displacement with
Cycles adaptive subdivision near the camera, 3x denser foliage, finer pebbles and the haze volume.  (Adaptive
subdivision did nothing in the headless bpy 5.0.1 build used for previews, and the displaced material now uses the
'DISPLACEMENT' method, not 'BOTH', which ran out of SVM stack space: sand_patch=True is the tested way to get relief
on the sand - with it the terrain itself is not displaced, at any lod, and a final build gets a three times finer
patch.)

Sourced vs interpolated
  Sourced (research/defences.json, assault.json, forces.json): high-water line polyline, draw mouths, strongpoint
  anchors, Pointe de la Percee (forces.json referencePoints; the headland is shaped so its cliff edge is on that point
  and the cliff is ~35 m, WN75 '~100 ft cliffs'), tidal flat width (275 m) and slope (5.5 m), bar/runnel zone, shingle
  height/width/stone size, sea wall extent, height and build, eastern dunes/marsh/ditches, bluff heights and character,
  obstacle bands/distances/counts/sizes, tide curve, sun track, wind, sea state, visibility, grass-fire zone.
  Interpolated / invented (no DEM reachable; marked low confidence): every height between those anchors, gullies,
  landslip scars and footpaths on the bluffs, the inland courses of the draws, field pattern, village layouts,
  vegetation species and density, bar shapes, house styles.
  Heightmap hook: terrain_model.load() returns the 2 m grid H (MSL metres, rows = +Y).  To use a real DEM (IGN RGE ALTI
  1 m / Litto3D, see forces.json terrain), resample it onto the same grid (X0..X1, Y0..Y1, STEP_H), convert IGN69 to
  this datum and call set_heightmap(H) (set_heightmap(None) reverts); ground_z, the meshes and all placement follow it.
"""
import math, os, sys
import numpy as np
import bpy

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import geo
import terrain_model as tm
import world_mats as wm
from nb import NB, gn_group, gn_input, modifier_input_id

FPS_DEFAULT = 24


# ======================================================================================================== time
def minutes(t):
    """'06:35', '06:35:20' or minutes after midnight (BDST) -> float minutes."""
    if isinstance(t, (int, float)):
        return float(t)
    p = [float(v) for v in str(t).split(':')]
    return p[0] * 60 + p[1] + (p[2] / 60 if len(p) > 2 else 0)


def clock(t):
    m = minutes(t)
    return f'{int(m // 60):02d}:{int(m % 60):02d}:{int(round((m % 1) * 60)) % 60:02d}'


# tide: defences.json tide.curve_model  h = R(1 - cos(pi (t - LW)/(HW - LW)))/2, LW 05:23, HW 10:12, R 5.5 m
TIDE_LW, TIDE_HW, TIDE_RANGE = 5 * 60 + 23, 10 * 60 + 12, 5.5


def tide_lw(t):
    """Height of the sea above the morning low water (m) - the research's convention."""
    m = minutes(t)
    return TIDE_RANGE * 0.5 * (1 - math.cos(math.pi * (m - TIDE_LW) / (TIDE_HW - TIDE_LW)))


def sea_level(t):
    """Scene z of the still-water sea surface at documentary time t (metres, mean sea level datum)."""
    return geo.lw_to_msl(tide_lw(t))


def waterline_distance(t):
    """Distance (m) from the shingle toe to the water's edge on the linear beach (cf. tide.curve_model rows)."""
    return max(0.0, 275.0 * (1 - tide_lw(t) / 5.5))


def sun_position(t, lat=geo.LAT0, lon=geo.LON0):
    """(altitude deg, compass azimuth deg) of the sun over Omaha on 6 June 1944 (NOAA algorithm, refraction included).
    Matches defences.json light: 06:30 -> 3.5 / 58.4 (research 3.3 / 58); 08:00 -> 16.7 / 74.5 (16.7 / 74)."""
    doy = 158                                       # 6 June 1944 (leap year)
    hr = minutes(t) / 60.0 - 2.0                    # BDST = UTC + 2
    g = 2 * math.pi / 366 * (doy - 1 + (hr - 12) / 24)
    eqt = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g) - 0.014615 * math.cos(2 * g)
                    - 0.040849 * math.sin(2 * g))
    decl = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
            + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    tst = hr * 60 + eqt + 4 * lon
    ha = math.radians(tst / 4 - 180)
    la = math.radians(lat)
    cz = math.sin(la) * math.sin(decl) + math.cos(la) * math.cos(decl) * math.cos(ha)
    zen = math.acos(max(-1, min(1, cz)))
    az = math.degrees(math.acos(max(-1, min(1, (math.sin(la) * math.cos(zen) - math.sin(decl))
                                        / (math.cos(la) * math.sin(zen))))))
    az = (az + 180) % 360 if ha > 0 else (540 - az) % 360
    alt = 90 - math.degrees(zen)
    if alt > -1.5:
        alt += 1.02 / math.tan(math.radians(alt + 10.3 / (alt + 5.11))) / 60
    return alt, az


SUN_GAIN = 3.0


def light_state(t):
    """Everything the sky / sun / grade need at documentary time t."""
    m = minutes(t)
    alt, az = sun_position(m)
    # brightness of the overcast: civil dawn 05:17, sunrise 05:58 (defences.json light); a deck ~4/5 to full cover
    # (weather.cloud: partial to heavy overcast, breaking later in the morning)
    day = 1.0 / (1.0 + math.exp(-(alt + 2.0) / 2.2))                     # twilight ramp
    bright = 0.07 + 1.25 * day * (0.55 + 0.45 * min(1.0, max(0.0, alt / 20.0)))
    cover = 0.92 - 0.25 * min(1.0, max(0.0, (m - 8 * 60) / 150.0))       # breaks open up after ~08:00
    # round 2b: the veiled sun is three times stronger than in round 1 (still under a tenth of the sky's light on
    # the sand): without a soft direction in the light the relief of the sand - boot prints, lumps, ripples - does
    # not read at all, and the references show soft shadows under men and obstacles (R4, R5)
    sun_strength = max(0.0, min(1.0, (alt + 0.5) / 6.0)) * (0.25 + 1.6 * (1 - cover)) * 1.2 * SUN_GAIN
    warm = max(0.0, min(1.0, 1 - alt / 25.0))
    sun_col = (1.0, 0.78 + 0.2 * (1 - warm), 0.58 + 0.38 * (1 - warm))
    # 'fill' (round 2b): the sky lights the scene this many times more than its 'bright' shows (world_mats.SKY_LIGHT)
    # - anything that balances its own lamps against the ambient light (fx) should use bright * fill
    return dict(alt=alt, az=az, bright=bright, cover=cover, sun_strength=sun_strength, sun_color=sun_col,
                sea_z=sea_level(m), minutes=m, fill=wm.SKY_LIGHT)


def burn_progress(t):
    """0..1 - how much of the bluff grass-fire scar exists (fires lit by the 05:50-06:25 bombardment and the rocket
    craft; smoke_dust.grass_fires).  Fully burnt by ~07:00."""
    m = minutes(t)
    return max(0.0, min(1.0, (m - (5 * 60 + 50)) / 60.0))


# ======================================================================================================== terrain data
_HOOK = {}


def set_heightmap(H):
    """Heightmap hook: replace the procedural 2 m height grid with a real DEM resampled to the same grid (MSL metres,
    shape (ny, nx) over terrain_model X0..X1 / Y0..Y1).  Masks stay procedural.  set_heightmap(None) goes back to the
    procedural model.  Either way the cached obstacle list (which stores ground heights) is dropped."""
    if H is None:
        _HOOK.pop('H', None)
    else:
        _HOOK['H'] = np.asarray(H, dtype=np.float32)
    try:
        import world_props
        world_props.clear_caches()
    except Exception as e:
        print('[world] obstacle cache not cleared:', e)


def _data():
    H, M, model = tm.load()
    if 'H' in _HOOK:
        H = _HOOK['H']
    return H, M, model


def _cubic_sample(G, x, y, x0, y0, step):
    """Catmull-Rom bicubic sample (C1: no faceting from the 2 m grid on fine meshes)."""
    x = np.asarray(x, dtype=np.float64); y = np.asarray(y, dtype=np.float64)
    ny, nx = G.shape
    fx = np.clip((x - x0) / step, 1, nx - 3.001); fy = np.clip((y - y0) / step, 1, ny - 3.001)
    ix = np.floor(fx).astype(np.int64); iy = np.floor(fy).astype(np.int64)
    tx = fx - ix; ty = fy - iy

    def w(t):
        t2 = t * t; t3 = t2 * t
        return (-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2)
    wx = w(tx); wy = w(ty)
    out = 0.0
    for j in range(4):
        row = 0.0
        for i in range(4):
            row = row + wx[i] * G[iy - 1 + j, ix - 1 + i]
        out = out + wy[j] * row
    return out


def masks(x, y, names=None):
    """Surface-class weights (0..1) at points: dict name -> array.  names default: all of terrain_model.MASK_NAMES."""
    _, M, _ = _data()
    names = names or tm.MASK_NAMES
    out = {}
    for nm in names:
        k = tm.MASK_NAMES.index(nm)
        out[nm] = tm.sample_grid(M[k], x, y, tm.X0, tm.Y0, tm.STEP_M) / 255.0
    return out


def _fine(x, y, mk=None):
    """Sub-grid relief (< 2 m features): sand undulation, shingle lumps, tussocks; part of ground_z."""
    if mk is None:
        mk = masks(x, y, ['shingle', 'bluff', 'field', 'dune', 'marsh'])
    sand = np.clip(1 - mk['shingle'] - mk['bluff'] - mk['field'] - mk['dune'], 0, 1)
    f = sand * 0.03 * tm.fbm(x, y, 3.0, 3, seed=101)
    f = f + mk['shingle'] * 0.07 * tm.fbm(x, y, 1.4, 2, seed=102)
    f = f + (mk['bluff'] + mk['dune'] * 0.7) * 0.16 * tm.fbm(x, y, 1.6, 3, seed=103)
    f = f + mk['field'] * 0.03 * tm.fbm(x, y, 2.5, 2, seed=104)
    return f


def _hash_s(ix, iy, seed):
    h = (ix * 374761393 + iy * 668265263 + ((seed * 1442695041) & 0xffffffff)) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    h ^= h >> 16
    return (h & 0xffffff) / 16777216.0


def _fbm_s(x, y, scale, octaves, seed, gain=0.5, lac=2.03):
    """tm.fbm for one point in plain Python: the same operations in the same order (bit-identical), without the
    numpy call overhead that made a scalar ground_z cost 0.8 ms."""
    x = x / scale; y = y / scale
    tot = 0.0; amp = 1.0; norm = 0.0
    for o in range(octaves):
        sd = seed + 31 * o
        xf = math.floor(x); yf = math.floor(y)
        ix = int(xf); iy = int(yf)
        fx = x - xf; fy = y - yf
        ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
        uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        a = _hash_s(ix, iy, sd); b = _hash_s(ix + 1, iy, sd)
        c = _hash_s(ix, iy + 1, sd); d = _hash_s(ix + 1, iy + 1, sd)
        v = a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
        tot = tot + amp * (v * 2.0 - 1.0)
        norm += amp; amp *= gain
        x, y = x * lac + 17.3, y * lac - 9.1
    return tot / norm


_MASK_K = {}


def _ground_z_scalar(x, y, fine):
    """ground_z for one point (the men's feet: tens of thousands of single calls in a scene build)."""
    H, M, _ = _data()
    ny, nx = H.shape
    fx = min(max((x - tm.X0) / tm.STEP_H, 1), nx - 3.001); fy = min(max((y - tm.Y0) / tm.STEP_H, 1), ny - 3.001)
    ix = int(math.floor(fx)); iy = int(math.floor(fy))
    tx = fx - ix; ty = fy - iy

    def w(t):
        t2 = t * t; t3 = t2 * t
        return (-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2)
    wx = w(tx); wy = w(ty)
    blk = H[iy - 1:iy + 3, ix - 1:ix + 3].tolist()
    z = 0.0
    for j in range(4):
        row = 0.0
        rj = blk[j]
        for i in range(4):
            row = row + wx[i] * rj[i]
        z = z + wy[j] * row
    if not fine:
        return z
    if not _MASK_K:
        for nm in ('shingle', 'bluff', 'field', 'dune'):
            _MASK_K[nm] = tm.MASK_NAMES.index(nm)
    my, mx = M.shape[1], M.shape[2]
    gx = min(max((x - tm.X0) / tm.STEP_M, 0), mx - 1.001); gy = min(max((y - tm.Y0) / tm.STEP_M, 0), my - 1.001)
    jx = int(math.floor(gx)); jy = int(math.floor(gy))
    ax = gx - jx; ay = gy - jy
    mk = {}
    for nm, k in _MASK_K.items():
        q = M[k, jy:jy + 2, jx:jx + 2].tolist()
        mk[nm] = ((q[0][0] * (1 - ax) + q[0][1] * ax) * (1 - ay) + (q[1][0] * (1 - ax) + q[1][1] * ax) * ay) / 255.0
    sand = min(max(1 - mk['shingle'] - mk['bluff'] - mk['field'] - mk['dune'], 0), 1)
    f = sand * 0.03 * (_fbm_s(x, y, 3.0, 3, 101) if sand else 0.0)
    f = f + mk['shingle'] * 0.07 * (_fbm_s(x, y, 1.4, 2, 102) if mk['shingle'] else 0.0)
    bd = mk['bluff'] + mk['dune'] * 0.7
    f = f + bd * 0.16 * (_fbm_s(x, y, 1.6, 3, 103) if bd else 0.0)
    f = f + mk['field'] * 0.03 * (_fbm_s(x, y, 2.5, 2, 104) if mk['field'] else 0.0)
    return z + f


def ground_z(x, y, fine=True):
    """Ground height (scene z, metres) at x, y - scalars or numpy arrays.  Same function the terrain mesh is built
    from, so a figure placed at ground_z stands on the rendered surface (within ~1 cm on the beach)."""
    scalar = np.isscalar(x) and np.isscalar(y)
    if scalar:
        return _ground_z_scalar(float(x), float(y), fine)
    H, _, _ = _data()
    x = np.asarray(x, dtype=np.float64); y = np.asarray(y, dtype=np.float64)
    z = _cubic_sample(H, x, y, tm.X0, tm.Y0, tm.STEP_H)
    if fine:
        z = z + _fine(x, y)
    return float(z) if scalar else z


def ground_normal(x, y, e=0.5):
    zx = (ground_z(x + e, y) - ground_z(x - e, y)) / (2 * e)
    zy = (ground_z(x, y + e) - ground_z(x, y - e)) / (2 * e)
    n = np.array([-zx, -zy, 1.0])
    return n / np.linalg.norm(n)


def shore_sd(x, y):
    """(s, d): metres along the shingle toe (0 at the D-3 mouth, + east) and distance from it (+ seaward)."""
    _, _, model = _data()
    s, d = model.shore.project(x, y)
    if np.isscalar(x):
        return float(s[0]), float(d[0])
    return s, d


def shore_xy(s, d=0.0):
    """Inverse of shore_sd: (x, y) at s metres along the shore, d metres seaward (- inland) of the shingle toe."""
    _, _, model = _data()
    x, y, _, _ = model.shore.point(s, d)
    return x, y


def shore_frame(s):
    """(origin x, y, along-shore unit vector, seaward unit vector) at s."""
    _, _, model = _data()
    x, y, nx, ny = model.shore.point(s, 0.0)
    return (float(x), float(y)), (float(-ny), float(nx)), (float(nx), float(ny))


_HIGH_WORDS = ('high', 'bluff top', 'on the bluff', 'plateau', 'heights', 'clifftop', 'cliff', 'high ground')


def _strongpoint(name):
    import json
    p = os.path.join(_here, '..', '..', 'research', 'defences.json')
    d = json.load(open(p))
    for sp in d['strongpoints']:
        if sp['id'].split()[0] == name:
            return sp
    return None


def snap_to_crest(x, y, min_z=25.0, max_walk=700.0, step=2.0):
    """Walk landward along the shore normal from (x, y) to the bluff crest: the first point above min_z (MSL) where
    the ground has flattened below ~5 deg.  Returns (x, y) (unchanged if no crest is found)."""
    _, _, model = _data()
    s, d = shore_sd(x, y)
    dd = d - np.arange(0.0, max_walk, step)
    xs, ys, _, _ = model.shore.point(np.full_like(dd, s), dd)
    zs = ground_z(xs, ys, fine=False)
    slope = np.abs(np.gradient(zs, step))
    ok_ = np.nonzero((zs > min_z) & (slope < math.tan(math.radians(5.0))))[0]
    if len(ok_) == 0:
        k = int(np.argmax(zs))
    else:
        k = int(ok_[0])
    return float(xs[k]), float(ys[k])


def landmark(name, snap=True):
    """(x, y) of a named place: a draw ('D-1'..'F-1'), a strongpoint ('WN60'..'WN75'), 'percee'.
    snap: strongpoints whose research description puts them HIGH ('bluff top', 'east side, high', 'on the bluff',
    'cliff', 'plateau'...) but whose (mostly estimated) coordinates fall low on the beach are moved landward along the
    shore normal onto the bluff crest (snap_to_crest).  The shift is printed and stored in LANDMARK_SHIFTS.
    Fort builders should place by landmark(), not by the raw research coordinates."""
    _, _, model = _data()
    for dr in model.draws:
        if dr['name'] == name:
            return tuple(dr['pts'][0])
    if name == 'percee':
        # the cliff edge (the headland is shaped so that its edge is on this research point)
        return geo.ll_to_xy(*tm.POINTE_DE_LA_PERCEE_LL)
    try:
        sp = _strongpoint(name)
    except Exception as e:
        print('[world] defences.json not readable:', e)
        sp = None
    if sp is None:
        raise KeyError(name)
    x, y = geo.ll_to_xy(sp['lat'], sp['lon'])
    if snap:
        text = ' '.join(str(sp.get(k, '')) for k in ('draw', 'setting', 'coord_basis')).lower()
        import re
        high = any(re.search(r'\b' + re.escape(w) + r'\b', text) for w in _HIGH_WORDS)
        high = high and not any(w in text for w in ('beach level', 'at the beach', 'bluff face', 'bluff foot'))
        if high and ground_z(x, y) < 20.0:
            x2, y2 = snap_to_crest(x, y)
            shift = math.hypot(x2 - x, y2 - y)
            LANDMARK_SHIFTS[name] = (shift, ground_z(x, y), ground_z(x2, y2))
            print(f'[world] landmark {name}: research point at z {ground_z(x, y):.1f} m moved {shift:.0f} m landward '
                  f'to the bluff crest (z {ground_z(x2, y2):.1f} m)')
            x, y = x2, y2
    return x, y


LANDMARK_SHIFTS = {}


def shore_sd_fast(x, y, focus):
    """shore (s, d) for many mesh vertices: exact-ish (bilinear from an 8 m projection grid) within 1.2 km of focus,
    from a 64 m grid to 8 km, the coarse projection beyond.  ~10x faster than projecting every vertex."""
    _, _, model = _data()
    x = np.asarray(x, float); y = np.asarray(y, float)
    S = np.empty_like(x); D = np.empty_like(x)
    done = np.zeros(len(x), bool)
    for half, step in ((1200.0, 8.0), (8000.0, 64.0)):
        m = (~done) & (np.abs(x - focus[0]) < half) & (np.abs(y - focus[1]) < half)
        if not m.any():
            continue
        x0 = math.floor((x[m].min()) / step) * step - step; x1 = math.ceil(x[m].max() / step) * step + step
        y0 = math.floor((y[m].min()) / step) * step - step; y1 = math.ceil(y[m].max() / step) * step + step
        gx = np.arange(x0, x1 + step * 0.5, step); gy = np.arange(y0, y1 + step * 0.5, step)
        GX, GY = np.meshgrid(gx, gy)
        gs, gd = model.shore.project(GX, GY, fine=True)
        S[m] = tm.sample_grid(gs, x[m], y[m], x0, y0, step)
        D[m] = tm.sample_grid(gd, x[m], y[m], x0, y0, step)
        done |= m
    if (~done).any():
        s_, d_ = model.shore.project(x[~done], y[~done], fine=False)
        S[~done] = s_; D[~done] = d_
    return S, D


# ======================================================================================================== mesh helpers
def mesh_from_arrays(name, verts, quads, coll=None, tris=None):
    me = bpy.data.meshes.new(name)
    nv = len(verts)
    me.vertices.add(nv)
    me.vertices.foreach_set('co', np.asarray(verts, dtype=np.float32).ravel())
    polys = []
    loops = []
    if quads is not None and len(quads):
        q = np.asarray(quads, dtype=np.int32)
        polys.append(np.full(len(q), 4, np.int32)); loops.append(q.ravel())
    if tris is not None and len(tris):
        t = np.asarray(tris, dtype=np.int32)
        polys.append(np.full(len(t), 3, np.int32)); loops.append(t.ravel())
    sizes = np.concatenate(polys) if polys else np.zeros(0, np.int32)
    lp = np.concatenate(loops) if loops else np.zeros(0, np.int32)
    me.loops.add(len(lp))
    me.loops.foreach_set('vertex_index', lp)
    me.polygons.add(len(sizes))
    starts = np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32)
    me.polygons.foreach_set('loop_start', starts)
    me.update(calc_edges=True)
    me.validate(verbose=False)
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def set_attr(me, name, values, kind='FLOAT', domain='POINT'):
    a = me.attributes.get(name) or me.attributes.new(name, kind, domain)
    v = np.asarray(values, dtype=np.float32)
    if kind == 'FLOAT':
        a.data.foreach_set('value', v.ravel())
    elif kind in ('FLOAT_VECTOR',):
        a.data.foreach_set('vector', v.ravel())
    elif kind == 'INT':
        a.data.foreach_set('value', np.asarray(values, dtype=np.int32).ravel())
    elif kind == 'FLOAT_COLOR':
        a.data.foreach_set('color', v.ravel())
    return a


def _ring_grids(cx, cy, rings, keep=None, seen=None):
    """Square LOD rings around (cx, cy).  rings = [(half, step), ...] inner -> outer; each step divides the next.
    Returns verts (N, 2) and quads (M, 4) of the union, with T-junction skirts on inner borders (see 'skirt').
    seen(x, y, size) -> bool (optional): where detail is needed.  A cell of a ring is only split into the next finer
    ring's cells where it is seen; elsewhere the coarser cell stays (a quadtree: no overlap, no hole), so a ring's
    fine grid is only built inside the camera's view (LESSONS.md: the sea and the ground are re-evaluated and
    re-exported every frame, and that cost is their size)."""
    allv = []; allq = []; off = 0
    inner = None
    skirts = []
    R = {}

    def refined(j, x, y):
        """Is the level-j cell that holds (x, y) split into level j-1 cells?  Cached per cell."""
        if seen is None:
            return np.ones(np.shape(x), bool)
        stp = rings[j][1]
        ix = np.floor(x / stp).astype(np.int64); iy = np.floor(y / stp).astype(np.int64)
        key = ix * 4000003 + iy
        uk, first, inv = np.unique(key, return_index=True, return_inverse=True)
        r = seen((ix[first] + 0.5) * stp, (iy[first] + 0.5) * stp, stp * 0.75)
        return r[inv]

    for k, (half, step) in enumerate(rings):
        nxt = rings[k + 1][1] if k + 1 < len(rings) else step
        snap = max(step, nxt)
        x0 = math.floor((cx - half) / snap) * snap; x1 = math.ceil((cx + half) / snap) * snap
        y0 = math.floor((cy - half) / snap) * snap; y1 = math.ceil((cy + half) / snap) * snap
        xs = np.arange(x0, x1 + step * 0.5, step); ys = np.arange(y0, y1 + step * 0.5, step)
        nx, ny = len(xs), len(ys)
        X, Y = np.meshgrid(xs, ys)
        V = np.column_stack([X.ravel(), Y.ravel()])
        jj, ii = np.meshgrid(np.arange(ny - 1), np.arange(nx - 1), indexing='ij')
        a = (jj * nx + ii).ravel()
        Q = np.column_stack([a, a + 1, a + nx + 1, a + nx])
        c = V[Q].mean(1)
        ok = np.ones(len(Q), bool)
        for j in range(k + 1, len(rings)):               # every coarser cell above this one must have been split
            ok &= refined(j, c[:, 0], c[:, 1])
        if inner is not None:
            ix0, iy0, ix1, iy1 = inner
            hole = (c[:, 0] > ix0) & (c[:, 0] < ix1) & (c[:, 1] > iy0) & (c[:, 1] < iy1)
            if seen is not None:
                hole[hole] = refined(k, c[hole, 0], c[hole, 1])     # an unseen cell stays whole
            ok &= ~hole
        Q = Q[ok]
        if keep is not None:
            c = V[Q].mean(1)
            Q = Q[keep(c[:, 0], c[:, 1], step)]
        used = np.unique(Q)
        remap = np.full(len(V), -1, np.int64); remap[used] = np.arange(len(used))
        V = V[used]; Q = remap[Q]
        allv.append(V); allq.append(Q + off); off += len(V)
        if k + 1 < len(rings):
            skirts.append((x0, y0, x1, y1, step))
        inner = (x0, y0, x1, y1)
    V = np.vstack(allv); Q = np.vstack(allq)
    return V, Q, skirts


def _view_rings(rings, mid):
    """The rings for a camera view: one more level of 'mid' metres under the last fine ring, so that ground or
    water outside the view falls back to cells of that size and not to the far ring's."""
    rings = list(rings)
    if len(rings) >= 2 and rings[-2][1] < mid < rings[-1][1]:
        rings.insert(len(rings) - 1, (rings[-2][0], float(mid)))
    return rings


LOD_RINGS = {
    'preview': [(220, 1.0), (900, 4.0), (3600, 16.0), (40000, 512.0)],
    'final': [(300, 0.5), (1200, 2.0), (4800, 8.0), (40000, 256.0)],
    'overview': [(700, 2.0), (2800, 8.0), (6400, 32.0), (40000, 512.0)],
}


def build_terrain(focus=(0.0, 0.0), lod='preview', rings=None, coll=None, name='terrain', displacement=None,
                  view=None):
    """The ground mesh around focus (x, y).  view (a camera View): fine cells only where the camera looks, 32 m
    cells elsewhere.  Returns the object."""
    import time
    t0 = time.time()
    rings = rings or LOD_RINGS.get(lod, LOD_RINGS['preview'])
    seen = None
    if view is not None and view.is_camera:
        rings = _view_rings(rings, 32.0)
        seen = lambda sx, sy, size: view.seen(sx, sy, ground_z(sx, sy, fine=False), size + 3.0)
    V, Q, skirts = _ring_grids(focus[0], focus[1], rings, seen=seen)
    x, y = V[:, 0], V[:, 1]
    mk = masks(x, y)
    z = ground_z(x, y, fine=False) + _fine(x, y, mk)
    # skirts: drop the outer border vertices of each inner ring a little (hides T-junction slivers)
    for (x0, y0, x1, y1, step) in skirts:
        border = (np.isclose(x, x0) | np.isclose(x, x1) | np.isclose(y, y0) | np.isclose(y, y1)) & \
                 (x >= x0 - 1e-6) & (x <= x1 + 1e-6) & (y >= y0 - 1e-6) & (y <= y1 + 1e-6)
        z = np.where(border, z - 0.04 * step, z)
    verts = np.column_stack([x, y, z])
    ob = mesh_from_arrays(name, verts, Q, coll)
    me = ob.data
    for nm in tm.MASK_NAMES:
        set_attr(me, 'w_' + nm, mk[nm])
    # shore coordinates for the ground shader's macro layer (runnels, strand lines, swash zone)
    s_sh, d_sh = shore_sd_fast(x, y, focus)
    set_attr(me, 'd_shore', d_sh)
    set_attr(me, 's_shore', s_sh)
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    disp = (lod == 'final') if displacement is None else displacement
    sc = bpy.context.scene
    for k_, v_ in (('omaha_pools', 1.0), ('omaha_trample', 0.0), ('omaha_wet_reach', 1.0),
                   ('omaha_swash', 0.28)):                              # read by the ground
        #                                                                 material (keyable)
        if k_ not in sc:
            sc[k_] = v_
    ob.data.materials.append(wm.ground_material(displacement=disp))
    if disp:
        m = ob.modifiers.new('Adaptive', 'SUBSURF')
        m.subdivision_type = 'SIMPLE'
        m.levels = 0; m.render_levels = 4
        try:
            m.use_adaptive_subdivision = True
            m.adaptive_pixel_size = 2.0
        except Exception as e:
            print('[world] adaptive subdivision not set:', e)
    ob['omaha_focus'] = focus
    print(f'[world] terrain {len(V)} verts, {len(Q)} quads in {time.time() - t0:.1f}s')
    return ob


# ======================================================================================================== sea
SEA_RINGS = {
    'preview': [(260, 1.0), (1000, 4.0), (4000, 16.0), (60000, 1024.0)],
    'final': [(350, 0.5), (1400, 2.0), (5600, 8.0), (60000, 512.0)],
    'overview': [(700, 2.0), (2800, 8.0), (6400, 32.0), (60000, 1024.0)],
}


def _seasurf_group():
    """Geometry nodes after the Ocean modifier: tide level, depth-limited waves, surf on the bars, swash, foam."""
    ng, g, gin, gout = gn_group('SeaSurf2')
    gn_input(ng, 'Sea Level', 'NodeSocketFloat', -2.0)
    gn_input(ng, 'Focus', 'NodeSocketVector', (0.0, 0.0, 0.0))
    gn_input(ng, 'Fade Start', 'NodeSocketFloat', 900.0)
    gn_input(ng, 'Fade End', 'NodeSocketFloat', 2500.0)
    gn_input(ng, 'Breaker Height', 'NodeSocketFloat', 0.9)      # 3-4 ft surf (weather.sea_state, medium)
    gn_input(ng, 'Period', 'NodeSocketFloat', 6.5)
    gn_input(ng, 'Swash', 'NodeSocketFloat', 0.28)
    gn_input(ng, 'Whitecaps', 'NodeSocketFloat', 0.6)

    def named(nm, typ='FLOAT'):
        n = g.node('GeometryNodeInputNamedAttribute', data_type=typ)
        n.inputs['Name'].default_value = nm
        return n.outputs['Attribute']
    pos = g.node('GeometryNodeInputPosition').outputs[0]
    base = named('base', 'FLOAT_VECTOR')
    bed = named('bed_z')
    dsh = named('d_shore')
    ssh = named('s_shore')
    foam_oc = named('foam_oc')
    st = g.node('GeometryNodeInputSceneTime')
    T = st.outputs['Seconds']
    sea = gin.outputs['Sea Level']
    off = g.vmath('SUBTRACT', pos, base)
    depth0 = g.sub(sea, bed)
    # far fade (geometry flat beyond, shader normals carry the chop) and shallow-water attenuation
    bx, by, _ = g.sepxyz(base)
    fx_, fy_, _ = g.sepxyz(gin.outputs['Focus'])
    rdist = g.math('SQRT', g.add(g.pow(g.sub(bx, fx_), 2.0), g.pow(g.sub(by, fy_), 2.0)))
    far = g.one_minus(g.smooth(gin.outputs['Fade Start'], gin.outputs['Fade End'], rdist))
    shallow = g.maprange(depth0, 0.0, 6.0, 0.08, 1.0)
    att = g.mul(far, shallow)
    # lateral (choppy) displacement dies out completely toward the edge, so the bed under a vertex is the bed that was
    # sampled at its base position (bed_z / depth stay right where the water is centimetres deep)
    att_l = g.mul(far, g.maprange(depth0, 0.0, 4.0, 0.0, 1.0))
    ox, oy, oz = g.sepxyz(off)
    off2 = g.combxyz(g.mul(ox, att_l), g.mul(oy, att_l), g.mul(oz, att))
    # surf: shore-parallel swell travelling shoreward, period ~6.5 s, wavelength ~35 m in the shallows
    T_p = gin.outputs['Period']
    phase_n = g.add(g.mul(g.noise(g.combxyz(g.div(ssh, 180.0), 0.0, 0.0), 1.0, 2), 1.6),
                    g.mul(g.noise(g.combxyz(g.div(ssh, 40.0), g.div(dsh, 60.0), 0.0), 1.0, 3), 0.5))
    # crests arrive ~12 deg oblique to the beach (NW wind and swell on a NNE-facing coast), with along-shore phase
    # wander and wave groups, so breaker lines are broken and staggered instead of parallel bands
    ph = g.mul(6.2832, g.add(g.add(g.div(T, T_p), g.add(g.div(dsh, 34.0 / 0.978), g.div(ssh, 34.0 / 0.208))),
                             phase_n))
    group = g.add(0.45, g.mul(g.noise(g.combxyz(g.div(ssh, 140.0), g.div(g.add(T, g.div(dsh, 5.0)), 45.0), 0.0),
                                      1.0, 2), 1.1))
    Hb = g.mul(gin.outputs['Breaker Height'], group)
    Hloc = g.mn(Hb, g.mul(g.mx(depth0, 0.0), 0.62))                   # depth-limited (breaks at H ~ 0.78 d)
    # skewed profile: steep shoreward face, long back slope (shoaling waves pitch forward before they break)
    ph_s = g.add(ph, g.mul(g.math('SINE', ph), 0.55))
    cosph = g.math('COSINE', ph_s)
    crest = g.pow(g.add(0.5, g.mul(cosph, 0.5)), 3.0)
    in_surf = g.mul(g.one_minus(g.smooth(4.5, 7.0, depth0)), far)
    eta = g.mul(g.mul(Hloc, g.sub(crest, 0.22)), in_surf)
    brk = g.smooth(0.45, 0.75, g.div(Hb, g.mx(depth0, 0.05)))         # breaking index
    brk = g.mul(brk, g.smooth(0.08, 0.5, depth0))
    behind = g.pow(g.add(0.5, g.mul(g.math('COSINE', g.sub(ph, 0.9)), 0.5)), 5.0)
    patchy = g.smooth(0.35, 0.6, g.noise(g.combxyz(g.div(ssh, 25.0), g.div(dsh, 12.0), g.div(T, 8.0)), 1.0, 3))
    foam_br = g.mul(g.mul(g.mul(brk, g.mx(crest, g.mul(behind, 1.15))), in_surf), g.add(0.35, g.mul(patchy, 0.65)))
    foam_br = g.clamp01(g.mul(foam_br, 1.35))
    # residual foam over the surf zone (decaying white water)
    resid = g.mul(g.mul(g.mul(g.smooth(0.25, 0.6, depth0), g.one_minus(g.smooth(0.8, 2.0, depth0))), 0.22), far)
    # swash: the last bore runs up the sand (depth < 0.4 m), thin film
    near_edge = g.one_minus(g.smooth(0.15, 0.7, depth0))
    sw_ph = g.add(0.5, g.mul(g.math('COSINE', g.sub(ph, 0.4)), 0.5))
    sw = g.mul(g.mul(gin.outputs['Swash'], g.pow(sw_ph, 1.5)), near_edge)
    eta = g.add(eta, sw)
    # swash foam: a thin lacy line at the run-up front, not a sheet
    foam_sw = g.mul(g.mul(g.smooth(-0.25, 0.0, depth0), g.one_minus(g.smooth(0.0, 0.25, depth0))), g.pow(sw_ph, 6.0))
    foam_sw = g.mul(foam_sw, 0.45)
    foam = g.mx(g.mx(foam_br, resid), foam_sw)
    deep = g.smooth(1.5, 4.0, depth0)                                   # whitecaps belong to the open water
    foam = g.mx(foam, g.mul(g.mul(g.mul(g.smooth(0.3, 0.8, foam_oc), gin.outputs['Whitecaps']), far), deep))
    # whitecaps on the highest crests of the wind sea (the Ocean modifier's own foam is flat on a sea this gentle):
    # broken patches trailing down the back of the crest
    # (this field is read where 'foam' is stored, after Set Position: there the position's z is already the final
    # one, sea level included, so the wave height is oz - sea, not oz)
    wcap = g.mul(g.smooth(0.30, 0.55, g.sub(oz, sea)),
                 g.smooth(0.45, 0.66, g.noise(g.combxyz(g.div(bx, 2.2), g.div(by, 2.2), g.div(T, 2.5)), 1.0, 3)))
    wcap = g.mul(wcap, 0.8)                                 # never a solid sheet: the material's lace breaks it up
    foam = g.mx(foam, g.mul(g.mul(g.mul(wcap, gin.outputs['Whitecaps']), far), deep))
    # final position
    # plunging lip: on a breaking crest the top is thrown shoreward (wedge-shaped crest), along -n_shore
    nsh = named('n_shore', 'FLOAT_VECTOR')
    lip = g.mul(g.mul(g.mul(brk, g.pow(crest, 4.0)), g.mul(Hloc, 0.9)), in_surf)
    newp = g.vmath('ADD', g.vmath('ADD', base, off2), g.combxyz(0.0, 0.0, g.add(sea, eta)))
    newp = g.vmath('SUBTRACT', newp, g.vscale(nsh, lip))
    setp = g.node('GeometryNodeSetPosition')
    g.link(gin.outputs['Geometry'], setp.inputs['Geometry'])
    g.link(newp, setp.inputs['Position'])
    _, _, nz = g.sepxyz(newp)
    depth = g.sub(nz, bed)
    s1 = g.node('GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='POINT')
    s1.inputs['Name'].default_value = 'depth'
    g.link(setp.outputs[0], s1.inputs['Geometry']); g.link(depth, s1.inputs['Value'])
    s2 = g.node('GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='POINT')
    s2.inputs['Name'].default_value = 'foam'
    g.link(s1.outputs[0], s2.inputs['Geometry']); g.link(foam, s2.inputs['Value'])
    # craft cut-outs (craft owner, round 2): NO sea geometry is deleted any more - deleting points removed every face
    # touching them and left black void wedges beside the hulls.  Instead, for the closed proxies in 'sea_cutters':
    #   inside points   -> pushed straight down to 0.15 m under the proxy bottom (ray cast down), so the dent hides
    #                      under / inside the hull (open boats show their own well-water mesh instead);
    #   boundary points (outside, with an inside neighbour) -> snapped in x/y onto the proxy skin at their own z, so
    #                      the water surface runs right up to the hull with no gap and no wall facing the camera.
    cut = sea_cutters()
    ci = g.node('GeometryNodeCollectionInfo', transform_space='RELATIVE')
    ci.inputs['Collection'].default_value = cut
    ci.inputs['Separate Children'].default_value = False
    real = g.node('GeometryNodeRealizeInstances')
    g.link(ci.outputs[0], real.inputs[0])
    # inside test by ray parity with the proxy's outward normals: a ray cast up from a point inside a closed hull
    # meets a face from behind (normal z > 0) and a ray cast down meets one from behind too (normal z < 0).  Robust at
    # sharp proxy edges, where the old nearest-surface normal test misfired and dug trenches out from the hull.
    pos2 = g.node('GeometryNodeInputPosition').outputs[0]
    sp = g.node('GeometryNodeSampleNearestSurface', data_type='FLOAT_VECTOR')
    g.link(real.outputs[0], sp.inputs['Mesh'])
    g.link(pos2, sp.inputs['Value'])
    g.link(pos2, sp.inputs['Sample Position'])
    rel = g.vmath('SUBTRACT', pos2, sp.outputs[0])
    ru = g.node('GeometryNodeRaycast')
    g.link(real.outputs[0], ru.inputs['Target Geometry'])
    g.link(pos2, ru.inputs['Source Position'])
    ru.inputs['Ray Direction'].default_value = (0.0, 0.0, 1.0)
    ru.inputs['Ray Length'].default_value = 80.0
    _, _, unz = g.sepxyz(ru.outputs['Hit Normal'])
    rd = g.node('GeometryNodeRaycast')
    g.link(real.outputs[0], rd.inputs['Target Geometry'])
    g.link(pos2, rd.inputs['Source Position'])
    rd.inputs['Ray Direction'].default_value = (0.0, 0.0, -1.0)
    rd.inputs['Ray Length'].default_value = 80.0
    _, _, dnz = g.sepxyz(rd.outputs['Hit Normal'])
    inside = g.mul(g.mul(ru.outputs['Is Hit'], rd.outputs['Is Hit']),
                   g.mul(g.math('GREATER_THAN', unz, 0.0), g.math('LESS_THAN', dnz, 0.0)))
    near_c = g.math('LESS_THAN', g.vmath('LENGTH', rel), 12.0)
    ins = g.mul(inside, near_c)
    blur = g.node('GeometryNodeBlurAttribute')
    try:
        blur.data_type = 'FLOAT'
    except Exception:
        pass
    g.link(ins, blur.inputs['Value'])
    blur.inputs['Iterations'].default_value = 1
    bnd = g.mul(g.math('GREATER_THAN', blur.outputs[0], 0.001), g.one_minus(ins))
    px, py, pz = g.sepxyz(pos2)
    _, _, hz = g.sepxyz(rd.outputs['Hit Position'])
    z_in = g.mn(pz, g.sub(hz, 0.15))
    sx, sy, _ = g.sepxyz(sp.outputs[0])
    p_in = g.combxyz(px, py, z_in)
    p_bd = g.combxyz(sx, sy, pz)
    newp2 = g.mixv(ins, g.mixv(bnd, pos2, p_bd), p_in)
    # contact foam: a broken ring of white water where the sea meets a hull (within ~1.2 m of the proxy skin)
    dist_h = g.vmath('LENGTH', rel)
    fpos = g.node('GeometryNodeInputPosition').outputs[0]
    T2 = g.node('GeometryNodeInputSceneTime').outputs['Seconds']
    fx2, fy2, _ = g.sepxyz(fpos)
    patch2 = g.smooth(0.38, 0.62, g.noise(g.combxyz(g.mul(fx2, 1.1), g.mul(fy2, 1.1), g.mul(T2, 0.35)), 1.0, 3))
    hull_f = g.mul(g.mul(g.one_minus(g.smooth(0.0, 0.55, dist_h)), g.one_minus(ins)), g.add(0.08, g.mul(patch2, 0.35)))
    s3 = g.node('GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='POINT')
    s3.inputs['Name'].default_value = 'foam'
    g.link(s2.outputs[0], s3.inputs['Geometry'])
    g.link(g.mx(foam, hull_f), s3.inputs['Value'])
    s4 = g.node('GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='POINT')
    s4.inputs['Name'].default_value = 'hull_in'            # sea_material skips the faces dipping under a hull
    g.link(s3.outputs[0], s4.inputs['Geometry'])
    g.link(ins, s4.inputs['Value'])
    setc = g.node('GeometryNodeSetPosition')
    g.link(s4.outputs[0], setc.inputs['Geometry'])
    g.link(newp2, setc.inputs['Position'])
    dele = setc
    g.link(dele.outputs[0], gout.inputs[0])
    return ng


def sea_cutters():
    """The collection of closed hull proxies whose inside is removed from the sea.  It is linked to the scene but
    hidden from render (hide_render) so the proxies never show; give proxies visible_camera = False as well if they
    are also linked elsewhere."""
    sc = bpy.context.scene
    cut = bpy.data.collections.get('sea_cutters') or bpy.data.collections.new('sea_cutters')
    if cut.name not in sc.collection.children:
        sc.collection.children.link(cut)
    cut.hide_render = True
    return cut


# The Ocean modifier's wind sea (resolution: preview, final).  fetch_jonswap sets where the spectrum peaks: at 60 m
# (rounds 1-3) the peak lay below the grid spacing, so all the energy sat in single grid points - a field of
# pyramids, plain to see at 1080p; at 400 m it is a rolling 3-4 ft sea (height rms 0.2 m) the mesh can carry.
OCEAN = dict(spectrum='JONSWAP', resolution=(10, 20), viewport_resolution=6, spatial_size=180, wind_velocity=8.0,
             wave_scale=0.9, choppiness=1.15, wave_alignment=0.55, damping=0.4, wave_direction=math.radians(-45.0),
             fetch_jonswap=400.0, sharpen_peak_jonswap=0.6, use_foam=True, foam_layer_name='foam_oc',
             foam_coverage=0.25, random_seed=1944, use_normals=False)


def build_sea(focus=(0.0, 0.0), t='06:35', lod='preview', rings=None, coll=None, fps=None, frames=None, name='sea',
              swash=0.28, view=None):
    """Ocean surface around focus.  The still-water level follows the tide (scene['omaha_sea_z'] / 'Sea Level'
    socket, keyed by set_time).  swash: run-up of the last bore in metres of height (0.28 = a sheet running ~14 m up
    the 1:50 flat and a wet band as wide; 0.10 = a quiet edge with a 5 m band) - the ground material draws the sheet,
    its foam front and the wet band on the same phase (scene['omaha_swash']).  Returns the object."""
    import time
    t0 = time.time()
    fps = fps or bpy.context.scene.render.fps or FPS_DEFAULT
    rings = rings or SEA_RINGS.get(lod, SEA_RINGS['preview'])
    H, _, model = _data()

    def keep(cx, cy, step):
        z = _cubic_sample(H, cx, cy, tm.X0, tm.Y0, tm.STEP_H)
        return z < 3.4 + step * 0.05                 # never-flooded land is not needed (HW is z 2.75)
    seen = None
    r_far = rings[1][0] if len(rings) > 1 else 1000            # (the fade of the waves: from the rings as given)
    if view is not None and view.is_camera:                    # fine water only where the camera looks, 64 m cells
        rings = _view_rings(rings, 64.0)                       # elsewhere (it is evaluated 4 times a frame)
        zs = sea_level(t)
        seen = lambda sx, sy, size: view.seen(sx, sy, zs, size + 4.0)
    V, Q, _ = _ring_grids(focus[0], focus[1], rings, keep=keep, seen=seen)
    x, y = V[:, 0], V[:, 1]
    verts = np.column_stack([x, y, np.zeros_like(x)])
    ob = mesh_from_arrays(name, verts, Q, coll)
    me = ob.data
    bed = ground_z(x, y, fine=False)
    s, d = shore_sd_fast(x, y, focus)
    set_attr(me, 'base', verts, 'FLOAT_VECTOR')
    set_attr(me, 'bed_z', bed)
    set_attr(me, 'd_shore', d)
    set_attr(me, 's_shore', s)
    _, _, nxs, nys = model.shore.point(s, 0.0)
    set_attr(me, 'n_shore', np.column_stack([nxs, nys, np.zeros_like(nxs)]), 'FLOAT_VECTOR')
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    # --- Ocean modifier: wind NW 10-18 kn (weather.wind), waves 3-4 ft offshore, short and choppy (sea_state)
    oc = ob.modifiers.new('Ocean', 'OCEAN')
    oc.geometry_mode = 'DISPLACE'
    for k, v in dict(OCEAN, resolution=OCEAN['resolution'][lod == 'final']).items():
        try:
            setattr(oc, k, v)
        except Exception as e:
            print('[world] ocean param', k, e)
    sc = bpy.context.scene
    f0, f1 = frames or (sc.frame_start, sc.frame_end)
    sc['omaha_secs'] = f0 / fps                   # scene clock for shaders (ground swash wetness follows the surf)
    sc.keyframe_insert('["omaha_secs"]', frame=f0)
    sc['omaha_secs'] = (f1 + 1) / fps
    sc.keyframe_insert('["omaha_secs"]', frame=f1 + 1)
    _linear(sc)
    oc.time = f0 / fps
    ob.keyframe_insert('modifiers["Ocean"].time', frame=f0)
    oc.time = (f1 + 1) / fps
    ob.keyframe_insert('modifiers["Ocean"].time', frame=f1 + 1)
    _linear(ob)
    # --- surf / tide nodes
    ng = bpy.data.node_groups.get('SeaSurf2') or _seasurf_group()
    gm = ob.modifiers.new('SeaSurf', 'NODES')
    gm.node_group = ng
    gm[modifier_input_id(ng, 'Focus')] = (focus[0], focus[1], 0.0)
    gm[modifier_input_id(ng, 'Fade Start')] = float(r_far * 0.8)
    gm[modifier_input_id(ng, 'Fade End')] = float(r_far * 1.6)
    gm[modifier_input_id(ng, 'Sea Level')] = sea_level(t)
    gm[modifier_input_id(ng, 'Swash')] = float(swash)
    sc['omaha_swash'] = float(swash)
    ob.data.materials.append(wm.sea_material())
    ob['omaha_sea'] = True
    print(f'[world] sea {len(V)} verts in {time.time() - t0:.1f}s')
    return ob


def _linear(ob):
    try:
        import ok
        for fc in ok.fcurves(ob):
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
            fc.extrapolation = 'LINEAR'
    except Exception as e:
        print('[world] fcurve', e)


# ======================================================================================================== sky + light
def build_sky(t='06:35'):
    w = wm.sky_world()
    bpy.context.scene.world = w
    sun = bpy.data.objects.get('omaha_sun')
    if sun is None:
        ld = bpy.data.lights.new('omaha_sun', 'SUN')
        sun = bpy.data.objects.new('omaha_sun', ld)
        bpy.context.scene.collection.objects.link(sun)
    sun.data.angle = math.radians(16.0)               # the sun through thin cloud: a very soft source
    # behind the deck the disc is never seen: no camera or mirror visibility (the sky's glow carries reflections)
    for k in ('visible_camera', 'visible_glossy', 'visible_transmission'):
        try:
            setattr(sun, k, False)
        except Exception as e:
            print('[world] sun', k, e)
    try:
        sun.data.cycles.max_bounces = 1024
    except Exception as e:
        print('[world] sun max_bounces', e)
    set_time(t)
    return w, sun


def _key_scene_prop(sc, key, val, frame):
    sc[key] = float(val)
    if frame is not None:
        sc.keyframe_insert(f'["{key}"]', frame=frame)


def set_time(t, frame=None, scene=None):
    """Set (and with frame, keyframe) everything that depends on the documentary clock: still-water level (sea
    geometry nodes + every material through scene['omaha_sea_z']), sun lamp direction / colour / strength, sky,
    cloud drift, burn scars.  Call once per key (e.g. at the first and last frame of a shot)."""
    sc = scene or bpy.context.scene
    L = light_state(t)
    m = L['minutes']
    _key_scene_prop(sc, 'omaha_time_min', m, frame)
    _key_scene_prop(sc, 'omaha_sea_z', L['sea_z'], frame)
    _key_scene_prop(sc, 'omaha_burn', burn_progress(m), frame)
    _key_scene_prop(sc, 'omaha_sun_el', L['alt'], frame)
    _key_scene_prop(sc, 'omaha_sun_az', L['az'], frame)
    _key_scene_prop(sc, 'omaha_cover', L['cover'], frame)
    _key_scene_prop(sc, 'omaha_sky_bright', L['bright'], frame)
    # cloud drift: NW wind ~15 kn at the surface, ~10 m/s at the deck (toward the SE)
    drift = (m - 6 * 60) * 60.0 * 10.0
    _key_scene_prop(sc, 'omaha_wind_x', drift * 0.707, frame)
    _key_scene_prop(sc, 'omaha_wind_y', -drift * 0.707, frame)
    w = sc.world
    if w is not None and w.node_tree is not None:
        for key in ('omaha_sky_bright', 'omaha_cover', 'omaha_sun_el', 'omaha_sun_az', 'omaha_wind_x', 'omaha_wind_y'):
            nd = w.node_tree.nodes.get(key)
            if nd is not None:
                nd.outputs[0].default_value = float(sc[key])
                if frame is not None:
                    nd.outputs[0].keyframe_insert('default_value', frame=frame)
        sk = w.node_tree.nodes.get('sky_tex')
        if sk is not None:
            sk.sun_elevation = math.radians(max(L['alt'], -5.0))
            # Blender sky: sun_rotation is measured counter-clockwise from +X; compass azimuth is clockwise from +Y
            sk.sun_rotation = math.radians((90.0 - L['az']) % 360.0)
            if frame is not None:
                sk.keyframe_insert('sun_elevation', frame=frame)
                sk.keyframe_insert('sun_rotation', frame=frame)
    sun = bpy.data.objects.get('omaha_sun')
    if sun is not None:
        el = math.radians(max(L['alt'], 0.5)); az = math.radians(L['az'])
        from mathutils import Vector
        d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
        sun.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        sun.data.energy = L['sun_strength']
        sun.data.color = L['sun_color']
        if frame is not None:
            sun.keyframe_insert('rotation_euler', frame=frame)
            sun.data.keyframe_insert('energy', frame=frame)
            sun.data.keyframe_insert('color', frame=frame)
    air = bpy.data.objects.get('omaha_air')
    for mat in bpy.data.materials:
        if 'omaha_air_sigma' in mat and mat.node_tree is not None:
            nd = mat.node_tree.nodes.get('air_bright')
            if nd is not None:
                nd.outputs[0].default_value = L['bright']
                if frame is not None:
                    nd.outputs[0].keyframe_insert('default_value', frame=frame)
    if air is not None and sun is not None:
        # the slab absorbs the sun lamp on its slant path (real haze scatters it forward): give most of it back
        tau = float(air['omaha_air_tau']) / max(math.sin(math.radians(max(L['alt'], 2.0))), 0.03)
        comp = min(math.exp(min(tau, 20.0)), 4.0)
        sun.data.energy = L['sun_strength'] * comp
        if frame is not None:
            sun.data.keyframe_insert('energy', frame=frame)
    for ob in bpy.data.objects:
        if ob.get('omaha_sea'):
            gm = ob.modifiers.get('SeaSurf')
            if gm is not None and gm.node_group is not None:
                key = modifier_input_id(gm.node_group, 'Sea Level')
                gm[key] = L['sea_z']
                if frame is not None:
                    ob.keyframe_insert(f'modifiers["SeaSurf"]["{key}"]', frame=frame)
    try:
        import look
        look.set_haze(sc, L)
    except Exception as e:
        print('[world] look.set_haze skipped:', e)
    return L


def animate_time(t0, t1, f0, f1, scene=None):
    """Key the documentary clock linearly from t0 at frame f0 to t1 at frame f1 (tide, sun, sky drift...)."""
    set_time(t0, f0, scene)
    set_time(t1, f1, scene)
    sc = scene or bpy.context.scene
    for idb in [sc, sc.world, sc.world.node_tree if sc.world else None] + [o for o in bpy.data.objects if o.get('omaha_sea') or o.name == 'omaha_sun']:
        if idb is None:
            continue
        _linear(idb)


# ======================================================================================================== haze
def build_haze(focus=(0.0, 0.0), visibility_km=16.0, top=600.0, size=90000.0, coll=None):
    """Aerial perspective as a real, homogeneous volume slab (sea level to 'top' metres, the cloud-deck base):
    visibility ~10 miles
    (defences.json weather.visibility; Koschmieder: extinction = 3.912 / visibility).  Being in the render, it hazes
    smoke and every effect correctly (a compositor mist pass cannot see volumes)."""
    import nb
    sigma = 3.912 / (visibility_km * 1000.0)
    mat, g = nb.new_material('omaha_haze')
    pv = g.node('ShaderNodeVolumePrincipled')
    g.set(pv.inputs['Color'], (0.80, 0.83, 0.86))
    g.set(pv.inputs['Density'], sigma)
    g.set(pv.inputs['Anisotropy'], 0.45)
    g.set(pv.inputs['Absorption Color'], (1.0, 1.0, 1.0))      # pure scattering: haze brightens, it does not darken
    g.output_material(volume=pv.outputs[0])
    ob = bpy.data.objects.get('omaha_haze')
    if ob is None:
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        me = bpy.data.meshes.new('omaha_haze')
        bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new('omaha_haze', me)
        (coll or bpy.context.scene.collection).objects.link(ob)
        me.materials.append(mat)
    ob.scale = (size, size, top + 40.0)
    ob.location = (focus[0], focus[1], (top + 40.0) / 2 - 40.0)
    for k in ('visible_shadow',):
        try:
            setattr(ob, k, False)
        except Exception as e:
            print('[world] haze', k, e)
    ob['omaha_haze_sigma'] = sigma
    return ob


# ======================================================================================================== air (round 2)
AIR_COLOR = wm.HORIZON                  # pale blue-grey (linear), times the sky brightness: LOOK.md 3 / 4; the same
#                                         as the low sky, so the horizon melts and haze is never brighter than the sky
VEIL_COLOR = (0.335, 0.375, 0.415)      # drifting smoke / dust veils: paler and greyer than the haze
WIND_TO = (0.707, -0.707)               # NW wind (defences.json weather.wind): the air moves toward the SE


def build_air(focus=(0.0, 0.0), visibility_km=2.0, smoke=0.35, high_visibility_km=10.0, layer_top=(6.0, 12.0),
              top=160.0, size=90000.0, veil_speed=5.0, frames=None, seed=0, coll=None, scatter=0.0, view=None,
              max_veils=14):
    """The air of the reference frames (LOOK.md 3: haze eats the distance), rendered in the picture itself.

    Homogeneous slabs that only ABSORB and EMIT: along every ray Cycles integrates them in closed form,
    L = L_surface * exp(-sigma d) + L_haze * (1 - exp(-sigma d)),  sigma = 3.912 / visibility (Koschmieder).  That
    is exactly aerial perspective, and because nothing is sampled there is no volume noise, no flicker and no banding
    at any sample count - the same picture at preview and at final quality - and smoke, fire and spray inside it are
    hazed correctly (a compositor depth haze cannot do that).  The haze colour follows the light (world.set_time);
    the sky low down is seen through kilometres of it, so the horizon melts into the sky.

    Two layers, because the references differ by camera height: at ground level (R2, R4) the distance goes pale
    within 100-300 m, but a gun looking DOWN from the bluff (R1) still sees dark sand and steel at its range.
      visibility_km       2.0: the BEACH LAYER - smoke, dust and spray hanging over the flat and the shingle, from the
                          sea up to layer_top (two stacked slabs, tops at z 6 and 12 m MSL, half the density each, so
                          the layer has no edge).  A camera inside it loses a fifth of its contrast by 100 m, has
                          pale silhouettes at 300 m and nothing distinct beyond ~1.5 km.  This is the film look and a
                          deliberate departure from the record for the picture.
      high_visibility_km  10.0: the general air above, to 'top' metres (the record: about 10 miles outside the smoke,
                          defences.json weather.visibility = 16; 10 keeps the ships of the bombardment line as pale
                          shapes).  A camera on the bluff looks through only 30-60 m of the beach layer.
      smoke               0..1: drifting pale veils near the ground (thin, flattened lumps of denser air, 40-160 m
                          long, 2-9 m thick, moving with the wind at veil_speed m/s; optical depth along the long axis
                          = smoke * 0.5..1.5, so they lower contrast and never read as solid).  World-anchored (hashed
                          180 x 90 m cells): every shot of the same place and frame sees the same veils.  0 = none.
                          Ground-level frames: 0.35 (0.7-1.0 = a smoke scene).  A camera above the layer looking
                          down: 0.1-0.15 (from above a veil is paler than the wet sand and flattens the frame).
      scatter             fraction of the extinction that scatters instead of emitting (0 = analytic; > 0 lets fires
                          and flashes light the haze, at the price of volume noise - for final renders only).
    The slabs also dim the sun lamp (absorbed, not scattered forward); set_time gives most of it back.
    Returns the top slab object ('omaha_air'); the veils are in the collection 'air_veils'.
    look.setup(haze_mode='volume') (the default once this exists) switches the compositor haze off."""
    import nb
    sc = bpy.context.scene
    L = light_state(sc.get('omaha_time_min', 6 * 60 + 35))

    def air_mat(name, sig, col):
        mat, g = nb.new_material(name)
        dn = g.value(sig * (1.0 - scatter), 'air_sigma')
        ab = g.node('ShaderNodeVolumeAbsorption')
        g.set(ab.inputs['Color'], (0.0, 0.0, 0.0)); g.set(ab.inputs['Density'], dn)
        em = g.node('ShaderNodeEmission')
        rgb = g.node('ShaderNodeRGB'); rgb.name = 'air_color'
        rgb.outputs[0].default_value = (*col, 1.0)
        br = g.value(L['bright'], 'air_bright')
        g.set(em.inputs['Color'], rgb.outputs[0])
        g.set(em.inputs['Strength'], g.mul(dn, br))                      # emission per metre = sigma * L_haze
        out = g.addshader(ab.outputs[0], em.outputs[0])
        if scatter > 0:
            vs = g.node('ShaderNodeVolumeScatter')
            g.set(vs.inputs['Color'], (1.0, 1.0, 1.0)); g.set(vs.inputs['Density'], sig * scatter)
            g.set(vs.inputs['Anisotropy'], 0.5)
            out = g.addshader(out, vs.outputs[0])
        g.output_material(volume=out)
        mat['omaha_air_sigma'] = sig
        return mat
    sig_hi = 3.912 / (high_visibility_km * 1000.0)
    sig_lo = max(0.0, 3.912 / (visibility_km * 1000.0) - sig_hi)
    slabs = [('omaha_air', sig_hi, top)] + [(f'omaha_air_layer{k}', sig_lo / len(layer_top), zt)
                                           for k, zt in enumerate(layer_top)]
    import bmesh
    first = None
    for name, sig, zt in slabs:
        mat = air_mat(name, sig, AIR_COLOR)
        ob = bpy.data.objects.get(name)
        if ob is None:
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            me = bpy.data.meshes.new(name)
            bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new(name, me)
            (coll or sc.collection).objects.link(ob)
            me.materials.append(mat)
        ob.scale = (size, size, zt + 40.0)
        ob.location = (focus[0], focus[1], (zt + 40.0) / 2 - 40.0)
        ob.visible_shadow = True
        first = first or ob
    # vertical optical depth from the sand (z ~ 1 m) to space: what the sun lamp loses per unit of 1 / sin(altitude)
    first['omaha_air_tau'] = sig_hi * top + sum((sig_lo / len(layer_top)) * max(zt - 1.0, 0.0) for zt in layer_top)
    sc['omaha_haze_mode'] = 'volume'
    sc['omaha_air_vis_km'] = visibility_km
    if smoke > 0:
        _build_veils(focus, smoke, veil_speed, frames, seed, air_mat, view=view, max_veils=max_veils)
    set_time(sc.get('omaha_time_min', 6 * 60 + 35))
    return first


def _build_veils(focus, smoke, speed, frames, seed, air_mat, view=None, max_veils=14):
    """Drifting pale veils: flattened, lumpy ellipsoids of denser absorbing / emitting air (see build_air).
    Round 2b: the candidates are world-anchored hashed cells as before, but the cap now keeps the veils NEAREST the
    shot (the first pass filled it from 700 m up the beach, so no frame ever showed one), a veil is as dense across
    its short axis as the README says, and with a camera view at least three veils cross the frustum between 20 and
    200 m (the cells there are made to hold their veil whatever their hash says - which cells do is then the only
    thing that depends on the camera) - unless the camera stands more than 12 m above the ground (see below)."""
    import bmesh, world_props as wp
    from mathutils import Vector, noise as mnoise
    sc = bpy.context.scene
    fps = sc.render.fps or FPS_DEFAULT
    f0, f1 = frames or (sc.frame_start, sc.frame_end)
    vc = bpy.data.collections.get('air_veils') or bpy.data.collections.new('air_veils')
    if vc.name not in sc.collection.children:
        sc.collection.children.link(vc)
    for o in list(vc.objects):
        bpy.data.objects.remove(o)
    # three lumpy unit blobs shared by all veils
    blobs = []
    for k in range(3):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in bm.verts:
            n = mnoise.noise(v.co * 1.3 + Vector((k * 7.3, 1.1, 2.9))) * 0.30 + \
                mnoise.noise(v.co * 2.9 + Vector((3.1, k * 5.7, 0.4))) * 0.12
            v.co *= 1.0 + n
        me = bpy.data.meshes.new(f'air_veil_{k}')
        bm.to_mesh(me); bm.free()
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
        blobs.append(me)
    CS, CD = 180.0, 90.0
    t_mid = 0.5 * (f0 + f1) / fps                          # the veils are where the hash says at the middle of the shot

    def cell(ic, jc):
        u = wp.H(np.array([ic] * 8), np.array([jc] * 8), 900 + seed + np.arange(8))
        s = (ic + u[1]) * CS; d = (jc + u[2]) * CD
        x, y = shore_xy(s, d)
        return u, float(x), float(y)
    # the anchor of the cap: the middle of the camera's 20-200 m range, or the focus
    cams = getattr(view, 'cams', None) or []
    if cams:
        c0 = cams[len(cams) // 2]
        f2 = np.array(c0['fwd'][:2]); f2 = f2 / max(np.linalg.norm(f2), 1e-6)
        anchor = np.array(c0['p'][:2]) + f2 * 90.0
    else:
        anchor = np.array([focus[0], focus[1]], float)
    fs, fd = shore_sd(float(anchor[0]), float(anchor[1]))
    chosen = {}
    for ic in range(int(math.floor((fs - 700.0) / CS)), int(math.ceil((fs + 700.0) / CS))):
        for jc in range(-1, 4):                                           # d from -90 (bluff foot) to 360 m (the surf)
            u, x, y = cell(ic, jc)
            if u[0] <= 0.35 + 0.5 * smoke:                                # more cells hold a veil as smoke rises
                chosen[(ic, jc)] = (u, x, y)
    # a camera ABOVE the beach layer (a gun on the bluff looking down) gets no forced veils: seen from above a veil
    # is paler than the wet sand under it and, 40-160 m long, covers the whole of a long-lens frame - it took the
    # dark out of the bluff test frame (sand 0.45 where R1 holds 0.35; 0.30 without the veils).  Such a shot sees the
    # hashed veils only, and wants smoke <= 0.15.
    # The same goes for a long lens at ground level (narrower than ~12 degrees, i.e. longer than ~170 mm): a veil put
    # on its axis fills the frame from edge to edge, so it cannot read as a veil - it only greys the picture (the
    # sea-wall test frame at 130 m: hedgehogs pale silhouettes at smoke 0.12).
    low_cam = bool(cams) and float(c0['p'][2]) - max(float(ground_z(float(c0['p'][0]), float(c0['p'][1]))),
                                                      float(sc.get('omaha_sea_z', 0.0))) < 12.0
    low_cam = low_cam and float(c0['tx']) > 0.14          # View pads tx: 170 mm on a 36 mm gate = 0.139
    if cams and low_cam:
        # at least three veils across the view between 20 and 200 m: the cells under three points along the axis
        right = np.array([f2[1], -f2[0]])
        hit = 0
        for (u, x, y) in chosen.values():
            v = np.array([x, y]) - np.array(c0['p'][:2])
            z = float(v @ f2)
            if 20.0 < z < 200.0 and abs(float(v @ right)) < z * c0['tx'] + 8.0:
                hit += 1
        for kf, (dist_, side_) in enumerate(((60.0, 0.4), (115.0, -0.5), (170.0, 0.3))):
            if hit >= 3:
                break
            q = np.array(c0['p'][:2]) + f2 * dist_ + right * (side_ * dist_ * c0['tx'])
            qs, qd = shore_sd(float(q[0]), float(q[1]))
            u, _, _ = cell(int(math.floor(qs / CS)) + 7919 * (kf + 1), int(math.floor(qd / CD)))
            chosen[('view', kf)] = (u, float(q[0]), float(q[1]))            # an extra veil on the view axis
            hit += 1
    order = sorted(chosen.items(), key=lambda kv: (kv[1][1] - anchor[0]) ** 2 + (kv[1][2] - anchor[1]) ** 2)
    n = 0
    for _key, (u, x, y) in order[:max_veils]:                              # keep the volume stack shallow
        k = int(u[3] * 3) % 3
        length = 40.0 + 120.0 * u[4]; width = length * (0.25 + 0.3 * u[5]); thick = 2.5 + 7.0 * u[6]
        zg = max(float(ground_z(x, y)), float(sc.get('omaha_sea_z', 0.0)))
        # optical depth ACROSS the short horizontal axis = smoke * (0.6 .. 2.0): at smoke 0.35 a veil takes 20-50 % of
        # the contrast of what is behind it, at 1.0 up to 85 % - it lowers contrast and is never a wall
        tau = smoke * (0.6 + 1.4 * u[1])
        me = blobs[k].copy()
        me.materials.append(air_mat(f'omaha_veil_{n:02d}', tau / width, VEIL_COLOR))
        ob = bpy.data.objects.new(f'air_veil_{n:02d}', me)
        vc.objects.link(ob)
        ob.scale = (length * 0.5, width * 0.5, thick * 0.5)
        ob.rotation_euler = (0.0, 0.0, math.atan2(WIND_TO[1], WIND_TO[0]) + (u[7] - 0.5) * 0.5)
        # the veil lies ON the ground (its underside 5-25 % of its thickness below it): the first version floated
        # up to 3 m above the sand, over the heads of everything a low camera looks at
        z = zg + thick * (0.25 + 0.2 * u[5])
        for f in (f0, f1 + 1):
            tsec = f / fps - t_mid
            ob.location = (x + WIND_TO[0] * speed * tsec, y + WIND_TO[1] * speed * tsec, z)
            ob.keyframe_insert('location', frame=f)
        _linear(ob)
        ob.visible_shadow = False
        ob['omaha_veil_tau'] = tau
        n += 1
    print(f'[world] air: {n} smoke veils (smoke {smoke}), nearest '
          + ', '.join('%.0f m' % math.hypot(v[1] - anchor[0], v[2] - anchor[1]) for _, v in order[:4]))
    return vc


def add_trample(regions, terrain=None):
    """Paint churned sand / footprints on the ground where men have crossed: regions = [(s0, s1, d0, d1, amount), ...]
    in shore coordinates (amount 0..1, soft 3 m edges).  Writes the vertex attribute 'w_tramp' of the terrain mesh
    and of the sand patch (build_sand_patch), which the ground material adds to the global scene['omaha_trample']
    lanes.  Call after build().  A later call replaces the earlier painting."""
    ter = terrain or bpy.data.objects.get('terrain')
    obs = ([ter] if ter is not None else []) + [o for o in bpy.data.objects if o.get('omaha_sand_patch')]
    for ob in obs:
        me = ob.data
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        w = np.zeros(n, np.float32)
        foc = ob.get('omaha_focus') or ob.get('omaha_patch') or (0.0, 0.0)
        foc = (float(foc[0]), float(foc[1]))
        near = (np.abs(co[:, 0] - foc[0]) < 1300) & (np.abs(co[:, 1] - foc[1]) < 1300)
        s, d = shore_sd_fast(co[near, 0], co[near, 1], foc)
        wn = np.zeros(len(s), np.float32)
        for (s0, s1, d0, d1, amt) in regions:
            e = 3.0
            ws = np.clip((s - s0) / e, 0, 1) * np.clip((s1 - s) / e, 0, 1)
            wd = np.clip((d - d0) / e, 0, 1) * np.clip((d1 - d) / e, 0, 1)
            wn = np.maximum(wn, amt * ws * wd)
        w[near] = wn
        set_attr(me, 'w_tramp', w)
    return ter


# ======================================================================================================== sand patch
def build_sand_patch(view=None, camera=None, frames=None, far=30.0, near=None, cols=300, row=0.035, coll=None,
                     name='sand_patch', lower=0.08):
    """True relief on the sand in front of a low camera (round 2b; LOOK.md R4: the sand at ground level is granular,
    pocked and kicked up - at a grazing angle that only reads as GEOMETRY: lumps hide what is behind them).

    A fan-shaped fine mesh of the ground inside the camera's view from the nearest visible sand to 'far' metres
    (cols columns across the view, rows every 'row' metres growing slowly with distance: 300 x 0.035 m to 30 m is
    ~210,000 vertices), carrying the ground material with TRUE displacement (boot prints, drag marks, lumps, churn,
    megaripples, pocks - the same heights the terrain shows as bump).  The terrain underneath is pushed down by
    'lower' metres so it cannot show through; the relief fades out over the last quarter of the range and at the
    sides of the fan, so there is no seam.  Things placed at ground_z stand on it (the relief is zero-mean).
    Works at every lod and needs no adaptive subdivision (which did nothing in the headless bpy build used for the
    previews).  Use it for cameras up to ~3 m above the sand; from a bluff the bump is enough.
    view: world_props.View (build() passes its own) or camera= / frames=.  Returns the object (None without a camera)."""
    import time
    import world_props as wp
    t0 = time.time()
    if view is None and camera is not None:
        view = wp.View(camera=camera, frames=frames)
    cams = getattr(view, 'cams', None) or []
    if not cams:
        return None
    P = np.array([c['p'] for c in cams]).mean(0)
    spread = float(max(np.linalg.norm(np.array(c['p'][:2]) - P[:2]) for c in cams))
    a_mid = math.atan2(sum(c['fwd'][1] for c in cams), sum(c['fwd'][0] for c in cams))
    az = []; nears = []
    for c in cams:
        hgt = max(0.15, float(c['p'][2]) - float(ground_z(float(c['p'][0]), float(c['p'][1]))))
        low = 1e9
        for sx in (-1, 1):
            for sy in (-1, 1):
                d = c['fwd'] + c['right'] * sx * c['tx'] + c['up'] * sy * c['ty']
                a = math.atan2(d[1], d[0]) - a_mid
                az.append((a + math.pi) % (2 * math.pi) - math.pi)
                hz = math.hypot(d[0], d[1])
                if d[2] < -1e-4:
                    low = min(low, hgt * hz / -d[2])
        nears.append(low)
    near = near if near is not None else max(0.4, min(min(nears) * 0.8 - spread, far * 0.5))
    if near >= far * 0.9:
        print('[world] sand patch: no sand nearer than', far, 'm in view - skipped')
        return None
    pad = 0.07 + spread / max(near, 1.0)
    a0, a1 = min(az) - pad, max(az) + pad
    rho = [near]
    while rho[-1] < far + spread:
        rho.append(rho[-1] + row * (1.0 + rho[-1] / 40.0))
    rho = np.array(rho); ang = np.linspace(a0, a1, int(cols)) + a_mid
    RR, AA = np.meshgrid(rho, ang, indexing='ij')
    x = P[0] + RR * np.cos(AA); y = P[1] + RR * np.sin(AA)
    x = x.ravel(); y = y.ravel()
    mk = masks(x, y)
    z = ground_z(x, y, fine=False) + _fine(x, y, mk) + 0.004
    nr, nc = len(rho), len(ang)
    jj, ii = np.meshgrid(np.arange(nr - 1), np.arange(nc - 1), indexing='ij')
    a = (jj * nc + ii).ravel()
    Q = np.column_stack([a, a + nc, a + nc + 1, a + 1])
    ob = mesh_from_arrays(name, np.column_stack([x, y, z]), Q, coll)
    me = ob.data
    for nm in tm.MASK_NAMES:
        set_attr(me, 'w_' + nm, mk[nm])
    s_sh, d_sh = shore_sd_fast(x, y, (float(P[0]), float(P[1])))
    set_attr(me, 'd_shore', d_sh)
    set_attr(me, 's_shore', s_sh)
    # where the relief fades: the far quarter, the edges of the fan, the first metre
    fr = np.clip((RR - 0.75 * rho[-1]) / (0.25 * rho[-1]), 0, 1)
    fa = np.clip(1.0 - np.minimum(AA - (a0 + a_mid), (a1 + a_mid) - AA) / 0.06, 0, 1)
    fn = np.clip(1.0 - (RR - near) / 1.0, 0, 1)
    fade = np.maximum(np.maximum(fr, fa), fn)
    fade = fade * fade * (3 - 2 * fade)
    set_attr(me, 'disp_fade', fade.ravel())
    # the painted trample of the terrain, if any, carried over
    ter = bpy.data.objects.get('terrain')
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    me.materials.append(wm.ground_material('omaha_ground_disp', displacement=True))
    ob['omaha_sand_patch'] = True
    ob['omaha_patch'] = (float(P[0]), float(P[1]), float(near), float(rho[-1]), float(a0 + a_mid), float(a1 + a_mid))
    # push the terrain under the patch down so it cannot show through the hollows
    if ter is not None and lower > 0:
        n = len(ter.data.vertices)
        co = np.empty(n * 3, np.float32)
        ter.data.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        dx = co[:, 0] - P[0]; dy = co[:, 1] - P[1]
        r = np.hypot(dx, dy)
        an = (np.arctan2(dy, dx) - a_mid + math.pi) % (2 * math.pi) - math.pi
        edge_a = 0.8 / np.maximum(r, 0.5)
        inside = (r > near + 0.8) & (r < rho[-1] - 0.8) & (an > a0 + edge_a) & (an < a1 - edge_a)
        co[inside, 2] -= lower
        ter.data.vertices.foreach_set('co', co.ravel())
        ter.data.update()
    print(f'[world] sand patch {len(x)} verts, {near:.1f}-{rho[-1]:.1f} m, {math.degrees(a1 - a0):.0f} deg '
          f'in {time.time() - t0:.1f}s')
    return ob


# ======================================================================================================== one call
def build(focus=None, t='06:35', lod='preview', parts=None, frames=None, radius=None, camera=None,
          air=None, pools=1.0, trample=0.0, obstacle_density=None, gaps=None, displacement=None, sand_patch=None,
          wet_reach=1.0, swash=0.28):
    """Build the world for a shot.
      camera: the shot camera (animated or not) - recommended.  Near-field instances (pebbles, plants) fill the union
              of its frusta over frames=(f0, f1); terrain and sea LOD rings centre on it.  Without frames the scene
              frame range is used.
      focus:  (x, y) - the old single-point mode (instances in circles around it); overrides the camera's ring centre
              if both are given.
    parts: subset of ('terrain', 'sea', 'sky', 'haze', 'obstacles', 'shingle', 'vegetation', 'structures', 'trees').
           lod='final' adds 'haze' (in-render aerial perspective; look.setup(haze_mode='volume') then skips the
           compositor haze).  radius: dict overriding instance ranges per part.  Returns dict of objects (+ 'view').
    Round 2 (reference-driven look, LOOK.md) - all optional, the defaults keep the round-1 behaviour:
      air:     True or dict(visibility_km=2.0, smoke=0.35, ...) -> build_air(): the in-render aerial perspective and
               drifting smoke veils, at every lod (replaces 'haze'; use look.setup(haze_mode='volume')).
      pools:   amount of standing water on the flat (scene['omaha_pools'], 1 = default patchwork, 0.5 sparse, 1.5 a
               sheet); trample: 0..1 footprints / churned sand in lanes up the beach (scene['omaha_trample']; see also
               add_trample for painted regions).  Both are scene properties and can be keyed.
      obstacle_density: [(s0, s1, k), ...] local thickening of the obstacle bands (world_props.obstacles(density=));
               gaps: [(s0, s1), ...] lanes blown by the engineers.
      sand_patch: True or dict(far=30, cols=300, row=0.035) -> build_sand_patch(): real relief on the sand in front
               of the camera (needs camera=); use it whenever the camera is within ~3 m of the sand.
      wet_reach: metres above the water to which the sand stays saturated and dark (scene['omaha_wet_reach']: 1.0 =
               the broad dark foreshore of R1, 0.2 = pale sand close to the edge as in R5).
      swash:   run-up of the swash in metres of height (0.28 = a sheet and wet band ~14 m wide on the 1:50 flat,
               0.10 = a quiet edge); sets the sea modifier and scene['omaha_swash'] together.
      displacement: True / False forces shader displacement + adaptive subdivision on the terrain (default: only
               lod='final' without a sand patch)."""
    import world_props as wp
    parts = parts or ('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation', 'structures', 'trees') + \
        (('haze',) if lod == 'final' else ())
    radius = radius or {}
    sc = bpy.context.scene
    if frames is None:
        frames = (sc.frame_start, sc.frame_end)
    env = bpy.data.collections.get('world') or bpy.data.collections.new('world')
    if env.name not in sc.collection.children:
        sc.collection.children.link(env)
    view = None
    if camera is not None:
        view = wp.View(camera=camera, frames=frames)
        ring0 = (LOD_RINGS.get(lod, LOD_RINGS['preview']))[0][0]
        ring_focus = view.focus_xy(ahead=0.35 * ring0)
    if focus is None:
        focus = ring_focus if camera is not None else (0.0, 0.0)
    out = {'view': view}
    # ground and water at full detail only where the camera looks (OMAHA_FULL_WORLD=1: everywhere, as before -
    # to compare; the picture should not change)
    rview = None if os.environ.get('OMAHA_FULL_WORLD') else view
    sc['omaha_pools'] = float(pools)
    sc['omaha_trample'] = float(trample)
    sc['omaha_wet_reach'] = float(wet_reach)

    def V(part, r):
        """The view for an instance layer: the camera's, or a circle of radius r around focus."""
        return view if view is not None else wp.View(focus=focus, radius=r)
    if 'sky' in parts:
        out['sky'] = build_sky(t)
    else:
        set_time(t)
    if air:
        akw = dict(air) if isinstance(air, dict) else {}
        akw.setdefault('view', view)
        out['air'] = build_air(focus, coll=env, frames=frames, **akw)
    elif 'haze' in parts:
        out['haze'] = build_haze(focus, coll=env)
        sc['omaha_haze_mode'] = 'volume'
    if 'terrain' in parts:
        if sand_patch and view is not None and displacement is None:
            displacement = False               # the patch carries the relief; no second displaced surface under it
        if displacement is None and lod == 'final' and camera is not None and camera.data.lens > 120.0:
            # a long lens makes a pixel a fraction of a millimetre wide on the ground near the camera, and adaptive
            # subdivision dices that ground (off screen too) by the pixel: the 250 mm gun view asked Cycles for more
            # memory than a 64-bit size holds.  Centimetre relief at telephoto distances is below a pixel anyway.
            displacement = False
            print(f'[world] lens {camera.data.lens:.0f} mm: terrain relief as bump, not displacement')
        if displacement is None and lod == 'final' and rview is not None and rview.is_camera:
            # out at sea: with no ground that is dry or under less than 1.5 m of water within 150 m of the camera,
            # centimetre relief is far below a pixel, and dicing the whole shore every frame buys nothing
            zs = sea_level(t)
            g = np.arange(-150.0, 151.0, 10.0)
            gx, gy = np.meshgrid(g, g)
            if not any((ground_z(gx.ravel() + c['p'][0], gy.ravel() + c['p'][1], fine=False) > zs - 1.5).any()
                       for c in view.cams):
                displacement = False
                print('[world] no ground within 150 m of the camera: terrain relief as bump, not displacement')
        out['terrain'] = build_terrain(focus, lod, coll=env, displacement=displacement, view=rview)
        if sand_patch and view is not None:
            pkw = dict(sand_patch) if isinstance(sand_patch, dict) else {}
            if lod == 'final':
                pkw.setdefault('cols', 900); pkw.setdefault('row', 0.015)
            out['sand_patch'] = build_sand_patch(view, coll=env, **pkw)
    if 'sea' in parts:
        out['sea'] = build_sea(focus, t, lod, coll=env, frames=frames, swash=swash, view=rview)
    if 'obstacles' in parts:
        r = radius.get('obstacles', 2500 if lod != 'final' else 6000)
        if obstacle_density is not None:
            wp.set_density(obstacle_density)
        out['obstacles'] = wp.build_obstacles(focus, r, lod=lod, coll=env, view=V('obstacles', r), gaps=gaps)
    if 'shingle' in parts:
        r = radius.get('shingle', 18 if lod != 'final' else 45)
        out['shingle'] = wp.build_shingle(focus, r, lod=lod, coll=env, view=V('shingle', r))
    if 'vegetation' in parts:
        r = radius.get('vegetation', 90 if lod != 'final' else 260)
        out['vegetation'] = wp.build_vegetation(focus, r, lod=lod, coll=env, view=V('vegetation', r))
    if 'trees' in parts:
        r = radius.get('trees', 3500 if lod != 'final' else 6000)
        out['trees'] = wp.build_trees(focus, r, lod=lod, coll=env, view=V('trees', r))
    if 'structures' in parts:
        r = radius.get('structures', 3000 if lod != 'final' else 8000)
        out['structures'] = wp.build_structures(focus, r, lod=lod, coll=env, view=V('structures', r))
    return out
