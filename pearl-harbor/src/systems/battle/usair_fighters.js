// The Army fighter sorties of 7 December (part of usair.js): Welch and Taylor from Haleiwa, Sanders's four P-36s
// from Wheeler, the north-shore patrols (Brown, Rogers, Webster, Moore), Dains's three sorties, and the Bellows
// pilots Whiteman and Bishop.  Kills are flown onto the Japanese victims that the wave builders publish
// (plan.wave2.handoff); see usair.js for the helpers.  Renderer-free.
import { T } from '../../core/timeutil.js';

const hand = (C, kind, re) => C.handoff(kind, (h) => re.test(`${h.by || ''} ${h.victim || ''}`));
const victimOf = (C, h) => (h && h.victim ? C.plan.flightById.get(h.victim) : null);

/** Fire at whatever Japanese aircraft is near, else circle the researched point and fire the researched bursts. */
function fightNear(C, b, where, t0, t1, bursts, note, types) {
  const p = C.wp(where), tg = C.targets([p.x, p.z], where.radius || 2500, t0 + 20, t1 - 10, types)[0];
  if (tg && C.attackRun(b, tg, t0 + 25, Math.min(t1 - 8, t0 + 60), { burst: 4, note })) { if (t1 - b.cursor().t > 25) b.pursue(tg, { until: t1, range: 260 }); }
  else C.mockFight(b, where, t0, t1, bursts, note);
}

// ---- Welch -----------------------------------------------------------------------------------------------------------------
function welch(C, F) {
  const { kit, D } = C, Q = D.tunables.fighters.welch, R = F.route.map((w) => C.wp(w));
  const b = kit.flight(C.meta(F, { group: 'us_47ps_welch_taylor', role: 'fighter', unitCode: '47P' }));
  C.parkedStart(b, 'us_p40_welch', 'haleiwa', 0);
  C.takeoff(b, 'haleiwa', Q.tOff, { turn: -120 });
  const co = C.wp(Q.climbOrbit);
  b.orbit({ center: [co.x, co.z], radius: Q.climbOrbit.radius, alt: co.alt, until: T(Q.climbOrbit.until) });
  C.route(b, [C.wp(Q.barbers)]);
  const ewa = C.wp(Q.ewa);
  b.goto([ewa.x - 1500, ewa.alt + 150, ewa.z + 900], { t: T(Q.ewa.t0) });
  fightNear(C, b, Q.ewa, T(Q.ewa.t0), T(Q.ewa.t1), Q.ewa.bursts, 'Welch: first fight over Ewa, two dive bombers claimed (research 08:45)', ['d3a', 'b5n']);
  b.damage({ t: T('08:47:30'), smoke: 0.08, fire: 0, ramp: 4 });
  C.landVia(b, 'wheeler', Q.land1, { inset: 420, side: -60 });
  b.park(T(Q.tOff2));
  b.damage({ t: T(Q.tOff2) - 300, smoke: 0, fire: 0, ramp: 5 });
  // second sortie: the dive bomber on Taylor's tail over Wheeler / Wahiawa, then one off Barbers Point
  C.takeoff(b, 'wheeler', Q.tOff2, { here: true });
  const k1 = hand(C, 'kill', /us_p40_welch/).sort((a, c) => a.t - c.t);
  const v1 = victimOf(C, k1[0]), v2 = victimOf(C, k1[1]);
  if (v1) C.attackRun(b, v1, Math.max(k1[0].window[0], b.cursor().t + 6), k1[0].t, { kill: true, burst: 5, note: 'Welch shoots a dive bomber off Taylor\'s tail; it crashes in Wahiawa (research 09:22)' });
  else { C.route(b, [{ x: R[5].x, z: R[5].z, alt: 480 }]); C.mockFight(b, { ...Q.ewa, lat: 21.501, lon: -158.0255, alt: 450, orbit: 800 }, b.cursor().t, T('09:24:00'), [['09:22:00', '09:22:04']], 'Welch: dive bomber shot down over Wahiawa (research 09:22)'); }
  if (v2) { C.route(b, [C.wp({ lat: 21.42, lon: -158.03, alt: 900 }), C.wp({ lat: 21.335, lon: -158.035, alt: 600 })]); C.attackRun(b, v2, k1[1].window[0], k1[1].t, { kill: true, burst: 5, note: 'Welch: a dive bomber into the sea off Barbers Point (research 09:33)' }); }
  else { C.route(b, [C.wp({ lat: 21.42, lon: -158.03, alt: 900 }), C.wp({ lat: 21.335, lon: -158.035, alt: 600 }), C.wp(Q.barbers2)]); C.mockFight(b, { ...Q.barbers2, orbit: 900 }, b.cursor().t, T('09:36:00'), [['09:33:00', '09:33:04']], 'Welch: dive bomber claimed off Barbers Point (research 09:33)'); }
  C.route(b, [C.wp({ lat: 21.3, lon: -158.07, alt: 500 })]);
  C.landVia(b, 'wheeler', Q.land2, { inset: 420, side: -60 });
  C.done(b, F, { until: '12:00', landedAt: 'wheeler' });
}

