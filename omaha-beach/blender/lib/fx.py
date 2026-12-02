"""fx.py - battle effects for the Omaha film: smoke, explosions, small-arms fire, spray, fire, debris, embers
(Blender 5.0, Cycles).

README
======
    import fx
    fx.init(fps=24, t='06:40')                        # once per scene (materials, node groups, an 'fx' collection);
                                                      # t scales light energies to the overcast (world.light_state)
    ... effect calls ...
    fx.finish()                                       # builds the particle clouds collected by the calls above

Everything is deterministic (seeded by position and frame) and time-parameterised: an effect is defined by its start
frame and evaluated analytically at any frame, so shots can be rendered in any order, on any machine, frame by frame.

ROUND 2 - built against reference frames (LOOK.md; test frames: blender/shots/s2_fx_test.py, one view per effect,
each reviewed beside its reference with tools/compare.py).  What a shot script calls:

  bullet strikes   fx.impact(pos, frame, surface, seed=, direction=, scale=1, mist=True, normal=)
                     'water'              tight white column of distinct drops 0.5-2 m (different every time), low
                                          crown, foam ring, mist that hangs ~1 s          (R7 dday/barge.jpg, R1)
                     'sand' / 'wet_sand'  small dark clod spray 0.25-0.75 m + short grey-brown puff           (R4)
                     'dry_sand'           pale dust puff drifting ~3 s
                     'steel'              sparks about normal=, grey puff, one-frame glint
  machine guns     fx.mg_fire(gun, targets, f0, f1, kind='mg42', walk=True, range_dispersion=2.5, gas=True,
                              receiver=(x, y, z), cases=(x, y, z), right=(x, y, z), times=[frames], water_z=)
                     rounds, tracers (1 in 5: thin white-hot streaks, as long as the round travels while the
                     shutter is open), strikes by surface (water / wet sand / dry sand from the ground and the
                     tide), muzzle flash, gas, cases; walk=True walks a burst from aim point to aim point.
                   fx.muzzle_flash(pos, direction, frames, kind)   R9 dday/mitrailleuse.jpg: a star - long forward
                     tongue + 2-5 side jets, yellow-white core, orange edge, a new shape for every round, and only
                     on the frames whose shutter is open while a round's flash burns (fx.flash_frames: about one
                     frame in four for an MG 42 at 24 fps / 90 degrees); a point light on the gun.
                   fx.muzzle_gas(pos, direction, frames, receiver=)   pale grey gas from muzzle and receiver
                   fx.ejected_cases(pos, right, frames, kind='mg42', forward=)   tumbling brass cylinders; the MG 42
                     drops them from the bottom of the receiver.  NO loose belt links for the MG 34 / 42: the Gurt 34
                     belt does not disintegrate (see ejected_cases) - a departure from the brief, for the record.
  bursts           fx.shell_burst(pos, frame, 'sand' | 'water' | 'craft', calibre=105)
                   fx.mortar_burst(pos, frame, 'sand' | 'water')            # 81 mm, low wide fan
                     sand: flash, dark ejecta column in jets, grey base surge, rain of fine sand, a pale smoke
                     ball that drifts and thins (~12 s); water: white column with a dark core, lower and dirtier
                     in the shallows (depth=), mist, foam ring.
  fire             fx.burning_craft(pos, f0, f1, length=7, beam=2.2, heading_deg=, intensity=1)   R3 spr011.jpg
                     = fx.fire() seats along the hull + fx.fire_sparks + fx.embers + lights + smoke_column('oil')
                   fx.fire(pos, f0, f1, width=1.4, height=2.8, heat=1)      # flames: emission volumes, yellow-white
                     core to orange edge, torn tips, leaning downwind; flickering lights give the glow on wet sand
                     and water, the mirror image comes from the flames themselves
                   fx.smoke_column(base, f0, f1, 'oil' | 'white' | 'grass', dens_scale=, height=)
                     oil smoke is soft-edged, brown-black at the fire, sheared by the wind; never an opaque blob
  smoke veils      fx.smoke_veil(center, f0, f1, length=50, width=18, height=4, tau=0.5, kind='smoke' | 'dust')
                   fx.ground_smoke(s0, s1, d0, d1, f0, f1, amount=1.0)      # a stretch of beach full of veils
                     pale drifting ground smoke that lowers contrast between depth layers (R4, spr017): absorb +
                     emit volumes - no scattering, no noise, the same picture at any sample count.  Put them
                     BETWEEN the layers of a shot.  (world.build(air=dict(smoke=...)) adds even, world-anchored
                     veils; these are the wispy, placed ones.)
  also             fx.sparks, fx.flash, fx.puff, fx.embers, fx.debris_rain, fx.bow_spray, fx.grass_fire_smoke,
                   fx.group(name), fx.scorch, fx.foam_ring, fx.shutter()

Render-time cost (640x360, 24 samples, 4 shared CPU cores, 90 degree shutter, the s2_fx_test set; seconds per frame
with the effect / without - see the table in the round-2 report; the numbers move with the load on the machine):
  the effects are cheap where they are particles or absorb / emit volumes (strikes, tracers, cases, flames, flashes,
  veils: +0-25 %) and expensive where many scattering puffs overlap on screen (a shell burst filling the frame, an
  oil column close up: x1.5-3).  Previews use volume step rate 4 and no volume bounces; finals 1 and >= 4.

How it works
  * Particles (sand grains, clods, droplets, sparks, embers, ash, tracers, cases) are vertices of a few point meshes
    with per-point birth time, initial velocity, drag, size and landing time.  The 'fx_ballistic' geometry-nodes group
    evaluates  x(t) = p0 + vt*t + (v0 - vt)(1 - e^-kt)/k  (linear drag, wind, gravity; buoyant if gravity < 0) at the
    scene time, freezes particles that have landed (water drops vanish instead), and renders them as Cycles point
    clouds (or instanced chunks / cases / streaks).  The point count never changes, so Cycles deformation motion blur
    works on them: under the 90 degree shutter drops and clods are short dashes, not smears.
  * Cycles is switched to ray-marched ('biased') volumes by init(): the unbiased 5.0 path costs ~10 s of sync per
    procedural volume object on CPU (measured: 12 puffs 136 s -> 1 s).
  * Smoke, dust and spray mist are volume puffs: unit icospheres with the shared 'fx_smoke' volume shader, whose
    density / colour / emission / edge softness / noise evolution come from keyed object custom properties (dens,
    age, emit, smoke_col, seed, soft, amb) read with the Attribute node.  Puff motion (rise, expansion, wind drift and
    shear) is keyed from a simple plume model.
  * THE AMBIENT TERM (round 2): pale smoke is pale because the whole overcast lights it and the light scatters many
    times.  Previews render single scattering only, which made white smoke grey-black in round 1.  The puff shader
    now scatters 60 % of its albedo (fire, flashes and the sun still light it) and gives the rest back as emission
    = density x colour x sky brightness: an absorb / emit medium, noise-free, the same at preview and final.  Black
    oil smoke (colour ~0) gets nothing and stays dark.  Finals (>= 4 volume bounces) come out a little brighter in
    thick white smoke than previews; AMB_K is the one number to trim.
  * Flames, muzzle flashes and veils are emission (+ absorption) volumes with procedural shapes in object space:
    nothing is scattered, so they cost a ray march and add no noise.  Flames flow with a keyed time property;
    flashes are re-seeded per round; values that must be constant over a frame's shutter are keyed half a frame
    early with CONSTANT interpolation.
  * Tracers are emissive streaks whose length is the distance flown while the shutter is open (630 m/s x 1/96 s =
    6.5 m at 24 fps / 90 degrees; fx.shutter() reads the scene), 12 mm half-width, excluded from motion blur.
  * All fx lights and emitters are multiplied by the overcast's brightness (init(t=...)), so fire and flashes sit
    the same number of stops over the ambient at any time of the morning.
Sources: forces.json soundPhysics (MG 42 20 rounds/s 'tearing', MG 34 13-15/s), defences.json smoke_dust (grass fires
west of Les Moulins drifting SE on the NW wind; black oil smoke from burning craft and vehicles from ~07:00), weather
(wind NW 10-18 kn).  Tracer colour and ratio (1 in 5) are conventional, not sourced; flash duration (3 ms), drop and
clod sizes, burst heights and smoke lifetimes are judged from the reference frames, not from the record.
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
AMB_K = 0.40                                   # ambient emission of a white puff per unit density and sky brightness
AMB_TINT = (0.88, 0.94, 1.0)                   # the overcast is a little blue (LOOK.md 4)
SHUTTER = 0.25                                 # 90 degrees (LOOK.md 8) when the scene has no motion blur set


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
    def smoke_mat(name, cheap):
        # --- volume puffs (smoke / dust / spray mist / fireball): driven by object custom props
        mat, g = new_material(name)
        A = lambda n, w='Fac': g.attr(n, w, 'OBJECT')
        p = g.texcoord('Object')
        seed = A('seed'); age = A('age'); dens = A('dens'); emit = A('emit')
        col = A('smoke_col', 'Color')
        r = g.vmath('LENGTH', p)
        # billowing noise (4-D: evolves with age); coarse lobes + fine wisps; edges eroded by the noise
        pv = g.vmath('ADD', p, g.combxyz(seed, g.mul(seed, 1.7), 0.0))
        n1 = g.noise(pv, 1.6, 1 if cheap else 2, 0.5, dist=0.6, dims='4D', w=g.add(g.mul(age, 0.35), seed))
        n2 = g.noise(pv, 3.6, 2 if cheap else 4, 0.55, dist=0.3, dims='4D', w=g.add(g.mul(age, 0.8), g.mul(seed, 3.0)))
        # the fine erosion is what makes a hard-edged puff a cauliflower; a soft-edged one does not show it
        n3 = 0.5 if cheap else g.noise(pv, 11.0, 3, 0.5, dims='4D', w=g.add(g.mul(age, 1.5), seed))
        # cauliflower: big lobes push the surface in and out, smaller billows on them, fine erosion at the edge
        shape = g.add(g.mul(g.one_minus(r), 1.1), g.mul(g.sub(n1, 0.5), 2.6))
        shape = g.add(shape, g.mul(g.sub(n2, 0.5), 1.2))
        shape = g.sub(g.add(shape, g.mul(g.sub(n3, 0.5), 0.35)), 0.38)
        # edge softness per puff ('soft': 0.12 = cauliflower, 0.5 = soft haze); round 2: oil smoke and mist are soft
        d = g.smooth(0.0, g.mx(A('soft'), 0.02), shape)
        d = g.mul(d, g.one_minus(g.smooth(0.8, 1.0, r)))
        dfin = g.mul(d, dens)
        # fire / incandescence: core of young puffs; colour from temperature
        core = g.smooth(0.25, 0.75, g.add(shape, g.mul(g.sub(n2, 0.5), 0.5)))
        bb = g.node('ShaderNodeBlackbody')
        g.set(bb.inputs['Temperature'], g.add(1450.0, g.mul(core, 1000.0)))
        em_s = g.mul(g.mul(core, emit), 1.0)
        # AMBIENT TERM (round 2): pale smoke, dust and mist are pale because the overcast lights them from all sides and
        # the light scatters many times.  Previews render volumes with single scattering only, which turns white smoke
        # grey-black.  So 60 % of the albedo is scattered (fire, flashes and the sun still light the smoke) and the
        # rest is given back as emission  density * colour * sky brightness ('amb', set by puff()) - an absorb / emit
        # medium that Cycles integrates without noise, the same at preview and at final quality.  Black oil smoke
        # (colour ~0) gets nothing and stays dark.
        amb = A('amb')
        amb_c = g.vscale(g.mix(1.0, col, AMB_TINT, blend='MULTIPLY'), g.mul(dfin, amb))
        em_c = g.vmath('ADD', g.vscale(bb.outputs[0], em_s), amb_c)
        pvn = g.node('ShaderNodeVolumePrincipled')
        g.set(pvn.inputs['Color'], g.vscale(col, 0.6))
        g.set(pvn.inputs['Density'], dfin)
        g.set(pvn.inputs['Anisotropy'], 0.35)
        g.set(pvn.inputs['Emission Strength'], 1.0)
        g.set(pvn.inputs['Emission Color'], em_c)
        try:
            # Cycles: absorption = density * (1 - colour) * (1 - sqrt(absorption colour)); black = everything that is
            # not scattered is absorbed, so the extinction is the density whatever the smoke's colour
            g.set(pvn.inputs['Absorption Color'], (0.0, 0.0, 0.0))
        except Exception as e:
            print('[fx] skipped:', e)
        g.output_material(volume=pvn.outputs[0])
        return mat
    M['smoke'] = smoke_mat('fx_smoke', False)
    M['smoke_soft'] = smoke_mat('fx_smoke_soft', True)     # soft-edged puffs: half the noise, same look
    # --- flash (emissive core)
    mat, g = new_material('fx_flash')
    A = lambda n, w='Fac': g.attr(n, w, 'OBJECT')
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
    # tracer: a thin white-hot streak with an orange cast (emission only; the halo is made by the grade's halation)
    mat, g = new_material('fx_tracer')
    e = g.node('ShaderNodeEmission')
    g.set(e.inputs['Color'], (1.0, 0.50, 0.16))
    age = g.attr('age')
    # full strength for the camera only: seen directly a tracer is a white-hot line, but in daylight it does not
    # light the beach (to the other rays it is 3 % as bright - a faint glint in standing water, no orange wash)
    lp = g.node('ShaderNodeLightPath')
    cam_k = g.madd(lp.outputs['Is Camera Ray'], 0.97, 0.03)
    g.set(e.inputs['Strength'], g.mul(g.mul(_light(900.0), cam_k), g.one_minus(g.smooth(0.85, 1.0, age))))
    g.output_material(e.outputs[0])
    M['tracer'] = mat
    # --- round 2 particle materials
    M['wetsand'] = pmat('fx_wetsand', ((0.035, 0.032, 0.028), (0.085, 0.078, 0.066)), 0.45)
    M['dust'] = pmat('fx_dustgrain', ((0.30, 0.27, 0.22), (0.44, 0.40, 0.33)), 0.9)
    M['case'] = pmat('fx_case', ((0.42, 0.27, 0.09), (0.55, 0.38, 0.14)), 0.28)
    try:
        M['case'].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 1.0
    except Exception as e:
        print('[fx] skipped:', e)
    # fine drops (bullet-strike mist, spindrift): white, a little self-lit (dense spray scatters the sky light)
    mat, g = new_material('fx_mist')
    b = g.principled(base=(0.9, 0.91, 0.92), rough=0.5)
    tr = g.node('ShaderNodeBsdfTranslucent'); g.set(tr.inputs['Color'], (0.9, 0.91, 0.92))
    em = g.node('ShaderNodeEmission')
    g.set(em.inputs['Color'], AMB_TINT); g.set(em.inputs['Strength'], _light(0.22))
    g.output_material(g.addshader(g.mixshader(0.5, b.outputs[0], tr.outputs[0]), em.outputs[0]))
    M['mist'] = mat
    M['flame'] = _flame_material()
    M['mflash'] = _mflash_material()
    M['veil'] = _veil_material()
    STATE['mats'] = M
    return M


def _flame_material():
    """Flames (round 2, reference R3): an emission-only volume in a box.  Object coordinates: x, y in -1..1 across,
    z -1 (base) .. 1 (tip).  Tongues of noise flow upward with the keyed object property 't' (seconds); the flame is
    wide and solid at the base, torn into detached sheets toward the tip; yellow-white core, orange edge.
    Emission only: no scattering is sampled, so the flames are noise-free and cost a ray march of the box.
    Object properties: t, seed, heat (emission scale), tall (0..1: how much of the box the flame fills)."""
    mat, g = new_material('fx_flame')
    A = lambda n, w='Fac': g.attr(n, w, 'OBJECT')
    p = g.texcoord('Object')
    t = A('t'); seed = A('seed'); heat = A('heat')
    x, y, z = g.sepxyz(p)
    h = g.clamp01(g.madd(z, 0.5, 0.5))
    # the noise field moves up (its coordinate moves down) and evolves; the fine one moves faster
    q1 = g.vmath('ADD', g.vmath('MULTIPLY', p, (1.0, 1.0, 0.55)), g.combxyz(seed, g.mul(seed, 1.7), g.mul(t, -1.5)))
    n1 = g.noise(q1, 1.25, 2, 0.55, dist=1.1, dims='4D', w=g.add(g.mul(t, 0.6), seed))
    q2 = g.vmath('ADD', g.vmath('MULTIPLY', p, (1.0, 1.0, 0.6)), g.combxyz(g.mul(seed, 3.1), seed, g.mul(t, -3.2)))
    n2 = g.noise(q2, 3.6, 3, 0.6, dist=0.6, dims='4D', w=g.add(g.mul(t, 1.4), seed))
    # the flame leans and wanders: the axis is pushed sideways by slow noise, more with height
    sway = g.noise(g.combxyz(g.mul(t, 0.9), seed, g.mul(z, 0.8)), 1.0, 1, 0.5, out='Color')
    sx, sy, _ = g.sepxyz(sway)
    ax = g.mul(g.sub(sx, 0.5), g.mul(h, 0.9)); ay = g.mul(g.sub(sy, 0.5), g.mul(h, 0.9))
    r = g.vmath('LENGTH', g.combxyz(g.sub(x, ax), g.sub(y, ay), 0.0))
    w = g.mul(0.80, g.one_minus(g.mul(0.72, g.pow(h, 1.25))))             # envelope radius, tapering
    body = g.one_minus(g.div(r, w))
    f = g.add(body, g.mul(g.sub(n1, 0.5), g.madd(h, 2.6, 1.0)))
    f = g.add(f, g.mul(g.sub(n2, 0.5), g.madd(h, 0.9, 0.5)))
    f = g.sub(f, g.madd(g.pow(h, 1.6), 1.25, 0.10))
    inten = g.smooth(0.0, 0.5, f)
    box = g.mx(g.math('ABSOLUTE', x), g.math('ABSOLUTE', y))
    inten = g.mul(inten, g.one_minus(g.smooth(0.82, 1.0, box)))
    inten = g.mul(inten, g.mul(g.one_minus(g.smooth(0.88, 1.0, z)), g.smooth(-1.0, -0.9, z)))
    # colours are kept saturated and the strength low enough that the core lands just under the shoulder: the
    # reference's flames are a deep yellow, not white (AgX bleaches anything brighter)
    colr = g.ramp(inten, [(0.0, (0.80, 0.07, 0.006)), (0.3, (1.0, 0.20, 0.015)), (0.65, (1.0, 0.40, 0.05)),
                          (1.0, (1.0, 0.60, 0.11))])
    e = g.node('ShaderNodeEmission')
    g.set(e.inputs['Color'], colr)
    g.set(e.inputs['Strength'], g.mul(heat, g.pow(inten, 1.6)))
    # a little absorption so a flame in front of the sky has body and one flame hides the next
    ab = g.node('ShaderNodeVolumeAbsorption')
    g.set(ab.inputs['Color'], (0.25, 0.12, 0.05)); g.set(ab.inputs['Density'], g.mul(inten, 0.5))
    g.output_material(volume=g.addshader(e.outputs[0], ab.outputs[0]))
    return mat


def _mflash_material():
    """Muzzle flash (round 2, reference R9): an emission-only volume in a unit sphere, +Z along the bore.  A long
    forward tongue plus two to five side jets whose directions come from a noise over the direction sphere, re-seeded
    for every round (object property 'seed'), so no two flashes are alike; yellow-white inside, orange at the edge.
    Object properties: flash (emission scale, 0 = off), seed."""
    mat, g = new_material('fx_mflash')
    A = lambda n, w='Fac': g.attr(n, w, 'OBJECT')
    p = g.texcoord('Object')
    seed = A('seed'); fl = A('flash')
    sv = g.combxyz(seed, g.mul(seed, 1.3), g.mul(seed, 0.7))
    # the gas does not leave in straight lines: warp the space a little, more away from the muzzle, so the tongues
    # bend and their edges are ragged (R9: torn blotches of flame, not petals)
    warp = g.noise(g.vmath('ADD', g.vscale(p, 2.6), sv), 1.0, 2, 0.6, out='Color')
    pw = g.vmath('ADD', p, g.vscale(g.vmath('SUBTRACT', warp, (0.5, 0.5, 0.5)), g.mul(g.vmath('LENGTH', p), 0.9)))
    rho = g.vmath('LENGTH', pw)
    dirv = g.vmath('NORMALIZE', pw)
    _, _, cz = g.sepxyz(dirv)
    nd = g.noise(g.vmath('ADD', g.vscale(dirv, 1.5), sv), 1.0, 1, 0.5)
    lobe = g.smooth(0.54, 0.68, nd)
    na = g.noise(g.vmath('ADD', sv, (3.3, 1.1, 7.7)), 1.0, 0, 0.5)             # one number per round
    fwd_long = g.pow(g.mx(cz, 0.0), 40.0)
    fwd = g.smooth(0.74, 1.0, cz)
    side = g.mul(g.smooth(-0.25, 0.25, cz), g.one_minus(g.smooth(0.70, 0.93, cz)))
    rmax = g.add(0.05, g.mul(fwd_long, g.madd(na, 0.45, 0.42)))
    rmax = g.add(rmax, g.mul(fwd, 0.15))
    rmax = g.add(rmax, g.mul(g.mul(lobe, side), g.madd(nd, 0.36, 0.08)))
    n3 = g.noise(g.vmath('ADD', g.vscale(p, 9.0), sv), 1.0, 2, 0.6)
    f = g.add(g.one_minus(g.div(rho, rmax)), g.mul(g.sub(n3, 0.5), 0.9))
    inten = g.smooth(0.0, 0.7, f)
    # deep orange where the flame is thin, yellow in the thick of it; the cube of the intensity makes the core many
    # times brighter than the edge, so the core burns out to yellow-white and the edge stays orange
    colr = g.mix(g.smooth(0.25, 0.95, f), (1.0, 0.30, 0.025), (1.0, 0.70, 0.20))
    e = g.node('ShaderNodeEmission')
    g.set(e.inputs['Color'], colr)
    g.set(e.inputs['Strength'], g.mul(fl, g.madd(g.pow(inten, 3.0), 0.92, g.mul(inten, 0.08))))
    g.output_material(volume=e.outputs[0])
    try:
        mat.cycles.volume_step_rate = 0.25             # a small object: fine steps even in previews
    except Exception as ex:
        print('[fx] skipped:', ex)
    return mat


def _veil_material():
    """Ground smoke / dust veils (round 2, reference R4, spr017): wispy absorb + emit air in a unit sphere.  Nothing
    scatters, so Cycles integrates it without noise at any sample count; the 'emission' is the overcast's light on
    pale smoke.  Object properties: dens (extinction per metre at the core), veil_col (colour x sky brightness),
    seed, age (s: the wisps evolve), wisp (0 = an even bank, 1 = torn)."""
    mat, g = new_material('fx_veil')
    A = lambda n, w='Fac': g.attr(n, w, 'OBJECT')
    p = g.texcoord('Object')
    seed = A('seed'); age = A('age'); dens = A('dens'); wisp = A('wisp')
    col = A('veil_col', 'Color')
    r = g.vmath('LENGTH', p)
    pv = g.vmath('ADD', g.vmath('MULTIPLY', p, (1.0, 1.0, 0.45)), g.combxyz(seed, g.mul(seed, 1.7), 0.0))
    n1 = g.noise(pv, 1.3, 3, 0.55, dist=0.9, dims='4D', w=g.add(g.mul(age, 0.06), seed))
    n2 = g.noise(pv, 4.5, 2, 0.5, dist=0.4, dims='4D', w=g.add(g.mul(age, 0.15), g.mul(seed, 2.0)))
    body = g.pow(g.clamp01(g.one_minus(g.mul(r, r))), 1.5)                 # soft ellipsoid, no edge
    tear = g.smooth(0.30, 0.70, g.madd(g.sub(n2, 0.5), 0.5, n1))
    k = g.mul(body, g.mixf(wisp, 1.0, g.mul(tear, 1.6)))
    sig = g.mul(dens, k)
    ab = g.node('ShaderNodeVolumeAbsorption')
    g.set(ab.inputs['Color'], (0.0, 0.0, 0.0)); g.set(ab.inputs['Density'], sig)
    em = g.node('ShaderNodeEmission')
    g.set(em.inputs['Color'], col); g.set(em.inputs['Strength'], sig)
    g.output_material(volume=g.addshader(ab.outputs[0], em.outputs[0]))
    return mat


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
def _emit(cloud, p0, v0, t0, life, k, size, grav=1.0, floor=None, rand=None, die=False):
    """Queue particles into a named cloud.  floor: per-particle z where they stop (None = never); die: they vanish
    there instead of lying on the surface (water drops)."""
    n = len(p0)
    p0 = np.asarray(p0, dtype=np.float64).reshape(n, 3)
    v0 = np.asarray(v0, dtype=np.float64).reshape(n, 3)
    arr = lambda v: np.broadcast_to(np.asarray(v, dtype=np.float64), (n,)).copy()
    t0, life, k, size, grav = arr(t0), arr(life), arr(k), arr(size), arr(grav)
    tland = life.copy() + 10.0
    if floor is not None:
        fl = arr(floor)
        tland = _landing_times(p0, v0, k, grav, fl, life)
        if die:
            life = np.minimum(life, tland + 0.02)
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
    # streak (tracer): unit length along +Z, the head (at the particle) full width, the tail tapering to a point
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.12, radius2=1.0, depth=1.0)
    for v in bm.verts:
        v.co.z -= 0.5
    me = bpy.data.meshes.new('streak')
    bm.to_mesh(me); bm.free()
    st = bpy.data.collections.new('fx_streak')
    bpy.context.scene.collection.children.link(st)
    ob = bpy.data.objects.new('00_streak', me)
    st.objects.link(ob)
    # cartridge cases (7.92 x 57: 57 mm long, 12 mm at the rim; unit radius here, the particle 'size' is the radius)
    cs = bpy.data.collections.new('fx_cases')
    bpy.context.scene.collection.children.link(cs)
    for i in range(8):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=1.0, radius2=0.78, depth=9.5)
        me = bpy.data.meshes.new(f'case_{i}')
        bm.to_mesh(me); bm.free()
        cs.objects.link(bpy.data.objects.new(f'{i:02d}_case', me))
    for vl in bpy.context.scene.view_layers:
        for lc in vl.layer_collection.children:
            if lc.collection in (st, cs):
                lc.exclude = True
    return c


CLOUD_STYLE = {  # cloud -> (material key, chunks? (True | 'streak' | 'case'), stretch)
    'sand': ('sand', False, 0.0), 'clod': ('clod', True, 0.0), 'water': ('water', False, 0.0),
    'spray': ('spray', False, 0.0),
    'spark': ('spark', False, 0.0), 'ember': ('ember', False, 0.0), 'ash': ('ash', False, 0.0),
    'brass': ('brass', True, 0.0), 'debris': ('debris', True, 0.0), 'tracer': ('tracer', 'streak', 1.0 / 48.0),
    # round 2
    'wetsand': ('wetsand', False, 0.0), 'wetclod': ('wetsand', True, 0.0), 'dust': ('dust', False, 0.0),
    'mist': ('mist', False, 0.0), 'case': ('case', 'case', 0.0), 'foam': ('spray', False, 0.0),
}
CLOUD_WIND = {'clod': 0.15, 'brass': 0.15, 'debris': 0.15, 'spark': 0.15, 'wetclod': 0.1, 'case': 0.0, 'tracer': 0.0,
              'wetsand': 0.3, 'spray': 0.5, 'water': 0.6, 'mist': 0.45, 'foam': 0.0}       # share of the wind a particle feels


def shutter(scene=None):
    """The shutter (fraction of a frame) the scene renders with; LOOK.md's 0.25 when motion blur is off."""
    sc = scene or bpy.context.scene
    return float(sc.render.motion_blur_shutter) if sc.render.use_motion_blur else SHUTTER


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
        m[modifier_input_id(ng, 'Wind')] = tuple(_wind() * CLOUD_WIND.get(name, 1.0))
        if use_chunks:
            m[modifier_input_id(ng, 'Use Chunks')] = True
            m[modifier_input_id(ng, 'Chunks')] = {'streak': streak, 'case': bpy.data.collections.get('fx_cases')
                                                  }.get(use_chunks, chunks)
            m[modifier_input_id(ng, 'Stretch')] = stretch
        if name == 'tracer':
            # the streak IS the motion blur of a tracer: its length is what the round travels while the shutter is
            # open (630 m/s x 1/96 s = 6.5 m at 24 fps / 90 degrees), so the object itself is not blurred again
            m[modifier_input_id(ng, 'Stretch')] = shutter() / STATE['fps']
            try:
                ob.cycles.use_motion_blur = False
            except Exception as e:
                print('[fx] skipped:', e)
            ob.visible_shadow = False
        ob.data.materials.append(STATE['mats'][mk])
        out.append(ob)
        print(f'[fx] {name}: {n} particles')
    STATE['clouds'] = {}
    return out


