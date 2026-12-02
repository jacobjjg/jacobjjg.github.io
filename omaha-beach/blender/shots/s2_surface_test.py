"""s2_surface_test.py - round-2 test frames for the beach surface, the obstacles, the clutter and the air (no men).

Set-ups of our own on Dog Green, each made to sit beside a reference frame (LOOK.md; the references are in the
local cache, never in the repository):

  ground   07:00. 0.6 m above the sand between the two inner hedgehog rows (all rows dry, the water's edge 55 m
           beyond the outer one, the sand here drained and pale), 85 mm, the nearest hedgehog 9 m away, an ammunition
           can and a helmet in the foreground; true relief on (sand patch).  References: R4 (spr/spr013.jpg, spr016.jpg - the flat
           at ground level), dday/omaha_beach.jpg (hedgehogs on the sand).
  awash    08:10. the same place from 0.6 m with the tide through the inner row: hedgehogs half awash against the
           sky.  Reference: R2 (spr/spr006.jpg).
  edge     08:10. the water's edge from 1.8 m, 50 mm, looking along it and down 9 degrees: sea, foam line, the wet
           band the swash has left, paler sand, litter.  References: R5 (spr/spr020.jpg), R3 (spr/spr011.jpg).
  closeup  08:10. one hedgehog awash from 0.3 m, 28 mm, against the sky.  Reference: R2 (spr/spr006.jpg).
  bluff    07:56. an MG position on the bluff face 31 m up, 215 m from the hedgehog rows, 250 mm, looking down 8
           degrees over a sandbag parapet: hedgehogs in the shallows, pools on dark sand.  Reference: R1
           (spr/spr014.jpg), dday/omaha_debarquement.jpg.
  seawall  07:56. the same rows from a position on the shingle top / sea wall (3 degrees down, 130 m, 200 mm) - the
           nearest a gun can be to the 08:00 water's edge on this beach.
  sheet    07:30. the four obstacle types from 9 m, 50 mm, from the land side and the sea side (model check).
  elementc 05:50 (low water, the outer belt dry). Element C from 12 m, 50 mm, from the land side and the sea side.
  sand     07:30. the sand from 1 m, 35 mm, looking down 10 degrees: ripple marks, boot prints, a pool's edge.

  OMAHA_CACHE=... python omaha-beach/blender/shots/s2_surface_test.py -- --out DIR [--view bluff|seawall|ground|awash|edge|closeup|sheet|elementc|sand]
      [--t HH:MM] [--res 640x360] [--samples 24] [--s -1780]        shore position of the set-up (m along the shingle)
      [--vis 2.0] [--smoke 0.35] [--air 1]      aerial perspective (world.build_air): visibility km (bluff: 4, seawall: 3), veils
                                                (bluff / seawall: 0.12 - seen from above a veil blankets the frame)
      [--dense 1]                               local obstacle density (world_props.DENSITY) around the set-up
      [--clutter 1.0] [--trample 0.5]           dressing.scatter amount; footprints / churned sand amount
      [--disp 0|1]                              world.build(sand_patch=True): true relief on the sand in front of the
                                                camera (default: 1 for ground / sand / edge / awash)
      [--swash 0.28]                            run-up of the swash in metres of height (edge: 0.10, a quiet edge)
      [--wet_reach 1.0]                         height (m) above the water to which the sand stays dark (edge: 0.22,
                                                bluff / seawall: 1.5 - the dark foreshore of R1)
      [--fg 0|1]                                the out-of-focus sandbag parapet in front of the bluff / seawall lens
      [--parts terrain,sea,sky,obstacles]       world parts (add vegetation,shingle,structures,trees for wide frames)
      [--save scene.blend] [--norender 1]       then re-frame with tools/lookdev.py
      [--cam_sdh S,D,H --aim_sdh S,D,H --lens L --fstop F --focus_frac K]   override the camera of the --view
      [--anim N]                                render frames 1..N (veil drift / flicker check) as NAME_0001.png ...
      [--name NAME]                             output file name (default s2_surface_<view>.png)
  Review:  python3 omaha-beach/tools/compare.py REF.jpg DIR/s2_surface_<view>.png SHEET.png

History: Dog Green, 160 m east of the D-1 draw, 07:30-08:10 BDST.  At 08:00 the rising tide (sea +0.37 m) has just
reached the inner hedgehog line 119 m from the shingle (research/defences.md section 5: 'hedgehogs (130 yd): water
reaches base ~08:00'); at 07:30 both hedgehog rows are dry and the edge is at the log ramps; at 07:56 the outer rows
stand in 0.3-0.5 m of water and the inner ones on wet sand.  No men: this is a test of the set, not a scene.  The
bluff camera stands on the bluff face west of WN71 and the seawall camera on the shingle top - neither is a recorded
gun position (the nearest recorded ones are WN72 at the D-1 mouth, 130 m west, and WN71 on the crest, 230 m east).
R1 itself was shot from about 50 m; on the real beach no firing position is nearer than ~120 m to the hedgehogs at
this state of the tide, so ours uses a longer lens instead of moving the gun.
Obstacle bands are the recorded ones; --dense 1 thickens the hedgehog and ramp bands locally within the recorded
spacing (5-10 m, more than one row in front of the draws) - see world_props.obstacles(density=).
"""
import os, sys, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector, Matrix
import ok, world, look