// ---- Taylor ----------------------------------------------------------------------------------------------------------------
function taylor(C, F) {
  const { kit, D, plan } = C, Q = D.tunables.fighters.taylor, W = D.tunables.fighters.welch;
  const lead = plan.flightById.get('us_p40_welch');
  const b = kit.flight(C.meta(F, { group: 'us_47ps_welch_taylor', role: 'fighter', unitCode: '47P', leader: lead ? lead.id : null }));
  C.parkedStart(b, 'us_p40_taylor', 'haleiwa', 1);
  C.takeoff(b, 'haleiwa', Q.tOff, { turn: -120 });
  if (lead) b.followLeader(lead, Q.slot, { until: T(W.ewa.t0) + 5, joinSpeed: 125 });
  else C.route(b, [C.wp(W.barbers)]);
  fightNear(C, b, { ...W.ewa, orbit: 900, alt: W.ewa.alt + 60 }, T(W.ewa.t0) + 5, T(W.ewa.t1) + 15, Q.bursts, 'Taylor: two dive bombers claimed over Ewa (research 08:45)', ['d3a', 'b5n']);
  C.landVia(b, 'wheeler', Q.land1, { inset: 380, side: 70, holdR: 350, holdUp: 120 });
  b.park(T(Q.tOff2));
  C.takeoff(b, 'wheeler', Q.tOff2, { here: true });
  // through the strafers: he fires on one, a rear gunner hits him
  const tg = C.targets([b.cursor().x, b.cursor().z], 5000, T(Q.tOff2) + 25, T(Q.tOff2) + 70, ['d3a'])[0];
  if (tg) C.attackRun(b, tg, T(Q.tOff2) + 30, T(Q.tOff2) + 62, { burst: 4, note: 'Taylor takes off through the strafing run at Wheeler (research 09:21)' });
  b.damage({ t: T(Q.hit), smoke: 0.1, fire: 0, ramp: 3 });
  C.route(b, [C.wp({ lat: 21.44, lon: -158.03, alt: 800 })]);
  if (T(Q.ewa2.t) - 200 > b.cursor().t + 20) b.orbit({ center: [C.wp({ lat: 21.425, lon: -158.035 }).x, C.wp({ lat: 21.425, lon: -158.035 }).z], radius: 1900, alt: 950, until: T(Q.ewa2.t) - 200 });   // bt3: no time to circle before the 09:28 attack
  C.route(b, [C.wp(Q.ewa2)]);
  // bt3: his opponent named (data/usair.json tunables, ewa2.target): the last dive bomber over Ewa, inside the research window 09:20-09:35
  const t2 = Q.ewa2.target ? plan.flightById.get(Q.ewa2.target) : null, z2 = T(Q.bursts2[0][1]), note2 = 'Taylor: second sortie, a dive bomber over Ewa (research 09:20-09:35; one probable)';
  if (t2 && t2.isActive(z2) && C.attackRun(b, t2, z2 - 40, z2, { burst: z2 - T(Q.bursts2[0][0]), credited: false, endSpeed: true, back: 420, note: note2 })) { b.phase('cruise'); C.route(b, [C.wp({ lat: 21.36, lon: -158.05, alt: 500 })]); }
  else fightNear(C, b, { ...Q.ewa2, radius: 3000, orbit: 800 }, T(Q.ewa2.t), T(Q.ewa2.t) + 150, Q.bursts2, note2);
  C.landVia(b, 'wheeler', Q.land2, { inset: 380, side: 70, holdR: 350, holdUp: 120 });
  C.done(b, F, { until: '12:00', landedAt: 'wheeler' });
}

