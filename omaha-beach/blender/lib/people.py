"""people.py - realistic soldiers for the Omaha Beach film (US assault infantry and German defenders).

README
  make_soldier(kind, seed, lod='hero'|'mid'|'crowd', coll=None, hold='sling', loc=(0,0,0), rot_z=0.0)
      -> dict(armature=<Object>, objects=[...], body=<Object>, weapon=<dict or None>, kind=, seed=, params=)
  KINDS / kinds()           the catalogue (see KINDS below for what each kind wears and carries)
  set_state(s, wet=None, wet_z=None, sand=None, mud=None, blood=None, frame=None)
                            material state on every mesh of a soldier (keyframed when frame is given):
                            wet 0..1 overall soak; wet_z = world z of the waterline (below it everything is soaked);
                            sand / mud / blood 0..1 (blood is restrained: one or two dark stains, no gore).
  pose(s, name)             'apose' (rest), 'stand' (arms down), 'crouch' (bent knees, leaning, weapon at port arms)
  hold(s, mode)             'sling' (weapon on the back/shoulder), 'port' (both hands on the weapon via IK),
                            'none'.  Adds control bones 'ctl_weapon', 'ctl_hand.L', 'ctl_hand.R' (IK targets).
  BONES (contract for animators): the mixamo names in people_body.BONES (+ 15 finger bones per hand); rest pose =
      MakeHuman A-pose, character faces -Y, feet on z = 0 (soles included), 1 unit = 1 m.  CMU clips in
      $OMAHA_CACHE/cmu-mocap/Animation/*.fbx map by name: 'Neo_<X>' -> 'mixamorig:<X>'.

  Levels of detail
    hero   full detail: body subdivided at render, garments pre-subdivided with geometric folds, hem bands, 3-4 mm
           solidified cloth, render subdivision; netted helmet shells; detailed kit and weapon.  ~100-125k base
           triangles (x4 after render subdivision).  Build time ~2-4 s per man here (CPU).
    mid    same garments without the extra subdivision and render subdivision, lighter kit; helmet nets kept
           (~45-60k triangles).
    crowd  everything joined into ONE low-poly mesh (< 8k triangles) with the same armature; the meshes are cached
           per (kind, variant) and shared between instances (CROWD_VARIANTS per kind); per-man variation (skin, cloth
           shade, dirt, wetness) comes from object properties read by the shared materials.

  Sourced vs ours: bodies, shape targets, skeleton placement and skin weights are MakeHuman/MPFB2 CC0 data from
  $OMAHA_CACHE/mpfb2 (see people_body).  Everything else (garments, kit, helmets, weapons, materials) is generated here
  from research/forces.json descriptions (cited in the modules: people_garments, people_gear, people_weapons,
  people_mat).  Module map: people_body (MakeHuman), people_cloth (garment engine), people_garments (uniform recipes),
  people_kit (primitives), people_gear (helmets, web gear), people_weapons, people_mat (materials).
"""
import bpy, math, random, zlib
import numpy as np
from mathutils import Vector, Matrix, Euler

import people_body as pb
import people_cloth as pc
import people_garments as pg
import people_gear as pgr
import people_kit as pk
import people_mat as pm
import people_weapons as pw

P_ = pb.P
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
                            weapon='m1_garand', bag=0.3),
    'us_16_rifleman': dict(side='us', unit='16th Infantry Regiment, 1st Infantry Division', jacket='us_m41',
                           vest=0.5, net=0.8, marking=[], nco=0.15,
                           gear=dict(belt='cartridge', suspenders=1.0, etool='m1910', gasmask=0.9, lifebelt=1.0,
                                     bandolier=0.5, pack='haversack'),
                           weapon='m1_garand', bag=0.3),
    'us_ranger': dict(side='us', unit='2nd / 5th Ranger Battalion', jacket=('us_m41', 'us_hbt', 0.3), vest=1.0,
                      net=0.4, marking=['ranger2', 'ranger5'], nco=0.25,
                      gear=dict(belt='cartridge', etool='m1943', gasmask=1.0, lifebelt=1.0),
                      weapon=('thompson', 'm1_garand', 0.5)),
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
    """('a', 'b', p) -> 'b' with probability p, else 'a'; plain values pass through."""
    if isinstance(v, tuple) and len(v) == 3 and isinstance(v[2], float):
        return v[1] if r.random() < v[2] else v[0]
    return v


