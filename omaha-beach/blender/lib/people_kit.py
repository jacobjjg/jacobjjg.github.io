"""people_kit.py - geometry primitives and the Kit accumulator used by people_gear / people_weapons.

A Kit collects many small parts (each: vertices, faces, material name, and either an anchor point whose skin weights
it borrows, a fixed bone, or explicit per-vertex weights) and builds ONE mesh object with material slots - so a
soldier's web gear is one skinned object, not fifty.  Parts are written in character space (metres, -Y forward).
Primitives return (P (n,3) float array, F list of index lists).

Round 2b: bag() - a packed, flat-sided canvas bag with a flap, straps that cut into the load, buckles and sag (every
pack and big pouch; the softbox pillows of rounds 1-2 are kept for small hard items), roll() - a strapped-down
raincoat / blanket roll, gridbox() - a subdivided unit cube.  bag() returns (P, F, role) triples:
people_gear._put gives 'strap' parts the web material and 'buckle' parts steel.
"""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix
import people_body as pb
import people_cloth as pc
import people_mat as pm


def _bm_arrays(bm):
    P = np.array([v.co[:] for v in bm.verts])
    F = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return P, F


def softbox(size, r=0.006, seg=2, puff=0.0):
    """Rounded box centred at 0, size (x, y, z); puff bulges the faces (stuffed canvas pouches)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    r = min(r, min(size) * 0.45)
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, affect='EDGES', profile=0.5)
    bm.verts.index_update()
    P, F = _bm_arrays(bm)
    if puff:
        h = np.array(size) / 2
        q = np.clip(np.abs(P) / h, 0, 1)
        for ax in range(3):
            others = [a for a in range(3) if a != ax]
            w = (1 - q[:, others[0]] ** 2) * (1 - q[:, others[1]] ** 2)
            P[:, ax] += np.sign(P[:, ax]) * puff * w * (q[:, ax] > 0.95)
    return P, F


def gridbox(cuts=4):
    """Unit cube surface (-1..1) with `cuts` extra edge loops each way (shared vertices, quads)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    if cuts > 0:
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    bm.verts.index_update()
    return _bm_arrays(bm)


