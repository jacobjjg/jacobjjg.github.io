// Sky state solver: turns "where are the sun and the moon, how high is the camera" into every
// lighting quantity the documentary needs (pure function of its inputs - no history, no DOM, no WebGL).
// Used by the sky system each frame and by offline tools.  All art-direction tunables are in LOOK.
import { SkyModel, makeRes, phaseRayleigh, phaseMie, ATMOS, horizonZenithAngle } from './skymodel.js';

const DEG = Math.PI / 180;
const LW = [0.2126, 0.7152, 0.0722];
const lum = (c) => LW[0] * c[0] + LW[1] * c[1] + LW[2] * c[2];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const COS_AUREOLE = Math.cos(18 * DEG);
const _wh = [0, 0, 0], _ex = [0, 0, 0];      // scratch (SkyState.overcast: no per-frame allocations)
// footprint of the cover average around the camera: the centre and six points on a ring (weights 0.4 / 0.1 each)
const RING = Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)]);

// =====================================================================================================
// LOOK - calibration and art direction (see README "Tunables")
// =====================================================================================================
export const LOOK = {
  // A 0.18 grey card facing the sun at this sun elevation (07:55 on 7 Dec 1941) is mid grey at exposure 1.
  calibElevation: 17.2,
  // "Cinematic auto exposure" folded into the light values (so emissive effects keep their meaning):
  // adapt maps x = log10(key / key at calibration) to y = log10(display level relative to calibration)
  // (cubic through these points; it dips around civil dawn, x = -4.3, where the exposure is held down for the sky).  The key is what a cameraman would meter: the card facing the sun
  // or the moon (keyDirect) plus the light of the sky (keySky; in twilight there is nothing else to meter).
  // y = x would be a fixed exposure, y = 0 a full auto exposure.
  // Round 2: the night and twilight end was raised (by 0.10 at night, 0.07-0.03 through twilight; round 1 values: -1.40, -1.27,
  // -0.91, -0.96, -1.005, -1.035, -0.965, -0.86, -0.75): a moonlit 18 % card now prints at about 58 / 255 through the film's tone
  // curve (post/tone.js) - night, but readable - and the twilight foreground is a little less of a silhouette.
  adapt: [[-9, -1.30], [-7.25, -1.17], [-5.9, -0.81], [-5.62, -0.87], [-5.3, -0.935], [-4.3, -0.975], [-3.73, -0.915], [-3.2, -0.82],
    [-2.72, -0.72], [-2.32, -0.657], [-1.79, -0.56], [-1.35, -0.40], [-1.13, -0.32], [-0.82, -0.23], [-0.54, -0.13], [-0.32, -0.085],
    [-0.14, -0.025], [0, 0], [0.5, 0.2]],
  keySky: 1.5,
  // Weight of the direct sun in the key by sun elevation (deg): just after sunrise almost nothing is actually
  // sunlit (shadows are endless), so the cameraman still exposes for the sky-lit scene.
  keyDirect: [[0, 0.22], [3, 0.3], [8, 0.6], [14, 0.92], [17.2, 1.0]],
  // Highlight roll-off of the visible sky ("graduated ND"): L' = L / (1 + luminance(L) / knee).  Holds the dawn
  // glow and the solar aureole inside the film's latitude while the exposure serves the foreground.
  skyKneeTwilight: 0.62, skyKneeDay: 1.8,
  // env.exposure by sun elevation (deg): a gentle lift at night / dawn on top of the adaptation above.
  exposureKeys: [[-18, 1.7], [-12, 1.65], [-6, 1.45], [0, 1.25], [6, 1.1], [17.2, 1.0], [45, 0.92], [90, 0.9]],
  // env.shadowLift by sun elevation (deg): strength S of the post system's shadow lift (post/tone.js).  Day: the shadow side
  // of things is opened by 1.75x; night and twilight are graded flatter still (the way film is printed for night), so that a
  // moonlit deck and the water under it hold detail.
  // Round 2 (second pass): the day value 1.0 -> 1.5.  Measured with tools/lit-probe.mjs at 07:55: the shadow side of the ships'
  // 5-D Dark Gray printed at 17-21 / 255 (-4.2 stops under mid grey, physically right for a 6 % paint lit by a fifth of the sun's
  // light) - lost in the ACES toe, which also widens its blue cast; 1.5 opens it to about 24 / 255 and leaves mid grey and
  // everything brighter where it was.
  shadowLiftKeys: [[-18, 3.0], [-9, 2.8], [-4, 2.3], [0, 1.85], [6, 1.65], [17.2, 1.5], [90, 1.5]],
  // env.nightGrade by sun elevation (deg): how far the post system takes the picture toward a day-for-night print
  // (desaturated; post.tuning.nightSaturation).  1 in moonlight and deep twilight, 0 once the sun is up.
  nightGradeKeys: [[-18, 1.0], [-10, 1.0], [-5, 0.8], [-1, 0.35], [3, 0.0]],
  // Diffuse sky light relative to the pure clear-sky model.  > 1 stands in for what the model leaves out on a
  // trade-wind morning: sunlit cumulus all round the horizon and the bright sea reflecting into the air.
  skyGain: 1.25,
  // Round 7 (g2-20): the visible high sky (dome only, not the light) is desaturated by `amount` in nautical twilight - from
  // sun elevation `from` (none) to `full`, back to none between `fade` and `to` (sunrise) - so the zenith seen through gaps
  // in the pre-dawn deck reads as dawn, not as a midday blue.  The horizon glow band keeps its colour.
  twilightSkyDesat: { amount: 0.5, from: -14, full: -9.5, fade: -5, to: -1 },
  // Full moon / sun illuminance ratio (the phase law is applied on top).
  moonRel: 2.42e-6,
  moonBoost: 1.0,                   // artistic multiplier on moonlight (1 = physical)
  // Airglow + integrated starlight: radiance per unit solar irradiance (zenith; ~2e-4 cd/m2).
  nightFloor: [0.9e-8, 1.25e-8, 1.9e-8],
  // Deep-twilight gain on the multiple-scattering term, standing in for the scattering orders the model
  // truncates: x e^(k (start - elevation)), capped.  (Single scattering - the horizon glow - is left physical.)
  twilightComp: { start: -6.3, k: 0.24, max: 30 },
  // White balance applied to all natural light (linear RGB gains). 1,1,1 = "daylight film".
  whiteBalance: [1.0, 1.0, 1.0],
  // Day-for-night grade: everything the moon lights (and the airglow floor) is tinted toward blue, the way night
  // is graded on film (and seen by dark-adapted eyes).  The sun's light, twilight included, is left alone.
  moonTint: [0.66, 0.86, 1.20],
  // Sun and moon discs.  Radiances are physical (irradiance / solid angle) and rolled off per channel at
  // these HDR caps - like film, which is why the low sun is orange and the high sun white.
  sunDiscMax: 120, moonDiscMax: 1.8,
  // Lens glare around the sun drawn by the dome: peak as a fraction of the (rolled-off) disc radiance, core radius in degrees.
  sunGlare: 0.11, sunGlareRadius: 0.7,
  moonSurface: [0.0107, 0.0102, 0.0092],   // radiance of the sunlit moon per unit solar irradiance (gibbous, no opposition surge)
  // Stars: illuminance of a magnitude-0 star relative to the sun (physical 1.64e-11) x artistic gain, PSF sigma in pixels at 1080 lines.
  starFlux: 1.64e-11, starGain: 2.0, starSigma: 0.78, starTwinkle: 0.22,
  milkyWay: 2.2,                    // peak surface brightness of the Milky Way relative to the night floor
  // true: built-in materials take their ambient light (and reflections) from scene.environment, the sky's
  // prefiltered radiance cube, and the HemisphereLight is black.  false: no environment map, the
  // HemisphereLight carries the ambient.  Custom shaders always use the hemisphere uniforms (same totals).
  environmentMap: true,
  // Light of the morning's cloud (round 2).  The clear-sky model knows nothing of the sunlit trade-wind cumulus all round the
  // horizon, which on a partly cloudy morning sends about as much light down as the blue sky itself and is white, not blue.
  // cloudLight = that light on a horizontal surface as a fraction of the direct beam's normal irradiance (sun, or moon at
  // night); cloudLightWhite pulls its colour from the beam's colour toward neutral (cloud lit by a warm low sun AND by blue sky).
  // With 0.13 the total diffuse light at 07:55 is 0.22 of the sun's normal irradiance with B/R 1.4 (clear-sky model alone:
  // 0.09 and 2.8), inside the 0.18-0.30 measured for broken cumulus.  env.ambientSkyClear keeps the model's own share.
  cloudLight: 0.13, cloudLightWhite: 0.5,
  // Round 4: cloudLightWhite by sun elevation (deg).  With a low sun most of the cumulus a surface sees is its shadowed side, lit
  // by the blue sky, not its golden sunlit face: at 0.5 the very orange beam of 07:00 (about 2600 K) made the cloud light warm
  // and the shade of 06:40-07:20 neutral-to-yellow (green land in shade read olive: the "yellow-olive cast" from altitude).
  // From 17.2 deg up (07:55 and later) the round-2 value 0.5 holds, so the calibrated day light does not move.
  cloudLightWhiteKeys: [[2, 0.8], [8, 0.72], [17.2, 0.5]],
  // Albedo of the surroundings that light the undersides of things: the light bounced up by ground and sea (aprons 0.4,
  // dry grass and soil 0.15-0.25, harbor water with its sky reflection and glitter about 0.08), slightly warm.  One value
  // for the whole film (a compromise between an airfield and open water).
  ambientGroundAlbedo: [0.16, 0.152, 0.136],
  // Global fog (aerial perspective): extinction per metre at sea level by day (visual range 3.912 / density
  // = 60 km) + a little night / dawn haze over the harbor that burns off as the sun climbs to 32 deg.
  fogDensity: 6.5e-5,
  fogHazeExtra: 2.0e-5,
  // 1/m.  (Round 2 tried 1/1300 - haze under the trade-wind inversion: it barely cleared the views from 1-3 km, and from 35 km
  // up it took away the blue air light the single fog layer also stands for (Rayleigh, 8 km scale height), so the ocean around
  // the island went from ultramarine to slate.  Kept at 1/2000.)
  fogHeightFalloff: 1 / 2000,
  fogProbeDistance: 40,             // km of near air whose in-scatter defines the fog colour in twilight
  fogGlowMax: 8.0,                  // cap of fogSunColor relative to fogColor (luminance)
  // Round 2: hue of the base fog colour (the haze away from the sun) pulled toward a grey-blue haze tint by fogHazeMix (luminance
  // kept; sunlit hours only - twilight and moonlight are left alone).  With a low sun the model's air light is olive (R ~ G > B:
  // the reddened beam scattered by haze; the clear-sky model's horizon itself is green-grey), which veiled every 06:40-07:20 view
  // from altitude in a yellow-green cast; morning haze away from the sun is grey-white to bluish in photographs and to the eye.
  // The glow toward the sun (fogSunColor = fogColor + the model's excess toward the sun) keeps its warm colour.
  fogHazeTint: [0.88, 1.0, 1.15], fogHazeMix: 0.45,
  // Round 4: light under a cloud deck (SkyState.overcast).  Everything above is the light of the film's typical "partly cloudy"
  // morning (cover 0.25-0.35: blue sky overhead, sunlit cumulus all round).  Under a deck (the launch area 0.7 before sunrise,
  // the Koolau bank at Kaneohe, the ocean north of Oahu) the sky overhead is cloud base: the diffuse light is greyer and, relative
  // to the sun, larger (the cloud scatters the beam it takes out of the direct light into the diffuse; measured for broken
  // cumulus 6/8 at a low sun: diffuse 0.3-0.4 of the beam's normal irradiance against 0.2-0.25 for 2/8).  The direct sun is
  // already taken away where the cloud shadows fall (core phCloudShadow), so only the diffuse terms change here.
  // weight w = (camera below the layer: 1 at the base .. 0 at the tops) x smoothstep(coverFrom, coverTo, cover around the camera)
  overcast: {
    coverFrom: 0.35, coverTo: 0.85,
    // luminance of the overcast diffuse light relative to the partly-cloudy one, by sun elevation (deg): 1 in twilight and at
    // night (no beam to scatter; the deck hides the bright part of the twilight sky about as much as its base adds), up to 1.35 by day
    gainKeys: [[-4, 1.0], [2, 1.12], [10, 1.35], [90, 1.35]],
    // colour of the light from the cloud base (linear RGB, normalised to luminance 1): grey-white by day (about 7000 K), still
    // blue-grey in twilight and moonlight (the base is lit by the blue twilight / moonlit sky above it), blended by env.nightGrade
    white: [0.93, 1.0, 1.10], whiteNight: [0.80, 1.0, 1.32],
    // ground bounce: under the deck about half the ground is out of the sun
    groundSun: 0.5,
    // haze and visible sky toward grey: base fog colour (luminance kept), the sun's glow in the haze, the sky colours
    fogMix: 0.6, glowCut: 0.35, skyMix: 0.7,
    // footprint of the cover average (m): radius = clamp(1.2 x height below the base, min, max)
    footprintMin: 600, footprintMax: 3000,
  },
};

