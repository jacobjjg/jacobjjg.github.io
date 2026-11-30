// Ships system - the fleet: renderer-free logic (ARCHITECTURE section 11).
//
// Builds every ship entity (ARCHITECTURE section 6) from data/ships.json.  Everything is a pure function of sim time:
//
//   const fleet = await createFleet(app);            // registers the entities in app.registry, returns the fleet
//   fleet.getShip('nevada').state(T('09:00'))         -> { heading, speed, list, trim, sink, capsized, afloat, underway, ... }
//   fleet.list('us' | 'jp' | null)                    -> entities          fleet.byId: Map
//   fleet.fires / fleet.aaSites / fleet.hits          -> Fire[] / AASite[] / hit records for the battle plan (see buildLists)
//   fleet.force.centre(t, out) / .course(t) / .speed(t)   the Kido Butai guide (Akagi): voyage + 7 December track
//   fleet.voyageTrack, fleet.docks, fleet.berths, fleet.places, fleet.berth(id)
//   fleet.setAnchors(id, anchors); fleet.buildLists()     the renderer hands over the kit's anchors, then lists are rebuilt
//   fleet.options.dockDry                             false = docked ships float at sea level (no system drains the dock)
//
// Motion model
//   moored / anchored   fixed berth pose + keyed list / trim / sink.
//   tracked             Hermite spline through the timed knots (C1 in position: ships turn on arcs and gather way
//                       slowly; zero velocity at knots with speedKn 0), heading a C1 spline through the knot headings.
//   Kido Butai          formation guide track (legs at the researched course and speed, corners rounded over ~150 s);
//                       each ship keeps its earth-frame offset from the guide and all ships turn together.
//   attached            deck cargo and ships in the floating dock ride in the frame of their host.
//   seaway              deterministic pitch / roll / heave: period from hull length and beam, amplitude from the
//                       researched sea state and the angle between the ship's head and the swell.
//   capsizing           the hull rolls about its waterline centre while afloat, then settles until only `showM` of
//                       the bilge stands above water (masts and upperworks in the mud), sliding `shiftM` to the low side.
import * as THREE from 'three';
import { attitudeQuat, KT, DEG } from '../../core/geo.js';
import { T } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import { fallbackAnchors, nominalFreeboard } from './fleet_generic.js';

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const angDiff = (a, b) => { let d = ((b - a + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };
const h01 = (s) => hashString(s) / 4294967296;
const tnum = (v) => (typeof v === 'number' ? v : T(v));

/** index of the last key with t <= time (binary search); -1 before the first */
function seg(ts, t) { let lo = 0, hi = ts.length - 1; if (t < ts[0]) return -1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ts[m] <= t) lo = m; else hi = m - 1; } return lo; }

