// Radar system - "visualising the invisible": range rings, the antenna's main lobe, the recorded plots joined by a
// track line, the bearing line to the echo and the echo itself.  Restrained documentary graphics: thin lines of constant
// screen width, no glow.  Three draw calls (lines, marks, lobe), all pure functions of sim time (uniforms only).
//
// Everything is drawn on the sea surface (y = 0) around Opana, in a group anchored at the station so vertex data stays
// near its origin (floating-origin rule).  Depth: the logarithmic depth written by the shaders is biased toward the camera
// by (wave height x distance / camera height), so the lines never fight the ocean surface yet still disappear behind land.
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END_NOFOG } from '../../core/atmosphere.js';
import { SIM_EPOCH } from '../../core/timeutil.js';
import { MILE, DEG } from '../../core/geo.js';

const K_RING = 0, K_NORTH = 1, K_TRACK = 2, K_BEARING = 3, K_CLUTTER = 4, K_SCOUT = 5, K_TICK = 6;
export const P_PLOT = 0, P_SCOUT = 1, P_ECHO = 2, P_STATION = 3;

const DEPTH_PULL = /* glsl */`
  // bias the written log depth toward the camera: enough to clear ocean waves at any grazing angle
  // (rdFootPx: half-size of the primitive in pixels - a screen-aligned sprite or fat line has one depth across its
  //  footprint while the sea under it recedes, so it must also clear the depth range the surface spans under it)
  float rdDist = gl_Position.w;
  float rdPull = ( uPull + rdFootPx * rdDist * uPxAngle ) * rdDist / max( cameraPosition.y, 2.0 );
  rdPull = clamp( max( rdPull, 6.0e-4 * rdDist ), 0.4, 0.45 * rdDist );     // never less than a 16-bit depth step
  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    vFragDepth = 1.0 + max( rdDist - rdPull, 0.02 );
  #endif
`;
const FADES = /* glsl */`
  // automatic fades: nothing right in front of the lens, nothing smeared along the horizon
  float rdNear = smoothstep( 30.0, 320.0, vDist );
  float rdGraze = vDist / max( cameraPosition.y, 25.0 );
`;

