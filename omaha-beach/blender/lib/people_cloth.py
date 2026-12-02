"""people_cloth.py - garments for people.py, generated from the morphed MakeHuman body (no external garment assets).

README
  Two garment builders, both producing meshes in CHARACTER space that carry the mixamo vertex groups, so an Armature
  modifier deforms them with the body (no poke-through: the body faces under a garment are deleted, see covered()):
    body_patch()  garments cut from the body surface itself (jackets, tunics, trousers, vests): select body faces by
                  region, snap the cut edges onto planes (clean hems), push out along the normals by an 'ease' profile,
                  Laplacian-smooth with a stay-outside-the-body constraint (cloth bridges hollows and loses anatomy),
                  then (hero) subdivide and displace FOLDS from procedural wave fields aligned to the limbs, add
                  hem bands, solidify for real thickness.  Weights = the body's own weights of the source vertices.
    loft()        tubes along a bone axis fitted to body slices (leggings, boot shafts, shoes, belts): clean topology,
                  weights copied from the nearest body vertices (inverse-distance, k = 4).
  Strap helpers (strap()) lay webbing along a polyline projected onto an underlying surface (suspenders, slings,
  Y-straps).  attach_weights() gives rigid kit the blended weights of one anchor point (pouches move with the skin).
  LOD: ctx.lod in ('hero', 'mid', 'crowd'): hero = 1 extra subdivision before folds + render subsurf + 3 mm solidify;
  mid = folds on the base resolution + solidify; crowd = base resolution, no folds, no solidify.

  Round 2b (reference-driven: refs spr010 / spr016 show jackets bagging over the belt, deep folds at elbow, knee and
  crotch, trousers bloused over the leggings - ours were smooth tubes with 2-8 mm ripples):
    EASE_EXTRA   metres added to the ease of every body_patch garment where it is loose (about 6 cm more
                 circumference), so there is cloth to fold;
    DRAPE        gain of drape(): a second, LARGE fold layer (1-2.5 cm ridges) added by finish_garment to jackets
                 (recognised by their 'f_au' attribute) and trousers ('f_lu'): compression rings at the elbow and
                 the knee, diagonal drag folds on upper arm and thigh, the sleeve bagging above the cuff, the
                 jacket bloused over the belt in vertical pleats, the trousers bloused over the legging top.
                 Ridges only push OUTWARD (crease_field >= 0), so nothing sinks into the body;
    MID_SUBDIV   mid LOD garments get this many subdivisions before the folds (1: a 2 cm mesh cannot hold a crease);
    CROWD_DRAPE  gain of the same layer on the crowd LOD (base resolution; the broad folds survive the decimation).
  Set DRAPE = 0, EASE_EXTRA = 0, MID_SUBDIV = 0, CROWD_DRAPE = 0 for the round-2 garments.
"""
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix, kdtree
from mathutils.bvhtree import BVHTree
import people_body as pb

P_ = pb.P
EASE_EXTRA = 0.009
DRAPE = 1.0
MID_SUBDIV = 1
CROWD_DRAPE = 0.8


def _ss(a, b, t):
    t = np.clip((t - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def vnormals(V, F):
    n = np.zeros_like(V)
    fn = np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]])
    for k in range(4):
        np.add.at(n, F[:, k], fn)
    l = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(l, 1e-12)


