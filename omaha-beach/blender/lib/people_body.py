"""people_body.py - MakeHuman (MPFB2, CC0) bodies and the shared skeleton for people.py.

README
  Provenance: MakeHuman / MPFB2 data, CC0 ($OMAHA_CACHE/mpfb2/LICENSE.md), as shipped inside the 'anny' 0.6.2 wheel
  on PyPI and unpacked by tools/fetch_assets.py.  The rig named 'mixamo' is MPFB2's own CC0 rig that only uses
  Mixamo-style bone NAMES; no Adobe / Mixamo asset is used.
  Sourced (CC0 MakeHuman / MPFB2 data, found through $OMAHA_CACHE, default ~/.cache/omaha-film):
    mpfb2/3dobjs/base.obj                     hm08 base mesh (19158 verts incl. helpers and joint cubes)
    mpfb2/targets/**.target.gz                shape targets ('index dx dy dz', decimetres, Y up)
    mpfb2/mesh_metadata/basemesh_vertex_groups.json   which vertices are body / helpers / joint cubes
    mpfb2/rigs/standard/rig.mixamo.json + weights.mixamo.json   skeleton placement and skin weights
  Interpolated / ours: the macro-target mixing (MakeHuman 1.1 MacroModifier rules re-implemented), random face/body
    detail targets with per-side asymmetry (+ a few one-sided targets), the final uniform scale to a sampled stature,
    the finger slimming (thin_fingers), the region masks (stubble, brows, scalp, lips).

  Skeleton decision: the MIXAMO-named rig (52 bones: mixamorig:Hips, Spine, Spine1, Spine2, Neck, Head, Left/Right
    Shoulder, Arm, ForeArm, Hand, 15 finger bones per hand, UpLeg, Leg, Foot, ToeBase).  Reasons: (1) the CMU clips in
    $OMAHA_CACHE/cmu-mocap/Animation/*.fbx use a 'Neo_' skeleton whose names map 1:1 onto it (Neo_Hips -> mixamorig:Hips,
    Neo_Spine2 -> mixamorig:Spine2 ...), so retargeting is a name map; (2) it has fingers (rifle grips) but no face rig
    (cheap for crowds of hundreds); (3) MPFB2 ships matching weights for every vertex, helpers included.
    BONE NAMES ARE A CONTRACT: see BONES below.  Rest pose = the MakeHuman A-pose (arms ~45 deg down), character faces -Y.

  API
    body_params(seed, kind_age=(18, 32), height=(1.74, 0.065)) -> dict   sampled shape parameters
    morph(params) -> np.ndarray (19158, 3) Blender metres, feet at z = 0
    build_body(name, verts, coll, lod) -> (mesh object, info)              skin/eyes/teeth mesh with vertex groups
    build_armature(name, verts, coll) -> armature object
    region_masks(...)  per-vertex masks used by the skin shader
"""
import bpy, bmesh, os, gzip, json, math, random
import numpy as np
from mathutils import Vector, Matrix

CACHE = os.environ.get('OMAHA_CACHE', os.path.expanduser('~/.cache/omaha-film'))
MPFB = os.path.join(CACHE, 'mpfb2')
P = 'mixamorig:'
BONES = [P + n for n in (
    'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
    'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
    'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase')]

_MEMO = {}


def _p(*a):
    return os.path.join(MPFB, *a)


