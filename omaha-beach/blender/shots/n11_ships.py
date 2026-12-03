"""n11_ships.py - scenes 11 and 12: the destroyers close in; a strongpoint is silenced; the beach in the evening.

  OMAHA_CACHE=... Blender -b -P omaha-beach/blender/shots/n11_ships.py -- --out DIR [--stills 60] [--res 640x360]
      [--view destroyer|target|evening]   which camera (one scene per view: the world is built round the lens)
      [--t HH:MM] [--s N] [--lens N] [--vis 4] [--exposure 0]

THE VIEWS (defaults: destroyer 10:00 off Dog Green, target 10:10 at the Vierville draw, evening 19:30 above Dog White)
  destroyer  from the shingle, over the men lying there: a Gleaves-class destroyer standing in 800 m off the
             water's edge, her forward 5-inch guns firing over their heads at the bluff.
  target     from the sand east of the Vierville draw: men flat in the foreground, a tank at the water's edge, and
             the casemate of WN72 taking 5-inch hits until it is silent.
  evening    from the bluff above Dog White, looking east: landing craft beached in rows, vehicles and files of
             men coming off them along the top of the beach, and the ships to the horizon.

WHERE AND WHEN: from about 08:00, and on Admiral Bryant's order at 09:50 ("get on them, men"), the destroyers of
DESRON 18 closed to within 800-1,000 yd of the beach and shot the strongpoints out one by one - McCook and Carmick
off Vierville among them (research/forces.md, assault.md).  By nightfall some 34,000 men were ashore on a
beachhead about a mile deep.  Invented: the ship's exact place and heading, every shell, the evening's layout.
"""
import os, sys, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
from mathutils import Vector
import shot

_A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
VIEW = _A[_A.index('--view') + 1] if '--view' in _A else 'destroyer'
S = shot.Shot('n11', defaults=dict(t=dict(destroyer='10:00', target='10:10', evening='19:30')[VIEW],
                                   shot_frames='1-168'))
import ok, world, craft, fx, look, battle, motion, forts

T = S.t
sc = S.render_settings()
sc.render.motion_blur_shutter = 0.25
F0, F1 = S.f0, S.f1
CS = S.get('s', dict(destroyer=-1700.0, target=-1800.0, evening=-1000.0)[VIEW], float)
B = battle.Beach(T, seed=S.seed + 1100, coll_prefix='n11')
SEA = B.sea
WL = B.waterline(CS)
rs = random.Random(S.seed + 7)
K = {'us_116_rifleman': 0.7, 'us_16_rifleman': 0.1, 'us_bar_gunner': 0.08, 'us_engineer': 0.08, 'us_officer': 0.02,
     'us_medic': 0.02}
fx.init(fps=24, t=T)


def sdh(s, d, h=0.0):
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), SEA) + h))


groups, jolts, SALVOS = [], [], []
C_FORT = ok.collection('forts')
if VIEW == 'destroyer':
    HDG = B.landward(CS) + S.get('ship_yaw', 38.0, float)   # standing in on a slant: her forward guns bear on the bluff
    fwd = Vector((math.sin(math.radians(HDG)), math.cos(math.radians(HDG)), 0.0))
    p = sdh(CS + 60.0, WL + S.get('ship_off', 820.0, float))
    dd = craft.build('destroyer', name='dd_carmick', coll=B.coll_craft, lod='hero')
    v = 5.0 * 0.5144 / 24.0
    craft.place(dd, p.x, p.y, HDG, z=SEA, frame=F0 - 10, afloat=True)
    craft.place(dd, p.x + fwd.x * v * (F1 - F0 + 20), p.y + fwd.y * v * (F1 - F0 + 20), HDG, z=SEA, frame=F1 + 10,
                afloat=True)
    for fc in ok.fcurves(dd.root):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    craft.to_sea(dd)
    craft.set_state(dd, wet=0.3, dirt=0.3)
    craft.bob(dd, F0 - 10, F1 + 10, amp=0.6, seed=3)
    # seen from the beach: over the men at the shingle, a wrecked boat in the surf, the ship beyond
    cam_loc = sdh(CS - 6.0, 1.5, 1.15)
    aim = Vector((p.x, p.y, SEA + 7.0)) + fwd * 12.0
    cam = S.camera('cam_n11', cam_loc, aim, lens=S.get('lens', 105.0, float), fstop=5.6, focus=400.0)
    shot.handheld(cam, amp_deg=0.18, amp_m=0.006, seed=S.seed + 5, breathe=True)
    to_ship = Vector((p.x - cam_loc.x, p.y - cam_loc.y, 0.0)).normalized()
    side = Vector((-to_ship.y, to_ship.x, 0.0))
    for i in range(7):                                     # helmets and shoulders in the bottom of the frame
        q = cam_loc + to_ship * (5.0 + 1.4 * i) + side * rs.uniform(-1.6, 1.6)
        B.man('us_116_rifleman', 40 + i, q.x, q.y, shot.compass(-to_ship.x, -to_ship.y) + rs.uniform(-30, 30),
              pose='prone' if i % 3 else 'crouch', lod='mid' if i < 3 else 'crowd')
    B.craft('lcvp', CS + 18.0, lod='mid', yaw=24.0, broach=14.0, burning=0.0)
    for k, f in enumerate((F0 + 14, F0 + 30, F0 + 62, F0 + 80, F0 + 116, F0 + 134)):
        SALVOS.append((f, (0.0, 39.6, 7.4) if k % 2 == 0 else (0.0, 32.2, 9.6)))
    tgt_s, tgt_d = CS - 150.0, -40.0
    for kind, ds, dd_ in (('lcvp', 260.0, 300.0), ('lct5', -420.0, 420.0), ('lcvp', -140.0, 190.0)):
        B.run_in(kind, CS + ds, WL + dd_, F0 - 10, F1 + 10, lod='far', yaw=rs.gauss(0, 5))
