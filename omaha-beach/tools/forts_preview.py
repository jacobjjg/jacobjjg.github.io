"""forts_preview.py - the cr1 WN preview: an open MG 42 emplacement on the bluff at WN62 with its crew, seen from behind
and above, looking down the bluff to Easy Red / Fox Green with craft coming in (called by craft_preview.py --mode wn).

  --site WN62 --t 07:00 --cam_back 4.0 --cam_up 2.2 --lens 30 --crew 1 --craft 1 --casemate 1
"""
import os, math, time
import bpy
from mathutils import Vector, Matrix
import ok, world, look, forts, craft
import hardsurf as hs


def _bearing(dx, dy):
    return math.degrees(math.atan2(dx, dy)) % 360.0


def _local_ground(f):
    """ground(x, y) in the fort's local frame (z relative to its root)."""
    M = f.root.matrix_world.copy()
    z0 = M.translation.z

    def gz(x, y):
        p = M @ Vector((x, y, 0.0))
        return float(world.ground_z(p.x, p.y)) - z0
    return gz


def run(A, OUT):
    sc = bpy.context.scene
    ok.reset()
    sc = bpy.context.scene
    res = tuple(int(v) for v in A.get('res', '640x360').split('x'))
    ok.render_setup(res=res, samples=int(A.get('samples', 24)), preview=True, motion_blur=False, frames=(1, 48))
    sc.cycles.device = 'CPU'
    try:
        sc.view_settings.look = 'AgX - Base Contrast'
    except Exception:
        pass
    T = A.get('t', '07:00')
    site = A.get('site', 'WN62')
    wx, wy = world.landmark(site)
    s0, d0 = (float(v) for v in world.shore_sd(wx, wy))
    # the gun position: on the upper bluff face below the crest, seaward of the strongpoint anchor
    best = None
    for dd in range(int(d0) - 60, int(d0) + 120, 4):
        x, y = (float(v) for v in world.shore_xy(s0, dd))
        z = float(world.ground_z(x, y))
        if 28.0 < z < 40.0:
            if best is None or abs(z - 34.0) < abs(best[2] - 34.0):
                best = (x, y, z, dd)
    if best is None:
        x, y = wx, wy
        z = float(world.ground_z(x, y)); dd = d0
    else:
        x, y, z, dd = best
    d_wl = float(world.waterline_distance(T))
    s_tgt = s0 + float(A.get('aim_s', -180.0))
    tx, ty = (float(v) for v in world.shore_xy(s_tgt, d_wl * 0.6))
    brg = _bearing(tx - x, ty - y)
    print(f'[wn] {site} gun at ({x:.0f}, {y:.0f}, z {z:.1f}) d={dd} bearing {brg:.0f}')
    coll = ok.collection('wn')
    pit = forts.build('mg_pit', name='wn_pit', coll=coll, lod='hero')
    forts.place(pit, x, y, fire_bearing=brg, z=z - 0.05)
    bpy.context.view_layer.update()
    fwd = Vector((math.sin(math.radians(brg)), math.cos(math.radians(brg)), 0))
    right = Vector((fwd.y, -fwd.x, 0))
    built = [pit]
    # communication trench running off behind the pit along the slope; wire belt and a sign below; Tobruk nearby
    p_tr = Vector((x, y, 0)) - fwd * 2.2 + right * 1.5
    tr_root = hs.empty('wn_trench_origin', coll)
    tr_root.location = (p_tr.x, p_tr.y, float(world.ground_z(p_tr.x, p_tr.y)))
    tr_root.rotation_euler = (0, 0, -math.radians(brg))
    bpy.context.view_layer.update()

    class _F:
        root = tr_root
    gz_tr = _local_ground(_F)
    tr = forts.trench(name='wn_trench', coll=coll, lod='mid', path=[(0.0, 0.0), (14.0, -1.0), (26.0, 1.5)],
                      ground=gz_tr, depth=1.6)
    tr.root.parent = tr_root
    built.append(tr)
    p_w = Vector((x, y, 0)) + fwd * 16.0 - right * 14.0
    wr = hs.empty('wn_wire_origin', coll)
    wr.location = (p_w.x, p_w.y, float(world.ground_z(p_w.x, p_w.y)))
    wr.rotation_euler = (0, 0, -math.radians(brg) + math.pi / 2)
    bpy.context.view_layer.update()

    class _W:
        root = wr
    w = forts.wire(name='wn_wire', coll=coll, lod='mid', style='concertina', length=32.0, ground=_local_ground(_W))
    w.root.parent = wr
    p_s = Vector((x, y, 0)) + fwd * 9.0 + right * 4.0
    sg = forts.build('sign', name='wn_sign', coll=coll, lod='hero')
    forts.place(sg, p_s.x, p_s.y, fire_bearing=(brg + 180.0 + 20) % 360)
    if A.get('tobruk', '1') == '1':
        p_t = Vector((x, y, 0)) - right * 9.0 + fwd * 1.0
        tb = forts.build('tobruk_mg', name='wn_tobruk', coll=coll, lod='mid')
        forts.place(tb, p_t.x, p_t.y, fire_bearing=brg - 15)
        built.append(tb)
    if A.get('casemate', '1') == '1':
        # one of WN62's H669s low on the slope, flanking along the beach (embrasure direction not verified)
        for ddc in range(int(dd) + 10, int(dd) + 200, 4):
            cx, cy = (float(v) for v in world.shore_xy(s0 + 60.0, ddc))
            if float(world.ground_z(cx, cy)) < 12.0:
                break
        cm = forts.build('h669', name='wn_h669', coll=coll, lod='mid', sea_side='right')
        forts.place(cm, cx, cy, fire_bearing=(brg - 70.0) % 360)
        built.append(cm)
    # crew stand-ins (people.py): the gunner kneels behind the gun on its raised Lafette (hands forward as if on the
    # trigger frame - his own slung MG is hidden), the loader crouches at his left feeding the belt
    laf = pit.parts['lafette']
    laf.location = (0.0, 0.35, -0.08)
    if A.get('crew', '1') == '1':
        try:
            import people
            bpy.context.view_layer.update()
            Mr = pit.root.matrix_world
            rot = -math.radians(brg) + math.pi
            g_loc = Mr @ Vector((0.06, -0.62, -0.45))
            l_loc = Mr @ Vector((-0.78, -0.30, -0.45))
            gun = people.make_soldier('de_mg42_gunner', 3, lod='mid', coll=coll, loc=tuple(g_loc), rot_z=rot,
                                      pose=None)
            people.pose(gun, 'kneel_aim', hold='aim', ground_z=g_loc.z, aim=(0.0, -4.0))
            ld = people.make_soldier('de_mg42_loader', 8, lod='mid', coll=coll, loc=tuple(l_loc), rot_z=rot + 0.6,
                                     pose=None)
            people.pose(ld, 'crouch', hold='none', ground_z=l_loc.z)
            w = gun.get('weapon') or {}
            hid = []
            for v in (w.values() if isinstance(w, dict) else []):
                for o in (v if isinstance(v, (list, tuple)) else [v]):
                    if isinstance(o, bpy.types.Object) and 'mg42' in o.name.lower().replace('de_mg42_gunner', ''):
                        o.hide_render = True; hid.append(o.name)
            for o in gun.get('objects', []):
                if 'mg42' in o.name.lower().replace('de_mg42_gunner', '') and o.name not in hid:
                    o.hide_render = True; hid.append(o.name)
            print('[wn] hid the gunner\'s own weapon:', hid)
        except Exception as e:
            import traceback; traceback.print_exc()
            print('[wn] crew skipped:', e)
    # craft coming in on the tide (scale and story)
    zs = world.sea_level(T)
    if A.get('craft', '1') == '1':
        for i, (ds, dd_, kind) in enumerate(((-220, 160, 'lcvp'), (-150, 230, 'lcvp'), (-260, 280, 'lcvp'),
                                             (-60, 420, 'lct5'), (-380, 2600, 'destroyer'))):
            cx, cy = (float(v) for v in world.shore_xy(s_tgt + ds, d_wl + dd_))
            lod = 'mid' if kind != 'destroyer' else 'far'
            kw = dict(tanks=4, tank_kind='sherman_wading') if kind == 'lct5' else {}
            c = craft.build(kind, name=f'wn_craft{i}', lod=lod, **kw)
            craft.place(c, cx, cy, heading_deg=(brg + 180.0 + (5 * i)) % 360, z=zs)
            craft.to_sea(c)
            hs.set_state([c.root], wet=0.6)
    bpy.context.view_layer.update()
    # camera: behind and above the crew, looking over the gun down the bluff
    back, up = float(A.get('cam_back', 3.4)), float(A.get('cam_up', 2.3))
    cl = Vector((x, y, 0)) - fwd * back + right * float(A.get('cam_side', 1.3))
    cl.z = z + up
    tgt = Vector((x, y, 0)) + fwd * float(A.get('tgt_fwd', 60.0))
    tgt.z = float(world.ground_z(tgt.x, tgt.y)) + float(A.get('tgt_up', 0.0))
    cam = ok.camera('cam', tuple(cl), tuple(tgt), lens=float(A.get('lens', 24)))
    cam.data.clip_end = 60000
    t0 = time.time()
    W = world.build(camera=cam, t=T, lod='preview', parts=tuple(A.get('parts', 'terrain,sea,sky,obstacles,shingle,'
                                                                      'vegetation,structures,trees').split(',')),
                    frames=(1, 1))
    print(f'[wn] world in {time.time() - t0:.1f}s')
    if W.get('terrain') is not None:
        forts.cut_ground(W['terrain'], built)
    pts = [o for o in bpy.data.objects if o.type == 'MESH' and o.modifiers.get('scatter') is not None]
    print('[wn] cleared', forts.clear_instances(pts, built), 'instances')
    look.setup(sc, preset='omaha')
    out = os.path.join(OUT, f'cr1_wn_bluff{A.get("tag", "")}.png')
    ok.render_still(out, frame=1)
    print('[wn] wrote', out)


