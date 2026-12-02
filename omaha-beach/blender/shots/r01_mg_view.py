"""r01_mg_view.py - reference-matched shot R1: over an MG 42 on its Lafette, down onto the flat at Dog Green, 08:00.

Reference frame: LOOK.md R1 = $OMAHA_CACHE/refs/spr/spr014.jpg (a long lens over the gun; the gun soft and dark in the
lower left, pointing a little across the frame; the gunner's shoulder at the left edge; the flat fills the frame -
hedgehogs standing in pale shallows across the top third, mirror-bright pools on dark sand, men crouched, crawling
and lying in knots at the water's edge and on the sand in front of it, a landing craft cut by the top edge; no
horizon; cold blue-grey, heavy grain).  Also R9 (refs/dday/mitrailleuse.jpg) for the gun firing.  We take the craft
of that frame - lens, distance, density, light - at our own place and time:

  OMAHA_CACHE=... python omaha-beach/blender/shots/r01_mg_view.py -- --out DIR [--quality preview|final]
      [--frames 1-96 | --stills 6,30,70] [--res 960x540] [--samples 32] [--t 08:00] [--save r01.blend] [--norender 1]
      [--site_s -1830] [--site_d -93]          the gun (shore coordinates: s along the shingle toe, d seaward of it)
      [--aim_ds 0] [--aim_d 116]               where the LENS looks: s offset from the site, d on the flat
      [--gun_yaw 18] [--gun_elev -9]           the gun's line of fire: degrees right of the lens axis / elevation
      [--lens 250] [--fstop 32] [--cam_back 6.2] [--cam_right 0.21] [--cam_up 0.05]
                                               camera behind the gun along the lens axis, then right / up of that
                                               line (the gun moves left / down in the frame by the same metres)
      [--gunner_off 0,0,0] [--mount_dark 0.4]  nudge the gunner (pit local: right, forward, up); mount paint factor
      [--men 1.0] [--loose 30] [--runners 10] [--fall 0.3]      scale of all men; single men; animated runners and
                                               the share of them hit during the shot
      [--vis 5] [--smoke 0.12] [--pools 1.15] [--wet_reach 1.9] [--swash 0.12] [--trample 0.6] [--clutter 4]
      [--bursts 13-35,58-84] [--flash 0.3] [--gas 0.35] [--strike_water 1.15] [--strike_pool 0.88] [--strike_sand 2.0] [--tracer_every 5]
      [--cam_shake 0.035] [--handheld 0.03] [--exposure 0.0]
      [--fg_only 1]                            foreground only (gun, gunner, terrain, sea, sky): builds in 45 s -
                                               for framing the gun
  then  python3 omaha-beach/tools/grade.py --look beach ...   (the render itself stays neutral)
  and   python3 omaha-beach/tools/compare.py $OMAHA_CACHE/refs/spr/spr014.jpg FRAME.png SHEET.png

HOW THE FRAME IS MADE
  * Lens axis and bore are two things.  The camera stands 6.2 m behind the gun ON THE LINE gun -> aim point and
    looks parallel to it, so the gun would sit in the centre of the frame; cam_right / cam_up shift it to the lower
    left.  The frame is 0.89 x 0.50 m at the gun and 31 x 18 m at the aim point 211 m away (9.3 degrees down); a
    standing man there is 10 % of the frame height; on the lens axis the frame runs from 72 m to 189 m seaward of
    the shingle, so it never reaches the horizon.
  * The flat is staged FOR THIS LENS in frame coordinates (ground_at(u, v) projects a frame position onto the
    beach): knots behind the first hedgehog row (battle.Beach.stage_flat inside the view cone), groups in the open
    round a man who is down, single men, the LCA, the runners' lane and the aim points of both bursts.  The gun
    hides the lower left of the frame, so nothing is spent there.
  * The front arc of the pit's sandbags and its weed tufts are taken out (they would fill the lower half of a frame
    that looks 9 degrees down past the muzzle); the Lafette is repainted dark grey.

PLACE, TIME AND TIDE (why the geometry of the reference is possible here)
  * The gun: the east shoulder of the Vierville draw (D-1), Dog Green, s -1830 / d -93 - a terrace lip 34 m above
    mean sea level with level ground behind it and a 30-degree fall in front (world.ground_z; between the cliffs of
    WN73 and Fox Red it is one of two such lips within 100 m of the shingle, the other being 5 m away).  The slope
    above WN72 belonged to WN71 / WN72 (11./GR 726: 'WN71 mortars and MGs - plunging fire - Dog Green, Dog White',
    research/defences.md section 4); the coordinates of WN71 are only known to 100-300 m, so THIS pit is our
    placement, not a recorded one, and an MG 42 on the Lafette in an open pit is the standard arrangement, not a
    documented gun (the record lists 's.MG 34 Tobruks' for WN71).  The bore points 18 degrees right of the lens:
    obliquely east along Dog Green.
  * The time: 08:00.  The tide model (defences.md section 5: 'hedgehogs at 130 yd flooded about 08:00') puts the
    sea at +0.37 m and the water's edge 119 m from the shingle: the first hedgehog row (117-121 m) stands in the
    wash, the rows at 128, 141 and 150 m in 0.2-0.65 m of water, the sand in front is the wet, pooled foreshore.
  * Who is there: A and B/2nd Rangers landed on Dog Green from LCAs at 07:35-07:50 'and lost about half their men'
    on top of the wreck of A, B and D/116 (research/assault.md 2.2, timeline).  At 08:00 their survivors are still
    crossing the flat or lying behind the obstacles among the dead of the 116th.  One of their LCAs, disabled, lies
    afloat among the outer obstacles at the top edge of the frame (invented detail; the craft type is the record's).
  DEPARTURES FROM THE RECORD FOR THE PICTURE
  * obstacle density 1.0 between s -1900 and -1740 (staggered double hedgehog rows at both recorded distances -
    world_props.DENSITY, an interpretation of 'more than one row');
  * visibility 5 km in the beach layer (the record: 'about 10 miles' above a low haze; LOOK.md asks for 1.5-2.5 km,
    but at 2-3.5 km a 200 m view from the bluff loses the rust of the hedgehogs and the brown of the sand);
  * wet_reach 1.9: the sand stays dark and saturated to 1.9 m above the water, i.e. over the whole frame, on a
    RISING tide (the reference's dark foreshore; in truth the upper flat had drained for six hours);
  * the strikes fall inside the frame although the bore points 18 degrees to its right (a gun that pointed along
    the lens axis would be an end-on blob), and the ones on sand are larger than life (x2; x1.15 in the sea) and every
    other round on the foreshore throws white water as if it had found a pool;
  * two bursts of 19 and 22 rounds: longer than the 5-10 rounds of the manual (forces.md);
  * f/32 on the 250 mm lens: a real f/4 would dissolve the gun 6 m from the lens altogether;
  * the Lafette painted dark grey, the sandbag gap in front of the muzzle;
  * every single position, pose and count on the sand is invented (seeded).
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
import shot

S = shot.Shot('r01', defaults=dict(t='08:00', shot_frames='1-96'))
import ok, world, world_props, craft, forts, people, motion, fx, look, battle, dressing, hardsurf

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25                       # LOOK.md: 90-degree shutter for battle
F0, F1 = S.f0, S.f1
FG_ONLY = S.get('fg_only', '0') == '1'
B = battle.Beach(T, seed=S.seed + 101, coll_prefix='r01')
SEA = B.sea
SITE_S = S.get('site_s', -1830.0, float)
SITE_D = S.get('site_d', -93.0, float)
AIM_S = SITE_S + S.get('aim_ds', 0.0, float)
AIM_D = S.get('aim_d', 116.0, float)
GUN_YAW = S.get('gun_yaw', 18.0, float)
MEN = S.get('men', 1.0, float)
DENSE = [(SITE_S - 70.0, SITE_S + 90.0, 1.0)]
world_props.set_density(DENSE)                              # before any man is put behind an obstacle


def burst_frames(txt):
    """'12-34,58-84' -> round frames at the MG 42's 20 rounds a second (forces.md)."""
    out = []
    for part in txt.split(','):
        a, b = (float(v) for v in part.split('-'))
        f = a
        while f <= b:
            out.append(round(f, 2))
            f += 24.0 / 20.0
    return out


