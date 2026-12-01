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
    def man(self, kind, seed, x, y, bearing, pose='prone', hold=None, state=None, name=None, z=None):
        import people
        rz = math.radians(180.0 - bearing)                       # people face -Y at rot_z 0
        s = people.make_soldier(kind, seed, lod='crowd', coll=self.coll_men, loc=(x, y, 0.0), rot_z=rz,
                                name=name, pose=None)
        people.pose(s, pose, hold=hold, vary=1.0, ground=True, ground_z=0.0)
        arm = s['armature']
        arm.location = (x, y, self.gz(x, y) if z is None else z)
        if state:
            people.set_state(s, **state)
        self.static_men.append(s)
        return s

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
            pose = 'prone' if u < 0.42 else 'crouch' if u < 0.68 else 'kneel_aim' if u < 0.78 else \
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
            pose = 'dead' if r.random() < 0.7 else 'wounded'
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
