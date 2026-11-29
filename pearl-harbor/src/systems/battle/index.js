// Battle system (id "battle"): builds the battle plan once, registers its entities and publishes it as app.plan.
//
//   app.plan            BattlePlan (ARCHITECTURE section 7), frozen
//   event 'plan-ready'  emitted on app.events with the plan when it is available
//   app.getSystem('battle').kit        the FlightKit used to build it (formations, ordnance, perf ...)
//   app.getSystem('battle').validate() run validate.js on the live plan (console helper; returns the report object)
//
// The choreography lives in builder modules next to this file, each exporting  async build(app, plan, kit):
//   ground.js (parked aircraft: plan.parked, plan.claimParked)   fleetops.js (carrier deck operations, scouts)   wave1.js   wave2.js   usair.js
// Whichever exist are run in that order.  With none present, or with ?battle=demo, demo.js supplies a compact
// demonstration plan.  ?battle=wave1,usair restricts the build to the named modules; ?battle=none gives an empty plan.
//
// Renderer-free: buildPlan(app) also runs in node (tools/plan-check.mjs).
import { BattlePlan } from './plan.js';
import * as THREE from 'three';
import { createKit } from './flightkit.js';
import { summarise } from './summary.js';
import { finishCrews } from './crews.js';

export const BUILDERS = ['ground', 'fleetops', 'wave1', 'wave2', 'usair'];
const isNode = typeof window === 'undefined';

async function exists(url) {
  if (isNode) {
    const fs = await import('node:fs'), { fileURLToPath } = await import('node:url');
    return fs.existsSync(fileURLToPath(url));
  }
  try { const r = await fetch(url, { method: 'HEAD', cache: 'no-cache' }); return r.ok; } catch (e) { return false; }
}

