#!/usr/bin/env python3
"""QA plots of the American side from the dump of tools/usair-check.mjs.
   python3 tools/usa-plot.py DUMP.json OUTDIR   ->  bases.png (parked aircraft by fate and time), tracks.png (US flights over Oahu), harbor.png"""
import json, math, sys, os
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
D = json.load(open(sys.argv[1])); OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
ISL = (-40960, 40960, -45568, 19968); HAR = (-8192, 8192, -5120, 11264)
isl = Image.open(os.path.join(ROOT, 'assets/geo/island_color.jpg')).convert('RGB'); har = Image.open(os.path.join(ROOT, 'assets/geo/harbor_color.jpg')).convert('RGB')
def crop(cx, cz, half, size):
    inside = HAR[0] + half < cx < HAR[1] - half and HAR[2] + half < cz < HAR[3] - half
    img, R = (har, HAR) if inside else (isl, ISL)
    sx = img.width / (R[1] - R[0]); sz = img.height / (R[3] - R[2])
    box = ((cx - half - R[0]) * sx, (cz - half - R[2]) * sz, (cx + half - R[0]) * sx, (cz + half - R[2]) * sz)
    im = img.crop(tuple(int(round(v)) for v in box)).resize((size, size), Image.BICUBIC)
    k = size / (2 * half)
    return im, (lambda x, z: ((x - cx + half) * k, (z - cz + half) * k)), k
