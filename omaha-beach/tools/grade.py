#!/usr/bin/env python3
"""grade.py - the film look of the Omaha Beach shots, applied to rendered frames (PNG in, PNG out).

  python3 omaha-beach/tools/grade.py IN.png OUT.png [--look beach|smoke] [--seed N] [--k v ...]
  python3 omaha-beach/tools/grade.py --dir IN_DIR OUT_DIR [--look ...]      # a sequence; frame n gets seed + n
  python3 omaha-beach/tools/grade.py IN.png OUT.png --stats 1 [--ref REF.jpg]
          prints tone percentiles, saturation, mean colour, the colour of shadows / mids / highlights (relative to
          green) and the grain measured in flat areas - for the frame as rendered, as graded and for the reference
  any look parameter can be overridden:  --grain 0.03 --desat 0.4 --shadow_tint 1.03,1,0.95 --weave 1 --flicker 0.012

The look is measured off reference frames of a 1998 war film's landing sequence (see omaha-beach/LOOK.md):
bleach-bypass contrast, most of the colour taken out with fire, blood, rust and olive keeping some warmth, a cold
blue-grey balance in the mid-tones and highlights over neutral, slightly warm, milky blacks, a soft shoulder,
halation round small bright sources (fire, flashes, tracers - not the sky), coarse grain.
Reference statistics (display values, eight stills): luminance p1 0.00-0.05 / p10 0.09-0.12 / p50 0.29-0.37 on the
beach (0.6-0.8 when sky or sea fills the frame) / p90 0.67-0.90, mean saturation 0.13-0.20; colour relative to green:
shadows (darkest 15 %) R 0.97-1.17, B 0.87-1.08 - neutral to warm, NOT blue; mid-tones R 0.92-0.99, B 1.05-1.11;
highlights R 0.90-0.97, B 1.00-1.06; grain (std of the luminance residual in flat areas at 1280 px) 0.004-0.018.

Round 2 check against real renders (six neutral frames of the round-2 set beside six reference stills): the first
version had three faults - grain 3-4 times too strong (0.042-0.050 measured) and one pixel wide at every size, blue
shadows where the references have neutral-warm ones, and so much desaturation on top of renders that are already
grey (saturation 0.05-0.11 as rendered) that rust, olive and sand all came out the same blue-grey.  Fixed then.

Round 2b (the reviewer's measurements on the effect frames) - what changed and why:
  * HIGHLIGHTS.  Halation and bloom were a glow over every pixel above 0.72, so a flat bright sky lifted itself:
    10-26 % of a frame came out over 0.95 and fire had nothing to be brighter than.  The glow's source is now what
    is brighter than its own wide surroundings (a pixel over glow_thr minus 1.6 x its blur over 6 % of the frame
    width) - fire, a muzzle flash, a tracer, a glint - and the shoulder (now from 0.72) is applied AFTER the glow.
    Measured on six effect frames: an overcast sky rendered at 0.70-0.73 lands at 0.84-0.86, p99 0.84-0.91, nothing
    over 0.95 in a frame without fire; highlight R/G 0.925-0.946 (stills 0.90-0.975).
  * SHADOWS.  The shadow weight was 'below 0.30'; a frame of pale water has nothing below 0.30, so its darkest
    quarter got the cold mid-tone tint and came out blue (R/G 0.84-0.92).  The weight is now relative to the frame
    (full below its 25th percentile, none above its median, both clamped), cold shadows are pulled toward neutral
    first (shadow_neutral; warm ones - rust, olive, blood - are left alone) and then tinted slightly warm.  The
    darkest quarter now measures R/G 0.93-1.00, B/G 0.99-1.06 on water frames and stays warm where there are men
    and steel.  (The two percentiles are per frame: they move smoothly in a shot, but a hard cut inside a
    sequence graded with --dir is graded per frame, as it should be.)
  * COLOUR.  desat 0.26 -> 0.15: the renders still carry little colour of their own.
  * GRAIN.  One amplitude at every size (it used to be halved below one pixel, so the 640 px previews everybody
    judges showed less than half of the final grain): 0.016 at 640, 0.019 at 1920 and 3840 by stats_full's measure
    (stills: 0.004-0.018).

Grain is a property of the film, not of the pixel grid: its size is given in pixels at 1920 wide and scales with
the frame (1.6 px at 1920, 3.2 px at 3840; at 640 it is one pixel), two octaves, mostly luminance, strongest in
the mid-tones, new for every frame (seeded by seed + frame; frame-to-frame correlation 0.00).
Speed: float32 throughout, blurs at reduced size, no per-row Python loops - see the README of fx.py / the round
report for timings (about 0.15 s at 640x360, 1.2 s at 1920x1080, 4-6 s at 3840x2160 on 4 shared CPU cores).

Needs numpy and Pillow only.  Renders should come in neutral (AgX, no look), exposed for the mid-greys.
8-bit in, 8-bit out (the grain dithers the steps away).
"""
import os, sys, glob, re, math, zlib
import numpy as np
from PIL import Image

