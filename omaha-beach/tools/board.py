#!/usr/bin/env python3
"""board.py - the review board and the rough mock film of the reference-matched shots.

  python3 omaha-beach/tools/board.py SPEC.json OUT_DIR [--fps 8] [--look beach]

SPEC.json is a list of shots, in film order:
  [{"name": "r01 MG 42 view", "ref": "/cache/refs/spr/spr014.jpg", "still": "/scratch/r01/stills/r01_0031.png",
    "clip": "/scratch/r01/clip_raw", "note": "one line shown under the tile"}, ...]
  still = one frame as rendered (neutral); clip = a folder of frames as rendered (any step, in name order).

Writes OUT_DIR/board.png (one row per shot: reference | our frame graded), OUT_DIR/<shot>_graded.png and
OUT_DIR/mock.mp4 (the clips graded and joined, each behind a one-second title card; needs ffmpeg).
The reference frames are only read, never copied: board.png contains them, so it stays out of the repository too.
"""
import json, os, shutil, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade as G

W, H = 960, 540


def font(size):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/System/Library/Fonts/Helvetica.ttc',
              '/Library/Fonts/Arial.ttf'):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    try:
        return ImageFont.load_default(size)
    except TypeError:
        return ImageFont.load_default()


def fit(img, w=W, h=H):
    """Centre-crop to 16:9 and scale."""
    iw, ih = img.size
    if iw * h > ih * w:
        cw = int(round(ih * w / h)); img = img.crop(((iw - cw) // 2, 0, (iw - cw) // 2 + cw, ih))
    else:
        ch = int(round(iw * h / w)); img = img.crop((0, (ih - ch) // 2, iw, (ih - ch) // 2 + ch))
    return img.resize((w, h), Image.LANCZOS)


def to_img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def main():
    a = sys.argv[1:]
    kw = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith('--')}
    pos = [v for i, v in enumerate(a) if not v.startswith('--') and (i == 0 or not a[i - 1].startswith('--'))]
    spec, out = json.load(open(pos[0])), pos[1]
    fps, look = int(kw.get('fps', 8)), kw.get('look', 'beach')
    os.makedirs(out, exist_ok=True)
    rows = []
    for k, s in enumerate(spec):
        slug = s['name'].split()[0]
        g = G.grade(G.load(s['still']), look, k + 1)
        G.save(g, os.path.join(out, f'{slug}_graded.png'))
        row = Image.new('RGB', (W * 2 + 12, H + 40), (14, 14, 14))
        row.paste(fit(Image.open(s['ref']).convert('RGB')), (0, 0))
        row.paste(fit(to_img(g)), (W + 12, 0))
        d = ImageDraw.Draw(row)
        d.text((8, H + 8), 'reference', fill=(170, 170, 170), font=font(20))
        d.text((W + 20, H + 8), s['name'] + ('   -   ' + s['note'] if s.get('note') else ''), fill=(230, 230, 230),
               font=font(20))
        rows.append(row)
    board = Image.new('RGB', (W * 2 + 12, sum(r.height for r in rows)), (14, 14, 14))
    y = 0
    for r in rows:
        board.paste(r, (0, y)); y += r.height
    board.save(os.path.join(out, 'board.png'))
    print('board', os.path.join(out, 'board.png'))
    # the mock film
    tmp = os.path.join(out, 'mock_frames')
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    n = 0
    for k, s in enumerate(spec):
        if not s.get('clip') or not os.path.isdir(s['clip']):
            continue
        card = Image.new('RGB', (W, H), (0, 0, 0))
        ImageDraw.Draw(card).text((48, H - 90), s['name'], fill=(210, 210, 210), font=font(30))
        for _ in range(fps):
            card.save(os.path.join(tmp, f'f_{n:05d}.png')); n += 1
        for j, f in enumerate(sorted(x for x in os.listdir(s['clip']) if x.endswith('.png'))):
            g = G.grade(G.load(os.path.join(s['clip'], f)), look, 100 * k + j)
            fit(to_img(g)).save(os.path.join(tmp, f'f_{n:05d}.png')); n += 1
    if n:
        mp4 = os.path.join(out, 'mock.mp4')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', os.path.join(tmp, 'f_%05d.png'),
                        '-r', '24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', mp4], check=True)
        print('mock', mp4, f'{n / fps:.1f} s')


if __name__ == '__main__':
    main()
