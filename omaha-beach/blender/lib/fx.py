"""fx.py - battle effects for the Omaha film: smoke, explosions, small-arms fire, spray, debris, embers (Blender 5.0).

README
======
    import fx
    fx.init(fps=24, t='06:40')                        # once per scene (materials, node groups, an 'fx' collection);
                                                      # t scales light energies to the overcast (world.light_state)
    fx.shell_burst((x, y, z), frame=30, surface='sand', calibre=105)       # 'sand' | 'water' | 'craft'
    fx.mg_fire(gun=(x, y, z), targets=[(x, y, z), ...], f0=1, f1=96, kind='mg42')
    fx.smoke_column((x, y, z), f0=1, f1=240, kind='oil')                    # burning vehicle / craft
    fx.grass_fire_smoke(s0=-1700, s1=-300, f0=1, f1=240)                   # the bluff fires (smoke_dust.grass_fires)
    fx.sparks((x, y, z), normal, frame), fx.muzzle_flash(...), fx.bow_spray(craft_obj, f0, f1), fx.embers(...)
    fx.finish()                                       # builds the particle clouds collected by the calls above

Everything is deterministic (seeded by position and frame) and time-parameterised: an effect is defined by its start
frame and evaluated analytically at any frame, so shots can be rendered in any order, on any machine, frame by frame.

How it works
  * Particles (sand grains, clods, droplets, sparks, embers, ash, tracers, cases) are vertices of a few point meshes
    with per-point birth time, initial velocity, drag, size and landing time.  The 'fx_ballistic' geometry-nodes group
    evaluates  x(t) = p0 + vt*t + (v0 - vt)(1 - e^-kt)/k  (linear drag, wind, gravity; buoyant if gravity < 0) at the
    scene time, freezes particles that have landed, and renders them as Cycles point clouds (or instanced chunks).
    The point count never changes, so Cycles deformation motion blur works on them.
  * Cycles is switched to ray-marched ('biased') volumes by init(): the unbiased 5.0 path costs ~10 s of sync per
    procedural volume object on CPU (measured: 12 puffs 136 s -> 1 s).
  * Smoke, dust, fireballs and spray mist are volume puffs: unit icospheres with the shared 'fx_smoke' volume shader,
    whose density / colour / emission / noise evolution come from keyed object custom properties (dens, age, emit,
    smoke_col, seed) read with the Attribute node.  Puff motion (rise, expansion, wind drift) is keyed from a simple
    plume model.  Cost: volumes are the expensive part in Cycles - previews use the scene's volume step rate 4,
    finals 1; a 60-puff oil column is ~2-4x the render time of the same frame without it.  Baked Mantaflow would give
    more detail for hero close-ups but costs hours per shot to bake; it is not used here.
  * Tracers are emissive streaks stretched along their velocity by the length a 1/48 s shutter would smear them
    (MG 42 rounds ~740 m/s -> ~15 m), so they read the same with or without motion blur.
  * Flashes are emissive puffs + point lights keyed for 1-3 frames.  All fx lights (flashes, flames, muzzle) are
    multiplied by the overcast's brightness (init(t=...)); flames ~70 W per metre of fire with soft falloff, muzzle
    lights ~75 W on the flash frames only, so they sit 1-2 stops over the ambient within a few metres.
  * Shapes (round 2): water bursts are a 15-25 m column of dense white blobs + droplets (geometry: stays white and
    opaque, collapses in streaks under motion blur) with thin albedo-0.97 mist volumes; sand bursts are tied to the
    ground (skirt rolling out, stem, cap) and drift / settle on the wind; bullet strikes are 0.3-1 m sand spouts with
    a 0.4-0.8 m tan puff, or 1-2 m white water spikes; oil fires make a dense column plus a minute-long plume that
    rises 150-300 m and is bent downwind into a widening smear.
Sources: forces.json soundPhysics (MG 42 20 rounds/s 'tearing', MG 34 13-15/s), defences.json smoke_dust (grass fires
west of Les Moulins drifting SE on the NW wind; black oil smoke from burning craft and vehicles from ~07:00), weather
(wind NW 10-18 kn).  Tracer colour and ratio (1 in 5) are conventional, not sourced.
"""
import math, os, sys, random
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
from nb import NB, new_material, gn_group, gn_input, modifier_input_id

G = 9.81
WIND = Vector((0.707, -0.707, 0.0)) * 6.0      # NW wind (toward the SE), ~12 kn near the ground (weather.wind)
STATE = {}


# ======================================================================================================== setup
def init(fps=None, scene=None, wind=None, t=None):
    """Once per scene.  wind: (x, y, z) m/s (default NW ~12 kn, toward the SE); kept in STATE, reset by every init.
    t: documentary time - fx light energies are scaled by the overcast's brightness then (world.light_state(t)
    ['bright']; else scene['omaha_sky_bright'] from world.set_time, else 1), so flames and muzzle flashes sit 1-2
    stops over the ambient light instead of flooding it."""
    sc = scene or bpy.context.scene
    STATE.clear()
    STATE['fps'] = float(fps or sc.render.fps or 24)
    STATE['coll'] = _coll('fx')
    STATE['clouds'] = {}          # name -> list of particle dict arrays
    STATE['puffs'] = 0
    STATE['wind'] = Vector(wind) if wind is not None else WIND.copy()
    bright = None
    if t is not None:
        try:
            import world
            bright = world.light_state(t)['bright']
        except Exception as e:
            print('[fx] light_state unavailable:', e)
    if bright is None:
        bright = float(sc.get('omaha_sky_bright', 1.0))
    STATE['bright'] = max(0.05, bright)
    # Cycles 5.0's unbiased (null-scattering) volumes build a majorant structure per volume object at sync - about
    # 10 s per procedural puff on CPU, minutes for a smoke column.  Ray-marched ('biased') volumes render the same
    # puffs ~100x faster and look the same at step rate <= 1 (finals) / 4 (previews).
    # white smoke, mist and dust need multiple scattering to stay white: finals (step rate <= 1, as ok.render_setup
    # sets for non-preview renders) get at least 4 volume bounces; previews keep their cheap setting
    try:
        if sc.cycles.volume_step_rate <= 1.0:
            sc.cycles.volume_bounces = max(sc.cycles.volume_bounces, 4)
    except Exception as e:
        print('[fx] volume bounces', e)
    try:
        sc.cycles.volume_biased = True
    except Exception as e:
        print('[fx] skipped:', e)
    _materials()
    _ballistic_group()
    return STATE


def _coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def sec(frame):
    return frame / STATE['fps']


def _wind():
    return STATE.get('wind', WIND)


def _light(w):
    """Scale an fx light energy (tuned for an overcast of brightness 1) to the current ambient."""
    return w * STATE.get('bright', 1.0)


def _rng(*key):
    h = 1469598103
    for k in key:
        h = (h * 16777619) ^ int(round(float(k) * 1000)) & 0xffffffffffff
    return np.random.default_rng(h & 0xffffffff)


