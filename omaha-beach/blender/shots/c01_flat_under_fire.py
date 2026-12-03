"""c01_flat_under_fire.py - combat shot 1: the run across the open flat under machine-gun fire, Dog Green, 06:40.

What the frame is for: the fighting itself.  The lens is 2.6 m up (a cameraman on a stranded vehicle), 60 mm,
looking down the lanes the men have to cross.  They come toward it bent double out of the obstacle belt; MG 42
bursts from the Vierville strongpoints on the flank walk across the wet sand through them (tracers cross the frame
from the left); men are hit in mid-stride and go down; mortar bombs burst among them and in the shallows behind.
(A first version with the lens 0.75 m over the sand and 100 mm squeezed everything into one dark band on the
horizon: half the frame was empty sand.  The height is what spreads the men over the frame.)

  OMAHA_CACHE=... python omaha-beach/blender/shots/c01_flat_under_fire.py -- --out DIR [--quality preview|final]
      [--stills 20,50,80] [--res 960x540] [--samples 32] [--t 06:40] [--save c01.blend] [--norender 1]
      [--s -1800] [--cam_sdh=-1778,128,2.6] [--aim_sdh=-1790.5,153,0] [--lens 60] [--fstop 5.6]   s = the lanes'
                                     centre line; camera and aim in shore coordinates (s, d, height)
      [--men 45] [--prob 0.45]       runners and the fraction of them hit during the shot
      [--spray 1.6] [--tracer_every 2]   size of the bullet strikes (1 = fx.mg_fire's own); every n-th round a tracer
      [--static 1.0] [--mortars 1] [--veils 0.5] [--vis 3.0] [--smoke 0.2] [--exposure 0.4]
  then  python3 omaha-beach/tools/grade.py --dir DIR OUT --look beach

THE 120 FRAMES: men are already crossing when the shot opens.  Every man who is hit is hit by a burst: the line of
strikes is laid so that it reaches him on the frame his fall starts (battle.hits gives the frame and the place from
the crowd's own plan), so no man drops without the rounds arriving and no burst goes through a man who runs on.
Mortar bombs at 22 and 71 (sand) and 48 and 97 (water).

WHERE AND WHEN: Dog Green, in front of the Vierville draw, about 06:40 BDST: A Company, 116th Infantry, landed at
06:36 into the fire of WN71 and WN72 and was destroyed as a fighting unit within minutes (research/assault.md).
The tide is low: some 200 m of flat between the water and the shingle.  The guns are WN71's and WN72's MG 42s;
invented: every individual man, burst and bomb (no record gives them one by one).
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('c01', defaults=dict(t='06:40', shot_frames='1-120'))
import ok, world, world_props, fx, look, battle, dressing, motion

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25                     # LOOK.md: the battle shutter
F0, F1 = S.f0, S.f1
CS = S.get('s', -1800.0, float)
CAM = S.get('cam_sdh', '-1778,128,2.6', tuple)
AIM = S.get('aim_sdh', '-1790.5,153,0.0', tuple)
CD = CAM[1]
DENS = [(CS - 200.0, CS + 200.0, 1.0)]
world_props.set_density(DENS)
B = battle.Beach(T, seed=S.seed + 601, coll_prefix='c01')
SEA = B.sea
WL = B.waterline(CS)
S.log(f'sea {SEA:+.2f}; water edge at d {WL:.0f}')


def sdh(s, d, h=0.0):
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), SEA) + h))


# the lens: low on the sand landward of the inner hedgehog row, looking out along the men's lanes
cam_loc = sdh(*CAM)
aim = sdh(*AIM)
cam = S.camera('cam_c01', cam_loc, aim, lens=S.get('lens', 60.0, float), fstop=S.get('fstop', 5.6, float),
               focus=S.get('focus', 26.0, float))
view = (aim - cam_loc).normalized()
JOLTS = [(F0 + 22, 1.6), (F0 + 71, 1.2)]
shot.handheld(cam, amp_deg=S.get('shake', 0.22, float), amp_m=0.008, seed=S.seed + 5, breathe=True, jolts=JOLTS)

K116 = {'us_116_rifleman': 0.78, 'us_bar_gunner': 0.08, 'us_engineer': 0.07, 'us_officer': 0.03, 'us_medic': 0.02,
        'us_radioman': 0.02}
# ---------------------------------------------------------------------------------------- the men already down
STATIC = S.get('static', 1.0, float)
if STATIC > 0:
    B.stage_flat(CS - 22.0, CS + 14.0, CD + 10.0, CD + 80.0, knots=int(5 * STATIC), loose=int(16 * STATIC),
                 cam=(cam_loc.x, cam_loc.y), aim=(aim.x, aim.y), near=30.0, seed=3, kinds=K116, runners=0.0,
                 cone_deg=17.0)
    B.casualties(CS - 30.0, CS + 20.0, int(16 * STATIC), CD + 6.0, WL + 2.0, seed=4, kinds=K116)
    B.floaters(CS - 50.0, CS + 30.0, int(10 * STATIC), seed=5, kinds=K116)
S.log(f'static men {len(B.static_men)}')

# ---------------------------------------------------------------------------------------- the men who run
N = S.get('men', 45, int)
PROB = S.get('prob', 0.45, float)
FALL = dict(prob=PROB, frames=(F0 + 6, F1 - 26))
groups = []
# three waves down the same lanes, stacked in depth: about 25, 45 and 65 m from the lens when the shot opens
# (they run 3-4 m/s: some 18 m closer by the end); the lanes pass 8 m to the left of the lens
for k, (d_from, cnt, lat) in enumerate(((CD + 24.0, N // 3, 5.0), (CD + 44.0, N // 3, 6.0),
                                        (CD + 66.0, N - 2 * (N // 3), 9.0))):
    a, b = B.xy(CS + 2.0 + 0.2 * (d_from - CD), d_from), B.xy(CS + 14.0, CD - 30.0)
    groups.append(dict(count=cnt, seed=B.seed * 103 + 20 + k, path=[a, b], start=F0 - 60, start_spread=70,
                       lateral=lat, seq=[dict(act='auto', until_s=600.0)], speed_spread=0.15, fatigue=0.35,
                       stagger=0.4, fall=FALL, kinds=K116, run=dict(run_loaded=0.3, sprint_crouched=0.7)))
res = motion.crowd(dict(name='c01', groups=groups), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                   frames=(F0, F1), preroll=70, max_lod=(0, 10), lod_dist=(6.0, 30.0), seed=S.seed)
S.log(f'crowd: {res["stats"]}')
HITS = battle.hits(res, B.gz)
S.log('hits: ' + ', '.join(f'{h["frame"]:.0f}@{(Vector(h["pos"]) - cam_loc).length:.0f}m' for h in HITS))

# ---------------------------------------------------------------------------------------- the world
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                air=dict(visibility_km=S.get('vis', 3.0, float), smoke=S.get('smoke', 0.2, float)),
                pools=S.get('pools', 1.0, float), obstacle_density=DENS, sand_patch=True)
S.log('world built')
dressing.scatter(CS - 40.0, CS + 50.0, t=T, amount=S.get('clutter', 1.2, float), view=W['view'])

# ---------------------------------------------------------------------------------------- the fire
fx.init(fps=24, t=T)
gx, gy = world.landmark('WN72')
gun = Vector((float(gx), float(gy), B.gz(float(gx), float(gy)) + 2.0))
V = fx.MG['mg42']['v'] * 0.85
rs = random.Random(S.seed + 9)
EV = []
TR = S.get('tracer_every', 2, int)
for i, h in enumerate(HITS):
    p = Vector(h['pos'])
    los = Vector((p.x - gun.x, p.y - gun.y, 0.0))
    rng_m = los.length
    los.normalize()
    side = Vector((-los.y, los.x, 0.0))
    lead = rng_m / V * 24.0
    # the burst walks 5-7 m across the sand, reaches the man on the frame he is hit, and runs on past him
    w = rs.uniform(5.0, 7.0) * rs.choice((-1.0, 1.0))
    tg = []
    for u in (-1.0, -0.5, 0.0, 0.45):
        q = p + side * (w * u) + los * rs.uniform(-0.6, 0.6) * abs(u)
        tg.append((q.x, q.y, B.gz(q.x, q.y) + (0.9 if u == 0.0 else 0.0)))
    EV += fx.mg_fire(tuple(gun), tg, h['frame'] - 9 - lead, h['frame'] + 4 - lead, 'mg42', water_z=SEA,
                     seed=S.seed + 40 + i, walk=True, bursts=False, dispersion=0.22, range_dispersion=2.2,
                     flashes=False, tracer_every=TR, impacts=False, tracer_radius=0.014)
# bursts that hit nobody: long ones raking the lanes between the men who are hit
for k, (f, d_a, d_b, ds) in enumerate(((F0 + 2, CD + 14.0, CD + 26.0, -3.0), (F0 + 20, CD + 50.0, CD + 36.0, 5.0),
                                       (F0 + 38, CD + 34.0, CD + 20.0, 5.0), (F0 + 54, CD + 12.0, CD + 20.0, 2.0),
                                       (F0 + 70, CD + 60.0, CD + 42.0, -6.0), (F0 + 88, CD + 22.0, CD + 36.0, 2.0),
                                       (F0 + 104, CD + 10.0, CD + 18.0, -2.0))):
    pa, pb = sdh(CS + ds - 9.0, d_a), sdh(CS + ds + 5.0, d_b)
    lead = (pa - gun).length / V * 24.0
    EV += fx.mg_fire(tuple(gun), [tuple(pa), tuple(pb)], f - lead, f + 16 - lead, 'mg42', water_z=SEA,
                     seed=S.seed + 70 + k, walk=True, bursts=False, dispersion=0.3, range_dispersion=2.5,
                     flashes=False, tracer_every=TR, impacts=False, tracer_radius=0.014)
# the strikes, drawn here so that their size can be set for this lens (fx.mg_fire's own are 0.35-0.75 m sprays)
SPRAY = S.get('spray', 1.6, float)
for i, (hf, hp, surf) in enumerate(EV):
    dv = Vector((hp.x - gun.x, hp.y - gun.y, 0.0)).normalized()
    fx.impact(hp, hf, surf, seed=i, scale=SPRAY, direction=(dv.x, dv.y, 0.0))
S.log(f'rounds: {len(EV)} from WN72, {(gun - cam_loc).length:.0f} m from the lens, bearing '
      f'{shot.compass(gun.x - cam_loc.x, gun.y - cam_loc.y):.0f} (view {shot.compass(view.x, view.y):.0f})')
if S.get('mortars', 1, int):
    for k, (f, ds, dd, surf) in enumerate(((F0 + 22, -6.0, 36.0, 'sand'), (F0 + 48, -9.0, WL - CD + 14.0, 'water'),
                                           (F0 + 71, 3.0, 24.0, 'sand'), (F0 + 97, 11.0, WL - CD + 30.0, 'water'))):
        p = sdh(CS + ds, CD + dd)
        fx.shell_burst(tuple(p), f, surf, calibre=81, seed=S.seed + k, shape='mortar')
VEILS = S.get('veils', 0.5, float)
if VEILS > 0:
    fx.ground_smoke(CS - 40.0, CS + 50.0, CD + 30.0, CD + 130.0, F0, F1, amount=VEILS, seed=S.seed + 3,
                    clear=(cam_loc.x, cam_loc.y, 25.0))
fx.finish()
S.log('fx done')
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.4, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
