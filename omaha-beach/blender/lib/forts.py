"""forts.py - Omaha Beach, 6 June 1944: German fortifications of the Widerstandsnester WN60-WN74 (Blender 5.0, Cycles).

README
======
    import forts
    f = forts.build('h677', name='wn72_88', lod='hero', sea_side='left', damage='intact', camo=None, net=False)
    forts.place(f, x, y, fire_bearing=95)             # compass bearing of the line of fire (local +Y); z from world
    forts.place_at(f, 'WN72', fire_bearing=95)        # at a research strongpoint (world.landmark), earth draped
    forts.clear_instances(world_point_objs, [f, ...]) # no scrub inside footprints; tall scrub cleared in fields of fire
    forts.set_damage(f, 'scorched'|'cracked'|'collapsed'|'intact', frame=None, seed=0)
                                                      # material state + geometry variant (keyable swap, see below)
    forts.cut_ground(terrain_obj, [f, ...])           # GN modifier: delete terrain faces under the forts' footprints
    forts.conform_to_ground(f)                        # (place() does it) drape earth banks / aprons over world.ground_z
    f.root, f.parts, f.info, f.footprint, f.clearings # the Fort handle (footprints feed cut_ground / clear_instances)
    root = forts.mg42(name, lod='hero', bipod='open', belt=True)   # the hero MG 42 alone (forts_guns.mg42)
    forts.kinds()

Kinds (local frame: +Y = line of fire, +Z up, origin on the ground at the gun position / centre):
  h677         flanking casemate for the 8.8 cm Pak 43/41 (WN72 firing east, WN61 firing west): ~11 x 10 m, 2 m walls
               and roof (Baustaerke A), wide stepped embrasure facing along the beach, thick seaward wing wall
               (sea_side='left'|'right' of the line of fire), roof visor, rear entrance, earth banked on three sides.
  h669         flanking casemate for a 7.5 / 7.65 cm field gun (WN62 x2), ~9 x 9 m, wing wall.
  h667         small flanking casemate for the 5 cm KwK on a pedestal (WN62, 65, 66, 68, 71, 72), ~7.6 x 7.2 m.
  at_wall      concrete anti-tank wall across a draw road (D-1 at WN72, ~100 ft): length=30, height, thick,
               damage='breached' (the 17:00 state: ragged gap + rubble).
  r612         casemate for an infantry / field gun (WN64 unfinished, WN62 per TracesOfWar), ~9 x 8 m.
  tobruk_mg    Ringstand Vf 58c: buried chamber, ~1.0 m round opening in a collar, MG 42 on the ring pintle.
  tobruk_r35   Tobruk carrying a Renault R35 turret (WN60, 61, 68, 72).
  tobruk_mortar  Vf 61a / 69 mortar Tobruk (open ring, mortar inside).
  mg_pit       open MG 42 emplacement: pit dug ~0.85 m with a raised firing step (z -0.05) for the Lafette, the gunner's
               standing place behind (f.info['gunner_pos']), horseshoe of individually deformed hessian sandbags
               (4 courses, two thick at the base), MG 42 on the Lafette (high), ammunition boxes, spent cases.
  trench       zig-zag fire trench with revetment (posts, poles, wattle), duckboards and spoil parapet; path=[(x, y)..]
  wire         barbed-wire belt: style='concertina'|'apron'|'low', length=m (or path=[(x, y)..])
  sign         'Achtung Minen!' board on a post (style='board'|'triangle')
  net          camouflage net with garnish over a frame (size=(w, d), height)
  mg42, lafette, pak43, fk75, kwk5, r35   the weapons alone (forts_guns.py)
LOD: 'hero' (bevelled concrete, formwork boards in the shader, real perforations in the MG 42 jacket, belt rounds),
'mid', 'far'.  Damage states (material props + geometry): intact | scorched (soot fanning out of the embrasure) |
cracked (crack network, spalled edges and exposed rebar) | collapsed (roof slab broken at a corner, rubble).
Materials read object props: burn, crack, wet, dirt (hardsurf.set_state) and soot_c / soot_r (soot centre / radius).

Round 2 (review fixes):
  * Damage geometry is DETERMINISTIC (seeded with zlib.crc32 of the object name + seed=, never Python's salted hash)
    and built as separate objects next to the intact block (<name>_casemate_cracked / _collapsed + rubble + rebar);
    set_damage swaps them by visibility and keys the swap with frame= (a cut, to hide behind a hit / smoke - not a
    simulation): set_damage(f, 'intact', frame=1); set_damage(f, 'collapsed', frame=200).  Rebar is anchored on the
    broken surfaces.  Cracks are sparse wandering hairlines near edges and spalls, not a polygon net.
  * place() fits the foundation to slopes: the block's bottom is pulled down to 0.5 m under the lowest footprint
    corner (f.info['ground_fall'] reports the fall; > 3 m prints a warning).
  * Earth banks have relief (lumps scaled by bank height, slumped spoil at the toe), Subsurf + Displace clods at
    render, a turf / bare-soil mask (mesh attribute 'grass', from slope + noise) shared by the shader and by grass /
    weed tufts instanced on the banks (world_props plant prototypes, deterministic, rebuilt by place() after the
    earth is draped; clear_instances() leaves them alone).
  * LOD is real for every kind: far decimates the small detailed kinds, hero adds bolts / handwheels / hooks / tie-rod
    holes etc. (tools/craft_tests.py --only lod).  Pak 43/41 at hero: equilibrators, handwheels, breech lever, bolted
    shield with sight aperture, open muzzle-brake baffles, trail handles / spades / handspikes.
  * The MGZ 34 sight is a small dark periscope on the left of the cradle; cut_ground's helper object lives in the
    'forts' collection; roots of the non-casemate kinds default to the kind name.

Sourced vs interpolated: bunker types, guns, strongpoint garrisons and fields of fire are from research/defences.json
(bunker_types, strongpoints, fields_of_fire) and forces.json germanKit; footprints are the dossier's 'approx' (low
confidence) figures.  Interpolated: room sizes, embrasure step pattern, wing-wall length, entrance layout, earth cover,
revetment construction, wire belt geometry, sign wording style (no 1944 source names the WN-specific details).
"""
import math, os, sys, random
import bpy, bmesh
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs
import craft_common as cc
import forts_guns as fg
from nb import NB, new_material

mg42 = fg.mg42
lafette = fg.lafette


class Fort:
    def __init__(self, kind, root, info):
        self.kind, self.root, self.info = kind, root, info
        self.parts = {}
        self.footprint = []          # [(polygon [(x, y)...] local, depth)] for cut_ground
        self.clearings = []          # extra vegetation clearings (fields of fire), same format, clear_instances only
        self.proxy = None

    @property
    def objects(self):
        out = []
        stack = [self.root]
        while stack:
            o = stack.pop()
            out.append(o)
            stack.extend(o.children)
        return out


def _root(kind, name, coll, **info):
    r = hs.empty(name, coll, size=1.0, kind='ARROWS')
    r['omaha_fort'] = kind
    hs.init_state(r)
    return Fort(kind, r, dict(info, kind=kind))


def _attach(f, key, ob, parent=None):
    ob.parent = parent or f.root
    f.parts[key] = ob
    hs.init_state(ob)
    return ob


# ====================================================================================================== materials
def concrete(name='fort_concrete', q='hero', tone=None, camo=None):
    """Atlantic-wall concrete: grey-buff, formwork board imprints on walls (0.14 m boards), trowelled roof, aggregate
    speckle, rain streaks, earth splash at the foot, optional camouflage paint (camo='blotch'), soot (burn + soot_c /
    soot_r), crack network (crack), fresh grey spalls on chipped edges."""
    mname = f'{name}_{camo or "plain"}_{q}'
    if bpy.data.materials.get(mname):
        return bpy.data.materials[mname]
    hero = q == 'hero'
    tone = tone or hs.srgb(0.48, 0.47, 0.44)
    mat, g = new_material(mname)
    oc = g.texcoord('Object')
    _, _, lz = g.sepxyz(oc)
    N = g.geom('Normal')
    _, _, nz = g.sepxyz(N)
    vert = g.one_minus(g.smooth(0.5, 0.8, g.math('ABSOLUTE', nz)))
    burn = hs._oa(g, 'burn'); crack = hs._oa(g, 'crack'); wet = hs._oa(g, 'wet'); dirt = hs._oa(g, 'dirt')
    rnd = g.objinfo('Random')
    ocr = g.vmath('ADD', oc, g.combxyz(g.mul(rnd, 31.0), g.mul(rnd, 17.0), 0.0))
    n_lo = g.noise(ocr, 0.35, 4, 0.55)
    n_mid = g.noise(ocr, 3.0, 5, 0.6)
    n_hi = g.noise(ocr, 30.0, 4, 0.65)
    # formwork boards: bands every 0.14 m in z, each board a slightly different tone, grain along the board
    board_i = g.math('FLOOR', g.div(lz, 0.14))
    board_v = g.whitenoise(g.combxyz(board_i, g.mul(rnd, 7.0), 0.0))
    seam = g.smooth(0.03, 0.0, g.math('PINGPONG', g.div(lz, 0.14), 0.5)) if False else \
        g.smooth(0.035, 0.0, g.math('ABSOLUTE', g.sub(g.math('FRACT', g.div(lz, 0.14)), 0.5)))
    seam = g.one_minus(g.smooth(0.0, 0.05, g.sub(0.5, g.math('ABSOLUTE', g.sub(g.math('FRACT', g.div(lz, 0.14)), 0.5)))))
    grain = g.noise(g.vmath('MULTIPLY', ocr, (2.0, 2.0, 40.0)), 3.0, 4, 0.6)
    col = g.rgb(tone)
    bf = g.add(1.0, g.mul(vert, g.add(g.mul(g.sub(board_v, 0.5), 0.30), g.mul(g.sub(grain, 0.5), 0.15))))
    col = g.vmath('SCALE', col, bf) if False else g.mix(1.0, col, g.combxyz(bf, bf, bf), blend='MULTIPLY')
    col = g.mix(g.mul(vert, g.mul(seam, 0.55)), col, (0.10, 0.095, 0.085))
    col = g.mix(0.45, col, g.mix(n_lo, g.hsv(col, v=0.75), g.hsv(col, v=1.10)))
    col = g.mix(g.mul(g.smooth(0.55, 0.75, n_hi), 0.25), col, (0.20, 0.19, 0.17))           # aggregate / pores
    # camouflage paint (sprayed blotches, partly weathered off)
    if camo == 'blotch':
        b1 = g.noise(g.vscale(ocr, 0.22), 1.0, 3, 0.5, dist=0.4)
        b2 = g.noise(g.vscale(ocr, 0.27), 1.0, 3, 0.5, dist=0.4)
        cam = g.mix(g.smooth(0.50, 0.52, b1), g.rgb(hs.RAL7028), g.rgb(hs.RAL8017))
        cam = g.mix(g.smooth(0.56, 0.58, b2), cam, g.rgb(hs.RAL6003))
        cam = g.hsv(cam, s=0.65, v=0.8)                         # chalky, weathered distemper-type paint
        keep = g.smooth(0.25, 0.45, g.add(g.mul(n_mid, 0.7), g.mul(n_hi, 0.3)))
        col = g.mix(g.mul(keep, 0.62), col, g.mix(0.5, cam, col, blend='MULTIPLY'))
    # rain streaks running down from the top edges, dark earth splash at the foot
    st = g.smooth(0.55, 0.85, g.noise(g.vmath('MULTIPLY', ocr, (6.0, 6.0, 0.25)), 2.5, 5, 0.6))
    col = g.mix(g.mul(g.mul(st, vert), 0.75), col, (0.08, 0.075, 0.065))
    # round 2: two years of Channel weather - grey-green algae / lichen blotches on the roof and low on the walls,
    # broad darker weathering under the roof edge, a few pale efflorescence runs
    lich = g.mul(g.smooth(0.55, 0.72, g.noise(g.vscale(ocr, 1.3), 1.0, 5, 0.65)),
                 g.add(g.smooth(0.7, 0.95, nz), g.mul(g.one_minus(g.smooth(0.2, 1.4, lz)), 0.8)))
    col = g.mix(g.clamp01(g.mul(lich, 0.7)), col, g.mix(n_hi, (0.08, 0.09, 0.065), (0.17, 0.18, 0.14)))
    eff = g.mul(g.mul(g.smooth(0.72, 0.9, g.noise(g.vmath('MULTIPLY', ocr, (10.0, 10.0, 0.4)), 2.0, 4, 0.6)), vert),
                g.smooth(0.6, 0.75, n_lo))
    col = g.mix(g.mul(eff, 0.35), col, (0.70, 0.70, 0.67))
    foot = g.one_minus(g.smooth(0.0, 0.9, g.add(lz, g.mul(g.sub(n_mid, 0.5), 0.6))))
    col = g.mix(g.mul(foot, g.add(0.35, g.mul(dirt, 0.5))), col, (0.09, 0.07, 0.05))
    # chips on edges (fresh lighter concrete) and spalls
    em = hs._edge_mask(g, 0.03, hero)
    chip = g.mul(em, g.smooth(0.55, 0.7, g.add(g.mul(n_mid, 0.5), g.mul(n_hi, 0.5))))
    col = g.mix(g.mul(chip, 0.7), col, g.hsv(col, v=1.25, s=0.7))
    # cracks (round 2): sparse wandering hairline cracks = thin iso-lines of a distorted noise, branching where two
    # noise fields cross, width varying along their length, confined to patches near edges / spalls (not a polygon
    # net over every face)
    cn1 = g.noise(g.vscale(ocr, 0.9), 1.0, 6, 0.62, dist=0.35)
    cn2 = g.noise(g.vscale(ocr, 1.7), 1.0, 5, 0.6, dist=0.5)
    wv_ = g.add(0.004, g.mul(g.smooth(0.35, 0.75, n_mid), 0.010))
    l1 = g.smooth(wv_, 0.0, g.math('ABSOLUTE', g.sub(cn1, 0.5)))
    l2 = g.mul(g.smooth(g.mul(wv_, 0.7), 0.0, g.math('ABSOLUTE', g.sub(cn2, 0.5))), g.smooth(0.45, 0.6, cn1))
    zone = g.clamp01(g.add(g.smooth(0.52, 0.68, n_lo), g.mul(em, 0.8)))
    cr = g.mul(g.mx(l1, l2), zone)
    cr = g.clamp01(g.mul(cr, crack))
    col = g.mix(cr, col, (0.03, 0.028, 0.025))
    # soot from the embrasure (burn x falloff from soot_c)
    sc = g.attr('soot_c', 'Vector', 'OBJECT')
    sr = hs._oa(g, 'soot_r')
    d = g.vmath('DISTANCE', oc, sc)
    soot = g.mul(burn, g.math('EXPONENT', g.div(g.mul(d, -1.0), g.mx(sr, 0.1))))
    soot = g.clamp01(g.mul(soot, g.add(0.6, g.mul(n_mid, 0.8))))
    soot = g.clamp01(g.add(soot, g.mul(g.mul(burn, 0.25), g.smooth(0.5, 0.7, n_lo))))
    col = g.mix(g.smooth(0.05, 0.8, soot), col, (0.012, 0.011, 0.010))
    # wet
    col = g.mix(g.mul(wet, 0.8), col, g.mix(1.0, col, (0.6, 0.6, 0.6), blend='MULTIPLY'))
    r = g.add(0.82, g.mul(g.sub(n_hi, 0.5), 0.15))
    r = g.mixf(g.mul(wet, 0.8), r, 0.35)
    h = g.add(g.mul(n_hi, 0.35), g.mul(g.mul(seam, vert), -0.5))
    h = g.add(h, g.mul(g.mul(grain, vert), 0.15))
    h = g.add(h, g.mul(cr, -1.5))
    nrm = g.bump(h, 0.35, 0.004)
    b = g.principled(base=col, rough=r, normal=nrm)
    g.output_material(b.outputs[0])
    return mat


