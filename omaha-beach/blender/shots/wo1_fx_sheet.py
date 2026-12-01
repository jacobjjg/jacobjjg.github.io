"""wo1 effects sheet: every fx.py effect on the beach at 06:40, each at four moments, composed into one image.

  OMAHA_CACHE=... python wo1_fx_sheet.py -- [--out DIR] [--res 320x180] [--samples 16] [--only 1,3] [--frames 25,36,72,168]
"""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import numpy as np
from mathutils import Vector
import ok, world, look, fx

A = ok.args()
OUT = A.get('out', '/tmp/omaha/wo1')
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '320x180').split('x'))
SAMPLES = int(A.get('samples', 16))
T = A.get('t', '06:40')
E = 24                                         # every burst goes off at frame 24 (1.0 s)
FRAMES = [int(v) for v in A.get('frames', '25,36,72,168').split(',')]
ONLY = [int(v) for v in A['only'].split(',')] if 'only' in A else None

ok.reset()
sc = bpy.context.scene
ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur='nomb' not in A, frames=(1, 240))
sc.cycles.device = 'CPU'
try:
    sc.view_settings.look = 'AgX - Base Contrast'
except Exception:
    pass
sc.cycles.volume_step_rate = 4.0
sc.cycles.volume_bounces = 2


def P(s, d, h=0.0, water=False):
    x, y = world.shore_xy(s, d)
    x, y = float(x), float(y)
    z = (world.sea_level(T) if water else world.ground_z(x, y)) + h
    return Vector((x, y, z))


focus = P(420, 150)
world.build(focus=(focus.x, focus.y), t=T, lod='preview', parts=('terrain', 'sea', 'sky', 'obstacles', 'vegetation') + (('haze',) if 'hazevol' in A else ()),
            radius={'vegetation': 60, 'obstacles': 900})
fx.init(fps=24)
d_wl = world.waterline_distance(T)

effects = []        # (label, camera loc, target, lens)
# 1 artillery burst on the sand (105 mm)
fx.group('fx_row_1')
p1 = P(430, 120)
fx.shell_burst(p1, E, 'sand', 105)
effects.append(('shell on sand', P(400, 175, 1.7), p1 + Vector((0, 0, 4)), 30))
# 2 burst in the water (105 mm)
fx.group('fx_row_2')
p2 = P(520, d_wl + 45, 0, water=True)
fx.shell_burst(p2, E, 'water', 105)
effects.append(('shell in water', P(490, d_wl - 15, 1.7), p2 + Vector((0, 0, 5)), 30))
# 3 hit on a landing craft (stand-in hull box at the waterline)
fx.group('fx_row_3')
p3 = P(610, d_wl + 60, 0.3, water=True)
hull = ok.box('craft_standin', (3.2, 11.0, 1.8), p3 + Vector((0, 0, 0.3)), (0, 0, 0.4), coll=fx.STATE['coll'])
ok.assign(hull, ok.principled('standin_grey', (0.09, 0.10, 0.09), 0.6))
fx.shell_burst(p3 + Vector((0, 0, 1.0)), E, 'craft', 88)
effects.append(('hit on a craft', P(575, d_wl - 15, 1.8), p3 + Vector((0, 0, 3)), 32))
# 4 MG 42 fire from the bluff into the water's edge and the sand: tracers, spouts, puffs
fx.group('fx_row_4')
gun = P(300, -170, 1.0)
tg = [P(395 + i * 6, d_wl + (-12 if i % 2 else 14), 0) for i in range(6)]
fx.mg_fire(gun, tg, 1, 200, 'mg42', water_z=world.sea_level(T))
effects.append(('MG 42 fire', P(420, d_wl - 16, 1.6), P(408, d_wl + 4, 0.6), 30))
# 5 burning vehicle: black oil smoke with fire at the base
fx.group('fx_row_5')
p5 = P(700, 165)
fx.smoke_column(p5, 1, 240, 'oil')
effects.append(('burning vehicle', P(640, 230, 2.5), p5 + Vector((0, 0, 9)), 28))
# 6 grass fires on the bluff (Dog White / Dog Red style), seen from the flat
fx.group('fx_row_6')
fx.grass_fire_smoke(250, 650, 1, 240, density=1.0, spacing=45)
effects.append(('bluff grass fires', P(420, 140, 2.0), P(430, -230, 25), 28))
# 7 sparks on a hedgehog, MG muzzle flash, embers
fx.group('fx_row_7')
p7 = P(470, 119, 0.9)
for k in range(5):
    fx.sparks(p7 + Vector((0, 0, 0.1 * k)), (0.2, 0.8, 0.5), E + k * 3, n=50, seed=k)
