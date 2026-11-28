// Star field for the night of 6/7 December 1941: the naked-eye bright stars at their real places, the
// planets that were up that night, and a statistically correct faint field (deterministic).
//
// BRIGHT: [name, right ascension (hours), declination (deg), visual magnitude, B-V colour index], J2000.
// Compiled from standard bright-star values; good to a fraction of a degree (plenty for a wide shot,
// verify against a catalogue before using any star in a close-up).  Positions are precessed to 1941.9.
import * as THREE from 'three';
import { rng } from '../../core/math.js';

export const BRIGHT = [
  ['Sirius', 6.752, -16.716, -1.46, 0.00], ['Canopus', 6.399, -52.696, -0.74, 0.15], ['Rigil Kentaurus', 14.660, -60.834, -0.27, 0.71],
  ['Arcturus', 14.261, 19.182, -0.05, 1.23], ['Vega', 18.616, 38.784, 0.03, 0.00], ['Capella', 5.278, 45.998, 0.08, 0.80],
  ['Rigel', 5.242, -8.202, 0.13, -0.03], ['Procyon', 7.655, 5.225, 0.34, 0.42], ['Achernar', 1.629, -57.237, 0.46, -0.16],
  ['Betelgeuse', 5.919, 7.407, 0.50, 1.85], ['Hadar', 14.064, -60.373, 0.61, -0.23], ['Altair', 19.846, 8.868, 0.77, 0.22],
  ['Acrux', 12.443, -63.099, 0.76, -0.24], ['Aldebaran', 4.599, 16.509, 0.85, 1.54], ['Antares', 16.490, -26.432, 0.96, 1.83],
  ['Spica', 13.420, -11.161, 0.97, -0.23], ['Pollux', 7.755, 28.026, 1.14, 1.00], ['Fomalhaut', 22.961, -29.622, 1.16, 0.09],
  ['Deneb', 20.690, 45.280, 1.25, 0.09], ['Mimosa', 12.795, -59.689, 1.25, -0.23], ['Regulus', 10.139, 11.967, 1.35, -0.11],
  ['Adhara', 6.977, -28.972, 1.50, -0.21], ['Castor', 7.577, 31.888, 1.58, 0.03], ['Shaula', 17.560, -37.104, 1.63, -0.22],
  ['Gacrux', 12.519, -57.113, 1.63, 1.59], ['Bellatrix', 5.419, 6.350, 1.64, -0.22], ['Elnath', 5.438, 28.608, 1.65, -0.13],
  ['Miaplacidus', 9.220, -69.717, 1.68, 0.00], ['Alnilam', 5.604, -1.202, 1.69, -0.19], ['Alnair', 22.137, -46.961, 1.74, -0.13],
  ['Alnitak', 5.679, -1.943, 1.77, -0.21], ['Alioth', 12.900, 55.960, 1.77, -0.02], ['Dubhe', 11.062, 61.751, 1.79, 1.07],
  ['Mirfak', 3.405, 49.861, 1.79, 0.48], ['Wezen', 7.140, -26.393, 1.84, 0.68], ['Regor', 8.158, -47.337, 1.78, -0.22],
  ['Sargas', 17.622, -42.998, 1.87, 0.40], ['Kaus Australis', 18.403, -34.385, 1.85, -0.03], ['Avior', 8.375, -59.510, 1.86, 1.28],
  ['Alkaid', 13.792, 49.313, 1.86, -0.19], ['Menkalinan', 5.992, 44.947, 1.90, 0.03], ['Atria', 16.811, -69.028, 1.92, 1.44],
  ['Alhena', 6.629, 16.399, 1.93, 0.00], ['Peacock', 20.427, -56.735, 1.94, -0.20], ['Alsephina', 8.745, -54.709, 1.96, 0.04],
  ['Mirzam', 6.378, -17.956, 1.98, -0.23], ['Alphard', 9.460, -8.659, 1.98, 1.44], ['Polaris', 2.530, 89.264, 1.98, 0.60],
  ['Hamal', 2.120, 23.462, 2.00, 1.15], ['Algieba', 10.333, 19.842, 2.08, 1.15], ['Diphda', 0.726, -17.987, 2.02, 1.02],
  ['Mizar', 13.399, 54.925, 2.04, 0.02], ['Nunki', 18.921, -26.297, 2.02, -0.22], ['Menkent', 14.111, -36.370, 2.06, 1.01],
  ['Mirach', 1.162, 35.621, 2.05, 1.57], ['Alpheratz', 0.140, 29.091, 2.06, -0.11], ['Rasalhague', 17.582, 12.560, 2.07, 0.15],
  ['Kochab', 14.845, 74.156, 2.08, 1.47], ['Saiph', 5.796, -9.670, 2.09, -0.17], ['Denebola', 11.818, 14.572, 2.13, 0.09],
  ['Algol', 3.136, 40.956, 2.12, -0.05], ['Tiaki', 22.711, -46.885, 2.10, 1.60], ['Muhlifain', 12.692, -48.960, 2.17, -0.01],
  ['Aspidiske', 9.285, -59.275, 2.25, 0.18], ['Suhail', 9.133, -43.433, 2.21, 1.66], ['Alphecca', 15.578, 26.715, 2.23, -0.02],
  ['Mintaka', 5.533, -0.299, 2.23, -0.22], ['Sadr', 20.371, 40.257, 2.20, 0.68], ['Eltanin', 17.943, 51.489, 2.23, 1.52],
  ['Schedar', 0.675, 56.537, 2.23, 1.17], ['Naos', 8.060, -40.003, 2.25, -0.26], ['Almach', 2.065, 42.330, 2.26, 1.37],
  ['Caph', 0.153, 59.150, 2.27, 0.34], ['Izar', 14.750, 27.074, 2.37, 0.97], ['Dschubba', 16.006, -22.622, 2.32, -0.12],
  ['Larawag', 16.836, -34.293, 2.29, 1.15], ['Alpha Lupi', 14.699, -47.388, 2.30, -0.20], ['Epsilon Centauri', 13.665, -53.466, 2.30, -0.22],
  ['Eta Centauri', 14.592, -42.158, 2.31, -0.19], ['Merak', 11.031, 56.382, 2.37, -0.02], ['Ankaa', 0.438, -42.306, 2.39, 1.09],
  ['Girtab', 17.708, -39.030, 2.41, -0.22], ['Enif', 21.736, 9.875, 2.39, 1.53], ['Scheat', 23.063, 28.083, 2.42, 1.67],
  ['Sabik', 17.173, -15.725, 2.43, 0.06], ['Phecda', 11.897, 53.695, 2.44, 0.00], ['Aludra', 7.401, -29.303, 2.45, -0.08],
  ['Markeb', 9.368, -55.011, 2.50, -0.18], ['Gamma Cassiopeiae', 0.945, 60.717, 2.47, -0.15], ['Markab', 23.079, 15.205, 2.49, -0.04],
  ['Aljanah', 20.770, 33.970, 2.46, 1.03], ['Acrab', 16.091, -19.806, 2.62, -0.07], ['Zeta Centauri', 13.926, -47.288, 2.55, -0.22],
  ['Zosma', 11.235, 20.524, 2.56, 0.12], ['Menkar', 3.038, 4.090, 2.53, 1.64], ['Alderamin', 21.310, 62.586, 2.51, 0.22],
  ['Arneb', 5.545, -17.822, 2.58, 0.21], ['Delta Centauri', 12.139, -50.722, 2.60, -0.12], ['Gienah', 12.263, -17.542, 2.59, -0.11],
  ['Zubeneschamali', 15.283, -9.383, 2.61, -0.11], ['Unukalhai', 15.738, 6.426, 2.65, 1.17], ['Sheratan', 1.911, 20.808, 2.64, 0.13],
  ['Phact', 5.661, -34.074, 2.64, -0.12], ['Kraz', 12.573, -23.397, 2.65, 0.89], ['Mahasim', 5.995, 37.213, 2.62, -0.08],
  ['Hassaleh', 4.950, 33.166, 2.69, 1.53], ['Ruchbah', 1.430, 60.235, 2.68, 0.13], ['Muphrid', 13.911, 18.398, 2.68, 0.58],
  ['Beta Lupi', 14.976, -43.134, 2.68, -0.22], ['Mu Velorum', 10.779, -49.420, 2.69, 0.90], ['Alpha Muscae', 12.620, -69.136, 2.69, -0.20],
  ['Upsilon Scorpii', 17.513, -37.296, 2.70, -0.22], ['Pi Puppis', 7.286, -37.097, 2.70, 1.62], ['Tejat', 6.383, 22.514, 2.88, 1.64],
  ['Kaus Media', 18.350, -29.828, 2.70, 1.38], ['Tarazed', 19.771, 10.613, 2.72, 1.52], ['Yed Prior', 16.239, -3.694, 2.74, 1.58],
  ['Porrima', 12.694, -1.449, 2.74, 0.36], ['Eta Draconis', 16.400, 61.514, 2.74, 0.91], ['Iota Centauri', 13.343, -36.712, 2.75, 0.04],
  ['Zubenelgenubi', 14.848, -16.042, 2.75, 0.15], ['Theta Carinae', 10.716, -64.394, 2.76, -0.22], ['Cursa', 5.131, -5.086, 2.79, 0.13],
  ['Kornephoros', 16.504, 21.490, 2.77, 0.94], ['Rastaban', 17.507, 52.301, 2.79, 0.98], ['Hatysa', 5.590, -5.910, 2.77, -0.24],
  ['Nihal', 5.471, -20.759, 2.84, 0.82], ['Algenib', 0.221, 15.184, 2.83, -0.23], ['Vindemiatrix', 13.036, 10.959, 2.83, 0.94],
  ['Tau Scorpii', 16.598, -28.216, 2.82, -0.25], ['Ascella', 19.044, -29.880, 2.60, 0.08], ['Sigma Scorpii', 16.353, -25.593, 2.89, 0.13],
  ['Pi Scorpii', 15.981, -26.114, 2.89, -0.19], ['Algorab', 12.498, -16.515, 2.95, -0.05], ['Minkar', 12.169, -22.620, 3.00, 1.33],
  ['Alcyone', 3.791, 24.105, 2.87, -0.09], ['Zeta Persei', 3.902, 31.884, 2.85, 0.12], ['Epsilon Persei', 3.964, 40.010, 2.89, -0.18],
  ['Gamma Persei', 3.080, 53.506, 2.93, 0.70], ['Delta Persei', 3.715, 47.788, 3.01, -0.13], ['Mebsuta', 6.732, 25.131, 2.98, 1.40],
  ['Alnasl', 18.097, -30.424, 2.99, 1.00], ['Albireo', 19.512, 27.960, 3.08, 1.13], ['Delta Cygni', 19.750, 45.131, 2.87, -0.03],
  ['Zeta Aquilae', 19.090, 13.863, 2.99, 0.01], ['Sulafat', 18.982, 32.690, 3.24, -0.05], ['Sheliak', 18.835, 33.363, 3.45, 0.00],
  ['Zeta Ophiuchi', 16.619, -10.567, 2.56, 0.02], ['Cebalrai', 17.725, 4.567, 2.77, 1.16], ['Zeta Herculis', 16.688, 31.603, 2.81, 0.65],
  ['Pherkad', 15.345, 71.834, 3.05, 0.05], ['Megrez', 12.257, 57.033, 3.31, 0.08], ['Thuban', 14.073, 64.376, 3.65, -0.05],
  ['Tania Australis', 10.372, 41.500, 3.05, 1.59], ['Talitha', 8.987, 48.042, 3.14, 0.19], ['Psi Ursae Majoris', 11.161, 44.499, 3.01, 1.14],
  ['Chertan', 11.237, 15.430, 3.34, -0.01], ['Epsilon Leonis', 9.764, 23.774, 2.98, 0.81], ['Adhafera', 10.278, 23.417, 3.44, 0.31],
  ['Eta Leonis', 10.122, 16.763, 3.52, -0.03], ['Rasalas', 9.879, 26.007, 3.88, 1.22], ['Seginus', 14.535, 38.308, 3.03, 0.19],
  ['Nekkar', 15.032, 40.390, 3.50, 0.97], ['Delta Bootis', 15.258, 33.315, 3.47, 0.95], ['Cor Caroli', 12.934, 38.318, 2.90, -0.12],
  ['Heze', 13.578, -0.596, 3.37, 0.11], ['Zavijava', 11.845, 1.765, 3.61, 0.55], ['Delta Virginis', 12.927, 3.397, 3.38, 1.58],
  ['Nu Hydrae', 10.827, -16.194, 3.11, 1.25], ['Gamma Hydrae', 13.315, -23.172, 3.00, 0.92], ['Zeta Hydrae', 8.923, 5.946, 3.11, 1.00],
  ['Pi Hydrae', 14.106, -26.682, 3.27, 1.12], ['Alkes', 10.996, -18.299, 4.08, 1.09], ['Delta Crateris', 11.322, -14.779, 3.56, 1.12],
  ['Gomeisa', 7.453, 8.289, 2.90, -0.09], ['Wasat', 7.335, 21.982, 3.53, 0.34], ['Alzirr', 6.755, 12.896, 3.36, 0.43],
  ['Propus', 6.248, 22.507, 3.28, 1.60], ['Kappa Geminorum', 7.741, 24.398, 3.57, 0.93], ['Omicron2 Canis Majoris', 7.050, -23.833, 3.02, -0.08],
  ['Furud', 6.338, -30.063, 3.02, -0.19], ['Mu Leporis', 5.216, -16.206, 3.31, -0.11], ['Epsilon Leporis', 5.091, -22.371, 3.19, 1.46],
  ['Meissa', 5.585, 9.934, 3.39, -0.18], ['Tabit', 4.831, 6.961, 3.19, 0.45], ['Eta Orionis', 5.408, -2.397, 3.36, -0.17],
  ['Tau Orionis', 5.293, -6.844, 3.60, -0.11], ['Tianguan', 5.627, 21.143, 3.00, -0.19], ['Ain', 4.477, 19.180, 3.53, 1.01],
  ['Theta2 Tauri', 4.478, 15.871, 3.40, 0.18], ['Gamma Tauri', 4.330, 15.628, 3.65, 0.99], ['Lambda Tauri', 4.011, 12.490, 3.47, -0.12],
  ['Eta Aurigae', 5.109, 41.234, 3.17, -0.18], ['Almaaz', 5.033, 43.823, 2.99, 0.54], ['Delta Aurigae', 5.992, 54.285, 3.72, 1.00],
  ['Delta Crucis', 12.252, -58.749, 2.80, -0.23], ['Tureis', 8.125, -24.304, 2.81, 0.43], ['Sigma Puppis', 7.487, -43.301, 3.25, 1.51],
  ['Nu Puppis', 6.629, -43.196, 3.17, -0.11], ['Tau Puppis', 6.833, -50.615, 2.93, 1.20], ['Wazn', 5.849, -35.768, 3.12, 1.16],
  ['Alpha Hydri', 1.980, -61.570, 2.86, 0.28], ['Zaurak', 3.967, -13.509, 2.95, 1.59], ['Acamar', 2.971, -40.305, 2.90, 0.14],
  ['Delta Eridani', 3.721, -9.763, 3.54, 0.92], ['Ran', 3.549, -9.458, 3.73, 0.88], ['N Velorum', 9.520, -57.034, 3.13, 1.55],
  ['Phi Velorum', 9.948, -54.568, 3.54, -0.08], ['Upsilon Carinae', 9.785, -65.072, 2.97, 0.27], ['Omega Carinae', 10.229, -70.038, 3.32, -0.08],
  ['p Carinae', 10.534, -61.685, 3.32, -0.09], ['Chi Carinae', 7.946, -52.982, 3.47, -0.18], ['Segin', 1.907, 63.670, 3.38, -0.15],
  ['Errai', 23.656, 77.632, 3.21, 1.03],
];

