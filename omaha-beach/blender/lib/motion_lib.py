"""motion_lib.py - the action library behind motion.py (authoring of every action; see motion.py README).

Every action is a GENERATOR gen(rc, var, seed) -> dict(frames=[...], spec=callable(frame) -> spec, cyclic=bool,
meta=dict(speed=m/s, root=..., events=[...], ...)).  The generator is evaluated per frame by motion_core.bake, which
solves the spec on the man's own rig (people_pose analytic limbs, people.py controls) and writes one Action.

Craft notes (what makes these read as people, not robots):
  * locomotion uses a pivoting foot (heel strike -> flat -> heel-off about the ball -> toe-off), in-place treadmill
    feet at exactly the root speed (no skating once the object follows its path at meta['speed']), swing arcs with an
    early heel flick, a foot pull-back before contact, pelvis yaw / roll / sway with a counter-rotating chest and a
    head that stabilises and glances;
  * load and water are expressed in timing and shape: loaded runs are grounded (long duty, deep knee compression,
    slow rise); wading has a long stance, a dragging swing (the foot trails, the knee leads), a forward push of the
    chest on each step and big hip rotation; chest-deep wading bobs (push off the bottom, float, settle);
  * one-shots are key poses with Kochanek-Bartels interpolation, overlapping body parts (head and arms lag the torso,
    the weapon lags the hands), anticipation before big moves and settle after them;
  * every man differs: speed, stride, lift, lean, arm swing, head-turn schedule and timing come from his seed, and
    loops are several strides long with periodic noise, so a crowd never marches in step.

Historical references for the numbers (research/forces.json, assault.json, defences.json):
  * load 60-70 lb rifleman, 80-90 lb weapons crews and engineers (forces.md 'Total load');
  * the LCVP: 36 troops, steel bow ramp, 1/4 in armour on the ramp only (forces.md craft table);
  * the tidal flat about 275 m of firm wet sand with runnels deep enough to drown in; the shingle bank up to ~2.4 m
    (defences.md beach profile); hedgehogs ~1.7 m high, Element C ~2.3-3 m (obstacle bands);
  * the MG 42: ~1,200 rpm cyclic (20 rounds per second) fired in bursts of 5-10 rounds, 50-round belt sections
    (forces.md German weapons) - the gunner's shoulder shakes at 20 Hz during a burst;
  * the M1: 8-round clip, aimed fire roughly every 1-2 s.
"""
import math, random, zlib, copy
import numpy as np
from mathutils import Vector, Matrix

import motion_core as mc
from motion_core import sp, from_pp, Keys, pnoise, noise, smooth, ease_in, ease_out, ramp, bump, FPS

P_ = mc.P_


def _r(seed, *tags):
    return random.Random(zlib.crc32(('%s:' % seed + ':'.join(str(t) for t in tags)).encode()))


def jit(r, a):
    return r.uniform(-a, a)


