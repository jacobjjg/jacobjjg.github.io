// First wave: the attack planners.  Each plan*(W, G) decides, for every aircraft of a group, where it leaves its guide
// (m.breakIdx: index of a way-point of the guide's route), when it has to be there (m.tArr, worked backwards from the
// documented event) and how it attacks (m.fly(builder)).  wave1.js then flies guide and aircraft.  See data/wave1.json
// for the tables (who attacks what) and README "First wave" for the reasoning.  Renderer-free.
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';
import { hdgX, hdgZ, bearing, mod360, dAng, DEG } from './flightkit_path.js';
import { entityPoint, entityLocal } from './flightkit_flight.js';
import * as formations from './formations.js';
import * as ordnance from './ordnance.js';
import { perfOf } from './perf.js';

const V_NOM = 78, KT = 0.514444;
const V3 = () => new THREE.Vector3(), _hp = new THREE.Vector3();

// =====================================================================================================================
// Level bombers: ten chutai, each releasing on its leader at 3,000 m
// =====================================================================================================================
export function planLevel(W, G) {
  const { kit, D, plan } = W, L = D.level, def = G.def;
  const chs = L.chutai.filter((c) => c.group === def.id);
  const IPi = def.route.length - 1, IP = G.pts[IPi], hd = L.runHeading, dx = hdgX(hd), dz = hdgZ(hd);
  const ships = W.app.registry.list('ship').filter((s) => s.side === 'us'), _v = V3();
  const inHull = (x, z, t) => ships.some((s) => {
    const p = s.getPosition(t, _v);
    if (Math.hypot(p.x - x, p.z - z) > s.length) return false;
    const l = entityLocal(s, t, [x, 0, z]);
    return Math.abs(l[0]) < s.beam / 2 + 9 && Math.abs(l[2]) < s.length / 2 + 10;
  });
  const openWater = (x, z, t) => {
    for (let k = 0; k < 16; k++) {
      const s = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 13, px = x + hdgX(hd + 90) * s, pz = z + hdgZ(hd + 90) * s;
      if (kit.isWater(px, pz) && kit.floor(px, pz) < -1 && !inHull(px, pz, t)) return [px, 0, pz];
    }
    return kit.isWater(x, z) ? [x, 0, z] : [x, kit.ground(x, z), z];      // no water within reach: the bomb lands ashore
  };
  const ashore = (x, z) => { for (let d = 10; d <= 200; d += 10) { const px = x + hdgX(320) * d, pz = z + hdgZ(320) * d; if (!kit.isWater(px, pz) && kit.ground(px, pz) > 0.5) return [px + hdgX(320) * 12, pz + hdgZ(320) * 12]; } return [x, z]; };
  let tBase = null;
  chs.forEach((c, k) => {
    const lead = G.members[c.members[0] - 1], wing = c.members.slice(1).map((n) => G.members[n - 1]);
    const arrow = formations.arrowhead(c.members.length, { span: 15.5 });
    const runs = c.runs.map((r) => {
      const hitsR = (r.hits || []).map((id) => W.hit(id)), nearR = (r.near || []).map((id) => W.hit(id));
      let tHit = r.tHit ? T(r.tHit) : hitsR.length ? hitsR[0].t : nearR.length ? nearR[0].t : null;
      if (tHit == null) tHit = tBase + (r.dt || 0);
      return { r, E: kit.entity(r.target), hitsR, nearR, tHit, tRel: null, lead: null };
    });
    if (tBase == null) tBase = runs[0].tHit;
    const aimOf = (R) => {
      if (R.hitsR.length) { const h = R.hitsR[0]; return { target: h.target, aim: h.local, w: entityPoint(kit.entity(h.target), R.tHit, h.local, V3()) }; }
      if (R.nearR.length) { const h = R.nearR[0], w = entityPoint(kit.entity(h.target), R.tHit, h.local, V3()); return { point: [w.x, 0, w.z], w: w.setY(0) }; }
      const c0 = entityPoint(R.E, R.tHit, [-(R.E.beam / 2 + 26), 0, (W.rnd(c.id, 1) - 0.5) * 70], V3());
      const p = R.r.abort ? [c0.x, 0, c0.z] : openWater(c0.x, c0.z, R.tHit);
      return { point: p, w: new THREE.Vector3(p[0], 0, p[2]) };
    };
    const a0 = aimOf(runs[0]);
    const s0 = ordnance.solveBombRelease({ kind: 'bomb800', impact: [a0.w.x, Math.max(0, a0.w.y), a0.w.z], tHit: runs[0].tHit, heading: hd, speed: L.speed, alt: L.alt - 1.1 });
    const sx = s0.p0[0] - dx * L.runLength, sz = s0.p0[2] - dz * L.runLength;
    lead.breakIdx = IPi;
    lead.slot = [def.lateral || 0, 0, k * 250];
    lead.tArr = s0.t0 - L.runLength / L.speed - Math.hypot(sx - IP.x, sz - IP.z) / L.speed - 3;
    lead.egress = 'levelNE'; lead.homeSlot = [0, 0, k * 250];
    let tLast = null, RR = null;       // the releasing run
    const isFuchida = lead.id === 'w1_akagi_level_01';
    lead.fly = (b, m) => {
      runs.forEach((R, j) => {
        const a = j === 0 ? a0 : aimOf(R);
        if (R.r.via) b.route(R.r.via.map((w) => ({ lat: w.lat, lon: w.lon, alt: w.alt, t: w.t })), { phase: 'cruise' });
        const res = R.hitsR.length ? ((R.r.dud || []).includes(R.hitsR[0].id) ? 'dud' : 'hit') : 'near_miss';
        b.levelBombRun({ ...(a.target ? { target: a.target, aim: a.aim } : { point: a.point }), alt: L.alt, speed: L.speed, runHeading: hd, runLength: L.runLength, tHit: R.tHit,
          release: !R.r.abort, result: R.r.abort ? undefined : res, surface: a.target ? undefined : 'water', after: 12, note: `${c.id}: ${R.r.note}` });
        R.tRel = b.last.tRelease; R.lead = a; tLast = R.tRel;
        if (!R.r.abort) RR = R;
        if (R.r.magazine && !R.r.abort) {
          const mg = W.hit(R.r.magazine), p = entityPoint(kit.entity(mg.target), mg.t, mg.local, V3());
          plan.addImpact({ id: 'w1_arizona_magazine', t: mg.t, kind: 'magazine_explosion', pos: [p.x, p.y, p.z], local: mg.local, targetId: mg.target, surface: 'ship', size: 40, ordnanceId: b.last.ordnance.id, by: b.id,
            note: "Arizona's forward magazines detonate: the 800 kg bomb beside Turret II (Hiryu, Kusumi's chutai)" });
        }
      });
      if (isFuchida) {
        const F = D.home.fuchida, cc = W.xz(F.center), rv = W.xz(D.home.rv);
        for (const s of D.signals) { if (/flare/i.test(s.signal)) b.event('flare', { signal: s.signal, meaning: s.meaning }, T(s.t)); else if (/To-To-To|Tora/.test(s.signal)) b.event('radio', { signal: s.signal, meaning: s.meaning }, T(s.t)); }
        b.orbit({ center: [cc.x, cc.z], radius: F.radius, alt: F.alt, until: T(F.until), dir: 'right' });
        b.phase('cruise', T(F.observeFrom));
        b.route(W.corridor('levelNE', b.id).slice(1), { phase: 'egress' });
        b.orbit({ center: [rv.x, rv.z], radius: 2600, alt: rv.y + 300, until: T(F.rvUntil) });
        const E = kit.entity('akagi'), tTd = T(F.tTrap), sp = E.getPosition(tTd - 240, V3());
        b.route([{ x: sp.x - 3000, z: sp.z + 6000, alt: 450 }], {});
        b.carrierLanding(E, tTd, { until: tTd + 420 });
        m.homeDone = true;
      }
    };
    wing.forEach((m, j) => {
      const slot = arrow[j + 1];
      m.follow = { lead, slot, get until() { return tLast + 14; } };
      m.homeSlot = [slot[0], slot[1], k * 250 + slot[2]];
      m.egress = 'levelNE';
      m.fly = (b) => {
        const R = RR;
        if (!R) return;
        const hitsLeft = R.hitsR.slice(1), ground = R.r.ground || [], near = R.hitsR.length ? R.nearR : R.nearR.slice(1);
        const tD = R.tRel + 0.12 + 0.5 * W.rnd(m.id, 2);
        if (j < hitsLeft.length) {
          const h = hitsLeft[j];
          // r5: a low-order detonation (data lowOrder: Tennessee's Turret III hit) bursts at about a third of the bomb's size
          b.dropOrdnance({ t: tD, target: h.target, aim: h.local, result: (R.r.dud || []).includes(h.id) ? 'dud' : 'hit', ...((R.r.lowOrder || []).includes(h.id) ? { size: 0.65 } : {}), note: `${c.id}: ${R.r.note}`, nudgeMax: 140 });
        } else if (j - hitsLeft.length < ground.length) {
          const nat = [R.lead.w.x + hdgX(hd + 90) * slot[0] - dx * slot[2], R.lead.w.z + hdgZ(hd + 90) * slot[0] - dz * slot[2]];
          const g0 = ground[j - hitsLeft.length], g = g0 === 'auto' ? ashore(nat[0], nat[1]) : g0, onLand = !kit.isWater(g[0], g[1]);
          b.dropOrdnance({ t: tD, point: [g[0], onLand ? kit.ground(g[0], g[1]) : 0, g[1]], result: 'miss', surface: onLand ? 'ground' : 'water', targetId: onLand ? 'ford_island_nas' : null, note: `${c.id}: buries itself in Ford Island`, nudgeMax: 200 });
        } else {
          const q = j - hitsLeft.length - ground.length;
          let p;
          if (q < near.length) { const w = entityPoint(kit.entity(near[q].target), R.tHit, near[q].local, V3()); p = [w.x, 0, w.z]; }
          else {
            const nx = R.lead.w.x + hdgX(hd + 90) * slot[0] * 1.6 - dx * slot[2] * 1.6 + (W.rnd(m.id, 3) - 0.5) * 44, nz = R.lead.w.z + hdgZ(hd + 90) * slot[0] * 1.6 - dz * slot[2] * 1.6 + (W.rnd(m.id, 4) - 0.5) * 44;
            p = openWater(nx, nz, R.tHit);
          }
          const wet = p[1] === 0 && kit.isWater(p[0], p[2]);
          b.dropOrdnance({ t: tD, point: p, result: wet ? 'near_miss' : 'miss', surface: wet ? 'water' : 'ground', targetId: wet ? R.E.id : null, note: wet ? `${c.id}: near miss` : `${c.id}: falls ashore`, nudgeMax: 140 });
        }
      };
    });
  });
}

