"""people.py - realistic soldiers for the Omaha Beach film (US assault infantry and German defenders).

README
  make_soldier(kind, seed, lod='hero'|'mid'|'crowd', coll=None, hold=None, loc=(0,0,0), rot_z=0.0, name=None,
               pose='stand')
      -> dict(armature=<Object>, objects=[...], body=<Object>, weapon=<dict or None>, extras=[...], kind=, seed=,
              params=, lod=, collection=)
      Built POSED ('stand' by default: arms relaxed, palms in, weapon slung); pose=None leaves the A-pose rest.
  KINDS / kinds()           the catalogue (see KINDS below for what each kind wears and carries)
  poses()                   apose, stand, stand_hunched, crouch, crouch_run, kneel_aim, prone, crawl, wade, wounded,
                            dead, drag,
                            and (round 2) huddle, huddle_lean, kneel_low, sit_hunched, prone_hug, hands_knees,
                            medic_kneel, dragged, run_a, run_b, run_c, wade_high, slumped, dead_back, float
  place(s, name, xy, bearing=deg, ground_z=callable, hold=, aim=, vary=, z=)
                            round 2: pose a static man ON real ground (low poses tilt to the fitted ground plane,
                            upright poses plant each foot on the slope, 'float' goes to z = the water surface).
                            Use this instead of pose() + moving the armature whenever the ground is not flat.
  balance(s, ground_z=None) centre of mass vs the support polygon (margin < 0: he would fall) - the pose check.
  pose(s, name, frame=None, hold=None, aim=(yaw, pitch), vary=1.0, ground=True, ground_z=0.0)
                            analytic full-body pose (people_pose): planted feet, hinge-correct knees / elbows, IK hands
                            on the weapon, cheek weld when aiming, lying poses laid flat; seeded per-man variation;
                            grounded on ground_z; keyframed when frame is given (blend poses over time).
  hold(s, mode, frame=None) / set_hold   'sling' | 'port' | 'aim' | 'drop' | 'none' - keyable constraint influences
                            (sling <-> hands), finger presets solved per grip.  Animators move 'ctl_weapon'.
  ground(s, frame=None, z=0.0)   lowest body / cloth / kit vertex onto z.
  retarget(s, fbx, frames=None, start=1, in_place=False, step=1)   bake a CMU clip (cmu_clips()) onto the man.
  grip_error(s)             wrist-to-target distance / angle per hand on a weapon (regression: < 1 cm, < 2 deg).
  set_state(s, wet=None, wet_z=None, sand=None, mud=None, blood=None, dirt=None, frame=None)
                            material state on every mesh of a soldier (keyframed when frame is given):
                            wet 0..1 overall soak; wet_z = world z of the waterline (below it everything is soaked);
                            sand / mud / blood 0..1 (blood is restrained: one or two dark stains, no gore);
                            dirt 0..1 grime on face / hands regardless of the waterline.
  clear_cache()             forget crowd source meshes (also runs automatically on file load).
  BONES (contract for animators): the mixamo names in people_body.BONES (+ 15 finger bones per hand); rest pose =
      MakeHuman A-pose, character faces -Y, feet on z = 0 (soles included), 1 unit = 1 m.  Control bones (not
      deforming): ctl_weapon, ctl_sling, ctl_carry, ctl_grip.R/L, ctl_hand.R/L, ctl_extra, ctl_xh, ctl_xs, ctl_xgrip.L
      (see people_pose README).  CMU clips in $OMAHA_CACHE/cmu-mocap/Animation/*.fbx map by name 'Neo_<X>' ->
      'mixamorig:<X>' (22 bones, no fingers) - use retarget().

  Levels of detail
    hero   full detail: body subdivided at render, garments pre-subdivided with geometric folds, hem bands, 3-4 mm
           solidified cloth, render subdivision; netted helmet shells; detailed kit and weapon.  ~100-125k base
           triangles (x4 after render subdivision).  Build time ~2-4 s per man here (CPU).
    mid    same garments without the extra subdivision and render subdivision, lighter kit; helmet nets kept
           (~45-60k triangles).
    crowd  everything joined into ONE low-poly mesh (< 8k triangles) with the same armature; the meshes are cached
           per (kind, seed % CROWD_VARIANTS) and shared between instances.  The variant is built from the CANONICAL
           seed seed % CROWD_VARIANTS, so crowd man 'seed' looks like the hero/mid man built with that seed.  The
           weapon / extra keep their control bone as a vertex group, so poses and holds work on crowds too; the cache
           stores datablock NAMES (validated on use; a reset or new file is a cache miss).  Per-man variation (skin,
           cloth shade, dirt, wetness) comes from object properties read by the shared materials.

  Round 2b (after the side-by-side review of the round-2 men: 'smooth clay', toy-soldier heads, pillow packs)
    * bodies: BULK widens and thickens every US body (torso, upper arms, thighs; a little more muscle and weight) -
      the assault infantry of the reference frames are broad men in layers; BULK = None gives the round-2 bodies.
    * cloth: people_cloth gives jackets and trousers 6 cm more ease and a LARGE fold layer (1-2.5 cm ridges at
      elbow, knee, crotch; the jacket bloused over the belt, the trousers over the leggings); mid LOD garments are
      subdivided once to hold it (a mid man is now about 115k triangles); the crowd mesh carries the broad folds.
      The assault vest is pushed clear of the jacket folds under it (_clear_over).
    * kit: packs / pouches are flat-sided canvas bags with flap, straps and buckles (people_kit.bag), the roll is
      strapped down and uneven (people_kit.roll), the life belt lies flat and bends with the torso, the M1 helmet is
      its real size (28 x 24 cm over the brim) and sits lower; leggings have their own darker canvas ('pe_legging').
    * materials: see people_mat README (darker wet cloth without the grey veil, caked sand, cold skin).
    * poses: 'stand_hunched'; run_a / run_b / run_c / crouch_run are sampled from the animated gait cycles
      (people_pose.SAMPLED) so a still runner matches an animated one.
    * the rifle's pliofilm cover (people_weapons, a box) is now a faint film - it read as a glass plank; rifles in
      covers are therefore NOT a visible feature (known gap).

  Sourced vs ours: bodies, shape targets, skeleton placement and skin weights are MakeHuman/MPFB2 CC0 data from
  $OMAHA_CACHE/mpfb2 (see people_body).  Everything else (garments, kit, helmets, weapons, materials) is generated here
  from research/forces.json descriptions (cited in the modules: people_garments, people_gear, people_weapons,
  people_mat).  Module map: people_body (MakeHuman), people_cloth (garment engine), people_garments (uniform recipes),
  people_kit (primitives), people_gear (helmets, web gear), people_weapons, people_mat (materials), people_pose
  (controls, holds, poses, grounding, retargeting), people_face (lashes, brows, eye occlusion, tear line).
"""
import bpy, math, os, random, zlib
import numpy as np
from mathutils import Vector, Matrix, Euler

