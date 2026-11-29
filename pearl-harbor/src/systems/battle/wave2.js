// Second attack wave (167 aircraft, 07:15 launch - 08:54 attack order - recovery 11:15 to 12:15).
//
//   export async function build(app, plan, kit)      builder module of the battle system (see index.js)
//
// Every aircraft is an individual Flight:  deck -> take-off -> form-up orbit -> cruise in formation -> its own attack
// (wave2_level.js / wave2_dive.js / wave2_fighter.js) -> egress -> rendezvous -> return -> holding -> recovery.
// The choreography parameters, the research routes and the loss table are in data/wave2.json (tools/w2-data.mjs).
//
// Formation flying uses "guides": Flight paths that are built but never added to the plan (the lead aircraft of a
// unit can be lost, the guide cannot).  A member holds [right, up] of its slot beside the guide's path and flies the
// "back" part of the slot as a time lag, so that deep formations follow the track through turns instead of swinging.
//
// plan.wave2 (summary for the other builders, the director and tools/wave2-check.mjs):
//   { groups, launch, jobs, level, strafes, losses, handoff, damaged, undeliverable, guides }
// Renderer-free.
import * as THREE from 'three';
import * as geo from '../../core/geo.js';
import { T, fmtClock } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import * as formations from './formations.js';
import { perfOf, cruiseSpeed } from './perf.js';
import { hdgX, hdgZ, bearing, mod360 } from './flightkit_path.js';
import { buildLevel } from './wave2_level.js';
import { buildDive } from './wave2_dive.js';
import { buildFighters } from './wave2_fighter.js';

