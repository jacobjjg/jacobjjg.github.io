#!/usr/bin/env python3
"""Second wave: top-down QA plots from the dump of tools/wave2-check.mjs.
   node --import ./tools/node-three.mjs tools/wave2-check.mjs --dump /tmp/w2.json && python3 tools/w2-plot.py /tmp/w2.json OUTDIR
Draws the tracks over assets/geo/island_color.jpg / harbor_color.jpg (world frame: +x east, +z south)."""
import json, sys, os
from PIL import Image, ImageDraw
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
D = json.load(open(sys.argv[1])); OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
ISL = (-40960, 40960, -45568, 19968); HAR = (-8192, 8192, -5120, 11264)
COL = {'akagi': (255, 60, 60), 'kaga': (255, 160, 30), 'soryu': (70, 130, 255), 'hiryu': (40, 220, 230), 'shokaku': (90, 230, 90), 'zuikaku': (240, 90, 240)}
T = lambda s: sum(int(a) * b for a, b in zip(s.split(':'), (3600, 60, 1)))
isl = Image.open(os.path.join(ROOT, 'assets/geo/island_color.jpg')).convert('RGB'); har = Image.open(os.path.join(ROOT, 'assets/geo/harbor_color.jpg')).convert('RGB')
def base(rect, W, src=None, srect=None, dim=0.72):
    x0, x1, z0, z1 = rect; H = int(W * (z1 - z0) / (x1 - x0)); im = Image.new('RGB', (W, H), (14, 26, 44))
    for s, r in ((isl, ISL), (har, HAR)) if src is None else ((src, srect),):
        ax0, ax1, az0, az1 = r; cx0, cx1, cz0, cz1 = max(x0, ax0), min(x1, ax1), max(z0, az0), min(z1, az1)
        if cx1 <= cx0 or cz1 <= cz0: continue
        if (r is HAR) and (x1 - x0) > 60000: continue
        box = [int((cx0 - ax0) / (ax1 - ax0) * s.width), int((cz0 - az0) / (az1 - az0) * s.height), int((cx1 - ax0) / (ax1 - ax0) * s.width), int((cz1 - az0) / (az1 - az0) * s.height)]
        if box[2] - box[0] < 2 or box[3] - box[1] < 2: continue
        tile = s.crop(box).resize((max(1, int((cx1 - cx0) / (x1 - x0) * W)), max(1, int((cz1 - cz0) / (z1 - z0) * H))), Image.LANCZOS).point(lambda v: int(v * dim))
        im.paste(tile, (int((cx0 - x0) / (x1 - x0) * W), int((cz0 - z0) / (z1 - z0) * H)))
    f = lambda x, z: ((x - x0) / (x1 - x0) * W, (z - z0) / (z1 - z0) * H)
    return im, ImageDraw.Draw(im), f
def tracks(d, f, t0, t1, width=1, sel=None):
    for fl in D['flights']:
        if sel and not sel(fl): continue
        pts = [f(p[1], p[3]) for p in fl['pts'] if t0 <= p[0] <= t1]
        if len(pts) > 1: d.line(pts, fill=COL[fl['unit']], width=width)
def marks(d, f, t0=0, t1=1e9, r=3):
    for i in D['impacts']:
        if not (t0 <= i['t'] <= t1): continue
        x, y = f(i['pos'][0], i['pos'][2]); k = i['kind']; s = i['surface']
        c = (255, 255, 255) if k == 'magazine_explosion' else (255, 40, 40) if k == 'bomb_hit' and s == 'ship' else (255, 120, 0) if s == 'building' else (120, 220, 255) if s == 'water' else (255, 235, 80) if k != 'aircraft_crash' else (0, 0, 0)
        rr = r * (2.2 if k == 'magazine_explosion' else 1) * (0.6 if i['size'] < 0.6 else 1)
        if k == 'aircraft_crash': d.line([x - 5, y - 5, x + 5, y + 5], fill=(0, 0, 0), width=3); d.line([x - 5, y + 5, x + 5, y - 5], fill=(0, 0, 0), width=3); d.line([x - 4, y - 4, x + 4, y + 4], fill=(255, 255, 255), width=1); d.line([x - 4, y + 4, x + 4, y - 4], fill=(255, 255, 255), width=1)
        else: d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=c, outline=(0, 0, 0))