class Ctx:
    """What garment builders need to know about one morphed body (all in character space, metres)."""

    def __init__(self, V, lod='hero', rng=None):
        B = pb.base_mesh()
        self.V = V
        self.lod = lod
        self.rng = rng or random.Random(0)
        self.nbody = len(B['vg']['body'])
        fb = [i for i, g in enumerate(B['fg']) if g == 'body']
        self.F = np.array([B['f'][i] for i in fb], dtype=np.int64)
        self.FT = np.array([B['ft'][i] for i in fb], dtype=np.int64)
        self.VT = B['vt']
        self.W, self.names = pb.weight_matrix()
        self.bi = {n: i for i, n in enumerate(self.names)}
        self.J = {k: (np.array(h), np.array(t)) for k, (h, t) in pb.joints(V).items()}
        self.N = vnormals(V, self.F)
        self.bvh = BVHTree.FromPolygons(V[:self.nbody].tolist(), self.F.tolist())
        self.kd = kdtree.KDTree(self.nbody)
        for i in range(self.nbody):
            self.kd.insert(V[i], i)
        self.kd.balance()
        Vb = V
        self.arm = {s: self.wsum([f'{side}Arm', f'{side}ForeArm'], prefix_like=f'{side}Hand')
                    for s, side in (('L', 'Left'), ('R', 'Right'))}
        self.hand = {s: self.wsum([], prefix_like=f'{side}Hand') for s, side in (('L', 'Left'), ('R', 'Right'))}
        self.leg = {s: self.wsum([f'{side}UpLeg', f'{side}Leg', f'{side}Foot', f'{side}ToeBase'])
                    for s, side in (('L', 'Left'), ('R', 'Right'))}
        self.foot = {s: self.wsum([f'{side}Foot', f'{side}ToeBase']) for s, side in (('L', 'Left'), ('R', 'Right'))}
        self.headw = self.wsum(['Neck', 'Head'])
        self.armw = self.arm['L'] + self.arm['R']
        self.legw = self.leg['L'] + self.leg['R']
        self.side = np.where(Vb[:, 0] >= 0, 'L', 'R')       # +X is the character's left (faces -Y)
        z = Vb[:, 2]
        self.z = z
        self.crotch_z = float(self.J[P_ + 'LeftUpLeg'][0][2]) - 0.075
        self.waist_z = float(self.J[P_ + 'Spine'][0][2]) + 0.03
        self.ankle_z = float(self.J[P_ + 'LeftFoot'][0][2])
        self.neck0 = self.J[P_ + 'Neck'][0]
        self.height = float(z[:self.nbody].max())

    def wsum(self, bones, prefix_like=None):
        cols = {self.bi[P_ + b] for b in bones if P_ + b in self.bi}
        if prefix_like:
            cols |= {i for n, i in self.bi.items() if n.startswith(P_ + prefix_like)}
        return self.W[:, sorted(cols)].sum(1)

    def bone(self, name):
        h, t = self.J[P_ + name]
        return h, t

    def s(self, name, P):
        h, t = self.bone(name)
        d = t - h
        return (P - h) @ d / d.dot(d)

    def sided(self, fn, P=None):
        """Evaluate fn(side_letter, side_name) for both sides, choose by the vertex's side."""
        P = self.V if P is None else P
        L = fn('L', 'Left')
        R = fn('R', 'Right')
        return np.where(P[:, 0] >= 0, L, R)

    def arm_u(self, P=None):
        """Arm chain parameter: 0 shoulder joint, 1 elbow, 2 wrist (per side)."""
        P = self.V if P is None else P

        def f(s, side):
            ua = self.s(f'{side}Arm', P)
            fa = self.s(f'{side}ForeArm', P)
            return np.where(fa > 0, 1 + fa, np.clip(ua, -1, 1))
        return self.sided(f, P)

    def leg_u(self, P=None):
        """Leg chain parameter: 0 hip joint, 1 knee, 2 ankle."""
        P = self.V if P is None else P

        def f(s, side):
            ul = self.s(f'{side}UpLeg', P)
            lg = self.s(f'{side}Leg', P)
            return np.where(lg > 0, 1 + lg, ul)
        return self.sided(f, P)

    def nearest_body(self, p):
        loc, nrm, idx, d = self.bvh.find_nearest(Vector(p))
        return np.array(loc), np.array(nrm)

    def weights_at(self, P, k=4, mask=None):
        """IDW blend of the weights of the k nearest body vertices for each point."""
        out = np.zeros((len(P), self.W.shape[1]), dtype=np.float32)
        for i, p in enumerate(P):
            hits = self.kd.find_n(Vector(p), k + (8 if mask is not None else 0))
            if mask is not None:
                hits = [h for h in hits if mask[h[1]]][:k] or hits[:k]
            ws = np.array([1.0 / max(h[2], 1e-4) ** 2 for h in hits])
            idx = [h[1] for h in hits]
            out[i] = (self.W[idx] * ws[:, None]).sum(0) / ws.sum()
        return out


# ------------------------------------------------------------------ mesh helpers
def edges_of(F):
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]])
    E.sort(1)
    return E


def neighbours(F, n):
    E = np.unique(edges_of(F), axis=0)
    return E


def boundary(F):
    E = edges_of(F)
    u, c = np.unique(E, axis=0, return_counts=True)
    return u[c == 1]


