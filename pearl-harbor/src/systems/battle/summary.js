// What the whole plan amounts to, worked out once after the last builder (index.js calls summarise() on the frozen plan):
//
//   plan.losses      every aircraft that did not come back, both sides: who, when, where, why
//                    [{ n, flight, side, wave, unit, type, tail, name, kind: 'shot_down' | 'crashed' | 'ditched', t (it comes down), tHit (it is hit),
//                       pos [x, y, z], site (nearest registered ship / place within 700 m, else 'at sea' | 'on land'), cause (text),
//                       by: 'aa' | 'fighter' | 'ground_fire' | 'friendly_fire' | 'accident' | 'fuel' | 'unknown', byId (flight id of the fighter, when one did it),
//                       aaSites: [ids of the nearest AA sites firing at tHit], basis, confidence }]
//   plan.aaTimeline  rounds per second by caliber, every 30 s from 07:45 to 10:15: { t0, dt, calibers: [...], rows: [[r5in, r3in, ...] ...], sites: [n firing ...] }
//   plan.hitsReport  the ships system's documented hits against the plan: [{ id, t, kind, target, delivered: bool, by (flight), ordnanceId, dt, dPos, why }]
//
// Renderer-free.  Nothing here changes what flies or explodes: these are tables for the HUD, the film script and tools/plan-report.mjs.
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';

const WEAPON = { torpedo: 'torpedo_hit', torpedo_hit: 'torpedo_hit', bomb: 'bomb_hit', bomb_hit: 'bomb_hit', near_miss: 'bomb_water', bomb_water: 'bomb_water' };
const classify = (cause, kind) => {
  const c = String(cause || '');
  if (/American anti-aircraft|friendly/i.test(c)) return 'friendly_fire';
  if (/^anti-aircraft/i.test(c)) return 'aa';
  if (/P-36|P-40|Army fighter|Welch|Dains|Brown|Sanders|by fighters|Zeros?\b|Hiryu fighters|Soryu fighter|with fighters|about six fighters|withdrawing first wave/i.test(c)) return 'fighter';
  if (/ground fire/i.test(c) && !/anti-aircraft/i.test(c)) return 'ground_fire';
  if (/anti-aircraft|guns\b|ships\b|ground fire|AA\b/i.test(c)) return 'aa';
  if (/flares|overruns|collid/i.test(c)) return 'accident';
  if (/fuel/i.test(c)) return 'fuel';
  if (kind === 'ditched') return 'unknown';
  return 'unknown';
};

