"""world_props.py - instanced things on the Omaha ground: beach obstacles, shingle stones, plants, scrub, hedgerows and
trees, sea wall, villas, villages.  Part of world.py (see its README).

Continuity contract (every placement is identical in every shot, whatever the camera, focus or radius):
  * Every per-item random value comes from a hash of WORLD-ANCHORED integers - never from a sequential random stream
    and never from the focus or radius: obstacles hash (kind, round(s * 10)); stones, plants and scrub hash their
    world grid cell (floor(x / spacing), floor(y / spacing)); trees and hedge shrubs hash their 4 m mask cell.  The
    camera / focus only decides WHICH of these items are instanced, never what they look like or where they are.
    tests: shots/wo1_determinism.py builds at two foci / two cameras and compares shared items.
  * View-driven scatter: pass a View (world.build(camera=cam, frames=(f0, f1))) and the near-field instances fill the
    union of the camera frusta over the shot (sampled every few frames), with density falling off over the last 30%
    of each layer's range (dithered keep probability), so instances cross-fade into the ground shader instead of
    ending at a hard circle.  Ranges (preview / final): pebbles 40 / 65 m (+ fine gravel to 8 m), plants 120 / 180 m,
    scrub, hedges and trees 3.5 / 6 km.  focus= still works (a circular 'view' with the same soft edge).

Obstacles (round 2): hedgehogs are three heavy notched steel angles (20 cm legs, chamfered edges) in three variants,
checked against LOOK.md R1 / R2 / R4 / R5; each leans up to 9 degrees, about one in fourteen is toppled (tipped
16-34 degrees, sunk 0.25-0.4 m; obstacles() gives 'toppled'), the others sink 0.04-0.15 m so that awash they still
show the whole cross; the steel is world_mats.rust_steel.  set_density([(s0, s1, k)]) / obstacles(density=) thickens
the recorded bands locally within the record (see DENSITY) so a long-lens frame holds 10-25 obstacles overlapping in
depth; the default stays the recorded belts.  Clutter (helmets, packs, rifles ...) is dressing.py.

All instancing goes through instance_points(): a vertex cloud with per-point attributes (proto, rot, scale, sway and
any shader attributes) and a geometry-nodes 'Instance on Points' over a prototype collection.  Prototype collections
are excluded from the view layer (named 'proto_*').  Instances with sway > 0 move in the wind (gusts travel SE).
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
    ng = bpy.data.node_groups.get('omaha_scatter2')
    if ng is not None:
        return ng
    ng, g, gin, gout = gn_group('omaha_scatter2')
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
    # wind sway: tilt about the instance base, gusts travelling downwind (NW wind -> toward the SE) with a per-instance
    # phase; amplitude from the 'sway' attribute (radians), 0 for rigid things
    T = g.node('GeometryNodeInputSceneTime').outputs['Seconds']
    P = g.node('GeometryNodeInputPosition').outputs[0]
    px, py, _ = g.sepxyz(P)
    sway = named('sway', 'FLOAT')
    ph = g.sub(g.mul(T, 1.9), g.mul(g.sub(px, py), 0.031))
    gust = g.add(0.6, g.mul(g.noise(g.combxyz(g.div(g.sub(px, g.mul(T, 6.0)), 60.0),
                                             g.div(g.add(py, g.mul(T, 6.0)), 60.0), 0.0), 1.0, 2), 0.8))
    sw = g.mul(sway, gust)
    rx = g.mul(sw, g.add(g.math('SINE', ph), g.mul(g.math('SINE', g.mul(ph, 2.7)), 0.3)))
    ry = g.mul(sw, g.mul(g.math('COSINE', g.mul(ph, 0.83)), 0.6))
    # rx bends the crown downwind (about the horizontal axis across the wind), ry rocks it side to side (about the
    # wind axis); wind toward the SE = (0.707, -0.707)
    ax = g.add(g.mul(rx, 0.707), g.mul(ry, 0.707)); ay = g.sub(g.mul(rx, 0.707), g.mul(ry, 0.707))
    r0 = named('rot', 'FLOAT_VECTOR')
    _, _, yaw = g.sepxyz(r0)
    cy, sy = g.math('COSINE', yaw), g.math('SINE', yaw)
    # the euler applies the tilt before the yaw: express the world-frame tilt axis in the yawed frame
    lx = g.add(g.mul(ax, cy), g.mul(ay, sy)); ly = g.sub(g.mul(ay, cy), g.mul(ax, sy))
    rot = g.vmath('ADD', r0, g.combxyz(lx, ly, 0.0))
    g.link(rot, iop.inputs['Rotation'])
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
    attrs = dict(attrs or {})
    if 'sway' not in attrs:
        attrs['sway'] = np.zeros(len(pts))
    for k, v in attrs.items():
        world.set_attr(me, k, v)
    m = ob.modifiers.new('scatter', 'NODES')
    m.node_group = _scatter_group()
    from nb import modifier_input_id
    m[modifier_input_id(m.node_group, 'Protos')] = protos
    return ob


# ======================================================================================================== views
def H(ix, iy, seed):
    """World-anchored hash in [0, 1) of integer cell indices (arrays)."""
    return tm._hash(np.asarray(ix, np.int64), np.asarray(iy, np.int64), seed)


class View:
    """Where instances are needed: the union of a camera's frusta over a frame range (camera=...), or a circle around
    a focus point (focus=..., radius) - both with the same soft, dithered outer edge.

      v = View(camera=cam, frames=(1, 120))          # samples the camera every ~12 frames (and the ends)
      v = View(focus=(x, y), radius=90)
      w = v.weight(X, Y, Z, dmax)                     # 0..1 keep weight: inside a frustum, falling over the last 30%
      x0, y0, x1, y1 = v.bbox(dmax)                   # where to generate candidates
    """

    def __init__(self, camera=None, frames=None, focus=None, radius=None, margin=0.12, scene=None, step=12):
        sc = scene or bpy.context.scene
        self.cams = []
        self.focus = None
        if camera is not None:
            f0, f1 = frames or (sc.frame_current, sc.frame_current)
            fr = sorted(set([int(f0), int(f1)] + list(range(int(f0), int(f1) + 1, step))))
            cur = sc.frame_current
            rx, ry = sc.render.resolution_x, sc.render.resolution_y
            for f in fr:
                sc.frame_set(f)                       # also evaluates a camera that was only just created
                M = camera.matrix_world
                cd = camera.data
                if cd.type == 'ORTHO':
                    raise ValueError('orthographic cameras are not supported')
                fit = cd.sensor_fit
                horiz = fit == 'HORIZONTAL' or (fit == 'AUTO' and rx >= ry)
                sw = cd.sensor_width if fit != 'VERTICAL' else cd.sensor_height
                if horiz:
                    tx = sw / (2 * cd.lens); ty = tx * ry / rx
                else:
                    ty = (cd.sensor_height if fit == 'VERTICAL' else sw) / (2 * cd.lens); tx = ty * rx / ry
                R = np.array(M.to_3x3())
                self.cams.append(dict(p=np.array(M.translation), right=R[:, 0], up=R[:, 1], fwd=-R[:, 2],
                                      tx=tx * (1 + margin) + 0.02, ty=ty * (1 + margin) + 0.02))
            sc.frame_set(cur)
            P = np.array([c['p'] for c in self.cams])
            self.centre = P.mean(0)
        else:
            self.focus = np.array([float(focus[0]), float(focus[1])])
            self.radius = float(radius or 100.0)
            self.centre = np.array([self.focus[0], self.focus[1], 0.0])

    @property
    def is_camera(self):
        return bool(self.cams)

    def focus_xy(self, ahead=0.0):
        """A ground point to centre LOD rings on: camera positions pushed 'ahead' metres along the view."""
        if not self.cams:
            return tuple(self.focus)
        P = np.array([c['p'] + c['fwd'] * ahead for c in self.cams])
        return float(P[:, 0].mean()), float(P[:, 1].mean())

    def bbox(self, dmax):
        if not self.cams:
            r = min(dmax, self.radius)
            return self.focus[0] - r, self.focus[1] - r, self.focus[0] + r, self.focus[1] + r
        pts = []
        for c in self.cams:
            pts.append(c['p'][:2])
            for sx in (-1, 1):
                for sy in (-1, 1):
                    d = c['fwd'] + c['right'] * sx * c['tx'] + c['up'] * sy * c['ty']
                    d = d / np.linalg.norm(d)
                    pts.append(c['p'][:2] + d[:2] * dmax)
            pts.append(c['p'][:2] + c['fwd'][:2] / max(np.linalg.norm(c['fwd'][:2]), 1e-6) * dmax)
        P = np.array(pts)
        lo = P.min(0); hi = P.max(0)
        # a downward camera's footprint can extend past its corner rays: never more than dmax from a camera
        cp = np.array([c['p'][:2] for c in self.cams])
        lo = np.maximum(lo, cp.min(0) - dmax); hi = np.minimum(hi, cp.max(0) + dmax)
        return lo[0], lo[1], hi[0], hi[1]

    def dist2d(self, X, Y):
        if not self.cams:
            return np.hypot(X - self.focus[0], Y - self.focus[1])
        d = np.full(np.shape(X), 1e12)
        for c in self.cams:
            d = np.minimum(d, np.hypot(X - c['p'][0], Y - c['p'][1]))
        return d

    def seen(self, X, Y, Z=0.0, size=1.0, near=40.0, widen=0.4, tall=1.0):
        """True where ground or water must be kept at full detail: a point of radius 'size' inside any of the
        frusta, widened sideways by the fraction 'widen' and by 'tall' (tangent) above and below the frame (what
        mirrors in wet sand or throws a long shadow into the picture is above or below it, not beside it), or
        within 'near' metres of a camera.  Focus views: everything."""
        X = np.asarray(X, float); Y = np.asarray(Y, float)
        Z = np.broadcast_to(np.asarray(Z, float), X.shape)
        if not self.cams:
            return np.ones(X.shape, bool)
        out = np.zeros(X.shape, bool)
        for c in self.cams:
            dx = X - c['p'][0]; dy = Y - c['p'][1]; dz = Z - c['p'][2]
            out |= dx * dx + dy * dy < (near + size) ** 2
            z = dx * c['fwd'][0] + dy * c['fwd'][1] + dz * c['fwd'][2]
            x = dx * c['right'][0] + dy * c['right'][1] + dz * c['right'][2]
            y = dx * c['up'][0] + dy * c['up'][1] + dz * c['up'][2]
            zz = np.maximum(z, 1e-3)
            out |= (z > -size) & (np.abs(x) <= (c['tx'] * (1 + widen)) * zz + size * 1.5) & \
                   (np.abs(y) <= (c['ty'] * (1 + widen) + tall) * zz + size * 1.5)
        return out

    def weight(self, X, Y, Z, dmax, fade=0.3, size=0.0):
        """Keep weight 0..1 per point: inside any frustum (points of radius 'size' count while they touch it), with the
        density falling linearly over the last 'fade' fraction of dmax (focus views: of min(dmax, radius))."""
        X = np.asarray(X, float); Y = np.asarray(Y, float); Z = np.asarray(Z, float)
        if not self.cams:
            r = min(dmax, self.radius)
            d = np.hypot(X - self.focus[0], Y - self.focus[1])
            return np.clip((r - d) / (fade * r), 0, 1)
        w = np.zeros(X.shape)
        for c in self.cams:
            V = np.stack([X - c['p'][0], Y - c['p'][1], Z - c['p'][2]], -1)
            z = V @ c['fwd']
            x = V @ c['right']; y = V @ c['up']
            dist = np.sqrt((V ** 2).sum(-1))
            zz = np.maximum(z, 1e-3)
            pad = size / zz
            inside = (z > -size) & (np.abs(x) / zz <= c['tx'] + pad) & (np.abs(y) / zz <= c['ty'] + pad)
            inside |= dist < max(size, 1.5)                  # right at the lens: keep (motion, wide DOF)
            w = np.maximum(w, inside * np.clip((dmax - dist) / (fade * dmax), 0, 1))
        return w


def grid_candidates(view, sp, dmax, seed, jitter=1.0):
    """World-aligned jittered grid of spacing sp inside view.bbox(dmax): returns X, Y, cell ix, iy (all hashed from
    the cell, so the same cell always yields the same point)."""
    x0, y0, x1, y1 = view.bbox(dmax)
    ix0, ix1 = int(math.floor(x0 / sp)), int(math.ceil(x1 / sp))
    iy0, iy1 = int(math.floor(y0 / sp)), int(math.ceil(y1 / sp))
    n = (ix1 - ix0) * (iy1 - iy0)
    if n > 60_000_000:
        raise MemoryError(f'{n} candidates at spacing {sp}: shorten the range')
    IX, IY = np.meshgrid(np.arange(ix0, ix1, dtype=np.int64), np.arange(iy0, iy1, dtype=np.int64))
    IX = IX.ravel(); IY = IY.ravel()
    X = (IX + 0.5 + (H(IX, IY, seed) - 0.5) * jitter) * sp
    Y = (IY + 0.5 + (H(IX, IY, seed + 1) - 0.5) * jitter) * sp
    d = view.dist2d(X, Y)
    m = d < dmax
    return X[m], Y[m], IX[m], IY[m]


def _view(view=None, focus=(0, 0), radius=100.0):
    return view if view is not None else View(focus=focus, radius=radius)


# ======================================================================================================== mesh bits
def _bm_obj(name, bm, coll, mat=None, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
        try:
            me.set_sharp_from_angle(angle=math.radians(35))
        except Exception as e:
            print('[world_props] skipped:', e)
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


def _plate(bm, outline, o, ax, u, n, t, mat=0, chamfer=0.0):
    """A flat steel plate: 2-D outline [(a, b), ...] (metres along ax and u from the point o), thickness t along n.
    chamfer > 0 breaks the long edges (rolled steel has a radius; the thin 45-degree faces catch the sky as a bright
    line along every edge, which is what makes a dark beam read as steel and not as cardboard)."""
    o = Vector(o); ax = Vector(ax); u = Vector(u); n = Vector(n)
    k = len(outline)
    c = min(chamfer, t * 0.45)

    def ring(pts, z):
        return [bm.verts.new(o + ax * a + u * b + n * z) for a, b in pts]
    if c <= 0:
        rings = [ring(outline, 0.0), ring(outline, t)]
    else:
        # inset outline (miter offset; the sign follows the winding)
        area = sum(outline[i][0] * outline[(i + 1) % k][1] - outline[(i + 1) % k][0] * outline[i][1] for i in range(k))
        sg = 1.0 if area > 0 else -1.0
        ins = []
        for i in range(k):
            p0 = Vector(outline[i - 1]); p1 = Vector(outline[i]); p2 = Vector(outline[(i + 1) % k])
            e1 = (p1 - p0).normalized(); e2 = (p2 - p1).normalized()
            n1 = Vector((-e1.y, e1.x)) * sg; n2 = Vector((-e2.y, e2.x)) * sg
            m = n1 + n2
            den = max(0.35, 1.0 + n1.dot(n2))
            q = p1 + m * (c / den)
            ins.append((q.x, q.y))
        rings = [ring(ins, 0.0), ring(outline, c), ring(outline, t - c), ring(ins, t)]
    faces = []
    try:
        faces.append(bm.faces.new(rings[0][::-1]))
        faces.append(bm.faces.new(rings[-1]))
    except ValueError:
        pass
    for lo, hi in zip(rings[:-1], rings[1:]):
        for i in range(k):
            j = (i + 1) % k
            faces.append(bm.faces.new((lo[i], lo[j], hi[j], hi[i])))
    for f in faces:
        f.material_index = mat
    return faces


def _angle_beam(bm, a, b, w=0.20, t=0.02, up=Vector((0, 0, 1)), notch=(0.22, 0.5), notch_b=None, mat=0, flip=False,
                chamfer=0.0):
    """A heavy steel angle (L section, legs w wide, t thick) from a to b with NOTCHED ends: the outer part of each leg
    is cut back by notch[0] metres over notch[1] of its width, so the end bites like a claw (hedgehog beams were cut
    this way to hold in a hull / in the sand; LOOK.md R2).  notch_b: the notch of the b end (default the same)."""
    a = Vector(a); b = Vector(b)
    ax = b - a
    L = ax.length
    if L < 1e-6:
        return
    ax.normalize()
    u = Vector(up) - ax * Vector(up).dot(ax)
    if u.length < 1e-3:
        u = Vector((1, 0, 0)) - ax * ax.x
    u.normalize()
    v = ax.cross(u)
    if flip:
        v = -v
    n0, f0 = notch
    n1, f1 = notch_b or notch
    for (du, dn) in ((u, v), (v, u)):
        out = [(0.0, 0.0), (L, 0.0), (L, w * (1 - f1)), (L - n1, w * (1 - f1)), (L - n1, w),
               (n0, w), (n0, w * (1 - f0)), (0.0, w * (1 - f0))]
        _plate(bm, out, a, ax, du, dn, t, mat, chamfer=chamfer)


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


# Local density (round 2).  The recorded belts stay the default.  obstacles(density=[(s0, s1, k)]) thickens them
# between s0 and s1 WITHIN the record (defences.json obstacles: belts 'neither continuous nor uniform ... densest in
# front of the draws'; hedgehog spacing 5-10 m; hedgehog distance 119 m per Omaha Beachhead, 150 m per Wikipedia;
# ramps 4-6 m long, ~450 in all; stakes a continuous line 3-5 m apart), so that a long-lens frame holds 10-25
# obstacles overlapping in depth (LOOK.md 6) without inventing a different beach:
#   hedgehogs  both recorded distances get a staggered double row (119 + 128 m, 141 + 150 m), 6-7 m apart in the row;
#   ramps      one every ~9 m in their band (168 m) with a second staggered row 8 m landward;
#   stakes     the line is closed where the base model left it open, 4 m apart.
# k = 1 is that (about four times the hedgehogs and twice the ramps and stakes of the default in the region - the
# default model has one hedgehog row and a sparse second one); k < 1 keeps that fraction of the extra items; k > 1 tightens the spacing toward the 5 m end of the
# recorded range (never below it).  The staggered double rows and the second ramp row are an INTERPRETATION of 'more
# than one row' (the record gives no row count); every extra item is hashed from its world position like the others.
DENSITY = dict(hedgehog=[(119.0, 6.5, 0.0), (128.0, 6.5, 0.5), (141.0, 7.0, 0.25), (150.0, 7.0, 0.75)],
               ramp=[(168.0, 9.0, 0.0), (160.0, 9.0, 0.5)], stake=[(198.0, 4.0, 0.0)])


_DENSITY_REGIONS = []


def set_density(regions):
    """Set the density regions [(s0, s1, k), ...] used by every later obstacles() / build_obstacles() call that does
    not pass its own (world.build(obstacle_density=) calls this).  A shot that places men behind obstacles BEFORE
    world.build() must call this first, so that the men and the render see the same obstacles.  None / [] = off."""
    global _DENSITY_REGIONS
    _DENSITY_REGIONS = [tuple(r) for r in (regions or [])]


def _dense_items(density, existing):
    """Extra (kind, s, d) for the density regions; none closer than 4 m (stakes 2 m) to an obstacle of its kind."""
    out = []
    have = {}
    for o in existing:
        have.setdefault(o['kind'], []).append((o['s'], o['d']))
    for (s0, s1, k) in density:
        if k <= 0:
            continue
        for kind, rows in DENSITY.items():
            pts = have.setdefault(kind, [])
            clear = 2.0 if kind == 'stake' else 4.0
            for (d_row, pitch, stag) in rows:
                pitch = max(5.0 if kind != 'stake' else 3.0, pitch / max(k, 1.0))
                for i in range(int(math.ceil(s0 / pitch)), int(math.floor(s1 / pitch)) + 1):
                    u = tm._hash(np.array([i] * 3), np.array([int(d_row * 10 + pitch * 100)] * 3), 5200 + np.arange(3))
                    if u[2] > k:
                        continue
                    s = (i + stag + (u[0] - 0.5) * 0.45) * pitch
                    d = d_row + (u[1] - 0.5) * (5.0 if kind != 'stake' else 3.0)
                    if not (s0 <= s <= s1):
                        continue
                    if any(abs(s - ps) < clear and abs(d - pd) < clear for ps, pd in pts):
                        continue
                    pts.append((s, d))
                    out.append((kind, s, d))
    return out


def obstacles(gaps=None, density=None):
    """Deterministic list of beach obstacles: dicts kind, x, y, z, yaw (rad, front faces the sea), mined, s, d.
    gaps: [(s0, s1), ...] lanes cleared by the engineers (none intact at 06:30: obstacles.clearance_context).
    density: [(s0, s1, k), ...] local thickening of the bands within the record (see DENSITY above); None = the
    recorded default belts only."""
    if density is None:
        density = _DENSITY_REGIONS
    key = (tuple(gaps or ()), tuple(tuple(d) for d in (density or ())))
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
    # local density regions (round 2): extra items hashed from their own world position, never from the rnd stream
    for kind, s_, d_ in _dense_items(density or (), out):
        i_ = int(round(s_ * 10))
        mined = {'hedgehog': False, 'ramp': True, 'stake': i_ % 3 == 0}[kind]
        x, y, nx, ny = model.shore.point(s_, d_)
        x, y = float(x), float(y)
        yaw = math.atan2(ny, nx) - math.pi / 2 + (_h1(kind, s_, 9) - 0.5) * 0.3
        out.append(dict(kind=kind, x=x, y=y, z=world.ground_z(x, y), yaw=yaw, mined=mined, s=s_, d=d_))
    # occasional doubled stakes (two logs driven side by side)
    for o in list(out):
        if o['kind'] == 'stake' and _h1('pair', o['s'], 1) < 0.06:
            x, y, _, _ = model.shore.point(o['s'] + 0.7, o['d'] + 0.2)
            out.append(dict(o, x=float(x), y=float(y), z=world.ground_z(float(x), float(y)), s=o['s'] + 0.7,
                            mined=False))
    # per-item look, hashed from (kind, s) only: identical in every shot (see the continuity contract above)
    for o in out:
        k, s_ = o['kind'], o['s']
        u = [_h1(k, s_, j) for j in range(8)]
        if k == 'stake':
            # planted months earlier in soft sand: lean +-8 deg, height +-25 %, ~5 % broken off to stubs
            o['tilt'] = ((u[0] - 0.5) * 2 * math.radians(8), (u[1] - 0.5) * 2 * math.radians(4))
            o['hscale'] = 0.75 + 0.5 * u[2]
            o['broken'] = u[3] < 0.05
            if o['broken']:
                o['hscale'] = 0.32 + 0.15 * u[4]; o['mined'] = False
            o['yaw'] += (u[5] - 0.5) * 0.3
        elif k == 'ramp':
            o['tilt'] = ((u[0] - 0.5) * math.radians(6), (u[1] - 0.5) * math.radians(5))
            o['hscale'] = 0.9 + 0.2 * u[2]; o['broken'] = False
            o['yaw'] += (u[5] - 0.5) * 0.2
        elif k == 'hedgehog':
            # round 2b: none stands dead upright after months of surf (the production photograph, R5): +-9 deg, and
            # about one in fourteen has been knocked over or undermined - tipped 16-34 deg and half buried
            o['tilt'] = ((u[0] - 0.5) * math.radians(18), (u[1] - 0.5) * math.radians(18))
            o['hscale'] = 1.0; o['broken'] = False
            o['yaw'] = u[5] * 2 * math.pi
            o['toppled'] = u[2] < 0.07
            if o['toppled']:
                a_ = math.radians(16 + 18 * u[1])
                o['tilt'] = (a_ * math.cos(u[0] * 6.2832), a_ * math.sin(u[0] * 6.2832))
        else:
            o['tilt'] = ((u[0] - 0.5) * math.radians(3), (u[1] - 0.5) * math.radians(2))
            o['hscale'] = 1.0; o['broken'] = False
        o['var'] = int(u[6] * 2) if k != 'hedgehog' else int(u[3] * 3)
        # hedgehogs settle into the sand by different amounts; the others as before
        # (round 2b: 0.04-0.15 m, so that awash they still show the whole cross; a toppled one lies 0.25-0.4 m deep)
        o['sink'] = {'element_c': 0.06, 'stake': 0.0, 'ramp': 0.05, 'hedgehog': 0.04 + 0.11 * u[4]}[k]
        if o.get('toppled'):
            o['sink'] = 0.25 + 0.15 * u[4]
        o['scour'] = {'element_c': 2.6, 'stake': 0.9, 'ramp': 1.6, 'hedgehog': 1.5}[k] * (0.8 + 0.5 * u[7])
    if gaps:
        out = [o for o in out if not any(a <= o['s'] <= b for a, b in gaps)]
    _OBS_CACHE[key] = out
    return out


_KIND_ID = {'element_c': 1, 'stake': 2, 'ramp': 3, 'hedgehog': 4, 'pair': 5}


def _h1(kind, s, j):
    return float(tm._hash(np.array([_KIND_ID[kind] * 16 + j]), np.array([int(round(s * 10))]), 4517)[0])


def clear_caches():
    """Forget cached obstacle lists (world.set_heightmap calls this)."""
    _OBS_CACHE.clear()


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
    # 5-7: hedgehog (round 2, checked against LOOK.md R1 / R2 and the 1944 low-tide photographs): three HEAVY steel
    # angles (20 cm legs, 2 cm thick, ~2.9 m long) bolted across each other through gusset plates, mutually at right
    # angles, standing on three ends; ~1.7 m (5.5 ft) high (defences.json bands[3].dimensions), ends notched.
    # Generally unmined (bands[3].mines) - so no mines and no paint: bare steel, rust, weed.  Three variants:
    # standard, a lighter / lower one, one with a beam cut short by a hit.  Round 1 used 13 cm angles, which read as
    # two sticks from 100 m.
    R = Vector((1, 1, 1)).normalized().to_track_quat('Z', 'Y').to_matrix()
    Rinv = R.inverted()
    E3 = (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
    for var, (L, w, t, cut) in enumerate(((2.95, 0.20, 0.020, None), (2.65, 0.18, 0.018, None),
                                           (2.95, 0.21, 0.020, 0.62))):
        bm = bmesh.new()
        zc = L / (2 * math.sqrt(3))
        for i, e in enumerate(E3):
            e2 = E3[(i + 1) % 3]; e3 = E3[(i + 2) % 3]
            off = e2 * (w * 0.52) - e3 * (w * 0.5)                     # the beams lie against each other
            l0, l1 = -L / 2, L / 2
            if cut is not None and i == 2:
                l1 = L * (cut - 0.5)                                    # top of one beam shot off
            a_ = Rinv @ (e * l0 + off) + Vector((0, 0, zc)); b_ = Rinv @ (e * l1 + off) + Vector((0, 0, zc))
            _angle_beam(bm, a_, b_, w=w, t=t, up=Rinv @ e3, notch=(0.24, 0.5),
                        notch_b=(0.03, 0.9) if (cut is not None and i == 2) else (0.20 + 0.05 * i, 0.5),
                        flip=bool(i % 2), chamfer=0.005)
            # gusset plate in the plane of this beam and the next (a 45 cm triangle either side of the joint)
            g0 = Rinv @ (e * 0.05 + e2 * 0.05) + Vector((0, 0, zc))
            _plate(bm, [(0, 0), (0.48, 0), (0, 0.48)], g0, Rinv @ e, Rinv @ e2, Rinv @ e3, t * 0.8, chamfer=0.004)
            _plate(bm, [(0, 0), (0.42, 0), (0, 0.42)], Rinv @ (-e * 0.05 - e2 * 0.05) + Vector((0, 0, zc)),
                   Rinv @ -e, Rinv @ -e2, Rinv @ e3, t * 0.8, chamfer=0.004)
        # bolt heads on the gussets (read as a knuckle at the joint)
        for i in range(6):
            d = Rinv @ (E3[i % 3] * (0.16 if i < 3 else -0.16)) + Vector((0, 0, zc))
            _cyl(bm, d - Vector((0, 0, 0.03)), d + Vector((0, 0, 0.03)), 0.03, seg=6)
        _bm_obj(f'{5 + var:02d}_hedgehog', bm, c, mats, smooth=False)
    return c


KIND_PROTO = {'element_c': (0, 2), 'stake': (2, 2), 'ramp': (4, 1), 'hedgehog': (5, 3)}


def build_obstacles(focus=(0, 0), radius=2500.0, lod='preview', coll=None, gaps=None, view=None, density=None):
    """Instance every obstacle inside the view (or within radius of focus) plus a scour hollow around each.
    density: see obstacles().  Returns the instancer object (the scour decals are a second instancer,
    '<name>_scour')."""
    protos = _obstacle_protos(lod)
    v = _view(view, focus, radius)
    allo = obstacles(gaps, density)
    X = np.array([o['x'] for o in allo]); Y = np.array([o['y'] for o in allo]); Z = np.array([o['z'] for o in allo])
    w = v.weight(X, Y, Z + 1.0, radius, fade=0.02, size=3.0)
    obs = [o for o, ww in zip(allo, w) if ww > 0]
    pts, proto, rot, scale, scour = [], [], [], [], []
    for o in obs:
        base, nvar = KIND_PROTO[o['kind']]
        if o['kind'] == 'stake':
            pi = base + (1 if o['mined'] else 0)
        else:
            pi = base + (o['var'] % nvar)
        sink = o.get('sink', 0.06)
        pts.append((o['x'], o['y'], o['z'] - sink))
        proto.append(pi)
        rot.append((o['tilt'][0], o['tilt'][1], o['yaw']))
        scale.append((1.0, 1.0, o['hscale']))
        scour.append(o['scour'])
    ob = instance_points('obstacles', pts, proto, rot, scale, protos, coll)
    if obs:
        sp = _scour_proto()
        P = np.array(pts); P[:, 2] = np.array([o['z'] for o in obs]) + 0.004
        sc_ = np.array(scour)
        rr = np.column_stack([np.zeros(len(P)), np.zeros(len(P)), np.array([o['yaw'] for o in obs])])
        instance_points('obstacles_scour', P, np.zeros(len(P), int), rr,
                        np.column_stack([sc_, sc_ * 0.8, np.ones(len(P))]), sp, coll)
    print(f'[world] {len(obs)} obstacles instanced')
    return ob


def _scour_proto():
    """Scour hollow: the tide scours a shallow dish around every post / frame (0.1-0.2 m deep, wet, a little water and
    shell grit lying in it).  A disc decal just above the sand with its own dished normal and a soft, broken edge."""
    c = proto_collection('proto_scour')
    if len(c.objects):
        return c
    import nb
    mat, g = nb.new_material('omaha_scour')
    p = g.texcoord('Object')
    px, py, _ = g.sepxyz(p)
    r = g.math('SQRT', g.add(g.mul(px, px), g.mul(py, py)))
    n = g.noise(p, 3.0, 4, 0.6)
    rr = g.add(r, g.mul(g.sub(n, 0.5), 0.35))
    a = g.one_minus(g.smooth(0.55, 1.0, rr))
    sea_z = g.attr('omaha_sea_z', 'Fac', 'VIEW_LAYER')
    _, _, pz = g.sepxyz(g.geom('Position'))
    above = g.smooth(0.0, 0.3, g.sub(pz, sea_z))
    dish = g.mul(g.pow(g.one_minus(g.clamp01(rr)), 2.0), -0.15)
    ripple = g.wave(p, 4.0, dist=4.0, detail=2, kind='RINGS', profile='SIN')
    hgt = g.add(dish, g.mul(ripple, 0.004))
    c_wet = g.mix(g.smooth(0.2, 0.7, rr), (0.06, 0.055, 0.045), (0.11, 0.095, 0.072))
    grit = g.smooth(0.72, 0.8, g.noise(p, 40.0, 2, 0.5))
    col = g.mix(g.mul(grit, 0.5), c_wet, (0.30, 0.28, 0.24))
    pool = g.mul(g.one_minus(g.smooth(0.15, 0.45, rr)), above)
    rough = g.mixf(pool, 0.4, 0.06)
    b = g.principled(base=col, rough=rough, normal=g.bump(hgt, 0.6, 1.0))
    tr = g.node('ShaderNodeBsdfTransparent')
    g.output_material(g.mixshader(g.mul(a, 0.95), tr.outputs[0], b.outputs[0]))
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=24, radius=1.0)
    _bm_obj('00_scour', bm, c, mat, smooth=False)
    return c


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


def build_shingle(focus=(0, 0), radius=18.0, lod='preview', coll=None, spacing=None, view=None):
    """Real stones on the shingle bank (and its apron and strays on the sand) inside the view (camera frusta to
    40 m preview / 65 m final) or within radius of focus.  Average 7-8 cm (beach_profile.shingle_bank: 'average
    about 3 in'), plus finer gravel close to the lens.  Every stone is hashed from its world grid cell."""
    protos = _pebble_protos(lod)
    nproto = len(protos.objects)
    v = _view(view, focus, radius)
    dmax = radius if not v.is_camera else (40.0 if lod != 'final' else 65.0)
    layers = [(spacing or (0.062 if lod != 'final' else 0.055), dmax, 0.072, 0.32, 1944)]
    if v.is_camera:
        layers.append((0.032, min(8.0, dmax), 0.03, 0.35, 1945))        # fine gravel right at the lens
    Ps, Ss, Rs, Is = [], [], [], []
    for sp, dm, size_mu, size_sig, seed in layers:
        X, Y, IX, IY = grid_candidates(v, sp, dm, seed)
        if len(X) == 0:
            continue
        mk = world.masks(X, Y, ['shingle'])
        cov = mk['shingle'] + 0.25 * tm.fbm(X, Y, 1.5, 2, seed=91)
        u = H(IX, IY, seed + 2)
        keep = u < np.clip((cov - 0.25) * 2.2, 0, 1)
        # a sprinkling of stones down onto the sand, thinning out over ~15 m seaward of the bank
        _, dsh = world.shore_sd_fast(X, Y, tuple(v.centre[:2]))
        stray = H(IX, IY, seed + 3) < 0.012 * np.exp(-np.maximum(dsh, 0.0) / 15.0)
        keep = keep | stray
        X, Y, IX, IY = X[keep], Y[keep], IX[keep], IY[keep]
        Z0 = world.ground_z(X, Y)
        w = v.weight(X, Y, Z0, dm, fade=0.3, size=0.1)
        keep = H(IX, IY, seed + 4) < w                                    # dithered soft edge into the shader
        X, Y, IX, IY, Z0 = X[keep], Y[keep], IX[keep], IY[keep], Z0[keep]
        N = len(X)
        g1 = H(IX, IY, seed + 5); g2 = H(IX, IY, seed + 6)
        gauss = np.sqrt(-2 * np.log(np.maximum(g1, 1e-9))) * np.cos(2 * np.pi * g2)     # Box-Muller from the hash
        size = np.clip(np.exp(np.log(size_mu) + size_sig * gauss), 0.012, 0.2)
        Z = Z0 + size * (0.05 + 0.17 * H(IX, IY, seed + 7))
        rot = np.column_stack([(H(IX, IY, seed + 8) - 0.5) * 0.8, (H(IX, IY, seed + 9) - 0.5) * 0.8,
                               H(IX, IY, seed + 10) * 6.283])
        Ps.append(np.column_stack([X, Y, Z])); Ss.append(size); Rs.append(rot)
        Is.append((H(IX, IY, seed + 11) * nproto).astype(np.int64) % nproto)
    if not Ps:
        Ps, Ss, Rs, Is = [np.zeros((0, 3))], [np.zeros(0)], [np.zeros((0, 3))], [np.zeros(0, np.int64)]
    P = np.vstack(Ps); S = np.concatenate(Ss); R = np.vstack(Rs); I = np.concatenate(Is)
    ob = instance_points('shingle_stones', P, I, R, S, protos, coll)
    print(f'[world] {len(P)} shingle stones')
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
    m_gorse = wm.plant_material('omaha_gorse', (0.03, 0.045, 0.018), (0.065, 0.08, 0.032), None, 0, trans=0.1)
    # June: the main gorse flowering is over, a few late, faded flowers remain
    m_flower = wm.plant_material('omaha_gorse_flower', (0.30, 0.22, 0.02), (0.42, 0.32, 0.04), None, 0, trans=0.3)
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
                     2, 0.015)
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


