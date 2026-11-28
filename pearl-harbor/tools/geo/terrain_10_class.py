#!/usr/bin/env python3
"""Stage 4 - land-cover classes on the 8 m master grid.

 0 deep water            1 shallow water / reef flat (bottom visible), inland water
 2 beach / bright sand   3 dense forest           4 grass / shrub / cropland
 5 bare soil / red dirt  6 built-up               7 large pavement (runways, aprons)

Spectral rules on the cloud-free Sentinel-2 composite (NDVI, SWIR/NIR ratio, redness,
brightness, 40 m texture) plus terrain slope and distance to the sea; a 3x3 majority
filter removes speckle.  Present-day land cover (2019-2025), not 1941.

Output: TMP/build/class8.npy uint8
"""
import os, numpy as np
from scipy import ndimage as ndi
from terrain_common import *

CLASS_NAMES = ['deep water', 'shallow water / reef flat', 'beach / bright sand', 'dense forest',
               'grass / shrub / cropland', 'bare soil / red dirt', 'built-up', 'large pavement']
CLASS_COLORS = np.array([[20, 50, 110], [70, 200, 200], [240, 225, 150], [20, 95, 40], [140, 190, 90],
                         [170, 90, 50], [200, 200, 200], [90, 90, 100]], np.uint8)


def majority(cls, n_classes=8, size=3, protect=None):
    best = np.zeros(cls.shape, np.float32)
    out = cls.copy()
    for k in range(n_classes):
        f = ndi.uniform_filter((cls == k).astype(np.float32), size)
        m = f > best
        out[m] = k
        best[m] = f[m]
    if protect is not None:
        out[protect] = cls[protect]
    return out


def main():
    sea = np.load(TMP + '/build/water8.npy')
    inland = np.load(TMP + '/build/inland8.npy')
    wclass = np.load(TMP + '/build/wclass8.npy')
    land = np.load(TMP + '/build/land8.npy', mmap_mode='r')
    src = {k: np.load(p, mmap_mode='r') for k, p in dict(
        R=TMP + '/build/rgb8_R.npy', G=TMP + '/build/rgb8_G.npy', B=TMP + '/build/rgb8_B.npy',
        N=TMP + '/m8/B08.npy', S=TMP + '/m8/B11.npy').items()}
    dsea = np.minimum(ndi.distance_transform_edt(~sea) * 8.0, 60000).astype(np.float32)
    H, W = sea.shape
    forest0 = np.zeros((H, W), bool); soil0 = np.zeros((H, W), bool); gray = np.zeros((H, W), bool)
    built0 = np.zeros((H, W), bool); pav0 = np.zeros((H, W), bool); sand = np.zeros((H, W), bool)
    lowveg = np.zeros((H, W), bool); veg = np.zeros((H, W), bool)
    eps = 1e-4
    STR, HALO = 1024, 12                       # spectral rules in strips (memory), halo for the filters
    for r0 in range(0, H, STR):
        a, b = max(0, r0 - HALO), min(H, r0 + STR + HALO)
        R, G, Bl, N, S = [np.asarray(src[k][a:b], np.float32) / 10000.0 for k in 'RGBNS']
        ndvi = (N - R) / (N + R + eps)
        bright = (R + G + Bl) / 3
        red = (R - Bl) / (R + Bl + eps)
        m = ndi.uniform_filter(bright, 5); m2 = ndi.uniform_filter(bright * bright, 5)
        tex = np.sqrt(np.maximum(m2 - m * m, 0)) / (m + 0.02)
        lz = np.nan_to_num(np.asarray(land[a:b]), nan=0.0)
        gy, gx = np.gradient(ndi.gaussian_filter(lz, 1.5), 8.0)
        slope = np.hypot(gx, gy)
        ds = dsea[a:b]
        o = slice(r0 - a, r0 - a + min(STR, H - r0)); t = slice(r0, min(H, r0 + STR))
        v = ndvi > 0.48
        # dense canopy: very green and dark in the visible (reflectances of this composite are
        # dark-biased: forest R ~0.027, G ~0.044; grass / crops R >= 0.045)
        f0 = (ndvi > 0.72) & (R < 0.038) & (G < 0.055)
        so = (((red > 0.34) & (ndvi < 0.45)) | ((red > 0.44) & (ndvi < 0.62))) & (bright < 0.20) & (ndvi > 0.03)
        gr = ~v & ~so
        # built-up: grey/bright non-vegetated, or half-vegetated with strong 40 m texture (suburbs)
        bu = gr | ((ndvi < 0.62) & (tex > 0.22) & (slope < 0.35) & ~so)
        # large pavement candidates: grey, smooth, flat
        pv = (ndvi < 0.25) & (red < 0.30) & (bright > 0.04) & (bright < 0.33) & (tex < 0.18) & (slope < 0.05)
        # beach / bright sand: bright, slightly warm, bare, low and close to the sea
        sa = (bright > 0.15) & (ndvi < 0.25) & (red > 0.10) & (S > 0.18) & (ds < 160) & (lz < 10)
        sa |= (bright > 0.11) & (ndvi < 0.25) & (red > 0.12) & (ds <= 24) & (lz < 4) & (tex < 0.3)
        veg[t] = v[o]; forest0[t] = f0[o]; soil0[t] = so[o]; gray[t] = gr[o]; built0[t] = bu[o]
        pav0[t] = pv[o]; sand[t] = sa[o]; lowveg[t] = (ndvi < 0.33)[o]
    del dsea, R, G, Bl, N, S, ndvi, bright, red, tex, lz, slope
    forest = ndi.uniform_filter(forest0.astype(np.float32), 5) > 0.55        # contiguous canopy only
    del forest0
    soil = soil0 & ~forest
    gray |= soil0 & forest & ~veg
    built = ndi.uniform_filter(built0.astype(np.float32), 7) > 0.45
    del built0, soil0
    cls = np.full((H, W), 4, np.uint8)
    cls[veg & forest] = 3
    cls[built & ~(veg & forest)] = 6
    cls[gray] = 6
    cls[soil] = 5
    # large pavement: >= 24 m wide and >= 2 ha (runways, aprons, highways, very large roofs / parking)
    pav = ndi.binary_opening(pav0, np.ones((3, 3), bool))
    del pav0
    lab, n = ndi.label(pav)
    sz = np.bincount(lab.ravel())[1:]
    pav = np.isin(lab, 1 + np.flatnonzero(sz >= 300))
    del lab
    pav = ndi.binary_dilation(pav, np.ones((3, 3), bool)) & lowveg & ~soil
    cls[pav] = 7
    sand &= ~pav
    cls[sand] = 2
    del veg, forest, built, gray, soil, lowveg
    cls = majority(cls, protect=pav | sand)
    cls[inland] = 1
    cls[sea] = wclass[sea]
    np.save(TMP + '/build/class8.npy', cls)
    tot = (~sea).sum()
    for k in range(8):
        print(k, CLASS_NAMES[k], '%.1f km2' % ((cls == k).sum() * 64e-6), '(%.1f%% of land)' % (100 * ((cls == k) & ~sea).sum() / tot))


if __name__ == '__main__':
    main()
