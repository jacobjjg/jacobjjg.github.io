// Ground anti-aircraft fire ashore, the American shells that fell on Honolulu, and the incidents at sea
// (Ward 06:45, Helm 08:20, Curtiss / Medusa / Monaghan 08:37 to 08:44).  Renderer-free.
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import { toWorld } from '../../core/geo.js';

const DEG = Math.PI / 180;
const h01 = (s, k = 0) => ((hashString(`${s}:${k}`) >>> 4) & 0xffffff) / 0xffffff;
const xz = (o) => { if (o.lat != null) { const w = toWorld(o.lat, o.lon, 0); return [w.x, w.z]; } return [o.x, o.z]; };
/** Deterministic point in a disc that lies on land (or on water when wantWater). */
function scatter(kit, cx, cz, r, seed, wantWater = false) {
  for (let k = 0; k < 12; k++) {
    const a = h01(seed, 20 + k) * 2 * Math.PI, d = r * Math.sqrt(h01(seed, 40 + k));
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (kit.isWater(x, z) === wantWater) return [x, z];
  }
  return [cx, cz];
}

function reg(app, id, name, x, z, text) { if (app.registry && !app.registry.get(id) && app.registry.addPoint) app.registry.addPoint(id, name, x, 0, z, { radius: 25, info: { text } }); }

// ---- guns ashore ------------------------------------------------------------------------------------------------------
export function buildDefence(app, plan, kit, D, G) {
  for (const c of D.aa.clusters) {
    const [cx, cz] = xz(c);
    for (let i = 0; i < c.n; i++) {
      const id = `aa_${c.id}${c.n > 1 ? `_${String(i + 1).padStart(2, '0')}` : ''}`;
      const [x, z] = c.r > 0 ? scatter(kit, cx, cz, c.r, id) : [cx, cz];
      // every gun its own temperament: a little earlier or later, a little more or less busy
      const dt = c.n > 1 ? (h01(id, 1) - 0.3) * 50 : 0, k = c.n > 1 ? 0.55 + 0.45 * h01(id, 2) : 1;
      const activity = c.activity.map(([t, v]) => [T(t) + (v > 0 ? dt : 0), Math.min(1, v * k)]);
      const site = plan.addAASite({ id, pos: [x, kit.ground(x, z) + (c.caliber === '3in' ? 2.2 : 1.3), z], caliber: c.caliber, rate: c.rate, activity, side: 'us', note: c.note });
      if (site) G.aa.push({ id, cluster: c.id, caliber: c.caliber, pos: site.pos, basis: c.basis, confidence: c.confidence });
    }
  }
}