# ------------------------------------------------------------------ source data
def base_mesh():
    """Parse base.obj ourselves (keeps the exact vertex order the targets and weights index)."""
    if 'base' in _MEMO:
        return _MEMO['base']
    V, VT, F, FT, FG = [], [], [], [], []
    g = None
    with open(_p('3dobjs', 'base.obj')) as fh:
        for line in fh:
            if line.startswith('v '):
                V.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('vt '):
                VT.append([float(x) for x in line.split()[1:3]])
            elif line.startswith('g '):
                g = line.split()[1].strip()
            elif line.startswith('f '):
                vs, ts = [], []
                for tok in line.split()[1:]:
                    p = tok.split('/')
                    vs.append(int(p[0]) - 1)
                    ts.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
                F.append(vs); FT.append(ts); FG.append(g)
    groups = json.load(open(_p('mesh_metadata', 'basemesh_vertex_groups.json')))
    vg = {k: np.concatenate([np.arange(a, b + 1) for a, b in r]) for k, r in groups.items()}
    out = dict(v=np.array(V, dtype=np.float64), vt=np.array(VT), f=F, ft=FT, fg=FG, vg=vg)
    _MEMO['base'] = out
    return out


def target(rel):
    """Load one .target.gz -> (indices, deltas) in MakeHuman units, memoised."""
    if rel in _MEMO:
        return _MEMO[rel]
    path = _p('targets', rel)
    with gzip.open(path, 'rt') as fh:
        txt = [l for l in fh.read().split('\n') if l and not l.startswith('#')]
    if not txt:
        r = (np.zeros(0, dtype=np.int64), np.zeros((0, 3)))
    else:
        a = np.array(' '.join(txt).split(), dtype=np.float64).reshape(-1, 4)
        r = (a[:, 0].astype(np.int64), a[:, 1:4])
    _MEMO[rel] = r
    return r


def target_catalogue():
    if 'cat' not in _MEMO:
        _MEMO['cat'] = json.load(open(_p('targets', 'target.json')))
    return _MEMO['cat']


# ------------------------------------------------------------------ parameters
def body_params(seed, age=(18, 32), height=(1.74, 0.065), ethnic=None):
    """Sample a male body.  Stature: US Army WWII inductees averaged about 5 ft 8 in (1.73 m), sd ~2.6 in."""
    r = random.Random(seed * 7919 + 13)
    a0, a1 = age
    yrs = min(a1, max(a0, r.triangular(a0, a1, a0 + (a1 - a0) * 0.3)))
    p = dict(seed=seed, age=yrs,
             height=min(1.88, max(1.60, r.gauss(*height))),
             muscle=min(0.85, max(0.42, r.gauss(0.62, 0.09))),    # trained infantry: above average tone
             weight=min(0.62, max(0.30, r.gauss(0.45, 0.07))),    # lean: rationed, marched, seasick
             proportions=r.uniform(0.45, 0.85),
             ethnic=ethnic or {'caucasian': r.uniform(0.80, 0.97)})
    rest = 1.0 - sum(p['ethnic'].values())
    if rest > 0:
        p['ethnic'].setdefault('african', rest * r.uniform(0.2, 0.5))
        p['ethnic'].setdefault('asian', 1.0 - sum(p['ethnic'].values()))
    # face / body detail: each category gets a small random value; faces are what make a crowd read as people
    det = {}
    cat = target_catalogue()
    sig = {'head': 0.35, 'nose': 0.45, 'chin': 0.4, 'mouth': 0.35, 'eyes': 0.3, 'ears': 0.4, 'cheek': 0.4,
           'forehead': 0.35, 'eyebrows': 0.35, 'neck': 0.25, 'torso': 0.15, 'arms': 0.12, 'legs': 0.1, 'hip': 0.1,
           'stomach': 0.12}
    for grp, s in sig.items():
        for c in cat.get(grp, {}).get('categories', []):
            nm = c['name']
            if 'measure' in nm and grp not in ('neck',):
                continue
            if r.random() < 0.65:
                det[(grp, nm)] = max(-1.0, min(1.0, r.gauss(0, s)))
    p['detail'] = det
    # asymmetry: real faces are not mirror images - each sided target gets its own amplitude per side, and a few
    # categories are pushed on one side only (our choice of +-30 % and 0.1-0.3; MakeHuman applies them symmetric)
    p['asym'] = {k: (1.0 + r.gauss(0, 0.3), 1.0 + r.gauss(0, 0.3)) for k in det}
    sided = [(g, c['name']) for g in ('nose', 'mouth', 'eyes', 'eyebrows', 'cheek', 'chin', 'ears')
             for c in cat.get(g, {}).get('categories', []) if c.get('has_left_and_right')]
    r.shuffle(sided)
    p['oneside'] = [(g, n, r.choice(('left', 'right')), r.uniform(-0.3, 0.3)) for g, n in sided[:6]]
    return p


