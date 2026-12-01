"""craft_preview.py - preview renders for craft.py / forts.py assets (prefix cr1_).

  OMAHA_CACHE=/opt/omaha-cache /opt/bpy311/bin/python tools/craft_preview.py -- --asset lcvp --mode studio
      [--lod hero] [--out DIR] [--res 640x360] [--samples 24] [--views 4] [--save x.blend] [--opts k=v,k=v]
  modes:  studio    neutral grey cyclorama, 4 views composed into one sheet  cr1_<asset>_studio.png
          sea       overcast exterior on the real sea (world.py sea + sky) off Easy Red  cr1_<asset>_sea.png
          interior  (lcvp) the well seen from the stern  cr1_lcvp_interior.png
          wn        (forts) emplacement with an MG42 crew from behind, looking down the bluff  cr1_wn_bluff.png
          site      (forts) a casemate at its strongpoint (--kind h677 --site WN72 --bearing 105)  cr1_h677_wn72.png
          beach     (land vehicles) on the sand above the waterline  cr1_<asset>_beach.png
"""
import os, sys, math, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'blender', 'lib'))
import bpy
import numpy as np
from mathutils import Vector
import ok
import hardsurf as hs

A = ok.args()
ASSET = A.get('asset', 'lcvp')
MODE = A.get('mode', 'studio')
LOD = A.get('lod', 'hero')
OUT = A.get('out', '/tmp/omaha/cr1')
RES = tuple(int(v) for v in A.get('res', '640x360').split('x'))
SAMPLES = int(A.get('samples', 24))
NV = int(A.get('views', 4))
OPTS = {}
for kv in (A.get('opts') or '').split(','):
    if '=' in kv:
        k, v = kv.split('=', 1)
        try:
            v = float(v) if '.' in v or v.lstrip('-').isdigit() else v
        except ValueError:
            pass
        OPTS[k] = v
os.makedirs(OUT, exist_ok=True)


def setup(res=RES, samples=SAMPLES):
    ok.reset()
    sc = bpy.context.scene
    ok.render_setup(res=res, samples=samples, preview=True, motion_blur=False, frames=(1, 48))
    sc.cycles.device = 'CPU'
    try:
        sc.view_settings.look = 'AgX - Base Contrast'
    except Exception:
        pass
    return sc


def studio_env(size=30.0, floor_rgb=(0.20, 0.20, 0.20)):
    """Neutral cyclorama + soft key / fill / rim lights + dim grey world."""
    w = bpy.data.worlds.new('studio'); bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.32, 0.33, 0.34, 1); bg.inputs['Strength'].default_value = 0.6
    mb = hs.MB()
    n = 48
    rings = [[(0, 0, 0)] * n] + [[(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), 0)
                                  for k in range(n)] for r in (size * 0.5, size * 2, size * 8)]
    mb.loft(rings, 'f', closed=True)
    fm = hs.paint('studio_floor', floor_rgb, 'mid', base='canvas', edge=0.0, streak=0.0, foul=False, mottle=0.03)
    cyc = mb.build('cyc', None, {'f': fm}, smooth=30)
    hs.init_state(cyc, dirt=0.0)

    def area(name, loc, tgt, energy, size_):
        ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.size = size_
        ob = bpy.data.objects.new(name, ld); bpy.context.scene.collection.objects.link(ob)
        ob.location = loc; ok.look_at(ob, tgt)
        return ob
    return cyc, area


def bbox(objs):
    lo = Vector((1e9, 1e9, 1e9)); hi = -lo
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type not in ('MESH', 'CURVE') or o.hide_render:
            continue
        if not o.visible_camera:
            continue
        for v in o.bound_box:
            p = o.matrix_world @ Vector(v)
            lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi


