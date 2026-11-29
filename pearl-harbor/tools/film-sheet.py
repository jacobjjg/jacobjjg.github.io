#!/usr/bin/env python3
"""Contact sheets for the film editor: tile PNG frames into sheets with their names burnt in.
   python3 tools/film-sheet.py OUT_PREFIX frame1.png frame2.png ... [--cols 4] [--rows 4] [--w 480]
Writes OUT_PREFIX_01.png, OUT_PREFIX_02.png ...  (needs Pillow)"""
import sys, os
from PIL import Image, ImageDraw

def main():
    a = sys.argv[1:]
    opt = {'cols': 4, 'rows': 4, 'w': 480}
    files = []
    i = 0
    while i < len(a):
        if a[i].startswith('--'): opt[a[i][2:]] = int(a[i + 1]); i += 2
        else: files.append(a[i]); i += 1
    prefix, files = files[0], files[1:]
    per = opt['cols'] * opt['rows']
    for s in range(0, len(files), per):
        chunk = files[s:s + per]
        tiles = []
        for f in chunk:
            try: im = Image.open(f).convert('RGB')
            except Exception: im = Image.new('RGB', (960, 540), (60, 0, 0))
            h = round(im.height * opt['w'] / im.width)
            im = im.resize((opt['w'], h), Image.LANCZOS)
            d = ImageDraw.Draw(im)
            label = os.path.splitext(os.path.basename(f))[0]
            d.rectangle([0, 0, 8 + 7 * len(label), 14], fill=(0, 0, 0))
            d.text((4, 2), label, fill=(255, 230, 120))
            tiles.append(im)
        th = tiles[0].height
        rows = (len(tiles) + opt['cols'] - 1) // opt['cols']
        sheet = Image.new('RGB', (opt['cols'] * opt['w'], rows * th), (0, 0, 0))
        for k, im in enumerate(tiles): sheet.paste(im, ((k % opt['cols']) * opt['w'], (k // opt['cols']) * th))
        out = f"{prefix}_{s // per + 1:02d}.png"
        sheet.save(out)
        print(out)

if __name__ == '__main__': main()
