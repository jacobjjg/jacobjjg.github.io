#!/usr/bin/env python3
"""Stage 5 - write the runtime assets, the float copies for later tasks and terrain_meta.json."""
import os, json, shutil, numpy as np
from PIL import Image
from scipy import ndimage as ndi
from terrain_common import *
from terrain_tone import tonemap, BLACK, GAIN, GAMMA, SAT, CONTRAST
from terrain_10_class import CLASS_NAMES
from terrain_hist1941 import *

IW, IH = 2560, 2048          # island height / class grid (32 m)
CW, CH = 4096, 3277          # island colour


def block_reduce_height(elev, sea):
    """8 m -> 32 m: majority water mask; heights averaged over the majority surface only."""
    f = 4
    h, w = elev.shape[0] // f, elev.shape[1] // f
    s = sea.reshape(h, f, w, f)
    e = elev.reshape(h, f, w, f)
    nsea = s.sum((1, 3))
    sea32 = nsea >= 8
    # speckle: land blobs of 1 px and enclosed water blobs < 4 px flip
    lab, n = ndi.label(~sea32, np.ones((3, 3), bool))
    sz = np.bincount(lab.ravel())[1:]
    sea32 |= np.isin(lab, 1 + np.flatnonzero(sz < 2))
    lab, n = ndi.label(sea32)
    sz = np.bincount(lab.ravel())[1:]
    sea32 &= ~np.isin(lab, 1 + np.flatnonzero(sz < 4))
    wsum = np.where(s, e, 0).sum((1, 3)); lsum = np.where(~s, e, 0).sum((1, 3))
    wmean = np.where(nsea > 0, wsum / np.maximum(nsea, 1), -0.6)
    lmean = np.where(nsea < 16, lsum / np.maximum(16 - nsea, 1), 0.5)
    out = np.where(sea32, np.minimum(wmean, -0.5), np.maximum(lmean, 0.5)).astype(np.float32)
    return out, sea32


def block_class(cls, sea32):
    f = 4
    h, w = cls.shape[0] // f, cls.shape[1] // f
    c = cls.reshape(h, f, w, f).transpose(0, 2, 1, 3).reshape(h, w, 16)
    counts = np.stack([(c == k).sum(-1) for k in range(8)], -1).astype(np.int16)
    wc = counts.copy(); wc[..., 2:] = -1                      # water classes only
    lc = counts.copy(); lc[..., 0] = -1                       # land classes (+ inland water = 1)
    lc[..., 1] = np.where(counts[..., 1] >= 8, counts[..., 1], -1)
    out = np.where(sea32, wc.argmax(-1), lc.argmax(-1)).astype(np.uint8)
    out[sea32 & (wc.max(-1) <= 0)] = 1                        # sea cell made of land sub-pixels: shallow
    bad = ~sea32 & (lc.max(-1) <= 0)
    out[bad] = 4
    return out


