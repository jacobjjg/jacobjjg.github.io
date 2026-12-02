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
cam_loc, cam_sdh = rel('cam', '-55,-4.5,0.62')
aim, aim_sdh = rel('aim', '-2.5,7.5,1.9')
LENS = S.get('lens', 100.0, float)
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
craft.set_state(lcvp, wet=S.get('craft_wet', 0.45, float), dirt=0.4, burn=S.get('craft_burn', 0.45, float))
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

fx.init(fps=24, t=T)
if not FG_ONLY:
    pass

# ------------------------------------------------------------------------------------------- world (built last)
if FG_ONLY:
    W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod, parts=('terrain', 'sea', 'sky', 'obstacles'),
                    air=dict(visibility_km=S.get('vis', 2.0, float), smoke=0.0),
                    pools=S.get('pools', 1.0, float), obstacle_density=DENSE, gaps=GAP,
                    wet_reach=S.get('wet_reach', 1.0, float), swash=S.get('swash', 0.28, float))
else:
    W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod)
S.log('world built')
fx.finish()
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.0, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
S.finish()
