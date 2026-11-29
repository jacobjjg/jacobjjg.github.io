#!/usr/bin/env python3
"""lit-sheet - contact sheet of review renders (lighting round).

  python3 tools/lit-sheet.py OUT.jpg COLS WIDTH img1.png img2.png ...      (labels = file names)
  python3 tools/lit-sheet.py OUT.jpg COLS WIDTH --pairs a1.png b1.png a2.png b2.png ...   (before / after side by side)

Also prints, per image, the mean and the 2 / 50 / 98 percentile of display luminance (0..255) so frames can be compared by number.
"""
import sys
from PIL import Image, ImageDraw, ImageStat

def stats(im):
    g = im.convert('L')
    h = g.histogram()
    n = sum(h)
    def pct(p):
        acc = 0
        for i, c in enumerate(h):
            acc += c
            if acc >= p * n:
                return i
        return 255
    return round(ImageStat.Stat(g).mean[0]), pct(0.02), pct(0.5), pct(0.98)

def main():
    out, cols, width = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    files = [f for f in sys.argv[4:] if f != '--pairs']
    tiles = []
    for f in files:
        try:
            im = Image.open(f).convert('RGB')
        except Exception as e:  # missing render
            im = Image.new('RGB', (960, 540), (60, 0, 0))
        s = stats(im)
        print(f'{f.split("/")[-1]:42s} mean {s[0]:3d}  p2 {s[1]:3d}  p50 {s[2]:3d}  p98 {s[3]:3d}')
        h = round(im.height * width / im.width)
        im = im.resize((width, h), Image.LANCZOS)
        d = ImageDraw.Draw(im)
        label = f.split('/')[-1].rsplit('.', 1)[0] + f'  m{s[0]} p50 {s[2]}'
        d.rectangle([0, 0, 8 + 6 * len(label), 13], fill=(0, 0, 0))
        d.text((3, 1), label, fill=(255, 230, 120))
        tiles.append(im)
    rows = (len(tiles) + cols - 1) // cols
    th = max(t.height for t in tiles)
    sheet = Image.new('RGB', (cols * width, rows * th), (20, 20, 20))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % cols) * width, (i // cols) * th))
    sheet.save(out, quality=88)

if __name__ == '__main__':
    main()
