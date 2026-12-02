"""s2_surface_test.py - round-2 test frames for the beach surface, the obstacles, the clutter and the air (no men).

Set-ups of our own on Dog Green, each made to sit beside a reference frame (LOOK.md; the references are in the
local cache, never in the repository):

  ground   07:30. 0.6 m above the sand among the hedgehogs (both rows still dry, the water 20 m beyond the outer one),
           85 mm, looking along the rows.  References: R4 (spr/spr013.jpg, spr016.jpg - the flat at ground level),
           dday/omaha_beach.jpg (hedgehogs on the sand).
  awash    08:10. the same place from 0.6 m with the tide through the inner row: hedgehogs half awash against the
           sky.  Reference: R2 (spr/spr006.jpg).
  edge     08:10. the water's edge from 1.7 m, 50 mm, looking down 10 degrees: swash sheet, pools, litter.
           Reference: R5 (spr/spr020.jpg), R3 (spr/spr011.jpg - the wet sand mirror).
  closeup  08:10. one hedgehog awash from 0.3 m, 28 mm, against the sky.  Reference: R2 (spr/spr006.jpg).
  bluff    08:00. a firing position on the bluff edge about 180 m from the water's edge, 200 mm, looking down 8
           degrees onto the flat.  Reference: R1 (spr/spr014.jpg - hedgehogs in the shallows, sheets of water on the
           sand), dday/omaha_debarquement.jpg.
  sheet    07:30. the four obstacle types from 9 m, 50 mm, from the land side and the sea side (model check).
  sand     07:30. the sand from 1 m, 35 mm, looking down 10 degrees: ripple marks, boot prints, a pool's edge.

  OMAHA_CACHE=... python omaha-beach/blender/shots/s2_surface_test.py -- --out DIR [--view bluff|ground|awash|edge|closeup|sheet|sand]
      [--t HH:MM] [--res 640x360] [--samples 24] [--s -1780]        shore position of the set-up (m along the shingle)
      [--vis 2.0] [--smoke 0.35] [--air 1]      aerial perspective (world.build_air): visibility km, veil amount
      [--dense 1]                               local obstacle density (world_props.DENSITY) around the set-up
      [--clutter 1.0] [--trample 0.5]           dressing.scatter amount; footprints / churned sand amount
      [--parts terrain,sea,sky,obstacles]       world parts (add vegetation,shingle,structures,trees for wide frames)
      [--save scene.blend] [--norender 1]       then re-frame with tools/lookdev.py
      [--cam_sdh S,D,H --aim_sdh S,D,H --lens L --fstop F --focus_frac K]   override the camera of the --view
      [--name NAME]                             output file name (default s2_surface_<view>.png)
  Review:  python3 omaha-beach/tools/compare.py REF.jpg DIR/s2_surface_<view>.png SHEET.png

History: Dog Green, 160 m east of the D-1 draw, 07:30-08:10 BDST.  At 08:00 the rising tide (sea +0.37 m) has just
reached the inner hedgehog line 119 m from the shingle (research/defences.md section 5: 'hedgehogs (130 yd): water
reaches base ~08:00'); at 07:30 both hedgehog rows are dry and the edge is at the log ramps.  No men: this is a test
of the set, not a scene.  The bluff camera stands on the bluff face west of WN71, not at a recorded gun position.
Obstacle bands are the recorded ones; --dense 1 thickens the hedgehog and ramp bands locally within the recorded
spacing (5-10 m, more than one row in front of the draws) - see world_props.obstacles(density=).
"""
import os, sys, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import ok, world, look

A = ok.args()
OUT = os.path.abspath(A.get('out', '/tmp/omaha/s2_surface'))
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
VIEW = A.get('view', 'bluff')
T = A.get('t', dict(ground='07:30', awash='08:10', bluff='08:00', sheet='07:30', sand='07:30', edge='08:10',
                    closeup='08:10')[VIEW])
S0 = float(A.get('s', -1780.0))
AIR = int(A.get('air', 1))
VIS = float(A.get('vis', 2.0))
SMOKE = float(A.get('smoke', 0.35))
DENSE = float(A.get('dense', 1))
CLUTTER = float(A.get('clutter', 1.0))
TRAMPLE = float(A.get('trample', 0.5))
PARTS = tuple(A.get('parts', 'terrain,sea,sky,obstacles').split(','))
LOD = A.get('lod', 'preview')
t0 = time.time()


def log(*a):
    print('[s2_surface %6.1fs]' % (time.time() - t0), *a, flush=True)


ok.reset()
sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=False, frames=(1, 24))
sc.cycles.adaptive_threshold = 0.03
sc.frame_set(1)
SEA = world.sea_level(T)
WL = world.waterline_distance(T)
log(f't {T}: sea {SEA:.2f} m, water edge about {WL:.0f} m from the shingle')