// =====================================================================================================================
// Torpedo planes: forty individual runs
// =====================================================================================================================
export function planTorpedo(W, G) {
  const { kit, D } = W, TP = D.torpedo, def = G.def, P = perfOf('b5n');
  const vRel = TP.releaseSpeedKn * KT, lead = TP.steady + P.rollTime, last = def.route.length - 1, vApp = 80;
  for (const row of TP.aircraft.filter((a) => a.group === def.id)) {
    const m = G.members[row.n - 1], E = kit.entity(row.target), fam = TP.approaches[row.approach] || {};
    const hit = row.hit ? W.hit(row.hit) : null, loss = row.loss, lostBefore = row.result === 'lost';
    const tl = ordnance.torpedoTimeline({ alt: TP.releaseAlt - 1.1, speed: vRel, range: row.range });
    const brg = row.bearing, bx = hdgX(brg), bz = hdgZ(brg);
    const tRel = hit ? hit.t - tl.total : T(row.tRelease), tGate = tRel - lead, tStrike = tRel + tl.total;
    // aim point: the documented frame, or for a miss a point clear of the bow or the stern on the side facing the attacker
    let aim, runTo = null;
    if (hit) aim = hit.local;
    else {
      // a miss passes ahead or astern.  Its track beyond the target must not run through another hull (the water the
      // 1941 shoreline leaves open decides how far it runs, and that is not the wave's to rely on): of the two sides
      // the one with the longer clear run is taken unless the dossier says which, and a torpedo that would still meet
      // a hull buries itself in the mud short of it.
      const all = W._hulls || (W._hulls = W.app.registry.list('ship').filter((s) => s.length > 0 && s.getPosition));
      const ep = E.getPosition(tStrike, V3()), hulls = all.filter((s) => s !== E && s.getPosition(tStrike, _hp).distanceTo(ep) < 1700 + s.length);      // the few hulls the track can reach
      const lw = [0, 0, 0];
      const clear = (a) => {
        const w = entityPoint(E, tStrike, a, V3());
        for (let d = -row.range * 0.92; d < 1300; d += 5) {
          const x = w.x + bx * d, z = w.z + bz * d;
          for (const s of hulls) {
            entityLocal(s, tStrike, [x, -4, z], lw);
            if (Math.abs(lw[0]) < (s.beam || s.length / 8) / 2 + 2 && Math.abs(lw[2]) < s.length / 2 + 2) return { d, w };
          }
        }
        return { d: Infinity, w };
      };
      const side = (zs) => {
        const z = zs * (E.length / 2 + 20 + 26 * W.rnd(m.id, 2)), cand = [[-E.beam / 2, -4, z], [E.beam / 2, -4, z]];
        const up = cand.map((a) => { const w = entityPoint(E, tStrike, a, V3()); return w.x * bx + w.z * bz; });
        const a = up[0] <= up[1] ? cand[0] : cand[1];
        return { a, c: clear(a) };
      };
      const z0 = /astern/.test(row.note) ? 1 : /ahead/.test(row.note) ? -1 : 0, zs = z0 || W.sgn(m.id, 1);
      let pick = side(zs);
      if (!z0 && pick.c.d < Infinity) { const alt = side(-zs); if (alt.c.d > pick.c.d) pick = alt; }
      aim = pick.a;
      if (pick.c.d < Infinity) { const d = pick.c.d - 14; runTo = [pick.c.w.x + bx * d, pick.c.w.z + bz * d]; }
    }
    const tg = entityPoint(E, tStrike, aim, V3());
    const gate = { x: tg.x - bx * (row.range + vRel * lead), z: tg.z - bz * (row.range + vRel * lead) };
    let bi = last;
    if (fam.breakAt) bi = def.route.findIndex((w) => (w.note || '').startsWith(fam.breakAt));
    if (loss && loss.early) bi = last - 3;
    const B = G.pts[bi];
    const kk = fam.holdAt != null && !fam.passAfter ? row.n % 4 : 0;      // those who wait together wait side by side, stepped up
    const vias = (fam.via || []).concat(loss && loss.via ? [loss.via] : []).map((v, i) => ({ x: v[0] + (i === 0 ? 420 * kk : 0), z: v[1] + (i === 0 ? 160 * kk : 0), alt: (v[2] || 60) + (i === 0 ? 24 * kk : 0) }));
    // an aircraft shot down before release is hit 420 m short of the place where it falls (5 s before the documented time)
    let end = gate;
    if (lostBefore) { const pr = vias.length ? vias[vias.length - 1] : B, d = Math.hypot(loss.point[0] - pr.x, loss.point[1] - pr.z), k = Math.max(0.05, (d - 420) / d); end = { x: pr.x + (loss.point[0] - pr.x) * k, z: pr.z + (loss.point[1] - pr.z) * k }; }
    const tEnd = lostBefore ? T(row.tRelease) - 5 : tGate;
    // schedule of the nodes B -> vias -> gate, backwards from the gate (2.5 s per corner); a node flagged holdAt is passed at its own
    // time (after a documented event) and the wait is flown there
    const chain = [B, ...vias, end], legs = chain.slice(1).map((p, i) => Math.hypot(p.x - chain[i].x, p.z - chain[i].z));
    const tN = chain.map(() => 0), hA = fam.holdAt != null ? fam.holdAt : -1, timed = vias.map((v, i) => i > hA || !!fam.passAfter);
    tN[chain.length - 1] = tEnd;
    for (let i = chain.length - 2; i >= 0; i--) tN[i] = tN[i + 1] - legs[i] / vApp - 2.5;
    if (hA >= 0 && fam.passAfter) { const h = W.hit(fam.passAfter.hit); tN[hA + 1] = h.t + fam.passAfter.dt; for (let i = hA; i >= 0; i--) tN[i] = tN[i + 1] - legs[i] / vApp - 2.5; }
    m.breakIdx = bi; m.stream = true; m.egress = 'west';
    m.tArr = tN[0];
    if (hA >= 0 && !fam.passAfter) { m.tArr = T(def.route[bi].t) + m.slot[2] / V_NOM; m.stream = false; m.stagger = 70 + 16 * (m.n % 4); }   // arrives with the unit, waits at the hold
    const breakaway = /utah|raleigh/.test(row.target) ? { breakaway: 'left', breakAngle: 150, egressAlt: 62 } : row.target === 'helena' ? { breakaway: 'left', breakAngle: 140, egressAlt: 45 } : { breakaway: 'over', overAlt: 60, egressAlt: 66 };
    m.fly = (b) => {
      vias.forEach((v, i) => b.goto([v.x, v.alt, v.z], { alt: v.alt, speed: vApp, t: timed[i] ? tN[i + 1] : undefined, bank: 42 }));
      if (lostBefore) {
        const cp = loss.point;
        b.goto([end.x, 26, end.z], { alt: 26, t: tEnd, bank: 46 });
        b.low(b.t - 40, b.t, 5);
        b.crash({ style: loss.style, impact: [cp[0], cp[1]], targetId: loss.targetId, cause: loss.cause, fate: 'shot_down', note: `${b.id}: ${row.note}` });
        m.lost = true;
        return;
      }
      b.torpedoRun({ target: E, aim, bearing: brg, range: row.range, releaseAlt: TP.releaseAlt, steady: TP.steady, ...(hit ? { tHit: hit.t } : { tRelease: tRel }), result: row.result, depth: row.depth || undefined, ...(runTo ? { runTo } : {}), ...breakaway, note: row.note || undefined, quiet: true });
      if (loss) {
        b.crash({ t: b.last.tRelease + (loss.after || 2), style: loss.style, impact: [loss.point[0], loss.point[1]], targetId: loss.targetId, cause: loss.cause, fate: 'shot_down', note: `${b.id}: ${row.note}` });
        m.lost = true;
      }
    };
  }
}

