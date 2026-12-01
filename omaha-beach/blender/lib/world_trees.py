"""world_trees.py - procedural branching trees and hedgerow shrubs for the Omaha world (part of world.py, see its README).

README
======
    import world_trees as wt
    coll = wt.tree_protos(lod)       # 'proto_trees' collection: ~30 prototypes (names sorted = instance index)
    wt.SPECIES                       # name -> parameters;  wt.PROTO_INDEX[name] -> list of prototype indices

How a tree is made (all numpy, no bmesh, so ~30 prototypes build in a few seconds):
  * A recursive branching model (an L-system with random parameters): each branch is a tapered tube following a
    bent path (tortuosity + gravitropism / phototropism), children leave it at a species angle with a 137.5 deg
    phyllotactic roll, shorter toward the parent's tip; a crown envelope (ellipsoid or dome) prunes and shapes the
    growth so silhouettes are broken and irregular rather than spheres.
  * Leaves are real geometry: small bent quads (diamond-shaped) clustered along the last two branch orders, oriented
    outward and toward the light.  Every leaf is its own mesh island, so the shader varies colour per leaf with
    Geometry > Random Per Island.  No textures are used.
  * Species (unsourced choice of plausible Bessin bocage trees, June 1944 in full leaf): pedunculate oak, field elm,
    ash, beech, pollarded hedgerow trees ('tetards' - a short thick trunk cut every 9-12 years, a knuckled head with a
    crown of straight young shoots), apple (village orchards), and hedgerow shrubs: hawthorn, hazel, blackthorn,
    bramble masses, gorse.  Each has several prototypes (seeded variants).
  * lod: 'preview' -> fewer, bigger leaves and 5-sided branches; 'final' -> ~3x the leaves, 8-sided branches.
  * Wind: the scatter group (world_props) sways instances whose 'sway' attribute is > 0 (gusts travel downwind).
"""
import math, os, sys
import numpy as np
import bpy

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import world
import world_mats as wm
from nb import NB, new_material

# --------------------------------------------------------------------------------------------- species
# h: overall height (m) | trunk: fraction of h that is clear bole | crown: (radius x, radius z) envelope as fraction of h
# kids: children per level | angle: branch angle per level (deg) | lr: child length ratio | tort: tortuosity
# grav: + bends up (phototropism), - droops | leaf: (length m, per-metre density on the last orders)
SPECIES = {
    'oak':     dict(h=(13, 18), trunk=0.28, crown=(0.55, 0.42), kids=(6, 5, 4, 4), angle=(58, 50, 45, 40),
                    lr=(0.62, 0.6, 0.55, 0.5), tort=0.32, grav=0.05, taper=0.6, leaf=(0.11, 46), bark='oak',
                    leafc='oak', n=5),
    'elm':     dict(h=(18, 25), trunk=0.38, crown=(0.32, 0.36), kids=(7, 4, 4, 3), angle=(32, 40, 42, 40),
                    lr=(0.55, 0.55, 0.55, 0.5), tort=0.18, grav=0.18, taper=0.55, leaf=(0.09, 50), bark='elm',
                    leafc='elm', n=4),
    'ash':     dict(h=(15, 21), trunk=0.36, crown=(0.4, 0.38), kids=(4, 4, 3, 3), angle=(42, 45, 40, 38),
                    lr=(0.62, 0.58, 0.5, 0.45), tort=0.15, grav=0.22, taper=0.6, leaf=(0.13, 30), bark='ash',
                    leafc='ash', n=4),
    'beech':   dict(h=(16, 22), trunk=0.3, crown=(0.5, 0.45), kids=(5, 4, 4, 3), angle=(48, 50, 48, 45),
                    lr=(0.6, 0.58, 0.55, 0.5), tort=0.12, grav=0.06, taper=0.6, leaf=(0.08, 60), bark='beech',
                    leafc='beech', n=3),
    'pollard': dict(h=(6, 9), trunk=0.36, crown=(0.38, 0.5), kids=(14, 3, 0, 0), angle=(28, 35, 0, 0),
                    lr=(1.0, 0.45, 0, 0), tort=0.06, grav=0.35, taper=0.25, leaf=(0.1, 55), bark='oak',
                    leafc='ash', n=4, pollard=True),
    'apple':   dict(h=(4, 6), trunk=0.3, crown=(0.62, 0.42), kids=(4, 4, 3, 2), angle=(55, 50, 45, 45),
                    lr=(0.6, 0.6, 0.55, 0.5), tort=0.42, grav=-0.04, taper=0.55, leaf=(0.07, 60), bark='apple',
                    leafc='apple', n=3),
    'hawthorn': dict(h=(2.6, 4.2), trunk=0.0, crown=(0.62, 0.5), kids=(6, 4, 3, 0), angle=(30, 52, 50, 0),
                     lr=(0.95, 0.55, 0.5, 0), tort=0.42, grav=0.04, taper=0.5, leaf=(0.05, 90), bark='shrub',
                     leafc='hawthorn', n=3, shrub=True),
    'hazel':   dict(h=(3.0, 5.0), trunk=0.0, crown=(0.5, 0.55), kids=(9, 3, 2, 0), angle=(18, 45, 45, 0),
                    lr=(1.0, 0.45, 0.5, 0), tort=0.12, grav=0.25, taper=0.5, leaf=(0.1, 42), bark='shrub',
                    leafc='hazel', n=3, shrub=True),
    'blackthorn': dict(h=(1.6, 2.6), trunk=0.0, crown=(0.75, 0.45), kids=(8, 4, 3, 0), angle=(35, 60, 55, 0),
                       lr=(0.9, 0.5, 0.5, 0), tort=0.5, grav=0.0, taper=0.5, leaf=(0.04, 110), bark='shrub',
                       leafc='blackthorn', n=3, shrub=True),
}
PROTO_INDEX = {}

