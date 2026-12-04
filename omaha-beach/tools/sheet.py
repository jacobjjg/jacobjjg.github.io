#!/usr/bin/env python3
"""sheet.py - a contact sheet: many frames on one picture, each with its name, to review a pass at a glance.

  python3 omaha-beach/tools/sheet.py OUT.jpg [--cols 4] [--width 640] FILE [FILE ...]
  python3 omaha-beach/tools/sheet.py OUT.jpg --work WORK --mode final [--cols 4] [--width 640]
        the first frame found in WORK/<shot>/<mode>/ for every shot folder in WORK, in name order

Each cell is --width pixels wide (the frame scaled to fit) with the file's name (without the frame number's folder)
in the corner.  Needs Pillow.
"""
import glob, os, sys
from PIL import Image, ImageDraw


def main():
    a = sys.argv[1:]
    if not a:
        raise SystemExit(__doc__)
    out, a = a[0], a[1:]
    kw, files = {}, []
    i = 0
    while i < len(a):
        if a[i].startswith('--') and i + 1 < len(a):
            kw[a[i][2:]] = a[i + 1]
            i += 2
        else:
            files.append(a[i])
            i += 1
    if kw.get('work'):
        mode = kw.get('mode', 'final')
        for d in sorted(glob.glob(os.path.join(kw['work'], '*', mode))):
            fr = sorted(glob.glob(os.path.join(d, '*.png')))
            if fr:
                files.append(fr[0])
    if not files:
        raise SystemExit('no frames')
    cols = int(kw.get('cols', 4))
    w = int(kw.get('width', 640))
    ims = []
    for f in files:
        im = Image.open(f).convert('RGB')
        im = im.resize((w, max(1, round(im.height * w / im.width))), Image.LANCZOS)
        d = ImageDraw.Draw(im)
        label = os.path.splitext(os.path.basename(f))[0]
        d.rectangle([0, 0, 8 + 7 * len(label), 16], fill=(0, 0, 0))
        d.text((4, 2), label, fill=(255, 255, 255))
        ims.append(im)
    h = max(im.height for im in ims)
    rows = (len(ims) + cols - 1) // cols
    sh = Image.new('RGB', (w * cols, h * rows), (16, 16, 16))
    for k, im in enumerate(ims):
        sh.paste(im, ((k % cols) * w, (k // cols) * h))
    sh.save(out, quality=88)
    print(f'{out}: {len(ims)} frames, {sh.width}x{sh.height}')


if __name__ == '__main__':
    main()
