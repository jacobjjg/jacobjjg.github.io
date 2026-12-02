"""lookdev.py - fast camera / lens / look iteration on a SAVED shot scene (build once with --save, then re-frame
in seconds instead of rebuilding).  Run with Blender's Python:

  OMAHA_CACHE=... python omaha-beach/tools/lookdev.py -- --blend shot.blend --out frame.png
      --cam_sdh=S,D,H --aim_sdh=S,D,H     camera and aim point in shore coordinates: s along the beach (m), d seaward
                                          of the shingle toe (m, negative = inland), H metres above the ground / sea
      [--t 08:00]                         the shot's clock (for the sea level under cam / aim points)
      [--lens 85] [--fstop 4] [--focus M | --focus_frac 1.0]   focus distance, or a fraction of the aim distance
      [--clip 0.1]                        camera near clip (m): lets a camera sit inside a slope behind a foreground
      [--res 640x360] [--samples 24] [--frame 1] [--exposure 0] [--shutter 0.25]
      [--hide fx,proto]                   collections (name prefixes) not rendered
      [--keep_anim 1]                     keep the camera's own animation (default: cleared, the camera is re-placed)
      [--list 1]                          print the collections and the camera / gun objects

Then: python3 omaha-beach/tools/compare.py REF.jpg frame.png sheet.png
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender', 'lib'))
import bpy
from mathutils import Vector

A = {}
a = sys.argv[sys.argv.index('--') + 1:]
i = 0
while i < len(a):
    if '=' in a[i]:
        k, v = a[i][2:].split('=', 1)
        A[k] = v
        i += 1
    else:
        A[a[i][2:]] = a[i + 1]
        i += 2
bpy.ops.wm.open_mainfile(filepath=A['blend'])
sc = bpy.context.scene
cam = sc.camera
import battle
B = battle.Beach(A.get('t', '08:00'), coll_prefix='lookdev')
if A.get('list'):
    print('COLLECTIONS', [c.name for c in bpy.data.collections])
    for o in bpy.data.objects:
        if o.type == 'CAMERA' or 'mg42' in o.name.lower():
            print('OBJ', o.name, o.type, tuple(round(v, 2) for v in o.matrix_world.translation))


def sdh(txt):
    s, d, h = (float(v) for v in txt.split(','))
    x, y = B.xy(s, d)
    return Vector((x, y, max(B.gz(x, y), B.sea) + h))


if 'cam_sdh' in A:
    loc, aim = sdh(A['cam_sdh']), sdh(A['aim_sdh'])
    if not A.get('keep_anim'):
        cam.animation_data_clear()
    cam.location = loc
    dvec = aim - loc
    cam.rotation_euler = dvec.to_track_quat('-Z', 'Y').to_euler()
    dist = dvec.length
    print('CAM', tuple(round(v, 2) for v in loc), 'aim distance', round(dist, 1))
else:
    dist = cam.data.dof.focus_distance
if 'lens' in A:
    cam.data.lens = float(A['lens'])
if 'fstop' in A or 'focus' in A or 'focus_frac' in A:
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = None
    cam.data.dof.focus_distance = float(A['focus']) if 'focus' in A else dist * float(A.get('focus_frac', 1.0))
    cam.data.dof.aperture_fstop = float(A.get('fstop', 4))
if 'clip' in A:
    cam.data.clip_start = float(A['clip'])
w, h = (int(v) for v in A.get('res', '640x360').split('x'))
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
sc.cycles.samples = int(A.get('samples', 24))
if 'exposure' in A:
    sc.view_settings.exposure = float(A['exposure'])
if 'shutter' in A:
    sc.render.motion_blur_shutter = float(A['shutter'])
if A.get('hide'):
    for c in bpy.data.collections:
        if any(c.name.lower().startswith(k) for k in A['hide'].split(',')):
            c.hide_render = True
sc.frame_set(int(A.get('frame', 1)))
sc.render.filepath = A['out']
bpy.ops.render.render(write_still=True)
