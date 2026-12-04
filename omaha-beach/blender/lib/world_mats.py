"""world_mats.py - materials and the sky for world.py (see world.py for the README).

Round 2 (reference-driven, LOOK.md 4 / 5 / 7; second pass after the review of the first):
  ground_material   sand = wetness by height above the water, crisp pools with a dark halo, the swash zone with its
                    foam front, stride-chain boot prints, churn, grain - driven by the scene properties omaha_pools,
                    omaha_trample, omaha_wet_reach, omaha_swash and the vertex attributes 'w_tramp' / 'disp_fade';
                    detail finer than a pixel fades with the distance from the camera; plain sand has no specular.
                    ground_material('omaha_ground_disp', displacement=True) is the displaced copy on the sand patch.
  sky_world         HORIZON (the low sky = the haze colour); nodes 'omaha_sky_hold' (how much the upper sky is held
                    back for the camera and mirrors, default 1.1) and 'omaha_sky_light' (how much more light the sky
                    gives than it shows, default 1.6) - both deliberate departures from a physical sky, see there.
  sea_material      roughness grows with the distance from the camera (unresolved wavelets).
  rust_steel        near-black steel with rust blooms, per-obstacle hue / value, matt rust, a wet foot.

All colours are linear (scene-referred).  Values that change with the documentary clock (sea level, how much of the
bluff has burnt) are read from scene custom properties through the Attribute node's View Layer lookup, so one keyframed
scene property drives every material:  scene['omaha_sea_z'] (m, scene datum), scene['omaha_burn'] (0..1).
"""
import math
import bpy
from nb import NB, new_material


def sc_attr(g, name):
    """A scene-level (View Layer lookup) float attribute, e.g. 'omaha_sea_z'."""
    return g.attr(name, 'Fac', 'VIEW_LAYER')


def _shore_coords(g):
    """Object coordinates rotated so +X runs along the shore (the coast runs ~25 deg south of east)."""
    p = g.texcoord('Object')
    rot = g.node('ShaderNodeVectorRotate', rotation_type='Z_AXIS', invert=False)
    g.set(rot.inputs['Vector'], p)
    rot.inputs['Angle'].default_value = math.radians(25.0)
    return rot.outputs[0]


