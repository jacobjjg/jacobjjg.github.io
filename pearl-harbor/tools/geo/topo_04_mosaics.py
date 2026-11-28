#!/usr/bin/env python3
"""Reference mosaics and graticule-labelled crops of the 1952-54 USGS quads -> SCRATCH/ref/.

  topo53_harbor.jpg   HARBOR rect, 4 m/px (4096 x 4096), plain (pixel-exact world raster)
  topo53_island.jpg   ISLAND rect, 16 m/px (5120 x 4096), plain
  topo53_<area>.jpg   ~2 m/px crops with a labelled 0.005 degree WGS84 graticule
  topo53_harbor_grid.jpg / topo53_island_grid.jpg   reduced QA copies with graticule
  topo53_index.json   machine-readable index (world rect, size, m/px, sheets, dates)

All images come from the tint-harmonised sheets (topo_classify.py): paper white, water tint and
woodland tint are mapped to common colours so the 15 differently faded prints join without
colour seams; line work and symbols are untouched.  Sea outside the sheet coverage is a flat fill.
"""
import json
import sys
import numpy as np
import cv2
from PIL import Image

from topo_common import *

Image.MAX_IMAGE_PIXELS = None

# area name -> (lon_w, lon_e, lat_s, lat_n) WGS84, and what to look for
CROPS = {
    'ford_island': ((-157.980, -157.942, 21.350, 21.381),
                    'Ford Island NAS: runway, hangar line and seaplane ramps (SW/S side), quays F-1..F-13 along the NW and SE shores, '
                    '(USS Utah) and (USS Arizona) wreck symbols, ferry line to the Navy Yard, Pearl City peninsula tip.'),
    'battleship_row': ((-157.966, -157.934, 21.344, 21.373),
                       'SE shore of Ford Island (mooring quays shown as short tick/T symbols off shore), (USS Arizona) wreck, '
                       'ferry track, Kuahua, Navy Yard piers, 1010 dock, Merry Point / Submarine Base finger piers.'),
    'navy_yard': ((-157.976, -157.924, 21.334, 21.373),
                  'Pearl Harbor Naval Shipyard: dry docks (slips cut into the shore W of 7th St), repair basin piers, 1010 dock, '
                  'Southeast Loch, Submarine Base piers, Kuahua, Hospital Point, Makalapa, upper/lower fuel tank farms (circle symbols).'),
    'hickam': ((-157.978, -157.914, 21.312, 21.350),
               'Hickam AFB: hangar line (5 large double hangars as hatched blocks along Hangar Ave), big barracks (cross-shaped), '
               'runways; NB the long E-W runways and Honolulu International Airport (John Rodgers) are 1940s-50s extensions.'),
    'harbor_entrance': ((-157.990, -157.932, 21.298, 21.353),
                        'Entrance channel, Fort Kamehameha (coast batteries along the shore), Bishop Point, Hammer Point, Iroquois Point, '
                        'Fort Weaver / Puuloa rifle range (W side), Hospital Point, Waipio Point.'),
    'pearl_city_middle_loch': ((-158.022, -157.952, 21.364, 21.407),
                               'Pearl City and its peninsula (Pan Am clipper base site at the tip), Middle Loch, Waipio Peninsula, '
                               'Waiawa, Oahu Railway along the shore, Kamehameha Hwy, Waipahu town (W edge).'),
    'west_loch': ((-158.040, -157.985, 21.328, 21.392),
                  'West Loch, Naval Ammunition Depot (post-1941 magazines and wharves on the W shore), Honouliuli, '
                  'Waipio Peninsula W shore, Waipahu, Oahu Railway.'),
    'ewa': ((-158.080, -158.012, 21.298, 21.356),
            'Ewa Marine Corps Air Station (mooring-mast field; X-pattern runways, much enlarged 1942-45), Ewa plantation town and mill, '
            'Oahu Railway main line, NAS Barbers Point (post-1941) to the SW edge.'),
    'wheeler_schofield': ((-158.092, -157.998, 21.462, 21.518),
                          'Wheeler AFB (hangar line along the N side of the field, flight line), Schofield Barracks quadrangles, '
                          'Wahiawa town, Wahiawa Reservoir (Lake Wilson), Kamehameha Hwy / Kunia Rd, Kolekole road to the W.'),
    'haleiwa': ((-158.140, -158.080, 21.565, 21.618),
                'Haleiwa town and Waialua Bay, the coastal Haleiwa airstrip (NE of town between the highway and the beach), '
                'Waialua mill town, Oahu Railway along the coast.'),
    'kahuku_opana': ((-158.035, -157.935, 21.662, 21.722),
                     'Kahuku Point, Kahuku airfield (Kahuku AAB runways near the point - built 1942), Kawela Bay, Opana (radar site hill '
                     '~230 ft S of Kawela Bay), Kahuku mill town, Kamehameha Hwy, railway.'),
    'kaneohe_mokapu': ((-157.800, -157.715, 21.422, 21.472),
                       'Mokapu Peninsula: Kaneohe NAS/MCAS runway, hangar line and seaplane ramps on the Kaneohe Bay side, Ulupau Crater, '
                       'Nuupia Ponds, Fort Hase area (E side).'),
    'bellows_waimanalo': ((-157.750, -157.685, 21.330, 21.388),
                          'Bellows AFB runways behind Waimanalo Beach, Waimanalo village and sugar land, Kalanianaole Hwy.'),
    'honolulu_harbor_downtown': ((-157.900, -157.838, 21.288, 21.328),
                                 'Honolulu Harbor piers, Aloha Tower, Sand Island, Kapalama Basin, Iwilei, downtown grid, '
                                 'Kewalo Basin, Keehi Lagoon seaplane runways (1940s).'),
    'waikiki_diamond_head': ((-157.848, -157.788, 21.2475, 21.296),
                             'Waikiki, Ala Wai Canal, Fort DeRussy, Kapiolani Park, Diamond Head crater (Fort Ruger), Kaimuki.'),
    'fort_shafter': ((-157.910, -157.862, 21.328, 21.368),
                     'Fort Shafter (Palm Circle), Tripler hospital (new 1948 complex on the ridge), Moanalua, Kalihi, Mapunapuna, '
                     'Keehi Lagoon shore, Oahu Railway / Dillingham Blvd.'),
}