def earth(name='fort_earth', q='hero'):
    """Banked earth and turf (round 2): the grass / bare-soil split comes from the mesh attribute 'grass' (written by
    _earth_dress from slope + noise, the same mask that places the grass tufts), so the instanced tufts grow exactly
    on the green parts.  Turf in June: green blades with straw and dead thatch, darker trodden patches; bare parts are
    Normandy loam with chalk / flint stones and clods; macro colour patches 1-4 m; wet darkening; soot."""
    mname = f'{name}_{q}'
    if bpy.data.materials.get(mname):
        return bpy.data.materials[mname]
    mat, g = new_material(mname)
    oc = g.texcoord('Object')
    N = g.geom('Normal')
    _, _, nz = g.sepxyz(N)
    burn = hs._oa(g, 'burn'); wet = hs._oa(g, 'wet')
    gm = g.attr('grass', 'Fac', 'GEOMETRY')
    n0 = g.noise(oc, 0.25, 3, 0.5)
    n1 = g.noise(oc, 0.8, 5, 0.6)
    n2 = g.noise(oc, 6.0, 5, 0.65)
    n3 = g.noise(oc, 40.0, 3, 0.6)
    n4 = g.noise(oc, 120.0, 2, 0.6)
    soil = g.mix(n2, (0.075, 0.058, 0.040), (0.15, 0.12, 0.085))
    soil = g.mix(g.smooth(0.55, 0.75, n1), soil, (0.20, 0.17, 0.13))                        # dry, chalky crumbs
    grass = g.mix(n2, (0.045, 0.062, 0.022), (0.12, 0.13, 0.05))
    grass = g.mix(g.smooth(0.45, 0.70, n3), grass, (0.19, 0.17, 0.10))                      # straw / thatch
    grass = g.mix(g.smooth(0.62, 0.75, n4), grass, (0.08, 0.10, 0.035))                     # blade speckle
    grass = g.mix(g.mul(g.smooth(0.4, 0.7, n0), 0.5), grass, g.hsv(grass, v=0.7, s=0.8))    # macro patches
    gmask = g.clamp01(g.add(gm, g.mul(g.sub(n3, 0.5), 0.5)))
    col = g.mix(g.smooth(0.35, 0.65, gmask), soil, grass)
    stones = g.mul(g.smooth(0.12, 0.05, g.voronoi(oc, 7.0, out='Distance')), g.smooth(0.55, 0.7, n1))
    col = g.mix(g.mul(g.mul(stones, g.one_minus(gmask)), 0.85), col, g.mix(n3, (0.40, 0.38, 0.33), (0.55, 0.53, 0.48)))
    col = g.mix(g.clamp01(g.mul(burn, g.add(0.4, n1))), col, (0.02, 0.018, 0.015))
    col = g.mix(g.mul(wet, 0.6), col, g.mix(1.0, col, (0.6, 0.6, 0.6), blend='MULTIPLY'))
    clod = g.voronoi(oc, 9.0, feature='F1', out='Distance')
    h = g.add(g.add(g.mul(n3, 0.5), g.mul(n2, 0.3)), g.mul(g.one_minus(gmask), g.mul(clod, 0.6)))
    h = g.add(h, g.mul(gmask, g.mul(n4, 0.4)))
    nrm = g.bump(h, 0.8, 0.03)
    r = g.add(0.86, g.mul(g.sub(n2, 0.5), 0.12))
    b = g.principled(base=col, rough=g.mixf(wet, r, 0.45), normal=nrm, sheen=g.mul(gmask, 0.3))
    g.output_material(b.outputs[0])
    return mat


def _vnoise(x, y, seed=0):
    """Deterministic value noise (smooth), 0..1."""
    def h(ix, iy):
        n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffff) / 65535.0
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    ux, uy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b_, c, d = h(ix, iy), h(ix + 1, iy), h(ix, iy + 1), h(ix + 1, iy + 1)
    return a + (b_ - a) * ux + (c - a) * uy + (a - b_ - c + d) * ux * uy


def _fbm(x, y, seed=0, oct=4):
    v, amp, f, tot = 0.0, 1.0, 1.0, 0.0
    for o in range(oct):
        v += amp * _vnoise(x * f, y * f, seed + o * 17)
        tot += amp
        amp *= 0.5
        f *= 2.03
    return v / tot


def _earth_relief(zfun, seed=0, macro=0.45, micro=0.06):
    """Break a smooth bank: low-frequency lumps (a few metres) scaled by the bank height, slumped spoil at the toe,
    and small undulation everywhere."""
    def z(x, y):
        h = zfun(x, y)
        lump = (_fbm(x * 0.22, y * 0.22, seed) - 0.5) * 2.0
        k = min(1.0, max(0.0, h) / 0.8)
        toe = max(0.0, 1.0 - abs(h - 0.25) / 0.35) * max(0.0, _fbm(x * 0.6, y * 0.6, seed + 5) - 0.45) * 0.9
        return h + macro * lump * k + toe + micro * (_fbm(x * 1.7, y * 1.7, seed + 9) - 0.5) * 2.0
    return z


def _earth_mods(ob, lod):
    """Clods and turf lumps by displacement (subdivided at render for hero / mid)."""
    if lod == 'far':
        return
    lv = 2 if lod == 'hero' else 1
    sub = ob.modifiers.new('Subsurf', 'SUBSURF')
    sub.levels = 0
    sub.render_levels = lv
    for nm, typ, size, st in (('clods', 'VORONOI', 0.14, 0.07), ('lumps', 'CLOUDS', 0.55, 0.12)):
        tx = bpy.data.textures.get('fort_' + nm) or bpy.data.textures.new('fort_' + nm, typ)
        tx.noise_scale = size
        if typ == 'VORONOI':
            tx.distance_metric = 'DISTANCE'
            tx.weight_1 = 1.0; tx.weight_2 = -0.4
        d = ob.modifiers.new('Disp_' + nm, 'DISPLACE')
        d.texture = tx
        d.texture_coords = 'LOCAL'
        d.strength = st
        d.mid_level = 0.5
        d.direction = 'Z'


def _earth_dress(f, lod=None):
    """Grass mask + grass / weed tufts on the fort's earth meshes (objects flagged 'conform').  The mask (attribute
    'grass', 0 bare .. 1 turf) comes from the slope and a noise; the tufts are world_props' plant prototypes
    instanced on the mesh (deterministic: hashed from the object name and face index).  Rebuilt by place() after the
    earth has been draped on the terrain."""
    lod = lod or f.info.get('lod', 'mid')
    import zlib
    for ob in [o for o in f.objects if o.type == 'MESH' and o.get('conform')]:
        me = ob.data
        nv = len(me.vertices)
        gw = []
        for v in me.vertices:
            n = v.normal
            slope = max(0.0, min(1.0, (n.z - 0.30) / 0.30))      # turf holds on banks up to ~55 deg
            nn = _fbm(v.co.x * 0.45, v.co.y * 0.45, 3)
            w = max(0.0, min(1.0, slope * 1.15 - max(0.0, nn - 0.62) * 3.5))
            br = ob.get('bare_r')                                   # trampled / dug area round the origin
            if br:
                w *= max(0.0, min(1.0, (math.hypot(v.co.x, v.co.y) - br) / 0.6))
            gw.append(w)
        at = me.attributes.get('grass') or me.attributes.new('grass', 'FLOAT', 'POINT')
        at.data.foreach_set('value', gw)
        old = f.parts.pop('grass_' + ob.name, None) if hasattr(f, 'parts') else None
        if old is not None:
            bpy.data.objects.remove(old, do_unlink=True)
        if lod == 'far':
            continue
        dens = 9.0 if lod == 'hero' else 2.5
        rs = random.Random(zlib.crc32(ob.name.encode()))
        pts, proto, rot, scl = [], [], [], []
        for pl in me.polygons:
            vs = pl.vertices
            w = sum(gw[i] for i in vs) / len(vs)
            if w < 0.15:
                continue
            nexp = pl.area * dens * w
            k = int(nexp) + (1 if rs.random() < nexp - int(nexp) else 0)
            co = [me.vertices[i].co for i in vs]
            for _ in range(k):
                u, v_ = rs.random(), rs.random()
                if len(co) == 4:
                    p = co[0].lerp(co[1], u).lerp(co[3].lerp(co[2], u), v_)
                else:
                    if u + v_ > 1:
                        u, v_ = 1 - u, 1 - v_
                    p = co[0] + (co[1] - co[0]) * u + (co[2] - co[0]) * v_
                r = rs.random()
                pr = 0 if r < 0.35 else 1 if r < 0.65 else 2 if r < 0.88 else 3 if r < 0.97 else 9
                pts.append((p.x, p.y, p.z - 0.03))
                proto.append(pr)
                rot.append(((rs.random() - 0.5) * 0.3, (rs.random() - 0.5) * 0.3, rs.random() * 6.283))
                sc = rs.uniform(0.45, 0.85) * (0.6 if pr == 9 else 1.0)
                scl.append(sc)
        if not pts:
            continue
        try:
            import world_props as wp
            protos = wp._plant_protos('final' if lod == 'hero' else 'preview')
            gob = wp.instance_points(ob.name + '_grass', pts, proto, rot, scl, protos, ob.users_collection[0],
                                     attrs={'sway': [0.05] * len(pts)})
        except Exception as e:                                       # noqa - studio use without world data
            print('[forts] grass dressing skipped:', e)
            continue
        gob.parent = ob
        gob['fort_dress'] = 1
        f.parts['grass_' + ob.name] = gob


def sandbag_mat(name='fort_sandbag2'):
    """Filled hessian (jute) bags: coarse plain weave (~4 mm), per-bag tone from the 'bag' attribute (new / sun-bleached
    / muddy / damp), earth smeared low and in the creases, damp darkening from the bottom course, fuzzy sheen."""
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    wet = hs._oa(g, 'wet'); dirt = hs._oa(g, 'dirt')
    bag = g.attr('bag', 'Fac', 'GEOMETRY')
    _, _, lz = g.sepxyz(oc)
    ocb = g.vmath('ADD', oc, g.combxyz(g.mul(bag, 17.0), g.mul(bag, 9.0), 0.0))
    n = g.noise(ocb, 3.0, 5, 0.6)
    nl = g.noise(ocb, 0.7, 3, 0.5)
    w1 = g.wave(oc, 240.0, kind='BANDS', direction='X', dist=1.5, detail=1)
    w2 = g.wave(oc, 240.0, kind='BANDS', direction='Y', dist=1.5, detail=1)
    wv = g.mx(w1, w2)
    tone = g.ramp(bag, [(0.0, (0.115, 0.090, 0.058)), (0.35, (0.17, 0.135, 0.085)), (0.65, (0.21, 0.175, 0.12)),
                        (0.85, (0.10, 0.080, 0.055)), (1.0, (0.14, 0.11, 0.07))])
    col = g.mix(g.mul(g.sub(n, 0.5), 0.8), tone, g.hsv(tone, v=0.75))
    col = g.mix(g.mul(g.sub(wv, 0.3), 0.25), col, g.hsv(col, v=0.8))
    mud = g.clamp01(g.mul(g.add(g.one_minus(g.smooth(-0.6, 0.25, g.add(lz, g.mul(nl, 0.3)))),
                                g.mul(g.smooth(0.6, 0.75, n), 0.6)), g.add(0.4, dirt)))
    col = g.mix(mud, col, (0.07, 0.055, 0.038))
    damp = g.clamp01(g.add(g.mul(wet, 0.8), g.mul(g.one_minus(g.smooth(-0.6, 0.15, lz)), 0.5)))
    col = g.mix(g.mul(damp, 0.7), col, g.mix(1.0, col, (0.55, 0.55, 0.55), blend='MULTIPLY'))
    wr = g.noise(oc, 14.0, 4, 0.6)
    nrm = g.bump(g.add(g.mul(wv, 0.6), g.mul(wr, 0.6)), 0.45, 0.004)
    b = g.principled(base=col, rough=g.mixf(damp, 0.93, 0.7), normal=nrm, sheen=0.12)   # 0.35 read as grey plastic (h03)
    g.output_material(b.outputs[0])
    return mat


