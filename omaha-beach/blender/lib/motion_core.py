"""motion_core.py - pose specs, the per-frame solver and the action baker behind motion.py (see motion.py README).

A SPEC is a nested dict of numbers (degrees, metres for a nominal 1.74 m man) plus a few discrete strings; every spec
is derived from STD with sp(...) so that all specs share one layout and can be flattened into a vector, interpolated
(Kochanek-Bartels / Hermite through key poses, with per-body-part time lags for overlap) and un-flattened again.

    frame      'ground' (leg targets in the ground frame: planted feet) | 'body' (targets ride with the root rotation:
               lying, falling)
    arm_frame  'chest' (wrist / elbow / hand directions in the posed chest frame) | 'root' (people_pose semantics)
    root       pos (x, y, z) hips offset from rest; rot (pitch, roll, yaw) of the whole body about the hips
    travel     (x, y, yaw) ROOT MOTION - not put on the bones; stored as the action's root curve (metres, degrees)
    spine      Hips / Spine / Spine1 / Spine2 / Neck / Head: (pitch, roll, yaw) deltas in body axes (+pitch = forward)
    legs       L / R: ankle (offset from the rest ankle), knee (pole), foot (yaw, pitch, roll; +pitch = heel up),
               toe (toe pitch relative to the foot), plant (0..1: 1 = lowest shoe point exactly on z = 0)
    arms       L / R: wrist (offset from the posed shoulder), elbow (pole), fd (finger direction), palm (palm normal)
    clav       L / R: (protraction, elevation)
    w          weapon placement weights: port, sling, low, high, aim, cradle, drop (people_pose._weapon_place modes)
    wpn        off (chest frame, m) + rot (pitch = muzzle up, roll, yaw; about the butt) on top of the placement
    carry      0 = weapon on the sling, 1 = weapon follows ctl_weapon (in the hands or dropped)
    ik         L / R: hand on the weapon grip (0..1, blended with the free-arm spec)
    xin        extra item (bangalore / ammo box) in hand: -1 = automatic
    aim        (yaw, pitch) for the 'aim' placement;  weld 0/1 = cheek-weld search (aiming)
    fist / relax  finger curl presets per hand (blended over the grip preset)
    gnd        clamp (no body point below z = 0), contact (lowest body point exactly on z = 0), flat (lay a lying body
               flat: chest and legs touching together)

Round 2b: apply_spec(rc, arm, S, rng=None, frame=None) solves ONE spec and writes it into the pose bones of any
armature on rc's rig, without an Action - people_pose uses it to make its static run poses from the gait cycles.
"""
import bpy, math, json, random, zlib, copy
import numpy as np
from mathutils import Vector, Matrix, Quaternion

import people_body as pb
import people_pose as pp

P_ = pb.P
FPS = 24
SIDES = (('L', 'Left', 1.0), ('R', 'Right', -1.0))
SPINE = ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head')
WMODES = ('port', 'sling', 'low', 'high', 'aim', 'cradle', 'drop')
V3, TR, Rx, Ry, Rz, body_rot = pp.V3, pp.TR, pp.Rx, pp.Ry, pp.Rz, pp.body_rot


# ====================================================================================================== specs
def _std():
    S = pp.POSES['stand']
    arms = {}
    for k in ('L', 'R'):
        a = S['arms'][k]
        arms[k] = dict(wrist=list(a['wrist']), elbow=list(a['elbow']), fd=list(a['hand'][0]), palm=list(a['hand'][1]),
                       tgt=[0.0, 0.0, 0.0], tw=0.0, wp=[0.0, 0.0, 0.0], ww=0.0)
    return dict(
        frame='ground', arm_frame='root',
        root=dict(pos=[0.0, 0.0, 0.0], rot=[0.0, 0.0, 0.0]),
        travel=[0.0, 0.0, 0.0, 0.0],
        spine={b: [0.0, 0.0, 0.0] for b in SPINE},
        legs=dict(L=dict(ankle=[0.01, -0.02, 0.0], knee=[0.1, -1.0, 0.0], foot=[6.0, 0.0, 0.0], toe=0.0, plant=1.0,
                         gz=0.0),
                  R=dict(ankle=[-0.01, 0.02, 0.0], knee=[-0.1, -1.0, 0.0], foot=[-8.0, 0.0, 0.0], toe=0.0, plant=1.0,
                         gz=0.0)),
        arms=arms,
        clav=dict(L=[0.0, -3.0], R=[0.0, -3.0]),
        w={m: (1.0 if m == 'port' else 0.0) for m in WMODES},
        wpn=dict(off=[0.0, 0.0, 0.0], rot=[0.0, 0.0, 0.0]),
        carry=1.0, ik=dict(L=1.0, R=1.0), xin=-1.0, aim=[0.0, 0.0], weld=0.0,
        fist=dict(L=0.0, R=0.0), relax=dict(L=1.0, R=1.0),
        gnd=dict(clamp=1.0, contact=0.0, flat=0.0),
    )


STD = _std()


