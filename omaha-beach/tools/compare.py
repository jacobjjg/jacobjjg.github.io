#!/usr/bin/env python3
"""compare.py - the review picture of a reference-matched shot: reference | our frame graded | our frame as rendered,
with the tone and colour statistics of each printed underneath.

  python3 omaha-beach/tools/compare.py REF.jpg RENDER.png OUT.png [--look beach] [grade overrides: --grain 0.04 ...]
      [--boxes "x0,y0,x1,y1;x0,y0,x1,y1"]      two boxes in OUR frame (fractions of width / height, origin top left):
                                               A = cloth (a man's jacket), B = the sand beside him.  Prints the mean
                                               luminance of each and the ratio A : B, graded and as rendered, and
                                               draws the boxes.  For the ground-level frames (LOOK.md R4) the
                                               references measure about 1 : 3.5; under 1 : 3 the men do not separate.
      [--ref_boxes "...;..."]                  the same two boxes in the reference frame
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
    boxes = {'ours': kw.pop('boxes', None), 'reference': kw.pop('ref_boxes', None)}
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
    def _boxes(spec, arr):
        out = []
        for b in spec.split(';'):
            x0, y0, x1, y1 = (float(v) for v in b.split(','))
            h_, w_ = arr.shape[:2]
            a_ = arr[int(y0 * h_):max(int(y1 * h_), int(y0 * h_) + 1), int(x0 * w_):max(int(x1 * w_), int(x0 * w_) + 1), :3]
            out.append(((x0, y0, x1, y1), float((a_ @ G.LUMA).mean())))
        return out
    for k, (name, im, st) in enumerate(tiles):
        sheet.paste(im, (k * W, 0))
        spec = boxes['reference'] if name == 'reference' else boxes['ours']
        if spec:
            src = {'reference': G.load(ref), 'ours, graded': g, 'ours, as rendered': r}[name]
            bb = _boxes(spec, np.clip(src, 0, 1))
            for j, ((x0, y0, x1, y1), lum) in enumerate(bb):
                d.rectangle([k * W + x0 * W, y0 * im.height, k * W + x1 * W, y1 * im.height],
                            outline=(255, 210, 0) if j == 0 else (0, 220, 255))
            if len(bb) == 2:
                msg = f'{name}: A (cloth) {bb[0][1]:.2f}  B (sand) {bb[1][1]:.2f}  ratio 1 : {bb[1][1] / max(bb[0][1], 1e-4):.1f}'
                print(msg)
                d.text((k * W + 8, H - 12), msg, fill=(255, 210, 0))
        d.text((k * W + 8, H - 26), f'{name}   lum p10/50/90 {st["p"][1]:.2f}/{st["p"][2]:.2f}/{st["p"][3]:.2f}   '
               f'sat {st["sat"]:.2f}   rgb {st["rgb"]}', fill=(230, 230, 230))
        print(name, st)
    sheet.save(out)


if __name__ == '__main__':
    main()
