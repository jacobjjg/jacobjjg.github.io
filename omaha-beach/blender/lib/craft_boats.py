"""craft_boats.py - the assault boats: LCVP (Higgins boat, hero quality) and the British LCA.  API and README in craft.py.

LCVP sources (research/forces.json craft[lcvp], forces.md section 3 'LCVP modelling'): 36 ft 3 in x 10 ft 10 in
(11.05 x 3.30 m); plywood hull (oak frames, mahogany/fir planking); 1/4 in steel on the ramp and around the aft
cockpits only; square bow = one steel ramp hinged at the bottom, lowered by winch cable from the stern; troop well open
to the sky; engine (Gray Marine 6-71) under a low deck aft; coxswain aft, head and shoulders above the gunwale; two
gunners in small cockpits aft port and starboard with .30 cal M1919s; draft ~3 ft aft, 2 ft 2 in forward; bow numbers
'PA26-xx' (Samuel Chase).  Interpolated (no plans were reachable): the exact sheer, section shape, frame spacing (0.42 m),
the heights of the engine deck / cockpit floor, the cable lead, ramp stiffener pattern.
LCA: 41 ft 6 in x 10 ft (12.65 x 3.05 m); low, armoured sides and bulkheads, partial armoured canopy over the troop
well (three files of troops: two under the side decks, one down the centre), armoured doors behind the ramp, coxswain's
small armoured shelter forward starboard, Bren; RN light grey with darker disruptive panels (forces.json craft[lca]).
"""
import math, os, sys
import bpy
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs
import craft_common as cc

# ====================================================================================================== LCVP
LCVP_L, LCVP_B = 11.05, 3.30
Y_STERN, Y_BOW = -5.50, 5.55
RAMP_W, RAMP_H = 2.30, 1.60
HINGE = (0.0, 5.50, -0.33)
FLOOR_Z = -0.42
WELL_Y0, WELL_Y1 = -1.45, 4.72          # troop well, bulkhead to the bow cheeks
ENG_DECK_Z = 0.55
COCKPIT = (-4.65, -3.45, 0.05)          # aft cockpit y0, y1, floor z
AFT_DECK_Z = 0.98

# hull stations: (y, gunwale half-breadth hg, gunwale z, chine half-breadth hc, chine z, keel z)
_LCVP_KEYS = [
    (-5.50, dict(hg=1.60, zg=1.00, hc=1.47, zc=-0.64, zk=-0.87)),
    (-3.00, dict(hg=1.65, zg=1.00, hc=1.52, zc=-0.63, zk=-0.87)),
    (2.40, dict(hg=1.65, zg=1.04, hc=1.53, zc=-0.60, zk=-0.77)),
    (4.30, dict(hg=1.64, zg=1.10, hc=1.52, zc=-0.50, zk=-0.62)),
    (5.15, dict(hg=1.61, zg=1.17, hc=1.49, zc=-0.37, zk=-0.43)),
    (5.55, dict(hg=1.58, zg=1.20, hc=1.46, zc=-0.31, zk=-0.34)),
]


def _st(y):
    return cc.interp_stations(_LCVP_KEYS, [y])[0][1]


def _side_x(y, z):
    s = _st(y)
    t = (z - s['zg']) / (s['zc'] - s['zg'])
    return s['hg'] + (s['hc'] - s['hg']) * t


def lcvp_materials(q='hero', paint_rgb=None, inner_rgb=None):
    out = paint_rgb or hs.srgb(0.36, 0.40, 0.43)          # Ocean Gray 5-O-like, chalky
    inn = inner_rgb or hs.srgb(0.50, 0.53, 0.54)
    return {
        'hull': hs.paint('lcvp_hull', out, q, base='wood', rough=0.62, edge=0.7, streak=0.5, chalk=0.14,
                         wood=(0.28, 0.17, 0.09), ply=(2.44, 1.22), panels=0.7, salt=0.9, rust_spots=0.15),
        'well': hs.paint('lcvp_well', inn, q, base='wood', rough=0.6, edge=0.8, streak=0.5, traffic=0.25,
                         wood=(0.30, 0.19, 0.10), waterline=False, low=(-0.45, 0.25), rust_spots=0.4, mottle=0.18),
        'floor': hs.paint('lcvp_floor', hs.srgb(0.42, 0.44, 0.44), q, base='wood', rough=0.7, edge=1.0,
                          traffic=1.0, streak=0.0, wood=(0.22, 0.14, 0.08), waterline=False, low=(-0.5, -0.3)),
        'steel': hs.paint('lcvp_steel', out, q, base='steel', rough=0.5, edge=1.0, streak=0.8, rust_spots=0.7,
                          weeps=1.0, salt=0.9, panels=0.5),
        'ramp_in': hs.paint('lcvp_ramp_in', out, q, base='steel', rough=0.5, edge=1.0, traffic=0.9, streak=0.7,
                            waterline=False, rust_spots=0.8, weeps=1.0),
        'deck': hs.paint('lcvp_deck', hs.srgb(0.33, 0.36, 0.38), q, base='steel', rough=0.6, traffic=0.35,
                         waterline=False, rust_spots=0.4, low=(-0.1, 0.4),
                         edge=1.0),
        'rub': hs.wood_raw('lcvp_rubrail', (0.13, 0.10, 0.07), weathered=0.6, axis='Y'),
        'dark': hs.paint('lcvp_bilge', (0.02, 0.022, 0.022), q, base='wood', edge=0.0, streak=0.0, foul=False),
        'gun': hs.gunmetal('hs_gunmetal', q),
        'mount': hs.gunmetal('hs_parkerized', q, tone=(0.045, 0.045, 0.040), finish='park'),
        'rubber': hs.rubber(),
        'cable': hs.cable(),
        'brass': hs.paint('hs_brass', (0.35, 0.22, 0.08), q, base='steel', rough=0.3, edge=0.0, streak=0.0),
    }


