"""hardsurf.py - hard-surface toolkit shared by craft.py and forts.py (Blender 5.0, Cycles).

README
======
    import hardsurf as hs
    mb = hs.MB()                                   # collects many parts into one mesh, one material slot per key
    mb.box((0, 0, 0.5), (2, 1, 1), 'paint')        # centre, size, material key  (+ M=Matrix for any transform)
    mb.cyl((0, 0, 0), (0, 0, 2), 0.1, 'steel')     # axis from a to b, radius (r2 for a cone), seg, caps
    mb.loft(rings, 'paint', closed=True, caps=(True, True))   # rings of equal length -> skinned surface
    mb.prism(poly_xy, z0, z1, 'concrete')          # polygon extruded in local Z
    mb.tube(path, r, 'cable')                      # swept circle along a polyline
    ob = mb.build('name', coll, {'paint': mat, ...}, smooth=35, bevel=0.01)

    hs.text_mesh('PA26-21', size, coll, mat)       # flat painted lettering (built-in font), as a mesh object
    hs.wire_curve(name, pts, radius, coll, mat)    # thin cables / barbed wire as a bevelled poly curve
    hs.chain(mb, a, b, link_len, wire_r, mat)      # chain of alternating links between two points

  Materials (all procedural, linear colours, object-space so they hold at any scale).  Each reads the object's custom
  properties through Attribute(Object) nodes, so one material serves many objects in different states:
    wet  0..1   spray soak of everything (darker, glossier)           wl   local-z waterline: below it soaked + fouled
    dirt 0..1   grime / sand / mud in cavities and low down           burn 0..1 soot and blistered paint
    wear 0..1   multiplies the edge / traffic wear                    (set them with hs.set_state(obj, ...))
  paint(name, rgb, base='steel'|'wood'|'canvas', ...)   layered paint: mottling, vertical rain / rust streaks, edge
        wear (Bevel-node edge mask) to primer and bare steel or bare plywood, cavity dirt (AO), traffic wear on
        walking surfaces (normal +Z), waterline fouling and salt, wet sheen, soot.
  steel_bare, gunmetal (blued / parkerised), bakelite, rubber, canvas, rope, glass, water_shallow, stencil (paint for
  decals), wood_raw, concrete (forts.py builds its own on top of concrete()).
  Quality: q='hero' adds the Bevel-node edge wear and AO cavity dirt (two extra ray-traced nodes); q='mid' uses
  geometry-free approximations (noise only) for distant assets.  Pass lod to the builders; paint() materials are
  cached by name + quality + a hash of ALL parameters (round 2: the same name with other parameters gets its own
  material 'name.<sig>' instead of whichever was built first).
  Round 2 paint() weathering that reads at film distance: panels= (repainted / touched-up panels 0.5-2 m), weeps=
  (broad rust runs), ply=(w, h) (plywood sheet seams + battens), cast= (cast-armour bump), soak= (spray wetting
  creeping up from the waterline), stronger salt band above wl, roughness 0.28-0.95.  canvas() wicks water up above
  wl, creases, sheen and a wet coat.
"""
import math, os, sys
import bpy, bmesh
from mathutils import Vector, Matrix

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
from nb import NB, new_material


def srgb(*c):
    """sRGB 0..1 (or 0..255) -> linear."""
    if any(v > 1.0 for v in c):
        c = [v / 255.0 for v in c]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


# ---------------------------------------------------------------------------------------------------- paint colours
# US Navy 1941-45 camouflage paints (ships and their boats) and US Army olive drab; linear values from published
# colour chips (approximate: chips vary, paint chalked and weathered).  Sources: research/forces.json ships[].camouflage
# (Measure 22: Navy Blue 5-N hull to the lowest point of the sheer, Haze Gray 5-H above, Deck Blue 20-B decks).
NAVY_BLUE_5N = srgb(0.29, 0.34, 0.40)
HAZE_GRAY_5H = srgb(0.52, 0.55, 0.57)
OCEAN_GRAY_5O = srgb(0.40, 0.44, 0.47)
DECK_BLUE_20B = srgb(0.24, 0.27, 0.30)
OLIVE_DRAB = srgb(0.32, 0.31, 0.21)
RN_507C = srgb(0.62, 0.64, 0.64)          # Admiralty light grey (LCAs)
RN_507A = srgb(0.33, 0.35, 0.37)          # Admiralty dark grey (disruptive panels)
RN_B5 = srgb(0.36, 0.43, 0.47)            # Admiralty light blue-grey
CANVAS_DD = srgb(0.37, 0.38, 0.31)        # DD screen: grey-green proofed canvas
WHITE_PAINT = srgb(0.80, 0.80, 0.77)
RAL7028 = srgb(0.62, 0.55, 0.40)          # German dunkelgelb
RAL8017 = srgb(0.30, 0.22, 0.17)          # German brown
RAL6003 = srgb(0.30, 0.33, 0.24)          # German olive green
FELDGRAU = srgb(0.36, 0.38, 0.33)


# ====================================================================================================== mesh builder
def _xf(M, p):
    return tuple(M @ Vector(p)) if M is not None else tuple(p)