const TYPE_NAME = { a6m: "A6M2 'Zero'", d3a: "D3A1 'Val'", b5n: "B5N2 'Kate'" };
const SHORT = { fighter: 'ftr', dive_bomber: 'dive', level_bomber: 'level' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const _v = new THREE.Vector3();

/** Shared context of one build: helpers used by the wave2_* modules. */
function makeContext(app, plan, kit, cfg) {
  const W = {
    app, plan, kit, cfg, T, groups: [], members: [], handoff: [], lossLog: [], jobsLog: [], levelLog: [], strafeLog: [], notes: [], aborts: [],
    ships: app.getSystem ? app.getSystem('ships') : null,
    /** deterministic 0..1 per (id, key) */
    rnd: (id, k) => ((hashString(`${id}:${k}`) >>> 0) % 100003) / 100003,
    /** { lat, lon } | { x, z } -> { x, z } */
    xz: (p) => { if (p.lat != null) { const w = geo.toWorld(p.lat, p.lon, 0, _v); return { x: w.x, z: w.z }; } return { x: p.x, z: p.z }; },
    /** altitude kept at least `min` above the ground */
    alt: (x, z, alt, min = 150) => Math.max(alt, kit.ground(x, z) + min),
    carrier: (id) => (kit.hasEntity(id) ? kit.entity(id) : null),
    /** nearest point where the surface is water (water = true) or land, searching outward up to 2.5 km */
    near: (x, z, water = true) => {
      const ok = (px, pz) => (water ? kit.isWater(px, pz) && kit.floor(px, pz) < -1.5 : !kit.isWater(px, pz) && kit.floor(px, pz) > 0.5);
      if (!kit.h || ok(x, z)) return { x, z };
      for (let r = 40; r <= 2500; r += 40) { const n = Math.max(8, Math.round(r / 12)); for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832 + r, px = x + Math.sin(a) * r, pz = z - Math.cos(a) * r; if (ok(px, pz)) return { x: px, z: pz }; } }
      return { x, z };
    },
    /** take the pinned time only when the aircraft can make it, else undefined (= as soon as possible) */
    pin: (b, tWant, x, z, v = 80, extra = 24) => { const c = b.cursor(); return tWant - c.t >= Math.hypot(x - c.x, z - c.z) / v + extra ? tWant : undefined; },
  };
  /** route() that first runs straight on for a moment, so that a formation hanging on this path sees no kink where an orbit ends. */
  W.routeTo = (b, pts, o) => { const c = b.cursor(), d = 650; return b.route([{ x: c.x + hdgX(c.hdg) * d, z: c.z + hdgZ(c.hdg) * d, alt: c.y }, ...pts], o); };
  /**
   * Fly research waypoints [{ lat, lon, alt, t, hold }] with the builder: timed fly-by route; a waypoint flagged `hold`
   * becomes a left-hand holding orbit until the next waypoint's time (descending late when the next one is lower).
   * @param {function} tOf (wp, i) -> absolute time   @param {object} [o] holdRadius, altOff, angle (rad: where the orbit centre lies), exitTo: {x, z}
   */
  W.flyWps = (b, wps, tOf, o = {}) => {
    let batch = [];
    const flush = () => { if (batch.length) { W.routeTo(b, batch); batch = []; } };
    for (let i = 0; i < wps.length; i++) {
      const w = wps[i], p = W.xz(w), t = tOf(w, i), alt = W.alt(p.x, p.z, w.alt + (o.altOff || 0));
      let pin = w.free ? null : t;
      if (!batch.length) { const c = b.cursor(), d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 30 && Math.abs(t - c.t) < 2) continue; if (t - c.t < d / (b.vMax(alt) * 0.88) + 2) pin = null; }
      batch.push(pin != null ? { x: p.x, z: p.z, alt, t: pin } : { x: p.x, z: p.z, alt });
      if (w.hold && i + 1 < wps.length) {
        flush();
        const nx = wps[i + 1], pn = W.xz(nx), tn = tOf(nx, i + 1), r = o.holdRadius || 1500, a = o.angle || 0;
        const C = [p.x + r * Math.cos(a), p.z + r * Math.sin(a)], altN = W.alt(pn.x, pn.z, nx.alt + (o.altOff || 0));
        const same = Math.hypot(pn.x - p.x, pn.z - p.z) < 2 * r + 200;
        const after = same ? (wps[i + 2] ? W.xz(wps[i + 2]) : o.exitTo || null) : pn;
        const tExit = same ? tn : tn - Math.max(0, Math.hypot(pn.x - C[0], pn.z - C[1]) - r) / b.vCruise() - 4;
        const exitHeading = after ? bearing(C[0], C[1], after.x, after.z) : undefined;
        const drop = alt - altN, tDesc = drop > 250 ? drop / 11 + 25 : 0;
        if (tDesc > 0 && tExit - tDesc > b.t + 50) { b.orbit({ gentle: true, center: C, radius: r, alt, until: tExit - tDesc, dir: 'left' }); b.orbit({ gentle: true, center: C, radius: r, alt: altN + 150, until: tExit, dir: 'left', exitHeading }); }
        else if (tExit > b.t + 20) b.orbit({ gentle: true, center: C, radius: r, alt: same ? altN : alt, until: tExit, dir: 'left', exitHeading });
        if (same) i++;
      }
    }
    flush();
    return b;
  };
  /**
   * Be at a point at a time: late -> as soon as possible; early -> a dog-leg uses up the spare time (no dawdling below the stall).
   * @param {object} [o] heading (deg on arrival), v (m/s, default 82), side (+1 / -1: which way the dog-leg goes), maxOff (m), minAGL
   */
  W.arrive = (b, x, y, z, tWant, o = {}) => {
    const c = b.cursor(), d = Math.hypot(x - c.x, z - c.z), v = o.v || 82, avail = tWant - c.t;
    if (avail < d / (v * 1.12) + 8) return b.goto([x, y, z], { alt: y, heading: o.heading });
    if (avail * v > d * 1.18 + 300) {
      const half = (avail * v) / 2, h = Math.min(o.maxOff || 2600, Math.sqrt(Math.max(0, half * half - (d / 2) * (d / 2)))), s = o.side || 1;
      const mx = (c.x + x) / 2 - ((z - c.z) / (d || 1)) * h * s, mz = (c.z + z) / 2 + ((x - c.x) / (d || 1)) * h * s, my = W.alt(mx, mz, (c.y + y) / 2, o.minAGL || 120);
      b.goto([mx, my, mz], { alt: my });
    }
    return b.goto([x, y, z], { t: W.pin(b, tWant, x, z, v * 1.1, 5), alt: y, heading: o.heading });
  };
  /** Hold the member's slot on a guide until `until`; a straggler that cannot catch the guide runs it down at full speed first. */
  W.follow = (m, gd, until, o = {}) => {
    const b = m.b;
    // joining up after take-off: each aircraft comes in at its own height (18 m steps) and settles into the slot later,
    // so that consecutive aircraft closing on neighbouring slots do not fly through one another
    let slot = m.slot;
    if (o.first && m.tRelease != null) { const up = [m.slot[0], m.slot[1] + 18 * ((m.deckOrder % 4) - 1.5), 0]; slot = new kit.Track([[m.tRelease, up], [m.tRelease + 260, up], [m.tRelease + 340, m.slot.slice()]], 'smooth'); }   // (a Track: the kit takes a bare keyframe array for a fixed slot)
    delete o.first;
    b.followLeader(gd.f, slot, { lag: m.lag, until, ...o });
    if (b.t < until - 1 && until - b.t > 90) {
      gd.f.getPosition(Math.min(b.t + 240, until - 30), _v);
      b.goto([_v.x, _v.y, _v.z], { speed: b.vMax(_v.y) * 0.95, alt: _v.y });
      b.followLeader(gd.f, m.slot, { lag: m.lag, until, joinSpeed: b.vMax() * 0.97, ...o });
      W.notes.push(`${m.id}: joined its unit late, at ${fmtClock(b.t, true)}`);
    }
    return b.t >= until - 1;
  };
  return W;
}

