#!/usr/bin/env python3
"""film.py - the film as one file: every shot of the documentary, from the first rough still to the final render.

  python3 omaha-beach/tools/film.py list FILM.json
  python3 omaha-beach/tools/film.py sh   FILM.json --mode stills|rough|preview|final --work DIR [--only id,id]
                                          [--blender PATH] [--cache DIR] [--res WxH] [--step N] [--shard K/N]
                                          [--probe 1] > run.sh
  python3 omaha-beach/tools/film.py spec FILM.json --mode rough|preview|final --work DIR [--only id,id] > SPEC.json
  python3 omaha-beach/tools/film.py status FILM.json --mode final --work DIR [--fix 1]     (how far a render is)
  python3 omaha-beach/tools/board.py SPEC.json OUT_DIR                     (the film with captions, sound, narrator)

FILM.json:
  {"title": "...", "narration": {"n03a": "The narrator's line."},
   "shots": [{"id": "s03a", "scene": 3, "name": "The ramp drops", "script": "r04_ramp",
              "args": {"t": "06:36", "lens": 28},      the shot script's own options (blender/shots/<script>.py)
              "range": [26, 131],                      scene frames used in the film (default: the script's range)
              "caption": ["DOG GREEN  -  06:36", "Company A, 116th Infantry"],   optional
              "vo": "n03a", "vo_at": 0.3,              narrator's line and the second of the shot it starts at
              "cues": [[37, "ramp", {"gain": 0}]],     sounds added by hand (scene frames)
              "auto": true}]}                          sounds from what the scene itself fires and bursts

`sh` writes a shell script that builds and renders every shot with its own script (build + render in one Blender
process, nothing saved in between).  It can be stopped and started again: a finished shot is skipped and inside a
shot the frames that exist are kept.  Modes:
  stills    one rough frame from the middle of each shot (640x360, 4 samples): to check framing
  rough     the whole shot, 4 samples, no motion blur, 384x216, every 2nd frame
  preview   16 samples with motion blur, 640x360, every 2nd frame
  final     the script's final quality (--quality final), every frame
--probe 1 renders only the middle frame of each shot in that mode: a test of every shot before a long render
(--probe 3: three frames from the middle on; the later ones show the steady time per frame).
--profile 1 renders nothing to keep: each shot's log gets PROFILE lines, the time of a frame at one sample (what is
not sampling: scene evaluation, export, BVH) as it is, with each collection of objects hidden in turn, without
motion blur and with the denoiser.  Use it with --only and a work folder of its own.
Each line of the script prints "<id> 1 <seconds>s" when its shot is done (0: it failed, see the log).
Output: WORK/<id>/<mode>/<id>_####.png, a manifest with the scene's sound cues, and WORK/<id>/<mode>.log.

`status` counts each shot's frames in WORK against the film file and names frames that are cut off (a render
stopped while a file was being written leaves a PNG without its end; the restarted render would keep it).
--fix 1 deletes those files and the shot's finished marker, so the next run of the script renders them again
(only while no render is running: the frame being written at that moment also looks cut off).

`spec` writes the cut for tools/board.py from the same file: clip folders, captions, narrator lines (recorded
files in audio/vo/<line>.mp3, else the text as a subtitle) and the sound cues - the hand-made ones plus, with
"auto", one for every machine-gun burst, shell, rifle shot and fire the scene logged (blender/lib/fx.py CUES),
with level, distance and side worked out from where it is in relation to the camera.
"""
import glob, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
MODES = {
    'stills': dict(extra='--rough 1 --res {res}', res='640x360', step=1, quality='preview'),
    'rough': dict(extra='--rough 1 --res {res} --anim 1 --resume 1 --step {step}', res='384x216', step=2, quality='preview'),
    'preview': dict(extra='--res {res} --samples 16 --anim 1 --resume 1 --step {step}', res='640x360', step=2,
                    quality='preview'),
    'final': dict(extra='--quality final --resume 1 --step {step}', res=None, step=1, quality='final'),
}


def args_of(a):
    kw = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith('--')}
    return kw


def load(path, only=None):
    film = json.load(open(path))
    shots = film['shots']
    if only:
        only = set(only.split(','))
        shots = [s for s in shots if s['id'] in only or str(s.get('scene')) in only]
    return film, shots


def script_range(script):
    """The shot script's own frame range (defaults=dict(shot_frames='1-120'))."""
    import re
    src = open(os.path.join(HERE, '..', 'blender', 'shots', script + '.py')).read()
    m = re.search(r"shot_frames='(\d+)-(\d+)'", src)
    return (int(m.group(1)), int(m.group(2))) if m else (1, 120)


