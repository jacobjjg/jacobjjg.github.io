"""dressing.py - what the men left on the sand: helmets, packs, rifles, ammunition cans and crates, lifebelts, gas-mask
bags, satchels, bangalore sections, bedrolls, ration cartons and cases, coils of wire, raincoats, boat timber, torn
paper (Blender 5.0, Cycles).

README
======
    import dressing
    n = dressing.scatter(s0, s1, t='08:00', amount=1.0)            # dress the beach between shore positions s0..s1
    n = dressing.scatter(s0, s1, d0=60, d1=140, t=T, amount=1.5, zones=('edge', 'obstacles'), view=W['view'])
    dressing.place('ammo_can', x, y, yaw=0.4, sink=0.3)            # one hand-placed piece (a hero prop by the lens)
    dressing.kinds()                                               # the 19 prototype names

Reference: LOOK.md 6 (density: 'packs, helmets, rifles, ammunition boxes, lifebelts and bodies between them') and
the frames R4 / R5 (spr013, spr016, spr020): the sand between the obstacles is littered - an ammunition can in the
foreground, pale lifebelts, black gas-mask bags, a wooden crate, paper.  Without it the flat reads as an empty set.
Round 2b (after the review): three to five times the amount, lying in HEAPS (2-3 m clumps, up to three pieces per
1.25 m cell; some obstacles bare, some with ten pieces at their foot); values spread from wet-black (ammunition cans,
gas-mask bags, raincoats) to pale (lifebelts, pine crates, paper); the pack is a sagging soft form; large pieces
(long crates, ration cases, boat timber, raincoats: LARGE) that a 200 mm lens still shows at 150-200 m.

scatter(s0, s1, d0=None, d1=None, t=, amount=1.0, seed=0, zones=ZONES, kinds=None, view=None, coll=None,
        far=260.0, name='dressing') -> number of pieces
    s0, s1    metres along the shingle toe (world.shore_xy); d0, d1 limit the band across the beach (default: from
              3 m behind the shingle toe to 4 m out into the water).
    t         the documentary clock: the water's edge moves with the tide and the litter lies along it.
    amount    overall density (1 = the default below; 0.5 a thin first wave; 2 the crowded Fox Green of 08:00+).
    zones     where pieces lie, each with its own density (pieces per m^2 at amount 1, before clumping):
                'edge'       the water's edge: 3 m out (awash, floating things only where deeper than 0.25 m) to
                             18 m up the sand, in clusters where boat teams came off (~every 35 m)      0.24
                'obstacles'  round every obstacle that is not under water, mostly on its landward side   0.85 (r < 3.2 m,
                             times 0.15-2 per obstacle: about 1 to 12 pieces each)
                'shingle'    the last 7 m of sand and the shingle bank, where men lay                    0.26
                'flat'       a thin trail across the open flat in lanes up the beach                      0.07
    kinds     dict name -> weight to change the mix (default MIX); view (world_props.View) culls to the camera and
              drops small pieces (SMALL) beyond 90 m; far = no pieces beyond that distance from the view.
    Every piece is hashed from its own 1.25 m world cell and layer (shore coordinates): position, kind, heading, tilt
    and how deep it has sunk (0-45 % of its height; more in wet sand) are the same in every shot, whatever the region
    asked for; the region, the tide and 'amount' only decide which cells show.  Pieces are instances of 19 small
    prototypes (30-1500 triangles each) through world_props.instance_points - thousands cost almost nothing.
    Call it once per stretch (each call adds an instancer).

Sourced: what the assault troops carried and dropped (research/forces.md: M1 helmet, M1928 haversack - without the
blanket roll in the assault waves, M1 rifle in its Pliofilm cover, .30 ammunition cans, M1926 inflatable lifebelt
worn by every man, the black rubberised assault gas-mask bag, satchel charges, bangalore torpedoes and wire of the
gap teams, K / D ration cartons).  Invented: every position and the amounts - seeded, deterministic, and deliberately
denser where the record puts men (water's edge, behind the obstacles, the shingle: assault.md sections 3-4); the
long crates, ration cases and boat timber are plausible flotsam of the wrecked craft, not recorded items.
"""
import math, os, sys
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import world
import world_props as wp
import terrain_model as tm
from nb import new_material