/**
 * Planets on 7 December 1941 (equinox of date).  Derived from the dates of that season's oppositions /
 * elongation (Jupiter opposition 8 Dec 1941, Saturn 17 Nov, Mars 10 Oct, Venus greatest eastern
 * elongation 23 Nov) - approximate to about a degree.  Jupiter, low in the WNW before dawn, is the one
 * that matters for the morning of the attack; Venus is the evening star of 6 December.
 */
export const PLANETS = [
  ['Jupiter', 4.977, 22.1, -2.6, 0.83], ['Saturn', 3.422, 16.2, -0.1, 1.04], ['Mars', 0.977, 5.2, -0.7, 1.36], ['Venus', 20.20, -22.5, -4.3, 0.75],
];

const DEG = Math.PI / 180;
export const eqVec = (raH, decDeg, out = new THREE.Vector3()) => {
  const a = raH * 15 * DEG, d = decDeg * DEG;
  return out.set(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
};

/** Rotation taking J2000 equatorial vectors to the mean equator and equinox of 1941.93 (precession). */
export function precessionMatrix(year = 1941.93) {
  const T = (year - 2000) / 100, as = DEG / 3600;
  const zeta = (2306.2181 * T + 0.30188 * T * T) * as, z = (2306.2181 * T + 1.09468 * T * T) * as, theta = (2004.3109 * T - 0.42665 * T * T) * as;
  const m = new THREE.Matrix4().makeRotationZ(z).multiply(new THREE.Matrix4().makeRotationY(-theta)).multiply(new THREE.Matrix4().makeRotationZ(zeta));
  return new THREE.Matrix3().setFromMatrix4(m);
}

/** B-V colour index -> linear RGB tint (normalised so that green = 1). */
export function bvToRGB(bv, out = [1, 1, 1]) {
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));      // Ballesteros: colour temperature
  // black-body tint fit, linear sRGB
  const x = t / 1000;
  let r, g, b;
  if (x < 6.6) { r = 1; g = Math.min(1, Math.max(0.2, 0.39 * Math.log(x) - 0.632 + 0.89)); b = x < 2 ? 0 : Math.min(1, Math.max(0, 0.543 * Math.log(x - 1) - 0.20)); }
  else { r = Math.min(1, 1.29 * Math.pow(x - 6, -0.133)); g = Math.min(1, 1.13 * Math.pow(x - 6, -0.0755)); b = 1; }
  // to linear, soften (stars look far less saturated than their black-body colour once they bloom)
  const lin = (v) => Math.pow(v, 2.2);
  r = lin(r); g = lin(g); b = lin(b);
  const k = 0.75, m = Math.max(g, 1e-3);
  out[0] = 1 + (r / m - 1) * k; out[1] = 1; out[2] = 1 + (b / m - 1) * k;
  return out;
}