# ======================================================================================================== materials
def _materials():
    M = {}
    # --- volume puffs (smoke / dust / spray mist / fireball): driven by object custom props
    mat, g = new_material('fx_smoke')
    A = lambda n, w='Fac': g.attr(n, w, 'OBJECT')
    p = g.texcoord('Object')
    seed = A('seed'); age = A('age'); dens = A('dens'); emit = A('emit')
    col = A('smoke_col', 'Color')
    r = g.vmath('LENGTH', p)
    # billowing noise (4-D: evolves with age); coarse lobes + fine wisps; edges eroded by the noise
    pv = g.vmath('ADD', p, g.combxyz(seed, g.mul(seed, 1.7), 0.0))
    n1 = g.noise(pv, 1.6, 2, 0.5, dist=0.6, dims='4D', w=g.add(g.mul(age, 0.35), seed))
    n2 = g.noise(pv, 3.6, 4, 0.55, dist=0.3, dims='4D', w=g.add(g.mul(age, 0.8), g.mul(seed, 3.0)))
    n3 = g.noise(pv, 11.0, 3, 0.5, dims='4D', w=g.add(g.mul(age, 1.5), seed))
    # cauliflower: big lobes push the surface in and out, smaller billows on them, fine erosion at the edge
    shape = g.add(g.mul(g.one_minus(r), 1.1), g.mul(g.sub(n1, 0.5), 2.6))
    shape = g.add(shape, g.mul(g.sub(n2, 0.5), 1.2))
    shape = g.sub(g.add(shape, g.mul(g.sub(n3, 0.5), 0.35)), 0.38)
    d = g.smooth(0.0, 0.12, shape)
    d = g.mul(d, g.one_minus(g.smooth(0.8, 1.0, r)))
    dfin = g.mul(d, dens)
    # fire / incandescence: core of young puffs; colour from temperature
    core = g.smooth(0.25, 0.75, g.add(shape, g.mul(g.sub(n2, 0.5), 0.5)))
    bb = g.node('ShaderNodeBlackbody')
    g.set(bb.inputs['Temperature'], g.add(1450.0, g.mul(core, 1000.0)))
    em_s = g.mul(g.mul(core, emit), 1.0)
    pvn = g.node('ShaderNodeVolumePrincipled')
    g.set(pvn.inputs['Color'], col)
    g.set(pvn.inputs['Density'], dfin)
    g.set(pvn.inputs['Anisotropy'], 0.35)
    g.set(pvn.inputs['Emission Strength'], em_s)
    g.set(pvn.inputs['Emission Color'], bb.outputs[0])
    try:
        # absorption follows the scattering colour: black oil smoke absorbs, white spray / steam hardly at all
        g.set(pvn.inputs['Absorption Color'], g.mix(1.0, col, col, blend='MULTIPLY'))
    except Exception as e:
        print('[fx] skipped:', e)
    g.output_material(volume=pvn.outputs[0])
    M['smoke'] = mat
    # --- flash (emissive core)
    mat, g = new_material('fx_flash')
    e = g.node('ShaderNodeEmission')
    g.set(e.inputs['Color'], A('flash_col', 'Color'))
    lw = g.node('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.4
    g.set(e.inputs['Strength'], g.mul(A('flash'), g.add(0.2, g.mul(g.one_minus(lw.outputs['Facing']), 0.8))))
    tr = g.node('ShaderNodeBsdfTransparent')
    out = g.mixshader(g.smooth(0.05, 0.6, g.one_minus(lw.outputs['Facing'])), tr.outputs[0], e.outputs[0])
    g.output_material(out)
    M['flash'] = mat
    # --- particle materials (point clouds read 'age' (0..1) and per-point 'rand')
    def pmat(name, base, rough=0.6, emit=None, emit_k=0.0, trans=0.0, cool=False, sss=0.0):
        mat, g = new_material(name)
        age = g.attr('age'); rnd = g.attr('rand')
        c = g.mix(rnd, base[0], base[1])
        kw = dict(base=c, rough=rough)
        if trans:
            kw.update(trans=trans, ior=1.33)
        if sss:
            kw.update(sss=sss, sss_radius=(0.2, 0.2, 0.2))
        b = g.principled(**kw)
        if emit is not None:
            if cool:                    # sparks / embers cool from yellow-white to deep red and fade
                bbn = g.node('ShaderNodeBlackbody')
                g.set(bbn.inputs['Temperature'], g.maprange(age, 0.0, 1.0, 2400.0, 900.0))
                g.set(b.inputs['Emission Color'], bbn.outputs[0])
                g.set(b.inputs['Emission Strength'], g.mul(emit_k, g.pow(g.one_minus(age), 2.0)))
            else:
                g.set(b.inputs['Emission Color'], emit)
                g.set(b.inputs['Emission Strength'], emit_k)
        g.output_material(b.outputs[0])
        return mat
    M['sand'] = pmat('fx_sand', ((0.16, 0.14, 0.10), (0.30, 0.26, 0.19)), 0.9)
    M['clod'] = pmat('fx_clod', ((0.06, 0.05, 0.035), (0.16, 0.13, 0.09)), 0.95)
    M['water'] = pmat('fx_water', ((0.7, 0.71, 0.7), (0.85, 0.86, 0.85)), 0.35, trans=0.25, sss=0.4)
    # spray blobs: white water is white because light scatters through it - half diffuse, half translucent, so a
    # column against the bright overcast stays white instead of going grey in silhouette
    mat, g = new_material('fx_spray')
    rnd = g.attr('rand')
    c = g.mix(rnd, (0.80, 0.81, 0.80), (0.93, 0.94, 0.93))
    b = g.principled(base=c, rough=0.5)
    tr = g.node('ShaderNodeBsdfTranslucent'); g.set(tr.inputs['Color'], c)
    g.output_material(g.mixshader(0.5, b.outputs[0], tr.outputs[0]))
    M['spray'] = mat
    M['spark'] = pmat('fx_spark', ((0.1, 0.08, 0.05), (0.1, 0.08, 0.05)), 0.5, emit=(1, 0.6, 0.2), emit_k=60.0,
                      cool=True)
    M['ember'] = pmat('fx_ember', ((0.05, 0.04, 0.03), (0.08, 0.05, 0.03)), 0.6, emit=(1, 0.4, 0.1), emit_k=18.0,
                      cool=True)
    M['ash'] = pmat('fx_ash', ((0.10, 0.10, 0.10), (0.25, 0.25, 0.24)), 0.9)
    M['brass'] = pmat('fx_brass', ((0.35, 0.22, 0.08), (0.45, 0.30, 0.1)), 0.3)
    M['debris'] = pmat('fx_debris', ((0.04, 0.04, 0.035), (0.12, 0.10, 0.08)), 0.8)
    # tracer: hot core + soft orange-red glow (emission only)
    mat, g = new_material('fx_tracer')
    e = g.node('ShaderNodeEmission')
    g.set(e.inputs['Color'], (1.0, 0.36, 0.10))
    age = g.attr('age')
    g.set(e.inputs['Strength'], g.mul(120.0, g.one_minus(g.smooth(0.8, 1.0, age))))
    g.output_material(e.outputs[0])
    M['tracer'] = mat
    STATE['mats'] = M
    return M


# ======================================================================================================== ballistic GN
def _ballistic_group():
    """Point mesh with attributes (v0, t0, life, k, size, tland, grav, rand, mode) -> positioned point cloud."""
    ng = bpy.data.node_groups.get('fx_ballistic')
    if ng is not None:
        return ng
    ng, g, gin, gout = gn_group('fx_ballistic')
    gn_input(ng, 'Material', 'NodeSocketMaterial')
    gn_input(ng, 'Wind', 'NodeSocketVector', tuple(WIND))
    gn_input(ng, 'Stretch', 'NodeSocketFloat', 0.0)        # >0: instance a streak (tracers) of length |v|*Stretch
    gn_input(ng, 'Chunks', 'NodeSocketCollection')
    gn_input(ng, 'Use Chunks', 'NodeSocketBool', False)

    def named(nm, typ='FLOAT'):
        n = g.node('GeometryNodeInputNamedAttribute', data_type=typ)
        n.inputs['Name'].default_value = nm
        return n.outputs['Attribute']
    pos = g.node('GeometryNodeInputPosition').outputs[0]
    T = g.node('GeometryNodeInputSceneTime').outputs['Seconds']
    v0 = named('v0', 'FLOAT_VECTOR'); t0 = named('t0'); life = named('life'); k = g.mx(named('k'), 0.02)
    size = named('size'); tland = named('tland'); grav = named('grav'); rnd = named('rand')
    tau = g.sub(T, t0)
    tc = g.mn(g.mx(tau, 0.0), tland)
    # terminal velocity vt = g/k + wind (gravity scaled by 'grav'; buoyant if negative)
    gz = g.mul(grav, -G)
    vt = g.vmath('ADD', g.combxyz(0.0, 0.0, g.div(gz, k)), gin.outputs['Wind'])
    ekt = g.math('EXPONENT', g.mul(g.mul(k, tc), -1.0))
    frac = g.div(g.one_minus(ekt), k)
    dv = g.vmath('SUBTRACT', v0, vt)
    xx = g.vmath('ADD', g.vmath('ADD', pos, g.vscale(vt, tc)), g.vscale(dv, frac))
    # velocity now (for streak orientation): v = vt + (v0 - vt) e^-kt
    vel = g.vmath('ADD', vt, g.vscale(dv, ekt))
    alive = g.mul(g.math('GREATER_THAN', tau, 0.0), g.math('LESS_THAN', tau, life))
    agef = g.clamp01(g.div(g.mx(tau, 0.0), g.mx(life, 0.001)))
    fade = g.one_minus(g.smooth(0.75, 1.0, agef))
    rad = g.mul(g.mul(size, alive), fade)
    setp = g.node('GeometryNodeSetPosition')
    g.link(gin.outputs['Geometry'], setp.inputs['Geometry']); g.link(xx, setp.inputs['Position'])
    st_age = g.node('GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='POINT')
    st_age.inputs['Name'].default_value = 'age'
    g.link(setp.outputs[0], st_age.inputs['Geometry']); g.link(agef, st_age.inputs['Value'])
    # --- branch A: point cloud
    m2p = g.node('GeometryNodeMeshToPoints')
    g.link(st_age.outputs[0], m2p.inputs['Mesh']); g.link(rad, m2p.inputs['Radius'])
    sm = g.node('GeometryNodeSetMaterial')
    g.link(m2p.outputs[0], sm.inputs['Geometry']); g.link(gin.outputs['Material'], sm.inputs['Material'])
    # --- branch B: instances (streaks or chunks)
    iop = g.node('GeometryNodeInstanceOnPoints')
    g.link(st_age.outputs[0], iop.inputs['Points'])
    ci = g.node('GeometryNodeCollectionInfo', transform_space='ORIGINAL')
    g.link(gin.outputs['Chunks'], ci.inputs['Collection'])
    ci.inputs['Separate Children'].default_value = True
    ci.inputs['Reset Children'].default_value = True
    g.link(ci.outputs[0], iop.inputs['Instance'])
    iop.inputs['Pick Instance'].default_value = True
    g.link(g.math('FLOOR', g.mul(rnd, 7.99)), iop.inputs['Instance Index'])
    # orientation: streaks align +Z to velocity; chunks tumble (axis from rand, angle grows until landing)
    align = g.node('FunctionNodeAlignRotationToVector', axis='Z')
    g.link(vel, align.inputs['Vector'])
    tumble = g.combxyz(g.mul(tc, g.mul(rnd, 25.0)), g.mul(tc, 13.0), g.mul(rnd, 6.28))
    e2r = g.node('FunctionNodeEulerToRotation')
    g.link(tumble, e2r.inputs[0])
    is_streak = g.math('GREATER_THAN', gin.outputs['Stretch'], 0.0)
    rot_sw = g.node('GeometryNodeSwitch', input_type='ROTATION')
    g.link(is_streak, rot_sw.inputs['Switch'])
    g.link(e2r.outputs[0], rot_sw.inputs['False']); g.link(align.outputs[0], rot_sw.inputs['True'])
    g.link(rot_sw.outputs[0], iop.inputs['Rotation'])
    vlen = g.vmath('LENGTH', vel)
    sz_streak = g.combxyz(rad, rad, g.mul(g.mul(vlen, gin.outputs['Stretch']), alive))
    sz_chunk = g.combxyz(rad, rad, rad)
    sc_sw = g.node('GeometryNodeSwitch', input_type='VECTOR')
    g.link(is_streak, sc_sw.inputs['Switch'])
    g.link(sz_chunk, sc_sw.inputs['False']); g.link(sz_streak, sc_sw.inputs['True'])
    g.link(sc_sw.outputs[0], iop.inputs['Scale'])
    sm2 = g.node('GeometryNodeSetMaterial')
    rl = g.node('GeometryNodeRealizeInstances')
    g.link(iop.outputs[0], rl.inputs[0])
    g.link(rl.outputs[0], sm2.inputs['Geometry']); g.link(gin.outputs['Material'], sm2.inputs['Material'])
    use_inst = g.node('GeometryNodeSwitch', input_type='GEOMETRY')
    g.link(gin.outputs['Use Chunks'], use_inst.inputs['Switch'])
    g.link(sm.outputs[0], use_inst.inputs['False']); g.link(sm2.outputs[0], use_inst.inputs['True'])
    g.link(use_inst.outputs[0], gout.inputs[0])
    return ng


# ======================================================================================================== particle clouds
def _emit(cloud, p0, v0, t0, life, k, size, grav=1.0, floor=None, rand=None):
    """Queue particles into a named cloud.  floor: per-particle z where they stop (None = never)."""
    n = len(p0)
    p0 = np.asarray(p0, dtype=np.float64).reshape(n, 3)
    v0 = np.asarray(v0, dtype=np.float64).reshape(n, 3)
    arr = lambda v: np.broadcast_to(np.asarray(v, dtype=np.float64), (n,)).copy()
    t0, life, k, size, grav = arr(t0), arr(life), arr(k), arr(size), arr(grav)
    tland = life.copy() + 10.0
    if floor is not None:
        fl = arr(floor)
        tland = _landing_times(p0, v0, k, grav, fl, life)
    rand = arr(rand) if rand is not None else np.random.default_rng(n).random(n)
    STATE['clouds'].setdefault(cloud, []).append(dict(p0=p0, v0=v0, t0=t0, life=life, k=k, size=size, grav=grav,
                                                      tland=tland, rand=rand))


def _landing_times(p0, v0, k, grav, floor, life):
    """First time z(t) <= floor (analytic trajectory sampled at 10 ms)."""
    ts = np.arange(0.0, float(life.max()) + 0.01, 0.01)
    kk = np.maximum(k, 0.02)[:, None]
    vtz = (-G * grav / np.maximum(k, 0.02))[:, None]
    z = p0[:, 2:3] + vtz * ts[None, :] + (v0[:, 2:3] - vtz) * (1 - np.exp(-kk * ts[None, :])) / kk
    below = (z <= floor[:, None]) & (ts[None, :] > 0.02)
    idx = np.where(below.any(1), below.argmax(1), len(ts) - 1)
    return ts[idx]


def _chunk_protos():
    c = bpy.data.collections.get('fx_chunks')
    if c is not None:
        return c
    c = bpy.data.collections.new('fx_chunks')
    bpy.context.scene.collection.children.link(c)
    for vl in bpy.context.scene.view_layers:
        for lc in vl.layer_collection.children:
            if lc.collection == c:
                lc.exclude = True
    rnd = random.Random(4)
    for i in range(8):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
        sx, sy, sz = rnd.uniform(0.6, 1.0), rnd.uniform(0.5, 1.0), rnd.uniform(0.35, 0.8)
        for v in bm.verts:
            v.co = Vector((v.co.x * sx * rnd.uniform(0.8, 1.2), v.co.y * sy * rnd.uniform(0.8, 1.2),
                           v.co.z * sz * rnd.uniform(0.8, 1.2)))
        me = bpy.data.meshes.new(f'chunk_{i}')
        bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(f'{i:02d}_chunk', me)
        c.objects.link(ob)
    # streak (tracer): unit-length capsule along +Z, centred so the head leads
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=1.0, radius2=0.6, depth=1.0)
    for v in bm.verts:
        v.co.z -= 0.5
    me = bpy.data.meshes.new('streak')
    bm.to_mesh(me); bm.free()
    st = bpy.data.collections.new('fx_streak')
    bpy.context.scene.collection.children.link(st)
    for vl in bpy.context.scene.view_layers:
        for lc in vl.layer_collection.children:
            if lc.collection == st:
                lc.exclude = True
    ob = bpy.data.objects.new('00_streak', me)
    st.objects.link(ob)
    return c


CLOUD_STYLE = {  # cloud -> (material key, chunks?, stretch)
    'sand': ('sand', False, 0.0), 'clod': ('clod', True, 0.0), 'water': ('water', False, 0.0),
    'spray': ('spray', False, 0.0),
    'spark': ('spark', False, 0.0), 'ember': ('ember', False, 0.0), 'ash': ('ash', False, 0.0),
    'brass': ('brass', True, 0.0), 'debris': ('debris', True, 0.0), 'tracer': ('tracer', 'streak', 1.0 / 48.0),
}


def group(name):
    """Put the effects created from now on into their own collection (e.g. to show / hide them per shot)."""
    if STATE['clouds']:
        finish()
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    root = bpy.data.collections.get('fx') or _coll('fx')
    if c.name not in root.children:
        root.children.link(c)
    STATE['coll'] = c
    return c


def finish():
    """Build one point object per particle cloud queued by the effect calls."""
    out = []
    chunks = _chunk_protos()
    streak = bpy.data.collections.get('fx_streak')
    for name, parts in STATE['clouds'].items():
        P = {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}
        n = len(P['p0'])
        me = bpy.data.meshes.new('fx_' + name)
        me.vertices.add(n)
        me.vertices.foreach_set('co', P['p0'].astype(np.float32).ravel())
        import world
        world.set_attr(me, 'v0', P['v0'], 'FLOAT_VECTOR')
        for key in ('t0', 'life', 'k', 'size', 'tland', 'grav', 'rand'):
            world.set_attr(me, key, P[key])
        ob = bpy.data.objects.new('fx_' + name, me)
        STATE['coll'].objects.link(ob)
        m = ob.modifiers.new('ballistic', 'NODES')
        ng = _ballistic_group()
        m.node_group = ng
        mk, use_chunks, stretch = CLOUD_STYLE.get(name, ('sand', False, 0.0))
        m[modifier_input_id(ng, 'Material')] = STATE['mats'][mk]
        m[modifier_input_id(ng, 'Wind')] = tuple(_wind() * (0.15 if name in ('clod', 'brass', 'debris', 'spark') else (0.5 if name in ('spray',) else 1.0)))
        if use_chunks:
            m[modifier_input_id(ng, 'Use Chunks')] = True
            m[modifier_input_id(ng, 'Chunks')] = streak if use_chunks == 'streak' else chunks
            m[modifier_input_id(ng, 'Stretch')] = stretch
        ob.data.materials.append(STATE['mats'][mk])
        out.append(ob)
        print(f'[fx] {name}: {n} particles')
    STATE['clouds'] = {}
    return out


# ======================================================================================================== volume puffs
_PUFF_MESH = {}


def _puff_mesh():
    me = _PUFF_MESH.get('m')
    if me is None or me.name not in bpy.data.meshes:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        me = bpy.data.meshes.new('fx_puff')
        bm.to_mesh(me); bm.free()
        me.materials.append(STATE['mats']['smoke'])
        _PUFF_MESH['m'] = me
    return me


def puff(p0, f_birth, life_s, r0, r1, rise, color, dens0, emit0=0.0, emit_decay=0.4, drift=1.0, seed=0.0,
         expand_tau=None, keys=8, dens_tau=None, vel=None, squash=1.0, f_end=None, rise_tau=None, sink=0.0):
    """One volume puff born at frame f_birth at p0: radius r0 -> r1 (exponential), rises 'rise' metres (buoyant,
    slowing; time constant rise_tau, default 0.35 life), drifts with the wind * drift, settles 'sink' metres by the end
    of its life (dust), density dens0 decaying over life, emission emit0 decaying fast."""
    fps = STATE['fps']
    me = _puff_mesh()
    ob = bpy.data.objects.new('fx_puff', me)
    STATE['coll'].objects.link(ob)
    STATE['puffs'] += 1
    ob['seed'] = float(seed)
    ob['smoke_col'] = list(color)
    expand_tau = expand_tau or life_s * 0.25
    dens_tau = dens_tau or life_s * 0.45
    vel = Vector(vel or (0, 0, 0))
    f_last = f_birth + life_s * fps
    ts = sorted(set([0.0, 1.0 / fps, 2.0 / fps] + [life_s * (i / keys) ** 1.6 for i in range(1, keys + 1)]))
    for t in ts:
        f = f_birth + t * fps
        r = r0 + (r1 - r0) * (1 - math.exp(-t / expand_tau))
        z = rise * (1 - math.exp(-t / (rise_tau or life_s * 0.35)))
        vfac = (1 - math.exp(-t / 0.6)) * 0.6
        loc = Vector(p0) + _wind() * drift * t + Vector((0, 0, z - sink * (t / life_s) ** 2)) + vel * vfac
        ob.location = loc
        ob.scale = (r, r, r * squash)
        ob['age'] = t
        ob['dens'] = dens0 * math.exp(-t / dens_tau) * (1 - max(0.0, (t - life_s * 0.8) / (life_s * 0.2)))
        ob['emit'] = emit0 * math.exp(-t / emit_decay)
        for path in ('location', 'scale', '["age"]', '["dens"]', '["emit"]'):
            ob.keyframe_insert(path, frame=f)
    # invisible before birth and after death (render visibility keys)
    ob.hide_render = True; ob.keyframe_insert('hide_render', frame=f_birth - 1)
    ob.hide_render = False; ob.keyframe_insert('hide_render', frame=f_birth)
    ob.hide_render = True; ob.keyframe_insert('hide_render', frame=math.ceil(f_last) + 1)
    _constant(ob, 'hide_render')
    return ob


def _constant(ob, path):
    import ok
    for fc in ok.fcurves(ob):
        if fc.data_path == path:
            for kp in fc.keyframe_points:
                kp.interpolation = 'CONSTANT'


def flash(pos, frame, energy=2e6, radius=1.0, frames=2, color=(1.0, 0.62, 0.28), core=True):
    """Explosion / muzzle flash: point light + emissive core, keyed for 'frames' frames."""
    ld = bpy.data.lights.new('fx_flash', 'POINT')
    energy = _light(energy)
    ld.color = color
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new('fx_flash', ld)
    STATE['coll'].objects.link(ob)
    ob.location = pos
    for f, e in ((frame - 1, 0.0), (frame, energy), (frame + frames, energy * 0.15), (frame + frames + 1, 0.0)):
        ld.energy = e
        ld.keyframe_insert('energy', frame=f)
    out = [ob]
    if core:
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        me = bpy.data.meshes.new('fx_flash_core'); bm.to_mesh(me); bm.free()
        me.materials.append(STATE['mats']['flash'])
        c = bpy.data.objects.new('fx_flash_core', me)
        STATE['coll'].objects.link(c)
        c.location = pos
        c['flash_col'] = list(color)
        for f, s, k in ((frame - 1, 0.0, 0.0), (frame, radius, 400.0), (frame + 1, radius * 1.5, 120.0),
                        (frame + frames, radius * 1.8, 20.0), (frame + frames + 1, 0.0, 0.0)):
            c.scale = (s, s, s * 0.8); c['flash'] = k
            c.keyframe_insert('scale', frame=f); c.keyframe_insert('["flash"]', frame=f)
        out.append(c)
    return out


# ======================================================================================================== explosions
SMOKE_GREY = (0.17, 0.16, 0.15)          # densities below are extinction per metre at the puff core
DUST_BROWN = (0.46, 0.39, 0.29)
OIL_BLACK = (0.015, 0.014, 0.013)
SPRAY_WHITE = (0.97, 0.975, 0.975)      # mist: scattering albedo ~0.97 (absorption follows colour)
DIRTY_SMOKE = (0.12, 0.11, 0.10)
IMPACT_TAN = (0.55, 0.47, 0.35)          # dry sand dust kicked up by a bullet strike
GRASS_SMOKE = (0.50, 0.50, 0.48)


def shell_burst(pos, frame, surface='sand', calibre=105, seed=None):
    """Artillery / mortar burst.  calibre (mm) scales everything: 81 mm mortar ~0.6, 105 mm 1.0, 150 mm 1.4.
    surface 'sand': flash, dust and smoke, sand grains and clods; 'water': white water column, droplets falling
    back, mist, foam ring; 'craft': flash, fireball, black smoke, debris and spray."""
    s = {50: 0.35, 81: 0.6, 88: 0.75, 105: 1.0, 150: 1.4}.get(calibre, calibre / 105.0)
    pos = Vector(pos)
    rs = _rng(pos.x, pos.y, frame, seed or 0)
    t0 = sec(frame)
    objs = []
    if surface == 'sand':
        objs += flash(pos + Vector((0, 0, 0.6 * s)), frame, 4e5 * s, 0.9 * s, 2)
        # The cloud is tied to the ground: a fast, low dust SKIRT rolling out along the sand, a STEM of dirty smoke
        # rising from the crater into the CAP, everything drifting downwind and the dust settling again; only the
        # first frames glow.  (HE on wet sand: dark brown-grey, little fire.)
        for i in range(10):                                   # skirt: base surge hugging the ground
            a = i / 10 * 6.28 + rs.uniform(-0.3, 0.3)
            objs.append(puff(pos + Vector((math.cos(a) * 0.8 * s, math.sin(a) * 0.8 * s, 0.4 * s)), frame + 1,
                             rs.uniform(6, 10), 0.6 * s, rs.uniform(2.6, 3.8) * s, 0.4 * s, DUST_BROWN, 1.0,
                             seed=rs.uniform(0, 100), vel=(math.cos(a) * 11 * s, math.sin(a) * 11 * s, 0.5),
                             expand_tau=0.7, squash=0.55, sink=0.4 * s, dens_tau=3.0))
        for i in range(7):                                    # stem: crater -> cap
            z = (0.5 + i * 1.5) * s
            objs.append(puff(pos + Vector((rs.normal(0, 0.3) * s, rs.normal(0, 0.3) * s, z)), frame + 1 + i,
                             rs.uniform(8, 12), 0.5 * s, rs.uniform(1.3, 2.0) * s * (1 + 0.15 * i), 1.0 * s,
                             DUST_BROWN if i < 3 else DIRTY_SMOKE, 0.9, emit0=3.0 if i == 0 else 0.0, emit_decay=0.08,
                             seed=rs.uniform(0, 100), vel=(0, 0, 3.0 * s), expand_tau=0.9, squash=1.4,
                             dens_tau=4.0, rise_tau=2.5))
        for i in range(int(10 + 4 * s)):                      # cap: the thrown column spreading out on top
            a = rs.uniform(0, 6.28); r = rs.uniform(0.3, 1.6) * s
            zc = rs.uniform(1.0, 3.0) * s
            objs.append(puff(pos + Vector((math.cos(a) * r, math.sin(a) * r, zc)),
                             frame + 1 + rs.integers(0, 3), rs.uniform(9, 14), 0.7 * s, rs.uniform(2.6, 4.2) * s,
                             rs.uniform(1.0, 3.5) * s, DUST_BROWN if i % 3 else DIRTY_SMOKE, 0.42,
                             emit0=3.0 if i < 2 else 0.0, emit_decay=0.06, seed=rs.uniform(0, 100),
                             vel=(math.cos(a) * 7 * s, math.sin(a) * 7 * s, rs.uniform(5, 11) * s), expand_tau=1.4,
                             dens_tau=2.6, rise_tau=2.0, sink=2.5 * s))
        # sand thrown up in a cone (fast grains), clods, a rain of fine sand
        n = int(5000 * s)
        dirs = _cone(rs, n, 40, up=True)
        # jets: ejecta come out in a handful of preferred directions (streaky fountain, not a smooth cone)
        jets = _cone(rs, 9, 35, up=True)
        pick = rs.integers(0, 9, n)
        dirs = dirs * 0.45 + jets[pick] * 0.55
        dirs /= np.linalg.norm(dirs, axis=1)[:, None]
        sp = rs.uniform(5, 30, n) * s ** 0.5
        _emit('sand', np.repeat([tuple(pos)], n, 0) + rs.normal(0, 0.3 * s, (n, 3)) * [1, 1, 0.3], dirs * sp[:, None],
              t0, rs.uniform(1.5, 4.5, n), rs.uniform(0.3, 1.5, n), rs.uniform(0.012, 0.04, n),
              floor=pos.z - 0.05)
        n = int(160 * s)
        dirs = _cone(rs, n, 50, up=True)
        _emit('clod', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(5, 18, n)[:, None] * s ** 0.5, t0,
              rs.uniform(3, 6, n), 0.15, rs.uniform(0.03, 0.12, n) * s ** 0.5, floor=pos.z + 0.02)
        scorch(pos, frame, 2.2 * s)
    elif surface == 'water':
        objs += flash(pos + Vector((0, 0, 0.3)), frame, 1e5 * s, 0.6 * s, 1)
        # The white water column (15-25 m for a 105 mm round, 4-6 m wide) is built from dense white blobs and
        # droplets - real geometry that stays white and opaque - rising for ~1.5 s, hanging, then collapsing in
        # streaks; volumes are used only for the fine mist around it (albedo ~0.97, thin).
        H = 20.0 * s ** 0.6
        v_top = math.sqrt(2 * G * H) * 1.08
        n = int(40000 * s)                                    # column bulk: blobs 5-22 cm, dense core, ragged edge
        r_base = np.minimum(np.abs(rs.normal(0, 1.0, n)), 2.6) * 0.9 * s ** 0.5
        a = rs.uniform(0, 6.28, n)
        p0 = np.column_stack([pos.x + np.cos(a) * r_base, pos.y + np.sin(a) * r_base, np.full(n, pos.z)])
        frac = rs.uniform(0.15, 1.0, n) ** 0.5                # most of the water does not reach the top
        # the column is a bundle of jets of different strength and lean -> a lumpy, fingered silhouette
        nj = 7
        jet = rs.integers(0, nj, n)
        j_speed = rs.uniform(0.75, 1.1, nj); j_lean = rs.normal(0, 1.4, (nj, 2))
        vz = v_top * frac * j_speed[jet]
        # the base flares a little; the fastest water at the top fans out into a ragged crown that falls in curtains
        vh = 0.3 + 0.8 * (r_base / (2.0 * s ** 0.5)) + 3.0 * frac ** 4 * rs.uniform(0.2, 1.0, n)
        v = np.column_stack([np.cos(a) * vh + j_lean[jet, 0] * frac, np.sin(a) * vh + j_lean[jet, 1] * frac, vz]) \
            + rs.normal(0, 0.35, (n, 3))
        _emit('spray', p0, v, t0 + rs.uniform(0, 0.3, n), rs.uniform(3.5, 6.0, n), rs.uniform(0.04, 0.15, n),
              rs.uniform(0.05, 0.22, n) * s ** 0.4, floor=pos.z - 0.2)
        n = int(9000 * s)                                     # droplets: the ragged edge and the falling streaks
        dirs = _cone(rs, n, 16, up=True)
        sp = rs.uniform(6, v_top * 1.05, n)
        _emit('water', np.repeat([tuple(pos)], n, 0) + rs.normal(0, 0.9 * s, (n, 3)) * [1, 1, 0.1],
              dirs * sp[:, None], t0 + rs.uniform(0, 0.3, n), rs.uniform(3.0, 6.0, n), rs.uniform(0.1, 0.5, n),
              rs.uniform(0.02, 0.06, n), floor=pos.z - 0.1)
        n = int(2500 * s)                                     # low crown splash all round
        dirs = _cone(rs, n, 70, up=True)
        _emit('spray', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(3, 9, n)[:, None], t0,
              rs.uniform(1.0, 2.2, n), rs.uniform(0.3, 1.0, n), rs.uniform(0.04, 0.12, n), floor=pos.z - 0.1)
        # mist: thin, very white, hangs over and downwind of the column
        for i in range(12):                                   # mist sheath rising with the column, then hanging
            z = H * (0.08 + 0.08 * i)
            objs.append(puff(pos + Vector((rs.normal(0, 0.6), rs.normal(0, 0.6), 1.0)), frame + 1 + i,
                             rs.uniform(5, 8), 1.5 * s, rs.uniform(3.0, 4.5) * s, z, SPRAY_WHITE, 2.2,
                             seed=rs.uniform(0, 100), drift=0.8, expand_tau=0.8, dens_tau=2.2, sink=z * 0.6,
                             rise_tau=0.45))
        for i in range(8):                                    # base surge of mist rolling out over the water
            a = i / 8 * 6.28
            objs.append(puff(pos + Vector((math.cos(a) * 1.5 * s, math.sin(a) * 1.5 * s, 0.8 * s)), frame + 10, 6.0,
                             1.0 * s, 3.5 * s, 0.5, SPRAY_WHITE, 0.35, seed=rs.uniform(0, 100),
                             vel=(math.cos(a) * 7 * s, math.sin(a) * 7 * s, 0), squash=0.5))
        foam_ring(pos, frame, 7.0 * s)
    elif surface == 'craft':
        objs += flash(pos + Vector((0, 0, 0.8)), frame, 8e5 * s, 1.2 * s, 3)
        for i in range(int(6 + 3 * s)):
            a = rs.uniform(0, 6.28); r = rs.uniform(0, 1.5) * s
            objs.append(puff(pos + Vector((math.cos(a) * r, math.sin(a) * r, rs.uniform(0.5, 2.5) * s)),
                             frame + rs.integers(0, 3), rs.uniform(3, 5), 0.8 * s, rs.uniform(2.5, 3.5) * s,
                             rs.uniform(3, 6) * s, (0.05, 0.04, 0.035), 1.2, emit0=rs.uniform(40, 80), emit_decay=0.5,
                             seed=rs.uniform(0, 100), vel=(math.cos(a) * 5, math.sin(a) * 5, 7 * s)))
        for i in range(6):
            objs.append(puff(pos + Vector((rs.normal(0, 1), rs.normal(0, 1), 3 + i)), frame + 6 + i * 2,
                             rs.uniform(12, 20), 1.5 * s, rs.uniform(5, 8) * s, rs.uniform(12, 20), OIL_BLACK, 0.9,
                             emit0=8.0 if i < 2 else 0.0, emit_decay=1.0, seed=rs.uniform(0, 100)))
        n = int(220 * s)
        dirs = _cone(rs, n, 70, up=True)
        _emit('debris', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(6, 22, n)[:, None], t0, rs.uniform(3, 7, n),
              0.2, rs.uniform(0.03, 0.18, n), floor=pos.z - 1.5)
        n = int(2500 * s)
        dirs = _cone(rs, n, 60, up=True)
        _emit('water', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(4, 16, n)[:, None], t0, rs.uniform(1.5, 3.5, n),
              0.6, rs.uniform(0.01, 0.03, n), floor=pos.z - 1.0)
        n = 300
        _emit('spark', np.repeat([tuple(pos)], n, 0), _cone(rs, n, 80, up=True) * rs.uniform(5, 25, n)[:, None], t0,
              rs.uniform(0.3, 1.2, n), 0.8, rs.uniform(0.01, 0.02, n), floor=pos.z - 1.0)
    return objs


def _cone(rs, n, half_angle_deg, up=True, axis=(0, 0, 1)):
    """n unit vectors within a cone around axis."""
    ca = math.cos(math.radians(half_angle_deg))
    z = rs.uniform(ca, 1.0, n)
    a = rs.uniform(0, 2 * math.pi, n)
    r = np.sqrt(1 - z * z)
    v = np.column_stack([r * np.cos(a), r * np.sin(a), z])
    ax = Vector(axis).normalized()
    if (ax - Vector((0, 0, 1))).length > 1e-6:
        R = np.array(ax.to_track_quat('Z', 'Y').to_matrix())
        v = v @ R.T
    return v


def scorch(pos, frame, radius):
    """Dark blast mark on the sand appearing at the burst (thin disc with a soft-edged dark wet-sand material)."""
    mat = bpy.data.materials.get('fx_scorch')
    if mat is None:
        mat, g = new_material('fx_scorch')
        p = g.texcoord('Object')
        r = g.vmath('LENGTH', g.vmath('MULTIPLY', p, (1, 1, 0)))
        n = g.noise(p, 3.0, 5, 0.6)
        a = g.one_minus(g.smooth(0.45, 1.0, g.add(r, g.mul(g.sub(n, 0.5), 0.6))))
        b = g.principled(base=(0.03, 0.028, 0.025), rough=0.75)
        tr = g.node('ShaderNodeBsdfTransparent')
        g.output_material(g.mixshader(g.mul(a, 0.9), tr.outputs[0], b.outputs[0]))
        try:
            mat.blend_method = 'HASHED'
        except Exception as e:
            print('[fx] skipped:', e)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=24, radius=1.0)
    me = bpy.data.meshes.new('fx_scorch'); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new('fx_scorch', me)
    STATE['coll'].objects.link(ob)
    ob.location = Vector(pos) + Vector((0, 0, 0.03))
    for f, sc in ((frame - 1, 0.0), (frame + 2, radius)):
        ob.scale = (sc, sc, 1); ob.keyframe_insert('scale', frame=f)
    return ob


