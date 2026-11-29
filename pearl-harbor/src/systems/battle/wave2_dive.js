// Second wave, dive bombers: 78 D3A1 under Lt Cdr Egusa.  Each unit holds east of the harbor at 3,500 m; every aircraft
// leaves the formation in time for its own dive ("job": a documented hit / near miss of the ships timeline, or one of
// the unrecorded bombs of data/wave2.json), then strafes, is shot down, or flies out to the rendezvous on its own.
// Moving targets (Nevada, the destroyers in the channel) are aimed at where the ship entity is at the moment of impact.
// Renderer-free.
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';
import { hdgX, hdgZ, bearing, mod360 } from './flightkit_path.js';

const _p = new THREE.Vector3();
const EWA = { x: -8795, z: 4274 };

/** Record a loss in the wave summary (used by the fighter module too). */
export function lost(W, m, loss, tFatal, last, extra = {}) {
  m.lost = loss;
  W.lossLog.push({
    n: loss.n, flight: m.id, carrier: loss.carrier, type: loss.type, crew: loss.crew, tResearch: loss.t, site: loss.lat != null ? W.xz(loss) : null, tFatal, tCrash: last.tImpact != null ? last.tImpact : last.t,
    pos: last.pos, surface: last.surface, cause: loss.cause, how: loss.how, by: loss.by || null, siteBasis: loss.siteBasis || (loss.lat != null ? 'research' : 'interpolated'), confidence: loss.confidence, tolM: loss.tolM || null, ...extra,
  });
}

/** One strafing pass along a line { x, z, bearing, len }. */
export function strafe(W, m, ln, targetId, o = {}) {
  const b = m.b, k = (m.nStrafe = (m.nStrafe || 0) + 1);
  const a = ln.bearing + (W.rnd(m.id, 'sa' + k) - 0.5) * 9, off = (W.rnd(m.id, 'so' + k) - 0.5) * 36, h = ln.len / 2;
  const cx = ln.x + hdgX(a + 90) * off, cz = ln.z + hdgZ(a + 90) * off;
  const A = [cx - hdgX(a) * h, cz - hdgZ(a) * h], B = [cx + hdgX(a) * h, cz + hdgZ(a) * h];
  const opt = { lineStart: A, lineEnd: B, targetId, exit: W.rnd(m.id, 'se' + k) > 0.5 ? 'left' : 'right', ...o };
  if (opt.tFire != null) { opt.tFire = W.pin(b, opt.tFire, A[0], A[1], 88, 16); if (opt.tFire == null) delete opt.tFire; }
  b.strafePass(opt);
  const L = b.last || {};
  W.strafeLog.push({ flight: m.id, group: m.g.id, target: targetId, what: ln.what, t0: L.tFire, t1: L.tEnd, from: A, to: B });
  // parked aircraft under the burst: claimed through the ground builder (it keeps the researched totals and lights the fires)
  if (typeof W.plan.claimParked === 'function' && L.tFire != null) {
    for (const q of [0.25, 0.5, 0.75]) if (W.rnd(m.id, 'cl' + k + q) < 0.4) W.plan.claimParked([A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q], 15, L.tFire + q * Math.max(0.5, (L.tEnd || L.tFire + 2) - L.tFire), 'burned', { by: m.id, max: 1, base: targetId });
  }
  return L;
}

/** Latest moment to leave the guide and still make the dive entry. */
function leaveTime(W, m, gd, tHit, tp, hd, entryHdg) {
  const f = gd.f, vC = 76, tEntry = tHit - 50, ex = tp.x - hdgX(hd) * 3300, ez = tp.z - hdgZ(hd) * 3300;
  const lo = Math.max(f.t0 + 60, T('08:50'));
  const rad = (a, b) => Math.abs((((b - a) % 360) + 540) % 360 - 180) * Math.PI / 180;
  for (let tl = Math.min(tEntry - 30, f.t1 - 1); tl > lo; tl -= 3) {
    f.getPosition(tl - m.lag, _p);
    const px = _p.x, pz = _p.z, d = Math.hypot(px - ex, pz - ez);
    f.getVelocity(tl - m.lag, _p);
    const h0 = Math.atan2(_p.x, -_p.z) * 180 / Math.PI, hb = bearing(px, pz, ex, ez);
    // turn onto the leg, the leg, turn onto the dive heading (radius about 1.1 km)
    if (tEntry - tl >= ((d + 850 * (rad(h0, hb) + rad(hb, entryHdg))) / vC) * W.cfg.dive.defaults.leaveMargin) return tl;
  }
  return lo;
}