# ======================================================================================================== ground
def ground_material(name='omaha_ground', displacement=False):
    """Sand (wet / damp / dry by the tide), shingle, road, dune, marsh, bluff grass / gorse / bracken / bare earth,
    burnt patches, fields, hedgerow banks, woods, village plots, rock.  Class weights are mesh attributes 'w_*' baked
    from terrain_model; wetness comes from the height above the current sea level."""
    mat, g = new_material(name)
    P = g.geom('Position')
    px, py, pz = g.sepxyz(P)
    W = lambda n: g.attr('w_' + n)
    sea_z = sc_attr(g, 'omaha_sea_z')
    burn = sc_attr(g, 'omaha_burn')
    wc = g.texcoord('Object')
    shore = _shore_coords(g)
    # ---------------------------------------------------------------------- sand and wetness (round 2b: reference-driven)
    # References LOOK.md R1 / R3 / R4 / R5 (and the review of the first pass):
    #   * from a gun position (R1) the lower flat is DARK saturated sand with crisp-edged, mirror-bright amoeba pools
    #     5-20 m across over a quarter of it; * at ground level further up (R4) the sand is PALE, granular, pocked and
    #     kicked up; * at the edge (R5 / R3) there is a readable line: water, a white lacy foam front, a glossy dark
    #     band the swash has just left, then paler sand.
    # The model: (1) wetness by height above the present water (saturated within ~25 m of the edge, drained and pale
    # from ~75 m up; the lowest part of the tidal range never drains), (2) pools where a LOW-frequency relief (hollows
    # ~10 m, shore-parallel runnels 3-6 m wide) lies under a water table, with a dark wet halo, (3) the swash zone on
    # the same phase as the sea mesh (world.SeaSurf2), (4) boot prints in stride chains, churn, grain.
    # Scene properties (keyable): omaha_pools (amount of standing water, 1 = default), omaha_trample (0..1).
    h = g.sub(pz, sea_z)                                                  # metres above the water
    dsh = g.attr('d_shore')
    ssh = g.attr('s_shore')
    sd = g.combxyz(ssh, dsh, 0.0)
    pools_amt = sc_attr(g, 'omaha_pools')
    tramp_amt = sc_attr(g, 'omaha_trample')
    # detail is faded out with the distance from the camera once it is smaller than a pixel: unresolved noise at a
    # grazing angle is what the denoiser smeared into streaks in the first pass
    vdist = g.node('ShaderNodeCameraData').outputs['View Distance']
    near_mm = g.one_minus(g.smooth(1.2, 4.5, vdist))                      # millimetre grain
    near_cm = g.one_minus(g.smooth(7.0, 22.0, vdist))                     # centimetre grain, pocks, ripple marks
    near_dm = g.one_minus(g.smooth(30.0, 90.0, vdist))                    # boot prints, lumps
    n_big = g.noise(wc, 0.035, 4, 0.55)
    n_mid = g.noise(wc, 0.4, 5, 0.6)
    n_fine = g.noise(wc, 9.0, 6, 0.65)
    n_tone = g.mixf(near_cm, 0.5, n_fine)
    dry = g.smooth(2.55, 3.3, g.add(pz, g.mul(g.sub(n_mid, 0.5), 0.8)))
    hj = g.add(h, g.mul(g.sub(n_big, 0.5), 0.6))                          # wobble +-0.3 m = +-15 m on the 1:50 flat
    # omaha_wet_reach (m, default 1.0): how high above the water the sand is still saturated and dark - 1.0 is the
    # broad dark foreshore of R1 (about 50 m up the 1:50 flat), 0.2 the pale sand a few metres from the edge of R5
    wreach = g.mx(sc_attr(g, 'omaha_wet_reach'), 0.05)
    sat = g.mx(g.one_minus(g.smooth(0.55, 1.45, g.div(hj, wreach))),
               g.one_minus(g.smooth(-1.4, 0.0, g.add(pz, g.mul(g.sub(n_big, 0.5), 1.0)))))
    # --- the low-frequency relief that holds the water (measured: mean 0.5, sd 0.087 each)
    r_big = g.noise(g.vmath('MULTIPLY', sd, (0.070, 0.110, 1.0)), 1.0, 2, 0.45, dist=0.5)     # hollows 7-14 x 4.5-9 m
    r_run = g.noise(g.vmath('MULTIPLY', sd, (0.013, 0.17, 1.0)), 1.0, 2, 0.5, dist=0.3)       # runnels ~80 x 3-6 m
    warp = g.vmath('SUBTRACT', g.noise(wc, 0.45, 3, 0.5, out='Color'), (0.5, 0.5, 0.5))
    rip_v = g.vmath('ADD', shore, g.vscale(warp, 0.9))
    mega = g.wave(rip_v, 0.35, dist=1.6, detail=2.0, dscale=0.45, kind='BANDS', direction='Y', profile='SIN')
    mega_f = g.smooth(0.40, 0.62, g.noise(wc, 0.07, 2, 0.5))             # megaripples come in fields, not everywhere
    mega = g.mixf(mega_f, 0.5, mega)
    edge = g.math('EXPONENT', g.mul(g.mx(h, 0.0), -1.0 / 0.6))
    cav = W('cav')                                                        # < 0.5 = a hollow of the real terrain
    hollow = g.smooth(0.47, 0.40, cav)
    bar = W('bar')
    sdn = g.noise(g.combxyz(g.div(ssh, 90.0), g.div(dsh, 25.0), 0.0), 1.0, 3, 0.6)
    dj = g.add(dsh, g.mul(g.sub(sdn, 0.5), 14.0))                        # wobble the bands along the shore
    lowb = g.mul(g.smooth(140.0, 200.0, dj), g.one_minus(dry))
    runnel = g.mul(g.mul(g.one_minus(g.smooth(0.05, 0.35, bar)), lowb), g.smooth(0.45, 0.6, g.noise(
        g.combxyz(g.div(ssh, 40.0), g.div(dsh, 6.0), 0.0), 1.0, 3, 0.6)))
    upper = g.one_minus(g.smooth(0.9, 2.2, g.add(pz, g.mul(g.sub(n_big, 0.5), 1.0))))   # none on the upper beach
    # sparser up the beach: the drained zone (more than ~1.5 m above the water) holds only the odd pool, unless it is
    # the low part of the flat that never drains
    thin = g.mul(g.smooth(0.45, 1.25, hj), g.smooth(-1.4, 0.0, g.add(pz, g.mul(g.sub(n_big, 0.5), 1.0))))
    pa = g.mul(g.sub(pools_amt, 1.0), 0.09)
    # thresholds: 0.425 -> 20 % cover, 0.395 -> 10 %; together ~28 % at the edge (R1: 19 % of the sand is water, the
    # review asks for 20-35 %), ~10 % in the drained zone
    t_big = g.add(g.add(0.425, pa), g.sub(g.add(g.mul(edge, 0.012), g.mul(hollow, 0.05)), g.mul(thin, 0.095)))
    t_run = g.add(g.add(0.395, pa), g.sub(g.mul(runnel, 0.12), g.mul(thin, 0.065)))
    # megaripples only crinkle the last half metre of a pool's edge
    marg = g.add(g.mn(g.sub(r_big, t_big), g.sub(r_run, t_run)), g.mul(g.sub(mega, 0.5), 0.012))
    # --- the swash: the same phase, period and run-up as the sea mesh (world._seasurf_group: 'Swash' 0.28 m), so the
    # sheet drawn here ends exactly where the sea geometry thins out
    # scene['omaha_swash'] (m of run-up, default 0.28 = a sheet running 14 m up the 1:50 flat, R3; 0.10 = the quiet
    # edge of R5) is set together with the sea modifier's 'Swash' input by world.build_sea(swash=)
    SW = g.mx(sc_attr(g, 'omaha_swash'), 0.02)
    swk = g.div(SW, 0.28)
    secs = sc_attr(g, 'omaha_secs')
    phase_n = g.add(g.mul(g.noise(g.combxyz(g.div(ssh, 180.0), 0.0, 0.0), 1.0, 2), 1.6),
                    g.mul(g.noise(g.combxyz(g.div(ssh, 40.0), g.div(dsh, 60.0), 0.0), 1.0, 3), 0.5))
    sph = g.mul(6.2832, g.add(g.add(g.div(secs, 6.5), g.add(g.div(dsh, 34.0 / 0.978), g.div(ssh, 34.0 / 0.208))),
                              phase_n))
    run = g.pow(g.add(0.5, g.mul(g.math('COSINE', g.sub(sph, 0.4)), 0.5)), 1.5)
    dfr = g.sub(h, g.add(g.mul(run, SW), g.mul(g.sub(n_mid, 0.5), 0.02)))   # < 0: under the swash sheet now
    film = g.one_minus(g.smooth(-0.005, 0.005, dfr))
    # the band the last swashes have just left: dark, glossy, no pools; its top wobbles 5-8 m along the shore
    wb_h = g.add(h, g.mul(g.add(g.mul(g.sub(n_mid, 0.5), 0.10), g.mul(g.sub(n_big, 0.5), 0.10)), swk))
    wetband = g.mul(g.one_minus(g.smooth(g.add(SW, 0.01), g.add(SW, g.mul(swk, 0.12)), wb_h)), g.one_minus(dry))
    notsw = g.smooth(g.mul(SW, 0.85), g.add(SW, g.mul(swk, 0.10)), wb_h)
    pmask = g.mul(g.mul(upper, g.one_minus(dry)), notsw)
    pool = g.mul(g.one_minus(g.smooth(-0.004, 0.004, marg)), pmask)       # crisp: the edge is ~0.3 m wide
    halo = g.mul(g.one_minus(g.smooth(0.0, 0.075, marg)), g.mul(upper, g.one_minus(dry)))   # 1.5-3 m of dark wet sand
    wetness = g.mul(g.clamp01(g.mx(g.mx(g.mul(sat, 0.92), halo), wetband)), g.one_minus(dry))
    # foam: a white lacy line at the swash front, lace in the sheet behind it, thin residue arcs higher up
    lace_n = g.noise(g.vmath('MULTIPLY', sd, (0.9, 2.2, 1.0)), 1.0, 4, 0.65, dist=1.2)
    ridge = g.one_minus(g.math('ABSOLUTE', g.sub(g.mul(lace_n, 2.0), 1.0)))
    line = g.mul(g.smooth(0.026, 0.005, g.math('ABSOLUTE', g.add(dfr, 0.008))), g.smooth(0.04, 0.35, run))
    line = g.mul(line, g.add(0.6, g.mul(g.smooth(0.36, 0.60, lace_n), 0.4)))
    streaks = g.mul(g.mul(g.smooth(0.74, 0.92, ridge), film), g.mul(g.smooth(-0.14, -0.02, dfr), 0.85))
    foam = g.mx(line, streaks)
    for k, hk in enumerate((0.31, 0.225, 0.14)):
        wob = g.mul(g.sub(g.noise(g.combxyz(g.div(ssh, 9.0), k * 7.3, 0.0), 1.0, 2, 0.5), 0.5), 0.11)
        arc = g.smooth(0.0030, 0.0008, g.math('ABSOLUTE', g.sub(h, g.mul(g.add(hk, wob), swk))))
        arc = g.mul(arc, g.smooth(0.42, 0.58, g.noise(g.vmath('MULTIPLY', sd, (1.3, 3.0, 1.0)), 1.0, 3, 0.6, w=None)))
        foam = g.mx(foam, g.mul(g.mul(arc, g.one_minus(film)), 0.55))
    foam = g.mul(g.clamp01(foam), g.one_minus(dry))
    # --- footprints where men have crossed (omaha_trample; lanes up the beach from the craft, plus an optional
    # painted vertex attribute 'w_tramp' - world.add_trample).  Boot prints are laid as left / right STRIDE CHAINS
    # running up the beach (toe landward): heel and sole, ~0.8 m apart, each man's trackway wandering a little; some
    # trackways are drag marks (a wounded man or a load pulled up the sand); between them the sand is churned.
    lanes = g.smooth(0.40, 0.62, g.noise(g.vmath('MULTIPLY', sd, (0.045, 0.011, 1.0)), 1.0, 3, 0.55))
    tr = g.clamp01(g.add(g.mul(tramp_amt, g.add(0.3, g.mul(lanes, 1.4))), g.attr('w_tramp')))
    foot = 0.0; rim = 0.0; drag = 0.0
    for seed, width, step, ang in ((1.0, 0.56, 0.80, 0.0), (2.0, 0.64, 0.74, 0.16)):
        rotn = g.node('ShaderNodeVectorRotate', rotation_type='Z_AXIS')
        g.set(rotn.inputs['Vector'], sd); rotn.inputs['Angle'].default_value = ang
        ts, td, _ = g.sepxyz(rotn.outputs[0])
        wander = g.mul(g.sub(g.noise(g.combxyz(g.div(td, 7.0), g.div(ts, 30.0), seed * 3.7), 1.0, 2, 0.5), 0.5), 1.8)
        u = g.div(g.add(ts, wander), width)
        ci = g.math('FLOOR', u)
        r1 = g.whitenoise(g.combxyz(ci, seed, 0.0), dims='2D')
        r2 = g.whitenoise(g.combxyz(ci, seed + 11.0, 0.0), dims='2D')
        present = g.math('LESS_THAN', r1, g.mul(tr, 0.85))
        is_drag = g.mul(g.math('GREATER_THAN', r1, g.mul(tr, 0.85)), g.math('LESS_THAN', r1, g.mul(tr, 0.97)))
        lat = g.mul(g.sub(g.math('FRACT', u), 0.5), width)                # metres from the trackway's axis
        stp = g.add(step, g.mul(g.sub(r2, 0.5), 0.16))
        v = g.add(g.div(td, stp), g.mul(r2, 9.0))
        j = g.math('FLOOR', v)
        side = g.sub(g.mul(g.math('FLOORED_MODULO', j, 2.0), 2.0), 1.0)   # left, right, left ...
        jit = g.mul(g.sub(g.whitenoise(g.combxyz(ci, j, seed), dims='3D'), 0.5), 0.07)
        al = g.mul(g.sub(g.math('FRACT', v), 0.5), stp)                   # metres along, + = seaward (the heel end)
        x = g.sub(lat, g.add(g.mul(side, 0.105), jit))
        d_sole = g.math('SQRT', g.add(g.pow(g.div(x, 0.055), 2.0), g.pow(g.div(g.add(al, 0.045), 0.098), 2.0)))
        d_heel = g.math('SQRT', g.add(g.pow(g.div(x, 0.045), 2.0), g.pow(g.div(g.sub(al, 0.105), 0.047), 2.0)))
        d_b = g.mn(d_sole, d_heel)
        f_ = g.mul(g.smooth(1.0, 0.72, d_b), present)
        foot = g.mx(foot, f_)
        rim = g.mx(rim, g.mul(g.mul(g.smooth(1.75, 1.2, d_b), g.smooth(0.85, 1.2, d_b)), present))
        groove = g.smooth(0.16, 0.07, g.math('ABSOLUTE', g.add(lat, g.mul(g.sub(g.noise(g.combxyz(g.div(td, 1.3), ci,
                          0.0), 1.0, 2, 0.5), 0.5), 0.12))))
        drag = g.mx(drag, g.mul(groove, is_drag))
    foot = g.mul(foot, near_dm); rim = g.mul(rim, near_dm); drag = g.mul(drag, near_dm)
    # churned sand: lumps kicked up between the prints (7-11 cm cells, a share of them raised), a rough turned surface
    lv_c = g.voronoi(wc, 10.0, out='Color', rand=1.0)
    lv_d = g.voronoi(wc, 10.0, out='Distance', rand=1.0)
    lr, _, _ = g.sepcolor(lv_c)
    # (second half of round 2b: fewer of the 10 cm lumps - half the cells raised read as pillows, not as kicked sand -
    # and small sharp clods on the pock-mark cells instead; scuffs = 20-40 cm patches of darker damp sand turned up)
    lump = g.mul(g.mul(g.smooth(0.30, 0.12, lv_d), g.math('LESS_THAN', lr, g.mul(tr, 0.30))), near_dm)
    churn_n = g.add(g.mul(g.noise(wc, 7.0, 3, 0.65), 0.6), g.mul(g.noise(wc, 19.0, 2, 0.6), 0.4))
    churn = g.mul(g.mul(g.sub(churn_n, 0.5), g.smooth(0.15, 0.8, tr)), near_dm)
    # --- colours (linear albedo).  Fine quartz / shell sand: pale buff dry, pale brown-grey drained, dark saturated.
    # (the sky's light is blue: these are warmer than they render - drained sand lands on about 0.44 / 0.42 / 0.38)
    c_dry = g.ramp(n_tone, [(0.3, (0.45, 0.385, 0.29)), (0.7, (0.52, 0.45, 0.34))])
    # (second half of round 2b: a quarter paler - clean drained sand rendered 0.38 / 0.36 / 0.32 in the ground frame,
    # under the 0.44 / 0.42 / 0.38 the review asks for; R4 holds 0.62 and R5 0.45 on brighter exposures)
    c_drain = g.ramp(n_tone, [(0.3, (0.350, 0.292, 0.212)), (0.7, (0.415, 0.352, 0.260))])
    # (round 2b, second half: saturated sand a third darker again - from a gun position the sand stood at 0.47 beside
    # pools of 0.58 where R1 holds 0.35 beside 0.60; the sky's fill light, 'omaha_sky_light', lifts everything matt)
    c_wet = g.ramp(n_tone, [(0.3, (0.052, 0.042, 0.031)), (0.7, (0.070, 0.057, 0.042))])
    col = g.mix(wetness, c_drain, c_wet)
    # what turned-up sand, lump tops, casts and print rims lighten TOWARD: dry-sand buff on drained sand, but only
    # twice the wet value on saturated sand (pale buff flecks on near-black wet sand read as gravel, and gave every
    # boot print in wet sand a white ring)
    c_hi = g.mix(g.mul(wetness, 0.85), c_dry, g.vscale(c_wet, 2.0))
    col = g.mix(dry, col, c_dry)
    # drained megaripple crests are paler, their troughs darker: the pattern reads at 100 m
    # (weaker with distance: from a bluff the crests are a pixel apart and drew scan lines across the flat)
    mega_t = g.mul(g.one_minus(dry), g.sub(1.0, g.mul(g.smooth(50.0, 180.0, vdist), 0.7)))
    col = g.mix(g.mul(g.sub(mega, 0.5), g.mul(0.22, mega_t)), col, g.mix(0.5, col, c_dry))
    col = g.mix(g.mul(g.sub(0.5, mega), g.mul(0.26, mega_t)), col, g.mix(1.0, col, (0.6, 0.6, 0.61),
                                                                         blend='MULTIPLY'))
    # 9 cm ripple marks on the saturated lower flat (crest / trough tone; flat light shows relief only through tone)
    rip_t = g.wave(rip_v, 3.6, dist=1.2, detail=2.0, dscale=0.6, kind='BANDS', direction='Y', profile='SIN')
    rip_m = g.mul(g.mul(g.one_minus(dry), g.smooth(0.25, 0.6, g.noise(wc, 0.12, 2, 0.5))), g.mul(sat, near_cm))
    col = g.mix(g.mul(g.sub(rip_t, 0.4), g.mul(0.30, rip_m)), col, g.mix(1.0, col, (0.6, 0.6, 0.61), blend='MULTIPLY'))
    # grain: the sand is granular and pocked close to (R4), never a smooth sheet - 1-2 cm mottling, pock marks
    # (worm casts, drip pits, spatter), pale shell grit and dark specks, millimetre grain under the lens
    g_cm = g.noise(wc, 55.0, 3, 0.7)
    g_mm = g.noise(wc, 300.0, 2, 0.6)
    pk_d = g.voronoi(wc, 16.0, out='Distance', rand=1.0)
    pk_c, _, _ = g.sepcolor(g.voronoi(wc, 16.0, out='Color', rand=1.0))
    pock = g.mul(g.mul(g.smooth(0.22, 0.06, pk_d), g.math('LESS_THAN', pk_c, 0.45)), near_cm)
    cast = g.mul(g.mul(g.smooth(0.20, 0.05, pk_d), g.math('GREATER_THAN', pk_c, 0.86)), near_cm)   # raised casts
    clod = g.mul(g.mul(g.smooth(0.26, 0.09, pk_d), g.mul(g.math('GREATER_THAN', pk_c, 0.45),
                 g.math('LESS_THAN', pk_c, g.add(0.45, g.mul(tr, 0.34))))), near_cm)          # kicked-up clods, 3-5 cm
    grain = g.add(g.mul(g.sub(g_cm, 0.5), g.mul(near_cm, 0.9)), g.mul(g.sub(g_mm, 0.5), g.mul(near_mm, 0.7)))
    col = g.mix(g.clamp01(g.mul(grain, 0.55)), col, g.mix(0.6, col, c_hi))
    col = g.mix(g.clamp01(g.mul(grain, -0.75)), col, g.mix(1.0, col, (0.52, 0.51, 0.50), blend='MULTIPLY'))
    col = g.mix(g.mul(pock, 0.62), col, g.mix(1.0, col, (0.45, 0.45, 0.45), blend='MULTIPLY'))
    col = g.mix(g.mul(cast, 0.35), col, g.mix(0.5, col, c_hi))
    shell = g.mul(g.smooth(0.76, 0.82, g.noise(wc, 95.0, 2, 0.5)), near_cm)
    col = g.mix(g.mul(shell, g.sub(0.55, g.mul(wetness, 0.38))), col, (0.60, 0.58, 0.52))
    speck = g.mul(g.smooth(0.74, 0.80, g.noise(wc, 41.0, 2, 0.5)), near_cm)
    col = g.mix(g.mul(speck, 0.6), col, (0.05, 0.045, 0.04))
    # broad mottling (2-5 m) and faint heavy-mineral wash: isotropic blotches, not long-shore hairlines
    c_mottle = g.noise(wc, 0.33, 3, 0.55)
    col = g.mix(0.5, col, g.ramp(c_mottle, [(0.3, (0.86, 0.86, 0.86)), (0.7, (1.12, 1.10, 1.07))]), blend='MULTIPLY')
    # trampled sand: darker damp sand turned up, pale lump tops, dark prints with a paler pushed-up rim
    col = g.mix(g.mul(tr, 0.20), col, g.mix(1.0, col, (0.74, 0.72, 0.70), blend='MULTIPLY'))
    col = g.mix(g.clamp01(g.mul(churn, 1.2)), col, g.mix(0.5, col, c_hi))
    col = g.mix(g.clamp01(g.mul(churn, -3.0)), col, g.mix(1.0, col, (0.44, 0.43, 0.43), blend='MULTIPLY'))
    scuff = g.mul(g.mul(g.smooth(0.595, 0.635, g.noise(wc, 4.2, 4, 0.75)), g.smooth(0.25, 0.9, tr)), near_dm)
    col = g.mix(g.mul(scuff, 0.8), col, g.mix(1.0, col, (0.42, 0.41, 0.41), blend='MULTIPLY'))
    col = g.mix(g.mul(clod, 0.45), col, g.mix(0.7, col, c_hi))
    col = g.mix(g.mul(lump, 0.5), col, g.mix(0.6, col, c_hi))
    col = g.mix(g.mul(g.mx(foot, g.mul(drag, 0.7)), 0.62), col, g.mix(1.0, col, (0.42, 0.42, 0.44), blend='MULTIPLY'))
    col = g.mix(g.mul(rim, 0.30), col, g.mix(0.6, col, c_hi))
    # damp and saturated sand is MATT seen at a low angle (R1, R4): only standing water, the swash sheet and the band
    # it has just left mirror the sky.  (Round 1 made the whole wet beach glossy -> one pale sheet.)
    rough = g.mixf(wetness, 0.90, 0.58)
    rough = g.mixf(dry, rough, 0.92)
    rough = g.add(rough, g.mul(g.sub(g_cm, 0.5), g.mul(near_cm, 0.14)))
    # the band the swash has left is dark wet sand with a dull sheen; only the strip the last swash has JUST left
    # (within ~3 m of the present front) still shines like a mirror.  (A glossy band 15-20 m wide turned the whole
    # foreshore into a pale sheet from the bluff; R1 shows dark sand right down to the water.)
    fresh = g.mul(g.one_minus(g.smooth(0.0, 0.06, dfr)), wetband)
    rough = g.mixf(wetband, rough, 0.50)
    rough = g.mixf(fresh, rough, 0.14)
    wet_fp = g.mul(g.mx(foot, g.mul(drag, 0.5)), g.mul(wetness, g.one_minus(dry)))    # prints in wet sand seep full
    rough = g.mixf(g.mul(wet_fp, 0.8), rough, 0.12)
    # standing water and the swash sheet: the sand seen through a thin sheet, the sky mirrored on top.  Wind ruffle
    # too fine for a pixel is carried by roughness with distance (the bump map goes flat there, which made the first
    # pass's reflections glassy smears)
    water = g.mx(pool, film)
    far_r = g.smooth(8.0, 140.0, vdist)
    col = g.mix(g.mul(water, 0.6), col, g.mix(1.0, c_wet, (0.80, 0.80, 0.80), blend='MULTIPLY'))
    rough = g.mixf(water, rough, g.add(0.022, g.mul(far_r, 0.085)))
    col = g.mix(foam, col, (0.80, 0.80, 0.78))
    rough = g.mixf(foam, rough, 0.7)
    # ---------------------------------------------------------------------- macro layer across the beach (by d_shore)
    # strand lines: last night's high-water wrack / shell lag a few metres seaward of the shingle (d 2-6 m), and a
    # fainter neap line further down (d ~ 35-45 m)
    strand = g.mul(g.one_minus(g.smooth(1.2, 3.0, g.math('ABSOLUTE', g.sub(dj, 4.0)))),
                   g.smooth(0.35, 0.65, g.noise(g.combxyz(g.div(ssh, 3.0), g.div(dsh, 0.8), 0.0), 1.0, 4, 0.6)))
    neap = g.mul(g.one_minus(g.smooth(2.0, 6.0, g.math('ABSOLUTE', g.sub(dj, 40.0)))), 0.5)
    c_wrack = g.ramp(n_fine, [(0.3, (0.05, 0.045, 0.03)), (0.6, (0.32, 0.30, 0.26)), (0.8, (0.11, 0.09, 0.05))])
    col = g.mix(g.mul(g.mul(g.mx(strand, g.mul(neap, strand)), 0.75), g.one_minus(water)), col, c_wrack)
    # --- relief as heights (m).  Ripple marks ~9 cm crest to crest on the wet lower beach (visible at 1 m), a second
    # set crossing at ~60 deg in the runnels; megaripples carry the pattern to 100 m and beyond.
    ripples2 = g.wave(rip_v, 1.5, dist=2.0, detail=2.0, dscale=0.3, kind='BANDS', direction='Y', profile='SAW')
    rotx = g.node('ShaderNodeVectorRotate', rotation_type='Z_AXIS')
    g.set(rotx.inputs['Vector'], rip_v); rotx.inputs['Angle'].default_value = math.radians(60)
    ripples3 = g.wave(rotx.outputs[0], 3.0, dist=1.5, detail=2.0, dscale=0.5, kind='BANDS', direction='Y',
                      profile='SIN')
    ripples = g.mixf(g.mul(runnel, 0.6), rip_t, g.mul(g.add(rip_t, ripples3), 0.5))
    h_rip = g.mul(g.add(g.mul(ripples, 0.7), g.mul(ripples2, 0.3)), g.mul(rip_m, 0.011))
    h_small = g.add(h_rip, g.mul(grain, 0.006))
    h_small = g.add(h_small, g.add(g.mul(pock, -0.006), g.mul(cast, 0.007)))
    h_small = g.add(h_small, g.mul(g.sub(mega, 0.5), 0.03))
    # boot prints (3-4 cm deep with a pushed-up rim), drag grooves, kicked-up lumps and churn
    h_small = g.add(h_small, g.add(g.add(g.mul(foot, -0.035), g.mul(drag, -0.02)),
                                   g.add(g.add(g.mul(rim, 0.014), g.mul(lump, 0.035)), g.mul(churn, 0.11))))
    h_small = g.add(h_small, g.add(g.mul(clod, 0.022), g.mul(scuff, -0.022)))
    h_macro = g.mul(g.sub(g.add(r_big, r_run), 0.9), 0.25)
    # water is flat: inside a pool the height is the table's, not the sand's (a faint wind ruffle only)
    ruffle = g.mul(g.noise(g.vmath('MULTIPLY', shore, (2.0, 5.0, 1.0)), 1.0, 2, 0.5), 0.0016)
    hgt = g.mixf(water, g.add(h_macro, h_small), ruffle)
    hgt_fine = g.mul(h_small, g.one_minus(water))        # the part that is safe as true displacement (zero-mean, cm)

    # ---------------------------------------------------------------------- shingle (7-8 cm rounded flint / limestone)
    sh_w = g.smooth(0.25, 0.6, g.add(W('shingle'), g.mul(g.sub(n_mid, 0.5), 0.5)))
    vor_c = g.voronoi(wc, 13.0, out='Color', rand=1.0)
    vor_d = g.voronoi(wc, 13.0, out='Distance', rand=1.0)
    vor_c2 = g.voronoi(wc, 31.0, out='Color', rand=1.0)
    vor_d2 = g.voronoi(wc, 31.0, out='Distance', rand=1.0)
    cr, cg_, cb = g.sepcolor(vor_c)
    stone_c = g.ramp(cr, [(0.0, (0.13, 0.13, 0.13)), (0.25, (0.22, 0.215, 0.20)), (0.45, (0.30, 0.28, 0.24)),
                          (0.6, (0.17, 0.175, 0.18)), (0.75, (0.30, 0.26, 0.20)), (0.9, (0.36, 0.35, 0.32)),
                          (1.0, (0.09, 0.09, 0.095))])
    cr2, _, _ = g.sepcolor(vor_c2)
    stone_c2 = g.ramp(cr2, [(0.0, (0.15, 0.15, 0.15)), (0.5, (0.30, 0.28, 0.25)), (1.0, (0.42, 0.40, 0.36))])
    small = g.smooth(0.42, 0.25, vor_d)                    # gaps between big stones show smaller gravel
    stone_col = g.mix(g.one_minus(small), stone_c, stone_c2)
    stone_col = g.mix(0.25, stone_col, g.mul(g.noise(wc, 25.0, 3, 0.6), 1.0), blend='MULTIPLY')
    dome = g.one_minus(g.pow(g.mul(vor_d, 2.4), 2.0))
    dome2 = g.one_minus(g.pow(g.mul(vor_d2, 2.4), 2.0))
    sh_h = g.mul(g.mx(g.mul(dome, 0.05), g.mul(dome2, 0.022)), 1.0)
    sh_wet = g.one_minus(g.smooth(2.2, 3.2, pz))           # stones below the high-water line wet / stained
    stone_col = g.mix(g.mul(sh_wet, 0.55), stone_col, g.mix(1.0, stone_col, (0.45, 0.42, 0.38), blend='MULTIPLY'))
    sh_rough = g.mixf(sh_wet, g.add(0.45, g.mul(cg_, 0.3)), 0.22)
    col = g.mix(sh_w, col, stone_col)
    rough = g.mixf(sh_w, rough, sh_rough)
    hgt = g.mixf(sh_w, hgt, sh_h)
    hgt_fine = g.mixf(sh_w, hgt_fine, sh_h)
    water = g.mul(water, g.one_minus(sh_w))

    # ---------------------------------------------------------------------- dune and marsh behind the shingle (east)
    grass_n = g.noise(wc, 1.8, 6, 0.65)
    c_marram = g.ramp(grass_n, [(0.3, (0.17, 0.17, 0.10)), (0.7, (0.27, 0.25, 0.16))])
    dune_mix = g.smooth(0.35, 0.65, g.add(grass_n, g.mul(g.noise(wc, 0.2, 3), 0.3)))
    c_dune = g.mix(dune_mix, c_dry, c_marram)
    col = g.mix(W('dune'), col, c_dune)
    rough = g.mixf(W('dune'), rough, 0.85)
    marsh_n = g.noise(wc, 0.6, 5, 0.6)
    c_marsh = g.ramp(marsh_n, [(0.25, (0.045, 0.05, 0.03)), (0.5, (0.09, 0.095, 0.05)), (0.75, (0.13, 0.12, 0.07))])
    marsh_wet = g.smooth(0.62, 0.7, marsh_n)
    col = g.mix(W('marsh'), col, g.mix(marsh_wet, c_marsh, (0.03, 0.033, 0.03)))
    rough = g.mixf(W('marsh'), rough, g.mixf(marsh_wet, 0.8, 0.08))

    # ---------------------------------------------------------------------- bluff: rough grass, bracken, gorse, earth
    gn1 = g.noise(wc, 0.9, 6, 0.7)
    gn2 = g.noise(wc, 7.0, 5, 0.6)
    c_grass = g.ramp(gn1, [(0.25, (0.06, 0.075, 0.032)), (0.5, (0.10, 0.11, 0.05)), (0.7, (0.15, 0.145, 0.075)),
                           (0.85, (0.21, 0.19, 0.12))])           # June grass with last year's straw through it
    c_grass = g.mix(0.35, c_grass, g.ramp(gn2, [(0.3, (0.6, 0.6, 0.6)), (0.7, (1.1, 1.05, 1.0))]), blend='MULTIPLY')
    c_bracken = g.ramp(gn2, [(0.3, (0.07, 0.095, 0.03)), (0.6, (0.12, 0.13, 0.04)), (0.8, (0.20, 0.12, 0.06))])
    c_gorse = g.ramp(gn2, [(0.35, (0.025, 0.035, 0.018)), (0.65, (0.05, 0.06, 0.03)), (0.95, (0.35, 0.28, 0.03))])
    c_earth = g.ramp(gn1, [(0.3, (0.17, 0.125, 0.07)), (0.7, (0.29, 0.22, 0.13))])  # raw loess / loam: pale brown
    # large patches (tens of metres): lusher hollows, dry straw-coloured slopes, darker scrub clumps
    patch = g.noise(wc, 0.018, 4, 0.55)
    patch2 = g.noise(wc, 0.07, 4, 0.6)
    c_grass = g.mix(g.smooth(0.55, 0.75, patch), c_grass, (0.17, 0.15, 0.085))
    c_grass = g.mix(g.smooth(0.45, 0.25, patch), c_grass, (0.05, 0.07, 0.03))
    scrub = g.smooth(0.6, 0.72, patch2)
    vegc = g.mix(W('bracken'), c_grass, c_bracken)
    vegc = g.mix(g.smooth(0.2, 0.5, g.mx(W('gorse'), g.mul(scrub, 0.8))), vegc, c_gorse)
    # bare ground in gullies, landslip scars and on the footpaths (terrain_model 'bare'): crisp-edged, readable from
    # the sea as pale scars and threads across the face
    vegc = g.mix(g.mul(g.smooth(0.3, 0.55, g.add(W('bare'), g.mul(g.sub(gn2, 0.5), 0.2))), 0.95), vegc, c_earth)
    # burnt (smoke_dust.grass_fires): black char + grey ash, revealed by scene['omaha_burn']
    burnt = g.mul(W('burnt'), burn)
    burnt = g.smooth(0.15, 0.45, g.add(burnt, g.mul(g.sub(gn1, 0.5), 0.35)))
    c_burn = g.ramp(gn2, [(0.3, (0.012, 0.011, 0.010)), (0.6, (0.03, 0.028, 0.026)), (0.85, (0.12, 0.115, 0.11))])
    vegc = g.mix(burnt, vegc, c_burn)
    vmask = W('bluff')
    col = g.mix(vmask, col, vegc)
    rough = g.mixf(vmask, rough, 0.9)
    tuss = g.mul(g.noise(wc, 2.5, 4, 0.6), 0.06)
    hgt = g.mixf(vmask, hgt, tuss)
    hgt_fine = g.mixf(vmask, hgt_fine, tuss)

    # ---------------------------------------------------------------------- fields, hedgerow banks, woods, villages
    fr = W('fieldrand')
    c_field = g.ramp(fr, [(0.0, (0.07, 0.10, 0.035)), (0.30, (0.10, 0.12, 0.045)), (0.45, (0.08, 0.11, 0.05)),
                          (0.55, (0.15, 0.15, 0.07)), (0.70, (0.11, 0.13, 0.06)), (0.80, (0.18, 0.13, 0.08)),
                          (0.90, (0.09, 0.11, 0.04)), (1.0, (0.13, 0.12, 0.06))], interp='CONSTANT')
    # crop rows / mowing lines: bands in a per-field direction
    ang = g.mul(fr, 6.283)
    rotf = g.node('ShaderNodeVectorRotate', rotation_type='Z_AXIS')
    g.set(rotf.inputs['Vector'], wc); g.set(rotf.inputs['Angle'], ang)
    rows = g.wave(rotf.outputs[0], 0.35, dist=0.5, detail=1, kind='BANDS', direction='X')
    plough = g.smooth(0.78, 0.8, fr)
    plough = g.mul(plough, g.one_minus(g.smooth(0.85, 0.87, fr)))
    c_field = g.mix(g.mul(rows, g.add(0.12, g.mul(plough, 0.3))), c_field, (0.03, 0.03, 0.02))
    c_field = g.mix(0.3, c_field, g.ramp(gn1, [(0.3, (0.75, 0.75, 0.75)), (0.7, (1.15, 1.1, 1.05))]), blend='MULTIPLY')
    col = g.mix(W('field'), col, c_field)
    rough = g.mixf(W('field'), rough, 0.88)
    col = g.mix(W('hedge'), col, (0.03, 0.04, 0.018))
    col = g.mix(W('wood'), col, (0.025, 0.035, 0.016))
    c_vill = g.ramp(gn1, [(0.3, (0.06, 0.07, 0.035)), (0.6, (0.12, 0.11, 0.07))])
    col = g.mix(g.mul(W('village'), 0.8), col, c_vill)

    # ---------------------------------------------------------------------- roads, ditches, rock
    c_road = g.ramp(gn2, [(0.3, (0.08, 0.077, 0.07)), (0.7, (0.14, 0.13, 0.115))])
    c_road = g.mix(g.smooth(0.55, 0.7, n_mid), c_road, c_dry)      # wind-blown sand on the beach road
    rd = g.smooth(0.3, 0.7, W('road'))
    col = g.mix(rd, col, c_road)
    rough = g.mixf(rd, rough, 0.8)
    hgt = g.mixf(rd, hgt, g.mul(n_fine, 0.004))
    hgt_fine = g.mixf(rd, hgt_fine, g.mul(n_fine, 0.004))
    col = g.mix(W('ditch'), col, g.mix(g.smooth(0.6, 0.9, W('ditch')), c_earth, (0.04, 0.035, 0.025)))
    strata = g.wave(wc, 0.6, dist=3.0, detail=4, kind='BANDS', direction='Z')
    c_rock = g.ramp(g.add(g.mul(strata, 0.5), g.mul(gn1, 0.5)), [(0.2, (0.16, 0.15, 0.13)), (0.5, (0.28, 0.26, 0.22)),
                                                                  (0.8, (0.36, 0.34, 0.30))])
    rk = g.smooth(0.3, 0.6, g.add(W('rock'), g.mul(g.sub(gn1, 0.5), 0.6)))
    col = g.mix(rk, col, c_rock)
    rough = g.mixf(rk, rough, 0.75)
    hgt = g.mixf(rk, hgt, g.mul(strata, 0.08))
    hgt_fine = g.mixf(rk, hgt_fine, g.mul(strata, 0.08))

    # ---------------------------------------------------------------------- output
    # with true displacement the geometry carries the centimetre relief; the bump then only adds what is finer than
    # the dicing (and the displacement graph is NOT also compiled into the surface shader - method 'DISPLACEMENT',
    # not 'BOTH': with 'BOTH' this material ran out of SVM stack space)
    nrm = g.bump(hgt, 0.55 if displacement else 1.0, 1.0)
    # water sheets get a stronger mirror than plain Fresnel water (specular level 1.0 = F0 0.08): on film the pools
    # read as bright as the sky (LOOK.md 4 / 5); everything else keeps the default 0.5
    # round 2b: NO specular at all on plain sand, damp or saturated.  Any dielectric coat, however weak, mirrors a
    # third of the sky at the 3-10 degree angles every camera of the film sees the flat at (Fresnel), and turned the
    # dark wet sand of the first passes into a pale blue-grey sheet.  Sand grains shadow each other: only water, the
    # swash band and seeping boot prints shine.
    is_sand = g.clamp01(g.sub(1.0, g.add(g.add(sh_w, vmask), g.add(g.add(rd, rk), g.add(W('dune'), W('marsh'))))))
    spec_l = g.mixf(is_sand, 0.5, g.mul(wet_fp, 0.5))
    spec_l = g.mx(spec_l, g.mul(g.add(g.mul(wetband, 0.10), g.mul(fresh, 0.40)), g.one_minus(sh_w)))
    spec_w = g.mixf(g.mul(foam, g.one_minus(sh_w)), g.mixf(water, spec_l, 1.0), 0.3)
    bsdf = g.principled(base=col, rough=rough, normal=nrm, spec=spec_w)
    disp = None
    if displacement:
        # zero-mean heights so the displaced surface stays on ground_z (feet and props do not sink): subtract the
        # mean of each surface's height function (sand ~1.3 cm, shingle domes ~2.5 cm, tussocks ~3 cm, rock ~4 cm)
        hmean = g.mixf(sh_w, 0.009, 0.025)
        hmean = g.mixf(vmask, hmean, 0.03)
        hmean = g.mixf(rd, hmean, 0.002)
        hmean = g.mixf(rk, hmean, 0.04)
        dn = g.node('ShaderNodeDisplacement')
        # 'disp_fade' (0 = full relief; a mesh without the attribute reads 0): world.build_sand_patch fades the
        # relief out toward the edges of its patch
        # no true relief in the swash zone and the few metres above it: the swash front, its foam line and the
        # residue arcs are drawn by height above the water, and on displaced megaripples (3 cm = 1.5 m on the 1:50
        # flat) those contours came out as white zigzag scribbles.  The swash planes that sand smooth anyway; the
        # bump still carries the ripple marks there.
        sw_keep = g.smooth(g.mul(SW, 1.5), g.add(g.mul(SW, 1.5), 0.15), h)
        g.set(dn.inputs['Height'], g.mul(g.mul(g.sub(hgt_fine, hmean), sw_keep), g.one_minus(g.attr('disp_fade'))))
        dn.inputs['Scale'].default_value = 1.0
        dn.inputs['Midlevel'].default_value = 0.0
        disp = dn.outputs[0]
    g.output_material(bsdf.outputs[0], displacement=disp)
    try:
        mat.displacement_method = 'DISPLACEMENT' if displacement else 'BUMP'
    except Exception as e:
        print('[world_mats] skipped:', e)
    return mat


