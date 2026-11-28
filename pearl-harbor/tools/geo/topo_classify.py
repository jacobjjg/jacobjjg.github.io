"""Per-sheet colour calibration and symbol/tint classification of the 1952-54 USGS quads.

All classification is done in scan-pixel space (2.03 m/px) with a calibration that is
specific to each scan, because the 15 scans differ a lot in ink density and colour cast
(the water tint ranges from saturated cyan to a 3 % grey).  The class layers are later
warped into the world frame by topo_common.Mosaic exactly like the RGB.

Layers (uint8, 255 = yes):
  water : blue water tint (sea, harbour, ponds, reservoirs)
  wood  : green woodland / scrub tint
  pink  : red-dot "urban area" tint (areas where only landmark buildings are shown)
  black : solid black building symbols (dense black blobs, not line work / lettering)
  brown : brown contour ink (used for registration only)
  marsh : blue marsh/swamp pattern on land (tufts) - reported separately, not water
"""
import os
import numpy as np
import cv2
from scipy import ndimage as ndi

from topo_common import (ISLAND, DEM8, TMP, Sheet, world_to_px)

CAL_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'topo_colour_calibration.json')


def dem_on_sheet(sheet, step=1, corrected=True, dem=None):
    """Modern DEM (8 m ISLAND grid from topo_01_download.py) resampled onto the scan pixel lattice
    (every `step`-th pixel).  Water / no data = 0."""
    dem = np.load(DEM8, mmap_mode='r') if dem is None else dem
    H, W = dem.shape
    cols = np.arange(0, sheet.width, step, dtype=np.float64)
    rows = np.arange(0, sheet.height, step, dtype=np.float64)
    # px -> world is smooth: evaluate on a coarse lattice and interpolate bilinearly
    cc = np.linspace(0, sheet.width - 1, 33)
    rr = np.linspace(0, sheet.height - 1, 33)
    CX, CZ = sheet.px_to_world(*np.meshgrid(cc, rr), corrected=corrected)
    di, dj = world_to_px(ISLAND, W, H, CX, CZ)
    fx = (cols / (sheet.width - 1) * 32).astype(np.float32)
    fy = (rows / (sheet.height - 1) * 32).astype(np.float32)
    FX, FY = np.meshgrid(fx, fy)
    mi = cv2.remap(di.astype(np.float32), FX, FY, cv2.INTER_LINEAR)
    mj = cv2.remap(dj.astype(np.float32), FX, FY, cv2.INTER_LINEAR)
    j0, j1 = max(0, int(mj.min()) - 3), min(H, int(mj.max()) + 4)
    i0, i1 = max(0, int(mi.min()) - 3), min(W, int(mi.max()) + 4)
    sub = np.array(dem[j0:j1, i0:i1])
    return cv2.remap(sub, mi - i0, mj - j0, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0.0)


def neat_mask(sheet, inset=4):
    """Boolean scan-pixel mask of the map body (inside the neat line)."""
    lo = np.linspace(sheet.lon_w, sheet.lon_e, 50)
    la = np.linspace(sheet.lat_s, sheet.lat_n, 50)
    ring = np.concatenate([
        np.stack(sheet.ohd_to_px(lo, np.full(50, sheet.lat_n)), 1),
        np.stack(sheet.ohd_to_px(np.full(50, sheet.lon_e), la[::-1]), 1),
        np.stack(sheet.ohd_to_px(lo[::-1], np.full(50, sheet.lat_s)), 1),
        np.stack(sheet.ohd_to_px(np.full(50, sheet.lon_w), la), 1)])
    m = np.zeros((sheet.height, sheet.width), np.uint8)
    cv2.fillPoly(m, [np.round(ring).astype(np.int32)], 1)
    if inset:
        m = cv2.erode(m, np.ones((2 * inset + 1, 2 * inset + 1), np.uint8))
    return m.astype(bool)


def body_mask(sheet, inset=3):
    """Map body: inside the neat line, plus the printed tab west of it on the Kaena sheet."""
    m = neat_mask(sheet, inset)
    if sheet.name == 'Kaena':
        from topo_common import kaena_tab
        m |= kaena_tab(sheet)
    return m


