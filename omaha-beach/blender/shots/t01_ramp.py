"""Test shot t01: inside an LCVP off Dog Green, about 06:36, as the ramp drops into MG42 fire.

  Blender -b --factory-startup -P omaha-beach/blender/shots/t01_ramp.py -- --out /tmp/omaha/out [--quality preview|final]
           [--frames 1,30,60] [--res 1920x1080] [--samples N] [--save scene.blend] [--anim]

Brief
  Subject: thirty men of a boat team packed in the well of a Higgins boat; the ramp falls and the beach, the obstacles and
           the bluff appear, with machine-gun fire already splashing the water at the ramp.
  Style:   photoreal, documentary realism; desaturated.
  Light:   06:36 British Double Summer Time, overcast, the sun about 6 degrees up in the east-north-east behind cloud;
           smoke from the bombardment's grass fires drifting along the bluff.
  Camera:  28 mm at eye height from the back of the boat, over the helmets; handheld.
  Accent:  the orange of tracer and muzzle flash against grey-green sea and olive drab.

Scene frame: +Y inland (south), +X east along the beach, z = 0 the sea surface at this moment.
Interim stand-ins (to be replaced in the build): soldiers are procedural figures, the bluff is a procedural profile (not
the IGN elevation model yet), the strongpoint is a placeholder.
"""
import bpy, bmesh, math, os, sys, random, time
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import ok

A = ok.args()
OUT = A.get('out', '/tmp/omaha/out')
os.makedirs(OUT, exist_ok=True)
Q = A.get('quality', 'preview')
PREVIEW = Q != 'final'
RES = tuple(int(v) for v in A.get('res', '960x540' if PREVIEW else '1920x1080').split('x'))
SAMPLES = int(A.get('samples', 48 if PREVIEW else 512))
rnd = random.Random(1944)

ok.reset()
sc = bpy.context.scene
FPS = 24
F0, F1 = 1, 96
C_ENV = ok.collection('environment')
C_BOAT = ok.collection('lcvp')
C_MEN = ok.collection('boat_team')
C_OBS = ok.collection('obstacles')
C_FX = ok.collection('fx')

# ======================================================================= the beach and the bluff
SHORE_Y = -260.0             # waterline at this moment (rising tide)
SLOPE = 1 / 70.0             # tidal flat


def ground_z(x, y):
    """Height of the beach / bluff (m above the current sea surface) - procedural profile for the test."""
    z = (y - SHORE_Y) * SLOPE                                        # tidal flat
    z += 0.35 * math.sin(x * 0.021 + y * 0.003) * max(0.0, min(1.0, (y - SHORE_Y + 120) / 120))   # runnels and bars
    if y > -8:                                                       # shingle bank at the top of the beach
        t = min(1.0, (y + 8) / 8)
        z += 1.4 * (t * t * (3 - 2 * t))
    if y > 8:                                                        # road and the flat behind it
        z = max(z, (8 - SHORE_Y) * SLOPE + 1.4) + (y - 8) * 0.01
    if y > 70:                                                       # the bluff: ~40 m over 150 m, draws cut into it
        t = min(1.0, (y - 70) / 150)
        draw = math.exp(-((x - 140) / 70) ** 2)                      # a draw to the east of the shot
        z += 40.0 * (t * t * (3 - 2 * t)) * (1 - 0.75 * draw) + 3.0 * math.sin(x * 0.05) * t
    return z