def rect_from_ll(lon_w, lon_e, lat_s, lat_n, px=2.0):
    x0, z0 = lonlat_to_world(lon_w, lat_n)
    x1, z1 = lonlat_to_world(lon_e, lat_s)
    w = int(round((x1 - x0) / px))
    h = int(round((z1 - z0) / px))
    return dict(X0=float(x0), X1=float(x0 + w * px), Z0=float(z0), Z1=float(z0 + h * px)), w, h


def sheets_in(mos, rect, w, h):
    _, idx = mos.render(rect, max(8, w // 16), max(8, h // 16), return_index=True, fill_seams=False)
    ks = sorted(set(np.unique(idx).tolist()) - {-1})
    return [f"{mos.sheets[k].name} {mos.sheets[k].rec['year']}" for k in ks]


def render_reduced(mos, rect, w, h, f, strip=512):
    """Render at f-times oversampling (close to scan resolution) and box-reduce."""
    out = np.empty((h, w, 3), np.uint8)
    dz = (rect['Z1'] - rect['Z0']) / h
    for j0 in range(0, h, strip):
        j1 = min(h, j0 + strip)
        r = dict(X0=rect['X0'], X1=rect['X1'], Z0=rect['Z0'] + j0 * dz, Z1=rect['Z0'] + j1 * dz)
        a = mos.render(r, w * f, (j1 - j0) * f)
        out[j0:j1] = np.clip(np.rint(box_reduce(a, f)), 0, 255).astype(np.uint8)
        print(f'   rows {j0}-{j1} of {h}', flush=True)
    return out


def main():
    os.makedirs(REF, exist_ok=True)
    only = [a for a in sys.argv[1:] if not a.startswith('-')]
    mos = Mosaic(source='harm')
    index = {}
    idx_path = os.path.join(REF, 'topo53_index.json')
    if os.path.exists(idx_path):
        index = json.load(open(idx_path))

    def want(n):
        return not only or n in only

    if want('harbor'):
        a = render_reduced(mos, HARBOR, 4096, 4096, 2)
        Image.fromarray(a).save(os.path.join(REF, 'topo53_harbor.jpg'), quality=90, subsampling=0)
        index['topo53_harbor.jpg'] = dict(rect=HARBOR, size=[4096, 4096], m_per_px=4.0, graticule=False,
                                          sheets=sheets_in(mos, HARBOR, 4096, 4096))
        g = Image.fromarray(a).resize((2048, 2048), Image.LANCZOS)
        draw_graticule(g, HARBOR, 0.01, font_size=15)
        g.save(os.path.join(REF, 'topo53_harbor_grid.jpg'), quality=88)
        index['topo53_harbor_grid.jpg'] = dict(rect=HARBOR, size=[2048, 2048], m_per_px=8.0, graticule=0.01)
        del a
    if want('island'):
        a = render_reduced(mos, ISLAND, 5120, 4096, 8, strip=128)
        Image.fromarray(a).save(os.path.join(REF, 'topo53_island.jpg'), quality=90, subsampling=0)
        index['topo53_island.jpg'] = dict(rect=ISLAND, size=[5120, 4096], m_per_px=16.0, graticule=False,
                                          sheets=[f"{s.name} {s.rec['year']}" for s in mos.sheets])
        g = Image.fromarray(a).resize((2560, 2048), Image.LANCZOS)
        draw_graticule(g, ISLAND, 0.05, font_size=18)
        g.save(os.path.join(REF, 'topo53_island_grid.jpg'), quality=88)
        index['topo53_island_grid.jpg'] = dict(rect=ISLAND, size=[2560, 2048], m_per_px=32.0, graticule=0.05)
        del a
    for name, (ll, what) in CROPS.items():
        if not want(name):
            continue
        rect, w, h = rect_from_ll(*ll)
        a = mos.render(rect, w, h, interp=cv2.INTER_CUBIC)
        im = Image.fromarray(a)
        draw_graticule(im, rect, 0.005, font_size=20)
        fn = f'topo53_{name}.jpg'
        im.save(os.path.join(REF, fn), quality=88)
        index[fn] = dict(rect={k: round(v, 1) for k, v in rect.items()}, size=[w, h], m_per_px=2.0, graticule=0.005,
                         lonlat=dict(lon_w=ll[0], lon_e=ll[1], lat_s=ll[2], lat_n=ll[3]),
                         sheets=sheets_in(mos, rect, w, h), look_for=what)
        print(fn, w, h, index[fn]['sheets'], flush=True)
    with open(idx_path, 'w') as f:
        json.dump(index, f, indent=1)


if __name__ == '__main__':
    main()
