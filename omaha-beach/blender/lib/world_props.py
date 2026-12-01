"""world_props.py - instanced things on the Omaha ground: beach obstacles, shingle stones, plants, hedgerow trees,
sea wall, villas, villages.  Part of world.py (see its README).  Every placement is deterministic (seeded) and uses
world.ground_z, so it sits on the terrain mesh.

All instancing goes through instance_points(): a vertex cloud with per-point attributes (proto, rot, scale and any
shader attributes) and a geometry-nodes 'Instance on Points' over a prototype collection.  Prototype collections are
excluded from the view layer (named 'proto_*').
"""
import math, os, sys, random
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import world
import terrain_model as tm
import world_mats as wm
from nb import NB, gn_group, gn_input


# ======================================================================================================== instancing
def proto_collection(name):
    c = bpy.data.collections.get(name)
    sc = bpy.context.scene
    if c is None:
        c = bpy.data.collections.new(name)
        sc.collection.children.link(c)
        _exclude(c)
    return c


def _exclude(c):
    def walk(lc):
        if lc.collection == c:
            lc.exclude = True
            return True
        return any(walk(ch) for ch in lc.children)
    for vl in bpy.context.scene.view_layers:
        walk(vl.layer_collection)


def _scatter_group():
    ng = bpy.data.node_groups.get('omaha_scatter')
    if ng is not None:
        return ng
    ng, g, gin, gout = gn_group('omaha_scatter')
    gn_input(ng, 'Protos', 'NodeSocketCollection')

    def named(nm, typ):
        n = g.node('GeometryNodeInputNamedAttribute', data_type=typ)
        n.inputs['Name'].default_value = nm
        return n.outputs['Attribute']
    ci = g.node('GeometryNodeCollectionInfo', transform_space='ORIGINAL')
    g.link(gin.outputs['Protos'], ci.inputs['Collection'])
    ci.inputs['Separate Children'].default_value = True
    ci.inputs['Reset Children'].default_value = True
    iop = g.node('GeometryNodeInstanceOnPoints')
    g.link(gin.outputs['Geometry'], iop.inputs['Points'])
    g.link(ci.outputs[0], iop.inputs['Instance'])
    iop.inputs['Pick Instance'].default_value = True
    g.link(named('proto', 'INT'), iop.inputs['Instance Index'])
    g.link(named('rot', 'FLOAT_VECTOR'), iop.inputs['Rotation'])
    g.link(named('scale', 'FLOAT_VECTOR'), iop.inputs['Scale'])
    g.link(iop.outputs[0], gout.inputs[0])
    return ng


def instance_points(name, pts, proto, rot, scale, protos, coll=None, attrs=None):
    """pts (N,3), proto (N,) int index into the alphabetically sorted prototype collection, rot (N,3) euler,
    scale (N,3) or (N,).  attrs: extra float point attributes (readable in shaders as Instancer attributes)."""
    pts = np.asarray(pts, dtype=np.float64)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pts))
    me.vertices.foreach_set('co', pts.astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    world.set_attr(me, 'proto', np.asarray(proto, dtype=np.int32), 'INT')
    world.set_attr(me, 'rot', np.asarray(rot, dtype=np.float32).reshape(-1, 3), 'FLOAT_VECTOR')
    sc = np.asarray(scale, dtype=np.float32)
    if sc.ndim == 1:
        sc = np.repeat(sc[:, None], 3, 1)
    world.set_attr(me, 'scale', sc, 'FLOAT_VECTOR')
    for k, v in (attrs or {}).items():
        world.set_attr(me, k, v)
    m = ob.modifiers.new('scatter', 'NODES')
    m.node_group = _scatter_group()
    from nb import modifier_input_id
    m[modifier_input_id(m.node_group, 'Protos')] = protos
    return ob


# ======================================================================================================== mesh bits
def _bm_obj(name, bm, coll, mat=None, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
        try:
            me.set_sharp_from_angle(angle=math.radians(35))
        except Exception:
            pass
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for mm in mat:
                me.materials.append(mm)
        else:
            me.materials.append(mat)
    return ob


def _beam_L(bm, a, b, w=0.10, t=0.012, up=Vector((0, 0, 1)), mat=0):
    """Angle-iron (L section) beam from a to b."""
    a = Vector(a); b = Vector(b)
    ax = (b - a)
    L = ax.length
    if L < 1e-6:
        return
    ax.normalize()
    u = up - ax * up.dot(ax)
    if u.length < 1e-3:
        u = Vector((1, 0, 0)) - ax * ax.x
    u.normalize()
    v = ax.cross(u)
    for (o1, o2, s1, s2) in ((0, 0, w, t), (0, 0, t, w)):
        c = a + (b - a) * 0.5 + u * (s1 * 0.5 - t * 0.5) + v * (s2 * 0.5 - t * 0.5)
        M = Matrix((u * s1, v * s2, ax * L)).transposed()
        geom = bmesh.ops.create_cube(bm, size=1.0)
        for vt in geom['verts']:
            vt.co = c + M @ vt.co
        for f in {f for vt in geom['verts'] for f in vt.link_faces}:
            f.material_index = mat


def _cyl(bm, a, b, r0, r1=None, seg=10, mat=0, wob=0.0, rnd=None):
    a = Vector(a); b = Vector(b)
    r1 = r0 if r1 is None else r1
    ax = b - a; L = ax.length; ax.normalize()
    q = ax.to_track_quat('Z', 'Y')
    geom = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=L)
    for vt in geom['verts']:
        co = vt.co.copy()
        if wob and rnd is not None:
            co.x *= 1 + wob * (rnd.random() - 0.5); co.y *= 1 + wob * (rnd.random() - 0.5)
        vt.co = a + q @ (co + Vector((0, 0, L * 0.5)))
    for f in {f for vt in geom['verts'] for f in vt.link_faces}:
        f.material_index = mat
    return geom


def _teller(bm, c, up=Vector((0, 0, 1)), mat=2):
    """T.Mi.42 Teller mine: ~32 cm diameter, ~10 cm high, pressure plate on top."""
    up = Vector(up).normalized()
    q = up.to_track_quat('Z', 'Y')
    for (r0, r1, z0, z1) in ((0.155, 0.16, 0.0, 0.07), (0.16, 0.12, 0.07, 0.095), (0.055, 0.055, 0.095, 0.115)):
        geom = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=r0, radius2=r1, depth=z1 - z0)
        for vt in geom['verts']:
            vt.co = Vector(c) + q @ (vt.co + Vector((0, 0, (z0 + z1) * 0.5)))
        for f in {f for vt in geom['verts'] for f in vt.link_faces}:
            f.material_index = mat


