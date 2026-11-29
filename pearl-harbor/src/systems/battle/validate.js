// validatePlan(plan, app) - consistency and physics audit of a frozen BattlePlan, plus summary tables.
// Renderer-free: runs in node (tools/plan-check.mjs) and can be called in the browser console.
//
//   const r = validatePlan(app.plan, app);
//   r.problems  [{ severity: 'error' | 'warning' | 'info', code, id, t, msg }]     r.counts { error, warning, info }
//   r.tables    { aircraft, ordnance, impacts, losses, fates, physics }  (arrays of text lines)     r.ok  (no errors)
//   formatReport(r) -> printable text
import * as THREE from 'three';
import { fmtClock } from '../../core/timeutil.js';
import { checkFlight, statsLine, STATS_HEADER } from './flightkit_check.js';
import { entityLocal } from './flightkit_flight.js';
import { TORPEDO } from './ordnance.js';
import { perfOf } from './perf.js';

const clock = (t) => (t == null || !Number.isFinite(t) ? '--:--:--' : fmtClock(t, true));
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
const NEEDS_ORD = { torpedo_hit: 1, bomb_hit: 1, bomb_water: 1, bomb_ground: 1, depth_charge: 1, shell_splash: 1 };
const AIRBORNE = { cruise: 1, attack: 1, egress: 1 };

function hullBox(e) {
  if (!e || !(e.length > 0)) return null;
  return { hx: (e.beam || e.length / 8) / 2, hz: e.length / 2 };
}
/** Is a world point inside (or within `margin` of) a ship's hull rectangle at time t?  Returns { inside, dx, dz } or null. */
export function inHull(e, t, pos, margin = 3) {
  const box = hullBox(e);
  if (!box || !e.getPosition) return null;
  const l = entityLocal(e, t, pos);
  const dx = Math.abs(l[0]) - box.hx, dz = Math.abs(l[2]) - box.hz;
  return { inside: dx <= margin && dz <= margin, dx, dz, local: l };
}

/**
 * @param {BattlePlan} plan
 * @param {object} app   app-like object: registry, height (optional)
 * @param {object} [o]   physics: false to skip the per-flight checks;  proximity: false to skip the formation check;
 *                       dtCruise, dtFine, clearance (passed to checkFlight);  proximityStep (s, default 5)
 */
