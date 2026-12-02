"""people_pose.py - rig controls, weapon handling, the pose library and CMU mocap retargeting for people.py.

README
  Everything here works on the ARMATURE alone (rig data is stored as JSON in arm.data['pe_rig']), so it works the
  same for hero, mid and crowd soldiers and survives a save / reload of the .blend.

  Controls (created once at build time in ONE edit-mode session; never again afterwards):
    ctl_weapon   child of Spine2, rest = the port-arms frame.  ANIMATORS MOVE THIS (port / aim / drop placement).
    ctl_sling    child of Spine2, rest = the slung-carry frame.
    ctl_carry    unparented, follows ctl_sling (constraint 'pe_sling', influence 1) and ctl_weapon (constraint
                 'pe_hold', influence = 'how much in the hands', keyable).  The weapon object is bone-parented to it
                 with a parent-inverse taken from the REST matrix, so its placement never depends on the current pose.
    ctl_grip.R/L children of ctl_carry: where each HAND BONE must be (head = wrist, orientation = hand) so that the
                 palm closes on the grip; computed from per-weapon grip specs (people_weapons.HANDS).
    ctl_hand.R/L unparented IK targets: copy ctl_grip.* ('pe_gw') or, for the left hand, the extra's grip
                 ctl_xgrip.L ('pe_gx', e.g. the engineer's bangalore).
    ctl_extra    carrier of the extra item (bangalore / ammo box): copies ctl_xs (stowed, 'pe_xstow') and ctl_xh
                 (in hand / on the shoulder, 'pe_xhand').
    Arm chains: IK 'pe_ik' on each ForeArm (chain 2, use_tail -> the wrist lands on ctl_hand.*) and Copy Rotation
    'pe_rot' on each Hand (hand orientation = ctl_hand.*).  All influences are keyable (set_hold(..., frame=)).

  Finger presets are solved per weapon grip at build time (each finger curls joint by joint until it touches a
  cylinder fitted to the grip; trigger finger laid along the guard; thumb wraps by search) and stored in the rig JSON.

  API
    set_hold(s, mode, frame=None)   'sling' | 'port' | 'aim' | 'drop' | 'none'   (keyable influences + finger presets)
    pose(s, name, frame=None, hold=None, aim=(yaw, pitch), vary=1.0, ground=True, ground_z=0.0)
         names: apose, stand, stand_hunched (round 2b), crouch, crouch_run, kneel_aim, prone, crawl, wade, wounded,
         dead, drag
         round 2 (the poses of the reference frames, LOOK.md R4 / R1 / R7): huddle, huddle_lean (on both knees behind
         cover, chest on the thighs, head down, rifle hugged upright), kneel_low, sit_hunched, prone_hug (flat, head
         turned, hands by the helmet), hands_knees, medic_kneel, dragged (pairs with drag), run_a / run_b / run_c
         (bent-double run stride phases), wade_high (rifle over the head), slumped (against an obstacle), dead_back,
         float (face down; not grounded: put the origin on the water surface).  LOW_POSES lists the poses that
         place() tilts to the ground.
         Round 2b: run_a / run_b / run_c / crouch_run are SAMPLED from the animated gait cycles (SAMPLED: motion_lib
         sprint_crouched / run_loaded at a contact, a flight and a passing phase, the man's own stride and a phase
         jitter from his seed), so stills match the animated crowd: bent double (hips-to-head lean over 40 degrees),
         rifle low.  They are not grounded by the lowest vertex (a flight phase is in the air); place() tilts them
         to the ground plane.  pose(..., sampled=False) or hold= gives the old hand-authored specs.
         Every pose is solved analytically in body space (two-bone limb solves with hinge-correct knees and elbows,
         planted feet, rounded spines), small seeded per-man variation, then grounded (lowest vertex of the body,
         clothes and kit on ground_z).  With frame= every bone and influence is keyframed (blend poses over time).
    ground(s, frame=None, z=0.0)    shift the Hips so the lowest body/cloth/kit vertex sits on z.
    place(s, name, xy, bearing=compass deg | rot_z=, ground_z=callable(x, y), hold=, aim=, vary=, z=)
         round 2: THE way to put a static man on real ground.  Low poses are solved flat and the whole figure is
         tilted to the fitted ground plane (every contact stays down); upright poses stay vertical with each foot
         planted on the slope (pose(slope=)); 'float' goes to z.  ground_plane(ground_z, x, y) is the plane fit.
    balance(s, ground_z=None) -> dict(com, contacts, margin, low, parts)   centre of mass (segment masses) against
         the support polygon of everything that touches the ground: margin < 0 = he would fall over.  The static
         poses are checked with it in blender/shots/s2_men_test.py --mode balance (flat and on a 5 degree slope).
    retarget(s, fbx, frames=None, start=1, in_place=False, step=1)  bake a CMU clip ($OMAHA_CACHE/cmu-mocap/...)
         onto the soldier: world-space rotation copy with per-bone rest alignment (+ a global facing fix), hips
         translation scaled by leg length; deterministic; returns (first, last) frame written.
    grip_error(s) -> {'R': m, 'R_deg': deg, ...}  wrist-to-target distance and hand-orientation error for every hand
         whose IK is active (regression: < 1 cm / < 2 deg; measured 0 for all 13 kinds x 3 LODs x 11 poses).
  Notes: when aiming, the support hand may slide back along the fore-end (17 cm; 34 cm for BAR / MG 42 / bazooka) to
    stay within reach - the ctl_grip.L bone carries that slide.  Engineers with a bangalore keep it in hand (carbine
    slung) in non-aiming poses unless hold= is given.  'drop' lays the weapon on ground_z beside the man.  The
    ammo-box loader carries the box in his right hand (FK) and hangs it at the left hip when both hands are on the
    rifle.  Poses are single key poses: blend between them by keyframing pose(..., frame=) at different frames.
"""
import bpy, math, json, random, zlib, os
import numpy as np
from mathutils import Vector, Matrix, Quaternion

import people_body as pb

P_ = pb.P
SIDES = (('L', 'Left', 1.0), ('R', 'Right', -1.0))
FINGERS = ('Index', 'Middle', 'Ring', 'Pinky')
CTL_BONES = ('ctl_weapon', 'ctl_sling', 'ctl_carry', 'ctl_grip.R', 'ctl_grip.L', 'ctl_hand.R', 'ctl_hand.L',
             'ctl_extra', 'ctl_xh', 'ctl_xs', 'ctl_xgrip.L')


def V3(x):
    return Vector((float(x[0]), float(x[1]), float(x[2])))


def M4(a):
    return Matrix([list(map(float, r)) for r in np.asarray(a).reshape(4, 4)])


def Rx(d):
    return Matrix.Rotation(math.radians(d), 3, 'X')


def Ry(d):
    return Matrix.Rotation(math.radians(d), 3, 'Y')


def Rz(d):
    return Matrix.Rotation(math.radians(d), 3, 'Z')


def body_rot(pitch=0.0, roll=0.0, yaw=0.0):
    """Body-space delta: pitch + = lean forward (toes down for feet); roll + = bend to the character's right;
    yaw + = turn to the character's left.  Character faces -Y, +X is his left, +Z up."""
    return Rz(yaw) @ Ry(-roll) @ Rx(pitch)


def rot_map(a0, b0, a1, b1):
    """3x3 rotation R with R a0 = a1 and R b0 ~ b1 (b orthogonalised against a)."""
    def fr(a, b):
        a = a.normalized()
        b = (b - a * a.dot(b))
        if b.length < 1e-8:
            b = a.orthogonal()
        b.normalize()
        return Matrix((a, b, a.cross(b))).transposed()
    return fr(a1, b1) @ fr(a0, b0).transposed()


def TR(t, R3):
    M = R3.to_4x4()
    M.translation = t
    return M


# ====================================================================================================== rig data
def rig_info(arm):
    d = arm.data.get('pe_rig')
    return json.loads(d) if d else {}


def _store(arm, info):
    arm.data['pe_rig'] = json.dumps(info)


class Rig:
    """Rest data of the armature (armature space) + a tiny analytic FK/IK solver."""

    def __init__(self, arm):
        self.arm = arm
        bl = arm.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in bl}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bl}
        self.len = {b.name: b.length for b in bl}
        order = []

        def walk(b):
            order.append(b.name)
            for c in b.children:
                walk(c)
        for b in bl:
            if b.parent is None:
                walk(b)
        self.order = order
        self.k = self.head(P_ + 'Head').z / 1.473          # body scale vs the nominal 1.74 m man
        self.info = rig_info(arm)

    def head(self, n):
        return self.rest[n].translation.copy()

    def rrot(self, n):
        return self.rest[n].to_3x3()

    def inherit(self, P, n):
        p = self.parent[n]
        if p is None:
            return self.rest[n].copy()
        return P[p] @ self.rest[p].inverted() @ self.rest[n]

    def set_delta(self, P, n, D):
        X = self.inherit(P, n)
        P[n] = TR(X.translation, D @ X.to_3x3())

    def set_abs(self, P, n, R3):
        X = self.inherit(P, n)
        P[n] = TR(X.translation, R3)

    def fill(self, P, names=None):
        for n in self.order:
            if n not in P and (names is None or n in names):
                if self.parent[n] is None or self.parent[n] in P:
                    P[n] = self.inherit(P, n)

    # -------------------------------------------------------------- limbs
    def two_bone(self, P, upper, lower, end, target, pole):
        A = self.inherit(P, upper).translation
        hu, hl, he = self.head(upper), self.head(lower), self.head(end)
        l1, l2 = (hl - hu).length, (he - hl).length
        d = V3(target) - A
        dist = max(abs(l1 - l2) + 1e-3, min(d.length, (l1 + l2) * 0.9995))
        e = d.normalized()
        p = V3(pole)
        p = p - e * e.dot(p)
        if p.length < 1e-6:
            p = e.orthogonal()
        p.normalize()
        ca = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
        sa = math.sqrt(1 - ca * ca)
        B = A + e * (l1 * ca) + p * (l1 * sa)
        C = A + e * dist
        u = (B - A).normalized()
        v = (C - B).normalized()
        u0 = (hl - hu).normalized()
        v0 = (he - hl).normalized()
        h0 = u0.cross(v0)
        if h0.length < 0.05:                      # straight limb at rest: use the lower bone's X axis
            h0 = -self.rrot(lower).col[0] if 'Leg' in lower else self.rrot(lower).col[0]
        h0.normalize()
        h = u.cross(v)
        if h.length < 1e-4:
            h = p.cross(e)
        h.normalize()
        P[upper] = TR(A, rot_map(u0, h0, u, h) @ self.rrot(upper))
        P[lower] = TR(B, rot_map(v0, h0, v, h) @ self.rrot(lower))
        return C

    def palm_rest(self, side):
        """Hand-bone-local (finger direction, palm normal): fingers curl about local +X, so the palm faces the
        Middle1 bone's +Z."""
        Rh = self.rrot(P_ + f'{side}Hand')
        n = self.rrot(P_ + f'{side}HandMiddle1').col[2]
        y = Rh.col[1]
        n = (n - y * y.dot(n)).normalized()
        return y, n

    def hand_rot(self, side, fdir, palm):
        y0, n0 = self.palm_rest(side)
        return rot_map(y0, n0, V3(fdir), V3(palm)) @ self.rrot(P_ + f'{side}Hand')


def apply(arm, P, rig, frame=None, names=None):
    """Write armature-space posed matrices P into the pose bones' basis (parents first)."""
    pbs = arm.pose.bones
    for n in rig.order:
        if n not in P or (names is not None and n not in names) or n.startswith('_'):
            continue
        p = rig.parent[n]
        X = rig.rest[n] if p is None else (P[p] if p in P else rig.rest[p]) @ rig.rest[p].inverted() @ rig.rest[n]
        B = X.inverted() @ P[n]
        pbn = pbs[n]
        pbn.rotation_mode = 'QUATERNION'
        loc, q, _ = B.decompose()
        pbn.rotation_quaternion = q
        pbn.location = loc if (p is None or n.startswith('ctl_')) else Vector((0, 0, 0))
        pbn.scale = (1, 1, 1)
        if frame is not None:
            pbn.keyframe_insert('rotation_quaternion', frame=frame)
            pbn.keyframe_insert('location', frame=frame)


# ====================================================================================================== controls
def _edit(arm, fn):
    """Run fn(edit_bones) in edit mode on arm (the only place bpy.ops is used; called once per armature)."""
    vl = bpy.context.view_layer
    prev = vl.objects.active
    hide = arm.hide_get(), arm.hide_viewport
    arm.hide_set(False); arm.hide_viewport = False
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    vl.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    try:
        fn(arm.data.edit_bones)
    finally:
        bpy.ops.object.mode_set(mode='OBJECT')
        vl.objects.active = prev
        arm.hide_set(hide[0]); arm.hide_viewport = hide[1]


def _mk(eb, name, M, parent=None, length=0.08):
    e = eb.get(name) or eb.new(name)
    e.head = (0, 0, 0); e.tail = (0, length, 0)
    e.matrix = M
    e.parent = eb[parent] if parent else None
    e.use_deform = False
    e.use_connect = False
    return e


def grip_hand_matrix(rig, side, Mw, spec):
    """Armature-space matrix the HAND bone must have so its palm closes on a grip.
    spec: dict(p=point, a=axis, n=palm normal (palm -> grip axis), r=grip radius, f=optional finger dir) in the
    space of Mw (weapon / item space)."""
    R = Mw.to_3x3()
    p = Mw @ V3(spec['p'])
    a = (R @ V3(spec['a'])).normalized()
    n = (R @ V3(spec['n'])).normalized()
    n = (n - a * a.dot(n)).normalized()
    f = n.cross(a) if 'f' not in spec else (R @ V3(spec['f']))
    f = (f - n * n.dot(f)).normalized()
    Rh = rig.hand_rot(side, f, n)
    # palm centre ~55 % of the hand bone from the wrist; palm skin ~1.4 cm from the bone axis
    hl = rig.len[P_ + f'{side}Hand']
    r = spec.get('r', 0.018)
    head = p - f * (0.55 * hl) - n * (0.014 + r)
    return TR(head, Rh), (p, a, r)