fx.muzzle_flash(P(462, 112, 0.5), (0.3, 1, 0.05), list(range(10, 200)), 'mg42')
fx.embers(P(466, 116, 0.1), 1, 240, rate=40)
fx.fire_flicker(P(466, 116, 0.1), 1, 240, size=0.6)
effects.append(('sparks / muzzle / embers', P(474, 108, 1.4), P(466, 116, 0.8), 30))
fx.finish()
if 'nolook' not in A:
    look.setup(sc, grain=0.0, haze=0.0 if 'nohaze' in A else 1.0)
world.set_time(T)

cams = []
for i, (lab, c0, tgt, lens) in enumerate(effects):
    c = ok.camera(f'cam_{i + 1}', c0, tgt, lens=lens)
    c.data.clip_end = 60000
    cams.append(c)
if 'dbg' in A:
    import numpy as np
    nt = sc.compositing_node_group
    out = [n for n in nt.nodes if n.bl_idname == 'NodeGroupOutput'][0]
    sc.camera = cams[0]
    sc.render.image_settings.file_format = 'OPEN_EXR'
    for n in list(nt.nodes):
        if n.bl_idname not in ('ShaderNodeMix', 'CompositorNodeGlare', 'CompositorNodeHueSat', 'CompositorNodeColorBalance', 'CompositorNodeRLayers'):
            continue
        o = n.outputs[2] if n.bl_idname == 'ShaderNodeMix' else n.outputs[0]
        nt.links.new(o, out.inputs[0])
        pth = os.path.join(OUT, 'dbg.exr'); ok.render_still(pth, frame=34)
        im = bpy.data.images.load(pth); a = np.array(im.pixels[:]).reshape(RES[1], RES[0], 4)[..., :3]; bpy.data.images.remove(im)
        reg = a[int(RES[1]*0.45):int(RES[1]*0.6), int(RES[0]*0.4):int(RES[0]*0.6)]
        print('DBG', n.name, getattr(n, 'blend_type', ''), 'max', reg.max().round(3), 'min', reg.min().round(3), 'mean', reg.mean().round(3))
    raise SystemExit
tiles = {}
for i, c in enumerate(cams):
    if ONLY and (i + 1) not in ONLY:
        continue
    sc.camera = c
    for k in range(1, len(cams) + 1):
        cl = bpy.data.collections.get(f'fx_row_{k}')
        if cl:
            cl.hide_render = (k != i + 1)
    for f in FRAMES:
        p = os.path.join(OUT, f'fx_{i + 1}_{f:03d}.png')
        ok.render_still(p, frame=f)
        tiles[(i, f)] = p
# compose the sheet: rows = effects, columns = moments
W, H = RES
rows = [i for i in range(len(cams)) if not ONLY or (i + 1) in ONLY]
sheet = np.zeros((H * len(rows), W * len(FRAMES), 4), np.float32)
for r, i in enumerate(rows):
    for cidx, f in enumerate(FRAMES):
        im = bpy.data.images.load(tiles[(i, f)])
        px = np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)
        y0 = (len(rows) - 1 - r) * H
        sheet[y0:y0 + H, cidx * W:(cidx + 1) * W] = px
        bpy.data.images.remove(im)
img = bpy.data.images.new('sheet', W * len(FRAMES), H * len(rows), alpha=False)
img.pixels = sheet.ravel()
img.filepath_raw = os.path.join(OUT, 'wo1_fx_sheet.png' if not ONLY else f'wo1_fx_sheet_{"_".join(map(str, ONLY))}.png')
img.file_format = 'PNG'
img.save()
print('WROTE', img.filepath_raw, [e[0] for e in effects], 'frames', FRAMES)