/** Hermite track through timed knots { t, x, z, headingDeg, speedKn, depth }. */
export class KnotTrack {
  constructor(knots) {
    const n = knots.length; this.n = n;
    this.t = knots.map((k) => tnum(k.t)); this.x = knots.map((k) => k.x); this.z = knots.map((k) => k.z);
    this.d = knots.map((k) => k.depth || 0);
    this.h = []; knots.forEach((k, i) => this.h.push(i ? this.h[i - 1] + angDiff(this.h[i - 1], k.headingDeg) : k.headingDeg));
    this.mx = new Array(n).fill(0); this.mz = new Array(n).fill(0); this.mh = new Array(n).fill(0);
    const chord = (i, a) => (a[i + 1] - a[i]) / Math.max(1e-6, this.t[i + 1] - this.t[i]);
    for (let i = 0; i < n; i++) {
      const sp = knots[i].speedKn;
      if (i > 0 && i < n - 1) {
        const dt = this.t[i + 1] - this.t[i - 1];
        this.mh[i] = limit((this.h[i + 1] - this.h[i - 1]) / dt, chord(i - 1, this.h), chord(i, this.h));
        if (sp === 0) continue;
        this.mx[i] = (this.x[i + 1] - this.x[i - 1]) / dt; this.mz[i] = (this.z[i + 1] - this.z[i - 1]) / dt;
        // keep the spline from overshooting: a tangent no longer than 2.5 x the shorter neighbouring chord speed
        const c0 = Math.hypot(chord(i - 1, this.x), chord(i - 1, this.z)), c1 = Math.hypot(chord(i, this.x), chord(i, this.z)), m = Math.hypot(this.mx[i], this.mz[i]), lim = 1.5 * Math.min(c0, c1);
        if (m > lim) { const k = m > 0 ? lim / m : 0; this.mx[i] *= k; this.mz[i] *= k; }
      } else if (sp > 0 && n > 1) { // a ship already under way at the first knot / still under way at the last
        const j = i === 0 ? 0 : n - 2; this.mx[i] = chord(j, this.x); this.mz[i] = chord(j, this.z);
      }
      if (knots[i].straight) { // sliding clear of a berth: moving along the ship's own heading, not turning yet
        const v = (sp || 2) * KT * (knots[i].astern ? -1 : 1), hr = knots[i].headingDeg * DEG;
        this.mx[i] = Math.sin(hr) * v; this.mz[i] = -Math.cos(hr) * v; this.mh[i] = 0;
      }
    }
    this.t0 = this.t[0]; this.t1 = this.t[n - 1];
  }
  /** out: { x, z, heading, vx, vz, depth } */
  at(t, out) {
    const n = this.n; let i = seg(this.t, t);
    if (i < 0 || n === 1) { out.x = this.x[0]; out.z = this.z[0]; out.heading = this.h[0]; out.vx = out.vz = 0; out.depth = this.d[0]; return out; }
    if (i >= n - 1) { out.x = this.x[n - 1]; out.z = this.z[n - 1]; out.heading = this.h[n - 1]; out.vx = out.vz = 0; out.depth = this.d[n - 1]; return out; }
    const dt = this.t[i + 1] - this.t[i], u = (t - this.t[i]) / dt, u2 = u * u, u3 = u2 * u;
    const a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = -2 * u3 + 3 * u2, d = u3 - u2;
    const da = (6 * u2 - 6 * u) / dt, db = 3 * u2 - 4 * u + 1, dc = -da, dd = 3 * u2 - 2 * u;
    out.x = a * this.x[i] + b * dt * this.mx[i] + c * this.x[i + 1] + d * dt * this.mx[i + 1];
    out.z = a * this.z[i] + b * dt * this.mz[i] + c * this.z[i + 1] + d * dt * this.mz[i + 1];
    out.vx = da * this.x[i] + db * this.mx[i] + dc * this.x[i + 1] + dd * this.mx[i + 1];
    out.vz = da * this.z[i] + db * this.mz[i] + dc * this.z[i + 1] + dd * this.mz[i + 1];
    out.heading = a * this.h[i] + b * dt * this.mh[i] + c * this.h[i + 1] + d * dt * this.mh[i + 1];
    out.depth = mix(this.d[i], this.d[i + 1], u * u * (3 - 2 * u));
    return out;
  }
}
function limit(m, c0, c1) { if (c0 * c1 <= 0) return 0; const lim = 2.5 * Math.min(Math.abs(c0), Math.abs(c1)); return Math.abs(m) > lim ? Math.sign(m) * lim : m; }

