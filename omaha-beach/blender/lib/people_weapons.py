"""people_weapons.py - procedural small arms and crew weapons for people.py (original models, period dimensions).

Dimensions from research/forces.json usWeapons / germanKit.weapons (M1 rifle 1,107 mm; M1 carbine 35.6 in; BAR
M1918A2 47.8 in; Thompson M1A1 32 in; bazooka M1A1 54 in, 2.36 in bore; Bangalore M1A1 5 ft x 2-1/8 in sections;
60 mm mortar M2; MG 42 1,220 mm with bipod or Lafette tripod; Kar98k 1,110 mm; Stielhandgranate 24 365 mm; MP 40).
Shapes are our own side-profile extrusions + turned parts; no third-party model is used.

Weapon space: origin at the trigger, +Y toward the muzzle, +Z up, +X to the firer's left.  build(name, coll, lod) returns
dict(obj=..., grips={'r': (pos, dir), 'l': (pos, dir)}, muzzle=pos, sling=[p0, p1], length=m) - grips are points in
weapon space where the right hand (trigger hand) and left hand (support hand) close.
"""
import bpy, math
import numpy as np
from mathutils import Vector, Matrix
import people_kit as pk
import people_mat as pm


class Rigid:
    def __init__(self, name):
        self.name = name
        self.parts = []
        self.mats = []

    def add(self, P, F, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        self.parts.append((np.asarray(P, float), [list(f) for f in F], self.mats.index(mat)))

    def build(self, coll, lod='hero', autosmooth=35):
        Ps, Fs, Ms, off = [], [], [], 0
        for P, F, mi in self.parts:
            Ps.append(P)
            for f in F:
                Fs.append([i + off for i in f]); Ms.append(mi)
            off += len(P)
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(np.vstack(Ps).tolist(), [], Fs)
        me.polygons.foreach_set('material_index', np.array(Ms, dtype=np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(Fs), dtype=bool))
        me.validate(clean_customdata=False)
        me.update()
        try:
            me.set_sharp_from_angle(angle=math.radians(autosmooth))
        except Exception:
            pass
        for m in self.mats:
            me.materials.append(pm.surface(m) if (isinstance(m, str) and m in pm.SURF) else
                                (bpy.data.materials[m] if isinstance(m, str) else m))
        ob = bpy.data.objects.new(self.name, me)
        coll.objects.link(ob)
        ob.add_rest_position_attribute = True
        return ob


def _prof(pts, width, bevel=0.002):
    """Side profile given as (y_forward, z) -> solid extruded along X, centred."""
    P, F = pk.extrude_profile([(y, z) for y, z in pts], width, bevel)
    # extrude_profile works in XZ with width along Y: map (x->y forward, y->x width)
    P = P[:, [1, 0, 2]]
    F = [f[::-1] for f in F]
    return P, F


def _wood(lod, pts, width, bevel=0.002, n=None, ex=2.6):
    """Wooden stock / fore-end part.  Hero LOD: a LOFT with rounded (super-elliptic) cross-sections fitted to the
    side profile (top / bottom of the outline at each station), narrowing a little toward the toe of the butt -
    so stocks read as carved wood, not flat cut-outs.  Other LODs: the flat profile extrusion."""
    if lod != 'hero':
        return _prof(pts, width, bevel)
    Q = np.array(pts, float)
    ys = Q[:, 0]
    y0, y1 = ys.min() + 1e-4, ys.max() - 1e-4
    n = n or max(10, int((y1 - y0) / 0.012))
    m = 20
    rings = []
    E = list(zip(Q, np.roll(Q, -1, axis=0)))
    for y in np.linspace(y0, y1, n):
        zs = []
        for a, b in E:
            if (a[0] - y) * (b[0] - y) <= 0 and abs(b[0] - a[0]) > 1e-9:
                t = (y - a[0]) / (b[0] - a[0])
                zs.append(a[1] + (b[1] - a[1]) * t)
        if len(zs) < 2:
            continue
        zlo, zhi = min(zs), max(zs)
        h = (zhi - zlo) / 2
        zc = (zhi + zlo) / 2
        w = width / 2 * (0.92 + 0.08 * min(1.0, h / 0.03))
        ring = []
        for k in range(m):
            th = 2 * math.pi * k / m
            c, s_ = math.cos(th), math.sin(th)
            xx = math.copysign(abs(c) ** (2 / ex), c) * w
            zz = math.copysign(abs(s_) ** (2 / ex), s_) * h
            ring.append([xx, y, zc + zz])
        rings.append(np.array(ring))
    P, F = pk.loft_rings(rings, True, True, True)
    return np.asarray(P), F


def _tube(r, y0, y1, seg=16, z=0.0, x=0.0, r2=None, caps=True):
    P, F = pk.cyl(r, y1 - y0, seg, r2=r2, caps=caps, axis='Y')
    return P + [x, (y0 + y1) / 2, z], F


def _box(size, c, r=0.0015):
    P, F = pk.softbox(size, r, 1)
    return P + c, F


def _sling(R, p0, p1, sag=0.12, width=0.03, mat='pe_web', slack=True):
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    pts = []
    for i in range(16):
        t = i / 15
        p = p0 * (1 - t) + p1 * t
        p = p + np.array([0, 0, -sag * 4 * t * (1 - t)])
        pts.append(p)
    path = np.array(pts)
    nr = np.tile([1.0, 0, 0], (len(path), 1))
    import people_cloth as pc
    P, F = pc.ribbon(path, nr, width, 0.002)
    R.add(P, F, mat)


# ---------------------------------------------------------------------- US
def m1_garand(name, coll, lod='hero', bag=False):
    R = Rigid(name)
    seg = 16 if lod == 'hero' else 8
    stock = [(-0.335, -0.105), (-0.335, 0.032), (-0.20, 0.022), (-0.075, 0.012), (-0.03, 0.018), (0.02, 0.006),
             (0.20, 0.004), (0.52, 0.004), (0.555, -0.006), (0.55, -0.026), (0.20, -0.03), (0.09, -0.035),
             (0.05, -0.04), (0.0, -0.036), (-0.04, -0.045), (-0.085, -0.045), (-0.20, -0.075)]
    R.add(*_wood(lod, stock, 0.042, 0.004), 'pe_walnut')
    R.add(*_wood(lod, [(0.12, 0.002), (0.12, 0.028), (0.52, 0.026), (0.53, 0.016), (0.53, 0.002)], 0.034, 0.004), 'pe_walnut')
    R.add(*_prof([(-0.03, 0.006), (-0.03, 0.036), (0.13, 0.036), (0.13, 0.004)], 0.03, 0.003), 'pe_parker')   # receiver
    R.add(*_box((0.012, 0.03, 0.022), [0, 0.0, 0.045]), 'pe_parker')                                          # rear sight
    R.add(*_box((0.012, 0.04, 0.012), [-0.02, 0.06, 0.03]), 'pe_parker')                                      # op rod handle
    R.add(*_tube(0.0095, 0.13, 0.775, seg, z=0.018), 'pe_parker')                                              # barrel
    R.add(*_tube(0.012, 0.68, 0.765, seg, z=0.006), 'pe_parker')                                               # gas cylinder
    R.add(*_box((0.004, 0.012, 0.022), [0, 0.76, 0.034]), 'pe_parker')                                         # front sight
    R.add(*_prof([(0.0, -0.03), (0.0, -0.05), (0.07, -0.05), (0.075, -0.03)], 0.016, 0.003), 'pe_parker')      # trigger guard
    for y in (0.53,):
        R.add(*_tube(0.017, y - 0.01, y + 0.01, seg, z=0.0), 'pe_parker')                                     # lower band
    if lod == 'hero':
        for y, z in ((-0.22, -0.085), (0.53, -0.036)):                                                      # swivels
            P, F = pk.torus(0.007, 0.0014, 12, 4)
            R.add(P[:, [2, 0, 1]] + [0, y, z - 0.004], F, 'pe_parker')
        for sx in (-1, 1):
            R.add(*_box((0.0025, 0.012, 0.016), [sx * 0.006, 0.762, 0.034]), 'pe_parker')                  # sight ears
            P, F = pk.cyl(0.0055, 0.006, 12, axis='X')
            R.add(P + [sx * 0.019, 0.0, 0.042], F, 'pe_parker')                                             # sight knobs
        P, F = pk.tube_along(np.array([[-0.018, 0.08, 0.026], [-0.016, 0.35, 0.022], [-0.012, 0.66, 0.012]]), 0.0045, 8)
        R.add(P, F, 'pe_parker')                                                                             # op rod
        R.add(*_box((0.020, 0.10, 0.014), [0, 0.04, 0.038]), 'pe_parker')                                     # bolt/clip
    _sling(R, [0, -0.22, -0.08], [0, 0.53, -0.03], 0.10)
    if bag:
        P, F = pk.softbox((0.07, 1.0, 0.13), 0.03, 1, 0.01)
        R.add(P + [0, 0.22, -0.01], F, 'pe_plastic_bag')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.05, -0.005), (0, 1, 0)), 'l': ((0, 0.30, -0.012), (0, 1, 0))},
                muzzle=(0, 0.775, 0.018), sling=[(0, -0.22, -0.08), (0, 0.53, -0.03)], length=1.107)


