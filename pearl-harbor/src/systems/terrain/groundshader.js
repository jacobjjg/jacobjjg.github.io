// groundshader - the terrain fragment shader stages (injected into MeshStandardMaterial by index.js).
//
// Stage order inside three's physical fragment shader:
//   GND_PARS      after <common>               uniforms, noise, helpers
//   GND_EARLY     after <map_fragment>         world position, the island / harbor split
//   GND_SURFACE   after <normal_fragment_maps> the whole ground: satellite base -> 1941 zones -> base masks -> roads -> shore;
//                                              writes diffuseColor, roughnessFactor and the detail normal
//   GND_LIGHT_PRE before <lights_fragment_end> ambient calibration (see README "Shadowed ground")
//   GND_LIGHT     after <lights_fragment_end>  mountain shadow on the direct light
//
// Texture lookups per fragment (own, excluding three's shadow map / environment / cloud shadow):
//   always 7: colour, baked normal, built-up mask, 1941 zones, mountain shadow, detail x 2
//   + 1 inside a base patch (mask atlas)   + 1..8 in a grid cell that holds roads (1 when it holds none; nearF field only)
//   + 1 on steep slopes (side projection of the detail)
import { GLSL_NOISE } from '../../core/noise.js';

export const GND_PARS = /* glsl */`
varying vec3 vTerrW;
uniform vec3 uOrigin; uniform sampler2D uShadowTex;
uniform vec4 uIslandRect; uniform vec4 uHarborRect; uniform float uIsIsland; uniform float uAlbedoGain;
uniform sampler2D uUse41; uniform sampler2D uBuiltTex; uniform sampler2D uDetailTex; uniform sampler2D uMaskTex;
uniform highp sampler2D uRoadTex;
uniform vec4 uPatchRect[8]; uniform vec4 uPatchUV[8]; uniform vec4 uJoint[10];
uniform vec4 uRoadGrid;      // x: 1 / cell size, y: grid width, z: grid height, w: slots per cell
uniform vec2 uMaskSize;
uniform vec4 uGndTune;       // x: albedo detail, y: normal detail, z: 1941 ground on / off, w: roads on / off
uniform vec4 uGndLight;      // x: sky-light scale, y: sky-light desaturation, z: specular environment scale, w: bounce light
${GLSL_NOISE}
vec3 terrG; float terrDist;
const mat2 GND_ROT = mat2(0.7986, 0.6018, -0.6018, 0.7986);       // 37 degrees: every other detail level is turned
const mat2 GND_ROTT = mat2(0.7986, -0.6018, 0.6018, 0.7986);
float gndLum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }

// Low-rise town of 1941: a street grid, small lots, iron and shingle roofs under trees.  p in metres, pix = pixel footprint (m).
vec3 gndTown(vec2 p, float pix, float grain, float patchy) {
  vec2 q = mat2(0.8387, 0.5446, -0.5446, 0.8387) * p + (phNoise2(p / 900.0) - 0.5) * 120.0;
  const vec2 BLK = vec2(88.0, 132.0);
  vec2 bc = q / BLK, bi = floor(bc), bf = fract(bc) * BLK;
  float sd = min(min(bf.x, BLK.x - bf.x), min(bf.y, BLK.y - bf.y));
  float aa = pix * 0.75 + 0.05;
  float street = (1.0 - smoothstep(4.2 - aa, 4.2 + aa, sd)) * clamp(8.4 / pix, 0.0, 1.0);
  const vec2 LOT = vec2(22.0, 22.0);
  vec2 lc = bf / LOT, li = floor(lc) + bi * 13.0, lf = (fract(lc) - 0.5) * LOT;
  float h1 = phHash12(li), h2 = phHash12(li + 37.7);
  vec2 ro = (vec2(h2, fract(h2 * 9.31)) - 0.5) * 5.0;
  vec2 rs = vec2(6.0 + 3.5 * h1, 4.4 + 3.0 * fract(h1 * 5.7));
  vec2 rd = abs(lf - ro) - rs;
  float roof = (1.0 - smoothstep(-aa, aa, max(rd.x, rd.y))) * step(0.08, h1);
  vec3 roofCol = h1 < 0.36 ? vec3(0.24, 0.10, 0.065) : h1 < 0.52 ? vec3(0.09, 0.125, 0.08) : h1 < 0.80 ? vec3(0.34, 0.34, 0.32) : vec3(0.52, 0.50, 0.44);
  roofCol *= 0.8 + 0.4 * step(0.0, (lf - ro).x * (h2 - 0.5)) * step(pix, 3.0);          // two roof slopes
  vec2 td = lf - (vec2(fract(h1 * 3.3), fract(h2 * 4.1)) - 0.5) * 16.0;
  float tree = 1.0 - smoothstep(2.4 + 2.6 * h2 - aa, 3.0 + 2.6 * h2 + aa, length(td));
  vec3 yard = mix(vec3(0.13, 0.15, 0.065), vec3(0.22, 0.19, 0.11), patchy) * (0.85 + 0.3 * grain);
  vec3 c = mix(yard, vec3(0.04, 0.07, 0.028) * (0.75 + 0.5 * grain), tree * 0.9);
  c = mix(c, roofCol * (0.9 + 0.2 * grain), roof * (1.0 - 0.6 * tree * step(0.6, h2)));
  c = mix(c, vec3(0.31, 0.29, 0.25) * (0.88 + 0.24 * grain), street);
  return mix(c, vec3(0.185, 0.18, 0.125), smoothstep(9.0, 45.0, pix));          // far away: the average tone
}
`;

