"""mo2_landing_beats.py - close test of the landing beats motion.crowd() now plays (preview of the motion library,
not a film shot): an LCA boat team (A/116 style, assault.md) seated on benches, standing and leaving one at a time by
the narrow bow door; an LCVP whose side files go OVER THE SIDE; men hit on the ramp, in deep water (floating up face
down, or drowning under their load), in the shallows and on the sand; exhausted men walking and staggering.

  OMAHA_CACHE=... /opt/bpy311/bin/python blender/shots/mo2_landing_beats.py -- --out DIR [--frames 30,60,90,120]
        [--res 640x360] [--samples 16] [--save file.blend] [--cam lca|side|beach|all]

Craft and terrain are placeholders (the craft library builds the real LCVP / LCA); terrain is mo1's 1:25 beach with a
sandbar and runnel, water at z = 0.
"""
import sys, os, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy, bmesh
import ok, motion

A = ok.args()
OUT = A.get('out', '/tmp/mo2'); os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
FR = [int(x) for x in A.get('frames', '30,60,90,120').split(',') if x]
t0 = time.time()
ok.reset()
sc = ok.render_setup(res=RES, samples=int(A.get('samples', 16)), preview=True, motion_blur=True, frames=(1, 120))
ok.world_overcast(sun_elev_deg=14, sun_az_deg=110, strength=0.8)
ok.sun(elev_deg=18, az_deg=120, strength=1.3, angle_deg=25)


def ground_z(x, y):
    z = -0.04 * y - 0.25
    z += 0.22 * math.exp(-((y - 7.5) / 2.2) ** 2)
    z -= 0.22 * math.exp(-((y - 3.5) / 1.3) ** 2)
    z += 0.05 * math.sin(x * 0.37) * math.sin(y * 0.21)
    return z


bm = bmesh.new()
vs = {}
nx = ny = 120
X0, X1, Y0, Y1 = -30, 30, -30, 30
for j in range(ny + 1):
    for i in range(nx + 1):
        x = X0 + (X1 - X0) * i / nx
        y = Y0 + (Y1 - Y0) * j / ny
        vs[i, j] = bm.verts.new((x, y, ground_z(x, y) - (0.0 if y < 11 else 1.2 * min(1.0, (y - 11) / 3))))
for j in range(ny):
    for i in range(nx):
        bm.faces.new((vs[i, j], vs[i + 1, j], vs[i + 1, j + 1], vs[i, j + 1]))
gro = ok.mesh_from_bmesh('beach', bm, smooth=True)
sand = ok.principled('wet_sand', (0.16, 0.14, 0.10), 0.7)
ok.noise_color(sand, (0.11, 0.095, 0.07), (0.20, 0.17, 0.12), scale=0.6, rough_range=(0.55, 0.85), bump=0.12, bump_scale=8)
ok.assign(gro, sand)
wat = ok.box('sea', (120, 120, 0.02), (0, 20, -0.01))
wm = ok.principled('sea', (0.035, 0.055, 0.05), 0.12, transmission=0.0)
ok.noise_color(wm, (0.025, 0.04, 0.035), (0.05, 0.075, 0.065), scale=0.08, rough_range=(0.06, 0.25), bump=0.35,
               bump_scale=1.6, coords='Generated')
ok.sock(ok._bsdf(wm), 'Alpha').default_value = 0.85
ok.assign(wat, wm)
hull = ok.principled('craft', (0.22, 0.24, 0.23), 0.6)
GROUPS = []
for ci, (cx, typ) in enumerate(((-3.0, 'lca'), (5.0, 'lcvp'))):
    by = 11.5
    deck = 0.40 if typ == 'lca' else 0.35
    beam = 3.05 if typ == 'lca' else 3.3
    parts = [ok.box(f'c{ci}_floor', (beam - 0.2, 10.0, 0.1), (cx, by + 5.2, deck - 0.05)),
             ok.box(f'c{ci}_sideL', (0.12, 10.5, 1.5), (cx - beam / 2, by + 5.2, deck + 0.4)),
             ok.box(f'c{ci}_sideR', (0.12, 10.5, 1.5), (cx + beam / 2, by + 5.2, deck + 0.4)),
             ok.box(f'c{ci}_stern', (beam, 0.15, 1.8), (cx, by + 10.4, deck + 0.5)),
             ok.box(f'c{ci}_ramp', (0.9 if typ == 'lca' else 2.0, 2.0, 0.06), (cx, by - 1.0, deck - 0.25),
                    rot=(math.radians(-15), 0, 0))]
    if typ == 'lca':
        for sx in (-1, 1):
            parts.append(ok.box(f'c{ci}_door{sx}', (1.0, 0.1, 1.4), (cx + sx * 1.0, by - 0.02, deck + 0.4)))
        for bx_ in (-0.95, 0.0, 0.95):
            parts.append(ok.box(f'c{ci}_bench{bx_}', (0.32, 7.0, 0.06), (cx + bx_, by + 4.6, deck + 0.40)))
    for p in parts:
        ok.assign(p, hull)
    g = dict(seed=10 + ci, lcvp=dict(type=typ, pos=(cx, by), heading=0.0, deck_z=deck, cols=3, beam=beam,
                                      exit=6 if typ == 'lca' else 14, gap=14, row_gap=16,
                                      over_side=0.7 if typ == 'lcvp' else 0.0),
             path=[(cx * 1.2, -30.0)], seq=[dict(act='auto', until_s=60.0)], speed_spread=0.1,
             fatigue=0.6, stagger=0.8, crawl_surf=0.15,
             fall=dict(zones=dict(ramp=0.2, deep=0.25, shallow=0.15, sand=0.2), delay=dict(deep=20, shallow=20, sand=30)))
    if typ == 'lca':
        g.update(boat_team=True, count=int(A.get('team', 18)))
    else:
        g.update(count=15, kinds={'us_116_rifleman': 0.8, 'us_bar_gunner': 0.2})
    GROUPS.append(g)
cams = dict(lca=((1.8, 4.2, 1.5), (-3.0, 9.8, 0.5)), side=((10.5, 6.5, 2.0), (5.0, 12.0, 0.6)),
            beach=((0.5, -2.5, 1.2), (0.5, 8.0, 0.0)))
cobj = {k: ok.camera('cam_' + k, v[0], v[1], lens=32) for k, v in cams.items()}
res = motion.crowd(dict(name='mo2', groups=GROUPS), coll=ok.collection('crowd'), ground_z=ground_z, water_z=0.0,
                   camera=cobj['lca'], frames=(1, 120), preroll=0, verbose=True, max_lod=(2, 16))
print('crowd built', res['stats'], round(time.time() - t0, 1), 's', flush=True)
for m in res['men']:
    print(m.idx, m.role or m.kind, m.lod, [(sg[0], round(sg[2]), round(sg[3])) for sg in m.segs])
sel = A.get('cam', 'all')
for k in (cams if sel == 'all' else sel.split(',')):
    sc.camera = cobj[k]
    for f in FR:
        p = os.path.join(OUT, f'mo2_{k}_f{f:03d}.png')
        ok.render_still(p, frame=f)
        print('rendered', p, round(time.time() - t0, 1), flush=True)
if A.get('save'):
    bpy.ops.wm.save_as_mainfile(filepath=A['save'])