def fort_mats(q='hero', camo=None):
    return {
        'concrete': concrete('fort_concrete', q, camo=camo),
        'earth': earth('fort_earth', q),
        'sandbag': sandbag_mat(),
        'wood': hs.wood_raw('fort_wood', (0.16, 0.12, 0.08), weathered=0.6, axis='Z'),
        'wood_h': hs.wood_raw('fort_wood_h', (0.16, 0.12, 0.08), weathered=0.6, axis='X'),
        'steel': hs.paint('fort_steel', hs.FELDGRAU, q, base='steel', rough=0.6, edge=1.0, streak=0.6,
                          rust_spots=0.6, foul=False, salt=0.0),
        'rust': hs.paint('fort_rust', (0.10, 0.045, 0.02), q, base='steel', rough=0.8, edge=0.3, streak=0.3,
                         foul=False, salt=0.0, mottle=0.25),
        'dark': hs.paint('fort_void', (0.006, 0.006, 0.006), q, base='steel', edge=0.0, streak=0.0, foul=False,
                         salt=0.0, mottle=0.0),
        'sign': hs.paint('fort_sign', hs.srgb(0.78, 0.76, 0.66), q, base='wood', rough=0.7, edge=0.8, streak=0.6,
                         foul=False, salt=0.0, wood=(0.18, 0.13, 0.08)),
        'ink': hs.stencil('fort_sign_ink', (0.015, 0.013, 0.012), worn=0.2),
        **{k: v for k, v in fg.gun_mats(q).items()},
    }


# ====================================================================================================== utilities
def _bool_apply(ob, cutters, op='DIFFERENCE'):
    for i, c in enumerate(cutters):
        m = ob.modifiers.new(f'b{i}', 'BOOLEAN')
        m.operation = op
        m.object = c
        try:
            m.solver = 'EXACT'
        except Exception:
            pass
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return ob


def _cutter_box(p0, p1, coll, M=None):
    mb = hs.MB()
    mb.box_pts(p0, p1, 'c', M)
    return mb.build('_cut', coll, {'c': None}, smooth=None)


def _cutter_mb(mb, coll):
    return mb.build('_cut', coll, {'c': None}, smooth=None)


def _rough_blob(mb, c, r, key, seed=0, seg=10, rings=6, squash=(1, 1, 1)):
    """Irregular closed blob (manifold icosphere, jittered) - spall cutters and rubble."""
    return mb.ico(c, r, key, subdiv=2, jitter=0.35, seed=seed, scale=squash)


def _heightfield(name, coll, x0, x1, y0, y1, step, zfun, mat, keep=None):
    nx, ny = int((x1 - x0) / step) + 1, int((y1 - y0) / step) + 1
    V, F = [], []
    for j in range(ny):
        for i in range(nx):
            x, y = x0 + i * step, y0 + j * step
            V.append((x, y, zfun(x, y)))
    for j in range(ny - 1):
        for i in range(nx - 1):
            a = j * nx + i
            cx, cy = x0 + (i + 0.5) * step, y0 + (j + 0.5) * step
            if keep is not None and not keep(cx, cy):
                continue
            F.append((a, a + 1, a + 1 + nx, a + nx))
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob['conform'] = 1
    return ob


def _box_dist(x, y, x0, x1, y0, y1):
    dx = max(x0 - x, 0.0, x - x1)
    dy = max(y0 - y, 0.0, y - y1)
    return math.hypot(dx, dy)


# ====================================================================================================== casemates
CASEMATES = {
    # outer (w, d, h above ground), room (w, d, h), embrasure inner (w, z0, z1) / outer (w, z0, z1), wing wall length,
    # gun, wall thickness.  Footprints: defences.json bunker_types approx_footprint_m (low confidence).
    'h677': dict(W=11.0, D=10.0, H=4.6, room=(5.8, 5.6, 2.6), emb_in=(2.3, 0.85, 1.75), emb_out=(5.2, 0.55, 2.05),
                 wing=3.8, gun='pak43', t=2.0),
    'h669': dict(W=9.0, D=9.0, H=4.3, room=(4.6, 4.6, 2.3), emb_in=(1.8, 0.75, 1.55), emb_out=(3.8, 0.50, 1.85),
                 wing=2.6, gun='fk75', t=2.0),
    'r612': dict(W=9.0, D=8.0, H=4.2, room=(4.4, 4.2, 2.2), emb_in=(1.6, 0.75, 1.50), emb_out=(3.4, 0.50, 1.80),
                 wing=1.2, gun='fk75', t=1.9),
    # H667 (round 2): small flanking casemate for the 5 cm KwK on a pedestal (WN62, 65, 66, 68, 71, 72 per
    # defences.md; WN65's survives with the 467th AAA plaque).  ~7.6 x 7.2 m, 2 m walls, one embrasure.
    'h667': dict(W=7.6, D=7.2, H=3.7, room=(3.4, 3.4, 2.2), emb_in=(1.1, 0.95, 1.65), emb_out=(2.6, 0.70, 1.95),
                 wing=1.8, gun='kwk5', t=2.0),
}


def casemate(kind='h677', name=None, coll=None, lod='mid', sea_side='left', damage='intact', camo=None, net=False,
             earth_cover=True, gun=True):
    """Flanking gun casemate (see CASEMATES).  Line of fire +Y; the seaward wing wall is on sea_side of it."""
    coll = coll or bpy.context.scene.collection
    P = CASEMATES[kind]
    name = name or kind
    f = _root(kind, name, coll, **{k: v for k, v in P.items() if not isinstance(v, tuple)})
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q, camo)
    W, D, H, t = P['W'], P['D'], P['H'], P['t']
    rw, rd, rh = P['room']
    s = -1 if sea_side == 'left' else 1
    # block: the gun room sits toward the front; the front face is at y = +D/2 (gun room centre at origin)
    yf = D / 2
    yb = -D / 2
    zf = -0.6
    mb = hs.MB()
    mb.box_pts((-W / 2, yb, zf), (W / 2, yf, H), 'concrete')
    block = mb.build(name + '_block', coll, M, smooth=None)
    # additions (unioned): roof visor over the embrasure, the seaward wing wall with its sloped end
    adds = []
    am = hs.MB()
    am.box_pts((-W / 2, yf - 0.5, H - 0.55), (W / 2, yf + 0.7, H), 'c')
    adds.append(_cutter_mb(am, coll))
    wl = P['wing']
    xw0, xw1 = (-W / 2, -W / 2 + t) if s < 0 else (W / 2 - t, W / 2)
    prof = [(yf - 0.5, zf), (yf + wl, zf), (yf + wl, 0.6), (yf + wl * 0.55, H - 0.3), (yf - 0.5, H)]
    am = hs.MB()
    am.loft([[(xw0, y, z) for y, z in prof], [(xw1, y, z) for y, z in prof]], 'c', closed=True, caps=(True, True))
    adds.append(_cutter_mb(am, coll))
    if kind == 'r612':     # short walls both sides
        for sx in (-1, 1):
            x0, x1 = (-W / 2, -W / 2 + 1.0) if sx < 0 else (W / 2 - 1.0, W / 2)
            pr = [(yf - 0.5, zf), (yf + wl, zf), (yf + wl, 1.0), (yf - 0.5, H - 0.4)]
            am = hs.MB()
            am.loft([[(x0, y, z) for y, z in pr], [(x1, y, z) for y, z in pr]], 'c', closed=True, caps=(True, True))
            adds.append(_cutter_mb(am, coll))
    _bool_apply(block, adds, op='UNION')
    cutters = []
    # gun room
    ry0 = yf - t - rd
    cutters.append(_cutter_box((-rw / 2, ry0, 0.0), (rw / 2, yf - t, rh), coll))
    # stepped embrasure: steps from the inner opening out to the face
    (wi, zi0, zi1), (wo, zo0, zo1) = P['emb_in'], P['emb_out']
    nsteps = 4
    for k in range(nsteps):
        a_ = k / (nsteps - 1)
        w = wi + (wo - wi) * a_
        z0 = zi0 + (zo0 - zi0) * a_
        z1 = zi1 + (zo1 - zi1) * a_
        y0 = yf - t + t * (k / nsteps) - 0.01
        cutters.append(_cutter_box((-w / 2, y0, z0), (w / 2, yf + 1.0, z1), coll))
    # rear entrance corridor with the door, ammunition niche
    ex = rw / 2 - 0.7
    cutters.append(_cutter_box((ex - 0.55, yb - 0.5, 0.0), (ex + 0.55, ry0 + 0.1, 2.05), coll))
    cutters.append(_cutter_box((-rw / 2 - 0.9, ry0 + 0.8, 0.2), (-rw / 2 + 0.1, ry0 + 2.0, 1.6), coll))
    _bool_apply(block, cutters)
    parts = [block]
    mb = hs.MB()
    # entrance: steel door (half open), steps down, armoured plate frame in the embrasure, ventilation pipe
    if lod != 'far':
        mb.box_pts((ex - 0.5, yb + 0.05, 0.0), (ex - 0.45, yb + 0.95, 1.95), 'steel')
        mb.box_pts((-wi / 2 - 0.06, yf - t - 0.02, zi0 - 0.06), (wi / 2 + 0.06, yf - t + 0.10, zi0), 'steel')
        mb.box_pts((-wi / 2 - 0.06, yf - t - 0.02, zi1), (wi / 2 + 0.06, yf - t + 0.10, zi1 + 0.06), 'steel')
        mb.cyl((rw / 2 - 0.4, ry0 + 0.4, H), (rw / 2 - 0.4, ry0 + 0.4, H + 0.35), 0.09, 'steel', seg=10)
        mb.cyl((rw / 2 - 0.4, ry0 + 0.4, H + 0.35), (rw / 2 - 0.4, ry0 + 0.55, H + 0.45), 0.10, 'steel', seg=10)
        # interior: dark floor / walls near-black so the room reads as a void through the embrasure
        mb.box_pts((-rw / 2 + 0.02, ry0 + 0.02, 0.0), (rw / 2 - 0.02, yf - t - 0.02, 0.02), 'concrete')
    if lod == 'hero':
        # round 2 hero detail: camouflage-net hooks along the roof edges, formwork tie-rod holes on the exposed
        # walls, door hinges + a rifle loophole beside the entrance, drain spouts, bolted embrasure plate frame
        for (x0, y0, x1, y1) in ((-W / 2, yb, W / 2, yb), (-W / 2, yb, -W / 2, yf), (W / 2, yb, W / 2, yf)):
            n_ = int(math.hypot(x1 - x0, y1 - y0) / 1.2)
            for k in range(n_ + 1):
                x = x0 + (x1 - x0) * k / max(1, n_); y = y0 + (y1 - y0) * k / max(1, n_)
                nx_, ny_ = (0.0, -1.0) if y0 == y1 else ((-1.0 if x0 < 0 else 1.0), 0.0)
                mb.tube([(x - nx_ * 0.02, y - ny_ * 0.02, H - 0.12), (x + nx_ * 0.07, y + ny_ * 0.07, H - 0.12),
                         (x + nx_ * 0.07, y + ny_ * 0.07, H - 0.02)], 0.009, 'rust', seg=5)
        for zz in (0.7, 1.4, 2.1, 2.8, 3.5):
            if zz > H - 0.4:
                continue
            xx = -W / 2 + 0.4
            while xx < W / 2 - 0.3:
                if not (abs(xx - ex) < 0.9 and zz < 2.2):
                    mb.cyl((xx, yb - 0.004, zz), (xx, yb + 0.02, zz), 0.012, 'dark', seg=6)
                xx += 0.75
            yy = yb + 0.4
            while yy < yf - 0.3:
                for sx in (-1, 1):
                    mb.cyl((sx * (W / 2 + 0.004), yy, zz), (sx * (W / 2 - 0.02), yy, zz), 0.012, 'dark', seg=6)
                yy += 0.75
        for zz in (0.3, 1.6):
            mb.cyl((ex - 0.52, yb + 0.05, zz), (ex - 0.52, yb + 0.05, zz + 0.18), 0.03, 'steel', seg=8)
        lx = ex + 1.25
        mb.box_pts((lx - 0.12, yb - 0.01, 1.15), (lx + 0.12, yb + 0.3, 1.45), 'dark')               # loophole
        mb.box_pts((lx - 0.22, yb - 0.03, 1.08), (lx + 0.22, yb + 0.01, 1.52), 'steel')
        for sx in (-1, 1):
            mb.cyl((sx * (W / 2 - 1.0), yb - 0.02, H - 0.25), (sx * (W / 2 - 1.0), yb - 0.35, H - 0.32), 0.05, 'rust',
                   seg=8)
        for xx in (-wo / 2 - 0.15, wo / 2 + 0.15):
            for zz in (zo0 + 0.2, (zo0 + zo1) / 2, zo1 - 0.2):
                mb.cyl((xx, yf + 0.004, zz), (xx, yf + 0.03, zz), 0.022, 'rust', seg=6)
    extra = mb.build(name + '_visor', coll, M, smooth=None)
    parts.append(extra)
    body = cc.hs.MB()
    for p in parts:
        pass
    # join block + extras
    with bpy.context.temp_override(active_object=block, selected_editable_objects=parts, selected_objects=parts):
        bpy.ops.object.join()
    block.name = name + '_casemate'
    if lod != 'far':
        bv = block.modifiers.new('Bevel', 'BEVEL')
        bv.width = 0.05 if lod == 'hero' else 0.03
        bv.segments = 2 if lod == 'hero' else 1
        bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(35)
        try:
            bv.use_clamp_overlap = True
        except Exception:
            pass
    block.data.polygons.foreach_set('use_smooth', [False] * len(block.data.polygons))
    _attach(f, 'casemate', block)
    block['skirt_z'] = zf                       # foundation bottom: place() pulls it down to the lowest ground
    # footprint corners (block + wing wall) sampled by place() for the slope check
    f.info['skirt_poly'] = [(-W / 2, yb), (W / 2, yb), (W / 2, yf), (-W / 2, yf),
                            ((xw0 + xw1) / 2, yf + wl), (xw0, yf + wl), (xw1, yf + wl), (0.0, 0.0),
                            (-W / 2, 0.0), (W / 2, 0.0), (0.0, yb), (0.0, yf)]
    block['soot_c'] = (0.0, yf, (zo0 + zo1) / 2)
    block['soot_r'] = 1.6
    # gun inside
    if gun:
        gb = hs.MB()
        if P['gun'] == 'pak43':
            fg.pak43_41(gb, Matrix.Translation((0, ry0 + rd * 0.42, 0.0)), lod)
        elif P['gun'] == 'kwk5':
            fg.kwk5(gb, Matrix.Translation((0, ry0 + rd * 0.55, 0.0)), lod)
        else:
            fg.field_gun_75(gb, Matrix.Translation((0, ry0 + rd * 0.55, 0.0)), lod)
        gun_ob = gb.build(name + '_gun', coll, {**M, 'grey': M['yellow']}, smooth=40)
        _attach(f, 'gun', gun_ob)
    # earth banked on the rear and the sides, sloping out; the front and the wing wall stay clear
    if earth_cover:
        top = H - 0.35

        def zf_(x, y):
            d = _box_dist(x, y, -W / 2, W / 2, yb, yf)
            h = max(0.0, top - d * 0.62)
            fade = 1.0 - max(0.0, min(1.0, (y - (yf - 3.0)) / 3.0))      # clear in front of the embrasure
            if y < yb + 0.5:                                                # entrance cutting behind the door
                fade *= min(1.0, max(0.0, (abs(x - ex) - 0.9) / 1.2))
            n = 0.25 * math.sin(x * 1.3 + y * 0.7) * math.sin(y * 1.1 - x * 0.4)
            return h * fade + n * min(1.0, h)

        def keep(x, y):
            return _box_dist(x, y, -W / 2 + 0.3, W / 2 - 0.3, yb + 0.3, yf - 0.3) > 0.0
        ext = top / 0.62 + 1.0
        e = _heightfield(name + '_earth', coll, -W / 2 - ext, W / 2 + ext, yb - ext, yf + 3.0, 0.35 if lod == 'hero'
                         else 0.7, _earth_relief(zf_, seed=_seed_of(name) & 0xff), M['earth'], keep)
        _attach(f, 'earth', e)
        _earth_mods(e, lod)
    f.footprint.append(([(-rw / 2, ry0), (rw / 2, ry0), (rw / 2, yf), (-rw / 2, yf)], 1.0))
    f.info.update(front_y=yf, room=(rw, rd, rh), embrasure=(0, yf, (zo0 + zo1) / 2))
    if net:
        camo_net_over(f, (W + 1.0, D + 1.0), H + 0.6, coll, lod)
    set_damage(f, damage)
    return f