/**
 * Round 4: hold a green-tinged colour's G near max(R, B) (85 % of the way to 1.04 x it), luminance kept; in place.  The JS twin
 * of skylib.js phSkyDegreen (three-wavelength scattering turns the low-sun sky away from the sun, and the air light, green-grey).
 */
export function degreen(c) {
  const gx = 1.04 * Math.max(c[0], c[2]);
  if (!(c[1] > gx)) return c;
  const l0 = lum(c);
  c[1] = lerp(c[1], gx, 0.85);
  const k = l0 / Math.max(lum(c), 1e-12);
  c[0] *= k; c[1] *= k; c[2] *= k;
  return c;
}

/** Illuminance of the moon relative to the full moon for an illuminated fraction k (Allen's phase law). */
export function moonPhaseFactor(k) {
  const alpha = Math.acos(clamp(2 * k - 1, -1, 1)) / DEG;
  return Math.pow(10, -0.4 * (0.026 * alpha + 4e-9 * alpha * alpha * alpha * alpha));
}

const PROBE_KEYS = ['T', 'zenith', 'Esky', 'horizon', 'glow', 'near0', 'near45', 'nearSide', 'far0', 'far45', 'farSide'];
function probe() {
  const p = { on: false };
  for (const k of PROBE_KEYS) p[k] = [0, 0, 0];
  return p;
}