// ---- Sanders, Rasmussen, Thacker, Sterling: the fight over Kaneohe Bay ---------------------------------------------------------
function sanders(C, F) {
  const { kit, D, plan, U } = C, Q = D.tunables.fighters.sanders, S = F.script, me = C.fid(F.id), who = me.replace('us_p36_', '');
  const order = ['sanders', 'rasmussen', 'thacker', 'sterling'], k = order.indexOf(who);
  const lead = k ? plan.flightById.get('us_p36_sanders') : null;
  const b = kit.flight(C.meta(F, { group: 'us_46ps_sanders', role: 'fighter', unitCode: '46P', leader: lead ? lead.id : null }));
  C.parkedStart(b, me, 'wheeler', k);
  C.takeoff(b, 'wheeler', T(Q.tOff) + k * Q.gapS, { inset: 500, side: 120 - 40 * k });
  const tDive = T(Q.dive.t);
  if (!lead) {
    const co = C.wp(Q.climbOrbit), hs = hand(C, 'damaged_by', /us_p36_sanders/)[0];
    b.orbit({ center: [co.x, co.z], radius: Q.climbOrbit.radius, alt: co.alt, until: T(Q.climbOrbit.until), speed: 78 });
    C.route(b, [...Q.via.map((w) => C.wp(w)), C.wp(Q.over), ...(hs && victimOf(C, hs) ? [] : [C.wp(Q.dive)])]);
  }
  else b.followLeader(lead, S.slot, { until: tDive, joinSpeed: 112 });
  const home = (t, extra = []) => { C.route(b, [...extra, C.wp({ lat: 21.47, lon: -157.9, alt: 1500 })]); C.landVia(b, 'wheeler', T(Q.tLand) + k * Q.landGapS, { inset: 400, side: 150 - 80 * k, holdR: 250 * k, holdUp: 90 * k }); };
  if (who === 'sanders') {
    const h = hand(C, 'damaged_by', /us_p36_sanders/)[0], v = victimOf(C, h);
    if (v) C.attackRun(b, v, h.window[0], h.t, { burst: 5, credited: true, note: 'Sanders hits the leading Zero over Kaneohe Bay (research 09:18; credited with one)' });
    else C.mockFight(b, { ...Q.dive, alt: 2000, orbit: 900 }, tDive, T('09:22:00'), [['09:19:00', '09:19:05']], 'Sanders leads four P-36s down on the Soryu fighters leaving Kaneohe (research 09:18)');
    if (v) { const o = C.targets([b.cursor().x, b.cursor().z], 6000, b.cursor().t + 5, T('09:22:30'), ['a6m'])[0]; if (o) b.pursue(o, { until: T('09:22:30'), range: 300 }); }
    home();
  } else if (who === 'sterling') {
    // he follows a Zero down with another on his own tail, and is shot down into the bay
    const h = hand(C, 'shoots_down', /Sterling/)[0], z = h ? plan.flightById.get(h.by) : null;
    if (z) {
      const tHit = h.t, prey = C.targets([b.cursor().x, b.cursor().z], 8000, tDive + 5, tHit - 30, ['a6m'])[0];
      if (prey && h.window[0] - tDive > 40) { C.attackRun(b, prey, tDive + 20, h.window[0] - 6, { burst: 4, credited: true, note: 'Sterling fires on a Zero and follows it down (credited with one)' }); }
      b.pursue(C.ahead(z, 1.6), { until: tHit + 2.5, range: 5, mode: 'pure' });
      C.crashAt(b, { t: tHit + 2, style: 'dive', impact: 'ballistic', fire: 1, smoke: 0.9, cause: 'shot down by a Soryu fighter over Kaneohe Bay; 2nd Lt Gordon Sterling killed', burn: 0 });
      U.meetings.push({ by: b.f.id, t0: h.window[0], t1: tHit, pos: null, note: `shot down by ${z.id} (plan.wave2.handoff)` });
    } else {
      const d = C.wp(F.route[F.route.length - 1]);
      b.orbit({ center: [d.x - 900, d.z - 700], radius: 800, alt: 1300, until: T('09:20:30') });
      b.gunFire(T('09:20:20'), T('09:20:24'), {});
      C.crashAt(b, { t: T('09:20:45'), style: 'dive', impact: [d.x, d.z], fire: 1, smoke: 0.9, cause: 'shot down by a Soryu fighter over Kaneohe Bay; 2nd Lt Gordon Sterling killed', burn: 0 });
    }
    C.done(b, F, {});
    return;
  } else if (who === 'rasmussen') {
    // the Zero that crosses his nose (the plan's one Soryu fighter lost in the fight), then two Zeros shoot him up
    const hk = hand(C, 'kill', /Sanders flight|us_p36\b/)[0], v = victimOf(C, hk);
    if (v) C.attackRun(b, v, hk.window[0], hk.t, { kill: true, burst: 4, note: 'Rasmussen: a Zero crossing his nose is hit and goes down (research about 09:20; credited with one)' });
    else C.mockFight(b, { ...Q.dive, alt: 1800, orbit: 800 }, tDive, T('09:23:30'), [['09:20:00', '09:20:04']], 'Rasmussen: fight over Kaneohe Bay (research 09:20)');
    const hd = hand(C, 'damages', /Rasmussen/)[0], z = hd ? plan.flightById.get(hd.by) : null;
    if (z && hd.window[1] > b.cursor().t + 4) { b.pursue(C.ahead(z, 1.8), { until: hd.window[1] - 8, range: 5, mode: 'pure' }); b.damage({ t: hd.t + 1, smoke: 0.3, fire: 0, ramp: 2 }); }
    else b.damage({ t: T('09:24:10'), smoke: 0.3, fire: 0, ramp: 2 });
    home(0, [C.wp({ lat: 21.5, lon: -157.86, alt: 2100 })]);     // into the cloud over the Koolau crest
  } else {
    // Thacker: guns jam, aircraft hit, breaks off
    const o = C.targets([b.cursor().x, b.cursor().z], 8000, tDive + 5, tDive + 60, ['a6m'])[0];
    if (o) b.pursue(o, { until: tDive + 55, range: 260 });
    else b.orbit({ center: [C.wp(Q.dive).x + 900, C.wp(Q.dive).z], radius: 900, alt: 1900, until: tDive + 60 });
    b.damage({ t: T('09:19:20'), smoke: 0.2, fire: 0, ramp: 2 });
    home();
  }
  C.done(b, F, { until: '12:00', landedAt: 'wheeler' });
}