class MB:
    """Accumulates vertices / faces from many primitives into one mesh with per-face material keys."""

    def __init__(self):
        self.v = []
        self.f = []
        self.k = []

    def add(self, verts, faces, key, M=None):
        o = len(self.v)
        self.v.extend(_xf(M, p) for p in verts)
        for fc in faces:
            self.f.append(tuple(i + o for i in fc))
            self.k.append(key)
        return o

    # ---------------------------------------------------------------------------------------------- primitives
    def box(self, c, size, key, M=None):
        sx, sy, sz = (s * 0.5 for s in size)
        cx, cy, cz = c
        V = [(cx + x * sx, cy + y * sy, cz + z * sz) for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)]
        F = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        return self.add(V, F, key, M)

    def box_pts(self, p0, p1, key, M=None):
        """Axis box between two corners."""
        c = [(a + b) * 0.5 for a, b in zip(p0, p1)]
        s = [abs(b - a) for a, b in zip(p0, p1)]
        return self.box(c, s, key, M)

    def beam(self, a, b, w, h, key, up=(0, 0, 1), M=None):
        """Rectangular bar from a to b, cross-section w (side) x h (up)."""
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        if L < 1e-6:
            return
        z = d.normalized()
        u = Vector(up)
        if abs(z.dot(u.normalized())) > 0.99:
            u = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
        x = u.cross(z).normalized()
        y = z.cross(x)
        R = Matrix((x, y, z)).transposed().to_4x4()
        R.translation = (a + b) * 0.5
        self.box((0, 0, 0), (w, h, L), key, (M @ R) if M is not None else R)

    def prism(self, poly, z0, z1, key, M=None, cap=True):
        """Polygon (list of (x, y), counter-clockwise) extruded from z0 to z1."""
        n = len(poly)
        V = [(x, y, z0) for x, y in poly] + [(x, y, z1) for x, y in poly]
        F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        if cap:
            F.append(tuple(reversed(range(n))))
            F.append(tuple(range(n, 2 * n)))
        return self.add(V, F, key, M)

    def loft(self, rings, key, closed=True, caps=(False, False), M=None, flip=False):
        """Skin rings (each a list of 3-tuples of equal length).  closed: each ring wraps around."""
        m = len(rings[0])
        V = [p for r in rings for p in r]
        F = []
        span = m if closed else m - 1
        for j in range(len(rings) - 1):
            for i in range(span):
                a = j * m + i
                b = j * m + (i + 1) % m
                c = (j + 1) * m + (i + 1) % m
                d = (j + 1) * m + i
                F.append((a, b, c, d) if not flip else (d, c, b, a))
        if caps[0]:
            F.append(tuple(range(m)) if flip else tuple(reversed(range(m))))
        if caps[1]:
            o = (len(rings) - 1) * m
            F.append(tuple(reversed(range(o, o + m))) if flip else tuple(range(o, o + m)))
        return self.add(V, F, key, M)

    def cyl(self, a, b, r, key, r2=None, seg=16, caps=True, M=None, start=0.0):
        a, b = Vector(a), Vector(b)
        d = b - a
        if d.length < 1e-7:
            return
        z = d.normalized()
        x = z.orthogonal().normalized()
        y = z.cross(x)
        r2 = r if r2 is None else r2
        ring = lambda c, rr: [tuple(c + (x * math.cos(start + 2 * math.pi * i / seg) +
                                         y * math.sin(start + 2 * math.pi * i / seg)) * rr) for i in range(seg)]
        return self.loft([ring(a, r), ring(b, r2)], key, closed=True, caps=(caps, caps), M=M)

    def tube(self, path, r, key, seg=8, caps=True, M=None, closed_path=False):
        """Circle swept along a polyline (parallel-transported frame)."""
        P = [Vector(p) for p in path]
        if len(P) < 2:
            return
        rings = []
        t_prev = (P[1] - P[0]).normalized()
        nrm = t_prev.orthogonal().normalized()
        for i, p in enumerate(P):
            if i == 0:
                t = (P[1] - P[0]).normalized()
            elif i == len(P) - 1:
                t = (P[-1] - P[-2]).normalized()
            else:
                t = ((P[i + 1] - P[i]).normalized() + (P[i] - P[i - 1]).normalized()).normalized()
            # transport the normal
            nrm = (nrm - t * nrm.dot(t)).normalized()
            bi = t.cross(nrm)
            rr = r(i) if callable(r) else r
            rings.append([tuple(p + (nrm * math.cos(2 * math.pi * k / seg) + bi * math.sin(2 * math.pi * k / seg)) * rr)
                          for k in range(seg)])
        if closed_path:
            rings.append(rings[0])
        return self.loft(rings, key, closed=True, caps=(caps and not closed_path, caps and not closed_path), M=M)

    def sphere(self, c, r, key, seg=16, rings=8, scale=(1, 1, 1), M=None, zmin=-1.0):
        """UV sphere (optionally cut below zmin*r as a dome)."""
        R = []
        for j in range(rings + 1):
            th = math.pi * j / rings
            z = math.cos(th)
            if z < zmin:
                z = zmin
            s = math.sqrt(max(0.0, 1 - z * z))
            R.append([(c[0] + r * scale[0] * s * math.cos(2 * math.pi * i / seg),
                       c[1] + r * scale[1] * s * math.sin(2 * math.pi * i / seg),
                       c[2] + r * scale[2] * z) for i in range(seg)])
        R.reverse()
        return self.loft(R, key, closed=True, caps=(True, False), M=M)

    def ico(self, c, r, key, subdiv=2, M=None, jitter=0.0, seed=0, scale=(1, 1, 1)):
        """Closed (manifold) icosphere - safe for exact booleans; jitter roughens it (rock / spall cutters)."""
        import random as _r
        rs = _r.Random(seed)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
        V = []
        for v in bm.verts:
            k = 1.0 + (rs.uniform(-jitter, jitter) if jitter else 0.0)
            V.append((c[0] + v.co.x * k * scale[0], c[1] + v.co.y * k * scale[1], c[2] + v.co.z * k * scale[2]))
        F = [tuple(v.index for v in f.verts) for f in bm.faces]
        bm.free()
        return self.add(V, F, key, M)

    def torus(self, c, R, r, key, seg=12, seg2=6, M=None, scale=(1, 1, 1)):
        rings = []
        for i in range(seg + 1):
            a = 2 * math.pi * i / seg
            ca, sa = math.cos(a), math.sin(a)
            rings.append([(c[0] + (R + r * math.cos(2 * math.pi * k / seg2)) * ca * scale[0],
                           c[1] + (R + r * math.cos(2 * math.pi * k / seg2)) * sa * scale[1],
                           c[2] + r * math.sin(2 * math.pi * k / seg2) * scale[2]) for k in range(seg2)])
        return self.loft(rings, key, closed=True, M=M)

    def disc_ring(self, c, r0, r1, z0, z1, key, seg=24, M=None, a0=0.0, a1=2 * math.pi):
        """Thick annulus (or arc of one) between radii r0 < r1, from z0 to z1."""
        full = abs(a1 - a0 - 2 * math.pi) < 1e-6
        n = seg if full else seg + 1
        ang = [a0 + (a1 - a0) * i / seg for i in range(n)]
        pts = lambda r, z: [(c[0] + r * math.cos(a), c[1] + r * math.sin(a), c[2] + z) for a in ang]
        rings = [pts(r0, z0), pts(r1, z0), pts(r1, z1), pts(r0, z1)]
        # skin around the section: inner-bottom -> outer-bottom -> outer-top -> inner-top -> back
        V = [p for r in rings for p in r]
        F = []
        span = n if full else n - 1
        for s in range(4):
            A, B = s, (s + 1) % 4
            for i in range(span):
                j = (i + 1) % n
                F.append((A * n + i, A * n + j, B * n + j, B * n + i))
        if not full:
            F.append((0, n, 2 * n, 3 * n)[::-1])
            F.append((n - 1, 2 * n - 1, 3 * n - 1, 4 * n - 1))
        return self.add(V, F, key, M)

    def plate(self, poly3d, t, key, M=None):
        """Flat plate from a planar 3-D polygon, thickened by t along its normal (both ways t/2)."""
        P = [Vector(p) for p in poly3d]
        n = Vector((0, 0, 0))
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        n = n.normalized() * (t * 0.5)
        ring0 = [tuple(p - n) for p in P]
        ring1 = [tuple(p + n) for p in P]
        return self.loft([ring0, ring1], key, closed=True, caps=(True, True), M=M)

    # ---------------------------------------------------------------------------------------------- build
    def build(self, name, coll, mats, smooth=35.0, bevel=0.0, bevel_seg=2, weighted=True, subsurf=0,
              mesh_only=False):
        """mats: {key: material}.  smooth: auto-smooth angle (deg) or None for flat.  bevel: width (m) of an
        angle-limited Bevel modifier (hero LODs).  Returns the object."""
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        keys = []
        for k in self.k:
            if k not in keys:
                keys.append(k)
        for k in keys:
            m = mats.get(k) if isinstance(mats, dict) else mats
            me.materials.append(m)
        idx = {k: i for i, k in enumerate(keys)}
        me.polygons.foreach_set('material_index', [idx[k] for k in self.k])
        me.validate(clean_customdata=False)
        if smooth:
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
            try:
                me.set_sharp_from_angle(angle=math.radians(smooth))
            except Exception:
                pass
        me.update()
        if mesh_only:
            return me
        ob = bpy.data.objects.new(name, me)
        (coll or bpy.context.scene.collection).objects.link(ob)
        if bevel > 0:
            m = ob.modifiers.new('Bevel', 'BEVEL')
            m.width = bevel
            m.segments = bevel_seg
            m.limit_method = 'ANGLE'
            m.angle_limit = math.radians(40)
            m.harden_normals = False
            try:
                m.use_clamp_overlap = True
            except Exception:
                pass
            if weighted:
                w = ob.modifiers.new('WNormal', 'WEIGHTED_NORMAL')
                w.keep_sharp = True
        if subsurf:
            s = ob.modifiers.new('Subsurf', 'SUBSURF')
            s.levels = 0
            s.render_levels = subsurf
        return ob