def _mode_colour(px):
    """Robust dominant colour of an (N,3) sample."""
    q = (px // 6).astype(np.int32)
    key = q[:, 0] * 4096 + q[:, 1] * 64 + q[:, 2]
    u, c = np.unique(key, return_counts=True)
    k = u[np.argmax(c)]
    sel = px[key == k]
    cen = sel.mean(0)
    near = px[(np.abs(px - cen) < 7).all(1)]
    return near.mean(0)


def calibrate(sheet, dem_s4=None):
    """Reference colours of one scan: paper (unprinted land), water tint, green tint."""
    img = sheet.img
    nm = neat_mask(sheet, 12)[::4, ::4]
    small = cv2.blur(img, (5, 5))[::4, ::4].astype(np.float32)
    e = dem_on_sheet(sheet, 4, corrected=False) if dem_s4 is None else dem_s4
    sea = e <= 0.3
    d_sea = ndi.distance_transform_edt(sea) * 8.1
    d_land = ndi.distance_transform_edt(~sea) * 8.1
    land_px = small[nm & (d_land > 80)]
    # paper = brightest dominant land colour
    bright = land_px[land_px.min(1) > 190]
    paper = _mode_colour(bright if len(bright) > 2000 else land_px)
    cal = dict(paper=[float(v) for v in paper])
    sea_px = small[nm & (d_sea > 250)]
    if len(sea_px) > 800:
        cal['water'] = [float(v) for v in _mode_colour(sea_px)]
    else:
        cal['water'] = None
    # green tint: dominant saturated yellow-green on land
    n = land_px / paper
    g = land_px[(n[:, 2] < 0.75) & (n[:, 1] > 0.72) & (n[:, 1] - n[:, 0] > -0.06) & (n[:, 0] < 0.97)]
    cal['green'] = [float(v) for v in _mode_colour(g)] if len(g) > 3000 else None
    cal['n_sea'] = int(len(sea_px))
    return cal


def tint_axis(norm, ref_n):
    """Project (norm-1) on the paper->tint axis.  Returns (t, resid): t=0 paper, t=1 tint."""
    w = np.asarray(ref_n, np.float32) - 1.0
    d = norm - 1.0
    t = (d @ w) / float(w @ w)
    r = np.linalg.norm(d - t[..., None] * w, axis=-1)
    return t, r


def classify_sheet(sheet, cal):
    """Return dict of uint8 layers (scan-pixel space) for one sheet."""
    img = sheet.img
    H, W = img.shape[:2]
    paper = np.array(cal['paper'], np.float32)
    body = body_mask(sheet, 3)
    out = {}
    f = cv2.GaussianBlur(img, (0, 0), 0.8).astype(np.float32) / paper      # light de-noise
    R, G, B = f[..., 0], f[..., 1], f[..., 2]
    mx = f.max(-1)
    mn = f.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-3)

    # ---- black (solid building symbols): dark, unsaturated, and survives an opening
    dark = (mx < 0.45)
    blk = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN,
                           cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    out['black'] = (blk.astype(bool) & body).astype(np.uint8) * 255
    out['dark'] = (dark & body).astype(np.uint8) * 255

    # ---- brown contour ink
    hsv = cv2.cvtColor(np.clip(f, 0, 1).astype(np.float32), cv2.COLOR_RGB2HSV)
    hue = hsv[..., 0]
    brown = (hue > 10) & (hue < 38) & (sat > 0.30) & (mx > 0.45) & (mx < 0.97) & (G < 0.86) & (R - G > 0.10) & (G - B > 0.04)
    out['brown'] = (brown & body).astype(np.uint8) * 255

    # ---- red ink (roads, urban-tint dots)
    red = ((hue < 12) | (hue > 340)) & (sat > 0.25) & (R > 0.7) & (R - G > 0.14) & (np.abs(G - B) < 0.16)

    # ---- water tint -------------------------------------------------------------
    if cal.get('water') is not None:
        wn = np.array(cal['water'], np.float32) / paper
        wlen = float(np.linalg.norm(wn - 1))
        t, r = tint_axis(f, wn)
        rthr = max(0.030, 0.40 * wlen)
        onaxis = (r < rthr) & (t > -0.8) & (t < 2.2)
        # keep clear of any ink: anti-aliased edges of black line work are grey and would
        # otherwise fall on the paper->tint axis of the faint-tint scans
        ink = cv2.dilate((~onaxis).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
        clean = onaxis & ~ink
        # normalised convolution of t over "clean" (paper..tint axis) pixels
        sig = 3.0 if wlen > 0.10 else 4.5
        wgt = cv2.GaussianBlur(clean.astype(np.float32), (0, 0), sig)
        ts = cv2.GaussianBlur(np.where(clean, t, 0).astype(np.float32), (0, 0), sig) / np.maximum(wgt, 1e-3)
        ok = (wgt > 0.06) & body
        # threshold at the valley between the land (t~0) and water (t~1) modes of this scan
        hist = np.bincount(np.clip((ts[ok][::7] * 50 + 50), 0, 149).astype(np.int32), minlength=150).astype(np.float64)
        hist = np.convolve(hist, np.ones(5) / 5, mode='same')
        lo, hi = 50 + int(0.22 * 50), 50 + int(0.72 * 50)
        thr = (lo + int(np.argmin(hist[lo:hi + 1])) - 50) / 50.0
        cal['t_thr'] = float(thr)
        core = ((ts > thr) & ok).astype(np.uint8)
        # keep only water bodies with a solid interior (>= ~30 px across): drops the speckle that
        # unevenly toned paper produces on the faint-tint scans (and line-like streams)
        solid = cv2.GaussianBlur(core.astype(np.float32), (0, 0), 8.0) > 0.9
        n, lab = cv2.connectedComponents(core, connectivity=4)
        keep = np.zeros(n, bool)
        keep[np.unique(lab[solid & (core > 0)])] = True
        keep[0] = False
        water = keep[lab]
        out['water_raw'] = (water & body).astype(np.uint8) * 255
        out['t_water'] = np.clip(ts * 100 + 50, 0, 255).astype(np.uint8)
    else:
        out['water_raw'] = np.zeros((H, W), np.uint8)

    # ---- green woodland tint ------------------------------------------------------
    # yellow-green: blue strongly absorbed, green high, red moderately high
    fb = cv2.GaussianBlur(f, (0, 0), 2.0)
    Rb, Gb, Bb = fb[..., 0], fb[..., 1], fb[..., 2]
    green = (Bb < 0.80 * np.minimum(Gb, 1.0)) & (Gb > 0.62) & (Gb - Rb > -0.07) & (Gb - Bb > 0.16) & (Rb < 0.99)
    out['wood_raw'] = (green & body).astype(np.uint8) * 255

    # ---- pink urban tint: red dot screen => local red-ink density moderate, on light ground
    fb6 = cv2.GaussianBlur(f, (0, 0), 5.0)
    brown_d = cv2.GaussianBlur(brown.astype(np.float32), (0, 0), 8.0)
    pinkish = (fb6[..., 0] > 0.80) & (fb6[..., 0] - fb6[..., 1] > 0.05) & (fb6[..., 0] - fb6[..., 2] > 0.04) & \
              (np.abs(fb6[..., 1] - fb6[..., 2]) < 0.10) & (brown_d < 0.14)
    out['pink_raw'] = (pinkish & body).astype(np.uint8) * 255
    out['red'] = (red & body).astype(np.uint8) * 255
    return out


LAYER_DIR = os.path.join(TMP, 'layers')


def layer_path(sheet_name, layer):
    return os.path.join(LAYER_DIR, f"{sheet_name.replace(' ', '_')}_{layer}.png")


def load_layer(sheet_name, layer):
    return cv2.imread(layer_path(sheet_name, layer), cv2.IMREAD_UNCHANGED)


FINAL_LAYERS = ('water', 'wood', 'pink', 'bld', 'urban')
STD_PAPER = np.array([253, 251, 240], np.float32)
STD_WATER = np.array([188, 221, 236], np.float32)
STD_WOOD = np.array([200, 228, 158], np.float32)


def final_path(sheet_name, kind):
    return os.path.join(LAYER_DIR, f"{sheet_name.replace(' ', '_')}_{kind}.npy")


def _remove_small(m, min_area):
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), 8)
    keep = st[:, cv2.CC_STAT_AREA] >= min_area
    keep[0] = False
    return keep[lab]


