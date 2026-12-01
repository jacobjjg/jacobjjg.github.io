"""people_mat.py - shared procedural materials for people.py (skin, eyes, cloth, leather, web gear, steel, wood, rubber).

README
  Every material is created once per .blend (get-or-create by name) and SHARED by all soldiers; per-soldier variation
  comes from OBJECT custom properties read with Attribute(OBJECT) nodes, so crowds of hundreds share a dozen materials:
      pe_tone    0..1  skin tone (pale -> weathered/tanned)          pe_hair  0..1  hair colour (blond -> near black)
      pe_eye     0..1  iris (blue-grey -> brown)                     pe_stub  0..1  stubble darkness
      pe_tint    0..1  cloth shade / fading variation of this man's issue
      pe_wet     0..1  overall soak (after wading: cloth stays dark and heavy)
      pe_wet_z   world-space z of the wet line: everything below is soaked, with a wicking band above (default -100)
      pe_sand    0..1  sand / grit;  pe_mud 0..1 dark wet-sand and oil grime;  pe_blood 0..1 (restrained, no gore)
      pe_dirt    0..1  grime on exposed skin (face, neck, hands) regardless of the waterline: soot, sand, sweat
      pe_age     0..1  how deep the forehead lines are (per man);  pe_eye_z / pe_face_y: rest-space eye height and
                       face-front depth (set at build) used to place the forehead lines
      pe_seed    float, decorrelates noise between men
  Keyframe them on the object (ob["pe_wet"] = 1; ob.keyframe_insert('["pe_wet"]')) to animate a man coming out of the sea.
  Vertex data used: 'pe_mask' colour attribute (skin: R stubble, G scalp, B brow, A redness), 'pe_eye_dir' (eyes),
  'UVMap' (MakeHuman UVs: lips and fingernail masks from $OMAHA_CACHE/mpfb2/textures/mpfb_lips.jpg /
  mpfb_fingernails.jpg, CC0); 'pe_jnt' / 'pe_jnt_u' + driven object props pe_knee_L/R, pe_elbow_L/R on garments
  (pose-driven knee / elbow creases, see people._wrinkle_setup); face-detail attributes pe_occ / pe_tear / pe_lash_t
  (people_face).
  Colours are linear-RGB reflectances chosen from descriptions in research/forces.json (usKit.clothing, germanKit).
"""
import bpy, os

CACHE = os.environ.get('OMAHA_CACHE', os.path.expanduser('~/.cache/omaha-film'))


class NB:
    """Tiny node-building helper."""

    def __init__(self, mat):
        self.m = mat
        self.nt = mat.node_tree
        self.n = self.nt.nodes
        self.l = self.nt.links
        for x in list(self.n):
            self.n.remove(x)
        self.out = self.n.new('ShaderNodeOutputMaterial')
        self.bsdf = self.n.new('ShaderNodeBsdfPrincipled')
        self.link(self.bsdf, 0, self.out, 'Surface')
        self._tc = None

    def link(self, a, ao, b, bi):
        self.l.new(a.outputs[ao] if not hasattr(ao, 'node') else ao, b.inputs[bi] if not hasattr(bi, 'node') else bi)

    def sock(self, x):
        """x: a float/tuple constant or an output socket -> output socket."""
        if hasattr(x, 'node'):
            return x
        if isinstance(x, (int, float)):
            v = self.n.new('ShaderNodeValue'); v.outputs[0].default_value = float(x); return v.outputs[0]
        c = self.n.new('ShaderNodeRGB'); c.outputs[0].default_value = (*x[:3], 1); return c.outputs[0]

    def tc(self, o='Object'):
        if self._tc is None:
            self._tc = self.n.new('ShaderNodeTexCoord')
        return self._tc.outputs[o]

    def rest(self):
        """Rest-pose position (character space, metres): stable under armature deformation.  Every people mesh sets
        ob.add_rest_position_attribute = True; meshes are built in character space so this is also the height."""
        if getattr(self, '_rest', None) is None:
            self._rest = self.attr('rest_position', 'GEOMETRY', 'Vector')
        return self._rest

    def attr(self, name, kind='OBJECT', out='Fac'):
        a = self.n.new('ShaderNodeAttribute'); a.attribute_type = kind; a.attribute_name = name
        return a.outputs[out]

    def math(self, op, a, b=None, clamp=False):
        m = self.n.new('ShaderNodeMath'); m.operation = op; m.use_clamp = clamp
        self.l.new(self.sock(a), m.inputs[0])
        if b is not None:
            self.l.new(self.sock(b), m.inputs[1])
        return m.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        m = self.n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend; m.clamp_factor = True
        self.l.new(self.sock(fac), m.inputs['Factor'])
        self.l.new(self.sock(a), m.inputs['A'])
        self.l.new(self.sock(b), m.inputs['B'])
        return m.outputs['Result']

    def mixf(self, fac, a, b):
        m = self.n.new('ShaderNodeMix'); m.data_type = 'FLOAT'; m.clamp_factor = True
        self.l.new(self.sock(fac), m.inputs['Factor'])
        self.l.new(self.sock(a), m.inputs['A'])
        self.l.new(self.sock(b), m.inputs['B'])
        return m.outputs['Result']

    def noise(self, scale, detail=4.0, rough=0.55, vec=None, dist=0.0, out='Fac', dim='3D', w=None):
        t = self.n.new('ShaderNodeTexNoise'); t.noise_dimensions = dim
        t.inputs['Scale'].default_value = scale
        t.inputs['Detail'].default_value = detail
        t.inputs['Roughness'].default_value = rough
        t.inputs['Distortion'].default_value = dist
        if w is not None and 'W' in t.inputs:
            self.l.new(self.sock(w), t.inputs['W'])
        if dim != '1D':
            self.l.new(vec if vec is not None else self.rest(), t.inputs['Vector'])
        return t.outputs[out]

    def voronoi(self, scale, vec=None, feature='F1', out='Distance', rand=1.0):
        t = self.n.new('ShaderNodeTexVoronoi'); t.feature = feature
        t.inputs['Scale'].default_value = scale
        if 'Randomness' in t.inputs:
            t.inputs['Randomness'].default_value = rand
        self.l.new(vec if vec is not None else self.rest(), t.inputs['Vector'])
        return t.outputs[out]

    def wave(self, scale, vec=None, axis='X', dist=0.0, detail=0.0, profile='SIN'):
        t = self.n.new('ShaderNodeTexWave'); t.wave_type = 'BANDS'; t.bands_direction = axis; t.wave_profile = profile
        t.inputs['Scale'].default_value = scale
        t.inputs['Distortion'].default_value = dist
        t.inputs['Detail'].default_value = detail
        self.l.new(vec if vec is not None else self.rest(), t.inputs['Vector'])
        return t.outputs['Fac']

    def ramp(self, fac, a, b, pa=0.0, pb=1.0):
        r = self.n.new('ShaderNodeMapRange'); r.clamp = True
        self.l.new(self.sock(fac), r.inputs['Value'])
        r.inputs['From Min'].default_value = pa; r.inputs['From Max'].default_value = pb
        r.inputs['To Min'].default_value = a; r.inputs['To Max'].default_value = b
        return r.outputs['Result']

    def smooth(self, fac, a, b):
        r = self.n.new('ShaderNodeMapRange'); r.clamp = True; r.interpolation_type = 'SMOOTHSTEP'
        self.l.new(self.sock(fac), r.inputs['Value'])
        r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
        return r.outputs['Result']

    def cramp(self, fac, stops):
        r = self.n.new('ShaderNodeValToRGB')
        el = r.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (p, c) in zip(el, stops):
            e.position = p; e.color = (*c[:3], 1)
        self.l.new(self.sock(fac), r.inputs[0])
        return r.outputs[0]

    def bump(self, h, strength, dist=0.001, normal=None):
        b = self.n.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = dist
        self.l.new(self.sock(h), b.inputs['Height'])
        if normal is not None:
            self.l.new(normal, b.inputs['Normal'])
        return b.outputs['Normal']

    def vadd(self, a, b, op='ADD'):
        m = self.n.new('ShaderNodeVectorMath'); m.operation = op
        self.l.new(self.sock(a) if not isinstance(a, tuple) else self._vec(a), m.inputs[0])
        self.l.new(self.sock(b) if not isinstance(b, tuple) else self._vec(b), m.inputs[1])
        return m.outputs[0]

    def _vec(self, t):
        c = self.n.new('ShaderNodeCombineXYZ')
        for i, k in enumerate('XYZ'):
            c.inputs[k].default_value = t[i]
        return c.outputs[0]

    def set(self, name, v):
        s = self.bsdf.inputs[name]
        if hasattr(v, 'node'):
            self.l.new(v, s)
        elif isinstance(v, (tuple, list)):
            s.default_value = (*v[:3], 1) if len(s.default_value) == 4 else v
        else:
            s.default_value = v


