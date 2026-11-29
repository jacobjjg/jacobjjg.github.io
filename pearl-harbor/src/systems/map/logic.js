// MAP - renderer-free logic: sphere / great-circle maths, the Kido Butai voyage by date and time, view presets and
// layer timing (state = f(u)), camera pose on the globe, land triangulation, tactical route extraction.
// Imports only three (maths), core geo / math / timeutil.  Runs in node: tools/map-check.mjs.
import * as THREE from 'three';
import { T, fmtClock, dateParts, tokyo, DAY } from '../../core/timeutil.js';
import { DEG, NMI, toWorld } from '../../core/geo.js';
import { clamp, lerp, smoothstep } from '../../core/math.js';

export const EARTH_NM = 3440.065;          // mean Earth radius in nautical miles
export const MI_PER_NM = 1.150779;         // statute miles per nautical mile

// ---------------------------------------------------------------------------------------------------------------
// Sphere maths.  Globe frame: +Y = north pole, longitude 0 on +Z, 90 E on +X (east is to the right seen from outside).
// ---------------------------------------------------------------------------------------------------------------
export function llToVec(lat, lon, r = 1, out = new THREE.Vector3()) {
  const a = lat * DEG, b = lon * DEG, c = Math.cos(a);
  return out.set(c * Math.sin(b) * r, Math.sin(a) * r, c * Math.cos(b) * r);
}
export function vecToLL(v) {
  const r = Math.hypot(v.x, v.y, v.z) || 1;
  return { lat: Math.asin(clamp(v.y / r, -1, 1)) / DEG, lon: Math.atan2(v.x, v.z) / DEG };
}
/** Great-circle distance in nautical miles. */
export function gcDistanceNm(lat1, lon1, lat2, lon2) {
  const a = lat1 * DEG, b = lat2 * DEG, dl = (lon2 - lon1) * DEG;
  const s = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(dl / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(s))) * EARTH_NM;
}
/** Initial great-circle bearing, degrees true. */
export function gcBearing(lat1, lon1, lat2, lon2) {
  const a = lat1 * DEG, b = lat2 * DEG, dl = (lon2 - lon1) * DEG;
  const y = Math.sin(dl) * Math.cos(b), x = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
/** Point at fraction f of the great circle from 1 to 2 -> { lat, lon }. */
export function gcInterp(lat1, lon1, lat2, lon2, f) {
  llToVec(lat1, lon1, 1, _a); llToVec(lat2, lon2, 1, _b);
  const w = Math.acos(clamp(_a.dot(_b), -1, 1));
  if (w < 1e-9) return { lat: lat1, lon: lon1 };
  const s = Math.sin(w);
  _c.copy(_a).multiplyScalar(Math.sin((1 - f) * w) / s).addScaledVector(_b, Math.sin(f * w) / s);
  return vecToLL(_c);
}
/** Destination from a start point along a bearing (deg true) for a distance (nm). */
export function gcDestination(lat, lon, bearingDeg, distNm) {
  const d = distNm / EARTH_NM, a = lat * DEG, br = bearingDeg * DEG;
  const lat2 = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(br));
  const lon2 = lon * DEG + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(lat2));
  return { lat: lat2 / DEG, lon: ((lon2 / DEG + 540) % 360) - 180 };
}
/** Densified great-circle polyline [[lat, lon], ...] with steps of at most stepDeg of arc. */
export function gcPath(lat1, lon1, lat2, lon2, stepDeg = 0.5) {
  const n = Math.max(1, Math.ceil(gcDistanceNm(lat1, lon1, lat2, lon2) / 60 / stepDeg));
  const o = [];
  for (let i = 0; i <= n; i++) { const p = gcInterp(lat1, lon1, lat2, lon2, i / n); o.push([p.lat, p.lon]); }
  return o;
}
/** Densify a polyline of [lat, lon] waypoints along great circles. */
export function densify(pts, stepDeg = 0.5) {
  const o = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = gcPath(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], stepDeg);
    if (i) seg.shift();
    o.push(...seg);
  }
  return o.length ? o : pts.slice();
}
/** Small circle (range ring) of radius radiusNm around a point. */
export function rangeRing(lat, lon, radiusNm, n = 120) {
  const o = [];
  for (let i = 0; i <= n; i++) { const p = gcDestination(lat, lon, (i / n) * 360, radiusNm); o.push([p.lat, p.lon]); }
  return o;
}
/** A gently bowed arc from a to b (for operation arrows): great circle pushed sideways by `bow` (fraction of its length). */
export function bowedArc(a, b, bow = 0.12, n = 24) {
  const o = [], br = gcBearing(a[0], a[1], b[0], b[1]), len = gcDistanceNm(a[0], a[1], b[0], b[1]);
  for (let i = 0; i <= n; i++) {
    const f = i / n, p = gcInterp(a[0], a[1], b[0], b[1], f);
    const q = gcDestination(p.lat, p.lon, br - 90, Math.sin(f * Math.PI) * bow * len);
    o.push([q.lat, q.lon]);
  }
  return o;
}