export class SkyState {
  constructor(model = new SkyModel()) {
    this.model = model;
    this._res = makeRes();
    this._tmp = [0, 0, 0];
    this._tmp2 = [0, 0, 0];
    this.sun = probe();
    this.moon = probe();
    // outputs (plain arrays, linear RGB, three.js light units - see README)
    this.sunColor = [0, 0, 0]; this.moonColor = [0, 0, 0];
    this.ambientSky = [0, 0, 0]; this.ambientGround = [0, 0, 0];
    this.ambientSkyClear = [0, 0, 0]; this.cloudLight = [0, 0, 0];   // the two parts of ambientSky: clear-sky model, cloud light
    this.skyZenith = [0, 0, 0]; this.skyHorizon = [0, 0, 0];
    this.fogColor = [0, 0, 0]; this.fogSunColor = [0, 0, 0];
    this.fogDensity = 6e-5; this.fogHeightFalloff = LOOK.fogHeightFalloff; this.fogSunPower = 6;
    this.exposure = 1; this.preExposure = 1; this.K = 1; this.shadowLift = 1; this.nightGrade = 0;
    this.sunLutScale = [0, 0, 0]; this.moonLutScale = [0, 0, 0]; this.floorRadiance = [0, 0, 0];
    this.sunMsGain = 1;
    this.horizonAngle = Math.PI / 2; this.altitudeKm = 0.01;
    this.moonE0 = 0; this.keyIlluminance = 1; this.horizontalIrradiance = 0;
    this.sunDiscFraction = 1; this.moonDiscFraction = 1;
    this.fogMatch = 1; this.glowIsMoon = false; this.skyKnee = LOOK.skyKneeDay;
    this.sunElevation = 0; this.moonElevation = 0;
    // the light under a cloud deck (overcast(): the fields above modified by the overcast weight w; w = 0 gives them unchanged)
    this.oc = { w: 0, gain: 1, ambientSky: [0, 0, 0], ambientGround: [0, 0, 0], fogColor: [0, 0, 0], fogSunColor: [0, 0, 0],
      skyZenith: [0, 0, 0], skyHorizon: [0, 0, 0], zenith: [0, 0, 0] };
    this._calibrate();
  }

