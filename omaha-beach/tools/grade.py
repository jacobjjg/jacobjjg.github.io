#!/usr/bin/env python3
"""grade.py - the film look of the Omaha Beach shots, applied to rendered frames (PNG in, PNG out).

  python3 omaha-beach/tools/grade.py IN.png OUT.png [--seed N] [--look beach] [--k v ...]
  python3 omaha-beach/tools/grade.py --dir IN_DIR OUT_DIR          # a sequence; grain is re-seeded per frame

The look is measured off reference frames of a 1998 war film's landing sequence (see omaha-beach/LOOK.md):
bleach-bypass contrast, about 60 % of the colour taken out, a cold blue-grey balance with only fire, blood and
rust keeping their warmth, lifted milky blacks, a soft shoulder, halation round bright edges, coarse grain.
Reference statistics (display values): luminance p10 0.11 / p50 0.30-0.37 / p90 0.67-0.76, mean saturation 0.14-0.20,
mean rgb about (0.36, 0.39, 0.42).

Needs numpy and Pillow only.  Renders should come in neutral (AgX / Standard, no look), exposed for the mid-greys.
"""
import os, sys, glob
import numpy as np
from PIL import Image

LOOKS = {
    'beach': dict(desat=0.58, bypass=0.45, lift=0.035, gain=1.0, gamma=1.0, contrast=1.18, pivot=0.36,
                  shadow_tint=(0.90, 1.00, 1.12), mid_tint=(0.97, 1.00, 1.05), high_tint=(1.00, 1.01, 1.03),
                  warm_keep=0.75, shoulder=0.82, halation=0.22, halation_r=0.012, bloom=0.10,
                  grain=0.055, grain_size=1.6, soften=0.35, vignette=0.22, weave=0.0, target_p50=None),
}


