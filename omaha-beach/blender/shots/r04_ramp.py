"""r04_ramp.py - reference-matched shot 4: inside the landing craft as the ramp drops, Dog Green, 06:36.

Reference frame: LOOK.md R7 (refs/dday/barge.jpg, a production photograph): from behind the boat team, the lens at
shoulder height among the packs and helmets, which fill the lower half of the frame, soft and dark; the ramp is
down; beyond it hedgehogs on the flat and the bluff pale in the haze; spray and sand in the air.  We take the craft
of that frame, not its set-up.  This is the round-1 shot h01_ramp.py (see its notes on the place, the minute, the
LCA and the guns: A Company, 116th Infantry, off Dog Green at 06:36, WN71 and WN72 firing) re-shot by the round-2
rules: a longer lens lower among the men, a 90 degree shutter, the haze of world.build(air=...), a neutral render
graded with tools/grade.py.
Craft: the default here is an LCVP, whose open well lets the lens stand among the men (the reference's craft; the
neighbouring companies of the 116th landed from LCVPs).  A Company itself came in British LCAs: --craft lca gives
that, with the camera on the engine-room deck looking over the files (the LCA's well is narrow and decked over).

  OMAHA_CACHE=... python omaha-beach/blender/shots/r04_ramp.py -- --out DIR [--quality preview|final]
      [--stills 12,40,70] [--res 960x540] [--samples 32] [--t 06:36] [--craft lcvp|lca] [--exit 14] [--men 31]
      [--lens 32] [--cam_x 0.3 --cam_y -2.9 --cam_z 1.22 --tgt_z 0.9]   (boat coordinates; the LCVP's well) [--neighbours 1|0] [--men_ahead 1.0] [--vis 2.5] [--smoke 0.3]
      [--save r04.blend] [--norender 1]
  then  python3 omaha-beach/tools/grade.py --dir DIR OUT --look beach
"""
import os, sys, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector, Matrix
import shot

S = shot.Shot('r04', defaults=dict(t='06:36', shot_frames='1-132'))
import ok, world, craft, forts, motion, fx, look, people, battle

T = S.t
SEA = world.sea_level(T)
CRAFT = S.get('craft', 'lcvp')
S_POS = S.get('s', -1820.0, float)            # shore position: ~120 m east of the D-1 (Vierville) draw mouth
EXIT = S.get('exit', 14, int)                 # frame the ramp is released
NEIGH = S.get('neighbours', '1') != '0'
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25                      # LOOK.md 8
F0, F1 = S.f0, S.f1

# ------------------------------------------------------------------------------------------- where the craft grounds
# landward compass bearing = against the local seaward normal of the shingle line
(_ox, _oy), along, seaward = world.shore_frame(S_POS)
HDG = shot.compass(-seaward[0], -seaward[1]) - 4.0       # a few degrees off square, as the coxswains came in
DRAFT_FWD = dict(lcvp=0.66, lca=0.53)[CRAFT]             # forces.json: LCVP '2 ft 2 in forward'; LCA '1 ft 9 in fwd'
BOW = dict(lcvp=5.55, lca=6.35)[CRAFT]
# the boats grounded on the outer bar and the men went off into the runnel behind it, waist to chest deep (assault.md /
# defences.md beach_profile); a loaded, pitching craft touches a crest up to ~0.15 m deeper than its still draft
BAR_TOL = S.get('bar_tol', 0.15, float)                   # bow face (local y) of the craft model


def depth_at(s, d):
    x, y = world.shore_xy(s, d)
    return SEA - float(world.ground_z(float(x), float(y)))


def grounding_d(s, d_from=360.0, d_to=200.0):
    """Coming in from seaward, the first d where the water under the bow is shallower than the forward draft."""
    d = d_from
    while d > d_to:
        if depth_at(s, d) < DRAFT_FWD + BAR_TOL:       # touches the outer bar (crest ~0.67 m under at 06:36)
            return d
        d -= 0.5
    return d_to


D_BOW = grounding_d(S_POS)
hx, hy = world.shore_xy(S_POS, D_BOW)
fwd = Vector((math.sin(math.radians(HDG)), math.cos(math.radians(HDG)), 0.0))
root_xy = Vector((float(hx), float(hy), 0.0)) - fwd * BOW
S.log(f'craft {CRAFT}: bow grounds at s {S_POS:.0f} d {D_BOW:.1f} (depth {depth_at(S_POS, D_BOW):.2f} m), '
      f'heading {HDG:.0f}, sea z {SEA:.2f}')

