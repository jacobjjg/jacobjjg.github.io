#!/usr/bin/env python3
"""maps.py - the film's animated maps, drawn from the same terrain the scenes are built on.

  python3 omaha-beach/tools/maps.py --map beach|drift|breach --out DIR [--seconds 20] [--res 960x540] [--prefix m06]
                                    [--still 1]     (one frame, the finished map, instead of the sequence)

  beach    the four miles of beach: sectors, draws, strongpoints (scene 1)
  drift    where the first wave was to land and where it landed (scene 6)
  breach   where the bluff was climbed between the strongpoints (scene 10)

North is up; the sea is at the top.  Heights and the shore line come from film/map_height.npy and
film/map_data.json (written from blender/lib/world.py's terrain model); sector limits are the research's
approximate longitudes (defences.json beach_sectors, low confidence), landing places from assault.json waves.
Writes DIR/<prefix>_####.png at 24 fps.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FILM = os.path.join(HERE, '..', 'film')
SS = 2                                                     # supersampling
CREAM, RED, INK, PALE = (236, 228, 205), (196, 52, 40), (24, 24, 22), (205, 200, 180)
# first wave, 06:30-06:40: (unit, planned s, actual s) in metres along the shore (0 = Les Moulins draw, + east)
FIRST_WAVE = [('C/2 Rangers', -2150, -2260), ('A/116', -1830, -1830), ('G/116', -1036, 150), ('F/116', -316, -40),
              ('E/116', 310, 2350), ('E/16', 1150, 2760), ('F/16', 2050, 2900), ('I/16', 2750, 3120),
              ('L/16', 3050, 3480)]
BREACHES = [('C/116, 5th Rangers', -1150, '07:50'), ('E/16: Lt Spalding', 1960, '07:30'), ('G/16', 2150, '08:00'),
            ('3rd Bn, 116th', 420, '08:30'), ('L/16', 3420, '08:20')]


def font(size, bold=True):
    for p in ('/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf' if bold else '',
              '/System/Library/Fonts/Helvetica.ttc', '/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf',
              '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if p and os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:                              # noqa
                pass
    return ImageFont.load_default()


class Map:
    def __init__(self, W, H):
        self.W, self.H = W * SS, H * SS
        self.D = json.load(open(os.path.join(FILM, 'map_data.json')))
        z = np.load(os.path.join(FILM, 'map_height.npy')).astype(np.float32)
        g = self.D['grid']
        self.x0, self.x1 = -2950.0, 4350.0
        self.mpp = (self.x1 - self.x0) / self.W                         # metres a pixel
        self.ytop = 2380.0
        # the height grid, resampled to the frame
        xs = (self.x0 + (np.arange(self.W) + 0.5) * self.mpp - g['x0']) / g['step']
        ys = (self.ytop - (np.arange(self.H) + 0.5) * self.mpp - g['y0']) / g['step']
        zi = Image.fromarray(z).transform((self.W, self.H), Image.AFFINE,
                                          (self.mpp / g['step'], 0, xs[0] - 0.0, 0, -self.mpp / g['step'], ys[0]),
                                          resample=Image.BICUBIC)
        self.z = np.asarray(zi, dtype=np.float32)
        self.shore = np.array(self.D['shore'])
        self.s = np.array(self.D['s'])
        self.base = self._base()

    def px(self, x, y):
        return (x - self.x0) / self.mpp, (self.ytop - y) / self.mpp

    def at_s(self, s, d=0.0):
        """Map pixel of shore position s, d metres seaward of the shingle line."""
        x = float(np.interp(s, self.s, self.shore[:, 0]))
        y = float(np.interp(s, self.s, self.shore[:, 1]))
        i = int(np.clip(np.searchsorted(self.s, s), 1, len(self.s) - 1))
        t = self.shore[i] - self.shore[i - 1]
        t = t / (np.hypot(*t) or 1.0)
        n = np.array([-t[1], t[0]])                                     # seaward (north-ish) normal
        if n[1] < 0:
            n = -n
        return self.px(x + n[0] * d, y + n[1] * d)

    def _base(self):
        z = self.z
        gy, gx = np.gradient(z, self.mpp)
        shade = np.clip(0.5 + 2.2 * (-gx * 0.6 + gy * 0.7), 0.0, 1.0)   # light from the north-west
        land = np.stack([np.interp(z, [2, 12, 45, 70], c) for c in ([98, 104, 112, 124], [102, 108, 108, 116],
                                                                    [78, 80, 76, 84])], -1)
        land = land * (0.55 + 0.6 * shade[..., None])
        sand = np.array([176, 163, 134], np.float32) * (0.9 + 0.2 * shade[..., None])
        sea = np.stack([np.interp(z, [-18, -6, -2.2], c) for c in ([30, 44, 62], [40, 54, 70], [48, 60, 74])], -1)
        img = np.where((z < -2.2)[..., None], sea, np.where((z < 3.4)[..., None], sand, land))
        rs = np.random.default_rng(3)
        img = img + rs.normal(0, 2.2, img.shape[:2])[..., None]         # paper grain
        im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8 * SS))
        d = ImageDraw.Draw(im)
        d.line([self.px(x, y) for x, y in self.shore], fill=(60, 56, 46), width=SS)      # the shingle line
        v = Image.new('L', (self.W, self.H), 0)                         # vignette
        ImageDraw.Draw(v).ellipse((-self.W * 0.25, -self.H * 0.35, self.W * 1.25, self.H * 1.35), fill=255)
        v = v.filter(ImageFilter.GaussianBlur(self.W * 0.12))
        dark = Image.new('RGB', (self.W, self.H), (10, 12, 14))
        return Image.composite(im, dark, v)

    # ------------------------------------------------------------------------------------------- overlays
    def text(self, d, xy, s, size, fill, anchor='mm', alpha=1.0, shadow=True):
        f = font(int(size * SS))
        a = int(255 * max(0.0, min(1.0, alpha)))
        if a <= 0:
            return
        if shadow:
            d.text((xy[0] + SS, xy[1] + SS), s, font=f, fill=(0, 0, 0, int(a * 0.7)), anchor=anchor)
        d.text(xy, s, font=f, fill=fill + (a,), anchor=anchor)

    def sectors(self, d, alpha):
        a = int(255 * alpha)
        for name, (s0, s1) in self.D['sectors'].items():
            for s in (s0, s1):
                d.line([self.at_s(s, 60), self.at_s(s, 420)], fill=CREAM + (int(a * 0.55),), width=SS)
            if name == 'Charlie':
                s0 = -2600
            self.text(d, self.at_s(0.5 * (s0 + s1), 330), name.upper(), 9.5 if s1 - s0 < 800 else 12, CREAM, alpha=alpha)

    def strongpoints(self, d, alpha, labels=True):
        a = int(255 * alpha)
        for k, (x, y) in self.D['strongpoints'].items():
            px, py = self.px(x, y)
            r = 3.2 * SS
            d.rectangle((px - r, py - r, px + r, py + r), fill=INK + (a,), outline=RED + (a,), width=SS)
            if labels and px > 30 * SS:
                self.text(d, (px, py - 6 * SS), k, 8, PALE, anchor='mb', alpha=alpha)

    def draws(self, d, alpha):
        for k, (x, y, name) in self.D['draws'].items():
            px, py = self.px(x, y)
            self.text(d, (px, py + 50 * SS), f'{k}  {name.split(" (")[0]}', 10, CREAM, anchor='mt', alpha=alpha * 0.9)

    def arrow(self, d, p0, p1, frac, fill, width=2.4, dash=None, bend=0.0, alpha=1.0):
        """An arrow from p0 to p1 drawn up to frac of its length; bend = sideways bulge as a share of the length."""
        if frac <= 0:
            return
        a = int(255 * alpha)
        n = 40
        pts = []
        for i in range(n + 1):
            u = i / n
            bx = math.sin(u * math.pi) * bend * abs(p1[1] - p0[1])
            pts.append((p0[0] + (p1[0] - p0[0]) * u ** (1.6 if bend else 1.0) + 0 * bx, p0[1] + (p1[1] - p0[1]) * u))
        m = max(2, int(n * min(1.0, frac)))
        pts = pts[:m + 1]
        w = int(width * SS)
        if dash:
            for i in range(0, len(pts) - 1, 2):
                d.line(pts[i:i + 2], fill=fill + (a,), width=w)
        else:
            d.line(pts, fill=fill + (a,), width=w, joint='curve')
        if frac >= 1.0:
            (xa, ya), (xb, yb) = pts[-3], pts[-1]
            ang = math.atan2(yb - ya, xb - xa)
            L = 11 * SS
            d.polygon([(xb, yb), (xb - L * math.cos(ang - 0.42), yb - L * math.sin(ang - 0.42)),
                       (xb - L * math.cos(ang + 0.42), yb - L * math.sin(ang + 0.42))], fill=fill + (a,))

    def frame(self, kind, t, T):
        """The map at second t of T."""
        im = self.base.copy().convert('RGBA')
        ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        ramp = lambda a, b: max(0.0, min(1.0, (t - a) / max(1e-6, b - a)))
        self.sectors(d, ramp(0.3, 1.5))
        top = 0.0
        if kind == 'beach':
            self.draws(d, ramp(2.0, 3.2))
            self.strongpoints(d, ramp(4.0, 5.5))
            self.text(d, (40 * SS, self.H - 38 * SS), 'OMAHA BEACH   -   five draws, fifteen strongpoints', 15, CREAM,
                      anchor='lm', alpha=ramp(1.0, 2.2))
        elif kind == 'drift':
            self.strongpoints(d, 0.55 * ramp(0.6, 1.8), labels=False)
            t1, t2 = 0.36 * T, 0.5 * T
            for k, (unit, sp, sa) in enumerate(FIRST_WAVE):
                p_sea = self.at_s(sp, 1150)
                self.arrow(d, p_sea, self.at_s(sp, 70), ramp(1.5 + 0.1 * k, t1 - 0.5), CREAM, width=1.6, dash=True,
                           alpha=1.0 - 0.45 * ramp(t2, t2 + 1.5))
                fr = ramp(t2 + 0.25 * k, t2 + 3.2 + 0.25 * k)
                self.arrow(d, p_sea, self.at_s(sa, 70), fr, RED, width=3.0, bend=0.3)
                pe = self.at_s(sa, 70)
                pl = self.at_s(sa, -150 - 95 * (k % 2))
                self.text(d, pl, unit, 10, CREAM, alpha=ramp(t2 + 3.0, t2 + 4.2))
            self.text(d, (40 * SS, 34 * SS), 'THE PLAN', 15, CREAM, anchor='lm', alpha=ramp(1.2, 2.2) * (1 - ramp(t2, t2 + 1)))
            self.text(d, (40 * SS, 34 * SS), 'THE LANDING, 06:30', 15, RED, anchor='lm', alpha=ramp(t2 + 0.5, t2 + 1.5))
            self.text(d, (40 * SS, 56 * SS), 'wind and a three-knot current set the boats east', 10.5, PALE, anchor='lm',
                      alpha=ramp(t2 + 2.5, t2 + 3.5))
        elif kind == 'breach':
            self.strongpoints(d, ramp(0.5, 1.5))
            for k, (unit, s, hh) in enumerate(BREACHES):
                a0 = 2.0 + k * 1.6
                p0, p1 = self.at_s(s, 40), self.at_s(s, -420)
                self.arrow(d, p0, p1, ramp(a0, a0 + 1.6), RED, width=3.2)
                self.text(d, (p1[0], p1[1] + 12 * SS), f'{unit}  {hh}', 10, CREAM, alpha=ramp(a0 + 0.3, a0 + 1.3))
            self.text(d, (40 * SS, self.H - 38 * SS), 'BETWEEN THE STRONGPOINTS, UP THE BLUFF', 15, CREAM, anchor='lm',
                      alpha=ramp(1.0, 2.2))
        im = Image.alpha_composite(im, ov).convert('RGB')
        im = im.resize((self.W // SS, self.H // SS), Image.LANCZOS)
        fade = min(1.0, t / 0.7, (T - t) / 0.7)                          # in and out of black
        if fade < 1.0:
            im = Image.blend(Image.new('RGB', im.size, (0, 0, 0)), im, max(0.0, fade))
        return im


def main():
    a = sys.argv[1:]
    kw = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith('--')}
    W, H = (int(v) for v in kw.get('res', '960x540').split('x'))
    T = float(kw.get('seconds', 20))
    out, pre, kind = kw['out'], kw.get('prefix', 'map'), kw.get('map', 'drift')
    os.makedirs(out, exist_ok=True)
    m = Map(W, H)
    if kw.get('still'):
        p = os.path.join(out, f'{pre}_still.png')
        m.frame(kind, T - 1.0, T).save(p)
        print('map', p)
        return
    n = int(round(T * 24))
    for f in range(n):
        p = os.path.join(out, f'{pre}_{f + 1:04d}.png')
        if not os.path.exists(p):
            m.frame(kind, f / 24.0, T).save(p)
    print('map', out, n, 'frames')


if __name__ == '__main__':
    main()
