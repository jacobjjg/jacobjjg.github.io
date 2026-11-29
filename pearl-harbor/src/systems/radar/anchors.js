// Radar: the registry anchors of the K-30 operations van at Opana and of the two men in it (bt5), as pure functions of a
// site description { st, posts } - shared by the browser system (index.js, from its own site build) and by node tools
// (logic.registerEntities builds the site posts renderer-free on first use, so the film checks frame op_operators on the
// real anchor instead of the opana_radar fallback).  r6: moved here from index.js unchanged in behaviour.
//
//   siteToGlobal(site, [x, y, z], out)      site-local point (m) -> GLOBAL world point (pure: no matrixWorld, no floating origin)
//   operatorPostsAt(site, times, t)         [{ id, name, pos, seat, headingDeg, pose, inside }] - Lockard and Elliott at t
//   vanAnchorEntities(site, times)          [opana_van entity, opana_operators entity]
//   buildOpanaPosts(app, logic, spec)       { st, posts } of the hero station, built without WebGL (site.js geometry builder)
import * as THREE from 'three';
import { buildSiteStatic, LAYOUT } from './site.js';

const DEG = Math.PI / 180;

/** Site-local point (metres) -> GLOBAL world point, from the site's position and layout heading only (pure). */
export function siteToGlobal(site, p, out = new THREE.Vector3()) {
  const h = site.st.layoutHeadingDeg * DEG, c = Math.cos(h), s = Math.sin(h);
  // group.rotation.y = -heading: local (x, z) -> (c x - s z, s x + c z)
  return out.set(site.st.pos.x + c * p[0] - s * p[2], site.st.pos.y + p[1], site.st.pos.z + s * p[0] + c * p[2]);
}

/**
 * Where the two operators are at t, global coordinates:
 * [{ id, name, pos: Vector3, seat?: Vector3, headingDeg, pose: 'sit_scope' | 'sit_plot' | 'phone' | 'stand' | 'away', inside: bool }]
 * times: logic.times ({ firstDetection, shutdown, ... }).
 */
export function operatorPostsAt(site, times, t) {
  const out = [];
  if (!site || !site.posts || !site.posts.scopeSeat) return out;
  const T = times, toGlobal = (p) => siteToGlobal(site, p, new THREE.Vector3());
  const vanH = site.posts.vanHeading + site.st.layoutHeadingDeg;
  const gone = t >= T.shutdown + 180;                               // left on the breakfast truck about 07:45
  // before 07:00 Lockard is on the scope and Elliott plots; after 07:00 Elliott is at the scope under instruction, Lockard beside him
  const elliottOnScope = t >= 7 * 3600 && t < T.firstDetection + 40;
  const elliottPhone = t >= T.firstDetection + 240 && t < T.firstDetection + 480;      // 07:06-07:10
  const lockardPhone = t >= 7 * 3600 + 19 * 60 && t < 7 * 3600 + 22 * 60;              // about 07:20
  const lockardPose = gone ? 'away' : lockardPhone ? 'phone' : elliottOnScope ? 'stand' : 'sit_scope';
  const lockardSeat = elliottOnScope ? site.posts.plotterSeat : site.posts.scopeSeat;
  // r5: standing, his feet go on the van floor (posts.plotterStand), not on the stool top; seat keeps the old point for the
  // opana_operators anchor so the director's framing does not move
  out.push({ id: 'lockard', name: 'Pvt Joseph L. Lockard', pos: toGlobal(lockardPose === 'stand' && site.posts.plotterStand ? site.posts.plotterStand : lockardSeat), seat: toGlobal(lockardSeat), headingDeg: vanH - 90, pose: lockardPose, inside: true });
  out.push({ id: 'elliott', name: 'Pvt George E. Elliott Jr.', pos: toGlobal(elliottOnScope ? site.posts.scopeSeat : site.posts.plotterSeat), headingDeg: elliottOnScope ? vanH - 90 : vanH + 90, pose: gone ? 'away' : elliottPhone ? 'phone' : elliottOnScope ? 'sit_scope' : 'sit_plot', inside: true });
  return out;
}