def m1_carbine(name, coll, lod='hero'):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    stock = [(-0.31, -0.10), (-0.31, 0.025), (-0.07, 0.012), (-0.03, 0.016), (0.40, 0.006), (0.42, -0.012),
             (0.40, -0.024), (0.05, -0.028), (0.0, -0.03), (-0.05, -0.038), (-0.09, -0.04), (-0.2, -0.07)]
    R.add(*_wood(lod, stock, 0.036, 0.004), 'pe_walnut')
    R.add(*_wood(lod, [(0.08, 0.004), (0.08, 0.024), (0.38, 0.022), (0.38, 0.004)], 0.028, 0.003), 'pe_walnut')
    R.add(*_prof([(-0.03, 0.006), (-0.03, 0.03), (0.09, 0.03), (0.09, 0.004)], 0.026, 0.003), 'pe_parker')
    R.add(*_tube(0.008, 0.09, 0.585, seg, z=0.016), 'pe_parker')
    R.add(*_box((0.018, 0.035, 0.07), [0, 0.06, -0.06]), 'pe_parker')                                          # 15-rd mag
    R.add(*_box((0.004, 0.01, 0.018), [0, 0.575, 0.03]), 'pe_parker')
    R.add(*_tube(0.015, 0.37, 0.39, seg), 'pe_parker')
    _sling(R, [0.02, -0.12, -0.03], [0.02, 0.38, -0.02], 0.08)
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.045, -0.005), (0, 1, 0)), 'l': ((0, 0.24, -0.008), (0, 1, 0))},
                muzzle=(0, 0.585, 0.016), sling=[(0.02, -0.12, -0.03), (0.02, 0.38, -0.02)], length=0.904)