# ======================================================================================================== obstacles
# defences.json obstacles.bands_seaward_to_shore (Omaha Beachhead order; distances from the high-water line/shingle)
BANDS = {
    'element_c': dict(d=229.0, count=200),     # ~250 yd; ~200 on Omaha (Wikipedia/Zaloga); grouped
    'stake': dict(d=198.0, pitch=4.0),         # ~30 m shoreward of band 1; continuous line, 3-5 m (low)
    'ramp': dict(d=168.0, count=450),          # ~184 yd; ~450 (low)
    'hedgehog': dict(d=119.0, pitch=7.5),      # ~130 yd (OB); 5-10 m (low); a sparse 2nd row at 150 m (Wikipedia)
}
OBSTACLE_EXTENT = (-2500.0, 4400.0)            # s range: Dog Green west end .. Fox Red east end (assault.md sectors)
_OBS_CACHE = {}


def obstacles(gaps=None):
    """Deterministic list of beach obstacles: dicts kind, x, y, z, yaw (rad, front faces the sea), mined, s, d.
    gaps: [(s0, s1), ...] lanes cleared by the engineers (none intact at 06:30: obstacles.clearance_context)."""
    key = tuple(gaps or ())
    if key in _OBS_CACHE:
        return _OBS_CACHE[key]
    _, _, model = world._data()
    s0, s1 = OBSTACLE_EXTENT
    draws_s = [dr['s'] for dr in model.draws]

    def weight(s):          # densest in front of the draws (obstacles.general)
        return 0.3 + 0.7 * max(math.exp(-((s - sd) / 420.0) ** 2) for sd in draws_s)

    def present(kind, s):   # belts not continuous; some sectors only one or two bands
        seg = int(math.floor(s / 260.0))
        r = tm._hash(np.array([seg]), np.array([sum(map(ord, kind))]), 77)[0]
        return r < 0.45 + 0.55 * weight(s)
    rnd = random.Random(1944)
    out = []

    def add(kind, s, d, yaw_j=0.08, mined=False):
        x, y, nx, ny = model.shore.point(s, d)
        x, y = float(x), float(y)
        yaw = math.atan2(ny, nx) - math.pi / 2 + rnd.gauss(0, yaw_j)   # local +Y faces the sea
        out.append(dict(kind=kind, x=x, y=y, z=world.ground_z(x, y), yaw=yaw, mined=mined, s=s, d=d))
    # --- Element C: clusters of 2-8 gates side by side; threshold chosen to give ~200 in all
    pitch = 3.4
    ss = np.arange(s0, s1, pitch)
    cl = tm.fbm(ss, np.zeros_like(ss), 40.0, 2, seed=61) + np.array([weight(s) for s in ss]) * 0.55
    thr = np.sort(cl)[-BANDS['element_c']['count']]
    for s, v in zip(ss, cl):
        if v >= thr:
            add('element_c', s + rnd.uniform(-0.3, 0.3), BANDS['element_c']['d'] + rnd.uniform(-4, 4), 0.05, True)
    # --- stakes: continuous line where the band exists; every third mined
    s = s0; i = 0
    while s < s1:
        if present('stake', s):
            add('stake', s, BANDS['stake']['d'] + rnd.uniform(-2.5, 2.5) + (1.6 if i % 2 else 0), 0.15, i % 3 == 0)
            i += 1
        s += rnd.uniform(3.0, 5.0)
    # --- log ramps: ~450, weighted to the draws
    ss = np.arange(s0, s1, 4.0)
    wv = np.array([weight(s) for s in ss]) * (0.6 + 0.4 * tm._hash(np.arange(len(ss)), np.zeros(len(ss), int), 63))
    thr = np.sort(wv)[-BANDS['ramp']['count']]
    for s, v in zip(ss, wv):
        if v >= thr and present('ramp', s):
            add('ramp', s + rnd.uniform(-1.5, 1.5), BANDS['ramp']['d'] + rnd.uniform(-3, 3), 0.1, True)
    # --- hedgehogs: line at 119 m, sparse second row at 150 m in front of the draws
    s = s0
    while s < s1:
        if present('hedgehog', s):
            add('hedgehog', s, BANDS['hedgehog']['d'] + rnd.uniform(-3, 3), 0.6)
        if weight(s) > 0.7 and rnd.random() < 0.5:
            add('hedgehog', s + 2.5, 150.0 + rnd.uniform(-3, 3), 0.6)
        s += rnd.uniform(5.0, 10.0)
    if gaps:
        out = [o for o in out if not any(a <= o['s'] <= b for a, b in gaps)]
    _OBS_CACHE[key] = out
    return out