# ------------------------------------------------------------------------------------------- the hero craft
C_CRAFT = ok.collection('craft')
# LCA canopy: the hinged armour covers over the well were folded open (they hid the centre file from the stern)
kw = dict(number='LCA 910', canopy=S.get('canopy', '0') == '1') if CRAFT == 'lca' else \
    dict(number='PA26-21', well_water=0.10)
boat = craft.build(CRAFT, name='hero_boat', coll=C_CRAFT, lod='hero', **kw)
craft.place(boat, root_xy.x, root_xy.y, HDG, z=SEA + (0.06 if CRAFT == 'lca' else 0.02), pitch_deg=-0.6)
craft.set_state(boat, wet=0.4, dirt=0.5)          # 0.75 turned the side decks into mirrors
bpy.context.view_layer.update()
M_BOAT = boat.root.matrix_world.copy()


def boat_pt(x, y, z):
    return M_BOAT @ Vector((x, y, z))


# ------------------------------------------------------------------------------------------- camera (stern, 28 mm)
# eye line just over the closed ramp: before it falls only the bluff tops show above it; then the beach opens up
if CRAFT == 'lcvp':
    cam_local, tgt_local = (S.get('cam_x', 0.30, float), S.get('cam_y', -3.3, float), S.get('cam_z', 2.0, float)), \
        (-0.15, 9.0, S.get('tgt_z', 0.0, float))        # standing on the stern deck, looking down the well:
    #   from a crouch in the cockpit (1.22) the beach was a strip behind the helmets and the fire could not be seen
else:
    cam_local, tgt_local = (0.18, S.get('cam_y', -4.45, float), S.get('cam_z', 1.5, float)), (-0.12, 9.0, S.get('tgt_z', 0.85, float))       # crouched on the engine-room deck (0.58)
    #                                                    over the last files: sees the men going off past the bow
cam = S.camera('cam_r04', boat_pt(*cam_local), boat_pt(*tgt_local), lens=S.get('lens', 28.0, float),
               fstop=S.get('fstop', 4.0, float), focus=S.get('focus', 9.0, float))
shot.handheld(cam, amp_deg=0.7, amp_m=0.02, seed=S.seed + 11, jolts=[(EXIT + 23, 1.2)])

craft.to_sea(boat)

# ------------------------------------------------------------------------------------------- the ramp
rest = craft.set_ramp_to_ground(boat)                 # resting angle on the sea bed (or hanging at the limit)
craft.set_ramp(boat, 0.0, frame=F0)
if CRAFT == 'lca':
    craft.open_doors(boat, EXIT - 10, frames=9)       # forces.json craft[lca]: 'the doors clang open, ramp drops'
craft.drop_ramp(boat, EXIT, down=rest)
S.log(f'ramp rests at {rest:.0f} deg')
RAMP_DOWN = EXIT + 23

# ------------------------------------------------------------------------------------------- neighbouring craft
# the company's other boats came in abreast at roughly 50-100 m intervals (assault.md: 6 LCAs, one foundered about
# 1,000 yd out, another destroyed by mortar hits)
others = []
if NEIGH:
    # (ds, dd from our grounding line, ramp frame, burning): the burning one (mortar hits, assault.md) lies ahead-left
    # in frame, stuck on the inner bar; the others ground abreast and their files wade in across our view
    for k, (ds, dd, exit_f, burning) in enumerate(((-48.0, -4.0, EXIT - 70, False), (32.0, -46.0, EXIT + 30, True),
                                                    (75.0, 6.0, EXIT - 150, False))):
        s2 = S_POS + ds
        d2 = grounding_d(s2) if not burning else D_BOW
        x2, y2 = world.shore_xy(s2, d2 + dd)
        (_a, _b), _al, sw2 = world.shore_frame(s2)
        h2 = shot.compass(-sw2[0], -sw2[1]) + (3.0 if k % 2 else -5.0)
        f2 = Vector((math.sin(math.radians(h2)), math.cos(math.radians(h2)), 0.0))
        r2 = Vector((float(x2), float(y2), 0)) - f2 * BOW
        c2 = craft.build(CRAFT, name=f'boat_{k}', coll=C_CRAFT, lod='mid',
                         **(dict(number=f'LCA {911 + k}') if CRAFT == 'lca' else dict(number=f'PA26-{22 + k}')))
        craft.place(c2, r2.x, r2.y, h2, z=SEA + 0.04, roll_deg=(6.0 if burning else 0.0))
        craft.set_state(c2, wet=0.7, dirt=0.3, burn=0.8 if burning else 0.0)
        craft.to_sea(c2)
        if burning:
            craft.set_ramp(c2, -35.0)                 # jammed half open
        else:
            craft.set_ramp(c2, 0.0, frame=F0)
            craft.drop_ramp(c2, exit_f, down=craft.set_ramp_to_ground(c2))
        others.append((c2, exit_f, burning, h2, r2))