export function createOverlay(app, logic) {
  const O = logic.opana.pos;
  const group = new THREE.Group();
  group.name = 'radar-overlay';
  group.position.set(O.x, 0, O.z);
  const antennaY = logic.opana.groundY + logic.spec.antenna.overallHeightM - logic.spec.antenna.arrayHeightM / 2;
  const rel = (v) => [v.x - O.x, 0, v.z - O.z];
  const tS = (t) => t - SIM_EPOCH;

  const shared = {
    uShow: { value: new THREE.Vector4(1, 1, 1, 1) },       // rings, lobe, plots, bearing (0..1 each)
    uOpacity: { value: 1 },
    uPull: { value: 4.5 },
    uPx: { value: 1 },
    uPxAngle: { value: 0.001 },                             // radians per device pixel
    uP0: { value: new THREE.Vector3(0, antennaY, 0) },      // bearing line: antenna ...
    uP1: { value: new THREE.Vector3(0, 0, -1) },            // ... to the echo (group-local)
    uBearing: { value: 0 },                                 // bearing line opacity
    uEcho: { value: new THREE.Vector2(0, 0) },              // echo strength, opacity
  };

  // ---- lines ---------------------------------------------------------------------------------
  const P = [], Oth = [], SD = [], PR = [], IDX = [];
  let nv = 0;
  function seg(a, b, kind, t0, dA, dB, width) {
    P.push(a[0], a[1], a[2], a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[1], b[2]);
    Oth.push(b[0], b[1], b[2], b[0], b[1], b[2], a[0], a[1], a[2], a[0], a[1], a[2]);
    SD.push(-1, 1, 1, 1, -1, -1, 1, -1);
    PR.push(kind, t0, dA, width, kind, t0, dA, width, kind, t0, dB, width, kind, t0, dB, width);
    IDX.push(nv, nv + 1, nv + 2, nv + 2, nv + 1, nv + 3);
    nv += 4;
  }
  const polar = (bDeg, r) => [Math.sin(bDeg * DEG) * r, 0, -Math.cos(bDeg * DEG) * r];
  // range rings
  for (const ring of logic.rings) {
    const n = Math.max(96, Math.round(ring.rangeMi * 2.4));
    for (let k = 0; k < n; k++) seg(polar((k / n) * 360, ring.radiusM), polar(((k + 1) / n) * 360, ring.radiusM), K_RING, -1e9, 0, 0, ring.rangeMi % 50 === 0 ? 1.35 : 1.0);
  }
  // limit of the permanent echoes (where the formation was lost), dotted
  {
    const r = logic.spec.groundClutterMi * MILE, n = 120, c = 2 * Math.PI * r;
    for (let k = 0; k < n; k++) seg(polar((k / n) * 360, r), polar(((k + 1) / n) * 360, r), K_CLUTTER, -1e9, (k / n) * c, ((k + 1) / n) * c, 1.0);
  }
  // true-north reference from the station to the outer ring, with a tick at every ring
  {
    const R = logic.rings[logic.rings.length - 1].radiusM, n = 60;
    for (let k = 0; k < n; k++) seg([0, 0, -(k / n) * R], [0, 0, -((k + 1) / n) * R], K_NORTH, -1e9, (k / n) * R, ((k + 1) / n) * R, 1.0);
    for (const ring of logic.rings) for (const b of [0, 90, 180, 270]) {
      const p = polar(b, ring.radiusM), t = polar(b + 90, 2600);
      if (b !== 0) seg([p[0] - t[0], 0, p[2] - t[2]], [p[0] + t[0], 0, p[2] + t[2]], K_TICK, -1e9, 0, 0, 1.0);
    }
  }
  // the plotted track: straight segments joining consecutive marks, each drawn when the later mark is made
  for (const track of ['wave1', 'scout']) {
    const pl = logic.plots.filter((p) => p.track === track);
    for (let i = 1; i < pl.length; i++) {
      const a = rel(pl[i - 1].pos), b = rel(pl[i].pos), n = 6;
      for (let k = 0; k < n; k++) {
        const u0 = k / n, u1 = (k + 1) / n;
        seg([a[0] + (b[0] - a[0]) * u0, 0, a[2] + (b[2] - a[2]) * u0], [a[0] + (b[0] - a[0]) * u1, 0, a[2] + (b[2] - a[2]) * u1], track === 'wave1' ? K_TRACK : K_SCOUT, tS(pl[i].t), u0, u1, 1.7);
      }
    }
  }
  // the bearing line: parameterised 0..1 between uP0 and uP1
  { const n = 40; for (let k = 0; k < n; k++) seg([k / n, 0, 0], [(k + 1) / n, 0, 0], K_BEARING, -1e9, k / n, (k + 1) / n, 1.5); }

  const lineGeom = new THREE.BufferGeometry();
  lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  lineGeom.setAttribute('aOther', new THREE.Float32BufferAttribute(Oth, 3));
  lineGeom.setAttribute('aSD', new THREE.Float32BufferAttribute(SD, 2));
  lineGeom.setAttribute('aParam', new THREE.Float32BufferAttribute(PR, 4));
  lineGeom.setIndex(IDX);
  lineGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 260000);

  const lineMat = new THREE.ShaderMaterial({
    name: 'radar-lines', transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.DoubleSide,
    uniforms: app.makeUniforms(shared),
    vertexShader: /* glsl */`${VERT_PARS}
      attribute vec3 aOther; attribute vec2 aSD; attribute vec4 aParam;
      uniform vec3 uP0, uP1; uniform float uPull, uPx, uPxAngle; uniform vec2 uResolution;
      varying float vKind, vT0, vU, vEdge, vHalf, vDist;
      void main() {
        vec3 a = position, b = aOther;
        if ( aParam.x > 2.5 && aParam.x < 3.5 ) { a = mix( uP0, uP1, position.x ); b = mix( uP0, uP1, aOther.x ); }
        vec4 va = modelViewMatrix * vec4( a, 1.0 ), vb = modelViewMatrix * vec4( b, 1.0 );
        const float nz = -0.6;                                   // clip the segment at 0.6 m in front of the eye
        bool hide = va.z > nz && vb.z > nz;
        if ( va.z > nz ) va = mix( va, vb, ( nz - va.z ) / ( vb.z - va.z - 1e-6 ) );
        else if ( vb.z > nz ) vb = mix( vb, va, ( nz - vb.z ) / ( va.z - vb.z - 1e-6 ) );
        vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb;
        vec2 dir = ( cb.xy / cb.w - ca.xy / ca.w ) * uResolution;
        float len = length( dir );
        dir = ( len > 1e-5 ? dir / len : vec2( 1.0, 0.0 ) ) * aSD.y;
        float wpx = aParam.w * uPx;
        float halfW = 0.5 * wpx + 1.0;                           // one pixel of feather each side
        vec2 off = vec2( -dir.y, dir.x ) * aSD.x * halfW / uResolution * 2.0;
        gl_Position = ca;
        gl_Position.xy += off * ca.w;
        if ( hide ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        vKind = aParam.x; vT0 = aParam.y; vU = aParam.z; vEdge = aSD.x * halfW; vHalf = 0.5 * wpx; vDist = -va.z;
        vec4 mvPosition = va;
        float rdFootPx = halfW + 1.0;
        ${VERT_END}
        ${DEPTH_PULL}
      }`,
    fragmentShader: /* glsl */`${FRAG_PARS}
      uniform vec4 uShow; uniform float uOpacity, uSimTime, uBearing;
      varying float vKind, vT0, vU, vEdge, vHalf, vDist;
      void main() {
        ${FRAG_BEGIN}
        float aa = 1.0 - smoothstep( vHalf - 0.5, vHalf + 0.5, abs( vEdge ) );
        ${FADES}
        vec3 col = vec3( 0.86, 0.82, 0.68 );                     // chart ink for the reference geometry
        float a = 0.0;
        if ( vKind < 0.5 ) {                                     // range ring
          a = uShow.x * 0.50 * ( 1.0 - smoothstep( 90.0, 420.0, rdGraze ) );
        } else if ( vKind < 1.5 ) {                              // north reference: long dashes
          a = uShow.x * 0.34 * step( fract( vU / 6400.0 ), 0.62 ) * ( 1.0 - smoothstep( 300.0, 1400.0, rdGraze ) );
        } else if ( vKind < 2.5 || ( vKind > 4.5 && vKind < 5.5 ) ) {   // plotted track (first wave / scout): drawn on over 3 s
          float grow = clamp( ( uSimTime - vT0 ) / 3.0, 0.0, 1.0 );
          a = uShow.z * ( vKind < 2.5 ? 0.9 : 0.55 ) * step( vU, grow ) * step( 0.0, uSimTime - vT0 ) * ( 1.0 - smoothstep( 700.0, 3000.0, rdGraze ) );
          col = vec3( 0.80, 0.97, 0.80 );
        } else if ( vKind < 3.5 ) {                              // bearing line to the echo
          a = uShow.w * uBearing * 0.62 * ( 1.0 - smoothstep( 1500.0, 6000.0, rdGraze ) ) * smoothstep( 0.0, 0.004, vU );
          col = vec3( 0.80, 0.97, 0.80 );
        } else if ( vKind < 4.5 ) {                              // limit of the permanent echoes: dots
          a = uShow.x * 0.34 * step( fract( vU / 2600.0 ), 0.34 ) * ( 1.0 - smoothstep( 90.0, 420.0, rdGraze ) );
        } else {                                                 // cardinal ticks on the rings
          a = uShow.x * 0.5 * ( 1.0 - smoothstep( 90.0, 420.0, rdGraze ) );
        }
        a *= aa * rdNear * uOpacity;
        if ( a < 0.003 ) discard;
        gl_FragColor = vec4( col, a );
        ${FRAG_END_NOFOG}
      }`,
  });
  const lines = new THREE.Mesh(lineGeom, lineMat);
  lines.frustumCulled = false; lines.renderOrder = 60; lines.name = 'radar-lines';
  group.add(lines);

  // ---- marks (points): plots, the live echo, the stations --------------------------------------
  const MP = [], MPR = [];
  for (const p of logic.plots) { const r = rel(p.pos); MP.push(r[0], 0, r[2]); MPR.push(p.track === 'wave1' ? P_PLOT : P_SCOUT, tS(p.t), p.timeDoubtful ? 0.6 : 1, p.last ? 1 : 0); }
  MP.push(0, 0, 0); MPR.push(P_ECHO, -1e9, 1, 0);          // the live echo: positioned from uP1 in the shader
  for (const s of logic.stations) { MP.push(s.pos.x - O.x, 0, s.pos.z - O.z); MPR.push(P_STATION, -1e9, s.id === 'opana' ? 1 : 0.6, 0); }
  const markGeom = new THREE.BufferGeometry();
  markGeom.setAttribute('position', new THREE.Float32BufferAttribute(MP, 3));
  markGeom.setAttribute('aParam', new THREE.Float32BufferAttribute(MPR, 4));
  markGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 260000);
  const markMat = new THREE.ShaderMaterial({
    name: 'radar-marks', transparent: true, depthWrite: false, depthTest: true, fog: false,
    uniforms: app.makeUniforms(shared),
    vertexShader: /* glsl */`${VERT_PARS}
      attribute vec4 aParam;
      uniform vec3 uP1; uniform vec2 uEcho; uniform float uPull, uPx, uPxAngle, uSimTime;
      varying vec4 vParam; varying float vDist, vSize;
      void main() {
        vec3 p = position;
        float size = 11.0;
        if ( aParam.x > 1.5 && aParam.x < 2.5 ) { p = vec3( uP1.x, 0.0, uP1.z ); size = 9.0 + 15.0 * uEcho.x; }
        else if ( aParam.x > 2.5 ) size = 7.0 * aParam.z + 3.0;
        else size = 11.0 * ( 1.0 + 0.9 * ( 1.0 - smoothstep( 0.0, 1.6, uSimTime - aParam.y ) ) );    // a new mark settles from slightly larger
        vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        vSize = size * uPx + 2.0;
        gl_PointSize = vSize;
        vParam = aParam; vDist = -mvPosition.z;
        float rdFootPx = 0.5 * vSize + 1.0;
        ${VERT_END}
        ${DEPTH_PULL}
      }`,
    fragmentShader: /* glsl */`${FRAG_PARS}
      uniform vec4 uShow; uniform vec2 uEcho; uniform float uOpacity, uSimTime;
      varying vec4 vParam; varying float vDist, vSize;
      void main() {
        ${FRAG_BEGIN}
        vec2 q = ( gl_PointCoord - 0.5 ) * vSize;                // px from the centre
        float r = length( q ), R = 0.5 * vSize - 1.5;
        ${FADES}
        float graze = 1.0 - smoothstep( 700.0, 3000.0, rdGraze );
        vec3 col = vec3( 0.82, 0.98, 0.82 );
        float a = 0.0;
        if ( vParam.x < 1.5 ) {                                  // a plot: small circle with a centre dot (a doubtful one is drawn lighter)
          float ring = 1.0 - smoothstep( 0.6, 1.4, abs( r - R * 0.72 ) );
          float dot = 1.0 - smoothstep( 1.1, 2.0, r );
          float born = step( 0.0, uSimTime - vParam.y );
          a = uShow.z * born * max( ring, dot ) * ( vParam.x < 0.5 ? 0.95 : 0.6 ) * vParam.z * graze;
        } else if ( vParam.x < 2.5 ) {                           // the echo: a soft-edged disc that grows with the strength of the return
          float disc = 1.0 - smoothstep( R * 0.55, R, r );
          float core = 1.0 - smoothstep( 1.0, 2.6, r );
          a = max( uShow.w, uShow.z ) * uEcho.y * max( 0.42 * disc, core ) * graze;
          col = vec3( 0.86, 1.0, 0.86 );
        } else {                                                 // a station: open diamond
          float d = abs( q.x ) + abs( q.y );
          a = uShow.x * 0.75 * vParam.z * ( 1.0 - smoothstep( 0.7, 1.5, abs( d - R * 0.8 ) ) ) * ( 1.0 - smoothstep( 90.0, 420.0, rdGraze ) );
          col = vec3( 0.86, 0.82, 0.68 );
        }
        a *= rdNear * uOpacity;
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( col, a );
        ${FRAG_END_NOFOG}
      }`,
  });
  const marks = new THREE.Points(markGeom, markMat);
  marks.frustumCulled = false; marks.renderOrder = 62; marks.name = 'radar-marks';
  group.add(marks);

  // ---- the main lobe: a fan on the sea, half-power beamwidth marked by its edges ------------------
  const NA = 28, NR = 40, HALF = 40, LP = [], LI = [];
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) LP.push(((i / NA) * 2 - 1) * HALF, 0, j / NR);
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; LI.push(a, c, b, b, c, d); }
  const lobeGeom = new THREE.BufferGeometry();
  lobeGeom.setAttribute('position', new THREE.Float32BufferAttribute(LP, 3));
  lobeGeom.setIndex(LI);
  lobeGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 260000);
  const lobeUniforms = app.makeUniforms({ ...shared, uAz: { value: 0 }, uLobe: { value: 0 }, uRange: { value: logic.data.overlay.lobeRangeMi * MILE }, uBeam: { value: logic.spec.beamwidthDeg } });
  const lobeMat = new THREE.ShaderMaterial({
    name: 'radar-lobe', transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.DoubleSide,
    uniforms: lobeUniforms,
    vertexShader: /* glsl */`${VERT_PARS}
      uniform float uAz, uRange, uPull, uPxAngle;
      varying float vOff, vR, vDist;
      void main() {
        float az = radians( uAz + position.x );
        vec3 p = vec3( sin( az ), 0.0, -cos( az ) ) * ( position.z * uRange );
        vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        vOff = position.x; vR = position.z; vDist = -mvPosition.z;
        float rdFootPx = 0.0;
        ${VERT_END}
        ${DEPTH_PULL}
      }`,
    fragmentShader: /* glsl */`${FRAG_PARS}
      uniform vec4 uShow; uniform float uOpacity, uLobe, uBeam;
      varying float vOff, vR, vDist;
      void main() {
        ${FRAG_BEGIN}
        ${FADES}
        float x = vOff / uBeam;
        float g = exp( -2.7726 * x * x );                        // one-way power pattern of the array
        float w = fwidth( vOff ) * 1.2 + 1e-4;
        float edge = 1.0 - smoothstep( 0.0, w, abs( abs( vOff ) - 0.5 * uBeam ) );    // half-power edges
        float radial = smoothstep( 0.0, 0.012, vR ) * ( 1.0 - smoothstep( 0.72, 1.0, vR ) );
        float a = uShow.y * uLobe * uOpacity * radial * ( 0.105 * g * g + 0.16 * edge ) * rdNear * ( 1.0 - 0.6 * smoothstep( 300.0, 2500.0, rdGraze ) );
        if ( a < 0.002 ) discard;
        gl_FragColor = vec4( vec3( 0.88, 0.90, 0.80 ), a );
        ${FRAG_END_NOFOG}
      }`,
  });
  const lobe = new THREE.Mesh(lobeGeom, lobeMat);
  lobe.frustumCulled = false; lobe.renderOrder = 58; lobe.name = 'radar-lobe';
  group.add(lobe);

  // ---- labels ------------------------------------------------------------------------------------
  let labelRoot = null;
  const pool = [], placed = [];
  const _pr = {};
  function ensureLabels() {
    if (labelRoot || !app.hud) return;
    labelRoot = document.createElement('div');
    labelRoot.className = 'radar-labels';
    labelRoot.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;font:500 10.5px/1 "Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:0.14em;text-transform:uppercase;color:rgba(232,226,206,0.82);text-shadow:0 0 3px rgba(4,6,8,0.95),0 0 1px rgba(4,6,8,0.9);';
    app.hud.appendChild(labelRoot);
  }
  /**
   * list: labels in priority order.  clip (optional, r5): { top, bottom, left, right, rects: [x, y, w, h, ...] } - the picture
   * area inside the letterbox bars and the boxes of the HUD furniture (clock, entity labels); a label that would leave the
   * picture or sit on one of those boxes is dropped like one that collides with an earlier label.
   */
  function drawLabels(list, clip = null) {
    ensureLabels();
    if (!labelRoot) return;
    let n = 0;
    placed.length = 0;
    if (clip && clip.rects) for (let i = 0; i + 3 < clip.rects.length; i += 4) placed.push(clip.rects[i], clip.rects[i + 1], clip.rects[i + 2], clip.rects[i + 3]);
    for (const l of list) {
      const pr = app.project(l.pos, _pr);
      if (!pr.visible || !(l.alpha > 0.03)) continue;
      // greedy de-clutter: a label that would sit on one already placed is dropped (the list is in priority order)
      const w = l.text.length * 7.4 + 8, x0 = pr.x + (l.dx || 0) - (l.align === 'right' ? w : 0), y0 = pr.y + (l.dy || 0) - 7;
      if (clip && (y0 < clip.top || y0 + 14 > clip.bottom || x0 < (clip.left || 0) || x0 + w > (clip.right != null ? clip.right : 1e9))) continue;
      let hit = false;
      for (let i = 0; i < placed.length; i += 4) if (x0 < placed[i] + placed[i + 2] && x0 + w > placed[i] && y0 < placed[i + 1] + placed[i + 3] && y0 + 14 > placed[i + 1]) { hit = true; break; }
      if (hit) continue;
      placed.push(x0, y0, w, 14);
      let el = pool[n];
      if (!el) { el = pool[n] = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;'; labelRoot.appendChild(el); }
      if (el._t !== l.text) { el.textContent = l.text; el._t = l.text; }
      const x = Math.round(pr.x + (l.dx || 0)), y = Math.round(pr.y + (l.dy || 0));
      el.style.transform = `translate(${x}px,${y}px) translate(${l.align === 'right' ? '-100%' : l.align === 'center' ? '-50%' : '0'},-50%)`;
      el.style.opacity = l.alpha.toFixed(2);
      el.style.color = l.kind === 'plot' ? 'rgba(206,246,206,0.92)' : '';
      el.style.display = '';
      n++;
    }
    for (let i = n; i < pool.length; i++) if (pool[i].style.display !== 'none') pool[i].style.display = 'none';
    labelRoot.style.display = n ? '' : 'none';
    return n;
  }
  function hideLabels() { if (labelRoot && labelRoot.style.display !== 'none') labelRoot.style.display = 'none'; }

  return {
    group, lines, marks, lobe, shared, lobeUniforms, drawLabels, hideLabels,
    dispose() { lineGeom.dispose(); lineMat.dispose(); markGeom.dispose(); markMat.dispose(); lobeGeom.dispose(); lobeMat.dispose(); if (labelRoot) labelRoot.remove(); },
  };
}