def _obstacle_protos(lod):
    c = proto_collection('proto_obstacles')
    if len(c.objects):
        return c
    m_steel = wm.rust_steel(); m_wood = wm.wet_wood(); m_mine = wm.teller_paint()
    mats = [m_steel, m_wood, m_mine]
    rnd = random.Random(7)
    # 0: Element C - ~3 m wide, 2.6 m high, braced 3.5 m rearward, on rollers (bands_seaward_to_shore[0])
    for var in range(2):
        bm = bmesh.new()
        W, Hh, Dp = 3.0, 2.6, 3.4
        xs = [-W / 2, -W / 6, W / 6, W / 2]
        for x in xs:
            _beam_L(bm, (x, 0, 0.18), (x, 0, Hh))
        for z in (0.18, Hh * 0.5, Hh):
            _beam_L(bm, (-W / 2, 0, z), (W / 2, 0, z))
        for i in range(3):
            _beam_L(bm, (xs[i], 0, 0.18), (xs[i + 1], 0, Hh), w=0.08)
            _beam_L(bm, (xs[i + 1], 0, 0.18), (xs[i], 0, Hh), w=0.08)
        for x in (-W / 2, 0.0, W / 2):
            _beam_L(bm, (x, 0, 0.18), (x, -Dp, 0.18))
            _beam_L(bm, (x * 0.9, 0, Hh), (x * 0.6, -Dp, 0.18), w=0.09)
        _beam_L(bm, (-W / 2, -Dp, 0.18), (W / 2, -Dp, 0.18))
        _beam_L(bm, (-W / 2, -Dp * 0.5, 0.18), (W / 2, -Dp * 0.5, 0.18), w=0.08)
        for x in (-W / 2, W / 2):
            for y in (0.0, -Dp):
                _cyl(bm, (x - 0.05, y, 0.11), (x + 0.05, y, 0.11), 0.11, seg=12)
        # waterproofed Teller mines lashed to the uprights / top
        for x in ((-W / 6, W / 2) if var == 0 else (-W / 2, W / 6)):
            _teller(bm, (x, 0.05, Hh + 0.02), Vector((0, 0.35, 1.0)))
        if var == 1:
            _teller(bm, (W / 2, 0.08, Hh * 0.5 + 0.1), Vector((0, 1, 0.2)))
        _bm_obj(f'{0 + var:02d}_element_c', bm, c, mats, smooth=False)
    # 2-3: stakes (log 20-30 cm, 1.5-3 m out of the sand, angled seaward), plain / mined
    for var in range(2):
        bm = bmesh.new()
        L = 3.4
        tilt = math.radians(32)
        top = Vector((0, math.sin(tilt) * L, math.cos(tilt) * L - 0.9))
        _cyl(bm, (0, -math.sin(tilt) * 0.9, -0.9), top, 0.13, 0.11, seg=12, mat=1, wob=0.12, rnd=rnd)
        if var == 1:
            _teller(bm, top + Vector((0, 0.06, 0.02)), Vector((0, math.sin(tilt), math.cos(tilt))))
        _bm_obj(f'{2 + var:02d}_stake', bm, c, mats)
    # 4: log ramp: 5 m log sloping up toward the shore to ~2 m, propped; Teller mine at the high end
    bm = bmesh.new()
    _cyl(bm, (0, 2.6, -0.2), (0, -2.3, 2.05), 0.15, 0.13, seg=12, mat=1, wob=0.1, rnd=rnd)
    _cyl(bm, (0, -2.0, -0.4), (0, -2.15, 1.95), 0.12, 0.11, seg=10, mat=1, wob=0.1, rnd=rnd)
    _cyl(bm, (0.0, -0.6, -0.3), (0.0, -1.7, 1.55), 0.09, 0.08, seg=8, mat=1, wob=0.1, rnd=rnd)
    _teller(bm, (0, -2.25, 2.2), Vector((0, 0.3, 1)))
    _bm_obj('04_ramp', bm, c, mats)
    # 5: hedgehog - three steel angles crossing, ~1.7 m (5.5 ft) high standing on three ends
    bm = bmesh.new()
    L = 2.95
    R = Vector((1, 1, 1)).normalized().to_track_quat('Z', 'Y').to_matrix()
    Rinv = R.inverted()
    zc = L / (2 * math.sqrt(3))
    for e in (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))):
        a = Rinv @ (-e * L / 2) + Vector((0, 0, zc)); b = Rinv @ (e * L / 2) + Vector((0, 0, zc))
        _beam_L(bm, a, b, w=0.13, t=0.014, up=Rinv @ Vector((0, 0, 1)).cross(e) if False else Vector((0, 0, 1)))
    geom = bmesh.ops.create_cube(bm, size=0.3)
    for vt in geom['verts']:
        vt.co = vt.co + Vector((0, 0, zc))
    _bm_obj('05_hedgehog', bm, c, mats, smooth=False)
    return c


KIND_PROTO = {'element_c': (0, 2), 'stake': (2, 2), 'ramp': (4, 1), 'hedgehog': (5, 1)}


def build_obstacles(focus=(0, 0), radius=2500.0, lod='preview', coll=None, gaps=None):
    """Instance every obstacle within radius of focus.  Returns the instancer object."""
    protos = _obstacle_protos(lod)
    obs = [o for o in obstacles(gaps) if (o['x'] - focus[0]) ** 2 + (o['y'] - focus[1]) ** 2 < radius * radius]
    rnd = random.Random(11)
    pts, proto, rot, scale = [], [], [], []
    for o in obs:
        base, nvar = KIND_PROTO[o['kind']]
        if o['kind'] == 'stake':
            pi = base + (1 if o['mined'] else 0)
        else:
            pi = base + rnd.randrange(nvar)
        sink = {'element_c': 0.06, 'stake': 0.0, 'ramp': 0.05, 'hedgehog': 0.12}[o['kind']]
        pts.append((o['x'], o['y'], o['z'] - sink))
        proto.append(pi)
        tilt = rnd.gauss(0, 0.03)
        rot.append((tilt, rnd.gauss(0, 0.03), o['yaw'] + (rnd.uniform(0, 6.28) if o['kind'] == 'hedgehog' else 0)))
        s = rnd.uniform(0.9, 1.1) if o['kind'] in ('stake', 'ramp') else 1.0
        scale.append((1.0, 1.0, s))
    ob = instance_points('obstacles', pts, proto, rot, scale, protos, coll)
    print(f'[world] {len(obs)} obstacles instanced')
    return ob


# ======================================================================================================== shingle
def _pebble_protos(lod, n=18):
    c = proto_collection('proto_pebbles')
    if len(c.objects):
        return c
    mat = wm.stone_material()
    rnd = random.Random(3)
    sub = 2 if lod != 'final' else 3
    for i in range(n):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=0.5)
        sx, sy, sz = 1.0, rnd.uniform(0.6, 0.95), rnd.uniform(0.32, 0.62)
        ph = [rnd.uniform(0, 6.28) for _ in range(6)]
        for v in bm.verts:
            p = v.co.copy()
            d = 1 + 0.07 * math.sin(3 * p.x + ph[0]) * math.cos(2.5 * p.y + ph[1]) + 0.05 * math.sin(4 * p.z + ph[2])
            if rnd.random() < 0.02:
                d *= 0.97
            v.co = Vector((p.x * sx * d, p.y * sy * d, p.z * sz * d))
        # flatter underside
        for v in bm.verts:
            if v.co.z < -0.12:
                v.co.z = -0.12 + (v.co.z + 0.12) * 0.4
        _bm_obj(f'{i:02d}_pebble', bm, c, mat)
    return c


def build_shingle(focus=(0, 0), radius=18.0, lod='preview', coll=None, spacing=None):
    """Real stones on the shingle bank (and its apron on the sand) within radius of focus.  Average 7-8 cm
    (beach_profile.shingle_bank: 'average about 3 in')."""
    protos = _pebble_protos(lod)
    nproto = len(protos.objects)
    sp = spacing or (0.062 if lod != 'final' else 0.055)
    x0, y0 = focus[0] - radius, focus[1] - radius
    n = int(2 * radius / sp)
    gx, gy = np.meshgrid(np.arange(n), np.arange(n))
    rng = np.random.default_rng(1944)
    X = x0 + (gx + rng.random(gx.shape)) * sp
    Y = y0 + (gy + rng.random(gy.shape)) * sp
    X = X.ravel(); Y = Y.ravel()
    inr = (X - focus[0]) ** 2 + (Y - focus[1]) ** 2 < radius * radius
    X, Y = X[inr], Y[inr]
    mk = world.masks(X, Y, ['shingle'])
    cov = mk['shingle'] + 0.25 * tm.fbm(X, Y, 1.5, 2, seed=91)
    keep = rng.random(len(X)) < np.clip((cov - 0.25) * 2.2, 0, 1)
    # a sprinkling of stones down onto the sand
    stray = (rng.random(len(X)) < 0.012) & (cov > 0.05)
    keep = keep | stray
    X, Y = X[keep], Y[keep]
    N = len(X)
    size = np.clip(np.exp(rng.normal(np.log(0.072), 0.32, N)), 0.025, 0.2)
    Z = world.ground_z(X, Y) + size * rng.uniform(0.05, 0.22, N)
    rot = np.column_stack([rng.normal(0, 0.25, N), rng.normal(0, 0.25, N), rng.uniform(0, 6.283, N)])
    proto = rng.integers(0, nproto, N)
    ob = instance_points('shingle_stones', np.column_stack([X, Y, Z]), proto, rot, size, protos, coll)
    print(f'[world] {N} shingle stones')
    return ob