def obj_from_mb(mb, name, coll, mats, **kw):
    return mb.build(name, coll, mats, **kw)


# ====================================================================================================== text / curves
# ---------------------------------------------------------------------------------------------------- stencil font
# Block stencil lettering built from strokes (round 2: hull numbers and bumper codes no longer use Blender's built-in
# sans font).  Glyph box 4 x 6 units, stroke 0.9; full-width horizontals stop short of the verticals, leaving the
# stencil bridges of US Navy / Army cut-stencil numerals.  Strokes: (x0, y0, x1, y1) centre lines.
_SL, _SR, _SC = 0.45, 3.55, 2.0
_ST, _SB, _SM = 5.55, 0.45, 3.0
_H = lambda y: (1.25, y, 2.75, y)                  # bridged horizontal
_G = {
    'L': (_SL, _SB, _SL, _ST), 'R': (_SR, _SB, _SR, _ST), 'T': _H(_ST), 'B': _H(_SB), 'M': _H(_SM),
    'LT': (_SL, _SM, _SL, _ST), 'LB': (_SL, _SB, _SL, _SM), 'RT': (_SR, _SM, _SR, _ST), 'RB': (_SR, _SB, _SR, _SM),
    'C': (_SC, _SB, _SC, _ST), 'TF': (_SL, _ST, _SR, _ST), 'BF': (_SL, _SB, _SR, _SB), 'MF': (_SL, _SM, _SR, _SM),
}
_GLYPHS = {
    '0': 'L R T B', '1': 'C', '2': 'TF RT MF LB BF', '3': 'TF RT M RB BF', '4': 'LT MF R', '5': 'TF LT MF RB BF',
    '6': 'T L MF RB BF', '7': 'TF R', '8': 'L R T M B', '9': 'TF LT R MF B', 'A': 'L R T M', 'B': 'L R T M B',
    'C': 'L T B', 'D': 'L R T B', 'E': 'L TF MF BF', 'F': 'L TF MF', 'G': 'L T B RB', 'H': 'L R MF', 'I': 'C',
    'J': 'R B LB', 'L': 'L BF', 'O': 'L R T B', 'P': 'L T M RT', 'S': 'TF LT MF RB BF', 'T': 'TF C', 'U': 'L R B',
    'R': 'L T M RT', '-': 'M', '_': 'B', '.': '', ' ': '',
}
_DIAG = {'1': [(0.9, 4.6, _SC, _ST)], 'K': [(_SL, _SB, _SL, _ST), (0.9, _SM, _SR, _ST), (1.6, 3.4, _SR, _SB)],
         'M': [(_SL, _SB, _SL, _ST), (_SR, _SB, _SR, _ST), (0.8, _ST, _SC, 2.9), (_SC, 2.9, 3.2, _ST)],
         'N': [(_SL, _SB, _SL, _ST), (_SR, _SB, _SR, _ST), (0.8, _ST, 3.2, _SB)],
         'R': [(1.9, _SM, _SR, _SB)], 'V': [(_SL, _ST, _SC, _SB), (_SC, _SB, _SR, _ST)],
         'W': [(_SL, _SB, _SL, _ST), (_SR, _SB, _SR, _ST), (0.8, _SB, _SC, 3.1), (_SC, 3.1, 3.2, _SB)],
         'X': [(_SL, _ST, _SR, _SB), (_SL, _SB, _SR, _ST)], 'Y': [(_SL, _ST, _SC, _SM), (_SC, _SM, _SR, _ST),
                                                               (_SC, _SB, _SC, _SM)],
         'Z': [(_SL, _ST, _SR, _ST), (_SR, 5.0, _SL, 1.0), (_SL, _SB, _SR, _SB)], '7': [(3.3, 5.2, 1.4, _SB)]}
_GLYPHS['7'] = 'TF'