// ---- Brown, Rogers, Webster (Haleiwa) and Moore (Wheeler): the north shore ---------------------------------------------------
function north(C, F) {
  const { kit, D, plan } = C, Q = D.tunables.fighters.north, S = F.script, me = C.fid(F.id);
  const lead = S.follow ? plan.flightById.get(C.fid(S.follow)) : null;
  const b = kit.flight(C.meta(F, { group: S.from === 'haleiwa' ? 'us_47ps_haleiwa' : 'us_46ps_moore', role: 'fighter', unitCode: S.from === 'haleiwa' ? '47P' : '46P', leader: lead ? lead.id : null }));
  C.parkedStart(b, me, S.from, 2);
  C.takeoff(b, S.from, S.tOff, S.from === 'wheeler' ? { inset: 500, side: -150 } : { turn: 30 });
  const kahuku = C.wp(Q.kahuku), kaena = C.wp(Q.kaena);
  const hk = hand(C, 'kill', /us_p36_brown/)[0], v = victimOf(C, hk);
  // bt3: a named opponent (data/usair.json script.target): attack run over the last 40 s before the burst ends
  const named = S.target && S.fire ? plan.flightById.get(S.target) : null, tNamed = named ? T(S.fire[1]) - 40 : null;
  if (lead) b.followLeader(lead, S.slot, { until: Math.min(hk && v ? hk.window[0] - 20 : T(Q.tKaena) - 240, named ? tNamed - (S.leave || 130) : Infinity), joinSpeed: 112 });
  else {
    // patrol over Kahuku Point until the researched time, then west along the north shore
    if (S.from === 'wheeler') C.route(b, [C.wp({ lat: 21.6, lon: -158.03, alt: 1100 }), { x: kahuku.x - 2500, z: kahuku.z + 1500, alt: kahuku.alt }]);
    b.orbit({ center: [kahuku.x, kahuku.z - (S.from === 'wheeler' ? 1500 : 0)], radius: S.from === 'wheeler' ? 3200 : 2500, alt: kahuku.alt + (S.from === 'wheeler' ? 200 : 0), until: T(S.from === 'wheeler' ? Q.tKahukuMoore : Q.tKahuku) });
    if (!named) C.route(b, [{ x: kaena.x + (S.from === 'wheeler' ? 9000 : 12000), z: kaena.z - 5000, alt: 700 }]);
  }
  if (me === 'us_p36_brown') {
    if (v) C.attackRun(b, v, hk.window[0], hk.t, { kill: true, burst: 5, note: 'Brown shoots down an aircraft off Kaena Point (research 09:45; credited with one)' });
    else C.mockFight(b, { ...Q.kaena, orbit: 1000 }, b.cursor().t, T(Q.tKaena) + 90, [['09:45:00', '09:45:05']], 'Brown: an aircraft shot down off Kaena Point (research 09:45)');
  } else {
    const t0 = b.cursor().t, tF = T(S.fire[0]), o = named ? null : tF - t0 > 30 ? C.targets([kaena.x, kaena.z], 16000, Math.max(t0 + 10, tF - 40), tF + 5, null)[0] : null;
    if (named && named.isActive(T(S.fire[1])) && C.attackRun(b, named, tNamed, T(S.fire[1]), { burst: T(S.fire[1]) - tF, credited: false, endSpeed: true, back: 420, note: `${F.crew}: one damaged claimed (${S.target})` })) { /* flown: bt3 */ }
    else if (o && C.attackRun(b, o, Math.max(t0 + 8, tF - 35), T(S.fire[1]), { burst: 4, credited: false, note: `${F.crew}: one damaged claimed` })) { /* flown */ }
    else C.mockFight(b, { ...Q.kaena, lat: Q.kaena.lat + 0.02, orbit: 1200 }, t0, T(S.fire[1]) + 60, [S.fire], `${F.crew}: fires on a retiring aircraft off the north shore`);
    C.damages(b, S);
  }
  C.route(b, [{ x: kaena.x + 9000, z: kaena.z - 3500, alt: 600 }, C.wp({ lat: 21.585, lon: -158.16, alt: 350 })]);
  const tLand = S.tLand;
  if (S.landRw === 'wheeler') { C.route(b, [C.wp({ lat: 21.56, lon: -158.07, alt: 800 })]); C.landVia(b, 'wheeler', tLand, { inset: 400, side: -160 }); }
  else C.landVia(b, 'haleiwa', tLand, { holdR: me === 'us_p36_brown' ? 0 : me === 'us_p36_rogers' ? 250 : 500, holdUp: me === 'us_p36_brown' ? 0 : me === 'us_p36_rogers' ? 60 : 120, inset: 40, rollout: 330, turnOff: me === 'us_p36_brown' ? 30 : me === 'us_p36_rogers' ? -30 : 45 });
  C.done(b, F, { until: '12:00', landedAt: S.landRw });
}