# ======================================================================================================== plants
def _blade_tuft(bm, rnd, n, h, w, spread, curl, mat=0, stiff=0.5):
    for _ in range(n):
        a = rnd.uniform(0, 6.283)
        r = rnd.uniform(0, spread)
        base = Vector((math.cos(a) * r, math.sin(a) * r, 0))
        hh = h * rnd.uniform(0.55, 1.15)
        lean = rnd.uniform(0.15, 0.7) * curl
        dirn = Vector((math.cos(a + rnd.uniform(-0.6, 0.6)), math.sin(a + rnd.uniform(-0.6, 0.6)), 0))
        side = Vector((-dirn.y, dirn.x, 0))
        segs = 4
        prev = None
        for k in range(segs + 1):
            t = k / segs
            p = base + dirn * (lean * hh * t ** (1.0 + stiff)) + Vector((0, 0, hh * (t - 0.25 * lean * t * t)))
            ww = w * (1 - t) ** 0.8 + 0.0005
            v1 = bm.verts.new(p - side * ww); v2 = bm.verts.new(p + side * ww)
            if prev is not None:
                f = bm.faces.new((prev[0], prev[1], v2, v1)); f.material_index = mat
            prev = (v1, v2)


def _leafy_clump(bm, rnd, centre, radii, n, leaf, mat=0, flower_mat=None, flower_frac=0.0):
    """Many small crossed leaf cards inside an ellipsoid (gorse / bramble / shrub foliage)."""
    for _ in range(n):
        while True:
            p = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
            if p.length <= 1:
                break
        p = Vector((p.x * radii[0], p.y * radii[1], p.z * radii[2])) + Vector(centre)
        ax = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.3, 1))).normalized()
        q = ax.to_track_quat('Z', 'Y')
        s = leaf * rnd.uniform(0.6, 1.3)
        m = flower_mat if (flower_mat is not None and rnd.random() < flower_frac) else mat
        for rot in (0.0, math.pi / 2):
            c, sn = math.cos(rot), math.sin(rot)
            pts = [Vector((-s * 0.5 * c, -s * 0.5 * sn, 0)), Vector((s * 0.5 * c, s * 0.5 * sn, 0)),
                   Vector((s * 0.3 * c, s * 0.3 * sn, s)), Vector((-s * 0.3 * c, -s * 0.3 * sn, s))]
            vs = [bm.verts.new(p + q @ v) for v in pts]
            f = bm.faces.new(vs); f.material_index = m


def _plant_protos(lod):
    c = proto_collection('proto_plants')
    if len(c.objects):
        return c
    m_grass = wm.plant_material('omaha_grass', (0.055, 0.075, 0.025), (0.12, 0.13, 0.05), (0.30, 0.26, 0.15), 0.3)
    m_marram = wm.plant_material('omaha_marram', (0.12, 0.14, 0.08), (0.22, 0.22, 0.13), (0.35, 0.31, 0.2), 0.35)
    m_bracken = wm.plant_material('omaha_bracken', (0.05, 0.085, 0.02), (0.10, 0.14, 0.03), (0.22, 0.11, 0.04), 0.15)
    m_gorse = wm.plant_material('omaha_gorse', (0.02, 0.03, 0.012), (0.045, 0.06, 0.025), None, 0, trans=0.1)
    m_flower = wm.plant_material('omaha_gorse_flower', (0.55, 0.42, 0.02), (0.7, 0.55, 0.05), None, 0, trans=0.3)
    m_bramble = wm.plant_material('omaha_bramble', (0.03, 0.05, 0.018), (0.07, 0.09, 0.035), (0.12, 0.05, 0.04), 0.1)
    m_stem = wm.simple('omaha_stem', (0.08, 0.06, 0.035), 0.8)
    m_reed = wm.plant_material('omaha_reed', (0.08, 0.10, 0.04), (0.16, 0.16, 0.08), (0.28, 0.24, 0.14), 0.4)
    rnd = random.Random(5)
    # 00-02 grass tufts (June grass with straw)
    for i in range(3):
        bm = bmesh.new()
        _blade_tuft(bm, rnd, 34 + 10 * i, 0.32 + 0.12 * i, 0.006, 0.08, 1.0)
        _bm_obj(f'{i:02d}_grass', bm, c, m_grass)
    # 03-04 tall grass / seed heads
    for i in range(2):
        bm = bmesh.new()
        _blade_tuft(bm, rnd, 26, 0.65, 0.005, 0.1, 0.8)
        for k in range(6):
            a = rnd.uniform(0, 6.28); r = rnd.uniform(0, 0.06)
            base = Vector((math.cos(a) * r, math.sin(a) * r, 0))
            top = base + Vector((rnd.uniform(-0.15, 0.15), rnd.uniform(-0.15, 0.15), rnd.uniform(0.7, 0.95)))
            _cyl(bm, base, top, 0.0025, 0.0015, seg=4, mat=0)
            _cyl(bm, top, top + Vector((0.01, 0.0, 0.09)), 0.008, 0.003, seg=5, mat=0)
        _bm_obj(f'{3 + i:02d}_tallgrass', bm, c, m_grass)
    # 05-06 bracken fronds (3-5 fronds per clump)
    for i in range(2):
        bm = bmesh.new()
        for f in range(4 + i):
            a = rnd.uniform(0, 6.28)
            d = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-d.y, d.x, 0))
            hh = rnd.uniform(0.6, 1.0)
            pts = [d * (0.35 * hh * (t / 8) ** 1.6) + Vector((0, 0, hh * (t / 8) - 0.25 * hh * (t / 8) ** 2)) for t in
                   range(9)]
            for k in range(8):
                _cyl(bm, pts[k], pts[k + 1], 0.005, 0.004, seg=4, mat=1)
            for k in range(2, 8):
                ln = 0.22 * hh * (1 - (k - 2) / 7.0) + 0.04
                for sgn in (-1, 1):
                    p0 = pts[k]
                    p1 = p0 + side * sgn * ln + d * 0.05 - Vector((0, 0, 0.06 * ln))
                    w = 0.035
                    v = [bm.verts.new(p0 - d * w * 0.2), bm.verts.new(p1), bm.verts.new(p0 + d * w),
                         bm.verts.new(p0 + side * sgn * ln * 0.5 + d * w * 1.2)]
                    face = bm.faces.new((v[0], v[1], v[3], v[2])); face.material_index = 0
        _bm_obj(f'{5 + i:02d}_bracken', bm, c, [m_bracken, m_stem])
    # 07-08 gorse bushes (dense spiny dome, a few late flowers)
    for i in range(2):
        bm = bmesh.new()
        r = 0.55 + 0.25 * i
        for k in range(10):
            a = rnd.uniform(0, 6.28)
            _cyl(bm, (0, 0, 0), (math.cos(a) * r * 0.8, math.sin(a) * r * 0.8, r * rnd.uniform(0.6, 1.1)), 0.02,
                 0.008, seg=5, mat=1)
        _leafy_clump(bm, rnd, (0, 0, r * 0.55), (r, r * 0.9, r * 0.6), 900 if lod != 'final' else 1600, 0.06, 0,
                     2, 0.06)
        _bm_obj(f'{7 + i:02d}_gorse', bm, c, [m_gorse, m_stem, m_flower])
    # 09 bramble mound
    bm = bmesh.new()
    for k in range(9):
        a = rnd.uniform(0, 6.28); L = rnd.uniform(0.5, 1.0)
        p0 = Vector((0, 0, 0)); p1 = Vector((math.cos(a) * L * 0.5, math.sin(a) * L * 0.5, 0.45))
        p2 = Vector((math.cos(a) * L, math.sin(a) * L, 0.05))
        _cyl(bm, p0, p1, 0.008, 0.007, seg=4, mat=1); _cyl(bm, p1, p2, 0.007, 0.005, seg=4, mat=1)
    _leafy_clump(bm, rnd, (0, 0, 0.25), (0.8, 0.8, 0.3), 450, 0.07, 0)
    _bm_obj('09_bramble', bm, c, [m_bramble, m_stem])
    # 10-11 marram tufts (dunes)
    for i in range(2):
        bm = bmesh.new()
        _blade_tuft(bm, rnd, 30, 0.7, 0.004, 0.1, 0.7, stiff=1.2)
        _bm_obj(f'{10 + i:02d}_marram', bm, c, m_marram)
    # 12 rushes (marsh)
    bm = bmesh.new()
    _blade_tuft(bm, rnd, 40, 0.9, 0.003, 0.08, 0.25, stiff=2.0)
    _bm_obj('12_rush', bm, c, m_reed)
    return c