BURSTS = S.get('bursts', '13-35,58-84')    # every 6th frame of a burst shows a flash (20 rounds/s under a 90-degree shutter)
ROUNDS = [f for f in burst_frames(BURSTS) if F0 <= f <= F1]

# ------------------------------------------------------------------------------------------- the gun position
px, py = B.xy(SITE_S, SITE_D)
ax, ay = B.xy(AIM_S, AIM_D)
aim = Vector((ax, ay, max(B.gz(ax, ay), SEA)))
VIEW = shot.compass(ax - px, ay - py)                       # the lens axis (compass)
FIRE = (VIEW + GUN_YAW) % 360.0                             # the bore
C_FORT = ok.collection('forts')
pit = forts.build('mg_pit', name='r01_mg_pit', coll=C_FORT, lod='hero')
forts.place(pit, px, py, fire_bearing=FIRE)
bpy.context.view_layer.update()
gun = pit.parts['mg42']
laf = pit.parts['lafette']
base_basis = gun.matrix_basis.copy()
ELEV = math.radians(S.get('gun_elev', -9.0, float))        # the flat is 10 degrees below the gun
gun.matrix_basis = base_basis @ Matrix.Rotation(ELEV, 4, 'X')
hardsurf.set_state([pit.root], dirt=0.7, wet=0.35)
hardsurf.set_state([gun, laf], dirt=0.3, wet=0.9)            # oiled, rained-on steel: near black


