"""craft_tests.py - smoke / regression tests for blender/lib/craft*.py and forts*.py (round 2).

    OMAHA_CACHE=... /opt/bpy311/bin/python tools/craft_tests.py -- [--only smoke,lod,dims,overlap,det] [--kinds a,b]

  smoke    every craft and fort kind builds at hero / mid / far (vertex counts, time)
  lod      vertex counts strictly increase far < mid < hero for every kind (the LOD switch is real)
  dims     built hull length / beam (hull proxy, i.e. without guns, booms and gangways) within 2 % of the documented
           LOA / beam (forces.json figures in the builders' info)
  overlap  no two vehicles aboard a multi-vehicle load intersect (BVH), e.g. the LCT Mk 5 with 4-5 tanks
  det      damage geometry is identical in two separate processes (spawns itself twice)
Exit code 1 if any check fails.
"""
import sys, os, time, json, hashlib, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, '..', 'blender', 'lib')
sys.path.insert(0, LIB)
import bpy
from mathutils import Vector
import ok
import craft, forts

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
A = {}
for i, a in enumerate(argv):
    if a.startswith('--'):
        A[a[2:]] = argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith('--') else '1'
ONLY = set((A.get('only') or 'smoke,lod,dims,overlap,det').split(','))
KINDS = set(A['kinds'].split(',')) if A.get('kinds') else None
FAIL = []


def mesh_verts(objs, evaluated=False):
    n = 0
    dg = bpy.context.evaluated_depsgraph_get() if evaluated else None
    for o in objs:
        if o.type != 'MESH' or o.hide_render:
            continue
        if evaluated:
            e = o.evaluated_get(dg)
            n += len(e.data.vertices)
        else:
            n += len(o.data.vertices)
    return n


def digest(objs):
    h = hashlib.md5()
    for o in sorted(objs, key=lambda o: o.name):
        if o.type == 'MESH':
            co = [0.0] * (len(o.data.vertices) * 3)
            o.data.vertices.foreach_get('co', co)
            h.update(o.name.encode())
            h.update(str([round(c, 4) for c in co]).encode())
    return h.hexdigest()


# ------------------------------------------------------------------------------------------------ smoke + lod
counts = {}
if ONLY & {'smoke', 'lod'}:
    for mod, ks in (('craft', craft.kinds()), ('forts', forts.kinds())):
        m = craft if mod == 'craft' else forts
        for k in ks:
            if KINDS and k not in KINDS:
                continue
            for lod in ('far', 'mid', 'hero'):
                ok.reset()
                t = time.time()
                try:
                    c = m.build(k, lod=lod)
                    bpy.context.view_layer.update()
                    nv = mesh_verts(c.objects, evaluated=True)
                    counts[(mod, k, lod)] = nv
                    print(f'SMOKE {mod}:{k}:{lod} objs={len(c.objects)} verts(eval)={nv} t={time.time() - t:.1f}s '
                          f'root={c.root.name}', flush=True)
                except Exception as e:
                    import traceback
                    traceback.print_exc()
                    FAIL.append(f'smoke {mod}:{k}:{lod} {e!r}')
    if 'lod' in ONLY:
        for (mod, k, lod), nv in counts.items():
            if lod != 'hero':
                continue
            f_, m_ = counts.get((mod, k, 'far')), counts.get((mod, k, 'mid'))
            okk = f_ is not None and m_ is not None and f_ < m_ < nv
            print(f'LOD {mod}:{k} far={f_} mid={m_} hero={nv} {"ok" if okk else "FAIL"}')
            if not okk:
                FAIL.append(f'lod {mod}:{k} far={f_} mid={m_} hero={nv}')