def _get(name):
    m = bpy.data.materials.get(name)
    if m is not None and m.get('pe_built'):
        return m, False
    m = m or bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    m['pe_built'] = 1
    return m, True


def _seeded(nb, scale_vec=1.0):
    """Object coordinates offset by the per-man seed (so identical meshes do not share identical dirt)."""
    s = nb.attr('pe_seed')
    off = nb.n.new('ShaderNodeCombineXYZ')
    nb.l.new(s, off.inputs['X']); nb.l.new(nb.math('MULTIPLY', s, 1.7), off.inputs['Y']); nb.l.new(nb.math('MULTIPLY', s, 2.3), off.inputs['Z'])
    return nb.vadd(nb.rest(), off.outputs[0])


def _wet_mask(nb, noise_vec):
    """0..1: max(pe_wet, below the wet line with a ragged wicking band)."""
    geo = nb.n.new('ShaderNodeNewGeometry')
    sep = nb.n.new('ShaderNodeSeparateXYZ')
    nb.l.new(geo.outputs['Position'], sep.inputs[0])
    wz = nb.attr('pe_wet_z')
    rag = nb.math('MULTIPLY', nb.math('SUBTRACT', nb.noise(9.0, 3, vec=noise_vec), 0.5), 0.10)
    d = nb.math('SUBTRACT', nb.math('SUBTRACT', sep.outputs['Z'], wz), rag)
    below = nb.smooth(d, 0.06, -0.02)          # 1 below the line, ragged 6-8 cm wicking band
    return nb.math('MAXIMUM', below, nb.attr('pe_wet'), clamp=True)


