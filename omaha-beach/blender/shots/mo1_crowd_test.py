"""mo1_crowd_test.py - motion.crowd() test: men off two LCVPs and one LCA (an A/116-style boat team) onto a sloping
wet beach (120 frames), with per-zone hits (ramp / deep / shallow / sand), floating bodies, over-the-side exits,
exhausted walkers, staggers and men crawling out of the surf.

  OMAHA_CACHE=... /opt/bpy311/bin/python blender/shots/mo1_crowd_test.py -- --out DIR [--frames 1,40,80,120]
        [--res 640x360] [--samples 16] [--count 20] [--save file.blend] [--lod auto|crowd] [--lca 1|0]
        [--falls zones|legacy] [--cam2 x,y,z,tx,ty,tz]  (second camera, e.g. from the sea behind the craft)

The craft are placeholder boxes (the craft library builds the real LCVP); terrain: a 1:25 beach with a runnel
behind a sandbar (defences.md: sandbars and runnels near the low-water line, runnels deep enough to drown in),
water at z = 0.  Men pre-roll 150 frames, so at frame 1 the first files are already wading and running.
"""
import sys, os, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import ok, motion

A = ok.args()
OUT = A.get('out', '/tmp/mo_crowd'); os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 16))
FR = [int(x) for x in A.get('frames', '1,40,80,120').split(',') if x]
COUNT = int(A.get('count', 20))
A_CAM = [float(v) for v in A.get('cam', '7.0,-15.0,2.6').split(',')]
t0 = time.time()
ok.reset()
sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=True, frames=(1, 120))
ok.world_overcast(sun_elev_deg=14, sun_az_deg=110, strength=0.8)
ok.sun(elev_deg=18, az_deg=120, strength=1.3, angle_deg=25)

WATER = 0.0


def ground_z(x, y):
    """Beach rising to -Y (inland): 1:25 average, a sandbar near y = +7 with a runnel shoreward of it."""
    z = -0.04 * y - 0.25
    z += 0.22 * math.exp(-((y - 7.5) / 2.2) ** 2)          # bar
    z -= 0.22 * math.exp(-((y - 3.5) / 1.3) ** 2)          # runnel
    z += 0.05 * math.sin(x * 0.37) * math.sin(y * 0.21)
    return z


# ---- terrain mesh
import bmesh
bm = bmesh.new()
nx, ny = 120, 120
X0, X1, Y0, Y1 = -45, 45, -45, 40
vs = {}
for j in range(ny + 1):
    for i in range(nx + 1):
        x = X0 + (X1 - X0) * i / nx
        y = Y0 + (Y1 - Y0) * j / ny
        vs[i, j] = bm.verts.new((x, y, ground_z(x, y)))
for j in range(ny):
    for i in range(nx):
        bm.faces.new((vs[i, j], vs[i + 1, j], vs[i + 1, j + 1], vs[i, j + 1]))
gro = ok.mesh_from_bmesh('beach', bm, smooth=True)
sand = ok.principled('wet_sand', (0.16, 0.14, 0.10), 0.7)
ok.noise_color(sand, (0.11, 0.095, 0.07), (0.20, 0.17, 0.12), scale=0.6, rough_range=(0.55, 0.85), bump=0.12, bump_scale=8)
ok.assign(gro, sand)
wat = ok.box('sea', (200, 200, 0.02), (0, 20, WATER - 0.01))
wm = ok.principled('sea', (0.035, 0.055, 0.05), 0.12, transmission=0.0)
ok.noise_color(wm, (0.025, 0.04, 0.035), (0.05, 0.075, 0.065), scale=0.08, rough_range=(0.06, 0.25), bump=0.35, bump_scale=1.6, coords='Generated')
nd = wm.node_tree.nodes
b = ok._bsdf(wm)
ok.sock(b, 'Alpha').default_value = 0.88
ok.assign(wat, wm)

# ---- three placeholder LCVPs: 11 x 3.3 m, ramp hinge at the bow (bow toward -Y), deck 0.35 m above the sea
craft = []
hull = ok.principled('lcvp', (0.22, 0.24, 0.23), 0.6)
GROUPS = []
KINDS = {'us_116_rifleman': 0.7, 'us_bar_gunner': 0.1, 'us_engineer': 0.08, 'us_officer': 0.04, 'us_medic': 0.04,
         'us_radioman': 0.04}
