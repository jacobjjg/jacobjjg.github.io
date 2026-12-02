"""look.py - the film's grade, built in the Blender 5.0 compositor (scene.compositing_node_group).

README
======
    import look
    look.setup(scene, preset='omaha')     # after the render settings; call world.set_time afterwards (sets the haze)
    look.set(scene, grain=0.05)           # tweak any parameter later (values live on named nodes; keyable)

Round 2 (LOOK.md): the film look is no longer made here.  Reference-matched shots render NEUTRAL and are graded
afterwards with tools/grade.py --look beach:
    look.setup(scene, preset='neutral')    # passes only; with world.build(air=...) the haze is in the render itself
                                           # (scene['omaha_haze_mode'] = 'volume' switches the Depth-pass haze off)
The 'omaha' preset below is the round-1 in-compositor look (h01-h03) and stays as it was.

What it does, in order (scene-linear, before the AgX view transform):
  1. aerial perspective (visibility ~10 miles, defences.json weather.visibility): the volume light (Volume Direct +
     Indirect passes: smoke, dust, spray mist) is split off first, the remaining surfaces are hazed by the Depth pass
     (exponential, 1/e at haze_km; the sky is left alone), then the volumes are added back unhazed.  Depth, not Mist:
     the mist pass is partly filled in by volumes seen against the sky, which would haze smoke to white.  (The mist pass cannot see volumes - hazing the full
     image would wash every smoke cloud out to the horizon colour.)  world.build_haze() is an in-render alternative
     (slower, noisier on CPU).
  2. halation: a red-orange bloom from the brightest highlights (muzzle flashes, fire, sun glints) - optional.
  3. bleach-bypass: an overlay of the image with its own luminance (silver retained), then desaturation.
  4. cool grade: lift toward cyan-blue, gain slightly warm-neutral; overall saturation ~0.7.
  5. vignette: gentle radial darkening.
  6. grain: per-frame white noise weighted to the mid-tones.
Parameters (look.set): haze (0..1 strength), haze_km (1/e distance), bleach, saturation, halation, vignette, grain,
exposure.  Everything is a plain value node named 'look_<param>', so a shot can key it.
"""
import math
import bpy
from nb import NB

PRESETS = {
    # bleach 0.22 / saturation 0.82: a restrained, silvery look that still keeps the June greens of the bluff, the
    # buff of the sand and the rust of the obstacles apart (graded against 1944 Kodachrome / Kodak Ektachrome stills
    # of Normandy rather than the bleached-out war-film cliche)
    'omaha': dict(haze=1.0, haze_km=6.0, bleach=0.22, saturation=0.82, halation=0.12, vignette=0.26, grain=0.035,
                  exposure=0.0, lift=(0.995, 1.0, 1.01), gain=(1.02, 1.0, 0.98)),
    'neutral': dict(haze=1.0, haze_km=4.2, bleach=0.0, saturation=1.0, halation=0.0, vignette=0.0, grain=0.0,
                    exposure=0.0, lift=(1, 1, 1), gain=(1, 1, 1)),
}


def _val(g, name, v):
    nd = g.node('ShaderNodeValue')
    nd.name = 'look_' + name; nd.label = name
    nd.outputs[0].default_value = v
    return nd.outputs[0]


