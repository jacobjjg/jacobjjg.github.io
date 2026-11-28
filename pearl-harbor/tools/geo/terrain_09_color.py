#!/usr/bin/env python3
"""Stage 3 - cleaned natural-colour reflectance on the 8 m master grid.

 * sea: scene residue / sun-glint background removed (comp - background + global deep
   colour); ships, wakes, bridges, the Arizona Memorial, mixed shoreline pixels and the
   Reef Runway fill are in-painted from surrounding clean water; open ocean without any
   bottom signal fades to one constant deep-water colour
 * land: water-coloured fringe pixels at the shore and the filled dry docks are in-painted
   from neighbouring land

Outputs (TMP/build/): rgb8_R.npy, rgb8_G.npy, rgb8_B.npy  uint16 reflectance*10000
"""
import os, numpy as np
from scipy import ndimage as ndi
from terrain_common import *
from terrain_08_bathy import up4, smoothstep
from terrain_hist1941 import REEF_TEXTURE_DONOR_BOX, box_slices


def pull_push(v, good, bad, levels=9):
    """Pull-push in-painting: v[bad] is replaced by a smooth, boundary-respecting
    interpolation of v[good] (weighted image pyramid).  Works on the bounding box of bad."""
    if not bad.any():
        return v
    rs, cs = ndi.find_objects(bad.astype(np.uint8))[0]
    pad = 2 ** levels
    rs = slice(max(0, rs.start - pad), min(v.shape[0], rs.stop + pad))
    cs = slice(max(0, cs.start - pad), min(v.shape[1], cs.stop + pad))
    out = v.copy()
    out[rs, cs] = _pp(v[rs, cs], good[rs, cs].astype(np.float32), bad[rs, cs], levels)
    return out


def _pp(v, w, bad, levels):
    H, W = v.shape
    ph, pw = (-H) % 2, (-W) % 2
    vp = np.pad(v * w, ((0, ph), (0, pw)))
    wp = np.pad(w, ((0, ph), (0, pw)))
    h2, w2 = vp.shape[0] // 2, vp.shape[1] // 2
    wc = wp.reshape(h2, 2, w2, 2).sum((1, 3))
    vc = vp.reshape(h2, 2, w2, 2).sum((1, 3)) / np.maximum(wc, 1e-6)
    wc = np.minimum(wc, 1.0)
    if levels > 1 and (wc < 0.999).any() and min(h2, w2) > 2:
        vc = _pp(vc, wc, wc < 0.999, levels - 1)
    up = ndi.zoom(vc, 2, order=1, mode='nearest', grid_mode=True)[:H, :W]
    return np.where(bad, up, v)


def add_reef_texture(v, fill, sigma=10):
    """Give the smooth in-painted Reef Runway area the fine texture (high-pass detail) of
    the real reef just seaward of it, mirror-tiled so no seams or repeats are visible."""
    if not fill.any():
        return v
    ds = box_slices(REEF_TEXTURE_DONOR_BOX)
    donor = v[ds]
    hp = donor - ndi.gaussian_filter(donor, sigma)
    hp = hp[::-1]                                   # rows nearest the runway edge first, going north
    rs, cs = ndi.find_objects(fill.astype(np.uint8))[0]
    H, W = rs.stop - rs.start, cs.stop - cs.start
    c_off = max(0, ds[1].start - cs.start)          # keep the donor under its own longitude
    tile = np.pad(hp, ((H, H), (c_off + W, W)), mode='symmetric')
    r0 = tile.shape[0] - H - max(0, rs.stop - ds[0].start)     # bottom row of fill ~ donor top row
    r0 = int(np.clip(r0, 0, tile.shape[0] - H))
    tex = tile[r0:r0 + H, W:W + W] if tile.shape[1] >= 2 * W else np.resize(tile, (H, W))
    feather = ndi.gaussian_filter(fill[rs, cs].astype(np.float32), 2.5)
    out = v.copy()
    out[rs, cs] += tex * feather
    return out


