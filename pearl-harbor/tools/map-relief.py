#!/usr/bin/env python3
"""MAP data preparation (raster part): North Pacific relief + bathymetry -> assets/geo/pacific_relief.jpg

  python3 -I tools/map-relief.py <tiles_dir> [out.jpg]

Input: zoom-5 "terrarium" elevation tiles (Mapzen / AWS Open Data terrain tiles: SRTM, GMTED, ETOPO1 and others; see
https://registry.opendata.aws/terrain-tiles/), named 5_<x>_<y>.png, x = 23..31 and 0..8, y = 7..18.  Fetch with
  curl -o 5_${x}_${y}.png https://s3.amazonaws.com/elevation-tiles-prod/terrarium/5/${x}/${y}.png
(elevation in metres = R*256 + G + B/256 - 32768).  The tiles are needed only to run this tool.

Output: an equirectangular (plate carree) RGB JPEG, 4096 x 2048, covering lon 85 E .. 275 E (= 85 W), lat 70 N .. 25 S:
  R  elevation code   sea:  code = 127 - 127*sqrt(depth/10000 m)     land: code = 128 + 127*sqrt(height/6400 m)
  G  hill-shade       light from the north-west (plus a little from the west), 0.5 = flat
  B  local relief     elevation minus its ~60 km average, 0.5 = level (ridges and seamounts bright, trenches dark)
The map shader colours it at run time (src/systems/map/index.js); land / sea is decided by the vector coastline, not by R.
"""
import math
import sys
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

tiles = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'geo', 'pacific_relief.jpg')

Z, N, TS = 5, 32, 256
XS = list(range(23, 32)) + list(range(0, 9))
YS = list(range(7, 19))
LON0, LON1, LAT_N, LAT_S = 85.0, 275.0, 70.0, -25.0
W, H = 4096, 2048

mos = np.zeros((len(YS) * TS, len(XS) * TS), np.float32)
for j, y in enumerate(YS):
    for i, x in enumerate(XS):
        im = np.asarray(Image.open(os.path.join(tiles, f'5_{x}_{y}.png')).convert('RGB')).astype(np.float32)
        mos[j * TS:(j + 1) * TS, i * TS:(i + 1) * TS] = im[..., 0] * 256.0 + im[..., 1] + im[..., 2] / 256.0 - 32768.0
print('mosaic', mos.shape, 'elevation range', float(mos.min()), float(mos.max()))

# equirectangular target grid -> web-mercator mosaic pixel coordinates
lon = LON0 + (np.arange(W) + 0.5) / W * (LON1 - LON0)
lat = LAT_N - (np.arange(H) + 0.5) / H * (LAT_N - LAT_S)
X = ((lon + 180.0) % 360.0) / 360.0 * N * TS
col = (X - XS[0] * TS) % (N * TS) - 0.5
latr = np.radians(lat)
Y = (1.0 - np.arcsinh(np.tan(latr)) / math.pi) / 2.0 * N * TS
row = Y - YS[0] * TS - 0.5
# mercator oversamples toward the poles: pre-blur the mosaic a little where the target grid is coarser than the source
mos_s = gaussian_filter(mos, 0.6)
cc, rr = np.meshgrid(col, row)
elev = map_coordinates(mos_s, [rr, cc], order=1, mode='nearest').astype(np.float32)
print('equirect', elev.shape, float(elev.min()), float(elev.max()))

# ---- hill-shade ----------------------------------------------------------------------------------------
dy = (LAT_N - LAT_S) / H * 111195.0                       # metres per pixel, north-south
dx = dy * np.cos(latr)[:, None]                           # east-west shrinks with latitude
es = gaussian_filter(elev, 0.7)
gx = (np.roll(es, -1, axis=1) - np.roll(es, 1, axis=1)) / (2.0 * dx)      # d/d east
gy = -(np.roll(es, -1, axis=0) - np.roll(es, 1, axis=0)) / (2.0 * dy)     # d/d north
gx[:, 0] = gx[:, 1]; gx[:, -1] = gx[:, -2]; gy[0, :] = gy[1, :]; gy[-1, :] = gy[-2, :]
ve = np.where(elev >= 0.0, 10.0, 16.0).astype(np.float32)                 # vertical exaggeration: land / sea floor
ve = gaussian_filter(ve, 1.5)


def shade(az_deg, alt_deg):
    az, alt = math.radians(az_deg), math.radians(alt_deg)
    lx, ly, lz = math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)   # east, north, up
    nx, ny = -gx * ve, -gy * ve
    nl = (nx * lx + ny * ly + lz) / np.sqrt(nx * nx + ny * ny + 1.0)
    return nl - lz


sh = 0.75 * shade(315.0, 45.0) + 0.25 * shade(270.0, 40.0)
G = np.clip(0.5 + sh * 0.95, 0.0, 1.0)

# ---- local relief ----------------------------------------------------------------------------------------
lr = elev - gaussian_filter(elev, 12.0)
B = np.clip(0.5 + lr / 3600.0, 0.0, 1.0)

# ---- elevation code ----------------------------------------------------------------------------------------
depth = np.clip(-elev, 0.0, 10000.0)
height = np.clip(elev, 0.0, 6400.0)
R = np.where(elev < 0.0, 127.0 - 127.0 * np.sqrt(depth / 10000.0), 128.0 + 127.0 * np.sqrt(height / 6400.0))

rgb = np.dstack([np.clip(np.round(R), 0, 255), np.round(G * 255.0), np.round(B * 255.0)]).astype(np.uint8)
Image.fromarray(rgb, 'RGB').save(out, quality=88, subsampling=0, optimize=True)
print(out, os.path.getsize(out) // 1024, 'KB')