def build_vegetation(focus=(0, 0), radius=90.0, lod='preview', coll=None, spacing=None, view=None):
    """Plant instances (grass, bracken, gorse, bramble, marram, rushes) on the bluff, dunes and marsh inside the view
    (camera frusta to 120 m preview / 180 m final) or within radius of focus; the ground shader carries the rest.
    Hashed per world grid cell."""
    protos = _plant_protos(lod)
    v = _view(view, focus, radius)
    dmax = radius if not v.is_camera else (120.0 if lod != 'final' else 180.0)
    sp = spacing or (0.42 if lod != 'final' else 0.3)
    X, Y, IX, IY = grid_candidates(v, sp, dmax, 6)
    mk = world.masks(X, Y, ['bluff', 'dune', 'marsh', 'gorse', 'bracken', 'bare', 'burnt', 'road', 'hedge', 'wood',
                            'rock', 'field', 'village'])
    burn_now = bpy.context.scene.get('omaha_burn', 1.0)
    veg = np.clip(mk['bluff'] + mk['dune'] * 0.6 + mk['marsh'] * 0.7 + mk['hedge'] * 0.8 + mk['village'] * 0.3, 0, 1)
    veg *= (1 - mk['road']) * (1 - mk['rock']) * (1 - 0.85 * mk['bare'])
    veg *= 1 - 0.75 * mk['burnt'] * burn_now
    keep = H(IX, IY, 7) < veg
    X, Y, IX, IY = X[keep], Y[keep], IX[keep], IY[keep]
    for k in mk:
        mk[k] = mk[k][keep]
    Z = world.ground_z(X, Y) - 0.02
    w = v.weight(X, Y, Z, dmax, fade=0.3, size=0.6)
    keep = H(IX, IY, 8) < w
    X, Y, IX, IY, Z = X[keep], Y[keep], IX[keep], IY[keep], Z[keep]
    for k in mk:
        mk[k] = mk[k][keep]
    N = len(X)
    u = H(IX, IY, 9)
    proto = np.zeros(N, np.int64)
    # species from the class weights
    is_gorse = u < mk['gorse'] * 0.22
    is_bramble = (~is_gorse) & (u < mk['gorse'] * 0.22 + 0.04 * mk['bluff'])
    is_bracken = (~is_gorse) & (~is_bramble) & (H(IX, IY, 10) < mk['bracken'] * 0.8)
    is_marram = mk['dune'] > 0.5
    is_rush = (mk['marsh'] > 0.5) & (H(IX, IY, 11) < 0.6)
    r2 = H(IX, IY, 12)
    proto[:] = (r2 * 3).astype(np.int64)
    tall = H(IX, IY, 13) < 0.18
    proto[tall] = 3 + (r2[tall] * 2).astype(np.int64)
    proto[is_bracken] = 5 + (r2[is_bracken] * 2).astype(np.int64)
    proto[is_bramble] = 9
    proto[is_gorse] = 7 + (r2[is_gorse] * 2).astype(np.int64)
    proto[is_marram] = 10 + (r2[is_marram] * 2).astype(np.int64)
    proto[is_rush] = 12
    scale = 0.7 + 0.6 * H(IX, IY, 14)
    scale[is_gorse] *= 0.8 + H(IX, IY, 15)[is_gorse]
    rot = np.column_stack([(H(IX, IY, 16) - 0.5) * 0.28, (H(IX, IY, 17) - 0.5) * 0.28, H(IX, IY, 18) * 6.283])
    sway = np.where(is_gorse | is_bramble, 0.015, 0.06)
    clear = float(bpy.context.scene.get('omaha_veg_clear', 0.0))
    if clear > 0 and v.is_camera:        # a shot on the bluff: no gorse, bramble or bracken within `clear` m of the lens
        ok_ = np.ones(N, bool)
        tall_ = is_gorse | is_bramble | is_bracken
        for c in v.cams:
            ok_ &= ~(tall_ & (np.hypot(X - c['p'][0], Y - c['p'][1]) < clear))
        X, Y, Z, proto, rot, scale, sway = X[ok_], Y[ok_], Z[ok_], proto[ok_], rot[ok_], scale[ok_], sway[ok_]
        for k in mk:
            mk[k] = mk[k][ok_]
        N = len(X)
    ob = instance_points('vegetation', np.column_stack([X, Y, Z]), proto, rot, scale, protos, coll,
                         attrs={'burnt': mk['burnt'], 'sway': sway})
    print(f'[world] {N} plants')
    return ob


