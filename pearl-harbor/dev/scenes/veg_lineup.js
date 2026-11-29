// vegetation fixture: every kind in a row on the Ford Island landing mat - front row full models (where the kind has
// one), back row the card LOD of the same plant - so that silhouettes, colours and the two levels of detail can be
// compared side by side.
//
//   node tools/shot.mjs --scene dev/scenes/veg_lineup.js --sys sky,terrain,vegetation,post --q high --t 07:50 \
//        --eval "return window.__vegLineup.view(app, 0)" --out lineup.png
// view(app, i): 0 = whole row against the light, 1 = whole row front-lit, 2 = from above, 3..14 = close-up of kind i-3,
//               20..23 = three kinds at a time, front-lit (back row = cards, nearer the camera)
export default async (app) => {
  const v = app.getSystem('vegetation');
  if (!v || !v.field) return;
  const { CELL, STRIDE, KINDS } = await import('../../src/systems/vegetation/field.js');
  const hdg = 56.1 * Math.PI / 180, ax = Math.sin(hdg), az = -Math.cos(hdg), nx = -az, nz = ax;   // along the mat, across it
  const c0 = [-136, 267], SP = 30, N = KINDS.length;
  const list = [];
  for (let k = 0; k < N; k++) {
    const u = (k - (N - 1) / 2) * SP;
    for (const row of [0, 1]) {
      const x = c0[0] + ax * u + nx * row * 46, z = c0[1] + az * u + nz * row * 46;
      const KI = KINDS[k], h = (KI.h[0] + KI.h[1]) / 2;
      list.push([x, Math.max(0.5, app.height.at(x, z)), z, h, 0.6 + k, (k * 0.37 + row * 0.21) % 1, k, 1, row === 0 && KI.group >= 0 ? 250 : 0, 2400, 0, 0]);
    }
  }
  v.field.generate = (cx, cz, tier) => {
    if (tier) return new Float32Array(0);
    const mine = list.filter((p) => Math.floor(p[0] / CELL) === cx && Math.floor(p[2] / CELL) === cz);
    const out = new Float32Array(mine.length * STRIDE);
    mine.forEach((p, i) => { out.set(p, i * STRIDE); out[i * STRIDE] -= cx * CELL; out[i * STRIDE + 2] -= cz * CELL; });
    return out;
  };
  v.cells.clear(); v._last.set(1e9, 1e9, 1e9); v._stamp = 0;
  const at = (u, n, y) => [c0[0] + ax * u + nx * n, y, c0[1] + az * u + nz * n];
  window.__vegLineup = {
    list,
    view(a, i = 0) {
      const g = Math.max(0, a.height.at(c0[0], c0[1]));
      if (i === 0) a.setCamera(at(0, -150, g + 14), at(0, 20, g + 9), 62);
      else if (i === 1) a.setCamera(at(0, 190, g + 14), at(0, 20, g + 9), 62);
      else if (i === 2) a.setCamera(at(0, 10, g + 330), at(0, 23, g), 50);
      else if (i >= 20) { const u = ((i - 20) * 3 + 1 - (N - 1) / 2) * SP; a.setCamera(at(u, 46 + 85, g + 9), at(u, 20, g + 8), 36); }   // three kinds, front-lit, cards in front
      else { const k = i - 3, u = (k - (N - 1) / 2) * SP, h = (KINDS[k].h[0] + KINDS[k].h[1]) / 2; a.setCamera(at(u + h * 0.5, -h * 1.5, g + h * 0.55), at(u, 0, g + h * 0.55), 50); }
      return { kinds: KINDS.map((q) => q.id), camera: a.camera.position.toArray().map((q) => +q.toFixed(1)) };
    },
  };
};
