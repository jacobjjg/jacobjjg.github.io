"""s2_men_test.py - round-2 test frames for the men (people / motion / battle), each made to sit beside a reference.

  OMAHA_CACHE=... python omaha-beach/blender/shots/s2_men_test.py -- --mode MODE --out DIR [--res 640x360]
      [--samples 24] [--lod mid]

  --mode poses    pose sheets on a plain overcast set (no world): every pose in people.poses(), one man each, seen
                  from the front, the side and the back (--poses a,b,c to choose; --views side; --per 5 men a row;
                  --slope 5 puts the men on a 5 degree slope with people.place and renders the side view only)
  --mode balance  no render: every pose on flat ground and on a 5 degree slope (four headings) through
                  people.balance - prints centre-of-mass margin, lowest point and the height of hands / knees / feet
  --mode kit      loaded riflemen, a medic, an engineer, a radioman from the back and the side (silhouette / kit)
  --mode stage    builds the staged beach set ONCE and saves it (--save scene.blend): wet sand, hedgehogs in depth,
                  a knot of 7 men behind a hedgehog (battle.knot, mid LOD), more knots, a drag pair, casualties and
                  runners' stride poses behind (crowd LOD).  The test frames are views of this one scene:
  --mode view     --load scene.blend --view knot12 | knot40 | far | NAME --cam x,y,z --tgt x,y,z --lens 85
                  knot12  12 m from the knot, 85 mm, 0.8 m up          (reference: refs/spr/spr013.jpg, spr016.jpg)
                  knot40  40 m, 85 mm, 0.8 m up, a hedgehog beam soft in the foreground        (spr013 / spr016)
                  far     150 m away and 22 m up, 200 mm - a gun's view                        (refs/spr/spr014.jpg)
  --mode file     a file of loaded men from behind at 1.5 m, 40 mm                             (refs/dday/barge.jpg)
  --mode beach    round 2b: the men on the REAL beach (world.build): Dog Green, 160 m east of the D-1 draw, 07:30 -
                  battle.Beach.stage_flat fills the hedgehog rows with knots and single men (built BEFORE the world),
                  then terrain, sea, sky, obstacles (dense), air, pools, churned sand and clutter.  Saves the scene
                  (--save scene.blend, --norender 1); the test frames are then
  --mode bview    --load scene.blend --view knot12 | knot40 | far [--az deg --dist m --h m --lens mm --fg 0/1]
                  knot12 / knot40: 12 m / 40 m from the nearest knot, 85 mm, 0.8 m above the sand; far: from the
                  bluff side 150 m away and 22 m above the flat, 200 mm
  --mode close    four men 6-7 m from an 85 mm lens (cloth / kit / material look-dev; refs spr010, spr016)
  --mode audit    --load clip.blend: numbers for the animated men of a saved clip (root speed, toes, slides, freezes)
  --mode clip     24 frames of animated runners (motion.crowd: bent run, stagger, hit and fall, crawl) past a
                  static knot that breathes and flinches (battle.breathe), 384x216; --frames 1-24

The set is a stand-in (flat wet sand under an overcast dome, our own simple hedgehogs): it is for judging the MEN
against the reference frames quickly; shots use the real beach (world.build) and battle.Beach.knot.
Review: python3 omaha-beach/tools/compare.py REF.jpg OUT.png SHEET.png
"""
import os, sys, math, random, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy, bmesh
from mathutils import Vector, Matrix
import ok, people

A = ok.args()
MODE = A.get('mode', 'poses')
OUT = A.get('out', '/tmp/s2_men')
os.makedirs(OUT, exist_ok=True)
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
LOD = A.get('lod', 'mid')
t0 = time.time()


def log(*a):
    print('[s2_men %6.1fs]' % (time.time() - t0), *a, flush=True)


def vec(sv):
    return tuple(float(v) for v in sv.split(','))


# ----------------------------------------------------------------------------------------------- the stand-in set
def sky(strength=1.0):
    ok.world_overcast(sun_elev_deg=14, sun_az_deg=80, strength=strength, tint=(0.80, 0.85, 0.90))
    ok.sun(elev_deg=18, az_deg=80, strength=0.5, angle_deg=50, color=(1.0, 0.97, 0.93))


def plain_floor(slope_deg=0.0):
    fl = ok.box('sand', (300, 300, 0.02), (0, 0, -0.01), rot=(math.radians(slope_deg), 0, 0))
    m = ok.principled('sand', (0.30, 0.27, 0.22), 0.6)
    ok.noise_color(m, (0.26, 0.235, 0.19), (0.36, 0.33, 0.27), scale=3.0, rough_range=(0.45, 0.8), bump=0.2,
                   bump_scale=60)
    ok.assign(fl, m)
    return fl