def sheet(paths, out, cols=2):
    imgs = []
    for p in paths:
        im = bpy.data.images.load(p)
        w, h = im.size
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        imgs.append(a)
        bpy.data.images.remove(im)
    h, w = imgs[0].shape[:2]
    rows = (len(imgs) + cols - 1) // cols
    S = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for i, a in enumerate(imgs):
        r, c = i // cols, i % cols
        S[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = a
    im = bpy.data.images.new('sheet', cols * w, rows * h, alpha=True)
    im.pixels = S.ravel()
    im.filepath_raw = out
    im.file_format = 'PNG'
    im.save()
    for p in paths:
        try:
            os.remove(p)
        except OSError:
            pass
    print('[preview] wrote', out)
    return out


# ====================================================================================================== assets
def build_asset(name, lod):
    """Return (objects, root) for any craft / fort asset name."""
    if name.startswith('fort:'):
        import forts
        kind = name[5:]
        r = forts.build(kind, lod=lod, **OPTS)
        return r
    import craft
    c = craft.build(name, lod=lod, **OPTS)
    return c


def studio(asset):
    sc = setup()
    t0 = time.time()
    c = build_asset(asset, LOD)
    root = c.root
    print(f'[preview] built {asset} in {time.time() - t0:.1f}s')
    lo, hi = bbox(c.objects)
    size = (hi - lo).length
    cyc, area = studio_env(size=max(8.0, size * 1.6))
    zfloor = lo.z
    cyc.location = (0.5 * (lo.x + hi.x), 0.5 * (lo.y + hi.y), zfloor)
    ctr = (lo + hi) * 0.5
    D = size
    area('key', (ctr.x + D * 0.9, ctr.y - D * 0.5, ctr.z + D * 0.9), ctr, 900 * (D / 6) ** 2, D * 0.6)
    area('fill', (ctr.x - D * 1.1, ctr.y - D * 0.6, ctr.z + D * 0.4), ctr, 280 * (D / 6) ** 2, D * 0.9)
    area('rim', (ctr.x - D * 0.2, ctr.y + D * 1.2, ctr.z + D * 0.8), ctr, 600 * (D / 6) ** 2, D * 0.5)
    views = [(35, 18), (145, 14), (250, 30), (325, 8)][:NV]
    if 'az' in A:
        views = [(float(a), float(e)) for a, e in (p.split(':') for p in A['az'].split(','))]
    paths = []
    if 'cam' in A:                                   # explicit camera(s) in the asset's root frame
        M = root.matrix_world
        for i, (cs, ts) in enumerate(zip(A['cam'].split(';'), A['tgt'].split(';'))):
            cl = M @ Vector([float(v) for v in cs.split(',')]); tl = M @ Vector([float(v) for v in ts.split(',')])
            sc.camera = ok.camera(f'camx{i}', cl, tl, lens=float(A.get('lens', 24)))
            p = os.path.join(OUT, f'_tmp_{asset.replace(":", "_")}_x{i}.png')
            ok.render_still(p)
            paths.append(p)
        views = []
    for i, (az, el) in enumerate(views):
        a, e = math.radians(az), math.radians(el)
        dist = D * float(A.get('dist', 1.5))
        cam_loc = ctr + Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))) * dist
        cam_loc.z = max(cam_loc.z, zfloor + 0.3)
        cam = ok.camera(f'cam{i}', cam_loc, ctr, lens=float(A.get('lens', 40)))
        sc.camera = cam
        p = os.path.join(OUT, f'_tmp_{asset.replace(":", "_")}_{i}.png')
        ok.render_still(p)
        paths.append(p)
    tag = A.get('tag', '')
    out = os.path.join(OUT, f'cr1_{asset.replace(":", "_")}{tag}_studio.png')
    sheet(paths, out, cols=2 if len(paths) > 1 else 1)