def darken_paint(root, k=0.4):
    """The Lafette comes in field grey, which the overcast lights to a pale olive box under the gun; the reference's
    tripod is near black.  Repaint THIS gun's mount dark grey (dunkelgrau, the pre-1943 equipment colour): every
    unlinked colour of its paint material is scaled by k, on a copy of the material so no other fort changes."""
    n = 0
    for ob in [root] + list(root.children_recursive):
        if ob.type != 'MESH':
            continue
        for slot in ob.material_slots:
            m = slot.material
            if m is None or 'feldgrau' not in m.name or m.get('r01_dark'):
                continue
            m = m.copy()
            m['r01_dark'] = 1
            slot.material = m
            for nd in m.node_tree.nodes:
                if nd.type == 'RGB':
                    c = nd.outputs[0].default_value
                    nd.outputs[0].default_value = (c[0] * k, c[1] * k, c[2] * k, c[3])
                    n += 1
                for inp in nd.inputs:
                    if inp.type == 'RGBA' and not inp.is_linked and 0.02 < max(inp.default_value[:3]) < 0.9:
                        c = inp.default_value
                        inp.default_value = (c[0] * k, c[1] * k, c[2] * k, c[3])
                        n += 1
    return n


n_dark = darken_paint(laf, S.get('mount_dark', 0.4, float))