def wet_sand_floor():
    """Tidal flat stand-in: damp brown-grey sand with sheets of standing water in the ripples (mirror the sky)."""
    fl = ok.box('flat', (1600, 1600, 0.02), (0, 0, -0.01))
    m = bpy.data.materials.new('wet_sand')
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    b = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord')
    big = N.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = 0.11; big.inputs['Detail'].default_value = 5
    big.inputs['Distortion'].default_value = 0.6
    L.new(tc.outputs['Object'], big.inputs['Vector'])
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.22, 1.0, 1.0)
    mp.inputs['Rotation'].default_value = (0, 0, 0.3)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    rip = N.new('ShaderNodeTexNoise'); rip.inputs['Scale'].default_value = 1.7; rip.inputs['Distortion'].default_value = 1.2
    rip.inputs['Detail'].default_value = 3.0
    L.new(mp.outputs[0], rip.inputs['Vector'])
    add = N.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'
    L.new(rip.outputs['Fac'], add.inputs[0]); add.inputs[1].default_value = 0.55
    L.new(big.outputs['Fac'], add.inputs[2])
    wet = N.new('ShaderNodeMapRange'); wet.interpolation_type = 'SMOOTHSTEP'
    wet.inputs['From Min'].default_value = 0.80; wet.inputs['From Max'].default_value = 0.86
    L.new(add.outputs[0], wet.inputs['Value'])
    fine = N.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 9.0; fine.inputs['Detail'].default_value = 8
    L.new(tc.outputs['Object'], fine.inputs['Vector'])
    col = N.new('ShaderNodeMix'); col.data_type = 'RGBA'
    # round 2b: paler (the review measured the reference sand at display 0.66-0.70 under the men, ours at 0.45)
    col.inputs['A'].default_value = (0.21, 0.185, 0.15, 1); col.inputs['B'].default_value = (0.31, 0.275, 0.225, 1)
    L.new(fine.outputs['Fac'], col.inputs['Factor'])
    col2 = N.new('ShaderNodeMix'); col2.data_type = 'RGBA'
    L.new(wet.outputs[0], col2.inputs['Factor']); L.new(col.outputs['Result'], col2.inputs['A'])
    col2.inputs['B'].default_value = (0.075, 0.068, 0.058, 1)
    L.new(col2.outputs['Result'], b.inputs['Base Color'])
    ro = N.new('ShaderNodeMapRange')
    ro.inputs['To Min'].default_value = 0.62; ro.inputs['To Max'].default_value = 0.07
    sp = N.new('ShaderNodeMapRange'); sp.inputs['To Min'].default_value = 0.22; sp.inputs['To Max'].default_value = 0.5
    L.new(wet.outputs[0], sp.inputs['Value']); L.new(sp.outputs[0], b.inputs['Specular IOR Level'])
    L.new(wet.outputs[0], ro.inputs['Value']); L.new(ro.outputs[0], b.inputs['Roughness'])
    bm_ = N.new('ShaderNodeBump'); bm_.inputs['Strength'].default_value = 0.6; bm_.inputs['Distance'].default_value = 0.03
    # churned sand: footprints and scuffs (cells) on top of the ripples, flat where the water stands
    vor = N.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 3.3
    L.new(tc.outputs['Object'], vor.inputs['Vector'])
    ch = N.new('ShaderNodeMath'); ch.operation = 'MULTIPLY_ADD'
    L.new(vor.outputs['Distance'], ch.inputs[0]); ch.inputs[1].default_value = 0.9; L.new(add.outputs[0], ch.inputs[2])
    ch2 = N.new('ShaderNodeMath'); ch2.operation = 'MULTIPLY_ADD'
    L.new(fine.outputs['Fac'], ch2.inputs[0]); ch2.inputs[1].default_value = 0.5; L.new(ch.outputs[0], ch2.inputs[2])
    dry = N.new('ShaderNodeMath'); dry.operation = 'MULTIPLY'
    inv = N.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
    L.new(wet.outputs[0], inv.inputs[1]); L.new(inv.outputs[0], dry.inputs[0]); L.new(ch2.outputs[0], dry.inputs[1])
    L.new(dry.outputs[0], bm_.inputs['Height']); L.new(bm_.outputs[0], b.inputs['Normal'])
    ok.assign(fl, m)
    return fl


def haze(density=0.003):
    """Sea haze / drifting smoke: a homogeneous pale scattering volume (LOOK.md: half the contrast gone by 100 m)."""
    bx = ok.box('haze', (1500, 1500, 120), (0, 0, 59.9))
    m = bpy.data.materials.new('haze'); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); v = nt.nodes.new('ShaderNodeVolumeScatter')
    v.inputs['Color'].default_value = (0.82, 0.87, 0.93, 1); v.inputs['Density'].default_value = density
    v.inputs['Anisotropy'].default_value = 0.3
    nt.links.new(v.outputs[0], o.inputs['Volume'])
    ok.assign(bx, m)
    bx.visible_shadow = False
    return bx


def steel_mat():
    m = bpy.data.materials.get('hh_steel')
    if m:
        return m
    m = ok.principled('hh_steel', (0.04, 0.03, 0.024), 0.7)
    ok.noise_color(m, (0.018, 0.016, 0.015), (0.085, 0.042, 0.025), scale=7.0, rough_range=(0.5, 0.9), bump=0.3,
                   bump_scale=40)
    return m


HH_L = 2.25


def hedgehog(name, x, y, yaw_deg, coll=None, L=HH_L, w=0.15):
    """Czech hedgehog stand-in: three steel angle beams bolted at the centre, standing on three ends (about 1.3 m
    high).  Returns (object, [compass bearings of the three legs that reach the ground])."""
    bm = bmesh.new()
    R = Vector((1, 1, 1)).normalized().to_track_quat('Z', 'Y').to_matrix().inverted()
    zc = L / (2 * math.sqrt(3)) - 0.05
    legs = []
    for k, e in enumerate((Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))):
        d = (R @ e).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(d).normalized()
        for off, (sx, sz) in ((side * (w / 2), (0.014, w)), (up * (-w / 2), (w, 0.014))):   # an L of two plates
            g = bmesh.ops.create_cube(bm, size=1.0)
            M = Matrix.Translation(Vector((0, 0, zc)) + off * 0.0) @ \
                Matrix((list(side) + [0], list(d) + [0], list(up) + [0], [0, 0, 0, 1])).transposed() @ \
                Matrix.Translation((off.dot(side), 0, off.dot(up))) @ Matrix.Diagonal((sx, L, sz, 1))
            bmesh.ops.transform(bm, matrix=M, verts=g['verts'])
        lo = -d if d.z > 0 else d
        legs.append((math.degrees(math.atan2(lo.x, lo.y)) - yaw_deg) % 360.0)
    g = bmesh.ops.create_cube(bm, size=0.26)
    bmesh.ops.translate(bm, vec=(0, 0, zc), verts=g['verts'])
    ob = ok.mesh_from_bmesh(name, bm, coll)
    ob.location = (x, y, 0)
    ob.rotation_euler = (math.radians(4 * math.sin(x)), math.radians(3 * math.cos(y)), math.radians(yaw_deg))
    ok.assign(ob, steel_mat())
    return ob, legs