# ====================================================================================================== Tobruk
def tobruk(name='tobruk', coll=None, lod='mid', variant='mg', damage='intact', camo=None):
    """Ringstand: a buried concrete chamber (~1.6 x 1.6 x 1.8 m inside) whose round opening (1.0 m) sits in a raised
    collar; a sloped apron around it, partly earthed over; rear access opening with steps.  variant 'mg' (MG 42 on the
    ring pintle), 'r35' (Renault R35 turret on the ring), 'mortar' (open ring, 5 cm mortar inside)."""
    coll = coll or bpy.context.scene.collection
    f = _root('tobruk_' + variant, name, coll)
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q, camo)
    mb = hs.MB()
    # main body: block below ground (top 0.25 above ground), sloping apron
    mb.box_pts((-1.5, -2.4, -2.1), (1.5, 1.5, 0.25), 'concrete')
    block = mb.build(name + '_block', coll, M, smooth=None)
    cutters = []
    cm = hs.MB()
    cm.cyl((0, 0, -1.9), (0, 0, 0.6), 0.52 if variant != 'r35' else 0.48, 'c', seg=32)       # ring opening
    cutters.append(_cutter_mb(cm, coll))
    cutters.append(_cutter_box((-0.8, -0.8, -1.9), (0.8, 0.8, -0.35), coll))                 # chamber
    cutters.append(_cutter_box((-0.45, -2.6, -1.9), (0.45, -0.7, -0.15), coll))              # access passage
    _bool_apply(block, cutters)
    mb = hs.MB()
    mb.disc_ring((0, 0, 0.0), 0.52 if variant != 'r35' else 0.48, 0.85, 0.25, 0.42, 'concrete',
                 seg=72 if lod == 'hero' else 36 if lod == 'mid' else 20)                              # collar
    if lod == 'hero':
        # steel lip ring set in the collar, anchor bolts, a drain spout
        mb.disc_ring((0, 0, 0.0), 0.52 if variant != 'r35' else 0.48, 0.56 if variant != 'r35' else 0.52, 0.40,
                     0.43, 'steel', seg=72)
        for k in range(12):
            a = 2 * math.pi * k / 12
            mb.cyl((0.72 * math.cos(a), 0.72 * math.sin(a), 0.42), (0.72 * math.cos(a), 0.72 * math.sin(a), 0.45),
                   0.018, 'rust', seg=6)
        mb.cyl((1.0, 1.5, -0.05), (1.0, 1.75, -0.12), 0.04, 'rust', seg=8)
    # access steps down the passage
    for k in range(6):
        mb.box_pts((-0.44, -2.4 + k * 0.28, -1.9), (0.44, -2.12 + k * 0.28, -0.25 - k * 0.27), 'concrete')
    if variant == 'mg':
        mb.disc_ring((0, 0, 0.30), 0.40, 0.46, 0.0, 0.04, 'steel', seg=32)                    # pintle rail
        mb.box_pts((-0.03, 0.40, 0.30), (0.03, 0.47, 0.42), 'steel')
    ex = mb.build(name + '_collar', coll, M, smooth=40)
    with bpy.context.temp_override(active_object=block, selected_editable_objects=[block, ex],
                                   selected_objects=[block, ex]):
        bpy.ops.object.join()
    block.name = name + '_tobruk'
    if lod != 'far':
        bv = block.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.03; bv.segments = 2; bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(35)
    _attach(f, 'tobruk', block)
    block['soot_c'] = (0.0, 0.0, 0.4); block['soot_r'] = 0.8
    if variant == 'mg':
        g = mg42(name + '_mg42', coll, lod='hero' if lod == 'hero' else 'mid', bipod='folded', belt=True,
                 belt_to=(-0.35, 0.0, -0.45))
        g.parent = f.root
        g.location = (0.0, 0.12, 0.62)
        f.parts['mg42'] = g
    elif variant == 'r35':
        tb = hs.MB()
        fg.r35_turret(tb, Matrix.Translation((0, 0, 0.40)), lod)
        t = tb.build(name + '_r35', coll, {'cast': hs.paint('r35_cast', hs.srgb(0.38, 0.37, 0.30), q, base='steel',
                                                             rough=0.75, edge=0.8, streak=0.5, rust_spots=0.5,
                                                             foul=False, salt=0.0, mottle=0.2),
                                            'gun': M['park'], 'dark': M['dark']}, smooth=35)
        _attach(f, 'r35', t)
    elif variant == 'mortar':
        # 5 cm leGrW 36 / 8 cm GrW 34 class mortar on the chamber floor: tube, baseplate, bipod, sight; bombs in racks
        tb = hs.MB()
        hero_ = lod == 'hero'
        tb.cyl((0, 0.1, -1.4), (0, 0.35, -0.6), 0.03 if not hero_ else 0.04, 'park', seg=20 if hero_ else 10)
        tb.box((0, 0.0, -1.42), (0.25, 0.18, 0.03), 'park')
        if hero_:
            tb.cyl((0, 0.08, -1.42), (0, 0.12, -1.36), 0.06, 'park', seg=14)                   # ball socket
            for sgn in (-1, 1):
                tb.cyl((0, 0.28, -0.85), (sgn * 0.22, 0.45, -1.42), 0.012, 'park', seg=8)       # bipod legs
            tb.cyl((-0.2, 0.33, -1.15), (0.2, 0.33, -1.15), 0.008, 'park', seg=6)               # traverse rod
            tb.box((-0.06, 0.26, -0.92), (0.04, 0.06, 0.08), 'park')                            # sight
            for k in range(6):                                                                   # bombs in a rack
                tb.cyl((-0.6 + k * 0.07, -0.6, -1.85), (-0.6 + k * 0.07, -0.6, -1.55), 0.025, 'grey', seg=10)
                tb.cyl((-0.6 + k * 0.07, -0.6, -1.55), (-0.6 + k * 0.07, -0.6, -1.50), 0.025, 'grey', r2=0.005,
                       seg=10)
        _attach(f, 'mortar', tb.build(name + '_mortar', coll, M, smooth=40))
    # earth apron around (heightfield), clear of the ring and the access trench
    def zf_(x, y):
        d = _box_dist(x, y, -1.5, 1.5, -2.4, 1.5)
        return max(0.0, 0.3 - d * 0.25) + 0.05 * math.sin(x * 2.1) * math.sin(y * 1.7)

    def keep(x, y):
        return _box_dist(x, y, -1.4, 1.4, -2.3, 1.4) > 0.0 and not (abs(x) < 0.6 and y < -2.3)
    e = _attach(f, 'earth', _heightfield(name + '_earth', coll, -4.0, 4.0, -5.0, 4.0,
                                         {'hero': 0.15, 'mid': 0.3}.get(lod, 0.6),
                                         _earth_relief(zf_, _seed_of(name) & 0xff, macro=0.12, micro=0.04),
                                         M['earth'], keep))
    _earth_mods(e, lod)
    f.footprint.append(([(-1.5, -2.6), (1.5, -2.6), (1.5, 1.5), (-1.5, 1.5)], 2.2))
    set_damage(f, damage)
    return f


# ====================================================================================================== sandbags
_BAG = None
BAG_L, BAG_W, BAG_H = 0.50, 0.32, 0.11          # filled, laid flat (hessian sandbag ~14 x 26 in empty)


def _bag_proto(lod):
    """Filled sandbag laid flat: a low, wide pillow (0.50 x 0.32 x 0.11 m) with a flat bottom and a slightly flattened
    top (bags are pressed by the course above), seams at the long edges, the tied neck folded under at +X."""
    nu, nv = (24, 10) if lod == 'hero' else (12, 6)
    hl, hw, hh = BAG_L / 2, BAG_W / 2, BAG_H / 2
    V = []
    sgn = lambda v, e: math.copysign(abs(v) ** e, v)
    for j in range(nv + 1):
        th = -math.pi / 2 + math.pi * j / nv
        for i in range(nu):
            ph = 2 * math.pi * i / nu
            cx, sx = math.cos(th), math.sin(th)
            x = hl * sgn(cx, 0.32) * sgn(math.cos(ph), 0.42)
            y = hw * sgn(cx, 0.40) * sgn(math.sin(ph), 0.55)
            z = hh * sgn(sx, 0.55)
            if z < 0:
                z = max(z, -hh * 0.92)                                  # flat bottom
            else:
                z = min(z, hh * 0.88) - 0.010 * (1 - (x / hl) ** 2)      # pressed top with a slack dip
            if x > hl * 0.72:                                             # folded neck: thinner, tucked down
                k = (x - hl * 0.72) / (hl * 0.28)
                y *= 1 - 0.25 * k
                z = z * (1 - 0.45 * k) - 0.012 * k
            V.append((x, y, z))
    F = []
    for j in range(nv):
        for i in range(nu):
            a = j * nu + i
            b = j * nu + (i + 1) % nu
            F.append((a, b, b + nu, a + nu))
    return V, F