def _fill_holes(m, max_area, veto=None, veto_frac=0.03):
    """Fill background components of m smaller than max_area (unless they hold `veto` evidence)."""
    inv = (~m).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 4)
    area = st[:, cv2.CC_STAT_AREA]
    fill = area < max_area
    fill[0] = False
    if veto is not None:
        v = np.bincount(lab[veto], minlength=n)
        fill &= v < veto_frac * np.maximum(area, 1)
    return m | fill[lab]


def finalize_sheet(sheet, cal):
    """Clean the raw class layers into final layers and build the tint-harmonised RGB."""
    name = sheet.name
    raw = {k: load_layer(name, k) > 0 for k in ('water_raw', 'wood_raw', 'pink_raw', 'dark', 'brown', 'red')}
    body = body_mask(sheet, 3)
    k = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
    mo = lambda m, op, n: cv2.morphologyEx(m.astype(np.uint8), op, k(n)).astype(bool)

    wood = mo(mo(raw['wood_raw'], cv2.MORPH_CLOSE, 7), cv2.MORPH_OPEN, 5)
    wood = _fill_holes(_remove_small(wood, 200), 1500)
    pink = mo(raw['pink_raw'], cv2.MORPH_CLOSE, 9)
    pink = _fill_holes(_remove_small(mo(pink, cv2.MORPH_OPEN, 9), 1500), 4000)
    # buildings: solid black symbols (4x4 opening removes line work and most lettering) plus
    # hatched/chequered large-building symbols (high local density of dark ink)
    dark = raw['dark']
    # (a) large solid symbols: a 5x5 opening removes line work and nearly all lettering on land;
    #     what is left of very bold labels is hollow/concave (low solidity) and is dropped
    op5 = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    bld = np.zeros(op5.shape, np.uint8)
    cnts, _ = cv2.findContours(op5, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    good = []
    for c in cnts:
        area = cv2.contourArea(c) + 0.5 * len(c) + 1.0
        if area < 3000:
            hull = cv2.contourArea(cv2.convexHull(c)) + 0.5 * len(c) + 1.0
            if area / hull < 0.5:
                continue
        good.append(c)
    cv2.drawContours(bld, good, -1, 1, cv2.FILLED)
    bld = bld.astype(bool) & op5.astype(bool)
    # (b) house symbols: small compact solid squares (4-7 px) that the 5x5 opening erases
    op3 = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n3, lab3, st3, _ = cv2.connectedComponentsWithStats(op3, 4)
    bw, bh, ar = st3[:, cv2.CC_STAT_WIDTH], st3[:, cv2.CC_STAT_HEIGHT], st3[:, cv2.CC_STAT_AREA]
    house = (ar >= 12) & (ar <= 64) & (np.maximum(bw, bh) <= 9) & (np.minimum(bw, bh) >= 3) & \
            (ar >= 0.72 * bw * bh) & (np.maximum(bw, bh) <= 1.6 * np.minimum(bw, bh))
    house[0] = False
    bld |= house[lab3]
    del op3, lab3, op5
    dd = cv2.GaussianBlur(dark.astype(np.float32), (0, 0), 4.0)
    hatch = mo(dd > 0.36, cv2.MORPH_OPEN, 11)
    # bunched contours on cliffs print almost black: no building symbols where brown ink is dense
    brown_d = cv2.GaussianBlur(raw['brown'].astype(np.float32), (0, 0), 8.0)
    bld = (bld | hatch) & body & (brown_d < 0.16)
    del brown_d, dd

    water = raw['water_raw']
    evidence = pink | wood
    water = _fill_holes(water, 2500, veto=evidence)
    water = _remove_small(water, 600)
    # DEM-assisted completion: blank (ink-free, untinted) map areas that are open water in the
    # modern DEM and are mostly bounded by mapped water (e.g. the untinted seaplane runways of
    # Keehi Lagoon on the Honolulu sheet) are taken as water.
    e = dem_on_sheet(sheet, 1, corrected=True)
    dem_water = cv2.erode((e <= 0.3).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    ink = cv2.GaussianBlur((dark | raw['brown'] | raw['red']).astype(np.float32), (0, 0), 6.0)
    blank = (~water) & (~evidence) & (~bld) & (ink < 0.10) & dem_water & body
    n, lab, st, _ = cv2.connectedComponentsWithStats(blank.astype(np.uint8), 4)
    if n > 1:
        ring = cv2.dilate(blank.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool) & ~blank
        # perimeter pixels of each blank component and how many of them are mapped water
        lab_d = cv2.dilate(lab.astype(np.float32), np.ones((9, 9), np.uint8)).astype(np.int32)
        per = np.bincount(lab_d[ring], minlength=n).astype(np.float64)
        per_w = np.bincount(lab_d[ring & water], minlength=n).astype(np.float64)
        ok = (st[:, cv2.CC_STAT_AREA] >= 200) & (per_w > 0.5 * np.maximum(per, 1))
        ok[0] = False
        added = ok[lab]
        cal['water_dem_assisted_px'] = int(added.sum())
        water = water | added
        water = _fill_holes(water, 2500, veto=evidence)
    del e, dem_water, ink, blank
    wood &= ~water
    pink &= ~water
    # built-up = urban tint + dense building symbols, closed into blobs
    dens = cv2.GaussianBlur((bld & ~water).astype(np.float32), (0, 0), 25.0)
    urban = pink | (dens > 0.030)
    urban = mo(urban, cv2.MORPH_CLOSE, 31)
    urban = _fill_holes(_remove_small(urban, 5000), 12000) & ~water & body
    stack = np.stack([water & body, wood & body, pink & body, bld, urban], -1).astype(np.uint8) * 255
    np.save(final_path(name, 'layers'), stack)

    # ---- tint-harmonised RGB: paper -> STD_PAPER, water tint -> STD_WATER, wood tint -> STD_WOOD
    paper = np.array(cal['paper'], np.float32)
    gain = np.ones(stack.shape[:2] + (3,), np.float32)
    if cal.get('water') is not None:
        fw = (STD_WATER / STD_PAPER) / np.clip(np.array(cal['water'], np.float32) / paper, 0.2, 1.0)
        a = cv2.GaussianBlur(raw['water_raw'].astype(np.float32), (0, 0), 1.2)[..., None]
        gain = gain * (1 - a) + fw * a
    if cal.get('green') is not None:
        fg = (STD_WOOD / STD_PAPER) / np.clip(np.array(cal['green'], np.float32) / paper, 0.15, 1.0)
        a = cv2.GaussianBlur(wood.astype(np.float32), (0, 0), 1.2)[..., None]
        gain = gain * (1 - a) + fg * a
    gain *= (STD_PAPER / paper)
    harm = np.clip(sheet.img.astype(np.float32) * gain, 0, 255).astype(np.uint8)
    np.save(final_path(name, 'harm'), harm)
    return {n: round(float(stack[..., i].mean() / 255), 3) for i, n in enumerate(FINAL_LAYERS)}


def main():
    """Stage 1 (--raw): calibrate + classify every sheet, cache raw layers as PNG in TMP/layers.
    Stage 2 (--final): clean layers, DEM-assisted water completion, harmonised RGB (.npy).
    Default: both.  Optional sheet names restrict the run."""
    import json
    import sys
    from topo_common import SHEETS, load_registration
    os.makedirs(LAYER_DIR, exist_ok=True)
    only = [a for a in sys.argv[1:] if not a.startswith('-')]
    do_raw = '--raw' in sys.argv or '--final' not in sys.argv
    do_final = '--final' in sys.argv or '--raw' not in sys.argv
    cals = json.load(open(CAL_JSON)) if os.path.exists(CAL_JSON) else {}
    reg = load_registration()
    for rec in SHEETS:
        if only and rec['name'] not in only:
            continue
        s = Sheet(rec, reg)
        if do_raw:
            cal = calibrate(s)
            cals[s.name] = cal
            lay = classify_sheet(s, cal)
            for k, v in lay.items():
                cv2.imwrite(layer_path(s.name, k), v)
            print(s.name, 'raw', {k: round(float((v > 0).mean()), 3) for k, v in lay.items() if k != 't_water'}, flush=True)
            del lay
        if do_final:
            print(s.name, 'final', finalize_sheet(s, cals[s.name]), flush=True)
        s.free()
        with open(CAL_JSON, 'w') as f:
            json.dump(cals, f, indent=1)


if __name__ == '__main__':
    main()