  /**
   * The light under a cloud deck: this state's diffuse light, haze and sky colours with the overcast weight w (0..1, see
   * LOOK.overcast and overcastWeight()) applied.  Pure function of the last update() and w; writes this.oc and returns it:
   *   ambientSky    lerp(partly-cloudy ambient, grey-white overcast of gain x its luminance, w)
   *   ambientGround the ground bounce of that light plus the sun on the part of the ground still in sunlight
   *   fogColor / fogSunColor / skyZenith / skyHorizon  toward grey (luminance kept), the sun's glow in the haze reduced
   *   zenith        radiance of the overcast sky at the zenith (CIE overcast: L = Lz (1 + 2 sin el) / 3, so that a level
   *                 surface receives oc.ambientSky from a full deck: Lz = 9 E / 7 pi) - for the environment map and the sea
   */
  overcast(w, sunSin = 0, moonSin = 0) {
    const O = LOOK.overcast, oc = this.oc;
    w = clamp(+w || 0, 0, 1);
    oc.w = w;
    const night = this.nightGrade, g = keyed(O.gainKeys, this.sunElevation);
    oc.gain = g;
    const wh = _wh;
    for (let c = 0; c < 3; c++) wh[c] = lerp(O.white[c], O.whiteNight[c], night);
    const wl = lum(wh);
    for (let c = 0; c < 3; c++) wh[c] /= wl;
    const la = lum(this.ambientSky);
    for (let c = 0; c < 3; c++) {
      const ovc = wh[c] * la * g;
      oc.ambientSky[c] = lerp(this.ambientSky[c], ovc, w);
      oc.zenith[c] = ovc * 9 / (7 * Math.PI);
    }
    const sinS = Math.max(sunSin, 0), sinM = Math.max(moonSin, 0), sunK = 1 - O.groundSun * w;
    for (let c = 0; c < 3; c++) oc.ambientGround[c] = LOOK.ambientGroundAlbedo[c] * (oc.ambientSky[c] + (this.sunColor[c] * sinS + this.moonColor[c] * sinM) * sunK);
    const grey = (src, dst, k) => {
      const l = lum(src);
      for (let c = 0; c < 3; c++) dst[c] = lerp(src[c], wh[c] * l, k);
    };
    grey(this.fogColor, oc.fogColor, O.fogMix * w);
    // the glow toward the sun: its excess over the base fog is cut (the air under the deck is mostly out of the sun)
    const ex = _ex;
    // (only cut, not greyed: what is left is sunlight scattered by the haze where the sun reaches under the deck - its colour)
    for (let c = 0; c < 3; c++) ex[c] = (this.fogSunColor[c] - this.fogColor[c]) * (1 - O.glowCut * w);
    for (let c = 0; c < 3; c++) oc.fogSunColor[c] = Math.max(0, oc.fogColor[c] + ex[c]);
    grey(this.skyZenith, oc.skyZenith, O.skyMix * w);
    grey(this.skyHorizon, oc.skyHorizon, O.skyMix * w);
    return oc;
  }