export function validatePlan(plan, app, o = {}) {
  const problems = [];
  const add = (severity, code, id, t, msg) => problems.push({ severity, code, id: id || null, t: t == null ? null : t, msg });
  const H = app && app.height ? app.height : null;
  const ground = (x, z) => (H ? Math.max(0, H.at(x, z)) : 0);
  const floor = (x, z) => (H ? H.at(x, z) : -600);
  const reg = app && app.registry ? app.registry : null;
  const ent = (id) => (reg && id ? reg.get(id) : null);

  for (const p of plan.problems) problems.push({ ...p });
  if (!plan.frozen) add('warning', 'not_frozen', null, null, 'plan is not frozen: arrays may be unsorted');

  // ---- ids and ordering ----------------------------------------------------------------------------------
  const seen = new Map();
  const claim = (id, what) => { if (seen.has(id)) add('error', 'duplicate_id', id, null, `id used by a ${seen.get(id)} and a ${what}`); else seen.set(id, what); };
  plan.flights.forEach((f) => claim(f.id, 'flight')); plan.parked.forEach((p) => claim(p.id, 'parked aircraft')); plan.ordnance.forEach((x) => claim(x.id, 'ordnance'));
  plan.impacts.forEach((x) => claim(x.id, 'impact')); plan.fires.forEach((x) => claim(x.id, 'fire')); plan.strafes.forEach((x) => claim(x.id, 'strafe')); plan.aa.forEach((x) => claim(x.id, 'AA site'));
  for (const g of plan.groups.values()) claim(g.id, 'group');
  const sorted = (arr, key, name) => { for (let i = 1; i < arr.length; i++) if (arr[i][key] < arr[i - 1][key]) { add('error', 'unsorted', name, null, `${name} is not sorted by ${key} (index ${i})`); return; } };
  sorted(plan.flights, 't0', 'flights'); sorted(plan.ordnance, 't0', 'ordnance'); sorted(plan.impacts, 't', 'impacts'); sorted(plan.fires, 't0', 'fires'); sorted(plan.strafes, 't0', 'strafes');

  // ---- flights ----------------------------------------------------------------------------------------------
  const stats = new Map();
  for (const f of plan.flights) {
    try { perfOf(f.type); } catch (e) { add('error', 'type', f.id, null, e.message); continue; }
    if (f.fate && !['recovered', 'shot_down', 'crashed', 'landed', 'ditched'].includes(f.fate.kind)) add('error', 'fate', f.id, f.fate.t, `unknown fate ${f.fate.kind}`);
    if (!f.fate) add('info', 'no_fate', f.id, f.t1, 'flight ends without a fate (still airborne / parked when its path ends)');
    if (f.leader && !plan.flightById.has(f.leader)) add('error', 'leader', f.id, null, `leader ${f.leader} is not in the plan`);
    if (f.group && !plan.groups.has(f.group)) add('error', 'group', f.id, null, `group ${f.group} is not in the plan`);
    if (o.physics !== false) {
      const r = checkFlight(f, { ground, dtFine: o.dtFine, dtCruise: o.dtCruise, clearance: o.clearance });
      stats.set(f.id, r.stats);
      for (const p of r.problems) add(p.severity, p.code, p.id, p.tw != null ? p.tw : p.t, p.n > 1 ? `${p.msg} (worst of ${p.n} samples, ${clock(p.t)}-${clock(p.t1)})` : p.msg);
    }
  }

  // ---- formation proximity: flights closer than a wing span while airborne ----------------------------------------
  if (o.proximity !== false && plan.flights.length > 1) {
    const step = o.proximityStep || 5, cell = 48, pairs = new Map();
    const tA = Math.min(...plan.flights.map((f) => f.t0)), tB = Math.max(...plan.flights.map((f) => f.t1));
    for (let t = Math.ceil(tA / step) * step; t <= tB; t += step) {
      const act = plan.frozen ? plan.activeFlights(t) : plan.flights.filter((f) => f.isActive(t));
      if (act.length < 2) continue;
      const grid = new Map(), pos = [];
      for (const f of act) {
        if (!AIRBORNE[f.phaseAt(t)]) continue;
        f.getPosition(t, _p);
        const rec = { f, x: _p.x, y: _p.y, z: _p.z };
        pos.push(rec);
        const k = `${Math.floor(_p.x / cell)},${Math.floor(_p.z / cell)}`;
        (grid.get(k) || grid.set(k, []).get(k)).push(rec);
      }
      for (const a of pos) {
        const cx = Math.floor(a.x / cell), cz = Math.floor(a.z / cell);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const l = grid.get(`${cx + i},${cz + j}`);
          if (!l) continue;
          for (const b of l) {
            if (b.f.id <= a.f.id) continue;
            const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), lim = 0.5 * (a.f.perf.span + b.f.perf.span);
            if (d < lim) {
              const k = `${a.f.id}|${b.f.id}`, cur = pairs.get(k);
              if (!cur) pairs.set(k, { a: a.f.id, b: b.f.id, t, d, n: 1, lim }); else { cur.n++; if (d < cur.d) { cur.d = d; cur.t = t; } }
            }
          }
        }
      }
    }
    for (const p of pairs.values()) add(p.d < p.lim * 0.5 ? 'error' : 'warning', 'proximity', p.a, p.t, `${p.a} and ${p.b} are ${p.d.toFixed(1)} m apart (wing span ${p.lim.toFixed(1)} m) at ${clock(p.t)}${p.n > 1 ? `, close on ${p.n} samples` : ''}`);
  }

  // ---- ordnance ---------------------------------------------------------------------------------------------
  const impactByOrd = new Map();
  for (const im of plan.impacts) if (im.ordnanceId) impactByOrd.set(im.ordnanceId, im);
  const ships = reg ? reg.list().filter((e) => e.length > 0 && e.getPosition && (e.kind === 'ship' || e.type)) : [];
  for (const x of plan.ordnance) {
    const f = plan.flightById.get(x.by);
    if (f) {
      if (!f.isActive(x.t0)) add('error', 'release_inactive', x.id, x.t0, `released by ${x.by} outside its sortie (${clock(f.t0)}-${clock(f.t1)})`);
      else {
        f.getPosition(x.t0, _p);
        const d = Math.hypot(_p.x - x.p0[0], _p.y - x.p0[1], _p.z - x.p0[2]);
        if (d > 4) add('error', 'release_off_path', x.id, x.t0, `release point is ${d.toFixed(1)} m from ${x.by}'s position at that time`);
        f.getVelocity(x.t0, _q);
        const dv = Math.hypot(_q.x - x.v0[0], _q.y - x.v0[1], _q.z - x.v0[2]);
        if (dv > 8) add('warning', 'release_velocity', x.id, x.t0, `release velocity differs from the aircraft's by ${dv.toFixed(1)} m/s`);
      }
    } else if (x.by && !ent(x.by)) add('warning', 'release_by', x.id, x.t0, `released by "${x.by}", which is neither a flight nor an entity`);
    const tgt = ent(x.targetId);
    if (x.targetId && !tgt) add('warning', 'target', x.id, x.t1, `target ${x.targetId} is not a registered entity`);
    const hb = tgt ? inHull(tgt, x.t1, x.p1, x.kind === 'torpedo' ? 6 : 3) : null;
    if (hb) {
      if ((x.result === 'hit' || x.result === 'dud') && !hb.inside) add('error', 'hit_off_target', x.id, x.t1, `${x.kind} "${x.result}" on ${x.targetId} arrives ${Math.max(hb.dx, 0).toFixed(0)} m abeam / ${Math.max(hb.dz, 0).toFixed(0)} m beyond the hull (is the ship moving?)`);
      if ((x.result === 'miss' || x.result === 'near_miss') && hb.inside && hb.dx < -1 && hb.dz < -1) add('warning', 'miss_on_target', x.id, x.t1, `${x.kind} marked ${x.result} ends inside ${x.targetId}'s hull`);
    }
    if ((x.result === 'hit') && !impactByOrd.has(x.id)) add('warning', 'hit_without_impact', x.id, x.t1, `${x.kind} hit has no Impact`);
    if (x.kind === 'torpedo') {
      if (x.result === 'hit' && x.waterRun != null && x.waterRun < TORPEDO.armDistance) add('error', 'torpedo_unarmed', x.id, x.t1, `water run ${x.waterRun.toFixed(0)} m is shorter than the arming distance ${TORPEDO.armDistance} m`);
      // track: land, shoals, other hulls in the way
      let aground = false;
      const blocked = new Set();
      for (let t = x.tw + 0.5; t < x.t1 - 0.4; t += 0.75) {
        x.getPosition(t, _p);
        const fl = floor(_p.x, _p.z);
        if (!aground && fl > -2.0) { add(fl >= 0 ? 'error' : 'warning', 'torpedo_ground', x.id, t, fl >= 0 ? 'torpedo track crosses land' : `torpedo track crosses water only ${(-fl).toFixed(1)} m deep`); aground = true; }
        for (const s of ships) {
          if (s.id === x.targetId || blocked.has(s.id)) continue;
          const hbx = inHull(s, t, [_p.x, _p.y, _p.z], -1);
          if (hbx && hbx.inside && -_p.y < (s.draught || 7)) { blocked.add(s.id); add('warning', 'torpedo_through_ship', x.id, t, `torpedo passes through ${s.id} on its way to ${x.targetId || 'nothing'} (depth ${(-_p.y).toFixed(1)} m)`); }
        }
      }
    } else if (x.nudge != null && x.nudge > 60) add('warning', 'nudge', x.id, x.t1, `trajectory bent ${x.nudge.toFixed(0)} m to reach its recorded strike point`);
  }

  // ---- impacts -----------------------------------------------------------------------------------------------
  for (const im of plan.impacts) {
    if (im.ordnanceId) {
      const x = plan.ordnanceById.get(im.ordnanceId);
      if (!x) add('error', 'impact_ordnance', im.id, im.t, `ordnance ${im.ordnanceId} is not in the plan`);
      else if (im.kind === 'magazine_explosion') { /* a consequence of the weapon, seconds later and deeper in the ship: linked, not co-located */ }
      else if (Math.abs(x.t1 - im.t) > 0.05 || Math.hypot(x.p1[0] - im.pos[0], x.p1[1] - im.pos[1], x.p1[2] - im.pos[2]) > 1.5) add('error', 'impact_mismatch', im.id, im.t, `impact is not where / when ${im.ordnanceId} ends`);
    } else if (NEEDS_ORD[im.kind]) add('warning', 'impact_without_ordnance', im.id, im.t, `${im.kind} on ${im.targetId || 'nothing'} has no ordnance (nothing is seen to arrive)`);
    const tgt = ent(im.targetId);
    if (im.targetId && !tgt) add('warning', 'target', im.id, im.t, `target ${im.targetId} is not a registered entity`);
    if (tgt && im.surface === 'ship') {
      const hb = inHull(tgt, im.t, im.pos, im.kind === 'torpedo_hit' ? 6 : 4);
      if (hb && !hb.inside) add('error', 'impact_off_ship', im.id, im.t, `${im.kind} is ${Math.max(hb.dx, hb.dz).toFixed(0)} m outside ${im.targetId}'s hull at that time`);
    }
    if (im.surface === 'ground' && H && H.isWater(im.pos[0], im.pos[2]) && Math.abs(im.pos[1]) < 1) add('warning', 'surface', im.id, im.t, 'impact marked "ground" lies on water');
    if (im.surface === 'water' && H && !H.isWater(im.pos[0], im.pos[2]) && ground(im.pos[0], im.pos[2]) > 1.5) add('warning', 'surface', im.id, im.t, 'impact marked "water" lies on land');
  }

  // ---- fires, strafes, AA, parked ------------------------------------------------------------------------------
  for (const f of plan.fires) {
    if (f.attach && !ent(f.attach)) add('warning', 'attach', f.id, f.t0, `fire attached to unknown entity ${f.attach}`);
    if (f.intensity[0][0] > f.t1 || f.intensity[f.intensity.length - 1][0] < f.t0) add('warning', 'fire_keys', f.id, f.t0, 'intensity keyframes lie outside the fire\'s life');
    if (!f.attach && H && f.kind !== 'oil' && H.isWater(f.pos[0], f.pos[2]) && f.pos[1] < 1) add('warning', 'fire_on_water', f.id, f.t0, `${f.kind} fire lies on open water`);
  }
  for (const s of plan.strafes) {
    const f = plan.flightById.get(s.by);
    if (!f) { add('error', 'strafe_by', s.id, s.t0, `strafing aircraft ${s.by} is not in the plan`); continue; }
    if (!f.isActive(s.t0) || !f.isActive(s.t1)) add('error', 'strafe_inactive', s.id, s.t0, `${s.by} is not flying during its strafing burst`);
    else {
      if (!f.state(0.5 * (s.t0 + s.t1), {}).firing) add('warning', 'strafe_firing', s.id, s.t0, `${s.by} is not marked firing during its burst`);
      f.getPosition(s.t0, _p);
      const r0 = Math.hypot(_p.x - s.p0[0], _p.y - s.p0[1], _p.z - s.p0[2]);
      if (r0 > 1500) add('warning', 'strafe_range', s.id, s.t0, `opens fire from ${r0.toFixed(0)} m`);
    }
    for (const p of [s.p0, s.p1]) if (Math.abs(p[1] - ground(p[0], p[2])) > 4) { add('warning', 'strafe_ground', s.id, s.t0, 'strafing line is not on the surface'); break; }
  }
  for (const a of plan.aa) if (a.attach && !ent(a.attach)) add('warning', 'attach', a.id, null, `AA site attached to unknown entity ${a.attach}`);
  for (const p of plan.parked) {
    try { perfOf(p.type); } catch (e) { add('error', 'type', p.id, null, e.message); continue; }
    const gy = ground(p.pos[0], p.pos[2]);
    if (Math.abs(p.pos[1] - gy) > 2.5) add('warning', 'parked_height', p.id, null, `parked ${(p.pos[1] - gy).toFixed(1)} m above the surface`);
    const g = perfOf(p.type).gear;
    if (H && g !== 'float' && g !== 'hull' && H.isWater(p.pos[0], p.pos[2])) add('warning', 'parked_in_water', p.id, null, 'land aircraft parked on water');
  }
  for (const g of plan.groups.values()) if (g.memberIds.length === 0) add('info', 'empty_group', g.id, null, 'group has no members');

  // ---- tables ---------------------------------------------------------------------------------------------------
  const tables = {};
  {
    const m = new Map();
    for (const f of plan.flights) { const k = `${f.side || '?'}|${f.wave != null ? f.wave : '-'}|${f.type}|${f.role || '-'}|${f.unit || '-'}`; m.set(k, (m.get(k) || 0) + 1); }
    const rows = [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    tables.aircraft = ['side wave type   role          unit            n', ...rows.map(([k, n]) => { const [s, w, t, r, u] = k.split('|'); return `${s.padEnd(4)} ${String(w).padEnd(4)} ${t.padEnd(6)} ${r.padEnd(13)} ${u.padEnd(14)} ${String(n).padStart(3)}`; }),
      `total flights ${plan.flights.length}, parked ${plan.parked.length}`];
  }
  {
    const m = new Map();
    for (const x of plan.ordnance) { const k = `${x.kind}|${x.result}`; m.set(k, (m.get(k) || 0) + 1); }
    const kinds = [...new Set(plan.ordnance.map((x) => x.kind))].sort();
    tables.ordnance = ['kind          hit near_miss miss  dud total', ...kinds.map((k) => { const c = (r) => m.get(`${k}|${r}`) || 0; return `${k.padEnd(12)} ${String(c('hit')).padStart(4)} ${String(c('near_miss')).padStart(9)} ${String(c('miss')).padStart(4)} ${String(c('dud')).padStart(4)} ${String(c('hit') + c('near_miss') + c('miss') + c('dud')).padStart(5)}`; })];
  }
  {
    const m = new Map();
    for (const im of plan.impacts) {
      const k = im.targetId || `(${im.surface})`;
      if (!m.has(k)) m.set(k, { kinds: new Map(), mins: new Map() });
      const r = m.get(k);
      r.kinds.set(im.kind, (r.kinds.get(im.kind) || 0) + 1);
      const mm = clock(im.t).slice(0, 5);
      r.mins.set(mm, (r.mins.get(mm) || 0) + 1);
    }
    tables.impacts = ['target               impacts by kind  |  by minute', ...[...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, r]) => `${k.padEnd(20)} ${[...r.kinds.entries()].map(([a, b]) => `${a} x${b}`).join(', ')}  |  ${[...r.mins.entries()].map(([a, b]) => `${a} x${b}`).join(' ')}`)];
  }
  {
    const lost = plan.flights.filter((f) => f.fate && ['shot_down', 'crashed', 'ditched'].includes(f.fate.kind)).sort((a, b) => a.fate.t - b.fate.t);
    tables.losses = ['time     aircraft                   type  unit           fate       cause', ...lost.map((f) => `${clock(f.fate.t)} ${f.id.padEnd(26)} ${f.type.padEnd(5)} ${(f.unit || '-').padEnd(14)} ${f.fate.kind.padEnd(10)} ${f.fate.cause || ''}`), `total ${lost.length}`];
    const fm = new Map();
    for (const f of plan.flights) { const k = `${f.side}|${f.fate ? f.fate.kind : 'none'}`; fm.set(k, (fm.get(k) || 0) + 1); }
    tables.fates = [...fm.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${k.replace('|', ' ').padEnd(16)} ${n}`);
    const pk = new Map();
    for (const p of plan.parked) { const k = `${p.base || '-'}|${p.type}|${p.fate ? p.fate.kind : 'intact'}`; pk.set(k, (pk.get(k) || 0) + 1); }
    tables.parked = [...pk.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${k.split('|').map((s) => s.padEnd(12)).join(' ')} ${n}`);
  }
  if (stats.size) tables.physics = [STATS_HEADER, ...plan.flights.filter((f) => stats.has(f.id)).map((f) => statsLine(f, stats.get(f.id)))];
  tables.totals = [`flights ${plan.flights.length}  parked ${plan.parked.length}  groups ${plan.groups.size}  ordnance ${plan.ordnance.length}  impacts ${plan.impacts.length}  fires ${plan.fires.length}  strafes ${plan.strafes.length}  aa sites ${plan.aa.length}`,
    `time span ${clock(plan.t0)} - ${clock(plan.t1)}`];

  const counts = { error: 0, warning: 0, info: 0 };
  for (const p of problems) counts[p.severity] = (counts[p.severity] || 0) + 1;
  problems.sort((a, b) => (sev(a) - sev(b)) || ((a.t || 0) - (b.t || 0)));
  return { problems, counts, tables, stats, ok: counts.error === 0 };
}
const sev = (p) => (p.severity === 'error' ? 0 : p.severity === 'warning' ? 1 : 2);