def foam_ring(pos, frame, radius):
    """Expanding ring of white water on the surface after a water burst."""
    mat = bpy.data.materials.get('fx_foam_ring')
    if mat is None:
        mat, g = new_material('fx_foam_ring')
        p = g.texcoord('Object')
        r = g.vmath('LENGTH', g.vmath('MULTIPLY', p, (1, 1, 0)))
        n = g.noise(p, 4.0, 5, 0.6, dist=0.8)
        a = g.mul(g.smooth(0.2, 0.7, g.add(r, g.mul(g.sub(n, 0.5), 0.5))), g.one_minus(g.smooth(0.8, 1.0, r)))
        a = g.mul(a, g.smooth(0.4, 0.6, n))
        a = g.mul(a, g.attr('fade', 'Fac', 'OBJECT'))
        b = g.principled(base=(0.7, 0.7, 0.68), rough=0.7)
        tr = g.node('ShaderNodeBsdfTransparent')
        g.output_material(g.mixshader(a, tr.outputs[0], b.outputs[0]))
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=32, radius=1.0)
    me = bpy.data.meshes.new('fx_foam_ring'); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new('fx_foam_ring', me)
    STATE['coll'].objects.link(ob)
    ob.location = Vector(pos) + Vector((0, 0, 0.08))
    fps = STATE['fps']
    for t, sc, fd in ((-0.05, 0.0, 0.0), (0.2, radius * 0.5, 1.0), (2.0, radius, 0.9), (8.0, radius * 1.6, 0.0)):
        ob.scale = (sc, sc, 1); ob['fade'] = fd
        ob.keyframe_insert('scale', frame=frame + t * fps); ob.keyframe_insert('["fade"]', frame=frame + t * fps)
    return ob