# ======================================================================================================== volume puffs
_PUFF_MESH = {}


def _puff_mesh(soft=False):
    """The unit icosphere of a puff: with the full 'fx_smoke' shader, or - for soft-edged puffs - the cheaper
    'fx_smoke_soft' (overlapping puffs are paid for at every ray-march step, so this is where smoke costs)."""
    key = 'soft' if soft else 'm'
    me = _PUFF_MESH.get(key)
    try:
        ok_ = me is not None and me.name in bpy.data.meshes
    except ReferenceError:
        ok_ = False
    if not ok_:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        me = bpy.data.meshes.new('fx_puff_soft' if soft else 'fx_puff')
        bm.to_mesh(me); bm.free()
        me.materials.append(STATE['mats']['smoke_soft' if soft else 'smoke'])
        _PUFF_MESH[key] = me
    return me


def puff(p0, f_birth, life_s, r0, r1, rise, color, dens0, emit0=0.0, emit_decay=0.4, drift=1.0, seed=0.0,
         expand_tau=None, keys=8, dens_tau=None, vel=None, squash=1.0, f_end=None, rise_tau=None, sink=0.0,
         soft=0.12, amb=1.0, shear=0.0, vel_tau=0.6):
    """One volume puff born at frame f_birth at p0: radius r0 -> r1 (exponential), rises 'rise' metres (buoyant,
    slowing; time constant rise_tau, default 0.35 life), drifts with the wind * drift, settles 'sink' metres by the end
    of its life (dust), density dens0 decaying over life, emission emit0 decaying fast.
    Round 2: soft = edge softness (0.12 billowing cauliflower, 0.4-0.6 soft haze); amb = share of the overcast's
    ambient light the puff gives back (1 = pale smoke stays pale with single scattering, see the 'fx_smoke' shader;
    0 = the round-1 behaviour); shear 0..1 = the wind is that much weaker at the ground than aloft, so a rising
    column leans over and is drawn out downwind; vel = initial velocity (m/s), spent with time constant vel_tau."""
    fps = STATE['fps']
    me = _puff_mesh(soft >= 0.3)
    ob = bpy.data.objects.new('fx_puff', me)
    STATE['coll'].objects.link(ob)
    STATE['puffs'] += 1
    ob['seed'] = float(seed)
    ob['smoke_col'] = list(color)
    ob['soft'] = float(soft)
    ob['amb'] = float(amb) * STATE.get('bright', 1.0) * AMB_K
    expand_tau = expand_tau or life_s * 0.25
    dens_tau = dens_tau or life_s * 0.45
    vel = Vector(vel or (0, 0, 0))
    rt = rise_tau or life_s * 0.35
    f_last = f_birth + life_s * fps
    ts = sorted(set([0.0, 1.0 / fps, 2.0 / fps] + [life_s * (i / keys) ** 1.6 for i in range(1, keys + 1)]))
    for t in ts:
        f = f_birth + t * fps
        r = r0 + (r1 - r0) * (1 - math.exp(-t / expand_tau))
        up = 1 - math.exp(-t / rt)
        z = rise * up
        vfac = (1 - math.exp(-t / vel_tau)) * vel_tau
        # wind: (1 - shear) at the ground, full aloft; integrated along the rise
        wt = t - shear * rt * up if shear else t
        loc = Vector(p0) + _wind() * drift * wt + Vector((0, 0, z - sink * (t / life_s) ** 2)) + vel * vfac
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