export const GND_EARLY = /* glsl */`
terrG = vTerrW + uOrigin;
if (uIsIsland > 0.5 && terrG.x > uHarborRect.x && terrG.x < uHarborRect.z && terrG.z > uHarborRect.y && terrG.z < uHarborRect.w) discard;
terrDist = length(vTerrW - cameraPosition);
`;

export const GND_SURFACE = /* glsl */`
{
  vec3 nW = normalize(normal * mat3(viewMatrix));                  // baked world normal
  vec2 gDx = dFdx(terrG.xz), gDy = dFdy(terrG.xz);
  float pix = max(max(length(gDx), length(gDy)), 1e-4);            // ground footprint of this pixel (m)
  vec3 sat = diffuseColor.rgb * uAlbedoGain;                       // satellite albedo
  float y = terrG.y;
  float land = smoothstep(-0.15, 0.25, y);
  float upland = smoothstep(25.0, 110.0, y);                       // coral plain -> red-dirt plateau

  // ---- 1941 zones --------------------------------------------------------------------------------------
  vec2 iuv = (terrG.xz - uIslandRect.xy) * uIslandRect.zw;
  vec4 use41 = texture2D(uUse41, iuv);
  float zMil = min(use41.g, use41.b), zCane = use41.g - zMil, zPine = use41.b - zMil, zTown = use41.r;
  float built = smoothstep(0.22, 0.72, texture2D(uBuiltTex, vMapUv).r);

  // ---- detail ladder: two neighbouring octave bands chosen by distance (tile 2.5 m x 6^n) -----------------
  float dl = max(0.0, log2(max(terrDist, 1.0) * 0.26) * 0.38685);
  float ds = floor(dl), df = dl - ds, dT = 2.5 * pow(6.0, ds), dpar = mod(ds, 2.0);
  vec2 pe = terrG.xz, po = GND_ROT * terrG.xz;
  vec2 xe = gDx, xo = GND_ROT * gDx, ye = gDy, yo = GND_ROT * gDy;
  float iA = 1.0 / dT, iB = iA / 6.0;
  vec4 dA = textureGrad(uDetailTex, mix(pe, po, dpar) * iA, mix(xe, xo, dpar) * iA, mix(ye, yo, dpar) * iA);
  vec4 dB = textureGrad(uDetailTex, mix(po, pe, dpar) * iB, mix(xo, xe, dpar) * iB, mix(yo, ye, dpar) * iB);
  vec2 gA = dA.rg - 0.5, gB = dB.rg - 0.5;
  gA = mix(gA, GND_ROTT * gA, dpar); gB = mix(GND_ROTT * gB, gB, dpar);
  float dh = mix(dA.b, dB.b, df);                                   // grain 0..1
  float dc = mix(dA.a, dB.a, df);                                   // cells 0..1
  vec2 dg = mix(gA, gB, df);                                        // slope of the grain (world x, z)
  float dhB = dB.b;                                                 // the coarser band alone: patchiness
  float closeF = 1.0 - smoothstep(80.0, 700.0, terrDist);
  float nearF = 1.0 - smoothstep(1500.0, 9000.0, terrDist);
  float graze = clamp(abs(normalize(vTerrW - cameraPosition).y) * 2.5, 0.0, 1.0);                         // 0 skimming .. 1 looking down
  float amt = uGndTune.x * mix(0.3, 1.0, nearF);
  float amtG = amt * mix(0.45, 1.0, max(graze, closeF));

  // ---- what the satellite pixel shows --------------------------------------------------------------------
  float sLum = gndLum(sat);
  float sVeg = smoothstep(-0.02, 0.10, (sat.g - sat.r) / (sat.g + sat.r + 0.02));
  float sForest = sVeg * (1.0 - smoothstep(0.06, 0.10, sLum));
  float sSoil = smoothstep(0.10, 0.24, (sat.r - sat.g) / (sat.g + sat.r + 0.02));
  float sSand = smoothstep(0.28, 0.42, sLum) * (1.0 - sVeg);

  // natural ground: the satellite tint carries the colour, the detail bands give it grain at every distance
  vec3 col = sat;
  float grainAmp = mix(mix(0.22, 0.30, sVeg), 0.12, sSand);
  col *= 1.0 + (dh - 0.5) * 2.0 * grainAmp * amtG;
  col *= 1.0 + (dhB - 0.5) * 0.42 * amt;
  col = mix(col, col * vec3(1.22, 1.08, 0.72), sVeg * (1.0 - sForest) * smoothstep(0.5, 0.9, dc) * 0.5 * amt);      // dry tufts in grass
  col *= 1.0 - sForest * (1.0 - dc) * 0.45 * amt;                                                              // gaps between crowns
  float rough = mix(0.94, 0.86, sSoil);
  float bump = mix(mix(0.30, 0.60, sVeg), 0.12, sSand);

  // ---- 1941 repaint of present-day built-up land ---------------------------------------------------------
  float isBase = smoothstep(0.62, 0.9, zMil) * uGndTune.z;
  float repaint = max(built, isBase);
  vec3 coral = vec3(0.56, 0.53, 0.45), redDirt = vec3(0.285, 0.135, 0.075);
  vec3 unp = mix(coral, redDirt, upland) * (0.80 + 0.4 * dh) * (0.9 + 0.2 * dc);
  if (repaint > 0.003) {
    vec2 pq = mat2(0.94, 0.342, -0.342, 0.94) * terrG.xz + phNoise2(terrG.xz / 1300.0) * 260.0;
    vec2 pc = pq / vec2(330.0, 250.0);
    float tone = phHash12(floor(pc));
    vec2 pf = fract(pc);
    float edge = min(min(pf.x, 1.0 - pf.x) * 330.0, min(pf.y, 1.0 - pf.y) * 250.0);
    float haul = 1.0 - smoothstep(2.2 - pix, 2.8 + pix, edge);
    float grain = dh * 0.6 + dhB * 0.4;
    float rowVis = clamp(0.45 / pix, 0.0, 1.0);
    // sugar cane: tall dense grass in blocks; a few blocks cut to red soil and pale trash
    vec3 cane = mix(vec3(0.105, 0.175, 0.05), vec3(0.20, 0.26, 0.08), tone) * (0.78 + 0.44 * grain);
    cane *= 1.0 - 0.22 * rowVis * smoothstep(0.2, 0.8, sin(pq.x * 4.19) * 0.5 + 0.5) * (0.5 + dc);
    cane = mix(cane, mix(redDirt, vec3(0.34, 0.29, 0.16), dc * 0.8) * (0.8 + 0.4 * grain), step(tone, 0.13));
    // pineapple: grey-green plants in closeF rows on brick-red soil
    float rows = smoothstep(0.25, 0.75, sin(pq.x * 4.8) * 0.5 + 0.5);
    vec3 pine = mix(redDirt * 0.95, vec3(0.12, 0.175, 0.105) * (0.8 + 0.4 * dc), mix(0.6, rows, rowVis)) * (0.85 + 0.3 * tone) * (0.85 + 0.3 * grain);
    vec3 scrub = mix(vec3(0.105, 0.145, 0.058), vec3(0.20, 0.195, 0.095), dhB) * (0.8 + 0.4 * dh) * (1.0 - 0.3 * (1.0 - dc) * nearF);
    vec3 field = mix(mix(scrub, cane, zCane), pine, zPine);
    field = mix(field, unp * 0.92, haul * max(zCane, zPine) * 0.9);
    // the bases: mown airfield grass, khaki on the coral fill of the harbor, greener sod on the plateau
    vec3 turf = mix(mix(vec3(0.255, 0.225, 0.125), vec3(0.15, 0.17, 0.075), smoothstep(0.25, 0.75, dhB)), mix(vec3(0.15, 0.175, 0.065), vec3(0.09, 0.14, 0.045), smoothstep(0.25, 0.75, dhB)), upland);
    turf *= 1.0 + (dh - 0.5) * 0.36 * mix(0.4, 1.0, max(graze, closeF));
    turf = mix(turf, turf * vec3(1.2, 1.08, 0.78), smoothstep(0.55, 0.9, dc) * 0.3 * closeF);
    turf = mix(turf, unp * 0.8, smoothstep(0.86, 1.0, dhB) * smoothstep(0.3, 0.7, dh) * 0.4);                    // worn bare patches
    {   // fixed-scale variation so that a mown field is not one flat tone from the air: dry swathes, worn ground
      float t1 = phNoise2(terrG.xz / 170.0), t2 = phNoise2(terrG.xz / 41.0 + 19.0);
      float dry = smoothstep(0.35, 0.8, t1 * 0.65 + t2 * 0.35);
      turf = mix(turf, turf * vec3(1.22, 1.08, 0.82), dry * 0.55);
      turf = mix(turf, mix(turf, unp, 0.45), smoothstep(0.62, 0.9, t2 * 0.6 + (1.0 - t1) * 0.4) * 0.5);
    }
    field = mix(field, turf, smoothstep(0.2, 0.6, zMil));
    float townW = zTown * (1.0 - isBase);
    if (townW > 0.01) field = mix(field, gndTown(terrG.xz, pix, dh, dhB), townW);
    col = mix(col, field, repaint * land);
    float fieldVeg = 1.0 - haul * max(zCane, zPine);
    bump = mix(bump, 0.55 * fieldVeg + 0.15, repaint);
    rough = mix(rough, 0.93, repaint);
  }

  // ---- the bases: concrete, asphalt and unpaved surfaces from the mask atlas --------------------------------
  vec3 msk = vec3(0.0);
  float hqR = 0.0, hqG = 0.0, hqB = 0.0; vec2 hqJ = vec2(0.0);
  if (uGndTune.z > 0.5) for (int i = 0; i < 8; i++) {
    vec4 r = uPatchRect[i];
    if (terrG.x > r.x && terrG.x < r.z && terrG.z > r.y && terrG.z < r.w) {
      vec4 t = uPatchUV[i];
      vec2 mx = gDx * t.xy, my = gDy * t.xy;
      float mlod = max(length(mx * uMaskSize), length(my * uMaskSize));
      if (mlod > 12.0) { mx *= 12.0 / mlod; my *= 12.0 / mlod; }                                             // stay inside the patch gutter
      msk = textureGrad(uMaskTex, (terrG.xz - r.xy) * t.xy + t.zw, mx, my).rgb;
      break;
    }
  }
  if (msk.r + msk.g + msk.b > 0.004) {
    float e = clamp(pix * 0.2, 0.07, 0.45);                                                                   // crisp when magnified, plain coverage when minified
    float ragged = (dh - 0.5) * 0.22 * closeF;
    float cB = smoothstep(0.5 - e, 0.5 + e, msk.b + ragged * 1.6) * land;
    float cG = smoothstep(0.5 - e, 0.5 + e, msk.g + ragged) * land;
    float cR = smoothstep(0.5 - e, 0.5 + e, msk.r + ragged * 0.6) * land;
    // unpaved: crushed coral on the plain, red dirt on the plateau; wheel-polished and dusty
    col = mix(col, unp * (0.92 + 0.16 * dhB), cB);
    rough = mix(rough, 0.9, cB); bump = mix(bump, 0.28, cB);
    // asphalt: weathered grey mat, pale aggregate, patched
    vec3 asph = vec3(0.175, 0.168, 0.155) * (0.82 + 0.36 * dh);
    asph += 0.05 * smoothstep(0.75, 0.95, dA.a) * closeF;
    asph = mix(asph, asph * 1.3 + 0.01, smoothstep(0.45, 0.8, dhB) * 0.6);
    col = mix(col, asph, cG);
    rough = mix(rough, 0.86, cG); bump = mix(bump, 0.22, cG);
    // concrete: 25 ft slabs along the base's own axis, tar joints, stains
    if (cR > 0.002) {
      float ja = 0.0, jbest = 1e9;
      for (int i = 0; i < 10; i++) { vec4 jz = uJoint[i]; if (jz.z <= 0.0) break; float jq = distance(terrG.xz, jz.xy) / jz.z; if (jq < jbest) { jbest = jq; ja = jz.w; } }
      float cs = cos(ja), sn = sin(ja);
      vec2 jp = mat2(cs, -sn, sn, cs) * terrG.xz / 7.62;
      vec2 jf = (0.5 - abs(fract(jp) - 0.5)) * 7.62;
      float jd = min(jf.x, jf.y);
      float seam = (1.0 - smoothstep(0.015, 0.03 + pix * 0.7, jd)) * clamp(0.06 / pix, 0.0, 1.0);
      float grime = (1.0 - smoothstep(0.0, 0.45, jd)) * clamp(0.6 / pix, 0.0, 1.0);
      float slab = phHash12(floor(jp));
      vec3 conc = vec3(0.44, 0.43, 0.395) * (0.90 + 0.14 * slab * clamp(4.0 / pix, 0.0, 1.0)) * (0.88 + 0.24 * dh);
      conc *= 1.0 - 0.25 * smoothstep(0.5, 0.85, dhB) * (0.4 + 0.6 * dc);                                    // oil and rain stains
      conc *= 1.0 - 0.10 * grime;
      conc = mix(conc, vec3(0.07, 0.066, 0.06), seam * 0.7);
      col = mix(col, conc, cR);
      rough = mix(rough, 0.80, cR); bump = mix(bump, 0.07, cR);
      hqJ = jp;
    }
    hqR = cR; hqG = cG; hqB = cB;
  }
#ifdef GND_HQ
  // ---- r7: close-range ground detail (high / ultra only; fades out by ~150 m and wherever a pixel covers more than ~10 cm) --
  float hqF = (1.0 - smoothstep(60.0, 150.0, terrDist)) * land;
  if (hqF > 0.003) {
    vec2 gp = terrG.xz, gl = terrG.xz - floor(terrG.xz / 64.0) * 64.0;     // gl: local metres for the fine noise (float precision)
    float fine = clamp(0.12 / pix, 0.0, 1.0), mid = clamp(0.5 / pix, 0.0, 1.0);
    float n1 = phNoise2(gp * 1.7), n2 = phNoise2(gl * 7.3 + 13.1), n3 = phNoise2(gl * 23.0 + 5.7);
    // concrete aprons and hardstands: oil and grease blots on some slabs, rubber streaks, recessed tie-down rings at slab corners
    if (hqR > 0.01) {
      vec2 sc = floor(hqJ), sf = fract(hqJ) - 0.5;
      float hs = phHash12(sc + 3.7), hs2 = phHash12(sc + 11.3);
      vec2 bc = (vec2(hs, hs2) - 0.5) * 0.5;
      float blot = (1.0 - smoothstep(0.08, 0.34, length((sf - bc) * vec2(1.0, 1.5)) + 0.18 * (n2 - 0.5) + 0.08 * (n3 - 0.5))) * step(0.62, hs);
      float drip = (1.0 - smoothstep(0.0, 0.07, length(sf - bc - vec2(0.06, -0.1)) + 0.05 * n3)) * step(0.4, hs2) * fine;
      float rub = smoothstep(0.55, 0.9, n1) * (1.0 - smoothstep(0.03, 0.09, abs(fract(hqJ.y * 2.0 + 0.5 * n1) - 0.5) * 0.5)) * step(0.7, hs2) * mid * 0.5;
      vec2 cd = (0.5 - abs(sf)) * 7.62;                                                 // metres to the nearest slab edges
      float ring = (1.0 - smoothstep(0.05, 0.09 + pix * 0.5, abs(length(cd) - 0.16))) * step(0.5, phHash12(floor(hqJ + 0.5) + 1.9)) * fine;
      float oil = clamp(blot * 0.55 + drip * 0.6 + rub, 0.0, 0.8) * hqR * hqF;
      col = mix(col, col * vec3(0.30, 0.29, 0.27), oil);
      rough = mix(rough, 0.5, oil * 0.8);
      col = mix(col, vec3(0.06, 0.058, 0.054), ring * 0.8 * hqR * hqF);
      col *= 1.0 + (n3 - 0.5) * 0.10 * fine * hqR * hqF;                               // aggregate showing through the trowelled skin
    }
    // asphalt: fine aggregate
    col *= 1.0 + (n3 - 0.5) * 0.16 * fine * hqG * hqF;
    // crushed coral / dirt: pebbles, wheel-polished patches
    float peb = smoothstep(0.62, 0.8, n3) * fine;
    col = mix(col, col * 1.35 + 0.02, peb * 0.45 * hqB * hqF);
    col = mix(col, col * 0.78, smoothstep(0.55, 0.85, n2) * 0.35 * hqB * hqF);
    // grass and turf: blades, clover and dry stalks at the scale of a few centimetres, worn earth showing through
    float paved = max(max(hqR, hqG), hqB);
    float turf = max(smoothstep(-0.02, 0.06, (col.g - col.r) / (col.g + col.r + 0.02)), isBase * (1.0 - smoothstep(0.3, 0.45, gndLum(col))));   // green ground or a base's mown turf (khaki on the coral fill)
    float grass = turf * (1.0 - paved) * hqF;
    if (grass > 0.003) {
      float blade = phNoise2(vec2(gl.x * 31.0, gl.y * 9.0) + n2 * 2.0), blade2 = phNoise2(vec2(gl.x * 11.0, gl.y * 37.0) - n1 * 2.0);
      float bl = mix(blade, blade2, 0.5);
      vec3 gcol = col * (0.78 + 0.44 * bl);
      gcol = mix(gcol, gcol * vec3(1.25, 1.12, 0.62), smoothstep(0.6, 0.85, n2) * 0.35);       // dry, straw-coloured stalks
      gcol = mix(gcol, gcol * vec3(0.82, 1.08, 0.86), smoothstep(0.65, 0.9, n1) * 0.4);        // clover / lusher patches
      gcol = mix(gcol, unp * 0.85, smoothstep(0.78, 0.95, n1 * 0.6 + n2 * 0.4) * 0.5);           // worn spots: earth shows
      col = mix(col, gcol, grass * fine);
      bump = mix(bump, 0.8, grass * fine);
      dg += vec2(blade - 0.5, blade2 - 0.5) * 0.35 * grass * fine;
    }
  }
#endif

  // ---- cross-country roads and the railway: exact segments from the grid ------------------------------------
  if (uGndTune.w > 0.5 && terrDist < 16000.0 && land > 0.5) {
    vec2 gc = floor((terrG.xz - uIslandRect.xy) * uRoadGrid.x);
    if (gc.x >= 0.0 && gc.y >= 0.0 && gc.x < uRoadGrid.y && gc.y < uRoadGrid.z) {
      ivec2 ic = ivec2(gc);
      int gh = int(uRoadGrid.z), slots = int(uRoadGrid.w);
      float best = 1e9, bk = 0.0, bd = 0.0, bal = 0.0, bhw = 1.0;
      for (int n = 0; n < 8; n++) {
        if (n >= slots) break;
        vec4 sg = texelFetch(uRoadTex, ivec2(ic.x, ic.y + n * gh), 0);
        if (sg.x > 1e8) break;
        float k = floor((sg.x + 100000.0) / 200000.0);
        vec2 a = vec2(sg.x - k * 200000.0, sg.y), ba = sg.zw - a, pa = terrG.xz - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float d = length(pa - ba * h);
        float hw = k < 0.5 ? 3.35 : k < 1.5 ? 2.5 : k < 2.5 ? 1.3 : 2.1;
        if (d - hw < best) { best = d - hw; bk = k; bd = d; bal = h * length(ba); bhw = hw; }
      }
      if (best < 3.0 + pix) {
        float fade = (1.0 - smoothstep(10000.0, 16000.0, terrDist)) * clamp(3.2 * bhw / pix, 0.0, 1.0);      // a line thinner than a pixel covers only part of it
        float cov = clamp(0.5 - best / pix, 0.0, 1.0) * fade;
        if (bk < 0.5) {            // two-lane highway: asphalt between dirt shoulders
          float sh = clamp(0.5 - (best - 0.9 - (dh - 0.5) * 0.9) / max(pix, 0.35), 0.0, 1.0) * fade;                  // ragged dirt shoulders
          col = mix(col, mix(col, unp, 0.55) * 0.8, sh * 0.75);
          vec3 asph = vec3(0.135, 0.128, 0.118) * (0.8 + 0.4 * dh) * (1.0 + 0.25 * smoothstep(0.5, 0.8, dhB));
          asph *= 1.0 - 0.12 * (1.0 - smoothstep(0.3, 0.9, abs(bd - 1.6))) * clamp(0.5 / pix, 0.0, 1.0);        // wheel paths
          col = mix(col, asph, cov);
          rough = mix(rough, 0.85, cov); bump = mix(bump, 0.2, cov);
        } else if (bk < 1.5 || bk > 2.5) {   // plantation, local and mountain roads: coral or red dirt, two ruts
          vec3 dirt = unp * (0.95 - 0.16 * (1.0 - smoothstep(0.25, 0.7, abs(bd - 0.95))) * clamp(0.4 / pix, 0.0, 1.0));
          col = mix(col, dirt, cov);
          rough = mix(rough, 0.9, cov); bump = mix(bump, 0.3, cov);
        } else {                  // narrow-gauge railway: ballast bed, sleepers, two rails 0.914 m apart
          vec3 bed = mix(vec3(0.22, 0.20, 0.17), unp * 0.6, 0.35) * (0.75 + 0.5 * dh);
          float tie = step(fract(bal / 0.62), 0.36) * step(bd, 0.92) * clamp(0.16 / pix, 0.0, 1.0);
          bed = mix(bed, vec3(0.085, 0.07, 0.055), tie * 0.85);
          float railC = (1.0 - smoothstep(0.03, 0.045 + pix * 0.6, abs(bd - 0.457))) * clamp(0.06 / pix, 0.0, 1.0);
          bed = mix(bed, vec3(0.15, 0.13, 0.12), railC);
          col = mix(col, bed, cov);
          rough = mix(rough, mix(0.9, 0.45, railC), cov); bump = mix(bump, 0.3, cov);
        }
      }
    }
  }

  // ---- steep ground: side projection of the detail, bare rock showing through -----------------------------
  float steep = smoothstep(0.80, 0.55, nW.y) * nearF;
  if (steep > 0.01) {
    vec2 sp = abs(nW.x) > abs(nW.z) ? terrG.zy : terrG.xy;
    vec4 dS = textureLod(uDetailTex, sp * iB * vec2(1.0, 0.6), max(0.0, log2(pix * iB * 256.0)));
    vec3 rock = mix(vec3(0.085, 0.075, 0.066), vec3(0.17, 0.125, 0.095), dS.b) * (0.7 + 0.6 * dS.a);
    float bare = steep * (1.0 - 0.75 * sVeg) * mix(0.25, 0.7, closeF);
    col = mix(col, rock * (0.6 + 1.6 * sLum / (sLum + 0.12)), bare * land);
    col *= 1.0 + (dS.b - 0.5) * 0.5 * steep * amt;
    dg = mix(dg, vec2(0.0), steep);
    rough = mix(rough, 0.9, bare);
  }

  // ---- 1941 water over present-day fill (reef runway, later piers): draw sea floor, not the modern land ------
  float sub = 1.0 - smoothstep(-0.7, -0.15, y);
  if (sub > 0.0) {
    float notWater = 1.0 - smoothstep(-0.01, 0.04, sat.b - sat.r);
    vec3 seabed = mix(vec3(0.04, 0.085, 0.07), vec3(0.008, 0.03, 0.055), smoothstep(0.5, 6.0, -y)) * (0.8 + 0.4 * dhB);
    col = mix(col, seabed, sub * notWater);
  }

  // ---- shore: wet sand at the waterline, a clean hand-over to the sea floor -------------------------------
  float wet = (1.0 - smoothstep(0.12, 0.62, y)) * smoothstep(-0.6, -0.05, y);
  col *= mix(1.0, 0.62, wet);
  rough = mix(rough, 0.32, wet * 0.85);
  bump *= mix(1.0, 0.25, 1.0 - land);

  diffuseColor.rgb = col;
  roughnessFactor = clamp(rough, 0.05, 1.0);
  // micro-normal: tilt the baked normal by the grain's slope (fades out with distance)
  float bumpAmt = bump * uGndTune.y * mix(0.12, 1.0, 1.0 - smoothstep(12.0, 260.0, terrDist)) * 1.25;
  nW = normalize(nW + vec3(-dg.x, 0.0, -dg.y) * bumpAmt);
  normal = normalize(mat3(viewMatrix) * nW);
}
`;