# ======================================================================================================== trees
def build_trees(focus=(0, 0), radius=3500.0, lod='preview', coll=None, view=None):
    """Norman bocage and scrub inside the view (or within radius of focus), all hashed per 4 m mask cell:
      * hedgerows (hedge mask): continuous shrub strips - hawthorn, hazel, blackthorn, bramble - on the ~1 m earth
        banks every ~2 m, with standard trees (oak, ash, elm, pollarded 'tetards') every ~5-15 m;
      * copses in the draws (wood mask): oak, ash, elm, beech with an understorey of hazel and hawthorn;
      * orchards in the villages: apple trees on a loose grid;
      * scrub masses on the bluffs (gorse mask): blackthorn, hawthorn, bramble clumps 2-5 m across that read from
        500 m and more (bluffs.vegetation: 'scrub').
    Prototypes: world_trees.tree_protos (procedural branching trees, ~30 variants)."""
    import world_trees as wt
    protos = wt.tree_protos(lod)
    PI = wt.PROTO_INDEX
    v = _view(view, focus, radius)
    _, M, _ = world._data()
    st = tm.STEP_M
    x0, y0, x1, y1 = v.bbox(radius)
    i0 = max(0, int((x0 - tm.X0) / st)); i1 = min(M.shape[2], int((x1 - tm.X0) / st) + 1)
    j0 = max(0, int((y0 - tm.Y0) / st)); j1 = min(M.shape[1], int((y1 - tm.Y0) / st) + 1)
    K = lambda n: M[tm.MASK_NAMES.index(n), j0:j1, i0:i1] / 255.0
    hed, wod, vil, gor, blf = K('hedge'), K('wood'), K('village'), K('gorse'), K('bluff')
    rd, bare = K('road'), K('bare')
    J, I = np.mgrid[j0:j1, i0:i1]
    J = J.astype(np.int64); I = I.astype(np.int64)
    CX = tm.X0 + I * st; CY = tm.Y0 + J * st
    items = []          # (X, Y, IX, IY, species list, probs, scale range, sway, salt)

    out_P, out_I, out_S, out_R, out_W = [], [], [], [], []

    def emit(mask_p, salt, names, probs, smin, smax, sway, sub=1, jit=1.0):
        for k in range(sub):
            u0 = H(I, J, 300 + salt * 10 + k)
            sel = u0 < mask_p * (1 - rd)
            if not sel.any():
                continue
            ii, jj = I[sel], J[sel]
            X = CX[sel] + (H(ii, jj, 310 + salt * 10 + k) - 0.5) * st * jit
            Y = CY[sel] + (H(ii, jj, 320 + salt * 10 + k) - 0.5) * st * jit
            u = H(ii, jj, 330 + salt * 10 + k)
            # species choice and variant both hashed from the cell
            cp = np.cumsum(probs) / np.sum(probs)
            sk = np.searchsorted(cp, u)
            vv = H(ii, jj, 340 + salt * 10 + k)
            idx = np.zeros(len(u), np.int64)
            for q, nm in enumerate(names):
                m = sk == q
                lst = np.array(PI[nm])
                idx[m] = lst[(vv[m] * len(lst)).astype(int) % len(lst)]
            sc = smin + (smax - smin) * H(ii, jj, 350 + salt * 10 + k)
            out_P.append(np.column_stack([X, Y])); out_I.append(idx); out_S.append(sc)
            out_R.append(H(ii, jj, 360 + salt * 10 + k) * 6.283)
            out_W.append(np.full(len(X), sway))
    hedge = hed * (1 - vil * 0.7)
    # hedgerow shrubs: ~2 per 4 m of hedge (the mask band is ~1.5 cells wide)
    emit(np.clip(hedge * 1.6 - 0.3, 0, 1), 1, ['hawthorn', 'hazel', 'blackthorn'], [0.5, 0.3, 0.2], 0.85, 1.35,
         0.03, sub=2, jit=1.2)
    # hedgerow standards: a tree every ~5-15 m
    emit(np.clip(hedge * 1.6 - 0.3, 0, 1) * 0.22, 2, ['oak', 'pollard', 'ash', 'elm'], [0.4, 0.3, 0.15, 0.15], 0.8,
         1.2, 0.012)
    # draw copses: canopy + understorey
    emit(wod * 0.42, 3, ['oak', 'ash', 'elm', 'beech'], [0.4, 0.25, 0.2, 0.15], 0.75, 1.15, 0.012)
    emit(wod * 0.5, 4, ['hazel', 'hawthorn'], [0.6, 0.4], 0.8, 1.3, 0.03)
    # orchards in the villages
    emit(vil * 0.10 * (1 - hed), 5, ['apple'], [1.0], 0.8, 1.2, 0.015)
    # bluff scrub masses (also break the 'lawn' look of the bluffs from the sea)
    burn_now = bpy.context.scene.get('omaha_burn', 1.0)
    scrub = np.clip(gor * 1.4 - 0.35, 0, 1) * blf * (1 - bare) * 0.35
    emit(scrub, 6, ['blackthorn', 'hawthorn', 'hazel'], [0.5, 0.35, 0.15], 0.9, 1.6, 0.02)
    if not out_P:
        return instance_points('trees', np.zeros((0, 3)), [], np.zeros((0, 3)), [], protos, coll)
    P = np.vstack(out_P); IDX = np.concatenate(out_I); S = np.concatenate(out_S); R = np.concatenate(out_R)
    W = np.concatenate(out_W)
    Z = world.ground_z(P[:, 0], P[:, 1], fine=False)
    w = v.weight(P[:, 0], P[:, 1], Z + 5.0, radius, fade=0.05, size=12.0)
    keep = w > 0
    if v.is_camera:          # never grow a shrub or trunk through the lens: clear ~4 m around the camera path
        for c in v.cams:
            keep &= np.hypot(P[:, 0] - c['p'][0], P[:, 1] - c['p'][1]) > 4.0 + 2.0 * S
    P, IDX, S, R, W, Z = P[keep], IDX[keep], S[keep], R[keep], W[keep], Z[keep]
    burnt = world.masks(P[:, 0], P[:, 1], ['burnt'])['burnt']
    N = len(P)
    rot = np.column_stack([np.zeros(N), np.zeros(N), R])
    ob = instance_points('trees', np.column_stack([P, Z - 0.05]), IDX, rot, S, protos, coll,
                         attrs={'sway': W, 'burnt': burnt})
    print(f'[world] {N} trees and shrubs')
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


