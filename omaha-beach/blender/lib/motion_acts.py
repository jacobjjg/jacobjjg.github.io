"""motion_acts.py - key-pose actions for motion.py (one-shots, fire, falls, idles, German actions, two-man actions).

Authoring style: a few key poses per action (people_pose's validated poses as starting points, then adjusted), timed
in frames at 24 fps and interpolated by motion_core.Keys (Kochanek-Bartels; tension 1 = ease / hold at the key),
with overlap lags (head and arms trail the torso, the weapon trails the hands).  Procedural layers on top: breathing,
seeded aim drift, recoil impulses (decaying springs), flinches, head glances.  Feet that must stay put use a
footstep Plan (planted positions in the action's world frame, converted to in-place targets every frame).

Round 2b: the hit falls (hit_fall_forward / hit_fall_back / hit_spin_fall) are keyed on GROUND-TRUE mid-fall poses:
_preground(rc, pose, ...) solves a body-frame key once and moves its root until its lowest point touches the sand.
Before, the buckling / kneeling keys had their feet 30-40 cm under the ground and the per-frame clamp carried the
whole man back up (hips at 1.1 m through half the fall, then a pop).  Measured hips height per two frames now, e.g.
hit_fall_back var 0: 1.01 1.01 1.05 0.90 0.67 0.51 0.34 0.25 0.27 (was 1.10 1.10 1.15 1.15 1.15 0.97 0.69 0.47).
"""
import math, random, zlib, copy
import numpy as np
from mathutils import Vector, Matrix

import motion_core as mc
from motion_core import sp, from_pp, Keys, pnoise, noise, smooth, ease_in, ease_out, ramp, bump, FPS, merge

P_ = mc.P_


def _r(seed, *tags):
    return random.Random(zlib.crc32(('%s:' % seed + ':'.join(str(t) for t in tags)).encode()))


def W(**kw):
    w = {m: 0.0 for m in mc.WMODES}
    w.update(kw)
    return w


def add(a, b, s=1.0):
    return [x + y * s for x, y in zip(a, b)]


def spring(t, freq=2.5, damp=5.0):
    """Unit impulse response of a damped spring (t in seconds, >= 0): 0 at 0, peak ~1 early, decays."""
    if t < 0:
        return 0.0
    return math.exp(-damp * t) * math.sin(2 * math.pi * freq * t) / max(1e-6, math.exp(-damp / (4 * freq)))


def kick(f, f_shot, rise=0.6, decay=6.0):
    """Recoil envelope: instant rise (within `rise` frames), exponential recovery (frames)."""
    t = f - f_shot
    if t < 0:
        return 0.0
    if t < rise:
        return t / rise
    return math.exp(-(t - rise) / decay)


# ====================================================================================================== base poses
def B(name, frame=None, **ov):
    o = from_pp(name)
    if frame:
        o['frame'] = frame
    return merge(o, ov)


def supine():
    """Lying on the back (head toward +Y), arms loose, knees slightly bent - a body-frame pose."""
    o = sp(frame='body', arm_frame='root')
    o['root']['rot'] = [-90.0, 0.0, 0.0]
    o['spine'] = dict(Hips=[0, 0, 0], Spine=[2, 0, 0], Spine1=[2, 0, 0], Spine2=[0, 0, 0], Neck=[8, 0, 0], Head=[4, 0, 0])
    o['legs'] = dict(L=dict(ankle=[0.06, -0.04, 0.10], knee=[0.25, -1, 0], foot=[14, 30, 0], toe=0, plant=0.0, gz=0.0),
                     R=dict(ankle=[-0.04, -0.02, 0.04], knee=[-0.2, -1, 0], foot=[-10, 35, 0], toe=0, plant=0.0, gz=0.0))
    for k, sx in (('L', 1), ('R', -1)):
        o['arms'][k].update(wrist=[sx * 0.30, 0.02, -0.40], elbow=[sx * 0.6, 0.6, 0], fd=[sx * 0.4, 0.2, -1],
                            palm=[0, 1, 0])
    o['w'] = W(drop=1.0)
    o['carry'] = 1.0
    o['ik'] = dict(L=0.0, R=0.0)
    o['relax'] = dict(L=1.4, R=1.2)
    o['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    return o


def facedown(var=0):
    o = B('dead')
    o['relax'] = dict(L=1.3, R=1.4)
    if var == 1:
        o['arms']['L'].update(wrist=[0.10, -0.30, 0.40], elbow=[1, 0, 0])
        o['arms']['R'].update(wrist=[-0.30, -0.10, 0.30], elbow=[-1, 0.2, 0])
        o['spine']['Head'] = [6, -14, -40]
    if var == 2:
        o['root']['rot'] = [88, -6, 14]
        o['legs']['L'].update(ankle=[0.12, 0.0, 0.05])
        o['legs']['R'].update(ankle=[-0.30, -0.02, 0.24], knee=[-1, 0.1, 0.2])
    return o


def side_lying():
    """Fallen half onto the side: the face-down sprawl rolled ~40 deg, the upper leg drawn up, the lower arm
    trapped under the chest."""
    o = facedown(2)
    o['root']['rot'] = [86, -38, 10]
    o['legs']['L'].update(ankle=[0.16, -0.20, 0.20], knee=[0.6, -1, 0.3])
    o['legs']['R'].update(ankle=[-0.08, 0.0, 0.04])
    o['spine'].update(Neck=[4, 10, 20], Head=[4, 10, 30])
    o['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    return o


def run_pose(phase=0.0, frame='body'):
    """A loaded-run key pose (left foot planted at phase 0, right foot at 0.5)."""
    o = B('crouch_run', frame=frame)
    o['spine']['Hips'] = [17, 0, -5 if phase < 0.5 else 5]
    o['root']['pos'] = [0, -0.02, -0.12]
    if phase >= 0.5:
        L, R = o['legs']['L'], o['legs']['R']
        L['ankle'], R['ankle'] = [-R['ankle'][0] * -1 * 1.0, R['ankle'][1], R['ankle'][2]], [-L['ankle'][0], L['ankle'][1], L['ankle'][2]]
        L['foot'], R['foot'] = [-R['foot'][0], R['foot'][1], 0], [-L['foot'][0], L['foot'][1], 0]
        L['toe'], R['toe'] = R['toe'], L['toe']
    for k in ('L', 'R'):
        o['legs'][k]['plant'] = 1.0 if o['legs'][k]['ankle'][2] < 0.03 else 0.0
    o['w'] = W(port=0.6, low=0.4)
    o['carry'] = 1.0
    o['ik'] = dict(L=1.0, R=1.0)
    return o


# ====================================================================================================== foot plan
class Plan:
    """Footsteps in the action's world frame (origin = the man's start position, forward = -Y).
    step(side, f_lift, f_land, (x, y, gz), lift=0.12, land_pitch=-8, off_pitch=30)."""

    def __init__(self, rc, gz=0.0):
        self.rc = rc
        self.k = rc.k
        self.st = {}
        for side in ('L', 'R'):
            A0 = rc.foot[side]['A0']
            self.st[side] = [(None, None, (A0.x, A0.y, gz), 0, 0, 0)]

    def step(self, side, f0, f1, to, lift=0.12, land=-8.0, off=30.0, yaw=0.0):
        self.st[side].append((f0, f1, tuple(to), lift, land, off, yaw))

    def at(self, side, f):
        L = self.st[side]
        pos = Vector(L[0][2])
        pitch, plant, toe = 0.0, 1.0, 0.0
        yaw = 0.0
        for j in range(1, len(L)):
            f0, f1, to, lift, land, off, yw = L[j]
            p0 = Vector(L[j - 1][2])
            if f < f0 - 4:
                break
            if f < f0:              # heel-off before the lift
                u = (f - (f0 - 4)) / 4.0
                pitch = off * ease_in(u, 1.5) * 0.6
                toe = -pitch
                pos = p0
                yaw = L[j - 1][6] if len(L[j - 1]) > 6 else 0.0
                break
            if f <= f1:
                s = (f - f0) / max(1e-3, f1 - f0)
                e = smooth(ease_in(s, 1.3))
                pos = p0.lerp(Vector(to), e)
                pos.z = p0.z + (to[2] - p0.z) * smooth(s) + lift * math.sin(math.pi * min(1.0, s * 1.1)) ** 1.2
                pitch = off * 0.6 * (1 - smooth(s / 0.4)) + land * smooth((s - 0.4) / 0.6) if s > 0.4 else off * 0.6 * (1 - smooth(s / 0.4))
                toe = 0.0
                plant = 0.0
                yaw = yw
                break
            pos = Vector(to)
            yaw = yw
            # heel strike roll-down after landing
            if f < f1 + 3:
                pitch = land * (1 - smooth((f - f1) / 3.0))
            else:
                pitch = 0.0
            plant = 1.0
        return pos, pitch, plant, toe, yaw

    def legs(self, S, f, travel=None):
        """Write in-place leg targets into spec S for frame f (travel = (x, y, yaw, z) of the root)."""
        tx, ty, tyaw, tz = travel if travel is not None else S['travel']
        Rinv = mc.Rz(-tyaw)
        for side, sx in (('L', 1), ('R', -1)):
            pos, pitch, plant, toe, yaw = self.at(side, f)
            loc = Rinv @ (Vector((pos.x - tx, pos.y - ty, 0.0)))
            A0 = self.rc.foot[side]['A0']
            gz = pos.z - tz if plant > 0.5 else 0.0
            z = (pos.z - tz) if plant < 0.5 else 0.0
            L = S['legs'][side]
            L['ankle'] = [(loc.x - A0.x) / self.k, (loc.y - A0.y) / self.k, z / self.k]
            L['foot'] = [sx * 7 + yaw - tyaw, pitch, 0.0]
            L['toe'] = toe
            L['plant'] = plant
            L['gz'] = gz
        return S


# ====================================================================================================== US actions
def gen_boat_crouch_idle(rc, var, seed):
    """Packed in an LCVP on the run-in: crouched with the feet wide on the deck, rifle upright at port, head down
    behind the ramp; the body rides the boat's roll, pitch and heave (feet on the deck, torso and head counter-
    balancing with a lag), knees take the heave.  Seeded: a peek over the ramp, a glance at a mate, shifts of weight.
    meta['boat']: the roll / pitch / heave the man was animated against (motion.boat_motion() reproduces it)."""
    r = _r(seed, 'boat', var)
    F = 144
    roll_a, pitch_a, heave_a = 5.0, 2.5, 0.10
    ph = dict(roll=0.0, pitch=0.25, heave=0.4)
    base = B('crouch')
    base['root']['pos'] = [0, 0.06, -0.20]
    base['spine'].update(Hips=[16, 0, 2], Spine=[12, 0, 0], Spine1=[8, 0, -2], Spine2=[6, 0, 0], Neck=[2, 0, 0],
                         Head=[8, 0, 0])
    base['legs']['L'].update(ankle=[0.10, -0.12, 0], knee=[0.4, -1, 0], foot=[14, 0, 0], toe=0)
    base['legs']['R'].update(ankle=[-0.10, 0.16, 0], knee=[-0.4, -1, 0], foot=[-14, 8, 0], toe=-8)
    base['w'] = W(port=1.0)
    base['wpn'] = dict(off=[0.0, -0.02, 0.04], rot=[22, 0, -8])
    peek = r.uniform(0.25, 0.75) * F
    peek_d = r.uniform(18, 30)
    glance = (peek + F * r.uniform(0.3, 0.6)) % F
    gl_dir = r.choice((-1, 1))
    shift = r.uniform(0, F)
    idle = mc.mocap_idle(F, seed + var)

    def boat(f):
        t = (f - 1) / F
        roll = roll_a * math.sin(2 * math.pi * (2 * t + ph['roll']))
        pitch = pitch_a * math.sin(2 * math.pi * (3 * t + ph['pitch']))
        heave = heave_a * math.sin(2 * math.pi * (3 * t + ph['heave']))
        return roll, pitch, heave

    def spec(f):
        S = copy.deepcopy(base)
        rl, pt, hv = boat(f - 7)               # the body lags the boat by ~0.3 s
        rl2, pt2, hv2 = boat(f - 11)
        S['root']['rot'] = [-pt * 0.5, -rl * 0.55, 0]
        S['root']['pos'] = [0.04 * rl / roll_a, 0.06, -0.20 - 0.4 * hv]
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [0.6 * math.sin(2 * math.pi * (f - 1) / 72), -rl * 0.2, 0])
        S['spine']['Neck'] = add(S['spine']['Neck'], [-pt2 * 0.3, -rl2 * 0.25, 0])
        x = ((f - peek + F / 2) % F) - F / 2
        pk = math.exp(-(x / peek_d) ** 4)
        S['spine']['Neck'] = add(S['spine']['Neck'], [-22 * pk, 0, 0])
        S['spine']['Head'] = add(S['spine']['Head'], [-16 * pk, 0, 0])
        S['root']['pos'][2] += 0.08 * pk
        x2 = ((f - glance + F / 2) % F) - F / 2
        g = math.exp(-(x2 / 14) ** 4)
        S['spine']['Head'] = add(S['spine']['Head'], [0, 0, gl_dir * 35 * g])
        S['spine']['Neck'] = add(S['spine']['Neck'], [0, 0, gl_dir * 20 * g])
        w = pnoise(f - shift, F, seed + 3, 2, 1.0)
        S['spine']['Hips'] = add(S['spine']['Hips'], [0, 3 * w, 2 * w])
        S['wpn']['rot'] = add(S['wpn']['rot'], [rl2 * 0.4, 0, pt2 * 0.5])
        mc.add_idle(S, idle, f, 1.4, hips=0.0)
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(speed=0.0, kind='idle', boat=dict(F=F, roll=roll_a, pitch=pitch_a, heave=heave_a,
                                                             harmonics=dict(roll=2, pitch=3, heave=3), phase=ph)))