def build_ground():
    nx, ny = 260, 260
    x0, x1, y0, y1 = -700.0, 700.0, -420.0, 420.0
    bm = bmesh.new()
    vs = []
    for j in range(ny + 1):
        # denser rows near the beach
        u = j / ny
        y = y0 + (y1 - y0) * (u ** 1.15)
        row = []
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            row.append(bm.verts.new((x, y, ground_z(x, y))))
        vs.append(row)
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
    ob = ok.mesh_from_bmesh('ground', bm, C_ENV, smooth=True)
    sub = ob.modifiers.new('Sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
    tex = bpy.data.textures.new('ground_disp', 'CLOUDS'); tex.noise_scale = 6.0
    d = ob.modifiers.new('Disp', 'DISPLACE'); d.texture = tex; d.strength = 0.25; d.mid_level = 0.5
    ob.data.materials.append(ground_material())
    return ob


def ground_material():
    """Wet sand -> dry sand -> shingle -> grass / scrub on the bluff, chosen by height and position."""
    mat = bpy.data.materials.new('ground')
    nd, ln = ok.nodes(mat)
    b = ok._bsdf(mat)
    tc = nd.new('ShaderNodeTexCoord')
    sep = nd.new('ShaderNodeSeparateXYZ'); ln.new(tc.outputs['Object'], sep.inputs[0])
    nz = nd.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.35; nz.inputs['Detail'].default_value = 10
    ln.new(tc.outputs['Object'], nz.inputs['Vector'])
    nzf = nd.new('ShaderNodeTexNoise'); nzf.inputs['Scale'].default_value = 9.0; nzf.inputs['Detail'].default_value = 8
    ln.new(tc.outputs['Object'], nzf.inputs['Vector'])

    def ramp(stops):
        r = nd.new('ShaderNodeValToRGB')
        e = r.color_ramp.elements
        e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1)
        e[1].position, e[1].color = stops[1][0], (*stops[1][1], 1)
        for p, c in stops[2:]:
            el = e.new(p); el.color = (*c, 1)
        return r
    # colour by height z (0..45 m) mapped to 0..1 over 0..12 m for the beach part
    zmap = nd.new('ShaderNodeMapRange')
    zmap.inputs['From Min'].default_value = -0.5; zmap.inputs['From Max'].default_value = 12.0
    ln.new(sep.outputs['Z'], zmap.inputs['Value'])
    add = nd.new('ShaderNodeMath'); add.operation = 'ADD'
    sc_n = nd.new('ShaderNodeMath'); sc_n.operation = 'MULTIPLY'; sc_n.inputs[1].default_value = 0.06
    ln.new(nz.outputs['Fac'], sc_n.inputs[0])
    ln.new(zmap.outputs['Result'], add.inputs[0]); ln.new(sc_n.outputs[0], add.inputs[1])
    col = ramp([(0.0, (0.105, 0.095, 0.075)),                    # wet sand at the water
                (0.16, (0.20, 0.18, 0.14)),                       # damp
                (0.30, (0.42, 0.38, 0.30)),                       # dry sand
                (0.36, (0.30, 0.29, 0.27)),                       # shingle
                (0.42, (0.33, 0.31, 0.26)),                       # road / track
                (0.50, (0.20, 0.22, 0.12)),                       # grass behind
                (1.0, (0.16, 0.17, 0.10))])                       # bluff scrub and bracken
    ln.new(add.outputs[0], col.inputs[0])
    mixc = nd.new('ShaderNodeMix'); mixc.data_type = 'RGBA'; mixc.blend_type = 'MULTIPLY'
    mixc.inputs['Factor'].default_value = 0.35
    ln.new(col.outputs['Color'], mixc.inputs['A']); ln.new(nzf.outputs['Color'], mixc.inputs['B'])
    ln.new(mixc.outputs['Result'], ok.sock(b, 'Base Color'))
    rough = ramp([(0.0, (0.12, 0.12, 0.12)), (0.2, (0.55, 0.55, 0.55)), (0.3, (0.92, 0.92, 0.92)), (1.0, (0.95, 0.95, 0.95))])
    ln.new(zmap.outputs['Result'], rough.inputs[0])
    ln.new(rough.outputs['Color'], ok.sock(b, 'Roughness'))
    bp = nd.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35
    ln.new(nzf.outputs['Fac'], bp.inputs['Height']); ln.new(bp.outputs['Normal'], ok.sock(b, 'Normal'))
    return mat


