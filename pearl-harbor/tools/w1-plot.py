#!/usr/bin/env python3
"""Top-down QA plots of the first wave over the terrain rasters.
   node --import ./tools/node-three.mjs tools/wave1-check.mjs --quick --dump /tmp/w1.json ;  python3 tools/w1-plot.py /tmp/w1.json OUTDIR"""
import json, math, sys, os
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
D = json.load(open(src))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ISL = (Image.open(os.path.join(ROOT, 'assets/geo/island_color.jpg')).convert('RGB'), (-40960, 40960, -45568, 19968))
HAR = (Image.open(os.path.join(ROOT, 'assets/geo/harbor_color.jpg')).convert('RGB'), (-8192, 8192, -5120, 11264))
inst = json.load(open(os.path.join(ROOT, 'data/installations.json')))
ROLE = {'level_bomber': (255, 235, 90), 'torpedo': (255, 110, 70), 'dive_bomber': (110, 230, 255), 'fighter': (190, 255, 150), 'scout': (255, 255, 255)}
CARR = {'akagi': (255, 70, 70), 'kaga': (255, 170, 40), 'soryu': (80, 170, 255), 'hiryu': (120, 255, 255), 'shokaku': (255, 255, 255), 'zuikaku': (230, 150, 255)}
T = lambda s: sum(int(p) * m for p, m in zip(s.split(':'), (3600, 60, 1)))

def view(base, x0, x1, z0, z1, scale):
    im, (X0, X1, Z0, Z1) = base; W, H = im.size
    px = lambda x: (x - X0) / (X1 - X0) * W; pz = lambda z: (z - Z0) / (Z1 - Z0) * H
    c = im.crop((int(px(x0)), int(pz(z0)), int(px(x1)), int(pz(z1)))).resize((int((x1 - x0) * scale), int((z1 - z0) * scale)), Image.LANCZOS)
    c = Image.blend(c, Image.new('RGB', c.size, (0, 0, 0)), 0.25)
    return c, (lambda x, z: ((x - x0) * scale, (z - z0) * scale)), (x0, x1, z0, z1)

def tracks(d, f, box, t0, t1, color, maxalt=1e9, width=1, sel=None):
    x0, x1, z0, z1 = box
    for tr in D['tracks']:
        if sel and not sel(tr): continue
        col = color(tr); seg = []
        for x, z, y, t in tr['pts']:
            if t0 <= t <= t1 and x0 <= x <= x1 and z0 <= z <= z1 and y <= maxalt: seg.append(f(x, z))
            else:
                if len(seg) > 1: d.line(seg, fill=col, width=width)
                seg = []
        if len(seg) > 1: d.line(seg, fill=col, width=width)

def ships(d, f, path):
    for sh in json.load(open(path)):
        h = math.radians(sh['h']); fx, fz, rx, rz = math.sin(h), -math.cos(h), math.cos(h), math.sin(h); L, B = sh['L'] / 2, sh['B'] / 2
        d.polygon([f(sh['x'] + fx * a * L + rx * b * B, sh['z'] + fz * a * L + rz * b * B) for a, b in [(1, 0), (0.7, 1), (-1, 1), (-1, -1), (0.7, -1)]], outline=(255, 255, 0) if sh['type'] == 'BB' else (150, 200, 200))

def field(d, f, base, box):
    for r in inst['parkingRows']:
        if r['base'] != base: continue
        h = math.radians(r['headingDeg']); L = max(r['length'], 30) / 2
        d.line([f(r['x'] - math.sin(h) * L, r['z'] + math.cos(h) * L), f(r['x'] + math.sin(h) * L, r['z'] - math.cos(h) * L)], fill=(255, 255, 255), width=3)
    for t in inst['targets']:
        if not (box[0] <= t['x'] <= box[1] and box[2] <= t['z'] <= box[3]) or t['kind'] not in ('hangar', 'barracks'): continue
        h = math.radians(t.get('headingDeg', 0)); fx, fz, rx, rz = math.sin(h), -math.cos(h), math.cos(h), math.sin(h); L, B = t['length'] / 2, t['width'] / 2
        d.polygon([f(t['x'] + fx * a * L + rx * b * B, t['z'] + fz * a * L + rz * b * B) for a, b in [(1, 1), (-1, 1), (-1, -1), (1, -1)]], outline=(255, 200, 0))
    for s in D['strafes']:
        if box[0] <= s['p0'][0] <= box[1] and box[2] <= s['p0'][1] <= box[3]: d.line([f(*s['p0']), f(*s['p1'])], fill=(255, 60, 60), width=2)
    for i in D['impacts']:
        if box[0] <= i['x'] <= box[1] and box[2] <= i['z'] <= box[3] and i['kind'].startswith('bomb'):
            p = f(i['x'], i['z']); d.ellipse([p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4], outline=(255, 0, 255), width=2)

