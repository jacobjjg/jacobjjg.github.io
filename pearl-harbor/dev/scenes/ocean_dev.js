// Dev fixture for the ocean system (NOT part of the documentary).
//   node tools/shot.mjs --sys ocean --scene dev/scenes/ocean_dev.js --query "oil=1&hull=1&bed=1" ...
// Adds, only when the real systems are absent:
//   * a gradient sky dome that matches the ocean's fallback sky reflection (no sky system loaded)
//   * a plain sea-bed / land mesh built from app.height (no terrain system loaded) so shallow-water
//     transparency and the shoreline can be judged
// Query flags: oil=1 (oil patches off Ford Island), hull=1 (grey test hulls riding heightAt/normalAt),
//   bed=0 (no stand-in terrain), ocdebug=N (ocean debug view), decal=1 (a wake-like strip using GLSL_OCEAN_DISPLACE)
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, FRAG_END_NOFOG, GLSL_LIGHTING } from '../../src/core/atmosphere.js';
import { RECT_ISLAND, RECT_HARBOR } from '../../src/core/geo.js';
import { fbm2 } from '../../src/core/noise.js';

export default async function oceanDev(app) {
  const P = app.params;
  const ocean = app.getSystem('ocean');
  const updaters = [];

  // ---- stand-in light: keyframes from research/environment.json "lighting" (only without the sky system) ----
  if (!app.getSystem('sky') && P.bool('devsky', true)) {
    const K = [   // t, sun elevation, sunlight, zenith, horizon (sRGB hex), sun intensity, sky level
      ['05:35', '#000000', '#0B1026', '#1D2A4A', 0.0, 0.035],
      ['06:03', '#000000', '#24365F', '#D98A55', 0.0, 0.16],
      ['06:27', '#FF8A3C', '#4E78B5', '#FFC08A', 0.5, 0.42],
      ['07:00', '#FFB66E', '#5C8FD0', '#F2D9BC', 1.7, 0.75],
      ['07:55', '#FFDDB0', '#4F8FE0', '#CFE0EE', 2.9, 1.0],
      ['09:00', '#FFEFD6', '#3F86E6', '#C5DCF0', 3.4, 1.08],
      ['10:30', '#FFF6E6', '#3A82E8', '#BFD9F2', 3.6, 1.12],
    ].map(([t, sun, zen, hor, si, sl]) => { const [h, m] = t.split(':').map(Number); return { t: h * 3600 + m * 60, sun: new THREE.Color(sun), zen: new THREE.Color(zen), hor: new THREE.Color(hor), si, sl }; });
    const cs = new THREE.Color(), cz = new THREE.Color(), ch = new THREE.Color();
    app.envProvider = { dev: true };
    updaters.push(() => {
      const t = app.time.sim, env = app.env;
      let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
      const a = K[i], b = K[i + 1], u = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
      cs.copy(a.sun).lerp(b.sun, u); cz.copy(a.zen).lerp(b.zen, u); ch.copy(a.hor).lerp(b.hor, u);
      const si = a.si + (b.si - a.si) * u, sl = a.sl + (b.sl - a.sl) * u;
      const mx = Math.max(cs.r, cs.g, cs.b, 1e-3);
      env.sunColor.copy(cs).multiplyScalar(si / mx);
      const night = 1 - env.dayFactor;
      env.moonColor.setRGB(0.05, 0.062, 0.085).multiplyScalar(night * env.moonIllumination * (env.moonElevation > 0 ? 1 : 0));
      env.skyZenith.copy(cz).multiplyScalar(sl * 1.25);
      env.skyHorizon.copy(ch).multiplyScalar(sl * 1.05);
      env.ambientSky.copy(cz).lerp(ch, 0.35).multiplyScalar(sl * 1.3);
      env.ambientGround.setRGB(0.25, 0.24, 0.2).multiplyScalar(sl * 0.6);
      env.fogColor.copy(ch).multiplyScalar(sl * 0.95);
      env.fogSunColor.copy(ch).lerp(cs, 0.5).multiplyScalar(sl * 1.3 + si * 0.15);
      env.fogDensity = 2.2e-5;
      const f = app._fallback, c = app.camera.position;
      if (f) {
        const useMoon = env.sunElevation < -2;
        f.sun.color.copy(useMoon ? env.moonColor : env.sunColor); f.sun.intensity = 1;
        f.sun.target.position.set(c.x, 0, c.z);
        f.sun.position.copy(f.sun.target.position).addScaledVector(useMoon ? env.moonDir : env.sunDir, 1000);
        f.hemi.color.copy(env.ambientSky); f.hemi.groundColor.copy(env.ambientGround); f.hemi.intensity = 1;
      }
    });
  }

  // ---- sky dome ---------------------------------------------------------------------------------
  if (!app.getSystem('sky') && ocean) {
    const mat = new THREE.ShaderMaterial({
      name: 'ocean_dev_sky', fog: true, depthTest: false, depthWrite: false, side: THREE.BackSide,
      uniforms: app.makeUniforms({}),
      vertexShader: `${VERT_PARS} varying vec3 vDir; void main(){ vDir = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; ${VERT_END} }`,
      fragmentShader: `${FRAG_PARS} ${GLSL_LIGHTING} ${ocean.GLSL_OCEAN_SKY_FALLBACK} varying vec3 vDir;
        void main(){ ${FRAG_BEGIN} vec3 d = normalize(vDir);
          vec3 c = phOcSkyFallback(vec3(d.x, max(d.y, 0.0), d.z), uSunDir, uSunColor * 3.14159265, 1.0);
          gl_FragColor = vec4(c, 1.0); ${FRAG_END_NOFOG} }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), mat);
    dome.frustumCulled = false; dome.renderOrder = -1000;
    app.world.add(dome);
    updaters.push(() => dome.position.copy(app.camera.position));
  }

  // ---- stand-in terrain ---------------------------------------------------------------------------
  if (!app.getSystem('terrain') && P.bool('bed', true)) {
    const loadTex = (name) => new Promise((res) => new THREE.TextureLoader().load(app.asset('assets/geo/' + name), (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, () => res(null)));
    const [islTex, harTex] = app.height.synthetic ? [null, null] : await Promise.all([loadTex('island_color.jpg'), loadTex('harbor_color.jpg')]);
    const build = (rect, nx, nz, skip, tex) => {
      const nv = (nx + 1) * (nz + 1);
      const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
      const idx = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = rect.x0 + (rect.x1 - rect.x0) * i / nx, z = rect.z0 + (rect.z1 - rect.z0) * j / nz;
        const h = app.height.at(x, z), k = (j * (nx + 1) + i) * 3;
        pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
        uv[(j * (nx + 1) + i) * 2] = i / nx; uv[(j * (nx + 1) + i) * 2 + 1] = 1 - j / nz;
        let r = 1, g = 1, b = 1;
        if (!tex) {
          const n = fbm2(x / 300, z / 300, 4), n2 = fbm2(x / 40 + 9, z / 40, 3);
          if (h < 0) {           // sea bed: pale sand with dark reef patches
            const reef = Math.max(0, Math.min(1, (n - 0.45) * 5));
            r = 0.62 - 0.38 * reef + 0.08 * n2; g = 0.58 - 0.33 * reef + 0.08 * n2; b = 0.43 - 0.26 * reef + 0.05 * n2;
          } else if (h < 4) { r = 0.55; g = 0.5; b = 0.38; }
          else { const t = Math.min(1, h / 600); r = 0.16 + 0.1 * n - 0.05 * t; g = 0.24 + 0.1 * n; b = 0.1 + 0.03 * n; }
        }
        col[k] = r; col[k + 1] = g; col[k + 2] = b;
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (skip) {
          const x = rect.x0 + (rect.x1 - rect.x0) * (i + 0.5) / nx, z = rect.z0 + (rect.z1 - rect.z0) * (j + 0.5) / nz;
          if (skip(x, z)) continue;
        }
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: tex || null, roughness: 1, metalness: 0 }));
      m.receiveShadow = true;
      app.world.add(m);
      return m;
    };
    const H = RECT_HARBOR;
    // island at 128 m, harbor rect at 32 m (island cells inside the harbor rect are skipped; rect edges are multiples of 128 m)
    build(RECT_ISLAND, 640, 512, (x, z) => x > H.x0 && x < H.x1 && z > H.z0 && z < H.z1, islTex);
    build(H, 512, 512, null, harTex);
  }

  if (!ocean) return;
  if (P.has('ocdebug')) ocean.params.debugView = P.num('ocdebug', 0);

  // ---- oil --------------------------------------------------------------------------------------
  if (P.bool('oil')) {
    ocean.setOilPatches([
      { x: 420, z: -260, radius: 260, strength: 1 },
      { x: 250, z: 60, radius: 180, strength: 0.9 },
      { x: 60, z: 330, radius: 150, strength: 0.7 },
      { x: -150, z: 520, radius: 120, strength: 0.5 },
    ]);
  }

  // ---- test hulls ---------------------------------------------------------------------------------
  if (P.bool('hull')) {
    const near = [P.num('hx', 0), P.num('hz', 0)];
    const mat = new THREE.MeshStandardMaterial({ color: 0x6f757b, roughness: 0.7, metalness: 0.1 });
    const hulls = [];
    const defs = [[0, -350, 250, 30, 80], [600, -900, 110, 11, 150], [-500, -200, 250, 30, 60], [150, -120, 12, 3.5, 20]];
    for (const [dx, dz, len, beam, hdg] of defs) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(beam, beam * 0.9, len), mat);
      hull.position.y = beam * 0.15;
      const sup = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.5, beam * 0.8, len * 0.25), mat);
      sup.position.y = beam * 0.9;
      g.add(hull, sup);
      app.world.add(g);
      hulls.push({ g, x: near[0] + dx, z: near[1] + dz, len, beam, hdg });
    }
    const n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), qy = new THREE.Quaternion(), qn = new THREE.Quaternion();
    updaters.push(() => {
      for (const h of hulls) {
        const a = h.hdg * Math.PI / 180, fx = Math.sin(a), fz = -Math.cos(a);
        // average height / fit pitch over the hull length
        const hb = ocean.heightAt(h.x + fx * h.len * 0.35, h.z + fz * h.len * 0.35), hs = ocean.heightAt(h.x - fx * h.len * 0.35, h.z - fz * h.len * 0.35), hm = ocean.heightAt(h.x, h.z);
        h.g.position.set(h.x, (hb + hs + hm) / 3, h.z);
        const pitch = Math.atan2(hb - hs, h.len * 0.7);
        h.g.rotation.set(pitch, -a, 0, 'YXZ');
      }
    });
  }

  // ---- decal riding the waves (API check for GLSL_OCEAN_DISPLACE) ------------------------------------
  if (P.bool('decal')) {
    const geo = new THREE.PlaneGeometry(14, 600, 6, 240); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false,
      uniforms: app.makeUniforms({ ...ocean.getOceanUniforms() }),
      vertexShader: `${VERT_PARS} ${ocean.GLSL_OCEAN_DISPLACE} uniform float uTime; varying vec2 vUv;
        void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0);
          vec3 d = phOceanDisplaceRS(wp.xz, uTime); wp.xyz += d; wp.y += 0.06;
          vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition; ${VERT_END} }`,
      fragmentShader: `${FRAG_PARS} ${GLSL_LIGHTING} varying vec2 vUv;
        void main(){ ${FRAG_BEGIN} float a = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * 0.8;
          gl_FragColor = vec4(vec3(0.8) * phIrradiance(vec3(0.0, 1.0, 0.0)), a); ${FRAG_END} }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(P.num('hx', 0) + 60, 0, P.num('hz', 0) - 300);
    m.rotation.y = 0.5; m.frustumCulled = false;
    app.world.add(m);
  }

  if (updaters.length) {
    app.use({ id: 'ocean_dev', order: 33, update() { for (const f of updaters) f(); } });
    app._ordered = app.systems.slice().sort((a, b) => a.order - b.order);
  }
}