def shoot(tag, loc, tgt, lens, fstop=None, focus=None, frame=None, clip=None):
    cam = ok.camera('cam_' + tag, loc, tgt, lens=lens, fstop=fstop,
                    focus=(focus or (Vector(tgt) - Vector(loc)).length) if fstop else None)
    if clip:
        cam.data.clip_start = clip
    bpy.context.scene.camera = cam
    p = os.path.join(OUT, f'{tag}.png')
    ok.render_still(p, frame)
    log('rendered', p)
    return p


def setup(motion_blur=False, exposure=0.0):
    sc = ok.render_setup(res=RES, samples=SAMPLES, preview=True, motion_blur=motion_blur)
    sc.render.motion_blur_shutter = 0.25
    sc.view_settings.exposure = exposure
    try:
        sc.view_settings.look = 'None'                 # neutral render: the look is tools/grade.py
    except Exception:
        pass
    return sc


WETSTATE = dict(wet=0.9, wet_z=1.25, sand=0.6, dirt=0.4)

# =============================================================================================== poses / balance
if MODE in ('poses', 'kit'):
    ok.reset()
    setup()
    SLOPE = float(A.get('slope', 0))
    sky()
    if A.get('floor') == 'wet':
        wet_sand_floor()
    else:
        plain_floor(SLOPE)
    C = ok.collection('men')
    KIND = A.get('kind', 'us_116_rifleman')
    if MODE == 'poses':
        names = A.get('poses', ','.join(p for p in people.poses() if p != 'apose')).split(',')
        kinds = [KIND] * len(names)
    else:
        kinds = A.get('kinds', 'us_116_rifleman,us_16_rifleman,us_medic,us_engineer,us_radioman,us_bar_gunner').split(',')
        names = [A.get('pose', 'stand')] * len(kinds)
    PER = int(A.get('per', 5))
    GAP = float(A.get('gap', 2.4))
    D = float(A.get('dist', 15.0 if MODE == 'poses' else 9.0))
    LENS = float(A.get('lens', 50 if MODE == 'poses' else 60))
    tan = math.tan(math.radians(SLOPE))
    men = []
    for i, (nm, kd) in enumerate(zip(names, kinds)):
        row, col = divmod(i, PER)
        x = (col - (PER - 1) / 2) * GAP
        s = people.make_soldier(kd, int(A.get('seed', 3)) + i, lod=LOD, coll=C, loc=(x, 0, 0), pose=None)
        if SLOPE:      # the slope rises toward +Y; the men face along the row (+X) so the side view shows the fit
            people.place(s, nm, (x, 0.0), bearing=float(A.get('bearing', 90.0)), ground_z=lambda X, Y: Y * tan)
        else:
            people.place(s, nm, (x, 0.0), bearing=180.0)
        if A.get('wetlist'):          # material check: --wetlist 0,1,1 --sandlist 0,0,0.7 (one value per man)
            wl = [float(v) for v in A['wetlist'].split(',')]; sl = [float(v) for v in A.get('sandlist', '0').split(',')]
            people.set_state(s, wet=wl[i % len(wl)], wet_z=-100, sand=sl[i % len(sl)], dirt=0.4)
        else:
            people.set_state(s, **(WETSTATE if float(A.get('wet', 1)) else dict(wet=0, sand=0.2)))
        men.append((s, row, col, nm))
        log('built', nm, kd, people.balance(s, (lambda X, Y: Y * tan) if SLOPE else None)['margin'])
    rows = (len(names) + PER - 1) // PER
    for r in range(rows):
        for s, _r, _c, _n in men:
            for o in s['objects'] + [s['armature']]:
                o.hide_render = _r != r
        if SLOPE:
            shoot(f'{MODE}{r}_slope', (0.0, -D, 1.0), (0, 0, 0.7), LENS)
            continue
        for view, ang in (('front', 180.0), ('side', 90.0), ('back', 0.0)):
            if A.get('views') and view not in A['views']:
                continue
            for s, _r, col, nm in men:
                if _r == r:
                    people.place(s, nm, s['armature'].location[:2], bearing=ang)
            shoot(f'{MODE}{r}_{view}', (0.0, -D, 1.15), (0, 0, 0.8), LENS)
    log('done')

