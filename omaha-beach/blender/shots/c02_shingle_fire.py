"""c02_shingle_fire.py - combat shot 2: firing back from the shingle, Dog White, 07:45.

What the frame is for: the Americans fighting back.  The lens is knee high on the dry sand in front of the
shingle bank, 28 mm, looking along the firing line: the bank and the bluff on the left, the kneeling riflemen on
the right.  Men lie at the foot of the stones and kneel behind them firing M1s up at the crest; more men come
sprinting in off the flat through the frame, throw themselves down and start to fire; machine-gun fire from the
bluff rakes the sand among them (pale puffs).
(Two framings were thrown out: chest high looking inland over the men - they sat on the bottom edge under a
frame of stones and villas - and 15 m back - small running figures on a pale flat.  The dry sand above the
high-water mark is very pale: the shot is exposed 0.4 stop under the others.)

  OMAHA_CACHE=... python omaha-beach/blender/shots/c02_shingle_fire.py -- --out DIR [--quality preview|final]
      [--stills 20,50,80] [--res 960x540] [--samples 32] [--t 07:45] [--save c02.blend] [--norender 1]
      [--s -1300] [--men_s -1294] [--cam_sdh=-1292.5,4.5,0.7] [--aim_sdh=-1304,0,1.6] [--lens 28] [--fstop 5.6]
      [--firing 9] [--arriving 8] [--kneeling 3] [--pinned 26] [--veils 0.4] [--vis 3.0] [--smoke 0.25]
  then  python3 omaha-beach/tools/grade.py --dir DIR OUT --look beach

THE 120 FRAMES: the men at the bank fire throughout (every M1 shot has its flash: the frames come from each man's
own firing action, the muzzle from his rifle at that frame).  Men arrive between frames 15 and 80, dive and fire.
The gun on the bluff fires four bursts onto the bank (10, 38, 66, 96); a mortar bomb bursts on the stones 22 m
along the bank at 52.

WHERE AND WHEN: Dog White, between the Vierville and les Moulins draws, about 07:45 BDST: C Company, 116th
Infantry, and the 5th Rangers reached the shingle and the sea wall here nearly intact and from about 07:50 went
over it and up the bluff (research/assault.md).  Invented: every individual man, shot, burst and bomb.
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('c02', defaults=dict(t='07:45', shot_frames='1-120'))
import ok, world, world_props, fx, look, battle, dressing, motion, people

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25
F0, F1 = S.f0, S.f1
CS = S.get('s', -1300.0, float)
CAM = S.get('cam_sdh', '-1292.5,4.5,0.7', tuple)
AIM = S.get('aim_sdh', '-1304,0,1.6', tuple)
MS = S.get('men_s', -1294.0, float)                  # the east end of the firing line
B = battle.Beach(T, seed=S.seed + 702, coll_prefix='c02')
SEA = B.sea


def sdh(s, d, h=0.0):
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), SEA) + h))


cam_loc, aim = sdh(*CAM), sdh(*AIM)
cam = S.camera('cam_c02', cam_loc, aim, lens=S.get('lens', 28.0, float), fstop=S.get('fstop', 5.6, float),
               focus=S.get('focus', 6.0, float))
view = (aim - cam_loc).normalized()
shot.handheld(cam, amp_deg=S.get('shake', 0.35, float), amp_m=0.012, seed=S.seed + 5, breathe=True,
              jolts=[(F0 + 52, 1.8), (F0 + 12, 0.6), (F0 + 67, 0.6)])
# where the bank is: the profile across the shingle under the camera's line (for the log; the men find the ground)
prof = ', '.join(f'{d:+.0f}:{B.gz(*B.xy(CS, d)):.2f}' for d in (12, 8, 4, 2, 0, -2, -4, -8, -14))
S.log(f'sea {SEA:+.2f}; ground across the bank (d:z) {prof}')

K116 = {'us_116_rifleman': 0.8, 'us_bar_gunner': 0.08, 'us_engineer': 0.06, 'us_officer': 0.03, 'us_radioman': 0.03}
# ---------------------------------------------------------------------------------------- the men pinned along the bank
PIN = S.get('pinned', 26, int)
if PIN:
    B.shingle_line(CS - 60.0, CS + 40.0, PIN, kinds=K116, seed=3, d_range=(-1.0, 3.0))
S.log(f'pinned men {len(B.static_men)}')

# ---------------------------------------------------------------------------------------- the men who fight
BANK_D = S.get('bank_d', 1.2, float)                    # where they lie: just seaward of the crest of the stones
groups = []
rs = random.Random(S.seed + 3)


def lane(s_at, d_from, start, seq, seed, kinds='us_116_rifleman'):
    a, b = B.xy(s_at + rs.uniform(-1.0, 1.0), d_from), B.xy(s_at, BANK_D - 30.0)
    return dict(count=1, seed=seed, kinds=kinds, path=[a, b], start=int(start), start_spread=0, lateral=0.0,
                fatigue=0.2, stagger=0.0, seq=seq, run='sprint_crouched')


# already firing when the shot opens: they ran in long ago (2 m of run, a dive, then the firing loop)
NF = S.get('firing', 9, int)
for i in range(NF):
    s_at = MS - 1.5 - i * 1.9 + rs.uniform(-0.4, 0.4)
    groups.append(lane(s_at, BANK_D + 5.0 + rs.uniform(0, 1.0), F0 - 260 - i * 7,
                       [dict(act='sprint_crouched', until_s=2.0), dict(act='dive_prone'),
                        dict(act='prone_fire', frames=999)], 100 + i,
                       kinds='us_bar_gunner' if i == 3 else 'us_116_rifleman'))
# arriving during the shot: off the flat past the lens, down, firing
NA = S.get('arriving', 8, int)
for i in range(NA):
    s_at = MS - 3.0 - (i * 2.7) % 15.0 + rs.uniform(-0.5, 0.5)
    run_m = 26.0 + rs.uniform(0, 8.0)
    arrive = F0 + 15 + i * 9
    groups.append(lane(s_at, BANK_D + 2.0 + run_m, arrive - run_m / 4.2 * 24.0,
                       [dict(act='sprint_crouched', until_s=run_m), dict(act='dive_prone'),
                        dict(act='prone_fire', frames=999)], 200 + i))
# kneeling up to fire, a little back from the crest
NK = S.get('kneeling', 3, int)
for i in range(NK):
    s_at = MS - 5.0 - i * 5.5 + rs.uniform(-0.5, 0.5)
    groups.append(lane(s_at, BANK_D + 6.5, F0 - 200 - i * 11,
                       [dict(act='sprint_crouched', until_s=3.0), dict(act='kneel_fire', frames=999)], 300 + i))
PRE = int(F0 - min(g['start'] for g in groups)) + 8
res = motion.crowd(dict(name='c02', groups=groups), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                   frames=(F0, F1), preroll=PRE, max_lod=(0, 14), lod_dist=(3.0, 26.0), seed=S.seed, state=False)
S.log(f'crowd: {res["stats"]}')
for s_ in res['soldiers']:
    people.set_state(s_, wet=0.9, wet_z=SEA + 1.5, sand=0.6)

# every M1 shot: scene frame from the man's own firing segment, muzzle from his rifle at that frame
SHOTS = []
for m, s_ in zip(res['men'], res['soldiers']):
    w = s_.get('weapon')
    for name, var, fs, fe, afs, scale, _bl in m.segs:
        if name not in ('prone_fire', 'kneel_fire'):
            continue
        act = motion.action(s_, name, var, seed=m.aseed)
        am = motion.meta(act)
        a0, a1 = am['frames']
        L = (a1 - a0) / max(scale, 1e-6)
        for ev in am.get('events', []):
            if ev['type'] != 'shot':
                continue
            f = fs + (ev['frame'] - afs) / max(scale, 1e-6)
            while f < F0:
                f += L
            while f <= min(fe, F1):
                SHOTS.append((f, s_, w))
                f += L
SHOTS.sort(key=lambda q: q[0])
MUZ = []
for f, s_, w in SHOTS:
    if not w or not w.get('obj'):
        continue                                            # (crowd LOD: the rifle is part of the body mesh)
    sc.frame_set(int(round(f)))
    Mw = w['obj'].matrix_world
    p = Mw @ Vector(w.get('muzzle', (0, 0.775, 0.018)))
    d = (Mw.to_3x3() @ Vector((0, 1, 0))).normalized()
    MUZ.append((f, p.copy(), d.copy()))
sc.frame_set(F0)
S.log(f'M1 shots in the shot: {len(SHOTS)}; with a rifle object (flash drawn): {len(MUZ)}; frames '
      + ' '.join(f'{q[0]:.0f}' for q in MUZ))

# ---------------------------------------------------------------------------------------- the world
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                air=dict(visibility_km=S.get('vis', 3.0, float), smoke=S.get('smoke', 0.25, float)),
                pools=S.get('pools', 1.0, float), sand_patch=True)
S.log('world built')
dressing.scatter(CS - 40.0, CS + 40.0, t=T, amount=S.get('clutter', 1.4, float), view=W['view'])

# ---------------------------------------------------------------------------------------- the fire
fx.init(fps=24, t=T)
for i, (f, p, d) in enumerate(MUZ):
    fx.muzzle_flash(tuple(p + d * 0.03), tuple(d), [f], kind='rifle', scale=S.get('flash', 1.2, float), seed=i)
    fx.muzzle_gas(tuple(p + d * 0.05), tuple(d), [f], seed=i, scale=0.7)
# the gun on the bluff: on the crest left of the aim line; its bursts walk along the bank through the gaps
gx, gy = B.xy(MS - 38.0, S.get('gun_d', -150.0, float))
gun = Vector((gx, gy, B.gz(gx, gy) + 1.0))
V = fx.MG['mg42']['v'] * 0.85
EV = []
for k, (f, s_a, s_b, dd) in enumerate(((F0 + 10, -4.0, -12.0, 3.2), (F0 + 38, -16.0, -7.0, 2.4),
                                       (F0 + 66, -2.0, -9.0, 4.4), (F0 + 96, -20.0, -11.0, 3.0))):
    pa, pb = sdh(MS + s_a, BANK_D + dd), sdh(MS + s_b, BANK_D + dd + 0.8)
    lead = (pa - gun).length / V * 24.0
    EV += fx.mg_fire(tuple(gun), [tuple(pa), tuple(pb)], f - lead, f + 14 - lead, 'mg42', water_z=SEA,
                     seed=S.seed + 70 + k, walk=True, bursts=False, dispersion=0.25, range_dispersion=2.0,
                     flashes=True, flash_scale=2.0, tracer_every=2, impacts=False, tracer_radius=0.012)
SPRAY = S.get('spray', 1.3, float)
for i, (hf, hp, surf) in enumerate(EV):
    dv = Vector((hp.x - gun.x, hp.y - gun.y, 0.0)).normalized()
    fx.impact(hp, hf, 'dry_sand' if surf != 'water' else surf, seed=i, scale=SPRAY, direction=(dv.x, dv.y, 0.0))
S.log(f'bluff gun {(gun - cam_loc).length:.0f} m from the lens, {gun.z - cam_loc.z:+.0f} m above it; {len(EV)} rounds')
if S.get('mortars', 1, int):
    fx.shell_burst(tuple(sdh(MS - 22.0, BANK_D + 1.0)), F0 + 52, 'sand', calibre=81, seed=S.seed + 1, shape='mortar')
VEILS = S.get('veils', 0.4, float)
if VEILS > 0:
    fx.ground_smoke(CS - 60.0, CS + 30.0, -60.0, -6.0, F0, F1, amount=VEILS, seed=S.seed + 3)
fx.finish()
S.log('fx done')
look.setup(sc, preset='neutral', exposure=S.get('exposure', -0.4, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