def sdh(s, d, h):
    x, y = world.shore_xy(s, d)
    return Vector((float(x), float(y), max(float(world.ground_z(x, y)), SEA) + h))


def parse(key, default):
    return tuple(float(v) for v in A[key].split(',')) if key in A else default


# camera, aim (shore s, d, height above ground / sea), lens, f-stop, focus as a fraction of the aim distance
SETUPS = {
    'ground': dict(cam=(S0 - 16.0, 109.0, 0.6), aim=(S0 + 22.0, 131.0, 0.8), lens=85.0, fstop=8.0, focus=0.36),
    'awash': dict(cam=(S0 - 14.0, WL - 14.0, 0.6), aim=(S0 + 24.0, WL + 6.0, 0.9), lens=85.0, fstop=5.6, focus=0.5),
    'bluff': dict(cam=(S0 - 40.0, -76.0, 1.5), aim=(S0 + 30.0, WL - 30.0, 0.0), lens=200.0, fstop=8.0, focus=1.0),
    'sheet': dict(cam=(S0 + 3.0, 100.0, 1.5), aim=(S0 + 3.0, 119.0, 0.9), lens=50.0, fstop=11.0, focus=1.0),
    'sand': dict(cam=(S0 - 6.0, 137.0, 1.0), aim=(S0 - 3.5, 142.5, 0.0), lens=35.0, fstop=11.0, focus=0.8),
    'edge': dict(cam=(S0 - 8.0, WL - 10.0, 1.7), aim=(S0 + 2.0, WL - 2.0, 0.0), lens=50.0, fstop=8.0, focus=0.9),
    # one hedgehog of the inner row (world_props.obstacles(): s -1793.1, d 118.2), from the land side, low
    'closeup': dict(cam=(-1795.6, 115.9, 0.3), aim=(-1793.1, 118.2, 1.5), lens=28.0, fstop=8.0, focus=1.0),
}
views = [VIEW] if VIEW != 'sheet' else ['sheet', 'sheet_sea']
SETUPS['sheet_sea'] = dict(SETUPS['sheet'], cam=(S0 + 3.0, 138.0, 1.5))
if len(views) == 1:
    U = SETUPS[views[0]]
    U['cam'] = parse('cam_sdh', U['cam']); U['aim'] = parse('aim_sdh', U['aim'])
    U['lens'] = float(A.get('lens', U['lens'])); U['fstop'] = float(A.get('fstop', U['fstop']))
    U['focus'] = float(A.get('focus_frac', U['focus']))
cams = {}
for v in views:
    U = SETUPS[v]
    loc, aim = sdh(*U['cam']), sdh(*U['aim'])
    dist = (aim - loc).length
    c = ok.camera('cam_' + v, tuple(loc), tuple(aim), lens=U['lens'], fstop=U['fstop'], focus=dist * U['focus'])
    c.data.clip_start = 0.05; c.data.clip_end = 60000
    cams[v] = c
    log(f'{v}: camera z {loc.z:.1f}, aim distance {dist:.0f} m, looking down '
        f'{math.degrees(math.asin((loc.z - aim.z) / dist)):.1f} deg')

# ------------------------------------------------------------------------------------------- the world
fx_, fy_ = world.shore_xy(S0 + 15.0, WL - 30.0)
kw = {}
if AIR:
    kw['air'] = dict(visibility_km=VIS, smoke=SMOKE)
if DENSE > 0:
    kw['obstacle_density'] = [(S0 - 140.0, S0 + 260.0, DENSE)]
if TRAMPLE > 0:
    kw['trample'] = TRAMPLE
W = world.build(focus=(float(fx_), float(fy_)), t=T, lod=LOD, parts=PARTS, frames=(1, 24),
                radius=dict(obstacles=420.0, shingle=14.0, vegetation=60.0), **kw)
log('world built')
if CLUTTER > 0:
    import dressing
    n = dressing.scatter(S0 - 80.0, S0 + 150.0, t=T, amount=CLUTTER)
    log(f'clutter: {n} pieces')

look.setup(sc, preset='neutral', haze_mode='volume' if AIR else 'depth')     # no look in the render (tools/grade.py)
world.set_time(T)
if A.get('save'):
    sc.camera = cams[views[0]]
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A['save']))
    log('saved', A['save'])
if not A.get('norender'):
    for v in views:
        sc.camera = cams[v]
        p = os.path.join(OUT, (A['name'] if 'name' in A and len(views) == 1 else f's2_surface_{v}') + '.png')
        t1 = time.time()
        ok.render_still(p, frame=1)
        log(f'rendered {p} in {time.time() - t1:.0f}s')