def laplace(P, E, fixed=None, lam=0.5, it=1, bnd_E=None, bnd_mask=None):
    for _ in range(it):
        acc = np.zeros_like(P)
        deg = np.zeros(len(P))
        np.add.at(acc, E[:, 0], P[E[:, 1]]); np.add.at(acc, E[:, 1], P[E[:, 0]])
        np.add.at(deg, E[:, 0], 1); np.add.at(deg, E[:, 1], 1)
        if bnd_E is not None and len(bnd_E):
            # boundary vertices only listen to boundary neighbours (keeps hems straight and in place)
            acc[bnd_mask] = 0; deg[bnd_mask] = 0
            np.add.at(acc, bnd_E[:, 0], P[bnd_E[:, 1]]); np.add.at(acc, bnd_E[:, 1], P[bnd_E[:, 0]])
            np.add.at(deg, bnd_E[:, 0], 1); np.add.at(deg, bnd_E[:, 1], 1)
        avg = acc / np.maximum(deg, 1)[:, None]
        d = (avg - P) * lam
        if fixed is not None:
            d[fixed] = 0
        P = P + d
    return P


def make_mesh(name, P, F, coll, W=None, uv=None, mat_idx=None, smooth=True, attrs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    if uv is not None:
        l = me.uv_layers.new(name='UVMap')
        l.data.foreach_set('uv', uv.reshape(-1).astype(np.float32))
    if mat_idx is not None:
        me.polygons.foreach_set('material_index', np.asarray(mat_idx, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(F), smooth, dtype=bool))
    for k, a in (attrs or {}).items():
        at = me.attributes.new(k, 'FLOAT', 'POINT')
        at.data.foreach_set('value', np.asarray(a, dtype=np.float32))
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.add_rest_position_attribute = True
    if W is not None:
        set_weights(ob, W)
    return ob


def set_weights(ob, W, names=None):
    names = names or pb.weight_matrix()[1]
    for j, n in enumerate(names):
        col = W[:, j]
        nz = np.nonzero(col > 2e-3)[0]
        if not len(nz):
            continue
        g = ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n)
        # batch equal weights is rare; add one by one
        for vi in nz.tolist():
            g.add([vi], float(col[vi]), 'REPLACE')


def get_weights(ob):
    names = pb.weight_matrix()[1]
    gi = {g.index: names.index(g.name) for g in ob.vertex_groups if g.name in names}
    W = np.zeros((len(ob.data.vertices), len(names)), dtype=np.float32)
    for v in ob.data.vertices:
        for g in v.groups:
            j = gi.get(g.group)
            if j is not None:
                W[v.index, j] = g.weight
    return W


def read_attr(me, name):
    a = me.attributes.get(name)
    arr = np.zeros(len(me.vertices), dtype=np.float32)
    if a is not None:
        a.data.foreach_get('value', arr)
    return arr


def mesh_arrays(me):
    P = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', P)
    N = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('normal', N)
    return P.reshape(-1, 3), N.reshape(-1, 3)


def apply_subsurf(ob, levels=1):
    m = ob.modifiers.new('tmp_sub', 'SUBSURF')
    m.levels = levels; m.render_levels = levels
    m.uv_smooth = 'PRESERVE_BOUNDARIES'
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.remove(m)
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    return ob


