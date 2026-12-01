"""craft.py - Omaha Beach, 6 June 1944: landing craft, ships and vehicles (Blender 5.0, Cycles).

README
======
    import craft
    c = craft.build('lcvp', name='boat_1', lod='hero', number='PA26-21')   # -> craft.Craft handle
    craft.place(c, x, y, heading_deg=205, z=world.sea_level(t))           # heading: compass (0 = north, +Y)
    craft.drop_ramp(c, f0=40)                                             # keyed ramp release with bounce
    craft.set_ramp(c, -100, frame=60)                                     # or key any angle (0 = up)
    craft.bob(c, 1, 120, amp=1.0, seed=3)                                 # seaway heave / pitch / roll (noise)
    craft.set_state(c, wet=0.6, dirt=0.4, burn=0.0)                       # material state (keyable: frame=)
    craft.to_sea(c)                                                       # link the hull proxy into world.sea_cutters()
                                       # (sea points inside are pushed under the hull, edge points snap to it)
    hooks = craft.wake_hooks(c)        # dict(bow_local, half_beam, stern_local, prop_local, length, beam) for
                                       # fx.bow_spray(c.root, f0, f1, bow_local=hooks['bow_local'], half_beam=...)
    fx.init(fps=24, t='06:40')                                            # integration example (round 2):
    craft.to_sea(c)                                                       # sea meets the hull, contact foam ring
    craft.run_in(c, 1, 120, x0, y0, heading_deg=200, z=zs)                # keyed run + bob + fx.bow_spray
    fx.finish()
    a = craft.set_ramp_to_ground(c, frame=130)                            # solve the ramp onto the sand / bed
    craft.drop_ramp(c, f0=130, down=a)                                    # ~0.95 s fall, bounce, settle
    craft.kinds()                      # what can be built (KINDS below)
    x, y, hdg = craft.station('mccook', 'closeInStation')   # documented (estimated) ship stations, forces.json

Every craft is built around one root empty at the DESIGN WATERLINE, MIDSHIPS: +Y bow, +X starboard, +Z up, metres.
Put root.z at the sea level and the hull floats at its real draft.  Children are a few joined meshes per material
group, animated pivots (ramps, DD screen), painted lettering and a hidden closed proxy (c.proxy) for world.py's sea
cutter (hides the sea inside hulls without opening holes).

    craft.set_doors(c, 0..1, frame=) / craft.open_doors(c, f0)   # LCA armoured bow doors (round 3)
    craft.set_screen(c, 0..1, frame=)  # DD Sherman screen (1 raised / 0 collapsed: shape key driven by c.pivots['screen'])
    craft.set_gangways(c, 0..1, frame=)# LCI(L) bow gangways (0 stowed / 1 lowered)

Kinds (real dimensions from research/forces.json craft[] / vehicles[] / ships[]; LODs 'hero' | 'mid' | 'far'):
  lcvp        Higgins boat, 11.05 x 3.30 m, hero quality: plywood hull and well, frames / stringers / floor boards,
              armoured ramp on a keyed hinge (c.pivots['ramp']), winch, cables (hooked to the ramp), securing chains,
              coxswain station, two M1919 .30 cal mounts in armoured corners, rub rails, propeller / rudder, water in
              the well (well_water=m), hull number (number='PA26-21').
  lca         British LCA, 12.65 x 3.05 m: armoured side decks / canopy, coxswain's shelter, doors + ramp, RN light grey
              with disruptive panels (hero: bolted armour, strakes, seams, Bren, canopy hinges).
  lcm3        LCM(3) 15.24 x 4.30 m steel well-deck boat of the Gap Assault Teams: full-width ramp (keyed hinge),
              armoured coxswain's station aft, 2 x .50 cal, load='gap' (explosive packs, rubber boat, Bangalores),
              well water; number='LCM 3-52'.  (round 2)
  lct5        LCT Mk 5, 35.8 x 9.75 m: open tank deck between wing walls, full-width ramp on a keyed hinge with its
              chains, stern deckhouse / wheelhouse / conn, 2 x 20 mm tubs, kedge winch; tanks aboard (tanks=0..5,
              tank_kind='sherman_wading'|'sherman_dd'|'sherman'|'sherman_dozer' or a per-slot list; linked copies
              named <name>_tank<i>_body; rows spaced from the tanks' real length + 0.4 m, no interpenetration),
              config='A' (LCT(A)/(HE): 2 wading gun tanks + a tank dozer), balloon=True.
  lci         LCI(L), 48.3 x 7.1 m: rectangular conning tower, 5 x 20 mm tubs, troop hatches, kedge anchor, the two
              bow gangways on booms (gangways=0..1; c.pivots['gangway_p'/'gangway_s']); number='92'.
  dukw        DUKW 9.45 x 2.51 m (load='howitzer'|'none'): boat hull on six wheels, windscreen, hold bows,
              105 mm howitzer and sandbags (111th FA); floats with place(..., afloat=True).
  sherman     M4 (welded hull, 56 deg glacis, direct-vision hoods) 5.84 x 2.62 x 2.74 m: VVSS bogies, sprocket, idler,
              return rollers, individual chevron track links (hero) or a belt (mid), low cast turret with M34A1
              mantlet and pistol port, 75 mm M3 (muzzle ~0.3 m past the nose), .50 cal, appliqué armour, weld beads
              (hero), stowage, stars, bumper code (number='743 B-12').  Variants: sherman_wading (deep-wading trunks),
              sherman_dd (screen=1 raised / 0 collapsed; boat deck, 36 pillars, hoops, struts, propellers; floats
              with place(..., afloat=True)), sherman_dozer (M1 blade).  Vehicles stand on their root (ground).
  jeep        Willys MB / Ford GPW with the fording kit.
  m7          M7 Priest 105 mm HMC (58th / 62nd Armored FA, fired from LCTs on the run-in): Sherman chassis, open
              compartment, offset howitzer, 'pulpit' .50 cal ring.  Mid quality.  (round 2)
  destroyer   Gleaves class 106.2 x 11.0 m, Measure 22 (McCook DD-496, Carmick DD-493, ... via hull_no=).
  texas       USS Texas BB-35 174.7 x 32.4 m, Measure 22, five twin 14 in turrets, tripod masts.
  transport   generic attack transport (APA) ~150 m, davits with LCVPs, kingposts.
LOD: 'hero' (close-ups: bevels, full fittings, frames, rivet-level edges), 'mid' (20-200 m), 'far' (silhouettes).
     Vertex counts strictly increase far < mid < hero for every kind (tools/craft_tests.py --only lod).

Round 2 (review fixes): the sea is no longer cut open around hulls (world.py pushes sea points inside a proxy under
the hull and snaps the edge ring onto it, plus a contact-foam ring); Sherman 75 mm barrel / turret / height corrected
(muzzle ~0.3 m past the nose, low cast turret, 2.70 m to the hatch ring), weld beads, cast-armour bump, bumper codes
(sherman(number='743 B-12')); ship hulls fit their LOA / beam (raked stems inside L, Texas beam over the bulges);
LCT loads spaced; DD screen ~0.85 m freeboard, rounded stern, canvas sagging between pillars, wet wicking canvas;
ramp lean continuous, drop_ramp ~0.95 s, set_ramp_to_ground(); hs.paint gains repainted panels, rust weeps, plywood
seams, salt band, spray soak, wider roughness; materials are cached by name + parameters.
Tests: tools/craft_tests.py (smoke, lod, dims, overlap, two-process determinism).

Round 3 (integration, h01): the LCA bow face and forward bulkhead were solid (no way out of the boat); they now have
the ramp / door opening (1.14 m), the armoured doors are own objects on pivots (set_doors / open_doors), the side
decks are 1.02 m over the hull datum (was 0.66: seated outer files had their helmets through the plate) with armoured
side walls, and the benches are 0.42 m over the floor.

Sourced vs interpolated: overall dimensions, layouts, armament, paint measures and markings are from research/forces.json
and forces.md (cited per builder).  Interpolated (no drawings were reachable): hull sections and sheer lines, fitting
positions, plate thicknesses, frame spacing, detail heights - chosen to match the well-known photographs' proportions.
"""
import math, os, sys, random
import bpy
from mathutils import Vector, Matrix, Euler

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import hardsurf as hs
import craft_common as cc
import craft_boats as cb