// ---- groups and members -------------------------------------------------------------------------------------------------
function makeGroups(W) {
  const { cfg, plan, kit } = W, vRef = cfg.cruise.vRef;
  cfg.groups.forEach((gc, gi) => {
    const g = { ...gc, gi, members: [], guides: [], runs: [] };
    const slotsOf = () => {
      if (g.role === 'level_bomber') return g.chutai.map((n) => formations.chutai(n, { span: 15.5 })).flat();
      // dive bombers: divisions in column (a wide vic of divisions would have its wing men whipped round every turn of the guide)
      if (g.role === 'dive_bomber') return formations.diveBomberGroup(g.chutai, { arrangement: 'column', gap: 170 });
      return formations.fighterGroup(g.count);
    };
    const slots = slotsOf();
    const ids = [];
    let idx = 0;
    g.chutai.forEach((n, k) => {
      for (let p = 0; p < n; p++, idx++) {
        const num = g.firstNumber + idx, id = `w2_${g.carrier}_${SHORT[g.role]}_${String(num).padStart(2, '0')}`;
        const kn = g.known[idx] || {}, tail = kn.tail || `${g.tailPrefix}${String(g.tailStart + idx).padStart(2, '0')}`;
        const s = slots[idx];
        ids.push(id);
        W.members.push({
          id, g, idx, chutai: k, pos: p, tail, crew: kn.crew || null, slot: [s[0], s[1], 0], lag: Math.max(0, s[2]) / vRef, guideIndex: g.role === 'level_bomber' ? k : 0,
          name: `${TYPE_NAME[g.type]} ${tail}, ${cap(g.carrier)}${kn.crew ? ' - ' + kn.crew : ''}`, lost: null, b: null, back: null, joinFrom: null, tAttack: null, special: null,
        });
        g.members.push(W.members[W.members.length - 1]);
      }
    });
    g.leaderId = ids[0];
    plan.addGroup({ id: g.id, name: g.name, side: 'jp', wave: 2, role: g.role, unit: g.carrier, leaderId: ids[0], info: { leader: g.leader, count: g.count, planned: g.planned, basis: 'research/wave2.json', confidence: g.confidence } });
    W.groups.push(g);
  });
  for (const m of W.members) {
    m.b = kit.flight({ id: m.id, type: m.g.type, load: m.g.load, side: 'jp', role: m.g.role, tail: m.tail, name: m.name, unit: m.g.carrier, group: m.g.id, wave: 2, leader: m.idx ? m.g.leaderId : null,
      info: { crew: m.crew, chutai: m.chutai + 1, tailBasis: (m.g.known[m.idx] || {}).tail ? 'research' : 'interpolated' } });
  }
}