def gen_ramp_exit(rc, var, seed):
    """Off the LCVP ramp: rise from the crouch, three quick steps down the lowered steel ramp (about 15 deg), step
    off its end and drop ~0.6 m into the sea, rifle thrown up high, knees buckling on landing, then the first push
    into a waist-deep wade.  Root motion carries ~3.2 m forward and ~1.1 m down (meta['drop'])."""
    r = _r(seed, 'ramp', var)
    tsc = r.uniform(0.92, 1.1)
    ramp_len, ramp_drop, sea_drop = 2.0, 0.5, 0.6

    def T(x):
        return 1 + (x - 1) * tsc
    plan = Plan(rc)
    kL, kR = rc.foot['L']['A0'], rc.foot['R']['A0']
    # world positions of the ankle references (x, y, ground z)
    rz = lambda y: -ramp_drop * min(1.0, max(0.0, (-y - 0.2) / ramp_len))
    steps = [('R', T(9), T(15), (-0.11, -0.55)), ('L', T(15), T(21), (0.11, -1.20)), ('R', T(21), T(27), (-0.11, -1.85)),
             ('L', T(27), T(33), (0.12, -2.35))]
    for side, f0, f1, (x, y) in steps:
        plan.step(side, f0, f1, (x, y, rz(y)), lift=0.10, land=-6, off=25)
    # the drop: both feet leave the ramp end at T(33..37) and land on the bottom
    land = T(46)
    bottom = -ramp_drop - sea_drop
    plan.step('R', T(34), land, (-0.13, -3.05, bottom), lift=0.05, land=-4, off=20)
    plan.step('L', T(37), land + 1, (0.13, -3.15, bottom), lift=0.02, land=-4, off=10)
    crouch = B('crouch')
    crouch['root']['pos'] = [0, 0.06, -0.18]
    stand_go = B('crouch_run')
    stand_go['root']['pos'] = [0, -0.02, -0.08]
    for o in (crouch, stand_go):
        o['w'] = W(port=1.0)
    air = B('wade')
    air['root']['pos'] = [0, 0.0, -0.02]
    air['spine'].update(Hips=[4, 0, 0], Spine=[0, 0, 0], Spine1=[-2, 0, 0], Spine2=[-4, 0, 0], Neck=[-8, 0, 0],
                        Head=[-10, 0, 0])
    air['wpn'] = dict(off=[0, 0.02, 0.14], rot=[8, 0, 0])
    landp = B('wade')
    landp['root']['pos'] = [0, 0.10, -0.38]
    landp['spine'].update(Hips=[24, 0, 4], Spine=[10, 0, 0], Spine1=[6, 0, 0], Spine2=[2, 0, 0], Neck=[-10, 0, 0],
                          Head=[-8, 0, 0])
    landp['wpn'] = dict(off=[0, 0.0, 0.06], rot=[-4, 6, 0])
    recov = B('wade')
    recov['root']['pos'] = [0, 0.06, -0.08]
    recov['spine'].update(Hips=[14, 0, -4])
    keys = [(1, crouch, dict(t=0.6)), (T(5), merge(crouch, dict(root=dict(pos=[0, 0.09, -0.22]))), dict(t=0.4)),
            (T(10), stand_go), (T(30), stand_go), (T(35), air, dict(t=0.3)), (T(41), air),
            (land, landp, dict(t=0.2)), (land + T(10) - 1, recov, dict(t=0.6)), (land + T(18) - 1, recov)]
    K = Keys(keys, lag=dict(head=2, arms=3, wpn=2))
    F = int(math.ceil(land + T(18) - 1))
    # root travel: y follows the feet's centre (smooth), z: ramp slope then a ballistic drop
    t_off, t_land = T(34.5), land

    def travel(f):
        y = -3.1 * smooth(max(0.0, (f - T(7)) / (t_land + 4 - T(7)))) ** 0.95
        if f < t_off:
            z = rz(y)
        elif f < t_land:
            s = (f - t_off) / (t_land - t_off)
            z = rz(y) * (1 - s) + bottom * s - 0.25 * math.sin(math.pi * s) * 0.0
            z = -ramp_drop + (bottom + ramp_drop) * ease_in(s, 2.0)
        else:
            z = bottom
        return [0.0, y, 0.0, z]

    def spec(f):
        S = K(f)
        S['travel'] = travel(f)
        plan.legs(S, f)
        S['w'] = W(port=1.0 - ramp(f, T(30), T(36)), high=ramp(f, T(30), T(36)))
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', drop=-bottom, ramp=dict(length=ramp_len, drop=ramp_drop), sea_drop=sea_drop,
                          takeoff=round(t_off, 2), land=round(t_land, 2), exit_phase=0.0,
                          events=[dict(frame=round(t_land, 1), type='splash')], ground_w=[[1, 0.0], [t_land, 1.0]],
                          next='wade_waist_deep'))


def gen_dive_prone(rc, var, seed):
    """From a run: brake on the last step, drop to the right knee, throw the rifle forward, land on forearms and
    chest and slide; flinch flat; then the head comes up and the rifle settles into a firing grip (ends on the prone
    pose, so prone_fire / crawl_forward continue from it)."""
    r = _r(seed, 'dive', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    run = run_pose(0.0)
    brake = run_pose(0.5)
    brake['root']['pos'] = [0, 0.04, -0.20]
    brake['spine']['Hips'] = [24, 0, 0]
    knee = B('kneel_aim', frame='body')
    knee['root']['pos'] = [0, 0.0, -0.45]
    knee['spine'].update(Hips=[40, 0, 0], Spine=[12, 0, 0], Spine1=[8, 0, 0], Spine2=[4, 0, 0], Neck=[-20, 0, 0],
                         Head=[-10, 0, 0])
    knee['w'] = W(port=0.4, aim=0.6); knee['weld'] = 0.0
    knee['legs']['R'].update(plant=0.0)
    reach = B('prone')
    reach['root']['rot'] = [55, 0, -10]
    reach['root']['pos'] = [0, -0.1, -0.25]
    reach['gnd'] = dict(clamp=1.0, contact=0.0, flat=0.0)
    reach['spine'].update(Neck=[-20, 0, 0], Head=[-10, 0, 0])
    reach['weld'] = 0.0
    hit = B('prone')
    hit['spine'].update(Neck=[-4, 0, 6], Head=[4, 0, 4])           # head down, flinching flat
    hit['weld'] = 0.0
    hit['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    end = B('prone')
    end['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    keys = [(1, run), (T(5), brake, dict(t=0.3)), (T(10), knee, dict(t=0.0)), (T(14), reach, dict(t=0.0)),
            (T(19), hit, dict(t=0.5)), (T(30), hit, dict(t=0.6)), (T(40), end, dict(t=0.8)), (T(46), end)]
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=2))
    F = int(math.ceil(T(46)))
    v0 = 2.5

    def spec(f):
        S = K(f)
        # momentum: ~2.5 m/s decaying through the dive, a 0.4 m slide on the chest
        t = (f - 1) / FPS
        S['travel'] = [0.0, -v0 * 0.30 * (1 - math.exp(-t / 0.30)) - 0.35 * smooth((f - T(15)) / (T(24) - T(15))),
                       0.0, 0.0]
        S['frame'] = 'body'
        g = ramp(f, T(12), T(19))
        S['gnd'] = dict(clamp=1.0, contact=g, flat=ramp(f, T(17), T(22)))
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', enter='run_loaded', enter_phase=0.0, next='prone_fire'))


def _fire(base, rc, var, seed, F, shots, wk_kick=1.0, prone=False):
    """Aimed fire: breathing, aim drift, a recoil impulse per shot (muzzle rise, push into the shoulder, head and
    shoulders rock back and settle).  shots: action frames."""
    idle = mc.mocap_idle(F, seed)

    def spec(f):
        S = copy.deepcopy(base)
        mc.add_idle(S, idle, f, 1.0, bones=('Hips', 'Spine', 'Spine1'), hips=0.0)
        br = math.sin(2 * math.pi * (f - 1) / (F / max(1, round(F / 84))))
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [0.5 * br, 0, 0])
        ay = pnoise(f - 1, F, seed + 31, 2, 1.6)
        ap = pnoise(f - 1, F, seed + 37, 2, 0.8)
        S['aim'] = [S['aim'][0] + ay, S['aim'][1] + ap]
        kk = 0.0
        sp_ = 0.0
        for fs in shots:
            kk += kick(f, fs, 0.5, 4.0)
            sp_ += spring((f - fs) / FPS, 2.2, 6.0) if f >= fs else 0.0
        kk *= wk_kick
        S['wpn']['rot'] = add(S['wpn']['rot'], [5.5 * kk, 0, 1.0 * kk])
        S['wpn']['off'] = add(S['wpn']['off'], [0, 0.025 * kk, 0.004 * kk])
        S['spine']['Spine2'] = add(S['spine']['Spine2'], [-2.5 * sp_ * wk_kick, 0, -1.0 * sp_])
        S['spine']['Head'] = add(S['spine']['Head'], [-2.0 * spring((f - (shots[0] if shots else 0) - 1) / FPS) * 0, 0, 0])
        for fs in shots:
            S['spine']['Head'] = add(S['spine']['Head'], [-3.0 * kick(f, fs + 1, 0.8, 5.0) * wk_kick, 0, 0])
        S['clav']['R'] = add(S['clav']['R'], [-3 * kk, 2 * kk])
        return S
    return spec


def _shots(r, F, n, gap=(18, 36), first=(8, 16)):
    out = []
    f = r.uniform(*first)
    while len(out) < n and f < F - 8:
        out.append(round(f, 1))
        f += r.uniform(*gap)
    return out


def gen_prone_fire(rc, var, seed):
    """Prone, aimed M1 fire: breathe, settle the sights, squeeze; recoil rocks the shoulders and lifts the muzzle,
    then he settles back on target.  Loops (4 s); meta['events'] lists the shots (muzzle flash / sound sync)."""
    r = _r(seed, 'pfire', var)
    F = 96
    base = B('prone')
    base['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    shots = _shots(r, F, 4)
    spec = _fire(base, rc, var, seed + var, F, shots, 1.0, prone=True)
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(kind='loop', speed=0.0, events=[dict(frame=s, type='shot') for s in shots]))


def gen_kneel_fire(rc, var, seed):
    """Kneeling aimed fire with a look over the sights between shots (cheek off the stock, head up, back down)."""
    r = _r(seed, 'kfire', var)
    F = 120
    base = B('kneel_aim')
    shots = _shots(r, F, 4, gap=(16, 30))
    look = r.uniform(0.3, 0.8) * F
    fire = _fire(base, rc, var, seed + var, F, shots, 1.0)

    def spec(f):
        S = fire(f)
        x = ((f - look + F / 2) % F) - F / 2
        if not any(abs(f - s) < 10 for s in shots):
            u = math.exp(-(x / 12.0) ** 4)
            S['spine']['Neck'] = add(S['spine']['Neck'], [-10 * u, 0, -6 * u])
            S['spine']['Head'] = add(S['spine']['Head'], [-8 * u, 0, -8 * u])
            S['wpn']['rot'] = add(S['wpn']['rot'], [-6 * u, 0, 0])
            S['wpn']['off'] = add(S['wpn']['off'], [0, 0.03 * u, -0.04 * u])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(kind='loop', speed=0.0, events=[dict(frame=s, type='shot') for s in shots]))


def gen_take_cover(rc, var, seed):
    """Crouch-run into the lee of an obstacle (hedgehog / Element C upright, meta['cover_point'] in front of him),
    drop to the knees pressed against the steel, flinch at a near miss, then lean out to look past it."""
    r = _r(seed, 'cover', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    plan = Plan(rc)
    plan.step('R', T(2), T(8), (-0.12, -0.70, 0), lift=0.14, land=-4, off=35)
    plan.step('L', T(8), T(14), (0.14, -1.25, 0), lift=0.12, land=-4, off=30)
    plan.step('R', T(14), T(21), (-0.10, -1.45, 0), lift=0.06, land=0, off=20)
    run = run_pose(0.0, frame='ground')
    brake = run_pose(0.5, frame='ground')
    brake['spine']['Hips'] = [8, 0, 0]
    brake['root']['pos'] = [0, 0.06, -0.20]
    kneel = B('crouch')
    kneel['root']['pos'] = [0, 0.06, -0.48]
    kneel['spine'].update(Hips=[28, 0, 0], Spine=[16, 0, 0], Spine1=[10, 0, 0], Spine2=[6, 0, 0], Neck=[2, 0, 0],
                          Head=[6, 0, 0])
    kneel['wpn'] = dict(off=[0.0, 0.04, 0.10], rot=[30, 0, -10])
    flinch = merge(kneel, dict(spine=dict(Neck=[16, 0, 0], Head=[14, 0, 0], Spine2=[12, 0, 0]),
                               root=dict(pos=[0, 0.04, -0.54]), clav=dict(L=[10, 14], R=[10, 14])))
    lean = merge(kneel, dict(spine=dict(Hips=[20, -10, 0], Spine=[8, -8, -10], Spine1=[4, -6, -8],
                                         Neck=[-10, 0, -10], Head=[-8, 0, -10]),
                             root=dict(pos=[-0.12, 0.02, -0.46])))
    fl = r.uniform(34, 42)
    keys = [(1, run), (T(8), run), (T(15), brake, dict(t=0.2)), (T(24), kneel, dict(t=0.5)), (T(fl), kneel),
            (T(fl + 3), flinch, dict(t=0.0)), (T(fl + 14), kneel, dict(t=0.6)), (T(fl + 22), kneel),
            (T(fl + 32), lean, dict(t=0.7)), (T(fl + 44), lean), (T(fl + 54), kneel, dict(t=0.7))]
    K = Keys(keys, lag=dict(head=2, arms=3, wpn=2))
    F = int(math.ceil(T(fl + 56)))

    def spec(f):
        S = K(f)
        S['travel'] = [0.0, -1.45 * smooth((f - 1) / (T(22) - 1)) ** 0.85, 0.0, 0.0]
        plan.legs(S, f)
        # knees down: past the third step the legs fold to kneel (both knees on the sand)
        g = ramp(f, T(17), T(24))
        if g > 0:
            for side, sx in (('L', 1), ('R', -1)):
                L = S['legs'][side]
                L['ankle'] = [L['ankle'][0] * (1 - g) + sx * 0.04 * g, L['ankle'][1] * (1 - g) + 0.42 * g,
                              L['ankle'][2] * (1 - g) + 0.10 * g]
                L['foot'] = [L['foot'][0], L['foot'][1] * (1 - g) + 70 * g, 0]
                L['toe'] = -55 * g
                L['plant'] = L['plant'] * (1 - g)
                L['knee'] = [sx * 0.15, -1, -0.3 * g]
        S['gnd'] = dict(clamp=1.0, contact=g, flat=0.0)
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', cover_point=[0.0, -2.0], enter='run_loaded', events=[
                    dict(frame=round(T(fl + 2), 1), type='near_miss')]))


def leg_world(rc, S, side, d, knee_w, foot=None):
    """Write a body-frame leg into spec S from WORLD-frame intent: d = hip-joint -> ankle vector (metres, world
    axes of the action frame), knee_w = world direction the knee points.  Exact for the spec's root pos / rot and
    pelvis delta (so lying / reclined bodies can put their feet where the ground is)."""
    nm = 'Left' if side == 'L' else 'Right'
    k = rc.k
    H0 = rc.rig.head(P_ + 'Hips')
    R0 = mc.body_rot(*S['root']['rot'])
    T = Matrix.Translation(H0 + Vector(S['root']['pos']) * k) @ R0.to_4x4() @ Matrix.Translation(-H0)
    Rh = mc.body_rot(*S['spine']['Hips'])
    hip = T @ (H0 + Rh @ (rc.rig.head(P_ + f'{nm}UpLeg') - H0))
    tgt = hip + Vector(d) * k
    a0 = rc.rig.head(P_ + f'{nm}Foot')
    off = (T.inverted() @ tgt - a0) / k
    L = S['legs'][side]
    L['ankle'] = [off.x, off.y, off.z]
    kb = R0.inverted() @ Vector(knee_w)
    L['knee'] = [kb.x, kb.y, kb.z]
    L['plant'] = 0.0
    if foot is not None:
        L['foot'] = list(foot)
    return S


BANK = dict(slope=30.0, toe=-0.35)          # the huddle_shingle action frame: toe line at y = -0.35, face toward -Y


