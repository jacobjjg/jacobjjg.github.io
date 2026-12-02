"""people_gear.py - helmets and personal equipment (US and German) for people.py.

Sources: research/forces.json usKit.helmetsAndMarkings / clothing / equipment and germanKit (helmet M35/M40/M42,
Y-straps, pouches, bread bag, canteen, gas-mask canister, entrenching tool, bayonet).  Dimensions are period values
(M1 helmet shell about 28 x 24 cm; M1923 cartridge belt 10 pockets; M1910 canteen; M7 assault gas-mask bag;
US Navy two-cell life belt with two CO2 cylinders; SCR-300 about 43 x 28 x 18 cm) - ours where the dossier gives none.

Helmets are separate objects bone-parented to mixamorig:Head; all web gear on the body is one Kit mesh per man,
skinned (each item borrows the skin weights of its attachment point), so it follows the body in motion.

Round 2b (measured against refs dday/barge.jpg, spr016, spr010):
  * M1 helmet: half-axes 0.130 x 0.1125 m (28 x 24 cm over the brim; it was 30.9 x 29.3 cm with net and rim and
    gave helmet / shoulder width 0.51-0.56 against 0.37-0.46 in the photograph), brow ring 1.6 cm above the eyes,
    no backward tilt, a thinner rolled rim; the inner-tube band only at hero LOD and tight on the shell (at mid LOD
    it read as a second brim).
  * haversack, assault-jacket back pouches and front pockets, meat-can pouch, medical pouches: people_kit.bag
    (flat sides, flap, straps, buckles, sag); small belt pouches flatter with tighter corners; rolls: people_kit.roll.
  * life belt: flat by default (1.5 cm; a quarter are inflated, 3.4 cm), riding unevenly, skinned to Hips / Spine*
    with the jacket's own weights (it was a rigid ring on one bone standing off a crouched man).
"""
import bpy, math, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import people_body as pb
import people_cloth as pc
import people_kit as pk
import people_mat as pm

P_ = pb.P


