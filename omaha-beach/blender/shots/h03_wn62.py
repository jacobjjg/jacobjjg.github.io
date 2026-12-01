"""h03_wn62.py - hero test shot 3: behind an MG 42 crew in WN62, firing down onto Easy Red / Fox Green, 06:45.

  OMAHA_CACHE=/opt/omaha-cache /opt/bpy311/bin/python omaha-beach/blender/shots/h03_wn62.py -- \
      --out DIR [--quality preview|final] [--frames 1-144 | 20,60,100] [--res 640x360] [--samples 20]
      [--t 06:45] [--pit_s 2600] [--pit_d -165] [--aim_s 2560] [--fstop 4.0] [--pitch 6.5] [--cam_back 3.0 --cam_right 0.9 --cam_up 0.85 --cam_yaw_m 2.4] [--clear_w 32] [--exposure 0.4] [--flash 0.42] [--seed 0] [--save h03.blend]
      [--beach 1|0] [--men 1.0]

Brief
  WN62 (defences.json: 'spread up the bluff face from just above the beach road to the crest (c. 40-50 m)'; MG and
  mortar positions on the slope, two H669 casemates low down) fires down onto the first wave at 06:45.  Camera
  behind the MG 42 team in an open sandbagged pit on the slope (forts mg_pit): the gun on the parapet, the gunner's
  shoulders and helmet (Schuetze 1, standing - motion mg42_fire var 1, bursts of 5-10 rounds at 20 rounds/s,
  forces.md), his loader crouched at his left with the belt; tracers (1 in 5) going out over the beach; below, the
  tidal flat at half-tide with the first wave's craft at the water's edge, men on the flat and at the shingle, and
  the 7.5 cm casemates of WN62 lower on the slope.  50 mm, shallow depth of field on the gun.
  assault.md: Fox Green crowded under WN62 / WN61 (E/16, F/16, E/116 boats), Easy Red nearly empty at first.
Time: frame 1 = --t (06:45); sea -1.73 m MSL, water's edge ~224 m from the shingle (defences.json tide model).
Everything comes from the libraries; the beach population from battle.py (craft / people / motion).
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector, Matrix
import shot

S = shot.Shot('h03', defaults=dict(t='06:45', shot_frames='1-144'))
import ok, world, craft, forts, people, motion, fx, look, battle

T = S.t
SEA = world.sea_level(T)
sc = S.render_settings()
F0, F1 = S.f0, S.f1
PIT_S = S.get('pit_s', 2600.0, float)
PIT_D = S.get('pit_d', -165.0, float)
AIM_S = S.get('aim_s', 2560.0, float)          # where the gun points: the crowded Fox Green flat below WN62
B = battle.Beach(T, seed=S.seed + 62, coll_prefix='h03')
gz = B.gz

# ------------------------------------------------------------------------------------------- the MG pit on the slope
px, py = B.xy(PIT_S, PIT_D)
aim_d = B.waterline(AIM_S) - 40.0
ax, ay = B.xy(AIM_S, aim_d)
FIRE = shot.compass(ax - px, ay - py)
C_FORT = ok.collection('forts')
pit = forts.build('mg_pit', name='wn62_mg_pit', coll=C_FORT, lod='hero')
forts.place(pit, px, py, fire_bearing=FIRE)
# the gunner fires his own MG 42 off the parapet (motion mg42_fire var 1): the pit's Lafette-mounted gun goes
for key in ('lafette', 'mg42'):
    ob = pit.parts.get(key)
    if ob is not None:
        for o in [ob] + list(ob.children_recursive):
            o.hide_render = True
            o.hide_viewport = True
bpy.context.view_layer.update()
Mp = pit.root.matrix_world.copy()
fwd = Vector((math.sin(math.radians(FIRE)), math.cos(math.radians(FIRE)), 0.0))
left = Vector((-fwd.y, fwd.x, 0.0))
# parapet top in front of the gunner: highest sandbag vertex within 0.35 m of the line of fire, front arc
bags = pit.parts['bags']
Mb = bags.matrix_world
top = None
for v in bags.data.vertices:
    w = Mb @ v.co
    rel = w - Mp.translation
    if rel.dot(fwd) > 1.0 and abs(rel.dot(left)) < 0.35:
        if top is None or w.z > top.z:
            top = w.copy()
S.log(f'pit at s {PIT_S:.0f} d {PIT_D:.0f} z {Mp.translation.z:.1f}; fire bearing {FIRE:.0f}; '
      f'parapet top {top.z - Mp.translation.z:+.2f} m over the pit origin at {(top - Mp.translation).dot(fwd):.2f} m')

# ------------------------------------------------------------------------------------------- the crew
C_CREW = ok.collection('crew')
rz = math.radians(180.0 - FIRE)
gunner = people.make_soldier('de_mg42_gunner', 7, lod='hero', coll=C_CREW, rot_z=rz, name='gunner', pose=None)
act_g = motion.action(gunner, 'mg42_fire', var=1)
mg = motion.meta(act_g)
bp = Vector(mg['bipod_point'])                   # where the gun rests (armature space at frame 1)
Rz = Matrix.Rotation(rz, 4, 'Z')
garm = gunner['armature']
garm.location = top - (Rz @ bp) + Vector((0, 0, 0.01))
garm.rotation_euler = (0, 0, rz)
motion.play(gunner, act_g, start=F0 - 30, repeat=6)
motion.set_blur(gunner, 3)
floor_z = Mp.translation.z - 0.85
S.log(f'gunner feet at {garm.location.z - floor_z:+.2f} m over the pit floor')
loader = people.make_soldier('de_mg42_loader', 12, lod='hero', coll=C_CREW, name='loader', pose=None)
larm = loader['armature']
lpos = garm.location + left * 0.78 - fwd * 0.35
larm.location = (lpos.x, lpos.y, floor_z + 0.02)
larm.rotation_euler = (0, 0, math.radians(180.0 - FIRE + 18.0))
people.pose(loader, 'crouch', hold='sling', aim=(-20.0, -4.0), ground=True, ground_z=floor_z + 0.02)
for s_, w in ((gunner, 0.25), (loader, 0.3)):
    people.set_state(s_, wet=0.1, dirt=0.45, sand=0.15)

# ------------------------------------------------------------------------------------------- camera: behind the gun
bpy.context.view_layer.update()
wob = gunner['weapon']['obj'] if gunner.get('weapon') else None
sc.frame_set(F0)
recv = (wob.matrix_world @ Vector((0, 0.0, 0.03))) if wob else top + Vector((0, 0, 0.1))
# a man crouched on the pit's rear spoil behind the gunner's right shoulder, looking down past the gun: the gun and
# the gunner's helmet in the lower left third, the flat and the craft line across the middle (placed relative to
# the gun at frame F0: back / right / up from the receiver, pitch below the horizon, yaw toward the gun)
gw = (garm.matrix_world @ garm.pose.bones['ctl_weapon'].matrix).translation.copy()
right = -left
cam_loc = gw - fwd * S.get('cam_back', 3.0, float) + right * S.get('cam_right', 0.9, float) + \
    Vector((0, 0, S.get('cam_up', 0.85, float)))
pitch = math.radians(S.get('pitch', 6.5, float))
tgt = gw + fwd * 12.0 - right * S.get('cam_yaw_m', 2.4, float)
hd = (Vector((tgt.x, tgt.y, 0)) - Vector((cam_loc.x, cam_loc.y, 0))).length
tgt.z = cam_loc.z - math.tan(pitch) * hd
focus = (gw + fwd * 0.25 - cam_loc).length + S.get('focus_add', 0.6, float)      # receiver / feed tray
cam = S.camera('cam_h03', cam_loc, tgt, lens=S.get('lens', 50.0, float), fstop=S.get('fstop', 4.0, float),
               focus=focus)
aim_pt = Vector((ax, ay, SEA))
shot.handheld(cam, amp_deg=0.25, amp_m=0.006, seed=S.seed + 3, breathe=True)
S.log(f'focus {focus:.2f} m')
hs_ = __import__('hardsurf')
hs_.set_state([pit.root], dirt=0.75, wet=0.25)          # trodden earth and mud on the bags

# WN62's two H669 casemates low on the slope (defences.json WN62: 7.5 cm guns in H669, flanking) and wire
C_F2 = ok.collection('wn62')
for k, (ds, dd, brg_off) in enumerate(((-40.0, -40.0, 0.0), (60.0, -32.0, 0.0))):
    cx, cy = B.xy(PIT_S + ds, dd)
    cf = forts.build('h669', name=f'wn62_h669_{k}', coll=C_F2, lod='mid', sea_side='right', damage='intact')
    forts.place(cf, cx, cy, fire_bearing=(B.landward(PIT_S) + 180.0 + 68.0) % 360.0)
for k in range(3):
    wx, wy = B.xy(PIT_S - 30 + k * 28, -95.0)
    wr = forts.build('wire', name=f'wn62_wire_{k}', coll=C_F2, lod='mid', style='apron', length=26.0)
    forts.place(wr, wx, wy, fire_bearing=B.landward(PIT_S) + 90.0)
S.log('forts placed')

# ------------------------------------------------------------------------------------------- the beach below
fx.init(fps=24, t=T)                    # before any craft: run_in() wires its bow spray into fx
MEN = S.get('men', 1.0, float)
if S.get('beach', '1') != '0':
    wl = {s: B.waterline(s) for s in (2100, 2300, 2500, 2700, 2900)}
    S.log(f'water edge d by s: {wl}')
    rr = random.Random(S.seed + 9)
    boats = []
    # the first wave on Fox Green / east Easy Red (E/16, F/16, E/116: LCVPs), grounded at the edge, ramps down
    for k, s_ in enumerate((2235, 2290, 2350, 2420, 2470, 2530, 2590, 2650, 2700, 2770, 2840)):
        c = B.craft('lcvp', s_ + rr.uniform(-8, 8), lod='mid', yaw=rr.uniform(-14, 14),
                    ramp='down' if k % 4 else 'up', burning=0.9 if k in (3, 8) else 0.0,
                    broach=rr.uniform(-6, 6) if k in (3, 8) else 0.0, number=f'PA{26 + k % 3}-{10 + k}')
        boats.append(c)
    # 741st tanks landed by LCT (2 of the DDs swam in, 3 landed from an LCT; assault.md) and an LCT burning
    B.craft('lct5', 2560.0, lod='mid', yaw=-8.0, ramp='down', tanks=2, tank_kind='sherman_dd', burning=0.0)
    B.craft('lct5', 2900.0, lod='mid', yaw=12.0, ramp=-30.0, tanks=3, burning=1.0)
    for k, s_ in enumerate((2480.0, 2620.0)):
        B.craft('sherman', s_, d=B.waterline(s_) - 20.0 - 15 * k, lod='mid', yaw=-40.0 + 70 * k,
                number=f'741 A-{k + 3}')
    # the run-in: the next wave off shore
    for k in range(6):
        s_ = 2150 + k * 140 + rr.uniform(-30, 30)
        B.run_in('lcvp', s_, B.waterline(s_) + 260 + rr.uniform(0, 300), F0, F1, lod='far', spray=True,
                 number=f'PA45-{k + 1}')
    # men: pinned at the shingle (crowded on Fox Green, a few on Easy Red), casualties at the edge
    B.shingle_line(2560, 2900, int(90 * MEN), seed=1)
    B.shingle_line(2150, 2560, int(25 * MEN), seed=2)
    B.casualties(2200, 2900, int(70 * MEN), 0.0, B.waterline(2500) + 5.0, seed=3)
    # men crossing the flat and leaving the craft (animated crowd, all crowd LOD at this distance)
    FALL = dict(zones=dict(deep=0.1, shallow=0.12, sand=0.12), delay=dict(deep=30, shallow=40, sand=60))
    groups = [B.flat_group(2580, 2860, int(40 * MEN), start=F0 - 140, start_spread=200, seed=4, fall=FALL),
              B.flat_group(2250, 2500, int(14 * MEN), start=F0 - 100, start_spread=200, seed=5, fall=FALL)]
    for k, c in enumerate(boats):
        if c.info['battle']['burning'] or k % 4 == 0:
            continue
        groups.append(B.boat_group(c, count=int(14 * MEN) or 1, exit=F0 - 40 + k * 9, seed=10 + k, fall=FALL))
    # 250-600 m below the camera: the foot-lock pass is invisible at this distance (--footlock 1 forces it)
    res = B.crowd(groups, cam, (F0, F1), name='h03', preroll=60, lod='crowd', foot_lock=S.get('footlock', '0') == '1')
    S.log(f'crowd: {res["stats"]}; static men {len(B.static_men)}')

# ------------------------------------------------------------------------------------------- world
# built last: with terrain / sea / instancers in the scene every depsgraph update in people / craft re-evaluates them
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod)
S.log('world built')
pts = [o for o in (W.get('vegetation'), W.get('shingle'), W.get('trees')) if o is not None]
try:
    # the field of fire: everything (grass included) trampled or cut in front of the parapet, and the dune grass and
    # scrub cut down the slope toward the beach (defences.md: fields of fire cleared; otherwise the 1 m marram band at
    # the foot of the slope hides the whole flat from a pit this low)
    pit.clearings.append(('path', [(0.0, 2.0), (0.0, 80.0), (0.0, 190.0)], S.get('clear_w', 32.0, float)))
    forts.clear_instances([o for o in pts if getattr(o, 'type', '') == 'MESH'], [pit], margin=2.0, keep_low=False)
except Exception as e:
    S.log(f'clear_instances skipped: {e}')

# ------------------------------------------------------------------------------------------- fire, smoke
wob_m = gunner['weapon']
muzzle = wob.matrix_world @ Vector(wob_m.get('muzzle', (0, 0.77, 0))) if wob else top + fwd * 0.8
period = mg['frames'][1] - mg['frames'][0] if mg.get('frames') else 144
rounds = []
for rep in range(6):
    for e in motion.events(gunner, act_g):
        if e.get('type') == 'mg42_round':
            f = e['frame'] - 1 + (F0 - 30) + rep * period
            if F0 <= f <= F1:
                rounds.append(f)
targets = [Vector((*B.xy(AIM_S + ds, aim_d + dd), 0)) for ds, dd in ((-30, 20), (25, 35), (60, -10), (-10, 60))]
for tg in targets:
    tg.z = max(gz(tg.x, tg.y), SEA)
fx.mg_fire(tuple(muzzle), targets, F0, F1, 'mg42', water_z=SEA, seed=S.seed + 1, times=rounds,
           muzzle_dir=tuple(fwd + Vector((0, 0, -0.1))), flash_scale=S.get('flash', 0.42, float), flash_light=0.3)
S.log(f'{len(rounds)} rounds from the hero gun')
# other WN62 / WN61 guns: tracer streams from left and right, mortar and 7.5 cm bursts on the flat
for k, (ds, dd, tgs) in enumerate(((120.0, -150.0, 2700.0), (-90.0, -260.0, 2450.0), (330.0, -40.0, 2800.0))):
    gp = shot.world_point(PIT_S + ds, dd, 1.0)
    tg = [shot.world_point(tgs + j * 25.0, B.waterline(tgs) - 20.0 - j * 12.0, 0.0) for j in range(4)]
    fx.mg_fire(tuple(gp), [tuple(t_) for t_ in tg], F0, F1, 'mg42', water_z=SEA, seed=S.seed + 10 + k,
               flashes=k != 1)
rb = random.Random(S.seed + 4)
for k in range(5):
    s_ = rb.uniform(2250, 2900)
    d_ = rb.uniform(20, B.waterline(s_) + 30)
    p = shot.world_point(s_, d_, 0.0)
    wet = B.depth(s_, d_) > 0.1
    if wet:
        p.z = SEA
    fx.shell_burst(tuple(p), int(rb.uniform(F0 + 5, F1 - 10)), 'water' if wet else 'sand',
                   calibre=81 if k % 2 else 75, seed=S.seed + 20 + k)
B.smoke(F0, F1, height=170.0)
fx.grass_fire_smoke(PIT_S - 700.0, PIT_S - 250.0, F0, F1, density=0.8, spacing=110.0, seed=S.seed + 5)
fx.finish()
S.log('fx done')

look.setup(sc, exposure=S.get('exposure', 0.4, float))   # 06:45 under the overcast: lift the dark slope a little
world.set_time(T)
S.finish()