ZONES = ('edge', 'obstacles', 'shingle', 'flat')
# pieces per m^2 at amount 1 (round 2b: three to five times the first pass - R5 holds 40+ pieces in the area where
# the first pass had 8)
DENSITY = dict(edge=0.24, obstacles=0.85, shingle=0.26, flat=0.07)      # flat: twice the first figure - a long lens
#                                                                         from the sea wall saw one piece on 100 m of sand
# name -> weight in the mix; 'float' pieces may lie in the shallows; 'small' pieces are dropped beyond 90 m
MIX = dict(helmet=0.09, helmet_up=0.03, pack=0.14, rifle=0.10, ammo_can=0.10, crate=0.05, lifebelt=0.08,
           lifebelt_s=0.08, gasmask_bag=0.08, bangalore=0.02, wire_coil=0.015, paper=0.07, carton=0.04, bedroll=0.03,
           crate_long=0.025, ration_case=0.03, plank=0.02, satchel=0.04, tarp=0.03)
FLOATS = ('pack', 'crate', 'lifebelt', 'lifebelt_s', 'paper', 'carton', 'bedroll', 'crate_long', 'ration_case',
          'plank', 'tarp')
SMALL = ('paper', 'carton', 'helmet', 'helmet_up', 'gasmask_bag')
LARGE = ('crate_long', 'plank', 'tarp', 'crate', 'ration_case', 'lifebelt_s')    # what a long lens still sees at 150 m
CELL = 1.25
LAYERS = 3                                    # independent hashed pieces per cell: litter lies in heaps


# ======================================================================================================== materials
def _mat(name, color, rough=0.7, noise=0.3, scale=7.0, sand=0.35, metal=0.0):
    """Painted / canvas / wood surface that has been in the surf: mottled, wet-dark and glossy near the water, with
    wet sand stuck to it low down and in patches."""
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    _, _, zl = g.sepxyz(wc)
    _, _, pz = g.sepxyz(g.geom('Position'))
    sea_z = g.attr('omaha_sea_z', 'Fac', 'VIEW_LAYER')
    n = g.noise(wc, scale, 4, 0.6)
    c = g.mix(noise, color, g.ramp(n, [(0.3, (0.6, 0.6, 0.6)), (0.7, (1.3, 1.27, 1.22))]), blend='MULTIPLY')
    wet = g.one_minus(g.smooth(0.15, 1.3, g.sub(pz, sea_z)))               # soaked at the edge, damp higher up
    c = g.mix(g.mul(wet, 0.45), c, g.mix(1.0, c, (0.5, 0.5, 0.5), blend='MULTIPLY'))
    sm = g.mul(g.smooth(0.50, 0.72, g.add(g.noise(wc, 11.0, 3, 0.6), g.mul(g.sub(0.10, zl), 2.2))), sand)
    c = g.mix(sm, c, (0.15, 0.125, 0.095))
    r = g.mixf(wet, rough, max(0.12, rough * 0.4))
    r = g.mixf(sm, r, 0.75)
    b = g.principled(base=c, rough=r, metal=metal, normal=g.bump(n, 0.15, 0.01))
    g.output_material(b.outputs[0])
    return mat


_MATS = {}


def _m(key):
    if key in _MATS and _MATS[key].name in bpy.data.materials:
        return _MATS[key]
    # values spread from wet-black to pale wood (R5: black ammunition boxes and gas-mask bags, pale lifebelts and
    # crates are what the eye finds first; the first pass was all one olive value)
    spec = dict(
        od=((0.060, 0.066, 0.038), 0.55),             # olive-drab paint (helmets, bangalores)
        od_dark=((0.026, 0.029, 0.020), 0.45),        # ammunition cans: dark OD, nearly black when wet
        canvas=((0.092, 0.086, 0.050), 0.9),          # OD canvas and web, damp (darker than the sand: R4 / R5)
        black=((0.014, 0.014, 0.016), 0.38),          # rubberised gas-mask bag
        belt=((0.36, 0.33, 0.23), 0.55),              # lifebelt: pale khaki rubberised fabric (0.44 read as white)
        wood=((0.43, 0.32, 0.185), 0.8),             # raw pine crates (warm: the sky's light is blue)
        paper=((0.70, 0.68, 0.62), 0.85),
        carton=((0.33, 0.245, 0.13), 0.8),            # waxed ration cartons and cases
        steel=((0.060, 0.050, 0.045), 0.5),
        blanket=((0.105, 0.098, 0.072), 0.95),
        tarp=((0.040, 0.044, 0.030), 0.35),           # raincoat / shelter half, wet
        grey=((0.20, 0.225, 0.245), 0.6),             # Navy grey paint on boat timber
    )[key]
    _MATS[key] = _mat('omaha_dress_' + key, spec[0], spec[1], sand=0.12 if key in ('paper', 'belt') else 0.35,
                      metal=0.6 if key == 'steel' else 0.0)
    return _MATS[key]