def merge(base, ov):
    """Deep merge: dicts merge recursively, everything else replaces."""
    out = copy.deepcopy(base)
    for k, v in (ov or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = merge(out[k], v)
        else:
            out[k] = copy.deepcopy(v)
    return out


def sp(base=None, **ov):
    """A spec: STD (or base) deep-merged with the overrides."""
    return merge(base if base is not None else STD, ov)


def from_pp(name):
    """people_pose.POSES[name] converted to a spec (same numbers, people_pose semantics: arm_frame 'root')."""
    S = pp.POSES[name]
    o = sp(frame=S.get('frame', 'ground'), arm_frame='root')
    o['root']['pos'] = list(S.get('root', {}).get('pos', (0, 0, 0)))
    o['root']['rot'] = list(S.get('root', {}).get('rot', (0, 0, 0)))
    for b, p_, r_, y_ in S['spine']:
        o['spine'][b] = [p_, r_, y_]
    for k in ('L', 'R'):
        L = S['legs'][k]
        f = list(L.get('foot', (0, 0, 0)))
        o['legs'][k] = dict(ankle=list(L['ankle']), knee=list(L['knee']), foot=f,
                            toe=(L['toe'] - f[1]) if 'toe' in L else 0.0,
                            plant=1.0 if o['frame'] == 'ground' else 0.0, gz=0.0)
    if S.get('arms'):
        for k in ('L', 'R'):
            a = S['arms'][k]
            o['arms'][k].update(wrist=list(a['wrist']), elbow=list(a['elbow']), fd=list(a['hand'][0]),
                                palm=list(a['hand'][1]))
    for k in ('L', 'R'):
        o['clav'][k] = list(S.get('clav', {}).get(k, (0, 0)))
    wm = S.get('weapon', 'sling')
    hold = S.get('hold', 'sling')
    o['w'] = {m: (1.0 if m == wm else 0.0) for m in WMODES}
    o['carry'] = 0.0 if hold == 'sling' else 1.0
    ikv = 1.0 if hold in ('port', 'aim') else 0.0
    o['ik'] = dict(L=ikv, R=ikv)
    o['weld'] = 1.0 if wm == 'aim' else 0.0
    if S.get('fingers'):
        o['fist'] = dict(L=S['fingers'].get('L', 0.0), R=S['fingers'].get('R', 0.0))
    if o['frame'] == 'body':
        o['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    return o


# ---------------------------------------------------------------------------------------------- flatten / lerp
def _paths(d, pre=()):
    out = []
    if isinstance(d, dict):
        for k in sorted(d):
            out += _paths(d[k], pre + (k,))
    elif isinstance(d, (list, tuple)):
        for i, v in enumerate(d):
            out += _paths(v, pre + (i,))
    else:
        out.append(pre)
    return out


class Layout:
    """Flattening of specs that share STD's layout."""

    def __init__(self, tmpl=None):
        tmpl = tmpl or STD
        allp = _paths(tmpl)
        self.num = [p for p in allp if not isinstance(_get(tmpl, p), str)]
        self.dis = [p for p in allp if isinstance(_get(tmpl, p), str)]
        self.index = {p: i for i, p in enumerate(self.num)}

    def vec(self, spec):
        return np.array([float(_get(spec, p)) for p in self.num], dtype=np.float64)

    def spec(self, v, discrete_from):
        o = copy.deepcopy(discrete_from)
        for p, x in zip(self.num, v):
            _set(o, p, float(x))
        return o

    def mask(self, prefixes):
        m = np.zeros(len(self.num), dtype=bool)
        for i, p in enumerate(self.num):
            for pre in prefixes:
                if p[:len(pre)] == tuple(pre):
                    m[i] = True
        return m


def _get(d, p):
    for k in p:
        d = d[k]
    return d


def _set(d, p, v):
    for k in p[:-1]:
        d = d[k]
    d[p[-1]] = v


LAYOUT = Layout()


def lerp(a, b, t):
    va, vb = LAYOUT.vec(a), LAYOUT.vec(b)
    return LAYOUT.spec(va + (vb - va) * t, a if t < 0.5 else b)


# overlap groups: (path prefixes, lag in frames per unit of 'lag')
GROUPS = {
    'head': [('spine', 'Neck'), ('spine', 'Head')],
    'arms': [('arms',), ('clav',), ('fist',), ('relax',)],
    'wpn': [('wpn',)],
}


class Keys:
    """Key poses through time.  keys: [(frame, spec, dict(t=tension, b=bias)) or (frame, spec)].
    Kochanek-Bartels Hermite through the keys (t=0: Catmull-Rom flow, t=1: ease in/out, hold at the key).
    lag={'head': 2, 'arms': 3, 'wpn': 2}: those body parts follow the keys late (overlap / follow-through)."""

    def __init__(self, keys, lag=None):
        self.f = np.array([float(k[0]) for k in keys])
        self.S = [k[1] for k in keys]
        self.opt = [k[2] if len(k) > 2 else {} for k in keys]
        self.V = np.stack([LAYOUT.vec(s) for s in self.S])
        self.lag = lag or {}
        self.masks = {g: LAYOUT.mask(GROUPS[g]) for g in self.lag}

    def _vec(self, f):
        F, V = self.f, self.V
        n = len(F)
        if n == 1 or f <= F[0]:
            return V[0].copy()
        if f >= F[-1]:
            return V[-1].copy()
        i = int(np.searchsorted(F, f, side='right') - 1)
        i = min(max(i, 0), n - 2)
        t0, t1 = F[i], F[i + 1]
        u = (f - t0) / (t1 - t0)

        def tan(j, out):
            o = self.opt[j]
            ten, bias = o.get('t', 0.0), o.get('b', 0.0)
            if j == 0 or j == n - 1:
                return np.zeros_like(V[j])
            d0 = (V[j] - V[j - 1]) / (F[j] - F[j - 1])
            d1 = (V[j + 1] - V[j]) / (F[j + 1] - F[j])
            m = (1 - ten) * ((1 + bias) * d0 + (1 - bias) * d1) / 2
            return m
        m0 = tan(i, 1) * (t1 - t0)
        m1 = tan(i + 1, 0) * (t1 - t0)
        h00 = 2 * u ** 3 - 3 * u ** 2 + 1
        h10 = u ** 3 - 2 * u ** 2 + u
        h01 = -2 * u ** 3 + 3 * u ** 2
        h11 = u ** 3 - u ** 2
        return h00 * V[i] + h10 * m0 + h01 * V[i + 1] + h11 * m1

    def vec(self, f):
        v = self._vec(f)
        for g, lag in self.lag.items():
            if lag:
                v[self.masks[g]] = self._vec(f - lag)[self.masks[g]]
        return v

    def __call__(self, f):
        j = int(np.searchsorted(self.f, f, side='right') - 1)
        j = min(max(j, 0), len(self.S) - 1)
        return LAYOUT.spec(self.vec(f), self.S[j])


# ---------------------------------------------------------------------------------------------- noise / easing
def pnoise(t, period, seed, octaves=3, amp=1.0):
    """Smooth periodic noise (period in the same units as t), deterministic by seed, roughly in -amp..amp."""
    r = random.Random(seed)
    v = 0.0
    tot = 0.0
    for o in range(1, octaves + 1):
        a = 1.0 / o
        ph = r.uniform(0, 2 * math.pi)
        fq = o + (r.randint(0, 1) if o > 1 else 0)
        v += a * math.sin(2 * math.pi * fq * t / period + ph)
        tot += a
    return amp * v / tot


def noise(t, scale, seed, octaves=3, amp=1.0):
    """Smooth non-periodic value noise in -amp..amp (t in frames, scale = feature size in frames)."""
    r = random.Random(seed)
    ph = [r.uniform(0, 1000) for _ in range(octaves)]
    fq = [r.uniform(0.8, 1.25) * (2 ** o) for o in range(octaves)]
    v = 0.0
    tot = 0.0
    for o in range(octaves):
        a = 0.55 ** o
        v += a * (math.sin(t / scale * fq[o] * 1.7 + ph[o]) * 0.6 + math.sin(t / scale * fq[o] * 2.9 + ph[o] * 1.3) * 0.4)
        tot += a
    return amp * v / tot


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def ease_in(x, p=2.0):
    x = min(1.0, max(0.0, x))
    return x ** p


def ease_out(x, p=2.0):
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** p


def ramp(f, f0, f1, fn=smooth):
    if f1 <= f0:
        return 1.0 if f >= f1 else 0.0
    return fn((f - f0) / (f1 - f0))


def bump(f, f0, f1, f2):
    """0 at f0, 1 at f1, 0 at f2 (smooth)."""
    if f <= f1:
        return ramp(f, f0, f1)
    return 1.0 - ramp(f, f1, f2)


# ====================================================================================================== rig context
_RC = {}


def rig_key(s):
    return s['armature'].data.name


class RC:
    """Rest data of one armature (shared by every crowd instance of the same variant) + the body proxy."""

    def __init__(self, s):
        self.s = s
        self.arm = s['armature']
        self.rig = pp.Rig(self.arm)
        self.info = self.rig.info
        self.k = self.rig.k
        self.wk = self.info.get('weapon')
        self.ex = self.info.get('extra')
        self.key = rig_key(s)
        self.kind = self.arm.get('pe_kind', s.get('kind', ''))
        self.seed = int(self.arm.get('pe_seed', s.get('seed', 0)))
        self.rinv = {n: m.inverted() for n, m in self.rig.rest.items()}
        s['_pose_name'] = ''
        s['_ground_local'] = 0.0
        self._proxy()
        self._feet()

    # ---------------------------------------------------------------- proxy points (body, clothes, kit)
    def _proxy(self):
        s, arm, rig = self.s, self.arm, self.rig
        bpy.context.view_layer.update()
        skip = set()
        if s.get('weapon') and s['weapon'].get('obj') is not None:
            skip.add(s['weapon']['obj'].name)
        for e in s.get('extras', []) or []:
            skip.add(e['obj'].name)
        Ainv = arm.matrix_world.inverted()
        deform = set(pb.BONES) | {n for n in rig.rest if 'Hand' in n}
        per = {}
        for o in s['objects']:
            if o.type != 'MESH' or o.name in skip:
                continue
            me = o.data
            n = len(me.vertices)
            if n == 0:
                continue
            co = np.empty(n * 3, dtype=np.float64)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            Mo = np.array(Ainv @ o.matrix_world)
            W = co @ Mo[:3, :3].T + Mo[:3, 3]
            if o.parent_type == 'BONE' and o.parent_bone:
                b = o.parent_bone
                if b not in deform:
                    continue
                Mb = np.array(rig.rest[b] @ arm.pose.bones[b].matrix.inverted())
                R = W @ Mb[:3, :3].T + Mb[:3, 3]
                per.setdefault(b, []).append(R)
                continue
            gn = {g.index: g.name for g in o.vertex_groups}
            if not gn:
                continue
            step = max(1, n // 6000)
            idx = []
            bones = []
            for i in range(0, n, step):
                v = me.vertices[i]
                best, bw = None, 0.0
                for g in v.groups:
                    if g.weight > bw:
                        best, bw = gn.get(g.group), g.weight
                if best is None or best.startswith('ctl_') or best not in deform:
                    continue
                idx.append(i)
                bones.append(best)
            if not idx:
                continue
            idx = np.array(idx)
            bones = np.array(bones)
            # sorted(): set order depends on PYTHONHASHSEED and would make the proxy (and every bake) differ
            # between processes (render chunks on another machine must re-bake identically)
            for b in sorted(set(bones.tolist())):
                per.setdefault(b, []).append(W[idx[bones == b]])
        dirs = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)],
                        dtype=np.float64)
        dirs /= np.linalg.norm(dirs, axis=1)[:, None]
        pts, bidx, names = [], [], []
        self.foot_pts = {}
        for b in sorted(per):
            lst = per[b]
            r = random.Random(zlib.crc32(b.encode()))       # one stream per bone: independent of bone order
            X = np.concatenate(lst)
            sel = set(np.argmax(X @ dirs.T, axis=0).tolist())
            nrand = 24 if ('Foot' in b or 'Toe' in b) else 14
            for _ in range(nrand):
                sel.add(r.randrange(len(X)))
            if 'Foot' in b or 'Toe' in b:
                # dense sole sampling for the feet: the lowest 25 % of the points
                zz = X[:, 2]
                low = np.where(zz < np.percentile(zz, 25))[0]
                for i in low[:: max(1, len(low) // 40)]:
                    sel.add(int(i))
            Y = X[sorted(sel)]
            if 'Foot' in b or 'Toe' in b:
                self.foot_pts[b] = Y
            names.append(b)
            pts.append(Y)
            bidx.append(np.full(len(Y), len(names) - 1))
        self.pb_names = names
        self.pts = np.concatenate(pts)
        self.pidx = np.concatenate(bidx)
        rz = self.pts[:, 2]
        self.split_up = rz > 1.05 * self.k
        self.split_lo = rz < 0.58 * self.k
        self.rinv_np = np.stack([np.array(self.rinv[n]) for n in names])

    def body_points(self, P):
        """Armature-space positions of the proxy points for posed matrices P."""
        M = np.stack([np.array(P[n]) for n in self.pb_names]) @ self.rinv_np
        Mi = M[self.pidx]
        return np.einsum('nij,nj->ni', Mi[:, :3, :3], self.pts) + Mi[:, :3, 3]

    # ---------------------------------------------------------------- feet
    def _feet(self):
        rig = self.rig
        self.foot = {}
        for k, side, sx in SIDES:
            fb, tb = P_ + f'{side}Foot', P_ + f'{side}ToeBase'
            A0 = rig.head(fb)
            T0 = rig.head(tb)
            F = np.concatenate([self.foot_pts.get(fb, np.zeros((0, 3))), self.foot_pts.get(tb, np.zeros((0, 3)))])
            zs = float(F[:, 2].min()) if len(F) else 0.0
            heel_y = float(F[:, 1].max()) if len(F) else A0.y + 0.06
            tip_y = float(F[:, 1].min()) if len(F) else T0.y - 0.06
            self.foot[k] = dict(A0=A0, T0=T0, sole=zs, heel=Vector((A0.x, heel_y, zs)), ball=Vector((A0.x, T0.y, zs)),
                                tip=Vector((A0.x, tip_y, zs)),
                                fpts=self.foot_pts.get(fb, np.zeros((0, 3))), tpts=self.foot_pts.get(tb, np.zeros((0, 3))))

    def foot_min_z(self, side, ankle, Rf, Rt):
        """Min z of the shoe points for the foot posed at armature-space ankle with absolute rotations Rf, Rt."""
        k = 'L' if side == 'Left' else 'R'
        F = self.foot[k]
        fb, tb = P_ + f'{side}Foot', P_ + f'{side}ToeBase'
        Mf = TR(ankle, Rf @ self.rig.rrot(fb))
        A = np.array(Mf @ self.rinv[fb])
        z = 1e9
        if len(F['fpts']):
            z = float((F['fpts'] @ A[2, :3] + A[2, 3]).min())
        th = Mf @ self.rinv[fb] @ F['T0']
        Mt = TR(th, Rt @ self.rig.rrot(tb))
        B = np.array(Mt @ self.rinv[tb])
        if len(F['tpts']):
            z = min(z, float((F['tpts'] @ B[2, :3] + B[2, 3]).min()))
        return z


def rc_for(s):
    key = rig_key(s)
    rc = _RC.get(key)
    if rc is None or rc.arm is None:
        rc = RC(s)
        _RC[key] = rc
    else:
        try:
            rc.arm.name
        except ReferenceError:
            rc = RC(s)
            _RC[key] = rc
    return rc


_CLEAR_HOOKS = []          # motion.py registers its action cache here


def clear():
    _RC.clear()
    for fn in _CLEAR_HOOKS:
        fn()


# ====================================================================================================== solver
def _mix_mats(items):
    """Weighted blend of 4x4 matrices: translations averaged, rotations slerped in sequence."""
    tot = 0.0
    t = Vector((0, 0, 0))
    q = None
    for M, w in items:
        if w <= 1e-6:
            continue
        loc, qi, _ = M.decompose()
        t += loc * w
        if q is None:
            q = qi
            tot = w
        else:
            if q.dot(qi) < 0:
                qi = -qi
            q = q.slerp(qi, w / (tot + w))
            tot += w
    if q is None:
        return None
    return TR(t / tot, q.to_matrix())


def solve(rc, S, rng=None):
    """Spec -> (P armature-space matrices for every bone, extras dict(infl, fingers, slide, dz))."""
    rig, k = rc.rig, rc.k
    S = _clamped(S)
    P = {}
    body = S['frame'] == 'body'
    H0 = rig.head(P_ + 'Hips')
    R0 = body_rot(*S['root']['rot'])
    off = V3(S['root']['pos']) * k
    T_root = Matrix.Translation(H0 + off) @ R0.to_4x4() @ Matrix.Translation(-H0)
    Fr = R0 if body else Matrix.Identity(3)

    def B(d):
        return R0 @ d @ R0.inverted()
    for bn in SPINE:
        n = P_ + bn
        p_, r_, y_ = S['spine'][bn]
        if bn == 'Hips':
            P[n] = T_root @ TR(H0, body_rot(p_, r_, y_)) @ Matrix.Translation(-H0) @ rig.rest[n]
        else:
            rig.set_delta(P, n, B(body_rot(p_, r_, y_)))
    # ---- legs
    reach = {}
    for k_, side, sx in SIDES:
        L = S['legs'][k_]
        fb = P_ + f'{side}Foot'
        ank0 = rig.head(fb)
        yaw, pitch, roll = L['foot']
        Rf = Fr @ Rz(yaw) @ Rx(pitch) @ Ry(roll * sx)
        Rt = Fr @ Rz(yaw) @ Rx(pitch + L['toe']) @ Ry(roll * sx)
        tgt = ank0 + V3(L['ankle']) * k
        if body:
            tgt = T_root @ tgt
        pl = L['plant']
        if not body or pl > 1e-3:
            mz = rc.foot_min_z(side, tgt, Rf, Rt)
            touch = L['gz'] - mz
            tgt.z += pl * touch + (1 - pl) * max(0.0, touch)
        C = rig.two_bone(P, P_ + f'{side}UpLeg', P_ + f'{side}Leg', fb, tgt, Fr @ V3(L['knee']))
        reach[k_] = (C - tgt).length
        rig.set_abs(P, fb, Rf @ rig.rrot(fb))
        rig.set_abs(P, P_ + f'{side}ToeBase', Rt @ rig.rrot(P_ + f'{side}ToeBase'))
    # ---- clavicles
    for k_, side, sx in SIDES:
        fwd, up = S['clav'][k_]
        D = Rz(-fwd * sx) @ Ry(-up * sx)
        rig.set_delta(P, P_ + f'{side}Shoulder', B(D))
    R2 = P[P_ + 'Spine2'].to_3x3() @ rig.rrot(P_ + 'Spine2').inverted()
    Ra = R2 if S['arm_frame'] == 'chest' else Fr
    # ---- weapon
    wk = rc.wk
    carry = S['carry'] if wk else 0.0
    wts = dict(S['w'])
    aimw = wts.get('aim', 0.0)
    if rc.ex == 'bangalore' and aimw < 0.5:
        carry = 0.0                 # gap-assault engineers keep the bangalore in hand, the carbine slung
    ikw = {}
    for k_ in ('L', 'R'):
        ikw[k_] = (S['ik'][k_] * carry) if (wk and f'ctl_grip.{k_}' in rig.rest) else 0.0
    xin = S['xin']
    if rc.ex is None:
        xin = 0.0
    elif xin < 0:
        xin = 1.0 - max(ikw.values()) if carry > 0.5 or rc.ex == 'bangalore' else 1.0
        if rc.ex == 'ammo_box' and carry < 0.5:
            xin = 1.0
    xl = xin if rc.ex == 'bangalore' else 0.0
    slide = 0.0
    if wk:
        items = []
        tot = sum(max(0.0, v) for v in wts.values()) or 1.0
        for m, w in wts.items():
            if w > 1e-4:
                items.append((pp._weapon_place(rig, P, wk, m, R0, Fr, tuple(S['aim']), rc.s), w / tot))
        Pw = _mix_mats(items) if items else rig.inherit(P, 'ctl_weapon')
        if Pw is None:
            Pw = rig.inherit(P, 'ctl_weapon')
        # artist offset: rotation about the butt (weapon space), translation in the chest frame
        wr = S['wpn']['rot']
        if any(abs(x) > 1e-6 for x in wr) or any(abs(x) > 1e-6 for x in S['wpn']['off']):
            by, bz, _sight = pp.AIM.get(wk, (-0.33, -0.02, 0.045))
            piv = Matrix.Translation((0, by, bz))
            Rl = (Rz(wr[2]) @ Ry(wr[1]) @ Rx(wr[0])).to_4x4()
            Pw = Matrix.Translation(R2 @ (V3(S['wpn']['off']) * k)) @ Pw @ piv @ Rl @ piv.inverted()
        if aimw > 0.5 and S['weld'] > 0.5 and carry > 0.5:
            Pw = pp._cheek_weld(rig, P, Pw, wk, R0)
        if carry > 0.5 and max(ikw.values()) > 0.5:
            Pw, slide = pp._reach_fix(rig, P, Pw, 'aim' if aimw > 0.5 else 'port',
                                      max_slide=0.34 if wk in ('bar', 'mg42', 'bazooka') else 0.17)
        P['ctl_weapon'] = Pw
    # ---- arms
    for k_, side, sx in SIDES:
        up_, lo_, en_ = (P_ + f'{side}{b}' for b in ('Arm', 'ForeArm', 'Hand'))
        A = S['arms'][k_]
        sh = rig.inherit(P, up_).translation
        wr_f = sh + Ra @ (V3(A['wrist']) * k)
        pole_f = Ra @ V3(A['elbow'])
        Hf = rig.hand_rot(side, Ra @ V3(A['fd']), Ra @ V3(A['palm']))
        if A['tw'] > 1e-4:                       # absolute armature-space wrist target (partner, obstacle)
            wr_f = wr_f.lerp(V3(A['tgt']), min(1.0, A['tw']))
        if A['ww'] > 1e-4 and wk:                # weapon-space wrist target (bolt handle, belt feed ...)
            wr_f = wr_f.lerp(P['ctl_weapon'] @ V3(A['wp']), min(1.0, A['ww']))
        tgt, pole, Hr = wr_f, pole_f, Hf
        wg = ikw[k_]
        G = None
        if wg > 1e-4:
            carryM = P['ctl_weapon']
            G = carryM @ rig.rest['ctl_carry'].inverted() @ rig.rest[f'ctl_grip.{k_}']
            if k_ == 'L' and slide:
                G = Matrix.Translation(carryM.to_3x3() @ Vector((0, -slide, 0))) @ G
            if aimw > 0.5 and k_ == 'R':
                gp = Ra @ V3((-0.85, 0.1, -0.5))
            else:
                gp = Ra @ V3((0.35 * sx, 0.45, -0.85))
        elif k_ == 'L' and xl > 1e-4:
            wg = xl
            xh = rig.inherit(P, 'ctl_xh')
            G = xh @ rig.rest['ctl_xs'].inverted() @ rig.rest['ctl_xgrip.L']
            gp = Ra @ V3((0.6, 0.5, -0.6))
        if G is not None:
            tgt = wr_f.lerp(G.translation, wg)
            pole = pole_f.lerp(gp, wg)
            qa = Hf.to_quaternion()
            qb = G.to_3x3().to_quaternion()
            if qa.dot(qb) < 0:
                qb = -qb
            Hr = qa.slerp(qb, wg).to_matrix()
        rig.two_bone(P, up_, lo_, en_, tgt, pole)
        rig.set_abs(P, en_, Hr)
        pp._distribute_twist(rig, P, side)
    rig.fill(P)
    # ---- ground
    g = S['gnd']
    dz = 0.0
    bank = S.get('bank')
    if bank:
        P, dz = bank_contact(rc, P, bank)
    elif g['flat'] > 1e-3 and body:
        P, dz = _lay_flat(rc, S, P, g)
    elif g['clamp'] > 1e-3 or g['contact'] > 1e-3:
        X = rc.body_points(P)
        touch = -float(X[:, 2].min())
        dz = g['contact'] * touch + (1 - g['contact']) * (max(0.0, touch) * g['clamp'])
        if abs(dz) > 1e-5:
            P = _shift(P, dz)
    # ---- influences and fingers
    infl = {}
    pbs = rc.arm.pose.bones
    if wk:
        infl['pose.bones["ctl_carry"].constraints["pe_hold"].influence'] = carry
    for k_, side, sx in SIDES:
        v = ikw[k_] if k_ == 'R' else max(ikw['L'], xl)
        if f'ctl_hand.{k_}' in rig.rest:
            infl[f'pose.bones["{P_}{side}ForeArm"].constraints["pe_ik"].influence'] = v
            infl[f'pose.bones["{P_}{side}Hand"].constraints["pe_rot"].influence'] = v
    if rc.ex:
        infl['pose.bones["ctl_extra"].constraints["pe_xhand"].influence'] = xin
        if 'ctl_xgrip.L' in rig.rest:
            infl['pose.bones["ctl_hand.L"].constraints["pe_gx"].influence'] = xl
    fing = _fingers(rc, S, ikw, xl, xin, rng)
    return P, dict(infl=infl, fingers=fing, slide=slide, dz=dz, reach=reach)


def _cl(x):
    return min(1.0, max(0.0, float(x)))


def _clamped(S):
    """Interpolated weights can overshoot (Hermite): clamp every 0..1 quantity."""
    S = dict(S)
    S['carry'] = _cl(S['carry'])
    S['ik'] = {k: _cl(v) for k, v in S['ik'].items()}
    S['fist'] = {k: _cl(v) for k, v in S['fist'].items()}
    S['relax'] = {k: max(0.0, v) for k, v in S['relax'].items()}
    S['gnd'] = {k: _cl(v) for k, v in S['gnd'].items()}
    S['w'] = {k: max(0.0, v) for k, v in S['w'].items()}
    S['weld'] = _cl(S['weld'])
    if S['xin'] >= 0:
        S['xin'] = _cl(S['xin'])
    legs = {}
    for k, L in S['legs'].items():
        L = dict(L)
        L['plant'] = _cl(L['plant'])
        legs[k] = L
    S['legs'] = legs
    arms = {}
    for k, A in S['arms'].items():
        A = dict(A)
        A['tw'] = _cl(A.get('tw', 0.0))
        A['ww'] = _cl(A.get('ww', 0.0))
        A.setdefault('tgt', [0.0, 0.0, 0.0])
        A.setdefault('wp', [0.0, 0.0, 0.0])
        arms[k] = A
    S['arms'] = arms
    return S


def _shift(P, dz):
    T = Matrix.Translation((0, 0, dz))
    return {n: T @ M for n, M in P.items()}


# ---------------------------------------------------------------------------------------------- bank / bodies
def bank_h(y, slope_deg, toe):
    """Height of the shingle-bank test surface: flat z = 0 seaward of the toe (y > toe), a face rising toward -Y
    at slope_deg landward of it (defences.md: the shingle bank, up to ~2.4 m, steep seaward face)."""
    return np.maximum(0.0, (toe - np.asarray(y)) * math.tan(math.radians(slope_deg)))


def bank_contact(rc, P, bank):
    """Lay a body against the bank: one translation (dy toward / away from the face, dz up) such that the body
    touches BOTH the flat (knees, seat, feet) and the face (chest, back, helmet) - no gap, no penetration.
    bank = dict(slope=deg, toe=y of the toe in the action frame, [lift=extra m], [dy=(lo, hi) search range])."""
    a = float(bank.get('slope', 30.0))
    toe = float(bank.get('toe', -0.35))
    X = rc.body_points(P)
    lo, hi = bank.get('dy', (-0.9, 0.9))

    def lifted(dy):
        Y = X[:, 1] + dy
        h = bank_h(Y, a, toe)
        lift = float(np.max(h - X[:, 2]))           # vertical lift so that no point is under the surface
        gap = X[:, 2] + lift - h
        face = Y < toe - 0.02
        gf = float(gap[face].min()) if face.any() else 1.0
        gl = float(gap[~face].min()) if (~face).any() else 1.0
        return lift, gf, gl
    # f(dy) = gap_face - gap_flat: positive = the face is not touched yet -> move toward the bank (dy < 0)
    for _ in range(28):
        mid = 0.5 * (lo + hi)
        lift, gf, gl = lifted(mid)
        if gf - gl > 0:
            hi = mid
        else:
            lo = mid
    dy = 0.5 * (lo + hi)
    lift, gf, gl = lifted(dy)
    lift += float(bank.get('lift', 0.0))
    T = Matrix.Translation((0.0, dy, lift))
    return {n: T @ M for n, M in P.items()}, lift


def bank_gap(rc, P, bank):
    """(min clearance to the face, min clearance to the flat) of the solved body: both ~0 when it lies against it."""
    a = float(bank.get('slope', 30.0))
    toe = float(bank.get('toe', -0.35))
    X = rc.body_points(P)
    h = bank_h(X[:, 1], a, toe)
    gap = (X[:, 2] - h)
    face = X[:, 1] < toe - 0.02
    c = math.cos(math.radians(a))
    return (float(gap[face].min()) * c if face.any() else None, float(gap[~face].min()) if (~face).any() else None)


BODY_CAPS = (('Hips', 'Spine'), ('Spine', 'Spine1'), ('Spine1', 'Spine2'), ('Spine2', 'Neck'), ('Neck', 'Head'),
             ('Head', None), ('LeftShoulder', 'LeftArm'), ('RightShoulder', 'RightArm'), ('LeftArm', 'LeftForeArm'),
             ('RightArm', 'RightForeArm'), ('LeftUpLeg', 'LeftLeg'), ('RightUpLeg', 'RightLeg'))


def capsules(rc, P, bones=BODY_CAPS):
    """Body capsules (a, b, r) of a solved body for contact between two men: segment from the bone head to the
    given child's head (or along the bone), radius = 85th percentile distance of the bone's proxy points."""
    X = rc.body_points(P)
    out = []
    for b, c in bones:
        n = P_ + b
        if n not in P or n not in rc.pb_names:
            continue
        a_ = np.array(P[n].translation)
        if c and P_ + c in P:
            b_ = np.array(P[P_ + c].translation)
        else:
            b_ = a_ + np.array(P[n].to_3x3().col[1]) * rc.rig.len[n]
        pts = X[rc.pidx == rc.pb_names.index(n)]
        if len(pts) == 0:
            continue
        r = float(np.percentile(_seg_dist(pts, a_, b_), 85))
        out.append((a_, b_, r))
    return out


def _seg_dist(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(1e-9, ab @ ab), 0.0, 1.0)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


def rest_on(XB, XA, u, cell=0.035, margin=0.004):
    """Signed distance to move body B (points XB) along the unit direction u so that it just rests ON body A
    (points XA): a height field along u on a cell grid perpendicular to it (each column: B's lowest point above
    A's highest).  Negative = B can come closer.  Returns None if they never overlap in plan."""
    u = np.asarray(u, dtype=np.float64)
    u = u / np.linalg.norm(u)
    e1 = np.cross(u, [0.0, 0.0, 1.0] if abs(u[2]) < 0.9 else [1.0, 0.0, 0.0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(u, e1)
    def key(X):
        return np.stack([np.floor(X @ e1 / cell), np.floor(X @ e2 / cell)], 1).astype(np.int64)
    ka, kb = key(XA), key(XB)
    ha, hb = XA @ u, XB @ u
    da = {}
    for (i, j), h in zip(map(tuple, ka), ha):
        if h > da.get((i, j), -1e9):
            da[(i, j)] = h
    need = None
    for (i, j), h in zip(map(tuple, kb), hb):
        t = da.get((i, j))
        if t is not None:
            d = t + margin - h
            need = d if need is None else max(need, d)
    return need


def penetration(pts, caps):
    """Deepest penetration (m) of points into the capsules (<= 0: no contact)."""
    worst = -1.0
    for a, b, r in caps:
        worst = max(worst, float((r - _seg_dist(pts, a, b)).max()))
    return worst


def _lay_flat(rc, S, P, g):
    """Tilt a lying body (root pitch) until the chest and the shins touch the ground together, then contact."""
    S2 = S
    dp = 0.0
    for it in range(3):
        X = rc.body_points(P)
        up = X[rc.split_up]
        lo = X[rc.split_lo]
        if len(up) == 0 or len(lo) == 0:
            break
        iu, il = int(np.argmin(up[:, 2])), int(np.argmin(lo[:, 2]))
        L = float(np.linalg.norm(up[iu, :2] - lo[il, :2]))
        if L < 0.2:
            break
        dd = math.degrees(math.atan2(lo[il, 2] - up[iu, 2], L)) * g['flat']
        if abs(dd) < 0.4:
            break
        # sign: face down (pitch ~ +90) - more pitch lowers the head end; face up (pitch ~ -90) the opposite
        sgn = 1.0 if S['root']['rot'][0] >= 0 else -1.0
        dp -= dd * sgn
        S2 = copy.deepcopy(S)
        S2['root']['rot'][0] = S['root']['rot'][0] + dp
        S2['gnd'] = dict(clamp=0.0, contact=0.0, flat=0.0)
        P, _x = solve(rc, S2)
    X = rc.body_points(P)
    touch = -float(X[:, 2].min())
    dz = g['contact'] * touch + (1 - g['contact']) * max(0.0, touch) * g['clamp']
    if abs(dz) > 1e-5:
        P = _shift(P, dz)
    return P, dz


def _fingers(rc, S, ikw, xl, xin, rng):
    info = rc.info
    F = info.get('fingers', {})
    out = {}
    r = rng or random.Random(rc.seed)
    for k_, side, sx in SIDES:
        rel = pp.relaxed_fingers(side, S['relax'][k_], random.Random(rc.seed * 3 + (1 if k_ == 'L' else 2)))
        grip = None
        w = 0.0
        if ikw[k_] > 1e-4 and F.get(k_):
            grip, w = F[k_], ikw[k_]
        elif k_ == 'L' and xl > 1e-4 and F.get('XL'):
            grip, w = F['XL'], xl
        fw = S['fist'][k_]
        fs = pp.fist(side, 1.0)
        if k_ == 'R' and rc.ex == 'ammo_box' and xin > 0.5:
            fs, fw = pp.fist(side, 0.9), max(fw, xin)
        for n, q0 in rel.items():
            q = Quaternion(q0)
            if grip is not None and n in grip:
                qg = Quaternion(grip[n])
                if q.dot(qg) < 0:
                    qg = -qg
                q = q.slerp(qg, w)
            if fw > 1e-4 and n in fs:
                qf = Quaternion(fs[n])
                if q.dot(qf) < 0:
                    qf = -qf
                q = q.slerp(qf, min(1.0, fw))
            out[n] = q
    return out


def basis(rc, P):
    """Armature-space matrices -> pose-bone basis (loc, quat) for every bone in P."""
    rig = rc.rig
    out = {}
    for n in rig.order:
        if n not in P:
            continue
        p = rig.parent[n]
        X = rig.rest[n] if p is None else (P[p] if p in P else rig.rest[p]) @ rc.rinv[p] @ rig.rest[n]
        Bm = X.inverted() @ P[n]
        loc, q, _ = Bm.decompose()
        out[n] = (loc if (p is None or n.startswith('ctl_')) else Vector((0, 0, 0)), q)
    return out


def apply_spec(rc, arm, S, rng=None, frame=None):
    """Round 2b: solve ONE spec and write it straight into the pose bones of `arm` (any armature on rc's rig) - no
    Action.  This is how people_pose makes its static run poses from the very cycles the crowd runs with
    (people_pose.SAMPLED), so stills and animation agree.  Keyframed when frame is given.  Returns (P, ex)."""
    rig = rc.rig
    P, ex = solve(rc, S, rng or random.Random(0))
    Bs = basis(rc, P)
    deform = set(pb.BONES)
    pbs = arm.pose.bones
    for n, (loc, q) in Bs.items():
        if not (n in deform or n == 'ctl_weapon') or n not in pbs:
            continue
        b = pbs[n]
        b.rotation_mode = 'QUATERNION'
        b.rotation_quaternion = q
        b.scale = (1, 1, 1)
        root = rig.parent[n] is None or n.startswith('ctl_')
        b.location = loc if root else Vector((0, 0, 0))
        if frame is not None:
            b.keyframe_insert('rotation_quaternion', frame=frame)
            if root:
                b.keyframe_insert('location', frame=frame)
    for n, q in ex['fingers'].items():
        if n in pbs:
            pbs[n].rotation_mode = 'QUATERNION'
            pbs[n].rotation_quaternion = q
            if frame is not None:
                pbs[n].keyframe_insert('rotation_quaternion', frame=frame)
    for path, v in ex['infl'].items():
        head, attr = path.rsplit('.', 1)
        try:
            ob = arm.path_resolve(head)
        except ValueError:
            continue
        setattr(ob, attr, float(v))
        if frame is not None:
            ob.keyframe_insert(attr, frame=frame)
    if 'ctl_grip.L' in rig.rest and 'ctl_grip.L' in pbs:
        b = arm.data.bones['ctl_grip.L']
        Rc = arm.data.bones['ctl_carry'].matrix_local.to_3x3()
        pbs['ctl_grip.L'].location = b.matrix_local.to_3x3().inverted() @ (Rc @ Vector((0, -ex['slide'], 0)))
        if frame is not None:
            pbs['ctl_grip.L'].keyframe_insert('location', frame=frame)
    return P, ex


# ====================================================================================================== baking
CTL_KEYED = ('ctl_weapon', 'ctl_grip.L')


def bake(rc, name, frames, spec_at, cyclic=False, meta=None, step_keys=None):
    """Solve spec_at(f) for every f in frames and write one Action (layered/slotted, Bezier keys).
    frames: increasing floats (sub-frames allowed).  Returns the Action."""
    cols = {}
    prevq = {}
    rng = random.Random(zlib.crc32(name.encode()))
    rig = rc.rig
    deform = set(pb.BONES)
    fingers_all = set()
    slide_bone = 'ctl_grip.L' in rig.rest
    contacts = []
    rerr = [0.0, 0.0]
    for f in frames:
        S = spec_at(f)
        P, ex = solve(rc, S, rng)
        Bs = basis(rc, P)
        rerr = [max(rerr[0], ex['reach']['L']), max(rerr[1], ex['reach']['R'])]
        for n, (loc, q) in Bs.items():
            if not (n in deform or n == 'ctl_weapon'):
                continue
            pq = prevq.get(n)
            if pq is None:
                if q.w < 0:
                    q = -q
            elif pq.dot(q) < 0:
                q = -q
            prevq[n] = q
            dp = f'pose.bones["{n}"].rotation_quaternion'
            for i in range(4):
                cols.setdefault((dp, i), []).append(q[i])
            if rig.parent[n] is None or n.startswith('ctl_'):
                dl = f'pose.bones["{n}"].location'
                for i in range(3):
                    cols.setdefault((dl, i), []).append(loc[i])
        for n, q in ex['fingers'].items():
            pq = prevq.get(n)
            if pq is not None and pq.dot(q) < 0:
                q = -q
            prevq[n] = q
            fingers_all.add(n)
            dp = f'pose.bones["{n}"].rotation_quaternion'
            for i in range(4):
                cols.setdefault((dp, i), []).append(q[i])
        for path, v in ex['infl'].items():
            cols.setdefault((path, 0), []).append(float(v))
        if slide_bone:
            b = rig.arm.data.bones['ctl_grip.L']
            Rc = rig.arm.data.bones['ctl_carry'].matrix_local.to_3x3()
            v = b.matrix_local.to_3x3().inverted() @ (Rc @ Vector((0, -ex['slide'], 0)))
            for i in range(3):
                cols.setdefault(('pose.bones["ctl_grip.L"].location', i), []).append(v[i])
        # contact record (feet in armature space) for terrain following
        fl = P[P_ + 'LeftFoot'].translation
        fr = P[P_ + 'RightFoot'].translation
        hp = P[P_ + 'Hips'].translation
        hd = P[P_ + 'Head'].translation
        # columns: L ankle x, y, plant | R ankle x, y, plant | travel x, y, yaw, z | hips x, y, z | head x, y, z
        contacts.append([round(fl.x, 4), round(fl.y, 4), round(S['legs']['L']['plant'], 3),
                         round(fr.x, 4), round(fr.y, 4), round(S['legs']['R']['plant'], 3),
                         round(S['travel'][0], 4), round(S['travel'][1], 4), round(S['travel'][2], 3),
                         round(S['travel'][3], 4), round(hp.x, 4), round(hp.y, 4), round(hp.z, 4),
                         round(hd.x, 4), round(hd.y, 4), round(hd.z, 4)])
    act = bpy.data.actions.new(name)
    slot = act.slots.new(id_type='OBJECT', name='Rig')
    lay = act.layers.new('Layer')
    st = lay.strips.new(type='KEYFRAME')
    cb = st.channelbags.new(slot)
    fr = np.array(frames, dtype=np.float64)
    for (path, idx), vals in cols.items():
        fc = cb.fcurves.new(path, index=idx)
        n = len(vals)
        fc.keyframe_points.add(n)
        co = np.empty(n * 2)
        co[0::2] = fr
        co[1::2] = np.array(vals)
        fc.keyframe_points.foreach_set('co', co)
        if cyclic:
            fc.modifiers.new('CYCLES')
        fc.update()
    act.use_fake_user = False
    m = dict(meta or {})
    m.update(reach_err=[round(x, 4) for x in rerr], name=name, frames=[float(frames[0]), float(frames[-1])], cyclic=bool(cyclic), contacts=contacts,
             fstep=float(frames[1] - frames[0]) if len(frames) > 1 else 1.0)
    act['mo_meta'] = json.dumps(m)
    act.use_frame_range = True
    act.frame_start = frames[0]
    act.frame_end = frames[-1]
    act.use_cyclic = bool(cyclic)
    return act


def meta(act):
    return json.loads(act.get('mo_meta', '{}'))


def ensure_quat(arm):
    for pbn in arm.pose.bones:
        if pbn.rotation_mode != 'QUATERNION':
            pbn.rotation_mode = 'QUATERNION'


# ====================================================================================================== mocap idle
# CMU Graphics Lab Motion Capture Database (free for any use; $OMAHA_CACHE/cmu-mocap, keijiro/CMUMocap FBX).  The
# bundled clips are breakdance (subject 85) and martial-arts (subject 135) takes - no military motion fits them -
# but each subject-85 take opens with a few seconds of a man standing still.  That stillness is real human
# micro-motion (postural sway, breathing, small head adjustments) which hand keys never have, so we extract it as
# rotation deltas (spine, neck, head) and hip drift and layer it, scaled, on the idles (boat, huddle, aim holds).
IDLE_SRC = (('85_03', 1, 120), ('85_12', 1, 84))
_IDLE = {}


def _idle_raw():
    import os
    if 'raw' in _IDLE:
        return _IDLE['raw']
    cache = os.path.join(pb.CACHE, 'derived', 'cmu_idle.json')
    if os.path.exists(cache):
        _IDLE['raw'] = json.load(open(cache))
        _record_source(cache)
        return _IDLE['raw']
    bones = ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head')
    parent = dict(Spine='Hips', Spine1='Spine', Spine2='Spine1', Neck='Spine2', Head='Neck')
    out = []
    for clip, f0, f1 in IDLE_SRC:
        path = os.path.join(pb.CACHE, 'cmu-mocap', 'Animation', clip + '.fbx')
        if not os.path.exists(path):
            continue
        new = pp._import_fbx(path)
        src = next(o for o in new if o.type == 'ARMATURE')
        sc = bpy.context.scene
        fc = sc.frame_current
        Wd = src.matrix_world
        lat = (Wd @ src.data.bones['Neo_LeftUpLeg'].head_local) - (Wd @ src.data.bones['Neo_RightUpLeg'].head_local)
        lat.z = 0
        G = pp.rot_map(lat.normalized(), Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 0, 1)))
        R = {b: [] for b in bones}
        H = []
        for f in range(f0, f1 + 1):
            sc.frame_set(f)
            for b in bones:
                R[b].append((G @ (Wd @ src.pose.bones['Neo_' + b].matrix).to_3x3()).to_quaternion())
            H.append(G @ (Wd @ src.pose.bones['Neo_Hips'].head))
        sc.frame_set(fc)
        n = len(H)
        Hm = sum(H, Vector((0, 0, 0))) / n
        take = {'fps': sc.render.fps / sc.render.fps_base, 'hips': [list(h - Hm) for h in H]}
        for b in bones:
            # local rotation (relative to the parent) minus its mean, as a rotation vector in body axes
            loc = []
            for i in range(n):
                q = R[b][i] if b == 'Hips' else R[parent[b]][i].inverted() @ R[b][i]
                loc.append(q)
            qm = loc[0]
            for q in loc[1:]:
                if qm.dot(q) < 0:
                    q = -q
            acc = np.mean([[q.w, q.x, q.y, q.z] if q.dot(loc[0]) >= 0 else [-q.w, -q.x, -q.y, -q.z] for q in loc], axis=0)
            qm = Quaternion(acc).normalized()
            Rm = (R[b][0] if b == 'Hips' else R[parent[b]][0]).to_matrix()
            vals = []
            for q in loc:
                d = q @ qm.inverted()
                ax, ang = d.to_axis_angle()
                if ang > math.pi:
                    ang -= 2 * math.pi
                v = Vector(ax) * ang
                vals.append([math.degrees(v.x), -math.degrees(v.y), math.degrees(v.z)])
            take[b] = vals
        out.append(take)
        for o in new:
            d = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if isinstance(d, bpy.types.Armature) and d.users == 0:
                bpy.data.armatures.remove(d)
    if not out:
        # missing sources would silently change every idle between machines: fail loudly instead
        msg = ('motion_core: CMU mocap clips (%s) and the derived cache %s are both missing - run tools/fetch_assets.py '
               'or set OMAHA_ALLOW_NO_MOCAP=1 to bake the idles without the mocap layer' % (
                   ', '.join(c for c, _a, _b in IDLE_SRC), cache))
        if os.environ.get('OMAHA_ALLOW_NO_MOCAP'):
            print('WARNING', msg)
            _IDLE['raw'] = out
            return out
        raise RuntimeError(msg)
    try:
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        json.dump(out, open(cache, 'w'))
        _record_source(cache)
    except Exception:
        pass
    _IDLE['raw'] = out
    return out


def _record_source(path):
    """Record the derived idle file (sha256, sources, licence) in $OMAHA_CACHE/SOURCES.json."""
    import os, hashlib
    try:
        sha = hashlib.sha256(open(path, 'rb').read()).hexdigest()
        sp_ = os.path.join(pb.CACHE, 'SOURCES.json')
        d = json.load(open(sp_)) if os.path.exists(sp_) else {}
        der = d.setdefault('derived', {})
        ent = dict(sha256=sha, made_by='blender/lib/motion_core.py _idle_raw()',
                   from_clips=['cmu-mocap/Animation/%s.fbx frames %d-%d' % c for c in IDLE_SRC],
                   licence='CMU Graphics Lab Motion Capture Database: free for any use; credit: data obtained from '
                           'mocap.cs.cmu.edu, created with funding from NSF EIA-0196217')
        if der.get('cmu_idle.json') != ent:
            der['cmu_idle.json'] = ent
            json.dump(d, open(sp_, 'w'), indent=1)
    except Exception as e:                                  # read-only cache: not fatal
        print('motion_core: could not record SOURCES.json entry:', e)





def mocap_idle(n, seed, amp=1.0):
    """CMU standing micro-motion as a periodic loop of n frames at 24 fps, played back at REAL TIME (the takes are
    30 fps: take frame = i * fps / 24; the take is looped by tiling its own cross-faded loop, and the n-frame loop's
    seam is cross-faded too - never time-stretched).  Dead channels (no motion in the take) are zeroed, the hip
    drift is detrended.  Returns dict(bone -> (n, 3) degrees (pitch, roll, yaw), 'hips' -> (n, 3) metres)."""
    key = (n, seed % 2, amp)
    if key in _IDLE:
        return _IDLE[key]
    raw = _idle_raw()
    if not raw:
        return None
    take = raw[seed % len(raw)]
    rate = float(take.get('fps', 30.0) or 30.0) / FPS        # take frames per film frame
    out = {}
    tt = np.arange(n, dtype=np.float64) * rate
    xf2 = max(6, n // 6)
    Wl = np.zeros(n)
    Wl[n - xf2:] = [smooth((i + 1) / xf2) for i in range(xf2)]
    Wl = Wl[:, None]
    for b, vals in take.items():
        if b == 'fps':
            continue
        A = np.array(vals, dtype=np.float64)
        m = len(A)
        if b == 'hips':                                      # the subject drifted (85_03: 21 cm): detrend
            x = np.arange(m)
            for q in range(3):
                A[:, q] -= np.polyval(np.polyfit(x, A[:, q], 1), x)
        A[:, A.std(axis=0) < 1e-3] = 0.0                     # dead channels (85_12 Spine) carry nothing
        xf = max(4, m // 5)                                  # loop of the take itself: end cross-faded into start
        L = m - xf
        B = A[:L].copy()
        w = np.linspace(0, 1, xf)[:, None]
        B[:xf] = A[L:] * (1 - w) + A[:xf] * w

        def T(t):
            t = np.mod(t, L)
            i0 = np.floor(t).astype(int) % L
            i1 = (i0 + 1) % L
            fr = (t - np.floor(t))[:, None]
            return B[i0] * (1 - fr) + B[i1] * fr
        O = T(tt) * (1 - Wl) + T(tt - n * rate) * Wl         # the n-frame loop's own seam
        out[b] = O * amp
    _IDLE[key] = out
    return out


def add_idle(S, idle, f, amp=1.0, bones=('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'), hips=0.0):
    """Layer the mocap idle (from mocap_idle) onto spec S at loop frame f (1-based).  amp 1.0-1.5: the real take's
    amplitude (the recorded sway is a fraction of a degree; it is the frequency content that reads as alive)."""
    if idle is None:
        return S
    i = int(round(f - 1)) % len(idle['Head'])
    for b in bones:
        v = idle[b][i]
        S['spine'][b] = [S['spine'][b][q] + v[q] * amp for q in range(3)]
    if hips:
        h = idle['hips'][i]
        S['root']['pos'] = [S['root']['pos'][0] + h[0] * hips, S['root']['pos'][1] + h[1] * hips,
                            S['root']['pos'][2] + h[2] * hips * 0.5]
    return S
