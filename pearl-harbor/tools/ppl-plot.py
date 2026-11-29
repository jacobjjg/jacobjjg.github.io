#!/usr/bin/env python3
"""2D QA plot of the people system over the harbor satellite raster.
   node --import ./tools/node-three.mjs tools/people-check.mjs --quiet --dump /tmp/ppl_dump.json
   python3 tools/ppl-plot.py /tmp/ppl_dump.json out.png  x0 x1 z0 z1  [pixels per metre]
   white = ship centre-lines, yellow / orange / green = land figures (vignettes / bases / towns), cyan = swimmers,
   red dots = water entries, magenta = boat tracks."""
import json, sys
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
dump, out = sys.argv[1], sys.argv[2]
x0, x1, z0, z1 = [float(v) for v in sys.argv[3:7]]
scale = float(sys.argv[7]) if len(sys.argv) > 7 else 0.6
d = json.load(open(dump))
img = Image.open('assets/geo/harbor_color.jpg').convert('RGB'); W, H = img.size
X0, X1, Z0, Z1 = -8192, 8192, -5120, 11264
px = lambda x: (x - X0) / (X1 - X0) * W; pz = lambda z: (z - Z0) / (Z1 - Z0) * H
c = img.crop((int(px(x0)), int(pz(z0)), int(px(x1)), int(pz(z1)))).resize((int((x1 - x0) * scale), int((z1 - z0) * scale)), Image.LANCZOS)
dr = ImageDraw.Draw(c); T = lambda x, z: ((x - x0) * scale, (z - z0) * scale)
for e in d:
    if 'ship' in e:
        a, b = e['ship']; dr.line([T(a[0], a[2]), T(b[0], b[2])], fill=(255, 255, 255), width=2)
    elif 'boat' in e:
        dr.line([T(k[1], k[2]) for k in e['boat']], fill=(255, 0, 255), width=2)
    else:
        col = {'vignette': (255, 230, 0), 'base': (255, 140, 0), 'town': (0, 255, 0)}.get(e['k'], (220, 220, 220))
        for t, f0, f1, xa, za, xb, zb, w in e['f']:
            if f0 == 0 and f1 == 0:
                c2 = (0, 255, 255) if w else col; p = T(xa, za)
                if abs(xa - xb) + abs(za - zb) < 0.3: dr.ellipse([p[0] - 1, p[1] - 1, p[0] + 1, p[1] + 1], fill=c2)
                else: dr.line([p, T(xb, zb)], fill=c2, width=1)
            elif f1 == 0 and f0 == 1:
                q = T(xb, zb); dr.ellipse([q[0] - 2, q[1] - 2, q[0] + 2, q[1] + 2], fill=(255, 0, 0))
c.save(out); print(out, c.size)
