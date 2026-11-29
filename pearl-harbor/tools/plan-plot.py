#!/usr/bin/env python3
"""The whole plan from above: QA plots from the dump of tools/plan-report.mjs.
   node --import ./tools/node-three.mjs tools/plan-report.mjs --dump /tmp/plan.json && python3 tools/plan-plot.py /tmp/plan.json OUTDIR
   island_HHMM.png  every aircraft in the air over the island raster, with the track of its last eight minutes
   harbor_HHMM.png  the harbor at 07:57 and 09:02: aircraft with heading arrows and one-minute tracks, the ships, the torpedo tracks
World frame: +x east, +z south (north is up).  Colours: red first wave, orange second wave, blue American, white civil."""
import json, math, os, sys
from PIL import Image, ImageDraw
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
D = json.load(open(sys.argv[1])); OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
ISL = (-40960, 40960, -45568, 19968); HAR = (-8192, 8192, -5120, 11264)
isl = Image.open(os.path.join(ROOT, 'assets/geo/island_color.jpg')).convert('RGB'); har = Image.open(os.path.join(ROOT, 'assets/geo/harbor_color.jpg')).convert('RGB')
ROLE = {'torpedo': (255, 70, 70), 'level_bomber': (255, 150, 150), 'dive_bomber': (255, 60, 200), 'fighter': (255, 220, 60), 'scout': (200, 200, 200)}

def colour(f):
    if f['side'] == 'us': return (90, 170, 255)
    if f['side'] == 'civ': return (245, 245, 245)
    c = ROLE.get(f['role'], (255, 120, 60))
    return c if f['wave'] == 1 else (min(255, c[0]), min(255, int(c[1] * 0.55) + 90), int(c[2] * 0.5))

def base(rect, W, dim=0.62):
    x0, x1, z0, z1 = rect; Hh = int(W * (z1 - z0) / (x1 - x0)); im = Image.new('RGB', (W, Hh), (10, 22, 40))
    for s, r in ((isl, ISL), (har, HAR)):
        ax0, ax1, az0, az1 = r; cx0, cx1, cz0, cz1 = max(x0, ax0), min(x1, ax1), max(z0, az0), min(z1, az1)
        if cx1 <= cx0 or cz1 <= cz0 or (r is HAR and (x1 - x0) > 60000): continue
        box = [int((cx0 - ax0) / (ax1 - ax0) * s.width), int((cz0 - az0) / (az1 - az0) * s.height), int((cx1 - ax0) / (ax1 - ax0) * s.width), int((cz1 - az0) / (az1 - az0) * s.height)]
        if box[2] - box[0] < 2 or box[3] - box[1] < 2: continue
        tile = s.crop(box).resize((max(1, int((cx1 - cx0) / (x1 - x0) * W)), max(1, int((cz1 - cz0) / (z1 - z0) * Hh))), Image.LANCZOS).point(lambda v: int(v * dim))
        im.paste(tile, (int((cx0 - x0) / (x1 - x0) * W), int((cz0 - z0) / (z1 - z0) * Hh)))
    return im, ImageDraw.Draw(im), (lambda x, z: ((x - x0) / (x1 - x0) * W, (z - z0) / (z1 - z0) * Hh))

def legend(d, title, n):
    d.rectangle([8, 8, 470, 92], fill=(0, 0, 0)); d.text((16, 12), title, fill=(255, 255, 255))
    for i, (k, c) in enumerate([('torpedo', ROLE['torpedo']), ('level', ROLE['level_bomber']), ('dive', ROLE['dive_bomber']), ('fighter', ROLE['fighter']), ('US', (90, 170, 255)), ('civil', (245, 245, 245))]):
        d.rectangle([16 + i * 74, 34, 26 + i * 74, 44], fill=c); d.text((30 + i * 74, 32), k, fill=(230, 230, 230))
    d.text((16, 52), 'first wave: full colours; second wave: toned toward orange', fill=(200, 200, 200)); d.text((16, 70), n, fill=(200, 200, 200))

for S in D['island']:
    im, d, f = base(ISL, 1640)
    for a in S['flights']:
        pts = [f(p[0], p[1]) for p in a['trail']]
        if len(pts) > 1: d.line(pts, fill=colour(a), width=1)
    for a in S['flights']:
        x, y = f(a['x'], a['z']); c = colour(a); d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=c)
        h = math.radians(a['hdg']); d.line([x, y, x + math.sin(h) * 9, y - math.cos(h) * 9], fill=c, width=1)
    jp = [a for a in S['flights'] if a['side'] == 'jp']
    legend(d, f"{S['t']}  all aircraft, tracks of the last 8 min", f"{len(S['flights'])} airborne in the frame ({len(jp)} Japanese); lowest {min([a['y'] for a in S['flights']] or [0])} m")
    im.save(os.path.join(OUT, f"island_{S['t'].replace(':', '')}.png"))

for S in D['harbor']:
    rect = tuple(S['rect']); im, d, f = base(rect, 1500, 0.8)
    for s in D['ships']:
        h = math.radians(s['hdg']); ux, uz = math.sin(h), -math.cos(h); L = s['len'] / 2; B = max(s['beam'] / 2, 8)
        c = [(s['x'] + ux * L, s['z'] + uz * L), (s['x'] + ux * L * 0.6 - uz * B, s['z'] + uz * L * 0.6 + ux * B), (s['x'] - ux * L - uz * B, s['z'] - uz * L + ux * B), (s['x'] - ux * L + uz * B, s['z'] - uz * L - ux * B), (s['x'] + ux * L * 0.6 + uz * B, s['z'] + uz * L * 0.6 - ux * B)]
        d.polygon([f(*p) for p in c], outline=(235, 235, 235), fill=(70, 78, 88))
    T = lambda s: sum(int(a) * b for a, b in zip(s.split(':'), (3600, 60, 1)))
    for o in D['torpedoes']:
        if abs(o['t0'] - T(S['t'])) < 240: d.line([f(*o['p0']), f(*o['p1'])], fill=(120, 255, 255) if o['result'] == 'hit' else (60, 140, 150), width=1)
    for a in S['flights']:
        pts = [f(p[0], p[1]) for p in a['trail']]
        if len(pts) > 1: d.line(pts, fill=colour(a), width=2)
    for a in S['flights']:
        x, y = f(a['x'], a['z']); c = colour(a); h = math.radians(a['hdg']); ex, ey = x + math.sin(h) * 22, y - math.cos(h) * 22
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=c, outline=(0, 0, 0)); d.line([x, y, ex, ey], fill=c, width=2)
        for s in (-1, 1): d.line([ex, ey, ex - math.sin(h + s * 0.45) * 8, ey + math.cos(h + s * 0.45) * 8], fill=c, width=2)
        d.text((x + 6, y + 4), f"{a['y']}", fill=(255, 255, 255))
    legend(d, f"{S['t']}  the harbor: headings, altitude (m), tracks of the last minute", f"{len(S['flights'])} aircraft in the frame; torpedo tracks within 4 min (bright = hit)")
    im.save(os.path.join(OUT, f"harbor_{S['t'].replace(':', '')}.png"))
print('plots written to', OUT)