// ---------------------------------------------------------------------------------------------------------------
// Timed tracks (the voyage, carriers, wave leaders): piecewise great-circle interpolation between dated positions.
// ---------------------------------------------------------------------------------------------------------------
/**
 * @param {Array<{t:number, lat:number, lon:number}>} points  sorted by t
 * @returns track { points, t0, t1, totalNm, at(t) -> { lat, lon, courseDeg, speedKn, cumNm, index, f }, line(stepDeg) -> { ll, cum (nm per vertex) } }
 */
export function makeTrack(points) {
  const pts = points.slice().sort((a, b) => a.t - b.t);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + gcDistanceNm(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon));
  const totalNm = cum[cum.length - 1];
  function at(t) {
    const n = pts.length;
    if (t <= pts[0].t) return { lat: pts[0].lat, lon: pts[0].lon, courseDeg: n > 1 ? gcBearing(pts[0].lat, pts[0].lon, pts[1].lat, pts[1].lon) : 0, speedKn: 0, cumNm: 0, index: 0, f: 0 };
    if (t >= pts[n - 1].t) return { lat: pts[n - 1].lat, lon: pts[n - 1].lon, courseDeg: n > 1 ? gcBearing(pts[n - 2].lat, pts[n - 2].lon, pts[n - 1].lat, pts[n - 1].lon) : 0, speedKn: 0, cumNm: totalNm, index: n - 1, f: 0 };
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].t <= t) lo = m; else hi = m; }
    const a = pts[lo], b = pts[hi], f = (t - a.t) / (b.t - a.t);
    const p = gcInterp(a.lat, a.lon, b.lat, b.lon, f), d = cum[hi] - cum[lo];
    const q = gcInterp(a.lat, a.lon, b.lat, b.lon, Math.min(1, f + 1e-3));
    return { lat: p.lat, lon: p.lon, courseDeg: d > 1e-6 ? gcBearing(p.lat, p.lon, f + 1e-3 < 1 ? q.lat : b.lat, f + 1e-3 < 1 ? q.lon : b.lon) : (a.courseDeg || 0), speedKn: d / ((b.t - a.t) / 3600), cumNm: cum[lo] + d * f, index: lo, f };
  }
  function line(stepDeg = 0.4) {
    const ll = [], c = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const seg = gcPath(pts[i].lat, pts[i].lon, pts[i + 1].lat, pts[i + 1].lon, stepDeg);
      for (let k = i ? 1 : 0; k < seg.length; k++) { ll.push(seg[k]); c.push(cum[i] + (cum[i + 1] - cum[i]) * (k / (seg.length - 1))); }
    }
    if (!ll.length) { ll.push([pts[0].lat, pts[0].lon]); c.push(0); }
    return { ll, cum: c };
  }
  return { points: pts, cum, t0: pts[0].t, t1: pts[pts.length - 1].t, totalNm, at, line };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** '26 Nov' for a sim time (Hawaii calendar date). */
export function fmtDay(t, long = false) {
  const d = new Date(Date.UTC(1941, 11, 7) + Math.floor(t / DAY) * 86400000);
  return `${d.getUTCDate()} ${(long ? MONTHS_LONG : MONTHS)[d.getUTCMonth()]}`;
}
/** Running clock text for the map: { line1: '7 December 1941   07:55 Hawaii time', line2: 'Tokyo  8 December  03:25' }. */
export function clockText(t, withTime = true) {
  const tk = t + 19.5 * 3600;
  return {
    line1: withTime ? `${fmtDay(t, true)} 1941   ${fmtClock(t)}  Hawaii time` : `${fmtDay(t, true)} 1941`,
    line2: withTime ? `Tokyo   ${fmtDay(tk, true)}   ${fmtClock(tk)}` : `Tokyo date  ${fmtDay(tk, true)}`,
  };
}
void dateParts; void tokyo;

