"""motion_tests.py - regression tests for blender/lib/motion*.py (no rendering).

  OMAHA_CACHE=... /opt/bpy311/bin/python tools/motion_tests.py [-- --only nla,bank,carry,det]

  nla    motion.play(): a strip that overlaps an earlier one goes to a new track and must NOT show before its start
         (the old HOLD-on-every-new-track bug showed a frame-40 dive at frame 1).
  bank   huddle_shingle: every variant touches both the flat and the 30 deg face (clearance < 3 cm), nothing
         under either surface (> -1 cm).
  carry  carry_wounded: the casualty's trunk rests on the carrier (needed push between -3 cm and +1 cm along the
         carrier's back normal: touching, no gap, no interpenetration).
  det    determinism across processes: a small crowd (LCVP + LCA boat team, foot lock on) is built twice in fresh
         processes with different PYTHONHASHSEED; every action / root / foot-lock key must be bit-identical.
"""
import sys, os, subprocess, hashlib, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'blender', 'lib'))
import bpy
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = dict(zip(argv[0::2], argv[1::2])) if argv and argv[0].startswith('--') else {}
ONLY = opt.get('--only', 'nla,bank,carry,det').split(',')
CHILD = opt.get('--child')
results = []


def check(name, ok, info=''):
    results.append((name, bool(ok), info))
    print(('PASS ' if ok else 'FAIL ') + name + (' - ' + info if info else ''), flush=True)


def child_build():
    """Build a small crowd and print a digest of every key (runs in a fresh process)."""
    import ok as okl, motion
    okl.reset()

    def gz(x, y):
        return -0.04 * y - 0.25 + 0.05 * math.sin(x * 0.37) * math.sin(y * 0.21)
    groups = [dict(count=6, seed=1, kinds={'us_116_rifleman': 0.7, 'us_bar_gunner': 0.3},
                   lcvp=dict(pos=(0.0, 9.0), heading=0.0, deck_z=0.35, exit=-150, row_gap=20), path=[(0.0, -40.0)],
                   seq=[dict(act='auto', until_s=16.0), dict(act='dive_prone'), dict(act='prone_fire', frames=999)],
                   fall=dict(zones=dict(deep=0.2, sand=0.3)), speed_spread=0.1),
              dict(count=5, seed=2, boat_team=True, lcvp=dict(type='lca', pos=(6.0, 9.0), heading=0.0, deck_z=0.4,
                                                               exit=-120), path=[(6.0, -40.0)],
                   seq=[dict(act='auto', until_s=30.0)], fatigue=0.6, speed_spread=0.1)]
    res = motion.crowd(dict(name='det', groups=groups), coll=okl.collection('crowd'), ground_z=gz, water_z=0.0,
                       frames=(1, 40), preroll=220, lod='crowd')
    h = hashlib.sha256()
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        for lay in act.layers:
            for st in lay.strips:
                for cb in st.channelbags:
                    for fc in sorted(cb.fcurves, key=lambda c: (c.data_path, c.array_index)):
                        co = np.empty(len(fc.keyframe_points) * 2)
                        fc.keyframe_points.foreach_get('co', co)
                        h.update(act.name.encode() + fc.data_path.encode() + bytes([fc.array_index]) + co.tobytes())
    print('DIGEST', h.hexdigest(), len(bpy.data.actions))


if CHILD:
    child_build()
    sys.exit(0)

import ok as okl, people, motion, motion_core as mc, motion_lib as ml

