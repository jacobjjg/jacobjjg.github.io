"""n10_breach.py - scenes 9 and 10: off the beach.  Dog White, between the Vierville and Les Moulins draws.

  OMAHA_CACHE=... Blender -b -P omaha-beach/blender/shots/n10_breach.py -- --out DIR [--stills 60] [--res 640x360]
      [--view officer|blast|climb|crest]   which camera (one scene per view: the world is built round the lens)
      [--t HH:MM] [--s -1150] [--pinned 30] [--lens N] [--vis 2.5] [--smoke 0.3] [--exposure 0]

THE VIEWS (defaults: officer 07:40, blast 07:50, climb 08:10, crest 08:30)
  officer  along the seaward face of the shingle bank: men lying two and three deep, rounds striking the stones,
           and one officer on his feet, walking the line and waving them up; the first few go over the top.
  blast    from the top of the bank looking inland: the wire on the shelf, the bluff behind it under smoke.  A
           bangalore torpedo goes off in the wire at frame 40; the men get up and run through the gap.
  climb    from half-way up the bluff looking down: a file of men climbing through the grass smoke, the shelf,
           the bank and the beach with its wrecked and burning craft below them.
  crest    at the top: men come over the edge and move inland; behind them the sea and the ships.

WHERE AND WHEN: Dog White.  C Company, 116th Infantry and the 5th Rangers landed here about 07:30-07:50 nearly
intact, in front of a stretch of bluff between strongpoints that was hidden by grass-fire smoke.  Brig. Gen. Cota
and Col. Canham walked the bank on their feet, urging the men over it; the wire beyond the road was blown with
bangalore torpedoes about 07:50 and the bluff climbed in single file through the smoke; the first men were on top
between 08:10 and 08:30 (research/assault.md).  Invented: every individual man and the place of the gap.
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

_A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
VIEW = _A[_A.index('--view') + 1] if '--view' in _A else 'officer'
S = shot.Shot('n10', defaults=dict(t=dict(officer='07:40', blast='07:50', climb='08:10', crest='08:30')[VIEW],
                                   shot_frames='1-168'))
import ok, world, fx, look, battle, dressing, motion, people, forts

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25
F0, F1 = S.f0, S.f1
CS = S.get('s', -1150.0, float)
B = battle.Beach(T, seed=S.seed + 910, coll_prefix='n10')
SEA = B.sea
WL = B.waterline(CS)
rs = random.Random(S.seed + 3)
K116 = {'us_116_rifleman': 0.74, 'us_bar_gunner': 0.08, 'us_engineer': 0.1, 'us_officer': 0.03, 'us_medic': 0.02,
        'us_radioman': 0.03}


def sdh(s, d, h=0.0):
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), SEA) + h))


def lane(a_sd, b_sd, start, seq, seed, kinds='us_116_rifleman', run='sprint_crouched', count=1, lateral=0.0,
         spread=0, **kw):
    g = dict(count=count, seed=seed, kinds=kinds, path=[B.xy(*a_sd), B.xy(*b_sd)], start=int(start),
             start_spread=spread, lateral=lateral, fatigue=0.25, stagger=0.0, seq=seq, run=run)
    g.update(kw)
    return g


prof = ', '.join(f'{d:+.0f}:{B.gz(*B.xy(CS, d)):.1f}' for d in (10, 2, 0, -3, -5, -8, -14, -30, -60, -80, -110, -140,
                                                                 -165, -185))
S.log(f'view {VIEW}: sea {SEA:+.2f}, water edge d {WL:.0f}; ground (d:z) {prof}')
groups, jolts = [], []
GAP_S = CS - 4.0                                           # where the wire is blown
BLAST = F0 + 39
PIN = S.get('pinned', 30, int)

# ---------------------------------------------------------------------------------------- camera and men, by view
if VIEW == 'officer':
    cam_loc, aim = sdh(CS + 9.0, 5.5, 0.9), sdh(CS - 6.0, 1.6, 1.25)
    cam = S.camera('cam_n10', cam_loc, aim, lens=S.get('lens', 50.0, float), fstop=4.0, focus=11.0)
    jolts = [(F0 + 58, 1.4), (F0 + 121, 0.8)]
    B.shingle_line(CS - 70.0, CS + 6.0, PIN, kinds=K116, seed=3, d_range=(-1.5, 3.5))
    # the officer: on his feet along the bank toward the lens, stops, waves them up, points at the bluff, goes on
    groups.append(lane((CS - 26.0, 2.6), (CS + 30.0, 2.9), F0 - 150,
                       [dict(act='walk_loaded', until_s=15.0), dict(act='wave_forward'), dict(act='point'),
                        dict(act='wave_forward'), dict(act='walk_loaded', until_s=60.0)], 11, kinds='us_officer',
                       run='walk_loaded'))
    # the first to go: up from the stones and over the top, one after another, from frame 70
    for i in range(S.get('goers', 7, int)):
        s_at = CS - 3.0 - i * 2.6 + rs.uniform(-0.5, 0.5)
        up = F0 + 70 + i * 11 + rs.randrange(0, 6)
        groups.append(lane((s_at, 3.6), (s_at - 2.0, -60.0), F0 - 200 - i * 9,
                           [dict(act='sprint_crouched', until_s=1.6), dict(act='huddle_shingle', until_f=up),
                            dict(act='sprint_crouched', until_s=70.0)], 100 + i,
                           kinds='us_116_rifleman' if i != 2 else 'us_bar_gunner'))
elif VIEW == 'blast':
    cam_loc, aim = sdh(CS + 4.5, -6.5, 0.9), sdh(GAP_S - 1.0, -45.0, 1.0)      # on the shelf, just over the bank
    cam = S.camera('cam_n10', cam_loc, aim, lens=S.get('lens', 32.0, float), fstop=5.6, focus=10.0)
    jolts = [(BLAST, 2.6), (F0 + 118, 0.7)]
    B.shingle_line(CS - 50.0, CS + 40.0, PIN, kinds=K116, seed=4, d_range=(-1.0, 3.0))
    for i in range(S.get('goers', 14, int)):               # they lie short of the wire; up and through after it goes
        s_at = GAP_S + rs.uniform(-7.0, 6.0)
        up = BLAST + 16 + i * 6 + rs.randrange(0, 8)
        groups.append(lane((s_at, -5.6 + rs.uniform(-0.6, 0.4)), (GAP_S + rs.uniform(-0.8, 0.8), -32.0),
                           F0 - 220 - i * 7,
                           [dict(act='sprint_crouched', until_s=1.2 + rs.uniform(0.0, 2.6)),
                            dict(act='huddle_shingle', until_f=up), dict(act='sprint_crouched', until_s=120.0)],
                           200 + i, kinds='us_engineer' if i < 2 else 'us_116_rifleman'))
elif VIEW == 'climb':
    cam_loc, aim = sdh(CS + 16.0, -126.0, 1.6), sdh(CS - 10.0, -84.0, 1.0)
    cam = S.camera('cam_n10', cam_loc, aim, lens=S.get('lens', 35.0, float), fstop=5.6, focus=22.0)
    B.shingle_line(CS - 90.0, CS + 70.0, PIN + 20, kinds=K116, seed=5, d_range=(-2.5, 3.0))
    # the file: up the slope from the bluff foot past the lens and over the top, a man every two seconds; it has
    # been climbing for a minute when the shot opens, so there are men the whole way up
    NG = S.get('goers', 30, int)
    for i in range(NG):
        st = F0 - 1400 + i * (1400 + (F1 - F0)) // NG + rs.randrange(0, 12)
        groups.append(dict(count=1, seed=300 + i, kinds=K116 if i % 9 else 'us_officer',
                           path=[B.xy(CS - 10.0, -70.0), B.xy(CS - 6.0, -84.0), B.xy(CS + 6.0, -108.0),
                                 B.xy(CS + 11.0, -124.0), B.xy(CS + 2.0, -160.0), B.xy(CS + 2.0, -220.0)],
                           start=int(st), start_spread=0, lateral=0.5, fatigue=0.5, stagger=0.2, run='walk_loaded',
                           seq=[dict(act='walk_loaded', until_s=400.0)]))
else:                                                      # crest
    cam_loc, aim = sdh(CS + 16.0, -170.0, 1.6), sdh(CS - 8.0, -138.0, 0.3)     # looking back down the slope
    cam = S.camera('cam_n10', cam_loc, aim, lens=S.get('lens', 35.0, float), fstop=5.6, focus=14.0)
    NG = S.get('goers', 20, int)
    for i in range(NG):                                    # the first of them are past the lens when the shot opens
        st = F0 - 900 + i * (900 + (F1 - F0) // 2) // NG + rs.randrange(0, 10)
        groups.append(dict(count=1, seed=400 + i, kinds=K116 if i % 8 else 'us_officer',
                           path=[B.xy(CS - 4.0, -134.0), B.xy(CS + 3.0, -152.0), B.xy(CS + 12.0 + rs.uniform(-3, 3), -168.0),
                                 B.xy(CS + 14.0 + rs.uniform(-25, 25), -260.0)], start=int(st), start_spread=0, lateral=0.6,
                           fatigue=0.5, stagger=0.2, run='walk_crouched',
                           seq=[dict(act='walk_loaded', until_s=22.0), dict(act='walk_crouched', until_s=400.0)]))
view = (aim - cam_loc).normalized()
shot.handheld(cam, amp_deg=S.get('shake', 0.3, float), amp_m=0.01, seed=S.seed + 5, breathe=True, jolts=jolts)

PRE = int(F0 - min(g['start'] for g in groups)) + 8
res = motion.crowd(dict(name='n10', groups=groups), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                   frames=(F0, F1), preroll=PRE, max_lod=(1, 14), lod_dist=(4.0, 26.0), seed=S.seed, state=False)
S.log(f'crowd: {res["stats"]}; static men {len(B.static_men)}')
for s_ in res['soldiers']:
    people.set_state(s_, wet=0.7, wet_z=SEA + 1.5, sand=0.6)

# ---------------------------------------------------------------------------------------- the beach below (wide views)
if VIEW in ('climb', 'crest'):
    for k, (kind, ds, burn, yaw) in enumerate((('lci', -160.0, 0.9, 8.0), ('lcvp', -60.0, 0.0, -12.0),
                                               ('lcvp', 40.0, 0.7, 30.0), ('lct5', 150.0, 0.0, 6.0),
                                               ('lcvp', 230.0, 0.0, -5.0), ('lcm3', -260.0, 0.0, 10.0))):
        try:
            B.craft(kind, CS + ds, lod='far', yaw=yaw, burning=burn, broach=12.0 if burn else 0.0)
        except Exception as e:                              # noqa
            S.log(f'no {kind}: {e}')
    for k, (ds, dd, burn) in enumerate(((-90.0, -14.0, 0.0), (20.0, -30.0, 1.0), (110.0, -8.0, 0.0))):
        B.craft('sherman_wading', CS + ds, d=WL + dd, lod='far', yaw=(-20.0, 35.0, 10.0)[k], burning=burn)
    B.casualties(CS - 120.0, CS + 120.0, 30, 4.0, WL + 2.0, seed=6, kinds=K116)
    if VIEW == 'crest':
        for kind, ds, dd, yaw in (('destroyer', 300.0, 1100.0, 80.0), ('destroyer', -700.0, 1700.0, -75.0)):
            try:
                B.craft(kind, CS + ds, d=WL + dd, lod='far', yaw=yaw, ramp=None)
            except Exception as e:                          # noqa
                S.log(f'no {kind}: {e}')

# ---------------------------------------------------------------------------------------- the wire on the shelf
C_FORT = ok.collection('forts')
if VIEW in ('blast', 'officer', 'climb'):
    for k, (s0, s1) in enumerate(((CS - 70.0, GAP_S - 2.2), (GAP_S + 2.2, CS + 70.0))):
        for row, d_ in enumerate((-13.0, -15.2)):
            path = [B.xy(s0 + (s1 - s0) * u / 8.0, d_ + 0.5 * math.sin(u * 1.7 + row)) for u in range(9)]
            try:
                forts.wire(name=f'wire_{k}_{row}', coll=C_FORT, lod='mid', style='concertina', ground=B.gz, path=path,
                           seed=S.seed + 10 * k + row)
            except Exception as e:                          # noqa
                S.log(f'no wire: {e}')
    if VIEW == 'blast':                                    # the stretch that is blown: there until the flash
        for row, d_ in enumerate((-13.0, -15.2)):
            w = forts.wire(name=f'wire_gap_{row}', coll=C_FORT, lod='mid', style='concertina', ground=B.gz,
                           path=[B.xy(GAP_S - 2.2, d_), B.xy(GAP_S + 2.2, d_)], seed=S.seed + 77 + row)
            for ob in ([w.root] + list(w.root.children_recursive)) if hasattr(w, 'root') else []:
                for f, hide in ((BLAST, False), (BLAST + 1, True)):
                    ob.hide_render = hide
                    ob.keyframe_insert('hide_render', frame=f)

# ---------------------------------------------------------------------------------------- the world
if VIEW in ('climb', 'crest'):
    sc['omaha_veg_clear'] = S.get('veg_clear', 32.0 if VIEW == 'crest' else 14.0, float)   # the lens stands in the open
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                air=dict(visibility_km=S.get('vis', 2.5, float),
                         smoke=S.get('smoke', 0.1 if VIEW in ('climb', 'crest') else 0.3, float)),
                pools=1.0, sand_patch=VIEW == 'officer',
                parts=('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation', 'structures') if VIEW != 'officer'
                else None)
S.log('world built')
if VIEW in ('officer', 'blast'):
    dressing.scatter(CS - 40.0, CS + 40.0, t=T, amount=S.get('clutter', 1.4, float), view=W['view'])

# ---------------------------------------------------------------------------------------- fire and smoke
fx.init(fps=24, t=T)
gx, gy = world.landmark('WN70')
gun = Vector((float(gx), float(gy), B.gz(float(gx), float(gy)) + 1.5))
EV = []
if VIEW == 'officer':
    # bursts along the top of the bank: the strikes run through the stones above the men's heads
    for k, (f, s_a, s_b, d_) in enumerate(((F0 + 8, CS - 14.0, CS - 2.0, 0.4), (F0 + 44, CS - 30.0, CS - 16.0, -0.6),
                                           (F0 + 96, CS - 8.0, CS + 4.0, 0.2), (F0 + 138, CS - 22.0, CS - 9.0, -0.4))):
        EV += fx.mg_fire(tuple(gun), [tuple(sdh(s_a, d_, 0.05)), tuple(sdh(s_b, d_ + 0.5, 0.05))], f, f + 15, 'mg42',
                         water_z=SEA, seed=S.seed + 40 + k, walk=True, bursts=False, dispersion=0.3,
                         range_dispersion=2.0, flashes=False, tracer_every=3, impacts=False, tracer_radius=0.014)
    for i, (hf, hp, surf) in enumerate(EV):
        fx.impact(hp, hf, surf, seed=i, scale=1.3)
    for k, (f, ds, dd, surf) in enumerate(((F0 + 58, -20.0, 34.0, 'sand'), (F0 + 121, 6.0, 60.0, 'sand'))):
        fx.shell_burst(tuple(sdh(CS + ds, dd)), f, surf, calibre=81, seed=S.seed + k, shape='mortar')
elif VIEW == 'blast':
    p = sdh(GAP_S, -14.0, 0.2)
    fx.shell_burst(tuple(p), BLAST, 'sand', calibre=105, seed=S.seed + 1)
    for k in range(4):                                     # the dust and smoke it leaves in the gap
        fx.puff(tuple(p + Vector((rs.uniform(-2, 2), rs.uniform(-2, 2), 0.6))), BLAST + 2 + k * 3, 9.0, 1.2, 5.5,
                3.0, (0.52, 0.5, 0.46), 0.5, drift=0.5, seed=S.seed + k, soft=0.3)
    for k, (f, s_a, s_b) in enumerate(((F0 + 4, CS - 10.0, CS + 3.0), (F0 + 84, CS - 12.0, CS + 2.0),
                                       (F0 + 130, CS - 4.0, CS + 8.0))):
        EV += fx.mg_fire(tuple(gun), [tuple(sdh(s_a, -8.0, 0.05)), tuple(sdh(s_b, -9.5, 0.05))], f, f + 14, 'mg42',
                         water_z=SEA, seed=S.seed + 60 + k, walk=True, bursts=False, dispersion=0.35,
                         range_dispersion=2.2, flashes=False, tracer_every=3, impacts=False, tracer_radius=0.014)
    for i, (hf, hp, surf) in enumerate(EV):
        fx.impact(hp, hf, surf, seed=i, scale=1.2)
    fx.shell_burst(tuple(sdh(CS + 22.0, -34.0)), F0 + 118, 'sand', calibre=81, seed=S.seed + 5, shape='mortar')
else:
    for k, (f, ds, dd) in enumerate(((F0 + 30, -60.0, 40.0), (F0 + 96, 40.0, 70.0), (F0 + 140, -20.0, WL - 10.0))):
        fx.shell_burst(tuple(sdh(CS + ds, dd)), f, 'sand', calibre=81, seed=S.seed + k, shape='mortar')
    B.smoke(F0, F1, height=140.0, dens=0.5)
# the grass fires that hid this stretch of bluff, and veils of their smoke over the shelf
ON_BLUFF = VIEW in ('climb', 'crest')
GRASS = S.get('grass', 0.8 if ON_BLUFF else 1.4, float)
if ON_BLUFF:                                               # the lens is on the burning slope: fires on both flanks
    fx.grass_fire_smoke(CS - 320.0, CS - 90.0, F0, F1, density=GRASS, seed=S.seed + 2)
    fx.grass_fire_smoke(CS + 110.0, CS + 320.0, F0, F1, density=GRASS, seed=S.seed + 4)
else:
    fx.grass_fire_smoke(CS - 260.0, CS + 260.0, F0, F1, density=GRASS, seed=S.seed + 2)
    B.smoke_bank(CS - 500.0, CS + 500.0, F0, F1, seed=3)
VEILS = S.get('veils', 0.3 if ON_BLUFF else 0.8, float)
if VEILS > 0:
    d0, d1 = (-90.0, -10.0) if not ON_BLUFF else (-110.0, -30.0)
    fx.ground_smoke(CS - 60.0, CS + 60.0, d0, d1, F0, F1, amount=VEILS, seed=S.seed + 3,
                    clear=(cam_loc.x, cam_loc.y, 45.0 if ON_BLUFF else 14.0))
fx.finish()
S.log('fx done')
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.0, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