/**
 * The voyage of the Kido Butai from data/map.json `voyage`.
 * @returns { approach, strike, withdrawal, ret (tracks), all (one track sortie -> Hashirajima), ticks: [{ t, lat, lon, label }], launch, sortie }
 */
export function buildVoyage(v) {
  const pts = v.points;
  const tL = v.launch.t, tW = T('13:30');
  const approach = makeTrack(pts.filter((p) => p.t <= tL));
  const strike = makeTrack(pts.filter((p) => p.t >= tL && p.t <= tW));
  const withdrawal = makeTrack(pts.filter((p) => p.t >= tW));
  const ret = makeTrack([pts[pts.length - 1], ...v.return]);
  const all = makeTrack([...pts, ...v.return]);
  // date ticks: 12:00 Hawaii time each day from the day after the sortie to the day before the attack
  const ticks = [];
  for (let t = Math.ceil((approach.t0 + 12 * 3600 - 12 * 3600) / DAY) * DAY + 12 * 3600; t < tL; t += DAY) {   // first noon at least 12 h out
    const p = approach.at(t);
    ticks.push({ t, lat: p.lat, lon: p.lon, courseDeg: p.courseDeg, label: fmtDay(t) });
  }
  return { approach, strike, withdrawal, ret, all, ticks, launch: v.launch, sortie: v.sortie, tWithdraw: tW };
}

// ---------------------------------------------------------------------------------------------------------------
// Views.  A map shot is  state.map = { view, u, ...overrides }  (director README section 2, field `map`).
// Camera keys: [u, lat, lon, alt, tilt]   lon in degrees east 0..360 (so 160 W = 200), alt = camera height above the
// surface in Earth radii (1 = 6,371 km; 0.25 frames ~5 deg of latitude, 1 frames ~22 deg, >= 2.3 shows the globe's limb),
// tilt = degrees the camera leans back toward the south (0 = straight down, north up).
// Layers: { fade: [u0, u1] alpha 0 -> 1, out: [u0, u1] alpha 1 -> 0, run: [u0, u1] progress 0 -> 1, ...layer parameters }.
// ---------------------------------------------------------------------------------------------------------------
export const MAP_FOV = 22;
export const LAYERS = ['graticule', 'places', 'territory', 'track', 'carriers', 'ops', 'waves', 'radar', 'scale', 'withdrawal', 'clock'];
const ALIASES = { kido_butai_track: 'track', voyage: 'track', kido_butai: 'track', us_carriers: 'carriers', simultaneous_ops: 'ops', operations: 'ops', labels: 'places', expansion: 'territory', japan: 'territory', radar_range: 'radar', opana: 'radar', distance_scale: 'scale', dates: 'clock', return: 'withdrawal' };
const VIEW_ALIASES = { north_pacific: 'pacific_overview', pacific: 'pacific_overview', overview: 'pacific_overview', expansion: 'japan_expansion', hawaii: 'hawaii_approach', approach: 'hawaii_approach', ops: 'simultaneous_ops', withdrawal: 'aftermath' };