# ------------------------------------------------------------------ body-derived garments
def body_patch(ctx, name, sel, cuts, ease, coll, smooth_it=12, min_frac=0.55, fields=None, src_extra=None):
    """Cut a garment from the body surface.
    sel   bool over base vertices (only body vertices are considered)
    cuts  list of (origin, normal) planes; boundary vertices snap onto the nearest one (normal points to the cut-away side)
    ease  per-base-vertex offset (m) along the normal
    fields dict name -> per-base-vertex float array stored as POINT attributes (interpolated by subdivision)."""
    nb = ctx.nbody
    s = np.zeros(len(ctx.V), dtype=bool)
    s[:nb] = sel[:nb]
    F = ctx.F[s[ctx.F].all(1)]
    FT = ctx.FT[s[ctx.F].all(1)]
    used = np.unique(F)
    remap = np.full(len(ctx.V), -1); remap[used] = np.arange(len(used))
    Fl = remap[F]
    P = ctx.V[used].copy()
    N = ctx.N[used].copy()
    BE = boundary(Fl)
    bmask = np.zeros(len(P), dtype=bool); bmask[BE.ravel()] = True
    # snap boundary vertices onto the nearest cut plane, then back onto the body surface
    for i in np.nonzero(bmask)[0]:
        p = P[i]
        best = None
        for o, n in cuts:
            d = float(np.dot(p - o, n))
            if best is None or abs(d) < abs(best[0]):
                best = (d, n)
        if best is not None and abs(best[0]) < 0.06:
            for _ in range(2):
                d = float(np.dot(p - [c for c in cuts if c[1] is best[1]][0][0], best[1]))
                p = p - best[1] * d
                loc, nrm = ctx.nearest_body(p)
                p = loc
            P[i] = p
            N[i] = nrm
    e = ease[used]
    if EASE_EXTRA:
        e = e + EASE_EXTRA * _ss(0.008, 0.016, e)       # loose parts only: tucked hems and cuffs stay tight
    Q = P + N * e[:, None]
    E = np.unique(edges_of(Fl), axis=0)
    mn = e * min_frac
    for it in range(smooth_it):
        Q = laplace(Q, E, lam=0.5, it=1, bnd_E=BE, bnd_mask=bmask)
        for i in range(len(Q)):
            loc, nrm = ctx.nearest_body(Q[i])
            d = float(np.dot(Q[i] - loc, nrm))
            if d < mn[i]:
                Q[i] = Q[i] + nrm * (mn[i] - d)
    uv = ctx.VT[FT.ravel()] if (FT >= 0).all() else None
    attrs = {k: v[used] for k, v in (fields or {}).items()}
    ob = make_mesh(name, Q, Fl, coll, W=ctx.W[used], uv=uv, attrs=attrs)
    ob['pe_src'] = 'body_patch'
    return ob, used


def covered(ctx, sel, shrink=2):
    """Body vertices safely inside a garment selection (shrunk by `shrink` edge rings)."""
    s = sel[:ctx.nbody].copy()
    E = np.unique(edges_of(ctx.F), axis=0)
    for _ in range(shrink):
        bad = np.zeros_like(s)
        np.logical_or.at(bad, E[:, 0], ~s[E[:, 1]]); np.logical_or.at(bad, E[:, 1], ~s[E[:, 0]])
        s = s & ~bad
    out = np.zeros(len(ctx.V), dtype=bool); out[:ctx.nbody] = s
    return out


# ------------------------------------------------------------------ folds
def wave_field(P, dirs, lams, phases, sharp=0.75):
    f = np.zeros(len(P))
    for d, l, ph in zip(dirs, lams, phases):
        x = np.sin(2 * np.pi * (P @ d) / l + ph)
        f += np.sign(x) * np.abs(x) ** sharp
    return f / max(1, len(dirs)) ** 0.5


def rand_dirs(rng, axis, n, tilt):
    axis = np.asarray(axis, dtype=float); axis = axis / np.linalg.norm(axis)
    a = np.cross(axis, [0.31, 0.47, 0.83]); a /= np.linalg.norm(a)
    b = np.cross(axis, a)
    out = []
    for _ in range(n):
        t = rng.uniform(-tilt, tilt); ph = rng.uniform(0, 2 * np.pi)
        d = axis * math.cos(t) + (a * math.cos(ph) + b * math.sin(ph)) * math.sin(t)
        out.append(d / np.linalg.norm(d))
    return out


def ring_folds(P, rng, axis, lam=(0.035, 0.07), n=4, tilt=0.5):
    """Compression folds: rings around a limb (waves along its axis), tilted into diagonals."""
    return wave_field(P, rand_dirs(rng, axis, n, tilt), [rng.uniform(*lam) for _ in range(n)],
                      [rng.uniform(0, 6.3) for _ in range(n)])


def hang_folds(P, rng, axis, lam=(0.05, 0.11), n=4, tilt=0.35):
    """Gravity / drape folds running along the axis (waves around it)."""
    axis = np.asarray(axis, dtype=float); axis /= np.linalg.norm(axis)
    a = np.cross(axis, [0.31, 0.47, 0.83]); a /= np.linalg.norm(a)
    b = np.cross(axis, a)
    dirs = []
    for _ in range(n):
        ph = rng.uniform(0, 2 * np.pi); t = rng.uniform(-tilt, tilt)
        d = (a * math.cos(ph) + b * math.sin(ph)) * math.cos(t) + axis * math.sin(t)
        dirs.append(d / np.linalg.norm(d))
    return wave_field(P, dirs, [rng.uniform(*lam) for _ in range(n)], [rng.uniform(0, 6.3) for _ in range(n)])


