"""geo.py - the one scene frame shared by every Omaha library (keep tiny and stable).

  import geo
  x, y = geo.ll_to_xy(49.3791, -0.9028)      # WGS84 lat/lon -> local metres
  lat, lon = geo.xy_to_ll(x, y)
  z_msl = geo.lw_to_msl(z_lw)                 # research heights (above 6 June 1944 morning low water) -> scene z

Frame: origin at 49.3690 N, 0.8820 W (near Les Moulins, the D-3 draw); +X east, +Y north, +Z up; Blender units = metres.
Equirectangular projection with cos(lat0) scaling (error < 1 m over the 8 km of the film's ground).
Vertical datum: z = 0 is mean sea level (Ordnance datum).  The research dossiers (research/defences.json) give heights
above the morning LOW WATER of 6 June 1944; with a 5.5 m range (defences.json tide.range) mean sea level sits mid-range,
2.75 m above that low water, so z_scene = z_lw - LW_BELOW_MSL.
"""
import math

LAT0 = 49.3690
LON0 = -0.8820
R_EARTH = 6371008.8                      # mean Earth radius (m)
M_PER_DEG_LAT = R_EARTH * math.pi / 180.0
M_PER_DEG_LON = M_PER_DEG_LAT * math.cos(math.radians(LAT0))
LW_BELOW_MSL = 2.75                      # morning low water of 6 June 1944 is 2.75 m below mean sea level (half the 5.5 m range)


def ll_to_xy(lat, lon):
    return (lon - LON0) * M_PER_DEG_LON, (lat - LAT0) * M_PER_DEG_LAT


def xy_to_ll(x, y):
    return LAT0 + y / M_PER_DEG_LAT, LON0 + x / M_PER_DEG_LON


def lw_to_msl(z_lw):
    """Height above the 6 June 1944 morning low water (research convention) -> scene z (mean sea level)."""
    return z_lw - LW_BELOW_MSL


def msl_to_lw(z):
    return z + LW_BELOW_MSL


def bearing_to_vec(az_deg):
    """Compass bearing (degrees clockwise from north) -> unit (x, y) in the scene frame."""
    a = math.radians(az_deg)
    return math.sin(a), math.cos(a)
