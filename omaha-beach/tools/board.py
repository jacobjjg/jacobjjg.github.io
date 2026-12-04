#!/usr/bin/env python3
"""board.py - the review board and the rough mock film of the reference-matched shots.

  python3 omaha-beach/tools/board.py SPEC.json OUT_DIR [--fps 8] [--look beach] [--audio_only 1] [--amb -11]
                                                         [--size 1920x1080] [--crf 18]
      --audio_only 1: keep OUT_DIR/mock_silent.mp4 (the picture of the last build) and only lay a new sound
      track on it (seconds instead of minutes); --amb: level of the bed in dB

SPEC.json is a list of shots, in film order:
  [{"name": "r01 MG 42 view", "ref": "/cache/refs/spr/spr014.jpg", "still": "/scratch/r01/stills/r01_0031.png",
    "clip": "/scratch/r01/clip_raw", "note": "one line shown under the tile"}, ...]
  still = one frame as rendered (neutral); clip = a folder of frames as rendered (any step, in name order).
  Optional per shot: "step" (the clip was rendered every step-th frame: each is held for step frames of the 24 fps
  film; default 24 / --fps), "caption": ["DOG GREEN  06:40", "Company A, 116th Infantry"] (place, time and unit,
  top left, over the first 2.8 s of the clip), "sub": "the narrator's line" (shown as a subtitle under the whole
  clip until it is recorded), "vo": ["line.mp3", 0.3] (the recorded line and the second of the clip it starts
  at: the subtitle goes, the effects duck under it), "card": false (no title card before the clip),
  "audio": [[frame, "mg42", {"len": 0.9, "gain": -3, "far": 0.5, "pan": -0.3}], ...] (sounds at SCENE frames of
  the shot - see soundmix.py for the names; the clip must be held at its render step so that it runs in real
  time; a frame before the clip's first one starts under the title card).  With any audio in the spec a bed of
  distant battle is laid under the whole film and mock.mp4 gets a sound track.

A text card instead of a clip: {"name": "t00 Title", "title": ["OMAHA BEACH", "6 June 1944"], "seconds": 5} (white
on black, faded in and out; "vo", "sub" and "audio" as for a clip, audio frames counted from 1).  "raw": true on a
clip: frames that are finished pictures (the maps of tools/maps.py) and are not graded.

Writes OUT_DIR/board.png (one row per shot: reference | our frame graded), OUT_DIR/<shot>_graded.png and
OUT_DIR/mock.mp4 (the clips graded and joined, each behind a one-second title card; needs ffmpeg).
The reference frames are only read, never copied: board.png contains them, so it stays out of the repository too.
"""
import json, os, shutil, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade as G
import soundmix

W, H = 960, 540
K = 1.0                                # --size 1920x1080: the cut's frame; text and rules scale with its width


def px(v):
    return int(round(v * K))


def font(size):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/System/Library/Fonts/Helvetica.ttc',
              '/Library/Fonts/Arial.ttf'):
        if os.path.exists(p):
            return ImageFont.truetype(p, px(size))
    try:
        return ImageFont.load_default(px(size))
    except TypeError:
        return ImageFont.load_default()