def _grime_layers(nb, base_col, rough, vec, kind='cloth', normal=None):
    """Apply wet, sand, mud and blood on top of a base colour / roughness. Returns (col, rough, wet)."""
    wet = _wet_mask(nb, vec)
    darken = {'cloth': 0.50, 'wool': 0.45, 'canvas': 0.52, 'leather': 0.62, 'skin': 0.86, 'steel': 0.85, 'web': 0.5,
              'rubber': 0.9, 'wood': 0.7, 'suede': 0.42}[kind]
    wet_col = nb.mix(1.0, base_col, (darken, darken, darken), 'MULTIPLY')
    # wet cloth also saturates slightly toward its own colour
    col = nb.mix(wet, base_col, wet_col)
    wet_rough = {'cloth': 0.55, 'wool': 0.62, 'canvas': 0.5, 'leather': 0.25, 'skin': 0.30, 'steel': 0.18, 'web': 0.5,
                 'rubber': 0.12, 'wood': 0.3, 'suede': 0.6}[kind]
    rough = nb.mixf(wet, rough, wet_rough)
    # sand: lower body heavier (object z), blotchy, more where surfaces face down/forward (kneeling, crawling)
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(nb.rest(), sep.inputs[0])
    low = nb.smooth(sep.outputs['Z'], 1.1, 0.1)
    blot = nb.smooth(nb.noise(6.0, 6, 0.65, vec=vec), 0.42, 0.62)
    grit = nb.noise(240.0, 2, vec=vec)
    sandm = nb.math('MULTIPLY', nb.math('MULTIPLY', nb.attr('pe_sand'), nb.math('ADD', nb.math('MULTIPLY', low, 0.8), 0.25)), blot)
    sandm = nb.math('MULTIPLY', sandm, nb.ramp(grit, 0.6, 1.4), clamp=True)
    sand_dry = (0.46, 0.40, 0.29)
    sand_wet = (0.20, 0.175, 0.13)
    sand_c = nb.mix(wet, sand_dry, sand_wet)
    col = nb.mix(sandm, col, sand_c)
    rough = nb.mixf(sandm, rough, nb.mixf(wet, 0.95, 0.6))
    # mud / oily grime: low and in blotches
    mudm = nb.math('MULTIPLY', nb.math('MULTIPLY', nb.attr('pe_mud'), low), nb.smooth(nb.noise(3.5, 5, 0.6, vec=vec), 0.45, 0.7), clamp=True)
    col = nb.mix(mudm, col, (0.06, 0.055, 0.045))
    rough = nb.mixf(mudm, rough, 0.45)
    # blood: one or two irregular stains placed by the seed; dark, mostly dried brown-red; restrained
    bl = nb.smooth(nb.noise(2.2, 7, 0.7, vec=nb.vadd(vec, (3.1, 0.0, 0.0)), dist=0.4), 0.72, 0.80)
    blm = nb.math('MULTIPLY', bl, nb.attr('pe_blood'), clamp=True)
    col = nb.mix(blm, col, (0.075, 0.012, 0.008))
    rough = nb.mixf(blm, rough, 0.35)
    return col, rough, wet