def bag(size, flap=0.42, straps=2, sag=0.12, puff=0.012, rng=None, lod='mid', buckle=True, groove=0.006,
        flap_drop=0.0):
    """A packed canvas bag (haversack, assault-jacket pouch, musette, medical pouch) as the reference frames show
    them (refs dday/barge.jpg, spr016): FLAT-SIDED with tight corners, a flap over the top that ends in a raised
    edge part-way down the front, webbing straps that cut into the load, a buckle under each strap, the load sagged
    to the bottom and a little lopsided - not a rounded pillow (round 2: softbox + puff + subdivision).
      size (w, d, h) metres; flap = fraction of the height the flap covers (0 = none); straps 0 / 1 / 2;
      sag = how much thicker the bottom is than the top; puff = bulge of the front between the straps.
    Local frame of people_gear._pouch: back on y = 0, front toward -Y, centred in x, top at z = 0.
    Returns [(P, F, role)] with role 'body' | 'flap' | 'strap' | 'buckle' (callers give straps the web material)."""
    import random as _r
    rng = rng or _r.Random(0)
    w, d, h = size
    cuts = {'hero': 6, 'mid': 4, 'crowd': 1}.get(lod, 4)
    P, F = gridbox(cuts)
    face_front = P[:, 1] < -0.999
    # superquadric: flat faces, tight rounded edges
    n = 9.0
    q = P / (np.abs(P) ** n).sum(1, keepdims=True) ** (1.0 / n)
    x, y, z = q[:, 0], q[:, 1], q[:, 2]
    zn = (z + 1) / 2                                   # 0 bottom .. 1 top
    lean = rng.uniform(-0.06, 0.06)                    # lopsided load
    ph = rng.uniform(0, 6.3)
    xs = [] if not straps else ([0.0] if straps == 1 else [-0.27 * w, 0.27 * w])

    def front(xm, zn_):
        """extra bulge (m, toward -Y) of the front face at x (m), height fraction zn_"""
        xn = np.clip(2 * xm / w, -1, 1)
        b = puff * (1 - xn ** 4) * (1 - (2 * zn_ - 1) ** 4) * (0.75 + 0.5 * (1 - zn_) + lean * xn * 4)
        b = b + 0.0025 * np.sin(xm * 55 + zn_ * 9 + ph) * (1 - xn ** 2) * (1 - (2 * zn_ - 1) ** 2)     # buckles
        for x0 in xs:
            b = b - groove * np.exp(-((xm - x0) / 0.016) ** 2) * (1 - (2 * zn_ - 1) ** 6)
        return b

    thick = 1.0 + sag * (0.5 - zn) * 2.0               # bottom thicker, top thinner
    X = x * w / 2
    Y = (y - 1) / 2 * d * thick                        # back flat on y = 0, front at -d * thick
    Z = z * h / 2 - sag * 0.10 * h * (1 - x ** 2) * (1 - y ** 2) * (z < -0.9)          # the bottom droops
    Y = np.where(face_front, Y - front(X, zn), Y)
    body = np.stack([X, Y, Z - h / 2], 1)
    parts = [(body, F, 'body')]
    if lod == 'crowd':
        if flap:        # the flap edge as a low ridge keeps the silhouette cue
            Pf, Ff = softbox((w * 1.03, 0.008, 0.012), 0.002, 1)
            parts.append((Pf + [0, -d * (1.0 + sag * (flap - 0.5) * 2.0) - 0.004, -h * flap], Ff, 'flap'))
        return parts

    def yf(xm, zm):
        zn_ = np.clip(1 + zm / h, 0, 1)
        return -d * (1.0 + sag * (0.5 - zn_) * 2.0) - front(xm, zn_)

    def sheet(x0, x1, z0, z1, off, nx, nz, thk, top=True):
        """A cloth sheet lying on the front of the bag from z0 (lower edge) up to z1, wrapped over the top edge to
        the back when top=True; outer surface `off` outside the bag."""
        us = np.linspace(x0, x1, nx)
        rows = []
        for zz in np.linspace(z0, min(z1, -0.012), nz):
            rows.append(np.stack([us, yf(us, np.full(nx, zz)) - off, np.full(nx, zz)], 1))
        if top:
            ytop = yf(us, np.full(nx, -0.012))
            rows.append(np.stack([us, ytop * 0.93 - off * 0.5, np.full(nx, 0.004 + off * 0.5)], 1))
            rows.append(np.stack([us, ytop * 0.45, np.full(nx, 0.008 + off)], 1))
            rows.append(np.stack([us, np.full(nx, -0.004), np.full(nx, 0.004 + off)], 1))
        R = np.array(rows)
        nr_, nc = R.shape[:2]
        Pout = R.reshape(-1, 3)
        Pin = Pout.copy(); Pin[:, 1] += thk; Pin[:, 2] -= thk * 0.3
        Ps = np.vstack([Pout, Pin])
        Fs = []
        N0 = nr_ * nc
        for i in range(nr_ - 1):
            for j in range(nc - 1):
                a, b, c, e = i * nc + j, i * nc + j + 1, (i + 1) * nc + j + 1, (i + 1) * nc + j
                Fs.append([a, b, c, e])
        for j in range(nc - 1):                         # lower edge
            Fs.append([j, j + 1, N0 + j + 1, N0 + j])
        for i in range(nr_ - 1):                        # side edges
            a, e = i * nc, (i + 1) * nc
            Fs.append([a, N0 + a, N0 + e, e])
            a, e = i * nc + nc - 1, (i + 1) * nc + nc - 1
            Fs.append([a, e, N0 + e, N0 + a])
        return Ps, Fs

    if flap:
        zf = -h * flap
        nx = 9 if lod == 'hero' else 7
        Pf, Ff = sheet(-w * 0.515, w * 0.515, zf, 0.0, 0.004, nx, 5, 0.004)
        # the flap's lower edge: cut in a shallow curve, lifted a little off the bag (a shadow line under it)
        lowrow = np.abs(Pf[:, 2] - zf) < 1e-6
        Pf[lowrow, 2] -= flap_drop + 0.012 * (1 - (2 * Pf[lowrow, 0] / w) ** 2)
        Pf[lowrow, 1] -= 0.003
        parts.append((Pf, Ff, 'flap'))
    for x0 in xs:
        z_end = -h * min(0.92, (flap or 0.3) + 0.30)
        Ps, Fs = sheet(x0 - 0.011, x0 + 0.011, z_end, 0.0, 0.0065 if flap else 0.003, 2, 7, 0.002)
        parts.append((Ps, Fs, 'strap'))
        if buckle:
            zb_ = -h * ((flap or 0.3) + 0.10)
            Pb, Fb = softbox((0.03, 0.006, 0.024), 0.0015, 1)
            parts.append((Pb + [x0, float(yf(np.array([x0]), np.array([zb_]))[0]) - 0.008, zb_], Fb, 'buckle'))
    return parts