// =====================================================================================================================
// Dive bombers and strafing
// =====================================================================================================================
function resolveTarget(W, spec, id, base) {
  const { kit } = W;
  if (spec.startsWith('pt:')) { const [, xy, surface, note] = spec.split(':'), [x, z] = xy.split(',').map(Number); return { x, z, y: kit.ground(x, z), surface, targetId: base, note }; }
  if (spec.startsWith('row:')) {
    const [, b, k] = spec.split(':'), row = W.rows(b)[+k];
    if (row) { const u = (W.rnd(id, 11) - 0.5) * 0.8 * (row.length || 30), x = row.x + hdgX(row.headingDeg) * u, z = row.z + hdgZ(row.headingDeg) * u; return { x, z, y: kit.ground(x, z), surface: 'ground', targetId: base, row, note: `parked ${row.type}` }; }
  }
  const t = W.target(spec);
  if (t) {
    const a = (W.rnd(id, 12) - 0.5) * 0.6 * (t.length || 20), c = (W.rnd(id, 13) - 0.5) * 0.6 * (t.width || 20), h = t.headingDeg || 0;
    const x = t.x + hdgX(h) * a + hdgX(h + 90) * c, z = t.z + hdgZ(h) * a + hdgZ(h + 90) * c;
    return { x, z, y: kit.ground(x, z) + (t.height || 8), surface: 'building', targetId: base, building: t, note: t.name || t.id };
  }
  const p = W.app.registry.get(base), q = p ? p.getPosition(0, V3()) : V3();
  return { x: q.x, z: q.z, y: kit.ground(q.x, q.z), surface: 'ground', targetId: base, note: base };
}