def bar(name, coll, lod='hero', bipod=True):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    stock = [(-0.36, -0.11), (-0.36, 0.035), (-0.12, 0.02), (-0.06, 0.012), (-0.03, -0.02), (-0.06, -0.05),
             (-0.09, -0.06), (-0.22, -0.085)]
    R.add(*_wood(lod, stock, 0.044, 0.004), 'pe_walnut')
    R.add(*_prof([(-0.03, -0.03), (-0.03, 0.035), (0.30, 0.035), (0.30, -0.025), (0.06, -0.03)], 0.036, 0.003), 'pe_parker')
    R.add(*_wood(lod, [(0.30, -0.02), (0.30, 0.02), (0.52, 0.018), (0.52, -0.02)], 0.042, 0.004), 'pe_walnut')        # forearm
    R.add(*_tube(0.011, 0.30, 0.86, seg, z=0.018), 'pe_parker')
    R.add(*_tube(0.010, 0.52, 0.66, seg, z=-0.008), 'pe_parker')
    R.add(*_tube(0.016, 0.83, 0.90, seg, z=0.018, r2=0.012), 'pe_parker')                                    # flash hider
    R.add(*_box((0.022, 0.07, 0.10), [0, 0.13, -0.075]), 'pe_parker')                                          # 20-rd magazine
    R.add(*_prof([(-0.01, -0.03), (-0.01, -0.05), (0.06, -0.05), (0.065, -0.03)], 0.016, 0.003), 'pe_parker')
    if bipod:
        for sx in (-1, 1):
            P, F = pk.tube_along(np.array([[0, 0.80, 0.005], [sx * 0.02, 0.70, -0.01], [sx * 0.035, 0.58, -0.02]]), 0.004, 6)
            R.add(P, F, 'pe_parker')
    _sling(R, [0, -0.25, -0.07], [0, 0.6, -0.02], 0.12)
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.06, -0.02), (0, 1, 0)), 'l': ((0, 0.42, -0.02), (0, 1, 0))},
                muzzle=(0, 0.90, 0.018), sling=[(0, -0.25, -0.07), (0, 0.6, -0.02)], length=1.214)


