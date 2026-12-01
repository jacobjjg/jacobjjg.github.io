"""craft_vehicles.py - M4 Sherman (gun tank, deep-wading, DD with its flotation screen, tank dozer), DUKW and jeep.
API and README in craft.py.  Vehicle frame: root at GROUND level under the hull centre, +Y forward, +X right.

Sources: research/forces.json vehicles[] - shermanDD (M4/M4A1, hull 19 ft 2 in = 5.84 m, width 2.62 m, height 2.74 m;
screen of waterproofed canvas on a boat-shaped deck at track-guard level, raised by 36 rubber air tubes with hoops and
hinged struts; ~3 ft freeboard; two rear propellers ~28 in; screen down = folded round the hull at deck level, struts
flat), shermanWading (box-section air-intake trunk over the engine deck + exhaust trunk off the rear plate, above head
height), tankDozer (M1 blade ~10 ft wide), dukw (31 ft x 8 ft 3 in, ~8 ft 10 in to the top of the frame; boat hull on
six wheels; OD; white stars), jeep (132 x 62 in, 69.75 in top up, ~52 in screen folded, 80 in wheelbase; fording kit:
exhaust extension + intake snorkel).
Interpolated (no drawings reachable): VVSS bogie / sprocket / idler positions, turret casting shape, glacis 56 deg
(early welded M4 with direct-vision hoods), appliqué plates, stowage, track link pattern (T48 rubber chevron).
"""
import math, os, sys
import bpy
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs
import craft_common as cc


def _mats(q, color=None):
    od = color or hs.OLIVE_DRAB
    return {
        'od': hs.paint('veh_od', od, q, base='steel', rough=0.62, edge=0.8, streak=0.45, mottle=0.10, chalk=0.10,
                       low=(0.05, 1.2), rust_spots=0.2, foul=False, salt=0.0, panels=0.45, weeps=0.4),
        'cast': hs.paint('veh_od_cast', od, q, base='steel', rough=0.7, edge=0.7, streak=0.35, mottle=0.10,
                         low=(1.6, 2.2), foul=False, salt=0.0, cast=1.0, panels=0.3, weeps=0.3, chalk=0.08),
        'track': hs.paint('veh_track', (0.035, 0.032, 0.03), q, base='steel', rough=0.7, edge=1.0, streak=0.0,
                          traffic=0.0, low=(0.0, 1.0), foul=False, salt=0.0, rust_spots=0.6),
        'rubber': hs.rubber('hs_rubber', dusty=0.5),
        'steel': hs.steel_bare('hs_steel_bare', q),
        'gun': hs.gunmetal('hs_gunmetal', q),
        'dark': hs.paint('veh_dark', (0.01, 0.01, 0.01), q, base='steel', edge=0.0, streak=0.0, foul=False),
        'star': hs.stencil('hs_stencil_white'),
        'glass': hs.glass(),
        'canvas': hs.canvas('dd_canvas'),
        'wood': hs.wood_raw('hs_wood_handle', (0.18, 0.12, 0.07), axis='Y'),
    }


def star(mb, c, R, key, normal=(1, 0, 0), up=(0, 0, 1), circle=True, t=0.002):
    """US white star (optionally in a circle - the 1944 Allied marking), as a thin decal plate."""
    n = Vector(normal).normalized(); u = Vector(up).normalized()
    x = u.cross(n).normalized(); u = n.cross(x)
    C = Vector(c) + n * t
    pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        r = R if k % 2 == 0 else R * 0.382
        pts.append(tuple(C + x * (r * math.cos(a)) + u * (r * math.sin(a))))
    # fan of triangles from the centre (concave star)
    o = mb.add([tuple(C)] + pts, [(0, 1 + i, 1 + (i + 1) % 10) for i in range(10)], key)
    if circle:
        ring = 36
        V = []
        for k in range(ring):
            a = 2 * math.pi * k / ring
            V.append(tuple(C + (x * math.cos(a) + u * math.sin(a)) * (R * 1.12)))
            V.append(tuple(C + (x * math.cos(a) + u * math.sin(a)) * (R * 1.22)))
        F = [(2 * k, 2 * ((k + 1) % ring), 2 * ((k + 1) % ring) + 1, 2 * k + 1) for k in range(ring)]
        mb.add(V, F, key)


# ====================================================================================================== tracks
def belt_path(circles, step=0.02):
    """Closed belt around circles [(y, z, r)] listed in travel order (bottom run front -> rear, then up and over).
    Returns [(y, z, ty, tz)] points with unit tangents, outer side = left of travel."""
    n = len(circles)
    segs = []
    for i in range(n):
        (y0, z0, r0), (y1, z1, r1) = circles[i], circles[(i + 1) % n]
        dy, dz = y1 - y0, z1 - z0
        L = math.hypot(dy, dz)
        ux, uz = dy / L, dz / L
        px, pz = -uz, ux                                   # left perpendicular (outer side)
        dr = (r0 - r1) / L
        s = math.sqrt(max(0.0, 1 - dr * dr))
        nx, nz = dr * ux + s * px, dr * uz + s * pz
        a = (y0 + r0 * nx, z0 + r0 * nz)
        b = (y1 + r1 * nx, z1 + r1 * nz)
        segs.append((a, b, math.atan2(nz, nx)))
    pts = []
    for i in range(n):
        a, b, ang_out = segs[i]
        # straight
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        m = max(1, int(L / step))
        ty, tz = (b[0] - a[0]) / max(L, 1e-9), (b[1] - a[1]) / max(L, 1e-9)
        for k in range(m):
            t = k / m
            pts.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ty, tz))
        # arc on circle i+1 from this segment's end angle to the next segment's start angle (clockwise)
        cy, cz, r = circles[(i + 1) % n]
        a0 = ang_out
        a1 = segs[(i + 1) % n][2]
        d = a1 - a0
        while d > 1e-6:
            d -= 2 * math.pi
        m = max(1, int(abs(d) * r / step))
        for k in range(m):
            ang = a0 + d * k / m
            pts.append((cy + r * math.cos(ang), cz + r * math.sin(ang), math.sin(ang), -math.cos(ang)))
    return pts