def _prob(v, r):
    if isinstance(v, bool) or v is None:
        return bool(v)
    if isinstance(v, (int, float)) and 0 <= v <= 1 and not isinstance(v, bool) and isinstance(v, float):
        return r.random() < v
    return v


# ---------------------------------------------------------------------------------------------------- build
def make_soldier(kind, seed, lod='hero', coll=None, hold='sling', loc=(0, 0, 0), rot_z=0.0, name=None):
    """Build one soldier. See module README."""
    assert kind in KINDS, f'unknown kind {kind}; one of {kinds()}'
    if lod == 'crowd':
        return _crowd_soldier(kind, seed, coll, loc, rot_z, name, hold)
    s = _build(kind, seed, lod, coll, name, hold)
    s['armature'].location = loc
    s['armature'].rotation_euler.z = rot_z
    return s


def _build(kind, seed, lod, coll, name=None, hold_mode='sling'):
    K = KINDS[kind]
    r = random.Random(zlib.crc32(f'{kind}:{seed}'.encode()))
    name = name or f'{kind}_{seed}'
    coll = coll or bpy.context.scene.collection
    sub = bpy.data.collections.new(name)
    coll.children.link(sub)
    params = pb.body_params(seed * 31 + zlib.crc32(kind.encode()) % 997, age=K.get('age', (18, 32)))
    V = pb.morph(params)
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
            g['lifebelt'] = r.choice(['waist', 'waist', 'chest'])
        kit = pgr.us_gear(ctx, sub, r, surf, g, name=f'{name}_kit')
        objs.append(kit)
        if vest is not None and lod != 'crowd':
            objs.append(pgr.vest_pockets(ctx, sub, r, surf, info['zb'], name=f'{name}_vestkit'))
        if K.get('brassard'):
            objs.append(pgr.arm_band(ctx, sub, 'Left', 0.28, 0.48, 0.006, pgr.brassard_mat(), f'{name}_brassard'))
    else:
        g = dict(K['gear']); g['zb'] = info['zb']
        kit = pgr.de_gear(ctx, sub, r, surf, g, officer=(kind == 'de_officer'), name=f'{name}_kit')
        objs.append(kit)
    # skin everything to the armature
    for o in objs:
        if o.parent is None:
            _bind(o, arm)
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
        b = pw.build('bangalore', f'{name}_bangalore', sub, lod, sections=2)
        b['kind'] = 'bangalore'
        s['extras'].append(b); objs.append(b['obj'])
    elif ex == 'ammo_boxes':
        b = _ammo_box(f'{name}_ammobox', sub, lod)
        s['extras'].append(b); objs.append(b['obj'])
    _props(s, r)
    hold(s, hold_mode)
    arm['pe_kind'] = kind
    arm['pe_seed'] = seed
    arm['pe_lod'] = lod
    return s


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


def _bind(o, arm):
    o.parent = arm
    m = o.modifiers.new('Armature', 'ARMATURE')
    m.object = arm
    m.use_deform_preserve_volume = False
    o.modifiers.move(len(o.modifiers) - 1, 0)


def _props(s, r):
    """Per-man material variation (see people_mat README)."""
    us = KINDS[s['kind']]['side'] == 'us'
    vals = dict(pe_tone=min(1, max(0, r.gauss(0.42, 0.18))), pe_hair=min(1, max(0, r.gauss(0.5, 0.25))),
                pe_eye=r.random(), pe_stub=r.uniform(0.25, 0.8) if us else r.uniform(0.3, 0.9),
                pe_tint=r.random(), pe_wet=0.0, pe_wet_z=-100.0, pe_sand=0.0, pe_mud=0.0, pe_blood=0.0,
                pe_seed=r.uniform(0, 100))
    s['props'] = vals
    for o in s['objects']:
        for k, v in vals.items():
            o[k] = v


def set_state(s, wet=None, wet_z=None, sand=None, mud=None, blood=None, frame=None):
    """Set (and keyframe at `frame`) the dirt / wetness state of every mesh of a soldier."""
    vals = dict(pe_wet=wet, pe_wet_z=wet_z, pe_sand=sand, pe_mud=mud, pe_blood=blood)
    for o in s['objects']:
        for k, v in vals.items():
            if v is None:
                continue
            o[k] = float(v)
            if frame is not None:
                o.keyframe_insert(f'["{k}"]', frame=frame)