# ====================================================================================================== gait engine
class Gait:
    """In-place locomotion cycle.  All distances in world metres (converted to the rig's scale)."""

    def __init__(self, rc, N, v, duty, lift, seed, cycles=3, width=0.11, toe_out=7.0, y0=0.0, heel=-12.0,
                 toeoff=40.0, sink=0.0, slip=0.0, peak=0.35, reach_back=0.0, pull=0.04, knee_out=0.15,
                 lift_jit=0.15):
        self.rc, self.N, self.v, self.duty, self.lift = rc, float(N), v, duty, lift
        self.F = int(round(N * cycles))
        self.cycles = cycles
        self.width, self.toe_out, self.y0, self.heel, self.toeoff = width, toe_out, y0, heel, toeoff
        self.sink, self.slip, self.peak, self.pull, self.knee_out = sink, slip, peak, pull, knee_out
        self.L = v * duty * N / FPS                 # stance travel (m)
        self.seed = seed
        r = _r(seed, 'gait')
        nsteps = cycles * 2
        self.lj = [1.0 + jit(r, lift_jit) for _ in range(nsteps)]
        self.wj = [jit(r, 0.015) for _ in range(nsteps)]
        self.yj = [jit(r, 4.0) for _ in range(nsteps)]
        self.k = rc.k

    def phase(self, f, side):
        t = (f - 1) / self.N + (0.0 if side == 'L' else 0.5)
        cyc = math.floor(t)
        u = t - cyc
        step = (int(cyc) * 2 + (0 if side == 'L' else 1)) % (self.cycles * 2)
        return u, step

    def _foot_flat(self, side, yc, x):
        """Ankle (armature space) of a flat foot whose ankle-reference sits at (x, yc)."""
        F = self.rc.foot[side]
        return Vector((x, yc, F['A0'].z))

    def _pivot(self, side, ank_flat, th, yaw):
        """Ankle of the foot (flat-foot ankle at ank_flat, toe-out yaw in degrees) rotated by pitch th about the heel
        (th < 0) or the ball (th > 0)."""
        F = self.rc.foot[side]
        A0 = F['A0']
        Q0 = F['heel'] if th < 0 else F['ball']
        Ry_ = mc.Rz(yaw)
        Q = Vector(ank_flat) + Ry_ @ (Q0 - A0)
        return Q + (Ry_ @ mc.Rx(th)) @ (A0 - Q0)

    def leg(self, f, side, extra_lift=0.0):
        """dict(ankle (spec units), foot, toe, plant) for leg side ('L'/'R') at frame f."""
        rc = self.rc
        sx = 1.0 if side == 'L' else -1.0
        u, step = self.phase(f, side)
        F = rc.foot[side]
        A0 = F['A0']
        L = self.L
        duty = self.duty
        x = sx * (self.width + self.wj[step])
        yaw = sx * (self.toe_out + self.yj[step])
        base_y = A0.y + self.y0
        hs_pitch = self.heel
        to_pitch = self.toeoff

        def stance_pose(us):
            """us in [0,1] of the stance."""
            yc = base_y - L / 2 + L * us
            if us < 0.18:
                th = hs_pitch * (1 - smooth(us / 0.18))
            elif us > 0.5:
                th = to_pitch * ease_in((us - 0.5) / 0.5, 1.7)
            else:
                th = 0.0
            # push-off slip in sand: the ball digs back a few cm at the end of the stance
            yc += self.slip * ease_in(max(0.0, (us - 0.6) / 0.4), 2.0)
            a = self._pivot(side, self._foot_flat(side, yc, x), th, yaw)
            a.z -= self.sink * math.sin(math.pi * min(1.0, us / 0.85))
            return a, th
        if u < duty:
            us = u / duty
            a, th = stance_pose(us)
            toe = -th if th > 0 else 0.0
            plant = 1.0
        else:
            s = (u - duty) / (1 - duty)
            a0, th0 = stance_pose(1.0)
            a1, th1 = stance_pose(0.0)
            # horizontal: slow start (the heel flicks up first), reach, then pull back a little before contact
            e = ease_in(s, 1.6)
            e = smooth(e) * 0.65 + e * 0.35
            e += self.pull / max(L, 0.2) * math.sin(math.pi * min(1.0, max(0.0, (s - 0.55) / 0.45))) * (1 if s > 0.55 else 0)
            y = a0.y + (a1.y - a0.y) * e
            h = self.lift * self.lj[step] + extra_lift
            pk = self.peak
            hump = math.sin(math.pi * (s / pk) * 0.5) if s < pk else math.cos(math.pi * 0.5 * (s - pk) / (1 - pk))
            z = a0.z + (a1.z - a0.z) * smooth(s) + h * max(0.0, hump) ** 1.2
            a = Vector((a0.x, y, z))
            # pitch: from toe-off falling quickly, toes up (heel first) into the contact
            if s < 0.35:
                th = th0 + (12.0 - th0) * smooth(s / 0.35)
            else:
                th = 12.0 + (th1 - 12.0) * smooth((s - 0.35) / 0.65)
            toe = -th0 * (1 - smooth(s / 0.3)) if th0 > 0 else 0.0
            plant = 0.0
        off = (a - A0) / self.k
        return dict(ankle=[off.x, off.y, off.z], foot=[yaw, th, 0.0], toe=toe, plant=plant,
                    knee=[sx * self.knee_out, -1.0, 0.1], gz=0.0)

    def legs(self, f):
        return dict(L=self.leg(f, 'L'), R=self.leg(f, 'R'))

    def fit_z(self, root_xy=(0.0, 0.0), frac=0.975):
        """Highest root z offset (spec units) at which every planted ankle of the cycle stays within frac of the
        leg's length (so the feet never have to slide to stay under an over-stretched leg)."""
        rig = self.rc.rig
        need = 0.0
        for side, nm in (('L', 'Left'), ('R', 'Right')):
            hip = rig.head(P_ + f'{nm}UpLeg')
            l = ((rig.head(P_ + f'{nm}Leg') - hip).length + (rig.head(P_ + f'{nm}Foot') - rig.head(P_ + f'{nm}Leg')).length) * frac
            for i in range(int(self.N)):
                f = 1 + i
                g = self.leg(f, side)
                if g['plant'] < 0.5:
                    continue
                a = self.rc.foot[side]['A0'] + Vector(g['ankle']) * self.k
                h = hip + Vector((root_xy[0], root_xy[1], 0.0)) * self.k
                dxy = math.hypot(a.x - h.x, a.y - h.y)
                if dxy >= l:
                    need = min(need, -1.0)
                    continue
                zmax = a.z + math.sqrt(l * l - dxy * dxy)
                need = min(need, (zmax - h.z) / self.k)
        return need

    # periodic helpers
    def c(self, f, side='L', shift=0.0):
        u, _ = self.phase(f, side)
        return math.cos(2 * math.pi * (u - shift))

    def c2(self, f, shift=0.0):
        """twice per cycle (once per step), peaks at each foot's mid-stance + shift (cycle units)."""
        u, _ = self.phase(f, 'L')
        return math.cos(4 * math.pi * (u - self.duty / 2 - shift))

    def pn(self, f, tag, amp, octaves=2):
        return pnoise(f - 1, self.F, zlib.crc32(f'{self.seed}:{tag}'.encode()), octaves, amp)