def _finger_solve(rig, side, H, grip, trigger=False):
    """Curl each finger of a hand placed at armature-space matrix H until it touches the grip cylinder.
    Returns {bone: (w, x, y, z)} local rotations."""
    p, a, r = V3(grip[0]), V3(grip[1]).normalized(), grip[2]
    hand = P_ + f'{side}Hand'

    def dist(q):
        d = q - p
        return (d - a * d.dot(a)).length

    out = {}
    for fi, F in enumerate(FINGERS + ('Thumb',)):
        names = [P_ + f'{side}Hand{F}{i}' for i in (1, 2, 3)]
        L = []
        prev = hand
        for n in names:
            L.append(rig.rest[prev].inverted() @ rig.rest[n])
            prev = n
        lens = [rig.len[n] for n in names]
        rad = [0.0085, 0.0078, 0.0070] if F != 'Thumb' else [0.0105, 0.0095, 0.0085]

        def pts(t, R1=None):
            M = H
            out_pts = []
            for j in range(3):
                Rj = Rx(t[j]).to_4x4() if (j > 0 or R1 is None) else R1
                M = M @ L[j] @ Rj
                for s in (0.5, 1.0):
                    out_pts.append((M @ Vector((0, lens[j] * s, 0)), j))
            return out_pts

        def pen(t, R1=None, from_j=0):
            worst = 1.0
            for q, j in pts(t, R1):
                if j >= from_j:
                    worst = min(worst, dist(q) - r - rad[j])
            return worst

        if F != 'Thumb':
            if trigger and F == 'Index':
                t = [12.0, 14.0, 8.0]
            else:
                t = [0.0, 0.0, 0.0]
                lim = (92.0, 105.0, 80.0)
                for j in range(3):
                    while t[j] < lim[j] and pen(t, None, j) > 0.0:
                        t[j] += 2.0
                    if pen(t, None, j) <= 0.0 and t[j] > 0:
                        t[j] -= 1.0
            for j, n in enumerate(names):
                out[n] = tuple(Quaternion((1, 0, 0), math.radians(t[j])))
        else:
            best = None
            for rx in range(-40, 45, 10):
                for rz in range(-50, 55, 10):
                    R1 = (Rx(rx) @ Rz(rz)).to_4x4()
                    t = [0.0, 0.0, 0.0]
                    for j in (1, 2):
                        while t[j] < 70 and pen(t, R1, j) > 0.0:
                            t[j] += 5.0
                    pp = pts(t, R1)
                    gap = sum(max(0.0, dist(q) - r - rad[j]) for q, j in pp)
                    inside = sum(max(0.0, -(dist(q) - r - rad[j])) for q, j in pp)
                    score = gap + 6 * inside + 0.0004 * (abs(rx) + abs(rz))
                    if best is None or score < best[0]:
                        best = (score, R1, t)
            _, R1, t = best
            out[names[0]] = tuple(R1.to_quaternion())
            for j in (1, 2):
                out[names[j]] = tuple(Quaternion((1, 0, 0), math.radians(t[j])))
    return out


def relaxed_fingers(side, curl=1.0, rng=None):
    rng = rng or random.Random(0)
    out = {}
    base = {'Index': (10, 14, 8), 'Middle': (14, 18, 10), 'Ring': (18, 20, 12), 'Pinky': (22, 22, 14)}
    for F, ang in base.items():
        for i, a in enumerate(ang):
            out[P_ + f'{side}Hand{F}{i + 1}'] = tuple(Quaternion((1, 0, 0), math.radians(a * curl + rng.uniform(-3, 3))))
    out[P_ + f'{side}HandThumb1'] = (1, 0, 0, 0)
    out[P_ + f'{side}HandThumb2'] = tuple(Quaternion((1, 0, 0), math.radians(8 * curl)))
    out[P_ + f'{side}HandThumb3'] = tuple(Quaternion((1, 0, 0), math.radians(10 * curl)))
    return out


def fist(side, curl=1.0):
    out = {}
    for F in FINGERS:
        for i, a in enumerate((80, 95, 60)):
            out[P_ + f'{side}Hand{F}{i + 1}'] = tuple(Quaternion((1, 0, 0), math.radians(a * curl)))
    out[P_ + f'{side}HandThumb2'] = tuple(Quaternion((1, 0, 0), math.radians(30 * curl)))
    out[P_ + f'{side}HandThumb3'] = tuple(Quaternion((1, 0, 0), math.radians(40 * curl)))
    return out


def setup_controls(s, frames, hands, extra=None):
    """Create the control bones once (one edit session) and the constraints.
    frames: dict(port=Matrix, sling=Matrix) armature-space weapon frames (or None without a weapon);
    hands: {'R': spec, 'L': spec} grip specs in weapon space;  extra: dict(kind, hand=(parent bone, Matrix),
    stow=(parent bone, Matrix), grip=spec or None, obj=Object)."""
    arm = s['armature']
    rig = Rig(arm)
    info = {'weapon': None, 'extra': None, 'fingers': {}, 'eye_r': list(s.get('eye_r', (0, 0, 0))),
            'eye_l': list(s.get('eye_l', (0, 0, 0)))}
    specs = []
    grips = {}
    w = s.get('weapon')
    if frames is not None and w is not None:
        Mp, Ms = frames['port'], frames['sling']
        specs += [('ctl_weapon', Mp, P_ + 'Spine2'), ('ctl_sling', Ms, P_ + 'Spine2'), ('ctl_carry', Mp, None)]
        for k, side in (('R', 'Right'), ('L', 'Left')):
            sp = hands.get(k)
            if sp:
                G, g = grip_hand_matrix(rig, side, Mp, sp)
                specs.append((f'ctl_grip.{k}', G, 'ctl_carry'))
                specs.append((f'ctl_hand.{k}', G, None))
                grips[k] = (G, g, sp)
        info['weapon'] = w['kind']
    if extra is not None:
        hb, Mh = extra['hand']
        sb, Mst = extra['stow']
        specs += [('ctl_xh', Mh, hb), ('ctl_xs', Mst, sb), ('ctl_extra', Mst, None)]
        if extra.get('grip'):
            side = 'Left'
            G, g = grip_hand_matrix(rig, side, Mh, extra['grip'])
            # in rest space ctl_extra sits at the stow frame: express the grip relative to it
            Gx = Mst @ Mh.inverted() @ G
            specs.append(('ctl_xgrip.L', Gx, 'ctl_extra'))
            if 'ctl_hand.L' not in [x[0] for x in specs]:
                specs.append(('ctl_hand.L', G, None))
            grips['XL'] = (G, g, extra['grip'])
        info['extra'] = extra['kind']

    def build(eb):
        for n, M, par in specs:
            _mk(eb, n, M, par)
    if specs:
        _edit(arm, build)
    rig = Rig(arm)
    # fingers per grip (solved in rest space; the hand-to-grip relation is rigid once the IK holds)
    for key, (G, g, sp) in grips.items():
        side = 'Right' if key == 'R' else 'Left'
        info['fingers'][key] = {k: list(v) for k, v in
                                _finger_solve(rig, side, G, g, trigger=(key == 'R' and sp.get('trigger', True))).items()}
    _store(arm, info)
    add_constraints(arm)
    # parent the carried objects with a REST-based parent inverse: placement never depends on the current pose
    if w is not None and frames is not None:
        _bone_parent(w['obj'], arm, 'ctl_carry', frames['port'])
    if extra is not None:
        _bone_parent(extra['obj'], arm, 'ctl_extra', extra['stow'][1])
    return info


def _bone_parent(ob, arm, bone, M_obj):
    """Parent ob to a bone so that at the bone's REST pose the object sits at armature-space M_obj."""
    b = arm.data.bones[bone]
    ob.parent = arm
    ob.parent_type = 'BONE'
    ob.parent_bone = bone
    T = Matrix.Translation((0, b.length, 0))
    ob.matrix_parent_inverse = (b.matrix_local @ T).inverted()
    ob.matrix_basis = M_obj


def add_constraints(arm):
    """(Re)create the hold constraints on an armature object that has the control bones (pose level only)."""
    pbs = arm.pose.bones
    names = set(arm.data.bones.keys())

    def con(pbn, kind, name, sub, infl=1.0):
        c = pbn.constraints.get(name)
        if c is None:
            c = pbn.constraints.new(kind)
            c.name = name
        c.target = arm
        c.subtarget = sub
        c.influence = infl
        return c
    if 'ctl_carry' in names:
        con(pbs['ctl_carry'], 'COPY_TRANSFORMS', 'pe_sling', 'ctl_sling', 1.0)
        con(pbs['ctl_carry'], 'COPY_TRANSFORMS', 'pe_hold', 'ctl_weapon', 0.0)
    if 'ctl_extra' in names:
        con(pbs['ctl_extra'], 'COPY_TRANSFORMS', 'pe_xstow', 'ctl_xs', 1.0)
        con(pbs['ctl_extra'], 'COPY_TRANSFORMS', 'pe_xhand', 'ctl_xh', 0.0)
    for k, side in (('R', 'Right'), ('L', 'Left')):
        hn = f'ctl_hand.{k}'
        if hn not in names:
            continue
        if f'ctl_grip.{k}' in names:
            con(pbs[hn], 'COPY_TRANSFORMS', 'pe_gw', f'ctl_grip.{k}', 1.0)
        if k == 'L' and 'ctl_xgrip.L' in names:
            con(pbs[hn], 'COPY_TRANSFORMS', 'pe_gx', 'ctl_xgrip.L', 0.0)
        fa = pbs[P_ + f'{side}ForeArm']
        c = con(fa, 'IK', 'pe_ik', hn, 0.0)
        c.chain_count = 2
        c.use_tail = True
        c.use_stretch = False
        h = pbs[P_ + f'{side}Hand']
        c = con(h, 'COPY_ROTATION', 'pe_rot', hn, 0.0)
        c.mix_mode = 'REPLACE'


# ====================================================================================================== holds
HOLD_MODES = ('sling', 'port', 'aim', 'drop', 'none')


def _influences(arm, mode):
    info = rig_info(arm)
    ex = info.get('extra')
    w = info.get('weapon')
    out = {}
    hold = 1.0 if mode in ('port', 'aim', 'drop') else 0.0
    ik = 1.0 if mode in ('port', 'aim') else 0.0
    if not w:
        hold = ik = 0.0
    out['pose.bones["ctl_carry"].constraints["pe_hold"].influence'] = hold
    # the extra is in hand while the weapon is not
    xin = 1.0 if (ex and ik == 0.0 and mode != 'drop') else 0.0
    out['pose.bones["ctl_extra"].constraints["pe_xhand"].influence'] = xin
    xl = 1.0 if (ex == 'bangalore' and xin) else 0.0
    out['pose.bones["ctl_hand.L"].constraints["pe_gx"].influence'] = xl
    for k, side in (('R', 'Right'), ('L', 'Left')):
        v = ik if f'ctl_grip.{k}' in arm.data.bones else 0.0
        if k == 'L':
            v = max(v, xl)
        out[f'pose.bones["{P_}{side}ForeArm"].constraints["pe_ik"].influence'] = v
        out[f'pose.bones["{P_}{side}Hand"].constraints["pe_rot"].influence'] = v
    return out


def set_hold(s, mode='sling', frame=None, fingers=True):
    """Switch (and keyframe) the carry mode.  'none' detaches the weapon object (not keyable)."""
    arm = s['armature']
    assert mode in HOLD_MODES, mode
    info = rig_info(arm)
    w = s.get('weapon')
    if mode == 'none':
        if w:
            mw = w['obj'].matrix_world.copy()
            w['obj'].parent = None
            w['obj'].matrix_world = mw
        mode = 'drop'
    for path, v in _influences(arm, mode).items():
        try:
            obj = arm.path_resolve(path.rsplit('.', 1)[0])
        except ValueError:
            continue
        setattr(obj, 'influence', v)
        if frame is not None:
            obj.keyframe_insert('influence', frame=frame)
    s['hold'] = mode
    arm['pe_hold'] = mode
    if fingers:
        _set_fingers(s, mode, frame)


def _set_fingers(s, mode, frame=None):
    arm = s['armature']
    info = rig_info(arm)
    F = info.get('fingers', {})
    r = random.Random(zlib.crc32(f"{arm.get('pe_seed', 0)}:{mode}".encode()))
    sets = {}
    for k, side in (('R', 'Right'), ('L', 'Left')):
        sets.update(relaxed_fingers(side, 1.0, r))
    if mode in ('port', 'aim'):
        for k in ('R', 'L'):
            sets.update({n: tuple(q) for n, q in F.get(k, {}).items()})
    else:
        if F.get('XL') and info.get('extra') == 'bangalore':
            sets.update({n: tuple(q) for n, q in F['XL'].items()})
        if info.get('extra') == 'ammo_box':
            sets.update(fist('Right', 0.9))
    for n, q in sets.items():
        pbn = arm.pose.bones.get(n)
        if pbn is None:
            continue
        pbn.rotation_mode = 'QUATERNION'
        pbn.rotation_quaternion = q
        if frame is not None:
            pbn.keyframe_insert('rotation_quaternion', frame=frame)


def grip_error(s):
    """For each hand whose IK is active: distance (m) from the evaluated hand bone (wrist) to its target, and the
    angle (deg) between the hand and target orientations.  Regression check: < 0.01 m / < 2 deg after any pose with
    the weapon (or the bangalore) in the hands.  Hands not on anything are not listed."""
    arm = s['armature']
    bpy.context.view_layer.update()
    out = {}
    for k, side in (('R', 'Right'), ('L', 'Left')):
        t = arm.pose.bones.get(f'ctl_hand.{k}')
        fa = arm.pose.bones[P_ + f'{side}ForeArm']
        c = fa.constraints.get('pe_ik')
        if t is None or c is None or c.influence < 0.5:
            continue
        hb = arm.pose.bones[P_ + f'{side}Hand']
        out[k] = round((hb.matrix.translation - t.matrix.translation).length, 4)
        q = hb.matrix.to_quaternion().rotation_difference(t.matrix.to_quaternion())
        out[k + '_deg'] = round(math.degrees(q.angle), 2)
    return out


