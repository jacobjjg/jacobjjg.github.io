"""motion_preview.py - contact sheets for blender/lib/motion.py actions (Cycles, motion blur on).

  OMAHA_CACHE=... /opt/bpy311/bin/python tools/motion_preview.py -- --out DIR --actions run_loaded,dive_prone
         [--kind us_116_rifleman] [--lod crowd|mid] [--n 6] [--views side,34] [--res 640x360] [--samples 16]
         [--var 0] [--seed 3] [--frames f1,f2,...] [--water 0.9] [--spread 1.3]
One render per action and view: n copies of the man side by side, each showing the action at another frame (the
frame is printed in the file's sidecar .txt), with the root motion keyed on the object so motion blur is honest.
"""
import sys, os, time, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender', 'lib'))
import bpy
from mathutils import Vector, Euler
import ok, people, motion

A = ok.args()
OUT = A.get('out', '/tmp/mo'); os.makedirs(OUT, exist_ok=True)
NAMES = A.get('actions', 'run_loaded').split(',')
KIND = A.get('kind', 'us_116_rifleman'); LOD = A.get('lod', 'crowd')
N = int(A.get('n', 6)); RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
VIEWS = A.get('views', 'side,34').split(',')
SAMPLES = int(A.get('samples', 16)); VAR = int(A.get('var', 0)); SEED = int(A.get('seed', 3))
SPREAD = float(A.get('spread', 1.25)); WATER = A.get('water'); PREFIX = A.get('prefix', 'mo1_')
RF = 10  # the render frame
ZOFF = float(A.get('zoff', 0.0))


def scene_setup():
    ok.reset()
    sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=True, frames=(1, 40))
    sc.render.motion_blur_shutter = 0.5
    ok.world_overcast(sun_elev_deg=14, sun_az_deg=120, strength=0.75)
    ok.sun(elev_deg=24, az_deg=135, strength=1.4, angle_deg=20)
    fl = ok.box('sand', (400, 400, 0.02), (0, 0, -0.01))
    m = ok.principled('sand', (0.2, 0.17, 0.12), 0.6)
    ok.noise_color(m, (0.14, 0.12, 0.09), (0.22, 0.19, 0.14), scale=2.0, rough_range=(0.55, 0.9), bump=0.15, bump_scale=40)
    ok.assign(fl, m)
    # 1 m grid marks on the ground (judge sliding and scale)
    gm = ok.principled('mark', (0.12, 0.10, 0.08), 0.9)
    for i in range(-12, 13):
        b = ok.box(f'gx{i}', (0.012, 40, 0.004), (i * 1.0, 0, 0.001)); ok.assign(b, gm)
    prop = A.get('prop')
    steel = ok.principled('steel', (0.22, 0.23, 0.22), 0.5, metal=0.6)
    stones = ok.principled('shingle', (0.33, 0.31, 0.28), 0.8)
    ok.noise_color(stones, (0.25, 0.24, 0.22), (0.45, 0.43, 0.40), scale=60.0, rough_range=(0.6, 0.9), bump=0.6, bump_scale=60)
    if prop == 'ramp':
        # deck at z = 0 behind the hinge (y > -0.2), a 2 m steel ramp down 15 deg, sea floor 1.1 m below the deck
        fl.location.z = -1.11
        d = ok.box('deck', (40, 4.0, 0.1), (0, 1.8, -0.05)); ok.assign(d, steel)
        L = 2.0; a = math.radians(14.5)
        rp = ok.box('ramp', (40, L, 0.05), (0, -0.2 - L / 2 * math.cos(a), -L / 2 * math.sin(a) - 0.03), rot=(-a, 0, 0))
        ok.assign(rp, steel)
    if prop == 'slope':
        # the seaward face of the shingle bank: 30 deg, rising toward -Y from y = -0.35
        a = math.radians(30)
        b = ok.box('bank', (40, 6, 0.05), (0, -0.35 - 3 * math.cos(a), 3 * math.sin(a)), rot=(-a, 0, 0))
        ok.assign(b, stones)
    if WATER:
        wz = float(WATER)
        w = ok.box('water', (400, 400, 0.01), (0, 0, wz))
        wm = ok.principled('water', (0.05, 0.08, 0.08), 0.05, transmission=0.6, ior=1.33)
        ok.assign(w, wm)
    return sc