// ---- guides ------------------------------------------------------------------------------------------------------------
function guideOut(W, g, k) {
  const { kit, cfg } = W, L = cfg.launch;
  const dA = g.chutaiDelayS ? g.chutaiDelayS[k] : 0, dC = k * cfg.cruise.columnGapS, sh = g.timeShiftS || 0;
  const tOf = (w, i) => T(w.t) + sh + (i <= g.deployIndex ? dC : dA);
  // form-up orbit: ahead and to port of the unit's own carrier (the research's common departure point is honoured in time only:
  // the carriers of the ships system steam up to 14 km apart), left-hand, each unit on its own radius and height
  const tDep = tOf(g.route[1], 1), E = W.carrier(g.carrier), ci = W.groups.filter((x) => x.carrier === g.carrier).indexOf(g);
  const cix = ci < 0 ? W.groups.filter((x) => x.carrier === g.carrier).length : ci;
  const R0 = L.orbitRadius + 380 * cix + 190 * k, alt0 = L.orbitAltBase + L.orbitAltStep * cix + 45 * k, v0 = cruiseSpeed(g.type, g.load) * 0.92;
  let C;
  if (E) { const p = E.getPosition(T(L.t0) + 300, new THREE.Vector3()), h = kit.entityHeading(E, T(L.t0) + 300); C = [p.x + hdgX(h) * 2600 + hdgX(h - 90) * (R0 + 500), p.z + hdgZ(h) * 2600 + hdgZ(h - 90) * (R0 + 500)]; }
  else { const dep = W.xz(g.route[1]); C = [dep.x + R0, dep.z]; }
  const first = W.xz(g.route[2]);
  const b = kit.flight({ id: `w2_guide_${g.id.slice(3)}_${k}`, type: g.type, load: g.load, side: 'jp', wave: 2, role: 'guide' })
    .startAt({ t: T(L.guideStart), pos: [C[0] + R0, alt0, C[1]], heading: 0, speed: v0 })
    .orbit({ center: C, radius: R0, alt: alt0, until: tDep, dir: 'left', exitHeading: bearing(C[0], C[1], first.x, first.z), speed: v0 });
  const keep = g.route.length - (g.dropLast || 0);
  W.flyWps(b, g.route.slice(2, keep).map((w, i) => (i + 2 < g.deployIndex ? { ...w, free: true } : w)), (w, i) => tOf(w, i + 2), { holdRadius: 1500 });
  return { b, f: b.f, dA, dC, k };
}