def build_vegetation(focus=(0, 0), radius=90.0, lod='preview', coll=None, spacing=None):
    """Plant instances on the bluff, dunes and marsh within radius of focus (the ground shader carries the rest)."""
    protos = _plant_protos(lod)
    sp = spacing or (0.42 if lod != 'final' else 0.3)
    rng = np.random.default_rng(6)
    n = int(2 * radius / sp)
    gx, gy = np.meshgrid(np.arange(n), np.arange(n))
    X = (focus[0] - radius + (gx + rng.random(gx.shape)) * sp).ravel()
    Y = (focus[1] - radius + (gy + rng.random(gy.shape)) * sp).ravel()
    r2 = (X - focus[0]) ** 2 + (Y - focus[1]) ** 2
    m = r2 < radius * radius
    X, Y, r2 = X[m], Y[m], r2[m]
    mk = world.masks(X, Y, ['bluff', 'dune', 'marsh', 'gorse', 'bracken', 'bare', 'burnt', 'road', 'hedge', 'wood',
                            'rock', 'field', 'village'])
    burn_now = bpy.context.scene.get('omaha_burn', 1.0)
    veg = np.clip(mk['bluff'] + mk['dune'] * 0.6 + mk['marsh'] * 0.7 + mk['hedge'] * 0.8 + mk['village'] * 0.3, 0, 1)
    veg *= (1 - mk['road']) * (1 - mk['rock']) * (1 - 0.85 * mk['bare'])
    veg *= 1 - 0.75 * mk['burnt'] * burn_now
    # thin out with distance (the shader carries the far field)
    veg *= np.clip(1.25 - np.sqrt(r2) / radius, 0, 1)
    keep = rng.random(len(X)) < veg
    X, Y = X[keep], Y[keep]
    for k in mk:
        mk[k] = mk[k][keep]
    N = len(X)
    u = rng.random(N)
    proto = np.zeros(N, np.int64)
    scale = np.ones(N)
    # choose species by the class weights
    is_gorse = u < mk['gorse'] * 0.22
    is_bramble = (~is_gorse) & (u < mk['gorse'] * 0.22 + 0.04 * mk['bluff'])
    is_bracken = (~is_gorse) & (~is_bramble) & (rng.random(N) < mk['bracken'] * 0.8)
    is_marram = mk['dune'] > 0.5
    is_rush = (mk['marsh'] > 0.5) & (rng.random(N) < 0.6)
    proto[:] = rng.integers(0, 3, N)
    tall = rng.random(N) < 0.18
    proto[tall] = 3 + rng.integers(0, 2, tall.sum())
    proto[is_bracken] = 5 + rng.integers(0, 2, is_bracken.sum())
    proto[is_bramble] = 9
    proto[is_gorse] = 7 + rng.integers(0, 2, is_gorse.sum())
    proto[is_marram] = 10 + rng.integers(0, 2, is_marram.sum())
    proto[is_rush] = 12
    scale = rng.uniform(0.7, 1.3, N)
    scale[is_gorse] *= rng.uniform(0.8, 1.8, is_gorse.sum())
    Z = world.ground_z(X, Y) - 0.02
    rot = np.column_stack([rng.normal(0, 0.08, N), rng.normal(0, 0.08, N), rng.uniform(0, 6.283, N)])
    burnt = mk['burnt']
    ob = instance_points('vegetation', np.column_stack([X, Y, Z]), proto, rot, scale, protos, coll,
                         attrs={'burnt': burnt})
    print(f'[world] {N} plants')
    return ob