# ------------------------------------------------------------------ skin
def skin():
    m, new = _get('pe_skin')
    if not new:
        return m
    nb = NB(m)
    vec = _seeded(nb)
    tone = nb.attr('pe_tone')
    base = nb.cramp(tone, [(0.0, (0.50, 0.31, 0.23)), (0.5, (0.40, 0.235, 0.165)), (1.0, (0.27, 0.15, 0.095))])
    mask = nb.attr('pe_mask', 'GEOMETRY', 'Color')
    sp = nb.n.new('ShaderNodeSeparateColor'); nb.l.new(mask, sp.inputs[0])
    stub_m, scalp_m, brow_m = sp.outputs['Red'], sp.outputs['Green'], sp.outputs['Blue']
    red_m = nb.attr('pe_mask', 'GEOMETRY', 'Alpha')
    m2 = nb.attr('pe_mask2', 'GEOMETRY', 'Color')
    sp2 = nb.n.new('ShaderNodeSeparateColor'); nb.l.new(m2, sp2.inputs[0])
    sock_m = sp2.outputs['Red']
    # mottling: large hue patches, small blemishes and freckles
    mott = nb.noise(22.0, 6, 0.62, vec=vec)
    base = nb.mix(nb.ramp(mott, 0.0, 0.35, 0.35, 0.8), base, (0.42, 0.16, 0.12))
    blem = nb.smooth(nb.voronoi(140.0, vec=vec), 0.12, 0.0)
    base = nb.mix(nb.math('MULTIPLY', blem, nb.ramp(nb.noise(8.0, 2, vec=vec), 0.0, 0.5, 0.4, 0.7)), base,
                  nb.mix(1.0, base, (0.72, 0.62, 0.58), 'MULTIPLY'))
    # redness (nose, cheeks, ears: cold wind, sun) and darker, slightly violet eye sockets
    base = nb.mix(nb.math('MULTIPLY', red_m, 0.7), base, (0.44, 0.14, 0.11))
    base = nb.mix(nb.math('MULTIPLY', sock_m, 0.45), base, nb.mix(1.0, base, (0.62, 0.52, 0.55), 'MULTIPLY'))
    # lips (MakeHuman UV mask, CC0)
    lips_img = os.path.join(CACHE, 'mpfb2', 'textures', 'mpfb_lips.jpg')
    lips = None
    if os.path.exists(lips_img):
        im = bpy.data.images.get('mpfb_lips.jpg') or bpy.data.images.load(lips_img)
        im.colorspace_settings.name = 'Non-Color'
        t = nb.n.new('ShaderNodeTexImage'); t.image = im
        uv = nb.n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
        nb.l.new(uv.outputs[0], t.inputs['Vector'])
        lips = t.outputs['Color']
        # lips: only a little redder / darker than the skin, not lipstick-pink; chapped (salt, wind)
        base = nb.mix(nb.math('MULTIPLY', lips, 0.55), base, nb.mix(1.0, base, (0.82, 0.62, 0.62), 'MULTIPLY'))
    hairc = nb.cramp(nb.attr('pe_hair'), [(0.0, (0.22, 0.15, 0.08)), (0.35, (0.09, 0.055, 0.032)), (1.0, (0.022, 0.016, 0.013))])
    # stubble: hair stumps under the skin give the jaw a blue-grey shadow; dense points on top
    pts = nb.smooth(nb.noise(1500.0, 2, 0.5, vec=vec), 0.48, 0.60)
    dens = nb.math('MULTIPLY', stub_m, nb.attr('pe_stub'))
    if lips is not None:
        dens = nb.math('MULTIPLY', dens, nb.math('SUBTRACT', 1.0, lips), clamp=True)
    base = nb.mix(nb.math('MULTIPLY', dens, 0.55), base, nb.mix(1.0, base, (0.55, 0.55, 0.6), 'MULTIPLY'))
    base = nb.mix(nb.math('MULTIPLY', dens, nb.ramp(pts, 0.0, 0.9)), base, hairc)
    # brows: strands along X
    sv = nb.n.new('ShaderNodeMapping'); sv.inputs['Scale'].default_value = (0.25, 1.0, 1.0)
    nb.l.new(vec, sv.inputs['Vector'])
    strands = nb.smooth(nb.noise(900.0, 3, 0.6, vec=sv.outputs[0]), 0.35, 0.6)
    browm = nb.math('MULTIPLY', brow_m, nb.ramp(strands, 0.65, 1.0))
    base = nb.mix(browm, base, hairc)
    # scalp: clipped hair, skin shows through on the sides
    hairpts = nb.smooth(nb.noise(1100.0, 2, 0.5, vec=vec), 0.38, 0.52)
    scalp = nb.math('MULTIPLY', scalp_m, nb.ramp(hairpts, 0.6, 1.0))
    base = nb.mix(scalp, base, hairc)
    # fingernails (MakeHuman UV mask, CC0): paler, smoother, dirt under the free edge
    nails = None
    nimg = os.path.join(CACHE, 'mpfb2', 'textures', 'mpfb_fingernails.jpg')
    if os.path.exists(nimg):
        im = bpy.data.images.get('mpfb_fingernails.jpg') or bpy.data.images.load(nimg)
        im.colorspace_settings.name = 'Non-Color'
        t = nb.n.new('ShaderNodeTexImage'); t.image = im
        uv = nb.n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
        nb.l.new(uv.outputs[0], t.inputs['Vector'])
        nails = nb.smooth(t.outputs['Color'], 0.3, 0.7)
        base = nb.mix(nb.math('MULTIPLY', nails, 0.7), base, nb.mix(1.0, base, (1.18, 1.05, 1.0), 'MULTIPLY'))
    # roughness: oily T-zone a little glossier, stubble and scalp rougher; lips matte-ish (0.5)
    rough = nb.ramp(nb.noise(50.0, 3, vec=vec), 0.36, 0.52)
    rough = nb.mixf(nb.math('MAXIMUM', scalp, browm), rough, 0.62)
    if lips is not None:
        rough = nb.mixf(nb.smooth(lips, 0.3, 0.7), rough, 0.5)
    if nails is not None:
        rough = nb.mixf(nails, rough, 0.3)
    # field grime on exposed skin (face, neck, hands) independent of the waterline: pe_dirt (soot, sand, sweat,
    # cordite) - blotchy, collects in creases (AO) and on the backs of the hands
    dirt = nb.attr('pe_dirt')
    blot = nb.smooth(nb.noise(9.0, 6, 0.65, vec=vec), 0.38, 0.62)
    ao = nb.n.new('ShaderNodeAmbientOcclusion'); ao.only_local = True; ao.inputs['Distance'].default_value = 0.012
    ao.samples = 4
    crease = nb.ramp(ao.outputs['AO'], 1.0, 0.0, 0.55, 0.95)
    dm = nb.math('MULTIPLY', dirt, nb.math('ADD', nb.math('MULTIPLY', blot, 0.75), nb.math('MULTIPLY', crease, 0.6)), clamp=True)
    grime_c = nb.mix(nb.noise(30.0, 3, vec=vec), (0.085, 0.072, 0.055), (0.19, 0.16, 0.115))
    base = nb.mix(nb.math('MULTIPLY', dm, 0.85), base, grime_c)
    rough = nb.mixf(dm, rough, 0.62)
    col, rough, wet = _grime_layers(nb, base, rough, vec, 'skin')
    nb.set('Base Color', col)
    nb.set('Roughness', rough)
    nb.set('Subsurface Weight', 1.0)
    nb.set('Subsurface Radius', (1.0, 0.30, 0.15))
    nb.set('Subsurface Scale', 0.0025)
    nb.set('Specular IOR Level', 0.5)
    # wet skin: thin water film (coat) and droplets
    drops = nb.smooth(nb.voronoi(320.0, vec=vec), 0.30, 0.0)
    runs = nb.smooth(nb.noise(60.0, 4, 0.6, vec=vec), 0.55, 0.7)            # water runs and beads, not a film
    nb.set('Coat Weight', nb.math('MULTIPLY', wet, nb.math('MAXIMUM', drops, nb.math('MULTIPLY', runs, 0.5))))
    nb.set('Coat Roughness', 0.05)
    # micro detail: pores (voronoi), fine unevenness, skin-line crosshatch, forehead lines, crow's feet and
    # knuckle creases (rest-space bands; masks from the head / hand regions)
    pores = nb.voronoi(1800.0, vec=vec)
    unev = nb.noise(160.0, 6, 0.6, vec=vec)
    h = nb.math('ADD', nb.math('MULTIPLY', pores, 0.55), nb.math('MULTIPLY', unev, 0.45))
    h = nb.math('ADD', h, nb.math('MULTIPLY', nb.math('MULTIPLY', dens, pts), 0.4))
    mp = nb.n.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0.0, 0.0, 0.7)
    nb.l.new(vec, mp.inputs['Vector'])
    hatch = nb.math('MULTIPLY', nb.wave(420.0, vec=mp.outputs[0], axis='X', dist=4.0, detail=2.0),
                    nb.wave(420.0, vec=mp.outputs[0], axis='Y', dist=4.0, detail=2.0))
    h = nb.math('ADD', h, nb.math('MULTIPLY', hatch, 0.25))
    rp = nb.rest()
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(rp, sep.inputs[0])
    # forehead lines: horizontal waves above the brows (z ~ eye + 3..6 cm) on the face front
    fz = nb.math('SUBTRACT', sep.outputs['Z'], nb.attr('pe_eye_z'))
    fore = nb.math('MULTIPLY', nb.math('MULTIPLY', nb.smooth(fz, 0.028, 0.036), nb.smooth(fz, 0.072, 0.058)),
                   nb.smooth(nb.math('SUBTRACT', sep.outputs['Y'], nb.attr('pe_face_y')), 0.03, 0.0))
    wav = nb.n.new('ShaderNodeTexWave'); wav.wave_type = 'BANDS'; wav.bands_direction = 'Z'
    wav.inputs['Scale'].default_value = 34.0; wav.inputs['Distortion'].default_value = 2.0
    wav.inputs['Detail'].default_value = 2.0; wav.inputs['Detail Scale'].default_value = 3.0
    nb.l.new(vec, wav.inputs['Vector'])
    lines = nb.math('MULTIPLY', nb.smooth(wav.outputs['Fac'], 0.75, 1.0), fore)
    h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', lines, nb.math('ADD', 0.6, nb.attr('pe_age'))))
    nb.set('Normal', nb.bump(h, 0.36, 0.0007))
    return m


