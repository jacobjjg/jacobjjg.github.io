#!/usr/bin/env python3
"""renderq.py - the render queue: one background job that renders a list of clips from saved shot scenes, in
order, and can be stopped and started again at any time (LESSONS.md, point 6).

  OMAHA_CACHE=... python omaha-beach/tools/renderq.py -- QUEUE.json [--quality rough|preview] [--only NAME,NAME]
  python3 omaha-beach/tools/renderq.py --status QUEUE.json          (plain Python: progress and time left)

QUEUE.json:
  {"res": "384x216", "samples": 16,                      defaults for every job
   "jobs": [{"name": "c01", "blend": "/scratch/c01/c01.blend", "out": "/scratch/c01/clip_raw",
             "frames": "2-120:2" | "20,50,80",           scene frames (a-b:step or a list)
             "camera": "cam_c01b",                       optional: another camera object of the scene
             "view": {"cam_sdh": [s, d, h], "aim_sdh": [s, d, h], "t": "06:40", "lens": 85, "fstop": 5.6,
                      "focus": 30, "handheld": [0.22, 0.008, 5], "exposure": 0.4},
                                                         optional: ANOTHER ANGLE on the same scene - the camera is
                                                         copied and re-placed in shore coordinates (as lookdev.py
                                                         does), with its own lens and shoulder shake; the men, the
                                                         bursts and the bombs are the same ones, so angles cut
                                                         together (LESSONS.md, point 3).  The scene's level of
                                                         detail was chosen for its own camera: keep other angles
                                                         within about the same distance of the men.
             "res": "640x360", "samples": 16, "prefix": "c01"}, ...]}       optional per job

--quality rough renders every job at 4 samples into <out>_rough (blocking pass: 22 s a frame where the preview
pass takes 49 s at 384x216 on the cloud CPU - about 14 s of every frame is scene sync, not sampling);
--quality preview (default) renders the job as written.

A frame that exists is skipped, a frame is written under a temporary name and renamed when it is complete, and
QUEUE.status.json is rewritten after every frame - so a stopped queue (the 2-hour limit of a background command,
a restart) loses at most the frame it was on.  Jobs that share a .blend are rendered without loading it again.
One queue at a time: two renders side by side each run at half speed on this machine.
"""
import json, os, sys, time


def frames_of(spec):
    spec = str(spec)
    if '-' in spec:
        r, st = (spec.split(':') + ['1'])[:2]
        a, b = (int(v) for v in r.split('-'))
        return list(range(a, b + 1, int(st)))
    return [int(v) for v in spec.split(',') if v.strip()]


def plan(q, quality='preview', only=None):
    jobs = []
    for j in q['jobs']:
        if only and j.get('name') not in only:
            continue
        j = dict(j)
        j.setdefault('name', os.path.splitext(os.path.basename(j['blend']))[0])
        j.setdefault('prefix', j['name'])
        j['res'] = j.get('res', q.get('res', '384x216'))
        j['samples'] = int(j.get('samples', q.get('samples', 16)))
        if quality == 'rough':
            j['samples'] = 4
            j['out'] = j['out'].rstrip('/') + '_rough'
        j['frames'] = frames_of(j['frames'])
        j['paths'] = [os.path.join(j['out'], f"{j['prefix']}_{f:04d}.png") for f in j['frames']]
        jobs.append(j)
    return jobs


