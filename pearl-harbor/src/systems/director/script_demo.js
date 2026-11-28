// DEMO REEL for the director: 87 s that exercise every camera rig, every time mode (time-lapse,
// real time, slow motion, freeze), every transition and every piece of HUD state.
//
// It is the fallback when ./script.js (the real film) does not exist, and the reference example
// for the authoring format documented in README.md.  Force it with ?script=demo.
//
// The reel runs on whatever exists.  `cast` picks real entities when the ships / battle systems
// are loaded; otherwise `setup()` registers three stand-in entities (pure math, no meshes):
//   demo_plane       an aircraft on a TimedPath: north shore -> Ewa -> Hickam -> torpedo run on Battleship Row
//   demo_ship        a destroyer-sized ship steaming down the main channel
//   demo_battleship  a moored battleship on Battleship Row
// dev/scenes/dir_demo.js gives them bodies (and a sea, terrain and sky when those systems are absent).
//
// RECONSTRUCTION NOTE: the demo entities are stand-ins for testing camera work.  Their tracks are
// plausible (speeds, heights, the general line of the Akagi torpedo group's approach over Hickam)
// but they are NOT historical records - the real film takes every position from app.plan / the ships system.
import * as THREE from 'three';
import { TimedPath, quatFromForward, bankFromAccel } from '../../core/math.js';
import { T } from '../../core/timeutil.js';
import { vecToHeading, attitudeQuat } from '../../core/geo.js';

// ---- demo entity constants (all in one place) ------------------------------------------------------
export const DEMO = {
  plane: {
    release: '07:57:00',        // the instant the plane is at the `release` waypoint
    // [x east, y up, z south] world metres, and the speed (m/s) flown TOWARD that waypoint
    track: [
      [-3000, 3000, -60000, 68],     // north of Oahu
      [-4150, 2900, -38200, 68],     // north shore, off Haleiwa
      [-8300, 2600, -12730, 68],     // central plain
      [-9330, 1500, 3875, 68],       // Ewa
      [-3500, 500, 7400, 68],        // off the harbor entrance
      [1500, 220, 6200, 68],         // south of Hickam Field, turning north
      [2900, 110, 4000, 70],         // over Hickam Field
      [2550, 45, 2400, 76],          // Navy Yard, letting down
      [1750, 22, 1380, 82],          // Southeast Loch: the run-in, 160 kt at 20 m, heading 313
      [1350, 18, 1000, 82],          // release point, 900 m from the Row   <- DEMO.plane.release
      [830, 60, 330, 82],            // pulling up across Battleship Row
      [0, 160, -600, 78],            // over Ford Island, climbing away
      [-3000, 500, -4500, 75],
      [-15000, 1500, -21000, 75],
    ],
    releaseIndex: 9,
    radius: 8,                  // m (B5N2: span 15.5 m, length 10.3 m)
  },
  ship: {
    start: '07:55:30', speed: 5.7,   // m/s (11 kt)
    // [x, z] from off Battleship Row, round the south-east end of Ford Island and down the entrance channel (checked against the baked harbor raster)
    track: [[1350, 420], [1000, 800], [500, 850], [150, 1050], [-300, 1250], [-750, 1450], [-1050, 1750], [-1050, 2100], [-950, 2500], [-1150, 2900], [-1100, 3400], [-1050, 3800]],
    length: 104, beam: 10.4, freeboard: 3.2,      // m (a 1,500-ton destroyer)
  },
  battleship: { pos: [900, 280], heading: 225, length: 185, beam: 29.6, freeboard: 6.5 },   // on Battleship Row, bow to the south-west
};

function makePlane() {
  const D = DEMO.plane, pts = D.track.map((w) => new THREE.Vector3(w[0], w[1], w[2]));
  const times = new Array(pts.length);
  times[D.releaseIndex] = T(D.release);
  for (let i = D.releaseIndex - 1; i >= 0; i--) times[i] = times[i + 1] - pts[i].distanceTo(pts[i + 1]) / D.track[i + 1][3];
  for (let i = D.releaseIndex + 1; i < pts.length; i++) times[i] = times[i - 1] + pts[i].distanceTo(pts[i - 1]) / D.track[i][3];
  const path = new TimedPath(pts.map((p, i) => ({ t: times[i], p })), { extrapolate: true });
  const v = new THREE.Vector3(), a = new THREE.Vector3();
  return {
    id: 'demo_plane', kind: 'aircraft', side: 'jp', name: 'B5N2 torpedo bomber (demo stand-in)', type: 'b5n', radius: D.radius, t0: times[0], t1: times[times.length - 1],
    info: { basis: 'interpolated', note: 'director demo entity - not a historical track' }, path,
    getPosition: (t, out = new THREE.Vector3()) => path.position(t, out),
    getVelocity: (t, out = new THREE.Vector3()) => path.velocity(t, out),
    getQuaternion: (t, out = new THREE.Quaternion()) => { path.velocity(t, v); path.acceleration(t, a, 0.6); return quatFromForward(v, bankFromAccel(v, a, 1.0), out); },
    isActive: (t) => t >= times[0] && t <= times[times.length - 1],
  };
}