# ====================================================================================================== pose library
# Body-space specs for a nominal 1.74 m man (scaled by the rig).  Offsets in metres.  Conventions: character faces
# -Y, +X = his left.  'ankle' = offset of the ankle joint from its rest position (ground frame unless the pose sets
# frame='body'); 'knee' = pole direction; 'foot' = (yaw, pitch, roll) absolute: pitch + = heel up / toes down.
# Arms (free): 'wrist' = offset from the posed shoulder joint, 'elbow' = pole, 'hand' = (finger dir, palm normal).
# Weapon placement: 'weapon' = 'port' | 'aim' | 'high' | 'low' | 'drop' | 'cradle'.
POSES = {
    'stand': dict(
        root=dict(pos=(0, 0.005, -0.008)),
        spine=[('Hips', 1, 0, 0), ('Spine', 2, 0, 0), ('Spine1', 1, 0, 0), ('Spine2', -2, 0, 0), ('Neck', 4, 0, 0),
               ('Head', -2, 0, 0)],
        legs=dict(L=dict(ankle=(0.01, -0.04, 0), knee=(0.1, -1, 0), foot=(7, 0, 0)),
                  R=dict(ankle=(-0.01, 0.03, 0), knee=(-0.1, -1, 0), foot=(-9, 0, 0))),
        arms=dict(L=dict(wrist=(0.085, -0.06, -0.50), elbow=(0.2, 0.6, 0), hand=((0.05, -0.15, -1), (-1, 0.15, 0.0))),
                  R=dict(wrist=(-0.085, -0.06, -0.50), elbow=(-0.2, 0.6, 0), hand=((-0.05, -0.15, -1), (1, 0.15, 0.0)))),
        clav=dict(L=(0, -3), R=(0, -3)),
        weapon='sling', hold='sling'),
    'crouch': dict(
        root=dict(pos=(0, 0.10, -0.30)),
        spine=[('Hips', 20, 0, 4), ('Spine', 13, 0, 0), ('Spine1', 9, 0, -3), ('Spine2', 5, 0, -2),
               ('Neck', -24, 0, 0), ('Head', -24, 0, 2)],
        legs=dict(L=dict(ankle=(0.0, -0.20, 0), knee=(0.12, -1, 0.1), foot=(8, 0, 0)),
                  R=dict(ankle=(0.01, 0.24, 0.035), knee=(-0.10, -1, -0.2), foot=(-9, 32, 0), toe=0)),
        arms=dict(L=dict(wrist=(0.0, -0.28, -0.40), elbow=(0.6, 0.3, -0.6), hand=((0, -0.6, -1), (-1, 0, 0))),
                  R=dict(wrist=(-0.03, -0.25, -0.42), elbow=(-0.6, 0.3, -0.6), hand=((0, -0.6, -1), (1, 0, 0)))),
        clav=dict(L=(6, 0), R=(6, 0)),
        weapon='port', hold='port'),
    # round 2b: a man standing in a packed craft or a file - hunched under his load, knees unlocked, head pulled in
    # between the shoulders, rifle at port (ref dday/barge.jpg: nobody stands at attention)
    'stand_hunched': dict(
        root=dict(pos=(0, 0.05, -0.10)),
        spine=[('Hips', 11, 0, 3), ('Spine', 9, 0, 0), ('Spine1', 7, 0, -2), ('Spine2', 5, 0, -1),
               ('Neck', -4, 0, 0), ('Head', -14, 0, 2)],
        legs=dict(L=dict(ankle=(0.02, -0.10, 0), knee=(0.12, -1, 0.1), foot=(8, 0, 0)),
                  R=dict(ankle=(-0.01, 0.12, 0.0), knee=(-0.10, -1, -0.1), foot=(-9, 0, 0))),
        arms=dict(L=dict(wrist=(0.0, -0.28, -0.40), elbow=(0.6, 0.3, -0.6), hand=((0, -0.6, -1), (-1, 0, 0))),
                  R=dict(wrist=(-0.03, -0.25, -0.42), elbow=(-0.6, 0.3, -0.6), hand=((0, -0.6, -1), (1, 0, 0)))),
        clav=dict(L=(10, 6), R=(10, 6)),
        weapon='port', hold='port'),
    # round 2: was 50 deg of lean over a 0.8 m split with the rear foot in the air (read as a man falling); now a
    # balanced low run caught with both feet near the ground, 36 deg of lean, head up
    'crouch_run': dict(
        root=dict(pos=(0, -0.02, -0.20)),
        spine=[('Hips', 17, 0, -6), ('Spine', 9, 0, 4), ('Spine1', 6, 0, 4), ('Spine2', 4, 0, 2),
               ('Neck', -16, 0, 0), ('Head', -16, 0, 0)],
        legs=dict(L=dict(ankle=(0.0, -0.33, 0.0), knee=(0.1, -1, 0.3), foot=(4, -6, 0)),
                  R=dict(ankle=(-0.03, 0.36, 0.05), knee=(-0.05, -1, -0.4), foot=(-4, 52, 0), toe=6)),
        arms=dict(L=dict(wrist=(-0.05, -0.30, -0.30), elbow=(0.6, 0.4, -0.6), hand=((0, -1, -0.3), (-1, 0, 0))),
                  R=dict(wrist=(0.02, 0.10, -0.40), elbow=(-0.4, 0.8, -0.4), hand=((0, 0.2, -1), (1, 0, 0)))),
        clav=dict(L=(8, 0), R=(4, 0)),
        weapon='low', hold='port'),
    'kneel_aim': dict(
        tilt=True,
        root=dict(pos=(0, 0.14, -0.46)),
        spine=[('Hips', 8, 0, -22), ('Spine', 8, 0, -8), ('Spine1', 6, 3, -6), ('Spine2', 4, 3, -4),
               ('Neck', 0, 0, 18), ('Head', 0, 0, 14)],
        legs=dict(L=dict(ankle=(0.10, -0.40, 0), knee=(0.35, -1, 0.3), foot=(2, 0, 0)),
                  R=dict(ankle=(-0.04, 0.40, 0.05), knee=(-0.2, -0.2, -1), foot=(-25, 68, 0), toe=-12,
                         kneel=dict(dir=(0.25, 0.5), shin=(0.25, 1.0)))),
        arms=None, clav=dict(L=(16, 2), R=(0, 12)),
        weapon='aim', hold='aim'),
    'prone': dict(
        frame='body',
        root=dict(pos=(0, 0, 0), rot=(84, 0, -24)), aim_yaw=24,
        spine=[('Hips', 0, 0, 0), ('Spine', -6, 0, -4), ('Spine1', -10, 2, -4), ('Spine2', -10, 2, -4),
               ('Neck', -34, 0, 6), ('Head', -26, -2, 4)],
        legs=dict(L=dict(ankle=(0.17, 0.04, 0.06), knee=(1, 0.1, 0), foot=(55, 75, 0), toe=75),
                  R=dict(ankle=(-0.12, 0.02, 0.04), knee=(-1, 0.1, 0), foot=(-55, 75, 0), toe=75)),
        arms=dict(L=dict(wrist=(-0.05, -0.30, 0.15), elbow=(1, 0, 0), hand=((0, -0.2, 1), (-1, 0, 0))),
                  R=dict(wrist=(0.05, -0.30, 0.15), elbow=(-1, 0, 0), hand=((0, -0.2, 1), (1, 0, 0)))),
        clav=dict(L=(18, 10), R=(10, 8)),
        weapon='aim', hold='aim'),
    'crawl': dict(
        frame='body',
        root=dict(pos=(0, 0, 0), rot=(88, -6, 0)),
        spine=[('Hips', 0, 0, 0), ('Spine', 0, 3, 4), ('Spine1', -4, 3, 3), ('Spine2', -6, 2, 2),
               ('Neck', -26, 0, 0), ('Head', -16, 0, 0)],
        legs=dict(L=dict(ankle=(0.34, -0.04, 0.30), knee=(1, 0.1, 0.2), foot=(70, 70, 0), toe=70),
                  R=dict(ankle=(-0.10, 0.02, 0.05), knee=(-1, 0.1, 0), foot=(-50, 78, 0), toe=78)),
        arms=dict(L=dict(wrist=(0.05, -0.16, 0.42), elbow=(1, 0.1, 0), hand=((0, -0.2, 1), (0, 1, 0))),
                  R=dict(wrist=(-0.10, -0.16, 0.30), elbow=(-1, 0.1, 0), hand=((0, -0.2, 1), (0, 1, 0)))),
        clav=dict(L=(16, 10), R=(10, 4)),
        weapon='cradle', hold='port'),
    'wade': dict(
        root=dict(pos=(0, 0.06, -0.05)),
        spine=[('Hips', 10, 0, -4), ('Spine', 6, 0, 2), ('Spine1', 4, 0, 2), ('Spine2', 0, 0, 0),
               ('Neck', -6, 0, 0), ('Head', -8, 0, 0)],
        legs=dict(L=dict(ankle=(0.02, -0.30, 0.10), knee=(0.1, -1, 0.2), foot=(6, -12, 0)),
                  R=dict(ankle=(-0.02, 0.30, 0.04), knee=(-0.1, -1, -0.2), foot=(-6, 25, 0), toe=10)),
        arms=dict(L=dict(wrist=(0.10, -0.32, 0.05), elbow=(0.8, 0.2, -0.5), hand=((0, -0.3, 1), (-1, 0, 0))),
                  R=dict(wrist=(-0.10, -0.32, 0.05), elbow=(-0.8, 0.2, -0.5), hand=((0, -0.3, 1), (1, 0, 0)))),
        clav=dict(L=(6, 12), R=(6, 12)),
        weapon='high', hold='port'),
    # round 2: he sat leaning back 24 deg on nothing; now 15 deg, propped on the right hand behind him
    'wounded': dict(
        tilt=True, seat=True,
        root=dict(pos=(0, 0.20, -0.70), rot=(-30, 20, 0)),
        spine=[('Hips', 0, 0, 0), ('Spine', 8, -4, 0), ('Spine1', 8, -4, 4), ('Spine2', 6, -4, 2),
               ('Neck', 20, -6, 8), ('Head', 12, -4, 6)],
        legs=dict(L=dict(ankle=(0.10, -0.86, 0.0), knee=(0.3, -0.2, 1), foot=(18, -20, -8)),
                  R=dict(ankle=(-0.04, -0.48, 0.0), knee=(-0.3, -0.3, 1), foot=(-12, 0, 0))),
        arms=dict(L=dict(wrist=(-0.16, -0.30, -0.38), elbow=(0.6, 0.2, -0.6), hand=((-0.6, -0.4, -0.6), (0, 0.2, -1))),
                  R=dict(wrist=(-0.07, 0.10, -0.44), elbow=(-0.5, 1, 0.3), hand=((-0.6, 0.8, 0), (0, 0, -1)),
                         ground=0.045)),
        clav=dict(L=(8, -4), R=(-6, 6)),
        weapon='drop', hold='drop', fingers=dict(L=0.6, R=0.15)),
    'dead': dict(
        frame='body',
        root=dict(pos=(0, 0, 0), rot=(90, 8, -10)),
        spine=[('Hips', 0, 0, 0), ('Spine', 0, -6, 6), ('Spine1', 2, -4, 4), ('Spine2', 2, -2, 2),
               ('Neck', 10, 18, 30), ('Head', 6, 14, 40)],
        legs=dict(L=dict(ankle=(0.30, -0.02, 0.18), knee=(1, 0.1, 0.1), foot=(70, 75, 0), toe=75),
                  R=dict(ankle=(-0.10, 0.02, 0.01), knee=(-0.3, 0.1, 0), foot=(-45, 80, 0), toe=80)),
        arms=dict(L=dict(wrist=(0.36, -0.20, 0.30), elbow=(1, 0.0, -0.2), hand=((0.5, -0.3, 1), (0, 1, 0))),
                  R=dict(wrist=(-0.06, -0.10, -0.50), elbow=(-0.7, 0.2, 0), hand=((0, 0.4, -1), (0, 1, 0)))),
        clav=dict(L=(0, 18), R=(-4, -4)),
        weapon='drop', hold='drop', fingers=dict(L=0.5, R=0.7)),
    'drag': dict(
        root=dict(pos=(0, 0.16, -0.26)),
        spine=[('Hips', 34, 0, 0), ('Spine', 12, 0, 0), ('Spine1', 8, 0, 0), ('Spine2', 4, 0, 0),
               ('Neck', -20, 0, 0), ('Head', -18, 0, 0)],
        legs=dict(L=dict(ankle=(0.04, 0.24, 0.02), knee=(0.2, -1, 0), foot=(8, 18, 0), toe=0),
                  R=dict(ankle=(-0.04, -0.18, 0), knee=(-0.2, -1, 0), foot=(-8, 0, 0))),
        arms=dict(L=dict(wrist=(-0.08, -0.48, -0.30), elbow=(0.7, 0.4, -0.4), hand=((0, -0.4, -1), (0, 1, 0))),
                  R=dict(wrist=(0.08, -0.48, -0.30), elbow=(-0.7, 0.4, -0.4), hand=((0, -0.4, -1), (0, 1, 0)))),
        clav=dict(L=(12, 0), R=(12, 0)),
        weapon='sling', hold='sling', fingers=dict(L=0.85, R=0.85)),
    # ------------------------------------------------------------------------------------------------ round 2
    # The poses the reference frames show (LOOK.md R4 / R1 / R7): men low behind steel, hunched, hugging the sand,
    # on hands and knees, working on a wounded man, dragging, running bent double, wading, dead.  'tilt' = the whole
    # figure follows the ground plane in place() (low poses: every contact stays on the sand); 'vary' scales the
    # seeded variation (contact-critical poses vary less); 'flat' False skips the lay-flat fit; 'float' = not
    # grounded at all (put the armature at the water surface).
    # huddled behind cover: on both knees, sitting on the heels, chest on the thighs, head down, rifle upright
    'huddle': dict(
        tilt=True, vary=0.6,
        root=dict(pos=(0, 0.07, -0.64)),
        spine=[('Hips', 30, 0, 0), ('Spine', 18, 0, 0), ('Spine1', 14, 0, 0), ('Spine2', 10, 0, 0),
               ('Neck', 4, 0, 0), ('Head', 4, 0, 0)],
        legs=dict(L=dict(ankle=(-0.05, 0.15, 0.035), knee=(0.30, -1, -0.25), foot=(6, 74, 0), toe=-12,
                         kneel=dict(dir=(0.34, -1.0), shin=(-0.26, 1.0))),
                  R=dict(ankle=(0.05, 0.15, 0.035), knee=(-0.30, -1, -0.25), foot=(-6, 74, 0), toe=-12,
                         kneel=dict(dir=(0.30, -1.0), shin=(-0.24, 1.0)))),
        arms=dict(L=dict(wrist=(-0.05, -0.20, -0.36), elbow=(0.7, 0.3, -0.5), hand=((0, -0.5, -1), (-1, 0, 0))),
                  R=dict(wrist=(0.05, -0.20, -0.36), elbow=(-0.7, 0.3, -0.5), hand=((0, -0.5, -1), (1, 0, 0)))),
        clav=dict(L=(10, 6), R=(10, 6)),
        weapon='upright', hold='port', upright=(0.04, -0.22, -0.20)),
    # the same, pressed sideways against the steel: leaning on the right shoulder, head tucked and turned
    'huddle_lean': dict(
        tilt=True, vary=0.6,
        root=dict(pos=(0, 0.02, -0.64), rot=(0, 9, 0)),
        spine=[('Hips', 26, 4, -6), ('Spine', 16, 4, -4), ('Spine1', 12, 4, 0), ('Spine2', 8, 2, 4),
               ('Neck', 10, -6, 18), ('Head', 6, -4, 16)],
        legs=dict(L=dict(ankle=(-0.03, 0.10, 0.035), knee=(0.40, -1, -0.25), foot=(10, 74, 0), toe=-12,
                         kneel=dict(dir=(0.48, -1.0), shin=(-0.30, 1.0))),
                  R=dict(ankle=(0.06, 0.12, 0.035), knee=(-0.22, -1, -0.25), foot=(-4, 74, 0), toe=-12,
                         kneel=dict(dir=(0.16, -1.0), shin=(-0.20, 1.0)))),
        arms=dict(L=dict(wrist=(-0.08, -0.22, -0.30), elbow=(0.7, 0.3, -0.5), hand=((0, -0.5, -1), (-1, 0, 0))),
                  R=dict(wrist=(0.03, -0.16, -0.40), elbow=(-0.7, 0.3, -0.5), hand=((0, -0.5, -1), (1, 0, 0)))),
        clav=dict(L=(12, 4), R=(4, 12)),
        weapon='upright', hold='port', upright=(0.06, -0.22, -0.20)),
    # one knee down, bent low, head up toward the enemy, rifle low in both hands (waiting to move)
    'kneel_low': dict(
        tilt=True, vary=0.7,
        root=dict(pos=(0, 0.12, -0.47)),
        spine=[('Hips', 24, 0, -8), ('Spine', 14, 0, -2), ('Spine1', 10, 0, 2), ('Spine2', 6, 0, 2),
               ('Neck', -20, 0, 4), ('Head', -18, 0, 4)],
        legs=dict(L=dict(ankle=(0.08, -0.36, 0), knee=(0.3, -1, 0.3), foot=(6, 0, 0)),
                  R=dict(ankle=(-0.04, 0.40, 0.05), knee=(-0.2, -0.2, -1), foot=(-20, 68, 0), toe=-12,
                         kneel=dict(dir=(0.25, 0.4), shin=(0.25, 1.0)))),
        arms=dict(L=dict(wrist=(-0.02, -0.30, -0.30), elbow=(0.6, 0.3, -0.6), hand=((0, -0.6, -1), (-1, 0, 0))),
                  R=dict(wrist=(-0.02, -0.22, -0.36), elbow=(-0.6, 0.3, -0.6), hand=((0, -0.6, -1), (1, 0, 0)))),
        clav=dict(L=(8, 2), R=(6, 2)),
        weapon='low', hold='port'),
    # sitting on the sand, knees drawn up, back rounded, head down, rifle upright between the knees
    'sit_hunched': dict(
        tilt=True, vary=0.6, seat=True,
        root=dict(pos=(0, 0.26, -0.84), rot=(-12, 0, 0)),
        spine=[('Hips', 0, 0, 0), ('Spine', 22, 0, 0), ('Spine1', 20, 0, 0), ('Spine2', 14, 0, 0),
               ('Neck', 12, 0, 0), ('Head', 10, 0, 0)],
        legs=dict(L=dict(ankle=(-0.02, -0.24, 0.0), knee=(0.25, -0.3, 1), foot=(10, 0, 0)),
                  R=dict(ankle=(0.03, -0.30, 0.0), knee=(-0.25, -0.3, 1), foot=(-12, 0, 0))),
        arms=dict(L=dict(wrist=(-0.04, -0.30, -0.16), elbow=(0.7, 0.2, -0.6), hand=((-0.3, -0.8, -0.4), (0, 0, -1))),
                  R=dict(wrist=(0.04, -0.30, -0.16), elbow=(-0.7, 0.2, -0.6), hand=((0.3, -0.8, -0.4), (0, 0, -1)))),
        clav=dict(L=(12, 4), R=(12, 4)),
        weapon='upright', hold='port', upright=(0.02, -0.33, -0.16)),
    # flat on the sand, head turned on its side, hands by the helmet, rifle dropped alongside
    'prone_hug': dict(
        frame='body', tilt=True, vary=0.7,
        root=dict(pos=(0, 0, 0), rot=(88, 0, 4)),
        spine=[('Hips', 0, 0, 0), ('Spine', -2, 0, 0), ('Spine1', -3, 0, 0), ('Spine2', -3, 0, 0),
               ('Neck', -4, 0, 34), ('Head', 2, 0, 38)],
        legs=dict(L=dict(ankle=(0.14, 0.03, 0.03), knee=(1, 0.1, 0), foot=(50, 78, 0), toe=78),
                  R=dict(ankle=(-0.10, 0.02, 0.10), knee=(-1, 0.1, 0), foot=(-40, 78, 0), toe=78)),
        arms=dict(L=dict(wrist=(0.20, -0.07, 0.26), elbow=(1, 0.05, -0.3), hand=((-0.4, 0, 1), (0, -1, 0))),
                  R=dict(wrist=(-0.16, -0.07, 0.30), elbow=(-1, 0.05, -0.3), hand=((0.4, 0, 1), (0, -1, 0)))),
        clav=dict(L=(4, 22), R=(4, 22)),
        weapon='drop', hold='drop', fingers=dict(L=0.35, R=0.35)),
    # on hands and knees (getting up, or crawling high), head up, rifle slung
    'hands_knees': dict(
        tilt=True, vary=0.4,
        root=dict(pos=(0, 0.10, -0.42), rot=(74, 0, 0)),
        spine=[('Hips', 0, 0, 0), ('Spine', 4, 0, 0), ('Spine1', 2, 0, 0), ('Spine2', -2, 0, 0),
               ('Neck', -26, 0, 0), ('Head', -26, 0, 0)],
        legs=dict(L=dict(ankle=(-0.03, 0.52, 0.03), knee=(0.15, -0.3, -1), foot=(4, 74, 0), toe=-10,
                         kneel=dict(dir=(0.2, 1.0), shin=(-0.05, 1.0), h=0.062)),
                  R=dict(ankle=(0.03, 0.38, 0.03), knee=(-0.15, -0.3, -1), foot=(-4, 74, 0), toe=-10,
                         kneel=dict(dir=(0.2, -1.0), shin=(-0.05, 1.0), h=0.062))),
        arms=dict(L=dict(wrist=(0.02, -0.10, -0.45), elbow=(0.5, 1, 0.2), hand=((0, -1, 0.22), (0, 0, -1)), ground=0.06),
                  R=dict(wrist=(-0.02, 0.02, -0.46), elbow=(-0.5, 1, 0.2), hand=((0, -1, 0.22), (0, 0, -1)), ground=0.06)),
        clav=dict(L=(4, 6), R=(4, 6)),
        weapon='sling', hold='sling', fingers=dict(L=0.0, R=0.0)),
    # kneeling over a wounded man (the aid man; any man helping): both knees down, bent forward, hands on him
    'medic_kneel': dict(
        tilt=True, vary=0.6,
        root=dict(pos=(0, 0.12, -0.50)),
        spine=[('Hips', 20, 0, 0), ('Spine', 15, 0, 0), ('Spine1', 10, 0, 0), ('Spine2', 6, 0, 0),
               ('Neck', 12, 0, 0), ('Head', 8, 0, 0)],
        legs=dict(L=dict(ankle=(-0.04, 0.44, 0.035), knee=(0.25, -0.5, -1), foot=(6, 74, 0), toe=-12,
                         kneel=dict(dir=(0.36, -1.0), shin=(-0.22, 1.0))),
                  R=dict(ankle=(0.04, 0.44, 0.035), knee=(-0.25, -0.5, -1), foot=(-6, 74, 0), toe=-12,
                         kneel=dict(dir=(0.30, -1.0), shin=(-0.20, 1.0)))),
        arms=dict(L=dict(wrist=(-0.07, -0.30, -0.38), elbow=(0.7, 0.4, -0.3), hand=((0, -0.7, -0.7), (0, 0.3, -1))),
                  R=dict(wrist=(0.05, -0.36, -0.33), elbow=(-0.7, 0.4, -0.3), hand=((0, -0.7, -0.7), (0, 0.3, -1)))),
        clav=dict(L=(10, 0), R=(10, 0)),
        weapon='sling', hold='sling', fingers=dict(L=0.3, R=0.3)),
    # the man being dragged by his collar / webbing: on his back, shoulders off the sand, legs and arms trailing
    'dragged': dict(
        vary=0.5, seat=True,
        root=dict(pos=(0, 0.10, -0.80), rot=(-58, 0, 0)),
        spine=[('Hips', 0, 0, 0), ('Spine', 6, 0, 0), ('Spine1', 6, 0, 0), ('Spine2', 4, 0, 0),
               ('Neck', 14, 0, 10), ('Head', 10, 6, 14)],
        legs=dict(L=dict(ankle=(0.06, -0.70, 0.0), knee=(0.3, -0.2, 1), foot=(22, -30, 0)),
                  R=dict(ankle=(-0.03, -0.66, 0.0), knee=(-0.4, -0.2, 1), foot=(-28, -30, 0))),
        arms=dict(L=dict(wrist=(0.14, -0.20, -0.36), elbow=(0.8, 0.5, 0), hand=((0, -0.9, -0.4), (0, 0, 1))),
                  R=dict(wrist=(-0.14, -0.16, -0.38), elbow=(-0.8, 0.5, 0), hand=((0, -0.9, -0.4), (0, 0, 1)))),
        clav=dict(L=(0, 14), R=(0, 14)),
        weapon='drop', hold='drop', fingers=dict(L=0.4, R=0.4)),
    # bent-double run, three stride phases (a: left foot down, right knee driving through; b: full stride, rear toe
    # leaving, front heel coming down; c: right foot down, left knee through)
    'run_a': dict(
        root=dict(pos=(0, -0.02, -0.18)),
        spine=[('Hips', 27, 0, 8), ('Spine', 11, 0, -4), ('Spine1', 8, 0, -4), ('Spine2', 5, 0, -4),
               ('Neck', -22, 0, 0), ('Head', -20, 0, 0)],
        legs=dict(L=dict(ankle=(0.0, 0.14, 0.0), knee=(0.1, -1, 0.2), foot=(4, 10, 0), toe=0),
                  R=dict(ankle=(-0.02, -0.02, 0.24), knee=(-0.05, -1, 0.1), foot=(-4, 46, 0), toe=34)),
        arms=dict(L=dict(wrist=(-0.05, -0.30, -0.24), elbow=(0.6, 0.4, -0.6), hand=((0, -1, -0.3), (-1, 0, 0))),
                  R=dict(wrist=(0.02, 0.14, -0.36), elbow=(-0.4, 0.8, -0.4), hand=((0, 0.2, -1), (1, 0, 0)))),
        clav=dict(L=(8, 0), R=(4, 0)),
        weapon='low', hold='port'),
    'run_b': dict(
        root=dict(pos=(0, 0.0, -0.17)),
        spine=[('Hips', 27, 0, -8), ('Spine', 11, 0, 4), ('Spine1', 8, 0, 4), ('Spine2', 5, 0, 4),
               ('Neck', -22, 0, 0), ('Head', -20, 0, 0)],
        legs=dict(L=dict(ankle=(0.0, 0.46, 0.10), knee=(0.05, -1, -0.5), foot=(4, 62, 0), toe=10),
                  R=dict(ankle=(-0.02, -0.40, 0.03), knee=(-0.1, -1, 0.3), foot=(-4, -14, 0))),
        arms=dict(L=dict(wrist=(-0.05, -0.30, -0.24), elbow=(0.6, 0.4, -0.6), hand=((0, -1, -0.3), (-1, 0, 0))),
                  R=dict(wrist=(0.02, 0.14, -0.36), elbow=(-0.4, 0.8, -0.4), hand=((0, 0.2, -1), (1, 0, 0)))),
        clav=dict(L=(6, 0), R=(6, 0)),
        weapon='low', hold='port'),
    'run_c': dict(
        root=dict(pos=(0, -0.02, -0.18)),
        spine=[('Hips', 27, 0, -8), ('Spine', 11, 0, 4), ('Spine1', 8, 0, 4), ('Spine2', 5, 0, 4),
               ('Neck', -22, 0, 0), ('Head', -20, 0, 0)],
        legs=dict(L=dict(ankle=(0.02, -0.02, 0.24), knee=(0.05, -1, 0.1), foot=(4, 46, 0), toe=34),
                  R=dict(ankle=(0.0, 0.14, 0.0), knee=(-0.1, -1, 0.2), foot=(-4, 10, 0), toe=0)),
        arms=dict(L=dict(wrist=(-0.05, -0.30, -0.24), elbow=(0.6, 0.4, -0.6), hand=((0, -1, -0.3), (-1, 0, 0))),
                  R=dict(wrist=(0.02, 0.14, -0.36), elbow=(-0.4, 0.8, -0.4), hand=((0, 0.2, -1), (1, 0, 0)))),
        clav=dict(L=(4, 0), R=(8, 0)),
        weapon='low', hold='port'),
    # wading chest deep, the rifle held over the head in both hands, chin up
    'wade_high': dict(
        root=dict(pos=(0, 0.04, -0.04)),
        spine=[('Hips', 8, 0, -4), ('Spine', 4, 0, 2), ('Spine1', 2, 0, 2), ('Spine2', -2, 0, 0),
               ('Neck', -8, 0, 0), ('Head', -8, 0, 0)],
        legs=dict(L=dict(ankle=(0.02, -0.26, 0.06), knee=(0.1, -1, 0.2), foot=(6, -10, 0)),
                  R=dict(ankle=(-0.02, 0.28, 0.03), knee=(-0.1, -1, -0.2), foot=(-6, 22, 0), toe=8)),
        arms=dict(L=dict(wrist=(0.10, -0.12, 0.42), elbow=(1, -0.3, 0.2), hand=((0, 0, 1), (-1, 0, 0))),
                  R=dict(wrist=(-0.10, -0.12, 0.42), elbow=(-1, -0.3, 0.2), hand=((0, 0, 1), (1, 0, 0)))),
        clav=dict(L=(0, 26), R=(0, 26)),
        weapon='overhead', hold='port'),
    # slumped against an obstacle (dead or badly wounded): sitting, back against the steel, head fallen, arms limp
    'slumped': dict(
        tilt=True, vary=0.6, seat=True,
        root=dict(pos=(0, 0.20, -0.80), rot=(-26, 7, 0)),
        spine=[('Hips', 0, 0, 0), ('Spine', 10, 3, 0), ('Spine1', 10, 3, 2), ('Spine2', 8, 2, 2),
               ('Neck', 26, 10, 14), ('Head', 20, 10, 12)],
        legs=dict(L=dict(ankle=(0.12, -0.84, 0.0), knee=(0.3, -0.2, 1), foot=(26, -24, 0)),
                  R=dict(ankle=(-0.20, -0.50, 0.0), knee=(-1, -0.4, 0.6), foot=(-40, -10, 0))),
        arms=dict(L=dict(wrist=(0.16, -0.14, -0.44), elbow=(0.8, 0.5, 0), hand=((0, -0.9, -0.4), (0, 0, 1))),
                  R=dict(wrist=(-0.10, -0.26, -0.36), elbow=(-0.8, 0.4, 0), hand=((0.5, -0.8, -0.3), (0, 0, 1)))),
        clav=dict(L=(2, -6), R=(4, -4)),
        weapon='drop', hold='drop', fingers=dict(L=0.45, R=0.5)),
    # dead on his back (on his pack), one knee up, arms flung
    'dead_back': dict(
        frame='body', tilt=True,
        root=dict(pos=(0, 0, 0), rot=(-90, 5, 8)),
        spine=[('Hips', 0, 0, 0), ('Spine', -4, 3, 0), ('Spine1', -4, 3, 0), ('Spine2', -2, 2, 0),
               ('Neck', -10, 6, 24), ('Head', -6, 6, 22)],
        legs=dict(L=dict(ankle=(0.16, 0.03, -0.02), knee=(0.6, -1, 0), foot=(40, 30, 0)),
                  R=dict(ankle=(-0.05, -0.02, 0.26), knee=(-0.25, -1, 0), foot=(-20, 30, 0))),
        arms=dict(L=dict(wrist=(0.36, 0.06, 0.20), elbow=(1, 0.3, -0.2), hand=((0.5, 0, 1), (0, -1, 0))),
                  R=dict(wrist=(-0.28, 0.06, -0.34), elbow=(-1, 0.3, 0), hand=((-0.3, 0, -1), (0, -1, 0)))),
        clav=dict(L=(0, 16), R=(-4, -2)),
        weapon='drop', hold='drop', fingers=dict(L=0.45, R=0.6)),
    # floating face down at the water's edge (put the armature origin on the water surface: people.place(z=sea))
    'float': dict(
        frame='body', flat=False, float=True,
        root=dict(pos=(0, 0, -0.985), rot=(86, 3, 0)),
        spine=[('Hips', -6, 0, 0), ('Spine', 6, 2, 0), ('Spine1', 8, 2, 0), ('Spine2', 6, 0, 0),
               ('Neck', 18, 0, 8), ('Head', 12, 0, 10)],
        legs=dict(L=dict(ankle=(0.20, -0.07, 0.04), knee=(0.6, -1, 0), foot=(30, 78, 0), toe=78),
                  R=dict(ankle=(-0.12, -0.04, 0.02), knee=(-0.6, -1, 0), foot=(-30, 78, 0), toe=78)),
        arms=dict(L=dict(wrist=(0.34, -0.10, 0.22), elbow=(1, 0.2, -0.3), hand=((0.3, -0.2, 1), (0, -1, 0))),
                  R=dict(wrist=(-0.38, -0.12, -0.02), elbow=(-1, 0.2, 0.2), hand=((-0.7, -0.2, 0.2), (0, -1, 0)))),
        clav=dict(L=(0, 14), R=(0, 6)),
        weapon='sling', hold='sling', fingers=dict(L=0.3, R=0.3)),
}
LOW_POSES = tuple(k for k, v in POSES.items() if v.get('tilt') or v.get('frame') == 'body')

