// People - the population: ambient groups per ship / base / carrier / town and the named vignettes of
// data/vignettes.json.  Renderer-free (ARCHITECTURE section 11): tools/people-check.mjs runs this in node.
//
//   const pop = await createPopulation(app);       // group shells only; timelines are generated lazily
//   pop.groups / pop.byId / pop.vignettes / pop.vignetteById
//   pop.ensureBuilt(group)                          // runs the group's generator once (deterministic)
//   pop.addGroup(spec)                              // external groups (radar operators, dev fixtures)
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';
import { toWorld, DEG } from '../../core/geo.js';
import { Group, makeCtx, deckOf, staticDeckEntity, formation, walkAbout, crowdLookUp, runOnDeck, band, manStations, abandonShip, listProfile,
  deckCrewCheer, swimmers, boatCrew, swimAshore, collectEvents, validateGroup, PROP, HAT } from './behaviours.js';

const tOf = (v, base) => (typeof v === 'number' ? v : typeof v === 'string' && v[0] === '+' ? base + parseFloat(v.slice(1)) : T(v));
const V3 = () => new THREE.Vector3();

// ---------------------------------------------------------------------------------------------------------------
// installations index: paved areas, building footprints, objects / places / rows by id
// ---------------------------------------------------------------------------------------------------------------
const SOLID = new Set(['house', 'building', 'quarters', 'tent', 'barracks', 'warehouse', 'tank', 'hangar', 'shop', 'hospital', 'tower', 'hotel', 'hq', 'crane', 'vehicle']);
function indexInstallations(inst) {
  const X = { obj: new Map(), place: new Map(), rows: new Map(), aprons: new Map(), paved: null, blocked: null, has: !!inst };
  if (!inst) return X;
  for (const o of inst.objects || []) X.obj.set(o.id, o);
  for (const p of inst.places || []) X.place.set(p.id, p);
  for (const r of inst.parkingRows || []) { if (r.afloat) continue; if (!X.rows.has(r.base)) X.rows.set(r.base, []); X.rows.get(r.base).push(r); }
  for (const a of inst.aprons || []) { const xs = a.polygon.map((p) => p[0]), zs = a.polygon.map((p) => p[1]); a._bb = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; X.aprons.set(a.id, a); }
  const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  X.inApron = (a, x, z) => x >= a._bb[0] && x <= a._bb[1] && z >= a._bb[2] && z <= a._bb[3] && inPoly(a.polygon, x, z);
  const rw = (inst.runways || []).filter((r) => r.surface !== 'grass').map((r) => { const dx = r.x2 - r.x1, dz = r.z2 - r.z1, L = Math.hypot(dx, dz) || 1; return { x: r.x1, z: r.z1, ux: dx / L, uz: dz / L, L, w: r.width / 2 }; });
  X.paved = (x, z) => { for (const a of X.aprons.values()) if (X.inApron(a, x, z)) return true; for (const r of rw) { const px = x - r.x, pz = z - r.z, s = px * r.ux + pz * r.uz; if (s >= 0 && s <= r.L && Math.abs(-px * r.uz + pz * r.ux) <= r.w) return true; } return false; };
  // building footprints on a 128 m grid
  const grid = new Map(), key = (i, j) => i * 65536 + j;
  for (const o of inst.objects || []) {
    if (!SOLID.has(o.kind) || !(o.L > 0)) continue;
    const h = (o.h || 0) * DEG, R = Math.hypot(o.L, o.W) / 2 + 1, rec = { x: o.x, z: o.z, ux: Math.sin(h), uz: -Math.cos(h), hl: o.L / 2 + 1.2, hw: o.W / 2 + 1.2 };
    for (let i = Math.floor((o.x - R) / 128); i <= Math.floor((o.x + R) / 128); i++) for (let j = Math.floor((o.z - R) / 128); j <= Math.floor((o.z + R) / 128); j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(rec); }
  }
  X.blocked = (x, z) => { const l = grid.get(key(Math.floor(x / 128), Math.floor(z / 128))); if (!l) return false; for (const r of l) { const px = x - r.x, pz = z - r.z; if (Math.abs(px * r.ux + pz * r.uz) <= r.hl && Math.abs(-px * r.uz + pz * r.ux) <= r.hw) return true; } return false; };
  return X;
}