LOOKS = {
    # the beach under the overcast (references R1-R5)
    'beach': dict(desat=0.15, warm_keep=0.85, bypass=0.45, lift=0.030, gain=1.0, gamma=1.0, contrast=1.20,
                  pivot=0.36, shadow_tint=(1.02, 1.00, 0.97), shadow_neutral=0.85, mid_tint=(0.955, 1.00, 1.065),
                  high_tint=(0.935, 1.00, 1.04), shoulder=0.72, glow_thr=0.90, halation=0.30, halation_r=0.012,
                  bloom=0.14, grain=0.018, grain_size=1.6, grain_color=0.20, soften=0.35, vignette=0.22, weave=0.0,
                  flicker=0.0, target_p50=None),
    # inside drifting smoke (reference spr017: p1 0.24 / p10 0.37 / p50 0.68 / p90 0.79, saturation 0.10): the
    # blacks lifted to a pale grey, the whites held under 0.87, low contrast, little colour, more bloom
    'smoke': dict(desat=0.45, warm_keep=0.6, bypass=0.25, lift=0.18, gain=0.86, gamma=1.0, contrast=1.25,
                  pivot=0.62, shadow_tint=(0.99, 1.00, 1.06), shadow_neutral=0.0, mid_tint=(0.95, 1.00, 1.05),
                  high_tint=(0.97, 1.00, 1.03), shoulder=0.80, glow_thr=0.88, halation=0.20, halation_r=0.016, bloom=0.25,
                  grain=0.024, grain_size=1.7, grain_color=0.20, soften=0.55, vignette=0.14, weave=0.0, flicker=0.0,
                  target_p50=None),
}
LUMA = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def _gauss1(a, r, axis):
    n = max(1, int(math.ceil(r * 3)))
    k = np.exp(-0.5 * (np.arange(-n, n + 1) / max(r, 1e-3)) ** 2).astype(np.float32)
    k /= k.sum()
    pad = [(0, 0)] * a.ndim
    pad[axis] = (n, n)
    p = np.pad(a, pad, mode='edge')
    out = np.zeros_like(a)
    L = a.shape[axis]
    for i, w in enumerate(k):                              # a few shifted adds: no per-row Python loop
        sl = [slice(None)] * a.ndim
        sl[axis] = slice(i, i + L)
        out += w * p[tuple(sl)]
    return out


def _resize(a, size, how):
    """Resize a float32 HxW or HxWxC array with Pillow (per channel, mode F)."""
    if a.ndim == 2:
        return np.asarray(Image.fromarray(a, 'F').resize(size, how), dtype=np.float32)
    return np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(a[..., c]), 'F').resize(size, how),
                                dtype=np.float32) for c in range(a.shape[2])], axis=2)


