"""forts_guns.py - German weapons for forts.py: MG 42 (hero, close-up quality) with belt and ammunition box, the
Lafette 34/42 tripod with the MGZ 34 optical sight, the 8.8 cm Pak 43/41, a 7.5 cm field gun, the Renault R35 turret.
README in forts.py.  Local frames: muzzle / line of fire +Y, +Z up; MG origin at the receiver's mounting point.

Sources: research/forces.json germanKit.weapons (MG 42: 11.6 kg with bipod, ~1,200 rpm, 50-round metal belt sections
joined into 250, barrel change through the jacket with a glove, Lafette 42 tripod ~20.5 kg with optical sight;
8.8 cm Pak 43/41 in the H677 casemates at WN72 / WN61), research/defences.json bunker_types (Tobruks with R35 turrets).
Dimensions from the standard references (MG 42: 1,220 mm long, 533 mm barrel; Pak 43/41: 9.15 m long, 6.61 m barrel
(L/71), 2.52 m wide, 1.98 m high, 'Scheunentor' slab shield; R35 APX-R turret with the short 37 mm SA 18) - quoted from
memory, not re-verified (MEM).  Interpolated: every detail size not listed above.
"""
import math, os, sys
import bpy
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs


def gun_mats(q='hero'):
    return {
        'blued': hs.gunmetal('mg_steel', q, tone=(0.028, 0.029, 0.031)),
        'park': hs.gunmetal('mg_phosphate', q, tone=(0.040, 0.040, 0.037), finish='park'),
        'bake': hs.bakelite('mg_bakelite', (0.016, 0.008, 0.005)),
        'brass': hs.paint('mg_brass', (0.42, 0.26, 0.09), q, base='steel', rough=0.28, edge=0.0, streak=0.0,
                          foul=False, salt=0.0, mottle=0.05),
        'copper': hs.paint('mg_bullet', (0.30, 0.15, 0.07), q, base='steel', rough=0.3, edge=0.0, streak=0.0,
                           foul=False, salt=0.0),
        'grey': hs.paint('de_feldgrau_steel', hs.FELDGRAU, q, base='steel', rough=0.55, edge=0.9, streak=0.2,
                         foul=False, salt=0.0, rust_spots=0.2),
        'yellow': hs.paint('de_dunkelgelb', hs.RAL7028, q, base='steel', rough=0.6, edge=0.9, streak=0.3,
                           foul=False, salt=0.0, rust_spots=0.3),
        'rubber': hs.rubber('hs_rubber'),
        'leather': hs.paint('de_leather', (0.06, 0.035, 0.02), q, base='canvas', rough=0.55, edge=0.3, streak=0.0,
                            foul=False, salt=0.0),
        'glass': hs.glass('mg_optic_glass', (0.6, 0.65, 0.7), 0.1),
        'dark': hs.paint('ship_dark', (0.01, 0.011, 0.012), q, base='steel', edge=0.0, streak=0.0, foul=False),
    }


def _oval_holes(mb, key, face_c, u, v, n, rows, du, dv, a, b, depth, seg=10):
    """Dark recessed ovals on a face (drawn as thin dark discs just inside the surface) - used where real holes would
    need booleans; the hero jacket uses real holes (see mg42)."""
    for r in range(rows):
        for k in range(n):
            c = Vector(face_c) + Vector(u) * (k * du - (n - 1) * du / 2) + Vector(v) * (r * dv - (rows - 1) * dv / 2)
            pass


def _perforated_tube(mb, key, y0, y1, w, h, r_corner, holes, seg_len=None, inner=None):
    """Square-ish stamped tube from y0 to y1 (cross-section w x h with rounded corners) with real oval holes.
    holes: list of (face, y_centre, offset, a (along y), b (across)); face in 'top', 'left', 'right', 'bottom'.
    Built as a ring-by-ring grid in (y, perimeter) and quads inside holes are dropped, then the shell is thickened
    by a Solidify modifier on the object."""
    # perimeter parameterisation of a rounded rectangle centred at (0, 0) in the XZ plane
    per = []
    nc = 4
    corners = [(w / 2 - r_corner, h / 2 - r_corner, 0), (-w / 2 + r_corner, h / 2 - r_corner, 90),
               (-w / 2 + r_corner, -h / 2 + r_corner, 180), (w / 2 - r_corner, -h / 2 + r_corner, 270)]
    straight = 14 if (seg_len or 0.006) < 0.01 else 4
    pts = []
    for ci, (cx, cz, a0) in enumerate(corners):
        for k in range(nc + 1):
            a = math.radians(a0 + 90 * k / nc)
            pts.append((cx + r_corner * math.cos(a), cz + r_corner * math.sin(a)))
        nx, nz, _ = corners[(ci + 1) % 4]
        # straight run to the next corner start
        a1 = math.radians(a0 + 90)
        sx, sz = cx + r_corner * math.cos(a1), cz + r_corner * math.sin(a1)
        a2 = math.radians(corners[(ci + 1) % 4][2])
        ex, ez = nx + r_corner * math.cos(a2), nz + r_corner * math.sin(a2)
        for k in range(1, straight):
            t = k / straight
            pts.append((sx + (ex - sx) * t, sz + (ez - sz) * t))
    m = len(pts)
    # arc length positions (for hole tests) and face labels
    def face_of(x, z):
        if z > h / 2 - 1e-4 - r_corner * 0.3 and abs(x) < w / 2 - r_corner:
            return 'top'
        if z < -h / 2 + r_corner * 0.3 and abs(x) < w / 2 - r_corner:
            return 'bottom'
        if x > 0 and abs(z) < h / 2 - r_corner:
            return 'right'
        if x < 0 and abs(z) < h / 2 - r_corner:
            return 'left'
        return 'corner'
    ny = int((y1 - y0) / (seg_len or 0.006))
    ys = [y0 + (y1 - y0) * j / ny for j in range(ny + 1)]
    V = [(x, y, z) for y in ys for (x, z) in pts]
    F = []
    for j in range(ny):
        for i in range(m):
            a = j * m + i
            b = j * m + (i + 1) % m
            c = (j + 1) * m + (i + 1) % m
            d = (j + 1) * m + i
            # quad centre
            yc = (ys[j] + ys[j + 1]) / 2
            xc = (pts[i][0] + pts[(i + 1) % m][0]) / 2
            zc = (pts[i][1] + pts[(i + 1) % m][1]) / 2
            f = face_of(xc, zc)
            drop = False
            for (hf, hy, hoff, ha, hb) in holes:
                if hf != f:
                    continue
                across = xc if f in ('top', 'bottom') else zc
                if ((yc - hy) / ha) ** 2 + ((across - hoff) / hb) ** 2 < 1.0:
                    drop = True
                    break
            if not drop:
                F.append((a, b, c, d))
    return mb.add(V, F, key)