function pathLen(from, pts) { let d = 0, a = from; for (const p of pts) { d += Math.hypot(p.x - a.x, p.z - a.z); a = p; } return d; }

/** Shot down by a fighter (hand-off to the US air module) at the researched time and place. */
function chase(W, m, loss) {
  const { kit } = W, b = m.b;
  if (loss.via) b.route(loss.via.map((p) => { const q = W.xz(p); return { x: q.x, z: q.z, alt: W.alt(q.x, q.z, p.alt, 250) }; }));
  let s = W.xz(loss); s = W.near(s.x, s.z, !loss.land);
  // he is caught on the line he is flying: no turn onto a prescribed heading
  const c0 = b.cursor(), gy = kit.ground(s.x, s.z), h = bearing(c0.x, c0.z, s.x, s.z), alt = gy + loss.alt, tF = T(loss.tCrash) - 7.5;
  const px = s.x - hdgX(h) * 620, pz = s.z - hdgZ(h) * 620;
  let tf;
  if (Math.hypot(s.x - c0.x, s.z - c0.z) < 2800) {
    // too close to manoeuvre onto a point at a set second: fly on past the place and be hit 600 m short of it
    const tA = b.t;
    b.goto([s.x + hdgX(h) * 1700, alt, s.z + hdgZ(h) * 1700], { alt });
    tf = b.t;
    for (let t = tA; t <= b.t; t += 0.5) { b.f.getPosition(t, _p); if (Math.hypot(_p.x - s.x, _p.z - s.z) < 640) { tf = t; break; } }
    b.crash({ t: tf, style: loss.style || 'dive', impact: [s.x, gy + (loss.land ? 0.5 : 0), s.z], cause: loss.cause, fate: 'shot_down', burn: 1200 });
    b.damage({ t: tf - 5, smoke: 0.4, fire: 0.05 });
    lost(W, m, loss, tf, b.last);
    W.handoff.push({ t: tf, kind: 'kill', victim: m.id, by: loss.by, window: [tf - 30, tf], pos: b.last.pos, note: loss.cause });
    return;
  }
  W.arrive(b, px, alt, pz, tF, { side: W.rnd(m.id, 'dog') > 0.5 ? 1 : -1, minAGL: loss.alt });
  tf = b.t;
  b.damage({ t: tf - 6, smoke: 0.4, fire: 0.05 });
  b.crash({ style: loss.style || 'dive', impact: [s.x, gy + (loss.land ? 0.5 : 0), s.z], cause: loss.cause, fate: 'shot_down', burn: 1200 });
  lost(W, m, loss, tf, b.last);
  W.handoff.push({ t: tf, kind: 'kill', victim: m.id, by: loss.by, window: [tf - 30, tf], pos: b.last.pos, note: loss.cause });
}

function egress(W, g, m, names) {
  const D = W.cfg.dive, b = m.b;
  const pts = names.map((n, i) => { const q = W.xz(D.points[n]); const x = q.x + (W.rnd(m.id, 'ex' + i) - 0.5) * 700, z = q.z + (W.rnd(m.id, 'ez' + i) - 0.5) * 700; return { x, z, alt: W.alt(x, z, D.points[n].alt + (W.rnd(m.id, 'ea' + i) - 0.5) * 160, 250) }; });
  if (!pts.length) return;
  // climb clear of the rising ground round the harbor before settling on the way out
  const c = b.cursor(), d = Math.hypot(pts[0].x - c.x, pts[0].z - c.z);
  if (d > 4000) { const x = c.x + ((pts[0].x - c.x) / d) * 2600, z = c.z + ((pts[0].z - c.z) / d) * 2600; pts.unshift({ x, z, alt: Math.min(pts[0].alt, W.alt(x, z, 330, 260)) }); }
  W.routeTo(b, pts);
}