def _spine_osc(G, f, lean, pel_yaw, pel_roll, chest_yaw, bob_pitch=0.0, head_stab=0.8, look=(0.0, 0.0),
               lag_head=2.0, lag_chest=1.0, spine_w=(0.45, 0.3, 0.25)):
    """Spine dict for a gait: lean = (hips, spine, spine1, spine2, neck, head) base pitches."""
    cy = G.c(f, 'L')                      # +1 at left heel strike
    cyc = G.c(f - lag_chest, 'L')
    cyh = G.c(f - lag_head, 'L')
    rl = G.c(f, 'L', G.duty / 2)          # +1 at left mid-stance
    b2 = G.c2(f, -0.03)
    hips = [lean[0] + bob_pitch * b2, pel_roll * rl, -pel_yaw * cy]
    tot = pel_yaw + chest_yaw
    sw = spine_w
    spine = [lean[1] + bob_pitch * 0.5 * G.c2(f - 1, -0.03), -pel_roll * rl * 0.5, tot * sw[0] * cyc]
    spine1 = [lean[2], -pel_roll * rl * 0.35, tot * sw[1] * cyc]
    spine2 = [lean[3], -pel_roll * rl * 0.15, tot * sw[2] * cyc]
    osc_p = bob_pitch * 1.5 * G.c2(f - lag_head, -0.03)
    neck = [lean[4] - osc_p * head_stab * 0.5 + look[1] * 0.4, pel_roll * rl * 0.2 * head_stab,
            -chest_yaw * cyh * head_stab * 0.6 + look[0] * 0.45]
    head = [lean[5] - osc_p * head_stab * 0.5 + look[1] * 0.6, pel_roll * rl * 0.15 * head_stab,
            -chest_yaw * cyh * head_stab * 0.4 + look[0] * 0.55]
    return dict(Hips=hips, Spine=spine, Spine1=spine1, Spine2=spine2, Neck=neck, Head=head)