def _lowfreq(P, rng, lam=(0.18, 0.40), n=3):
    """Smooth pseudo-noise in about -1..1 (a few long sine waves in random directions)."""
    f = np.zeros(len(P))
    for _ in range(n):
        d = np.array([rng.gauss(0, 1) for _ in range(3)]); d /= max(1e-9, np.linalg.norm(d))
        f += np.sin(2 * np.pi * (P @ d) / rng.uniform(*lam) + rng.uniform(0, 6.3))
    return f / n ** 0.5 * 0.8


def crease_field(P, rng, axis, lam=(0.05, 0.09), n=3, tilt=0.5, around=False, sharp=1.5, patch=0.25):
    """Cloth creases: sharp-crested ridges (>= 0, crest about 1) with wide flat valleys, wandering (the phase is
    warped by low-frequency noise) and present only in patches - unlike wave_field they do not read as corrugated
    iron when the amplitude is centimetres.  around=False: rings round `axis` (compression folds, tilted into
    diagonals by `tilt`); around=True: ridges running ALONG the axis (pleats, hanging folds)."""
    axis = np.asarray(axis, dtype=float); axis = axis / np.linalg.norm(axis)
    if around:
        a = np.cross(axis, [0.31, 0.47, 0.83]); a /= np.linalg.norm(a)
        b = np.cross(axis, a)
        dirs = []
        for _ in range(n):
            ph = rng.uniform(0, 2 * np.pi); t = rng.uniform(-tilt, tilt)
            d = (a * math.cos(ph) + b * math.sin(ph)) * math.cos(t) + axis * math.sin(t)
            dirs.append(d / np.linalg.norm(d))
    else:
        dirs = rand_dirs(rng, axis, n, tilt)
    f = np.zeros(len(P))
    for d in dirs:
        l = rng.uniform(*lam)
        x = np.pi * (P @ d) / l + _lowfreq(P, rng) * 1.3 + rng.uniform(0, 6.3)
        ridge = (1.0 - np.abs(np.sin(x))) ** sharp
        f += ridge * _ss(-patch, 0.75 - patch, _lowfreq(P, rng, (0.12, 0.3)))
    return f / max(1, n) ** 0.5


def _bump(x, c, w):
    return np.exp(-0.5 * ((x - c) / w) ** 2)