Craft = cc.Craft
set_ramp = cb.set_ramp
drop_ramp = cb.drop_ramp
set_ramp_to_ground = cb.set_ramp_to_ground
ramp_tip = cb.ramp_tip
set_doors = cb.set_doors          # LCA bow doors 0 shut .. 1 open (round 3 integration: they used to be welded shut)
open_doors = cb.open_doors        # key them swinging open: open_doors(c, f0, frames=10)


def set_screen(c, v, frame=None):
    import craft_vehicles as cv
    return cv.set_screen(c, v, frame)


def set_gangways(c, v, frame=None):
    import craft_ships as cs
    return cs.set_gangways(c, v, frame)

_BUILDERS = {
    'lcvp': cb.lcvp,
    'lca': cb.lca,
    'lcm3': cb.lcm3,
}


def _lazy():
    """Register builders from the other craft modules (imported on demand)."""
    try:
        import craft_vehicles as cv
        _BUILDERS.update({'sherman': cv.sherman, 'sherman_wading': cv.sherman_wading, 'sherman_dd': cv.sherman_dd,
                          'sherman_dozer': cv.sherman_dozer, 'dukw': cv.dukw, 'jeep': cv.jeep, 'm7': cv.m7})
    except ImportError as e:
        print('[craft] vehicles not available:', e)
    try:
        import craft_ships as cs
        _BUILDERS.update({'lct5': cs.lct5, 'lci': cs.lci, 'destroyer': cs.destroyer, 'texas': cs.texas,
                          'transport': cs.transport})
    except ImportError as e:
        print('[craft] ships not available:', e)