def _arm_swing(G, f, amp, base_L, base_R, lag=2.0, elbow_bend=0.0):
    """Free arms swinging opposite to the legs (chest frame).  base_*: dict(wrist, elbow, fd, palm)."""
    out = {}
    for side, sx in (('L', 1.0), ('R', -1.0)):
        b = copy.deepcopy(base_L if side == 'L' else base_R)
        c = G.c(f - lag, 'L') * (1 if side == 'L' else -1)       # left arm forward when the right leg is
        w = list(b['wrist'])
        w[1] += amp * c * 1.0
        w[2] += amp * 0.35 * max(0.0, -c) - elbow_bend * 0.0
        b['wrist'] = w
        out[side] = b
    return out


def _look(seed, f, F, amp_yaw=20.0, amp_pitch=6.0, glances=2, periodic=True):
    """Head look schedule: mostly forward with a few seeded glances (to the bluff, sideways, at a mate)."""
    r = _r(seed, 'look')
    yaw = pnoise(f, F, zlib.crc32(f'{seed}:ly'.encode()), 2, amp_yaw * 0.25) if periodic else \
        noise(f, 30, zlib.crc32(f'{seed}:ly'.encode()), 2, amp_yaw * 0.25)
    pitch = pnoise(f, F, zlib.crc32(f'{seed}:lp'.encode()), 2, amp_pitch * 0.5) if periodic else 0.0
    for g in range(glances):
        c = r.uniform(0.1, 0.9) * F
        d = r.uniform(10, 22)
        a = r.choice((-1, 1)) * r.uniform(0.5, 1.0) * amp_yaw
        x = (f - c)
        if periodic:
            x = (x + F / 2) % F - F / 2
        yaw += a * math.exp(-(x / d) ** 4)
    return yaw, pitch


# ------------------------------------------------------------------------------------- common arm / weapon specs
FREE_RUN = dict(L=dict(wrist=[0.04, -0.12, -0.36], elbow=[0.3, 0.8, -0.1], fd=[0.0, -0.5, -1.0], palm=[-1.0, 0.0, 0.0]),
                R=dict(wrist=[-0.04, -0.12, -0.36], elbow=[-0.3, 0.8, -0.1], fd=[0.0, -0.5, -1.0], palm=[1.0, 0.0, 0.0]))
FREE_WADE = dict(L=dict(wrist=[0.22, -0.32, -0.20], elbow=[0.8, 0.4, -0.4], fd=[0.4, -0.6, -0.3], palm=[0.0, 0.2, -1.0]),
                 R=dict(wrist=[-0.22, -0.32, -0.20], elbow=[-0.8, 0.4, -0.4], fd=[-0.4, -0.6, -0.3], palm=[0.0, 0.2, -1.0]))
FREE_HIGH = dict(L=dict(wrist=[0.12, -0.30, 0.10], elbow=[0.8, 0.2, -0.4], fd=[0.0, -0.4, 1.0], palm=[-1.0, 0.0, 0.0]),
                 R=dict(wrist=[-0.12, -0.30, 0.10], elbow=[-0.8, 0.2, -0.4], fd=[0.0, -0.4, 1.0], palm=[1.0, 0.0, 0.0]))


def W(**kw):
    w = {m: 0.0 for m in mc.WMODES}
    w.update(kw)
    return w


