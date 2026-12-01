"""world.py - Omaha Beach, 6 June 1944: terrain, beach, sea, sky and light for every shot (Blender 5.0, Cycles).

README
======
    import world
    W = world.build(focus=(x, y), t='06:35', lod='preview')      # everything a shot needs, around a focus point
    world.set_time('06:41', frame=1)                             # tide, sun, sky, burn scars; keyable per frame
    z = world.ground_z(x, y)                                     # ground height (scalar or numpy arrays), matches mesh

Frame: geo.py (origin 49.3690 N 0.8820 W, +X east, +Y north, z = 0 mean sea level).  Time: the H-Hour clock (BDST),
given as 'HH:MM[:SS]' or minutes after midnight.

Pieces (each callable on its own; build() calls them all):
  build_terrain(focus, lod|rings)   ground mesh in square LOD rings around focus; the whole film area (10 x 6 km) plus
                                    a far skirt to the horizon.  Vertex attributes w_* (surface classes) drive the
                                    ground material (world_mats.ground_material).
  build_sea(focus, lod, t)          ocean surface: Ocean modifier (3-4 ft Channel chop, wind NW 15 kn) + 'SeaSurf'
                                    geometry nodes (tide level, shoaling, breakers on the sandbars, swash, foam and
                                    depth attributes for the shader).  Works with craft: put a closed proxy of each hull
                                    in the collection 'sea_cutters' and the water inside it is removed.
  build_sky(t) / set_time(t, frame) overcast stratocumulus dawn sky (sun 05:58 rise, 06:30 alt 3.3 deg az 58 deg), weak
                                    soft sun lamp, scene props omaha_sea_z / omaha_burn / omaha_sun_* (keyed if frame).
  world_props.build_obstacles(...)  Element C, stakes (every third mined), log ramps (mined), hedgehogs - bands and counts
                                    from research/defences.json, densest before the draws; obstacles() lists them.
  world_props.build_shingle(...)    real pebble instances near the camera (shingle far away is shaded).
  world_props.build_vegetation(...) grass, bracken, gorse, bramble, marram instances near the camera; hedgerow trees and
                                    draw woods everywhere (instances).
  world_props.build_structures(...) sea wall (masonry then timber) + concertina wire, beach-road villas (many ruined),
                                    Vierville / St-Laurent / Colleville village blocks.
  build_haze()                      optional in-render aerial perspective volume (parts += ('haze',)); by default the
                                    haze is done in look.py from the Depth pass (faster, no volume noise).
  look.py                           the grade (compositor): haze, halation, bleach bypass, cool grade, vignette, grain.

LOD / quality: lod='preview' (fast CPU previews) | 'final' (Mac Studio).  rings=[(half_size_m, step_m), ...] overrides
the terrain rings; radius arguments set how far instances are scattered.  Final turns on shader displacement with
Cycles adaptive subdivision near the camera.

Sourced vs interpolated
  Sourced (research/defences.json, assault.json): high-water line polyline, draw mouths, strongpoint anchors, tidal
  flat width (275 m) and slope (5.5 m), bar/runnel zone, shingle height/width/stone size, sea wall extent, height and
  build, eastern dunes/marsh/ditches, bluff heights and character, obstacle bands/distances/counts/sizes, tide curve,
  sun track, wind, sea state, visibility, grass-fire zone.
  Interpolated / invented (no DEM reachable; marked low confidence): every height between those anchors, the inland
  courses of the draws, field pattern, village layouts, vegetation species and density, bar shapes.
  Heightmap hook: terrain_model.load() returns the 2 m grid H (MSL metres, rows = +Y).  To use a real DEM (IGN RGE ALTI
  1 m / Litto3D, see forces.json terrain), resample it onto the same grid (X0..X1, Y0..Y1, STEP_H), convert IGN69 to
  this datum and call set_heightmap(H); ground_z, the meshes and all placement follow it.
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
    shape (ny, nx) over terrain_model X0..X1 / Y0..Y1).  Masks stay procedural."""
    _HOOK['H'] = np.asarray(H, dtype=np.float32)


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