# ======================================================================================================== smoke
def smoke_column(base, f0, f1, kind='oil', rate=None, height=None, spread=1.0, seed=0, prewarm=None, fire=True,
                 dens_scale=1.0):
    """A continuous plume from base between frames f0 and f1, already established at f0.
    kind 'oil' (burning craft / vehicle: black, dense, flame at the base): a dense column emitted every ~0.2 s that
    rises fast, plus the long plume - big puffs every ~0.8 s that keep rising for a minute (150-300 m) while the
    wind (6 m/s) bends them over and they merge into one widening smear downwind (defences.json smoke_dust: black oil
    smoke from burning craft and vehicles).  'white' (phosphorus / steam), 'grass' (grass / brush fire: grey-white,
    low, drifting).  height scales the plume rise; dens_scale thins (< 1) or thickens the smoke (wide shots from
    150 m up: ~0.03 - the long plume is 100+ overlapping 30 m puffs, so it stays opaque down to ~0.1)."""
    fps = STATE['fps']
    rs = _rng(base[0], base[1], seed)
    objs = []
    if kind == 'oil':
        k = (height / 220.0) if height else 1.0
        layers = [  # life, every, r0, r1, rise, rise_tau, dens, emit, prewarm
            dict(life=9.0, every=0.2, r0=1.0, r1=4.5, rise=35 * k, tau=5.0, dens=1.2, emit=5.0, pre=9.0),
            dict(life=70.0, every=0.5, r0=5.0, r1=34.0, rise=220 * k, tau=28.0, dens=0.2, emit=0.0, pre=70.0),
        ]
        if rate:
            layers[0]['every'] = 1.0 / rate
        for L in layers:
            pre = L['pre'] if prewarm is None else min(prewarm, L['pre'])
            t = sec(f0) - pre
            first = True
            while t < sec(f1):
                fb = t * fps
                j = Vector((rs.normal(0, 0.4), rs.normal(0, 0.4), rs.uniform(0, 0.5))) * spread
                start = Vector(base) + j
                if L['life'] > 30:
                    start += Vector((0, 0, 12.0 * spread))            # the plume leaves the top of the column
                objs.append(puff(start, fb, L['life'] * rs.uniform(0.85, 1.15), L['r0'] * spread,
                                 L['r1'] * spread * rs.uniform(0.8, 1.2), L['rise'] * rs.uniform(0.8, 1.2),
                                 OIL_BLACK, L['dens'] * dens_scale, emit0=L['emit'] * rs.uniform(0.6, 1.2), emit_decay=0.22,
                                 seed=rs.uniform(0, 100), drift=1.0,
                                 expand_tau=L['life'] * (0.45 if L['life'] < 30 else 0.22),
                                 dens_tau=L['life'] * 0.7, keys=6 if L['life'] < 30 else 9, rise_tau=L['tau']))
                t += L['every'] * rs.uniform(0.7, 1.3)
        if fire:
            objs += fire_flicker(Vector(base) + Vector((0, 0, 0.6)), f0, f1, size=1.4 * spread, seed=seed)
            embers(base, f0, f1, rate=40 * spread, seed=seed)
        return objs
    cfg = {'white': dict(col=(0.6, 0.6, 0.6), dens=0.5, life=14.0, rise=18.0, r0=1.0, r1=6.0, emit=0.0, every=0.5),
           'grass': dict(col=GRASS_SMOKE, dens=2.5, life=24.0, rise=10.0, r0=3.0, r1=14.0, emit=0.0, every=2.0)}[kind]
    if height:
        cfg['rise'] = height
    if rate:
        cfg['every'] = 1.0 / rate
    prewarm = cfg['life'] if prewarm is None else prewarm
    t = sec(f0) - prewarm
    while t < sec(f1):
        fb = t * fps
        j = Vector((rs.normal(0, 0.4), rs.normal(0, 0.4), rs.uniform(0, 0.5))) * spread
        objs.append(puff(Vector(base) + j, fb, cfg['life'] * rs.uniform(0.8, 1.2), cfg['r0'] * spread,
                         cfg['r1'] * spread * rs.uniform(0.8, 1.2), cfg['rise'] * rs.uniform(0.8, 1.2), cfg['col'],
                         cfg['dens'] * dens_scale, emit0=cfg['emit'] * rs.uniform(0.6, 1.2), emit_decay=0.6,
                         seed=rs.uniform(0, 100), drift=1.0, expand_tau=cfg['life'] * 0.4, dens_tau=cfg['life'] * 0.6,
                         keys=6))
        t += cfg['every'] * rs.uniform(0.7, 1.3)
    return objs