def run_site(A, OUT):
    """A casemate at its strongpoint in the world (default the H677 of WN72 at the mouth of D-1, firing east along the
    beach, seaward wing wall on its left), seen from the beach in front of the embrasure with the sea behind."""
    ok.reset()
    sc = bpy.context.scene
    res = tuple(int(v) for v in A.get('res', '640x360').split('x'))
    ok.render_setup(res=res, samples=int(A.get('samples', 24)), preview=True, motion_blur=False, frames=(1, 48))
    sc.cycles.device = 'CPU'
    try:
        sc.view_settings.look = 'AgX - Base Contrast'
    except Exception:
        pass
    T = A.get('t', '07:30')
    kind = A.get('kind', 'h677')
    site = A.get('site', 'WN72')
    brg = float(A.get('bearing', 105.0))           # WN72 fires east along the beach (defences.md fields of fire)
    coll = ok.collection('wn')
    f = forts.build(kind, name='site_' + kind, coll=coll, lod=A.get('lod', 'hero'), sea_side='left',
                    damage=A.get('damage', 'scorched'))
    x, y = world.landmark(site)
    forts.place(f, x, y, fire_bearing=brg)
    bpy.context.view_layer.update()
    M = f.root.matrix_world.copy()
    cl = M @ Vector([float(v) for v in A.get('cam', '-14,24,1.7').split(',')])
    cl.z = float(world.ground_z(cl.x, cl.y)) + float(A.get('camh', 1.7))
    tgt = M @ Vector([float(v) for v in A.get('tgt', '0,4,1.6').split(',')])
    cam = ok.camera('cam', tuple(cl), tuple(tgt), lens=float(A.get('lens', 28)))
    cam.data.clip_end = 60000
    W = world.build(camera=cam, t=T, lod='preview', parts=('terrain', 'sea', 'sky', 'obstacles', 'shingle',
                                                         'vegetation', 'structures', 'trees'), frames=(1, 1))
    if W.get('terrain') is not None:
        forts.cut_ground(W['terrain'], [f])
    pts = [o for o in bpy.data.objects if o.type == 'MESH' and o.modifiers.get('scatter') is not None]
    print('[site] cleared', forts.clear_instances(pts, [f], margin=3.0), 'instances')
    look.setup(sc, preset='omaha')
    out = os.path.join(OUT, f'cr1_{kind}_{site.lower()}{A.get("tag", "")}.png')
    ok.render_still(out, frame=1)
    print('[site] wrote', out)