# ---------------------------------------------------------------------------------------------------- posing
def _pbone(arm, n):
    return arm.pose.bones[n if n.startswith(P_) or n.startswith('ctl_') else P_ + n]


def rot_world(arm, bone, axis, deg):
    """Rotate a pose bone about an armature-space axis through its head (parents first!)."""
    pbn = _pbone(arm, bone)
    bpy.context.view_layer.update()
    M = pbn.matrix.copy()
    h = M.translation.copy()
    R = Matrix.Rotation(math.radians(deg), 4, Vector(axis))
    pbn.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()


def pose(s, name='apose'):
    arm = s['armature']
    if arm.pose is None:
        bpy.context.view_layer.update()
    for pbn in arm.pose.bones:
        pbn.location = (0, 0, 0); pbn.rotation_quaternion = (1, 0, 0, 0); pbn.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    if name == 'apose':
        return
    if name in ('stand', 'crouch'):
        for side, sx in (('Left', 1), ('Right', -1)):
            rot_world(arm, f'{side}Arm', (0, 1, 0), 32 * sx)
            rot_world(arm, f'{side}ForeArm', (1, 0, 0), 12)
    if name == 'crouch':
        hips = _pbone(arm, 'Hips')
        bl = arm.data.bones
        thigh = (bl[P_ + 'LeftLeg'].head_local - bl[P_ + 'LeftUpLeg'].head_local).length
        shin = (bl[P_ + 'LeftFoot'].head_local - bl[P_ + 'LeftLeg'].head_local).length
        # left knee forward and well bent; the right leg is solved so both soles stay on the ground
        a_th = {'Left': -58.0, 'Right': -30.0}
        a_sh = {'Left': 92.0}
        tL = math.radians(a_th['Left']); hL = thigh * math.cos(tL) + shin * math.cos(tL + math.radians(a_sh['Left']))
        tR = math.radians(a_th['Right'])
        c = max(-1.0, min(1.0, (hL - thigh * math.cos(tR)) / shin))
        a_sh['Right'] = math.degrees(math.acos(c) - tR)
        drop = []
        for side, sx in (('Left', 1), ('Right', -1)):
            rot_world(arm, f'{side}UpLeg', (1, 0, 0), a_th[side])
            rot_world(arm, f'{side}UpLeg', (0, 0, 1), -6 * sx)
            rot_world(arm, f'{side}Leg', (1, 0, 0), a_sh[side])
            rot_world(arm, f'{side}Foot', (1, 0, 0), -(a_th[side] + a_sh[side]))
            net = math.radians(a_th[side] + a_sh[side])
            drop.append(thigh + shin - (thigh * math.cos(math.radians(a_th[side])) + shin * math.cos(net)))
        rot_world(arm, 'Spine', (1, 0, 0), 14)
        rot_world(arm, 'Spine1', (1, 0, 0), 8)
        rot_world(arm, 'Neck', (1, 0, 0), -12)
        rot_world(arm, 'Head', (1, 0, 0), -10)
        # lower the hips so the feet stay on the ground; shift back a little over the heels
        bpy.context.view_layer.update()
        M = hips.matrix.copy()
        M.translation.z -= min(drop)
        M.translation.y += 0.06
        hips.matrix = M
        bpy.context.view_layer.update()
        _ground(s)
        if s.get('weapon'):
            hold(s, 'port')
    _fingers(s, 0.6 if name == 'crouch' else 0.25)


def _ground(s):
    """Shift the Hips so the lowest foot touches z = 0 (approx: uses the ToeBase / Foot bone heads)."""
    arm = s['armature']
    bpy.context.view_layer.update()
    lows = []
    for side in ('Left', 'Right'):
        for b in ('Foot', 'ToeBase'):
            pbn = _pbone(arm, f'{side}{b}')
            lows.append(pbn.head.z)
    rest = []
    for side in ('Left', 'Right'):
        for b in ('Foot', 'ToeBase'):
            rest.append(arm.data.bones[P_ + f'{side}{b}'].head_local.z)
    d = min(l - r_ for l, r_ in zip(lows, rest))
    hips = _pbone(arm, 'Hips')
    M = hips.matrix.copy(); M.translation.z -= d; hips.matrix = M
    bpy.context.view_layer.update()


