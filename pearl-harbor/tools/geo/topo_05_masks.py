#!/usr/bin/env python3
"""Era (1952-54) land-use masks from the USGS quads -> pearl-harbor/assets/geo/.

8-bit single-channel PNG, 255 = yes, world-frame rasters (column 0 = west, row 0 = north):
  ISLAND grid 2560 x 2048 (32 m/px):  island_urban53.png island_water53.png island_wood53.png
  HARBOR grid 2048 x 2048 ( 8 m/px):  harbor_urban53.png harbor_water53.png  (+ harbor_wood53.png)
plus topo_meta.json.

The per-sheet class layers (topo_classify.py) are sampled at 2 m (harbor) / 4 m (island),
box-averaged to the target grid and thresholded at 50 % cover, then lightly cleaned.
"""
import json
import numpy as np
import cv2
from PIL import Image

from topo_common import *

I_W, I_H = 2560, 2048
H_W, H_H = 2048, 2048


def layer_fraction(mos, rect, w, h, f, strip=256):
    """Fraction (0..1) of each class layer on the (h, w) grid, sampled f x f per cell."""
    out = np.empty((h, w, len(LAYER_NAMES)), np.float32)
    dz = (rect['Z1'] - rect['Z0']) / h
    for j0 in range(0, h, strip):
        j1 = min(h, j0 + strip)
        r = dict(X0=rect['X0'], X1=rect['X1'], Z0=rect['Z0'] + j0 * dz, Z1=rect['Z0'] + j1 * dz)
        a = mos.render(r, w * f, (j1 - j0) * f)
        out[j0:j1] = box_reduce(a, f) / 255.0
        print(f'   rows {j0}-{j1} of {h}', flush=True)
    return out


def coverage(mos, rect, w, h):
    _, idx = mos.render(rect, w, h, return_index=True, fill_seams=False)
    return idx >= 0


def clean(mask, min_px, hole_px):
    m = mask.astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = st[:, cv2.CC_STAT_AREA] >= min_px
    keep[0] = False
    m = keep[lab]
    n, lab, st, _ = cv2.connectedComponentsWithStats((~m).astype(np.uint8), 4)
    fill = st[:, cv2.CC_STAT_AREA] < hole_px
    fill[0] = False
    return m | fill[lab]


def save(mask, name):
    p = os.path.join(ASSETS, name)
    Image.fromarray(mask.astype(np.uint8) * 255, 'L').save(p, optimize=True)
    return dict(file=name, cover=round(float(mask.mean()), 4), bytes=os.path.getsize(p))


def build(mos, rect, w, h, f, prefix, px):
    fr = layer_fraction(mos, rect, w, h, f)
    L = {n: fr[..., i] for i, n in enumerate(LAYER_NAMES)}
    water = L['water'] > 0.5
    # water: drop specks < ~0.4 ha, fill pin-holes
    water = clean(water, max(2, int(4000 / px / px)), max(2, int(2500 / px / px)))
    wood = (L['wood'] > 0.5) & ~water
    wood = clean(wood, max(2, int(8000 / px / px)), max(2, int(8000 / px / px)))
    urban = (L['urban'] > 0.5) & ~water
    urban = clean(urban, max(3, int(20000 / px / px)), max(3, int(20000 / px / px)))
    res = dict(urban=save(urban, f'{prefix}_urban53.png'), water=save(water, f'{prefix}_water53.png'),
               wood=save(wood, f'{prefix}_wood53.png'))
    return res, dict(water=water, wood=wood, urban=urban)