# ======================================================================================================== sea
def sea_material(name='omaha_sea'):
    """Grey-green Channel water; churned sandy brown and see-through in the shallows; foam from the 'foam' attribute
    written by the SeaSurf geometry nodes (whitecaps, breakers on the bars, swash at the edge)."""
    mat, g = new_material(name)
    depth = g.attr('depth')
    foam_a = g.attr('foam')
    wc = g.texcoord('Object')
    P = g.geom('Position')
    # water body colour by depth: brown suspended sand near the shore -> murky grey-green offshore
    c_shallow = (0.17, 0.15, 0.105)                              # round 2b: a little paler - turbid, aerated surf
    c_mid = (0.075, 0.088, 0.07)
    c_deep = (0.022, 0.034, 0.032)
    churn = g.noise(wc, 0.05, 3, 0.5)
    body = g.mix(g.smooth(0.2, 1.6, g.add(depth, g.mul(g.sub(churn, 0.5), 1.0))), c_shallow, c_mid)
    body = g.mix(g.smooth(1.5, 6.0, depth), body, c_deep)
    trans = g.one_minus(g.smooth(0.05, 0.6, depth))              # thin swash films show the sand
    # capillary / chop detail as bump (geometry carries the swell)
    sh = _shore_coords(g)
    n1 = g.noise(g.vmath('MULTIPLY', sh, (0.7, 1.4, 1.0)), 0.9, 6, 0.6, dist=0.4)
    n2 = g.noise(g.vmath('MULTIPLY', sh, (1.0, 1.8, 1.0)), 5.0, 4, 0.55)
    n3 = g.noise(wc, 22.0, 3, 0.5)
    # round 2: half as much chop again (R1: the shallows are ruffled, not a glass sheet), still a sky mirror
    ripple = g.add(g.add(g.mul(n1, 0.13), g.mul(n2, 0.045)), g.mul(n3, 0.006))
    # wavelets of 1-3 m riding the swell in open water (the mesh carries waves from ~2 m up, the ripples above stop
    # at ~1 m: without this band a long lens sees smooth dunes); none in the shallows, where the surf rules
    # (they run before the wind and change shape as they go: the scene clock moves the pattern and morphs it)
    secs = sc_attr(g, 'omaha_secs')
    n0 = g.noise(g.vmath('ADD', g.vmath('MULTIPLY', sh, (0.6, 1.5, 1.0)),
                         g.combxyz(g.mul(secs, 0.35), g.mul(secs, -0.9), g.mul(secs, 0.5))), 0.33, 4, 0.55, dist=0.6)
    ripple = g.add(ripple, g.mul(g.mul(n0, 0.32), g.smooth(1.5, 5.0, depth)))
    nrm = g.bump(ripple, 0.9, 1.0)
    # foam: streaky lace (ridged, distorted noise stretched along the crests) + bubble speckle, gated by 'foam'
    fv = g.vmath('MULTIPLY', sh, (0.35, 1.0, 1.0))
    r1 = g.noise(fv, 1.1, 5, 0.62, dist=1.8)
    ridge = g.one_minus(g.math('ABSOLUTE', g.sub(g.mul(r1, 2.0), 1.0)))
    lace = g.smooth(0.72, 0.92, ridge)
    blot = g.smooth(0.48, 0.68, g.noise(fv, 0.45, 6, 0.6, dist=0.9))
    bub = g.smooth(0.25, 0.05, g.voronoi(wc, 26.0, out='Distance'))
    foam_tex = g.mx(g.mul(lace, 0.9), g.mul(blot, 0.8))
    foam_tex = g.mx(foam_tex, g.mul(bub, 0.35))
    fa = g.clamp01(foam_a)
    # dense white water where the attribute is high, broken lace where it is fading
    foam = g.smooth(0.0, 0.35, g.sub(g.add(g.mul(fa, 1.2), g.mul(foam_tex, 0.9)), 0.9))
    foam = g.mx(foam, g.mul(g.smooth(0.8, 1.0, fa), g.add(0.6, g.mul(foam_tex, 0.4))))
    foam = g.mul(foam, g.smooth(-0.02, 0.05, depth))
    c_foam = g.mix(g.smooth(0.0, 1.0, depth), (0.55, 0.50, 0.42), (0.72, 0.72, 0.70))
    # round 2b: wavelets smaller than a pixel cannot be carried by the bump map (it flattens with distance, which
    # gave glassy reflections twice the height of the obstacles); their slopes go into the roughness instead, so
    # reflections break up into a soft dark smear under each obstacle (R1: 'ruffled shallows')
    vdist = g.node('ShaderNodeCameraData').outputs['View Distance']
    w_rough = g.add(0.045, g.mul(g.smooth(5.0, 110.0, vdist), 0.20))
    water = g.principled(base=body, rough=w_rough, ior=1.333, trans=trans, normal=nrm, spec=0.5)
    foam_b = g.principled(base=c_foam, rough=0.75, normal=nrm, sss=0.2, sss_radius=(0.1, 0.1, 0.1))
    out = g.mixshader(foam, water.outputs[0], foam_b.outputs[0])
    # the last few centimetres of the swash film are not drawn as geometry (a water mesh lying within millimetres of
    # the sand gives contour blotches); the ground material draws that film as wetness and glint instead
    film = g.smooth(0.008, 0.05, depth)
    tr = g.node('ShaderNodeBsdfTransparent')
    out = g.mixshader(film, tr.outputs[0], out)
    # craft (round 2, craft owner): the sea faces that dip under a hull (between the ring snapped onto the hull skin
    # and the points pushed under the bottom, attribute 'hull_in' from SeaSurf2) are not drawn, so no sea surface
    # shows inside open boats above their own well water
    hin = g.smooth(0.01, 0.04, g.attr('hull_in'))
    out = g.mixshader(hin, out, tr.outputs[0])
    g.output_material(out)
    return mat