def mg42(name='mg42', coll=None, lod='hero', bipod='folded', belt=True, belt_len=50, belt_to=None, M=None,
         mats=None):
    """MG 42 hero model.  bipod: 'folded' | 'open' | None.  belt: a 50-round belt section hanging from the feed tray
    (belt_to: local end point of the hanging belt, default down-left to the ground).  Returns the root object
    (an empty; children: steel parts, jacket, Bakelite, belt)."""
    coll = coll or bpy.context.scene.collection
    Mt = mats or gun_mats('hero' if lod == 'hero' else 'mid')
    hero = lod == 'hero'
    root = hs.empty(name, coll, size=0.15)
    mb = hs.MB()
    # ---- receiver: stamped box with a rounded top, side ribs, cocking handle slot, ejection port
    rec = []
    for (y, top) in ((-0.255, 0.050), (-0.20, 0.053), (0.02, 0.053), (0.185, 0.050)):
        rec.append([(0.026, y, -0.040), (0.026, y, top - 0.012), (0.018, y, top), (-0.018, y, top),
                    (-0.026, y, top - 0.012), (-0.026, y, -0.040), (-0.020, y, -0.046), (0.020, y, -0.046)])
    mb.loft(rec, 'park', closed=True, caps=(True, True))
    mb.box_pts((0.026, -0.17, -0.005), (0.029, 0.15, 0.003), 'park')                        # side rib R
    mb.box_pts((-0.029, -0.17, -0.005), (-0.026, 0.15, 0.003), 'park')                      # side rib L
    mb.box_pts((0.0262, -0.06, 0.012), (0.0275, 0.13, 0.026), 'dark')                       # cocking slot
    mb.box_pts((0.026, 0.08, 0.008), (0.050, 0.10, 0.030), 'park')                          # cocking handle
    mb.box_pts((-0.016, -0.03, -0.0465), (0.016, 0.08, -0.044), 'dark')                     # ejection port
    # top cover with the feed tray, feed cover latch and the rear sight
    mb.box_pts((-0.027, -0.03, 0.050), (0.027, 0.150, 0.066), 'park')
    mb.box_pts((-0.034, 0.025, 0.020), (0.034, 0.120, 0.050), 'park')                       # feed tray housing
    mb.box_pts((-0.036, 0.040, 0.026), (-0.033, 0.105, 0.046), 'dark')                      # feed opening L
    mb.box_pts((0.033, 0.040, 0.026), (0.036, 0.105, 0.046), 'dark')                        # exit R
    mb.cyl((-0.028, -0.032, 0.058), (0.028, -0.032, 0.058), 0.006, 'park', seg=10)          # cover hinge
    mb.box_pts((-0.012, -0.12, 0.053), (0.012, -0.06, 0.060), 'park')                       # rear sight base
    Ml = Matrix.Translation((0, -0.090, 0.059)) @ Matrix.Rotation(math.radians(-25), 4, 'X')
    mb.box((0, 0, 0.012), (0.022, 0.004, 0.026), 'park', Ml)                                # sight leaf (tilted)
    # trunnion block, butt stock (Bakelite) with the buffer housing
    mb.box_pts((-0.022, -0.33, -0.030), (0.022, -0.25, 0.045), 'park')
    stock = []
    for (y, zt, zb, w) in ((-0.33, 0.040, -0.030, 0.040), (-0.42, 0.028, -0.075, 0.038), (-0.55, 0.020, -0.105, 0.040),
                           (-0.575, 0.020, -0.110, 0.041)):
        stock.append([(w / 2, y, zt), (-w / 2, y, zt), (-w / 2, y, zb), (w / 2, y, zb)])
    mb.loft(stock, 'bake', closed=True, caps=(True, True))
    mb.box_pts((-0.021, -0.585, -0.112), (0.021, -0.574, 0.022), 'park')                    # butt plate
    mb.box_pts((-0.006, -0.50, -0.100), (0.006, -0.46, -0.088), 'park')                     # sling swivel
    # pistol grip (Bakelite) and trigger guard / trigger
    Mg = Matrix.Translation((0, -0.205, -0.045)) @ Matrix.Rotation(math.radians(18), 4, 'X')
    grip = []
    for (z, d, w) in ((0.0, 0.050, 0.030), (-0.05, 0.046, 0.031), (-0.10, 0.044, 0.030), (-0.115, 0.040, 0.026)):
        grip.append([(w / 2, -d / 2, z), (w / 2, d / 2, z), (-w / 2, d / 2, z), (-w / 2, -d / 2, z)])
    mb.loft(grip, 'bake', closed=True, caps=(True, True), M=Mg)
    mb.tube([(0, -0.17, -0.046), (0, -0.165, -0.075), (0, -0.140, -0.088), (0, -0.120, -0.070), (0, -0.120, -0.046)],
            0.003, 'park', seg=6)
    mb.box((0, -0.150, -0.062), (0.006, 0.006, 0.026), 'park',
           Matrix.Rotation(math.radians(15), 4, 'X'))
    # barrel jacket: square-ish, real oval perforations (top, left), the big barrel-change slot (right)
    jy0, jy1 = 0.185, 0.660
    holes = []
    for k in range(8):
        y = 0.230 + k * 0.052
        holes.append(('top', y, 0.0, 0.017, 0.0105))
        holes.append(('left', y, 0.004, 0.017, 0.010))
        if k >= 4:
            holes.append(('right', y, 0.004, 0.017, 0.010))
        holes.append(('bottom', y, 0.0, 0.012, 0.006))
    holes.append(('right', 0.290, 0.0, 0.085, 0.0145))                                      # barrel-change slot
    jm = hs.MB()
    _perforated_tube(jm, 'park', jy0, jy1, 0.050, 0.050, 0.008, holes if hero else [],
                     seg_len=0.004 if hero else 0.03)
    jacket = jm.build(name + '_jacket', coll, Mt, smooth=50)
    sol = jacket.modifiers.new('thick', 'SOLIDIFY'); sol.thickness = 0.0016; sol.offset = -1.0
    jacket.parent = root
    jacket.location = (0, 0, 0.005)
    # barrel inside the jacket, muzzle booster, front sight, bipod mount
    mb.cyl((0, 0.10, 0.005), (0, 0.69, 0.005), 0.0105, 'blued', seg=14)
    mb.cyl((0, 0.18, 0.005), (0, 0.26, 0.005), 0.016, 'blued', seg=14)                       # chamber end
    mb.cyl((0, 0.655, 0.005), (0, 0.672, 0.005), 0.026, 'park', seg=16)                      # jacket front cap
    mb.cyl((0, 0.672, 0.005), (0, 0.705, 0.005), 0.020, 'park', r2=0.023, seg=16)            # muzzle booster
    mb.cyl((0, 0.705, 0.005), (0, 0.735, 0.005), 0.023, 'park', r2=0.018, seg=16)
    mb.cyl((0, 0.733, 0.005), (0, 0.737, 0.005), 0.009, 'dark', seg=12)
    mb.box_pts((-0.004, 0.62, 0.030), (0.004, 0.64, 0.058), 'park')                          # front sight post
    mb.box_pts((-0.012, 0.615, 0.028), (0.012, 0.645, 0.034), 'park')
    mb.box_pts((-0.030, 0.565, -0.030), (0.030, 0.600, -0.018), 'park')                      # bipod clamp
    mb.box_pts((-0.006, 0.15, -0.040), (0.006, 0.19, 0.040), 'park')                         # jacket/receiver joint
    # sling swivel on the jacket
    mb.torus((0.03, 0.45, -0.005), 0.008, 0.0018, 'park', seg=8, seg2=4,
             M=Matrix.Rotation(math.pi / 2, 4, 'Y'))
    # bipod legs
    if bipod:
        for sgn in (-1, 1):
            if bipod == 'open':
                a = Vector((sgn * 0.022, 0.583, -0.030))
                b = a + Vector((sgn * 0.16, 0.10, -0.29))
            else:
                a = Vector((sgn * 0.022, 0.583, -0.030))
                b = a + Vector((sgn * 0.004, -0.34, -0.012))
            mb.cyl(tuple(a), tuple(b), 0.0055, 'park', seg=8)
            mb.box(tuple(b), (0.018, 0.035, 0.008), 'park')                                  # foot pad
            mb.cyl(tuple(a.lerp(b, 0.45)), tuple(a.lerp(b, 0.45) + Vector((0, 0, -0.001))), 0.0075, 'park', seg=8)
    body = mb.build(name + '_body', coll, Mt, smooth=45, bevel=0.0012 if hero else 0.0, bevel_seg=1)
    body.parent = root
    # belt: 7.92 x 57 rounds in non-disintegrating links, hanging from the left feed opening
    if belt and belt_len > 0:
        bm = hs.MB()
        start = Vector((-0.036, 0.072, 0.036))
        end = Vector(belt_to) if belt_to is not None else Vector((-0.25, 0.10, -0.55))
        pts = hs.catenary(tuple(start + Vector((-0.04, 0, 0))), tuple(end), sag=0.12, n=belt_len)
        pts = [tuple(start)] + pts
        pitch = 0.0135
        # walk along the polyline placing rounds every pitch
        P = [Vector(p) for p in pts]
        acc = [0.0]
        for i in range(1, len(P)):
            acc.append(acc[-1] + (P[i] - P[i - 1]).length)
        total = acc[-1]
        n = min(belt_len, int(total / pitch))

        def at(s):
            for i in range(1, len(P)):
                if acc[i] >= s:
                    t = (s - acc[i - 1]) / max(1e-9, acc[i] - acc[i - 1])
                    return P[i - 1].lerp(P[i], t), (P[i] - P[i - 1]).normalized()
            return P[-1], (P[-1] - P[-2]).normalized()
        for k in range(n):
            c, d = at(k * pitch + 0.004)
            # cartridge axis along the gun's Y (bullets point forward), belt runs along d
            yax = Vector((0, 1, 0))
            xax = d
            zax = xax.cross(yax).normalized()
            xax = yax.cross(zax).normalized()
            R = Matrix((xax, yax, zax)).transposed().to_4x4()
            R.translation = c
            s = 8 if hero else 5
            bm.cyl((0, -0.030, 0), (0, 0.022, 0), 0.0058, 'brass', seg=s, M=R)              # case
            bm.cyl((0, 0.022, 0), (0, 0.030, 0), 0.0058, 'brass', r2=0.0045, seg=s, M=R)     # shoulder / neck
            bm.cyl((0, 0.030, 0), (0, 0.050, 0), 0.0041, 'copper', r2=0.0012, seg=s, M=R)    # bullet
            bm.cyl((0, -0.020, 0), (0, -0.004, 0), 0.0068, 'park', seg=s, caps=False, M=R)  # link
            bm.box((0.0, -0.012, 0.0), (0.012, 0.010, 0.0015), 'park', R)                    # link bridge
        bob = bm.build(name + '_belt', coll, Mt, smooth=50)
        bob.parent = root
    if M is not None:
        root.matrix_world = M
    for ob in [root] + list(root.children):
        hs.init_state(ob, dirt=0.3)
    return root