# per-zone hit probabilities (assault.md: A/116 ineffective within 10-15 min - men hit as the ramps dropped, in the
# water and on the flat); --falls legacy keeps the old 'only where the water is < 0.5 m' behaviour
ZONES = dict(ramp=0.10, deep=0.10, shallow=0.10, sand=0.14)
for ci, cx in enumerate((-11.0, 0.5, 12.0)):
    by = 9.0 + (ci - 1) * 1.2 + (0.6 if ci == 2 else 0.0)
    lca = (ci == 1 and A.get('lca', '1') == '1')
    deck = 0.40 if lca else 0.35
    beam = 3.05 if lca else 3.3
    parts = [ok.box(f'craft{ci}_floor', (beam - 0.2, 10.0, 0.1), (cx, by + 5.2, deck - 0.05)),
             ok.box(f'craft{ci}_sideL', (0.12, 10.5, 1.5), (cx - beam / 2, by + 5.2, deck + 0.4)),
             ok.box(f'craft{ci}_sideR', (0.12, 10.5, 1.5), (cx + beam / 2, by + 5.2, deck + 0.4)),
             ok.box(f'craft{ci}_stern', (beam, 0.15, 1.8), (cx, by + 10.4, deck + 0.5))]
    if lca:
        # LCA: armoured sides, partial canopy over the well, narrow bow door (forces.md); benches along the files
        parts.append(ok.box(f'craft{ci}_canopy', (beam, 6.0, 0.06), (cx, by + 6.6, deck + 1.25)))
        for bx_ in (-0.95, 0.0, 0.95):
            parts.append(ok.box(f'craft{ci}_bench{bx_}', (0.32, 7.0, 0.06), (cx + bx_, by + 4.6, deck + 0.40)))
        for sx in (-1, 1):
            parts.append(ok.box(f'craft{ci}_door{sx}', (1.0, 0.1, 1.4), (cx + sx * 1.0, by - 0.02, deck + 0.4)))
    rmp = ok.box(f'craft{ci}_ramp', (0.9 if lca else 2.0, 2.0, 0.06), (cx, by - 1.0, deck - 0.25), rot=(math.radians(-15), 0, 0))
    parts.append(rmp)
    for p in parts:
        ok.assign(p, hull)
    falls = dict(prob=0.22, frames=(-120, 115)) if A.get('falls') == 'legacy' else dict(zones=ZONES)
    g = dict(count=COUNT, seed=ci, kinds=KINDS,
             lcvp=dict(type='lca' if lca else 'lcvp', pos=(cx, by), heading=0.0, deck_z=deck, cols=3,
                       exit=-200 + ci * 26, row_gap=30, gap=20, over_side=0.25 if ci == 2 else 0.0, beam=beam),
             path=[(cx * 1.4, -40.0)],
             seq=[dict(act='auto', until_s=14.0 + (ci % 2) * 3), dict(act='sprint_crouched', until_s=25.0),
                  dict(act='dive_prone'), dict(act='prone_fire', frames=999)],
             fall=falls, speed_spread=0.12, fatigue=0.45, crawl_surf=0.08, stagger=0.4)
    if lca:
        # A/116-style assault boat team off an LCA (assault.md): officer first, BAR, bazooka, mortar, flame, demo
        g.update(boat_team=True, count=min(31, max(COUNT, 12)))
        g['seq'] = [dict(act='auto', until_s=40.0)]
    GROUPS.append(g)

cam = ok.camera('cam', (A_CAM[0], A_CAM[1], A_CAM[2]), (-2.0, 5.0, 0.2), lens=float(A.get('lens', 35)))
cam.data.dof.use_dof = False
res = motion.crowd(dict(name='mo1', groups=GROUPS), coll=ok.collection('crowd'), ground_z=ground_z, water_z=WATER,
                   camera=cam, frames=(1, 120), preroll=320, verbose=True, lod=A.get('lod') if A.get('lod') not in (None, 'auto') else None)
print('crowd built', res['stats'], round(time.time() - t0, 1), 's', flush=True)
if A.get('debug'):
    for m in res['men']:
        print(m.idx, m.kind, m.lod, 'aseed', m.aseed, 'fall', None if m.fall_f is None else round(m.fall_f), [(sg[0], round(sg[2]), round(sg[3])) for sg in m.segs])
cams = [('', cam)]
if A.get('cam2'):
    c2 = [float(v) for v in A['cam2'].split(',')]
    cams.append(('sea_', ok.camera('cam2', tuple(c2[:3]), tuple(c2[3:6]) if len(c2) >= 6 else (0.0, 2.0, 0.0), lens=35)))
for tag, cm in cams:
    sc.camera = cm
    for f in FR:
        path = os.path.join(OUT, f'mo1_crowd_{tag}f{f:03d}.png')
        ok.render_still(path, frame=f)
        print('rendered', path, round(time.time() - t0, 1), flush=True)
if A.get('save'):
    bpy.ops.wm.save_as_mainfile(filepath=A['save'])