# ======================================================================================================== sky
HORIZON = (0.232, 0.292, 0.358)         # the low sky and the haze (linear, times the sky brightness): pale blue-grey
SKY_LIGHT = 1.6                         # how much more light the sky gives than it shows (node 'omaha_sky_light')
SKY_HOLD = 1.1                          # how much the upper sky is held back for the camera (node 'omaha_sky_hold')
#                                         (1.3 left the close-up sky at 0.69 graded against R2's 0.78)


def sky_world(name='omaha_sky'):
    """Overcast dawn sky: a physical sky (sun position by time) under a stratocumulus deck with breaks; the deck is a
    plane at ~600 m projected per view direction, so it foreshortens correctly to the horizon.  Driven by world custom
    properties: sun_el, sun_az (deg, compass), cover (0..1), bright (overall), wind_t (cloud drift offset, m)."""
    w = bpy.data.worlds.get(name) or bpy.data.worlds.new(name)
    if w.node_tree is None:
        w.use_nodes = True
    g = NB(w.node_tree, clear=True)
    for k, v in (('sun_el', 3.3), ('sun_az', 58.0), ('cover', 0.85), ('bright', 1.0), ('wind_t', 0.0),
                 ('glow', 1.0)):
        if k not in w:
            w[k] = v
    # Plain value nodes (set / keyed by world.set_time), not View Layer attributes: the world's importance map is
    # baked without view-layer attributes, which left volumes (lit only by sampled lights) black.
    def A(n):
        nd = g.n.get(n)
        if nd is None:
            nd = g.node('ShaderNodeValue'); nd.name = n; nd.label = n
            nd.outputs[0].default_value = {'omaha_sky_bright': 1.0, 'omaha_cover': 0.9, 'omaha_sun_el': 3.3,
                                           'omaha_sun_az': 58.0, 'omaha_sky_hold': SKY_HOLD, 'omaha_sky_light': SKY_LIGHT}.get(n, 0.0)
        return nd.outputs[0]
    D = g.texcoord('Generated')                                   # view direction
    dx, dy, dz = g.sepxyz(D)
    sky = g.node('ShaderNodeTexSky')
    for t in ('MULTIPLE_SCATTERING', 'NISHITA'):
        try:
            sky.sky_type = t; break
        except Exception as e:
            print('[world_mats] skipped:', e)
    sky.name = 'sky_tex'
    for k, v in (('altitude', 30.0), ('air_density', 1.2), ('aerosol_density', 3.0), ('ozone_density', 1.0),
                 ('sun_disc', False), ('sun_intensity', 1.0)):
        try:
            setattr(sky, k, v)
        except Exception as e:
            print('[world_mats] skipped:', e)
    sky_col = sky.outputs['Color']
    # --- cloud deck (stratocumulus, base ~600 m (defences.json weather.cloud estimate 1,500-4,000 ft))
    dzc = g.mx(dz, 0.015)
    k = g.div(600.0, dzc)
    cx = g.add(g.mul(dx, k), A('omaha_wind_x'))
    cy = g.add(g.mul(dy, k), A('omaha_wind_y'))
    cp = g.combxyz(cx, cy, 0.0)
    big = g.noise(cp, 1 / 2600.0, 3, 0.5)
    lob = g.noise(cp, 1 / 700.0, 6, 0.55, dist=0.25)
    fine = g.noise(cp, 1 / 160.0, 4, 0.6)
    dens = g.add(g.mul(big, 0.5), g.add(g.mul(lob, 0.4), g.mul(fine, 0.18)))
    cover = A('omaha_cover')
    thr = g.sub(1.02, g.mul(cover, 0.62))                          # cover 1 -> nearly closed deck
    c_d = g.smooth(g.sub(thr, 0.18), g.add(thr, 0.08), dens)        # cloud opacity
    c_d = g.mul(c_d, g.smooth(0.012, 0.07, dz))                     # no deck texture at grazing angles (streaks)
    thick = g.smooth(thr, g.add(thr, 0.35), dens)                   # thick parts are darker underneath
    # sun-side glow on the deck (forward scattering through thin cloud), dawn warm
    sel = A('omaha_sun_el'); saz = A('omaha_sun_az')
    sel_r = g.mul(sel, math.pi / 180); saz_r = g.mul(saz, math.pi / 180)
    ce = g.math('COSINE', sel_r)
    sdx = g.mul(g.math('SINE', saz_r), ce); sdy = g.mul(g.math('COSINE', saz_r), ce); sdz = g.math('SINE', sel_r)
    sdir = g.combxyz(sdx, sdy, sdz)
    cosang = g.vmath('DOT_PRODUCT', D, sdir)
    glow = g.pow(g.mx(cosang, 0.0), 6.0)
    glow_w = g.pow(g.mx(cosang, 0.0), 40.0)
    # round 2 (LOOK.md 4: 'a bright, flat, pale blue-grey'): the deck is a cold grey; the glow toward the sun is warm
    # only while the sun is low (dawn), a neutral brightening later in the morning
    warmf = g.clamp01(g.sub(1.0, g.div(sel, 18.0)))
    base_grey = g.mix(thick, (0.470, 0.545, 0.615), (0.268, 0.310, 0.352))
    base_grey = g.mix(g.mul(g.add(glow, g.mul(glow_w, 2.0)), g.mul(g.one_minus(thick), 0.9)), base_grey,
                      g.mix(warmf, (0.78, 0.86, 0.94), (1.05, 0.86, 0.66)))
    # CIE overcast gradient: zenith ~3x horizon
    cie = g.div(g.add(1.0, g.mul(g.mx(dz, 0.0), 2.0)), 3.0)
    cloud_col = g.mix(1.0, base_grey, g.combxyz(cie, cie, cie), blend='MULTIPLY')
    clear = g.mix(1.0, sky_col, (0.62, 0.66, 0.72), blend='MULTIPLY')
    clear = g.mix(0.55, clear, (0.36, 0.40, 0.46))                  # muted by haze above the deck gaps
    col = g.mix(c_d, clear, cloud_col)
    # horizon haze band (visibility ~10 miles - weather.visibility): fade the deck into a pale grey-blue
    hz = g.one_minus(g.smooth(0.0, 0.16, dz))
    # round 2b: the low sky is DARKER than the deck overhead (CIE overcast: the zenith is about three times the
    # horizon), so the ground - lit by the whole sky - stands at about half the brightness of the sky behind it
    # instead of a quarter (the references: sand 0.45-0.63 against a sky of 0.70-0.78); HORIZON is also the colour
    # of the in-render haze (world.AIR_COLOR)
    haze_col = g.mix(g.mul(g.mul(glow, 0.8), warmf), HORIZON, (0.50, 0.42, 0.34))
    col = g.mix(hz, col, haze_col)
    # what the camera (and a mirror) sees of the upper sky is held back and a little bluer: film holds a bright sky
    # that a linear render clips (R2: a blue-grey gradient, paler at the horizon).  The light on the ground is not
    # changed by this.
    lp = g.node('ShaderNodeLightPath')
    seen = g.mx(lp.outputs['Is Camera Ray'], lp.outputs['Is Glossy Ray'])
    up = g.mx(dz, 0.0)
    held = g.mix(1.0, col, g.mix(g.smooth(0.0, 0.6, up), (0.97, 1.0, 1.04), (0.80, 0.96, 1.15)), blend='MULTIPLY')
    held = g.vscale(held, g.div(1.0, g.add(1.0, g.mul(up, A('omaha_sky_hold')))))
    # ... and the light the sky gives is stronger than the sky looks ('omaha_sky_light', default 1.6): the references
    # hold sand at 0.45-0.63 under a sky of 0.75 - less than a stop apart - where a linear render of a thick overcast
    # puts wet sand two stops under the horizon.  A deliberate lighting cheat (a DP's fill), not physics.
    col = g.mix(seen, g.vscale(col, A('omaha_sky_light')), held)
    # below the horizon: dark sea-grey (only seen in reflections / lighting)
    # (a rough mirror at a grazing angle - the ruffled sea, the swash band - reaches below the horizon too: what it
    # meets there in reality is more bright sea, not darkness)
    below = g.smooth(0.0, -0.05, dz)
    col = g.mix(below, col, g.mix(lp.outputs['Is Glossy Ray'], (0.05, 0.06, 0.065), tuple(0.85 * v for v in HORIZON)))
    bg = g.node('ShaderNodeBackground')
    g.set(bg.inputs['Color'], col)
    g.set(bg.inputs['Strength'], A('omaha_sky_bright'))
    out = g.node('ShaderNodeOutputWorld')
    g.link(bg.outputs[0], out.inputs['Surface'])
    try:
        w.cycles.sampling_method = 'MANUAL'
        w.cycles.sample_map_resolution = 1024
    except Exception as e:
        print('[world_mats] skipped:', e)
    return w