def drape(ctx, me, P, rng):
    """The large fold layer of round 2b (module README): outward displacement in metres per vertex for a jacket
    (has 'f_au') or trousers ('f_lu'); zeros for anything else.  Amplitudes are ours, judged beside refs spr010 /
    spr016 (elbow and knee rings 1.5-2 cm, blouse over the belt 2 cm, trousers over the leggings 2.5 cm)."""
    d = np.zeros(len(P))
    names = {a.name for a in me.attributes}
    un = lambda v: np.asarray(v, dtype=float) / np.linalg.norm(v)
    if 'f_au' in names:
        au = read_attr(me, 'f_au'); arm = np.clip(read_attr(me, 'f_arm'), 0, 1); zz = read_attr(me, 'f_z')
        zb = float(ctx.bone('Spine')[0][2]) + 0.01
        for side in ('Left', 'Right'):
            m = (P[:, 0] >= 0) if side == 'Left' else (P[:, 0] < 0)
            h1, t1 = ctx.bone(f'{side}Arm'); h2, t2 = ctx.bone(f'{side}ForeArm')
            ua, fa = un(t1 - h1), un(t2 - h2)
            el = crease_field(P, rng, un(ua + fa), (0.034, 0.055), 3, 0.75, patch=0.45)
            up = crease_field(P, rng, ua, (0.06, 0.10), 3, 0.9)
            lo = crease_field(P, rng, fa, (0.04, 0.07), 3, 0.65, patch=0.35)
            a_el = 0.017 * _bump(au, 1.0, 0.24)
            a_up = 0.010 * _ss(0.12, 0.38, au) * (1 - _ss(0.75, 0.98, au))
            a_lo = 0.012 * _ss(1.15, 1.5, au) * (1 - _ss(1.83, 1.91, au))
            bag = 0.007 * _bump(au, 1.62, 0.17)                        # the sleeve bags above the knitted cuff
            cap = 0.006 * _bump(au, 0.12, 0.14)                        # sleeve head
            d += m * arm * (el * a_el + up * a_up + lo * a_lo + bag + cap)
        tors = 1 - arm
        pleat = crease_field(P, rng, [0, 0, 1], (0.045, 0.085), 3, 0.3, around=True, patch=0.4)
        d += tors * _bump(zz, zb + 0.055, 0.045) * (0.007 + 0.016 * pleat)        # bloused over the belt
        d += tors * _ss(zb - 0.025, zb - 0.11, zz) * (0.003 + 0.012 * pleat)       # the skirt flares in pleats
        d -= tors * _bump(zz, zb, 0.018) * min(0.006, EASE_EXTRA)                  # the belt cinches it
        drag = crease_field(P, rng, [0.55, 0.0, 0.83], (0.07, 0.12), 2, 0.6)
        drag2 = crease_field(P, rng, [-0.55, 0.0, 0.83], (0.07, 0.12), 2, 0.6)
        d += tors * _ss(zb + 0.11, zb + 0.20, zz) * (drag + drag2) * 0.006         # chest / shoulder-blade drag
        pit = _bump(arm, 0.5, 0.25)
        d += pit * crease_field(P, rng, [0.0, 0.0, 1.0], (0.04, 0.06), 2, 0.5) * 0.008
    elif 'f_lu' in names:
        lu = read_attr(me, 'f_lu')
        leg = lu >= 0
        tuck = float(lu.max()) - 0.12
        for side in ('Left', 'Right'):
            m = ((P[:, 0] >= 0) if side == 'Left' else (P[:, 0] < 0)) & leg
            h1, t1 = ctx.bone(f'{side}UpLeg'); h2, t2 = ctx.bone(f'{side}Leg')
            ul, lg = un(t1 - h1), un(t2 - h2)
            thigh = crease_field(P, rng, ul, (0.07, 0.12), 3, 0.9)
            knee = crease_field(P, rng, un(ul + lg), (0.036, 0.06), 3, 0.7, patch=0.45)
            shin = crease_field(P, rng, lg, (0.04, 0.07), 3, 0.55, patch=0.4)
            hang = crease_field(P, rng, ul, (0.06, 0.10), 2, 0.3, around=True)
            pleat = crease_field(P, rng, lg, (0.04, 0.07), 3, 0.3, around=True, patch=0.45)
            crotch = crease_field(P, rng, [0.9 if side == 'Left' else -0.9, 0.0, 0.45], (0.05, 0.08), 2, 0.4, patch=0.45)
            dd = 0.011 * _ss(0.10, 0.30, lu) * (1 - _ss(0.78, 0.95, lu)) * thigh
            dd += 0.017 * _bump(lu, 1.0, 0.15) * knee
            dd += 0.012 * _ss(1.08, 1.20, lu) * (1 - _ss(tuck - 0.04, tuck + 0.01, lu)) * shin
            dd += 0.006 * (lu < 1.0) * hang
            dd += _bump(lu, tuck - 0.075, 0.06) * (lu > 1.0) * (0.006 + 0.020 * pleat)      # bloused over the legging
            dd += 0.012 * _bump(lu, 0.10, 0.11) * crotch
            dd *= 1 - _ss(tuck - 0.005, tuck + 0.02, lu)                                    # tucked part stays tight
            d += m * dd
        seat = crease_field(P, rng, [0.0, 0.3, 0.95], (0.06, 0.10), 3, 0.7)
        d += (~leg) * seat * 0.007
    return d