def eye():
    """Eyeball (MakeHuman helper sphere): sclera, iris and pupil from the per-vertex 'pe_eye_dir' attribute."""
    m, new = _get('pe_eye')
    if not new:
        return m
    nb = NB(m)
    d = nb.attr('pe_eye_dir', 'GEOMETRY', 'Vector')
    fw = nb.n.new('ShaderNodeVectorMath'); fw.operation = 'DOT_PRODUCT'
    nb.l.new(d, fw.inputs[0]); fw.inputs[1].default_value = (0, -1, 0)
    c = fw.outputs['Value']
    iris = nb.smooth(c, 0.80, 0.84)
    pupil = nb.smooth(c, 0.955, 0.965)
    irisc = nb.cramp(nb.attr('pe_eye'), [(0.0, (0.16, 0.22, 0.26)), (0.5, (0.17, 0.15, 0.09)), (1.0, (0.07, 0.04, 0.02))])
    fib = nb.noise(400.0, 4, 0.6)
    irisc = nb.mix(nb.ramp(fib, 0.0, 0.5), irisc, (0.03, 0.02, 0.015))
    sclera = nb.mix(nb.ramp(c, 0.5, 0.0, 0.0, 0.8), (0.62, 0.56, 0.50), (0.55, 0.38, 0.33))   # pinker toward corners
    col = nb.mix(iris, sclera, irisc)
    col = nb.mix(pupil, col, (0.005, 0.005, 0.005))
    nb.set('Base Color', col)
    nb.set('Roughness', 0.25)
    nb.set('Coat Weight', 1.0)
    nb.set('Coat Roughness', 0.02)
    nb.set('Subsurface Weight', 0.3)
    nb.set('Subsurface Scale', 0.002)
    return m


def _hair_col(nb):
    return nb.cramp(nb.attr('pe_hair'), [(0.0, (0.16, 0.11, 0.06)), (0.35, (0.06, 0.038, 0.024)), (1.0, (0.016, 0.012, 0.010))])


def lash():
    """Eyelashes on the MakeHuman lash strips: thin dark strands (1-D noise along the lid) that thin out from the
    root ('pe_lash_t' 0) to the tips (1); the lower lashes ('pe_occ' = 1) are sparser and shorter."""
    m, new = _get('pe_lash')
    if not new:
        return m
    nb = NB(m)
    sep = nb.n.new('ShaderNodeSeparateXYZ'); nb.l.new(nb.rest(), sep.inputs[0])
    t = nb.attr('pe_lash_t', 'GEOMETRY')
    low = nb.attr('pe_occ', 'GEOMETRY')
    strands = nb.smooth(nb.noise(2400.0, 2, 0.5, dim='1D', w=sep.outputs['X']), 0.56, 0.64)
    length = nb.ramp(nb.noise(700.0, 2, 0.5, dim='1D', w=sep.outputs['X']), 0.45, 1.0)     # lash length varies
    reach = nb.mixf(low, length, nb.math('MULTIPLY', length, 0.5))
    taper = nb.smooth(nb.math('SUBTRACT', t, reach), 0.0, -0.25)
    a = nb.math('MULTIPLY', nb.math('MULTIPLY', strands, taper), nb.mixf(low, 0.85, 0.45))
    col = nb.mix(0.6, _hair_col(nb), (0.01, 0.008, 0.007))
    nb.set('Base Color', col); nb.set('Roughness', 0.42)
    nb.set('Alpha', a)
    return m


def brow():
    """Eyebrow hair shell: strands lying outward along the brow; density from 'pe_occ' (the brow mask)."""
    m, new = _get('pe_brow')
    if not new:
        return m
    nb = NB(m)
    vec = _seeded(nb)
    mp = nb.n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.22, 1.0, 1.0)
    mp.inputs['Rotation'].default_value = (0.0, 0.25, 0.0)
    nb.l.new(vec, mp.inputs['Vector'])
    strands = nb.smooth(nb.noise(1100.0, 3, 0.6, vec=mp.outputs[0]), 0.48, 0.62)
    dens = nb.smooth(nb.attr('pe_occ', 'GEOMETRY'), 0.15, 0.7)
    nb.set('Base Color', _hair_col(nb)); nb.set('Roughness', 0.5)
    nb.set('Alpha', nb.math('MULTIPLY', nb.math('MULTIPLY', strands, dens), 0.95))
    nb.set('Normal', nb.bump(strands, 0.4, 0.0003))
    return m