def fire_flicker(pos, f0, f1, size=1.0, seed=0):
    """Flames at the base of a burning wreck: emissive volume tongues re-seeded every few frames + a flickering light."""
    rs = _rng(pos[0], pos[1], seed, 7)
    fps = STATE['fps']
    objs = []
    f = f0 - 12
    while f < f1:
        life = rs.uniform(0.4, 0.9)
        p = Vector(pos) + Vector((rs.normal(0, 0.4) * size, rs.normal(0, 0.4) * size, 0))
        objs.append(puff(p, f, life, 0.45 * size, 0.8 * size, 2.2 * size, (0.1, 0.05, 0.02), 0.22, emit0=14.0,
                         emit_decay=life * 0.7, seed=rs.uniform(0, 100), drift=0.3, squash=1.8, keys=4))
        f += rs.uniform(3, 6)
    ld = bpy.data.lights.new('fx_fire_light', 'POINT')
    ld.color = (1.0, 0.45, 0.15); ld.shadow_soft_size = 0.6 * size + 0.3
    try:
        ld.use_soft_falloff = True
    except Exception as e:
        print('[fx] soft falloff', e)
    ob = bpy.data.objects.new('fx_fire_light', ld)
    STATE['coll'].objects.link(ob)
    ob.location = Vector(pos) + Vector((0, 0, 1.0))
    for f in range(int(f0) - 1, int(f1) + 2, 2):
        ld.energy = _light(70.0) * size * rs.uniform(0.6, 1.2)
        ld.keyframe_insert('energy', frame=f)
    objs.append(ob)
    return objs


