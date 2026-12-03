"""battle.py - dress a stretch of Omaha Beach for a given documentary time: craft beached and on the run-in, men at
the shingle, casualties on the flat and in the surf, boat teams coming ashore.  A thin layer over craft.py, people.py
and motion.py (it adds no models of its own), shared by the wide shots (h02, h03 and later ones).

README
======
    import battle
    B = battle.Beach(t='07:00', seed=3, coll_prefix='h02')            # sea level, shoreline, rng, collections
    d = B.waterline(s)                       # d (m seaward of the shingle toe) of the water's edge at s, this tide
    d = B.grounding(s, draft)                # coming in from seaward, where a hull of that draft takes the ground
    c = B.craft('lcvp', s, d=None, lod='mid', yaw=0, ramp='down'|'up'|deg, burning=0..1, broach=0, **kw)
                                             # d None = grounded at its draft; vehicles ('sherman'...) on the ground
    c = B.run_in('lcvp', s, d, f0, f1, ...)  # under way toward the beach (craft.run_in: speed, bob, bow spray)
    s = B.man(kind, seed, x, y, bearing, pose='prone', state=dict(wet=.., sand=..))   # one static crowd-LOD man
    B.shingle_line(s0, s1, n)                # men pinned at the shingle bank (crouched, prone, kneeling, wounded)
    B.casualties(s0, s1, n, d0, d1)          # dead / wounded on the flat and in the shallows (no gore)
    g = B.boat_group(c, count=30, ...)       # a motion.crowd group spec for the men leaving a beached craft
    g = B.flat_group(s0, s1, count, ...)     # a crowd group crossing the flat from the water's edge to the shingle
    res = B.crowd([g, ...], camera, frames)  # motion.crowd with world ground and this tide's water
    B.smoke(f0, f1)                          # oil smoke on every burning craft (call between fx.init / fx.finish)
  Round 2 (reference-driven staging, LOOK.md R4 / R1): men are no longer scattered at random.
    men = B.knot(x, y, n=7, enemy=None, obstacle=dict(r=0.55, legs=[az...]) | None, casualty=True, lod='mid',
                 seed=0, kinds=None, state=None, roles=None, spread=1.0)
                                             # a believable group of 4-9 men in the lee of an obstacle (or round a
                                             # wounded man): huddled against the steel, kneeling low, hugging the
                                             # sand behind, a casualty with an aid man over him, a man slumped
                                             # against the beam.  enemy = compass bearing the fire comes FROM the
                                             # men's point of view (default: landward at that spot); every man is
                                             # put on the real ground with people.place (no floating, no sinking)
                                             # and no two men overlap.  s['knot'] = dict(role=, pose=) on each.
    a, b = B.drag_pair(x, y, travel=bearing, lod='mid', seed=0)      # one man dragging another by the webbing
    B.floaters(s0, s1, n)                    # bodies face down in the wash at the water's edge (pose 'float')
    battle.breathe(men, f0, f1, seed=0, flinch=[frames] | rate)       # static men are not statues: breathing in
                                             # the chest, small head movement, ducking at near misses (keyframes
                                             # on four spine bones; the dead are left alone)
    battle.knot(...) / battle.drag_pair(...) are also module functions taking ground_z= and coll= (no world needed:
    blender/shots/s2_men_test.py stages them on a plain set).
    B.man(..., pose=) now uses people.place: static men follow the slope (low poses tilt with the sand, upright
    poses plant each foot); pose='float' puts the man on the sea surface.
  Round 2b (after the side-by-side review: frames far emptier than the references, men upright beside the cover):
    men = B.stage_flat(s0, s1, d0, d1, knots=4, loose=14, cam=(x, y), near=24, seed=0, casualty=0.55, runners=0.25)
                                             # THE way to fill a patch of the flat for a ground-level frame: knots
                                             # behind the real obstacles standing in the patch (nearest the camera
                                             # first, opened toward it, 'mid' LOD inside `near` metres), and single
                                             # men between them - dead with blood under them, prone, wounded, on
                                             # hands and knees, runners caught mid-stride.  LOOK.md rule 6 asks for
                                             # 15-40 men in frame: knots=4, loose=14 gives about 35.
    knot(..., open_to=bearing toward the camera, blood=True): the knot opens toward the lens (flat men on the
                                             # camera side, kneeling / huddled men behind them); only LOW poses by
                                             # default; everybody stays inside the lee sector (LEE_HALF_ANGLE) and
                                             # clear of the beams (obstacle=dict(r=, legs=[...]) gives the real
                                             # beams; 'hedgehog' keeps men over 0.9 m tall 0.95 m from its centre);
                                             # a blood_pool() lies under the casualty.
    battle.blood_pool(x, y, r=0.6, ground_z=, coll=)   # dark wet blood soaked into the sand (no gore)
    B.smoke_bank(s0, s1, f0, f1)             # a thin drifting bank of grass-fire smoke and dust over the bluff

Bearings are compass degrees (0 north = +Y, 90 east).  Static men are people.make_soldier(lod='crowd') posed with
people.pose and grounded on world.ground_z; they cost a fraction of an animated crowd man and are meant for the
pinned, the wounded and the dead at 40 m and beyond (closer, use motion.crowd / hero LODs).

Sourced: who was where and when (research/assault.md sections 2-4: Easy Red nearly empty at 07:00, Fox Green
overcrowded under WN61 / WN62, men pinned at the shingle, the dead and wounded at the water's edge ahead of the rising
tide, burning craft and vehicles), craft drafts (forces.json craft[]), the beach profile (world.py).  Invented:
every individual position, pose and count - they are seeded and deterministic (seed=).
"""
import math, random, zlib
import bpy
from mathutils import Vector

DRAFT = dict(lcvp=0.72, lca=0.60, lcm3=0.95, lct5=1.10, lci=1.45, dukw=0.9, sherman=0.0, sherman_wading=0.0,
             sherman_dozer=0.0, sherman_dd=0.0, jeep=0.0, m7=0.0)          # forward drafts, forces.json craft[]
VEHICLES = ('sherman', 'sherman_wading', 'sherman_dozer', 'jeep', 'm7')


def _rng(*key):
    return random.Random(zlib.crc32(':'.join(str(k) for k in key).encode()))