LEAF_COLOURS = {   # (dark, light) linear albedo; June foliage, slightly dulled (no Kodachrome boost here)
    'oak': ((0.030, 0.050, 0.014), (0.075, 0.100, 0.030)),
    'elm': ((0.028, 0.048, 0.016), (0.065, 0.090, 0.030)),
    'ash': ((0.040, 0.064, 0.020), (0.090, 0.120, 0.040)),
    'beech': ((0.035, 0.058, 0.016), (0.085, 0.115, 0.032)),
    'apple': ((0.036, 0.058, 0.020), (0.080, 0.105, 0.040)),
    'hawthorn': ((0.026, 0.046, 0.014), (0.060, 0.085, 0.026)),
    'hazel': ((0.040, 0.062, 0.020), (0.085, 0.110, 0.036)),
    'blackthorn': ((0.020, 0.036, 0.012), (0.050, 0.070, 0.024)),
}
BARK_COLOURS = {
    'oak': (0.070, 0.064, 0.055), 'elm': (0.060, 0.052, 0.044), 'ash': (0.115, 0.112, 0.100),
    'beech': (0.150, 0.150, 0.140), 'apple': (0.075, 0.062, 0.050), 'shrub': (0.065, 0.058, 0.050),
}


# --------------------------------------------------------------------------------------------- geometry builder
class _Geo:
    def __init__(self):
        self.V = []; self.Q = []; self.T = []; self.QM = []; self.TM = []; self.n = 0

    def tube(self, pts, radii, sides, mat):
        pts = np.asarray(pts, float); radii = np.asarray(radii, float)
        m = len(pts)
        if m < 2:
            return
        t = np.gradient(pts, axis=0)
        t /= np.maximum(np.linalg.norm(t, axis=1)[:, None], 1e-9)
        # parallel-transport frames
        ref = np.array([0.0, 0.0, 1.0]) if abs(t[0, 2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        u = np.cross(t[0], ref); u /= np.linalg.norm(u)
        U = np.empty_like(pts); U[0] = u
        for i in range(1, m):
            u = u - t[i] * np.dot(u, t[i]); nn = np.linalg.norm(u)
            u = u / nn if nn > 1e-9 else U[i - 1]
            U[i] = u
        W = np.cross(t, U)
        a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        ring = (np.cos(a)[None, :, None] * U[:, None, :] + np.sin(a)[None, :, None] * W[:, None, :])
        V = pts[:, None, :] + ring * radii[:, None, None]
        base = self.n
        self.V.append(V.reshape(-1, 3)); self.n += m * sides
        i = np.arange(m - 1)[:, None]; j = np.arange(sides)[None, :]
        a0 = base + i * sides + j; a1 = base + i * sides + (j + 1) % sides
        q = np.stack([a0, a1, a1 + sides, a0 + sides], -1).reshape(-1, 4)
        self.Q.append(q); self.QM.append(np.full(len(q), mat, np.int32))
        # cap the tip
        tip = base + (m - 1) * sides
        if sides >= 3:
            tri = np.stack([np.full(sides - 2, tip), tip + np.arange(1, sides - 1), tip + np.arange(2, sides)], -1)
            self.T.append(tri); self.TM.append(np.full(len(tri), mat, np.int32))

    def leaves(self, P, A, N, length, width, mat):
        """Diamond leaves: base P (k,3), axis A (k,3) unit, normal-ish N (k,3); bent slightly along the midrib."""
        k = len(P)
        if k == 0:
            return
        B = np.cross(A, N); B /= np.maximum(np.linalg.norm(B, axis=1)[:, None], 1e-9)
        Nn = np.cross(B, A)
        L = length[:, None]; Wd = width[:, None]
        v0 = P
        v1 = P + A * L * 0.45 + B * Wd + Nn * L * 0.05
        v2 = P + A * L - Nn * L * 0.08
        v3 = P + A * L * 0.45 - B * Wd + Nn * L * 0.05
        V = np.stack([v0, v1, v2, v3], 1).reshape(-1, 3)
        base = self.n
        self.V.append(V); self.n += 4 * k
        q = base + np.arange(k)[:, None] * 4 + np.arange(4)[None, :]
        self.Q.append(q); self.QM.append(np.full(k, mat, np.int32))

    def build(self, name, coll, mats):
        V = np.vstack(self.V)
        Q = np.vstack(self.Q) if self.Q else np.zeros((0, 4), int)
        T = np.vstack(self.T) if self.T else np.zeros((0, 3), int)
        ob = world.mesh_from_arrays(name, V, Q, coll, tris=T)
        me = ob.data
        mi = np.concatenate([np.concatenate(self.QM) if self.QM else np.zeros(0, np.int32),
                             np.concatenate(self.TM) if self.TM else np.zeros(0, np.int32)])
        if len(mi) == len(me.polygons):
            me.polygons.foreach_set('material_index', mi)
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
        for m in mats:
            me.materials.append(m)
        return ob


def _rot(v, axis, ang):
    axis = axis / max(np.linalg.norm(axis), 1e-9)
    c, s = math.cos(ang), math.sin(ang)
    return v * c + np.cross(axis, v) * s + axis * np.dot(axis, v) * (1 - c)


def _perp(v):
    r = np.array([0.0, 0.0, 1.0]) if abs(v[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    p = np.cross(v, r)
    return p / np.linalg.norm(p)


def grow(sp, seed, lod='preview'):
    """Build one tree / shrub of species dict sp.  Returns a _Geo."""
    rng = np.random.default_rng(seed)
    G = _Geo()
    final = lod == 'final'
    sides0 = 8 if final else 6
    H = rng.uniform(*sp['h'])
    cx, cz = sp['crown']
    crown_r = cx * H * rng.uniform(0.85, 1.15)
    crown_c = np.array([rng.normal(0, 0.06) * H, rng.normal(0, 0.06) * H, H * (1 - cz)])
    leaf_len, leaf_dens = sp['leaf']
    leaf_scale = 1.0 if final else 1.7
    spray_r = max(0.35, min(1.0, H / 18.0)) * sp.get('spray', 1.0)
    spray_n = int(leaf_dens * (4.0 if final else 1.6))
    spray_gap = 0.4 if final else 0.5
    leafP, leafA, leafN, leafL = [], [], [], []
    shrub = sp.get('shrub', False)
    maxlev = sum(1 for k in sp['kids'] if k > 0)

    def inside(p):
        q = (p - crown_c) / np.array([crown_r, crown_r, cz * H])
        return float(np.dot(q, q))

    def branch(p0, d, L, r0, lev):
        nseg = max(3, int(L / (0.5 if lev < 2 else 0.35)) + 1)
        nseg = min(nseg, 14)
        pts = [p0]; dd = d.copy()
        for i in range(nseg):
            dd = dd + rng.normal(0, sp['tort'] * 0.35, 3) + np.array([0, 0, sp['grav'] * 0.25])
            if lev >= 1:                    # stay inside the envelope: steer back in when outside
                e = inside(pts[-1])
                if e > 0.85:
                    dd = dd - (pts[-1] - crown_c) / max(np.linalg.norm(pts[-1] - crown_c), 1e-6) * 0.35 * (e - 0.85)
            dd /= np.linalg.norm(dd)
            pts.append(pts[-1] + dd * L / nseg)
        pts = np.array(pts)
        tt = np.linspace(0, 1, len(pts))
        radii = r0 * (1 - (1 - sp['taper']) * tt) * (1 - 0.6 * tt ** 4)
        radii = np.maximum(radii, 0.004)
        sides = max(3, sides0 - 2 * lev) if r0 > 0.012 else 3
        G.tube(pts, radii, sides, 1)
        # foliage: sprays (clumps of leaves) along the last order and a few on the order before; the clumps are what
        # gives a broadleaf crown its broken, cauliflower silhouette with sky holes between them
        if lev >= maxlev - 1 and leaf_len > 0:
            seglen = np.linalg.norm(np.diff(pts, axis=0), axis=1)
            tot = seglen.sum()
            ncl = max(1, int(round(tot / spray_gap))) if lev == maxlev else int(round(tot / (spray_gap * 2.5)))
            if ncl > 0:
                cs = np.concatenate([[0], np.cumsum(seglen)])
                u = (1.0 - rng.uniform(0.0, 0.75, ncl) ** 1.5) * tot
                k = np.clip(np.searchsorted(cs, u) - 1, 0, len(seglen) - 1)
                f = (u - cs[k]) / np.maximum(seglen[k], 1e-9)
                C = pts[k] + (pts[k + 1] - pts[k]) * f[:, None]
                for c0 in C:
                    nl = int(spray_n * rng.uniform(0.7, 1.3))
                    off = rng.normal(0, 1, (nl, 3))
                    off /= np.linalg.norm(off, axis=1)[:, None]
                    rr = spray_r * rng.uniform(0.8, 1.2) * rng.random((nl, 1)) ** 0.45      # fuller toward the rim
                    off[:, 2] = off[:, 2] * 0.7 + 0.15
                    P = c0 + off * rr
                    out = P - crown_c; out /= np.maximum(np.linalg.norm(out, axis=1)[:, None], 1e-9)
                    A = off * 0.6 + out * 0.3 + rng.normal(0, 0.45, (nl, 3)) + np.array([0, 0, 0.1])
                    A /= np.linalg.norm(A, axis=1)[:, None]
                    Nn = np.array([0, 0, 1.0]) + out * 0.5 + off * 0.4 + rng.normal(0, 0.4, (nl, 3))
                    Nn /= np.linalg.norm(Nn, axis=1)[:, None]
                    leafP.append(P); leafA.append(A); leafN.append(Nn)
                    leafL.append(leaf_len * leaf_scale * rng.uniform(0.7, 1.3, nl))
                    # the twiglet carrying the spray
                    G.tube([pts[min(k[0], len(pts) - 1)], c0 + off[0] * rr[0] * 0.6], [0.006, 0.003], 3, 1)
        if lev >= maxlev:
            return
        nk = sp['kids'][lev]
        if nk <= 0:
            return
        roll0 = rng.uniform(0, 2 * np.pi)
        for c in range(nk):
            if sp.get('pollard') and lev == 0:
                t = rng.uniform(0.93, 1.0)
            elif shrub and lev == 0:
                t = rng.uniform(0.0, 0.08)
            else:
                t = rng.uniform(0.25 if lev > 0 else max(sp['trunk'] / max(L / H, 1e-3), 0.3), 0.97)
            i = min(int(t * (len(pts) - 1)), len(pts) - 2)
            f = t * (len(pts) - 1) - i
            p = pts[i] + (pts[i + 1] - pts[i]) * f
            pd = pts[i + 1] - pts[i]; pd /= np.linalg.norm(pd)
            ang = math.radians(sp['angle'][lev] * rng.uniform(0.75, 1.25))
            ax = _rot(_perp(pd), pd, roll0 + c * math.radians(137.5) + rng.normal(0, 0.3))
            nd = _rot(pd, ax, ang)
            if shrub and lev == 0:            # shrub stems fan out from the root crown
                nd = np.array([rng.normal(0, 0.45), rng.normal(0, 0.45), 1.0]); nd /= np.linalg.norm(nd)
            if sp.get('pollard') and lev == 0:   # tetard: straight young poles from the knuckled head
                nd = np.array([rng.normal(0, 0.35), rng.normal(0, 0.35), 1.0]); nd /= np.linalg.norm(nd)
            Lc = L * sp['lr'][lev] * rng.uniform(0.8, 1.15)
            if lev == 0 and not shrub and not sp.get('pollard'):
                # main limbs: long enough to reach the envelope from where they start
                Lc = max(Lc, (crown_r * 0.9) * rng.uniform(0.85, 1.2))
            if not (shrub and lev == 0):
                Lc *= (1.0 - 0.45 * t) if lev > 0 else 1.0
            if sp.get('pollard') and lev == 0:
                Lc = H * (1 - sp['trunk']) * rng.uniform(0.55, 1.0)
            if shrub and lev == 0:
                Lc = H * rng.uniform(0.6, 1.05)
            rc = max(radii[i] * (0.62 if lev == 0 else 0.55) * (Lc / max(L, 1e-3)) ** 0.5, 0.005)
            if shrub and lev == 0:
                rc = rng.uniform(0.02, 0.045) * H / 3.0
            if sp.get('pollard') and lev == 0:
                rc = rng.uniform(0.025, 0.05)
            branch(p, nd, Lc, rc, lev + 1)

    if shrub:
        # root crown: stems start at ground level (level 0 'trunk' is a stub)
        branch(np.array([0.0, 0.0, -0.05]), np.array([0, 0, 1.0]), 0.12, 0.05 * H / 3.0, 0)
    else:
        trunk_L = H * sp['trunk'] if sp.get('pollard') else H * 0.82
        r_trunk = H * (0.024 if not sp.get('pollard') else 0.06) * rng.uniform(0.85, 1.2)
        d0 = np.array([rng.normal(0, 0.05), rng.normal(0, 0.05), 1.0]); d0 /= np.linalg.norm(d0)
        branch(np.array([0.0, 0.0, -0.35]), d0, trunk_L + 0.35, r_trunk, 0)
        if sp.get('pollard'):              # the knuckled head (bolling)
            P = np.array([0, 0, trunk_L - 0.15])
            for k in range(7):                    # lumpy, burred head: short swollen stubs in all directions
                dk = np.array([rng.normal(0, 1), rng.normal(0, 1), rng.uniform(0.2, 1.2)]); dk /= np.linalg.norm(dk)
                q = P + dk * r_trunk * rng.uniform(0.2, 0.6)
                G.tube([q - dk * r_trunk * 0.5, q + dk * r_trunk * rng.uniform(0.3, 0.8)],
                       [r_trunk * rng.uniform(0.5, 0.75), r_trunk * rng.uniform(0.3, 0.5)], 6, 1)
        # root flare
        for k in range(5):
            a = k / 5 * 2 * np.pi + rng.uniform(-0.3, 0.3)
            dr = np.array([math.cos(a), math.sin(a), 0.0])
            G.tube([np.array([0, 0, 0.6]) * (r_trunk / 0.3) * 0.3 + dr * 0.0, dr * r_trunk * 1.6 + [0, 0, -0.15]],
                   [r_trunk * 0.55, r_trunk * 0.25], 5, 1)
    if leafP:
        P = np.vstack(leafP); A = np.vstack(leafA); N = np.vstack(leafN); L = np.concatenate(leafL)
        G.leaves(P, A, N, L, L * 0.32, 0)
    return G


# --------------------------------------------------------------------------------------------- space colonisation
# Crown envelopes for the big broadleaves: base (fraction of h where the crown starts), centre height, radii, number of
# attraction points, lobe noise (0 = smooth envelope).  The branch skeleton grows toward the points (Runions et al.
# 2007 space colonisation), so the crown is filled to its irregular, lobed outline and starts low on the trunk.
SC = {
    #        crown base, lobes: count, height range (fraction of h), horizontal offset, radius range (fraction of h)
    'oak':   dict(base=0.22, n=1900, nl=(5, 8), lz=(0.42, 0.78), loff=0.30, lr=(0.17, 0.27), tropism=0.02),
    'elm':   dict(base=0.34, n=1600, nl=(5, 7), lz=(0.40, 0.92), loff=0.13, lr=(0.11, 0.19), tropism=0.10),
    'ash':   dict(base=0.32, n=1100, nl=(4, 6), lz=(0.50, 0.86), loff=0.22, lr=(0.13, 0.21), tropism=0.08),
    'beech': dict(base=0.18, n=2000, nl=(5, 7), lz=(0.38, 0.80), loff=0.25, lr=(0.18, 0.27), tropism=0.03),
    'apple': dict(base=0.30, n=900, nl=(4, 6), lz=(0.50, 0.78), loff=0.36, lr=(0.18, 0.26), tropism=-0.02),
}


def grow_sc(name, seed, lod='preview'):
    """Space-colonisation tree.  Returns a _Geo."""
    sp = SPECIES[name]; ev = SC[name]
    rng = np.random.default_rng(seed)
    G = _Geo()
    final = lod == 'final'
    H = rng.uniform(*sp['h'])
    k = H / 15.0                                          # length scale
    step = 0.30 * k ** 0.6
    di = 2.6 * k ** 0.7; dk = 0.5 * k ** 0.7
    # attraction points in a union of irregular lobes (sub-crowns) -> a broken, billowing outline, not a sphere
    nl = int(rng.integers(ev['nl'][0], ev['nl'][1] + 1))
    lobes = []
    for j in range(nl):
        a = rng.uniform(0, 2 * np.pi); off = ev['loff'] * H * rng.uniform(0.2, 1.0)
        z = H * rng.uniform(*ev['lz'])
        r = H * rng.uniform(*ev['lr'])
        lobes.append((np.array([math.cos(a) * off, math.sin(a) * off, z]), np.array([r, r, r * rng.uniform(0.7, 1.0)])))
    vols = np.array([np.prod(R) for _, R in lobes])
    pts = []
    for (cc, R), v in zip(lobes, vols):
        m = int(ev['n'] * 2.2 * v / vols.sum()) + 10
        U = rng.uniform(-1, 1, (m, 3)); U = U[(U ** 2).sum(1) <= 1]
        pts.append(U * R + cc)
    A = np.vstack(pts)
    A = A[A[:, 2] > ev['base'] * H]
    if len(A) > ev['n']:
        A = A[rng.choice(len(A), ev['n'], replace=False)]
    c = np.array([np.mean([l[0][0] for l in lobes]), np.mean([l[0][1] for l in lobes]),
                  np.mean([l[0][2] for l in lobes])])
    # trunk nodes up to the crown base
    lean = np.array([rng.normal(0, 0.04), rng.normal(0, 0.04), 1.0]); lean /= np.linalg.norm(lean)
    nodes = [np.array([0.0, 0.0, -0.35])]; parent = [-1]
    zb = ev['base'] * H * rng.uniform(0.85, 1.1)
    d = lean.copy()
    while nodes[-1][2] < zb:
        d = d + rng.normal(0, 0.06, 3) * (1 + sp['tort']); d[2] = max(d[2], 0.6); d /= np.linalg.norm(d)
        nodes.append(nodes[-1] + d * step); parent.append(len(nodes) - 2)
    N = np.array(nodes)
    par = list(parent)
    trop = np.array([0, 0, ev['tropism']])
    for it in range(400):
        if len(A) == 0:
            break
        # nearest node of every attractor (brute force in chunks)
        best = np.full(len(A), 1e9); bi = np.zeros(len(A), np.int64)
        for j0 in range(0, len(N), 4000):
            D = ((A[:, None, :] - N[None, j0:j0 + 4000, :]) ** 2).sum(-1)
            jj = D.argmin(1); dd = D[np.arange(len(A)), jj]
            m_ = dd < best
            best[m_] = dd[m_]; bi[m_] = jj[m_] + j0
        best = np.sqrt(best)
        kill = best < dk
        A = A[~kill]; best = best[~kill]; bi = bi[~kill]
        inf = best < di
        if not inf.any():
            # nothing in reach: extend the leader toward the crown centre
            if it > 40:
                break
            tip = N[-1]
            d = c - tip; d /= np.linalg.norm(d)
            N = np.vstack([N, tip + d * step]); par.append(len(N) - 2)
            continue
        ai = A[inf]; ni = bi[inf]
        v = ai - N[ni]; v /= np.linalg.norm(v, axis=1)[:, None]
        acc = np.zeros((len(N), 3)); np.add.at(acc, ni, v)
        grow_i = np.unique(ni)
        dirs = acc[grow_i]
        dirs = dirs / np.maximum(np.linalg.norm(dirs, axis=1)[:, None], 1e-9) + trop + rng.normal(0, sp['tort'] * 0.25,
                                                                                                    (len(grow_i), 3))
        dirs /= np.maximum(np.linalg.norm(dirs, axis=1)[:, None], 1e-9)
        newn = N[grow_i] + dirs * step
        # drop growth that lands on an existing node (attractors pulling both ways make a node oscillate in place)
        dmin = np.full(len(newn), 1e9)
        for j0 in range(0, len(N), 4000):
            dmin = np.minimum(dmin, ((newn[:, None, :] - N[None, j0:j0 + 4000, :]) ** 2).sum(-1).min(1))
        ok_ = dmin > (step * 0.6) ** 2
        if not ok_.any():
            break
        N = np.vstack([N, newn[ok_]]); par.extend(grow_i[ok_].tolist())
    par = np.array(par)
    n = len(N)
    nchild = np.bincount(par[par >= 0], minlength=n)
    # pipe-model radii from the tips down
    r_tip = 0.006 * (1.0 if final else 1.3)
    rr = np.full(n, 0.0)
    acc = np.zeros(n)
    for i in range(n - 1, -1, -1):
        rr[i] = max(r_tip, acc[i] ** (1 / 2.05)) if nchild[i] else r_tip
        if par[i] >= 0:
            acc[par[i]] += rr[i] ** 2.05
    # girth: the trunk of a 15 m hedgerow oak is ~0.6-0.8 m across; scale the thick end up, leave the twigs alone
    want = H * (0.024 if name != 'apple' else 0.035) * rng.uniform(0.9, 1.2)
    sgain = max(1.0, want / max(rr[0], 1e-6))
    rr = rr * (1.0 + (sgain - 1.0) * (rr / max(rr[0], 1e-6)) ** 0.8)
    # chains: follow the thickest child
    children = [[] for _ in range(n)]
    for i in range(1, n):
        children[par[i]].append(i)
    stack = [0]
    sides_of = lambda r: 8 if r > 0.12 else (6 if r > 0.04 else (4 if r > 0.012 else 3))
    while stack:
        st = stack.pop()
        chain = [par[st]] if par[st] >= 0 else []
        cur = st
        while True:
            chain.append(cur)
            ch = children[cur]
            if not ch:
                break
            ch = sorted(ch, key=lambda j: -rr[j])
            stack.extend(ch[1:])
            cur = ch[0]
        pts = N[chain]; radii = rr[chain]
        if len(chain) >= 2:
            if par[st] >= 0:
                radii = radii.copy(); radii[0] = min(radii[0], radii[1] * 1.1)
            sides = sides_of(radii.max())
            if not final:
                sides = max(3, sides - 2)
            if radii.max() < r_tip * 1.25 and (not final or rng.random() < 0.5):
                continue                                    # the finest twigs hide inside the sprays
            G.tube(pts, radii, sides, 1)
    # root flare
    r0 = rr[0]
    for kf in range(5):
        a = kf / 5 * 2 * np.pi + rng.uniform(-0.3, 0.3)
        dr = np.array([math.cos(a), math.sin(a), 0.0])
        G.tube([np.array([0, 0, 0.5]) * r0 / 0.25 * 0.3, dr * r0 * 1.7 + [0, 0, -0.12]], [r0 * 0.6, r0 * 0.25], 5, 1)
    # foliage sprays on the tips and on the thin twigs
    leaf_len, leaf_dens = sp['leaf']
    leaf_scale = 1.15 if final else 2.0
    spray_n = int(leaf_dens * (3.6 if final else 1.5))
    spray_r = (0.55 if final else 0.7) * max(0.6, k) ** 0.5
    tips = np.nonzero(nchild == 0)[0]
    twig = np.nonzero((nchild > 0) & (rr < r_tip * 2.2) & (N[:, 2] > ev['base'] * H))[0]
    twig = twig[rng.random(len(twig)) < 0.35]
    centres = np.vstack([N[tips], N[twig]])
    vox = np.floor(centres / (0.35 * k ** 0.5)).astype(np.int64)        # one spray per ~0.35 m cell
    _, first = np.unique(vox, axis=0, return_index=True)
    centres = centres[np.sort(first)]
    # leaf budget per tree (preview ~40k, final ~130k for a 15 m tree), shared over the sprays
    target = (130000 if final else 40000) * min(1.6, max(0.25, k * k)) * sp.get('leafiness', 1.0)
    spray_n = int(np.clip(target / max(len(centres), 1), 5, leaf_dens * 4))
    spray_r = spray_r * float(np.clip((spray_n / 40.0) ** 0.33, 0.6, 1.4))
    P_all, A_all, N_all, L_all = [], [], [], []
    for c0 in centres:
        nl = int(spray_n * rng.uniform(0.7, 1.3))
        off = rng.normal(0, 1, (nl, 3)); off /= np.linalg.norm(off, axis=1)[:, None]
        off[:, 2] = off[:, 2] * 0.65 + 0.12
        rad = spray_r * rng.random((nl, 1)) ** 0.5
        P = c0 + off * rad
        out = P - c; out /= np.maximum(np.linalg.norm(out, axis=1)[:, None], 1e-9)
        Ax = off * 0.6 + out * 0.35 + rng.normal(0, 0.45, (nl, 3)); Ax /= np.linalg.norm(Ax, axis=1)[:, None]
        Nn = np.array([0, 0, 1.0]) + out * 0.6 + rng.normal(0, 0.45, (nl, 3)); Nn /= np.linalg.norm(Nn, axis=1)[:, None]
        P_all.append(P); A_all.append(Ax); N_all.append(Nn); L_all.append(leaf_len * leaf_scale * rng.uniform(0.7, 1.3, nl))
    if P_all:
        L = np.concatenate(L_all)
        G.leaves(np.vstack(P_all), np.vstack(A_all), np.vstack(N_all), L, L * 0.36, 0)
    return G


# --------------------------------------------------------------------------------------------- materials
def leaf_material(kind):
    name = f'omaha_leaf_{kind}'
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    c1, c2 = LEAF_COLOURS[kind]
    mat, g = new_material(name)
    isl = g.geom('Random Per Island')
    rnd = g.objinfo('Random')
    v = g.add(g.mul(isl, 0.75), g.mul(rnd, 0.25))
    c = g.mix(v, c1, c2)
    # a few yellowed / sun-scorched leaves and last year's brown ones caught in the crown
    c = g.mix(g.mul(g.smooth(0.93, 0.97, isl), 0.8), c, (0.11, 0.09, 0.035))
    burn = g.attr('omaha_burn', 'Fac', 'VIEW_LAYER')
    burnt = g.mul(g.attr('burnt', 'Fac', 'INSTANCER'), burn)
    c = g.mix(g.smooth(0.3, 0.6, burnt), c, (0.03, 0.025, 0.012))
    b = g.principled(base=c, rough=g.add(0.45, g.mul(isl, 0.2)), spec=0.35)
    tr = g.node('ShaderNodeBsdfTranslucent')
    g.set(tr.inputs['Color'], g.mix(1.0, c, (1.25, 1.45, 0.75), blend='MULTIPLY'))
    out = g.mixshader(0.32, b.outputs[0], tr.outputs[0])
    g.output_material(out)
    return mat


def bark_material(kind):
    name = f'omaha_bark_{kind}'
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    base = BARK_COLOURS[kind]
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    P = g.geom('Position')
    _, _, pz = g.sepxyz(wc)
    fiss = g.noise(g.vmath('MULTIPLY', wc, (6.0, 6.0, 0.7)), 4.0, 5, 0.6, dist=0.4)
    n = g.noise(wc, 2.0, 4, 0.6)
    c = g.mix(0.6, base, g.ramp(fiss, [(0.35, (0.55, 0.55, 0.55)), (0.65, (1.25, 1.2, 1.15))]), blend='MULTIPLY')
    # green algae / moss on the weather (west) side and low on the trunk
    nx, ny, nz = g.sepxyz(g.geom('Normal'))
    moss = g.mul(g.smooth(0.1, 0.7, g.mul(nx, -1.0)), g.one_minus(g.smooth(0.5, 3.5, pz)))
    moss = g.mx(moss, g.mul(g.smooth(0.6, 0.75, n), 0.6))
    c = g.mix(g.mul(moss, 0.6), c, (0.05, 0.07, 0.025))
    b = g.principled(base=c, rough=0.85, normal=g.bump(fiss, 0.5, 0.02))
    g.output_material(b.outputs[0])
    return mat


# --------------------------------------------------------------------------------------------- prototypes
def tree_protos(lod='preview'):
    """Collection 'proto_trees': prototypes named '<idx>_<species>' (alphabetical = instance index)."""
    import world_props as wp
    c = wp.proto_collection('proto_trees')
    if len(c.objects):
        _index(c)
        return c
    import time, hashlib, pickle
    t0 = time.time()
    key = hashlib.sha1(open(os.path.abspath(__file__).replace('.pyc', '.py'), 'rb').read()).hexdigest()[:10]
    import terrain_model as tm
    cpath = os.path.join(tm.cache_root(), f'trees-{lod}-{key}.pkl')
    cache = None
    if os.path.exists(cpath):
        try:
            cache = pickle.load(open(cpath, 'rb'))
        except Exception as e:
            print('[world] tree cache unreadable:', e)
    new_cache = {}
    i = 0
    nleaf = 0
    for name in ('oak', 'elm', 'ash', 'beech', 'pollard', 'apple', 'hawthorn', 'hazel', 'blackthorn'):
        sp = SPECIES[name]
        mats = [leaf_material(sp['leafc']), bark_material(sp['bark'])]
        for k in range(sp['n']):
            pname = f'{i:02d}_{name}'
            if cache is not None and pname in cache:
                G = _Geo()
                G.V, G.Q, G.T, G.QM, G.TM = cache[pname]
                G.n = sum(len(v) for v in G.V)
            else:
                seed = 1000 * (i + 1) + 17 * k
                G = grow_sc(name, seed, lod) if name in SC else grow(sp, seed=seed, lod=lod)
            new_cache[pname] = (G.V, G.Q, G.T, G.QM, G.TM)
            ob = G.build(pname, c, mats)
            nleaf += len(ob.data.polygons)
            i += 1
    if cache is None:
        try:
            tmp = cpath + f'.tmp{os.getpid()}'
            pickle.dump(new_cache, open(tmp, 'wb'), protocol=4)
            os.replace(tmp, cpath)
        except Exception as e:
            print('[world] tree cache not written:', e)
    _index(c)
    print(f'[world] {i} tree prototypes, {nleaf} faces in {time.time() - t0:.1f}s')
    return c


def _index(c):
    PROTO_INDEX.clear()
    for i, ob in enumerate(sorted(c.objects, key=lambda o: o.name)):
        PROTO_INDEX.setdefault(ob.name.split('_', 1)[1], []).append(i)