def grass_fire_smoke(s0, s1, f0, f1, density=1.0, spacing=70.0, seed=0):
    """Bluff grass fires (smoke_dust.grass_fires): sources along the bluff face between shore positions s0..s1, low
    grey-white smoke drifting SE along and over the bluff on the NW wind.  Needs world (terrain) for placement."""
    import world
    _, _, model = world._data()
    rs = _rng(s0, s1, seed)
    objs = []
    s = s0
    while s < s1:
        ss = np.array([s])
        toe = float(model.prof(ss, 1)[0] + model.prof(ss, 6)[0])
        bw = float(model.prof(ss, 2)[0])
        d = -(toe + bw * rs.uniform(0.25, 0.75))
        x, y = world.shore_xy(s, d)
        z = world.ground_z(float(x), float(y))
        objs += smoke_column((float(x), float(y), z), f0, f1, 'grass', spread=density * rs.uniform(0.8, 1.3),
                             seed=seed + s)
        s += spacing * rs.uniform(0.7, 1.3)
    return objs


# ======================================================================================================== small arms
MG = {'mg42': dict(rate=20.0, v=740.0, flash=1.0), 'mg34': dict(rate=14.0, v=755.0, flash=0.9),
      'rifle': dict(rate=0.6, v=745.0, flash=0.6), 'bar': dict(rate=8.0, v=850.0, flash=0.7)}