# display colour of bottomless ocean (reflectance): the measured deep-water median is
# (R 0.0078, G 0.0120, B 0.0269); nudged slightly bluer for a cleaner deep blue
DEEP_RGB = dict(R=0.0070, G=0.0150, B=0.0370)


def main():
    sea = np.load(TMP + '/build/water8.npy')
    edit = np.load(TMP + '/build/edit8.npy')
    dirty = np.load(TMP + '/build/dirtywater8.npy')
    depth = np.load(TMP + '/build/depth8.npy')
    dland = np.load(TMP + '/build/dland8.npy', mmap_mode='r')
    wet = np.load(TMP + '/m8/wetfreq.npy')
    inland = np.load(TMP + '/build/inland8.npy')
    cdeep = np.load(TMP + '/build/cdeep.npy')
    rrfill = np.load(TMP + '/build/rrfill8.npy')
    hw = np.load(TMP + '/build/harborw8.npy').astype(np.float32)
    hbox = ndi.find_objects((hw > 0).astype(np.uint8))[0]
    hbox = tuple(slice(max(0, s.start - 16), s.stop + 16) for s in hbox)
    S8 = np.ones((3, 3), bool)

    nodata = np.load(TMP + '/m8/B03.npy', mmap_mode='r')[:] == 0
    clean_sea = sea & ~dirty & ~nodata
    bad_sea = sea & ~clean_sea
    near_sea = ndi.binary_dilation(sea, S8, iterations=3)
    # land that looks like water right at the shore (mixed pixels), plus filled docks
    bad_land = ~sea & ~inland & ((near_sea & (wet > 45)) | (edit == 2))
    # land pixels touching the sea are always mixed at 10 m: take them from one pixel inland
    bad_land |= ~sea & ~inland & ndi.binary_dilation(sea, S8) & (wet > 20)
    clean_land = ~sea & ~bad_land & ~nodata
    # open ocean: beyond the reef edge (model depth > 15..40 m) every pixel fades to one deep colour;
    # near a no-data edge of the swath the fade is forced
    w_deep = smoothstep(depth, 15, 40).astype(np.float32)
    w_deep = np.maximum(w_deep, (ndi.binary_dilation(nodata, S8, iterations=12) & (np.asarray(dland) > 800)).astype(np.float32))
    w_deep = ndi.gaussian_filter(w_deep, 3)
    w_deep[~sea] = 0
    del depth
    print('bad sea px', bad_sea.sum(), 'bad land px', bad_land.sum(), flush=True)

    for name, band, k in (('R', 'B04', 2), ('G', 'B03', 1), ('B', 'B02', 0)):
        v = np.load(f'{TMP}/m8/{band}.npy').astype(np.float32) / 10000.0
        bg = up4(np.load(f'{TMP}/build/bg32_{band}.npy'))
        vs = v - bg + DEEP_RGB[name]
        del bg
        vs = pull_push(vs, clean_sea, bad_sea)
        vs = add_reef_texture(vs, rrfill)
        # Pearl Harbor: 88 m median of the water colour removes the ghosts of long-moored ships,
        # mooring quays and sensor noise while keeping the loch-scale colour gradients
        sub, ssea = vs[hbox], sea[hbox]
        med = ndi.median_filter(pull_push(sub, ssea, ~ssea), size=11)
        vs[hbox] = np.where(ssea, sub + hw[hbox] * (med - sub), sub)
        del med, sub
        vs += w_deep * (DEEP_RGB[name] - vs)
        vl = pull_push(v, clean_land, bad_land)
        out = np.where(sea, vs, vl)
        del vs, vl, v
        np.save(f'{TMP}/build/rgb8_{name}.npy', np.clip(np.rint(out * 10000), 0, 65535).astype(np.uint16))
        print(name, 'done', flush=True)


if __name__ == '__main__':
    main()