# ====================================================================================================== locomotion
def gen_run_loaded(rc, var, seed):
    """Hunched, grounded run with ~30 kg of kit on firm wet sand: long duty (little flight), deep knee compression
    at each landing, slow rise, rifle at port tipped forward, head up toward the bluff."""
    r = _r(seed, 'run', var)
    k = r.uniform(0.92, 1.08)
    N = round(r.uniform(17.0, 18.5))                     # ~160-170 steps / min: short, quick, loaded steps
    v = r.uniform(2.3, 2.75) * k
    G = Gait(rc, N, v, duty=r.uniform(0.39, 0.42), lift=r.uniform(0.24, 0.30), seed=seed + 11 * var, cycles=3,
             width=0.10, toe_out=6, heel=-4, toeoff=50, sink=0.012, slip=0.025, peak=0.30, pull=0.04, y0=0.08,
             knee_out=0.2)
    lean = r.uniform(19, 25)          # round 2: was 13-17 (read as an upright jog next to the reference frames)
    base = sp(arm_frame='chest', w=W(port=0.55, low=0.45))
    F = G.F
    bob = r.uniform(0.04, 0.055)
    z0 = min(-0.07, G.fit_z((0.0, -0.03)) - 0.01)

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        b2 = G.c2(f, -0.04)                                # +1 at mid-stance: lowest point in a run
        comp = (0.5 + 0.5 * b2) ** 0.8
        S['root']['pos'] = [0.035 * G.c(f, 'L', G.duty / 2) * 0.5,
                            -0.03, z0 - bob * comp + 0.012 * G.pn(f, 'rz', 1)]
        ly, lp = _look(seed + var, f, F, 22, 6)
        S['spine'] = _spine_osc(G, f, (lean, 8 + G.pn(f, 'sp', 2), 6, 3, -19, -17 + lp), pel_yaw=7, pel_roll=4.5,
                                chest_yaw=5, bob_pitch=2.5, look=(ly, 0))
        S['arms'] = _arm_swing(G, f, 0.10, FREE_RUN['L'], FREE_RUN['R'])
        # the rifle swings across the chest with the torso and lags the landings
        S['wpn'] = dict(off=[0.0, 0.0, 0.018 * G.c2(f - 2, -0.04)],
                        rot=[-6 + 3.0 * G.c2(f - 2), 3.0 * G.c(f - 2, 'L'), 4.0 * G.c(f - 3, 'L')])
        S['clav'] = dict(L=[6, 2 + 2 * G.c2(f - 1)], R=[6, 2 + 2 * G.c2(f - 1)])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle'))


def gen_sprint_crouched(rc, var, seed):
    """Short crouched dash between cover: deep forward lean, low hips, fast cadence, rifle low in both hands, head
    pulled in but eyes forward."""
    r = _r(seed, 'sprint', var)
    N = round(r.uniform(15.5, 17.0))
    v = r.uniform(3.3, 3.9)
    G = Gait(rc, N, v, duty=r.uniform(0.33, 0.36), lift=r.uniform(0.2, 0.26), seed=seed + 13 * var, cycles=3,
             width=0.10, toe_out=5, heel=-3, toeoff=55, sink=0.01, slip=0.03, peak=0.34, pull=0.05, y0=0.08,
             knee_out=0.2)
    lean = r.uniform(36, 43)          # round 2: 31-38 (was 26-32); round 2b: deeper still - bent double with the
    #                                   helmet ahead of the knees (dday/charge.jpg: backs pitched 50-60 degrees)
    base = sp(arm_frame='chest', w=W(low=0.8, port=0.2))
    F = G.F
    z0 = min(-0.16, G.fit_z((0.0, -0.04)) - 0.01)

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        b2 = G.c2(f, -0.04)
        comp = (0.5 + 0.5 * b2) ** 0.8
        S['root']['pos'] = [0.03 * G.c(f, 'L', G.duty / 2) * 0.5, -0.04, z0 - 0.05 * comp]
        ly, lp = _look(seed + var + 5, f, F, 14, 4, glances=1)
        S['spine'] = _spine_osc(G, f, (lean, 10, 7, 4, -28, -20), pel_yaw=9, pel_roll=4, chest_yaw=6, bob_pitch=3,
                                look=(ly, 0))
        S['arms'] = _arm_swing(G, f, 0.14, FREE_RUN['L'], FREE_RUN['R'])
        S['wpn'] = dict(off=[0.0, -0.03, -0.02 + 0.02 * G.c2(f - 2)],
                        rot=[-10 + 4.0 * G.c2(f - 2), 4.0 * G.c(f - 2, 'L'), 5.0 * G.c(f - 3, 'L')])
        S['clav'] = dict(L=[10, 0], R=[10, 0])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle'))