# ======================================================================= the sea
def sea_material():
    mat = bpy.data.materials.new('sea')
    nd, ln = ok.nodes(mat)
    b = ok._bsdf(mat)
    ok.sock(b, 'Base Color').default_value = (0.025, 0.05, 0.048, 1)
    ok.sock(b, 'Roughness').default_value = 0.06
    ok.sock(b, 'IOR').default_value = 1.333
    ok.sock(b, 'Specular IOR Level').default_value = 0.6 if 'Specular IOR Level' in b.inputs else 0.5
    # foam from the ocean modifier's foam layer
    at = nd.new('ShaderNodeAttribute'); at.attribute_name = 'foam'
    mr = nd.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.1; mr.inputs['From Max'].default_value = 0.9
    ln.new(at.outputs['Fac'], mr.inputs['Value'])
    foam = nd.new('ShaderNodeBsdfPrincipled')
    ok.sock(foam, 'Base Color').default_value = (0.62, 0.64, 0.62, 1)
    ok.sock(foam, 'Roughness').default_value = 0.7
    mix = nd.new('ShaderNodeMixShader')
    out = [n for n in nd if n.type == 'OUTPUT_MATERIAL'][0]
    ln.new(mr.outputs['Result'], mix.inputs[0])
    ln.new(b.outputs[0], mix.inputs[1]); ln.new(foam.outputs[0], mix.inputs[2])
    ln.new(mix.outputs[0], out.inputs['Surface'])
    return mat


def build_sea():
    bpy.ops.mesh.primitive_plane_add(size=2)
    ob = bpy.context.active_object; ob.name = 'sea'; ok.link(ob, C_ENV)
    m = ob.modifiers.new('Ocean', 'OCEAN')
    m.geometry_mode = 'GENERATE'
    m.resolution = 18 if PREVIEW else 28
    m.spatial_size = 160
    m.size = 1.0
    m.repeat_x = 6; m.repeat_y = 5
    m.wave_scale = 0.55
    m.choppiness = 1.15
    m.wind_velocity = 9.0
    m.wave_direction = math.radians(-60)
    m.wave_alignment = 0.35
    m.damping = 0.3
    m.random_seed = 6
    m.use_normals = True
    m.use_foam = True
    m.foam_layer_name = 'foam'
    m.foam_coverage = 0.25
    try:
        m.spectrum = 'JONSWAP'
    except Exception:
        pass
    ob.location = (-480, -260 - 400 - 18, 0.0)   # tiles from x -480 .. 480, y ~ -678 .. 122; the beach hides the part over land
    m.time = 0.0
    ob.keyframe_insert(data_path='modifiers["Ocean"].time', frame=F0)
    m.time = (F1 - F0) / FPS
    ob.keyframe_insert(data_path='modifiers["Ocean"].time', frame=F1)
    for fc in ok.fcurves(ob):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
        fc.extrapolation = 'LINEAR'
    ob.data.materials.append(sea_material())
    # far sea to the horizon
    bpy.ops.mesh.primitive_plane_add(size=40000, location=(0, -10000, -0.05))
    far = bpy.context.active_object; far.name = 'sea_far'; ok.link(far, C_ENV)
    far.data.materials.append(bpy.data.materials['sea'])
    return ob


# ======================================================================= LCVP
GREY = ok.principled('navy_grey', (0.25, 0.27, 0.29), rough=0.55)
ok.noise_color(GREY, (0.20, 0.22, 0.24), (0.33, 0.35, 0.36), scale=3.0, rough_range=(0.45, 0.8), bump=0.08)
STEEL = ok.principled('ramp_steel', (0.22, 0.23, 0.24), rough=0.5, metal=0.4)
ok.noise_color(STEEL, (0.17, 0.17, 0.17), (0.30, 0.27, 0.23), scale=2.5, rough_range=(0.35, 0.8), bump=0.12)
WETFLOOR = ok.principled('wet_floor', (0.10, 0.10, 0.10), rough=0.15)


BOAT = Vector((0.0, -330.0, 0.0))     # boat centre; bow toward +Y
L, B = 10.97, 3.29                     # length, beam (m)