def landmark(name):
    """(x, y) of a named place: a draw ('D-1'..'F-1'), a strongpoint ('WN60'..'WN74'), 'percee'."""
    _, _, model = _data()
    for dr in model.draws:
        if dr['name'] == name:
            return tuple(dr['pts'][0])
    import json
    p = os.path.join(_here, '..', '..', 'research', 'defences.json')
    try:
        d = json.load(open(p))
        for sp in d['strongpoints']:
            if sp['id'].split()[0] == name:
                return geo.ll_to_xy(sp['lat'], sp['lon'])
    except Exception:
        pass
    if name == 'percee':
        return geo.ll_to_xy(*tm.POINTE_DE_LA_PERCEE_LL)
    raise KeyError(name)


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
    for p in me.polygons:
        pass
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
        except Exception:
            pass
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
    ng, g, gin, gout = gn_group('SeaSurf')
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
    off2 = g.vmath('SCALE', off, None)
    sc_node = off2.node
    g.set(sc_node.inputs['Scale'], att)
    # surf: shore-parallel swell travelling shoreward, period ~6.5 s, wavelength ~35 m in the shallows
    T_p = gin.outputs['Period']
    phase_n = g.add(g.mul(g.noise(g.combxyz(g.div(ssh, 180.0), 0.0, 0.0), 1.0, 2), 1.6),
                    g.mul(g.noise(g.combxyz(g.div(ssh, 40.0), g.div(dsh, 60.0), 0.0), 1.0, 3), 0.5))
    ph = g.mul(6.2832, g.add(g.add(g.div(T, T_p), g.div(dsh, 34.0)), phase_n))
    group = g.add(0.55, g.mul(g.noise(g.combxyz(g.div(ssh, 140.0), g.div(T, 40.0), 0.0), 1.0, 2), 0.9))
    Hb = g.mul(gin.outputs['Breaker Height'], group)
    Hloc = g.mn(Hb, g.mul(g.mx(depth0, 0.0), 0.62))                   # depth-limited (breaks at H ~ 0.78 d)
    cosph = g.math('COSINE', ph)
    crest = g.pow(g.add(0.5, g.mul(cosph, 0.5)), 3.0)
    in_surf = g.mul(g.one_minus(g.smooth(4.5, 7.0, depth0)), far)
    eta = g.mul(g.mul(Hloc, g.sub(crest, 0.22)), in_surf)
    brk = g.smooth(0.45, 0.75, g.div(Hb, g.mx(depth0, 0.05)))         # breaking index
    brk = g.mul(brk, g.smooth(0.08, 0.5, depth0))
    behind = g.pow(g.add(0.5, g.mul(g.math('COSINE', g.sub(ph, 0.9)), 0.5)), 5.0)
    patchy = g.smooth(0.35, 0.6, g.noise(g.combxyz(g.div(ssh, 25.0), g.div(dsh, 12.0), g.div(T, 8.0)), 1.0, 3))
    foam_br = g.mul(g.mul(g.mul(brk, g.mx(crest, behind)), in_surf), g.add(0.35, g.mul(patchy, 0.65)))
    # residual foam over the surf zone (decaying white water)
    resid = g.mul(g.mul(g.one_minus(g.smooth(0.2, 1.6, depth0)), 0.3), far)
    # swash: the last bore runs up the sand (depth < 0.4 m), thin film
    near_edge = g.one_minus(g.smooth(0.15, 0.7, depth0))
    sw_ph = g.add(0.5, g.mul(g.math('COSINE', g.sub(ph, 0.4)), 0.5))
    sw = g.mul(g.mul(gin.outputs['Swash'], g.pow(sw_ph, 1.5)), near_edge)
    eta = g.add(eta, sw)
    foam_sw = g.mul(g.mul(g.smooth(-0.25, 0.05, depth0), g.pow(sw_ph, 4.0)), near_edge)
    foam = g.mx(g.mx(foam_br, resid), foam_sw)
    foam = g.mx(foam, g.mul(g.mul(g.smooth(0.25, 0.75, foam_oc), gin.outputs['Whitecaps']), far))
    # final position
    newp = g.vmath('ADD', g.vmath('ADD', base, off2), g.combxyz(0.0, 0.0, g.add(sea, eta)))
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
    # craft cut-outs: delete water inside the closed proxies of collection 'sea_cutters'
    cut = bpy.data.collections.get('sea_cutters') or bpy.data.collections.new('sea_cutters')
    ci = g.node('GeometryNodeCollectionInfo', transform_space='RELATIVE')
    ci.inputs['Collection'].default_value = cut
    ci.inputs['Separate Children'].default_value = False
    real = g.node('GeometryNodeRealizeInstances')
    g.link(ci.outputs[0], real.inputs[0])
    sn = g.node('GeometryNodeSampleNearestSurface', data_type='FLOAT_VECTOR')
    g.link(real.outputs[0], sn.inputs['Mesh'])
    nrm = g.node('GeometryNodeInputNormal').outputs[0]
    g.link(nrm, sn.inputs['Value'])
    pos2 = g.node('GeometryNodeInputPosition').outputs[0]
    g.link(pos2, sn.inputs['Sample Position'])
    sp = g.node('GeometryNodeSampleNearestSurface', data_type='FLOAT_VECTOR')
    g.link(real.outputs[0], sp.inputs['Mesh'])
    g.link(pos2, sp.inputs['Value'])
    g.link(pos2, sp.inputs['Sample Position'])
    rel = g.vmath('SUBTRACT', pos2, sp.outputs[0])
    inside = g.math('LESS_THAN', g.vmath('DOT_PRODUCT', rel, sn.outputs[0]), 0.0)
    near_c = g.math('LESS_THAN', g.vmath('LENGTH', rel), 12.0)
    dele = g.node('GeometryNodeDeleteGeometry', domain='POINT')
    g.link(s2.outputs[0], dele.inputs['Geometry'])
    g.link(g.mul(inside, near_c), dele.inputs['Selection'])
    g.link(dele.outputs[0], gout.inputs[0])
    return ng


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
    s, d = model.shore.project(x, y)
    set_attr(me, 'base', verts, 'FLOAT_VECTOR')
    set_attr(me, 'bed_z', bed)
    set_attr(me, 'd_shore', d)
    set_attr(me, 's_shore', s)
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
    oc.time = f0 / fps
    ob.keyframe_insert('modifiers["Ocean"].time', frame=f0)
    oc.time = (f1 + 1) / fps
    ob.keyframe_insert('modifiers["Ocean"].time', frame=f1 + 1)
    _linear(ob)
    # --- surf / tide nodes
    ng = bpy.data.node_groups.get('SeaSurf') or _seasurf_group()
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
        except Exception:
            pass
    try:
        sun.data.cycles.max_bounces = 1024
    except Exception:
        pass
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
    except Exception:
        pass
    return L