def gen_huddle_shingle(rc, var, seed):
    """Pressed into the seaward face of the shingle bank (defences.md beach profile: a shingle bank up to ~2.4 m
    with a steep seaward face; assault.json: survivors pinned at the shingle / seawall for hours).  Action frame:
    flat sand seaward of the toe line y = meta['bank_toe'][1] (= -0.35), the face rising toward -Y at
    meta['slope_deg'] (30).  Every frame the body is laid against BOTH surfaces (motion_core.bank_contact: one
    translation so that the flat and the face are touched, no gap, no penetration).
    var 0: lying face down up the face, helmet below the crest, hips on the lower face, knees bent and the shins on
           the flat sand;  var 1: sitting on the sand with his BACK reclined on the stones, facing the sea, knees up,
           rifle upright between them;  var 2: kneeling at the toe, chest and helmet pressed into the stones.
    Breathing, flinches at incoming fire, glances along the bank; real postural sway (CMU) layered in."""
    r = _r(seed, 'huddle', var)
    F = 144
    v = var % 3
    bank = dict(BANK)
    if v == 0:
        b = B('prone')
        b['frame'] = 'body'
        b['arm_frame'] = 'root'
        b['root']['rot'] = [61.0, 0.0, r.uniform(-6, 6)]            # 90 - 29: along the face, head up-slope
        b['root']['pos'] = [0.0, 0.0, 0.0]
        b['w'] = W(sling=1.0); b['carry'] = 0.0; b['ik'] = dict(L=0.0, R=0.0)  # rifle on his back
        b['weld'] = 0.0
        b['spine'].update(Hips=[0, 0, 0], Spine=[0, 0, 0], Spine1=[-2, 0, 0], Spine2=[-2, 0, 0], Neck=[-6, 0, 8],
                          Head=[-2, 0, 14])
        # forearms flat on the stones beside the helmet, elbows out (body frame: up = toward the crest)
        for side, sx in (('L', 1), ('R', -1)):
            b['arms'][side].update(wrist=[sx * 0.24, -0.14, 0.26], elbow=[sx * 1.0, 0.1, -0.3],
                                   fd=[-sx * 0.3, -0.25, 1.0], palm=[0.0, -1.0, 0.0])
            b['fist'][side] = 0.35
        # hips flexed open (the legs come off the face onto the flat), straight-ish legs, toes dug into the sand
        for side, sx in (('L', 1), ('R', -1)):
            leg_world(rc, b, side, (sx * (0.13 + r.uniform(0, 0.05)), 0.78, -0.17), (0.0, -0.2, -1.0),
                      foot=[sx * 6, 24.0, 0.0])
        bank['dy'] = (-1.4, 0.8)
    elif v == 1:
        b = sp(frame='body', arm_frame='root')
        b['root']['rot'] = [-58.0, 0.0, 180.0 + r.uniform(-8, 8)]    # back on the face (30 deg), facing the sea
        b['root']['pos'] = [0.0, 0.0, -0.45]
        b['spine'].update(Hips=[-4, 0, 0], Spine=[6, 0, 0], Spine1=[6, 0, 0], Spine2=[4, 0, 0], Neck=[24, 0, 0],
                          Head=[16, 0, 0])
        # world: he faces +Y; seat on the sand at the toe, knees drawn up, heels on the sand
        for side, sx in (('L', 1), ('R', -1)):
            leg_world(rc, b, side, (-sx * 0.15, 0.55, -0.12), (-sx * 0.2, 0.5, 1.0), foot=[sx * 8, 40.0, 0.0])
        b['w'] = W(port=1.0); b['carry'] = 1.0; b['ik'] = dict(L=1.0, R=1.0)
        b['wpn'] = dict(off=[0.0, -0.06, -0.10], rot=[60, 0, 0])
        b['fist'] = dict(L=0.0, R=0.0)
        bank['dy'] = (-1.0, 1.0)
    else:
        b = B('crouch')
        b['arm_frame'] = 'chest'
        b['root']['pos'] = [0, -0.10, -0.46]
        b['spine'].update(Hips=[50, 0, 0], Spine=[22, 0, 0], Spine1=[12, 0, 0], Spine2=[6, 0, 0], Neck=[-12, 0, 6],
                          Head=[-4, 0, 10])
        for side, sx in (('L', 1), ('R', -1)):
            b['legs'][side].update(ankle=[sx * 0.05, 0.42, 0.10], foot=[sx * 6, 70, 0], toe=-55, plant=0.0,
                                   knee=[sx * 0.15, -1, -0.3])
            # hands over the back of the helmet, elbows out along the stones
            b['arms'][side].update(wrist=[sx * 0.15, 0.06, 0.19], elbow=[sx * 1.0, -0.1, 0.2],
                                   fd=[-sx * 0.5, -0.1, 0.8], palm=[0.0, 1.0, -0.3])
            b['fist'][side] = 0.3
        b['w'] = W(sling=1.0); b['carry'] = 0.0; b['ik'] = dict(L=0.0, R=0.0)
        bank['dy'] = (-1.0, 0.8)
    b['gnd'] = dict(clamp=0.0, contact=0.0, flat=0.0)
    b['bank'] = bank
    flinches = sorted(r.uniform(0, F) for _ in range(r.randint(1, 3)))
    glance = r.uniform(0, F)
    gd = r.choice((-1, 1))
    idle = mc.mocap_idle(F, seed + var)

    def spec(f):
        S = copy.deepcopy(b)
        mc.add_idle(S, idle, f, 1.4, hips=0.0)
        br = math.sin(2 * math.pi * (f - 1) / 48)        # fast, shallow breathing
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [1.2 * br, 0, 0])
        S['clav']['L'] = add(S['clav']['L'], [0, 1.5 * br])
        S['clav']['R'] = add(S['clav']['R'], [0, 1.5 * br])
        fl = 0.0
        for fs in flinches:
            x = ((f - fs + F / 2) % F) - F / 2
            fl += kick(x + 50, 50, 1.5, 9.0) if x > -1 else 0.0
        S['spine']['Neck'] = add(S['spine']['Neck'], [12 * fl, 0, 0])
        S['spine']['Head'] = add(S['spine']['Head'], [10 * fl, 0, 0])
        S['clav']['L'] = add(S['clav']['L'], [4 * fl, 10 * fl])
        S['clav']['R'] = add(S['clav']['R'], [4 * fl, 10 * fl])
        x = ((f - glance + F / 2) % F) - F / 2
        g = math.exp(-(x / 16) ** 4)
        S['spine']['Neck'] = add(S['spine']['Neck'], [0, 0, gd * 25 * g])
        S['spine']['Head'] = add(S['spine']['Head'], [0, 0, gd * 30 * g])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(kind='idle', speed=0.0, slope_deg=BANK['slope'], bank_toe=[0.0, BANK['toe']],
                          variant=['lie_face', 'sit_back', 'kneel_face'][v], bank_dir=[0.0, -1.0],
                          facing=[0.0, 1.0] if v == 1 else [0.0, -1.0], lie=1.0 if v == 0 else 0.0,
                          events=[dict(frame=round(x, 1), type='flinch') for x in flinches]))


# ------------------------------------------------------------------------------------------------------ hits
def _preground(rc, *poses):
    """Round 2b: put a mid-fall key pose (body frame) ON the ground: solve it once and move its root so that its
    lowest point touches the sand.  The hit falls were authored with the feet of the buckling / kneeling keys 30-40 cm
    under the ground; the per-frame clamp then lifted the whole man back up (he hovered upright through the 'fall',
    hips at 1.1 m - the review's 'tipped mannequin on tiptoe') and released him in one frame (hips popping 13-17 cm).
    With ground-true keys the hips come down along the interpolation and the clamp has nothing left to do."""
    for o in poses:
        S = copy.deepcopy(o)
        S['frame'] = 'body'
        S['gnd'] = dict(clamp=1.0, contact=1.0, flat=0.0)
        for k in ('L', 'R'):
            S['legs'][k]['plant'] = 0.0
        try:
            _P, ex = mc.solve(rc, sp(S))
        except Exception:
            continue
        o['root']['pos'] = [o['root']['pos'][0], o['root']['pos'][1], o['root']['pos'][2] + ex['dz'] / rc.k]
    return poses


def _momentum(f, v0=2.5, tau=0.35, extra=0.0, f_extra=(1, 2)):
    t = (f - 1) / FPS
    return -v0 * tau * (1 - math.exp(-t / tau)) - extra * smooth((f - f_extra[0]) / max(1, f_extra[1] - f_extra[0]))


def gen_hit_fall_forward(rc, var, seed):
    """Hit while running: the impact checks the torso for two frames, then the legs go (no muscle tone): knees
    fold, momentum pitches him forward, the rifle flies out of his hands, he lands on knees, then chest, bounces a
    little and settles face down.  var 0: hit high, falls straight;  1: stumbles two steps first;  2: twists as the
    knees give and lands on his side-front."""
    r = _r(seed, 'hff', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    run = run_pose(0.0)
    imp = merge(run, dict(spine=dict(Spine1=[-4, 0, 0], Spine2=[-8, 0, 0], Neck=[-12, 0, 0], Head=[-8, 0, 0]),
                          clav=dict(L=[0, 8], R=[0, 8])))
    imp['ik'] = dict(L=0.6, R=0.8)
    buck = B('kneel_aim', frame='body')
    buck['root']['pos'] = [0, -0.05, -0.40]
    buck['root']['rot'] = [20, 0, 0]
    buck['spine'].update(Hips=[10, 0, 0], Spine=[10, 0, 0], Spine1=[10, 0, 0], Spine2=[8, 0, 0], Neck=[10, 0, 0],
                         Head=[12, 0, 0])
    for side, sx in (('L', 1), ('R', -1)):
        # round 2b: the feet trail on the sand behind the folding knees (ankle z was 0.12: 30 cm UNDER the ground
        # once the root had dropped 0.40 - see _preground)
        buck['legs'][side].update(ankle=[sx * 0.06, 0.30, 0.36], foot=[sx * 6, 50, 0], toe=-30, plant=0.0,
                                  knee=[sx * 0.2, -1, -0.2])
        buck['arms'][side].update(wrist=[sx * 0.25, -0.30, -0.20], elbow=[sx * 0.7, 0.5, -0.3], fd=[sx * 0.3, -0.7, -0.5],
                                  palm=[0, 0.3, -1])
    buck['w'] = W(port=0.5, drop=0.5); buck['ik'] = dict(L=0.0, R=0.0)
    buck['wpn'] = dict(off=[0, -0.4, 0.3], rot=[-30, 20, 30])
    fall = merge(buck, dict(root=dict(rot=[72, 0, 0], pos=[0, -0.10, -0.55])))
    for side, sx in (('L', 1), ('R', -1)):          # sprawling: the legs straighten out behind as he pitches forward
        fall['legs'][side].update(ankle=[sx * 0.09, 0.10, 0.05], foot=[sx * 10, 60, 0], toe=0)
    # the back straightens and the head comes up as the chest goes for the sand (with the buckle's curled spine the
    # helmet was the lowest point and the hips were carried up over it)
    fall['spine'].update(Hips=[2, 0, 0], Spine=[-2, 0, 0], Spine1=[-5, 0, 0], Spine2=[-6, 0, 0], Neck=[-16, 0, 0],
                         Head=[-14, 0, 0])
    fall['arms']['L'].update(wrist=[0.22, -0.30, 0.30], elbow=[0.8, 0.3, -0.2])
    fall['arms']['R'].update(wrist=[-0.26, -0.26, 0.26], elbow=[-0.8, 0.3, -0.2])
    fall['w'] = W(drop=1.0)
    fall['wpn'] = dict(off=[0, -0.2, 0.25], rot=[0, 40, 20])
    down = facedown(var)
    bounce = merge(down, dict(root=dict(rot=[84, down['root']['rot'][1], down['root']['rot'][2]]),
                              spine=dict(Neck=[-10, 0, 20], Head=[-8, 0, 30])))
    bounce['gnd'] = dict(clamp=1.0, contact=0.0, flat=0.0)
    _preground(rc, fall)            # (buck is the knees folding in the air: feet on the sand, knees not yet)
    buck['root']['pos'][2] = max(buck['root']['pos'][2], fall['root']['pos'][2] + 0.10)
    keys = [(1, run), (T(3), run), (T(5), imp, dict(t=0.0)), (T(11), buck, dict(t=0.0)), (T(16), fall, dict(t=0.0)),
            (T(21), down, dict(t=0.0)), (T(24), bounce, dict(t=0.0)), (T(28), down, dict(t=0.5)),
            (T(40), down, dict(t=1.0))]
    if var == 1:            # stumble first
        st = run_pose(0.0)          # (round 2b: the same planted foot as the impact pose - a key that swaps the
        #                             planted foot switches it in one frame and the hips jump with it)
        st['root']['rot'] = [12, 0, 0]
        st['root']['pos'] = [0, -0.04, -0.18]
        st['spine'].update(Neck=[-14, 0, 0], Head=[-10, 0, 0])
        st['ik'] = dict(L=0.3, R=0.7)
        # round 2b: he does not get back up to a run (the half-recovered key made the hips jump 13-16 cm in one
        # frame): one lurching step on the far leg, then the knees go
        _preground(rc, buck, fall)
        keys = [(1, run), (T(3), run), (T(5), imp, dict(t=0.0)), (T(10), st), (T(16), buck, dict(t=0.0)),
                (T(21), fall, dict(t=0.0)), (T(26), down, dict(t=0.0)), (T(29), bounce, dict(t=0.0)),
                (T(33), down, dict(t=0.5)), (T(44), down, dict(t=1.0))]
    if var == 2:
        tw = merge(buck, dict(root=dict(rot=[30, -25, 30]), spine=dict(Spine1=[10, -10, 20], Spine2=[6, -6, 14])))
        _preground(rc, tw)
        keys = [(1, run), (T(3), run), (T(5), imp, dict(t=0.0)), (T(11), tw, dict(t=0.0)), (T(17), fall),
                (T(21), down, dict(t=0.0)), (T(24), bounce, dict(t=0.0)), (T(28), down, dict(t=0.5)),
                (T(40), down, dict(t=1.0))]
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=1))
    F = int(math.ceil(keys[-1][0]))
    land = keys[-4][0]

    def spec(f):
        S = K(f)
        S['frame'] = 'body'
        S['travel'] = [0.0, _momentum(f, 2.5, 0.38 if var != 1 else 0.6), 0.0, 0.0]
        S['carry'] = 1.0
        S['xin'] = 1.0 - ramp(f, T(5), T(10))            # an engineer lets go of the bangalore as he goes down
        f_b = T(8) if var != 1 else T(13)
        S['gnd'] = dict(clamp=1.0, contact=ramp(f, f_b, f_b + 4), flat=ramp(f, land, land + 6))
        S['relax'] = dict(L=1.0 + 0.4 * ramp(f, land, land + 8), R=1.0 + 0.4 * ramp(f, land, land + 8))
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', enter='run_loaded', enter_phase=0.0,
                          events=[dict(frame=round(T(5), 1), type='hit'), dict(frame=round(land, 1), type='body_fall')]))