def stencil_text(text, size, coll, mat, name=None, align='CENTER', spacing=1.0, worn=0.0, seed=0):
    """Block stencil lettering as a flat mesh in local XY (reads along +X, up +Y), centred like text_mesh; size is the
    font size (cap height ~0.72 x size, as Blender's text)."""
    k = 0.72 * size / 6.0
    t = 0.9
    cell = 0.15
    V, F = [], []
    x0 = 0.0

    def inside(px, py, segs):
        for (ax, ay, bx, by) in segs:
            dx, dy = bx - ax, by - ay
            if abs(dx) < 1e-6 or abs(dy) < 1e-6:               # axis-aligned: rectangle with square ends
                if min(ax, bx) - t / 2 <= px <= max(ax, bx) + t / 2 and min(ay, by) - t / 2 <= py <= max(ay, by) + t / 2:
                    return True
            else:                                               # diagonal: flat-ended band
                L2 = dx * dx + dy * dy
                u = ((px - ax) * dx + (py - ay) * dy) / L2
                if -0.05 <= u <= 1.05:
                    d = abs((px - ax) * dy - (py - ay) * dx) / math.sqrt(L2)
                    if d <= t / 2:
                        return True
        return False
    # glyphs are rasterised on a fine grid and emitted as merged row runs: one clean, non-overlapping surface (no
    # coplanar overlaps for the transparent worn-paint material to darken)
    nx_, ny_ = int(4.0 / cell) + 2, int(6.0 / cell) + 1
    for ch in text.upper():
        segs = [_G[n] for n in _GLYPHS.get(ch, '').split()] + _DIAG.get(ch, [])
        if ch == '.':
            segs = [(_SC, _SB, _SC, _SB + 0.6)]
        for j in range(ny_):
            py = (j + 0.5) * cell
            i = 0
            while i < nx_:
                px = -0.1 + (i + 0.5) * cell
                if inside(px, py, segs):
                    i0 = i
                    while i < nx_ and inside(-0.1 + (i + 0.5) * cell, py, segs):
                        i += 1
                    xa, xb = x0 - 0.1 + i0 * cell, x0 - 0.1 + i * cell
                    ya, yb = j * cell, (j + 1) * cell
                    o = len(V)
                    V.extend([(xa * k, ya * k, 0.0), (xb * k, ya * k, 0.0), (xb * k, yb * k, 0.0), (xa * k, yb * k, 0.0)])
                    F.append((o, o + 1, o + 2, o + 3))
                else:
                    i += 1
        x0 += 5.0 * spacing if ch != ' ' else 3.5 * spacing
    w = (x0 - 1.0) * k
    off = {'CENTER': -w / 2, 'LEFT': 0.0, 'RIGHT': -w}.get(align, -w / 2)
    V = [(x + off, y - 3.0 * k, z) for x, y, z in V]
    me = bpy.data.meshes.new(name or ('st_' + text))
    me.from_pydata(V, [], F)
    for pl in me.polygons:
        if pl.normal.z < 0:
            pl.flip()
    if mat is not None:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name or ('st_' + text), me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def text_mesh(text, size, coll, mat, name=None, extrude=0.0, align='CENTER', spacing=1.0, bold=False, font=None):
    """Painted lettering: a flat mesh in local XY (text reads along +X, up +Y), centred on the origin.
    font='stencil' builds block stencil letters (stencil_text) instead of Blender's built-in font."""
    if font == 'stencil':
        return stencil_text(text, size, coll, mat, name=name, align=align, spacing=spacing)
    cu = bpy.data.curves.new((name or 'txt') + '_cu', 'FONT')
    cu.body = text
    cu.size = size
    cu.extrude = extrude
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.space_character = spacing
    cu.resolution_u = 4
    tmp = bpy.data.objects.new('_tmp_txt', cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    me.name = name or ('txt_' + text)
    if mat is not None:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name or ('txt_' + text), me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def wire_curve(name, pts, radius, coll, mat, resolution=0, cyclic=False, bevel_res=2):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (q[0], q[1], q[2], 1.0)
    sp.use_cyclic_u = cyclic
    if mat is not None:
        cu.materials.append(mat)
    ob = bpy.data.objects.new(name, cu)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def catenary(a, b, sag, n=12):
    """Points of a hanging cable from a to b, dipping sag metres at mid-span."""
    a, b = Vector(a), Vector(b)
    return [tuple(a.lerp(b, i / (n - 1)) - Vector((0, 0, sag * 4 * (i / (n - 1)) * (1 - i / (n - 1)))))
            for i in range(n)]


def chain(mb, a, b, key, link_len=0.06, wire_r=0.0055, sag=0.0, seg=8):
    """Alternating oval links from a to b (optionally sagging)."""
    P = [Vector(p) for p in catenary(a, b, sag, 24)]
    # walk the polyline at link spacing
    L = sum((P[i + 1] - P[i]).length for i in range(len(P) - 1))
    n = max(2, int(L / (link_len * 0.78)))
    acc = [0.0]
    for i in range(len(P) - 1):
        acc.append(acc[-1] + (P[i + 1] - P[i]).length)
    def at(s):
        for i in range(len(P) - 1):
            if acc[i + 1] >= s:
                t = (s - acc[i]) / max(1e-9, acc[i + 1] - acc[i])
                return P[i].lerp(P[i + 1], t), (P[i + 1] - P[i]).normalized()
        return P[-1], (P[-1] - P[-2]).normalized()
    for i in range(n):
        c, d = at((i + 0.5) * L / n)
        x = d
        up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        y = up.cross(x).normalized()
        if i % 2:
            y = x.cross(y).normalized()
        z = x.cross(y)
        R = Matrix((x, y, z)).transposed().to_4x4()
        R.translation = c
        mb.torus((0, 0, 0), link_len * 0.32, wire_r, key, seg=seg, seg2=5, M=R, scale=(1.45, 1.0, 1.0))


# ====================================================================================================== state
STATE_KEYS = ('wet', 'wl', 'dirt', 'burn', 'wear')
STATE_DEFAULT = dict(wet=0.0, wl=-99.0, dirt=0.3, burn=0.0, wear=1.0)


def set_state(objs, frame=None, **kw):
    """Material state props on objects (and their children): wet, wl (local-z waterline), dirt, burn, wear."""
    if not isinstance(objs, (list, tuple)):
        objs = [objs]
    seen = set()
    stack = list(objs)
    while stack:
        ob = stack.pop()
        if ob is None or ob.name in seen:
            continue
        seen.add(ob.name)
        stack.extend(ob.children)
        for k, v in kw.items():
            if v is None:
                continue
            if k == 'wl' and ob.get('wl_offset') is not None:
                v = v + ob['wl_offset']
            ob[k] = float(v)
            if frame is not None:
                ob.keyframe_insert(f'["{k}"]', frame=frame)


def init_state(ob, **kw):
    for k, v in STATE_DEFAULT.items():
        if k not in ob:
            ob[k] = v
    for k, v in kw.items():
        ob[k] = v


# ====================================================================================================== materials
def _oa(g, name):
    """Object custom property (Attribute node, Object lookup)."""
    return g.attr(name, 'Fac', 'OBJECT')


def _edge_mask(g, radius=0.012, hero=True):
    """1 on convex/concave edges (Bevel normal vs true normal), 0 on flat faces."""
    if not hero:
        return g.value(0.0)
    bev = g.node('ShaderNodeBevel')
    bev.samples = 6
    bev.inputs['Radius'].default_value = radius
    d = g.vmath('DOT_PRODUCT', bev.outputs['Normal'], g.geom('Normal'))
    return g.maprange(d, 0.995, 0.90, 0.0, 1.0)


def _cavity(g, dist=0.25, hero=True):
    """0 in crevices, 1 in the open (AO)."""
    if not hero:
        return g.value(1.0)
    ao = g.node('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = dist
    return g.smooth(0.15, 0.95, ao.outputs['AO'])


_MATS = {}


def _cached(name, q):
    m = bpy.data.materials.get(f'{name}' if q == 'hero' else f'{name}_{q}')
    return m


def _sig(*a, **k):
    import zlib
    return '%08x' % (zlib.crc32(repr((a, sorted(k.items()))).encode()) & 0xffffffff)


def _mat_slot(mname, sig):
    """Material cache keyed by name AND parameters (round 2): the same name asked with different parameters gets its
    own material (name.<sig>) instead of silently reusing whichever was built first."""
    m = bpy.data.materials.get(mname)
    if m is not None and m.get('hs_sig', sig) == sig:
        return m, mname
    if m is None:
        return None, mname
    alt = f'{mname}.{sig[:6]}'
    return bpy.data.materials.get(alt), alt


def paint(name, rgb, q='hero', base='steel', rough=0.55, mottle=0.10, streak=0.35, edge=0.6, chalk=0.0,
          primer=None, traffic=0.0, foul=True, salt=0.5, scale=1.0, wood=None, rgb2=None, pattern=None, waterline=True,
          low=None, rust_spots=0.0, panels=0.5, weeps=0.5, cast=0.0, ply=None, soak=1.0):
    """Layered paint system.
      base: what shows through worn paint - 'steel' (red-oxide primer then bare/rusty steel), 'wood' (bare plywood),
            'canvas'.
      traffic: wear on up-facing surfaces (decks, floors, ramp walking face) 0..1.
      waterline: False for interior surfaces (never fouled / soaked by the outside waterline wl).
      low=(z0, z1): grime / water staining rising from local z0 (dirty) to z1 (clean) - wells, floors, bulkheads.
      rust_spots: 0..1 small rust blooms where the paint is chipped (bolts, scratches).
      rgb2 + pattern: second colour for camouflage: pattern=('measure22', z_line) splits hull at local z_line;
            ('blotch', scale) for disruptive blotches; ('rn', scale) Admiralty-style angular panels.
      Round 2 (lower-frequency weathering that reads at film distance):
      panels: 0..1 patchy touch-up / repainted panels 0.5-2 m in a slightly different shade (crisp edges).
      weeps: 0..1 broad rust weeps running down in patches (under fittings, hinges, scuppers).
      cast: 0..1 cast-armour surface (lumpy, orange-peel bump).   ply=(w, h): plywood sheet seams + batten strips.
      soak: how far spray-wetting (wet > 0) creeps up from the waterline / bottom (1 = whole object when wet = 1).
      Roughness now varies 0.3-0.95 with the paint's age (chalky / glossy patches)."""
    sig = _sig(rgb, q, base, rough, mottle, streak, edge, chalk, primer, traffic, foul, salt, scale, wood, rgb2,
               pattern, waterline, low, rust_spots, panels, weeps, cast, ply, soak)
    mname0 = name if q == 'hero' else f'{name}_{q}'
    m, mname = _mat_slot(mname0, sig)
    if m is not None:
        return m
    hero = q == 'hero'
    mat, g = new_material(mname)
    mat['hs_sig'] = sig
    oc = g.texcoord('Object')
    if scale != 1.0:
        oc = g.vscale(oc, scale)
    _, _, lz = g.sepxyz(oc)
    N = g.geom('Normal')
    _, _, nz = g.sepxyz(N)
    rnd = g.objinfo('Random')
    wet = _oa(g, 'wet'); wl = _oa(g, 'wl'); dirt = _oa(g, 'dirt'); burn = _oa(g, 'burn'); wear = _oa(g, 'wear')
    ocr = g.vmath('ADD', oc, g.combxyz(g.mul(rnd, 13.0), g.mul(rnd, 7.0), 0.0))
    n_lo = g.noise(ocr, 0.9, 4, 0.55)
    n_mid = g.noise(ocr, 6.0, 5, 0.6)
    n_hi = g.noise(ocr, 40.0, 3, 0.6)
    # --- base paint with mottling / patchy touch-ups
    col = g.rgb(rgb)
    if rgb2 is not None and pattern is not None:
        kind, par = pattern
        if kind == 'measure22':
            m = g.smooth(par - 0.004, par + 0.004, lz)                 # crisp painted line
            col = g.mix(m, g.rgb(rgb2), col)                           # rgb2 below, rgb above
        elif kind == 'blotch':
            bl = g.noise(g.vscale(ocr, par), 1.0, 2, 0.4, dist=0.6)
            col = g.mix(g.smooth(0.52, 0.535, bl), col, g.rgb(rgb2))
        elif kind == 'rn':
            vo = g.voronoi(g.vmath('MULTIPLY', ocr, (par, par * 0.6, par)), 1.0, out='Color', metric='MANHATTAN')
            vr, _, _ = g.sepcolor(vo)
            col = g.mix(g.smooth(0.62, 0.63, vr), col, g.rgb(rgb2))
    patch = g.smooth(0.56, 0.60, g.noise(g.vscale(ocr, 0.6), 1.0, 2, 0.5))
    col = g.mix(g.mul(patch, mottle * 2.5), col, g.hsv(col, v=1.06, s=0.95))
    col = g.mix(mottle, col, g.mix(n_lo, g.hsv(col, v=0.82), g.hsv(col, v=1.12)))
    if panels > 0:
        # repainted / touched-up panels: voronoi cells 0.5-2 m, some a shade darker / greener / bluer, crisp edges
        pv = g.voronoi(g.vmath('MULTIPLY', ocr, (0.9, 0.55, 0.9)), 1.0, out='Color')
        pr_, pg_, _pb = g.sepcolor(pv)
        sel = g.mul(g.smooth(0.55, 0.56, pr_), panels)
        shade = g.mix(pg_, g.hsv(col, v=0.80, s=1.05), g.hsv(col, h=0.52, v=1.10, s=0.9))
        col = g.mix(sel, col, shade)
    if chalk > 0:
        col = g.mix(g.mul(g.smooth(0.3, 0.8, n_mid), chalk), col, (0.55, 0.56, 0.56))
    # --- vertical streaks (rain / rust weeping from fittings)
    sv = g.vmath('MULTIPLY', ocr, (9.0, 9.0, 0.35))
    st = g.smooth(0.56, 0.78, g.noise(sv, 2.0, 5, 0.6))
    rust_c = (0.16, 0.06, 0.025) if base == 'steel' else (0.09, 0.07, 0.05)
    col = g.mix(g.mul(st, streak * 0.55), col, g.mix(0.5, col, rust_c, blend='MULTIPLY'))
    if weeps > 0 and base == 'steel':
        # broad rust weeps: wider vertical runs gated by low-frequency patches (they start at fittings / seams)
        sw = g.vmath('MULTIPLY', ocr, (3.2, 3.2, 0.22))
        wp = g.mul(g.smooth(0.58, 0.80, g.noise(sw, 2.0, 5, 0.65)), g.smooth(0.50, 0.68, n_lo))
        col = g.mix(g.clamp01(g.mul(wp, weeps * 0.85)), col, g.mix(n_mid, (0.16, 0.06, 0.022), (0.24, 0.10, 0.035)))
    # --- edge wear and traffic wear: reveal primer / substrate
    em = _edge_mask(g, 0.010, hero)
    wear_n = g.add(g.mul(n_mid, 0.6), g.mul(n_hi, 0.4))
    ew = g.mul(g.mul(em, edge), g.smooth(0.42, 0.62, wear_n))
    up = g.smooth(0.7, 0.95, nz)
    tw = g.mul(g.mul(up, traffic), g.smooth(0.55, 0.85, g.add(g.mul(n_mid, 0.7), g.mul(n_hi, 0.45))))
    worn = g.clamp01(g.mul(g.add(ew, tw), wear))
    if base == 'steel':
        sub = g.mix(g.smooth(0.4, 0.6, n_hi), (0.10, 0.10, 0.10), (0.12, 0.05, 0.025))   # bare steel / rust bloom
        prim = primer or (0.20, 0.055, 0.03)
        sub = g.mix(g.smooth(0.25, 0.55, worn), prim, sub)
        sub_rough = 0.42; sub_metal = g.mul(g.smooth(0.55, 0.9, worn), 0.6)
    elif base == 'wood':
        grain = g.wave(g.vmath('MULTIPLY', oc, (1.0, 0.05, 1.0)), 18.0, dist=6.0, detail=3, kind='BANDS',
                       direction='X')
        wc = wood or (0.30, 0.20, 0.11)
        sub = g.mix(grain, wc, g.hsv(g.rgb(wc), v=0.65))
        sub_rough = 0.7; sub_metal = 0.0
    else:
        sub = g.hsv(col, v=1.25, s=0.8)
        sub_rough = 0.85; sub_metal = 0.0
    col = g.mix(worn, col, sub)
    seam_h = None
    if ply:
        pw, ph = ply
        ox_, oy_, oz_ = g.sepxyz(oc)
        dy = g.mul(g.sub(0.5, g.math('ABSOLUTE', g.sub(g.math('FRACT', g.div(oy_, pw)), 0.5))), pw)
        dz = g.mul(g.sub(0.5, g.math('ABSOLUTE', g.sub(g.math('FRACT', g.div(g.add(oz_, 0.3), ph)), 0.5))), ph)
        seam = g.mx(g.smooth(0.010, 0.003, dy), g.smooth(0.008, 0.002, dz))
        batten = g.mul(g.smooth(0.040, 0.032, dy), g.one_minus(g.smooth(0.010, 0.003, dy)))
        col = g.mix(g.mul(seam, 0.75), col, g.hsv(col, v=0.45))
        col = g.mix(g.mul(batten, 0.25), col, g.hsv(col, v=1.08))
        seam_h = g.sub(g.mul(batten, 0.6), g.mul(seam, 1.0))
    # --- cavity grime and low-down dirt / sand
    cav = _cavity(g, 0.25, hero)
    grime = g.clamp01(g.mul(g.add(g.one_minus(cav), g.mul(g.one_minus(nz), 0.0)), g.add(0.4, dirt)))
    col = g.mix(g.mul(grime, 0.6), col, g.mix(0.5, col, (0.05, 0.045, 0.035), blend='MULTIPLY'))
    if low is not None:
        lowm = g.mul(g.one_minus(g.smooth(low[0], low[1], g.add(lz, g.mul(g.sub(n_mid, 0.5), 0.25)))),
                     g.add(0.5, g.mul(dirt, 0.8)))
        col = g.mix(g.clamp01(lowm), col, g.mix(n_lo, (0.06, 0.05, 0.035), (0.11, 0.09, 0.06)))
    if rust_spots > 0:
        rs_ = g.smooth(0.30, 0.18, g.voronoi(g.vscale(ocr, 9.0), 1.0, out='Distance'))
        rs_ = g.mul(g.mul(rs_, g.smooth(0.55, 0.7, n_mid)), rust_spots)
        col = g.mix(g.clamp01(rs_), col, (0.13, 0.05, 0.022))
    sand = g.mul(g.mul(up, dirt), g.smooth(0.6, 0.8, g.add(g.mul(n_mid, 0.5), g.mul(n_hi, 0.5))))
    col = g.mix(g.mul(sand, 0.35), col, (0.30, 0.26, 0.19))
    # --- waterline: fouling / salt below and around the local waterline wl
    zrel = g.sub(lz, g.add(wl, g.mul(g.sub(n_mid, 0.5), 0.12)))
    below = g.one_minus(g.smooth(-0.02, 0.06, zrel)) if waterline else g.value(0.0)
    if foul and waterline:
        fc = g.mix(n_mid, (0.045, 0.05, 0.03), (0.09, 0.085, 0.05))
        col = g.mix(g.mul(below, g.smooth(-0.1, -0.5, zrel)), col, fc)
        n_salt = g.noise(g.vmath('MULTIPLY', ocr, (3.0, 3.0, 9.0)), 2.5, 4, 0.55)
        saltm = g.mul(g.mul(g.smooth(0.0, 0.05, zrel), g.one_minus(g.smooth(0.08, 0.35, zrel))),
                      g.smooth(0.5, 0.75, n_salt))
        saltm = g.mul(saltm, g.smooth(0.35, 0.7, n_lo))                 # patchy along the hull, not a stripe
        col = g.mix(g.clamp01(g.mul(saltm, salt * 0.55)), col, (0.50, 0.51, 0.49))
    # --- soot / burn
    soot = g.clamp01(g.mul(burn, g.add(0.6, g.mul(n_lo, 0.8))))
    col = g.mix(g.smooth(0.2, 0.7, soot), col, (0.012, 0.011, 0.010))
    # --- wet: everything below the waterline + spray soak
    # spray soak creeps up from the waterline: low parts soak first, then everything as wet -> 1
    hgt = g.clamp01(g.div(g.sub(lz, wl), 2.5 * soak))
    soakm = g.smooth(0.15, 0.45, g.add(g.mul(n_lo, 0.5), g.mul(g.sub(g.mul(wet, 1.3), hgt), 0.9)))
    wetm = g.clamp01(g.add(below, g.mul(g.smooth(0.0, 0.25, wet), soakm)))
    dark = 0.62 if base == 'steel' else 0.50
    col = g.mix(wetm, col, g.mix(1.0, col, (dark, dark, dark), blend='MULTIPLY'))
    r = g.add(rough, g.add(g.mul(g.sub(n_lo, 0.5), 0.40), g.mul(g.sub(n_mid, 0.5), 0.18)))
    r = g.math('MAXIMUM', g.math('MINIMUM', r, 0.95), 0.28)
    r = g.mixf(worn, r, sub_rough)
    r = g.mixf(g.mul(soot, 0.8), r, 0.9)
    r = g.mixf(wetm, r, 0.12)
    h = g.add(g.mul(n_hi, 0.4), g.mul(worn, -0.6))
    if seam_h is not None:
        h = g.add(h, g.mul(seam_h, 2.0))
    if cast > 0:
        h = g.add(h, g.mul(g.add(g.mul(n_mid, 1.2), g.mul(g.noise(ocr, 18.0, 4, 0.7), 0.8)), cast * 1.5))
    nrm = g.bump(h, 0.12 + 0.2 * cast, 0.002 + 0.004 * cast)
    b = g.principled(base=col, rough=r, metal=sub_metal, normal=nrm, coat=g.mul(wetm, 0.5), coat_rough=0.05)
    g.output_material(b.outputs[0])
    return mat


def steel_bare(name='hs_steel_bare', q='hero', rust=0.3, oily=0.3):
    mname = name if q == 'hero' else f'{name}_{q}'
    if bpy.data.materials.get(mname):
        return bpy.data.materials[mname]
    mat, g = new_material(mname)
    oc = g.texcoord('Object')
    n = g.noise(oc, 8.0, 5, 0.6)
    nh = g.noise(oc, 60.0, 3, 0.6)
    wet = _oa(g, 'wet')
    c = g.mix(g.mul(g.smooth(0.55, 0.75, n), rust), (0.09, 0.09, 0.09), (0.14, 0.06, 0.03))
    r = g.add(0.38, g.mul(nh, 0.25))
    r = g.mixf(g.mul(wet, 0.8), r, 0.1)
    b = g.principled(base=c, rough=r, metal=g.sub(0.85, g.mul(g.smooth(0.55, 0.75, n), rust)),
                     normal=g.bump(nh, 0.1, 0.001))
    g.output_material(b.outputs[0])
    return mat


def gunmetal(name='hs_gunmetal', q='hero', tone=(0.035, 0.036, 0.038), finish='blued'):
    """Weapon steel: blued / phosphated, worn bright on edges, oily."""
    mname = name if q == 'hero' else f'{name}_{q}'
    if bpy.data.materials.get(mname):
        return bpy.data.materials[mname]
    mat, g = new_material(mname)
    oc = g.texcoord('Object')
    n = g.noise(oc, 40.0, 4, 0.6)
    nh = g.noise(oc, 300.0, 2, 0.5)
    em = _edge_mask(g, 0.0015, q == 'hero')
    worn = g.mul(em, g.smooth(0.35, 0.6, n))
    c = g.mix(worn, tone, (0.28, 0.28, 0.29))
    c = g.mix(g.mul(g.smooth(0.6, 0.75, n), 0.4), c, (0.05, 0.035, 0.025))
    r = g.mixf(worn, g.add(0.38 if finish == 'blued' else 0.55, g.mul(nh, 0.15)), 0.22)
    b = g.principled(base=c, rough=r, metal=g.add(0.55, g.mul(worn, 0.45)), normal=g.bump(nh, 0.08, 0.0005))
    g.output_material(b.outputs[0])
    return mat


def bakelite(name='hs_bakelite', rgb=(0.035, 0.018, 0.010)):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    n = g.noise(oc, 30.0, 4, 0.6)
    c = g.mix(g.mul(n, 0.5), rgb, g.hsv(g.rgb(rgb), v=1.8))
    b = g.principled(base=c, rough=g.add(0.32, g.mul(n, 0.2)), normal=g.bump(g.noise(oc, 200.0, 2), 0.05, 0.0005))
    g.output_material(b.outputs[0])
    return mat


def rubber(name='hs_rubber', rgb=(0.02, 0.02, 0.02), dusty=0.3):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    n = g.noise(oc, 12.0, 4, 0.6)
    c = g.mix(g.mul(g.smooth(0.4, 0.8, n), dusty), rgb, (0.12, 0.10, 0.08))
    b = g.principled(base=c, rough=g.add(0.75, g.mul(n, 0.2)), normal=g.bump(g.noise(oc, 150.0, 2), 0.1, 0.001))
    g.output_material(b.outputs[0])
    return mat


def canvas(name='hs_canvas', rgb=CANVAS_DD, weave=900.0):
    """Proofed cotton duck: weave bump, waxy sheen, darker where wet / creased."""
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    rnd = g.objinfo('Random')
    wet = _oa(g, 'wet'); wl = _oa(g, 'wl'); burn = _oa(g, 'burn'); dirt = _oa(g, 'dirt')
    _, _, lz = g.sepxyz(oc)
    n = g.noise(g.vmath('ADD', oc, g.combxyz(rnd, rnd, 0)), 3.0, 5, 0.6)
    w1 = g.wave(oc, weave, kind='BANDS', direction='X', profile='SIN')
    w2 = g.wave(oc, weave, kind='BANDS', direction='Z', profile='SIN')
    wv = g.mul(w1, w2)
    c = g.mix(n, g.hsv(g.rgb(rgb), v=0.85), g.hsv(g.rgb(rgb), v=1.1))
    c = g.mix(g.mul(dirt, g.smooth(0.5, 0.8, g.noise(oc, 8.0, 4))), c, (0.15, 0.12, 0.08))
    zr = g.sub(lz, g.add(wl, g.mul(n, 0.1)))
    below = g.one_minus(g.smooth(-0.02, 0.10, zr))
    # round 2: water wicks up the cloth above the waterline (darker lower half), splashes in patches, creases
    wick = g.mul(g.one_minus(g.smooth(0.0, 0.75, zr)), 0.7)
    wetm = g.clamp01(g.add(g.add(below, wick), g.mul(wet, g.smooth(0.25, 0.6, n))))
    c = g.mix(wetm, c, g.mix(1.0, c, (0.45, 0.45, 0.45), blend='MULTIPLY'))
    c = g.mix(g.clamp01(g.mul(burn, n)), c, (0.02, 0.018, 0.015))
    crease = g.noise(g.vmath('MULTIPLY', oc, (7.0, 7.0, 1.2)), 1.0, 4, 0.6, dist=0.4)
    c = g.mix(g.mul(g.smooth(0.55, 0.75, crease), 0.25), c, g.hsv(c, v=0.8))
    r = g.mixf(wetm, g.add(0.74, g.mul(n, 0.14)), 0.25)
    b = g.principled(base=c, rough=r, normal=g.bump(g.add(g.mul(wv, 0.3), g.mul(crease, 1.0)), 0.25, 0.006),
                     sheen=0.4, coat=g.mul(wetm, 0.35), coat_rough=0.15)
    g.output_material(b.outputs[0])
    return mat


def rope(name='hs_rope', rgb=(0.16, 0.13, 0.08)):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    n = g.noise(oc, 20.0, 4)
    wv = g.wave(oc, 120.0, kind='BANDS', direction='DIAGONAL')
    c = g.mix(n, rgb, g.hsv(g.rgb(rgb), v=0.6))
    b = g.principled(base=c, rough=0.85, normal=g.bump(wv, 0.4, 0.002))
    g.output_material(b.outputs[0])
    return mat


def cable(name='hs_cable'):
    """Galvanised / greasy wire rope."""
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    n = g.noise(oc, 25.0, 4)
    wv = g.wave(oc, 400.0, kind='BANDS', direction='DIAGONAL')
    c = g.mix(g.smooth(0.5, 0.7, n), (0.10, 0.10, 0.10), (0.12, 0.06, 0.03))
    b = g.principled(base=c, rough=g.add(0.35, g.mul(n, 0.3)), metal=0.7, normal=g.bump(wv, 0.3, 0.001))
    g.output_material(b.outputs[0])
    return mat


def glass(name='hs_glass', tint=(0.8, 0.85, 0.82), dirty=0.4):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    n = g.noise(oc, 10.0, 5)
    b = g.principled(base=tint, rough=g.mul(g.smooth(0.4, 0.8, n), dirty * 0.4), trans=0.95, ior=1.5)
    g.output_material(b.outputs[0])
    return mat


def water_shallow(name='hs_water_in_boat'):
    """Dirty sea water sloshing in a well: transmissive, slightly turbid, rippled (bump), foam flecks."""
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    t = g.attr('omaha_secs', 'Fac', 'VIEW_LAYER')
    p = g.vmath('ADD', oc, g.combxyz(g.mul(t, 0.15), g.mul(t, -0.25), g.mul(t, 0.4)))
    n = g.noise(p, 9.0, 4, 0.6, dims='4D', w=g.mul(t, 0.6))
    foam = g.smooth(0.66, 0.74, g.noise(p, 3.0, 5, 0.6, dims='4D', w=g.mul(t, 0.3)))
    b = g.principled(base=(0.05, 0.06, 0.05), rough=g.add(0.06, g.mul(n, 0.12)), trans=0.6, ior=1.333,
                     normal=g.bump(n, 0.6, 0.02))
    fb = g.principled(base=(0.6, 0.62, 0.6), rough=0.6)
    s = g.mixshader(g.mul(foam, 0.7), b.outputs[0], fb.outputs[0])
    vol = g.node('ShaderNodeVolumeAbsorption')
    vol.inputs['Color'].default_value = (0.35, 0.42, 0.36, 1)
    vol.inputs['Density'].default_value = 25.0
    g.output_material(s, volume=vol.outputs[0])
    return mat


def stencil(name='hs_stencil_white', rgb=WHITE_PAINT, worn=0.35):
    """Painted lettering / insignia on a decal mesh: chipped, with transparent holes where it has worn off."""
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    n = g.noise(g.vmath('ADD', oc, g.combxyz(g.objinfo('Random'), 0, 0)), 18.0, 5, 0.65)
    keep = g.smooth(worn * 0.6, worn * 0.6 + 0.08, n)
    wet = _oa(g, 'wet')
    c = g.mix(g.mul(g.noise(oc, 3.0, 3), 0.3), rgb, g.hsv(g.rgb(rgb), v=0.7))
    c = g.mix(g.mul(wet, 0.5), c, g.mix(1.0, c, (0.8, 0.8, 0.8), blend='MULTIPLY'))
    b = g.principled(base=c, rough=g.mixf(wet, 0.6, 0.15))
    tr = g.node('ShaderNodeBsdfTransparent')
    s = g.mixshader(keep, tr.outputs[0], b.outputs[0])
    g.output_material(s)
    try:
        mat.blend_method = 'HASHED'
    except Exception:
        pass
    return mat


def wood_raw(name='hs_wood', rgb=(0.20, 0.14, 0.08), weathered=0.5, axis='X'):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    oc = g.texcoord('Object')
    wet = _oa(g, 'wet'); dirt = _oa(g, 'dirt')
    sc = {'X': (0.08, 1.0, 1.0), 'Y': (1.0, 0.08, 1.0), 'Z': (1.0, 1.0, 0.08)}[axis]
    gr = g.wave(g.vmath('MULTIPLY', oc, sc), 14.0, dist=5.0, detail=4, kind='RINGS')
    n = g.noise(oc, 5.0, 5)
    c = g.mix(g.add(g.mul(gr, 0.5), g.mul(n, 0.5)), rgb, g.hsv(g.rgb(rgb), v=0.6))
    c = g.mix(weathered, c, g.mix(0.6, c, (0.22, 0.21, 0.19)))
    c = g.mix(g.mul(dirt, g.smooth(0.5, 0.8, n)), c, (0.06, 0.05, 0.035))
    c = g.mix(g.mul(wet, 0.8), c, g.mix(1.0, c, (0.5, 0.5, 0.5), blend='MULTIPLY'))
    b = g.principled(base=c, rough=g.mixf(wet, 0.8, 0.3), normal=g.bump(g.add(gr, g.mul(n, 0.3)), 0.3, 0.002))
    g.output_material(b.outputs[0])
    return mat


def emission(name, rgb, strength=5.0):
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat, g = new_material(name)
    e = g.node('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*rgb, 1)
    e.inputs['Strength'].default_value = strength
    g.output_material(e.outputs[0])
    return mat


# ====================================================================================================== misc helpers
def empty(name, coll, loc=(0, 0, 0), parent=None, size=0.3, kind='PLAIN_AXES'):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = kind
    e.empty_display_size = size
    (coll or bpy.context.scene.collection).objects.link(e)
    if parent is not None:
        e.parent = parent
    e.location = loc
    return e


def parent_keep(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def hide_from_camera(ob):
    for k in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow',
              'visible_volume_scatter'):
        try:
            setattr(ob, k, False)
        except Exception:
            pass
