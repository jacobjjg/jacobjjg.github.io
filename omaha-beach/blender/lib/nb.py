"""nb.py - a compact node-graph builder for shader, geometry and compositor node trees (Blender 5.0).

  g = NB(material.node_tree)            # or NB(node_group) for geometry / compositor groups
  c = g.math('MULTIPLY', g.attr('wet'), 0.5)
  g.link(c, bsdf.inputs['Roughness'])

Every helper takes sockets or plain numbers/tuples for its inputs and returns an output socket (or the node with
node=True).  Used by world.py, fx.py and look.py.
"""
import bpy


def _is_sock(v):
    return isinstance(v, bpy.types.NodeSocket)


class NB:
    def __init__(self, tree, clear=False):
        self.t = tree
        self.n = tree.nodes
        self.l = tree.links
        self._x = 0
        if clear:
            for n in list(self.n):
                self.n.remove(n)

    # ------------------------------------------------------------------ basics
    def node(self, typ, inputs=None, **props):
        nd = self.n.new(typ)
        nd.location = (self._x, 0)
        self._x += 40
        for k, v in props.items():
            setattr(nd, k, v)
        if inputs:
            for k, v in inputs.items():
                self.set(nd.inputs[k], v)
        return nd

    def set(self, sock, v):
        if v is None:
            return
        if _is_sock(v):
            self.l.new(v, sock)
        else:
            if isinstance(v, (tuple, list)) and hasattr(sock, 'default_value'):
                dv = sock.default_value
                try:
                    n = len(dv)
                except TypeError:
                    n = 0
                if n == 4 and len(v) == 3:
                    v = (*v, 1.0)
            sock.default_value = v

    def link(self, a, b):
        return self.l.new(a, b)

    def out(self, nd, name=None):
        if name is None:
            for o in nd.outputs:
                if o.enabled:
                    return o
            return nd.outputs[0]
        return nd.outputs[name]

    def _in(self, nd, idx, v):
        self.set(nd.inputs[idx], v)

    # ------------------------------------------------------------------ math
    def math(self, op, a, b=None, c=None, clamp=False):
        typ = 'ShaderNodeMath'
        nd = self.node(typ, operation=op)
        nd.use_clamp = clamp
        self._in(nd, 0, a)
        if b is not None:
            self._in(nd, 1, b)
        if c is not None:
            self._in(nd, 2, c)
        return nd.outputs[0]

    def add(self, a, b): return self.math('ADD', a, b)
    def sub(self, a, b): return self.math('SUBTRACT', a, b)
    def mul(self, a, b): return self.math('MULTIPLY', a, b)
    def div(self, a, b): return self.math('DIVIDE', a, b)
    def mx(self, a, b): return self.math('MAXIMUM', a, b)
    def mn(self, a, b): return self.math('MINIMUM', a, b)
    def pow(self, a, b): return self.math('POWER', a, b)
    def clamp01(self, a): return self.math('MULTIPLY', a, 1.0, clamp=True)
    def one_minus(self, a): return self.math('SUBTRACT', 1.0, a)
    def madd(self, a, b, c): return self.math('MULTIPLY_ADD', a, b, c)

    def vmath(self, op, a, b=None, c=None, out=None):
        nd = self.node('ShaderNodeVectorMath', operation=op)
        self._in(nd, 0, a)
        if b is not None:
            self._in(nd, 1, b)
        if c is not None:
            self._in(nd, 2, c)
        if out is not None:
            return nd.outputs[out]
        return nd.outputs['Value'] if op in ('LENGTH', 'DOT_PRODUCT', 'DISTANCE') else nd.outputs['Vector']

    def vscale(self, v, f):
        nd = self.node('ShaderNodeVectorMath', operation='SCALE')
        self.set(nd.inputs[0], v)
        self.set(nd.inputs['Scale'], f)
        return nd.outputs['Vector']

    def smooth(self, e0, e1, x):
        """smoothstep via Map Range (SMOOTHSTEP)."""
        nd = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        self._in(nd, 'Value', x)
        self._in(nd, 'From Min', e0); self._in(nd, 'From Max', e1)
        self._in(nd, 'To Min', 0.0); self._in(nd, 'To Max', 1.0)
        return nd.outputs['Result']

    def maprange(self, x, a0, a1, b0, b1, clamp=True, interp='LINEAR'):
        nd = self.node('ShaderNodeMapRange', interpolation_type=interp)
        nd.clamp = clamp
        self._in(nd, 'Value', x)
        self._in(nd, 'From Min', a0); self._in(nd, 'From Max', a1)
        self._in(nd, 'To Min', b0); self._in(nd, 'To Max', b1)
        return nd.outputs['Result']

    def mix(self, fac, a, b, kind='RGBA', blend='MIX', clamp=False):
        nd = self.node('ShaderNodeMix', data_type=kind)
        if kind == 'RGBA':
            nd.blend_type = blend
            nd.clamp_result = clamp
        self.set(nd.inputs['Factor'], fac)
        idx = {'FLOAT': (2, 3), 'VECTOR': (4, 5), 'RGBA': (6, 7)}[kind]
        self.set(nd.inputs[idx[0]], a)
        self.set(nd.inputs[idx[1]], b)
        o = {'FLOAT': 0, 'VECTOR': 1, 'RGBA': 2}[kind]
        return nd.outputs[o]

    def mixf(self, fac, a, b):
        return self.mix(fac, a, b, kind='FLOAT')

    def mixv(self, fac, a, b):
        return self.mix(fac, a, b, kind='VECTOR')

    def rgb(self, c):
        nd = self.node('ShaderNodeRGB')
        nd.outputs[0].default_value = (*c[:3], 1.0)
        return nd.outputs[0]

    def value(self, v, name=None):
        nd = self.node('ShaderNodeValue')
        nd.outputs[0].default_value = v
        if name:
            nd.name = name; nd.label = name
        return nd.outputs[0]

    def ramp(self, fac, stops, interp='LINEAR', alpha=False):
        nd = self.node('ShaderNodeValToRGB')
        cr = nd.color_ramp
        cr.interpolation = interp
        e = cr.elements
        e[0].position = stops[0][0]; e[0].color = (*stops[0][1][:3], 1)
        e[1].position = stops[-1][0]; e[1].color = (*stops[-1][1][:3], 1)
        for p, c in stops[1:-1]:
            el = e.new(p); el.color = (*c[:3], 1)
        self.set(nd.inputs[0], fac)
        return nd.outputs['Alpha'] if alpha else nd.outputs['Color']

    def sepxyz(self, v):
        nd = self.node('ShaderNodeSeparateXYZ')
        self.set(nd.inputs[0], v)
        return nd.outputs['X'], nd.outputs['Y'], nd.outputs['Z']

    def combxyz(self, x=0.0, y=0.0, z=0.0):
        nd = self.node('ShaderNodeCombineXYZ')
        self._in(nd, 0, x); self._in(nd, 1, y); self._in(nd, 2, z)
        return nd.outputs[0]

    def sepcolor(self, c):
        nd = self.node('ShaderNodeSeparateColor')
        self.set(nd.inputs[0], c)
        return nd.outputs[0], nd.outputs[1], nd.outputs[2]

    def bw(self, c):
        nd = self.node('ShaderNodeRGBToBW')
        self.set(nd.inputs[0], c)
        return nd.outputs[0]

    def hsv(self, c, h=0.5, s=1.0, v=1.0, fac=1.0):
        nd = self.node('ShaderNodeHueSaturation')
        self.set(nd.inputs['Hue'], h); self.set(nd.inputs['Saturation'], s)
        self.set(nd.inputs['Value'], v); self.set(nd.inputs['Fac'], fac)
        self.set(nd.inputs['Color'], c)
        return nd.outputs[0]

    # ------------------------------------------------------------------ inputs
    def texcoord(self, which='Object'):
        nd = self.n.get('_texcoord') or self.node('ShaderNodeTexCoord')
        nd.name = '_texcoord'
        return nd.outputs[which]

    def geom(self, which='Position'):
        nd = self.n.get('_geometry') or self.node('ShaderNodeNewGeometry')
        nd.name = '_geometry'
        return nd.outputs[which]

    def attr(self, name, which='Fac', kind='GEOMETRY'):
        key = f'_attr_{kind}_{name}'
        nd = self.n.get(key)
        if nd is None:
            nd = self.node('ShaderNodeAttribute', attribute_type=kind, attribute_name=name)
            nd.name = key
        return nd.outputs[which]

    def objinfo(self, which='Random'):
        nd = self.n.get('_objinfo') or self.node('ShaderNodeObjectInfo')
        nd.name = '_objinfo'
        return nd.outputs[which]

    # ------------------------------------------------------------------ textures
    def noise(self, vec, scale=1.0, detail=4.0, rough=0.5, dist=0.0, dims='3D', w=None, out='Fac', lac=2.0,
              ntype='FBM', normalize=True):
        nd = self.node('ShaderNodeTexNoise', noise_dimensions=dims)
        try:
            nd.noise_type = ntype
        except Exception:
            pass
        nd.normalize = normalize
        self.set(nd.inputs['Vector'], vec)
        self.set(nd.inputs['Scale'], scale); self.set(nd.inputs['Detail'], detail)
        self.set(nd.inputs['Roughness'], rough); self.set(nd.inputs['Distortion'], dist)
        if 'Lacunarity' in nd.inputs:
            self.set(nd.inputs['Lacunarity'], lac)
        if w is not None:
            self.set(nd.inputs['W'], w)
        return nd.outputs[out]

    def voronoi(self, vec, scale=1.0, feature='F1', metric='EUCLIDEAN', rand=1.0, out='Distance', dims='3D', w=None,
                detail=0.0):
        nd = self.node('ShaderNodeTexVoronoi', feature=feature, distance=metric, voronoi_dimensions=dims)
        self.set(nd.inputs['Vector'], vec)
        self.set(nd.inputs['Scale'], scale)
        self.set(nd.inputs['Randomness'], rand)
        if 'Detail' in nd.inputs:
            self.set(nd.inputs['Detail'], detail)
        if w is not None:
            self.set(nd.inputs['W'], w)
        return nd.outputs[out]

    def wave(self, vec, scale=1.0, dist=0.0, detail=2.0, dscale=1.0, kind='BANDS', direction='X', profile='SIN',
             phase=0.0, out='Fac'):
        nd = self.node('ShaderNodeTexWave', wave_type=kind, bands_direction=direction, wave_profile=profile)
        self.set(nd.inputs['Vector'], vec)
        self.set(nd.inputs['Scale'], scale); self.set(nd.inputs['Distortion'], dist)
        self.set(nd.inputs['Detail'], detail); self.set(nd.inputs['Detail Scale'], dscale)
        self.set(nd.inputs['Phase Offset'], phase)
        return nd.outputs[out]

    def whitenoise(self, vec, dims='3D', w=None, out='Value'):
        nd = self.node('ShaderNodeTexWhiteNoise', noise_dimensions=dims)
        self.set(nd.inputs['Vector'], vec)
        if w is not None:
            self.set(nd.inputs['W'], w)
        return nd.outputs[out]

    def bump(self, height, strength=1.0, distance=0.1, normal=None):
        nd = self.node('ShaderNodeBump')
        self.set(nd.inputs['Height'], height)
        self.set(nd.inputs['Strength'], strength)
        self.set(nd.inputs['Distance'], distance)
        if normal is not None:
            self.set(nd.inputs['Normal'], normal)
        return nd.outputs['Normal']

    # ------------------------------------------------------------------ shaders
    def principled(self, **kw):
        nd = self.node('ShaderNodeBsdfPrincipled')
        names = {'base': 'Base Color', 'rough': 'Roughness', 'metal': 'Metallic', 'normal': 'Normal',
                 'trans': 'Transmission Weight', 'ior': 'IOR', 'alpha': 'Alpha', 'emit': 'Emission Color',
                 'emit_strength': 'Emission Strength', 'spec': 'Specular IOR Level', 'coat': 'Coat Weight',
                 'coat_rough': 'Coat Roughness', 'sss': 'Subsurface Weight', 'sss_radius': 'Subsurface Radius',
                 'sheen': 'Sheen Weight', 'sheen_tint': 'Sheen Tint', 'coat_normal': 'Coat Normal',
                 'sss_scale': 'Subsurface Scale'}
        for k, v in kw.items():
            self.set(nd.inputs[names.get(k, k)], v)
        return nd

    def output_material(self, surface=None, volume=None, displacement=None):
        nd = self.node('ShaderNodeOutputMaterial')
        if surface is not None:
            self.set(nd.inputs['Surface'], surface)
        if volume is not None:
            self.set(nd.inputs['Volume'], volume)
        if displacement is not None:
            self.set(nd.inputs['Displacement'], displacement)
        return nd

    def mixshader(self, fac, a, b):
        nd = self.node('ShaderNodeMixShader')
        self.set(nd.inputs[0], fac)
        self.set(nd.inputs[1], a); self.set(nd.inputs[2], b)
        return nd.outputs[0]

    def addshader(self, a, b):
        nd = self.node('ShaderNodeAddShader')
        self.set(nd.inputs[0], a); self.set(nd.inputs[1], b)
        return nd.outputs[0]


def new_material(name, clear=True):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    g = NB(mat.node_tree, clear=clear)
    return mat, g


def gn_group(name):
    """A fresh geometry node group with a Geometry input and output (Blender 4.0+ interface API)."""
    ng = bpy.data.node_groups.get(name)
    if ng is not None:
        bpy.data.node_groups.remove(ng)
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    g = NB(ng)
    gin = g.node('NodeGroupInput'); gout = g.node('NodeGroupOutput')
    return ng, g, gin, gout


def gn_input(ng, name, socket_type='NodeSocketFloat', default=None, min_value=None, max_value=None):
    s = ng.interface.new_socket(name, in_out='INPUT', socket_type=socket_type)
    if default is not None:
        s.default_value = default
    if min_value is not None:
        s.min_value = min_value
    if max_value is not None:
        s.max_value = max_value
    return s


def modifier_input_id(ng, name):
    for it in ng.interface.items_tree:
        if getattr(it, 'in_out', None) == 'INPUT' and it.name == name:
            return it.identifier
    raise KeyError(name)