function makeShip(id, name, D, moving) {
  const anchors = { bow: [0, D.freeboard + 1.5, -D.length / 2], stern: [0, D.freeboard, D.length / 2], bridge: [0, D.freeboard + D.beam * 0.75, -D.length * 0.2],
    funnels: [[0, D.freeboard + D.beam * 0.9, -D.length * 0.04]], turrets: [[0, D.freeboard + 1.5, -D.length * 0.32], [0, D.freeboard + 1.5, D.length * 0.3]] };
  let path = null, t0 = 0, t1 = 0;
  const fixed = new THREE.Vector3();
  if (moving) {
    const pts = D.track.map((w) => new THREE.Vector3(w[0], 0, w[1]));
    let t = T(D.start); t0 = t;
    // gets under way from rest and stops at the end (pinned zero velocity at both ends)
    path = new TimedPath(pts.map((p, i) => { if (i) t += (p.distanceTo(pts[i - 1]) / D.speed) * (i === 1 || i === pts.length - 1 ? 1.5 : 1); return i === 0 || i === pts.length - 1 ? { t, p, v: new THREE.Vector3() } : { t, p }; }));
    t1 = t;
  } else fixed.set(D.pos[0], 0, D.pos[1]);
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3();
  const heading = (t) => { if (!moving) return D.heading; path.velocity(Math.min(t1 - 1, Math.max(t0 + 1, t)), v); return vecToHeading(v.x, v.z); };
  const e = {
    id, kind: 'ship', side: 'us', name, type: moving ? 'DD' : 'BB', class: 'demo', radius: D.length / 2, length: D.length, beam: D.beam, freeboard: D.freeboard, anchors,
    info: { basis: 'interpolated', note: 'director demo entity - not a historical ship' },
    getPosition: (t, out = new THREE.Vector3()) => (moving ? path.position(t, out) : out.copy(fixed)),
    getVelocity: (t, out = new THREE.Vector3()) => (moving ? path.velocity(t, out) : out.set(0, 0, 0)),
    getQuaternion: (t, out = new THREE.Quaternion()) => attitudeQuat(heading(t), 0, 0, out),
    isActive: () => true,
    state: (t) => { const sp = moving ? path.velocity(t, v).length() : 0; return { heading: heading(t), speed: sp, list: 0, trim: 0, sink: 0, capsized: 0, afloat: true, underway: sp > 0.2 }; },
    localToWorld: (t, l, out = new THREE.Vector3()) => out.set(l[0], l[1], l[2]).applyQuaternion(e.getQuaternion(t, q)).add(e.getPosition(t, p)),
  };
  return e;
}

/** Register the stand-in entities for every demo role that no real entity fills.  Idempotent. */
export function registerDemoEntities(app, cast = script.cast) {
  const reg = app.registry, has = (role) => (cast[role] || []).some((id) => !id.startsWith('demo_') && reg.has(id));
  const added = [];
  const add = (role, make) => { const e = make(); if (!has(role) && !reg.has(e.id)) { reg.add(e); added.push(e.id); } };
  add('plane', makePlane);
  add('ship', () => makeShip('demo_ship', 'Destroyer under way (demo stand-in)', DEMO.ship, true));
  add('battleship', () => makeShip('demo_battleship', 'Battleship on the Row (demo stand-in)', DEMO.battleship, false));
  return added;
}