def main():
    os.makedirs(ASSETS, exist_ok=True)
    mos = Mosaic(source='layers')
    print('harbor', flush=True)
    res_h, m_h = build(mos, HARBOR, H_W, H_H, 4, 'harbor', 8.0)
    print('island', flush=True)
    res_i, m_i = build(mos, ISLAND, I_W, I_H, 8, 'island', 32.0)
    cov = coverage(mos, ISLAND, I_W, I_H)
    reg = load_registration()
    cal = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'topo_colour_calibration.json')))
    meta = dict(
        description='Land-use hint masks digitised from the USGS 1:24,000 topographic quadrangles of Oahu, '
                    'editions of 1952-1954 (aerial photography 1950-52, field checked 1952-54). They post-date the '
                    '7 Dec 1941 attack by 11-13 years: wartime and post-war construction and fill is included.',
        source='USGS Historical Topographic Map Collection GeoTIFFs, prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/HI/ (public domain)',
        sheets=[dict(name=s['name'], file=s['file'], year=s['year'],
                     quad_old_hawaiian=dict(lat_s=s['lat0'], lat_n=s['lat0'] + 0.125, lon_w=s['cm'] - 0.0625, lon_e=s['cm'] + 0.0625))
                for s in SHEETS],
        world_frame=dict(lat0=LAT0, lon0=LON0, m_per_deg_lon=MX, m_per_deg_lat=MZ,
                         note='x east = (lon-lon0)*m_per_deg_lon, z south = -(lat-lat0)*m_per_deg_lat; column 0 = west, row 0 = north'),
        encoding='8-bit single-channel PNG, 255 = yes, 0 = no',
        grids=dict(island=dict(rect=ISLAND, width=I_W, height=I_H, m_per_px=32.0),
                   harbor=dict(rect=HARBOR, width=H_W, height=H_H, m_per_px=8.0)),
        registration=dict(
            method='scan pixel -> per-sheet polyconic (Clarke 1866) -> Old Hawaiian datum lat/lon -> WGS84 by the NGA '
                   '3-parameter shift for Oahu (dx,dy,dz = 58,-283,-182 m) -> residual translation measured against '
                   'the USGS 3DEP 1/3 arc-second DEM shoreline',
            residual_shift_applied_m=dict(dx_east=reg['global_shift'][0], dz_south=reg['global_shift'][1]),
            expected_accuracy_m='about 10 (map compilation accuracy; shoreline fit to the modern DEM is 3-5 m rms on hard edges)'),
        masks=dict(
            island_urban53=dict(**res_i['urban'], grid='island', meaning='built-up area: USGS red urban tint, plus places '
                                'where building symbols are dense (>~3 % of ground within ~50 m), closed into blobs. '
                                'Includes military cantonments, hangar lines, plantation camps and mill towns.'),
            harbor_urban53=dict(**res_h['urban'], grid='harbor', meaning='same, 8 m grid'),
            island_water53=dict(**res_i['water'], grid='island', meaning='sea, harbour, lagoon, fishpond and reservoir water '
                                'from the blue water tint. Sea outside the 15 quads is filled as water.'),
            harbor_water53=dict(**res_h['water'], grid='harbor', meaning='same, 8 m grid. Compare with a modern water mask '
                                'to find post-1953 fill (modern land where this is 255) and dredging (the reverse).'),
            island_wood53=dict(**res_i['wood'], grid='island', meaning='green woodland / scrub tint (forest reserve, kiawe '
                               'scrub on the dry plains, gulch vegetation). Everything on land that is neither wood nor urban is '
                               'open ground: sugar cane, pineapple, pasture, bare lava/coral, airfields.'),
            harbor_wood53=dict(**res_h['wood'], grid='harbor', meaning='same, 8 m grid (extra, not requested)'),
        ),
        not_derivable=dict(
            island_cane53='not produced: these editions print no crop pattern or tint for sugar cane (fields are blank white '
                          'with ditches, flumes, plantation railways and camp names only)',
            island_pine53='not produced: pineapple fields are likewise unpatterned blank land. Hint: open (non-wood, non-urban) '
                          'land below ~200 m with irrigation ditches/reservoirs is cane (Ewa, Waipahu, Aiea, Waialua, Kahuku, '
                          'Waimanalo); open land on the central plateau above ~200 m (Wahiawa, Kunia, Helemano, Waialua uplands) '
                          'is pineapple.'),
        caveats=[
            'Maps are 1952-54: e.g. Honolulu International Airport runways, Keehi Lagoon seaplane runways, the enlarged Navy '
            'Yard, Hickam extensions, Barbers Point NAS, Kahuku and Dillingham airfields, and post-war housing are present.',
            'Water tint is very faint on the Honolulu and Haleiwa prints; blank (untinted, ink-free) areas that are open water '
            'in the modern 3DEP DEM and mostly bounded by mapped water were added to the water mask (DEM-assisted completion).',
            'Mud/sand flats and reef shown by stipple without tint are not water in these masks.',
            'Urban mask can include isolated bold lettering and reef/rock symbols misread as buildings; treat as a hint.',
        ],
        colour_calibration=cal,
    )
    with open(os.path.join(ASSETS, 'topo_meta.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    # QA previews
    for tag, m, rect, w, h, step in (('harbor', m_h, HARBOR, H_W, H_H, 0.01), ('island', m_i, ISLAND, I_W, I_H, 0.05)):
        rgb = np.full((h, w, 3), 250, np.uint8)
        rgb[m['wood']] = (150, 215, 120)
        rgb[m['urban']] = (240, 110, 110)
        rgb[m['water']] = (120, 170, 250)
        if tag == 'island':
            rgb[~cov & m['water']] = (170, 200, 250)
        im = Image.fromarray(rgb)
        draw_graticule(im, rect, step, font_size=16)
        im.save(os.path.join(WORK, 'prev', f'masks_{tag}.jpg'), quality=88)
    print(json.dumps(meta['masks'], indent=1))


if __name__ == '__main__':
    main()