# ------------------------------------------------------------------------------------------------ dims
if 'dims' in ONLY:
    for k in ('lcvp', 'lca', 'lct5', 'lci', 'destroyer', 'texas', 'transport', 'dukw', 'lcm3'):
        if k not in craft.kinds() or (KINDS and k not in KINDS):
            continue
        ok.reset()
        c = craft.build(k, lod='mid', **({'tanks': 0} if k == 'lct5' else {}))
        bpy.context.view_layer.update()
        src = c.proxy if c.proxy is not None else None
        objs = [src] if src is not None else [o for o in c.objects if o.type == 'MESH' and o.visible_camera]
        lo = Vector((1e9,) * 3); hi = -lo
        for o in objs:
            for v in o.data.vertices:
                p = c.root.matrix_world.inverted() @ (o.matrix_world @ v.co)
                lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
        L, B = hi.y - lo.y, hi.x - lo.x
        Li, Bi = c.info.get('length'), c.info.get('beam')
        okL = abs(L - Li) / Li < 0.02
        okB = abs(B - Bi) / Bi < 0.02
        print(f'DIMS {k:10s} L={L:7.2f} (doc {Li})  B={B:6.2f} (doc {Bi})  {"ok" if okL and okB else "FAIL"}')
        if not (okL and okB):
            FAIL.append(f'dims {k} L={L:.2f}/{Li} B={B:.2f}/{Bi}')

# ------------------------------------------------------------------------------------------------ overlap
if 'overlap' in ONLY:
    import bmesh
    from mathutils.bvhtree import BVHTree
    for kind, kw in (('lct5', dict(tanks=4, tank_kind='sherman_wading')), ('lct5', dict(tanks=5, tank_kind='sherman')),
                     ('lct5', dict(tanks=4, tank_kind='sherman_dozer')), ('lct5', dict(tanks=2, tank_kind='sherman_dd')),
                     ('lct5', dict(config='A'))):
        ok.reset()
        c = craft.build(kind, lod='mid', **kw)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        groups = {}
        for i in range(6):
            r = c.parts.get(f'tank{i}')
            if r is None:
                continue
            bms = bmesh.new()
            stack = list(r.children)
            while stack:
                o = stack.pop()
                stack.extend(o.children)
                if o.type == 'MESH' and o.visible_camera and not o.hide_render:
                    bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
                    me = bpy.data.meshes.new('_t'); bm.to_mesh(me); bm.free()
                    bms.from_mesh(me); bpy.data.meshes.remove(me)
            groups[f'tank{i}'] = BVHTree.FromBMesh(bms)
            bms.free()
        names = sorted(groups)
        bad = 0
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                ov = groups[names[i]].overlap(groups[names[j]])
                if ov:
                    bad += 1
                    print('OVERLAP', kind, kw, names[i], names[j], len(ov))
        print(f'OVERLAP {kind} {kw} tanks={len(names)} slots={c.info.get("tank_slots")} {"ok" if not bad else "FAIL"}')
        if bad:
            FAIL.append(f'overlap {kind} {kw}')

# ------------------------------------------------------------------------------------------------ determinism
if 'det' in ONLY and not A.get('child'):
    outs = []
    for i in range(2):
        r = subprocess.run([sys.executable, os.path.abspath(__file__), '--', '--only', 'detchild', '--child', '1'],
                           capture_output=True, text=True, env=dict(os.environ, PYTHONHASHSEED=str(17 + i * 1000)))
        d = [l for l in r.stdout.splitlines() if l.startswith('DET ')]
        if not d:
            print('[det] child failed:', r.returncode, (r.stderr or r.stdout)[-1500:])
        outs.append(d)
    same = outs[0] == outs[1] and len(outs[0]) > 0
    for l in outs[0]:
        print(l)
    print(f'DETERMINISM two processes {"identical" if same else "DIFFER"}')
    if not same:
        FAIL.append('determinism')
if 'detchild' in ONLY:
    for k, st in (('h677', 'collapsed'), ('h669', 'cracked'), ('tobruk_r35', 'collapsed'), ('mg_pit', 'intact')):
        ok.reset()
        f = forts.build(k, lod='hero', damage=st)
        print('DET', k, st, digest(f.objects))
    for k in ('lcvp', 'sherman_dd', 'lct5'):
        ok.reset()
        c = craft.build(k, lod='mid')
        print('DET', k, digest(c.objects))

print('RESULT', 'FAIL' if FAIL else 'PASS', json.dumps(FAIL))
sys.exit(1 if FAIL else 0)