def angle(sc, name, v):
    """A copy of the scene camera placed for another angle (shore coordinates, like tools/lookdev.py)."""
    import bpy
    from mathutils import Vector
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender', 'lib'))
    import battle, shot
    cn = 'cam_' + name
    cam = bpy.data.objects.get(cn)
    if cam is None:
        cam = sc.camera.copy()
        cam.data = sc.camera.data.copy()
        cam.name = cn
        sc.collection.objects.link(cam)
    cam.animation_data_clear()
    B = battle.Beach(v.get('t', '08:00'), coll_prefix='renderq')

    def sdh(p):
        x, y = B.xy(p[0], p[1])
        return Vector((x, y, max(B.gz(x, y), B.sea) + p[2]))
    loc, aim = sdh(v['cam_sdh']), sdh(v['aim_sdh'])
    cam.location = loc
    cam.rotation_euler = (aim - loc).to_track_quat('-Z', 'Y').to_euler()
    if 'lens' in v:
        cam.data.lens = float(v['lens'])
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = None
    cam.data.dof.focus_distance = float(v.get('focus', (aim - loc).length))
    if 'fstop' in v:
        cam.data.dof.aperture_fstop = float(v['fstop'])
    if v.get('handheld'):
        h = v['handheld']
        shot.handheld(cam, amp_deg=h[0], amp_m=h[1], seed=int(h[2]) if len(h) > 2 else 0, breathe=True)
    if 'exposure' in v:
        sc.view_settings.exposure = float(v['exposure'])
    return cam


def status(path):
    sp = os.path.splitext(path)[0] + '.status.json'
    if not os.path.exists(sp):
        print('no status yet:', sp)
        return
    s = json.load(open(sp))
    print(f"{s['state']}  {s['done']}/{s['total']} frames  {s.get('s_per_frame', 0):.0f} s a frame  "
          f"about {s.get('eta_min', 0):.0f} min left  (updated {time.time() - s['time']:.0f} s ago)")
    for j in s['jobs']:
        print(f"  {j['name']:<12} {j['done']:>3}/{j['total']:<3} {j['out']}")


def main():
    a = sys.argv[1:]
    if '--status' in a:
        return status(a[a.index('--status') + 1])
    a = a[a.index('--') + 1:] if '--' in a else a
    path = a[0]
    kw = {a[i][2:]: a[i + 1] for i in range(1, len(a) - 1) if a[i].startswith('--')}
    import bpy
    jobs = plan(json.load(open(path)), kw.get('quality', 'preview'), set(kw['only'].split(',')) if kw.get('only') else None)
    total = sum(len(j['paths']) for j in jobs)
    sp = os.path.splitext(path)[0] + '.status.json'
    times = []

    def write(state):
        done = sum(os.path.exists(p) for j in jobs for p in j['paths'])
        spf = sum(times[-12:]) / len(times[-12:]) if times else 0.0
        json.dump(dict(state=state, done=done, total=total, s_per_frame=spf, eta_min=(total - done) * spf / 60.0,
                       time=time.time(),
                       jobs=[dict(name=j['name'], out=j['out'], total=len(j['paths']),
                                  done=sum(os.path.exists(p) for p in j['paths'])) for j in jobs]),
                  open(sp + '.tmp', 'w'), indent=1)
        os.replace(sp + '.tmp', sp)

    write('running')
    loaded = None
    for j in jobs:
        todo = [(f, p) for f, p in zip(j['frames'], j['paths']) if not os.path.exists(p)]
        if not todo:
            continue
        if loaded != j['blend']:
            bpy.ops.wm.open_mainfile(filepath=j['blend'])
            loaded = j['blend']
        sc = bpy.context.scene
        if j.get('camera'):
            sc.camera = bpy.data.objects[j['camera']]
        if j.get('view'):
            sc.camera = angle(sc, j['name'], j['view'])
        w, h = (int(v) for v in j['res'].split('x'))
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
        sc.cycles.samples = j['samples']
        os.makedirs(j['out'], exist_ok=True)
        for f, p in todo:
            t0 = time.time()
            sc.frame_set(f)
            part = p[:-4] + '.part.png'
            sc.render.filepath = part
            bpy.ops.render.render(write_still=True)
            os.replace(part, p)
            times.append(time.time() - t0)
            print(f"RENDERQ {j['name']} frame {f} in {times[-1]:.0f}s", flush=True)
            write('running')
    write('done')
    print('RENDERQ done', flush=True)


if __name__ == '__main__':
    main()
