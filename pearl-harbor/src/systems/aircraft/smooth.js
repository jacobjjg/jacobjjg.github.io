// Stateless attitude smoothing for aircraft close to the camera (renderer-free; also used by tools/acq-jitter.mjs).
//
// The flight kit joins manoeuvre segments with continuous positions, but the bank angle can step at a join: at film
// rate that is a one-frame snap of up to 14 degrees (strafing fighters rolling in, tools/acq-jitter.mjs lists them).
// The renderer therefore draws near aircraft with a short symmetric average of the plan's attitude:
//     q(t) = normalise( sum w_i * getQuaternion(t + tau_i) ),   seven taps over +-half seconds, triangle weights
// It is a pure function of sim time (no history), adds no lag to steady motion, and turns a snap into a quick roll.
const N = 7, W = [1, 2, 3, 4, 3, 2, 1];
const _t = { x: 0, y: 0, z: 0, w: 1 };

/**
 * @param f     flight (getQuaternion(t, out), t0, t1)
 * @param t     sim time
 * @param half  half width of the window in seconds (0.12 by default; 0 returns the plan's attitude)
 * @param out   THREE.Quaternion (or any { x, y, z, w } with a set() method)
 */
export function smoothQuaternion(f, t, half, out) {
  f.getQuaternion(t, out);
  if (!(half > 0)) return out;
  const cx = out.x, cy = out.y, cz = out.z, cw = out.w;
  let x = cx * W[3], y = cy * W[3], z = cz * W[3], w = cw * W[3];
  const step = half / 3;
  for (let i = 0; i < N; i++) {
    if (i === 3) continue;
    let tt = t + (i - 3) * step;
    if (tt < f.t0) tt = f.t0; else if (tt > f.t1) tt = f.t1;
    f.getQuaternion(tt, out);
    const s = out.x * cx + out.y * cy + out.z * cz + out.w * cw < 0 ? -W[i] : W[i];
    x += out.x * s; y += out.y * s; z += out.z * s; w += out.w * s;
  }
  const l = Math.hypot(x, y, z, w) || 1;
  _t.x = x / l; _t.y = y / l; _t.z = z / l; _t.w = w / l;
  return out.set(_t.x, _t.y, _t.z, _t.w);
}
