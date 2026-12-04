"""n02_run_in.py - scene 2: the run-in.  The assault boats in line abreast, a few hundred metres off the beach.

  OMAHA_CACHE=... Blender -b -P omaha-beach/blender/shots/n02_run_in.py -- --out DIR [--stills 60] [--res 640x360]
      [--view head_on|abeam|aboard|dd]   which camera (one scene per view: the world is built round the lens)
      [--t 06:20] [--s -1500] [--off 450]   shore position of the lead boat and its distance from the water's edge
      [--boats 7] [--second 1] [--men 24] [--knots 8] [--lens N] [--vis 6] [--exposure 0.3]

THE VIEWS
  head_on  a long lens low on the water ahead of the line: the boats come at it bow-on, throwing spray, a second
           line behind them and a destroyer on the horizon.
  abeam    from a boat running with the line: the lead boat three-quarters from astern, the helmets of its team
           over the gunwale, the other boats strung out beyond it, the bluff ahead under smoke and shell bursts.
  aboard   over the helmets of the boat team from the stern, the ramp still up, the bluff rising above it.
  dd       a DD tank of the 741st going down, its canvas screen awash, as the boats pass (27 of 29 foundered).

WHERE AND WHEN: off Dog Green / Dog White about 06:20 BDST.  The first wave left the transports 11 miles out at
about 04:30 and ran in for two hours in a 3-4 ft sea; the naval bombardment (05:50-06:25) is still falling on the
bluff (research/assault.md).  Invented: the place of every boat in the line and of every shell.
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

S = shot.Shot('n02', defaults=dict(t='06:20', shot_frames='1-168'))
import ok, world, craft, fx, look, battle, motion

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25
F0, F1 = S.f0, S.f1
FA, FB = F0 - 24, F1 + 24
CS = S.get('s', -1500.0, float)
VIEW = S.get('view', 'head_on')
OFF = S.get('off', 450.0, float)
B = battle.Beach(T, seed=S.seed + 211, coll_prefix='n02')
SEA = B.sea
WL = B.waterline(CS)
HDG = B.landward(CS)
fwd = Vector((math.sin(math.radians(HDG)), math.cos(math.radians(HDG)), 0.0))
stbd = Vector((fwd.y, -fwd.x, 0.0))
V = S.get('knots', 8.0, float) * 0.5144 / 24.0            # metres a frame
rr = random.Random(S.seed + 4)
fx.init(fps=24, t=T)


def sea_pt(s, d, h=0.0):
    x, y = B.xy(s, d)
    return Vector((x, y, SEA + h))


def runner(kind, name, p0, lod, **kw):
    c = craft.build(kind, name=name, coll=B.coll_craft, lod=lod, **kw)
    p1 = p0 + fwd * V * (FB - FA)
    craft.place(c, p0.x, p0.y, HDG, z=SEA + 0.02, frame=FA)
    craft.place(c, p1.x, p1.y, HDG, z=SEA + 0.02, frame=FB)
    for fc in ok.fcurves(c.root):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    if 'ramp' in c.pivots:
        craft.set_ramp(c, 0.0)
    craft.to_sea(c)
    craft.set_state(c, wet=0.6, dirt=0.3)
    return c


# ---------------------------------------------------------------------------------------- the line of boats
LINE = [(0.0, 0.0), (-24.0, 11.0), (-50.0, -6.0), (27.0, -13.0), (55.0, 8.0), (-78.0, 17.0), (84.0, -3.0)]     # (ds, dd)
boats = []
GAP = S.get('gap', 0.36 if VIEW == 'head_on' else 1.0, float)      # the long lens wants the line closed up
for k, (ds, dd) in enumerate(LINE[:S.get('boats', 7, int)]):
    boats.append(runner('lcvp', f'lcvp_{k}', sea_pt(CS + ds * GAP, WL + OFF + dd),
                        'hero' if (k == 0 and VIEW in ('aboard', 'abeam')) else 'mid', number=f'PA26-{k + 3}'))
second = []
if S.get('second', 1, int):
    for k, ds in enumerate((-66.0, -36.0, 6.0, 40.0, 72.0)):
        second.append(runner('lcvp', f'lcvp_b{k}', sea_pt(CS + ds, WL + OFF + 150.0 + rr.uniform(-15, 15)), 'far',
                             number=f'PA26-{k + 12}'))
lead = boats[0]
sc.frame_set(F0)
bpy.context.view_layer.update()
P0 = lead.root.matrix_world.translation.copy()             # the lead boat at the first frame
PM = P0 + fwd * V * (F1 - F0) * 0.5

# ---------------------------------------------------------------------------------------- the camera
dd_tank = None
if VIEW == 'head_on':
    cam_loc = P0 + fwd * S.get('ahead', 125.0, float) + stbd * 3.0 + Vector((0, 0, 2.4))
    aim = PM + stbd * 1.0 + Vector((0, 0, 1.2))
    cam = S.camera('cam_n02', cam_loc, aim, lens=S.get('lens', 200.0, float), fstop=8.0, focus=100.0)
    shot.handheld(cam, amp_deg=0.25, amp_m=0.05, seed=S.seed + 5, breathe=False)
elif VIEW == 'abeam':
    cam_loc = P0 - fwd * 9.0 + stbd * 8.5 + Vector((0, 0, 3.6))        # from the deck of a bigger craft alongside
    aim = P0 + fwd * 9.0 - stbd * 13.0 + Vector((0, 0, 0.4))
    cam = S.camera('cam_n02', cam_loc, aim, lens=S.get('lens', 35.0, float), fstop=5.6, focus=13.0)
    cam.keyframe_insert('location', frame=F0)
    cam.location = cam.location + fwd * V * (F1 - F0)
    cam.keyframe_insert('location', frame=F1)
    for fc in ok.fcurves(cam):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    shot.handheld(cam, amp_deg=0.45, amp_m=0.06, seed=S.seed + 5)
elif VIEW == 'aboard':
    M = lead.root.matrix_world.copy()
    cam = S.camera('cam_n02', M @ Vector((0.30, -3.3, 2.0)), M @ Vector((-0.15, 9.0, S.get('tgt_z', 1.1, float))),
                   lens=S.get('lens', 28.0, float), fstop=4.0, focus=7.0)
    cam.parent = lead.root
    cam.matrix_parent_inverse = M.inverted()
    shot.handheld(cam, amp_deg=0.5, amp_m=0.015, seed=S.seed + 5)
else:                                                      # dd: the tank lies off the lead boat's port bow
    tp = P0 + fwd * 30.0 - stbd * 17.0
    dd_tank = craft.build('sherman_dd', name='dd_tank', coll=B.coll_craft, lod='mid')
    craft.set_screen(dd_tank, 1.0)
    for f, dz, pitch in ((F0 - 10, 0.0, -1.0), (F0 + 70, -0.3, -4.0), (F1, -1.3, -12.0)):
        craft.place(dd_tank, tp.x, tp.y, HDG - 25.0, z=SEA + dz, frame=f, pitch_deg=pitch, afloat=True)
    craft.to_sea(dd_tank)
    craft.set_state(dd_tank, wet=0.9, dirt=0.2)
    cam_loc = tp - stbd * 11.0 - fwd * 6.0                 # from the deck of the LCT that launched her
    cam_loc.z = SEA + 3.6
    aim = Vector((tp.x, tp.y, SEA + 0.6)) + stbd * 2.0 + fwd * 1.0
    cam = S.camera('cam_n02', cam_loc, aim, lens=S.get('lens', 45.0, float), fstop=5.6, focus=10.0)
    shot.handheld(cam, amp_deg=0.4, amp_m=0.05, seed=S.seed + 5)
S.log(f'view {VIEW}: sea {SEA:+.2f}, water edge d {WL:.0f}, line at d {WL + OFF:.0f}, heading {HDG:.0f}')

# ---------------------------------------------------------------------------------------- the boat teams
# laid out for the boats where they are at the last key (they ride their boat by a Child Of constraint); the sea
# motion goes on the boats afterwards so that the slots are set on a level deck
sc.frame_set(FB)
bpy.context.view_layer.update()
groups = []
NM = S.get('men', 24, int)
for k, c in enumerate(boats):
    Mb = c.root.matrix_world
    hinge = Mb @ Vector((0.0, 5.50, -0.33))
    goal = hinge + fwd * 200.0
    groups.append(dict(boat_team=True, count=30 if k == 0 else NM, seed=S.seed + 31 + k,
                       lcvp=dict(type='lcvp', pos=(hinge.x, hinge.y), heading=180.0 - HDG,
                                 deck_z=(Mb @ Vector((0.0, 2.0, -0.42))).z, cols=3, exit=FB + 600, row_gap=14, gap=12,
                                 beam=3.3, obj=c.root),
                       path=[(goal.x, goal.y)], seq=[dict(act='auto', until_s=400.0)], speed_spread=0.1, fatigue=0.3,
                       stagger=0.0))
sc.frame_set(F0)
res = motion.crowd(dict(name='n02', groups=groups), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                   frames=(F0, F1), preroll=0, max_lod=(4, 16) if VIEW in ('aboard', 'abeam') else (0, 8),
                   lod_dist=(5.0, 20.0), seed=S.seed)
S.log(f'crowd: {res["stats"]}')
for k, c in enumerate(boats + second):
    craft.bob(c, FA, FB, amp=0.6, seed=S.seed + k)          # 1.0 lifted bow and stern clear of this sea
    try:
        hk = craft.wake_hooks(c)
        fx.bow_spray(c.root, F0, F1, bow_local=hk['bow_local'], half_beam=hk['half_beam'], water_z=SEA, seed=k)
    except Exception as e:                                  # noqa
        S.log(f'no bow spray on {c.root.name}: {e}')

# ---------------------------------------------------------------------------------------- ships and the shore
if VIEW == 'head_on':
    for kind, ds, dd, yaw in (('destroyer', 420.0, 1500.0, 72.0), ('destroyer', -900.0, 2300.0, -80.0)):
        try:
            B.craft(kind, CS + ds, d=WL + OFF + dd, lod='far', yaw=yaw, ramp=None)
        except Exception as e:                              # noqa
            S.log(f'no {kind}: {e}')
W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                air=dict(visibility_km=S.get('vis', 6.0, float), smoke=S.get('smoke', 0.15, float)))
S.log('world built')
if VIEW != 'head_on':
    # the bombardment on the bluff: destroyer and battleship shells, and the grass fires they started
    for k in range(S.get('shells', 7, int)):
        s_, d_ = CS + rr.uniform(-420.0, 420.0), rr.uniform(-150.0, -15.0)
        x, y = B.xy(s_, d_)
        fx.shell_burst((x, y, B.gz(x, y)), F0 + 6 + k * (F1 - F0 - 20) / 7.0 + rr.uniform(-5, 5), 'sand',
                       calibre=127 if k % 3 else 356, seed=S.seed + k)
    fx.grass_fire_smoke(CS - 600.0, CS + 600.0, F0, F1, density=1.2, seed=S.seed + 2)
    B.smoke_bank(CS - 800.0, CS + 800.0, F0, F1, seed=3)
    fx.cue('engine', F0, pos=tuple(P0), f1=F1)
fx.finish()
S.log('fx done')
look.setup(sc, preset='neutral', exposure=S.get('exposure', 0.3, float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