def eye_occ():
    """Eye-occlusion cap: transparent, darkening the eye where it meets the lids ('pe_occ'), plus a wet tear-line
    meniscus highlight along the lower lid ('pe_tear').  Kills the 'dead stare' of a bare eyeball."""
    m, new = _get('pe_eye_occ')
    if not new:
        return m
    nt = m.node_tree
    for x in list(nt.nodes):
        nt.nodes.remove(x)
    N, L = nt.nodes, nt.links
    out = N.new('ShaderNodeOutputMaterial')
    a_occ = N.new('ShaderNodeAttribute'); a_occ.attribute_type = 'GEOMETRY'; a_occ.attribute_name = 'pe_occ'
    a_tear = N.new('ShaderNodeAttribute'); a_tear.attribute_type = 'GEOMETRY'; a_tear.attribute_name = 'pe_tear'
    tr = N.new('ShaderNodeBsdfTransparent')
    dk = N.new('ShaderNodeBsdfDiffuse'); dk.inputs['Color'].default_value = (0.012, 0.008, 0.007, 1)
    gl = N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.04
    gl.inputs['Color'].default_value = (0.9, 0.9, 0.9, 1)
    m1 = N.new('ShaderNodeMixShader')
    mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 0.88; mul.use_clamp = True
    L.new(a_occ.outputs['Fac'], mul.inputs[0])
    L.new(mul.outputs[0], m1.inputs[0]); L.new(tr.outputs[0], m1.inputs[1]); L.new(dk.outputs[0], m1.inputs[2])
    m2 = N.new('ShaderNodeMixShader')
    mt = N.new('ShaderNodeMath'); mt.operation = 'MULTIPLY'; mt.inputs[1].default_value = 0.85; mt.use_clamp = True
    L.new(a_tear.outputs['Fac'], mt.inputs[0])
    L.new(mt.outputs[0], m2.inputs[0]); L.new(m1.outputs[0], m2.inputs[1]); L.new(gl.outputs[0], m2.inputs[2])
    L.new(m2.outputs[0], out.inputs['Surface'])
    return m


def teeth():
    m, new = _get('pe_teeth')
    if new:
        nb = NB(m)
        nb.set('Base Color', (0.55, 0.48, 0.36)); nb.set('Roughness', 0.3)
        nb.set('Subsurface Weight', 0.4); nb.set('Subsurface Scale', 0.002)
    return m


def mouth():
    m, new = _get('pe_mouth')
    if new:
        nb = NB(m)
        nb.set('Base Color', (0.18, 0.035, 0.03)); nb.set('Roughness', 0.25)
        nb.set('Subsurface Weight', 0.5); nb.set('Subsurface Scale', 0.003)
    return m


# ------------------------------------------------------------------ cloth and gear
# name: (base colour, roughness, kind, weave scale, sheen)
SURF = {
    # M1941 field jacket: light OD cotton poplin (khaki-tan, Shade 2/3) - forces.json usKit.clothing
    'pe_m41_poplin': ((0.150, 0.125, 0.078), 0.78, 'cloth', 2400.0, 0.15),
    # wool OD shirt / trousers (Shade 33/32, gas-impregnated: stiff, slightly waxy) - forces.json usKit.clothing
    'pe_wool_od': ((0.072, 0.056, 0.037), 0.88, 'wool', 1500.0, 0.45),
    # HBT fatigues (herringbone twill, sage green OD7)
    'pe_hbt': ((0.080, 0.078, 0.050), 0.82, 'cloth', 1800.0, 0.1),
    # cotton duck canvas: leggings, assault vest, pouches, haversack (OD #7 / khaki mix)
    'pe_canvas': ((0.100, 0.090, 0.055), 0.84, 'canvas', 1200.0, 0.05),
    'pe_canvas_khaki': ((0.160, 0.138, 0.088), 0.84, 'canvas', 1200.0, 0.05),
    # web gear (woven cotton webbing)
    'pe_web': ((0.115, 0.100, 0.062), 0.85, 'web', 900.0, 0.05),
    # russet / rough-out service shoes
    'pe_russet': ((0.075, 0.042, 0.024), 0.55, 'leather', 0.0, 0.0),
    # rough-out (flesh side out) russet service shoe leather: suede-like nap, matte, scuffs darker / glossier
    'pe_roughout': ((0.110, 0.066, 0.038), 0.9, 'suede', 0.0, 0.3),
    # composition / leather soles: dark, worn smooth on the tread, sand in the welt
    'pe_sole': ((0.030, 0.024, 0.020), 0.7, 'rubber', 0.0, 0.0),
    'pe_leather_black': ((0.020, 0.018, 0.016), 0.55, 'leather', 0.0, 0.0),
    'pe_leather_brown': ((0.090, 0.048, 0.025), 0.5, 'leather', 0.0, 0.0),
    # rubberised: M7 assault gas mask bag, M1926 life belt
    'pe_rubber_black': ((0.020, 0.020, 0.019), 0.48, 'rubber', 0.0, 0.0),
    'pe_rubber_od': ((0.055, 0.052, 0.036), 0.5, 'rubber', 0.0, 0.0),
    # German Feldgrau wool (green-grey to brown-grey; varied wartime dyes) - forces.json germanKit.uniforms
    'pe_feldgrau': ((0.058, 0.061, 0.048), 0.9, 'wool', 1500.0, 0.45),
    'pe_feldgrau_dark': ((0.040, 0.043, 0.036), 0.9, 'wool', 1500.0, 0.45),
    'pe_canvas_de': ((0.095, 0.088, 0.064), 0.85, 'canvas', 1200.0, 0.05),
    # wood (walnut stocks), bare and painted metal
    'pe_walnut': ((0.090, 0.040, 0.018), 0.42, 'wood', 0.0, 0.0),
    'pe_beech': ((0.150, 0.080, 0.040), 0.45, 'wood', 0.0, 0.0),
    'pe_blued': ((0.020, 0.021, 0.022), 0.38, 'steel', 0.0, 0.0),
    'pe_parker': ((0.030, 0.031, 0.030), 0.55, 'steel', 0.0, 0.0),
    'pe_od_paint': ((0.070, 0.068, 0.045), 0.62, 'steel', 0.0, 0.0),
    # German helmets / MG ammo boxes: field-grey to slate-grey paint, often roughened (forces.json germanKit Helmet)
    'pe_fg_paint': ((0.058, 0.062, 0.058), 0.6, 'steel', 0.0, 0.0),
    'pe_feldgrau_helmet': ((0.058, 0.062, 0.058), 0.6, 'steel', 0.0, 0.0),
    'pe_alu': ((0.45, 0.45, 0.43), 0.4, 'steel', 0.0, 0.0),
    'pe_felt_brown': ((0.12, 0.085, 0.05), 0.95, 'wool', 900.0, 0.4),
    'pe_brass': ((0.36, 0.25, 0.10), 0.35, 'steel', 0.0, 0.0),
    'pe_white': ((0.62, 0.60, 0.55), 0.7, 'cloth', 1500.0, 0.0),
    # German infantry Waffenfarbe piping (white, soiled), collar Litzen (grey bars on dark green backing)
    'pe_piping': ((0.48, 0.47, 0.43), 0.75, 'cloth', 2400.0, 0.0),
    'pe_litzen': ((0.24, 0.245, 0.23), 0.65, 'cloth', 2600.0, 0.2),
    'pe_litzen_back': ((0.030, 0.042, 0.032), 0.85, 'wool', 1500.0, 0.4),
    'pe_red': ((0.35, 0.025, 0.02), 0.6, 'cloth', 1500.0, 0.0),
    'pe_orange': ((0.62, 0.25, 0.03), 0.6, 'steel', 0.0, 0.0),
    'pe_paper': ((0.30, 0.28, 0.20), 0.85, 'cloth', 0.0, 0.0),
    'pe_cord': ((0.10, 0.09, 0.06), 0.9, 'web', 0.0, 0.0),
    'pe_plastic_bag': ((0.6, 0.6, 0.58), 0.12, 'rubber', 0.0, 0.0),
}


