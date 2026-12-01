"""craft_ships.py - LCT Mk 5 (with tanks aboard), LCI(L), Gleaves-class destroyer, USS Texas, attack transports.
API and README in craft.py.  Root at the design waterline, midships; +Y bow.

Sources (research/forces.json craft[] / ships[], forces.md sections 1 and 3):
  LCT Mk 5  117 ft 6 in x 32 ft (35.8 x 9.75 m); open tank deck forward of a small stern superstructure, wheelhouse /
            conn to starboard aft, crew deckhouse aft; full-width bow ramp; 2 x 20 mm; 4-5 Shermans; draft ~3 ft 6 in -
            4 ft 2 in; dark grey / blue-grey; many flew a small barrage balloon.
  LCI(L)    158 ft 6 in x 23 ft 3 in (48.3 x 7.1 m); ship-shaped hull; two narrow gangway ramps lowered either side of
            the bow from booms; rectangular conning tower (most Omaha hulls, below LCI(L)-351); 4-5 x 20 mm in tubs;
            kedge anchor astern; grey; large numbers on the bow and the tower.  Draft 5 ft 4 in aft / 2 ft 8 in fwd.
  Gleaves   348 ft 3 in x 36 ft 1 in (106.2 x 11.0 m); 4 x 5 in/38 single enclosed mounts, two forward and two aft;
            two funnels; Measure 22 default (Measure 21 alternative) - paint not established per ship (low).
  Texas     BB-35, 573 ft x 106 ft (174.7 x 32.4 m); single funnel between two tripod masts with a heavy fire-control
            top; five twin 14 in turrets (No. 3 aft of the funnel); casemate guns low on the hull; anti-torpedo
            bulges; boat cranes either side of the funnel; Measure 22 (Navy Blue 5-N to the lowest point of the
            main-deck sheer, Haze Gray 5-H above, Deck Blue 20-B decks) - medium confidence.
  APA       C2/C3 cargo-liner hulls ~149-150 m x 21.2 m: high freeboard, one funnel, davits in two or three tiers along
            both sides carrying LCVPs, kingposts and booms; Measure 22 or overall Ocean Gray (not established).
Interpolated: all hull lines (parametric: parallel midbody, power-law entrance / run, round bilge, flare, raked stem),
superstructure block sizes and positions, AA fit, radar, mast geometry - matched to the silhouettes described above.
"""
import math, os, sys
import bpy
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs
import craft_common as cc


def _ss(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# ====================================================================================================== ship hulls
class Hull:
    """Parametric ship hull.  deck(u) -> deck height (m above the waterline), u = 0 stern .. 1 bow."""

    def __init__(self, L, B, T, deck, mid=(0.25, 0.62), bow_pow=1.8, stern_w=0.55, bilge=0.35, flare=0.10,
                 rake=0.12, forefoot=0.10, bottom_narrow=0.5, n=48, n_side=5, n_bot=3, bulge=0.0, tumble=0.0,
                 stern_lift=0.25):
        self.L, self.B, self.T = L, B, T
        self.deck = deck
        self.mid = mid
        self.bow_pow, self.stern_w, self.bilge, self.flare, self.rake = bow_pow, stern_w, bilge, flare, rake
        self.forefoot, self.bottom_narrow, self.bulge, self.tumble, self.stern_lift = forefoot, bottom_narrow, bulge, \
            tumble, stern_lift
        self.n, self.n_side, self.n_bot = n, n_side, n_bot
        # the raked stem leans forward by rake * T * 3 at the deck: keep that INSIDE the length overall (round 2 -
        # the destroyer / LCI hulls came out 6 / 5 m too long), so the stations span L minus the rake
        self.shift = rake * T * 3
        self.Ls = L - self.shift

    def hb(self, u, at_deck=True):
        B2 = self.B / 2
        u0, u1 = self.mid
        if u > u1:
            t = (u - u1) / (1 - u1)
            f = 1 - t ** self.bow_pow
            if not at_deck:
                f = max(0.0, 1 - t ** (self.bow_pow * (1 - self.bottom_narrow * 0.5)) * (1 + self.bottom_narrow * t))
            elif self.flare:
                f = min(1.0, f + self.flare * math.sin(math.pi * t) * (1 - t))
            return max(0.004, B2 * f)
        if u < u0:
            t = (u0 - u) / u0
            f = self.stern_w + (1 - self.stern_w) * (1 - t ** 2)
            if not at_deck:
                f *= (1 - 0.35 * t)
            return B2 * f
        return B2

    def keel(self, u):
        T = self.T
        z = -T
        z += (T * (1 - self.forefoot)) * _ss(0.86, 1.0, u) ** 1.5          # forefoot rising to the stem
        z += T * self.stern_lift * _ss(0.12, 0.0, u)                       # run / counter
        return z

    def us(self):
        return [i / (self.n - 1) for i in range(self.n)]

    def y(self, u):
        return -self.L / 2 + self.Ls * u

    def rings(self, top=None):
        R = []
        for u in self.us():
            y = self.y(u)
            zg = self.deck(u) if top is None else min(self.deck(u), top)
            zk = self.keel(u)
            hg = self.hb(u, True)
            hc = self.hb(u, False)
            br = min(self.bilge, max(0.02, hc * 0.7), max(0.02, (zg - zk) * 0.45))
            half = cc.section(hg, zg, hc, zk + 0.02 * self.B, zk, n_side=self.n_side, n_bot=self.n_bot, chine_r=br,
                              bulge=self.bulge * (1 if 0.15 < u < 0.85 else 0), tumble=self.tumble)
            ring = []
            for x, z in cc.ring_from_half(half, y) if False else [(x, z) for x, z in half]:
                ring.append((x, z))
            full = cc.ring_from_half(half, y)
            # raked / flared bow: shift the upper part of the bow stations forward
            w = _ss(0.80, 1.0, u)
            out = []
            for x, yy, z in full:
                k = (z - zk) / max(0.01, (zg - zk))
                out.append((x, yy + self.rake * self.T * 3 * w * k, z))
            R.append(out)
        return R

    def deck_rings(self):
        R = []
        for u in self.us():
            y = self.y(u)
            zg = self.deck(u)
            hg = self.hb(u, True)
            w = _ss(0.80, 1.0, u)
            yy = y + self.rake * self.T * 3 * w
            R.append([(hg, yy, zg), (-hg, yy, zg)])
        return R

    def build(self, mb, key_hull, key_deck, deck=True):
        R = self.rings()
        mb.loft(R, key_hull, closed=False, caps=(True, False))
        if deck:
            mb.loft(self.deck_rings(), key_deck, closed=False)
        return R

    def x_at(self, y, z=None):
        u = (y + self.L / 2) / self.Ls
        return self.hb(max(0, min(1, u)), True)

    def deck_at(self, y):
        u = (y + self.L / 2) / self.Ls
        return self.deck(max(0.0, min(1.0, u)))


def _measure22_mats(q, name, hull_line, measure='22', deck_rgb=None):
    """Measure 22: Navy Blue 5-N hull up to hull_line (local z), Haze Gray 5-H above; Measure 21: Navy Blue overall."""
    if measure == '21':
        hull = hs.paint(f'{name}_m21_hull', hs.NAVY_BLUE_5N, q, base='steel', rough=0.6, edge=0.4, streak=0.8,
                        chalk=0.1, rust_spots=0.3, mottle=0.12)
        sup = hs.paint(f'{name}_m21_super', hs.NAVY_BLUE_5N, q, base='steel', rough=0.6, edge=0.4, streak=0.6,
                       foul=False, salt=0.0, rust_spots=0.2)
    else:
        hull = hs.paint(f'{name}_m22_hull', hs.HAZE_GRAY_5H, q, base='steel', rough=0.6, edge=0.4, streak=0.8,
                        chalk=0.12, rgb2=hs.NAVY_BLUE_5N, pattern=('measure22', hull_line), rust_spots=0.3, mottle=0.12)
        sup = hs.paint(f'{name}_m22_super', hs.HAZE_GRAY_5H, q, base='steel', rough=0.6, edge=0.5, streak=0.6,
                       foul=False, salt=0.0, rust_spots=0.2, mottle=0.1)
    return {
        'hull': hull, 'super': sup,
        'deck': hs.paint(f'{name}_deck', deck_rgb or hs.DECK_BLUE_20B, q, base='steel', rough=0.7, traffic=0.4,
                         edge=0.5, foul=False, salt=0.0, streak=0.2),
        'gun': hs.gunmetal('hs_gunmetal_dull', q, tone=(0.05, 0.055, 0.06), finish='park'),
        'dark': hs.paint('ship_dark', (0.01, 0.011, 0.012), q, base='steel', edge=0.0, streak=0.0, foul=False),
        'black': hs.paint('ship_black', (0.02, 0.02, 0.02), q, base='steel', edge=0.2, streak=0.3, foul=False,
                          salt=0.0),
        'glass': hs.glass(),
        'wood': hs.wood_raw('ship_teak', (0.20, 0.15, 0.10), weathered=0.7, axis='Y'),
        'canvas': hs.canvas('ship_canvas', hs.srgb(0.45, 0.45, 0.40)),
        'cable': hs.cable(),
        'star': hs.stencil('hs_stencil_white'),
        'boat': hs.paint('ship_whaleboat', hs.HAZE_GRAY_5H if measure != '21' else hs.NAVY_BLUE_5N, q, base='steel',
                         rough=0.6, edge=0.5, foul=False, salt=0.0, panels=0.3),
    }


def _railing(mb, pts, key, h=1.0, spacing=1.6, r=0.018):
    """Guard rails along a polyline (posts + two courses)."""
    P = [Vector(p) for p in pts]
    L = sum((P[i + 1] - P[i]).length for i in range(len(P) - 1))
    for k in (0.5, 1.0):
        mb.tube([(p.x, p.y, p.z + h * k) for p in P], r * (1.0 if k == 1.0 else 0.8), key, seg=5, caps=False)
    s = 0.0
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]
        seg_l = (b - a).length
        while s <= seg_l:
            p = a.lerp(b, s / max(seg_l, 1e-6))
            mb.cyl(tuple(p), (p.x, p.y, p.z + h), r, key, seg=5, caps=False)
            s += spacing
        s -= seg_l