elif VIEW == 'target':
    x72, y72 = world.landmark('WN72')
    TG = Vector((float(x72), float(y72), B.gz(float(x72), float(y72)) + 2.0))
    cam_loc = sdh(CS + 20.0, S.get('cam_d', -9.0, float), 1.7)   # on the shelf behind the bank (which hides the foot
    #                                                               of the bluff from the sand), looking west along it
    cam_loc.z += 0.6
    aim = TG + Vector((0, 0, 6.0))
    cam = S.camera('cam_n11', cam_loc, aim, lens=S.get('lens', 85.0, float), fstop=5.6, focus=60.0)
    jolts = [(F0 + 30, 0.8), (F0 + 74, 1.2), (F0 + 122, 0.9)]
    shot.handheld(cam, amp_deg=0.22, amp_m=0.008, seed=S.seed + 5, breathe=True, jolts=jolts)
    f72 = forts.build('h677', name='wn72_h677', coll=C_FORT, lod='mid', sea_side='left', damage='scorched')
    (_o, along, seaward) = world.shore_frame(CS)
    forts.place_at(f72, 'WN72', fire_bearing=shot.compass(along[0], along[1]))
    forts.set_damage(f72, 'scorched', frame=F0)
    forts.set_damage(f72, 'cracked', frame=F0 + 75)
    aw = forts.build('at_wall', name='d1_wall', coll=C_FORT, lod='mid', length=30.0)
    d1x, d1y = world.landmark('D-1')
    forts.place(aw, d1x, d1y, fire_bearing=shot.compass(seaward[0], seaward[1]))
    B.shingle_line(CS - 90.0, CS + 14.0, 30, kinds=K, seed=3, d_range=(-1.0, 3.5))
    B.craft('sherman_wading', CS - 34.0, d=4.5, lod='mid', yaw=-75.0, number='743 C-9')
    B.craft('lcvp', CS - 70.0, lod='far', yaw=10.0, burning=0.0, broach=10.0)
else:                                                      # evening
    cam_loc, aim = sdh(CS - 60.0, -146.0, 3.0), sdh(CS + 420.0, 70.0, 0.0)      # the crest above Dog White
    cam = S.camera('cam_n11', cam_loc, aim, lens=S.get('lens', 35.0, float), fstop=8.0, focus=300.0)
    shot.handheld(cam, amp_deg=0.12, amp_m=0.004, seed=S.seed + 5, breathe=True)
    for k, (kind, ds, yaw, extra) in enumerate((('lct5', 150.0, 4.0, dict(tanks=1)), ('lct5', 215.0, -3.0, {}),
                                               ('lci', 300.0, 6.0, {}), ('lct5', 380.0, 2.0, dict(tanks=2)),
                                               ('lcm3', 110.0, -8.0, {}), ('lcvp', 255.0, 12.0, {}),
                                               ('lcvp', 440.0, -6.0, {}), ('lci', 520.0, 3.0, {}),
                                               ('lct5', 610.0, -4.0, {}), ('lcvp', 60.0, 20.0, {}))):
        try:
            B.craft(kind, CS + ds, lod='far', yaw=yaw, **extra)
        except Exception as e:                              # noqa
            S.log(f'no {kind}: {e}')
    for k, (kind, ds, dd_, yaw) in enumerate((('sherman', 170.0, 60.0, 180.0), ('jeep', 190.0, 40.0, 175.0),
                                              ('m7', 230.0, 30.0, 160.0), ('dukw', 320.0, 70.0, 185.0),
                                              ('jeep', 250.0, 14.0, 120.0), ('sherman_dozer', 275.0, 8.0, 110.0),
                                              ('dukw', 400.0, 40.0, 170.0), ('jeep', 300.0, -4.0, 100.0),
                                              ('sherman', 345.0, 6.0, 105.0))):
        try:
            B.craft(kind, CS + ds, d=dd_, lod='far', yaw=yaw)
        except Exception as e:                              # noqa
            S.log(f'no {kind}: {e}')
    for k in range(S.get('run_ins', 6, int)):
        B.run_in('lcvp' if k % 3 else 'lct5', CS + 80.0 + k * 95.0, B.waterline(CS) + 180.0 + k * 130.0 + rs.uniform(0, 80),
                 F0 - 10, F1 + 10, lod='far', yaw=rs.gauss(0, 6))
    for kind, ds, dd_, yaw in (('destroyer', 500.0, 1500.0, 85.0), ('destroyer', -300.0, 2300.0, -80.0),
                               ('transport', 1100.0, 3400.0, 90.0), ('texas', 100.0, 4200.0, 95.0),
                               ('transport', -600.0, 4000.0, -85.0)):
        try:
            B.craft(kind, CS + ds, d=B.waterline(CS) + dd_, lod='far', yaw=yaw, ramp=None)
        except Exception as e:                              # noqa
            S.log(f'no {kind}: {e}')
    # files of men off the craft, along the top of the beach and into the draw
    for k in range(S.get('files', 5, int)):
        s0 = CS + 140.0 + k * 55.0
        groups.append(dict(count=16, seed=500 + k, kinds=K, start=F0 - 900 + k * 40, start_spread=700, lateral=1.2,
                           path=[B.xy(s0, B.waterline(s0) - 6.0), B.xy(s0 + 20.0, 8.0), B.xy(CS + 215.0, -12.0),
                                 B.xy(CS + 400.0, -20.0)], fatigue=0.3, stagger=0.0, run='walk_loaded',
                           seq=[dict(act='walk_loaded', until_s=900.0)]))