def build_lcvp():
    parts = []
    fl = -0.15                          # well floor (m relative to the sea surface: the boat is low with 36 men)
    side_h = 1.55
    # hull below the well (outside shell)
    hull = ok.box('hull', (B, L, 1.1), (0, 0, fl - 0.5), coll=C_BOAT, bevel=0.06); parts.append(hull)
    # side walls of the well (plywood with steel armour at the bow)
    for sgn in (-1, 1):
        parts.append(ok.box(f'side{sgn}', (0.08, L - 0.4, side_h), (sgn * (B / 2 - 0.04), -0.2, fl + side_h / 2), coll=C_BOAT, bevel=0.01))
        parts.append(ok.box(f'gunwale{sgn}', (0.16, L - 0.4, 0.08), (sgn * (B / 2 - 0.02), -0.2, fl + side_h), coll=C_BOAT, bevel=0.01))
    # stern: coxswain platform and engine box
    parts.append(ok.box('stern', (B, 1.4, side_h + 0.25), (0, -L / 2 + 0.7, fl + (side_h + 0.25) / 2), coll=C_BOAT, bevel=0.02))
    parts.append(ok.box('engine', (1.2, 1.6, 0.7), (0, -L / 2 + 2.2, fl + 0.35), coll=C_BOAT, bevel=0.03))
    # .30 cal gun tubs on the stern corners
    for sgn in (-1, 1):
        parts.append(ok.cylinder(f'tub{sgn}', 0.42, 0.6, (sgn * 1.05, -L / 2 + 0.6, fl + side_h + 0.45), coll=C_BOAT, seg=20))
    hullobj = ok.join(parts, 'lcvp_hull')
    hullobj.data.materials.append(GREY)
    floor = ok.box('well_floor', (B - 0.2, L - 2.2, 0.04), (0, 0.5, fl + 0.02), coll=C_BOAT)
    floor.data.materials.append(WETFLOOR)
    # the ramp: hinged at the bottom of the bow; an empty is the hinge
    hinge = bpy.data.objects.new('ramp_hinge', None); C_BOAT.objects.link(hinge)
    hinge.location = (0, L / 2 - 0.2, fl)
    ramp = ok.box('ramp', (B - 0.35, 0.09, side_h + 0.05), (0, 0, (side_h + 0.05) / 2), coll=C_BOAT, bevel=0.015)
    ramp.data.materials.append(STEEL)
    ramp.parent = hinge
    # ribs on the inside of the ramp
    for k in range(4):
        rib = ok.box(f'rib{k}', (B - 0.5, 0.06, 0.05), (0, -0.07, 0.25 + k * 0.38), coll=C_BOAT)
        rib.data.materials.append(STEEL); rib.parent = hinge
    # ramp cables to the winch
    root = bpy.data.objects.new('lcvp', None); C_BOAT.objects.link(root)
    root.location = BOAT
    for o in (hullobj, floor, hinge):
        o.parent = root
    return root, hinge, fl


# ======================================================================= the boat team (procedural stand-ins)
OD = ok.principled('od_wool', (0.15, 0.14, 0.10), rough=0.9)
ok.noise_color(OD, (0.12, 0.115, 0.08), (0.19, 0.18, 0.13), scale=40.0, rough_range=(0.8, 0.95), bump=0.15, bump_scale=300)
JACKET = ok.principled('m41_jacket', (0.30, 0.29, 0.21), rough=0.85)
ok.noise_color(JACKET, (0.25, 0.24, 0.17), (0.34, 0.33, 0.24), scale=30.0, rough_range=(0.8, 0.95), bump=0.12, bump_scale=250)
HELMET = ok.principled('m1_helmet', (0.14, 0.15, 0.10), rough=0.75)
ok.noise_color(HELMET, (0.11, 0.12, 0.08), (0.18, 0.19, 0.13), scale=25.0, rough_range=(0.6, 0.9), bump=0.25, bump_scale=400)
WEB = ok.principled('webbing', (0.33, 0.30, 0.20), rough=0.9)
BELT = ok.principled('life_belt', (0.22, 0.24, 0.20), rough=0.7)
SKIN = ok.principled('skin', (0.55, 0.38, 0.30), rough=0.55)
WOOD = ok.principled('rifle_wood', (0.18, 0.09, 0.04), rough=0.5)
GUNMETAL = ok.principled('gunmetal', (0.04, 0.04, 0.045), rough=0.35, metal=0.9)