def _blur(a, r):
    """Gaussian blur of a float32 HxW[xC] array, radius r pixels.  Big radii are done at reduced size (box
    downsample, small blur, bilinear upsample) - the cost no longer grows with the radius or the frame."""
    h, w = a.shape[:2]
    a = a.astype(np.float32, copy=False)
    f = max(1, int(r / 1.5))
    if f > 1:
        small = _resize(a, (max(1, w // f), max(1, h // f)), Image.BOX)
        small = _gauss1(_gauss1(small, r / f, 0), r / f, 1)
        return _resize(small, (w, h), Image.BILINEAR)
    return _gauss1(_gauss1(a, r, 0), r, 1)


def _max3(a):
    """Brightest channel (several times faster than a.max(2) on a 4K frame)."""
    return np.maximum(np.maximum(a[..., 0], a[..., 1]), a[..., 2])


def _wobble(seed, k):
    """Smooth pseudo-random value in -1..1 for frame number 'seed' (channel k): slow sines, so consecutive frames
    are related (gate weave is a drift, not a jump)."""
    return (math.sin(seed * 0.9 + 1.7 * k) + 0.6 * math.sin(seed * 2.3 + 4.1 * k + 1.0)
            + 0.3 * math.sin(seed * 5.1 + 2.9 * k)) / 1.9


def grade(img, look='beach', seed=0, **over):
    """img: float array HxWx3 in display space (0-1).  Returns the graded float32 array.  seed: the frame number
    (grain, weave and flicker are functions of it)."""
    L = dict(LOOKS[look]); L.update(over)
    a = np.clip(np.asarray(img, dtype=np.float32), 0, 1)
    h, w = a.shape[:2]
    # 0. gate weave (the frame drifts a fraction of a pixel in the gate) and exposure flicker - both optional
    if L['weave'] > 0:
        dx = _wobble(seed, 0) * L['weave'] * w / 1920.0 * 0.8
        dy = _wobble(seed, 1) * L['weave'] * w / 1920.0 * 0.5
        im = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
        im = im.transform((w, h), Image.AFFINE, (1, 0, dx, 0, 1, dy), resample=Image.BICUBIC)
        a = np.asarray(im, dtype=np.float32) / 255.0
    if L['flicker'] > 0:
        a = a * np.float32(1.0 + L['flicker'] * _wobble(seed * 7.3 + 11, 2))
    lum = (a @ LUMA)[..., None]
    if L['target_p50']:                                   # optional exposure match on the median
        p = np.percentile(lum[::4, ::4], 50)
        if p > 1e-4:
            a = np.clip(a * np.float32(L['target_p50'] / p), 0, 1)
            lum = (a @ LUMA)[..., None]
    # 1. take the colour out, but keep warm things (fire, blood, rust, olive drab, sand) more than the cold ones
    warm = np.clip((a[..., 0:1] - a[..., 2:3]) * 5.0, 0, 1)
    d = np.float32(L['desat']) * (1.0 - np.float32(L['warm_keep']) * warm)
    a = a + (lum - a) * d
    # 2. bleach bypass: overlay the luminance on the picture
    ov = np.where(a < 0.5, 2 * a * lum, 1 - 2 * (1 - a) * (1 - lum))
    a = a + (ov - a) * np.float32(L['bypass'])
    # 3. contrast about the pivot, gain / gamma
    if L['gamma'] != 1.0:
        a = np.clip(a, 0, None) ** np.float32(L['gamma'])
    a = a * np.float32(L['gain'])
    a = np.float32(L['pivot']) + (a - np.float32(L['pivot'])) * np.float32(L['contrast'])
    # 4. split tone: neutral-warm shadows, cold mid-tones, cold-cyan highlights (measured on the references).
    #    The shadow weight is relative to the frame: 'shadows' are what lies below about its 25th percentile, not
    #    below a fixed 0.30 - a frame of pale water has shadows too (review 2: on water frames the darkest quarter
    #    came out blue, R/G 0.84-0.92, where the stills are neutral to warm).  shadow_neutral pulls the colour of
    #    those shadows toward a neutral grey first (the renders' dark water and wet sand come in blue), then the
    #    shadow tint warms them.
    lum = np.clip((a @ LUMA)[..., None], 0, 1)
    p25, p50 = (float(v) for v in np.percentile(lum[::4, ::4], [25, 50]))
    lo = min(0.45, max(0.14, p25))                         # full shadow weight below this ...
    hi = min(0.62, max(p50, lo + 0.10))                    # ... none above this
    ws = np.clip((np.float32(hi) - lum) / np.float32(hi - lo), 0, 1)
    if L.get('shadow_neutral', 0) > 0:                     # cold shadows only: rust, olive, blood keep their hue
        cold = np.clip((a[..., 2:3] - a[..., 0:1]) / (lum + 0.02) * 8.0, 0, 1)   # relative: dark blues count too
        a = a + (lum - a) * (ws * cold * np.float32(L['shadow_neutral']))
    wh = np.clip((lum - 0.55) / 0.40, 0, 1) * (1 - ws)
    wm = np.clip(1 - ws - wh, 0, 1)
    tint = ws * np.array(L['shadow_tint'], np.float32) + wm * np.array(L['mid_tint'], np.float32) \
        + wh * np.array(L['high_tint'], np.float32)
    a = a * tint
    # 5. milky blacks
    a = np.float32(L['lift']) + np.clip(a, 0, None) * np.float32(1 - L['lift'])
    # 6. halation (red-orange glow round bright edges) and a little bloom - from SMALL bright sources only: the
    #    source is what is brighter than its own wide surroundings (fire, a muzzle flash, a tracer, a glint), so a
    #    flat bright sky or a field of white water does not lift itself (review 2: it did, and clipped 10-26 % of
    #    the frame to paper white).  Added before the shoulder, so the glow cannot clip either.
    if L['halation'] > 0 or L['bloom'] > 0:
        m = _max3(a)
        hot = np.clip((m - np.float32(L['glow_thr'])) / np.float32(0.22), 0, 1)
        src = np.clip(hot - _blur(hot, 0.06 * w) * np.float32(1.6), 0, 1)
        g = _blur(src, max(1.0, L['halation_r'] * w))
        a = a + g[..., None] * (np.array([1.0, 0.45, 0.25], np.float32) * np.float32(L['halation'] * 0.6))
        a = a + _blur(src, max(1.0, 0.004 * w))[..., None] * np.float32(L['bloom'])
    # 6b. the soft shoulder, last of the tone steps
    s = np.float32(L['shoulder'])
    sh = lambda x: np.where(x > s, s + (1 - s) * np.tanh((x - s) / (1 - s)), x)
    # a per-channel shoulder bleaches bright saturated colours (red clips first, green and blue catch up): right
    # for the sky and for white water, wrong for fire - the reference's flames stay deep yellow.  Warm highlights
    # are therefore compressed on their brightest channel only, keeping the ratio of the three.
    m = _max3(a)[..., None]
    warm_hi = np.clip((a[..., 0:1] - a[..., 2:3]) * 3.0, 0, 1) * np.float32(L['warm_keep'])
    a = sh(a) * (1 - warm_hi) + a * (sh(m) / np.maximum(m, 1e-6)) * warm_hi
    a = np.clip(a, 0, 1)
    # 7. slight softening (stripped lens coatings, film stock): mix with a small blur
    if L['soften'] > 0:
        a = a + (_blur(np.clip(a, 0, 1), max(0.6, 0.0009 * w)) - a) * np.float32(L['soften'])
    # 8. vignette
    if L['vignette'] > 0:
        yy = ((np.arange(h, dtype=np.float32) - h / 2) / (h / 2)) ** 2
        xx = ((np.arange(w, dtype=np.float32) - w / 2) / (w / 2)) ** 2
        r2 = yy[:, None] + xx[None, :]
        a = a * (1 - np.float32(L['vignette']) * np.clip(r2 / 2.0, 0, 1) ** 1.5)[..., None]
    # 9. grain
    if L['grain'] > 0:
        a = a + grain_field(h, w, seed, L['grain'], L['grain_size'], L['grain_color'],
                            np.clip(a @ LUMA, 0, 1))
    return np.clip(a, 0, 1)


def grain_field(h, w, seed, amount, size=1.6, color=0.2, lum=None):
    """Film grain for an h x w frame: float32 HxWx3 to add to the picture.  size: grain diameter in pixels at 1920
    wide - it scales with the frame, so a 3840 frame and its 640 preview show the same film.  Below one pixel the
    grain is averaged by the pixel (amplitude x size).  Two octaves; mostly luminance with a little colour; strongest
    in the mid-tones (lum: the picture's luminance, optional).  A new field for every seed (= frame)."""
    rng = np.random.default_rng(int(seed) * 7919 + 13)
    gs = size * w / 1920.0
    out = np.zeros((h, w), np.float32)
    for cell, wgt in ((gs, 0.80), (gs / 2.2, 0.55)):
        k = wgt                                            # (see README: the same amplitude at every size)
        c = max(1.0, cell)
        gh, gw = int(h / c) + 2, int(w / c) + 2
        n = rng.standard_normal((gh, gw), dtype=np.float32)
        if c > 1.0:
            # cubic upsampling smooths the field (std x ~0.7): give that back so the amount means the same
            n = _resize(n, (w, h), Image.BICUBIC) * np.float32(1.0 / 0.72)
        else:
            n = n[:h, :w]
        out += np.float32(k) * n
    amp = np.float32(amount)
    if lum is not None:
        amp = amp * (0.45 + 1.1 * np.sqrt(np.clip(lum * (1 - lum) * 4, 0, 1)))
    out = out * amp
    if color > 0:
        c = max(1.0, gs)
        gh, gw = int(h / c) + 2, int(w / c) + 2
        cn = rng.standard_normal((gh, gw, 3), dtype=np.float32) * np.float32(color)
        cn = _resize(cn, (w, h), Image.BICUBIC) if c > 1.0 else cn[:h, :w]
        return out[..., None] + cn * (amp[..., None] if lum is not None else amp)
    return np.repeat(out[..., None], 3, 2)


def load(path):
    return np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) / 255.0


def save(a, path):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


def stats(a):
    """Tone and colour of a frame: p = luminance percentiles 1 / 10 / 50 / 90 / 99, rgb = mean colour, sat = mean
    HSV saturation.  (compare.py prints these under each tile.)"""
    a = np.asarray(a, dtype=np.float32)
    lum = a @ LUMA
    mx, mn = a.max(2), a.min(2)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0)
    p = np.percentile(lum, [1, 10, 50, 90, 99])
    return dict(p=[round(float(x), 3) for x in p], rgb=[round(float(x), 3) for x in a.reshape(-1, 3).mean(0)],
                sat=round(float(sat.mean()), 3))


def stats_full(a):
    """stats() plus the colour of the shadows (darkest 15 %), mid-tones (40-60 %) and highlights (brightest 15 %)
    relative to green, and 'grain': the standard deviation of the luminance residual (frame minus a 2 px blur, at
    1280 px wide) in the flattest quarter of the frame - comparable between a render and a reference still."""
    a = np.asarray(a, dtype=np.float32)
    st = stats(a)
    lum = a @ LUMA
    q = np.percentile(lum, [15, 40, 60, 85])
    for key, m in (('lo', lum < q[0]), ('mid', (lum > q[1]) & (lum < q[2])), ('hi', lum > q[3])):
        c = a[m].mean(0) if m.any() else np.ones(3)
        st[key] = [round(float(v / max(c[1], 1e-6)), 3) for v in c]
    W = 1280
    l2 = lum if a.shape[1] == W else _resize(np.ascontiguousarray(lum), (W, int(round(a.shape[0] * W / a.shape[1]))),
                                             Image.BICUBIC)
    bl = _blur(l2, 2.0)
    res = l2 - bl
    B = 24
    hh, ww = (l2.shape[0] // B) * B, (l2.shape[1] // B) * B
    blk = lambda x: x[:hh, :ww].reshape(hh // B, B, ww // B, B).transpose(0, 2, 1, 3).reshape(-1, B * B)
    sd_pic, sd_res = blk(bl).std(1), blk(res).std(1)
    st['grain'] = round(float(sd_res[sd_pic <= np.percentile(sd_pic, 25)].mean()), 4)
    return st


def _frame_seed(path, default=0):
    """The frame number at the end of a file name (shot_0042.png -> 42): the grain seed of a single frame."""
    m = re.findall(r'(\d+)(?=\D*$)', os.path.splitext(os.path.basename(path))[0])
    return int(m[-1]) if m else default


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
    seed = kw.pop('seed', None)
    as_dir = kw.pop('dir', None)
    want_stats = kw.pop('stats', None) not in (None, '0')
    ref = kw.pop('ref', None)
    over = {}
    for k, v in kw.items():
        over[k] = tuple(float(x) for x in v.split(',')) if ',' in v else float(v)
    if as_dir is not None:                 # --dir IN_DIR OUT_DIR
        src, dst = as_dir, pos[0]
        os.makedirs(dst, exist_ok=True)
        s0 = int(seed or 0)
        for n, f in enumerate(sorted(glob.glob(os.path.join(src, '*.png')))):
            out = grade(load(f), look, s0 + n, **over)
            save(out, os.path.join(dst, os.path.basename(f)))
            if want_stats:
                print(os.path.basename(f), stats_full(out))
        return
    src = load(pos[0])
    out = grade(src, look, int(seed) if seed is not None else _frame_seed(pos[0]), **over)
    save(out, pos[1])
    if want_stats:
        print('as rendered', stats_full(src))
        print('graded     ', stats_full(out))
        if ref:
            print('reference  ', stats_full(load(ref)))
    else:
        print(stats(out))


if __name__ == '__main__':
    main()