def gen_hit_fall_back(rc, var, seed):
    """Hit high from the front: the shoulders are driven back, the feet stop, the knees buckle, he sits down hard
    and falls onto his back, arms flung up, rifle falling beside him.  var 0: straight back;  1: spins a quarter
    turn on the way down;  2: drops to the knees first, then topples back."""
    r = _r(seed, 'hfb', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    run = run_pose(0.0)
    imp = merge(run, dict(root=dict(rot=[-10, 0, 0]),
                          spine=dict(Hips=[6, 0, 0], Spine=[-6, 0, 0], Spine1=[-10, 0, 0], Spine2=[-10, 0, 0],
                                     Neck=[-6, 0, 0], Head=[-14, 0, 0]),
                          clav=dict(L=[-10, 16], R=[-10, 16])))
    imp['ik'] = dict(L=0.2, R=0.6)
    for side, sx in (('L', 1), ('R', -1)):
        imp['arms'][side].update(wrist=[sx * 0.25, -0.10, 0.10], elbow=[sx * 0.8, 0.3, -0.2], fd=[sx * 0.3, -0.2, 1],
                                 palm=[0, -1, 0])
    sit = sp(frame='body', arm_frame='root')
    sit['root']['rot'] = [-25, 0, 0]
    sit['root']['pos'] = [0, 0.10, -0.66]
    sit['spine'] = dict(Hips=[0, 0, 0], Spine=[-4, 0, 0], Spine1=[-4, 0, 0], Spine2=[-4, 0, 0], Neck=[-10, 0, 0],
                        Head=[-12, 0, 0])
    for side, sx in (('L', 1), ('R', -1)):
        sit['legs'][side].update(ankle=[sx * 0.06, -0.36, 0.50], knee=[sx * 0.3, -1, 0.3], foot=[sx * 8, -20, 0],
                                 toe=0, plant=0.0)
        sit['arms'][side].update(wrist=[sx * 0.35, 0.05, 0.05], elbow=[sx * 0.8, 0.4, -0.2], fd=[sx * 0.4, 0, 1],
                                 palm=[0, -1, 0])
    sit['w'] = W(drop=1.0); sit['ik'] = dict(L=0.0, R=0.0)
    sit['wpn'] = dict(off=[0.0, -0.3, 0.3], rot=[20, 30, 0])
    down = supine()
    bounce = merge(down, dict(root=dict(rot=[-80, 0, 0]), spine=dict(Neck=[-14, 0, 0], Head=[-10, 0, 0])))
    bounce['gnd'] = dict(clamp=1.0, contact=0.0, flat=0.0)
    if var == 1:
        sit['root']['rot'] = [-25, 10, 50]
        down['root']['rot'] = [-90, 6, 90]
        bounce['root']['rot'] = [-80, 6, 90]
    # round 2b: no hold on the impact pose (he stood leaning back for 4 frames): the knees give at once
    fold = merge(imp, dict(root=dict(rot=[-16, 0, 0], pos=[0, 0.04, -0.30])))
    for side, sx in (('L', 1), ('R', -1)):
        fold['legs'][side].update(ankle=[sx * 0.05, -0.10, 0.26], knee=[sx * 0.3, -1, 0.2], foot=[sx * 8, 10, 0],
                                  toe=0, plant=0.0)
    fold['w'] = W(port=0.3, drop=0.7); fold['ik'] = dict(L=0.0, R=0.0)
    _preground(rc, fold, sit)
    keys = [(1, run), (T(3), run), (T(5), imp, dict(t=0.0)), (T(9), fold, dict(t=0.0)), (T(14), sit, dict(t=0.0)),
            (T(21), down, dict(t=0.0)), (T(24), bounce, dict(t=0.0)), (T(28), down, dict(t=0.6)),
            (T(41), down, dict(t=1.0))]
    if var == 2:
        kn = B('kneel_aim', frame='body')
        kn['root']['pos'] = [0, 0.04, -0.50]
        kn['root']['rot'] = [-12, 0, 0]
        kn['spine'].update(Hips=[0, 0, 0], Spine=[-4, 0, 0], Spine1=[-4, 0, 0], Spine2=[-6, 0, 0], Neck=[16, 0, 0],
                           Head=[20, 0, 0])
        for side, sx in (('L', 1), ('R', -1)):
            kn['legs'][side].update(ankle=[sx * 0.06, 0.40, 0.56], foot=[sx * 6, 70, 0], toe=-55, plant=0.0,
                                    knee=[sx * 0.2, -1, -0.2])
            kn['arms'][side].update(wrist=[sx * 0.05, -0.20, -0.20], elbow=[sx * 0.6, 0.5, -0.3], fd=[0, -0.4, -1],
                                    palm=[-sx, 0, 0])
        kn['w'] = W(drop=1.0); kn['ik'] = dict(L=0.0, R=0.0)
        down2 = supine()
        down2['legs']['L'].update(ankle=[0.10, 0.40, 0.30], knee=[0.3, -1, 0.1], foot=[10, 60, 0])
        down2['legs']['R'].update(ankle=[-0.08, 0.40, 0.30], knee=[-0.3, -1, 0.1], foot=[-10, 60, 0])
        # round 2b: on his knees by frame 11 (was: hovering upright to frame 27), sways there for half a second -
        # sinking back onto his heels - then topples
        _preground(rc, kn)
        kn2 = merge(kn, dict(spine=dict(Neck=[-8, 0, 6], Head=[-12, 0, 8])))      # (the head goes back, no more)
        # ... then goes over backwards off his knees onto his seat (the 'sit' key of var 0) and onto his back
        keys = [(1, run), (T(3), run), (T(5), imp, dict(t=0.0)), (T(11), kn, dict(t=0.3)), (T(18), kn2, dict(t=0.5)),
                (T(24), sit, dict(t=0.0)), (T(30), down, dict(t=0.0)), (T(33), bounce, dict(t=0.0)),
                (T(37), down, dict(t=0.6)), (T(48), down, dict(t=1.0))]
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=1))
    F = int(math.ceil(keys[-1][0]))
    land = keys[-4][0]

    def spec(f):
        S = K(f)
        S['frame'] = 'body'
        S['travel'] = [0.0, _momentum(f, 2.5, 0.22), (35.0 * smooth((f - T(5)) / (T(22) - T(5))) if var == 1 else 0.0), 0.0]
        S['carry'] = 1.0
        S['xin'] = 1.0 - ramp(f, T(5), T(10))            # an engineer lets go of the bangalore as he goes down
        S['gnd'] = dict(clamp=1.0, contact=ramp(f, T(8), T(12)), flat=ramp(f, land, land + 6))
        S['relax'] = dict(L=1.0 + 0.4 * ramp(f, land, land + 8), R=1.0 + 0.4 * ramp(f, land, land + 8))
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', enter='run_loaded', enter_phase=0.0,
                          events=[dict(frame=round(T(5), 1), type='hit'), dict(frame=round(land, 1), type='body_fall')]))


def gen_hit_spin_fall(rc, var, seed):
    """Hit in the shoulder: the torso is wrenched round (90-160 deg), the legs tangle and he goes down on his side
    or back.  var 0: left shoulder, spins left, lands on the side;  1: right shoulder, spins right, lands on his
    back;  2: half spin into a forward sprawl."""
    r = _r(seed, 'hsf', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    dirn = 1 if var in (0, 2) else -1
    spin = (120 if var == 0 else 150 if var == 1 else 90) * dirn
    run = run_pose(0.0)
    imp = merge(run, dict(spine=dict(Spine1=[-4, -8 * dirn, 20 * dirn], Spine2=[-4, -6 * dirn, 20 * dirn],
                                     Neck=[-6, 0, 10 * dirn], Head=[-6, 0, 10 * dirn]),
                          clav=dict(L=[-14 * (dirn > 0), 16], R=[-14 * (dirn < 0), 16])))
    imp['ik'] = dict(L=0.3 if dirn > 0 else 0.8, R=0.8 if dirn > 0 else 0.3)
    twist = B('crouch', frame='body')
    twist['root']['rot'] = [10, 10 * dirn, spin * 0.5]
    twist['root']['pos'] = [0, 0, -0.25]
    twist['spine'].update(Spine1=[4, -6 * dirn, 20 * dirn], Spine2=[2, -6 * dirn, 14 * dirn], Neck=[0, 0, 10 * dirn],
                          Head=[0, 0, 12 * dirn])
    twist['legs']['L'].update(plant=0.0, ankle=[0.0, -0.10, 0.10]); twist['legs']['R'].update(plant=0.0)
    twist['w'] = W(port=0.3, drop=0.7); twist['ik'] = dict(L=0.0, R=0.0)
    twist['wpn'] = dict(off=[0.3 * dirn, -0.2, 0.3], rot=[0, 40, 60 * dirn])
    for side, sx in (('L', 1), ('R', -1)):
        twist['arms'][side].update(wrist=[sx * 0.40, -0.05, -0.05], elbow=[sx * 0.8, 0.4, -0.2], fd=[sx, 0, -0.3],
                                   palm=[0, 0, -1])
    if var == 0:
        down = facedown(1)
        down['root']['rot'] = [88, -10, spin]
    elif var == 1:
        down = supine()
        down['root']['rot'] = [-90, 0, spin]
    else:
        down = facedown(1)
        down['root']['rot'] = [88, 6, spin]
    bounce = copy.deepcopy(down)
    bounce['root']['rot'] = [down['root']['rot'][0] * 0.9, down['root']['rot'][1], down['root']['rot'][2]]
    bounce['gnd'] = dict(clamp=1.0, contact=0.0, flat=0.0)
    # round 2b: a second mid-fall key (the legs gone, the body half-way down and still turning) - the fall used to
    # drop the hips 45 cm in two frames between 'twist' and the ground
    drop = merge(twist, dict(root=dict(rot=[down['root']['rot'][0] * 0.55, 14 * dirn, spin * 0.8], pos=[0, 0, -0.55])))
    for side, sx in (('L', 1), ('R', -1)):
        drop['legs'][side].update(ankle=[sx * 0.10, 0.05 if side == 'L' else 0.25, 0.45], knee=[sx * 0.4, -1, 0.0],
                                  foot=[sx * 10, 50, 0], toe=-10, plant=0.0)
    _preground(rc, twist, drop)
    keys = [(1, run), (T(3), run), (T(5), imp, dict(t=0.0)), (T(12), twist, dict(t=0.0)), (T(17), drop, dict(t=0.0)),
            (T(21), down, dict(t=0.0)),
            (T(24), bounce, dict(t=0.0)), (T(28), down, dict(t=0.5)), (T(40), down, dict(t=1.0))]
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=1))
    F = int(math.ceil(keys[-1][0]))
    land = keys[-4][0]

    def spec(f):
        S = K(f)
        S['frame'] = 'body'
        S['travel'] = [0.25 * dirn * smooth((f - T(5)) / (T(20) - T(5))), _momentum(f, 2.5, 0.25), 0.0, 0.0]
        S['carry'] = 1.0
        S['xin'] = 1.0 - ramp(f, T(5), T(10))            # an engineer lets go of the bangalore as he goes down
        S['gnd'] = dict(clamp=1.0, contact=ramp(f, T(10), T(14)), flat=ramp(f, land, land + 6))
        S['relax'] = dict(L=1.0 + 0.4 * ramp(f, land, land + 8), R=1.0 + 0.4 * ramp(f, land, land + 8))
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', enter='run_loaded', enter_phase=0.0,
                          events=[dict(frame=round(T(5), 1), type='hit'), dict(frame=round(land, 1), type='body_fall')]))


# ------------------------------------------------------------------------------------------------------ crawling
def gen_crawl_forward(rc, var, seed):
    """Low (leopard) crawl: on the belly, rifle cradled across the forearms; one forearm reaches forward and digs in,
    the opposite knee draws up and pushes, the body surges, then the other side.  ~0.3 m/s; loops (2 cycles)."""
    r = _r(seed, 'crawl', var)
    N = round(r.uniform(40, 48))
    F = 2 * N
    v = r.uniform(0.25, 0.33)
    base = B('crawl')
    base['gnd'] = dict(clamp=1.0, contact=1.0, flat=0.6)
    L0 = copy.deepcopy(base['legs'])

    def spec(f):
        S = copy.deepcopy(base)
        u = ((f - 1) / N) % 1.0
        # surge: the body moves in pulses (fast on each pull, almost still on each reach)
        pulse = 0.5 - 0.5 * math.cos(4 * math.pi * u)
        surge = (v * N / FPS / 2) * ((2 * u) % 1.0 - (math.sin(2 * math.pi * ((2 * u) % 1.0)) / (2 * math.pi)) - ((2 * u) % 1.0))
        S['root']['pos'] = [0.02 * math.sin(2 * math.pi * u), 0.0, 0.0]
        S['root']['rot'] = add(S['root']['rot'], [0, 3 * math.sin(2 * math.pi * u), 6 * math.sin(2 * math.pi * u)])
        # hips / spine snake
        S['spine']['Hips'] = add(S['spine']['Hips'], [0, 4 * math.sin(2 * math.pi * u), -5 * math.sin(2 * math.pi * u)])
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [0, -3 * math.sin(2 * math.pi * u), 6 * math.sin(2 * math.pi * (u - 0.05))])
        S['spine']['Neck'] = add(S['spine']['Neck'], [2 * math.sin(4 * math.pi * u), 0, -4 * math.sin(2 * math.pi * u)])
        # knees: left knee draws up in the first half, right in the second
        for side, sx, sh in (('L', 1, 0.0), ('R', -1, 0.5)):
            w = max(0.0, math.sin(2 * math.pi * (u - sh)))
            a = L0[side]['ankle']
            S['legs'][side]['ankle'] = [a[0] + sx * 0.20 * w, a[1] - 0.10 * w, a[2] + 0.22 * w]
            S['legs'][side]['knee'] = [sx * 1.0, 0.1, 0.2 + 0.3 * w]
        # rifle / forearms: reach forward on alternate sides, then pull the body up to them
        reach = 0.12 * math.sin(2 * math.pi * u - 0.6)
        S['wpn'] = dict(off=[0.0, -abs(reach) * 0.8 - 0.02, 0.0],
                        rot=[0, 0, 10 * math.sin(2 * math.pi * u - 0.6)])
        S['clav']['L'] = add(S['clav']['L'], [8 * max(0, math.sin(2 * math.pi * u)), 0])
        S['clav']['R'] = add(S['clav']['R'], [8 * max(0, -math.sin(2 * math.pi * u)), 0])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(kind='cycle', speed=v, cycle=N))


def gen_wounded_crawl(rc, var, seed):
    """Wounded, dragging himself up the sand on his forearms, one leg dead and trailing, the other pushing weakly;
    the rifle is gone (slung or dropped); labored, uneven pulls with a rest.  ~0.12 m/s; loops."""
    r = _r(seed, 'wcrawl', var)
    N = round(r.uniform(52, 64))
    F = 2 * N
    v = r.uniform(0.09, 0.14)
    base = B('crawl')
    base['carry'] = 0.0
    base['ik'] = dict(L=0.0, R=0.0)
    base['w'] = W(sling=1.0)
    base['gnd'] = dict(clamp=1.0, contact=1.0, flat=0.5)
    base['relax'] = dict(L=0.8, R=0.8)
    dead_leg = 'R' if var % 2 == 0 else 'L'
    L0 = copy.deepcopy(base['legs'])
    rest = r.uniform(0.2, 0.8)

    def spec(f):
        S = copy.deepcopy(base)
        u = ((f - 1) / N) % 1.0
        cyc = int((f - 1) // N)
        for side, sx, sh in (('L', 1, 0.0), ('R', -1, 0.5)):
            uu = (u - sh) % 1.0
            # forearm: reach (0..0.35), claw and pull (0.35..0.8), rest
            if uu < 0.35:
                rch = ease_out(uu / 0.35)
                lift = math.sin(math.pi * uu / 0.35)
            elif uu < 0.85:
                rch = 1 - smooth((uu - 0.35) / 0.5)
                lift = 0.0
            else:
                rch, lift = 0.0, 0.0
            S['arms'][side].update(wrist=[sx * 0.12, -0.25 - 0.28 * rch, 0.20 + 0.18 * rch + 0.06 * lift],
                                   elbow=[sx * 1, 0.1, 0.0], fd=[0, -0.3, 1], palm=[0, 1, 0])
            S['fist'][side] = 0.5 + 0.4 * (1 - rch)
            a = L0[side]['ankle']
            if side == dead_leg:
                S['legs'][side]['ankle'] = [a[0] + sx * 0.04, a[1] + 0.02, 0.02]
                S['legs'][side]['foot'] = [sx * 40, 80, 0]
            else:
                w = max(0.0, math.sin(2 * math.pi * (u - 0.1)))
                S['legs'][side]['ankle'] = [a[0] + sx * 0.12 * w, a[1] - 0.06 * w, a[2] + 0.12 * w]
        S['spine']['Neck'] = add(S['spine']['Neck'], [-8 + 6 * math.sin(2 * math.pi * u), 0, 0])
        S['spine']['Head'] = add(S['spine']['Head'], [4 * math.sin(2 * math.pi * u + 1), 0, 0])
        S['root']['rot'] = add(S['root']['rot'], [0, 4 * math.sin(2 * math.pi * u), 5 * math.sin(2 * math.pi * u)])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(kind='cycle', speed=v, cycle=N, dead_leg=dead_leg))