def finish_garment(ctx, ob, fold_fn=None, thickness=0.003, hem=0.012, hem_bulge=0.0012, subdiv_render=1,
                   pre_subdiv=None, mats=None):
    """Subdivide (hero), displace folds, add hem bands, solidify + render subdivision modifiers, armature later."""
    lod = ctx.lod
    if pre_subdiv is None:
        pre_subdiv = 1 if lod == 'hero' else 0
        if lod == 'mid' and MID_SUBDIV and ob.get('pe_src') == 'body_patch' and DRAPE:
            pre_subdiv = MID_SUBDIV
    if pre_subdiv:
        apply_subsurf(ob, pre_subdiv)
    me = ob.data
    P, N = mesh_arrays(me)
    if fold_fn is not None and lod != 'crowd':
        amp = 1.0 if lod == 'hero' else 0.7
        d = fold_fn(P, N, me) * amp
        P = P + N * d[:, None]
    g = DRAPE if lod != 'crowd' else CROWD_DRAPE
    if g and ob.get('pe_src') == 'body_patch':
        # round 2b: the large folds (README).  Seeded from the garment's own geometry so a man is reproducible
        dr = random.Random(int(abs(float(P[:, 2].sum())) * 1e4) % (1 << 30) + len(P))
        d = drape(ctx, me, P, dr) * g
        if np.abs(d).max() > 0:
            P = P + N * d[:, None]
    # hem band: a slightly raised double-fabric band along every open edge, with a stitch groove
    if hem > 0 and lod != 'crowd':
        bm = bmesh.new(); bm.from_mesh(me)
        bv = [v.index for v in bm.verts if v.is_boundary]
        bm.free()
        if bv:
            kd = kdtree.KDTree(len(bv))
            for i in bv:
                kd.insert(P[i], i)
            kd.balance()
            db = np.array([kd.find(Vector(p))[2] for p in P])
            band = _ss(hem * 1.25, hem * 0.8, db) - 0.6 * _ss(hem * 0.12, 0.0, np.abs(db - hem * 1.1)) * (db < hem * 1.6)
            P = P + N * (band * hem_bulge)[:, None]
    me.vertices.foreach_set('co', P.ravel())
    me.update()
    if mats:
        for m in mats:
            me.materials.append(m)
    if thickness > 0 and lod != 'crowd':
        so = ob.modifiers.new('Solidify', 'SOLIDIFY')
        so.thickness = thickness; so.offset = -1.0; so.use_rim = True; so.use_even_offset = False; so.use_quality_normals = True
        so.material_offset_rim = 0
    if lod == 'hero' and subdiv_render:
        sd = ob.modifiers.new('Subdivision', 'SUBSURF')
        sd.levels = 0; sd.render_levels = subdiv_render
    return ob


# ------------------------------------------------------------------ lofts
def frame(axis):
    axis = np.asarray(axis, dtype=float); axis = axis / np.linalg.norm(axis)
    ref = np.array([0.0, -1.0, 0.0]) if abs(axis[1]) < 0.9 else np.array([0.0, 0.0, 1.0])
    a = ref - axis * ref.dot(axis); a /= np.linalg.norm(a)    # 'front'
    b = np.cross(axis, a)
    return axis, a, b


def body_radii(ctx, o, axis, s_vals, nseg, vmask, band=0.012):
    """Polar radii of the body around a bone axis at axial distances s_vals (m from o)."""
    ax, a, b = frame(axis)
    Vb = ctx.V[:ctx.nbody][vmask[:ctx.nbody]]
    rel = Vb - o
    t = rel @ ax
    x = rel @ a; y = rel @ b
    ang = np.arctan2(y, x)
    rad = np.hypot(x, y)
    R = np.zeros((len(s_vals), nseg))
    th = np.linspace(-np.pi, np.pi, nseg, endpoint=False)
    for i, sv in enumerate(s_vals):
        m = np.abs(t - sv) < band
        if m.sum() < 6:
            m = np.abs(t - sv) < band * 3
        for j, tj in enumerate(th):
            dang = np.abs((ang[m] - tj + np.pi) % (2 * np.pi) - np.pi)
            mm = dang < (2 * np.pi / nseg) * 1.2
            R[i, j] = rad[m][mm].max() if mm.any() else (rad[m].max() if m.any() else 0.04)
    return R, th, (ax, a, b)