def fit(img, w=None, h=None):
    """Centre-crop to 16:9 and scale."""
    w, h = w or W, h or H
    iw, ih = img.size
    if iw * h > ih * w:
        cw = int(round(ih * w / h)); img = img.crop(((iw - cw) // 2, 0, (iw - cw) // 2 + cw, ih))
    else:
        ch = int(round(iw * h / w)); img = img.crop((0, (ih - ch) // 2, iw, (ih - ch) // 2 + ch))
    return img.resize((w, h), Image.LANCZOS)


def lower_third(img, lines, alpha):
    """Documentary caption, top left: a rule, the place and time, the unit under it."""
    if not lines or alpha <= 0:
        return img
    ov = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    a = int(255 * alpha)
    x, y = px(44), px(44)
    d.rectangle((x, y, x + px(3), y + px(62)), fill=(235, 235, 235, a))
    for dx, dy in ((px(2), px(2)),):
        d.text((x + px(16) + dx, y - px(4) + dy), lines[0], fill=(0, 0, 0, int(a * 0.7)), font=font(30))
        if len(lines) > 1:
            d.text((x + px(16) + dx, y + px(36) + dy), lines[1], fill=(0, 0, 0, int(a * 0.7)), font=font(20))
    d.text((x + px(16), y - px(4)), lines[0], fill=(245, 245, 245, a), font=font(30))
    if len(lines) > 1:
        d.text((x + px(16), y + px(36)), lines[1], fill=(215, 215, 215, a), font=font(20))
    return Image.alpha_composite(img.convert('RGBA'), ov).convert('RGB')


def subtitle(img, text):
    """The narrator's line, centred along the bottom (wrapped to two lines)."""
    if not text:
        return img
    d = ImageDraw.Draw(img)
    f = font(24)
    words, lines, cur = text.split(), [], ''
    for w in words:
        if d.textlength((cur + ' ' + w).strip(), font=f) > W - px(160) and cur:
            lines.append(cur); cur = w
        else:
            cur = (cur + ' ' + w).strip()
    lines.append(cur)
    y = H - px(34) - px(30) * len(lines)
    for ln in lines:
        x = (W - d.textlength(ln, font=f)) / 2
        for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2), (2, 2)):
            d.text((x + px(dx), y + px(dy)), ln, fill=(0, 0, 0), font=f)
        d.text((x, y), ln, fill=(245, 245, 235), font=f)
        y += px(30)
    return img


def title_card(lines, alpha, sub=None):
    """White on black: the first line large, the rest small under it; a line starting with '-' is set smaller."""
    im = Image.new('RGB', (W, H), (0, 0, 0))
    d = ImageDraw.Draw(im)
    sizes = [54 if i == 0 and len(lines[0]) < 28 else 26 for i in range(len(lines))]
    if len(lines) > 3:
        sizes = [26] * len(lines)
    total = sum(px(z * 1.55) for z in sizes)
    y = (H - total) // 2
    for ln, z in zip(lines, sizes):
        f = font(z)
        w = d.textlength(ln, font=f)
        c = int((235 if z > 30 else 200) * alpha)
        d.text(((W - w) / 2, y), ln, fill=(c, c, int(c * 0.94)), font=f)
        y += px(z * 1.55)
    return subtitle(im, sub) if sub else im


def to_img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def main():
    a = sys.argv[1:]
    kw = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith('--')}
    pos = [v for i, v in enumerate(a) if not v.startswith('--') and (i == 0 or not a[i - 1].startswith('--'))]
    spec, out = json.load(open(pos[0])), pos[1]
    fps, look = int(kw.get('fps', 8)), kw.get('look', 'beach')
    if kw.get('size'):                                                # the cut's frame, e.g. 1920x1080 for the final
        global W, H, K
        W, H = (int(v) for v in kw['size'].lower().split('x'))
        K = W / 960.0
    os.makedirs(out, exist_ok=True)
    AO = int(kw.get('audio_only', 0)) and os.path.exists(os.path.join(out, 'mock_silent.mp4'))
    rows = []
    for k, s in enumerate([] if AO else spec):
        if s.get('title') or not s.get('still'):
            continue
        slug = s['name'].split()[0]
        g = G.load(s['still']) if s.get('raw') else G.grade(G.load(s['still']), look, k + 1)
        G.save(g, os.path.join(out, f'{slug}_graded.png'))
        row = Image.new('RGB', (W * 2 + 12, H + 40), (14, 14, 14))
        if s.get('ref'):
            row.paste(fit(Image.open(s['ref']).convert('RGB')), (0, 0))
        row.paste(fit(to_img(g)), (W + 12, 0))
        d = ImageDraw.Draw(row)
        d.text((8, H + 8), 'reference' if s.get('ref') else '(no reference frame: a new shot)', fill=(170, 170, 170),
               font=font(20))
        d.text((W + 20, H + 8), s['name'] + ('   -   ' + s['note'] if s.get('note') else ''), fill=(230, 230, 230),
               font=font(20))
        rows.append(row)
    if rows:
        board = Image.new('RGB', (W * 2 + 12, sum(r.height for r in rows)), (14, 14, 14))
        y = 0
        for r in rows:
            board.paste(r, (0, y)); y += r.height
        board.save(os.path.join(out, 'board.png'))
        print('board', os.path.join(out, 'board.png'))
    # the mock film
    # frames go straight into the encoder (no frame files: at 1920x1080 the whole film would be ~25 GB of them)
    silent = os.path.join(out, 'mock_silent.mp4')
    enc = None
    if not AO:
        shutil.rmtree(os.path.join(out, 'mock_frames'), ignore_errors=True)      # left by older versions
        enc = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s',
                                f'{W}x{H}', '-framerate', '24', '-i', '-', '-vf', 'scale=out_color_matrix=bt709',
                                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', str(kw.get('crf', 18)),
                                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', silent],
                               stdin=subprocess.PIPE)

    def put(im):
        im = im if im.mode == 'RGB' else im.convert('RGB')
        enc.stdin.write((im if im.size == (W, H) else im.resize((W, H))).tobytes())
    n = 0
    cues = []
    beds = []                                                         # (first frame, piece) of pieces with their own bed
    for k, s in enumerate(spec):
        if 'battle' in s:
            beds.append((n, s))
        if s.get('title'):                                            # a text card: lines of white on black
            nf = int(round(float(s.get('seconds', 4)) * 24))
            for fr, nm, *ck in s.get('audio', []):
                cues.append((n / 24.0 + (fr - 1) / 24.0, nm, ck[0] if ck else {}))
            for vf, vt in ([s['vo']] if s.get('vo') else []) + s.get('vos', []):
                cues.append((n / 24.0 + float(vt), 'vo', dict(file=vf)))
            for j in range(nf):
                if not AO:
                    a = min(1.0, j / 14.0, (nf - 1 - j) / 14.0)
                    put(title_card(s['title'], max(0.0, a), None if (s.get('vo') or s.get('vos')) else s.get('sub')))
                n += 1
            continue
        if not s.get('clip') or not os.path.isdir(s['clip']):
            continue
        step = int(s.get('step', max(1, round(24 / fps))))
        if s.get('card', True):
            card = Image.new('RGB', (W, H), (0, 0, 0))
            ImageDraw.Draw(card).text((px(48), H - px(90)), s['name'], fill=(210, 210, 210), font=font(30))
            for _ in range(24):
                if not AO:
                    put(card)
                n += 1
        t_clip = 0
        names = sorted(x for x in os.listdir(s['clip']) if x.endswith('.png'))
        first = int(''.join(c for c in names[0].rsplit('_', 1)[-1] if c.isdigit()))
        for fr, nm, *ck in s.get('audio', []):
            cues.append((n / 24.0 + (fr - first) / 24.0, nm, ck[0] if ck else {}))
        for vf, vt in ([s['vo']] if s.get('vo') else []) + s.get('vos', []):    # the narrator's recorded lines
            cues.append((n / 24.0 + float(vt), 'vo', dict(file=vf)))
        if AO:                                                        # the picture is kept: only count its frames
            n += len(names) * step
            continue
        for j, f in enumerate(names):
            g = G.load(os.path.join(s['clip'], f))
            if not s.get('raw'):                                      # (maps and other finished pictures: as they are)
                g = G.grade(g, look, 100 * k + j)
            im = fit(to_img(g))
            for _ in range(step):
                sec = t_clip / 24.0                                   # caption: in over 0.3 s, held, out by 2.8 s
                a = min(1.0, sec / 0.3, max(0.0, (2.8 - sec) / 0.4))
                put(subtitle(lower_third(im, s.get('caption'), a), None if (s.get('vo') or s.get('vos')) else s.get('sub')))
                n += 1; t_clip += 1
    if n:
        mp4 = os.path.join(out, 'mock.mp4')
        if enc is not None:
            enc.stdin.close()
            if enc.wait():
                raise SystemExit('board: the video encoder failed')
            if not cues:
                os.replace(silent, mp4)
        if cues:
            amb = float(kw.get('amb', -11.0))
            if beds:                                                  # a bed a piece: how much battle is under the surf
                for i, (n0, s) in enumerate(beds):
                    n1 = beds[i + 1][0] if i + 1 < len(beds) else n
                    t0 = max(0.0, n0 / 24.0 - 0.4)
                    cues.append((t0, 'amb', dict(len=n1 / 24.0 + 0.4 - t0, gain=amb + float(s.get('bed_db', 0.0)),
                                                 battle=float(s['battle']))))
            else:
                cues.append((0.0, 'amb', dict(len=n / 24.0, gain=amb)))
            wav = soundmix.mix(cues, n / 24.0, os.path.join(out, 'mock.wav'))
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', silent, '-i', wav, '-c:v', 'copy', '-c:a', 'aac',
                            '-b:a', '256k', '-shortest', mp4], check=True)
        print('mock', mp4, f'{n / 24:.1f} s', f'{len(cues)} sounds' if cues else 'silent')
    elif enc is not None:
        enc.stdin.close(); enc.wait()


if __name__ == '__main__':
    main()