# ======================================================================================================== props
def rust_steel(name='omaha_rust_steel'):
    """Mild steel of the beach obstacles after months in the tide (round 2b, against LOOK.md R1 / R2 / R4 / R5 and the
    production photograph): NEAR-BLACK mill scale and wet steel with orange rust in blooms, on the edges and in
    vertical run-off streaks - about half the surface, different on every obstacle (per-instance offset, hue and
    value) - a dark wet band with weed at the foot, a sheen on up-facing flanges.  The first pass was one flat
    milk-chocolate brown and read as timber."""
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    P = g.geom('Position'); _, _, pz = g.sepxyz(P)
    sea_z = sc_attr(g, 'omaha_sea_z')
    rnd = g.objinfo('Random')
    p = g.vmath('ADD', wc, g.combxyz(g.mul(rnd, 17.0), g.mul(rnd, 31.0), g.mul(rnd, 7.0)))
    n = g.noise(p, 1.5, 4, 0.55)                                   # blooms 30-70 cm across
    n3 = g.noise(p, 7.0, 4, 0.65)
    n2 = g.noise(p, 34.0, 4, 0.6)                                  # pitting
    m = g.add(g.add(g.mul(n, 0.74), g.mul(n3, 0.16)), g.add(g.mul(n2, 0.10), g.mul(g.sub(rnd, 0.5), 0.20)))    # some all rust, some nearly all black scale
    c = g.ramp(m, [(0.415, (0.032, 0.029, 0.030)), (0.47, (0.066, 0.033, 0.022)), (0.53, (0.130, 0.050, 0.023)),
                   (0.63, (0.185, 0.066, 0.027)), (0.80, (0.215, 0.082, 0.033))])
    # pitting and flaking: dark specks and scabs through the rust, so a beam at arm's length is not one flat tone
    scab = g.smooth(0.52, 0.66, g.noise(p, 16.0, 3, 0.7))
    c = g.mix(g.mul(scab, 0.55), c, g.mix(1.0, c, (0.42, 0.36, 0.34), blend='MULTIPLY'))
    c = g.mix(g.mul(g.smooth(0.62, 0.72, n2), 0.5), c, (0.030, 0.024, 0.022))
    # per-obstacle value and hue (some nearly black, some red-brown, some ochre)
    # (second half of round 2b: less of it ochre and a little more black scale - the beam nearest the lens of the
    # ground frame was one yellow-brown plank, saturation 0.24 against R4's 0.14)
    val = g.add(0.66, g.mul(g.math('FRACT', g.mul(rnd, 7.31)), 0.50))
    c = g.vscale(c, val)
    c = g.hsv(c, h=g.add(0.482, g.mul(g.math('FRACT', g.mul(rnd, 3.17)), 0.028)), s=0.92, v=1.0)
    rusty = g.smooth(0.43, 0.55, m)
    rough = g.add(g.mixf(rusty, 0.40, 0.85), g.mul(g.sub(n2, 0.5), 0.2))
    # the foot: dark and wet below the last swash, weed slime near the sand
    _, _, z_local = g.sepxyz(wc)                                   # prototypes stand on their origin
    wet = g.one_minus(g.smooth(0.05, 0.55, g.add(g.sub(pz, sea_z), g.mul(g.sub(n3, 0.5), 0.25))))
    c = g.mix(g.mul(wet, 0.6), c, g.mix(1.0, c, (0.38, 0.38, 0.40), blend='MULTIPLY'))
    rough = g.mixf(wet, rough, 0.22)
    slime = g.one_minus(g.smooth(0.05, 0.55, g.add(z_local, g.mul(n2, 0.3))))
    c = g.mix(g.mul(slime, 0.45), c, g.mix(n2, (0.022, 0.028, 0.012), (0.05, 0.05, 0.022)))
    c, rough, barn = _intertidal(g, c, rough, pz, wc, n2, weed=0.12)
    nrm = g.bump(g.add(g.add(g.mul(n2, 0.6), g.mul(n3, 0.4)), g.mul(barn, 0.6)), 0.35, 0.012)
    # rust is matt (no coat: at a grazing angle a coat mirrors the sky and the rust goes blue-grey at a distance);
    # the black scale and the wet foot keep a sheen
    b = g.principled(base=c, rough=rough, metal=g.mul(g.one_minus(rusty), 0.35), normal=nrm,
                     spec=g.mx(g.mixf(rusty, 0.5, 0.04), g.mul(wet, 0.5)))
    g.output_material(b.outputs[0])
    return mat