def soldier(name, pos, yaw, r):
    """A standing soldier in assault kit, ~1.75 m, facing +Y (yaw in degrees).  Stand-in until rigged models."""
    p = []
    h = r.uniform(0.96, 1.04)
    lean = r.uniform(-4, 4)
    for sgn in (-1, 1):
        p.append(ok.cylinder(f'{name}_leg{sgn}', 0.085, 0.86, (sgn * 0.11, 0, 0.43), coll=C_MEN, seg=10, r2=0.07))
    torso = ok.box(f'{name}_torso', (0.40, 0.25, 0.58), (0, 0, 1.15), coll=C_MEN, bevel=0.08); p.append(torso)
    for sgn in (-1, 1):
        a = ok.cylinder(f'{name}_arm{sgn}', 0.06, 0.62, (sgn * 0.24, 0.06, 1.12), (math.radians(r.uniform(-25, -5)), math.radians(sgn * 8), 0), coll=C_MEN, seg=8)
        p.append(a)
    head = ok.sphere(f'{name}_head', 0.105, (0, 0.02, 1.58), coll=C_MEN, seg=12, rings=8, scale=(0.9, 1.0, 1.1))
    helmet = ok.sphere(f'{name}_helmet', 0.155, (0, 0.0, 1.62), coll=C_MEN, seg=20, rings=10, scale=(1.0, 1.1, 0.72))
    brim = ok.cylinder(f'{name}_brim', 0.17, 0.02, (0, 0.0, 1.585), coll=C_MEN, seg=20, r2=0.172)
    pack = ok.box(f'{name}_pack', (0.32, 0.16, 0.36), (0, -0.2, 1.22), coll=C_MEN, bevel=0.04)
    lbelt = ok.cylinder(f'{name}_lbelt', 0.24, 0.10, (0, 0, 0.98), coll=C_MEN, seg=16)
    for o in (torso,):
        o.data.materials.append(JACKET)
    for o in p:
        if not o.data.materials:
            o.data.materials.append(OD if 'leg' in o.name else JACKET)
    head.data.materials.append(SKIN)
    for o in (helmet, brim):
        o.data.materials.append(HELMET)
    pack.data.materials.append(WEB)
    lbelt.data.materials.append(BELT)
    parts = p + [head, helmet, brim, pack, lbelt]
    # a rifle: slung or carried muzzle up
    if r.random() < 0.8:
        stock = ok.box(f'{name}_stock', (0.05, 0.05, 0.6), (r.choice((-0.18, 0.18)), -0.16, 1.15), (math.radians(r.uniform(-12, 12)), 0, 0), coll=C_MEN)
        stock.data.materials.append(WOOD)
        barrel = ok.cylinder(f'{name}_barrel', 0.012, 0.45, (stock.location.x, -0.16, 1.66), coll=C_MEN, seg=6)
        barrel.data.materials.append(GUNMETAL)
        parts += [stock, barrel]
    ob = ok.join(parts, name)
    ob.location = pos
    ob.rotation_euler = (math.radians(lean), 0, math.radians(yaw))
    ob.scale = (h, h, h)
    return ob


def build_team(boat_root, fl):
    men = []
    rows, cols = 9, 3
    for i in range(rows):
        for j in range(cols):
            if i == rows - 1 and j == 1:
                continue
            x = (j - 1) * 0.92 + rnd.uniform(-0.08, 0.08)
            y = 3.7 - i * 0.78 + rnd.uniform(-0.06, 0.06)
            s = soldier(f'man_{i}_{j}', (x, y, fl + 0.04), rnd.uniform(-12, 12), rnd)
            s.parent = boat_root
            men.append(s)
    return men


# ======================================================================= obstacles
def hedgehog(name, loc, rot, coll):
    parts = []
    for k, rr in enumerate([(0, math.radians(45), 0), (math.radians(45), 0, math.radians(90)), (math.radians(90), math.radians(45), 0)]):
        for w in range(2):    # an angle iron: two flanges
            b = ok.box(f'{name}_{k}_{w}', (0.012 if w else 0.15, 0.15 if w else 0.012, 2.1), (0, 0, 0), rr, coll=coll)
            parts.append(b)
    o = ok.join(parts, name)
    o.location = loc; o.rotation_euler = rot
    o.data.materials.append(STEEL)
    return o