// galactic frame (J2000): north pole and centre
const GAL_POLE = eqVec(12.8567, 27.128), GAL_CENTRE = eqVec(17.7611, -28.936);
export const GALACTIC = { pole: GAL_POLE, centre: GAL_CENTRE };

/**
 * Build the star list: [{ dir: Vector3 (equatorial, equinox 1941.9), mag, rgb: [r,g,b] }], brightest first.
 * faintCount procedural stars follow the real cumulative counts N(<m) ~ 10^(0.5 m) between magnitude 3.4
 * and faintLimit, concentrated toward the galactic plane.
 */
export function buildStars({ faintCount = 6000, faintLimit = 6.5, seed = 19411207 } = {}) {
  const P = precessionMatrix();
  const stars = [];
  for (const [, ra, dec, mag, bv] of BRIGHT) stars.push({ dir: eqVec(ra, dec).applyMatrix3(P), mag, rgb: bvToRGB(bv, []) });
  for (const [, ra, dec, mag, bv] of PLANETS) stars.push({ dir: eqVec(ra, dec), mag, rgb: bvToRGB(bv, []), planet: true });
  const r = rng(seed), m0 = 3.4, span = Math.pow(10, 0.5 * (faintLimit - m0)) - 1;
  const v = new THREE.Vector3();
  let made = 0, guard = 0;
  while (made < faintCount && guard++ < faintCount * 20) {
    const z = r.range(-1, 1), a = r.range(0, 2 * Math.PI), s = Math.sqrt(1 - z * z);
    v.set(s * Math.cos(a), s * Math.sin(a), z);
    const b = Math.asin(Math.min(1, Math.max(-1, v.dot(GAL_POLE)))) / DEG;
    const lc = v.dot(GAL_CENTRE);
    const dens = (1 + 2.6 * Math.exp(-(b * b) / (14 * 14)) * (0.75 + 0.45 * lc)) / 4.3;
    if (r() > dens) continue;
    const mag = m0 + Math.log10(1 + r() * span) / 0.5;
    const bv = Math.min(1.7, Math.max(-0.25, 0.55 + r.gauss() * 0.55));
    stars.push({ dir: v.clone().applyMatrix3(P), mag, rgb: bvToRGB(bv, []) });
    made++;
  }
  stars.sort((x, y) => x.mag - y.mag);
  return stars;
}

/**
 * World <- equatorial (of date) rotation for an observer at latitude / longitude (deg, east positive) and
 * Julian date.  World frame: +X east, +Y up, +Z south.
 */
export function equatorialToWorld(jd, latDeg, lonDeg, out = new THREE.Matrix3()) {
  const d = jd - 2451545.0, T = d / 36525;
  const gmst = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T;
  const lst = (((gmst + lonDeg) % 360) + 360) % 360 * DEG, phi = latDeg * DEG;
  const cl = Math.cos(lst), sl = Math.sin(lst), cp = Math.cos(phi), sp = Math.sin(phi);
  // rows: east, up, south
  return out.set(
    -sl, cl, 0,
    cp * cl, cp * sl, sp,
    sp * cl, sp * sl, -cp,
  );
}