def surface(name):
    """Get or build a shared surface material from SURF."""
    m, new = _get(name)
    if not new:
        return m
    base, r0, kind, weave, sheen = SURF[name]
    nb = NB(m)
    vec = _seeded(nb)
    metal = name in ('pe_blued', 'pe_parker', 'pe_brass', 'pe_alu')
    # issue-to-issue shade variation (pe_tint) and fading / wear patches
    tint = nb.attr('pe_tint')
    b = nb.mix(nb.ramp(tint, 0.0, 1.0), nb.mix(1.0, base, (0.86, 0.88, 0.92), 'MULTIPLY'), nb.mix(1.0, base, (1.18, 1.12, 1.02), 'MULTIPLY'))
    fade = nb.noise(4.0, 4, 0.6, vec=vec)
    b = nb.mix(nb.ramp(fade, 0.0, 0.45, 0.45, 0.8), b, nb.mix(1.0, b, (1.22, 1.2, 1.17), 'MULTIPLY'))
    fine = nb.noise(160.0, 4, 0.6, vec=vec)
    b = nb.mix(nb.ramp(fine, 0.0, 0.3), b, nb.mix(1.0, b, (0.75, 0.75, 0.75), 'MULTIPLY'))
    rough = nb.ramp(fine, r0 - 0.06, r0 + 0.06)
    hgt = None
    if kind in ('cloth', 'wool', 'canvas', 'web') and weave > 0:
        w1 = nb.wave(weave, vec=vec, axis='X', dist=1.5, detail=1.0)
        w2 = nb.wave(weave, vec=vec, axis='Z', dist=1.5, detail=1.0)
        hgt = nb.math('ADD', w1, w2)
        if kind == 'wool':
            hgt = nb.math('ADD', nb.math('MULTIPLY', hgt, 0.3), nb.noise(900.0, 6, 0.7, vec=vec))
        # creases finer than the geometry folds
        cr = nb.n.new('ShaderNodeMapping'); cr.inputs['Scale'].default_value = (1.0, 1.0, 0.25)
        nb.l.new(vec, cr.inputs['Vector'])
        crease = nb.noise(40.0, 5, 0.6, vec=cr.outputs[0], dist=0.6)
        hgt = nb.math('ADD', nb.math('MULTIPLY', hgt, 0.25), nb.math('MULTIPLY', crease, 1.0))
        # pose-driven creases at knees and elbows (people._wrinkle_setup): joint mask x driven bend amount x bands
        # across the limb ('pe_jnt_u'), broken up by noise so they read as compression folds, not rings
        jm = nb.attr('pe_jnt', 'GEOMETRY', 'Color')
        ja = nb.attr('pe_jnt', 'GEOMETRY', 'Alpha')
        sj = nb.n.new('ShaderNodeSeparateColor'); nb.l.new(jm, sj.inputs[0])
        bend = nb.math('ADD', nb.math('ADD', nb.math('MULTIPLY', sj.outputs['Red'], nb.attr('pe_knee_L')),
                                      nb.math('MULTIPLY', sj.outputs['Green'], nb.attr('pe_knee_R'))),
                       nb.math('ADD', nb.math('MULTIPLY', sj.outputs['Blue'], nb.attr('pe_elbow_L')),
                                      nb.math('MULTIPLY', ja, nb.attr('pe_elbow_R'))))
        ju = nb.attr('pe_jnt_u', 'GEOMETRY')
        wob = nb.math('MULTIPLY', nb.noise(30.0, 3, 0.6, vec=vec), 9.0)
        bands = nb.math('SINE', nb.math('ADD', nb.math('MULTIPLY', ju, 6.2832 / 0.024), wob))
        folds = nb.smooth(nb.math('ABSOLUTE', bands), 0.35, 0.0)
        hgt = nb.math('SUBTRACT', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', folds, nb.math('MINIMUM', bend, 1.0)), 3.0))
    elif kind == 'suede':
        # nap: fine fibrous noise, brushed direction varies; scuffed patches are flattened, darker and shinier
        nap = nb.noise(2600.0, 3, 0.7, vec=vec)
        scuff = nb.smooth(nb.noise(22.0, 6, 0.6, vec=vec), 0.52, 0.68)
        b = nb.mix(nb.ramp(nb.noise(60.0, 4, vec=vec), 0.0, 0.3), b, nb.mix(1.0, b, (1.15, 1.1, 1.05), 'MULTIPLY'))
        b = nb.mix(nb.math('MULTIPLY', scuff, 0.8), b, nb.mix(1.0, b, (0.55, 0.5, 0.48), 'MULTIPLY'))
        rough = nb.mixf(scuff, nb.ramp(nap, 0.86, 0.97), 0.62)
        hgt = nb.math('ADD', nap, nb.math('MULTIPLY', scuff, -0.5))
    elif kind == 'leather':
        sc = nb.noise(90.0, 8, 0.7, vec=vec)
        scuff = nb.smooth(nb.noise(25.0, 6, 0.6, vec=vec), 0.55, 0.7)
        b = nb.mix(nb.math('MULTIPLY', scuff, 0.6), b, nb.mix(1.0, b, (1.6, 1.45, 1.3), 'MULTIPLY'))
        rough = nb.mixf(scuff, rough, 0.8)
        hgt = sc
    elif kind == 'steel':
        hgt = nb.noise(500.0, 4, 0.6, vec=vec)
        if name.endswith('_paint') or name == 'pe_feldgrau_helmet':
            # coarse sanded paint (helmets) and chipped edges showing dark steel (Cycles pointiness)
            grit = nb.noise(900.0, 2, 0.5, vec=vec)
            hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', grit, 2.5))
            # sand-textured paint: rougher in patches, a little sheen worn onto the high spots
            rough = nb.mixf(nb.ramp(nb.noise(18.0, 4, vec=vec), 0.0, 1.0, 0.35, 0.7), 0.72, 0.5)
            b = nb.mix(nb.ramp(nb.noise(7.0, 5, 0.6, vec=vec), 0.0, 0.35, 0.4, 0.8), b, nb.mix(1.0, b, (0.8, 0.82, 0.78), 'MULTIPLY'))
            geo = nb.n.new('ShaderNodeNewGeometry')
            chip = nb.math('MULTIPLY', nb.smooth(geo.outputs['Pointiness'], 0.53, 0.60), nb.smooth(nb.noise(60.0, 5, vec=vec), 0.45, 0.6))
            b = nb.mix(chip, b, (0.04, 0.04, 0.04))
            rough = nb.mixf(chip, rough, 0.35)
            if name == 'pe_feldgrau_helmet':
                # 1944: roughened (sand / sawdust in the paint), faded per man, rust at the rolled rim and the chips
                b = nb.mix(nb.ramp(tint, 0.0, 0.5), b, nb.mix(1.0, b, (1.25, 1.22, 1.12), 'MULTIPLY'))
                rust = nb.math('MULTIPLY', nb.smooth(geo.outputs['Pointiness'], 0.52, 0.58),
                               nb.smooth(nb.noise(35.0, 6, 0.65, vec=vec), 0.5, 0.62))
                b = nb.mix(rust, b, (0.11, 0.045, 0.02))
                rough = nb.mixf(rust, rough, 0.85)
    elif kind == 'wood':
        sv = nb.n.new('ShaderNodeMapping'); sv.inputs['Scale'].default_value = (1.0, 0.08, 1.0)
        nb.l.new(vec, sv.inputs['Vector'])
        grain = nb.noise(120.0, 6, 0.6, vec=sv.outputs[0], dist=2.0)
        b = nb.mix(nb.ramp(grain, 0.0, 0.6), b, nb.mix(1.0, b, (0.55, 0.5, 0.5), 'MULTIPLY'))
        hgt = grain
    col, rough, wet = _grime_layers(nb, b, rough, vec, kind)
    # crevice grime: dirt settles in folds and seams
    ao = nb.n.new('ShaderNodeAmbientOcclusion'); ao.only_local = True; ao.inputs['Distance'].default_value = 0.04
    ao.samples = 4
    col = nb.mix(nb.ramp(ao.outputs['AO'], 0.45, 0.0, 0.3, 1.0), col, nb.mix(1.0, col, (0.45, 0.42, 0.38), 'MULTIPLY'))
    nb.set('Base Color', col)
    nb.set('Roughness', rough)
    if metal:
        nb.set('Metallic', nb.math('SUBTRACT', 1.0, nb.attr('pe_sand')))
    if sheen:
        nb.set('Sheen Weight', nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, wet), sheen))
        nb.set('Sheen Roughness', 0.5)
    if kind == 'rubber':
        nb.set('Coat Weight', nb.math('MULTIPLY', wet, 0.8)); nb.set('Coat Roughness', 0.05)
    if name == 'pe_plastic_bag':
        nb.set('Transmission Weight', 0.85); nb.set('IOR', 1.45); nb.set('Alpha', 0.55)
    if hgt is not None:
        strength = {'canvas': 0.35, 'cloth': 0.3, 'wool': 0.35, 'web': 0.4, 'leather': 0.25, 'steel': 0.2, 'wood': 0.15,
                    'suede': 0.45}[kind]
        if name.endswith('_paint') or name == 'pe_feldgrau_helmet':
            strength = 0.5
        nb.set('Normal', nb.bump(hgt, strength, 0.0008))
    return m


def insignia(name, color, rough=0.55):
    """Flat painted marking (helmet discs, diamonds, bars, crosses): paint over the helmet, slightly worn."""
    m, new = _get(name)
    if not new:
        return m
    nb = NB(m)
    vec = _seeded(nb)
    wear = nb.smooth(nb.noise(300.0, 4, 0.6, vec=vec), 0.62, 0.7)
    col = nb.mix(wear, color, (0.07, 0.068, 0.045))
    col, r, wet = _grime_layers(nb, col, rough, vec, 'steel')
    nb.set('Base Color', col)
    nb.set('Roughness', r)
    return m