def legend(d, extra=''):
    x = 8
    for k, c in COL.items(): d.rectangle([x, 8, x + 14, 20], fill=c); d.text((x + 18, 8), k, fill=(255, 255, 255)); x += 78
    d.text((8, 26), 'red = ship hit, orange = building hit, yellow = ground, cyan = water, X = crash  ' + extra, fill=(255, 255, 255))
# 1. whole route
im, d, f = base((-70000, 90000, -445000, 30000), 520)
tracks(d, f, 0, 1e9)
for s in D['ships']:
    if s['id'] != 'nevada': d.line([f(p[1], p[2]) for p in s['tr']], fill=(255, 255, 255), width=1)
legend(d, 'whole route 07:15-12:30 (white: carrier tracks)'); im.save(os.path.join(OUT, 'route.png'))
# 2. Oahu 08:38-09:50
im, d, f = base(ISL, 1500); tracks(d, f, T('08:38:00'), T('09:50:00')); marks(d, f, r=2)
for l in D['losses']: x, y = f(l['pos'][0], l['pos'][2]); d.text((x + 6, y - 6), str(l['n']), fill=(255, 255, 0))
legend(d, 'Oahu 08:38-09:50; numbers = loss table'); im.save(os.path.join(OUT, 'oahu.png'))
# 3. harbor
im, d, f = base((-2600, 3000, -1900, 2700), 1500, har, HAR)
tracks(d, f, T('08:55:00'), T('09:25:00'), 1, lambda fl: fl['type'] == 'd3a'); marks(d, f, r=5)
nv = [s for s in D['ships'] if s['id'] == 'nevada'][0]; d.line([f(p[1], p[2]) for p in nv['tr'] if T('08:40:00') <= p[0] <= T('09:12:00')], fill=(255, 255, 255), width=3)
for l in D['losses']: x, y = f(l['pos'][0], l['pos'][2]); d.text((x + 7, y - 7), str(l['n']), fill=(255, 255, 0))
legend(d, 'harbor 08:55-09:25: dive bombers; white = Nevada 08:40-09:12'); im.save(os.path.join(OUT, 'harbor.png'))
# 4. airfields
def field(name, rect, t0, t1, src=None, srect=None, W=740):
    im, d, f = base(rect, W, src, srect, 0.85); tracks(d, f, T(t0), T(t1)); 
    for s in D['strafes']:
        if s.get('from'): d.line([f(*s['from']), f(*s['to'])], fill=(255, 255, 255), width=2)
    marks(d, f, T(t0), T(t1), r=4); d.text((8, 40), name, fill=(255, 255, 0)); return im
A = field('Hickam 08:57-09:20 (level bombing 09:00-09:03, strafing)', (-1500, 2100, 2200, 4900), '08:57:00', '09:20:00', har, HAR)
B = field('NAS Kaneohe Bay 08:52-09:20 (bombing 08:56 / 08:59, strafing, Iida 10)', (18200, 21800, -10300, -7600), '08:52:00', '09:20:00')
C = field('Bellows 09:02-09:20 (left-hand racetrack from the sea)', (23200, 30800, -5000, 2400).__class__((23200, 30800, -4700, 1000)), '09:02:00', '09:20:00')
E = field('Wheeler / Wahiawa 09:18-09:26 (one pass by seven; 21 = Welch victim)', (-10800, -5200, -16300, -12100), '09:18:00', '09:26:00')
W = max(A.width, B.width); H = max(A.height, B.height, C.height, E.height)
M = Image.new('RGB', (2 * W + 6, 2 * H + 6), (0, 0, 0)); M.paste(A, (0, 0)); M.paste(B, (W + 6, 0)); M.paste(C, (0, H + 6)); M.paste(E, (W + 6, H + 6)); M.save(os.path.join(OUT, 'fields.png'))
print('plots written to', OUT)