A = ok.args()
OUT = os.path.abspath(A.get('out', '/tmp/omaha/s2_surface'))
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
VIEW = A.get('view', 'bluff')
T = A.get('t', dict(ground='07:00', awash='08:10', bluff='07:56', seawall='07:56', sheet='07:30', sand='07:30',
                    edge='08:10', closeup='08:10', elementc='05:50')[VIEW])
S0 = float(A.get('s', -1780.0))
AIR = int(A.get('air', 1))
VIS = float(A.get('vis', dict(bluff=4.0, seawall=3.0).get(VIEW, 2.0)))     # long lens at 130-200 m: see world.build_air
SMOKE = float(A.get('smoke', 0.12 if VIEW in ('bluff', 'seawall') else 0.35))    # from above veils blanket a long lens
DENSE = float(A.get('dense', 1))
CLUTTER = float(A.get('clutter', 1.3))
TRAMPLE = float(A.get('trample', 0.6))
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
    'ground': dict(cam=(S0 - 13.5, 123.8, 0.6), aim=(S0 + 12.0, 128.2, 0.9), lens=85.0, fstop=4.0, focus=0.36),
    'awash': dict(cam=(S0 - 14.0, WL - 14.0, 0.6), aim=(S0 + 24.0, WL + 6.0, 0.9), lens=85.0, fstop=5.6, focus=0.5),
    'bluff': dict(cam=(S0 - 40.0, -88.0, 1.3), aim=(S0 + 6.0, 112.0, 0.0), lens=250.0, fstop=11.0, focus=1.0),
    'seawall': dict(cam=(S0 - 30.0, -7.0, 1.3), aim=(S0 + 8.0, 118.0, 0.0), lens=200.0, fstop=11.0, focus=1.0),
    'sheet': dict(cam=(S0 + 3.0, 100.0, 1.5), aim=(S0 + 3.0, 119.0, 0.9), lens=50.0, fstop=11.0, focus=1.0),
    'sand': dict(cam=(S0 - 6.0, 137.0, 1.0), aim=(S0 - 3.5, 142.5, 0.0), lens=35.0, fstop=11.0, focus=0.8),
    'edge': dict(cam=(S0 - 10.0, WL - 20.0, 1.8), aim=(S0 + 3.0, WL - 7.0, 0.0), lens=50.0, fstop=8.0, focus=0.9),
    # one hedgehog of the inner row (world_props.obstacles(): s -1793.1, d 118.2), from the land side, low
    'closeup': dict(cam=(-1795.6, 115.9, 0.3), aim=(-1793.1, 118.2, 1.5), lens=28.0, fstop=8.0, focus=1.0),
    # a cluster of Element C gates (world_props.obstacles(): s -1790 .. -1806, d 227-231), land side / sea side
    'elementc': dict(cam=(-1797.0, 216.5, 1.5), aim=(-1797.0, 228.5, 1.2), lens=50.0, fstop=11.0, focus=1.0),
}
views = {'sheet': ['sheet', 'sheet_sea'], 'elementc': ['elementc', 'elementc_sea']}.get(VIEW, [VIEW])
SETUPS['sheet_sea'] = dict(SETUPS['sheet'], cam=(S0 + 3.0, 138.0, 1.5))
SETUPS['elementc_sea'] = dict(SETUPS['elementc'], cam=(-1797.0, 240.5, 1.5))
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
DISP = int(A.get('disp', 1 if VIEW in ('ground', 'sand', 'edge', 'awash') else 0))
if DISP:
    kw['sand_patch'] = True
if 'wet_reach' in A or VIEW in ('edge', 'bluff', 'seawall'):
    kw['wet_reach'] = float(A.get('wet_reach', 0.22 if VIEW == 'edge' else 1.5))
if 'swash' in A or VIEW == 'edge':
    kw['swash'] = float(A.get('swash', 0.10))
W = world.build(focus=(float(fx_), float(fy_)), camera=cams[views[0]] if len(views) == 1 else None, t=T, lod=LOD,
                parts=PARTS, frames=(1, 24),
                radius=dict(obstacles=420.0, shingle=14.0, vegetation=60.0), **kw)