# 1. whole route: island + north shore
c, f, box = view(ISL, -40960, 40960, -45568, 19968, 0.02)
d = ImageDraw.Draw(c)
tracks(d, f, box, T('07:20:00'), T('08:55:00'), lambda tr: ROLE.get(tr['role'], (255, 255, 255)))
for g in D['research']:
    for x, z in g['route']:
        if box[0] <= x <= box[1] and box[2] <= z <= box[3]: p = f(x, z); d.ellipse([p[0] - 3, p[1] - 3, p[0] + 3, p[1] + 3], outline=(255, 255, 255))
d.text((10, 10), 'first wave 07:20-08:55: level (yellow) torpedo (red) dive (cyan) fighters (green); circles = researched way-points', fill=(255, 255, 255))
c.save(os.path.join(out, 'route_island.png'))
# 2. harbor: torpedo runs by carrier
sp = os.path.join(out, '..', 'ships0755.json')
c, f, box = view(HAR, -2600, 3400, -2000, 5200, 0.25)
d = ImageDraw.Draw(c)
if os.path.exists(sp): ships(d, f, sp)
tracks(d, f, box, T('07:52:00'), T('08:06:30'), lambda tr: CARR[tr['unit']], maxalt=400, sel=lambda tr: tr['role'] == 'torpedo')
for o in D['ordnance']:
    if o['kind'] != 'torpedo': continue
    a, w, b = f(*o['p0']), f(*o['pw']), f(*o['p1'])
    d.line([w, b], fill=(255, 255, 255) if o['result'] != 'hit' else (255, 0, 255), width=2)
    d.ellipse([a[0] - 4, a[1] - 4, a[0] + 4, a[1] + 4], outline=CARR.get(o['unit'], (255, 255, 255)), width=2)
for i in D['impacts']:
    if i['kind'] == 'aircraft_crash' and box[0] <= i['x'] <= box[1] and box[2] <= i['z'] <= box[3]: p = f(i['x'], i['z']); d.line([p[0] - 7, p[1] - 7, p[0] + 7, p[1] + 7], fill=(255, 0, 0), width=3); d.line([p[0] - 7, p[1] + 7, p[0] + 7, p[1] - 7], fill=(255, 0, 0), width=3)
d.text((10, 10), 'torpedo aircraft 07:52-08:06:30 below 400 m: Akagi red, Kaga orange, Soryu blue, Hiryu cyan; circle = release, magenta = hit, white = miss, X = crash', fill=(255, 255, 255))
c.save(os.path.join(out, 'harbor_torpedo.png'))
# 2b. Battleship Row close-up incl. level bombs
c, f, box = view(HAR, -700, 2100, -700, 1900, 0.5)
d = ImageDraw.Draw(c)
if os.path.exists(sp): ships(d, f, sp)
tracks(d, f, box, T('07:55:00'), T('08:06:30'), lambda tr: CARR[tr['unit']], maxalt=400, sel=lambda tr: tr['role'] == 'torpedo')
for o in D['ordnance']:
    if o['kind'] == 'torpedo': d.line([f(*o['pw']), f(*o['p1'])], fill=(255, 255, 255) if o['result'] != 'hit' else (255, 0, 255), width=2); a = f(*o['p0']); d.ellipse([a[0] - 4, a[1] - 4, a[0] + 4, a[1] + 4], outline=CARR.get(o['unit'], (255, 255, 255)), width=2)
    elif o['kind'] == 'bomb800': p = f(*o['p1']); col = (255, 255, 0) if o['result'] in ('hit', 'dud') else (120, 220, 255); d.ellipse([p[0] - 5, p[1] - 5, p[0] + 5, p[1] + 5], outline=col, width=2)
d.text((10, 10), 'Battleship Row: torpedo tracks and 800 kg bombs (yellow = hit, light blue = near miss / miss)', fill=(255, 255, 255))
c.save(os.path.join(out, 'battleship_row.png'))
# 3. airfields
for name, base, (x0, x1, z0, z1), sc in [('wheeler', 'wheeler_field', (-11500, -5500, -16000, -10500), 0.2), ('hickam', 'hickam_field', (-2200, 2800, 1800, 6400), 0.25), ('kaneohe', 'kaneohe_nas', (16500, 23500, -12000, -5500), 0.17), ('ewa', 'ewa_mcas', (-12000, -6000, 1500, 7000), 0.2), ('ford', 'ford_island_nas', (-1700, 1300, -700, 2100), 0.4)]:
    c, f, box = view(HAR if base in ('hickam_field', 'ford_island_nas') else ISL, x0, x1, z0, z1, sc)
    d = ImageDraw.Draw(c)
    tracks(d, f, box, T('07:44:00'), T('08:32:00'), lambda tr: ROLE.get(tr['role'], (255, 255, 255)), maxalt=1500, sel=lambda tr: tr['role'] in ('dive_bomber', 'fighter'))
    field(d, f, base, box)
    d.text((10, 10), f'{name}: dive bombers (cyan) and fighters (green) below 1,500 m 07:44-08:32; white = parking rows, red = strafing lines, magenta = bombs', fill=(255, 255, 255))
    c.save(os.path.join(out, f'{name}.png'))
print('plots written to', out)