# ------------------------------------------------------------------------------------------- the boat teams
gz = lambda x, y: float(world.ground_z(x, y))
hinge_local = (0.0, 5.50, -0.33) if CRAFT == 'lcvp' else (0.0, 6.0, -0.30)
deck_local = -0.42 if CRAFT == 'lcvp' else -0.30
hp = boat_pt(*hinge_local)
deck_z = boat_pt(0.0, 2.0, deck_local).z
MOT_HDG = 180.0 - HDG                                   # motion's heading: 0 = bow toward -Y
goal = Vector((hp.x, hp.y, 0)) + fwd * 120.0
FALL = dict(zones=dict(ramp=0.12, deep=0.16, shallow=0.10, sand=0.10), delay=dict(deep=24, shallow=30, sand=30),
            drown=0.4, ramp_back=0.35)
# the boat team itself: the guns are laid on the ramp (assault.md: A/116's boats were hit as the ramps went down) -
# --ramp_p of the men are hit on the ramp, most of the rest in the first metres of water
RAMP_P = S.get('ramp_p', 0.45, float)
FALL_HERO = dict(zones=dict(ramp=RAMP_P, deep=0.5, shallow=0.3, sand=0.2), delay=dict(deep=14, shallow=20, sand=30),
                 drown=0.4, ramp_back=S.get('ramp_back', 0.45, float))
groups = [dict(boat_team=True, count=S.get('men', 31, int), seed=S.seed + 1,
               lcvp=dict(type=CRAFT, pos=(hp.x, hp.y), heading=MOT_HDG, deck_z=deck_z, cols=3, exit=RAMP_DOWN - 6,
                         row_gap=S.get('row_gap', 9, int), gap=12, beam=3.3 if CRAFT == 'lcvp' else 3.05,
                         over_side=S.get('over_side', 0.3, float)),
               path=[(goal.x, goal.y)], seq=[dict(act='auto', until_s=140.0)], speed_spread=0.12, fatigue=0.5,
               stagger=0.5, crawl_surf=0.1, fall=FALL_HERO)]
for k, (c2, exit_f, burning, h2, r2) in enumerate(others):
    if burning:
        continue
    f2 = Vector((math.sin(math.radians(h2)), math.cos(math.radians(h2)), 0.0))
    bpy.context.view_layer.update()
    hp2 = c2.root.matrix_world @ Vector(hinge_local)
    toward = Vector((hp.x, hp.y, 0)) + fwd * 140.0 - Vector((hp2.x, hp2.y, 0))   # they converge on the draw
    g2 = hp2 + toward
    groups.append(dict(count=S.get('neighbour_men', 18, int), seed=S.seed + 10 + k, kinds={'us_116_rifleman': 0.75, 'us_bar_gunner': 0.1,
                                                               'us_engineer': 0.08, 'us_officer': 0.04,
                                                               'us_medic': 0.03},
                       lcvp=dict(type=CRAFT, pos=(hp2.x, hp2.y), heading=180.0 - h2,
                                 deck_z=(c2.root.matrix_world @ Vector((0, 2, deck_local))).z, cols=3,
                                 exit=exit_f + 17, row_gap=14, gap=12),
                       path=[(g2.x, g2.y)], seq=[dict(act='auto', until_s=140.0)], speed_spread=0.12, fatigue=0.55,
                       stagger=0.5, crawl_surf=0.12, fall=FALL))
