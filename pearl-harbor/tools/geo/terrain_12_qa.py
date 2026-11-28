#!/usr/bin/env python3
"""QA previews rendered from the *final asset files* (decoded exactly like the runtime will).

 REF/terrain_island_qa.jpg         hill-shaded island colour, 0.1 deg graticule, check points
 REF/terrain_harbor_qa.jpg         harbor colour, water-mask outline (red), 0.01 deg graticule
 REF/terrain_harbor_height_qa.png  colour-mapped depth / height with contours
 REF/terrain_island_height_qa.jpg  colour-mapped island depth / height
 REF/terrain_class_qa.png          class maps (island + harbor)
"""
import os, struct, zlib, numpy as np
from PIL import Image
from scipy import ndimage as ndi
from terrain_common import *
from terrain_qa import *
from terrain_10_class import CLASS_COLORS

CHECKS = [('Arizona Mem.', 21.3649, -157.9500), ('Ford Is.', 21.3639, -157.9603), ('Diamond Head', 21.2597, -157.8115),
          ('Kaala', 21.5075, -158.1430), ('Konahuanui', 21.3530, -157.7900)]


def decode_height(path):
    a = np.asarray(Image.open(path))
    assert a.ndim == 3 and a.shape[2] == 3, a.shape
    v = a[..., 0].astype(np.int32) * 256 + a[..., 1]
    return v * 0.05 - 600.0, a[..., 2] == 255, a


def png_chunks(path):
    d = open(path, 'rb').read()
    pos, out = 8, []
    while pos < len(d):
        n, t = struct.unpack('>I4s', d[pos:pos + 8])
        out.append(t.decode())
        pos += 12 + n
    return sorted(set(out))


def main():
    os.makedirs(REF, exist_ok=True)
    A = ASSETS
    eh, wh, raw_h = decode_height(A + '/harbor_height.png')
    ei, wi, raw_i = decode_height(A + '/island_height.png')
    for f in ('harbor_height.png', 'island_height.png', 'harbor_class.png', 'island_class.png'):
        print(f, Image.open(f'{A}/{f}').mode, Image.open(f'{A}/{f}').size, 'chunks', png_chunks(f'{A}/{f}'))
    for nm, e, w, raw in (('harbor', eh, wh, raw_h), ('island', ei, wi, raw_i)):
        assert set(np.unique(raw[..., 2])) <= {0, 255}
        print(nm, 'land min %.2f max %.1f | water max %.2f min %.1f | water frac %.3f' % (
            e[~w].min(), e[~w].max(), e[w].max(), e[w].min(), w.mean()))
        assert e[~w].min() >= 0.5 - 1e-6 and e[w].max() <= -0.5 + 1e-6
        # speckle statistics
        for lab_of, name in ((w, 'water'), (~w, 'land')):
            lab, n = ndi.label(lab_of, np.ones((3, 3), bool))
            sz = np.bincount(lab.ravel())[1:]
            print('   %s components: %d, smallest %d px, <4 px: %d' % (name, n, sz.min(), (sz < 4).sum()))
    # consistency of the two grids over the harbor rect
    sub = ei[1264:1264 + 512, 1024:1024 + 512]
    e8to32 = eh.reshape(512, 4, 512, 4).mean((1, 3))
    wsub = wi[1264:1264 + 512, 1024:1024 + 512]
    agree = (wsub == (wh.reshape(512, 4, 512, 4).mean((1, 3)) >= 0.5)).mean()
    print('island vs harbor grid: mask agreement %.4f, median |dz| %.2f m' % (agree, np.median(np.abs(sub - e8to32))))
    for name, lat, lon in CHECKS:
        i, j = [int(np.floor(float(v) + 0.5)) for v in lonlat_to_px(ISLAND, 2560, 2048, lon, lat)]
        s = '%-13s island: %7.1f m %s' % (name, ei[j, i], 'water' if wi[j, i] else 'land ')
        x, z = lonlat_to_world(lon, lat)
        if HARBOR['X0'] < x < HARBOR['X1'] and HARBOR['Z0'] < z < HARBOR['Z1']:
            i, j = [int(np.floor(float(v) + 0.5)) for v in world_to_px(HARBOR, 2048, 2048, x, z)]
            s += ' | harbor: %6.1f m %s' % (eh[j, i], 'water' if wh[j, i] else 'land')
        print(s)

    # ---- island: hill-shaded colour ----
    col = np.asarray(Image.open(A + '/island_color.jpg').convert('RGB')).astype(np.float32)
    e_up = np.asarray(Image.fromarray(np.where(wi, 0, ei).astype(np.float32), 'F').resize((col.shape[1], col.shape[0]), Image.BILINEAR))
    gy, gx = np.gradient(e_up, 20.0)
    hs = np.clip(1.0 + 1.1 * (-gx * 0.707 - gy * 0.707) / np.sqrt(1 + gx * gx + gy * gy), 0.35, 1.7)   # light from NW
    im = Image.fromarray(np.clip(col * hs[..., None], 0, 255).astype(np.uint8))
    graticule(im, ISLAND['X0'], ISLAND['X1'], ISLAND['Z0'], ISLAND['Z1'], 0.1, font=30, width=2)
    for name, lat, lon in CHECKS:
        mark(im, ISLAND['X0'], ISLAND['X1'], ISLAND['Z0'], ISLAND['Z1'], lon, lat, name, r=8)
    im.save(REF + '/terrain_island_qa.jpg', quality=90)

    # ---- harbor: colour + mask outline ----
    col = np.asarray(Image.open(A + '/harbor_color.jpg').convert('RGB')).copy()
    edge = wh & ~ndi.binary_erosion(wh)
    col[edge] = (255, 0, 0)
    im = Image.fromarray(col)
    graticule(im, HARBOR['X0'], HARBOR['X1'], HARBOR['Z0'], HARBOR['Z1'], 0.01, font=16)
    for name, lat, lon in CHECKS[:2]:
        mark(im, HARBOR['X0'], HARBOR['X1'], HARBOR['Z0'], HARBOR['Z1'], lon, lat, name)
    im.save(REF + '/terrain_harbor_qa.jpg', quality=92)

    # ---- heights ----
    im = Image.fromarray(depth_colormap(eh, wh, px=8.0))
    graticule(im, HARBOR['X0'], HARBOR['X1'], HARBOR['Z0'], HARBOR['Z1'], 0.01, font=16)
    im.save(REF + '/terrain_harbor_height_qa.png')
    im = Image.fromarray(depth_colormap(ei, wi, px=32.0, contours=(5, 20, 50, 100, 200, 400)))
    graticule(im, ISLAND['X0'], ISLAND['X1'], ISLAND['Z0'], ISLAND['Z1'], 0.1, font=22)
    im.save(REF + '/terrain_island_height_qa.jpg', quality=90)

    # ---- classes ----
    ci = np.asarray(Image.open(A + '/island_class.png')); chh = np.asarray(Image.open(A + '/harbor_class.png'))
    print('class values island', np.unique(ci), 'harbor', np.unique(chh))
    assert ((ci <= 1) == wi).mean() > 0.995
    a = Image.fromarray(CLASS_COLORS[ci]).resize((2048, 1638), Image.NEAREST)
    b = Image.fromarray(CLASS_COLORS[chh]).resize((1638, 1638), Image.NEAREST)
    canvas = Image.new('RGB', (2048 + 1638, 1638)); canvas.paste(a, (0, 0)); canvas.paste(b, (2048, 0))
    canvas.save(REF + '/terrain_class_qa.png')


if __name__ == '__main__':
    main()