log('world built')
if TRAMPLE > 0 and VIEW in ('ground', 'sand', 'awash', 'edge'):
    # the men of the first waves crossed here: churned sand round the camera and behind the nearest obstacles
    cs, cd_, _ = SETUPS[views[0]]['cam']
    world.add_trample([(cs - 12.0, cs + 45.0, cd_ - 14.0, cd_ + 30.0, min(1.0, TRAMPLE * 1.5))])
if CLUTTER > 0:
    import dressing
    n = dressing.scatter(S0 - 80.0, S0 + 150.0, t=T, amount=CLUTTER, view=W['view'])
    log(f'clutter: {n} pieces')
    if VIEW == 'ground' and 'cam_sdh' not in A:
        # hero props by the lens (R4: an ammunition can at the bottom edge of the frame), hand-placed
        for kind, s_, d_, yaw in (('ammo_can', S0 - 8.45, 123.95, 0.5), ('helmet', S0 - 7.2, 125.6, 1.9),
                                  ('pack', S0 - 6.0, 123.9, 2.6), ('rifle', S0 - 5.2, 125.1, 0.9),
                                  ('lifebelt_s', S0 - 3.6, 123.6, 1.2)):
            x_, y_ = world.shore_xy(s_, d_)
            dressing.place(kind, float(x_), float(y_), yaw=yaw, sink=0.2)
if int(A.get('fg', 1 if VIEW in ('bluff', 'seawall') else 0)):
    # the black anchor of the frame (LOOK.md rule 2): a sandbag parapet 1.2-2.2 m in front of the lens, out of focus,
    # across the lower left of the picture - invented dressing of an invented position
    import bmesh, dressing
    from nb import new_material
    cam = cams[views[0]]
    bpy.context.view_layer.update()
    Mw = cam.matrix_world.copy()
    mat, g = new_material('s2_sandbag')
    wc = g.texcoord('Object')
    nz = g.noise(wc, 9.0, 4, 0.6)
    b = g.principled(base=g.mix(nz, (0.035, 0.032, 0.026), (0.075, 0.068, 0.052)), rough=0.9,
                     normal=g.bump(g.noise(wc, 60.0, 2, 0.5), 0.3, 0.01))
    g.output_material(b.outputs[0])
    bm = bmesh.new()
    DF = 3.0                                    # metres in front of the lens
    hw = DF * 18.0 / cam.data.lens; hh = hw * RES[1] / RES[0]            # half frame at that distance
    Rb = Matrix.Rotation(-math.pi / 2, 3, 'X')  # bag's flat underside toward camera-down
    # (x centre, top edge as a fraction of the half height, roll): the lip steps down from the left to the right
    for k, (xc, top, roll) in enumerate(((-hw - 0.10, -0.42, 0.10), (-hw + 0.38, -0.80, -0.05), (-hw + 0.86, -0.72, 0.04),
                                         (-hw + 0.10, -1.55, 0.0), (-hw + 0.60, -1.70, 0.0))):
        dressing._soft(bm, (0.50, 0.26, 0.17), (xc, top * hh - 0.085, -DF - 0.05 * k), lumps=0.012, sag=0.10, cuts=3,
                       seed=float(k + 1), rot=Matrix.Rotation(roll, 3, 'Z') @ Rb)
    me = bpy.data.meshes.new('s2_parapet'); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    ob = bpy.data.objects.new('s2_parapet', me); sc.collection.objects.link(ob)
    ob.matrix_world = Mw                       # built in camera space: x right, y up, -z ahead
    log('foreground parapet added')

look.setup(sc, preset='neutral', haze_mode='volume' if AIR else 'depth')     # no look in the render (tools/grade.py)
world.set_time(T)
if A.get('save'):
    sc.camera = cams[views[0]]
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A['save']))
    log('saved', A['save'])
if not A.get('norender') and 'anim' in A:
    sc.camera = cams[views[0]]
    for f in range(1, int(A['anim']) + 1):
        p = os.path.join(OUT, '%s_%04d.png' % (A.get('name', f's2_surface_{views[0]}'), f))
        t1 = time.time()
        ok.render_still(p, frame=f)
        log(f'rendered frame {f} in {time.time() - t1:.0f}s')
elif not A.get('norender'):
    for v in views:
        sc.camera = cams[v]
        p = os.path.join(OUT, (A['name'] if 'name' in A and len(views) == 1 else f's2_surface_{v}') + '.png')
        t1 = time.time()
        ok.render_still(p, frame=1)
        log(f'rendered {p} in {time.time() - t1:.0f}s')
