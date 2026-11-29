// Radar system - simulation logic.  RENDERER-FREE: imports only three (maths), core geo/math/time helpers
// and consumes data/radar.json.  Runs unchanged in node (tools/rad-check.mjs) and in the browser.
//
// Everything here is a pure function of sim time (seconds after 00:00 HST, 7 December 1941).
//
//   const logic = createRadarLogic(app, await app.loadJSON('data/radar.json'));
//   logic.contactAt(T('07:20'))   -> { rangeMi, bearingDeg, pos, speedMph, strength, ... } | null
//   logic.getPlots(T('07:20'))    -> the marks on the plotting sheet so far
//   logic.antennaAzimuth(t)       -> where the Opana array points (deg true)
//
// See README.md for the full API and for what is record and what is reconstruction.
import * as THREE from 'three';
import { toWorld, toLatLon, MILE, DEG, vecToHeading } from '../../core/geo.js';
import { T, fmtClock } from '../../core/timeutil.js';
import { clamp, smoothstep, angleDiff, mod, hashString, hash3 } from '../../core/math.js';
import { vanAnchorEntities, buildOpanaPosts } from './anchors.js';      // r6: renderer-free van / operator anchors

export const RADAR_EARTH_K = 4.124;   // km per sqrt(m): radar horizon with 4/3-earth refraction, d = K (sqrt(h1) + sqrt(h2))

// ---- small numeric helpers ------------------------------------------------------------------

/** Monotone cubic (Fritsch-Carlson) interpolant through (x[i], y[i]); x ascending. Returns { at(x), slope(x) }. */
export function monotoneCubic(xs, ys) {
  const n = xs.length, d = new Array(n - 1), m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  const seg = (x) => { let i = 0; while (i < n - 2 && x > xs[i + 1]) i++; return i; };
  return {
    at(x) {
      if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]);
      if (x >= xs[n - 1]) return ys[n - 1] + m[n - 1] * (x - xs[n - 1]);
      const i = seg(x), h = xs[i + 1] - xs[i], u = (x - xs[i]) / h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1];
    },
    slope(x) {
      if (x <= xs[0]) return m[0];
      if (x >= xs[n - 1]) return m[n - 1];
      const i = seg(x), h = xs[i + 1] - xs[i], u = (x - xs[i]) / h, u2 = u * u;
      return ((6 * u2 - 6 * u) * ys[i] + (-6 * u2 + 6 * u) * ys[i + 1]) / h + (3 * u2 - 4 * u + 1) * m[i] + (3 * u2 - 2 * u) * m[i + 1];
    },
  };
}

const polar = (ox, oz, bearingDeg, dist, out) => out.set(ox + Math.sin(bearingDeg * DEG) * dist, 0, oz - Math.cos(bearingDeg * DEG) * dist);
const norm360 = (a) => mod(a, 360);
/** value noise in [-1, 1], C1-smooth in x, deterministic. */
function snoise(x, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return (hash3(i, seed, 7) * (1 - u) + hash3(i + 1, seed, 7) * u) * 2 - 1;
}

// ---- the logic object -----------------------------------------------------------------------

/**
 * @param {object} app   needs app.height (HeightField), app.registry (optional), app.plan (optional, read lazily)
 * @param {object} data  parsed data/radar.json
 */