if groups:
    PRE = int(F0 - min(g['start'] for g in groups)) + 8
    res = motion.crowd(dict(name='n11', groups=groups), coll=B.coll_men, ground_z=B.gz, water_z=SEA, camera=cam,
                       frames=(F0, F1), preroll=PRE, max_lod=(0, 0), lod_dist=(4.0, 26.0), seed=S.seed, state=False)
    S.log(f'crowd: {res["stats"]}')
S.log(f'view {VIEW}: sea {SEA:+.2f}, water edge d {WL:.0f}; craft {len(B.crafts)}, static men {len(B.static_men)}')

W = world.build(camera=cam, frames=(F0, F1), t=T, lod=S.lod,
                air=dict(visibility_km=S.get('vis', 8.0 if VIEW == 'evening' else 5.0, float),
                         smoke=S.get('smoke', 0.1, float)),
                pools=1.0, sand_patch=False,
                parts=('terrain', 'sea', 'sky', 'obstacles', 'shingle', 'vegetation', 'structures') if VIEW == 'evening'
                else None)
S.log('world built')

# ---------------------------------------------------------------------------------------- guns, shells, smoke
if VIEW == 'destroyer':
    for k, (f, loc) in enumerate(SALVOS):
        sc.frame_set(int(f))
        M = dd.root.matrix_world
        mz = M @ Vector(loc)
        fx.flash(tuple(mz), f, energy=6e7, radius=1.2, frames=2, reach=120.0)
        for j in range(3):
            fx.puff(tuple(mz + fwd * (1.5 + 2.5 * j)), f + j, 7.0, 1.0 + 0.4 * j, 6.0 + j, 2.0, (0.50, 0.44, 0.36), 0.9,
                    drift=0.6, seed=S.seed + 10 * k + j, vel=tuple(fwd * (16.0 - 4.0 * j)), soft=0.25)
        fx.cue('naval_gun', f + 14, pos=tuple(mz))          # the report reaches the beach half a second later
        fx.cue('incoming', f + 18, pos=tuple(cam_loc))      # the shell goes over; it bursts on the bluff behind
        fx.cue('shell', f + 44, pos=tuple(sdh(tgt_s + rs.uniform(-60, 60), tgt_d + rs.uniform(-50, 30))),
               calibre=127)
    sc.frame_set(F0)
elif VIEW == 'target':
    for k, (f, off) in enumerate(((F0 + 30, (9.0, 6.0, 0.0)), (F0 + 52, (-6.0, -3.0, 1.0)), (F0 + 74, (0.5, 1.0, 1.2)),
                                  (F0 + 98, (-12.0, 8.0, 0.0)), (F0 + 122, (2.0, -1.0, 1.5)), (F0 + 150, (6.0, -7.0, 0.5)))):
        fx.cue('incoming', f - 14, pos=tuple(TG))
        fx.shell_burst(tuple(TG + Vector(off) - Vector((0, 0, 2.0 - off[2]))), f, 'sand', calibre=127, seed=S.seed + k)
    fx.smoke_column(tuple(TG + Vector((0, 0, 1.0))), F0 + 76, F1, 'oil', height=40.0, seed=S.seed + 9, prewarm=0)
    fx.grass_fire_smoke(CS - 400.0, CS + 200.0, F0, F1, density=1.0, seed=S.seed + 2)
else:
    B.smoke_bank(CS - 400.0, CS + 900.0, F0, F1, dens=0.012, seed=3)
fx.finish()
S.log('fx done')
look.setup(sc, preset='neutral', exposure=S.get('exposure', dict(evening=-0.5, target=-0.4, destroyer=-0.3)[VIEW], float))
world.set_time(T)
sc.render.motion_blur_shutter = 0.25
sc.camera = cam
S.finish()