def thompson(name, coll, lod='hero'):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    R.add(*_wood(lod, [(-0.33, -0.10), (-0.33, 0.03), (-0.08, 0.025), (-0.08, -0.005), (-0.14, -0.03), (-0.22, -0.07)], 0.04, 0.004), 'pe_walnut')
    R.add(*_prof([(-0.08, -0.01), (-0.08, 0.04), (0.18, 0.04), (0.18, -0.01)], 0.036, 0.003), 'pe_parker')   # receiver
    R.add(*_wood(lod, [(-0.035, -0.012), (-0.045, -0.10), (-0.012, -0.10), (0.0, -0.012)], 0.03, 0.006), 'pe_walnut')   # pistol grip
    R.add(*_wood(lod, [(0.18, -0.01), (0.18, 0.012), (0.33, 0.012), (0.33, -0.02), (0.20, -0.025)], 0.038, 0.005), 'pe_walnut')   # forend
    R.add(*_tube(0.011, 0.18, 0.47, seg, z=0.02), 'pe_parker')
    R.add(*_box((0.022, 0.025, 0.20), [0, 0.07, -0.10]), 'pe_parker')                                          # 30-rd stick
    R.add(*_box((0.006, 0.02, 0.02), [0.022, 0.05, 0.03]), 'pe_parker')                                        # cocking knob
    _sling(R, [0, -0.25, -0.06], [0, 0.30, -0.02], 0.08)
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.025, -0.05), (0, 1, 0)), 'l': ((0, 0.26, -0.01), (0, 1, 0))},
                muzzle=(0, 0.47, 0.02), sling=[(0, -0.25, -0.06), (0, 0.30, -0.02)], length=0.81)


def bazooka(name, coll, lod='hero'):
    R = Rigid(name)
    seg = 20 if lod == 'hero' else 10
    R.add(*_tube(0.032, -0.60, 0.77, seg, z=0.0, caps=False), 'pe_od_paint')
    R.add(*_tube(0.030, -0.60, 0.77, seg, z=0.0, caps=False), 'pe_blued')
    R.add(*_tube(0.036, -0.60, -0.54, seg), 'pe_od_paint')            # rear ring
    R.add(*_tube(0.036, 0.71, 0.77, seg), 'pe_od_paint')              # front ring
    R.add(*_wood(lod, [(-0.42, -0.03), (-0.42, -0.085), (-0.12, -0.075), (-0.12, -0.03)], 0.05, 0.008), 'pe_walnut')   # shoulder stock
    R.add(*_wood(lod, [(-0.03, -0.03), (-0.045, -0.13), (-0.01, -0.13), (0.01, -0.03)], 0.03, 0.006), 'pe_walnut')      # grip
    R.add(*_wood(lod, [(0.20, -0.03), (0.19, -0.12), (0.23, -0.12), (0.24, -0.03)], 0.03, 0.006), 'pe_walnut')         # front grip
    R.add(*_box((0.004, 0.05, 0.06), [0.035, 0.42, 0.04]), 'pe_parker')                                            # sight frame
    _sling(R, [0, -0.45, -0.03], [0, 0.6, -0.03], 0.15)
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.03, -0.08), (0, 1, 0)), 'l': ((0, 0.21, -0.08), (0, 1, 0))},
                muzzle=(0, 0.77, 0.0), sling=[(0, -0.45, -0.03), (0, 0.6, -0.03)], length=1.37)


