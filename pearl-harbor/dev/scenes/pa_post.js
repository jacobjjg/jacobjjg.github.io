// Post-pipeline test chart:  ?scene=dev/scenes/pa_post.js&sys=post   (add &bloom=1 on the low tier)
//   row 1  HDR emitters at 0.5, 1, 2, 4, 8, 16, 32, 64 (white, unlit) + small hot points (glitter-sized)
//   row 2  11-step grey ramp, sRGB 0 .. 1 (unlit)
//   row 3  smooth dark gradient (banding / dither check)
//   row 4  colour chart: 18 ColorChecker-like patches (unlit, display-referred values)
// Optional query:  pa=newsreel | letterbox | fade | flash   pav=0..1 (amount)
export default async (app) => {
  const THREE = app.THREE;
  const g = new THREE.Group();
  g.name = 'pa_post_chart';
  const basic = (r, gg, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gg, b), fog: false, toneMapped: true });
  const plane = (w, h, mat, x, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, 0); g.add(m); return m; };
  // background: mid-dark grey card so bloom skirts are visible
  plane(34, 21, basic(0.03, 0.03, 0.035), 0, 0).position.z = -0.05;

  const emit = [0.5, 1, 2, 4, 8, 16, 32, 64];
  emit.forEach((v, i) => plane(1.6, 1.6, basic(v, v, v), -14 + i * 3.6, 7));
  // small hot points: 0.12 m squares at 8, 32, 128, 512 and fire-coloured ones
  [8, 32, 128, 512].forEach((v, i) => plane(0.12, 0.12, basic(v, v, v), -14 + i * 2.2, 4.2));
  [8, 32, 128].forEach((v, i) => plane(0.12, 0.12, basic(v, v * 0.42, v * 0.08), -3 + i * 2.2, 4.2));
  [[4, 8, 30], [30, 6, 4]].forEach((c, i) => plane(0.3, 0.3, basic(c[0], c[1], c[2]), 6 + i * 3, 4.2));

  for (let i = 0; i <= 10; i++) {
    const c = new THREE.Color().setRGB(i / 10, i / 10, i / 10, THREE.SRGBColorSpace);
    plane(2.6, 1.6, new THREE.MeshBasicMaterial({ color: c, fog: false }), -14 + i * 2.8, 1.6);
  }
  // smooth dark gradient 0 .. 0.08 linear (vertex colours)
  const gg = new THREE.PlaneGeometry(30.6, 1.8, 64, 1);
  const col = new Float32Array(gg.attributes.position.count * 3);
  for (let i = 0; i < gg.attributes.position.count; i++) { const u = (gg.attributes.position.getX(i) + 15.3) / 30.6; col.set([u * 0.08, u * 0.085, u * 0.1], i * 3); }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  plane(1, 1, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), 0, -1).geometry = gg;

  const chart = ['#735244', '#c29682', '#627a9d', '#576c43', '#8580b1', '#67bdaa', '#d67e2c', '#505ba6', '#c15a63', '#5e3c6c', '#9dbc40', '#e0a32e', '#383d96', '#469449', '#af363c', '#e7c71f', '#bb5695', '#0885a1'];
  chart.forEach((hex, i) => plane(2.6, 2.0, new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), fog: false }), -11.9 + (i % 9) * 2.98, -4 - Math.floor(i / 9) * 2.4));

  g.position.set(0, 300, 0);
  app.world.add(g);
  app.scene.background = new THREE.Color(0.012, 0.012, 0.014);
  app.env.exposure = 1;
  app.setCamera([0, 300, 40], [0, 300, 0], 30);

  const post = app.getSystem('post');
  const mode = app.params.str('pa'), v = app.params.has('pav') ? app.params.num('pav', 1) : 1;
  if (post && mode) {
    post.override = mode === 'newsreel' ? { look: 'newsreel', lookAmount: v } : mode === 'letterbox' ? { letterbox: v } : mode === 'fade' ? { fade: v } : mode === 'flash' ? { flash: v } : null;
  }
};