def gen_walk_crouched(rc, var, seed):
    """Crouched shuffle (moving up inside the craft, edging along the shingle)."""
    r = _r(seed, 'walkc', var)
    N = round(r.uniform(28, 32))
    v = r.uniform(1.0, 1.25)
    G = Gait(rc, N, v, duty=0.62, lift=0.07, seed=seed + 17 * var, cycles=2, width=0.12, toe_out=8, heel=-10,
             toeoff=28, peak=0.45, pull=0.02, y0=-0.02)
    base = sp(arm_frame='chest', w=W(port=1.0))
    F = G.F

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        S['root']['pos'] = [0.03 * G.c(f, 'L', G.duty / 2), 0.08, -0.24 + 0.015 * G.c2(f)]
        ly, lp = _look(seed + var + 7, f, F, 25, 5)
        S['spine'] = _spine_osc(G, f, (24, 10, 6, 3, -22, -18), pel_yaw=5, pel_roll=3, chest_yaw=3, bob_pitch=1,
                                look=(ly, lp))
        S['arms'] = _arm_swing(G, f, 0.05, FREE_RUN['L'], FREE_RUN['R'])
        S['wpn'] = dict(off=[0, 0, 0.008 * G.c2(f - 2)], rot=[2 * G.c2(f - 2), 2 * G.c(f - 2), 3 * G.c(f - 3)])
        S['clav'] = dict(L=[6, 0], R=[6, 0])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle'))


def gen_wade_knee(rc, var, seed):
    """Knee-deep high-stepping jog through the shallows: knees lifted high to clear the water, short strides."""
    r = _r(seed, 'wadek', var)
    N = round(r.uniform(24, 27))
    v = r.uniform(1.5, 1.9)
    G = Gait(rc, N, v, duty=0.52, lift=r.uniform(0.30, 0.36), seed=seed + 19 * var, cycles=3, width=0.12,
             toe_out=8, heel=-4, toeoff=30, sink=0.02, peak=0.42, pull=0.03, y0=-0.05, knee_out=0.25)
    base = sp(arm_frame='chest', w=W(port=0.6, high=0.4))
    F = G.F

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        S['root']['pos'] = [0.045 * G.c(f, 'L', G.duty / 2), 0.05, -0.09 + 0.03 * G.c2(f, 0.06)]
        ly, lp = _look(seed + var + 3, f, F, 18, 5)
        S['spine'] = _spine_osc(G, f, (14, 6, 4, 2, -12, -10), pel_yaw=9, pel_roll=6, chest_yaw=6, bob_pitch=2.5,
                                look=(ly, lp))
        S['arms'] = _arm_swing(G, f, 0.05, FREE_WADE['L'], FREE_WADE['R'])
        S['wpn'] = dict(off=[0, 0, 0.02 + 0.015 * G.c2(f - 2)], rot=[4 * G.c2(f - 3), 5 * G.c(f - 2), 6 * G.c(f - 3)])
        S['clav'] = dict(L=[8, 6], R=[8, 6])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle',
                                                                depth=(0.25, 0.6)))


