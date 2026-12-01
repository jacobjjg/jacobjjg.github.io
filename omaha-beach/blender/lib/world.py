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
  build_haze()                      in-render aerial perspective volume; added automatically for lod='final' (then
                                    look.setup uses haze_mode='volume' and skips the Depth-pass haze, which is not
                                    anti-aliased).  Previews use the compositor haze (faster, no volume noise).
  look.py                           the grade (compositor): haze, halation, bleach bypass, cool grade, vignette, grain.

LOD / quality: lod='preview' (fast CPU previews) | 'final' (Mac Studio).  rings=[(half_size_m, step_m), ...] overrides
the terrain rings; radius={part: metres} overrides instance ranges.  Final turns on zero-mean shader displacement with
Cycles adaptive subdivision near the camera, 3x denser foliage, finer pebbles and the haze volume.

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


def light_state(t):
    """Everything the sky / sun / grade need at documentary time t."""
    m = minutes(t)
    alt, az = sun_position(m)
    # brightness of the overcast: civil dawn 05:17, sunrise 05:58 (defences.json light); a deck ~4/5 to full cover
    # (weather.cloud: partial to heavy overcast, breaking later in the morning)
    day = 1.0 / (1.0 + math.exp(-(alt + 2.0) / 2.2))                     # twilight ramp
    bright = 0.07 + 1.25 * day * (0.55 + 0.45 * min(1.0, max(0.0, alt / 20.0)))
    cover = 0.92 - 0.25 * min(1.0, max(0.0, (m - 8 * 60) / 150.0))       # breaks open up after ~08:00
    sun_strength = max(0.0, min(1.0, (alt + 0.5) / 6.0)) * (0.25 + 1.6 * (1 - cover)) * 1.2
    warm = max(0.0, min(1.0, 1 - alt / 25.0))
    sun_col = (1.0, 0.78 + 0.2 * (1 - warm), 0.58 + 0.38 * (1 - warm))
    return dict(alt=alt, az=az, bright=bright, cover=cover, sun_strength=sun_strength, sun_color=sun_col,
                sea_z=sea_level(m), minutes=m)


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


def ground_z(x, y, fine=True):
    """Ground height (scene z, metres) at x, y - scalars or numpy arrays.  Same function the terrain mesh is built
    from, so a figure placed at ground_z stands on the rendered surface (within ~1 cm on the beach)."""
    H, _, _ = _data()
    scalar = np.isscalar(x) and np.isscalar(y)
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


def _ring_grids(cx, cy, rings, keep=None):
    """Square LOD rings around (cx, cy).  rings = [(half, step), ...] inner -> outer; each step divides the next.
    Returns verts (N, 2) and quads (M, 4) of the union, with T-junction skirts on inner borders (see 'skirt')."""
    allv = []; allq = []; off = 0
    inner = None
    skirts = []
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
        if inner is not None:
            ix0, iy0, ix1, iy1 = inner
            c = V[Q].mean(1)
            hole = (c[:, 0] > ix0) & (c[:, 0] < ix1) & (c[:, 1] > iy0) & (c[:, 1] < iy1)
            Q = Q[~hole]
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


LOD_RINGS = {
    'preview': [(220, 1.0), (900, 4.0), (3600, 16.0), (40000, 512.0)],
    'final': [(300, 0.5), (1200, 2.0), (4800, 8.0), (40000, 256.0)],
    'overview': [(700, 2.0), (2800, 8.0), (6400, 32.0), (40000, 512.0)],
}


def build_terrain(focus=(0.0, 0.0), lod='preview', rings=None, coll=None, name='terrain', displacement=None):
    """The ground mesh around focus (x, y).  Returns the object."""
    import time
    t0 = time.time()
    rings = rings or LOD_RINGS.get(lod, LOD_RINGS['preview'])
    V, Q, skirts = _ring_grids(focus[0], focus[1], rings)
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


def build_sea(focus=(0.0, 0.0), t='06:35', lod='preview', rings=None, coll=None, fps=None, frames=None, name='sea'):
    """Ocean surface around focus.  The still-water level follows the tide (scene['omaha_sea_z'] / 'Sea Level'
    socket, keyed by set_time).  Returns the object."""
    import time
    t0 = time.time()
    fps = fps or bpy.context.scene.render.fps or FPS_DEFAULT
    rings = rings or SEA_RINGS.get(lod, SEA_RINGS['preview'])
    H, _, model = _data()

    def keep(cx, cy, step):
        z = _cubic_sample(H, cx, cy, tm.X0, tm.Y0, tm.STEP_H)
        return z < 3.4 + step * 0.05                 # never-flooded land is not needed (HW is z 2.75)
    V, Q, _ = _ring_grids(focus[0], focus[1], rings, keep=keep)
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
    for k, v in (('spectrum', 'JONSWAP'), ('resolution', 10 if lod != 'final' else 20),
                 ('viewport_resolution', 6), ('spatial_size', 180), ('wind_velocity', 8.0),
                 ('wave_scale', 0.9), ('choppiness', 1.15), ('wave_alignment', 0.55), ('damping', 0.4),
                 ('wave_direction', math.radians(-45.0)), ('fetch_jonswap', 60.0), ('sharpen_peak_jonswap', 0.6),
                 ('use_foam', True), ('foam_layer_name', 'foam_oc'), ('foam_coverage', 0.25), ('random_seed', 1944),
                 ('use_normals', False)):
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
    r_far = rings[1][0] if len(rings) > 1 else 1000
    gm[modifier_input_id(ng, 'Fade Start')] = float(r_far * 0.8)
    gm[modifier_input_id(ng, 'Fade End')] = float(r_far * 1.6)
    gm[modifier_input_id(ng, 'Sea Level')] = sea_level(t)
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
    sun.data.angle = math.radians(12.0)               # the sun through thin cloud: a very soft source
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


# ======================================================================================================== one call
def build(focus=None, t='06:35', lod='preview', parts=None, frames=None, radius=None, camera=None):
    """Build the world for a shot.
      camera: the shot camera (animated or not) - recommended.  Near-field instances (pebbles, plants) fill the union
              of its frusta over frames=(f0, f1); terrain and sea LOD rings centre on it.  Without frames the scene
              frame range is used.
      focus:  (x, y) - the old single-point mode (instances in circles around it); overrides the camera's ring centre
              if both are given.
    parts: subset of ('terrain', 'sea', 'sky', 'haze', 'obstacles', 'shingle', 'vegetation', 'structures', 'trees').
           lod='final' adds 'haze' (in-render aerial perspective; look.setup(haze_mode='volume') then skips the
           compositor haze).  radius: dict overriding instance ranges per part.  Returns dict of objects (+ 'view')."""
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

    def V(part, r):
        """The view for an instance layer: the camera's, or a circle of radius r around focus."""
        return view if view is not None else wp.View(focus=focus, radius=r)
    if 'sky' in parts:
        out['sky'] = build_sky(t)
    else:
        set_time(t)
    if 'haze' in parts:
        out['haze'] = build_haze(focus, coll=env)
        sc['omaha_haze_mode'] = 'volume'
    if 'terrain' in parts:
        out['terrain'] = build_terrain(focus, lod, coll=env)
    if 'sea' in parts:
        out['sea'] = build_sea(focus, t, lod, coll=env, frames=frames)
    if 'obstacles' in parts:
        r = radius.get('obstacles', 2500 if lod != 'final' else 6000)
        out['obstacles'] = wp.build_obstacles(focus, r, lod=lod, coll=env, view=V('obstacles', r))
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
