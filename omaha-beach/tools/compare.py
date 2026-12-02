#!/usr/bin/env python3
"""compare.py - the review picture of a reference-matched shot: reference | our frame graded | our frame as rendered,
with the tone and colour statistics of each printed underneath.

  python3 omaha-beach/tools/compare.py REF.jpg RENDER.png OUT.png [--look beach] [grade overrides: --grain 0.04 ...]
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade as G


def main():
    A = sys.argv[1:]
    kw, pos, i = {}, [], 0
    while i < len(A):
        if A[i].startswith('--'):
            kw[A[i][2:]] = A[i + 1]
            i += 2
        else:
            pos.append(A[i])
            i += 1
    ref, ren, out = pos[:3]
    look = kw.pop('look', 'beach')
    over = {k: (tuple(float(x) for x in v.split(',')) if ',' in v else float(v)) for k, v in kw.items()}
    r = G.load(ren)
    g = G.grade(r, look, 1, **over)
    W = 960
    tiles = []
    for name, a in (('reference', G.load(ref)), ('ours, graded', g), ('ours, as rendered', r)):
        im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
        h = int(round(im.height * W / im.width))
        im = im.resize((W, h), Image.LANCZOS)
        st = G.stats(a)
        tiles.append((name, im, st))
    H = max(t[1].height for t in tiles) + 34
    sheet = Image.new('RGB', (W * 3, H), (16, 16, 16))
    d = ImageDraw.Draw(sheet)
    for k, (name, im, st) in enumerate(tiles):
        sheet.paste(im, (k * W, 0))
        d.text((k * W + 8, H - 26), f'{name}   lum p10/50/90 {st["p"][1]:.2f}/{st["p"][2]:.2f}/{st["p"][3]:.2f}   '
               f'sat {st["sat"]:.2f}   rgb {st["rgb"]}', fill=(230, 230, 230))
        print(name, st)
    sheet.save(out)


if __name__ == '__main__':
    main()