def animate_time(t0, t1, f0, f1, scene=None):
    """Key the documentary clock linearly from t0 at frame f0 to t1 at frame f1 (tide, sun, sky drift...)."""
    set_time(t0, f0, scene)
    set_time(t1, f1, scene)
    sc = scene or bpy.context.scene
    for idb in [sc, sc.world] + [o for o in bpy.data.objects if o.get('omaha_sea') or o.name == 'omaha_sun']:
        if idb is None:
            continue
        _linear(idb)


# ======================================================================================================== haze
def build_haze(focus=(0.0, 0.0), visibility_km=16.0, top=1200.0, size=90000.0, coll=None):
    """Aerial perspective as a real, homogeneous volume slab (sea level to 'top' metres): visibility ~10 miles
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
        except Exception:
            pass
    ob['omaha_haze_sigma'] = sigma
    return ob


# ======================================================================================================== one call
def build(focus=(0.0, 0.0), t='06:35', lod='preview', parts=None, frames=None, radius=None):
    """Build the world for a shot.  parts: subset of ('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation',
    'structures', 'trees').  radius: dict overriding instance radii per part.  Returns dict of objects."""
    import world_props as wp
    parts = parts or ('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation', 'structures', 'trees')
    radius = radius or {}
    sc = bpy.context.scene
    env = bpy.data.collections.get('world') or bpy.data.collections.new('world')
    if env.name not in sc.collection.children:
        sc.collection.children.link(env)
    out = {}
    if 'sky' in parts:
        out['sky'] = build_sky(t)
    else:
        set_time(t)
    if 'haze' in parts:
        out['haze'] = build_haze(focus, coll=env)
    if 'terrain' in parts:
        out['terrain'] = build_terrain(focus, lod, coll=env)
    if 'sea' in parts:
        out['sea'] = build_sea(focus, t, lod, coll=env, frames=frames)
    if 'obstacles' in parts:
        out['obstacles'] = wp.build_obstacles(focus, radius.get('obstacles', 2500 if lod != 'final' else 6000),
                                              lod=lod, coll=env)
    if 'shingle' in parts:
        out['shingle'] = wp.build_shingle(focus, radius.get('shingle', 18 if lod != 'final' else 45), lod=lod,
                                          coll=env)
    if 'vegetation' in parts:
        out['vegetation'] = wp.build_vegetation(focus, radius.get('vegetation', 90 if lod != 'final' else 260),
                                                lod=lod, coll=env)
    if 'trees' in parts:
        out['trees'] = wp.build_trees(focus, radius.get('trees', 3500 if lod != 'final' else 6000), lod=lod, coll=env)
    if 'structures' in parts:
        out['structures'] = wp.build_structures(focus, radius.get('structures', 3000 if lod != 'final' else 8000),
                                                lod=lod, coll=env)
    return out
