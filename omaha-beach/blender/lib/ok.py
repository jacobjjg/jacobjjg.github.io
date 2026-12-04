"""ok.py - small bpy helper library for the Omaha Beach film (written for Blender 5.0; guarded for 4.2+).

Conventions: 1 unit = 1 m, +Z up.  The beach scene's local frame: +Y points inland (south), +X along the beach (east),
z = 0 is mean sea level.  Everything is built by script; nothing depends on a hand-made .blend.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Euler, Matrix

V = bpy.app.version


def args():
    """--key value pairs after '--' on the Blender command line."""
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {}
    i = 0
    while i < len(a):
        if a[i].startswith('--'):
            k = a[i][2:]
            if '=' in k:                                # --key=value: how tools/film.py writes negative values
                k, v = k.split('=', 1)
                o[k] = v; i += 1
            elif i + 1 < len(a) and not a[i + 1].startswith('--'):
                o[k] = a[i + 1]; i += 2
            else:
                o[k] = True; i += 1
        else:
            i += 1
    return o


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    return sc


def collection(name, parent=None):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    p = parent or bpy.context.scene.collection
    if c.name not in [x.name for x in p.children]:
        p.children.link(c)
    return c


def link(obj, coll=None):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_from_bmesh(name, bm, coll=None, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), coll=None, bevel=0.0):
    """Axis-aligned box of size (sx, sy, sz) centred at loc."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    ob = mesh_from_bmesh(name, bm, coll)
    ob.location = loc
    ob.rotation_euler = rot
    if bevel > 0:
        m = ob.modifiers.new('Bevel', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'
    return ob


def cylinder(name, r, depth, loc=(0, 0, 0), rot=(0, 0, 0), coll=None, seg=24, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    ob = mesh_from_bmesh(name, bm, coll, smooth=True)
    ob.location = loc; ob.rotation_euler = rot
    return ob


def sphere(name, r, loc=(0, 0, 0), coll=None, seg=24, rings=12, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    ob = mesh_from_bmesh(name, bm, coll, smooth=True)
    ob.location = loc
    return ob


def join(objs, name):
    objs = [o for o in objs if o]
    ctx = {'active_object': objs[0], 'selected_editable_objects': objs, 'selected_objects': objs}
    with bpy.context.temp_override(**ctx):
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return ob


# ------------------------------------------------------------------ materials
def _bsdf(mat):
    nt = mat.node_tree
    if nt is None:
        mat.use_nodes = True
        nt = mat.node_tree
    for n in nt.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            return n
    return nt.nodes.new('ShaderNodeBsdfPrincipled')


def sock(node, *names):
    for n in names:
        if n in node.inputs:
            return node.inputs[n]
    raise KeyError(f'{node.name}: none of {names}')


def principled(name, color=(0.5, 0.5, 0.5), rough=0.6, metal=0.0, **kw):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    b = _bsdf(mat)
    sock(b, 'Base Color').default_value = (*color, 1)
    sock(b, 'Roughness').default_value = rough
    sock(b, 'Metallic').default_value = metal
    if 'emit' in kw:
        sock(b, 'Emission Color', 'Emission').default_value = (*kw['emit'], 1)
        sock(b, 'Emission Strength').default_value = kw.get('emit_strength', 10.0)
    if 'transmission' in kw:
        sock(b, 'Transmission Weight', 'Transmission').default_value = kw['transmission']
    if 'ior' in kw:
        sock(b, 'IOR').default_value = kw['ior']
    if 'coat' in kw:
        sock(b, 'Coat Weight', 'Clearcoat').default_value = kw['coat']
    if 'alpha' in kw:
        sock(b, 'Alpha').default_value = kw['alpha']
    return mat


def nodes(mat):
    if mat.node_tree is None:
        mat.use_nodes = True
    return mat.node_tree.nodes, mat.node_tree.links


def noise_color(mat, c1, c2, scale=8.0, detail=6.0, rough_range=None, bump=0.0, bump_scale=None, coords='Object'):
    """Replace the base colour of a principled material by a 2-colour noise mix (breaks up CG flatness)."""
    nd, ln = nodes(mat)
    b = _bsdf(mat)
    tc = nd.new('ShaderNodeTexCoord')
    nz = nd.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = detail
    ln.new(tc.outputs[coords], nz.inputs['Vector'])
    ramp = nd.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].color = (*c2, 1)
    ln.new(nz.outputs['Fac'], ramp.inputs[0])
    ln.new(ramp.outputs['Color'], sock(b, 'Base Color'))
    if rough_range:
        mr = nd.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = rough_range
        ln.new(nz.outputs['Fac'], mr.inputs['Value'])
        ln.new(mr.outputs['Result'], sock(b, 'Roughness'))
    if bump > 0:
        nz2 = nd.new('ShaderNodeTexNoise')
        nz2.inputs['Scale'].default_value = bump_scale or scale * 6
        nz2.inputs['Detail'].default_value = 8
        ln.new(tc.outputs[coords], nz2.inputs['Vector'])
        bp = nd.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = bump
        ln.new(nz2.outputs['Fac'], bp.inputs['Height'])
        ln.new(bp.outputs['Normal'], sock(b, 'Normal'))
    return mat


def volume_material(name, color=(0.5, 0.5, 0.5), density=0.01, anisotropy=0.2, noise_scale=None, noise_contrast=2.0,
                    emission=None, emission_strength=0.0, falloff_obj=True):
    """Principled Volume; optional noise-modulated density (smoke / dust clouds) faded to 0 at the object's edges."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nd, ln = nodes(mat)
    for n in list(nd):
        nd.remove(n)
    out = nd.new('ShaderNodeOutputMaterial')
    pv = nd.new('ShaderNodeVolumePrincipled')
    sock(pv, 'Color').default_value = (*color, 1)
    sock(pv, 'Anisotropy').default_value = anisotropy
    ln.new(pv.outputs[0], out.inputs['Volume'])
    if emission is not None:
        sock(pv, 'Emission Color').default_value = (*emission, 1)
        sock(pv, 'Emission Strength').default_value = emission_strength
    if noise_scale:
        tc = nd.new('ShaderNodeTexCoord')
        nz = nd.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = noise_scale
        nz.inputs['Detail'].default_value = 8
        nz.inputs['Roughness'].default_value = 0.6
        ln.new(tc.outputs['Object'], nz.inputs['Vector'])
        # edge falloff: 1 - |object coord| (a unit sphere-ish blob)
        vl = nd.new('ShaderNodeVectorMath'); vl.operation = 'LENGTH'
        ln.new(tc.outputs['Object'], vl.inputs[0])
        fo = nd.new('ShaderNodeMapRange')
        fo.inputs['From Min'].default_value = 0.55; fo.inputs['From Max'].default_value = 1.0
        fo.inputs['To Min'].default_value = 1.0; fo.inputs['To Max'].default_value = 0.0
        ln.new(vl.outputs['Value'], fo.inputs['Value'])
        c = nd.new('ShaderNodeMath'); c.operation = 'POWER'
        c.inputs[1].default_value = noise_contrast
        ln.new(nz.outputs['Fac'], c.inputs[0])
        m1 = nd.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'
        ln.new(c.outputs[0], m1.inputs[0])
        ln.new(fo.outputs['Result'], m1.inputs[1])
        m2 = nd.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'
        m2.inputs[1].default_value = density * 4.0
        ln.new(m1.outputs[0], m2.inputs[0])
        ln.new(m2.outputs[0], sock(pv, 'Density'))
    else:
        sock(pv, 'Density').default_value = density
    return mat


def assign(ob, mat):
    if ob.data.materials:
        ob.data.materials[0] = mat
    else:
        ob.data.materials.append(mat)
    return ob


# ------------------------------------------------------------------ world, light, camera
def world_overcast(sun_elev_deg=9.0, sun_az_deg=95.0, strength=1.0, tint=(0.80, 0.84, 0.88)):
    """Physical sky dimmed and desaturated toward an overcast grey (the sun is behind the cloud deck)."""
    w = bpy.data.worlds.get('World') or bpy.data.worlds.new('World')
    bpy.context.scene.world = w
    if w.node_tree is None:
        w.use_nodes = True
    nd, ln = w.node_tree.nodes, w.node_tree.links
    for n in list(nd):
        nd.remove(n)
    out = nd.new('ShaderNodeOutputWorld')
    bg = nd.new('ShaderNodeBackground')
    sky = nd.new('ShaderNodeTexSky')
    for t in ('MULTIPLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
        try:
            sky.sky_type = t; break
        except Exception:
            pass
    for k, v in (('sun_elevation', math.radians(sun_elev_deg)), ('sun_rotation', math.radians(sun_az_deg)),
                 ('altitude', 20.0), ('air_density', 1.4), ('dust_density', 4.0), ('aerosol_density', 4.0), ('sun_disc', False)):
        try:
            setattr(sky, k, v)
        except Exception:
            pass
    # mix the sky with a flat grey: an overcast dome is nearly uniform, a little brighter toward the zenith and the sun
    grey = nd.new('ShaderNodeRGB'); grey.outputs[0].default_value = (*tint, 1)
    mix = nd.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs['Factor'].default_value = 0.82
    ln.new(sky.outputs['Color'], mix.inputs['A'])
    ln.new(grey.outputs[0], mix.inputs['B'])
    ln.new(mix.outputs['Result'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    ln.new(bg.outputs[0], out.inputs['Surface'])
    return w


def sun(name='Sun', elev_deg=9, az_deg=95, strength=1.5, angle_deg=25, color=(1.0, 0.93, 0.85)):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = strength
    ld.angle = math.radians(angle_deg)   # a very soft sun: light through a thin spot in the overcast
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    # sun direction: from azimuth (degrees clockwise from +Y = north in the scene frame) and elevation
    el, az = math.radians(elev_deg), math.radians(az_deg)
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return ob


def camera(name, loc, target, lens=28, fstop=None, focus=None, sensor=36):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = sensor
    cd.clip_start = 0.05
    cd.clip_end = 20000
    ob = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    look_at(ob, target)
    if fstop:
        cd.dof.use_dof = True
        cd.dof.aperture_fstop = fstop
        if isinstance(focus, (int, float)):
            cd.dof.focus_distance = focus
        elif focus is not None:
            cd.dof.focus_object = focus
    bpy.context.scene.camera = ob
    return ob


def look_at(ob, target):
    t = Vector(target)
    d = t - Vector(ob.location)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


# ------------------------------------------------------------------ animation
def fcurves(id_data):
    """All F-curves of an ID's action, across the 4.4+ slotted-action layout."""
    ad = id_data.animation_data
    if not ad or not ad.action:
        return []
    act = ad.action
    try:
        return list(act.fcurves)
    except Exception:
        pass
    out = []
    try:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    out.extend(cb.fcurves)
    except Exception:
        pass
    return out


def key(ob, path, frame, value=None, index=-1, interp=None):
    if value is not None:
        if index >= 0:
            getattr(ob, path)[index] = value
        else:
            setattr(ob, path, value)
    ob.keyframe_insert(data_path=path, frame=frame, index=index)
    if interp:
        for fc in fcurves(ob):
            if fc.data_path == path:
                for kp in fc.keyframe_points:
                    kp.interpolation = interp


# ------------------------------------------------------------------ render
def render_setup(res=(1920, 1080), samples=128, preview=False, motion_blur=True, fps=24, frames=(1, 72)):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.fps = fps
    sc.frame_start, sc.frame_end = frames
    cy = sc.cycles
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        # OMAHA_DEVICES=gpu | cpu | both.  Shots full of men and steel (heavy procedural shaders) sample ~2.6x faster
        # on the M4 Max's CPU than on its GPU, and ~3x faster on both together; sea and sky are fastest on the GPU.
        want = os.environ.get('OMAHA_DEVICES', 'gpu')
        for d in prefs.devices:
            d.use = d.type == 'METAL' or (want == 'both' and d.type == 'CPU')
        cy.device = 'CPU' if want == 'cpu' else 'GPU'
    except Exception:
        cy.device = 'CPU'
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02 if preview else 0.005
    cy.use_denoising = True
    try:
        cy.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    cy.max_bounces = 6 if preview else 12
    cy.volume_bounces = 0 if preview else 2
    cy.volume_step_rate = 4.0 if preview else 1.0
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.blur_glossy = 1.0
    sc.render.use_motion_blur = motion_blur
    sc.render.motion_blur_shutter = 0.5          # 180-degree shutter: film motion
    vs = sc.view_settings
    vs.view_transform = 'AgX'
    for look in ('AgX - Medium High Contrast', 'Medium High Contrast', 'AgX - Base Contrast'):
        try:
            vs.look = look; break
        except Exception:
            pass
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_depth = '16' if not preview else '8'
    return sc


def render_still(path, frame=None):
    sc = bpy.context.scene
    if frame is not None:
        sc.frame_set(frame)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path