def ammo_box(mb, c, key, yaw=0.0, open_lid=False):
    """Patronenkasten 34 (~0.27 x 0.10 x 0.20 m): steel box, lid with latch, carrying handle."""
    M = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z')
    mb.box((0, 0, 0.10), (0.27, 0.10, 0.20), key, M)
    mb.box((0, 0, 0.205), (0.275, 0.105, 0.012), key, M)
    mb.tube([(-0.05, 0, 0.21), (-0.05, 0, 0.24), (0.05, 0, 0.24), (0.05, 0, 0.21)], 0.004, key, seg=6, M=M)
    mb.box((0.12, 0.052, 0.17), (0.02, 0.006, 0.05), key, M)


def lafette(name='lafette', coll=None, lod='hero', height='low', mats=None, M=None):
    """Lafette 34/42 tripod with the MGZ 34 optical sight on the left of the cradle.  Returns (root, mount_matrix):
    put the MG 42 at mount_matrix (receiver mounting point, line of fire +Y)."""
    coll = coll or bpy.context.scene.collection
    Mt = mats or gun_mats('hero' if lod == 'hero' else 'mid')
    root = hs.empty(name, coll, size=0.2)
    mb = hs.MB()
    hz = 0.42 if height == 'low' else 0.62
    hub = Vector((0, -0.05, hz - 0.10))
    # front legs splayed forward-out, rear leg back; telescopic tubes with feet
    feet = [Vector((0.42, 0.42, 0.0)), Vector((-0.42, 0.42, 0.0)), Vector((0.0, -0.82, 0.0))]
    for f in feet:
        mid = hub.lerp(f, 0.55)
        mb.cyl(tuple(hub), tuple(mid), 0.016, 'grey', seg=10)
        mb.cyl(tuple(mid), tuple(f + Vector((0, 0, 0.03))), 0.012, 'grey', seg=10)
        mb.cyl(tuple(mid - (mid - hub).normalized() * 0.03), tuple(mid + (mid - hub).normalized() * 0.03), 0.020,
               'grey', seg=10)                                                              # clamp collar
        mb.box(tuple(f + Vector((0, 0, 0.012))), (0.06, 0.08, 0.024), 'grey')               # foot / spade
    # carrying pad between the front legs (leather)
    mb.box(tuple(hub.lerp((feet[0] + feet[1]) * 0.5, 0.35) + Vector((0, 0, 0.03))), (0.20, 0.05, 0.06), 'leather')
    mb.cyl(tuple(hub.lerp(feet[0], 0.35)), tuple(hub.lerp(feet[1], 0.35)), 0.010, 'grey', seg=8)
    # pivot, traverse arc, cradle (Wiege), elevation screw with handwheel, trigger frame with grips
    mb.cyl(tuple(hub), tuple(hub + Vector((0, 0, 0.08))), 0.035, 'grey', seg=14)
    mb.disc_ring(tuple(hub + Vector((0, 0.0, 0.02))), 0.14, 0.16, 0.0, 0.012, 'grey', seg=20,
                 a0=math.radians(200), a1=math.radians(340))
    cz = hz
    mb.box_pts((-0.035, -0.30, cz - 0.05), (0.035, 0.12, cz - 0.02), 'grey')                # cradle rails
    mb.box_pts((-0.040, 0.05, cz - 0.06), (0.040, 0.12, cz + 0.01), 'grey')                 # front catch
    mb.box_pts((-0.040, -0.30, cz - 0.06), (0.040, -0.24, cz + 0.0), 'grey')                # rear catch
    mb.cyl(tuple(hub + Vector((0, -0.18, 0.04))), (0, -0.24, cz - 0.06), 0.012, 'grey', seg=8)   # elev screw
    Mh = Matrix.Translation((0.06, -0.20, cz - 0.10)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    mb.torus((0, 0, 0), 0.040, 0.006, 'grey', seg=14, seg2=5, M=Mh)                         # handwheel
    mb.cyl((0.0, -0.20, cz - 0.10), (0.06, -0.20, cz - 0.10), 0.006, 'grey', seg=6)
    # trigger frame (Abzugseinrichtung): two grips behind the cradle
    mb.box_pts((-0.05, -0.38, cz - 0.10), (0.05, -0.30, cz - 0.04), 'grey')
    for sgn in (-1, 1):
        mb.cyl((sgn * 0.05, -0.34, cz - 0.07), (sgn * 0.11, -0.36, cz - 0.16), 0.016, 'bake', seg=10)
    # MGZ 34 periscopic sight on the LEFT of the cradle (round 2: smaller, lower, dark-painted like the original):
    # dovetail bracket, short vertical body, objective head level with the top of the gun, angled eyepiece to the rear
    sx = -0.085
    mb.box_pts((sx + 0.01, -0.10, cz - 0.05), (sx + 0.045, -0.04, cz - 0.02), 'park')         # dovetail bracket
    mb.cyl((sx, -0.07, cz - 0.04), (sx, -0.07, cz + 0.11), 0.016, 'park', seg=12)              # body tube
    mb.box_pts((sx - 0.022, -0.095, cz + 0.11), (sx + 0.022, -0.02, cz + 0.155), 'park')       # head
    mb.box_pts((sx - 0.017, -0.02, cz + 0.117), (sx + 0.017, -0.017, cz + 0.148), 'glass')     # objective window
    mb.cyl((sx, -0.08, cz + 0.06), (sx, -0.17, cz + 0.035), 0.012, 'park', seg=10)             # eyepiece
    mb.cyl((sx, -0.17, cz + 0.035), (sx, -0.20, cz + 0.028), 0.017, 'rubber', seg=12)          # eyecup
    mb.cyl((sx - 0.016, -0.06, cz + 0.03), (sx - 0.04, -0.06, cz + 0.03), 0.016, 'park', seg=10)   # elev. drum
    ob = mb.build(name + '_tripod', coll, Mt, smooth=45, bevel=0.002 if lod == 'hero' else 0.0, bevel_seg=1)
    ob.parent = root
    if M is not None:
        root.matrix_world = M
    for o in [root, ob]:
        hs.init_state(o, dirt=0.4)
    mount = Matrix.Translation((0, -0.05, cz + 0.045))
    return root, mount


# ====================================================================================================== artillery
def spoked_wheel(mb, M, r, w, key_steel, key_rubber, spokes=12, hub_r=None):
    """Gun-carriage wheel in the local YZ plane (axle along X): solid rubber tyre ring on a steel rim, spokes, hub."""
    hub_r = hub_r or r * 0.16
    Rot = M @ Matrix.Rotation(math.pi / 2, 4, 'Y')          # disc_ring works in XY: turn it into YZ
    mb.disc_ring((0, 0, 0), r * 0.84, r, -w / 2, w / 2, key_rubber, seg=36, M=Rot)
    mb.disc_ring((0, 0, 0), r * 0.76, r * 0.85, -w * 0.4, w * 0.4, key_steel, seg=36, M=Rot)
    for k in range(spokes):
        a = 2 * math.pi * k / spokes
        p0 = Vector((0, math.cos(a) * hub_r, math.sin(a) * hub_r))
        p1 = Vector((0, math.cos(a) * r * 0.78, math.sin(a) * r * 0.78))
        mb.beam(tuple(M @ p0), tuple(M @ p1), w * 0.35, w * 0.25, key_steel, up=tuple(M.to_3x3() @ Vector((1, 0, 0))))
    mb.cyl(tuple(M @ Vector((-w * 0.7, 0, 0))), tuple(M @ Vector((w * 0.7, 0, 0))), hub_r, key_steel, seg=14)
    mb.cyl(tuple(M @ Vector((w * 0.7, 0, 0))), tuple(M @ Vector((w * 1.0, 0, 0))), hub_r * 0.6, key_steel, seg=10)



def _handwheel(mb, M, r, key, spokes=4, seg=18, handle=True):
    """Gun handwheel in the local XZ plane (axis along local Y): rim, spokes, hub, crank handle."""
    mb.torus((0, 0, 0), r, r * 0.09, key, seg=seg, seg2=6, M=M @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    for k in range(spokes):
        a = 2 * math.pi * k / spokes + 0.4
        mb.cyl(tuple(M @ Vector((0, 0, 0))), tuple(M @ Vector((math.cos(a) * r, 0, math.sin(a) * r))), r * 0.06, key,
               seg=6)
    mb.cyl(tuple(M @ Vector((0, -0.02, 0))), tuple(M @ Vector((0, 0.03, 0))), r * 0.22, key, seg=10)
    if handle:
        hp = Vector((r * 0.95, 0, 0))
        mb.cyl(tuple(M @ hp), tuple(M @ (hp + Vector((0, -0.09, 0)))), r * 0.09, key, seg=8)


def _bolt_grid(mb, M, x0, x1, z0, z1, nx, nz, y, key, r=0.016, h=0.012):
    for i in range(nx):
        for j in range(nz):
            x = x0 + (x1 - x0) * i / max(1, nx - 1)
            z = z0 + (z1 - z0) * j / max(1, nz - 1)
            mb.cyl(tuple(M @ Vector((x, y, z))), tuple(M @ Vector((x, y + h, z))), r, key, seg=6)


def pak43_41(mb, M=None, lod='mid', elev=0.0):
    """8.8 cm Pak 43/41: long L/71 barrel with a double-baffle muzzle brake, slab 'barn door' shield, two large spoked
    wheels, split trails (spread in the casemate).  Keys: 'gun', 'grey' (dunkelgelb), 'rubber', 'dark'.
    LOD (round 2 - the WN72 gun must hold a medium shot): far = silhouette (barrel, shield, wheels, trails);
    mid = + cradle, recoil / recuperator cylinders, breech, sight; hero = + equilibrators, elevation and traverse
    handwheels, breech block with lever, sight bracket + elbow, bolted shield with the sight aperture and a hinged
    upper flap, trail hinges / handspikes / lifting handles / spades with ribs, axle swing arms, muzzle-brake baffles
    with real openings, finer segment counts."""
    M = M or Matrix()
    hero = lod == 'hero'
    far = lod == 'far'
    sg = 28 if hero else 16 if not far else 10
    # trails (split, spread) with spades
    for sgn in (-1, 1):
        mb.beam((sgn * 0.30, -0.2, 0.62), (sgn * 1.25, -4.3, 0.12), 0.16, 0.22, 'grey', M=M)
        mb.box((sgn * 1.27, -4.40, 0.10), (0.25, 0.35, 0.10), 'grey', M)                       # spade
        if not far:
            mb.beam((sgn * 0.33, -0.25, 0.75), (sgn * 1.20, -4.1, 0.25), 0.18, 0.03, 'grey', M=M)  # top flange
            mb.cyl(tuple(M @ Vector((sgn * 0.12, -0.25, 0.62))), tuple(M @ Vector((sgn * 0.45, -0.25, 0.62))), 0.09,
                   'grey', seg=sg)                                                               # trail hinge
        if hero:
            for t in (0.35, 0.62):                                                               # lifting handles
                p = Vector((sgn * (0.30 + 0.95 * t), -0.2 - 4.1 * t, 0.62 - 0.5 * t))
                mb.tube([tuple(M @ (p + Vector((sgn * 0.08, -0.10, 0.0)))),
                         tuple(M @ (p + Vector((sgn * 0.16, -0.10, 0.05)))),
                         tuple(M @ (p + Vector((sgn * 0.16, 0.10, 0.05)))),
                         tuple(M @ (p + Vector((sgn * 0.08, 0.10, 0.0))))], 0.014, 'grey', seg=6)
            for k in range(3):                                                                   # spade ribs
                mb.box((sgn * 1.27 + (k - 1) * 0.08, -4.30, 0.20), (0.015, 0.15, 0.10), 'grey', M)
            mb.cyl(tuple(M @ Vector((sgn * 1.20, -4.05, 0.30))), tuple(M @ Vector((sgn * 1.20, -3.55, 0.36))), 0.03,
                   'gun', seg=8)                                                                 # handspike socket
            mb.cyl(tuple(M @ Vector((sgn * 1.30, -3.85, 0.30))), tuple(M @ Vector((sgn * 0.72, -1.4, 0.68))), 0.022,
                   'wood', seg=8)                                                                # stowed handspike
        Mw = M @ Matrix.Translation((sgn * 1.05, 0.0, 0.65))
        spoked_wheel(mb, Mw, 0.65, 0.20, 'grey', 'rubber', spokes=12 if not far else 6)
        if hero:
            mb.beam(tuple(M @ Vector((sgn * 0.55, 0.0, 0.65))), tuple(M @ Vector((sgn * 0.85, 0.15, 0.62))), 0.10,
                    0.14, 'grey')                                                                # axle swing arm
            for k in range(8):                                                                   # wheel bolts
                a = 2 * math.pi * k / 8
                mb.cyl(tuple(Mw @ Vector((sgn * 0.21, math.cos(a) * 0.07, math.sin(a) * 0.07))),
                       tuple(Mw @ Vector((sgn * 0.235, math.cos(a) * 0.07, math.sin(a) * 0.07))), 0.012, 'grey', seg=6)
    mb.cyl(tuple(M @ Vector((-1.0, 0, 0.65))), tuple(M @ Vector((1.0, 0, 0.65))), 0.07, 'grey', seg=sg // 2)   # axle
    # carriage / cradle / recoil system
    Me = M @ Matrix.Translation((0, 0.2, 1.15)) @ Matrix.Rotation(math.radians(elev), 4, 'X')
    mb.box((0, -0.3, -0.25), (0.75, 1.4, 0.35), 'grey', Me)                                       # top carriage
    if far:
        mb.cyl(tuple(Me @ Vector((0, -1.0, 0))), tuple(Me @ Vector((0, 6.15, 0))), 0.10, 'grey', r2=0.08, seg=8)
    else:
        mb.box((0, 0.3, -0.16), (0.40, 2.6, 0.12), 'grey', Me)                                   # cradle trough
        mb.cyl(tuple(Me @ Vector((-0.12, -0.6, -0.17))), tuple(Me @ Vector((-0.12, 1.55, -0.17))), 0.075, 'grey',
               seg=sg)                                                                           # recoil buffer
        mb.cyl(tuple(Me @ Vector((0.12, -0.6, -0.17))), tuple(Me @ Vector((0.12, 1.55, -0.17))), 0.075, 'grey',
               seg=sg)                                                                           # recuperator
        mb.cyl(tuple(Me @ Vector((0, -1.0, 0.0))), tuple(Me @ Vector((0, 0.6, 0.0))), 0.16, 'grey', seg=sg)  # sleeve
        mb.box((0, -1.2, 0.0), (0.42, 0.42, 0.40), 'grey', Me)                                   # breech ring
        mb.cyl(tuple(Me @ Vector((0, 0.6, 0.0))), tuple(Me @ Vector((0, 1.8, 0.0))), 0.11, 'grey', r2=0.10, seg=sg)
        mb.cyl(tuple(Me @ Vector((0, 1.8, 0.0))), tuple(Me @ Vector((0, 5.55, 0.0))), 0.085, 'grey', r2=0.075, seg=sg)
        mb.cyl(tuple(Me @ Vector((0, 1.78, 0.0))), tuple(Me @ Vector((0, 1.86, 0.0))), 0.12, 'grey', seg=sg)  # collar
        mb.box((-0.55, -0.55, 0.30), (0.10, 0.18, 0.22), 'grey', Me)                            # sight housing
        mb.cyl(tuple(Me @ Vector((-0.55, -0.62, 0.35))), tuple(Me @ Vector((-0.55, -0.75, 0.35))), 0.025, 'rubber',
               seg=8)
    # muzzle brake: two baffles with side openings (hero: real openings; mid / far: dark inserts)
    mb0 = 5.55
    if hero:
        for (y0, y1) in ((mb0, mb0 + 0.10), (mb0 + 0.26, mb0 + 0.36), (mb0 + 0.52, mb0 + 0.60)):
            mb.box((0, (y0 + y1) / 2, 0.0), (0.30, y1 - y0, 0.22), 'grey', Me)                  # baffle plates
        for (y0, y1) in ((mb0 + 0.10, mb0 + 0.26), (mb0 + 0.36, mb0 + 0.52)):
            for z in (-0.095, 0.095):
                mb.box((0, (y0 + y1) / 2, z), (0.30, y1 - y0, 0.03), 'grey', Me)                # top / bottom straps
            mb.cyl(tuple(Me @ Vector((0, y0, 0))), tuple(Me @ Vector((0, y1, 0))), 0.05, 'dark', seg=12)  # bore
        mb.cyl(tuple(Me @ Vector((0, mb0 + 0.60, 0.0))), tuple(Me @ Vector((0, mb0 + 0.61, 0.0))), 0.045, 'dark',
               seg=12)
    else:
        mb.cyl(tuple(Me @ Vector((0, mb0, 0.0))), tuple(Me @ Vector((0, 6.15, 0.0))), 0.11, 'grey', seg=sg)
        if not far:
            for y in (5.68, 5.92):
                mb.box((0, y, 0.0), (0.30, 0.09, 0.20), 'dark', Me)
    # slab shield: two flat plates with a sloped top, gap for the barrel
    for sgn in (-1, 1):
        mb.plate([(sgn * 0.13, 0.75, 0.55), (sgn * 1.25, 0.75, 0.55), (sgn * 1.25, 0.95, 1.90), (sgn * 0.13, 0.95, 1.95)],
                 0.012 if far else 0.010, 'grey', M=M)
    mb.plate([(-1.25, 0.95, 1.90), (1.25, 0.95, 1.90), (1.25, 1.15, 2.05), (-1.25, 1.15, 2.05)], 0.012, 'grey', M=M)
    mb.box((0, 0.65, 1.15), (0.30, 0.05, 0.55), 'grey', M)                                       # gun mantlet plate
    if not far:
        for sgn in (-1, 1):                                                                       # shield braces
            mb.beam(tuple(M @ Vector((sgn * 0.9, 0.72, 0.6))), tuple(M @ Vector((sgn * 0.45, 0.1, 1.05))), 0.05, 0.05,
                    'grey')
    if hero:
        sh = Matrix.Translation((0, 0, 0))
        for sgn in (-1, 1):
            # bolt rows along the shield edges (plate on its frame), the plate slopes 0.20 back over 1.35 up
            for k in range(9):
                t = k / 8
                p = Vector((sgn * (0.2 + 1.0 * t), 0.75 + 0.012, 0.62))
                mb.cyl(tuple(M @ p), tuple(M @ (p + Vector((0, 0.015, 0)))), 0.014, 'grey', seg=6)
                q = Vector((sgn * 1.19, 0.75 + 0.2 * t + 0.012, 0.62 + 1.25 * t))
                mb.cyl(tuple(M @ q), tuple(M @ (q + Vector((0, 0.015, 0)))), 0.014, 'grey', seg=6)
        # sight aperture (left) with its sliding cover, hinged upper flap hinge knuckles
        mb.box((-0.55, 0.86 + 0.01, 1.45), (0.16, 0.02, 0.10), 'dark', M)
        mb.box((-0.55, 0.86 + 0.03, 1.53), (0.20, 0.012, 0.05), 'grey', M)
        for x in (-1.0, -0.4, 0.4, 1.0):
            mb.cyl(tuple(M @ Vector((x - 0.08, 0.95, 1.91))), tuple(M @ Vector((x + 0.08, 0.95, 1.91))), 0.025, 'grey',
                   seg=8)
        # equilibrators (spring cylinders either side of the cradle), elevation + traverse handwheels on the left,
        # breech block lever and handle, sight bracket elbow
        for sgn in (-1, 1):
            mb.cyl(tuple(M @ Vector((sgn * 0.42, -0.25, 0.85))), tuple(M @ Vector((sgn * 0.42, 0.45, 1.35))), 0.07,
                   'grey', seg=14)
            mb.cyl(tuple(M @ Vector((sgn * 0.42, 0.45, 1.35))), tuple(M @ Vector((sgn * 0.42, 0.7, 1.52))), 0.035,
                   'gun', seg=10)
        _handwheel(mb, M @ Matrix.Translation((-0.62, -0.25, 1.05)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'), 0.13,
                   'grey')
        _handwheel(mb, M @ Matrix.Translation((-0.50, -0.55, 0.85)), 0.11, 'grey')
        mb.cyl(tuple(M @ Vector((-0.50, -0.55, 0.85))), tuple(M @ Vector((-0.40, -0.20, 0.95))), 0.02, 'grey', seg=8)
        mb.box((0.26, -1.25, 0.0), (0.10, 0.08, 0.30), 'gun', Me)                               # breech lever
        mb.cyl(tuple(Me @ Vector((0.30, -1.25, 0.15))), tuple(Me @ Vector((0.50, -1.30, 0.12))), 0.02, 'gun', seg=8)
        mb.box((0, -1.42, 0.0), (0.30, 0.02, 0.30), 'gun', Me)                                   # block face
        mb.cyl(tuple(Me @ Vector((-0.36, -0.40, 0.40))), tuple(Me @ Vector((-0.36, -0.62, 0.45))), 0.02, 'grey', seg=8)
        mb.box((-0.45, -0.25, 0.22), (0.10, 0.25, 0.06), 'grey', Me)                            # sight bracket


def field_gun_75(mb, M=None, lod='mid'):
    """7.5 cm field gun (FK 235(b) / FK 17(t) / Pak 40 class - sources disagree; defences.md section 8): one-piece
    shield with a sloped top and a slot for the barrel, split trail, ~3.4 m barrel with a muzzle brake, recuperator
    over the barrel, ~0.85 m spoked wheels."""
    M = M or Matrix()
    for sgn in (-1, 1):
        mb.beam((sgn * 0.18, -0.25, 0.45), (sgn * 0.95, -3.0, 0.08), 0.11, 0.15, 'grey', M=M)
        mb.box((sgn * 0.97, -3.05, 0.06), (0.18, 0.25, 0.10), 'grey', M)                     # spade
        spoked_wheel(mb, M @ Matrix.Translation((sgn * 0.80, 0.05, 0.42)), 0.42, 0.11, 'grey', 'rubber', spokes=10)
    mb.cyl((-0.8, 0.05, 0.42), (0.8, 0.05, 0.42), 0.045, 'grey', seg=10, M=M)
    Me = M @ Matrix.Translation((0, 0.1, 0.82))
    mb.box((0, -0.35, -0.14), (0.42, 1.05, 0.22), 'grey', Me)                                    # cradle
    mb.box((0, -0.85, 0.0), (0.26, 0.30, 0.26), 'grey', Me)                                       # breech
    mb.cyl((0, -0.70, 0.16), (0, 1.00, 0.16), 0.07, 'grey', seg=14, M=Me)                         # recuperator
    mb.cyl((0, -0.70, 0.0), (0, 0.55, 0.0), 0.085, 'grey', r2=0.07, seg=16, M=Me)
    mb.cyl((0, 0.55, 0.0), (0, 2.75, 0.0), 0.058, 'grey', r2=0.05, seg=16, M=Me)
    mb.cyl((0, 2.75, 0.0), (0, 3.05, 0.0), 0.085, 'grey', seg=16, M=Me)                           # muzzle brake
    for y in (2.82, 2.96):
        mb.box((0, y, 0.0), (0.22, 0.05, 0.12), 'dark', Me)
    # shield: left and right plates, a bridge over the barrel slot, a sloped top; slight angle back
    Ms = M @ Matrix.Translation((0, 0.55, 0.0)) @ Matrix.Rotation(math.radians(-8), 4, 'X')
    for sgn in (-1, 1):
        mb.plate([(sgn * 0.13, 0, 0.32), (sgn * 0.95, 0, 0.32), (sgn * 0.95, 0, 1.10), (sgn * 0.13, 0, 1.18)], 0.008,
                 'grey', M=Ms)
    mb.plate([(-0.13, 0, 0.98), (0.13, 0, 0.98), (0.13, 0, 1.18), (-0.13, 0, 1.18)], 0.008, 'grey', M=Ms)
    mb.plate([(-0.13, 0, 0.32), (0.13, 0, 0.32), (0.13, 0, 0.66), (-0.13, 0, 0.66)], 0.008, 'grey', M=Ms)
    mb.plate([(-0.95, 0, 1.10), (0.95, 0, 1.10), (0.95, -0.12, 1.22), (-0.95, -0.12, 1.22)], 0.008, 'grey', M=Ms)
    mb.box((-0.35, -0.55, 1.05), (0.08, 0.16, 0.14), 'grey', M)                                    # sight


def r35_turret(mb, M=None, lod='mid'):
    """Renault R35 (APX-R) cast turret on a Tobruk ring: rounded cast body ~1.2 m across, tapering, with a domed
    cupola and vision slits, a rounded mantlet with the short 37 mm SA 18 and a coaxial MG port.
    Keys: 'cast', 'gun', 'dark'."""
    M = M or Matrix()
    seg = {'hero': 56, 'mid': 28}.get(lod, 14)
    rings = []
    for (z, r, sq) in ((0.0, 0.60, 1.10), (0.10, 0.62, 1.10), (0.30, 0.59, 1.08), (0.46, 0.52, 1.06), (0.56, 0.44, 1.04),
                       (0.60, 0.38, 1.02)):
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            # rounded hexagon: a superellipse with flats front and sides
            c, s_ = math.cos(a), math.sin(a)
            e = 2.0 / 3.2
            rr = r / max(1e-6, (abs(c) ** 3.2 + abs(s_) ** 3.2) ** (1 / 3.2))
            ring.append((rr * c * 0.95, rr * s_ * sq, z))
        rings.append(ring)
    mb.loft(rings, 'cast', closed=True, caps=(False, True), M=M)
    mb.cyl((0, -0.06, 0.58), (0, -0.06, 0.76), 0.25, 'cast', r2=0.235, seg=20, M=M)                # cupola
    mb.sphere((0, -0.06, 0.76), 0.235, 'cast', seg=20, rings=8, zmin=0.0, scale=(1, 1, 0.42), M=M)
    for k in range(5):
        a = math.radians(50 + k * 20)
        mb.box((0.25 * math.cos(a), -0.06 + 0.25 * math.sin(a), 0.69), (0.05, 0.012, 0.012), 'dark',
               M @ Matrix.Translation((0, 0, 0)))
    Mm = M @ Matrix.Translation((0.0, 0.58, 0.28))
    mb.cyl((-0.20, 0, 0), (0.20, 0, 0), 0.15, 'cast', seg=16, M=Mm @ Matrix.Rotation(math.pi / 2, 4, 'Y')
           @ Matrix.Rotation(-math.pi / 2, 4, 'Y'))                                                # mantlet drum
    mb.cyl((0.06, 0.10, 0.0), (0.06, 0.70, 0.0), 0.032, 'gun', seg=12, M=Mm)                       # 37 mm SA 18
    mb.cyl((0.06, 0.62, 0.0), (0.06, 0.70, 0.0), 0.040, 'gun', seg=12, M=Mm)
    mb.cyl((-0.10, 0.12, 0.0), (-0.10, 0.17, 0.0), 0.02, 'dark', seg=8, M=Mm)                      # MG port
    if lod == 'hero':
        # casting seam / bolted base ring, pistol port, hatch hinge at the rear, lifting eyes, cupola visor
        for k in range(36):
            a = 2 * math.pi * k / 36
            c_, s_ = math.cos(a), math.sin(a)
            rr = 0.60 / max(1e-6, (abs(c_) ** 3.2 + abs(s_) ** 3.2) ** (1 / 3.2))
            p = M @ Vector((rr * c_ * 0.95 * 1.005, rr * s_ * 1.10 * 1.005, 0.04))
            mb.cyl(tuple(p), tuple(p + M.to_3x3() @ Vector((c_ * 0.012, s_ * 0.012, 0))), 0.012, 'cast', seg=6)
        mb.box((0.0, -0.66, 0.30), (0.30, 0.04, 0.32), 'cast', M)                                  # rear hatch
        mb.cyl((-0.16, -0.69, 0.48), (0.16, -0.69, 0.48), 0.02, 'cast', seg=8, M=M)                   # hatch hinge
        mb.cyl((0.58, 0.0, 0.25), (0.62, 0.0, 0.25), 0.05, 'cast', seg=12, M=M)                       # pistol port
        for sgn in (-1, 1):
            mb.torus((sgn * 0.35, 0.2, 0.52), 0.035, 0.009, 'cast', seg=10, seg2=5, M=M)


def kwk5(mb, M=None, lod='mid', elev=0.0):
    """5 cm KwK 39/L60 (or L/42) on a pedestal mount (Sockellafette) as fitted in H667 casemates and open pits
    (defences.md section 3: WN61, 62, 65, 66, 68, 71, 72): pedestal bolted to the floor, cradle with recoil cylinder,
    ~3 m barrel without muzzle brake, angled two-part shield, sight and handwheels on the left.  Keys: 'grey', 'gun',
    'dark', 'rubber'.  Sizes interpolated from photographs (no drawing reachable)."""
    M = M or Matrix()
    hero, far = lod == 'hero', lod == 'far'
    sg = 24 if hero else 14 if not far else 8
    mb.cyl(tuple(M @ Vector((0, 0, 0))), tuple(M @ Vector((0, 0, 0.06))), 0.42, 'grey', seg=sg)        # base flange
    mb.cyl(tuple(M @ Vector((0, 0, 0.06))), tuple(M @ Vector((0, 0, 0.95))), 0.17, 'grey', r2=0.15, seg=sg)  # pedestal
    mb.cyl(tuple(M @ Vector((0, 0, 0.95))), tuple(M @ Vector((0, 0, 1.02))), 0.26, 'grey', seg=sg)    # traverse ring
    Me = M @ Matrix.Translation((0, 0.05, 1.18)) @ Matrix.Rotation(math.radians(elev), 4, 'X')
    mb.box((0, -0.10, -0.06), (0.30, 0.95, 0.20), 'grey', Me)                                         # cradle
    mb.box((0, -0.55, 0.0), (0.22, 0.30, 0.22), 'grey', Me)                                           # breech
    mb.cyl(tuple(Me @ Vector((0, -0.4, -0.14))), tuple(Me @ Vector((0, 0.55, -0.14))), 0.05, 'grey', seg=sg // 2)
    mb.cyl(tuple(Me @ Vector((0, -0.4, 0.0))), tuple(Me @ Vector((0, 0.5, 0.0))), 0.07, 'grey', seg=sg)
    mb.cyl(tuple(Me @ Vector((0, 0.5, 0.0))), tuple(Me @ Vector((0, 2.65, 0.0))), 0.045, 'grey', r2=0.04, seg=sg)
    mb.cyl(tuple(Me @ Vector((0, 2.63, 0.0))), tuple(Me @ Vector((0, 2.70, 0.0))), 0.05, 'grey', seg=sg)
    mb.cyl(tuple(Me @ Vector((0, 2.70, 0.0))), tuple(Me @ Vector((0, 2.705, 0.0))), 0.025, 'dark', seg=10)
    # shield: centre plate with the gun slot + two angled wings, sloped top
    Ms = M @ Matrix.Translation((0, 0.42, 0.0))
    for sgn in (-1, 1):
        mb.plate([tuple(Ms @ Vector((sgn * 0.09, 0, 0.75))), tuple(Ms @ Vector((sgn * 0.45, 0, 0.75))),
                  tuple(Ms @ Vector((sgn * 0.45, -0.05, 1.55))), tuple(Ms @ Vector((sgn * 0.09, -0.05, 1.58)))], 0.010,
                 'grey')
        mb.plate([tuple(Ms @ Vector((sgn * 0.45, 0, 0.75))), tuple(Ms @ Vector((sgn * 0.75, -0.25, 0.80))),
                  tuple(Ms @ Vector((sgn * 0.75, -0.28, 1.45))), tuple(Ms @ Vector((sgn * 0.45, -0.05, 1.55)))], 0.010,
                 'grey')
    mb.plate([tuple(Ms @ Vector((-0.09, -0.05, 1.30))), tuple(Ms @ Vector((0.09, -0.05, 1.30))),
              tuple(Ms @ Vector((0.09, -0.05, 1.58))), tuple(Ms @ Vector((-0.09, -0.05, 1.58)))], 0.010, 'grey')
    if not far:
        mb.box((-0.24, -0.30, 0.18), (0.08, 0.22, 0.10), 'grey', Me)                                 # sight
        mb.cyl(tuple(Me @ Vector((-0.24, -0.42, 0.20))), tuple(Me @ Vector((-0.24, -0.50, 0.20))), 0.022,
               'rubber', seg=8)
        _handwheel(mb, M @ Matrix.Translation((-0.32, -0.25, 1.05)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'), 0.10,
                   'grey')
    if hero:
        _handwheel(mb, M @ Matrix.Translation((-0.28, -0.05, 0.85)), 0.09, 'grey')
        for k in range(12):                                                                            # flange bolts
            a = 2 * math.pi * k / 12
            mb.cyl(tuple(M @ Vector((math.cos(a) * 0.36, math.sin(a) * 0.36, 0.06))),
                   tuple(M @ Vector((math.cos(a) * 0.36, math.sin(a) * 0.36, 0.09))), 0.018, 'grey', seg=6)
        mb.box((0.0, -0.75, -0.05), (0.18, 0.10, 0.14), 'gun', Me)                                    # breech handle
        mb.tube([tuple(Me @ Vector((0.18, -0.6, 0.05))), tuple(Me @ Vector((0.32, -0.62, 0.0))),
                 tuple(Me @ Vector((0.32, -0.85, -0.05)))], 0.015, 'gun', seg=6)                     # shoulder guard
        _bolt_grid(mb, Ms, -0.40, 0.40, 0.80, 0.80, 7, 1, -0.012, 'grey', r=0.012)
