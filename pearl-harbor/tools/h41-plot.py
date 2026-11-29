#!/usr/bin/env python3
"""1941 harbor QA plots: water mask (before = raster PNG, after = HeightField with assets/geo/harbor1941.json applied,
dumped by tools/h41-check.mjs --dump DIR) over the satellite colour, with research / baked ship footprints, quay blocks,
dry docks and the correction polygons.

  node --import ./tools/node-three.mjs tools/h41-check.mjs --dump OUTDIR
  python3 tools/h41-plot.py OUTDIR [row nw yard sub yfd all]
"""
import json, math, os, sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
X0, X1, Z0, Z1, N = -8192.0, 8192.0, -5120.0, 11264.0, 2048
REGIONS = {  # x0, z0, x1, z1 (world metres)
    'row': (0, -350, 1400, 950), 'nw': (-900, -1000, 500, 150), 'yard': (-200, 700, 1100, 1900),
    'sub': (1350, 650, 2150, 1550), 'basin': (430, 820, 1130, 1420), 'dock': (-150, 1330, 350, 1750), 'yfd': (-900, 900, 300, 1900), 'all': (-1600, -1400, 2600, 2200),
}
S = {'basin': 0.5, 'dock': 0.4, 'row': 1.0, 'nw': 1.0, 'yard': 1.0, 'sub': 0.7, 'yfd': 1.0, 'all': 3.0}  # metres per output pixel

def load_before():
    im = Image.open(os.path.join(ROOT, 'assets/geo/harbor_height.png')).convert('RGB')
    return im.split()[2].point(lambda v: 255 if v > 127 else 0)

def load_after():
    p = os.path.join(OUT, 'harbor_water.bin')
    if not os.path.exists(p): return None
    return Image.frombytes('L', (N, N), open(p, 'rb').read()).point(lambda v: 255 if v else 0)

def rect(x, z, hdg, L, B):
    f = (math.sin(math.radians(hdg)), -math.cos(math.radians(hdg))); r = (math.cos(math.radians(hdg)), math.sin(math.radians(hdg)))
    return [(x + f[0] * a * L / 2 + r[0] * b * B / 2, z + f[1] * a * L / 2 + r[1] * b * B / 2) for a, b in ((1, -0.35), (1.0, 0.0), (1, 0.35), (0.6, 1), (-0.9, 1), (-1, 0.6), (-1, -0.6), (-0.9, -1), (0.6, -1))]