/** Egress waypoints -> rendezvous orbit -> the way home -> holding beside the carrier.  `from`: index into g.egress. */
function flyBack(W, g, gd, from) {
  const { cfg, kit } = W, eg = g.egress, last = eg.length - 1, b = gd.b;
  const iHold = eg.findIndex((e, i) => i >= from && e.hold && i + 1 < last + 1 && Math.abs(e.lat - cfg.rendezvous.lat) < 1e-3);
  const tOf = (w, i) => T(w.t) + (iHold >= 0 && i + from > iHold ? gd.dC : gd.dA);
  const E = W.carrier(g.carrier), tArr = T(g.recovery) - 150 + gd.dC, holdAlt = cfg.recovery.holdAlt + 70 * (g.gi % 4) + 25 * gd.k;
  let ap;
  if (E) { const p = E.getPosition(tArr, new THREE.Vector3()), h = kit.entityHeading(E, tArr); ap = { x: p.x - hdgX(h) * 3200 + hdgX(h - 90) * 1800, z: p.z - hdgZ(h) * 3200 + hdgZ(h - 90) * 1800 }; }
  else ap = W.xz(eg[last]);
  // A first egress leg too short for its (modelled, low-confidence) time was flown at the speed floor: Shokaku's Kaneohe
  // divisions braked from 130 to 80 kn in six seconds after their runs, and the inside of each vee fell below the stall in
  // the turn that followed.  The spare time is now flown off in a wide left-hand dog-leg at about cruise (the dossier: "turns
  // left over Kailua Bay"), arriving on the waypoint at its time and on course for the next one.
  let first = from;
  const w0 = eg[from];
  if (!W.plan.raw && w0 && w0.t != null && !w0.hold && from + 1 < last && b.c && b.c.on === 'air') {
    const c = b.cursor(), p = W.xz(w0), tW = tOf(w0, 0), vC = cruiseSpeed(g.type, null) * 0.9, d = Math.hypot(p.x - c.x, p.z - c.z);
    if (tW - c.t > 60 && d / (tW - c.t) < 0.7 * vC) {
      const nx = W.xz(eg[from + 1]), alt = W.alt(p.x, p.z, w0.alt + 60 * (g.gi % 5) + 45 * gd.k);
      W.arrive(b, p.x, alt, p.z, tW, { v: 0.85 * vC, side: -1, heading: bearing(p.x, p.z, nx.x, nx.z) });
      first = from + 1;
      W.notes.push(`${b.id}: ${Math.round(tW - c.t - d / vC)} s to spare after the run, flown off in a left-hand dog-leg before ${fmtClock(tW, true)}`);
    }
  }
  W.flyWps(b, eg.slice(first, last), (w, i) => tOf(w, i + first - from), { holdRadius: cfg.rendezvous.radius + 260 * gd.k, altOff: 60 * (g.gi % 5) + 45 * gd.k, angle: g.gi * 0.9, exitTo: ap });
  W.routeTo(b, [{ x: ap.x, z: ap.z, alt: holdAlt, t: tArr }]);
  gd.tArr = tArr; gd.holdAlt = holdAlt;
  return gd;
}
function holdBeside(W, g, gd, tEnd) {
  const { cfg, kit } = W, b = gd.b, E = W.carrier(g.carrier), R = cfg.recovery.holdRadius + 250 * (g.gi % 3);
  for (let t = b.t; t < tEnd - 5;) {
    const t2 = Math.min(tEnd, t + 300), tm = 0.5 * (t + t2);
    let C;
    if (E) { const p = E.getPosition(tm, new THREE.Vector3()), h = kit.entityHeading(E, tm); C = [p.x + hdgX(h - 90) * (R + 700) - hdgX(h) * 600, p.z + hdgZ(h - 90) * (R + 700) - hdgZ(h) * 600]; }
    else { const c = b.cursor(); C = [c.x + R, c.z]; }
    b.orbit({ gentle: true, center: C, radius: R, alt: gd.holdAlt, until: t2, dir: 'left' });
    t = t2;
  }
}
function guideBack(W, g) {
  const { kit, cfg } = W, eg = g.egress, i0 = g.backFrom, w0 = eg[i0], p0 = W.xz(w0), v0 = cruiseSpeed(g.type, null) * 0.9;
  const b = kit.flight({ id: `w2_guide_back_${g.id.slice(3)}`, type: g.type, load: null, side: 'jp', wave: 2, role: 'guide' });
  const gd = { b, f: b.f, dA: 0, dC: 0, k: 0 };
  const atRdv = Math.abs(w0.lat - cfg.rendezvous.lat) < 1e-3;
  const r = atRdv ? cfg.rendezvous.radius : 1500, a = g.gi * 0.9, alt = W.alt(p0.x, p0.z, w0.alt + (atRdv ? 60 * (g.gi % 5) : 0));
  let from = i0;
  if (g.backHoldFrom) {
    const C = [p0.x + r * Math.cos(a), p0.z + r * Math.sin(a)], nx = eg[i0 + 1], same = w0.hold && nx && Math.hypot(W.xz(nx).x - p0.x, W.xz(nx).z - p0.z) < 2 * r + 200;
    const until = T(same ? nx.t : w0.t), to = W.xz(same ? eg[Math.min(i0 + 2, eg.length - 1)] : nx);
    b.startAt({ t: T(g.backHoldFrom), pos: [C[0] + r, alt, C[1]], heading: 0, speed: v0 }).orbit({ center: C, radius: r, alt, until, dir: 'left', exitHeading: bearing(C[0], C[1], to.x, to.z), speed: v0 });
    from = same ? i0 + 2 : i0 + 1;
  } else {
    const nx = W.xz(eg[i0 + 1]), h = bearing(p0.x, p0.z, nx.x, nx.z);
    b.startAt({ t: T(w0.t) - 40, pos: [p0.x - hdgX(h) * 40 * v0, alt, p0.z - hdgZ(h) * 40 * v0], heading: h, speed: v0 });
  }
  return flyBack(W, g, gd, from);
}

