#!/usr/bin/env python3
"""Quick tone-mapped previews of the cleaned colour (used while tuning)."""
import sys, numpy as np
from PIL import Image
from terrain_common import *
from terrain_tone import tonemap
ch = [np.load(f'{TMP}/build/rgb8_{c}.npy', mmap_mode='r') for c in 'RGB']
sl = (slice(HARBOR_ROW0, HARBOR_ROW0 + 2048), slice(HARBOR_COL0, HARBOR_COL0 + 2048))
img = tonemap(np.stack([c[sl] for c in ch], -1).astype(np.float32) / 10000)
Image.fromarray(img).resize((1024, 1024), Image.LANCZOS).save(TMP + '/color_harbor_half.jpg', quality=92)
Image.fromarray(img[300:1100, 500:1500]).save(TMP + '/color_harbor_crop.jpg', quality=93)
Image.fromarray(img[1100:1900, 900:1900]).save(TMP + '/color_harbor_reef.jpg', quality=93)
Image.fromarray(tonemap(np.stack([c[::8, ::8] for c in ch], -1).astype(np.float32) / 10000)).save(TMP + '/color_island.jpg', quality=92)