# ------------------------------------------------------------------------------------------------------ officers
def gen_wave_forward(rc, var, seed):
    """An officer / NCO half-turned back toward his men, urging them on: crouched, carbine in the left hand, the
    right arm sweeps from behind him over and forward (twice), head jutting as he shouts, then a look forward."""
    r = _r(seed, 'wave', var)
    F = 72
    base = B('crouch')
    base['root']['pos'] = [0, 0.04, -0.20]
    base['root']['rot'] = [0, 0, 0]
    base['spine'].update(Hips=[18, 0, 20], Spine=[8, 0, 12], Spine1=[4, 0, 10], Spine2=[0, 0, 8], Neck=[-10, 0, 20],
                         Head=[-8, 0, 15])
    base['ik'] = dict(L=1.0, R=0.0)
    base['w'] = W(port=0.6, low=0.4)
    back = copy.deepcopy(base)
    back['arms']['R'].update(wrist=[-0.30, 0.35, 0.10], elbow=[-0.6, 0.2, -0.6], fd=[-0.3, 0.6, 0.6], palm=[0.6, 0.6, 0])
    over = copy.deepcopy(base)
    over['arms']['R'].update(wrist=[-0.15, -0.10, 0.58], elbow=[-1, 0.2, 0.0], fd=[0, -0.3, 1], palm=[1, 0, 0])
    fwd = copy.deepcopy(base)
    fwd['arms']['R'].update(wrist=[-0.10, -0.62, 0.10], elbow=[-0.6, 0.4, -0.6], fd=[0, -1, 0.1], palm=[0.3, 0, -1])
    fwd['spine'].update(Neck=[-16, 0, 30], Head=[-12, 0, 24])
    look = copy.deepcopy(fwd)
    look['spine'].update(Hips=[18, 0, 6], Spine=[8, 0, 2], Spine1=[4, 0, 0], Spine2=[0, 0, 0], Neck=[-14, 0, -6],
                         Head=[-10, 0, -6])
    look['arms']['R'].update(wrist=[-0.05, -0.30, -0.30], elbow=[-0.5, 0.5, -0.5], fd=[0, -0.5, -1], palm=[1, 0, 0])
    o = r.uniform(0, 3)
    keys = [(1, look), (8 + o, back, dict(t=0.2)), (15 + o, over), (21 + o, fwd, dict(t=0.0)),
            (27 + o, back, dict(t=0.3)), (34 + o, over), (40 + o, fwd, dict(t=0.0)), (50 + o, fwd, dict(t=0.5)),
            (62, look, dict(t=0.6)), (73, look)]
    K = Keys(keys, lag=dict(head=3, arms=1, wpn=2))

    def spec(f):
        S = K(f)
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [1.0 * math.sin(2 * math.pi * f / 24), 0, 0])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(kind='loop', speed=0.0,
                                                                events=[dict(frame=round(20 + o), type='shout')]))


def gen_point(rc, var, seed):
    """Pointing out a target or a draw: head finds it first, the body turns, the arm comes up straight (index finger
    out), two short jabs, then the arm drops back to the weapon."""
    r = _r(seed, 'point', var)
    yaw = r.uniform(-35, 35)
    pitch = r.uniform(5, 18)                 # up the bluff
    base = B('crouch')
    base['root']['pos'] = [0, 0.04, -0.16]
    base['ik'] = dict(L=1.0, R=1.0)
    turn = copy.deepcopy(base)
    turn['ik'] = dict(L=1.0, R=0.0)
    turn['spine'].update(Hips=[14, 0, yaw * 0.3], Spine1=[4, 0, yaw * 0.2], Spine2=[0, 0, yaw * 0.2],
                         Neck=[-18 - pitch * 0.5, 0, yaw * 0.2], Head=[-14 - pitch * 0.5, 0, yaw * 0.1])
    ya, pa = math.radians(yaw), math.radians(pitch)
    d = (-math.sin(ya) * math.cos(pa) * -1, -math.cos(ya) * math.cos(pa), math.sin(pa))
    turn['arms']['R'].update(wrist=[-0.15 + 0.62 * d[0], 0.62 * d[1], 0.08 + 0.62 * d[2]], elbow=[-1, 0.2, -0.2],
                             fd=list(d), palm=[0.2, 0, -1])
    turn['fist']['R'] = 0.0
    jab = copy.deepcopy(turn)
    jab['arms']['R']['wrist'] = [jab['arms']['R']['wrist'][0] + 0.05 * d[0], jab['arms']['R']['wrist'][1] + 0.05 * d[1],
                                 jab['arms']['R']['wrist'][2] + 0.05 * d[2]]
    look = copy.deepcopy(base)
    look['spine'].update(Neck=[-18 - pitch * 0.5, 0, yaw * 0.4], Head=[-14 - pitch * 0.5, 0, yaw * 0.3])
    keys = [(1, base), (6, look, dict(t=0.3)), (13, turn, dict(t=0.0)), (18, jab, dict(t=0.0)), (21, turn),
            (25, jab, dict(t=0.0)), (29, turn, dict(t=0.4)), (44, turn, dict(t=0.5)), (54, base, dict(t=0.6)),
            (60, base)]
    K = Keys(keys, lag=dict(head=0, arms=2, wpn=2))
    # the index finger straight while pointing
    fingers_point = True

    def spec(f):
        S = K(f)
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [0.8 * math.sin(2 * math.pi * f / 30), 0, 0])
        return S
    frames = [float(f) for f in range(1, 61)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', speed=0.0, target=dict(yaw=yaw, pitch=pitch), point_frames=[13, 44]))


# ====================================================================================================== German
def gen_mg42_fire(rc, var, seed):
    """MG 42 gunner (Schuetze 1).  var 0: prone behind the bipod;  var 1: standing in a pit / Tobruk, the gun on its
    bipod on the parapet (chest height).  Fires bursts of 5-10 rounds at the 20 rounds a second of the MG 42
    (forces.md: ~1,200 rpm cyclic, short bursts): during a burst the shoulder, head and gun shake at 20 Hz
    (sub-frame keys: motion blur shows the buzz), the muzzle climbs a little and is dragged back; he traverses
    slowly between and during bursts.  meta['events']: every round (frame) with the burst index."""
    r = _r(seed, 'mg42', var)
    F = 144
    step = 0.25                                    # sub-frame keys (96 Hz) to carry the 20 Hz shake
    if var == 0:
        base = B('prone')
        base['root']['rot'] = [84, 0, -8]            # straight behind the gun (the rifle prone pose lies at -24)
        base['spine'].update(Neck=[-30, 0, 4], Head=[-24, 0, 2])
        base['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    else:
        base = B('stand')
        base['w'] = W(aim=1.0); base['carry'] = 1.0; base['ik'] = dict(L=1.0, R=1.0); base['weld'] = 1.0
        base['root']['pos'] = [0, 0.06, -0.06]
        base['spine'].update(Hips=[8, 0, 0], Spine=[6, 0, 0], Spine1=[4, 0, 0], Spine2=[2, 0, 0])
        base['legs']['L'].update(ankle=[0.06, -0.16, 0], knee=[0.2, -1, 0], foot=[10, 0, 0])
        base['legs']['R'].update(ankle=[-0.08, 0.22, 0], knee=[-0.2, -1, 0], foot=[-16, 0, 0])
        base['aim'] = [0.0, -6.0]
    bursts = []
    f = r.uniform(10, 18)
    while f < F - 16:
        n = r.randint(5, 10)
        bursts.append((f, n))
        f += n / 20.0 * FPS + r.uniform(10, 24)
    trav_amp = r.uniform(8, 14)

    def shake(f):
        s = 0.0
        climb = 0.0
        for b0, n in bursts:
            dur = n / 20.0 * FPS
            if b0 <= f <= b0 + dur + 3:
                env = min(1.0, (f - b0) / 0.6) * (1.0 if f <= b0 + dur else math.exp(-(f - b0 - dur) / 1.2))
                s += env * math.sin(2 * math.pi * 20.0 * (f - b0) / FPS)
                climb += env * min(1.0, (f - b0) / dur)
        return s, climb

    def spec(f):
        S = copy.deepcopy(base)
        tr = trav_amp * pnoise(f - 1, F, seed + 51, 2, 1.0)
        S['aim'] = [S['aim'][0] + tr, S['aim'][1] + pnoise(f - 1, F, seed + 53, 1, 1.2)]
        s, climb = shake(f)
        S['wpn']['rot'] = add(S['wpn']['rot'], [1.2 * s + 1.8 * climb, 0.6 * s, 0.4 * s])
        S['wpn']['off'] = add(S['wpn']['off'], [0.0, 0.012 * s + 0.01 * climb, 0.0])
        S['spine']['Spine2'] = add(S['spine']['Spine2'], [-0.8 * s, 0.4 * s, 0])
        S['spine']['Head'] = add(S['spine']['Head'], [-0.8 * s, 0, 0.3 * s])
        S['clav']['R'] = add(S['clav']['R'], [-1.5 * s, 1.0 * s])
        S['root']['rot'] = add(S['root']['rot'], [0, 0, tr * 0.35])
        return S
    frames = [1.0 + i * step for i in range(int(F / step) + 1)]
    ev = []
    for i, (b0, n) in enumerate(bursts):
        for j in range(n):
            ev.append(dict(frame=round(b0 + j * FPS / 20.0, 2), type='mg42_round', burst=i))
    # props: where the gun actually rests and feeds (weapon frame == ctl_weapon frame; people_weapons.mg42: muzzle
    # +Y, folded bipod / jacket underside at y 0.3-0.6, z ~ -0.02; feed tray on the left of the receiver)
    P1, _x = mc.solve(rc, spec(1.0))
    Wm = P1.get('ctl_weapon')
    meta = dict(kind='loop', speed=0.0, events=ev, bursts=[[round(b, 2), n] for b, n in bursts], rate_hz=20.0)
    if Wm is not None:
        bp = Wm @ Vector((0.0, 0.50, -0.035))
        fp = Wm @ Vector((0.045, -0.05, 0.035))
        meta.update(bipod_point=[round(bp.x, 3), round(bp.y, 3), round(bp.z, 3)],
                    feed_world=[round(fp.x, 3), round(fp.y, 3), round(fp.z, 3)])
        if var == 1:
            # the parapet top carries the gun at the bipod point; its inner face just on the gunner's side of it
            meta.update(parapet_z=round(bp.z, 3), parapet_y=round(bp.y + 0.08, 3))
    return dict(frames=frames, spec=spec, cyclic=True, meta=meta)


def gen_mg42_load(rc, var, seed):
    """MG 42 loader (Schuetze 2) lying flat at the gunner's left, his rifle laid beside him, feeding the belt into
    the gun: the right hand lifts and guides the belt at the feed tray, the left pulls the next section from the
    open ammo box, a glance to the beach now and then.  meta['feed_point']: where his right hand holds the belt
    (motion.mg_team places him so that it is under the gun's feed)."""
    r = _r(seed, 'mgload', var)
    F = 96
    base = B('prone')
    # his rifle laid down beside him (a slung rifle on a prone man stands up like an antenna), both legs flat
    base['carry'] = 1.0; base['ik'] = dict(L=0.0, R=0.0); base['w'] = W(drop=1.0); base['weld'] = 0.0
    base['xin'] = 0.0
    base['root']['rot'] = [88, 0, -12]                   # beside the gunner, turned a little toward the gun
    base['gnd'] = dict(clamp=1.0, contact=1.0, flat=1.0)
    base['spine'].update(Neck=[-26, 0, 10], Head=[-18, 0, 12])
    base['legs']['L'].update(ankle=[0.05, 0.0, 0.0], knee=[0.2, -1, 0], foot=[8, 75, 0], toe=-20)
    base['legs']['R'].update(ankle=[-0.08, 0.02, 0.0], knee=[-0.2, -1, 0], foot=[-14, 72, 0], toe=-20)
    look = r.uniform(0.2, 0.8) * F

    # body frame of a prone man (pitch ~90): body +z = forward along the ground, body +y = UP off the ground; the
    # hands are held up off the sand (not under the chest, which would prop him up on his arms)
    def spec(f):
        S = copy.deepcopy(base)
        u = ((f - 1) / 24.0) % 1.0               # one hand-over-hand pull a second
        S['arms']['R'].update(wrist=[-0.44, 0.10 + 0.03 * math.sin(2 * math.pi * u), 0.32],
                              elbow=[-1, -0.6, 0.0], fd=[-0.3, 0.2, 1.0], palm=[0.3, -1.0, 0.0])
        S['arms']['L'].update(wrist=[0.02, 0.04 + 0.04 * math.sin(2 * math.pi * u + 1.2), 0.40],
                              elbow=[1, -0.6, 0.0], fd=[-0.4, 0.0, 1.0], palm=[0.0, -1.0, 0.0])
        S['fist'] = dict(R=0.6 + 0.2 * math.sin(2 * math.pi * u), L=0.7)
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [0, 0, 2 * math.sin(2 * math.pi * u)])
        x = ((f - look + F / 2) % F) - F / 2
        g = math.exp(-(x / 12) ** 4)
        S['spine']['Neck'] = add(S['spine']['Neck'], [-6 * g, 0, 18 * g])
        S['spine']['Head'] = add(S['spine']['Head'], [-4 * g, 0, 14 * g])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    # where his right hand guides the belt (action frame, frame 1): motion.mg_team() puts the gun's feed there
    P1, _x = mc.solve(rc, spec(1.0))
    lh = P1[P_ + 'RightHand'].translation
    fpt = [round(lh.x, 3), round(lh.y - 0.04, 3), round(lh.z + 0.02, 3)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(kind='loop', speed=0.0, feed_point=fpt, partner='mg42_fire'))


def gen_rifle_fire_from_trench(rc, var, seed):
    """Grenadier in a fire trench (parapet at about chest height, meta['parapet_z']): aim over the parapet down at
    the beach, fire, recoil, work the Kar98k bolt (right hand up-back-forward-down, ~0.8 s), back into the aim.
    Two aimed shots per loop."""
    r = _r(seed, 'trench', var)
    F = 120
    base = B('stand')
    base['w'] = W(aim=1.0); base['carry'] = 1.0; base['ik'] = dict(L=1.0, R=1.0); base['weld'] = 1.0
    base['root']['pos'] = [0, 0.04, -0.05]
    base['spine'].update(Hips=[6, 0, 0], Spine=[6, 0, 0], Spine1=[4, 0, 0], Spine2=[2, 0, 0])
    base['legs']['L'].update(ankle=[0.06, -0.16, 0], foot=[10, 0, 0])
    base['legs']['R'].update(ankle=[-0.08, 0.20, 0], foot=[-18, 0, 0])
    base['aim'] = [0.0, -8.0]
    shots = [r.uniform(10, 16)]
    shots.append(shots[0] + r.uniform(48, 58))
    fire = _fire(base, rc, var, seed + var, F, shots, 1.1)
    bolt_pts = [(0.0, [-0.035, -0.02, 0.03]), (0.25, [-0.06, -0.02, 0.07]), (0.55, [-0.06, -0.12, 0.07]),
                (0.8, [-0.06, -0.02, 0.07]), (1.0, [-0.035, -0.02, 0.03])]

    def bolt(u):
        for (a, pa), (b, pb_) in zip(bolt_pts, bolt_pts[1:]):
            if a <= u <= b:
                t = smooth((u - a) / (b - a))
                return [pa[i] + (pb_[i] - pa[i]) * t for i in range(3)]
        return bolt_pts[-1][1]

    def spec(f):
        S = fire(f)
        for fs in shots:
            b0, b1 = fs + 6, fs + 6 + 0.85 * FPS
            if b0 - 3 <= f <= b1 + 4:
                w = ramp(f, b0 - 3, b0) * (1 - ramp(f, b1, b1 + 4))
                u = min(1.0, max(0.0, (f - b0) / (b1 - b0)))
                S['ik']['R'] = 1.0 - w
                S['arms']['R'].update(wp=bolt(u), ww=w, elbow=[-1, 0.3, -0.3], fd=[0.2, -0.5, -0.3], palm=[1, 0, 0])
                S['spine']['Head'] = add(S['spine']['Head'], [-3 * w, 0, 0])
                S['wpn']['rot'] = add(S['wpn']['rot'], [-2 * w, 8 * w, 0])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(kind='loop', speed=0.0, parapet_z=1.25, events=[dict(frame=round(s, 1), type='shot') for s in shots]))


