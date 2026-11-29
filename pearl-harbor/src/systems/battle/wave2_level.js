// Second wave, horizontal bombers: 54 B5N2 of Shokaku and Zuikaku in nine-plane divisions (V of Vs), each division
// releasing on its leader over Hickam, NAS Kaneohe Bay and Ford Island.  The division's guide flies the researched
// route, the bomb run (solved by the kit for the leader's first bomb) and the way home; every aircraft holds its slot
// from the form-up to the break for landing, and drops its own bombs from its own position: the pattern on the ground
// is the formation.  Renderer-free.
import { T } from '../../core/timeutil.js';
import { KT } from '../../core/geo.js';

/** Which building footprint (data/installations.json "targets") contains a point, if any. */
export function buildingAt(W, x, z) {
  for (const b of W.buildings) {
    const dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx) > 160 || Math.abs(dz) > 160) continue;
    const h = (b.headingDeg || 0) * Math.PI / 180, al = dx * Math.sin(h) - dz * Math.cos(h), ac = dx * Math.cos(h) + dz * Math.sin(h);
    if (Math.abs(al) <= b.length / 2 && Math.abs(ac) <= b.width / 2) return b;
  }
  return null;
}

export function buildLevel(W, g, flyBack) {
  const { kit, cfg, plan } = W, L = cfg.level, v = L.speedKn * KT;
  // 1. the guides: bomb run, then egress, rendezvous, home
  g.guides.forEach((gd, k) => {
    const run = L.runs.find((r) => r.group === g.id && r.chutai === k);
    if (!run) throw new Error(`[wave2] no level-bombing run for ${g.id} division ${k + 1}`);
    const gy = kit.ground(run.aim.x, run.aim.z);
    gd.b.levelBombRun({ point: [run.aim.x, gy, run.aim.z], alt: run.alt, speed: v, runHeading: run.heading, tHit: T(run.tHit), kind: run.load[0][0], release: false, after: 5, quiet: true });
    g.runs[k] = { run, tRelease: gd.b.last.tRelease, tHit: gd.b.last.tHit, tIP: gd.b.last.tIP, aimY: gy };
    flyBack(W, g, gd, 0);
  });
  // 2. the aircraft
  for (const m of g.members) {
    const { run, tRelease, tIP, aimY } = g.runs[m.chutai], gd = g.guides[m.chutai], b = m.b;
    const drops = [];
    let t = tRelease + (m.pos === 0 ? 0 : 0.08 + W.rnd(m.id, 'drop') * L.humanDelayS);
    for (const [kind, n] of run.load) for (let j = 0; j < n; j++) { drops.push({ kind, t }); t += kind === 'bomb60' ? L.stickIntervalS : L.secondBombS; }
    const tLast = drops[drops.length - 1].t;
    W.follow(m, gd, tLast, { first: true });
    b.phase('attack', tIP - 5); b.phase('egress', tLast + 3);
    let hits = 0, water = 0, ground = 0;
    drops.forEach((d, j) => {
      const o = { t: d.t, kind: d.kind, loadAfter: drops[j + 1] ? drops[j + 1].kind : null, targetId: run.base };
      if (m.pos === 0 && j === 0) { o.point = [run.aim.x, aimY, run.aim.z]; o.result = 'miss'; }
      b.dropOrdnance(o);
      const rec = b.last && b.last.impactRec, ord = b.last && b.last.ordnance;
      if (!rec || rec.t < d.t) return;
      const bld = buildingAt(W, rec.pos[0], rec.pos[2]);
      if (bld) { rec.surface = 'building'; rec.kind = 'bomb_hit'; rec.targetId = run.base; rec.note = `${d.kind === 'bomb60' ? '60 kg' : '250 kg'} bomb on ${bld.name || bld.id} (${run.what})`; rec.building = bld.id; ord.result = 'hit'; ord.targetId = run.base; hits++; }
      else { rec.note = `${d.kind === 'bomb60' ? '60 kg' : '250 kg'} bomb, pattern on ${run.what}`; if (rec.surface === 'water') water++; else ground++; }
      W.levelLog.push({ group: g.id, chutai: m.chutai, flight: m.id, kind: d.kind, t: rec.t, pos: rec.pos.slice(), surface: rec.surface, building: bld ? bld.id : null });
    });
    m.tAttack = tRelease; m.back = gd; m.joinFrom = b.t;
    m.bombs = { hits, water, ground };
  }
  // 3. a building documented as burnt out by this attack (Hangar 1 at Kaneohe)
  g.runs.forEach((r, k) => {
    const f = r.run.fire; if (!f) return;
    const o = W.buildings.find((x) => x.id === f.object); if (!o) return;
    const t0 = r.tHit + 4, t1 = t0 + f.hours * 3600;
    plan.addFire({ id: `w2_fire_${f.object}`, kind: 'building', pos: [o.x, (o.y || 0) + o.height * 0.6, o.z], t0, t1, radius: f.radius, smoke: 0.9, plume: f.plume, intensity: [[t0, 0.2], [t0 + 240, 1], [t0 + 2400, 0.9], [t1 - 1800, 0.35], [t1, 0]], note: `${o.name || f.object} burning after the level bombers' pattern (research: burns out with the PBYs inside)` });
  });
}