def _intertidal(g, c, rough, pz, wc, n, weed=0.30):
    """Intertidal fouling by world height (obstacles stood in the tide for months): green-brown weed slime below the
    high-water mark (z 2.75 m MSL), thicker downward; white-grey barnacle speckle below mid-tide (z ~0).
    weed: how much of the slime shows (the steel of round 2b keeps its rust: 0.12)."""
    weed_m = g.one_minus(g.smooth(-0.5, 2.9, g.add(pz, g.mul(g.sub(n, 0.5), 1.2))))
    c = g.mix(g.mul(weed_m, weed), c, g.mix(n, (0.025, 0.032, 0.012), (0.06, 0.055, 0.02)))
    rough = g.mixf(g.mul(weed_m, 2.0 * weed), rough, 0.25)
    vd = g.voronoi(wc, 55.0, out='Distance')
    barn = g.mul(g.smooth(0.22, 0.12, vd), g.one_minus(g.smooth(-0.4, 0.4, g.add(pz, g.mul(g.sub(n, 0.5), 0.8)))))
    c = g.mix(g.mul(barn, 0.85), c, (0.42, 0.41, 0.38))
    rough = g.mixf(barn, rough, 0.8)
    return c, rough, barn


def wet_wood(name='omaha_log'):
    """Pine logs of the stakes and ramps: grey weathered wood, bark patches, dark wet tidal staining, slime at the foot."""
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    P = g.geom('Position'); _, _, pz = g.sepxyz(P)
    sea_z = sc_attr(g, 'omaha_sea_z')
    grain = g.wave(g.vmath('MULTIPLY', wc, (1.0, 1.0, 0.08)), 6.0, dist=8.0, detail=4, kind='RINGS')
    n = g.noise(wc, 4.0, 5, 0.6)
    c = g.ramp(g.add(g.mul(grain, 0.4), g.mul(n, 0.6)), [(0.2, (0.06, 0.05, 0.04)), (0.5, (0.13, 0.11, 0.085)),
                                                          (0.8, (0.20, 0.18, 0.15))])
    bark = g.smooth(0.55, 0.62, g.noise(wc, 1.8, 3, 0.5))
    c = g.mix(bark, c, (0.05, 0.04, 0.03))
    stain = g.one_minus(g.smooth(-0.2, 0.4, g.sub(pz, g.add(-0.6, g.mul(n, 0.6)))))
    c = g.mix(g.mul(stain, 0.6), c, (0.04, 0.045, 0.03))
    wet = g.one_minus(g.smooth(0.0, 0.5, g.sub(pz, sea_z)))
    c = g.mix(g.mul(wet, 0.6), c, g.mix(1.0, c, (0.45, 0.45, 0.45), blend='MULTIPLY'))
    rough = g.mixf(wet, 0.85, 0.3)
    c, rough, barn = _intertidal(g, c, rough, pz, wc, n)
    nrm = g.bump(g.add(g.add(grain, g.mul(n, 0.5)), g.mul(barn, 0.8)), 0.4, 0.01)
    b = g.principled(base=c, rough=rough, normal=nrm)
    g.output_material(b.outputs[0])
    return mat