# ======================================================================================================== trees
def _tree_protos(lod):
    c = proto_collection('proto_trees')
    if len(c.objects):
        return c
    m_leaf = wm.plant_material('omaha_leaves', (0.025, 0.04, 0.014), (0.06, 0.075, 0.028), None, 0, trans=0.25,
                               rough=0.7)
    m_bark = wm.simple('omaha_bark', (0.06, 0.055, 0.045), 0.85, 0.4, 6.0)
    rnd = random.Random(9)
    sub = 2 if lod != 'final' else 3
    specs = [(11, 4.5, 7), (13, 5.5, 9), (9, 4.0, 6), (7, 3.0, 5), (4.0, 2.2, 4), (3.0, 1.8, 3)]
    for i, (h, cr, nclump) in enumerate(specs):
        bm = bmesh.new()
        trunk_h = h * 0.4
        _cyl(bm, (0, 0, -0.3), (0, 0, trunk_h), 0.05 * h * 0.6, 0.035 * h * 0.6, seg=8, mat=1)
        for k in range(nclump):
            a = rnd.uniform(0, 6.28); r = rnd.uniform(0.2, 0.75) * cr
            zc = trunk_h + rnd.uniform(0.15, 0.85) * (h - trunk_h)
            cc = Vector((math.cos(a) * r, math.sin(a) * r, zc))
            if k < nclump - 2:
                _cyl(bm, (0, 0, trunk_h * 0.9), cc * 0.9, 0.02 * h * 0.5, 0.01 * h * 0.5, seg=5, mat=1)
            rad = cr * rnd.uniform(0.45, 0.7)
            geom = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=rad)
            ph = [rnd.uniform(0, 6.28) for _ in range(4)]
            for vt in geom['verts']:
                p = vt.co.copy()
                d = 1 + 0.18 * math.sin(4.0 * p.x / rad + ph[0]) * math.sin(3.7 * p.y / rad + ph[1]) + \
                    0.1 * math.sin(6 * p.z / rad + ph[2])
                vt.co = cc + Vector((p.x * d, p.y * d, p.z * d * 0.8))
            for f in {f for vt in geom['verts'] for f in vt.link_faces}:
                f.material_index = 0
        _bm_obj(f'{i:02d}_tree', bm, c, [m_leaf, m_bark])
    return c


def build_trees(focus=(0, 0), radius=3500.0, lod='preview', coll=None):
    """Hedgerow trees and shrubs, draw copses and village orchards (instances) within radius of focus."""
    protos = _tree_protos(lod)
    _, M, _ = world._data()
    k_h = tm.MASK_NAMES.index('hedge'); k_w = tm.MASK_NAMES.index('wood'); k_v = tm.MASK_NAMES.index('village')
    st = tm.STEP_M
    i0 = max(0, int((focus[0] - radius - tm.X0) / st)); i1 = min(M.shape[2], int((focus[0] + radius - tm.X0) / st))
    j0 = max(0, int((focus[1] - radius - tm.Y0) / st)); j1 = min(M.shape[1], int((focus[1] + radius - tm.Y0) / st))
    hed = M[k_h, j0:j1, i0:i1] / 255.0
    wod = M[k_w, j0:j1, i0:i1] / 255.0
    vil = M[k_v, j0:j1, i0:i1] / 255.0
    J, I = np.mgrid[j0:j1, i0:i1]
    X = tm.X0 + I * st; Y = tm.Y0 + J * st
    rng = np.random.default_rng(12)
    u = rng.random(X.shape)
    p = hed * 0.07 + wod * 0.12 + vil * 0.02
    sel = u < p
    X = X[sel] + rng.uniform(-1.5, 1.5, sel.sum()); Y = Y[sel] + rng.uniform(-1.5, 1.5, sel.sum())
    r2 = (X - focus[0]) ** 2 + (Y - focus[1]) ** 2
    m = r2 < radius * radius
    X, Y = X[m], Y[m]
    N = len(X)
    isv = world.masks(X, Y, ['village'])['village'] > 0.5
    proto = rng.choice([0, 1, 2, 3, 4, 5], N, p=[0.18, 0.12, 0.2, 0.15, 0.2, 0.15])
    proto[isv] = rng.choice([3, 4], isv.sum())                     # orchards: small apple trees
    scale = rng.uniform(0.75, 1.25, N)
    Z = world.ground_z(X, Y, fine=False)
    rot = np.column_stack([np.zeros(N), np.zeros(N), rng.uniform(0, 6.283, N)])
    ob = instance_points('trees', np.column_stack([X, Y, Z]), proto, rot, scale, protos, coll)
    print(f'[world] {N} trees')
    return ob


# ======================================================================================================== structures
def _wall_line(model, s0, s1, step=2.0):
    """Points along the landward edge of the shingle (the sea-wall line) from s0 to s1."""
    ss = np.arange(s0, s1 + 0.01, step)
    w_sh = model.prof(ss, 6) * (0.9 + 0.1 * model.sn(ss, 140, 2, 6))
    x, y, nx, ny = model.shore.point(ss, -w_sh)
    return ss, np.asarray(x), np.asarray(y), np.asarray(nx), np.asarray(ny), w_sh


def build_seawall(model, focus, radius, coll):
    """Sea wall Vierville -> Les Moulins (beach_profile.sea_wall): sloping stone masonry at the Vierville end, a timber
    bulkhead eastward; concertina wire along the top (behind_sea_wall)."""
    sW0, sW1 = model.wall_s
    ss, x, y, nx, ny, w_sh = _wall_line(model, sW0, sW1, 1.0)
    keep = (x - focus[0]) ** 2 + (y - focus[1]) ** 2 < radius * radius
    if keep.sum() < 2:
        return []
    idx = np.nonzero(keep)[0]
    ss, x, y, nx, ny, w_sh = ss[idx], x[idx], y[idx], nx[idx], ny[idx], w_sh[idx]
    masonry = ss < model.wall_masonry_end
    wall_top = 8.0 + np.where(masonry, 1.0, 0.0) + 0.2 * model.sn(ss, 200, 2, 16)
    top = wall_top - 2.75 + 0.15                                       # LW datum -> MSL; parapet above the road
    foot = world.ground_z(x + nx * 0.6, y + ny * 0.6, fine=False) - 1.2
    objs = []
    for kind in ('masonry', 'timber'):
        sel = masonry if kind == 'masonry' else ~masonry
        if sel.sum() < 2:
            continue
        ii = np.nonzero(sel)[0]
        # cross-section in (seaward offset, z): masonry battered face 1:4, timber vertical planks 0.3 m
        if kind == 'masonry':
            prof = [(0.9, 'foot'), (0.0, 'top'), (-0.7, 'top'), (-0.7, 'foot')]
        else:
            prof = [(0.15, 'foot'), (0.15, 'top'), (-0.15, 'top'), (-0.15, 'foot')]
        V = []
        for i in ii:
            for off, which in prof:
                z = top[i] if which == 'top' else foot[i]
                V.append((x[i] + nx[i] * off, y[i] + ny[i] * off, z))
        V = np.array(V)
        n = len(prof); Q = []
        for k in range(len(ii) - 1):
            if ii[k + 1] != ii[k] + 1:
                continue
            for e in range(n - 1):
                a = k * n + e; b = k * n + e + 1
                Q.append((a, a + n, b + n, b))
        mat = wm.masonry() if kind == 'masonry' else wm.wet_wood('omaha_bulkhead')
        ob = world.mesh_from_arrays(f'seawall_{kind}', V, np.array(Q), coll)
        ob.data.materials.append(mat)
        objs.append(ob)
        if kind == 'timber':                                          # posts every 2.5 m
            bm = bmesh.new()
            for i in ii[::3]:
                c = Vector((x[i] + nx[i] * 0.25, y[i] + ny[i] * 0.25, 0))
                _cyl(bm, c + Vector((0, 0, foot[i])), c + Vector((0, 0, top[i] + 0.25)), 0.13, seg=8, mat=0)
            ob2 = _bm_obj('seawall_posts', bm, coll, wm.wet_wood('omaha_bulkhead'))
            objs.append(ob2)
    # concertina wire on the wall top
    cu = bpy.data.curves.new('concertina', 'CURVE')
    cu.dimensions = '3D'; cu.bevel_depth = 0.0022; cu.bevel_resolution = 1
    sp = None
    pts = []
    for i in range(len(ss) - 1):
        if (x[i] - focus[0]) ** 2 + (y[i] - focus[1]) ** 2 > (min(radius, 600)) ** 2:
            if pts:
                pts.append(None)
            continue
        t_dir = Vector((-ny[i], nx[i], 0)); n_dir = Vector((nx[i], ny[i], 0))
        c0 = Vector((x[i] - nx[i] * 0.3, y[i] - ny[i] * 0.3, top[i] + 0.45))
        for k in range(12):
            a = k / 12 * 2 * math.pi
            p = c0 + t_dir * (k / 12 * 0.16) * 6.25 + n_dir * math.cos(a) * 0.42 + Vector((0, 0, math.sin(a) * 0.42))
            pts.append(p)
    seg = []
    for p in pts + [None]:
        if p is None:
            if len(seg) > 2:
                s = cu.splines.new('POLY'); s.points.add(len(seg) - 1)
                for k, q in enumerate(seg):
                    s.points[k].co = (q.x, q.y, q.z, 1)
            seg = []
        else:
            seg.append(p)
    wob = bpy.data.objects.new('concertina', cu)
    coll.objects.link(wob)
    wob.data.materials.append(wm.simple('omaha_wire', (0.08, 0.05, 0.035), 0.5, metal=0.6))
    objs.append(wob)
    return objs