# round 2 (reference frames: cold, grey - nothing on the beach is warm brown except rust, blood and fire)
EJECTA_DARK = (0.085, 0.080, 0.072)      # wet sand and HE smoke thrown up by a burst: near black against the sky
DUST_GREY = (0.40, 0.375, 0.33)          # the low dust surge of a burst
SMOKE_PALE = (0.62, 0.62, 0.63)          # the smoke ball that is left and drifts
DUST_PALE = (0.60, 0.56, 0.48)           # dry sand dust (bullet strikes above the tide line)
WET_PUFF = (0.24, 0.225, 0.20)           # the little puff of a strike in wet sand
STEEL_PUFF = (0.40, 0.40, 0.41)          # paint, rust and lead dust off a steel beam
GAS_GREY = (0.52, 0.52, 0.54)            # powder gas at a muzzle
OIL_BASE = (0.10, 0.085, 0.07)           # oil smoke close to the fire: brown-black, takes the fire's light


def mortar_burst(pos, frame, surface='sand', seed=None, calibre=81):
    """A mortar bomb (81 mm; 50 mm with calibre=50): it bursts on the surface, so the fan is low and wide, the
    smoke ball small.  See shell_burst."""
    return shell_burst(pos, frame, surface, calibre, seed, shape='mortar')