def kinds():
    _lazy()
    return sorted(_BUILDERS)


def build(kind, name=None, coll=None, lod='mid', **kw):
    _lazy()
    if kind not in _BUILDERS:
        raise KeyError(f'craft kind {kind!r}; known: {sorted(_BUILDERS)}')
    if coll is None:
        coll = bpy.data.collections.get('craft') or bpy.data.collections.new('craft')
        if coll.name not in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.link(coll)
    return _BUILDERS[kind](name=name or kind, coll=coll, lod=lod, **kw)


def place(c, x, y, heading_deg=0.0, z=0.0, frame=None, pitch_deg=0.0, roll_deg=0.0, afloat=False):
    """Root position and compass heading (0 = bow to +Y north, 90 = east).  afloat=True for the amphibians whose root
    is at ground level (DD Sherman, DUKW): z is then the sea level and the root sinks to the swimming draft."""
    r = c.root
    if afloat and 'float_z' in c.info:
        z = z + c.info['float_z']
        hs.set_state([r], wl=-c.info['float_z'])            # soaked / wicking below the swimming waterline
    r.location = (x, y, z)
    r.rotation_euler = (math.radians(pitch_deg), math.radians(roll_deg), -math.radians(heading_deg))
    if frame is not None:
        r.keyframe_insert('location', frame=frame)
        r.keyframe_insert('rotation_euler', frame=frame)
    return c


def bob(c, f0, f1, amp=1.0, seed=0, period=None):
    """Seaway motion on the root: noise F-curve modifiers on z (heave), x-rotation (pitch), y-rotation (roll).
    amp=1 is the 6 June sea (3-4 ft short chop): small craft heave ~0.35 m, pitch ~5 deg, roll ~6 deg; big ships are
    scaled down by their length automatically."""
    import ok
    r = c.root
    L = c.info.get('length', 10.0)
    k = amp * min(1.0, 12.0 / max(L, 1.0)) ** 0.8
    if not ok.fcurves(r):
        r.keyframe_insert('location', frame=f0)
        r.keyframe_insert('rotation_euler', frame=f0)
    period = period or (2.2 + 0.08 * L)
    for path, idx, strength in (('location', 2, 0.35 * k), ('rotation_euler', 0, math.radians(5.0) * k),
                                ('rotation_euler', 1, math.radians(6.0) * k)):
        fc = None
        for f in ok.fcurves(r):
            if f.data_path == path and f.array_index == idx:
                fc = f
        if fc is None:
            r.keyframe_insert(path, index=idx, frame=f0)
            fc = [f for f in ok.fcurves(r) if f.data_path == path and f.array_index == idx][0]
        m = fc.modifiers.new('NOISE')
        m.scale = period * 24 * (0.5 if path == 'location' else 0.7)
        m.strength = strength * 2.0
        m.phase = (seed * 13.7 + idx * 5.1 + (3 if path == 'location' else 0)) % 100
        m.depth = 1
    return c


SPEED_KN = {'lcvp': 9.0, 'lca': 7.0, 'lcm3': 8.0, 'lct5': 6.0, 'lci': 12.0, 'dukw': 5.0, 'sherman_dd': 4.0,
            'destroyer': 15.0, 'texas': 8.0, 'transport': 8.0}