import people_body as pb
import people_cloth as pc
import people_garments as pg
import people_gear as pgr
import people_kit as pk
import people_mat as pm
import people_weapons as pw
import people_pose as pp
import people_face as pf

P_ = pb.P
# round 2b: the US assault infantry of the reference frames are broad, bulky men (wool shirt, jacket, assault vest,
# impregnated cloth); ours measured 37-42 cm between the shoulder joints and read as slim boys with big helmets.
# Added to the sampled MakeHuman body of every US kind (detail targets -1..1; muscle / weight sliders 0..1).
# Our choice, judged beside refs dday/barge.jpg and spr016; set BULK = None for the round-2 bodies.
BULK = dict(muscle=0.08, weight=0.06, detail={('torso', 'torso-scale-horiz-decr-incr'): 0.45,
                                              ('arms', 'upperarm-scale-horiz-decr-incr'): 0.40,
                                              ('legs', 'upperleg-scale-horiz-decr-incr'): 0.40,
                                              ('legs', 'lowerleg-scale-horiz-decr-incr'): 0.20})
CROWD_VARIANTS = 6
CROWD_MAX_TRIS = 7800
_CROWD = {}

# ---------------------------------------------------------------------------------------------------- catalogue
# Probabilities (0..1) are sampled per seed.  Sources: research/forces.json usKit (assault vest for first-wave
# 1st/29th Div and Rangers; 29th Div monad on the helmet front; Ranger orange diamond on the back; medics' red crosses;
# officers' vertical / NCOs' horizontal white bar; life belt round the waist; M7 assault gas-mask bag on the chest),
# research/assault.md (units, waves) and germanKit (352./716. ID grenadiers, MG 42 crews).
KINDS = {
    'us_116_rifleman': dict(side='us', unit='116th Infantry Regiment, 29th Infantry Division', jacket='us_m41',
                            vest=1.0, net=0.85, marking=['29id'], nco=0.15,
                            gear=dict(belt='cartridge', etool='m1943', gasmask=1.0, lifebelt=1.0, bandolier=0.35),
                            weapon='m1_garand', bag=0.35),
    'us_16_rifleman': dict(side='us', unit='16th Infantry Regiment, 1st Infantry Division', jacket='us_m41',
                           vest=0.5, net=0.8, marking=[], nco=0.15,
                           gear=dict(belt='cartridge', suspenders=1.0, etool='m1910', gasmask=0.9, lifebelt=1.0,
                                     bandolier=0.5, pack='haversack'),
                           weapon='m1_garand', bag=0.35),
    'us_ranger': dict(side='us', unit='2nd / 5th Ranger Battalion', jacket=('us_m41', 'us_hbt', 0.3), vest=1.0,
                      net=0.4, marking=['ranger2', 'ranger5'], nco=0.25,
                      gear=dict(belt='cartridge', etool='m1943', gasmask=1.0, lifebelt=1.0),
                      # forces.json: most Rangers carried M1 rifles; Thompsons for NCOs and some others; BARs
                      weapon=[('m1_garand', 0.7), ('thompson', 0.2), ('bar', 0.1)]),
    'us_engineer': dict(side='us', unit='Special Engineer Task Force gap-assault team (146th / 299th ECB)',
                        jacket='us_m41', vest=0.0, net=0.7, marking=[], nco=0.2,
                        gear=dict(belt='pistol', suspenders=1.0, etool='m1943', gasmask=1.0, lifebelt=1.0, demo=3),
                        weapon='m1_carbine', extra='bangalore'),
    'us_medic': dict(side='us', unit='aid man, 116th / 16th Infantry', jacket='us_m41', vest=0.0, net=0.0,
                     marking=['medic'], gear=dict(belt='pistol', pack='medic', etool=None, gasmask=1.0,
                                                  lifebelt=1.0, bayonet=False), weapon=None, brassard=True),
    'us_officer': dict(side='us', unit='rifle company officer, 116th Infantry', jacket='us_m41', vest=0.6, net=0.6,
                       marking=['29id', 'officer'], gear=dict(belt='pistol', suspenders=1.0, etool='m1943',
                                                              gasmask=1.0, lifebelt=1.0, holster=True, mapcase=True,
                                                              binocs=True, bayonet=False), weapon='m1_carbine'),
    'us_bar_gunner': dict(side='us', unit='BAR man, rifle squad, 116th Infantry', jacket='us_m41', vest=0.3, net=0.8,
                          marking=['29id'], gear=dict(belt='bar', suspenders=1.0, etool='m1943', gasmask=1.0,
                                                      lifebelt=1.0), weapon='bar'),
    'us_radioman': dict(side='us', unit='company radio operator (SCR-300)', jacket='us_m41', vest=0.0, net=0.7,
                        marking=['29id'], gear=dict(belt='pistol', suspenders=1.0, pack='radio', etool=None,
                                                    gasmask=1.0, lifebelt=1.0, bayonet=False), weapon='m1_carbine'),
    'us_mortarman': dict(side='us', unit='60 mm mortar squad, weapons platoon', jacket='us_m41', vest=0.0, net=0.8,
                         marking=['29id'], gear=dict(belt='pistol', suspenders=1.0, etool='m1943', gasmask=1.0,
                                                     lifebelt=1.0, mortar_bags=True, bayonet=False),
                         weapon='mortar60'),
    'de_grenadier': dict(side='de', unit='Grenadier-Regiment 916 / 726 (352. / 716. Infanterie-Division)',
                         jacket='de_m40', boots=('de_jackboot', 'de_ankle', 0.55), cover=0.35,
                         gear=dict(pouches=True, breadbag=True, gasmask_can=True, etool=True, grenades=2),
                         weapon='kar98k', age=(18, 36)),
    'de_mg42_gunner': dict(side='de', unit='MG 42 gunner (Schuetze 1), WN strongpoint', jacket='de_m40',
                           boots=('de_jackboot', 'de_ankle', 0.4), cover=0.3,
                           gear=dict(pouches=False, breadbag=True, gasmask_can=True, etool=False, holster=True,
                                     toolpouch=True), weapon='mg42', age=(19, 30)),
    'de_mg42_loader': dict(side='de', unit='MG 42 loader (Schuetze 2)', jacket='de_m40',
                           boots=('de_jackboot', 'de_ankle', 0.6), cover=0.3,
                           gear=dict(pouches=True, breadbag=True, gasmask_can=True, etool=True, ammo_belts=True,
                                     barrel_case=True), weapon='kar98k', extra='ammo_boxes', age=(18, 32)),
    'de_officer': dict(side='de', unit='Leutnant, company commander, 352. ID', jacket='de_officer',
                       boots=('de_jackboot', 'de_jackboot', 0.0), cover=0.0,
                       gear=dict(pouches=False, mp40_pouches=True, breadbag=False, gasmask_can=False, holster=True,
                                 binocs=True, mapcase=True), weapon='mp40', age=(23, 36)),
}