def mg_fire(gun, targets, f0, f1, kind='mg42', tracer_every=5, dispersion=1.2, bursts=True, seed=0,
            muzzle_dir=None, flashes=True, impacts=True, water_z=None, times=None, flash_scale=1.0,
            flash_light=1.0):
    """Machine-gun fire from gun (x, y, z) at a list of aim points (cycled through, one per burst), frames f0..f1.
    Rounds fly at the weapon's muzzle velocity; every tracer_every-th is a tracer (streak).  Impacts on water (z near
    water_z) make spouts, on sand puffs.  Returns the list of (frame, impact position, surface) for sound / reactions.
    flash_scale / flash_light: size and light of the muzzle flash (close to the lens: ~0.4 / 0.3).
    times: explicit round frames (e.g. motion.events(gunner, 'mg42_fire') - the animated gunner's own bursts, so the
    flashes, tracers and the gun's shake agree); a gap of more than 0.15 s starts a new burst at the next aim point."""
    import world
    cfg = MG[kind]
    fps = STATE['fps']
    rs = _rng(gun[0], gun[1], f0, seed)
    gun = Vector(gun)
    shots = []
    t = sec(f0)
    ti = 0
    if times is not None:
        prev = None
        aim = Vector(targets[0])
        drift = Vector((0, 0, 0))
        tb = 0.0
        for fr in sorted(times):
            ts = fr / fps
            if prev is None or ts - prev > 0.15:
                aim = Vector(targets[ti % len(targets)]); ti += 1
                drift = Vector((rs.normal(0, 3), rs.normal(0, 3), 0))
                tb = ts
            frac = min(1.0, (ts - tb) / 0.5)
            shots.append((ts, aim + drift * frac + Vector((rs.normal(0, dispersion), rs.normal(0, dispersion), 0))))
            prev = ts
        t = sec(f1)                     # skip the generated bursts below
    while t < sec(f1):
        blen = rs.uniform(0.4, 1.6) if bursts else 1e9
        aim = Vector(targets[ti % len(targets)]); ti += 1
        tb = t
        drift = Vector((rs.normal(0, 3), rs.normal(0, 3), 0))
        while t < min(tb + blen, sec(f1)):
            frac = (t - tb) / max(blen, 1e-3)
            p = aim + drift * frac + Vector((rs.normal(0, dispersion), rs.normal(0, dispersion), 0))
            shots.append((t, p))
            t += 1.0 / cfg['rate']
        t += rs.uniform(0.3, 1.2) if bursts else 0
    events = []
    tr_p, tr_v, tr_t0, tr_life = [], [], [], []
    for i, (ts, p) in enumerate(shots):
        z_g = world.ground_z(p.x, p.y) if 'world' in sys.modules else p.z
        wz = water_z if water_z is not None else bpy.context.scene.get('omaha_sea_z', -100.0)
        on_water = wz > z_g
        hit = Vector((p.x, p.y, max(z_g, wz)))
        dist = (hit - gun).length
        tof = dist / (cfg['v'] * 0.85)
        th = ts + tof
        surf = 'water' if on_water else 'sand'
        events.append((th * fps, hit, surf))
        if i % tracer_every == 0:
            v = (hit - gun).normalized() * cfg['v'] * 0.85
            tr_p.append(tuple(gun + v.normalized() * 2.0)); tr_v.append(tuple(v)); tr_t0.append(ts)
            tr_life.append(tof)
        if impacts:
            impact(hit, th * fps, surf, seed=i)
    if tr_p:
        n = len(tr_p)
        _emit('tracer', np.array(tr_p), np.array(tr_v), np.array(tr_t0), np.array(tr_life), 0.02, 0.04, grav=0.0,
              rand=np.zeros(n))
    if flashes:
        muzzle_flash(gun, (shots[0][1] - gun).normalized() if muzzle_dir is None else muzzle_dir,
                     [ts * fps for ts, _ in shots], kind, scale=flash_scale, light_scale=flash_light)
    return events


def impact(pos, frame, surface='sand', seed=0):
    """A bullet strike: 'water' - a small spout (~1-1.5 m) of droplets; 'sand' - a puff of sand and a little dust;
    'steel' - sparks (use sparks() for a normal)."""
    pos = Vector(pos)
    rs = _rng(pos.x, pos.y, frame, seed)
    t0 = frame / STATE['fps']
    if surface == 'water':
        # a white spike 1-2 m high (v = 4.5-6.3 m/s) of blobs and droplets, a little mist
        n = 140
        dirs = _cone(rs, n, 7, up=True)
        _emit('spray', np.repeat([tuple(pos)], n, 0) + rs.normal(0, 0.04, (n, 3)),
              dirs * rs.uniform(2.5, 6.3, n)[:, None], t0 + rs.uniform(0, 0.06, n), rs.uniform(0.6, 1.3, n), 0.4,
              rs.uniform(0.015, 0.05, n), floor=pos.z - 0.05)
        n = 60
        dirs = _cone(rs, n, 40, up=True)
        _emit('water', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(1.5, 3.5, n)[:, None], t0,
              rs.uniform(0.4, 0.9, n), 0.5, rs.uniform(0.01, 0.025, n), floor=pos.z - 0.05)
        puff(pos + Vector((0, 0, 0.5)), frame, 1.4, 0.15, 0.45, -0.3, SPRAY_WHITE, 2.5, seed=rs.uniform(0, 100),
             vel=(0, 0, 3.0), drift=0.3, squash=2.2, keys=4, expand_tau=0.3, dens_tau=0.5)
    elif surface == 'sand':
        # a spout of sand 0.3-1 m high (grains + small clumps) and a tan puff 0.4-0.8 m across that drifts off
        n = 110
        dirs = _cone(rs, n, 22, up=True)
        _emit('sand', np.repeat([tuple(pos)], n, 0) + rs.normal(0, 0.03, (n, 3)),
              dirs * rs.uniform(1.8, 4.4, n)[:, None], t0, rs.uniform(0.4, 0.9, n), 1.0, rs.uniform(0.012, 0.035, n),
              floor=pos.z - 0.02)
        n = 6
        _emit('clod', np.repeat([tuple(pos)], n, 0), _cone(rs, n, 30, up=True) * rs.uniform(1.5, 3.0, n)[:, None], t0,
              0.6, 0.3, rs.uniform(0.015, 0.03, n), floor=pos.z + 0.01)
        puff(pos + Vector((0, 0, 0.25)), frame, 2.4, 0.15, rs.uniform(0.4, 0.8), 0.5, IMPACT_TAN, 5.0,
             seed=rs.uniform(0, 100), vel=(0, 0, 2.5), drift=0.6, keys=4, expand_tau=0.35, dens_tau=0.9, sink=0.2)
    elif surface == 'steel':
        sparks(pos, (0, 0, 1), frame, n=40, seed=seed)


def sparks(pos, normal, frame, n=60, speed=12.0, seed=0):
    """Bullet strike on steel: a fan of incandescent sparks cooling as they fly."""
    rs = _rng(pos[0], pos[1], frame, seed, 3)
    dirs = _cone(rs, n, 70, axis=normal)
    _emit('spark', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(0.3, 1.0, n)[:, None] * speed,
          frame / STATE['fps'], rs.uniform(0.15, 0.6, n), 0.6, rs.uniform(0.004, 0.009, n), floor=pos[2] - 3)