class Beach:
    def __init__(self, t, seed=0, coll_prefix='battle'):
        import world, ok
        self.t = t
        self.seed = seed
        self.sea = world.sea_level(t)
        self.coll_craft = ok.collection(f'{coll_prefix}_craft')
        self.coll_men = ok.collection(f'{coll_prefix}_men')
        self.crafts = []
        self.burning = []
        self.static_men = []
        self.n = 0

    # ------------------------------------------------------------------------------------------ geometry helpers
    def gz(self, x, y):
        import world
        return float(world.ground_z(x, y))

    def xy(self, s, d):
        import world
        x, y = world.shore_xy(s, d)
        return float(x), float(y)

    def depth(self, s, d):
        x, y = self.xy(s, d)
        return self.sea - self.gz(x, y)

    def landward(self, s):
        """Compass bearing pointing inland (against the shore normal) at s."""
        import world
        (_o, _a, sw) = world.shore_frame(s)
        return math.degrees(math.atan2(-sw[0], -sw[1])) % 360.0

    def waterline(self, s, d_max=400.0):
        """First d (from the shingle toe going seaward) where the sea covers the sand (runnels inside dry bars count
        as water only when they connect: we take the first wet point)."""
        d = 0.0
        while d < d_max:
            if self.depth(s, d) > 0.02:
                return d
            d += 1.0
        return d_max

    def grounding(self, s, draft, d_from=700.0):
        d = d_from
        while d > 0:
            if self.depth(s, d) < draft:
                return d
            d -= 1.0
        return 0.0

    # ------------------------------------------------------------------------------------------ craft
    def craft(self, kind, s, d=None, lod='mid', yaw=0.0, ramp='down', burning=0.0, broach=0.0, name=None,
              wet=0.7, dirt=0.35, **kw):
        """A craft or vehicle at shore position s.  Vessels: d None = grounded where the water is as deep as their
        forward draft; the root sits at the sea level (design waterline).  Vehicles stand on the ground at d.
        broach: degrees of roll (a craft swung broadside and heeled by the surf)."""
        import craft
        self.n += 1
        name = name or f'{kind}_{self.n}'
        veh = kind in VEHICLES
        if d is None:
            d = self.grounding(s, DRAFT.get(kind, 0.8)) if not veh else self.waterline(s) - 8.0
        c = craft.build(kind, name=name, coll=self.coll_craft, lod=lod, **kw)
        hdg = (self.landward(s) + yaw) % 360.0
        L = float(c.info.get('length', 10.0))
        bx, by = self.xy(s, d)
        f = Vector((math.sin(math.radians(hdg)), math.cos(math.radians(hdg)), 0))
        # d is where the BOW is: move the root (midships) back by half the length
        rx, ry = bx - f.x * L * 0.5 * (0 if veh else 1), by - f.y * L * 0.5 * (0 if veh else 1)
        if veh:
            craft.place(c, rx, ry, hdg, z=self.gz(rx, ry))
        else:
            afloat = 'float_z' in c.info
            craft.place(c, rx, ry, hdg, z=self.sea + 0.03, roll_deg=broach, afloat=afloat)
            craft.to_sea(c)
        craft.set_state(c, wet=wet, dirt=dirt, burn=burning)
        if 'ramp' in c.pivots and ramp is not None:
            if ramp == 'down':
                try:
                    craft.set_ramp_to_ground(c)
                except Exception as e:
                    print('[battle] ramp', name, e)
            elif ramp == 'up':
                craft.set_ramp(c, 0.0)
            else:
                craft.set_ramp(c, float(ramp))
        if 'door_p' in c.pivots and ramp == 'down':
            craft.set_doors(c, 1.0)
        c.info['battle'] = dict(s=s, d=d, hdg=hdg, burning=burning)
        self.crafts.append(c)
        if burning > 0.3:
            self.burning.append(c)
        return c

    def run_in(self, kind, s, d, f0, f1, lod='far', yaw=0.0, name=None, speed_kn=None, spray=True, **kw):
        import craft
        self.n += 1
        name = name or f'{kind}_run_{self.n}'
        c = craft.build(kind, name=name, coll=self.coll_craft, lod=lod, **kw)
        hdg = (self.landward(s) + yaw) % 360.0
        x, y = self.xy(s, d)
        craft.run_in(c, f0, f1, x, y, hdg, z=self.sea, speed_kn=speed_kn, seed=self.n + self.seed, spray=spray)
        craft.to_sea(c)
        craft.set_state(c, wet=0.6, dirt=0.25)
        self.crafts.append(c)
        return c

    def smoke(self, f0, f1, height=180.0, dens=1.0):
        """Oil smoke columns on the burning craft (fx.init must have been called).  dens scales the smoke density
        (fx.smoke_column dens_scale: ~0.03 for wide shots from altitude - the long plume is 100+ overlapping 30 m puffs)."""
        import fx
        for k, c in enumerate(self.burning):
            p = c.root.matrix_world.translation
            fx.smoke_column((p.x, p.y, p.z + 0.8), f0, f1, 'oil', height=height, seed=self.seed * 31 + k,
                            spread=0.8 + 0.4 * c.info['battle']['burning'], dens_scale=dens)

    def smoke_bank(self, s0, s1, f0, f1, d_range=(-160.0, -40.0), spacing=45.0, radius=(22.0, 42.0), dens=0.03,
                   height=(8.0, 30.0), color=(0.40, 0.40, 0.385), drift=0.35, seed=0):
        """A broad, thin bank of drifting smoke and dust over the bluff (defences.json smoke_dust: the bombardment's
        grass fires and dust hid the landmarks; NW wind -> drifting SE along the bluff).  fx.grass_fire_smoke makes
        the sources (small, dense); this is the haze they feed: large flattened puffs, long-lived, already established
        at f0.  Needs fx.init."""
        import fx
        fps = fx.STATE['fps']
        r = _rng('bank', self.seed, seed, s0, s1)
        out = []
        s = s0
        while s < s1:
            d = r.uniform(*d_range)
            x, y = self.xy(s, d)
            z = self.gz(x, y) + r.uniform(*height)
            life = r.uniform(90.0, 150.0)
            born = f0 - r.uniform(0.2, 0.8) * life * fps
            out.append(fx.puff((x, y, z), born, life, radius[0] * 0.8, r.uniform(*radius), r.uniform(4, 12), color,
                               dens * r.uniform(0.6, 1.3), drift=drift, seed=r.uniform(0, 100), squash=0.45, keys=6,
                               expand_tau=life * 0.3, dens_tau=life * 2.0))
            s += spacing * r.uniform(0.6, 1.4)
        return out

    # ------------------------------------------------------------------------------------------ static men
    def man(self, kind, seed, x, y, bearing, pose='prone', hold=None, state=None, name=None, z=None, lod='crowd'):
        """One static man on the real ground (round 2: people.place - low poses tilt to the sand, upright poses plant
        each foot on the slope; pose 'float' is put on the sea surface).  z overrides the ground height."""
        import people
        rz = math.radians(180.0 - bearing)                       # people face -Y at rot_z 0
        s = people.make_soldier(kind, seed, lod=lod, coll=self.coll_men, loc=(x, y, 0.0), rot_z=rz,
                                name=name, pose=None)
        if pose == 'float' and z is None:
            z = self.sea - 0.04
        people.place(s, pose, (x, y), bearing=bearing, ground_z=self.gz, hold=hold, z=z)
        if state:
            people.set_state(s, **state)
        self.static_men.append(s)
        return s

    def knot(self, x, y, n=7, enemy=None, **kw):
        """A staged group of men at (x, y) (see battle.knot).  enemy defaults to the landward bearing here."""
        import world
        if enemy is None:
            s_, _d = world.shore_sd(x, y)
            enemy = self.landward(float(s_))
        kw.setdefault('coll', self.coll_men)
        kw.setdefault('state', dict(wet_z=self.sea + 1.35))
        men = knot(x, y, n=n, enemy=enemy, ground_z=self.gz, seed=kw.pop('seed', 0) + self.seed * 977, **kw)
        self.static_men += men
        return men

    def stage_flat(self, s0, s1, d0, d1, knots=4, loose=14, cam=None, near=24.0, seed=0, casualty=0.55,
                   runners=0.25, kinds=None, n_range=(4, 8), aim=None, cone_deg=13.0):
        """Round 2b: fill a patch of the tidal flat (shore coordinates s0..s1, d0..d1) the way the reference frames
        are filled (LOOK.md rule 6: 15-40 men in frame, in knots that overlap in depth, single men between them):
          * a knot of n_range men behind `knots` of the obstacles standing in the patch (hedgehogs first, then
            ramps / stakes / Element C; the ones nearest the camera first), each opened toward the camera;
          * `loose` single men between the knots: the dead (face down, on their backs, blood under them), men
            hugging the sand, a wounded man, men on hands and knees, and - the fraction `runners` - men caught
            mid-stride in the bent-double run (static stride phases; add motion.crowd groups for moving ones).
        cam = (x, y) of the camera: knots within `near` metres are built at 'mid' LOD, the rest at 'crowd'.
        aim = (x, y) the camera looks at: the knots are then put behind obstacles INSIDE the view cone (cone_deg
        either side of the axis, nearest first) and three quarters of the single men too, so a long lens sees
        them stacked in depth instead of spread round the camera.
        Returns the list of people dicts (also appended to self.static_men).  Call BEFORE world.build() when you
        can (people build much faster in an empty scene); positions come from world_props.obstacles(), so set the
        obstacle density first (world_props.set_density) if the shot thickens the belts.
        Invented: every position, pose and count (seeded).  The record behind it: men bunched behind the obstacles,
        the dead and wounded lying on the flat, aid men working in the open (research/assault.md)."""
        import people, world, world_props
        r = _rng('stage', self.seed, seed, round(s0), round(s1), round(d0), round(d1))
        obs = [o for o in world_props.obstacles() if s0 <= o['s'] <= s1 and d0 <= o['d'] <= d1]
        keep = [(o['x'], o['y'], 0.9 if o['kind'] in ('element_c', 'ramp') else 0.6) for o in obs]
        pri = dict(hedgehog=0, ramp=1, stake=2, element_c=3)
        cx, cy = cam if cam is not None else self.xy(0.5 * (s0 + s1), d1 + 20.0)
        def off_axis(px, py):
            if aim is None:
                return 0.0
            a0 = math.atan2(aim[1] - cy, aim[0] - cx)
            a1 = math.atan2(py - cy, px - cx)
            return abs(math.degrees((a1 - a0 + math.pi) % (2 * math.pi) - math.pi))
        cand = sorted(obs, key=lambda o: (pri.get(o['kind'], 9) > 0, off_axis(o['x'], o['y']) > cone_deg,
                                          math.hypot(o['x'] - cx, o['y'] - cy)))
        if aim is not None:
            cand = [o for o in cand if math.hypot(o['x'] - cx, o['y'] - cy) > 6.0]
        out = []
        used = []
        for o in cand:
            if len(used) >= knots:
                break
            if any(math.hypot(o['x'] - u['x'], o['y'] - u['y']) < 5.0 for u in used):
                continue
            dist = math.hypot(o['x'] - cx, o['y'] - cy)
            brg = math.degrees(math.atan2(cx - o['x'], cy - o['y']))
            ob = 'hedgehog' if o['kind'] == 'hedgehog' else dict(r=0.35 if o['kind'] == 'stake' else 0.9)
            men = self.knot(o['x'], o['y'], n=r.randint(*n_range), obstacle=ob, casualty=r.random() < casualty,
                            lod='mid' if dist < near else 'crowd', seed=seed * 31 + len(used), kinds=kinds,
                            keep_out=[k for k in keep if (k[0], k[1]) != (o['x'], o['y'])] +
                            [(m['knot']['x'], m['knot']['y'], 0.5) for m in out if m.get('knot')],
                            open_to=brg, name=f'st{seed}_{len(used)}')
            out += men
            used.append(o)
        placed = list(keep) + [(m['knot']['x'], m['knot']['y'], 0.9) for m in out if m.get('knot')]
        kd = kinds or {'us_116_rifleman': 0.72, 'us_engineer': 0.12, 'us_bar_gunner': 0.08, 'us_16_rifleman': 0.08}
        k = tries = 0
        while k < loose and tries < loose * 30:
            tries += 1
            ss, dd = r.uniform(s0, s1), r.uniform(d0, d1)
            x, y = self.xy(ss, dd)
            if any(math.hypot(x - X, y - Y) < R + 1.0 for X, Y, R in placed):
                continue
            if self.depth(ss, dd) > 0.25:
                continue
            if aim is not None and tries < loose * 22 and (off_axis(x, y) > cone_deg) == (k % 4 != 3):
                continue                          # three of four inside the view cone
            u = r.random()
            land = self.landward(ss)
            if u < runners:
                pose = r.choice(('run_a', 'run_b', 'run_c', 'crouch_run'))
                brg = land + r.gauss(0, 14)
            else:
                v = r.random()
                pose = 'dead' if v < 0.26 else 'dead_back' if v < 0.42 else 'prone_hug' if v < 0.70 else \
                    'prone' if v < 0.82 else 'hands_knees' if v < 0.92 else 'wounded'
                brg = r.uniform(0, 360) if pose.startswith('dead') else land + r.gauss(0, 20)
            dead = pose.startswith('dead')
            st = dict(wet=r.uniform(0.8, 1.0), wet_z=self.sea + 1.35, sand=r.uniform(0.5, 0.95),
                      blood=r.uniform(0.6, 0.9) if dead else 0.0)
            dist = math.hypot(x - cx, y - cy)
            m = self.man(_pick(kd, r), r.randrange(1 << 16), x, y, brg, pose, state=st, name=f'st{seed}_l{k}',
                         lod='mid' if dist < near * 0.6 else 'crowd')
            if dead and r.random() < 0.8:
                blood_pool(x, y, r.uniform(0.45, 0.75), self.gz, self.coll_men, seed=k, name=f'st{seed}_bl{k}')
            placed.append((x, y, 0.9))
            out.append(m)
            k += 1
        return out

    def drag_pair(self, x, y, travel=None, **kw):
        import world
        if travel is None:
            s_, _d = world.shore_sd(x, y)
            travel = self.landward(float(s_))
        kw.setdefault('coll', self.coll_men)
        kw.setdefault('state', dict(wet_z=self.sea + 1.35))
        a, b = drag_pair(x, y, travel, ground_z=self.gz, seed=kw.pop('seed', 0) + self.seed * 977, **kw)
        self.static_men += [a, b]
        return a, b

    def floaters(self, s0, s1, n, seed=0, kinds=None, depth=(0.25, 0.9)):
        """Bodies floating face down in the wash (assault.md: the dead washed in with the rising tide).  Placed where
        the water is depth[0]..depth[1] m deep, lying along the wave line, on the sea surface (pose 'float')."""
        kinds = kinds or {'us_116_rifleman': 0.7, 'us_16_rifleman': 0.2, 'us_engineer': 0.1}
        r = _rng('float', self.seed, seed, s0, s1)
        out = []
        tries = 0
        while len(out) < n and tries < n * 12:
            tries += 1
            s = r.uniform(s0, s1)
            wl = self.waterline(s)
            d = wl + r.uniform(1.0, 30.0)
            dep = self.depth(s, d)
            if not (depth[0] <= dep <= depth[1]):
                continue
            x, y = self.xy(s, d)
            b = self.landward(s) + 90.0 * r.choice((-1, 1)) + r.gauss(0, 25)
            st = dict(wet=1.0, wet_z=self.sea + 3.0, sand=0.0)
            out.append(self.man(_pick(kinds, r), r.randrange(1 << 16), x, y, b, 'float', state=st,
                                name=f'float_{int(s0)}_{len(out)}'))
        return out

    def shingle_line(self, s0, s1, n, kinds=None, seed=0, d_range=(-3.0, 2.5)):
        """Men pinned against the shingle bank (assault.md: the survivors of the first waves lay at the shingle and
        the sea wall, unable to go on): crouched or prone facing the bluff, a few kneeling to fire, wounded among
        them; clustered in knots as they reached it boat team by boat team."""
        kinds = kinds or {'us_16_rifleman': 0.55, 'us_116_rifleman': 0.15, 'us_bar_gunner': 0.08,
                          'us_engineer': 0.1, 'us_medic': 0.04, 'us_officer': 0.04, 'us_radioman': 0.04}
        r = _rng('shingle', self.seed, seed, s0, s1)
        out = []
        knots = max(1, n // 7)
        centres = sorted(r.uniform(s0, s1) for _ in range(knots))
        for i in range(n):
            sc_ = centres[i % knots] + r.gauss(0, 9.0)
            dd = r.uniform(*d_range)
            x, y = self.xy(sc_, dd)
            u = r.random()
            pose = 'prone' if u < 0.26 else 'prone_hug' if u < 0.42 else 'crouch' if u < 0.52 else \
                'huddle' if u < 0.62 else 'sit_hunched' if u < 0.70 else 'kneel_aim' if u < 0.78 else \
                'wounded' if u < 0.9 else 'dead'
            b = self.landward(sc_) + r.gauss(0, 14)
            kind = _pick(kinds, r)
            st = dict(wet=r.uniform(0.6, 1.0), wet_z=self.sea + 1.2, sand=r.uniform(0.4, 0.9), dirt=0.5)
            out.append(self.man(kind, r.randrange(1 << 16), x, y, b, pose, state=st,
                                name=f'pinned_{int(s0)}_{i}'))
        return out

    def casualties(self, s0, s1, n, d0, d1, seed=0, kinds=None):
        """The dead and the badly wounded on the flat and at the water's edge (no gore: they lie still).  In water
        deeper than ~0.4 m they are left out (the crowd system floats bodies)."""
        kinds = kinds or {'us_16_rifleman': 0.6, 'us_116_rifleman': 0.2, 'us_engineer': 0.12, 'us_medic': 0.03,
                          'us_bar_gunner': 0.05}
        r = _rng('cas', self.seed, seed, s0, s1, d0, d1)
        out = []
        tries = 0
        while len(out) < n and tries < n * 6:
            tries += 1
            s = r.uniform(s0, s1)
            d = r.uniform(d0, d1)
            dep = self.depth(s, d)
            if dep > 0.4:
                continue
            x, y = self.xy(s, d)
            u = r.random()
            pose = 'dead' if u < 0.45 else 'dead_back' if u < 0.72 else 'wounded'
            b = self.landward(s) + r.uniform(-90, 90)
            st = dict(wet=1.0 if dep > -0.3 else r.uniform(0.6, 1.0), wet_z=self.sea + 1.5, sand=r.uniform(0.5, 1.0),
                      blood=r.uniform(0.0, 0.4))
            out.append(self.man(_pick(kinds, r), r.randrange(1 << 16), x, y, b, pose, state=st,
                                name=f'cas_{int(s0)}_{len(out)}'))
        return out

    # ------------------------------------------------------------------------------------------ crowd groups
    def boat_group(self, c, count=30, exit=1, seq=None, kinds=None, boat_team=False, fall=None, goal_d=-2.0,
                   seed=0, **kw):
        """motion.crowd group for the men leaving a grounded craft c whose ramp is down from frame `exit`."""
        bt = c.info['battle']
        bpy.context.view_layer.update()
        M = c.root.matrix_world
        typ = 'lca' if c.kind == 'lca' else 'lcvp'
        hinge = M @ Vector((0.0, 5.50 if typ == 'lcvp' else 6.0, -0.33))
        deck = (M @ Vector((0.0, 2.0, -0.42 if typ == 'lcvp' else -0.30))).z
        gx, gy = self.xy(bt['s'], goal_d)
        g = dict(count=count, seed=self.seed * 101 + seed,
                 lcvp=dict(type=typ, pos=(hinge.x, hinge.y), heading=180.0 - bt['hdg'], deck_z=deck, cols=3,
                           exit=exit, row_gap=14, gap=12),
                 path=[(gx, gy)], seq=seq or [dict(act='auto', until_s=400.0)], speed_spread=0.12, fatigue=0.5,
                 stagger=0.4, crawl_surf=0.08, fall=fall)
        if boat_team:
            g['boat_team'] = True
        else:
            g['kinds'] = kinds or {'us_16_rifleman': 0.75, 'us_bar_gunner': 0.1, 'us_engineer': 0.08,
                                   'us_officer': 0.04, 'us_medic': 0.03}
        g.update(kw)
        return g

    def flat_group(self, s0, s1, count, d_start=None, d_goal=-1.0, start=1, start_spread=60, seed=0, kinds=None,
                   fall=None, **kw):
        """Men crossing the flat from the water's edge (or d_start) to the shingle; one group per call, spread
        laterally over s0..s1 by sub-paths (each man picks his lane by the crowd's lateral offset)."""
        sm = 0.5 * (s0 + s1)
        d0 = self.waterline(sm) + 3.0 if d_start is None else d_start
        a = self.xy(sm, d0)
        b = self.xy(sm, d_goal)
        g = dict(count=count, seed=self.seed * 103 + seed, path=[a, b], start=start, start_spread=start_spread,
                 lateral=0.5 * abs(s1 - s0), seq=[dict(act='auto', until_s=600.0)], speed_spread=0.15, fatigue=0.55,
                 stagger=0.5, fall=fall,
                 kinds=kinds or {'us_16_rifleman': 0.7, 'us_bar_gunner': 0.1, 'us_engineer': 0.12,
                                 'us_officer': 0.04, 'us_medic': 0.04})
        g.update(kw)
        return g

    def crowd(self, groups, camera, frames, name='battle', **kw):
        import motion, world
        kw.setdefault('max_lod', (0, 0))
        res = motion.crowd(dict(name=name, groups=groups), coll=self.coll_men,
                           ground_z=lambda x, y: float(world.ground_z(x, y)), water_z=self.sea, camera=camera,
                           frames=frames, **kw)
        return res


def _pick(kinds, r):
    if isinstance(kinds, str):
        return kinds
    tot = sum(kinds.values())
    u = r.uniform(0, tot)
    for k, w in kinds.items():
        u -= w
        if u <= 0:
            return k
    return list(kinds)[-1]


# ====================================================================================================== staging
# Round 2: reference-driven staging (LOOK.md R4: men behind hedgehogs at ground level; R1: the same from a gun).
# role: pose, facing ('enemy' | 'away' | 'to' = toward the casualty), where in the lee of the cover (distance behind
# the obstacle edge, lateral offset: + = to the LEFT of a man looking at the enemy), footprint circles
# [(metres forward of the armature origin, radius)], no breathing for the dead.
_UP = [(0.0, 0.36)]
_PRONE = [(0.55, 0.30), (0.0, 0.32), (-0.5, 0.28), (-0.95, 0.24)]
_SUPINE = [(-0.55, 0.30), (0.0, 0.32), (0.5, 0.28), (0.95, 0.24)]
_SIT = [(-0.22, 0.34), (0.3, 0.26), (0.75, 0.2)]
ROLES = {
    'huddle':      dict(pose='huddle', face='enemy', dist=0.42, lat=0.0, fp=[(-0.05, 0.36), (0.3, 0.25)]),
    'huddle_lean': dict(pose='huddle_lean', face='enemy', dist=0.50, lat=0.62, fp=[(-0.05, 0.36), (0.3, 0.25)]),
    'kneel_low':   dict(pose='kneel_low', face='enemy', dist=1.00, lat=-0.70, fp=[(0.0, 0.38), (-0.4, 0.2)]),
    'crouch':      dict(pose='crouch', face='enemy', dist=1.5, lat=-0.3, fp=_UP),
    'prone_hug':   dict(pose='prone_hug', face='enemy', dist=2.0, lat=0.5, fp=_PRONE),
    'prone':       dict(pose='prone', face='enemy', dist=1.5, lat=-1.5, fp=_PRONE),
    'sit':         dict(pose='sit_hunched', face='away', dist=0.62, lat=-0.55, fp=_SIT),
    'slumped':     dict(pose='slumped', face='away', dist=0.50, lat=0.1, fp=_SIT, still=True),
    'hands_knees': dict(pose='hands_knees', face='enemy', dist=2.6, lat=-0.9, fp=[(0.35, 0.3), (-0.3, 0.32)]),
    'kneel_aim':   dict(pose='kneel_aim', face='enemy', dist=0.9, lat=1.5, fp=[(0.0, 0.38), (-0.4, 0.2)]),
    'casualty':    dict(pose='dead_back', face='any', dist=2.9, lat=-0.2, fp=_SUPINE, still=True),
    'wounded':     dict(pose='wounded', face='any', dist=2.9, lat=-0.2, fp=_SIT),
    'medic':       dict(pose='medic_kneel', face='to', dist=0.0, lat=0.0, fp=[(-0.1, 0.36)]),
    'helper':      dict(pose='kneel_low', face='to', dist=0.0, lat=0.0, fp=[(0.0, 0.38)]),
}
# who is in a knot of n men, in order of placement (the first men get the best cover).  Round 2b: LOW poses only by
# default - from the gun (ref spr014) nobody behind an obstacle is upright; 'crouch' and 'kneel_aim' remain as
# roles for roles=[...] but are no longer in the default order.
KNOT_ORDER = ('huddle', 'huddle_lean', 'casualty', 'medic', 'kneel_low', 'prone_hug', 'sit', 'prone', 'helper',
              'hands_knees', 'prone_hug', 'huddle')
# how high a man in each pose stands (m): for the beams of the obstacle over him (knot(): nobody is put where a
# beam passes lower than his body) and for 'open_to' (low men on the camera side)
POSE_H = dict(huddle=0.95, huddle_lean=0.95, kneel_low=1.05, crouch=1.3, prone_hug=0.4, prone=0.45, sit_hunched=0.95,
              slumped=0.85, hands_knees=0.8, kneel_aim=1.2, dead_back=0.4, wounded=0.7, medic_kneel=1.05)
LEE_HALF_ANGLE = 32.0          # the lee of an obstacle: men stay inside this half-angle behind it (plus 0.25 m)
KNOT_KINDS = {'us_116_rifleman': 0.70, 'us_bar_gunner': 0.08, 'us_engineer': 0.10, 'us_officer': 0.05,
              'us_radioman': 0.04, 'us_16_rifleman': 0.03}


def _compass(b):
    """Unit xy of a compass bearing (0 = +Y north, 90 = +X east)."""
    return math.sin(math.radians(b)), math.cos(math.radians(b))


def _circles(x, y, bearing, fp):
    fx_, fy_ = _compass(bearing)
    return [(x + fx_ * f, y + fy_ * f, r) for f, r in fp]


def _clash(cs, placed, slack=0.06):
    for (x, y, r) in cs:
        for (X, Y, R) in placed:
            if (x - X) ** 2 + (y - Y) ** 2 < (r + R - slack) ** 2:
                return True
    return False


def blood_pool(x, y, r=0.6, ground_z=None, coll=None, seed=0, name='blood'):
    """Round 2b: blood soaked into the wet sand under a casualty (refs spr016 / spr013: dark red, wet, spreading in
    the runnels) - a thin irregular patch lying on the ground, glossy and dark; restrained in size (r about 0.6 m).
    Returns the object.  Invented detail; no gore."""
    import bpy
    rr = _rng('blood', seed, round(x, 2), round(y, 2))
    gz = ground_z or (lambda a, b: 0.0)
    n = 28
    ph = [rr.uniform(0, 6.3) for _ in range(4)]
    verts = [(0.0, 0.0, 0.0)]
    for i in range(n):
        a = 2 * math.pi * i / n
        rad = r * (0.72 + 0.20 * math.sin(2 * a + ph[0]) + 0.14 * math.sin(3 * a + ph[1]) + 0.10 * math.sin(5 * a + ph[2]) +
                   0.07 * math.sin(9 * a + ph[3]))
        for fr_ in (0.55, 1.0):
            verts.append((math.cos(a) * rad * fr_, math.sin(a) * rad * fr_ * 0.8, 0.0))
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((0, 1 + 2 * i, 1 + 2 * j))
        faces.append((1 + 2 * i, 2 + 2 * i, 2 + 2 * j, 1 + 2 * j))
    yaw = rr.uniform(0, 6.3)
    cy_, sy_ = math.cos(yaw), math.sin(yaw)
    W = []
    for vx, vy, _z in verts:
        wx, wy = x + vx * cy_ - vy * sy_, y + vx * sy_ + vy * cy_
        W.append((wx - x, wy - y, float(gz(wx, wy)) + 0.006 - float(gz(x, y))))
    me = bpy.data.meshes.new(name)
    me.from_pydata(W, [], faces)
    edge = me.attributes.new('bl_edge', 'FLOAT', 'POINT')
    edge.data.foreach_set('value', [0.0] + [0.35, 1.0] * n)
    for p_ in me.polygons:
        p_.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, y, float(gz(x, y)))
    (coll or bpy.context.scene.collection).objects.link(ob)
    m = bpy.data.materials.get('bt_blood')
    if m is None:
        m = bpy.data.materials.new('bt_blood')
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (0.085, 0.006, 0.005, 1)
        b.inputs['Roughness'].default_value = 0.16
        at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'bl_edge'
        tc = nt.nodes.new('ShaderNodeTexCoord')
        no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 9.0; no.inputs['Detail'].default_value = 5.0
        nt.links.new(tc.outputs['Object'], no.inputs['Vector'])
        add = nt.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'
        nt.links.new(no.outputs['Fac'], add.inputs[0]); add.inputs[1].default_value = 0.9
        nt.links.new(at.outputs['Fac'], add.inputs[2])
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'
        mr.inputs['From Min'].default_value = 1.05; mr.inputs['From Max'].default_value = 0.75
        mr.inputs['To Min'].default_value = 0.0; mr.inputs['To Max'].default_value = 0.92
        nt.links.new(add.outputs[0], mr.inputs['Value'])
        nt.links.new(mr.outputs[0], b.inputs['Alpha'])
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    me.materials.append(m)
    ob.visible_shadow = False
    return ob