if 'nla' in ONLY:
    okl.reset()
    ad_ = bpy.data.armatures.new('A')
    arm = bpy.data.objects.new('A', ad_)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    b = ad_.edit_bones.new('b')
    b.tail = (0, 0, 1)
    bpy.ops.object.mode_set(mode='OBJECT')

    def mk(name, val):
        a = bpy.data.actions.new(name)
        sl = a.slots.new(id_type='OBJECT', name='Rig')
        st = a.layers.new('L').strips.new(type='KEYFRAME')
        fc = st.channelbags.new(sl).fcurves.new('pose.bones["b"].location', index=0)
        fc.keyframe_points.insert(1, val)
        fc.keyframe_points.insert(30, val)
        return a
    s = {'armature': arm}
    motion.play(s, mk('run', 1.0), start=1, repeat=2)
    motion.play(s, mk('dive', 5.0), start=40)
    vals = {}
    for f in (5, 20, 39, 45, 70):
        bpy.context.scene.frame_set(f)
        vals[f] = round(arm.pose.bones['b'].location.x, 3)
    check('nla: earlier frames keep the earlier strip', vals[5] == 1.0 and vals[39] == 1.0, str(vals))
    check('nla: the later strip plays from its start and holds', vals[45] == 5.0 and vals[70] == 5.0, str(vals))

if 'bank' in ONLY:
    okl.reset()
    s = people.make_soldier('us_116_rifleman', 21, lod='mid', pose=None)
    rc = mc.rc_for(s)
    for v in range(3):
        g = ml.GENERATORS['huddle_shingle'](rc, v, 5)
        worst = []
        for f in (1, 37, 73, 109):
            P, _x = mc.solve(rc, g['spec'](f))
            worst.append(mc.bank_gap(rc, P, g['spec'](f)['bank']))
        face = [w[0] for w in worst]
        flat = [w[1] for w in worst]
        check(f'bank: huddle_shingle var {v} lies against face and flat',
              all(-0.01 < x < 0.03 for x in face + flat), f'face {np.round(face, 3).tolist()} flat {np.round(flat, 3).tolist()}')

if 'carry' in ONLY:
    okl.reset()
    import motion_acts as ma
    a = people.make_soldier('us_116_rifleman', 31, lod='mid', pose=None)
    b = people.make_soldier('us_116_rifleman', 38, lod='mid', pose=None)
    ra, rb = mc.rc_for(a), mc.rc_for(b)
    g = ma.PAIRS['carry_wounded'](ra, rb, 0, 3)
    pushes = []
    tb = np.isin(rb.pidx, [rb.pb_names.index(mc.P_ + n) for n in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head')])
    ta = np.isin(ra.pidx, [ra.pb_names.index(mc.P_ + n) for n in ('Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
                                                                    'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm')])
    for f in (1.0, 9.0, 17.0, 25.0):
        PA, _x = mc.solve(ra, g['specs'][0](f))
        PB, _x = mc.solve(rb, g['specs'][1](f))
        Rc = PA[mc.P_ + 'Spine2'].to_3x3() @ ra.rig.rrot(mc.P_ + 'Spine2').inverted()
        from mathutils import Vector
        u = (Rc @ Vector((0.0, 0.75, 0.66))).normalized()
        pushes.append(mc.rest_on(rb.body_points(PB)[tb], ra.body_points(PA)[ta], u))
    check('carry: casualty rests on the carrier (touching, no gap, no overlap)',
          all(p is not None and -0.03 < p < 0.01 for p in pushes), f'push needed {np.round(pushes, 3).tolist()} m')

if 'det' in ONLY:
    digs = []
    for hs in ('1', '977'):
        env = dict(os.environ, PYTHONHASHSEED=hs)
        out = subprocess.run([sys.executable, os.path.abspath(__file__), '--', '--child', '1'], env=env,
                             capture_output=True, text=True, timeout=3600).stdout
        dg = [l for l in out.splitlines() if l.startswith('DIGEST')]
        digs.append(dg[0] if dg else 'none: ' + out[-400:])
    check('det: two fresh processes give identical keys', digs[0] == digs[1] and digs[0].startswith('DIGEST'),
          ' | '.join(d[:60] for d in digs))

print('SUMMARY', sum(1 for r in results if r[1]), 'of', len(results), 'passed')
