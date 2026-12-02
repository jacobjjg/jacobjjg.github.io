"""r02_hedgehogs.py - reference-matched shot 2: at ground level among the hedgehogs, Easy Red, 07:30.

Reference frame: LOOK.md R4 (refs/spr/spr013.jpg; also spr016, spr015 and dday/tom_hanks_lance_flamme.jpg): an
85 mm lens under a metre above the sand, 7-10 m from men in the lee of a hedgehog - a casualty on his back with
an aid man over him in front, men pressed against the steel and flat on the sand behind - more hedgehogs and men
stacked up soft and pale beyond them, a dark out-of-focus beam close to the lens, an ammunition can and a helmet
on the sand in front, sand kicked up by a burst, a runner's legs crossing the frame.  We take the craft of that
frame (lens, distance, density, haze, colour), not its set-up or its characters: this is our own place, time and
staging.

  OMAHA_CACHE=... python omaha-beach/blender/shots/r02_hedgehogs.py -- --out DIR [--quality preview|final]
      [--stills 12,34,64] [--res 960x540] [--samples 32] [--t 07:30] [--save r02.blend] [--norender 1]
      [--knot_sd 974.1,139.8]      the hedgehog of the main knot (snapped to the nearest real hedgehog)
      [--cam_sdh 965.5,144.2,0.80 --aim_sdh 974.0,141.2,0.15]   camera and aim point in shore coordinates (s along
                                   the beach, d seaward of the shingle toe, H above the sand) - the convention of
                                   tools/lookdev.py, so a frame found there goes straight back in here
      [--lens 85] [--fstop 2.8] [--focus 6.7] (metres) [--shake 0.16] [--kseed 3] [--knot_lod mid]
      [--belt 1] [--knots 7] [--loose 26]      the men behind the main knot (battle.Beach.stage_flat); --belt 0 skips
                                   them for a quick build
      [--runners 1] [--burst 1] [--spray 1.0]  the two runners; the MG burst; size of its strikes (1 = fx.mg_fire's)
      [--parts full|beach]         beach = terrain, sea, sky, obstacles and shingle only (a faster build)
      [--vis 2.0] [--smoke 0.5] [--veils 2.0] [--pools 1.0] [--trample 1.0] [--wet_reach 0.3] [--clutter 1.6]
      [--exposure 0.25]
  then  python3 omaha-beach/tools/grade.py --dir DIR OUT --look beach   (the render itself stays neutral)
  A build takes about 5 minutes here (75 men, 2 animated); iterate on a saved scene with tools/lookdev.py.

THE 96 FRAMES
  1-23   the knot under the hedgehog: an aid man, his back to the lens, over a casualty; a rifleman kneels and
         aims at the bluff.
  24-36  a burst is swept across the sand in front of the aid man from the right (13 rounds over 6 m, four or
         five of them in the frame); the men duck (battle.breathe flinch at 25 and 32), the camera is jolted at 25.
  35-55  the first runner crosses 5.0 m from the lens, bent double (he is on the line of sight at frame 46).
  53-75  the second runner crosses at 4.3 m (frame 66): legs and load only, soft.
  72-81  a second, shorter burst strikes the open sand beyond the knot.

WHERE AND WHEN (research/assault.md sections 3-4, defences.md section 5, assault.json scenes S04 / S11)
  Easy Red, about 245 m west of the mouth of the E-1 (St-Laurent / Ruquet) draw, 07:30 BDST.  The gap teams of the
  299th Engineers had been working in this obstacle belt since 06:33 with infantry crouching behind the same
  obstacles (S04); G/16 and H/16 landed here about 07:00, the 16th's advance command group at 07:20 and the reserve
  battalion 1/16 from about 07:30 (section 3) - so at 07:30 men of the 16th Infantry and engineers are among the
  hedgehogs with the tide coming in behind them (Capa's frames of men sheltering behind hedgehogs in the wash were
  taken on this stretch between about 07:00 and 07:30: S11, low confidence on place and time).
  Tide: world.sea_level('07:30') = -0.52 m, the water's edge about 164 m from the shingle (defences.md: the tide
  was 'flowing into the obstacle belt by 0700, through it an hour later'; the hedgehogs at 150 m begin to flood
  about 07:40).  The knot is behind a hedgehog of the 141 m row, 0.5 m above the sea and some 23 m up from the
  water's edge: above the band the swash keeps dark, so the sand is the pale, churned, part-drained sand of R4.
  (07:35 was tried first: the same sand then lies inside the swash's wet band and renders near black.)
  The camera is 0.8 m above the sand, 9.6 m west of that hedgehog and a little seaward of it, looking east-south-
  east (bearing 133; the belt runs along 114, the bluff is at 204), so it sees the men's left sides and backs,
  the rows at 141, 128 and 119 m cross the frame behind them and fade into the haze, and the bluff is lost in it.
  The dark soft beam in the corner of the frame is the next real hedgehog of the same row, about 3 m from the lens.
  The fire is enfilade from WN66, on the east side of the D-3 (les Moulins) draw 850 m to the west (defences.md:
  the guns were sited to fire along the beach): it comes from behind the camera's right shoulder, where the
  hedgehog's lee from the bluff is no cover.

DEPARTURES FROM THE RECORD, for the picture
  * Obstacle density: world_props.set_density thickens the belts here to the dense end of the record (staggered
    double rows at both recorded hedgehog distances; the record gives 'spacing 5-10 m', no row count).
  * Visibility 2 km in the beach layer plus drifting smoke veils (the record: about 10 miles outside the smoke).
  * Every man, pose, position and count is invented (hand-staged main knot; battle.Beach.stage_flat behind it,
    seeded); so are the litter (dressing.py; boat timber and ration cases are left out of the mix here), the
    burst's timing and aim, and the two runners.  That WN66 in particular fired on this spot at this minute is
    not in the record - only that the strongpoints at the draws enfiladed the flat.  No named person is shown.
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('r02', defaults=dict(t='07:30', shot_frames='1-96'))
import ok, world, world_props, people, motion, fx, look, battle, dressing

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25                    # LOOK.md 8: a 90 degree shutter for battle
F0, F1 = S.f0, S.f1
KNOT_S, KNOT_D = S.get('knot_sd', '974.1,139.8', tuple)
DENS = [(KNOT_S - 150.0, KNOT_S + 330.0, 1.0)]
world_props.set_density(DENS)                           # men and render must see the same obstacles
B = battle.Beach(T, seed=S.seed + 202, coll_prefix='r02')
SEA = B.sea
# kinds: the 16th Infantry and the 299th's gap teams (assault.md section 3)
KINDS = {'us_16_rifleman': 0.62, 'us_engineer': 0.20, 'us_bar_gunner': 0.08, 'us_officer': 0.04, 'us_radioman': 0.03,
         'us_116_rifleman': 0.03}                       # (a few of E/116, who fought with the 16th all morning)


def sdh(v):
    """(s, d, h above the sand or the sea) -> scene point."""
    x, y = B.xy(v[0], v[1])
    return Vector((x, y, max(B.gz(x, y), SEA) + v[2]))


# ------------------------------------------------------------------------------------------- the real obstacles here
hogs = [o for o in world_props.obstacles() if o['kind'] == 'hedgehog' and abs(o['s'] - KNOT_S) < 200.0]
H = min(hogs, key=lambda o: math.hypot(o['s'] - KNOT_S, o['d'] - KNOT_D))
hx, hy = H['x'], H['y']
S.log(f'main hedgehog at s {H["s"]:.1f} d {H["d"]:.1f} (z {H["z"]:.2f}, sea {SEA:.2f}); water edge at d '
      f'{B.waterline(H["s"]):.0f}; toppled {H.get("toppled")}')

# ------------------------------------------------------------------------------------------- camera
CAM = S.get('cam_sdh', '965.5,144.2,0.80', tuple)
AIM = S.get('aim_sdh', '974.0,141.2,0.15', tuple)
cam_loc, aim = sdh(CAM), sdh(AIM)
view = (aim - cam_loc)
DIST = view.length
u = Vector((view.x, view.y, 0.0)).normalized()          # the line of sight on the ground
left = Vector((-u.y, u.x, 0.0))
# focus on the casualty and the aid man (6.3-6.8 m), not on the aim point: the men against the steel at 9.6 m are
# then a little soft and the belt behind them softer still, as in R4
cam = S.camera('cam_r02', cam_loc, aim, lens=S.get('lens', 85.0, float), fstop=S.get('fstop', 2.8, float),
               focus=S.get('focus', 6.7, float))
cam.data.clip_start = 0.05
shot.handheld(cam, amp_deg=S.get('shake', 0.16, float), amp_m=0.006, seed=S.seed + 5, breathe=True,
              jolts=[(F0 + 24, 0.35)])
hrel = Vector((hx, hy, 0.0)) - Vector((cam_loc.x, cam_loc.y, 0.0))
S.log(f"main hedgehog in the camera frame: {hrel.dot(u):.1f} m along, {hrel.dot(left):.1f} m left")
_fg = min(hogs, key=lambda o: math.hypot(o['x'] - cam_loc.x, o['y'] - cam_loc.y))
_fr = Vector((_fg['x'] - cam_loc.x, _fg['y'] - cam_loc.y, 0.0))
S.log(f"nearest hedgehog to the lens (the foreground beam): {_fr.length:.1f} m away, {_fr.dot(u):.1f} m along, "
      f"{_fr.dot(left):.1f} m left; s {_fg['s']:.1f} d {_fg['d']:.1f}; toppled {_fg.get('toppled')}")
S.log(f'camera s {CAM[0]:.1f} d {CAM[1]:.1f} h {CAM[2]:.2f}; {DIST:.1f} m from the aim point; bearing '
      f'{shot.compass(u.x, u.y):.0f} (landward {B.landward(H["s"]):.0f})')

# ------------------------------------------------------------------------------------------- the men (before the world)
# The main knot is staged by hand FOR THIS LENS (battle.knot's seeded clump read as a pile from here), in the
# camera's own frame: (metres along the line of sight, metres to the left of it).  The hedgehog stands in the right
# third at 9.6 m; its lee from the bluff runs seaward, which is across the frame to the left.  Nearest the lens, in
# the open 2.5 m on the camera's side of the lee (aid men worked in the open: assault.md), a casualty on his back
# and an aid man over him; against the steel two men huddled, one flat beside them; further along the lee a
# rifleman kneeling to fire toward the bluff, two men flat, one on his knees.  Bearings: 'land' faces the bluff
# (to the right in the frame and a little away from the lens), so the lens sees left sides, backs and helmets.
# The aid man kneels on the CAMERA's side of the casualty's head and shoulders with his back to the lens: with him
# on the far side (tried first) the casualty's face lay turned to the lens in the middle of the frame, and our
# faces do not hold up (LOOK.md).
KSEED = S.get('kseed', 3, int)
land = B.landward(H['s'])
lv = Vector((math.sin(math.radians(land)), math.cos(math.radians(land)), 0.0))
VIEW_B = shot.compass(u.x, u.y)
hrel_a, hrel_l = hrel.dot(u), hrel.dot(left)
rr = random.Random(S.seed * 131 + KSEED)
LOD = S.get('knot_lod', 'mid')
MAIN = [  # role, kind, pose, along, left, bearing, state extras
    ('casualty', 'us_16_rifleman', 'dead_back', 6.80, 0.30, VIEW_B - 82.0, dict(blood=0.85, sand=0.9)),
    ('medic', 'us_medic', 'medic_kneel', 6.25, -0.55, VIEW_B + 25.0, dict(blood=0.4, wet=0.96, sand=0.9)),
    ('huddle', 'us_16_rifleman', 'huddle', hrel_a - 0.34, hrel_l + 0.97, land - 28.0, dict(wet=0.74)),
    ('huddle_lean', 'us_engineer', 'huddle_lean', hrel_a + 0.60, hrel_l + 1.14, land - 22.0, dict(wet=0.70)),
    ('flat', 'us_radioman', 'prone_hug', hrel_a - 1.05, hrel_l + 0.25, land + 4.0, dict(sand=0.95)),
    ('firing', 'us_16_rifleman', 'kneel_aim', hrel_a + 0.0, hrel_l + 3.05, land - 6.0, {}),
    ('prone_hug', 'us_bar_gunner', 'prone_hug', hrel_a - 1.2, hrel_l + 2.55, land + 9.0, dict(sand=0.95)),
    ('prone', 'us_16_rifleman', 'prone', hrel_a + 0.8, hrel_l + 2.2, land - 6.0, {}),
    ('kneel_low', 'us_engineer', 'kneel_low', hrel_a + 1.3, hrel_l + 3.9, land - 20.0, dict(wet=0.72)),
]
main = []
for i, (role, kind, pose, al, lt, brg, extra) in enumerate(MAIN):
    p = cam_loc + u * al + left * lt
    st = dict(wet=rr.uniform(0.88, 1.0), wet_z=SEA + 1.35, sand=rr.uniform(0.55, 0.9), dirt=0.5)
    st.update(extra)
    m = B.man(kind, 1000 + KSEED * 37 + i * 101, p.x, p.y, brg % 360.0, pose, state=st, name=f'main_{role}', lod=LOD)
    m['knot'] = dict(role=role, pose=pose, x=p.x, y=p.y, bearing=brg, still=pose in battle.STILL_POSES)
    if role == 'casualty':
        hd = Vector((math.sin(math.radians(brg)), math.cos(math.radians(brg)), 0.0))
        battle.blood_pool(p.x - hd.x * 0.3, p.y - hd.y * 0.3, 0.7, B.gz, B.coll_men, seed=KSEED, name='main_blood')
    main.append(m)
S.log('main knot: ' + ', '.join(m['knot']['role'] for m in main))
# the belt behind them, staged for this lens: knots behind the hedgehogs inside the view cone, single men between
back = []
if S.get('belt', 1, int):
    ax, ay = cam_loc.x + u.x * 60.0, cam_loc.y + u.y * 60.0
    back = B.stage_flat(H['s'] + 4.5, H['s'] + 120.0, 108.0, 152.0, knots=S.get('knots', 7, int),
                        loose=S.get('loose', 26, int), cam=(cam_loc.x, cam_loc.y), aim=(ax, ay), near=20.0,
                        seed=KSEED, kinds=KINDS, cone_deg=12.0)
S.log(f'men: main knot {len(main)}, belt {len(back)}')
BURST = F0 + 23                                         # the frame the first rounds strike
battle.breathe(main, F0, F1, seed=1, flinch=[BURST + 1, BURST + 8], amp=1.2)
battle.breathe([m for m in back if m.get('knot')], F0, F1, seed=2, flinch=[BURST + 3, F0 + 74], step=4)

# where the hand-staged men's bones are on the ground: the runners and the strikes are checked against them below
bpy.context.view_layer.update()
bones = []
for m in main:
    A_ = m['armature']
    for pb in A_.pose.bones:
        for q in (A_.matrix_world @ pb.head, A_.matrix_world @ pb.tail):
            bones.append((q.x, q.y, m['knot']['role']))
TRACKS = []                                             # (name, root location F-curves) of the runners

# ------------------------------------------------------------------------------------------- two runners cross
runners = []
if S.get('runners', 1, int):
    groups = []
        # (metres from the lens where he crosses the line of sight, frame, yaw off the landward bearing, frames of
    # lead his 16 m run-up takes).  The first crossed at 5.6 m until the aid man was moved to the near side of the
    # casualty: that track ran 0.12-0.33 m from the aid man's boots (measured), so it is 5.0 m now.
    # Both come AFTER the first burst has stopped (its last round lands at frame 37): with the first runner on the
    # line of sight at 41 a strike was drawn landing under his feet at frame 35 while he ran on unhurt.
    for k, (along, cross_f, yaw, lead) in enumerate(((5.0, F0 + 46, -8.0, 104), (4.3, F0 + 66, 6.0, 114))):
        p = cam_loc + u * along                         # where he crosses the line of sight
        a_ = math.radians(yaw)
        dv = Vector((lv.x * math.cos(a_) - lv.y * math.sin(a_), lv.x * math.sin(a_) + lv.y * math.cos(a_), 0.0))
        p0, p1 = p - dv * 16.0, p + dv * 45.0
        groups.append(dict(count=1, seed=11 + k, kinds='us_16_rifleman', path=[(p0.x, p0.y), (p1.x, p1.y)],
                           start=int(cross_f - lead), start_spread=0, lateral=0.0, fatigue=0.0,
                           stagger=0.0, seq=[dict(act='auto', until_s=400.0)], run='sprint_crouched'))
    PRE = int(F0 - min(g['start'] for g in groups)) + 8
    res = motion.crowd(dict(name='r02_run', groups=groups), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                       frames=(F0, F1), preroll=PRE, max_lod=(0, 2), state=False)
    runners = res['soldiers']
    # where each runner passes, read from his root F-curves (no frame changes), and how close that takes him to
    # the hand-staged men: a runner through a kneeling man's boots is the kind of fault nobody sees in a still
    for s in runners:
        people.set_state(s, wet=0.95, wet_z=SEA + 1.4, sand=0.5)
        arm = s['armature']
        fc = {f.array_index: f for f in ok.fcurves(arm) if f.data_path == 'location'}
        TRACKS.append((arm.name, fc))
        cross = near = None
        for f in range(F0, F1 + 1):
            x, y = fc[0].evaluate(f), fc[1].evaluate(f)
            al, lt = (x - cam_loc.x) * u.x + (y - cam_loc.y) * u.y, (x - cam_loc.x) * left.x + (y - cam_loc.y) * left.y
            if cross is None or abs(lt) < abs(cross[2]):
                cross = (f, al, lt)
            for bx, by, role in bones:
                d = math.hypot(x - bx, y - by)
                if near is None or d < near[0]:
                    near = (d, role, f)
        S.log(f'runner {arm.name}: crosses the line of sight at frame {cross[0]}, {cross[1]:.1f} m from the lens; '
              f'closest to a staged man: {near[0]:.2f} m (root to bone) from the {near[1]} at frame {near[2]}')
        if near[0] < 0.6:
            S.log(f'WARNING: {arm.name} passes within 0.6 m of the {near[1]} - move his crossing (see the runner table)')

# ------------------------------------------------------------------------------------------- world (built last)
# parts: 'full' builds everything (bluff vegetation, trees, sea wall and villas included - the line of sight
# reaches the shingle 440 m out and the bluff behind it, at about 40 % contrast in this haze); 'beach' leaves those
# out for a faster build while staging.
PARTS = None if S.get('parts', 'full') == 'full' else ('terrain', 'sea', 'sky', 'obstacles', 'shingle')
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod, parts=PARTS,
                air=dict(visibility_km=S.get('vis', 2.0, float), smoke=S.get('smoke', 0.5, float)),
                pools=S.get('pools', 1.0, float), trample=S.get('trample', 1.0, float), obstacle_density=DENS,
                sand_patch=True, wet_reach=S.get('wet_reach', 0.3, float))
S.log('world built')
# churned sand where the men lie and where the boat teams crossed toward this hedgehog
world.add_trample([(H['s'] - 14.0, H['s'] + 8.0, H['d'] - 6.0, H['d'] + 12.0, 0.95),
                   (H['s'] + 8.0, H['s'] + 60.0, 112.0, 150.0, 0.6)])
MIX = dict(dressing.MIX, plank=0.0, crate_long=0.01, ration_case=0.0, carton=0.015)       # no boat timber here: no craft is wrecked on this stretch
n = dressing.scatter(H['s'] - 40.0, H['s'] + 200.0, t=T, amount=S.get('clutter', 1.6, float), view=W['view'],
                     kinds=MIX)
S.log(f'clutter {n}')
# by the lens: an ammunition can and a helmet on the sand (R4), a rifle and a lifebelt further in
for kind, along, side, yaw, sink in (('ammo_can', 5.3, 0.90, 0.5, 0.10), ('helmet', 5.45, 0.15, 1.9, 0.10),
                                     ('rifle', 6.3, -0.9, 0.3, 0.15), ('gasmask_bag', 6.6, 1.5, 2.2, 0.1),
                                     ('pack', 6.0, -0.55, 1.1, 0.12)):
    p = cam_loc + u * along + left * side
    dressing.place(kind, p.x, p.y, yaw=yaw + math.atan2(u.y, u.x), sink=sink)

# ------------------------------------------------------------------------------------------- fire and smoke
fx.init(fps=24, t=T)
if S.get('burst', 1, int):
    # Enfilade from the west: WN66 on the east side of the D-3 (les Moulins) draw fires along the beach (defences.md:
    # the guns were sited to fire along the beach, not out to sea) - from behind the camera's right shoulder, so
    # the hedgehog's lee from the bluff is no cover from it.  (From WN65 to the east the same line of strikes
    # would have had to pass through the men of the knot.)  The burst walks across the sand between the lens and
    # the casualty; the sprays are thrown forward, away from the lens.
    gx, gy = world.landmark('WN66')
    gun = Vector((float(gx), float(gy), B.gz(float(gx), float(gy)) + 1.2))
    rng_m = (gun - cam_loc).length
    lead = int(round(rng_m / (fx.MG['mg42']['v'] * 0.85) * 24))          # frames of flight (fx.mg_fire's own figure)
    S.log(f'WN66 gun {rng_m:.0f} m away, bearing {shot.compass(gun.x - cam_loc.x, gun.y - cam_loc.y):.0f} from the '
          f'camera (view {VIEW_B:.0f}); {lead} frames of flight')
    tg = []
    # The gun traverses fast: the 13 rounds are swept over 6 m of sand in front of the aid man (his boots are at
    # 5.96 m), from well outside the frame on the right to its left edge, so only four or five land in the frame
    # (it is 2 m wide and 1.1 m high at that distance) about half a metre apart.  Two earlier versions were wrong:
    # 13 rounds on a 3 m line through where the aid man now kneels, and 13 rounds at 1.9 times the size on a 2 m
    # line 4.6-5 m from the lens - a brown wall over half the frame for ten frames, hiding the men.
    for along, side in ((5.10, -5.0), (4.95, -3.0), (4.80, -1.0), (4.65, 0.9)):
        p = cam_loc + u * along + left * side
        tg.append((p.x, p.y, B.gz(p.x, p.y)))
    hits = fx.mg_fire(tuple(gun), tg, BURST - lead, BURST - lead + 13, 'mg42', water_z=SEA, seed=S.seed + 4, walk=True,
                      bursts=False, dispersion=0.13, range_dispersion=1.6, flashes=False, tracer_every=4,
                      impacts=False)
    # a second, shorter burst into the open sand beyond the knot late in the shot
    tg2 = []
    for along, side in ((17.0, 1.2), (21.0, 2.0), (26.0, 2.6)):
        p = cam_loc + u * along + left * side
        tg2.append((p.x, p.y, B.gz(p.x, p.y)))
    hits += fx.mg_fire(tuple(gun), tg2, F0 + 72 - lead, F0 + 80 - lead, 'mg42', water_z=SEA, seed=S.seed + 9, walk=True,
                       bursts=False, dispersion=0.35, range_dispersion=2.5, flashes=False, tracer_every=4,
                       impacts=False)
    # the strikes themselves (drawn here rather than by fx.mg_fire so that each can be checked against the men):
    # scale 1 = fx's own 0.35-0.75 m spray, a third to two thirds of the frame's height at this distance
    SPRAY = S.get('spray', 1.0, float)
    worst = (99.0, '', 0.0)
    for i, (hf, hp, surf) in enumerate(hits):
        # nobody in the frame is hit: how near does each round land to a staged man, or to a runner at that frame?
        for bx, by, role in bones:
            dd_ = math.hypot(hp.x - bx, hp.y - by)
            if dd_ < worst[0]:
                worst = (dd_, role, hf)
        for nm, fc in TRACKS:
            dd_ = math.hypot(hp.x - fc[0].evaluate(hf), hp.y - fc[1].evaluate(hf))
            if dd_ < worst[0]:
                worst = (dd_, nm, hf)
        dv = Vector((hp.x - gun.x, hp.y - gun.y, 0.0)).normalized()
        fx.impact(hp, hf, 'sand', seed=i, scale=SPRAY * (1.0 if hf < F0 + 60 else 1.3), direction=(dv.x, dv.y, 0.0))
    S.log(f'nearest strike to a man: {worst[0]:.2f} m from {worst[1]} at frame {worst[2]:.0f}')
    if worst[0] < 0.5:
        S.log('WARNING: a round lands within 0.5 m of a man who does not react as hit - move the burst line')
    S.log(f'strikes: {len(hits)}; frames {min(h[0] for h in hits):.0f}-{max(h[0] for h in hits):.0f}; first burst '
          f'ends at frame {max(h[0] for h in hits if h[0] < F0 + 60):.0f}; surfaces {sorted(set(h[2] for h in hits))}')
VEILS = S.get('veils', 2.0, float)
if VEILS > 0:
    fx.ground_smoke(H['s'] - 5.0, H['s'] + 150.0, 100.0, 160.0, F0, F1, amount=VEILS, seed=S.seed + 3,
                    clear=(cam_loc.x, cam_loc.y, 14.0))
fx.finish()
S.log('fx done')

look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.25, float))
world.set_time(T)
sc.camera = cam
S.finish()