def shell_burst(pos, frame, surface='sand', calibre=105, seed=None, shape='shell', depth=None):
    """Artillery / mortar burst.  calibre (mm) scales everything: 81 mm mortar ~0.6, 105 mm 1.0, 150 mm 1.4.
    surface 'sand': a short flash, a dark ejecta column in jets (wet sand grains, clods and dark dust) that falls
    back within ~2 s, a low grey dust surge, a rain of fine sand for some seconds and a pale smoke ball that drifts
    off and thins over ~12 s; 'water': a white column with a dark core (the burst's smoke and, in the shallows, the
    sand of the bed), droplets falling back, mist, a foam ring; 'craft': flash, fireball, black smoke, debris, spray.
    shape 'mortar': a low, wide fan (surface burst) instead of a column.  depth: water depth in metres ('water';
    default: from the world's ground, else deep) - under 1.5 m the column is lower and dirtier."""
    s = {50: 0.35, 81: 0.6, 88: 0.75, 105: 1.0, 150: 1.4}.get(calibre, calibre / 105.0)
    pos = Vector(pos)
    rs = _rng(pos.x, pos.y, frame, seed or 0)
    t0 = sec(frame)
    objs = []
    low = shape == 'mortar'
    P0 = lambda n: np.repeat([tuple(pos)], n, 0)
    if surface == 'sand':
        objs += flash(pos + Vector((0, 0, 0.4 * s)), frame, 3e5 * s, 0.4 * s, 1)     # small: the sand hides most of it
        cone_a = 60 if low else 34
        v_top = (12.0 if low else 18.0) * s ** 0.5
        nj = 9                                               # the ejecta leave in a handful of jets, not a smooth cone
        jets = _cone(rs, nj, cone_a, up=True)
        jw = rs.uniform(0.5, 1.0, nj)
        # 1. the dark column: wet sand grains and clods ...
        n = int(4200 * s)
        pick = rs.integers(0, nj, n)
        dirs = _cone(rs, n, cone_a + 8, up=True) * 0.4 + jets[pick] * 0.6
        dirs /= np.linalg.norm(dirs, axis=1)[:, None]
        sp = v_top * jw[pick] * rs.uniform(0.2, 1.0, n) ** 0.7
        _emit('wetsand', P0(n) + rs.normal(0, 0.25 * s, (n, 3)) * [1, 1, 0.3], dirs * sp[:, None],
              t0 + rs.uniform(0, 0.05, n), rs.uniform(1.5, 4.0, n), rs.uniform(0.3, 1.2, n),
              rs.uniform(0.008, 0.03, n) * s ** 0.3, floor=pos.z - 0.05, die=True)
        n = int(140 * s)
        dirs = _cone(rs, n, cone_a + 14, up=True)
        _emit('wetclod', P0(n), dirs * (rs.uniform(0.3, 1.0, n) * v_top)[:, None], t0, rs.uniform(3, 6, n), 0.15,
              rs.uniform(0.02, 0.09, n) * s ** 0.5, floor=pos.z + 0.02)
        # ... and the dark dust that rides up with each jet and falls back with the sand: a string of puffs along
        # every jet (big and dense at the foot, smaller toward the tip), so the fountain is one ragged dark mass
        # standing on the ground, not separate balls in the air
        npj = 6                                              # (every overlapping puff is paid for at every step)
        for j in range(npj + 1):
            d = Vector(jets[j]) if j < npj else Vector((rs.normal(0, 0.08), rs.normal(0, 0.08), 1.0)).normalized()
            w_j = jw[j] if j < npj else 0.9
            for kk in range(4):
                fr = (kk + 1) / 4.0
                reach = v_top * w_j * fr * 1.3
                objs.append(puff(pos + d * 0.3 * s, frame + 0.4 * kk, 1.5 + 1.3 * fr + rs.uniform(0, 0.4), 0.4 * s,
                                 (2.0 - 1.0 * fr) * rs.uniform(0.7, 1.0) * s, 0.0, EJECTA_DARK, 3.2,
                                 seed=rs.uniform(0, 100), vel=tuple(d * reach), vel_tau=0.5, drift=0.25, soft=0.22,
                                 amb=0.6, sink=(1.0 + 4.5 * fr) * s * (0.6 if low else 1.0), dens_tau=1.0 + 0.5 * fr,
                                 keys=6, squash=1.2, emit0=5.0 if (kk == 0 and j < 3) else 0.0, emit_decay=0.05))
        # 2. the base surge: grey dust rolling out low along the sand
        for i in range(8):
            a = i / 8 * 6.28 + rs.uniform(-0.3, 0.3)
            objs.append(puff(pos + Vector((math.cos(a) * 0.6 * s, math.sin(a) * 0.6 * s, 0.35 * s)), frame + 1,
                             rs.uniform(5, 8), 0.4 * s, rs.uniform(1.8, 2.8) * s, 0.3 * s, DUST_GREY, 0.9,
                             seed=rs.uniform(0, 100), vel=(math.cos(a) * 9 * s, math.sin(a) * 9 * s, 0.4),
                             expand_tau=0.7, squash=0.6, sink=0.3 * s, dens_tau=2.2, soft=0.35, drift=0.6))
        # 3. the pale smoke ball that is left: it swells, drifts on the wind and thins
        for i in range(int(6 + 3 * s)):
            objs.append(puff(pos + Vector((rs.normal(0, 0.5 * s), rs.normal(0, 0.5 * s), rs.uniform(0.8, 2.5) * s)),
                             frame + 2 + rs.integers(0, 5), rs.uniform(9, 15), 0.6 * s, rs.uniform(2.0, 3.4) * s,
                             rs.uniform(2.0, 5.0) * s * (0.6 if low else 1.0), SMOKE_PALE, 1.3,
                             seed=rs.uniform(0, 100),
                             vel=(rs.normal(0, 2.0), rs.normal(0, 2.0), rs.uniform(2, 6) * s * (0.5 if low else 1.0)),
                             expand_tau=1.6, dens_tau=5.0, rise_tau=3.0, soft=0.3, shear=0.5))
        # 4. the rain of fine sand
        n = int(2500 * s)
        dirs = _cone(rs, n, cone_a, up=True)
        _emit('sand', P0(n) + rs.normal(0, 0.3 * s, (n, 3)) * [1, 1, 0.2],
              dirs * (v_top * rs.uniform(0.6, 1.2, n))[:, None], t0 + rs.uniform(0, 0.08, n), rs.uniform(3.0, 6.0, n),
              rs.uniform(1.0, 2.5, n), rs.uniform(0.004, 0.012, n), floor=pos.z - 0.03, die=True)
        scorch(pos, frame, 1.8 * s)
    elif surface == 'water':
        if depth is None:
            depth = 3.0
            if 'world' in sys.modules:
                try:
                    depth = pos.z - float(sys.modules['world'].ground_z(pos.x, pos.y))
                except Exception as e:
                    print('[fx] water depth unknown:', e)
        shallow = depth < 1.5
        objs += flash(pos + Vector((0, 0, 0.3)), frame, 1e5 * s, 0.35 * s, 1)
        # The white column (15-25 m for a 105 mm round in deep water, about half that in the shallows) is a
        # bundle of jets: white blobs and droplets (geometry: stays white, collapses in streaks) inside a soft white
        # mist sheath, round a dark core - the burst's smoke and the sand of the bed.
        H = (11.0 if shallow else 20.0) * s ** 0.6 * (0.55 if low else 1.0)
        v_top = math.sqrt(2 * G * H) * 1.08
        spread = 1.9 if low else 1.0
        nj = 7                                                # jets of different strength and lean: a fingered top
        j_speed = rs.uniform(0.7, 1.1, nj); j_lean = rs.normal(0, 1.4 * spread, (nj, 2))
        # the body of the column is white water so finely broken that it is a cloud: a string of dense white puffs
        # along every jet (round 1 built it from thousands of 5-20 cm spheres, which read as a bead curtain) ...
        npj = 5                                              # (every overlapping puff is paid for at every step)
        for j in range(npj + 1):
            stem = j == npj                                   # the middle of the column: in the shallows it is
            if not stem:                                      # grey with the sand and smoke it carries up
                d = Vector((j_lean[j, 0] * 0.12, j_lean[j, 1] * 0.12, 1.0)).normalized(); w_j = j_speed[j]
            else:
                d = Vector((rs.normal(0, 0.05), rs.normal(0, 0.05), 1.0)).normalized(); w_j = 1.0
            for kk in range(3):
                fr = (kk + 1) / 3.0
                objs.append(puff(pos + Vector((rs.normal(0, 0.4 * s), rs.normal(0, 0.4 * s), 0.3)), frame + 0.6 * kk,
                                 2.2 + 1.6 * fr + rs.uniform(0, 0.5), 0.6 * s,
                                 (2.3 - 1.1 * fr) * rs.uniform(0.75, 1.0) * s * spread ** 0.5, 0.0,
                                 (0.36, 0.34, 0.31) if (stem and shallow) else SPRAY_WHITE, 3.5,
                                 seed=rs.uniform(0, 100), vel=tuple(d * (v_top * w_j * fr * 1.25)), vel_tau=0.55,
                                 drift=0.3, soft=0.25, sink=H * 0.55 * fr, dens_tau=1.3 + 0.6 * fr, keys=6,
                                 squash=1.5))
        # ... with blobs and droplets only as its ragged fringe and the streaks that fall out of it
        n = int(5000 * s)
        r_base = np.minimum(np.abs(rs.normal(0, 1.0, n)), 2.6) * 0.8 * s ** 0.5 * spread
        a = rs.uniform(0, 6.28, n)
        p0 = np.column_stack([pos.x + np.cos(a) * r_base, pos.y + np.sin(a) * r_base, np.full(n, pos.z)])
        frac = rs.uniform(0.15, 1.0, n) ** 0.5                # most of the water does not reach the top
        jet = rs.integers(0, nj, n)
        vz = v_top * frac * j_speed[jet]
        vh = (0.3 + 0.8 * (r_base / (2.0 * s ** 0.5)) + 3.0 * frac ** 4 * rs.uniform(0.2, 1.0, n)) * spread
        v = np.column_stack([np.cos(a) * vh + j_lean[jet, 0] * frac, np.sin(a) * vh + j_lean[jet, 1] * frac, vz]) \
            + rs.normal(0, 0.35, (n, 3))
        _emit('spray', p0, v, t0 + rs.uniform(0, 0.3, n), rs.uniform(3.5, 6.0, n), rs.uniform(0.15, 0.5, n),
              (0.010 + 0.035 * rs.random(n) ** 2.5) * s ** 0.4, floor=pos.z - 0.2, die=True)
        n = int(5000 * s)                                     # droplets: the ragged edge and the falling streaks
        dirs = _cone(rs, n, 16 * spread, up=True)
        sp = rs.uniform(6, v_top * 1.05, n)
        _emit('water', P0(n) + rs.normal(0, 0.9 * s, (n, 3)) * [1, 1, 0.1],
              dirs * sp[:, None], t0 + rs.uniform(0, 0.3, n), rs.uniform(3.0, 6.0, n), rs.uniform(0.3, 0.9, n),
              rs.uniform(0.005, 0.016, n), floor=pos.z - 0.1, die=True)
        n = int(1200 * s)                                     # low crown splash all round
        dirs = _cone(rs, n, 70, up=True)
        _emit('spray', P0(n), dirs * rs.uniform(3, 9, n)[:, None], t0,
              rs.uniform(1.0, 2.2, n), rs.uniform(0.3, 1.0, n), rs.uniform(0.01, 0.035, n), floor=pos.z - 0.1, die=True)
        # the dark core: the burst's smoke and the bed's sand, inside the lower half of the white for ~2 s
        for i in range(5 if shallow else 3):
            objs.append(puff(pos + Vector((rs.normal(0, 0.2 * s), rs.normal(0, 0.2 * s), 0.4 + 0.3 * i * s)),
                             frame + 0.5 * i, rs.uniform(1.8, 2.6), 0.4 * s, rs.uniform(0.8, 1.2) * s, 0.0, EJECTA_DARK,
                             3.0 if shallow else 1.8, seed=rs.uniform(0, 100),
                             vel=(rs.normal(0, 0.6), rs.normal(0, 0.6), v_top * (0.2 + 0.15 * i)), vel_tau=0.55,
                             sink=H * 0.2, soft=0.3, amb=0.5, drift=0.3, dens_tau=1.0, keys=6, squash=1.6))
        n = int((2000 if shallow else 600) * s)               # sand and mud from the bed in the middle jets
        dirs = _cone(rs, n, 12 * spread, up=True)
        _emit('wetsand', P0(n) + rs.normal(0, 0.3 * s, (n, 3)) * [1, 1, 0.1],
              dirs * (v_top * rs.uniform(0.25, 0.7, n))[:, None], t0 + rs.uniform(0, 0.15, n), rs.uniform(2.0, 4.0, n),
              rs.uniform(0.3, 1.0, n), rs.uniform(0.006, 0.02, n), floor=pos.z - 0.1, die=True)
        # mist: the white sheath rising with the column, then hanging and drifting downwind
        for i in range(7):
            z = H * (0.1 + 0.13 * i)
            objs.append(puff(pos + Vector((rs.normal(0, 0.6), rs.normal(0, 0.6), 1.0)), frame + 1 + 2 * i,
                             rs.uniform(5, 8), 1.2 * s, rs.uniform(2.6, 3.8) * s * spread ** 0.5, z, SPRAY_WHITE, 1.5,
                             seed=rs.uniform(0, 100), drift=0.8, expand_tau=0.8, dens_tau=2.2, sink=z * 0.6,
                             rise_tau=0.45, soft=0.35))
        for i in range(8):                                    # base surge of mist rolling out over the water
            a = i / 8 * 6.28
            objs.append(puff(pos + Vector((math.cos(a) * 1.5 * s, math.sin(a) * 1.5 * s, 0.8 * s)), frame + 10, 6.0,
                             1.0 * s, 3.5 * s, 0.5, SPRAY_WHITE, 0.35, seed=rs.uniform(0, 100),
                             vel=(math.cos(a) * 7 * s, math.sin(a) * 7 * s, 0), squash=0.5, soft=0.4))
        foam_ring(pos, frame, 7.0 * s * (0.7 if shallow else 1.0))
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


