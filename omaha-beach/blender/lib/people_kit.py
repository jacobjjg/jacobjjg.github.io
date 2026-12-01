"""people_kit.py - geometry primitives and the Kit accumulator used by people_gear / people_weapons.

A Kit collects many small parts (each: vertices, faces, material name, and either an anchor point whose skin weights
it borrows, a fixed bone, or explicit per-vertex weights) and builds ONE mesh object with material slots - so a
soldier's web gear is one skinned object, not fifty.  Parts are written in character space (metres, -Y forward).
Primitives return (P (n,3) float array, F list of index lists).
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