def _house(bm, w, d, h_eave, roof_h, hip=True, mats=(0, 1, 2), chimney=True, rnd=None, ruin=0.0):
    """Simple Norman house / villa: walls, window recesses, hipped or gabled roof, chimney.  ruin 0..1 knocks it down."""
    if ruin > 0.6:
        # demolished for fields of fire (behind_sea_wall): low broken walls and a rubble heap
        for (x0, y0, x1, y1) in ((-w / 2, -d / 2, w / 2, -d / 2 + 0.5), (-w / 2, -d / 2, -w / 2 + 0.5, d / 2),
                                 (w / 2 - 0.5, -d / 2, w / 2, d / 2 * rnd.uniform(-0.5, 1))):
            hh = rnd.uniform(0.6, 2.5)
            g = bmesh.ops.create_cube(bm, size=1.0)
            for vt in g['verts']:
                vt.co = Vector(((x0 + x1) / 2 + vt.co.x * abs(x1 - x0), (y0 + y1) / 2 + vt.co.y * abs(y1 - y0),
                                hh / 2 + vt.co.z * hh))
            for f in {f for vt in g['verts'] for f in vt.link_faces}:
                f.material_index = mats[0]
        g = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for vt in g['verts']:
            p = vt.co
            vt.co = Vector((p.x * w * 0.45, p.y * d * 0.45, max(p.z, -0.2) * 1.3 * rnd.uniform(0.7, 1.3) + 0.2))
        for f in {f for vt in g['verts'] for f in vt.link_faces}:
            f.material_index = mats[2]
        return
    g = bmesh.ops.create_cube(bm, size=1.0)
    for vt in g['verts']:
        vt.co = Vector((vt.co.x * w, vt.co.y * d, (vt.co.z + 0.5) * h_eave - 0.6))
    for f in {f for vt in g['verts'] for f in vt.link_faces}:
        f.material_index = mats[0]
    # window and door recesses (dark boxes just proud of the wall)
    for side in (-1, 1):
        for k in range(max(1, int(w / 3.2))):
            xx = -w / 2 + (k + 0.5) * w / max(1, int(w / 3.2))
            for zz in ([1.4, 4.2] if h_eave > 5 else [1.4]):
                gg = bmesh.ops.create_cube(bm, size=1.0)
                for vt in gg['verts']:
                    vt.co = Vector((xx + vt.co.x * 0.9, side * (d / 2 + 0.02) + vt.co.y * 0.06, zz + vt.co.z * 1.3))
                for f in {f for vt in gg['verts'] for f in vt.link_faces}:
                    f.material_index = 3
    # roof
    z0 = h_eave - 0.6
    ov = 0.35
    if hip:
        verts = [bm.verts.new(v) for v in ((-w / 2 - ov, -d / 2 - ov, z0), (w / 2 + ov, -d / 2 - ov, z0),
                                          (w / 2 + ov, d / 2 + ov, z0), (-w / 2 - ov, d / 2 + ov, z0),
                                          (-w / 2 + d / 2, 0, z0 + roof_h), (w / 2 - d / 2, 0, z0 + roof_h))]
        faces = [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4)]
    else:
        verts = [bm.verts.new(v) for v in ((-w / 2 - ov, -d / 2 - ov, z0), (w / 2 + ov, -d / 2 - ov, z0),
                                          (w / 2 + ov, d / 2 + ov, z0), (-w / 2 - ov, d / 2 + ov, z0),
                                          (-w / 2 - ov, 0, z0 + roof_h), (w / 2 + ov, 0, z0 + roof_h))]
        faces = [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4)]
    for fi in faces:
        f = bm.faces.new([verts[i] for i in fi]); f.material_index = mats[1]
    if not hip:   # gable walls
        for sx in (-1, 1):
            vs = [bm.verts.new((sx * w / 2, -d / 2, z0)), bm.verts.new((sx * w / 2, d / 2, z0)),
                  bm.verts.new((sx * w / 2, 0, z0 + roof_h - 0.1))]
            f = bm.faces.new(vs); f.material_index = mats[0]
    if chimney:
        gg = bmesh.ops.create_cube(bm, size=1.0)
        cx = w * 0.3 * (1 if rnd.random() < 0.5 else -1)
        for vt in gg['verts']:
            vt.co = Vector((cx + vt.co.x * 0.6, vt.co.y * 0.8, z0 + roof_h * 0.6 + (vt.co.z + 0.5) * (roof_h * 0.6 + 0.6)))
        for f in {f for vt in gg['verts'] for f in vt.link_faces}:
            f.material_index = mats[0]
    if ruin > 0.25:     # shell damage: a bite out of one corner of the roof
        pass