/** Fold what the ships system publishes (fires, AA sites, hits) into the plan.  Every field is optional. */
function mergeShips(app, plan) {
  const ships = app.getSystem ? app.getSystem('ships') : null;
  if (!ships) return { fires: 0, aa: 0, hits: 0 };
  const n = { fires: 0, aa: 0, hits: 0 };
  const has = (id) => plan._ids.has(id);
  for (const f of ships.fires || []) { if (f.id && has(f.id)) continue; if (plan.addFire(f)) n.fires++; }
  for (const a of ships.aaSites || ships.aa || []) { if (a.id && has(a.id)) continue; if (plan.addAASite(a)) n.aa++; }
  // hits: the ships' own damage timeline.  A hit already delivered by ordnance in the plan (same ship, same kind
  // of weapon, within 25 s and 45 m) is not added twice; the rest become Impacts without ordnance so that every
  // documented explosion is seen even before the air choreography covers it.
  const KIND = { torpedo: 'torpedo_hit', torpedo_hit: 'torpedo_hit', bomb: 'bomb_hit', bomb_hit: 'bomb_hit', magazine: 'magazine_explosion', magazine_explosion: 'magazine_explosion', near_miss: 'bomb_water', bomb_water: 'bomb_water', aircraft_crash: 'aircraft_crash', crash: 'aircraft_crash' };
  for (const h of ships.hits || []) {
    try {
      const kind = KIND[h.kind] || h.kind, targetId = h.targetId || h.shipId || h.ship || null, t = h.t;
      const e = targetId ? app.registry.get(targetId) : null;
      let pos = h.pos || null;
      if (!pos && e && h.local && e.localToWorld) pos = e.localToWorld(typeof t === 'number' ? t : 0, h.local).toArray();
      if (!pos && e) pos = e.getPosition(typeof t === 'number' ? t : 0).toArray();
      if (!pos) continue;
      const dup = plan.impacts.find((i) => i.targetId === targetId && i.kind === kind && Math.abs(i.t - t) < 25 && Math.hypot(i.pos[0] - pos[0], i.pos[2] - pos[2]) < 45);
      if (dup) continue;
      // delivered by a weapon of the plan that did not explode (a dud) or whose Impact carries another kind: not a second, unexplained explosion
      if ((kind === 'bomb_hit' || kind === 'torpedo_hit') && plan.ordnance.some((x) => x.targetId === targetId && (x.result === 'dud' || x.result === 'hit') && Math.abs(x.t1 - t) < 25 && Math.hypot(x.p1[0] - pos[0], x.p1[2] - pos[2]) < 45)) { n.duds = (n.duds || 0) + 1; continue; }
      let k2 = kind;
      if (kind === 'magazine_explosion') {
        // the blast of a neighbour's magazine sweeping this ship (Vestal beside Arizona) is that explosion's effect, not a second one
        const big = (ships.hits || []).find((q) => q !== h && KIND[q.kind] === 'magazine_explosion' && Math.abs(q.t - t) < 3 && (q.size || 0) > (h.size || 0) && (q.targetId || q.shipId || q.ship) !== targetId);
        const be = big ? app.registry.get(big.targetId || big.shipId || big.ship) : null;
        if (be && e && be.getPosition(t).distanceTo(e.getPosition(t)) < 180) { n.skipped = (n.skipped || 0) + 1; (plan.mergeNotes = plan.mergeNotes || []).push(`${h.id}: blast of ${big.id} on ${targetId} - not merged as an explosion of its own`); continue; }
        if (plan.impacts.some((i) => i.kind === kind && i.targetId === targetId && Math.abs(i.t - t) < 25)) continue;
      }
      if (kind === 'aircraft_crash') {
        // the aircraft that fell there is in the plan (its own crash Impact stands, wherever beside the ship it came down)
        const P = new THREE.Vector3(), sp = e ? e.getPosition(t) : new THREE.Vector3(pos[0], pos[1], pos[2]);
        const fell = plan.flights.find((f) => f.fate && (f.fate.kind === 'shot_down' || f.fate.kind === 'crashed') && Math.abs(f.fate.t - t) < 50 && P.set(f.fate.pos[0], f.fate.pos[1], f.fate.pos[2]).distanceTo(sp) < 350);
        if (fell) { n.matchedCrashes = (n.matchedCrashes || 0) + 1; continue; }
        // no aircraft came down here: a ship under way striking something is a ramming (Monaghan and the midget submarine)
        const st = e && e.state ? e.state(t) : null;
        if (st && st.underway && !/aircraft|plane|bomber|fighter/i.test(h.note || '')) k2 = 'ramming';
      }
      if (plan.addImpact({ id: h.id && !has(h.id) ? h.id : undefined, t, kind: k2, pos, local: h.local, targetId, surface: h.surface || (kind === 'bomb_water' ? 'water' : 'ship'), size: k2 === 'ramming' ? undefined : h.size, note: h.note || 'from the ships system', by: h.by })) n.hits++;
    } catch (err) { plan.problems.push({ severity: 'warning', code: 'ships_hit', id: h && h.id, t: null, msg: `could not merge a ships hit: ${err.message}` }); }
  }
  return n;
}

/**
 * Build the whole plan.
 * @param {object} app     the App (browser) or createNodeApp() (node)
 * @param {object} [o]     mode: 'demo' | 'none' | 'wave1,usair' ... (default: URL parameter ?battle=, else every builder present);
 *                         strict: throw on invalid records instead of logging them
 * @returns {Promise<BattlePlan>} frozen, entities registered, app.plan set, 'plan-ready' emitted
 */