// ---- Dains: two sorties in a P-40, a third in a P-36; shot down by American fire near Schofield -------------------------------
function dains(C, F) {
  const { kit, D } = C, Q = D.tunables.fighters.dains;
  const b = kit.flight(C.meta(F, { group: 'us_47ps_dains', role: 'fighter', unitCode: '47P' }));
  C.parkedStart(b, 'us_p40_dains', 'haleiwa', 2);
  C.takeoff(b, 'haleiwa', Q.tOff1, { turn: 40 });
  const hk = hand(C, 'kill', /dains/i)[0], v = victimOf(C, hk), ka = C.wp(Q.kaaawa);
  // round Kahuku Point and down the windward coast (the Koolau range stands between Haleiwa and Kaaawa)
  const kh = C.wp({ lat: 21.725, lon: -157.965, alt: 700 });
  C.route(b, [C.wp({ lat: 21.66, lon: -158.06, alt: 500 })]);
  b.orbit({ center: [kh.x, kh.z - 1500], radius: 2200, alt: kh.alt, until: (hk && v ? hk.window[0] : T(Q.kaaawa.t)) - 330 });
  C.route(b, [C.wp({ lat: 21.66, lon: -157.9, alt: 900 })]);
  if (v) C.attackRun(b, v, hk.window[0], hk.t, { kill: true, credited: false, burst: 5, minAlt: 980, note: 'Dains: a dive bomber shot down over Kaaawa (attribution unofficial; research 09:30)' });
  else { C.route(b, [{ ...ka, alt: 900 }]); C.mockFight(b, { ...Q.kaaawa, alt: 800, orbit: 800 }, b.cursor().t, T('09:33:00'), [['09:30:00', '09:30:05']], 'Dains: dive bomber down at Kaaawa (research 09:30, unofficial)'); }
  C.route(b, [C.wp({ lat: 21.64, lon: -157.89, alt: 500 }), C.wp({ lat: 21.725, lon: -157.965, alt: 600 }), C.wp({ lat: 21.66, lon: -158.08, alt: 450 })]);
  C.landVia(b, 'haleiwa', Q.land1, { inset: 40, rollout: 330 });
  b.park(T(Q.tOff2));
  C.takeoff(b, 'haleiwa', Q.tOff2, { here: true, turn: 40 });
  C.route(b, Q.loop2.map((w) => C.wp(w)));
  C.landVia(b, 'haleiwa', Q.land2, { inset: 40, rollout: 330, turnOff: -35 });
  C.done(b, F, { until: '12:00', landedAt: 'haleiwa' });
  // third sortie, in a P-36
  const d = C.wp(Q.down), b3 = kit.flight(C.meta(F, { id: 'us_p36_dains', type: 'p36', group: 'us_47ps_dains', role: 'fighter', unitCode: '47P', tail: 77, name: 'P-36A - 2nd Lt John L. Dains (third sortie)' }));
  C.parkedStart(b3, 'us_p36_dains', 'haleiwa', 3);
  C.takeoff(b3, 'haleiwa', Q.tOff3, { turn: 40 });
  C.route(b3, [C.wp({ lat: 21.66, lon: -158.02, alt: 900 }), C.wp({ lat: 21.58, lon: -158.0, alt: 1000 }), { x: d.x - 300, z: d.z - 1400, alt: kit.ground(d.x, d.z) + 230, t: T(Q.down.t) - 14 }]);
  b3.damage({ t: T(Q.down.t) - 6, smoke: 0.6, fire: 0.3, ramp: 2 });
  C.crashAt(b3, { t: T(Q.down.t) - 4, style: 'dive', impact: [d.x, d.z], fire: 0.8, cause: 'shot down by American anti-aircraft fire from Schofield Barracks while returning to Wheeler; 2nd Lt John Dains killed', burn: 900 });
  C.done(b3, F, {});
}