def main():
    os.makedirs(ASSETS, exist_ok=True); os.makedirs(FINAL, exist_ok=True)
    sea = np.load(TMP + '/build/water8.npy')
    depth = np.load(TMP + '/build/depth8.npy')
    land = np.load(TMP + '/build/land8.npy')
    cls = np.load(TMP + '/build/class8.npy')
    elev = np.where(sea, -depth, land).astype(np.float32)
    del depth, land
    assert np.isfinite(elev).all()
    assert elev[~sea].min() >= 0.5 and elev[sea].max() <= -0.5
    hs = (slice(HARBOR_ROW0, HARBOR_ROW0 + HARBOR_N), slice(HARBOR_COL0, HARBOR_COL0 + HARBOR_N))

    # ---- heights ----
    encode_height_png(elev[hs], sea[hs], ASSETS + '/harbor_height.png')
    e32, s32 = block_reduce_height(elev, sea)
    encode_height_png(e32, s32, ASSETS + '/island_height.png')
    np.save(FINAL + '/harbor_elev8.npy', elev[hs]); np.save(FINAL + '/harbor_water8.npy', sea[hs])
    np.save(FINAL + '/island_elev32.npy', e32); np.save(FINAL + '/island_water32.npy', s32)
    np.save(FINAL + '/island_elev8.npy', elev); np.save(FINAL + '/island_water8.npy', sea)

    # ---- classes ----
    Image.fromarray(cls[hs], 'L').save(ASSETS + '/harbor_class.png', optimize=True)
    c32 = block_class(cls, s32)
    Image.fromarray(c32, 'L').save(ASSETS + '/island_class.png', optimize=True)
    np.save(FINAL + '/island_class8.npy', cls); np.save(FINAL + '/island_class32.npy', c32)

    # ---- colour ----
    ch = [np.load(f'{TMP}/build/rgb8_{c}.npy') for c in 'RGB']
    rgb_h = np.stack([c[hs] for c in ch], -1).astype(np.float32) / 10000.0
    Image.fromarray(tonemap(rgb_h), 'RGB').save(ASSETS + '/harbor_color.jpg', quality=88, subsampling=0, optimize=True)
    small = []
    for c in ch:                                             # resample in linear reflectance
        im = Image.fromarray(c.astype(np.float32) / 10000.0, 'F').resize((CW, CH), Image.LANCZOS)
        small.append(np.asarray(im))
    rgb_i = np.stack(small, -1)
    Image.fromarray(tonemap(rgb_i), 'RGB').save(ASSETS + '/island_color.jpg', quality=88, subsampling=0, optimize=True)
    np.save(FINAL + '/island_rgb_reflectance_20m.npy', np.clip(np.rint(rgb_i * 10000), 0, 65535).astype(np.uint16))
    del ch, small, rgb_i

    # ---- reflectance stacks for later tasks (8 m master grid, uint16 reflectance*10000) ----
    os.makedirs(FINAL + '/s2_m8', exist_ok=True)
    for b in ('B02', 'B03', 'B04', 'B08', 'B11', 'nclear', 'wetfreq'):
        shutil.copy(f'{TMP}/m8/{b}.npy', f'{FINAL}/s2_m8/{b}.npy')
    for c in 'RGB':
        shutil.copy(f'{TMP}/build/rgb8_{c}.npy', f'{FINAL}/s2_m8/clean_{c}.npy')
    shutil.copy(TMP + '/build/edit8.npy', FINAL + '/island_edit8.npy')
    shutil.copy(TMP + '/build/inland8.npy', FINAL + '/island_inlandwater8.npy')

    # ---- meta ----
    scenes = json.load(open(TMP + '/comp/scenes.json'))
    sel = {g['key']: g for g in json.load(open(TMP + '/s2_selected.json'))}
    dd = np.argwhere(np.load(TMP + '/build/edit8.npy') == 3)
    lab, n = ndi.label(np.load(TMP + '/build/edit8.npy') == 3, np.ones((3, 3), bool))
    docks = []
    for k in range(1, n + 1):
        cy, cx = ndi.center_of_mass(lab == k)
        lon, lat = world_to_lonlat(ISLAND['X0'] + (cx + 0.5) * 8, ISLAND['Z0'] + (cy + 0.5) * 8)
        docks.append(dict(lat=round(float(lat), 5), lon=round(float(lon), 5), cells=int((lab == k).sum())))
    docks.sort(key=lambda d: d['lon'])
    s2_attr = 'Contains modified Copernicus Sentinel data ' + '/'.join(sorted({k[:4] for k in scenes}))
    meta = dict(
        world_frame=dict(lat0=LAT0, lon0=LON0, metres_per_deg_lon=MX, metres_per_deg_lat=MZ,
                         x='east = (lon - lon0) * metres_per_deg_lon', z='south = -(lat - lat0) * metres_per_deg_lat', y='up',
                         raster_convention='pixel (i,j) centre at x = X0 + (i+0.5)*(X1-X0)/W, z = Z0 + (j+0.5)*(Z1-Z0)/H; row 0 = north edge, column 0 = west edge'),
        rects=dict(island=ISLAND, harbor=HARBOR),
        height_encoding=dict(format='8-bit RGB PNG, no alpha', value='v = R*256 + G', elevation_m='v*0.05 - 600',
                             range_m=[-600, 2676], water_mask='B = 255 on sea / harbor water, 0 on land',
                             guarantee='land >= +0.5 m, water <= -0.5 m'),
        class_encoding=dict(format='8-bit single-channel PNG', classes={str(k): v for k, v in enumerate(CLASS_NAMES)},
                            note='class 1 also marks inland water bodies (reservoirs, fishponds, land-locked lagoons), which are land in the water mask; inside Pearl Harbor class 1 = modelled depth < 2.5 m; land cover is present-day (2019-2025), not 1941'),
        color_encoding=dict(space='sRGB display values', tone_curve=dict(
            black_point_reflectance_RGB=[float(v) for v in BLACK], gain_RGB=[float(v) for v in GAIN], shoulder='x/(1+0.35x)', gamma=GAMMA,
            saturation=SAT, s_curve=CONTRAST), jpeg_quality=88),
        files={
            'island_height.png': dict(size=[IW, IH], rect='island', metres_per_px=32,
                                      source='USGS 3DEP 1/3 arc-second DEM (land, lidar-derived, hydro-flattened), synthetic near-shore bathymetry, Mapzen/AWS terrain tiles z12 (open-ocean sea floor > 2.5-5 km from land), clamped at -600 m'),
            'harbor_height.png': dict(size=[HARBOR_N, HARBOR_N], rect='harbor', metres_per_px=8, source='as island_height.png; Pearl Harbor depths from a 1941 dredged-depth control-point model'),
            'island_color.jpg': dict(size=[CW, CH], rect='island', metres_per_px=[20.0, 65536 / CH], source='Sentinel-2 L2A cloud-free composite (B04,B03,B02), %d dates' % len(scenes)),
            'harbor_color.jpg': dict(size=[HARBOR_N, HARBOR_N], rect='harbor', metres_per_px=8, source='Sentinel-2 L2A cloud-free composite (10 m, cubic to 8 m)'),
            'island_class.png': dict(size=[IW, IH], rect='island', metres_per_px=32, source='spectral rules on the Sentinel-2 composite + 3DEP slope; 4x4 majority of the 8 m map'),
            'harbor_class.png': dict(size=[HARBOR_N, HARBOR_N], rect='harbor', metres_per_px=8, source='spectral rules on the Sentinel-2 composite + 3DEP slope'),
        },
        sources=dict(
            dem=dict(name='USGS 3D Elevation Program (3DEP) 1/3 arc-second DEM', tiles=['USGS_13_n22w158.tif', 'USGS_13_n22w159.tif'],
                     url='https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/', datum='NAD83 horizontal; local mean-sea-level based orthometric heights (metres)', licence='US public domain'),
            sentinel2=dict(name='Copernicus Sentinel-2 L2A (Element84 / AWS open-data COGs, sentinel-s2-l2a-cogs)', mgrs_tiles=['4QFJ', '4QEJ', '4QFK', '4QEK'],
                           relative_orbit='R100', dates=[k[:10] for k in scenes],
                           land_cloud_fraction={k[:10]: round(sel[k]['land_bad'], 3) for k in scenes if k in sel},
                           method='SCL cloud/shadow mask (dilated), per-pixel mean of the 20th-60th percentile observations ranked by blue reflectance',
                           licence='Copernicus Sentinel data, free, full and open (attribution required)'),
            bathymetry=dict(name='Mapzen / AWS Terrain Tiles (terrarium, zoom 12)', url='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/',
                            note='used only > 2.5-5 km offshore; composite of GEBCO/ETOPO1/SRTM/3DEP per Mapzen attribution')),
        attribution=[s2_attr + ' (processed by ESA Sen2Cor; Element84/AWS Open Data)',
                     'USGS 3D Elevation Program (3DEP)', 'Mapzen / AWS Terrain Tiles (GEBCO, ETOPO1, SRTM, USGS 3DEP and others)'],
        corrections_1941=dict(
            reef_runway='Honolulu airport Reef Runway (1973-77 fill), its west connector taxiway and the enclosed lagoon turned back into reef flat (mask, depth -1..-4 m, class 1, colour in-painted with mirrored reef texture)',
            dry_docks='Navy Yard Dry Docks 1 and 2 kept as flooded basins (water, -10 m); Dry Docks 3 (1942) and 4 (1943) filled to yard level',
            dry_dock_basins_west_to_east=docks,
            harbor_water='modern ships, the Ford Island bridge and the Arizona Memorial are in-painted with water colour; lidar DEM carries no bridge'),
        harbor_depth_model=dict(units='m below sea level', control_points=[dict(lon=c[0], lat=c[1], max_depth=c[2], ramp_m=c[3]) for c in HARBOR_DEPTH_CTRL],
                                note='depth = 0.5 + (max_depth-0.5)*smoothstep(distance_to_shore/ramp); synthetic, not surveyed'),
    )
    json.dump(meta, open(ASSETS + '/terrain_meta.json', 'w'), indent=1)

    # ---- checks ----
    def at(lat, lon, r=0):
        i, j = lonlat_to_px(ISLAND, M8_W, M8_H, lon, lat); i = int(round(float(i))); j = int(round(float(j)))
        w = elev[j - r:j + r + 1, i - r:i + r + 1]
        return float(elev[j, i]), bool(sea[j, i]), float(w.max())
    for name, lat, lon, r in [('Arizona Memorial', 21.3649, -157.9500, 0), ('Ford Island centre', 21.3639, -157.9603, 0),
                              ('Diamond Head rim (max within 150 m)', 21.2597, -157.8115, 19), ('Kaala (max within 300 m)', 21.5075, -158.1430, 38),
                              ('Konahuanui (max within 400 m)', 21.3530, -157.7900, 50)]:
        print(name, 'elev %.1f water %s max %.1f' % at(lat, lon, r))
    for f in sorted(os.listdir(ASSETS)):
        p = os.path.join(ASSETS, f)
        if f.endswith(('.png', '.jpg')):
            im = Image.open(p); print(f, im.size, im.mode, os.path.getsize(p))
        else:
            print(f, os.path.getsize(p))


if __name__ == '__main__':
    main()