# ahead: the men of the boats that touched down a minute or two earlier, wading the runnel and crossing the flat
# under fire, the 743rd's tanks at the water's edge (landed 06:29-06:40, assault.md; one burning), the fallen
B = battle.Beach(T, seed=S.seed + 1, coll_prefix='r04')
K116 = {'us_116_rifleman': 0.75, 'us_bar_gunner': 0.08, 'us_engineer': 0.08, 'us_officer': 0.03, 'us_medic': 0.03,
        'us_radioman': 0.03}
SCALE = S.get('men_ahead', 1.0, float)
wl_here = B.waterline(S_POS)
if SCALE > 0:
    groups.append(B.flat_group(S_POS - 60, S_POS + 70, int(26 * SCALE), d_start=D_BOW - 22.0, start=F0 - 260,
                               start_spread=280, seed=5, fall=FALL, kinds=K116))
    S.log('flat group planned')
    B.casualties(S_POS - 120, S_POS + 120, int(26 * SCALE), wl_here - 60.0, wl_here + 4.0, seed=6, kinds=K116)
    S.log('casualties placed')
    for k, (ds, dd, burning) in enumerate(((-38.0, -8.0, 1.0), (58.0, -30.0, 0.0), (-110.0, 4.0, 0.0))):
        B.craft('sherman_wading' if k != 1 else 'sherman_dozer', S_POS + ds, d=wl_here + dd, lod='mid',
                yaw=(-25.0, 30.0, -10.0)[k], burning=burning, number=f'743 B-{k + 4}')
    S.log(f'water edge here d {wl_here:.0f}; static men {len(B.static_men)}')
res = motion.crowd(dict(name='r04', groups=groups), coll=ok.collection('men'), ground_z=gz, water_z=SEA,
                   camera=cam, frames=(F0, F1), preroll=0, max_lod=(3, 14), lod_dist=(4.5, 16.0), seed=S.seed,
                   verbose=True)
S.log(f'crowd: {res["stats"]}')

# ------------------------------------------------------------------------------------------- the defences
C_FORT = ok.collection('forts')
f72 = forts.build('h677', name='wn72_h677', coll=C_FORT, lod='mid', sea_side='left', damage='scorched')
forts.place_at(f72, 'WN72', fire_bearing=shot.compass(-along[0], -along[1]))   # embrasure east along the beach
aw = forts.build('at_wall', name='d1_wall', coll=C_FORT, lod='mid', length=30.0)
d1x, d1y = world.landmark('D-1')
forts.place(aw, d1x, d1y - 0.0, fire_bearing=HDG + 180.0)
for k, off in enumerate(((-20.0, 25.0), (25.0, -10.0))):
    tb = forts.build('tobruk_mg', name=f'wn71_tobruk_{k}', coll=C_FORT, lod='far')
    forts.place_at(tb, 'WN71', fire_bearing=HDG + 180.0, offset=off)
S.log('forts placed')

# ------------------------------------------------------------------------------------------- the world
# built after the men and craft: with the terrain / sea / instancers in the scene every depsgraph update that
# people.make_soldier / people.pose trigger re-evaluates them (measured: 14 s per static man instead of ~2 s)
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                air=dict(visibility_km=S.get('vis', 2.5, float), smoke=S.get('smoke', 0.3, float)))
S.log('world built')

# ------------------------------------------------------------------------------------------- fire and smoke
fx.init(fps=24, t=T)
x71, y71 = world.landmark('WN71')
x72, y72 = world.landmark('WN72')
GUN71 = Vector((x71, y71, gz(x71, y71) + 0.9))
GUN72 = Vector((x72 + along[0] * -25.0, y72 + along[1] * -25.0, gz(x72, y72) + 2.2))   # SK MG casemate east of the H677
ramp_tip_down = craft.ramp_tip(boat, rest)
water_pts = []
for k in range(8):
    a = k * 0.9
    water_pts.append(Vector((ramp_tip_down.x + fwd.x * (2 + k * 1.5) + math.cos(a) * 3.0,
                             ramp_tip_down.y + fwd.y * (2 + k * 1.5) + math.sin(a) * 3.0, SEA)))
