"""r03_burning_craft.py - reference-matched shot R3: a landing craft burning in the surf, Dog White, 08:00.

(docstring completed below once the frame is found)
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('r03', defaults=dict(t='08:00', shot_frames='1-96'))
import ok, world, world_props, craft, people, motion, fx, look, battle, dressing

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25                        # LOOK.md 8: a 90 degree shutter for battle
F0, F1 = S.f0, S.f1
FG_ONLY = S.get('fg_only', '0') == '1'
MEN = S.get('men', 1.0, float)
B = battle.Beach(T, seed=S.seed + 303, coll_prefix='r03')
SEA = B.sea
CS = S.get('craft_s', -1276.0, float)                       # the LCVP: shore position of the middle of the hull
WL = B.waterline(CS)                                        # the water's edge there (m seaward of the shingle toe)
CD = WL + S.get('craft_out', 9.0, float)
DENSE = [(CS - 160.0, CS + 330.0, 1.0)]
world_props.set_density(DENSE)                              # before any man is put behind an obstacle
GAP = [(CS - 4.0, CS + 4.0)]                                # no hedgehog stands inside the hull


def P(s, d, h=0.0):
    """Shore coordinates -> scene point h metres above the sand or the still water, whichever is higher (the
    convention of tools/lookdev.py --cam_sdh / --aim_sdh)."""
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), SEA) + h))


def rel(key, default):
    """A point given RELATIVE to the craft: s east of its middle, d seaward of the water's edge, h above ground."""
    ds, dd, h = S.get(key, default, tuple)
    return P(CS + ds, WL + dd, h), (CS + ds, WL + dd, h)


# ------------------------------------------------------------------------------------------- camera
cam_loc, cam_sdh = rel('cam', '-31,-5.0,0.62')
aim, aim_sdh = rel('aim', '1.0,6.5,1.7')
LENS = S.get('lens', 70.0, float)
dist = (aim - cam_loc).length
cam = S.camera('cam_r03', cam_loc, aim, lens=LENS, fstop=S.get('fstop', 4.0, float),
               focus=S.get('focus', dist * 0.97, float))
cam.data.clip_start = 0.1
axis = (aim - cam_loc).normalized()
ax_h = Vector((axis.x, axis.y, 0.0)).normalized()
c_right = Vector((ax_h.y, -ax_h.x, 0.0))
VIEW = shot.compass(axis.x, axis.y)
LAND = B.landward(CS)
S.log(f't {T}: sea {SEA:+.2f} m, water edge {WL:.0f} m from the shingle at s {CS:.0f}; camera s {cam_sdh[0]:.1f} d {cam_sdh[1]:.1f} '
      f'h {cam_sdh[2]:.2f} ({cam_loc.z - SEA:+.2f} m over the sea), looking {VIEW:.0f} deg (the shore runs {(LAND - 90) % 360:.0f}, '
      f'wind blows toward 135), {math.degrees(math.asin(axis.z)):+.1f} deg; aim {dist:.0f} m away; lens {LENS:.0f} mm: frame '
      f'{dist * 36 / LENS:.1f} x {dist * 20.25 / LENS:.1f} m there, a 1.8 m man {100 * 1.8 * LENS / dist / 20.25:.0f} % of its height')
shot.handheld(cam, amp_deg=S.get('shake', 0.10, float), amp_m=0.004, seed=S.seed + 5, breathe=True)

# ------------------------------------------------------------------------------------------- the burning LCVP
C_CRAFT = B.coll_craft
HDG = (LAND + S.get('craft_yaw', 14.0, float)) % 360.0     # bow toward the land, swung a little toward the lens
lcvp = craft.build('lcvp', name='r03_lcvp', coll=C_CRAFT, lod=S.get('craft_lod', 'mid'),
                   number=S.get('number', 'PA28-17'), well_water=0.0)