  /**
   * In-scatter probes for one light source at sin(elevation) = sy, per unit source irradiance.
   * (The source is placed in the +X vertical plane; azimuths below are relative to it.)
   */
  _probe(p, h, sy, msGain = 1, steps = 24) {
    const m = this.model, res = this._res, tmp = this._tmp;
    const sx = Math.sqrt(Math.max(0, 1 - sy * sy));
    m.transmittance(h, sy, p.T);
    m.radiance(h, 0, 1, 0, sx, sy, 0, p.zenith, res, msGain);
    // Hemisphere irradiance on a horizontal surface.  Smooth parts (Rayleigh x phase + multiple) by a coarse
    // cosine-weighted quadrature; the forward-peaked Mie part by importance sampling its phase function
    // around the source, so the result does not flicker as the source moves across quadrature nodes.
    const E = p.Esky; E[0] = E[1] = E[2] = 0;
    const NE = 4, NA = 5;
    for (let i = 0; i < NE; i++) {
      const cz = Math.sqrt((i + 0.5) / NE), sz = Math.sqrt(1 - cz * cz);
      for (let j = 0; j < NA; j++) {
        const ph = Math.PI * (j + 0.5) / NA, dx = sz * Math.cos(ph), dz = sz * Math.sin(ph);
        m.integrate(h, dx, cz, dz, sx, sy, 0, res, Infinity, steps);
        const pr = phaseRayleigh(dx * sx + cz * sy);
        for (let c = 0; c < 3; c++) E[c] += (res.R[c] * pr + res.MS[c] * msGain) * (Math.PI / (NE * NA));
      }
    }
    const g = ATMOS.mieG, NM = 12, tx = -sy, ty = sx;       // frame around the source: s, t (vertical plane), z
    for (let k = 0; k < NM; k++) {
      const xi = (k + 0.5) / NM;
      const q = (1 - g * g) / (1 - g + 2 * g * xi);
      const ct = clamp((1 + g * g - q * q) / (2 * g), -1, 1), st = Math.sqrt(1 - ct * ct);   // Henyey-Greenstein inverse CDF
      const ph = k * 2.399963229728653;
      const a = st * Math.cos(ph), b = st * Math.sin(ph);
      const dx = ct * sx + a * tx, dy = ct * sy + a * ty, dz = b;
      if (dy <= 0.001) continue;
      m.integrate(h, dx, dy, dz, sx, sy, 0, res, Infinity, steps);
      for (let c = 0; c < 3; c++) E[c] += res.M[c] * dy / NM;
    }
    // horizon ring (3 deg up) away from the source's aureole
    const el = 3 * DEG, ce = Math.cos(el), se = Math.sin(el);
    const hz = p.horizon; hz[0] = hz[1] = hz[2] = 0;
    for (const [az, w] of [[70, 0.3], [110, 0.3], [150, 0.25], [180, 0.15]]) {
      m.radiance(h, ce * Math.cos(az * DEG), se, ce * Math.sin(az * DEG), sx, sy, 0, tmp, res, msGain);
      hz[0] += tmp[0] * w; hz[1] += tmp[1] * w; hz[2] += tmp[2] * w;
    }
    // the bright sky toward the source (what a cameraman meters at dawn): 2.5 deg up, 20 deg off its azimuth
    const e3 = 2.5 * DEG;
    m.radiance(h, Math.cos(e3) * Math.cos(20 * DEG), Math.sin(e3), Math.cos(e3) * Math.sin(20 * DEG), sx, sy, 0, p.glow, res, msGain);
    // Air light along a line of sight to the horizon.  "near" = the first tens of km of low air (what lies in
    // front of things in twilight, when the far glow is behind them); "far" = the whole path from the observer's
    // own altitude at eye level (= the sky right above the flat scene's horizon, which fogged distance must melt into).
    const D = LOOK.fogProbeDistance;
    const air = (hh, elev, az, dist, out, n) => {
      const c2 = Math.cos(elev), s2 = Math.sin(elev);
      const dx = c2 * Math.cos(az * DEG), dz = c2 * Math.sin(az * DEG);
      m.integrate(hh, dx, s2, dz, sx, sy, 0, res, dist, n);
      // the fog's glow lobe is broad: leave the inner aureole (closer than 18 deg to the source) to the sky itself
      const cs = dx * sx + s2 * sy, pr = phaseRayleigh(cs), pm = phaseMie(Math.min(cs, COS_AUREOLE));
      for (let c = 0; c < 3; c++) out[c] = (res.R[c] * pr + res.M[c] * pm + res.MS[c] * msGain) / Math.max(1 - res.T[c], 1e-3);
    };
    const hn = clamp(h, 0.005, 1.0), en = 0.4 * DEG;
    air(hn, en, 0, D, p.near0, 12); air(hn, en, 45, D, p.near45, 12);
    air(hn, en, 100, D, p.nearSide, 12); air(hn, en, 170, D, tmp, 12);
    for (let c = 0; c < 3; c++) p.nearSide[c] = 0.5 * (p.nearSide[c] + tmp[c]);
    const ef = 0.4 * DEG;                                               // just above eye level: where the flat scene's horizon is
    air(h, ef, 0, Infinity, p.far0, steps); air(h, ef, 45, Infinity, p.far45, steps);
    air(h, ef, 100, Infinity, p.farSide, steps); air(h, ef, 170, Infinity, tmp, steps);
    for (let c = 0; c < 3; c++) p.farSide[c] = 0.5 * (p.farSide[c] + tmp[c]);
    p.on = true;
    return p;
  }

  _adapt(x) {
    if (!this._adaptCurve) this._adaptCurve = monotoneCubic(LOOK.adapt);
    return this._adaptCurve(x);
  }

  _clear(p) {
    for (const k of PROBE_KEYS) p[k][0] = p[k][1] = p[k][2] = 0;
    p.on = false;
  }

