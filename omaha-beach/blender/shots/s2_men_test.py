"""s2_men_test.py - round-2 test frames for the men (people / motion / battle), each made to sit beside a reference.

  OMAHA_CACHE=... python omaha-beach/blender/shots/s2_men_test.py -- --mode MODE --out DIR [--res 640x360]
      [--samples 24] [--lod mid] [--save scene.blend]

  --mode poses    pose sheets on a plain overcast set (no world): every pose in people.poses(), one man each, seen
                  from the front, the side and the back (--poses a,b,c to choose; --slope 5 tilts the ground and
                  uses the slope-aware placement of battle.place_on_slope); --kind us_116_rifleman --wet 0.9
  --mode kit      one loaded rifleman, medic, engineer, radioman from the back and the side (silhouette / kit check)
  (the staged frames with the real beach are added below: knot12, knot40, file, far, clip)
"""
import os, sys, math, random, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import ok, people

A = ok.args()
MODE = A.get('mode', 'poses')
OUT = A.get('out', '/tmp/s2_men')
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '960x400').split('x'))
SAMPLES = int(A.get('samples', 16))
LOD = A.get('lod', 'mid')
t0 = time.time()


def log(*a):
    print('[s2_men %6.1fs]' % (time.time() - t0), *a, flush=True)


def plain_set(slope_deg=0.0):
    """Overcast dome, weak soft sun, wet-sand coloured floor (optionally tilted about X: rising toward +Y)."""
    ok.world_overcast(sun_elev_deg=14, sun_az_deg=80, strength=1.0)
    ok.sun(elev_deg=14, az_deg=80, strength=0.9, angle_deg=40)
    fl = ok.box('sand', (300, 300, 0.02), (0, 0, -0.01), rot=(math.radians(slope_deg), 0, 0))
    m = ok.principled('sand', (0.30, 0.27, 0.22), 0.6)
    ok.noise_color(m, (0.26, 0.235, 0.19), (0.36, 0.33, 0.27), scale=3.0, rough_range=(0.45, 0.8), bump=0.2,
                   bump_scale=60)
    ok.assign(fl, m)
    return fl


def shoot(tag, loc, tgt, lens, fstop=None):
    cam = ok.camera('cam_' + tag, loc, tgt, lens=lens, fstop=fstop,
                    focus=(Vector(tgt) - Vector(loc)).length if fstop else None)
    bpy.context.scene.camera = cam
    p = os.path.join(OUT, f'{tag}.png')
    ok.render_still(p)
    log('rendered', p)
    return p


if MODE in ('poses', 'kit'):
    ok.reset()
    sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=False)
    SLOPE = float(A.get('slope', 0))
    plain_set(SLOPE)
    C = ok.collection('men')
    KIND = A.get('kind', 'us_116_rifleman')
    WET = float(A.get('wet', 0.9))
    if MODE == 'poses':
        names = A.get('poses', ','.join(p for p in people.poses() if p != 'apose')).split(',')
        kinds = [KIND] * len(names)
    else:
        kinds = A.get('kinds', 'us_116_rifleman,us_16_rifleman,us_medic,us_engineer,us_radioman,us_bar_gunner').split(',')
        names = [A.get('pose', 'stand')] * len(kinds)
    PER = int(A.get('per', 6))
    GAP = float(A.get('gap', 2.3))
    men = []
    tan = math.tan(math.radians(SLOPE))
    for i, (nm, kd) in enumerate(zip(names, kinds)):
        row, col = divmod(i, PER)
        x = (col - (PER - 1) / 2) * GAP
        s = people.make_soldier(kd, 3 + i, lod=LOD, coll=C, loc=(x, 0, 0), pose=None)
        if SLOPE and hasattr(people, 'place'):
            people.place(s, nm, (x, 0.0), 0.0, ground_z=lambda X, Y: Y * tan)
        else:
            people.pose(s, nm)
        people.set_state(s, wet=WET, wet_z=0.9 if WET > 0 else -100, sand=0.6 if WET > 0 else 0.0, dirt=0.4)
        men.append((s, row, col, nm))
        log('built', nm, kd)
    rows = (len(names) + PER - 1) // PER
    for r in range(rows):
        grp = [m for m in men if m[1] == r]
        for s, _r, _c, _n in men:
            vis = _r == r
            for o in s['objects'] + [s['armature']]:
                o.hide_render = not vis
        for view, ang in (('front', 0.0), ('side', 90.0), ('back', 180.0)):
            if A.get('views') and view not in A['views']:
                continue
            for s, _r, col, nm in grp:
                a = s['armature']
                if SLOPE:
                    # walk the camera round instead of turning the men (they are fitted to the slope)
                    continue
                a.rotation_euler.z = math.radians(ang)
            D = 15.5
            if SLOPE:
                # the slope rises toward +Y: only the side view is meaningful for a row of men
                shoot(f'{MODE}{r}_slope_side', (D, 0.0, 1.25), (0, 0, 0.8), 85) if view == 'side' else None
                continue
            shoot(f'{MODE}{r}_{view}', (0.0, -D, 1.25), (0, 0, 0.8), 52)
    if A.get('save'):
        bpy.ops.wm.save_as_mainfile(filepath=A['save'])
    log('done')