// ---- the script --------------------------------------------------------------------------------------
const script = {
  meta: { title: 'Director demo reel', version: 1 },

  // roles -> the first entity id that exists
  cast: {
    plane: ['w1_akagi_torp_03', 'demo_plane'],
    ship: ['helm', 'demo_ship'],
    battleship: ['west_virginia', 'demo_battleship'],
  },

  setup(app) { registerDemoEntities(app, script.cast); },

  defaults: { letterbox: 0.6, shake: 1, clock: true },

  chapters: [
    { id: 'approach', title: 'The Approach', kicker: 'DEMO · PART ONE', sub: 'Aircraft rigs: chase, mount, flyby' },
    { id: 'harbor', title: 'Battleship Row', kicker: 'DEMO · PART TWO', sub: 'Ship and shore rigs: crane, orbit, dolly, tripod' },
  ],

  shots: [
    // 1 - TOPDOWN + TIME-LAPSE + FADE IN + TITLE CARD -------------------------------------------------
    {
      id: 'open_oahu', chapter: 'approach', dur: 7,
      sim: ['07:40:00', '07:52:00'],                                   // 12 minutes in 7 s: time-lapse x103
      rig: { type: 'topdown', target: { lat: 21.47, lon: -157.99 }, span: [[0, 98000], [1, 64000]], northUp: true, fov: 30 },
      transitionIn: { fade: 2 },
      title: { kicker: '7 DECEMBER 1941', text: 'PEARL HARBOR', sub: 'Director demo reel · rigs, time control, transitions', at: 0.6, dur: 5.4 },
      narration: [{ id: 'demo_01', at: 1.5, text: 'Oahu, Sunday the seventh of December, 1941.' }],
      labels: ['@plane'], music: 'demo_drone', letterbox: 1,
      notes: 'north-up vertical; the plane crosses the island during the lapse',
    },
    // 2 - STRATEGIC MAP SHOT (handled by the map system; no rig needed) ------------------------------------
    {
      id: 'map_pacific', chapter: 'approach', dur: 4,
      sim: { at: '07:52:00' },
      map: { view: 'north_pacific', show: ['kido_butai_track'], from: '1941-11-26 06:00', to: '1941-12-07 06:00' },
      caption: { place: 'North Pacific', time: null }, tokyoClock: true, clock: false, letterbox: 1,
      narration: [{ id: 'demo_02', at: 0.3, text: 'Six carriers have crossed the North Pacific unseen.' }],
    },
    // 3 - CHASE, real time -------------------------------------------------------------------------------
    {
      id: 'kate_chase', chapter: 'approach', dur: 8,
      sim: { from: '07:56:06' },                                       // real time
      rig: { type: 'chase', entity: '@plane', back: 27, up: [[0, 6], [1, 3.5]], side: [[0, 7], [1, -5]], lookAhead: 40, lag: 0.7, bank: 0.35, fov: 44 },
      caption: { place: 'Over Hickam Field', time: 'auto' },
      narration: [{ id: 'demo_03', at: 1.0, text: 'Chase rig: the camera follows a torpedo bomber, lagging a little in the turns.' }],
      labels: ['@plane'],
    },
    // 4 - MOUNT (cockpit), continues in real time ------------------------------------------------------------
    {
      id: 'kate_cockpit', chapter: 'approach', dur: 6,
      sim: 'continue',
      rig: { type: 'mount', entity: '@plane', pos: [0, 1.12, -2.5], look: [0, 0, -1], yaw: [[0, -28], [0.6, 6], [1, 14]], pitch: [[0, 3], [1, -4]], fov: 58, handheld: 0.5 },
      narration: [{ id: 'demo_04', at: 0.5, text: 'Mount rig: rigid in the cockpit, panning across the harbor.' }],
    },
    // 5 - FLYBY + SLOW MOTION ------------------------------------------------------------------------------
    {
      id: 'kate_flyby', chapter: 'approach', dur: 6,
      sim: ['07:56:54.5', '07:56:57.5'],                               // 3 s of action in 6 s: slow motion x0.5
      rig: { type: 'flyby', target: '@plane', place: { side: -42, ahead: 12, ground: 2.2, at: 0.5 }, fill: [[0, 0.3], [1, 0.42]] },
      caption: { place: 'Southeast Loch', time: 'auto:s' },
      narration: [{ id: 'demo_05', at: 0.6, text: 'Flyby, in slow motion, from the water of Southeast Loch.' }],
    },

    // 6 - CRANE + CHAPTER TITLE + FADE THROUGH BLACK ----------------------------------------------------------
    {
      id: 'row_crane', chapter: 'harbor', dur: 8,
      sim: { from: '07:56:20' },
      rig: { type: 'crane', base: { entity: '@battleship', offset: [-70, 0, 30] }, relative: true, arm: 46, pivot: 2, swing: [[0, 230], [1, 262]], boom: [[0, -1], [1, 52, 'inOutSine']],
        lookAt: { entity: '@battleship', offset: [0, 14, -20] }, fov: 40 },
      transitionIn: { fade: 1.6 },
      title: 'chapter',
      caption: { place: 'Battleship Row', time: 'auto', at: 1.2 },
      narration: [{ id: 'demo_06', at: 2.0, text: 'Seven battleships lie along the southeast shore of Ford Island.' }],
      labels: ['@battleship'],
    },
    // 7 - ORBIT (azimuth by rate) + AUTOMATIC LABELS -------------------------------------------------------------
    {
      id: 'ship_orbit', chapter: 'harbor', dur: 8,
      sim: 'continue',
      rig: { type: 'orbit', target: { entity: '@ship', offset: [0, 6, 0] }, relative: true, az: { start: -55, rate: -8 }, el: [[0, 4], [1, 11]], dist: [[0, 300], [1, 210]], fov: 30 },
      caption: { place: 'Main channel', time: 'auto' },
      narration: [{ id: 'demo_07', at: 0.8, text: 'Orbit rig, with automatic labels.' }],
      labels: { auto: 3 },
    },
    // 8 - DOLLY in the ship's frame + composition offset -------------------------------------------------------------
    {
      id: 'ship_dolly', chapter: 'harbor', dur: 7,
      sim: 'continue',
      rig: { type: 'dolly', frame: '@ship', path: [[-72, 3, -118], [-46, 6, -12], [-64, 19, 88]], lookAt: { entity: '@ship', at: 'bridge' }, compose: [[0, [0.25, 0]], [1, [-0.2, 0.1]]], fov: 38, ease: 'inOutSine' },
      narration: [{ id: 'demo_08', at: 0.8, text: 'A dolly path fixed to the moving ship.' }],
    },
    // 9 - MOUNT on a deck, looking at another entity ---------------------------------------------------------------
    {
      id: 'deck_mount', chapter: 'harbor', dur: 6,
      sim: ['07:56:57', '07:57:03'],
      rig: { type: 'mount', entity: '@ship', pos: [3.5, 11.5, -19], lookAt: '@plane', level: 1, fov: [[0, 22], [1, 48]], handheld: 0.6 },
      caption: { place: 'Bridge wing', time: 'auto:s' },
      narration: [{ id: 'demo_09', at: 0.5, text: 'From the bridge wing, tracking the aircraft overhead.' }],
      labels: ['@plane'],
    },
    // 10 - TRIPOD (operator lag, rate limit) + LENS ZOOM + HANDHELD + NEWSREEL LOOK + EXPLOSION SHAKE --------------------
    {
      id: 'shore_tripod', chapter: 'harbor', dur: 7,
      sim: { from: '07:57:04' },
      rig: { type: 'tripod', pos: { lat: 21.36211, lon: -157.954697, agl: 1.7 }, target: '@plane', lag: 0.5, maxRate: 14, lens: [[0, 135], [1, 50]], handheld: 0.9 },
      look: 'newsreel', letterbox: 0, shake: 1,
      caption: { place: 'Ford Island', time: 'auto:s' },
      narration: [{ id: 'demo_10', at: 0.5, text: 'A long lens on a tripod: the operator lags, then catches up.' }],
    },
    // 11 - FREEZE (bullet time) + ORBIT + HORIZON ROLL ---------------------------------------------------------------
    {
      id: 'freeze_orbit', chapter: 'harbor', dur: 6,
      sim: { at: '07:57:09' },
      rig: { type: 'orbit', target: '@plane', relative: true, az: [[0, 60], [1, 165]], el: [[0, 4], [1, 16]], dist: [[0, 38], [1, 52]], roll: [[0, -7], [1, 5]], fov: 40, ease: 'inOutSine' },
      caption: { place: 'Time stopped', time: 'auto:s' },
      narration: [{ id: 'demo_11', at: 0.8, text: 'Time stopped at 07:57 and nine seconds.' }],
      labels: ['@plane', '@battleship'],
    },
    // 12 - TARGET BLEND between two entities + ZOOM, entered by a TRUE CROSS-DISSOLVE (same sim time on both sides) -------
    {
      id: 'blend_pan', chapter: 'harbor', dur: 7,
      sim: { from: '07:57:09' },
      rig: { type: 'fixed', pos: { lat: 21.359581, lon: -157.944091, agl: 40 }, target: { blend: ['@plane', '@ship'], k: [[0.2, 0], [0.85, 1, 'inOutSine']] }, fov: [[0, 9], [1, 15]] },
      transitionIn: { dissolve: 1.4 },
      narration: [{ id: 'demo_12', at: 1.5, text: 'The aim point slides from the aircraft to the ship.' }],
    },
    // 13 - TILTED TOPDOWN following a ship + TIME-LAPSE, entered by a dissolve across a time jump (dips through black) ------
    {
      id: 'channel_lapse', chapter: 'harbor', dur: 7,
      sim: ['07:52:00', '08:04:00'],
      rig: { type: 'topdown', target: '@ship', height: [[0, 240], [1, 430]], tilt: 52, heading: 215, fov: 35 },
      transitionIn: { dissolve: 1.0 }, transitionOut: { fade: 2 },
      caption: { place: 'Pearl Harbor', time: 'auto' }, mapInset: true,
      narration: [{ id: 'demo_13', at: 1.0, text: 'Twelve minutes in seven seconds.' }],
      labels: ['@ship'], music: null,
    },
  ],
};

export default script;
