#!/usr/bin/env python3
# Placement QA: draws data/installations.json (footprints, quays, aprons, runways, parking rows) over crops of
# the colour rasters using the world-frame mapping.   python3 tools/ins-overlay.py OUTDIR [name ...]
import json, math, os, sys
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
RECT = {'harbor': (-8192, 8192, -5120, 11264), 'island': (-40960, 40960, -45568, 19968)}
VIEWS = {  # name: (cx, cz, half-size m, zoom, raster, grid m)
    'ford': (-150, 200, 1250, 3.9, 'harbor', 200), 'yard': (750, 1300, 1000, 4.8, 'harbor', 200), 'tanks': (2050, 900, 560, 8.6, 'harbor', 100),
    'hickam': (150, 3350, 1150, 4.2, 'harbor', 200), 'wheeler': (-8900, -13300, 1300, 15, 'island', 200), 'kaneohe': (20100, -8900, 1300, 15, 'island', 200),
    'ewa': (-8800, 4200, 1000, 19, 'island', 200), 'honolulu': (9900, 6200, 1500, 13, 'island', 200), 'schofield': (-10200, -14200, 1500, 13, 'island', 200),
    'bellows': (25600, -750, 800, 24, 'island', 100), 'haleiwa': (-14650, -26350, 800, 24, 'island', 100), 'waikiki': (13700, 9750, 1100, 17, 'island', 200),
}
COL = {'hangar': (255, 60, 60), 'hangar2': (255, 60, 60), 'tank': (255, 160, 0), 'pier': (0, 255, 255), 'quay': (0, 255, 255), 'drydock': (0, 200, 255), 'apron': (200, 200, 200), 'runway': (255, 255, 255),
       'house': (255, 120, 255), 'tent': (200, 160, 60), 'tower': (255, 255, 0), 'flag': (255, 255, 0), 'ramp': (0, 255, 160)}
data = json.load(open(os.path.join(ROOT, 'data/installations.json')))
out = sys.argv[1]; names = sys.argv[2:] or list(VIEWS)
os.makedirs(out, exist_ok=True)
imgs = {}
def corners(x, z, L, W, h):
    r = math.radians(h); ax, az = math.sin(r), -math.cos(r); bx, bz = -az, ax
    return [(x + ax * sx * L / 2 + bx * sy * W / 2, z + az * sx * L / 2 + bz * sy * W / 2) for sx, sy in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
for name in names:
    cx, cz, half, zoom, ras, grid = VIEWS[name]
    if ras not in imgs: imgs[ras] = Image.open(os.path.join(ROOT, f'assets/geo/{ras}_color.jpg')).convert('RGB')
    im = imgs[ras]; x0, x1, z0, z1 = RECT[ras]; W, H = im.size
    box = (int((cx - half - x0) / (x1 - x0) * W), int((cz - half - z0) / (z1 - z0) * H), int((cx + half - x0) / (x1 - x0) * W), int((cz + half - z0) / (z1 - z0) * H))
    c = im.crop(box).resize((int((box[2] - box[0]) * zoom), int((box[3] - box[1]) * zoom)), Image.LANCZOS); d = ImageDraw.Draw(c)
    mpp = (x1 - x0) / W / zoom; ox = x0 + box[0] * (x1 - x0) / W; oz = z0 + box[1] * (z1 - z0) / H
    P = lambda x, z: ((x - ox) / mpp, (z - oz) / mpp)
    g = math.ceil((cx - half) / grid) * grid
    while g < cx + half: d.line([P(g, cz - half), P(g, cz + half)], fill=(120, 120, 120)); d.text((P(g, 0)[0] + 2, 2), str(int(g)), fill=(255, 255, 0)); g += grid
    g = math.ceil((cz - half) / grid) * grid
    while g < cz + half: d.line([P(cx - half, g), P(cx + half, g)], fill=(120, 120, 120)); d.text((2, P(0, g)[1] + 2), str(int(g)), fill=(255, 255, 0)); g += grid
    for o in data['objects']:
        if abs(o['x'] - cx) > half + 400 or abs(o['z'] - cz) > half + 400: continue
        col = COL.get(o['type'], (120, 255, 120))
        pts = [P(*p) for p in corners(o['x'], o['z'], max(o['L'], 3), max(o['W'], 3), o['h'])]
        d.line(pts + [pts[0]], fill=col, width=1 if o['type'] in ('apron', 'runway', 'house', 'tent') else 2)
        if o['type'] not in ('house', 'tent', 'apron', 'runway') and not any(k in o['id'] for k in ('_block_', '_shed_', 'quarters_', 'lower_tank', 'upper_tank', 'wing_', 'ward')): d.text(P(o['x'], o['z']), o['id'].replace('ford_', '').replace('hickam_', '')[:16], fill=col)
    for p in data['parkingRows']:
        r = math.radians(p['headingDeg'])
        for i in range(p['count'] if not p.get('afloat') else 0):
            u = (i - (p['count'] - 1) / 2) * p['spacing']; q = P(p['x'] + math.sin(r) * u, p['z'] - math.cos(r) * u); d.ellipse([q[0] - 2, q[1] - 2, q[0] + 2, q[1] + 2], fill=(255, 255, 0))
    for q in data['quays']:
        a = P(q['x'], q['z']); d.ellipse([a[0] - 3, a[1] - 3, a[0] + 3, a[1] + 3], outline=(255, 255, 255)); d.text((a[0] + 5, a[1] - 5), q['id'], fill=(255, 255, 255))
    c.save(os.path.join(out, f'overlay_{name}.png')); print(name, c.size)
