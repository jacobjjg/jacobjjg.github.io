"""s2_fx_test.py - round-2 test frames for the effects (fx.py): each effect 10-30 m from an 85 mm lens over wet sand
and shallow water under the overcast, as a strip of frames that shows the motion, made to sit beside a reference
frame (LOOK.md; the references are in the local cache, never in the repository).

  view        what                                                              reference (in $OMAHA_CACHE/refs)
  strikes     an MG 42 burst walking out of the shallows and up the wet sand,    dday/barge.jpg (R7), spr/spr014.jpg
              30 -> 12 m from the lens
  sand        strikes in wet sand, in dry sand and on a steel beam, 9-13 m       spr/spr016.jpg, spr/spr013.jpg (R4)
  mg          MG 42 firing, from its left front at 3 m: flash, gas, cases        dday/mitrailleuse.jpg (R9)
  tracer      over the same gun, down its line of fire: tracers, gas, strikes    dday/mitrailleuse.jpg, spr/spr014.jpg
  cases       the same gun's receiver from the right at 1.6 m: falling cases     (no reference frame)
  burst       an 81 mm mortar bomb (32 m) and a 105 mm shell (45 m) on the sand  dday/debarquement_omaha_beach.jpg
  wburst      the same in the shallows                                           dday/barge.jpg
  fire        an LCVP (--craft 0: a grey stand-in hull) burning in the wash,     spr/spr011.jpg (R3)
              27 m, seen downwind: flames, sparks, oil smoke, glow on the water
  veil        along the hedgehog rows: steel at 10-100 m with thick drifting     spr/spr013.jpg, spr/spr017.jpg (R4)
              smoke between the layers (--amount 2.5; the lens itself kept clear)
  The mg and tracer views take the frames that show a muzzle flash (fx.STATE['flash_frames']) and their neighbours.

  OMAHA_CACHE=... python omaha-beach/blender/shots/s2_fx_test.py -- --out DIR --view strikes
      [--frames 30,33,36,40,46,56]    frames of the strip (each view has its own default; --pick 1,3,5 = a subset)
      [--res 640x360] [--samples 24] [--t 08:10] [--s -1780]
      [--base base.blend]             the set (terrain, sea, sky, obstacles, air) is built once and saved there; later
                                      runs open it and only add the effect (seconds instead of a minute)
      [--nofx 1]                      the same frame without the effect (for the render-time cost)
      [--mb 0]                        motion blur off (default on, shutter 0.25 = 90 degrees: LOOK.md)
      [--craft 0]                     fire: the grey stand-in hull instead of the real LCVP (craft.py)
      [--noplume 1]                   fire: without the long high smoke plume (the cheap variant for beach cameras)
      [--cam_sdh S,D,H --aim_sdh S,D,H --lens L]    override the camera of the view (shore coordinates, metres)
      [--save scene.blend] [--norender 1]
  Writes DIR/s2_fx_<view>_<frame>.png, DIR/s2_fx_<view>_strip.png (the frames side by side) and prints the seconds
  per frame.  Review:  python3 omaha-beach/tools/compare.py REF.jpg DIR/s2_fx_<view>_<frame>.png SHEET.png

History: Dog Green, 160 m east of the D-1 draw (the place of s2_surface_test.py), 08:10 BDST: the tide is through the
inner hedgehog row.  These are tests of the effects, not scenes: there are no men, the gun of the 'mg' view stands on
the open sand where no gun stood, and the burning hull is a stand-in.  Wind NW ~12 kn (defences.json weather.wind).
"""
import os, sys, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import numpy as np
from mathutils import Vector
import ok, world, look, fx

A = ok.args()
OUT = os.path.abspath(A.get('out', '/tmp/omaha/s2_fx'))
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
VIEW = A.get('view', 'strikes')
T = A.get('t', '08:10')
S0 = float(A.get('s', -1780.0))
MB = int(A.get('mb', 1))
NOFX = bool(A.get('nofx'))
BASE = A.get('base')
t0 = time.time()


def log(*a):
    print('[s2_fx %6.1fs]' % (time.time() - t0), *a, flush=True)


SEA = world.sea_level(T)
WL = world.waterline_distance(T)

# ------------------------------------------------------------------------------------------- the set (built once)
if BASE and os.path.exists(BASE):
    bpy.ops.wm.open_mainfile(filepath=BASE)
    sc = bpy.context.scene
    log('opened', BASE)