# Round 2b: the static run poses are no longer hand-authored - they are SAMPLED from the gait cycles the animated
# crowd runs with (motion_lib generators, solved by motion_core.apply_spec), so a still runner and an animated one
# in the same shot have the same bent-double carriage (the hand-authored ones measured 15-25 degrees of lean beside
# 43-55 for the animated sprint; ref dday/charge.jpg shows backs pitched 50-60 degrees).
#   name -> (generator, phase of the LEFT leg's cycle 0..1: 0 = left heel strike)
# The POSES entries of the same names stay as the fallback (pose(..., sampled=False), or motion libs missing).
SAMPLED = {
    'run_a': ('sprint_crouched', 0.10),      # left foot down, body over it, right knee driving through
    'run_b': ('sprint_crouched', 0.40),      # flight: left toe has just left, right foot reaching
    'run_c': ('sprint_crouched', 0.62),      # right foot down (the mirror contact), left heel flicked up
    'crouch_run': ('run_loaded', 0.16),      # the loaded run, mid-stance on the left foot
}
_SAMP = {}


def _pose_sampled(s, name, frame=None):
    """Apply SAMPLED[name] to the man (in place, feet on the armature's z = 0 plane as the cycle has them; a flight
    phase really is off the ground).  Per man: his own stride (seed % 4 variants) and a small phase jitter."""
    import motion_core as mc
    import motion_lib as ml
    gen, ph = SAMPLED[name]
    arm = s['armature']
    rc = mc.rc_for(s)
    seed = int(arm.get('pe_seed', s.get('seed', 0)))
    key = (rc.key, gen, seed % 4)
    g = _SAMP.get(key)
    if g is None:
        if len(_SAMP) > 400:
            _SAMP.clear()
        g = ml.GENERATORS[gen](rc, 0, seed % 4)
        _SAMP[key] = g
    N = float(g['meta']['cycle'])
    r = random.Random(zlib.crc32(f'{seed}:{name}:samp'.encode()))
    f = 1.0 + ((ph + r.uniform(-0.035, 0.035)) % 1.0) * N + N * r.randrange(0, 2)
    S = g['spec'](f)
    mc.apply_spec(rc, arm, S, random.Random(seed), frame=frame)
    bpy.context.view_layer.update()
    s['pose'] = name
    arm['pe_pose'] = name
    return 'port'