cx, cy = B.xy(CS, CD)
CZ = SEA + S.get('craft_z', 0.35, float)                    # aground: the hull stands higher than it would float
craft.place(lcvp, cx, cy, HDG, z=CZ, roll_deg=S.get('craft_roll', -5.0, float), pitch_deg=S.get('craft_pitch', 1.5, float))
craft.to_sea(lcvp)
craft.set_state(lcvp, wet=S.get('craft_wet', 0.45, float), dirt=0.4, burn=S.get('craft_burn', 0.8, float))
lcvp.info['battle'] = dict(s=CS, d=CD, hdg=HDG, burning=1.0)
ramp = S.get('ramp', 'down')
if ramp == 'down':
    try:
        craft.set_ramp_to_ground(lcvp)
    except Exception as e:
        S.log(f'ramp: {e}')
elif ramp != 'up':
    craft.set_ramp(lcvp, float(ramp))
bpy.context.view_layer.update()
Mc = lcvp.root.matrix_world.copy()
S.log(f'LCVP at s {CS:.0f} d {CD:.0f} (water {SEA - B.gz(cx, cy):.2f} m deep there), heading {HDG:.0f}, root {CZ - SEA:+.2f} m over the sea; '
      f'{(Vector((cx, cy, 0)) - Vector((cam_loc.x, cam_loc.y, 0))).length:.0f} m from the lens')

# ------------------------------------------------------------------------------------------- the man by the lens
C_FG = ok.collection('r03_fg')
FGD, FGR, FGYAW = S.get('fg', '3.3,-0.42,38', tuple)        # metres along the lens axis, right of it, his heading right of it
FG_POSE = S.get('fg_pose', 'prone')
fg_xy = Vector((cam_loc.x, cam_loc.y, 0.0)) + ax_h * FGD + c_right * FGR
fg = people.make_soldier(S.get('fg_kind', 'us_116_rifleman'), int(S.get('fg_seed', 11, float)), lod='mid', coll=C_FG,
                         name='r03_fg', pose=None)
people.place(fg, FG_POSE, (fg_xy.x, fg_xy.y), bearing=(VIEW + FGYAW) % 360.0, ground_z=B.gz)
people.set_state(fg, wet=0.95, wet_z=SEA + 1.35, sand=0.7, dirt=0.5)
men_static = [fg]

# ------------------------------------------------------------------------------------------- the men (before the world)
KINDS = {'us_116_rifleman': 0.66, 'us_engineer': 0.14, 'us_bar_gunner': 0.08, 'us_medic': 0.05, 'us_officer': 0.04,
         'us_radioman': 0.03}
rr = random.Random(S.seed + 31)
lv = Vector((math.sin(math.radians(LAND)), math.cos(math.radians(LAND)), 0.0))
runners = []
if not FG_ONLY:
    # men who left the craft before it burned: wading in from the bow, in the wash, and on the sand toward the lens
    bow = Mc @ Vector((0.0, 7.5, 0.0))
    for k, (along, side, pose) in enumerate(((2.0, -1.5, 'wade'), (5.0, 1.2, 'wade'), (8.5, -0.4, 'wade'),
                                              (11.0, 2.4, 'crouch_run'), (12.5, -2.2, 'hands_knees'),
                                              (14.0, 0.8, 'crouch'))):
        q = Vector((bow.x, bow.y, 0.0)) + lv * along + Vector((lv.y, -lv.x, 0.0)) * side
        dep = SEA - B.gz(q.x, q.y)
        if pose == 'wade' and dep < 0.25:
            pose = 'crouch_run'
        if pose != 'wade' and dep > 0.3:
            pose = 'wade'
        B.man('us_116_rifleman', 700 + k * 13, q.x, q.y, (LAND + rr.gauss(0, 14)) % 360.0, pose,
              state=dict(wet=1.0, wet_z=SEA + 1.4, sand=0.3, dirt=0.4), name=f'r03_off_{k}', lod='mid')
    # the dead at the water's edge and in the wash round the hull
    B.casualties(CS - 45.0, CS + 40.0, int(16 * MEN), WL - 14.0, WL + 2.0, seed=5, kinds=KINDS)
    B.floaters(CS - 30.0, CS + 45.0, int(7 * MEN), seed=2)
    # knots behind the hedgehogs between the lens and the craft and beyond it, staged for this lens
    B.stage_flat(CS + 9.0, CS + 80.0, WL - 26.0, WL + 5.0, knots=int(5 * MEN), loose=int(12 * MEN),
                 cam=(cam_loc.x, cam_loc.y), aim=(aim.x, aim.y), near=45.0, seed=4, kinds=KINDS, cone_deg=16.0)
    battle.breathe([m for m in B.static_men if m.get('knot')], F0, F1, seed=3, flinch=[F0 + 30, F0 + 62], step=4)
    S.log(f'static men {len(B.static_men)}')
    # men crossing from the wash to the shingle, bent double (they move left to right through the frame)
    if S.get('runners', 1, int):
        g = B.flat_group(CS - 16.0, CS + 2.0, int(S.get('n_run', 5, float)), d_start=WL + 2.0, start=F0 - 50,
                         start_spread=70, seed=7, kinds=KINDS, run='sprint_crouched')
        res = motion.crowd(dict(name='r03_run', groups=[g]), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                           frames=(F0, F1), preroll=70, max_lod=(0, 2), state=False)
        runners = res['soldiers']
        for s_ in runners:
            people.set_state(s_, wet=1.0, wet_z=SEA + 1.4, sand=0.4)
        S.log(f'runners {len(runners)}')