elif MODE == 'balance':
    ok.reset()
    C = ok.collection('men')
    names = A.get('poses', ','.join(p for p in people.poses() if p != 'apose')).split(',')
    tan = math.tan(math.radians(float(A.get('slope', 5))))
    gzs = lambda X, Y: Y * tan
    bad = 0
    for kd, sd in (('us_116_rifleman', 3), ('us_medic', 5), ('us_bar_gunner', 9)):
        s = people.make_soldier(kd, sd, lod=A.get('lod', 'crowd'), coll=C, pose=None)
        for nm in names:
            people.place(s, nm, (0, 0), bearing=180.0)
            b0 = people.balance(s)
            ms = []
            for brg in (0, 90, 180, 270):
                people.place(s, nm, (0, 0), bearing=brg, ground_z=gzs)
                b = people.balance(s, gzs)
                ms.append((b['margin'], b['low']))
            p = b0['parts']
            flag = ''
            dyn = nm in ('run_a', 'run_b', 'run_c', 'crouch_run', 'drag', 'float', 'wade', 'wade_high')
            if nm != 'float' and (b0['margin'] < (-0.3 if dyn else -0.02) or abs(b0['low']) > 0.01 or
                                  any(abs(l) > 0.02 for _m, l in ms)):
                flag = '  <-- CHECK'; bad += 1
            print(f"{kd[3:10]:8s}{nm:12s} flat margin {b0['margin']:+.2f} low {b0['low']:+.3f} n {b0['contacts']:4d} | "
                  f"slope margins {' '.join('%+.2f' % m for m, _l in ms)} low {' '.join('%+.3f' % l for _m, l in ms)} | "
                  f"head {p['Head']:.2f} hips {p['Hips']:.2f} hands {p['LeftHand']:.2f}/{p['RightHand']:.2f} "
                  f"knees {p['LeftLeg']:.2f}/{p['RightLeg']:.2f} feet {p['LeftFoot']:.2f}/{p['RightFoot']:.2f}{flag}",
                  flush=True)
    print('BALANCE flagged', bad)

# =============================================================================================== close look-dev
elif MODE == 'close':
    # four men 6-7 m from an 85 mm lens: side, back, front three-quarter and prone - the cloth / kit / material
    # check (references spr010, spr016).  --poses / --kinds / --bearings override; --wet 0 for dry men
    ok.reset()
    setup(exposure=float(A.get('exposure', -0.5)))
    sky(float(A.get('sky', 1.0)))
    wet_sand_floor()
    C = ok.collection('men')
    names = A.get('poses', 'kneel_low,crouch,sit_hunched,prone_hug').split(',')
    kds = A.get('kinds', 'us_116_rifleman,us_16_rifleman,us_116_rifleman,us_medic').split(',')
    brs = [float(v) for v in A.get('bearings', '90,0,215,70').split(',')]
    GAP = float(A.get('gap', 1.25))
    for i, nm in enumerate(names):
        x = (i - (len(names) - 1) / 2) * GAP
        s = people.make_soldier(kds[i % len(kds)], int(A.get('seed', 3)) + i, lod=LOD, coll=C, pose=None)
        people.place(s, nm, (x, 0.35 * (i % 2)), bearing=brs[i % len(brs)])
        people.set_state(s, **(dict(wet=0.92, wet_z=1.25, sand=0.7, dirt=0.5) if float(A.get('wet', 1)) else
                               dict(wet=0, sand=0.3, dirt=0.4)))
        log('built', nm, people.tri_count(s))
    D = float(A.get('dist', 6.5))
    shoot('close', vec(A.get('cam', f'0.6,{-D},0.8')), vec(A.get('tgt', '0,0,0.62')), float(A.get('lens', 85)),
          fstop=float(A.get('fstop', 5.6)))

