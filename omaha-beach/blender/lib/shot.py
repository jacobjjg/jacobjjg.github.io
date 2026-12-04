"""shot.py - the small shared harness of the hero shots (blender/shots/h*.py): arguments, quality presets, camera
moves, rendering.  It holds no scene content: every shot builds its world with world.py, craft.py, forts.py,
people.py, motion.py, fx.py and look.py.

README
======
    import shot
    S = shot.Shot('h01', defaults=dict(t='06:36', frames='1-168', lens=28))   # parses the command line
    S.render_settings()                    # preview (CPU, <= 640x360, few samples) or final (Mac Studio GPU, 4K)
    cam = S.camera('cam', loc, target, lens=28, fstop=None)
    shot.handheld(cam, S.f0, S.f1, amp_deg=0.8, amp_m=0.02, seed=1)
    ...build the scene with the libraries...
    S.finish()                             # renders the requested frames (or the sequence), saves --save, writes
                                           # a JSON manifest next to the images (arguments, timings, versions)

Command line (after Blender's '--'):
    --quality preview|final   preview = quick CPU look (640x360, 16-24 samples, denoised, cheap volumes);
                              final   = Mac Studio GPU: 3840x2160, 1024 samples (adaptive 0.004), 12 bounces,
                                        4 volume bounces, volume step rate 1, 16-bit PNG, motion blur on, lod 'final'
    --frames A-B | a,b,c      the shot's frame range (A-B) or the frames to render as stills (a,b,c);
                              default: the shot's own range; preview renders a few stills from it
    --stills a,b,c            stills to render (default: preview picks 3-4 frames of the range; final: none)
    --anim                    render the whole range as an image sequence (default for --quality final)
    --res WxH, --samples N    override the quality preset
    --t HH:MM[:SS]            documentary clock (BDST) at the shot's first frame (tide, sun, light all follow it)
    --out DIR, --prefix P     where the images go (P defaults to the shot name; preview images: <P>_f0001.png)
    --save file.blend         save the built scene (e.g. to render on the Mac with blender -b file.blend -a)
    --norender                build (and --save) only
    --stats 1                 a STATS line per frame in the log: seconds per phase the renderer reports
                              (on by itself for final animation renders)
    --profile 1               no frames: PROFILE lines in the log, what a frame costs besides sampling and which
                              collection of objects it goes to
    --lod preview|final       world / instance detail (default follows --quality)
    --seed N                  variation seed of the shot (crowd programmes, fx timing)
Each shot adds its own parameters (sector position, craft type ...) - see the shot's docstring.

Quality: 'final' never runs here (CPU) - it is meant for the Mac Studio (M4 Max, Metal):
    blender -b --factory-startup -P omaha-beach/blender/shots/h01_ramp.py -- --quality final --out /Volumes/.../h01
or build once with --save and render the .blend with Blender's own -a.
"""
import bpy, os, sys, json, time, math, random
from mathutils import Vector

_here = os.path.dirname(os.path.abspath(__file__))
if _here not in sys.path:
    sys.path.insert(0, _here)
import ok

PRESETS = {
    'preview': dict(res=(640, 360), samples=20, lod='preview', motion_blur=True, adaptive=0.03, bounces=6,
                    volume_bounces=0, volume_step=4.0, depth='8', stills=4),
    'final': dict(res=(3840, 2160), samples=1024, lod='final', motion_blur=True, adaptive=0.004, bounces=12,
                  volume_bounces=4, volume_step=1.0, depth='16', stills=0),
}


def parse_frames(v, default):
    """'1-168' -> (1, 168, None); '24,60,120' -> (min, max, [24, 60, 120])."""
    v = str(v if v is not None else default)
    if '-' in v and ',' not in v:
        a, b = v.split('-')
        return int(a), int(b), None
    fr = [int(x) for x in v.split(',') if x.strip()]
    return min(fr), max(fr), fr