def gen_wade_waist_deep(rc, var, seed):
    """Waist-deep wading: rifle held high, chest pushing the water, long stance, the swing foot trailing (water
    drag) then reaching, big hip rotation, a lurch forward on each step."""
    r = _r(seed, 'wadew', var)
    N = round(r.uniform(40, 46))
    v = r.uniform(0.5, 0.65)
    G = Gait(rc, N, v, duty=0.64, lift=r.uniform(0.10, 0.14), seed=seed + 23 * var, cycles=2, width=0.13,
             toe_out=10, heel=-6, toeoff=26, sink=0.01, peak=0.55, pull=0.0, y0=-0.04, knee_out=0.3,
             lift_jit=0.25)
    base = sp(arm_frame='chest', w=W(port=1.0))
    F = G.F
    lean = r.uniform(12, 18)

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        # drag: during the swing the knee leads (pole forward-up), the ankle trails
        for side in ('L', 'R'):
            u, _ = G.phase(f, side)
            if u > G.duty:
                s = (u - G.duty) / (1 - G.duty)
                S['legs'][side]['ankle'][1] += 0.06 * math.sin(math.pi * s) / rc.k
        push = G.c2(f, 0.12)                       # lurch after each push-off
        S['root']['pos'] = [0.05 * G.c(f, 'L', G.duty / 2), 0.03, -0.06 + 0.022 * G.c2(f, 0.02)]
        ly, lp = _look(seed + var + 9, f, F, 16, 4)
        S['spine'] = _spine_osc(G, f, (lean + 3 * push, 6, 3, 0, -8, -8 + lp), pel_yaw=13, pel_roll=6, chest_yaw=9,
                                bob_pitch=0.0, look=(ly, 0), lag_chest=3, lag_head=5, head_stab=0.7)
        S['arms'] = _arm_swing(G, f, 0.03, FREE_WADE['L'], FREE_WADE['R'], lag=4)
        # rifle held up across the chest at shoulder height, clear of the water
        S['wpn'] = dict(off=[0.02 * G.c(f - 4), -0.04, 0.20 + 0.02 * G.c2(f - 4)],
                        rot=[-10 + 3 * G.c2(f - 4), 6 * G.c(f - 4), 8 * G.c(f - 5)])
        S['clav'] = dict(L=[8, 10], R=[8, 10])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle',
                                                                depth=(0.6, 1.15)))


def gen_wade_chest_deep(rc, var, seed):
    """Chest-deep: the man half floats - he pushes off the bottom with one leg, glides, settles; rifle held up over
    the head, chin raised out of the water."""
    r = _r(seed, 'wadec', var)
    N = round(r.uniform(50, 58))
    v = r.uniform(0.32, 0.42)
    G = Gait(rc, N, v, duty=0.58, lift=0.08, seed=seed + 29 * var, cycles=2, width=0.14, toe_out=12, heel=-4,
             toeoff=30, peak=0.5, pull=0.0, y0=-0.02, knee_out=0.35, lift_jit=0.3)
    base = sp(arm_frame='chest', w=W(high=1.0))
    F = G.F

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        for side in ('L', 'R'):
            u, _ = G.phase(f, side)
            S['legs'][side]['plant'] = 0.85 if u < G.duty else 0.0
            if u > G.duty:
                s = (u - G.duty) / (1 - G.duty)
                S['legs'][side]['ankle'][1] += 0.08 * math.sin(math.pi * s) / rc.k
        # buoyant bob: a push off the bottom lifts him 6-8 cm, then he sinks slowly back
        u, _ = G.phase(f, 'L')
        ph = (2 * u + 0.15) % 1.0
        bobz = 0.07 * (ease_out(ph / 0.3) if ph < 0.3 else 1 - smooth((ph - 0.3) / 0.7))
        S['root']['pos'] = [0.04 * G.c(f, 'L', G.duty / 2), 0.0, -0.05 + bobz]
        ly, lp = _look(seed + var + 21, f, F, 12, 3, glances=1)
        S['spine'] = _spine_osc(G, f, (6, 2, 0, -3, -14, -12), pel_yaw=10, pel_roll=5, chest_yaw=7, bob_pitch=0,
                                look=(ly, 0), lag_chest=4, lag_head=6)
        S['arms'] = _arm_swing(G, f, 0.02, FREE_HIGH['L'], FREE_HIGH['R'], lag=5)
        # rifle held overhead with both hands, across the body, the arms nearly straight
        S['wpn'] = dict(off=[0.03 * G.c(f - 5), 0.10, 0.46 + 0.03 * bobz / 0.07],
                        rot=[-12 + 3 * G.c2(f - 5), 6 * G.c(f - 5), 42 + 6 * G.c(f - 6)])
        S['clav'] = dict(L=[4, 22], R=[4, 22])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle',
                                                                depth=(1.15, 1.5)))