def sandbag_wall(mb, path, courses, key, seed=0, lod='mid', closed=False, lean=0.04, z0=0.0):
    """Bags laid along a polyline (local x, y[, z]) in stretcher bond, `courses` high.  Every bag is different: size
    +/- 8 %, its own lumpy deformation, squashed where it sits on the course below (bags overlap a little so there are
    no gaps), small yaw / tilt.  Records per-vertex 'bag' tone values in mb.vattr['bag'] (applied by _apply_vattr)."""
    V0, F0 = _bag_proto(lod)
    rs = random.Random(seed)
    P = [Vector((p[0], p[1], p[2] if len(p) > 2 else z0)) for p in path]
    if closed:
        P.append(P[0])
    acc = [0.0]
    for i in range(1, len(P)):
        acc.append(acc[-1] + (P[i] - P[i - 1]).length)
    L = acc[-1]
    va = mb.__dict__.setdefault('vattr', {}).setdefault('bag', [])

    def at(s):
        for i in range(1, len(P)):
            if acc[i] >= s:
                t = (s - acc[i - 1]) / max(1e-9, acc[i] - acc[i - 1])
                return P[i - 1].lerp(P[i], t), (P[i] - P[i - 1]).normalized()
        return P[-1], (P[-1] - P[-2]).normalized()
    pitch = BAG_L * 0.94
    zc = BAG_H * 0.86                                                   # course height (bags settle into each other)
    for c in range(courses):
        off = (pitch / 2) * (c % 2)
        n = int((L - off) / pitch)
        for k in range(n):
            p, d = at(off + (k + 0.5) * pitch)
            yaw = math.atan2(d.y, d.x) + rs.uniform(-0.10, 0.10) + (math.pi if rs.random() < 0.5 else 0.0)
            z = p.z + BAG_H * 0.46 + c * zc + rs.uniform(-0.008, 0.008)
            side = Vector((-d.y, d.x, 0)) * (c * -lean * 0.5 + rs.uniform(-0.02, 0.02))
            R = Matrix.Translation(p + side + Vector((0, 0, z - p.z))) @ Matrix.Rotation(yaw, 4, 'Z') @ \
                Matrix.Rotation(rs.uniform(-0.05, 0.05), 4, 'X') @ Matrix.Rotation(rs.uniform(-0.04, 0.04), 4, 'Y')
            sx_, sy_, sz_ = rs.uniform(0.92, 1.08), rs.uniform(0.92, 1.08), rs.uniform(0.88, 1.10)
            bs = rs.randint(0, 9999)
            tone = rs.random()
            jit = []
            for x, y, z_ in V0:
                lump = (_vnoise(x * 9.0 + bs, y * 9.0, bs) - 0.5) * 0.022 + (_vnoise(x * 22.0, y * 22.0 + bs, bs + 1)
                                                                             - 0.5) * 0.008
                zz = z_ + lump * (1.0 if z_ > 0 else 0.4)
                if c > 0 and zz < -BAG_H * 0.35:                        # settles onto the bags below
                    zz = -BAG_H * 0.35 - (zz + BAG_H * 0.35) * 0.3
                jit.append((x * sx_ + lump * 0.3, y * sy_ + lump * 0.5, zz * sz_))
            mb.add(jit, F0, key, R)
            va.extend([tone] * len(jit))


def _apply_vattr(ob, mb):
    """Write MB-recorded per-vertex float attributes (padded with 0.5 for vertices added by other primitives)."""
    for name, vals in getattr(mb, 'vattr', {}).items():
        me = ob.data
        vv = list(vals) + [0.5] * (len(me.vertices) - len(vals))
        at = me.attributes.get(name) or me.attributes.new(name, 'FLOAT', 'POINT')
        at.data.foreach_set('value', vv[:len(me.vertices)])


def mg_pit(name='mg_pit', coll=None, lod='mid', damage='intact', crew_space=True):
    """Open MG 42 emplacement (round 2): pit dug ~0.85 m with a raised earth firing step at the front (z -0.05) for the
    Lafette, the gunner standing in the deep part behind it; horseshoe of sandbags (4 courses, two bags thick at the
    base) open at the rear; MG 42 on the Lafette (high), ammunition boxes on the floor, spent cases on the step."""
    coll = coll or bpy.context.scene.collection
    f = _root('mg_pit', name, coll)
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q)
    mb = hs.MB()
    R = 1.45
    arc = [(R * math.cos(a), R * math.sin(a), 0.0) for a in [math.radians(-45 + 270 * k / 26) for k in range(27)]]
    sandbag_wall(mb, arc, 4, 'sandbag', seed=7, lod=lod)
    arc2 = [(1.78 * math.cos(a), 1.78 * math.sin(a), 0.0) for a in [math.radians(-32 + 244 * k / 26) for k in range(27)]]
    sandbag_wall(mb, arc2, 2, 'sandbag', seed=11, lod=lod)
    bags = mb.build(name + '_bags', coll, M, smooth=60)
    _apply_vattr(bags, mb)
    _attach(f, 'bags', bags)
    bags['conform_rigid_n'] = len(_bag_proto(lod)[0])          # place(): each bag drops rigidly onto the slope
    STEP, DEEP = -0.05, -0.85

    def zf_(x, y):
        r = math.hypot(x, y)
        wob = 0.03 * (_fbm(x * 3.0, y * 3.0, 21) - 0.5) * 2.0
        # pit wall: vertical-ish from r 1.15 (bottom) to 1.30 (top); spoil ring outside, low at the open rear
        pit = 1.0 - max(0.0, min(1.0, (r - 1.12) / 0.18))
        step = max(0.0, min(1.0, (0.85 - abs(x)) / 0.12)) * max(0.0, min(1.0, (y + 0.45) / 0.12))
        floor = DEEP + (STEP - DEEP) * step
        z = floor * pit
        z += 0.22 * max(0.0, 1 - abs(r - 2.35) / 0.9) * (1 if y > -0.8 else 0.35) * (0.7 + 0.6 * _fbm(x, y, 4))
        return z + wob
    e = _attach(f, 'earth', _heightfield(name + '_earth', coll, -4.5, 4.5, -4.5, 4.5, 0.08 if lod == 'hero' else 0.2,
                                         zf_, M['earth']))
    e['bare_r'] = 1.6
    # Lafette + MG 42 on the firing step, aimed over the front of the bags (+Y)
    laf, mount = lafette(name + '_lafette', coll, lod='hero' if lod == 'hero' else 'mid', height='high')
    laf.parent = f.root
    laf.location = (0, 0.38, STEP)
    laf['conform_drop'] = 1
    g = mg42(name + '_mg42', coll, lod='hero' if lod == 'hero' else 'mid', bipod='folded', belt=True,
             belt_to=(-0.34, -0.10, -0.62))
    g.parent = laf
    g.matrix_basis = mount
    f.parts['lafette'] = laf
    f.parts['mg42'] = g
    bx = hs.MB()
    fg.ammo_box(bx, (-0.55, -0.70, DEEP), 'grey', yaw=0.4)
    fg.ammo_box(bx, (-0.80, -0.35, DEEP), 'grey', yaw=-0.2)
    fg.ammo_box(bx, (0.65, -0.70, DEEP), 'grey', yaw=1.2)
    fg.ammo_box(bx, (-0.50, 0.10, STEP), 'grey', yaw=0.1)
    if lod == 'hero':
        rs = random.Random(3)
        for k in range(70):                                                                    # spent cases
            x, y = rs.uniform(0.05, 0.75), rs.uniform(-0.35, 0.8)
            a = rs.uniform(0, 6.28)
            Mc = Matrix.Translation((x, y, STEP + 0.006)) @ Matrix.Rotation(a, 4, 'Z') @ \
                Matrix.Rotation(math.pi / 2, 4, 'X')
            bx.cyl((0, 0, -0.028), (0, 0, 0.028), 0.0058, 'brass', seg=6, M=Mc)
    _attach(f, 'boxes', bx.build(name + '_boxes', coll, M, smooth=40))
    f.footprint.append(([(math.cos(a) * 1.4, math.sin(a) * 1.4) for a in [k * math.pi / 8 for k in range(16)]], 0.9))
    f.info.update(step_z=STEP, floor_z=DEEP, gunner_pos=(0.0, -0.75, DEEP))
    # the field of fire was cleared of scrub in front of the gun
    f.clearings.append(('path', [(0.0, 2.0), (0.0, 25.0), (0.0, 45.0)], 4.0))
    set_damage(f, damage)
    return f