# =============================================================================================== the staged beach
elif MODE == 'stage':
    import battle
    ok.reset()
    setup()
    sky(float(A.get('sky', 1.0)))
    wet_sand_floor()
    if float(A.get('haze', 0.003)) > 0:
        haze(float(A.get('haze', 0.003)))
    CM = ok.collection('men'); CO = ok.collection('obstacles')
    ENEMY = 0.0                                   # the bluff is to the north (+Y); the sea to the south
    rr = random.Random(int(A.get('seed', 11)))
    gz = lambda X, Y: 0.0
    # obstacles: a staggered band of hedgehogs (two rows about 12 m apart, 7-9 m pitch - defences.md: hedgehogs in
    # the inner band at 5-10 m spacing), so they overlap in depth from a low camera
    hh = []
    for row, y0 in enumerate((0.0, 12.5, -11.0, 24.0)):
        xs = -60.0 + rr.uniform(0, 4)
        while xs < 60:
            hh.append((xs, y0 + rr.uniform(-2.2, 2.2)))
            xs += rr.uniform(6.5, 10.5)
    hh.sort(key=lambda p: p[0] ** 2 + p[1] ** 2)
    hh[0] = (0.0, 0.0)
    keep = []
    legs0 = None
    for i, (hx, hy) in enumerate(hh):
        ob, legs = hedgehog(f'hh_{i}', hx, hy, rr.uniform(0, 360) if i else 25.0, CO)
        if i == 0:
            legs0 = legs
        keep.append((hx, hy, 0.6))
    log('hedgehogs', len(hh))
    # THE knot: 7 men behind the hedgehog at the origin, mid LOD
    N = int(A.get('n', 7))
    men = battle.knot(0.0, 0.0, n=N, enemy=ENEMY, ground_z=gz, obstacle=dict(r=0.5, legs=legs0), casualty=True,
                      lod=A.get('lod', 'mid'), seed=int(A.get('kseed', 4)), coll=CM, name='knotA',
                      state=dict(wet_z=1.25), keep_out=keep[1:])
    for s in men:
        log('  ', s['knot']['role'], s['kind'], '%.1f %.1f' % (s['knot']['x'], s['knot']['y']),
            'margin', people.balance(s)['margin'])
    allmen = list(men)
    # more knots behind the neighbouring hedgehogs (crowd LOD), a drag pair, casualties, men caught mid-stride
    far_lod = A.get('far_lod', 'crowd')
    for i, (hx, hy) in enumerate(hh[1:14]):
        if rr.random() < 0.72:
            allmen += battle.knot(hx, hy, n=rr.choice((3, 4, 5, 6)), enemy=ENEMY, ground_z=gz, obstacle='hedgehog',
                                  casualty=rr.random() < 0.4, lod=far_lod, seed=20 + i, coll=CM, name=f'knot{i}',
                                  state=dict(wet_z=1.25), keep_out=keep)
    a, b = battle.drag_pair(-6.5, -4.0, travel=ENEMY + 20, ground_z=gz, lod=far_lod, seed=3, coll=CM,
                            state=dict(wet_z=1.25))
    allmen += [a, b]
    k = 0
    for i in range(int(A.get('loose', 22))):
        x, y = rr.uniform(-45, 45), rr.uniform(-22, 30)
        if any((x - X) ** 2 + (y - Y) ** 2 < 3.2 ** 2 for X, Y, _r in keep) or x * x + y * y < 49:
            continue
        u = rr.random()
        pose = 'dead' if u < 0.2 else 'dead_back' if u < 0.36 else 'prone_hug' if u < 0.5 else 'run_a' if u < 0.6 else \
            'run_b' if u < 0.7 else 'run_c' if u < 0.78 else 'crouch_run' if u < 0.84 else 'prone' if u < 0.92 else 'wounded'
        s = people.make_soldier(rr.choice(['us_116_rifleman'] * 5 + ['us_engineer', 'us_bar_gunner']),
                                rr.randrange(1 << 16), lod=far_lod, coll=CM, pose=None, name=f'loose_{k}')
        brg = rr.uniform(0, 360) if pose.startswith('dead') else ENEMY + rr.gauss(0, 18)
        people.place(s, pose, (x, y), bearing=brg, ground_z=gz)
        people.set_state(s, wet=rr.uniform(0.8, 1), wet_z=1.25, sand=rr.uniform(0.5, 0.9),
                         blood=0.4 if pose.startswith('dead') else 0.0)
        allmen.append(s); k += 1
    # clutter: dropped packs, helmets and ammunition boxes on the sand (LOOK.md 6)
    cm = ok.principled('clutter', (0.11, 0.10, 0.065), 0.6)
    for i in range(46):
        x, y = rr.uniform(-40, 40), rr.uniform(-20, 28)
        u = rr.random()
        if u < 0.5:
            o = ok.box(f'cl_{i}', (rr.uniform(0.25, 0.4), rr.uniform(0.15, 0.3), rr.uniform(0.1, 0.2)),
                       (x, y, 0.07), rot=(rr.uniform(-.2, .2), rr.uniform(-.2, .2), rr.uniform(0, 6)), coll=CO, bevel=0.03)
        else:
            o = ok.sphere(f'cl_{i}', 0.13, (x, y, 0.05), coll=CO, seg=12, rings=6, scale=(1.15, 1.0, 0.7))
        ok.assign(o, cm)
    log('men', len(allmen))
    blend = A.get('save', os.path.join(OUT, 'stage.blend'))
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    log('saved', blend)

elif MODE == 'view':
    bpy.ops.wm.open_mainfile(filepath=A['load'])
    sc = setup(exposure=float(A.get('exposure', -0.5)))
    V = A.get('view', 'knot12')
    # the knot is at the origin, the enemy to the north; the lee (where the men are) is to the south
    az = math.radians(float(A.get('az', {'knot12': 118.0, 'knot40': 128.0, 'far': 12.0}.get(V, 120.0))))
    dist = float(A.get('dist', {'knot12': 12.0, 'knot40': 40.0, 'far': 150.0}.get(V, 12.0)))
    h = float(A.get('h', {'far': 22.0}.get(V, 0.8)))
    lens = float(A.get('lens', {'far': 200.0}.get(V, 85.0)))
    tgt = vec(A['tgt']) if A.get('tgt') else (0.0, -1.3, 0.55 if V != 'far' else 0.3)
    loc = vec(A['cam']) if A.get('cam') else (tgt[0] + math.sin(az) * dist, tgt[1] + math.cos(az) * dist, h)
    fst = float(A.get('fstop', {'knot12': 2.8, 'knot40': 2.8, 'far': 5.6}.get(V, 2.8)))
    if A.get('haze') and bpy.data.materials.get('haze'):
        for n in bpy.data.materials['haze'].node_tree.nodes:
            if n.type == 'VOLUME_SCATTER':
                n.inputs['Density'].default_value = float(A['haze'])
    if A.get('hide'):
        for c in bpy.data.collections:
            if any(c.name.startswith(p) for p in A['hide'].split(',')):
                c.hide_render = True
    if A.get('fg', '1') == '1' and V != 'far':
        # a soft dark foreground element within 2 m of the lens (LOOK.md rule 2): a hedgehog beam
        d = (Vector(tgt) - Vector(loc)).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        p = Vector(loc) + d * 2.3 + side * float(A.get('fg_side', -0.62)) - Vector((0, 0, 0.78))
        yaw = math.degrees(math.atan2(d.x, d.y))
        ob, _l = hedgehog('hh_fg', p.x, p.y, float(A.get('fg_yaw', 70.0)) - yaw)
    shoot(V, loc, tgt, lens, fstop=fst, clip=0.05)