def _deck_edge_rails(mb, H, key, y0, y1, n=30, h=1.0):
    for sgn in (-1, 1):
        pts = []
        for i in range(n + 1):
            y = y0 + (y1 - y0) * i / n
            pts.append((sgn * (H.x_at(y) - 0.08), y, H.deck_at(y)))
        _railing(mb, pts, key, h=h)


def _gun_5in38(mb, M, key, gun, lod):
    """US 5 in/38 single enclosed base-ring mount (destroyers): rounded shield ~4.6 x 3.2 x 2.6 m, one barrel ~5.7 m."""
    prof = [(-2.0, 0.0), (2.2, 0.0), (2.6, 0.6), (2.3, 2.2), (1.6, 2.55), (-1.9, 2.55), (-2.2, 2.3), (-2.2, 0.2)]
    w = 1.55
    rings = [[(x, y, z) for y, z in prof] for x in (-w, -w * 0.95, w * 0.95, w)]
    rings[0] = [(-w * 0.92, y * 0.97, z * 0.95) for y, z in prof]
    rings[-1] = [(w * 0.92, y * 0.97, z * 0.95) for y, z in prof]
    mb.loft(rings, key, closed=True, caps=(True, True), M=M)
    mb.cyl((0, 2.3, 1.1), (0, 7.6, 1.1), 0.09, gun, r2=0.075, seg=12, M=M)
    mb.cyl((0, 0, -0.4), (0, 0, 0.02), 1.7, key, seg=24, M=M)
    if lod != 'far':
        mb.box((1.1, -0.6, 2.62), (0.5, 0.6, 0.15), key, M)                                   # sight hood
        mb.box((-1.1, -0.6, 2.62), (0.5, 0.6, 0.15), key, M)


def _turret_14in(mb, M, key, gun, lod, barbette_h=1.2):
    """Twin 14 in/45 turret (New York class): flat-faced, sloped roof edges; two barrels ~16 m, barbette."""
    prof = [(-5.2, 0.0), (4.6, 0.0), (4.9, 2.0), (4.2, 3.1), (-4.6, 3.1), (-5.2, 2.6)]
    w = 4.3
    rings = [[(-w, y, z) for y, z in prof], [(-w + 0.25, y, z + 0.15 if z > 2.5 else z) for y, z in prof],
             [(w - 0.25, y, z + 0.15 if z > 2.5 else z) for y, z in prof], [(w, y, z) for y, z in prof]]
    mb.loft(rings, key, closed=True, caps=(True, True), M=M)
    mb.cyl((0, 0, -barbette_h), (0, 0, 0.02), 4.6, key, seg=32, M=M)
    for sx in (-1.6, 1.6):
        mb.cyl((sx, 4.4, 1.5), (sx, 5.4, 1.5), 0.75, gun, r2=0.55, seg=16, M=M)                # bloom
        mb.cyl((sx, 5.4, 1.5), (sx, 20.5, 1.5), 0.42, gun, r2=0.30, seg=16, M=M)
        mb.cyl((sx, 20.3, 1.5), (sx, 20.6, 1.5), 0.34, gun, seg=16, M=M)
    if lod != 'far':
        for sx in (-3.4, 3.4):                                                                 # rangefinder ears
            mb.box((sx, -3.4, 3.3), (1.2, 1.0, 0.7), key, M)
        mb.box((0, -2.8, 3.25), (2.2, 1.6, 0.4), key, M)


def _aa40_quad(mb, M, key, gun, tub=True):
    if tub:
        mb.disc_ring((0, 0, 0), 2.1, 2.25, 0.0, 1.2, key, seg=20, M=M)
    mb.box((0, 0, 0.7), (2.0, 1.6, 1.0), key, M)
    for sx in (-0.75, -0.25, 0.25, 0.75):
        mb.cyl((sx, 0.6, 1.0), (sx, 3.4, 1.4), 0.06, gun, seg=6, M=M)


def _aa20(mb, M, key, gun):
    mb.cyl((0, 0, 0), (0, 0, 1.1), 0.08, gun, seg=6, M=M)
    mb.box((0, 0, 1.3), (0.7, 0.08, 0.6), key, M)
    mb.cyl((0, 0, 1.25), (0, 2.0, 1.45), 0.035, gun, seg=6, M=M)


def _tripod(mb, base, top, key, r=0.45, spread=3.5, rear=True):
    """Tripod mast: main leg + two raked legs."""
    b = Vector(base); t = Vector(top)
    mb.cyl(tuple(b), tuple(t), r, key, r2=r * 0.85, seg=12)
    for sx in (-1, 1):
        mb.cyl((b.x + sx * spread, b.y - (spread * 0.9 if rear else 0), b.z), tuple(t + Vector((0, 0, -2.0))), r * 0.75,
               key, r2=r * 0.65, seg=10)


