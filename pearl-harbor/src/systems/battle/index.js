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
import { T } from '../../core/timeutil.js';

export const BUILDERS = ['ground', 'fleetops', 'wave1', 'wave2', 'usair'];
const isNode = typeof window === 'undefined';

async function exists(url) {
  if (isNode) {
    const fs = await import('node:fs'), { fileURLToPath } = await import('node:url');
    return fs.existsSync(fileURLToPath(url));
  }
  // only 404 / 410 mean absent: a host that refuses HEAD (405, 501) still serves the file
  try { const r = await fetch(url, { method: 'HEAD', cache: 'no-cache' }); return r.ok || (r.status !== 404 && r.status !== 410); } catch (e) { return true; }   // the import has its own try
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
  // bt3: ship records reconciled by hand with the weapon of the plan that delivered them (data/ground.json shipRecords)
  const SR = plan.ground && plan.ground.data && plan.ground.data.shipRecords, REC = new Map(((SR && SR.records) || []).map((r) => [r.id, r]));
  const KIND = { torpedo: 'torpedo_hit', torpedo_hit: 'torpedo_hit', bomb: 'bomb_hit', bomb_hit: 'bomb_hit', magazine: 'magazine_explosion', magazine_explosion: 'magazine_explosion', near_miss: 'bomb_water', bomb_water: 'bomb_water', aircraft_crash: 'aircraft_crash', crash: 'aircraft_crash' };
  for (const h of ships.hits || []) {
    try {
      if (h.id && REC.has(h.id) && reconcile(app, plan, h, REC.get(h.id), n)) continue;
      const kind = KIND[h.kind] || h.kind, targetId = h.targetId || h.shipId || h.ship || null, t = h.t;
      const e = targetId ? app.registry.get(targetId) : null;
      let pos = h.pos || null;
      if (!pos && e && h.local && e.localToWorld) pos = e.localToWorld(typeof t === 'number' ? t : 0, h.local).toArray();
      if (!pos && e) pos = e.getPosition(typeof t === 'number' ? t : 0).toArray();
      if (!pos) continue;
      const dup = plan.impacts.find((i) => i.targetId === targetId && (i.kind === kind || (kind === 'bomb_water' && i.kind === 'bomb_ground' && i.ordnanceId)) && Math.abs(i.t - t) < 25 && Math.hypot(i.pos[0] - pos[0], i.pos[2] - pos[2]) < 45);   // bt3: a near miss on a dock edge is a ground burst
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
 * bt3: machine guns on every US ship that fires (data/ground.json shipLightAA).  A ship with an AA envelope but no light site gets
 * machine-gun sites (`aa_<ship>_mgN`) at the model's .50 / .30 / 1.1-inch anchors when it has them, else at the bridge wings and the
 * after superstructure; every light site (new or the ships system's) opens `leadS` before the ship's heavy guns, not before notBefore.
 * Returns { added, retimed, ships }.
 */
const LIGHT = { '.50': 1, '.30': 1, '1.1in': 1 };
function lightAA(app, plan) {
  const L = plan.ground && plan.ground.data && plan.ground.data.shipLightAA;
  const out = { added: 0, retimed: 0, ships: [] };
  if (!L || !app.registry) return out;
  const lead = L.leadS || 90, floor = T(L.notBefore || '07:55:30');
  const early = (act) => {
    const a = act.map((k) => [k[0], k[1]]), i0 = a.findIndex((k) => k[1] > 0);
    if (i0 < 0) return a;
    for (let i = 0; i <= i0; i++) a[i][0] = Math.max(floor + (i === i0 && i0 > 0 ? 20 : 0), a[i][0] - lead);
    for (let i = 1; i < a.length; i++) if (a[i][0] <= a[i - 1][0]) a[i][0] = a[i - 1][0] + 1;
    return a;
  };
  const byShip = new Map();
  for (const s of plan.aa) if (s.attach) { if (!byShip.has(s.attach)) byShip.set(s.attach, []); byShip.get(s.attach).push(s); }
  for (const [id, sites] of byShip) {
    const e = app.registry.get(id);
    if (!e || e.side !== 'us' || !(e.length > 0)) continue;
    const act = sites[0].activity;
    if (!act || !act.some((k) => k[1] > 0)) continue;
    const mg = early(act), light = sites.filter((s) => LIGHT[s.caliber]);
    for (const s of light) { s.activity = mg.map((k) => k.slice()); out.retimed++; }
    if (light.length) continue;
    const n = (L.sitesByType && (L.sitesByType[e.type] || L.sitesByType.default)) || 2, A = e.anchors || {};
    const anchors = (A.aa || []).filter((g) => LIGHT[g.caliber]).map((g) => g.pos);
    const B = e.beam || 15, Lm = e.length, br = A.bridge || [0, 10, -0.22 * Lm], dk = (A.decks && A.decks[0] && A.decks[0].y) || br[1] - 8;
    const est = [[-0.36 * B, br[1] - 2.5, br[2] + 3], [0.36 * B, br[1] - 2.5, br[2] + 3], [-0.3 * B, dk + 3.5, 0.28 * Lm], [0.3 * B, dk + 3.5, 0.28 * Lm]];
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(anchors.length ? anchors[Math.floor((i + 0.5) * anchors.length / n) % anchors.length] : est[i % est.length]);
    const rate = (L.rateByType && (L.rateByType[e.type] || L.rateByType.default)) || L.rate || 9;      // bt5: a battleship site is a pair of guns
    pts.forEach((p, i) => { if (plan.addAASite({ id: `aa_${id}_mg${i + 1}`, attach: id, local: p.slice(), caliber: L.caliber || '.50', rate, activity: mg.map((k) => k.slice()), side: 'us', note: 'machine guns (bt3: data/ground.json shipLightAA)' })) out.added++; });
    out.ships.push(id);
  }
  return out;
}

/**
 * bt3: one ship record that the generic rule could not match, reconciled with the weapon that delivered it (data/ground.json shipRecords).
 *   deliver  the record IS the Impact of that weapon: the Impact takes the record's id (plan.renameImpact), keeps the weapon's time and place
 *   alias    an effect of that weapon's arrival with no explosion of its own: an Impact of r.kind (a kind fx draws) at the weapon's end point and time
 * The record's own time / place / kind are kept on the Impact as `record`.  Returns false (generic merge) when the weapon is missing.
 */
function reconcile(app, plan, h, r, n) {
  const o = plan.ordnanceById.get(r.ordnance), targetId = h.targetId || h.shipId || h.ship || null;
  const warn = (msg) => { plan.problems.push({ severity: 'warning', code: 'ships_hit', id: h.id, t: h.t, msg }); return false; };
  if (!o) return warn(`record ${h.id}: weapon ${r.ordnance} is not in the plan - merged as recorded`);
  if (plan._ids.has(h.id)) return warn(`record ${h.id}: the id is taken`);
  const record = { t: h.t, kind: h.kind, targetId, local: h.local || null, note: h.note || null, action: r.action, source: r.source || null };
  let im = null;
  if (r.action === 'deliver') {
    const old = plan.impacts.find((i) => i.ordnanceId === o.id);
    if (!old) return warn(`record ${h.id}: ${o.id} has no Impact to carry the record`);
    im = plan.renameImpact(old.id, h.id);
    if (!im) return warn(`record ${h.id}: could not rename ${old.id}`);
    im.note = `${r.what || im.note}${im.note ? ` (${im.note})` : ''}`;
  } else if (r.action === 'alias') {
    im = plan.addImpact({ id: h.id, t: o.t1, kind: r.kind || 'shell_splash', pos: o.p1.slice(), targetId, surface: r.surface || 'water', size: r.size || 0.3, ordnanceId: o.id, by: o.by, note: r.what || h.note || '' });
    if (!im) return warn(`record ${h.id}: could not add the alias Impact`);
  } else return warn(`record ${h.id}: unknown action ${r.action}`);
  im.record = record;
  (plan.reconciled = plan.reconciled || []).push({ id: h.id, action: r.action, ordnance: o.id, by: o.by, recordT: h.t, t: im.t, dt: im.t - h.t, kind: im.kind, recordKind: h.kind, what: r.what || null, source: r.source || null });
  n.reconciled = (n.reconciled || 0) + 1;
  return true;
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
  try { plan.lightAA = lightAA(app, plan); } catch (e) { plan.problems.push({ severity: 'warning', code: 'light_aa', id: null, t: null, msg: `ship machine guns failed: ${e.message}` }); }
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