export function buildDive(W, g) {
  const { kit, cfg } = W, D = cfg.dive, P = D.post[g.id], S = cfg.strafe, jobs = D.jobs[g.id];
  const losses = cfg.losses.filter((l) => l.group === g.id);
  const gd = g.guides[0], tLast = Math.max(...jobs.map((j) => T(j.t)));
  // the unit's holding orbit east of the harbor ("circled, chose their own ships and attacked over about 15 minutes")
  gd.b.orbit({ center: [g.hold.x, g.hold.z], radius: g.hold.r, alt: gd.b.cursor().y, until: tLast, dir: 'left' });

  // who does what afterwards
  const roles = jobs.map((j, i) => ({ j, i, strafer: null, loss: losses.find((l) => j.loss === l.n || (l.job && l.job.target === j.target && Math.abs(T(l.job.t) - T(j.t)) < 20) || (l.how === 'observe' && i === l.index)) || null }));
  let s = 0;
  for (const r of roles) if (!r.loss && s < P.strafers) r.strafer = s++;
  for (const l of losses) if (l.pick) { const want = l.pick === 'first_strafer' ? 0 : l.pick === 'last_strafer' ? P.strafers - 1 : l.strafer; const r = roles.find((x) => x.strafer === want); if (r) r.loss = l; }
  const liveCrash = W.hits.find((h) => h.targetId === D.crashOnCurtiss.target && h.kind === 'crash');

  g.members.forEach((m, i) => {
    const r = roles[i], j = r.j, b = m.b, loss = r.loss, jit = (k, a) => (W.rnd(m.id, k) - 0.5) * 2 * a;
    // ---- the job ----
    let tHit = T(j.t), local = j.local || null, result = j.result;
    if (j.doc) { const live = W.hits.find((h) => h.id === j.doc.hitId) || W.hits.find((h) => h.targetId === j.target && h.kind === j.doc.kind && Math.abs(h.t - tHit) < 45); if (live) { tHit = live.t; if (live.local) local = live.local; } }
    if (loss && loss.onShip && liveCrash) tHit = liveCrash.t - 2.6;
    const E = kit.hasEntity(j.target) ? kit.entity(j.target) : null;
    if (E && !local) {
      local = [j.side * ((E.beam || 20) / 2 + j.off), 0, j.along * (E.length || 100)];
      if (result !== 'hit') { // a bomb that missed a moored ship fell in the water: take the side of the ship that is water
        const w = kit.entityPoint(E, tHit, local, new THREE.Vector3());
        if (!kit.isWater(w.x, w.z)) { const flip = [-local[0], 0, local[2]], w2 = kit.entityPoint(E, tHit, flip, new THREE.Vector3()); if (kit.isWater(w2.x, w2.z)) local = flip; }
      }
    }
    // bt3: a near miss that falls on a dock edge or quay is a ground burst at the surface there (imp_0230 on the coping and
    // imp_0231 on the wall of Dry Dock No. 1, 3.2-3.4 m up), not a water burst at sea level inside the stone
    let surf;
    if (E && local && result !== 'hit' && E.rec && E.rec.mooring && E.rec.mooring.kind === 'drydock') {      // a dry dock's coping / walls (a pier-side near miss stays a water burst)
      const w = kit.entityPoint(E, tHit, local, new THREE.Vector3());
      if (!kit.isWater(w.x, w.z)) { const gy = Math.max(0, kit.ground(w.x, w.z)); local = [local[0], local[1] + gy - w.y, local[2]]; surf = 'ground'; }
    }
    let tp;
    if (E) tp = kit.entityPoint(E, tHit, local, new THREE.Vector3());
    else if (j.pos) tp = new THREE.Vector3(j.pos[0], j.pos[1], j.pos[2]);
    else { tp = new THREE.Vector3(-300 + 1800 * jit('fx', 0.5), 0, 900 + 1600 * jit('fz', 0.5)); result = 'miss'; }
    const hd = mod360(j.heading + jit('hd', D.defaults.headingJitterDeg));
    const left = W.rnd(m.id, 'ri') > 0.5, rollAng = 45 + 35 * W.rnd(m.id, 'ra');
    const tLeave = leaveTime(W, m, gd, tHit, tp, hd, hd + (left ? rollAng : -rollAng));
    W.follow(m, gd, tLeave, { first: true, exitDrop: 36 + 30 * (m.idx % 2) });      // peels off underneath the formation (neighbours at two levels)
    // where the aircraft goes after the pull-out
    let next;
    if (loss && loss.how === 'observe') next = loss.orbit;
    else if (loss && loss.how === 'pullout') next = { x: tp.x + hdgX(hd) * 1500, z: tp.z + hdgZ(hd) * 1500 };
    else if (r.strafer != null) next = D.holds[P.program];
    else if (loss && loss.via) next = W.xz(loss.via[0]);
    else next = W.xz(D.points[(P.program === 'hickam_ewa' ? 'ewa' : P.route[0])]);
    const o = {
      tHit, diveAngle: (D.angle[g.id] || D.defaults.diveAngle) + jit('da', 3.5), diveHeading: hd, rollIn: left ? 'left' : 'right', rollInAngle: rollAng,
      releaseAlt: D.defaults.releaseAlt + jit('rl', 45), exit: bearing(tp.x, tp.z, next.x, next.z), exitAlt: 55 + 60 * W.rnd(m.id, 'xa'), result,
      note: `${m.tail}: ${j.doc ? j.doc.note || 'documented' : j.note || (result === 'hit' ? 'hit' : result === 'near_miss' ? 'near miss' : 'miss')} (${j.target})`,
    };
    if (surf) o.surface = surf;
    if (E) { o.target = E; o.aim = local; } else o.point = [tp.x, tp.y, tp.z];
    b.diveBomb(o);
    const made = b.last, rec = made.impactRec, rel = { t: made.tRelease, p: made.ordnance.p0.slice() };
    if (j.doc && result === 'near_miss' && rec) { if (!surf) rec.kind = 'bomb_water'; rec.targetId = j.target; }      // bt3: a documented near miss on the dock edge stays a ground burst
    m.tAttack = rel.t; m.job = j;
    W.jobsLog.push({ group: g.id, flight: m.id, target: j.target, result, doc: j.doc ? j.doc.hitId : null, docKind: j.doc ? j.doc.kind : null, tWant: tHit, t: made.tHit, pos: rec ? rec.pos.slice() : null, want: [tp.x, tp.y, tp.z], kind: rec ? rec.kind : null,
      impactId: rec ? rec.id : null, tLeave, tRelease: rel.t, heading: hd, dive: made.dive, moving: !!(E && E.state && E.state(tHit).underway), basis: j.basis, confidence: j.confidence });

    // ---- afterwards ----
    if (loss && loss.how === 'pullout') {
      if (loss.onShip) {
        const c = D.crashOnCurtiss, lc = liveCrash && liveCrash.local ? liveCrash.local : c.local;
        if (kit.hasEntity(c.target)) b.crash({ t: rel.t + 0.8, style: 'dive', target: c.target, aim: lc, cause: loss.cause, fate: 'shot_down', burn: 1800 });
        else b.crash({ t: rel.t + 0.8, style: 'dive', cause: loss.cause });
        lost(W, m, loss, rel.t + 0.8, b.last, { documentedHit: liveCrash ? liveCrash.id : null, tDoc: liveCrash ? liveCrash.t : T(c.t) });
      } else {
        const n = loss.near || { ahead: 600, right: 0 };
        let q = loss.lat != null ? W.xz(loss) : { x: rel.p[0] + hdgX(hd) * n.ahead + hdgX(hd + 90) * n.right, z: rel.p[2] + hdgZ(hd) * n.ahead + hdgZ(hd + 90) * n.right };
        q = W.near(q.x, q.z, true);
        const tf = rel.t + (loss.fatalAfterS || 1.5);
        b.crash({ t: tf, style: 'dive', impact: [q.x, 0, q.z], cause: loss.cause, fate: 'shot_down' });
        lost(W, m, loss, tf, b.last);
      }
      return;
    }
    if (loss && loss.how === 'observe') {
      const ob = loss.orbit;
      b.orbit({ center: [ob.x, ob.z], radius: ob.r, alt: ob.alt, until: T(loss.tFatal), dir: 'left' });
      const tf = b.t, c = b.cursor(), ahead = c.y / Math.tan(38 * Math.PI / 180);
      const q = W.near(c.x + hdgX(c.hdg) * ahead, c.z + hdgZ(c.hdg) * ahead, true);   // falls ahead of where it is hit
      b.crash({ style: 'dive', impact: [q.x, 0, q.z], cause: loss.cause, fate: 'shot_down' });
      lost(W, m, loss, tf, b.last);
      return;
    }
    let chaseSite = null, leaveBy = null;
    if (loss && loss.how === 'chase') { chaseSite = W.xz(loss); const via = (loss.via || []).map((p) => W.xz(p)); leaveBy = T(loss.tCrash) - 8 - pathLen(EWA, [...via, chaseSite]) / 80 - 130; }
    if (r.strafer != null) {
      const k = r.strafer, H = D.holds[P.program];
      // wait in the unit's holding orbit, then run in: returns {} when the orbit has set the time (strafe as soon as possible), else the pinned time
      const holdTo = (tGo, ln) => {
        const lead = Math.hypot(H.x - ln.x, H.z - ln.z) / 84 + 14;
        if (b.t >= tGo - lead - 45) return { tFire: tGo };
        b.orbit({ center: [H.x + jit('hx', 250), H.z + jit('hz', 250)], radius: H.r + 60 * (k % 4), alt: W.alt(H.x, H.z, H.alt + 25 * k, 200), until: tGo - lead, dir: 'left' });
        return { tFire: tGo };
      };
      if (P.program === 'hickam_ewa') {
        const tGo = T(P.tHickam) + 6 * k, ln = S.hickam[k % 3];
        strafe(W, m, ln, 'hickam_field', { ...holdTo(tGo, ln), exit: 'right' });
        for (let n = 0; n < 16 && (n < 2 || (leaveBy != null && b.t < leaveBy)); n++) strafe(W, m, S.ewa[(k + n) % S.ewa.length], 'ewa_mcas');
      } else if (P.program === 'wheeler') {
        const tGo = T(P.tWheeler) + 7 * k, ln = S.wheeler[k % 2];
        strafe(W, m, ln, 'wheeler_field', { ...holdTo(tGo, ln), altIn: 260, altFire: 110, pullUpTo: 200, ...(loss && loss.how === 'chase' ? { exit: 'right', exitAngle: 50 } : { exit: 'straight' }) });
      } else if (P.program === 'ewa') {
        const tGo = T(P.tEwa) + 8 * k, until = loss ? (leaveBy != null ? leaveBy : T(loss.tCrash) - 200) : null;
        const first = holdTo(tGo, S.ewa[k % S.ewa.length]);
        for (let n = 0; n < 18 && (until != null ? b.t < until : n < P.passes); n++) strafe(W, m, S.ewa[(k + n) % S.ewa.length], 'ewa_mcas', n === 0 ? first : {});
      }
    }
    if (loss && loss.how === 'chase') return chase(W, m, loss);
    if (loss && loss.how === 'ground_fire') {
      const q = W.near(loss.site.x, loss.site.z, false), gy = kit.ground(q.x, q.z), c = b.cursor(), h = bearing(c.x, c.z, q.x, q.z);
      const px = q.x - hdgX(h) * 520, pz = q.z - hdgZ(h) * 520;
      W.arrive(b, px, gy + 130, pz, T(loss.tCrash) - 6, { heading: h });
      const tf = b.t;
      b.damage({ t: tf - 4, smoke: 0.5, fire: 0.2 });
      b.crash({ style: 'dive', impact: [q.x, gy + 0.5, q.z], cause: loss.cause, fate: 'shot_down', burn: 1200 });
      lost(W, m, loss, tf, b.last);
      return;
    }
    // the way out to the rendezvous, singly
    let names = P.route;
    if (P.program === 'hickam_ewa' && r.strafer == null) names = ['ewa', ...P.route];
    if (P.program === 'wheeler' && r.strafer != null) names = P.route.slice(1);
    egress(W, g, m, names);
  });
}
