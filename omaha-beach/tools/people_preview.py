"""people_preview.py - look-development renders for blender/lib/people.py.

  OMAHA_CACHE=... python people_preview.py -- --out DIR [--kinds a,b,c] [--lod hero] [--pose stand|crouch|kneel_aim|
         prone|crawl|wade|wounded|dead|drag|crouch_run|apose]
         [--light studio|overcast] [--view front|back34|both] [--res 640x360] [--samples 24] [--seed 1]
         [--shot lineup|head|chest|single] [--state wet,sand]
"""
import sys, os, time, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender', 'lib'))
import bpy
import ok, people

A = ok.args()
OUT = A.get('out', '/tmp/pe')
os.makedirs(OUT, exist_ok=True)
KINDS = A.get('kinds', 'us_116_rifleman').split(',')
LOD = A.get('lod', 'hero')
POSE = A.get('pose', 'stand')
LIGHT = A.get('light', 'studio')
VIEW = A.get('view', 'both')
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
SEED = int(A.get('seed', 1))
SHOT = A.get('shot', 'lineup')
STATE = A.get('state', '')
PREFIX = A.get('prefix', 'pe1_')
t0 = time.time()
ok.reset()
sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=False)
sc.cycles.max_bounces = 8
C = ok.collection('people')
men = []
gap = 0.85
for i, k in enumerate(KINDS):
    x = (i - (len(KINDS) - 1) / 2) * gap
    s = people.make_soldier(k, SEED + i, lod=LOD, coll=C, loc=(x, 0, 0), pose=POSE)
    if STATE:
        st = dict(kv.split('=') for kv in STATE.split(','))
        people.set_state(s, **{k_: float(v) for k_, v in st.items()})
    men.append(s)
    print('built', k, round(time.time() - t0, 1), 's', 'tris', people.tri_count(s))
W = len(KINDS) * gap
# ---- set
if LIGHT == 'studio':
    w = bpy.data.worlds.new('W'); sc.world = w
    nt = w.node_tree; bg = nt.nodes['Background']; bg.inputs['Color'].default_value = (0.32, 0.32, 0.33, 1); bg.inputs['Strength'].default_value = 0.35
    # cyclorama
    import bmesh
    bm = bmesh.new()
    fl = ok.box('cyc_floor', (80, 80, 0.02), (0, 0, -0.01))
    bw = ok.box('cyc_back', (80, 0.02, 30), (0, 30, 10))
    bf = ok.box('cyc_front', (80, 0.02, 30), (0, -30, 10))
    mg = ok.principled('cyc', (0.18, 0.18, 0.18), 0.85)
    ok.assign(fl, mg); ok.assign(bw, mg); ok.assign(bf, mg)
    def area(name, loc, tgt, size, power, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, 'AREA'); ld.size = size; ld.energy = power; ld.color = col
        ob = bpy.data.objects.new(name, ld); sc.collection.objects.link(ob); ob.location = loc; ok.look_at(ob, tgt)
    area('key', (-3.0, -4.0, 4.0), (0, 0, 1.0), 3.0, 900, (1.0, 0.96, 0.9))
    area('fill', (4.5, -3.0, 2.0), (0, 0, 1.0), 4.0, 280, (0.9, 0.95, 1.0))
    area('rim', (1.5, 4.0, 3.5), (0, 0, 1.4), 2.0, 600)
else:
    ok.world_overcast(sun_elev_deg=12, sun_az_deg=110, strength=1.0)
    ok.sun(elev_deg=12, az_deg=110, strength=1.2, angle_deg=30)
    fl = ok.box('sand', (200, 200, 0.02), (0, 0, -0.01))
    m = ok.principled('sand', (0.33, 0.29, 0.21), 0.9)
    ok.noise_color(m, (0.30, 0.26, 0.19), (0.40, 0.35, 0.26), scale=3.0, rough_range=(0.75, 0.95), bump=0.2, bump_scale=60)
    ok.assign(fl, m)
# ---- cameras
def shoot(tag, loc, tgt, lens):
    cam = ok.camera('cam_' + tag, loc, tgt, lens=lens)
    ok.render_still(os.path.join(OUT, f'{PREFIX}{tag}.png'))
    print('rendered', tag, round(time.time() - t0, 1))
H = 0.98 if POSE in ('apose', 'stand', 'wade') else (0.3 if POSE in ('prone', 'crawl', 'dead') else 0.72)
aspect = RES[0] / RES[1]
vfov = 2 * math.atan(36.0 / aspect / 2 / 50.0)
dist = max(1.15 / math.tan(vfov / 2), (W + 0.5) / 2 / math.tan(vfov / 2) / aspect)
name = A.get('name', f'{SHOT}_{POSE}_{LIGHT}')
if SHOT == 'lineup':
    if VIEW in ('front', 'both'):
        shoot(name + '_front', (0.0, -dist, H + 0.25), (0, 0, H), 50)
    if VIEW in ('back34', 'both'):
        shoot(name + '_back34', (dist * 0.62, dist * 0.78, H + 0.45), (0, 0, H), 50)
elif SHOT == 'head':
    s = men[0]
    hb = s['armature'].pose.bones['mixamorig:Head']
    hp = s['armature'].matrix_world @ hb.head
    shoot(name + '_head34', (hp.x - 0.33, hp.y - 0.62, hp.z + 0.10), (hp.x, hp.y, hp.z + 0.05), 70)
    shoot(name + '_headprofile', (hp.x + 0.7, hp.y - 0.15, hp.z + 0.08), (hp.x, hp.y, hp.z + 0.05), 70)
elif SHOT == 'chest':
    s = men[0]
    sb = s['armature'].pose.bones['mixamorig:Spine1']
    sp = s['armature'].matrix_world @ sb.head
    shoot(name + '_chest', (sp.x + 0.45, sp.y - 1.15, sp.z + 0.15), (sp.x, sp.y, sp.z + 0.02), 50)
    shoot(name + '_back', (sp.x - 0.5, sp.y + 1.2, sp.z + 0.25), (sp.x, sp.y, sp.z + 0.05), 50)
if A.get('save'):
    bpy.ops.wm.save_as_mainfile(filepath=A['save'])
print('done', round(time.time() - t0, 1))
