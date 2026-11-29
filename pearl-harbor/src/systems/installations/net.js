// installations/net.js - r6 (g1-05): the anti-torpedo net across the entrance channel and its gate.
//
// A line of steel floats carrying the net from shore to shore through the gate vessel YNg-17 (ships entity 'yng_17'), across
// the channel on the shortest crossing through her position.  The gate section (NET.gateLen m on her far side) is drawn
// swung open toward the harbour while the gate stood open (04:58 - 08:46, research/chronology.md), closed in line otherwise.
// Static geometry built once (when the gate vessel exists); update() only switches the gate's two states by sim time.
// Reconstruction: the exact line of the net is not recovered (research/geography.md, confidence low); it is drawn through
// the gate vessel's researched position, float spacing and size interpolated.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from '../../core/timeutil.js';

export const NET = { open: [T('04:58'), T('08:46')], spacing: 6.5, gateLen: 60, gateSwing: 78, floatR: 0.6, floatL: 1.8, maxHalf: 700, gap: 9 };

/** Shore-to-shore crossing through p on the shortest water span (renderer-free).  -> { dir:[x,z], a, b } (a < 0 < b, metres) */
export function netLine(height, p) {
  let best = null;
  for (let brg = 40; brg <= 140; brg += 4) {
    const r = (brg * Math.PI) / 180, dx = Math.sin(r), dz = -Math.cos(r);
    const run = (s0) => { let s = 0; for (let k = 2; k <= NET.maxHalf; k += 2) { if (!height.isWater(p.x + dx * k * s0, p.z + dz * k * s0)) break; s = k; } return s; };
    const b = run(1), a = run(-1);
    if (a >= NET.maxHalf || b >= NET.maxHalf) continue;
    if (!best || a + b < best.a + best.b) best = { dir: [dx, dz], a, b, brg };
  }
  return best ? { dir: best.dir, a: -best.a, b: best.b, bearing: best.brg } : null;
}

export function buildNet(app) {
  const R = app.registry, gate = R && R.get ? R.get('yng_17') : null;
  if (!gate || !app.height || typeof app.height.isWater !== 'function') return null;
  const P = gate.getPosition(T('06:00'), new THREE.Vector3());
  const L = netLine(app.height, P);
  if (!L) return null;
  const [dx, dz] = L.dir, yaw = Math.atan2(dx, dz);          // float axis along the net line
  const proto = new THREE.CylinderGeometry(NET.floatR, NET.floatR, NET.floatL, 10, 1);
  proto.rotateX(Math.PI / 2);                                 // axis along local z
  const floatsAt = (pts) => {
    const gs = [];
    for (const q of pts) { const g = proto.clone(); g.rotateY(q.yaw); g.translate(q.x - P.x, 0.12, q.z - P.z); gs.push(g); }
    return gs.length ? mergeGeometries(gs) : null;
  };
  const fixed = [], closed = [], open = [];
  // fixed net: from each shore to the gate vessel (leaving NET.gap metres clear of her hull), gate section on the +b side
  for (let s = L.a + 4; s <= -NET.gap; s += NET.spacing) fixed.push({ x: P.x + dx * s, z: P.z + dz * s, yaw });
  for (let s = NET.gap + NET.gateLen + 3; s <= L.b - 4; s += NET.spacing) fixed.push({ x: P.x + dx * s, z: P.z + dz * s, yaw });
  // the gate: hinged at the gate vessel's end; open = swung toward the harbour (north side of the line)
  const sw = (NET.gateSwing * Math.PI) / 180, nx = dz, nz = -dx;                 // nx, nz: the line's normal
  const side = nz < 0 ? 1 : -1;                                                  // toward -z (north, the harbour)
  for (let s = NET.gap; s <= NET.gap + NET.gateLen; s += NET.spacing) {
    closed.push({ x: P.x + dx * s, z: P.z + dz * s, yaw });
    const u = s - NET.gap, ca = Math.cos(sw), sa = Math.sin(sw) * side;
    const ox = dx * ca + nx * sa, oz = dz * ca + nz * sa;
    open.push({ x: P.x + dx * NET.gap + ox * u, z: P.z + dz * NET.gap + oz * u, yaw: Math.atan2(ox, oz) });
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0x2d2e2b, roughness: 0.82, metalness: 0.1 });
  const group = new THREE.Group(); group.name = 'ins:anti_torpedo_net'; group.position.set(P.x, 0, P.z);
  const mk = (g, name) => { if (!g) return null; const m = new THREE.Mesh(g, mat); m.name = name; m.receiveShadow = true; group.add(m); return m; };
  const meshes = { fixed: mk(floatsAt(fixed), 'net:fixed'), closed: mk(floatsAt(closed), 'net:gate_closed'), open: mk(floatsAt(open), 'net:gate_open') };
  proto.dispose();
  return { group, meshes, line: L, floats: fixed.length + closed.length, mat };
}

/** gate state at t (pure): true while the gate stood open */
export const gateOpenAt = (t) => t >= NET.open[0] && t < NET.open[1];
