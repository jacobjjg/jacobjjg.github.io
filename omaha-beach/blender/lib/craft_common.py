"""craft_common.py - shared pieces for craft.py / craft_*.py: the Craft handle, hull lofting, LOD tables, small
fittings (cleats, bitts, vents, sheaves, guns) and the US Browning .30 cal M1919.  See craft.py for the README."""
import math, os, sys
import bpy
from mathutils import Vector, Matrix, Euler

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs

LODS = ('hero', 'mid', 'far')


def seg(lod, hero, mid, far=None):
    """Pick a segment count / detail value by LOD."""
    return {'hero': hero, 'mid': mid, 'far': far if far is not None else max(3, mid // 2)}[lod]


class Craft:
    """Handle returned by every builder.
      root      empty at the design waterline, midships (+Y bow, +Z up, +X starboard); move / key this.
      parts     {name: object}
      pivots    {name: empty}  animated joints (e.g. 'ramp' - rotate about local X; 0 = up / closed)
      info      dict: kind, length, beam, draft, bow_local, stern_local, half_beam, prop_local (for fx / wakes)
      proxy     closed hull proxy (sea cutter) or None"""

    def __init__(self, kind, root, info):
        self.kind = kind
        self.root = root
        self.parts = {}
        self.pivots = {}
        self.info = info
        self.proxy = None

    def __repr__(self):
        return f'<Craft {self.kind} {self.root.name}>'

    @property
    def objects(self):
        out = []
        stack = [self.root]
        while stack:
            o = stack.pop()
            out.append(o)
            stack.extend(o.children)
        return out


def new_root(kind, name, coll, info):
    root = hs.empty(name, coll, size=1.0, kind='ARROWS')
    root['omaha_craft'] = kind
    for k, v in info.items():
        if isinstance(v, (int, float, str)):
            root[k] = v
        elif isinstance(v, (tuple, list)) and all(isinstance(t, (int, float)) for t in v):
            root[k] = list(v)
    hs.init_state(root)
    return Craft(kind, root, dict(info, kind=kind))


def attach(c, name, ob, parent=None, state=True):
    ob.parent = parent or c.root
    c.parts[name] = ob
    if state:
        hs.init_state(ob)
    return ob


# ====================================================================================================== hull lofting
def section(hg, zg, hc, zc, zk, n_side=3, n_bot=3, chine_r=0.0, bulge=0.0, tumble=0.0, keel_w=0.0):
    """Half-section, starboard (x >= 0), from the gunwale down to the keel centre.
      hg, zg: gunwale half-breadth / height;  hc, zc: chine (hard chine) or the turn of the bilge (round bilge, with
      chine_r > 0: the side runs down to zc + chine_r, an arc of that radius turns onto the bottom at height zc);
      zk: keel at the centre-line; bulge bows the side outward (m at mid-height, e.g. torpedo bulges); tumble pulls
      the gunwale inboard; keel_w: half-width of a flat keel strip."""
    pts = []
    z_side_end = zc + chine_r if chine_r > 0 else zc
    for i in range(n_side):
        t = i / n_side
        x = hg + (hc - hg) * t + bulge * math.sin(math.pi * t)
        z = zg + (z_side_end - zg) * t
        pts.append((x - tumble * (1 - t) ** 2, z))
    if chine_r > 0:
        cx, cz = hc - chine_r, zc + chine_r
        for i in range(0, 6):
            a = -(math.pi * 0.5) * i / 5
            pts.append((cx + chine_r * math.cos(a), cz + chine_r * math.sin(a)))
    else:
        pts.append((hc, zc))
    lx, lz = pts[-1]
    for i in range(1, n_bot):
        t = i / n_bot
        x = keel_w + (lx - keel_w) * (1 - t)
        pts.append((x, lz + (zk - lz) * (t ** 0.85)))
    if keel_w > 0:
        pts.append((keel_w, zk))
    pts.append((0.0, zk))
    return pts


def ring_from_half(half, y):
    """Mirror a starboard half-section (gunwale -> keel) into one ring at station y:
    starboard gunwale -> keel -> port gunwale (open at the top)."""
    s = [(x, y, z) for x, z in half]
    p = [(-x, y, z) for x, z in reversed(half[:-1])]
    return s + p


def hull_rings(stations):
    """stations: list of (y, dict(hg, zg, hc, zc, zk, ...)) -> rings for MB.loft (open at the top)."""
    return [ring_from_half(section(**st), y) for y, st in stations]


def lerp_station(a, b, t):
    return {k: a[k] + (b[k] - a[k]) * t if isinstance(a[k], (int, float)) else a[k] for k in a}


def interp_stations(keys, ys):
    """keys: sorted list of (y, station dict).  Return stations at ys (smoothstep between keys)."""
    out = []
    for y in ys:
        if y <= keys[0][0]:
            out.append((y, dict(keys[0][1]))); continue
        if y >= keys[-1][0]:
            out.append((y, dict(keys[-1][1]))); continue
        for (y0, s0), (y1, s1) in zip(keys, keys[1:]):
            if y0 <= y <= y1:
                t = (y - y0) / (y1 - y0)
                t = t * t * (3 - 2 * t)
                out.append((y, lerp_station(s0, s1, t)))
                break
    return out


def proxy_from_rings(name, rings, coll, top_z=None):
    """Closed sea-cutter proxy from hull rings (caps both ends and the top)."""
    mb = hs.MB()
    R = rings
    if top_z is not None:
        R = [[(x, y, min(z, top_z)) for x, y, z in r] for r in rings]
    mb.loft(R, 'p', closed=True, caps=(True, True))
    ob = mb.build(name, coll, {'p': None}, smooth=None)
    hs.hide_from_camera(ob)
    ob.display_type = 'WIRE'
    return ob


# ====================================================================================================== fittings
def cleat(mb, c, key, yaw=0.0, L=0.22):
    M = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z')
    mb.box((0, 0, 0.025), (0.05, 0.08, 0.05), key, M)
    mb.box((0, 0, 0.06), (0.035, L, 0.03), key, M)


def bitt(mb, c, key, r=0.06, h=0.25, spacing=0.3, yaw=0.0):
    M = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z')
    mb.box((0, 0, 0.015), (spacing + 2.5 * r, 2.5 * r, 0.03), key, M)
    for s in (-0.5, 0.5):
        mb.cyl((s * spacing, 0, 0), (s * spacing, 0, h), r, key, seg=10, M=M)
        mb.cyl((s * spacing, 0, h), (s * spacing, 0, h + 0.02), r * 1.25, key, seg=10, M=M)


def mushroom_vent(mb, c, key, r=0.08, h=0.25):
    mb.cyl(c, (c[0], c[1], c[2] + h), r, key, seg=12)
    mb.cyl((c[0], c[1], c[2] + h), (c[0], c[1], c[2] + h + 0.05), r * 1.6, key, r2=r * 1.3, seg=12)


def cowl_vent(mb, c, key, r=0.12, h=0.6, yaw=0.0):
    """Ship's cowl ventilator: a pipe with a bell mouth turned to face yaw."""
    M = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z')
    mb.cyl((0, 0, 0), (0, 0, h), r, key, seg=12, M=M)
    path = [(0, math.sin(a) * r * 1.6 - 0 * r, h + (1 - math.cos(a)) * r * 1.6) for a in
            [i * (math.pi / 2) / 4 for i in range(5)]]
    mb.tube(path, lambda i: r * (1 + 0.15 * i), key, seg=12, caps=False, M=M)


def sheave(mb, c, axis, r, key, w=0.04):
    a = Vector(c) - Vector(axis) * (w / 2)
    b = Vector(c) + Vector(axis) * (w / 2)
    mb.cyl(a, b, r, key, seg=14)
    mb.cyl(a - Vector(axis) * 0.01, b + Vector(axis) * 0.01, r * 0.3, key, seg=8)


def pad_eye(mb, c, key, normal=(0, 0, 1), r=0.04):
    n = Vector(normal).normalized()
    x = n.orthogonal().normalized()
    y = n.cross(x)
    R = Matrix((x, n, y)).transposed().to_4x4()
    R.translation = Vector(c) + n * r
    mb.box((0, -r * 0.8, 0), (r * 2.2, 0.02, 0.015), key, R)
    mb.torus((0, 0, 0), r, 0.008, key, seg=10, seg2=5, M=R @ Matrix.Rotation(math.pi / 2, 4, 'X'))


def handrail(mb, pts, h, key, r=0.016, post_every=1):
    top = [(p[0], p[1], p[2] + h) for p in pts]
    mb.tube(top, r, key, seg=6)
    mb.tube([(p[0], p[1], p[2] + h * 0.5) for p in pts], r * 0.7, key, seg=6)
    for i, p in enumerate(pts):
        if i % post_every == 0 or i == len(pts) - 1:
            mb.cyl(p, top[i], r, key, seg=6)


def rails_along(mb, p0, p1, h, key, spacing=1.5, r=0.014, courses=2):
    p0, p1 = Vector(p0), Vector(p1)
    n = max(1, int((p1 - p0).length / spacing))
    pts = [tuple(p0.lerp(p1, i / n)) for i in range(n + 1)]
    for k in range(1, courses + 1):
        z = h * k / courses
        mb.tube([(p[0], p[1], p[2] + z) for p in pts], r, key, seg=6, caps=False)
    for p in pts:
        mb.cyl(p, (p[0], p[1], p[2] + h), r, key, seg=6)


# ====================================================================================================== .30 cal M1919
def m1919(mb, M, gun, mount, lod='hero', belt=True):
    """Browning M1919A4 .30 cal on a pintle cradle.  Local frame: muzzle +Y, origin at the pintle pivot.
    Real sizes: 1.04 m long, receiver ~0.16 high x 0.06 wide, perforated barrel jacket ~0.6 m, ammunition box
    250 rounds (forces.json usWeapons M1919A4)."""
    s = seg(lod, 16, 10, 6)
    mb.box((0, -0.10, 0.10), (0.065, 0.42, 0.13), gun, M)                     # receiver
    mb.box((0, 0.02, 0.18), (0.07, 0.16, 0.03), gun, M)                       # top cover
    mb.box((0, -0.33, 0.07), (0.05, 0.06, 0.08), gun, M)                      # back plate
    mb.box((0, -0.37, 0.03), (0.03, 0.05, 0.11), gun, M @ Matrix.Rotation(0.35, 4, 'X'))   # pistol grip
    mb.cyl((0, 0.11, 0.11), (0, 0.70, 0.11), 0.026, gun, seg=s, M=M)          # jacket
    if lod == 'hero':
        for i in range(10):                                                    # jacket perforation rings (dark)
            y = 0.16 + i * 0.05
            mb.cyl((0, y, 0.11), (0, y + 0.018, 0.11), 0.0268, mount, seg=s, caps=False, M=M)
    mb.cyl((0, 0.70, 0.11), (0, 0.78, 0.11), 0.012, gun, seg=8, M=M)          # muzzle / booster
    mb.cyl((0, 0.78, 0.11), (0, 0.80, 0.11), 0.018, gun, seg=8, M=M)
    mb.box((0, -0.02, 0.02), (0.05, 0.10, 0.06), mount, M)                    # cradle
    mb.cyl((0, 0, -0.02), (0, 0, -0.30), 0.022, mount, seg=10, M=M)           # pintle
    # ammunition box hanging on the left side
    mb.box((-0.11, -0.04, 0.03), (0.10, 0.27, 0.18), mount, M)
    if belt and lod != 'far':
        mb.box((-0.055, -0.02, 0.12), (0.06, 0.05, 0.012), gun, M)            # belt entering the feedway


def ring_mount(mb, c, key, r=0.38, h=0.05):
    mb.disc_ring(c, r - 0.03, r, 0, h, key, seg=28)