def sea(asset):
    """On the real sea off Easy Red at 06:40 (world.py sea + sky)."""
    import world, look, craft
    sc = setup()
    T = A.get('t', '06:40')
    s_, d_ = float(A.get('s', 600)), float(A.get('d', 700))      # shore coordinate s, distance seaward d (m)
    x, y = (float(v) for v in world.shore_xy(s_, d_))
    zs = world.sea_level(T)
    c = build_asset(asset, LOD)
    hdg = float(A.get('heading', 205.0))
    on_beach = MODE == 'beach'
    if on_beach:                                    # land vehicles: on the wet sand just above the waterline
        x, y = (float(v) for v in world.shore_xy(s_, float(world.waterline_distance(T)) - float(A.get('up_beach', 12))))
        zs = float(world.ground_z(x, y))
    craft.place(c, x, y, heading_deg=hdg, z=zs, pitch_deg=float(A.get('pitch', 0)), roll_deg=float(A.get('roll', 0)),
                afloat=not on_beach)
    if hasattr(c, 'proxy') and c.proxy is not None:
        craft.to_sea(c)
    L = c.info.get('length', 10)
    cd = float(A.get('camdist', max(14.0, L * 1.6)))
    caz = math.radians(float(A.get('camaz', 60)))       # camera azimuth relative to the craft heading
    h = math.radians(hdg)
    fwd = Vector((math.sin(h), math.cos(h), 0))
    side = Vector((math.cos(h), -math.sin(h), 0))
    tgt = Vector((x, y, zs + float(A.get('tz', L * 0.04 + 0.6))))
    cl = tgt + (fwd * math.cos(caz) + side * math.sin(caz)) * cd
    cl.z = zs + float(A.get('camh', max(2.0, L * 0.08)))
    cam = ok.camera('cam', cl, tgt, lens=float(A.get('lens', 45)))
    cam.data.clip_end = 60000
    world.build(camera=cam, t=T, lod='preview', parts=tuple(A.get('parts', 'terrain,sea,sky').split(',')),
                frames=(1, 1))
    hs.set_state([c.root], wet=float(A.get('wet', 0.5)))
    if 'parts' not in A:
        pass
    if 'nolook' not in A:
        look.setup(sc, preset='omaha')
    out = os.path.join(OUT, f'cr1_{asset.replace(":", "_")}{A.get("tag", "")}_{MODE}.png')
    ok.render_still(out, frame=1)


def interior():
    """LCVP well from the stern at 06:35, on the sea, ramp up then down (two frames into one sheet)."""
    import world, look, craft
    sc = setup()
    T = A.get('t', '06:36')
    x, y = (float(v) for v in world.shore_xy(float(A.get('s', -1400)), float(A.get('d', 300))))
    zs = world.sea_level(T)
    c = craft.build('lcvp', lod='hero', well_water=0.10)
    hdg = float(A.get('heading', 205.0))
    craft.place(c, x, y, heading_deg=hdg, z=zs, pitch_deg=-1.5)
    craft.to_sea(c)
    bpy.context.view_layer.update()
    M = c.root.matrix_world.copy()
    cam = ok.camera('cam', M @ Vector((0.30, -3.6, 2.02)), M @ Vector((0.0, 6.0, 0.05)), lens=float(A.get('lens', 24)))
    cam.data.clip_end = 60000
    world.build(camera=cam, t=T, lod='preview', parts=('terrain', 'sea', 'sky', 'obstacles'), frames=(1, 1))
    hs.set_state([c.root], wet=0.7)
    look.setup(sc, preset='omaha')
    paths = []
    for i, ang in enumerate((0.0, -98.0)):
        craft.set_ramp(c, ang)
        p = os.path.join(OUT, f'_tmp_int_{i}.png')
        ok.render_still(p, frame=1)
        paths.append(p)
    sheet(paths, os.path.join(OUT, 'cr1_lcvp_interior.png'), cols=1)


if __name__ == '__main__':
    t0 = time.time()
    if MODE == 'studio':
        for a in ASSET.split(','):
            studio(a)
    elif MODE in ('sea', 'beach'):
        sea(ASSET)
    elif MODE == 'interior':
        interior()
    elif MODE == 'wn':
        import forts_preview
        forts_preview.run(A, OUT)
    elif MODE == 'site':
        import forts_preview
        forts_preview.run_site(A, OUT)
    if 'save' in A:
        bpy.ops.wm.save_as_mainfile(filepath=A['save'])
    print(f'[preview] done in {time.time() - t0:.1f}s')