// ---- Bellows: Whiteman (shot down on take-off) and Bishop (shot down off the beach) ---------------------------------------------
function bellows(C, F) {
  const { kit, D, plan, U } = C, S = F.script, Q = D.tunables.fighters.bellows[S.who], me = C.fid(F.id);
  const b = kit.flight(C.meta(F, { group: 'us_44ps_bellows', role: 'fighter', unitCode: '44P' }));
  C.parkedStart(b, me, 'bellows', S.who === 'bishop' ? 1 : 0);
  const r = C.rw('bellows'), hw = -(kit.wind.x * r.hx + kit.wind.z * r.hz), rr = kit.perf.runwayRun('p40', null, hw), tRun = (2 * rr.run) / rr.groundSpeed;
  if (S.who === 'whiteman') {
    const h = hand(C, 'strafes_takeoff', /Whiteman/)[0], st = r.at(25, 0);
    // lift off where and when the Zero's burst arrives (the strafer's line is fixed); without the wave: the researched time
    let tOff = T(Q.tOff);
    if (h) { const s = Math.max(0, (h.pos[0] - st[0]) * r.hx + (h.pos[2] - st[1]) * r.hz); tOff = h.t - tRun - Math.max(0, (s - rr.run) / (rr.groundSpeed * 1.05)) + 0.5; }
    C.takeoff(b, 'bellows', tOff, { duration: 9 });
    const c = C.wp(Q.crash), tHit = h ? Math.max(h.t + 0.8, b.cursor().t - 6) : b.cursor().t - 5;
    C.crashAt(b, { t: tHit, style: 'glide', impact: [c.x, c.z], fire: 1, smoke: 0.9, cause: 'hit by two Zeros as the wheels left the ground; 2nd Lt George Whiteman killed', burn: 1500 });
    if (h) U.meetings.push({ by: b.f.id, t0: h.window[0], t1: h.window[1], pos: h.pos, note: `strafed on take-off by ${h.by} (plan.wave2.handoff; research 09:05-09:06)` });
  } else {
    const h = hand(C, 'shoots_down', /Bishop/)[0], z = h ? plan.flightById.get(h.by) : null;
    if (z) {
      C.takeoff(b, 'bellows', h.t - 52 - tRun, { duration: 8, turn: 60 });
      const t0 = b.cursor().t;
      if (h.t - t0 > 6) b.pursue(C.ahead(z, 1.5), { until: h.t + 1.5, range: 5, mode: 'pure', minAGL: 12 });
      b.low(t0 - 30, h.t + 30, 6);
      C.crashAt(b, { t: h.t + 1, style: 'glide', impact: 'ballistic', fire: 0.5, smoke: 0.8, cause: 'shot down into the sea off Bellows by Hiryu fighters; 2nd Lt Samuel Bishop, wounded, swam ashore', burn: 0 });
      U.meetings.push({ by: b.f.id, t0: h.window[0], t1: h.t, pos: h.pos, note: `shot down by ${h.by} (plan.wave2.handoff; research 09:07-09:08)` });
    } else {
      const d = C.wp(Q.down);
      C.takeoff(b, 'bellows', Q.tOff, { duration: 10 });
      C.route(b, [{ x: d.x - r.hx * 500, z: d.z - r.hz * 500, alt: 60 }]);
      C.crashAt(b, { t: Math.max(b.cursor().t + 1, T(Q.down.t) - 8), style: 'glide', impact: [d.x, d.z], fire: 0.5, smoke: 0.8, cause: 'shot down into the sea off Bellows; 2nd Lt Samuel Bishop, wounded, swam ashore', burn: 0 });
    }
  }
  C.done(b, F, {});
}

export const FIGHTERS = { welch, taylor, sanders, north, dains, bellows };