export const VIEWS = {
  pacific_overview: {
    title: 'The North Pacific: Japan, the Kurils, Hawaii, the American west coast',
    camera: [[0, 29, 184, 2.75, 0], [1, 33, 188, 2.35, 0]],
    layers: {
      graticule: {}, places: { sets: ['core'] },
      territory: { fade: [0.25, 0.55], all: true, strength: 0.8 },
      carriers: false, track: false, ops: false, waves: false, radar: false, scale: false, withdrawal: false, clock: false,
    },
  },
  japan_expansion: {
    title: 'Japanese-controlled territory, 1895 - 1941',
    camera: [[0, 37, 134, 1.05, 0], [0.3, 38, 129, 1.45, 0], [1, 27, 131, 2.05, 0]],
    layers: {
      graticule: {}, places: { sets: ['asia'] },
      // stage reveal at shot progress u (rd_expansion, 33 s: Manchuria 1931 / China 1937 in n_008, northern Indochina in n_009,
      // the south in n_010)
      territory: { run: [0.04, 0.9], notes: true, windows: [[0.04, 0.15], [0.245, 0.35], [0.36, 0.47], [0.575, 0.65], [0.82, 0.9]] },
      carriers: false, track: false, ops: false, waves: false, radar: false, scale: false, withdrawal: false, clock: false,
    },
  },
  voyage: {
    title: 'The Kido Butai crosses the North Pacific, 26 November - 7 December',
    // end key framed for the film's letterbox + subtitles: Pearl Harbor and the launch point clear of the subtitle band (mu2; was [1, 31, 194, 1.55, 0])
    camera: [[0, 44, 151, 0.8, 0], [0.45, 41, 176, 1.5, 0], [1, 29, 196, 1.7, 0]],
    layers: {
      graticule: {}, places: { sets: ['core', 'voyage'] },
      territory: { all: true, strength: 0.6 },
      track: { run: [0.06, 0.94], from: 'sortie', to: '1941-12-07 06:00', ticks: true, marker: true },
      clock: { time: false },
      carriers: false, ops: false, waves: false, radar: false, scale: false, withdrawal: false,
    },
  },
  hawaii_approach: {
    title: 'Two waves fly south to Oahu, 06:00 - 09:00',
    // framed for the film's 2.39:1 letterbox with two subtitle lines: Oahu sits about a fifth of the picture above the bottom
    // bar (clear of the subtitle band), the 05:55 launch point stays inside the top edge (mu2; was 23.55 / 0.27 -> 23.3 / 0.25,
    // which put Oahu under the subtitles)
    // fd6: the zoom-in ended with the launch point under the top bar (07:32); now it holds the launch point's title inside
    // the picture to the end and Oahu stays above the subtitle band (was [[0, 23.0, 201.75, 0.34], [1, 22.85, 201.8, 0.32]])
    camera: [[0, 23.08, 201.75, 0.355, 0], [1, 23.07, 201.8, 0.345, 0]],
    layers: {
      graticule: { step: 1 }, places: { sets: ['hawaii'] },
      track: { run: [0.08, 0.95], from: '1941-12-07 05:55', to: '1941-12-07 09:00', ticks: false, marker: true, strike: true },   // same clock as `waves`
      waves: { run: [0.08, 0.95], from: '1941-12-07 05:55', to: '1941-12-07 09:00' },
      radar: { fade: [0.22, 0.36] },
      scale: { lat: 24.45, lon: -163.7, nm: 200, step: 50 },
      carriers: { clock: 'waves' }, clock: { time: true, from: 'waves' },
      territory: false, ops: false, withdrawal: false,
    },
  },
  simultaneous_ops: {
    title: 'One morning across a third of the globe, 7 / 8 December',
    camera: [[0, 17, 150, 2.75, 0], [1, 17, 151, 2.6, 0]],
    layers: {
      graticule: {}, places: { sets: ['ops'] },
      territory: { all: true, strength: 0.75 },
      ops: { run: [0.06, 0.94], from: '1941-12-07 05:30', to: '1941-12-07 22:30' },
      clock: { time: true, from: 'ops' },
      carriers: false, track: false, waves: false, radar: false, scale: false, withdrawal: false,
    },
  },
  aftermath: {
    title: 'Withdrawal: the striking force returns to Japan, 7 - 23 December',
    camera: [[0, 27, 199, 0.9, 0], [0.4, 33, 186, 2.0, 0], [1, 34, 172, 2.2, 0]],
    layers: {
      graticule: {}, places: { sets: ['core', 'aftermath'] },
      territory: { all: true, strength: 0.6 },
      track: { run: [0, 0], from: 'sortie', to: '1941-12-07 13:30', ticks: false, marker: false, ghost: true },
      withdrawal: { run: [0.05, 0.92], from: '1941-12-07 13:30', to: '1941-12-23 00:00' },
      carriers: { fade: [0.0, 0.1] }, clock: { time: false, from: 'withdrawal' },
      ops: false, waves: false, radar: false, scale: false,
    },
  },
};