def bangalore(name, coll, lod='hero', sections=2):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    L = 1.524
    for i in range(sections):
        x = (i - (sections - 1) / 2) * 0.06
        R.add(*_tube(0.027, -0.5, -0.5 + L, seg, x=x, z=abs(x) * 0.5), 'pe_od_paint')
        R.add(*_tube(0.030, -0.5 + L - 0.05, -0.5 + L + 0.03, seg, x=x, z=abs(x) * 0.5), 'pe_parker')   # connecting sleeve
        R.add(*_tube(0.029, -0.53, -0.48, seg, x=x, z=abs(x) * 0.5, r2=0.022), 'pe_parker')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, 0.0, -0.03), (0, 1, 0)), 'l': ((0, 0.45, -0.03), (0, 1, 0))},
                muzzle=(0, -0.5 + L, 0), sling=None, length=L)


def mortar60(name, coll, lod='hero', folded=True):
    R = Rigid(name)
    seg = 18 if lod == 'hero' else 10
    R.add(*_tube(0.035, -0.25, 0.476, seg), 'pe_od_paint')
    R.add(*_tube(0.042, -0.27, -0.22, seg), 'pe_od_paint')
    R.add(*_tube(0.039, 0.46, 0.48, seg), 'pe_od_paint')
    # bipod folded alongside the tube; elevating mechanism
    for sx in (-1, 1):
        P, F = pk.tube_along(np.array([[sx * 0.045, 0.30, 0.0], [sx * 0.05, -0.05, -0.02], [sx * 0.05, -0.30, -0.03]]), 0.008, 6)
        R.add(P, F, 'pe_od_paint')
    R.add(*_box((0.06, 0.05, 0.08), [0, 0.20, -0.05]), 'pe_od_paint')
    # baseplate (M3) strapped on
    P, F = pk.softbox((0.30, 0.03, 0.34), 0.01, 1)
    R.add(P + [0, -0.30, -0.05], F, 'pe_od_paint')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.10, -0.04), (0, 1, 0)), 'l': ((0, 0.25, -0.04), (0, 1, 0))},
                muzzle=(0, 0.48, 0), sling=None, length=0.73)


# ---------------------------------------------------------------------- German
def kar98k(name, coll, lod='hero'):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    stock = [(-0.32, -0.10), (-0.32, 0.03), (-0.17, 0.018), (-0.06, 0.010), (-0.025, 0.016), (0.02, 0.006),
             (0.60, 0.004), (0.62, -0.004), (0.60, -0.022), (0.10, -0.025), (0.06, -0.032), (0.0, -0.032),
             (-0.04, -0.04), (-0.085, -0.042), (-0.20, -0.07)]
    R.add(*_wood(lod, stock, 0.040, 0.004), 'pe_beech')
    R.add(*_wood(lod, [(0.20, 0.004), (0.20, 0.022), (0.55, 0.02), (0.55, 0.004)], 0.028, 0.003), 'pe_beech')
    R.add(*_prof([(-0.03, 0.006), (-0.03, 0.03), (0.17, 0.03), (0.17, 0.004)], 0.026, 0.003), 'pe_blued')
    R.add(*_tube(0.0095, 0.17, 0.79, seg, z=0.016), 'pe_blued')
    R.add(*_tube(0.004, 0.40, 0.80, 6, z=-0.01), 'pe_blued')                                                 # cleaning rod
    # bolt and turned-down bolt handle with its ball
    R.add(*_tube(0.009, -0.03, 0.09, seg, z=0.035), 'pe_blued')
    P, F = pk.tube_along(np.array([[-0.012, -0.02, 0.035], [-0.04, -0.025, 0.02], [-0.05, -0.03, 0.0]]), 0.004, 6)
    R.add(P, F, 'pe_blued')
    P, F = pk.sphere(0.009, 10, 6)
    R.add(P + [-0.052, -0.03, -0.004], F, 'pe_blued')
    for y in (0.40, 0.58):
        R.add(*_tube(0.016, y - 0.008, y + 0.008, seg), 'pe_blued')
    R.add(*_prof([(0.0, -0.03), (0.0, -0.05), (0.06, -0.05), (0.065, -0.03)], 0.014, 0.003), 'pe_blued')
    R.add(*_box((0.004, 0.015, 0.014), [0, 0.785, 0.03]), 'pe_blued')
    _sling(R, [0.02, -0.18, -0.06], [0.02, 0.40, -0.02], 0.08, 0.025, 'pe_leather_black')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.05, -0.005), (0, 1, 0)), 'l': ((0, 0.30, -0.01), (0, 1, 0))},
                muzzle=(0, 0.79, 0.016), sling=[(0.02, -0.18, -0.06), (0.02, 0.40, -0.02)], length=1.11)