def track_run(mb, x0, circles, width, key, pitch=0.152, thick=0.045, links=True, cleat=True):
    """Track belt at x = x0 (centre), width w; individual links (hero) or a smooth belt."""
    P = belt_path(circles, step=0.01)
    cum = [0.0]
    for i in range(1, len(P)):
        cum.append(cum[-1] + math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
    total = cum[-1] + math.hypot(P[0][0] - P[-1][0], P[0][1] - P[-1][1])

    def at(s):
        s %= total
        lo, hi = 0, len(cum) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if cum[mid] <= s:
                lo = mid
            else:
                hi = mid - 1
        return P[lo]
    if links:
        n = int(total / pitch)
        pitch = total / n
        for k in range(n):
            y, z, ty, tz = at(k * pitch)
            t = Vector((0, ty, tz)); o = Vector((0, -tz, ty))          # outward normal (left of travel)
            R = Matrix((Vector((1, 0, 0)), t, o)).transposed().to_4x4()
            R.translation = Vector((x0, y, z)) + o * (thick * 0.5)
            mb.box((0, 0, 0), (width, pitch * 0.92, thick), key, R)
            if cleat:                                                      # chevron grouser on the outer face
                for sgn in (-1, 1):
                    mb.beam((sgn * width * 0.06, -pitch * 0.18, thick * 0.5), (sgn * width * 0.46, pitch * 0.18,
                            thick * 0.5), 0.035, 0.022, key, up=(0, 0, 1), M=R)
            mb.cyl((-width * 0.58, 0, -thick * 0.1), (width * 0.58, 0, -thick * 0.1), 0.017, key, seg=6, M=R)
            for sgn in (-1, 1):                                             # end connectors
                mb.box((sgn * width * 0.55, pitch * 0.5, -thick * 0.1), (0.05, 0.06, 0.05), key, R)
            mb.box((0, 0, -thick * 0.75), (0.07, pitch * 0.5, 0.06), key, R)   # guide horn
    else:
        rings = []
        for k in range(0, len(P), 4):
            y, z, ty, tz = P[k]
            o = (-tz, ty)
            rings.append([(x0 - width / 2, y, z), (x0 + width / 2, y, z),
                          (x0 + width / 2, y + o[0] * thick, z + o[1] * thick),
                          (x0 - width / 2, y + o[0] * thick, z + o[1] * thick)])
        rings.append(rings[0])
        mb.loft(rings, key, closed=True)


def road_wheel(mb, c, r, w, key_steel, key_rubber, seg=20, spokes=True):
    x, y, z = c
    mb.cyl((x - w / 2, y, z), (x + w / 2, y, z), r, key_rubber, seg=seg)
    for sgn in (-1, 1):
        mb.cyl((x + sgn * w / 2, y, z), (x + sgn * (w / 2 + 0.01), y, z), r * 0.80, key_steel, seg=seg)
        mb.cyl((x + sgn * (w / 2 + 0.01), y, z), (x + sgn * (w / 2 + 0.05), y, z), r * 0.22, key_steel, r2=r * 0.17,
               seg=10)
        if spokes:
            for k in range(5):
                a = 2 * math.pi * k / 5
                mb.box((x + sgn * (w / 2 + 0.012), y + math.cos(a) * r * 0.5, z + math.sin(a) * r * 0.5),
                       (0.012, 0.05, 0.05), key_steel)


def truck_wheel(mb, c, r, w, key_steel, key_rubber, lod='mid', side=1):
    """Military truck wheel (DUKW / CCKW 11.00-18 class): rounded-shoulder tyre, hero = non-directional tread lugs in
    two staggered rows; steel disc wheel with a dished centre, 8 nuts, valve; side = +1 outer face to +X."""
    x, y, z = c
    hero, far = lod == 'hero', lod == 'far'
    seg = 40 if hero else 20 if not far else 10
    prof = [(-w / 2, r * 0.72), (-w / 2, r * 0.90), (-w * 0.44, r * 0.97), (-w * 0.30, r), (w * 0.30, r),
            (w * 0.44, r * 0.97), (w / 2, r * 0.90), (w / 2, r * 0.72)]
    if far:
        prof = [(-w / 2, r * 0.72), (-w / 2, r * 0.95), (w / 2, r * 0.95), (w / 2, r * 0.72)]
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rings.append([(x + px, y + math.cos(a) * pr, z + math.sin(a) * pr) for px, pr in prof])
    rings.append(rings[0])
    mb.loft(rings, key_rubber, closed=False)
    if hero:
        n = 26
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            for row, off in ((-1, 0.0), (1, 0.5)):
                aa = a + off * 2 * math.pi / n
                R = Matrix.Translation((x + row * w * 0.2, y + math.cos(aa) * (r + 0.008), z + math.sin(aa) * (r + 0.008)))
                R = R @ Matrix.Rotation(aa - math.pi / 2, 4, 'X') @ Matrix.Rotation(row * 0.35, 4, 'Z')
                mb.box((0, 0, 0), (w * 0.34, 0.05, 0.022), key_rubber, R)
    xo = x + side * w * 0.38
    mb.cyl((x - side * w * 0.3, y, z), (xo, y, z), r * 0.72, key_steel, seg=seg)                 # rim / disc
    mb.cyl((xo, y, z), (xo + side * 0.03, y, z), r * 0.40, key_steel, r2=r * 0.33, seg=seg)       # dished centre
    mb.cyl((xo + side * 0.03, y, z), (xo + side * 0.07, y, z), r * 0.16, key_steel, r2=r * 0.12, seg=12)   # hub cap
    if not far:
        for k in range(8):
            a = 2 * math.pi * k / 8
            p = (xo + side * 0.03, y + math.cos(a) * r * 0.26, z + math.sin(a) * r * 0.26)
            mb.cyl(p, (p[0] + side * 0.018, p[1], p[2]), 0.016, key_steel, seg=6)


def sprocket(mb, c, r, w, key, teeth=13):
    x, y, z = c
    for sgn in (-1, 1):
        xx = x + sgn * w * 0.3
        mb.cyl((xx - 0.025, y, z), (xx + 0.025, y, z), r * 0.88, key, seg=26)
        for k in range(teeth):
            a = 2 * math.pi * k / teeth
            R = Matrix.Translation((xx, y + math.cos(a) * r * 0.94, z + math.sin(a) * r * 0.94)) @ \
                Matrix.Rotation(a, 4, 'X')
            mb.box((0, 0, 0), (0.05, 0.08, 0.07), key, R)
    mb.cyl((x - w * 0.55, y, z), (x + w * 0.4, y, z), r * 0.45, key, seg=16)
    mb.cyl((x + w * 0.4, y, z), (x + w * 0.6, y, z), r * 0.3, key, r2=r * 0.2, seg=12)


# ====================================================================================================== Sherman
SH_L, SH_W, SH_H = 5.84, 2.62, 2.74
TR_X = 1.10            # track centre x
TR_W = 0.42            # track width (16.56 in)
BOGIES = (1.43, 0.0, -1.43)
WHEEL_R = 0.255
SPROCKET = (2.60, 0.62, 0.32)
IDLER = (-2.62, 0.50, 0.29)


def _track_circles():
    """Travel order: front road wheel -> rear wheels along the bottom, idler, return rollers on top, sprocket."""
    rw = []
    for by in BOGIES:
        for dy in (0.30, -0.30):
            rw.append((by + dy, WHEEL_R + 0.012, WHEEL_R))
    circ = rw[:]                                                   # bottom run (front -> rear)
    circ.append(IDLER)
    for by in reversed(BOGIES):                                   # top run (rear -> front) over the return rollers
        circ.append((by - 0.05, 0.86, 0.065))
    circ.append(SPROCKET)
    return circ


def _running_gear(mb, lod):
    """VVSS running gear both sides (Sherman chassis: M4 family, M7)."""
    hero = lod == 'hero'
    far = lod == 'far'
    # ------------------------------------------------------------------ running gear
    circles = _track_circles()
    for sgn in (-1, 1):
        x = sgn * TR_X
        track_run(mb, x, circles, TR_W, 'track', links=hero, cleat=hero)
        if far:
            continue
        for by in BOGIES:
            for dy in (0.30, -0.30):
                road_wheel(mb, (x, by + dy, WHEEL_R + 0.012), WHEEL_R, 0.23, 'od', 'rubber', seg=20 if hero else 12,
                           spokes=hero)
            # bogie housing, volute springs, skid, return roller bracket
            mb.box_pts((x - sgn * 0.12 - 0.12, by - 0.32, 0.30), (x - sgn * 0.12 + 0.12, by + 0.32, 0.58), 'od')
            mb.box_pts((x - sgn * 0.20 - 0.09, by - 0.14, 0.55), (x - sgn * 0.20 + 0.09, by + 0.14, 0.86), 'od')
            for dy in (-0.16, 0.16):
                mb.cyl((x - sgn * 0.05, by + dy, 0.48), (x - sgn * 0.05, by + dy, 0.66), 0.07, 'steel', seg=10)
            mb.cyl((x - 0.11, by - 0.05, 0.86), (x + 0.11, by - 0.05, 0.86), 0.065, 'rubber', seg=12)
            mb.box_pts((x - 0.03, by - 0.30, 0.56), (x + 0.03, by + 0.30, 0.62), 'od')
        sprocket(mb, (x, SPROCKET[0], SPROCKET[1]), SPROCKET[2], TR_W, 'od')
        road_wheel(mb, (x, IDLER[0], IDLER[1]), IDLER[2] - 0.02, 0.26, 'od', 'od', seg=20, spokes=hero)


def _sherman_core(c, mb, M, lod, dozer=False):
    hero = lod == 'hero'
    far = lod == 'far'
    # ------------------------------------------------------------------ lower hull, sponsons, upper hull
    mb.box_pts((-0.88, -2.60, 0.48), (0.88, 2.45, 1.00), 'od')                           # lower hull tub
    roof = 1.88
    # upper hull profile (side view, y, z) extruded across the width
    prof = [(2.46, 1.08), (1.30, roof), (-2.52, roof), (-2.74, 1.02), (-2.74, 0.96), (2.46, 0.96)]
    W2 = 1.21
    rings = [[(-W2, y, z) for y, z in prof], [(W2, y, z) for y, z in prof]]
    mb.loft(rings, 'od', closed=True, caps=(True, True), flip=True)
    if lod == 'hero':
        # weld beads along the plate joints of the welded hull (glacis / sides / roof / rear), slightly lumpy
        def bead(p0, p1, n=None):
            p0, p1 = Vector(p0), Vector(p1)
            n = n or max(2, int((p1 - p0).length / 0.12))
            pts = [tuple(p0.lerp(p1, k / n) + Vector((0, 0, 0.004 * math.sin(k * 2.7)))) for k in range(n + 1)]
            mb.tube(pts, 0.011, 'od', seg=6)
        for sx in (-W2, W2):
            bead((sx, 2.46, 1.08), (sx, 1.30, roof))                    # glacis to side
            bead((sx, 1.30, roof), (sx, -2.52, roof))                   # side to roof
            bead((sx, -2.52, roof), (sx, -2.74, 1.02))                  # roof to rear plate
            bead((sx, 2.46, 0.98), (sx, -2.74, 0.98))                   # sponson floor
        bead((-W2, 1.30, roof), (W2, 1.30, roof))                       # glacis to roof
        bead((-W2, 2.46, 1.08), (W2, 2.46, 1.08))                       # glacis to nose
        for yy in (1.95, 1.62):                                         # glacis plate seams (two-piece glacis)
            zz = 1.08 + (2.46 - yy) / (2.46 - 1.30) * (roof - 1.08)
            bead((-W2, yy, zz + 0.005), (W2, yy, zz + 0.005))
    # cast differential / transmission nose
    nose = []
    for k in range(9):
        a = math.radians(-100 + 190 * k / 8)
        nose.append((2.46 + 0.36 * math.cos(a) * 0.9, 0.80 + 0.34 * math.sin(a)))
    nose_rings = [[(x, y, z) for y, z in nose] for x in (-0.95, -0.80, 0.80, 0.95)]
    nose_rings[0] = [(-0.95, 2.46 + (y - 2.46) * 0.75, 0.80 + (z - 0.80) * 0.9) for y, z in nose]
    nose_rings[-1] = [(0.95, 2.46 + (y - 2.46) * 0.75, 0.80 + (z - 0.80) * 0.9) for y, z in nose]
    mb.loft(nose_rings, 'cast', closed=False, caps=(True, True))
    if not far:
        # direct-vision hoods (driver left, bow gunner right), bow MG ball, hatches, periscopes, lights, tow eyes
        for sx in (-0.48, 0.48):
            Mg = Matrix.Translation((sx, 1.62, 1.62)) @ Matrix.Rotation(math.radians(-34), 4, 'X')
            mb.box((0, 0, 0.04), (0.52, 0.42, 0.12), 'od', Mg)
            mb.box((0, 0.05, 0.10), (0.30, 0.04, 0.05), 'dark', Mg)
            mb.box_pts((sx - 0.32, 0.80, roof), (sx + 0.32, 1.30, roof + 0.05), 'od')          # hatch
            mb.box_pts((sx - 0.06, 1.02, roof + 0.05), (sx + 0.06, 1.12, roof + 0.13), 'od')   # periscope
        Mb = Matrix.Translation((0.50, 2.02, 1.38)) @ Matrix.Rotation(math.radians(-34), 4, 'X')
        mb.sphere((0, 0, 0), 0.12, 'cast', seg=14, rings=7, M=Mb, scale=(1, 1, 0.8))
        mb.cyl((0.50, 2.08, 1.40), (0.50, 2.38, 1.36), 0.018, 'gun', seg=8)                   # bow .30 cal
        for sx in (-0.95, 0.95):
            mb.cyl((sx, 2.48, 1.06), (sx, 2.62, 1.10), 0.09, 'od', seg=12)                     # headlights
            mb.cyl((sx, 2.62, 1.10), (sx, 2.64, 1.10), 0.08, 'glass', seg=12)
            mb.tube([(sx - 0.12, 2.44, 1.02), (sx - 0.12, 2.72, 1.18), (sx + 0.12, 2.72, 1.18), (sx + 0.12, 2.44, 1.02)],
                    0.012, 'od', seg=6)
            cc.pad_eye(mb, (sx * 0.85, 2.78, 0.62), 'steel', normal=(0, 1, 0), r=0.05)
        # front fenders / sand shields
        for sgn in (-1, 1):
            mb.box_pts((sgn * 0.92, 2.30, 1.00), (sgn * 1.31, 2.95, 1.03), 'od')
            mb.box_pts((sgn * 1.21, -2.70, 0.96), (sgn * 1.31, 2.30, 1.00), 'od')
            # appliqué armour on the sponsons (ammunition racks): two plates right, one left
            for (y0, y1) in (((0.25, 0.95), (-0.75, -0.05)) if sgn > 0 else ((0.0, 0.75),)):
                mb.box_pts((sgn * 1.21, y0, 1.22), (sgn * 1.245, y1, 1.72), 'od')
        # engine deck: grille doors, rear plate, exhaust deflector, tools, spare track
        for k in range(2):
            y0 = -1.15 - k * 0.72
            mb.box_pts((-0.62, y0 - 0.62, roof), (0.62, y0, roof + 0.03), 'od')
            if hero:
                for j in range(14):
                    xx = -0.56 + j * 0.086
                    mb.box_pts((xx, y0 - 0.58, roof + 0.03), (xx + 0.03, y0 - 0.04, roof + 0.045), 'od')
        Md = Matrix.Translation((0, -2.80, 1.18)) @ Matrix.Rotation(math.radians(35), 4, 'X')
        mb.box((0, 0, 0), (2.0, 0.025, 0.42), 'od', Md)                                         # exhaust deflector
        for k in range(5):
            mb.box((0, -0.03, -0.16 + k * 0.08), (1.9, 0.04, 0.015), 'od', Md)
        mb.cyl((-0.7, 0.15, roof + 0.05), (0.2, 0.15, roof + 0.05), 0.025, 'steel', seg=8)   # crowbar
        mb.box_pts((0.30, -0.70, roof), (1.10, -0.55, roof + 0.05), 'wood')                    # shovel handle
        mb.box_pts((0.95, -0.75, roof), (1.15, -0.50, roof + 0.02), 'steel')
        for k in range(4):                                                                      # spare links
            mb.box_pts((-0.90 + k * 0.16, 2.30, 1.10 + k * 0.08), (-0.76 + k * 0.16, 2.70, 1.14 + k * 0.08), 'track')
        # sponson ammo stowage, tow cable on the side
        hs.chain(mb, (1.24, -2.4, 1.75), (1.24, 1.6, 1.75), 'steel', link_len=0.10, wire_r=0.012, sag=0.04) \
            if hero else None
    _running_gear(mb, lod)
    # ------------------------------------------------------------------ turret (cast, rounded, with bustle)
    # Round 2: the low M4 (75 mm) cast turret - near-vertical, slightly tapered sides, a rounded shoulder into a flat
    # roof 0.66 m above the hull roof, the front casting leaning back down into the M34A1 mantlet, an overhanging rear
    # bustle; pistol port on the left.  (Overall height to the hatch ring ~2.70 m against 2.74 m documented.)
    ty = 0.28
    tz0 = roof
    TH = 0.66
    nseg = cc.seg(lod, 48, 28, 14)
    lv = [0.0, 0.06, 0.20, 0.36, 0.48, 0.56, 0.62, 0.66]
    side_k = [1.00, 1.00, 0.985, 0.96, 0.925, 0.87, 0.77, 0.58]
    front_k = [1.00, 0.99, 0.93, 0.85, 0.77, 0.70, 0.62, 0.48]
    back_k = [0.97, 1.00, 1.00, 0.985, 0.95, 0.89, 0.79, 0.60]
    RX, RYF, RYB = 0.94, 0.97, 1.13
    tr_rings = []
    for h, ks, kf, kb in zip(lv, side_k, front_k, back_k):
        ring = []
        for k in range(nseg):
            a = 2 * math.pi * k / nseg
            ca, sa = math.cos(a), math.sin(a)
            e = 2.5
            px = math.copysign(abs(ca) ** (2 / e), ca)
            py = math.copysign(abs(sa) ** (2 / e), sa)
            if py > 0:
                x, y = px * RX * (ks + (kf - ks) * py * py), py * RYF * kf
            else:
                x, y = px * RX * (ks + (kb - ks) * py * py), py * RYB * kb
            ring.append((x, ty + y, tz0 + h))
        tr_rings.append(ring)
    mb.loft(tr_rings, 'cast', closed=True, caps=(False, True))
    mb.cyl((0, ty, roof - 0.01), (0, ty, roof + 0.03), 1.0, 'od', seg=nseg)                   # turret ring guard
    # mantlet (M34A1 with the rotor shield), gun, coax
    gz = tz0 + 0.31
    Mr = Matrix.Translation((0, ty + 0.80, gz))
    mb.cyl((-0.52, 0, 0), (0.52, 0, 0), 0.24, 'cast', seg=cc.seg(lod, 28, 16, 10), M=Mr @ Matrix.Rotation(0, 4, 'X'),
           r2=0.24)                                                                            # rotor (curved shield)
    mb.box_pts((-0.36, ty + 0.92, gz - 0.21), (0.36, ty + 1.10, gz + 0.19), 'cast')            # mantlet
    mb.box_pts((-0.30, ty + 1.10, gz - 0.16), (0.30, ty + 1.14, gz + 0.14), 'cast')
    if not far:
        mb.cyl((-0.22, ty + 1.12, gz + 0.02), (-0.22, ty + 1.17, gz + 0.02), 0.028, 'dark', seg=8)   # coax port
        mb.cyl((0.20, ty + 1.12, gz + 0.10), (0.20, ty + 1.17, gz + 0.10), 0.022, 'dark', seg=8)     # sight port
    # 75 mm M3 (L/40): ~1.85 m exposed, muzzle ~0.3 m past the transmission nose (round 2: was 1 m too long)
    mb.cyl((0, ty + 1.10, gz), (0, ty + 1.32, gz), 0.092, 'gun', r2=0.08, seg=16)
    mb.cyl((0, ty + 1.32, gz), (0, ty + 2.84, gz), 0.064, 'gun', r2=0.057, seg=16)
    mb.cyl((0, ty + 2.84, gz), (0, ty + 2.96, gz), 0.068, 'gun', seg=16)
    mb.cyl((0, ty + 2.94, gz), (0, ty + 2.965, gz), 0.040, 'dark', seg=12)
    if not far:
        # pistol port (left side, rear quarter), vision / vent cover on the roof, casting lip at the bottom edge
        Mp = Matrix.Translation((-0.90, ty - 0.35, tz0 + 0.30)) @ Matrix.Rotation(math.radians(-8), 4, 'Z')
        mb.box((0, 0, 0), (0.06, 0.28, 0.22), 'cast', Mp)
        mb.cyl((-0.04, 0.0, 0.0), (-0.05, 0.0, 0.0), 0.06, 'steel', seg=10, M=Mp @ Matrix.Rotation(math.pi / 2, 4,
                                                                                                  'Y'))
        mb.box_pts((-0.12, ty - 0.80, tz0 + TH - 0.02), (0.12, ty - 0.62, tz0 + TH + 0.05), 'cast')   # vent dome
    if not far:
        # commander's split hatch + periscopes, loader's hatch, .50 cal on the roof pintle, antenna base
        hz = tz0 + TH
        mb.cyl((0.30, ty - 0.20, hz), (0.30, ty - 0.20, hz + 0.09), 0.36, 'cast', seg=20)
        for sgn in (-1, 1):
            mb.box_pts((0.30 - 0.30, ty - 0.20 + (0.02 if sgn > 0 else -0.30), hz + 0.09),
                       (0.30 + 0.30, ty - 0.20 + (0.30 if sgn > 0 else -0.02), hz + 0.13), 'od')
        mb.box_pts((-0.50, ty - 0.05, hz - 0.02), (-0.12, ty + 0.30, hz + 0.04), 'od')
        for (px, py) in ((-0.32, 0.36), (0.55, 0.05), (0.05, -0.55)):
            mb.box_pts((px - 0.06, ty + py - 0.04, hz - 0.06), (px + 0.06, ty + py + 0.06, hz + 0.08), 'od')
        mb.cyl((0.30, ty - 0.65, hz), (0.30, ty - 0.65, hz + 0.24), 0.025, 'steel', seg=8)
        Mm2 = Matrix.Translation((0.30, ty - 0.65, hz + 0.31))
        mb.box((0, -0.15, 0), (0.12, 0.55, 0.16), 'gun', Mm2)                                   # M2 receiver
        mb.cyl((0, 0.10, 0.02), (0, 1.05, 0.02), 0.03, 'gun', seg=10, M=Mm2)                    # barrel
        mb.cyl((0, 0.10, 0.02), (0, 0.32, 0.02), 0.042, 'gun', seg=10, M=Mm2)                   # jacket
        mb.box((-0.16, -0.10, -0.10), (0.12, 0.28, 0.20), 'od', Mm2)                           # ammo can
        mb.cyl((-0.65, ty - 0.75, hz - 0.05), (-0.65, ty - 0.75, hz + 0.08), 0.06, 'steel', seg=10)
        # lifting rings, pistol port, sight rotor
        for (px, py) in ((-0.75, 0.30), (0.75, 0.30), (0.0, -1.0)):
            mb.torus((px, ty + py, tz0 + TH - 0.02), 0.05, 0.012, 'steel', seg=10, seg2=5)
    # ------------------------------------------------------------------ white stars
    if not far:
        star(mb, (1.215, -0.85 if False else -1.25, 1.42), 0.30, 'star', normal=(1, 0, 0))
        star(mb, (-1.215, -1.25, 1.42), 0.30, 'star', normal=(-1, 0, 0))
        n = Vector((0, math.sin(math.radians(56)), math.cos(math.radians(56))))
        star(mb, (0.0, 1.95, 1.48), 0.22, 'star', normal=tuple(n), up=(0, -math.cos(math.radians(56)), math.sin(
            math.radians(56))), circle=True)
        star(mb, (0, ty - 0.2, tz0 + TH + 0.005), 0.0, 'star', normal=(0, 0, 1), up=(0, 1, 0), circle=False)
    return ty, gz


def _vehicle(kind, name, coll, lod, info):
    coll = coll or bpy.context.scene.collection
    c = cc.new_root(kind, name, coll, info)
    return c, coll


def sherman(name='sherman', coll=None, lod='mid', variant='gun', screen=0.0, number=None):
    """M4 Sherman (75 mm).  variant: 'gun' | 'wading' | 'dd' | 'dozer'.  screen (DD): 1 = raised, 0 = collapsed.
    number: bumper code painted white on the transmission cover and the rear plate, e.g. '743 B-12' (743rd Tank Bn,
    B Company, tank 12) or '741 C-7' - see bumper_code()."""
    info = dict(length=SH_L, beam=SH_W, height=SH_H, draft=0.0, bow_local=(0, 2.9, 0.6), stern_local=(0, -2.8, 0.6),
                half_beam=1.31, prop_local=(0, -3.0, 0.9), lod=lod, ground_origin=1)
    if variant == 'dd':
        # swimming: the hull rides with the screen's deck ~1 m under water; float_z = sea z - root z when afloat
        # ~3 ft (0.8-0.9 m) freeboard to the top of the screen (forces.json shermanDD)
        info.update(length=6.6, beam=3.0, half_beam=1.5, bow_local=(0, 3.3, 2.12), draft=2.12, float_z=-2.12,
                    prop_local=(0, -3.2, 1.0))
    c, coll = _vehicle('sherman_' + variant, name, coll, lod, info)
    q = 'hero' if lod == 'hero' else 'mid'
    M = _mats(q)
    mb = hs.MB()
    ty, gz = _sherman_core(c, mb, M, lod, dozer=variant == 'dozer')
    if variant == 'wading':
        _wading_trunks(mb, lod)
    if variant == 'dozer':
        _dozer_blade(mb, lod)
    if variant == 'dd':
        _dd_fittings(mb, lod)
    body = mb.build(name + '_body', coll, M, smooth=38, bevel=0.008 if lod == 'hero' else 0.0)
    cc.attach(c, 'body', body)
    if number and lod != 'far':
        bumper_code(c, number, coll)
    if variant == 'dd':
        _dd_screen(c, coll, M, lod, screen)
    for ob in c.objects:
        if ob.type in ('MESH', 'CURVE'):
            hs.init_state(ob, wl=-99.0, dirt=0.5)
    # proxy for the sea (DD afloat): the screen tub
    if variant == 'dd':
        mbp = hs.MB()
        plan = list(reversed(_dd_plan(24)))            # counter-clockwise: outward normals for the sea cutter
        mbp.prism(plan, 0.9, 3.0, 'p')
        c.proxy = mbp.build(name + '_proxy', coll, {'p': None}, smooth=None)
        hs.hide_from_camera(c.proxy); c.proxy.display_type = 'WIRE'
        c.proxy.parent = c.root
    return c


def bumper_code(c, text, coll=None, size=0.085):
    """US Army bumper marking in white stencil on the front (transmission cover, left of centre) and the rear plate:
    unit + company-vehicle, e.g. '743 B-12'.  Built from the stencil material on text meshes; returns the objects."""
    coll = coll or c.root.users_collection[0]
    mat = hs.stencil('hs_stencil_white', hs.WHITE_PAINT, worn=0.45)
    out = []
    for i, (p, n, up) in enumerate((((-0.45, 2.80, 0.86), (0, 1, 0), (0, 0, 1)),
                                    ((0.0, -2.755, 0.80), (0, -1, 0), (0, 0, 1)))):
        t = hs.text_mesh(text, size, coll, mat, font='stencil', name=f'{c.root.name}_bumper_{i}')
        nv, uv = Vector(n), Vector(up)
        xv = uv.cross(nv)
        R = Matrix((xv, uv, nv)).transposed().to_4x4()
        R.translation = Vector(p)
        cc.attach(c, f'bumper_{i}', t)
        t.matrix_basis = R
        out.append(t)
    return out


def sherman_wading(name='sherman_wading', **kw):
    return sherman(name=name, variant='wading', **kw)


def sherman_dd(name='sherman_dd', **kw):
    return sherman(name=name, variant='dd', **kw)


def sherman_dozer(name='sherman_dozer', **kw):
    return sherman(name=name, variant='dozer', **kw)


def m7(name='m7', coll=None, lod='mid', number=None):
    """M7 Priest 105 mm HMC (forces.json vehicles[m7]: 6.02 x 2.88 x 2.54 m; 58th / 62nd Armored FA Bns fired from
    LCTs during the run-in): Sherman lower hull and VVSS running gear, cast three-piece nose, open-topped fighting
    compartment with vertical side walls, 105 mm M2A1 offset to the right in a box mantlet, the round 'pulpit' .50 cal
    AA ring on the right front, ammunition stowage in the side walls.  Mid quality (hero adds stowage / rivets)."""
    info = dict(length=6.02, beam=2.88, height=2.54, draft=0.0, bow_local=(0, 3.0, 0.6), stern_local=(0, -2.9, 0.6),
                half_beam=1.44, prop_local=(0, -3.0, 0.9), lod=lod, ground_origin=1)
    c, coll = _vehicle('m7', name, coll, lod, info)
    q = 'hero' if lod == 'hero' else 'mid'
    M = _mats(q)
    mb = hs.MB()
    far = lod == 'far'
    mb.box_pts((-0.88, -2.60, 0.48), (0.88, 2.45, 1.00), 'od')                                 # lower hull tub
    W2 = 1.21
    # nose (cast, three-piece look) and the sloped front plate up to the open compartment
    nose = []
    for k in range(9):
        a_ = math.radians(-100 + 190 * k / 8)
        nose.append((2.46 + 0.36 * math.cos(a_) * 0.9, 0.80 + 0.34 * math.sin(a_)))
    mb.loft([[(x, y, z) for y, z in nose] for x in (-0.95, -0.80, 0.80, 0.95)], 'cast', closed=False, caps=(True, True))
    prof = [(2.46, 1.08), (1.75, 1.62), (-2.52, 1.62), (-2.74, 1.02), (-2.74, 0.96), (2.46, 0.96)]
    mb.loft([[(-W2, y, z) for y, z in prof], [(W2, y, z) for y, z in prof]], 'od', closed=True, caps=(True, True),
            flip=True)
    # fighting compartment: side walls up to 2.25 m from the glacis back to the engine deck, open top
    zt = 2.25
    for sgn in (-1, 1):
        mb.box_pts((sgn * (W2 - 0.02) - (0.02 if sgn > 0 else -0.02), -0.9, 1.62), (sgn * W2, 1.75, zt), 'od')
        if not far:
            for k in range(4):                                                                  # stowage bins
                mb.box_pts((sgn * W2, -0.7 + k * 0.6, 1.70), (sgn * (W2 + 0.06), -0.25 + k * 0.6, 2.05), 'od')
    mb.box_pts((-W2, 1.70, 1.62), (W2, 1.76, zt - 0.05), 'od')                                   # front plate
    mb.box_pts((-W2, -0.95, 1.62), (W2, -0.9, 2.0), 'od')                                        # rear bulkhead
    mb.box_pts((-W2 + 0.05, -0.9, 1.30), (W2 - 0.05, 1.70, 1.34), 'dark')                       # floor
    # 105 mm M2A1 offset right, box mantlet, recoil sleigh
    gx = 0.30
    mb.box_pts((gx - 0.32, 1.55, 1.55), (gx + 0.32, 1.90, 2.05), 'cast')
    mb.cyl((gx, 1.90, 1.82), (gx, 3.60, 1.84), 0.07, 'gun', seg=16)
    mb.cyl((gx, 1.90, 1.82), (gx, 2.25, 1.82), 0.10, 'gun', seg=16)
    mb.box_pts((gx - 0.18, 0.35, 1.62), (gx + 0.18, 1.60, 1.98), 'gun')                         # cradle / breech
    # pulpit (round AA ring) on the right front with the .50 cal
    px, py = 0.80, 1.35
    mb.cyl((px, py, 1.62), (px, py, 2.45), 0.42, 'od', seg=24, caps=False)
    mb.disc_ring((px, py, 2.40), 0.38, 0.46, 0.0, 0.06, 'od', seg=24)
    if not far:
        Mm2 = Matrix.Translation((px, py + 0.1, 2.62)) @ Matrix.Rotation(math.radians(10), 4, 'Z')
        mb.box((0, -0.15, 0), (0.12, 0.55, 0.16), 'gun', Mm2)
        mb.cyl((0, 0.10, 0.02), (0, 1.05, 0.02), 0.03, 'gun', seg=10, M=Mm2)
        mb.cyl((px, py - 0.25, 2.40), (px, py - 0.10, 2.58), 0.025, 'steel', seg=8)
        star(mb, (W2 + 0.065, -0.3, 1.38), 0.28, 'star', normal=(1, 0, 0))
        star(mb, (-W2 - 0.065, -0.3, 1.38), 0.28, 'star', normal=(-1, 0, 0))
        for sgn in (-1, 1):                                                                       # fenders
            mb.box_pts((sgn * 0.92, 2.30, 1.00), (sgn * 1.31, 2.95, 1.03), 'od')
            mb.box_pts((sgn * 1.21, -2.70, 0.96), (sgn * 1.31, 2.30, 1.00), 'od')
    _running_gear(mb, lod)
    body = mb.build(name + '_body', coll, M, smooth=38, bevel=0.008 if lod == 'hero' else 0.0)
    cc.attach(c, 'body', body)
    if number and not far:
        bumper_code(c, number, coll)
    for ob in c.objects:
        if ob.type in ('MESH', 'CURVE'):
            hs.init_state(ob, wl=-99.0, dirt=0.5)
    return c


def _wading_trunks(mb, lod):
    """US deep-wading kit: a tall box trunk over the engine-deck air intakes and an exhaust trunk off the rear plate,
    both reaching above head height (forces.json shermanWading)."""
    # air intake trunk: rises from the rear deck just behind the turret, leaning back
    base = [(-0.62, -0.75), (0.62, -0.75), (0.62, -1.25), (-0.62, -1.25)]
    top_y, top_z = -1.45, 3.05
    rings = [[(x, y, 1.91) for x, y in base], [(x * 0.85, y + (top_y + 1.0) * 0.5 + 0.0, 2.45) for x, y in base],
             [(x * 0.72, top_y + (y + 1.0) * 0.6, top_z) for x, y in base]]
    mb.loft(rings, 'od', closed=True, caps=(False, True))
    mb.box_pts((-0.48, top_y - 0.20, top_z), (0.48, top_y + 0.20, top_z + 0.04), 'od')
    # exhaust trunk: from the rear plate up and back
    rings = [[(x, -2.78 + dy, z) for x, dy in ((-0.75, 0.0), (0.75, 0.0), (0.75, -0.42), (-0.75, -0.42))]
             for z in (1.0, 1.9)]
    rings.append([(x * 0.8, -3.05 + dy, 3.10) for x, dy in ((-0.75, 0.0), (0.75, 0.0), (0.75, -0.36),
                                                            (-0.75, -0.36))])
    mb.loft(rings, 'od', closed=True, caps=(True, False))
    mb.box_pts((-0.55, -3.43, 3.10), (0.55, -3.02, 3.14), 'dark')
    for z in (1.5, 2.4):                                                                      # bracing straps
        mb.box_pts((-0.78, -2.85, z - 0.03), (0.78, -2.80, z + 0.03), 'steel')
    # sealing tape on the turret ring and mantlet (darker band)
    mb.cyl((0, 0.28, 1.88), (0, 0.28, 1.94), 1.035, 'dark', seg=32, caps=False)


def _dozer_blade(mb, lod):
    """M1 dozer blade ~10 ft (3.15 m) wide on push arms to the middle bogies, hydraulic rams over the nose
    (forces.json tankDozer).  Carried a little raised."""
    W = 3.15
    n = 10
    prof = []
    for k in range(n + 1):
        t = k / n
        prof.append((3.42 - 0.20 * math.sin(math.pi * t) + 0.10 * t, 0.12 + 1.0 * t))     # moldboard, concave forward
    for (y0, z0), (y1, z1) in zip(prof, prof[1:]):
        mb.plate([(-W / 2, y0, z0), (W / 2, y0, z0), (W / 2, y1, z1), (-W / 2, y1, z1)], 0.025, 'od')
    mb.box_pts((-W / 2, 3.38, 0.04), (W / 2, 3.48, 0.13), 'steel')                               # cutting edge
    for x in (-W / 2, -1.0, -0.33, 0.33, 1.0, W / 2):                                              # back ribs
        pts = [(x, y - 0.02 - 0.12 * math.sin(math.pi * (z - 0.12)), z) for y, z in prof]
        for (p0, p1) in zip(pts, pts[1:]):
            mb.beam(p0, p1, 0.05, 0.10, 'od', up=(0, -1, 0))
    for sgn in (-1, 1):
        mb.beam((sgn * 1.30, 3.25, 0.45), (sgn * 1.30, 0.0, 0.55), 0.14, 0.18, 'od')              # push arms
        mb.beam((sgn * 0.55, 3.20, 0.95), (sgn * 0.55, 2.55, 1.30), 0.09, 0.09, 'steel')          # hydraulic rams
        mb.cyl((sgn * 0.55, 2.55, 1.30), (sgn * 0.55, 2.40, 1.36), 0.06, 'od', seg=10)


def _dd_plan(n=24):
    """Plan of the DD screen (x, y): pointed / rounded bow forward of the tank, square-ish stern."""
    pts = []
    L0, L1, B = -3.10, 4.45, 1.52
    for k in range(n):
        t = k / (n - 1)
        y = L1 - (L1 - L0) * t
        # half-breadth: full aft of y=1.4, curving to the bow
        if y > 1.2:
            u = (y - 1.2) / (L1 - 1.2)
            hb = B * math.sqrt(max(0.0, 1 - u ** 2.2))
        elif y < -1.6:                                   # round 2: rounded stern quarters (boat shape, not a tub)
            u = (-1.6 - y) / (-1.6 - L0)
            hb = B * (0.62 + 0.38 * math.sqrt(max(0.0, 1 - u ** 2.4)))
        else:
            hb = B
        pts.append((hb, y))
    right = pts
    left = [(-x, y) for x, y in reversed(pts)]
    return [(x, y) for x, y in right] + [(x, y) for x, y in left[1:-1]]


def _dd_fittings(mb, lod):
    """Boat-shaped deck at track-guard level and the two propellers at the rear."""
    plan = _dd_plan(28)
    mb.prism(plan, 0.98, 1.04, 'od')
    for sgn in (-1, 1):
        Mp = Matrix.Translation((sgn * 0.75, -3.25, 0.70))
        mb.cyl((0, 0.15, 0.25), (0, 0.15, 0.0), 0.05, 'steel', seg=8, M=Mp)
        mb.cyl((0, 0.18, 0), (0, -0.05, 0), 0.07, 'steel', seg=10, M=Mp)
        for k in range(3):
            R = Mp @ Matrix.Rotation(k * 2 * math.pi / 3, 4, 'Y') @ Matrix.Rotation(math.radians(25), 4, 'Z')
            mb.box((0.19, 0, 0), (0.30, 0.012, 0.13), 'steel', R)


def _dd_screen(c, coll, M, lod, screen):
    """Canvas flotation screen: 36 vertical rubber air tubes, hoops at mid-height and top, hinged struts; shape key
    'collapsed' folds it round the hull at deck level.  c.pivots['screen'] carries the value (0 down .. 1 up) - use
    set_screen()."""
    n_tube = 36
    plan = _dd_plan(80)
    # resample the plan perimeter evenly
    P = [Vector((x, y, 0)) for x, y in plan]
    per = [0.0]
    for i in range(1, len(P) + 1):
        per.append(per[-1] + (P[i % len(P)] - P[i - 1]).length)
    T = per[-1]

    def at(s):
        s %= T
        for i in range(len(P)):
            if per[i + 1] >= s:
                t = (s - per[i]) / max(1e-9, per[i + 1] - per[i])
                return P[i].lerp(P[(i + 1) % len(P)], t)
        return P[0]
    nper = cc.seg(lod, 288, 144, 48)
    H = 1.95
    z0 = 1.03
    nz = cc.seg(lod, 20, 10, 4)
    mb = hs.MB()
    cy = 0.6                                                     # plan centre used for radial directions
    rings = []
    for j in range(nz + 1):
        h = H * j / nz
        ring = []
        for i in range(nper):
            p = at(T * i / nper)
            d = Vector((p.x, p.y - cy, 0)).normalized()
            ph = (i * n_tube / nper) % 1.0
            pillar = math.exp(-((ph - 0.5) / 0.09) ** 2)                # rubber air pillar bulges the canvas out
            # round 2: the wet canvas sags inward between pillars (3-6 cm, most between the hoops), with creases
            hh = j / nz
            bay = 0.55 + 0.45 * abs(math.sin(math.pi * (hh / 0.48 if hh < 0.48 else (hh - 0.48) / 0.52)))
            pid = int(i * n_tube / nper)
            belly = (0.035 + 0.025 * ((pid * 7919) % 13) / 12.0) * math.sin(math.pi * ph) ** 2 * (1.0 - pillar) * bay
            crease = 0.006 * math.sin(ph * math.pi * 6 + hh * 9.0 + pid) * (1.0 - pillar)
            q = p + d * (0.045 * pillar - belly + crease)
            ring.append((q.x, q.y, z0 + h))
        rings.append(ring)
    mb.loft(rings, 'canvas', closed=True)
    for hz in (H * 0.48, H - 0.02):
        pts = [at(T * i / 120) for i in range(121)]
        mb.tube([(p.x + Vector((p.x, p.y - cy, 0)).normalized().x * 0.05,
                  p.y + Vector((p.x, p.y - cy, 0)).normalized().y * 0.05, z0 + hz) for p in pts], 0.022, 'steel',
                seg=6, caps=False)
    me = mb.build(c.root.name + '_screen', coll, M, smooth=40, mesh_only=True)
    ob = bpy.data.objects.new(c.root.name + '_screen', me)
    coll.objects.link(ob)
    # shape key: collapse - z squashed into wavy folds near the deck, pulled in towards the hull
    ob.shape_key_add(name='Basis')
    sk = ob.shape_key_add(name='collapsed')
    for v, kv in zip(me.vertices, sk.data):
        co = v.co
        h = max(0.0, min(1.0, (co.z - z0) / H))
        a = math.atan2(co.y - cy, co.x)
        d = Vector((math.cos(a), math.sin(a), 0))
        fold = 0.075 * math.sin(h * math.pi * 9.0) * (0.7 + 0.3 * math.sin(a * 7.0 + 1.3))   # concertina folds
        zz = z0 + 0.04 + h * 0.34 + 0.03 * math.sin(a * 11.0 + h * 4.0)
        kv.co = Vector((co.x, co.y, 0)) * (0.985 - 0.03 * h) + d * fold + Vector((0, 0, zz))
    sk.value = 1.0 - screen
    cc.attach(c, 'screen', ob)
    # struts: long hinged struts fore and aft holding the screen up (separate object, rotate with the value)
    piv = hs.empty(c.root.name + '_screen_ctl', coll, parent=c.root, size=0.2)
    piv['screen'] = float(screen)
    c.pivots['screen'] = piv
    sb = hs.MB()
    for sgn in (-1, 1):
        for (y0, y1) in ((2.4, 1.6), (-2.5, -1.7)):
            sb.beam((sgn * 1.25, y0, z0), (sgn * 1.35, y1, z0 + H * 0.95), 0.05, 0.05, 'steel')
    st = sb.build(c.root.name + '_struts', coll, M, smooth=30)
    cc.attach(c, 'struts', st)
    # drive the shape key and the struts from the control property
    d = sk.driver_add('value').driver
    d.type = 'SCRIPTED'
    var = d.variables.new(); var.name = 'v'; var.type = 'SINGLE_PROP'
    var.targets[0].id = piv; var.targets[0].data_path = '["screen"]'
    d.expression = '1 - v'
    for i in (2,):
        fc = st.driver_add('scale', i)
        dd = fc.driver; dd.type = 'SCRIPTED'
        vv = dd.variables.new(); vv.name = 'v'; vv.type = 'SINGLE_PROP'
        vv.targets[0].id = piv; vv.targets[0].data_path = '["screen"]'
        dd.expression = '0.12 + 0.88 * v'
    st.location = (0, 0, 0)


def set_screen(c, v, frame=None):
    """DD screen: 1 = raised (swimming), 0 = collapsed (on the beach).  Keyable."""
    piv = c.pivots.get('screen')
    if piv is None:
        return
    piv['screen'] = float(v)
    if frame is not None:
        piv.keyframe_insert('["screen"]', frame=frame)


# ====================================================================================================== DUKW
_DUKW_KEYS = [
    (-4.72, dict(hg=1.25, zg=1.55, hc=1.18, zc=0.72, zk=0.62)),
    (-3.6, dict(hg=1.25, zg=1.55, hc=1.20, zc=0.62, zk=0.48)),
    (2.6, dict(hg=1.25, zg=1.50, hc=1.20, zc=0.62, zk=0.48)),
    (3.9, dict(hg=1.18, zg=1.48, hc=1.05, zc=0.80, zk=0.75)),
    (4.72, dict(hg=1.00, zg=1.45, hc=0.85, zc=1.10, zk=1.10)),
]


def dukw(name='dukw', coll=None, lod='mid', load='howitzer', number='7FA'):
    """DUKW: boat hull on six wheels; cab with windscreen; cargo hold (load='howitzer': a 105 mm M2A1 lashed in,
    sandbags; forces.json dukw omahaNotes - 111th FA Bn)."""
    info = dict(length=9.45, beam=2.51, height=2.70, draft=1.25, bow_local=(0, 4.7, 1.25), stern_local=(0, -4.7, 1.2),
                half_beam=1.25, prop_local=(0, -4.4, 0.75), lod=lod, ground_origin=1, float_z=-1.05)
    c, coll = _vehicle('dukw', name, coll, lod, info)
    q = 'hero' if lod == 'hero' else 'mid'
    M = _mats(q)
    mb = hs.MB()
    nst = cc.seg(lod, 48, 18, 8)
    ys = [-4.72 + 9.44 * i / (nst - 1) for i in range(nst)]
    st = cc.interp_stations(_DUKW_KEYS, ys)
    nsd = cc.seg(lod, 6, 3, 2)
    rings = [cc.ring_from_half(cc.section(n_side=nsd, n_bot=nsd, **s), y) for y, s in st]
    mb.loft(rings, 'od', closed=False, caps=(True, True))
    # deck, hold coaming, cab, windscreen
    for (y0, y1) in ((2.0, 4.72), (-4.72, -2.6)):                                              # fore / aft decks
        dys = [y0 + (y1 - y0) * k / 8 for k in range(9)]
        dst = cc.interp_stations(_DUKW_KEYS, dys)
        mb.loft([[(s_['hg'], y, s_['zg']), (-s_['hg'], y, s_['zg'])] for y, s_ in dst], 'od', closed=False)
    mb.box_pts((-1.15, -2.6, 0.75), (1.15, 1.2, 0.80), 'od')                                 # hold floor
    for sgn in (-1, 1):
        mb.box_pts((sgn * 1.1, -2.6, 1.5), (sgn * 1.18, 1.2, 1.62), 'od')                     # coaming
    mb.box_pts((-1.1, 1.2, 0.8), (1.1, 2.0, 1.15), 'od')                                       # seats box
    if lod != 'far':
        for (x0, x1, z0, z1) in ((-1.1, 1.1, 1.50, 1.58), (-1.1, 1.1, 2.28, 2.35), (-1.1, -1.02, 1.5, 2.35),
                                 (1.02, 1.1, 1.5, 2.35), (-0.05, 0.05, 1.5, 2.35)):           # windscreen frame
            mb.box_pts((x0, 1.94, z0), (x1, 2.0, z1), 'od')
        mb.box_pts((-1.02, 1.96, 1.58), (-0.05, 1.98, 2.28), 'glass')
        mb.box_pts((0.05, 1.96, 1.58), (1.02, 1.98, 2.28), 'glass')
        Ms = Matrix.Translation((-0.55, 1.6, 1.55)) @ Matrix.Rotation(math.radians(55), 4, 'X')
        mb.torus((0, 0, 0), 0.22, 0.015, 'rubber', seg=20, seg2=5, M=Ms)
        # canvas top frame (bows) over the hold
        for y in (-2.2, -0.8, 0.6):
            mb.tube([(-1.12, y, 1.6), (-1.12, y, 2.45), (1.12, y, 2.45), (1.12, y, 1.6)], 0.02, 'steel', seg=6)
        # bilge pump outlet, rope fender, mast
        mb.tube([(x * 1.255, y, 1.30) for x, y in ((1, -4.0), (1, 3.4))], 0.04, 'wood', seg=6)
        mb.tube([(-x * 1.255, y, 1.30) for x, y in ((1, -4.0), (1, 3.4))], 0.04, 'wood', seg=6)
    # six wheels + axles, rudder, propeller tunnel
    for y in (2.75, -0.30, -1.55):
        for sgn in (-1, 1):
            truck_wheel(mb, (sgn * 1.05, y, 0.46), 0.46, 0.28, 'od', 'rubber', lod=lod, side=sgn)
    mb.box_pts((-0.03, -4.95, 0.55), (0.03, -4.65, 1.05), 'od')                                # rudder
    if lod != 'far':
        # wheel housings (arched fenders over each wheel / wheel pair, the hull bottom is above the wheels)
        for (yc, half) in ((2.75, 0.62), (-0.925, 1.25)):
            for sgn in (-1, 1):
                pts = []
                for k in range(13):
                    a = math.pi * k / 12
                    pts.append((sgn * 1.20, yc + math.cos(a) * half, 0.46 + math.sin(a) * 0.56))
                for (p0, p1) in zip(pts, pts[1:]):
                    mb.plate([p0, p1, (p1[0] - sgn * 0.32, p1[1], p1[2]), (p0[0] - sgn * 0.32, p0[1], p0[2])], 0.012,
                             'od')
        # propeller tunnel + propeller, surf plate (wave deflector) folded on the fore deck, towing eye, rub rails,
        # cleats, engine hatch with louvres, spare wheel on the aft deck
        mb.cyl((0, -4.5, 0.62), (0, -3.6, 0.62), 0.26, 'od', seg=16, caps=False)
        for k in range(3):
            R = Matrix.Translation((0, -4.62, 0.62)) @ Matrix.Rotation(k * 2 * math.pi / 3, 4, 'Y') @ \
                Matrix.Rotation(math.radians(25), 4, 'Z')
            mb.box((0.11, 0, 0), (0.18, 0.012, 0.10), 'steel', R)
        Mp = Matrix.Translation((0, 3.55, 1.47)) @ Matrix.Rotation(math.radians(-62), 4, 'X')
        mb.box((0, 0, 0.22), (1.9, 0.012, 0.46), 'od', Mp)                                    # surf plate (folded)
        for x in (-0.8, 0.0, 0.8):
            mb.box((x, -0.02, 0.22), (0.05, 0.03, 0.44), 'od', Mp)
        cc.pad_eye(mb, (0, 4.75, 1.15), 'steel', normal=(0, 1, 0), r=0.06)
        for sgn in (-1, 1):
            cc.cleat(mb, (sgn * 1.05, 4.0, 1.48), 'steel')
            cc.cleat(mb, (sgn * 1.05, -4.2, 1.55), 'steel')
        mb.box_pts((-0.75, 2.25, 1.50), (0.75, 3.35, 1.53), 'od')                              # engine hatch
        if lod == 'hero':
            for k in range(9):
                yy = 2.35 + k * 0.11
                mb.box_pts((-0.65, yy, 1.53), (0.65, yy + 0.045, 1.55), 'od')                 # louvres
            for sgn in (-1, 1):                                                                 # hatch hinges, handles
                mb.cyl((sgn * 0.5 - 0.06, 2.25, 1.54), (sgn * 0.5 + 0.06, 2.25, 1.54), 0.02, 'steel', seg=8)
            mb.tube([(-0.15, 3.30, 1.53), (-0.15, 3.30, 1.60), (0.15, 3.30, 1.60), (0.15, 3.30, 1.53)], 0.012,
                    'steel', seg=6)
            # dashboard, seats, gear levers in the cab
            mb.box_pts((-1.0, 1.85, 1.30), (1.0, 1.93, 1.52), 'od')
            for x in (-0.55, 0.5):
                mb.box_pts((x - 0.25, 1.25, 1.15), (x + 0.25, 1.60, 1.22), 'canvas')
                mb.box_pts((x - 0.25, 1.20, 1.22), (x + 0.25, 1.26, 1.55), 'canvas')
            for k in range(3):
                mb.cyl((-0.15 + k * 0.1, 1.7, 1.15), (-0.18 + k * 0.1, 1.62, 1.55), 0.012, 'steel', seg=6)
        truck_wheel(mb, (0.0, -3.9, 1.62), 0.46, 0.28, 'od', 'rubber', lod=lod, side=1) if False else None
        Mw = Matrix.Translation((0.0, -3.75, 1.71)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        mb.cyl(tuple(Mw @ Vector((-0.14, 0, 0))), tuple(Mw @ Vector((0.14, 0, 0))), 0.46, 'rubber', seg=24)  # spare
        mb.cyl(tuple(Mw @ Vector((0.14, 0, 0))), tuple(Mw @ Vector((0.16, 0, 0))), 0.32, 'od', seg=24)
    if load == 'howitzer' and lod != 'far':
        # 105 mm M2A1 howitzer, trails closed, lashed in the hold + sandbags
        mb.cyl((0, -1.5, 1.35), (0, 1.0, 1.35), 0.07, 'gun', seg=12)
        mb.box_pts((-0.35, -1.9, 1.1), (0.35, -0.9, 1.55), 'od')
        mb.box_pts((-0.6, -0.9, 1.05), (0.6, -0.85, 1.75), 'od')                               # shield
        for sgn in (-1, 1):
            road_wheel(mb, (sgn * 0.85, -1.3, 1.25), 0.40, 0.2, 'od', 'rubber', seg=16, spokes=False)
        for k in range(10):
            x = -0.9 + (k % 5) * 0.45
            y = -2.4 + (k // 5) * 0.4
            mb.box((x, y, 0.92), (0.40, 0.25, 0.16), 'canvas')
    if lod != 'far':
        star(mb, (1.235, 0.5, 1.15), 0.28, 'star', normal=(1, 0, 0))
        star(mb, (-1.235, 0.5, 1.15), 0.28, 'star', normal=(-1, 0, 0))
    body = mb.build(name + '_body', coll, M, smooth=40, bevel=0.006 if lod == 'hero' else 0.0)
    cc.attach(c, 'body', body)
    for ob in c.objects:
        if ob.type == 'MESH':
            hs.init_state(ob, wl=-99.0, dirt=0.4)
    c.proxy = cc.proxy_from_rings(name + '_proxy', rings, coll)
    c.proxy.parent = c.root
    return c


# ====================================================================================================== jeep
def jeep(name='jeep', coll=None, lod='mid', fording=True, screen='down'):
    """Willys MB / Ford GPW, 3.36 x 1.57 m, 80 in wheelbase; windscreen folded; fording kit (forces.json jeep)."""
    info = dict(length=3.36, beam=1.57, height=1.32 if screen == 'down' else 1.77, lod=lod, ground_origin=1,
                bow_local=(0, 1.7, 0.4), stern_local=(0, -1.7, 0.4), half_beam=0.78)
    c, coll = _vehicle('jeep', name, coll, lod, info)
    q = 'hero' if lod == 'hero' else 'mid'
    M = _mats(q)
    mb = hs.MB()
    wb = 2.03
    tr = 1.23                                                  # track (49 in)
    wr = 0.36                                                  # 6.00-16 tyre
    yf, yr = wb / 2 + 0.10, -wb / 2 + 0.10                     # axle positions
    # chassis rails, floor
    for sx in (-0.38, 0.38):
        mb.box_pts((sx - 0.04, -1.60, 0.40), (sx + 0.04, 1.30, 0.50), 'od')
    mb.box_pts((-0.70, -1.60, 0.47), (0.70, 0.25, 0.51), 'od')                               # floor
    # body tub sides with the rear wheel arch, rear panel, scuttle
    arch = [(yr + 0.42 * math.cos(a), 0.36 + 0.42 * math.sin(a)) for a in
            [math.radians(d) for d in range(0, 181, 20)]]
    side = [(0.25, 0.47), (0.25, 0.97)] + [(-1.62, 0.95), (-1.62, 0.47)]
    side = [(0.25, 0.47), (0.25, 0.97), (-1.62, 0.95), (-1.62, 0.47)]
    arch = [(yr + 0.40 * math.cos(a), 0.36 + 0.40 * math.sin(a)) for a in
            [math.radians(d) for d in range(0, 181, 20)]]
    # top edge with the characteristic door cut-out beside the front seats (no doors on the MB / GPW)
    poly = [(0.25, 0.97), (0.12, 0.97), (0.05, 0.80), (-0.02, 0.77), (-0.38, 0.77), (-0.45, 0.80), (-0.52, 0.95),
            (-1.62, 0.95), (-1.62, 0.47), (yr - 0.40, 0.47)] + \
        [(y, max(z, 0.47)) for y, z in reversed(arch)] + [(yr + 0.40, 0.47), (0.25, 0.47)]
    for sx in (-1, 1):
        M2 = Matrix(((0, 0, 1, sx * 0.72), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        mb.prism([(y, z) for y, z in reversed(poly)], -0.015, 0.015, 'od', M=M2)
        mb.box_pts((sx * 0.72 - 0.02, -1.62, 0.93), (sx * 0.72 + 0.02, -0.52, 0.98), 'od')    # top rail (rear)
    mb.box_pts((-0.72, -1.64, 0.47), (0.72, -1.60, 0.95), 'od')                              # rear panel
    mb.box_pts((-0.72, 0.18, 0.47), (0.72, 0.28, 1.00), 'od')                                # scuttle / dash
    # hood, grille with headlights, front fenders, bumper
    hood = [(0.28, 1.00), (1.20, 0.98), (1.25, 0.92), (1.25, 0.60), (0.28, 0.60)]
    mb.loft([[(x, y, z) for y, z in hood] for x in (-0.50, -0.47, 0.47, 0.50)], 'od', closed=True, caps=(True, True))
    mb.box_pts((-0.48, 1.25, 0.45), (0.48, 1.29, 0.95), 'od')                                # grille panel
    if lod != 'far':
        for k in range(9):
            x = -0.28 + k * 0.07
            mb.box_pts((x - 0.022, 1.288, 0.56), (x + 0.022, 1.296, 0.90), 'dark')
        for sx in (-0.39, 0.39):
            mb.cyl((sx, 1.26, 0.80), (sx, 1.33, 0.80), 0.085, 'od', seg=14)
            mb.cyl((sx, 1.33, 0.80), (sx, 1.335, 0.80), 0.075, 'glass', seg=14)
    for sx in (-1, 1):
        mb.box_pts((sx * 0.50, 0.30, 0.86), (sx * 0.79, 1.40, 0.89), 'od')                   # flat front fender
        mb.box_pts((sx * 0.50, 0.30, 0.60), (sx * 0.53, 1.40, 0.88), 'od')
        mb.box_pts((sx * 0.72, 0.25, 0.47), (sx * 0.79, 0.35, 0.88), 'od')                  # step / splash
    mb.box_pts((-0.78, 1.38, 0.36), (0.78, 1.48, 0.50), 'steel')                              # bumper
    # wheels (inside the fenders)
    for sx in (-1, 1):
        for y in (yf, yr):
            road_wheel(mb, (sx * tr / 2, y, wr), wr, 0.16, 'od', 'rubber', seg=22, spokes=False)
    # windscreen (folded flat on the hood, or up), seats, wheel, spare, jerrycan, fording kit
    if screen == 'down':
        mb.box_pts((-0.66, 0.30, 1.00), (0.66, 0.78, 1.04), 'steel')
        mb.box_pts((-0.6, 0.34, 1.04), (0.6, 0.74, 1.045), 'glass')
    else:
        mb.box_pts((-0.66, 0.24, 1.00), (0.66, 0.28, 1.44), 'steel')
    if lod != 'far':
        for sx in (-0.33, 0.33):
            mb.box_pts((sx - 0.22, -0.45, 0.62), (sx + 0.22, -0.05, 0.72), 'canvas')
            mb.box_pts((sx - 0.22, -0.48, 0.72), (sx + 0.22, -0.40, 1.08), 'canvas')
        mb.box_pts((-0.60, -1.40, 0.62), (0.60, -0.80, 0.72), 'canvas')
        mb.box_pts((-0.60, -1.45, 0.72), (0.60, -1.38, 1.00), 'canvas')
        Ms = Matrix.Translation((-0.33, 0.05, 1.08)) @ Matrix.Rotation(math.radians(60), 4, 'X')
        mb.torus((0, 0, 0), 0.19, 0.012, 'rubber', seg=20, seg2=5, M=Ms)
        mb.cyl((-0.33, 0.20, 0.70), (-0.33, 0.07, 1.06), 0.02, 'steel', seg=8)
        road_wheel(mb, (0, -1.72, 0.72), wr, 0.16, 'od', 'rubber', seg=20, spokes=False)
        mb.box_pts((0.42, -1.75, 0.50), (0.62, -1.64, 0.95), 'od')                              # jerrycan
        if fording:
            mb.tube([(0.55, -1.55, 0.45), (0.70, -1.66, 0.55), (0.70, -1.66, 1.70)], 0.035, 'steel', seg=8)
            mb.tube([(-0.55, 0.90, 0.95), (-0.70, 0.40, 1.00), (-0.70, 0.30, 1.85)], 0.045, 'steel', seg=8)
            mb.cyl((-0.70, 0.30, 1.85), (-0.70, 0.38, 1.92), 0.06, 'steel', seg=8)
        mb.cyl((0.62, -1.30, 0.95), (0.62, -1.30, 2.6), 0.008, 'steel', seg=6)                # whip antenna
        star(mb, (0, 0.75, 1.003), 0.20, 'star', normal=(0, 0, 1), up=(0, 1, 0))
    body = mb.build(name + '_body', coll, M, smooth=40, bevel=0.005 if lod == 'hero' else 0.0)
    cc.attach(c, 'body', body)
    for ob in c.objects:
        if ob.type == 'MESH':
            hs.init_state(ob, wl=-99.0, dirt=0.5)
    return c