def _fingers(s, curl):
    arm = s['armature']
    for pbn in arm.pose.bones:
        n = pbn.name
        if 'Hand' in n and n[-1] in '123' and 'Thumb' not in n:
            pbn.rotation_mode = 'XYZ'
            pbn.rotation_euler = (math.radians(55 * curl), 0, 0)


def _add_ctl_bones(arm, specs):
    """specs: name -> (parent, head, tail) in armature space."""
    vl = bpy.context.view_layer
    prev = vl.objects.active
    vl.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for n, (par, h, t) in specs.items():
        e = eb.get(n) or eb.new(n)
        e.head, e.tail = Vector(h), Vector(t)
        e.parent = eb[par] if par else None
        e.use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    vl.objects.active = prev


def _weapon_rest_matrix(s, mode):
    """Armature-space matrix for the weapon's origin (trigger) in a given carry mode."""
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
            # over the right shoulder, muzzle forward-down... carried on the shoulder pointing back-up
            o = np.array([sh[0] - 0.02, sh[1] + 0.02, sh[2] + 0.07])
            fwd = pgr._u([0.0, 0.9, 0.35])
            up = pgr._u([-1.0, 0.0, 0.25])
        else:
            o = np.array([sh[0] + 0.02, sh[1] + 0.12, zb + 0.03])
            fwd = pgr._u([0.10, 0.12, 1.0])          # muzzle up, slightly out and back
            up = pgr._u([0.0, 1.0, -0.1])            # sights facing backward
    else:   # port arms / ready, in front of the chest
        o = np.array([-0.13, float(J[P_ + 'Spine2'][0][1]) - 0.25, zb - 0.06])
        fwd = pgr._u([0.78, -0.22, 0.58])
        up = pgr._u([0.0, -1.0, 0.0])
        if wk in ('mg42', 'bazooka', 'bar'):
            fwd = pgr._u([0.25, -0.75, 0.25])
            up = pgr._u([0.0, 0.0, 1.0])
            o = np.array([-0.15, float(J[P_ + 'Spine2'][0][1]) - 0.18, zb + 0.03])
    M = pk.frame_matrix(o, y=fwd, z=up)
    return Matrix([list(r) for r in M])


def hold(s, mode='sling'):
    """Attach the weapon: 'sling' (rigid to Spine2), 'port' (on ctl_weapon with IK hands), 'none' (detached)."""
    w = s.get('weapon')
    arm = s['armature']
    if not w:
        return
    ob = w['obj']
    if mode == 'none':
        ob.parent = None
        return
    Mw = _weapon_rest_matrix(s, mode)
    head = Mw.translation
    tail = head + Mw.col[1].xyz * 0.2
    _add_ctl_bones(arm, {'ctl_weapon': (P_ + 'Spine2', head, tail)})
    grips = w['grips']
    specs = {}
    for k, side in (('r', 'Right'), ('l', 'Left')):
        if grips.get(k):
            gp = Mw @ Vector(grips[k][0])
            specs[f'ctl_hand.{k.upper()}'] = ('ctl_weapon', gp, gp + Mw.col[1].xyz * 0.08)
    _add_ctl_bones(arm, specs)
    # parent the weapon object to ctl_weapon keeping the rest transform
    ob.matrix_world = arm.matrix_world @ Mw
    bpy.context.view_layer.update()
    mw = ob.matrix_world.copy()
    ob.parent = arm
    ob.parent_type = 'BONE'
    ob.parent_bone = 'ctl_weapon'
    bpy.context.view_layer.update()
    ob.matrix_world = mw
    # IK
    for k, side in (('r', 'Right'), ('l', 'Left')):
        pbn = _pbone(arm, f'{side}ForeArm')
        for c in list(pbn.constraints):
            if c.name.startswith('pe_ik'):
                pbn.constraints.remove(c)
        if mode == 'port' and f'ctl_hand.{k.upper()}' in arm.data.bones:
            c = pbn.constraints.new('IK')
            c.name = 'pe_ik'
            c.target = arm
            c.subtarget = f'ctl_hand.{k.upper()}'
            c.chain_count = 2
            c.use_tail = True
            c.pole_target = None
    for e in s.get('extras', []):
        _attach_extra(s, e, mode)


