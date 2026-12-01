"""terrain_model.py - the numpy (no bpy) model of the Omaha ground used by world.py.  See world.py for the README.

Everything here is deterministic.  The model is evaluated once on a 2 m grid over the whole film area (heights) and a
4 m grid (surface classes), cached as .npz under $OMAHA_CACHE/world/, and sampled bilinearly by ground_z(x, y) and the
mesh builder, so placement and geometry always agree.

Sources (research/defences.json unless noted; each value cited where it is used):
  shingle-toe / high-water line ......... beach_sectors.beach_line_polyline_high_water (low-medium confidence)
  tidal-flat profile .................... beach_profile.cross_section_for_modelling (linear 5.5 m over 275 m; bars and
                                          runnels 230-300 m out, 0.5-1.5 m deep)
  shingle bank .......................... beach_profile.shingle_bank (up to 2.4 m high, up to 14 m wide, 7-8 cm stones)
  sea wall / road / villas (west) ....... beach_profile.sea_wall, behind_sea_wall (wall top 6.7-9.2 m above LW)
  dunes, marsh, anti-tank ditches (east). beach_profile.eastern_two_thirds, draws[].obstruction
  bluffs ................................ beach_profile.bluffs (30-52 m; steep at Vierville, gradual on Easy Red)
  draws ................................. draws[] beach mouths; inland courses are estimates from the village positions
  grass fires ........................... smoke_dust.grass_fires (bluff west of Les Moulins, around WN70)
Heights are computed above the 6 June 1944 morning low water (research convention) and converted to the scene datum
(mean sea level) with geo.lw_to_msl at the end.
"""
import math, os, hashlib, json
import numpy as np

try:
    import geo
except ImportError:                                    # imported as a package member
    from . import geo

MODEL_VERSION = 'omaha-terrain-v8'

# ---------------------------------------------------------------------------------------------------------- domain
X0, X1 = -4800.0, 5400.0          # film ground: 1 km west of Pointe de la Percee to the cliffs 1.7 km east of WN60
Y0, Y1 = -3000.0, 2800.0          # 3 km inland of Les Moulins .. 2.6 km off it (seabed beyond: flat -14 m)
STEP_H = 2.0                      # height grid (m)
STEP_M = 4.0                      # surface-class grid (m)

# ---------------------------------------------------------------------------------------------------------- research anchors
# defences.json beach_sectors.beach_line_polyline_high_water (lat, lon), west -> east: the shingle toe / high-water mark.
HW_LINE_LL = [(49.387, -0.937), (49.383, -0.916), (49.3795, -0.903), (49.375, -0.89), (49.3711, -0.8795),
              (49.3668, -0.864), (49.3616, -0.8475), (49.3612, -0.845), (49.3578, -0.8345), (49.357, -0.829)]
# coast beyond the beach (forces.json referencePoints): toward Pointe du Hoc (W) and Port-en-Bessin (E)
POINTE_DU_HOC_LL = (49.3964, -0.9886)
PORT_EN_BESSIN_LL = (49.3485, -0.756)
POINTE_DE_LA_PERCEE_LL = (49.3884, -0.9343)

# draws: defences.json draws[] beach mouths; inland axes are estimates (bearing toward the village each draw climbs to)
#   name, mouth (lat, lon), [(along-axis distance m, bearing deg)...], floor half-width at mouth / head, length to plateau,
#   side slope (rise/run)
DRAWS = [
    ('D-1', (49.3795, -0.9030), [(350, 196), (450, 206)], (22, 10), 750, 0.48),   # Vierville: narrow, steep-sided (OB)
    ('D-3', (49.3711, -0.8795), [(420, 200), (380, 172), (420, 155)], (55, 15), 1100, 0.21),  # Les Moulins -> St-Laurent
    ('E-1', (49.3668, -0.8640), [(380, 196), (500, 210)], (45, 12), 900, 0.19),   # Le Ruquet: gentle (became main exit)
    ('E-3', (49.3612, -0.8450), [(450, 188), (700, 182)], (55, 14), 1150, 0.22),  # Colleville
    ('F-1', (49.3578, -0.8345), [(260, 168), (260, 160)], (18, 8), 520, 0.42),    # Cabourg: short steep track
]
# villages (estimates; assault.json landmarks: St-Laurent church 49.35962, -0.87802 high confidence)
VILLAGES = {
    'Vierville-sur-Mer': (49.3752, -0.9050, 260),
    'Saint-Laurent-sur-Mer': (49.35962, -0.87802, 240),
    'Colleville-sur-Mer': (49.3484, -0.8455, 260),
}
# grass-fire zone (defences.json smoke_dust.grass_fires): bluff west of Les Moulins, Dog Red / Dog White, around WN70
WN70_LL = (49.3733, -0.8905)


def _xy(ll):
    return np.array(geo.ll_to_xy(*ll))


# ---------------------------------------------------------------------------------------------------------- noise
_U32 = np.uint64(0xffffffff)


def _hash(ix, iy, seed):
    """Integer lattice hash -> [0, 1).  Works on int64 arrays (wrapping uint64 arithmetic is intended)."""
    with np.errstate(over='ignore'):
        return _hash_u(np.asarray(ix), np.asarray(iy), seed)


def _hash_u(ix, iy, seed):
    h = (ix.astype(np.uint64) * np.uint64(374761393) + iy.astype(np.uint64) * np.uint64(668265263)
         + np.uint64((seed * 1442695041) & 0xffffffff)) & _U32
    h = ((h ^ (h >> np.uint64(13))) * np.uint64(1274126177)) & _U32
    h = h ^ (h >> np.uint64(16))
    return (h & np.uint64(0xffffff)).astype(np.float64) / float(0x1000000)