// ---------------------------------------------------------------------------------------------------------------
// the population
// ---------------------------------------------------------------------------------------------------------------
export async function createPopulation(app, o = {}) {
  const data = o.data || await app.loadJSON('data/vignettes.json');
  let inst = o.installations || null;
  if (!inst && o.installations !== false) { try { inst = await app.loadJSON('data/installations.json'); } catch (e) { inst = null; } }
  const X = indexInstallations(inst), reg = app.registry;
  const pop = { data, groups: [], byId: new Map(), vignettes: [], vignetteById: new Map(), X, warnings: [] };
  const ship = (id) => { const e = reg.get(id); return e && e.kind === 'ship' && e.localToWorld ? e : null; };

  function add(G) { if (pop.byId.has(G.id)) throw new Error('people: duplicate group ' + G.id); pop.groups.push(G); pop.byId.set(G.id, G); return G; }
  // the terrain paints the 1941 aprons and runways itself and hides the installations' raised decals (terrain README, ?gnddecals=1
  // keeps them): men then stand on the terrain surface instead of 0.21 m above it
  const terr = app.getSystem ? app.getSystem('terrain') : null;
  X.pavedLift = terr && (terr.paintsAprons != null ? terr.paintsAprons : (terr._takeOver || (terr._takeOver == null && terr.ground))) ? 0.03 : 0.21;   // terrain.paintsAprons: it paints the 1941 aprons itself
  function ctx(G) { return makeCtx(app, G, { paved: X.paved, blocked: X.blocked, pavedLift: X.pavedLift }); }
  pop.ensureBuilt = (G) => {
    if (G.built) return G;
    G.built = true;
    if (G.buildFn) {
      const C = ctx(G);
      try { G.buildFn(C, G); } catch (e) { pop.warnings.push(`${G.id}: ${e.message}`); if (app.dev) console.warn('[people] build failed', G.id, e); }
      // drop anything that reaches past the group's window, then look for threats
      for (const p of G.people) if (p.segs.length) { let r = 2; for (const s of p.segs) { r = Math.max(r, s.f0 === 0 && G.center ? Math.hypot(s.x0 - G.center[0], s.z0 - G.center[2]) : 0, s.f1 === 0 && G.center ? Math.hypot(s.x1 - G.center[0], s.z1 - G.center[2]) : 0); } if (r > G.radius) G.radius = Math.min(r + 5, 1500); }
      G.people = G.people.filter((p) => p.segs.length);
      G.events = collectEvents(app.plan, G, G.t0, G.t1);
    }
    return G;
  };
  /** external group. spec: { id, anchor (entity id | [x,y,z]), radius, t0, t1, build(C, G) } or the radar form { members, posts(t), isActive(t) } */
  pop.addGroup = (spec) => {
    const e = typeof spec.anchor === 'string' ? reg.get(spec.anchor) : null, isShip = e && e.kind === 'ship' && e.localToWorld;
    const c = Array.isArray(spec.anchor) ? spec.anchor : e && !isShip ? e.getPosition(0, V3()).toArray() : spec.members && spec.members[0] ? spec.members[0].pos : [0, 0, 0];
    const G = new Group({ id: spec.id, kind: spec.kind || 'external', entity: isShip ? e : null, entityId: isShip ? e.id : null, center: isShip ? null : c, local: spec.local, radius: spec.radius || 40,
      t0: spec.t0 != null ? tOf(spec.t0) : -1e12, t1: spec.t1 != null ? tOf(spec.t1) : 1e12, build: spec.build || null, isActive: spec.isActive || null, posts: spec.posts || null });
    G.dress = spec.dress || 'army_khaki';
    if (pop.byId.has(G.id)) { const i = pop.groups.indexOf(pop.byId.get(G.id)); pop.groups.splice(i, 1); pop.byId.delete(G.id); }
    return add(G);
  };

  // ---- anchors ----------------------------------------------------------------------------------------------
  /** anchor spec -> { f: frame, p: [x, y, z] }.  C = ctx, Vg = { anchor: [x, z] (world anchor of the vignette) } */
  function resolve(spec, C, Vg, tRef) {
    const E = C.E, D = C.deck, dx = (spec && spec.dx) || 0, dz = (spec && spec.dz) || 0;
    const world = (x, z) => ({ f: 0, p: C.isWater(x, z) ? [x, 0, z] : [x, C.ground(x, z), z] });
    if (typeof spec === 'string') spec = E ? { spot: spec } : { obj: spec };
    if (spec.spot && E) return { f: 1, p: onDeck(C, D.spot(spec.spot, dx, dz)) };
    if (spec.local && E && !spec.ship) return spec.world ? world(...(() => { const v = E.localToWorld(tRef, spec.local, V3()); return [v.x, v.z]; })()) : { f: 1, p: spec.snap === false ? spec.local.slice() : onDeck(C, spec.local) };
    if (spec.hull != null && E) { // a dry spot on the upturned bottom
      const P = listProfile(E, Vg.t0 - 3600, Vg.t0), high = -(P.side || 1), hb = E.beam / 2, dr = E.draught || 8, z = spec.hull * E.length;
      let x = high * hb * 0.9; for (let k = 0; k < 12; k++) { const c = high * hb * (0.9 - 0.05 * k); if (E.localToWorld(Vg.t0, [c, -dr, z], V3()).y > 0.4) { x = c; if (k > 2) break; } }
      return { f: 1, p: [x, -dr - 0.05, z] };
    }
    if (spec.ship) { const s = ship(spec.ship); if (!s) return null; const v = s.localToWorld(spec.t != null ? tOf(spec.t) : tRef, spec.local || [0, 0, 0], V3()); return world(v.x + dx, v.z + dz); }
    if (spec.obj) { const ob = X.obj.get(spec.obj); if (ob) return world(ob.x + dx, ob.z + dz); return world(Vg.anchor[0] + dx, Vg.anchor[1] + dz); }
    if (spec.place) { const p = X.place.get(spec.place) || null; if (p) return world(p.x + dx, p.z + dz); const e = reg.get(spec.place); if (e) { const v = e.getPosition(tRef, V3()); return world(v.x + dx, v.z + dz); } return world(Vg.anchor[0] + dx, Vg.anchor[1] + dz); }
    if (spec.apron) { const a = X.aprons.get(spec.apron); if (a) { const q = a.polygon, u = spec.u != null ? spec.u : 0.5, v = spec.v != null ? spec.v : 0.5; const ax = q[0][0] + (q[1][0] - q[0][0]) * u, az = q[0][1] + (q[1][1] - q[0][1]) * u, bx = q[3][0] + (q[2][0] - q[3][0]) * u, bz = q[3][1] + (q[2][1] - q[3][1]) * u; return world(ax + (bx - ax) * v + dx, az + (bz - az) * v + dz); } return world(Vg.anchor[0] + dx, Vg.anchor[1] + dz); }
    if (spec.row) { const rows = X.rows.get(spec.row); if (rows && rows.length) { const r = rows[(spec.k || 0) % rows.length]; return world(r.x + dx, r.z + dz); } return world(Vg.anchor[0] + dx, Vg.anchor[1] + dz); }
    if (spec.world) return world(spec.world[0] + dx, spec.world[1] + dz);
    return world(Vg.anchor[0] + dx, Vg.anchor[1] + dz);     // { anchor: true } / { ll: true }
  }
  /** snap a ship-frame point onto the deck or platform it is meant for (bridge wings, gun platforms) */
  const onDeck = (C, p) => (C.deck ? C.deck.snap(p, 0.35) : p.slice());
  const levelRect = (C, p) => C.deck.rectOf(p);
  /** a point within r of an anchor (on deck / dry land, outside buildings) */
  function near(C, a, r) {
    if (!r) return a.p.slice();
    if (a.f === 1 && C.deck && a.p[1] >= C.deck.mainY - 4) {
      const R = levelRect(C, a.p);
      if (R && !C.deck.rects.includes(R)) { const an = C.rnd() * 6.283, d = Math.sqrt(C.rnd()) * r; return onDeck(C, [Math.max(R.xMin, Math.min(R.xMax, a.p[0] + Math.cos(an) * d)), R.y, Math.max(R.zMin, Math.min(R.zMax, a.p[2] + Math.sin(an) * d))]); }   // a platform above the weather deck: stay on it
    }
    if (a.f === 1 && C.deck && a.p[1] < C.deck.mainY - 3) return [a.p[0] + (C.rnd() - 0.5) * Math.min(r, 1.2), a.p[1], a.p[2] + (C.rnd() - 0.5) * 2 * r];   // a hull spot (capsized bottom): stay on the plating, spread along the keel
    if (a.f === 1) {
      for (let k = 0; k < 12; k++) { const an = C.rnd() * 6.283, d = Math.sqrt(C.rnd()) * r, x = a.p[0] + Math.cos(an) * d, z = a.p[2] + Math.sin(an) * d; if (C.deck.contains(x, z, -0.3)) return [x, C.deck.yAt(x, z, a.p[1]), z]; }
      return a.p[1] < C.deck.mainY - 3 ? [a.p[0] + (C.rnd() - 0.5), a.p[1], a.p[2] + (C.rnd() - 0.5)] : C.deck.clamp(a.p[0] + (C.rnd() - 0.5), a.p[2] + (C.rnd() - 0.5));
    }
    if (a.f !== 0) return a.p.slice();
    for (let k = 0; k < 16; k++) { const an = C.rnd() * 6.283, d = Math.sqrt(C.rnd()) * r, x = a.p[0] + Math.cos(an) * d, z = a.p[2] + Math.sin(an) * d; if (!C.isWater(x, z) && !(C.blocked && C.blocked(x, z))) return [x, C.ground(x, z), z]; }
    return C.land(a.p[0], a.p[2], 80);
  }
  /** true when the straight line a -> b ([x, y, z]) stays on dry land (wet = false) or on water (wet = true) */
  function clear(C, a, b, wet) { const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 12)); for (let i = 1; i < n; i++) { const u = i / n; if (C.isWater(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u) !== wet) return false; } return true; }
  const dressOfD = (C, d) => (typeof d === 'string' || !d ? d || 'navy_whites' : C.pick(d));
  const clipOf = (C, c) => (typeof c === 'string' ? c : C.pick(c));

  // ---- step interpreter -------------------------------------------------------------------------------------
  function runSteps(C, tl, steps, Vg, d, origin) {
    for (const s of steps || []) {
      if (tl.t >= Vg.t1 - 0.5 && !s.end) break;
      if (s.end) { tl.ended = true; break; }
      if (s.hold) { let u = Math.min(Vg.t1, tOf(s.until, tl.t) + (s.jitter ? (C.rnd() - 0.5) * s.jitter : 0)); if (s.jitter) u = Math.max(tl.t + 1, u); const c = clipOf(C, s.hold); if (c === 'carry_box' || c === 'push') shuttle(C, tl, c, u); else tl.hold(c, u, s.face); continue; }
      if (s.lookUp) { crowdLookUp(C, [tl], tl.t, Math.min(Vg.t1, tOf(s.lookUp, tl.t)), s.face); continue; }
      if (s.wander) { const c0 = { f: tl.f, p: tl.pos }; walkAbout(C, tl, Math.min(Vg.t1, tOf(s.until, tl.t)), () => near(C, c0, s.wander), s.rest ? { rest: s.rest, pause: s.pause } : {}); continue; }
      if (s.pace) { const b = resolve(s.pace, C, Vg, tl.t), a = tl.pos, u = Math.min(Vg.t1, tOf(s.until, tl.t)); let k = 0; while (tl.t < u - 40 && k++ < 80) { tl.go('walk', k % 2 ? b.p : a, { speed: 1.1 }); tl.wait('idle', 4 + C.rnd() * 10); } tl.hold('idle', u); continue; }
      if (s.abandon) { if (C.E && tl.f === 1) { abandonShip(C, { tls: [tl], t0: tl.t, t1: tl.t + 120, until: Vg.t1, toward: Vg.toward, ...s.abandon }); tl.ended = true; } break; }
      if (s.go) {
        let to;
        if (s.go.away != null) { let ax = tl.x - origin.p[0], az = tl.z - origin.p[2]; const l = Math.hypot(ax, az); if (l < 0.5) { const an = C.rnd() * 6.283; ax = Math.cos(an); az = Math.sin(an); } else { ax /= l; az /= l; } const dd = s.go.away * (0.7 + 0.6 * C.rnd()); to = near(C, { f: tl.f, p: [tl.x + ax * dd, tl.y, tl.z + az * dd] }, s.r || 4); }
        else if (s.go.row && X.rows.get(s.go.row)) { const rows = X.rows.get(s.go.row), r = rows[Math.floor(C.rnd() * rows.length)], u = (C.rnd() - 0.5) * r.length, hx = Math.sin(r.headingDeg * DEG), hz = -Math.cos(r.headingDeg * DEG), side = C.rnd() < 0.5 ? -1 : 1, off = 7 + C.rnd() * 5; to = near(C, { f: 0, p: [r.x + hx * u - hz * side * off + (s.go.dx || 0), 0, r.z + hz * u + hx * side * off + (s.go.dz || 0)] }, s.r ? 3 : 0); to[1] = C.ground(to[0], to[2]); }
        else { const a = resolve(s.go, C, Vg, tl.t); if (!a || a.f !== tl.f) continue; to = near(C, a, s.r || 0); }
        const far = Math.hypot(to[0] - tl.x, to[2] - tl.z); if (far > 600) continue;
        if (tl.f === 1 && C.deck) runOnDeck(C, tl, to, s.clip || 'run', { speed: s.speed }); else tl.go(s.clip || 'run', to, { speed: s.speed || (s.clip === 'walk' ? 1.4 : 3.6 + C.rnd() * 1.6) });
      }
    }
    if (!tl.ended && tl.t < Vg.t1 - 0.01) tl.hold(tl.f >= 2 ? 'sit' : tl.y === 0 && tl.f === 0 && C.isWater(tl.x, tl.z) ? 'tread' : 'idle', Vg.t1);
  }
  /** carry / push back and forth over a few metres until `until` */
  function shuttle(C, tl, clip, until) {
    const a = tl.pos, an = C.rnd() * 6.283, d = clip === 'push' ? 9 + C.rnd() * 14 : 6 + C.rnd() * 9;
    let b = near(C, { f: tl.f, p: [a[0] + Math.cos(an) * d, a[1], a[2] + Math.sin(an) * d] }, 1.5), k = 0;
    if (clip === 'push') { tl.wait('idle', 1 + C.rnd() * 20); tl.go('push', b, { speed: 0.8 }); tl.hold('idle', until); return; }
    while (tl.t < until - 70 && k++ < 40) { tl.go('carry_box', k % 2 ? b : a, { speed: 1.6 }); tl.wait('kneel', 3 + C.rnd() * 5, undefined, { prop: 0 }); tl.wait(C.rnd() < 0.5 ? 'idle' : 'look_up', 8 + C.rnd() * (until - tl.t > 1800 ? 90 : 30), undefined, { prop: 0 }); }
    tl.hold('idle', until);
  }

  /**
   * One litter trip: bearer f leads, r follows 1.95 m behind, from where f stands to P; the casualty `cas` (or null) lies between
   * them, lifted during the first 1.2 s and set down during the last.  All three timelines advance by the same time.
   */
  function litterTrip(f, r, P, cas, sp = 1.35) {
    const x0 = f.x, y0 = f.y, z0 = f.z, dx = P[0] - x0, dz = P[2] - z0, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, TT = Math.max(1, L / sp), t0 = f.t;
    if (cas) {
      const o = 0.825, hgt = 0.7, lift = Math.min(1.2, TT * 0.25), at = (u, up) => [x0 + dx * u - ux * o, y0 + (P[1] - y0) * u + up, z0 + dz * u - uz * o];
      cas.go('lie_wounded', at(lift / TT, hgt), { until: t0 + lift }); cas.go('lie_wounded', at(1 - lift / TT, hgt), { until: t0 + TT - lift }); cas.go('lie_wounded', at(1, 0), { until: t0 + TT, keepFace: true });
    }
    f.go('stretcher_front', P, { until: t0 + TT }); r.go('stretcher_rear', [P[0] - ux * 1.95, P[1], P[2] - uz * 1.95], { until: t0 + TT, prop: 0 });
  }

  // ---- directive generators ---------------------------------------------------------------------------------
  const GEN = {
    /**
     * A motor car on a timed track (drawn by crowd.car; constant speed on each leg, so put a short slow leg last to stop),
     * with riders seated in it who get out when it has stopped and then run their steps.
     * d: { path: [[anchor, 'HH:MM:SS'], ...], riders: { name: [...], dress, go: [anchor per rider], climb: s, face, steps }, alight: s }
     */
    car(C, d, Vg) {
      const K = []; for (const [spec, ts] of d.path) { const a = resolve(spec, C, Vg, tOf(ts)); if (a && a.f === 0) K.push([tOf(ts), a.p[0], a.p[2]]); }
      if (K.length < 2) return;
      C.G.cars.push({ knots: K, until: Vg.t1 });
      const R = d.riders || {}, names = R.name || [], n = Math.max(names.length, R.n || 0);
      const head = (j) => { const q = Math.max(0, Math.min(j, K.length - 2)), a = K[q], b = K[q + 1]; return Math.atan2(b[1] - a[1], -(b[2] - a[2])); };   // leg j, radians
      const SEAT = [[-0.38, -0.05], [0.38, -0.05], [-0.38, 0.85], [0.38, 0.85]];        // driver, front passenger, rear (model x, z)
      for (let i = 0; i < n && i < SEAT.length; i++) {
        const at = (k, ox = 0) => { const h = head(k > 0 ? k - 1 : 0), c = Math.cos(h), sn = Math.sin(h), x = SEAT[i][0] + ox, z = SEAT[i][1], P = K[k]; const wx = P[1] + x * c - z * sn, wz = P[2] + x * sn + z * c; return [wx, C.ground(wx, wz) + 0.36, wz]; };
        const tl = C.man({ t: K[0][0], pos: at(0), frame: 0, dress: dressOfD(C, R.dress), name: names[i] || null, steady: true, face: head(0) / DEG });
        for (let k = 1; k < K.length; k++) tl.go('sit', at(k), { until: K[k][0] });
        tl.wait('sit', (d.alight || 0.8) + 0.5 * i);
        const out = at(K.length - 1, Math.sign(SEAT[i][0]) * 1.05); out[1] = C.ground(out[0], out[2]);
        tl.go('walk', out, { dur: 0.9 });
        // each rider's own destination (a pilot to his aircraft): run there, then climb in facing R.face
        const g = R.go && R.go[i] ? resolve(R.go[i], C, Vg, tl.t) : null;
        if (g && g.f === 0) { tl.go('run', g.p, { speed: 4.4 - 0.4 * i }); if (R.climb) { tl.hold('climb', tl.t + R.climb, R.face); tl.ended = true; continue; } }
        runSteps(C, tl, R.steps, Vg, d, { f: 0, p: tl.pos });
      }
    },
    men(C, d, Vg) {
      const a = resolve(d.at || { anchor: true }, C, Vg, Vg.t0); if (!a) return;
      const t0 = d.from ? tOf(d.from) : Vg.t0;
      for (let i = 0; i < d.n; i++) {
        const dress = dressOfD(C, d.dress), pos = near(C, a, d.r || 0);
        const tl = C.man({ t: t0 + (d.spread || 0) * C.rnd(), pos, frame: a.f, dress, hat: d.hat != null ? d.hat : (d.hatMix && C.rnd() < d.hatMix && /^civilian/.test(dress) ? 'brim' : undefined), prop: d.prop, face: d.face != null ? d.face : C.rnd() * 360, steady: d.steady, name: d.name ? d.name[i] : null, ...(d.skin ? { skin: d.skin[i], scale: 1 } : {}) });
        if (d.oil) tl.oilAt(tl.t - 1, d.oil * (0.6 + 0.4 * C.rnd()));
        runSteps(C, tl, d.steps, Vg, d, a);
      }
    },
    band(C, d, Vg) {
      const a = resolve(d.at, C, Vg, Vg.t0), until = tOf(d.until);
      const r = band(C, { frame: a.f, origin: a.p, face: d.face || 0, n: d.n, cols: d.cols, t: Vg.t0, playFrom: tOf(d.playFrom), until, guard: d.guard, dress: d.dress, guardDress: d.guardDress, steady: d.steady, guardSide: 0 });
      for (const tl of [...r.band, ...r.guard]) { tl.wait('attention', C.rnd() * 2.5); runSteps(C, tl, d.steps, Vg, d, a); }
    },
    gun(C, d, Vg) {
      let a = resolve(d.at, C, Vg, Vg.t0); if (!a) return;
      // ashore: a gun pit is never inside a building footprint (or its 4 m apron): take the nearest free spot (spiral search)
      if (a.f === 0 && C.blocked) { const pad = (x, z) => C.blocked(x, z) || C.blocked(x + 3, z) || C.blocked(x - 3, z) || C.blocked(x, z + 3) || C.blocked(x, z - 3); if (pad(a.p[0], a.p[2])) { let q = null; for (let r = 4; r <= 60 && !q; r += 4) for (let k = 0; k < 12; k++) { const an = (k / 12) * 6.283 + r * 0.37, x = a.p[0] + Math.cos(an) * r, z = a.p[2] + Math.sin(an) * r; if (!pad(x, z) && !C.isWater(x, z)) { q = [x, C.ground(x, z), z]; break; } } if (q) a = { f: 0, p: q }; } }
      const t0 = d.from ? tOf(d.from) : Vg.t0, fire = d.fire ? tOf(d.fire) : t0, until = tOf(d.until), face = d.face || 0;
      const fx = Math.sin(face * DEG), fz = -Math.cos(face * DEG), n = d.crew || 1;
      for (let k = 0; k < n; k++) {
        const ang = (k - (n - 1) / 2) * 0.9, off = k === 0 ? [0, 0] : [-fx * (1.1 + 0.35 * (k % 2)) + fz * (k % 2 ? 1 : -1) * (0.8 + 0.4 * Math.floor(k / 2)), -fz * (1.1 + 0.35 * (k % 2)) - fx * (k % 2 ? 1 : -1) * (0.8 + 0.4 * Math.floor(k / 2))];
        let post = [a.p[0] + off[0], a.p[1], a.p[2] + off[1]]; if (a.f === 0) post[1] = C.ground(post[0], post[2]); else if (C.deck && a.f === 1) post = onDeck(C, post);
        const from = d.arriveFrom ? resolve(d.arriveFrom, C, Vg, t0) : null, start = from && from.f === a.f ? near(C, from, 2) : post;
        const tl = C.man({ t: t0 + (from ? C.rnd() * 6 : 0), pos: start, frame: a.f, dress: dressOfD(C, d.dress), hat: d.hat, face, steady: d.steady !== false, name: d.name ? d.name[k] : null, ...(d.skin ? { skin: d.skin[k], scale: 1 } : {}) });
        if (d.sitUntil) tl.hold('sit_ground', tOf(d.sitUntil), face + 180);
        if (from && from.f === a.f) { if (a.f === 1 && C.deck) runOnDeck(C, tl, post); else tl.go('run', post, {}); }
        tl.hold(k === 0 ? 'idle' : 'kneel', Math.max(tl.t + 0.4, fire), face);
        tl.hold(k === 0 ? (d.gunnerClip || 'gunner') : (k % 2 ? 'kneel' : (n > 3 ? 'loader' : 'point_sky')), until, k === 0 ? face : face + ang * 40, k === 0 ? ((d.gunnerClip || 'gunner') === 'gunner' && d.mount !== false ? { prop: 'mg' } : undefined) : { prop: 0 });
        runSteps(C, tl, d.steps, Vg, d, a);
      }
    },
    abandon(C, d, Vg) {
      if (!C.E) return;
      const tw = d.toward ? resolve(d.toward, C, Vg, Vg.t0) : null;
      abandonShip(C, { n: d.n, t0: tOf(d.from), t1: tOf(d.to), until: Vg.t1, mode: d.mode || 'jump', side: d.side || 0, oil: d.oil || 0, z0: d.z0, z1: d.z1, dress: d.dress, toward: tw ? [tw.p[0], tw.p[2]] : Vg.toward });
    },
    swimmers(C, d, Vg) {
      const t0 = tOf(d.from), tw = d.toward ? resolve(d.toward, C, Vg, t0) : null, ships = (d.around || []).map(ship).filter(Boolean);
      const c = d.at ? resolve(d.at, C, Vg, t0) : null, off = d.off || [10, 60];
      const at = (i) => {
        if (ships.length) { const s = ships[(i + Math.floor(C.rnd() * 3)) % ships.length], side = C.rnd() < 0.75 ? Math.sign(listProfile(s, t0 - 600, t0 + 1200, 60).side || -1) || -1 : 1; const v = s.localToWorld(T('07:55'), [side * (s.beam / 2 + off[0] + C.rnd() * (off[1] - off[0])), 0, (C.rnd() - 0.5) * s.length * 1.05], V3()); return [v.x, v.z]; }
        const p = c ? c.p : [Vg.anchor[0], 0, Vg.anchor[1]], an = C.rnd() * 6.283, r = Math.sqrt(C.rnd()) * (d.r || 60); return [p[0] + Math.cos(an) * r, p[2] + Math.sin(an) * r];
      };
      swimmers(C, { n: d.n, at, t0, spread: d.spread || 0, until: Vg.t1, oil: d.oil, ashore: d.ashore, toward: tw ? [tw.p[0], tw.p[2]] : null, dress: d.dress });
    },
    boat(C, d, Vg) {
      const knots = [];
      for (const [spec, ts] of d.path) {
        const t = tOf(ts); let a = spec.local && C.E && !spec.ship ? resolve({ ...spec, world: true }, C, Vg, t) : resolve(spec, C, Vg, t); if (!a) return;
        let [x, , z] = a.p;
        if (!C.isWater(x, z)) { const c = Vg.waterHint || [Vg.anchor[0], Vg.anchor[1]]; let ok = false; for (let r = 8; r <= 400 && !ok; r += 8) for (let k = 0; k < 16 && !ok; k++) { const an = (k / 16) * 6.283, px = x + Math.cos(an) * r, pz = z + Math.sin(an) * r; if (C.isWater(px, pz) && C.isWater(px + Math.cos(an) * 6, pz + Math.sin(an) * 6)) { x = px + Math.cos(an) * 5; z = pz + Math.sin(an) * 5; ok = true; } } void c; if (!ok) return; }
        knots.push([t, x, z]);
      }
      // keep every leg on water: detour round a point of land through an offset way point, else cut the track short
      for (let i = 0; i < knots.length - 1; i++) {
        const a = knots[i], b = knots[i + 1], A = [a[1], 0, a[2]], B = [b[1], 0, b[2]];
        if (clear(C, A, B, true)) continue;
        const dx = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1; let fix = null;
        for (const off of [40, -40, 90, -90, 160, -160, 260, -260, 400, -400, 600, -600]) for (const u of [0.5, 0.3, 0.7]) { const M = [a[1] + dx * u - (dz / L) * off, 0, a[2] + dz * u + (dx / L) * off]; if (C.isWater(M[0], M[2]) && clear(C, A, M, true) && clear(C, M, B, true)) { fix = [a[0] + (b[0] - a[0]) * u, M[0], M[2]]; break; } if (fix) break; }
        if (fix) { knots.splice(i + 1, 0, fix); i++; } else { knots.length = i + 1; break; }
      }
      if (knots.length < 2) return;
      const span = knots[knots.length - 1][0] - knots[0][0] + 45, all = [];
      for (let r = 0; r < (d.shuttle || 1); r++) for (const k of knots) { const t = k[0] + r * span; if (t <= Vg.t1) all.push([t, k[1], k[2]]); }
      if (all.length < 2) return;
      boatCrew(C, { knots: all, kind: d.kind, length: d.length, crew: d.crew, rowers: d.rowers, passengers: d.passengers, dress: d.dress, passengerDress: d.passengerDress, passengerOil: d.passengerOil, t0: Math.max(Vg.t0, all[0][0] - 120), until: Math.min(Vg.t1, all[all.length - 1][0] + 240) });
    },
    cheer(C, d, Vg) { if (C.E) deckCrewCheer(C, { n: d.n, handlers: d.handlers, windows: d.windows.map((w) => [tOf(w[0]), tOf(w[1])]), t0: Vg.t0, t1: Vg.t1, dress: d.dress }); },
    stretcher(C, d, Vg) {
      const a = resolve(d.a, C, Vg, Vg.t0), b = resolve(d.b, C, Vg, Vg.t0), t0 = tOf(d.from), until = Math.min(Vg.t1, tOf(d.until));
      if (!a || !b || a.f !== b.f) return;
      // r5: bRow { step: [x, z], row: [x, z], perRow } lays the casualties set down at b in spaced rows (one slot each, in the order
      // the parties arrive) instead of scattering them within rb - at the Naval Hospital they piled up into heaps
      let slot = 0;
      const dropAt = () => { if (!d.bRow) return near(C, b, d.rb || 7); const R = d.bRow, k = slot++, j = k % R.perRow, r = Math.floor(k / R.perRow);
        const x = b.p[0] + R.step[0] * j + R.row[0] * r, z = b.p[2] + R.step[1] * j + R.row[1] * r; return [x, b.f === 0 ? C.ground(x, z) : b.p[1], z]; };
      for (let i = 0; i < d.parties; i++) {
        const A = near(C, a, 6), seed = C.rnd(), tS = t0 + C.rnd() * (d.spread != null ? d.spread : 240), dress = dressOfD(C, d.dress || 'navy_whites');
        let B = dropAt(), dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        const mk = (pos) => { const tl = C.man({ t: tS, pos, frame: a.f, dress, hat: d.hat }); tl.p.seed = seed; return tl; };
        let lead = mk(A), trail = mk([A[0] - ux * 1.95, A[1], A[2] - uz * 1.95]), k = 0;
        while (lead.t < until - L / 1.35 - 40 && k++ < 40) {
          if (k % 2 === 1) { // loaded: a casualty waits where they put the litter down
            if (k > 1) { [lead, trail] = [trail, lead]; B = dropAt(); dx = B[0] - lead.x; dz = B[2] - lead.z; L = Math.hypot(dx, dz) || 1; ux = dx / L; uz = dz / L; }
            const cas = C.man({ t: Math.max(Vg.t0, lead.t - 15 - C.rnd() * 90), pos: [lead.x - ux * 0.825, lead.y, lead.z - uz * 0.825], frame: a.f, dress: dressOfD(C, d.casualtyDress || [['navy_whites', 2], ['skivvies', 3], ['dungarees', 2]]), hat: 'none', face: Math.atan2(ux, -uz) / DEG, steady: true });
            if (d.oil) cas.oilAt(cas.t - 1, d.oil * (0.5 + 0.5 * C.rnd()));
            cas.hold('lie_wounded', lead.t + 4); lead.wait('kneel', 4, undefined, { prop: 0 }); trail.wait('kneel', 4, undefined, { prop: 0 });
            litterTrip(lead, trail, B, cas); cas.hold('lie_wounded', Vg.t1);
            const w = 15 + C.rnd() * 50; lead.wait('kneel', w, undefined, { prop: 0 }); trail.wait('kneel', w, undefined, { prop: 0 });
          } else { // back empty: the man who was at the rear leads
            [lead, trail] = [trail, lead];
            litterTrip(lead, trail, [A[0] - ux * 1.95, A[1], A[2] - uz * 1.95], null);
            const w = 4 + C.rnd() * 30; lead.wait('idle', w, undefined, { prop: 0 }); trail.wait('idle', w, undefined, { prop: 0 });
          }
        }
        lead.hold('idle', until, undefined, { prop: 0 }); trail.hold('idle', until, undefined, { prop: 0 });
      }
    },
    /** one documented casualty carried on a litter by named men: { a, b, lift, casualty { name, dress, from, face, steps, after }, names, dress [..], skin [..], arriveFrom, from, steps } */
    carry(C, d, Vg) {
      const a = resolve(d.a, C, Vg, Vg.t0), b = resolve(d.b, C, Vg, Vg.t0); if (!a || !b || a.f !== b.f) return;
      const tLift = tOf(d.lift), A = a.p, B = b.p, dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, h = Math.atan2(ux, -uz) / DEG, cd = d.casualty;
      const cas = C.man({ t: cd.from ? tOf(cd.from) : Vg.t0, pos: [A[0] - ux * 0.825, A[1], A[2] - uz * 0.825], frame: a.f, dress: cd.dress, name: cd.name, steady: true, face: cd.face != null ? cd.face : h, scale: 1 });
      runSteps(C, cas, cd.steps, { ...Vg, t1: tLift }, cd, a);
      const from = d.arriveFrom ? resolve(d.arriveFrom, C, Vg, Vg.t0) : null, tA = tOf(d.from);
      const mk = (k, post, face) => {
        const tl = C.man({ t: tA + k * 1.5, pos: from && from.f === a.f ? near(C, from, 1.2) : post, frame: a.f, dress: d.dress[k % d.dress.length], name: d.names ? d.names[k] : null, steady: true, scale: 1, ...(d.skin ? { skin: d.skin[k] } : {}) });
        if (a.f === 1 && C.deck) runOnDeck(C, tl, post); else tl.go('run', post, {});
        return tl.hold('kneel', tLift, face);
      };
      const f = mk(0, [A[0], A[1], A[2]], h + 180), r = mk(1, [A[0] - ux * 1.95, A[1], A[2] - uz * 1.95], h);
      litterTrip(f, r, [B[0], B[1], B[2]], cas);
      runSteps(C, cas, cd.after, Vg, cd, a);
      [f, r].forEach((tl, k) => { tl.wait('kneel', 5 + 4 * k, undefined, { prop: 0 }); runSteps(C, tl, d.steps, Vg, d, a); });
    },
    /**
     * Men blown over the side by a blast and swimming back aboard (Vestal): { t, n, side, back (share that returns), board (model z of the
     * ladder), names, nameDress, orderUntil, waverers, dress, oil }.  The named man climbs back first and orders the rest to their stations.
     */
    overboard(C, d, Vg) {
      const E = C.E, D = C.deck; if (!E) return;
      const tB = tOf(d.t), side = d.side || 1, hb = E.beam / 2, hd = (E.state ? E.state(tB).heading : 0) + (side > 0 ? 270 : 90), mix = d.dress || [['dungarees', 4], ['navy_whites', 2], ['skivvies', 2]];
      const work = [['hose', 2], ['idle', 2], ['kneel', 1], ['haul', 1]];
      let tOrder = tB + 150;
      for (let i = 0; i < d.n; i++) {
        const named = d.names && d.names[i], pos = D.sample(C.rnd, { z0: d.z0, z1: d.z1, side });
        const tl = C.man({ t: Vg.t0 + C.rnd() * 20, pos, frame: 1, dress: named && d.nameDress ? d.nameDress : dressOfD(C, mix), name: named || null, steady: true });
        tl.hold(named ? 'direct' : C.pick([['idle', 2], ['hose', 1], ['look_up', 1], ['kneel', 1]]), tB + C.rnd() * 0.35);
        tl.p.role = 'overboard';
        const w = E.localToWorld(tB, [side * (hb + 4 + C.rnd() * 11), 0, pos[2] + (C.rnd() - 0.5) * 8], V3());
        if (!C.isWater(w.x, w.z)) { tl.wait('collapse_back', 1.15); tl.wait('lie_dead', 30 + C.rnd() * 40); tl.wait('kneel', 3); tl.hold('idle', Vg.t1); continue; }
        tl.go('fall', [w.x, 0, w.z], { frame: 0, dur: 1.5 + C.rnd() * 0.5, arc: 2.2 + C.rnd() * 1.5, len: 6 });
        tl.oilAt(tl.t, d.oil || 0.8);
        tl.wait('tread', named ? 22 : 20 + C.rnd() * 80);
        if (!named && C.rnd() > (d.back != null ? d.back : 0.75)) { swimAshore(C, tl, { until: Vg.t1, toward: Vg.toward }); continue; }
        const zb = (d.board || 0) + (named ? 0 : (C.rnd() - 0.5) * (d.boardSpread || 12)), s0 = E.localToWorld(tB + 60, [side * (hb + 0.35), 0, zb], V3()), ex = side * (D.edgeX(zb, side) - 0.4), ey = D.yAt(ex, zb);
        tl.go('swim', [s0.x, 0, s0.z], { speed: named ? 1.0 : 0.7 + 0.3 * C.rnd() });
        tl.wait('cling', named ? 2 : 2 + C.rnd() * 25, hd, { prop: 0 });
        tl.go('climb', [ex, ey, zb], { frame: 1, dur: Math.max(3, ey / 0.5), len: ey, face: hd });
        if (named) { tl.go('walk', [ex - side * 2.2, ey, zb + 1.5], {}); tOrder = tl.t + 2; tl.hold('direct', d.orderUntil ? tOf(d.orderUntil) : tl.t + 120, side > 0 ? 60 : 300); tl.hold('idle', Vg.t1); }
        else { runOnDeck(C, tl, D.sample(C.rnd, {})); tl.hold(C.pick(work), Vg.t1); }
      }
      // men at the rail ready to abandon ship: they turn back when he comes over the side
      for (let i = 0; i < (d.waverers || 0); i++) {
        const z = (d.board || 0) + (C.rnd() - 0.5) * E.length * 0.45, x = side * (D.edgeX(z, side) - 0.5), y = D.yAt(x, z);
        const tl = C.man({ t: tB + 25 + C.rnd() * 50, pos: D.clamp(x * 0.25, z), frame: 1, dress: dressOfD(C, mix) });
        runOnDeck(C, tl, [x, y, z]); tl.hold(C.pick([['idle', 2], ['look_up', 1], ['kneel', 1]]), tOrder + C.rnd() * 10, side > 0 ? 90 : 270);
        runOnDeck(C, tl, D.sample(C.rnd, {}), 'run'); tl.hold(C.pick(work), Vg.t1);
      }
    },
    /**
     * Crews heaving at parked aircraft to roll them clear: { base, crews, per, from, spread, until, dress }.  Uses the battle plan's parked
     * aircraft that are not destroyed when present (else the installations' row slots); the aircraft themselves do not move, so the
     * men strain and rock them (0.4 m) rather than walk off with them.
     */
    pushCrews(C, d, Vg) {
      const t0 = tOf(d.from), until = Math.min(Vg.t1, tOf(d.until)), per = d.per || 4, plan = app.plan, slots = [];
      if (plan && plan.parked) for (const q of plan.parked) if (q.base === d.base && q.pos && (!q.fate || q.fate.kind === 'damaged')) slots.push({ x: q.pos[0], z: q.pos[2], h: q.heading || 0 });
      if (!slots.length) for (const r of X.rows.get(d.base) || []) for (let i = 0; i < (r.count || 0); i++) { const u = (i - (r.count - 1) / 2) * (r.spacing || 14), hr = r.headingDeg * DEG; slots.push({ x: r.x + Math.sin(hr) * u, z: r.z - Math.cos(hr) * u, h: r.aircraftHeadingDeg != null ? r.aircraftHeadingDeg : r.headingDeg + 90 }); }
      if (!slots.length) return;
      const c = Vg.anchor; slots.sort((p, q) => Math.hypot(p.x - c[0], p.z - c[1]) - Math.hypot(q.x - c[0], q.z - c[1]));
      const POSTS = [[-2.3, 2.0], [2.3, 2.0], [-3.7, 1.8], [3.7, 1.8], [0.45, 6.3]];
      for (let k = 0; k < Math.min(d.crews || 4, Math.ceil(slots.length / 2)); k++) {
        const sl = slots[k * 2], hr = sl.h * DEG, fx = Math.sin(hr), fz = -Math.cos(hr), rx = Math.cos(hr), rz = Math.sin(hr), tS = t0 + C.rnd() * (d.spread || 120), per0 = 9 + C.rnd() * 5;
        for (let i = 0; i < per; i++) {
          const [lat, back] = POSTS[i % POSTS.length], P0 = C.w(sl.x + rx * lat - fx * back, sl.z + rz * lat - fz * back), P1 = C.w(P0[0] + fx * 0.4, P0[2] + fz * 0.4);
          const tl = C.man({ t: tS + C.rnd() * 10, pos: near(C, { f: 0, p: [sl.x - fx * 35 + rx * lat * 4, 0, sl.z - fz * 35 + rz * lat * 4] }, 10), frame: 0, dress: dressOfD(C, d.dress) });
          tl.go('run', P0, { speed: 3.8 + C.rnd() * 1.4 }); tl.face = sl.h; tl.p.role = 'push';
          let th = Math.max(tl.t + 1, tS + 30), nh = 0;
          while (th < until - per0 - 4 && nh++ < 36) { tl.hold('push', th, sl.h); tl.go('push', P1, { dur: 1.3 }); tl.go('push', P0, { dur: 1.7, keepFace: true }); th += per0; }
          if (th < until - 60) { tl.hold('push', th, sl.h); tl.hold(C.pick([['kneel', 2], ['idle', 2], ['look_up', 1], ['sit_ground', 1]]), until); } else tl.hold('push', until, sl.h);
        }
      }
    },
    line(C, d, Vg) {
      const a = resolve(d.a, C, Vg, Vg.t0), b = resolve(d.b, C, Vg, Vg.t0); if (!a || !b || a.f !== b.f) return;
      const t0 = tOf(d.from), until = tOf(d.until), dx = b.p[0] - a.p[0], dz = b.p[2] - a.p[2], h = Math.atan2(dx, -dz) / DEG;
      for (let i = 0; i < d.n; i++) {
        const u = d.n > 1 ? i / (d.n - 1) : 0, x = a.p[0] + dx * u, z = a.p[2] + dz * u, y = a.f === 0 ? C.ground(x, z) : a.p[1];
        const tl = C.man({ t: t0 + i * (d.every || 1.5), pos: a.f === 1 && C.deck ? onDeck(C, [x, y, z]) : [x, y, z], frame: a.f, dress: dressOfD(C, d.dress), hat: 'none', face: h + 90, steady: true });   // r5: every (s between successive men, default 1.5)
        tl.p.seed = (i * 0.21) % 1;                       // phase runs down the line: the shell appears to travel
        tl.hold(d.clip || 'loader', until, h + 90);
        runSteps(C, tl, d.steps, Vg, d, a);
      }
    },
    operators(C, d, Vg) {
      if (app.getSystem && app.getSystem('radar')) return;      // the radar system registers "opana_operators" itself
      const p = C.land(Vg.anchor[0], Vg.anchor[1], 60);
      for (let i = 0; i < 2; i++) C.man({ t: Vg.t0, pos: [p[0] + i * 1.4, p[1], p[2] + 2 + i * 0.4], frame: 0, dress: 'army_khaki', hat: 'none', face: 0, name: ['Joseph L. Lockard', 'George E. Elliott'][i] }).hold(i ? 'sit' : 'operate', Vg.t1, 0);
    },
    /** men on and around an apron / flight line: guards and mechanics before the alarm, then the rush */
    baseRush(C, d, Vg) {
      // a vignette keeps its men at the parking rows near its anchor (a base's rows can spread over a kilometre: Ford Island,
      // Hickam), so that the place the camera hint frames is not left almost empty; ambient base groups use every row
      const rIn = d.rowsWithin || (Vg.radius ? Vg.radius + 60 : Infinity);
      const rows0 = X.rows.get(d.base) || [], rowsN = rows0.filter((r) => Math.hypot(r.x - Vg.anchor[0], r.z - Vg.anchor[1]) <= rIn), rows = rowsN.length ? rowsN : rows0, ap = d.apron ? X.aprons.get(d.apron) : null, alarm = d.alarm ? tOf(d.alarm) : null, t0 = Vg.t0, t1 = Vg.t1, c = [Vg.anchor[0], Vg.anchor[1]];
      const rowPt = (off) => { if (!rows.length) return near(C, { f: 0, p: [c[0], 0, c[1]] }, 80); const r = rows[Math.floor(C.rnd() * rows.length)], u = (C.rnd() - 0.5) * (r.length + 10), hx = Math.sin(r.headingDeg * DEG), hz = -Math.cos(r.headingDeg * DEG), side = C.rnd() < 0.5 ? -1 : 1, x = r.x + hx * u - hz * side * off, z = r.z + hz * u + hx * side * off; const p = C.land(x, z, 40); p.side = side; p.nx = -hz * side; p.nz = hx * side; return p; };
      const edgePt = () => { // somewhere off the paved area (barracks side): where men come running from
        for (let k = 0; k < 20; k++) { const an = C.rnd() * 6.283, r = 120 + C.rnd() * 140, x = c[0] + Math.cos(an) * r, z = c[1] + Math.sin(an) * r; if (!C.isWater(x, z) && !(C.blocked && C.blocked(x, z)) && !(ap && X.inApron(ap, x, z))) return [x, C.ground(x, z), z]; }
        return near(C, { f: 0, p: [c[0], 0, c[1]] }, 150);
      };
      for (let i = 0; i < d.n; i++) {
        const r = C.rnd(), dress = dressOfD(C, d.dress), rifle = alarm != null && C.rnd() < (d.rifles || 0);
        if (alarm == null || r < 0.28) { // on the line before the attack: sentries pacing, mechanics at work
          const p = rowPt(6 + C.rnd() * 5), tl = C.man({ t: t0, pos: p, frame: 0, dress: C.rnd() < 0.5 ? 'coveralls' : dress, hat: d.hat, prop: C.rnd() < 0.3 ? 'rifle' : undefined });
          const c0 = { f: 0, p: p.slice(0, 3) };
          walkAbout(C, tl, alarm != null ? alarm + C.rnd() * 9 : t1, () => near(C, c0, 22), { pause: 50, rest: [['idle', 3], ['stand_ease', 2], ['kneel', 1]] });
          if (alarm == null) continue;
          if (C.rnd() < 0.3) { tl.wait(C.rnd() < 0.5 ? 'look_up' : 'point_sky', 2 + C.rnd() * 5); }
          const dd = 45 + C.rnd() * 60, to = near(C, { f: 0, p: [p[0] + p.nx * dd, 0, p[2] + p.nz * dd] }, 12);
          tl.go('run', to, { speed: 4 + C.rnd() * 1.6 }); tl.wait(C.pick([['prone', 3], ['crouch', 3]]), 25 + C.rnd() * 90);
          if (C.rnd() < 0.6) { tl.go('run', rowPt(8), { speed: 3.6 + C.rnd() }); if (C.rnd() < 0.7) shuttle(C, tl, 'carry_box', t1); else tl.hold(C.pick([['kneel', 3], ['hose', 1], ['look_up', 1]]), t1); } else tl.hold(C.pick([['look_up', 2], ['crouch', 1], ['idle', 1]]), t1);
        } else { // the rush from barracks, tents and hangars
          let e0 = edgePt(), tgt = rifle ? near(C, { f: 0, p: [c[0], 0, c[1]] }, 110) : rowPt(7 + C.rnd() * 4);
          for (let k = 0; k < 8 && !clear(C, e0, tgt, false); k++) { e0 = edgePt(); if (k > 3) tgt = rifle ? near(C, { f: 0, p: [c[0], 0, c[1]] }, 110) : rowPt(7 + C.rnd() * 4); }
          if (!clear(C, e0, tgt, false)) e0 = near(C, { f: 0, p: tgt }, 25);
          const tl = C.man({ t: alarm + 8 + Math.pow(C.rnd(), 1.5) * 420, pos: e0, frame: 0, dress, hat: d.hat, prop: rifle ? 'rifle' : undefined });
          if (rifle) { tl.go('run', tgt, { speed: 3.8 + C.rnd() * 1.5 }); tl.hold('fire_rifle', t1, C.rnd() * 360); continue; }
          tl.go('run', tgt, { speed: 3.8 + C.rnd() * 1.8 });
          const k = C.rnd();
          if (k < 0.4) shuttle(C, tl, 'carry_box', t1); else tl.hold(C.pick([['kneel', 3], ['look_up', 2], ['point_sky', 1], ['idle', 1], ['hose', 1]]), t1);
        }
      }
      // crews at the aircraft that can still be saved
      if (d.crews && alarm != null) GEN.pushCrews(C, { base: d.base, crews: d.crews, per: 4, from: alarm + 150, spread: 240, until: t1, dress: d.dress }, Vg);
    },
  };
  pop.GEN = GEN; pop.resolve = resolve;

  // ---- vignettes --------------------------------------------------------------------------------------------
  for (const v of data.vignettes) {
    const rec = { ...v, group: null, entityId: 'vig_' + v.id, present: false };
    pop.vignettes.push(rec); pop.vignetteById.set(v.id, rec);
    if (!v.staged || !v.directives || !v.directives.length) continue;
    const t0 = T(v.t0), t1 = v.t1 ? T(v.t1) : t0 + 1800;
    let E = null, center = null, anchor = v.anchor ? [v.anchor.x, v.anchor.z] : [0, 0], local = null;
    if (v.frame.entity) {
      E = ship(v.frame.entity);
      if (!E && v.fallback && o.standIns !== false) { E = staticDeckEntity({ id: v.frame.entity, ...v.fallback }); rec.standIn = true; }
      if (!E) { rec.skipped = `entity ${v.frame.entity} absent`; continue; }
      const D = deckOf(E); local = D.spot(v.frame.spot || 'midships');
      const w = E.localToWorld(t0, local, V3()); anchor = [w.x, w.z];
    } else {
      const C0 = makeCtx(app, { id: 'tmp', entity: null }, { paved: X.paved, blocked: X.blocked, pavedLift: X.pavedLift });
      const a = resolve(v.frame.world, C0, { anchor, t0, t1 }, t0);
      if (!a) { rec.skipped = 'anchor unresolved'; continue; }
      anchor = [a.p[0], a.p[2]]; center = a.p.slice();
      if (!C0.isWater(center[0], center[2])) { const l = C0.land(center[0], center[2], 300); center = l; anchor = [l[0], l[2]]; }
    }
    const G = new Group({ id: 'vig_' + v.id, kind: 'vignette', entity: E, entityId: E ? E.id : null, center, local, radius: v.radius || 60, t0, t1, priority: 2,
      build: (C) => { const Vg = { anchor, t0, t1, radius: v.radius || 60, toward: X.place.get('ford_island_nas') ? [X.place.get('ford_island_nas').x, X.place.get('ford_island_nas').z] : null }; for (const d of v.directives) { const g = GEN[d.gen]; if (!g) throw new Error('unknown directive ' + d.gen); g(C, d, Vg); } } });
    add(G); rec.group = G; rec.present = true;
  }

  // ---- ambient: ships ---------------------------------------------------------------------------------------
  const A = data.ambient || {};
  const vigShips = new Set(pop.vignettes.filter((v) => v.present && v.frame.entity).map((v) => v.frame.entity));
  if (A.ships) {
    const S = A.ships, w0 = T(S.window[0]), w1 = T(S.window[1]), alarm0 = T(S.alarm);
    for (const E of reg.list('ship')) {
      if (E.side !== 'us' || !E.localToWorld || (E.length || 0) < S.minLength) continue;
      const n = Math.min(S.max, Math.round((E.length || 100) * (S.perMetre[E.type] != null ? S.perMetre[E.type] : S.perMetre.default)));
      if (n < 2) continue;
      add(new Group({ id: 'amb_' + E.id, kind: 'ship', entity: E, entityId: E.id, radius: (E.length || 100) * 0.6 + 40, t0: w0, t1: w1, build: (C) => shipCompany(C, { n, alarm0, spread: S.alarmSpread, t0: w0, t1: w1, band: E.type === 'BB' && !['nevada', 'arizona'].some((s) => s === E.id && vigShips.has(s)) }) }));
    }
  }
  function shipCompany(C, o2) {
    const E = C.E, D = C.deck, rec = E.rec || {}, L = E.length, t0 = o2.t0, t1 = o2.t1;
    const aaT = (E.aaKeys || []).find((k) => k[1] > 0), alarm = Math.min(o2.alarm0 + C.rnd() * o2.spread, aaT ? aaT[0] - 20 : 1e12);
    // ships in dry dock / the floating dock, and ships under way (Nevada, Vestal), are not abandoned over the side
    const docked = !!((rec.mooring && rec.mooring.dock) || rec.attach), moving = !!E.moves;
    const P = listProfile(E, alarm - 120, t1, 15), capsize = P.max > 60 && !docked;
    const mag = (rec.hits || []).find((h) => h.kind === 'magazine' && (h.size || 0) >= 20), tMag = mag ? T(mag.t) : null, sinkT = docked || moving ? null : P.sinkT;
    const mixed = [['navy_whites', 3], ['skivvies', 3], ['dungarees', 4]], big = L > 140;
    const ford = X.place.get('ford_island_nas'), toward = ford ? [ford.x, ford.z] : null;
    const leave = (tl, tA) => { // what a man still on deck does once the ship is lost
      if (tMag != null && tl.t <= tMag) {
        if (Math.abs(tl.z - mag.local[2]) < L * 0.36) { tl.hold(tl.p.segs.length ? 'idle' : 'idle', Math.max(tl.t + 0.1, tMag)); return true; }   // forward: gone in the blast
        tl.hold('idle', tMag + 0.2 + C.rnd() * 0.5); tl.wait(C.rnd() < 0.5 ? 'collapse_back' : 'collapse_fwd', 1.15); tl.wait('lie_dead', 25 + C.rnd() * 90);
        tl.wait('kneel', 3); abandonShip(C, { tls: [tl], t0: tl.t + 10, t1: tl.t + 900, until: t1, side: 0, oil: 0.7, toward, profile: P }); return true;
      }
      if (capsize && P.t8 != null) { tl.hold('idle', Math.max(tl.t + 0.1, Math.min(tA, P.t8 + C.rnd() * 30))); abandonShip(C, { tls: [tl], t0: tl.t, t1: tl.t + 60, until: t1, mode: 'capsize', oil: 0.7, toward, profile: P }); return true; }
      return false;
    };
    const gunPosts = [];
    const guns = manStations(C, { t0, t: alarm, spread: big ? 45 : 90, from: (i, post) => { gunPosts.push(post); return D.sample(C.rnd, {}); }, before: [['idle', 3], ['stand_ease', 2], ['sit_ground', 1]], dress: mixed, until: t1, max: Math.max(2, Math.round(o2.n * 0.11)), per: { '5in': 4, '3in': 3, '1.1in': 3, '.50': 2 } });
    // gun crews of a lost ship leave their guns
    if (capsize || tMag != null || (sinkT != null && P.sinkMax > 4)) for (const tl of guns) {
      const last = tl.p.segs[tl.p.segs.length - 1], tQuit = tMag != null ? tMag : capsize ? (P.t20 || P.t8) + C.rnd() * 40 : sinkT + 300 + C.rnd() * 900;
      if (last.t0 < tQuit) { last.t1 = tQuit; tl.t = tQuit; } else { tl.p.segs.pop(); tl.t = last.t0; tl.x = last.x0; tl.y = last.y0; tl.z = last.z0; }
      if (tMag != null) { if (Math.abs(tl.z - mag.local[2]) < L * 0.36) continue; tl.wait('collapse_back', 1.15); tl.wait('lie_dead', 30 + C.rnd() * 60); }
      abandonShip(C, { tls: [tl], t0: tl.t, t1: tl.t + (capsize ? 40 : 600), until: t1, mode: capsize ? 'capsize' : 'jump', oil: 0.7, toward, profile: P });
    }
    const rest = Math.max(0, o2.n - guns.length);
    // colour detail aft, jack party forward, band and guard on battleships
    let used = 0;
    if (L > 60 && !moving) {
      const fan = D.spot('fantail', 0, 5), bow = D.spot('bow', 0, 2);
      for (const [sp, k] of [[fan, 3], [bow, 2]]) for (let i = 0; i < k && used < rest; i++, used++) {
        const tl = C.man({ t: T('07:50') + C.rnd() * 60, pos: [sp[0] + (i - (k - 1) / 2) * 0.9, sp[1], sp[2]], frame: 1, dress: 'navy_whites', face: sp === fan ? 180 : 0 });
        tl.hold('attention', alarm + C.rnd() * 4);
        if (sp === fan && i < 2) tl.wait('haul', 9 + C.rnd() * 5, 180);         // the ensign goes up in haste as the alarm sounds (interpolated)
        if (!leave(tl, alarm + 60)) { runOnDeck(C, tl, D.sample(C.rnd, {})); }
      }
      if (o2.band && used + 22 < rest) {
        const a = D.spot('fantail', 0, -7), r = band(C, { frame: 1, origin: a, face: 180, n: 16, cols: 8, t: T('07:51'), playFrom: T('08:00'), until: alarm, guard: 4 });
        for (const tl of [...r.band, ...r.guard]) { used++; tl.wait('attention', C.rnd() * 3); if (!leave(tl, alarm + 40)) runOnDeck(C, tl, D.sample(C.rnd, { z0: -L * 0.2, z1: L * 0.3 })); }
      }
    }
    // everyone else: Sunday routine, then to stations (below), ammunition parties, damage control
    for (let i = used; i < rest; i++) {
      const pos = D.sample(C.rnd, {}), tl = C.man({ t: t0, pos, frame: 1, dress: C.pick(mixed) }), r = C.rnd(), c0 = { f: 1, p: pos };
      if (moving && alarm > t0 + 600) { tl.hold(C.pick([['idle', 2], ['stand_ease', 1]]), t1); continue; }
      const tA = alarm + C.rnd() * (big ? 50 : 100);
      if (r < 0.45) walkAbout(C, tl, tA, () => near(C, c0, 14), { pause: 60 }); else tl.hold(C.pick([['idle', 4], ['stand_ease', 3], ['sit_ground', 2], ['sit', 0]]), tA);
      if (C.rnd() < 0.55) tl.wait(C.rnd() < 0.6 ? 'look_up' : 'point_sky', 3 + C.rnd() * 7);
      const stay = C.rnd();
      if (stay < 0.5 && !capsize && tMag == null) { runOnDeck(C, tl, D.clamp(pos[0] * 0.3, pos[2] + (C.rnd() - 0.5) * 16, 0.5)); continue; }   // to a hatch or a door in the superstructure, and below
      if (capsize || tMag != null) { runOnDeck(C, tl, D.sample(C.rnd, {})); if (leave(tl, tl.t + 20 + C.rnd() * 200)) continue; }
      // topside parties: ammunition to the guns, hoses
      const post = gunPosts.length ? gunPosts[Math.floor(C.rnd() * gunPosts.length)] : D.sample(C.rnd, {});
      runOnDeck(C, tl, D.snap([post[0] * 0.85 + (C.rnd() - 0.5) * 2, post[1], post[2] + (C.rnd() - 0.5) * 5]));
      const tEnd = sinkT != null && P.sinkMax > 4 ? sinkT + 200 + C.rnd() * 1500 : t1;
      if (C.rnd() < 0.6) shuttle(C, tl, 'carry_box', tEnd); else tl.hold(C.pick([['hose', 2], ['kneel', 1], ['look_up', 1], ['idle', 1]]), tEnd);
      if (tEnd < t1 - 30) abandonShip(C, { tls: [tl], t0: tl.t, t1: tl.t + 300, until: t1, side: 0, oil: 0.6, toward, profile: P });
    }
    // more men come up from below as she goes over
    if (capsize && P.t8 != null && !vigShips.has(E.id)) abandonShip(C, { n: Math.round(o2.n * 0.5), t0: P.t8, t1: P.t40 || P.t8 + 200, until: t1, mode: 'capsize', oil: 0.7, toward, profile: P });
  }

  // ---- ambient: carriers, bases, towns ----------------------------------------------------------------------
  if (A.carriers) {
    const K = A.carriers, w0 = T(K.window[0]), w1 = T(K.window[1]);
    for (const E of reg.list('ship')) {
      if (E.type !== 'CV' || E.side !== 'jp' || !E.localToWorld || (K.skip || []).includes(E.id) && vigShips.has(E.id)) continue;
      add(new Group({ id: 'amb_' + E.id, kind: 'carrier', entity: E, entityId: E.id, radius: E.length * 0.6 + 30, t0: w0, t1: w1, build: (C) => deckCrewCheer(C, { n: K.n, handlers: K.handlers, windows: K.windows.map((w) => [T(w[0]), T(w[1])]), t0: w0, t1: w1 }) }));
    }
  }
  const C00 = makeCtx(app, { id: 'tmp0', entity: null }, { paved: X.paved, blocked: X.blocked, pavedLift: X.pavedLift });
  for (const b of A.bases || []) {
    const rows = X.rows.get(b.id) || [], pl = X.place.get(b.id) || reg.get(b.id);
    if (!rows.length && !pl) continue;
    let cx = 0, cz = 0; if (rows.length) { for (const r of rows) { cx += r.x; cz += r.z; } cx /= rows.length; cz /= rows.length; } else if (pl.x != null) { cx = pl.x; cz = pl.z; } else { const v = pl.getPosition(0, V3()); cx = v.x; cz = v.z; }
    const c = C00.land(cx, cz, 300), w0 = T(b.window[0]), w1 = T(b.window[1]);
    let rad = 260; for (const r of rows) rad = Math.max(rad, Math.hypot(r.x - c[0], r.z - c[2]) + r.length / 2 + 120);
    add(new Group({ id: 'amb_' + b.id, kind: 'base', center: c, radius: Math.min(rad, 900), t0: w0, t1: w1, build: (C) => GEN.baseRush(C, { n: b.n, base: b.id, alarm: b.alarm, dress: b.dress, rifles: 0.18, crews: b.crews || 0 }, { anchor: [c[0], c[2]], t0: w0, t1: w1 }) }));
  }
  for (const h of A.honolulu || []) {
    const pl = X.place.get(h.place) || reg.get(h.place); if (!pl) continue;
    let x, z; if (pl.x != null) { x = pl.x; z = pl.z; } else { const v = pl.getPosition(0, V3()); x = v.x; z = v.z; }
    const c = C00.land(x + (h.dx || 0), z + (h.dz || 0), 300), w0 = T('07:30'), w1 = T('10:00');
    add(new Group({ id: 'amb_town_' + h.id, kind: 'town', center: c, radius: 90, t0: w0, t1: w1, build: (C) => GEN.men(C, { n: h.n, at: { anchor: true }, r: 60, dress: h.dress || [['civilian_m', 4], ['civilian_f', 3], ['navy_whites', 1]], hatMix: h.dress ? 0 : 0.3, steps: [{ wander: 28, until: h.lookAt }, { lookUp: '10:00:00' }] }, { anchor: [c[0], c[2]], t0: w0, t1: w1 }) }));
  }
  void formation; void swimAshore; void PROP; void HAT; void toWorld; void validateGroup;
  return pop;
}