# ====================================================================================================== trench
def trench(name='trench', coll=None, lod='mid', path=None, depth=1.7, width=1.0, zigzag=True, ground=None, seed=0):
    """Fire trench along `path` [(x, y), ...] (local); zigzag adds traverses every ~7 m.  Revetment: posts every
    1.1 m, horizontal poles (lower) and wattle (upper), duckboards, spoil parapet on the enemy (+Y) side.
    ground(x, y) -> z (default flat 0)."""
    coll = coll or bpy.context.scene.collection
    f = _root('trench', name, coll)
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q)
    gz = ground or (lambda x, y: 0.0)
    rs = random.Random(seed)
    path = path or [(-12.0, 0.0), (12.0, 0.0)]
    # build a zig-zag centreline
    pts = []
    for (x0, y0), (x1, y1) in zip(path, path[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(L / 3.5))
        for k in range(n):
            t = k / n
            amp = (1.2 if (k % 4) in (1, 2) else -0.0) if zigzag else 0.0
            dx, dy = (x1 - x0) / L, (y1 - y0) / L
            pts.append((x0 + (x1 - x0) * t - dy * amp, y0 + (y1 - y0) * t + dx * amp))
    pts.append(path[-1])
    C = [Vector((x, y, 0)) for x, y in pts]
    hb, hw = width * 0.35, width * 0.5             # half width at the bottom / top
    mb = hs.MB()
    walls_l, walls_r, floor = [], [], []
    for i, p in enumerate(C):
        if i == 0:
            d = (C[1] - C[0]).normalized()
        elif i == len(C) - 1:
            d = (C[-1] - C[-2]).normalized()
        else:
            d = ((C[i + 1] - C[i]).normalized() + (C[i] - C[i - 1]).normalized()).normalized()
        nrm = Vector((-d.y, d.x, 0))
        g0 = gz(p.x, p.y)
        zb = g0 - depth
        L0 = p + nrm * hw; L1 = p + nrm * hb
        R0 = p - nrm * hw; R1 = p - nrm * hb
        walls_l.append([(L1.x, L1.y, zb), (L0.x, L0.y, gz(L0.x, L0.y) + 0.02)])
        walls_r.append([(R0.x, R0.y, gz(R0.x, R0.y) + 0.02), (R1.x, R1.y, zb)])
        floor.append([(R1.x, R1.y, zb), (L1.x, L1.y, zb)])
    mb.loft(walls_l, 'earth', closed=False)
    mb.loft(walls_r, 'earth', closed=False)
    mb.loft(floor, 'earth', closed=False)
    earth_ob = mb.build(name + '_cut', coll, M, smooth=30)
    _attach(f, 'earth', earth_ob)
    # revetment and duckboards
    rv = hs.MB()
    acc = 0.0
    for i in range(len(C) - 1):
        a, b = C[i], C[i + 1]
        seg = (b - a).length
        d = (b - a).normalized()
        nrm = Vector((-d.y, d.x, 0))
        s = 0.0
        while s < seg:
            p = a + d * s
            g0 = gz(p.x, p.y)
            for sgn in (-1, 1):
                q0 = p + nrm * sgn * (hb + 0.02)
                q1 = p + nrm * sgn * (hw - 0.02)
                rv.cyl((q0.x, q0.y, g0 - depth), (q1.x, q1.y, g0 + 0.15), 0.045 + rs.uniform(-0.01, 0.01), 'wood', seg=7)
            # duckboard slat
            rv.box_pts((-hb * 0.8, -0.04, 0.0), (hb * 0.8, 0.04, 0.04), 'wood_h',
                       Matrix.Translation((p.x, p.y, g0 - depth + 0.08)) @ Matrix.Rotation(math.atan2(d.y, d.x) - math.pi / 2,
                                                                                           4, 'Z'))
            s += 0.30 if lod == 'hero' else 0.6
        # horizontal poles / wattle along each wall
        for sgn in (-1, 1):
            for k in range(6 if lod == 'hero' else 3):
                h = (k + 0.5) / (6 if lod == 'hero' else 3)
                z0 = gz(a.x, a.y) - depth + depth * h
                z1 = gz(b.x, b.y) - depth + depth * h
                off = hb + (hw - hb) * h
                pa = a + nrm * sgn * (off + 0.02)
                pb = b + nrm * sgn * (off + 0.02)
                rv.cyl((pa.x, pa.y, z0), (pb.x, pb.y, z1), 0.035 + rs.uniform(-0.008, 0.008), 'wood_h', seg=6)
        acc += seg
    _attach(f, 'revetment', rv.build(name + '_revet', coll, M, smooth=40))
    # spoil parapet on the +Y side (front) and parados behind
    par = hs.MB()
    rings = []
    for i, p in enumerate(C):
        if i == 0:
            d = (C[1] - C[0]).normalized()
        elif i == len(C) - 1:
            d = (C[-1] - C[-2]).normalized()
        else:
            d = ((C[i + 1] - C[i]).normalized() + (C[i] - C[i - 1]).normalized()).normalized()
        nrm = Vector((-d.y, d.x, 0))
        ring = []
        for (o, h) in ((hw, 0.0), (hw + 0.5, 0.55), (hw + 1.4, 0.45), (hw + 2.6, 0.0)):
            q0 = p + nrm * o
            ring.append((q0.x, q0.y, gz(q0.x, q0.y) + h * (0.85 + 0.3 * rs.random())))
        rings.append(ring)
    par.loft(rings, 'earth', closed=False)
    rings = []
    for i, p in enumerate(C):
        d = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        nrm = Vector((-d.y, d.x, 0))
        ring = []
        for (o, h) in ((-hw - 2.0, 0.0), (-hw - 0.9, 0.3), (-hw - 0.3, 0.25), (-hw, 0.0)):
            q0 = p + nrm * o
            ring.append((q0.x, q0.y, gz(q0.x, q0.y) + h))
        rings.append(ring)
    par.loft(rings, 'earth', closed=False)
    _attach(f, 'parapet', par.build(name + '_parapet', coll, M, smooth=40))
    f.info['centreline'] = [(p.x, p.y) for p in C]
    f.info['half_width'] = hw
    f.footprint.append(('path', [(p.x, p.y) for p in C], hw + 0.2))
    return f


# ====================================================================================================== wire
def wire(name='wire', coll=None, lod='mid', style='concertina', length=20.0, ground=None, seed=0, path=None):
    """Barbed wire.  concertina: coils ~0.9 m across, stretched (~0.35 m pitch), on screw pickets; apron: double-
    apron fence (pickets 1.3 m every 3 m, diagonal anchor wires both sides, horizontal strands); low: knee-high
    entanglement on short pickets.  Thin curves (2.5 mm wire) with barbs every 0.12 m (hero / mid)."""
    coll = coll or bpy.context.scene.collection
    f = _root('wire', name, coll)
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q)
    gz = ground or (lambda x, y: 0.0)
    rs = random.Random(seed)
    path = path or [(0.0, 0.0), (length, 0.0)]
    P = [Vector((x, y, 0)) for x, y in path]
    acc = [0.0]
    for i in range(1, len(P)):
        acc.append(acc[-1] + (P[i] - P[i - 1]).length)
    L = acc[-1]

    def at(s):
        for i in range(1, len(P)):
            if acc[i] >= s:
                t = (s - acc[i - 1]) / max(1e-9, acc[i] - acc[i - 1])
                return P[i - 1].lerp(P[i], t), (P[i] - P[i - 1]).normalized()
        return P[-1], (P[-1] - P[-2]).normalized()
    splines = []
    posts = hs.MB()
    if style == 'concertina':
        R = 0.45
        pitch = 0.32
        turns = int(L / pitch)
        n_per = 14 if lod == 'hero' else 9
        for layer, (dz, dy) in enumerate([(0.0, 0.0)] + ([(0.78, 0.0)] if L > 0 else [])):
            if layer == 1 and lod == 'far':
                break
            pts = []
            for k in range(turns * n_per):
                s = k / n_per * pitch
                if s > L:
                    break
                p, d = at(s)
                nrm = Vector((-d.y, d.x, 0))
                a = 2 * math.pi * k / n_per + layer * 0.7
                wob = 1.0 + 0.08 * math.sin(k * 0.37) + rs.uniform(-0.03, 0.03)
                c = p + nrm * (math.cos(a) * R * wob + dy) + d * (math.sin(a) * 0.06)
                z = gz(c.x, c.y) + R + math.sin(a) * R * wob - 0.05 + dz
                if layer == 1:
                    z -= 0.10
                pts.append((c.x, c.y, z))
            splines.append(pts)
        s = 0.0
        while s <= L:
            p, d = at(s)
            posts.cyl((p.x, p.y, gz(p.x, p.y) - 0.3), (p.x, p.y, gz(p.x, p.y) + 1.15), 0.012, 'rust', seg=6)
            posts.box((p.x, p.y, gz(p.x, p.y) + 0.3), (0.03, 0.03, 0.12), 'rust')
            s += 4.0
    else:
        h = 1.3 if style == 'apron' else 0.45
        sp = 3.0 if style == 'apron' else 2.0
        s = 0.0
        tops = []
        while s <= L + 1e-6:
            p, d = at(s)
            g0 = gz(p.x, p.y)
            if style == 'apron':
                posts.cyl((p.x, p.y, g0 - 0.3), (p.x, p.y, g0 + h), 0.045, 'wood', seg=7)
            else:
                posts.cyl((p.x, p.y, g0 - 0.3), (p.x, p.y, g0 + h), 0.016, 'rust', seg=6)
            tops.append((p, d))
            s += sp
        for (p, d) in tops:
            nrm = Vector((-d.y, d.x, 0))
            if style == 'apron':
                for sgn in (-1, 1):
                    a = p + nrm * sgn * 2.6
                    splines.append([(p.x, p.y, gz(p.x, p.y) + h), (a.x, a.y, gz(a.x, a.y) + 0.05)])
                    posts.cyl((a.x, a.y, gz(a.x, a.y) - 0.2), (a.x, a.y, gz(a.x, a.y) + 0.12), 0.012, 'rust', seg=6)
        levels = [(0.0, h), (1, h * 0.55), (1, h * 0.15)] if style == 'apron' else [(0.0, h), (0.0, h * 0.5)]
        for k, (side, zz) in enumerate(levels):
            for sgn in ((0,) if side == 0 else (-1, 1)):
                pts = []
                for (p, d) in tops:
                    nrm = Vector((-d.y, d.x, 0))
                    off = nrm * sgn * (2.6 * (1 - zz / h)) if style == 'apron' else Vector()
                    c = p + off
                    pts.append((c.x, c.y, gz(c.x, c.y) + zz))
                # sag between pickets
                full = []
                for a_, b_ in zip(pts, pts[1:]):
                    for t in range(6):
                        u = t / 6
                        full.append((a_[0] + (b_[0] - a_[0]) * u, a_[1] + (b_[1] - a_[1]) * u,
                                     a_[2] + (b_[2] - a_[2]) * u - 0.05 * math.sin(math.pi * u)))
                full.append(pts[-1])
                splines.append(full)
    # curves: all strands in one object
    cu = bpy.data.curves.new(name + '_wire', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.00125
    cu.bevel_resolution = 1
    for pts in splines:
        sp_ = cu.splines.new('POLY')
        sp_.points.add(len(pts) - 1)
        for pp, q_ in zip(sp_.points, pts):
            pp.co = (*q_, 1.0)
    cu.materials.append(M['rust'])
    wob = bpy.data.objects.new(name + '_wire', cu)
    coll.objects.link(wob)
    _attach(f, 'wire', wob)
    # barbs: small twisted crosses every ~0.12 m along the strands (mesh)
    if lod != 'far':
        bm_ = hs.MB()
        every = 0.12 if lod == 'hero' else 0.25
        for pts in splines:
            V = [Vector(p) for p in pts]
            s_acc = 0.0
            nxt = every * rs.random()
            for a_, b_ in zip(V, V[1:]):
                seg_l = (b_ - a_).length
                while nxt <= s_acc + seg_l:
                    t = (nxt - s_acc) / max(seg_l, 1e-9)
                    c = a_.lerp(b_, t)
                    dd = (b_ - a_).normalized()
                    o1 = dd.orthogonal().normalized()
                    o2 = dd.cross(o1)
                    rot = rs.uniform(0, math.pi)
                    u = o1 * math.cos(rot) + o2 * math.sin(rot)
                    v = dd.cross(u)
                    for w_ in (u, v):
                        bm_.cyl(tuple(c - w_ * 0.012 - dd * 0.003), tuple(c + w_ * 0.012 + dd * 0.003), 0.0009, 'rust',
                                seg=3, caps=False)
                    bm_.cyl(tuple(c - dd * 0.006), tuple(c + dd * 0.006), 0.0018, 'rust', seg=4, caps=False)
                    nxt += every
                s_acc += seg_l
        _attach(f, 'barbs', bm_.build(name + '_barbs', coll, M, smooth=None))
    _attach(f, 'pickets', posts.build(name + '_pickets', coll, M, smooth=40))
    return f


# ====================================================================================================== signs
def sign(name='sign', coll=None, lod='mid', style='board', text='Achtung Minen!', lean=4.0, seed=0):
    """Minefield warning sign: painted board on a rough post (or a point-down triangle on a stake)."""
    coll = coll or bpy.context.scene.collection
    f = _root('sign', name, coll)
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q)
    rs = random.Random(seed)
    mb = hs.MB()
    hero = lod == 'hero'
    mb.cyl((0, 0, -0.3), (0, 0, 1.05), 0.04, 'wood', r2=0.035, seg=16 if hero else 8)
    if hero:
        # bark knots on the rough post, nails through the board, a split at the top of the post
        for k in range(5):
            a = rs.uniform(0, 6.28); z = rs.uniform(-0.1, 0.6)
            mb.sphere((0.036 * math.cos(a), 0.036 * math.sin(a), z), 0.012, 'wood', seg=8, rings=4,
                      scale=(1, 1, 1.6))
        for (x, z) in ((-0.22, 0.74), (0.22, 0.74), (-0.22, 0.96), (0.22, 0.96), (0.0, 0.74), (0.0, 0.96)):
            mb.cyl((x, 0.06, z), (x, 0.066, z), 0.006, 'steel', seg=8)
        mb.box_pts((-0.004, -0.04, 0.95), (0.004, 0.04, 1.05), 'dark')
    if style == 'triangle':
        h = 0.40
        mb.plate([(-0.25, 0.045, 1.0), (0.25, 0.045, 1.0), (0.0, 0.045, 1.0 - h)], 0.018, 'sign')
        ty, tsize, tz = 0.056, 0.075, 0.88
        text = text if text != 'Achtung Minen!' else 'Minen'
    else:
        mb.box_pts((-0.30, 0.04, 0.70), (0.30, 0.06, 1.00), 'sign')
        ty, tsize, tz = 0.061, 0.075, 0.85
    ob = mb.build(name + '_sign', coll, M, smooth=None)
    _attach(f, 'sign', ob)
    lines = text.split('\n') if '\n' in text else (['Achtung', 'Minen!'] if text == 'Achtung Minen!' else [text])
    for i, line in enumerate(lines):
        t = hs.text_mesh(line, tsize if style == 'board' else tsize, coll, M['ink'], name=f'{name}_txt{i}')
        # text local X (reading) -> -X, up -> +Z, face normal -> +Y (the board faces +Y)
        R = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0))).to_4x4()
        R.translation = (0, ty, tz + (0.045 - i * 0.09 if len(lines) > 1 else 0))
        t.parent = f.root
        t.matrix_basis = R
        f.parts[f'txt{i}'] = t
    f.root.rotation_euler = (math.radians(rs.uniform(-lean, lean)), math.radians(rs.uniform(-lean, lean)), 0)
    return f


# ====================================================================================================== camouflage net
def net_mat(name='fort_net'):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    # 10 cm mesh of cord (holes) + garnish strips (scrim) in patches
    gx = g.math('ABSOLUTE', g.sub(g.math('FRACT', g.div(g.sepxyz(oc)[0], 0.10)), 0.5))
    gy = g.math('ABSOLUTE', g.sub(g.math('FRACT', g.div(g.sepxyz(oc)[1], 0.10)), 0.5))
    cord = g.mx(g.smooth(0.44, 0.48, gx), g.smooth(0.44, 0.48, gy))
    gar = g.noise(oc, 2.2, 4, 0.6)
    garnish = g.smooth(0.42, 0.50, g.add(gar, g.mul(g.noise(oc, 25.0, 3), 0.2)))
    alpha = g.clamp01(g.add(cord, garnish))
    c = g.mix(g.smooth(0.4, 0.6, g.noise(oc, 1.4, 3)), (0.06, 0.07, 0.035), (0.13, 0.10, 0.06))
    c = g.mix(g.smooth(0.6, 0.7, g.noise(oc, 3.3, 3)), c, (0.18, 0.16, 0.10))
    b = g.principled(base=c, rough=0.9, normal=g.bump(g.noise(oc, 40.0, 3), 0.5, 0.01))
    tr = g.node('ShaderNodeBsdfTransparent')
    g.output_material(g.mixshader(alpha, tr.outputs[0], b.outputs[0]))
    return mat