/** One strafing pass along a parking row of a base (k picks the row).  tFire null = as soon as the aircraft can come round. */
function strafeRow(W, b, m, base, k, dir, tFire, o = {}) {
  const rows = W.rows(base);
  if (!rows.length) return false;
  const row = rows[((k % rows.length) + rows.length) % rows.length], len = Math.max(row.length || 0, 80);
  let h = row.headingDeg;
  if (Math.abs(dAng(h, dir)) > 90) h = mod360(h + 180);
  const cx = row.x + (W.rnd(m.id, 20 + k) - 0.5) * 6, cz = row.z + (W.rnd(m.id, 21 + k) - 0.5) * 6, half = len / 2 + 24;
  b.strafePass({ lineStart: [cx - hdgX(h) * half, cz - hdgZ(h) * half], lineEnd: [cx + hdgX(h) * half, cz + hdgZ(h) * half], tFire: tFire != null ? tFire : undefined, targetId: base,
    exit: o.exit || (W.sgn(m.id, 30 + k) < 0 ? 'left' : 'right'), turn: o.turn, pullUpTo: o.pullUpTo, bank: o.bank || 52 });
  W.burnRow(base, row, b.last.tFire + 0.8, m.id, o.share != null ? o.share : 0.2);
  return true;
}

export function planDive(W, G) {
  const { D } = W, DV = D.dive, def = G.def, last = def.route.length - 1;
  for (const el of DV.elements.filter((e) => e.group === def.id)) {
    const [a, z] = el.members, bi = el.breakIndex != null ? last + 1 + el.breakIndex : last, B = G.pts[bi];
    for (let n = a; n <= z; n++) {
      const m = G.members[n - 1], i = n - a, tg = resolveTarget(W, el.targets[i % el.targets.length], m.id, el.base);
      const tHit = T(el.tFirst) + i * DV.interval + Math.floor(i / 3) * DV.shotaiGap;
      const h = mod360(el.diveHeading + (W.rnd(m.id, 1) - 0.5) * 14);
      const hdist = (el.rollInAlt - tg.y - DV.releaseAlt) / Math.tan(DV.diveAngle * DEG) + 260;
      const rx = tg.x - hdgX(h) * hdist, rz = tg.z - hdgZ(h) * hdist;
      // wing over to the side that needs the smaller turn from the run-in
      const brgIn = Math.hypot(rx - B.x, rz - B.z) > 800 ? bearing(B.x, B.z, rx, rz) : bearing(G.pts[bi - 1].x, G.pts[bi - 1].z, B.x, B.z);
      const rollIn = Math.abs(dAng(brgIn, h + 50)) <= Math.abs(dAng(brgIn, h - 50)) ? 'left' : 'right';
      const turn = Math.abs(dAng(brgIn, h + (rollIn === 'left' ? 50 : -50)));
      m.breakIdx = bi; m.egress = el.egress;
      m.tArr = tHit - 36 - 1.04 * (Math.hypot(rx - B.x, rz - B.z) + 17 * turn) / 84;      // the dive itself takes about 35 s from the wing-over
      m.stagger = 16 * (i % 9) + 150 * DV.elements.filter((e) => e.group === def.id).indexOf(el);
      m.fly = (b) => {
        b.diveBomb({ point: [tg.x, tg.y, tg.z], targetId: tg.targetId, tHit, rollInAlt: el.rollInAlt + 80 * (W.rnd(m.id, 2) - 0.5), diveAngle: DV.diveAngle + 5 * (W.rnd(m.id, 3) - 0.5), diveHeading: h,
          rollIn, rollInAngle: 50, releaseAlt: DV.releaseAlt, exit: i % 2 ? 'left' : 'right', exitAlt: 110, result: 'hit', surface: tg.surface, note: `${el.id}: ${tg.note}` });
        const tH = b.last.tHit;
        if (tg.building) W.burnBuilding(tg.building, tH, null);
        if (tg.row) W.burnRow(el.base, tg.row, tH, m.id, 0.3);
        strafeRow(W, b, m, el.strafe.base, i * 3, el.strafe.dir, null);
        if (el.ewa && el.ewa.includes(n)) strafeRow(W, b, m, 'ewa_mcas', i, 120, null);
        if (m.linger) m.linger(b, (k2, dir) => strafeRow(W, b, m, 'ewa_mcas', i + k2, dir, null, { turn: 'left', exit: 'left' }));
      };
    }
  }
}