def mp40(name, coll, lod='hero'):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    R.add(*_tube(0.018, -0.12, 0.17, seg, z=0.02), 'pe_blued')                                               # receiver tube
    R.add(*_tube(0.008, 0.17, 0.40, seg, z=0.02), 'pe_blued')
    R.add(*_prof([(-0.03, 0.0), (-0.045, -0.10), (-0.01, -0.10), (0.01, 0.0)], 0.028, 0.006), 'pe_rubber_black')  # grip
    R.add(*_box((0.02, 0.028, 0.25), [0, 0.10, -0.11]), 'pe_blued')                                          # 32-rd mag
    P, F = pk.tube_along(np.array([[0.015, -0.10, 0.01], [0.015, -0.30, 0.0], [0.015, -0.32, -0.08]]), 0.005, 6)
    R.add(P, F, 'pe_blued'); P, F = pk.tube_along(np.array([[-0.015, -0.10, 0.01], [-0.015, -0.30, 0.0], [-0.015, -0.32, -0.08]]), 0.005, 6)
    R.add(P, F, 'pe_blued')
    _sling(R, [0.02, -0.10, 0.0], [0.02, 0.15, 0.0], 0.06, 0.022, 'pe_leather_black')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.02, -0.05), (0, 1, 0)), 'l': ((0, 0.10, -0.06), (0, 1, 0))},
                muzzle=(0, 0.40, 0.02), sling=[(0.02, -0.10, 0.0), (0.02, 0.15, 0.0)], length=0.83)