def element_c(name, loc, yaw, coll):
    parts = []
    W, H, D = 3.0, 2.6, 3.2
    for sx in (-1, 1):
        parts.append(ok.box(f'{name}_up{sx}', (0.12, 0.12, H), (sx * W / 2, 0, H / 2), coll=coll))
        parts.append(ok.box(f'{name}_brace{sx}', (0.1, D, 0.1), (sx * W / 2, -D / 2, 0.15), coll=coll))
        parts.append(ok.box(f'{name}_diag{sx}', (0.1, 0.1, math.hypot(D, H)), (sx * W / 2, -D / 2, H / 2), (math.atan2(D, H), 0, 0), coll=coll))
    for z in (0.3, 1.3, H - 0.1):
        parts.append(ok.box(f'{name}_h{z}', (W, 0.1, 0.1), (0, 0, z), coll=coll))
    o = ok.join(parts, name)
    o.location = loc; o.rotation_euler = (0, 0, math.radians(yaw))
    o.data.materials.append(STEEL)
    return o


LOG = ok.principled('log', (0.20, 0.15, 0.10), rough=0.85)
ok.noise_color(LOG, (0.14, 0.11, 0.08), (0.28, 0.22, 0.15), scale=12.0, bump=0.3)
MINE = ok.principled('teller_mine', (0.18, 0.19, 0.14), rough=0.6, metal=0.3)


def stake(name, loc, yaw, coll):
    lg = ok.cylinder(name, 0.15, 3.6, (0, 0, 0), (math.radians(-35), 0, 0), coll=coll, seg=10)
    mine = ok.cylinder(name + '_mine', 0.16, 0.10, (0, 1.05, 1.5), (math.radians(-35), 0, 0), coll=coll, seg=16)
    lg.data.materials.append(LOG); mine.data.materials.append(MINE)
    o = ok.join([lg, mine], name)
    o.location = loc; o.rotation_euler = (0, 0, math.radians(yaw))
    return o