def muzzle_flash(pos, direction, frames, kind='mg42', light=True, scale=1.0, light_scale=1.0):
    """Muzzle flashes at the given (fractional) frames.  MG 42: a broad star-shaped flash from the muzzle booster;
    rifle: a smaller cone.  Each frame shows the brightest shot falling in it (one-frame flashes, random shape)."""
    fps = STATE['fps']
    cfg = MG.get(kind, MG['mg42'])
    d = Vector(direction).normalized()
    mesh = _flash_mesh(kind)
    ob = bpy.data.objects.new('fx_muzzle', mesh)
    STATE['coll'].objects.link(ob)
    ob.location = Vector(pos)
    q = d.to_track_quat('Z', 'Y')
    ob.rotation_mode = 'QUATERNION'
    ld = None
    if light:
        ld = bpy.data.lights.new('fx_muzzle_light', 'POINT')
        ld.color = (1.0, 0.7, 0.35); ld.shadow_soft_size = 0.1
        try:
            ld.use_soft_falloff = True
        except Exception as e:
            print('[fx] soft falloff', e)
        lo = bpy.data.objects.new('fx_muzzle_light', ld)
        STATE['coll'].objects.link(lo)
        lo.location = Vector(pos) + d * 0.3
    on = sorted(set(int(math.floor(f)) for f in frames))
    rs = _rng(pos[0], pos[1], len(on))
    allf = range(min(on) - 1, max(on) + 2) if on else []
    s_on = set(on)
    for f in allf:
        vis = f in s_on
        s = cfg['flash'] * scale * rs.uniform(0.7, 1.25) if vis else 0.0
        ob.scale = (s, s, s * rs.uniform(0.8, 1.3))
        ob.rotation_quaternion = q @ Vector((0, 0, 1)).to_track_quat('Z', 'Y').rotation_difference(
            Vector((0, 0, 1)).to_track_quat('Z', 'Y')) if False else q
        ob.rotation_quaternion = q.copy()
        ob.rotation_quaternion.rotate(Matrix.Rotation(rs.uniform(0, 6.28), 3, d))
        ob.keyframe_insert('scale', frame=f); ob.keyframe_insert('rotation_quaternion', frame=f)
        if ld is not None:
            ld.energy = _light(75.0) * cfg['flash'] * light_scale if vis else 0.0
            ld.keyframe_insert('energy', frame=f)
    import ok
    for idb in [ob] + ([ld] if ld else []):
        for fc in ok.fcurves(idb):
            for kp in fc.keyframe_points:
                kp.interpolation = 'CONSTANT'
    return ob


def _flash_mesh(kind):
    name = f'fx_flash_{kind}'
    me = bpy.data.meshes.get(name)
    if me is not None:
        return me
    mat = bpy.data.materials.get('fx_muzzle_mat')
    if mat is None:
        mat, g = new_material('fx_muzzle_mat')
        p = g.texcoord('Object')
        r = g.vmath('LENGTH', p)
        n = g.noise(p, 6.0, 3, 0.6)
        e = g.node('ShaderNodeEmission')
        g.set(e.inputs['Color'], g.mix(g.smooth(0.1, 0.5, r), (1.0, 0.9, 0.6), (1.0, 0.45, 0.12)))
        g.set(e.inputs['Strength'], g.mul(g.add(0.4, n), g.mul(220.0, g.one_minus(g.smooth(0.0, 0.6, r)))))
        lw = g.node('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
        tr = g.node('ShaderNodeBsdfTransparent')
        g.output_material(g.mixshader(g.smooth(0.15, 0.7, lw.outputs['Facing']), tr.outputs[0], e.outputs[0]))
    bm = bmesh.new()
    if kind in ('mg42', 'mg34'):
        # core + forward cone + 5 radial petals (the MG 42's booster throws a wide, star-like flash)
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.09)
        g2 = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.08, radius2=0.02, depth=0.45)
        for v in g2['verts']:
            v.co.z += 0.25
        for k in range(5):
            a = k / 5 * 2 * math.pi
            g3 = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.035, radius2=0.004, depth=0.22)
            R = Matrix.Rotation(a, 3, 'Z') @ Matrix.Rotation(math.radians(75), 3, 'X')
            for v in g3['verts']:
                v.co = R @ (v.co + Vector((0, 0, 0.11))) + Vector((0, 0, 0.05))
    else:
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.05)
        g2 = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.05, radius2=0.01, depth=0.3)
        for v in g2['verts']:
            v.co.z += 0.16
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    return me


def ejected_cases(pos, right, frames, seed=0):
    """Spent cases thrown to the gun's right for each shot frame (optional detail for close-ups)."""
    rs = _rng(pos[0], pos[1], seed, 9)
    n = len(frames)
    if n == 0:
        return
    r = Vector(right).normalized()
    v = np.array([tuple(r * rs.uniform(2, 4) + Vector((0, 0, rs.uniform(1, 3)))) for _ in range(n)])
    _emit('brass', np.repeat([tuple(pos)], n, 0), v, np.array(frames) / STATE['fps'], 3.0, 0.3, 0.012,
          floor=pos[2] - 0.4)


# ======================================================================================================== craft / ambient
def bow_spray(craft, f0, f1, bow_local=(0.0, 4.5, 0.4), half_beam=1.6, per_frame=160, water_z=None, seed=0):
    """Spray thrown off the bow of a moving craft and a foam wake.  The craft's keyed motion is sampled per frame.
    bow_local: bow point in the craft's local frame (+Y forward)."""
    sc = bpy.context.scene
    rs = _rng(f0, f1, seed, 5)
    fps = STATE['fps']
    prev = None
    wake = []
    for f in range(int(f0) - 2, int(f1) + 1):
        sc.frame_set(f)
        M = craft.matrix_world.copy()
        bow = M @ Vector(bow_local)
        if prev is not None:
            vel = (bow - prev) * fps
            sp = vel.length
            if sp > 0.5:
                fwd = vel.normalized()
                side = fwd.cross(Vector((0, 0, 1))).normalized()
                n = int(per_frame * min(1.0, sp / 5.0))
                sgn = np.where(rs.random(n) < 0.5, -1.0, 1.0)
                pts = np.array(tuple(bow)) + np.outer(sgn * half_beam * rs.uniform(0.3, 1.0, n), tuple(side))
                pts[:, 2] = (water_z if water_z is not None else bow.z - 0.4)
                v = (np.outer(sgn * rs.uniform(1.5, 4.5, n), tuple(side)) + np.outer(rs.uniform(1.5, 5.0, n), (0, 0, 1))
                     + np.outer(rs.uniform(0.2, 0.7, n), tuple(vel)))
                _emit('water', pts, v, f / fps + rs.uniform(0, 1 / fps, n), rs.uniform(0.6, 1.6, n), 0.9,
                      rs.uniform(0.006, 0.025, n), floor=pts[:, 2] - 0.05)
            wake.append((f, M @ Vector((0, -bow_local[1], 0)), M.to_3x3() @ Vector((1, 0, 0))))
        prev = bow
    return wake


def embers(pos, f0, f1, rate=30.0, seed=0, spread=1.0):
    """Glowing embers and grey ash lofted from a fire, rising on the heat and drifting downwind."""
    rs = _rng(pos[0], pos[1], seed, 11)
    t0, t1 = sec(f0) - 3.0, sec(f1)
    n = max(1, int((t1 - t0) * rate))
    p = np.array(tuple(pos)) + rs.normal(0, 0.5 * spread, (n, 3)) * [1, 1, 0.2]
    v = np.column_stack([rs.normal(0, 1.0, n), rs.normal(0, 1.0, n), rs.uniform(2.0, 6.0, n)])
    _emit('ember', p, v, rs.uniform(t0, t1, n), rs.uniform(1.5, 4.0, n), 1.2, rs.uniform(0.006, 0.014, n), grav=-0.15)
    n2 = n
    v2 = np.column_stack([rs.normal(0, 1.0, n2), rs.normal(0, 1.0, n2), rs.uniform(1.0, 4.0, n2)])
    _emit('ash', np.array(tuple(pos)) + rs.normal(0, 0.8 * spread, (n2, 3)) * [1, 1, 0.3], v2, rs.uniform(t0, t1, n2),
          rs.uniform(4, 9, n2), 1.0, rs.uniform(0.004, 0.01, n2), grav=-0.05)


def debris_rain(pos, frame, radius=8.0, n=400, seed=0):
    """A rain of sand, pebbles and fragments falling around pos after a nearby burst (e.g. on a camera position)."""
    rs = _rng(pos[0], pos[1], frame, seed, 13)
    p = np.array(tuple(pos)) + np.column_stack([rs.uniform(-radius, radius, n), rs.uniform(-radius, radius, n),
                                                 rs.uniform(6, 14, n)])
    v = np.column_stack([rs.normal(0, 1, n), rs.normal(0, 1, n), rs.uniform(-6, 0, n)])
    t0 = frame / STATE['fps'] + rs.uniform(0, 1.5, n)
    _emit('sand', p, v, t0, rs.uniform(2.0, 3.5, n), 0.6, rs.uniform(0.004, 0.012, n), floor=pos[2])
    m = n // 6
    _emit('clod', p[:m], v[:m], t0[:m], 3.5, 0.2, rs.uniform(0.02, 0.06, m), floor=pos[2])