def _funnel(mb, c, rx, ry, h, key, cap_key, rake=0.0, seg=24):
    x, y, z = c
    rings = []
    for k, zz in enumerate((0.0, h)):
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ring.append((x + rx * math.cos(a), y + ry * math.sin(a) - rake * zz, z + zz))
        rings.append(ring)
    mb.loft(rings, key, closed=True, caps=(False, False))
    mb.disc_ring((x, y - rake * h, z + h - 0.25), min(rx, ry) * 0.0 + 0.0, 0.0, 0, 0, key) if False else None
    ring_top = [(x + rx * 0.92 * math.cos(2 * math.pi * i / seg), y - rake * h + ry * 0.92 * math.sin(2 * math.pi * i / seg),
                 z + h - 0.3) for i in range(seg)]
    mb.loft([rings[1], [(p[0], p[1], p[2]) for p in ring_top]], key, closed=True)
    mb.loft([ring_top], cap_key, closed=True, caps=(True, False))


def _boat_simple(mb, c, L, B, key, yaw=0.0):
    M = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z')
    rings = []
    for k in range(7):
        t = k / 6
        hb = B / 2 * (0.75 + 0.25 * math.sin(math.pi * min(1, t * 1.2)))
        if t > 0.8:
            hb *= (1 - (t - 0.8) / 0.2 * 0.85)
        y = -L / 2 + L * t
        rings.append([(hb, y, 0.5), (hb * 0.8, y, -0.2), (0, y, -0.4), (-hb * 0.8, y, -0.2), (-hb, y, 0.5)])
    mb.loft(rings, key, closed=True, caps=(True, True), M=M)


def _finish(c, coll, M, mb, name, hull_rings, lod, bevel=0.0):
    ob = mb.build(name + '_ship', coll, M, smooth=35, bevel=bevel)
    cc.attach(c, 'ship', ob)
    c.proxy = cc.proxy_from_rings(name + '_proxy', hull_rings, coll)
    c.proxy.parent = c.root
    for o in c.objects:
        if o.type in ('MESH', 'CURVE'):
            hs.init_state(o, wl=0.0, dirt=0.15)
    return c


def _hull_numbers(c, coll, text, size, pos_list, mat):
    for i, (p, sgn) in enumerate(pos_list):
        t = hs.text_mesh(text, size, coll, mat, font='stencil', name=f'{c.root.name}_no_{i}')
        R = Matrix((Vector((0, sgn, 0)), Vector((0, 0, 1)), Vector((sgn, 0, 0)))).transposed().to_4x4()
        R.translation = Vector(p)
        cc.attach(c, f'no_{i}', t)
        t.matrix_basis = R