def foam_ring(pos, frame, radius, life=8.0, lift=0.08):
    """Expanding ring of white water on the surface after a water burst (life: seconds until it has faded; a bullet
    strike's ring: radius ~0.45, life ~1.4).  A flat disc 'lift' metres above pos - right on still or shallow water,
    approximate in a seaway."""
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
    ob.location = Vector(pos) + Vector((0, 0, lift))
    fps = STATE['fps']
    k = life / 8.0
    ob.rotation_euler = (0.0, 0.0, (pos[0] * 12.9898 + pos[1] * 78.233) % 6.283)     # no two rings alike
    for t, sc, fd in ((-0.05, 0.0, 0.0), (0.2 * k, radius * 0.5, 1.0), (2.0 * k, radius, 0.9), (8.0 * k, radius * 1.6, 0.0)):
        ob.scale = (sc, sc, 1); ob['fade'] = fd
        ob.keyframe_insert('scale', frame=frame + t * fps); ob.keyframe_insert('["fade"]', frame=frame + t * fps)
    ob.visible_shadow = False
    return ob


# ======================================================================================================== smoke
def smoke_column(base, f0, f1, kind='oil', rate=None, height=None, spread=1.0, seed=0, prewarm=None, fire=True,
                 dens_scale=1.0, plume=True):
    """A continuous plume from base between frames f0 and f1, already established at f0.
    kind 'oil' (burning craft / vehicle; flames at the base unless fire=False): three layers - a column emitted
    every ~0.2 s that rises fast, a low dark-grey bank rolled out downwind of the wreck (round 2), and the long
    plume - big puffs every ~0.5 s that keep rising for a minute (150-300 m) while the wind (6 m/s) bends them over
    and they merge into one widening smear downwind (defences.json smoke_dust: black oil smoke from burning craft
    and vehicles).  All soft-edged and sheared by the wind.  'white' (phosphorus / steam), 'grass' (grass / brush fire: grey-white,
    low, drifting).  height scales the plume rise; dens_scale thins (< 1) or thickens the smoke (wide shots from
    150 m up: ~0.03 - the long plume is 70 overlapping 30 m puffs, so it stays opaque down to ~0.1).
    plume=False leaves the long plume out: a camera on the beach looking along the sand does not see it, and its
    big overlapping puffs are the most expensive part of the column (see README: costs)."""
    fps = STATE['fps']
    rs = _rng(base[0], base[1], seed)
    objs = []
    if kind == 'oil':
        k = (height / 220.0) if height else 1.0
        # Round 2 (reference R3 / LOOK.md 9): oil smoke is soft-edged and never an opaque blob - a brown-black base
        # that takes the fire's light, a dark grey column you can still see the sky through at its edges, and a
        # long thin plume; the wind is weaker at the ground than aloft, so the column leans and is drawn out.
        layers = [  # life, every, r0, r1, rise, rise_tau, dens, emit, prewarm, colour, edge softness, wind shear
            dict(life=9.0, every=0.3, r0=1.2, r1=4.6, rise=35 * k, tau=5.0, dens=0.75, emit=1.2, pre=9.0,
                 col=OIL_BASE, soft=0.45, shear=0.6, amb=0.6),
            # the smoke that does not get away: rolled out low and downwind of the wreck, a dark grey bank a few
            # metres deep (the background of reference R3)
            dict(life=6.5, every=0.4, r0=1.4, r1=4.8, rise=8 * k, tau=4.0, dens=0.7, emit=0.0, pre=6.5,
                 col=OIL_BASE, soft=0.5, shear=0.3, amb=0.8),
            dict(life=70.0, every=1.0, r0=6.0, r1=38.0, rise=220 * k, tau=28.0, dens=0.16, emit=0.0, pre=70.0,
                 col=OIL_BLACK, soft=0.5, shear=0.5, amb=1.0),
        ][:3 if plume else 2]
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
                                 L['col'], L['dens'] * dens_scale, emit0=L['emit'] * rs.uniform(0.6, 1.2),
                                 emit_decay=0.22, seed=rs.uniform(0, 100), drift=1.0,
                                 expand_tau=L['life'] * (0.45 if L['life'] < 30 else 0.22),
                                 dens_tau=L['life'] * 0.7, keys=6 if L['life'] < 30 else 9, rise_tau=L['tau'],
                                 soft=L['soft'], shear=L['shear'], amb=L['amb']))
                t += L['every'] * rs.uniform(0.7, 1.3)
        if fire:
            objs += globals()['fire'](Vector(base) + Vector((0, 0, 0.2)), f0, f1, width=1.6 * spread,
                                      height=3.0 * spread, seed=seed)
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


def _flame_box():
    me = bpy.data.meshes.get('fx_flame_box')
    if me is None:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2.0)
        me = bpy.data.meshes.new('fx_flame_box')
        bm.to_mesh(me); bm.free()
        me.materials.append(STATE['mats']['flame'])
    return me


FLAME_K = 2.3           # emission per metre of flame core at heat 1 under an overcast of brightness 1


def fire(pos, f0, f1, width=1.4, height=2.8, seed=0, heat=1.0, flames=3, light=True, sparks=True, lean_deg=16.0,
         light_scale=1.0):
    """Flames standing on pos (the base of the fire) between frames f0 and f1 - reference R3: turbulent sheets,
    yellow-white core, orange edges, torn tips, leaning downwind; flying sparks; a flickering warm light that glows
    on wet sand and water below (the flames themselves are seen in the mirror of the wet sand because they are real
    emitters in the scene).  'flames' overlapping emission volumes (see _flame_material) of about width x height
    metres, each with its own seed, phase and size.  heat scales the brightness (1 = the core burns out to
    yellow-white at the beach exposure).  Stateless: the flame field is a function of the scene time.
    Cost: one ray-marched box per flame, no scattering -> ~+10-25 % of a frame for a craft's fire (see README)."""
    rs = _rng(pos[0], pos[1], seed, 7)
    fps = STATE['fps']
    objs = []
    pos = Vector(pos)
    w = _wind()
    wdir = Vector((w.x, w.y, 0.0))
    wdir = wdir.normalized() if wdir.length > 1e-6 else Vector((1, 0, 0))
    axis = Vector((0, 0, 1)).cross(wdir)                                  # tilt axis: flames lean downwind
    me = _flame_box()
    for i in range(max(1, int(flames))):
        hh = height * rs.uniform(0.65, 1.15) * (1.0 if i == 0 else rs.uniform(0.6, 1.0))
        ww = width * rs.uniform(0.7, 1.1)
        off = Vector((rs.normal(0, 0.28) * width, rs.normal(0, 0.28) * width, 0.0)) if i else Vector((0, 0, 0))
        ob = bpy.data.objects.new('fx_flame', me)
        STATE['coll'].objects.link(ob)
        R = Matrix.Rotation(math.radians(lean_deg * rs.uniform(0.6, 1.3)), 3, axis)
        ob.rotation_euler = R.to_euler()
        ob.scale = (ww * 0.75, ww * 0.75, hh * 0.5)
        ob.location = pos + off + R @ Vector((0, 0, hh * 0.5))
        ob['seed'] = float(rs.uniform(0, 100))
        ob['heat'] = float(heat * FLAME_K * STATE.get('bright', 1.0) * rs.uniform(0.8, 1.2))
        ph = rs.uniform(0, 50)
        for f in (f0 - 2, f1 + 2):                                        # the field flows with the scene time
            ob['t'] = f / fps * rs.uniform(0.95, 1.05) + ph
            ob.keyframe_insert('["t"]', frame=f)
        _linear_keys(ob)
        try:
            ob.cycles.use_motion_blur = False
        except Exception as e:
            print('[fx] skipped:', e)
        ob.visible_shadow = False
        objs.append(ob)
    if light:
        for k in range(2 if width > 1.0 else 1):
            ld = bpy.data.lights.new('fx_fire_light', 'POINT')
            ld.color = (1.0, 0.50, 0.18); ld.shadow_soft_size = 0.35 * width + 0.2
            try:
                ld.use_soft_falloff = True
            except Exception as e:
                print('[fx] soft falloff', e)
            ob = bpy.data.objects.new('fx_fire_light', ld)
            STATE['coll'].objects.link(ob)
            ob.location = pos + Vector((rs.normal(0, 0.3) * width, rs.normal(0, 0.3) * width, height * (0.3 + 0.3 * k)))
            for f in range(int(f0) - 1, int(f1) + 2, 2):
                ld.energy = _light(60.0) * width * height / 2.8 * heat * light_scale * rs.uniform(0.55, 1.25)
                ld.keyframe_insert('energy', frame=f)
            objs.append(ob)
    if sparks:
        fire_sparks(pos + Vector((0, 0, height * 0.3)), f0, f1, rate=14.0 * width * heat, spread=width * 0.4,
                    seed=seed)
    return objs