// scene.environment lights built-in materials from the sky cube.  For the ground: scale the diffuse sky light,
// pull its colour toward neutral (clouds, haze and bounce light are not in the clear-sky cube) and keep the
// mirror-like part of the environment low (a rough ground plane must not shine at grazing angles).
export const GND_LIGHT_PRE = /* glsl */`
{
  vec3 skyTint = vec3(1.035, 1.0, 0.94);
  iblIrradiance = mix(iblIrradiance, vec3(dot(iblIrradiance, vec3(0.3, 0.59, 0.11))) * skyTint, uGndLight.y) * uGndLight.x;
  irradiance = mix(irradiance, vec3(dot(irradiance, vec3(0.3, 0.59, 0.11))) * skyTint, uGndLight.y);
  radiance *= uGndLight.z;
}
`;

export const GND_LIGHT = /* glsl */`
{
  vec2 suv = (terrG.xz - uIslandRect.xy) * uIslandRect.zw;
  float terrSh = texture2D(uShadowTex, suv).r;
  reflectedLight.directDiffuse *= terrSh; reflectedLight.directSpecular *= terrSh;
}
`;

/** wires the stages into a MeshStandardMaterial program (call from onBeforeCompile) */
export function patchTerrainShader(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vTerrW;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrW = (modelMatrix * vec4(position, 1.0)).xyz;');
  const f = sh.fragmentShader;
  for (const k of ['#include <common>', '#include <map_fragment>', '#include <normal_fragment_maps>', '#include <lights_fragment_end>']) if (!f.includes(k)) console.warn('[terrain] shader chunk missing: ' + k);
  sh.fragmentShader = f
    .replace('#include <common>', '#include <common>\n' + GND_PARS)
    .replace('#include <map_fragment>', '#include <map_fragment>\n' + GND_EARLY)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + GND_SURFACE)
    .replace('#include <lights_fragment_end>', GND_LIGHT_PRE + '\n#include <lights_fragment_end>\n' + GND_LIGHT);
}