class Shot:
    def __init__(self, name, defaults=None):
        self.name = name
        self.t_start = time.time()
        self.A = dict(defaults or {})
        self.A.update(ok.args())
        A = self.A
        self.quality = A.get('quality', 'preview')
        if self.quality not in PRESETS:
            raise SystemExit(f'--quality preview|final, not {self.quality!r}')
        self.P = dict(PRESETS[self.quality])
        self.final = self.quality == 'final'
        # the shot's own range (defaults['shot_frames']); --frames A-B replaces it, --frames a,b,c picks stills in it
        self.f0, self.f1, _ = parse_frames(A.get('shot_frames'), '1-120')
        self.stills = None
        if A.get('frames'):
            f0, f1, stills = parse_frames(A['frames'], '1-120')
            if stills is None:
                self.f0, self.f1 = f0, f1
            else:
                self.stills = stills
        if A.get('stills'):
            self.stills = [int(x) for x in str(A['stills']).split(',') if x.strip()]
        if self.stills is None and not self.final and not A.get('anim'):
            n = self.P['stills']
            self.stills = sorted(set(int(round(self.f0 + (self.f1 - self.f0) * (i + 0.5) / n)) for i in range(n)))
        self.anim = bool(A.get('anim')) or (self.final and not A.get('stills') and self.stills is None)
        if 'res' in A:
            self.P['res'] = tuple(int(v) for v in str(A['res']).lower().split('x'))
        if 'samples' in A:
            self.P['samples'] = int(A['samples'])
        if 'depth' in A:                                # --depth 8: 8-bit PNG frames (a third of the disk of 16-bit)
            self.P['depth'] = str(A['depth'])
        # light-transport overrides, to trade render time against the preset: --bounces N --vbounces N
        # --vstep X (volume step rate) --adaptive X (noise threshold)
        for k, key, kind in (('bounces', 'bounces', int), ('vbounces', 'volume_bounces', int),
                             ('vstep', 'volume_step', float), ('adaptive', 'adaptive', float)):
            if k in A:
                self.P[key] = kind(A[k])
        self.lod = A.get('lod', self.P['lod'])
        self.t = A.get('t', '06:30')
        self.seed = int(A.get('seed', 0))
        self.out = os.path.abspath(os.path.expanduser(A.get('out', os.path.join('/tmp', 'omaha', name))))
        os.makedirs(self.out, exist_ok=True)
        self.prefix = A.get('prefix', name)
        self.log_lines = []
        self.rendered = []
        ok.reset()
        self.sc = bpy.context.scene
        self.sc.render.fps = 24
        self.sc.frame_start, self.sc.frame_end = self.f0, self.f1
        self.log(f'{name}: quality {self.quality}, frames {self.f0}-{self.f1}, stills {self.stills}, '
                 f'res {self.P["res"]}, samples {self.P["samples"]}, lod {self.lod}, t {self.t}')

    # ---------------------------------------------------------------------------------------------- bookkeeping
    def log(self, msg):
        line = f'[{self.name} {time.time() - self.t_start:7.1f}s] {msg}'
        print(line, flush=True)
        self.log_lines.append(line)

    def get(self, key, default=None, kind=str):
        v = self.A.get(key, default)
        if v is None:
            return None
        if kind in (tuple, list):
            return tuple(float(x) for x in str(v).split(','))
        return kind(v)

    # ---------------------------------------------------------------------------------------------- render setup
    def render_settings(self, motion_blur=None):
        P = self.P
        mb = P['motion_blur'] if motion_blur is None else motion_blur
        sc = ok.render_setup(res=P['res'], samples=P['samples'], preview=not self.final, motion_blur=mb,
                             frames=(self.f0, self.f1))
        cy = sc.cycles
        cy.adaptive_threshold = P['adaptive']
        cy.max_bounces = P['bounces']
        cy.volume_bounces = P['volume_bounces']
        cy.volume_step_rate = P['volume_step']
        cy.transparent_max_bounces = 16 if not self.final else 32
        try:
            cy.use_light_tree = True
        except Exception:
            pass
        sc.render.image_settings.color_depth = P['depth']
        sc.render.use_persistent_data = self.final      # animation on the Mac: keep the BVH between frames
        if not self.final and self.A.get('device', 'cpu') != 'gpu':
            cy.device = 'CPU'                           # --device gpu keeps the Metal device ok.render_setup found
            sc.render.threads_mode = 'AUTO'
        if self.A.get('rough'):                         # blocking pass: 4 samples, no motion blur (LESSONS.md)
            cy.samples = int(self.A.get('samples', 4))
            sc.render.use_motion_blur = False
            sc.render.use_persistent_data = True
        try:
            sc.cycles.texture_limit_render = 'OFF'
        except Exception:
            pass
        return sc

    def camera(self, name, loc, target, lens=35, fstop=None, focus=None, sensor=36.0):
        c = ok.camera(name, tuple(loc), tuple(target), lens=lens, fstop=fstop, focus=focus, sensor=sensor)
        c.data.clip_start = 0.03
        c.data.clip_end = 60000
        if fstop:
            c.data.dof.aperture_blades = 6
            c.data.dof.aperture_ratio = 1.0
        return c

    # ---------------------------------------------------------------------------------------------- output
    def finish(self, cameras=None):
        sc = self.sc
        if self.A.get('save'):
            p = os.path.abspath(os.path.expanduser(self.A['save']))
            os.makedirs(os.path.dirname(p), exist_ok=True)
            bpy.ops.wm.save_as_mainfile(filepath=p)
            self.log(f'saved {p}')
        if self.A.get('norender'):
            self._manifest()
            return
        if os.environ.get('OMAHA_RT_CAMERA'):           # under test: off unless asked for
            self._camera_only_raytrace()
        if self.A.get('profile') or int(self.A.get('stats', 1 if (self.final and self.anim and not self.stills) else 0)):
            self._stats()                               # on for final animation renders: --stats 0 turns it off
        if self.A.get('profile'):
            self._profile()
            return
        cams = cameras or [(None, sc.camera)]
        for tag, cam in cams:
            sc.camera = cam
            pre = self.prefix + (f'_{tag}' if tag else '')
            if self.anim and not self.stills:
                sc.render.filepath = os.path.join(self.out, pre + '_')
                sc.frame_step = int(self.A.get('step', 1))          # --step N: every N-th frame
                if self.A.get('range'):                             # --range A-B: render this part of the shot only
                    ra, rb, _ = parse_frames(self.A['range'], None)  # (the scene is still built for all of it)
                    sc.frame_start, sc.frame_end = ra, rb
                if self.A.get('resume'):                            # --resume 1: frames that exist are kept
                    sc.render.use_overwrite = False
                    sc.render.use_placeholder = False
                self.log(f'rendering animation {self.f0}-{self.f1} -> {sc.render.filepath}')
                bpy.ops.render.render(animation=True)
                self.rendered.append(sc.render.filepath + '####.png')
            for f in (self.stills or []):
                p = os.path.join(self.out, f'{pre}_f{f:04d}.png')
                t0 = time.time()
                ok.render_still(p, frame=f)
                self.rendered.append(p)
                self.log(f'rendered {p} in {time.time() - t0:.0f}s')
        self._manifest()

    def _camera_only_raytrace(self):
        """The Ambient Occlusion and Bevel nodes (crevice grime, edge wear) fire 4-8 extra rays every time a surface
        is shaded, at every bounce: most of the sampling time of a shot full of men and steel.  Only what the camera
        sees needs them, so their distance is multiplied by Light Path > Is Camera Ray: for bounce light they return
        at once (no occlusion, the plain normal).  The picture seen directly is the same.  Under test: on with
        OMAHA_RT_CAMERA=1."""
        n = 0
        trees = [m.node_tree for m in bpy.data.materials if m.node_tree]
        trees += [g for g in bpy.data.node_groups if g.bl_idname == 'ShaderNodeTree']
        for nt in trees:
            lp = None
            for node in list(nt.nodes):
                key = {'ShaderNodeAmbientOcclusion': 'Distance', 'ShaderNodeBevel': 'Radius'}.get(node.bl_idname)
                if not key or node.get('camera_only'):
                    continue
                if lp is None:
                    lp = nt.nodes.new('ShaderNodeLightPath')
                sock = node.inputs[key]
                mul = nt.nodes.new('ShaderNodeMath')
                mul.operation = 'MULTIPLY'
                if sock.is_linked:
                    nt.links.new(sock.links[0].from_socket, mul.inputs[0])
                else:
                    mul.inputs[0].default_value = sock.default_value
                nt.links.new(lp.outputs['Is Camera Ray'], mul.inputs[1])
                nt.links.new(mul.outputs[0], sock)
                node['camera_only'] = 1
                n += 1
        if n:
            self.log(f'ray-tracing shader nodes limited to camera rays: {n}')

    def _stats(self):
        """--stats 1: per frame, the seconds spent in each phase the renderer reports (synchronizing an object,
        tessellating, building the BVH, sampling ...), from Blender's render statistics callback."""
        import re
        st = dict(t=time.time(), key=None, acc={}, t0=time.time())

        def phase(text):
            m = re.search(r'\| ([^|]*?)(?: \d+/\d+)?\s*$', text)       # the last field, counters dropped
            k = (m.group(1) if m else text).strip()
            k = re.sub(r'\d+(\.\d+)?', '#', k)
            return k[:60]

        def on_stats(*a):
            now = time.time()
            if st['key'] is not None:
                st['acc'][st['key']] = st['acc'].get(st['key'], 0.0) + now - st['t']
            st['t'] = now
            st['key'] = phase(str(a[0])) if a else '?'

        def on_post(*a):
            on_stats('| end')
            tot = time.time() - st['t0']
            self.last_stats = dict(st['acc'])
            top = sorted(st['acc'].items(), key=lambda kv: -kv[1])[:10]
            self.log(f'STATS frame {self.sc.frame_current} {tot:.1f}s: ' +
                     '; '.join(f'{k} {v:.1f}' for k, v in top if v >= 0.3))
            st.update(acc={}, key=None, t=time.time(), t0=time.time())

        def on_pre(*a):
            st.update(acc={}, key='scene evaluation (before the renderer)', t=time.time(), t0=time.time())

        bpy.app.handlers.render_stats.append(on_stats)
        bpy.app.handlers.render_pre.append(on_pre)
        bpy.app.handlers.render_post.append(on_post)

    def _profile(self):
        """--profile 1: where a frame's time goes that is not sampling.  Renders the shot's middle frames at one
        sample without denoising (so the time left is scene evaluation, export to Cycles, BVH), then again with
        each family of objects (by collection) hidden, with motion blur off, and with the denoiser on."""
        sc = self.sc
        cy = sc.cycles
        keep = (cy.samples, cy.use_denoising, cy.use_adaptive_sampling, sc.render.use_motion_blur)
        ns = int(self.A.get('profile_samples', 1))      # --profile_samples 8: what sampling costs, per family
        cy.samples, cy.use_denoising, cy.use_adaptive_sampling = ns, False, False
        sc.render.filepath = os.path.join(self.out, 'profile_')
        state = dict(f=(self.f0 + self.f1) // 2)

        def shot(label):
            if ns > 1:                                  # sampling: the same frame every time, and the seconds the
                f = int(self.A.get('profile_frame', (self.f0 + self.f1) // 2))      # renderer spent in 'Sample'
                sc.frame_set(f)
                t1 = time.time()
                bpy.ops.render.render(write_still=False)
                acc = getattr(self, 'last_stats', {})
                smp = sum(v for k, v in acc.items() if k.startswith('Sample'))
                self.log(f'PROFILE {label:44s} sampling {smp:6.1f}s  frame {time.time() - t1:6.1f}s')
                return
            state['f'] += 1
            t0 = time.time()
            sc.frame_set(state['f'])
            t1 = time.time()
            bpy.ops.render.render(write_still=False)
            t2 = time.time()
            self.log(f'PROFILE {label:28s} frame_set {t1 - t0:6.1f}s  render {t2 - t1:6.1f}s')

        shot('as it is')
        if ns == 1:
            shot('next frame')
        # the heaviest objects: by evaluated size and by the time their modifiers took
        dg = bpy.context.evaluated_depsgraph_get()
        rows = []
        for ob in sc.objects:
            if ob.hide_render or ob.type not in ('MESH', 'POINTCLOUD', 'CURVES'):
                continue
            oe = ob.evaluated_get(dg)
            try:
                n = len(oe.data.vertices) if ob.type == 'MESH' else len(oe.data.points)
            except Exception:
                n = 0
            rows.append((n, sum(getattr(m, 'execution_time', 0.0) for m in oe.modifiers), ob))
        heavy = []
        for key in (0, 1):
            for r in sorted(rows, key=lambda r: -r[key])[:int(self.A.get('profile_n', 3))]:
                if r[2] not in heavy:
                    heavy.append(r[2])
                    self.log(f'PROFILE object {r[2].name:30s} {r[0]:9d} points  modifiers {r[1]:6.2f}s (viewport)')
        if ns == 1:
            sc.render.use_motion_blur = False
            shot('motion blur off')
            shot('motion blur off')
            sc.render.use_motion_blur = keep[3]
            for ob in heavy:                                # is it the object's modifiers (evaluated every frame)?
                mods = [m for m in ob.modifiers if m.show_render]
                if not mods:
                    continue
                for m in mods:
                    m.show_render = False
                shot(f'{ob.name}: modifiers off')
                shot(f'{ob.name}: modifiers off')
                for m in mods:
                    m.show_render = True
        if ns == 1:
            cy.use_denoising = keep[1]
            shot('denoiser on')
            cy.samples, cy.use_adaptive_sampling = keep[0], keep[2]
            shot('full samples')
            cy.samples, cy.use_denoising, cy.use_adaptive_sampling = ns, False, False
        if ns > 1 and self.A.get('profile_devices'):    # --profile_devices 1: GPU, CPU, both - and nothing else
            prefs = bpy.context.preferences.addons['cycles'].preferences
            cpu = [d for d in prefs.devices if d.type == 'CPU']
            was = [d.use for d in cpu]
            cy.device = 'CPU'
            shot('CPU only')
            shot('CPU only (again)')
            cy.device = 'GPU'
            for d in cpu:
                d.use = True
            shot('GPU and CPU together')
            shot('GPU and CPU together (again)')
            for d, u in zip(cpu, was):
                d.use = u
            shot('GPU only, as it is (at the end)')
            return
        if ns > 1:                                      # sampling: shaders, the air, the volumes, the lights
            shot('as it is (again)')

            def is_vol(mat):
                return bool(mat and mat.node_tree and any(
                    n.type.startswith('VOLUME') or n.type == 'PRINCIPLED_VOLUME' for n in mat.node_tree.nodes))
            vols = [ob for ob in sc.objects if not ob.hide_render and any(is_vol(sl.material) for sl in ob.material_slots)]
            grey = bpy.data.materials.new('profile_grey')
            grey.diffuse_color = (0.4, 0.4, 0.4, 1.0)
            vl = bpy.context.view_layer
            for ob in vols:
                ob.hide_render = True
            shot(f'without volumes ({len(vols)} objects)')
            vl.material_override = grey
            shot('without volumes, every surface plain grey')
            vl.material_override = None
            for ob in vols:
                ob.hide_render = False
            rt = [n for nt in ([m.node_tree for m in bpy.data.materials if m.node_tree] +
                               [g for g in bpy.data.node_groups if g.bl_idname == 'ShaderNodeTree'])
                  for n in nt.nodes if n.bl_idname in ('ShaderNodeAmbientOcclusion', 'ShaderNodeBevel')]
            for n in rt:
                n.mute = True
            shot(f'occlusion and bevel nodes off ({len(rt)})')
            for n in rt:
                n.mute = False
            sc.render.use_motion_blur = False
            shot('motion blur off')
            sc.render.use_motion_blur = keep[3]
            keepb = (cy.max_bounces, cy.transparent_max_bounces, cy.volume_bounces)
            cy.max_bounces, cy.transparent_max_bounces, cy.volume_bounces = 2, 8, 0
            shot('2 bounces, 8 transparent, 0 volume')
            cy.max_bounces, cy.transparent_max_bounces, cy.volume_bounces = keepb
            obs = [ob for ob in sc.objects if not ob.hide_render and ob.type == 'LIGHT']
            for ob in obs:
                ob.hide_render = True
            shot(f'without lights ({len(obs)})')
            for ob in obs:
                ob.hide_render = False
            import re as _re
            mats = {}                                   # materials, numbered ones as one: each made plain grey in turn
            for ob in sc.objects:
                if ob.hide_render:
                    continue
                for sl in ob.material_slots:
                    if sl.material and not is_vol(sl.material):
                        mats.setdefault(_re.sub(r'\d+', '#', sl.material.name), []).append(sl)
            for name, sls in sorted(mats.items(), key=lambda kv: -len(kv[1]))[:int(self.A.get('profile_mats', 14))]:
                was = [sl.material for sl in sls]
                for sl in sls:
                    sl.material = grey
                shot(f'material {name} grey ({len(sls)} slots)')
                for sl, m in zip(sls, was):
                    sl.material = m
        for ob in (heavy if ns == 1 else []):
            ob.hide_render = True
            shot(f'without object {ob.name}')
            ob.hide_render = False
        import re
        fam = {}
        for ob in sc.objects:                           # families: collections, numbered ones (one per man) as one
            if not ob.hide_render:
                key = re.sub(r'\d+', '#', ob.users_collection[0].name if ob.users_collection else '-')
                fam.setdefault(key, []).append(ob)
        for name, obs in sorted(fam.items(), key=lambda kv: len(kv[1]) * (-1 if ns > 1 else 1)):
            for ob in obs:
                ob.hide_render = True
            shot(f'without {name} ({len(obs)})')
            for ob in obs:
                ob.hide_render = False
        if ns > 1:
            shot('as it is (at the end)')

    def _manifest(self):
        fxm = sys.modules.get('fx')
        cam = self.sc.camera
        camd = None
        if cam is not None:
            self.sc.frame_set((self.f0 + self.f1) // 2)
            mw = cam.matrix_world
            fwd = mw.to_quaternion() @ Vector((0.0, 0.0, -1.0))
            camd = dict(loc=[round(v, 2) for v in mw.translation], dir=[round(v, 4) for v in fwd],
                        lens=round(cam.data.lens, 1))
        m = dict(shot=self.name, args={k: v for k, v in self.A.items()}, quality=self.quality, frames=[self.f0, self.f1],
                 cues=list(getattr(fxm, 'CUES', [])) if fxm else [], camera=camd,
                 stills=self.stills, res=list(self.P['res']), samples=self.P['samples'], lod=self.lod, t=self.t,
                 blender=bpy.app.version_string, seconds=round(time.time() - self.t_start, 1), images=self.rendered,
                 log=self.log_lines[-60:])
        p = os.path.join(self.out, f'{self.prefix}_manifest.json')
        with open(p, 'w') as f:
            json.dump(m, f, indent=1, default=str)
        self.log(f'manifest {p}')


# ==================================================================================================== camera moves
def _noise_mod(fc, scale, strength, phase, depth=2):
    m = fc.modifiers.new('NOISE')
    m.scale = scale
    m.strength = strength
    m.phase = phase
    m.depth = depth
    m.blend_type = 'ADD'
    return m


def _fc(ob, path, idx):
    for f in ok.fcurves(ob):
        if f.data_path == path and f.array_index == idx:
            return f
    ob.keyframe_insert(path, index=idx, frame=bpy.context.scene.frame_start)
    for f in ok.fcurves(ob):
        if f.data_path == path and f.array_index == idx:
            return f


def handheld(cam, amp_deg=0.7, amp_m=0.015, seed=0, fps=24, breathe=True, jolts=()):
    """Shoulder-held camera: band-limited noise on the rotation (two octaves: a slow 1-2 s sway and a fast
    ~0.2 s tremor) and a little positional bob; optional breathing rise / fall (~0.25 Hz) and jolts=[(frame,
    strength)] - a short damped shake (an explosion, the ramp hitting the water).  Adds F-curve modifiers on top of
    whatever keys the camera already has, so it works on a moving camera too."""
    r = random.Random(seed)
    for i in range(3):
        fc = _fc(cam, 'rotation_euler', i)
        a = math.radians(amp_deg) * (1.0 if i != 1 else 0.45)        # roll (y in our euler) smaller
        _noise_mod(fc, 1.6 * fps, a, r.uniform(0, 100), depth=1)
        _noise_mod(fc, 0.22 * fps, a * 0.22, r.uniform(0, 100), depth=0)
    for i in range(3):
        fc = _fc(cam, 'location', i)
        _noise_mod(fc, 1.2 * fps, amp_m * (1.4 if i == 2 else 1.0), r.uniform(0, 100), depth=1)
    if breathe:
        fc = _fc(cam, 'location', 2)
        m = fc.modifiers.new('FNGENERATOR')
        m.function_type = 'SIN'
        m.amplitude = amp_m * 0.6
        m.phase_multiplier = 2 * math.pi * 0.25 / fps
        m.phase_offset = r.uniform(0, 6.28)
        m.use_additive = True
    if jolts:
        for idx in range(3):
            fc = _fc(cam, 'rotation_euler', idx)
            base = [kp.co[1] for kp in fc.keyframe_points]
            if len(fc.keyframe_points) <= 1:
                v0 = fc.keyframe_points[0].co[1] if len(fc.keyframe_points) else cam.rotation_euler[idx]
                for f, s in jolts:
                    rr = random.Random(seed * 31 + f * 7 + idx)
                    for k, df in enumerate((0, 2, 4, 7, 11, 16)):
                        amp = math.radians(s) * (0.0 if k in (0, 5) else (0.62 ** (k - 1))) * (1 if k % 2 else -1)
                        fc.keyframe_points.insert(f + df, v0 + amp * rr.uniform(0.6, 1.0) * (1.0 if idx != 1 else 0.5))
                fc.update()


def drift(cam, f0, f1, loc1=None, target0=None, target1=None, ease=True):
    """Slow camera move: key the location from its current value at f0 to loc1 at f1 and the aim from target0 to
    target1 (look_at keys).  ease: smooth in / out (Bezier), else linear."""
    if target0 is not None:
        ok.look_at(cam, target0)
    cam.keyframe_insert('location', frame=f0)
    cam.keyframe_insert('rotation_euler', frame=f0)
    if loc1 is not None:
        cam.location = loc1
    if target1 is not None:
        ok.look_at(cam, target1)
    cam.keyframe_insert('location', frame=f1)
    cam.keyframe_insert('rotation_euler', frame=f1)
    for fc in ok.fcurves(cam):
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER' if ease else 'LINEAR'


def world_point(s, d, h=0.0, ref='ground', t=None):
    """(x, y, z) at shore position s (m along the shingle toe, + east), d (m seaward of it), h metres above the
    ground (ref='ground'), the sea (ref='sea', needs t) or absolute (ref='abs')."""
    import world
    x, y = world.shore_xy(s, d)
    x, y = float(x), float(y)
    if ref == 'abs':
        z = h
    elif ref == 'sea':
        z = world.sea_level(t) + h
    else:
        z = float(world.ground_z(x, y)) + h
    return Vector((x, y, z))


def compass(dx, dy):
    """Compass bearing (deg, 0 = +Y north, 90 = +X east) of a direction in the scene frame."""
    return math.degrees(math.atan2(dx, dy)) % 360.0