const ramp = (w, u) => (!w ? 1 : w[1] <= w[0] ? (u >= w[0] ? 1 : 0) : smoothstep(w[0], w[1], u));
const parseT = (v, voyage) => (v === 'sortie' ? voyage.sortie.t : T(v));

/**
 * Evaluate a map spec at its u: pure function, no state.
 * @param {object} spec    { view, u, layers?, show?, hide?, from?, to?, camera?, labels?, clock? }
 * @param {object} voyage  buildVoyage() result (for the 'sortie' time keyword)
 * @returns {{ view, u, cam: { lat, lon, alt, tilt, fov }, L: { [layer]: null | { a, p, cfg, t? } } }}
 */
export function evalView(spec, voyage) {
  const id = VIEW_ALIASES[spec.view] || spec.view;
  const view = VIEWS[id] || VIEWS.pacific_overview;
  const u = clamp(+spec.u || 0, 0, 1);
  // ---- camera
  let keys = view.camera;
  if (Array.isArray(spec.camera)) keys = spec.camera;
  else if (spec.camera && typeof spec.camera === 'object') keys = [[0, spec.camera.lat, spec.camera.lon, spec.camera.alt, spec.camera.tilt || 0]];
  let k = 0;
  while (k + 2 < keys.length && u > keys[k + 1][0]) k++;
  const a = keys[k], b = keys[Math.min(k + 1, keys.length - 1)];
  let f = b[0] > a[0] ? clamp((u - a[0]) / (b[0] - a[0]), 0, 1) : 0;
  if (spec.ease !== 'linear') f = f * f * (3 - 2 * f);
  const lonA = (a[2] + 360) % 360, lonB = (b[2] + 360) % 360;
  const cam = { lat: lerp(a[1], b[1], f), lon: lerp(lonA, lonB, f), alt: Math.exp(lerp(Math.log(a[3]), Math.log(b[3]), f)), tilt: lerp(a[4] || 0, b[4] || 0, f), fov: spec.fov || view.fov || MAP_FOV };
  // ---- layers
  const over = { ...(spec.layers || {}) };
  for (const s of spec.show || []) { const n = ALIASES[s] || s; if (over[n] == null || over[n] === false) over[n] = true; }
  for (const s of spec.hide || []) over[ALIASES[s] || s] = false;
  const L = {};
  for (const name of LAYERS) {
    let cfg = view.layers[name];
    const o = over[name];
    if (o === false) cfg = false;
    else if (o === true) cfg = cfg && typeof cfg === 'object' ? cfg : { ...(DEFAULT_ON[name] || {}) };
    else if (o && typeof o === 'object') cfg = { ...(cfg && typeof cfg === 'object' ? cfg : DEFAULT_ON[name] || {}), ...o };
    if (!cfg) { L[name] = null; continue; }
    cfg = { ...cfg };
    if (spec.from != null && cfg.from != null && TIMED.has(name)) cfg.from = spec.from;
    if (spec.to != null && cfg.to != null && TIMED.has(name)) cfg.to = spec.to;
    if (name === 'places' && spec.labels) cfg.sets = spec.labels;
    const alpha = ramp(cfg.fade, u) * (cfg.out ? 1 - ramp(cfg.out, u) : 1);
    const p = cfg.run ? (cfg.run[1] > cfg.run[0] ? clamp((u - cfg.run[0]) / (cfg.run[1] - cfg.run[0]), 0, 1) : 1) : u;
    const e = { a: alpha, p, u, cfg };
    if (cfg.from != null && cfg.to != null) { e.t0 = parseT(cfg.from, voyage); e.t1 = parseT(cfg.to, voyage); e.t = lerp(e.t0, e.t1, p); }
    L[name] = e;
  }
  if (spec.clock === false) L.clock = null;
  return { view: id, known: !!VIEWS[id], u, cam, L };
}
const TIMED = new Set(['track', 'ops', 'waves', 'withdrawal']);
const DEFAULT_ON = {
  track: { run: [0.05, 0.95], from: 'sortie', to: '1941-12-07 06:00', ticks: true, marker: true },
  ops: { run: [0.06, 0.94], from: '1941-12-07 05:30', to: '1941-12-07 22:30' },
  waves: { run: [0.05, 0.95], from: '1941-12-07 05:55', to: '1941-12-07 09:00' },
  withdrawal: { run: [0.05, 0.95], from: '1941-12-07 13:30', to: '1941-12-23 00:00' },
  scale: { lat: 24.45, lon: -163.7, nm: 200, step: 50 },
  places: { sets: ['core'] }, territory: { all: true }, clock: { time: true },
};

