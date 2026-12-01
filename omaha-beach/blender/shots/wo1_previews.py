"""wo1 previews of the world / effects libraries (world.py, fx.py, look.py).

  OMAHA_CACHE=... python wo1_previews.py -- --view overview|waterline|closeup|lcpov|wn62|dogwhite|custom
      [--out DIR] [--res 640x360] [--samples 24] [--lod preview|final] [--t 06:35] [--frame N] [--save file.blend]
      [--nolook] [--focusmode]   (default: world.build(camera=cam); --focusmode uses the old single focus point)
      [--hazevol]                (aerial perspective as the in-render haze volume, as lod='final' does)
  custom: --cam s,d,h --tgt s,d,h [--lens 35] [--parts a,b]
      h: a bare number or 'h<n>' = metres above the ground there, 'w<n>' = metres above the sea, 'a<n>' = absolute z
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


VIEWS = {   # name: (cam s,d,h, target s,d,h, lens, time)
    'overview': ('150,900,a300', '-1300,-60,h0', 32, None),
    'lcpov': ('1200,560,w2.2', '1180,-160,h18', 35, '06:36'),         # craft POV off Easy Red, run-in
    'wn62': ('2565,-215,h1.7', '2250,140,h0', 30, '07:00'),            # on the bluff face by WN62, looking west
    'dogwhite': ('-1290,7,h1.6', '-1560,-8,h2.2', 32, '07:30'),        # eye level on the shingle, Dog White
}


def parse(v):
    a = v.split(','); s_, d_ = float(a[0]), float(a[1])
    x, y = world.shore_xy(s_, d_); x, y = float(x), float(y)
    h = a[2]
    if h.startswith('w'):
        z = world.sea_level(T) + float(h[1:])
    elif h.startswith('a'):
        z = float(h[1:])
    elif h.startswith('h'):
        z = world.ground_z(x, y) + float(h[1:])
    else:
        z = world.ground_z(x, y) + float(h)
    return (x, y, z)


parts = tuple(A['parts'].split(',')) if 'parts' in A else None
if 'hazevol' in A:       # test the finals' in-render aerial perspective (world.build_haze + look haze_mode 'volume')
    parts = (parts or ('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation', 'structures', 'trees')) + ('haze',)
if VIEW == 'waterline':
    s0 = -500
    d_wl = world.waterline_distance(T)
    A.setdefault('cam', f'{s0},{d_wl - 5},h1.6'); A.setdefault('tgt', f'{s0 + 160},{d_wl + 6},h0.8')
    A.setdefault('lens', '30')
elif VIEW == 'closeup':
    A.setdefault('cam', '400,9,h0.75'); A.setdefault('tgt', '406,-4,h0.6'); A.setdefault('lens', '35')
elif VIEW in VIEWS:
    c_, t_, l_, tt = VIEWS[VIEW]
    A.setdefault('cam', c_); A.setdefault('tgt', t_); A.setdefault('lens', str(l_))
    if tt and 't' not in A:
        T = tt
elif VIEW != 'custom':
    raise SystemExit('unknown view')
c0 = parse(A['cam']); tgt = parse(A['tgt'])
cm = cam(c0, tgt, float(A.get('lens', 35)))
lod = 'overview' if VIEW == 'overview' else LOD
if 'focusmode' in A:
    focus = (c0[0] * 0.5 + tgt[0] * 0.5, c0[1] * 0.5 + tgt[1] * 0.5)
    W = world.build(focus=focus, t=T, lod=lod, parts=parts,
                    radius={'shingle': float(A.get('rsh', 14)), 'vegetation': float(A.get('rveg', 80))})
else:
    W = world.build(camera=cm, frames=(1, 1), t=T, lod=lod, parts=parts)
if 'nolook' not in A:
    look.setup(sc)
world.set_time(T, frame=None)
if 'save' in A:
    bpy.ops.wm.save_as_mainfile(filepath=A['save'])
path = os.path.join(OUT, f'wo1_{A.get("name", VIEW)}.png')
ok.render_still(path, frame=int(A.get('frame', 1)))
print('WROTE', path)
