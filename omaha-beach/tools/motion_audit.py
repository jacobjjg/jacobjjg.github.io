"""motion_audit.py - numeric checks of a saved crowd (.blend written by blender/shots/mo1_crowd_test.py --save):

  OMAHA_CACHE=... /opt/bpy311/bin/python tools/motion_audit.py -- FILE.blend [--prefix mo1_] [--f0 1 --f1 120]

  * stance-foot slide: horizontal speed (m/s) of the LOWER toe while it is down (within 5 mm of the other toe's
    height or lower, vertical speed < 0.3 m/s), per action and separately inside the NLA cross-fades;
  * foot penetration: toe / ankle height above the analytic terrain (the crowd test's ground_z) - min and 5th pct;
  * root z kinks: |d2z/df2| of the armature object's z outside the deck -> sea-bed drops (cm / frame^2).
The terrain must match the shot's: --terrain mo1 (default) is mo1_crowd_test.ground_z.
"""
import sys, math
import numpy as np
sys.path.insert(0, __file__.rsplit('/tools/', 1)[0] + '/blender/lib')
import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
path = argv[0]
opt = dict(zip(argv[1::2], argv[2::2]))
PREFIX = opt.get('--prefix', 'mo1_')
F0, F1 = int(opt.get('--f0', 1)), int(opt.get('--f1', 120))
bpy.ops.wm.open_mainfile(filepath=path)
import people_body as pb
P = pb.P


def ground_z(x, y):
    z = -0.04 * y - 0.25
    z += 0.22 * math.exp(-((y - 7.5) / 2.2) ** 2)
    z -= 0.22 * math.exp(-((y - 3.5) / 1.3) ** 2)
    z += 0.05 * math.sin(x * 0.37) * math.sin(y * 0.21)
    return z


sc = bpy.context.scene
arms = sorted([o for o in bpy.data.objects if o.type == 'ARMATURE' and o.name.startswith(PREFIX)], key=lambda o: o.name)
F = list(range(F0, F1 + 1))
D = {a.name: {k: [] for k in ('lt', 'rt', 'la', 'ra', 'root')} for a in arms}
for f in F:
    sc.frame_set(f)
    for a in arms:
        M = a.matrix_world
        pbs = a.pose.bones
        for k, b in (('lt', 'LeftToeBase'), ('rt', 'RightToeBase'), ('la', 'LeftFoot'), ('ra', 'RightFoot')):
            D[a.name][k].append(tuple(M @ pbs[P + b].head))
        D[a.name]['root'].append(tuple(M.translation))


def active(a, f):
    """(name of the top action strip, in a cross-fade?) ignoring the foot-lock track."""
    top, blend = None, False
    for tr in a.animation_data.nla_tracks:
        if tr.name.startswith('zz_'):
            continue
        for st in tr.strips:
            if st.frame_start <= f < st.frame_end or (st.extrapolation == 'HOLD_FORWARD' and f >= st.frame_end):
                if st.frame_start <= f < st.frame_start + st.blend_in:
                    blend = True
                if st.frame_start <= f:
                    top = tr.name[3:]
    return top, blend


stat = {}
for a in arms:
    d = {k: np.array(v) for k, v in D[a.name].items()}
    for side in ('l', 'r'):
        t = d[side + 't']
        o = d[('r' if side == 'l' else 'l') + 't']
        an = d[side + 'a']
        g = np.array([ground_z(x, y) for x, y, _ in t])
        go = np.array([ground_z(x, y) for x, y, _ in o])
        ga = np.array([ground_z(x, y) for x, y, _ in an])
        h, ho = t[:, 2] - g, o[:, 2] - go
        ha = an[:, 2] - ga
        v = np.r_[0, np.linalg.norm(np.diff(t[:, :2], axis=0), axis=1) * 24]
        vz = np.r_[0, np.abs(np.diff(t[:, 2])) * 24]
        for i, f in enumerate(F):
            if i == 0:
                continue
            nm, bl = active(a, f)
            if nm is None or (h[i] > 0.5 and ho[i] > 0.5):
                continue                         # in the craft (deck above the sea bed) / not started
            key = nm + (' [blend]' if bl else '')
            S = stat.setdefault(key, dict(v=[], h=[], ha=[]))
            S['h'].append(h[i])
            S['ha'].append(ha[i])
            if h[i] <= ho[i] + 0.005 and vz[i] < 0.3:
                S['v'].append(v[i])
print('men', len(arms), 'frames', F0, F1)
print('%-28s %6s %8s %8s %8s %8s %8s' % ('action', 'n', 'v_p50', 'v_p90', 'toe_min', 'toe_p5', 'ank_min'))
allv, allvb = [], []
for k in sorted(stat):
    V, H, HA = np.array(stat[k]['v']), np.array(stat[k]['h']), np.array(stat[k]['ha'])
    if len(V) < 5:
        continue
    (allvb if '[blend]' in k else allv).extend(V.tolist())
    print('%-28s %6d %8.2f %8.2f %8.3f %8.3f %8.3f' % (k, len(V), np.percentile(V, 50), np.percentile(V, 90), H.min(),
                                                     np.percentile(H, 5), HA.min()))
if allv:
    print('ALL steady: v_p50 %.3f v_p90 %.3f' % (np.percentile(allv, 50), np.percentile(allv, 90)))
if allvb:
    print('ALL blends: v_p50 %.3f v_p90 %.3f' % (np.percentile(allvb, 50), np.percentile(allvb, 90)))
# root z kinks
cnt = []
for a in arms:
    zz = np.array(D[a.name]['root'])[:, 2]
    acc = np.abs(np.diff(zz, 2))
    bad = np.zeros(len(acc), bool)
    for i in range(len(acc)):
        if abs(zz[min(len(zz) - 1, i + 8)] - zz[max(0, i - 6)]) > 0.25:
            bad[i] = True
    # landings off the ramp / gunwale and falls are real impacts, not step-rate pops: report them apart
    for i in range(len(acc)):
        nm, _bl = active(a, F[i + 1])
        if nm in ('ramp_exit', 'over_the_side', 'hit_on_ramp', 'hit_in_water', 'boat_crouch_idle', 'boat_seated_idle',
                  'walk_crouched') or (nm or '').startswith('hit_') or (nm or '') == 'dive_prone':
            bad[i] = True
    a2 = acc[~bad]
    cnt.append((int((a2 > 0.01).sum()), float(a2.max()) if len(a2) else 0.0, a.name))
cnt.sort(reverse=True)
print('root z (locomotion, outside drops / landings / falls): men with |d2z| > 1 cm/frame^2: %d of %d; worst %s' % (
    sum(1 for c in cnt if c[0]), len(cnt), [(c[0], round(c[1], 3), c[2][:16]) for c in cnt[:4]]))