  _calibrate() {
    const el = LOOK.calibElevation * DEG, sy = Math.sin(el), sx = Math.cos(el), g = LOOK.skyGain;
    const p = this._probe(probe(), 0.01, sy, 1, 32), m = this.model, res = this._res;
    const floorE = Math.PI * lum(LOOK.nightFloor);
    this.keyRef = lum(p.T) + LOOK.keySky * g * lum(p.Esky) + floorE;
    // Light on an 18 % card whose normal points at the sun: direct + what the sky and the ground really send
    // onto it (the sky around the low sun is its brightest part, so this is more than a hemisphere average).
    let Es = 0;
    const NE = 6, NA = 12, tx = -sy, ty = sx;             // frame around the sun: s, t (vertical plane), z
    for (let i = 0; i < NE; i++) {
      const ct = Math.sqrt((i + 0.5) / NE), st = Math.sqrt(1 - ct * ct);       // cosine-weighted about the card normal
      for (let j = 0; j < NA; j++) {
        const ph = 2 * Math.PI * (j + 0.5) / NA, a = st * Math.cos(ph), b = st * Math.sin(ph);
        const dx = ct * sx + a * tx, dy = ct * sy + a * ty, dz = b;
        if (dy <= 0) continue;
        m.integrate(0.01, dx, dy, dz, sx, sy, 0, res, Infinity, 32);
        Es += (lum(res.R) * phaseRayleigh(ct) + lum(res.MS)) * (Math.PI / (NE * NA));
      }
    }
    const gm = ATMOS.mieG, NM = 48;
    for (let k = 0; k < NM; k++) {
      const xi = (k + 0.5) / NM, q = (1 - gm * gm) / (1 - gm + 2 * gm * xi);
      const ct = clamp((1 + gm * gm - q * q) / (2 * gm), -1, 1), st = Math.sqrt(1 - ct * ct), ph = k * 2.399963229728653;
      const a = st * Math.cos(ph), b = st * Math.sin(ph);
      const dx = ct * sx + a * tx, dy = ct * sy + a * ty, dz = b;
      if (dy <= 0.001 || ct <= 0) continue;
      m.integrate(0.01, dx, dy, dz, sx, sy, 0, res, Infinity, 32);
      Es += lum(res.M) * ct / NM;
    }
    // cloud light (horizon-weighted, see envmap.js): a card tilted toward the low sun sees about 0.7 of what a level one gets
    const Ecloud = LOOK.cloudLight * lum(p.T);
    const Eh = lum(p.T) * sy + g * lum(p.Esky) + Ecloud;
    const Eground = lum(LOOK.ambientGroundAlbedo) * Eh * (1 - sy) / 2;
    this.K = Math.PI / (lum(p.T) + g * Es + 0.7 * Ecloud + Eground);
  }