def _age_weights(yrs):
    # MakeHuman age slider: 0.1875 = 11 y, 0.5 = 25 y, 1.0 = 90 y.
    v = 0.1875 + (yrs - 11) / 14.0 * 0.3125 if yrs < 25 else 0.5 + (yrs - 25) / 65.0 * 0.5
    if v < 0.5:
        child = (0.5 - v) / 0.3125 * 0.45      # damped: an 18-year-old infantryman has an adult frame (our choice)
        return {'child': child, 'young': 1 - child, 'old': 0.0}
    old = (v - 0.5) / 0.5
    return {'child': 0.0, 'young': 1 - old, 'old': old}


def _tri(v, lo, mid, hi):
    """MakeHuman 3-way split of a 0..1 slider (0.5 = average)."""
    if v < 0.5:
        return {lo: 1 - 2 * v, mid: 2 * v, hi: 0.0}
    return {lo: 0.0, mid: 2 - 2 * v, hi: 2 * v - 1}


def morph(p):
    """Base mesh + macro and detail targets -> Blender coordinates (metres, Z up, facing -Y, feet on z = 0)."""
    B = base_mesh()
    v = B['v'].copy()
    ages = _age_weights(p['age'])
    mus = _tri(p['muscle'], 'minmuscle', 'averagemuscle', 'maxmuscle')
    wts = _tri(p['weight'], 'minweight', 'averageweight', 'maxweight')
    h = (p['height'] - 1.60) / 0.30          # a 0..1 height-target slider; the exact stature is set by scaling below
    hts = {'maxheight': max(0.0, 2 * h - 1), 'minheight': max(0.0, 1 - 2 * h)}
    prp = {'idealproportions': max(0.0, 2 * p['proportions'] - 1), 'uncommonproportions': max(0.0, 1 - 2 * p['proportions'])}

    def add(rel, w):
        if w <= 1e-4:
            return
        try:
            i, d = target(rel)
        except FileNotFoundError:
            return
        if len(i):
            v[i] += d * w

    for a, aw in ages.items():
        if aw <= 0:
            continue
        for eth, ew in p['ethnic'].items():
            add(f'macrodetails/{eth}-male-{a}.target.gz', aw * ew)
        for mu, mw in mus.items():
            for we, ww in wts.items():
                base_w = aw * mw * ww
                if base_w <= 0:
                    continue
                add(f'macrodetails/universal-male-{a}-{mu}-{we}.target.gz', base_w)
                for hk, hw in hts.items():
                    add(f'macrodetails/height/male-{a}-{mu}-{we}-{hk}.target.gz', base_w * hw)
                if a != 'child' or True:
                    for pk, pw in prp.items():
                        add(f'macrodetails/proportions/male-{a}-{mu}-{we}-{pk}.target.gz', base_w * pw)
    cat = target_catalogue()
    for (grp, nm), val in p.get('detail', {}).items():
        c = next((c for c in cat[grp]['categories'] if c['name'] == nm), None)
        if c is None:
            continue
        op = c.get('opposites') or {}
        if c.get('has_left_and_right'):
            keys = ['positive-left', 'positive-right'] if val > 0 else ['negative-left', 'negative-right']
            am = p.get('asym', {}).get((grp, nm), (1.0, 1.0))
        else:
            keys = ['positive-unsided'] if val > 0 else ['negative-unsided']
            am = (1.0, 1.0)
        names = [(op.get(k), am[i] if i < len(am) else 1.0) for i, k in enumerate(keys) if op.get(k)]
        if not names and c.get('targets'):
            names = [(c['targets'][0], 1.0)] if val > 0 else []
        for n, a in names:
            add(f'{grp}/{n}.target.gz', abs(val) * max(0.0, a))
    for grp, nm, side, val in p.get('oneside', []):
        c = next((c for c in cat[grp]['categories'] if c['name'] == nm), None)
        if c is None:
            continue
        n = (c.get('opposites') or {}).get(('positive-' if val > 0 else 'negative-') + side)
        if n:
            add(f'{grp}/{n}.target.gz', abs(val))
    # MakeHuman (x, y up, z front) decimetres -> Blender (x, -z, y) metres
    out = np.empty_like(v)
    out[:, 0] = v[:, 0] * 0.1
    out[:, 1] = -v[:, 2] * 0.1
    out[:, 2] = v[:, 1] * 0.1
    body = B['vg']['body']
    zmin = out[body, 2].min()
    out[:, 2] -= zmin
    s = p['height'] / out[body, 2].max()      # stature measured to the crown of the bare head
    out *= s
    return out