else:
    ok.reset()
    sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=True, frames=(1, 120))
    fx_, fy_ = world.shore_xy(S0 + 10.0, WL)
    world.build(focus=(float(fx_), float(fy_)), t=T, lod='preview', parts=('terrain', 'sea', 'sky', 'obstacles'),
                frames=(1, 120), radius=dict(obstacles=420.0), air=dict(visibility_km=2.0, smoke=0.0),
                trample=0.4, obstacle_density=[(S0 - 140.0, S0 + 260.0, 1.0)])
    look.setup(sc, preset='neutral', haze_mode='volume')          # no look in the render (tools/grade.py)
    world.set_time(T)
    log('set built')
    if BASE:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BASE))
        log('saved', BASE)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RES[0], RES[1], 100
sc.cycles.samples = SAMPLES
sc.cycles.adaptive_threshold = 0.03
sc.render.use_motion_blur = bool(MB)
sc.render.motion_blur_shutter = 0.25                              # 90 degrees (LOOK.md 8)
sc.frame_set(1)
log(f't {T}: sea {SEA:.2f} m, water edge about {WL:.0f} m from the shingle')


def P(s, d, h=0.0):
    """Shore coordinates -> world point h metres above the ground or the still water, whichever is higher."""
    x, y = world.shore_xy(s, d)
    x, y = float(x), float(y)
    return Vector((x, y, max(float(world.ground_z(x, y)), SEA) + h))


def parse(key, default):
    return tuple(float(v) for v in A[key].split(',')) if key in A else default


def standin_beam(p, name='beam'):
    """A leaning steel angle (stand-in for a hedgehog leg) to shoot at."""
    b = ok.box(name, (0.2, 0.2, 2.2), tuple(p + Vector((0, 0, 0.8))), (0.5, 0.3, 0.2))
    ok.assign(b, ok.principled('fx_test_steel', (0.035, 0.03, 0.028), 0.55, metal=0.8))
    return b


# ------------------------------------------------------------------------------------------- the effects
E = 24                                           # every single event goes off at frame 24
fx.init(fps=24, t=T)
cam_sdh = aim_sdh = None
lens = 85.0
frames = [E + 1, E + 3, E + 6, E + 10, E + 18, E + 36]
ref = ''
if VIEW == 'strikes':
    # a gun on the bluff to the west walks a long burst along the water's edge: out of the shallows, over the
    # swash and up the wet sand, 14-26 m from the lens
    cam_sdh, aim_sdh = (S0, WL - 15.0, 1.3), (S0 + 3.0, WL + 0.5, 0.45)
    gun = P(S0 - 260.0, -70.0, 2.0)
    TOF = 11                                                     # frames the rounds are in the air (300 m)
    if not NOFX:
        tg = [P(S0 + 7.5 - 8.0 * u, WL + 8.0 - 13.0 * u) for u in (0.0, 0.35, 0.7, 1.0)]
        fx.mg_fire(gun, tg, E - TOF, E - TOF + 36, 'mg42', bursts=False, dispersion=0.3, range_dispersion=2.5,
                   seed=3, flashes=False, walk=True, water_z=SEA)
    frames = [E + 4, E + 8, E + 12, E + 16, E + 22, E + 34]
    ref = 'dday/barge.jpg'
elif VIEW == 'sand':
    # on the damp sand 40 m above the water's edge (clear of the swash): 9-13 m from the lens
    cam_sdh, aim_sdh = (S0, WL - 54.0, 1.0), (S0 + 2.0, WL - 42.0, 0.35)
    if not NOFX:
        for i in range(7):                                       # a short burst into wet sand, right to left
            fx.impact(P(S0 + 2.6 - 0.45 * i, WL - 41.0 - 0.2 * i), E + i * 1.2, 'wet_sand', seed=i,
                      direction=(1.0, 0.2, 0.0))
        for i in range(5):                                       # dry sand (as on the shingle bank / the dunes)
            fx.impact(P(S0 + 2.2 - 0.5 * i, WL - 45.0 + 0.15 * i), E + 2 + i * 1.2, 'dry_sand', seed=20 + i,
                      direction=(1.0, 0.2, 0.0))
        bp = P(S0 + 3.9, WL - 43.0)
        standin_beam(bp)
        for i in range(4):
            fx.impact(bp + Vector((0.05 * i, -0.1, 0.7 + 0.2 * i)), E + 1 + i * 1.2, 'steel', seed=40 + i,
                      normal=(-0.3, -0.8, 0.5), direction=(1.0, 0.2, -0.15))
    frames = [E + 1, E + 3, E + 6, E + 9, E + 14, E + 26]
    ref = 'spr/spr016.jpg'