// ---- Honolulu ---------------------------------------------------------------------------------------------------------
export function buildHonolulu(app, plan, kit, D, G) {
  const H = D.honolulu, size = H.size || 0.3;
  // the city, not the cruiser: the ships system registers USS Honolulu under the id 'honolulu' and replaces the installations' place of that name
  const city = ['honolulu_city', 'honolulu'].find((id) => { const e = app.registry ? app.registry.get(id) : null; return e && e.kind !== 'ship' && !(e.length > 0); }) || null;
  const add = (id, x, z, t, surface, note, fire, name, basis) => {
    const y = kit.ground(x, z);
    const imp = plan.addImpact({ id: `hon_${id}`, t, kind: 'bomb_ground', pos: [x, y, z], surface, size, targetId: city, note: `American anti-aircraft shell: ${note}` });
    if (fire) plan.addFire({ id: `hon_fire_${id}`, kind: 'building', pos: [x, y + 2, z], t0: t + 20, t1: t + 20 + fire.minutes * 60, radius: fire.radius, smoke: 0.7, plume: 40 + 6 * fire.radius, note: `${name}: fire started by an American anti-aircraft shell` });
    if (imp) G.honolulu.push({ id: imp.id, name, t, pos: imp.pos, basis });
  };
  for (const s of H.sites) { const [x, z] = xz(s); add(s.id, x, z, T(s.t), s.surface || 'ground', `${s.name} - ${s.note}`, s.fire, s.name, s.basis); }
  const n = Math.max(0, (H.total || 40) - H.sites.length), wA = H.areas.reduce((a, b) => a + b.weight, 0), wW = H.windows.reduce((a, b) => a + b.weight, 0);
  for (let i = 0; i < n; i++) {
    const seed = `${H.seed}:${i}`;
    let u = h01(seed, 1) * wA, area = H.areas[0];
    for (const a of H.areas) { area = a; u -= a.weight; if (u <= 0) break; }
    let v = ((i + h01(seed, 2)) / n) * wW, win = H.windows[0];            // stratified in time: the shells follow the ships' firing
    for (const w of H.windows) { win = w; if (v <= w.weight) break; v -= w.weight; }
    const t = T(win.t0) + (T(win.t1) - T(win.t0)) * Math.min(1, v / win.weight);
    const [cx, cz] = xz(area), [x, z] = scatter(kit, cx, cz, area.r, seed);
    const fire = h01(seed, 3) < 0.3 ? { minutes: 6 + 18 * h01(seed, 4), radius: 3 + 3 * h01(seed, 5) } : null;
    add(`${String(i + 1).padStart(2, '0')}`, x, z, Math.round(t), h01(seed, 6) < 0.4 ? 'building' : 'ground', `${area.name} (site interpolated)`, fire, area.name, 'interpolated');
  }
}