def gen_duck_into_trench(rc, var, seed):
    """From the aim over the parapet: a near miss / incoming shell - he snaps down below the parapet in ~8 frames
    (rifle pulled in, helmet down, shoulders up), stays down with a flinch, then rises back into the aim."""
    r = _r(seed, 'duck', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    aim = B('stand')
    aim['w'] = W(aim=1.0); aim['carry'] = 1.0; aim['ik'] = dict(L=1.0, R=1.0); aim['weld'] = 1.0
    aim['root']['pos'] = [0, 0.04, -0.05]
    aim['spine'].update(Hips=[6, 0, 0], Spine=[6, 0, 0], Spine1=[4, 0, 0], Spine2=[2, 0, 0])
    aim['legs']['L'].update(ankle=[0.06, -0.16, 0], foot=[10, 0, 0])
    aim['legs']['R'].update(ankle=[-0.08, 0.20, 0], foot=[-18, 0, 0])
    aim['aim'] = [0.0, -8.0]
    down = B('crouch')
    down['root']['pos'] = [0, 0.12, -0.42]
    down['spine'].update(Hips=[26, 0, 0], Spine=[16, 0, 0], Spine1=[10, 0, 0], Spine2=[8, 0, 0], Neck=[14, 0, 0],
                         Head=[12, 0, 0])
    down['clav'] = dict(L=[10, 12], R=[10, 12])
    down['wpn'] = dict(off=[0, 0.06, 0.10], rot=[40, 0, -10])
    down['legs']['L'].update(ankle=[0.06, -0.20, 0])
    down['legs']['R'].update(ankle=[-0.08, 0.24, 0.04])
    flinch = merge(down, dict(spine=dict(Neck=[22, 0, 0], Head=[18, 0, 0]), root=dict(pos=[0, 0.12, -0.46])))
    peek = merge(down, dict(root=dict(pos=[0, 0.08, -0.26]), spine=dict(Neck=[-10, 0, 0], Head=[-8, 0, 0])))
    keys = [(1, aim), (T(5), aim), (T(7), merge(aim, dict(spine=dict(Neck=[6, 0, 0], Head=[6, 0, 0])))),
            (T(14), down, dict(t=0.0)), (T(18), flinch, dict(t=0.0)), (T(28), down, dict(t=0.4)),
            (T(40), down), (T(48), peek, dict(t=0.4)), (T(54), peek), (T(62), aim, dict(t=0.3)), (T(70), aim)]
    K = Keys(keys, lag=dict(head=1, arms=2, wpn=2))
    F = int(math.ceil(T(70)))

    def spec(f):
        S = K(f)
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', speed=0.0, parapet_z=1.25, events=[dict(frame=round(T(5), 1), type='near_miss')]))


# ====================================================================================================== water, craft, fatigue
# assault.md: A/116 off its LCAs at Dog Green at 06:36 was "ineffective within about 10-15 min"; men were hit as the
# ramps dropped, in the water and on the flat; some went over the sides of the craft; wounded men drowned under their
# loads in the rising tide; exhausted men walked or crawled out of the surf.  These actions cover those beats.
def _boat_wave(F, roll_a=5.0, pitch_a=2.5, heave_a=0.10, ph=None):
    ph = ph or dict(roll=0.0, pitch=0.25, heave=0.4)

    def boat(f):
        t = (f - 1) / F
        return (roll_a * math.sin(2 * math.pi * (2 * t + ph['roll'])),
                pitch_a * math.sin(2 * math.pi * (3 * t + ph['pitch'])),
                heave_a * math.sin(2 * math.pi * (3 * t + ph['heave'])))
    meta = dict(F=F, roll=roll_a, pitch=pitch_a, heave=heave_a, harmonics=dict(roll=2, pitch=3, heave=3), phase=ph)
    return boat, meta


def gen_boat_seated_idle(rc, var, seed):
    """Seated on a bench in a British LCA on the run-in (A/116 and the Rangers came in LCAs: forces.md - armoured
    sides, partial canopy, men seated in three files; seat ~0.42 m above the deck): knees up, rifle upright between
    them, helmet down, hunched; the body rides the boat (meta['boat'] as boat_crouch_idle), a look up now and then."""
    r = _r(seed, 'seat', var)
    F = 144
    boat, bmeta = _boat_wave(F)
    seat = 0.42
    base = sp(arm_frame='chest', w=W(port=1.0))
    H0z = rc.rig.head(P_ + 'Hips').z
    base['root']['pos'] = [0.0, 0.06, (seat + 0.10 * rc.k - H0z) / rc.k]
    base['spine'].update(Hips=[-6, 0, 0], Spine=[16, 0, 0], Spine1=[12, 0, 0], Spine2=[8, 0, 0], Neck=[10, 0, 0],
                         Head=[12, 0, 0])
    for side, sx in (('L', 1), ('R', -1)):
        base['legs'][side].update(ankle=[sx * (0.06 + r.uniform(0, 0.04)), -0.42 + r.uniform(-0.05, 0.05), 0.0],
                                  knee=[sx * 0.25, -1.0, 0.4], foot=[sx * 8, 0.0, 0.0], plant=1.0)
    base['wpn'] = dict(off=[0.0, -0.04, -0.10], rot=[22, 0, -8])
    peek = r.uniform(0.2, 0.8) * F
    idle = mc.mocap_idle(F, seed + var)

    def spec(f):
        S = copy.deepcopy(base)
        rl, pt, hv = boat(f - 7)
        S['root']['rot'] = [-pt * 0.4, -rl * 0.45, 0]
        S['root']['pos'][2] += -0.15 * hv
        x = ((f - peek + F / 2) % F) - F / 2
        pk = math.exp(-(x / 20.0) ** 4)
        S['spine']['Neck'] = add(S['spine']['Neck'], [-20 * pk, 0, 0])
        S['spine']['Head'] = add(S['spine']['Head'], [-14 * pk, 0, 0])
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [0.8 * math.sin(2 * math.pi * (f - 1) / 72), -rl * 0.2, 0])
        mc.add_idle(S, idle, f, 1.4, hips=0.0)
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(speed=0.0, kind='idle', boat=bmeta, seat_z=seat))


def gen_stagger(rc, var, seed):
    """An exhausted man's stumble on the flat: a short crossing step, the body lurches forward and sideways, the
    free arm flies out, a wide catching step, he straightens and trudges on (walk_loaded before and after)."""
    r = _r(seed, 'stagger', var)
    tsc = r.uniform(0.9, 1.1)
    sd = 1 if var % 2 == 0 else -1                       # lurch to his left (1) or right (-1)

    def T(x):
        return 1 + (x - 1) * tsc
    plan = Plan(rc)
    steps = [('R', T(2), T(10), (-0.12, -0.45)), ('L', T(10), T(15), (0.02 * sd, -0.72)),
             ('R', T(15), T(21), (-0.14 + 0.16 * sd, -1.18)), ('L', T(22), T(31), (0.12, -1.55)),
             ('R', T(32), T(41), (-0.11, -1.97))]
    if sd < 0:
        steps = [(('L' if s_ == 'R' else 'R'), a, b_, (-x, y)) for s_, a, b_, (x, y) in steps]
    for side, f0, f1, (x, y) in steps:
        plan.step(side, f0, f1, (x, y, 0.0), lift=0.07, land=-10, off=20)
    walk = B('stand')
    walk['w'] = W(low=1.0); walk['carry'] = 1.0; walk['ik'] = dict(L=0.0, R=1.0)
    walk['spine'].update(Hips=[6, 0, 0], Spine=[3, 0, 0], Neck=[4, 0, 0], Head=[12, 0, 0])
    walk['root']['pos'] = [0, 0, -0.04]
    lurch = copy.deepcopy(walk)
    lurch['spine'].update(Hips=[20, 8 * sd, 4 * sd], Spine=[10, 6 * sd, 0], Spine1=[6, 4 * sd, 0], Neck=[-10, 0, 0],
                          Head=[-6, 0, 0])
    lurch['root']['pos'] = [0.04 * sd, -0.04, -0.12]
    fa = 'L' if sd > 0 else 'R'
    lurch['arms'][fa].update(wrist=[(0.45 if fa == 'L' else -0.45), -0.15, -0.05],
                             elbow=[(1 if fa == 'L' else -1), 0.2, -0.3], fd=[(1 if fa == 'L' else -1), -0.2, -0.3],
                             palm=[0, 0, -1])
    catch = copy.deepcopy(walk)
    catch['spine'].update(Hips=[14, -4 * sd, 0], Spine=[6, -2 * sd, 0], Neck=[-6, 0, 0], Head=[0, 0, 0])
    catch['root']['pos'] = [0, -0.02, -0.10]
    keys = [(1, walk), (T(9), walk), (T(15), lurch, dict(t=0.0)), (T(21), catch, dict(t=0.2)), (T(32), walk, dict(t=0.5)),
            (T(44), walk)]
    K = Keys(keys, lag=dict(head=2, arms=3, wpn=2))
    F = int(math.ceil(T(44)))

    def spec(f):
        S = K(f)
        # the root rides over the feet: centroid of both feet (planted or swinging), plus the lurch
        pl, pr = plan.at('L', f)[0], plan.at('R', f)[0]
        y = 0.5 * (pl.y + pr.y) - 0.5 * (plan.at('L', 1)[0].y + plan.at('R', 1)[0].y) - 0.06 * bump(f, T(12), T(17), T(24))
        x = 0.07 * sd * bump(f, T(12), T(19), T(32))
        S['travel'] = [x, y, 0.0, 0.0]
        plan.legs(S, f)
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', enter='walk_loaded', enter_phase=0.0, exit_phase=0.5, next='walk_loaded'))


def gen_crawl_from_surf(rc, var, seed):
    """Dragging himself out of the wash on his forearms (assault.md: men crawled ahead of the rising tide): both
    forearms reach together and claw, the body slides, the legs trail limp in the water, the head comes up to
    breathe between pulls.  ~0.15 m/s; loops."""
    r = _r(seed, 'surfcrawl', var)
    N = round(r.uniform(44, 54))
    F = 2 * N
    v = r.uniform(0.12, 0.18)
    base = B('crawl')
    base['carry'] = 0.0; base['ik'] = dict(L=0.0, R=0.0); base['w'] = W(sling=1.0)
    base['gnd'] = dict(clamp=1.0, contact=1.0, flat=0.6)
    base['relax'] = dict(L=0.9, R=0.9)
    L0 = copy.deepcopy(base['legs'])

    def spec(f):
        S = copy.deepcopy(base)
        u = ((f - 1) / N) % 1.0
        if u < 0.3:
            rch, lift = ease_out(u / 0.3), math.sin(math.pi * u / 0.3)
        elif u < 0.8:
            rch, lift = 1 - smooth((u - 0.3) / 0.5), 0.0
        else:
            rch, lift = 0.0, 0.0
        for side, sx in (('L', 1), ('R', -1)):
            S['arms'][side].update(wrist=[sx * 0.15, -0.22 - 0.30 * rch, 0.20 + 0.16 * rch + 0.05 * lift],
                                   elbow=[sx * 1, 0.1, 0.0], fd=[0, -0.3, 1], palm=[0, 1, 0])
            S['fist'][side] = 0.4 + 0.5 * (1 - rch)
            a = L0[side]['ankle']
            S['legs'][side]['ankle'] = [a[0] + sx * 0.06, a[1] + 0.03, 0.0]
            S['legs'][side]['foot'] = [sx * 30, 75, 0]
        pull = bump(u, 0.3, 0.5, 0.8)
        S['spine']['Neck'] = add(S['spine']['Neck'], [-14 * (1 - pull) + 4, 0, 0])
        S['spine']['Head'] = add(S['spine']['Head'], [-6 * (1 - pull), 0, 3 * math.sin(2 * math.pi * u)])
        S['spine']['Spine1'] = add(S['spine']['Spine1'], [-4 * pull, 0, 0])
        S['root']['rot'] = add(S['root']['rot'], [0, 2 * math.sin(2 * math.pi * u), 0])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True, meta=dict(kind='cycle', speed=v, cycle=N, lie=1.0))


def _float_pose(var=0):
    o = facedown(var % 2)
    o['gnd'] = dict(clamp=1.0, contact=1.0, flat=0.0)
    # limbs hang below the body in the water (face down: 'down' is the body's forward, -Y in the body frame)
    for side, sx in (('L', 1), ('R', -1)):
        o['arms'][side].update(wrist=[sx * 0.22, -0.40, 0.05], elbow=[sx * 0.8, -0.3, 0.0], fd=[0, -0.8, 0.4],
                               palm=[-sx, 0, 0])
    o['legs']['L'].update(ankle=[0.04, -0.12, 0.06], knee=[0.2, -1, 0])
    o['legs']['R'].update(ankle=[-0.06, -0.20, 0.10], knee=[-0.2, -1, 0])
    o['spine'].update(Neck=[14, 0, 10], Head=[10, 0, 14])
    o['relax'] = dict(L=1.4, R=1.4)
    return o


def gen_float_face_down(rc, var, seed):
    """A body floating face down in the surf (no gore): limbs hanging, slow roll and pitch with the swell.  The
    crowd keeps the root at the sea surface (zmode 'float': water_z(frame) - meta['float_depth']) and lets it drift."""
    r = _r(seed, 'float', var)
    F = 120
    base = _float_pose(var)
    ph = r.uniform(0, 1)

    def spec(f):
        S = copy.deepcopy(base)
        t = (f - 1) / F
        S['root']['rot'] = add(S['root']['rot'], [2.5 * math.sin(2 * math.pi * (2 * t + ph)),
                                                  4.0 * math.sin(2 * math.pi * (t + ph * 0.7)), 0])
        for side, sx, o in (('L', 1, 0.0), ('R', -1, 0.3)):
            w = S['arms'][side]['wrist']
            S['arms'][side]['wrist'] = [w[0], w[1] + 0.04 * math.sin(2 * math.pi * (2 * t + o)), w[2]]
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, spec=spec, cyclic=True,
                meta=dict(kind='idle', speed=0.0, float=1.0, float_depth=0.24, lie=1.0))