def roll(r, length, seg=10, rng=None, straps=(-0.3, 0.3)):
    """A rolled raincoat / blanket strapped down: a slightly flattened roll, pinched where the straps hold it, the
    ends loose and uneven (not a machined cylinder).  Axis along X, centred."""
    import random as _r
    rng = rng or _r.Random(0)
    xs = np.linspace(-length / 2, length / 2, 13)
    rings = []
    ph = rng.uniform(0, 6.3)
    for i, xv in enumerate(xs):
        t = xv / (length / 2)
        rr = r * (1.0 - 0.10 * sum(math.exp(-((t - s0) / 0.07) ** 2) for s0 in straps))
        rr *= 1.0 - 0.35 * max(0.0, abs(t) - 0.9) / 0.1              # ends taper a little
        rr *= 1.0 + 0.05 * math.sin(7 * t + ph)
        a = np.linspace(0, 2 * math.pi, seg, endpoint=False)
        # spiral lap: one edge of the roll stands out
        lap = 1.0 + 0.10 * np.exp(-((a - 1.2) % (2 * math.pi)) / 0.5)
        rings.append(np.stack([np.full(seg, xv), np.cos(a) * rr * lap, np.sin(a) * rr * 0.86 * lap +
                               0.006 * math.sin(3 * t + ph)], 1))
    P, F = loft_rings(rings, True, cap0=True, cap1=True)
    return P, F



def cyl(r, h, seg=16, r2=None, caps=True, axis='Z'):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bm.verts.index_update()
    P, F = _bm_arrays(bm)
    if axis == 'X':
        P = P[:, [2, 1, 0]] * [1, 1, 1]; F = [f[::-1] for f in F]
    elif axis == 'Y':
        P = P[:, [0, 2, 1]]; F = [f[::-1] for f in F]
    return P, F


def sphere(r, seg=16, rings=8, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bm.verts.index_update()
    P, F = _bm_arrays(bm)
    return P * np.array(scale), F


def torus(R, r, seg=24, rseg=8):
    P, F = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            P.append([(R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)])
    for i in range(seg):
        for j in range(rseg):
            i2, j2 = (i + 1) % seg, (j + 1) % rseg
            F.append([i * rseg + j, i2 * rseg + j, i2 * rseg + j2, i * rseg + j2])
    return np.array(P), F


def extrude_profile(pts, width, bevel=0.0):
    """2D profile in the XZ plane (list of (x, z)), extruded symmetrically along Y by `width`.
    Returns closed solid (side faces as one n-gon each)."""
    pts = np.asarray(pts, dtype=float)
    n = len(pts)
    P = np.array([[x, -width / 2, z] for x, z in pts] + [[x, width / 2, z] for x, z in pts])
    F = [list(range(n))[::-1], list(range(n, 2 * n))]
    for i in range(n):
        i2 = (i + 1) % n
        F.append([i, i2, n + i2, n + i])
    if bevel > 0:
        P, F = bevel_mesh(P, F, bevel)
    return P, F


def bevel_mesh(P, F, r, seg=1):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in P]
    for f in F:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    bm.verts.index_update()
    return _bm_arrays(bm)


def loft_rings(rings, closed=True, cap0=False, cap1=False):
    """rings: list of (m,3) arrays with the same m -> P, F (quads), optional caps."""
    m = len(rings[0])
    P = np.vstack(rings)
    F = []
    for i in range(len(rings) - 1):
        for j in range(m if closed else m - 1):
            j2 = (j + 1) % m
            F.append([i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j])
    if cap0:
        F.append(list(range(m))[::-1])
    if cap1:
        b = (len(rings) - 1) * m
        F.append(list(range(b, b + m)))
    return P, F


def tube_along(path, r, seg=8, caps=True):
    """Round tube along a polyline (cords, wires, antennas, rolled straps)."""
    path = np.asarray(path, dtype=float)
    rings = []
    prev = None
    for i in range(len(path)):
        t = path[min(len(path) - 1, i + 1)] - path[max(0, i - 1)]
        t /= max(1e-9, np.linalg.norm(t))
        ref = prev if prev is not None else (np.array([0, 0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0, 0]))
        a = ref - t * ref.dot(t); a /= max(1e-9, np.linalg.norm(a)); prev = a
        b = np.cross(t, a)
        rr = r[i] if hasattr(r, '__len__') else r
        rings.append(np.array([path[i] + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * rr
                               for k in range(seg)]))
    return loft_rings(rings, True, caps, caps)