def _linear_keys(idb):
    import ok
    for fc in ok.fcurves(idb):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
        try:
            fc.extrapolation = 'LINEAR'
        except Exception:
            pass


def fire_sparks(pos, f0, f1, rate=20.0, spread=0.5, seed=0):
    """Flying sparks torn out of a fire: fast, bright, short-lived, carried up and downwind (short streaks under the
    shutter).  Slower glowing embers and ash: embers()."""
    rs = _rng(pos[0], pos[1], seed, 17)
    t0, t1 = sec(f0) - 2.0, sec(f1)
    n = max(1, int((t1 - t0) * rate))
    p = np.array(tuple(pos)) + rs.normal(0, spread, (n, 3)) * [1, 1, 0.6]
    w = _wind()
    v = np.column_stack([rs.normal(w.x * 0.5, 1.6, n), rs.normal(w.y * 0.5, 1.6, n), rs.uniform(2.5, 9.0, n)])
    _emit('ember', p, v, rs.uniform(t0, t1, n), rs.uniform(0.5, 1.8, n), 1.0, rs.uniform(0.004, 0.008, n), grav=0.15)


def burning_craft(pos, f0, f1, length=7.0, beam=2.2, heading_deg=0.0, seed=0, intensity=1.0, smoke=True,
                  smoke_height=None, dens_scale=1.0, prewarm=None, plume=True):
    """A landing craft or vehicle burning (reference R3; defences.json smoke_dust: black oil smoke from burning craft
    and vehicles from ~07:00).  pos: the middle of the burning well / hull at deck height; length x beam: the burning
    area (m); heading_deg: compass heading of the hull's long axis.  Flames in several irregular seats along the
    hull, the biggest off-centre, flying sparks and embers, flickering lights (the glow on the wet sand and water),
    and the oil-smoke column (smoke_column 'oil' without its own fire; plume=False leaves out its long high plume -
    cheaper, and right for a camera on the sand that cannot see it).  intensity scales flame size and heat.
    Returns the objects made.  Call between fx.init() and fx.finish()."""
    rs = _rng(pos[0], pos[1], seed, 23)
    pos = Vector(pos)
    hd = math.radians(heading_deg)
    ax = Vector((math.sin(hd), math.cos(hd), 0.0))
    side = Vector((ax.y, -ax.x, 0.0))
    objs = []
    n = max(2, int(round(length / 1.7)))
    big = int(rs.integers(0, n))
    for i in range(n):
        u = (i + 0.5) / n - 0.5 + rs.uniform(-0.12, 0.12) / n
        q = pos + ax * (u * length) + side * rs.uniform(-0.3, 0.3) * beam
        k = (1.25 if i == big else rs.uniform(0.45, 0.95)) * intensity
        objs += fire(q, f0, f1, width=min(beam, 1.9) * (0.6 + 0.4 * k), height=3.1 * k, seed=seed * 10 + i,
                     heat=0.8 + 0.3 * k, flames=3 if i == big else 2, light=(i == big or i % 2 == 0),
                     light_scale=0.8)
    embers(pos, f0, f1, rate=18 * intensity, seed=seed, spread=length * 0.2)
    if smoke:
        objs += smoke_column(pos + ax * ((big + 0.5) / n - 0.5) * length * 0.5 + Vector((0, 0, 0.8)), f0, f1, 'oil',
                             height=smoke_height, spread=max(0.7, beam / 2.2) * intensity ** 0.5, seed=seed,
                             fire=False, dens_scale=dens_scale, prewarm=prewarm, plume=plume)
    return objs


def fire_flicker(pos, f0, f1, size=1.0, seed=0):
    """(round 1 name, kept for the shots that call it) Flames at the base of a burning wreck: now fire() - the
    emission-volume flames with their flickering lights and sparks - about 1.2 x 2.4 m at size 1."""
    return fire(Vector(pos) - Vector((0, 0, 0.3 * size)), f0, f1, width=1.2 * size, height=2.4 * size, seed=seed + 1)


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


VEIL_SMOKE = (0.47, 0.50, 0.53)          # pale grey-white ground smoke under the overcast (x sky brightness)
VEIL_DUST = (0.46, 0.44, 0.40)           # dust kicked up from dry sand: a little warmer and darker


def smoke_veil(center, f0, f1, length=50.0, width=18.0, height=4.0, tau=0.5, kind='smoke', color=None, seed=0,
               wisp=0.7, speed=0.8, yaw=None):
    """One drifting veil of pale ground smoke or dust (round 2; LOOK.md 3 and 9, references R4 / spr017): a soft,
    torn ellipsoid of absorb + emit air, length x width x height metres, lying along the wind (or yaw, radians from
    +X).  center is where it is at frame f0; it moves with the wind * speed and its wisps slowly change.
    tau: optical depth through its middle across the width - 0.2 a breath of haze, 0.5 half the contrast gone,
    1.5 a wall (use rarely).  kind 'smoke' | 'dust' (colour; or color=(r, g, b) before the sky brightness).
    Put veils BETWEEN depth layers (between the foreground men and the obstacles behind them): that separation is
    what the reference frames have.  Cost: no scattering, no noise; see README for timings."""
    fps = STATE['fps']
    me = bpy.data.meshes.get('fx_veil_ball')
    if me is None:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        me = bpy.data.meshes.new('fx_veil_ball')
        bm.to_mesh(me); bm.free()
        me.materials.append(STATE['mats']['veil'])
    ob = bpy.data.objects.new('fx_veil', me)
    STATE['coll'].objects.link(ob)
    w = _wind()
    ob.scale = (length * 0.5, width * 0.5, height * 0.5)
    ob.rotation_euler = (0.0, 0.0, math.atan2(w.y, w.x) if yaw is None else yaw)
    col = color or (VEIL_DUST if kind == 'dust' else VEIL_SMOKE)
    b = STATE.get('bright', 1.0)
    ob['veil_col'] = [c * b for c in col]
    ob['seed'] = float(seed) * 3.71 % 100.0
    ob['wisp'] = float(wisp)
    # mean of the profile (1 - r^2)^1.5 along a diameter is 0.59; the wisp term averages ~0.8
    ob['dens'] = tau / max(width * 0.59 * (1.0 - 0.2 * wisp), 1e-3)
    for f in (f0 - 1, f1 + 1):
        t = (f - f0) / fps
        ob.location = Vector(center) + Vector((w.x, w.y, 0.0)) * speed * t
        ob['age'] = f / fps
        ob.keyframe_insert('location', frame=f); ob.keyframe_insert('["age"]', frame=f)
    _linear_keys(ob)
    ob.visible_shadow = False
    try:
        ob.cycles.use_motion_blur = False
    except Exception as e:
        print('[fx] skipped:', e)
    return ob


def ground_smoke(s0, s1, d0, d1, f0, f1, amount=1.0, seed=0, kind='smoke', height=(2.0, 6.0), max_veils=18,
                 clear=None):
    """Fill a stretch of beach (shore coordinates: s0..s1 along the shingle, d0..d1 metres seaward of its toe) with
    drifting veils - the pale smoke and dust that separates the depth layers of the reference frames.  amount 1 is
    one veil per ~900 m2 with optical depths 0.35-0.9 across its width - a light haze; 2-3 is the thick drifting
    smoke of reference R4, where the second row of obstacles is already half gone (amount scales the number and
    the thickness); the region is extended
    upwind by the distance the wind travels during the shot, so new veils drift in as others leave.  Needs world.py
    (ground height, shore frame).  Deterministic for (region, seed).  Returns the veil objects.
    clear=(x, y, radius): no veil may reach within radius metres of that point at any time of the shot - give the
    camera position, so that the foreground keeps its full contrast and its blacks (as in the references) and the
    smoke lies between it and the next layer."""
    import world
    fps = STATE['fps']
    rs = _rng(s0, d0, s1, d1, seed, 51)
    w = _wind()
    travel = Vector((w.x, w.y, 0.0)) * 0.8 * max(0.0, (f1 - f0) / fps)
    area = abs(s1 - s0) * abs(d1 - d0)
    n = int(min(max_veils, max(1, round(amount * area / 900.0))))
    objs = []
    for i in range(n):
        s = rs.uniform(s0, s1); d = rs.uniform(d0, d1)
        x, y = world.shore_xy(s, d)
        p = Vector((float(x), float(y), 0.0)) - travel * rs.uniform(0.0, 1.0)
        length = rs.uniform(25.0, 70.0)
        hgt = rs.uniform(*height)
        if clear is not None:
            c = Vector((clear[0], clear[1], 0.0))
            near = min((Vector((p.x, p.y, 0.0)) + travel * (k / 4.0) - c).length for k in range(5))
            if near < clear[2] + length * 0.5:
                continue
        zg = max(float(world.ground_z(p.x, p.y)), float(bpy.context.scene.get('omaha_sea_z', -100.0)))
        p.z = zg + hgt * rs.uniform(0.3, 0.6)
        objs.append(smoke_veil(p, f0, f1, length=length, width=length * rs.uniform(0.25, 0.45), height=hgt,
                               tau=min(2.5, rs.uniform(0.35, 0.9) * amount), kind=kind, seed=seed * 100 + i,
                               wisp=rs.uniform(0.5, 0.9), yaw=math.atan2(w.y, w.x) + rs.uniform(-0.35, 0.35)))
    print(f'[fx] ground smoke: {len(objs)} veils')
    return objs


# ======================================================================================================== small arms
MG = {'mg42': dict(rate=20.0, v=740.0, flash=1.0), 'mg34': dict(rate=14.0, v=755.0, flash=0.9),
      'rifle': dict(rate=0.6, v=745.0, flash=0.6), 'bar': dict(rate=8.0, v=850.0, flash=0.7)}