/** keyed list / trim / sink (smoothstep between keys, held outside). */
class StateKeys {
  constructor(keys) { this.k = (keys || []).map((k) => ({ t: tnum(k.t), list: k.listDeg || 0, trim: k.trimDeg || 0, sink: k.sinkM || 0 })); this.ts = this.k.map((k) => k.t); }
  at(t, out) {
    const k = this.k, n = k.length; out.list = out.trim = out.sink = 0;
    if (!n) return out;
    const i = seg(this.ts, t);
    if (i < 0) { const a = k[0]; out.list = a.list; out.trim = a.trim; out.sink = a.sink; return out; }
    if (i >= n - 1) { const a = k[n - 1]; out.list = a.list; out.trim = a.trim; out.sink = a.sink; return out; }
    const a = k[i], b = k[i + 1], u = sstep(a.t, b.t, t);
    out.list = mix(a.list, b.list, u); out.trim = mix(a.trim, b.trim, u); out.sink = mix(a.sink, b.sink, u);
    return out;
  }
}
/** piecewise-linear [[t, v], ...] */
export function keyAt(keys, t) {
  if (!keys || !keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return mix(keys[i - 1][1], keys[i][1], (t - keys[i - 1][0]) / Math.max(1e-6, keys[i][0] - keys[i - 1][0]));
  return keys[keys.length - 1][1];
}

/** The Kido Butai guide track: legs between knots at the knot's course; corners rounded; all ships turn together. */
function makeForce(kb) {
  const K = kb.track.map((k) => ({ ...k, t: tnum(k.t) })), ts = K.map((k) => k.t), W = 75, TURN = 110;
  const lin = (t, out) => {
    const i = seg(ts, t);
    if (i < 0) return out.set(K[0].x, 0, K[0].z);
    if (i >= K.length - 1) { const a = K[K.length - 1]; return out.set(a.x, 0, a.z); }
    const a = K[i], b = K[i + 1], u = (t - a.t) / (b.t - a.t); return out.set(mix(a.x, b.x, u), 0, mix(a.z, b.z, u));
  };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _r = new THREE.Vector3(), _br = [];
  // corners rounded by a triangle kernel of half-width A (exact: Simpson on every piece where the legs and the kernel are both
  // linear).  The result is C2, so the decks under parked aircraft never jerk; A = 1.5 W keeps the old 0.25 / 0.5 / 0.25 taps'
  // first moment (corner apexes unchanged), and on straight legs it returns the legs exactly.  (Until the sa3 round the taps
  // themselves were used: C0 only, a 10 m/s velocity step - 25 g on deck - at 05:50:00 and 07:05:00.)
  const A = 1.5 * W, kern = (s, t) => Math.max(0, 1 - Math.abs(s - t) / A) / A;
  const centre = (t, out = new THREE.Vector3()) => {
    const br = _br; br.length = 0; br.push(t - A, t, t + A);
    for (let i = Math.max(0, seg(ts, t - A) + 1); i < ts.length && ts[i] < t + A; i++) if (ts[i] > t - A && ts[i] !== t) br.push(ts[i]);
    br.sort((x, y) => x - y);
    lin(t, _r); let sx = 0, sz = 0;
    for (let j = 1; j < br.length; j++) {
      const s0 = br[j - 1], s1 = br[j], h = s1 - s0; if (h <= 0) continue;
      const sm = 0.5 * (s0 + s1), g0 = kern(s0, t), gm = kern(sm, t), g1 = kern(s1, t);
      lin(s0, _a); sx += h / 6 * (_a.x - _r.x) * g0; sz += h / 6 * (_a.z - _r.z) * g0;
      lin(sm, _a); sx += h / 6 * 4 * (_a.x - _r.x) * gm; sz += h / 6 * 4 * (_a.z - _r.z) * gm;
      lin(s1, _a); sx += h / 6 * (_a.x - _r.x) * g1; sz += h / 6 * (_a.z - _r.z) * g1;
    }
    return out.set(_r.x + sx, 0, _r.z + sz);
  };
  const velocity = (t, out = new THREE.Vector3()) => { centre(t + 1, out); centre(t - 1, _b); return out.sub(_b).multiplyScalar(0.5); };
  const course = (t) => {
    const i = Math.max(0, Math.min(K.length - 1, seg(ts, t + TURN)));
    const cur = K[i].courseDeg ?? 180, prev = i > 0 ? (K[i - 1].courseDeg ?? cur) : cur;
    return prev + angDiff(prev, cur) * sstep(-TURN, TURN, t - K[i].t);
  };
  return { knots: K, guide: kb.guide, baseCourseDeg: kb.baseCourseDeg, centre, velocity, course, speed: (t) => velocity(t, _c).length(),
    event: (t) => { const i = seg(ts, t); return i < 0 ? null : K[i]; } };
}

/**
 * r5: the formation offsets (data: the LAUNCH disposition, ships 5-7 km apart) are drawn at CROSSING spacing - about 1.5 km between
 * the carriers (research/kido_butai.md, 'Crossing formation', low confidence) - until the evening of 6 December, and open out to the
 * launch box during the night run-in (interpolated: 18:00 -> 02:00).  A pure function of sim time.
 */
export const FORMATION_SPACING = { crossing: 0.21, from: T('1941-12-06 18:00'), to: T('1941-12-07 02:00') };
function formationScale(t) { const F = FORMATION_SPACING; return F.crossing + (1 - F.crossing) * sstep(F.from, F.to, t); }

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _tk = {}, _st = {};

function makeEntity(fleet, rec) {
  const L = rec.length, B = rec.beam, D = rec.draught, id = rec.id;
  const keys = new StateKeys(rec.state), track = rec.track && rec.track.length ? new KnotTrack(rec.track) : null;
  const ph = h01(id) * 100, sea = rec.seaway || null, cap = rec.capsize || null, fbd = nominalFreeboard(rec);
  const pitchT = 0.55 * Math.sqrt(L), rollT = 2.6 * Math.sqrt(B);
  const act = rec.active ? [tnum(rec.active[0]), tnum(rec.active[1])] : null;
  const groundedAt = rec.groundedAt != null ? tnum(rec.groundedAt) : Infinity;
  const P = { t: NaN, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, vx: 0, vz: 0, list: 0, trim: 0, sink: 0, depth: 0, q: new THREE.Quaternion(), p: new THREE.Vector3() };

  function pose(t) {
    if (P.t === t) return P;
    P.t = NaN; // guards re-entrancy through hosts
    let x = rec.x, z = rec.z, heading = rec.headingDeg, vx = 0, vz = 0, depth = rec.depth || 0, y = 0;
    if (rec.formation && fleet.force) {
      fleet.force.centre(t, _v); const fk = formationScale(t); x = _v.x + rec.formation.dx * fk; z = _v.z + rec.formation.dz * fk;
      fleet.force.velocity(t, _v); vx = _v.x; vz = _v.z; heading = fleet.force.course(t - (rec.formation.lagS || 0));
    } else if (track) { track.at(t, _tk); x = _tk.x; z = _tk.z; heading = _tk.heading; vx = _tk.vx; vz = _tk.vz; depth = _tk.depth; }
    keys.at(t, _st);
    let list = _st.list, trim = _st.trim, sink = _st.sink, xs = 0;
    // dry dock: the keel rests on the blocks until the water in the dock would float the ship
    if (rec.mooring && rec.mooring.dock && fleet.dockById[rec.mooring.dock]) {
      const dk = fleet.dockById[rec.mooring.dock], w = fleet.options.dockDry ? keyAt(dk._water, t) : 0;
      const keel = Math.max(dk.floorY + dk.blocksM, w - D);
      sink += -(keel + D);
    }
    let pitch = -trim, roll = list;
    if (sea) { // seaway: two beating sines per axis; beam seas roll the ship, head seas pitch it
      const rel = (sea.swellFromDeg - heading) * DEG, kr = 0.25 + 0.75 * Math.abs(Math.sin(rel)), kp = 0.3 + 0.7 * Math.abs(Math.cos(rel));
      // r7 note (g2-05): raising this envelope's floor (tried: 0.5) moves the deck-launched flight paths of the battle plan
      // (plan-check proximity error w1_hiryu_level_08/09 at 06:07:45) - the seaway stays as it was
      const g1 = 0.62 + 0.38 * Math.sin(t * 0.071 + ph), g2 = 0.62 + 0.38 * Math.sin(t * 0.053 + ph * 1.7);
      roll += sea.rollDeg * kr * g1 * Math.sin((t * 2 * Math.PI) / rollT + ph * 3);
      pitch += sea.pitchDeg * kp * g2 * Math.sin((t * 2 * Math.PI) / pitchT + ph * 5);
      y += sea.heaveM * g2 * Math.sin((t * 2 * Math.PI) / (pitchT * 1.12) + ph * 7 + 1.1);
    }
    const a = Math.abs(list);
    if (cap && a > 1e-3) { // capsize: float -> settle with `showM` of hull left above water
      const ar = a * DEG, s = Math.sin(ar), c = Math.cos(ar), hb = B / 2;
      // highest point of the rolled hull section: the deck-edge corners and the rounded bilge (a superellipse of exponent 4
      // between the keel and the turn of the bilge - the square corner of the bounding box sat the wrecks 2-3 m too low)
      let yHigh = Math.max(fbd * c + hb * s, fbd * c - hb * s, -D * c);
      for (let i = 1; i < 8; i++) { const th = (i / 8) * Math.PI / 2, yb = -D * c * Math.sqrt(Math.sin(th)) + hb * s * Math.sqrt(Math.cos(th)); if (yb > yHigh) yHigh = yb; }
      const k = sstep(55, 115, a);
      y += mix(-sink, cap.showM - yHigh, k);
      xs = Math.sign(list) * (cap.shiftM || 0) * sstep(15, 110, a);
    } else y -= sink;
    y -= depth;
    if (rec.attach && fleet.byId.get(rec.attach.to)) { // ride in the host's frame
      const host = fleet.byId.get(rec.attach.to), hp = host._pose(t), l = rec.attach.local;
      P.p.set(l[0] + xs, l[1] + y, l[2]).applyQuaternion(hp.q).add(hp.p);
      attitudeQuat(rec.attach.headingOffset || 0, pitch, roll, _q); P.q.copy(hp.q).multiply(_q);
      heading = hp.heading + (rec.attach.headingOffset || 0); vx = hp.vx; vz = hp.vz;
    } else {
      attitudeQuat(heading, pitch, roll, P.q);
      const hr = heading * DEG; // lateral shift is along ship +X (starboard): (cos h, sin h) in (x, z)
      P.p.set(x + Math.cos(hr) * xs, y + (rec.y || 0), z + Math.sin(hr) * xs);
    }
    P.x = P.p.x; P.y = P.p.y; P.z = P.p.z; P.heading = ((heading % 360) + 360) % 360; P.pitch = pitch; P.roll = roll; P.vx = vx; P.vz = vz;
    P.list = list; P.trim = trim; P.sink = -(P.p.y - (rec.y || 0)) ; P.depth = depth; P.t = t;
    return P;
  }

  const e = {
    id, kind: 'ship', side: rec.side, name: rec.name, class: rec.className || rec.classId, classId: rec.classId, type: rec.type, hull: rec.hull || null,
    length: L, beam: B, draught: D, radius: Math.max(15, L * 0.6), rec, model: null, anchors: fallbackAnchors(rec),
    info: { ...(rec.info || {}), hull: rec.hull, type: rec.typeName || rec.type, class: rec.className, berth: rec.berth, crew: rec.crew ?? null, casualties: rec.casualties || null, fate: rec.fate || null, confidence: rec.confidence, basis: rec.basis },
    _pose: pose,
    getPosition: (t, out = new THREE.Vector3()) => out.copy(pose(t).p),
    getQuaternion: (t, out = new THREE.Quaternion()) => out.copy(pose(t).q),
    getVelocity: (t, out = new THREE.Vector3()) => { const p = pose(t); return out.set(p.vx, 0, p.vz); },
    isActive: (t) => (!act || (t >= act[0] && t <= act[1])) && pose(t).depth < 6,
    state: (t) => {
      const p = pose(t), sp = Math.hypot(p.vx, p.vz), a = Math.abs(p.list);
      const capsized = cap ? sstep(40, 100, a) : 0;
      return { heading: p.heading, speed: sp, speedKn: sp / KT, list: p.list, trim: p.trim, sink: p.sink, capsized, afloat: t < groundedAt && capsized < 0.5, underway: sp > 0.15,
        pitch: p.pitch, roll: p.roll, depth: p.depth, submerged: p.depth > 1.2, aa: keyAt(e.aaKeys, t) };
    },
    localToWorld: (t, l, out = new THREE.Vector3()) => { const p = pose(t); return out.set(l[0], l[1], l[2]).applyQuaternion(p.q).add(p.p); },
    /** world point -> model space at time t (for hit placement / tests) */
    worldToLocal: (t, w, out = new THREE.Vector3()) => { const p = pose(t); return out.copy(w).sub(p.p).applyQuaternion(_q2.copy(p.q).invert()); },
    aaKeys: (rec.aa || []).map((k) => [tnum(k[0]), k[1]]),
    track, moves: !!(track || rec.formation || rec.attach),
    /** times at which the ship's motion or state changes (for sampling in checks) */
    span: () => [track ? track.t0 : null, track ? track.t1 : null],
  };
  void _e;
  return e;
}

/**
 * Build the fleet.
 * @param {object} app   the App or createNodeApp(): uses app.loadJSON, app.registry
 * @param {object} [o]   { data (parsed ships.json), register = true, dockDry = true }
 */
export async function createFleet(app, o = {}) {
  const data = o.data || await app.loadJSON('data/ships.json');
  const fleet = {
    data, options: { dockDry: o.dockDry !== false }, ships: [], byId: new Map(), docks: data.docks || [], dockById: {}, berths: data.berths || [], places: data.places || [],
    voyageTrack: (data.voyageTrack || []).map((v) => ({ ...v, t: tnum(v.t) })), force: null, fires: [], aaSites: [], hits: [], notInScene: [],
  };
  for (const d of fleet.docks) { d._water = (d.water || []).map((k) => [tnum(k[0]), k[1]]); fleet.dockById[d.id] = d; }
  if (data.kidoButai) fleet.force = makeForce(data.kidoButai);
  for (const rec of data.ships) {
    if (rec.inScene === false) { fleet.notInScene.push(rec); continue; }
    const e = makeEntity(fleet, rec); fleet.ships.push(e); fleet.byId.set(e.id, e);
  }
  fleet.getShip = (id) => fleet.byId.get(id) || null;
  fleet.list = (side) => (side ? fleet.ships.filter((s) => s.side === side) : fleet.ships.slice());
  fleet.berth = (id) => fleet.berths.find((b) => b.id === id) || null;
  /** water level (y) inside a dock at t */
  fleet.dockWater = (id, t) => { const d = fleet.dockById[id]; return d ? (fleet.options.dockDry ? keyAt(d._water, t) : 0) : 0; };
  fleet.setAnchors = (id, anchors) => { const e = fleet.byId.get(id); if (e && anchors) e.anchors = anchors; };
  fleet.buildLists = () => buildLists(fleet);
  buildLists(fleet);
  if (o.register !== false && app.registry) {
    for (const e of fleet.ships) app.registry.add(e);
    // survey reference points (Ford Island's tips, the Kuahua corner, the entrance buoys) stay data: they are not places to label
    for (const p of fleet.places) if (!p.survey && !app.registry.has(p.id)) app.registry.addPlace(p.id, p.name, p.lat, p.lon, 0, { info: p.info || {}, side: p.side || null });
  }
  return fleet;
}

const AA_RATE = { '5in': 0.22, '4in': 0.2, '3in': 0.3, '1.1in': 8, '.50': 9, '.30': 8, rifle: 0.5 };
const AA_RANK = { '5in': 5, '3in': 4, '1.1in': 3, '.50': 2, '.30': 1, '4in': 0 };

/** fires, AA sites and hits in the shapes the battle plan expects (ARCHITECTURE section 7). */
function buildLists(fleet) {
  const fires = [], aaSites = [], hits = [];
  for (const f of fleet.data.fires || []) fires.push({ ...f, t0: tnum(f.t0), t1: tnum(f.t1), intensity: (f.intensity || []).map((k) => [tnum(k[0]), k[1]]) });
  for (const e of fleet.ships) {
    const rec = e.rec;
    (rec.fires || []).forEach((f, i) => fires.push({ id: `fire_${e.id}_${i + 1}`, t0: tnum(f.t0), t1: tnum(f.t1), attach: e.id, local: f.local, kind: f.kind || 'ship', radius: f.radius,
      intensity: (f.intensity || []).map((k) => [tnum(k[0]), k[1]]), smoke: f.smoke, plume: f.plume, note: f.note }));
    (rec.hits || []).forEach((h, i) => {
      const t = tnum(h.t), pos = e.localToWorld(t, h.local).toArray().map((v) => +v.toFixed(2));
      hits.push({ id: `hit_${e.id}_${i + 1}`, t, kind: h.kind, targetId: e.id, side: h.side, local: h.local, pos, size: h.size, surface: h.kind === 'near_miss' ? 'water' : 'ship', note: h.note, confidence: h.confidence, by: h.by });
    });
    if (e.aaKeys.length && e.aaKeys.some((k) => k[1] > 0)) {
      // at most six sites per ship: the heaviest guns first, spread along the ship
      const guns = (e.anchors.aa || []).filter((g) => AA_RANK[g.caliber] > 0).slice().sort((a, b) => AA_RANK[b.caliber] - AA_RANK[a.caliber] || a.pos[2] - b.pos[2]);
      const pick = guns.length <= 6 ? guns : Array.from({ length: 6 }, (_, i) => guns[Math.floor((i + 0.5) * guns.length / 6)]);
      pick.forEach((g, i) => aaSites.push({ id: `aa_${e.id}_${i + 1}`, attach: e.id, local: g.pos, caliber: g.caliber, activity: e.aaKeys, rate: (AA_RATE[g.caliber] || 1) * Math.max(1, guns.length / pick.length) }));
    }
  }
  hits.sort((a, b) => a.t - b.t);
  fleet.fires = fires; fleet.aaSites = aaSites; fleet.hits = hits;
  return fleet;
}

// ---- geometry helpers shared by the checks and the renderer ---------------------------------------------
/** hull sample pattern [along / L, across / B] used by the in-water checks (centre-line, quarters, shoulders) */
export const HULL_SAMPLES = [[0, 0], [0.46, 0], [-0.46, 0], [0.25, 0.42], [0.25, -0.42], [-0.25, 0.42], [-0.25, -0.42], [0, 0.46], [0, -0.46], [0.38, 0.25], [0.38, -0.25], [-0.38, 0.25], [-0.38, -0.25]];
/** corner points of the hull footprint (waterline rectangle, shrunk by `inset` m) at time t: [[x, z] x 4] bow-port, bow-stbd, stern-stbd, stern-port */
export function footprint(e, t, inset = 0, out = []) {
  const p = e._pose(t), hr = p.heading * DEG, fx = Math.sin(hr), fz = -Math.cos(hr), rx = Math.cos(hr), rz = Math.sin(hr), hl = e.length / 2 - inset, hb = e.beam / 2 - inset;
  out[0] = [p.x + fx * hl - rx * hb, p.z + fz * hl - rz * hb]; out[1] = [p.x + fx * hl + rx * hb, p.z + fz * hl + rz * hb];
  out[2] = [p.x - fx * hl + rx * hb, p.z - fz * hl + rz * hb]; out[3] = [p.x - fx * hl - rx * hb, p.z - fz * hl - rz * hb];
  return out;
}
/** separating-axis test of two convex quads [[x, z] x 4] */
export function quadsOverlap(A, B) {
  for (const Q of [A, B]) for (let i = 0; i < 4; i++) {
    const ax = Q[(i + 1) % 4][1] - Q[i][1], az = -(Q[(i + 1) % 4][0] - Q[i][0]);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of A) { const d = p[0] * ax + p[1] * az; if (d < a0) a0 = d; if (d > a1) a1 = d; }
    for (const p of B) { const d = p[0] * ax + p[1] * az; if (d < b0) b0 = d; if (d > b1) b1 = d; }
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}