  /**
   * @param {number} sunSin    sin(apparent sun elevation)
   * @param {number} moonSin   sin(apparent moon elevation)
   * @param {number} moonIllum illuminated fraction 0..1
   * @param {number} altitudeM observer altitude above sea level (m)
   * @param {number} [sunTerrainDeg]  elevation of the terrain horizon toward the sun (deg) - mountains delay the first direct light
   * @param {number} [moonTerrainDeg] same toward the moon
   */
  update(sunSin, moonSin, moonIllum, altitudeM, sunTerrainDeg = -90, moonTerrainDeg = -90) {
    const L = LOOK, h = clamp(altitudeM / 1000, 0.001, ATMOS.Ht * 0.95);
    this.altitudeKm = h;
    this.horizonAngle = horizonZenithAngle(h);
    const dip = (this.horizonAngle - Math.PI / 2) / DEG;
    const sunEl = Math.asin(clamp(sunSin, -1, 1)) / DEG, moonEl = Math.asin(clamp(moonSin, -1, 1)) / DEG;
    this.sunElevation = sunEl; this.moonElevation = moonEl;

    // ---- physical probes (per unit solar irradiance) -------------------------------------------------
    const sun = this.sun, moon = this.moon, tw = L.twilightComp;
    const sunFade = (1 - sstep(-18.5, -21, sunEl)) * L.skyGain;  // the sun's sky is switched off (smoothly) in full night
    this.sunMsGain = Math.min(tw.max, Math.exp(tw.k * Math.max(0, tw.start - sunEl)));
    if (sunFade > 0) this._probe(sun, h, sunSin, this.sunMsGain); else this._clear(sun);
    const sunHz = Math.max(-dip, sunTerrainDeg), moonHz = Math.max(-dip, moonTerrainDeg);
    this.sunDiscFraction = sstep(sunHz - 0.27, sunHz + 0.27, sunEl);   // visible fraction of the solar disc over the horizon
    for (let c = 0; c < 3; c++) sun.T[c] *= this.sunDiscFraction;

    const moonWanted = moonEl > -3 && sunEl < 1.5;
    this.moonE0 = L.moonRel * moonPhaseFactor(moonIllum) * L.moonBoost;
    if (moonWanted) this._probe(moon, h, moonSin, 1); else this._clear(moon);
    this.moonDiscFraction = sstep(moonHz - 0.27, moonHz + 0.27, moonEl);
    if (!moonWanted) this.model.transmittance(h, moonSin, moon.T);
    for (let c = 0; c < 3; c++) moon.T[c] *= this.moonDiscFraction;
    // fade the moon's sky in/out so switching its probes never pops (it is < 1e-4 of the light at the switch)
    const moonSky = moonWanted ? this.moonE0 * L.skyGain * (1 - sstep(0.5, 1.5, sunEl)) * sstep(-3, -1.5, moonEl) : 0;

    // ---- key illuminance -> pre-exposure ----------------------------------------------------------------
    const floorE = Math.PI * lum(L.nightFloor);
    const key = keyed(L.keyDirect, sunEl) * lum(sun.T) + this.moonE0 * lum(moon.T)
      + L.keySky * (sunFade * lum(sun.Esky) + moonSky * lum(moon.Esky)) + floorE;
    this.keyIlluminance = key;
    const x = Math.log10(Math.max(key, 1e-12) / this.keyRef);
    const y = this._adapt(x);
    const B = Math.pow(10, y - x);
    this.preExposure = B;
    const KB = this.K * B, wb = L.whiteBalance, mt = L.moonTint;

    // ---- lights -------------------------------------------------------------------------------------------
    for (let c = 0; c < 3; c++) {
      const s = KB * wb[c], n = s * mt[c];              // sun-lit terms, moon-lit / night terms
      this.sunLutScale[c] = s * sunFade;
      this.moonLutScale[c] = n * moonSky;
      this.floorRadiance[c] = n * L.nightFloor[c];
      this.sunColor[c] = s * sun.T[c];
      this.moonColor[c] = n * this.moonE0 * moon.T[c];
      this.ambientSkyClear[c] = s * sunFade * sun.Esky[c] + n * (moonSky * moon.Esky[c] + Math.PI * L.nightFloor[c]);
      this.skyZenith[c] = s * sunFade * sun.zenith[c] + n * (moonSky * moon.zenith[c] + L.nightFloor[c]);
      this.skyHorizon[c] = s * sunFade * sun.horizon[c] + n * (moonSky * moon.horizon[c] + 1.6 * L.nightFloor[c]);
    }
    // cloud light: the direct beams (sun and moon, as they reach the ground here) scattered down by the morning's cumulus
    const cl = L.cloudLight, cw = Array.isArray(L.cloudLightWhiteKeys) ? keyed(L.cloudLightWhiteKeys, sunEl) : L.cloudLightWhite;
    const beamS = lum(this.sunColor), beamM = lum(this.moonColor);
    for (let c = 0; c < 3; c++) {
      this.cloudLight[c] = cl * (lerp(this.sunColor[c], beamS * wb[c], cw) + lerp(this.moonColor[c], beamM * wb[c] * mt[c] / lum(mt), cw));
      this.ambientSky[c] = this.ambientSkyClear[c] + this.cloudLight[c];
    }
    const sinS = Math.max(sunSin, 0), sinM = Math.max(moonSin, 0);
    let Eh = 0;
    for (let c = 0; c < 3; c++) {
      const e = this.ambientSky[c] + this.sunColor[c] * sinS + this.moonColor[c] * sinM;
      this.ambientGround[c] = L.ambientGroundAlbedo[c] * e;
      Eh += LW[c] * e;
    }
    this.horizontalIrradiance = Eh;

    // ---- fog ----------------------------------------------------------------------------------------------
    // Day and moonlit night: the near air is lit like the far air, so the fog takes the colour of the sky at
    // the horizon (far probes) and distant land / sea melts into it.  Twilight: the glow lies far behind the
    // shadowed near air, so the fog takes the dim colour of the near air and distant things are silhouettes.
    this.fogMatch = Math.max(sstep(-0.5, 4, sunEl), sstep(-14.5, -17.5, sunEl));
    const fm = this.fogMatch;
    // glow lobe: toward the sun (day, twilight) or the moon (night).  Core switches the lobe direction at sun
    // elevation -8 deg; both glows are faded to zero there so nothing pops.
    this.glowIsMoon = sunEl <= -8;
    const g = this.glowIsMoon ? moon : sun;
    const gScale = this.glowIsMoon ? moonSky * sstep(-8, -10, sunEl) : sunFade * sstep(-8, -6.5, sunEl);
    const gSin = this.glowIsMoon ? moonSin : sunSin;
    const ex0 = this._tmp, ex45 = this._tmp2;
    let dl0 = 0, dl45 = 0;
    for (let c = 0; c < 3; c++) {
      const s = KB * wb[c], n = s * mt[c], sg = this.glowIsMoon ? n : s;
      const sunSide = lerp(sun.nearSide[c], sun.farSide[c], fm), moonSide = lerp(moon.nearSide[c], moon.farSide[c], fm);
      this.fogColor[c] = s * sunFade * sunSide + n * (moonSky * moonSide + 1.3 * L.nightFloor[c]);
    }
    {
      const kH = L.fogHazeMix * fm * sstep(-2, 2, sunEl), fl = lum(this.fogColor), ht = L.fogHazeTint, hl = lum(ht);
      if (kH > 0 && fl > 0) for (let c = 0; c < 3; c++) this.fogColor[c] = lerp(this.fogColor[c], ht[c] * (fl / hl), kH);
    }
    for (let c = 0; c < 3; c++) {
      const s = KB * wb[c], n = s * mt[c], sg = this.glowIsMoon ? n : s;
      const gSide = lerp(g.nearSide[c], g.farSide[c], fm);
      ex0[c] = sg * gScale * (lerp(g.near0[c], g.far0[c], fm) - gSide);         // excess toward the source on a level view
      ex45[c] = sg * gScale * (lerp(g.near45[c], g.far45[c], fm) - gSide);
      dl0 += LW[c] * ex0[c]; dl45 += LW[c] * ex45[c];
    }
    let n = 6;
    if (dl0 > 1e-9 && dl45 > 1e-9 && dl45 < dl0) n = Math.log(dl45 / dl0) / Math.log(Math.SQRT1_2);
    n = clamp(n, 2, 16);
    this.fogSunPower = n;
    const gCos = Math.sqrt(Math.max(0, 1 - gSin * gSin));
    let k = Math.min(3.0, 1 / Math.max(Math.pow(gCos, n), 1e-3));                 // undo the lobe value reached on a level view
    const fl = lum(this.fogColor), maxExcess = (L.fogGlowMax - 1) * fl;
    if (dl0 * k > maxExcess) k = maxExcess / dl0;                                 // cap the glow relative to the base fog
    if (!(dl0 > 0)) k = 0;
    for (let c = 0; c < 3; c++) this.fogSunColor[c] = Math.max(0, this.fogColor[c] + ex0[c] * k);
    degreen(this.fogColor); degreen(this.fogSunColor); degreen(this.skyHorizon); degreen(this.skyZenith);   // round 4: no green air light
    // same highlight roll-off as the visible sky, so fogged distance and sky stay matched
    this.skyKnee = lerp(L.skyKneeTwilight, L.skyKneeDay, sstep(-1, 12, sunEl));
    for (const col of [this.fogColor, this.fogSunColor, this.skyHorizon, this.skyZenith]) {
      const kk = 1 / (1 + lum(col) / this.skyKnee);
      col[0] *= kk; col[1] *= kk; col[2] *= kk;
    }
    this.fogDensity = L.fogDensity + L.fogHazeExtra * (1 - sstep(8, 32, sunEl));
    this.fogHeightFalloff = L.fogHeightFalloff;

    // ---- exposure -----------------------------------------------------------------------------------------
    this.exposure = keyed(L.exposureKeys, sunEl);
    this.shadowLift = keyed(L.shadowLiftKeys, sunEl);
    this.nightGrade = keyed(L.nightGradeKeys, sunEl);
    return this;
  }