def gen_walk_loaded(rc, var, seed):
    """Exhausted, waterlogged trudge across the tidal flat (about 275 m of it at 06:30, defences.md; accounts in
    assault.md of men who walked upright or stumbled under fire, too spent to run): upright, shoulders slumped, head
    down with now and then a look up at the bluff, heavy heel strikes in soft wet sand, short shuffling swing, wide
    base and a side-to-side wobble.  1.0-1.3 m/s.  var 0: rifle low in the right hand, the left arm swinging;
    var 1: rifle at a low port in both hands;  var 2: rifle slung, both arms hanging and swinging."""
    r = _r(seed, 'walkl', var)
    N = round(r.uniform(30, 35))                         # ~85-95 steps / min
    v = r.uniform(1.0, 1.3)
    G = Gait(rc, N, v, duty=r.uniform(0.60, 0.64), lift=r.uniform(0.07, 0.10), seed=seed + 31 * var, cycles=2,
             width=0.14, toe_out=9, heel=-15, toeoff=24, sink=0.018, slip=0.01, peak=0.42, pull=0.02, y0=0.0,
             knee_out=0.18, lift_jit=0.3)
    vv = var % 3
    if vv == 0:
        base = sp(arm_frame='chest', w=W(low=1.0))
        base['ik'] = dict(L=0.0, R=1.0)
    elif vv == 1:
        base = sp(arm_frame='chest', w=W(port=0.4, low=0.6))
    else:
        base = sp(arm_frame='chest', w=W(sling=1.0))
        base['carry'] = 0.0
        base['ik'] = dict(L=0.0, R=0.0)
    F = G.F
    lean = r.uniform(4, 9)
    z0 = min(-0.03, G.fit_z((0.0, 0.0)) - 0.01)
    wob = r.uniform(0.03, 0.05)

    def spec(f):
        S = copy.deepcopy(base)
        S['legs'] = G.legs(f)
        S['root']['pos'] = [wob * G.c(f, 'L', G.duty / 2), 0.0, z0 - 0.025 * (0.5 + 0.5 * G.c2(f, -0.02))]
        ly, lp = _look(seed + var + 41, f, F, 26, 10, glances=2)
        up = max(0.0, lp) * 1.5                           # the occasional look up at the bluff
        S['spine'] = _spine_osc(G, f, (lean, 3, 2, 4 + G.pn(f, 'slump', 2), 4 - up, 14 - up * 1.4), pel_yaw=6,
                                pel_roll=6.5, chest_yaw=4, bob_pitch=1.5, look=(ly, 0), head_stab=0.5)
        S['arms'] = _arm_swing(G, f, 0.07, FREE_RUN['L'], FREE_RUN['R'], lag=3)
        for k_, sx in (('L', 1), ('R', -1)):
            S['arms'][k_]['wrist'] = [S['arms'][k_]['wrist'][0] + sx * 0.04, S['arms'][k_]['wrist'][1] + 0.06,
                                      S['arms'][k_]['wrist'][2] - 0.10]
        S['relax'] = dict(L=1.2, R=1.2)
        S['wpn'] = dict(off=[0, 0, 0.01 * G.c2(f - 3)], rot=[3 * G.c2(f - 3), 2 * G.c(f - 3), 4 * G.c(f - 4)])
        S['clav'] = dict(L=[2, -6], R=[2, -6])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(speed=v, cycle=N, duty=G.duty, kind='cycle'))


GENERATORS = dict(
    walk_loaded=gen_walk_loaded,
    run_loaded=gen_run_loaded,
    sprint_crouched=gen_sprint_crouched,
    walk_crouched=gen_walk_crouched,
    wade_knee=gen_wade_knee,
    wade_waist_deep=gen_wade_waist_deep,
    wade_chest_deep=gen_wade_chest_deep,
)

import motion_acts as _ma
GENERATORS.update(_ma.GENERATORS)
VARIANTS = dict(_ma.VARIANTS, walk_loaded=3)