# ------------------------------------------------------------------------------------------- world (built last)
AIR = dict(visibility_km=S.get('vis', 2.0, float), smoke=0.0 if FG_ONLY else S.get('smoke', 0.2, float))
PARTS = ('terrain', 'sea', 'sky', 'obstacles') if FG_ONLY else None
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod, parts=PARTS, air=AIR,
                pools=S.get('pools', 1.0, float), trample=S.get('trample', 0.8, float), obstacle_density=DENSE,
                gaps=GAP, sand_patch=True, wet_reach=S.get('wet_reach', 1.0, float), swash=S.get('swash', 0.28, float))
S.log('world built')
if not FG_ONLY:
    MIX = dict(dressing.MIX)
    n = dressing.scatter(CS - 70.0, CS + 60.0, t=T, amount=S.get('clutter', 1.6, float), view=W['view'], kinds=MIX)
    S.log(f'clutter {n}')

# ------------------------------------------------------------------------------------------- fire, strikes, smoke
fx.init(fps=24, t=T)
if not FG_ONLY:
    deck = Mc @ Vector((0.0, S.get('fire_y', 0.8, float), S.get('fire_z', -0.1, float)))
    fx.burning_craft(tuple(deck), F0, F1, length=S.get('fire_len', 7.0, float), beam=2.2, heading_deg=HDG,
                     seed=S.seed + 3, intensity=S.get('fire', 1.7, float), smoke=True,
                     plume=S.get('plume', 1, int) == 1, spill=True, spill_drop=max(0.6, deck.z - SEA))
    # a machine gun on the bluff to the west sweeps the wash between the lens and the hull (enfilade, as r02)
    gx, gy = B.xy(CS - 330.0, -105.0)
    gun = Vector((gx, gy, B.gz(gx, gy) + 1.2))
    rng_m = (gun - Vector((cx, cy, SEA))).length
    lead = int(round(rng_m / (fx.MG['mg42']['v'] * 0.85) * 24))
    for b0, pts in ((F0 + 28, ((-26.0, 4.0), (-20.0, 6.0), (-13.0, 8.0))), (F0 + 60, ((-9.0, 2.0), (-4.0, -1.0), (2.0, -3.0)))):
        tg = [tuple(P(CS + ds, WL + dd)) for ds, dd in pts]
        fx.mg_fire(tuple(gun), tg, b0 - lead, b0 - lead + 12, 'mg42', water_z=SEA, seed=S.seed + b0, walk=True,
                   bursts=False, dispersion=0.3, range_dispersion=2.0, flashes=False, tracer_every=4)
    # a mortar round in the water beyond the hull
    q = P(CS + 22.0, WL + 26.0)
    fx.shell_burst((q.x, q.y, SEA), F0 + S.get('mortar_f', 44, int), 'water', calibre=81, seed=S.seed + 9, shape='mortar')
    if S.get('veils', 0.6, float) > 0:
        fx.ground_smoke(CS + 12.0, CS + 110.0, WL - 45.0, WL + 8.0, F0, F1, amount=S.get('veils', 0.6, float),
                        seed=S.seed + 6, clear=(cam_loc.x, cam_loc.y, 14.0))
fx.finish()
S.log('fx done')
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.0, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