def thin_fingers(verts, f=0.88):
    """MakeHuman hands read as 'sausage fingers' on lean young men: pull finger vertices toward their bone axis
    (radially, by f) - our correction, applied after morphing."""
    W, names = weight_matrix()
    J = joints(verts)
    fi = [j for j, n in enumerate(names) if 'Hand' in n and n[-1] in '123']
    if not fi:
        return verts
    wf = W[:, fi]
    tot = wf.sum(1)
    sel = np.nonzero(tot > 0.35)[0]
    v = verts.copy()
    for i in sel:
        j = fi[int(np.argmax(wf[i]))]
        h, t = (np.array(J[names[j]][0]), np.array(J[names[j]][1]))
        d = t - h
        L2 = float(d @ d)
        if L2 < 1e-10:
            continue
        u = min(1.2, max(-0.2, float((v[i] - h) @ d) / L2))
        c = h + d * u
        k = 1.0 - (1.0 - f) * min(1.0, (tot[i] - 0.35) / 0.4)
        v[i] = c + (v[i] - c) * k
    return v


# ------------------------------------------------------------------ mesh
KEEP_HELPERS = ('helper-l-eye', 'helper-r-eye', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue')


def build_body(name, verts, coll, smooth=True, hide=None):
    """The body mesh: skin + eyes + teeth/tongue (helpers kept) with UVs, material slots and mixamo vertex groups.
    Returns (object, info) where info['map'] maps base-mesh index -> new index (-1 if dropped)."""
    B = base_mesh()
    keep = np.zeros(len(verts), dtype=bool)
    keep[B['vg']['body']] = True
    part = np.zeros(len(verts), dtype=np.int8)          # 0 skin, 1 eye, 2 teeth, 3 tongue
    for k, code in (('helper-l-eye', 1), ('helper-r-eye', 1), ('helper-upper-teeth', 2), ('helper-lower-teeth', 2),
                    ('helper-tongue', 3)):
        keep[B['vg'][k]] = True
        part[B['vg'][k]] = code
    idx = np.full(len(verts), -1, dtype=np.int64)
    idx[keep] = np.arange(keep.sum())
    faces, fuv, fmat = [], [], []
    for f, ft in zip(B['f'], B['ft']):
        if hide is not None and all(hide[i] for i in f):
            continue
        if all(keep[i] for i in f):
            faces.append([int(idx[i]) for i in f])
            fuv.append(ft)
            fmat.append(int(part[f[0]]))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts[keep].tolist(), [], faces)
    uv = me.uv_layers.new(name='UVMap')
    lu = []
    for ft in fuv:
        lu.extend(ft)
    arr = B['vt'][np.array(lu)].reshape(-1)
    uv.data.foreach_set('uv', arr.astype(np.float32))
    me.polygons.foreach_set('material_index', np.array(fmat, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(faces), dtype=bool) if smooth else np.zeros(len(faces), dtype=bool))
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    assign_weights(ob, idx)
    return ob, dict(map=idx, keep=keep, part=part)