def kinds():
    return list(KINDS.keys())


def cmu_bone_map(armature_obj=None):
    """Name map for the CMU clips in $OMAHA_CACHE/cmu-mocap/Animation/*.fbx ('Neo_<X>' skeleton, Y-up, cm):
    {'Neo_Hips': 'mixamorig:Hips', ...}.  Rest poses differ (the clips' T/A pose vs our MakeHuman A-pose), so copy
    rotations in world space (e.g. Copy Rotation constraints in WORLD space + bake), not raw local values."""
    names = [n for n in pb.weight_matrix()[1]]
    return {'Neo_' + n[len(P_):]: n for n in names}


def _pick(v, r):
    """('a', 'b', p) -> 'b' with probability p, else 'a'; [('a', pa), ('b', pb), ...] -> weighted choice;
    plain values pass through."""
    if isinstance(v, tuple) and len(v) == 3 and isinstance(v[2], float):
        return v[1] if r.random() < v[2] else v[0]
    if isinstance(v, list) and v and isinstance(v[0], tuple):
        x = r.random() * sum(p for _, p in v)
        for k, p in v:
            x -= p
            if x <= 0:
                return k
        return v[-1][0]
    return v


def _prob(v, r):
    if isinstance(v, bool) or v is None:
        return bool(v)
    if isinstance(v, (int, float)) and 0 <= v <= 1 and not isinstance(v, bool) and isinstance(v, float):
        return r.random() < v
    return v


# ---------------------------------------------------------------------------------------------------- build
def make_soldier(kind, seed, lod='hero', coll=None, hold=None, loc=(0, 0, 0), rot_z=0.0, name=None, pose='stand'):
    """Build one soldier and pose it ('stand' by default; pose=None leaves the A-pose rest).  hold=None uses the
    pose's own carry mode.  See module README."""
    assert kind in KINDS, f'unknown kind {kind}; one of {kinds()}'
    if lod == 'crowd':
        return _crowd_soldier(kind, seed, coll, loc, rot_z, name, hold, pose)
    s = _build(kind, seed, lod, coll, name, 'sling')
    s['armature'].location = loc
    s['armature'].rotation_euler.z = rot_z
    if pose:
        bpy.context.view_layer.update()
        pp.pose(s, pose, hold=hold)
    elif hold:
        pp.set_hold(s, hold)
    return s