/** Printable report.  o.max: maximum problem lines per severity (default 60);  o.physics: include the per-flight table. */
export function formatReport(r, o = {}) {
  const out = [], max = o.max || 60;
  const sec = (title, lines) => { if (lines && lines.length) { out.push('', `== ${title} ==`, ...lines); } };
  sec('TOTALS', r.tables.totals);
  sec('AIRCRAFT BY SIDE / WAVE / TYPE / ROLE / UNIT', r.tables.aircraft);
  sec('PARKED AIRCRAFT (base, type, fate)', r.tables.parked);
  sec('ORDNANCE BY KIND AND RESULT', r.tables.ordnance);
  sec('IMPACTS BY TARGET AND MINUTE', r.tables.impacts);
  sec('LOSSES', r.tables.losses);
  sec('FATES', r.tables.fates);
  if (o.physics !== false) sec('FLIGHT ENVELOPES (kn, g, deg, m/s, m)', r.tables.physics);
  for (const s of ['error', 'warning', 'info']) {
    const list = r.problems.filter((p) => p.severity === s);
    if (!list.length) continue;
    if (s === 'info' && !o.info) { out.push('', `== ${list.length} notes (pass info: true to list) ==`); continue; }
    out.push('', `== ${list.length} ${s.toUpperCase()}${list.length > 1 ? 'S' : ''} ==`);
    for (const p of list.slice(0, max)) out.push(`  [${p.code}] ${clock(p.t)} ${p.id || ''}: ${p.msg}`);
    if (list.length > max) out.push(`  ... and ${list.length - max} more`);
  }
  out.push('', r.ok ? `PLAN OK (${r.counts.warning} warnings)` : `PLAN HAS ${r.counts.error} ERROR(S), ${r.counts.warning} warning(s)`);
  return out.join('\n');
}
