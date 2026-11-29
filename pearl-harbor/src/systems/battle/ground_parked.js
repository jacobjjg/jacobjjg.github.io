// Parked and moored aircraft: placement on the researched rows, deterministic fates that meet the researched
// totals per base and type, claims by the wave builders, Fires of the burning aircraft.  Renderer-free.
import { T } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import { toWorld } from '../../core/geo.js';

const DEG = Math.PI / 180;
const h01 = (s, k = 0) => ((hashString(`${s}:${k}`) >>> 4) & 0xffffff) / 0xffffff;
const SHORT = { wheeler_field: 'wheeler', hickam_field: 'hickam', bellows_field: 'bellows', haleiwa_field: 'haleiwa', ford_island_nas: 'ford', kaneohe_nas: 'kaneohe', ewa_mcas: 'ewa', john_rodgers_airport: 'rodgers' };
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const isD = (k) => k === 'burned' || k === 'destroyed';

/** Plan-view footprint of an aircraft: two oriented rectangles (fuselage, wing) as [cx, cz, ux, uz, halfLong, halfWide]. */
export function footprint(x, z, headingDeg, span, length) {
  const fx = Math.sin(headingDeg * DEG), fz = -Math.cos(headingDeg * DEG);        // forward
  return [
    [x - fx * length * 0.08, z - fz * length * 0.08, fx, fz, length / 2, Math.max(0.7, length * 0.07)],
    [x + fx * length * 0.14, z + fz * length * 0.14, -fz, fx, span / 2, Math.max(0.9, span * 0.085)],
  ];
}
function rectsOverlap(a, b) {
  const axes = [[a[2], a[3]], [-a[3], a[2]], [b[2], b[3]], [-b[3], b[2]]];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  for (const [ax, az] of axes) {
    const ra = a[4] * Math.abs(a[2] * ax + a[3] * az) + a[5] * Math.abs(-a[3] * ax + a[2] * az);
    const rb = b[4] * Math.abs(b[2] * ax + b[3] * az) + b[5] * Math.abs(-b[3] * ax + b[2] * az);
    if (Math.abs(dx * ax + dz * az) > ra + rb) return false;
  }
  return true;
}
/** Do two footprints touch? */
export function fouls(A, B) { for (const a of A) for (const b of B) if (rectsOverlap(a, b)) return true; return false; }
/** Is the point inside the oriented rectangle of a building (installations target / object), grown by `margin`? */
export function inBuilding(b, x, z, margin = 0) {
  const h = (b.headingDeg != null ? b.headingDeg : b.h || 0) * DEG, L = (b.length != null ? b.length : b.L) || 0, W = (b.width != null ? b.width : b.W) || 0;
  const fx = Math.sin(h), fz = -Math.cos(h), dx = x - b.x, dz = z - b.z;
  return Math.abs(dx * fx + dz * fz) <= L / 2 + margin && Math.abs(-dx * fz + dz * fx) <= W / 2 + margin;
}
const BUILDING_KINDS = /hangar|barracks|shop|building|warehouse|tower|depot|tank|quarters|mess|hospital|terminal|shed|store/i;