def gen_hit_on_ramp(rc, var, seed):
    """Hit as the ramp drops (assault.md: A/116 06:36, men cut down in the craft and on the ramps).  var 0: two
    steps onto the ramp, the impact, he buckles and pitches forward off the ramp into the sea, face down (the crowd
    floats him if the water is deep: meta['float_w']);  var 1: hit at the top of the ramp, he crumples back into the
    craft and lies on the deck."""
    r = _r(seed, 'hramp', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    ramp_len, ramp_drop, sea_drop = 2.0, 0.5, 0.6
    crouch = B('crouch')
    crouch['root']['pos'] = [0, 0.06, -0.18]
    crouch['w'] = W(port=1.0)
    go = run_pose(0.0, frame='ground')
    go['root']['pos'] = [0, -0.02, -0.10]
    imp = merge(go, dict(spine=dict(Spine1=[-6, 0, 0], Spine2=[-10, 0, 0], Neck=[-14, 0, 0], Head=[-10, 0, 0]),
                         clav=dict(L=[0, 10], R=[0, 10])))
    imp['ik'] = dict(L=0.4, R=0.7)
    rz = lambda y: -ramp_drop * min(1.0, max(0.0, (-y - 0.2) / ramp_len))
    if var % 2 == 0:
        plan = Plan(rc)
        plan.step('R', T(6), T(12), (-0.11, -0.55, rz(-0.55)), lift=0.10, land=-6, off=25)
        plan.step('L', T(12), T(18), (0.11, -1.20, rz(-1.20)), lift=0.10, land=-6, off=25)
        buck = B('kneel_aim', frame='body')
        buck['root']['pos'] = [0, -0.05, -0.40]
        buck['root']['rot'] = [30, 0, 0]
        for side, sx in (('L', 1), ('R', -1)):
            buck['legs'][side].update(ankle=[sx * 0.06, 0.36, 0.12], foot=[sx * 6, 60, 0], toe=-30, plant=0.0,
                                      knee=[sx * 0.2, -1, -0.2])
        buck['w'] = W(port=0.4, drop=0.6); buck['ik'] = dict(L=0.0, R=0.0)
        buck['wpn'] = dict(off=[0, -0.4, 0.3], rot=[-30, 20, 30])
        pitch = merge(buck, dict(root=dict(rot=[75, 0, 0], pos=[0, -0.1, -0.30])))
        pitch['w'] = W(drop=1.0)
        down = _float_pose(r.randrange(2))
        keys = [(1, crouch, dict(t=0.6)), (T(6), go), (T(16), go), (T(19), imp, dict(t=0.0)), (T(25), buck, dict(t=0.0)),
                (T(31), pitch, dict(t=0.0)), (T(40), down, dict(t=0.3)), (T(60), down)]
        t_off, t_land = T(29), T(39)

        def travel(f):
            y = -1.25 * smooth((f - T(5)) / (T(20) - T(5))) - 1.4 * smooth((f - T(22)) / (t_land - T(22)))
            if f < t_off:
                z = rz(y)
            else:
                s_ = min(1.0, (f - t_off) / (t_land - t_off))
                z = rz(-1.25) + (-ramp_drop - sea_drop - rz(-1.25)) * ease_in(s_, 2.0)
            return [0.0, y, 0.0, z]
        fw = [[1, 0.0], [t_off, 0.0], [t_land, 1.0]]
    else:
        plan = None
        sag = B('kneel_aim', frame='body')
        sag['root']['pos'] = [0, 0.1, -0.45]
        sag['root']['rot'] = [-10, 6, 0]
        for side, sx in (('L', 1), ('R', -1)):
            sag['legs'][side].update(ankle=[sx * 0.06, 0.40, 0.10], foot=[sx * 6, 70, 0], toe=-55, plant=0.0,
                                     knee=[sx * 0.2, -1, -0.2])
        sag['w'] = W(drop=1.0); sag['ik'] = dict(L=0.0, R=0.0)
        down = supine()
        down['root']['rot'] = [-90, 4, r.uniform(-30, 30)]
        imp2 = merge(crouch, dict(root=dict(pos=[0, 0.12, -0.20]), spine=dict(Spine2=[-12, 0, 0], Neck=[-16, 0, 0])))
        keys = [(1, crouch, dict(t=0.6)), (T(6), crouch), (T(9), imp2, dict(t=0.0)), (T(18), sag, dict(t=0.0)),
                (T(28), down, dict(t=0.2)), (T(31), merge(down, dict(root=dict(rot=[-82, 4, 0]))), dict(t=0.0)),
                (T(35), down, dict(t=0.6)), (T(50), down)]

        def travel(f):
            return [0.0, 0.25 * smooth((f - T(8)) / (T(28) - T(8))), 0.0, 0.0]
        fw = [[1, 0.0]]
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=1))
    F = int(math.ceil(keys[-1][0]))
    land = keys[-3][0]

    def spec(f):
        S = K(f)
        S['travel'] = travel(f)
        if plan is not None and f < T(21):
            plan.legs(S, f)
            S['frame'] = 'ground'
        else:
            S['frame'] = 'body'
        S['carry'] = 1.0
        S['gnd'] = dict(clamp=1.0, contact=ramp(f, land - 4, land), flat=0.0 if var % 2 == 0 else ramp(f, land, land + 6))
        return S
    frames = [float(f) for f in range(1, F + 1)]
    ev = [dict(frame=round(T(19) if var % 2 == 0 else T(9), 1), type='hit')]
    if var % 2 == 0:
        ev.append(dict(frame=round(T(39), 1), type='splash'))
    else:
        ev.append(dict(frame=round(land, 1), type='body_fall'))
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', float_w=fw, float_depth=0.24, deck=(var % 2 == 1), lie_w=[[land - 4, 0.0], [land, 1.0]],
                          drop=ramp_drop + sea_drop if var % 2 == 0 else 0.0, events=ev,
                          next='float_face_down' if var % 2 == 0 else None))


def gen_hit_in_water(rc, var, seed):
    """Hit (or overcome) while wading.  var 0: the impact snaps him back, the legs go, he slumps forward into the
    water, goes under, and comes up face down (meta['float_w'] -> the crowd raises him to the surface and he
    floats);  var 1: drowning under his load (assault.md: wounded men drowned in the rising tide) - he struggles,
    arms up, head back, and goes under; the body stays on the bottom.  Action frame z = 0 is the sea bed."""
    r = _r(seed, 'hwater', var)
    tsc = r.uniform(0.9, 1.1)

    def T(x):
        return 1 + (x - 1) * tsc
    wade = B('wade')
    wade['root']['pos'] = [0, 0.03, -0.06]
    wade['w'] = W(port=1.0)
    if var % 2 == 0:
        imp = merge(wade, dict(root=dict(rot=[-12, 0, 0]),
                               spine=dict(Spine1=[-8, 0, 0], Spine2=[-10, 0, 0], Neck=[-14, 0, 0], Head=[-10, 0, 0]),
                               clav=dict(L=[-6, 14], R=[-6, 14])))
        imp['ik'] = dict(L=0.2, R=0.6)
        slump = B('kneel_aim', frame='body')
        slump['root']['pos'] = [0, 0.0, -0.45]
        slump['root']['rot'] = [40, 0, 0]
        for side, sx in (('L', 1), ('R', -1)):
            slump['legs'][side].update(ankle=[sx * 0.06, 0.30, 0.15], foot=[sx * 6, 50, 0], toe=-20, plant=0.0,
                                       knee=[sx * 0.2, -1, -0.2])
            slump['arms'][side].update(wrist=[sx * 0.30, -0.25, -0.30], elbow=[sx * 0.8, 0.3, -0.3],
                                       fd=[sx * 0.2, -0.6, -0.7], palm=[0, 0.3, -1])
        slump['w'] = W(drop=1.0); slump['ik'] = dict(L=0.0, R=0.0)
        under = merge(_float_pose(0), dict(root=dict(rot=[70, 0, 0])))
        up = _float_pose(r.randrange(2))
        keys = [(1, wade), (T(4), wade), (T(6), imp, dict(t=0.0)), (T(16), slump, dict(t=0.0)), (T(28), under, dict(t=0.2)),
                (T(46), up, dict(t=0.4)), (T(70), up)]
        sink = [(1, 0.0), (T(16), -0.1), (T(30), -0.55), (T(44), -0.45)]
        fw = [[1, 0.0], [T(34), 0.0], [T(56), 1.0]]
        nxt = 'float_face_down'
    else:
        strug = merge(wade, dict(root=dict(rot=[-14, 4, 0], pos=[0, 0.03, 0.04]),
                                 spine=dict(Spine1=[-6, 0, 0], Spine2=[-8, 0, 0], Neck=[-22, 0, 0], Head=[-18, 0, 0])))
        strug['w'] = W(drop=1.0); strug['ik'] = dict(L=0.0, R=0.0)
        for side, sx in (('L', 1), ('R', -1)):
            strug['arms'][side].update(wrist=[sx * 0.30, -0.10, 0.45], elbow=[sx * 1, 0.2, 0], fd=[sx * 0.3, 0, 1],
                                       palm=[0, 1, 0])
        strug2 = copy.deepcopy(strug)
        strug2['arms']['L']['wrist'] = [0.40, -0.25, 0.20]
        strug2['arms']['R']['wrist'] = [-0.20, 0.05, 0.55]
        strug2['spine']['Head'] = [-26, 10, 0]
        gone = supine()
        gone['root']['rot'] = [-90, 10, r.uniform(-40, 40)]
        keys = [(1, wade), (T(5), strug, dict(t=0.0)), (T(14), strug2, dict(t=0.0)), (T(22), strug, dict(t=0.0)),
                (T(30), strug2, dict(t=0.2)), (T(44), merge(strug, dict(root=dict(rot=[-40, 0, 0]))), dict(t=0.3)),
                (T(64), gone, dict(t=0.4)), (T(90), gone)]
        sink = [(1, 0.0), (T(10), 0.08), (T(20), -0.05), (T(30), -0.20), (T(44), -0.40), (T(64), -0.10), (T(90), 0.0)]
        fw = [[1, 0.0]]
        nxt = None
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=1))
    F = int(math.ceil(keys[-1][0]))
    land = keys[-2][0]

    def zsink(f):
        for (fa, za), (fb, zb) in zip(sink, sink[1:]):
            if fa <= f <= fb:
                return za + (zb - za) * smooth((f - fa) / (fb - fa))
        return sink[-1][1]

    def spec(f):
        S = K(f)
        S['frame'] = 'body'
        S['travel'] = [0.0, -0.25 * smooth((f - 1) / (land - 1)), 0.0, zsink(f)]
        S['carry'] = 1.0
        S['gnd'] = dict(clamp=ramp(f, land - 10, land), contact=ramp(f, land - 6, land), flat=0.0)
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', float_w=fw, float_depth=0.24, lie_w=[[land - 8, 0.0], [land, 1.0]], next=nxt,
                          events=[dict(frame=round(T(6), 1), type='hit' if var % 2 == 0 else 'struggle'),
                                  dict(frame=round(T(28), 1), type='splash')]))


def gen_over_the_side(rc, var, seed):
    """Over the side of the LCVP instead of down the swept ramp (assault.md accounts; forces.md: plywood sides,
    the steel ramp the only armour): hands on the gunwale (meta['gunwale'] above the deck), a jump and a heave
    until his hips are on it, the legs swing over, a moment sitting on the gunwale, then he drops feet first into
    the sea outside.  Action frame: he faces the side (-Y); root travel ~1.0 m out and down to the sea bed
    (meta['drop'] below the deck), like ramp_exit (meta ground_w / takeoff / land)."""
    r = _r(seed, 'side', var)
    tsc = r.uniform(0.92, 1.1)
    gw, out, sea_drop = 1.15, 0.85, 1.1

    def T(x):
        return 1 + (x - 1) * tsc
    H0z = rc.rig.head(P_ + 'Hips').z
    crouch = B('crouch')
    crouch['root']['pos'] = [0, 0.06, -0.18]
    crouch['w'] = W(sling=1.0); crouch['carry'] = 0.0; crouch['ik'] = dict(L=0.0, R=0.0)
    reach = sp(frame='ground', arm_frame='root', w=W(sling=1.0))
    reach['carry'] = 0.0; reach['ik'] = dict(L=0.0, R=0.0)
    reach['root']['pos'] = [0, 0.05, -0.08]
    reach['spine'].update(Hips=[8, 0, 0], Spine=[4, 0, 0], Neck=[-10, 0, 0], Head=[-8, 0, 0])
    for side, sx in (('L', 1), ('R', -1)):
        reach['arms'][side].update(wrist=[sx * 0.18, -0.28, 0.42], elbow=[sx * 0.8, 0.2, -0.5], fd=[0, -0.6, 0.6],
                                   palm=[0, 0, -1])
    heave = copy.deepcopy(reach)                       # hips up to the gunwale, torso over it
    heave['frame'] = 'body'
    heave['root']['pos'] = [0, -0.05, (gw - 0.10 - H0z * 0.55) / rc.k]
    heave['root']['rot'] = [22, 0, 0]                  # belly on the gunwale: the trunk folds over it, legs hang
    heave['spine'].update(Hips=[38, 0, 0], Spine=[12, 0, 0], Spine1=[6, 0, 0], Neck=[-16, 0, 0], Head=[-10, 0, 0])
    for side, sx in (('L', 1), ('R', -1)):
        heave['arms'][side].update(wrist=[sx * 0.22, -0.05, -0.05], elbow=[sx * 0.6, 0.8, 0], fd=[0, -0.4, -1],
                                   palm=[0, 1, 0])
        heave['legs'][side].update(ankle=[sx * 0.02, 0.15, 0.25 if side == 'R' else 0.05], plant=0.0,
                                   knee=[sx * 0.2, -1, 0])
    sit = sp(frame='body', arm_frame='root', w=W(sling=1.0))   # sitting on the gunwale, legs over, facing out
    sit['carry'] = 0.0; sit['ik'] = dict(L=0.0, R=0.0)
    sit['root']['pos'] = [0, -0.25, (gw + 0.12 - H0z) / rc.k]
    sit['root']['rot'] = [10, 0, 0]
    for side, sx in (('L', 1), ('R', -1)):
        sit['legs'][side].update(ankle=[sx * 0.04, -0.42, 0.30], knee=[sx * 0.2, -1, 0.5], foot=[sx * 6, 0, 0], plant=0.0)
        sit['arms'][side].update(wrist=[sx * 0.30, 0.10, -0.38], elbow=[sx * 0.6, 0.6, 0], fd=[0, 0.2, -1],
                                 palm=[-sx, 0, 0])
    drop = B('wade')
    drop['w'] = W(sling=1.0); drop['carry'] = 0.0; drop['ik'] = dict(L=0.0, R=0.0)
    drop['root']['pos'] = [0, 0.0, 0.0]
    for side, sx in (('L', 1), ('R', -1)):
        drop['arms'][side].update(wrist=[sx * 0.25, -0.05, 0.25], elbow=[sx * 1, 0.2, 0], fd=[0, 0, 1], palm=[-sx, 0, 0])
        drop['legs'][side]['plant'] = 0.0
    land = B('wade')
    land['root']['pos'] = [0, 0.08, -0.30]
    land['w'] = W(sling=1.0); land['carry'] = 0.0; land['ik'] = dict(L=0.0, R=0.0)
    land['spine'].update(Hips=[20, 0, 0], Neck=[-10, 0, 0])
    t_off, t_land = T(50), T(60)
    keys = [(1, crouch, dict(t=0.6)), (T(8), reach, dict(t=0.3)), (T(14), reach), (T(24), heave, dict(t=0.2)),
            (T(32), heave), (T(42), sit, dict(t=0.3)), (t_off, sit, dict(t=0.6)), (t_off + 5, drop, dict(t=0.0)),
            (t_land, land, dict(t=0.2)), (t_land + T(14) - 1, merge(land, dict(root=dict(pos=[0, 0.05, -0.10]))))]
    K = Keys(keys, lag=dict(head=2, arms=2, wpn=2))
    F = int(math.ceil(keys[-1][0]))
    bottom = -sea_drop

    def spec(f):
        S = K(f)
        S['frame'] = 'ground' if (f < T(16) or f > t_land - 2) else 'body'
        y = -0.35 * smooth((f - T(14)) / (T(30) - T(14))) - (out - 0.35) * smooth((f - T(32)) / (t_off - T(32)))
        y -= 0.15 * smooth((f - t_off) / (t_land - t_off))
        if f < t_off:
            z = 0.0
        else:
            z = bottom * ease_in(min(1.0, (f - t_off) / (t_land - t_off)), 2.0)
        S['travel'] = [0.0, y, 0.0, z]
        S['gnd'] = dict(clamp=0.0, contact=0.0, flat=0.0) if S['frame'] == 'body' else S['gnd']
        return S
    frames = [float(f) for f in range(1, F + 1)]
    return dict(frames=frames, spec=spec, cyclic=False,
                meta=dict(kind='oneshot', gunwale=gw, drop=-bottom, takeoff=round(t_off, 2), land=round(t_land, 2),
                          ground_w=[[1, 0.0], [t_land, 1.0]], out=out + 0.15, next='wade_waist_deep', exit_phase=0.0,
                          events=[dict(frame=round(t_land, 1), type='splash')]))