def build_structures(focus=(0, 0), radius=3000.0, lod='preview', coll=None, view=None):
    """Sea wall + wire, beach-road villas (Hamel-au-Pretre, Les Moulins; most demolished or wrecked), houses up the
    D-1 and D-3 roads, village blocks of Vierville, St-Laurent and Colleville (world_houses prototypes).  The building
    list is built over the whole film area in a fixed order (deterministic); the view only selects."""
    import world_houses as wh
    _, _, model = world._data()
    coll = coll or bpy.context.scene.collection
    v = _view(view, focus, radius)
    if v.is_camera:
        fx_, fy_ = v.focus_xy(); out = build_seawall(model, (fx_, fy_), max(radius, 1500.0), coll)
    else:
        out = build_seawall(model, focus, radius, coll)
    protos = wh.building_protos(lod)
    rnd = random.Random(31)
    pts, names, rot = [], [], []

    def place(x, y, yaw, nm, foot=8.0):
        # sit the house on the lowest corner of its footprint (foundations hidden in the slope)
        zs = [world.ground_z(x + dx, y + dy, fine=False) for dx in (-foot / 2, foot / 2) for dy in (-foot / 2, foot / 2)]
        pts.append((x, y, min(zs))); names.append(nm); rot.append((0, 0, yaw))
    # villas along the beach road behind the wall (behind_sea_wall)
    sW0, sW1 = model.wall_s
    s = sW0 + 120
    while s < sW1 - 30:
        back = rnd.uniform(16, 26)
        ss = np.array([s])
        w_sh = float(model.prof(ss, 6)[0])
        x, y, nx, ny = model.shore.point(s, -(w_sh + back))
        yaw = math.atan2(float(ny), float(nx)) - math.pi / 2
        nm = wh.choose('beach', rnd.random())
        dd = [abs(s - dr['s']) for dr in model.draws]
        if min(dd) > 60:
            place(float(x), float(y), yaw, nm)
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
            place(float(q[0]), float(q[1]), yaw, wh.choose('draw', rnd.random()))
            t += rnd.uniform(35, 70)
    # villages: streets radiating from the church, buildings set along them
    for name, (c, rad) in model.villages.items():
        place(float(c[0]), float(c[1]), rnd.uniform(0, 6.28), 'church', 20)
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
                        place(float(q[0]), float(q[1]), yaw, wh.choose('village', rnd.random()), 12)
                t += rnd.uniform(18, 32)
    P = np.array(pts)
    w = v.weight(P[:, 0], P[:, 1], P[:, 2] + 4.0, radius, fade=0.02, size=15.0)
    keep = w > 0
    idx = np.array([wh.PROTO[n] for n in names])
    soot = np.array([wh.SOOT.get(next((sp[8] for sp in wh.SPECS if sp[0] == n), 'intact'), 0.0) for n in names])
    ob = instance_points('buildings', P[keep], idx[keep], np.array(rot)[keep], np.ones(int(keep.sum())),
                         protos, coll, attrs={'soot': soot[keep]})
    out.append(ob)
    print(f'[world] {int(keep.sum())} buildings')
    return out