// ---- incidents at sea -------------------------------------------------------------------------------------------------
export function buildSea(app, plan, kit, D, G) {
  const S = D.sea, v = new THREE.Vector3();
  const need = (id) => { if (kit.hasEntity(id)) return true; G.notes.push(`sea: ship entity "${id}" missing - incident skipped`); return false; };
  const water = (x, z, seed, r = 60) => (kit.isWater(x, z) ? [x, z] : scatter(kit, x, z, r, seed, true));

  // -- USS Ward, 06:45: the first American shots ---------------------------------------------------------------------
  if (need(S.ward.ship)) {
    const W = S.ward, t1 = T(W.tFirstShot), t2 = T(W.tSecondShot);
    // bt5: the boat Ward fires at is the drawn midget (ships entity i20_tou, its track baked by tools/shp-build.mjs 75 m off Ward's
    // starboard beam at 06:45): No. 3 gun's round arrives at the base of its conning tower where the boat IS then; midget_ward (the
    // place) stands on that point.  Without the entity (a sandbox without ships) the old offset from Ward is used.
    const boatW = kit.hasEntity(W.boat || 'i20_tou') ? kit.entity(W.boat || 'i20_tou') : null, tower = W.towerLocal || [0, 0.35, -1.5];
    const boatAt = (t, out) => (boatW ? kit.entityPoint(boatW, t, tower, out) : kit.entityPoint(W.ship, t, W.subOffset, out));
    const tofAt = (t, gun) => { const g = kit.entityPoint(W.ship, t, gun, new THREE.Vector3()), b = boatAt(t, new THREE.Vector3()); return Math.hypot(b.x - g.x, b.z - g.z) / 800; };
    const sub = boatAt(t2 + tofAt(t2, W.gun3), new THREE.Vector3()).clone();                     // where the conning tower is when No. 3 gun's round arrives
    const sub1 = boatAt(t1 + tofAt(t1, W.gun1), new THREE.Vector3()).clone();
    const m1 = kit.entityPoint(W.ship, t1, W.gun1, new THREE.Vector3()).clone();
    const d = Math.hypot(sub1.x - m1.x, sub1.z - m1.z) || 1, over = W.firstShotOver || 250;
    const far = [sub1.x + ((sub1.x - m1.x) / d) * over, 0, sub1.z + ((sub1.z - m1.z) / d) * over];
    const tgt = boatW ? boatW.id : 'midget_ward';
    kit.shell({ id: 'ward_shot_1', by: W.ship, t: t1, from: W.gun1, at: far, caliber: '4in', result: 'miss', targetId: tgt, note: 'USS Ward, No. 1 gun: the first American shot of the Pacific war passes over the conning tower' });
    if (boatW) kit.shell({ id: 'ward_shot_2', by: W.ship, t: t2, from: W.gun3, target: boatW.id, aim: tower, caliber: '4in', result: 'hit', surface: 'water', note: 'USS Ward, No. 3 gun: hit at the waterline of the conning tower; the midget submarine heels and sinks' });
    else kit.shell({ id: 'ward_shot_2', by: W.ship, t: t2, from: W.gun3, at: [sub.x, sub.y, sub.z], caliber: '4in', result: 'hit', surface: 'water', targetId: 'midget_ward', note: 'USS Ward, No. 3 gun: hit at the waterline of the conning tower; the midget submarine heels and sinks' });
    const dc = W.depthCharges, tc = [];
    // (the depth charges keep the place midget_ward as their target: they burst at 30 m where the boat sinks, not on its hull)
    for (let i = 0; i < dc.n; i++) { const t = T(dc.t0) + i * dc.intervalS; tc.push(t); kit.depthCharge({ id: `ward_dc_${i + 1}`, by: W.ship, t, depth: dc.depth, targetId: 'midget_ward', result: i < 2 ? 'hit' : 'near_miss', note: 'USS Ward: depth charges on the midget submarine as she passes over it' }); }
    if (W.second) for (let i = 0; i < W.second.n; i++) kit.depthCharge({ id: `ward_dc2_${i + 1}`, by: W.ship, t: T(W.second.t0) + i * W.second.intervalS, depth: W.second.depth, result: 'miss', note: `USS Ward: second depth-charge attack (${W.second.note})` });
    reg(app, 'midget_ward', 'Midget submarine sunk by USS Ward', sub.x, sub.z, 'The first American shots of the Pacific war, 06:45: hit at the waterline of the conning tower by Ward\'s No. 3 gun, then depth-charged.');
    G.sea.ward = { ship: W.ship, tFirstShot: t1, tHit: t2, pos: [sub.x, 0, sub.z], depthCharges: tc, basis: W.basis };
  }

  // -- USS Helm, 08:20: the midget on Tripod Reef -----------------------------------------------------------------------
  if (need(S.helm.ship)) {
    const Hm = S.helm, t0 = T(Hm.t0);
    const p = kit.entityPoint(Hm.ship, t0, [0, 0, 0], v).clone(), hd = kit.entityHeading(Hm.ship, t0) + Hm.relBearing;
    let R = Hm.range, tx, tz;
    do { tx = p.x + Math.sin(hd * DEG) * R; tz = p.z - Math.cos(hd * DEG) * R; R -= 60; } while (!kit.isWater(tx, tz) && R > 200);
    for (let i = 0; i < Hm.rounds; i++) {
      const id = `helm_shot_${i + 1}`, [x, z] = water(tx + (h01(id, 1) - 0.5) * 2 * Hm.scatter, tz + (h01(id, 2) - 0.5) * 2 * Hm.scatter, id);
      kit.shell({ id, by: Hm.ship, t: t0 + i * Hm.intervalS + h01(id, 3), from: Hm.gun, at: [x, 0, z], caliber: '5in', result: 'miss', targetId: 'midget_ha19', note: 'USS Helm firing at the midget submarine on Tripod Reef; no hits' });
    }
    reg(app, 'midget_ha19', 'Midget submarine Ha-19 on Tripod Reef', tx, tz, 'Ensign Kazuo Sakamaki\'s boat, aground on the reef off the entrance; fired on by USS Helm at 08:20.');
    G.sea.helm = { ship: Hm.ship, t0, pos: [tx, 0, tz], rounds: Hm.rounds, basis: Hm.basis };
  }

  // -- Curtiss, Medusa and Monaghan, 08:37 to 08:44: the midget north-west of Ford Island ------------------------------
  // bt3: ONE boat.  Everything is aimed at the drawn boat, the ships system's entity `i22_tou` (its track is baked by
  // tools/shp-build.mjs midgetTrack against Monaghan's and Curtiss's tracks): the rounds fall on / around where it is when they
  // arrive, both torpedoes leave its bow along its heading at the launch times, the ram is checked against Monaghan's stem, and the
  // depth charges are Monaghan's own.  Without that entity (a sandbox without ships) the action is skipped.
  const M = S.monaghan;
  const boat = kit.hasEntity(M.boat || 'i22_tou') ? kit.entity(M.boat || 'i22_tou') : null;
  if (!boat) { G.notes.push(`sea: midget entity "${M.boat || 'i22_tou'}" missing - the Curtiss / Monaghan action is skipped`); return; }
  const BP = new THREE.Vector3();
  const subAt = (t) => { boat.getPosition(t, BP); return [BP.x, BP.z]; };
  const tRam = T(M.tRam), ram = subAt(tRam);
  reg(app, 'midget_ford', 'Midget submarine rammed by USS Monaghan', ram[0], ram[1], 'Fired on by Curtiss and Medusa, rammed and depth-charged by Monaghan north-west of Ford Island at 08:43.');
  const SH = kit.ordnance.SHELLS;
  const guns = (g, name) => {
    if (!g || !need(g.ship || M.ship)) return 0;
    const ship = g.ship || M.ship, cal = g.caliber || '5in', S5 = SH[cal] || SH['5in'];
    for (let i = 0; i < g.rounds; i++) {
      const id = `${ship}_sub_shot_${i + 1}`, hit = g.hitRound === i + 1;
      // a listed time is the time the round ARRIVES (a hit at the documented second); otherwise the firing time of the old schedule
      let t = g.times ? T(g.times[i]) : T(g.t0) + i * g.intervalS + 2 * h01(id, 1);
      if (g.times) { const gp = kit.entityPoint(ship, t, g.gun, v), [bx, bz] = subAt(t), R = Math.hypot(bx - gp.x, bz - gp.z); t -= (Math.exp(S5.k * R) - 1) / (S5.k * S5.muzzle); }
      const [sx, sz] = subAt(t + 0.7), e = hit ? 0 : 12 + 30 * h01(id, 2), a = h01(id, 3) * 2 * Math.PI;
      const [x, z] = hit ? [sx, sz] : water(sx + Math.cos(a) * e, sz + Math.sin(a) * e, id, 40);
      kit.shell({ id, by: ship, t, from: g.gun, at: [x, hit ? 0.8 : 0, z], caliber: cal, result: hit ? 'hit' : 'miss', surface: 'water', targetId: boat.id, note: `${name} firing at the conning tower of the midget submarine${hit ? ': a hit through the conning tower' : ''}` });
    }
    return g.rounds;
  };
  const nC = guns(M.curtiss, 'USS Curtiss'), nM = guns(M.medusa, 'USS Medusa'), nG = guns(M.monaghanGun, 'USS Monaghan');
  // r5 (g4-04): Curtiss is still firing when the boat broaches and fires at 08:40:00 - two more near misses with their own ids (named
  // impacts, so no imp_NNNN of the plan moves), arriving where the boat is, 12-40 m off
  const CX = M.curtiss && M.curtiss.extraTimes;
  if (CX && nC) {
    const g = M.curtiss, ship = g.ship || M.ship, S5 = SH[g.caliber || '5in'] || SH['5in'];
    CX.forEach((tm, i) => {
      const id = `${ship}_sub_shot_x${i + 1}`; let t = T(tm);
      const gp = kit.entityPoint(ship, t, g.gun, v), [bx, bz] = subAt(t), R = Math.hypot(bx - gp.x, bz - gp.z); t -= (Math.exp(S5.k * R) - 1) / (S5.k * S5.muzzle);
      const [sx, sz] = subAt(t + 0.7), e = 12 + 26 * h01(id, 2), a = h01(id, 3) * 2 * Math.PI, [x, z] = water(sx + Math.cos(a) * e, sz + Math.sin(a) * e, id, 40);
      kit.shell({ id, impactId: `imp_curtiss_x${i + 1}`, by: ship, t, from: g.gun, at: [x, 0, z], caliber: g.caliber || '5in', result: 'miss', surface: 'water', targetId: boat.id, note: 'USS Curtiss firing at the conning tower of the midget submarine as it broaches and fires (near miss)' });
    });
  }
  // the boat's two torpedoes: Type 97 from the bow tubes, along the boat's heading; misses that explode where they run ashore
  const torps = [];
  const TP = kit.ordnance.TORPEDO;
  for (const [i, tp] of M.torpedoes.entries()) {
    const t0 = T(tp.t), hd = kit.entityHeading(boat, t0), bow = kit.entityPoint(boat, t0, [0, 0, -(boat.length || 23.9) / 2 + 1], v);
    const sp = TP.runSpeed / TP.entryKeep, dx = Math.sin(hd * DEG), dz = -Math.cos(hd * DEG);
    const made = kit.ordnance.makeTorpedo({ id: `${boat.id}_torp_${i + 1}`, by: boat.id, t0, p0: [bow.x, 0.1, bow.z], v0: [dx * sp, 0, dz * sp], depth: tp.depth || 2, plunge: tp.depth || 2,
      maxRun: tp.maxRun || 1600, floor: (x, z) => kit.floor(x, z), targetId: tp.target || null, result: 'miss', explode: true, note: `Midget submarine north-west of Ford Island: ${tp.what}` });
    plan.addOrdnance(made.ordnance);
    const o = made.ordnance;
    if (made.impact) plan.addImpact({ ...made.impact, id: `midget_ford_torpedo_${i + 1}`, by: boat.id, note: `Midget submarine in the north channel: ${tp.what}` });
    torps.push({ id: o.id, t0, course: +hd.toFixed(1), t1: o.t1, end: o.p1.map((q) => +q.toFixed(1)), ended: o.ended, run: Math.round(o.waterRun), target: tp.target || null });
  }
  const dcs = [];
  if (need(M.ship)) {
    const dc = M.depthCharges;
    for (let i = 0; i < dc.n; i++) { const t = T(dc.t0) + i * dc.intervalS; dcs.push(t); kit.depthCharge({ id: `monaghan_dc_${i + 1}`, by: M.ship, t, depth: dc.depth, targetId: boat.id, result: 'hit', note: `USS Monaghan: ${dc.note}` }); }
    const b = kit.entityPoint(M.ship, tRam, [0, 0, -(kit.entity(M.ship).length || 104) / 2], v);
    // surfaced / awash / submerged as the boat is drawn (the ships system's track depth: state(t).depth, .submerged)
    const phases = [];
    for (let t = T('08:26'); t <= T('08:45'); t += 1) {
      const d = boat.state ? boat.state(t).depth : 0, ph = !boat.isActive(t) ? 'sunk' : d < 0.25 ? 'broached' : d < 0.45 ? 'surfaced' : d < 1.2 ? 'conning tower awash' : 'submerged';
      if (!phases.length || phases[phases.length - 1][1] !== ph) phases.push([t, ph]);
    }
    // subTrack: the drawn boat sampled every 10 s while it is drawn (for checks and the map; the boat itself is the ships entity)
    const subTrack = [];
    for (let t = T('08:26'); t <= tRam + 60; t += 10) if (boat.isActive(t)) { const [x, z] = subAt(t); subTrack.push([t, +x.toFixed(1), +z.toFixed(1)]); }
    G.sea.monaghan = { ship: M.ship, boat: boat.id, tRam, pos: [ram[0], 0, ram[1]], bowAtRam: [b.x, 0, b.z], bowMiss: Math.hypot(b.x - ram[0], b.z - ram[1]), depthCharges: dcs, torpedoes: torps, phases,
      subTrack, rounds: { curtiss: nC, medusa: nM, monaghan: nG }, basis: M.basis };
  }
}
