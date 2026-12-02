"""r01_mg_view.py - reference-matched shot 1: over an MG 42 on its Lafette, down onto the tidal flat (08:00).

Reference frame: LOOK.md "R1 - the machine gun's view" (a long lens over the gun, the gun soft in the foreground,
the flat filling the frame: hedgehogs standing in the shallows, sheets of water on the sand, men crouched, crawling
and lying among them, a landing craft at the top edge; cold blue-grey, heavy grain).

  OMAHA_CACHE=... python omaha-beach/blender/shots/r01_mg_view.py -- --out DIR [--quality preview|final]
      [--stills 1] [--res 960x540] [--samples 32] [--t 08:00] [--site_s -1820] [--site_d -58] [--aim_ds 95]
      [--aim_d 92] [--lens 110] [--fstop 4] [--cam_back 3.4] [--cam_up 0.42] [--cam_right 0.22] [--men 1.0]
      [--save r01.blend]

History: at 08:00 the rising tide (sea +0.4 m) has reached the hedgehog line 119 m from the shingle (world_props
BANDS); the bluff at Dog Green (s -1820) comes down to within 60 m of the shingle, so a gun on its lower slope looks
down on the flat at 80-180 m, firing obliquely along the beach as the WN72 / WN73 guns did (defences.md: enfilade).
Graded with tools/grade.py (the render itself stays neutral).
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('r01', defaults=dict(t='08:00', shot_frames='1-96'))
import ok, world, craft, forts, people, motion, fx, look, battle

T = S.t
sc = S.render_settings()
F0, F1 = S.f0, S.f1
B = battle.Beach(T, seed=S.seed + 101, coll_prefix='r01')
SEA = B.sea
SITE_S = S.get('site_s', -1820.0, float)
SITE_D = S.get('site_d', -58.0, float)
AIM_S = SITE_S + S.get('aim_ds', 95.0, float)
AIM_D = S.get('aim_d', 92.0, float)
MEN = S.get('men', 1.0, float)

# ------------------------------------------------------------------------------------------- the gun position
px, py = B.xy(SITE_S, SITE_D)
ax, ay = B.xy(AIM_S, AIM_D)
FIRE = shot.compass(ax - px, ay - py)
fwd = Vector((math.sin(math.radians(FIRE)), math.cos(math.radians(FIRE)), 0.0))
right = Vector((fwd.y, -fwd.x, 0.0))
C_FORT = ok.collection('forts')
pit = forts.build('mg_pit', name='r01_mg_pit', coll=C_FORT, lod='hero')
forts.place(pit, px, py, fire_bearing=FIRE)
bpy.context.view_layer.update()
gun = pit.parts.get('mg42')
laf = pit.parts.get('lafette')
gw = (gun or laf or pit.root).matrix_world.translation.copy()
S.log(f'gun at s {SITE_S:.0f} d {SITE_D:.0f} z {gw.z:.1f} (sea {SEA:.2f}); fire bearing {FIRE:.0f}; '
      f'aim point {(Vector((ax, ay, 0)) - Vector((px, py, 0))).length:.0f} m away')
__import__('hardsurf').set_state([pit.root], dirt=0.7, wet=0.35)

# ------------------------------------------------------------------------------------------- camera: long lens over the gun
aim = Vector((ax, ay, max(B.gz(ax, ay), SEA)))
cam_loc = gw - fwd * S.get('cam_back', 3.4, float) + right * S.get('cam_right', 0.22, float) + \
    Vector((0, 0, S.get('cam_up', 0.42, float)))
cam = S.camera('cam_r01', cam_loc, aim, lens=S.get('lens', 110.0, float), fstop=S.get('fstop', 4.0, float),
               focus=(aim - cam_loc).length * 0.8)
shot.handheld(cam, amp_deg=0.12, amp_m=0.004, seed=S.seed + 3, breathe=True)

# ------------------------------------------------------------------------------------------- the flat below
fx.init(fps=24, t=T)
rr = random.Random(S.seed + 7)
wl = B.waterline(AIM_S)
S.log(f'water edge at d {wl:.0f} m; hedgehog line at d 119 / 150')
KINDS = {'us_116_rifleman': 0.62, 'us_engineer': 0.14, 'us_bar_gunner': 0.08, 'us_medic': 0.05, 'us_officer': 0.04,
         'us_radioman': 0.03, 'us_ranger': 0.04}


def pick(r):
    u = r.random() * sum(KINDS.values())
    for k, w in KINDS.items():
        u -= w
        if u <= 0:
            return k
    return 'us_116_rifleman'


land = B.landward(AIM_S)
# men in knots behind the hedgehogs and on the sand in front of the water's edge (the frame is about 35 m wide at
# the aim point): crouched and prone behind steel, crawling, a few up and running, the dead and wounded between
n_men = int(70 * MEN)
knots = [(AIM_S + rr.uniform(-60, 70), rr.uniform(wl - 34, wl + 4)) for _ in range(max(3, n_men // 6))]
for i in range(n_men):
    ks, kd = knots[i % len(knots)]
    s_ = ks + rr.gauss(0, 3.5)
    d_ = kd + rr.gauss(0, 3.0)
    dep = B.depth(s_, d_)
    if dep > 0.5:
        continue
    x, y = B.xy(s_, d_)
    u = rr.random()
    pose = 'prone' if u < 0.30 else 'crouch' if u < 0.52 else 'crawl' if u < 0.66 else 'kneel_aim' if u < 0.72 else \
        'crouch_run' if u < 0.80 else 'wounded' if u < 0.88 else 'dead'
    if dep > 0.2 and pose in ('prone', 'crawl', 'dead', 'wounded'):
        pose = 'crouch'
    brg = land + rr.gauss(0, 22) if pose not in ('dead', 'wounded') else rr.uniform(0, 360)
    st = dict(wet=rr.uniform(0.8, 1.0), wet_z=SEA + 1.4, sand=rr.uniform(0.3, 0.8), dirt=0.5)
    B.man(pick(rr), rr.randrange(1 << 16), x, y, brg, pose, state=st, name=f'flat_{i}')
# the dead and the wounded at the edge and strung back across the wet sand
B.casualties(AIM_S - 90, AIM_S + 110, int(34 * MEN), wl - 55.0, wl + 3.0, seed=3)
# men who made the shingle (low in the frame / out of it; they matter for the wider frames of this set-up)
B.shingle_line(AIM_S - 60, AIM_S + 80, int(26 * MEN), seed=1)
# craft: one LCVP grounding in the shallows at the top of the frame, one burning further along, more on the run-in
c1 = B.craft('lcvp', AIM_S + 14.0, lod='mid', yaw=6.0, ramp='down', number='PA26-14')
c2 = B.craft('lcvp', AIM_S + 85.0, lod='mid', yaw=-17.0, ramp='down', burning=0.8, broach=5.0, number='PA26-9')
c3 = B.craft('lcvp', AIM_S - 70.0, lod='mid', yaw=11.0, ramp='up', number='PA26-21')
for k in range(4):
    s_ = AIM_S - 150 + k * 110 + rr.uniform(-25, 25)
    B.run_in('lcvp', s_, wl + 240 + rr.uniform(0, 260), F0, F1, lod='far', spray=True, number=f'PA45-{k + 2}')
S.log(f'static men {len(B.static_men)}')

# ------------------------------------------------------------------------------------------- world (built last)
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod)
S.log('world built')
pts = [o for o in (W.get('vegetation'), W.get('shingle'), W.get('trees')) if o is not None]
try:
    pit.clearings.append(('path', [(0.0, 2.0), (0.0, 60.0), (0.0, 120.0)], S.get('clear_w', 26.0, float)))
    forts.clear_instances([o for o in pts if getattr(o, 'type', '') == 'MESH'], [pit], margin=2.0, keep_low=False)
except Exception as e:
    S.log(f'clear_instances skipped: {e}')

# ------------------------------------------------------------------------------------------- fire and smoke
tg = []
for ds, dd in ((-22, -12), (8, -4), (30, 6), (-6, 14), (46, -20)):
    x, y = B.xy(AIM_S + ds, wl + dd - 12.0)
    tg.append((x, y, max(B.gz(x, y), SEA)))
muzzle = gw + fwd * 0.85 + Vector((0, 0, 0.05))
fx.mg_fire(tuple(muzzle), tg, F0, F1, 'mg42', water_z=SEA, seed=S.seed + 1, muzzle_dir=tuple(fwd),
           flash_scale=S.get('flash', 0.5, float), flash_light=0.3)
for k, (ds, dd, f) in enumerate(((36, 18, 0.25), (-30, -8, 0.6))):
    x, y = B.xy(AIM_S + ds, wl + dd)
    wet = B.depth(AIM_S + ds, wl + dd) > 0.1
    fx.shell_burst((x, y, SEA if wet else B.gz(x, y)), int(F0 + (F1 - F0) * f), 'water' if wet else 'sand',
                   calibre=81, seed=S.seed + 20 + k)
B.smoke(F0, F1, height=120.0, dens=0.35)
fx.finish()
S.log('fx done')

look.setup(sc, exposure=S.get('exposure', 0.0, float))
world.set_time(T)
S.finish()