# butt plate centre (y, z) and sight-line height in weapon space (people_weapons dimensions)
AIM = {'m1_garand': (-0.335, -0.02, 0.046), 'm1_carbine': (-0.31, -0.025, 0.036), 'bar': (-0.36, -0.03, 0.05),
       'thompson': (-0.33, -0.02, 0.05), 'kar98k': (-0.32, -0.025, 0.036), 'mg42': (-0.42, -0.01, 0.08),
       'mp40': (-0.30, -0.05, 0.045), 'bazooka': (-0.42, -0.06, 0.07), 'mortar60': (-0.27, 0.0, 0.05)}


def _vary(spec, rng, amt):
    """Small seeded variation of a pose spec (angles +-4 deg, offsets +-2.5 cm)."""
    amt = amt * spec.get('vary', 1.0)
    if amt <= 0:
        return spec
    import copy
    s = copy.deepcopy(spec)
    j = lambda a: a + rng.gauss(0, 3.0 * amt)
    s['spine'] = [(b, j(p), j(r) * 0.6, j(y)) for b, p, r, y in s['spine']]
    for side, L in s['legs'].items():
        L['ankle'] = tuple(v + rng.gauss(0, 0.02 * amt) * (0.4 if i == 2 else 1) for i, v in enumerate(L['ankle']))
        if L['ankle'][2] < 0:
            L['ankle'] = (L['ankle'][0], L['ankle'][1], 0.0)
        L['foot'] = tuple(j(v) for v in L['foot'])
    if s.get('arms'):
        for side, A in s['arms'].items():
            A['wrist'] = tuple(v + rng.gauss(0, 0.025 * amt) for v in A['wrist'])
    return s


def _eyes(rig):
    i = rig.info
    return V3(i.get('eye_r', (0, 0, 0))), V3(i.get('eye_l', (0, 0, 0)))