# ====================================================================================================== destroyer
def destroyer(name='destroyer', coll=None, lod='mid', hull_no='496', measure='22'):
    """Gleaves-class destroyer (McCook DD-496, Carmick DD-493, Satterlee DD-626, ...)."""
    coll = coll or bpy.context.scene.collection
    L, B, T = 106.2, 11.0, 3.6
    info = dict(length=L, beam=B, draft=T, bow_local=(0, L / 2 + 1.0, 0), stern_local=(0, -L / 2, 0),
                half_beam=B / 2, prop_local=(0, -L / 2 + 6, -2.5), lod=lod)
    c = cc.new_root('destroyer', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'
    brk = 0.42                                       # forecastle break (u) aft of the second funnel

    def deck(u):
        fc = 6.6 + 1.6 * _ss(0.65, 1.0, u) ** 1.3    # forecastle deck with sheer at the bow
        md = 4.3 + 0.2 * _ss(0.3, 0.0, u)            # main deck aft
        return md + (fc - md) * _ss(brk - 0.004, brk + 0.004, u)
    H = Hull(L, B, T, deck, mid=(0.30, 0.55), bow_pow=1.9, stern_w=0.62, bilge=1.6, flare=0.25, rake=0.55,
             forefoot=0.05, n=cc.seg(lod, 90, 60, 28), n_side=5, stern_lift=0.45)
    M = _measure22_mats(q, 'dd', 4.2, measure)
    mb = hs.MB()
    R = H.build(mb, 'hull', 'deck')
    y_brk = H.y(brk)
    mb.box_pts((-H.x_at(y_brk) + 0.05, y_brk - 0.15, 4.3), (H.x_at(y_brk) - 0.05, y_brk + 0.15, 6.6), 'hull')
    far = lod == 'far'
    # forward guns (mount 1 on the forecastle, mount 2 superfiring on a deckhouse), bridge, director, foremast
    y1, y2 = 33.0, 25.5
    _gun_5in38(mb, Matrix.Translation((0, y1, H.deck_at(y1))), 'super', 'gun', lod)
    mb.box_pts((-3.0, y2 - 3.0, H.deck_at(y2)), (3.0, y2 + 2.5, H.deck_at(y2) + 2.2), 'super')
    _gun_5in38(mb, Matrix.Translation((0, y2, H.deck_at(y2) + 2.2)), 'super', 'gun', lod)
    zb = H.deck_at(19.0)
    mb.box_pts((-4.2, 13.0, zb), (4.2, 21.5, zb + 2.6), 'super')                                 # bridge deckhouse
    mb.box_pts((-4.6, 14.5, zb + 2.6), (4.6, 20.8, zb + 5.2), 'super')                           # pilot house
    if not far:
        for k in range(9):
            mb.box_pts((-3.6 + k * 0.82, 20.79, zb + 3.6), (-3.0 + k * 0.82, 20.82, zb + 4.6), 'dark')    # windows read dark (interior)
    mb.box_pts((-4.9, 14.2, zb + 5.2), (4.9, 21.0, zb + 5.5), 'super')                           # open bridge
    _railing(mb, [(-4.9, 21.0, zb + 5.5), (4.9, 21.0, zb + 5.5)], 'super', h=1.1) if not far else None
    mb.cyl((0, 16.5, zb + 5.5), (0, 16.5, zb + 6.6), 1.4, 'super', seg=16)                       # Mk 37 director
    mb.box_pts((-1.8, 15.0, zb + 6.6), (1.8, 18.6, zb + 8.3), 'super')
    mb.box_pts((-2.3, 16.1, zb + 8.3), (2.3, 16.8, zb + 9.4), 'super')                          # Mk 4 radar dish
    # foremast with yard, SC radar and SG radome
    mb.cyl((0, 12.0, zb + 2.6), (0, 11.4, zb + 18.0), 0.35, 'super', r2=0.18, seg=10)
    mb.cyl((-1.8, 13.2, zb + 2.6), (0, 11.6, zb + 13.0), 0.2, 'super', seg=8)
    mb.cyl((1.8, 13.2, zb + 2.6), (0, 11.6, zb + 13.0), 0.2, 'super', seg=8)
    mb.cyl((-3.2, 11.6, zb + 13.5), (3.2, 11.6, zb + 13.5), 0.09, 'super', seg=6)              # yard
    mb.box_pts((-2.0, 11.2, zb + 14.5), (2.0, 11.5, zb + 16.3), 'super') if not far else None   # SC 'bedspring'
    mb.cyl((0, 11.5, zb + 16.6), (0, 11.5, zb + 17.5), 0.55, 'super', seg=12)                   # SG radome
    # funnels (Bristol group, elliptical), searchlight platform, torpedo tubes, boats, K-guns
    zd = H.deck_at(5.0)
    _funnel(mb, (0, 6.5, zd), 1.45, 2.4, 9.2, 'super', 'black', rake=0.0)
    _funnel(mb, (0, -2.5, zd), 1.45, 2.4, 8.6, 'super', 'black', rake=0.0)
    mb.box_pts((-1.8, 2.0, zd), (1.8, 4.2, zd + 4.5), 'super')                                   # searchlight tower
    mb.cyl((0, 3.1, zd + 4.5), (0, 3.1, zd + 5.4), 0.7, 'super', seg=12)
    yt = -14.0
    zt = H.deck_at(yt)
    mb.cyl((0, yt, zt), (0, yt, zt + 1.0), 1.8, 'super', seg=16)                                 # quintuple tubes
    for k in range(5):
        x = -1.2 + k * 0.6
        mb.cyl((x, yt - 3.8, zt + 1.4), (x, yt + 3.8, zt + 1.4), 0.29, 'super', seg=10)
    for sgn in (-1, 1):                                                                         # whaleboat davits
        _boat_simple(mb, (sgn * 4.6, 0.0, zd + 2.2), 7.6, 2.1, 'boat')
        for dy in (-3.0, 3.0):
            mb.tube([(sgn * 4.0, dy, zd), (sgn * 4.4, dy, zd + 3.5), (sgn * 4.9, dy, zd + 3.3)], 0.12, 'super', seg=6)
    # aft deckhouse with mount 3 superfiring over mount 4 (the old mount 3 position was given to AA - 1944)
    ya = -27.0
    za = H.deck_at(ya)
    mb.box_pts((-3.2, -35.0, za), (3.2, -20.0, za + 2.4), 'super')
    _gun_5in38(mb, Matrix.Translation((0, -31.0, za + 2.4)) @ Matrix.Rotation(math.pi, 4, 'Z'), 'super', 'gun', lod)
    _gun_5in38(mb, Matrix.Translation((0, -40.5, H.deck_at(-40.5))) @ Matrix.Rotation(math.pi, 4, 'Z'), 'super', 'gun',
               lod)
    for sgn in (-1, 1):                                                                         # twin 40 mm tubs
        Mq = Matrix.Translation((sgn * 2.5, -22.5, za + 2.4)) @ Matrix.Rotation(math.radians(90 * sgn), 4, 'Z')
        _aa40_quad(mb, Mq, 'super', 'gun')
    for (x, y) in ((3.8, 9.0), (-3.8, 9.0), (3.6, -8.0), (-3.6, -8.0), (3.8, 21.5), (-3.8, 21.5)):    # 20 mm
        _aa20(mb, Matrix.Translation((x, y, H.deck_at(y) + (2.6 if y > 20 else 0))), 'super', 'gun')
    # depth charge racks on the stern, K-guns
    for sgn in (-1, 1):
        mb.box_pts((sgn * 1.3 - 0.5, -53.0, H.deck_at(-52.5)), (sgn * 1.3 + 0.5, -48.0, H.deck_at(-52.5) + 1.3),
                   'super')
        for k in range(4):
            mb.cyl((sgn * 1.3, -52.6 + k * 1.2, H.deck_at(-52) + 1.3), (sgn * 1.3, -52.6 + k * 1.2, H.deck_at(-52) + 1.9),
                   0.32, 'dark', seg=10)
    # anchors, hawse pipes, guard rails
    for sgn in (-1, 1):
        mb.box_pts((sgn * (H.x_at(46.0) - 0.05), 45.5, 4.2), (sgn * (H.x_at(46.0) + 0.25), 47.3, 5.4), 'dark')
    if not far:
        _deck_edge_rails(mb, H, 'super', -52.0, -9.0, n=30)
        _deck_edge_rails(mb, H, 'super', 22.0, 50.0, n=20)
    _finish(c, coll, M, mb, name, R, lod)
    if not far:
        _hull_numbers(c, coll, hull_no, 2.2,
                      [((H.x_at(40.0) + 0.04, 40.0, 4.6), 1), ((-H.x_at(40.0) - 0.04, 40.0, 4.6), -1)],
                      hs.stencil('hs_stencil_white_hull', hs.srgb(0.78, 0.78, 0.76), worn=0.25))
    return c


# ====================================================================================================== USS Texas
def texas(name='texas', coll=None, lod='mid', measure='22'):
    """USS Texas (BB-35), New York class, June 1944."""
    coll = coll or bpy.context.scene.collection
    L, B, T = 174.7, 32.4, 8.8
    info = dict(length=L, beam=B, draft=T, bow_local=(0, L / 2 + 2, 0), stern_local=(0, -L / 2, 0), half_beam=B / 2,
                prop_local=(0, -L / 2 + 15, -6.0), lod=lod)
    c = cc.new_root('texas', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'

    def deck(u):
        return 7.6 + 2.6 * _ss(0.62, 1.0, u) ** 1.6 + 0.4 * _ss(0.25, 0.0, u)
    # B = 32.4 m is the beam over the torpedo bulges (1925-27 refit): the hull half-breadth is B/2 minus the bulge
    H = Hull(L, B - 2 * 0.9, T, deck, mid=(0.25, 0.60), bow_pow=1.7, stern_w=0.50, bilge=3.0, flare=0.12, rake=0.15,
             forefoot=0.1, n=cc.seg(lod, 100, 64, 30), n_side=6, bulge=0.9, stern_lift=0.30)
    M = _measure22_mats(q, 'bb', 7.55, measure)
    mb = hs.MB()
    R = H.build(mb, 'hull', 'deck')
    far = lod == 'far'
    # casemate gun ports low on the hull
    if not far:
        for sgn in (-1, 1):
            for y in (38.0, 30.0, 22.0, -26.0, -34.0):
                x = sgn * (H.x_at(y) + 0.05)
                mb.box_pts((x - 0.3, y - 1.2, 4.2), (x + 0.3, y + 1.2, 5.6), 'dark')
                mb.cyl((x, y, 4.9), (x + sgn * 2.2, y, 4.9), 0.12, 'gun', seg=8)        # 5 in/51 muzzle
    # turrets: 1 and 2 forward (2 superfiring), 3 amidships aft of the funnel, 4 and 5 aft (4 superfiring)
    tur = [(58.0, 0.0, 0.0), (44.0, 2.4, 0.0), (-14.0, 0.0, 0.0), (-42.0, 2.4, math.pi), (-56.0, 0.0, math.pi)]
    for y, up, yaw in tur:
        zz = H.deck_at(y) + up
        if up:
            mb.cyl((0, y, H.deck_at(y)), (0, y, zz), 5.0, 'super', seg=32)
        _turret_14in(mb, Matrix.Translation((0, y, zz + 0.3)) @ Matrix.Rotation(yaw, 4, 'Z'), 'super', 'gun', lod)
    # forward superstructure: conning tower, bridge levels, tripod foremast with the fire-control top
    zf = H.deck_at(32.0)
    mb.box_pts((-8.0, 24.0, zf), (8.0, 37.0, zf + 3.0), 'super')
    mb.cyl((0, 35.0, zf + 3.0), (0, 35.0, zf + 6.0), 3.0, 'super', seg=20)                       # conning tower
    mb.box_pts((-6.5, 27.0, zf + 3.0), (6.5, 34.5, zf + 6.0), 'super')
    mb.box_pts((-7.5, 28.0, zf + 6.0), (7.5, 33.5, zf + 8.5), 'super')                           # navigating bridge
    mb.box_pts((-5.0, 28.5, zf + 8.5), (5.0, 33.0, zf + 10.5), 'super')
    _tripod(mb, (0, 30.0, zf + 3.0), (0, 30.0, zf + 31.0), 'super', r=0.75, spread=4.0)
    mb.box_pts((-3.8, 27.0, zf + 27.0), (3.8, 33.0, zf + 31.0), 'super')                          # fire-control top
    mb.box_pts((-4.5, 26.5, zf + 25.5), (4.5, 33.5, zf + 27.0), 'super')
    mb.box_pts((-2.5, 28.5, zf + 31.0), (2.5, 31.5, zf + 33.0), 'super')                         # Mk 3 / Mk 8 radar
    if not far:
        mb.box_pts((-3.0, 29.8, zf + 33.0), (3.0, 30.2, zf + 36.0), 'super')                     # SK air search
        mb.cyl((0, 30.0, zf + 36.0), (0, 30.0, zf + 40.0), 0.25, 'super', seg=8)
    # funnel, boat cranes, mainmast tripod
    zm = H.deck_at(5.0)
    mb.box_pts((-9.0, -6.0, zm), (9.0, 22.0, zm + 3.0), 'super')                                # superstructure deck
    _funnel(mb, (0, 6.0, zm + 3.0), 3.6, 5.2, 14.0, 'super', 'black')
    for sgn in (-1, 1):
        mb.cyl((sgn * 7.0, 0.0, zm + 3.0), (sgn * 7.0, 0.0, zm + 13.0), 0.7, 'super', seg=12)
        mb.beam((sgn * 7.0, 0.0, zm + 12.0), (sgn * 12.5, 6.0, zm + 16.0), 0.6, 0.6, 'super')
        for k in range(3):
            _boat_simple(mb, (sgn * 6.0, 14.0 - k * 4.0, zm + 3.6), 9.0, 2.6, 'boat')
    _tripod(mb, (0, -24.0, H.deck_at(-24)), (0, -24.0, H.deck_at(-24) + 26.0), 'super', r=0.6, spread=3.6)
    mb.box_pts((-3.0, -27.0, H.deck_at(-24) + 22.0), (3.0, -21.0, H.deck_at(-24) + 25.0), 'super')
    mb.box_pts((-6.0, -28.0, H.deck_at(-24)), (6.0, -20.0, H.deck_at(-24) + 3.0), 'super')
    # AA: 40 mm quads and 20 mm on the superstructure decks, 3 in/50 open mounts
    if not far:
        for (x, y, z) in ((7.5, 18.0, zm + 3.0), (-7.5, 18.0, zm + 3.0), (7.5, -4.0, zm + 3.0), (-7.5, -4.0, zm + 3.0),
                          (6.5, 35.0, zf + 3.0), (-6.5, 35.0, zf + 3.0), (5.0, -27.0, H.deck_at(-24) + 3.0),
                          (-5.0, -27.0, H.deck_at(-24) + 3.0)):
            _aa40_quad(mb, Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(90 if x > 0 else -90), 4, 'Z'),
                       'super', 'gun')
        for k in range(16):
            sgn = 1 if k % 2 else -1
            y = -48 + k * 6.0
            if abs(y + 14) < 7 or abs(y - 44) < 8 or abs(y - 58) < 7 or abs(y + 42) < 7:
                continue
            _aa20(mb, Matrix.Translation((sgn * (H.x_at(y) - 1.2), y, H.deck_at(y))) @
                  Matrix.Rotation(math.radians(90 * sgn), 4, 'Z'), 'super', 'gun')
        _deck_edge_rails(mb, H, 'super', -84.0, 84.0, n=60, h=1.1)
    # anchors / hawse
    for sgn in (-1, 1):
        mb.box_pts((sgn * (H.x_at(78.0) - 0.1), 77.0, 7.5), (sgn * (H.x_at(78.0) + 0.4), 79.5, 9.0), 'dark')
    _finish(c, coll, M, mb, name, R, lod)
    return c


# ====================================================================================================== transports
def transport(name='transport', coll=None, lod='far', boats=True, measure='22', L=149.4, B=21.2):
    """Generic attack transport (APA) of the O-1 / O-2 groups (Samuel Chase, Henrico, Thomas Jefferson, Charles
    Carroll): C3-type hull, one funnel, kingposts and booms, LCVPs in davits along both sides."""
    coll = coll or bpy.context.scene.collection
    T = 8.0
    info = dict(length=L, beam=B, draft=T, bow_local=(0, L / 2 + 2, 0), stern_local=(0, -L / 2, 0), half_beam=B / 2,
                prop_local=(0, -L / 2 + 6, -5.0), lod=lod)
    c = cc.new_root('transport', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'

    def deck(u):
        return 10.5 + 2.5 * _ss(0.75, 1.0, u) ** 1.5 + 1.5 * _ss(0.2, 0.0, u)
    H = Hull(L, B, T, deck, mid=(0.30, 0.62), bow_pow=1.8, stern_w=0.35, bilge=2.0, flare=0.1, rake=0.35,
             forefoot=0.1, n=cc.seg(lod, 70, 44, 24), n_side=4, stern_lift=0.35)
    M = _measure22_mats(q, 'apa', 10.4, measure)
    mb = hs.MB()
    R = H.build(mb, 'hull', 'deck')
    # forecastle, midship house (3-4 decks), funnel, bridge, poop
    mb.box_pts((-H.x_at(60) + 0.3, 52.0, H.deck_at(55)), (H.x_at(60) - 0.3, 68.0, H.deck_at(55) + 2.5), 'super')
    zm = H.deck_at(0)
    mb.box_pts((-8.5, -18.0, zm), (8.5, 22.0, zm + 2.8), 'super')
    mb.box_pts((-8.0, -14.0, zm + 2.8), (8.0, 20.0, zm + 5.6), 'super')
    mb.box_pts((-7.0, 8.0, zm + 5.6), (7.0, 19.0, zm + 8.6), 'super')                            # bridge
    mb.box_pts((-9.5, 14.0, zm + 8.6), (9.5, 18.5, zm + 9.0), 'super')                           # bridge wings
    _funnel(mb, (0, -4.0, zm + 5.6), 3.0, 4.2, 9.5, 'super', 'black', rake=0.15)
    for y in (45.0, 30.0, -32.0, -50.0):                                                         # kingposts + booms
        zk = H.deck_at(y)
        for sgn in (-1, 1):
            mb.cyl((sgn * 3.0, y, zk), (sgn * 3.0, y, zk + 15.0), 0.45, 'super', r2=0.35, seg=10)
            mb.cyl((sgn * 3.0, y, zk + 2.0), (sgn * 2.0, y + (12 if y > 0 else -12), zk + 9.0), 0.22, 'super', seg=6)
        mb.cyl((-3.0, y, zk + 14.0), (3.0, y, zk + 14.0), 0.25, 'super', seg=6)
        mb.box_pts((-4.0, y - 5.0, zk), (4.0, y + 5.0, zk + 0.8), 'super')                         # hatch coaming
    mb.cyl((0, 26.0, zm + 9.0), (0, 26.0, zm + 30.0), 0.4, 'super', r2=0.25, seg=8)               # foremast
    mb.cyl((0, -26.0, zm + 2.8), (0, -26.0, zm + 24.0), 0.35, 'super', r2=0.2, seg=8)
    if boats:
        for sgn in (-1, 1):                                                                     # davits, 2 tiers
            for k in range(10):
                y = -28.0 + k * 5.6
                if abs(y + 4) < 3:
                    continue
                for tier, zz in enumerate((zm + 1.2, zm + 4.2)):
                    if tier == 1 and (k % 2):
                        continue
                    _boat_simple(mb, (sgn * (B / 2 + 0.4), y, zz), 10.8, 3.2, 'boat')
                    mb.tube([(sgn * (B / 2 - 1.0), y - 2.5, zz - 1.0), (sgn * (B / 2 + 0.6), y - 2.5, zz + 2.0)],
                            0.15, 'super', seg=6)
                    mb.tube([(sgn * (B / 2 - 1.0), y + 2.5, zz - 1.0), (sgn * (B / 2 + 0.6), y + 2.5, zz + 2.0)],
                            0.15, 'super', seg=6)
    _finish(c, coll, M, mb, name, R, lod)
    return c


# ====================================================================================================== LCT Mk 5
LCT_L, LCT_B = 35.8, 9.75


def lct5(name='lct5', coll=None, lod='mid', tanks=4, tank_kind='sherman_wading', number='LCT 535', ramp=0.0,
         balloon=False, measure=None, config=None):
    """LCT Mk 5 with tanks aboard (tanks=0..5, tank_kind any craft vehicle kind: 'sherman', 'sherman_wading',
    'sherman_dd' (screens up), 'sherman_dozer') or a list of kinds per slot, e.g. the LCT(A)/(HE) load of the
    Omaha assault (2 gun tanks + a tank dozer, set to fire over the ramp on the run-in): tanks=3,
    tank_kind=['sherman_wading', 'sherman_wading', 'sherman_dozer'] - or simply config='A'."""
    if config == 'A':
        tanks, tank_kind = 3, ['sherman_wading', 'sherman_wading', 'sherman_dozer']
    coll = coll or bpy.context.scene.collection
    L, B, T = LCT_L, LCT_B, 1.15
    info = dict(length=L, beam=B, draft=T, bow_local=(0, L / 2 + 0.3, 0), stern_local=(0, -L / 2, 0),
                half_beam=B / 2, prop_local=(0, -L / 2 + 1.0, -0.8), lod=lod)
    c = cc.new_root('lct5', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'
    grey = hs.srgb(0.33, 0.36, 0.39)
    M = {
        'hull': hs.paint('lct_hull', grey, q, base='steel', rough=0.6, edge=0.7, streak=0.9, chalk=0.12,
                         rust_spots=0.5, mottle=0.14),
        'super': hs.paint('lct_super', grey, q, base='steel', rough=0.6, edge=0.8, streak=0.7, rust_spots=0.4,
                          foul=False, salt=0.0),
        'deck': hs.paint('lct_deck', hs.srgb(0.27, 0.28, 0.29), q, base='steel', rough=0.65, traffic=0.9, edge=1.0,
                         foul=False, salt=0.0, rust_spots=0.7, waterline=False, low=(0.3, 0.9)),
        'gun': hs.gunmetal('hs_gunmetal_dull', q, tone=(0.05, 0.055, 0.06), finish='park'),
        'dark': hs.paint('ship_dark', (0.01, 0.011, 0.012), q, base='steel', edge=0.0, streak=0.0, foul=False),
        'glass': hs.glass(), 'cable': hs.cable(),
        'canvas': hs.canvas('ship_canvas', hs.srgb(0.45, 0.45, 0.40)),
    }
    zd = 0.55                                         # tank deck above the waterline
    zw = 2.75                                         # top of the wing walls
    keys = [(-L / 2, dict(hg=B / 2 - 0.05, zg=zw - 0.5, hc=B / 2 - 0.15, zc=-T + 0.05, zk=-T)),
            (-L / 2 + 4, dict(hg=B / 2, zg=zw - 0.5, hc=B / 2 - 0.05, zc=-T + 0.05, zk=-T)),
            (L / 2 - 4.5, dict(hg=B / 2, zg=zw, hc=B / 2 - 0.05, zc=-T + 0.05, zk=-T)),
            (L / 2 - 1.0, dict(hg=B / 2 - 0.05, zg=zw, hc=B / 2 - 0.2, zc=-0.55, zk=-0.6)),
            (L / 2, dict(hg=B / 2 - 0.12, zg=zw, hc=B / 2 - 0.35, zc=-0.15, zk=-0.2))]
    nst = cc.seg(lod, 30, 16, 8)
    ys = [-L / 2 + L * i / (nst - 1) for i in range(nst)]
    st = cc.interp_stations(keys, ys)
    rings = [cc.ring_from_half(cc.section(n_side=2, n_bot=2, chine_r=0.25, **s), y) for y, s in st]
    mb = hs.MB()
    mb.loft(rings, 'hull', closed=False, caps=(True, False))
    wi = 3.65                                         # inner face of the wing walls (deck 7.3 m wide)
    for sgn in (-1, 1):                               # wing walls: inner face, top
        mb.box_pts((sgn * wi, -L / 2 + 8.0, zd), (sgn * (wi + 0.03), L / 2, zw), 'hull')
        mb.box_pts((sgn * wi, -L / 2, zw - 0.03), (sgn * (B / 2), L / 2, zw + 0.02), 'deck')
        for k in range(14):                                                                     # wing-wall frames
            y = -L / 2 + 9.0 + k * 1.9
            mb.box_pts((sgn * (wi - 0.10), y, zd), (sgn * wi, y + 0.12, zw - 0.05), 'hull')
        mb.box_pts((sgn * (wi - 0.06), -L / 2 + 8.0, zw - 0.45), (sgn * wi, L / 2, zw - 0.35), 'hull')
    mb.box_pts((-wi, -L / 2 + 8.0, zd - 0.05), (wi, L / 2 - 0.3, zd), 'deck')                    # tank deck
    if lod != 'far':
        for k in range(26):                                                                     # deck lashing rings
            x = -2.6 + (k % 4) * 1.75
            y = -L / 2 + 10 + (k // 4) * 4.0
            mb.torus((x, y, zd + 0.02), 0.06, 0.012, 'gun', seg=8, seg2=4)
    # stern: deckhouse across aft, wheelhouse + conn starboard, gun tubs, mast, galley stack, kedge winch
    ys0 = -L / 2
    mb.box_pts((-wi, ys0 + 0.2, zd), (wi, ys0 + 8.0, zw - 0.2), 'super')                         # deckhouse
    mb.box_pts((1.2, ys0 + 2.0, zw - 0.2), (B / 2 - 0.2, ys0 + 7.0, zw + 2.2), 'super')          # wheelhouse
    mb.box_pts((1.3, ys0 + 6.95, zw + 1.0), (B / 2 - 0.3, ys0 + 7.02, zw + 1.6), 'dark')
    mb.box_pts((1.0, ys0 + 1.5, zw + 2.2), (B / 2, ys0 + 7.5, zw + 2.35), 'super')               # conn
    _railing(mb, [(1.0, ys0 + 7.5, zw + 2.35), (B / 2, ys0 + 7.5, zw + 2.35)], 'super', h=1.0)
    for x in (-2.6, -0.4):                                                                       # 20 mm tubs aft
        mb.disc_ring((x, ys0 + 4.5, zw - 0.2), 0.85, 0.92, 0.0, 1.1, 'super', seg=16)
        _aa20(mb, Matrix.Translation((x, ys0 + 4.5, zw - 0.2)), 'super', 'gun')
    mb.cyl((2.6, ys0 + 3.5, zw + 2.35), (2.6, ys0 + 3.5, zw + 9.5), 0.12, 'super', r2=0.07, seg=8)  # mast
    mb.cyl((1.8, ys0 + 3.5, zw + 7.5), (3.4, ys0 + 3.5, zw + 7.5), 0.05, 'super', seg=6)
    mb.cyl((-3.0, ys0 + 1.5, zw - 0.2), (-3.0, ys0 + 1.5, zw + 1.8), 0.22, 'black', seg=10)       # galley stack
    mb.cyl((-1.0, ys0 + 0.8, zw - 0.2), (1.0, ys0 + 0.8, zw - 0.2), 0.35, 'super', seg=14)        # kedge winch
    mb.box_pts((-0.8, ys0 - 0.3, zw - 1.0), (0.8, ys0 + 0.1, zw - 0.2), 'gun')                    # kedge anchor
    # bow: ramp on its hinge + ramp chains to the gantry posts on the wing-wall ends
    piv = hs.empty(name + '_ramp_pivot', coll, loc=(0, L / 2 - 0.15, zd), parent=c.root, size=0.6)
    c.pivots['ramp'] = piv
    rb = hs.MB()
    rw, rh = 2 * wi - 0.1, 3.0
    c.info['ramp_len'] = rh
    rb.box_pts((-rw / 2, 0.0, 0.0), (rw / 2, 0.12, rh), 'hull')
    rb.cyl((-rw / 2, 0.05, 0.0), (rw / 2, 0.05, 0.0), 0.12, 'hull', seg=12)
    for k in range(7):
        rb.box_pts((-rw / 2 + 0.1, -0.12, 0.3 + k * 0.4), (rw / 2 - 0.1, 0.0, 0.36 + k * 0.4), 'deck')
    for x in (-2.4, -0.8, 0.8, 2.4):
        rb.box_pts((x - 0.07, -0.18, 0.05), (x + 0.07, 0.0, rh - 0.05), 'super')
    ramp_ob = rb.build(name + '_ramp', coll, M, smooth=35)
    cc.attach(c, 'ramp', ramp_ob, parent=piv)
    for sgn in (-1, 1):
        mb.box_pts((sgn * wi, L / 2 - 1.2, zw), (sgn * (wi + 0.8), L / 2 - 0.2, zw + 1.6), 'super')   # ramp posts
        if lod != 'far':
            hs.chain(mb, (sgn * (wi + 0.35), L / 2 - 0.4, zw + 1.5), (sgn * (rw / 2 - 0.3), L / 2 - 0.1, zd + rh - 0.1),
                     'gun', link_len=0.12, wire_r=0.012, sag=0.25)
    hull_rings = rings
    _finish(c, coll, M, mb, name, hull_rings, lod)
    ramp_ob['wl'] = -zd; ramp_ob['wl_offset'] = -zd
    from craft_boats import set_ramp
    set_ramp(c, ramp)
    # numbers on the wing walls
    if number and lod != 'far':
        _hull_numbers(c, coll, number.replace('LCT ', ''), 1.3,
                      [((B / 2 + 0.03, 8.0, 1.6), 1), ((-B / 2 - 0.03, 8.0, 1.6), -1)],
                      hs.stencil('hs_stencil_white_hull', hs.srgb(0.78, 0.78, 0.76), worn=0.25))
    # tanks aboard: two columns of two (+1 in the middle aft for 5).  Round 2: rows are spaced from the built tank's
    # real fore-and-aft extent (trunks to muzzle) + 0.4 m, so nothing interpenetrates (wading Sherman ~6.7 m).
    if tanks:
        import craft
        kinds_ = list(tank_kind) if isinstance(tank_kind, (list, tuple)) else [tank_kind]
        kind0 = kinds_[0]
        kw = dict(screen=1.0) if kind0 == 'sherman_dd' else {}
        proto = craft.build(kind0, name=f'{name}_tank0', coll=coll, lod='mid' if lod != 'far' else 'far', **kw)
        protos = {kind0: proto}
        bpy.context.view_layer.update()
        ys_ = [v.co.y for ob in proto.objects if ob.type == 'MESH' and ob.visible_camera for v in ob.data.vertices]
        xs_ = [abs(v.co.x) for ob in proto.objects if ob.type == 'MESH' and ob.visible_camera for v in ob.data.vertices]
        back, front, half_w = -min(ys_), max(ys_), max(xs_)
        gap = 0.4
        y_row0 = L / 2 - 0.5 - front
        y_row1 = y_row0 - back - gap - front
        y_row2 = y_row1 - back - gap - front
        cx = max(half_w + 0.15, min(wi - half_w - 0.05, 1.75))
        slots = [(-cx, y_row0), (cx, y_row0), (-cx, y_row1), (cx, y_row1), (0.0, y_row2)][:tanks]
        if y_row2 - back < -L / 2 + 8.0 and tanks > 4:
            print('[craft] lct5: a fifth', tank_kind, 'does not fit on the tank deck; using 4')
            slots = slots[:4]
        for i, (x, y) in enumerate(slots):
            ki = kinds_[i % len(kinds_)]
            if i == 0:
                r = proto.root
            elif ki not in protos:
                kw = dict(screen=1.0) if ki == 'sherman_dd' else {}
                protos[ki] = craft.build(ki, name=f'{name}_tank{i}', coll=coll, lod='mid' if lod != 'far' else 'far',
                                         **kw)
                r = protos[ki].root
            else:
                src = protos[ki]
                r = src.root.copy()
                coll.objects.link(r)
                r.name = f'{name}_tank{i}'
                for ch in src.root.children:
                    cp = ch.copy()
                    coll.objects.link(cp)
                    cp.parent = r
                    cp.name = f'{name}_tank{i}' + ch.name[len(src.root.name):]
                r.parent = c.root
                r.location = (x, y, zd)
                c.parts[f'tank{i}'] = r
                continue
            r.parent = c.root
            r.location = (x, y, zd)
            c.parts[f'tank{i}'] = r
        c.info['tank_slots'] = slots
    if balloon:
        bmb = hs.MB()
        bmb.sphere((0, 0, 0), 1.6, 'canvas', seg=16, rings=10, scale=(1.0, 2.6, 1.0))
        for sx in (-1, 1):
            bmb.plate([(sx * 0.2, -3.5, 0), (sx * 1.6, -5.0, 0), (sx * 0.2, -5.0, 0)], 0.05, 'canvas')
        bal = bmb.build(name + '_balloon', coll, M, smooth=40)
        cc.attach(c, 'balloon', bal)
        bal.location = (0, -8.0, 60.0)
        hs.wire_curve(name + '_balloon_cable', [(2.6, ys0 + 3.5, zw + 9.5), (0, -8.0 - 4.0, 58.4)], 0.008, coll,
                      M['cable']).parent = c.root
    return c


# ====================================================================================================== LCI(L)
def lci(name='lci', coll=None, lod='mid', number='92', gangways=0.0):
    """LCI(L) with the rectangular conning tower (Omaha hulls, e.g. LCI(L)-85, -91, -92, -93, -94, -553);
    gangways: 0 = stowed on their booms, 1 = lowered (c.pivots['gangway_p'] / ['gangway_s'])."""
    coll = coll or bpy.context.scene.collection
    L, B, T = 48.3, 7.1, 1.6
    info = dict(length=L, beam=B, draft=T, bow_local=(0, L / 2 + 0.5, 0), stern_local=(0, -L / 2, 0),
                half_beam=B / 2, prop_local=(0, -L / 2 + 2, -1.2), lod=lod)
    c = cc.new_root('lci', name, coll, info)
    q = 'hero' if lod == 'hero' else 'mid'
    grey = hs.srgb(0.40, 0.44, 0.47)

    def deck(u):
        return 1.55 + 0.75 * _ss(0.55, 1.0, u) ** 1.4
    H = Hull(L, B, T, deck, mid=(0.25, 0.55), bow_pow=1.6, stern_w=0.75, bilge=0.6, flare=0.1, rake=0.9,
             forefoot=0.35, n=cc.seg(lod, 60, 36, 18), n_side=4, stern_lift=0.15)
    M = {
        'hull': hs.paint('lci_hull', grey, q, base='steel', rough=0.6, edge=0.6, streak=0.9, chalk=0.12,
                         rust_spots=0.4, mottle=0.14),
        'super': hs.paint('lci_super', grey, q, base='steel', rough=0.6, edge=0.7, streak=0.6, foul=False, salt=0.0,
                          rust_spots=0.3),
        'deck': hs.paint('lci_deck', hs.srgb(0.30, 0.32, 0.33), q, base='steel', rough=0.7, traffic=0.6,
                         foul=False, salt=0.0),
        'gun': hs.gunmetal('hs_gunmetal_dull', q, tone=(0.05, 0.055, 0.06), finish='park'),
        'dark': hs.paint('ship_dark', (0.01, 0.011, 0.012), q, base='steel', edge=0.0, streak=0.0, foul=False),
        'glass': hs.glass(), 'cable': hs.cable(), 'black': hs.paint('ship_black', (0.02, 0.02, 0.02), q),
    }
    mb = hs.MB()
    R = H.build(mb, 'hull', 'deck')
    # bulwark forward, troop compartment hatches, conning tower, gun tubs, deckhouse aft
    for sgn in (-1, 1):
        pts = []
        for i in range(13):
            y = 6.0 + (L / 2 - 6.5) * i / 12
            pts.append((sgn * H.x_at(y), y, H.deck_at(y)))
        for (p0, p1) in zip(pts, pts[1:]):
            mb.plate([p0, p1, (p1[0], p1[1], p1[2] + 0.9), (p0[0], p0[1], p0[2] + 0.9)], 0.02, 'hull')
    yc = -2.0
    zc = H.deck_at(yc)
    mb.box_pts((-2.6, -8.0, zc), (2.6, 3.0, zc + 2.4), 'super')                                    # deckhouse
    mb.box_pts((-1.9, -3.5, zc + 2.4), (1.9, 1.5, zc + 5.0), 'super')                              # conning tower
    mb.box_pts((-2.1, -3.7, zc + 5.0), (2.1, 1.7, zc + 5.25), 'super')
    _railing(mb, [(-2.1, -3.7, zc + 5.25), (-2.1, 1.7, zc + 5.25), (2.1, 1.7, zc + 5.25), (2.1, -3.7, zc + 5.25)],
             'super', h=1.0)
    for k in range(5):
        mb.box_pts((-1.6 + k * 0.7, 1.49, zc + 3.8), (-1.2 + k * 0.7, 1.52, zc + 4.4), 'dark')
    mb.cyl((0, -1.0, zc + 5.25), (0, -1.0, zc + 13.0), 0.15, 'super', r2=0.08, seg=8)            # mast
    mb.cyl((-1.6, -1.0, zc + 11.0), (1.6, -1.0, zc + 11.0), 0.05, 'super', seg=6)
    gun_pos = [(0, 17.5, H.deck_at(17.5)), (2.0, 2.2, zc + 2.4), (-2.0, 2.2, zc + 2.4), (1.8, -14.0, H.deck_at(-14)),
               (-1.8, -14.0, H.deck_at(-14))]
    for (x, y, z) in gun_pos:
        mb.disc_ring((x, y, z), 0.9, 0.97, 0.0, 1.2, 'super', seg=18)
        _aa20(mb, Matrix.Translation((x, y, z)), 'super', 'gun')
    mb.box_pts((-2.4, -20.0, H.deck_at(-20)), (2.4, -15.5, H.deck_at(-20) + 2.0), 'super')        # aft deckhouse
    mb.cyl((0, -22.0, H.deck_at(-22)), (0, -22.0, H.deck_at(-22) + 0.9), 0.45, 'super', seg=12)   # kedge winch
    mb.box_pts((-0.6, -24.6, H.deck_at(-23) - 0.6), (0.6, -24.1, H.deck_at(-23) + 0.4), 'gun')    # kedge anchor
    for k in range(4):                                                                             # troop hatches
        y = 5.0 + k * 3.8
        mb.box_pts((-1.0, y, H.deck_at(y)), (1.0, y + 1.6, H.deck_at(y) + 0.5), 'super')
    # gangway booms and ramps, port and starboard of the bow
    for sgn, tag in ((-1, 'p'), (1, 's')):
        yb = L / 2 - 4.5
        zb = H.deck_at(yb)
        hx = sgn * (H.x_at(yb) - 0.4)
        mb.cyl((hx, yb, zb), (hx, yb, zb + 5.5), 0.13, 'super', seg=8)                           # boom post
        mb.cyl((hx, yb, zb + 5.3), (hx + sgn * 1.0, yb + 7.5, zb + 3.0), 0.09, 'super', seg=6)     # boom
        piv = hs.empty(f'{name}_gangway_{tag}', coll, loc=(hx + sgn * 0.6, yb - 1.0, zb + 0.6), parent=c.root,
                       size=0.4)
        c.pivots['gangway_' + tag] = piv
        gb = hs.MB()
        gl, gw = 9.5, 0.95
        gb.box_pts((-gw / 2, 0, -0.03), (gw / 2, gl, 0.03), 'deck')
        for sx in (-1, 1):
            gb.box_pts((sx * gw / 2 - 0.03, 0, 0), (sx * gw / 2 + 0.03, gl, 0.25), 'super')
            _railing(gb, [(sx * gw / 2, 0.3, 0.25), (sx * gw / 2, gl - 0.3, 0.25)], 'super', h=0.8, spacing=1.6,
                     r=0.015)
        for k in range(18):
            gb.box_pts((-gw / 2, 0.3 + k * 0.5, 0.03), (gw / 2, 0.36 + k * 0.5, 0.06), 'super')
        gob = gb.build(f'{name}_gangway_{tag}', coll, M, smooth=35)
        cc.attach(c, 'gangway_' + tag, gob, parent=piv)
    _finish(c, coll, M, mb, name, R, lod)
    set_gangways(c, gangways)
    if number and lod != 'far':
        sm = hs.stencil('hs_stencil_white_hull', hs.srgb(0.78, 0.78, 0.76), worn=0.25)
        _hull_numbers(c, coll, number, 1.6, [((H.x_at(16.0) + 0.04, 16.0, 1.6), 1),
                                              ((-H.x_at(16.0) - 0.04, 16.0, 1.6), -1),
                                              ((1.91, -1.0, zc + 3.4), 1), ((-1.91, -1.0, zc + 3.4), -1)], sm)
    return c


def set_gangways(c, v, frame=None):
    """LCI(L) gangways: 0 = stowed (run in on their booms, angled up ~20 deg over the bow), 1 = run out and lowered to
    the beach (~28 deg down).  Keyable."""
    for tag, sgn in (('p', -1), ('s', 1)):
        piv = c.pivots.get('gangway_' + tag)
        if piv is None:
            continue
        up = (math.radians(20), 0, math.radians(-4 * sgn))
        dn = (math.radians(-28), 0, math.radians(-18 * sgn))
        piv.rotation_euler = tuple(a + (b - a) * v for a, b in zip(up, dn))
        if frame is not None:
            piv.keyframe_insert('rotation_euler', frame=frame)