/**
 * Stage weights (0..1 each) of the territory layer: five stages (empire, Manchuria, China, northern Indochina 1940, southern
 * Indochina 1941) revealed one after the other over the run (p), or at the shot progress u given per stage by
 * `windows: [[u0, u1] x 5]` (the film times them to its lines).
 */
export const TERRITORY_STAGES = 5;
export function territoryStages(e) {
  if (!e) return [0, 0, 0, 0, 0];
  const s = (e.cfg.strength == null ? 1 : e.cfg.strength) * e.a;
  if (e.cfg.all) return [s, s, s, s, s];
  const o = [], W = e.cfg.windows;
  for (let i = 0; i < TERRITORY_STAGES; i++) {
    if (W && W[i]) o.push(s * smoothstep(W[i][0], W[i][1], e.u == null ? e.p : e.u));
    else o.push(s * smoothstep(i * 0.2, i * 0.2 + 0.11, e.p));
  }
  return o;
}

/**
 * Camera pose on a unit globe for { lat, lon, alt, tilt }: position, target (the surface point looked at) and up.
 * With tilt the camera swings south around the target and looks north across the map.
 */
export function camPose(cam, out = { pos: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3() }) {
  const n = llToVec(cam.lat, cam.lon, 1, out.target);
  const north = _a.set(0, 1, 0).addScaledVector(n, -n.y);
  if (north.lengthSq() < 1e-8) north.set(0, 0, -1);
  north.normalize();
  const tl = (cam.tilt || 0) * DEG;
  out.pos.copy(n).multiplyScalar(Math.cos(tl)).addScaledVector(north, -Math.sin(tl)).multiplyScalar(cam.alt).add(n);
  out.up.copy(north).multiplyScalar(Math.cos(tl)).addScaledVector(n, Math.sin(tl)).normalize();
  return out;
}
/** A THREE.PerspectiveCamera placed for an evalView() camera on a globe of radius R. */
export function placeCamera(camera, cam, R, aspect) {
  const p = camPose(cam);
  camera.fov = cam.fov; camera.aspect = aspect; camera.near = R * 0.01; camera.far = R * 40;
  camera.position.copy(p.pos).multiplyScalar(R);
  camera.up.copy(p.up);
  camera.lookAt(p.target.multiplyScalar(R));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return camera;
}
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
/** Project a lat / lon through a placed camera -> { x, y (NDC -1..1), visible (in frame and on the near side of the globe) }. */
export function projectLL(camera, lat, lon, R) {
  llToVec(lat, lon, R, _p);
  const facing = _q.copy(camera.position).sub(_p).normalize().dot(_a.copy(_p).normalize());
  _p.project(camera);
  return { x: _p.x, y: _p.y, facing, visible: facing > 0.02 && Math.abs(_p.x) <= 1 && Math.abs(_p.y) <= 1 };
}

// ---------------------------------------------------------------------------------------------------------------
// Land polygons: decode assets/geo/ne_land.json rings, triangulate in lon / lat and subdivide so that no triangle
// edge spans more than maxEdgeDeg (flat triangles must hug the sphere).
// ---------------------------------------------------------------------------------------------------------------
/** [lon0, lat0, dlon, dlat, ...] integers -> Float32Array [lon, lat, lon, lat ...] in degrees. */
export function decodeRing(enc, q) {
  if (enc instanceof Float32Array) return enc;          // already decoded (landWith1941)
  const n = enc.length / 2, o = new Float32Array(n * 2);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += enc[i * 2]; y += enc[i * 2 + 1]; o[i * 2] = x / q; o[i * 2 + 1] = y / q; }
  return o;
}
/**
 * Natural Earth's land with its present-day Oahu (and Ford Island) swapped for the 1941 coast of data/coast1941.json
 * (`coast.globe`: traced by tools/map-oahu.mjs from the corrected height field the 3D world uses).  The new polygons are
 * returned decoded; decodeRing passes them through.  Without the file the Natural Earth outline stays.
 * @returns {{ land: Array, replaced: number, added: number }}
 */
