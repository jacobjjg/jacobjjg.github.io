"""people_face.py - close-up face detail for people.py: eyelashes, eyebrow hair shells, eye-occlusion shells and the
tear-line meniscus, as ONE small skinned object per man (hero and mid LOD; crowds skip it).

README
  face_detail(name, V, coll, brow_mask, lod) -> mesh object (vertex groups = the mixamo weights, so it follows the
      face under the armature like the body).  Material slots: pe_lash, pe_brow, pe_eye_occ (all people_mat).
  Sourced: the lash strips are MakeHuman's CC0 eyelash helper geometry (helper-[lr]-eyelashes-1 lower /
      -2 upper, $OMAHA_CACHE/mpfb2/3dobjs/base.obj) with their skin weights.  Ours: the strand shading, the brow shell
      (body faces under the brow mask, lifted 0.7 mm), the occlusion cap (a spherical cap 0.35 mm outside each
      eyeball; per-vertex 'pe_occ' = how close the cap is to the lids -> soft contact shadow; 'pe_tear' = a 0.6 mm band
      where the LOWER lid meets the eye -> wet meniscus highlight).
"""
import bpy, math
import numpy as np
import people_body as pb
import people_cloth as pc
import people_mat as pm


def _tri(F):
    out = []
    for f in F:
        for k in range(1, len(f) - 1):
            out.append([f[0], f[k], f[k + 1]])
    return out


def _vn(P, T):
    T = np.asarray(T)
    n = np.zeros_like(P)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3):
        np.add.at(n, T[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def face_detail(name, V, coll, brow_mask, lod='hero'):
    B = pb.base_mesh()
    Wb, names = pb.weight_matrix()
    Ps, Ts, Ms, Ws, occ, tear, side_v, lt = [], [], [], [], [], [], [], []
    off = 0

    def add(P, T, mat, W, o=None, t=None, sd=None, lash_t=None):
        nonlocal off
        Ps.append(P); Ts.extend([[i + off for i in tr] for tr in T]); Ms.extend([mat] * len(T)); Ws.append(W)
        occ.append(np.zeros(len(P)) if o is None else o)
        tear.append(np.zeros(len(P)) if t is None else t)
        side_v.append(np.zeros(len(P)) if sd is None else sd)
        lt.append(np.zeros(len(P)) if lash_t is None else lash_t)
        off += len(P)

    # ---- eyelashes: MakeHuman helper strips; slightly curled up / out from the lid
    for k in ('helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2'):
        ii = B['vg'][k]
        loc = {int(v): j for j, v in enumerate(ii)}
        F = [[loc[i] for i in f] for f in B['f'] if all(i in loc for i in f)]
        P = V[ii].copy()
        ec = V[B['vg']['helper-l-eye' if '-l-' in k else 'helper-r-eye']].mean(0)
        d = np.linalg.norm(P - ec, axis=1)
        t = (d - d.min()) / max(1e-6, d.max() - d.min())          # 0 at the lid (root), 1 at the tips
        lower = k.endswith('-1')
        # 'pe_occ' marks lower lashes (sparser, shorter)
        add(P, _tri(F), 0, Wb[ii], o=np.full(len(P), 1.0 if lower else 0.0), lash_t=t)
    # ---- eyebrow hair shell: body faces under the brow mask, lifted along the normal
    body = set(B['vg']['body'].tolist())
    bm = brow_mask
    sel = [f for f in B['f'] if all(i in body for i in f) and min(bm[i] for i in f) > 0.08 and max(bm[i] for i in f) > 0.3]
    if sel:
        vids = sorted(set(i for f in sel for i in f))
        loc = {v: j for j, v in enumerate(vids)}
        T = _tri([[loc[i] for i in f] for f in sel])
        P = V[vids].copy()
        n = _vn(P, T)
        P = P + n * 0.0007
        add(P, T, 1, Wb[vids], o=bm[vids])          # 'pe_occ' carries the brow density here
    # ---- eye occlusion cap + tear meniscus
    skin = V[B['vg']['body']]
    for k, sd in (('helper-l-eye', 1.0), ('helper-r-eye', -1.0)):
        ii = B['vg'][k]
        c = V[ii].mean(0)
        R = float(np.linalg.norm(V[ii] - c, axis=1).mean()) + 0.00035
        nu, nv = (28, 14) if lod == 'hero' else (18, 9)
        P, T = [], []
        # cap over the front 75 degrees of the eye (facing -Y)
        for a in range(nv + 1):
            th = math.radians(78) * a / nv
            for b in range(nu):
                ph = 2 * math.pi * b / nu
                d = np.array([math.sin(th) * math.cos(ph), -math.cos(th), math.sin(th) * math.sin(ph)])
                P.append(c + d * R)
        P = np.array(P)
        P[0:nu] = c + np.array([0, -R, 0])
        for a in range(nv):
            for b in range(nu):
                i0 = a * nu + b; i1 = a * nu + (b + 1) % nu
                j0 = (a + 1) * nu + b; j1 = (a + 1) * nu + (b + 1) % nu
                T += [[i0, j0, j1], [i0, j1, i1]]
        # distance of each cap vertex to the nearest skin vertex near this eye (the lids)
        near = skin[np.linalg.norm(skin - c, axis=1) < 0.03]
        dmin = np.array([np.min(np.linalg.norm(near - p, axis=1)) for p in P])
        o = np.clip((0.0045 - dmin) / 0.0035, 0, 1) ** 1.3
        o = np.maximum(o, np.clip((P[:, 2] - c[2] - 0.3 * R) / (0.7 * R), 0, 1) * 0.45)      # upper lid shadow
        t = np.clip((0.0012 - dmin) / 0.0008, 0, 1) * (P[:, 2] < c[2] - 0.25 * R)
        W = np.tile(Wb[ii].mean(0), (len(P), 1))
        add(P, T, 2, W, o=o, t=t, sd=np.full(len(P), sd))
    P = np.vstack(Ps)
    T = np.array(Ts)
    W = np.vstack(Ws)
    ob = pc.make_mesh(name, P, T, coll, W=W, mat_idx=Ms, smooth=True,
                      attrs={'pe_occ': np.concatenate(occ), 'pe_tear': np.concatenate(tear), 'pe_lash_t': np.concatenate(lt)})
    for m in (pm.lash(), pm.brow(), pm.eye_occ()):
        ob.data.materials.append(m)
    ob['pe_part'] = 'face'
    ob.visible_shadow = False
    return ob