/**
 * bt5: registry anchors for the K-30 operations van and the two men in it, so the director can frame them by id:
 *   opana_van        (place)  the van's open rear doorway, 1.5 m above its floor; info: { vanHeadingDeg, doorFacingDeg, centre }
 *   opana_operators  (group)  the midpoint of Lockard's and Elliott's heads (operatorPosts(t), +0.75 m over the seats), active
 *                             while they are at the set (to about 07:45)
 * getSite: () => { st, posts } (called on first use, so a node build happens only when a tool asks for the anchors).
 */
export function vanAnchorEntities(getSite, times) {
  let site = null, door = null, centre = null, info = null;
  const ready = () => {
    if (site) return site;
    site = getSite();
    if (!site || !site.posts || !site.posts.vanDoor) { site = null; return null; }
    const P = site.posts, vanH = ((P.vanHeading + site.st.layoutHeadingDeg) % 360 + 360) % 360;
    door = siteToGlobal(site, [P.vanDoor[0], P.vanDoor[1] + 1.5, P.vanDoor[2]], new THREE.Vector3());
    centre = siteToGlobal(site, [LAYOUT.van.x, (P.vanDoor[1] || 0) + 1.5, LAYOUT.van.z], new THREE.Vector3());
    Object.assign(info, { vanHeadingDeg: +vanH.toFixed(1), doorFacingDeg: +((vanH + 180) % 360).toFixed(1), centre: centre.toArray().map((v) => +v.toFixed(2)) });
    return site;
  };
  info = { type: 'radar_van', vanHeadingDeg: null, doorFacingDeg: null, centre: null,
    note: 'K-30 operating van of the SCR-270-B at Opana; open rear door toward the crew tent. Vehicle placement interpolated (radar README, Reconstruction notes 1).' };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), tOff = times.shutdown + 180;
  const van = { id: 'opana_van', kind: 'place', side: 'us', name: 'SCR-270 operations van, Opana', radius: 4,
    getPosition: (_t, out = new THREE.Vector3()) => (ready() ? out.copy(door) : out.set(0, 0, 0)), isActive: () => true, info };
  const men = {
    id: 'opana_operators', kind: 'group', side: 'us', name: 'Pvts Lockard and Elliott', radius: 1.5,
    getPosition(t, out = new THREE.Vector3()) {
      if (!ready()) return out.set(0, 0, 0);
      const posts = operatorPostsAt(site, times, Math.min(t, tOff - 1));
      if (posts.length < 2) return out.copy(door);
      A.copy(posts[0].seat || posts[0].pos); B.copy(posts[1].seat || posts[1].pos);
      return out.copy(A).add(B).multiplyScalar(0.5).setY(Math.max(A.y, B.y) + 0.75);
    },
    isActive: (t) => t < tOff,
    info: { type: 'radar_operators', members: ['lockard', 'elliott'], van: 'opana_van', note: 'seats from operatorPosts(t); before 07:00 Lockard on the scope, Elliott plotting; after 07:00 Elliott on the scope, Lockard beside him' },
  };
  ready.peek = () => site;
  return { van, men, ready };
}

/** The hero station's { st, posts } built renderer-free (the same site.js builder and ground function as index.js). */
export function buildOpanaPosts(app, logic, spec) {
  const st = logic.stations.find((s) => s.detail === 'hero');
  if (!st || !app || !app.height) return null;
  const h = st.layoutHeadingDeg * DEG, ch = Math.cos(h), sh = Math.sin(h);
  const ground = (lx, lz) => app.height.at(st.pos.x + ch * lx - sh * lz, st.pos.z + sh * lx + ch * lz) - st.pos.y;
  const b = buildSiteStatic({ spec, lod: 0, ground, camp: true });
  return { st, posts: b.posts };
}