def teller_paint(name='omaha_teller'):
    """Teller mine: dark yellow / field-grey paint, rusted edges, wet."""
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    n = g.noise(wc, 25.0, 5, 0.6)
    rnd = g.objinfo('Random')
    paint = g.mix(g.smooth(0.4, 0.6, rnd), (0.13, 0.12, 0.07), (0.09, 0.095, 0.085))
    c = g.mix(g.smooth(0.55, 0.7, n), paint, (0.16, 0.07, 0.03))
    b = g.principled(base=c, rough=g.add(0.4, g.mul(n, 0.3)), normal=g.bump(n, 0.2, 0.005))
    g.output_material(b.outputs[0])
    return mat


def stone_material(name='omaha_pebble'):
    """Beach pebbles (flint, limestone, quartzite): per-instance colour, wet below the high-water line."""
    mat, g = new_material(name)
    rnd = g.objinfo('Random')
    wc = g.texcoord('Object')
    P = g.geom('Position'); _, _, pz = g.sepxyz(P)
    sea_z = sc_attr(g, 'omaha_sea_z')
    # flint (blue-black to brown-grey), Jurassic limestone (buff), quartzite and sandstone (grey, rust), a few chalky
    # pale ones; dulled by salt and sand film - albedo 0.06-0.38
    c = g.ramp(rnd, [(0.0, (0.06, 0.06, 0.065)), (0.12, (0.13, 0.125, 0.12)), (0.25, (0.24, 0.22, 0.185)),
                     (0.36, (0.10, 0.105, 0.115)), (0.48, (0.29, 0.25, 0.19)), (0.58, (0.34, 0.33, 0.30)),
                     (0.68, (0.18, 0.14, 0.10)), (0.78, (0.25, 0.245, 0.23)), (0.88, (0.38, 0.37, 0.34)),
                     (1.0, (0.08, 0.075, 0.07))], interp='CONSTANT')
    n = g.noise(wc, 60.0, 4, 0.6)
    spots = g.smooth(0.62, 0.7, g.noise(wc, 25.0, 2, 0.5))
    c = g.mix(0.4, c, g.ramp(n, [(0.3, (0.7, 0.7, 0.7)), (0.7, (1.15, 1.12, 1.08))]), blend='MULTIPLY')
    c = g.mix(g.mul(spots, 0.5), c, (0.36, 0.35, 0.32))
    wet = g.one_minus(g.smooth(2.4, 3.1, pz))
    wet2 = g.one_minus(g.smooth(0.0, 0.4, g.sub(pz, sea_z)))
    c = g.mix(g.mul(wet, 0.5), c, g.mix(1.0, c, (0.55, 0.55, 0.55), blend='MULTIPLY'))
    rough = g.mixf(wet, g.add(0.42, g.mul(rnd, 0.25)), 0.25)
    rough = g.mixf(wet2, rough, 0.08)
    b = g.principled(base=c, rough=rough, normal=g.bump(n, 0.15, 0.003))
    g.output_material(b.outputs[0])
    return mat