# =============================================================================================== the file of backs
elif MODE == 'file':
    ok.reset()
    setup(exposure=float(A.get('exposure', -0.5)))
    sky(float(A.get('sky', 1.0)))
    wet_sand_floor()
    haze(float(A.get('haze', 0.003)))
    C = ok.collection('men')
    rr = random.Random(5)
    spots = [(-0.55, 0.0, 'stand_hunched'), (0.5, 0.25, 'crouch'), (-0.2, 1.15, 'stand_hunched'), (0.85, 1.4, 'kneel_low'),
             (-0.95, 1.5, 'crouch'), (0.2, 2.5, 'crouch'), (-0.75, 2.9, 'stand_hunched'), (1.1, 2.9, 'crouch'),
             (0.0, 3.9, 'crouch_run'), (-1.2, 4.3, 'crouch')]
    kinds = ['us_116_rifleman', 'us_116_rifleman', 'us_bar_gunner', 'us_116_rifleman', 'us_engineer', 'us_medic',
             'us_16_rifleman', 'us_116_rifleman', 'us_officer', 'us_16_rifleman']
    for i, ((x, y, ps), kd) in enumerate(zip(spots, kinds)):
        s = people.make_soldier(kd, 40 + i, lod='hero' if i < 3 and LOD == 'hero' else ('mid' if i < 7 else 'crowd'),
                                coll=C, pose=None)
        people.place(s, ps, (x, y), bearing=rr.gauss(0, 8))
        people.set_state(s, wet=rr.uniform(0.75, 1.0), wet_z=1.2, sand=rr.uniform(0.3, 0.7), dirt=0.4)
        log('built', kd, ps)
    for i, (hx, hy) in enumerate(((-7, 14), (3, 19), (11, 13), (-15, 24), (22, 27), (-3, 31), (8, 38), (-24, 40))):
        hedgehog(f'hh_{i}', hx, hy, 40.0 * i)
    shoot('file', vec(A.get('cam', '-0.1,-1.55,1.42')), vec(A.get('tgt', '0.1,3.0,1.05')), float(A.get('lens', 40)),
          fstop=float(A.get('fstop', 4.0)), focus=float(A.get('focus', 2.0)))

# =============================================================================================== the runners' clip
elif MODE == 'clip':
    import battle, motion
    ok.reset()
    sc = setup(motion_blur=A.get('blur', '1') == '1')
    sky(1.0); wet_sand_floor(); haze(0.003)
    CM = ok.collection('men'); CO = ok.collection('obstacles')
    f0, f1 = (int(v) for v in A.get('frames', '1-24').split('-'))
    sc.frame_start, sc.frame_end = f0, f1
    gz = lambda X, Y: 0.0
    ob, legs = hedgehog('hh_0', 0.0, 0.0, 25.0, CO)
    hedgehog('hh_1', 9.0, 11.0, 80.0, CO); hedgehog('hh_2', -11.0, 13.0, 140.0, CO)
    men = battle.knot(0.0, 0.0, n=5, enemy=0.0, ground_z=gz, obstacle=dict(r=0.5, legs=legs), casualty=False,
                      lod='mid', seed=4, coll=CM, state=dict(wet_z=1.25))
    battle.breathe(men, f0, f1, seed=1, flinch=[f0 + 9])
    cam_loc = vec(A.get('cam', '24,-8,1.0'))
    cam = ok.camera('cam_clip', cam_loc, vec(A.get('tgt', '-2,-6.5,0.9')), lens=float(A.get('lens', 105)),
                    fstop=4.0, focus=26.0)
    sc.camera = cam
    PRE = int(A.get('pre', 40))
    groups = [
        dict(count=int(A.get('runners', 7)), seed=3, kinds={'us_116_rifleman': 0.8, 'us_bar_gunner': 0.1, 'us_engineer': 0.1},
             path=[(-5.0, -13.5), (1.0, 40.0)], start=f0 - PRE, start_spread=30, lateral=7.0,
             seq=[dict(act='auto', until_s=400.0)], fatigue=0.25, stagger=0.5, speed_spread=0.12,
             run=dict(run_loaded=0.35, sprint_crouched=0.65),
             fall=dict(prob=float(A.get('fall', 0.4)), frames=(f0 + 1, f1 - 10))),
        dict(count=2, seed=8, kinds='us_116_rifleman', path=[(5.0, -8.5), (6.0, 30.0)], start=f0 - PRE,
             start_spread=10, lateral=2.0, seq=[dict(act='crawl_forward', until_s=400.0)]),
    ]
    res = motion.crowd(dict(name='clip', groups=groups), coll=CM, ground_z=gz, water_z=-50.0, camera=cam,
                       frames=(f0, f1), preroll=PRE, max_lod=(0, 12) if LOD != 'crowd' else (0, 0), state=False)
    log('crowd', res.get('stats'))
    for s in res['soldiers']:
        people.set_state(s, wet=0.9, wet_z=1.25, sand=0.6)
    if A.get('save'):
        bpy.ops.wm.save_as_mainfile(filepath=A['save'])
    step = int(A.get('step', 1))
    for f in ([] if A.get('norender') else range(f0, f1 + 1, step)):
        sc.frame_set(f)
        sc.render.filepath = os.path.join(OUT, f'clip_{f:04d}.png')
        bpy.ops.render.render(write_still=True)
        log('frame', f)
    log('done')