def plot(name, mask, tag, ships, ins, corr):
    x0, z0, x1, z1 = REGIONS[name]; s = S[name]
    W, Hh = int((x1 - x0) / s), int((z1 - z0) / s)
    col = Image.open(os.path.join(ROOT, 'assets/geo/harbor_color.jpg')).convert('RGB')
    box = ((x0 - X0) / (X1 - X0) * N, (z0 - Z0) / (Z1 - Z0) * N, (x1 - X0) / (X1 - X0) * N, (z1 - Z0) / (Z1 - Z0) * N)
    base = col.crop(tuple(int(round(v)) for v in box)).resize((W, Hh), Image.BICUBIC)
    m = mask.crop(tuple(int(round(v)) for v in box)).resize((W, Hh), Image.NEAREST)
    tint = Image.new('RGB', (W, Hh), (30, 90, 200))
    img = Image.composite(Image.blend(base, tint, 0.45), base, m)
    d = ImageDraw.Draw(img, 'RGBA')
    P = lambda x, z: ((x - x0) / s, (z - z0) / s)
    # mask outline
    px = m.load()
    for j in range(1, Hh - 1, 1):
        for i in range(1, W - 1, 1):
            if px[i, j] != px[i + 1, j] or px[i, j] != px[i, j + 1]: img.putpixel((i, j), (255, 255, 255))
    if corr:
        for w in corr.get('water', []): d.line([P(*p) for p in w['polygon']] + [P(*w['polygon'][0])], fill=(0, 255, 255, 255), width=1)
        for w in corr.get('land', []): d.line([P(*p) for p in w['polygon']] + [P(*w['polygon'][0])], fill=(255, 160, 0, 255), width=1)
    if ins:
        byid = {o['id']: o for o in ins['objects']}
        for o in ins['objects']:
            if o.get('kind') in ('quay', 'pier', 'drydock') or o.get('type') in ('quay', 'pier', 'drydock'):
                if not (x0 < o['x'] < x1 and z0 < o['z'] < z1): continue
                h = o.get('h', 0); L = o.get('L', 10); B = o.get('W', 10)
                f = (math.sin(math.radians(h)), -math.cos(math.radians(h))); r = (math.cos(math.radians(h)), math.sin(math.radians(h)))
                pts = [P(o['x'] + f[0] * a * L / 2 + r[0] * b * B / 2, o['z'] + f[1] * a * L / 2 + r[1] * b * B / 2) for a, b in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
                d.polygon(pts, outline=(255, 0, 255, 255))
        for q in ins.get('dryDocks', []):
            h = q['headingDeg']; L = q['length']; B = q['width']
            f = (math.sin(math.radians(h)), -math.cos(math.radians(h))); r = (math.cos(math.radians(h)), math.sin(math.radians(h)))
            pts = [P(q['x'] + f[0] * a * L / 2 + r[0] * b * B / 2, q['z'] + f[1] * a * L / 2 + r[1] * b * B / 2) for a, b in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
            d.polygon(pts, outline=(255, 0, 255, 255))
    for sh in ships['ships']:
        if sh.get('side') != 'us' or sh.get('x') is None: continue
        R = sh.get('research') or {}
        if R.get('x') is not None and x0 - 200 < R['x'] < x1 + 200 and z0 - 200 < R['z'] < z1 + 200:
            pts = [P(*p) for p in rect(R['x'], R['z'], R.get('headingDeg') or sh['headingDeg'], sh['length'], sh['beam'])]
            d.line(pts + [pts[0]], fill=(255, 255, 0, 255), width=1)
        if sh.get('attach'): continue
        if x0 - 200 < sh['x'] < x1 + 200 and z0 - 200 < sh['z'] < z1 + 200:
            pts = [P(*p) for p in rect(sh['x'], sh['z'], sh['headingDeg'], sh['length'], sh['beam'])]
            d.line(pts + [pts[0]], fill=(255, 40, 40, 255), width=1)
            if s <= 1.5: d.text(P(sh['x'], sh['z']), sh['id'][:10], fill=(255, 255, 255, 255))
    # 100 m grid ticks
    for gx in range(int(math.ceil(x0 / 100)) * 100, int(x1), 100):
        d.line([P(gx, z0), (P(gx, z0)[0], 6)], fill=(255, 255, 255, 200)); 
        if gx % 500 == 0: d.text((P(gx, z0)[0] + 2, 6), str(gx), fill=(255, 255, 255, 255))
    for gz in range(int(math.ceil(z0 / 100)) * 100, int(z1), 100):
        d.line([P(x0, gz), (6, P(x0, gz)[1])], fill=(255, 255, 255, 200))
        if gz % 500 == 0: d.text((8, P(x0, gz)[1] - 5), str(gz), fill=(255, 255, 255, 255))
    d.text((10, Hh - 16), f'{name} {tag}: blue = water mask, yellow = research hull, red = baked hull, magenta = quays/piers/docks, cyan/orange = 1941 water/land corrections', fill=(255, 255, 255, 255))
    path = os.path.join(OUT, f'{tag}_{name}.png'); img.save(path); print(path, img.size)

def main():
    names = [a for a in sys.argv[2:]] or ['row', 'nw', 'yard', 'sub', 'yfd']
    ships = json.load(open(os.path.join(ROOT, 'data/ships.json')))
    ins = json.load(open(os.path.join(ROOT, 'data/installations.json')))
    cp = os.path.join(ROOT, 'assets/geo/harbor1941.json'); corr = json.load(open(cp)) if os.path.exists(cp) else None
    before, after = load_before(), load_after()
    only = os.environ.get('H41_ONLY')
    for n in names:
        if only != 'after': plot(n, before, 'before', ships, ins, corr)
        if after is not None and only != 'before': plot(n, after, 'after', ships, ins, corr)

main()