export async function buildPlan(app, o = {}) {
  const plan = new BattlePlan({ strict: !!o.strict });
  // diagnostics: the plan exactly as the builders leave it, without the kinematic finish (Flight.finalize: C1 joins, rate-limited
  // bank) and the bt2 round's egress fix - o.raw, ?kin=raw in the browser, BT2_RAW=1 in node.  Before / after comparisons only.
  plan.raw = o.raw != null ? !!o.raw : ((app.params && app.params.str ? app.params.str('kin') === 'raw' : false) || (isNode && typeof process !== 'undefined' && process.env && process.env.BT2_RAW === '1'));
  const kit = createKit(app, plan);
  const mode = o.mode != null ? o.mode : (app.params && app.params.str ? app.params.str('battle') : null);
  const only = mode && mode !== 'demo' && mode !== 'none' ? String(mode).split(',').map((s) => s.trim()) : null;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0), t0 = now();
  plan.timing = {};      // ms per builder and for the closing steps (diagnostics only)
  if (mode !== 'demo' && mode !== 'none') {
    for (const name of BUILDERS) {
      if (only && !only.includes(name)) continue;
      const url = new URL(`./${name}.js`, import.meta.url).href;
      if (!(await exists(url))) continue;
      try {
        const m = await import(url);
        if (typeof m.build !== 'function') throw new Error(`${name}.js must export async function build(app, plan, kit)`);
        const tb = now();
        await m.build(app, plan, kit);
        plan.timing[name] = Math.round(now() - tb);
        plan.sources.push(name);
      } catch (e) {
        plan.problems.push({ severity: 'error', code: 'builder', id: name, t: null, msg: `${name}.js failed: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}` });
        console.error(`[battle] builder ${name} failed`, e);
        if (o.strict) throw e;
      }
    }
  }
  if (mode === 'demo' || (mode !== 'none' && !plan.sources.length)) {
    const m = await import(new URL('./demo.js', import.meta.url).href);
    await m.build(app, plan, kit);
    plan.sources.push('demo');
  }
  const te = now();
  if (plan.wave1 && plan.wave1.encounters) { try { plan.wave1.encounters.finish(); } catch (e) { plan.problems.push({ severity: 'error', code: 'builder', id: 'encounters', t: null, msg: `finishing the held-back aircraft failed: ${e.message}` }); } }
  plan.timing.finish = Math.round(now() - te);
  const tc = now();
  plan.merged = mergeShips(app, plan);
  plan.freeze();
  try { plan.crews = finishCrews(plan); for (const m of plan.crews.problems) plan.problems.push({ severity: 'warning', code: 'crews', id: null, t: null, msg: m }); } catch (e) { plan.problems.push({ severity: 'warning', code: 'crews', id: null, t: null, msg: `drop tanks / command titles failed: ${e.message}` }); }
  plan.registerEntities(app.registry);
  try { summarise(app, plan); } catch (e) { plan.problems.push({ severity: 'warning', code: 'summary', id: null, t: null, msg: `plan summary failed: ${e.message}` }); }
  plan.timing.close = Math.round(now() - tc);
  plan.buildMs = now() - t0;
  app.plan = plan;
  if (app.events) app.events.emit('plan-ready', plan);
  return { plan, kit };
}

export default {
  id: 'battle',
  plan: null,
  kit: null,
  async init(app) {
    const { plan, kit } = await buildPlan(app);
    this.plan = plan; this.kit = kit;
    const errs = plan.problems.filter((p) => p.severity === 'error');
    if (app.dev) console.info(`[battle] plan from ${plan.sources.join(', ')}: ${plan.flights.length} flights, ${plan.parked.length} parked, ${plan.ordnance.length} ordnance, ${plan.impacts.length} impacts, ${plan.fires.length} fires in ${plan.buildMs.toFixed(0)} ms${errs.length ? ` - ${errs.length} build error(s)` : ''}`);
    for (const e of errs.slice(0, 10)) console.warn(`[battle] ${e.id || ''} ${e.msg}`);
  },
  update(app) {
    // keep the per-frame caches warm: every consumer asking for the same sim time shares one scan
    if (this.plan) { this.plan.activeFlights(app.time.sim); this.plan.firesActive(app.time.sim); }
  },
  /** Console helper: audit the live plan.  Returns { problems, counts, tables, ok }; prints the report. */
  async validate(o = {}) {
    const v = await import('./validate.js');
    const r = v.validatePlan(this.plan, this._app || window.__ph.app, o);
    console.log(v.formatReport(r, o));
    return r;
  },
};
