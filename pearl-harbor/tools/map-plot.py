#!/usr/bin/env python3
"""MAP 2D QA plots:  python3 tools/map-plot.py <out_dir>
 qa_japan.png / qa_hawaii.png  Natural Earth coastline (red) over the land / sea split of the relief raster (independent sources)
 qa_pacific.png                voyage track, date ticks, operations and territory polygons over the relief raster
 qa_routes.png                 research routes of both waves over assets/geo/island_color.jpg (world frame)"""
import json, os, sys, math
import numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = sys.argv[1] if len(sys.argv) > 1 else '.'
ne = json.load(open(os.path.join(ROOT, 'assets/geo/ne_land.json')))
data = json.load(open(os.path.join(ROOT, 'data/map.json')))
rel = np.asarray(Image.open(os.path.join(ROOT, 'assets/geo/pacific_relief.jpg')).convert('RGB')).astype(np.float32)
H, W = rel.shape[:2]
LON0, LON1, LATN, LATS = 85.0, 275.0, 70.0, -25.0
def dec(r):
    a = np.array(r, dtype=np.float64).reshape(-1, 2); a = np.cumsum(a, axis=0) / ne['q']; return a
rings = [dec(r) for poly in ne['land'] for r in poly]
def crop(lon0, lon1, lat0, lat1, ppd):
    w, h = int((lon1 - lon0) * ppd), int((lat1 - lat0) * ppd)
    xs = ((np.arange(w) + 0.5) / ppd + lon0 - LON0) / (LON1 - LON0) * W - 0.5
    ys = (LATN - (lat1 - (np.arange(h) + 0.5) / ppd)) / (LATN - LATS) * H - 0.5
    xi = np.clip(np.round(xs).astype(int), 0, W - 1); yi = np.clip(np.round(ys).astype(int), 0, H - 1)
    c = rel[yi][:, xi]
    land = c[..., 0] >= 127.5
    g = 0.35 + 0.65 * c[..., 1] / 255.0
    img = np.where(land[..., None], np.array([225, 215, 170.0]), np.array([120, 160, 185.0])) * g[..., None]
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    X = lambda lon: ((lon % 360) - lon0) * ppd; Y = lambda lat: (lat1 - lat) * ppd
    for r in rings:
        lo = r[:, 0] % 360
        if lo.max() < lon0 or lo.min() > lon1 or r[:, 1].max() < lat0 or r[:, 1].min() > lat1 or lo.max() - lo.min() > 180: continue
        pts = [(X(a), Y(b)) for a, b in r]; d.line(pts + [pts[0]], fill=(200, 30, 30), width=1)
    return im, d, X, Y
def mark(d, X, Y, lat, lon, name, col=(0, 0, 0)):
    x, y = X(lon), Y(lat); d.ellipse([x - 3, y - 3, x + 3, y + 3], outline=col, width=2); d.text((x + 6, y - 6), name, fill=col)
im, d, X, Y = crop(128, 150, 30, 47, 48)
for p in data['places']:
    if p['id'] in ('tokyo', 'hitokappu', 'hashirajima'): mark(d, X, Y, p['lat'], p['lon'], p['name'])
im.save(os.path.join(out, 'qa_japan.png'))
im, d, X, Y = crop(199, 205.5, 18.5, 22.6, 200)
for p in data['places']:
    if p['id'] in ('pearl', 'oahu', 'kauai', 'maui'): mark(d, X, Y, p['lat'], p['lon'], p['name'])
mark(d, X, Y, data['radar']['lat'], data['radar']['lon'], 'Opana', (0, 0, 160))
im.save(os.path.join(out, 'qa_hawaii.png'))
im, d, X, Y = crop(95, 245, -5, 62, 10)
for a in data['territory']['areas']:
    if 'poly' in a: pts = [(X(x), Y(y)) for x, y in a['poly']]; d.line(pts + [pts[0]], fill=(150, 0, 150), width=1)
vp = data['voyage']['points'] + data['voyage']['return']
d.line([(X(p['lon']), Y(p['lat'])) for p in vp], fill=(0, 0, 0), width=2)
for p in data['voyage']['points']:
    if p['timeHST'] == '12:00': mark(d, X, Y, p['lat'], p['lon'], p['date'][5:])
for o in data['ops']:
    mark(d, X, Y, o['lat'], o['lon'], o['tHST'] + ' ' + o['label'], (160, 0, 0))
    if o['from']: d.line([(X(o['from']['lon']), Y(o['from']['lat'])), (X(o['lon']), Y(o['lat']))], fill=(160, 0, 0), width=1)
for c in data['carriers']: mark(d, X, Y, c['points'][0]['lat'], c['points'][0]['lon'], c['name'], (0, 0, 160))
im.save(os.path.join(out, 'qa_pacific.png'))
# routes over the island raster (world frame: x east, z south; origin Ford Island)
isl = Image.open(os.path.join(ROOT, 'assets/geo/island_color.jpg')).convert('RGB'); isl = isl.resize((1280, int(1280 * isl.height / isl.width)))
d = ImageDraw.Draw(isl); sx = isl.width / 81920.0; sz = isl.height / 65536.0
LAT0, LONO, MLAT, MLON = 21.3650, -157.9600, 110721.79, 103715.50
COL = {'torpedo': (240, 200, 90), 'level': (255, 255, 255), 'dive': (240, 120, 60), 'fighter': (240, 160, 160)}
for key in ('wave1', 'wave2'):
    for r in data['routes'][key]:
        role = 'torpedo' if 'torp' in r['role'] else 'dive' if 'dive' in r['role'] else 'fighter' if 'fight' in r['role'] else 'level'
        pts = [(((lon - LONO) * MLON + 40960) * sx, (-(lat - LAT0) * MLAT + 45568) * sz) for t, lat, lon, alt in r['pts']]
        d.line(pts, fill=COL[role], width=2 if key == 'wave1' else 1)
isl.save(os.path.join(out, 'qa_routes.png'))
print('wrote qa_japan.png qa_hawaii.png qa_pacific.png qa_routes.png to', out)