def lcvp(name='lcvp', coll=None, lod='hero', number='PA26-21', well_water=0.08, ramp=0.0, crew_marks=True):
    """Build an LCVP.  ramp: initial ramp angle in degrees (0 = up, about -100 = down on the sand).
    well_water: depth (m) of sea water sloshing in the troop well (0 = dry)."""
    coll = coll or bpy.context.scene.collection
    info = dict(length=LCVP_L, beam=LCVP_B, draft=0.87, bow_local=(0.0, 5.6, 0.0), stern_local=(0.0, -5.5, 0.0),
                half_beam=1.65, prop_local=(0.0, -5.15, -0.70), freeboard=1.0, lod=lod)
    c = cc.new_root('lcvp', name, coll, info)
    M = lcvp_materials('hero' if lod == 'hero' else 'mid')
    hero = lod == 'hero'
    far = lod == 'far'
    nst = cc.seg(lod, 44, 22, 10)
    # ------------------------------------------------------------------ outer hull shell
    ys = [Y_STERN + (Y_BOW - Y_STERN) * (i / (nst - 1)) ** 1.0 for i in range(nst)]
    stations = cc.interp_stations(_LCVP_KEYS, ys)
    ns = 4 if not far else 2
    rings = [cc.ring_from_half(cc.section(n_side=ns, n_bot=3, **st), y) for y, st in stations]
    mb = cc.hs.MB()
    mb.loft(rings, 'hull', closed=False, caps=(True, False))
    # keel strip, chine strakes, skeg
    for y, st in stations[:-1]:
        pass
    mb.loft([[(-0.05, y, st['zk'] - 0.05), (0.05, y, st['zk'] - 0.05), (0.05, y, st['zk'] + 0.01),
              (-0.05, y, st['zk'] + 0.01)] for y, st in stations], 'hull', closed=True, caps=(True, True), flip=True)
    for sgn in (-1, 1):
        prof = []
        for y, st in stations:
            prof.append([(sgn * (st['hc'] + 0.0), y, st['zc'] + 0.03), (sgn * (st['hc'] + 0.045), y, st['zc'] + 0.0),
                         (sgn * (st['hc'] + 0.0), y, st['zc'] - 0.03)])
        mb.loft(prof, 'hull', closed=False, caps=(False, False), flip=sgn < 0)
    mb.box((0, -3.25, -0.97), (0.10, 3.5, 0.20), 'hull')                                   # skeg
    mb.box_pts((-0.05, -5.42, -1.0), (0.05, -3.0, -0.95), 'steel')                          # skeg shoe
    # ------------------------------------------------------------------ bow cheeks (either side of the ramp)
    for sgn in (-1, 1):
        x_in = sgn * 1.19
        ytop = Y_BOW
        st = _st(Y_BOW)
        front = [(x_in, Y_BOW, -0.34), (sgn * st['hc'], Y_BOW, st['zc']), (sgn * st['hg'], Y_BOW, st['zg']),
                 (x_in, Y_BOW, st['zg'])]
        mb.plate(front, 0.02, 'hull')
        mb.plate([(x_in, 4.72, FLOOR_Z), (x_in, Y_BOW, -0.34), (x_in, Y_BOW, 1.20), (x_in, 4.72, 1.12)], 0.025,
                 'well')
        mb.plate([(x_in, 4.72, 1.12), (x_in, Y_BOW, 1.20), (sgn * 1.60, Y_BOW, 1.20), (sgn * 1.62, 4.72, 1.12)],
                 0.025, 'deck')
        mb.plate([(x_in, 4.72, FLOOR_Z), (x_in, 4.72, 1.12), (sgn * 1.58, 4.72, 1.12), (sgn * 1.58, 4.72, FLOOR_Z)],
                 0.02, 'well')
        # bow post with the ramp-cable sheave, lifting eye
        px, py = sgn * 1.40, 5.33
        mb.cyl((px, py, 1.19), (px, py, 1.50), 0.035, 'steel', seg=10)
        mb.box((px, py, 1.52), (0.08, 0.10, 0.12), 'steel')
        cc.sheave(mb, (px - sgn * 0.0, py + 0.02, 1.53), (1, 0, 0), 0.05, 'mount', w=0.03)
        cc.pad_eye(mb, (sgn * 1.40, 5.0, 1.19), 'steel')
        cc.cleat(mb, (sgn * 1.52, 4.85, 1.19), 'steel', yaw=0.0)
    mb.box_pts((-1.19, 5.44, -0.40), (1.19, 5.56, -0.30), 'steel')                         # ramp sill
    # ------------------------------------------------------------------ troop well: inner walls, floor, frames
    wys = [WELL_Y0 + (WELL_Y1 - WELL_Y0) * i / 16 for i in range(17)]
    for sgn in (-1, 1):
        strip = []
        for y in wys:
            st = _st(y)
            xi = sgn * (_side_x(y, FLOOR_Z) - 0.035)
            xg = sgn * (st['hg'] - 0.04)
            strip.append([(xi, y, FLOOR_Z - 0.02), (xg, y, st['zg'] - 0.02)])
        mb.loft(strip, 'well', closed=False, flip=sgn < 0)
    # gunwale cap (full length) and outside rub rail
    gys = [Y_STERN + (Y_BOW - Y_STERN) * i / (nst - 1) for i in range(nst)]
    for sgn in (-1, 1):
        cap, rub = [], []
        for y in gys:
            st = _st(y)
            x0 = st['hg']
            cap.append([(sgn * (x0 - 0.09), y, st['zg'] - 0.02), (sgn * (x0 + 0.025), y, st['zg'] - 0.02),
                        (sgn * (x0 + 0.025), y, st['zg'] + 0.035), (sgn * (x0 - 0.09), y, st['zg'] + 0.035)])
            xr = _side_x(y, st['zg'] - 0.13)
            rub.append([(sgn * (xr - 0.005), y, st['zg'] - 0.19), (sgn * (xr + 0.055), y, st['zg'] - 0.17),
                        (sgn * (xr + 0.06), y, st['zg'] - 0.09), (sgn * (xr - 0.005), y, st['zg'] - 0.07)])
        mb.loft(cap, 'well', closed=True, caps=(True, True), flip=sgn > 0)
        mb.loft(rub, 'rub', closed=True, caps=(True, True), flip=sgn > 0)
    # through-bolts (carriage bolts) along the rub rail and the frames' heads - hero close-ups
    if hero:
        y = Y_STERN + 0.25
        while y < Y_BOW - 0.2:
            st = _st(y)
            for sgn in (-1, 1):
                xr = _side_x(y, st['zg'] - 0.13) + 0.062
                mb.cyl((sgn * (xr - 0.004), y, st['zg'] - 0.13), (sgn * (xr + 0.006), y, st['zg'] - 0.13), 0.011,
                       'steel', seg=8)
            y += 0.42
    # floor boards
    fx = _side_x(1.0, FLOOR_Z) - 0.04
    if hero:
        n_pl = 20
        w = (2 * fx) / n_pl
        for i in range(n_pl):
            x0 = -fx + i * w
            mb.box_pts((x0 + 0.006, WELL_Y0 + 0.02, FLOOR_Z - 0.03), (x0 + w - 0.006, 4.70, FLOOR_Z), 'floor')
        mb.box_pts((-fx, WELL_Y0, FLOOR_Z - 0.12), (fx, 4.72, FLOOR_Z - 0.10), 'dark')            # bilge
        for y in (0.2, 2.2):                                                                       # cross battens
            mb.box_pts((-fx, y, FLOOR_Z - 0.035), (fx, y + 0.06, FLOOR_Z - 0.028), 'floor')
    else:
        mb.box_pts((-fx, WELL_Y0, FLOOR_Z - 0.03), (fx, 4.72, FLOOR_Z), 'floor')
    # frames (ribs) and stringers
    if not far:
        step = 0.42
        y = WELL_Y0 + 0.30
        while y < 4.6:
            st = _st(y)
            for sgn in (-1, 1):
                a = (sgn * (_side_x(y, FLOOR_Z) - 0.065), y, FLOOR_Z)
                b = (sgn * (st['hg'] - 0.07), y, st['zg'] - 0.06)
                mb.beam(a, b, 0.055, 0.05, 'well', up=(0, 1, 0))
            # floor frame under the boards shows between them: skip
            y += step
        for zs in (0.02, 0.52):
            for sgn in (-1, 1):
                pts = []
                for yy in wys:
                    pts.append((sgn * (_side_x(yy, zs) - 0.11), yy, zs))
                mb.loft([[(p[0] - 0.015, p[1], p[2] - 0.035), (p[0] + 0.015, p[1], p[2] - 0.035),
                          (p[0] + 0.015, p[1], p[2] + 0.035), (p[0] - 0.015, p[1], p[2] + 0.035)] for p in pts],
                        'well', closed=True, caps=(True, True))
    # ------------------------------------------------------------------ engine compartment, bulkhead, aft cockpit
    hb = _side_x(-1.45, 0.0) - 0.05
    mb.box_pts((-hb, -1.50, FLOOR_Z), (hb, -1.44, ENG_DECK_Z), 'steel')                        # armoured bulkhead
    mb.box_pts((-hb, -1.52, ENG_DECK_Z - 0.02), (hb, -1.42, ENG_DECK_Z + 0.06), 'steel')         # coaming
    he = _side_x(-3.0, 0.5) - 0.04
    mb.box_pts((-he, -3.45, ENG_DECK_Z - 0.04), (he, -1.48, ENG_DECK_Z), 'deck')                # engine deck
    if not far:
        for (y0, y1) in ((-2.20, -1.62), (-3.05, -2.32)):                                       # hatch covers
            mb.box_pts((-0.55, y0, ENG_DECK_Z), (0.55, y1, ENG_DECK_Z + 0.04), 'deck')
            for hx in (-0.35, 0.35):
                mb.tube([(hx - 0.05, (y0 + y1) / 2, ENG_DECK_Z + 0.04), (hx - 0.05, (y0 + y1) / 2, ENG_DECK_Z + 0.07),
                         (hx + 0.05, (y0 + y1) / 2, ENG_DECK_Z + 0.07), (hx + 0.05, (y0 + y1) / 2, ENG_DECK_Z + 0.04)],
                        0.008, 'mount', seg=6)
        for vx in (-1.05, 1.05):
            cc.mushroom_vent(mb, (vx, -2.6, ENG_DECK_Z), 'steel', r=0.07, h=0.22)
    # aft cockpit: floor, forward wall, side decks, aft deck
    y0, y1, fz = COCKPIT
    hc_ = _side_x(-4.0, 0.5) - 0.05
    mb.box_pts((-hc_, y0, fz - 0.04), (hc_, y1, fz), 'deck')
    mb.box_pts((-hc_, y1 - 0.02, fz), (hc_, y1 + 0.03, ENG_DECK_Z), 'steel')
    st_a = _st(-5.0)
    mb.box_pts((-st_a['hg'] + 0.02, Y_STERN, AFT_DECK_Z - 0.04), (st_a['hg'] - 0.02, y0, AFT_DECK_Z), 'deck')
    mb.box_pts((-hc_, y0 - 0.02, fz), (hc_, y0 + 0.02, AFT_DECK_Z), 'steel')
    for sgn in (-1, 1):
        mb.box_pts((sgn * hc_, y0, AFT_DECK_Z - 0.04), (sgn * (st_a['hg'] - 0.02), y1, AFT_DECK_Z), 'deck')
        mb.box_pts((sgn * (hc_ - 0.02), y0, fz), (sgn * (hc_ + 0.02), y1, AFT_DECK_Z), 'well')
        # well walls of the engine room sides above the engine deck up to the gunwale
        mb.box_pts((sgn * (he - 0.02), -3.45, ENG_DECK_Z), (sgn * (he + 0.02), -1.48, 0.98), 'well')
    # armour: shield in front of the coxswain and wrap-around plates at the gunners' corners (1/4 in STS)
    sh_top = 1.48
    mb.box_pts((-0.55, y1 - 0.015, ENG_DECK_Z), (0.60, y1 + 0.0, sh_top), 'steel')
    if not far:
        mb.box_pts((-0.12, y1 - 0.02, 1.30), (0.30, y1 + 0.004, 1.34), 'dark')                 # vision slit
    for sgn in (-1, 1):
        gx, gy = sgn * 1.08, -4.20
        # wrap-around shield: forward and outboard of the gunner, open inboard / aft
        a0, a1 = (-40, 150) if sgn > 0 else (30, 220)
        ang = [math.radians(a0 + (a1 - a0) * k / 12) for k in range(13)]
        pts = [(gx + 0.46 * math.cos(a), gy + 0.46 * math.sin(a)) for a in ang]
        pts = [(min(max(px, -1.62), 1.62), py) for px, py in pts]
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            mb.plate([(ax, ay, AFT_DECK_Z - 0.02), (bx, by, AFT_DECK_Z - 0.02), (bx, by, 1.38), (ax, ay, 1.38)],
                     0.0128, 'steel')
        # pintle and the .30 cal
        Mg = Matrix.Translation((gx, gy, 1.36)) @ Matrix.Rotation(math.radians(-8 * sgn), 4, 'Z')
        mb.cyl((gx, gy, fz), (gx, gy, 1.06), 0.04, 'mount', seg=10)
        cc.m1919(mb, Mg, 'gun', 'mount', lod=lod)
    # coxswain's wheel, pedestal, throttle, compass
    if not far:
        wx, wy = 0.20, y1 - 0.30
        mb.box_pts((wx - 0.10, wy - 0.08, fz), (wx + 0.10, wy + 0.10, 0.95), 'deck')
        Mw = Matrix.Translation((wx, wy - 0.11, 1.08)) @ Matrix.Rotation(math.radians(70), 4, 'X')
        mb.torus((0, 0, 0), 0.22, 0.014, 'rubber', seg=24, seg2=6, M=Mw)
        for k in range(6):
            a = k * math.pi / 3
            mb.cyl((0, 0, 0), (0.22 * math.cos(a), 0.22 * math.sin(a), 0), 0.008, 'mount', seg=6, M=Mw)
        mb.cyl((0, 0, -0.02), (0, 0, 0.03), 0.04, 'mount', seg=10, M=Mw)
        mb.cyl((wx, wy, 0.95), (wx, wy - 0.11, 1.08), 0.025, 'mount', seg=8)
        mb.box_pts((wx + 0.18, wy - 0.05, 0.85), (wx + 0.30, wy + 0.08, 0.98), 'deck')           # throttle box
        for k in range(2):
            mb.cyl((wx + 0.21 + 0.06 * k, wy, 0.98), (wx + 0.21 + 0.06 * k, wy - 0.05, 1.18), 0.009, 'mount', seg=6)
            mb.sphere((wx + 0.21 + 0.06 * k, wy - 0.05, 1.19), 0.02, 'rubber', seg=8, rings=4)
        mb.cyl((-0.30, wy + 0.1, ENG_DECK_Z), (-0.30, wy + 0.1, 0.80), 0.05, 'deck', seg=10)    # compass binnacle
        mb.sphere((-0.30, wy + 0.1, 0.82), 0.075, 'brass', seg=12, rings=6, zmin=0.0)
    # ------------------------------------------------------------------ ramp winch and cables
    if not far:
        wz = ENG_DECK_Z + 0.30
        mb.box_pts((-0.40, -3.35, ENG_DECK_Z), (-0.32, -3.10, wz + 0.10), 'steel')
        mb.box_pts((0.32, -3.35, ENG_DECK_Z), (0.40, -3.10, wz + 0.10), 'steel')
        mb.cyl((-0.32, -3.22, wz), (0.32, -3.22, wz), 0.09, 'steel', seg=16)                    # drum
        mb.cyl((-0.33, -3.22, wz), (-0.30, -3.22, wz), 0.14, 'steel', seg=16)                   # flanges
        mb.cyl((0.30, -3.22, wz), (0.33, -3.22, wz), 0.14, 'steel', seg=16)
        mb.cyl((-0.52, -3.22, wz), (0.52, -3.22, wz), 0.02, 'mount', seg=8)                     # shaft
        for sgn in (-1, 1):                                                                      # crank handles
            mb.box((sgn * 0.55, -3.22, wz - 0.12), (0.02, 0.03, 0.26), 'mount')
            mb.cyl((sgn * 0.55, -3.22, wz - 0.24), (sgn * 0.70, -3.22, wz - 0.24), 0.015, 'rubber', seg=8)
        if hero:
            for k in range(14):                                                                  # wound cable turns
                x = -0.29 + k * 0.042
                mb.torus((0, 0, 0), 0.10, 0.008, 'cable', seg=16, seg2=4,
                         M=Matrix.Translation((x, -3.22, wz)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
        for sgn in (-1, 1):                                                                      # fairleads
            for fy in (-1.40, 1.6):
                cc.sheave(mb, (sgn * 1.47, fy, _st(fy)['zg'] + 0.09), (0, 0, 1), 0.04, 'mount', w=0.03)
    # lifting eyes aft, towing eye on the transom, exhaust
    for sgn in (-1, 1):
        cc.pad_eye(mb, (sgn * 1.2, -5.2, AFT_DECK_Z), 'steel')
        cc.cleat(mb, (sgn * 1.45, -5.0, AFT_DECK_Z), 'steel')
    mb.cyl((0.9, -5.50, 0.05), (0.9, -5.60, 0.05), 0.07, 'steel', seg=12)
    mb.cyl((0.9, -5.6, 0.05), (0.9, -5.62, 0.05), 0.085, 'dark', seg=12)
    cc.pad_eye(mb, (0, -5.50, 0.55), 'steel', normal=(0, -1, 0), r=0.05)
    # ------------------------------------------------------------------ propeller, shaft, rudder
    mb.cyl((0, -3.2, -0.86), (0, -5.10, -0.72), 0.035, 'mount', seg=10)
    mb.box_pts((-0.02, -5.62, -1.0), (0.02, -5.30, -0.25), 'steel')                          # rudder blade
    mb.cyl((0, -5.40, -0.25), (0, -5.40, AFT_DECK_Z), 0.03, 'steel', seg=8)                  # rudder stock
    hub = Vector((0, -5.12, -0.72))
    mb.cyl(hub + Vector((0, 0.08, 0)), hub - Vector((0, 0.08, 0)), 0.06, 'brass', seg=12)
    for k in range(3):
        a = k * 2 * math.pi / 3
        R = Matrix.Translation(hub) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Rotation(math.radians(25), 4, 'Z')
        mb.box((0.18, 0, 0), (0.30, 0.012, 0.16), 'brass', R)
    body = mb.build(name + '_hull', coll, M, smooth=40, bevel=0.006 if hero else 0.0)
    cc.attach(c, 'hull', body)
    # ------------------------------------------------------------------ ramp (own object on a hinge pivot)
    piv = hs.empty(name + '_ramp_pivot', coll, loc=HINGE, parent=c.root, size=0.3)
    c.pivots['ramp'] = piv
    c.info['ramp_len'] = RAMP_H
    rb = hs.MB()
    W, Hh = RAMP_W, RAMP_H
    rb.box_pts((-W / 2, 0.0, 0.02), (W / 2, 0.0095, Hh), 'steel')                             # outer plate (+Y)
    rb.cyl((-W / 2, 0.0, 0.0), (W / 2, 0.0, 0.0), 0.045, 'steel', seg=12)                     # hinge tube
    for k in range(5):                                                                        # hinge knuckles
        x = -W / 2 + 0.12 + k * (W - 0.24) / 4
        rb.cyl((x - 0.06, 0, 0), (x + 0.06, 0, 0), 0.062, 'steel', seg=12)
    rb.box_pts((-W / 2, -0.09, Hh - 0.05), (W / 2, 0.01, Hh), 'steel')                       # top lip
    for sgn in (-1, 1):
        rb.box_pts((sgn * W / 2 - (0.06 if sgn > 0 else 0), -0.10, 0.0), (sgn * W / 2 + (0.06 if sgn < 0 else 0), 0.0,
                   Hh), 'steel')                                                              # side channels
    if not far:
        for x in (-0.36, 0.36):                                                               # vertical stiffeners
            rb.box_pts((x - 0.04, -0.07, 0.05), (x + 0.04, 0.0, Hh - 0.05), 'ramp_in')
        for z in (0.40, 0.80, 1.20):
            rb.box_pts((-W / 2 + 0.06, -0.06, z - 0.03), (W / 2 - 0.06, 0.0, z + 0.03), 'ramp_in')
        if hero:                                                                              # footing cleats
            z = 0.12
            while z < Hh - 0.1:
                for x0, x1 in ((-W / 2 + 0.07, -0.40), (-0.32, 0.32), (0.40, W / 2 - 0.07)):
                    rb.box_pts((x0, -0.035, z - 0.012), (x1, 0.0, z + 0.012), 'ramp_in')
                z += 0.20
        for sgn in (-1, 1):                                                                   # cable eyes
            cc.pad_eye(rb, (sgn * (W / 2 - 0.12), -0.06, Hh - 0.08), 'steel', normal=(0, -1, 0), r=0.035)
            # securing chain hanging from the top corner (stowed)
            hs.chain(rb, (sgn * (W / 2 - 0.12), -0.10, Hh - 0.10), (sgn * (W / 2 - 0.10), -0.13, Hh - 0.55), 'mount',
                     link_len=0.055, wire_r=0.005, sag=0.0)
        if hero:                                                                              # rivets round the edge
            for k in range(13):
                x = -W / 2 + 0.06 + k * (W - 0.12) / 12
                for z in (0.06, Hh - 0.08):
                    rb.cyl((x, 0.009, z), (x, 0.016, z), 0.009, 'steel', seg=6)
            for k in range(8):
                z = 0.2 + k * (Hh - 0.4) / 7
                for x in (-W / 2 + 0.05, W / 2 - 0.05):
                    rb.cyl((x, 0.009, z), (x, 0.016, z), 0.009, 'steel', seg=6)
        # outer face: a raised bead along the top and three horizontal beads
        for z in (0.55, 1.05):
            rb.box_pts((-W / 2 + 0.05, 0.009, z - 0.015), (W / 2 - 0.05, 0.022, z + 0.015), 'steel')
    ramp_ob = rb.build(name + '_ramp', coll, M, smooth=40, bevel=0.004 if hero else 0.0)
    cc.attach(c, 'ramp', ramp_ob, parent=piv)
    # ------------------------------------------------------------------ cables from the bow sheaves to the ramp top
    if not far:
        cmat = M['cable']
        for sgn in (-1, 1):
            s0 = (sgn * 1.40, 5.35, 1.55)
            # fixed run: winch -> aft fairlead -> along the gunwale -> forward fairlead -> bow sheave
            run = [(sgn * 0.30, -3.22, ENG_DECK_Z + 0.39), (sgn * 1.47, -1.40, _st(-1.4)['zg'] + 0.13),
                   (sgn * 1.47, 1.6, _st(1.6)['zg'] + 0.13), (sgn * 1.38, 5.30, 1.58)]
            hs.wire_curve(f'{name}_cable_run_{"s" if sgn > 0 else "p"}', run, 0.006, coll, cmat).parent = c.root
            # free span: bow sheave -> ramp top eye; the end follows the ramp through a Hook
            # hooked points sit at the curve origin: the Hook moves them onto their targets
            cu = hs.wire_curve(f'{name}_cable_{"s" if sgn > 0 else "p"}', [s0, (0, 0, 0), (0, 0, 0)], 0.006, coll,
                               cmat)
            cu.parent = c.root
            eye = hs.empty(f'{name}_ramp_eye_{"s" if sgn > 0 else "p"}', coll,
                           loc=(sgn * (W / 2 - 0.12), -0.07, Hh - 0.04), parent=piv, size=0.05)
            shv = hs.empty(f'{name}_sheave_{"s" if sgn > 0 else "p"}', coll, loc=s0, parent=c.root, size=0.05)
            mid = hs.empty(f'{name}_cable_mid_{"s" if sgn > 0 else "p"}', coll, parent=c.root, size=0.05)
            con = mid.constraints.new('COPY_LOCATION'); con.target = eye
            con2 = mid.constraints.new('COPY_LOCATION'); con2.target = shv; con2.influence = 0.5
            for i, tgt in ((1, mid), (2, eye)):
                hk = cu.modifiers.new(f'hook{i}', 'HOOK')
                hk.object = tgt
                hk.vertex_indices_set([i])
            c.parts[f'cable_{sgn}'] = cu
    # ------------------------------------------------------------------ painted hull numbers
    if number and not far:
        smat = hs.stencil('hs_stencil_white')
        for sgn in (-1, 1):
            t = hs.text_mesh(number, 0.24, coll, smat, font='stencil',
                             name=f'{name}_num_{"s" if sgn > 0 else "p"}')
            yy, zz = 4.15, 0.62
            st = _st(yy)
            phi = math.atan2(st['hg'] - st['hc'], st['zg'] - st['zc'])
            n = Vector((sgn * math.cos(phi), 0, -math.sin(phi)))
            up = Vector((sgn * math.sin(phi), 0, math.cos(phi)))
            xdir = Vector((0, sgn, 0))
            R = Matrix((xdir, up, n)).transposed().to_4x4()
            R.translation = Vector((sgn * (_side_x(yy, zz) + 0.004), yy, zz))
            t.matrix_world = R
            cc.attach(c, f'num_{sgn}', t)
            t.matrix_parent_inverse = Matrix.Identity(4)
            t.matrix_basis = R
    # ------------------------------------------------------------------ water in the well
    if well_water > 0 and not far:
        wb = hs.MB()
        fxw = _side_x(1.0, FLOOR_Z) - 0.04
        n = 24 if hero else 6
        rings = []
        for i in range(n + 1):
            y = WELL_Y0 + 0.03 + (4.68 - WELL_Y0 - 0.03) * i / n
            rings.append([(-fxw + 0.01, y, FLOOR_Z + well_water), (fxw - 0.01, y, FLOOR_Z + well_water)])
        wb.loft(rings, 'w', closed=False)
        wob = wb.build(name + '_well_water', coll, {'w': hs.water_shallow()}, smooth=None)
        if hero:
            d = wob.modifiers.new('subd', 'SUBSURF'); d.levels = 1; d.render_levels = 3
            d.subdivision_type = 'SIMPLE'
            tx = bpy.data.textures.get('lcvp_slosh') or bpy.data.textures.new('lcvp_slosh', 'CLOUDS')
            tx.noise_scale = 0.6
            dm = wob.modifiers.new('slosh', 'DISPLACE'); dm.texture = tx; dm.strength = 0.035
            dm.texture_coords = 'OBJECT'
        cc.attach(c, 'well_water', wob)
    # ------------------------------------------------------------------ sea cutter proxy
    prox_rings = [cc.ring_from_half(cc.section(n_side=2, n_bot=2, **st), y) for y, st in
                  cc.interp_stations(_LCVP_KEYS, [Y_STERN + (Y_BOW - Y_STERN) * i / 10 for i in range(11)])]
    c.proxy = cc.proxy_from_rings(name + '_proxy', prox_rings, coll)
    c.proxy.parent = c.root
    for ob in c.objects:
        if ob.type in ('MESH', 'CURVE'):
            hs.init_state(ob, wl=0.0)
    ramp_ob['wl_offset'] = -HINGE[2]           # ramp-local z of the waterline when the ramp is up
    ramp_ob['wl'] = -HINGE[2]
    set_ramp(c, ramp)
    return c


# ---------------------------------------------------------------------------------------------------- ramp control
def _lean(angle_deg):
    """Closed ramps lean 4 deg aft against their stops; the lean fades out continuously over the first 8 deg of travel
    (round 2: was a 4 deg jump at -1 deg)."""
    return 4.0 * max(0.0, min(1.0, 1.0 + angle_deg / 8.0))


def set_ramp(c, angle_deg, frame=None):
    """Ramp angle about the hinge in degrees: 0 = closed (leaning 4 deg aft), negative = lowering forward;
    about -100 lies on a beach, -120 hangs into deeper water (or solve it: set_ramp_to_ground)."""
    piv = c.pivots.get('ramp')
    if piv is None:
        return
    piv.rotation_euler = (math.radians(angle_deg + _lean(angle_deg)), 0, 0)
    if frame is not None:
        piv.keyframe_insert('rotation_euler', index=0, frame=frame)


def ramp_tip(c, angle_deg):
    """World position of the ramp's free edge at angle_deg (uses the current root / pivot transforms)."""
    piv = c.pivots['ramp']
    bpy.context.view_layer.update()
    P = piv.parent.matrix_world if piv.parent else Matrix()
    M = P @ Matrix.Translation(piv.location) @ Matrix.Rotation(math.radians(angle_deg + _lean(angle_deg)), 4, 'X')
    return M @ Vector((0.0, 0.0, c.info.get('ramp_len', RAMP_H)))


def set_ramp_to_ground(c, ground=None, frame=None, limit=-135.0, clearance=0.02):
    """Solve the ramp angle so that its free edge rests on the ground under it (sand, or the sea bed when the boat is
    afloat - the ramp then hangs at `limit` if the bed is out of reach) and set / key it.  ground(x, y) -> z
    (default world.ground_z).  Returns the angle in degrees."""
    if ground is None:
        import world
        ground = lambda x, y: float(world.ground_z(x, y))
    lo, hi = limit, 0.0                  # tip above ground at hi (closed), below at lo (if reachable)
    t = ramp_tip(c, lo)
    if t.z - ground(t.x, t.y) > clearance:
        set_ramp(c, lo, frame)
        return lo
    for _ in range(24):
        mid = 0.5 * (lo + hi)
        t = ramp_tip(c, mid)
        if t.z - ground(t.x, t.y) > clearance:
            hi = mid
        else:
            lo = mid
    a = 0.5 * (lo + hi)
    set_ramp(c, a, frame)
    c.info['ramp_rest'] = a
    return a


def drop_ramp(c, f0, fall_frames=None, down=-102.0, bounce=6.0, fps=24):
    """Key the ramp release: brake off at f0, it falls under gravity (accelerating), hits the water / sand, bounces
    back up a few degrees and settles.  Keys are BEZIER with custom handles shaped like free fall.
    fall_frames default: ~0.95 s (a 1.6 m hinged plate falling from near-vertical through ~100 deg) = 23 at 24 fps;
    down: the resting angle (e.g. from set_ramp_to_ground)."""
    import ok
    piv = c.pivots['ramp']
    if fall_frames is None:
        L = c.info.get('ramp_len', RAMP_H)
        fall_frames = max(10, int(round(0.95 * math.sqrt(L / RAMP_H) * fps)))
    seq = [(f0, 0.0), (f0 + 2, -3.0), (f0 + fall_frames * 0.6, down * 0.45), (f0 + fall_frames, down),
           (f0 + fall_frames + 4, down + bounce), (f0 + fall_frames + 9, down - bounce * 0.15),
           (f0 + fall_frames + 14, down)]
    for f, a in seq:
        set_ramp(c, a, frame=f)
    for fc in ok.fcurves(piv):
        if fc.data_path == 'rotation_euler':
            kps = fc.keyframe_points
            for i, kp in enumerate(kps):
                kp.interpolation = 'BEZIER'
                kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
            # the impact key is a sharp corner (velocity reverses)
            if len(kps) >= 4:
                kps[3].handle_left_type = kps[3].handle_right_type = 'VECTOR'
            fc.update()


# ====================================================================================================== LCA
LCA_L, LCA_B = 12.65, 3.05
_LCA_KEYS = [
    (-6.30, dict(hg=1.40, zg=0.62, hc=1.36, zc=-0.40, zk=-0.70)),
    (-4.0, dict(hg=1.52, zg=0.62, hc=1.47, zc=-0.42, zk=-0.70)),
    (3.0, dict(hg=1.52, zg=0.66, hc=1.47, zc=-0.40, zk=-0.62)),
    (5.4, dict(hg=1.46, zg=0.72, hc=1.40, zc=-0.28, zk=-0.42)),
    (6.35, dict(hg=1.38, zg=0.78, hc=1.30, zc=-0.14, zk=-0.22)),
]


def lca(name='lca', coll=None, lod='mid', number='LCA 1377', ramp=0.0, canopy=True):
    """British Landing Craft Assault: low armoured boat; armoured side decks over the outer files, open centre, a
    small armoured coxswain's shelter forward starboard, armoured doors + ramp at the bow (forces.json craft[lca])."""
    coll = coll or bpy.context.scene.collection
    info = dict(length=LCA_L, beam=LCA_B, draft=0.70, bow_local=(0.0, 6.4, 0.0), stern_local=(0.0, -6.3, 0.0),
                half_beam=1.52, prop_local=(0.0, -6.0, -0.55), freeboard=0.62, lod=lod)
    c = cc.new_root('lca', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'
    M = {
        'hull': hs.paint('lca_hull', hs.RN_507C, q, base='steel', rough=0.55, edge=0.8, streak=0.7, chalk=0.12,
                         rgb2=hs.RN_507A, pattern=('rn', 0.35), weeps=0.9, panels=0.5, salt=0.9, rust_spots=0.5),
        'deck': hs.paint('lca_deck', hs.srgb(0.36, 0.38, 0.38), q, base='steel', traffic=0.8, edge=1.0),
        'inner': hs.paint('lca_inner', hs.srgb(0.55, 0.57, 0.56), q, base='steel', traffic=0.3, edge=0.8),
        'wood': hs.wood_raw('lca_bench', (0.20, 0.14, 0.08), axis='Y'),
        'rub': hs.wood_raw('lcvp_rubrail', (0.13, 0.10, 0.07), weathered=0.6, axis='Y'),
        'dark': hs.paint('lcvp_bilge', (0.02, 0.022, 0.022), q, base='wood', edge=0.0, streak=0.0, foul=False),
        'gun': hs.gunmetal('hs_gunmetal', q),
    }
    nst = cc.seg(lod, 48, 18, 8)
    ys = [-6.30 + 12.65 * i / (nst - 1) for i in range(nst)]
    stations = cc.interp_stations(_LCA_KEYS, ys)
    nsd = cc.seg(lod, 5, 3, 2)
    rings = [cc.ring_from_half(cc.section(n_side=nsd, n_bot=nsd, chine_r=0.06 if lod == 'hero' else 0.0, **st), y)
             for y, st in stations]
    mb = hs.MB()
    mb.loft(rings, 'hull', closed=False, caps=(True, False))
    st_b = _LCA_KEYS[-1][1]
    # square bow face with the ramp opening (round 3 integration fix: the face used to be one solid plate and the
    # bulkhead behind it had no door opening, so nobody could leave the boat): two cheeks and a sill below the hinge
    hw_open = 0.62
    for sgn in (-1, 1):
        mb.plate([(sgn * hw_open, 6.35, st_b['zg']), (sgn * hw_open, 6.35, st_b['zc']),
                  (sgn * st_b['hc'], 6.35, st_b['zc']), (sgn * st_b['hg'], 6.35, st_b['zg'])], 0.02, 'hull')
    mb.box_pts((-hw_open, 6.33, st_b['zc']), (hw_open, 6.37, -0.14), 'hull')                  # sill under the hinge
    # armoured side decks (cover the outer files) and the open centre well.  z_d was 0.66 (0.96 m over the floor):
    # the outer files, seated on benches 0.42 m high (motion boat_seated_idle), had their helmets through the plate.
    # 1.02 gives ~1.3 m of headroom; the armoured side walls rise from the gunwale to the deck (forces.json craft[lca]:
    # 'armoured sides, bulkheads and partial canopy').
    z_d = 1.02
    for sgn in (-1, 1):
        mb.box_pts((sgn * 0.62, -3.6, z_d), (sgn * 1.52, 5.2, z_d + 0.03), 'deck')
        mb.box_pts((sgn * 0.60, -3.6, z_d - 0.25), (sgn * 0.64, 5.2, z_d + 0.03), 'hull')     # inner coaming
        mb.box_pts((sgn * 1.47, -3.6, 0.55), (sgn * 1.53, 5.2, z_d + 0.03), 'hull')           # armoured side wall
        for y in (-3.6, 5.17):
            mb.box_pts((sgn * 0.62, y, 0.55), (sgn * 1.52, y + 0.03, z_d), 'hull')            # its end plates
        if canopy:                                                                            # hinged canopy plates
            mb.box_pts((sgn * 0.30, -3.0, z_d + 0.26), (sgn * 0.64, 4.6, z_d + 0.29), 'deck')
            for y in (-2.6, -0.6, 1.4, 3.4):
                mb.box_pts((sgn * 0.60, y, z_d), (sgn * 0.64, y + 0.05, z_d + 0.29), 'hull')
    mb.box_pts((-0.6, -3.6, -0.30), (0.6, 5.2, -0.27), 'inner')                                # centre well floor
    if lod != 'far':
        for sgn in (-1, 0, 1):                                                                # benches
            x = sgn * 0.9
            # seat 0.42 m above the floor (forces.md / motion boat_seated_idle), on three legs
            mb.box_pts((x - 0.15 if sgn else -0.12, -3.3, 0.07), (x + 0.15 if sgn else 0.12, 4.8, 0.12), 'wood')
            for yl in (-3.1, 0.75, 4.6):
                mb.box_pts((x - 0.03, yl, -0.27), (x + 0.03, yl + 0.06, 0.07), 'wood')
    # forward armoured bulkhead with the door opening (doors: own objects on pivots, set_doors), coxswain's shelter
    # forward starboard
    DOOR_W, DOOR_TOP, BH_TOP = 0.57, z_d + 0.16, z_d + 0.23
    for sgn in (-1, 1):
        mb.box_pts((sgn * DOOR_W, 5.2, -0.30), (sgn * 1.45, 5.26, BH_TOP), 'hull')
    mb.box_pts((-DOOR_W, 5.2, DOOR_TOP), (DOOR_W, 5.26, BH_TOP), 'hull')                     # lintel
    mb.box_pts((-DOOR_W, 5.2, -0.30), (DOOR_W, 5.26, -0.26), 'hull')                          # threshold
    mb.box_pts((0.85, 4.3, z_d), (1.45, 5.2, z_d + 0.62), 'hull')                              # coxswain's shelter
    mb.box_pts((0.88, 5.14, z_d + 0.46), (1.42, 5.22, z_d + 0.50), 'dark')                     # vision slit
    mb.box_pts((-1.45, 4.5, z_d), (-0.9, 5.2, z_d + 0.39), 'hull')                             # Bren position (port)
    mb.cyl((-1.18, 5.0, z_d + 0.39), (-1.18, 5.75, z_d + 0.46), 0.018, 'gun', seg=8)
    # aft: engine room deck, stern sheets, rudder
    mb.box_pts((-1.42, -6.25, 0.55), (1.42, -3.6, 0.60), 'deck')
    mb.box_pts((-1.4, -3.65, -0.30), (1.4, -3.6, 0.62), 'hull')
    mb.box_pts((-0.02, -6.55, -0.75), (0.02, -6.25, -0.15), 'hull')
    for sgn in (-1, 1):
        cc.cleat(mb, (sgn * 1.25, -5.8, 0.60), 'deck')
        cc.cleat(mb, (sgn * 1.25, 5.8, 0.72), 'deck')
    if lod != 'far':
        # rubbing strakes (wood), engine-room hatches, towing eye, lifting slings' eyes (the LCA was hoisted in davits)
        for sgn in (-1, 1):
            pts = []
            for y, st in cc.interp_stations(_LCA_KEYS, [-6.2 + 12.4 * k / 16 for k in range(17)]):
                pts.append((sgn * (st['hg'] + 0.025), y, st['zg'] - 0.10))
            mb.tube(pts, 0.035, 'wood', seg=6)
            for y in (-4.6, 4.4):
                cc.pad_eye(mb, (sgn * 1.2, y, z_d + 0.03), 'deck', r=0.05)
        for k in range(2):
            mb.box_pts((-1.1 + k * 1.2, -5.6, 0.60), (-0.1 + k * 1.2, -4.0, 0.63), 'deck')
    if lod == 'hero':
        # bolted armour: bolt rows along the side-deck plates, the bulkhead and the coxswain's shelter; armour plate
        # seams; door handles and hinges; canopy hinges; Bren on its pintle; hull plate weld seams
        for sgn in (-1, 1):
            y = -3.5
            while y < 5.15:
                mb.cyl((sgn * 1.40, y, z_d + 0.03), (sgn * 1.40, y, z_d + 0.042), 0.012, 'deck', seg=6)
                mb.cyl((sgn * 0.70, y, z_d + 0.03), (sgn * 0.70, y, z_d + 0.042), 0.012, 'deck', seg=6)
                y += 0.30
            for y in (-1.6, 0.6, 2.8):
                mb.box_pts((sgn * 0.64, y, z_d + 0.03), (sgn * 1.52, y + 0.012, z_d + 0.036), 'dark')   # seams
            if canopy:
                for y in (-2.6, -0.6, 1.4, 3.4):
                    mb.cyl((sgn * 0.62, y - 0.12, z_d + 0.29), (sgn * 0.62, y + 0.12, z_d + 0.29), 0.018, 'hull',
                           seg=8)
            for y in [-5.8 + k * 1.15 for k in range(11)]:
                st = cc.interp_stations(_LCA_KEYS, [y])[0][1]
                mb.tube([(sgn * (st['hg'] + 0.004), y, st['zg'] - 0.15), (sgn * (st['hc'] + 0.004), y, st['zc'] + 0.05)],
                        0.006, 'hull', seg=5)
        for x in (-1.35, -0.9, -0.45, 0.45, 0.9, 1.35):
            for z in (-0.2, 0.3, 0.9):
                mb.cyl((x, 5.26, z), (x, 5.275, z), 0.014, 'hull', seg=6)
        for xx in (-0.57, 0.57):                                                                 # door hinges
            for z in (-0.1, 0.75):
                mb.cyl((xx, 5.25, z), (xx, 5.25, z + 0.12), 0.022, 'deck', seg=8)
        for (x, y) in ((0.88, 4.35), (1.42, 4.35), (0.88, 5.15), (1.42, 5.15)):
            mb.cyl((x, y, z_d + 0.62), (x, y, z_d + 0.63), 0.015, 'hull', seg=6)
        mb.box_pts((-1.25, 5.0, z_d + 0.39), (-1.11, 5.12, z_d + 0.47), 'gun')                     # Bren receiver
        mb.box_pts((-1.21, 4.95, z_d + 0.47), (-1.15, 5.10, z_d + 0.59), 'gun')                    # curved magazine
    body = mb.build(name + '_hull', coll, M, smooth=40, bevel=0.005 if lod == 'hero' else 0.0)
    cc.attach(c, 'hull', body)
    # the two armoured door leaves, hinged on the outer jambs, opening forward into the bow (set_doors(c, 0..1))
    for side, sgn in (('door_p', -1), ('door_s', 1)):
        dp = hs.empty(f'{name}_{side}_pivot', coll, loc=(sgn * DOOR_W, 5.27, 0.0), parent=c.root, size=0.2)
        c.pivots[side] = dp
        db = hs.MB()
        db.box_pts((-sgn * 0.005, 0.0, -0.29), (-sgn * (DOOR_W - 0.015), 0.025, DOOR_TOP - 0.02), 'deck')
        if lod == 'hero':
            for z in (0.15, 0.62):                                                                # stiffeners
                db.box_pts((-sgn * 0.05, -0.035, z), (-sgn * (DOOR_W - 0.06), 0.0, z + 0.05), 'deck')
            db.tube([(-sgn * 0.45, -0.005, 0.35), (-sgn * 0.45, -0.05, 0.35), (-sgn * 0.45, -0.05, 0.55),
                     (-sgn * 0.45, -0.005, 0.55)], 0.01, 'gun', seg=6)                           # handle
        cc.attach(c, side, db.build(f'{name}_{side}', coll, M, smooth=40), parent=dp)
    c.info['door_w'] = 2 * DOOR_W
    # ramp (narrow, in front of the doors)
    piv = hs.empty(name + '_ramp_pivot', coll, loc=(0, 6.36, -0.12), parent=c.root, size=0.3)
    c.pivots['ramp'] = piv
    rb = hs.MB()
    rb.box_pts((-0.75, 0.0, 0.0), (0.75, 0.01, 1.05), 'hull')
    rb.cyl((-0.75, 0, 0), (0.75, 0, 0), 0.04, 'hull', seg=10)
    for z in (0.3, 0.6, 0.9):
        rb.box_pts((-0.72, -0.04, z - 0.02), (0.72, 0.0, z + 0.02), 'deck')
    cc.attach(c, 'ramp', rb.build(name + '_ramp', coll, M, smooth=40), parent=piv)
    c.info['ramp_len'] = 1.05
    if number and lod != 'far':
        smat = hs.stencil('hs_stencil_black', (0.02, 0.02, 0.02), worn=0.3)
        for sgn in (-1, 1):
            t = hs.text_mesh(number, 0.20, coll, smat, font='stencil', name=f'{name}_num_{sgn}')
            R = Matrix(((0, sgn, 0), (0, 0, 1), (sgn, 0, 0))).transposed().to_4x4()
            R = Matrix((Vector((0, sgn, 0)), Vector((0, 0, 1)), Vector((sgn, 0, 0)))).transposed().to_4x4()
            R.translation = Vector((sgn * 1.53, 4.0, 0.25))
            cc.attach(c, f'num_{sgn}', t)
            t.matrix_basis = R
    prox_rings = [cc.ring_from_half(cc.section(n_side=2, n_bot=2, **st), y) for y, st in
                  cc.interp_stations(_LCA_KEYS, [-6.3 + 12.65 * i / 10 for i in range(11)])]
    c.proxy = cc.proxy_from_rings(name + '_proxy', prox_rings, coll)
    c.proxy.parent = c.root
    for ob in c.objects:
        if ob.type in ('MESH', 'CURVE'):
            hs.init_state(ob, wl=0.0)
    set_ramp(c, ramp)
    set_doors(c, 0.0)
    return c


def set_doors(c, v, frame=None):
    """LCA bow doors: 0 shut, 1 open (each leaf swung ~100 deg forward against the bow cheeks); keyed with frame."""
    for side, sgn in (('door_p', -1), ('door_s', 1)):
        dp = c.pivots.get(side)
        if dp is None:
            continue
        dp.rotation_euler = (0.0, 0.0, -sgn * math.radians(100.0) * max(0.0, min(1.0, v)))
        if frame is not None:
            dp.keyframe_insert('rotation_euler', index=2, frame=frame)


def open_doors(c, f0, frames=10):
    """Key the doors swinging open over `frames` from f0 (they are thrown open just before the ramp falls)."""
    set_doors(c, 0.0, frame=f0)
    set_doors(c, 0.85, frame=f0 + frames * 0.7)
    set_doors(c, 1.0, frame=f0 + frames)


# ====================================================================================================== LCM(3)
LCM_L, LCM_B = 15.24, 4.30
_LCM_KEYS = [
    (-7.62, dict(hg=2.05, zg=1.15, hc=1.98, zc=-0.85, zk=-1.10)),
    (-5.5, dict(hg=2.15, zg=1.15, hc=2.08, zc=-0.92, zk=-1.12)),
    (4.8, dict(hg=2.15, zg=1.15, hc=2.08, zc=-0.80, zk=-0.95)),
    (6.9, dict(hg=2.12, zg=1.25, hc=2.04, zc=-0.40, zk=-0.48)),
    (7.62, dict(hg=2.08, zg=1.30, hc=2.00, zc=-0.25, zk=-0.30)),
]


def lcm3(name='lcm3', coll=None, lod='mid', number='LCM 3-52', ramp=0.0, load='gap', well_water=0.10):
    """LCM(3), 50 ft x 14 ft 1 in steel well-deck boat (forces.json craft[lcm3]): full-width bow ramp on a keyed
    hinge, open well, raised coxswain's station aft behind light armour, 2 x .50 cal, twin screws.  load='gap':
    the Gap Assault Teams' cargo (forces.json: 'heavily laden with explosive packs and rubber boats') - stacked
    satchel-charge boxes, a deflated rubber boat, Bangalore bundles; 'none': empty well.
    Mid quality throughout, hero adds frames, bolts and finer hull sections."""
    coll = coll or bpy.context.scene.collection
    info = dict(length=LCM_L, beam=LCM_B, draft=1.10, bow_local=(0.0, 7.7, 0.0), stern_local=(0.0, -7.6, 0.0),
                half_beam=2.15, prop_local=(0.0, -7.3, -0.8), freeboard=1.15, lod=lod)
    c = cc.new_root('lcm3', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'
    hero, far = lod == 'hero', lod == 'far'
    out = hs.srgb(0.36, 0.40, 0.43)
    M = {
        'hull': hs.paint('lcm_hull', out, q, base='steel', rough=0.6, edge=0.8, streak=0.7, chalk=0.12, rust_spots=0.6,
                         weeps=0.9, panels=0.6, salt=0.9),
        'well': hs.paint('lcm_well', hs.srgb(0.46, 0.49, 0.50), q, base='steel', rough=0.6, edge=0.9, traffic=0.6,
                         streak=0.6, waterline=False, low=(-0.6, 0.2), rust_spots=0.7, weeps=0.8),
        'deck': hs.paint('lcm_deck', hs.srgb(0.33, 0.36, 0.38), q, base='steel', rough=0.65, traffic=0.8,
                         waterline=False, rust_spots=0.6, edge=1.0),
        'gun': hs.gunmetal('hs_gunmetal', q),
        'dark': hs.paint('lcvp_bilge', (0.02, 0.022, 0.022), q, base='wood', edge=0.0, streak=0.0, foul=False),
        'canvas': hs.canvas('lcm_cargo_canvas', hs.srgb(0.30, 0.29, 0.21)),
        'rubber': hs.rubber('hs_rubber_boat', (0.03, 0.03, 0.028), dusty=0.4),
        'wood': hs.wood_raw('lcm_box_wood', (0.24, 0.18, 0.11), weathered=0.4, axis='X'),
        'water': hs.water_shallow(),
    }
    nst = cc.seg(lod, 40, 20, 8)
    ys = [-7.62 + LCM_L * i / (nst - 1) for i in range(nst)]
    stations = cc.interp_stations(_LCM_KEYS, ys)
    ns = cc.seg(lod, 4, 3, 2)
    rings = [cc.ring_from_half(cc.section(n_side=ns, n_bot=ns, chine_r=0.08 if not far else 0.0, **st), y)
             for y, st in stations]
    mb = hs.MB()
    mb.loft(rings, 'hull', closed=False, caps=(True, False))
    FLOOR = -0.70
    wx = 1.78
    # well: side walls, floor; wing-deck tops; bow ends either side of the ramp
    for sgn in (-1, 1):
        mb.box_pts((sgn * wx, -3.2, FLOOR), (sgn * (wx + 0.03), 7.5, 1.12), 'well')
        mb.box_pts((sgn * wx, -3.2, 1.12), (sgn * 2.16, 7.55, 1.16), 'deck')
        if not far:
            n = int((7.4 + 3.1) / 0.6)
            for k in range(n):                                                                 # well frames
                y = -3.1 + k * 0.6
                mb.box_pts((sgn * (wx - 0.07), y, FLOOR), (sgn * wx, y + 0.06, 1.10), 'well')
            mb.box_pts((sgn * (wx - 0.05), -3.2, 0.55), (sgn * wx, 7.5, 0.62), 'well')          # stringer
    mb.box_pts((-wx, -3.2, FLOOR - 0.03), (wx, 7.45, FLOOR), 'well')                             # well floor
    if hero:
        for k in range(28):                                                                      # floor treads
            y = -3.0 + k * 0.36
            mb.box_pts((-wx + 0.05, y, FLOOR), (wx - 0.05, y + 0.04, FLOOR + 0.012), 'well')
    # aft: engine deck, raised coxswain's station with armour, two .50 cal on ring mounts, towing bitts
    mb.box_pts((-2.1, -7.55, 1.10), (2.1, -3.2, 1.15), 'deck')
    mb.box_pts((-2.1, -3.25, FLOOR), (2.1, -3.2, 1.15), 'well')                                  # aft bulkhead
    mb.box_pts((0.5, -6.6, 1.15), (2.05, -4.6, 1.95), 'hull')                                   # coxswain armour box
    mb.box_pts((0.55, -4.65, 1.95), (2.0, -4.6, 2.25), 'hull')                                   # armour visor
    if not far:
        mb.box_pts((0.7, -4.64, 2.00), (1.9, -4.62, 2.06), 'dark')                              # vision slit
        for x in (-1.6, -0.6):
            cc.ring_mount(mb, (x, -5.8, 1.15), 'gun', r=0.42)
            Mg = Matrix.Translation((x, -5.8, 1.70)) @ Matrix.Rotation(math.radians(8), 4, 'Z')
            mb.box((0, -0.15, 0), (0.12, 0.55, 0.16), 'gun', Mg)                                # M2 receiver
            mb.cyl((0, 0.1, 0.02), (0, 1.25, 0.02), 0.028, 'gun', seg=10, M=Mg)
            mb.cyl((0, 0.1, 0.02), (0, 0.35, 0.02), 0.045, 'gun', seg=10, M=Mg)
            mb.cyl((0, -0.1, -0.1), (0, -0.1, -0.55), 0.03, 'gun', seg=8, M=Mg)                  # pintle
            mb.box((-0.17, -0.1, -0.05), (0.12, 0.28, 0.20), 'hull', Mg)                         # ammo can
        cc.bitt(mb, (0, -7.2, 1.15), 'gun')
        for sgn in (-1, 1):
            cc.cleat(mb, (sgn * 1.95, 7.2, 1.16), 'gun')
            cc.cleat(mb, (sgn * 1.95, -7.1, 1.15), 'gun')
    mb.box_pts((-0.03, -8.0, -1.1), (0.03, -7.5, -0.4), 'hull')                                  # rudder
    if hero:
        # bolted rub strake, through-hull fittings, hull plate seams (weld beads) every ~1.8 m
        for sgn in (-1, 1):
            for y in [-7.3 + k * 0.45 for k in range(33)]:
                mb.cyl((sgn * 2.15, y, 0.95), (sgn * 2.17, y, 0.95), 0.012, 'gun', seg=6)
            for y in [-6.0 + k * 1.83 for k in range(8)]:
                st = cc.interp_stations(_LCM_KEYS, [y])[0][1]
                mb.tube([(sgn * (st['hg'] + 0.006), y, st['zg'] - 0.02), (sgn * (st['hc'] + 0.006), y, st['zc'] + 0.05)],
                        0.008, 'hull', seg=5)
    body = mb.build(name + '_hull', coll, M, smooth=40, bevel=0.006 if hero else 0.0)
    cc.attach(c, 'hull', body)
    # ramp on its hinge
    piv = hs.empty(name + '_ramp_pivot', coll, loc=(0, 7.55, FLOOR + 0.05), parent=c.root, size=0.4)
    c.pivots['ramp'] = piv
    RH = 1.95
    c.info['ramp_len'] = RH
    rb = hs.MB()
    rw = 2 * wx - 0.04
    rb.box_pts((-rw / 2, 0.0, 0.0), (rw / 2, 0.012, RH), 'hull')
    rb.cyl((-rw / 2, 0.0, 0.0), (rw / 2, 0.0, 0.0), 0.06, 'hull', seg=12)
    if not far:
        for x in (-1.1, -0.35, 0.35, 1.1):
            rb.box_pts((x - 0.05, -0.12, 0.05), (x + 0.05, 0.0, RH - 0.05), 'well')
        for z in (0.5, 1.0, 1.5):
            rb.box_pts((-rw / 2 + 0.06, -0.08, z - 0.03), (rw / 2 - 0.06, 0.0, z + 0.03), 'well')
    if hero:
        z = 0.15
        while z < RH - 0.1:
            rb.box_pts((-rw / 2 + 0.08, -0.03, z - 0.012), (rw / 2 - 0.08, 0.0, z + 0.012), 'well')
            z += 0.22
    cc.attach(c, 'ramp', rb.build(name + '_ramp', coll, M, smooth=35), parent=piv)
    # gap-team load: explosive packs (canvas satchels / wooden boxes), a deflated rubber boat, Bangalore bundles
    if load == 'gap' and not far:
        lb = hs.MB()
        import random as _r
        rs = _r.Random(52)
        for k in range(26):
            x = rs.uniform(-1.5, 1.5); y = rs.uniform(-2.8, 3.5); zz = FLOOR + 0.12 + (k // 13) * 0.24
            yaw = rs.uniform(-0.4, 0.4)
            key = 'canvas' if rs.random() < 0.6 else 'wood'
            lb.box((0, 0, 0), (rs.uniform(0.35, 0.5), rs.uniform(0.25, 0.35), 0.22), key,
                   Matrix.Translation((x, y, zz)) @ Matrix.Rotation(yaw, 4, 'Z'))
        lb.box((0.0, 5.3, FLOOR + 0.25), (2.4, 2.6, 0.45), 'rubber',
               Matrix.Rotation(0.05, 4, 'Z'))                                                     # rubber boat (folded)
        for k in range(8):                                                                       # Bangalore tubes
            x = -1.6 + (k % 4) * 0.06; zz = FLOOR + 0.06 + (k // 4) * 0.06
            lb.cyl((x, -2.9, zz), (x, 3.0, zz), 0.027, 'hull', seg=8)
        cc.attach(c, 'load', lb.build(name + '_load', coll, M, smooth=30))
    if well_water > 0 and not far:
        wm_ = hs.MB()
        wm_.box_pts((-wx + 0.01, -3.18, FLOOR), (wx - 0.01, 7.4, FLOOR + well_water), 'water')
        cc.attach(c, 'well_water', wm_.build(name + '_well_water', coll, M, smooth=None))
    c.proxy = cc.proxy_from_rings(name + '_proxy', rings, coll)
    c.proxy.parent = c.root
    for o in c.objects:
        if o.type == 'MESH':
            hs.init_state(o, wl=0.0, dirt=0.3)
    if number and not far:
        sm = hs.stencil('hs_stencil_white_hull', hs.srgb(0.78, 0.78, 0.76), worn=0.3)
        for i, sgn in enumerate((1, -1)):
            t = hs.text_mesh(number, 0.32, coll, sm, font='stencil', name=f'{name}_no_{i}')
            R = Matrix((Vector((0, sgn, 0)), Vector((0, 0, 1)), Vector((sgn, 0, 0)))).transposed().to_4x4()
            st = cc.interp_stations(_LCM_KEYS, [3.0])[0][1]
            R.translation = Vector((sgn * (st['hg'] - 0.03 * 0 + 0.012), 3.0, 0.55))
            cc.attach(c, f'no_{i}', t)
            t.matrix_basis = R
    set_ramp(c, ramp)
    return c