def open_front(bags, half_angle=62.0):
    """The lens looks 10 degrees down past the gun: the sandbags in front of the muzzle would fill the lower half of
    the frame.  Take the bags of the front arc out (whole bags: the mesh is n vertices per bag) - a firing gap in
    the horseshoe, the gun fires through it."""
    n = int(bags.get('conform_rigid_n', 0))
    me = bags.data
    if not n or len(me.vertices) % n:
        bags.hide_render = True
        return 0
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', co)
    c = co.reshape(-1, n, 3).mean(axis=1)
    ang = np.degrees(np.arctan2(c[:, 0], c[:, 1]))          # 0 = +Y, the line of fire
    kill = np.abs(ang) < half_angle
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    dead = [bm.verts[i * n + j] for i in np.nonzero(kill)[0] for j in range(n)]
    bmesh.ops.delete(bm, geom=dead, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    bags['conform_rigid_n'] = 0
    return int(kill.sum())


n_open = open_front(pit.parts['bags'])
# the weed tufts forts plants on the pit's spoil: the ones between the lens and the beach go (out of focus they
# read as posts standing on the sand)
for ob in bpy.data.objects:
    if ob.get('fort_dress') and ob.type == 'MESH':
        Mo = pit.root.matrix_world.inverted() @ ob.matrix_world
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        dead = [v for v in bm.verts if abs(math.degrees(math.atan2((Mo @ v.co).x, (Mo @ v.co).y)) + GUN_YAW) < 50.0
                or (Mo @ v.co).y < -1.0]
        bmesh.ops.delete(bm, geom=dead, context='VERTS')
        bm.to_mesh(ob.data)
        bm.free()
bpy.context.view_layer.update()
gw = gun.matrix_world.translation.copy()                    # the receiver's mounting point
Mg = gun.matrix_world.copy()
bore = (Mg.to_3x3() @ Vector((0, 1, 0))).normalized()
gun_right = (Mg.to_3x3() @ Vector((1, 0, 0))).normalized()
muzzle = Mg @ Vector((0.0, 0.72, 0.005))
ground_pit = B.gz(px, py)
S.log(f'gun at s {SITE_S:.0f} d {SITE_D:.0f}: ground {ground_pit:.1f} m, receiver {gw.z:.1f} m (sea {SEA:+.2f}); lens axis '
      f'{VIEW:.0f} deg, bore {FIRE:.0f} deg; aim point {(aim - gw).length:.0f} m away, '
      f'{math.degrees(math.asin((gw.z - aim.z) / (aim - gw).length)):.1f} deg down; {n_open} front bags taken out; {n_dark} paint colours of the mount darkened')

# the gunner (Schuetze 1) standing in the deep part of the pit behind the gun: only his right shoulder and the edge of
# his helmet reach into the frame, dark and out of focus
C_CREW = ok.collection('crew')
Mp = pit.root.matrix_world.copy()
gpos = Vector(pit.info.get('gunner_pos', (0.0, -0.75, -0.85)))
g_off = S.get('gunner_off', '0.0,0.0,0.0', tuple)           # nudge (pit local: right, forward, up)
gl = Mp @ (gpos + Vector(g_off))
gunner = people.make_soldier('de_mg42_gunner', 7, lod='mid', coll=C_CREW, name='gunner', pose=None)
floor_z = gl.z
people.place(gunner, S.get('gunner_pose', 'stand_hunched'), (gl.x, gl.y), bearing=FIRE, ground_z=lambda x, y: floor_z)
people.set_state(gunner, wet=0.7, dirt=0.3, sand=0.0)
wpn = (gunner.get('weapon') or {}).get('obj')
if wpn is not None:                                         # his hands are on the Lafette's grips: no second gun
    for o in [wpn] + list(wpn.children_recursive):
        o.hide_render = True
        o.hide_viewport = True

# ------------------------------------------------------------------------------------------- camera: long lens over the gun
axis = (aim - gw).normalized()
c_right = axis.cross(Vector((0, 0, 1))).normalized()
c_up = c_right.cross(axis).normalized()
BACK = S.get('cam_back', 6.2, float)
cam_loc = gw - axis * BACK + c_right * S.get('cam_right', 0.21, float) + c_up * S.get('cam_up', 0.05, float)
tgt = cam_loc + axis * (aim - gw).length
LENS = S.get('lens', 250.0, float)
cam = S.camera('cam_r01', cam_loc, tgt, lens=LENS, fstop=S.get('fstop', 32.0, float),
               focus=(aim - cam_loc).length * S.get('focus_frac', 0.95, float))
cam.data.clip_start = 0.3
cgz = B.gz(cam_loc.x, cam_loc.y)
S.log(f'camera {BACK:.1f} m behind the gun, {cam_loc.z - cgz:.2f} m above the ground ({cgz:.1f} m), lens {LENS:.0f} mm; '
      f'frame at the gun {BACK * 36 / LENS:.2f} x {BACK * 20.25 / LENS:.2f} m, at the aim point '
      f'{(aim - cam_loc).length * 36 / LENS:.0f} x {(aim - cam_loc).length * 20.25 / LENS:.0f} m; a 1.8 m man there is '
      f'{100 * 1.8 * LENS / (aim - cam_loc).length / 20.25:.0f} % of the frame height')
_dep = math.asin(-axis.z)
_vf = math.atan(10.125 / LENS)
_h = cam_loc.z - aim.z
S.log(f'the frame runs from d {AIM_D - ((aim - cam_loc).length * math.cos(_dep) - _h / math.tan(_dep + _vf)):.0f} m (bottom) to '
      f'd {AIM_D + (_h / math.tan(_dep - _vf) - (aim - cam_loc).length * math.cos(_dep)):.0f} m (top) on the lens axis')
if cam_loc.z - cgz < 0.5:
    S.log('WARNING: the camera is less than 0.5 m above the ground')


def shake_env(f, tail=5.0):
    """0..1: how hard the gun is hammering at frame f (rises with the first round, dies away after the last)."""
    e = 0.0
    for r_ in ROUNDS:
        if r_ <= f:
            e = max(e, math.exp(-(f - r_) / tail) if f - r_ > 1.2 else 1.0)
    return e


# recoil: the gun buzzes on its cradle at 20 Hz (sub-frame keys so the motion blur shows it), the gunner's shoulder
# takes it, and the long lens - the cameraman is in the pit's spoil 6 m behind - shivers with every round
rs = random.Random(S.seed + 17)
base_rot = cam.rotation_euler.copy()
garm = gunner['armature']
g_loc0 = garm.location.copy()
f = float(F0)
while f <= F1 + 0.01:
    e = shake_env(f)
    ph = math.sin(2 * math.pi * 20.0 * f / 24.0)
    kick = Matrix.Translation((0.0, -0.006 * e * (0.5 + 0.5 * ph), 0.0)) @ \
        Matrix.Rotation(math.radians(0.5 * e * ph), 4, 'X') @ Matrix.Rotation(math.radians(0.25 * e * rs.uniform(-1, 1)), 4, 'Z')
    m = base_basis @ Matrix.Rotation(ELEV, 4, 'X') @ kick
    gun.location = m.translation
    gun.rotation_euler = m.to_euler()
    gun.keyframe_insert('location', frame=f)
    gun.keyframe_insert('rotation_euler', frame=f)
    garm.location = g_loc0 - Vector((bore.x, bore.y, 0)) * (0.004 * e * (0.5 + 0.5 * ph)) + Vector((0, 0, 0.002 * e * ph))
    garm.keyframe_insert('location', frame=f)
    if abs(f - round(f)) < 1e-6:
        a = math.radians(S.get('cam_shake', 0.035, float)) * e
        cam.rotation_euler = (base_rot.x + a * rs.uniform(-1, 1), base_rot.y + 0.3 * a * rs.uniform(-1, 1),
                              base_rot.z + 0.7 * a * rs.uniform(-1, 1))
        cam.keyframe_insert('rotation_euler', frame=f)
    f += 0.25
for ob in (gun, garm, cam):
    for fc in ok.fcurves(ob):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
shot.handheld(cam, amp_deg=S.get('handheld', 0.03, float), amp_m=0.003, seed=S.seed + 3, breathe=True)
sc.frame_set(F0)

def ground_at(u, v):
    """The point of the beach (or of the sea surface) under frame position (u, v): u 0 left .. 1 right, v 0 top .. 1
    bottom.  The flat is STAGED FOR THIS LENS (LOOK.md: knots, not scatter): the frame is only 25-35 m wide down
    there and the gun hides its lower left, so every group is put where the lens sees it."""
    d = (axis + c_right * ((u - 0.5) * 36.0 / LENS) + c_up * ((0.5 - v) * 20.25 / LENS)).normalized()
    z = aim.z
    p = cam_loc
    for _ in range(5):
        p = cam_loc + d * ((z - cam_loc.z) / d.z)
        z = max(B.gz(p.x, p.y), SEA)
    return p.x, p.y


def to_cam(x, y):
    return shot.compass(cam_loc.x - x, cam_loc.y - y)


fx.init(fps=24, t=T)
men_static = []
if not FG_ONLY:
    # --------------------------------------------------------------------------------------- the flat below
    wl = B.waterline(AIM_S)
    S.log(f'water edge at d {wl:.0f} m; hedgehog rows at d 117-121 / 126-130 / 139-142 / 148-152')
    KINDS = {'us_ranger': 0.50, 'us_116_rifleman': 0.34, 'us_bar_gunner': 0.06, 'us_engineer': 0.05, 'us_medic': 0.03,
             'us_officer': 0.02}                              # A, B/2nd Rangers on top of what is left of the 116th
    KINDS = {k: v for k, v in KINDS.items() if k in people.kinds()}
    half = S.get('patch_half', 22.0, float)
    cam_xy = (cam_loc.x, cam_loc.y)
    land = B.landward(AIM_S)
    rm = random.Random(S.seed + 7)
    # 1. knots behind the hedgehogs of the first row, in the wash at the water's edge (the upper middle of the frame)
    men_static += B.stage_flat(AIM_S - half, AIM_S + half, wl - 6.0, wl + 4.0, knots=int(round(7 * MEN)), loose=0,
                               cam=cam_xy, aim=(ax, ay), cone_deg=5.0, near=0.0, seed=1, runners=0.0, kinds=KINDS,
                               n_range=(5, 8))
    # 2. groups in the open round a man who is down (frame positions; the gun hides u < 0.45 below v 0.45)
    OPEN = ((0.60, 0.60, 6), (0.83, 0.70, 5), (0.56, 0.86, 5), (0.93, 0.50, 4), (0.30, 0.44, 4), (0.74, 0.93, 4))
    for k, (u, v, n_) in enumerate(OPEN[:int(round(len(OPEN) * min(MEN, 1.0)))]):
        x, y = ground_at(u, v)
        men_static += B.knot(x, y, n=n_, obstacle=None, casualty=True, lod='crowd', seed=40 + k, kinds=KINDS,
                             open_to=to_cam(x, y), name=f'open{k}')
    # 3. single men between them: the dead of the 116th and of the Rangers, men hugging the sand, crawling, on hands
    #    and knees, a few crouched or kneeling; in the shallows men wading in and bodies afloat
    obs_xy = [(o['x'], o['y']) for o in world_props.obstacles()
              if abs(o['s'] - AIM_S) < 60.0 and 60.0 < o['d'] < 200.0]
    placed = [(m['armature'].location.x, m['armature'].location.y) for m in men_static] + obs_xy
    n_loose = int(round(S.get('loose', 30, float) * MEN))
    k = tries = 0
    while k < n_loose and tries < n_loose * 40:
        tries += 1
        if rm.random() < 0.8:
            u, v = rm.uniform(0.42, 1.0), rm.uniform(0.40, 1.0)
        else:
            u, v = rm.uniform(0.0, 1.0), rm.uniform(0.20, 0.45)
        x, y = ground_at(u, v)
        if any((x - X) ** 2 + (y - Y) ** 2 < 1.7 ** 2 for X, Y in placed):
            continue
        dep = SEA - B.gz(x, y)
        w = rm.random()
        if dep > 0.75:
            continue
        if dep > 0.22:
            pose = 'float' if w < 0.35 else 'wade' if w < 0.7 else 'wade_high' if w < 0.85 else 'crouch'
        else:
            pose = 'dead' if w < 0.20 else 'dead_back' if w < 0.32 else 'prone_hug' if w < 0.50 else 'prone' if w < 0.60 \
                else 'crawl' if w < 0.72 else 'hands_knees' if w < 0.80 else 'wounded' if w < 0.87 else \
                'kneel_low' if w < 0.93 else 'crouch'
        dead = pose in ('dead', 'dead_back', 'float')
        brg = rm.uniform(0, 360) if dead else land + rm.gauss(0, 18)
        st = dict(wet=rm.uniform(0.86, 1.0), wet_z=SEA + 1.35, sand=0.0 if pose == 'float' else rm.uniform(0.5, 0.95),
                  blood=rm.uniform(0.6, 0.9) if dead and pose != 'float' else 0.0)
        m = B.man(battle._pick(KINDS, rm), rm.randrange(1 << 16), x, y, brg, pose, state=st, name=f'loose{k}')
        if pose in ('dead', 'dead_back') and rm.random() < 0.8:
            battle.blood_pool(x, y, rm.uniform(0.45, 0.8), B.gz, B.coll_men, seed=k, name=f'loose_bl{k}')
        placed.append((x, y))
        men_static.append(m)
        k += 1
    S.log(f'static men {len(men_static)} ({k} single)')
    # the disabled LCA among the outer obstacles, at the top edge of the frame; another under way far out
    lx, ly = ground_at(S.get('craft_u', 0.56, float), S.get('craft_v', 0.10, float))
    ls, ld = (float(v) for v in world.shore_sd(lx, ly))
    lca = B.craft('lca', ls, d=ld, lod='mid', yaw=S.get('craft_yaw', -24.0, float), ramp='down', number='LCA 1038')
    B.run_in('lca', AIM_S - 40.0, wl + 330.0, F0, F1, lod='far', spray=True)
    # 4. men still moving: bent double up the sand from the water's edge toward the shingle, through the right half
    #    of the frame; some of them are hit while the gun fires
    n_run = int(round(S.get('runners', 10, float) * MEN))
    if n_run > 0:
        FALL = dict(zones=dict(sand=S.get('fall', 0.3, float)), delay=dict(sand=30), frames=(F0 + 16, F1 - 16))
        g = B.flat_group(AIM_S, AIM_S + 10.0, n_run, d_start=wl + 2.0, d_goal=20.0, start=F0 - 330,
                         start_spread=340, seed=6, kinds=KINDS, fall=FALL, run=dict(run_loaded=0.3, sprint_crouched=0.7),
                         fatigue=0.2)
        g['path'] = [ground_at(0.70, 0.40), ground_at(0.76, 0.75), ground_at(0.80, 1.5)]
        g['lateral'] = S.get('run_lateral', 5.5, float)
        res = B.crowd([g], cam, (F0, F1), name='r01', preroll=340, lod='crowd', foot_lock=True)
        S.log(f'runners: {res["stats"]}')

# ------------------------------------------------------------------------------------------- world (built last)
if FG_ONLY:
    W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod, parts=('terrain', 'sea', 'sky', 'vegetation'))
