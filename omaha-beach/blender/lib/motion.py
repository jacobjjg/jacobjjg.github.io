"""motion.py - animation for the Omaha Beach film: an action library and a crowd system on top of people.py.

(README: see the bottom of the work-in-progress; filled in below.)
"""
import bpy, math, json, random, zlib
import numpy as np
from mathutils import Vector, Matrix, Quaternion

import people_body as pb
import motion_core as mc
import motion_lib as ml

P_ = mc.P_
FPS = mc.FPS
_ACT = {}


def actions():
    return sorted(ml.GENERATORS)


def variants(name):
    return ml.VARIANTS.get(name, 1) if hasattr(ml, 'VARIANTS') else 1


def action(s, name, var=0, seed=None):
    """The baked Action for soldier s (shared by every man on the same armature data), cached."""
    rc = mc.rc_for(s)
    seed = rc.seed if seed is None else seed
    key = (rc.key, name, var, seed)
    a = _ACT.get(key)
    if a is not None:
        try:
            a.name
            return a
        except ReferenceError:
            pass
    tag = f'mo|{name}|{var}|{seed}|{rc.key}'
    for act in bpy.data.actions:
        if act.get('mo_tag') == tag:
            _ACT[key] = act
            return act
    g = ml.GENERATORS[name](rc, var, seed)
    act = mc.bake(rc, f'mo_{name}_{var}_{rc.key}'[:60], g['frames'], g['spec'], g.get('cyclic', False),
                  dict(g.get('meta', {}), action=name, var=var, seed=seed))
    act['mo_tag'] = tag
    _ACT[key] = act
    return act


def meta(act):
    return mc.meta(act)


def assign(s, act, frame_offset=0.0):
    """Make act the soldier's active action (simple single-action use)."""
    arm = s['armature']
    mc.ensure_quat(arm)
    ad = arm.animation_data_create()
    ad.action = act
    ad.action_slot = act.slots[0]
    return act


def root_at(m, f):
    """Root motion (x, y, yaw_deg) of an action at action frame f, relative to its first frame (local axes,
    forward = -Y)."""
    f0, f1 = m['frames']
    if m.get('cyclic'):
        return (0.0, -m.get('speed', 0.0) * (f - f0) / FPS, 0.0)
    C = m['contacts']
    st = m.get('fstep', 1.0)
    x = (min(max(f, f0), f1) - f0) / st
    i = int(math.floor(x))
    i = min(max(i, 0), len(C) - 1)
    j = min(i + 1, len(C) - 1)
    t = x - i
    a, b = C[i], C[j]
    return tuple(a[6 + q] + (b[6 + q] - a[6 + q]) * t for q in range(3))


def play(s, act, start=1.0, repeat=1.0, scale=1.0, blend_in=0.0, blend_out=0.0, track=None, name=None):
    """Add an NLA strip of act to the soldier (shared action; the strip carries timing).  Returns the strip."""
    arm = s['armature']
    mc.ensure_quat(arm)
    ad = arm.animation_data_create()
    if track is None:
        track = ad.nla_tracks[-1] if ad.nla_tracks else ad.nla_tracks.new()
    try:
        stp = track.strips.new(name or act.name[:50], int(round(start)), act)
    except RuntimeError:
        track = ad.nla_tracks.new()
        stp = track.strips.new(name or act.name[:50], int(round(start)), act)
    stp.frame_start_ui = start
    stp.scale = scale
    stp.repeat = repeat
    stp.blend_in = blend_in
    stp.blend_out = blend_out
    stp.extrapolation = 'HOLD' if len(track.strips) == 1 else 'HOLD_FORWARD'
    return stp