def solve(s, name, aim=(0.0, 0.0), vary=1.0, root_dz=0.0, rng=None, dpitch=0.0, hold=None, slope=None, leg_dz=None):
    """Return (P, meta): armature-space posed matrices for every bone (deform + controls).
    slope=(ax, ay): the ground under the man is the plane z = ax*x + ay*y in ARMATURE space (upright poses on a
    slope: each planted foot is put on the plane and pitched / rolled to it; see place())."""
    arm = s['armature']
    rig = Rig(arm)
    spec = POSES[name]
    s['_pose_name'] = name
    rng = rng or random.Random(zlib.crc32(f"{arm.get('pe_seed', 0)}:{arm.get('pe_kind', '')}:{name}".encode()))
    spec = _vary(spec, rng, vary)
    k = rig.k
    frame = spec.get('frame', 'ground')
    H0 = rig.head(P_ + 'Hips')
    rt = spec.get('root', {})
    rr = list(rt.get('rot', (0, 0, 0)))
    rr[0] += dpitch
    R0 = body_rot(*rr)
    off = V3(rt.get('pos', (0, 0, 0))) * k + Vector((0, 0, root_dz))
    T_root = Matrix.Translation(H0 + off) @ R0.to_4x4() @ Matrix.Translation(-H0)
    Fr = R0 if frame == 'body' else Matrix.Identity(3)        # frame of limb targets / directions

    def B(d):          # body-space delta -> armature-space delta
        return R0 @ d @ R0.inverted()
    P = {}
    # ---- hips and spine (cumulative deltas, body axes)
    for (bn, p_, r_, y_) in spec['spine']:
        n = P_ + bn
        if bn == 'Hips':
            P[n] = T_root @ TR(H0, body_rot(p_, r_, y_)) @ Matrix.Translation(-H0) @ rig.rest[n]
        else:
            rig.set_delta(P, n, B(body_rot(p_, r_, y_)))
    # ---- legs
    kneel_drop = 0.0
    for k_, side, sx in SIDES:
        L = spec['legs'][k_]
        ank0 = rig.head(P_ + f'{side}Foot')
        tgt = ank0 + V3(L['ankle']) * k
        Rs = Matrix.Identity(3)
        if frame == 'body':
            tgt = T_root @ tgt
        elif slope is not None:
            tgt.z += slope[0] * tgt.x + slope[1] * tgt.y
            nrm = Vector((-slope[0], -slope[1], 1.0)).normalized()
            Rs = Vector((0, 0, 1)).rotation_difference(nrm).to_matrix()
        if frame != 'body' and leg_dz:
            tgt.z += leg_dz.get(k_, 0.0)
        pole = Fr @ V3(L['knee'])
        if L.get('kneel') is not None and frame != 'body':
            # round 2: a knee ON the ground.  The knee joint is put kneel['h'] above the sand at thigh length from the
            # posed hip, in the horizontal direction kneel['dir'] (x toward the man's own side, y: -1 forward); the
            # shin runs back along kneel['shin'] to an ankle kneel['ankle_h'] up (toes tucked under).  Exact for every
            # body size; if the hip is too high for the thigh to reach, meta['kneel_drop'] says by how much.
            kn_ = L['kneel']
            Hj = rig.inherit(P, P_ + f'{side}UpLeg').translation
            l1 = (rig.head(P_ + f'{side}Leg') - rig.head(P_ + f'{side}UpLeg')).length
            l2 = (rig.head(P_ + f'{side}Foot') - rig.head(P_ + f'{side}Leg')).length
            gl_ = s.get('_ground_local', 0.0)
            kz = gl_ + kn_.get('h', 0.072) * k        # (round 2b: 0.058 before the legs and trousers got thicker)
            dzk = kz - Hj.z
            if -dzk > 0.985 * l1:
                kneel_drop = max(kneel_drop, -dzk - 0.985 * l1)
                dzk = -0.985 * l1
            reach = math.sqrt(max(l1 * l1 - dzk * dzk, 0.0))
            dx_, dy_ = kn_.get('dir', (0.3, -1.0))
            dv = Vector((dx_ * sx, dy_, 0.0)).normalized()
            K = Vector((Hj.x + dv.x * reach, Hj.y + dv.y * reach, kz))
            ah = gl_ + kn_.get('ankle_h', 0.175) * k + (leg_dz or {}).get(k_, 0.0)
            hx_, hy_ = kn_.get('shin', (-0.15, 1.0))
            bv = Vector((hx_ * sx, hy_, 0.0)).normalized()
            hor = math.sqrt(max(l2 * l2 - (ah - kz) ** 2, 0.0))
            tgt = Vector((K.x + bv.x * hor, K.y + bv.y * hor, ah))
            pole = K - (Hj + tgt) * 0.5
        rig.two_bone(P, P_ + f'{side}UpLeg', P_ + f'{side}Leg', P_ + f'{side}Foot', tgt, pole)
        yaw, pitch, roll = L.get('foot', (0, 0, 0))
        Rf = Rs @ Fr @ Rz(yaw) @ Rx(pitch) @ Ry(roll * sx)
        rig.set_abs(P, P_ + f'{side}Foot', Rf @ rig.rrot(P_ + f'{side}Foot'))
        Rt = Rs @ Fr @ Rz(yaw) @ Rx(L.get('toe', pitch)) @ Ry(roll * sx)
        rig.set_abs(P, P_ + f'{side}ToeBase', Rt @ rig.rrot(P_ + f'{side}ToeBase'))
    # ---- clavicles
    for k_, side, sx in SIDES:
        fwd, up = spec.get('clav', {}).get(k_, (0, 0))
        # protraction = rotate the lateral end forward (-Y); elevation = lateral end up
        D = Rz(-fwd * sx) @ Ry(-up * sx)
        rig.set_delta(P, P_ + f'{side}Shoulder', B(D))
    rig.fill(P, [P_ + 'Neck', P_ + 'Head'])
    # ---- weapon placement
    info = rig.info
    wk = info.get('weapon')
    wmode = spec.get('weapon', 'sling')
    hold = hold or spec.get('hold', 'sling')
    if hold == 'sling':
        wmode = 'sling'
    if wk is None:
        hold = 'sling'
    Pw = None
    if wk:
        Pw = _weapon_place(rig, P, wk, wmode, R0, Fr, aim, s, spec)
        if Pw is not None and wmode == 'aim':
            Pw = _cheek_weld(rig, P, Pw, wk, R0)
        if Pw is not None and hold in ('port', 'aim'):
            Pw, slide = _reach_fix(rig, P, Pw, wmode, max_slide=0.34 if wk in ('bar', 'mg42', 'bazooka') else 0.17)
            P['_slide'] = slide
        if Pw is not None:
            P['ctl_weapon'] = Pw
    # ---- arms
    use_ik = wk is not None and hold in ('port', 'aim')
    ex = info.get('extra')
    for k_, side, sx in SIDES:
        upper, lower, end = (P_ + f'{side}{b}' for b in ('Arm', 'ForeArm', 'Hand'))
        tgtM = None
        if use_ik and f'ctl_grip.{k_}' in rig.rest:
            carry = P.get('ctl_weapon', rig.inherit(P, 'ctl_weapon'))
            tgtM = carry @ rig.rest['ctl_carry'].inverted() @ rig.rest[f'ctl_grip.{k_}']
            if k_ == 'L' and P.get('_slide'):
                tgtM = Matrix.Translation(carry.to_3x3() @ Vector((0, -P['_slide'], 0))) @ tgtM
            pole = Fr @ V3((0.75 * sx, 0.2, -0.65) if (wmode == 'aim' and k_ == 'R') else (0.35 * sx, 0.45, -0.85))
            if wmode == 'overhead':
                pole = Fr @ V3((1.0 * sx, -0.2, 0.1))
            elif wmode == 'upright':
                pole = Fr @ V3((0.8 * sx, 0.25, -0.55))
            if wmode == 'aim' and k_ == 'R':
                pole = Fr @ V3((-0.85, 0.1, -0.5))
        elif (not use_ik) and k_ == 'L' and ex == 'bangalore' and hold != 'drop':
            xh = rig.inherit(P, 'ctl_xh')
            tgtM = xh @ rig.rest['ctl_xs'].inverted() @ rig.rest['ctl_xgrip.L']
            pole = Fr @ V3((0.6, 0.5, -0.6))
        if tgtM is not None:
            rig.two_bone(P, upper, lower, end, tgtM.translation, pole)
            rig.set_abs(P, end, tgtM.to_3x3())
            _distribute_twist(rig, P, side)
            continue
        A = spec.get('arms') or POSES['stand']['arms']
        A = A[k_]
        sh = rig.inherit(P, upper).translation
        wr = sh + Fr @ (V3(A['wrist']) * k)
        if A.get('ground') is not None and frame != 'body':
            # the hand is ON the ground (propping, all fours): the wrist goes to its height above the sand
            wr.z = s.get('_ground_local', 0.0) + float(A['ground']) * k
            if slope is not None:
                wr.z += slope[0] * wr.x + slope[1] * wr.y
        elif frame != 'body':
            # a free hand never goes under the sand (a man without a rifle huddled with his chest on his knees)
            wr.z = max(wr.z, s.get('_ground_local', 0.0) + 0.07 * k)
        rig.two_bone(P, upper, lower, end, wr, Fr @ V3(A['elbow']))
        fd, palm = A['hand']
        rig.set_abs(P, end, rig.hand_rot(side, Fr @ V3(fd), Fr @ V3(palm)))
        _distribute_twist(rig, P, side)
    rig.fill(P)
    return P, dict(hold=hold, wmode=wmode, frame=frame, R0=R0, off=off, spec=spec, kneel_drop=kneel_drop)


def _reach_fix(rig, P, Pw, mode, frac=0.98, max_slide=0.17):
    """Keep both grips within reach: slide the support hand back along the fore-end (up to 17 cm, 34 cm on the BAR / MG 42 / bazooka) and, except when
    aiming, move the weapon toward the shoulders.  Returns (weapon matrix, slide)."""
    slide = 0.0
    for it in range(20):
        worst = Vector((0, 0, 0))
        slid = False
        for k_, side, sx in SIDES:
            gn = f'ctl_grip.{k_}'
            if gn not in rig.rest:
                continue
            G = Pw @ rig.rest['ctl_carry'].inverted() @ rig.rest[gn]
            if k_ == 'L' and slide:
                G = Matrix.Translation(Pw.to_3x3() @ Vector((0, -slide, 0))) @ G
            up, lo, en = (P_ + f'{side}{b}' for b in ('Arm', 'ForeArm', 'Hand'))
            sh = rig.inherit(P, up).translation
            reach = ((rig.head(lo) - rig.head(up)).length + (rig.head(en) - rig.head(lo)).length) * frac
            d = G.translation - sh
            if d.length > reach:
                if k_ == 'L' and slide < max_slide:
                    slide = min(max_slide, slide + (d.length - reach) * 1.2 + 0.005)
                    slid = True
                    continue
                v = d.normalized() * (d.length - reach)
                if v.length > worst.length:
                    worst = v
        if slid:
            continue
        if worst.length < 0.002 or mode == 'aim':
            break
        Pw = Matrix.Translation(-worst * 1.05) @ Pw
    return Pw, slide


def _distribute_twist(rig, P, side):
    """Share the hand's twist about the forearm axis with the forearm (no twist bones in the rig)."""
    fa, hd = P_ + f'{side}ForeArm', P_ + f'{side}Hand'
    Qf = P[fa].to_3x3()
    rel = rig.rrot(fa).inverted() @ rig.rrot(hd)            # rest relation forearm -> hand
    want = Qf.inverted() @ P[hd].to_3x3() @ rel.inverted()   # hand rotation relative to an un-twisted hand
    q = want.to_quaternion()
    # twist about local Y
    tw = Quaternion((q.w, 0.0, q.y, 0.0))
    if tw.magnitude < 1e-8:
        return
    tw.normalize()
    ang = 2 * math.atan2(tw.y, tw.w)
    if ang > math.pi:
        ang -= 2 * math.pi
    half = Matrix.Rotation(ang * 0.5, 3, 'Y')
    Pf = P[fa]
    P[fa] = TR(Pf.translation, Qf @ half)


def _weapon_place(rig, P, wk, mode, R0, Fr, aim, s, spec=None):
    """Armature-space matrix for ctl_weapon (the weapon frame) for a pose's weapon mode."""
    spec = spec or {}
    chest = rig.inherit(P, 'ctl_weapon')                    # the port frame riding on the posed chest
    k = rig.k
    H = rig.inherit(P, P_ + 'Hips')
    if mode == 'sling':
        return chest
    if mode == 'port':
        # keep the muzzle up when the man leans: counter-rotate half of the chest's forward lean about the weapon
        R2 = rig.inherit(P, P_ + 'Spine2').to_3x3() @ rig.rrot(P_ + 'Spine2').inverted()
        up = Fr.inverted() @ (R2 @ Vector((0, 0, 1)))
        lean = math.degrees(math.atan2(-up.y, up.z))
        C = Fr @ Rx(-0.55 * lean) @ Fr.inverted()
        return TR(chest.translation, C @ chest.to_3x3())
    if mode == 'low':
        # low ready: port frame tipped muzzle-down / forward
        o = chest.translation
        Rw = chest.to_3x3()
        return TR(o + Fr @ Vector((0.0, -0.04, -0.08)) * k, Fr @ Rx(-25) @ Fr.inverted() @ Rw)
    if mode == 'high':
        # wading: weapon held up across the chest at shoulder height, muzzle forward-left, clear of the water
        sh = (rig.inherit(P, P_ + 'RightArm').translation + rig.inherit(P, P_ + 'LeftArm').translation) / 2
        o = sh + Fr @ Vector((0.02, -0.36, 0.06)) * k
        y = Fr @ Vector((0.55, -0.8, 0.12))
        return TR(o, rot_map(Vector((0, 1, 0)), Vector((0, 0, 1)), y.normalized(), Fr @ Vector((0, 0, 1))))
    if mode == 'upright':
        # round 2: hugged upright in front of the chest, muzzle up (leaning a little onto the left shoulder), butt
        # toward the ground between the knees - how huddled and sitting men hold a rifle (LOOK.md R4)
        sh = (rig.inherit(P, P_ + 'RightArm').translation + rig.inherit(P, P_ + 'LeftArm').translation) / 2
        o = sh + Fr @ (V3(spec.get('upright', (0.04, -0.24, -0.20))) * k)
        by = AIM.get(wk, (-0.33, -0.02, 0.045))[0]
        o.z = max(o.z, s.get('_ground_local', 0.0) - by * 0.96 + 0.01)      # the butt never goes into the ground
        y = (Fr @ Vector((0.10, 0.04, 1.0))).normalized()
        return TR(o, rot_map(Vector((0, 1, 0)), Vector((0, 0, 1)), y, Fr @ Vector((0, 1, 0))))
    if mode == 'overhead':
        # round 2: wading chest deep - the rifle held level over the helmet in both hands, muzzle to the left
        hd = rig.inherit(P, P_ + 'Head').translation
        o = hd + Fr @ (Vector((-0.10, -0.08, 0.36)) * k)
        y = (Fr @ Vector((1.0, -0.12, 0.06))).normalized()
        return TR(o, rot_map(Vector((0, 1, 0)), Vector((0, 0, 1)), y, Fr @ Vector((0, 0.25, 1))))
    if mode == 'cradle':
        # crawling: the weapon lies across in front of the head, a few cm off the ground, muzzle forward-left
        sh = (rig.inherit(P, P_ + 'RightArm').translation + rig.inherit(P, P_ + 'LeftArm').translation) / 2
        o = sh + R0 @ Vector((0.0, -0.10, 0.36)) * k
        o.z = min(o.z, H.translation.z + 0.02)
        y = Vector((0.75, -0.66, 0.0))
        return TR(o, rot_map(Vector((0, 1, 0)), Vector((0, 0, 1)), y.normalized(), Vector((0, 0, 1))))
    if mode == 'drop':
        # dropped beside the man on the ground (lying on its left side), muzzle roughly along the body
        rng = random.Random(zlib.crc32(f"drop:{rig.arm.get('pe_seed', 0)}".encode()))
        hip = H.translation
        side = 1 if rng.random() < 0.5 else -1
        o = hip + Vector((side * rng.uniform(0.45, 0.7), rng.uniform(-0.5, 0.2), 0.0))
        o.z = s.get('_ground_local', 0.0) + 0.035          # on the ground the man is grounded on (armature space)
        ang = math.radians(rng.uniform(-50, 50))
        y = Vector((math.sin(ang), -math.cos(ang), 0))
        return TR(o, rot_map(Vector((0, 1, 0)), Vector((1, 0, 0)), y, Vector((0, 0, 1))))
    if mode == 'aim':
        by, bz, sight = AIM.get(wk, (-0.33, -0.02, 0.045))
        sh = rig.inherit(P, P_ + 'RightArm').translation
        R2 = rig.inherit(P, P_ + 'Spine2').to_3x3() @ rig.rrot(P_ + 'Spine2').inverted()
        pocket = sh + R2 @ (Vector((0.05, -0.07, -0.005)) * k)
        yaw, pitch = aim
        yaw = yaw + POSES.get(s.get('_pose_name', ''), {}).get('aim_yaw', 0.0)
        heading = R0 @ Vector((0, -1, 0))
        if abs(heading.z) > 0.7:                 # lying: the body's 'up' (head direction) is the heading
            heading = R0 @ Vector((0, 0, 1))
        heading.z = 0
        heading.normalize()
        base_yaw = math.degrees(math.atan2(heading.x, -heading.y))
        fwd = Rz(base_yaw + yaw) @ (Rx(-pitch) @ Vector((0, -1, 0)))
        up = Vector((0, 0, 1))
        Rw = rot_map(Vector((0, 1, 0)), Vector((0, 0, 1)), fwd.normalized(), up)
        # cant the weapon a little toward the face (natural for a right-handed shooter)
        Rw = Matrix.Rotation(math.radians(-6), 3, fwd) @ Rw
        o = pocket - Rw @ Vector((0, by, bz))
        return TR(o, Rw)
    return chest