# WN71 walks bursts across the water in front of the ramp from before the drop; WN72 joins as the ramp falls
ev71 = fx.mg_fire(GUN71, water_pts, F0, F1, 'mg42', water_z=SEA, seed=S.seed + 1, dispersion=1.6)
ev72 = fx.mg_fire(GUN72, water_pts[::-1], EXIT - 6, F1, 'mg42', water_z=SEA, seed=S.seed + 2, dispersion=1.2)
# the rounds that come in through the open bow: tracers down the length of the well and past the lens (their
# strikes are the sparks on the ramp and the men who fall; nothing is drawn where they would land astern)
if S.get('through', 1, int):
    thru = [tuple(boat_pt(x, -9.0, z)) for x, z in ((-0.9, 1.5), (0.5, 1.9), (1.1, 1.3), (-0.3, 2.1), (0.9, 1.6))]
    for k, (g_, f_a, f_b) in enumerate(((GUN72, RAMP_DOWN - 4, RAMP_DOWN + 22), (GUN71, RAMP_DOWN + 30, RAMP_DOWN + 48),
                                        (GUN72, RAMP_DOWN + 58, RAMP_DOWN + 80))):
        fx.mg_fire(g_, thru[k:] + thru[:k], f_a, f_b, 'mg42', water_z=SEA, seed=S.seed + 20 + k, dispersion=0.5,
                   flashes=False, impacts=False, tracer_every=3)
# rounds ringing off the ramp: on its upper edge while it is up (sparks spray over the top), on the plate once down
rs = __import__('random').Random(S.seed + 5)
for f in sorted(set([int(rs.uniform(F0 + 4, EXIT)) for _ in range(9)])):
    p = boat_pt(rs.uniform(-0.9, 0.9), BOW - 0.05, 1.15 + rs.uniform(-0.05, 0.05))
    fx.sparks(tuple(p), tuple(-fwd + Vector((0, 0, 0.8))), f, n=45, speed=10.0, seed=f)
for f in sorted(set([int(rs.uniform(RAMP_DOWN + 2, F1)) for _ in range(S.get('ramp_sparks', 16, int))])):
    u = rs.uniform(0.25, 0.9)
    tip = craft.ramp_tip(boat, rest)
    hinge_w = boat_pt(*hinge_local)
    p = hinge_w.lerp(tip, u) + Vector((0, 0, 0.03)) + Vector((-fwd.y, fwd.x, 0)) * rs.uniform(-0.9, 0.9)
    fx.sparks(tuple(p), (0, 0, 1), f, n=50, speed=11.0, seed=f + 100)
# mortars from WN71's 8 cm s.Gr.W 34 (defences.json WN71 weapons) bracketing the craft line
for k, (ds, dd, fr) in enumerate(((35.0, 25.0, 18), (-40.0, -12.0, 77), (85.0, 40.0, 126), (-12.0, 55.0, 150))):
    p = shot.world_point(S_POS + ds, D_BOW + dd, 0.0, 'sea', T) if depth_at(S_POS + ds, D_BOW + dd) > 0.2 else \
        shot.world_point(S_POS + ds, D_BOW + dd, 0.0)
    fx.shell_burst(tuple(p), fr, 'water' if depth_at(S_POS + ds, D_BOW + dd) > 0.2 else 'sand', calibre=81,
                   seed=S.seed + k)
# the burning neighbour (mortar hits) and the bluff's grass fires (smoke_dust.grass_fires, NW wind -> SE drift)
for c2, exit_f, burning, h2, r2 in others:
    if burning:
        fx.smoke_column((r2.x, r2.y, SEA + 0.6), F0, F1, 'oil', height=160.0, seed=S.seed + 7)
        fx.fire_flicker((r2.x, r2.y, SEA + 0.7), F0, F1, size=0.8, seed=S.seed + 8)
B.smoke(F0, F1, height=150.0)
B.smoke_bank(S_POS - 600.0, S_POS + 500.0, F0, F1, dens=S.get('bank', 0.03, float), seed=S.seed + 4)
fx.grass_fire_smoke(S_POS - 420.0, S_POS + 520.0, F0, F1, density=S.get('grass_smoke', 1.6, float), spacing=70.0,
                    seed=S.seed + 3)
fx.finish()
S.log('fx done')

# ------------------------------------------------------------------------------------------- grade, time
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.5, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