def camo_net_over(f, size, height, coll, lod='mid', poles=True):
    """Net draped over the fort: sags between pole tops at `height`, pegged down at the edges."""
    w, d = size
    n = {'hero': 40, 'mid': 20}.get(lod, 10)
    V, F = [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n, j / n
            x, y = -w / 2 + w * u, -d / 2 + d * v
            edge = min(u, 1 - u, v, 1 - v)
            z = height * min(1.0, edge * 6.0) - 0.35 * math.sin(math.pi * u * 2) ** 2 * math.sin(math.pi * v * 2) ** 2
            z += 0.08 * math.sin(x * 2.3 + y * 1.7)
            V.append((x, y, z))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            F.append((a, a + 1, a + n + 2, a + n + 1))
    me = bpy.data.meshes.new(f.root.name + '_net')
    me.from_pydata(V, [], F)
    me.materials.append(net_mat())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(f.root.name + '_net', me)
    coll.objects.link(ob)
    _attach(f, 'net', ob)
    return ob


def net(name='net', coll=None, lod='mid', size=(6.0, 5.0), height=2.2):
    coll = coll or bpy.context.scene.collection
    f = _root('net', name, coll)
    camo_net_over(f, size, height, coll, lod)
    pb = hs.MB()
    for x in (-size[0] / 4, size[0] / 4):
        for y in (-size[1] / 4, size[1] / 4):
            pb.cyl((x, y, 0), (x, y, height - 0.3), 0.04, 'wood', seg=7)
    _attach(f, 'poles', pb.build(name + '_poles', coll, fort_mats('mid'), smooth=40))
    return f


# ====================================================================================================== AT wall
def at_wall(name='at_wall', coll=None, lod='mid', length=30.0, height=2.0, thick=1.6, damage='intact', camo=None):
    """Concrete anti-tank wall across a draw road (WN72: '~100 ft concrete anti-tank wall across the D-1 road',
    defences.md; blown by engineers ~17:00).  Local +Y = seaward face, centred on the road, X along the wall.
    Formwork concrete, a slightly battered seaward face, a coping, weep holes, earth piled at the ends.  damage=
    'breached' cuts a ragged gap ~6 m wide in the middle with rubble (the 17:00 state)."""
    coll = coll or bpy.context.scene.collection
    f = _root('at_wall', name, coll, length=length, height=height)
    q = 'hero' if lod == 'hero' else 'mid'
    M = fort_mats(q, camo)
    mb = hs.MB()
    L2 = length / 2
    prof = [(-thick / 2, -0.4), (thick / 2, -0.4), (thick / 2 - 0.25, height), (-thick / 2, height)]
    mb.loft([[(x, y, z) for y, z in prof] for x in (-L2, L2)], 'concrete', closed=True, caps=(True, True), flip=True)
    mb.box_pts((-L2, -thick / 2 - 0.05, height), (L2, thick / 2 - 0.2, height + 0.15), 'concrete')     # coping
    wall = mb.build(name + '_wall', coll, M, smooth=None)
    if damage == 'breached':
        cm = hs.MB()
        rs = random.Random(_seed_of(name))
        for k in range(9):
            _rough_blob(cm, (rs.uniform(-2.8, 2.8), rs.uniform(-0.5, 0.5), rs.uniform(0.2, height + 0.3)),
                        rs.uniform(0.9, 1.6), 'c', seed=rs.randint(0, 9999))
        _bool_apply(wall, [_cutter_mb(cm, coll)])
        rb = hs.MB()
        for k in range(40):
            p = (rs.uniform(-5, 5), rs.uniform(-4, 4), 0.0)
            r = rs.uniform(0.1, 0.55)
            _rough_blob(rb, (p[0], p[1], r * 0.25), r, 'concrete', seed=rs.randint(0, 99999),
                        squash=(1, rs.uniform(0.7, 1.0), rs.uniform(0.45, 0.7)))
        _attach(f, 'rubble', rb.build(name + '_rubble', coll, M, smooth=None))
    if lod != 'far':
        bv = wall.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.04; bv.segments = 2 if lod == 'hero' else 1
        bv.limit_method = 'ANGLE'
    _attach(f, 'wall', wall)
    wall['soot_c'] = (0.0, thick / 2, 1.0); wall['soot_r'] = 2.0
    if lod != 'far':
        wb = hs.MB()
        for k in range(int(length / 3)):
            x = -L2 + 1.5 + k * 3.0
            wb.cyl((x, thick / 2 - 0.02, 0.25), (x, thick / 2 + 0.03, 0.25), 0.04, 'dark', seg=8)        # weep holes
        _attach(f, 'weeps', wb.build(name + '_weeps', coll, M, smooth=None))

    def zf_(x, y):
        d = max(0.0, abs(x) - (L2 - 2.0))
        return max(0.0, min(height * 0.8, d * 0.9)) * max(0.0, 1.0 - abs(y) / 6.0)
    e = _attach(f, 'earth', _heightfield(name + '_earth', coll, -L2 - 4, L2 + 4, -6.0, 6.0, 0.3 if lod == 'hero' else
                                         0.6, _earth_relief(zf_, _seed_of(name) & 0xff, macro=0.2), M['earth'],
                                         lambda x, y: abs(x) > L2 - 2.5))
    _earth_mods(e, lod)
    f.footprint.append(([(-L2, -thick / 2), (L2, -thick / 2), (L2, thick / 2), (-L2, thick / 2)], 0.4))
    if damage != 'breached':
        set_damage(f, damage)
    return f


# ====================================================================================================== damage
_DMG_GEO = {'intact': 'intact', 'scorched': 'intact', 'cracked': 'cracked', 'collapsed': 'collapsed'}


def _seed_of(text, seed=0):
    """Process-independent seed (Python's str hash() is salted per process - frames rendered in different processes
    must build identical damage)."""
    import zlib
    return (zlib.crc32(text.encode('utf-8')) + 7919 * int(seed)) & 0x7fffffff


def _damage_variant(f, state, seed=0):
    """Build (once) the geometry for 'cracked' / 'collapsed' as SEPARATE objects next to the intact block: a broken copy
    of the block plus its rubble and rebar.  Returns the list of objects of that variant."""
    key = 'dmg_' + state
    if key in f.info:
        return [f.parts[k] for k in f.info[key]]
    base = f.parts.get('casemate') or f.parts.get('tobruk')
    if base is None:
        return []
    coll = base.users_collection[0]
    ob = base.copy()
    ob.data = base.data.copy()
    ob.animation_data_clear()
    coll.objects.link(ob)
    ob.name = base.name + '_' + state
    ob.parent = base.parent
    ob.matrix_parent_inverse = base.matrix_parent_inverse.copy()
    ob['damage_of'] = base.name
    for k in ('damaged_geo',):
        if k in ob:
            del ob[k]
    pk = ('casemate' if 'casemate' in f.parts else 'tobruk') + '_' + state
    f.parts[pk] = ob
    names = [pk] + _break(f, ob, heavy=(state == 'collapsed'), seed=seed, tag=state)
    f.info[key] = names
    return [f.parts[k] for k in names]


def _vis(ob, show, frame=None):
    ob.hide_render = not show
    ob.hide_viewport = not show
    if frame is not None:
        ob.keyframe_insert('hide_render', frame=frame)
        ob.keyframe_insert('hide_viewport', frame=frame)


def set_damage(f, state='intact', frame=None, seed=0):
    """intact | scorched | cracked | collapsed.  Material props (burn, crack) on every part, and the geometry: the
    cracked / collapsed versions are separate objects built once (deterministic: seeded from the object name + seed)
    and swapped in by visibility.  With frame=, everything is keyed at that frame, so a casemate can stay intact until
    frame N and be broken from N on: call set_damage(f, 'intact', frame=1) then set_damage(f, 'collapsed', frame=N).
    The swap is a CUT (an instant change, to hide behind a hit flash / smoke), not a simulation."""
    burn = {'intact': 0.0, 'scorched': 1.0, 'cracked': 0.3, 'collapsed': 0.9}.get(state, 0.0)
    crack = {'intact': 0.0, 'scorched': 0.2, 'cracked': 1.0, 'collapsed': 1.0}.get(state, 0.0)
    geo = _DMG_GEO.get(state, 'intact')
    if geo != 'intact':
        fresh = 'dmg_' + geo not in f.info
        objs = _damage_variant(f, geo, seed)
        if fresh and frame is not None:
            for ob in objs:                       # a variant created mid-shot is hidden on every frame before it
                _vis(ob, False, min(frame - 1, bpy.context.scene.frame_start))
                _vis(ob, False, frame - 1)
    for ob in f.objects:
        if ob.type in ('MESH', 'CURVE'):
            ob['burn'] = burn * (1.0 if 'soot_c' in ob else 0.5)
            ob['crack'] = crack
            if frame is not None:
                ob.keyframe_insert('["burn"]', frame=frame)
                ob.keyframe_insert('["crack"]', frame=frame)
    f.info['damage'] = state
    # visibility of the geometry variants
    groups = {'intact': [k for k in ('casemate', 'tobruk') if k in f.parts]}
    for st in ('cracked', 'collapsed'):
        if 'dmg_' + st in f.info:
            groups[st] = f.info['dmg_' + st]
    for st, keys in groups.items():
        for k in keys:
            _vis(f.parts[k], st == geo, frame)


def _break(f, ob, heavy=False, seed=0, tag=''):
    """Spalls on edges (cracked) or a broken roof corner with rubble and bent rebar (collapsed), applied to ob (a copy
    of the intact block).  Rebar is anchored on the broken surfaces (nearest point of the cut mesh), never floating.
    Returns the part keys it added."""
    from mathutils.bvhtree import BVHTree
    coll = ob.users_collection[0]
    bb = [Vector(v) for v in ob.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    base_name = ob.get('damage_of', ob.name)
    rs = random.Random(_seed_of(base_name + '|' + ('heavy' if heavy else 'light'), seed))
    cut = hs.MB()
    rub = hs.MB()
    rebar = hs.MB()
    spots = []
    gz = 0.0                                                         # ground level (local)
    if heavy:
        c = Vector((hi.x - 0.8, hi.y - 1.2, hi.z - 0.6))
        _rough_blob(cut, tuple(c), 2.6, 'c', seed=rs.randint(0, 999), seg=12, rings=8, squash=(1.0, 1.25, 0.85))
        spots.append((c, 2.4))
        for k in range(46):                                                                    # rubble on the ground
            p = Vector((rs.uniform(lo.x, hi.x + 3), rs.uniform(hi.y - 3, hi.y + 4), 0.0))
            r = rs.uniform(0.10, 0.6) * (0.5 if k > 30 else 1.0)
            _rough_blob(rub, (p.x, p.y, gz + r * 0.25), r, 'concrete', seed=rs.randint(0, 99999), seg=7, rings=4,
                        squash=(1, rs.uniform(0.7, 1.0), rs.uniform(0.45, 0.7)))
    n = 7 if not heavy else 10
    for k in range(n):
        # spalls on the top edges, the front corners and around the embrasure
        u = rs.random()
        if u < 0.4:
            p = Vector((rs.choice([lo.x, hi.x]), rs.uniform(lo.y, hi.y), hi.z))
        elif u < 0.7:
            p = Vector((rs.uniform(lo.x, hi.x), rs.choice([lo.y, hi.y]), hi.z))
        else:
            p = Vector((rs.choice([lo.x, hi.x]), hi.y, rs.uniform(0.3, hi.z)))
        r = rs.uniform(0.3, 0.6)
        _rough_blob(cut, tuple(p), r, 'c', seed=rs.randint(0, 99999))
        spots.append((p, r))
    cutter = cut.build('_cut', coll, {'c': None}, smooth=None)
    _bool_apply(ob, [cutter])
    # rebar: from the nearest point of the BROKEN surface to each spall centre, a stub inside the concrete and a bent
    # bar sticking out along the crater normal (anchored, so nothing hovers above the roof)
    me = ob.data
    bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(pl.vertices) for pl in me.polygons])
    for (p, r) in spots:
        for k in range(3 if r < 1.0 else 12):
            jp = p + Vector((rs.uniform(-0.5, 0.5), rs.uniform(-0.5, 0.5), rs.uniform(-0.5, 0.3))) * r
            hit = bvh.find_nearest(jp)
            if hit is None or hit[0] is None:
                continue
            q, nrm = hit[0], hit[1].normalized()
            if (q - p).length > r * 1.3 or q.z < 0.15:
                continue                                              # not on this crater / below grade
            jit = Vector((rs.uniform(-0.5, 0.5), rs.uniform(-0.5, 0.5), rs.uniform(-0.4, 0.4)))
            a = (nrm + jit).normalized()
            L = r * rs.uniform(0.35, 0.8)
            tip = q + a * L
            bend = Vector((rs.uniform(-0.12, 0.12), rs.uniform(-0.12, 0.12), rs.uniform(-0.15, 0.05)))
            rebar.tube([tuple(q - nrm * 0.25), tuple(q), tuple(q.lerp(tip, 0.6)), tuple(tip + bend)],
                       0.008 if r < 1.0 else 0.011, 'rust', seg=5)
    M = fort_mats('mid')
    keys = []
    if rub.v:
        rob = rub.build(base_name + '_rubble_' + tag, coll, M, smooth=None)
        _attach(f, 'rubble_' + tag, rob)
        rob['crack'] = 1.0; rob['burn'] = 0.6
        keys.append('rubble_' + tag)
    if rebar.v:
        _attach(f, 'rebar_' + tag, rebar.build(base_name + '_rebar_' + tag, coll, M, smooth=30))
        keys.append('rebar_' + tag)
    return keys


# ====================================================================================================== API
def _weapon_only(kind):
    def b(name=None, coll=None, lod='hero', **kw):
        coll = coll or bpy.context.scene.collection
        f = _root(kind, name or kind, coll)
        q = 'hero' if lod == 'hero' else 'mid'
        M = fort_mats(q)
        if kind == 'mg42':
            r = mg42((name or kind) + '_gun', coll, lod=lod, **kw)
            r.parent = f.root
            r.location = (0, 0, 0.0)
        elif kind == 'lafette':
            laf, mount = lafette((name or kind) + '_laf', coll, lod=lod)
            laf.parent = f.root
            g = mg42((name or kind) + '_mg', coll, lod=lod, bipod='folded', belt=True, belt_to=(-0.3, -0.05, -0.47))
            g.parent = laf
            g.matrix_basis = mount
        else:
            mb = hs.MB()
            if kind == 'pak43':
                fg.pak43_41(mb, None, lod)
                mats = {**M, 'grey': M['yellow']}
            elif kind == 'fk75':
                fg.field_gun_75(mb, None, lod)
                mats = {**M, 'grey': M['yellow']}
            elif kind == 'kwk5':
                fg.kwk5(mb, None, lod)
                mats = {**M, 'grey': M['yellow']}
            else:
                fg.r35_turret(mb, None, lod)
                mats = {**M, 'cast': M['yellow'], 'gun': M['park']}
            _attach(f, kind, mb.build((name or kind) + '_mesh', coll, mats, smooth=40,
                                      bevel=0.004 if lod == 'hero' else 0.0))
        for o in f.objects:
            hs.init_state(o, dirt=0.3)
        return f
    return b


_BUILDERS = {
    'h677': lambda **kw: casemate('h677', **kw),
    'h667': lambda **kw: casemate('h667', **kw),
    'at_wall': lambda **kw: at_wall(**kw),
    'kwk5': _weapon_only('kwk5'),
    'h669': lambda **kw: casemate('h669', **kw),
    'r612': lambda **kw: casemate('r612', **kw),
    'tobruk_mg': lambda **kw: tobruk(variant='mg', **kw),
    'tobruk_r35': lambda **kw: tobruk(variant='r35', **kw),
    'tobruk_mortar': lambda **kw: tobruk(variant='mortar', **kw),
    'mg_pit': mg_pit, 'trench': trench, 'wire': wire, 'sign': sign, 'net': net,
    'mg42': _weapon_only('mg42'), 'lafette': _weapon_only('lafette'), 'pak43': _weapon_only('pak43'),
    'fk75': _weapon_only('fk75'), 'r35': _weapon_only('r35'),
}