def _beam_low(px, py, x, y, legs, r=0.3):
    """Height (m) of the lowest hedgehog beam passing over the point (px, py), or None.  legs = compass bearings of
    the beam ends that stand on the ground; each beam runs from there (0.95 m out, on the sand) through the centre
    (about 0.65 m up) to its upper end the same distance beyond (about 1.3 m up)."""
    low = None
    for az in legs:
        ax_, ay_ = _compass(az)
        t = (px - x) * ax_ + (py - y) * ay_              # + toward the grounded end
        lat = abs(-(px - x) * ay_ + (py - y) * ax_)
        if -1.05 <= t <= 1.05 and lat < r:
            h = 0.65 * (1.0 - t / 0.95)
            low = h if low is None else min(low, h)
    return low


def knot(x, y, n=7, enemy=0.0, ground_z=None, obstacle='hedgehog', casualty=True, lod='mid', seed=0, kinds=None,
         state=None, roles=None, spread=1.0, coll=None, name=None, keep_out=None, open_to=None, blood=True):
    """Stage a believable group of 4-9 men at (x, y): in the lee of an obstacle standing at (x, y), or round a wounded
    man when obstacle is None.

      enemy      compass bearing from the men TOWARD the enemy (the bluff): cover is on that side of them
      obstacle   'hedgehog' (keep-out radius 0.55 m) | dict(r=keep-out radius, legs=[compass bearings of beams that
                 reach the ground, kept clear for 1.3 m]) | None
      casualty   True: a man down behind the group with an aid man kneeling over him (and a helper when n >= 9)
      roles      explicit list of ROLES keys (overrides the default order KNOT_ORDER[:n])
      lod        people LOD for the whole group ('mid' within ~25 m of the camera, 'crowd' beyond)
      state      people.set_state overrides (wet, wet_z, sand, dirt, blood); defaults: soaked, sandy
      spread     scales the distances (1 = tight, as men bunch behind a hedgehog)
      keep_out   extra circles [(x, y, r)] nobody may be placed in (other obstacles, other knots)
      open_to    round 2b: compass bearing from the knot toward the CAMERA.  The knot then opens that way: the men
                 lying flat (prone, the casualty) are staged on the camera's side of the lee and the kneeling /
                 huddled men on the far side, so the lens sees backs and helmets in depth, not one man's pack
      blood      round 2b: True puts a blood_pool() under a dead / wounded man and more blood on him
    Round 2b rules: only LOW poses by default (KNOT_ORDER), everybody inside the lee sector behind the obstacle
    (LEE_HALF_ANGLE), and nobody where a beam of the obstacle passes lower than his body (legs= given: the real
    beams; 'hedgehog': men taller than 0.9 m keep 0.95 m from its centre) - 'slumped' alone leans on the steel.
    Positions are seeded; nobody overlaps (footprint circles per pose); each man is put on the ground with
    people.place.  Returns the people dicts, each with s['knot'] = dict(role=, pose=, x=, y=, bearing=).
    Invented: every position and pose (the record says men bunched behind the obstacles and the aid men worked in
    the open - research/assault.md); deterministic for a seed."""
    import people
    r = _rng('knot', seed, round(x, 2), round(y, 2), n)
    kinds = kinds or KNOT_KINDS
    ex, ey = _compass(enemy)
    lx, ly = -ey, ex                                   # left of a man facing the enemy
    ob_r = 0.0
    legs_ = []
    side_cam = 0
    if open_to is not None:
        cx0, cy0 = _compass(open_to)
        dl = cx0 * lx + cy0 * ly
        side_cam = 1 if dl > 0.15 else -1 if dl < -0.15 else 0
    placed = list(keep_out or [])
    if obstacle is not None:
        ob = dict(r=0.55) if obstacle == 'hedgehog' else dict(obstacle)
        ob_r = float(ob.get('r', 0.55))
        placed.append((x, y, ob_r))
        legs_ = list(ob.get('legs', []))
        for az in legs_:
            ax_, ay_ = _compass(az)
            for t in (0.5, 0.85, 1.2):
                placed.append((x + ax_ * t, y + ay_ * t, 0.12))
    order = list(roles) if roles else [k for k in KNOT_ORDER if casualty or k not in ('casualty', 'medic', 'helper')]
    if not roles:
        if n < 9 and 'helper' in order:
            order.remove('helper')
        order = order[:n]
        if casualty and r.random() < 0.4 and 'casualty' in order:
            order[order.index('casualty')] = 'wounded'
        if obstacle is not None and r.random() < 0.35 and 'sit' in order:
            order[order.index('sit')] = 'slumped'
    st0 = dict(wet=None, wet_z=None, sand=None, dirt=0.5)
    st0.update(state or {})
    men = []
    cas = None
    gz = ground_z or (lambda a, b: 0.0)
    for i, role in enumerate(order):
        R = ROLES[role]
        fp = R['fp']
        ok_ = False
        for t in range(60):
            j = 0.10 + 0.045 * t                        # the jitter grows until the man fits
            if R['face'] == 'to' and cas is not None:
                # beside the casualty's chest, facing him
                cx, cy, cb = cas
                side = 1 if (i + t // 6) % 2 == 0 else -1
                bx, by = _compass(cb)
                # the casualty's trunk is behind his origin when supine / sitting: go 0.25 m toward his head
                hx, hy = cx - bx * (0.25 + r.uniform(-0.2, 0.25)), cy - by * (0.25 + r.uniform(-0.2, 0.25))
                off = 0.62 + 0.02 * t
                px, py = hx + (-by) * side * off, hy + bx * side * off
                brg = math.degrees(math.atan2(hx - px, hy - py)) + r.gauss(0, 6)
            else:
                d = (ob_r + R['dist'] * spread + abs(r.gauss(0, j))) if obstacle is not None else \
                    (R['dist'] * 0.6 * spread + abs(r.gauss(0, j)))
                lat = R['lat'] * spread + r.gauss(0, j * 0.8)
                if side_cam and abs(R['lat']) > 0.05:
                    # low men toward the camera, tall men on the far side of the lee
                    lat = abs(lat) * (side_cam if POSE_H.get(R['pose'], 1.0) < 0.6 else -side_cam)
                if obstacle is not None:
                    lmax = d * math.tan(math.radians(LEE_HALF_ANGLE)) + 0.25
                    lat = max(-lmax, min(lmax, lat))
                px, py = x - ex * d + lx * lat, y - ey * d + ly * lat
                if R['face'] == 'enemy':
                    # men face the fire but turn in toward the cover / each other a little
                    brg = enemy + max(-35.0, min(35.0, -lat * 14.0)) + r.gauss(0, 7)
                elif R['face'] == 'away':
                    brg = enemy + 180.0 + r.gauss(0, 12)
                else:
                    brg = r.uniform(0, 360)
            cs = _circles(px, py, brg, fp)
            if _clash(cs, placed):
                continue
            if obstacle is not None and role != 'slumped':
                hp = POSE_H.get(R['pose'], 1.0)
                if legs_:
                    if any((_beam_low(cx_, cy_, x, y, legs_, 0.10 + 0.6 * cr_) or 9.0) < hp + 0.05
                           for cx_, cy_, cr_ in cs):
                        continue
                elif hp > 0.9 and any(math.hypot(cx_ - x, cy_ - y) < 0.95 + 0.5 * cr_ for cx_, cy_, cr_ in cs):
                    continue
            ok_ = True
            break
        if not ok_:
            continue
        kind = 'us_medic' if role == 'medic' else _pick(kinds, r)
        sd = r.randrange(1 << 16)
        s = people.make_soldier(kind, sd, lod=lod, coll=coll, loc=(px, py, 0.0), pose=None,
                                name=f'{name or "knot"}_{int(x)}_{int(y)}_{i}')
        people.place(s, R['pose'], (px, py), bearing=brg, ground_z=gz)
        st = dict(st0)
        if st['wet'] is None:
            st['wet'] = r.uniform(0.86, 1.0)        # (round 2b: was 0.75-1.0 - half-dry jackets were as pale as the sand)
        if st['sand'] is None:
            st['sand'] = r.uniform(0.55, 0.95)
        if role in ('casualty', 'wounded', 'slumped'):
            st.setdefault('blood', r.uniform(0.6, 0.95) if blood else r.uniform(0.3, 0.7))
        elif role in ('medic', 'helper') and blood:
            st.setdefault('blood', r.uniform(0.25, 0.5))
        people.set_state(s, **{k: v for k, v in st.items() if v is not None})
        s['knot'] = dict(role=role, pose=R['pose'], x=px, y=py, bearing=brg, still=bool(R.get('still')))
        placed += cs
        if role in ('casualty', 'wounded'):
            cas = (px, py, brg)
            if blood:
                bx_, by_ = _compass(brg)
                s['blood_pool'] = blood_pool(px - bx_ * 0.35, py - by_ * 0.35, r.uniform(0.5, 0.8), gz, coll, seed=sd,
                                             name=f'{name or "knot"}_blood_{i}')
        men.append(s)
    return men


def drag_pair(x, y, travel=0.0, ground_z=None, lod='mid', seed=0, kinds=None, state=None, coll=None, name=None):
    """One man dragging a wounded man by the collar / webbing toward `travel` (compass bearing).  The dragger walks
    backward, bent, both hands on the casualty's shoulder straps; the casualty lies on his back, shoulders off the
    sand, heels trailing.  The casualty is positioned so that the base of his neck is in the dragger's hands (the
    hand positions are read back from the posed rig).  Returns (dragger, casualty)."""
    import people
    import people_pose as pp
    r = _rng('drag', seed, round(x, 2), round(y, 2))
    kinds = kinds or KNOT_KINDS
    gz = ground_z or (lambda a, b: 0.0)
    face = travel + 180.0                               # both men face away from the direction of travel
    a = people.make_soldier(_pick(kinds, r), r.randrange(1 << 16), lod=lod, coll=coll, loc=(x, y, 0.0), pose=None,
                            name=f'{name or "drag"}_{int(x)}_{int(y)}_a')
    people.place(a, 'drag', (x, y), bearing=face, ground_z=gz)
    b = people.make_soldier(_pick(kinds, r), r.randrange(1 << 16), lod=lod, coll=coll, loc=(x, y, 0.0), pose=None,
                            name=f'{name or "drag"}_{int(x)}_{int(y)}_b')
    fx_, fy_ = _compass(face)
    bx, by = x + fx_ * 0.9, y + fy_ * 0.9
    for it in range(3):
        people.place(b, 'dragged', (bx, by), bearing=face + r.uniform(-6, 6) * (it == 0), ground_z=gz)
        bpy.context.view_layer.update()
        A, Bm = a['armature'], b['armature']
        hl = A.matrix_world @ A.pose.bones[pp.P_ + 'LeftHand'].tail
        hr = A.matrix_world @ A.pose.bones[pp.P_ + 'RightHand'].tail
        nk = Bm.matrix_world @ Bm.pose.bones[pp.P_ + 'Neck'].head
        hands = (hl + hr) * 0.5
        dx, dy = hands.x - nk.x, hands.y - nk.y
        if math.hypot(dx, dy) < 0.01:
            break
        bx, by = bx + dx, by + dy
    st = dict(wet=r.uniform(0.8, 1.0), sand=r.uniform(0.5, 0.9), dirt=0.5)
    st.update(state or {})
    people.set_state(a, **st)
    people.set_state(b, **dict(st, sand=1.0, blood=r.uniform(0.3, 0.7)))
    a['knot'] = dict(role='dragger', pose='drag', x=x, y=y, bearing=face, still=False)
    b['knot'] = dict(role='dragged', pose='dragged', x=bx, y=by, bearing=face, still=True)
    return a, b


STILL_POSES = ('dead', 'dead_back', 'float', 'slumped', 'dragged')


def breathe(men, f0, f1, seed=0, flinch=None, step=3, amp=1.0):
    """Static men are not statues (round 2): keyframes a breathing cycle in the chest (period 28-40 frames: men who
    have just run), small head movement, and a DUCK at every flinch frame (a near miss, a shell: the head goes down
    and the shoulders come up within 2 frames and ease back over about 12).
      flinch   None | [frames] (everybody ducks at those frames, each man 0-2 frames late) | float = random ducks
               per man per 100 frames
    Only Spine1 / Spine2 / Neck / Head are keyed (every `step` frames, Bezier); hands on a weapon follow through the
    rig constraints.  The dead (STILL_POSES, knot roles marked still) are skipped.  Works on any people dict with a
    static pose - call it AFTER the men are placed."""
    import people_pose as pp
    from mathutils import Quaternion
    bones = (('Spine1', 0.9, 0.22), ('Spine2', 1.1, 0.28), ('Neck', -0.5, 0.55), ('Head', -0.3, 0.35))
    n = 0
    for s in men:
        if s.get('pose') in STILL_POSES or (s.get('knot') or {}).get('still'):
            continue
        arm = s['armature']
        r = _rng('breathe', seed, arm.name)
        T = r.uniform(28.0, 40.0)
        ph = r.uniform(0, 2 * math.pi)
        fl = []
        if isinstance(flinch, (list, tuple)):
            fl = [(f + r.randint(0, 2), r.uniform(9.0, 16.0)) for f in flinch]
        elif flinch:
            k = flinch * (f1 - f0) / 100.0
            fl = [(r.uniform(f0, f1), r.uniform(7.0, 15.0)) for _ in range(int(k) + (r.random() < k - int(k)))]
        bpy.context.view_layer.update()
        lat = arm.pose.bones[pp.P_ + 'Hips'].matrix.to_3x3().col[0].normalized()      # the man's left, armature space
        base = {}
        for bn, _a, _f in bones:
            pbn = arm.pose.bones[pp.P_ + bn]
            pbn.rotation_mode = 'QUATERNION'
            ax = (pbn.matrix.to_3x3().inverted() @ lat).normalized()
            base[bn] = (pbn.rotation_quaternion.copy(), ax)
        hy = r.uniform(0, 100)
        for f in range(int(f0), int(f1) + 1, step):
            duck = 0.0
            for ff, st in fl:
                t = f - ff
                if t >= 0:
                    duck += st * min(1.0, t / 2.0) * math.exp(-max(0.0, t - 2.0) / 9.0)
            br = math.sin(2 * math.pi * f / T + ph)
            for bn, a_br, a_fl in bones:
                q0, ax = base[bn]
                ang = math.radians(amp * a_br * br + a_fl * duck)
                if bn == 'Head':
                    ang += math.radians(amp * 1.2 * math.sin(f * 0.043 + hy) * math.sin(f * 0.017 + hy * 1.7))
                pbn = arm.pose.bones[pp.P_ + bn]
                pbn.rotation_quaternion = q0 @ Quaternion(ax, ang)
                pbn.keyframe_insert('rotation_quaternion', frame=f)
        for bn, _a, _f in bones:
            arm.pose.bones[pp.P_ + bn].rotation_quaternion = base[bn][0]
        n += 1
    return n


def hits(res, ground_z=None, lead=4):
    """Where and when the men of a motion.crowd result are hit: [dict(frame, pos (x, y, z at the chest), act, man)],
    in frame order.  frame = the first frame of the man's hit action + lead (the fall actions take the round about
    4 frames in).  For laying fire on them: fx.mg_fire(..., walk=True) through pos at that frame."""
    import motion, world
    gz = ground_z or (lambda x, y: float(world.ground_z(x, y)))
    out = []
    for m in res['men']:
        for sg in m.segs:
            if str(sg[0]).startswith('hit_'):
                f = sg[2] + lead
                r = motion._root(m, f, gz)
                if r is not None:
                    out.append(dict(frame=float(f), pos=(r[0], r[1], r[2] + 1.0), act=sg[0], man=m))
                break
    out.sort(key=lambda h: h['frame'])
    return out