def smooth_grid(R, it_s=3, it_t=2, wrap=True):
    for _ in range(it_t):
        R = (np.roll(R, 1, 1) + 2 * R + np.roll(R, -1, 1)) / 4
    for _ in range(it_s):
        R2 = R.copy()
        R2[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
        R = R2
    return R


def loft_mesh(centres, frames, R, th, cap0=False, cap1=False):
    """Grid of rings -> (P, F, uv). centres (n,3); frames list of (ax, a, b); R (n, m) radii; th angles."""
    n, m = R.shape
    P = []
    for i in range(n):
        ax, a, b = frames[i]
        for j in range(m):
            P.append(centres[i] + (a * math.cos(th[j]) + b * math.sin(th[j])) * R[i, j])
    P = np.array(P)
    F = []
    for i in range(n - 1):
        for j in range(m):
            j2 = (j + 1) % m
            F.append([i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j])
    F = np.array(F, dtype=np.int64)
    uv = []
    for f in F:
        for k in f:
            uv.append([(k % m) / m, (k // m) / max(1, n - 1)])
    return P, F, np.array(uv)


def cap_rings(P, F, m, which):
    """Close the first/last ring with a fan of quads/tris converging to its centre (one extra vertex)."""
    n = len(P) // m
    i0 = 0 if which == 0 else (n - 1) * m
    c = P[i0:i0 + m].mean(0)
    P = np.vstack([P, c])
    ci = len(P) - 1
    tris = []
    for j in range(m):
        j2 = (j + 1) % m
        tris.append([i0 + j, ci, ci, i0 + j2] if which == 0 else [i0 + j2, ci, ci, i0 + j])
    return P, np.vstack([F, np.array(tris)])


# ------------------------------------------------------------------ straps and rigid kit
def project_path(bvh, pts, offset, n=80):
    """Resample a polyline to n points and project each onto a surface (BVH) at `offset` outside it."""
    pts = [np.asarray(p, dtype=float) for p in pts]
    L = [0.0]
    for i in range(1, len(pts)):
        L.append(L[-1] + np.linalg.norm(pts[i] - pts[i - 1]))
    out, nrm = [], []
    for k in range(n):
        u = L[-1] * k / (n - 1)
        i = max(1, min(len(pts) - 1, int(np.searchsorted(L, u))))
        t = (u - L[i - 1]) / max(1e-9, L[i] - L[i - 1])
        p = pts[i - 1] * (1 - t) + pts[i] * t
        loc, nr, idx, d = bvh.find_nearest(Vector(p))
        if loc is None:
            out.append(p); nrm.append(np.array([0, -1, 0.0])); continue
        loc, nr = np.array(loc), np.array(nr)
        out.append(loc + nr * offset); nrm.append(nr)
    out = np.array(out)
    # relax the path a little so it does not follow every fold
    for _ in range(3):
        out[1:-1] = out[1:-1] * 0.5 + (out[:-2] + out[2:]) * 0.25
    return out, np.array(nrm)


def ribbon(path, normals, width, thick):
    """Flat strap along a path: box cross-section width x thick. Returns (P, F)."""
    n = len(path)
    P, F = [], []
    for i in range(n):
        t = path[min(n - 1, i + 1)] - path[max(0, i - 1)]
        t /= max(1e-9, np.linalg.norm(t))
        nr = normals[i] - t * normals[i].dot(t); nr /= max(1e-9, np.linalg.norm(nr))
        side = np.cross(t, nr)
        c = path[i]
        for sx, sz in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
            P.append(c + side * sx * width / 2 + nr * sz * thick)
    for i in range(n - 1):
        for k in range(4):
            k2 = (k + 1) % 4
            F.append([i * 4 + k, i * 4 + k2, (i + 1) * 4 + k2, (i + 1) * 4 + k])
    F.append([3, 2, 1, 0]); b = (n - 1) * 4; F.append([b, b + 1, b + 2, b + 3])
    return np.array(P), np.array(F)


def surface_bvh(objs, drop_arms=True):
    """BVH over the (rest) geometry of a few garment objects (modifiers ignored).  Faces of sleeves (attribute
    f_arm > 0.3) are left out so torso placement rays are not caught by the hanging arms."""
    P_all, F_all, off = [], [], 0
    for ob in objs:
        me = ob.data
        P = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', P)
        P_all.append(P.reshape(-1, 3))
        fa = read_attr(me, 'f_arm') if (drop_arms and me.attributes.get('f_arm')) else None
        for p in me.polygons:
            if fa is not None and fa[list(p.vertices)].mean() > 0.3:
                continue
            F_all.append([off + v for v in p.vertices])
        off += len(me.vertices)
    P = np.vstack(P_all)
    return BVHTree.FromPolygons(P.tolist(), F_all), P


def attach_weights(ctx, ob, anchor, k=6):
    """Give every vertex of a rigid kit item the blended weights at one anchor point (moves like the skin there)."""
    w = ctx.weights_at(np.array([anchor]), k=k)[0]
    W = np.tile(w, (len(ob.data.vertices), 1))
    set_weights(ob, W)
    return ob