else:
    W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                    air=dict(visibility_km=S.get('vis', 5.0, float), smoke=S.get('smoke', 0.12, float)),
                    pools=S.get('pools', 1.15, float), trample=S.get('trample', 0.6, float), obstacle_density=DENSE,
                    wet_reach=S.get('wet_reach', 1.9, float),    # the whole frame is the dark, saturated foreshore
                    swash=S.get('swash', 0.12, float))           # a quiet edge: no white band across the frame
S.log('world built')
pts = [o for o in (W.get('vegetation'), W.get('shingle'), W.get('trees')) if o is not None]
try:
    # the field of fire and the cameraman's line: grass and scrub cut from 9 m behind the gun down the slope
    Mi = pit.root.matrix_world.inverted()
    path = []
    for dist in (-BACK - 3.0, 0.0, 12.0, 40.0, 90.0):
        p = Mi @ (gw + axis * dist)
        path.append((p.x, p.y))
    pit.clearings.append(('path', path, S.get('clear_w', 9.0, float)))
    forts.clear_instances([o for o in pts if getattr(o, 'type', '') == 'MESH'], [pit], margin=2.0, keep_low=False)
except Exception as e:
    S.log(f'clear_instances skipped: {e}')

if not FG_ONLY:
    # churned sand where the boat teams crossed, and what they dropped
    try:
        world.add_trample([(AIM_S - 16.0, AIM_S + 18.0, 20.0, wl + 2.0, 0.9)])
    except Exception as e:
        S.log(f'add_trample skipped: {e}')
    CL = S.get('clutter', 4.0, float)
    n_cl = dressing.scatter(AIM_S - 40.0, AIM_S + 40.0, d0=40.0, d1=wl + 6.0, t=T, amount=CL, view=W['view'], far=320.0)
    # what a 250 mm lens still shows at 200 m: crates, ration cases, timber, raincoats, pale lifebelts
    big = {k: dressing.MIX[k] for k in dressing.LARGE if k in dressing.MIX}
    n_cl += dressing.scatter(AIM_S - 30.0, AIM_S + 30.0, d0=55.0, d1=wl + 4.0, t=T, amount=CL * 0.4, seed=3, kinds=big,
                             zones=('edge', 'flat', 'obstacles'), view=W['view'], far=320.0)
    S.log(f'clutter pieces {n_cl}')

    # --------------------------------------------------------------------------------------- fire and smoke
    def P(u, v):
        x, y = ground_at(u, v)
        return (x, y, max(B.gz(x, y), SEA))
    # burst 1 walks in from the right across the pools onto the men in the open; burst 2 comes down out of the
    # shallows between the hedgehogs onto a knot at the water's edge (frame positions, see ground_at)
    tg = [P(1.03, 0.92), P(0.82, 0.70), P(0.90, 0.20), P(0.68, 0.42)]
    hits = fx.mg_fire(tuple(muzzle), tg, F0, F1, 'mg42', water_z=SEA, seed=S.seed + 1, muzzle_dir=tuple(bore),
                      times=ROUNDS, walk=True, dispersion=0.7, range_dispersion=2.5, gas=False,
                      cases=tuple(Mg @ Vector((0.03, 0.0, -0.03))), right=tuple(gun_right), gun_ob=[gun, laf],
                      mist_every=2, flash_scale=S.get('flash', 0.3, float), flash_light=0.3,
                      tracer_every=int(S.get('tracer_every', 5, float)), impacts=False)
    # the strikes: x1.15 in the sea (x1.6 was tried: 3 m white needles), x2 on sand, x0.88 in the pools: at 200 m a true 0.5 m spray of wet sand is 3 % of
    # the frame height and the eye loses it
    K_W, K_S = S.get('strike_water', 1.15, float), S.get('strike_sand', 2.0, float)
    K_P = S.get('strike_pool', 0.88, float)
    for i, (hf, hp, surf) in enumerate(hits):
        dv = Vector(hp) - muzzle
        if surf != 'water' and i % 2 == 0:
            # the foreshore is a patchwork of sand and standing water: every other round on it finds a pool and
            # throws white water (smaller than in the sea: the sheet is centimetres deep), the others dark sand
            fx.impact(hp, hf, 'water', seed=i, scale=K_P, direction=(dv.x, dv.y, 0.0), mist=True)
            fx.impact(hp, hf, 'sand', seed=i, scale=K_S * 0.7, direction=(dv.x, dv.y, 0.0))
        else:
            fx.impact(hp, hf, surf, seed=i, scale=K_W if surf == 'water' else K_S, direction=(dv.x, dv.y, 0.0),
                      mist=i % 2 == 0)
    gas = S.get('gas', 0.35, float)
    if gas > 0:
        fx.muzzle_gas(tuple(muzzle), tuple(bore), ROUNDS, receiver=tuple(Mg @ Vector((0, -0.05, 0.05))), every=2, scale=gas)
    S.log(f'{len(ROUNDS)} rounds, {len(hits)} strikes: ' + ', '.join(sorted(set(h[2] for h in hits))))
    # the strongpoint's mortars work the same water (WN71: 2 x 8 cm mortars, defences.md)
    x, y = ground_at(0.22, 0.17)
    fx.mortar_burst((x, y, SEA), int(F0 + (F1 - F0) * 0.40), 'water', calibre=81)
    battle.breathe(men_static, F0, F1, seed=S.seed + 9,
                   flinch=sorted(set(int(h[0]) for h in hits[::6])) or None)
fx.finish()
S.log('fx done')

look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.0, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
S.finish()