def plant_material(name, c1, c2, c_dry=None, dry=0.0, trans=0.3, rough=0.55):
    """Leaf / blade material: two-tone by instance random and a noise, optional dead straw fraction, translucency."""
    mat, g = new_material(name)
    rnd = g.objinfo('Random')
    wc = g.texcoord('Object')
    n = g.noise(wc, 3.0, 3, 0.5)
    c = g.mix(g.add(g.mul(rnd, 0.7), g.mul(n, 0.3)), c1, c2)
    if c_dry is not None:
        dm = g.smooth(1.0 - dry - 0.05, 1.0 - dry + 0.05, g.add(g.mul(rnd, 0.6), g.mul(n, 0.4)))
        c = g.mix(dm, c, c_dry)
    burn = sc_attr(g, 'omaha_burn')
    burnt = g.mul(g.attr('burnt', 'Fac', 'INSTANCER'), burn)
    c = g.mix(g.smooth(0.3, 0.5, burnt), c, (0.012, 0.011, 0.01))
    b = g.principled(base=c, rough=rough, spec=0.35)
    tr = g.node('ShaderNodeBsdfTranslucent')
    g.set(tr.inputs['Color'], g.mix(1.0, c, (1.3, 1.4, 0.8), blend='MULTIPLY'))
    out = g.mixshader(trans * 0.5, b.outputs[0], tr.outputs[0])
    g.output_material(out)
    return mat


def masonry(name='omaha_masonry', tint=(0.30, 0.28, 0.24)):
    """Coursed limestone / rendered rubble walls: blocks, mortar, lichen, tidal staining low down (sea wall)."""
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    P = g.geom('Position'); _, _, pz = g.sepxyz(P)
    br = g.node('ShaderNodeTexBrick')
    g.set(br.inputs['Vector'], g.vmath('MULTIPLY', wc, (1.0, 1.0, 1.0)))
    br.inputs['Scale'].default_value = 1.6
    br.inputs['Mortar Size'].default_value = 0.015
    br.inputs['Brick Width'].default_value = 0.7
    br.inputs['Row Height'].default_value = 0.32
    br.offset = 0.45
    g.set(br.inputs['Color1'], tint)
    g.set(br.inputs['Color2'], tuple(c * 0.8 for c in tint))
    g.set(br.inputs['Mortar'], (0.20, 0.19, 0.17))
    n = g.noise(wc, 5.0, 5, 0.6)
    c = g.mix(0.5, br.outputs['Color'], g.ramp(n, [(0.3, (0.65, 0.65, 0.65)), (0.7, (1.2, 1.15, 1.1))]),
              blend='MULTIPLY')
    stain = g.one_minus(g.smooth(1.6, 3.4, g.add(pz, g.mul(n, 0.6))))
    c = g.mix(g.mul(stain, 0.8), c, g.mix(n, (0.05, 0.055, 0.04), (0.10, 0.10, 0.08)))
    lich = g.smooth(0.65, 0.72, g.noise(wc, 2.0, 4, 0.6))
    c = g.mix(g.mul(lich, 0.5), c, (0.22, 0.22, 0.17))
    nrm = g.bump(g.add(g.mul(br.outputs['Fac'], -0.5), g.mul(n, 0.3)), 0.5, 0.02)
    b = g.principled(base=c, rough=g.add(0.75, g.mul(n, 0.2)), normal=nrm)
    g.output_material(b.outputs[0])
    return mat


def simple(name, color, rough=0.8, noise=0.25, scale=4.0, metal=0.0, bump=0.1):
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    n = g.noise(wc, scale, 5, 0.6)
    c = g.mix(noise, color, g.ramp(n, [(0.3, (0.6, 0.6, 0.6)), (0.7, (1.3, 1.25, 1.2))]), blend='MULTIPLY')
    b = g.principled(base=c, rough=g.add(rough - 0.1, g.mul(n, 0.2)), metal=metal, normal=g.bump(n, bump, 0.02))
    g.output_material(b.outputs[0])
    return mat