def xform(P, M):
    """Apply a 4x4 (mathutils Matrix or ndarray) to points."""
    M = np.array(M)
    return P @ M[:3, :3].T + M[:3, 3]


def frame_matrix(origin, x=None, y=None, z=None):
    """Matrix from an origin and two of the axes (the third is completed, right-handed)."""
    if x is not None and z is not None:
        x = np.asarray(x, float); z = np.asarray(z, float)
        z = z / np.linalg.norm(z); x = x - z * x.dot(z); x /= np.linalg.norm(x); y = np.cross(z, x)
    elif y is not None and z is not None:
        y = np.asarray(y, float); z = np.asarray(z, float)
        z = z / np.linalg.norm(z); y = y - z * y.dot(z); y /= np.linalg.norm(y); x = np.cross(y, z)
    elif x is not None and y is not None:
        x = np.asarray(x, float); y = np.asarray(y, float)
        x = x / np.linalg.norm(x); y = y - x * y.dot(x); y /= np.linalg.norm(y); z = np.cross(x, y)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, y, z, origin
    return M


class Kit:
    """Accumulate parts; build() -> one skinned mesh object (or rigid if no weights)."""

    def __init__(self, ctx, name):
        self.ctx = ctx
        self.name = name
        self.parts = []          # (P, F, mat, W(n,nb) or None)
        self.mats = []
        self.nb = len(pb.weight_matrix()[1])

    def _mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, P, F, mat, anchor=None, bone=None, W=None, k=6):
        P = np.asarray(P, dtype=float)
        if W is None:
            if bone is not None:
                W = np.zeros((len(P), self.nb), dtype=np.float32)
                W[:, pb.weight_matrix()[1].index(pb.P + bone)] = 1.0
            elif anchor is not None:
                w = self.ctx.weights_at(np.array([anchor]), k=k)[0]
                # rigid kit hung on the belt / torso rides the pelvis and spine, never the thighs (otherwise canteens,
                # e-tools and packs swing off the body when the hip flexes); items on the legs keep leg weights
                hz = float(self.ctx.J[pb.P + 'Hips'][0][2]) if hasattr(self.ctx, 'J') else 0.9
                if anchor[2] > hz - 0.07:
                    names = pb.weight_matrix()[1]
                    legs = [j for j, n in enumerate(names) if any(x in n for x in ('UpLeg', 'Leg', 'Foot', 'Toe'))]
                    lw = float(w[legs].sum())
                    w = w.copy(); w[legs] = 0.0
                    w[names.index(pb.P + 'Hips')] += lw
                    w /= max(1e-6, w.sum())
                W = np.tile(w, (len(P), 1))
            else:
                W = self.ctx.weights_at(P, 4)
        self.parts.append((P, [list(f) for f in F], self._mi(mat), W))
        return len(self.parts) - 1

    def build(self, coll, smooth=True, subsurf=0):
        if not self.parts:
            return None
        Ps, Fs, Ms, Ws = [], [], [], []
        off = 0
        for P, F, mi, W, *_ in self.parts:
            Ps.append(P)
            for f in F:
                Fs.append([i + off for i in f]); Ms.append(mi)
            Ws.append(W)
            off += len(P)
        P = np.vstack(Ps)
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(P.tolist(), [], Fs)
        me.polygons.foreach_set('material_index', np.array(Ms, dtype=np.int32))
        me.polygons.foreach_set('use_smooth', np.full(len(Fs), smooth, dtype=bool))
        me.validate(clean_customdata=False)
        me.update()
        try:
            me.set_sharp_from_angle(angle=math.radians(50))
        except Exception:
            pass
        ob = bpy.data.objects.new(self.name, me)
        coll.objects.link(ob)
        ob.add_rest_position_attribute = True
        for mname in self.mats:
            if isinstance(mname, str):
                me.materials.append(pm.surface(mname) if mname in pm.SURF else bpy.data.materials[mname])
            else:
                me.materials.append(mname)
        if len(me.vertices) == len(P):
            pc.set_weights(ob, np.vstack(Ws))
        if subsurf and self.ctx.lod == 'hero':
            sd = ob.modifiers.new('Subdivision', 'SUBSURF'); sd.levels = 0; sd.render_levels = subsurf
        return ob