def setup(scene=None, preset='omaha', mist_depth=30000.0, haze_mode=None, **over):
    """haze_mode: 'depth' (compositor haze from the Depth pass - fast, for previews) or 'volume' (no compositor
    haze: the aerial perspective is rendered by world.build_haze(), which world.build(lod='final') adds; the Depth
    pass is not anti-aliased and would flicker on silhouettes, foliage and wire at 4K with motion blur and DOF).
    Default: 'volume' if the scene has the omaha_haze volume (scene['omaha_haze_mode']), else 'depth'."""
    sc = scene or bpy.context.scene
    P = dict(PRESETS[preset]); P.update(over)
    if haze_mode is None:
        haze_mode = sc.get('omaha_haze_mode', 'depth')
    if haze_mode == 'volume':
        P['haze'] = 0.0
    sc['omaha_haze_mode'] = haze_mode
    sc.render.film_transparent = False
    vl = sc.view_layers[0]
    vl.use_pass_mist = True
    vl.use_pass_z = True
    if sc.world is not None:
        ms = sc.world.mist_settings
        ms.start = 0.0; ms.depth = mist_depth; ms.falloff = 'LINEAR'
    sc['omaha_mist_depth'] = mist_depth
    old = bpy.data.node_groups.get('omaha_look')
    if old is not None:
        bpy.data.node_groups.remove(old)
    nt = bpy.data.node_groups.new('omaha_look', 'CompositorNodeTree')
    nt.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    g = CNB(nt)
    for k in ('use_pass_volume_direct', 'use_pass_volume_indirect'):
        try:
            setattr(vl.cycles, k, True)
        except Exception as e:
            print('[look] skipped:', e)
    rl = g.node('CompositorNodeRLayers')
    img = rl.outputs['Image']; mist = rl.outputs['Mist']
    vol = g.mix(1.0, rl.outputs['Volume Direct'], rl.outputs['Volume Indirect'], blend='ADD')
    img = g.mix(1.0, img, vol, blend='SUBTRACT')                       # surfaces only
    img = g.mix(1.0, img, (0.0, 0.0, 0.0, 1.0), blend='LIGHTEN')       # clamp >= 0 (denoised image - noisy passes)
    depth = rl.outputs['Depth']
    a_surf = g.math('LESS_THAN', depth, 1.0e6)                          # 0 on the sky (and volumes seen against it)
    # ---------------------------------------------------------------- 1. aerial perspective
    haze_k = _val(g, 'haze_km', P['haze_km'])
    haze_s = _val(g, 'haze', P['haze'])
    hc = g.node('CompositorNodeRGB'); hc.name = 'look_haze_color'
    hc.outputs[0].default_value = (0.36, 0.385, 0.41, 1.0)
    dist_km = g.mul(g.mn(depth, 1.0e6), 0.001)
    fog = g.one_minus(g.math('EXPONENT', g.div(g.mul(dist_km, -1.0), haze_k)))
    fog = g.mul(fog, g.mul(haze_s, 0.93))
    fog_s = g.mul(fog, a_surf)                                               # no haze on the sky itself
    rgb_h = g.mix(fog_s, img, hc.outputs[0])
    rgb_h = g.mix(1.0, rgb_h, vol, blend='ADD')                               # volumes back, unhazed
    x = g.mix(1.0, rgb_h, (0.0, 0.0, 0.0, 1.0), blend='LIGHTEN')
    # ---------------------------------------------------------------- 2. halation
    hal = _val(g, 'halation', P['halation'])
    gl = g.node('CompositorNodeGlare')
    try:
        gl.inputs['Type'].default_value = 'Fog Glow'
    except Exception:
        try:
            gl.inputs['Type'].default_value = 'Bloom'
        except Exception as e:
            print('[look] skipped:', e)
    try:
        gl.inputs['Quality'].default_value = 'Medium'
    except Exception as e:
        print('[look] skipped:', e)
    gl.inputs['Threshold'].default_value = 1.2
    gl.inputs['Strength'].default_value = 1.0
    gl.inputs['Size'].default_value = 0.6
    g.link(x, gl.inputs['Image'])
    glow_only = g.mix(1.0, gl.outputs[0], x, blend='SUBTRACT')
    glow_t = g.mix(1.0, glow_only, (1.0, 0.42, 0.24, 1.0), blend='MULTIPLY')
    x = g.mix(hal, x, glow_t, blend='ADD')
    # ---------------------------------------------------------------- 3. bleach bypass + desaturation
    # bleach bypass in the log domain (scene-linear overlay would clip): contrast about mid-grey from the
    # luminance (retained silver), the saturation drop follows below
    lum = g.bw(x)
    bl = _val(g, 'bleach', P['bleach'])
    gain = g.math('POWER', g.div(g.mx(lum, 0.0005), 0.18), g.mul(bl, 0.55))
    x = g.mix(1.0, x, g.combcol(gain), blend='MULTIPLY')
    sat = _val(g, 'saturation', P['saturation'])
    hs = g.node('CompositorNodeHueSat')
    g.link(x, hs.inputs['Image'])
    g.link(sat, hs.inputs['Saturation'])
    x = hs.outputs[0]
    # ---------------------------------------------------------------- 4. cool grade
    cb = g.node('CompositorNodeColorBalance')
    g.link(x, cb.inputs['Image'])
    try:
        cb.inputs['Type'].default_value = 'Lift/Gamma/Gain'
    except Exception as e:
        print('[look] skipped:', e)
    ins = [i for i in cb.inputs]
    lifts = [i for i in ins if i.name == 'Lift']; gains = [i for i in ins if i.name == 'Gain']
    for i in lifts:
        if i.type == 'RGBA':
            i.default_value = (*P['lift'], 1.0)
    for i in gains:
        if i.type == 'RGBA':
            i.default_value = (*P['gain'], 1.0)
    x = cb.outputs[0]
    ex = _val(g, 'exposure', P['exposure'])
    x = g.mix(1.0, x, g.combcol(g.math('POWER', 2.0, ex)), blend='MULTIPLY')
    # ---------------------------------------------------------------- 5. vignette
    ic = g.node('CompositorNodeImageCoordinates')
    g.link(x, ic.inputs[0])
    u, v, _ = g.sepxyz(ic.outputs['Normalized'])
    du = g.sub(u, 0.5); dv = g.sub(v, 0.5)
    r2 = g.add(g.mul(du, du), g.mul(g.mul(dv, dv), 0.75))
    vig = _val(g, 'vignette', P['vignette'])
    vfac = g.one_minus(g.mul(g.smooth(0.05, 0.42, r2), vig))
    x = g.mix(1.0, x, g.combcol(vfac), blend='MULTIPLY')
    # ---------------------------------------------------------------- 6. grain
    st = g.node('CompositorNodeSceneTime')
    pu, pv, _ = g.sepxyz(ic.outputs['Pixel'])
    nv = g.combxyz(pu, pv, g.mul(st.outputs['Frame'], 0.731))
    wn = g.whitenoise(nv, dims='3D', out='Value')
    wn2 = g.whitenoise(g.combxyz(g.add(pu, 0.5), pv, g.mul(st.outputs['Frame'], 0.913)), dims='3D', out='Value')
    gr = g.sub(g.mul(g.add(wn, wn2), 0.5), 0.5)
    lum2 = g.bw(x)
    mid = g.mul(g.smooth(0.0, 0.12, lum2), g.one_minus(g.smooth(0.6, 1.5, lum2)))
    gamt = _val(g, 'grain', P['grain'])
    gval = g.add(1.0, g.mul(g.mul(gr, gamt), g.add(0.6, g.mul(mid, 1.4))))
    x = g.mix(1.0, x, g.combcol(gval), blend='MULTIPLY')
    sa = g.node('CompositorNodeSetAlpha')          # the sky is laid back in: the frame is opaque again
    g.link(x, sa.inputs['Image'])
    try:
        sa.inputs['Type'].default_value = 'Replace Alpha'
    except Exception:
        try:
            sa.mode = 'REPLACE_ALPHA'
        except Exception as e:
            print('[look] skipped:', e)
    sa.inputs['Alpha'].default_value = 1.0
    out = g.node('NodeGroupOutput')
    g.link(sa.outputs[0], out.inputs[0])
    sc.render.image_settings.color_mode = 'RGB'
    sc.compositing_node_group = nt
    try:
        sc.render.use_compositing = True
    except Exception as e:
        print('[look] skipped:', e)
    return nt


def set(scene=None, **kw):
    sc = scene or bpy.context.scene
    nt = sc.compositing_node_group
    for k, v in kw.items():
        nd = nt.nodes.get('look_' + k)
        if nd is not None:
            if k == 'haze_color':
                nd.outputs[0].default_value = (*v[:3], 1.0)
            else:
                nd.outputs[0].default_value = v


def set_haze(scene, L):
    """Called by world.set_time: haze colour follows the light (dimmer and bluer before sunrise, warmer toward the
    sun side is left to the sky)."""
    nt = scene.compositing_node_group
    if nt is None:
        return
    nd = nt.nodes.get('look_haze_color')
    if nd is None:
        return
    b = L['bright']
    nd.outputs[0].default_value = (0.36 * b, 0.385 * b, 0.41 * b, 1.0)


class CNB(NB):
    """NB with compositor-specific colour nodes."""

    def combcol(self, f):
        nd = self.node('CompositorNodeCombineColor')
        for i in range(3):
            self.set(nd.inputs[i], f)
        return nd.outputs[0]

    def bw(self, c):
        nd = self.node('CompositorNodeRGBToBW')
        self.set(nd.inputs[0], c)
        return nd.outputs[0]