// ---- launch ---------------------------------------------------------------------------------------------------------------
async function launch(W, ops) {
  const { cfg, kit } = W, L = cfg.launch, t0 = T(L.t0), out = [];
  const carriers = [...new Set(W.groups.map((g) => g.carrier))];
  for (const cid of carriers) {
    const list = W.members.filter((m) => m.g.carrier === cid).sort((a, b) => (a.g.role === 'fighter' ? 0 : 1) - (b.g.role === 'fighter' ? 0 : 1) || a.g.gi - b.g.gi || a.idx - b.idx);
    const E = W.carrier(cid), n = list.length, iv = clamp((T(L.lastBy) - t0) / Math.max(1, n - 1), L.intervalS[0], L.intervalS[1]);
    let viaOps = false;
    if (E && ops && typeof ops.launchSequence === 'function') {
      // the deck-operations helper shared with the first wave: its deck spots, its release rhythm
      // the aircraft that did not get off (research: one D3A1 each on Kaga, Soryu and Hiryu, one A6M2 on Hiryu) are ranged at the
      // after end of the deck load, run their engines with the rest and are left behind; struck below when the deck is clear
      const TYPE = { D3A1: ['d3a', 'bomb250', 'dive'], A6M2: ['a6m', null, 'ftr'], B5N2: ['b5n', 'bomb250', 'level'] };
      const ab = [];
      for (const a of (cfg.meta.researchTotals && cfg.meta.researchTotals.aborts) || cfg.aborts || []) {
        if (a.carrier !== cid || !TYPE[a.type]) continue;
        for (let k = 0; k < (a.count || 1); k++) {
          const [type, load, short] = TYPE[a.type], id = `w2_${cid}_${short}_abort${k ? '_' + (k + 1) : ''}`;
          ab.push(kit.flight({ id, type, load, side: 'jp', role: 'abort', unit: cid, group: null, wave: null, name: `${TYPE_NAME[type]}, ${cap(cid)} - did not take off (engine trouble)`,
            info: { wave: 2, abort: true, basis: 'research/wave2.json aborts (which aircraft and why: interpolated)', confidence: 'low' } }));
        }
      }
      const seq = ops.launchSequence(kit, cid, [...list.map((m) => ({ b: m.b })), ...ab.map((b) => ({ b, abort: true }))], { tStart: t0, interval: L.intervalByType, from: T(L.deckFrom), warmup: L.warmupS });
      seq.forEach((s, i) => { if (i < n) { list[i].tRelease = s.tRelease; list[i].deckOrder = i; } });
      const tLast = Math.max(...seq.filter((s) => s.tRelease != null).map((s) => s.tRelease));
      ab.forEach((b, k) => {
        try {
          b.f._throttle.ramp(tLast - 780, tLast - 760, 0.2); b.event('abort', { ship: cid, note: 'engine trouble on the run-up: not launched' }, tLast - 120 - 40 * k); b.shutdown(tLast - 120 - 40 * k);
          b.build({ until: tLast + 540 + 60 * k });
          W.aborts.push({ flight: b.f.id, carrier: cid, type: b.f.type, t: tLast - 120 - 40 * k, struckBelow: tLast + 540 + 60 * k });
        } catch (e) { W.notes.push(`abort on ${cid} not shown: ${e.message}`); }
      });
      viaOps = seq.length === n + ab.length;
    }
    if (!viaOps) {
      const spots = E ? formations.deckPark(kit.deckOf(E), list.map((m) => perfOf(m.g.type).length), { cols: kit.deckOf(E).xMax - kit.deckOf(E).xMin >= 24 ? 3 : 2 }) : null;
      list.forEach((m, i) => {
        const tRel = t0 + i * iv;
        m.tRelease = tRel; m.deckOrder = i;
        if (E) m.b.onDeck(E, spots[i].spot, { from: T(L.deckFrom) + (n - 1 - i) * L.deckStaggerS, warmup: L.warmupS }).carrierTakeoff(E, tRel);
        else { const p = W.xz(m.g.route[0]); m.b.startAt({ t: tRel + 30, pos: [p.x + 300 * i, 150, p.z - 40 * i], heading: 70, speed: cruiseSpeed(m.g.type, m.g.load) * 0.85 }); }
      });
    }
    out.push({ carrier: cid, aircraft: n, first: t0, last: list[n - 1].tRelease, intervalS: (list[n - 1].tRelease - t0) / Math.max(1, n - 1), onDeck: !!E, fleetops: viaOps });
  }
  return out;
}