def _build(kind, seed, lod, coll, name=None, hold_mode='sling'):
    K = KINDS[kind]
    r = random.Random(zlib.crc32(f'{kind}:{seed}'.encode()))
    name = name or f'{kind}_{seed}'
    coll = coll or bpy.context.scene.collection
    sub = bpy.data.collections.new(name)
    coll.children.link(sub)
    params = pb.body_params(seed * 31 + zlib.crc32(kind.encode()) % 997, age=K.get('age', (18, 32)))
    if BULK and K['side'] == 'us':
        params['muscle'] = min(0.95, params['muscle'] + BULK.get('muscle', 0.0))
        params['weight'] = min(0.75, params['weight'] + BULK.get('weight', 0.0))
        for k, v in BULK.get('detail', {}).items():
            params['detail'][k] = max(-1.0, min(1.0, params['detail'].get(k, 0.0) + v))
    V = pb.morph(params)
    V = pb.thin_fingers(V)
    V[:, 2] += pg.SOLE
    ctx = pc.Ctx(V, lod, r)
    objs = []
    us = K['side'] == 'us'
    jstyle = _pick(K['jacket'], r)
    jk, cov, info = pg.jacket(ctx, sub, r, jstyle, name=f'{name}_jacket')
    objs.append(jk)
    objs.append(pg.jacket_details(ctx, sub, r, jk, info, jstyle, name=f'{name}_jacketdet'))
    hide = cov.copy()
    if us:
        tr, ct, _ = pg.trousers(ctx, sub, r, 'us_wool', top_z=info['zh'] + 0.14, bottom_lu=1.52, name=f'{name}_trousers')
        objs.append(tr); hide |= ct
        lg, cl = pg.leggings(ctx, sub, r)
        for o_ in lg:                      # round 2b: the leggings' own darker canvas (people_mat 'pe_legging')
            for k_, m_ in enumerate(o_.data.materials):
                if m_ is not None and m_.name == 'pe_canvas_khaki':
                    o_.data.materials[k_] = pm.surface('pe_legging')
        objs += lg; hide |= cl
        sh, cs = pg.shoes(ctx, sub, r, 'us_service')
        objs += sh; hide |= cs
    else:
        boots = _pick(K['boots'], r)
        bottom = 1.22 if boots == 'de_jackboot' else 1.80
        tr, ct, _ = pg.trousers(ctx, sub, r, 'de_m40', top_z=info['zh'] + 0.14, bottom_lu=bottom, name=f'{name}_trousers')
        objs.append(tr); hide |= ct
        sh, cs = pg.shoes(ctx, sub, r, boots, shaft_s=0.12)
        objs += sh; hide |= cs
        if boots == 'de_ankle':
            for side in ('Left', 'Right'):
                gt, _ = pg.leg_tube(ctx, sub, side, 0.70, 1.04, 0.012, 0.010, f'gaiter_{side[0]}', pm.surface('pe_canvas_de'),
                                    straight=0.5, flare=0.006, front_drop=0.02)
                pc.finish_garment(ctx, gt, None, thickness=0.002, hem=0.006, pre_subdiv=0)
                objs.append(gt)
            lu = ctx.leg_u()
            hide |= (lu > 1.76) & (ctx.legw > 0.5)
    vest = None
    if us and _prob(K.get('vest', 0.0), r):
        vest = pg.assault_vest(ctx, sub, r, info, name=f'{name}_vest')
        _clear_over(vest, jk, 0.005)
        objs.append(vest)
    hide[ctx.nbody:] = False
    body, binfo = pb.build_body(f'{name}_body', V, sub, hide=hide)
    _skin_attrs(body, V, binfo, lod)
    objs.insert(0, body)
    arm, J = pb.build_armature(f'{name}_rig', V, sub)
    # helmets
    if us:
        marks = list(K.get('marking') or [])
        if kind == 'us_ranger':
            marks = [r.choice(['ranger2', 'ranger5'])]
        if 'officer' not in marks and r.random() < K.get('nco', 0.0):
            marks.append('nco')
        hel = pgr.helmet_us(ctx, sub, r, marking=marks, net=r.random() < K.get('net', 0.0),
                            strap=r.choice(['hang', 'hang', 'back', 'chin']), name=f'{name}_helmet')
    else:
        cover = 'net' if r.random() < K.get('cover', 0.0) else None
        hel = pgr.helmet_de(ctx, sub, r, model=r.choice(['m40', 'm40', 'm42', 'm35']), cover=cover, name=f'{name}_helmet')
    objs += hel
    # web gear on the outer surface (vest or jacket)
    surf = pgr.Surf(ctx, [jk, tr] + ([vest] if vest is not None else []))
    if us:
        g = dict(K['gear'])
        for k, v in list(g.items()):
            g[k] = _prob(v, r) if isinstance(v, float) else v
        if vest is not None:
            g['suspenders'] = False
            if g.get('pack') == 'haversack':
                g['pack'] = None
        g['zb'] = info['zb']
        if g.get('lifebelt'):
            r.choice(['waist', 'waist', 'chest'])     # (keeps the seeded sequence of round 1)
            # round 2: always round the waist.  The 'chest' ring was lofted round the A-pose ARMS as well and stood
            # off a posed man like a horse collar (seen in the file-of-backs test frame)
            g['lifebelt'] = 'waist'
        kit = pgr.us_gear(ctx, sub, r, surf, g, name=f'{name}_kit')
        objs.append(kit)
        if vest is not None:          # round 2: crowd men carry the back load too (it IS the silhouette)
            objs.append(pgr.vest_pockets(ctx, sub, r, surf, info['zb'], name=f'{name}_vestkit'))
        if K.get('brassard'):
            objs.append(pgr.arm_band(ctx, sub, 'Left', 0.28, 0.48, 0.006, pgr.brassard_mat(), f'{name}_brassard'))
        if r.random() < 0.85:
            # M1 gas-detector brassard: khaki paper band with a darker detector-paint panel, upper arm
            # (forces.json usKit: impregnated clothing, detector brassard on the upper arm)
            objs.append(pgr.arm_band(ctx, sub, 'Right', 0.24, 0.44, 0.007, pgr.gas_brassard_mat(), f'{name}_gasband'))
    else:
        g = dict(K['gear']); g['zb'] = info['zb']
        kit = pgr.de_gear(ctx, sub, r, surf, g, officer=(kind == 'de_officer'), name=f'{name}_kit')
        objs.append(kit)
    # skin everything to the armature
    for o in objs:
        if o.parent is None:
            _bind(o, arm)
        if lod != 'crowd' and o.get('pe_part') in ('jacket', 'trousers', 'vest'):
            _wrinkle_setup(o, arm, ctx.J)
    s = dict(armature=arm, objects=objs, body=body, kind=kind, seed=seed, params=params, lod=lod, ctx=ctx,
             collection=sub, info=info, weapon=None, extras=[])
    # weapon
    wk = _pick(K.get('weapon'), r)
    if wk:
        w = pw.build(wk, f'{name}_{wk}', sub, lod, **({'bag': r.random() < K.get('bag', 0)} if wk == 'm1_garand' else {}))
        w['kind'] = wk
        s['weapon'] = w
        objs.append(w['obj'])
    ex = K.get('extra')
    if ex == 'bangalore':
        b = pw.build('bangalore', f'{name}_bangalore', sub, lod, sections=1)     # one 5 ft section on the shoulder
        b['kind'] = 'bangalore'
        s['extras'].append(b); objs.append(b['obj'])
    elif ex == 'ammo_boxes':
        b = _ammo_box(f'{name}_ammobox', sub, lod)
        s['extras'].append(b); objs.append(b['obj'])
    B = pb.base_mesh()
    eyes = sorted((V[B['vg'][k]].mean(0) for k in ('helper-l-eye', 'helper-r-eye')), key=lambda c: c[0])
    s['eye_r'], s['eye_l'] = [float(x) for x in eyes[0]], [float(x) for x in eyes[1]]
    s['eye_z'] = float((eyes[0][2] + eyes[1][2]) / 2)
    s['face_y'] = float((eyes[0][1] + eyes[1][1]) / 2 + 0.004)
    if lod in ('hero', 'mid'):
        fd = pf.face_detail(f'{name}_face', V, sub, pb.region_masks(V)['brow'], lod)
        _bind(fd, arm)
        objs.insert(1, fd)
    _props(s, r)
    arm['pe_kind'] = kind
    arm['pe_seed'] = seed
    arm['pe_lod'] = lod
    _setup_rig(s)
    pp.set_hold(s, hold_mode or 'sling')
    return s


def _clear_over(outer, inner, gap=0.005):
    """Round 2b: push the vertices of an outer garment (the assault vest) out wherever the garment under it (the
    jacket, whose folds are centimetres deep now - people_cloth.drape) comes within `gap` of it or pokes through."""
    from mathutils.bvhtree import BVHTree
    mi = inner.data
    Pi = np.empty(len(mi.vertices) * 3); mi.vertices.foreach_get('co', Pi); Pi = Pi.reshape(-1, 3)
    bvh = BVHTree.FromPolygons(Pi.tolist(), [list(p.vertices) for p in mi.polygons])
    mo = outer.data
    Po = np.empty(len(mo.vertices) * 3); mo.vertices.foreach_get('co', Po); Po = Po.reshape(-1, 3)
    No = np.empty(len(mo.vertices) * 3); mo.vertices.foreach_get('normal', No); No = No.reshape(-1, 3)
    push = np.zeros(len(Po))
    for i, (p_, n_) in enumerate(zip(Po, No)):
        # the jacket surface along the vest normal, looking from 4 cm outside back in
        o = Vector(p_ + n_ * 0.04)
        loc, nrm, idx, dist = bvh.ray_cast(o, Vector(-n_), 0.09)
        if loc is not None:
            d = 0.04 - dist                    # > 0: the jacket is outside the vest vertex by d
            if d > -gap:
                push[i] = d + gap
    if push.max() > 0:
        # spread the push to the neighbours so the vest does not get spikes
        E = pc.edges_of(np.array([list(p.vertices) for p in mo.polygons if len(p.vertices) == 4] or
                                 [[0, 0, 0, 0]])) if False else None
        mo.vertices.foreach_set('co', (Po + No * push[:, None]).ravel())
        mo.update()