def vnoise(x, y, seed=0):
    """2-D value noise in [-1, 1] (quintic interpolation).  x, y: arrays or scalars (lattice spacing 1)."""
    x = np.asarray(x, dtype=np.float64); y = np.asarray(y, dtype=np.float64)
    xf = np.floor(x); yf = np.floor(y)
    ix = xf.astype(np.int64); iy = yf.astype(np.int64)
    fx = x - xf; fy = y - yf
    ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    a = _hash(ix, iy, seed); b = _hash(ix + 1, iy, seed)
    c = _hash(ix, iy + 1, seed); d = _hash(ix + 1, iy + 1, seed)
    v = a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
    return v * 2.0 - 1.0


def fbm(x, y, scale, octaves=4, seed=0, gain=0.5, lac=2.03):
    x = np.asarray(x, dtype=np.float64) / scale; y = np.asarray(y, dtype=np.float64) / scale
    tot = 0.0; amp = 1.0; norm = 0.0
    for o in range(octaves):
        tot = tot + amp * vnoise(x, y, seed + 31 * o)
        norm += amp; amp *= gain
        x, y = x * lac + 17.3, y * lac - 9.1
    return tot / norm


def ridged(x, y, scale, octaves=3, seed=0):
    x = np.asarray(x, dtype=np.float64) / scale; y = np.asarray(y, dtype=np.float64) / scale
    tot = 0.0; amp = 1.0; norm = 0.0
    for o in range(octaves):
        tot = tot + amp * (1.0 - np.abs(vnoise(x, y, seed + 57 * o)))
        norm += amp; amp *= 0.5
        x, y = x * 2.07 + 3.1, y * 2.07 + 7.7
    return tot / norm


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    """Polynomial smooth minimum."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1 - h)


# ---------------------------------------------------------------------------------------------------------- shoreline
class Shore:
    """The shingle-toe line as a smooth curve; (s, d) coordinates: s = metres along it (0 at the D-3 mouth, + east),
    d = signed distance from it (+ seaward, - inland)."""

    def __init__(self):
        pts = [_xy(p) for p in HW_LINE_LL]
        w_dir = _xy(POINTE_DU_HOC_LL) - pts[0]; w_dir /= np.linalg.norm(w_dir)
        e_dir = _xy(PORT_EN_BESSIN_LL) - pts[-1]; e_dir /= np.linalg.norm(e_dir)
        pts = [pts[0] + w_dir * 1500, pts[0] + w_dir * 700] + pts + [pts[-1] + e_dir * 700, pts[-1] + e_dir * 1500,
                                                                      pts[-1] + e_dir * 2600]
        P = np.array(pts)
        for _ in range(5):                                   # Chaikin corner cutting -> smooth curve
            Q = 0.75 * P[:-1] + 0.25 * P[1:]
            R = 0.25 * P[:-1] + 0.75 * P[1:]
            P = np.vstack([P[:1], np.column_stack([Q, R]).reshape(-1, 2), P[-1:]])
        # extra smoothing with a ~500 m moving average (keeps the draw mouths within ~15 m of the polyline)
        P = self._resample(P, 10.0)
        k = 25
        Pp = np.vstack([np.repeat(P[:1], k, 0), P, np.repeat(P[-1:], k, 0)])
        ker = np.ones(2 * k + 1) / (2 * k + 1)
        P = np.column_stack([np.convolve(Pp[:, 0], ker, 'valid'), np.convolve(Pp[:, 1], ker, 'valid')])
        P = self._headland(P)
        # long straight extensions so every point of the domain projects inside the curve
        d0 = P[0] - P[3]; d0 /= np.linalg.norm(d0)
        d1 = P[-1] - P[-4]; d1 /= np.linalg.norm(d1)
        P = np.vstack([P[0] + d0 * 6000, P, P[-1] + d1 * 6000])
        self.P10 = self._resample(P, 10.0)
        seg = np.linalg.norm(np.diff(self.P10, axis=0), axis=1)
        self.S10 = np.concatenate([[0], np.cumsum(seg)])
        self.P50 = self.P10[::5]; self.S50 = self.S10[::5]
        s_mouth = float(self.project(*_xy(DRAWS[1][1]))[0][0])   # s = 0 at the D-3 (Les Moulins) mouth
        self.S10 = self.S10 - s_mouth
        self.S50 = self.S10[::5]

    # Pointe de la Percee: forces.json gives the headland at 49.3884 N 0.9343 W, ~205 m seaward of the research
    # high-water polyline (whose first vertex is an estimate).  The shingle-toe curve is pushed out in a Gaussian
    # headland so that the cliff EDGE (toe + ~20 m) falls on the research point (cf. landmark('percee')).
    HEADLAND = dict(amp=228.0, sigma=230.0)

    def _headland(self, P):
        seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
        s = np.concatenate([[0], np.cumsum(seg)])
        t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
        n = np.column_stack([-t[:, 1], t[:, 0]])                # left normal = seaward
        q = _xy(POINTE_DE_LA_PERCEE_LL)
        i = int(np.argmin(((P - q) ** 2).sum(1)))
        w = self.HEADLAND['amp'] * np.exp(-((s - s[i]) / self.HEADLAND['sigma']) ** 2)
        return P + n * w[:, None]

    @staticmethod
    def _resample(P, step):
        seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
        s = np.concatenate([[0], np.cumsum(seg)])
        n = int(s[-1] // step) + 1
        ss = np.linspace(0, s[-1], n)
        return np.column_stack([np.interp(ss, s, P[:, 0]), np.interp(ss, s, P[:, 1])])

    def project(self, x, y, fine=True):
        """(x, y) arrays -> (s, d).  Coarse search on the 50 m curve, then a local search on the 10 m curve."""
        x = np.atleast_1d(np.asarray(x, dtype=np.float64)); y = np.atleast_1d(np.asarray(y, dtype=np.float64))
        shp = x.shape
        x = x.ravel(); y = y.ravel()
        s_c, _ = self._project(x, y, self.P50, self.S50)
        if not fine:
            s_c, d_c = self._project(x, y, self.P50, self.S50)
            return s_c.reshape(shp), d_c.reshape(shp)
        P = self.P10; S = self.S10
        j0 = np.clip(np.searchsorted(S, s_c) - 12, 0, len(P) - 26)
        off = np.arange(25)
        n = len(x); out_s = np.empty(n); out_d = np.empty(n)
        ch = 200000
        for i in range(0, n, ch):
            J = j0[i:i + ch, None] + off[None, :]
            A = P[J]; B = P[J + 1]; AB = B - A
            qx = x[i:i + ch, None]; qy = y[i:i + ch, None]
            L2 = (AB ** 2).sum(-1)
            t = np.clip(((qx - A[..., 0]) * AB[..., 0] + (qy - A[..., 1]) * AB[..., 1]) / L2, 0, 1)
            px = A[..., 0] + t * AB[..., 0]; py = A[..., 1] + t * AB[..., 1]
            dist2 = (qx - px) ** 2 + (qy - py) ** 2
            k = np.argmin(dist2, axis=1); r = np.arange(len(k))
            jj = J[r, k]; tk = t[r, k]
            out_s[i:i + ch] = S[jj] + tk * (S[jj + 1] - S[jj])
            cx = AB[r, k, 0] * (qy[:, 0] - A[r, k, 1]) - AB[r, k, 1] * (qx[:, 0] - A[r, k, 0])
            out_d[i:i + ch] = np.sign(cx) * np.sqrt(dist2[r, k])
        return out_s.reshape(shp), out_d.reshape(shp)

    @staticmethod
    def _project(x, y, P, S):
        out_s = np.empty_like(x); out_d = np.empty_like(x)
        A = P[:-1]; B = P[1:]; AB = B - A
        L2 = (AB ** 2).sum(1)
        n = len(x)
        ch = max(1, int(3e6 // len(A)))
        for i in range(0, n, ch):
            qx = x[i:i + ch, None]; qy = y[i:i + ch, None]
            t = ((qx - A[:, 0]) * AB[:, 0] + (qy - A[:, 1]) * AB[:, 1]) / L2
            t = np.clip(t, 0, 1)
            px = A[:, 0] + t * AB[:, 0]; py = A[:, 1] + t * AB[:, 1]
            dist2 = (qx - px) ** 2 + (qy - py) ** 2
            j = np.argmin(dist2, axis=1)
            r = np.arange(len(j))
            tj = t[r, j]
            out_s[i:i + ch] = S[j] + tj * (S[j + 1] - S[j])
            cx = AB[j, 0] * (qy[:, 0] - A[j, 1]) - AB[j, 1] * (qx[:, 0] - A[j, 0])
            out_d[i:i + ch] = np.sign(cx) * np.sqrt(dist2[r, j])
        return out_s, out_d

    def point(self, s, d=0.0):
        """(s, d) -> (x, y) and the unit seaward normal there."""
        s = np.asarray(s, dtype=np.float64)
        x = np.interp(s, self.S10, self.P10[:, 0]); y = np.interp(s, self.S10, self.P10[:, 1])
        x2 = np.interp(s + 5, self.S10, self.P10[:, 0]); y2 = np.interp(s + 5, self.S10, self.P10[:, 1])
        tx, ty = x2 - x, y2 - y
        ln = np.hypot(tx, ty); tx, ty = tx / ln, ty / ln
        nx, ny = -ty, tx                                     # left normal = seaward
        return x + nx * d, y + ny * d, nx, ny


# ---------------------------------------------------------------------------------------------------------- the model
class Model:
    def __init__(self):
        self.shore = Shore()
        sh = self.shore
        self.s_of = {}
        for name, ll in [('percee', POINTE_DE_LA_PERCEE_LL), ('wn70', WN70_LL)] + [(d[0], d[1]) for d in DRAWS]:
            self.s_of[name] = float(sh.project(*_xy(ll))[0][0])
        # draw axes (x, y polylines)
        self.draws = []
        for name, mouth, legs, (w0, w1), length, slope in DRAWS:
            p = _xy(mouth)
            s_m = float(sh.project(*p)[0][0])
            px, py, nx, ny = sh.point(s_m, 0.0)
            p = np.array([float(px), float(py)])
            pts = [p]
            for L, brg in legs:
                v = np.array(geo.bearing_to_vec(brg))
                pts.append(pts[-1] + v * L)
            self.draws.append(dict(name=name, pts=np.array(pts), w0=w0, w1=w1, length=length, slope=slope, s=s_m))
        # villages in xy
        self.villages = {k: (_xy(v[:2]), v[2]) for k, v in VILLAGES.items()}
        self._init_profile_knots()
        self._init_fields()

    # ---------------------------------------------------------------- along-shore profile parameters (knots in s)
    def _init_profile_knots(self):
        so = self.s_of
        sP, sD1, sD3, sE1, sE3, sF1 = so['percee'], so['D-1'], so['D-3'], so['E-1'], so['E-3'], so['F-1']
        # (s, shelf width behind shingle, bluff width, crest height above LW, cliffness 0..1, shingle height, shingle width)
        #   bluffs 30-52 m above the flat, steep at Vierville, gradual and broken on Easy Red (beach_profile.bluffs);
        #   flat/marsh behind the shingle up to ~200 yd in the east (eastern_two_thirds); cliffs at Pointe de la Percee
        #   and east of WN60 (Charlie / Fox Red ends).
        K = [
            (sP - 2000, 0, 45, 34, 1.0, 1.0, 8),
            (sP - 1000, 0, 42, 38, 1.0, 1.0, 8),
            (sP - 300, 0, 40, 40, 1.0, 1.2, 8),         # Pointe de la Percee: '~100 ft high cliffs' (WN75) -> ~36 m
            (sP + 400, 4, 45, 43, 0.9, 1.6, 10),
            (sD1 - 900, 10, 60, 50, 0.7, 1.9, 11),
            (sD1 - 250, 4, 70, 50, 0.55, 2.1, 12),       # WN73 sits high on the west side of D-1 (strongpoints)
            (sD1 + 300, 40, 95, 47, 0.15, 2.2, 13),     # Dog Green / Dog White: road + villas then a steep bluff
            (sD1 + 900, 55, 110, 46, 0.1, 2.3, 14),     # Hamel-au-Pretre
            (sD3 - 400, 70, 130, 45, 0.05, 2.2, 13),
            (sD3 + 200, 90, 150, 44, 0.0, 2.0, 12),
            (sE1 - 400, 150, 190, 44, 0.0, 1.8, 13),    # Easy Red: wide marshy shelf, gradual broken bluff
            (sE1 + 500, 180, 210, 45, 0.0, 1.8, 14),
            (sE3 - 400, 130, 170, 46, 0.0, 1.7, 12),
            (sE3 + 300, 90, 130, 44, 0.05, 1.6, 11),    # Fox Green
            (sF1, 50, 100, 44, 0.25, 1.5, 10),
            (sF1 + 450, 12, 70, 46, 0.7, 1.4, 9),       # WN60 headland, cliffs eastward
            (sF1 + 2500, 0, 50, 55, 1.0, 1.0, 8),
        ]
        K = np.array(K, dtype=np.float64)
        self.K = K
        # sea wall: Vierville (just west of D-1) to Les Moulins; masonry then timber (beach_profile.sea_wall)
        self.wall_s = (sD1 - 260.0, sD3 + 60.0)
        self.wall_masonry_end = sD1 + 650.0
        # anti-tank ditches across E-1, E-3 and between WN66 and WN68 at D-3 (draws[].obstruction)
        self.ditches = []
        for name, half, dd in (('D-3', 110, -52), ('E-1', 130, -80), ('E-3', 140, -70)):
            s0 = so[name]
            self.ditches.append((s0 - half, s0 + half, dd))
        self.fire_s = (sD1 + 250.0, sD3 - 80.0)     # grass fires: Dog White / Dog Red bluff (smoke_dust.grass_fires)

    def prof(self, s, col):
        return np.interp(s, self.K[:, 0], self.K[:, col])

    _sgrid = None

    def sn(self, S, scale, octaves, seed):
        """fbm of the along-shore coordinate only, via a 2 m lookup table (fast)."""
        if Model._sgrid is None:
            Model._sgrid = np.arange(-12000.0, 12000.0, 2.0)
            Model._stab = {}
        key = (scale, octaves, seed)
        if key not in Model._stab:
            g = Model._sgrid
            Model._stab[key] = fbm(g, np.zeros_like(g), scale, octaves, seed=seed)
        return np.interp(S, Model._sgrid, Model._stab[key])

    # ---------------------------------------------------------------- fields (jittered-grid Voronoi)
    def _init_fields(self):
        self.field_cell = 150.0

    def _fields(self, X, Y):
        c = self.field_cell
        gx = np.floor(X / c).astype(np.int64); gy = np.floor(Y / c).astype(np.int64)
        best = np.full(X.shape, 1e12); second = np.full(X.shape, 1e12); bid = np.zeros(X.shape, np.int64)
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                cx = gx + ox; cy = gy + oy
                # stretch cells a little east-west (Bessin fields are irregular, often elongated)
                sx = (cx + 0.15 + 0.7 * _hash(cx, cy, 11)) * c
                sy = (cy + 0.15 + 0.7 * _hash(cx, cy, 12)) * c
                ux = (X - sx) * 0.92 - (Y - sy) * 0.39; uy = (X - sx) * 0.39 + (Y - sy) * 0.92
                d2 = (np.abs(ux * 0.9) ** 3 + np.abs(uy) ** 3) ** (2.0 / 3.0)   # L3 metric: squarer Bessin fields
                idv = cx * 100003 + cy
                m = d2 < best
                second = np.where(m, best, np.minimum(second, d2))
                bid = np.where(m, idv, bid)
                best = np.where(m, d2, best)
        edge = np.sqrt(second) - np.sqrt(best)        # ~2x distance to the cell boundary
        return bid, edge

    # ---------------------------------------------------------------- distance to a polyline
    @staticmethod
    def _polyline_dist(X, Y, pts):
        best = np.full(X.shape, 1e12); tbest = np.zeros(X.shape)
        acc = 0.0
        for i in range(len(pts) - 1):
            A = pts[i]; B = pts[i + 1]; AB = B - A; L = float(np.hypot(*AB))
            t = np.clip(((X - A[0]) * AB[0] + (Y - A[1]) * AB[1]) / (L * L), 0, 1)
            if i == 0:   # let t go negative seaward of the mouth
                t = np.minimum(((X - A[0]) * AB[0] + (Y - A[1]) * AB[1]) / (L * L), 1)
            px = A[0] + t * AB[0]; py = A[1] + t * AB[1]
            d = np.hypot(X - px, Y - py)
            m = d < best
            best = np.where(m, d, best); tbest = np.where(m, acc + t * L, tbest)
            acc += L
        return best, tbest

    # ---------------------------------------------------------------- the height + class model on a block of points
    def evaluate(self, X, Y, S, D):
        """X, Y, S, D: 2-D arrays.  Returns height above LW (m) and a dict of class masks (0..1 floats)."""
        prof = self.prof
        shelf = prof(S, 1); bw = prof(S, 2); crest = prof(S, 3); cliff = prof(S, 4)
        h_sh = prof(S, 5) * (0.85 + 0.15 * self.sn(S, 180, 2, 5))
        w_sh = prof(S, 6) * (0.9 + 0.1 * self.sn(S, 140, 2, 6))
        # beyond the beach ends the flat narrows to a rocky platform under the cliffs
        flatw = 275.0 + 12.0 * self.sn(S, 400, 2, 7)          # 300 yd tidal flat (beach_profile.tidal_flat)
        masks = {}

        # ---- tidal flat and nearshore (d >= 0): linear 5.5 m over 275 m (cross_section_for_modelling) -------------
        dd = np.maximum(D, 0.0)
        z_flat = 5.5 * (1.0 - dd / flatw)
        below = dd - flatw
        z_flat = np.where(below > 0, -below / 70.0 - 0.000004 * below ** 2 * 10, z_flat)
        z_flat = np.maximum(z_flat, -14.0 + 2 * fbm(X, Y, 900, 2, seed=8))
        # gentle long undulation on the flat (no craters: the bombs fell inland - tidal_flat.cover)
        z_flat += 0.10 * fbm(X, Y, 70, 3, seed=9) * smoothstep(0, 30, dd)
        # sandbars and runnels near the low-water line, parallel to the shore (tidal_flat.features: 230-300 m, runnels
        # 0.5-1.5 m deep; troops stepped into chest-deep runnels)
        c_bar = 248.0 + 14.0 * self.sn(S, 260, 3, 10) + 6 * self.sn(S, 60, 2, 11)
        lam = 52.0 + 6 * self.sn(S, 300, 2, 12)
        win = smoothstep(150, 215, dd) * (1 - smoothstep(380, 470, dd))
        rip = np.clip(self.sn(S, 95, 3, 13) * 2.2 - 0.9, 0, 1)          # rip channels cut the bars
        amp = 0.62 * (1 - 0.85 * rip) * (0.8 + 0.2 * fbm(X, Y, 120, 2, seed=14))
        ph = 2 * np.pi * (dd - c_bar) / lam
        bar = np.cos(ph)
        bar = np.sign(bar) * np.abs(bar) ** 0.7                             # flatter bar tops, sharper troughs
        z_flat += amp * bar * win
        masks['bar'] = np.clip(bar * win * (1 - rip), 0, 1)
        # small apron of shingle spreading 3-6 m onto the sand
        apron = (1 - smoothstep(0, 5, dd)) * (D > -1)

        # ---- shingle bank (d in [-w_sh, 0]): up to 8 ft high, 15 yd wide (shingle_bank) ---------------------------
        # A real storm ridge: steep (25-30 deg) seaward face over the first ~3.5-4.5 m, a rounded crest with a small
        # storm berm, then a gentle back slope (shingle_bank: 'up to 8 ft high, 15 yd wide'; 'a ridge').
        u = np.clip(-D / w_sh, 0, 1.4)
        face = np.clip(h_sh / np.tan(np.radians(27.0)), 2.5, w_sh * 0.55) / w_sh      # face width / bank width
        shingle_prof = h_sh * (smoothstep(0.0, face, u) ** 0.85) * (1.0 - 0.10 * smoothstep(face * 1.2, 1.0, u))
        shingle_prof += 0.12 * h_sh * np.exp(-((u - face * 1.15) / 0.08) ** 2)          # storm berm on the crest
        shingle_prof -= 0.12 * h_sh * smoothstep(0.75, 1.2, u)
        z_sh = 5.5 + shingle_prof + 0.10 * fbm(X, Y, 9, 2, seed=15) * smoothstep(0.0, face, u)
        sh_top = 5.5 + h_sh * 0.88

        # ---- landward of the shingle ---------------------------------------------------------------------------------
        sW0, sW1 = self.wall_s
        wall = smoothstep(sW0 - 30, sW0, S) * (1 - smoothstep(sW1, sW1 + 30, S))     # west third: sea wall + road
        masonry = 1 - smoothstep(self.wall_masonry_end - 60, self.wall_masonry_end + 60, S)
        wall_top = np.where(masonry > 0.5, 9.0, 8.0) + 0.2 * self.sn(S, 200, 2, 16)
        wall_top = 8.0 + masonry * 1.0 + 0.2 * self.sn(S, 200, 2, 16)       # 6.7-9.2 m above LW (sea_wall)
        back = -D - w_sh                                                              # metres landward of the shingle
        road_z = wall_top - 0.25
        z_west = road_z + np.maximum(back - 9.0, 0) * 0.035 + 0.25 * fbm(X, Y, 40, 2, seed=17) * smoothstep(9, 20, back)
        # east two-thirds: low dune line, then the marsh / sand flat (6-8 m above LW) to the bluff foot
        dune_h = 1.3 + 0.6 * self.sn(S, 70, 3, 18)
        dune = dune_h * np.exp(-((back - 7.0) / 6.0) ** 2) * (1 - wall)
        marsh_z = 6.7 + 0.35 * fbm(X, Y, 60, 3, seed=19) + 0.4 * smoothstep(30, 200, back) * (back / 200.0)
        z_east = np.maximum(marsh_z, sh_top - 0.2 * smoothstep(0, 20, back)) + dune
        z_back = z_west * wall + z_east * (1 - wall)
        # at the cliffs (Charlie, east of WN60) the shingle runs straight into the cliff foot
        z_back = z_back * (1 - cliff) + (sh_top + 0.5) * cliff

        # ---- bluffs ----------------------------------------------------------------------------------------------------
        toe = shelf + (1 - cliff) * 4.0                                 # metres landward of the shingle crest
        bw_eff = bw * (1 - 0.55 * cliff)
        v = np.clip((back - toe) / bw_eff, -1, 3)
        steep = 1.0 + 1.6 * cliff
        # convex crest, concave foot, steeper at the cliffs; broken by gullies and spurs (bluffs.character)
        f = smoothstep(0, 1, np.clip(v, 0, 1))
        f = np.where(cliff > 0.5, f ** (1 / steep) * 0.5 + 0.5 * smoothstep(0.05, 0.6, np.clip(v, 0, 1)), f)
        # gullies run straight down the bluff: ridged noise stretched ~5:1 along the fall line (back), domain-warped
        # so they meander, deepest mid-slope and only where the face is steeper than ~15 deg (bluffs.character:
        # 'broken by gullies and spurs')
        wx = 18.0 * fbm(X, Y, 60, 2, seed=40)
        gully_n = ridged((S + wx) * 4.5, back, 110, 3, seed=20)
        gully = np.clip((gully_n - 0.58) * 2.6, 0, 1) ** 1.3
        broken = 0.45 + 0.55 * smoothstep(0, 40, shelf)                # Easy Red broken, Vierville cleaner
        crest_n = crest + 4.0 * fbm(X, Y, 300, 3, seed=21)
        z_base = np.maximum(z_back, sh_top)
        rise = (crest_n - z_base)
        steep_k = smoothstep(0.22, 0.45, rise / np.maximum(bw_eff, 1.0))             # mean face slope 12-24 deg
        z_bluff = z_base + rise * f
        vm = np.sin(np.pi * np.clip(v, 0, 1))
        g_depth = gully * (2.5 + 4.0 * steep_k) * broken * vm * (1 - 0.7 * cliff)
        z_bluff -= g_depth
        # spurs between the gullies: slight convex noses
        z_bluff += 1.5 * fbm(X, Y, 35, 3, seed=22) * vm
        # landslip scars: a few raw, concave bites out of the steeper faces (one candidate per 160 m of bluff)
        scar = np.zeros_like(S)
        cs = np.floor(S / 160.0)
        for o in (-1.0, 0.0, 1.0):
            c = cs + o
            pr = _hash(c.astype(np.int64), np.full(c.shape, 5, np.int64), 41)
            sc_s = (c + 0.2 + 0.6 * _hash(c.astype(np.int64), np.full(c.shape, 6, np.int64), 42)) * 160.0
            sc_v = 0.3 + 0.4 * _hash(c.astype(np.int64), np.full(c.shape, 7, np.int64), 43)
            rr = np.sqrt(((S - sc_s) / 14.0) ** 2 + ((v - sc_v) * bw_eff / 22.0) ** 2) \
                + 0.25 * fbm(X, Y, 8, 2, seed=44)
            scar = np.maximum(scar, (pr < 0.4) * (1 - smoothstep(0.7, 1.0, rr)) * steep_k)
        z_bluff -= scar * 1.6 * vm
        # footpaths up the bluff (assault.md: troops climbed by paths and gullies between the draws): zig-zags in
        # (s, v), one every ~420 m where the face is not a cliff
        path = np.zeros_like(S)
        cp = np.floor(S / 420.0)
        for o in (-1.0, 0.0, 1.0):
            c = cp + o
            p_s = (c + 0.3 + 0.4 * _hash(c.astype(np.int64), np.full(c.shape, 8, np.int64), 45)) * 420.0
            zig = 18.0 * (2 * np.abs(((v * 3.0 + 0.25) % 1.0) - 0.5) * 2 - 1)        # 3 legs up the face
            dpath = np.abs(S - (p_s + zig))
            path = np.maximum(path, (1 - smoothstep(0.6, 1.8, dpath)) * smoothstep(-0.05, 0.05, v)
                              * (1 - smoothstep(1.0, 1.1, v)) * (cliff < 0.4))
        z_bluff -= path * 0.25
        # plateau inland of the crest: gentle rise and rolling fields
        plat = crest_n + np.maximum(back - toe - bw_eff, 0) * 0.006 + 3.0 * fbm(X, Y, 700, 3, seed=23) * \
            smoothstep(0, 300, back - toe - bw_eff)
        z_land = np.where(v >= 1, plat, z_bluff)
        z_land = np.where(back < toe, z_back, z_land)

        # ---- combine sea side and land side ----------------------------------------------------------------------------
        z = np.where(D >= 0, z_flat, z_sh)
        z = np.where(D >= 0, z_flat + (sh_top - z_flat) * 0 + apron * 0.12, z)
        landward = -D > w_sh * 0.95
        z = np.where(landward, np.maximum(z_land, z_sh * smoothstep(1.4, 0.9, u) + z_land * smoothstep(0.9, 1.4, u)), z)
        z = np.where(landward & (wall < 0.5), np.maximum(z, z_land), z)
        # sea wall foot: road level directly behind the shingle
        wall_zone = (wall > 0.5) & (back > -0.5) & (back < 10)
        z = np.where(wall_zone, np.maximum(z_sh, road_z), z)

        # ---- draws (valleys cut through the bluff) -------------------------------------------------------------------
        draw_mask = np.zeros_like(z); road_mask = np.zeros_like(z); wood = np.zeros_like(z)
        for dr in self.draws:
            r, t = self._polyline_dist(X, Y, dr['pts'])
            L = dr['length']
            tt = np.clip(t / L, 0, 1.2)
            w_half = dr['w0'] + (dr['w1'] - dr['w0']) * smoothstep(0, 0.7, tt)
            w_half = w_half * (1 + 0.25 * self.sn(t, 80, 2, 24))
            floor0 = 7.2
            floor = floor0 + (np.interp(t, [0, L], [0, 1]) ** 1.4) * 38.0 + np.maximum(t - L, 0) * 0.15
            wob = 0.4 * fbm(X, Y, 25, 2, seed=25)
            rr = np.maximum(r - w_half, 0)
            side = dr['slope'] * (1 + 0.3 * fbm(X, Y, 60, 2, seed=26))
            zv = floor + wob + side * (np.sqrt(rr * rr + 20.0 ** 2) - 20.0)      # rounded valley floor
            act = smoothstep(-80, 10, t) * (1 - smoothstep(L + 150, L + 450, t))
            zv = np.where(act > 0, zv + (1 - act) * 200, 1e4)
            zc = smin(z, zv, 7.0)
            z = np.where(back > w_sh + 2, np.minimum(z, zc), z)
            dm = (1 - smoothstep(w_half * 0.9, w_half * 1.6 + 30, r)) * act * (back > w_sh)
            draw_mask = np.maximum(draw_mask, dm)
            rm = (1 - smoothstep(3.0, 4.5, r)) * smoothstep(-5, 20, back - w_sh) * (t < L + 300)
            road_mask = np.maximum(road_mask, rm)
            # draws partly wooded (bluffs.character): copses on the valley sides
            wn = fbm(X, Y, 45, 3, seed=27)
            wood = np.maximum(wood, (wn > 0.05) * (r > w_half * 0.45) * dm * (1 - smoothstep(L * 0.9, L * 1.3, t)))

        # ---- anti-tank ditches ------------------------------------------------------------------------------------------
        ditch = np.zeros_like(z)
        for s0, s1, dpos in self.ditches:
            inside = smoothstep(s0 - 3, s0 + 3, S) * (1 - smoothstep(s1 - 3, s1 + 3, S))
            dist = np.abs(D - (dpos - w_sh))
            prof_d = 1 - smoothstep(1.2, 3.4, dist)               # ~2.5 m bottom, ~7 m top; 2.5 m deep
            z = z - 2.5 * prof_d * inside
            ditch = np.maximum(ditch, (1 - smoothstep(1.0, 4.5, dist)) * inside)

        # ---- fields and hedgerows (inland of the bluff crest, outside draws/villages) --------------------------------
        bid, edge = self._fields(X, Y)
        plateau = smoothstep(toe + bw_eff - 10, toe + bw_eff + 40, back) * (1 - draw_mask)
        vill = np.zeros_like(z)
        for name, (c, rad) in self.villages.items():
            dv = np.hypot(X - c[0], Y - c[1]) / rad
            vill = np.maximum(vill, (1 - smoothstep(0.75, 1.15, dv + 0.25 * fbm(X, Y, 90, 2, seed=28))))
        hedge = (1 - smoothstep(2.0, 5.0, edge)) * plateau
        z = z + hedge * 1.0 * (1 - vill)                          # hedgerow banks ~1 m
        fieldrand = _hash(bid, bid * 7 + 3, 29)

        # ---- beach road and inland roads --------------------------------------------------------------------------------
        wall_road = wall * (back > 0.3) * (back < 8.5)
        road_mask = np.maximum(road_mask, wall_road)

        # ---- classes ------------------------------------------------------------------------------------------------------
        masks['shingle'] = np.clip(((D < 0.5) & (-D < w_sh * 1.05)) * 1.0 + apron * 0.6, 0, 1) * (1 - wall_zone)
        masks['road'] = np.clip(road_mask, 0, 1)
        masks['dune'] = np.clip(smoothstep(1.0, 3.0, back) * (1 - smoothstep(13, 22, back)) * (1 - wall), 0, 1)
        marsh_n = fbm(X, Y, 50, 3, seed=30)
        masks['marsh'] = np.clip(smoothstep(16, 30, back) * (1 - smoothstep(toe - 5, toe + 15, back)) * (1 - wall)
                                 * smoothstep(-0.2, 0.3, marsh_n + 0.2), 0, 1)
        bluffm = smoothstep(toe - 8, toe + 4, back) * (1 - plateau)
        masks['bluff'] = np.clip(np.maximum(bluffm, draw_mask * 0.8) * (1 - masks['road']), 0, 1)
        masks['field'] = np.clip(plateau * (1 - hedge) * (1 - vill * 0.8), 0, 1)
        masks['hedge'] = np.clip(hedge * (1 - vill), 0, 1)
        masks['fieldrand'] = fieldrand
        masks['wood'] = np.clip(wood, 0, 1)
        masks['village'] = vill
        masks['ditch'] = ditch
        masks['rock'] = np.clip(cliff * smoothstep(toe - 2, toe + 3, back) * (1 - smoothstep(toe + bw_eff * 0.9,
                                                                                               toe + bw_eff * 1.1, back)), 0, 1)
        # vegetation types on the rough ground (species unsourced: gorse, bracken, bramble plausible - bluffs.vegetation)
        g = fbm(X, Y, 28, 4, seed=31); b = fbm(X, Y, 40, 4, seed=32); bare = fbm(X, Y, 18, 3, seed=33)
        rough = masks['bluff'] + masks['dune'] * 0.3
        masks['gorse'] = np.clip(smoothstep(0.15, 0.4, g) * rough * (1 - masks['rock']), 0, 1)
        masks['bracken'] = np.clip(smoothstep(0.05, 0.35, b) * rough * (1 - masks['gorse']) * (1 - masks['rock']), 0, 1)
        masks['bare'] = np.clip(smoothstep(0.35, 0.6, bare) * rough + smoothstep(0.35, 0.8, gully) * 0.75 * bluffm
                                + scar * bluffm + path * 0.9 * bluffm, 0, 1)
        masks['gorse'] = masks['gorse'] * (1 - smoothstep(0.3, 0.7, scar + path))
        # grass-fire burn scars (smoke_dust.grass_fires); world.set_time scales how much of this has burnt
        f0, f1 = self.fire_s
        fz = smoothstep(f0 - 100, f0 + 100, S) * (1 - smoothstep(f1 - 100, f1 + 100, S))
        bn = fbm(X, Y, 70, 4, seed=34)
        burnt = smoothstep(-0.05, 0.25, bn + 0.15 * fz) * fz * masks['bluff']
        burnt += smoothstep(0.45, 0.6, bn) * masks['bluff'] * 0.8 * (1 - fz)      # scattered shell-fire patches
        masks['burnt'] = np.clip(burnt, 0, 1)
        masks['wall'] = wall * (1 - cliff)
        return z, masks


# ---------------------------------------------------------------------------------------------------------- baking / cache
MASK_NAMES = ['shingle', 'road', 'dune', 'marsh', 'bluff', 'field', 'hedge', 'fieldrand', 'wood', 'village', 'ditch',
              'rock', 'gorse', 'bracken', 'bare', 'burnt', 'bar', 'cav']


def cache_root():
    return os.path.join(os.path.abspath(os.path.expanduser(os.environ.get('OMAHA_CACHE', '~/.cache/omaha-film'))), 'world')


def _blur(a, r):
    """Box blur (radius r cells) with edge clamp, separable, via cumulative sums."""
    out = a.astype(np.float64)
    for ax in (0, 1):
        pad = [(0, 0), (0, 0)]; pad[ax] = (r + 1, r)
        p = np.pad(out, pad, mode='edge')
        c = np.cumsum(p, axis=ax)
        if ax == 0:
            out = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
        else:
            out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return out


def bake(verbose=True):
    """Evaluate the model on the full grids.  Returns (H [ny, nx] float32 metres MSL, M [k, ny2, nx2] uint8)."""
    import time
    t0 = time.time()
    m = Model()
    nx = int(round((X1 - X0) / STEP_H)) + 1; ny = int(round((Y1 - Y0) / STEP_H)) + 1
    xs = X0 + np.arange(nx) * STEP_H; ys = Y0 + np.arange(ny) * STEP_H
    # (s, d) on a 10 m grid, then bilinear to 2 m
    c = 10.0
    cxs = np.arange(X0 - c, X1 + 2 * c, c); cys = np.arange(Y0 - c, Y1 + 2 * c, c)
    CX, CY = np.meshgrid(cxs, cys)
    cS, cD = m.shore.project(CX, CY, fine=True)
    if verbose:
        print(f'[terrain] s,d field {cS.shape} in {time.time() - t0:.1f}s')
    H = np.empty((ny, nx), np.float32)
    M = np.zeros((len(MASK_NAMES), (ny + 1) // 2, (nx + 1) // 2), np.uint8)
    fx = (xs - cxs[0]) / c
    ix0 = np.floor(fx).astype(int); wx = fx - ix0
    rows = 160
    for j0 in range(0, ny, rows):
        j1 = min(ny, j0 + rows)
        yy = ys[j0:j1]
        fy = (yy - cys[0]) / c
        iy0 = np.floor(fy).astype(int); wy = (fy - iy0)[:, None]

        def bil(F):
            a = F[iy0][:, ix0]; b = F[iy0][:, ix0 + 1]; cc = F[iy0 + 1][:, ix0]; d = F[iy0 + 1][:, ix0 + 1]
            return (a * (1 - wx) + b * wx) * (1 - wy) + (cc * (1 - wx) + d * wx) * wy
        S = bil(cS); D = bil(cD)
        X, Y = np.meshgrid(xs, yy)
        z, masks = m.evaluate(X, Y, S, D)
        H[j0:j1] = geo.lw_to_msl(z)
        jj = np.arange(j0, j1)
        sel = (jj % 2) == 0
        for k, nm in enumerate(MASK_NAMES):
            if nm in masks:
                M[k, jj[sel] // 2] = np.clip(masks[nm][sel][:, ::2] * 255 + 0.5, 0, 255).astype(np.uint8)
        if verbose and (j0 // rows) % 6 == 0:
            print(f'[terrain] rows {j0}/{ny}  {time.time() - t0:.1f}s')
    # cavity (local hollows: puddles, runnels) from the 2 m heights: H - blur(H, 10 m)
    cav = H.astype(np.float64) - _blur(H, 5)
    M[MASK_NAMES.index('cav')] = np.clip(128 + cav[::2, ::2] * 160, 0, 255).astype(np.uint8)
    if verbose:
        print(f'[terrain] baked {nx}x{ny} in {time.time() - t0:.1f}s')
    return H, M, m


_CACHE = {}


def load(force=False):
    """Cached (H, M, model).  The cache key is MODEL_VERSION + a hash of this whole file and geo.py, so any change to
    the model code re-bakes.  Safe for several render processes at once (one per shot on the Mac): the bake is written
    to a temporary name and renamed atomically under an exclusive lock, readers never see a half-written file, and
    stale bakes are only pruned when they are more than two days old."""
    if 'H' in _CACHE and not force:
        return _CACHE['H'], _CACHE['M'], _CACHE['model']
    src = open(os.path.abspath(__file__).replace('.pyc', '.py'), 'rb').read()
    try:
        src += open(os.path.abspath(geo.__file__).replace('.pyc', '.py'), 'rb').read()
    except Exception as e:
        print('[terrain] geo source not hashed:', e)
    key = MODEL_VERSION + '-' + hashlib.sha1(src).hexdigest()[:10]
    root = cache_root(); os.makedirs(root, exist_ok=True)
    path = os.path.join(root, f'terrain-{key}.npz')

    def read():
        z = np.load(path)
        return z['H'], z['M']
    H = M = None
    if os.path.exists(path) and not force:
        try:
            H, M = read()
        except Exception as e:
            print('[terrain] unreadable cache, re-baking:', e)
    if H is None:
        lock = open(path + '.lock', 'w')
        try:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)                 # another process may be baking the same key
        except Exception as e:
            print('[terrain] no file lock:', e)
        try:
            if os.path.exists(path) and not force:
                H, M = read()
            else:
                H, M, _ = bake()
                tmp = path + f'.tmp{os.getpid()}.npz'
                np.savez(tmp, H=H, M=M)
                os.replace(tmp, path)
        finally:
            lock.close()
        import time
        for f in os.listdir(root):                          # prune old bakes (by age: others may be using them)
            fp = os.path.join(root, f)
            if f.startswith('terrain-') and not f.startswith(f'terrain-{key}'):
                try:
                    if time.time() - os.path.getmtime(fp) > 2 * 86400:
                        os.remove(fp)
                except OSError:
                    pass
    model = Model()
    _CACHE.update(H=H, M=M, model=model)
    return H, M, model


def sample_grid(G, x, y, x0, y0, step):
    """Bilinear sample of grid G (rows = y) at arrays x, y; clamps outside."""
    x = np.asarray(x, dtype=np.float64); y = np.asarray(y, dtype=np.float64)
    ny, nx = G.shape
    fx = np.clip((x - x0) / step, 0, nx - 1.001); fy = np.clip((y - y0) / step, 0, ny - 1.001)
    ix = np.floor(fx).astype(np.int64); iy = np.floor(fy).astype(np.int64)
    wx = fx - ix; wy = fy - iy
    a = G[iy, ix]; b = G[iy, ix + 1]; c = G[iy + 1, ix]; d = G[iy + 1, ix + 1]
    return (a * (1 - wx) + b * wx) * (1 - wy) + (c * (1 - wx) + d * wx) * wy