def sheet(name):
    sc = scene_setup()
    C = ok.collection('men')
    men = []
    s0 = people.make_soldier(KIND, SEED, lod=LOD, coll=C, pose=None)
    PAIR = name in motion.pairs()
    if PAIR:
        sB0 = people.make_soldier(A.get('kind_b', 'us_116_rifleman'), SEED + 7, lod=LOD, coll=C, pose=None)
        act, actB = motion.pair(s0, sB0, name, VAR)
    else:
        act = motion.action(s0, name, VAR)
    m = motion.meta(act)
    f0, f1 = m['frames']
    if A.get('frames'):
        fsel = [float(x) for x in A['frames'].split(',')]
    else:
        span = (f1 - f0) if not m.get('cyclic') else min(f1 - f0, m.get('cycle', f1 - f0))
        fsel = [f0 + span * i / max(1, N - 1 if not m.get('cyclic') else N) for i in range(N)]
    n = len(fsel)
    for i, fa in enumerate(fsel):
        s = s0 if i == 0 else people.make_soldier(KIND, SEED, lod=LOD, coll=C, pose=None)
        arm = s['armature']
        x = (i - (n - 1) / 2) * SPREAD
        # strip so that action frame fa plays at render frame RF
        motion.play(s, act, start=RF - (fa - f0), repeat=1.0)
        if PAIR:
            sb = sB0 if i == 0 else people.make_soldier(A.get('kind_b', 'us_116_rifleman'), SEED + 7, lod=LOD, coll=C, pose=None)
            motion.play(sb, actB, start=RF - (fa - f0), repeat=1.0)
            motion.follow_pair(s, sb)
        men.append((s, x, fa))

    def key_roots(base_yaw):
        for s, x, fa in men:
            arm = s['armature']
            if arm.animation_data and arm.animation_data.action:
                arm.animation_data.action = None
            r0x, r0y, r0yaw, r0z = motion.root_at(m, fa)
            for fr in (RF - 2, RF, RF + 2):
                rx, ry, ryaw, rz = motion.root_at(m, fa + (fr - RF))
                yb = math.radians(base_yaw)
                dx, dy = rx - r0x, ry - r0y
                arm.location = (x + dx * math.cos(yb) - dy * math.sin(yb), dx * math.sin(yb) + dy * math.cos(yb), rz + ZOFF)
                arm.rotation_euler = (0, 0, yb + math.radians(ryaw - r0yaw))
                arm.keyframe_insert('location', frame=fr); arm.keyframe_insert('rotation_euler', frame=fr)
    W = (n - 1) * SPREAD + 1.4
    half = math.atan(18.0 / 35.0)
    for view in VIEWS:
        key_roots(90.0 if view == 'side' else float(A.get('yaw', 0)))
        if view == 'rear':
            d = max(3.4, W / 2 / math.tan(half) * 1.08)
            cam = ok.camera('cam', (d * 0.45, d * 0.85, 1.9), (0, -0.4, 0.5), lens=35)
        elif view == 'side':
            d = max(3.0, W / 2 / math.tan(half))
            cam = ok.camera('cam', (0, -d, 0.9), (0, 0, 0.72), lens=35)
        elif view != 'rear':
            d = max(3.4, W / 2 / math.tan(half) * 1.08)
            cam = ok.camera('cam', (-d * 0.42, -d * 0.9, 1.5), (0, 0, 0.6), lens=35)
        sc.frame_set(RF)
        path = os.path.join(OUT, f'{PREFIX}{name}_v{VAR}_{view}.png')
        ok.render_still(path, frame=RF)
        open(path[:-4] + '.txt', 'w').write('action frames: ' + ', '.join('%.1f' % f for f in fsel) + '\n')
        print('rendered', path, flush=True)


t0 = time.time()
for nm in NAMES:
    sheet(nm)
    print(nm, 'done', round(time.time() - t0, 1), flush=True)