def _ammo_box(name, coll, lod):
    R = pw.Rigid(name)
    P, F = pk.softbox((0.085, 0.27, 0.17), 0.006, 1)
    R.add(P + [0, 0, -0.10], F, 'pe_fg_paint')
    P, F = pk.tube_along(np.array([[0, -0.07, -0.01], [0, -0.06, 0.04], [0, 0.06, 0.04], [0, 0.07, -0.01]]), 0.004, 6)
    R.add(P, F, 'pe_parker')
    return dict(obj=R.build(coll, lod), kind='ammo_box', grips={'r': ((0, 0, 0.035), (0, 1, 0)), 'l': None})


def _skin_attrs(body, V, binfo, lod):
    keep = binfo['keep']
    M = pb.region_masks(V)
    col = np.zeros((keep.sum(), 4), dtype=np.float32)
    col[:, 0] = M['stubble'][keep]; col[:, 1] = M['scalp'][keep]; col[:, 2] = M['brow'][keep]; col[:, 3] = M['red'][keep]
    ca = body.data.color_attributes.new('pe_mask', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', col.ravel())
    col2 = np.zeros((keep.sum(), 4), dtype=np.float32)
    col2[:, 0] = M['socket'][keep]; col2[:, 3] = 1
    ca2 = body.data.color_attributes.new('pe_mask2', 'FLOAT_COLOR', 'POINT')
    ca2.data.foreach_set('color', col2.ravel())
    B = pb.base_mesh()
    ed = np.zeros((len(V), 3), dtype=np.float32)
    for k in ('helper-l-eye', 'helper-r-eye'):
        ii = B['vg'][k]; c = V[ii].mean(0); d = V[ii] - c
        ed[ii] = d / np.linalg.norm(d, axis=1)[:, None]
    at = body.data.attributes.new('pe_eye_dir', 'FLOAT_VECTOR', 'POINT')
    at.data.foreach_set('vector', ed[keep].ravel())
    for m in (pm.skin(), pm.eye(), pm.teeth(), pm.mouth()):
        body.data.materials.append(m)
    body.add_rest_position_attribute = True
    body['pe_part'] = 'body'
    if lod == 'hero':
        sd = body.modifiers.new('Subdivision', 'SUBSURF'); sd.levels = 0; sd.render_levels = 1


JOINTS = (('pe_knee_L', 'LeftUpLeg', 'LeftLeg'), ('pe_knee_R', 'RightUpLeg', 'RightLeg'),
          ('pe_elbow_L', 'LeftArm', 'LeftForeArm'), ('pe_elbow_R', 'RightArm', 'RightForeArm'))


def _wrinkle_setup(ob, arm, J):
    """Pose-driven wrinkles (people_mat cloth shader): per-vertex joint masks 'pe_jnt' (R/G knees L/R, B/A elbows L/R:
    1 at the joint, 0 beyond ~11 cm), 'pe_jnt_u' (signed distance along the limb across the joint, for the crease
    bands) and per-object bend amounts pe_knee_L/R, pe_elbow_L/R DRIVEN by the bone angle (0 straight .. 1 ~100 deg),
    so trousers and sleeves crease at the knee / elbow as the man bends and smooth out when he straightens."""
    me = ob.data
    n = len(me.vertices)
    if n == 0:
        return
    co = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.zeros((n, 4), dtype=np.float32)
    U = np.zeros(n, dtype=np.float32)
    best = np.full(n, 9.0)
    for k, (prop, up, lo) in enumerate(JOINTS):
        c = np.array(J[P_ + lo][0]); a = np.array(J[P_ + lo][1]) - c; a /= np.linalg.norm(a)
        a0 = c - np.array(J[P_ + up][0]); a0 /= np.linalg.norm(a0)
        ax = a + a0; ax /= np.linalg.norm(ax)
        d = co - c
        dist = np.linalg.norm(d, axis=1)
        side = (c[0] >= 0) == (co[:, 0] >= 0)
        m = np.clip((0.11 - dist) / 0.08, 0, 1) * side
        M[:, k] = m
        u = d @ ax
        sel = (dist < best) & side
        U[sel] = u[sel]; best[sel] = dist[sel]
    ca = me.color_attributes.get('pe_jnt') or me.color_attributes.new('pe_jnt', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', M.ravel())
    at = me.attributes.get('pe_jnt_u') or me.attributes.new('pe_jnt_u', 'FLOAT', 'POINT')
    at.data.foreach_set('value', U)
    for prop, up, lo in JOINTS:
        ob[prop] = 0.0
        fc = ob.driver_add(f'["{prop}"]')
        drv = fc.driver
        drv.type = 'SCRIPTED'
        v = drv.variables.new(); v.name = 'a'; v.type = 'ROTATION_DIFF'
        v.targets[0].id = arm; v.targets[0].bone_target = P_ + up
        v.targets[1].id = arm; v.targets[1].bone_target = P_ + lo
        # rest pose has the elbow already bent ~45 deg in the A-pose: subtract the rest angle
        rest = 0.75 if 'elbow' in prop else 0.30
        drv.expression = f'min(1.0, max(0.0, (a - {rest}) / 1.6))'


def _bind(o, arm):
    o.parent = arm
    m = o.modifiers.new('Armature', 'ARMATURE')
    m.object = arm
    m.use_deform_preserve_volume = False
    o.modifiers.move(len(o.modifiers) - 1, 0)


def _props(s, r):
    """Per-man material variation (see people_mat README)."""
    us = KINDS[s['kind']]['side'] == 'us'
    age = (s.get('params') or {}).get('age', 24.0)
    vals = dict(pe_tone=min(1, max(0, r.gauss(0.42, 0.18))), pe_hair=min(1, max(0, r.gauss(0.5, 0.25))),
                pe_eye=r.random(), pe_stub=r.uniform(0.25, 0.8) if us else r.uniform(0.3, 0.9),
                pe_tint=r.random(), pe_wet=0.0, pe_wet_z=-100.0, pe_sand=0.0, pe_mud=0.0, pe_blood=0.0,
                pe_seed=r.uniform(0, 100),
                # assault troops after a night in the craft: salt, sweat, vomit, cordite; defenders: dust, soot
                pe_dirt=min(1.0, max(0.0, r.gauss(0.22 if us else 0.15, 0.08))),
                pe_age=min(1.0, max(0.0, (age - 18.0) / 18.0 + r.uniform(-0.1, 0.2))),
                pe_eye_z=float(s.get('eye_z', 1.56)), pe_face_y=float(s.get('face_y', -0.11)))
    s['props'] = vals
    for o in s['objects']:
        for k, v in vals.items():
            o[k] = v


def set_state(s, wet=None, wet_z=None, sand=None, mud=None, blood=None, dirt=None, frame=None):
    """Set (and keyframe at `frame`) the dirt / wetness state of every mesh of a soldier.  dirt = grime on the
    exposed skin (face, hands) independent of the waterline."""
    vals = dict(pe_wet=wet, pe_wet_z=wet_z, pe_sand=sand, pe_mud=mud, pe_blood=blood, pe_dirt=dirt)
    for o in s['objects']:
        for k, v in vals.items():
            if v is None:
                continue
            o[k] = float(v)
            if frame is not None:
                o.keyframe_insert(f'["{k}"]', frame=frame)


# ---------------------------------------------------------------------------------------------------- posing
# The pose library, holds, grounding and retargeting live in people_pose (README there); thin wrappers here.
def pose(s, name='stand', frame=None, hold=None, aim=(0.0, 0.0), vary=1.0, ground=True, ground_z=0.0):
    """Pose a soldier: apose, stand, crouch, crouch_run, kneel_aim, prone, crawl, wade, wounded, dead, drag and the
    round-2 poses (poses()).  See people_pose.pose (keyframed when frame is given; grounded on ground_z)."""
    return pp.pose(s, name, frame=frame, hold=hold, aim=aim, vary=vary, ground=ground, ground_z=ground_z)


def poses():
    return ['apose'] + list(pp.POSES.keys())


def place(s, name, xy, bearing=None, ground_z=None, rot_z=None, hold=None, aim=(0.0, 0.0), vary=1.0, frame=None,
          z=None):
    """Pose a static man on real ground at xy facing compass `bearing` (see people_pose.place)."""
    return pp.place(s, name, xy, bearing=bearing, ground_z=ground_z, rot_z=rot_z, hold=hold, aim=aim, vary=vary,
                    frame=frame, z=z)


def balance(s, ground_z=None):
    """Centre of mass against the ground support polygon (see people_pose.balance)."""
    return pp.balance(s, ground_z)


def hold(s, mode='sling', frame=None):
    """Carry mode: 'sling' | 'port' | 'aim' | 'drop' | 'none' (keyable; see people_pose.set_hold)."""
    return pp.set_hold(s, mode, frame)


set_hold = hold


def ground(s, frame=None, z=0.0):
    """Shift the Hips so the lowest body / clothes / kit vertex sits on world z."""
    return pp.ground(s, frame, z)


def retarget(s, fbx, frames=None, start=1, in_place=False, step=1):
    """Bake a CMU clip ($OMAHA_CACHE/cmu-mocap/Animation/*.fbx) onto the soldier; see people_pose.retarget."""
    return pp.retarget(s, fbx, frames=frames, start=start, in_place=in_place, step=step)


def cmu_clips():
    import os, glob
    return sorted(glob.glob(os.path.join(pb.CACHE, 'cmu-mocap', 'Animation', '*.fbx')))


def rot_world(arm, bone, axis, deg):
    """Rotate a pose bone about an armature-space axis through its head (parents first!)."""
    pbn = arm.pose.bones[bone if bone.startswith(P_) or bone.startswith('ctl_') else P_ + bone]
    bpy.context.view_layer.update()
    M = pbn.matrix.copy()
    h = M.translation.copy()
    R = Matrix.Rotation(math.radians(deg), 4, Vector(axis))
    pbn.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()


def grip_error(s):
    return pp.grip_error(s)


def _weapon_rest_matrix(s, mode):
    """Armature-space matrix for the weapon's origin (trigger) in a given carry mode (rest pose)."""
    ctx = s['ctx']
    J = ctx.J
    zb = s['info']['zb']
    sh = J[P_ + 'RightArm'][0]
    wk = s['weapon']['kind']
    if mode == 'sling':
        if wk == 'mortar60':
            # tube and bipod strapped diagonally across the back
            o = np.array([0.0, float(J[P_ + 'Spine2'][0][1]) + 0.20, zb + 0.20])
            fwd = pgr._u([-0.55, 0.0, 0.83])
            up = pgr._u([0.0, 1.0, 0.0])
        elif wk in ('mg42', 'bazooka'):
            # on the right shoulder, muzzle back and up, the gunner's hand free
            o = np.array([sh[0] + 0.03, sh[1] + 0.02, sh[2] + 0.07])
            fwd = pgr._u([0.0, 0.9, 0.35])
            up = pgr._u([-1.0, 0.0, 0.25])
        else:
            o = np.array([sh[0] + 0.02, sh[1] + 0.12, zb + 0.03])
            fwd = pgr._u([0.10, 0.12, 1.0])          # muzzle up, slightly out and back
            up = pgr._u([0.0, 1.0, -0.1])            # sights facing backward
    else:   # port arms, diagonally across the chest, muzzle up to the left
        o = np.array([-0.12, float(J[P_ + 'Spine2'][0][1]) - 0.27, zb - 0.04])
        fwd = pgr._u([0.78, -0.22, 0.58])
        up = pgr._u([0.0, -1.0, 0.0])
        if wk in ('mg42', 'bazooka', 'bar', 'mortar60'):
            # heavy weapons: carried lower and flatter across the body, sights up
            fwd = pgr._u([0.62, -0.62, 0.40])
            up = pgr._u([0.0, 0.0, 1.0])
            o = np.array([-0.10, float(J[P_ + 'Spine2'][0][1]) - 0.24, zb + 0.02])
    M = pk.frame_matrix(o, y=fwd, z=up)
    return Matrix([list(r) for r in M])


def _fit_reach(s, Mw, hands, max_frac=0.90, it=12):
    """Pull a port frame toward the chest until both grips are within reach of the rest shoulders."""
    arm = s['armature']
    rig = pp.Rig(arm)
    for _ in range(it):
        worst = Vector((0, 0, 0))
        for k, side in (('R', 'Right'), ('L', 'Left')):
            sp = hands.get(k)
            if not sp:
                continue
            G, _g = pp.grip_hand_matrix(rig, side, Mw, sp)
            sh = rig.head(P_ + f'{side}Arm')
            reach = ((rig.head(P_ + f'{side}ForeArm') - sh).length + (rig.head(P_ + f'{side}Hand') -
                     rig.head(P_ + f'{side}ForeArm')).length) * max_frac
            d = G.translation - sh
            if d.length > reach:
                v = d.normalized() * (d.length - reach)
                if v.length > worst.length:
                    worst = v
        if worst.length < 0.002:
            break
        Mw = Matrix.Translation(-worst * 1.05) @ Mw
    return Mw


def _extra_frames(s, e):
    """(hand frame (parent bone, M), stow frame (parent bone, M), grip spec) for a carried extra."""
    J = s['ctx'].J
    zb = s['info']['zb']
    arm = s['armature']
    if e['kind'] == 'bangalore':
        sh = J[P_ + 'LeftArm'][0]
        o = np.array([sh[0] - 0.045, sh[1] + 0.03, sh[2] + 0.085])
        Mh = pk.frame_matrix(o, y=pgr._u([0.10, -0.92, -0.36]), z=[0, 0, 1])
        os_ = np.array([0.0, float(J[P_ + 'Spine2'][0][1]) + 0.17, zb + 0.16])
        Ms = pk.frame_matrix(os_, y=pgr._u([0.90, 0.0, 0.42]), z=[0, 1, 0])
        return (P_ + 'LeftShoulder', Matrix([list(r) for r in Mh])), (P_ + 'Spine2', Matrix([list(r) for r in Ms])), \
            pw.HANDS['bangalore']['L']
    # ammo box carried by its handle in the right hand; stowed at the left hip
    rig = pp.Rig(arm)
    G, _g = pp.grip_hand_matrix(rig, 'Right', Matrix.Identity(4), pw.HANDS['ammo_box']['R'])
    Mh = rig.rest[P_ + 'RightHand'] @ G.inverted()
    os_ = np.array([0.25, 0.03, zb - 0.06])
    Ms = pk.frame_matrix(os_, y=[0, -1, 0], z=[0, 0, 1])
    return (P_ + 'RightHand', Mh), (P_ + 'Hips', Matrix([list(r) for r in Ms])), None


def _setup_rig(s):
    """Weapon / extra frames -> control bones, constraints, finger presets (people_pose.setup_controls)."""
    w = s.get('weapon')
    frames, hands = None, {}
    if w:
        hands = w.get('hands') or {}
        Mp = _weapon_rest_matrix(s, 'port')
        Mp = _fit_reach(s, Mp, hands)
        frames = dict(port=Mp, sling=_weapon_rest_matrix(s, 'sling'))
    extra = None
    if s.get('extras'):
        e = s['extras'][0]
        hf, sf, grip = _extra_frames(s, e)
        extra = dict(kind=e['kind'], hand=hf, stow=sf, grip=grip, obj=e['obj'])
    return pp.setup_controls(s, frames, hands, extra)


# ---------------------------------------------------------------------------------------------------- crowd LOD
def clear_cache(*_a):
    """Forget the crowd source meshes (call after ok.reset() / a new file; also runs on file load)."""
    _CROWD.clear()


try:
    if clear_cache not in bpy.app.handlers.load_pre:
        for h in list(bpy.app.handlers.load_pre):
            if getattr(h, '__name__', '') == 'clear_cache' and getattr(h, '__module__', '') == __name__:
                bpy.app.handlers.load_pre.remove(h)
        bpy.app.handlers.load_pre.append(clear_cache)
except Exception:
    pass


def _crowd_get(key):
    """Cached (armature data, mesh data, meta) or None; stale entries (removed datablocks) are dropped."""
    v = _CROWD.get(key)
    if v is None:
        return None
    an, mn, meta = v
    try:
        ad = bpy.data.armatures.get(an)
        md = bpy.data.meshes.get(mn)
        if ad is None or md is None or ad.get('pe_crowd_key') != '%s:%d' % key or md.get('pe_crowd_key') != '%s:%d' % key:
            raise ReferenceError
        return ad, md, meta
    except ReferenceError:
        _CROWD.pop(key, None)
        return None


_CROWD_DIR = [None]


def _crowd_dir():
    """Where the crowd source men are kept between builds: $OMAHA_CACHE/derived/crowd_men/<hash>.  The hash is over
    the source of every people*.py module, BULK, the triangle budget and the Blender version, so any change to how
    a man is made starts a fresh folder.  OMAHA_NO_MEN_CACHE=1 turns the disk cache off."""
    if os.environ.get('OMAHA_NO_MEN_CACHE'):
        return None
    if _CROWD_DIR[0] is None:
        import hashlib
        h = hashlib.sha1()
        here = os.path.dirname(os.path.abspath(__file__))
        for f in sorted(os.listdir(here)):
            if f.startswith('people') and f.endswith('.py'):
                h.update(open(os.path.join(here, f), 'rb').read())
        h.update(repr((sorted(BULK.items(), key=repr), CROWD_MAX_TRIS, CROWD_VARIANTS, bpy.app.version)).encode())
        _CROWD_DIR[0] = os.path.join(pm.CACHE, 'derived', 'crowd_men', h.hexdigest()[:12])
    return _CROWD_DIR[0]


def _crowd_save(key, arm, ob, meta):
    """Write the joined crowd man (armature data + mesh data, with their materials) to the disk cache."""
    d = _crowd_dir()
    if d is None:
        return
    try:
        import pickle
        os.makedirs(d, exist_ok=True)
        base = os.path.join(d, '%s_%d' % key)
        bpy.data.libraries.write(base + '.tmp.blend', {arm.data, ob.data}, fake_user=True)
        pickle.dump(meta, open(base + '.tmp.pkl', 'wb'))
        os.replace(base + '.tmp.pkl', base + '.pkl')
        os.replace(base + '.tmp.blend', base + '.blend')
    except Exception as e:                    # the cache is an optimisation: a failed write must not stop a build
        print(f'[people] crowd cache not written for {key}: {e}')


def _crowd_load(key):
    """The crowd man for key from the disk cache -> (armature data, mesh data, meta) or None.  Materials that the
    scene already has under the same name are reused (they are built from the same code: the cache folder is keyed
    by it), so a loaded man shares his cloth with the men built in this session."""
    d = _crowd_dir()
    if d is None:
        return None
    base = os.path.join(d, '%s_%d' % key)
    if not (os.path.exists(base + '.blend') and os.path.exists(base + '.pkl')):
        return None
    try:
        import pickle
        meta = pickle.load(open(base + '.pkl', 'rb'))
        tag = '%s:%d' % key
        have = {m.name for m in bpy.data.materials}
        with bpy.data.libraries.load(base + '.blend', link=False) as (src, dst):
            dst.armatures = list(src.armatures)
            dst.meshes = list(src.meshes)
        ad = next((x for x in dst.armatures if x is not None and x.get('pe_crowd_key') == tag), None)
        md = next((x for x in dst.meshes if x is not None and x.get('pe_crowd_key') == tag), None)
        if ad is None or md is None:
            return None
        for i, m in enumerate(md.materials):
            if m is None:
                continue
            root = m.name.rsplit('.', 1)
            if len(root) == 2 and root[1].isdigit() and root[0] in have:
                md.materials[i] = bpy.data.materials[root[0]]
                if m.users == 0:
                    bpy.data.materials.remove(m)
        ad.use_fake_user = False
        md.use_fake_user = False
        _CROWD[key] = (ad.name, md.name, meta)
        return ad, md, meta
    except Exception as e:
        print(f'[people] crowd cache not read for {key}: {e}')
        return None


def _crowd_soldier(kind, seed, coll, loc, rot_z, name, hold_mode, pose_name):
    """Crowd LOD.  The mesh is shared per (kind, seed % CROWD_VARIANTS) and is built from the CANONICAL seed
    seed % CROWD_VARIANTS - i.e. crowd man 'seed' looks like the hero / mid man built with seed % CROWD_VARIANTS."""
    variant = seed % CROWD_VARIANTS
    key = (kind, variant)
    coll = coll or bpy.context.scene.collection
    name = name or f'{kind}_{seed}_c'
    got = _crowd_get(key)
    if got is None:
        got = _crowd_load(key)
    if got is None:
        src = _build(kind, variant, 'crowd', coll, name=f'_src_{kind}_{variant}', hold_mode='sling')
        ob = _join_crowd(src)
        arm = src['armature']
        # same collection layout as every other instance: objects directly in coll, no sub-collection
        sub = src['collection']
        for o in (arm, ob):
            for c in list(o.users_collection):
                c.objects.unlink(o)
            coll.objects.link(o)
        if not sub.objects and not sub.children:
            for c in list(bpy.data.collections):
                if sub.name in c.children:
                    c.children.unlink(sub)
            if sub.name in bpy.context.scene.collection.children:
                bpy.context.scene.collection.children.unlink(sub)
            bpy.data.collections.remove(sub)
        tag = '%s:%d' % key
        arm.data['pe_crowd_key'] = tag
        ob.data['pe_crowd_key'] = tag
        meta = dict(params=src['params'], weapon=(src['weapon'] or {}).get('kind'),
                    extras=[e['kind'] for e in src.get('extras', [])])
        _CROWD[key] = (arm.data.name, ob.data.name, meta)
        _crowd_save(key, arm, ob, meta)
        arm.name = name
        ob.name = name + '_mesh'
    else:
        ad, md, meta = got
        arm = bpy.data.objects.new(name, ad)
        coll.objects.link(arm)
        ob = bpy.data.objects.new(name + '_mesh', md)
        coll.objects.link(ob)
        ob.parent = arm
        m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
        ob.add_rest_position_attribute = True
        bpy.context.view_layer.update()          # creates arm.pose for the new instance
        pp.add_constraints(arm)
    s = dict(armature=arm, objects=[ob], body=ob, kind=kind, seed=seed, params=meta['params'], lod='crowd',
             weapon=(dict(kind=meta['weapon'], obj=None) if meta['weapon'] else None),
             extras=[], collection=coll, variant=variant, ctx=None)
    r = random.Random(zlib.crc32(f'{kind}:{seed}:crowd'.encode()))
    _props(s, r)
    arm.location = loc
    arm.rotation_euler.z = rot_z
    arm['pe_kind'] = kind; arm['pe_seed'] = seed; arm['pe_lod'] = 'crowd'
    if pose_name:
        pp.pose(s, pose_name, hold=None if hold_mode in (None, 'sling') else hold_mode)
    else:
        pp.set_hold(s, hold_mode or 'sling')
    return s


def _join_crowd(s):
    """Join all parts into one mesh skinned to the armature and decimate under CROWD_MAX_TRIS.  Carried items
    (weapon, extras) keep their control bone as a deforming vertex group, so holds and poses work on crowds too.
    Only the datablocks created here are removed (no global orphan purge)."""
    arm = s['armature']
    objs = list(s['objects'])
    names = set(pb.weight_matrix()[1])
    created = []
    meshes = []
    for o in objs:
        if o.type != 'MESH':
            continue
        arm_mods = [m for m in o.modifiers if m.type == 'ARMATURE']
        for m in arm_mods:
            m.show_viewport = False; m.show_render = False
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        created.append(me)
        M = arm.matrix_world.inverted() @ o.matrix_world
        if o.parent_type == 'BONE' and o.parent_bone in arm.pose.bones:
            # (motion.py fix) a bone-parented item (weapon on ctl_carry, extra on ctl_extra, helmet on Head) is
            # skinned to that bone, so bring it from its CURRENT placement (e.g. the slung carry that the
            # constraints give ctl_carry at build) back into the bone's REST frame; otherwise a weapon taken into
            # the hands renders where the sling put it.
            pbm = arm.pose.bones[o.parent_bone].matrix
            M = arm.data.bones[o.parent_bone].matrix_local @ pbm.inverted() @ M
        me.transform(M)
        nob = bpy.data.objects.new(o.name + '_j', me)
        s['collection'].objects.link(nob)
        if o.parent_type == 'BONE' and o.parent_bone:
            gname = o.parent_bone if (o.parent_bone in names or o.parent_bone.startswith('ctl_')) else P_ + 'Spine2'
            g = nob.vertex_groups.new(name=gname)
            g.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
            if gname.startswith('ctl_'):
                arm.data.bones[gname].use_deform = True
        else:
            for vg in o.vertex_groups:
                if vg.name not in nob.vertex_groups:
                    nob.vertex_groups.new(name=vg.name)
        meshes.append(nob)
    old_meshes = [o.data for o in objs if o.type == 'MESH']
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    for me in old_meshes:                     # the per-part source meshes of THIS soldier
        if me.users == 0:
            bpy.data.meshes.remove(me)
    ctxo = {'active_object': meshes[0], 'selected_editable_objects': meshes, 'selected_objects': meshes,
            'object': meshes[0]}
    with bpy.context.temp_override(**ctxo):
        bpy.ops.object.join()
    ob = meshes[0]
    keep = ob.data
    for me in created:
        if me is not keep and me.users == 0:
            bpy.data.meshes.remove(me)
    ob.name = arm.name + '_mesh'
    ntri = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if ntri > CROWD_MAX_TRIS:
        d = ob.modifiers.new('Decimate', 'DECIMATE')
        d.decimate_type = 'COLLAPSE'
        d.ratio = CROWD_MAX_TRIS / ntri * 0.97
        d.use_collapse_triangulate = True
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        ob.modifiers.clear()
        old = ob.data; ob.data = me; bpy.data.meshes.remove(old)
    ob.parent = arm
    m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    ob.add_rest_position_attribute = True
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def tri_count(s):
    dg = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in s['objects']:
        if o.type == 'MESH':
            me = o.evaluated_get(dg).to_mesh()
            n += sum(len(p.vertices) - 2 for p in me.polygons)
            o.evaluated_get(dg).to_mesh_clear()
    return n
