"""wo1 previews of the world / effects libraries (world.py, fx.py, look.py).

  OMAHA_CACHE=... python wo1_previews.py -- --view overview|waterline|closeup|fx [--out DIR] [--res 640x360]
      [--samples 24] [--lod preview|final] [--t 06:35] [--frame N] [--save file.blend] [--nolook]
"""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import ok, world, look

A = ok.args()
VIEW = A.get('view', 'overview')
OUT = A.get('out', '/tmp/omaha/wo1')
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
LOD = A.get('lod', 'preview')
T = A.get('t', '06:35')

ok.reset()
sc = bpy.context.scene
ok.render_setup(res=RES, samples=SAMPLES, preview=LOD != 'final', motion_blur=False, frames=(1, 48))
sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Base Contrast'
except Exception:
    pass


def cam(loc, target, lens=35, name='cam'):
    c = ok.camera(name, loc, target, lens=lens)
    c.data.clip_end = 60000
    return c


def sp(s, d, h=0.0):
    x, y = world.shore_xy(s, d)
    x, y = float(x), float(y)
    return (x, y, world.ground_z(x, y) + h)


if VIEW == 'overview':
    # 300 m up over the sea off Easy Green, looking WSW along Dog beach toward Vierville at 06:35
    focus = world.shore_xy(-700, 120)
    W = world.build(focus=(float(focus[0]), float(focus[1])), t=T, lod='overview',
                    radius={'shingle': 1, 'vegetation': 1})
    c0 = sp(150, 900, 0); c0 = (c0[0], c0[1], 300.0)
    tgt = sp(-1300, -60, 0)
    cam(c0, tgt, 32)
elif VIEW == 'waterline':
    # low along the water's edge on Dog Red at 06:35: eye height on the wet sand, sea to the left, the obstacle
    # belt (Element C just above the water, defences.json flooding model) and the bluff to the right
    s0 = -500
    d_wl = world.waterline_distance(T)
    focus = world.shore_xy(s0 + 120, d_wl - 40)
    W = world.build(focus=(float(focus[0]), float(focus[1])), t=T, lod=LOD,
                    radius={'shingle': 1, 'vegetation': 120})
    c0 = sp(s0, d_wl - 5, 1.6)
    tgt = sp(s0 + 160, d_wl + 6, 0.8)
    cam(c0, tgt, 30)
elif VIEW == 'closeup':
    # wet sand and shingle at the top of the beach, Easy Green, low and close
    s0 = 400
    focus = world.shore_xy(s0, 3)
    W = world.build(focus=(float(focus[0]), float(focus[1])), t=T, lod=LOD,
                    parts=('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation', 'structures'),
                    radius={'shingle': 16, 'vegetation': 60})
    c0 = sp(s0, 9, 0.75)
    tgt = sp(s0 + 6, -4, 0.6)
    cam(c0, tgt, 35)
elif VIEW == 'custom':
    # --cam s,d,h --tgt s,d,h [--lens 35] [--focus s,d] [--parts a,b]   (h above ground; 'sea' for sea level)
    def parse(v):
        a = v.split(','); s_, d_ = float(a[0]), float(a[1])
        x, y = world.shore_xy(s_, d_); x, y = float(x), float(y)
        if a[2].startswith('w'):
            z = world.sea_level(T) + float(a[2][1:])
        elif a[2].startswith('a'):
            z = float(a[2][1:])
        else:
            z = world.ground_z(x, y) + float(a[2])
        return (x, y, z)
    c0 = parse(A['cam']); tgt = parse(A['tgt'])
    fs = A.get('focus')
    if fs:
        fx, fy = world.shore_xy(*[float(v) for v in fs.split(',')])
        focus = (float(fx), float(fy))
    else:
        focus = (c0[0] * 0.5 + tgt[0] * 0.5, c0[1] * 0.5 + tgt[1] * 0.5)
    parts = tuple(A['parts'].split(',')) if 'parts' in A else None
    W = world.build(focus=focus, t=T, lod=LOD, parts=parts,
                    radius={'shingle': float(A.get('rsh', 14)), 'vegetation': float(A.get('rveg', 80))})
    cam(c0, tgt, float(A.get('lens', 35)))
else:
    raise SystemExit('unknown view')

if 'nolook' not in A:
    look.setup(sc)
world.set_time(T, frame=None)
if 'save' in A:
    bpy.ops.wm.save_as_mainfile(filepath=A['save'])
path = os.path.join(OUT, f'wo1_{A.get("name", VIEW)}.png')
ok.render_still(path, frame=int(A.get('frame', 1)))
print('WROTE', path)
