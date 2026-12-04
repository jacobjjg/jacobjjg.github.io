#!/usr/bin/env python3
"""framediff.py - did a change alter the picture?  The same frames of two work folders, side by side.

  python3 omaha-beach/tools/framediff.py WORK_A WORK_B OUT.jpg [--mode final] [--only id,id] [--width 480]

For every shot folder that has a frame of the same name in WORK_A/<shot>/<mode>/ and WORK_B/<shot>/<mode>/ (the first
one found), prints the mean difference (0-255), the share of pixels that differ by more than 8 and by more than 24,
and the largest difference, and writes OUT.jpg: one row per shot, A | B | difference x 8.  Two renders of the same
scene differ by noise only: a mean under ~1 and almost nothing over 24.  Needs Pillow and numpy.
"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageDraw


def main():
    a = sys.argv[1:]
    kw, pos, i = {}, [], 0
    while i < len(a):
        if a[i].startswith('--') and i + 1 < len(a):
            kw[a[i][2:]] = a[i + 1]
            i += 2
        else:
            pos.append(a[i])
            i += 1
    if len(pos) < 3:
        raise SystemExit(__doc__)
    wa, wb, out = (os.path.expanduser(p).rstrip('/') for p in pos[:3])
    mode = kw.get('mode', 'final')
    only = set(kw['only'].split(',')) if kw.get('only') else None
    w = int(kw.get('width', 480))
    rows = []
    for d in sorted(glob.glob(f'{wa}/*/{mode}')):
        sid = os.path.basename(os.path.dirname(d))
        if only and sid not in only:
            continue
        for fa in sorted(glob.glob(f'{d}/*.png')):
            fb = f'{wb}/{sid}/{mode}/{os.path.basename(fa)}'
            if os.path.exists(fb):
                break
        else:
            continue
        A = np.asarray(Image.open(fa).convert('RGB')).astype(np.float32)
        B = np.asarray(Image.open(fb).convert('RGB')).astype(np.float32)
        if A.shape != B.shape:
            print(f'{sid:6s} sizes differ {A.shape} {B.shape}')
            continue
        D = np.abs(A - B).max(2)
        print(f'{sid:6s} {os.path.basename(fa):16s} mean {D.mean():5.2f}  >8: {100 * (D > 8).mean():5.2f} %  '
              f'>24: {100 * (D > 24).mean():5.2f} %  max {D.max():3.0f}  brightness {A.mean():5.1f} -> {B.mean():5.1f}')
        h = round(w * A.shape[0] / A.shape[1])
        row = Image.new('RGB', (w * 3, h))
        for k, arr in enumerate((A, B, np.repeat(np.clip(D * 8, 0, 255)[..., None], 3, 2))):
            row.paste(Image.fromarray(arr.astype(np.uint8)).resize((w, h), Image.LANCZOS), (k * w, 0))
        ImageDraw.Draw(row).text((4, 2), sid, fill=(255, 255, 255))
        rows.append(row)
    if not rows:
        raise SystemExit('no frame found in both folders')
    sheet = Image.new('RGB', (w * 3, sum(r.height for r in rows)))
    y = 0
    for r in rows:
        sheet.paste(r, (0, y))
        y += r.height
    sheet.save(out, quality=86)
    print(f'{out}: {len(rows)} shots, A | B | difference x 8')


if __name__ == '__main__':
    main()