def _cheek_weld(rig, P, Pw, wk, R0):
    """Cheek weld: search neck + head tilt (pitch down, roll toward the stock, a little yaw) and a small raise of
    the butt in the shoulder pocket so the right eye sits ~1.5 cm above the sight line.  Returns the new Pw."""
    by, bz, sight = AIM.get(wk, (-0.33, -0.02, 0.045))
    eye_r, _ = _eyes(rig)
    if eye_r.length < 1e-6:
        return Pw
    Rw = Pw.to_3x3()
    a = Rw @ Vector((0, 1, 0))
    neck, head = P_ + 'Neck', P_ + 'Head'
    base_n = P[neck].copy() if neck in P else rig.inherit(P, neck)
    base_h = P[head].copy() if head in P else rig.inherit(P, head)
    rel_h = base_n.inverted() @ base_h
    best = None
    for dz in (0.0, 0.015, 0.03, 0.045):
        p0 = Pw @ Vector((0, 0.0, sight)) + Vector((0, 0, dz)) + Rw @ Vector((0, 0, 0.014))
        for dp in range(0, 64, 4):
            for dr in range(-4, 40, 4):
                for dy in (-8, -4, 0, 4):
                    D = R0 @ body_rot(dp * 0.5, dr * 0.5, dy * 0.5) @ R0.inverted()
                    Pn = TR(base_n.translation, D @ base_n.to_3x3())
                    Ph = Pn @ rel_h
                    Ph = TR(Ph.translation, D @ Ph.to_3x3())
                    e = Ph @ rig.rest[head].inverted() @ eye_r
                    d = e - p0
                    lat = (d - a * d.dot(a)).length
                    err = lat + 0.0006 * (dp + abs(dr) + abs(dy)) + 0.15 * dz
                    if best is None or err < best[0]:
                        best = (err, Pn, Ph, dz)
    P[neck], P[head] = best[1], best[2]
    return Matrix.Translation((0, 0, best[3])) @ Pw


_CARRIED = {}


def _carried_mask(o):
    """Crowd LOD: vertices of the joined mesh that belong to the weapon / the carried extra (skinned to ctl_carry /
    ctl_extra).  They must not count as 'the body' when a man is grounded or laid flat (round 2: a dropped rifle
    lying on the sand made the lay-flat fit tip dead men 45 degrees into the air)."""
    me = o.data
    key = (me.name, len(me.vertices))
    m = _CARRIED.get(key)
    if m is None:
        idx = {g.index for g in o.vertex_groups if g.name in ('ctl_carry', 'ctl_extra')}
        m = np.zeros(len(me.vertices), dtype=bool)
        if idx:
            for v in me.vertices:
                for g in v.groups:
                    if g.group in idx and g.weight > 0.5:
                        m[v.index] = True
                        break
        if len(_CARRIED) > 400:
            _CARRIED.clear()
        _CARRIED[key] = m
    return m


def _min_z(s, split=None, plane=None, band=None):
    """Lowest world z of the soldier's body, clothes and kit (weapon and carried extras excluded).
    split=h: also return (z, xy) of the lowest point among vertices whose REST height is above h ('upper') and
    below 0.55*h ('lower') - used to lay a lying body flat.
    plane=(ax, ay, x0, y0): heights are measured above the world plane z = ax*(x-x0) + ay*(y-y0)."""
    arm = s['armature']
    dg = bpy.context.evaluated_depsgraph_get()
    skip = set()
    if s.get('weapon') and s['weapon'].get('obj') is not None:
        skip.add(s['weapon']['obj'].name)
    for e in s.get('extras', []) or []:
        skip.add(e['obj'].name)
    lo = 1e9
    up = (1e9, None)
    low = (1e9, None)
    obs = [o for o in s['objects'] if o.type == 'MESH' and o.name not in skip]
    for o in obs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        n = len(me.vertices)
        if n:
            co = np.empty(n * 3, dtype=np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            M = np.array(o.matrix_world)
            W = co @ M[:3, :3].T + M[:3, 3]
            if plane is not None:
                W[:, 2] -= plane[0] * (W[:, 0] - plane[2]) + plane[1] * (W[:, 1] - plane[3])
            keep = np.ones(n, dtype=bool)
            if s.get('lod') == 'crowd':
                cm = _carried_mask(o)
                if len(cm) == n:
                    keep = ~cm
            rp = me.attributes.get('rest_position')
            if band is not None:
                # only the vertices whose REST height is inside the band (e.g. the seat of the trousers)
                if rp is None:
                    ev.to_mesh_clear()
                    continue
                r = np.empty(n * 3, dtype=np.float32)
                rp.data.foreach_get('vector', r)
                rz = r.reshape(-1, 3)[:, 2]
                keep = keep & (rz > band[0]) & (rz < band[1])
            if rp is not None and split is not None:
                r = np.empty(n * 3, dtype=np.float32)
                rp.data.foreach_get('vector', r)
                rz = r.reshape(-1, 3)[:, 2]
                for msk, ref in ((keep & (rz > split), 'u'), (keep & (rz < split * 0.55), 'l')):
                    if msk.any():
                        i = int(np.argmin(np.where(msk, W[:, 2], 1e9)))
                        if ref == 'u' and W[i, 2] < up[0]:
                            up = (float(W[i, 2]), W[i, :2].copy())
                        if ref == 'l' and W[i, 2] < low[0]:
                            low = (float(W[i, 2]), W[i, :2].copy())
            lo = min(lo, float(W[keep, 2].min()) if keep.any() else lo)
        ev.to_mesh_clear()
    if split is not None:
        return lo, up, low
    return lo


def _foot_low(rig, P, side, gl=0.0, slope=None):
    """Height above the ground (armature space) of the lowest point of a shoe sole: heel, ball and toe tip carried by
    the posed Foot / ToeBase bones."""
    k = rig.k
    foot, toe = P_ + f'{side}Foot', P_ + f'{side}ToeBase'
    a, t = rig.head(foot), rig.head(toe)
    lo = 9.0
    for b, p in ((foot, Vector((a.x, a.y + 0.055 * k, 0.0))), (foot, Vector((t.x, t.y, 0.0))),
                 (toe, Vector((t.x, t.y - 0.085 * k, 0.004)))):
        w = P[b] @ rig.rest[b].inverted() @ p
        g = gl + ((slope[0] * w.x + slope[1] * w.y) if slope else 0.0)
        lo = min(lo, w.z - g)
    return lo


def ground(s, frame=None, z=0.0):
    """Shift the Hips so the lowest body / clothes / kit vertex sits on z (world)."""
    arm = s['armature']
    bpy.context.view_layer.update()
    d = _min_z(s) - z
    if abs(d) < 1e-4:
        return 0.0
    hips = arm.pose.bones[P_ + 'Hips']
    M = hips.matrix.copy()
    M.translation.z -= d / max(arm.matrix_world.to_scale().z, 1e-6)
    hips.matrix = M
    if frame is not None:
        hips.keyframe_insert('location', frame=frame)
    bpy.context.view_layer.update()
    return d


def pose(s, name='stand', frame=None, hold=None, aim=(0.0, 0.0), vary=1.0, ground=True, ground_z=0.0, slope=None,
         sampled=True):
    """Pose a soldier (see module README).  Returns the hold mode used.
    slope=(ax, ay): WORLD slopes of the ground plane through (armature x, y, ground_z) - upright poses plant each
    foot on it (the armature must not be tilted; use place() which chooses between this and tilting the figure).
    sampled=True: the run poses in SAMPLED come from the animated gait cycles (round 2b); False = the old
    hand-authored spec of the same name."""
    arm = s['armature']
    if sampled and name in SAMPLED and hold is None:
        try:
            bpy.context.view_layer.update()
            dz = (ground_z - arm.matrix_world.translation.z)
            if abs(dz) > 1e-5:
                arm.location.z += dz
            return _pose_sampled(s, name, frame)
        except Exception as e:                     # motion libs unavailable: fall back to the authored pose
            print('people_pose: sampled pose failed (%s), using the authored %s' % (e, name))
    if name == 'apose':
        for pbn in arm.pose.bones:
            pbn.rotation_mode = 'QUATERNION'
            pbn.location = (0, 0, 0); pbn.rotation_quaternion = (1, 0, 0, 0); pbn.scale = (1, 1, 1)
            if frame is not None:
                pbn.keyframe_insert('rotation_quaternion', frame=frame); pbn.keyframe_insert('location', frame=frame)
        set_hold(s, hold or 'sling', frame)
        bpy.context.view_layer.update()
        return hold or 'sling'
    assert name in POSES, f'unknown pose {name}; one of {list(POSES)}'
    bpy.context.view_layer.update()          # the armature may just have been moved: refresh matrix_world
    rig = Rig(arm)
    s['_ground_local'] = (ground_z - arm.matrix_world.translation.z) / max(arm.matrix_world.to_scale().z, 1e-6)
    if hold is None and rig.info.get('extra') == 'bangalore' and POSES[name].get('hold') == 'port':
        hold = 'sling'          # gap-assault engineers keep the bangalore in hand, the carbine slung
    spec0 = POSES[name]
    aslope = plane = None
    if slope is not None and spec0.get('frame') != 'body':
        # world slopes -> armature space (the armature is upright: only its yaw matters)
        Mi = arm.matrix_world.to_3x3().inverted()
        g = Mi @ Vector((slope[0], slope[1], 0.0))
        aslope = (g.x, g.y)
        o = arm.matrix_world.translation
        plane = (slope[0], slope[1], o.x, o.y)
    P, meta = solve(s, name, aim, vary, hold=hold, slope=aslope)
    h = hold or meta['hold']
    main = set(pb.BONES) | {'ctl_weapon'}
    set_hold(s, h, None)
    apply(arm, P, rig, names=main)
    bpy.context.view_layer.update()
    if ground and not spec0.get('float'):
        sc = max(arm.matrix_world.to_scale().z, 1e-6)
        dpitch = 0.0
        if spec0.get('frame') == 'body' and spec0.get('flat', True):
            # lay the body flat: tilt the root until the chest and the legs touch the ground together
            # (face down: more pitch lowers the head; on the back it is the other way round)
            sgn = 1.0 if spec0.get('root', {}).get('rot', (90, 0, 0))[0] >= 0 else -1.0
            for it in range(3):
                lo, up, low = _min_z(s, split=1.05 * rig.k)
                if up[1] is None or low[1] is None:
                    break
                L = float(np.linalg.norm(up[1] - low[1]))
                if L < 0.2:
                    break
                dd = math.degrees(math.atan2(low[0] - up[0], L))
                if abs(dd) < 0.5:
                    break
                dpitch -= dd * sgn
                P, meta = solve(s, name, aim, vary, dpitch=dpitch, hold=hold)
                apply(arm, P, rig, names=main)
                bpy.context.view_layer.update()
        if spec0.get('frame') == 'body':
            d = _min_z(s) - ground_z
            if abs(d) > 1e-4:
                P, meta = solve(s, name, aim, vary, root_dz=-d / sc, dpitch=dpitch, hold=hold)
        else:
            # round 2: contacts are solved one by one instead of 'lowest vertex on the ground' (which left pitched
            # feet under the sand and kneeling knees in the air):
            #   1. every foot that is at the ground is put exactly ON it (heel / ball / toe tip, on the slope too);
            #      a foot the pose holds in the air only comes up if it would go into the ground;
            #   2. legs with kneel=dict(..) put that knee joint exactly on the sand (solve); the root only comes
            #      down if the hip is too high for the thigh to reach;
            #   3. poses with seat=True sit: the root moves until the seat of the trousers (and the kit on the belt)
            #      touches;
            #   4. nothing else may be under the ground: the root comes up if the body still goes in.
            gl = s['_ground_local']
            leg_dz = {'L': 0.0, 'R': 0.0}
            dz_tot = 0.0
            kn = any(L.get('kneel') is not None for L in spec0['legs'].values())
            for it in range(6):
                P, meta = solve(s, name, aim, vary, root_dz=dz_tot, hold=hold, slope=aslope, leg_dz=leg_dz)
                moved = 0.0
                for k_, side, sx in SIDES:
                    low = _foot_low(rig, P, side, gl, aslope)
                    if low < 0.07 * rig.k or leg_dz[k_] != 0.0:
                        leg_dz[k_] -= low
                        moved = max(moved, abs(low))
                if meta.get('kneel_drop', 0.0) > 0.001:
                    dz_tot -= meta['kneel_drop'] + 0.004
                    moved = max(moved, meta['kneel_drop'])
                if moved < 0.002:
                    break
            P, meta = solve(s, name, aim, vary, root_dz=dz_tot, hold=hold, slope=aslope, leg_dz=leg_dz)
            for it in range(3):
                apply(arm, P, rig, names=main)
                bpy.context.view_layer.update()
                if spec0.get('seat'):
                    d = _min_z(s, plane=plane, band=(0.74 * rig.k, 1.14 * rig.k)) - ground_z
                    if abs(d) < 0.004:
                        break
                else:
                    d = _min_z(s, plane=plane) - ground_z
                    if d > (-0.035 if kn else -0.012):
                        break
                    d += 0.004
                dz_tot -= d / sc
                P, meta = solve(s, name, aim, vary, root_dz=dz_tot, hold=hold, slope=aslope, leg_dz=leg_dz)
    set_hold(s, h, frame)
    apply(arm, P, rig, frame=frame, names=main)
    g = arm.pose.bones.get('ctl_grip.L')
    if g is not None:
        b = arm.data.bones['ctl_grip.L']
        Rc = arm.data.bones['ctl_carry'].matrix_local.to_3x3()
        v = b.matrix_local.to_3x3().inverted() @ (Rc @ Vector((0, -P.get('_slide', 0.0), 0)))
        g.location = v
        if frame is not None:
            g.keyframe_insert('location', frame=frame)
    fset = {}
    for k_, side, sx in SIDES:
        c = POSES[name].get('fingers', {}).get(k_)
        if c is not None:
            fset.update(fist(side, c))
    for n, q in fset.items():
        pbn = arm.pose.bones[n]
        pbn.rotation_quaternion = q
        if frame is not None:
            pbn.keyframe_insert('rotation_quaternion', frame=frame)
    bpy.context.view_layer.update()
    s['pose'] = name
    arm['pe_pose'] = name
    return h


def ground_plane(ground_z, x, y, r=0.45, heading=None, length=0.0):
    """Least-squares plane of the ground round (x, y): returns (z0, ax, ay) with z ~ z0 + ax*dx + ay*dy.  For a lying
    body pass heading (unit xy of the body axis, feet -> head) and length: the samples follow the body."""
    pts = [(0.0, 0.0), (r, 0.0), (-r, 0.0), (0.0, r), (0.0, -r)]
    if heading is not None and length > 0:
        hx, hy = heading
        pts = [(hx * t - hy * w, hy * t + hx * w) for t in (-0.15 * length, 0.3 * length, 0.75 * length, length)
               for w in (-0.25, 0.25)]
    A = np.array([[1.0, dx, dy] for dx, dy in pts])
    b = np.array([float(ground_z(x + dx, y + dy)) for dx, dy in pts])
    c, *_ = np.linalg.lstsq(A, b, rcond=None)
    return float(c[0]), float(c[1]), float(c[2])


def place(s, name, xy, bearing=None, ground_z=None, rot_z=None, hold=None, aim=(0.0, 0.0), vary=1.0, frame=None,
          z=None, max_tilt_deg=22.0):
    """Pose a man ON THE GROUND at xy (round 2).  bearing = compass degrees he faces (0 north = +Y, 90 east), or
    rot_z (radians; the model faces -Y at 0).  ground_z = callable(x, y) (None: flat at z, default 0).
      * low poses (kneeling, sitting, lying, on all fours - POSES[..]['tilt'] or frame 'body'): the pose is solved
        on a flat floor and the whole figure is tilted to the local ground plane, so knees, seat, hands, chest and
        feet all stay on the sand on any slope up to max_tilt_deg;
      * upright poses (stand, crouch, runs, wade): the figure stays vertical, each foot is planted on the slope
        (pose(slope=)) and the lowest point is put on the plane;
      * 'float' (and z given): the armature origin is put at z (the water surface) and nothing is grounded.
    Returns the hold mode.  Keyframed when frame is given (bones only)."""
    arm = s['armature']
    x, y = float(xy[0]), float(xy[1])
    if rot_z is None:
        rot_z = math.radians(180.0 - (bearing or 0.0))
    spec = POSES[name]
    arm.rotation_mode = 'XYZ'
    if ground_z is None or spec.get('float'):
        z0 = 0.0 if z is None else z
        if ground_z is not None and z is None:
            z0 = float(ground_z(x, y))
        arm.location = (x, y, z0)
        arm.rotation_euler = (0.0, 0.0, rot_z)
        bpy.context.view_layer.update()
        return pose(s, name, frame=frame, hold=hold, aim=aim, vary=vary, ground=not spec.get('float'), ground_z=z0)
    low = spec.get('tilt') or spec.get('frame') == 'body' or (name in SAMPLED and hold is None)
    fwd = (math.sin(rot_z), -math.cos(rot_z))               # world xy the man faces
    if spec.get('frame') == 'body':
        sgn = 1.0 if spec.get('root', {}).get('rot', (90, 0, 0))[0] >= 0 else -1.0
        z0, ax, ay = ground_plane(ground_z, x, y, heading=(fwd[0] * sgn, fwd[1] * sgn), length=1.5)
    else:
        z0, ax, ay = ground_plane(ground_z, x, y, r=0.5 if low else 0.35)
    if z is not None:
        z0 = z
    sl = math.hypot(ax, ay)
    lim = math.tan(math.radians(max_tilt_deg))
    if sl > lim:
        ax, ay = ax * lim / sl, ay * lim / sl
    arm.location = (x, y, z0)
    arm.rotation_euler = (0.0, 0.0, rot_z)
    bpy.context.view_layer.update()
    if low:
        h = pose(s, name, frame=frame, hold=hold, aim=aim, vary=vary, ground=True, ground_z=z0)
        nrm = Vector((-ax, -ay, 1.0)).normalized()
        q = Vector((0, 0, 1)).rotation_difference(nrm) @ Quaternion((0, 0, 1), rot_z)
        arm.rotation_euler = q.to_euler('XYZ')
        bpy.context.view_layer.update()
    else:
        h = pose(s, name, frame=frame, hold=hold, aim=aim, vary=vary, ground=True, ground_z=z0, slope=(ax, ay))
    if sl > 0.08 and z is None:        # steeper than about 4.5 degrees (costs a mesh evaluation: not on the flat)
        # uneven ground (the shingle bank, a runnel edge): the plane is only a fit - nothing may end up in the ground
        lo = balance(s, ground_z)['low']
        if lo < -0.02:
            arm.location.z -= lo + 0.012
            bpy.context.view_layer.update()
    return h


# segment mass fractions (Dempster / Winter): (bone, fraction, fraction of the bone length from its head)
_MASS = (('Hips', 0.14, 0.5), ('Spine', 0.10, 0.5), ('Spine1', 0.11, 0.5), ('Spine2', 0.15, 0.5), ('Head', 0.08, 0.5),
         ('LeftArm', 0.028, 0.44), ('RightArm', 0.028, 0.44), ('LeftForeArm', 0.022, 0.6), ('RightForeArm', 0.022, 0.6),
         ('LeftUpLeg', 0.10, 0.43), ('RightUpLeg', 0.10, 0.43), ('LeftLeg', 0.0465, 0.43), ('RightLeg', 0.0465, 0.43),
         ('LeftFoot', 0.0145, 0.5), ('RightFoot', 0.0145, 0.5))


def balance(s, ground_z=None, tol=0.035, plane=None):
    """Is the pose balanced?  Returns dict(com=(x, y, z) world, contacts=n, margin=m, low=lowest point above the
    ground, parts={bone: height of its head above the ground}).  margin = distance (m) of the centre of mass inside
    the convex hull of the points of the body / kit that touch the ground (within tol); negative = the centre of mass
    is outside the support: the man would fall (running stride phases are allowed about -0.25: they are dynamic)."""
    arm = s['armature']
    bpy.context.view_layer.update()
    gz = (lambda x, y: 0.0) if ground_z is None else ground_z
    Mw = arm.matrix_world
    com = Vector((0, 0, 0)); tot = 0.0
    for bn, m, f in _MASS:
        pbn = arm.pose.bones.get(P_ + bn)
        if pbn is None:
            continue
        com += (Mw @ (pbn.head.lerp(pbn.tail, f))) * m; tot += m
    com /= max(tot, 1e-6)
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    lo = 1e9
    for o in s['objects']:
        if o.type != 'MESH' or (s.get('weapon') and s['weapon'].get('obj') is o):
            continue
        ev = o.evaluated_get(dg); me = ev.to_mesh(); n = len(me.vertices)
        if n:
            co = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            M = np.array(o.matrix_world); W = co @ M[:3, :3].T + M[:3, 3]
            if s.get('lod') == 'crowd':
                cm = _carried_mask(o)
                if len(cm) == n:
                    W = W[~cm]
            if ground_z is None:
                h = W[:, 2].copy()
            else:
                g = None
                try:                                   # a ground function that takes arrays (planes, world.ground_z)
                    g = np.asarray(gz(W[:, 0].astype(float), W[:, 1].astype(float)), dtype=float)
                    if g.shape != (len(W),):
                        g = None
                except Exception:
                    g = None
                if g is None:
                    # scalar-only ground: the low vertices only (they are the ones that can touch)
                    zc = float(gz(float(com.x), float(com.y)))
                    W = W[W[:, 2] < zc + 0.6]
                    g = np.array([gz(float(a), float(b)) for a, b in W[:, :2]])
                h = W[:, 2] - g
            lo = min(lo, float(h.min()))
            pts.append(W[h < tol][:, :2])
        ev.to_mesh_clear()
    pts = np.vstack(pts) if pts else np.zeros((0, 2))
    margin = -9.0
    if len(pts) >= 3:
        # convex hull (monotone chain) and signed distance of the com to it
        P2 = np.unique(np.round(pts, 3), axis=0)
        P2 = P2[np.lexsort((P2[:, 1], P2[:, 0]))]

        def half(seq):
            h = []
            for q in seq:
                while len(h) >= 2 and ((h[-1][0] - h[-2][0]) * (q[1] - h[-2][1]) -
                                       (h[-1][1] - h[-2][1]) * (q[0] - h[-2][0])) <= 0:
                    h.pop()
                h.append(q)
            return h
        hull = half(P2)[:-1] + half(P2[::-1])[:-1]
        if len(hull) >= 3:
            c = np.array([com.x, com.y]); margin = 9.0
            for i in range(len(hull)):
                a = np.array(hull[i]); b = np.array(hull[(i + 1) % len(hull)])
                e = b - a; L = np.linalg.norm(e)
                if L < 1e-6:
                    continue
                nrm = np.array([-e[1], e[0]]) / L          # inward for a counter-clockwise hull
                margin = min(margin, float((c - a) @ nrm))
        elif len(hull) == 2:
            a, b = np.array(hull[0]), np.array(hull[1])
            margin = -float(abs(np.cross(b - a, np.array([com.x, com.y]) - a)) / max(np.linalg.norm(b - a), 1e-6))
    parts = {}
    for bn in ('Head', 'Hips', 'LeftHand', 'RightHand', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot',
               'LeftToeBase', 'RightToeBase'):
        w = Mw @ arm.pose.bones[P_ + bn].head
        parts[bn] = round(w.z - (gz(w.x, w.y) if plane is None else
                                 plane[0] + plane[1] * (w.x - plane[3]) + plane[2] * (w.y - plane[4])), 3)
    return dict(com=tuple(round(v, 3) for v in com), contacts=int(len(pts)), margin=round(margin, 3),
                low=round(lo, 3), parts=parts)


# ====================================================================================================== retarget
def _import_fbx(path):
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False, ignore_leaf_bones=False)
    new = [bpy.data.objects[n] for n in set(bpy.data.objects.keys()) - before]
    return new