def kinds():
    return sorted(_BUILDERS)


def build(kind, name=None, coll=None, lod='mid', **kw):
    if coll is None:
        coll = bpy.data.collections.get('forts') or bpy.data.collections.new('forts')
        if coll.name not in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.link(coll)
    if kind not in _BUILDERS:
        raise KeyError(f'fort kind {kind!r}; known: {kinds()}')
    if name is not None:
        kw['name'] = name
    elif kind not in ('h677', 'h669', 'r612'):
        kw['name'] = kind                         # root named after the kind (not the builder's generic default)
    f = _BUILDERS[kind](coll=coll, lod=lod, **kw)
    f.info['lod'] = lod
    _earth_dress(f, lod)
    if lod == 'far':
        _far_decimate(f)
    return f


def _far_decimate(f, ratio=0.4):
    """'far' LOD for the small, detailed forts kinds (weapons, pits, signs, nets, trenches): collapse-decimate every
    mesh over 200 vertices (they cover a few pixels at 200 m+)."""
    for ob in f.objects:
        if ob.type == 'MESH' and len(ob.data.vertices) > 200 and not ob.modifiers.get('scatter') and \
                not ob.modifiers.get('FarLOD'):
            d = ob.modifiers.new('FarLOD', 'DECIMATE')
            d.ratio = ratio


def place(f, x, y, fire_bearing=0.0, z=None, ground=None, conform=True):
    """Put the fort at (x, y) with its line of fire on the compass bearing (0 = north = +Y, 90 = east); conform drapes
    its earth meshes over the ground (world.ground_z, or ground(x, y))."""
    if z is None:
        if ground is not None:
            z = ground(x, y)
        else:
            try:
                import world
                z = float(world.ground_z(x, y))
            except Exception:
                z = 0.0
    f.root.location = (x, y, z)
    f.root.rotation_euler = (0, 0, -math.radians(fire_bearing))
    _fit_foundation(f, ground)
    if conform:
        conform_to_ground(f, ground)
        _earth_dress(f)
    return f


def _ground_fn(ground=None):
    if ground is not None:
        return ground
    try:
        import world
        return lambda x, y: float(world.ground_z(x, y))
    except Exception:
        return lambda x, y: 0.0


def _fit_foundation(f, ground=None):
    """On a slope the rigid concrete must not float: sample the ground at the footprint corners (and the wing wall
    end) and pull the foundation bottom (every vertex at the block's skirt_z, in the intact block and in its damage
    variants) down to 0.5 m under the lowest of them.  The uphill side is simply buried (the earth bank and
    cut_ground take care of it).  Warns when the fall across the footprint is over 3 m."""
    poly = f.info.get('skirt_poly')
    if not poly:
        return
    gfn = _ground_fn(ground)
    bpy.context.view_layer.update()
    Mw = f.root.matrix_world
    z0 = Mw.translation.z
    zs = []
    for (px, py) in poly:
        w = Mw @ Vector((px, py, 0.0))
        zs.append(gfn(w.x, w.y) - z0)
    lo, hi = min(zs), max(zs)
    f.info['ground_fall'] = hi - lo
    if hi - lo > 3.0:
        print(f'[forts] {f.root.name}: {hi - lo:.1f} m of fall across the footprint - consider a terraced site')
    for ob in f.objects:
        if ob.type != 'MESH' or ob.get('skirt_z') is None:
            continue
        zf = float(ob['skirt_z'])
        now = float(ob.get('skirt_now', zf))
        new_z = min(zf, lo - 0.5)
        for v in ob.data.vertices:
            if abs(v.co.z - now) < 1e-3:
                v.co.z = new_z
        ob['skirt_now'] = new_z
        ob.data.update()


def place_at(f, landmark, fire_bearing, offset=(0.0, 0.0)):
    """Place at a research strongpoint / draw via world.landmark ('WN72', 'WN62', 'D-1', ...) + offset (m, east /
    north).  Bluff-top strongpoints are snapped to the crest by world.landmark."""
    import world
    x, y = world.landmark(landmark)
    return place(f, x + offset[0], y + offset[1], fire_bearing)


def conform_to_ground(f, ground=None):
    """Drape the fort's earth meshes (banks, aprons, spoil - objects flagged 'conform') over the terrain: each vertex
    is raised by the ground height under it relative to the fort's origin.  Rigid parts (concrete, guns) stay."""
    ground = _ground_fn(ground)
    bpy.context.view_layer.update()
    z0 = f.root.matrix_world.translation.z
    for ob in f.objects:
        if ob.get('conform_drop'):
            # whole objects standing on the ground (the Lafette): follow the ground under their origin
            if ob.get('conform_loc_z') is None:
                ob['conform_loc_z'] = ob.location.z
            ob.location.z = ob['conform_loc_z']
            bpy.context.view_layer.update()
            w = ob.matrix_world.translation
            ob.location.z = ob['conform_loc_z'] + (ground(w.x, w.y) - z0)
            continue
        if ob.type == 'MESH' and ob.get('conform_rigid_n'):
            # rigid pieces (sandbags): every block of n vertices moves as a whole by the ground under its centre
            n = int(ob['conform_rigid_n'])
            Mw = ob.matrix_world
            Mi = Mw.inverted()
            if ob.get('conform_base') is None:
                ob['conform_base'] = [v.co.z for v in ob.data.vertices]
            base = ob['conform_base']
            vs = ob.data.vertices
            for i0 in range(0, len(vs) - n + 1, n):
                cx = sum(vs[i].co.x for i in range(i0, i0 + n)) / n
                cy = sum(vs[i].co.y for i in range(i0, i0 + n)) / n
                w = Mw @ Vector((cx, cy, 0.0))
                dz = ground(w.x, w.y) - z0
                for i in range(i0, i0 + n):
                    co = vs[i].co.copy(); co.z = base[i]
                    wv = Mw @ co
                    vs[i].co = Mi @ Vector((wv.x, wv.y, wv.z + dz))
            ob.data.update()
            continue
        if ob.type != 'MESH' or not ob.get('conform'):
            continue
        Mw = ob.matrix_world
        Mi = Mw.inverted()
        if ob.get('conform_base') is None:
            ob['conform_base'] = [v.co.z for v in ob.data.vertices]
        base = ob['conform_base']
        for v, bz in zip(ob.data.vertices, base):
            co = v.co.copy(); co.z = bz
            w = Mw @ co
            dz = ground(w.x, w.y) - z0
            v.co = Mi @ Vector((w.x, w.y, w.z + dz))
        ob.data.update()


def clear_instances(point_objs, forts_list, margin=1.5, keep_low=True):
    """Remove scattered instance points (world_props vegetation, pebbles, ...) that fall inside the forts' footprints
    (+ margin): no gorse growing through a gun pit.  In the cleared fields of fire (f.clearings) only the tall
    scrub goes (world_props plant protos >= 5: bracken, gorse, bramble...) when keep_low; the grass stays.
    point_objs: objects whose mesh vertices are instance points."""
    import numpy as np
    shapes = []
    for f in forts_list:
        Mw = f.root.matrix_world
        for fp in list(f.footprint) + [('path_tall',) + tuple(c[1:]) for c in getattr(f, 'clearings', [])]:
            if fp[0] in ('path', 'path_tall'):
                _, cl, hw = fp
                P = [Mw @ Vector((a[0], a[1], 0)) for a in cl]
                shapes.append((fp[0], [(p.x, p.y) for p in P], hw + margin))
            else:
                poly, _d = fp
                P = [Mw @ Vector((a[0], a[1], 0)) for a in poly]
                xs = [p.x for p in P]; ys = [p.y for p in P]
                cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
                r = max(math.hypot(p.x - cx, p.y - cy) for p in P) + margin
                shapes.append(('circle', (cx, cy), r))
    n_rm = 0
    for ob in point_objs:
        if ob.get('fort_dress'):
            continue                          # the forts' own turf dressing grows on their banks by design
        me = ob.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        W = np.array(ob.matrix_world)
        wx = co[:, 0] * W[0, 0] + co[:, 1] * W[0, 1] + co[:, 2] * W[0, 2] + W[0, 3]
        wy = co[:, 0] * W[1, 0] + co[:, 1] * W[1, 1] + co[:, 2] * W[1, 2] + W[1, 3]
        kill = np.zeros(len(co), dtype=bool)
        tall = np.ones(len(co), dtype=bool)
        if keep_low and 'proto' in me.attributes:
            pr = np.empty(len(co), dtype=np.int32)
            me.attributes['proto'].data.foreach_get('value', pr)
            tall = pr >= 5
        for sh in shapes:
            if sh[0] == 'circle':
                (cx, cy), r = sh[1], sh[2]
                kill |= (wx - cx) ** 2 + (wy - cy) ** 2 < r * r
            else:
                pts, r = sh[1], sh[2]
                sel = tall if sh[0] == 'path_tall' else True
                for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                    dx, dy = bx - ax, by - ay
                    L2 = max(dx * dx + dy * dy, 1e-9)
                    t = np.clip(((wx - ax) * dx + (wy - ay) * dy) / L2, 0, 1)
                    kill |= ((wx - (ax + t * dx)) ** 2 + (wy - (ay + t * dy)) ** 2 < r * r) & sel
        if kill.any():
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(kill)[0]], context='VERTS')
            bm.to_mesh(me)
            bm.free()
            n_rm += int(kill.sum())
    return n_rm


def cut_ground(terrain, forts_list, margin=0.3):
    """Delete terrain faces under the forts' footprints (casemate rooms, Tobruk chambers, trench centrelines) with a
    Geometry Nodes modifier on the terrain, so the sunk parts show.  The forts' own earth meshes overlap the jagged
    edge of the hole."""
    import nb
    pts_mesh = hs.MB()
    for f in forts_list:
        Mw = f.root.matrix_world
        for fp in f.footprint:
            if fp[0] == 'path':
                _, cl, hw = fp
                for (a, b) in zip(cl, cl[1:]):
                    pa = Mw @ Vector((a[0], a[1], 0)); pb = Mw @ Vector((b[0], b[1], 0))
                    d = (pb - pa)
                    n = max(1, int(d.length / 0.4))
                    for k in range(n + 1):
                        p = pa.lerp(pb, k / n)
                        pts_mesh.add([(p.x, p.y, 0.0)], [], 'p')
                        pts_mesh.v[-1] = (p.x, p.y, -(hw + margin))      # radius encoded in z (negative)
            else:
                poly, _d = fp
                xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
                cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
                r = max(math.hypot(p[0] - cx, p[1] - cy) for p in poly)
                step = 0.5
                gx0, gx1, gy0, gy1 = min(xs), max(xs), min(ys), max(ys)
                yy = gy0
                while yy <= gy1 + 1e-6:
                    xx = gx0
                    while xx <= gx1 + 1e-6:
                        p = Mw @ Vector((xx, yy, 0))
                        pts_mesh.v.append((p.x, p.y, -(step * 0.75 + margin * 0.5)))
                        xx += step
                    yy += step
    me = bpy.data.meshes.new('fort_holes')
    me.from_pydata(pts_mesh.v, [], [])
    holes = bpy.data.objects.get('fort_holes') or bpy.data.objects.new('fort_holes', me)
    holes.data = me
    fc = bpy.data.collections.get('forts') or bpy.data.collections.new('forts')
    if fc.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(fc)
    if holes.name not in fc.objects:
        for uc in list(holes.users_collection):
            uc.objects.unlink(holes)
        fc.objects.link(holes)
    holes.hide_render = True
    holes.hide_viewport = True
    ng = bpy.data.node_groups.get('FortHoles')
    if ng is None:
        ng, g, gin, gout = nb.gn_group('FortHoles')
        oi = g.node('GeometryNodeObjectInfo', transform_space='RELATIVE')
        oi.inputs['Object'].default_value = holes
        # nearest hole point in 2-D: proximity to the points projected to z = 0 (radius stored in their z)
        flat = g.node('GeometryNodeSetPosition')
        g.link(oi.outputs['Geometry'], flat.inputs['Geometry'])
        px, py, _ = g.sepxyz(g.node('GeometryNodeInputPosition').outputs[0])
        g.link(g.combxyz(px, py, 0.0), flat.inputs['Position'])
        pos = g.node('GeometryNodeInputPosition').outputs[0]
        qx, qy, _ = g.sepxyz(pos)
        q2 = g.combxyz(qx, qy, 0.0)
        idx = g.node('GeometryNodeSampleNearest', domain='POINT')
        g.link(flat.outputs[0], idx.inputs['Geometry'])
        g.link(q2, idx.inputs['Sample Position'])
        sp = g.node('GeometryNodeSampleIndex', data_type='FLOAT_VECTOR', domain='POINT')
        g.link(oi.outputs['Geometry'], sp.inputs['Geometry'])
        g.link(g.node('GeometryNodeInputPosition').outputs[0], sp.inputs['Value'])
        g.link(idx.outputs[0], sp.inputs['Index'])
        hx, hy, hz = g.sepxyz(sp.outputs[0])
        dist = g.vmath('LENGTH', g.vmath('SUBTRACT', q2, g.combxyz(hx, hy, 0.0)))
        inside = g.math('LESS_THAN', dist, g.mul(hz, -1.0))
        dele = g.node('GeometryNodeDeleteGeometry', domain='FACE')
        g.link(gin.outputs[0], dele.inputs['Geometry'])
        g.link(inside, dele.inputs['Selection'])
        g.link(dele.outputs[0], gout.inputs[0])
    m = terrain.modifiers.get('FortHoles') or terrain.modifiers.new('FortHoles', 'NODES')
    m.node_group = ng
    return m