def mg_fire(gun, targets, f0, f1, kind='mg42', tracer_every=5, dispersion=1.2, bursts=True, seed=0,
            muzzle_dir=None, flashes=True, impacts=True, water_z=None, times=None, flash_scale=1.0,
            flash_light=1.0, walk=False, range_dispersion=1.0, gas=False, receiver=None, cases=None, right=None,
            mist_every=1, tracer_radius=0.012, tracer_start=6.0):
    """Machine-gun fire from gun (x, y, z) at a list of aim points (cycled through, one per burst), frames f0..f1.
    Rounds fly at the weapon's muzzle velocity; every tracer_every-th is a tracer (a thin white-hot streak as long as
    the round travels while the shutter is open).  Impacts: on water (the sea above the ground) the white spike of
    impact('water'), on the wet flat 'wet_sand', more than a metre above the tide 'dry_sand'.  Returns the list of
    (frame, impact position, surface) for sound / reactions.
    flash_scale / flash_light: size and light of the muzzle flash (close to the lens: ~0.4 / 0.3).
    times: explicit round frames (e.g. motion.events(gunner, 'mg42_fire') - the animated gunner's own bursts, so the
    flashes, tracers and the gun's shake agree); a gap of more than 0.15 s starts a new burst at the next aim point.
    Round 2:
      walk=True         the aim travels from one aim point to the next during a burst (bursts=False: along the whole
                        list between f0 and f1) - a line of strikes walking across the water and up the sand;
      range_dispersion  the beaten zone is longer than it is wide: sigma along the line of fire = dispersion * this
                        (1 = round, as in round 1; 2-3 for plunging fire seen from the side);
      gas=True          powder gas drifting from the muzzle (and from 'receiver' (x, y, z) if given): muzzle_gas();
      cases=(x, y, z)   spent cases falling from there (ejected_cases(kind=kind); needs right= for the gun's right);
      mist_every        every n-th water strike gets its mist puff (1 = all; 3-4 for strikes beyond ~150 m);
      tracer_radius     half-width of the streak (m); tracer_start: metres from the muzzle where the tracer lights."""
    import world
    cfg = MG[kind]
    fps = STATE['fps']
    rs = _rng(gun[0], gun[1], f0, seed)
    gun = Vector(gun)
    shots = []
    t = sec(f0)
    ti = 0

    def scatter(aim):
        los = Vector((aim.x - gun.x, aim.y - gun.y, 0.0))
        los = los.normalized() if los.length > 1e-6 else Vector((0, 1, 0))
        lat = Vector((los.y, -los.x, 0.0))
        return aim + lat * rs.normal(0, dispersion) + los * rs.normal(0, dispersion * range_dispersion)

    def along(u):
        """Point at fraction u (0..1) of the polyline through the aim points."""
        x = min(max(u, 0.0), 1.0) * (len(targets) - 1)
        i = min(int(x), len(targets) - 2)
        return Vector(targets[i]).lerp(Vector(targets[i + 1]), x - i)
    if times is not None:
        prev = None
        aim = Vector(targets[0]); aim1 = aim
        drift = Vector((0, 0, 0))
        tb = 0.0
        for fr in sorted(times):
            ts = fr / fps
            if prev is None or ts - prev > 0.15:
                aim = Vector(targets[ti % len(targets)]); ti += 1
                aim1 = Vector(targets[ti % len(targets)]) if walk else aim
                drift = Vector((rs.normal(0, 3), rs.normal(0, 3), 0)) if not walk else Vector((0, 0, 0))
                tb = ts
            frac = min(1.0, (ts - tb) / 0.5)
            shots.append((ts, scatter(aim.lerp(aim1, frac) + drift * frac)))
            prev = ts
        t = sec(f1)                     # skip the generated bursts below
    while t < sec(f1):
        blen = rs.uniform(0.4, 1.6) if bursts else max(sec(f1) - t, 1e-3)
        aim = Vector(targets[ti % len(targets)]); ti += 1
        aim1 = Vector(targets[ti % len(targets)])
        tb = t
        drift = Vector((rs.normal(0, 3), rs.normal(0, 3), 0))
        while t < min(tb + blen, sec(f1)):
            frac = (t - tb) / max(blen, 1e-3)
            if walk:
                c = along(frac) if (not bursts and len(targets) > 1) else aim.lerp(aim1, frac)
            else:
                c = aim + drift * frac
            shots.append((t, scatter(c)))
            t += 1.0 / cfg['rate']
        t += rs.uniform(0.3, 1.2) if bursts else 0
    events = []
    tr_p, tr_v, tr_t0, tr_life = [], [], [], []
    vel = cfg['v'] * 0.85
    for i, (ts, p) in enumerate(shots):
        z_g = world.ground_z(p.x, p.y) if 'world' in sys.modules else p.z
        wz = water_z if water_z is not None else bpy.context.scene.get('omaha_sea_z', -100.0)
        on_water = wz > z_g
        hit = Vector((p.x, p.y, max(z_g, wz)))
        dist = (hit - gun).length
        tof = dist / vel
        th = ts + tof
        surf = 'water' if on_water else ('sand' if z_g - wz < 1.0 else 'dry_sand')
        events.append((th * fps, hit, surf))
        dirn = (hit - gun).normalized()
        if i % tracer_every == 0 and dist > tracer_start + 2.0:
            tr_p.append(tuple(gun + dirn * tracer_start)); tr_v.append(tuple(dirn * vel))
            tr_t0.append(ts + tracer_start / vel); tr_life.append(tof - tracer_start / vel)
        if impacts:
            impact(hit, th * fps, surf, seed=i, direction=(dirn.x, dirn.y, 0.0),
                   mist=(mist_every <= 1 or i % mist_every == 0))
    if tr_p:
        n = len(tr_p)
        _emit('tracer', np.array(tr_p), np.array(tr_v), np.array(tr_t0), np.array(tr_life), 0.02, tracer_radius,
              grav=0.0, rand=np.zeros(n))
    md = (shots[0][1] - gun).normalized() if muzzle_dir is None else Vector(muzzle_dir).normalized()
    fr_all = [ts * fps for ts, _ in shots]
    if flashes:
        muzzle_flash(gun, md, fr_all, kind, scale=flash_scale, light_scale=flash_light, seed=seed)
    if gas:
        muzzle_gas(gun, md, fr_all, receiver=receiver, seed=seed)
    if cases is not None:
        rgt = Vector(right) if right is not None else md.cross(Vector((0, 0, 1)))
        ejected_cases(cases, rgt, fr_all, seed=seed, kind=kind, forward=md)
    return events


def impact(pos, frame, surface='sand', seed=0, scale=1.0, mist=True, normal=None, direction=None, light=True):
    """A bullet strike (round 2, references R7 / R1 / R4).  surface:
      'water'              a tight white column of distinct drops, 0.5-2 m high and different every time (a few big
                           drops, many small), a low crown, a ring of white water spreading on the surface and a
                           fine mist that hangs and drifts for a second (mist=False leaves the volume puffs and
                           the ring disc out - for strikes too far away to show them);
      'sand' / 'wet_sand'  a small dark spray of wet grains and clods, 0.25-0.75 m, with a short grey-brown puff;
      'dry_sand'           a pale dust puff that drifts and thins for ~3 s, a few pale grains;
      'steel'              a fan of sparks about 'normal' (default up), a grey puff, a one-frame glint of light.
    direction: horizontal direction of the bullet's flight - the spray leans that way; scale: size factor."""
    pos = Vector(pos)
    rs = _rng(pos.x, pos.y, frame, seed)
    t0 = frame / STATE['fps']
    P0 = lambda n: np.repeat([tuple(pos)], n, 0)
    if direction is not None and Vector(direction).length > 1e-6:
        lean = Vector(direction).normalized() * rs.uniform(0.0, 0.22)
    else:
        lean = Vector((rs.normal(0, 0.06), rs.normal(0, 0.06), 0.0))
    lean_a = np.array(tuple(lean))
    if surface == 'water':
        h = (0.5 + 1.5 * rs.random() ** 1.6) * scale
        v = math.sqrt(2 * G * h) * 1.12
        n = int(rs.integers(40, 70))                              # the column: drops strung out along it
        dirs = _cone(rs, n, 3.5, up=True) + lean_a[None, :] * rs.uniform(0.3, 1.0, n)[:, None]
        u = rs.random(n)
        # drop radius 6-36 mm, most of them small: the big ones are the clots and ligaments of water that read as
        # 'distinct drops' at 10-30 m; under the 90 degree shutter each is a short vertical dash
        _emit('spray', P0(n) + rs.normal(0, 0.02, (n, 3)) * [1, 1, 0], dirs * (v * (0.35 + 0.65 * u ** 0.7))[:, None],
              t0 + rs.uniform(0, 0.05, n), 2.5, rs.uniform(0.25, 0.9, n), (0.007 + 0.030 * rs.random(n) ** 2.2) * scale,
              floor=pos.z - 0.02, die=True)
        n = int(rs.integers(12, 20))                              # the crown: a low ring of small drops
        th = np.radians(rs.uniform(45, 75, n)); az = rs.uniform(0, 6.283, n)
        dirs = np.column_stack([np.sin(th) * np.cos(az), np.sin(th) * np.sin(az), np.cos(th)])
        _emit('spray', P0(n), dirs * (rs.uniform(1.2, 2.8, n) * scale ** 0.5)[:, None], t0, 1.5,
              rs.uniform(0.5, 1.2, n), rs.uniform(0.003, 0.008, n), floor=pos.z - 0.02, die=True)
        n = 18                                                    # the ring: foam specks spreading on the surface
        az = rs.uniform(0, 6.283, n)
        dirs = np.column_stack([np.cos(az), np.sin(az), np.zeros(n)])
        _emit('foam', P0(n) + dirs * 0.05 + [0, 0, 0.012], dirs * rs.uniform(0.8, 1.5, n)[:, None], t0,
              rs.uniform(0.5, 1.0, n), 4.0, rs.uniform(0.007, 0.015, n) * scale, grav=0.0)
        n = int(30 * scale)                                       # fine drops that stop in the air and hang
        dirs = _cone(rs, n, 10, up=True) + lean_a[None, :]
        _emit('mist', P0(n), dirs * (v * rs.uniform(0.3, 0.95, n))[:, None], t0 + rs.uniform(0, 0.06, n),
              rs.uniform(0.5, 1.3, n), rs.uniform(3.0, 6.0, n), rs.uniform(0.002, 0.0045, n), grav=0.25)
        if mist:
            # the hanging mist: a tall thin veil where the column was, and a denser short burst at its foot
            puff(pos + Vector((0, 0, 0.3 * h)), frame, rs.uniform(1.0, 1.6), 0.07, 0.17 + 0.13 * h, 0.45 * h,
                 SPRAY_WHITE, 7.0, seed=rs.uniform(0, 100), vel=tuple(lean * 3.0), vel_tau=0.3, drift=0.35,
                 squash=2.0 + 1.5 * h, keys=4, expand_tau=0.25, dens_tau=0.55, soft=0.5)
            puff(pos + Vector((0, 0, 0.14)), frame, rs.uniform(0.45, 0.7), 0.07, 0.16 + 0.06 * h, 0.2,
                 SPRAY_WHITE, 7.0, seed=rs.uniform(0, 100), drift=0.3, squash=1.3, keys=3, expand_tau=0.12,
                 dens_tau=0.25, soft=0.6)
            # the ring: white water spreading round the strike for a second
            foam_ring(pos, frame, rs.uniform(0.35, 0.55) * scale, life=rs.uniform(1.1, 1.7), lift=0.02)
    elif surface in ('sand', 'wet_sand'):
        h = (0.25 + 0.5 * rs.random()) * scale
        v = math.sqrt(2 * G * h) * 1.15
        n = int(rs.integers(30, 55))
        dirs = _cone(rs, n, 24, up=True) + lean_a[None, :]
        u = rs.random(n)
        _emit('wetsand', P0(n) + rs.normal(0, 0.02, (n, 3)) * [1, 1, 0], dirs * (v * (0.4 + 0.6 * u))[:, None],
              t0 + rs.uniform(0, 0.03, n), 1.5, rs.uniform(0.5, 1.5, n), (0.003 + 0.007 * rs.random(n) ** 2) * scale,
              floor=pos.z - 0.01, die=True)
        n = int(rs.integers(6, 12))
        dirs = _cone(rs, n, 32, up=True) + lean_a[None, :]
        _emit('wetclod', P0(n), dirs * (v * rs.uniform(0.5, 1.0, n))[:, None], t0, 4.0, 0.3,
              rs.uniform(0.007, 0.02, n) * scale, floor=pos.z + 0.005)
        puff(pos + Vector((0, 0, 0.12)), frame, rs.uniform(0.8, 1.3), 0.06, rs.uniform(0.2, 0.34) * scale, 0.25,
             WET_PUFF, 4.0, seed=rs.uniform(0, 100), vel=(lean.x * 2.0, lean.y * 2.0, 1.5), vel_tau=0.2, drift=0.5,
             keys=4, expand_tau=0.25, dens_tau=0.4, soft=0.35)
    elif surface == 'dry_sand':
        h = (0.2 + 0.3 * rs.random()) * scale
        v = math.sqrt(2 * G * h) * 1.2
        n = 30
        dirs = _cone(rs, n, 28, up=True) + lean_a[None, :]
        _emit('dust', P0(n), dirs * (v * rs.uniform(0.4, 1.0, n))[:, None], t0, 1.5, rs.uniform(0.8, 2.0, n),
              rs.uniform(0.002, 0.006, n) * scale, floor=pos.z - 0.01, die=True)
        puff(pos + Vector((0, 0, 0.15)), frame, rs.uniform(2.4, 3.6), 0.08, rs.uniform(0.45, 0.8) * scale, 0.5,
             DUST_PALE, 5.0, seed=rs.uniform(0, 100), vel=(lean.x * 2.0, lean.y * 2.0, 2.2), vel_tau=0.3, drift=0.7,
             keys=5, expand_tau=0.45, dens_tau=1.1, sink=0.15, soft=0.3)
    elif surface == 'steel':
        nrm = Vector(normal or (0, 0, 1)).normalized()
        n = int(rs.integers(12, 24))
        dirs = _cone(rs, n, 65, axis=tuple(nrm))
        _emit('spark', P0(n), dirs * rs.uniform(6, 22, n)[:, None], t0, rs.uniform(0.06, 0.28, n), 1.5,
              rs.uniform(0.002, 0.004, n), floor=pos.z - 3)
        puff(pos + nrm * 0.05, frame, rs.uniform(0.6, 0.9), 0.04, rs.uniform(0.14, 0.24) * scale, 0.1, STEEL_PUFF,
             5.0, seed=rs.uniform(0, 100), vel=tuple(nrm * 1.5), vel_tau=0.2, drift=0.5, keys=4, expand_tau=0.2,
             dens_tau=0.3, soft=0.4)
        if light:
            flash(pos + nrm * 0.04, frame, 12.0, 0.03, 1, color=(1.0, 0.8, 0.5), core=False)