# ======================================================================================================== mesh bits
def _box(bm, size, c=(0, 0, 0), bevel=0.0, mat=0, rot=None):
    g = bmesh.ops.create_cube(bm, size=1.0)
    vs = g['verts']
    M = Matrix.Diagonal(Vector(size))
    for v in vs:
        v.co = M @ v.co
    if bevel > 0:
        es = list({e for v in vs for e in v.link_edges})
        r = bmesh.ops.bevel(bm, geom=es, offset=bevel, segments=2, affect='EDGES', profile=0.5)
        vs = r['verts']
    R = rot or Matrix.Identity(3)
    for v in vs:
        v.co = Vector(c) + R @ v.co
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = mat
    return vs


def _sweep(bm, pts, rx, rz=None, seg=8, mat=0, closed=False, cap=True):
    """A tube of elliptical section (rx across, rz up) along a polyline."""
    rz = rx if rz is None else rz
    pts = [Vector(p) for p in pts]
    n = len(pts)
    rings = []
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if (closed or i > 0) else p
        b = pts[(i + 1) % n] if (closed or i < n - 1) else p
        t = (b - a)
        if t.length < 1e-9:
            t = Vector((1, 0, 0))
        t.normalize()
        side = t.cross(Vector((0, 0, 1)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = side.cross(t)
        rings.append([bm.verts.new(p + side * (math.cos(k * 2 * math.pi / seg) * rx) +
                                   up * (math.sin(k * 2 * math.pi / seg) * rz)) for k in range(seg)])
    m = n if closed else n - 1
    for i in range(m):
        r0, r1 = rings[i], rings[(i + 1) % n]
        for k in range(seg):
            f = bm.faces.new((r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]))
            f.material_index = mat
    if cap and not closed:
        for r, fl in ((rings[0], True), (rings[-1], False)):
            f = bm.faces.new(r[::-1] if not fl else r)
            f.material_index = mat


def _dome(bm, sx, sy, prof, seg=14, mat=0, z0=0.0, flip=False):
    """Rings of an ellipse-section dome from a (radius factor, z) profile, rim first.  Returns the rim ring."""
    rings = []
    for (r, z) in prof:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z0 + z))])
        else:
            rings.append([bm.verts.new((sx * r * math.cos(k * 2 * math.pi / seg), sy * r * math.sin(k * 2 * math.pi / seg),
                                        z0 + z)) for k in range(seg)])
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(seg):
            k2 = (k + 1) % seg
            vs = (a[k], a[k2], b[0]) if len(b) == 1 else (a[k], a[k2], b[k2], b[k])
            f = bm.faces.new(vs[::-1] if flip else vs)
            f.material_index = mat
    return rings[0]


def _soft(bm, size, c=(0, 0, 0), lumps=0.012, sag=0.15, power=4.0, cuts=4, mat=0, seed=0.0, rot=None):
    """A stuffed soft form (a pack, a bag): a subdivided rounded box of the given size that sags - wider and flat
    where it lies on the sand, lumpy all over.  Returns the verts."""
    from mathutils import noise as mnoise
    n0 = len(bm.verts)
    g = bmesh.ops.create_cube(bm, size=2.0)
    es = list({e for v in g['verts'] for e in v.link_edges})
    bmesh.ops.subdivide_edges(bm, edges=es, cuts=cuts, use_grid_fill=True)
    vs = list(bm.verts)[n0:]                               # new elements are appended
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    R = rot or Matrix.Identity(3)
    for v in vs:
        p = v.co
        n = (abs(p.x) ** power + abs(p.y) ** power + abs(p.z) ** power) ** (1.0 / power)
        q = p / max(n, 1e-6)                                   # a superellipsoid: rounded corners, flat-ish faces
        z01 = (q.z + 1.0) * 0.5
        w = 1.0 + sag * (1.0 - z01) ** 1.5
        co = Vector((q.x * hx * w, q.y * hy * w, max(q.z, -0.80) * hz))
        co += q.normalized() * (mnoise.noise(co * 9.0 + Vector((seed, seed * 1.7, 3.1))) * lumps)
        v.co = Vector(c) + R @ co
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = mat
    return vs