def rng(s):
    if s.get('card') or s.get('map'):
        return 1, int(round(float(s.get('seconds', 5)) * 24))
    if s.get('range'):
        return int(s['range'][0]), int(s['range'][1])
    if 'shot_frames' in s.get('args', {}):
        a, b = str(s['args']['shot_frames']).split('-')
        return int(a), int(b)
    return script_range(s['script'])


def vos(s):
    """[(line, second), ...]: "vo": "n03a" with "vo_at", or "vo": [["n06a", 1.0], ["n06b", 11.5]]."""
    v = s.get('vo')
    if not v:
        return []
    return [(k, float(t)) for k, t in v] if isinstance(v, list) else [(v, float(s.get('vo_at', 0.2)))]


def cmd_list(film, shots):
    tot = 0.0
    for s in shots:
        a, b = rng(s)
        d = (b - a + 1) / 24.0
        tot += d
        print(f"{s['id']:<8} sc {s.get('scene', '-'):>2}  {d:4.1f}s  {s.get('script', 'card' if s.get('card') else 'map'):<22} {s.get('name', '')[:46]:<46} "
              f"{'vo ' + ' '.join(k for k, _ in vos(s)) if s.get('vo') else ''}")
    print(f'{len(shots)} shots, {int(tot // 60)}:{tot % 60:04.1f}')
    # the narrator must never talk over himself: recorded lines on the film's clock, with their real lengths
    import subprocess
    vo_dir = os.path.join(HERE, '..', 'audio', 'vo')
    t, last, talk = 0.0, None, 0.0
    for s in shots:
        a, b = rng(s)
        for key, at in vos(s):
            f = os.path.join(vo_dir, key + '.mp3')
            if not os.path.exists(f):
                continue
            try:
                d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f],
                                         capture_output=True, text=True).stdout.strip())
            except Exception:                               # noqa - no ffprobe: no check
                return
            talk += d
            if last and t + at < last[1] + 0.3:
                print(f"  ! {key} on {s['id']} starts {t + at:.1f}s, {last[0]} ends {last[1]:.1f}s")
            last = (key, t + at + d)
        t += (b - a + 1) / 24.0
    if talk:
        print(f'narrator speaks {talk:.0f}s of {tot:.0f}s' + (f'; the last line runs {last[1] - tot:.1f}s past the end' if last[1] > tot else ''))


def cmd_sh(film, shots, kw):
    mode = kw.get('mode', 'stills')
    M = MODES[mode]
    work = kw['work'].rstrip('/')
    blender = kw.get('blender', '/Applications/Blender.app/Contents/MacOS/Blender')
    cache = kw.get('cache', os.environ.get('OMAHA_CACHE', os.path.expanduser('~/.cache/omaha-film')))
    res = kw.get('res', M['res'])
    step = int(kw.get('step', M['step']))
    out = ['#!/bin/bash', f'# {film.get("title", "film")}: {mode}, {len(shots)} shots.  Safe to stop and start again.',
           f'export OMAHA_CACHE={cache}', f'cd {os.path.abspath(os.path.join(HERE, "..", ".."))}']
    if kw.get('shard'):                                  # --shard K/N: every N-th shot, to run N scripts side by side
        k, n = (int(v) for v in kw['shard'].split('/'))
        shots = shots[k - 1::n]
    for s in shots:
        a, b = rng(s)
        d = f'{work}/{s["id"]}'
        if s.get('card'):
            continue
        if s.get('map'):                                 # a map: drawn by tools/maps.py, the same for every mode
            mres = '1920x1080' if mode == 'final' else '960x540'
            out.append(f'mkdir -p {d}/{mode}; [ -f {d}/{mode}.done ] || {{ python3 omaha-beach/tools/maps.py --map '
                       f'{s["map"]} --out {d}/{mode} --prefix {s["id"]} --seconds {s.get("seconds", 20)} --res {mres} '
                       + ('--still 1 ' if mode == 'stills' else '') + f'> {d}/{mode}.log 2>&1 && touch {d}/{mode}.done; }}')
            continue
        ar = ' '.join(f'--{k} {v}' if not str(v).startswith('-') else f'--{k}={v}' for k, v in s.get('args', {}).items())
        extra = M['extra'].format(res=res, step=step)
        if mode == 'stills':
            extra += f' --stills {s.get("still", (a + b) // 2)}'
        elif kw.get('probe'):                            # --probe 1: only the shot's middle frame, to test a mode
            extra += f' --range {(a + b) // 2}-{min(b, (a + b) // 2 + int(kw["probe"]) - 1)}'
        else:
            extra += f' --range {a}-{b}'
        if mode != 'final' and kw.get('device'):
            extra += f' --device {kw["device"]}'
        if mode == 'final' and kw.get('res'):            # final is 3840x2160 at 1024 samples unless told otherwise
            extra += f' --res {kw["res"]}'
        if kw.get('samples'):
            extra += f' --samples {kw["samples"]}'
        if kw.get('profile'):                            # --profile 1: no frames; each shot's log gets PROFILE lines
            extra += ' --profile 1'                      # (where a frame's time goes besides sampling, shot.py)
            for k in ('profile_samples', 'profile_devices', 'profile_mats', 'profile_frame'):
                if kw.get(k):
                    extra += f' --{k} {kw[k]}'
        if mode == 'final' and kw.get('depth'):          # --depth 8: 8-bit frames (16-bit 1080p frames are ~9 MB each)
            extra += f' --depth {kw["depth"]}'
        for k in ('bounces', 'vbounces', 'vstep', 'adaptive'):       # light-transport overrides (see shot.py)
            if kw.get(k):
                extra += f' --{k} {kw[k]}'
        out.append(f'mkdir -p {d}/{mode}; [ -f {d}/{mode}.done ] || {{ T=$SECONDS; {blender} -b -P omaha-beach/blender/shots/'
                   f'{s["script"]}.py -- --out {d}/{mode} --prefix {s["id"]} {ar} {extra} > {d}/{mode}.log 2>&1 '
                   f'&& touch {d}/{mode}.done; echo "{s["id"]} $(tail -c 300 {d}/{mode}.log | grep -c manifest) '
                   f'$((SECONDS - T))s"; }}')
    out.append('echo FILM-SH-END')
    print('\n'.join(out))