// ---- recovery ----------------------------------------------------------------------------------------------------------------
function recover(W, ops) {
  const { cfg, kit } = W, Rc = cfg.recovery, out = [];
  const carriers = [...new Set(W.groups.map((g) => g.carrier))];
  for (const cid of carriers) {
    const E = W.carrier(cid);
    const q = W.members.filter((m) => m.g.carrier === cid && !m.lost).sort((a, b) => a.back.tArr - b.back.tArr || a.g.gi - b.g.gi || a.idx - b.idx);
    let prev = -Infinity, first = null, n = 0;
    const deck = E ? kit.deckOf(E) : null;
    for (const m of q) {
      const gd = m.back, b = m.b;
      if (m.special && m.special.kind === 'leave') { m.special.run(m, gd); continue; }
      const useOps = E && ops && typeof ops.recover === 'function';
      if (useOps && typeof ops.queueOf === 'function') prev = Math.max(prev, ops.queueOf(W.plan, cid));   // behind the first wave's last trap on this deck
      const want = Math.max(gd.tArr + Rc.patternS + 15, prev + Rc.intervalS);
      const tBreak = Math.min(want - Rc.patternS, gd.f.t1 - 1);
      if (m.joinFrom != null) b.followLeader(gd.f, m.slot, { lag: m.lag, from: m.joinFrom, until: tBreak, exitDrop: 34 });
      else if (b.t < tBreak - 30) b.followLeader(gd.f, [m.slot[0], m.slot[1] + 14 * ((m.idx % 4) - 1.5), 0], { lag: m.lag, until: tBreak, phase: 'egress', exitDrop: 14 * ((m.idx % 4) - 1.5) + 21 + 34 });      // leaves for the landing pattern underneath the formation   // looser on the way home: stepped in height
      if (useOps) {
        const r = ops.recover(kit, cid, [b], { interval: Rc.intervalS });
        if (r.length) { prev = r[0].tTouchdown; if (first == null) first = prev; n++; m.tLanded = prev; }
      } else if (E) {
        const tTd = Math.max(b.earliestCarrierLanding(E), prev + Rc.intervalS);
        const zf = deck.zMin + 16 + 13 * (n % 3), xf = (n % 3 - 1) * Math.min(5, (deck.xMax - deck.xMin) * 0.2);
        b.carrierLanding(E, tTd, { spot: [xf, deck.y, zf], until: tTd + Rc.deckClearS });
        prev = tTd; if (first == null) first = tTd; n++;
        m.tLanded = tTd;
      }
      b.f.leader = m.idx ? m.g.leaderId : null;
      m.flight = b.build();
    }
    out.push({ carrier: cid, recovered: n, first, last: prev });
  }
  return out;
}

// ---- battle damage on aircraft that came back --------------------------------------------------------------------------------
function markDamaged(W) {
  const { cfg } = W, D = cfg.damaged, by = cfg.meta.researchTotals.damaged.traditionalByType, tot = by.A6M2 + by.D3A1 + by.B5N2;
  const share = { a6m: by.A6M2 / tot, d3a: by.D3A1 / tot, b5n: by.B5N2 / tot }, out = [];
  for (const type of ['a6m', 'd3a', 'b5n']) {
    const pool = W.members.filter((m) => m.g.type === type && !m.lost && !(m.special && m.special.damaged)).sort((a, b) => W.rnd(a.id, 'dmg') - W.rnd(b.id, 'dmg'));
    const n = Math.min(pool.length, Math.round(D.count * share[type]) - W.members.filter((m) => m.g.type === type && m.special && m.special.damaged && !m.lost).length);
    for (let i = 0; i < n; i++) {
      const m = pool[i], heavy = W.rnd(m.id, 'heavy') < D.heavyShare, t = (m.tAttack || T('09:05')) + 2 + 25 * W.rnd(m.id, 'dt');
      if (heavy) { m.b.damage({ t, smoke: 0.28 + 0.3 * W.rnd(m.id, 's'), fire: 0, ramp: 3 }); m.b.damage({ t: t + 240 + 400 * W.rnd(m.id, 'd2'), smoke: 0.12, fire: 0, ramp: 60 }); }
      else m.b.damage({ t, smoke: 0.05 + 0.08 * W.rnd(m.id, 's'), fire: 0, ramp: 4 });
      out.push({ flight: m.id, t, heavy });
    }
  }
  return out;
}

