"""world_houses.py - Norman houses, beach villas, ruins and the village church for the Omaha world (see world.py README).

README
======
    import world_houses as wh
    coll = wh.building_protos(lod)      # 'proto_buildings' collection; wh.PROTO[name] -> instance index
    wh.GROUPS['beach'] ...              # weighted prototype choices used by world_props.build_structures

What a prototype has (all procedural; origin at the lowest ground corner, +Y = street / sea front):
  * walls built as facades with real openings: window and door REVEALS (0.3-0.4 m deep), a dark interior plane
    behind, glazing bars, stone sills and lintels, wooden shutters (open at random angles, some missing or hanging),
    quoins on stone houses;
  * roofs: hipped or gabled, 0.4 m overhang, slate or flat clay tiles ('tuiles plates'), ridge tiles, cast-iron
    gutters and down-pipes, chimneys with pots;
  * a low garden / yard wall around the plot with a gate gap (beach villas and village houses);
  * ruin states (behind_sea_wall: most beach-road villas were demolished for fields of fire or fortified by June
    1944; Vierville / St-Laurent were shelled on the morning): 'damaged' (shell holes punched through the walls,
    part of the roof stripped to the rafters, rubble apron), 'shell' (roofless, burnt-out, jagged wall tops, soot),
    'rubble' (stumps of walls and heaps);
  * weathering in the materials by height: rising damp and splash dirt at the foot, rain streaks under sills,
    render fallen away in patches showing the rubble stone, lichen on roofs, soot above the windows of burnt shells.
Sourced: defences.json behind_sea_wall (villas behind the wall, many demolished / some fortified); bluffs.character
(houses up the D-1 / D-3 roads).  Everything else (styles, sizes, colours) is a plausible 1940s Bessin vernacular,
not sourced to specific buildings.
"""
import math, os, sys, random
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
from nb import new_material

# material slots
M_WALL, M_ROOF, M_RUBBLE, M_DARK, M_SHUTTER, M_TRIM, M_WOOD, M_METAL = range(8)


# ============================================================================================ low-level mesh helpers
def _quad(bm, vs, mat):
    try:
        f = bm.faces.new([bm.verts.new(v) for v in vs])
        f.material_index = mat
        return f
    except ValueError:
        return None


def _box(bm, c, size, mat, R=None):
    g = bmesh.ops.create_cube(bm, size=1.0)
    R = R or Matrix.Identity(3)
    for v in g['verts']:
        v.co = Vector(c) + R @ Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    for f in {f for v in g['verts'] for f in v.link_faces}:
        f.material_index = mat


def _cyl(bm, a, b, r, seg, mat, r2=None):
    a = Vector(a); b = Vector(b); ax = b - a; L = ax.length
    if L < 1e-6:
        return
    q = ax.normalized().to_track_quat('Z', 'Y')
    g = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=L)
    for v in g['verts']:
        v.co = a + q @ (v.co + Vector((0, 0, L / 2)))
    for f in {f for v in g['verts'] for f in v.link_faces}:
        f.material_index = mat