elif VIEW in ('mg', 'tracer', 'cases'):
    # an MG 42 on its bipod on the dry sand, firing along the beach at the water's edge 120 m away
    import forts_guns
    gpos = P(S0 - 30.0, WL - 40.0, 0.32)
    tgt = P(S0 + 85.0, WL + 2.0, 0.0)
    d = (tgt - gpos).normalized()
    right = d.cross(Vector((0, 0, 1))).normalized()
    # (the cases view is framed without the belt: forts_guns' belt is a rigid strip that does not feed - review 2)
    g = forts_guns.mg42('fx_test_mg42', bipod='open', belt=(VIEW != 'cases'))
    g.location = gpos
    g.rotation_euler = d.to_track_quat('Y', 'Z').to_euler()
    muzzle = gpos + d * 0.68 + Vector((0, 0, 0.02))
    if not NOFX:
        tg = [P(S0 + 85.0 + 4.0 * i, WL + 3.0 - 2.5 * i) for i in range(4)]
        ev = fx.mg_fire(muzzle, tg, 6, 70, 'mg42', seed=5, water_z=SEA, muzzle_dir=d, gas=True,
                        receiver=gpos + d * 0.05 + Vector((0, 0, 0.03)), cases=gpos - Vector((0, 0, 0.05)),
                        right=right, gun_ob=g)
    fl = (sorted(set(fx.STATE.get('flash_frames', []))) + [10, 12, 14, 16])[:max(4, len(fx.STATE.get('flash_frames', [])))]
    log('frames with a muzzle flash:', fl)
    if VIEW == 'mg':
        # from the gun's left front, 3 m off: the gun comes in from the right, the flash fills the middle (R9)
        c = gpos - right * 2.5 + d * 2.0 + Vector((0, 0, 0.12))
        cam_xyz, aim_xyz = c, muzzle + d * 0.2 + Vector((0, 0, 0.05))
        frames = sorted(set(fl[:4] + [fl[0] + 1, fl[1] + 2]))[:6]
    elif VIEW == 'cases':
        # the receiver from the gun's right at 1.6 m: the spent cases dropping out underneath, gas from the cover
        c = gpos + right * 1.6 - d * 0.2 + Vector((0, 0, -0.02))
        cam_xyz, aim_xyz = c, gpos + d * 0.05 + Vector((0, 0, -0.20))     # the sand under the gun is in frame
        frames = sorted(set([fl[0] + 1, fl[1], fl[1] + 2, fl[2] + 1, fl[2] + 6, fl[2] + 20]))[:6]
    else:
        # over the gun, 2.6 m behind it, the receiver soft in the bottom of the frame
        c = gpos - d * 2.6 + right * 0.10 + Vector((0, 0, 0.16))
        cam_xyz, aim_xyz = c, gpos + d * 45.0 + Vector((0, 0, 0.1))
        frames = sorted(set(fl[:3] + [fl[0] + 1, fl[0] + 2, fl[1] + 1]))[:6]
    ref = 'dday/mitrailleuse.jpg'
elif VIEW in ('burst', 'wburst'):
    surf = 'sand' if VIEW == 'burst' else 'water'
    dd = -14.0 if VIEW == 'burst' else 14.0
    cam_sdh, aim_sdh = (S0 - 4.0, WL + dd - 34.0, 1.4), (S0 + 4.0, WL + dd, 3.2)
    if not NOFX:                                                 # a mortar bomb at 32 m, a 105 mm shell at 45 m
        fx.mortar_burst(P(S0 + 0.5, WL + dd - 2.0), E, surf)
        fx.shell_burst(P(S0 + 8.0, WL + dd + 10.0), E + 6, surf, 105)
    frames = [E + 1, E + 4, E + 9, E + 18, E + 36, E + 72]
    ref = 'dday/debarquement_omaha_beach.jpg' if VIEW == 'burst' else 'dday/barge.jpg'
elif VIEW == 'fire':
    # a craft broached in the wash, burning from the well; seen along the water's edge from 27 m, looking east and
    # downwind, so that its smoke lies behind and above the fire (as in R3).  The real LCVP unless --craft 0.
    cp = P(S0 + 12.0, WL + 3.0, 0.0)
    cam_sdh, aim_sdh = (S0 - 14.0, WL - 3.0, 1.4), (S0 + 12.0, WL + 3.0, 2.0)
    hdg = 205.0
    if str(A.get('craft', 1)) != '0':
        import craft
        c = craft.build('lcvp', name='fx_test_lcvp', lod='mid')
        craft.place(c, cp.x, cp.y, heading_deg=hdg, z=SEA + 0.15, roll_deg=4.0)
        craft.set_state(c, wet=0.6, dirt=0.4, burn=0.7)
    else:
        hull = ok.box('fx_test_hull', (3.3, 11.0, 1.7), tuple(cp + Vector((0, 0, 0.45))),
                      (0.05, 0.0, math.radians(-hdg)))
        ok.assign(hull, ok.principled('fx_test_hull_grey', (0.10, 0.11, 0.115), 0.55))
    if not NOFX:
        fx.burning_craft(cp + Vector((0, 0, 1.2)), 1, 120, length=7.0, beam=2.2, heading_deg=hdg, seed=2,
                         plume=not A.get('noplume'))
    frames = [20, 22, 24, 30, 40, 60]
    ref = 'spr/spr011.jpg'