# =============================================================================================== motion audit
if MODE == 'audit':
    # numbers for the animated men of a saved clip (--mode clip --save X.blend --norender 1, then
    # --mode audit --load X.blend [--frames 1-24] [--prefix clip_]): per man and frame the root (hips) speed, the
    # toes' height and the slide of a toe that is down.  FAILS (exit code 1 unless --soft 1) on
    #   root speed change over 40 % between consecutive frames (while moving faster than 1 m/s),
    #   a toe more than 1 cm under the sand,
    #   a toe on the ground (below 7 cm, moving vertically under 0.3 m/s) sliding faster than 0.3 m/s while the
    #     other foot is not lower (steady gait) - reported apart for men inside a hit / fall,
    #   hips rising more than 8 cm in one frame,
    #   an upright man (hips above 0.75 m) whose hips move under 5 mm per frame for 5 frames or more (a freeze).
    import numpy as np
    bpy.ops.wm.open_mainfile(filepath=A['load'])
    sc = bpy.context.scene
    f0, f1 = (int(v) for v in A.get('frames', '%d-%d' % (sc.frame_start, sc.frame_end)).split('-'))
    PRE = A.get('prefix', 'clip_')
    arms = sorted([o for o in bpy.data.objects if o.type == 'ARMATURE' and o.name.startswith(PRE)], key=lambda o: o.name)
    P_ = 'mixamorig:'
    rows = {a.name: [] for a in arms}
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        for a in arms:
            ae = a.evaluated_get(dg); pbn = ae.pose.bones
            g = lambda k: np.array(ae.matrix_world @ pbn[P_ + k].head)
            rows[a.name].append((g('Hips'), g('Head'), g('LeftToeBase'), g('RightToeBase')))

    def acts(a):
        out = []
        for tr in a.animation_data.nla_tracks:
            if tr.name.startswith('zz_'):
                continue
            for st in tr.strips:
                out.append((int(st.frame_start), tr.name[3:] if tr.name[:2].isdigit() or True else tr.name))
        return sorted(out)
    fails = []
    for a in arms:
        R = rows[a.name]
        H = np.array([r[0] for r in R]); LT = np.array([r[2] for r in R]); RT = np.array([r[3] for r in R])
        dH = np.linalg.norm(np.diff(H[:, :2], axis=0), axis=1)
        strips = acts(a)
        hitf = min([f for f, n in strips if 'hit_' in n] or [10 ** 9])
        tag = ' '.join('%s@%d' % (n, f) for f, n in strips if f <= f1)[:90]
        msgs = []
        for i in range(1, len(dH)):
            f = f0 + i + 1
            v0, v1 = dH[i - 1] * 24, dH[i] * 24
            if max(v0, v1) > 1.0 and abs(v1 - v0) > 0.4 * max(v0, v1):
                msgs.append('f%d root speed %.2f -> %.2f m/s' % (f, v0, v1))
            if H[i + 1, 2] - H[i, 2] > 0.08:
                msgs.append('f%d hips jump +%.0f cm' % (f, (H[i + 1, 2] - H[i, 2]) * 100))
        for nm, T, O in (('L', LT, RT), ('R', RT, LT)):
            if T[:, 2].min() < -0.01 - 0.0:
                msgs.append('%s toe %.1f cm under at f%d' % (nm, T[:, 2].min() * 100, f0 + int(T[:, 2].argmin())))
            v = np.linalg.norm(np.diff(T[:, :2], axis=0), axis=1) * 24
            vz = np.abs(np.diff(T[:, 2])) * 24
            for i in range(len(v)):
                f = f0 + i + 1
                # planted = low and vertically still on this frame AND its neighbours (heel strike / toe-off excluded)
                lo_, hi_ = max(0, i - 1), min(len(T) - 1, i + 3)
                down = T[lo_:hi_ + 1, 2].max() < 0.065 and vz[max(0, i - 1):i + 2].max() < 0.2 and \
                    T[i + 1, 2] <= O[i + 1, 2] + 0.005
                lying = H[i + 1, 2] < 0.45
                if down and not lying and v[i] > 0.3:
                    msgs.append('f%d %s toe slides %.2f m/s%s' % (f, nm, v[i], ' (in hit)' if f >= hitf else ''))
        run = 0
        for i in range(len(dH)):
            d3 = np.linalg.norm(H[i + 1] - H[i])
            if H[i + 1, 2] > 0.75 and d3 < 0.005 and f0 + i + 1 >= hitf:
                run += 1
                if run == 5:
                    msgs.append('frozen upright from f%d' % (f0 + i + 1 - 4))
            else:
                run = 0
        lean = [math.degrees(math.atan2(np.linalg.norm((r[1] - r[0])[:2]), (r[1] - r[0])[2])) for r in R]
        print('%-12s %-60s v %.1f m/s  lean %2.0f-%2.0f  %s' % (a.name[:12], tag, np.median(dH) * 24, min(lean), max(lean),
                                                             'OK' if not msgs else ''))
        for m_ in msgs[:12]:
            print('      ', m_)
        if A.get('dump') and a.name.startswith(A['dump']):
            for i, r in enumerate(R):
                print('   f%02d hips %.2f %.2f %.3f  L %.2f %.2f %.3f  R %.2f %.2f %.3f' % ((f0 + i,) + tuple(r[0]) + tuple(r[2]) + tuple(r[3])))
        fails += [(a.name, m_) for m_ in msgs]
    print('AUDIT men %d fails %d' % (len(arms), len(fails)))
    if fails and not A.get('soft'):
        sys.exit(1)