def _finish(name, bm, coll, mats, smooth=True, M=None):
    if M is not None:
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    zmin = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= zmin                                    # every prototype rests on z = 0
    h = max(v.co.z for v in bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = wp._bm_obj(name, bm, coll, mats, smooth=smooth)
    ob['height'] = h
    return ob


# ======================================================================================================== prototypes
def _protos():
    c = wp.proto_collection('proto_dressing')
    if len(c.objects):
        return c
    rnd = np.random.default_rng(44)
    names = sorted(MIX)
    for idx, nm in enumerate(names):
        bm = bmesh.new()
        M = None
        mats = [_m('od')]
        smooth = True
        if nm in ('helmet', 'helmet_up'):
            # M1 helmet shell: 24 x 28 cm, 17 cm deep, a low flared brim; inner face so that an upturned one is a bowl
            prof = [(1.06, -0.012), (1.0, 0.0), (0.99, 0.03), (0.94, 0.075), (0.83, 0.115), (0.64, 0.145),
                    (0.36, 0.161), (0.0, 0.166)]
            rim = _dome(bm, 0.120, 0.140, prof)
            rim_i = _dome(bm, 0.112, 0.132, [(1.0, -0.006), (0.98, 0.03), (0.9, 0.08), (0.7, 0.125), (0.4, 0.148),
                                             (0.0, 0.154)], flip=True)
            for k in range(len(rim)):
                k2 = (k + 1) % len(rim)
                bm.faces.new((rim[k2], rim[k], rim_i[k], rim_i[k2]))
            if nm == 'helmet_up':
                M = Matrix.Rotation(math.radians(168), 4, 'X')
            else:
                M = Matrix.Rotation(math.radians(9), 4, 'X')
        elif nm == 'pack':
            # M1928 haversack as it lies on the sand (round 2b: a stuffed, sagging soft form, not a box): ~32 x 44 x
            # 19 cm, the flap, two straps over it, the entrenching tool, a loose strap.  No blanket roll: the assault
            # waves landed without it.
            mats = [_m('canvas'), _m('blanket'), _m('od')]
            _soft(bm, (0.32, 0.44, 0.19), (0, 0, 0.095), lumps=0.016, sag=0.17, seed=1.0)
            _soft(bm, (0.29, 0.24, 0.045), (0, 0.075, 0.172), lumps=0.004, sag=0.0, power=6.0, cuts=2, seed=2.0)

            def top(x, y):
                return 0.095 + 0.095 * max(0.0, 1.0 - (abs(x) / 0.16) ** 4 - (abs(y) / 0.22) ** 4) ** 0.25
            for x in (-0.085, 0.085):
                _sweep(bm, [(x, y, top(x, y) + 0.010) for y in (-0.215, -0.19, -0.12, -0.02, 0.10, 0.17, 0.19)],
                       0.019, 0.004, seg=4, mat=2)
            _sweep(bm, [(0.03, -0.30, 0.185), (0.03, 0.10, 0.205)], 0.014, seg=6, mat=2)        # entrenching tool
            _box(bm, (0.15, 0.19, 0.012), (0.03, -0.34, 0.18), bevel=0.003, mat=2)
            _sweep(bm, [(-0.18, -0.3, 0.012), (-0.10, -0.42, 0.012), (0.02, -0.36, 0.012), (0.09, -0.24, 0.012)],
                   0.02, 0.005, seg=4, mat=2)                            # a loose strap on the sand
            M = Matrix.Rotation(math.radians(6), 4, 'Y')
        elif nm == 'rifle':
            done = False
            try:
                import people_weapons as pw
                w = pw.build('m1_garand', '_dress_rifle_src', c, lod='crowd')
                src = w['obj']
                bm.from_mesh(src.data)
                mats = list(src.data.materials)
                bpy.data.objects.remove(src)
                M = Matrix.Rotation(math.radians(90), 4, 'Y')            # lying on its side
                done = True
            except Exception as e:
                print('[dressing] rifle from people_weapons skipped:', e)
            if not done:
                mats = [_m('wood'), _m('steel')]
                _box(bm, (0.045, 0.75, 0.035), (0, 0.05, 0.02), bevel=0.008)
                _box(bm, (0.045, 0.30, 0.09), (0, -0.42, 0.02), bevel=0.01)
                _sweep(bm, [(0, 0.1, 0.035), (0, 0.78, 0.035)], 0.01, seg=6, mat=1)
        elif nm == 'ammo_can':
            # .30 cal M1 ammunition can: 28 x 9.5 x 18 cm, lid lip, folding handle (dark OD: black against the sand)
            mats = [_m('od_dark')]
            _box(bm, (0.095, 0.28, 0.17), (0, 0, 0.085), bevel=0.006)
            _box(bm, (0.103, 0.288, 0.022), (0, 0, 0.176), bevel=0.004)
            _sweep(bm, [(0, -0.06, 0.187), (0, -0.05, 0.205), (0, 0.05, 0.205), (0, 0.06, 0.187)], 0.004, seg=4)
            _box(bm, (0.012, 0.03, 0.06), (0.0, 0.146, 0.13))
            smooth = False
        elif nm == 'crate':
            # wooden ammunition crate ~ 46 x 28 x 20 cm: planks, end cleats, a rope handle
            mats = [_m('wood'), _m('canvas')]
            _box(bm, (0.28, 0.46, 0.20), (0, 0, 0.10), bevel=0.004)
            for y in (-0.215, 0.215):
                _box(bm, (0.29, 0.03, 0.05), (0, y, 0.15))
                _box(bm, (0.29, 0.03, 0.05), (0, y, 0.04))
            _sweep(bm, [(-0.07, 0.235, 0.12), (-0.04, 0.27, 0.07), (0.04, 0.27, 0.07), (0.07, 0.235, 0.12)], 0.008,
                   seg=5, mat=1)
            _box(bm, (0.285, 0.47, 0.004), (0, 0, 0.066))                # plank joints
            _box(bm, (0.285, 0.47, 0.004), (0, 0, 0.133))
            M = Matrix.Rotation(math.radians(-7), 4, 'X')
            smooth = False
        elif nm in ('lifebelt', 'lifebelt_s'):
            # M1926 inflatable lifebelt: two parallel rubberised tubes, ~1.4 m long, 12 cm wide, thrown off on the sand
            mats = [_m('belt')]
            pts = []
            if nm == 'lifebelt':                                         # an open ring as it came off the waist
                for k in range(15):
                    a = math.radians(20 + k * 23)
                    r = 0.20 + 0.02 * math.sin(k * 1.7)
                    pts.append((r * math.cos(a), r * 1.15 * math.sin(a), 0.0))
            else:                                                        # dragged out long, kinked
                for k in range(13):
                    u = k / 12.0
                    pts.append((0.10 * math.sin(u * 5.0) + 0.06 * math.sin(u * 11.0), (u - 0.5) * 1.25, 0.0))
            P = [Vector(p) for p in pts]
            for off in (-0.031, 0.031):
                q = []
                for i, p in enumerate(P):
                    t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
                    q.append(p + t.cross(Vector((0, 0, 1))) * off + Vector((0, 0, 0.026)))
                _sweep(bm, q, 0.030, 0.024, seg=7)
        elif nm == 'gasmask_bag':
            # M7 assault gas-mask bag: black rubberised fabric, ~26 x 30 x 9 cm, a strap
            mats = [_m('black')]
            _box(bm, (0.26, 0.30, 0.085), (0, 0, 0.045), bevel=0.03)
            _box(bm, (0.27, 0.10, 0.01), (0, 0.10, 0.09), bevel=0.003)
            _sweep(bm, [(-0.12, 0.14, 0.01), (-0.22, 0.30, 0.008), (-0.05, 0.42, 0.008), (0.14, 0.34, 0.008),
                        (0.12, 0.15, 0.01)], 0.018, 0.004, seg=4)
        elif nm == 'bangalore':
            # one 5 ft section of the M1A1 bangalore torpedo (2 1/8 in tube) with its connecting sleeve
            _sweep(bm, [(0, -0.762, 0.027), (0, 0.762, 0.027)], 0.027, seg=10)
            _sweep(bm, [(0, 0.70, 0.027), (0, 0.80, 0.027)], 0.031, seg=10)
        elif nm == 'wire_coil':
            # a coil of wire dropped by a gap team / wire-cutting party: 7 turns, 60 cm across
            mats = [_m('steel')]
            pts = []
            for k in range(7 * 18 + 1):
                a = k * 2 * math.pi / 18
                r = 0.30 + 0.02 * math.sin(a * 0.37)
                pts.append((r * math.cos(a), r * math.sin(a), 0.012 + 0.012 * k / 18 + 0.01 * math.sin(a * 2.3)))
            _sweep(bm, pts, 0.006, seg=4)
        elif nm == 'paper':
            # torn paper / cellophane / a map sheet: a crumpled 24 x 32 cm sheet
            mats = [_m('paper')]
            nx, ny = 5, 6
            vs = [[bm.verts.new(((i / (nx - 1) - 0.5) * 0.24, (j / (ny - 1) - 0.5) * 0.32,
                                 0.004 + 0.022 * float(rnd.random()) * (0.3 + abs(i - 2) * 0.35)))
                   for i in range(nx)] for j in range(ny)]
            for j in range(ny - 1):
                for i in range(nx - 1):
                    if (i, j) in ((0, 0), (nx - 2, ny - 2)):              # torn corners
                        continue
                    bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
            smooth = False
        elif nm == 'carton':
            mats = [_m('carton')]
            _box(bm, (0.095, 0.17, 0.045), (0, 0, 0.0225), bevel=0.003)
            _box(bm, (0.09, 0.16, 0.04), (0.12, 0.05, 0.02), bevel=0.003,
                 rot=Matrix.Rotation(math.radians(35), 3, 'Z'))
            smooth = False
        elif nm == 'bedroll':
            mats = [_m('blanket'), _m('canvas')]
            _sweep(bm, [(0, -0.24, 0.075), (0, 0.24, 0.075)], 0.075, 0.07, seg=10)
            for y in (-0.14, 0.14):
                _sweep(bm, [(0, y - 0.012, 0.075), (0, y + 0.012, 0.075)], 0.079, 0.074, seg=10, mat=1)
        elif nm == 'crate_long':
            # a long wooden case (mortar rounds, bangalores, demolitions): 1.1 x 0.34 x 0.28 m, cleats, rope handles
            mats = [_m('wood'), _m('canvas')]
            _box(bm, (0.34, 1.10, 0.28), (0, 0, 0.14), bevel=0.005)
            for y in (-0.50, -0.17, 0.17, 0.50):
                _box(bm, (0.355, 0.07, 0.022), (0, y, 0.288))
                _box(bm, (0.355, 0.07, 0.022), (0, y, 0.0))
            for y in (-0.52, 0.52):
                _box(bm, (0.35, 0.025, 0.07), (0, y, 0.20))
                _sweep(bm, [(-0.08, y * 1.06, 0.16), (-0.05, y * 1.13, 0.10), (0.05, y * 1.13, 0.10),
                            (0.08, y * 1.06, 0.16)], 0.009, seg=5, mat=1)
            _box(bm, (0.345, 1.105, 0.004), (0, 0, 0.095))
            _box(bm, (0.345, 1.105, 0.004), (0, 0, 0.19))
            M = Matrix.Rotation(math.radians(5), 4, 'Y')
            smooth = False
        elif nm == 'ration_case':
            # a fibreboard ration case, 50 x 33 x 28 cm, soaked and crushed at one corner
            mats = [_m('carton')]
            vs = _box(bm, (0.33, 0.50, 0.28), (0, 0, 0.14), bevel=0.012)
            for v in vs:
                if v.co.z > 0.2 and v.co.x > 0.05:
                    v.co.z -= 0.05 * (v.co.x / 0.165); v.co.x -= 0.02
            _box(bm, (0.335, 0.06, 0.004), (0, 0, 0.283))
            M = Matrix.Rotation(math.radians(-6), 4, 'X')
            smooth = False
        elif nm == 'plank':
            # boat timber washed in: splintered plywood and planking in Navy grey, 1.5-2.4 m
            mats = [_m('grey'), _m('wood')]
            _box(bm, (0.22, 2.3, 0.028), (0, 0, 0.02), rot=Matrix.Rotation(0.03, 3, 'X'))
            _box(bm, (0.16, 1.5, 0.028), (0.24, 0.35, 0.03), rot=Matrix.Rotation(0.22, 3, 'Z'))
            _box(bm, (0.55, 0.8, 0.02), (-0.30, -0.5, 0.05), rot=Matrix.Rotation(-0.35, 3, 'Z') @ Matrix.Rotation(0.12, 3, 'Y'))
            _box(bm, (0.06, 0.9, 0.06), (-0.12, 0.7, 0.05), rot=Matrix.Rotation(0.6, 3, 'Z'), mat=1)
            smooth = False
        elif nm == 'satchel':
            # demolition satchel / musette bag: a stuffed canvas bag 30 x 26 x 12 cm with its sling
            mats = [_m('canvas'), _m('od')]
            _soft(bm, (0.30, 0.26, 0.12), (0, 0, 0.06), lumps=0.010, sag=0.12, cuts=3, seed=5.0)
            _soft(bm, (0.28, 0.14, 0.03), (0, 0.05, 0.115), lumps=0.003, sag=0.0, power=6.0, cuts=2, seed=6.0)
            _sweep(bm, [(-0.14, 0.0, 0.05), (-0.26, 0.14, 0.008), (-0.12, 0.34, 0.008), (0.12, 0.30, 0.008),
                        (0.24, 0.12, 0.008), (0.14, 0.0, 0.05)], 0.02, 0.004, seg=4, mat=1)
        elif nm == 'tarp':
            # a raincoat / shelter half / Pliofilm cover dropped in a heap: a rumpled dark wet sheet ~1.3 x 0.9 m
            mats = [_m('tarp')]
            from mathutils import noise as mnoise
            nx, ny = 14, 10
            vs = [[bm.verts.new(((i / (nx - 1) - 0.5) * 1.3 * (0.8 + 0.2 * math.cos(j * 0.9)),
                                 (j / (ny - 1) - 0.5) * 0.9 * (0.85 + 0.15 * math.sin(i * 0.7)),
                                 0.01 + 0.11 * max(0.0, mnoise.noise(Vector((i * 0.42, j * 0.47, 3.3))) + 0.25)
                                 * (1.0 - abs(i / (nx - 1) - 0.5) * 1.6)))
                   for i in range(nx)] for j in range(ny)]
            for j in range(ny - 1):
                for i in range(nx - 1):
                    bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
        _finish(f'{idx:02d}_{nm}', bm, c, mats, smooth=smooth, M=M)
    return c


def kinds():
    return sorted(MIX)


def _proto_info():
    c = _protos()
    names = sorted(MIX)
    obs = sorted(c.objects, key=lambda o: o.name)
    return c, names, np.array([float(o.get('height', 0.1)) for o in obs])


# ======================================================================================================== scatter
def _lanes(s, d):
    """0..1: lanes up the beach where the boat teams crossed (the same idea as the ground shader's trample lanes)."""
    return np.clip(tm.fbm(s, d * 0.25, 22.0, 2, seed=311) * 2.4 + 0.5, 0, 1)


def scatter(s0, s1, d0=None, d1=None, t='06:35', amount=1.0, seed=0, zones=ZONES, kinds=None, view=None,
            coll=None, far=260.0, name='dressing'):
    """Scatter the litter of the assault between shore positions s0 and s1 (see the README above).  Returns the
    number of pieces.  Each call adds one instancer object (named 'dressing', 'dressing.001' ...; custom property
    'omaha_dressing'): call it once per stretch - two calls over the same stretch with the same seed would put every
    piece there twice."""
    sc = bpy.context.scene
    sea = world.sea_level(t)
    wl = world.waterline_distance(t)
    d0 = -3.0 if d0 is None else d0
    d1 = wl + 4.0 if d1 is None else d1
    i0, i1 = int(math.floor(s0 / CELL)), int(math.ceil(s1 / CELL))
    j0, j1 = int(math.floor(d0 / CELL)), int(math.ceil(d1 / CELL))
    if i1 <= i0 or j1 <= j0:
        return 0
    I, J = np.meshgrid(np.arange(i0, i1, dtype=np.int64), np.arange(j0, j1, dtype=np.int64))
    nc = I.size
    I = np.tile(I.ravel(), LAYERS); J = np.tile(J.ravel(), LAYERS)        # LAYERS independent pieces per cell
    lay = np.repeat(np.arange(LAYERS, dtype=np.int64), nc)
    u = [wp.H(I, J, 7100 + seed * 17 + k + lay * 131) for k in range(9)]
    S = (I + u[0]) * CELL; D = (J + u[1]) * CELL
    x, y = world.shore_xy(S, D)
    x = np.asarray(x, float); y = np.asarray(y, float)
    gz = world.ground_z(x, y)
    depth = sea - gz
    # the actual edge follows the sand (bars, hollows): distance up the 1:50 flat from the still-water line
    up = -depth * 50.0                                                    # metres up-beach of the edge (+ dry)
    # litter lies in heaps (where a man dropped his load, where a team went to ground), not evenly: 2-3 m clumps
    clump = np.clip(tm.fbm(S, D, 2.8, 2, seed=317 + seed) * 3.2 + 0.6, 0.08, 2.6)
    dens = np.zeros(len(S))
    if 'edge' in zones:
        cl = np.clip(tm.fbm(S, np.zeros_like(S), 35.0, 2, seed=312 + seed) * 2.6 + 0.55, 0.12, 1.6)   # boat-team clusters
        band = np.clip((up + 3.0) / 2.0, 0, 1) * np.clip((18.0 - up) / 9.0, 0, 1)
        dens += DENSITY['edge'] * cl * band * clump
    if 'shingle' in zones:
        dens += DENSITY['shingle'] * np.clip((D + 3.0) / 1.5, 0, 1) * np.clip((7.0 - D) / 3.0, 0, 1) * \
            np.clip(tm.fbm(S, np.zeros_like(S), 18.0, 2, seed=313 + seed) * 2.0 + 0.7, 0.2, 1.6) * clump
    if 'flat' in zones:
        dens += DENSITY['flat'] * _lanes(S, D) * (up > 10.0) * (D > 7.0) * clump
    if 'obstacles' in zones:
        for o in wp.obstacles():
            if not (s0 - 4 <= o['s'] <= s1 + 4) or sea - o['z'] > 0.45:
                continue
            # men went to ground behind some obstacles and not others: bare ones and heaped ones
            f_o = 0.15 + 1.9 * float(tm._hash(np.array([int(round(o['s'] * 10))]), np.array([17]), 7300 + seed)[0]) ** 1.6
            ds = S - o['s']; dd = D - (o['d'] - 0.9)                      # centred a little landward: the lee side
            r2 = ds * ds + dd * dd
            dens += DENSITY['obstacles'] * f_o * np.exp(-r2 / (2 * 1.35 ** 2)) * (r2 < 3.2 ** 2)
    keep = u[2] < np.clip(dens * amount * CELL * CELL / LAYERS, 0, 0.95)
    keep &= (S >= s0) & (S <= s1) & (D >= d0) & (D <= d1)
    coll_, names, heights = _proto_info()
    mix = dict(MIX)
    if kinds:
        mix = {k: float(kinds.get(k, 0.0)) for k in names}
    wts = np.array([mix.get(k, 0.0) for k in names], float)
    cum = np.cumsum(wts / wts.sum())
    kind = np.minimum(np.searchsorted(cum, u[3]), len(names) - 1)
    floats = np.array([n in FLOATS for n in names])[kind]
    small = np.array([n in SMALL for n in names])[kind]
    keep &= (depth < 0.25) | (floats & (depth < 0.9))
    X, Y = x[keep], y[keep]
    if len(X) and view is not None:
        w = view.weight(X, Y, gz[keep] + 0.2, far, fade=0.15, size=1.0)
        dist = view.dist2d(X, Y)
        ok_ = (w > 0) & ~(small[keep] & (dist > 90.0))
        idx = np.nonzero(keep)[0][ok_]
    else:
        idx = np.nonzero(keep)[0]
    n = len(idx)
    if n == 0:
        return 0
    X, Y = x[idx], y[idx]
    k = kind[idx]
    dep = depth[idx]
    hh = heights[k]
    wetsand = np.clip(1.0 - up[idx] / 30.0, 0.0, 1.0)                     # softer sand nearer the water
    sink = (0.04 + 0.42 * u[4][idx] ** 1.6 * (0.45 + 0.55 * wetsand)) * hh
    afloat = dep > 0.22
    Z = np.where(afloat, sea - hh * 0.55, gz[idx] - sink)
    tilt = np.where(afloat, 0.12, 0.10 + 0.22 * wetsand)
    rot = np.column_stack([(u[5][idx] - 0.5) * 2 * tilt, (u[6][idx] - 0.5) * 2 * tilt, u[7][idx] * 2 * math.pi])
    scale = 0.92 + 0.16 * u[8][idx]
    env = coll or bpy.data.collections.get('world')
    if env is None:
        env = bpy.data.collections.new('world')
        sc.collection.children.link(env)
    ob = wp.instance_points(name, np.column_stack([X, Y, Z]), k, rot, scale, coll_, env)
    ob['omaha_dressing'] = n
    print(f'[dressing] {n} pieces between s {s0:.0f} and {s1:.0f} (amount {amount}, water edge ~{wl:.0f} m)')
    return n


_PLACED = [0]


def place(kind, x, y, yaw=0.0, sink=0.15, tilt=(0.0, 0.0), z=None, coll=None, scale=1.0):
    """One hand-placed piece (an object instancing the prototype mesh): for the hero prop near the lens.  sink is the
    fraction of its height below the sand; z overrides the ground height.  Returns the object."""
    c, names, heights = _proto_info()
    i = names.index(kind)
    src = sorted(c.objects, key=lambda o: o.name)[i]
    _PLACED[0] += 1
    ob = bpy.data.objects.new(f'dress_{kind}_{_PLACED[0]}', src.data)
    env = coll or bpy.data.collections.get('world') or bpy.context.scene.collection
    env.objects.link(ob)
    gz = float(world.ground_z(x, y)) if z is None else z
    ob.location = (x, y, gz - sink * heights[i] * scale)
    ob.rotation_euler = (tilt[0], tilt[1], yaw)
    ob.scale = (scale, scale, scale)
    return ob
