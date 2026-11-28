"""Reflectance -> display sRGB tone mapping shared by the colour outputs and QA."""
import numpy as np

# tuned on the Oahu composite: rich greens, red soils, turquoise reefs, deep-blue ocean
BLACK = np.array([0.004, 0.006, 0.012], np.float32)    # residual path radiance per R,G,B
GAIN = np.array([3.05, 3.05, 2.95], np.float32)
GAMMA = 2.05
SAT = 1.22
CONTRAST = 0.22                                         # 0 = none; strength of the S-curve


def tonemap(rgb):
    """rgb: float array (...,3) of surface reflectance (R,G,B) -> uint8 sRGB."""
    x = np.clip((rgb - BLACK) * GAIN, 0, None)
    x = x / (1 + 0.35 * x)                              # soft shoulder: sand / roofs keep detail
    x = np.clip(x, 0, 1) ** (1 / GAMMA)
    lum = (0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2])[..., None]
    x = lum + (x - lum) * SAT
    x = np.clip(x, 0, 1)
    x = x + CONTRAST * (x * x * (3 - 2 * x) - x)        # gentle S-curve
    return (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)