def build_obstacles():
    for k in range(18):          # Element C, the outer band - awash
        x = -120 + k * 14 + rnd.uniform(-2, 2)
        element_c(f'elc{k}', (x, SHORE_Y - 16 + rnd.uniform(-2, 2), ground_z(x, SHORE_Y - 16) - 0.1), rnd.uniform(-8, 8), C_OBS)
    for k in range(40):          # log ramps and stakes with Teller mines
        x = -150 + k * 7.5 + rnd.uniform(-2, 2)
        y = SHORE_Y + 20 + rnd.uniform(-6, 6)
        stake(f'stake{k}', (x, y, ground_z(x, y) - 0.3), rnd.uniform(-10, 10), C_OBS)
    for k in range(60):          # hedgehogs
        x = -170 + (k % 30) * 11 + rnd.uniform(-3, 3)
        y = SHORE_Y + 55 + (k // 30) * 22 + rnd.uniform(-5, 5)
        hedgehog(f'hh{k}', (x, y, ground_z(x, y) + 0.55), (0, 0, rnd.uniform(0, 3.14)), C_OBS)


# ======================================================================= smoke, haze, fire
def build_atmosphere():
    haze = ok.box('haze', (2400, 2400, 220), (0, 0, 108), coll=C_FX)
    haze.data.materials.append(ok.volume_material('haze', (0.78, 0.80, 0.82), density=0.0011, anisotropy=0.5))
    haze.visible_shadow = False
    smoke_m = ok.volume_material('grass_fire_smoke', (0.30, 0.29, 0.28), density=0.06, anisotropy=0.3, noise_scale=1.6, noise_contrast=2.2)
    for k in range(9):
        x = -260 + k * 65 + rnd.uniform(-20, 20)
        y = 120 + rnd.uniform(-20, 40)
        z = ground_z(x, y) + 18
        s = ok.sphere(f'smoke{k}', 1.0, (x, y, z), coll=C_FX, seg=16, rings=8)
        s.scale = (rnd.uniform(45, 70), rnd.uniform(25, 40), rnd.uniform(16, 26))
        s.data.materials.append(smoke_m)
        # drift along the bluff with the wind
        ok.key(s, 'location', F0)
        s.location.x += 3.0
        ok.key(s, 'location', F1, interp='LINEAR')
    fire_m = ok.principled('fire_glow', (0.0, 0.0, 0.0), rough=1.0, emit=(1.0, 0.35, 0.08), emit_strength=25.0)
    for k in range(5):
        x = -200 + k * 90 + rnd.uniform(-15, 15); y = 105 + rnd.uniform(0, 25)
        f = ok.sphere(f'fire{k}', 1.0, (x, y, ground_z(x, y) + 0.3), coll=C_FX, seg=10, rings=6, scale=(4.0, 2.0, 0.8))
        f.data.materials.append(fire_m)


# ======================================================================= MG42 fire: splashes, tracers, hits
SPRAY = ok.principled('spray', (0.70, 0.72, 0.70), rough=0.4, transmission=0.4, ior=1.33)
TRACER = ok.principled('tracer', (0, 0, 0), rough=1.0, emit=(1.0, 0.42, 0.12), emit_strength=180.0)
SPARK = ok.principled('spark', (0, 0, 0), rough=1.0, emit=(1.0, 0.7, 0.35), emit_strength=120.0)


def splash(name, loc, f_on, life=5, size=1.0):
    s = ok.cylinder(name, 0.06 * size, 1.0, (0, 0, 0), coll=C_FX, seg=8, r2=0.01)
    s.data.materials.append(SPRAY)
    s.location = loc
    for f, sz in ((f_on - 1, 0.0), (f_on, 0.25), (f_on + 1, 0.9), (f_on + 2, 1.0), (f_on + life, 0.0)):
        s.scale = (sz * size * 1.2, sz * size * 1.2, sz * size * 1.3)
        ok.key(s, 'scale', f)
    return s


def build_gunfire(boat_root):
    gun = Vector((60.0, 150.0, ground_z(60, 150) + 2.0))     # an MG42 position on the bluff to the right (placeholder)
    bow = BOAT + Vector((0, L / 2 + 2, 0))
    # bursts: the MG42 fires ~20 rounds a second; one tracer every few rounds
    k = 0
    for burst_start in (20, 40, 58, 78):
        for n in range(10):
            f = burst_start + n * 0.6
            fi = int(round(f))
            tgt = bow + Vector((rnd.uniform(-7, 7), rnd.uniform(-2, 14), 0))
            splash(f'spl{k}', (tgt.x, tgt.y, 0.0), fi, life=rnd.randint(4, 7), size=rnd.uniform(0.7, 1.3)); k += 1
            if n % 3 == 0:
                # tracer: a short streak flying from the gun toward the target (motion blur makes the line)
                tr = ok.cylinder(f'tr{k}', 0.035, 1.2, (0, 0, 0), coll=C_FX, seg=6)
                tr.data.materials.append(TRACER)
                d = (tgt - gun)
                tr.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
                dist = d.length
                speed = 740.0 / FPS                              # ~740 m/s
                nfr = max(1, int(dist / speed))
                tr.location = gun; tr.scale = (0, 0, 0); ok.key(tr, 'scale', fi - nfr - 1)
                tr.scale = (1, 1, 1); ok.key(tr, 'scale', fi - nfr); ok.key(tr, 'location', fi - nfr, interp='LINEAR')
                tr.location = tgt; ok.key(tr, 'location', fi, interp='LINEAR'); ok.key(tr, 'scale', fi)
                tr.scale = (0, 0, 0); ok.key(tr, 'scale', fi + 1)
    # rounds ringing off the ramp once it is down
    for n in range(8):
        f = 44 + n * 4
        sp = ok.sphere(f'spark{n}', 0.04, (0, 0, 0), coll=C_FX, seg=6, rings=4)
        sp.data.materials.append(SPARK)
        sp.parent = boat_root
        sp.location = (rnd.uniform(-1.2, 1.2), L / 2 + 0.4 + rnd.uniform(0, 1.2), rnd.uniform(-0.1, 0.1))
        sp.scale = (0, 0, 0); ok.key(sp, 'scale', f - 1)
        sp.scale = (1, 1, 1); ok.key(sp, 'scale', f)
        sp.scale = (0, 0, 0); ok.key(sp, 'scale', f + 2)
    # a mortar round bursting in the water to the left
    col = ok.cylinder('mortar_column', 1.2, 1.0, (BOAT.x - 22, BOAT.y + 18, 0), coll=C_FX, seg=16, r2=2.6)
    col.data.materials.append(SPRAY)
    col.scale = (0.2, 0.2, 0.0); ok.key(col, 'scale', 51)
    col.scale = (1.0, 1.0, 9.0); col.location.z = 4.5; ok.key(col, 'scale', 56); ok.key(col, 'location', 56)
    col.scale = (1.6, 1.6, 7.0); col.location.z = 3.0; ok.key(col, 'scale', 70); ok.key(col, 'location', 70)
    col.scale = (2.2, 2.2, 0.0); col.location.z = 0.0; ok.key(col, 'scale', 90); ok.key(col, 'location', 90)


# ======================================================================= animation: boat, ramp, camera
def animate(boat_root, hinge, cam):
    # the boat rides the swell: pitch, roll and heave, out of phase
    for f in range(F0, F1 + 1, 2):
        t = (f - F0) / FPS
        boat_root.location = BOAT + Vector((0, 0, 0.18 * math.sin(t * 1.9) + 0.05 * math.sin(t * 4.1)))
        boat_root.rotation_euler = (math.radians(1.6 * math.sin(t * 1.7 + 0.6)), math.radians(2.4 * math.sin(t * 1.3)), math.radians(0.6 * math.sin(t * 0.7)))
        ok.key(boat_root, 'location', f); ok.key(boat_root, 'rotation_euler', f)
    # the ramp: held up, released at f12, slams down to ~80 degrees, bounces on the water
    hinge.rotation_euler = (0, 0, 0)
    ok.key(hinge, 'rotation_euler', 12)
    for f, a in ((22, 52), (28, 84), (31, 78), (34, 83), (40, 81)):
        hinge.rotation_euler = (math.radians(a), 0, 0)
        ok.key(hinge, 'rotation_euler', f)
    # handheld camera: a small shake on top of the boat motion
    base = cam.rotation_euler.copy()
    for f in range(F0, F1 + 1, 2):
        t = (f - F0) / FPS
        cam.rotation_euler = (base.x + math.radians(0.5 * math.sin(t * 7.3) + 0.3 * math.sin(t * 13.1) + (1.2 if 28 <= f <= 32 else 0)),
                              base.y + math.radians(0.6 * math.sin(t * 5.9)),
                              base.z + math.radians(0.7 * math.sin(t * 4.3 + 1.0)))
        ok.key(cam, 'rotation_euler', f)


# ======================================================================= assemble
t0 = time.time()
build_ground()
build_sea()
boat_root, hinge, fl = build_lcvp()
build_team(boat_root, fl)
build_obstacles()
build_atmosphere()
build_gunfire(boat_root)
ok.world_overcast(sun_elev_deg=6, sun_az_deg=65, strength=0.9)
ok.sun(elev_deg=6, az_deg=115, strength=1.2, angle_deg=30)
# camera rides with the boat: at the stern, eye height, over the helmets toward the ramp
cam = ok.camera('cam', (0.35, -4.4, fl + 1.78), (0.0, 30.0, 1.2), lens=28, fstop=4.0, focus=9.0)
cam.parent = boat_root
cam.location = (0.35, -4.4, fl + 1.78)
ok.look_at(cam, (0.0, 30.0, -1.0))
animate(boat_root, hinge, cam)
ok.render_setup(RES, SAMPLES, preview=PREVIEW, frames=(F0, F1))
print(f'[t01] scene built in {time.time() - t0:.1f} s: {len(bpy.data.objects)} objects')

if A.get('save'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A['save']))
frames = [int(f) for f in str(A.get('frames', '1,30,60')).split(',')]
if A.get('anim'):
    sc.render.filepath = os.path.join(OUT, 't01_')
    bpy.ops.render.render(animation=True)
else:
    for f in frames:
        t1 = time.time()
        ok.render_still(os.path.join(OUT, f't01_{Q}_{f:03d}.png'), f)
        print(f'[t01] frame {f}: {time.time() - t1:.1f} s')
