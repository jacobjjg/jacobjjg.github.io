"""world_mats.py - materials and the sky for world.py (see world.py for the README).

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
    # ---------------------------------------------------------------------- sand and wetness
    # The flat was last covered by the evening high water (~22:00 on 5 June): the lower beach stays saturated, the
    # upper beach damp, only sand above the high-water mark (z = 2.75 m, defences.json tide.range 5.5 m) is dry.
    h = g.sub(pz, sea_z)                                                  # metres above the water
    n_big = g.noise(wc, 0.035, 4, 0.55)
    n_mid = g.noise(wc, 0.4, 5, 0.6)
    n_fine = g.noise(wc, 9.0, 6, 0.65)
    # saturated sheen band just above the water (capillary fringe) - wider on the flatter lower beach
    sat = g.one_minus(g.smooth(0.03, 0.3, g.add(h, g.mul(g.sub(n_mid, 0.5), 0.3))))
    # damp vs dry by height above low water: saturated below ~LW+2.4 m, damp to the high-water mark, dry above
    damp_lim = g.add(-0.4, g.mul(g.sub(n_big, 0.5), 1.4))                # z of the saturated/damp transition
    wet = g.one_minus(g.smooth(-1.0, 0.6, g.sub(pz, damp_lim)))
    dry = g.smooth(2.55, 3.3, g.add(pz, g.mul(g.sub(n_mid, 0.5), 0.8)))
    # puddles and runnel water in the hollows of the lower beach (cavity attribute: < 0.5 = hollow)
    cav = W('cav')
    puddle = g.mul(g.smooth(0.455, 0.415, g.add(cav, g.mul(g.sub(n_mid, 0.5), 0.03))), g.one_minus(dry))
    puddle = g.mul(puddle, g.smooth(0.35, 0.65, g.noise(wc, 0.25, 3, 0.5)))      # broken, not every hollow holds water
    puddle = g.mul(puddle, g.one_minus(g.smooth(0.8, 2.0, g.sub(pz, sea_z))))
    puddle = g.mul(puddle, g.smooth(0.0, 0.05, h))
    # colours: Normandy beach sand, fine and pale buff-grey; much darker wet
    c_dry = g.ramp(n_fine, [(0.3, (0.33, 0.29, 0.21)), (0.7, (0.40, 0.355, 0.26))])
    c_damp = g.ramp(n_fine, [(0.3, (0.19, 0.16, 0.115)), (0.7, (0.235, 0.20, 0.145))])
    c_wet = g.ramp(n_fine, [(0.3, (0.105, 0.092, 0.07)), (0.7, (0.135, 0.118, 0.088))])
    # darker heavy-mineral streaks and broken-shell speckle on the lower beach
    streak = g.smooth(0.6, 0.72, g.noise(g.vmath('MULTIPLY', shore, (0.15, 2.5, 1.0)), 1.2, 4, 0.5, dist=0.15))
    c_wet = g.mix(g.mul(streak, 0.25), c_wet, (0.07, 0.064, 0.056))
    col = g.mix(wet, c_damp, c_wet)
    col = g.mix(dry, col, c_dry)
    rough = g.mixf(wet, 0.62, 0.34)
    rough = g.mixf(dry, rough, 0.88)
    rough = g.mixf(sat, rough, 0.2)
    col = g.mix(sat, col, g.mix(0.5, c_wet, (0.07, 0.065, 0.055), blend='MULTIPLY'))
    col = g.mix(g.mul(puddle, 0.35), col, c_wet)
    rough = g.mixf(g.mul(puddle, 0.7), rough, 0.05)
    # ---------------------------------------------------------------------- macro layer across the beach (by d_shore)
    # Seen from 50-500 m the flat must not read as one plane: bands parallel to the shore from the tide and the bars.
    dsh = g.attr('d_shore')
    ssh = g.attr('s_shore')
    sdn = g.noise(g.combxyz(g.div(ssh, 90.0), g.div(dsh, 25.0), 0.0), 1.0, 3, 0.6)
    dj = g.add(dsh, g.mul(g.sub(sdn, 0.5), 14.0))                        # wobble the bands along the shore
    # runnels: water lying in the troughs landward of the bars (the 'bar' mask is high on crests)
    bar = W('bar')
    lowb = g.mul(g.smooth(140.0, 200.0, dj), g.one_minus(dry))
    runnel = g.mul(g.mul(g.one_minus(g.smooth(0.05, 0.35, bar)), lowb), g.smooth(0.45, 0.6, g.noise(
        g.combxyz(g.div(ssh, 40.0), g.div(dsh, 6.0), 0.0), 1.0, 3, 0.6)))
    puddle = g.mx(puddle, g.mul(runnel, g.smooth(0.0, 0.08, h)))
    col = g.mix(g.mul(g.smooth(0.3, 0.8, bar), g.mul(lowb, 0.5)), col, g.mix(0.5, col, c_damp))   # drier bar crests
    # strand lines: last night's high-water wrack / shell lag a few metres seaward of the shingle (d 2-6 m), and a
    # fainter neap line further down (d ~ 35-45 m); dark heavy-mineral wash in streaks across the swash zone
    strand = g.mul(g.one_minus(g.smooth(1.2, 3.0, g.math('ABSOLUTE', g.sub(dj, 4.0)))),
                   g.smooth(0.35, 0.65, g.noise(g.combxyz(g.div(ssh, 3.0), g.div(dsh, 0.8), 0.0), 1.0, 4, 0.6)))
    neap = g.mul(g.one_minus(g.smooth(2.0, 6.0, g.math('ABSOLUTE', g.sub(dj, 40.0)))), 0.5)
    c_wrack = g.ramp(n_fine, [(0.3, (0.05, 0.045, 0.03)), (0.6, (0.32, 0.30, 0.26)), (0.8, (0.11, 0.09, 0.05))])
    col = g.mix(g.mul(g.mx(strand, g.mul(neap, strand)), 0.75), col, c_wrack)
    mineral = g.smooth(0.62, 0.75, g.noise(g.combxyz(g.div(ssh, 18.0), g.div(dsh, 1.6), 0.0), 1.0, 5, 0.6))
    col = g.mix(g.mul(g.mul(mineral, g.one_minus(dry)), 0.45), col, (0.045, 0.04, 0.036))
    # the swash film: the last bore runs up and drains back with the surf period, the sand darkens and glints under
    # it (same phase as the SeaSurf geometry: period 6.5 s, crest spacing 34 m, ~12 deg oblique)
    secs = sc_attr(g, 'omaha_secs')
    sph = g.mul(6.2832, g.add(g.div(secs, 6.5), g.add(g.div(dsh, 34.0 / 0.978), g.div(ssh, 34.0 / 0.208))))
    run = g.pow(g.add(0.5, g.mul(g.math('COSINE', g.sub(sph, 0.4)), 0.5)), 1.5)
    film = g.one_minus(g.smooth(0.0, 0.06, g.sub(h, g.mul(run, 0.32))))
    film = g.mul(film, g.smooth(-0.05, 0.02, h))
    col = g.mix(g.mul(film, 0.7), col, g.mix(1.0, c_wet, (0.75, 0.75, 0.75), blend='MULTIPLY'))
    rough = g.mixf(g.mul(runnel, g.smooth(0.0, 0.08, h)), rough, 0.06)
    rough = g.mixf(film, rough, 0.04)
    # ripple marks (5-10 cm wavelength) on the wet lower beach, plus wind/swash lineation higher up; the coordinates
    # are domain-warped (no straight, tiled-looking crests) and a second set crosses at ~60 deg in the runnels
    warp = g.vmath('SUBTRACT', g.noise(wc, 0.45, 3, 0.5, out='Color'), (0.5, 0.5, 0.5))
    rip_v = g.vmath('ADD', shore, g.vscale(warp, 0.9))
    ripples = g.wave(rip_v, 11.0, dist=6.0, detail=3.0, dscale=0.6, kind='BANDS', direction='Y', profile='SIN')
    ripples2 = g.wave(rip_v, 4.5, dist=9.0, detail=2.0, dscale=0.3, kind='BANDS', direction='Y', profile='SAW')
    rotx = g.node('ShaderNodeVectorRotate', rotation_type='Z_AXIS')
    g.set(rotx.inputs['Vector'], rip_v); rotx.inputs['Angle'].default_value = math.radians(60)
    ripples3 = g.wave(rotx.outputs[0], 9.0, dist=5.0, detail=2.0, dscale=0.5, kind='BANDS', direction='Y',
                      profile='SIN')
    ripples = g.mixf(g.mul(runnel, 0.6), ripples, g.mul(g.add(ripples, ripples3), 0.5))
    rip_m = g.mul(g.one_minus(dry), g.one_minus(puddle))
    rip_m = g.mul(rip_m, g.smooth(0.3, 0.6, g.noise(wc, 0.12, 2, 0.5)))
    hgt = g.mul(g.add(g.mul(ripples, 0.7), g.mul(ripples2, 0.3)), g.mul(rip_m, 0.0035))   # slopes ~0.25
    hgt = g.add(hgt, g.mul(n_fine, 0.004))
    # wind ripples and swash marks on the damp / dry upper beach
    wind_r = g.wave(g.vmath('MULTIPLY', shore, (1.0, 1.0, 1.0)), 7.0, dist=12.0, detail=3.0, dscale=0.4, kind='BANDS',
                    direction='X', profile='SIN')
    hgt = g.add(hgt, g.mul(g.mul(wind_r, 0.006), g.one_minus(wet)))
    c_mottle = g.noise(wc, 2.2, 4, 0.6)
    col = g.mix(0.35, col, g.ramp(c_mottle, [(0.3, (0.8, 0.8, 0.8)), (0.7, (1.15, 1.12, 1.08))]), blend='MULTIPLY')
    hgt = g.add(hgt, g.mul(g.noise(wc, 1.3, 4, 0.5), 0.02))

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
    col = g.mix(W('ditch'), col, g.mix(g.smooth(0.6, 0.9, W('ditch')), c_earth, (0.04, 0.035, 0.025)))
    strata = g.wave(wc, 0.6, dist=3.0, detail=4, kind='BANDS', direction='Z')
    c_rock = g.ramp(g.add(g.mul(strata, 0.5), g.mul(gn1, 0.5)), [(0.2, (0.16, 0.15, 0.13)), (0.5, (0.28, 0.26, 0.22)),
                                                                  (0.8, (0.36, 0.34, 0.30))])
    rk = g.smooth(0.3, 0.6, g.add(W('rock'), g.mul(g.sub(gn1, 0.5), 0.6)))
    col = g.mix(rk, col, c_rock)
    rough = g.mixf(rk, rough, 0.75)
    hgt = g.mixf(rk, hgt, g.mul(strata, 0.08))

    # ---------------------------------------------------------------------- output
    nrm = g.bump(hgt, 1.0, 1.0)
    bsdf = g.principled(base=col, rough=rough, normal=nrm, spec=0.5)
    disp = None
    if displacement:
        # zero-mean heights so the displaced surface stays on ground_z (feet and props do not sink): subtract the
        # mean of each surface's height function (sand ~1.3 cm, shingle domes ~2.5 cm, tussocks ~3 cm, rock ~4 cm)
        hmean = g.mixf(sh_w, 0.013, 0.025)
        hmean = g.mixf(vmask, hmean, 0.03)
        hmean = g.mixf(rd, hmean, 0.002)
        hmean = g.mixf(rk, hmean, 0.04)
        dn = g.node('ShaderNodeDisplacement')
        g.set(dn.inputs['Height'], g.sub(hgt, hmean)); dn.inputs['Scale'].default_value = 1.0
        dn.inputs['Midlevel'].default_value = 0.0
        disp = dn.outputs[0]
    g.output_material(bsdf.outputs[0], displacement=disp)
    try:
        mat.displacement_method = 'BOTH' if displacement else 'BUMP'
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
    c_shallow = (0.13, 0.105, 0.065)
    c_mid = (0.06, 0.07, 0.05)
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
    ripple = g.add(g.add(g.mul(n1, 0.09), g.mul(n2, 0.02)), g.mul(n3, 0.004))
    nrm = g.bump(ripple, 0.8, 1.0)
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
    water = g.principled(base=body, rough=0.045, ior=1.333, trans=trans, normal=nrm, spec=0.5)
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
                                           'omaha_sun_az': 58.0}.get(n, 0.0)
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
    base_grey = g.mix(thick, (0.52, 0.54, 0.57), (0.30, 0.31, 0.33))
    base_grey = g.mix(g.mul(g.add(glow, g.mul(glow_w, 2.0)), g.mul(g.one_minus(thick), 0.9)), base_grey,
                      (1.05, 0.86, 0.66))
    # CIE overcast gradient: zenith ~3x horizon
    cie = g.div(g.add(1.0, g.mul(g.mx(dz, 0.0), 2.0)), 3.0)
    cloud_col = g.mix(1.0, base_grey, g.combxyz(cie, cie, cie), blend='MULTIPLY')
    clear = g.mix(1.0, sky_col, (0.62, 0.66, 0.72), blend='MULTIPLY')
    clear = g.mix(0.55, clear, (0.36, 0.40, 0.46))                  # muted by haze above the deck gaps
    col = g.mix(c_d, clear, cloud_col)
    # horizon haze band (visibility ~10 miles - weather.visibility): fade the deck into a pale grey-blue
    hz = g.one_minus(g.smooth(0.0, 0.16, dz))
    haze_col = g.mix(g.mul(glow, 0.8), (0.36, 0.385, 0.41), (0.62, 0.52, 0.42))
    col = g.mix(hz, col, haze_col)
    # below the horizon: dark sea-grey (only seen in reflections / lighting)
    below = g.smooth(0.0, -0.05, dz)
    col = g.mix(below, col, (0.05, 0.06, 0.065))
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
    """Mild steel of the beach obstacles: mill scale under fresh rust, tidal staining below the high-water mark,
    weed slime near the sand, wet sheen just above the water (by world z)."""
    mat, g = new_material(name)
    wc = g.texcoord('Object')
    P = g.geom('Position'); _, _, pz = g.sepxyz(P)
    sea_z = sc_attr(g, 'omaha_sea_z')
    rnd = g.objinfo('Random')
    n = g.noise(g.vmath('ADD', wc, g.combxyz(rnd, g.mul(rnd, 3.1), 0.0)), 6.0, 6, 0.65)
    n2 = g.noise(wc, 30.0, 4, 0.6)
    c = g.ramp(n, [(0.25, (0.035, 0.03, 0.028)), (0.45, (0.10, 0.045, 0.022)), (0.65, (0.19, 0.075, 0.03)),
                   (0.8, (0.28, 0.13, 0.05))])
    streaks = g.noise(g.vmath('MULTIPLY', wc, (8.0, 8.0, 0.6)), 3.0, 4, 0.6)
    c = g.mix(g.mul(g.smooth(0.55, 0.75, streaks), 0.6), c, (0.22, 0.09, 0.035))
    # tidal zone: whole obstacle sits below the high-water line; green-brown slime near the sand
    _, _, z_local = g.sepxyz(wc)                                   # prototypes stand on their origin
    slime = g.one_minus(g.smooth(0.1, 0.8, g.add(z_local, g.mul(n2, 0.3))))
    c = g.mix(g.mul(slime, 0.75), c, g.mix(n2, (0.03, 0.035, 0.015), (0.06, 0.055, 0.025)))
    wet = g.one_minus(g.smooth(0.0, 0.6, g.sub(pz, sea_z)))
    c = g.mix(g.mul(wet, 0.5), c, g.mix(1.0, c, (0.5, 0.5, 0.5), blend='MULTIPLY'))
    rough = g.mixf(wet, g.add(0.55, g.mul(n2, 0.35)), 0.18)
    c, rough, barn = _intertidal(g, c, rough, pz, wc, n2)
    nrm = g.bump(g.add(g.add(g.mul(n2, 0.6), g.mul(n, 0.4)), g.mul(barn, 0.6)), 0.25, 0.01)
    b = g.principled(base=c, rough=rough, metal=g.mul(g.smooth(0.3, 0.2, n), 0.5), normal=nrm)
    g.output_material(b.outputs[0])
    return mat


def _intertidal(g, c, rough, pz, wc, n):
    """Intertidal fouling by world height (obstacles stood in the tide for months): green-brown weed slime below the
    high-water mark (z 2.75 m MSL), thicker downward; white-grey barnacle speckle below mid-tide (z ~0)."""
    weed = g.one_minus(g.smooth(-0.5, 2.9, g.add(pz, g.mul(g.sub(n, 0.5), 1.2))))
    c = g.mix(g.mul(weed, 0.7), c, g.mix(n, (0.025, 0.032, 0.012), (0.06, 0.055, 0.02)))
    rough = g.mixf(g.mul(weed, 0.6), rough, 0.25)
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