def _building_protos(lod):
    c = proto_collection('proto_buildings')
    if len(c.objects):
        return c
    m_stone = wm.masonry('omaha_house_stone', (0.36, 0.33, 0.27))
    m_render = wm.simple('omaha_render', (0.42, 0.40, 0.36), 0.9, 0.3, 2.0)
    m_slate = wm.simple('omaha_slate', (0.05, 0.055, 0.06), 0.55, 0.35, 8.0)
    m_tile = wm.simple('omaha_tile', (0.16, 0.08, 0.05), 0.7, 0.35, 8.0)
    m_rubble = wm.simple('omaha_rubble', (0.22, 0.20, 0.17), 0.95, 0.6, 3.0, bump=0.4)
    m_win = wm.simple('omaha_window', (0.012, 0.012, 0.014), 0.3, 0.1)
    rnd = random.Random(21)
    specs = [  # name, w, d, eave, roof, hip, wallmat, roofmat, ruin
        ('villa_a', 10, 8, 6.5, 3.5, True, m_render, m_slate, 0.0),
        ('villa_b', 12, 9, 7.0, 4.0, True, m_render, m_tile, 0.0),
        ('villa_ruin', 10, 8, 6.5, 3.5, True, m_render, m_slate, 0.9),
        ('house_a', 12, 6.5, 5.5, 4.5, False, m_stone, m_slate, 0.0),
        ('house_b', 9, 6, 5.0, 4.0, False, m_stone, m_tile, 0.0),
        ('farm_long', 22, 7, 4.5, 4.5, False, m_stone, m_slate, 0.0),
        ('barn', 16, 9, 4.0, 5.0, False, m_stone, m_tile, 0.0),
        ('house_ruin', 9, 6, 5.0, 4.0, False, m_stone, m_slate, 0.9),
    ]
    for i, (nm, w, d, he, rh, hip, mw, mr, ruin) in enumerate(specs):
        bm = bmesh.new()
        _house(bm, w, d, he, rh, hip, (0, 1, 2, 3), chimney=not nm.startswith('barn'), rnd=rnd, ruin=ruin)
        _bm_obj(f'{i:02d}_{nm}', bm, c, [mw, mr, m_rubble, m_win], smooth=False)
    # 08 church (nave + square tower + spire)
    bm = bmesh.new()
    _house(bm, 24, 9, 8, 6, False, (0, 1, 2, 3), chimney=False, rnd=rnd)
    g = bmesh.ops.create_cube(bm, size=1.0)
    for vt in g['verts']:
        vt.co = Vector((-15 + vt.co.x * 6.5, vt.co.y * 6.5, (vt.co.z + 0.5) * 20 - 0.6))
    g2 = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=4.0, radius2=0.05, depth=11)
    for vt in g2['verts']:
        vt.co = vt.co + Vector((-15, 0, 19.4 + 5.5))
    for f in {f for vt in g2['verts'] for f in vt.link_faces}:
        f.material_index = 1
    _bm_obj('08_church', bm, c, [m_stone, m_slate, m_rubble, m_win], smooth=False)
    return c


def build_structures(focus=(0, 0), radius=3000.0, lod='preview', coll=None):
    """Sea wall + wire, beach-road villas (Hamel-au-Pretre, Les Moulins; many demolished), houses up the D-1 and D-3
    roads, village blocks of Vierville, St-Laurent and Colleville."""
    _, _, model = world._data()
    coll = coll or bpy.context.scene.collection
    out = build_seawall(model, focus, radius, coll)
    protos = _building_protos(lod)
    rnd = random.Random(31)
    pts, proto, rot = [], [], []

    def place(x, y, yaw, p, foot=8.0):
        # sit the house on the lowest corner of its footprint (foundations hidden in the slope)
        zs = [world.ground_z(x + dx, y + dy, fine=False) for dx in (-foot / 2, foot / 2) for dy in (-foot / 2, foot / 2)]
        pts.append((x, y, min(zs))); proto.append(p); rot.append((0, 0, yaw))
    # villas along the beach road behind the wall (behind_sea_wall): demolished for fields of fire, some fortified
    sW0, sW1 = model.wall_s
    s = sW0 + 120
    while s < sW1 - 30:
        back = rnd.uniform(16, 26)
        ss = np.array([s])
        w_sh = float(model.prof(ss, 6)[0])
        x, y, nx, ny = model.shore.point(s, -(w_sh + back))
        yaw = math.atan2(float(ny), float(nx)) - math.pi / 2
        u = rnd.random()
        p = 2 if u < 0.45 else (0 if u < 0.75 else 1)
        dd = [abs(s - dr['s']) for dr in model.draws]
        if min(dd) > 60:
            place(float(x), float(y), yaw, p)
        s += rnd.uniform(28, 55)
    # houses up the D-1 and D-3 roads (draws partly built up - bluffs.character)
    for dr in model.draws[:2]:
        P = dr['pts']
        seglen = np.linalg.norm(np.diff(P, axis=0), axis=1)
        tot = seglen.sum()
        t = 80.0
        while t < tot * 0.9:
            k = np.searchsorted(np.cumsum(seglen), t)
            k = min(k, len(seglen) - 1)
            t0 = t - (np.cumsum(seglen)[k] - seglen[k])
            a = P[k] + (P[k + 1] - P[k]) * (t0 / seglen[k])
            dvec = (P[k + 1] - P[k]) / seglen[k]
            side = 1 if rnd.random() < 0.5 else -1
            nrm = np.array([-dvec[1], dvec[0]]) * side
            q = a + nrm * rnd.uniform(14, 22)
            yaw = math.atan2(dvec[1], dvec[0]) + (0 if rnd.random() < 0.7 else math.pi / 2)
            place(float(q[0]), float(q[1]), yaw, rnd.choice([3, 4, 4, 7]))
            t += rnd.uniform(35, 70)
    # villages: streets radiating from the church, buildings set along them
    for name, (c, rad) in model.villages.items():
        place(float(c[0]), float(c[1]), rnd.uniform(0, 6.28), 8, 20)
        nst = 4
        base_ang = rnd.uniform(0, 6.28)
        for k in range(nst):
            ang = base_ang + k * 2 * math.pi / nst + rnd.uniform(-0.3, 0.3)
            dvec = np.array([math.cos(ang), math.sin(ang)])
            nrm = np.array([-dvec[1], dvec[0]])
            t = 35.0
            while t < rad * rnd.uniform(0.8, 1.1):
                for side in (-1, 1):
                    if rnd.random() < 0.7:
                        q = c + dvec * t + nrm * side * rnd.uniform(11, 16)
                        yaw = ang + (0 if rnd.random() < 0.6 else math.pi / 2)
                        place(float(q[0]), float(q[1]), yaw, rnd.choice([3, 3, 4, 5, 6, 7]) if rnd.random() < 0.9
                              else 7, 12)
                t += rnd.uniform(18, 32)
    P = np.array(pts)
    keep = (P[:, 0] - focus[0]) ** 2 + (P[:, 1] - focus[1]) ** 2 < radius * radius
    ob = instance_points('buildings', P[keep], np.array(proto)[keep], np.array(rot)[keep], np.ones(int(keep.sum())),
                         protos, coll)
    out.append(ob)
    print(f'[world] {int(keep.sum())} buildings')
    return out