def clock(t): t = int(t); return '%02d:%02d' % (t // 3600, t % 3600 // 60)
def plane(d, P, p, col):
    x, z = p['pos'][0], p['pos'][2]; h = math.radians(p['heading']); fx, fz = math.sin(h), -math.cos(h); rx, rz = math.cos(h), math.sin(h)
    L, S = p['length'], p['span']
    nose = P(x + fx * L * 0.42, z + fz * L * 0.42); tail = P(x - fx * L * 0.58, z - fz * L * 0.58)
    wc = (x + fx * L * 0.14, z + fz * L * 0.14); w1 = P(wc[0] + rx * S / 2, wc[1] + rz * S / 2); w2 = P(wc[0] - rx * S / 2, wc[1] - rz * S / 2)
    d.line([nose, tail], fill=col, width=2); d.line([w1, w2], fill=col, width=2)
COL = {None: (90, 255, 120), 'damaged': (255, 235, 60), 'destroyed': (255, 60, 200), 'burned': (255, 70, 30)}
bases = {}
for p in D['parked']: bases.setdefault(p['base'], []).append(p)
tiles = []
for b, L in bases.items():
    xs = [p['pos'][0] for p in L]; zs = [p['pos'][2] for p in L]
    cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2; half = max(max(xs) - min(xs), max(zs) - min(zs)) / 2 + 90
    im, P, k = crop(cx, cz, half, 900); d = ImageDraw.Draw(im)
    for a in D['aprons']:
        if a['base'] == b: d.polygon([P(x, z) for x, z in a['polygon']], outline=(120, 200, 255))
    for r in D['runways']:
        if r['base'] == b: d.line([P(r['x1'], r['z1']), P(r['x2'], r['z2'])], fill=(200, 200, 200), width=1)
    for bl in D['buildings']:
        if abs(bl['x'] - cx) < half and abs(bl['z'] - cz) < half:
            h = math.radians(bl['h'] or 0); fx, fz = math.sin(h), -math.cos(h); rx, rz = math.cos(h), math.sin(h); a, c = bl['L'] / 2, bl['W'] / 2
            d.polygon([P(bl['x'] + fx * a * s1 + rx * c * s2, bl['z'] + fz * a * s1 + rz * c * s2) for s1, s2 in ((1, 1), (1, -1), (-1, -1), (-1, 1))], outline=(255, 255, 255))
    for p in L:
        plane(d, P, p, COL[p['fate']['kind'] if p['fate'] else None])
        if p['fate'] and k > 0.9: q = P(p['pos'][0], p['pos'][2]); d.text((q[0] + 4, q[1] + 3), clock(p['fate']['t'])[1:], fill=(255, 255, 255))
    for fid, r in D['reserved'].items():
        if r['base'] == b: q = P(r['pos'][0], r['pos'][2]); d.ellipse([q[0] - 4, q[1] - 4, q[0] + 4, q[1] + 4], outline=(80, 160, 255), width=2)
    for a in D['aa']:
        q = P(a['pos'][0], a['pos'][2])
        if 0 < q[0] < 900 and 0 < q[1] < 900: d.rectangle([q[0] - 2, q[1] - 2, q[0] + 2, q[1] + 2], outline=(0, 255, 255))
    n = {kk: sum(1 for p in L if (p['fate']['kind'] if p['fate'] else None) == kk) for kk in COL}
    d.rectangle([0, 0, 900, 16], fill=(0, 0, 0)); d.text((4, 2), '%s  %d m across  intact %d  damaged %d  destroyed %d  burned %d  (blue rings: slots of aircraft that fly; cyan: guns)' % (b, 2 * half, n[None], n['damaged'], n['destroyed'], n['burned']), fill=(255, 255, 255))
    tiles.append(im)
W = 3; H = (len(tiles) + W - 1) // W
sheet = Image.new('RGB', (900 * W, 900 * H))
for i, t in enumerate(tiles): sheet.paste(t, (900 * (i % W), 900 * (i // W)))
sheet.save(os.path.join(OUT, 'bases.png'))
for i, (b, t) in enumerate(zip(bases, tiles)): t.save(os.path.join(OUT, 'base_%s.png' % b))
TC = {'b17': (255, 255, 255), 'sbd': (80, 200, 255), 'p40': (255, 220, 0), 'p36': (255, 140, 0), 'pby': (160, 255, 160), 'civil': (255, 120, 255)}
def tracks(name, cx, cz, half, size, t0=0, t1=1e9, labels=True):
    im, P, k = crop(cx, cz, half, size); d = ImageDraw.Draw(im)
    for tr in D['tracks']:
        pts = [P(x, z) for x, z, y, t in tr['pts'] if t0 <= t <= t1]
        if len(pts) > 1: d.line(pts, fill=TC.get(tr['type'], (255, 0, 0)), width=2 if size > 1500 else 1)
        if pts and labels:
            q = pts[-1]
            if 0 < q[0] < size and 0 < q[1] < size:
                col = (255, 40, 40) if tr['fate'] in ('shot_down', 'crashed', 'ditched') else (255, 255, 255)
                d.ellipse([q[0] - 3, q[1] - 3, q[0] + 3, q[1] + 3], outline=col, width=2); d.text((q[0] + 5, q[1] - 5), tr['id'].replace('us_', '').replace('civ_', ''), fill=col)
    for kk in D['kills']: q = P(kk['pos'][0], kk['pos'][2]); d.line([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6], fill=(255, 0, 0), width=3); d.line([q[0] - 6, q[1] + 6, q[0] + 6, q[1] - 6], fill=(255, 0, 0), width=3)
    for hh in D['honolulu']: q = P(hh['pos'][0], hh['pos'][2]); d.ellipse([q[0] - 2, q[1] - 2, q[0] + 2, q[1] + 2], fill=(255, 0, 0))
    for a in D['aa']: q = P(a['pos'][0], a['pos'][2]); d.point(q, fill=(0, 255, 255))
    for s in D['sea'].values(): q = P(s['pos'][0], s['pos'][2]); d.rectangle([q[0] - 5, q[1] - 5, q[0] + 5, q[1] + 5], outline=(255, 255, 0), width=2)
    d.rectangle([0, 0, size, 16], fill=(0, 0, 0)); d.text((4, 2), name + '   white B-17  blue SBD  yellow P-40  orange P-36  green PBY  magenta civil;  red x kills, red dots shells on Honolulu, yellow boxes sea incidents, cyan guns', fill=(255, 255, 255))
    im.save(os.path.join(OUT, name + '.png'))
tracks('tracks', 0, -12800, 41000, 2000)
tracks('harbor', -2500, 3200, 12500, 1800, 7.5 * 3600, 10.9 * 3600)
print('plots in', OUT)