def run_in(c, f0, f1, x0, y0, heading_deg, z=0.0, speed_kn=None, fps=24, bob_amp=1.0, seed=0, spray=True,
           afloat=None):
    """Key a straight run on the heading (compass) from (x0, y0) at the craft's typical speed (SPEED_KN, forces.json
    figures rounded), add the seaway bob and - spray=True - wire wake_hooks() into fx.bow_spray (call fx.init()
    before and fx.finish() after, as for every fx call).  The sea's contact foam ring round the hull is automatic
    (world.py sea GN, via to_sea()).  Returns the end point (x1, y1)."""
    kn = speed_kn if speed_kn is not None else SPEED_KN.get(c.kind.replace('sherman_', 'sherman_'), 6.0)
    v = kn * 0.5144
    d = v * (f1 - f0) / fps
    h = math.radians(heading_deg)
    x1, y1 = x0 + math.sin(h) * d, y0 + math.cos(h) * d
    afloat = ('float_z' in c.info) if afloat is None else afloat
    place(c, x0, y0, heading_deg, z=z, frame=f0, afloat=afloat)
    place(c, x1, y1, heading_deg, z=z, frame=f1, afloat=afloat)
    import ok
    for fc in ok.fcurves(c.root):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    bob(c, f0, f1, amp=bob_amp, seed=seed)
    if spray:
        try:
            import fx
            hk = wake_hooks(c)
            fx.bow_spray(c.root, f0, f1, bow_local=hk['bow_local'], half_beam=hk['half_beam'], water_z=z, seed=seed)
        except Exception as e:                                          # noqa - fx not initialised / not wanted
            print('[craft] run_in: no bow spray:', e)
    return x1, y1


def set_state(c, frame=None, **kw):
    hs.set_state([c.root], frame=frame, **kw)


def wake_hooks(c):
    i = c.info
    return dict(bow_local=tuple(i.get('bow_local', (0, i.get('length', 10) / 2, 0))), half_beam=i.get('half_beam', 1.5),
                stern_local=tuple(i.get('stern_local', (0, -i.get('length', 10) / 2, 0))),
                prop_local=tuple(i.get('prop_local', (0, -i.get('length', 10) / 2, -0.5))),
                length=i.get('length'), beam=i.get('beam'), draft=i.get('draft'))


_SHIPS = None


def station(ship_id, which=None):
    """Scene (x, y) of a named ship's documented station (research/forces.json ships[].positions - all ESTIMATES,
    low confidence: layout guides, not fact).  ship_id e.g. 'texas', 'mccook', 'carmick', 'samuelChase';
    which: 'initialStation' (default for warships), 'closeInStation', 'closeIn_about1223', 'lowering', 'anchorage'.
    Also returns the heading toward the beach centre as a third value (degrees, compass)."""
    global _SHIPS
    import json, geo
    if _SHIPS is None:
        p = os.path.join(_here, '..', '..', 'research', 'forces.json')
        _SHIPS = {s['id']: s for s in json.load(open(p))['ships']}
    s = _SHIPS[ship_id]
    pos = s.get('positions') or {}
    key = which or next(iter(pos))
    ll = pos[key]
    x, y = geo.ll_to_xy(ll['lat'], ll['lon'])
    bx, by = geo.ll_to_xy(49.3687, -0.8715)          # beach centre (forces.md beach geometry)
    hdg = math.degrees(math.atan2(bx - x, by - y)) % 360.0
    return x, y, hdg


def to_sea(c, inset=0.04):
    """Put the craft's hull proxy into world.sea_cutters().  world.py no longer deletes sea geometry: sea points inside
    the proxy are pushed down under the hull bottom and the ring of points next to it is snapped onto the proxy skin,
    so the water meets the hull with no hole (round 2 fix for the black void wedges).  inset (m) shrinks the proxy a
    little so that water line hides just inside the visible hull skin; the default 0.04 m suits every grid step
    (the old 0.6 / 0.3 advice is obsolete - larger insets now only let water show inside open hulls)."""
    if c.proxy is None:
        return None
    scr = c.pivots.get('screen')
    if scr is not None and float(scr.get('screen', 1.0)) < 0.5:
        # a DD with its screen down has no watertight tub: cutting the sea there would open a hole
        print(f'[craft] to_sea({c.root.name}): screen is down - no sea cutter (raise it with set_screen first)')
        return None
    L = float(c.info.get('length', 10.0)); B = float(c.info.get('beam', 3.0))
    sx = max(0.4, (B / 2 - inset) / (B / 2))
    sy = max(0.6, (L / 2 - inset) / (L / 2))
    c.proxy.scale = (sx, sy, 1.0)
    import world
    cut = world.sea_cutters()
    if c.proxy.name not in cut.objects:
        cut.objects.link(c.proxy)
    return c.proxy