def _u(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


# ====================================================================== surface placement helpers
class Surf:
    """Outer surface of the clothed torso (BVH over garment meshes) + ray placement around the torso axis."""

    def __init__(self, ctx, objs):
        self.ctx = ctx
        self.bvh, self.P = pc.surface_bvh(objs)

    def hit(self, z, theta_deg, x0=0.0, y0=None, out=0.0):
        """Point on the surface at height z, direction theta (0 = front/-Y, 90 = character's left/+X, 180 = back)."""
        if y0 is None:
            y0 = self.centre_y(z)
        th = math.radians(theta_deg)
        d = np.array([math.sin(th), -math.cos(th), 0.0])
        o = np.array([x0, y0, z]) + d * 0.6
        loc, nrm, idx, dist = self.bvh.ray_cast(Vector(o), Vector(-d), 1.0)
        if loc is None:
            return np.array([x0, y0, z]) + d * 0.15, d
        n = np.array(nrm)
        if n.dot(d) < 0:
            n = -n
        return np.array(loc) + n * out, n

    def centre_y(self, z):
        f, _ = self._ray(np.array([0, -1.0, z]), np.array([0, 1.0, 0]))
        b, _ = self._ray(np.array([0, 1.0, z]), np.array([0, -1.0, 0]))
        return (f[1] + b[1]) / 2 if f is not None and b is not None else 0.0

    def _ray(self, o, d):
        loc, nrm, idx, dist = self.bvh.ray_cast(Vector(o), Vector(d), 2.0)
        return (np.array(loc) if loc else None), nrm

    def ring(self, z, n=48, out=0.004, y0=None):
        y0 = self.centre_y(z) if y0 is None else y0
        pts, nrm = [], []
        for k in range(n):
            p, nr = self.hit(z, 360.0 * k / n, 0.0, y0, out)
            pts.append(p); nrm.append(nr)
        return np.array(pts), np.array(nrm)


def place(P, F, origin, normal, up=(0, 0, 1)):
    """Put a part (built with its back on the XZ plane facing -Y... i.e. local -Y = away from body) on a surface point:
    local +Y -> into the body (-normal), local +Z -> up projected on the surface."""
    n = _u(normal)
    z = np.asarray(up, float); z = z - n * z.dot(n); z = _u(z)
    M = pk.frame_matrix(origin, y=-n, z=z)
    return pk.xform(P, M)


# ====================================================================== belts and bands
def band(surf, z, width, thick, out=0.003, n=64, lobes=0, front_gap=0.0):
    """A belt ring hugging the surface at height z: rings at z +- width/2, thickness outward. lobes>0 makes a
    tube-like rubber cell profile (life belt)."""
    rings = []
    zs = [z - width / 2, z - width / 4, z, z + width / 4, z + width / 2]
    base = []
    for zz in zs:
        p, nr = surf.ring(zz, n, out)
        base.append((p, nr))
    # monotone: use the max radius of the rings so the belt does not dip into folds
    cy = surf.centre_y(z)
    rad = np.array([np.hypot(p[:, 0], p[:, 1] - cy) for p, _ in base]).max(0)
    rad = (np.roll(rad, 1) + 2 * rad + np.roll(rad, -1)) / 4
    th = np.radians(np.arange(n) * 360.0 / n)
    dirs = np.stack([np.sin(th), -np.cos(th), np.zeros(n)], 1)
    prof = [(-0.5, 0.0), (-0.5, 1.0), (-0.25, 1.0), (0.0, 1.0), (0.25, 1.0), (0.5, 1.0), (0.5, 0.0)]
    if lobes:
        prof = [(-0.5, 0.0), (-0.47, 0.6), (-0.38, 0.95), (-0.25, 1.0), (-0.12, 0.9), (0.0, 0.75), (0.12, 0.9),
                (0.25, 1.0), (0.38, 0.95), (0.47, 0.6), (0.5, 0.0)]
    for dz, dr in prof:
        r = rad + dr * thick
        rings.append(np.stack([dirs[:, 0] * r, cy + dirs[:, 1] * r, np.full(n, z + dz * width)], 1))
    P, F = pk.loft_rings(rings, True)
    # close the inside (inner wall) so it reads as solid from below/above
    m = n
    k = len(rings)
    for j in range(m):
        j2 = (j + 1) % m
        F.append([(k - 1) * m + j, (k - 1) * m + j2, j2, j])
    return P, F, (rad, cy, th)


def band_point(info, z, theta_deg, out):
    rad, cy, th = info
    n = len(rad)
    i = int(round(math.radians(theta_deg % 360) / (2 * math.pi) * n)) % n
    a = math.radians(theta_deg)
    d = np.array([math.sin(a), -math.cos(a), 0])
    return np.array([0, cy, z]) + d * (rad[i] + out), d


# ====================================================================== US M1 helmet
def _m1_shell_pt(phi, a, R):
    """M1 shell point. phi azimuth (0 front, +left), a elevation 0 (rim) .. pi/2 (crown). R: dict of dims."""
    ca, sa = math.cos(a), math.sin(a)
    r = max(ca, 0.0) ** 0.72
    x = math.sin(phi) * R['b'] * r
    y = -math.cos(phi) * R['a'] * r
    z = R['H'] * sa
    # lower edge: sides and back come down over the ears and nape; front brim is highest
    drop = R['side'] * math.sin(phi) ** 2 + R['back'] * max(0.0, -math.cos(phi)) ** 2
    z -= drop * (1 - sa) ** 2.2
    # brim flare at the rim (front a little visor, back flares out)
    fl = (1 - min(1.0, a / 0.20)) ** 2 * (R['flare'] + R['visor'] * max(0.0, math.cos(phi)) ** 3)
    x += math.sin(phi) * fl
    y += -math.cos(phi) * fl
    return np.array([x, y, z])


def head_frame(ctx):
    """Helmet frame on the head: origin at the brow-ring centre, +Z up the head bone, -Y forward."""
    B = pb.base_mesh()
    V = ctx.V
    le = V[B['vg']['helper-l-eye']].mean(0); re = V[B['vg']['helper-r-eye']].mean(0)
    ec = (le + re) / 2
    hv = V[:ctx.nbody][(ctx.headw[:ctx.nbody] > 0.6) & (V[:ctx.nbody, 2] > ec[2] - 0.02)]
    crown = hv[:, 2].max()
    back = hv[:, 1].max()
    front = ec[1] - 0.02
    # round 2b: the brow ring sits 1.6 cm above the eyes (was 2.4: the helmet rode high like a hat)
    o = np.array([0.0, (front + back) / 2 + 0.006, ec[2] + 0.016])
    return o, crown, hv


def helmet_us(ctx, coll, rng, marking=None, net=True, strap='hang', name='helmet'):
    """M1 steel helmet + liner, chin straps (unbuckled and hanging, or looped over the rear brim), camouflage net
    (forces.json: 'Large-mesh or small-mesh nets very common in the ETO'), markings:
      '29id' blue-grey monad on the front; 'ranger2'/'ranger5' orange diamond on the back (+ 'officer' bar);
      'medic' red cross on white disc front, sides, back; 'officer' white vertical bar on the back; 'nco' horizontal."""
    lod = ctx.lod
    o, crown, hv = head_frame(ctx)
    # round 2b: the M1 shell is about 28 cm long and 24 cm wide OVER the brim (the round-1/2 shell measured
    # 30.9 x 29.3 cm with net and rim - the review's 'toy-soldier heads'): half-axes without the brim flare
    R = dict(a=0.130, b=0.1125, H=max(0.150, crown - o[2] + 0.030), side=0.030, back=0.024, flare=0.007, visor=0.006)
    nphi = {'hero': 72, 'mid': 40, 'crowd': 16}[lod]
    na = {'hero': 22, 'mid': 12, 'crowd': 5}[lod]
    phis = np.linspace(0, 2 * math.pi, nphi, endpoint=False)
    als = np.linspace(0.0, math.pi / 2 * 0.985, na)
    rings = [np.array([_m1_shell_pt(ph, a, R) for ph in phis]) for a in als]
    P, F = pk.loft_rings(rings, True)
    P, F = pc.cap_rings(P, np.array(F), nphi, 1)
    F = [list(f) for f in F]
    # orientation: tilt the helmet slightly back (worn high on the forehead) and put it on the head
    M = Matrix.Translation(Vector(o)) @ Matrix.Rotation(math.radians(-1 + rng.uniform(-4, 5)), 4, 'X') @ \
        Matrix.Rotation(math.radians(rng.uniform(-3, 3)), 4, 'Y')
    kit = pk.Kit(ctx, name)
    sh = pk.xform(P, M)
    kit.add(sh, F, 'pe_od_paint', bone='Head')
    # inner surface: the liner (fibre, OD) 7 mm inside, visible under the brim
    inner = [np.array([_m1_shell_pt(ph, a, {**R, 'a': R['a'] - 0.007, 'b': R['b'] - 0.007, 'H': R['H'] - 0.007,
                                            'flare': 0.0, 'visor': 0.0}) for ph in phis]) for a in als[:max(3, na // 3)]]
    Pi, Fi = pk.loft_rings(inner, True)
    Fi = [f[::-1] for f in Fi]
    kit.add(pk.xform(Pi, M), Fi, 'pe_rubber_od', bone='Head')
    # the stainless rim, rolled: a tube along the edge (joins shell and liner)
    rim = (rings[0] + inner[0]) / 2 if False else rings[0] * 1.0
    seg = 6 if lod == 'hero' else 4
    Pr, Fr = pk.tube_along(np.vstack([rim, rim[:1]]), 0.0024, seg, caps=False)
    kit.add(pk.xform(Pr, M), Fr, 'pe_od_paint', bone='Head')
    # chinstrap bails and straps
    for sx in (-1, 1):
        ph = math.pi / 2 * sx + (0.12 * sx)     # slightly behind the ear line
        bail = _m1_shell_pt(ph, 0.02, R)
        bail_w = pk.xform(bail[None], M)[0]
        Pb, Fb = pk.softbox((0.006, 0.018, 0.022), 0.002)
        kit.add(Pb + bail_w + [sx * 0.003, 0, -0.008], Fb, 'pe_parker', bone='Head')
        if strap == 'hang':
            pts = [bail_w + [0, 0, -0.012], bail_w + [sx * 0.012, -0.015, -0.07], bail_w + [sx * 0.018, -0.005, -0.13 - rng.uniform(0, 0.02)]]
        elif strap == 'chin':
            chin = np.array([0, o[1] - 0.085, o[2] - 0.155])
            pts = [bail_w + [0, 0, -0.012], bail_w * 0.5 + chin * 0.5 + [sx * 0.045, 0, 0], chin + [sx * 0.01, 0, 0]]
        else:       # looped over the rear brim
            back = pk.xform(_m1_shell_pt(math.pi, 0.03, R)[None], M)[0]
            pts = [bail_w + [0, 0, -0.01], bail_w * 0.5 + back * 0.5 + [sx * 0.04, 0.03, 0.0], back + [sx * 0.01, 0.006, 0.0]]
        path = np.array(pts)
        # resample smooth
        tt = np.linspace(0, 1, 10)
        path = np.array([(1 - t) ** 2 * path[0] + 2 * (1 - t) * t * path[1] + t * t * path[2] for t in tt])
        nr = np.tile([sx * 1.0, 0, 0], (len(path), 1))
        Ps, Fs = pc.ribbon(path, nr, 0.019, 0.0015)
        kit.add(Ps, Fs, 'pe_web', bone='Head')
        if strap == 'hang' and sx == 1:
            Pq, Fq = pk.softbox((0.004, 0.024, 0.03), 0.002)
            kit.add(Pq + path[-1] + [0.002, 0, -0.01], Fq, 'pe_parker', bone='Head')
    band = rng.random() < (0.35 if net else 0.12)
    if band and lod == 'hero':
        # a band cut from an inner tube round the crown, for tucking in foliage / scrim.  Round 2b: hero only and
        # tight on the shell - standing 9 mm off at mid LOD it read as a second brim half-way up the helmet
        ab = 0.42 + rng.uniform(-0.05, 0.05)
        Rb = {**R, 'a': R['a'] + 0.005, 'b': R['b'] + 0.005, 'H': R['H'] + 0.004}
        path = np.array([_m1_shell_pt(ph, ab, Rb) for ph in np.append(phis, phis[:1])])
        cen = np.array([0.0, 0.0, path[:, 2].mean()])
        nr = path - cen; nr[:, 2] = 0; nr /= np.linalg.norm(nr, axis=1, keepdims=True)
        Pbd, Fbd = pc.ribbon(path, nr, 0.013, 0.0025)
        kit.add(pk.xform(Pbd, M), Fbd, 'pe_rubber_black', bone='Head')
    shell_obj = kit.build(coll, subsurf=1)
    shell_obj['pe_part'] = 'helmet'
    out = [shell_obj]
    # net: an offset shell with a diamond-mesh cutout shader, hanging a little below the rim
    if net and lod != 'crowd':
        nets = []
        # the net is pulled over the shell and its edge TUCKED UNDER the rim into the liner (not hanging over the
        # eyes); it touches the shell in places and stands off up to ~8 mm where it bunches
        als2 = np.concatenate([[-0.06, -0.03], np.linspace(0.0, math.pi / 2 * 0.985, na)])
        R2 = {**R, 'a': R['a'] + 0.0035, 'b': R['b'] + 0.0035, 'H': R['H'] + 0.003}
        ph0 = rng.uniform(0, 6.28); ph1 = rng.uniform(0, 6.28)
        rings2 = []
        for a in als2:
            ring = []
            for ph in phis:
                if a >= 0:
                    bunch = 0.5 + 0.5 * math.sin(3 * ph + ph0 + 4 * a) * math.sin(5 * ph - ph1 + 7 * a)
                    q0 = _m1_shell_pt(ph, a, R)
                    q1 = _m1_shell_pt(ph, a, R2)
                    p = q0 + (q1 - q0) * (0.45 + 2.0 * max(0.0, bunch) ** 2)
                else:
                    p0 = _m1_shell_pt(ph, 0.0, R2)
                    inward = np.array([-p0[0], -p0[1], 0.0]); inward /= max(1e-9, np.linalg.norm(inward))
                    p = p0 + inward * (-a * 0.22) + np.array([0, 0, a * 0.05])
                ring.append(p)
            rings2.append(np.array(ring))
        Pn, Fn = pk.loft_rings(rings2, True)
        uv = []
        for f in Fn:
            for k in f:
                i, j = k // nphi, k % nphi
                uv.append([j / nphi * 2 * math.pi * 0.135, (als2[i]) * 0.155])
        me = bpy.data.meshes.new(name + '_net')
        me.from_pydata(pk.xform(Pn, M).tolist(), [], Fn)
        ul = me.uv_layers.new(name='UVMap')
        ul.data.foreach_set('uv', np.array(uv, dtype=np.float32).ravel())
        me.polygons.foreach_set('use_smooth', np.ones(len(Fn), dtype=bool))
        me.materials.append(net_material())
        no = bpy.data.objects.new(name + '_net', me)
        coll.objects.link(no)
        # British large- (~4 cm) or small-mesh (~2 cm) net (forces.md section 4)
        no['pe_net_cell'] = 0.040 if rng.random() < 0.55 else 0.020
        no.add_rest_position_attribute = True
        pc.set_weights(no, np.tile(np.eye(len(pb.weight_matrix()[1]), dtype=np.float32)[pb.weight_matrix()[1].index(P_ + 'Head')],
                                   (len(me.vertices), 1)))
        no['pe_part'] = 'helmet_net'
        out.append(no)
    # markings: small curved patches on the shell
    marks = []
    if marking:
        for mk in marking:
            for ph, a, w, h, mat in _marking_spots(mk):
                marks.append((ph, a, w, h, mat))
    if marks:
        mk_kit = pk.Kit(ctx, name + '_marks')
        for ph, a, w, h, mat in marks:
            Pm, Fm, uvm = _patch(R, ph, a, w, h, 0.0009)
            mk_kit.add(pk.xform(Pm, M), Fm, mat, bone='Head')
            mk_kit.parts[-1] = mk_kit.parts[-1] + (uvm,)
        mo = _build_with_uv(mk_kit, coll)
        mo['pe_part'] = 'helmet_marks'
        out.append(mo)
    return out


def _marking_spots(mk):
    """(phi, elevation, width m, height m, material) for each painted mark."""
    if mk == '29id':
        return [(0.0, 0.45, 0.045, 0.045, insignia_mat('monad'))]
    if mk in ('ranger2', 'ranger5'):
        return [(math.pi, 0.42, 0.075, 0.06, insignia_mat('diamond' + mk[-1]))]
    if mk == 'medic':
        return [(ph, 0.5, 0.075, 0.075, insignia_mat('cross')) for ph in (0.0, math.pi / 2, math.pi, -math.pi / 2)]
    if mk == 'officer':
        return [(math.pi, 0.5, 0.022, 0.09, insignia_mat('white'))]
    if mk == 'nco':
        return [(math.pi, 0.5, 0.09, 0.022, insignia_mat('white'))]
    return []


def _patch(R, phi0, a0, w, h, lift, n=10):
    """A curved n x n patch on the shell centred at (phi0, a0) spanning w (around) x h (up), plus UVs 0..1."""
    rr = R['b'] * max(math.cos(a0), 0.2) ** 0.72
    P, F, uv = [], [], []
    for i in range(n):
        for j in range(n):
            u, v = i / (n - 1), j / (n - 1)
            ph = phi0 + (u - 0.5) * w / max(0.05, rr)
            a = a0 + (v - 0.5) * h / R['H']
            p = _m1_shell_pt(ph, a, {**R, 'a': R['a'] + lift, 'b': R['b'] + lift, 'H': R['H'] + lift})
            P.append(p)
    for i in range(n - 1):
        for j in range(n - 1):
            F.append([i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1])
    uvp = [[(k // n) / (n - 1), (k % n) / (n - 1)] for k in range(n * n)]
    for f in F:
        for k in f:
            uv.append(uvp[k])
    return np.array(P), F, np.array(uv)


def _build_with_uv(kit, coll):
    ob = kit.build(coll)
    uv = np.vstack([p[4] for p in kit.parts])
    l = ob.data.uv_layers.new(name='UVMap')
    l.data.foreach_set('uv', uv.astype(np.float32).ravel())
    return ob


def insignia_mat(kind):
    """Painted helmet markings drawn procedurally in UV space (0..1 patch)."""
    name = 'pe_mark_' + kind
    m = bpy.data.materials.get(name)
    if m is not None and m.get('pe_built'):
        return m
    m, _ = pm._get(name)
    nb = pm.NB(m)
    uv = nb.n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(uv.outputs[0], sep.inputs[0])
    u = nb.math('SUBTRACT', sep.outputs['X'], 0.5)
    v = nb.math('SUBTRACT', sep.outputs['Y'], 0.5)
    r = nb.math('SQRT', nb.math('ADD', nb.math('MULTIPLY', u, u), nb.math('MULTIPLY', v, v)))
    disc = nb.smooth(r, 0.5, 0.47)
    paint = (0.07, 0.068, 0.045)
    if kind == 'monad':
        # 29th Division: blue and grey yin-yang (forces.json usKit 29th Infantry Division)
        s_ = nb.math('ADD', nb.math('MULTIPLY', nb.math('SINE', nb.math('MULTIPLY', v, 6.2832)), 0.18), u)
        half = nb.smooth(s_, -0.01, 0.01)
        col = nb.mix(half, (0.035, 0.07, 0.16), (0.23, 0.24, 0.24))
        alpha = disc
    elif kind.startswith('diamond'):
        d = nb.math('ADD', nb.math('ABSOLUTE', u), nb.math('ABSOLUTE', v))
        alpha = nb.smooth(d, 0.5, 0.47)
        col = (0.60, 0.26, 0.03)
        # battalion numeral as a few black strokes (segment style) - '2' or '5'
        segs = {'2': [(0, .2, .1, .03), (.08, .07, .03, .1), (0, 0, .1, .03), (-.08, -.07, .03, .1), (0, -.2, .1, .03)],
                '5': [(0, .2, .1, .03), (-.08, .07, .03, .1), (0, 0, .1, .03), (.08, -.07, .03, .1), (0, -.2, .1, .03)]}[kind[-1]]
        ink = None
        for cx, cy, hw, hh in segs:
            inx = nb.math('MULTIPLY', nb.smooth(nb.math('ABSOLUTE', nb.math('SUBTRACT', u, cx * 0.9)), hw * 0.9, hw * 0.9 - 0.01),
                          nb.smooth(nb.math('ABSOLUTE', nb.math('SUBTRACT', v, cy * 0.9)), hh * 0.9, hh * 0.9 - 0.01))
            ink = inx if ink is None else nb.math('MAXIMUM', ink, inx)
        col = nb.mix(ink, col, (0.01, 0.01, 0.01))
    elif kind == 'cross':
        arm1 = nb.math('MULTIPLY', nb.smooth(nb.math('ABSOLUTE', u), 0.11, 0.1), nb.smooth(nb.math('ABSOLUTE', v), 0.33, 0.32))
        arm2 = nb.math('MULTIPLY', nb.smooth(nb.math('ABSOLUTE', v), 0.11, 0.1), nb.smooth(nb.math('ABSOLUTE', u), 0.33, 0.32))
        cr = nb.math('MAXIMUM', arm1, arm2)
        col = nb.mix(cr, (0.62, 0.60, 0.55), (0.40, 0.02, 0.015))
        alpha = disc
    else:   # 'white' bar: full patch
        col = (0.62, 0.61, 0.57)
        alpha = nb.math('MULTIPLY', nb.smooth(nb.math('ABSOLUTE', u), 0.5, 0.47), nb.smooth(nb.math('ABSOLUTE', v), 0.5, 0.47))
    vec = pm._seeded(nb)
    wear = nb.smooth(nb.noise(220.0, 5, 0.6, vec=vec), 0.66, 0.72)
    col = nb.mix(wear, col, paint)
    col, rough, wet = pm._grime_layers(nb, col, 0.55, vec, 'steel')
    nb.set('Base Color', col)
    nb.set('Roughness', rough)
    nb.set('Alpha', alpha)
    try:
        m.surface_render_method = 'DITHERED'
    except Exception:
        pass
    return m


def net_material():
    """Helmet net: diamond mesh cords (alpha cut-out, bump), hessian scrim tufts here and there."""
    m, new = pm._get('pe_helmet_net')
    if not new:
        return m
    nb = pm.NB(m)
    uv = nb.n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(uv.outputs[0], sep.inputs[0])
    u, v = sep.outputs['X'], sep.outputs['Y']
    # cell size per helmet (object property pe_net_cell, metres; large or small British mesh)
    freq = nb.math('DIVIDE', 6.2832, nb.math('MAXIMUM', nb.attr('pe_net_cell'), 0.01))
    a = nb.math('MULTIPLY', nb.math('ADD', u, v), freq)
    b = nb.math('MULTIPLY', nb.math('SUBTRACT', u, v), freq)
    jit = nb.math('MULTIPLY', nb.noise(30.0, 3, vec=uv.outputs[0]), 1.2)
    ca = nb.math('ABSOLUTE', nb.math('SINE', nb.math('ADD', a, jit)))
    cb = nb.math('ABSOLUTE', nb.math('SINE', nb.math('ADD', b, jit)))
    cord = nb.math('MAXIMUM', nb.smooth(ca, 0.16, 0.06), nb.smooth(cb, 0.16, 0.06))
    knots = nb.math('MULTIPLY', nb.smooth(ca, 0.3, 0.1), nb.smooth(cb, 0.3, 0.1))
    cord = nb.math('MAXIMUM', cord, knots)
    scrim = nb.smooth(nb.noise(9.0, 4, 0.6, vec=uv.outputs[0]), 0.66, 0.70)
    alpha = nb.math('MAXIMUM', cord, scrim)
    # ragged lower edge (v < 0 = below the rim)
    edge = nb.smooth(nb.math('ADD', v, nb.math('MULTIPLY', nb.noise(40.0, 2, vec=uv.outputs[0]), 0.004)), -0.010, -0.007)
    alpha = nb.math('MULTIPLY', alpha, edge)
    col = nb.mix(scrim, (0.095, 0.085, 0.05), (0.16, 0.13, 0.08))
    vec = pm._seeded(nb)
    col, rough, wet = pm._grime_layers(nb, col, 0.9, vec, 'web')
    nb.set('Base Color', col)
    nb.set('Roughness', rough)
    nb.set('Alpha', alpha)
    nb.set('Normal', nb.bump(nb.math('ADD', ca, cb), 0.6, 0.002))
    return m


# ====================================================================== German helmet
def _m40_pt(phi, a, R):
    """Stahlhelm M35/M40/M42: dome (a >= 0) then the flared skirt (a < 0: -1 .. 0 down the skirt)."""
    cf = math.cos(phi)
    if a >= 0:
        ca, sa = math.cos(a), math.sin(a)
        r = max(ca, 0.0) ** 0.62
        return np.array([math.sin(phi) * R['b'] * r, -cf * R['a'] * r, R['H'] * sa])
    t = -a           # 0 at the brow step .. 1 at the edge
    front = max(0.0, cf) ** 1.5
    back = max(0.0, -cf) ** 1.2
    L = R['skirt'] * (1 - 0.66 * front + 0.22 * back)
    flare = R['flare'] * (0.6 + 1.1 * front + 0.7 * back)
    # step: a small outward kink at the start of the visor/skirt
    rr = 1.0 + R['step'] * min(1.0, t * 6) + flare * t ** 1.8
    zz = -L * t * (1 - 0.6 * front)
    return np.array([math.sin(phi) * R['b'] * rr, -cf * R['a'] * rr, zz])


def helmet_de(ctx, coll, rng, model='m40', cover=None, name='helmet'):
    lod = ctx.lod
    o, crown, hv = head_frame(ctx)
    R = dict(a=0.130, b=0.114, H=max(0.13, crown - o[2] + 0.03), skirt=0.085, flare=0.17, step=0.032)
    nphi = {'hero': 72, 'mid': 40, 'crowd': 16}[lod]
    na = {'hero': 16, 'mid': 9, 'crowd': 4}[lod]
    ns = {'hero': 8, 'mid': 5, 'crowd': 2}[lod]
    phis = np.linspace(0, 2 * math.pi, nphi, endpoint=False)
    als = list(np.linspace(-1.0, 0.0, ns, endpoint=False)) + list(np.linspace(0.0, math.pi / 2 * 0.985, na))
    rings = [np.array([_m40_pt(ph, a, R) for ph in phis]) for a in als]
    P, F = pk.loft_rings(rings, True)
    P, F = pc.cap_rings(P, np.array(F), nphi, 1)
    M = Matrix.Translation(Vector(o + np.array([0, 0.004, 0.008]))) @ Matrix.Rotation(math.radians(rng.uniform(-3, 4)), 4, 'X')
    kit = pk.Kit(ctx, name)
    kit.add(pk.xform(P, M), [list(f) for f in F], 'pe_fg_paint', bone='Head')
    # rolled edge (M35/M40) or raw (M42): a tube along the skirt edge
    edge = rings[0]
    rr = 0.0028 if model != 'm42' else 0.0012
    Pr, Fr = pk.tube_along(np.vstack([edge, edge[:1]]), rr, 6 if lod == 'hero' else 4, caps=False)
    kit.add(pk.xform(Pr, M), Fr, 'pe_fg_paint', bone='Head')
    # inner liner band (leather) visible under the skirt
    inner = [np.array([_m40_pt(ph, a, {**R, 'a': R['a'] - 0.008, 'b': R['b'] - 0.008}) for ph in phis]) for a in (-0.4, 0.0, 0.15)]
    Pi, Fi = pk.loft_rings(inner, True)
    kit.add(pk.xform(Pi, M), [f[::-1] for f in Fi], 'pe_leather_brown', bone='Head')
    # air-vent lugs on both sides
    for sx in (-1, 1):
        p = _m40_pt(math.pi / 2 * sx * 0.92, 0.18, R)
        Pv, Fv = pk.cyl(0.006, 0.006, 10, axis='X')
        kit.add(pk.xform(Pv + p + [sx * 0.002, 0, 0], M), Fv, 'pe_fg_paint', bone='Head')
    # chinstrap: leather, mostly worn under the chin or hanging
    for sx in (-1, 1):
        p = pk.xform(_m40_pt(math.pi / 2 * sx, -0.3, R)[None], M)[0]
        chin = np.array([0, o[1] - 0.075, o[2] - 0.15])
        path = np.array([p + [-sx * 0.004, 0, 0], p * 0.5 + chin * 0.5 + [sx * 0.04, 0.01, 0], chin])
        tt = np.linspace(0, 1, 8)
        path = np.array([(1 - t) ** 2 * path[0] + 2 * (1 - t) * t * path[1] + t * t * path[2] for t in tt])
        Ps, Fs = pc.ribbon(path, np.tile([sx * 1.0, 0, 0], (len(path), 1)), 0.016, 0.002)
        kit.add(Ps, Fs, 'pe_leather_black', bone='Head')
    ob = kit.build(coll, subsurf=1)
    ob['pe_part'] = 'helmet'
    out = [ob]
    if cover in ('wire', 'net') and lod != 'crowd':
        # chicken wire / net for foliage: same trick as the US net
        als2 = np.linspace(-0.6, math.pi / 2 * 0.985, na + 4)
        R2 = {**R, 'a': R['a'] + 0.005, 'b': R['b'] + 0.005, 'H': R['H'] + 0.005}
        rings2 = [np.array([_m40_pt(ph, a, R2) for ph in phis]) for a in als2]
        Pn, Fn = pk.loft_rings(rings2, True)
        uv = []
        for f in Fn:
            for k in f:
                i, j = k // nphi, k % nphi
                uv.append([j / nphi * 2 * math.pi * 0.125, als2[i] * 0.14])
        me = bpy.data.meshes.new(name + '_net')
        me.from_pydata(pk.xform(Pn, M).tolist(), [], Fn)
        ul = me.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv', np.array(uv, dtype=np.float32).ravel())
        me.polygons.foreach_set('use_smooth', np.ones(len(Fn), dtype=bool))
        me.materials.append(net_material())
        no = bpy.data.objects.new(name + '_net', me); coll.objects.link(no)
        no.add_rest_position_attribute = True
        W = np.zeros((len(me.vertices), len(pb.weight_matrix()[1])), dtype=np.float32)
        W[:, pb.weight_matrix()[1].index(P_ + 'Head')] = 1
        pc.set_weights(no, W)
        out.append(no)
    return out


# ====================================================================== US web gear
def _pouch(size, flap=True, puff=0.003, snap=True, lod='hero'):
    """Canvas pouch with its back on y = 0, front toward -Y (local), centred in x, top at z = 0."""
    seg = 2 if lod == 'hero' else 1
    # round 2b: flatter and tighter-cornered (they were inflated pillows): less puff, a smaller corner radius
    P, F = pk.softbox(size, min(0.006, size[1] * 0.25), seg + 1 if lod == 'hero' else seg, puff * 0.6 + size[1] * 0.04)
    P = P + [0, -size[1] / 2, -size[2] / 2]
    P[:, 1] *= 1.0 + 0.18 * np.clip(-P[:, 2] / size[2] - 0.5, -0.5, 0.5)       # the load sits at the bottom
    parts = [(P, F)]
    if flap and lod != 'crowd':
        Pf, Ff = pk.softbox((size[0] * 1.04, 0.004, size[2] * 0.42), 0.0018, 1)
        Pf = Pf + [0, -size[1] - 0.002, -size[2] * 0.21 + 0.003]
        parts.append((Pf, Ff))
        if snap:
            Ps, Fs = pk.cyl(0.0045, 0.004, 10, axis='Y')
            parts.append((Ps + [0, -size[1] - 0.006, -size[2] * 0.36], Fs))
    return parts


def _put(kit, parts, origin, normal, mat, anchor=None, up=(0, 0, 1), mats=None, k=6, offset=None):
    """Place parts ((P, F) or the (P, F, role) of people_kit.bag: straps get the web material, buckles steel)."""
    for i, part in enumerate(parts):
        P, F = part[0], part[1]
        role = part[2] if len(part) > 2 else None
        m = (mats[i] if mats and i < len(mats) else mat)
        if role == 'strap':
            m = 'pe_web'
        elif role == 'buckle':
            m = 'pe_parker'
        if offset is not None:
            P = P + np.asarray(offset, dtype=float)
        kit.add(place(P, F, origin, normal, up), F, m, anchor=origin if anchor is None else anchor, k=k)


def torso_dims(ctx):
    lh = ctx.bone('LeftArm')[0]
    sh_z = float(lh[2])
    return dict(sh_z=sh_z, sh_x=float(abs(lh[0])), chest_z=sh_z - 0.17, neck=ctx.bone('Neck')[0])


def us_gear(ctx, coll, rng, surf, opt, name='kit'):
    """US equipment on one Kit mesh.  opt keys (bool unless noted):
       belt ('cartridge'|'pistol'|'bar'), suspenders, canteen, first_aid, bayonet, etool ('m1910'|'m1943'),
       gasmask, lifebelt ('waist'|'chest'), bandolier, pack ('haversack'|'radio'|'medic'|None), mapcase, binocs,
       holster, demo (int: Hagensen packs), vest_pockets, mortar_bags, brassard (medic)."""
    lod = ctx.lod
    kit = pk.Kit(ctx, name)
    T = torso_dims(ctx)
    zb = opt['zb']
    belt = opt.get('belt', 'cartridge')
    web = 'pe_web'
    # ---- belt
    bw = 0.072 if belt != 'pistol' else 0.058
    Pb, Fb, binfo = band(surf, zb, bw, 0.006, out=0.004, n=64 if lod != 'crowd' else 24)
    kit.add(Pb, Fb, web)
    # buckle
    p, n = band_point(binfo, zb, 0, 0.007)
    kit.add(place(*pk.softbox((0.05, 0.006, 0.05), 0.003), p, n), pk.softbox((0.05, 0.006, 0.05), 0.003)[1], 'pe_parker', anchor=p)
    # ---- belt pockets
    rad, cy, th = binfo
    if belt in ('cartridge', 'bar'):
        if belt == 'cartridge':
            size, count, gap = (0.068, 0.034, 0.085), 5, 0.004
        else:
            size, count, gap = (0.085, 0.04, 0.13), 3, 0.006
        for sx in (1, -1):
            ang = 7.0 + 360 * 0.04 / (2 * math.pi * rad.mean())
            for k in range(count):
                a = ang * sx
                p, n = band_point(binfo, zb + 0.03, a, 0.006)
                _put(kit, _pouch(size, lod=lod), p, n, web)
                ang += 360 * (size[0] + gap) / (2 * math.pi * rad.mean())
    # ---- suspenders (M1936): front belt -> over the shoulders -> crossed at the back
    if opt.get('suspenders'):
        for sx in (1, -1):
            f0, _ = band_point(binfo, zb + 0.03, 20 * sx, 0.004)
            pts = [f0, np.array([0.085 * sx, f0[1] - 0.01, T['chest_z']]),
                   np.array([0.105 * sx, float(T['neck'][1]) + 0.01, T['sh_z'] + 0.06]),
                   np.array([0.06 * sx, float(T['neck'][1]) + 0.12, T['sh_z'] - 0.08]),
                   np.array([-0.04 * sx, 0.14, T['chest_z'] - 0.1]),
                   band_point(binfo, zb + 0.03, 180 - 25 * sx, 0.004)[0]]
            path, nr = pc.project_path(surf.bvh, pts, 0.005, 60 if lod != 'crowd' else 12)
            Ps, Fs = pc.ribbon(path, nr, 0.032, 0.002)
            kit.add(Ps, Fs, web)
    # ---- canteen at the right hip, toward the back
    if opt.get('canteen', True):
        p, n = band_point(binfo, zb - 0.035, -128, 0.004)
        Pc, Fc = pk.softbox((0.14, 0.075, 0.18), 0.03, 2 if lod == 'hero' else 1, 0.004)
        Pc = Pc + [0, -0.0375, -0.09]
        kit.add(place(Pc, Fc, p, n), Fc, 'pe_canvas_khaki', anchor=p)
        Pk, Fk = pk.cyl(0.014, 0.02, 10)
        kit.add(place(Pk + [0.035, -0.04, 0.005], Fk, p, n), Fk, 'pe_parker', anchor=p)
    # ---- first-aid pouch front left by the buckle
    if opt.get('first_aid', True):
        p, n = band_point(binfo, zb - 0.03, 12 if belt != 'pistol' else 25, 0.006)
        _put(kit, _pouch((0.10, 0.04, 0.085), lod=lod), p, n, web)
    # ---- bayonet on the left hip
    if opt.get('bayonet', True):
        p, n = band_point(binfo, zb - 0.01, 100, 0.01)
        Pk_, Fk_ = pk.softbox((0.026, 0.014, 0.30), 0.006, 1)
        Pk_ = Pk_ + [0, -0.007, -0.15]
        up = (0.0, 0.25, 1.0)
        kit.add(place(Pk_, Fk_, p, n, up), Fk_, 'pe_od_paint', anchor=p)
        Ph, Fh = pk.softbox((0.024, 0.02, 0.11), 0.006, 1)
        kit.add(place(Ph + [0, -0.01, 0.055], Fh, p, n, up), Fh, 'pe_leather_brown', anchor=p)
    # ---- entrenching tool on the back
    et = opt.get('etool', 'm1910')
    if et and opt.get('pack') not in ('radio',):
        z0 = zb - 0.06 if opt.get('pack') != 'haversack' else T['chest_z'] - 0.27
        p, n = surf.hit(z0, 180 + rng.uniform(-12, 12), out=0.004)
        if opt.get('pack') == 'haversack':
            p = p + n * 0.10
        Pe, Fe = pk.softbox((0.17, 0.05, 0.24), 0.02, 2 if lod == 'hero' else 1, 0.003)
        kit.add(place(Pe + [0, -0.025, -0.08], Fe, p, n), Fe, web, anchor=p)
        if et == 'm1910':
            Ph, Fh = pk.cyl(0.013, 0.20, 8)
            kit.add(place(Ph + [0, -0.03, 0.12], Fh, p, n), Fh, 'pe_walnut', anchor=p)
            Pt, Ft = pk.cyl(0.012, 0.09, 8, axis='X')
            kit.add(place(Pt + [0, -0.03, 0.22], Ft, p, n), Ft, 'pe_walnut', anchor=p)
    # ---- haversack M1928 on the upper back
    if opt.get('pack') == 'haversack':
        # round 2 (LOOK.md R7: the back view must read as a loaded man): the packed haversack stands 15 cm off the
        # back from the shoulders to the belt, the meat-can pouch on its flap, a rolled raincoat under the top flap
        p, n = surf.hit(T['chest_z'] - 0.05, 180, out=0.003)
        # round 2b: a flat-sided canvas pack with a flap, two straps that cut in and the load sagged to the bottom
        # (people_kit.bag) instead of a rounded pillow; the meat-can pouch is a small flat bag on its flap
        br = random.Random(rng.random())
        _put(kit, pk.bag((0.30, 0.135, 0.42), flap=0.38, straps=2, sag=0.14, puff=0.014, rng=br, lod=lod), p, n,
             'pe_canvas', offset=(0, 0, 0.09))
        _put(kit, pk.bag((0.19, 0.05, 0.19), flap=0.45, straps=1, sag=0.10, puff=0.006, rng=br, lod=lod), p, n,
             'pe_canvas_khaki', offset=(0, -0.150, -0.10))
        if rng.random() < 0.7:
            Pr_, Fr_ = pk.roll(0.058, 0.37, 10 if lod != 'crowd' else 7, rng=br)
            kit.add(place(Pr_ + [0, -0.085, 0.125], Fr_, p, n), Fr_, 'pe_rubber_od', anchor=p)
    # ---- SCR-300 radio on the back with whip antenna
    if opt.get('pack') == 'radio':
        p, n = surf.hit(T['chest_z'] - 0.05, 180, out=0.004)
        Pr, Fr = pk.softbox((0.30, 0.18, 0.44), 0.008, 2 if lod == 'hero' else 1)
        kit.add(place(Pr + [0, -0.09, -0.16], Fr, p, n), Fr, 'pe_od_paint', anchor=p)
        Pr2, Fr2 = pk.softbox((0.30, 0.19, 0.18), 0.006, 1)
        kit.add(place(Pr2 + [0, -0.095, -0.48], Fr2, p, n), Fr2, 'pe_od_paint', anchor=p)
        base = place(np.array([[0.11, -0.12, 0.07]]), [], p, n)[0]
        ant = np.array([base + [0, 0.02 * i / 10, 0.09 * i] + [0.005 * i, 0, 0] for i in range(11)])
        Pa, Fa = pk.tube_along(ant, np.linspace(0.006, 0.0025, len(ant)), 6)
        kit.add(Pa, Fa, 'pe_parker', anchor=p)
        for sx in (-1, 1):
            pts = [p + [0.1 * sx, 0, 0.15], np.array([0.1 * sx, float(T['neck'][1]), T['sh_z'] + 0.06]),
                   surf.hit(T['chest_z'], 25 * sx)[0], band_point(binfo, zb, 25 * sx, 0)[0]]
            path, nr = pc.project_path(surf.bvh, pts, 0.006, 40)
            Ps, Fs = pc.ribbon(path, nr, 0.04, 0.003)
            kit.add(Ps, Fs, web)
    # ---- medic: two medical pouches on a yoke at the front hips
    if opt.get('pack') == 'medic':
        for sx in (-1, 1):
            p, n = band_point(binfo, zb - 0.03, 55 * sx, 0.008)
            _put(kit, pk.bag((0.17, 0.075, 0.20), flap=0.5, straps=1, sag=0.12, puff=0.006,
                             rng=random.Random(rng.random()), lod=lod), p, n, 'pe_canvas_khaki')
            pts = [p + [0, 0, 0.1], surf.hit(T['chest_z'], 22 * sx)[0], np.array([0.1 * sx, float(T['neck'][1]), T['sh_z'] + 0.06]),
                   np.array([0.0, 0.15, T['sh_z'] - 0.12])]
            path, nr = pc.project_path(surf.bvh, pts, 0.006, 40)
            Ps, Fs = pc.ribbon(path, nr, 0.03, 0.002)
            kit.add(Ps, Fs, web)
    # ---- bandolier over the left shoulder to the right hip
    if opt.get('bandolier'):
        pts = [np.array([0.11, float(T['neck'][1]), T['sh_z'] + 0.06]), surf.hit(T['chest_z'], 15)[0],
               surf.hit(zb + 0.08, -35)[0], surf.hit(zb, -95)[0], surf.hit(T['chest_z'] - 0.05, -160)[0],
               np.array([0.11, float(T['neck'][1]) + 0.03, T['sh_z'] + 0.05])]
        path, nr = pc.project_path(surf.bvh, pts, 0.008, 70 if lod != 'crowd' else 14)
        Ps, Fs = pc.ribbon(path, nr, 0.05, 0.003)
        kit.add(Ps, Fs, 'pe_canvas_khaki')
        for i in (14, 20, 26, 32, 38, 44):
            if lod == 'crowd':
                break
            q = path[i]; nr_ = nr[i]
            t = path[i + 1] - path[i - 1]
            Pp, Fp = pk.softbox((0.045, 0.024, 0.07), 0.008, 1, 0.003)
            kit.add(place(Pp + [0, -0.012, 0], Fp, q, nr_, up=t), Fp, 'pe_canvas_khaki', anchor=q)
    # ---- M7 assault gas mask bag on the chest, neck strap and body strap
    if opt.get('gasmask'):
        z0 = T['chest_z'] - 0.02
        p, n = surf.hit(z0, 8 + rng.uniform(-6, 10), out=0.004)
        n2 = _u(n + np.array([0, 0, -0.25]))
        Pg, Fg = pk.softbox((0.20, 0.085, 0.215), 0.035, 3 if lod == 'hero' else 1, 0.014)
        kit.add(place(Pg + [0, -0.05, -0.08], Fg, p, n2), Fg, 'pe_rubber_black', anchor=p)
        # closure flap and snaps
        Pf, Ff = pk.softbox((0.17, 0.006, 0.05), 0.004, 1)
        kit.add(place(Pf + [0, -0.092, 0.0], Ff, p, n2), Ff, 'pe_rubber_black', anchor=p)
        for sx in (-1, 1):
            top = place(np.array([[0.10 * sx, -0.03, 0.04]]), [], p, n2)[0]
            pts = [top, np.array([0.075 * sx, float(T['neck'][1]) - 0.03, T['sh_z'] + 0.05]),
                   np.array([0.0, float(T['neck'][1]) + 0.07, T['sh_z'] + 0.06])]
            path, nr = pc.project_path(surf.bvh, pts, 0.006, 24)
            Ps, Fs = pc.ribbon(path, nr, 0.022, 0.002)
            kit.add(Ps, Fs, web)
        Pb2, Fb2, _ = band(surf, z0 - 0.15, 0.022, 0.003, out=0.006, n=48 if lod != 'crowd' else 16)
        kit.add(Pb2, Fb2, web)
    # ---- inflatable life belt (US Navy two-cell; worn round the waist - forces.json usKit.equipment)
    lb = opt.get('lifebelt')
    if lb:
        z0 = zb + 0.075 if lb == 'waist' else T['chest_z'] - 0.06
        # round 2: the two-cell belt is a broad double roll round the waist (about 8.5 cm deep, 3 cm thick flat,
        # 4.5 cm when a man has fired the CO2 cylinders - a third of them here): it has to read from behind at 30 m
        # round 2b: beside the references the round-2 belt was a stiff tyre standing off the body.  Most belts are
        # flat (not inflated: 1.5 cm, two flat cells lying on the cloth), a quarter are blown up (3.4 cm); the belt
        # rides unevenly (it dips at the back and one side) and is skinned to the TORSO bones only (Hips / Spine*,
        # the jacket's own weights without legs and arms), so it bends with a crouch instead of tilting as a ring
        infl = rng.random() < 0.25
        lth = 0.034 if infl else 0.015
        nb_ = 64 if lod != 'crowd' else 20
        Pl, Fl, linfo = band(surf, z0, 0.088 if infl else 0.094, lth, out=0.002, n=nb_, lobes=1)
        ang = np.arctan2(Pl[:, 0], -(Pl[:, 1] - linfo[1]))
        Pl[:, 2] += -0.018 * np.cos(ang - math.pi) ** 2 * (np.cos(ang - math.pi) > 0) + 0.010 * np.sin(ang + rng.uniform(0, 6.3))
        Wl = ctx.weights_at(Pl, 4)
        names = pb.weight_matrix()[1]
        keepc = [j for j, nme in enumerate(names) if nme.split(':')[-1] in ('Hips', 'Spine', 'Spine1', 'Spine2')]
        Wt = np.zeros_like(Wl); Wt[:, keepc] = Wl[:, keepc]
        lost = Wt.sum(1) < 0.2
        Wt[lost] = 0.0; Wt[lost, names.index(P_ + 'Spine')] = 1.0
        Wt /= Wt.sum(1, keepdims=True)
        kit.add(Pl, Fl, 'pe_rubber_od', W=Wt)
        for sx in (-1, 1):
            p, n = band_point(linfo, z0, 14 * sx, lth + 0.004)
            Pc, Fc = pk.cyl(0.011, 0.10, 10, axis='X')
            kit.add(place(Pc + [0.02 * sx, -0.01, 0], Fc, p, n), Fc, 'pe_parker', anchor=p)
            Pt, Ft = pk.softbox((0.012, 0.004, 0.05), 0.001, 1)
            kit.add(place(Pt + [0.07 * sx, -0.02, -0.03], Ft, p, n), Ft, 'pe_brass', anchor=p)
    # ---- officer / NCO items
    if opt.get('mapcase'):
        p, n = band_point(binfo, zb - 0.09, 78, 0.006)
        Pm, Fm = pk.softbox((0.24, 0.025, 0.28), 0.01, 1, 0.002)
        kit.add(place(Pm + [0, -0.0125, -0.05], Fm, p, n), Fm, 'pe_canvas_khaki', anchor=p)
        pts = [p + [0, 0, 0.09], surf.hit(T['chest_z'], 30)[0], np.array([-0.1, float(T['neck'][1]), T['sh_z'] + 0.06]),
               surf.hit(T['chest_z'], -150)[0], p + [0, 0.02, 0.09]]
        path, nr = pc.project_path(surf.bvh, pts, 0.007, 50)
        Ps, Fs = pc.ribbon(path, nr, 0.018, 0.002)
        kit.add(Ps, Fs, 'pe_leather_brown')
    if opt.get('binocs'):
        p, n = surf.hit(T['chest_z'] - 0.03, -28, out=0.004)
        Pb3, Fb3 = pk.softbox((0.13, 0.07, 0.16), 0.02, 1, 0.003)
        kit.add(place(Pb3 + [0, -0.035, -0.08], Fb3, p, n), Fb3, 'pe_leather_brown', anchor=p)
    if opt.get('holster'):
        p, n = band_point(binfo, zb - 0.01, -85, 0.01)
        Ph, Fh = pk.softbox((0.05, 0.035, 0.24), 0.012, 1, 0.003)
        kit.add(place(Ph + [0, -0.017, -0.12], Fh, p, n, (0, -0.2, 1)), Fh, 'pe_russet', anchor=p)
    # ---- demolition: Hagensen packs / satchel charges (forces.json usWeapons demolitions)
    for i in range(int(opt.get('demo', 0))):
        side = 1 if i % 2 == 0 else -1
        if i < 2:
            p, n = surf.hit(T['chest_z'] - 0.12 - 0.03 * i, 30 * side, out=0.008)
        else:
            p, n = surf.hit(T['chest_z'] - 0.05, 180 + 25 * side, out=0.008)
        Pd, Fd = pk.softbox((0.16, 0.08, 0.20), 0.03, 2 if lod == 'hero' else 1, 0.012)
        kit.add(place(Pd + [0, -0.04, -0.1], Fd, p, n), Fd, 'pe_canvas', anchor=p)
        pts = [p + [0, 0, 0.08], np.array([0.1 * -side, float(T['neck'][1]), T['sh_z'] + 0.07]),
               surf.hit(T['chest_z'] + 0.02, 180 - 40 * side)[0]]
        path, nr = pc.project_path(surf.bvh, pts, 0.007, 30)
        Ps, Fs = pc.ribbon(path, nr, 0.025, 0.002)
        kit.add(Ps, Fs, web)
    # ---- 60 mm mortar ammunition bags (front and back)
    if opt.get('mortar_bags'):
        for a in (0, 180):
            p, n = surf.hit(T['chest_z'] - 0.06, a, out=0.006)
            Pm, Fm = pk.softbox((0.26, 0.09, 0.30), 0.02, 1, 0.01)
            kit.add(place(Pm + [0, -0.045, -0.12], Fm, p, n), Fm, 'pe_canvas', anchor=p)
        for sx in (-1, 1):
            pts = [surf.hit(T['chest_z'], 30 * sx)[0], np.array([0.1 * sx, float(T['neck'][1]), T['sh_z'] + 0.07]),
                   surf.hit(T['chest_z'], 180 - 30 * sx)[0]]
            path, nr = pc.project_path(surf.bvh, pts, 0.008, 30)
            Ps, Fs = pc.ribbon(path, nr, 0.035, 0.002)
            kit.add(Ps, Fs, web)
    ob = kit.build(coll, subsurf=1)
    ob['pe_part'] = 'webgear'
    return ob


def arm_band(ctx, coll, side, s0, s1, ease, mat, name):
    """Brassard / gas-detector band around the upper arm (loft around the Arm bone)."""
    h, t = ctx.bone(f'{side}Arm')
    ax = _u(t - h)
    L = np.linalg.norm(t - h)
    sv = np.linspace(s0, s1, 4) * L
    m = (ctx.arm['L' if side == 'Left' else 'R'] > 0.4)
    R, th, fr = pc.body_radii(ctx, h, ax, sv, 24 if ctx.lod != 'crowd' else 10, m, band=0.015)
    R = pc.smooth_grid(R, 2, 3) + ease
    R[:] = R.mean(0, keepdims=True)
    P, F, uv = pc.loft_mesh(np.array([h + ax * s for s in sv]), [fr] * 4, R, th)
    W = ctx.weights_at(P, 4, mask=m)
    ob = pc.make_mesh(name, P, F, coll, W=W, uv=uv)
    ob.data.materials.append(mat)
    so = ob.modifiers.new('Solidify', 'SOLIDIFY'); so.thickness = 0.0015; so.offset = -1
    return ob


def gas_brassard_mat():
    """M1 gas-detector brassard: tan treated paper, a large olive detector-paint panel on the outside of the arm
    (it turns red with blister gas), slightly crumpled and stained."""
    m, new = pm._get('pe_gas_brassard')
    if not new:
        return m
    nb = pm.NB(m)
    uv = nb.n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(uv.outputs[0], sep.inputs[0])
    u = nb.math('ABSOLUTE', nb.math('SUBTRACT', sep.outputs['X'], 0.25))
    v = nb.math('ABSOLUTE', nb.math('SUBTRACT', sep.outputs['Y'], 0.5))
    panel = nb.math('MULTIPLY', nb.smooth(u, 0.17, 0.15), nb.smooth(v, 0.40, 0.36))
    vec = pm._seeded(nb)
    paper = nb.mix(nb.noise(25.0, 4, vec=vec), (0.30, 0.26, 0.17), (0.36, 0.31, 0.21))
    col = nb.mix(panel, paper, (0.12, 0.13, 0.075))
    col, rough, wet = pm._grime_layers(nb, col, 0.85, vec, 'cloth')
    nb.set('Base Color', col); nb.set('Roughness', rough)
    crumple = nb.noise(70.0, 5, 0.65, vec=vec)
    nb.set('Normal', nb.bump(crumple, 0.35, 0.002))
    return m


def brassard_mat():
    """Medic's red-cross brassard: white band, red cross on the outside of the arm (UV u = angle)."""
    m, new = pm._get('pe_brassard')
    if not new:
        return m
    nb = pm.NB(m)
    uv = nb.n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(uv.outputs[0], sep.inputs[0])
    # u = 0.25 is the outside of the arm for the frame used (front = 0); cross ~ 6 cm
    u = nb.math('SUBTRACT', sep.outputs['X'], 0.75)
    v = nb.math('SUBTRACT', sep.outputs['Y'], 0.5)
    au = nb.math('MULTIPLY', nb.math('ABSOLUTE', u), 4.0)
    av = nb.math('ABSOLUTE', v)
    a1 = nb.math('MULTIPLY', nb.smooth(au, 0.12, 0.10), nb.smooth(av, 0.36, 0.33))
    a2 = nb.math('MULTIPLY', nb.smooth(av, 0.12, 0.10), nb.smooth(au, 0.36, 0.33))
    cr = nb.math('MAXIMUM', a1, a2)
    col = nb.mix(cr, (0.55, 0.53, 0.48), (0.38, 0.02, 0.015))
    vec = pm._seeded(nb)
    col, rough, wet = pm._grime_layers(nb, col, 0.8, vec, 'cloth')
    nb.set('Base Color', col); nb.set('Roughness', rough)
    return m


def vest_pockets(ctx, coll, rng, surf, zb, name='vest_kit'):
    """Pockets of the assault vest: two large lower front pockets, two chest pockets, a large back pouch."""
    lod = ctx.lod
    kit = pk.Kit(ctx, name)
    T = torso_dims(ctx)
    for sx in (-1, 1):
        p, n = surf.hit(zb + 0.12, 34 * sx, out=0.003)
        _put(kit, pk.bag((0.16, 0.042, 0.18), flap=0.42, straps=1, sag=0.12, puff=0.006,
                         rng=random.Random(rng.random()), lod=lod, buckle=False), p, n, 'pe_canvas',
             up=(0.12 * sx, 0, 1))
        p, n = surf.hit(T['chest_z'] + 0.07, 33 * sx, out=0.003)
        _put(kit, _pouch((0.11, 0.025, 0.12), lod=lod, puff=0.006), p, n, 'pe_canvas')
    # round 2 (LOOK.md R7): the assault jacket's two big back pouches, packed: the upper one from the shoulders to
    # the small of the back, the lower one over the belt - together the bulging back load of the reference frames
    sg = 2 if lod != 'crowd' else 1
    w1 = rng.uniform(0.26, 0.29)
    p, n = surf.hit(T['chest_z'] + 0.06, 180, out=0.004)
    # round 2b: flat-sided canvas with a flap, straps that cut in, buckles and sag (people_kit.bag) - the round-2
    # softboxes read as inflated pillows beside refs dday/barge.jpg and spr016
    br = random.Random(rng.random())
    dx = rng.uniform(-0.01, 0.01)
    _put(kit, pk.bag((w1, 0.105, 0.27), flap=0.40, straps=2, sag=0.16, puff=0.012, rng=br, lod=lod), p, n,
         'pe_canvas', offset=(dx, 0, 0.0))
    p2, n2 = surf.hit(T['chest_z'] - 0.22, 180, out=0.004)
    _put(kit, pk.bag((w1 - 0.02, 0.085, 0.175), flap=0.45, straps=2, sag=0.14, puff=0.010, rng=br, lod=lod), p2, n2,
         'pe_canvas', up=(rng.uniform(-0.08, 0.08), 0, 1), offset=(0, 0, -0.005))
    if rng.random() < 0.6:
        # rolled raincoat / blanket strapped across the top of the pack (LOOK.md R7: the roll over the shoulders)
        Pr_, Fr_ = pk.roll(rng.uniform(0.042, 0.055), rng.uniform(0.30, 0.36), 10 if lod != 'crowd' else 7, rng=br)
        kit.add(place(Pr_ + [0, -0.07, 0.04], Fr_, p, n, up=(rng.uniform(-0.1, 0.1), 0, 1)), Fr_, 'pe_wool_od', anchor=p)
    # front closure: buckles and straps
    for dz in (0.0, 0.12):
        p, n = surf.hit(zb + 0.03 + dz, 0, out=0.006)
        Pb, Fb = pk.softbox((0.035, 0.006, 0.03), 0.002)
        kit.add(place(Pb, Fb, p, n), Fb, 'pe_parker', anchor=p)
    ob = kit.build(coll, subsurf=1)
    ob['pe_part'] = 'vest_kit'
    return ob


# ====================================================================== German equipment
def de_gear(ctx, coll, rng, surf, opt, officer=False, name='kit'):
    """German infantry equipment (forces.json germanKit 'Field equipment'): black leather belt with Y-straps, two
    three-cell Kar98k pouches, M31 bread bag and canteen, fluted gas-mask canister, entrenching tool + bayonet on the
    hip; MG gunners a pistol and tool pouch; loaders ammunition belts and a spare-barrel case; officers binoculars,
    map case, pistol and MP 40 magazine pouches."""
    lod = ctx.lod
    kit = pk.Kit(ctx, name)
    T = torso_dims(ctx)
    zb = opt['zb']
    blk = 'pe_leather_black'
    Pb, Fb, binfo = band(surf, zb, 0.046, 0.005, out=0.004, n=64 if lod != 'crowd' else 24)
    kit.add(Pb, Fb, blk if not officer else 'pe_leather_brown')
    p, n = band_point(binfo, zb, 0, 0.006)
    P_, F_ = pk.softbox((0.065, 0.006, 0.048), 0.004)
    kit.add(place(P_, F_, p, n), F_, 'pe_alu' if not officer else 'pe_alu', anchor=p)
    # Y-straps: two front straps over the shoulders joining a ring between the shoulder blades, one strap down the back
    ring = surf.hit(T['chest_z'] + 0.02, 180, out=0.006)[0]
    for sx in (-1, 1):
        f0 = band_point(binfo, zb + 0.02, 32 * sx, 0.004)[0]
        pts = [f0, surf.hit(T['chest_z'], 26 * sx)[0], np.array([0.10 * sx, float(T['neck'][1]) + 0.01, T['sh_z'] + 0.06]),
               np.array([0.07 * sx, float(T['neck'][1]) + 0.12, T['sh_z'] - 0.06]), ring]
        path, nr = pc.project_path(surf.bvh, pts, 0.005, 50 if lod != 'crowd' else 10)
        Ps, Fs = pc.ribbon(path, nr, 0.025, 0.0025)
        kit.add(Ps, Fs, blk)
    path, nr = pc.project_path(surf.bvh, [ring, band_point(binfo, zb + 0.02, 180, 0.004)[0]], 0.005, 20)
    Ps, Fs = pc.ribbon(path, nr, 0.03, 0.0025)
    kit.add(Ps, Fs, blk)
    # Kar98k pouches: 2 x 3 cells
    if opt.get('pouches'):
        for sx in (-1, 1):
            for c in range(3):
                a = (22 + c * 15) * sx
                p, n = band_point(binfo, zb + 0.035, a, 0.005)
                _put(kit, _pouch((0.05, 0.036, 0.085), lod=lod, puff=0.002, snap=False), p, n, blk)
    if opt.get('mp40_pouches'):
        for sx in (-1, 1):
            p, n = band_point(binfo, zb + 0.02, 40 * sx, 0.005)
            _put(kit, _pouch((0.11, 0.035, 0.24), lod=lod, puff=0.003), p, n, 'pe_canvas_de')
    # bread bag + canteen at the right rear
    if opt.get('breadbag'):
        p, n = band_point(binfo, zb - 0.025, -125, 0.004)
        Pb2, Fb2 = pk.softbox((0.26, 0.07, 0.21), 0.02, 2 if lod == 'hero' else 1, 0.012)
        kit.add(place(Pb2 + [0, -0.035, -0.1], Fb2, p, n), Fb2, 'pe_canvas_de', anchor=p)
        q = place(np.array([[0.05, -0.08, -0.07]]), [], p, n)[0]
        Pc, Fc = pk.softbox((0.11, 0.06, 0.18), 0.03, 2 if lod == 'hero' else 1, 0.004)
        kit.add(place(Pc + [0, -0.03, -0.08], Fc, q, n), Fc, 'pe_felt_brown', anchor=p)
        Pcu, Fcu = pk.cyl(0.04, 0.05, 12)
        kit.add(place(Pcu + [0, -0.03, 0.02], Fcu, q, n), Fcu, 'pe_rubber_black', anchor=p)
    # fluted gas-mask canister, slung at the back, a little to the left
    if opt.get('gasmask_can'):
        p, n = surf.hit(zb - 0.03, 165, out=0.06)
        Pg, Fg = pk.cyl(0.056, 0.26, 24 if lod != 'crowd' else 8, axis='X')
        if lod != 'crowd':
            ang = np.arctan2(Pg[:, 2], Pg[:, 1])
            fl = 1 + 0.06 * (np.cos(ang * 12) > 0.3)
            Pg[:, 1] *= fl; Pg[:, 2] *= fl
        Pg = Pg @ np.array(Matrix.Rotation(math.radians(-20), 3, 'Y'))
        kit.add(place(Pg, Fg, p, n), Fg, 'pe_fg_paint', anchor=p)
        pts = [p + [0.1, 0, 0.03], np.array([-0.1, float(T['neck'][1]), T['sh_z'] + 0.06]), surf.hit(T['chest_z'], -20)[0],
               p + [-0.12, 0, 0.03]]
        path, nr = pc.project_path(surf.bvh, pts, 0.006, 40)
        Ps, Fs = pc.ribbon(path, nr, 0.018, 0.002)
        kit.add(Ps, Fs, 'pe_canvas_de')
    # entrenching tool and bayonet frog on the left hip
    if opt.get('etool'):
        p, n = band_point(binfo, zb - 0.01, 110, 0.006)
        Pe, Fe = pk.softbox((0.18, 0.035, 0.21), 0.02, 1, 0.003)
        kit.add(place(Pe + [0, -0.018, -0.11], Fe, p, n, (0, 0.3, 1)), Fe, blk, anchor=p)
        Ph, Fh = pk.cyl(0.014, 0.33, 8)
        kit.add(place(Ph + [0, -0.02, -0.33], Fh, p, n, (0, 0.3, 1)), Fh, 'pe_beech', anchor=p)
        Pk_, Fk_ = pk.softbox((0.028, 0.016, 0.32), 0.006, 1)
        kit.add(place(Pk_ + [0.03, -0.045, -0.17], Fk_, p, n, (0, 0.3, 1)), Fk_, 'pe_blued', anchor=p)
    # stick grenades tucked into the belt
    for i in range(int(opt.get('grenades', 0))):
        a = (-8 if i == 0 else 62)
        p, n = band_point(binfo, zb, a, 0.012)
        Ph, Fh = pk.cyl(0.0125, 0.29, 8)
        kit.add(place(Ph + [0, 0, -0.08], Fh, p, n, (0.15, 0, 1)), Fh, 'pe_beech', anchor=p)
        Pg, Fg = pk.cyl(0.035, 0.075, 14)
        kit.add(place(Pg + [0, -0.01, 0.10], Fg, p, n, (0.15, 0, 1)), Fg, 'pe_fg_paint', anchor=p)
    if opt.get('holster'):
        p, n = band_point(binfo, zb - 0.01, 55 if not officer else -70, 0.006)
        Ph, Fh = pk.softbox((0.15, 0.04, 0.12), 0.015, 1, 0.004)
        kit.add(place(Ph + [0, -0.02, -0.06], Fh, p, n), Fh, blk, anchor=p)
    if opt.get('toolpouch'):
        p, n = band_point(binfo, zb - 0.01, -55, 0.006)
        _put(kit, _pouch((0.12, 0.035, 0.08), lod=lod, puff=0.004, snap=False), p, n, blk)
    if opt.get('binocs'):
        p, n = surf.hit(T['chest_z'] - 0.04, -8, out=0.004)
        Pb3, Fb3 = pk.softbox((0.12, 0.055, 0.11), 0.015, 1, 0.002)
        kit.add(place(Pb3 + [0, -0.03, -0.05], Fb3, p, n), Fb3, blk, anchor=p)
    if opt.get('mapcase'):
        p, n = band_point(binfo, zb - 0.06, 85, 0.006)
        Pm, Fm = pk.softbox((0.24, 0.03, 0.20), 0.01, 1, 0.002)
        kit.add(place(Pm + [0, -0.015, -0.05], Fm, p, n), Fm, blk, anchor=p)
    # MG 42 belts round the neck (loader)
    if opt.get('ammo_belts'):
        for sx in (-1, 1):
            pts = [surf.hit(zb + 0.05, 30 * sx)[0], surf.hit(T['chest_z'], 15 * sx)[0],
                   np.array([0.09 * sx, float(T['neck'][1]) + 0.0, T['sh_z'] + 0.07]),
                   np.array([0.0, float(T['neck'][1]) + 0.08, T['sh_z'] + 0.05])]
            path, nr = pc.project_path(surf.bvh, pts, 0.012, 40)
            Ps, Fs = pc.ribbon(path, nr, 0.055, 0.012)
            kit.add(Ps, Fs, 'mg_belt' if bpy.data.materials.get('mg_belt') else _mg_belt_mat())
    if opt.get('barrel_case'):
        p, n = surf.hit(T['chest_z'] - 0.05, 180, out=0.05)
        Pc, Fc = pk.cyl(0.04, 0.62, 12)
        Pc = Pc @ np.array(Matrix.Rotation(math.radians(35), 3, 'Y'))
        kit.add(place(Pc, Fc, p, n), Fc, 'pe_fg_paint', anchor=p)
    ob = kit.build(coll, subsurf=1)
    ob['pe_part'] = 'webgear'
    return ob


def _mg_belt_mat():
    """Gurt 34/41 link belt with 7.92 mm cartridges seen side-on: brass cases in steel links (procedural stripes)."""
    m, new = pm._get('mg_belt')
    if not new:
        return m
    nb = pm.NB(m)
    rp = nb.rest()
    # simpler: brass with steel bands every ~1 cm along the strap using a wave on rest position
    # cartridges ~9 mm apart along the belt; steel links between them; tarnished brass
    wv = nb.wave(110.0, vec=rp, axis='Z', dist=0.4)
    steel = nb.smooth(wv, 0.7, 0.85)
    tarn = nb.noise(60.0, 4, vec=rp)
    brass = nb.mix(nb.ramp(tarn, 0.0, 0.6, 0.4, 0.8), (0.30, 0.20, 0.075), (0.12, 0.10, 0.06))
    col = nb.mix(steel, brass, (0.03, 0.03, 0.03))
    vec = pm._seeded(nb)
    col, rough, wet = pm._grime_layers(nb, col, 0.35, vec, 'steel')
    nb.set('Base Color', col); nb.set('Roughness', rough); nb.set('Metallic', 0.8)
    nb.set('Normal', nb.bump(wv, 0.6, 0.004))
    return m
