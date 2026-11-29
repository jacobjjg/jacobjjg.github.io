// Second wave, fighters: 35 A6M2 under Lt Shindo.  Akagi and Kaga units cover the harbor, then strafe Hickam and
// the south end of Ford Island; Soryu's strafes NAS Kaneohe Bay (Lt Iida's deliberate crash, the fight with
// Sanders's P-36s over Kaneohe Bay); Hiryu's makes one pass at Kaneohe and works over Bellows Field.
// The American aircraft are flown by the US air module: this module only places the Japanese side of each
// encounter and lists it in plan.wave2.handoff.  Renderer-free.
import { T } from '../../core/timeutil.js';
import { hdgX, hdgZ, bearing } from './flightkit_path.js';
import { strafe, lost } from './wave2_dive.js';

const SITE = { hickam: 'hickam_field', ford: 'ford_island_nas', kaneohe: 'kaneohe_nas', bellows: 'bellows_field' };

function finish(W, m) { m.b.f.leader = m.idx ? m.g.leaderId : null; m.flight = m.b.build(); }

export function buildFighters(W, g) {
  const { kit, cfg } = W, F = cfg.fighters[g.id], S = cfg.strafe, gd = g.guides[0];
  const losses = cfg.losses.filter((l) => l.group === g.id);
  const seq = F.passes.flatMap(([site, n]) => new Array(n).fill(site));
  const fight = F.fight ? { ...F.fight, c: W.xz(F.fight) } : null;

  g.members.forEach((m) => {
    const b = m.b, i = m.idx, loss = losses.find((l) => l.index === i) || null;
    W.follow(m, gd, gd.f.t1 - 0.5, { first: true });
    let stopAt = T(F.endBy) - 40 * W.rnd(m.id, 'end');
    if (loss && loss.how === 'strafing') stopAt = T(loss.tFatal) - 240;
    if (loss && loss.how === 'iida') stopAt = T(F.iida.tTurnBack) - 200;
    if (loss && loss.damageT && loss.how !== 'ditch') b.damage({ t: T(loss.damageT), smoke: 0.18, fire: 0, ramp: 2 });
    let n = 0, nBellows = 0;
    for (const site of seq) {
      if (b.t > stopAt) break;
      const lines = S[site].filter((l) => !l.t), o = {};
      let ln = lines[(i + n * 2 + Math.floor(i / 3)) % lines.length], whiteman = false, bishop = false;
      if (n === 0) { o.tFire = T(F.first) + F.staggerS * i; if (F.firstExit) o.exit = F.firstExit; }
      if (site === 'bellows') {
        // Hills stand north and west of Bellows: a left-hand racetrack over the field, the beach and Waimanalo Bay, flown slowly
        // enough to stay inside it: run in from the sea, climbing left turn, downwind offshore, left again onto the run-in.
        const P = F.pattern;
        // research order: Whiteman is caught lifting off about 09:05-09:06, Bishop is chased out to sea about 09:07-09:08.
        // A circuit of the racetrack takes about two minutes: the fourth aircraft's FIRST pass is the one down the runway
        // that catches Whiteman, and the third aircraft, coming off its second pass, finds Bishop heading out over the water.
        if (nBellows === 0 && i === 3) { ln = S.bellows.find((l) => l.t); whiteman = true; }
        bishop = nBellows === 2 && i === 2;
        const u = [hdgX(ln.bearing), hdgZ(ln.bearing)], nl = [hdgX(ln.bearing - 90), hdgZ(ln.bearing - 90)];
        const jx = 240 * (W.rnd(m.id, 'bx' + n) - 0.5), jz = 240 * (W.rnd(m.id, 'bz' + n) - 0.5);
        if (nBellows === 0) for (const q of F.transit || []) b.goto([q.x, q.alt, q.z], { alt: q.alt });      // round the Mokapu Peninsula by sea
        else {
          if (bishop) { // the P-40 chased out over the water (Bishop): he fires as he comes off the field, heading out to sea
            const t = b.t + 3.5, c = b.cursor();
            b.gunFire(t - 4.5, t - 1, { target: 'us_p40_bishop' });
            W.handoff.push({ t: t - 4.5, kind: 'shoots_down', by: m.id, victim: 'P-40B of 2nd Lt Samuel Bishop, chased out to sea from Bellows and shot down offshore (research 09:06, about 800 m out)', window: [t - 25, t - 1], pos: [c.x, 0, c.z] });
          }
          b.goto([ln.x + nl[0] * P.offset - u[0] * P.down + jx, P.alt, ln.z + nl[1] * P.offset - u[1] * P.down + jz], { alt: P.alt, speed: P.speed });
        }
        b.goto([ln.x - u[0] * P.run + jx * 0.3, P.alt - 40, ln.z - u[1] * P.run + jz * 0.3], { alt: P.alt - 40, heading: ln.bearing, speed: P.speed });
        Object.assign(o, { altFire: 26, pullUpTo: 300, exit: 'left', exitAngle: 160, speed: P.passSpeed });
      }
      const L = strafe(W, m, ln, SITE[site], o);
      if (n === 0) m.tAttack = L.tFire;
      n++;
      if (site === 'bellows') nBellows++;
      if (whiteman) W.handoff.push({ t: L.tFire, kind: 'strafes_takeoff', by: m.id, victim: 'P-40B of 2nd Lt George Whiteman lifting off from Bellows (research 09:05): crashes and burns beyond the end of the runway', window: [L.tFire, L.tEnd], pos: [ln.x, kit.ground(ln.x, ln.z), ln.z] });
    }
    if (m.tAttack == null) m.tAttack = T(F.first);

    if (loss && loss.how === 'strafing') {
      const q = W.near(loss.near.x, loss.near.z, true), c = b.cursor(), h = bearing(c.x, c.z, q.x, q.z), d = loss.style === 'disintegrate' ? 0 : 480;
      const px = q.x - hdgX(h) * d, pz = q.z - hdgZ(h) * d;
      W.arrive(b, px, 150, pz, T(loss.tFatal), { heading: h, v: 95, minAGL: 140 });
      const tf = b.t;
      b.crash({ style: loss.style, impact: loss.style === 'disintegrate' ? undefined : [q.x, 0, q.z], cause: loss.cause, fate: 'shot_down' });
      lost(W, m, loss, tf, b.last);
      return finish(W, m);
    }
    if (loss && loss.how === 'iida') {
      const I = F.iida, s0 = W.xz(I.site), s = W.near(s0.x, s0.z, false), gy = kit.ground(s.x, s.z);
      b.damage({ t: T(I.tHit), smoke: 0.3, fire: 0, ramp: 2 });           // petrol streaming from the holed tank
      const up = { x: s.x - 2900, z: s.z - 2700 };                        // re-forms with his wingmen north-west of the station, signals, turns back alone
      W.arrive(b, up.x, 650, up.z, T(I.tTurnBack), { v: 95, side: -1, minAGL: 300 });
      const h = 128, d0 = 2500, px = s.x - hdgX(h) * d0, pz = s.z - hdgZ(h) * d0, alt = gy + 420;
      W.arrive(b, px, alt, pz, T(I.tCrash) - 23, { heading: h, v: 95, side: -1, minAGL: 300 });
      const tf = b.t;
      b.gunFire(tf + 5, tf + 19, { target: 'kaneohe_nas' });
      b.crash({ style: 'dive', impact: [s.x, gy + 0.5, s.z], cause: loss.cause, fate: 'crashed', smoke: 0.45, fire: 0.05, burn: 1500 });
      lost(W, m, loss, tf, b.last, { siteBasis: 'research (marker on Reed Road; medium)' });
      return finish(W, m);
    }
    if (fight) {
      const t0 = T(fight.t0), t1 = T(fight.t1), c = fight.c, r = (k) => W.rnd(m.id, k);
      const A = [c.x + 900 * (r('ax') - 0.5), c.z + 900 * (r('az') - 0.5)];
      if (b.t < t0 - 40) b.orbit({ center: A, radius: 1000 + 70 * i, alt: fight.altLo + 120 + 35 * i, until: t0 + 12 * r('f0'), dir: 'left' });
      const inFight = loss && loss.how === 'fight', tEnd = inFight ? T(loss.tFatal) + 4 : t1 - 20 * r('f1');
      // the melee: hard turns between points scattered through the fight's volume (the P-36s are the US air module's)
      for (let k = 0; k < 60 && b.t < (inFight ? tEnd - 75 : tEnd - 1); k++) {
        const cu = b.cursor();
        let C = [c.x + (r('fx' + k) - 0.5) * 3000, c.z + (r('fz' + k) - 0.5) * 3000];
        const d = Math.hypot(C[0] - cu.x, C[1] - cu.z);
        if (d < 900) C = [cu.x + ((C[0] - cu.x) / (d || 1)) * 900 + 1, cu.z + ((C[1] - cu.z) / (d || 1)) * 900];
        const dd = Math.max(900, d), want = fight.altLo + (fight.altHi - fight.altLo) * r('fa' + k), alt = Math.min(Math.max(want, cu.y - 0.1 * dd), cu.y + 0.07 * dd);
        b.goto([C[0], alt, C[1]], { alt, speed: 88 + 14 * r('fv' + k) });
      }
      const G = (ta, tb, who) => { if (b.t > T(tb)) b.gunFire(T(ta), T(tb), { target: who }); };
      if (i === 3) { b.damage({ t: T('09:19:10'), smoke: 0.35, fire: 0, ramp: 2 }); b.damage({ t: T('09:27:00'), smoke: 0.15, fire: 0, ramp: 40 }); m.special = { damaged: true }; W.handoff.push({ t: T('09:19:10'), kind: 'damaged_by', victim: m.id, by: 'us_p36_sanders', window: [T('09:18:40'), T('09:19:10')], note: 'Sanders fires on the leading Zero, which falls away smoking (research 09:19); Fujita lands with a failing engine' }); }
      if (i === 4) { G('09:21:05', '09:21:09', 'us_p36_sterling'); W.handoff.push({ t: T('09:21:05'), kind: 'shoots_down', by: m.id, victim: 'P-36A of 2nd Lt Gordon Sterling: set on fire, goes into Kaneohe Bay (research 09:21)', window: [T('09:20:40'), T('09:21:09')] }); }
      if (i === 1 || i === 2) { G(i === 1 ? '09:24:10' : '09:24:20', i === 1 ? '09:24:13' : '09:24:23', 'us_p36_rasmussen'); W.handoff.push({ t: T('09:24:10'), kind: 'damages', by: m.id, victim: 'P-36A of 2nd Lt Philip Rasmussen: shot up by two Zeros, one head-on (research 09:24); he escapes into cloud', window: [T('09:24:00'), T('09:24:25')] }); }
      if (inFight) {
        const tf0 = T(loss.tFatal);
        W.arrive(b, c.x, 2100, c.z, tf0, { v: 92, minAGL: 1500 });      // over the researched spot when the P-36s get him
        const tf = b.t;
        b.crash({ style: loss.style || 'dive', cause: loss.cause, fate: 'shot_down' });
        lost(W, m, loss, tf, b.last);
        W.handoff.push({ t: tf, kind: 'kill', victim: m.id, by: loss.by, window: [tf - 25, tf], pos: b.last.pos, note: loss.cause });
        return finish(W, m);
      }
    }
    if (loss && loss.how === 'ditch') {
      b.damage({ t: T(loss.damageT), smoke: 0.32, fire: 0, ramp: 2 });
      m.special = { kind: 'leave', damaged: true, run: (mm, back) => {
        b.followLeader(back.f, mm.slot, { lag: mm.lag, until: T(loss.tLeave), phase: 'egress' });
        b.damage({ t: b.t - 90, smoke: 0.6, fire: 0, ramp: 30 });
        b.ditch({ cause: loss.cause });
        const f = b.f.fate || { t: b.t, pos: [b.cursor().x, 0, b.cursor().z] };
        lost(W, mm, loss, T(loss.damageT), { tImpact: f.t, pos: f.pos, surface: 'water' });
        finish(W, mm);
      } };
    }
    if (loss && loss.how === 'niihau') {
      m.special = { kind: 'leave', damaged: true, run: (mm, back) => {
        const s = W.xz(loss), tC = T(loss.t);
        b.followLeader(back.f, mm.slot, { lag: mm.lag, until: T(loss.tLeave), phase: 'egress' });
        b.route([{ x: s.x + 9000, z: s.z + 1500, alt: 500 }], { speed: 62 });
        // circles the island until the fuel is gone (research: the hour of the landing is uncertain)
        if (b.t < tC - 300) b.orbit({ center: [s.x + 2500, s.z - 2000], radius: 3500, alt: 400, until: tC - 110, dir: 'left', speed: 56 });
        b.goto([s.x + 1900, 140, s.z + 250], { alt: 140, heading: 265, speed: 52 });
        const tf = b.t;
        b.crash({ style: 'glide', impact: [s.x, 12, s.z], surface: 'ground', cause: loss.cause, fate: 'crashed', smoke: 0.15, fire: 0, burn: 0, size: 0.25 });
        lost(W, mm, loss, tf, b.last, { siteBasis: 'research position (people.json estimate); Niihau lies outside the terrain rasters: the aircraft comes down on open sea level there' });
        finish(W, mm);
      } };
    }
  });
}