def retarget(s, fbx, frames=None, start=1, in_place=False, step=1, keep_source=False):
    """Bake a CMU clip onto the soldier (see README).  Returns (first, last) frame written."""
    arm = s['armature']
    scn = bpy.context.scene
    new = _import_fbx(fbx)
    src = next(o for o in new if o.type == 'ARMATURE')
    act = src.animation_data.action if src.animation_data else None
    f0, f1 = (int(act.frame_range[0]), int(act.frame_range[1])) if act else (1, 1)
    if frames:
        f0, f1 = max(f0, frames[0]), min(f1, frames[1])
    rig = Rig(arm)
    names = {}
    for b in src.data.bones:
        tn = P_ + b.name.split('_', 1)[-1] if b.name.startswith('Neo_') else None
        if tn and tn in rig.rest:
            names[b.name] = tn
    Wsrc = src.matrix_world
    # rest frames (world) of the source
    srest = {n: Wsrc @ src.data.bones[n].matrix_local for n in names}
    # global facing fix: the source's left hip should point +X, like ours
    lat = srest['Neo_LeftUpLeg'].translation - srest['Neo_RightUpLeg'].translation
    lat.z = 0
    G = rot_map(lat.normalized(), Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 0, 1)))
    # per-bone alignment: swing our rest LIMB direction (head -> child head) onto the source's rest limb direction
    CH = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head',
          'LeftShoulder': 'LeftArm', 'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand',
          'RightShoulder': 'RightArm', 'RightArm': 'RightForeArm', 'RightForeArm': 'RightHand',
          'LeftUpLeg': 'LeftLeg', 'LeftLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase',
          'RightUpLeg': 'RightLeg', 'RightLeg': 'RightFoot', 'RightFoot': 'RightToeBase'}
    align = {}
    for sn, tn in names.items():
        b = sn[4:]
        c = CH.get(b)
        if c and ('Neo_' + c) in srest:
            sdir = G @ (srest['Neo_' + c].translation - srest[sn].translation)
            tdir = rig.head(P_ + c) - rig.head(tn)
        else:
            continue
        align[tn] = tdir.normalized().rotation_difference(sdir.normalized()).to_matrix()
    # leaf bones (Head, Hands, ToeBase) have no child joint: they take their parent's alignment
    for sn, tn in names.items():
        if tn not in align:
            par = rig.parent[tn]
            align[tn] = align.get(par, Matrix.Identity(3))
    leg_s = (srest['Neo_LeftUpLeg'].translation - srest['Neo_LeftFoot'].translation).length
    leg_t = (rig.head(P_ + 'LeftUpLeg') - rig.head(P_ + 'LeftFoot')).length
    sc = leg_t / max(leg_s, 1e-6)
    hip_rest_s = G @ srest['Neo_Hips'].translation
    origin = None
    out_f = start
    for f in range(f0, f1 + 1, step):
        scn.frame_set(f)
        P = {}
        Wn = {sn: G.to_4x4() @ Wsrc @ src.pose.bones[sn].matrix for sn in names}
        hp = Wn['Neo_Hips'].translation
        if origin is None:
            origin = Vector((hp.x, hp.y, 0.0))
        rel = (hp - origin) * sc
        if in_place:
            rel.x = rel.y = 0.0
        hips_head = Vector((rel.x, rel.y, hp.z * sc)) + Vector((rig.head(P_ + 'Hips').x, rig.head(P_ + 'Hips').y, 0))
        for n in rig.order:
            sn = next((k for k, v in names.items() if v == n), None)
            if sn is None:
                continue
            Gs = G @ srest[sn].to_3x3()
            delta = Wn[sn].to_3x3() @ Gs.inverted()
            Rt = delta @ align[n] @ rig.rrot(n)
            if n == P_ + 'Hips':
                P[n] = TR(hips_head, Rt)
            else:
                rig.set_abs(P, n, Rt)
        rig.fill(P)
        apply(arm, P, rig, frame=out_f, names=set(names.values()))
        out_f += 1
    if not keep_source:
        for o in new:
            if o.type == 'MESH' and o.data.users == 1:
                bpy.data.meshes.remove(o.data)
            elif o.name in bpy.data.objects:
                d = o.data
                bpy.data.objects.remove(o, do_unlink=True)
                if d is not None and getattr(d, 'users', 1) == 0 and isinstance(d, bpy.types.Armature):
                    bpy.data.armatures.remove(d)
        if act is not None and act.users == 0:
            bpy.data.actions.remove(act)
    scn.frame_set(start)
    return start, out_f - 1