# =============================================================================================== the real beach
if MODE == 'beach':
    # History: Dog Green in front of the Vierville draw, 07:30 BDST.  A/116 landed here at 06:36 and was cut down
    # on the flat; by 07:30 survivors, B/116 and engineers were bunched behind the obstacles with the tide rising
    # behind them (research/assault.md).  Every position and pose is invented (battle.stage_flat, seeded).
    import battle, world, world_props, look, dressing
    ok.reset()
    sc = setup()
    sc.cycles.adaptive_threshold = 0.03
    T = A.get('t', '07:30')
    S0 = float(A.get('s', -1780.0))
    DENS = [(S0 - 140.0, S0 + 260.0, float(A.get('dense', 1)))]
    world_props.set_density(DENS)
    B = battle.Beach(T, seed=int(A.get('seed', 2)), coll_prefix='men')
    WL = world.waterline_distance(T)
    # the camera anchor: 0.8 m above the sand between the two hedgehog rows, looking along them toward the east
    cx, cy = world.shore_xy(S0 - 4.0, 112.0)
    ax, ay = world.shore_xy(S0 + 60.0, 136.0)
    men = B.stage_flat(S0 - 6.0, S0 + 70.0, 108.0, 152.0, knots=int(A.get('knots', 6)), loose=int(A.get('loose', 18)),
                       cam=(float(cx), float(cy)), aim=(float(ax), float(ay)), near=float(A.get('near', 26.0)),
                       seed=int(A.get('kseed', 1)))
    sc['men_cam'] = [float(cx), float(cy)]
    kn = [m for m in men if m.get('knot')]
    log('men', len(men), 'in knots', len(kn))
    # the knot nearest the camera anchor is THE knot of the test frames
    k0 = min(kn, key=lambda m: math.hypot(m['knot']['x'] - cx, m['knot']['y'] - cy))
    name0 = k0['armature'].name.rsplit('_', 1)[0]
    grp = [m for m in kn if m['armature'].name.rsplit('_', 1)[0] == name0]
    kx = sum(m['knot']['x'] for m in grp) / len(grp); ky = sum(m['knot']['y'] for m in grp) / len(grp)
    sc['men_knot'] = [kx, ky, float(world.ground_z(kx, ky))]
    sc['men_enemy'] = float(B.landward(float(world.shore_sd(kx, ky)[0])))
    sc['men_t'] = T
    battle.breathe(kn, 1, 24, seed=1)
    fx_, fy_ = world.shore_xy(S0 + 20.0, 125.0)
    W = world.build(focus=(float(fx_), float(fy_)), t=T, lod='preview', parts=('terrain', 'sea', 'sky', 'obstacles'),
                    frames=(1, 24), radius=dict(obstacles=420.0, shingle=14.0, vegetation=60.0),
                    air=dict(visibility_km=float(A.get('vis', 2.0)), smoke=float(A.get('smoke', 0.35))),
                    obstacle_density=DENS, trample=float(A.get('trample', 0.8)), pools=float(A.get('pools', 1.0)))
    log('world built')
    n = dressing.scatter(S0 - 80.0, S0 + 150.0, t=T, amount=float(A.get('clutter', 1.5)))
    log('clutter', n)
    look.setup(sc, preset='neutral', haze_mode='volume')
    world.set_time(T)
    cam = ok.camera('cam_men', (float(cx), float(cy), float(world.ground_z(cx, cy)) + 0.8), (kx, ky, sc['men_knot'][2] + 0.5),
                    lens=85.0)
    cam.data.clip_start = 0.05; cam.data.clip_end = 60000
    sc.camera = cam
    blend = A.get('save', os.path.join(OUT, 'beach.blend'))
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    log('saved', blend)

elif MODE == 'bview':
    bpy.ops.wm.open_mainfile(filepath=A['load'])
    import world
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = RES
    sc.cycles.samples = SAMPLES
    if A.get('exposure'):
        sc.view_settings.exposure = float(A['exposure'])
    V = A.get('view', 'knot12')
    kx, ky, kz = sc['men_knot']
    enemy = sc['men_enemy']
    if V == 'far':
        # from the bluff side: 150 m landward of the knot (a little to one side), 22 m above the flat
        az = math.radians(float(A.get('az', enemy + 8.0)))
        dist = float(A.get('dist', 150.0)); h = float(A.get('h', 22.0)); lens = float(A.get('lens', 200.0))
        tgt = (kx, ky, kz + 0.3)
        loc = (kx + math.sin(az) * dist, ky + math.cos(az) * dist, kz + h)
        fst = float(A.get('fstop', 8.0))
    else:
        # from the sea side of the lee, a little off the cover's axis so the knot shows in depth
        # (bearing from the knot to the camera: up the beach to the west and a little seaward, so the lens looks
        # ALONG the obstacle rows and the other knots stack up in depth behind this one - LOOK.md rule 6)
        az0 = enemy + 108.0
        if 'men_cam' in sc:                         # the anchor the scene was staged for (stage_flat cam=)
            az0 = math.degrees(math.atan2(sc['men_cam'][0] - kx, sc['men_cam'][1] - ky))
        az = math.radians(float(A.get('az', az0)))
        dist = float(A.get('dist', 12.0 if V == 'knot12' else 40.0)); h = float(A.get('h', 0.8))
        lens = float(A.get('lens', 85.0))
        tgt = (kx, ky, kz + (0.55 if V == 'knot12' else 2.4))     # at 40 m: the men in the lower third, sky above
        lx_, ly_ = kx + math.sin(az) * dist, ky + math.cos(az) * dist
        loc = (lx_, ly_, float(world.ground_z(lx_, ly_)) + h)
        fst = float(A.get('fstop', 4.0))
    if A.get('tgt'):
        tgt = vec(A['tgt'])
    if A.get('cam'):
        loc = vec(A['cam'])
    if A.get('fg', '1') == '1' and V != 'far':
        d = (Vector(tgt) - Vector(loc)).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        p = Vector(loc) + d * 2.3 + side * float(A.get('fg_side', -0.95))
        yaw = math.degrees(math.atan2(d.x, d.y))
        ob, _l = hedgehog('hh_fg', p.x, p.y, float(A.get('fg_yaw', 70.0)) - yaw)
        ob.location.z = float(world.ground_z(p.x, p.y)) - 0.0
    cam = ok.camera('cam_' + V, loc, tgt, lens=lens, fstop=fst, focus=(Vector(tgt) - Vector(loc)).length)
    cam.data.clip_start = 0.05; cam.data.clip_end = 60000
    sc.camera = cam
    p = os.path.join(OUT, f'{V}.png')
    ok.render_still(p, 1)
    log('rendered', p, 'cam', [round(v, 1) for v in loc], 'tgt', [round(v, 1) for v in tgt])