export function landWith1941(ne, coast) {
  const g = coast && coast.globe;
  if (!g || !Array.isArray(g.land) || !g.land.length || !Array.isArray(g.bbox)) return { land: ne.land, replaced: 0, added: 0 };
  const [x0, y0, x1, y1] = g.bbox;
  const keep = ne.land.filter((poly) => {
    const r = decodeRing(poly[0], ne.q), n = r.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += r[i * 2]; cy += r[i * 2 + 1]; }
    cx /= n; cy /= n;
    return !(cx > x0 && cx < x1 && cy > y0 && cy < y1);
  });
  const add = g.land.map((poly) => poly.map((r) => decodeRing(r, g.q)));
  return { land: keep.concat(add), replaced: ne.land.length - keep.length, added: add.length };
}

/**
 * @param {Array} polys  [[ring, hole, ...], ...] encoded
 * @returns {{ ll: Float32Array (lon, lat per vertex), index: Uint32Array, rings: Float32Array[] (decoded outlines, holes included) }}
 */
export function triangulateLand(polys, q, maxEdgeDeg = 3) {
  const ll = [], index = [], rings = [];
  for (const poly of polys) {
    const dec = poly.map((r) => decodeRing(r, q));
    for (const r of dec) rings.push(r);
    const toV2 = (r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(new THREE.Vector2(r[i], r[i + 1])); return a; };
    const contour = toV2(dec[0]), holes = dec.slice(1).map(toV2);
    const base = ll.length / 2;
    const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
    for (const v of contour) ll.push(v.x, v.y);
    for (const h of holes) for (const v of h) ll.push(v.x, v.y);
    for (const f of faces) index.push(base + f[0], base + f[1], base + f[2]);
  }
  // conforming subdivision: an edge longer than the limit is split at its midpoint in every triangle that uses it
  const lim2 = maxEdgeDeg * maxEdgeDeg;
  const long = (i, j) => {
    const dy = ll[i * 2 + 1] - ll[j * 2 + 1], dx = (ll[i * 2] - ll[j * 2]) * Math.cos(((ll[i * 2 + 1] + ll[j * 2 + 1]) / 2) * DEG);
    return dx * dx + dy * dy > lim2;
  };
  let tris = index;
  for (let pass = 0; pass < 12; pass++) {
    const mid = new Map(), next = [];
    const m = (i, j) => {
      const key = i < j ? i * 4194304 + j : j * 4194304 + i;
      let v = mid.get(key);
      if (v === undefined) { v = ll.length / 2; ll.push((ll[i * 2] + ll[j * 2]) / 2, (ll[i * 2 + 1] + ll[j * 2 + 1]) / 2); mid.set(key, v); }
      return v;
    };
    let split = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const ab = long(a, b), bc = long(b, c), ca = long(c, a), n = ab + bc + ca;
      if (!n) { next.push(a, b, c); continue; }
      split++;
      if (n === 3) { const x = m(a, b), y = m(b, c), z = m(c, a); next.push(a, x, z, x, b, y, z, y, c, x, y, z); }
      else if (n === 2) {
        if (!ab) { const y = m(b, c), z = m(c, a); next.push(c, z, y, a, b, y, a, y, z); }
        else if (!bc) { const x = m(a, b), z = m(c, a); next.push(a, x, z, x, b, c, x, c, z); }
        else { const x = m(a, b), y = m(b, c); next.push(b, y, x, a, x, y, a, y, c); }
      } else if (ab) { const x = m(a, b); next.push(a, x, c, x, b, c); }
      else if (bc) { const y = m(b, c); next.push(a, b, y, a, y, c); }
      else { const z = m(c, a); next.push(a, b, z, z, b, c); }
    }
    tris = next;
    if (!split) break;
  }
  return { ll: new Float32Array(ll), index: new Uint32Array(tris), rings };
}