export function summarise(app, plan) {
  const reg = app.registry, P = new THREE.Vector3(), Q = new THREE.Vector3();
  const U = plan.usair || null, W2 = plan.wave2 || null;
  const places = reg ? reg.list().filter((e) => (e.kind === 'ship' || e.kind === 'place') && e.getPosition) : [];
  const siteOf = (pos, t) => {
    let best = null, bd = 700;
    for (const e of places) { e.getPosition(t, Q); const d = Math.hypot(Q.x - pos[0], Q.z - pos[2]) - (e.kind === 'ship' ? (e.length || 0) / 2 : Math.min(e.radius || 0, 400)); if (d < bd) { bd = d; best = e; } }
    if (best) return best.name || best.id;
    return app.height && !app.height.isWater(pos[0], pos[2]) ? 'on land' : 'at sea';
  };
  const aaNear = (pos, t, side) => {
    const out = [];
    for (const a of plan.aa) {
      if (a.side === side || plan.aaActivity(a, t) < 0.1) continue;
      let x, y, z;
      if (a.attach) { const e = reg ? reg.get(a.attach) : null; if (!e) continue; e.getPosition(t, Q); x = Q.x; y = Q.y; z = Q.z; } else { x = a.pos[0]; y = a.pos[1]; z = a.pos[2]; }
      const d = Math.hypot(x - pos[0], y - pos[1], z - pos[2]), reach = a.caliber === '5in' ? 9000 : a.caliber === '3in' ? 7000 : a.caliber === '.50' ? 1600 : 800;
      if (d <= reach) out.push({ id: a.id, d });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, 3).map((o) => o.id);
  };

  // ---- losses ---------------------------------------------------------------------------------------------------------
  const w2loss = new Map(((W2 && W2.losses) || []).map((l) => [l.flight, l]));
  const killBy = new Map(((U && U.kills) || []).map((k) => [k.victim, k.by]));
  for (const a of (U && U.attackers) || []) if (a.by && a.mode === 'crash') killBy.set(a.victim, a.by);
  for (const a of (plan.wave1 && plan.wave1.civilAttacks) || []) killBy.set(a.victim, a.by);     // bt3: the Cubs (wave1.js CIVIL_ATTACK)
  for (const h of (W2 && W2.handoff) || []) if ((h.kind === 'shoots_down' || h.kind === 'strafes_takeoff') && h.by) { const m = /(Bishop|Whiteman|Sterling)/.exec(h.victim || ''); if (m) killBy.set(`us_${m[1] === 'Sterling' ? 'p36' : 'p40'}_${m[1].toLowerCase()}`, h.by); }
  const losses = [];
  for (const f of plan.flights) {
    const fa = f.fate;
    if (!fa || fa.kind === 'recovered' || fa.kind === 'landed') continue;
    const tHit = Number.isFinite(fa.tHit) ? fa.tHit : null, th = tHit != null ? tHit : fa.t, l2 = w2loss.get(f.id);
    f.getPosition(Math.min(Math.max(th, f.t0), f.t1), P);
    let by = classify(fa.cause, fa.kind);
    const byId = killBy.get(f.id) || null;
    if (byId) by = 'fighter';
    losses.push({
      n: 0, flight: f.id, side: f.side, wave: f.wave != null ? f.wave : null, unit: f.unit || null, type: f.type, tail: f.tail != null ? f.tail : null, name: f.name || f.id,
      kind: fa.kind, t: fa.t, tHit, pos: fa.pos.slice(), site: siteOf(fa.pos, fa.t), cause: fa.cause || '', by, byId,
      aaSites: by === 'aa' || by === 'ground_fire' || by === 'friendly_fire' || by === 'unknown' ? aaNear([P.x, P.y, P.z], th, f.side) : [],
      basis: l2 ? l2.siteBasis || 'research' : f.side === 'jp' ? 'data/wave1.json (losses, torpedo.aircraft)' : 'data/usair.json', confidence: l2 ? l2.confidence || null : null,
    });
  }
  losses.sort((a, b) => a.t - b.t || (a.flight < b.flight ? -1 : 1));
  losses.forEach((l, i) => { l.n = i + 1; });
  plan.losses = losses;

  // ---- anti-aircraft fire over time ------------------------------------------------------------------------------------
  const calibers = ['5in', '3in', '1.1in', '.50', '.30', 'rifle'], t0 = T('07:45'), dt = 30, n = 301, rows = [], sites = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt, r = [0, 0, 0, 0, 0, 0];
    let k = 0;
    for (const a of plan.aa) { const act = plan.aaActivity(a, t); if (act <= 0) continue; if (act > 0.05) k++; const c = calibers.indexOf(a.caliber); if (c >= 0) r[c] += act * a.rate; }
    rows.push(r.map((v) => Math.round(v * 10) / 10)); sites.push(k);
  }
  plan.aaTimeline = { t0, dt, calibers, rows, sites };

  // ---- the ships' documented hits against the plan ------------------------------------------------------------------------
  const ships = app.getSystem ? app.getSystem('ships') : null, rep = [];
  for (const h of (ships && ships.hits) || []) {
    const target = h.targetId || h.shipId || h.ship || null, e = target && reg ? reg.get(target) : null, kind = WEAPON[h.kind] || null;
    let pos = h.pos || null;
    if (!pos && e && h.local && e.localToWorld) pos = e.localToWorld(h.t, h.local).toArray();
    if (!pos && e) pos = e.getPosition(h.t).toArray();
    const r = { id: h.id, t: h.t, kind: h.kind, target, delivered: false, by: null, ordnanceId: null, dt: null, dPos: null, why: '' };
    const rc = h.id && plan.impactById ? plan.impactById.get(h.id) : null;
    if (rc && rc.record) {   // bt3: reconciled by hand (data/ground.json shipRecords): the Impact carries the record's id
      const o = rc.ordnanceId ? plan.ordnanceById.get(rc.ordnanceId) : null;
      Object.assign(r, { delivered: true, by: (o && o.by) || rc.by || null, ordnanceId: rc.ordnanceId, dt: rc.t - h.t, dPos: pos ? Math.hypot(rc.pos[0] - pos[0], rc.pos[1] - pos[1], rc.pos[2] - pos[2]) : null,
        why: `${rc.record.action === 'alias' ? 'effect of' : 'delivered by'} ${rc.ordnanceId} (record re-timed ${(rc.t - h.t >= 0 ? '+' : '') + (rc.t - h.t).toFixed(0)} s; data/ground.json shipRecords)`, reconciled: rc.record.action });
    } else if (kind && pos) {
      let best = null;
      for (const im of plan.impactsBetween(h.t - 30, h.t + 30)) {
        if (!im.ordnanceId || (im.kind !== kind && !(kind === 'bomb_water' && (im.kind === 'bomb_hit' || im.kind === 'bomb_ground')))) continue;
        const d = Math.hypot(im.pos[0] - pos[0], im.pos[1] - pos[1], im.pos[2] - pos[2]);
        if (d <= 25 && (!best || d < best.d)) best = { im, d };
      }
      if (best) { r.delivered = true; r.ordnanceId = best.im.ordnanceId; r.by = best.im.by || null; r.dt = best.im.t - h.t; r.dPos = best.d; }
      else {
        const x = plan.ordnance.find((q) => q.targetId === target && (q.result === 'dud' || q.result === 'hit') && Math.abs(q.t1 - h.t) < 25 && Math.hypot(q.p1[0] - pos[0], q.p1[2] - pos[2]) < 45);
        if (x) { r.delivered = true; r.ordnanceId = x.id; r.by = x.by || null; r.dt = x.t1 - h.t; r.dPos = Math.hypot(x.p1[0] - pos[0], x.p1[1] - pos[1], x.p1[2] - pos[2]); r.why = x.result === 'dud' ? 'dud: strikes without exploding' : ''; }
      }
      if (r.delivered) { /* matched */ }
      else r.why = 'no aircraft of the plan releases a weapon that arrives here at this time';
    } else if (/crash/.test(h.kind) && pos) {
      const sp = e ? e.getPosition(h.t, new THREE.Vector3()) : new THREE.Vector3(pos[0], pos[1], pos[2]);
      const f = plan.flights.find((q) => q.fate && (q.fate.kind === 'shot_down' || q.fate.kind === 'crashed') && Math.abs(q.fate.t - h.t) < 50 && P.set(q.fate.pos[0], q.fate.pos[1], q.fate.pos[2]).distanceTo(sp) < 350);
      if (f) { r.delivered = true; r.by = f.id; r.dt = f.fate.t - h.t; r.dPos = P.distanceTo(sp); } else r.why = 'no aircraft falls here (a ship under way: ramming)';
    } else if (/magazine/.test(h.kind)) { r.delivered = plan.impacts.some((i) => i.kind === 'magazine_explosion' && i.targetId === target && Math.abs(i.t - h.t) < 25); r.why = r.delivered ? 'consequence of earlier hits' : 'blast of a neighbouring explosion (not an explosion of its own)'; }
    rep.push(r);
  }
  plan.hitsReport = rep;
  return plan;
}