def skin_weights():
    if 'w' not in _MEMO:
        _MEMO['w'] = json.load(open(_p('rigs', 'standard', 'weights.mixamo.json')))['weights']
    return _MEMO['w']


def weight_matrix():
    """(19158, nbones) dense weights in BONE_ORDER order (memoised)."""
    if 'W' in _MEMO:
        return _MEMO['W'], _MEMO['Wn']
    w = skin_weights()
    names = sorted(w.keys())
    W = np.zeros((len(base_mesh()['v']), len(names)), dtype=np.float32)
    for j, n in enumerate(names):
        a = np.array(w[n])
        W[a[:, 0].astype(int), j] = a[:, 1]
    s = W.sum(1, keepdims=True)
    W = np.where(s > 0, W / np.maximum(s, 1e-9), W)
    _MEMO['W'], _MEMO['Wn'] = W, names
    return W, names


def assign_weights(ob, idx_map, src_idx=None, W=None):
    """Create mixamo vertex groups on ob. idx_map: base index -> ob vertex index (or -1).
    W/src_idx: optional explicit (n_ob_verts, nbones) matrix instead."""
    Wb, names = weight_matrix()
    groups = [ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n) for n in names]
    if W is None:
        base_i = np.nonzero(idx_map >= 0)[0]
        W = np.zeros((len(ob.data.vertices), len(names)), dtype=np.float32)
        W[idx_map[base_i]] = Wb[base_i]
    for j, g in enumerate(groups):
        col = W[:, j]
        nz = np.nonzero(col > 1e-4)[0]
        if len(nz) == 0:
            continue
        # group by value is slow; add per vertex (fast enough: ~30k calls)
        for vi in nz.tolist():
            g.add([vi], float(col[vi]), 'REPLACE')
    return W


# ------------------------------------------------------------------ skeleton
def rig_def():
    if 'rig' not in _MEMO:
        _MEMO['rig'] = json.load(open(_p('rigs', 'standard', 'rig.mixamo.json')))['bones']
    return _MEMO['rig']


def _locate(spec, verts):
    B = base_mesh()
    st = spec['strategy']
    if st == 'CUBE':
        return verts[B['vg'][spec['cube_name']]].mean(0)
    if st == 'MEAN':
        return verts[np.array(spec['vertex_indices'])].mean(0)
    if st == 'VERTEX':
        return verts[spec['vertex_index']]
    return np.array(spec['default_position'])


def joints(verts):
    """Bone name -> (head, tail) in Blender metres for this morphed body."""
    out = {}
    for n, b in rig_def().items():
        out[n] = (Vector(_locate(b['head'], verts)), Vector(_locate(b['tail'], verts)))
    return out


