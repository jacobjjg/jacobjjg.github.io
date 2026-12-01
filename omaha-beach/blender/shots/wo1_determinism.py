"""Regression test for the world continuity contract (world_props README): instance placement and per-item look must
not depend on the focus, radius or camera.  Builds obstacles, shingle, plants and trees twice (two foci / two cameras)
and compares every item the two builds share.  Exit code 1 on any difference.

  OMAHA_CACHE=... python wo1_determinism.py
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import numpy as np
import ok, world, world_props as wp

ok.reset()


def inst(ob):
    me = ob.data
    P = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    out = {}
    for nm in ('proto', 'rot', 'scale', 'sway'):
        a = me.attributes.get(nm)
        if a is None:
            continue
        w = 3 if a.data_type == 'FLOAT_VECTOR' else 1
        v = np.zeros(len(a.data) * w); a.data.foreach_get('vector' if w == 3 else 'value', v)
        out[nm] = v.reshape(-1, w)
    return P, out


def compare(label, A, B, tol=1e-4):
    PA, oa = inst(A); PB, ob = inst(B)
    ka = {tuple(np.round(p, 3)): i for i, p in enumerate(PA)}
    shared = diff = 0
    for j, p in enumerate(PB):
        i = ka.get(tuple(np.round(p, 3)))
        if i is None:
            continue
        shared += 1
        if any(not np.allclose(oa[k][i], ob[k][j], atol=tol) for k in oa):
            diff += 1
    print(f'{label}: A {len(PA)} B {len(PB)} shared {shared} differing {diff}')
    return shared, diff


fails = 0
x0, y0 = world.shore_xy(400, 10); x0, y0 = float(x0), float(y0)
# obstacles: two foci 300 m apart
s, d = compare('obstacles', wp.build_obstacles((x0, y0), 600, 'preview'), wp.build_obstacles((x0 + 300, y0), 600, 'preview'))
fails += (d > 0) or (s == 0)
# shingle: 1 m focus shift
s, d = compare('shingle', wp.build_shingle((x0, y0), 6, 'preview'), wp.build_shingle((x0 + 1, y0), 6, 'preview'))
fails += (d > 0) or (s == 0)
# shingle and plants: two different cameras looking at overlapping ground
c1 = ok.camera('c1', (x0, y0 + 10, 1.6), (x0 - 20, y0 - 5, 0.5), lens=30)
c2 = ok.camera('c2', (x0 + 6, y0 + 12, 2.0), (x0 - 10, y0 - 8, 0.0), lens=24)
v1 = wp.View(camera=c1, frames=(1, 1)); v2 = wp.View(camera=c2, frames=(1, 1))
s, d = compare('shingle (cameras)', wp.build_shingle(view=v1), wp.build_shingle(view=v2))
fails += (d > 0) or (s == 0)
xb, yb = world.shore_xy(-800, -120); xb, yb = float(xb), float(yb)
s, d = compare('vegetation', wp.build_vegetation((xb, yb), 60, 'preview'), wp.build_vegetation((xb + 25, yb), 60, 'preview'))
fails += (d > 0) or (s == 0)
xt, yt = world.shore_xy(0, -900); xt, yt = float(xt), float(yt)
s, d = compare('trees', wp.build_trees((xt, yt), 700, 'preview'), wp.build_trees((xt + 400, yt), 700, 'preview'))
fails += (d > 0) or (s == 0)
print('DETERMINISM', 'FAIL' if fails else 'PASS')
sys.exit(1 if fails else 0)
