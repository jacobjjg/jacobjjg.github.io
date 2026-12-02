"""r05_obstacle_low.py - reference-matched shot 5: a hedgehog from the wet sand against the sky, Dog Green, 08:10.

Reference frame: LOOK.md R2 (refs/spr/spr006.jpg): a wide lens a hand's breadth above the sand, tilted up at one
hedgehog from a few metres away - its beams near-black against a bright, pale blue-grey sky, taking two thirds
of the frame's height - and the row behind it standing in white surf, fading into the haze.  We take the craft of
that frame (lens, distance, the dark steel against the bright sky), not its set-up: this is a real hedgehog of the
inner row at Dog Green, at the minute the rising tide reaches it.

  OMAHA_CACHE=... python omaha-beach/blender/shots/r05_obstacle_low.py -- --out DIR [--quality preview|final]
      [--stills 10,40,70] [--res 960x540] [--samples 32] [--t 08:10] [--save r05.blend] [--norender 1]
      [--hog_sd -1793.1,118.2]     the hedgehog (snapped to the nearest real one)
      [--back 2.9] [--side 1.5] [--h 0.25] [--aim_side 1.5] [--aim_h 1.0] [--lens 24] [--fstop 8]   camera: metres landward of the
                                   hedgehog, metres along the shore from it, height of the lens, height of the aim
      [--burst 1] [--craft 1] [--vis 2.0] [--smoke 0.3] [--exposure 0]
  then  python3 omaha-beach/tools/grade.py --dir DIR OUT --look beach

THE 72 FRAMES: the wash runs in round the feet of the row; at 30-40 a burst walks through the shallows behind the
hedgehog (water strikes, small in this lens); a landing craft is on its run-in far out, pale in the haze.

WHERE AND WHEN: Dog Green, about 30 m east of the r01 gun's line, 08:10 BDST: the sea is at +0.5 m and has just
reached the inner hedgehog row 119 m from the shingle (world_props.BANDS; tide model in world.sea_level).
Invented: the burst and the craft (no record puts either at this spot at this minute).
"""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('r05', defaults=dict(t='08:10', shot_frames='1-72'))
import ok, world, world_props, fx, look, battle, dressing

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.5                      # LOOK.md: a calm shot
F0, F1 = S.f0, S.f1
HS, HD = S.get('hog_sd', '-1793.1,118.2', tuple)
DENS = [(HS - 150.0, HS + 250.0, 1.0)]
world_props.set_density(DENS)
B = battle.Beach(T, seed=S.seed + 505, coll_prefix='r05')
SEA = B.sea
hogs = [o for o in world_props.obstacles() if o['kind'] == 'hedgehog' and abs(o['s'] - HS) < 200.0]
H = min(hogs, key=lambda o: math.hypot(o['s'] - HS, o['d'] - HD))
S.log(f"hedgehog at s {H['s']:.1f} d {H['d']:.1f} z {H['z']:.2f}; sea {SEA:+.2f}; water edge at d {B.waterline(H['s']):.0f}; "
      f"toppled {H.get('toppled')}")


def sdh(s, d, h):
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), SEA) + h))


# the lens on the landward side of the hedgehog, low, looking up and out to sea past it
cam_loc = sdh(H['s'] - S.get('side', 1.5, float), H['d'] - S.get('back', 2.9, float), S.get('h', 0.25, float))
aim = sdh(H['s'] + S.get('aim_side', 1.5, float), H['d'] + 0.4, S.get('aim_h', 1.0, float))
cam = S.camera('cam_r05', cam_loc, aim, lens=S.get('lens', 24.0, float), fstop=S.get('fstop', 8.0, float),
               focus=(aim - cam_loc).length)
cam.data.clip_start = 0.03
view = (aim - cam_loc).normalized()
S.log(f'camera {cam_loc.z - max(B.gz(cam_loc.x, cam_loc.y), SEA):.2f} m over the ground, {(aim - cam_loc).length:.1f} m from the '
      f'aim point, looking {shot.compass(view.x, view.y):.0f} deg, {math.degrees(math.asin(view.z)):+.0f} deg up')
shot.handheld(cam, amp_deg=0.05, amp_m=0.002, seed=S.seed + 5, breathe=True)

# a craft on its run-in far out (pale in the haze, small in a 24 mm lens)
if S.get('craft', 1, int):
    B.run_in('lcvp', H['s'] + 40.0, B.waterline(H['s']) + 260.0, F0, F1, lod='far', spray=True, number='PA28-5')

W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod, parts=('terrain', 'sea', 'sky', 'obstacles'),
                air=dict(visibility_km=S.get('vis', 2.0, float), smoke=S.get('smoke', 0.3, float)),
                pools=S.get('pools', 1.0, float), obstacle_density=DENS, sand_patch=True,
                wet_reach=S.get('wet_reach', 1.0, float), swash=S.get('swash', 0.28, float))
S.log('world built')
dressing.scatter(H['s'] - 30.0, H['s'] + 60.0, t=T, amount=S.get('clutter', 0.8, float), view=W['view'])

fx.init(fps=24, t=T)
if S.get('burst', 1, int):
    gx, gy = B.xy(H['s'] - 300.0, -100.0)
    gun = Vector((gx, gy, B.gz(gx, gy) + 1.2))
    lead = int(round((gun - aim).length / (fx.MG['mg42']['v'] * 0.85) * 24))
    tg = [tuple(sdh(H['s'] + ds, H['d'] + dd, 0.0)) for ds, dd in ((4.0, 9.0), (9.0, 12.0), (15.0, 14.0))]
    fx.mg_fire(tuple(gun), tg, F0 + 30 - lead, F0 + 40 - lead, 'mg42', water_z=SEA, seed=S.seed + 2, walk=True,
               bursts=False, dispersion=0.4, range_dispersion=2.5, flashes=False, tracer_every=4)
fx.finish()
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.0, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.5
sc.camera = cam
S.finish()