elif VIEW == 'veil':
    # along the hedgehog rows, low: steel at 10-100 m with drifting smoke between the layers
    cam_sdh, aim_sdh = (S0 - 16.0, 109.0, 0.9), (S0 + 22.0, 131.0, 1.0)
    if not NOFX:
        cp = P(*cam_sdh)                                         # the foreground row keeps its blacks: no veil
        fx.ground_smoke(S0 - 20.0, S0 + 120.0, 95.0, 160.0, 1, 120, amount=float(A.get('amount', 2.5)), seed=4,
                        clear=(cp.x, cp.y, 14.0))                # within 14 m of the lens
        # ... and one placed veil BETWEEN the first and the second row of steel, 15-25 m from the lens, lying
        # across the line of sight (review 2: the second row has to go grey, as in spr013)
        ap = P(*aim_sdh)
        los = (ap - cp).normalized()
        vc = cp + los * 20.0 + Vector((0, 0, 1.2))
        w = fx.STATE['wind']
        vc -= Vector((w.x, w.y, 0.0)) * 0.2 * 2.5                # it is in place 2.5 s into the strip
        fx.smoke_veil(vc, 1, 120, length=44.0, width=11.0, height=4.5, tau=0.6, seed=11, speed=0.2, adv=3.0,
                      yaw=math.atan2(los.y, los.x) + math.pi / 2)   # a slow bank; its wisps run through it
    frames = [1, 25, 49, 73, 97, 120]
    ref = 'spr/spr013.jpg'
else:
    raise SystemExit('unknown --view ' + VIEW)
if 'frames' in A:
    frames = [int(v) for v in str(A['frames']).split(',')]
elif 'pick' in A:                                                # --pick 1,3,5: only those of the view's frames
    frames = [frames[int(v)] for v in str(A['pick']).split(',') if int(v) < len(frames)]
t1 = time.time()
fx.finish()
log(f'effects built ({fx.STATE["puffs"]} puffs)')

if cam_sdh is not None:
    cam_sdh, aim_sdh = parse('cam_sdh', cam_sdh), parse('aim_sdh', aim_sdh)
    cam_xyz, aim_xyz = P(*cam_sdh), P(*aim_sdh)
lens = float(A.get('lens', lens))
dist = (Vector(aim_xyz) - Vector(cam_xyz)).length
cam = ok.camera('cam_fx', tuple(cam_xyz), tuple(aim_xyz), lens=lens, fstop=float(A.get('fstop', 5.6)), focus=dist)
cam.data.clip_start = 0.05; cam.data.clip_end = 60000
sc.camera = cam
log(f'{VIEW}: camera z {cam_xyz[2]:.1f}, subject at {dist:.0f} m, lens {lens:.0f} mm; reference {ref}')
if A.get('save'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A['save']))
tiles = []
if not A.get('norender'):
    for f in frames:
        p = os.path.join(OUT, f's2_fx_{VIEW}{"_nofx" if NOFX else ""}_{f:03d}.png')
        t1 = time.time()
        ok.render_still(p, frame=f)
        log(f'rendered {p} in {time.time() - t1:.0f}s')
        tiles.append(p)
    if len(tiles) > 1:                                           # the strip: frames side by side
        W, H = RES
        sheet = np.zeros((H, W * len(tiles), 4), np.float32)
        for k, p in enumerate(tiles):
            im = bpy.data.images.load(p)
            sheet[:, k * W:(k + 1) * W] = np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)
            bpy.data.images.remove(im)
        img = bpy.data.images.new('strip', W * len(tiles), H, alpha=False)
        img.pixels = sheet.ravel()
        img.filepath_raw = os.path.join(OUT, f's2_fx_{VIEW}{"_nofx" if NOFX else ""}_strip.png')
        img.file_format = 'PNG'
        sc.view_settings.view_transform = 'Standard'             # the tiles are display-referred already
        try:
            sc.view_settings.look = 'None'
        except Exception:
            pass
        img.save_render(img.filepath_raw, scene=sc) if False else img.save()
        log('strip', img.filepath_raw, 'frames', frames)