def _blur(a, r):
    """Gaussian blur of a float HxWxC array (radius in pixels): numpy only, done at reduced size for big radii."""
    h, w = a.shape[:2]
    f = max(1, int(r / 2.5))
    out = np.empty_like(a)
    rr = r / f
    n = max(1, int(rr * 3))
    k = np.exp(-0.5 * (np.arange(-n, n + 1) / max(rr, 1e-3)) ** 2)
    k /= k.sum()
    for c in range(a.shape[2]):
        ch = a[..., c].astype(np.float32)
        if f > 1:
            ch = np.asarray(Image.fromarray(ch, 'F').resize((max(1, w // f), max(1, h // f)), Image.BOX))
        ch = np.pad(ch, ((n, n), (n, n)), mode='edge')
        ch = np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 0, ch)
        ch = np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 1, ch)
        if f > 1:
            ch = np.asarray(Image.fromarray(ch.astype(np.float32), 'F').resize((w, h), Image.BICUBIC))
        out[..., c] = ch
    return out


def grade(img, look='beach', seed=0, **over):
    """img: float array HxWx3 in display space (0-1).  Returns the graded float array."""
    L = dict(LOOKS[look]); L.update(over)
    a = np.clip(img.astype(np.float64), 0, 1)
    h, w = a.shape[:2]
    lum = (a @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    if L['target_p50']:                                   # optional exposure match on the median
        p = np.percentile(lum, 50)
        if p > 1e-4:
            a = np.clip(a * (L['target_p50'] / p), 0, 1)
            lum = (a @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    # 1. take the colour out, but keep warm saturated things (fire, blood, rust) more than the rest
    warm = np.clip((a[..., 0:1] - np.maximum(a[..., 1:2], a[..., 2:3])) * 4.0, 0, 1)
    d = L['desat'] * (1.0 - L['warm_keep'] * warm)
    a = a + (lum - a) * d
    # 2. bleach bypass: overlay the luminance on the picture
    ov = np.where(a < 0.5, 2 * a * lum, 1 - 2 * (1 - a) * (1 - lum))
    a = a + (ov - a) * L['bypass']
    # 3. contrast about the pivot, gain / gamma
    a = np.clip(a, 0, None) ** L['gamma'] * L['gain']
    a = L['pivot'] + (a - L['pivot']) * L['contrast']
    # 4. split tone: cold shadows, near-neutral highlights
    lum = np.clip((a @ np.array([0.2126, 0.7152, 0.0722]))[..., None], 0, 1)
    ws = np.clip(1 - lum / 0.45, 0, 1) ** 1.2
    wh = np.clip((lum - 0.55) / 0.45, 0, 1)
    wm = 1 - ws - wh
    tint = ws * np.array(L['shadow_tint']) + wm * np.array(L['mid_tint']) + wh * np.array(L['high_tint'])
    a = a * tint
    # 5. milky blacks and a soft shoulder
    a = L['lift'] + a * (1 - L['lift'])
    s = L['shoulder']
    hi = a > s
    a = np.where(hi, s + (1 - s) * np.tanh((a - s) / (1 - s)), a)
    a = np.clip(a, 0, 1)
    # 6. halation (red-orange glow round bright edges) and a little bloom
    if L['halation'] > 0 or L['bloom'] > 0:
        bright = np.clip((a - 0.72) / 0.28, 0, 1)
        g = _blur(bright, max(1.0, L['halation_r'] * w))
        a = a + g * np.array([1.0, 0.45, 0.25]) * L['halation'] * 0.6
        a = a + _blur(bright, max(1.0, 0.004 * w)) * L['bloom']
    # 7. slight softening (stripped lens coatings, film stock): mix with a small blur
    if L['soften'] > 0:
        a = a + (_blur(np.clip(a, 0, 1), max(0.6, 0.0009 * w)) - a) * L['soften']
    # 8. vignette
    if L['vignette'] > 0:
        yy, xx = np.mgrid[0:h, 0:w]
        r2 = ((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2
        a = a * (1 - L['vignette'] * np.clip(r2 / 2.0, 0, 1) ** 1.5)[..., None]
    # 9. grain: coarse, mostly luminance, strongest in the mid-tones
    if L['grain'] > 0:
        rng = np.random.default_rng(seed)
        gs = max(1.0, L['grain_size'] * w / 1920.0)
        gh, gw = int(h / gs) + 2, int(w / gs) + 2
        n = rng.normal(0, 1, (gh, gw)).astype(np.float32)
        n = np.asarray(Image.fromarray(n, 'F').resize((w, h), Image.BICUBIC), dtype=np.float64)
        n2 = rng.normal(0, 1, (h, w))
        n = 0.75 * n + 0.45 * n2
        lum = np.clip((a @ np.array([0.2126, 0.7152, 0.0722])), 0, 1)
        amp = L['grain'] * (0.45 + 1.1 * np.sqrt(np.clip(lum * (1 - lum) * 4, 0, 1)))
        col = rng.normal(0, 1, (h, w, 3)) * 0.25
        a = a + (n[..., None] + col) * amp[..., None]
    return np.clip(a, 0, 1)


def load(path):
    return np.asarray(Image.open(path).convert('RGB'), dtype=np.float64) / 255.0


def save(a, path):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


def stats(a):
    lum = a @ np.array([0.2126, 0.7152, 0.0722])
    mx, mn = a.max(2), a.min(2)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0)
    p = np.percentile(lum, [1, 10, 50, 90, 99])
    return dict(p=[round(float(x), 3) for x in p], rgb=[round(float(x), 3) for x in a.reshape(-1, 3).mean(0)],
                sat=round(float(sat.mean()), 3))


def main():
    A = sys.argv[1:]
    kw, pos, i = {}, [], 0
    while i < len(A):                      # every --key takes one value
        if A[i].startswith('--'):
            kw[A[i][2:]] = A[i + 1]
            i += 2
        else:
            pos.append(A[i])
            i += 1
    look = kw.pop('look', 'beach')
    seed = int(kw.pop('seed', 0))
    as_dir = kw.pop('dir', None)
    over = {}
    for k, v in kw.items():
        over[k] = tuple(float(x) for x in v.split(',')) if ',' in v else float(v)
    if as_dir is not None:                 # --dir IN_DIR OUT_DIR
        src, dst = as_dir, pos[0]
        os.makedirs(dst, exist_ok=True)
        for n, f in enumerate(sorted(glob.glob(os.path.join(src, '*.png')))):
            save(grade(load(f), look, seed + n, **over), os.path.join(dst, os.path.basename(f)))
        return
    out = grade(load(pos[0]), look, seed, **over)
    save(out, pos[1])
    print(stats(out))


if __name__ == '__main__':
    main()