def build_armature(name, verts, coll):
    J = joints(verts)
    R = rig_def()
    arm = bpy.data.armatures.new(name)
    arm.display_type = 'STICK'
    ob = bpy.data.objects.new(name, arm)
    coll.objects.link(ob)
    vl = bpy.context.view_layer
    prev = vl.objects.active
    vl.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for n, b in R.items():
        e = eb.new(n)
        e.head, e.tail = J[n]
        if (e.tail - e.head).length < 1e-4:
            e.tail = e.head + Vector((0, 0, 0.02))
    for n, b in R.items():
        e = eb[n]
        if b.get('parent'):
            e.parent = eb[b['parent']]
            e.use_connect = bool(b.get('use_connect')) and (eb[b['parent']].tail - e.head).length < 1e-4
        e.roll = b.get('roll', 0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    vl.objects.active = prev
    return ob, J


# ------------------------------------------------------------------ region masks (per vertex, for the skin shader)
def region_masks(verts, J=None):
    """Per-vertex skin masks (base-mesh indexing): stubble, scalp, brow, red, socket.  Frame: relative to the centre
    between the eyeballs (helper-l/r-eye); measured on the hm08 head: nose tip at (0, -0.045, -0.043), crown ~+0.10,
    ears at |x| ~0.07, y ~+0.05; face surface at eye level y ~ -0.02."""
    B = base_mesh()
    v = verts
    n = len(v)
    le = v[B['vg']['helper-l-eye']].mean(0)
    re = v[B['vg']['helper-r-eye']].mean(0)
    ec = (le + re) / 2
    rel = v - ec
    x, y, z = rel[:, 0], rel[:, 1], rel[:, 2]
    ax = np.abs(x)

    def ss(a, b, t):
        t = np.clip((t - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)

    on_head = (z > -0.24) & (np.linalg.norm(rel * [1, 1, 0.8], axis=1) < 0.25)
    # beard: below a line from the nose base (z -0.052 at centre) rising to the ear (z -0.012 at |x| 0.065)
    ztop = np.where(ax < 0.022, -0.052, -0.058 + (ax - 0.022) * 1.05)
    stub = ss(ztop + 0.006, ztop - 0.006, z) * ss(0.055, 0.035, y) * on_head
    # down the throat to just above the Adam's apple; not the back of the neck
    stub *= ss(-0.175, -0.150, z) * np.where(z < -0.10, ss(0.02, -0.01, y), 1.0)
    # brows: an arched band 1.0-2.4 cm above each eyeball centre
    brow = np.zeros(n)
    for c in (le, re):
        d = v - c
        dx = (d[:, 0] * np.sign(c[0]))           # + = outward
        arch = 0.014 + 0.006 * np.exp(-((dx - 0.004) / 0.012) ** 2) - 0.004 * ss(0.012, 0.028, dx)
        brow = np.maximum(brow, ss(arch - 0.004, arch, d[:, 2]) * ss(arch + 0.007, arch + 0.003, d[:, 2]) *
                          ss(-0.026, -0.016, dx) * ss(0.030, 0.020, dx) * ss(0.02, 0.0, d[:, 1]))
    # scalp: the GI 'back and sides' cut - hairline ~6 cm above the eyes at the front, above the ears at the side,
    # high on the nape at the back
    sc = np.maximum.reduce([ss(0.050, 0.068, z) * ss(-0.06, -0.03, y),
                            ss(0.035, 0.065, y) * ss(-0.005, 0.02, z),
                            ss(0.095, 0.125, y) * ss(-0.085, -0.06, z)]) * on_head
    sc *= ss(0.03, 0.0, np.where(z > 0, 0, -z) * ss(0.065, 0.075, ax))   # not on the ears
    ears = ss(0.060, 0.068, ax) * ss(-0.06, -0.035, z) * ss(0.03, 0.005, z) * ss(-0.01, 0.01, y) * on_head
    sc *= (1 - ears)
    red = ss(0.022, 0.004, np.linalg.norm(rel - np.array([0, -0.040, -0.038]), axis=1)) * 0.9
    for sx in (-1, 1):
        red = np.maximum(red, ss(0.032, 0.0, np.linalg.norm(rel - np.array([sx * 0.040, -0.012, -0.040]), axis=1)) * 0.55)
    red = np.maximum(red, ears * 0.8)
    sock_ = np.zeros(n)
    for c in (le, re):
        sock_ = np.maximum(sock_, ss(0.030, 0.014, np.linalg.norm(v - c, axis=1)))
    return dict(stubble=np.clip(stub, 0, 1), brow=np.clip(brow, 0, 1), scalp=np.clip(sc, 0, 1), red=np.clip(red, 0, 1),
                socket=sock_, eye_c=ec, eye_l=le, eye_r=re)
