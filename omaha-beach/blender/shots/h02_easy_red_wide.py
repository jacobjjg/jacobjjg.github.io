"""h02_easy_red_wide.py - hero test shot 2: Easy Red and Fox Green at about 07:00, from 150 m up and 400 m out.

  OMAHA_CACHE=/opt/omaha-cache /opt/bpy311/bin/python omaha-beach/blender/shots/h02_easy_red_wide.py -- \
      --out DIR [--quality preview|final] [--frames 1-192 | 1,96,190] [--res 640x360] [--samples 20]
      [--t 07:00] [--cam_s 3250] [--out_m 400] [--alt 150] [--tgt_s 2650 --tgt_d 40] [--ships auto|initial|close]
      [--smoke_h 120] [--smoke_dens 0.03] [--footlock 1]
      [--men 1.0] [--seed 0] [--save h02.blend]

Brief
  The big picture of the assault at H+30 (assault.md section 2 - 'the single most important thing for the animation
  to show'): the first waves drifted east, so at 07:00 Easy Red, the longest sector, had only a handful of assault
  infantry while Fox Green was overcrowded under WN61 / WN62; G/16 and H/16 are landing on Easy Red now (07:00),
  K and M/16 on Fox Green.  Dozens of craft: LCVPs grounded at the water's edge and on the run-in, LCTs that landed
  the 741st's tanks (27 of its 29 DDs sank; a few tanks on the beach, some burning), LCI(L)s coming in (they beached
  from 07:30), burning craft; hundreds of men pinned at the shingle (Fox Green crowded, Easy Red nearly empty), the
  dead and wounded at the water's edge, men crossing the flat; the obstacles awash in the rising tide (half-tide
  07:00: water's edge ~205 m from the shingle); the bluff with grass-fire smoke and the E-1 (Ruquet) and E-3
  (Colleville) draws; destroyers off shore (forces.md: they held fire over the beach after 06:25 and closed in from
  about 08:00, ordered in at 09:50 - --ships auto puts them at their initial stations before 08:00 and moves them to
  the close-in stations by 09:50; stations are estimates, forces.json ships[].positions, low confidence).
  Camera: 35 mm, 150 m above the sea and ~400 m off the water's edge east of Fox Green, looking west-south-west down
  the beach (E-3 near, E-1 far), a slow drift west.
Everything comes from the libraries (world, craft, forts, people / motion via battle.py, fx, look).
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('h02', defaults=dict(t='07:00', shot_frames='1-192'))
import ok, world, craft, forts, fx, look, battle

T = S.t
TMIN = world.minutes(T)
SEA = world.sea_level(T)
sc = S.render_settings()
F0, F1 = S.f0, S.f1
MEN = S.get('men', 1.0, float)
B = battle.Beach(T, seed=S.seed + 2, coll_prefix='h02')
rr = random.Random(S.seed + 70)

# ------------------------------------------------------------------------------------------- camera
CAM_S = S.get('cam_s', 3250.0, float)
OUT_M = S.get('out_m', 400.0, float)
ALT = S.get('alt', 150.0, float)
TGT_S = S.get('tgt_s', 2650.0, float)
TGT_D = S.get('tgt_d', 40.0, float)          # aim at the Fox Green flat: E-3 lower left, E-1 at the far right edge
wl_cam = B.waterline(CAM_S)
c0 = shot.world_point(CAM_S, wl_cam + OUT_M, ALT, 'abs')
c1 = shot.world_point(CAM_S - 40.0, wl_cam + OUT_M - 10.0, ALT - 2.0, 'abs')
t0 = shot.world_point(TGT_S, TGT_D, 0.0)
t1 = shot.world_point(TGT_S - 45.0, TGT_D, 0.0)
cam = S.camera('cam_h02', c0, t0, lens=S.get('lens', 35.0, float))
shot.drift(cam, F0, F1, loc1=c1, target0=t0, target1=t1, ease=True)
shot.handheld(cam, amp_deg=0.06, amp_m=0.05, seed=S.seed + 2, breathe=False)       # helicopter-steady float
S.log(f'camera {tuple(round(v) for v in c0)} -> target {tuple(round(v) for v in t0)}; water edge at cam s: d {wl_cam:.0f}')

# ------------------------------------------------------------------------------------------- defences
C_FORT = ok.collection('forts')
sea_brg = lambda s: (B.landward(s) + 180.0) % 360.0
along_e = lambda s: (B.landward(s) - 90.0) % 360.0             # compass bearing toward +s (east along the beach)
along_w = lambda s: (B.landward(s) + 90.0) % 360.0
for name, kind, lm, brg, kw in (('wn61_h677', 'h677', 'WN61', along_w(2950), dict(sea_side='right')),
                                ('wn62_h669a', 'h669', 'WN62', along_w(2614), dict(sea_side='right')),
                                ('wn65_h667', 'h667', 'WN65', along_e(1267), dict(sea_side='left'))):
    f = forts.build(kind, name=name, coll=C_FORT, lod='far', damage='scorched', **kw)
    forts.place_at(f, lm, fire_bearing=brg)
S.log('forts placed')

# ------------------------------------------------------------------------------------------- craft
fx.init(fps=24, t=T)                    # before any craft: run_in() wires its bow spray into fx
# Fox Green (s > 2730) crowded, east Easy Red with the 07:00 wave landing now, west Easy Red nearly empty
boats = []
# few fires, in the middle distance: every oil fire is a 100-300 m plume bent inland by the NW wind; more than three or
# four between the lens and the bluff wall off the whole beach (first h02 preview)
n_burn = 0
for k in range(int(30 * min(1.0, MEN + 0.4))):
    u = rr.random()
    s_ = rr.uniform(2650, 3350) if u < 0.55 else rr.uniform(2150, 2650) if u < 0.85 else rr.uniform(1350, 2150)
    # burning boats mostly further west, so their smoke sits in the middle distance instead of walling off the lens
    burning = 1.0 if (n_burn < 2 and 1900 < s_ < 2500 and rr.random() < 0.35) else 0.0
    n_burn += int(burning > 0)
    ramp = 'down' if rr.random() < 0.75 else 'up'
    c = B.craft('lcvp', s_, d=None if rr.random() < 0.8 else B.waterline(s_) + rr.uniform(15, 60), lod='far',
                yaw=rr.gauss(0, 12) + (rr.choice((-70, 70)) if burning else 0), ramp=ramp, burning=burning,
                broach=rr.uniform(-12, 12) if burning else 0.0, number=f'PA{26 + k % 4}-{k + 1}')
    boats.append(c)
for k, (s_, burning, tanks) in enumerate(((2860.0, 0.0, 2), (2480.0, 0.0, 0), (3150.0, 0.0, 1), (1960.0, 0.0, 3),
                                         (2280.0, 1.0, 2))):
    B.craft('lct5', s_, lod='far', yaw=rr.gauss(0, 10), ramp='down' if not burning else -40.0, tanks=tanks,
            tank_kind='sherman_wading', burning=burning)
for k in range(2):                                     # gap assault teams' LCMs working the outer obstacles
    s_ = 2300.0 + k * 520.0
    B.craft('lcm3', s_, d=B.waterline(s_) + 12.0, lod='far', yaw=rr.gauss(0, 15), ramp='down')
for k in range(int(7 * min(1.0, MEN + 0.3))):        # 741st tanks on the sand; some knocked out and burning
    s_ = rr.uniform(1900, 3200)
    burning = 1.0 if k == 3 else 0.0
    B.craft('sherman' if k % 4 else 'sherman_dd', s_, d=B.waterline(s_) - rr.uniform(10, 70), lod='far',
            yaw=rr.uniform(-60, 60), burning=burning, **({'screen': 0.0} if k % 4 == 0 else {}))
# the 07:00 wave on the run-in (G/16 and H/16 to Easy Red) and LCI(L)s coming in behind (they beached from 07:30)
for k in range(int(14 * min(1.0, MEN + 0.3))):
    s_ = rr.uniform(1500, 2700)
    B.run_in('lcvp', s_, B.waterline(s_) + 80 + k * 45 + rr.uniform(0, 60), F0, F1, lod='far', yaw=rr.gauss(0, 6),
             number=f'PA45-{k + 1}')
for k in range(3):
    s_ = 1700 + k * 450
    B.run_in('lci', s_, B.waterline(s_) + 900 + k * 260, F0, F1, lod='far', yaw=rr.gauss(0, 5), spray=True,
             number=str(85 + k))
# destroyers: initial stations before 08:00, close-in stations by 09:50 (forces.md 1.3)
mode = S.get('ships', 'auto')
w_close = 0.0 if mode == 'initial' else 1.0 if mode == 'close' else max(0.0, min(1.0, (TMIN - 480) / 110.0))
for sid, hull in (('doyle', 'DD-494'), ('emmons', 'DD-457'), ('frankford', 'DD-497'), ('harding', 'DD-625'),
                  ('carmick', 'DD-493'), ('mccook', 'DD-496')):
    xa, ya, ha = craft.station(sid, 'initialStation')
    xb, yb, hb = craft.station(sid, 'closeInStation')
    x = xa + (xb - xa) * w_close; y = ya + (yb - ya) * w_close
    c = craft.build('destroyer', name=sid, coll=B.coll_craft, lod='far', hull_no=hull)
    craft.place(c, x, y, (ha + 90.0) % 360.0, z=SEA)               # broadside to the beach, guns trained in
    craft.to_sea(c)
S.log(f'craft: {len(B.crafts)} (+ destroyers at {w_close:.2f} of the way to the close-in stations)')

# ------------------------------------------------------------------------------------------- men
B.shingle_line(2700, 3380, int(220 * MEN), seed=1)              # Fox Green: crowded at the shingle
B.shingle_line(2150, 2700, int(45 * MEN), seed=2)               # east Easy Red: thin
B.shingle_line(1300, 2150, int(10 * MEN), seed=3)               # west Easy Red: a handful (Spalding's section)
B.casualties(2100, 3380, int(110 * MEN), -2.0, B.waterline(2700) + 4.0, seed=4)
B.casualties(1300, 2100, int(15 * MEN), -2.0, B.waterline(1800) + 4.0, seed=5)
FALL = dict(zones=dict(ramp=0.06, deep=0.08, shallow=0.1, sand=0.12), delay=dict(deep=30, shallow=40, sand=80))
groups = [B.flat_group(2750, 3300, int(60 * MEN), start=F0 - 200, start_spread=260, seed=6, fall=FALL),
          B.flat_group(2200, 2700, int(25 * MEN), start=F0 - 160, start_spread=260, seed=7, fall=FALL)]
k = 0
for c in boats:
    bt = c.info['battle']
    if bt['burning'] or bt['d'] > B.waterline(bt['s']) + 12 or c.pivots['ramp'].rotation_euler.x > -0.5:
        continue
    groups.append(B.boat_group(c, count=int(16 * MEN) or 1, exit=F0 - 60 + (k % 6) * 30, seed=20 + k, fall=FALL))
    k += 1
    if k >= int(9 * MEN) + 1:
        break
# men are 3-15 px tall even at 4K from here: the foot-lock pass (40% of the crowd time) cannot be seen
res = B.crowd(groups, cam, (F0, F1), name='h02', preroll=60, lod='crowd', foot_lock=S.final and S.get('footlock', '0') == '1')
S.log(f'crowd: {res["stats"]}; static men {len(B.static_men)}')

# ------------------------------------------------------------------------------------------- world
# built last: with terrain / sea / instancers in the scene every depsgraph update in people / craft re-evaluates them
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod if S.final else 'overview',
                radius={'obstacles': 4000})
S.log('world built')

# ------------------------------------------------------------------------------------------- fire and smoke
B.smoke(F0, F1, height=S.get('smoke_h', 120.0, float), dens=S.get('smoke_dens', 0.03, float))
fx.grass_fire_smoke(1250.0, 2650.0, F0, F1, density=1.0, spacing=120.0, seed=S.seed + 3)
for k, (lm, ds, tgts) in enumerate((('WN62', 0.0, 2850.0), ('WN61', 0.0, 2700.0), ('WN64', 0.0, 2050.0),
                                    ('WN65', 0.0, 1700.0))):
    x, y = world.landmark(lm)
    gp = (x, y, B.gz(x, y) + 1.0)
    tg = [shot.world_point(tgts + j * 30.0, B.waterline(tgts) - 30.0 - j * 25.0, 0.0) for j in range(4)]
    fx.mg_fire(gp, [tuple(t_) for t_ in tg], F0, F1, 'mg42', water_z=SEA, seed=S.seed + 10 + k, flashes=False)
for k in range(9):
    s_ = rr.uniform(1500, 3300)
    d_ = rr.uniform(-10, B.waterline(s_) + 120)
    p = shot.world_point(s_, d_, 0.0)
    wet = B.depth(s_, d_) > 0.1
    if wet:
        p.z = SEA
    fx.shell_burst(tuple(p), int(rr.uniform(F0, F1 - 20)), 'water' if wet else 'sand', calibre=105 if k % 3 else 81,
                   seed=S.seed + 30 + k)
fx.finish()
S.log('fx done')

look.setup(sc)
world.set_time(T)
S.finish()