def _attach_extra(s, e, mode):
    arm = s['armature']
    J = s['ctx'].J
    ob = e['obj']
    if e['kind'] == 'bangalore':
        sh = J[P_ + 'LeftArm'][0]
        o = np.array([sh[0] - 0.03, sh[1] + 0.02, sh[2] + 0.06])
        M = pk.frame_matrix(o, y=pgr._u([0.05, -0.95, 0.12]), z=[0, 0, 1])
        bone = P_ + 'LeftShoulder'
    else:
        h = J[P_ + 'RightHand'][0]
        M = pk.frame_matrix(h + np.array([0, 0, -0.06]), y=[0, -1, 0], z=[0, 0, 1])
        bone = P_ + 'RightHand'
    Mw = Matrix([list(r) for r in M])
    ob.matrix_world = arm.matrix_world @ Mw
    bpy.context.view_layer.update()
    mw = ob.matrix_world.copy()
    ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bone
    bpy.context.view_layer.update()
    ob.matrix_world = mw


# ---------------------------------------------------------------------------------------------------- crowd LOD
def _crowd_soldier(kind, seed, coll, loc, rot_z, name, hold_mode):
    variant = seed % CROWD_VARIANTS
    key = (kind, variant)
    coll = coll or bpy.context.scene.collection
    name = name or f'{kind}_{seed}_c'
    if key not in _CROWD or _CROWD[key][0].name not in bpy.data.armatures:
        src = _build(kind, variant + 1000, 'crowd', coll, name=f'_src_{kind}_{variant}', hold_mode=hold_mode)
        ob = _join_crowd(src)
        _CROWD[key] = (src['armature'].data, ob.data, src['props'])
        # the source becomes the first instance
        arm = src['armature']
        arm.name = name
        ob.name = name + '_mesh'
        s = dict(armature=arm, objects=[ob], body=ob, kind=kind, seed=seed, params=src['params'], lod='crowd',
                 weapon=None, collection=src['collection'])
    else:
        ad, md, props = _CROWD[key]
        arm = bpy.data.objects.new(name, ad)
        coll.objects.link(arm)
        ob = bpy.data.objects.new(name + '_mesh', md)
        coll.objects.link(ob)
        ob.parent = arm
        m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
        ob.add_rest_position_attribute = True
        bpy.context.view_layer.update()          # creates arm.pose for the new instance
        s = dict(armature=arm, objects=[ob], body=ob, kind=kind, seed=seed, params=None, lod='crowd', weapon=None,
                 collection=coll)
    r = random.Random(zlib.crc32(f'{kind}:{seed}:crowd'.encode()))
    s['ctx'] = None
    _props(s, r)
    arm.location = loc
    arm.rotation_euler.z = rot_z
    arm['pe_kind'] = kind; arm['pe_seed'] = seed; arm['pe_lod'] = 'crowd'
    return s


def _join_crowd(s):
    """Join all parts into one mesh skinned to the armature and decimate under CROWD_MAX_TRIS."""
    arm = s['armature']
    objs = list(s['objects'])
    dg = bpy.context.evaluated_depsgraph_get()
    meshes = []
    names = pb.weight_matrix()[1]
    for o in objs:
        if o.type != 'MESH':
            continue
        if o.get('pe_part') == 'body':
            # drop the teeth / tongue for crowds
            pass
        arm_mods = [m for m in o.modifiers if m.type == 'ARMATURE']
        for m in arm_mods:
            m.show_viewport = False; m.show_render = False
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        # put it in armature space
        M = arm.matrix_world.inverted() @ o.matrix_world
        me.transform(M)
        nob = bpy.data.objects.new(o.name + '_j', me)
        s['collection'].objects.link(nob)
        if o.parent_type == 'BONE' and o.parent_bone:
            g = nob.vertex_groups.new(name=o.parent_bone if o.parent_bone in names else P_ + 'Spine2')
            g.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
            if o.parent_bone not in names:
                pass
        else:
            for vg in o.vertex_groups:
                if vg.name not in nob.vertex_groups:
                    nob.vertex_groups.new(name=vg.name)
        meshes.append(nob)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    ctxo = {'active_object': meshes[0], 'selected_editable_objects': meshes, 'selected_objects': meshes,
            'object': meshes[0]}
    with bpy.context.temp_override(**ctxo):
        bpy.ops.object.join()
    ob = meshes[0]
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
    for me in list(bpy.data.meshes):          # the per-part source meshes are no longer used
        if me.users == 0:
            bpy.data.meshes.remove(me)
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