GENERATORS = dict(
    boat_seated_idle=gen_boat_seated_idle,
    stagger=gen_stagger,
    crawl_from_surf=gen_crawl_from_surf,
    float_face_down=gen_float_face_down,
    hit_on_ramp=gen_hit_on_ramp,
    hit_in_water=gen_hit_in_water,
    over_the_side=gen_over_the_side,
    boat_crouch_idle=gen_boat_crouch_idle,
    ramp_exit=gen_ramp_exit,
    dive_prone=gen_dive_prone,
    crawl_forward=gen_crawl_forward,
    prone_fire=gen_prone_fire,
    kneel_fire=gen_kneel_fire,
    take_cover_behind_obstacle=gen_take_cover,
    huddle_shingle=gen_huddle_shingle,
    hit_fall_forward=gen_hit_fall_forward,
    hit_fall_back=gen_hit_fall_back,
    hit_spin_fall=gen_hit_spin_fall,
    wounded_crawl=gen_wounded_crawl,
    wave_forward=gen_wave_forward,
    point=gen_point,
    mg42_fire=gen_mg42_fire,
    mg42_load=gen_mg42_load,
    rifle_fire_from_trench=gen_rifle_fire_from_trench,
    duck_into_trench=gen_duck_into_trench,
)
VARIANTS = dict(hit_fall_forward=3, hit_fall_back=3, hit_spin_fall=3, huddle_shingle=3, mg42_fire=2, stagger=2,
                hit_on_ramp=2, hit_in_water=2, float_face_down=2)


# ====================================================================================================== two-man
# A pair action is baked for BOTH men in one frame of reference: put both armature objects at the same location /
# rotation (motion.pair() does it) and each plays his own Action.  The rescuer's hands are solved every frame onto
# points of the wounded man's solved body, so the grip holds.
import os as _os
_DEBUG = bool(_os.environ.get('MO_DEBUG'))


def _gait_mod():
    import motion_lib
    return motion_lib


def pair_drag_wounded(rcA, rcB, var, seed):
    """A (rescuer) walks backward bent double, both hands in B's shoulder straps, dragging B (wounded, on his back,
    head toward A, heels furrowing the sand) ~0.6 m/s.  Each backward step is a tug: B surges, his head and arms
    jolt.  Moving toward +Y (A's back): meta dir (0, 1)."""
    ml = _gait_mod()
    r = _r(seed, 'drag', var)
    N = round(r.uniform(28, 32))
    v = r.uniform(0.55, 0.7)
    G = ml.Gait(rcA, N, -v, duty=0.66, lift=0.06, seed=seed + 7, cycles=2, width=0.14, toe_out=10, heel=8,
                toeoff=-12, peak=0.5, pull=0.0, y0=-0.04, knee_out=0.25)
    F = G.F
    A0 = B('drag')
    A0['carry'] = 0.0; A0['ik'] = dict(L=0.0, R=0.0); A0['w'] = W(sling=1.0)
    A0['root']['pos'] = [0, 0.10, -0.20]
    Bw = supine()
    Bw['root']['rot'] = [-68, 0, 0]                   # upper body lifted by the straps
    Bw['carry'] = 0.0; Bw['w'] = W(sling=1.0)
    Bw['legs']['L'].update(ankle=[0.05, 0.0, 0.0], foot=[10, 50, 0])
    Bw['legs']['R'].update(ankle=[-0.06, 0.0, 0.02], foot=[-12, 45, 0])
    Bw['arms']['L'].update(wrist=[0.05, -0.18, -0.22], elbow=[0.6, 0.6, 0], fd=[-0.6, 0, -0.6], palm=[0, -1, 0])
    Bw['arms']['R'].update(wrist=[-0.32, 0.05, -0.50], elbow=[-0.6, 0.6, 0], fd=[-0.2, 0.2, -1], palm=[0, 1, 0])
    Bw['gnd'] = dict(clamp=1.0, contact=1.0, flat=0.0)
    hB = rcB.rig.head(P_ + 'Hips')
    by = -1.30                                       # B's hips (world y, relative to A's root)

    def tug(f):
        return 0.5 - 0.5 * G.c2(f, 0.1)

    def specB(f):
        S = copy.deepcopy(Bw)
        t = tug(f)
        S['root']['pos'] = [0.0, (by + 0.05 * t - hB.y) / rcB.k, (0.30 - hB.z) / rcB.k]
        S['root']['rot'] = [-68 + 3 * t, 2 * G.c(f, 'L'), 2 * G.c(f, 'L')]
        S['spine']['Neck'] = [10 + 8 * G.c2(f - 3, 0.1), 0, 6 * G.c(f - 3)]
        S['spine']['Head'] = [6 + 6 * G.c2(f - 4, 0.1), 0, 8 * G.c(f - 4)]
        S['arms']['R']['wrist'] = [-0.32, 0.05 + 0.04 * t, -0.50]
        return S

    def specA(f):
        S = copy.deepcopy(A0)
        S['legs'] = G.legs(f)
        t = tug(f)
        S['root']['pos'] = [0.03 * G.c(f, 'L', G.duty / 2), 0.10 + 0.03 * t, -0.24 + 0.02 * G.c2(f)]
        S['spine'].update(Hips=[40 + 4 * t, 0, -4 * G.c(f)], Spine=[12, 0, 2 * G.c(f)], Spine1=[6, 0, 0],
                          Spine2=[2, 0, 0], Neck=[-24, 0, 0], Head=[-10, 0, 8 * G.pn(f, 'h', 1)])
        PB, _x = mc.solve(rcB, specB(f))
        for side, nm, sx in (('L', 'Left', 1), ('R', 'Right', -1)):
            sh = PB[P_ + f'{nm}Arm'].translation
            nk = PB[P_ + 'Neck'].translation
            g = sh.lerp(nk, 0.45) + Vector((0, 0, 0.06))
            S['arms'][side].update(tgt=list(g + Vector((sx * 0.02, 0.07, 0.0))), tw=1.0, elbow=[sx * 0.8, 0.3, -0.4],
                                   fd=[0, -0.6, -1], palm=[0, 1, 0])
            S['fist'][side] = 0.85
        S['clav'] = dict(L=[14, 2 + 4 * t], R=[14, 2 + 4 * t])
        return S
    frames = [float(f) for f in range(1, F + 2)]
    meta = dict(kind='cycle', speed=v, dir=[0.0, 1.0], cycle=N)
    return dict(frames=frames, specs=(specA, specB), cyclic=True, meta=meta)


def pair_carry_wounded(rcA, rcB, var, seed):
    """Fireman's carry.  B (casualty) lies ACROSS both of A's shoulders, belly down: his hips on A's right
    shoulder, his torso across the back of A's neck, head and left arm hanging down A's left side, legs hanging down
    A's right front.  A's right arm goes round B's right thigh and his right hand grips B's right wrist in front of
    his chest; A's left hand carries his own rifle low.  A walks heavily (short steps, deep lean, wide base).
    B rests ON A: each frame B is pushed off A's body capsules (motion_core.capsules / penetration) so they touch
    without interpenetrating; B's free limbs hang by gravity (world-down targets) and swing late on each step."""
    ml = _gait_mod()
    r = _r(seed, 'carry', var)
    N = round(r.uniform(28, 32))
    v = r.uniform(0.85, 1.05)
    G = ml.Gait(rcA, N, v, duty=0.64, lift=0.06, seed=seed + 9, cycles=2, width=0.15, toe_out=9, heel=-10,
                toeoff=26, peak=0.45, pull=0.0, y0=0.0, knee_out=0.25)
    F = G.F
    A0 = sp(arm_frame='chest', w=W(low=1.0))
    A0['carry'] = 1.0; A0['ik'] = dict(L=1.0, R=0.0)
    A0['wpn'] = dict(off=[0.02, 0.02, -0.06], rot=[-30, 0, -10])
    hB = rcB.rig.head(P_ + 'Hips')
    Bb = sp(frame='body', arm_frame='root')
    Bb['carry'] = 0.0; Bb['w'] = W(sling=1.0); Bb['ik'] = dict(L=0.0, R=0.0)
    Bb['gnd'] = dict(clamp=0.0, contact=0.0, flat=0.0)
    Bb['relax'] = dict(L=1.3, R=1.3)
    for k in ('L', 'R'):
        Bb['legs'][k]['plant'] = 0.0
    capb = (('Spine1', 'Spine2'), ('Spine2', 'Neck'), ('Neck', 'Head'), ('Head', None), ('LeftShoulder', 'LeftArm'),
            ('RightShoulder', 'RightArm'), ('LeftArm', 'LeftForeArm'))
    tb = [rcB.pb_names.index(P_ + n) for n in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head') if P_ + n in rcB.pb_names]
    torsoB = np.isin(rcB.pidx, tb)
    ta = [rcA.pb_names.index(P_ + n) for n in ('Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder',
                                                 'LeftArm', 'RightArm') if P_ + n in rcA.pb_names]
    restA = np.isin(rcA.pidx, ta)

    def specA(f):
        S = copy.deepcopy(A0)
        S['legs'] = G.legs(f)
        S['root']['pos'] = [0.035 * G.c(f, 'L', G.duty / 2), 0.02, -0.12 + 0.02 * G.c2(f)]
        S['spine'] = ml._spine_osc(G, f, (30, 12, 6, 2, -6, -12), pel_yaw=5, pel_roll=4, chest_yaw=3, bob_pitch=1.5,
                                   look=(0, 0), lag_chest=2, lag_head=3)
        S['spine']['Neck'][2] += -6                     # head turned a little left, out from under the load
        S['clav']['R'] = [2, 12]
        S['clav']['L'] = [2, 8]
        return S

    def chestA(f):
        PA, _x = mc.solve(rcA, specA(f))
        Rc = PA[P_ + 'Spine2'].to_3x3() @ rcA.rig.rrot(P_ + 'Spine2').inverted()
        return PA, Rc

    def grip(PA, Rc, f):
        """Where A's right hand holds B's right wrist: in front of A's right chest."""
        shR = PA[P_ + 'RightArm'].translation
        return shR + Rc @ Vector((0.10, -0.24, -0.16 + 0.01 * G.c2(f - 2)))

    _cache = {}

    def specB(f):
        if f in _cache:
            return copy.deepcopy(_cache[f])
        S = copy.deepcopy(Bb)
        PA, Rc = chestA(f)
        shR = PA[P_ + 'RightArm'].translation
        sw = G.c(f - 4, 'L')                     # dead weight lags A's steps
        bob = G.c2(f - 3)
        up = (Rc @ Vector((1.0, 0.30, -0.12))).normalized()           # toward his head: across, behind A's neck
        fw = (Rc @ Vector((0.0, 0.25, -1.0))).normalized()            # his belly: down onto A's shoulders
        Rb = mc.pp.rot_map(Vector((0, 0, 1)), Vector((0, -1, 0)), up, fw)
        Rb = mc.Rx(0) @ Rb
        e = Rb.to_euler('XYZ')
        # body_rot(pitch, roll, yaw) = Rz(yaw) Ry(-roll) Rx(pitch) == Euler XYZ (x=pitch, y=-roll, z=yaw)
        S['root']['rot'] = [math.degrees(e.x), -math.degrees(e.y), math.degrees(e.z)]
        hip = shR + Rc @ Vector((0.04, 0.22, 0.10))
        S['root']['pos'] = list((hip - hB) / rcB.k)
        # torso drapes over A's left shoulder: belly-side curl (he is face down), head hanging
        S['spine'].update(Hips=[0, 0, 0], Spine=[8, 0, 2 * sw], Spine1=[20, 0, 3 * sw], Spine2=[24, 3 * sw, 3 * sw],
                          Neck=[22 + 4 * bob, 4 * sw, 6 * sw], Head=[14 + 4 * bob, 4 * sw, 8 * sw])
        # legs hang down A's right front, knees toward A, shins hanging; the right (front) thigh is in A's arm
        for side, sx, dy in (('L', 1, 0.0), ('R', -1, -0.10)):
            d = Rc @ Vector((-0.14 + sx * 0.04, -0.30 + dy + 0.02 * sw, -0.62))
            leg_world(rcB, S, side, (d.x, d.y, d.z), Rc @ Vector((0.0, 1.0, -0.2)), foot=[sx * 8, 40, 0])
        # rest B on A: push along A's chest-up axis until no penetration of A's shoulders / neck / head
        PB, _x = mc.solve(rcB, S)
        XB = rcB.body_points(PB)[torsoB]                # his trunk rests on A (the legs hang through A's arm)
        XA = rcA.body_points(PA)[restA]
        upA = (Rc @ Vector((0.0, 0.75, 0.66))).normalized()           # off A's upper back (back-normal + up)
        d = mc.rest_on(XB, XA, upA)
        d = 0.0 if d is None else max(-0.12, min(0.35, d))
        push = upA * d
        if _DEBUG and f in (1.0, 10.0):
            XAall = rcA.body_points(PA)
            per = []
            for n in ('Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm'):
                sel = rcA.pidx == rcA.pb_names.index(P_ + n)
                dd = mc.rest_on(XB, XAall[sel], upA)
                per.append((n, None if dd is None else round(dd, 3)))
            print('carry f', f, 'push', round(d, 3), per)
        S['root']['pos'] = list(Vector(S['root']['pos']) + push / rcB.k)
        PB, _x = mc.solve(rcB, S)
        # free arms hang by gravity from his (now placed) shoulders; the right wrist is in A's right hand
        down = Vector((0.0, 0.0, -1.0))
        for side, nm, sx in (('L', 'Left', 1), ('R', 'Right', -1)):
            sh = PB[P_ + f'{nm}Arm'].translation
            if side == 'R':
                tgt = grip(PA, Rc, f)
                S['arms'][side].update(tgt=list(tgt), tw=1.0, elbow=list(Rb.inverted() @ Vector((0.0, 1.0, -0.3))),
                                       fd=list(Rb.inverted() @ Vector((-0.6, 0.0, -0.8))),
                                       palm=list(Rb.inverted() @ Vector((0.0, 1.0, 0.0))))
                S['fist'][side] = 0.3
            else:
                tgt = sh + down * 0.56 * rcB.k + Vector((0.03 * sw, 0.05 + 0.05 * sw, 0.03 * bob))
                S['arms'][side].update(tgt=list(tgt), tw=1.0, elbow=list(Rb.inverted() @ Vector((0.3, 0.6, -0.2))),
                                       fd=list(Rb.inverted() @ down), palm=list(Rb.inverted() @ Vector((1.0, 0.0, 0.0))))
        _cache[f] = copy.deepcopy(S)
        return S

    def specA_full(f):
        S = specA(f)
        PA, Rc = chestA(f)
        g = grip(PA, Rc, f)
        # chest-frame directions: elbow out and down, fingers round the wrist, palm toward his chest
        S['arms']['R'].update(tgt=list(g + Rc @ Vector((0.0, 0.03, 0.03))), tw=1.0, elbow=[-1.0, 0.2, -0.6],
                              fd=[0.6, -0.3, -0.7], palm=[0.4, 0.8, 0.0])
        S['fist']['R'] = 0.85
        return S
    frames = [float(f) for f in range(1, F + 2)]
    return dict(frames=frames, specs=(specA_full, specB), cyclic=True,
                meta=dict(kind='cycle', speed=v, cycle=N, duty=G.duty, carry='fireman'))


PAIRS = dict(drag_wounded=pair_drag_wounded, carry_wounded=pair_carry_wounded)