/** Build the second wave.  Signature shared by all builder modules. */
export async function build(app, plan, kit) {
  const cfg = await app.loadJSON('data/wave2.json');
  const W = makeContext(app, plan, kit, cfg);
  let ops = null;
  try { ops = await import('./fleetops.js'); } catch (e) { ops = null; }   // the first-wave agent's deck-operations helper, when it exists
  try { const ins = await app.loadJSON('data/installations.json'); W.buildings = (ins.targets || []).filter((b) => b.length > 0 && b.width > 0 && b.height > 2); } catch (e) { W.buildings = []; }
  W.hits = W.ships && W.ships.hits ? W.ships.hits : [];

  makeGroups(W);
  // guides out: one per group (one per nine-plane division for the level bombers)
  for (const g of W.groups) {
    const n = g.role === 'level_bomber' ? g.chutai.length : 1;
    for (let k = 0; k < n; k++) g.guides.push(guideOut(W, g, k));
    for (const m of g.members) m.guide = g.guides[m.guideIndex];
  }
  const launched = await launch(W, ops);
  for (const g of W.groups) {
    if (g.role === 'level_bomber') buildLevel(W, g, flyBack);
    else if (g.role === 'dive_bomber') buildDive(W, g);
    else buildFighters(W, g);
  }
  // guides back for the units whose aircraft attack singly, then holding for everyone until the last landing
  for (const g of W.groups) if (g.role !== 'level_bomber') { g.back = guideBack(W, g); for (const m of g.members) m.back = g.back; }
  for (const cid of new Set(W.groups.map((g) => g.carrier))) {
    const gs = W.groups.filter((g) => g.carrier === cid), all = gs.flatMap((g) => (g.role === 'level_bomber' ? g.guides : [g.back]));
    const tEnd = Math.max(...all.map((d) => d.tArr)) + (W.members.filter((m) => m.g.carrier === cid).length + 4) * cfg.recovery.intervalS + cfg.recovery.patternS + 300;
    for (const g of gs) for (const d of g.role === 'level_bomber' ? g.guides : [g.back]) holdBeside(W, g, d, tEnd);
  }
  const damaged = markDamaged(W);
  const recovered = recover(W, ops);
  for (const m of W.members) if (!m.flight) { m.b.f.leader = m.idx ? m.g.leaderId : null; m.flight = m.b.build(); }

  // Shaw: the forward magazines go up in the fire about 09:30 (not a bomb)
  const sm = cfg.shawMagazine;
  if (kit.hasEntity(sm.target)) {
    const live = W.hits.find((h) => h.targetId === sm.target && /magazine/.test(h.kind));
    const t = live ? live.t : T(sm.t), local = live && live.local ? live.local : sm.local;
    plan.addImpact({ id: 'w2_shaw_magazine', t, kind: 'magazine_explosion', pos: kit.entityPoint(sm.target, t, local), local, targetId: sm.target, surface: 'ship', size: sm.size, note: 'USS Shaw: forward magazines explode in the fire started by the bombs of 09:12 (no new bomb)' });
  }

  plan.wave2 = {
    basis: 'research/wave2.json + ships hit timeline; see data/wave2.json', counts: { aircraft: W.members.length, lost: W.members.filter((m) => m.lost).length },
    groups: W.groups.map((g) => ({ id: g.id, carrier: g.carrier, type: g.type, role: g.role, count: g.count, leaderId: g.leaderId, timeShiftS: g.timeShiftS, memberIds: g.members.map((m) => m.id) })),
    launch: launched, recovery: recovered, jobs: W.jobsLog, level: W.levelLog, strafes: W.strafeLog, losses: W.lossLog.sort((a, b) => a.n - b.n), handoff: W.handoff.sort((a, b) => a.t - b.t), damaged,
    undeliverable: cfg.dive.undeliverable, notes: W.notes, fleetops: !!ops, aborts: W.aborts,
    guides: W.groups.map((g) => ({ group: g.id, out: g.guides.map((d) => d.f), back: g.back ? g.back.f : null })),
    clock: (t) => fmtClock(t, true),
  };
  return plan;
}