# ------------------------------------------------------------------------------------------------ sound from the scene
def _d(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def _pan(cam, pos):
    f = cam['dir']
    r = (f[1], -f[0])                                   # the camera's right on the ground
    v = (pos[0] - cam['loc'][0], pos[1] - cam['loc'][1])
    n = math.hypot(*v) or 1.0
    return round(max(-0.6, min(0.6, 0.7 * (v[0] * r[0] + v[1] * r[1]) / n)), 2)


KNOWN = ('ramp', 'incoming', 'mortar', 'naval_gun', 'engine')       # see soundmix.py


def auto_cues(man, a, b):
    """soundmix cues [[frame, name, {..}], ...] for scene frames a..b from a shot manifest."""
    cam = man.get('camera') or dict(loc=[0, 0, 0], dir=[0, 1, 0])
    L = cam['loc']
    out, mg, m1 = [], [], []
    for c in man.get('cues', []):
        k, f = c['kind'], c['frame']
        pos = c.get('pos', L)
        if k in ('mg42', 'mg34'):
            if c.get('f1', f) >= a and f <= b:
                mg.append((max(f, a), min(c.get('f1', f + 12), b), pos, c.get('target', pos)))
        elif k == 'shot':
            fr = [x for x in c.get('frames', [f]) if a <= x <= b]
            if c.get('weapon') in ('mg42', 'mg34'):
                if fr:
                    mg.append((fr[0], fr[-1] + 2, pos, pos))
            else:
                m1 += [(x, pos) for x in fr]
        elif k == 'shell' and a - 2 <= f <= b:
            d = _d(L, pos)
            far = round(max(0.0, min(0.7, (d - 40.0) / 140.0)), 2)
            g = round(-11.0 * math.log10(max(d, 25.0) / 25.0) - 6.0 * far, 1)
            kwd = dict(gain=max(g, -16.0), pan=_pan(cam, pos))
            if far > 0:
                kwd['far'] = far
            out.append([f, 'shell', kwd])
        elif k == 'fire' and c.get('f1', b) >= a and f <= b:
            d = _d(L, pos)
            out.append([max(f, a), 'fire', dict(len=round((min(c.get('f1', b), b) - max(f, a)) / 24.0 + 0.3, 2),
                                                gain=round(-5.0 - 8.0 * math.log10(max(d, 15.0) / 15.0), 1))])
        elif k in KNOWN and a - 12 <= f <= b:               # sounds a script asked for by name
            kwd = dict(gain=c.get('gain', -9 if k == 'engine' else 0))
            if c.get('f1'):
                kwd['len'] = round((min(c['f1'], b) - max(f, a)) / 24.0, 2)
            out.append([max(f, a) if c.get('f1') else f, k, kwd])
    # machine-gun bursts: fire that overlaps or follows within 3 frames is one burst
    mg.sort(key=lambda m: m[0])
    bursts = []
    for f0, f1, gun, tgt in mg:
        if bursts and f0 <= bursts[-1][1] + 3:
            bursts[-1][1] = max(bursts[-1][1], f1)
        else:
            bursts.append([f0, f1, gun, tgt])
    for f0, f1, gun, tgt in bursts:
        dg = _d(L, gun)
        far = round(max(0.0, min(0.6, (dg - 25.0) / 500.0)), 2)
        kwd = dict(len=round(max(0.3, min(1.5, (f1 - f0) / 24.0)), 2), gain=round(1.0 - 12.0 * far, 1),
                   pan=_pan(cam, gun if dg < 40 else tgt))
        if far > 0.05:
            kwd.update(far=far, echo=0.24)
        out.append([round(f0), 'mg42', kwd])
    # rifle shots: not closer together than 3 frames, level by distance
    last = -99
    for f, pos in sorted(m1, key=lambda m: m[0]):
        if f - last < 3:
            continue
        last = f
        d = _d(L, pos)
        out.append([round(f), 'm1', dict(gain=-3 if d < 8 else (-5 if d < 20 else -7), pan=_pan(cam, pos))])
    return sorted(out, key=lambda c: c[0])


def cmd_spec(film, shots, kw):
    mode = kw.get('mode', 'rough')
    work = kw['work'].rstrip('/')
    step = int(kw.get('step', MODES[mode]['step']))
    vo_dir = os.path.abspath(os.path.join(HERE, '..', 'audio', 'vo'))
    spec = []
    for s in shots:
        a, b = rng(s)
        d = f'{work}/{s["id"]}/{mode}'
        if s.get('card'):
            e = dict(name=f'{s["id"]} {s.get("name", "")}', title=s['card'], seconds=s.get('seconds', 5))
        else:
            frames = sorted(glob.glob(f'{d}/{s["id"]}_[0-9]*.png'))
            if not frames:
                print(f'film: no frames for {s["id"]} in {d}', file=sys.stderr)
                continue
            e = dict(name=f'{s["id"]} {s.get("name", "")}', clip=d, still=frames[len(frames) // 2], card=False,
                     step=1 if s.get('map') else step)
            if s.get('map'):
                e['raw'] = True
        if s.get('caption'):
            e['caption'] = s['caption']
        e['battle'] = float(s.get('battle', 0.2))        # the bed: how loud the distant battle is under the surf
        if 'bed_db' in s:
            e['bed_db'] = s['bed_db']
        cues = [list(c) for c in s.get('cues', [])]
        mp = f'{d}/{s["id"]}_manifest.json'
        if s.get('auto', True) and os.path.exists(mp):
            cues += auto_cues(json.load(open(mp)), a, b)
        if cues:
            e['audio'] = cues
        for key, at in vos(s):
            f = os.path.join(vo_dir, key + '.mp3')
            if os.path.exists(f):
                e.setdefault('vos', []).append([f, at])
            else:
                e['sub'] = (e.get('sub', '') + ' ' + film.get('narration', {}).get(key, '')).strip()
        spec.append(e)
    json.dump(spec, sys.stdout, indent=0)


def cmd_status(film, shots, kw):
    mode = kw.get('mode', 'final')
    work = os.path.expanduser(kw['work'].rstrip('/'))
    step = int(kw.get('step', MODES[mode]['step']))
    have = want = 0
    for s in shots:
        if not s.get('script'):
            continue
        a, b = rng(s)
        n = len(range(a, b + 1, step))
        d = f'{work}/{s["id"]}/{mode}'
        fr = sorted(glob.glob(f'{d}/{s["id"]}_[0-9]*.png'))
        bad = []
        for f in fr:
            with open(f, 'rb') as fh:
                fh.seek(max(0, os.path.getsize(f) - 12))
                if fh.read()[4:8] != b'IEND':
                    bad.append(f)
        if bad and kw.get('fix'):
            for f in bad:
                os.remove(f)
            if os.path.exists(d + '.done'):
                os.remove(d + '.done')
        done = os.path.exists(d + '.done')
        have += len(fr) - len(bad)
        want += n
        note = ('  cut off: ' + ' '.join(os.path.basename(f) for f in bad) + (' (deleted)' if kw.get('fix') else '')) if bad else ''
        print(f'{s["id"]:6s} {len(fr) - len(bad):4d}/{n:<4d} {"done" if done and len(fr) - len(bad) >= n else "MISSING FRAMES" if done else "":14s}{note}')
    print(f'{have}/{want} frames, {100.0 * have / max(1, want):.1f} %')


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        raise SystemExit(__doc__)
    kw = args_of(a[2:])
    film, shots = load(a[1], kw.get('only'))
    {'list': lambda: cmd_list(film, shots), 'sh': lambda: cmd_sh(film, shots, kw),
     'spec': lambda: cmd_spec(film, shots, kw), 'status': lambda: cmd_status(film, shots, kw)}[a[0]]()


if __name__ == '__main__':
    main()