  /**
   * Sky radiance (three.js units, pre-exposed like the dome; no discs, no stars) toward a unit direction
   * for the state of the last update() - the JS twin of GLSL phSkyRadiance (direct integration instead of
   * the LUT, so the two agree to a few percent).  ~10 microseconds per call: fine for a few hundred calls
   * per frame, not for thousands.
   */
  sample(dx, dy, dz, sunDir, moonDir, out) {
    const m = this.model, res = this._res, t = this._tmp, h = this.altitudeKm;
    const elev = Math.asin(clamp(dy, -1, 1));
    const gd = this.glowIsMoon ? moonDir : sunDir;
    const lobe = Math.pow(Math.max(dx * gd.x + dy * gd.y + dz * gd.z, 0), this.fogSunPower);
    const w = Math.max(this.fogMatch * (1 - sstep(0, 0.035, elev)), 1 - sstep(-0.004, 0, elev));
    out[0] = out[1] = out[2] = 0;
    if (w < 1) {
      out[0] = this.floorRadiance[0]; out[1] = this.floorRadiance[1]; out[2] = this.floorRadiance[2];
      const dyc = Math.max(dy, Math.cos(this.horizonAngle) + 1e-5);
      if (this.sunLutScale[0] + this.sunLutScale[1] + this.sunLutScale[2] > 0) {
        m.radiance(h, dx, dyc, dz, sunDir.x, sunDir.y, sunDir.z, t, res, this.sunMsGain);
        for (let c = 0; c < 3; c++) out[c] += t[c] * this.sunLutScale[c];
      }
      if (this.moonLutScale[0] + this.moonLutScale[1] + this.moonLutScale[2] > 0) {
        m.radiance(h, dx, dyc, dz, moonDir.x, moonDir.y, moonDir.z, t, res, 1);
        for (let c = 0; c < 3; c++) out[c] += t[c] * this.moonLutScale[c];
      }
      const k = 1 / (1 + lum(out) / this.skyKnee);
      out[0] *= k; out[1] *= k; out[2] *= k;
      degreen(out);
    }
    for (let c = 0; c < 3; c++) out[c] = lerp(out[c], lerp(this.fogColor[c], this.fogSunColor[c], lobe), w);
    return out;
  }
}

/**
 * Overcast weight at a camera position (0 = the partly-cloudy light of the film, 1 = under a full deck): pure function of the
 * camera position and of what the cloud map says there (sim time enters through `cover`, the map's lowland growth).
 *   cover(x, z) -> cloud cover 0..1 at a place (clouds.coverAt with the time bound), base / top: the layer there (m)
 * The cover is averaged over a footprint that grows with the height of the base above the camera (the cosine-weighted sky a
 * level surface sees), so the weight changes smoothly when the camera crosses a cover boundary; above the base it falls
 * linearly (smoothstep) to 0 at the tops - above the deck the sky overhead is clear.
 */
export function overcastWeight(cover, base, top, x, y, z) {
  const O = LOOK.overcast;
  const v = 1 - sstep(base, Math.max(top, base + 1), y);
  if (v <= 0) return 0;
  const r = clamp(1.2 * (base - y), O.footprintMin, O.footprintMax);
  let c = 0.4 * cover(x, z);
  for (let i = 0; i < RING.length; i++) c += 0.1 * cover(x + RING[i][0] * r, z + RING[i][1] * r);
  return v * sstep(O.coverFrom, O.coverTo, c);
}

function keyed(keys, x) {
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const a = keys[i - 1], b = keys[i], t = (x - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t);
    }
  }
  return keys[keys.length - 1][1];
}

/** Monotone cubic interpolation (Fritsch-Carlson) through [[x, y], ...]; linear extrapolation outside. */
export function monotoneCubic(pts) {
  const n = pts.length, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1] + m[n - 1] * (x - xs[n - 1]);
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