export function createRadarLogic(app, data) {
  const height = app.height;
  const haveTerrain = !!(height && height.raster && height.raster('island'));
  const realTerrain = haveTerrain && !height.synthetic;
  const groundAt = (x, z) => (haveTerrain ? height.at(x, z) : 0);
  const spec = data.scr270;

  // ---- stations ----------------------------------------------------------------------------
  /** slope (rise/run) over a footprint of radius r around (x, z). */
  const slopeAt = (x, z, r = 24) => {
    const hx = groundAt(x + r, z) - groundAt(x - r, z), hz = groundAt(x, z + r) - groundAt(x, z - r);
    return Math.hypot(hx, hz) / (2 * r);
  };
  const siteOk = (x, z) => {
    if (!realTerrain) return true;
    if (height.isWater(x, z) || groundAt(x, z) < 2.5) return false;
    for (let k = 0; k < 8; k++) {   // the whole footprint must be dry land
      const a = k * Math.PI / 4;
      if (height.isWater(x + Math.cos(a) * 30, z + Math.sin(a) * 30)) return false;
    }
    return slopeAt(x, z, 24) < 0.14 && slopeAt(x, z, 10) < 0.16;
  };
  /** nearest acceptable point to the research position, searched on a deterministic spiral inside the stated uncertainty. */
  function resolveSite(st) {
    const p = toWorld(st.lat, st.lon);
    if (st.siteOffsetM) { p.x += st.siteOffsetM.east || 0; p.z += st.siteOffsetM.south || 0; }
    const x0 = p.x, z0 = p.z;
    let moved = 0;
    if (!siteOk(x0, z0)) {
      const maxR = Math.max(200, st.positionUncertaintyM || 500);
      search: for (let r = 30; r <= maxR; r += 30) {
        const n = Math.max(8, Math.round((2 * Math.PI * r) / 30));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          const x = x0 + Math.sin(a) * r, z = z0 - Math.cos(a) * r;
          if (siteOk(x, z)) { p.x = x; p.z = z; moved = r; break search; }
        }
      }
    }
    p.y = groundAt(p.x, p.z);
    return { pos: p, moved, ok: siteOk(p.x, p.z) };
  }

  const parseWindows = (list) => (list || []).map((w) => ({ t0: T(w.from), t1: T(w.to), basis: w.basis || 'recorded', note: w.note || '' }));
  const stations = data.stations.map((st) => {
    const r = resolveSite(st);
    const nominal = toWorld(st.lat, st.lon);
    return {
      id: st.id, entityId: st.entityId, name: st.name, short: st.short, lat: st.lat, lon: st.lon,
      pos: r.pos, groundY: r.pos.y, movedM: Math.hypot(r.pos.x - nominal.x, r.pos.z - nominal.z), siteOk: r.ok,
      uncertaintyM: st.positionUncertaintyM, recordedElevationM: st.elevationM, positionBasis: st.positionBasis,
      layoutHeadingDeg: st.layoutHeadingDeg || 0, status: st.status, statusNote: st.statusNote || '',
      onAir: parseWindows(st.onAir), detail: st.detail, confidence: st.confidence, plotted: st.plotted || '', crew: st.crew || [],
      antennaHeightM: spec.antenna.overallHeightM,
    };
  });
  const stationById = new Map(stations.map((s) => [s.id, s]));
  for (const s of stations) stationById.set(s.entityId, s);
  const opana = stationById.get('opana');
  const OX = opana.pos.x, OZ = opana.pos.z;
  /** height of the electrical centre of the Opana array above sea level (m); falls back to the recorded 162 m without terrain data. */
  const antennaAltM = (realTerrain ? opana.groundY : (opana.recordedElevationM ?? opana.groundY)) + spec.antenna.overallHeightM - spec.antenna.arrayHeightM / 2;

  const ic = data.infoCenter;
  const icPos = toWorld(ic.lat, ic.lon);
  if (realTerrain && height.isWater(icPos.x, icPos.z)) console.warn('[radar] Information Center position is in water');
  icPos.y = groundAt(icPos.x, icPos.z);
  const infoCenter = { id: ic.id, entityId: ic.entityId, name: ic.name, lat: ic.lat, lon: ic.lon, pos: icPos, uncertaintyM: ic.positionUncertaintyM, people: ic.people, confidence: ic.confidence };

  function isOnAir(id, t) {
    const s = stationById.get(id);
    if (!s) return false;
    for (const w of s.onAir) if (t >= w.t0 && t < w.t1) return true;
    return false;
  }
  /** ids of the stations radiating at t (Fort Shafter, status uncertain, is never listed). */
  const stationsOnAir = (t) => stations.filter((s) => isOnAir(s.id, t)).map((s) => s.id);

  // ---- the first-wave track ----------------------------------------------------------------
  const trk = data.track;
  const tFirst = T(trk.firstDetection), tLost = T(trk.lost), tExtra = T(trk.extrapolateUntil);
  const wavePlotsRaw = data.plots.filter((p) => p.track === 'wave1');
  const fitPlots = wavePlotsRaw.filter((p) => p.fit);
  const rangeFit = monotoneCubic(fitPlots.map((p) => T(p.t)), fitPlots.map((p) => p.rangeMi));
  const first = fitPlots[0];
  const fix = polar(OX, OZ, first.bearingDeg, first.rangeMi * MILE, new THREE.Vector3());   // the 07:02 fix
  const cdx = Math.sin(trk.courseDegTrue * DEG), cdz = -Math.cos(trk.courseDegTrue * DEG);    // unit course vector
  const fdx = fix.x - OX, fdz = fix.z - OZ;
  const sCpa = -(fdx * cdx + fdz * cdz);                                 // along-track distance from the fix to the closest point of approach
  const cpaM = Math.sqrt(Math.max(0, fdx * fdx + fdz * fdz - sCpa * sCpa));
  const vEnd = trk.groundSpeedMph * MILE / 3600;                         // m/s used past the last plot
  /** along-track distance (m from the 07:02 fix) at which the straight track is `rangeMi` from Opana, inbound. */
  const sAtRange = (rangeMi) => sCpa - Math.sqrt(Math.max(0, (rangeMi * MILE) ** 2 - cpaM * cpaM));
  const sLost = sAtRange(rangeFit.at(tLost));
  /** along-track distance at sim time t: recorded-range fit while tracked, constant speed outside the tracked interval. */
  function sAt(t) {
    if (t > tLost) return sLost + (t - tLost) * vEnd;
    if (t < tFirst) return (t - tFirst) * vEnd;
    return sAtRange(rangeFit.at(t));
  }
  const _p = new THREE.Vector3();
  function trackPoint(t, out = new THREE.Vector3()) {
    const s = sAt(t);
    return out.set(fix.x + cdx * s, 0, fix.z + cdz * s);
  }
  const N_WAVE = trk.aircraft || 183;
  const echoGain = 1.2 / Math.sqrt(N_WAVE);   // amplitude exponent 1.2 for the first wave at the 132-mile first contact
  const REF_MI = first.rangeMi;
  /** echo strength model: voltage ~ sqrt(N) / R^2, soft-limited by the receiver.  Returns { x (drive), amp 0..1, widthMi }. */
  function echoModel(rangeMi, aircraft, depthMi) {
    const x = echoGain * Math.sqrt(aircraft) * (REF_MI / Math.max(rangeMi, 1)) ** 2;
    return { x, amp: 1 - Math.exp(-x), widthMi: 1.6 + depthMi + 2.4 * Math.log10(1 + x) };
  }

  function describe(t, pos, extra) {
    const dx = pos.x - OX, dz = pos.z - OZ, rangeM = Math.hypot(dx, dz);
    const rangeMi = rangeM / MILE;
    return { t, clock: fmtClock(t, true), rangeMi, rangeM, bearingDeg: vecToHeading(dx, dz), pos, ...extra };
  }

  /**
   * The first-wave formation along the model track at any time in [first detection - 8 min, extrapolateUntil]:
   * { t, rangeMi, rangeM, bearingDeg, pos (y = 0), speedMph, strength, widthMi, detected, lost, extrapolated } or null outside.
   * `detected` is true only while Opana actually held the echo (07:02-07:39).
   */
  function trackAt(t) {
    if (!(t >= tFirst - 480 && t <= tExtra)) return null;
    const pos = trackPoint(t, new THREE.Vector3());
    const h = 5, v = (sAt(t + h) - sAt(t - h)) / (2 * h);
    const d = describe(t, pos, {});
    const e = echoModel(d.rangeMi, N_WAVE, 3);
    // fringe of detection: the echo rises out of the noise between 140 and 131 miles (see README, "Reconstruction notes")
    const fringe = 1 - smoothstep(131, 140, d.rangeMi);
    d.speedMph = v * 3600 / MILE;
    d.strength = e.amp * fringe;
    d.drive = e.x * fringe;
    d.widthMi = e.widthMi;
    d.aircraft = N_WAVE;
    d.altitudeM = trk.assumedAltitudeM;
    d.detected = t >= tFirst && t <= tLost;
    d.lost = t > tLost;
    d.extrapolated = t > tLost || t < tFirst;
    d.inClutter = d.rangeMi <= spec.groundClutterMi + 2;
    d.id = 'wave1';
    return d;
  }
  /** The tracked echo as Opana held it: null before first detection (07:02) and after it was lost in the ground return (07:39). */
  function contactAt(t) {
    if (!(t >= tFirst && t <= tLost)) return null;
    return trackAt(t);
  }

  // ---- the early (scout) track -------------------------------------------------------------
  const sc = data.scoutTrack;
  const scT0 = T(sc.from), scT1 = T(sc.to);
  const scoutPlotsRaw = data.plots.filter((p) => p.track === 'scout');
  const scFit = monotoneCubic(scoutPlotsRaw.map((p) => T(p.t)), scoutPlotsRaw.map((p) => p.rangeMi));
  const scBearing = scoutPlotsRaw[0].bearingDeg;
  /** The small echo plotted 06:45-06:51 (cruiser floatplane): same fields as contactAt, or null outside 06:44:30-06:52. */
  function scoutAt(t) {
    if (!(t >= scT0 && t <= scT1)) return null;
    const rangeMi = scFit.at(t);
    const pos = polar(OX, OZ, scBearing, rangeMi * MILE, new THREE.Vector3());
    const d = describe(t, pos, {});
    const e = echoModel(rangeMi, sc.aircraft || 1, 0);
    const fade = smoothstep(scT0, scT0 + 20, t) * (1 - smoothstep(scT1 - 25, scT1, t));
    d.speedMph = -scFit.slope(t) * 3600;
    d.strength = e.amp * fade; d.drive = e.x * fade; d.widthMi = e.widthMi; d.aircraft = sc.aircraft || 1; d.altitudeM = sc.assumedAltitudeM;
    d.detected = true; d.lost = false; d.extrapolated = false; d.inClutter = false; d.id = 'scout';
    return d;
  }

  // ---- plots -------------------------------------------------------------------------------
  const plots = data.plots.map((p, i) => {
    const t = T(p.t);
    let bearingDeg = p.bearingDeg, pos;
    if (bearingDeg == null) {
      // azimuth not recorded: take it from the straight model track at the recorded range
      const s = sAtRange(p.rangeMi);
      pos = new THREE.Vector3(fix.x + cdx * s, 0, fix.z + cdz * s);
      bearingDeg = vecToHeading(pos.x - OX, pos.z - OZ);
    } else pos = polar(OX, OZ, bearingDeg, p.rangeMi * MILE, new THREE.Vector3());
    const ll = toLatLon(pos.x, pos.z);
    return {
      i, id: p.id, track: p.track, t, clock: fmtClock(t), label: p.label, rangeMi: p.rangeMi, rangeM: p.rangeMi * MILE,
      rangeMiAlternates: p.rangeMiAlternates || [], bearingDeg, pos, lat: ll.lat, lon: ll.lon,
      fit: !!p.fit, timeDoubtful: !!p.timeDoubtful, last: !!p.last, rangeBasis: p.rangeBasis, bearingBasis: p.bearingBasis,
      confidence: p.confidence, note: p.note || '',
    };
  });
  /** World position (y = 0, sea surface) of plot i. */
  const plotPosition = (i, out = new THREE.Vector3()) => out.copy(plots[i].pos);
  /** Plots made up to sim time t (for the HUD minimap / plotting board), oldest first. opts.track: 'wave1' | 'scout' | undefined (both). */
  function getPlots(t, opts = {}) {
    const out = [];
    for (const p of plots) if (p.t <= t && (!opts.track || p.track === opts.track)) out.push(p);
    return out;
  }

  // ---- antenna -----------------------------------------------------------------------------
  const ab = data.antennaBehaviour;
  const SRCH = ab.search;
  const shape = (y) => 1.5 * y - 0.5 * y * y * y;                 // triangle -> zero slewing rate at the reversals
  const PERIOD = (4 * SRCH.halfWidthDeg * 1.5) / SRCH.rateDegPerS;  // s for a full out-and-back sweep (centre rate = rateDegPerS)
  const tri = (ph) => { const f = ph - Math.floor(ph); return 1 - 4 * Math.abs(f - 0.5); };   // -1 at 0, +1 at 0.5
  function invShape(v) { let lo = -1, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (shape(m) < v) lo = m; else hi = m; } return (lo + hi) / 2; }
  /** per-station sweep description: phase such that an eastward (or westward) crossing of `bearing` happens at tA. */
  function makeSweep(centreDeg, tA, bearingDeg, eastward = true) {
    const y = invShape(clamp(angleDiff(centreDeg, bearingDeg) / SRCH.halfWidthDeg, -1, 1));
    const phA = eastward ? (y + 1) / 4 : 1 - (y + 1) / 4;
    const phase = (t) => phA + (t - tA) / PERIOD;
    return {
      centreDeg, phase,
      az: (t) => centreDeg + SRCH.halfWidthDeg * shape(tri(phase(t))),
      /** first time >= t (dir +1) or last time <= t (dir -1) at which the sweep crosses bearingDeg. */
      crossing(t, bDeg, dir = 1) {
        const yb = invShape(clamp(angleDiff(centreDeg, bDeg) / SRCH.halfWidthDeg, -1, 1));
        const c1 = (yb + 1) / 4, c2 = 1 - c1, ph = phase(t), base = Math.floor(ph);
        let best = null;
        for (let k = -1; k <= 1; k++) for (const c of [c1, c2]) {
          const tc = tA + (base + k + c - phA) * PERIOD;
          if (dir > 0 ? tc >= t : tc <= t) if (best == null || (dir > 0 ? tc < best : tc > best)) best = tc;
        }
        return best;
      },
    };
  }
  const hunt = (t, seed) => ab.hold.huntDeg * (0.62 * Math.sin((2 * Math.PI * t) / ab.hold.huntPeriodS + seed) + 0.38 * Math.sin((2 * Math.PI * t) / (ab.hold.huntPeriodS * 0.318) + seed * 2.3));

  const antennas = new Map();
  for (const s of stations) {
    const seed = hashString(s.id) % 1000;
    let sweep, holds = [];
    if (s.id === 'opana') {
      const pa = ab.phaseAnchor;
      sweep = makeSweep(SRCH.centreDeg, T(pa.t), pa.bearingDeg, pa.direction !== 'westward');
      // steadied on the scout from the sweep crossing before 06:44:50 until the crossing after the last mark
      const h0 = sweep.crossing(scT0 + 20, scBearing, -1), h1 = sweep.crossing(T(scoutPlotsRaw[scoutPlotsRaw.length - 1].t) + 30, scBearing, 1);
      holds.push({ t0: h0, t1: h1, bearing: () => scBearing, settle: 6, id: 'scout' });
      // steadied on the first wave from the anchor crossing until shut-down
      const tOff = T(ab.shutdown);
      holds.push({
        t0: T(pa.t), t1: tOff, id: 'wave1', hard: true,      // held until the set is switched off; no release back into the sweep
        bearing: (t) => {
          const b = trackAt(Math.min(t, tLost)).bearingDeg;
          if (t <= tLost) return b;
          // echo lost: a slow search a few degrees either side of the last bearing
          const u = t - tLost;
          return b + ab.afterLossSearchDeg * Math.sin((2 * Math.PI * u) / 26) * smoothstep(0, 8, u);
        },
        settle: 8,
      });
    } else {
      // seaward-facing sector, arbitrary but fixed phase per station
      sweep = makeSweep(s.layoutHeadingDeg, T('04:00') + (seed % 97), s.layoutHeadingDeg, (seed & 1) === 0);
      if (s.id === 'kawailoa' || s.id === 'kaaawa') {
        // both phoned in the 06:45 target: briefly steadied on it
        const b = () => { const sp = scoutAt(T('06:45')).pos; return vecToHeading(sp.x - s.pos.x, sp.z - s.pos.z); };
        const b0 = b();
        if (Math.abs(angleDiff(s.layoutHeadingDeg, b0)) < SRCH.halfWidthDeg) {
          const h0 = sweep.crossing(T('06:44:50'), b0, -1), h1 = sweep.crossing(T('06:46:10'), b0, 1);
          holds.push({ t0: h0, t1: h1, bearing: () => b0, settle: 6, id: 'scout' });
        }
      }
    }
    /** azimuth while the set is running. */
    const live = (t) => {
      let az = sweep.az(t);
      for (const h of holds) {
        const w = smoothstep(h.t0 - 1, h.t0 + 5, t) * (h.hard ? (t <= h.t1 ? 1 : 0) : 1 - smoothstep(h.t1 - 3, h.t1 + 3, t));
        if (w <= 0) continue;
        const u = Math.max(0, t - h.t0);
        const target = h.bearing(t) + hunt(t, seed) * (1 + 4 * Math.exp(-u / h.settle));
        az += angleDiff(az, target) * w;
      }
      return az;
    };
    // Each later operating period starts its sweep from where the array stopped at the end of the previous one.
    const liveByWindow = [live];
    for (let k = 1; k < s.onAir.length; k++) {
      const stood = liveByWindow[k - 1](s.onAir[k - 1].t1);
      const off = clamp(angleDiff(sweep.centreDeg, stood), -SRCH.halfWidthDeg, SRCH.halfWidthDeg);
      const sw = makeSweep(sweep.centreDeg, s.onAir[k].t0, sweep.centreDeg + off, true), t0 = s.onAir[k].t0;
      // any remainder (array left outside the sector) is taken up over the first half minute
      liveByWindow.push((t) => { const a = sw.az(t); return a + angleDiff(a, stood) * (1 - smoothstep(0, 30, t - t0)) * (Math.abs(angleDiff(sw.az(t0), stood)) > 0.01 ? 1 : 0); });
    }
    antennas.set(s.id, { sweep, holds, live, liveByWindow, seed });
  }

  /**
   * Antenna state of a station at t: { azimuthDeg, onAir, mode: 'off' | 'search' | 'hold' | 'lost', holding: id | null }.
   * Off the air the array stands where it stopped (or where it will start).
   */
  function antennaState(t, id = 'opana') {
    const s = stationById.get(id), a = antennas.get(s.id);
    if (!s.onAir.length) return { azimuthDeg: norm360(s.layoutHeadingDeg), onAir: false, mode: 'off', holding: null };
    let onAir = false, tEval = s.onAir[0].t0, k = 0;
    for (let i = 0; i < s.onAir.length; i++) {
      const w = s.onAir[i];
      if (t >= w.t0 && t < w.t1) { onAir = true; tEval = t; k = i; break; }
      if (t >= w.t1) { tEval = w.t1; k = i; }
    }
    let mode = onAir ? 'search' : 'off', holding = null;
    if (onAir && k === 0) for (const h of a.holds) if (t >= h.t0 && t <= h.t1) { mode = h.id === 'wave1' && t > tLost ? 'lost' : 'hold'; holding = h.id; }
    return { azimuthDeg: norm360(a.liveByWindow[k](tEval)), onAir, mode, holding };
  }
  /** Antenna azimuth (deg true, 0..360) of a station at sim time t.  Pure function of t. */
  const antennaAzimuth = (t, id = 'opana') => antennaState(t, id).azimuthDeg;

  /** two-way voltage gain of the array for a target `offDeg` off the beam axis (1 on axis, 0.5 at the half-power beamwidth / 2). */
  const beamGain = (offDeg) => Math.exp(-2.7726 * (offDeg / spec.beamwidthDeg) ** 2);

  /**
   * Everything physically returning an echo to Opana at t, whether or not the operators had noticed it:
   * [{ id: 'wave1' | 'scout', rangeMi, bearingDeg, pos, strength (on the beam axis), onBeam (strength x antenna pattern), ... }]
   * Empty when the set is off the air.
   */
  function echoesAt(t) {
    const out = [];
    if (!isOnAir('opana', t)) return out;
    const az = antennaAzimuth(t);
    for (const e of [scoutAt(t), trackAt(t)]) {
      if (!e || !(e.strength > 0.002) || e.rangeMi > spec.maxRangeMi) continue;
      e.onBeam = e.strength * beamGain(angleDiff(az, e.bearingDeg));
      out.push(e);
    }
    return out;
  }

  // ---- the A-scope ---------------------------------------------------------------------------
  /**
   * Permanent-echo (ground clutter) amplitude 0..1 at a range (miles) for an antenna azimuth: saturated ground return close in,
   * a fixed jagged pattern of mountain echoes out to about 20-22 miles, stronger when the array looks inland.
   */
  function clutterAt(rangeMi, azDeg) {
    const lim = spec.groundClutterMi;
    if (rangeMi > lim + 4) return 0;
    const inland = 0.5 + 0.5 * Math.cos((azDeg - 165) * DEG);            // 1 looking at the Koolau / Waianae ranges, 0 looking out to sea
    const dir = 0.74 + 0.26 * inland;
    const near = 1 - smoothstep(4, 9, rangeMi);
    const env = (1 - smoothstep(lim - 1.5, lim + 3.2, rangeMi));
    // fixed spikes: a coarse and a fine comb whose teeth depend (slowly) on azimuth
    const azCell = azDeg / 24, a0 = Math.floor(azCell), af = azCell - a0, au = af * af * (3 - 2 * af);
    const comb = (cell) => {
      const k = Math.floor(rangeMi * 2.3), f = rangeMi * 2.3 - k;
      const h0 = hash3(k, cell, 11), h1 = hash3(k, cell, 23);
      const tooth = Math.max(0, 1 - Math.abs(f - 0.25 - 0.5 * h1) * (2.6 + 3 * h1));
      return tooth * (0.45 + 0.55 * h0);
    };
    const fine = 0.5 + 0.5 * snoise(rangeMi * 6.3, 5);
    const spikes = (comb(a0) * (1 - au) + comb(a0 + 1) * au) * (0.8 + 0.2 * fine);
    return clamp(Math.max(near, env * dir * (0.30 + 1.1 * spikes)), 0, 1);
  }

  /**
   * What the oscilloscope shows at t (pure function of t):
   * { onAir, azimuthDeg, mode, echoes: [{ id, rangeMi, amp, widthMi, flutter }], dialMi (range dial reading or null), hairlineMi, lastPlot }
   */
  function scopeState(t) {
    const st = antennaState(t);
    const out = { onAir: st.onAir, azimuthDeg: st.azimuthDeg, mode: st.mode, echoes: [], dialMi: null, hairlineMi: null, lastPlot: null, traceMi: spec.display.traceMi };
    if (!st.onAir) return out;
    for (const e of echoesAt(t)) {
      const g = beamGain(angleDiff(st.azimuthDeg, e.bearingDeg));
      // drive: echo voltage over receiver noise before limiting (pip height = 1 - exp(-drive x pulse shape)); depthMi: spread of the formation in range
      out.echoes.push({ id: e.id, rangeMi: e.rangeMi, amp: e.onBeam, drive: e.drive * g, depthMi: e.id === 'wave1' ? 3 : 0, widthMi: e.widthMi, aircraft: e.aircraft, inClutter: e.inClutter });
    }
    // the operator keeps the hairline on the pip he is following and reads the dial
    const c = contactAt(t) || (st.holding === 'scout' ? scoutAt(t) : null);
    if (c) {
      const wob = 0.6 * snoise(t / 3.1, 3) * (c.id === 'scout' ? 2.2 : 1);        // he is never exactly on it
      out.hairlineMi = c.rangeMi + wob;
      // r5: the dial reads the range he plots (the pip's centre, rounded), not the hairline's momentary wobble: 131.8 read 131
      out.dialMi = Math.round(c.id === 'scout' ? out.hairlineMi : c.rangeMi);
      // ... and while he holds the antenna on the first-wave pip the azimuth read-out shows the plotted bearing; the hunting
      // moves only the trace (scope.js reads readoutAzDeg when present)
      if (st.mode === 'hold' && c.id === 'wave1' && c.bearingDeg != null) out.readoutAzDeg = Math.round(c.bearingDeg);
    }
    const made = getPlots(t);
    out.lastPlot = made.length ? made[made.length - 1] : null;
    return out;
  }

  // ---- geometry helpers ------------------------------------------------------------------------
  const rings = data.overlay.ringsMi.map((mi) => ({ rangeMi: mi, radiusM: mi * MILE, label: `${mi} mi` }));
  /** n points (Vector3, y = 0) of the range ring `rangeMi` around Opana, starting at north, clockwise; closed (first point repeated). */
  function ringPoints(rangeMi, n = 180) {
    const pts = [];
    for (let k = 0; k <= n; k++) pts.push(polar(OX, OZ, (k / n) * 360, rangeMi * MILE, new THREE.Vector3()));
    return pts;
  }
  /** Label anchors for the range rings along a bearing (default from the data file): [{ text, rangeMi, pos }]. */
  function ringLabels(bearingDeg = data.overlay.ringLabelBearingDeg) {
    return rings.map((r) => ({ text: r.label, rangeMi: r.rangeMi, pos: polar(OX, OZ, bearingDeg, r.radiusM, new THREE.Vector3()) }));
  }
  /** Radar horizon (m) from an antenna `antennaAltM` above sea level to a target at `targetAltM` (4/3-earth). */
  const radarHorizonM = (targetAltM, antAltM = antennaAltM) =>
    RADAR_EARTH_K * 1000 * (Math.sqrt(Math.max(0, antAltM)) + Math.sqrt(Math.max(0, targetAltM)));
  /** Lowest altitude (m) at which a target at `rangeM` is above Opana's radar horizon. */
  function minDetectableAltM(rangeM, antAltM = antennaAltM) {
    const r = rangeM / 1000 / RADAR_EARTH_K - Math.sqrt(Math.max(0, antAltM));
    return r <= 0 ? 0 : r * r;
  }

  // ---- comparison with the simulated first wave -----------------------------------------------
  const _q = new THREE.Vector3();
  const groupKey = (f) => f.group ?? f.unit ?? String(f.id).replace(/_?\d+$/, '');
  const leadHint = new RegExp(trk.leadGroupHint || 'fuchida|level_akagi|akagi_level|akagi_lvl|akagi_hb', 'i');
  const leadCache = new WeakMap();
  const isWave1 = (f) => f.side === 'jp' && f.type !== 'e13a' && f.type !== 'e8n' && (f.wave === 1 || f.wave === '1' || (typeof f.id === 'string' && /^w1_/.test(f.id)));
  const airborne = (f, t) => {
    if (f.isActive && !f.isActive(t)) return false;
    if (f.t0 != null && (t < f.t0 || t > f.t1)) return false;
    if (f.state) { const ph = f.state(t).phase; if (ph === 'deck' || ph === 'gone' || ph === 'takeoff' || ph === 'crashing') return false; }
    return true;
  };
  /** centroids of the airborne first-wave groups at t: Map(groupId -> { id, x, y, z, n }). */
  function waveGroups(t, plan) {
    const groups = new Map();
    for (const f of plan.flights) {
      if (!isWave1(f) || !airborne(f, t)) continue;
      f.getPosition(t, _q);
      const k = groupKey(f);
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { id: k, x: 0, y: 0, z: 0, n: 0 }));
      g.x += _q.x; g.y += _q.y; g.z += _q.z; g.n++;
    }
    for (const g of groups.values()) { g.x /= g.n; g.y /= g.n; g.z /= g.n; }
    return groups;
  }
  /**
   * Id of the plan group that leads the first wave (Fuchida's Akagi level bombers): the group of a flight whose id / name /
   * unit / group matches data.track.leadGroupHint, else the group nearest Opana at first detection.  Cached per plan.
   */
  function leadGroupId(plan = app.plan) {
    if (!plan || !plan.flights) return null;
    if (leadCache.has(plan)) return leadCache.get(plan);
    let id = null;
    for (const f of plan.flights) {
      if (!isWave1(f)) continue;
      if (leadHint.test(`${f.id} ${f.name || ''} ${f.unit || ''} ${f.group || ''} ${typeof f.leader === 'string' ? f.leader : ''}`)) { id = groupKey(f); break; }
    }
    if (id == null) {
      let best = Infinity;
      for (const g of waveGroups(tFirst, plan).values()) { const d = Math.hypot(g.x - OX, g.z - OZ); if (d < best) { best = d; id = g.id; } }
    }
    leadCache.set(plan, id);
    return id;
  }
  /**
   * Where the simulated first wave is at t, as Opana would have measured it: the centroid of the LEADING group of app.plan's
   * Japanese first-wave flights (see leadGroupId).  Returns { rangeMi, bearingDeg, pos, altitudeM, count, groupId, groups,
   * aircraft, centroidRangeMi, centroidBearingDeg (whole formation) } or null (no plan / nothing airborne).
   */
  function planContactAt(t, plan = app.plan) {
    if (!plan || !plan.flights) return null;
    const groups = waveGroups(t, plan);
    if (!groups.size) return null;
    let lead = groups.get(leadGroupId(plan)), leadD = Infinity, cx = 0, cz = 0, cn = 0;
    for (const g of groups.values()) {
      cx += g.x * g.n; cz += g.z * g.n; cn += g.n;
      if (lead && lead.id === leadGroupId(plan)) continue;
      const d = Math.hypot(g.x - OX, g.z - OZ);          // lead group no longer airborne: fall back to the nearest group
      if (d < leadD) { leadD = d; lead = g; }
    }
    const out = describe(t, new THREE.Vector3(lead.x, 0, lead.z), { altitudeM: lead.y, count: lead.n, groupId: lead.id, groups: groups.size, aircraft: cn });
    const c = describe(t, new THREE.Vector3(cx / cn, 0, cz / cn), {});
    out.centroidRangeMi = c.rangeMi; out.centroidBearingDeg = c.bearingDeg;
    return out;
  }
  /**
   * Residuals between the 1941 log and the simulation at every first-wave plot time:
   * { rows: [{ id, clock, recordedMi, modelBearingDeg, planMi, planBearingDeg, dRangeMi, dBearingDeg, dPosKm, used }], rmsRangeMi, rmsBearingDeg, maxAbsRangeMi, n } or null.
   */
  function compareWithPlan(plan = app.plan) {
    if (!plan || !plan.flights) return null;
    const rows = [];
    let sr = 0, sb = 0, n = 0, mx = 0;
    for (const p of plots) {
      if (p.track !== 'wave1') continue;
      const c = planContactAt(p.t, plan);
      if (!c) { rows.push({ id: p.id, clock: p.clock, recordedMi: p.rangeMi, modelBearingDeg: p.bearingDeg, planMi: null, planBearingDeg: null, dRangeMi: null, dBearingDeg: null, dPosKm: null, used: false }); continue; }
      const dR = c.rangeMi - p.rangeMi, dB = angleDiff(p.bearingDeg, c.bearingDeg);
      const used = p.fit;
      if (used) { sr += dR * dR; sb += dB * dB; n++; mx = Math.max(mx, Math.abs(dR)); }
      rows.push({ id: p.id, clock: p.clock, recordedMi: p.rangeMi, modelBearingDeg: p.bearingDeg, planMi: c.rangeMi, planBearingDeg: c.bearingDeg, dRangeMi: dR, dBearingDeg: dB, dPosKm: Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) / 1000, count: c.count, groupId: c.groupId, centroidRangeMi: c.centroidRangeMi, centroidBearingDeg: c.centroidBearingDeg, used });
    }
    if (!n) return { rows, rmsRangeMi: null, rmsBearingDeg: null, maxAbsRangeMi: null, n: 0 };
    return { rows, rmsRangeMi: Math.sqrt(sr / n), rmsBearingDeg: Math.sqrt(sb / n), maxAbsRangeMi: mx, n };
  }
  /** Signed residual at an arbitrary time while the echo was held: { dRangeMi, dBearingDeg } (plan minus log) or null. */
  function residualAt(t, plan = app.plan) {
    const c = contactAt(t), q = c && planContactAt(t, plan);
    return q ? { dRangeMi: q.rangeMi - c.rangeMi, dBearingDeg: angleDiff(c.bearingDeg, q.bearingDeg) } : null;
  }

  // ---- timed events (the human chain) -----------------------------------------------------------
  const events = data.events.map((e) => ({
    id: e.id, t: T(e.t), tEnd: e.tEnd ? T(e.tEnd) : null, clock: e.t, place: e.place, title: e.title, text: e.text,
    quote: e.quote || null, who: e.who || null, confidence: e.confidence || 'medium', note: e.note || '',
  })).sort((a, b) => a.t - b.t);
  /** events with t0 <= e.t < t1 */
  const eventsBetween = (t0, t1) => events.filter((e) => e.t >= t0 && e.t < t1);
  /** the most recent event at t if it began no more than holdS seconds ago (or is still running), else null. */
  function eventAt(t, holdS = 40) {
    let cur = null;
    for (const e of events) { if (e.t > t) break; if (t < Math.max(e.t + holdS, e.tEnd || 0)) cur = e; }
    return cur;
  }

  // ---- entities ----------------------------------------------------------------------------------
  /** Register the place entities (and the moving echo) in app.registry.  Returns the list of ids.
   *  r6: opts.vanAnchors (default true) also registers opana_van / opana_operators from a renderer-free build of the Opana
   *  site (anchors.js), so node tools frame op_operators on the real anchor; the browser system passes false and registers
   *  them from its own site build (same functions, same positions). */
  function registerEntities(registry = app.registry, opts = {}) {
    const ids = [];
    if (!registry) return ids;
    if (opts.vanAnchors !== false && !registry.get('opana_van')) {
      try {
        const a = vanAnchorEntities(() => buildOpanaPosts(app, api, spec), api.times);
        if (a.ready()) { registry.add(a.van); if (!registry.get('opana_operators')) registry.add(a.men); ids.push('opana_van', 'opana_operators'); }
      } catch (e) { /* the anchors are optional (node tools fall back to opana_radar through the script's cast) */ void e; }
    }
    const fixed = (id, name, pos, radius, info) => {
      const p = pos.clone();
      registry.add({ id, kind: 'place', side: 'us', name, radius, getPosition: (_t, out = new THREE.Vector3()) => out.copy(p), isActive: () => true, info });
      ids.push(id);
    };
    for (const s of stations) {
      const top = s.pos.clone(); top.y += s.id === 'opana' ? 6 : 4;
      fixed(s.entityId, s.name, top, s.id === 'opana' ? 30 : 25, {
        type: 'radar_station', set: spec.designation, status: s.status, statusNote: s.statusNote, lat: s.lat, lon: s.lon,
        positionBasis: s.positionBasis, uncertaintyM: s.uncertaintyM, elevationM: s.groundY, confidence: s.confidence, crew: s.crew, plotted: s.plotted,
        isOnAir: (t) => isOnAir(s.id, t), antennaAzimuth: (t) => antennaAzimuth(t, s.id),
      });
    }
    const icTop = infoCenter.pos.clone(); icTop.y += 4;
    fixed(infoCenter.entityId, infoCenter.name, icTop, 40, { type: 'information_center', people: infoCenter.people, uncertaintyM: infoCenter.uncertaintyM, confidence: infoCenter.confidence, lat: infoCenter.lat, lon: infoCenter.lon });
    // the echo itself, so the director can frame it and the HUD can label it
    registry.add({
      id: 'opana_contact', kind: 'group', side: 'jp', name: 'Radar contact (first wave)', radius: 4000,
      getPosition: (t, out = new THREE.Vector3()) => { const c = trackAt(clamp(t, tFirst, tExtra)); return out.copy(c.pos); },
      isActive: (t) => t >= tFirst && t <= tLost,
      info: { type: 'radar_contact', note: 'Position on the sea surface as plotted from range and azimuth; the SCR-270 could not measure height.', contactAt },
    });
    ids.push('opana_contact');
    return ids;
  }

  const api = {
    data, spec, MILE,
    stations, stationById, opana, infoCenter, antennaAltM,
    isOnAir, stationsOnAir,
    plots, plotPosition, getPlots,
    contactAt, trackAt, scoutAt, echoesAt,
    antennaAzimuth, antennaState, beamGain,
    scopeState, clutterAt,
    rings, ringPoints, ringLabels, radarHorizonM, minDetectableAltM,
    planContactAt, compareWithPlan, residualAt, leadGroupId,
    events, eventsBetween, eventAt,
    registerEntities,
    times: { firstDetection: tFirst, lost: tLost, extrapolateUntil: tExtra, scoutFrom: scT0, scoutTo: scT1, shutdown: T(ab.shutdown) },
    track: { fix: fix.clone(), courseDeg: trk.courseDegTrue, cpaM, sweepPeriodS: PERIOD },
    realTerrain,
  };
  return api;
}
