#!/usr/bin/env bash
# Rebuild the Oahu terrain rasters (assets/geo) from public data.  ~25 min, ~10 GB scratch.
#   PH_SCRATCH=/some/dir ./terrain_run_all.sh      (default scratch: see terrain_common.py)
# Needs: python3 with numpy, scipy, Pillow, rasterio; HTTPS access to the public AWS open-data
# buckets prd-tnm (USGS), sentinel-cogs (Element84) and elevation-tiles-prod (Mapzen).
set -euo pipefail
cd "$(dirname "$0")"
python3 terrain_01_dem.py            # USGS 3DEP 1/3" -> 8 m world grid (land heights + DEM water)
python3 terrain_03_bathy_tiles.py    # terrarium z12 tiles -> open-ocean sea floor
python3 terrain_02_s2_catalog.py     # list Sentinel-2 L2A scenes, score cloud over Oahu (SCL)
python3 terrain_04_s2_fetch.py       # greedy date selection + window downloads (UTM 10 m)
python3 terrain_05_s2_composite.py   # cloud-free rank composite
python3 terrain_06_s2_to_world.py    # warp composite to the 8 m world grid
python3 terrain_07_mask.py           # sea mask, 1941 edits (reef runway, dry docks), land heights
python3 terrain_08_bathy.py          # reef / deep classes, synthetic bathymetry, harbor depth model
python3 terrain_09_color.py          # cleaned natural-colour reflectance (in-painting, deep ocean)
python3 terrain_10_class.py          # land-cover classes
python3 terrain_11_export.py         # PNG / JPG assets, terrain_meta.json, float copies
python3 terrain_12_qa.py             # QA previews + assertions on the written files
