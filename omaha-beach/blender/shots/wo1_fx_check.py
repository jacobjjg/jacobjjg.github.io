"""Effects at real shot distances (round-2 check).  Three views, each rendered at a few frames:
  A  seaward from the hedgehog line (as the reviewer's v1_world_fx): a 105 mm water column at ~125 m, MG 42 strikes
     on the sand at 20 m and on the water at ~60 m and ~150 m, a 105 mm sand burst at ~55 m, a burning vehicle beyond.
  B  the burning vehicle's oil plume from 600 m along the beach (the plume must bend downwind and rise 150-300 m).
  C  a muzzle flash / flames next to the camera (fx light must not flood the sand).
  D  the 105 mm sand burst from ~65 m, side on (ground-tied skirt, stem and cap).

  OMAHA_CACHE=... python wo1_fx_check.py -- --out DIR [--views A,B,C] [--frames 30,40,60] [--res 640x360]
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import ok, world, look, fx

A = ok.args()
OUT = A.get('out', '/tmp/omaha/wo1'); os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
VIEWS = A.get('views', 'A,B,C,D').split(',')
FR = [int(v) for v in A.get('frames', '30,40,60').split(',')]
T = '06:50'
ok.reset(); sc = bpy.context.scene
ok.render_setup(res=RES, samples=int(A.get('samples', 20)), preview=True, motion_blur=True, frames=(1, 120))
sc.cycles.device = 'CPU'; sc.cycles.volume_step_rate = 4.0; sc.cycles.volume_bounces = 2


def P(s, d, h=0.0, water=False):
    x, y = world.shore_xy(s, d); x, y = float(x), float(y)
    return Vector((x, y, (world.sea_level(T) if water else world.ground_z(x, y)) + h))


wl = world.waterline_distance(T)
camA = ok.camera('camA', P(-300, 110, 1.5), P(-300, 260, 3), lens=24)
camB = ok.camera('camB', P(300, 820, 3.0, True), P(-120, 60, 70), lens=28)        # across the wind
camC = ok.camera('camC', P(-296, 118, 1.2), P(-290, 128, 0.6), lens=30)
camD = ok.camera('camD', P(-330, 140, 1.7), P(-268, 160, 5.0), lens=35)            # the sand burst at ~65 m
for c in (camA, camB, camC, camD):
    c.data.clip_end = 60000
world.build(camera=camA, frames=(1, 120), t=T, lod='preview', parts=('terrain', 'sea', 'sky', 'obstacles'),
            radius={'obstacles': 900})
fx.init(fps=24, t=T)
fx.shell_burst(P(-268, 160), 24, 'sand', 105)
fx.shell_burst(P(-360, wl + 30, 0, True), 30, 'water', 105)
fx.mg_fire(P(-250, -150, 30), [P(-306 + i * 2, 128 + (i % 3) * 3) for i in range(5)], 1, 100, 'mg42',
           water_z=world.sea_level(T), seed=1)
fx.mg_fire(P(-250, -150, 30), [P(-290 + i * 4, wl + 15) for i in range(4)], 1, 100, 'mg42',
           water_z=world.sea_level(T), seed=2)
fx.mg_fire(P(-250, -150, 30), [P(-330 + i * 6, wl + 100) for i in range(4)], 1, 100, 'mg42',
           water_z=world.sea_level(T), seed=3, flashes=False)
fx.smoke_column(P(-200, wl - 10), 1, 120, 'oil')
fx.muzzle_flash(P(-291, 126, 0.45), (0.2, 1, 0.05), list(range(10, 110)), 'rifle')
fx.fire_flicker(P(-289, 129, 0.0), 1, 120, size=0.6)
fx.finish()
look.setup(sc)
world.set_time(T)
for v in VIEWS:
    sc.camera = {'A': camA, 'B': camB, 'C': camC, 'D': camD}[v]
    for f in (FR if v != 'B' else FR[-1:]):
        ok.render_still(os.path.join(OUT, f'fxc_{v}_{f:03d}.png'), frame=f)
print('DONE')