// ---------------------------------------------------------------------------------------------------------------
// Tactical route overlays (3D world over Oahu).
// ---------------------------------------------------------------------------------------------------------------
export const ROLE_OF = (role, id = '') => {
  const s = `${role || ''} ${id}`.toLowerCase();
  if (s.includes('torp')) return 'torpedo';
  if (s.includes('dive')) return 'dive';
  if (s.includes('fight') || s.includes('a6m') || s.includes('zero')) return 'fighter';
  if (s.includes('level') || s.includes('horizontal') || s.includes('b5n')) return 'level';
  return 'other';
};
function simplify(pts, tol) {       // Douglas-Peucker on [x, y, z, t] points
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop(), a = pts[i0], b = pts[i1];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1;
    let worst = -1, wd = tol * tol;
    for (let i = i0 + 1; i < i1; i++) {
      const p = pts[i], f = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / l2, 0, 1);
      const ex = p[0] - a[0] - dx * f, ey = p[1] - a[1] - dy * f, ez = p[2] - a[2] - dz * f, d = ex * ex + ey * ey + ez * ez;
      if (d > wd) { wd = d; worst = i; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([i0, worst], [worst, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/**
 * Routes for setOverlay({ routes }).
 * @param {object|null} plan   app.plan (group leader paths are sampled) or null
 * @param {object} data        data/map.json (fallback: `routes.wave1 / wave2` from the research)
 * @param {'wave1'|'wave2'|string[]} sel
 * @param {{ step?: number, tol?: number, from?: string|number, to?: string|number }} o  sampling step (s), simplification tolerance (m), time window
 * @returns {Array<{ id, wave, role, source: 'plan'|'research', pts: Array<[x, y, z, t]> (global metres, sim s) }>}
 */
export function overlayRoutes(plan, data, sel, { step = 6, tol = 12, from = null, to = null } = {}) {
  const out = [];
  if (!sel) return out;
  if (from != null || to != null) {          // only the part of each route flown between two sim times
    const a = from == null ? -Infinity : T(from), b = to == null ? Infinity : T(to);
    return overlayRoutes(plan, data, sel, { step, tol }).map((r) => ({ ...r, pts: r.pts.filter((p) => p[3] >= a && p[3] <= b) })).filter((r) => r.pts.length > 1);
  }
  const wantWave = sel === 'wave1' ? 1 : sel === 'wave2' ? 2 : 0;
  const ids = Array.isArray(sel) ? new Set(sel) : null;
  const v = new THREE.Vector3();
  if (plan && plan.groups && plan.groups.size) {
    for (const g of plan.groups.values()) {
      if (ids ? !ids.has(g.id) : !(g.side === 'jp' && g.wave === wantWave)) continue;
      const f = plan.flightById.get(g.leaderId);
      if (!f) continue;
      const raw = [];
      for (let t = f.t0; t <= f.t1; t += step) { f.getPosition(t, v); raw.push([v.x, v.y, v.z, t]); }
      f.getPosition(f.t1, v); raw.push([v.x, v.y, v.z, f.t1]);
      out.push({ id: g.id, wave: g.wave, role: ROLE_OF(g.role || f.role, `${g.id} ${f.type}`), source: 'plan', pts: simplify(raw, tol) });
    }
    if (out.length) return out;
  }
  for (const key of ['wave1', 'wave2']) {
    for (const r of (data.routes && data.routes[key]) || []) {
      if (ids ? !ids.has(r.id) : !(sel === key)) continue;
      const pts = [];
      for (const [t, lat, lon, alt] of r.pts) {
        toWorld(lat, lon, Math.max(alt, 30), v);
        const l = pts[pts.length - 1];
        if (l && Math.hypot(l[0] - v.x, l[1] - v.y, l[2] - v.z) < 5) continue;      // hold points (orbits) collapse to one
        pts.push([v.x, v.y, v.z, t]);
      }
      if (pts.length < 2) continue;
      // research waypoints are sparse: round the corners a little with Catmull-Rom so the ribbon does not kink
      const cr = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
      const sm = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        for (let k = 0; k < 8; k++) { const f = (i + k / 8) / (pts.length - 1); cr.getPoint(f, v); sm.push([v.x, Math.max(v.y, 25), v.z, lerp(pts[i][3], pts[i + 1][3], k / 8)]); }
      }
      sm.push(pts[pts.length - 1]);
      out.push({ id: r.id, wave: key === 'wave1' ? 1 : 2, role: ROLE_OF(r.role, r.id), source: 'research', pts: sm });
    }
  }
  return out;
}
export { NMI };