def mg42(name, coll, lod='hero', bipod='folded', belt=True, tripod=False):
    R = Rigid(name)
    seg = 14 if lod == 'hero' else 8
    R.add(*_prof([(-0.42, -0.08), (-0.42, 0.03), (-0.27, 0.035), (-0.16, 0.035), (-0.16, -0.01), (-0.25, -0.03)], 0.045, 0.005), 'pe_rubber_black')  # bakelite butt
    R.add(*_prof([(-0.16, -0.01), (-0.16, 0.06), (0.10, 0.06), (0.10, -0.01)], 0.05, 0.003), 'pe_parker')                   # receiver
    R.add(*_prof([(-0.06, -0.01), (-0.075, -0.11), (-0.04, -0.11), (-0.02, -0.01)], 0.03, 0.006), 'pe_rubber_black')         # grip
    R.add(*_prof([(0.10, 0.0), (0.10, 0.06), (0.62, 0.055), (0.66, 0.04), (0.66, 0.005)], 0.05, 0.004), 'mg42_jacket')        # perforated jacket
    R.add(*_tube(0.016, 0.66, 0.78, seg, z=0.03, r2=0.022), 'pe_parker')                                                     # muzzle booster
    R.add(*_box((0.06, 0.12, 0.02), [0.0, -0.05, 0.07]), 'pe_parker')                                                        # feed cover
    R.add(*_box((0.003, 0.012, 0.03), [0, 0.64, 0.075]), 'pe_parker')
    if bipod == 'down':
        for sx in (-1, 1):
            P, F = pk.tube_along(np.array([[sx * 0.01, 0.60, 0.0], [sx * 0.10, 0.62, -0.20], [sx * 0.11, 0.63, -0.33]]), 0.006, 6)
            R.add(P, F, 'pe_parker')
    else:
        for sx in (-1, 1):
            P, F = pk.tube_along(np.array([[sx * 0.012, 0.60, 0.0], [sx * 0.016, 0.45, -0.01], [sx * 0.02, 0.30, -0.012]]), 0.006, 6)
            R.add(P, F, 'pe_parker')
    if belt and lod != 'crowd':
        # 50-round link belt hanging from the feed on the left
        pts = [[0.03 + 0.012 * i, -0.04 - 0.004 * i, 0.04 - 0.028 * i - 0.002 * i * i] for i in range(9)]
        P, F = pk.tube_along(np.array(pts), 0.0065, 6)
        R.add(P, F, 'mg_belt' if bpy.data.materials.get('mg_belt') else 'pe_brass')
    if tripod:
        for a in (0, 120, 240):
            ar = math.radians(a)
            d = np.array([math.sin(ar), -math.cos(ar), 0]) * 0.55
            P, F = pk.tube_along(np.array([[0, 0.0, -0.08], d * 0.5 + [0, 0, -0.35], d + [0, 0, -0.62]]), 0.013, 8)
            R.add(P, F, 'pe_fg_paint')
        R.add(*_box((0.08, 0.35, 0.05), [0, 0.0, -0.06]), 'pe_fg_paint')
    _sling(R, [0.03, -0.20, 0.03], [0.03, 0.40, 0.04], 0.10, 0.025, 'pe_leather_black')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.05, -0.06), (0, 1, 0)), 'l': ((0, -0.26, 0.02), (0, 1, 0))},
                muzzle=(0, 0.78, 0.03), sling=[(0.03, -0.20, 0.03), (0.03, 0.40, 0.04)], length=1.22)


def stick_grenade(name, coll, lod='hero'):
    R = Rigid(name)
    R.add(*_tube(0.0125, -0.29, 0.0, 10), 'pe_beech')
    R.add(*_tube(0.035, 0.0, 0.075, 16), 'pe_fg_paint')
    ob = R.build(coll, lod)
    return dict(obj=ob, grips={'r': ((0, -0.2, 0), (0, 1, 0)), 'l': None}, muzzle=(0, 0.075, 0), sling=None, length=0.365)


BUILDERS = dict(m1_garand=m1_garand, m1_carbine=m1_carbine, bar=bar, thompson=thompson, bazooka=bazooka,
                bangalore=bangalore, mortar60=mortar60, kar98k=kar98k, mp40=mp40, mg42=mg42, stick_grenade=stick_grenade)