export function buildParked(app, plan, kit, D, ins, G) {
  const rowsAll = ins ? ins.parkingRows || [] : [];
  const buildings = ins ? (ins.targets || []).filter((b) => (b.height || 0) > 2.5 && BUILDING_KINDS.test(b.kind || '')) : [];
  const S = { group: new Map(), fate: new Map(), claimed: new Set(), cls: new Map(), groups: [] };   // id -> group; id -> the fate object this module set; ids claimed by an attacker
  G._state = S;
  G.footprint = footprint; G.fouls = fouls;
  const reservedBy = new Map();
  for (const [fid, r] of Object.entries(D.reserved || {})) if (Array.isArray(r)) reservedBy.set(`${r[0]}|${r[1]}|${r[2]}|${r[3]}`, fid);

  for (const [base, B] of Object.entries(D.bases)) {
    const placedFp = [];
    const nearBuildings = buildings.filter((b) => { const r0 = rowsAll.find((r) => r.base === base); return !r0 || Math.hypot(b.x - r0.x, b.z - r0.z) < 4000; });
    for (const u of B.unplaced || []) G.unplaced.push({ base, ...u });
    for (const g of B.groups) {
      const TY = D.types[g.model], gid = `${SHORT[base] || slug(base)}_${slug(g.id ? `${g.model}_${g.id}` : g.model)}`;
      // ---- slots -------------------------------------------------------------------------------------------------
      const slots = [], perType = {};
      for (const r of rowsAll) {
        if (r.base !== base) continue;
        const k = (perType[r.type] = (perType[r.type] || 0) + 1) - 1;
        const wanted = g.rowIds ? g.rowIds.includes(r.id) : (g.rows || []).includes(r.type) && !(g.excludeRowIds || []).includes(r.id);
        if (!wanted) continue;
        const ux = Math.sin(r.headingDeg * DEG), uz = -Math.cos(r.headingDeg * DEG), n = Math.max(1, r.count), sp = r.spacing || (r.length / Math.max(1, n - 1)) || 14;
        for (let i = 0; i < n; i++) slots.push({ x: r.x + ux * (i - (n - 1) / 2) * sp, z: r.z + uz * (i - (n - 1) / 2) * sp, heading: r.aircraftHeadingDeg, row: r.id, rowType: r.type, rowNo: k, i, afloat: !!r.afloat });
      }
      if (g.line) {
        const c = toWorld(g.line.lat, g.line.lon, 0), ux = Math.sin(g.line.axis * DEG), uz = -Math.cos(g.line.axis * DEG), n = g.line.count;
        for (let i = 0; i < n; i++) slots.push({ x: c.x + ux * (i - (n - 1) / 2) * g.line.spacing, z: c.z + uz * (i - (n - 1) / 2) * g.line.spacing, heading: g.line.noseHeading, row: `${gid}_line`, rowType: g.model, rowNo: 0, i, basis: 'interpolated' });
      }
      for (const [j, e] of (g.extra || []).entries()) slots.push({ x: e.x, z: e.z, heading: e.heading, row: `${gid}_extra`, rowType: g.model, rowNo: 9, i: j, basis: e.basis || 'interpolated', note: e.note });
      // ---- reserved slots (aircraft that fly) and validity --------------------------------------------------------
      let flown = 0;
      const free = [];
      for (const s of slots) {
        const fid = reservedBy.get(`${base}|${s.rowType}|${s.rowNo}|${s.i}`);
        const y = s.afloat ? 0 : kit.ground(s.x, s.z);
        if (fid) { G.reserved[fid] = { base, pos: [s.x, y, s.z], heading: s.heading, row: s.row, index: s.i, model: g.model }; flown++; continue; }
        const fp = footprint(s.x, s.z, s.heading, TY.span, TY.length);
        let why = null;
        if (!s.afloat && kit.isWater(s.x, s.z)) why = 'in the water';
        else if (s.afloat && !kit.isWater(s.x, s.z)) why = 'mooring on land';
        else if (!s.afloat && nearBuildings.some((b) => inBuilding(b, s.x, s.z, TY.span * 0.3))) why = 'inside a building';
        else if (placedFp.some((o) => fouls(o, fp))) why = 'fouls another aircraft';
        if (why) { G.notes.push(`${base} ${g.model}: slot ${s.row}[${s.i}] left empty (${why})`); continue; }
        s.y = y; s.fp = fp; free.push(s); placedFp.push(fp);
      }
      flown = Math.max(flown, g.flown || 0);
      const avail = g.allHangared ? 0 : Math.max(0, g.onHand - flown);
      // more places than aircraft: leave the surplus places empty (which ones: hash)
      while (free.length > avail) { const [gone] = free.splice(Math.floor(h01(gid, free.length) * free.length), 1); placedFp.splice(placedFp.indexOf(gone.fp), 1); }
      // ---- records ---------------------------------------------------------------------------------------------------
      const recs = [];
      for (const [n, s] of free.entries()) {
        const model = g.alternate && (s.i + s.rowNo) % 2 === 1 ? g.alternate : g.model, MT = D.types[model] || TY;
        const info = { model, base, row: s.row, rowIndex: s.i, group: gid, span: MT.span, length: MT.length, tail: 1 + ((hashString(gid) + n * 7) % 97) };
        if (MT.standIn) { info.standIn = true; info.standInNote = MT.standInNote; }
        if (g.unitCodes) info.unitCode = g.unitCodes[Math.floor(h01(`${gid}:${s.rowNo}`, 1) * g.unitCodes.length) % g.unitCodes.length];
        if (s.afloat) info.afloat = true;
        if (s.basis) info.basis = s.basis;
        const named = (B.named || []).find((q) => q.model === g.model && q.index === s.i);
        const rec = plan.addParked({ id: `pk_${gid}_${String(n + 1).padStart(2, '0')}`, type: MT.type, base, pos: [s.x, s.y, s.z], heading: s.heading, fate: null, side: g.model === 'light' ? 'civ' : 'us', name: named ? named.name : `${model} at ${SHORT[base] || base}`, info });
        if (!rec) continue;
        rec._slot = s; rec._named = named || null;
        recs.push(rec); S.group.set(rec.id, gid);
      }
      const hangN = g.onHand - flown - recs.length, hd = g.hangar || {};
      // ---- baseline fates ------------------------------------------------------------------------------------------
      let nD = Math.max(0, g.destroyed - (hd.destroyed || 0)), nM = Math.max(0, g.damaged - (hd.damaged || 0));
      if (nD + nM > recs.length) { const over = nD + nM - recs.length; G.notes.push(`${base} ${g.model}: ${over} casualties more than aircraft outdoors - moved to the hangars`); const m = Math.min(nM, over); nM -= m; nD -= over - m; }
      const hangD = g.destroyed - nD, hangM = g.damaged - nM;
      if (hangN > 0 || hangD > 0 || hangM > 0) G.hangared.push({ base, model: g.model, group: gid, count: Math.max(0, hangN), destroyed: hangD, damaged: hangM, t: hd.t ? T(hd.t) : null, building: hd.building || null });
      const atk = (B.attacks || []).map((a) => ({ ...a, t0: T(a.t0), t1: T(a.t1) }));
      const scored = recs.map((r) => {
        const s = r._slot, u = s.rowNo * 13.7 + s.i * 0.42, i0 = Math.floor(u), fr = u - i0, sm = fr * fr * (3 - 2 * fr);
        return { r, score: (1 - sm) * h01(gid, i0) + sm * h01(gid, i0 + 1) + 0.22 * h01(r.id, 2) + (r._named ? 9 : 0) };
      }).sort((a, b) => b.score - a.score || (a.r.id < b.r.id ? -1 : 1));
      const namedDamaged = recs.filter((r) => r._named && r._named.fate && r._named.fate.kind === 'damaged').length;
      let dLeft = nD, mLeft = nM - namedDamaged;
      for (const { r } of scored) {
        let kind = null, t = null;
        if (r._named && r._named.fate) { kind = r._named.fate.kind; t = T(r._named.fate.t); }
        else if (dLeft > 0) { dLeft--; kind = h01(r.id, 3) < (g.burnShare != null ? g.burnShare : 0.75) ? 'burned' : 'destroyed'; }
        else if (mLeft > 0) { mLeft--; kind = 'damaged'; }
        if (!kind) continue;
        if (t == null) t = fateTime(r, atk, g, recs);
        if (t == null) { G.notes.push(`${base} ${g.model}: casualties but no attack listed`); continue; }
        const fate = { t, kind };
        r.fate = fate; S.fate.set(r.id, fate); S.cls.set(r.id, isD(kind) ? 'D' : 'M');
      }
      S.groups.push({ id: gid, base, model: g.model, researchType: g.researchType, onHand: g.onHand, flown, recs, hangared: Math.max(0, hangN), research: { destroyed: g.destroyed, damaged: g.damaged }, hangar: { destroyed: hangD, damaged: hangM }, quota: { D: nD, M: nM }, TY, basis: g.basis });
    }
  }

  // ---- claims ---------------------------------------------------------------------------------------------------------
  const setFate = (r, fate) => { r.fate = fate; if (fate) S.fate.set(r.id, fate); else S.fate.delete(r.id); };
  function claim(r, t, kind, by) {
    const gid = S.group.get(r.id);
    if (!gid || S.claimed.has(r.id)) return null;
    const grp = S.groups.find((g) => g.id === gid), want = kind === 'damaged' ? 'M' : 'D';
    let cls = S.cls.get(r.id);
    if (!cls) {
      // an intact aircraft: it takes the place of the nearest planned casualty of this base and type that nobody has claimed yet
      const partners = grp.recs.filter((q) => q !== r && S.cls.has(q.id) && !S.claimed.has(q.id) && !q._named);
      if (!partners.length) return null;
      const d2 = (q) => (q.pos[0] - r.pos[0]) ** 2 + (q.pos[2] - r.pos[2]) ** 2;
      partners.sort((a, b) => (S.cls.get(a.id) === want ? 0 : 1) - (S.cls.get(b.id) === want ? 0 : 1) || d2(a) - d2(b));
      const q = partners[0];
      cls = S.cls.get(q.id);
      S.cls.delete(q.id); setFate(q, null);
      S.cls.set(r.id, cls);
    }
    const old = S.fate.get(r.id);
    const k = cls === 'M' ? 'damaged' : isD(kind) ? kind : old && isD(old.kind) ? old.kind : 'burned';
    setFate(r, { t, kind: k });
    S.claimed.add(r.id);
    if (by) r.info.by = by;
    return { id: r.id, parked: r, pos: r.pos.slice(), t, kind: k };
  }
  /**
   * Wave builders: the aircraft parked within `radius` of `near` are hit at time t.
   * The researched totals per base and type are kept: a planned casualty is re-timed to t, an aircraft planned to survive
   * takes the place of the nearest unclaimed casualty of its base and type, and when the quota is spent nothing is claimed.
   * @param {THREE.Vector3|number[]|object} near  world point (kit.pt forms)      @param {number} radius  m
   * @param {number|string} t   time of the hit      @param {'burned'|'destroyed'|'damaged'} [kind='burned']  what the attacker would do
   * @param {object} [o]  max: at most this many (nearest first);  by: flight id (recorded in parked.info.by);  base: restrict to a base
   * @returns {Array<{ id, parked, pos, t, kind }>} what was actually claimed (kind as applied): put effects only there
   */
  plan.claimParked = (near, radius, t, kind = 'burned', o = {}) => {
    const p = kit.pt(near), tt = T(t), out = [];
    const cand = [];
    for (const r of plan.parked) {
      if (!S.group.has(r.id) || S.claimed.has(r.id) || (o.base && r.base !== o.base)) continue;
      const d = Math.hypot(r.pos[0] - p.x, r.pos[2] - p.z);
      if (d <= radius) cand.push({ r, d });
    }
    cand.sort((a, b) => a.d - b.d);
    for (const { r, d } of cand) {
      if (o.max != null && out.length >= o.max) break;
      const c = claim(r, tt + (o.spread != null ? o.spread : 0.004) * d, kind, o.by);
      if (c) out.push(c);
    }
    return out;
  };

  // ---- reconcile (at freeze) --------------------------------------------------------------------------------------------
  G.reconcile = () => {
    const F = D.fires || {};
    const mine = plan.parked.filter((r) => S.group.has(r.id));
    // 1. fates written directly by other builders (parked[i].fate = { t, kind }) become claims
    for (const r of mine) {
      const cur = r.fate, own = S.fate.get(r.id) || null;
      if (cur === own) continue;
      r.fate = own;
      if (cur && Number.isFinite(cur.t)) claim(r, cur.t, cur.kind, 'direct');
    }
    // 2. fires other builders lit under an aircraft that does not burn (or burns at another time) are removed
    const drop = new Set();
    for (const f of plan.fires) {
      if (f.kind !== 'aircraft' || f.attach || !f.pos || /^fire_pk_/.test(f.id) || !/^w\d_fire_/.test(f.id)) continue;
      const r = mine.find((q) => Math.abs(q.pos[0] - f.pos[0]) < 4 && Math.abs(q.pos[2] - f.pos[2]) < 4);
      if (r && !(r.fate && r.fate.kind === 'burned' && Math.abs(r.fate.t - f.t0) < 90)) drop.add(f.id);
    }
    if (drop.size) { plan.fires = plan.fires.filter((f) => !drop.has(f.id)); for (const id of drop) plan._ids.delete(id); }
    // 3. Fires of the burning aircraft
    let lit = 0;
    for (const r of mine) {
      if (!r.fate || r.fate.kind !== 'burned' || plan._ids.has(`fire_${r.id}`)) continue;
      if (plan.fires.some((f) => f.kind === 'aircraft' && !f.attach && f.pos && Math.hypot(f.pos[0] - r.pos[0], f.pos[2] - r.pos[2]) < 5 && Math.abs(f.t0 - r.fate.t) < 120)) continue;
      const TY = D.types[r.info.model] || {}, t0 = r.fate.t + 1, b = r.info.afloat ? F.mooredBurnS || [480, 720] : TY.burnS || [900, 1500];
      const dur = b[0] + (b[1] - b[0]) * h01(r.id, 7), ramp = (F.rampS || [8, 25])[0] + ((F.rampS || [8, 25])[1] - (F.rampS || [8, 25])[0]) * h01(r.id, 8);
      plan.addFire({
        id: `fire_${r.id}`, kind: 'aircraft', pos: [r.pos[0], r.pos[1] + 1.2, r.pos[2]], t0, t1: t0 + dur,
        radius: Math.min(9, Math.max(3.2, (TY.span || 12) * (F.radiusPerSpan || 0.3))), smoke: F.smoke != null ? F.smoke : 0.95, plume: (F.plumePerFuel || 90) * Math.sqrt(TY.fuel || 1),
        intensity: [[t0, 0], [t0 + ramp, 1], [t0 + dur * 0.35, 0.9], [t0 + dur * 0.75, 0.35], [t0 + dur, 0]],
        note: `${r.info.model} burning at ${SHORT[r.base] || r.base}${r.info.afloat ? ' (at her mooring; burns to the waterline)' : ''}`,
      });
      lit++;
    }
    // 4. the table the check prints
    G.counts = S.groups.map((g) => {
      const d = g.recs.filter((r) => r.fate && isD(r.fate.kind)).length, m = g.recs.filter((r) => r.fate && r.fate.kind === 'damaged').length;
      return { base: g.base, model: g.model, group: g.id, researchType: g.researchType, onHand: g.onHand, flown: g.flown, parked: g.recs.length, hangared: g.hangared, destroyed: d + g.hangar.destroyed, damaged: m + g.hangar.damaged, outdoors: { destroyed: d, damaged: m, burned: g.recs.filter((r) => r.fate && r.fate.kind === 'burned').length }, research: g.research, claimed: g.recs.filter((r) => S.claimed.has(r.id)).length, basis: g.basis };
    });
    for (const r of mine) { delete r._slot; delete r._named; }
    G.reconciled = true; G.fires = (G.fires || 0) + lit;
    return G.counts;
  };
  G.reconcile.pending = true;
  // the counts are useful before the freeze as well (the wave builders may read them)
  G.counts = S.groups.map((g) => ({ base: g.base, model: g.model, group: g.id, onHand: g.onHand, flown: g.flown, parked: g.recs.length, hangared: g.hangared, research: g.research }));
}

/** Time at which an aircraft is hit: an attack chosen by its share, one of its passes, and the moment the pass reaches the aircraft. */
function fateTime(r, atk, g, recs) {
  if (!atk.length) return null;
  let a = atk[0];
  if (!g.firstAttack) {
    const tot = atk.reduce((s, x) => s + (x.share || 0), 0) || 1;
    let u = h01(r.id, 11) * tot;
    for (const x of atk) { a = x; u -= x.share || 0; if (u <= 0) break; }
  }
  const n = Math.max(1, a.passes || 1), k = Math.min(n - 1, Math.floor(h01(r.id, 12) * n));
  const dx = Math.sin((a.dir || 0) * DEG), dz = -Math.cos((a.dir || 0) * DEG);
  const along = (q) => q.pos[0] * dx + q.pos[2] * dz;
  let lo = Infinity; for (const q of recs) lo = Math.min(lo, along(q));
  const t = a.t0 + ((k + 0.25 + 0.5 * h01(`${g.model}:${k}`, 13)) / n) * (a.t1 - a.t0) + (along(r) - lo) / (a.speed || 85) + 0.6 * h01(r.id, 14);
  return Math.round(t * 10) / 10;
}
