"""people_garments.py - garment recipes (US and German uniforms) built with people_cloth.

Sources for cut and colour: research/forces.json usKit.clothing (M1941 field jacket: light OD cotton poplin, hip length,
slash pockets; wool OD trousers, gas-impregnated; M1938 canvas leggings over russet service shoes; assault vest) and
germanKit.uniforms (M40/M43 Feldbluse with four pleated/unpleated pockets, M40 trousers, Marschstiefel or ankle boots
with Gamaschen).  Proportions (hem heights, legging height ~10 in, boot shaft ~35 cm) are period-typical values,
interpolated by us where the dossier gives no number.

Every recipe returns (object, covered_mask) where covered_mask marks body vertices hidden under it (deleted from the
body mesh so nothing pokes through).  All objects are in character space with mixamo vertex groups.
"""
import math, random
import numpy as np
from mathutils import Vector
import people_cloth as pc
import people_mat as pm
import people_body as pb

P_ = pb.P
SOLE = 0.022            # shoe sole + heel thickness: the body is lifted by this much so soles stand on z = 0


def _unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


_ss = pc._ss


def _bump(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


# ------------------------------------------------------------------ shared regions
def regions(ctx):
    V = ctx.V
    r = dict(arm=ctx.armw > 0.5, hand=(ctx.hand['L'] + ctx.hand['R']) > 0.3, leg=ctx.legw > 0.5,
             foot=(ctx.foot['L'] + ctx.foot['R']) > 0.45, au=ctx.arm_u(), lu=ctx.leg_u())
    body = np.zeros(len(V), dtype=bool); body[:ctx.nbody] = True
    r['body'] = body
    nh, nt = ctx.bone('Neck')
    nd = _unit(nt - nh)
    r['neck_o'] = nh + nd * 0.025
    return r


def neck_plane(ctx, R, drop=0.8):
    nh, nt = ctx.bone('Neck')
    nd = _unit(nt - nh)
    n = _unit(nd + np.array([0, -1.0, 0]) * drop)
    return R['neck_o'], n


def cuff_planes(ctx, at=0.92):
    out = []
    for side in ('Left', 'Right'):
        h, t = ctx.bone(f'{side}ForeArm')
        out.append((h + (t - h) * at, _unit(t - h)))
    return out


def leg_planes(ctx, at):
    out = []
    for side in ('Left', 'Right'):
        h, t = ctx.bone(f'{side}Leg')
        out.append((h + (t - h) * at, _unit(t - h)))
    return out


# ------------------------------------------------------------------ jackets / tunics
def jacket(ctx, coll, rng, style='us_m41', name='jacket'):
    """US M1941 field jacket (hip length, loose sleeves, bloused over the belt) or German Feldbluse (longer skirt,
    straighter cut)."""
    R = regions(ctx)
    V, z = ctx.V, ctx.z
    us = style.startswith('us')
    zh = ctx.crotch_z + (0.085 if us else 0.0)
    zb = float(ctx.bone('Spine')[0][2]) + 0.01          # belt line
    cuff = 0.92 if us else 0.93
    o_n, n_n = neck_plane(ctx, R, drop=0.85 if us else 0.35)
    in_neck = (V - o_n) @ n_n < 0
    sel = R['body'] & ~R['hand'] & in_neck & np.where(R['arm'], R['au'] < 1 + cuff, z > zh)
    cuts = [(np.array([0, 0, zh]), np.array([0, 0, -1.0])), (o_n, n_n)] + cuff_planes(ctx, cuff)
    au = R['au']
    armness = np.clip(ctx.armw, 0, 1)
    back = _ss(-0.02, 0.06, V[:, 1])
    e_t = 0.013 + 0.017 * _bump(z, zb + 0.075, 0.05) - 0.006 * _bump(z, zb, 0.025) + 0.012 * _ss(zb - 0.02, zh, z) + 0.006 * back
    if not us:
        e_t = 0.012 + 0.008 * _bump(z, zb + 0.06, 0.05) - 0.005 * _bump(z, zb, 0.025) + 0.016 * _ss(zb - 0.02, zh, z) + 0.004 * back
    e_a = 0.016 + 0.006 * _bump(au, 1.0, 0.3) + 0.004 * _ss(1.2, 1.7, au) - 0.008 * _ss(1.78, 1.9, au)
    pit = _bump(armness, 0.5, 0.25)
    ease = e_t * (1 - armness) + e_a * armness + 0.012 * pit
    fields = dict(f_au=np.where(R['arm'], au, -1.0), f_arm=armness, f_z=z.copy())
    ob, used = pc.body_patch(ctx, name, sel, cuts, ease, coll, smooth_it=14, min_frac=0.55, fields=fields)
    fr = random.Random(rng.random())

    sides = {}
    for sd, side in (('L', 'Left'), ('R', 'Right')):
        h1, t1 = ctx.bone(f'{side}Arm'); h2, t2 = ctx.bone(f'{side}ForeArm')
        sides[sd] = (None, _unit(t1 - h1), _unit(t2 - h2))

    def folds(P, N, me):
        au_ = pc.read_attr(me, 'f_au'); arm_ = pc.read_attr(me, 'f_arm'); zz = pc.read_attr(me, 'f_z')
        d = np.zeros(len(P))
        for sd in ('L', 'R'):
            m = (P[:, 0] >= 0) if sd == 'L' else (P[:, 0] < 0)
            _, ua, fa = sides[sd]
            r_up = pc.ring_folds(P, fr, ua, (0.04, 0.075), 4, 0.6)
            r_lo = pc.ring_folds(P, fr, fa, (0.03, 0.06), 4, 0.55)
            hang = pc.hang_folds(P, fr, ua * 0.5 + fa * 0.5, (0.05, 0.09), 3, 0.3)
            ring = np.where(au_ < 1.0, r_up, r_lo)
            amp = 0.0022 + 0.0045 * _bump(au_, 1.0, 0.22) + 0.0055 * _ss(1.45, 1.85, au_) * (1 - _ss(1.86, 1.92, au_))
            d += m * arm_ * (ring * amp + hang * 0.0018)
        t_ring = pc.ring_folds(P, fr, [0, 0, 1], (0.03, 0.06), 4, 0.35)
        t_hang = pc.hang_folds(P, fr, [0, 0, 1], (0.06, 0.12), 4, 0.25)
        bl = _bump(zz, zb + 0.065, 0.045) * (0.0055 if us else 0.004)
        diag = pc.ring_folds(P, fr, [0.7, 0, 0.7], (0.05, 0.09), 2, 0.3) * _bump(arm_, 0.3, 0.3) * 0.003
        d += (1 - arm_) * (t_ring * bl + t_hang * (0.0016 + 0.0025 * _ss(zb, zh, zz))) + diag
        return d

    mat = pm.surface('pe_m41_poplin' if style == 'us_m41' else ('pe_hbt' if style == 'us_hbt' else
                     ('pe_feldgrau_dark' if style == 'de_officer' else 'pe_feldgrau')))
    pc.finish_garment(ctx, ob, folds, thickness=0.0035 if us else 0.004, hem=0.016, mats=[mat])
    ob['pe_part'] = 'jacket'
    return ob, pc.covered(ctx, sel, 2), dict(zh=zh, zb=zb, sel=sel)


def trousers(ctx, coll, rng, style='us_wool', top_z=None, bottom_lu=1.42, name='trousers'):
    R = regions(ctx)
    V, z = ctx.V, ctx.z
    zt = top_z
    lu = R['lu']
    sel = R['body'] & ~R['arm'] & ~R['foot'] & (z < zt) & np.where(R['leg'], lu < bottom_lu, True)
    cuts = [(np.array([0, 0, zt]), np.array([0, 0, 1.0]))] + leg_planes(ctx, bottom_lu - 1)
    us = style.startswith('us')
    tuck = bottom_lu - 0.12            # top of leggings / boot shaft
    e = 0.022 + 0.012 * _ss(0.15, 0.6, lu) * (1 - _ss(1.1, 1.3, lu)) + 0.006 * _bump(lu, 1.0, 0.12)
    e = e + (0.024 if us else 0.012) * _bump(lu, tuck - 0.06, 0.06) * (lu > 0.9)
    e = np.where(lu > tuck - 0.01, 0.006, e)
    e = np.where(R['leg'], e, 0.02)
    fields = dict(f_lu=np.where(R['leg'], lu, -1.0), f_z=z.copy())
    ob, used = pc.body_patch(ctx, name, sel, cuts, e, coll, smooth_it=20, min_frac=0.5, fields=fields)
    fr = random.Random(rng.random())
    axes = {}
    for sd, side in (('L', 'Left'), ('R', 'Right')):
        h1, t1 = ctx.bone(f'{side}UpLeg'); h2, t2 = ctx.bone(f'{side}Leg')
        axes[sd] = (_unit(t1 - h1), _unit(t2 - h2))

    def folds(P, N, me):
        lu_ = pc.read_attr(me, 'f_lu')
        d = np.zeros(len(P))
        for sd in ('L', 'R'):
            m = (P[:, 0] >= 0) if sd == 'L' else (P[:, 0] < 0)
            ul, lg = axes[sd]
            r_up = pc.ring_folds(P, fr, ul, (0.05, 0.09), 4, 0.6)
            r_lo = pc.ring_folds(P, fr, lg, (0.03, 0.055), 4, 0.5)
            hang = pc.hang_folds(P, fr, ul, (0.06, 0.12), 4, 0.25)
            ring = np.where(lu_ < 1.0, r_up, r_lo)
            amp = 0.0025 + 0.005 * _bump(lu_, 1.0, 0.15) + 0.008 * _bump(lu_, tuck - 0.07, 0.07) + 0.004 * _bump(lu_, 0.15, 0.15)
            d += m * (lu_ >= 0) * (ring * amp + hang * 0.0035 * (lu_ < 1.05))
        return d

    mat = pm.surface('pe_wool_od' if us else 'pe_feldgrau')
    pc.finish_garment(ctx, ob, folds, thickness=0.0035, hem=0.0, mats=[mat])
    ob['pe_part'] = 'trousers'
    return ob, pc.covered(ctx, sel, 2), dict(sel=sel)


# ------------------------------------------------------------------ lower-leg lofts (leggings, boot shafts, gaiters)
def leg_tube(ctx, coll, side, s0, s1, ease0, ease1, name, mat, straight=0.45, flare=0.0, front_drop=0.0, nseg=None,
             nrings=None, cap=False, top_flare=0.0):
    """Tube around the shin from Leg-bone param s0 (0 knee .. 1 ankle) to s1."""
    h, t = ctx.bone(f'{side}Leg')
    L = np.linalg.norm(t - h)
    ax = _unit(t - h)
    lod = ctx.lod
    nseg = nseg or {'hero': 28, 'mid': 18, 'crowd': 10}[lod]
    nrings = nrings or {'hero': 16, 'mid': 9, 'crowd': 4}[lod]
    sv = np.linspace(s0, s1, nrings) * L
    m = (ctx.V[:, 0] >= 0) if side == 'Left' else (ctx.V[:, 0] < 0)
    m = m & (ctx.legw > 0.3)
    Rr, th, fr = pc.body_radii(ctx, h, ax, sv, nseg, m, band=0.014)
    Rr = pc.smooth_grid(Rr, 3, 2)
    Rr = Rr * (1 - straight) + Rr.mean(0, keepdims=True) * straight * (Rr.mean() / Rr.mean())
    k = np.linspace(0, 1, nrings)[:, None]
    Rr = Rr + ease0 * (1 - k) + ease1 * k + flare * k ** 6 + top_flare * (1 - k) ** 8
    centres = np.array([h + ax * s for s in sv])
    frames = [fr] * nrings
    P, F, uv = pc.loft_mesh(centres, frames, Rr, th)
    if front_drop:
        # bottom edge dips over the instep at the front (angle 0 = front)
        n = len(th)
        for j in range(n):
            P[(nrings - 1) * n + j] += ax * front_drop * max(0.0, math.cos(th[j])) ** 2
            P[(nrings - 2) * n + j] += ax * front_drop * 0.5 * max(0.0, math.cos(th[j])) ** 2
    W = ctx.weights_at(P, 4, mask=m)
    ob = pc.make_mesh(name, P, F, coll, W=W, uv=uv)
    ob.data.materials.append(mat)
    return ob, (h, ax, L, fr, th, Rr, sv)


def leggings(ctx, coll, rng):
    """M1938 dismounted canvas leggings (forces.json usKit.clothing: khaki canvas, laced up the OUTSIDE over a row of
    hooks, a strap under the instep): ~25 cm tall over the shoe, flared a little at the top where the bloused
    trousers sit on it.  Hooks are blackened steel, the lace a cotton cord; the instep strap is built with the shoe."""
    import people_kit as pk
    obs = []
    lod = ctx.lod
    for side in ('Left', 'Right'):
        ob, info = leg_tube(ctx, coll, side, 0.40, 1.06, 0.013, 0.010, f'legging_{side[0]}', pm.surface('pe_canvas_khaki'),
                            straight=0.5, flare=0.01, front_drop=0.035, top_flare=0.008)
        fr_ = random.Random(rng.random())
        ax_ = info[1]

        def lfolds(P, N, me, fr_=fr_, ax_=ax_):
            # stiff canvas buckles in a few soft vertical / diagonal creases and bags at the ankle
            return pc.hang_folds(P, fr_, ax_, (0.05, 0.09), 3, 0.5) * 0.0016 + \
                pc.ring_folds(P, fr_, ax_, (0.03, 0.05), 3, 0.6) * 0.0008
        pc.finish_garment(ctx, ob, lfolds, thickness=0.002, hem=0.008, pre_subdiv=0)
        obs.append(ob)
        if lod == 'crowd':
            continue
        h, ax, L, fr, th, Rr, sv = info
        _, a, b = fr
        out = 1.0 if side == 'Left' else -1.0
        th_out = math.atan2(-out, 0.0)              # angle of the lateral side (+X left leg, -X right leg)

        def surf(sv_m, ang, lift):
            k = np.interp(sv_m, sv, np.arange(len(sv)))
            i0 = int(min(len(sv) - 2, max(0, math.floor(k)))); f = k - i0
            dang = (th - ang + np.pi) % (2 * np.pi) - np.pi
            j = int(np.argmin(np.abs(dang)))
            r = Rr[i0, j] * (1 - f) + Rr[i0 + 1, j] * f
            d = a * math.cos(ang) + b * math.sin(ang)
            return h + ax * sv_m + d * (r + 0.002 + lift), d
        kit = pk.Kit(ctx, f'legging_kit_{side[0]}')
        nh = 9
        ss = np.linspace(0.47 * L, 0.99 * L, nh)
        lace = []
        for i, sm in enumerate(ss):
            pA, dA = surf(sm, th_out - 0.16, 0.0)      # hook edge
            pB, dB = surf(sm, th_out + 0.16, 0.0)      # eyelet edge
            # hook: a little bent wire standing 4 mm off the canvas, opening downward
            path = np.array([pA - ax * 0.004, pA + dA * 0.004 - ax * 0.002, pA + dA * 0.004 + ax * 0.003])
            P, F = pk.tube_along(path, 0.0011, 5)
            kit.add(P, F, 'pe_blued', anchor=pA)
            P, F = pk.cyl(0.0022, 0.0012, 8, axis='Z')
            P = pk.xform(P, pk.frame_matrix(pB, x=ax, z=dB)) if True else P
            kit.add(P, F, 'pe_blued', anchor=pB)          # eyelet
            lace.append(pA + dA * 0.0045 + ax * 0.002)
            lace.append(pB + dB * 0.002)
        P, F = pk.tube_along(np.array(lace), 0.0014, 5)
        kit.add(P, F, 'pe_cord', anchor=lace[len(lace) // 2])
        ko = kit.build(coll)
        if ko is not None:
            ko['pe_part'] = 'legging_kit'
            obs.append(ko)
    lu = ctx.leg_u()
    cov = (lu > 1.46) & (ctx.legw > 0.5)
    cov[ctx.nbody:] = False
    return obs, cov


def _q(F):
    """Faces (any sizes) -> (n, 4) int array of quads / padded triangles (ngons fanned)."""
    out = []
    for f in F:
        f = list(f)
        if len(f) == 4:
            out.append(f)
        elif len(f) == 3:
            out.append(f + [f[-1]])
        else:
            for k in range(1, len(f) - 1):
                out.append([f[0], f[k], f[k + 1], f[k + 1]])
    return np.array(out, dtype=np.int64)


def _sole(outline_l, outline_r, z0, thk):
    """Closed sole slab from the left / right outline (heel -> toe), bottom heights z0 (per outline point)."""
    loop = np.vstack([outline_l, outline_r[::-1]])
    zz = np.concatenate([z0, z0[::-1]])
    n = len(loop)
    bot = np.column_stack([loop[:, 0], loop[:, 1], zz])
    top = bot + [0, 0, thk]
    P = np.vstack([bot, top])
    F = [[j, (j + 1) % n, n + (j + 1) % n, n + j] for j in range(n)]
    cb = len(P); P = np.vstack([P, bot.mean(0)]); ct = len(P); P = np.vstack([P, top.mean(0)])
    for j in range(n):
        j2 = (j + 1) % n
        F.append([j2, j, cb, cb])
        F.append([n + j, n + j2, ct, ct])
    return P, np.array(F)


def shoes(ctx, coll, rng, style='us_service', shaft_s=None):
    """Loft along the foot (heel -> toe) on a flat sole.  style: us_service (russet ankle shoe), de_jackboot
    (Marschstiefel: + shaft to below the knee), de_ankle (Schnuerschuh, used with gaiters)."""
    obs = []
    lod = ctx.lod
    nseg = {'hero': 24, 'mid': 16, 'crowd': 8}[lod]
    nr = {'hero': 18, 'mid': 11, 'crowd': 6}[lod]
    # US: russet service shoe, ROUGH-OUT (flesh side out, forces.json usKit), composition sole with a welt;
    # German: blackened, greased leather, hobnailed sole
    mat = pm.surface('pe_roughout' if style == 'us_service' else 'pe_leather_black')
    sole = pm.surface('pe_sole')
    for side in ('Left', 'Right'):
        m = ((ctx.V[:, 0] >= 0) if side == 'Left' else (ctx.V[:, 0] < 0))
        fm = m & (ctx.foot['L' if side == 'Left' else 'R'] > 0.3) | (m & (ctx.z < ctx.ankle_z + 0.03) & (ctx.legw > 0.5))
        fm[ctx.nbody:] = False
        Vf = ctx.V[fm]
        heel = Vf[np.argmax(Vf[:, 1])]
        toe = Vf[np.argmin(Vf[:, 1])]
        ax = _unit([toe[0] - heel[0], toe[1] - heel[1], 0.0])
        lat = np.cross(ax, [0, 0, 1.0])                 # horizontal, perpendicular
        Lf = float((toe - heel) @ ax)
        rel = Vf - heel
        t = rel @ ax / Lf
        xl = rel @ lat
        ts = np.linspace(-0.02, 1.03, nr)
        cx, hw, top = [], [], []
        for tv in ts:
            mm = np.abs(t - tv) < 0.06
            if mm.sum() < 3:
                mm = np.abs(t - tv) < 0.15
            cx.append((xl[mm].max() + xl[mm].min()) / 2)
            hw.append((xl[mm].max() - xl[mm].min()) / 2)
            top.append(Vf[mm][:, 2].max())
        cx, hw, top = map(np.array, (cx, hw, top))
        # shoe shape: smooth the foot profile; the toe box is rounded and a little roomy; ankle-high upper
        for arr in (cx, hw, top):
            for _ in range(3):
                arr[1:-1] = (arr[:-2] + 2 * arr[1:-1] + arr[2:]) / 4
        ankle_top = ctx.ankle_z + (0.045 if style == 'us_service' else 0.05)
        top = np.maximum(top + 0.008, np.where(ts < 0.42, ankle_top - (ts / 0.42) ** 3 * 0.04, 0))
        toe_h = SOLE + (0.047 if style == 'us_service' else 0.042)        # a roomy, rounded GI toe box
        top = np.where(ts > 0.8, toe_h + (top - toe_h) * _ss(1.03, 0.75, ts), top)
        top = np.maximum(top, np.where(ts > 0.8, toe_h * (0.55 + 0.45 * np.sqrt(np.clip((1.04 - ts) / 0.24, 0, 1))), 0))
        hw = hw + 0.008
        hw = hw * np.where(ts < 0.05, 0.75 + 5 * np.clip(ts + 0.02, 0, 0.05), 1.0)
        # rounded toe in plan (super-ellipse cap), not a point
        q = np.clip((ts - 0.88) / 0.15, 0, 1)
        hw = hw * (1 - q ** 2.6) ** (1 / 2.6) + 0.004 * (q > 0.99)
        th = np.linspace(-np.pi, np.pi, nseg, endpoint=False)
        # toe spring: the forefoot sole curves up ~1.2 cm at the tip (a worn, broken-in shoe)
        spring = 0.012 * _ss(0.72, 1.03, ts) ** 1.6
        P = []
        for i, tv in enumerate(ts):
            c = heel + ax * (tv * Lf) + lat * cx[i]
            zc0 = SOLE * 0.8 + spring[i]
            h = top[i] - zc0
            for a in th:
                ca, sa = math.cos(a), math.sin(a)
                n_ = 2.6
                x = math.copysign(abs(ca) ** (2 / n_), ca) * hw[i]
                zz = (math.copysign(abs(sa) ** (2 / 3.2), sa) * 0.5 + 0.5) * h
                P.append(c + lat * x + np.array([0, 0, zc0 + zz - c[2]]))
        P = np.array(P)
        n = len(th)
        F = []
        for i in range(nr - 1):
            for j in range(n):
                j2 = (j + 1) % n
                F.append([i * n + j, (i + 1) * n + j, (i + 1) * n + j2, i * n + j2])
        F = np.array(F)
        P, F = pc.cap_rings(P, F, n, 0)
        P, F = pc.cap_rings(P, F, n, 1)
        nU = len(P)
        # welt + sole slab: outline 4 mm outside the upper, toe spring, heel block
        outL, outR = [], []
        for i, tv in enumerate(ts):
            c = heel + ax * (tv * Lf) + lat * cx[i]
            w = hw[i] + 0.0045
            outL.append((c + lat * w)[:2]); outR.append((c - lat * w)[:2])
        outL, outR = np.array(outL), np.array(outR)
        Ps, Fs = _sole(outL, outR, spring, SOLE)
        F = np.vstack([F, Fs + nU])
        P = np.vstack([P, Ps])
        mat_i = np.zeros(len(F), dtype=int)
        mat_i[-len(Fs):] = 1
        parts_extra = []
        if style in ('us_service', 'de_ankle') and lod != 'crowd':
            # laces: five crossings over the instep, cord tied at the top
            import people_kit as pk
            Pl, Fl = [], []
            idx = [int(np.argmin(np.abs(ts - t))) for t in np.linspace(0.30, 0.56, 5)]
            ey = []
            for i in idx:
                c = heel + ax * (ts[i] * Lf) + lat * cx[i]
                ztop = top[i] + 0.0015
                ey.append((c + lat * hw[i] * 0.34 + [0, 0, ztop - c[2] - 0.003], c - lat * hw[i] * 0.34 + [0, 0, ztop - c[2] - 0.003]))
            for j in range(len(ey) - 1):
                for a_, b_ in ((ey[j][0], ey[j + 1][1]), (ey[j][1], ey[j + 1][0])):
                    mid = (a_ + b_) / 2 + [0, 0, 0.0025]
                    Pp, Ff = pk.tube_along(np.array([a_, mid, b_]), 0.0016, 5)
                    Fl.append(_q(Ff) + sum(len(x) for x in Pl) + len(P)); Pl.append(Pp)
            # bow
            c0 = (ey[0][0] + ey[0][1]) / 2 + [0, 0, 0.004]
            for sx in (1, -1):
                loop = np.array([c0, c0 + lat * sx * 0.012 + ax * 0.006 + [0, 0, 0.003], c0 + lat * sx * 0.018 - ax * 0.004,
                                 c0 + lat * sx * 0.004 - ax * 0.002, c0])
                Pp, Ff = pk.tube_along(loop, 0.0015, 5)
                Fl.append(_q(Ff) + sum(len(x) for x in Pl) + len(P)); Pl.append(Pp)
                tail = np.array([c0, c0 + lat * sx * 0.006 + ax * 0.012 - [0, 0, 0.004], c0 + lat * sx * 0.01 + ax * 0.024 - [0, 0, 0.012]])
                Pp, Ff = pk.tube_along(tail, 0.0014, 4)
                Fl.append(_q(Ff) + sum(len(x) for x in Pl) + len(P)); Pl.append(Pp)
            P = np.vstack([P] + Pl)
            F = np.vstack([F] + Fl)
            mat_i = np.concatenate([mat_i, np.full(sum(len(f) for f in Fl), 2)])
        if style == 'us_service' and lod != 'crowd':
            # M1938 legging instep strap: a webbing band passing under the arch
            i = int(np.argmin(np.abs(ts - 0.36)))
            c = heel + ax * (ts[i] * Lf) + lat * cx[i]
            ring = []
            for a in np.linspace(-1.9, 1.9, 15):
                x = math.sin(a) * (hw[i] + 0.006)
                zz = (0.5 - 0.5 * math.cos(a)) * 0.0 + (1 - abs(math.sin(a))) * 0.0
                ring.append(c + lat * x + np.array([0, 0, -c[2] + (top[i] * 0.55 if abs(a) > 1.2 else -0.001) * (abs(a) / 1.9) ** 2 - 0.001]))
            ring = np.array(ring)
            import people_kit as pk
            Pp, Ff = pk.tube_along(ring, 0.0022, 6)
            Ff = _q(Ff)
            F = np.vstack([F, Ff + len(P)]); P = np.vstack([P, Pp])
            mat_i = np.concatenate([mat_i, np.full(len(Ff), 3)])
        W = ctx.weights_at(P, 4, mask=fm)
        # the upper gets subdivision; sole / laces / strap stay crisp in their own object
        fu = mat_i == 0
        used_u = np.unique(F[fu].ravel()); used_s = np.unique(F[~fu].ravel())
        mu = -np.ones(len(P), dtype=np.int64); mu[used_u] = np.arange(len(used_u))
        ms = -np.ones(len(P), dtype=np.int64); ms[used_s] = np.arange(len(used_s))
        so = pc.make_mesh(f'sole_{side[0]}', P[used_s], ms[F[~fu]], coll, W=W[used_s], mat_idx=mat_i[~fu] - 1)
        for mm_ in (sole, pm.surface('pe_cord'), pm.surface('pe_web')):
            so.data.materials.append(mm_)
        try:
            so.data.set_sharp_from_angle(angle=math.radians(40))
        except Exception:
            pass
        so['pe_part'] = 'shoe'
        obs.append(so)
        ob = pc.make_mesh(f'shoe_{side[0]}', P[used_u], mu[F[fu]], coll, W=W[used_u])
        ob.data.materials.append(mat)
        sd = ob.modifiers.new('Subdivision', 'SUBSURF'); sd.levels = 1 if lod != 'crowd' else 0
        sd.render_levels = 2 if lod == 'hero' else 1
        ob['pe_part'] = 'shoe'
        obs.append(ob)
        if style == 'de_jackboot':
            sh, info = leg_tube(ctx, coll, side, shaft_s or 0.12, 1.02, 0.020, 0.012, f'bootshaft_{side[0]}', mat,
                                straight=0.6, flare=0.0)
            # concertina wrinkles at the ankle
            me = sh.data
            Pp, Nn = pc.mesh_arrays(me)
            h0, axl, L, frm, thh, Rr, sv = info
            s = (Pp - h0) @ axl / L
            wr = np.sin(s * 2 * np.pi / 0.07 + np.sin(np.arctan2((Pp - h0) @ frm[2], (Pp - h0) @ frm[1]) * 2)) * _bump(s, 0.8, 0.14)
            Pp += Nn * (wr * 0.003)[:, None]
            me.vertices.foreach_set('co', Pp.ravel()); me.update()
            pc.finish_garment(ctx, sh, None, thickness=0.003, hem=0.006, pre_subdiv=0)
            obs.append(sh)
    lu = ctx.leg_u()
    cov = ((ctx.foot['L'] + ctx.foot['R']) > 0.4) | ((ctx.z < ctx.ankle_z + 0.02) & (ctx.legw > 0.5))
    if style == 'de_jackboot':
        cov |= (lu > 1 + (shaft_s or 0.12) + 0.05) & (ctx.legw > 0.5)
    cov[ctx.nbody:] = False
    return obs, cov


def assault_vest(ctx, coll, rng, info, name='vest'):
    """'Jacket/vest, assault' (forces.json usKit.clothing): OD canvas vest over the field jacket, issued days before
    D-Day to the first-wave units of the 1st, 4th and 29th Divisions and the Rangers.  Big pockets are added in
    people_gear.us_gear(vest_pockets=True)."""
    R = regions(ctx)
    V, z = ctx.V, ctx.z
    zb = info['zb']
    zl = zb - 0.11
    o_n, n_n = neck_plane(ctx, R, drop=1.6)
    o_n = o_n - np.array([0, 0, 0.01])
    in_neck = (V - o_n) @ n_n < 0
    sel = R['body'] & (ctx.armw < 0.18) & in_neck & (z > zl) & ~R['hand']
    # arm holes: cut a little into the shoulder so the vest sits inside the sleeve head
    cuts = [(np.array([0, 0, zl]), np.array([0, 0, -1.0])), (o_n, n_n)]
    back = _ss(-0.02, 0.06, V[:, 1])
    e = 0.024 + 0.014 * _bump(z, zb + 0.075, 0.05) + 0.004 * back - 0.004 * _bump(z, zb, 0.03)
    ob, used = pc.body_patch(ctx, name, sel, cuts, e, coll, smooth_it=16, min_frac=0.7, fields=dict(f_z=z.copy()))
    fr = random.Random(rng.random())

    def folds(P, N, me):
        zz = pc.read_attr(me, 'f_z')
        return pc.hang_folds(P, fr, [0, 0, 1], (0.06, 0.12), 3, 0.3) * 0.002 + \
            pc.ring_folds(P, fr, [0, 0, 1], (0.04, 0.07), 3, 0.4) * 0.002 * _bump(zz, zb + 0.06, 0.06)
    pc.finish_garment(ctx, ob, folds, thickness=0.003, hem=0.014, hem_bulge=0.0018, mats=[pm.surface('pe_canvas')])
    ob['pe_part'] = 'vest'
    return ob


# ------------------------------------------------------------------ jacket details (collar, closure, pockets, straps)
def _loops(me):
    """Boundary loops of a mesh as ordered vertex-index lists."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    nbr = {}
    for e in bm.edges:
        if e.is_boundary:
            a, b = e.verts[0].index, e.verts[1].index
            nbr.setdefault(a, []).append(b); nbr.setdefault(b, []).append(a)
    bm.free()
    seen, loops = set(), []
    for s in nbr:
        if s in seen:
            continue
        loop, prev, cur = [s], None, s
        seen.add(s)
        while True:
            nx = [n for n in nbr[cur] if n != prev and n not in seen]
            if not nx:
                break
            prev, cur = cur, nx[0]
            loop.append(cur); seen.add(cur)
        loops.append(loop)
    return loops


def jacket_details(ctx, coll, rng, jk, info, style='us_m41', name='jacket_det'):
    """Collar, front closure (placket + buttons), pockets with flaps, shoulder straps - placed on the jacket surface.
    US M1941: lie-down shirt collar, zip + buttoned storm flap, two slanted hip pockets with flaps, epaulettes.
    German M40/M43 (forces.json germanKit Tunic): stand-and-fall collar with collar tabs, five front buttons, four
    patch pockets with flaps (pleated on the M40), shoulder straps."""
    import people_kit as pk
    import people_gear as pgr
    lod = ctx.lod
    us = style.startswith('us')
    cloth = 'pe_m41_poplin' if style == 'us_m41' else ('pe_hbt' if style == 'us_hbt' else
                                                        ('pe_feldgrau_dark' if style == 'de_officer' else 'pe_feldgrau'))
    btn_mat = 'pe_leather_brown' if us else 'pe_fg_paint'
    kit = pk.Kit(ctx, name)
    me = jk.data
    P, N = pc.mesh_arrays(me)
    bvh, _ = pc.surface_bvh([jk], drop_arms=False)
    zb, zh = info['zb'], info['zh']
    nh, nt = ctx.bone('Neck')
    up = _unit(nt - nh)
    # ---- collar along the neckline loop
    loops = _loops(me)
    if loops:
        neck = max(loops, key=lambda l: P[l][:, 2].mean())
        L = np.array(neck)
        c0 = P[L].mean(0)
        ang = np.arctan2(P[L][:, 0] - c0[0], -(P[L][:, 1] - c0[1]))       # 0 = centre front, + = left
        order = np.argsort(np.where(ang < 0, ang + 2 * np.pi, ang))       # start just left of the front, go round
        L = L[order]
        ang = ang[order]
        gap = 0.22 if us else 0.12                                          # the collar is open at the throat
        keep = np.abs(ang) > gap
        L = L[keep]; ang = ang[keep]
        Q = P[L]
        c = c0
        n = len(Q)
        rows = []
        tall = 0.034 if us else 0.040
        for k, (q, nr, a) in enumerate(zip(Q, N[L], ang)):
            rad = q - c; rad[2] = 0; rad = _unit(rad) if np.linalg.norm(rad) > 1e-6 else np.array([0, -1.0, 0])
            front = max(0.0, math.cos(a)) ** 4                               # 1 at the collar points
            r0 = q + nr * 0.002
            r1 = q + up * tall * (1 - 0.55 * front) + rad * 0.004
            fall = (0.042 + 0.045 * front) if us else (0.028 + 0.012 * front)
            side = np.cross(up, rad) * (0.02 * front * np.sign(a))          # points spread apart a little
            r2 = r1 + rad * (0.012 + 0.02 * front) - up * fall + nr * 0.004 + side
            rows.append((r0, r1, r2))
        rings = [np.array([rw[i] for rw in rows]) for i in range(3)]
        # lay the falling part onto the jacket
        for i in range(n):
            loc, nr_, idx, d = bvh.find_nearest(Vector(rings[2][i]))
            if loc is not None:
                rings[2][i] = np.array(loc) + np.array(nr_) * 0.005
        Pc, Fc = pk.loft_rings(rings, closed=False)
        kit.add(Pc, Fc, cloth)
        Pc2 = Pc.copy()
        kit.add(Pc2 + np.vstack([N[L] * -0.001] * 3), [f[::-1] for f in Fc], cloth)
        if not us:
            # collar tabs (Litzen): two small patches at the collar front
            for sx in (-1, 1):
                i = int(np.argmin([np.linalg.norm(q - (c + np.array([0.035 * sx, -0.06, 0]))) for q in rings[2]]))
                p = rings[2][i]
                Pt, Ft = pk.softbox((0.03, 0.002, 0.045), 0.001, 1)
                kit.add(pgr.place(Pt, Ft, p, N[L][i]), Ft, 'pe_litzen_back', anchor=p)
                # Litzen: two grey-white woven bars with a dark centre stripe (forces.json germanKit Tunic)
                for bx in (-0.007, 0.007):
                    Pl, Fl = pk.softbox((0.0048, 0.0016, 0.038), 0.0006, 1)
                    kit.add(pgr.place(Pl + [bx, -0.0018, 0.0], Fl, p, N[L][i]), Fl, 'pe_litzen', anchor=p)
        if not us:
            # breast eagle (Brustadler), machine-woven grey on a field-grey backing, above the right breast pocket
            loc, nrm, idx_, d_ = bvh.ray_cast(Vector((-0.085, -0.6, zh + 0.33)), Vector((0, 1, 0)), 1.0)
            if loc is not None:
                pe_ = np.array(loc); ne_ = np.array(nrm)
                # (abstracted at this size: spread wings swept up, body, small wreath below)
                for sx in (-1, 1):
                    for k_, (ln, ang, dz) in enumerate(((0.040, 12, 0.004), (0.032, 4, -0.002))):
                        Pw_, Fw_ = pk.softbox((ln, 0.0016, 0.0055 - k_ * 0.001), 0.0007, 1)
                        cs, sn = math.cos(math.radians(ang)), math.sin(math.radians(ang))
                        Pw_ = Pw_ @ np.array([[cs, 0, sn * sx], [0, 1, 0], [-sn * sx, 0, cs]]).T
                        kit.add(pgr.place(Pw_ + [sx * (ln / 2 + 0.004), -0.0012, dz], Fw_, pe_, ne_), Fw_, 'pe_litzen', anchor=pe_)
                Pb_, Fb_ = pk.softbox((0.007, 0.0018, 0.016), 0.0008, 1)
                kit.add(pgr.place(Pb_ + [0, -0.0012, 0.0], Fb_, pe_, ne_), Fb_, 'pe_litzen', anchor=pe_)
                Pr_, Fr_ = pk.torus(0.0065, 0.0012, 12, 4)
                Pr_ = Pr_[:, [0, 2, 1]]
                kit.add(pgr.place(Pr_ + [0, -0.0012, -0.016], Fr_, pe_, ne_), Fr_, 'pe_litzen', anchor=pe_)
    # ---- front closure line + buttons
    zt = float(P[:, 2][np.abs(P[:, 0]) < 0.02].max()) - (0.10 if us else 0.06)
    pts = [np.array([0.0 if us else 0.0, -0.5, z]) for z in np.linspace(zt, zh + 0.01, 12)]
    surf_pts = []
    for p in pts:
        loc, nr, idx, d = bvh.ray_cast(Vector(p), Vector((0, 1, 0)), 1.0)
        if loc is not None:
            surf_pts.append((np.array(loc), np.array(nr)))
    if len(surf_pts) > 3:
        path = np.array([s[0] for s in surf_pts]); nrm = np.array([s[1] for s in surf_pts])
        if us:
            Pp, Fp = pc.ribbon(path + nrm * 0.002 + [0.012, 0, 0], nrm, 0.045, 0.003)
            kit.add(Pp, Fp, cloth)
        nb = 5
        for k in range(nb):
            t = (k + 0.5) / nb if us else k / (nb - 1) * 0.92 + 0.02
            i = min(len(path) - 1, int(t * (len(path) - 1)))
            if abs(path[i][2] - zb) < 0.04:
                continue
            Pb, Fb = pk.cyl(0.0085, 0.004, 12, axis='Y')
            kit.add(pgr.place(Pb, Fb, path[i] + nrm[i] * (0.006 if us else 0.002) + [0.012 if us else 0, 0, 0], nrm[i]),
                    Fb, btn_mat, anchor=path[i])
    # ---- pockets
    if us:
        specs = [(sx, zb - 0.075, 0.15, 0.13, 22 * sx) for sx in (-1, 1)]      # slanted hip pockets
    else:
        specs = [(sx, zb + 0.20, 0.12, 0.14, 0) for sx in (-1, 1)] + [(sx, zb - 0.10, 0.165, 0.18, 0) for sx in (-1, 1)]
    for sx, z, w, h, tilt in specs:
        o = np.array([0.095 * sx if not us else 0.10 * sx, -0.5, z])
        loc, nr, idx, d = bvh.ray_cast(Vector(o), Vector((0, 1, 0)), 1.0)
        if loc is None:
            continue
        p, n = np.array(loc), np.array(nr)
        upv = (math.sin(math.radians(tilt)), 0, math.cos(math.radians(tilt)))
        if not us:
            Pk, Fk = pk.softbox((w, 0.010, h), 0.004, 1, 0.004)
            kit.add(pgr.place(Pk + [0, -0.004, -h / 2], Fk, p, n, upv), Fk, cloth, anchor=p)
            if style != 'de_m43':
                Pl, Fl = pk.softbox((0.03, 0.006, h * 0.95), 0.002, 1)
                kit.add(pgr.place(Pl + [0, -0.012, -h / 2], Fl, p, n, upv), Fl, cloth, anchor=p)    # box pleat
        flap_h = 0.05 if us else 0.055
        Pf, Ff = pk.softbox((w * 1.04, 0.006, flap_h), 0.003, 1)
        if not us:
            # scalloped flap: pull the lower centre down
            m = (Pf[:, 2] < 0)
            Pf[m, 2] -= 0.012 * np.clip(1 - np.abs(Pf[m, 0]) / (w * 0.5), 0, 1)
        kit.add(pgr.place(Pf + [0, -0.012, -flap_h / 2 + 0.005], Ff, p, n, upv), Ff, cloth, anchor=p)
        Pb, Fb = pk.cyl(0.008, 0.004, 12, axis='Y')
        kit.add(pgr.place(Pb + [0, -0.016, -flap_h + 0.008], Fb, p, n, upv), Fb, btn_mat, anchor=p)
    # ---- shoulder straps / epaulettes
    sh = {s: ctx.bone(f'{s}Arm')[0] for s in ('Left', 'Right')}
    for side, sx in (('Left', 1), ('Right', -1)):
        a = np.array([0.075 * sx, float(nh[1]) + 0.01, float(nh[2]) + 0.04])
        b = np.array([sh[side][0] - 0.01 * sx, float(sh[side][1]), float(sh[side][2]) + 0.09])
        path, nr = pc.project_path(bvh, [a, b], 0.004, 10)
        Ps, Fs = pc.ribbon(path, nr, 0.045 if us else 0.042, 0.004)
        kit.add(Ps, Fs, cloth if us else 'pe_feldgrau_dark')
        Pb, Fb = pk.cyl(0.0075, 0.004, 12, axis='Y')
        kit.add(pgr.place(Pb, Fb, path[1] + nr[1] * 0.006, nr[1]), Fb, btn_mat, anchor=path[1])
        if not us and lod == 'hero':
            # white infantry piping (Waffenfarbe) along the strap edge
            # ~2 mm cord sewn round the edge of the field-grey strap: two thin lines, barely proud of the cloth
            for e in (-1, 1):
                side_v = np.cross(_unit(path[-1] - path[0]), nr[3])
                Pp, Fp = pc.ribbon(path[1:] + side_v * e * 0.0205 + nr[1:] * 0.0004, nr[1:], 0.0022, 0.0042)
                kit.add(Pp, Fp, 'pe_piping')
    ob = kit.build(coll, subsurf=1)
    ob['pe_part'] = 'jacket_details'
    return ob