# Hand grips in weapon space for people_pose (how each hand closes on the weapon):
#   p = a point on the grip axis at the palm centre, a = grip axis, n = palm normal (palm -> axis), r = grip radius.
#   Right (trigger) hand: the thumb lies along -a; left (support) hand: the thumb lies along +a; the fingers point
#   along n x a and curl round the grip until they touch it.  Rifles: right hand round the WRIST of the stock (no
#   pistol grip on the M1 / carbine / Kar98k: the fist axis is inclined ~55 deg to the bore), left hand under the
#   fore-end palm up.  Pistol grips (Thompson, MP 40, MG 42, bazooka) are raked ~15 deg.
_RIFLE_R = dict(a=(0.0, -0.55, -0.83), n=(1.0, 0.0, 0.0), r=0.021, trigger=True)
_FORE_L = dict(a=(0.0, 1.0, 0.0), n=(-0.35, 0.0, 0.94), r=0.022)
_PISTOL_R = dict(a=(0.0, -0.26, -0.97), n=(1.0, 0.0, 0.0), r=0.016, trigger=True)
HANDS = {
    'm1_garand': {'R': dict(_RIFLE_R, p=(0, -0.062, -0.012)), 'L': dict(_FORE_L, p=(0, 0.30, -0.002), r=0.024)},
    'm1_carbine': {'R': dict(_RIFLE_R, p=(0, -0.055, -0.010), r=0.019), 'L': dict(_FORE_L, p=(0, 0.24, 0.0), r=0.020)},
    'bar': {'R': dict(_RIFLE_R, p=(0, -0.075, -0.022), r=0.020), 'L': dict(_FORE_L, p=(0, 0.42, 0.0), r=0.023)},
    'kar98k': {'R': dict(_RIFLE_R, p=(0, -0.056, -0.012)), 'L': dict(_FORE_L, p=(0, 0.30, -0.004), r=0.022)},
    'thompson': {'R': dict(_PISTOL_R, p=(0, -0.028, -0.055)), 'L': dict(_FORE_L, p=(0, 0.26, -0.006), r=0.021)},
    'mp40': {'R': dict(_PISTOL_R, p=(0, -0.018, -0.05)),
             'L': dict(a=(0.0, 0.05, 1.0), n=(-1.0, 0.0, 0.0), r=0.014, p=(0, 0.10, -0.085))},
    'mg42': {'R': dict(_PISTOL_R, p=(0, -0.047, -0.06), r=0.017), 'L': dict(_FORE_L, p=(0, 0.26, 0.03), r=0.030)},
    'bazooka': {'R': dict(_PISTOL_R, p=(0, -0.025, -0.085)),
                'L': dict(a=(0.0, 0.15, 0.99), n=(-1.0, 0.0, 0.0), r=0.016, p=(0, 0.215, -0.085))},
    'mortar60': {'R': dict(a=(0.0, -1.0, 0.0), n=(0.3, 0.0, 0.95), r=0.036, p=(0, -0.10, 0.0), trigger=False),
                 'L': dict(a=(0.0, 1.0, 0.0), n=(-0.3, 0.0, 0.95), r=0.036, p=(0, 0.25, 0.0))},
    'stick_grenade': {'R': dict(a=(0.0, -1.0, 0.0), n=(1.0, 0.0, 0.0), r=0.0125, p=(0, -0.2, 0), trigger=False)},
    # extras: the bangalore section on the left shoulder (left hand under it, palm up); ammo box by its handle
    'bangalore': {'L': dict(a=(0.0, 1.0, 0.0), n=(-0.2, 0.0, 0.98), r=0.027, p=(0, 0.22, 0.0))},
    'ammo_box': {'R': dict(a=(0.0, 1.0, 0.0), n=(-1.0, 0.0, 0.0), r=0.005, p=(0, 0.0, 0.040), trigger=False)},
}


def build(kind, name, coll, lod='hero', **kw):
    _ensure_mg42_mat()
    w = BUILDERS[kind](name, coll, lod, **kw)
    w['hands'] = HANDS.get(kind, {})
    return w


def _ensure_mg42_mat():
    """Perforated MG 42 barrel jacket: parkerised steel with dark oval cooling holes (shader, not geometry)."""
    m, new = pm._get('mg42_jacket')
    if not new:
        return m
    nb = pm.NB(m)
    rp = nb.rest()
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(rp, sep.inputs[0])
    # rows of ovals along Y on the jacket sides
    wy = nb.math('SINE', nb.math('MULTIPLY', sep.outputs['Y'], 6.2832 / 0.045))
    wz = nb.math('SINE', nb.math('MULTIPLY', sep.outputs['Z'], 6.2832 / 0.03))
    hole = nb.math('MULTIPLY', nb.smooth(wy, 0.55, 0.7), nb.smooth(wz, 0.3, 0.5))
    col = nb.mix(hole, (0.03, 0.031, 0.03), (0.002, 0.002, 0.002))
    vec = pm._seeded(nb)
    col, rough, wet = pm._grime_layers(nb, col, 0.5, vec, 'steel')
    nb.set('Base Color', col); nb.set('Roughness', rough); nb.set('Metallic', 0.6)
    nb.set('Normal', nb.bump(hole, 0.8, 0.003))
    return m