// =====================================================================================================================
// Fighters: strafing passes over the airfields
// =====================================================================================================================
export function planFighter(W, G) {
  const { D, kit } = W, FT = D.fighters, def = G.def, pl = FT.plans.find((p) => p.group === def.id);
  const last = def.route.length - 1, B = G.pts[last], bi = last + (def.hold ? 1 : 0);
  G.members.forEach((m, i) => {
    const stag = i * FT.stagger + Math.floor(i / 3) * FT.shotaiGap;
    const ph0 = pl.phases[0], rows0 = W.rows(ph0.base), r0 = rows0.length ? rows0[i % rows0.length] : null;
    const tFire0 = T(ph0.tFirst) + stag, d = r0 ? Math.hypot(r0.x - B.x, r0.z - B.z) : 5000;
    m.breakIdx = bi; m.egress = pl.egress;
    // never behind the guide's researched time at the break point: any spare time is flown off before the first pass
    m.tArr = def.hold ? T(def.hold.until) + m.slot[2] / V_NOM : Math.min(tFire0 - (d + 1100) / 104 - 3, T(def.route[last].t) + m.slot[2] / V_NOM + stag);
    const loss = D.losses.find((l) => l.ac === m.id && l.kind === 'crash');
    m.fly = (b) => {
      let dead = false;
      pl.phases.forEach((ph, p) => {
        for (let j = 0; j < ph.passes && !dead; j++) {
          if (loss && b.t > T(loss.t) - 45) { dead = true; break; }
          if (m.enc && b.t > T(m.enc.tFree) - 55) { dead = true; break; }      // held back for the American aircraft that fly into the battle (wave1.js INTERCEPT)
          const tF = j === 0 && ph.tFirst && !(m.civil && p === 0) ? (p === 0 && !def.hold ? tFire0 : T(ph.tFirst) + stag) : null;   // bt3: the Cubs' attacker opens its Ewa passes as soon as it can
          strafeRow(W, b, m, ph.base, i + 2 * j + p, j % 2 === 0 ? ph.dir : ph.dir + 180, tF, { turn: j > 0 ? 'left' : undefined, exit: 'left' });
        }
      });
      if (loss) {
        // hit on the way to the place where the wreck came down: fly to 450 m short of it, then the fall
        // a gate 900 m short of the place on the documented (or chosen) line of approach, slowed down, then the fall
        const tC = T(loss.t), p = W.xz(loss.point), ap = loss.approach != null ? loss.approach : bearing(b.c.x, b.c.z, p.x, p.z);
        const pre = [p.x - hdgX(ap) * 900, kit.ground(p.x, p.z) + 48, p.z - hdgZ(ap) * 900], d = Math.hypot(pre[0] - b.c.x, pre[2] - b.c.z);
        b.goto(pre, { alt: pre[1], heading: ap, bank: 50, endSpeed: 56, t: tC - 18 > b.t + d / 80 + 25 ? tC - 18 : undefined });
        b.damage({ t: b.t - 4, smoke: 0.5 });
        b.crash({ style: loss.style, impact: [p.x, p.z], surface: loss.surface, cause: loss.cause, fate: 'shot_down', note: `${b.id}: ${loss.cause}` });
        m.lost = true;
        return;
      }
      if (pl.bellows && pl.bellows.member === m.n) {
        const rb = W.rows('bellows_field')[0];
        if (rb) {
          b.goto([rb.x - 1500, 1500, rb.z - 5200], { alt: 1500 });          // top cover over Kailua Bay until the pass at Bellows
          strafeRow(W, b, m, 'bellows_field', 0, pl.bellows.dir, T(pl.bellows.tFirst), { exit: 'right', share: 0.08 });
          b.goto([rb.x + 200, 500, rb.z - 6000], { alt: 500 });
        }
      }
    };
  });
  void kit;
}