# ============================================================================================ facade
def facade(bm, o, u, n, W, Hh, openings, rnd, ruin=0.0, top=None, stone=False):
    """A wall face from o along u (unit) for W m, up to Hh m, outward normal n, with rectangular openings
    [(x0, x1, z0, z1, kind)], kind 'win' | 'door' | 'hole' (shell hole) | 'gap'.  top(x) optional jagged top."""
    o = Vector(o); u = Vector(u); n = Vector(n); up = Vector((0, 0, 1))
    P = lambda x, z, d=0.0: o + u * x + up * z - n * d
    xs = sorted(set([0.0, W] + [a for op in openings for a in op[:2]]))
    zs = sorted(set([0.0, Hh] + [a for op in openings for a in op[2:4]]))
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            cx = (xs[i] + xs[i + 1]) / 2; cz = (zs[j] + zs[j + 1]) / 2
            if any(op[0] < cx < op[1] and op[2] < cz < op[3] for op in openings):
                continue
            z1 = zs[j + 1]
            if top is not None and z1 >= Hh - 1e-6:
                # jagged ruin top: split the top cell per 0.5 m column
                nx = max(1, int((xs[i + 1] - xs[i]) / 0.5))
                for k in range(nx):
                    xa = xs[i] + (xs[i + 1] - xs[i]) * k / nx; xb = xs[i] + (xs[i + 1] - xs[i]) * (k + 1) / nx
                    ta, tb = min(Hh, top(xa)), min(Hh, top(xb))
                    if ta > zs[j] + 0.05 or tb > zs[j] + 0.05:
                        _quad(bm, [P(xa, zs[j]), P(xb, zs[j]), P(xb, max(tb, zs[j])), P(xa, max(ta, zs[j]))], M_WALL)
                        # wall thickness on the broken top
                        _quad(bm, [P(xa, max(ta, zs[j])), P(xb, max(tb, zs[j])), P(xb, max(tb, zs[j]), 0.45),
                                   P(xa, max(ta, zs[j]), 0.45)], M_RUBBLE)
                continue
            _quad(bm, [P(xs[i], zs[j]), P(xs[i + 1], zs[j]), P(xs[i + 1], z1), P(xs[i], z1)], M_WALL)
    for (x0, x1, z0, z1, kind) in openings:
        dep = 0.38 if kind != 'hole' else 0.5
        rmat = M_TRIM if (stone or kind in ('win', 'door')) else M_WALL
        if kind == 'hole':
            rmat = M_RUBBLE
        # reveals
        _quad(bm, [P(x0, z0), P(x0, z1), P(x0, z1, dep), P(x0, z0, dep)], rmat)
        _quad(bm, [P(x1, z1), P(x1, z0), P(x1, z0, dep), P(x1, z1, dep)], rmat)
        _quad(bm, [P(x0, z1), P(x1, z1), P(x1, z1, dep), P(x0, z1, dep)], rmat)
        if z0 > 0.01:
            _quad(bm, [P(x1, z0), P(x0, z0), P(x0, z0, dep), P(x1, z0, dep)], rmat)
        # the dark room behind
        _quad(bm, [P(x0, z0, dep), P(x0, z1, dep), P(x1, z1, dep), P(x1, z0, dep)], M_DARK)
        if kind == 'win':
            broken = rnd.random() < 0.25 + 0.6 * ruin
            if not broken:                       # frame and glazing bars, set 12 cm into the reveal
                d = 0.12
                for xx in (x0 + 0.03, (x0 + x1) / 2, x1 - 0.03):
                    _box(bm, P(xx, (z0 + z1) / 2, d), (0.05, 0.05, z1 - z0), M_SHUTTER,
                         Matrix((u, n, up)).transposed())
                for k in range(1, 3):
                    zz = z0 + (z1 - z0) * k / 3
                    _box(bm, P((x0 + x1) / 2, zz, d), (x1 - x0, 0.04, 0.035), M_SHUTTER, Matrix((u, n, up)).transposed())
            # stone sill
            _box(bm, P((x0 + x1) / 2, z0 - 0.05, -0.04), (x1 - x0 + 0.16, 0.18, 0.08), M_TRIM,
                 Matrix((u, n, up)).transposed())
            # shutters: two leaves, open at random, some gone, some hanging from one hinge
            if rnd.random() < 0.85 - 0.5 * ruin:
                for side in (0, 1):
                    if rnd.random() < 0.12 + 0.3 * ruin:
                        continue
                    hx = x0 if side == 0 else x1
                    sgn = -1 if side == 0 else 1
                    ang = math.radians(rnd.uniform(95, 175))
                    wl = (x1 - x0) / 2
                    hang = rnd.random() < 0.08 + 0.3 * ruin
                    dvec = (u * sgn * math.cos(math.pi - ang) + n * math.sin(math.pi - ang)).normalized()
                    c = P(hx, (z0 + z1) / 2, -0.02) + dvec * wl / 2
                    R = Matrix((dvec, dvec.cross(up).normalized(), up)).transposed()
                    if hang:
                        R = Matrix.Rotation(math.radians(rnd.uniform(15, 35)) * sgn, 3, dvec.cross(up)) @ R
                        c = c - up * 0.15
                    _box(bm, c, (wl, 0.035, z1 - z0 + 0.02), M_SHUTTER, R)
        elif kind == 'door':
            if rnd.random() < 0.7 - 0.5 * ruin:
                _box(bm, P((x0 + x1) / 2, (z0 + z1) / 2, 0.2), (x1 - x0, 0.05, z1 - z0), M_SHUTTER,
                     Matrix((u, n, up)).transposed())
            _box(bm, P((x0 + x1) / 2, z1 + 0.1, -0.02), (x1 - x0 + 0.2, 0.08, 0.2), M_TRIM,
                 Matrix((u, n, up)).transposed())
        elif kind == 'hole':                     # rubble spilled out under a shell hole
            for k in range(int(6 + 8 * rnd.random())):
                c = P(rnd.uniform(x0 - 0.5, x1 + 0.5), 0.1, -rnd.uniform(0.1, 1.4))
                s = rnd.uniform(0.15, 0.45)
                _box(bm, c, (s, s * rnd.uniform(0.6, 1.2), s * 0.6), M_RUBBLE,
                     Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z'))
    if stone:                                    # dressed quoins at both corners
        for x in (0.15, W - 0.15):
            z = 0.0; k = 0
            while z < Hh - 0.3:
                h = 0.3
                if top is not None and z + h > top(x):
                    break
                _box(bm, P(x + (0.1 if k % 2 else -0.05) * (1 if x < W / 2 else -1), z + h / 2, -0.015),
                     (0.45 if k % 2 else 0.3, 0.05, h - 0.02), M_TRIM, Matrix((u, n, up)).transposed())
                z += h; k += 1


def _openings(W, storeys, eave, rnd, door=True, ruin=0.0, wide=False):
    ops = []
    bays = max(1, int(W / (3.2 if not wide else 4.5)))
    pitch = W / bays
    door_bay = rnd.randrange(bays) if door else -1
    for s in range(storeys):
        z0 = 0.9 + s * 2.9
        for b in range(bays):
            cx = (b + 0.5) * pitch
            if s == 0 and b == door_bay:
                ops.append((cx - 0.5, cx + 0.5, 0.15, 2.3, 'door'))
            else:
                if z0 + 1.45 < eave - 0.25:
                    ops.append((cx - 0.48, cx + 0.48, z0, z0 + 1.45, 'win'))
    if ruin > 0.2:     # shell holes punched through, clear of the windows
        for k in range(1 + int(rnd.random() * 2)):
            for _ in range(10):
                w = rnd.uniform(0.9, 2.4); h = rnd.uniform(0.8, 2.0)
                x0 = rnd.uniform(0.4, W - w - 0.4); z0 = rnd.uniform(0.6, max(0.7, eave - h - 0.3))
                if all(x0 + w < a - 0.15 or x0 > b + 0.15 or z0 + h < c - 0.15 or z0 > d + 0.15
                       for a, b, c, d, _ in ops):
                    ops.append((x0, x0 + w, z0, z0 + h, 'hole'))
                    break
    return ops


# ============================================================================================ roof
def roof(bm, w, d, z0, rh, hip, rnd, ruin=0.0, ov=0.4, th=0.12):
    """Hip or gable roof with overhang, slab thickness, ridge tiles and gutters; ruin strips a patch to the rafters."""
    x0, x1, y0, y1 = -w / 2 - ov, w / 2 + ov, -d / 2 - ov, d / 2 + ov
    zr = z0 + rh
    if hip:
        rx0, rx1 = -w / 2 + d / 2, w / 2 - d / 2
        if rx1 < rx0:
            rx0 = rx1 = 0.0
    else:
        rx0, rx1 = x0, x1
    ridge_a = Vector((rx0, 0, zr)); ridge_b = Vector((rx1, 0, zr))
    eave = [Vector((x0, y0, z0)), Vector((x1, y0, z0)), Vector((x1, y1, z0)), Vector((x0, y1, z0))]
    planes = [(eave[0], eave[1], ridge_b, ridge_a), (eave[2], eave[3], ridge_a, ridge_b)]
    if hip:
        planes += [(eave[1], eave[2], ridge_b), (eave[3], eave[0], ridge_a)]
    strip = None
    if ruin > 0.2:
        strip = (rnd.randrange(2), rnd.uniform(0.15, 0.55), rnd.uniform(0.3, 0.45))    # plane, u0, width
    up = Vector((0, 0, 1))
    for pi, pl in enumerate(planes):
        if len(pl) == 4 and strip is not None and strip[0] == pi:
            a, b, c, e = pl
            u0, uw = strip[1], strip[2]
            L = lambda t, p, q: p + (q - p) * t
            for (ta, tb) in ((0.0, u0), (u0 + uw, 1.0)):
                _quad(bm, [L(ta, a, b), L(tb, a, b), L(tb, e, c), L(ta, e, c)], M_ROOF)
            # exposed rafters / battens across the stripped patch
            n_r = int(uw * (b - a).length / 0.45)
            for k in range(n_r + 1):
                t = u0 + uw * k / max(n_r, 1)
                _cyl(bm, L(t, a, b) - up * 0.05, L(t, e, c) - up * 0.05, 0.05, 4, M_WOOD)
            for k in range(1, 6):
                s_ = k / 6
                _cyl(bm, L(s_, L(u0, a, b), L(u0, e, c)) - up * 0.02,
                     L(s_, L(u0 + uw, a, b), L(u0 + uw, e, c)) - up * 0.02, 0.02, 4, M_WOOD)
            continue
        if len(pl) == 4:
            _quad(bm, list(pl), M_ROOF)
        else:
            f = bm.faces.new([bm.verts.new(v) for v in pl]); f.material_index = M_ROOF
    # slab edge (fascia) all round
    for i in range(4):
        a, b = eave[i], eave[(i + 1) % 4]
        _quad(bm, [a, b, b - up * th, a - up * th], M_WOOD)
    if not hip:   # gable verges
        pass
    # ridge tiles (half-round) and gutters with a down-pipe
    if (ridge_b - ridge_a).length > 0.1:
        _cyl(bm, ridge_a + up * 0.03, ridge_b + up * 0.03, 0.09, 6, M_ROOF)
    if hip:
        for a, b in ((eave[0], ridge_a), (eave[1], ridge_b), (eave[2], ridge_b), (eave[3], ridge_a)):
            _cyl(bm, a + up * 0.02, b + up * 0.03, 0.07, 5, M_ROOF)
    for y in (y0, y1):
        if rnd.random() < 0.85 - 0.6 * ruin:
            _cyl(bm, (x0, y + (0.08 if y > 0 else -0.08), z0 - 0.06), (x1, y + (0.08 if y > 0 else -0.08), z0 - 0.06),
                 0.065, 6, M_METAL)
            px = x0 + 0.3 if rnd.random() < 0.5 else x1 - 0.3
            _cyl(bm, (px, y + (0.08 if y > 0 else -0.08), z0 - 0.06), (px, y * 0.92, 0.0), 0.045, 6, M_METAL)


def chimney(bm, x, y, z0, h, rnd):
    _box(bm, (x, y, z0 + h / 2), (0.65, 0.85, h), M_TRIM)
    _box(bm, (x, y, z0 + h + 0.06), (0.8, 1.0, 0.12), M_TRIM)
    for k in range(rnd.randrange(1, 3)):
        _cyl(bm, (x, y - 0.2 + 0.4 * k, z0 + h + 0.1), (x, y - 0.2 + 0.4 * k, z0 + h + 0.45), 0.1, 8, M_ROOF, 0.08)


# ============================================================================================ a building
def house(bm, w, d, storeys, rh, hip, rnd, ruin='intact', stone=False, garden=True, wide=False):
    """One building centred on the origin, front facing +Y.  ruin: 'intact' | 'damaged' | 'shell' | 'rubble'."""
    eave = 0.3 + storeys * 2.9 + 0.3
    r = {'intact': 0.0, 'damaged': 0.5, 'shell': 0.9, 'rubble': 1.0}[ruin]
    if ruin == 'rubble':
        for (cx, cy, sx, sy) in ((0, -d / 2 + 0.25, w, 0.5), (-w / 2 + 0.25, 0, 0.5, d), (w / 2 - 0.25, d * 0.2, 0.5,
                                                                                          d * 0.6)):
            hh = rnd.uniform(0.5, 2.2)
            _box(bm, (cx, cy, hh / 2 - 0.3), (sx, sy, hh + 0.6), M_WALL)
        for k in range(40):
            s = rnd.uniform(0.25, 0.9)
            _box(bm, (rnd.uniform(-w / 2, w / 2), rnd.uniform(-d / 2, d / 2), rnd.uniform(-0.2, 0.6)),
                 (s, s * rnd.uniform(0.5, 1.4), s * 0.5), M_RUBBLE, Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z'))
        g = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in g['verts']:
            p = v.co
            v.co = Vector((p.x * w * 0.5, p.y * d * 0.5, max(p.z, -0.3) * rnd.uniform(1.0, 1.8)))
        for f in {f for v in g['verts'] for f in v.link_faces}:
            f.material_index = M_RUBBLE
        for k in range(6):                         # charred joists sticking out of the heap
            a = Vector((rnd.uniform(-w / 3, w / 3), rnd.uniform(-d / 3, d / 3), 0.4))
            _cyl(bm, a, a + Vector((rnd.uniform(-2, 2), rnd.uniform(-2, 2), rnd.uniform(0.3, 1.5))), 0.08, 4, M_WOOD)
        return
    top = None
    if ruin == 'shell':
        ph = rnd.uniform(0, 6.28)
        top = lambda x, _p=ph: eave * (0.55 + 0.3 * math.sin(x * 0.9 + _p) + 0.15 * math.sin(x * 2.7 + _p * 2))
    sides = [  # origin, u, n, length
        (Vector((-w / 2, d / 2, -0.6)), Vector((1, 0, 0)), Vector((0, 1, 0)), w, True),
        (Vector((w / 2, -d / 2, -0.6)), Vector((-1, 0, 0)), Vector((0, -1, 0)), w, False),
        (Vector((w / 2, d / 2, -0.6)), Vector((0, -1, 0)), Vector((1, 0, 0)), d, False),
        (Vector((-w / 2, -d / 2, -0.6)), Vector((0, 1, 0)), Vector((-1, 0, 0)), d, False),
    ]
    for o, u, n, L, front in sides:
        ops = _openings(L, storeys, eave, rnd, door=front or rnd.random() < 0.4, ruin=r, wide=wide)
        ops = [(a, b, c + 0.6, e + 0.6, k) for a, b, c, e, k in ops]
        facade(bm, o, u, n, L, eave + 0.6, ops, rnd, ruin=r, top=(lambda x, t=top: t(x) + 0.6) if top else None,
               stone=stone)
        if not hip and abs(n.x) > 0.5 and ruin != 'shell':      # gable wall triangle
            zt = eave
            a = o + Vector((0, 0, eave + 0.6)); b = o + u * L + Vector((0, 0, eave + 0.6))
            c = o + u * (L / 2) + Vector((0, 0, eave + 0.6 + rh - 0.05))
            f = bm.faces.new([bm.verts.new(a), bm.verts.new(b), bm.verts.new(c)]); f.material_index = M_WALL
    if ruin != 'shell':
        roof(bm, w, d, eave, rh, hip, rnd, ruin=r)
        if rnd.random() < 0.9:
            chimney(bm, w * 0.3 * (1 if rnd.random() < 0.5 else -1), rnd.uniform(-0.6, 0.6), eave + rh * 0.45,
                    rh * 0.55 + 0.9, rnd)
    else:
        # burnt-out shell: rubble and charred beams inside, a few joists across
        for k in range(14):
            s = rnd.uniform(0.3, 0.9)
            _box(bm, (rnd.uniform(-w / 2.5, w / 2.5), rnd.uniform(-d / 2.5, d / 2.5), rnd.uniform(0.0, 0.8)),
                 (s, s, s * 0.5), M_RUBBLE, Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z'))
        for k in range(4):
            z = rnd.uniform(2.0, eave * 0.7)
            _cyl(bm, (-w / 2 + 0.2, rnd.uniform(-d / 2, d / 2), z), (rnd.uniform(-1, w / 2), rnd.uniform(-d / 2, d / 2),
                                                                     z - rnd.uniform(0.5, 2.5)), 0.09, 4, M_WOOD)
    # damaged: rubble apron along the front
    if ruin == 'damaged':
        for k in range(18):
            s = rnd.uniform(0.15, 0.5)
            _box(bm, (rnd.uniform(-w / 2, w / 2), d / 2 + rnd.uniform(0.2, 2.0), rnd.uniform(-0.1, 0.15)),
                 (s, s, s * 0.5), M_RUBBLE, Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z'))
    if garden:
        gx, gy = w / 2 + rnd.uniform(3, 6), d / 2 + rnd.uniform(3, 7)
        gate = rnd.uniform(-gx + 1.5, gx - 2.5)
        hw = rnd.uniform(0.8, 1.4)
        segs = [((-gx, gy), (gate, gy)), ((gate + 1.2, gy), (gx, gy)), ((gx, gy), (gx, -gy)), ((gx, -gy), (-gx, -gy)),
                ((-gx, -gy), (-gx, gy))]
        for (ax, ay), (bx, by) in segs:
            L = math.hypot(bx - ax, by - ay)
            if L < 0.2:
                continue
            if r > 0.4 and rnd.random() < 0.4:
                continue                              # knocked down
            c = ((ax + bx) / 2, (ay + by) / 2, hw / 2 - 0.4)
            R = Matrix.Rotation(math.atan2(by - ay, bx - ax), 3, 'Z')
            _box(bm, c, (L, 0.4, hw + 0.8), M_TRIM if stone else M_WALL, R)
            _box(bm, (c[0], c[1], hw + 0.0), (L + 0.05, 0.48, 0.08), M_TRIM, R)


def church(bm, rnd):
    """Nave with buttresses, square tower with a stone spire (Vierville / St-Laurent / Colleville are Romanesque /
    Gothic stone churches; the tower of Vierville was shot down in the bombardment - not modelled here)."""
    w, d = 24, 9
    sides = [(Vector((-w / 2, d / 2, -0.6)), Vector((1, 0, 0)), Vector((0, 1, 0)), w),
             (Vector((w / 2, -d / 2, -0.6)), Vector((-1, 0, 0)), Vector((0, -1, 0)), w),
             (Vector((w / 2, d / 2, -0.6)), Vector((0, -1, 0)), Vector((1, 0, 0)), d),
             (Vector((-w / 2, -d / 2, -0.6)), Vector((0, 1, 0)), Vector((-1, 0, 0)), d)]
    for o, u, n, L in sides:
        ops = []
        if L > 10:
            for k in range(5):
                cx = 2.5 + k * 4.6
                ops.append((cx - 0.5, cx + 0.5, 3.0, 6.2, 'win'))
        else:
            ops.append((L / 2 - 0.9, L / 2 + 0.9, 0.0, 3.4, 'door'))
        facade(bm, o, u, n, L, 8.6, ops, rnd, stone=True)
        if L > 10:
            for k in range(6):
                _box(bm, o + u * (0.3 + k * 4.6) + n * 0.35 + Vector((0, 0, 3.0)), (0.6, 0.7, 6.0), M_TRIM)
    roof(bm, w, d, 8.0, 5.5, False, rnd, ov=0.3)
    for o, u, n, L in sides[2:]:
        a = o + Vector((0, 0, 8.6)); b = o + u * L + Vector((0, 0, 8.6)); c = o + u * (L / 2) + Vector((0, 0, 14.0))
        f = bm.faces.new([bm.verts.new(a), bm.verts.new(b), bm.verts.new(c)]); f.material_index = M_WALL
    # tower
    tw = 6.0; th = 20.0
    tsides = [(Vector((-w / 2 - tw, tw / 2, -0.6)), Vector((1, 0, 0)), Vector((0, 1, 0))),
              (Vector((-w / 2, -tw / 2, -0.6)), Vector((-1, 0, 0)), Vector((0, -1, 0))),
              (Vector((-w / 2, tw / 2, -0.6)), Vector((0, -1, 0)), Vector((1, 0, 0))),
              (Vector((-w / 2 - tw, -tw / 2, -0.6)), Vector((0, 1, 0)), Vector((-1, 0, 0)))]
    for o, u, n in tsides:
        facade(bm, o, u, n, tw, th, [(tw / 2 - 0.45, tw / 2 + 0.45, 15.5, 18.0, 'win'),
                                      (tw / 2 - 0.3, tw / 2 + 0.3, 9.0, 10.4, 'win')], rnd, stone=True)
    g = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=tw * 0.62, radius2=0.08, depth=12.0)
    for v in g['verts']:
        v.co = v.co + Vector((-w / 2 - tw / 2, 0, th - 0.6 + 6.0))
    for f in {f for v in g['verts'] for f in v.link_faces}:
        f.material_index = M_ROOF


# ============================================================================================ materials
def _wall_material(name, base, render=True):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    _, _, z = g.sepxyz(wc)
    rnd = g.objinfo('Random')
    n = g.noise(wc, 1.2, 5, 0.6)
    n2 = g.noise(wc, 7.0, 4, 0.6)
    tint = g.mix(rnd, (0.92, 0.92, 0.9), (1.06, 1.0, 0.92))
    c = g.mix(1.0, base, tint, blend='MULTIPLY')
    c = g.mix(0.35, c, g.ramp(n, [(0.3, (0.75, 0.75, 0.74)), (0.7, (1.1, 1.08, 1.05))]), blend='MULTIPLY')
    # rubble stone (coursed, irregular) - exposed where render has fallen away, or the whole wall for stone houses
    br = g.node('ShaderNodeTexBrick')
    g.set(br.inputs['Vector'], wc)
    br.inputs['Scale'].default_value = 2.2; br.inputs['Mortar Size'].default_value = 0.02
    br.inputs['Brick Width'].default_value = 0.55; br.inputs['Row Height'].default_value = 0.26
    br.offset = 0.5
    g.set(br.inputs['Color1'], (0.30, 0.27, 0.21)); g.set(br.inputs['Color2'], (0.22, 0.20, 0.16))
    g.set(br.inputs['Mortar'], (0.33, 0.31, 0.27))
    stone_c = g.mix(0.5, br.outputs['Color'], g.ramp(n2, [(0.3, (0.7, 0.7, 0.7)), (0.7, (1.2, 1.15, 1.1))]),
                    blend='MULTIPLY')
    if render:
        spall = g.smooth(0.62, 0.66, g.add(n, g.mul(g.sub(n2, 0.5), 0.2)))
        c = g.mix(spall, c, stone_c)
        bump_h = g.add(g.mul(spall, 0.02), g.mul(n2, 0.004))
    else:
        c = g.mix(0.75, c, stone_c)
        spall = g.math('MULTIPLY', 0.0, 0.0)
        bump_h = g.add(g.mul(br.outputs['Fac'], -0.012), g.mul(n2, 0.006))
    # rising damp / splash dirt at the foot, green algae on the shady base, rain streaks running down
    damp = g.one_minus(g.smooth(0.2, 1.3, g.add(z, g.mul(g.sub(n, 0.5), 0.6))))
    c = g.mix(g.mul(damp, 0.65), c, g.mix(n2, (0.07, 0.07, 0.05), (0.10, 0.11, 0.06)))
    streak = g.smooth(0.55, 0.8, g.noise(g.vmath('MULTIPLY', wc, (6.0, 6.0, 0.25)), 2.0, 4, 0.6))
    c = g.mix(g.mul(streak, 0.35), c, g.mix(1.0, c, (0.6, 0.58, 0.54), blend='MULTIPLY'))
    # soot from fires (instancer attribute 'soot' 0..1; shells and burnt villas)
    soot = g.mul(g.attr('soot', 'Fac', 'INSTANCER'), g.smooth(0.3, 0.7, g.noise(wc, 0.6, 4, 0.6)))
    c = g.mix(g.mul(soot, 0.85), c, (0.02, 0.02, 0.018))
    b = g.principled(base=c, rough=g.add(0.82, g.mul(n2, 0.12)), normal=g.bump(bump_h, 0.6, 1.0))
    g.output_material(b.outputs[0])
    return mat


def _roof_material(name, base, slate=True):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    rnd = g.objinfo('Random')
    br = g.node('ShaderNodeTexBrick')
    g.set(br.inputs['Vector'], wc)
    br.inputs['Scale'].default_value = 4.0 if slate else 5.0
    br.inputs['Mortar Size'].default_value = 0.01
    br.inputs['Brick Width'].default_value = 0.6 if slate else 0.45
    br.inputs['Row Height'].default_value = 0.18
    br.offset = 0.5
    g.set(br.inputs['Color1'], base); g.set(br.inputs['Color2'], tuple(c * 0.75 for c in base))
    g.set(br.inputs['Mortar'], tuple(c * 0.4 for c in base))
    n = g.noise(wc, 1.5, 5, 0.6)
    c = g.mix(0.4, br.outputs['Color'], g.ramp(n, [(0.3, (0.7, 0.7, 0.7)), (0.7, (1.2, 1.15, 1.1))]), blend='MULTIPLY')
    lich = g.smooth(0.62, 0.72, g.noise(wc, 3.0, 4, 0.6))
    c = g.mix(g.mul(lich, 0.45), c, (0.20, 0.20, 0.12) if slate else (0.18, 0.17, 0.10))
    c = g.mix(rnd, c, g.mix(1.0, c, (0.85, 0.85, 0.85), blend='MULTIPLY'))
    b = g.principled(base=c, rough=0.55 if slate else 0.8, normal=g.bump(br.outputs['Fac'], 0.4, 0.02))
    g.output_material(b.outputs[0])
    return mat


def _simple(name, col, rough=0.8, metal=0.0, rand_cols=None):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    n = g.noise(wc, 6.0, 5, 0.6)
    c = col
    if rand_cols:
        rnd = g.geom('Random Per Island')
        c = g.ramp(g.objinfo('Random'), [(i / max(1, len(rand_cols) - 1), rc) for i, rc in enumerate(rand_cols)],
                   interp='CONSTANT')
    c = g.mix(0.5, c, g.ramp(n, [(0.3, (0.6, 0.6, 0.6)), (0.7, (1.2, 1.15, 1.1))]), blend='MULTIPLY')
    b = g.principled(base=c, rough=g.add(rough - 0.1, g.mul(n, 0.2)), metal=metal, normal=g.bump(n, 0.2, 0.01))
    g.output_material(b.outputs[0])
    return mat


def materials():
    return {
        'render': _wall_material('omaha_house_render', (0.50, 0.47, 0.41), render=True),
        'stone': _wall_material('omaha_house_stone2', (0.38, 0.35, 0.28), render=False),
        'slate': _roof_material('omaha_slate2', (0.060, 0.064, 0.072), slate=True),
        'tile': _roof_material('omaha_tile2', (0.19, 0.095, 0.06), slate=False),
        'rubble': _simple('omaha_rubble2', (0.21, 0.19, 0.16), 0.95),
        'dark': _simple('omaha_interior', (0.010, 0.009, 0.008), 0.9),
        'shutter': _simple('omaha_shutter', (0.1, 0.1, 0.1), 0.7,
                           rand_cols=[(0.10, 0.13, 0.10), (0.13, 0.15, 0.17), (0.16, 0.13, 0.10), (0.20, 0.20, 0.18),
                                      (0.08, 0.10, 0.12)]),
        'trim': _simple('omaha_dressed_stone', (0.40, 0.37, 0.31), 0.8),
        'wood': _simple('omaha_char_wood', (0.035, 0.028, 0.022), 0.85),
        'metal': _simple('omaha_gutter', (0.04, 0.042, 0.045), 0.5, metal=0.5),
    }


# ============================================================================================ prototypes
SPECS = [  # name, w, d, storeys, roof h, hip, wall, roof, ruin, stone, garden
    ('villa_a', 10, 8, 2, 3.6, True, 'render', 'slate', 'intact', False, True),
    ('villa_b', 12, 9, 2, 4.2, False, 'stone', 'tile', 'intact', True, True),
    ('villa_c', 9, 8, 2, 3.8, True, 'render', 'slate', 'damaged', False, True),
    ('villa_d', 11, 8.5, 2, 4.0, False, 'render', 'tile', 'damaged', False, True),
    ('villa_shell', 10, 8, 2, 3.6, True, 'render', 'slate', 'shell', False, True),
    ('villa_shell_b', 12, 9, 2, 4.0, False, 'stone', 'tile', 'shell', True, False),
    ('villa_rubble', 10, 8, 2, 3.6, True, 'render', 'slate', 'rubble', False, False),
    ('villa_rubble_b', 12, 9, 2, 3.6, True, 'stone', 'slate', 'rubble', True, False),
    ('house_a', 12, 6.5, 2, 4.5, False, 'stone', 'slate', 'intact', True, True),
    ('house_b', 9, 6, 1, 4.0, False, 'stone', 'tile', 'intact', True, True),
    ('house_c', 8, 6, 2, 4.0, False, 'render', 'slate', 'intact', False, True),
    ('house_damaged', 9, 6, 2, 4.0, False, 'stone', 'slate', 'damaged', True, True),
    ('house_shell', 10, 6.5, 2, 4.0, False, 'stone', 'tile', 'shell', True, False),
    ('house_rubble', 9, 6, 1, 4.0, False, 'stone', 'slate', 'rubble', True, False),
    ('farm_long', 22, 7, 1, 4.5, False, 'stone', 'slate', 'intact', True, False),
    ('barn', 16, 9, 1, 5.0, False, 'stone', 'tile', 'intact', True, False),
]
PROTO = {}
GROUPS = {   # weighted choices (behind_sea_wall: most beach villas demolished or wrecked; a few still standing)
    'beach': [('villa_rubble', 0.22), ('villa_rubble_b', 0.14), ('villa_shell', 0.12), ('villa_shell_b', 0.08),
              ('villa_c', 0.1), ('villa_d', 0.08), ('villa_a', 0.14), ('villa_b', 0.12)],
    'draw': [('house_a', 0.25), ('house_b', 0.25), ('house_c', 0.15), ('house_damaged', 0.15), ('house_shell', 0.1),
             ('house_rubble', 0.1)],
    'village': [('house_a', 0.25), ('house_b', 0.2), ('house_c', 0.15), ('farm_long', 0.12), ('barn', 0.12),
                ('house_damaged', 0.1), ('house_rubble', 0.06)],
}
SOOT = {'shell': 0.9, 'damaged': 0.35, 'rubble': 0.6, 'intact': 0.0}


def building_protos(lod='preview'):
    import world_props as wp
    c = wp.proto_collection('proto_buildings')
    if len(c.objects):
        _index(c)
        return c
    M = materials()
    rnd = random.Random(21)
    for i, (nm, w, d, st, rh, hip, wall, rf, ruin, stone, garden) in enumerate(SPECS):
        bm = bmesh.new()
        house(bm, w, d, st, rh, hip, rnd, ruin=ruin, stone=stone, garden=garden, wide=nm in ('barn', 'farm_long'))
        mats = [M[wall], M[rf], M['rubble'], M['dark'], M['shutter'], M['trim'], M['wood'], M['metal']]
        ob = wp._bm_obj(f'{i:02d}_{nm}', bm, c, mats, smooth=False)
        ob['soot'] = SOOT[ruin]
    bm = bmesh.new()
    church(bm, rnd)
    wp._bm_obj(f'{len(SPECS):02d}_church', bm, c, [M['stone'], M['slate'], M['rubble'], M['dark'], M['shutter'],
                                                   M['trim'], M['wood'], M['metal']], smooth=False)
    _index(c)
    return c


def _index(c):
    PROTO.clear()
    for i, ob in enumerate(sorted(c.objects, key=lambda o: o.name)):
        PROTO[ob.name.split('_', 1)[1]] = i


def choose(group, u):
    """Prototype name for a hashed u in [0, 1) from a weighted group."""
    acc = 0.0
    items = GROUPS[group]
    tot = sum(w for _, w in items)
    for nm, w in items:
        acc += w / tot
        if u < acc:
            return nm
    return items[-1][0]