def sparks(pos, normal, frame, n=60, speed=12.0, seed=0):
    """Bullet strike on steel: a fan of incandescent sparks cooling as they fly."""
    rs = _rng(pos[0], pos[1], frame, seed, 3)
    dirs = _cone(rs, n, 70, axis=normal)
    _emit('spark', np.repeat([tuple(pos)], n, 0), dirs * rs.uniform(0.3, 1.0, n)[:, None] * speed,
          frame / STATE['fps'], rs.uniform(0.15, 0.6, n), 0.6, rs.uniform(0.004, 0.009, n), floor=pos[2] - 3)


FLASH_K = 230.0          # emission per metre in a muzzle flash's core under an overcast of brightness 1
FLASH_LEN = {'mg42': 0.85, 'mg34': 0.75, 'rifle': 0.45, 'bar': 0.55}      # reach of the flash volume (m)


def flash_frames(frames, duration=0.003, shutter_frac=None):
    """Which rendered frames show the flash of rounds fired at the given (fractional) frames, and how strongly.
    A round's flash burns for 'duration' seconds; a frame sees it only while its shutter is open (Cycles: centred on
    the frame, shutter_frac of a frame long - default the scene's).  At 24 fps and a 90 degree shutter an MG 42
    (20 rounds/s) shows a flash on about a quarter of the frames - the stutter of the reference footage.
    Returns {frame: (strength 0..1, index of the round)}."""
    fps = STATE['fps']
    sh = shutter() if shutter_frac is None else shutter_frac
    dur = duration * fps
    vis = {}
    for i, fr in enumerate(sorted(frames)):
        for ff in range(int(math.floor(fr - 1)), int(math.ceil(fr + dur + 1)) + 1):
            ov = min(ff + sh / 2, fr + dur) - max(ff - sh / 2, fr)
            if ov > 0 and ov / dur > vis.get(ff, (0.0, 0))[0]:
                vis[ff] = (min(1.0, ov / dur), i)
    return vis


def muzzle_flash(pos, direction, frames, kind='mg42', light=True, scale=1.0, light_scale=1.0, seed=0,
                 duration=0.003, every_frame=False):
    """Muzzle flashes of the rounds fired at the given (fractional) frames (round 2, reference R9).  Each flash is a
    star: a long forward tongue and two to five side jets, yellow-white inside and orange at the edge, a different
    shape for every round (see _mflash_material), with a warm point light that lights the gun.  Only the frames whose
    shutter is open while a round's flash burns show one (flash_frames); every_frame=True is the round-1 behaviour
    (a flash on every frame that contains a round).  scale: size; light_scale: the light."""
    fps = STATE['fps']
    cfg = MG.get(kind, MG['mg42'])
    d = Vector(direction).normalized()
    me = bpy.data.meshes.get('fx_mflash_ball')
    if me is None:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        me = bpy.data.meshes.new('fx_mflash_ball')
        bm.to_mesh(me); bm.free()
        me.materials.append(STATE['mats']['mflash'])
    ob = bpy.data.objects.new('fx_muzzle', me)
    STATE['coll'].objects.link(ob)
    ob.location = Vector(pos)
    q = d.to_track_quat('Z', 'Y')
    ob.rotation_mode = 'QUATERNION'
    ob.visible_shadow = False
    try:
        ob.cycles.use_motion_blur = False
    except Exception as e:
        print('[fx] skipped:', e)
    ld = None
    if light:
        ld = bpy.data.lights.new('fx_muzzle_light', 'POINT')
        ld.color = (1.0, 0.72, 0.38); ld.shadow_soft_size = 0.06
        try:
            ld.use_soft_falloff = True
        except Exception as e:
            print('[fx] soft falloff', e)
        lo = bpy.data.objects.new('fx_muzzle_light', ld)
        STATE['coll'].objects.link(lo)
        lo.location = Vector(pos) + d * 0.22
    if every_frame:
        vis = {int(math.floor(f)): (1.0, i) for i, f in enumerate(sorted(frames))}
    else:
        vis = flash_frames(frames, duration)
    STATE.setdefault('flash_frames', []).extend(sorted(vis))   # for the shot: which frames show a flash
    if not vis:
        return ob
    L = FLASH_LEN.get(kind, 0.6) * scale
    for f in range(min(vis) - 1, max(vis) + 2):
        st, i = vis.get(f, (0.0, 0))
        rr = _rng(pos[0], pos[1], seed, i, 31)
        s = L * rr.uniform(0.75, 1.25) if st > 0 else 0.0
        ob.scale = (s, s, s)
        ob.rotation_quaternion = q.copy()
        ob.rotation_quaternion.rotate(Matrix.Rotation(rr.uniform(0, 6.28), 3, d))
        ob['seed'] = float(rr.uniform(0, 100))
        ob['flash'] = FLASH_K * STATE.get('bright', 1.0) * (0.45 + 0.55 * st) * rr.uniform(0.8, 1.2) if st > 0 else 0.0
        # keyed half a frame early and held: the value is constant over the whole shutter interval of frame f
        for path in ('scale', 'rotation_quaternion', '["seed"]', '["flash"]'):
            ob.keyframe_insert(path, frame=f - 0.5)
        if ld is not None:
            ld.energy = _light(40.0) * cfg['flash'] * light_scale * st * rr.uniform(0.8, 1.2)
            ld.keyframe_insert('energy', frame=f - 0.5)
    import ok
    for idb in [ob] + ([ld] if ld else []):
        for fc in ok.fcurves(idb):
            for kp in fc.keyframe_points:
                kp.interpolation = 'CONSTANT'
    return ob


def muzzle_gas(pos, direction, frames, receiver=None, every=3, seed=0, scale=1.0):
    """Powder gas of automatic fire (reference R9): pale grey puffs blown forward out of the muzzle that slow, swell
    and drift off on the wind (one per 'every' rounds), and thinner wisps rising from the receiver / feed cover
    (receiver=(x, y, z)).  Each puff lives 1.5-2.5 s."""
    d = Vector(direction).normalized()
    side = d.cross(Vector((0, 0, 1)))
    rs = _rng(pos[0], pos[1], seed, 41)
    objs = []
    for i, fr in enumerate(sorted(frames)):
        if i % every == 0:
            v = d * rs.uniform(3.0, 7.0) + side * rs.normal(0, 0.9) + Vector((0, 0, rs.normal(0.3, 0.5)))
            objs.append(puff(Vector(pos) + d * 0.2, fr, rs.uniform(1.5, 2.5), 0.05 * scale,
                             rs.uniform(0.35, 0.6) * scale, 0.3, GAS_GREY, 9.0, seed=rs.uniform(0, 100), vel=tuple(v),
                             vel_tau=0.25, drift=0.5, keys=5, expand_tau=0.5, dens_tau=0.6, soft=0.45))
        if receiver is not None and i % (2 * every) == 1:
            objs.append(puff(Vector(receiver), fr, rs.uniform(1.2, 2.0), 0.03 * scale, rs.uniform(0.15, 0.28) * scale,
                             0.4, GAS_GREY, 3.0, seed=rs.uniform(0, 100), vel=(rs.normal(0, 0.3), rs.normal(0, 0.3), 0.8),
                             vel_tau=0.3, drift=0.5, keys=5, expand_tau=0.5, dens_tau=0.5, soft=0.5))
    return objs


def _flash_mesh(kind):
    """(round 1: the cone-and-petal flash mesh; kept for scripts that still use it - muzzle_flash is a volume now)"""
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


def ejected_cases(pos, right, frames, seed=0, kind=None, forward=None, floor=None):
    """Spent cases for each shot frame, as tumbling brass cylinders that come to rest on the ground.
    kind None / 'rifle' / 'bar': thrown to the gun's right and up (round 1).  kind 'mg42' / 'mg34': they drop out of
    the bottom of the receiver, a little forward (the MG 34 / 42 eject downward; their belts - Gurt 34 - do not
    disintegrate, the empty belt runs out to the right in one piece, so there are no loose links to throw).
    floor: z where they come to rest (default 0.4 m below pos)."""
    rs = _rng(pos[0], pos[1], seed, 9)
    n = len(frames)
    if n == 0:
        return
    r = Vector(right).normalized()
    fw = Vector(forward).normalized() if forward is not None else r.cross(Vector((0, 0, 1))) * -1.0
    if kind in ('mg42', 'mg34'):
        v = np.array([tuple(r * rs.normal(0.1, 0.35) + fw * rs.uniform(0.1, 1.0) + Vector((0, 0, -rs.uniform(1.2, 2.6))))
                      for _ in range(n)])
    else:
        v = np.array([tuple(r * rs.uniform(2, 4) + Vector((0, 0, rs.uniform(1, 3)))) for _ in range(n)])
    _emit('case', np.repeat([tuple(pos)], n, 0) + rs.normal(0, 0.008, (n, 3)), v, np.array(sorted(frames)) / STATE['fps'],
          8.0, 0.3, 0.006, floor=(pos[2] - 0.4) if floor is None else floor)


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
