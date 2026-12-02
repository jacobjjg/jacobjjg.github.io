"""motion.py - animation for the Omaha Beach film: an action library and a crowd system on top of people.py.

README
  import people, motion                       (sys.path += blender/lib; OMAHA_CACHE for people's MakeHuman data)

  ACTIONS (named Blender Actions, baked per armature and shared by every man on the same rig through NLA strips)
    motion.actions()        boat_crouch_idle (LCVP), boat_seated_idle (LCA bench), ramp_exit, over_the_side,
                            walk_crouched, wade_knee, wade_waist_deep, wade_chest_deep, run_loaded, sprint_crouched,
                            walk_loaded (exhausted trudge, 3 vars), stagger (2), crawl_from_surf, dive_prone,
                            crawl_forward, prone_fire, kneel_fire, take_cover_behind_obstacle, huddle_shingle (3 vars,
                            laid against a real bank), hit_fall_forward / hit_fall_back / hit_spin_fall (3 vars each,
                            no gore), hit_on_ramp (2: off the ramp into the sea / back into the craft), hit_in_water
                            (2: goes under and floats up face down / drowns under his load), float_face_down (2),
                            wounded_crawl, wave_forward, point;
                            German: mg42_fire (var 0 prone, var 1 standing at a parapet), mg42_load,
                            rifle_fire_from_trench, duck_into_trench.
    motion.pairs()          drag_wounded, carry_wounded (fireman's carry; two men: motion.pair(sa, sb, name) ->
                            (act_a, act_b), motion.follow_pair(sa, sb) puts sb in sa's object frame)
    motion.variants(name)   number of authored variants
    act = motion.action(s, name, var=0, seed=None)   bake (or fetch) the Action for soldier s (a people.make_soldier
                            dict).  seed varies timing, stride, speed, lift, lean, arm swing, head-turn schedule, shot
                            timing... (None = the man's own seed, armature['pe_seed']).  Cached per (armature data,
                            name, var, seed): crowd instances of one variant share.
    motion.meta(act)        dict: frames [f0, f1], cyclic, speed (m/s along meta['dir'], default forward -Y), cycle /
                            duty (gaits), contacts (per key: L/R ankle x, y, plant | travel x, y, yaw, z | hips xyz |
                            head xyz), events [{frame, type: shot | mg42_round | hit | body_fall | splash | near_miss |
                            flinch | shout | struggle}], enter_phase / exit_phase (which foot a one-shot starts / ends
                            on), lie / lie_w, float_w / float_depth (water hits), takeoff / land / drop (ramp and side
                            drops), plus per action: boat, cover_point, bank_toe / slope_deg / facing (huddle_shingle),
                            parapet_z / parapet_y / bipod_point / feed_world (mg42_fire), feed_point (mg42_load), bursts.
    motion.root_at(meta, f) -> (x, y, yaw_deg, z)  root motion at action frame f (bones are IN PLACE - the object
                            carries the travel)
    motion.play(s, act, start, repeat, scale, blend_in, blend_out) -> NLA strip on the man (an overlapping strip goes
                            to a new track with HOLD_FORWARD, so it never shows before its start)
    motion.assign(s, act)   simplest use: make it the active action
    motion.pair / follow_pair / mg_team(gunner, loader, gun_act, load_act)  (loader's left hand put at the gun's feed)
    motion.bake(soldiers, f0, f1, step=1)   evaluated NLA (incl. the foot lock) -> one plain action per man;
                            step=0.25 keeps the MG 42's quarter-frame shake
    motion.set_blur(s, steps)       Cycles deformation-blur steps (3-5 on MG 42 gunners)
    motion.boat_motion(meta, f)     the craft motion the boat idles were animated against (key the craft with it)
    motion.events(s, name)          shot / round / hit frames for muzzle-flash, tracer and sound sync
    motion.clear()                  forget cached rigs and actions (after ok.reset())

  CROWDS
    res = motion.crowd(spec, coll, ground_z=callable(x, y), water_z=float | callable(frame), camera=cam,
                       frames=(1, 120), preroll=0, lod=None, lod_dist=(7, 22), max_lod=(2, 12), spacing=0.75,
                       blend=6, foot_lock=True, state=True, keep_protos=False)
      spec = dict(name='w1', groups=[dict(
          kinds={'us_116_rifleman': .7, ...} | list | str, count=20, seed=0,   or  boat_team=True (the assault boat
                                        team manifest BOAT_TEAM: 1 officer at the ramp, rifle and wire-cutting teams,
                                        2 BAR, 2 bazooka, 60 mm mortar, flamethrower, 5 demolition men, aid man,
                                        assistant leader at the stern - 31 men; arm['mo_role'] records each role),
          path=[(x, y), ...]            polyline in local metres (geo.py frame); for craft the goal beyond the ramp,
          lcvp=dict(type='lcvp' | 'lca', pos=(x, y) ramp hinge, heading=deg, deck_z, cols=3, exit=frame the ramp is
                    down, row_gap (LCVP rows), gap (LCA: frames between men at the narrow door), row_pitch, beam,
                    over_side=prob (LCVP side files: over the gunwale instead of the ramp), obj=craft object (men
                    ride it with a Child Of until they jump)),
                                        LCVP: crouched in the well (boat_crouch_idle), files leave by rows down the wide
                                        ramp;  LCA: seated on benches (boat_seated_idle), stand, the three files merge
                                        and leave one at a time through the bow door, then fan out,
          start=frame, start_spread=frames, lateral=m (path groups), speed_spread=0.1,
          seq=[dict(act='auto', until_s=m) | dict(act=name, until_s= | until_f= | frames=, blend=)],
                                        'auto' = gait from the water depth (wade_chest_deep > 1.15 m > wade_waist_deep >
                                        0.62 m > wade_knee > 0.28 m > the flat), and on the flat from FATIGUE: run_loaded
                                        until the man has covered tire_s metres (12-122 m from his seeded fatigue), then
                                        walk_loaded with staggers; crawl_surf men drag themselves out of the wash,
          run='run_loaded' | 'sprint_crouched' | dict(run_loaded=0.4, sprint_crouched=0.6)   (round 2: the gait on
                                        the flat, mixed per man; sprint_crouched = bent double, the look of men
                                        crossing open sand under fire),
          fatigue=0.35 (group mean), walk_above=0.85, crawl_surf=0.0, stagger=0.3, drift=(0.12, -0.04) m/s (bodies),
          fall=dict(zones=dict(ramp=p, deep=p, shallow=p, sand=p), delay=dict(zone=frames), frames=(a, b) window,
                    drown=0.35, ramp_back=0.3, acts=HITS)
                                        each man may be hit in ONE zone (drawn in order ramp, deep, shallow, sand):
                                        ramp -> hit_on_ramp (off into the sea, floats; or back into the craft); deep or
                                        shallow over 0.45 m -> hit_in_water (floats up face down, drifts; or drowns and
                                        stays under); shallower / sand -> a hit fall.  Legacy fall=dict(prob, frames)
                                        hits only where the water is < 0.5 m deep.
      ])
      -> dict(men=[Man], soldiers=[people dicts], stats)
    What it does: simulates each man's program frame by frame (root distance along his path, lateral offset, yaw, z
    mode deck / blend / ground / water / float), pushes lateral offsets apart where men pass closer than `spacing`,
    picks each man's LOD from his closest approach to the camera, builds him (people.make_soldier), adds one NLA track
    per program segment (shared actions, per-man phase, speed scale, blend-in) and keys the armature object's
    location / heading / slope tilt every frame (root motion).
      * Gait changes are PHASE-MATCHED: they wait for a heel strike at the middle of the cross-fade and start the new
        cycle at the same foot's same stance fraction; one-shots start on their authored foot (enter_phase) and the
        next cycle continues from the foot they end on (exit_phase).
      * Root z is a CONTINUOUS support height: terrain under the planted feet (NLA-blended contacts), interpolated
        through swing / flight and low-passed (sigma 3 frames); lying bodies take the terrain under hips and head and
        tilt to the slope; ramp / side drops stretch the ballistic fall so the feet land exactly on the sea bed;
        floating bodies ride water_z(frame) and drift.
      * FOOT LOCK (foot_lock_pass, a top NLA track 'zz_footlock' per man, leg bones only): planted feet are pinned
        where they came down flat and every foot is put on the terrain under IT (two-bone IK, knee plane and foot
        orientation kept) - cross-fades and slopes no longer slide or sink the feet.
      * state=True keys people.set_state: the soaked line rises to the highest water mark on the man's body and stays,
        sand on the front once he has gone down on the beach.
      * Round 2b (review: every hit froze for a frame, popped and held): a one-shot that interrupts a moving man
        (hit falls, stagger, dive) takes over his root speed and eases into its own travel over 5 frames (the first
        frame of a one-shot used to add no travel: a one-frame stall); the foot lock keeps an upright man's toes at
        least 3 cm above the terrain; the three hit falls were re-authored on ground-true key poses
        (motion_acts._preground) - no hovering upright through the fall, no 13-17 cm hip pops, no hold on the
        impact pose, an engineer lets go of his bangalore.  Check a saved clip with
        blender/shots/s2_men_test.py --mode audit (root speed steps, toes under the sand, stance slide, freezes).
    Measured (tools/motion_audit.py, 60-man test, frames 1-120): stance-foot slide p50 / p90 0.00 / 0.15 m/s steady,
    0.00 / 1.0 m/s inside cross-fades (was 1.40 / 2.65); root-z kinks > 1 cm/frame^2 in locomotion: 0 of 60 men
    (was 35).  Builds are bit-identical across processes (tools/motion_tests.py det).

  QUALITY / LOD
    Keys are written every frame (Bezier, cyclic F-modifier on loops); the MG 42 action every quarter frame.  Visual
    detail comes from people.py's LOD ('hero' / 'mid' / 'crowd'), chosen by crowd() from camera distance; final
    renders: motion blur on (ok.render_setup), set_blur(s, 3+) for close MG gunners.

  SOURCED vs AUTHORED
    * Authored in code (motion_lib.py, motion_acts.py): every action - key poses on people_pose's validated poses,
      Kochanek-Bartels interpolation with overlap lags, a procedural gait engine (pivoting feet, treadmill stance at
      exactly the root speed, swing arcs, pelvis / chest counter-rotation, head stabilisation), seeded variation;
      contact solvers (bank_contact: a body laid against a shingle face; rest_on: the casualty resting on the carrier).
      Numbers from research/forces.json (loads, LCVP / LCA, MG 42 1,200 rpm in 5-10 round bursts, M1 clip),
      defences.json (sandbars and runnels, shingle bank, obstacle heights) and assault.json (ramp drops, wading,
      men pinned at the shingle, A/116 off LCAs, boat-team make-up) - cited in the module docstrings.
    * Sourced: the CMU Graphics Lab Motion Capture Database clips in $OMAHA_CACHE/cmu-mocap (free for any use; credit:
      "data obtained from mocap.cs.cmu.edu, created with funding from NSF EIA-0196217" - put it in the film credits).
      The bundled takes are breakdance (85_xx) and martial arts (135_xx); none is a usable military motion, so they
      are NOT retargeted as actions.  Their opening seconds of a man standing still ARE used, at real time (30 fps
      take resampled to 24, looped by cross-faded tiling, amplitude 1.0-1.4, dead channels dropped, hip drift
      removed): layered on the idles and aimed-fire holds.  The derived file's sha256 is recorded in
      $OMAHA_CACHE/SOURCES.json; a missing source raises (OMAHA_ALLOW_NO_MOCAP=1 to bake without it).
  Module map: motion_core (spec, solver, contact solvers, baker, mocap idle), motion_lib (gait engine + locomotion),
  motion_acts (key-pose actions, water / craft actions, German actions, two-man actions), motion (API, NLA, crowds,
  foot lock).  Tools: tools/motion_preview.py (contact sheets), tools/motion_audit.py (feet / root-z numbers of a
  saved crowd), tools/motion_tests.py (NLA, bank, carry, determinism), blender/shots/mo1_crowd_test.py.
  people.py fix made here: _join_crowd() moves bone-parented items (weapon, extra, helmet) into their bone's REST frame
  before skinning; crowd men used to render their weapon at the slung placement while holding it.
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
    if seed is None:            # the man's OWN seed (not the seed of whichever man first built a shared rig)
        seed = int(s['armature'].get('pe_seed', s.get('seed', rc.seed)))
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
    """Root motion (x, y, yaw_deg, z) of an action at action frame f, relative to its first frame (local axes,
    forward = -Y).  Cycles travel at meta['speed'] along meta['dir'] (default forward)."""
    f0, f1 = m['frames']
    if m.get('cyclic'):
        dx, dy = m.get('dir', (0.0, -1.0))
        d = m.get('speed', 0.0) * (f - f0) / FPS
        return (dx * d, dy * d, 0.0, 0.0)
    C = m['contacts']
    st = m.get('fstep', 1.0)
    x = (min(max(f, f0), f1) - f0) / st
    i = int(math.floor(x))
    i = min(max(i, 0), len(C) - 1)
    j = min(i + 1, len(C) - 1)
    t = x - i
    a, b = C[i], C[j]
    return tuple(a[6 + q] + (b[6 + q] - a[6 + q]) * t for q in range(4))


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
    # HOLD (also before the strip) only for the very first strip on the BOTTOM track: an upper track's HOLD would
    # override every earlier frame of the tracks below it (a dive at frame 40 must not show at frame 1)
    bottom = ad.nla_tracks[0] == track
    stp.extrapolation = 'HOLD' if (bottom and len(track.strips) == 1) else 'HOLD_FORWARD'
    return stp


def clear():
    """Forget cached rig contexts and actions (after ok.reset() / loading another file)."""
    mc.clear()


mc._CLEAR_HOOKS.append(_ACT.clear)


# ====================================================================================================== crowds
LOCO_BY_DEPTH = ((1.15, 'wade_chest_deep'), (0.62, 'wade_waist_deep'), (0.28, 'wade_knee'), (-99.0, None))
HITS = ('hit_fall_forward', 'hit_fall_back', 'hit_spin_fall')
WATER_HITS = ('hit_on_ramp', 'hit_in_water')
DOWN = HITS + WATER_HITS + ('float_face_down',)        # after these a man stays down
ACTION_SEEDS = 12            # crowd men share actions per (rig, action, variant, seed % ACTION_SEEDS)
ZONES = ('ramp', 'deep', 'shallow', 'sand')            # where a man can be hit (fall=dict(zones=...))
ZONE_DELAY = dict(ramp=0.0, deep=70.0, shallow=60.0, sand=110.0)   # frames: random delay after entering the zone
DEEP, SHALLOW = 0.9, 0.08                              # water depth bands (m) for the zones

# Assault boat team, seated / standing from the bow (row 0) to the stern.  research/assault.md (Balkoski): "1 officer
# and about 30 men in assault sections: riflemen, a BAR team, a bazooka, a flamethrower, a 60 mm mortar and demolition
# men".  Team sizes follow the 29th Division assault-section organisation (rifle 5, wire-cutting 4, 2 BAR teams of 2,
# 2 bazooka teams of 2, 60 mm mortar 4, flamethrower 2, demolition 5, aid man, assistant section leader at the stern)
# - the split is the usual published one (verify against the 116th's boat-team table if a shot depends on it).
# Kinds that people.py does not have (bazooka, flamethrower) fall back to a rifleman of the same role.
BOAT_TEAM = ([('officer', 'us_officer')] + [('rifle', 'us_116_rifleman')] * 5 + [('wire', 'us_116_rifleman')] * 4 +
             [('bar', 'us_bar_gunner'), ('bar_asst', 'us_116_rifleman')] * 2 +
             [('bazooka', 'us_bazooka'), ('bazooka_asst', 'us_116_rifleman')] * 2 + [('mortar', 'us_mortarman')] * 4 +
             [('flame', 'us_flamethrower'), ('flame_asst', 'us_116_rifleman')] + [('demo', 'us_engineer')] * 5 +
             [('medic', 'us_medic'), ('asst_leader', 'us_116_rifleman')])


class Path:
    """Polyline in local metres with arc-length parametrisation; corners are rounded (fillet radius `fillet`) so a
    man following it turns smoothly instead of snapping his heading at a vertex."""

    def __init__(self, pts, fillet=0.6):
        P = [np.array(p, dtype=np.float64) for p in pts]
        if fillet > 0 and len(P) > 2:
            out = [P[0]]
            for i in range(1, len(P) - 1):
                a, b, c = P[i - 1], P[i], P[i + 1]
                la, lc = np.linalg.norm(b - a), np.linalg.norm(c - b)
                r = min(fillet, 0.45 * la, 0.45 * lc)
                if r < 1e-3:
                    out.append(b)
                    continue
                p0 = b + (a - b) / la * r
                p1 = b + (c - b) / lc * r
                for t in np.linspace(0.0, 1.0, 7):
                    out.append((1 - t) ** 2 * p0 + 2 * (1 - t) * t * b + t * t * p1)
            out.append(P[-1])
            P = out
        self.p = np.array(P, dtype=np.float64)
        d = np.linalg.norm(np.diff(self.p, axis=0), axis=1)
        keep = np.concatenate([[True], d > 1e-6])
        self.p = self.p[keep]
        d = np.linalg.norm(np.diff(self.p, axis=0), axis=1)
        self.s = np.concatenate([[0.0], np.cumsum(d)])
        self.L = float(self.s[-1])

    def at(self, s):
        """(x, y, heading_rad) at distance s (extrapolated straight beyond the ends); heading = atan2 of the
        tangent, measured so that a man facing -Y has heading 0 (rotation_euler.z)."""
        i = int(np.clip(np.searchsorted(self.s, s, side='right') - 1, 0, len(self.p) - 2))
        a, b = self.p[i], self.p[i + 1]
        seg = self.s[i + 1] - self.s[i]
        t = (s - self.s[i]) / max(seg, 1e-9)
        x, y = a + (b - a) * t
        dx, dy = (b - a) / max(seg, 1e-9)
        return float(x), float(y), math.atan2(dx, -dy)

    def s_near(self, xy):
        """Arc length of the vertex nearest to xy."""
        i = int(np.argmin(np.linalg.norm(self.p - np.asarray(xy), axis=1)))
        return float(self.s[i])


def _pick_kind(kinds, r):
    if isinstance(kinds, str):
        return kinds
    if isinstance(kinds, dict):
        tot = sum(kinds.values())
        x = r.uniform(0, tot)
        for k, w in kinds.items():
            x -= w
            if x <= 0:
                return k
        return list(kinds)[-1]
    return r.choice(list(kinds))


class Man:
    """One crowd member: his soldier dict, program and simulated root track."""

    def __init__(self, idx, kind, seed, group, path, lateral, t0, mult, r):
        self.idx, self.kind, self.seed, self.g = idx, kind, seed, group
        self.path, self.lat, self.t0, self.mult, self.r = path, lateral, t0, mult, r
        self.segs = []              # [name, var, f_start, f_end, action_frame_start, scale, blend_in]
        self.track = {}             # frame -> (s, lat, yaw, z_rel, zmode, name, action_frame, seg_index)
        self.role = None
        self.s = None


def _water(water_z, f):
    if water_z is None:
        return -1e9
    return water_z(f) if callable(water_z) else float(water_z)


def _kinds_known():
    import people
    return set(people.kinds()) if hasattr(people, 'kinds') else set(people.KINDS)


def _team(n, r):
    """Boat-team kinds (BOAT_TEAM, bow first) trimmed / padded with riflemen to n men."""
    known = _kinds_known()
    out = []
    for role, kind in BOAT_TEAM[:n]:
        out.append((role, kind if kind in known else 'us_116_rifleman'))
    while len(out) < n:
        out.append(('rifle', 'us_116_rifleman'))
    return out


def _craft_layout(lc, n, r, rng_for):
    """Slots, paths and exit frames for the men of one craft.  lc = dict(type='lcvp'|'lca', pos=ramp hinge (x, y),
    heading (deg, bow direction), deck_z, cols=3, exit=frame the ramp is down, row_gap (LCVP frames between rows),
    gap (LCA frames between men at the door), row_pitch (m between rows), over_side=prob, beam).
    LCVP (forces.md: 36 troops standing in the open well, 1.8 m steel bow ramp): three files, rows leave together
    down the wide ramp.  LCA (forces.md: 41 ft 6 in x 10 ft, armoured sides, partial canopy; men seated on benches
    in three files): seated idle, and the files merge at the narrow bow door - one man at a time (about 0.9 m)."""
    typ = lc.get('type', 'lcvp')
    cols = lc.get('cols', 3)
    hd = math.radians(lc.get('heading', 0.0))
    fx, fy = math.sin(hd), -math.cos(hd)            # forward (bow) direction
    lx, ly = math.cos(hd), math.sin(hd)             # man's left (when facing the bow)
    bx, by = lc['pos']
    pitch = lc.get('row_pitch', 0.55 if typ == 'lcvp' else 0.62)
    lane = lc.get('lane', 0.75 if typ == 'lcvp' else 0.95)
    beam = lc.get('beam', 3.3 if typ == 'lcvp' else 3.05)
    out = []
    order = []
    for i in range(n):
        row, col = divmod(i, cols)
        order.append((row, (0, -1, 1)[col % 3] if cols == 3 else col - (cols - 1) / 2, i))
    for k, (row, cc, i) in enumerate(sorted(order, key=lambda t: (t[0], abs(t[1]), t[1]))):
        r = rng_for(i)
        off_l = cc * lane
        back = 1.0 + row * pitch
        slot = (bx - fx * back + lx * off_l, by - fy * back + ly * off_l)
        goal = lc.get('goal') or [(bx + fx * 60, by + fy * 60)]
        side = None
        if lc.get('over_side', 0.0) > 0 and cc != 0 and row >= 2 and r.random() < lc['over_side']:
            side = 1 if cc > 0 else -1
        if side is not None:
            # out over the nearer side: slot -> just outside the gunwale -> on toward the beach
            ex = beam / 2 + 0.18 - abs(off_l)
            sp_ = (slot[0] + lx * side * ex, slot[1] + ly * side * ex)
            spread = (off_l + side * 1.5)
            pts = [slot, sp_, (sp_[0] + fx * 2.5 + lx * side * 0.6, sp_[1] + fy * 2.5 + ly * side * 0.6)] + \
                  [(px + lx * spread, py + ly * spread) for px, py in goal]
            t0 = lc.get('exit', 0) + r.uniform(4, 40) + row * 6
            out.append(dict(i=i, row=row, col=cc, slot=slot, path=Path(pts, fillet=0.5), t0=t0, side=side,
                            hinge_s=None))
            continue
        if typ == 'lca':
            door_back = 0.75
            front = (bx - fx * door_back + lx * off_l, by - fy * door_back + ly * off_l)
            hinge = (bx, by)
            fan = r.uniform(-1, 1) * lc.get('fan', 3.0)
            pts = [slot, front, hinge] if abs(off_l) > 1e-3 else [slot, hinge]
            pts += [(bx + fx * 4.0 + lx * fan * 0.4, by + fy * 4.0 + ly * fan * 0.4)]
            pts += [(px + lx * fan, py + ly * fan) for px, py in goal]
            path = Path(pts, fillet=0.35)
            hinge_s = path.s_near(hinge)
            t_door = lc.get('exit', 0) + k * lc.get('gap', 18.0) + r.uniform(-2, 3)
            walk_v = 1.05
            t0 = t_door - hinge_s / walk_v - 14
        else:
            hinge = (bx + lx * off_l * 0.35, by + ly * off_l * 0.35)
            pts = [slot, hinge] + [(px + lx * off_l * 0.5, py + ly * off_l * 0.5) for px, py in goal]
            path = Path(pts, fillet=0.4)
            hinge_s = path.s_near(hinge)
            t0 = lc.get('exit', 0) + row * lc.get('row_gap', 16) + abs(cc) * r.uniform(2, 7) + r.uniform(0, 4)
        out.append(dict(i=i, row=row, col=cc, slot=slot, path=path, t0=t0, side=None, hinge_s=hinge_s))
    out.sort(key=lambda d: d['i'])
    return out


def crowd(spec, coll=None, ground_z=None, water_z=None, camera=None, frames=(1, 120), preroll=0, lod=None,
          lod_dist=(7.0, 22.0), max_lod=(2, 12), spacing=0.75, blend=6, root_step=1, seed=0, verbose=False,
          foot_lock=True, state=True, keep_protos=False):
    """Instance and animate groups of men (see README).  Returns dict(men=[...], soldiers=[...], stats=...)."""
    import people
    import time as _time
    t_start = _time.time()
    coll = coll or bpy.context.scene.collection
    gz = ground_z or (lambda x, y: 0.0)
    f_lo, f_hi = frames[0] - preroll, frames[1]
    men = []
    proto = {}                       # kind -> a crowd soldier used to look up actions for planning
    # ---------------------------------------------------------------- plan everybody first (crowd LOD rigs)
    for gi, G in enumerate(spec['groups']):
        gseed = f'{seed}:{gi}:{G.get("seed", 0)}'
        r = random.Random(zlib.crc32(gseed.encode()))
        lc = G.get('lcvp') or G.get('craft')
        team = None
        n = G.get('count', 10)
        if G.get('boat_team'):
            n = G.get('count', len(BOAT_TEAM))
            team = _team(n, r)

        def rng_for(i, _g=gseed):
            # every man his own stream: changing one man's program never reshuffles the others
            return random.Random(zlib.crc32(f'{_g}:man{i}'.encode()))
        lay = _craft_layout(dict(lc, goal=lc.get('goal') or G.get('path')), n, r, rng_for) if lc else None
        for i in range(n):
            rm = rng_for(i)
            if team:
                role, kind = team[i]
            else:
                role, kind = None, _pick_kind(G.get('kinds', 'us_116_rifleman'), rm)
            ms = rm.randrange(1 << 20)
            if lay:
                L = lay[i]
                path, t0, lat = L['path'], L['t0'], 0.0
            else:
                path = Path(G['path'])
                t0 = G.get('start', 0) + rm.uniform(0, G.get('start_spread', 40))
                lat = rm.uniform(-1, 1) * G.get('lateral', 2.0)
                L = None
            mult = 1.0 + rm.uniform(-1, 1) * G.get('speed_spread', 0.1)
            m = Man(len(men), kind, ms, G, path, lat, t0, mult, rm)
            m.role = role
            m.aseed = ms % ACTION_SEEDS
            m.lcvp = lc
            m.slot = L
            # fatigue: who walks, who runs, who crawls out of the surf (assault.md: exhausted men walking or
            # crawling across the flat ahead of the tide)
            fat = min(1.0, max(0.0, rm.gauss(G.get('fatigue', 0.35), 0.25)))
            m.fatigue = fat
            m.tire_s = 12.0 + 110.0 * (1.0 - fat)
            m.walker = fat > G.get('walk_above', 0.85)
            # round 2: the run on the flat can be mixed per man: run='sprint_crouched' | 'run_loaded' (default) or
            # dict(run_loaded=0.4, sprint_crouched=0.6) - under fire most men go bent double (LOOK.md, dday/charge.jpg)
            rn = G.get('run', 'run_loaded')
            m.run = _pick_kind(rn, random.Random(ms * 7919 + 13)) if isinstance(rn, dict) else rn
            m.crawler = rm.random() < G.get('crawl_surf', 0.0)
            m.stagger_p = G.get('stagger', 0.3) * (0.5 + fat)
            fall = G.get('fall') or {}
            m.fall_zone, m.fall_f = None, None
            if fall.get('zones'):
                for z in ZONES:
                    p = fall['zones'].get(z, 0.0)
                    if p > 0 and rm.random() < p:
                        m.fall_zone = z
                        m.fall_delay = rm.uniform(0, dict(ZONE_DELAY, **fall.get('delay', {}))[z])
                        break
            elif fall and rm.random() < fall.get('prob', 0.0):
                m.fall_zone = 'legacy'
                m.fall_f = rm.uniform(*fall.get('frames', (f_lo, f_hi)))
            m.fall_window = fall.get('frames')
            m.fall_acts = fall.get('acts', HITS)
            m.fall_var = rm.randrange(3)
            m.drown_p = fall.get('drown', 0.35)
            m.ramp_back_p = fall.get('ramp_back', 0.3)
            men.append(m)

    def rig_for(m):
        key = (m.kind, m.seed % people.CROWD_VARIANTS)
        if key not in proto:
            s = people.make_soldier(m.kind, m.seed, lod='crowd', coll=coll, pose=None, name=f'_proto_{m.kind}_{key[1]}')
            s['armature'].hide_render = True
            for o in s['objects']:
                o.hide_render = True
            proto[key] = s
        return proto[key]

    def var_of(m, name, salt=0):
        nv = variants(name)
        return (m.seed + salt) % nv if nv > 1 else 0
    # ---------------------------------------------------------------- simulate programs
    for m in men:
        _simulate(m, rig_for(m), gz, water_z, f_lo, f_hi, blend, var_of)
    # ---------------------------------------------------------------- spacing: push lateral offsets apart
    _relax(men, gz, f_lo, f_hi, spacing)
    t_plan = _time.time()
    # ---------------------------------------------------------------- LOD from the camera
    cam_pts = []
    if camera is not None:
        sc = bpy.context.scene
        fc = sc.frame_current
        for f in range(frames[0], frames[1] + 1, max(1, (frames[1] - frames[0]) // 6)):
            sc.frame_set(f)
            cam_pts.append(np.array(camera.matrix_world.translation))
        sc.frame_set(fc)
    counts = {'hero': 0, 'mid': 0, 'crowd': 0}
    order = []
    for m in men:
        d = 1e9
        if cam_pts:
            for f in range(frames[0], frames[1] + 1, 4):
                st = _root(m, f, gz)
                if st is None:
                    continue
                p = np.array(st[:3])
                d = min(d, min(float(np.linalg.norm(p - c)) for c in cam_pts))
        order.append((d, m.idx, m))
    order.sort(key=lambda x: (x[0], x[1]))
    for d, _i, m in order:
        L = lod or 'crowd'
        if lod is None:
            if d < lod_dist[0] and counts['hero'] < max_lod[0]:
                L = 'hero'
            elif d < lod_dist[1] and counts['mid'] < max_lod[1]:
                L = 'mid'
        counts[L] += 1
        m.lod = L
        m.cam_d = d
    # ---------------------------------------------------------------- build, strips, root keys
    soldiers = []
    for m in men:
        s = people.make_soldier(m.kind, m.seed, lod=m.lod, coll=coll, pose=None,
                                name=f'{spec.get("name", "crowd")}_{m.idx:03d}_{m.kind}')
        m.soldier = s
        arm = s['armature']
        arm['mo_role'] = m.role or ''
        mc.ensure_quat(arm)
        ad = arm.animation_data_create()
        for j, (name, var, fs, fe, afs, scale, blend_in) in enumerate(m.segs):
            act = action(s, name, var, seed=m.aseed)
            am = meta(act)
            tr = ad.nla_tracks.new()
            tr.name = f'{j:02d}_{name}'
            st = tr.strips.new(name[:30], int(math.floor(fs)), act)
            st.blend_type = 'REPLACE'
            st.use_sync_length = False
            st.action_frame_start = afs
            length_a = (fe - fs) / scale
            st.action_frame_end = afs + max(1.0, length_a) if am.get('cyclic') else min(am['frames'][1], afs + max(1.0, length_a))
            st.scale = scale
            st.frame_start_ui = fs
            st.blend_in = blend_in
            st.extrapolation = 'HOLD' if j == 0 else 'HOLD_FORWARD'
        m.water_z = water_z
        _key_root(m, arm, gz, water_z, frames[0] - 2, frames[1] + 2, root_step)
        if lc_obj(m):
            _ride_craft(m, arm, frames)
        soldiers.append(s)
    t_build = _time.time()
    if foot_lock:
        foot_lock_pass(men, gz, frames[0] - 1, frames[1] + 1)
    t_lock = _time.time()
    if state:
        for m in men:
            _key_state(m, water_z, frames[0], frames[1])
    # the planning prototypes are not part of the shot: delete them (their shared mesh / rig data stays in use)
    if not keep_protos:
        for s in proto.values():
            for o in [s['armature']] + list(s['objects']):
                try:
                    bpy.data.objects.remove(o, do_unlink=True)
                except ReferenceError:
                    pass
        for k, rc in list(mc._RC.items()):
            try:
                rc.arm.name
            except ReferenceError:
                mc._RC.pop(k, None)
    stats = dict(men=len(men), lod=counts, actions=len(_ACT), plan_s=round(t_plan - t_start, 1),
                 build_s=round(t_build - t_plan, 1), footlock_s=round(t_lock - t_build, 1),
                 down=sum(1 for m in men if any(sg[0] in DOWN for sg in m.segs)),
                 roles={k: sum(1 for m in men if m.role == k) for k in sorted({m.role for m in men if m.role})})
    if verbose:
        print('crowd', stats)
    return dict(men=men, soldiers=soldiers, stats=stats)


def lc_obj(m):
    return m.lcvp.get('obj') if m.lcvp else None


def _ride_craft(m, arm, frames):
    """Men in the craft ride its motion: a Child Of constraint to lcvp['obj'] (inverse = the craft's matrix at the
    frame the ramp is down, i.e. the pose the slots were laid out for), keyed off between the take-off and the
    landing of ramp_exit / over_the_side."""
    ob = m.lcvp['obj']
    sc = bpy.context.scene
    fc = sc.frame_current
    sc.frame_set(int(m.lcvp.get('exit', frames[0])))
    inv = ob.matrix_world.inverted()
    sc.frame_set(fc)
    c = arm.constraints.new('CHILD_OF')
    c.name = 'mo_craft'
    c.target = ob
    c.inverse_matrix = inv
    f_off = None
    for f in sorted(m.track):
        if m.track[f][4] != 'deck':
            f_off = f
            break
    f_off = f_off if f_off is not None else frames[1] + 10
    for f, v in ((frames[0] - 2, 1.0), (f_off - 1, 1.0), (f_off + 6, 0.0)):
        c.influence = v
        c.keyframe_insert('influence', frame=f)


def _loco_for(depth, cur, G, run=None):
    run = run or G.get('run', 'run_loaded')
    if isinstance(run, dict):
        run = max(run, key=run.get)
    want = run
    for d, name in LOCO_BY_DEPTH:
        if depth > d:
            want = name or run
            break
    if cur and cur != want:
        # hysteresis: keep the current gait within 6 cm of its band edge
        for d, name in LOCO_BY_DEPTH:
            n2 = name or run
            if n2 == cur and abs(depth - d) < 0.06:
                return cur
    return want


def _phase_total(am, seg, f):
    """Gait phase (in cycles, not wrapped; L heel strike at integers) of segment seg at scene frame f."""
    name, var, fs, fe, afs, scale, bi = seg
    fa = afs + (f - fs) / scale
    return (fa - 1.0) / am['cycle']


def _matched_start(am_prev, seg_prev, am_new, f, blend, r, scale_new):
    """Action start frame for a new gait cycle whose stance phase matches the outgoing cycle at the middle of the
    blend (same foot in stance, same fraction of its stance), so the cross-fade does not slide the feet."""
    a0, a1 = am_new['frames']
    if not (am_prev and am_prev.get('cycle') and am_prev.get('duty') and am_new.get('cycle') and am_new.get('duty')):
        return None
    fm = f + blend / 2.0
    u = _phase_total(am_prev, seg_prev, fm) % 1.0
    d0, d1 = am_prev['duty'], am_new['duty']
    if u < d0:
        un = u / d0 * d1
    else:
        un = d1 + (u - d0) / (1 - d0) * (1 - d1)
    N = am_new['cycle']
    cycles = max(1, int(round((a1 - a0) / N)))
    c = r.randrange(cycles)
    fa_m = 1.0 + (c + un) * N
    afs = fa_m - (fm - f) / scale_new
    span = a1 - a0
    return a0 + (afs - a0) % span


def _zone(m, f, water_z, gz, name):
    if m.zmode in ('deck', 'blend'):
        return 'ramp' if name in ('ramp_exit',) else 'craft'
    x, y, h = m.path.at(m.cur_s)
    dep = _water(water_z, f) - gz(x, y)
    return 'deep' if dep > DEEP else 'shallow' if dep > SHALLOW else 'sand'


def _simulate(m, s, gz, water_z, f_lo, f_hi, blend, var_of):
    """Walk the man's program frame by frame: segments (NLA strips) and the root track.
    Program steps: dict(act=name | 'auto', until_s=, until_f=, frames=, blend=) - cycles run until a condition,
    one-shots play once; 'auto' picks the gait from the water depth (LOCO_BY_DEPTH), fatigue (walk_loaded, stagger)
    and the surf (crawl_from_surf), and re-picks as the man moves.  Gait changes wait for a heel strike at the middle
    of the blend and start the new cycle at the matching stance phase; one-shots with meta enter_phase wait for it."""
    G = m.g
    prog = [dict(x) for x in G.get('seq', [dict(act='auto', until_s=1e9)])]
    if m.lcvp:
        typ = m.lcvp.get('type', 'lcvp')
        idle = 'boat_seated_idle' if typ == 'lca' else 'boat_crouch_idle'
        if m.slot and m.slot.get('side'):
            prog = [dict(act=idle, until_f=m.t0), dict(act='over_the_side')] + prog
        else:
            hs = m.slot['hinge_s'] if m.slot and m.slot.get('hinge_s') is not None else m.path.s[1]
            prog = [dict(act=idle, until_f=m.t0), dict(act='walk_crouched', until_s=hs - 0.15,
                                                       blend=14 if typ == 'lca' else blend),
                    dict(act='ramp_exit')] + prog
        f = f_lo
    else:
        # (round 3 integration fix) whole frames: a path group's start (start + uniform spread) is a float, and the
        # track used to be keyed on fractional frames, which every int-frame lookup then missed (KeyError / None)
        f = int(math.floor(m.t0))
    st_ = dict(s=0.0, lat=m.lat, yaw=0.0, z=0.0)
    m.track, m.segs = {}, []
    m.zmode = 'deck' if m.lcvp else 'ground'
    m.cur_s = 0.0
    m.run_s = 0.0                  # metres covered on the flat since leaving the water (fatigue)
    m.was_wet = False
    m.next_stagger = None
    m.zone_in, m.zone_t = None, None
    pi = 0
    last_loco = None
    fell = False
    pending = None                 # a regait / one-shot waiting for its phase
    last_v = (0.0, 0.0)            # root travel per frame (along, lateral) of the latest frame simulated
    while pi < len(prog) and f <= f_hi:
        step = prog[pi]
        name = step['act']
        if name == 'auto':
            name = _auto_gait(m, f, water_z, gz, last_loco, G)
            last_loco = name
        if name == 'ramp_exit' and m.fall_zone == 'ramp' and not fell:
            name = 'hit_on_ramp'
            step = dict(step, act=name, var=1 if m.r.random() < m.ramp_back_p else 0)
            fell = True
        var = step.get('var', var_of(m, name, pi))
        act = action(s, name, var, seed=m.aseed)
        am = meta(act)
        a0, a1 = am['frames']
        cyc = am.get('cyclic', False)
        scale = 1.0 / m.mult if (cyc and am.get('speed', 0) > 0) else 1.0
        bl = step.get('blend', blend) if m.segs else 0
        afs = None
        if cyc and m.segs:
            prev = m.segs[-1]
            pam = meta(action(s, prev[0], prev[1], seed=m.aseed))
            if pam.get('cyclic'):
                afs = _matched_start(pam, prev, am, f, bl, m.r, scale)
            elif pam.get('exit_phase') is not None and am.get('cycle'):
                # one-shot -> cycle: continue from the foot the one-shot ended on
                N = am['cycle']
                cycles = max(1, int(round((a1 - a0) / N)))
                afs = a0 + ((m.r.randrange(cycles) + pam['exit_phase']) * N) % (a1 - a0)
        if afs is None:
            afs = a0 + (m.r.uniform(0, a1 - a0) if cyc else 0.0)
        if m.segs:
            m.segs[-1][3] = f + bl
        m.segs.append([name, var, f, f + 1, afs, scale, bl])
        j = len(m.segs) - 1
        if name in WATER_HITS:
            m.zmode = 'deck' if am.get('deck') else 'water'
        if name == 'float_face_down':
            m.zmode = 'float'
        if name == 'over_the_side' or name == 'ramp_exit':
            m.zmode = 'deck'
        fs = f
        nxt = 'next'
        # round 2b (review: every hit froze for one frame, then ran on at 60 % of the speed): a one-shot that
        # interrupts a moving man takes over his root speed and eases into its own travel over CARRY frames.
        # Before, the first frame of a one-shot added no travel at all (a one-frame stall of the root).
        carry_v = last_v if (not cyc and m.segs and len(m.segs) > 1 and math.hypot(*last_v) > 0.02) else None
        CARRY = 5
        while True:
            if f > f_hi:
                nxt = 'end'
                break
            if cyc:
                spd = am.get('speed', 0.0) * m.mult
                dx, dy = am.get('dir', (0.0, -1.0))
                st_['s'] += -dy * spd / FPS
                st_['lat'] += dx * spd / FPS
                last_v = (-dy * spd / FPS, dx * spd / FPS)
                fa = afs + (f - fs) / scale
            else:
                fa = a0 + (f - fs)
                if fa > a1:
                    break
                if fa > a0:
                    r0, r1 = root_at(am, fa - 1), root_at(am, fa)
                    ds_, dl_ = -(r1[1] - r0[1]), (r1[0] - r0[0])
                    if carry_v is not None and f - fs < CARRY:
                        w_ = smooth01((f - fs + 1) / (CARRY + 1.0))
                        ds_ = carry_v[0] * (1 - w_) + ds_ * w_
                        dl_ = carry_v[1] * (1 - w_) + dl_ * w_
                    st_['s'] += ds_
                    st_['lat'] += dl_
                    st_['yaw'] += math.radians(r1[2] - r0[2])
                    st_['z'] += (r1[3] - r0[3])
                    last_v = (ds_, dl_)
                elif carry_v is not None:
                    w_ = smooth01(1.0 / (CARRY + 1.0))
                    r0, r1 = root_at(am, a0), root_at(am, min(a1, a0 + 1))
                    st_['s'] += carry_v[0] * (1 - w_) + -(r1[1] - r0[1]) * w_
                    st_['lat'] += carry_v[1] * (1 - w_) + (r1[0] - r0[0]) * w_
                if m.zmode == 'deck' and am.get('takeoff') is not None and fa >= am['takeoff']:
                    m.zmode = 'blend'
                    m.zblend = dict(seg=j, takeoff=am['takeoff'], land=am['land'])
            if m.zmode == 'blend' and not cyc and name not in ('ramp_exit', 'over_the_side'):
                m.zmode = 'ground'
            if m.zmode == 'blend' and cyc:
                m.zmode = 'ground'
            m.cur_s = st_['s']
            m.track[f] = (st_['s'], st_['lat'], st_['yaw'], st_['z'], m.zmode, name, fa, j)
            # fatigue bookkeeping
            if f - 1 in m.track and m.zmode == 'ground':
                ds = st_['s'] - m.track[f - 1][0]
                x, y, h = m.path.at(st_['s'])
                dep = _water(water_z, f) - gz(x, y)
                if dep > 0.28:
                    m.was_wet = True
                    m.run_s = 0.0
                elif dep < 0.05:
                    m.run_s += max(0.0, ds)
            f += 1
            # ---- hits
            if not fell and name not in DOWN and m.fall_zone:
                z_ = _zone(m, f, water_z, gz, name)
                hit = False
                inwin = m.fall_window is None or (m.fall_window[0] <= f <= m.fall_window[1])
                if m.fall_zone == 'legacy':
                    if f >= m.fall_f and m.zmode not in ('deck', 'blend') and name != 'ramp_exit' and inwin:
                        x, y, h = m.path.at(st_['s'])
                        hit = _water(water_z, f) - gz(x, y) < 0.5
                elif z_ == m.fall_zone and inwin:
                    if m.zone_in is None:
                        m.zone_in = f
                    hit = f >= m.zone_in + m.fall_delay
                elif m.zone_in is not None and inwin:
                    hit = True                      # leaving the zone before the delay ran out: hit at its edge
                if hit and cyc and am.get('cycle'):
                    # enter the fall at the phase the hit actions start from (left foot planted)
                    q0 = _phase_total(am, m.segs[-1], f - 1)
                    q1 = _phase_total(am, m.segs[-1], f)
                    hit = math.floor(q1) > math.floor(q0) or (f - m.zone_in if m.zone_in else 99) > am['cycle']
                if hit:
                    nxt = 'interrupt'
                    break
            if cyc:
                if ('until_f' in step and f >= step['until_f']) or ('until_s' in step and st_['s'] >= step['until_s']) \
                        or ('frames' in step and f - fs >= step['frames']):
                    # the next one-shot (dive, ramp exit...) starts on the foot it was authored from
                    ep = None
                    if pi + 1 < len(prog) and prog[pi + 1]['act'] not in ('auto',) and am.get('cycle'):
                        nm2 = prog[pi + 1]['act']
                        nam = meta(action(s, nm2, prog[pi + 1].get('var', var_of(m, nm2, pi + 1)), seed=m.aseed))
                        if not nam.get('cyclic'):
                            ep = nam.get('enter_phase')
                    if ep is None:
                        break
                    if pending is None:
                        pending = f
                    q0 = _phase_total(am, m.segs[-1], f - 1) - ep
                    q1 = _phase_total(am, m.segs[-1], f) - ep
                    if math.floor(q1) > math.floor(q0) or f - pending > am['cycle']:
                        pending = None
                        break
                    continue
                if step['act'] == 'auto':
                    want = _auto_gait(m, f, water_z, gz, name, G)
                    if want != name:
                        if pending is None:
                            pending = f
                        # wait for a heel strike at the middle of the blend (max half a cycle)
                        ok_ = True
                        if am.get('cycle'):
                            q0 = 2 * _phase_total(am, m.segs[-1], f - 1 + blend / 2)
                            q1 = 2 * _phase_total(am, m.segs[-1], f + blend / 2)
                            ok_ = math.floor(q1) > math.floor(q0) or f - pending > am['cycle'] / 2
                        if ok_:
                            pending = None
                            nxt = 'regait'
                            break
                    else:
                        pending = None
                    if name == 'walk_loaded' and m.stagger_p > 0:
                        if m.next_stagger is None:
                            m.next_stagger = f + m.r.uniform(60, 260) if m.r.random() < m.stagger_p else 1e9
                        if f >= m.next_stagger:
                            q0 = _phase_total(am, m.segs[-1], f - 1)
                            q1 = _phase_total(am, m.segs[-1], f)
                            if math.floor(q1) > math.floor(q0):
                                m.next_stagger = None
                                nxt = 'stagger'
                                break
        if nxt == 'end':
            break
        if nxt == 'stagger':
            prog = prog[:pi] + [dict(act='stagger')] + prog[pi:]
            continue
        if nxt == 'interrupt':
            z_ = _zone(m, f, water_z, gz, name)
            x, y, h = m.path.at(st_['s'])
            dep = _water(water_z, f) - gz(x, y)
            if dep > 0.45:
                hv = 1 if (z_ == 'deep' and m.r.random() < m.drown_p) else 0
                seqd = [dict(act='hit_in_water', var=hv)]
                if hv == 0:
                    seqd.append(dict(act='float_face_down', var=m.r.randrange(2), frames=99999))
            else:
                seqd = [dict(act=m.r.choice(list(m.fall_acts)), var=m.fall_var)]
            prog = prog[:pi + 1] + seqd
            fell = True
            pi += 1
            continue
        if nxt == 'regait':
            continue
        if name in HITS or (name in WATER_HITS and not (pi + 1 < len(prog) and prog[pi + 1]['act'] == 'float_face_down')):
            if name == 'hit_on_ramp' and not am.get('deck'):
                x, y, h = m.path.at(st_['s'])
                if _water(water_z, f) - gz(x, y) > 0.5:
                    prog = prog[:pi + 1] + [dict(act='float_face_down', var=m.r.randrange(2), frames=99999)]
                    pi += 1
                    continue
            pi = len(prog)
            break
        pi += 1
    if m.segs:
        m.segs[-1][3] = max(m.segs[-1][3], f_hi + 10)
    m.f_end = f
    if not m.track:                 # starts after the shot: stands at his start, never seen
        m.track[f_lo] = (0.0, m.lat, 0.0, 0.0, m.zmode, prog[0]['act'] if prog else 'auto', 1.0, 0)
    last = m.track.get(f - 1)
    while last is not None and f <= f_hi + 4:
        m.track[f] = last
        f += 1
    # landing heights for the deck -> sea bed blends (ground under the root at the landing frame)
    m.zland = {}
    for f2 in sorted(m.track):
        st = m.track[f2]
        if st[4] == 'blend':
            j = st[7]
            if j not in m.zland:
                am = meta(action(s, m.segs[j][0], m.segs[j][1], seed=m.aseed))
                fl = m.segs[j][2] + (am['land'] - am['frames'][0])
                fl = int(round(min(fl, max(k for k in m.track if m.track[k][7] == j))))
                x, y, z, h = _root_xy(m, fl)
                m.zland[j] = (gz(x, y), m.track[fl][3])


def _auto_gait(m, f, water_z, gz, cur, G):
    x, y, h = m.path.at(m.cur_s)
    dep = _water(water_z, f) - gz(x, y)
    want = _loco_for(dep, cur, G, getattr(m, 'run', None))
    if dep <= 0.28 or (cur in ('crawl_from_surf', 'walk_loaded') and dep <= 0.34):
        if m.crawler and m.was_wet and dep > 0.02 and cur != 'walk_loaded':
            return 'crawl_from_surf'
        if m.walker or m.run_s > m.tire_s or cur == 'walk_loaded' or (m.crawler and m.was_wet):
            return 'walk_loaded'
        return getattr(m, 'run', None) or G.get('run', 'run_loaded')
    return want


def _root_xy(m, f):
    st = m.track.get(int(round(f)))
    if st is None:
        return None
    sd, lat, yaw = st[0], st[1], st[2]
    x, y, h = m.path.at(sd)
    nx, ny = math.cos(h), math.sin(h)
    return x + nx * lat, y + ny * lat, 0.0, h + yaw


def _root(m, f, gz):
    """World root (x, y, z, yaw) of man m at frame f (planning estimate: z = ground under the root), or None."""
    fi = int(round(f))
    st = m.track.get(fi)
    if st is None:
        keys = [k for k in m.track if k <= fi]
        if not keys:
            st = m.track.get(min(m.track)) if m.track else None
            fi = min(m.track) if m.track else fi
        else:
            fi = max(keys)
            st = m.track[fi]
    if st is None:
        return None
    # (round 3 integration fix: was _root_xy(m, fi), which re-looked the track up by int(round(fi)) and returned None
    # for men whose track keys are not whole frames - crashed motion.crowd's LOD pass in h01)
    sd, lat, yaw = st[0], st[1], st[2]
    x, y, h = m.path.at(sd)
    x, y, h = x + math.cos(h) * lat, y + math.sin(h) * lat, h + yaw
    if st[4] == 'deck':
        z = m.lcvp.get('deck_z', 0.3) + st[3]
    else:
        z = gz(x, y)
    return (x, y, z, h)


def smooth01(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def _relax(men, gz, f0, f1, spacing, it=6):
    """Rough interpenetration avoidance: push lateral offsets apart where two men on open ground come closer than
    `spacing` (LCVP files keep their slots)."""
    fr = list(range(f0, f1 + 1, 3))
    for _ in range(it):
        P = np.full((len(men), len(fr), 2), np.nan)
        for i, m in enumerate(men):
            for j, f in enumerate(fr):
                st = m.track.get(f)
                if st is None or st[4] in ('deck', 'blend'):
                    continue
                r = _root(m, f, gz)
                P[i, j] = r[:2]
        moved = False
        push = np.zeros(len(men))
        for j in range(len(fr)):
            X = P[:, j]
            ok_ = ~np.isnan(X[:, 0])
            idx = np.where(ok_)[0]
            if len(idx) < 2:
                continue
            D = X[idx][:, None, :] - X[idx][None, :, :]
            d = np.linalg.norm(D, axis=2) + np.eye(len(idx)) * 1e9
            a, b = np.where(d < spacing)
            for u, v in zip(a, b):
                if u < v:
                    i1, i2 = idx[u], idx[v]
                    g = spacing - d[u, v]
                    side = 1.0 if (men[i1].lat, i1) >= (men[i2].lat, i2) else -1.0
                    push[i1] += side * g * 0.5
                    push[i2] -= side * g * 0.5
                    moved = True
        if not moved:
            break
        for i, m in enumerate(men):
            if push[i]:
                p = max(-0.6, min(0.6, push[i]))
                m.lat += p
                # only the open-ground part of the track moves (the craft slots stay)
                m.track = {f: ((st[0], st[1] + p) + st[2:] if st[4] not in ('deck',) else st) for f, st in m.track.items()}


# ---------------------------------------------------------------------------------------------- NLA-blended contacts
def _seg_meta(m, j):
    if not hasattr(m, '_meta'):
        m._meta = {}
    am = m._meta.get(j)
    if am is None:
        sg = m.segs[j]
        am = meta(action(m.soldier if hasattr(m, 'soldier') else None, sg[0], sg[1], seed=m.aseed)) \
            if hasattr(m, 'soldier') else None
        m._meta[j] = am
    return am


def _active(m, f):
    """[(weight, seg index, action frame)] of the strips the NLA mixes at frame f (REPLACE strips, linear blend-in,
    HOLD / HOLD_FORWARD extrapolation), weights summing to 1."""
    out = []
    for j, (name, var, fs, fe, afs, scale, bi) in enumerate(m.segs):
        if f < fs and j > 0:
            continue
        am = _seg_meta(m, j)
        a0, a1 = am['frames']
        fa = afs + (min(max(f, fs), fe) - fs) / scale
        if am.get('cyclic'):
            fa = a0 + (fa - a0) % (a1 - a0)
        else:
            fa = min(max(fa, a0), a1)
        w = 1.0 if (bi <= 0 or j == 0) else min(1.0, max(0.0, (f - fs) / bi))
        out = [(wo * (1 - w), jo, fo) for wo, jo, fo in out] + [(w, j, fa)]
    return [o for o in out if o[0] > 1e-4]


def _crow(am, fa):
    C = am['contacts']
    st = am.get('fstep', 1.0)
    x = (fa - am['frames'][0]) / st
    i = int(math.floor(x))
    i = min(max(i, 0), len(C) - 1)
    k = min(i + 1, len(C) - 1)
    t = min(1.0, max(0.0, x - i))
    a, b = C[i], C[k]
    return [a[q] + (b[q] - a[q]) * t for q in range(len(a))]


def _curve(c, x, default=0.0):
    """Piecewise-linear [[x, y], ...] lookup."""
    if not c:
        return default
    if x <= c[0][0]:
        return c[0][1]
    for (xa, ya), (xb, yb) in zip(c, c[1:]):
        if xa <= x <= xb:
            return ya + (yb - ya) * ((x - xa) / max(1e-9, xb - xa))
    return c[-1][1]


def _mix(m, f):
    """NLA-blended per-frame quantities: L/R ankle xy + plant, hips/head xyz (armature space), lie weight, float
    weight, and the cyclic-gait flag."""
    acc = None
    for w, j, fa in _active(m, f):
        am = _seg_meta(m, j)
        row = _crow(am, fa)
        if len(row) < 16:
            row = row + [0.0] * (16 - len(row))
        lie = am.get('lie', None)
        lie = _curve(am.get('lie_w'), fa) if lie is None else lie
        fw = _curve(am.get('float_w'), fa)
        v = np.array(row[:6] + row[10:16] + [lie, fw], dtype=np.float64)
        acc = v * w if acc is None else acc + v * w
    return acc


def _key_root(m, arm, gz, water_z, f0, f1, step=1):
    """Key the armature object's location / rotation (the root track).  z by mode: 'deck' (deck_z + the action's
    own z), 'blend' (ramp / side drop: the ballistic drop is stretched so the feet land exactly on the sea bed),
    'ground' (a CONTINUOUS support height: terrain under the planted feet, interpolated through the swing / flight
    between plants, then low-passed - no step-rate pops on slopes; lying bodies: terrain under the hips and head,
    tilted to the slope), 'water' (hit in the water: from the support height down / up to the surface by the
    action's float_w) and 'float' (water_z(frame) - float depth)."""
    ad = arm.animation_data_create()
    act = bpy.data.actions.new(f'root_{arm.name}'[:60])
    slot = act.slots.new(id_type='OBJECT', name='Root')
    lay = act.layers.new('L')
    stp = lay.strips.new(type='KEYFRAME')
    cb = stp.channelbags.new(slot)
    frs = [f for f in range(f0, f1 + 1, step) if _root_xy(m, f) is not None or m.track]
    deck_z = m.lcvp.get('deck_z', 0.3) if m.lcvp else 0.0
    n = len(frs)
    X, Y, H = np.zeros(n), np.zeros(n), np.zeros(n)
    Z = np.zeros(n)
    sup = np.full(n, np.nan)
    lie = np.zeros(n)
    flw = np.zeros(n)
    zl = np.zeros(n)
    tilt = np.zeros((n, 2))
    modes = []
    stt = []
    keys_sorted = sorted(m.track)
    for i, f in enumerate(frs):
        fi = min(max(f, keys_sorted[0]), keys_sorted[-1])
        if fi not in m.track:
            # (round 3 integration fix) a man whose program began before the shot (flat groups with start < f0 and
            # no preroll) can have a gap in his track: hold the last keyed state instead of raising KeyError
            import bisect
            fi = keys_sorted[max(0, bisect.bisect_right(keys_sorted, fi) - 1)]
        st = m.track[fi]
        stt.append(st)
        x, y, _z, h = _root_xy(m, fi)
        X[i], Y[i], H[i] = x, y, h
        modes.append(st[4])
        mx = _mix(m, fi)
        if mx is None:
            continue
        ch, sh = math.cos(h), math.sin(h)

        def W(lx, ly):
            return x + lx * ch - ly * sh, y + lx * sh + ly * ch
        wl, wr = mx[2], mx[5]
        if st[4] == 'blend':
            amb = _seg_meta(m, st[7])
            if st[6] < amb['land']:
                wl = wr = 0.0                           # feet on the ramp / gunwale: not the sea bed
        zs, ws = 0.0, 0.0
        for (lx, ly, w) in ((mx[0], mx[1], wl), (mx[3], mx[4], wr)):
            if w > 0.3:
                zs += gz(*W(lx, ly)) * w
                ws += w
        if ws > 0.3:
            sup[i] = zs / ws
        lie[i] = min(1.0, max(0.0, mx[12]))
        flw[i] = min(1.0, max(0.0, mx[13]))
        # lying: terrain under the hips and the head, and the slope there
        hx, hy = W(mx[6], mx[7])
        kx, ky = W(mx[9], mx[10])
        cx, cy = 0.5 * (hx + kx), 0.5 * (hy + ky)
        zl[i] = 0.5 * (gz(hx, hy) + gz(kx, ky))
        e = 0.4
        gxs = (gz(cx + e, cy) - gz(cx - e, cy)) / (2 * e)
        gys = (gz(cx, cy + e) - gz(cx, cy - e)) / (2 * e)
        # local slope (heading frame): rotation about local X by atan(-dz/dy_local), about local Y by atan(dz/dx_local)
        dxl = gxs * ch + gys * sh
        dyl = -gxs * sh + gys * ch
        tilt[i] = (math.atan(dyl), -math.atan(dxl))
    # ---- continuous support: fill the gaps (swing / flight / lying) by interpolation inside each ground run
    good = ~np.isnan(sup)
    idx = np.arange(n)
    if good.any():
        sup = np.interp(idx, idx[good], sup[good])
    else:
        sup = np.array([gz(X[i], Y[i]) for i in range(n)])
    # low-pass (Gaussian, sigma 3 frames ~ a step) - each foot's own terrain height is restored by the foot-lock
    # pass, so the root can be as smooth as a walking man's pelvis
    k = np.exp(-0.5 * (np.arange(-9, 10) / 3.0) ** 2)
    k /= k.sum()
    pad = np.pad(sup, 9, mode='edge')
    sup = np.convolve(pad, k, mode='valid')
    zg = sup * (1 - lie) + zl * lie
    for i, f in enumerate(frs):
        st = stt[i]
        mode = modes[i]
        if mode == 'deck':
            Z[i] = deck_z + st[3]
        elif mode == 'blend':
            j = st[7]
            am = _seg_meta(m, j)
            if st[6] >= am['land']:
                Z[i] = zg[i]                            # landed: on the support height, continuous with the wade
            else:
                il = next((q for q in range(i, n) if stt[q][7] == j and stt[q][6] >= am['land']), None)
                gl = zg[il] if il is not None else m.zland.get(j, (zg[i], st[3]))[0]
                zr_land = stt[il][3] if il is not None else m.zland.get(j, (zg[i], st[3]))[1]
                w = smooth01((st[6] - am['takeoff']) / max(1e-3, am['land'] - am['takeoff']))
                Z[i] = deck_z + st[3] + (gl - (deck_z + zr_land)) * w
        elif mode == 'water':
            j = st[7]
            fs = m.segs[j][2]
            i0 = max(0, min(n - 1, int(fs - frs[0])))
            zb = (Z[i0 - 1] if i0 > 0 else zg[i0]) + (st[3] - stt[i0][3])
            am = _seg_meta(m, j)
            target = max(_water(m.water_z, f) - am.get('float_depth', 0.24), zg[i])
            Z[i] = max(zb + (target - zb) * flw[i], zg[i])     # never through the sea bed
        elif mode == 'float':
            am = _seg_meta(m, st[7])
            Z[i] = max(_water(m.water_z, f) - am.get('float_depth', 0.24), zg[i])
        else:
            Z[i] = zg[i]
    # float drift: bodies drift with the flood current along the beach (assault.md: up to 2.7 kn offshore; a few
    # tenths of a m/s in the surf) - a slow lateral creep, keyed into X / Y
    drift = m.g.get('drift', (0.12, -0.04))
    dx = dy = 0.0
    for i in range(n):
        if modes[i] == 'float':
            dx += drift[0] / FPS
            dy += drift[1] / FPS
        X[i] += dx
        Y[i] += dy
    # unwrap heading
    for i in range(1, n):
        while H[i] - H[i - 1] > math.pi:
            H[i] -= 2 * math.pi
        while H[i] - H[i - 1] < -math.pi:
            H[i] += 2 * math.pi
    RX = np.array([tilt[i][0] * lie[i] if modes[i] in ('ground',) else 0.0 for i in range(n)])
    RY = np.array([tilt[i][1] * lie[i] if modes[i] in ('ground',) else 0.0 for i in range(n)])
    m.root_keys = dict(frames=list(frs), X=X, Y=Y, Z=Z, H=H, modes=modes, deck_z=deck_z)
    for path, ix, vals in (('location', 0, X), ('location', 1, Y), ('location', 2, Z), ('rotation_euler', 0, RX),
                           ('rotation_euler', 1, RY), ('rotation_euler', 2, H)):
        fc = cb.fcurves.new(path, index=ix)
        fc.keyframe_points.add(n)
        co = np.empty(n * 2)
        co[0::2] = frs
        co[1::2] = vals
        fc.keyframe_points.foreach_set('co', co)
        fc.update()
    ad.action = act
    ad.action_slot = slot
    ad.action_blend_type = 'REPLACE'


# ---------------------------------------------------------------------------------------------- foot lock
def foot_lock_pass(men, gz, f0, f1, verbose=False):
    """Pin planted feet and put every foot on the terrain.  Evaluates the NLA result (meshes hidden, armatures only)
    frame by frame, then per man and foot: (1) a planted run (NLA-blended plant weight > 0.5) keeps the ball of the
    foot where it was when the foot came down flat - this removes the slide of gait cross-fades and speed changes;
    the correction fades out over the next swing;  (2) the foot's height follows the terrain under IT (not under the
    root): planted feet sit on gz(foot), swinging feet interpolate between the last and next plant heights;  then a
    two-bone IK puts the leg there (knee in its evaluated plane, the foot keeps its evaluated orientation).  The
    corrected legs are keyed every frame into one action on a top NLA track 'zz_footlock' (REPLACE, leg bones only)."""
    sc = bpy.context.scene
    fc = sc.frame_current
    todo = [m for m in men if hasattr(m, 'soldier')]
    hidden = []
    for m in todo:
        for o in m.soldier['objects']:
            if not o.hide_viewport:
                o.hide_viewport = True
                hidden.append(o)
    frames = list(range(f0, f1 + 1))
    legs = ('UpLeg', 'Leg', 'Foot', 'ToeBase')
    data = {}
    for m in todo:
        data[m.idx] = dict(M=[], P={k: [] for k in ('Hips',) + tuple(sd + b for sd in ('Left', 'Right') for b in legs)})
    for f in frames:
        sc.frame_set(f)
        for m in todo:
            arm = m.soldier['armature']
            d = data[m.idx]
            d['M'].append(arm.matrix_world.copy())
            pbs = arm.pose.bones
            for k in d['P']:
                d['P'][k].append(pbs[P_ + k].matrix.copy())
    for o in hidden:
        o.hide_viewport = False
    sc.frame_set(fc)
    nfix = 0
    for m in todo:
        d = data[m.idx]
        arm = m.soldier['armature']
        rc = mc.rc_for(m.soldier)
        rig = rc.rig
        n = len(frames)
        modes = []
        for f in frames:
            st = m.track.get(min(max(f, min(m.track)), max(m.track)))
            md = st[4]
            if md == 'blend' and st[6] >= _seg_meta(m, st[7])['land']:
                md = 'ground'                           # landed on the sea bed after the ramp / side drop
            modes.append(md)
        out = {}
        changed = False
        for side in ('Left', 'Right'):
            si = 2 if side == 'Left' else 5
            ball = np.array([list(d['M'][i] @ d['P'][side + 'ToeBase'][i].translation) for i in range(n)])
            ank = np.array([list(d['M'][i] @ d['P'][side + 'Foot'][i].translation) for i in range(n)])
            pw = np.zeros(n)
            for i, f in enumerate(frames):
                mx = _mix(m, min(max(f, min(m.track)), max(m.track)))
                pw[i] = 0.0 if mx is None else mx[si]
            okm = np.array([md == 'ground' for md in modes])
            planted = (pw > 0.5) & okm
            corr = np.zeros((n, 3))
            # (1) xy lock per planted run
            i = 0
            last_c = np.zeros(2)
            last_end = -99
            while i < n:
                if planted[i]:
                    a = i
                    while i < n and planted[i]:
                        i += 1
                    b = i - 1
                    ref = min(a + 2, b)
                    Q = ball[ref, :2]
                    for k in range(a, b + 1):
                        w = 1.0 if k >= ref else (k - a + 1) / (ref - a + 1)
                        corr[k, :2] = (Q - ball[k, :2]) * w
                    # carry the run's last correction into the following swing, fading
                    last_c, last_end = corr[b, :2].copy(), b
                else:
                    if i - last_end <= 6 and last_end >= 0:
                        corr[i, :2] = last_c * (1.0 - smooth01((i - last_end) / 6.0))
                    i += 1
            # (2) terrain height under the (corrected) foot vs the root's support height
            zr = np.array([d['M'][i].translation.z for i in range(n)])
            dzp = np.full(n, np.nan)
            for k in range(n):
                if planted[k]:
                    x, y = ank[k, 0] + corr[k, 0], ank[k, 1] + corr[k, 1]
                    dzp[k] = gz(x, y) - zr[k]
            good = ~np.isnan(dzp)
            if good.any():
                idx = np.arange(n)
                dz = np.interp(idx, idx[good], dzp[good])
            else:
                dz = np.zeros(n)
            dz[~okm] = 0.0
            # fade at mode boundaries
            for k in range(n):
                if okm[k]:
                    near = min([abs(k - q) for q in range(max(0, k - 6), min(n, k + 7)) if not okm[q]] or [99])
                    if near < 6:
                        dz[k] *= near / 6.0
                        corr[k, :2] *= near / 6.0
                else:
                    corr[k] = 0.0
            corr[:, 2] = dz
            # (3) round 2b: never under the sand - an upright man's toe joint (about 5 cm up when the foot is flat)
            # is lifted to at least 3 cm above the terrain under it (cross-fades into a hit used to push a toe 5 cm
            # into the ground for a frame)
            for k in range(n):
                if not okm[k]:
                    continue
                hip_h = (d['M'][k] @ d['P']['Hips'][k].translation).z - zr[k]
                if hip_h < 0.55:
                    continue
                lack = gz(ball[k, 0] + corr[k, 0], ball[k, 1] + corr[k, 1]) + 0.03 - (ball[k, 2] + corr[k, 2])
                if lack > 0:
                    corr[k, 2] += lack
            out[side] = corr
            if np.abs(corr).max() > 1e-3:
                changed = True
        if not changed:
            continue
        # ---- IK the legs and key them on a top strip
        cols = {}
        for i, f in enumerate(frames):
            Minv = d['M'][i].inverted()
            P = {P_ + k: d['P'][k][i] for k in d['P']}
            for side in ('Left', 'Right'):
                c = out[side][i]
                up, lo, ft, to = (P_ + side + b for b in legs)
                if np.abs(c).max() > 1e-4:
                    Rf = P[ft].to_3x3()
                    tgt_w = d['M'][i] @ P[ft].translation + Vector((c[0], c[1], c[2]))
                    tgt = Minv @ tgt_w
                    hip = P[up].translation
                    knee = P[lo].translation
                    mid = (hip + P[ft].translation) * 0.5
                    pole = knee - mid
                    rig.two_bone(P, up, lo, ft, tgt, pole)
                    rig.set_abs(P, ft, Rf)
                for b in (up, lo, ft):
                    par = rig.parent[b]
                    X = P[par] @ rc.rinv[par] @ rig.rest[b]
                    q = (X.inverted() @ P[b]).to_quaternion()
                    key = f'pose.bones["{b}"].rotation_quaternion'
                    lst = cols.setdefault(key, [])
                    if lst and Quaternion(lst[-1]).dot(q) < 0:
                        q = -q
                    lst.append(tuple(q))
        act = bpy.data.actions.new(f'footlock_{arm.name}'[:60])
        slot = act.slots.new(id_type='OBJECT', name='Rig')
        st = act.layers.new('L').strips.new(type='KEYFRAME')
        cb = st.channelbags.new(slot)
        fr = np.array(frames, dtype=np.float64)
        for key, vals in cols.items():
            V = np.array(vals)
            for ix in range(4):
                fcu = cb.fcurves.new(key, index=ix)
                fcu.keyframe_points.add(n)
                co = np.empty(n * 2)
                co[0::2] = fr
                co[1::2] = V[:, ix]
                fcu.keyframe_points.foreach_set('co', co)
                fcu.update()
        ad = arm.animation_data
        tr = ad.nla_tracks.new()
        tr.name = 'zz_footlock'
        stp = tr.strips.new('footlock', int(frames[0]), act)
        stp.blend_type = 'REPLACE'
        stp.extrapolation = 'NOTHING'
        m.footlock = act
        nfix += 1
    if verbose:
        print('foot_lock: corrected', nfix, 'of', len(todo), 'men')
    return nfix


def _key_state(m, water_z, f0, f1, step=3):
    """Wetness and sand from what the man did: the soaked line rises to the highest water mark on his body and
    stays there (people.set_state wet_z is a world height, so it is keyed relative to his root every few frames);
    sand on the front once he has gone down on the beach (dive, crawl, fall)."""
    import people
    rk = getattr(m, 'root_keys', None)
    if rk is None:
        return
    s = m.soldier
    mark = -1.0
    soak = 0.0
    sand = 0.0
    frs = rk['frames']
    for i, f in enumerate(frs):
        if f < f0 - 1 or f > f1 + 1:
            continue
        wz = _water(water_z, f)
        zr = rk['Z'][i]
        mode = rk['modes'][i]
        if mode in ('float', 'water'):
            mark = 2.2
        elif mode != 'deck' and wz > -1e8:
            mark = max(mark, wz - zr)
        soak = max(soak, min(1.0, 0.35 + 0.5 * max(0.0, mark)))
        st = m.track.get(f)
        if st and mode == 'ground' and wz - zr < 0.1 and st[5] in ('dive_prone', 'crawl_forward', 'prone_fire',
                                                                   'wounded_crawl', 'crawl_from_surf') + HITS:
            sand = 0.6
        if (f - frs[0]) % step == 0 or i == len(frs) - 1:
            people.set_state(s, wet=soak if mark > -1 else 0.15, wet_z=(zr + mark + 0.04) if mark > -1 else -100.0,
                             sand=sand, frame=f)


# ====================================================================================================== two-man actions
def pairs():
    import motion_acts
    return sorted(motion_acts.PAIRS)


def pair(sa, sb, name, var=0, seed=None):
    """Bake a two-man action ('drag_wounded', 'carry_wounded'): returns (action for sa, action for sb).  Both
    armature objects must share one transform - pair() copies sa's object transform (and parents nothing); when the
    pair travels, key sa's object and give sb a Copy Transforms constraint to it (follow_pair does that)."""
    import motion_acts
    ra, rb = mc.rc_for(sa), mc.rc_for(sb)
    seed = ra.seed if seed is None else seed
    key = (ra.key, rb.key, name, var, seed)
    if key in _ACT:
        return _ACT[key]
    g = motion_acts.PAIRS[name](ra, rb, var, seed)
    m = dict(g.get('meta', {}), action=name, var=var, seed=seed)
    aa = mc.bake(ra, f'mo_{name}_A_{var}_{ra.key}'[:60], g['frames'], g['specs'][0], g['cyclic'], dict(m, role='A'))
    ab = mc.bake(rb, f'mo_{name}_B_{var}_{rb.key}'[:60], g['frames'], g['specs'][1], g['cyclic'], dict(m, role='B'))
    _ACT[key] = (aa, ab)
    return aa, ab


def mg_team(gunner, loader, gun_act, load_act):
    """Place the MG 42 loader (Schuetze 2, playing load_act = mg42_load) beside the gunner (gun_act = mg42_fire) so
    that his left hand is under the gun's feed (on the belt hanging from the tray): the loader's object gets the
    gunner's object transform offset by the horizontal part of (gun meta['feed_world'] - loader meta['feed_point'])
    in the gunner's frame.  Call after keying / placing the
    gunner (static positions; key both if the team moves).  Returns the offset."""
    gm, lm = meta(gun_act), meta(load_act)
    fw, fp = gm.get('feed_world'), lm.get('feed_point')
    if not fw or not fp:
        raise ValueError('mg_team: actions lack feed_world / feed_point meta (re-bake them)')
    off = Vector(fw) - Vector(fp)
    off.z = 0.0                     # same ground: his hand holds the belt where it hangs below the feed tray
    G = gunner['armature']
    L = loader['armature']
    L.matrix_world = G.matrix_world @ Matrix.Translation(off)
    return off


def follow_pair(sa, sb):
    """sb rides in sa's object frame (Copy Transforms on sb's armature object)."""
    ob = sb['armature']
    c = ob.constraints.get('mo_pair') or ob.constraints.new('COPY_TRANSFORMS')
    c.name = 'mo_pair'
    c.target = sa['armature']
    return c


# ====================================================================================================== render helpers
def bake(soldiers, f0, f1, step=1, keep_nla=False):
    """Bake the evaluated NLA result of each soldier into one plain Action per man (bones, finger keys, hold
    influences) - for export, for render farms that dislike NLA, or to edit a hero by hand afterwards.  The object's
    root keys stay as they are.  step < 1 samples sub-frames (frame_set(f, subframe=)): use step=0.25 for MG 42
    gunners so the 20 Hz shake keyed on quarter frames survives.  Returns the list of new actions."""
    sc = bpy.context.scene
    fc = sc.frame_current
    data = []
    for s in soldiers:
        arm = s['armature']
        paths = []
        for pbn in arm.pose.bones:
            paths.append((pbn, 'rotation_quaternion', 4))
            if pbn.bone.parent is None or pbn.name.startswith('ctl_'):
                paths.append((pbn, 'location', 3))
        infl = []
        for pbn in arm.pose.bones:
            for c in pbn.constraints:
                if c.name.startswith('pe_'):
                    infl.append((pbn.name, c.name))
        data.append(dict(s=s, paths=paths, infl=infl, cols={}))
    nfr = int(round((f1 - f0) / step)) + 1
    frames = [f0 + i * step for i in range(nfr)]
    for f in frames:
        fi = int(math.floor(f + 1e-6))
        sc.frame_set(fi, subframe=f - fi)
        for d in data:
            arm = d['s']['armature']
            for pbn, prop, n in d['paths']:
                v = getattr(pbn, prop)
                for i in range(n):
                    d['cols'].setdefault((f'pose.bones["{pbn.name}"].{prop}', i), []).append(v[i])
            for bn, cn in d['infl']:
                d['cols'].setdefault((f'pose.bones["{bn}"].constraints["{cn}"].influence', 0), []).append(
                    arm.pose.bones[bn].constraints[cn].influence)
    out = []
    for d in data:
        arm = d['s']['armature']
        act = bpy.data.actions.new(f'bake_{arm.name}'[:60])
        slot = act.slots.new(id_type='OBJECT', name='Rig')
        lay = act.layers.new('L')
        stp = lay.strips.new(type='KEYFRAME')
        cb = stp.channelbags.new(slot)
        ad = arm.animation_data
        root_act = ad.action if ad else None
        # keep the root (object) keys in the same action
        if root_act is not None:
            for rfc in mc_fcurves(root_act):
                fcn = cb.fcurves.new(rfc.data_path, index=rfc.array_index)
                kp = rfc.keyframe_points
                co = np.empty(len(kp) * 2)
                kp.foreach_get('co', co)
                fcn.keyframe_points.add(len(kp))
                fcn.keyframe_points.foreach_set('co', co)
                fcn.update()
        fr = np.array(frames, dtype=np.float64)
        for (path, idx), vals in d['cols'].items():
            fcn = cb.fcurves.new(path, index=idx)
            fcn.keyframe_points.add(len(vals))
            co = np.empty(len(vals) * 2)
            co[0::2] = fr
            co[1::2] = vals
            fcn.keyframe_points.foreach_set('co', co)
            fcn.update()
        if not keep_nla:
            for tr in list(ad.nla_tracks):
                ad.nla_tracks.remove(tr)
        ad.action = act
        ad.action_slot = slot
        out.append(act)
    sc.frame_set(fc)
    return out


def mc_fcurves(act):
    out = []
    for lay in act.layers:
        for stp in lay.strips:
            for cb in stp.channelbags:
                out.extend(cb.fcurves)
    return out


def set_blur(s, steps=3):
    """Cycles deformation-blur steps for a soldier's meshes (3-5 for the MG 42 gunner, whose 20 Hz shake is keyed on
    quarter frames; the default 1 samples only the shutter ends)."""
    for o in s['objects']:
        if o.type == 'MESH':
            try:
                o.cycles.motion_steps = steps
            except Exception:
                pass


def boat_motion(m, f):
    """(roll_deg, pitch_deg, heave_m) of the craft that boat_crouch_idle was animated against, at action frame f -
    key the LCVP with this (offset by the strip's start) so the men ride their boat."""
    b = m['boat']
    t = (f - 1) / b['F']
    h, ph = b['harmonics'], b['phase']
    return (b['roll'] * math.sin(2 * math.pi * (h['roll'] * t + ph['roll'])),
            b['pitch'] * math.sin(2 * math.pi * (h['pitch'] * t + ph['pitch'])),
            b['heave'] * math.sin(2 * math.pi * (h['heave'] * t + ph['heave'])))


def events(s, act_or_name, var=0):
    """meta['events'] of an action (shots, MG 42 rounds, hits, splashes ...) - for muzzle flashes / sound sync."""
    act = act_or_name if not isinstance(act_or_name, str) else action(s, act_or_name, var)
    return meta(act).get('events', [])
