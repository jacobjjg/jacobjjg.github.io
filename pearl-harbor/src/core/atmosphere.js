// Global aerial-perspective patch + shared shader plumbing.
//
// installAtmosphere() replaces three.js' fog shader chunks with an analytic exponential
// HEIGHT fog that also tints toward the sun (in-scatter glow).  Every built-in material
// (and every custom ShaderMaterial that includes the standard fog chunks with `fog: true`)
// gets consistent atmospheric perspective, driven by scene.fog (a THREE.FogExp2 whose
// `density` is the extinction coefficient per metre at sea level) plus the shared values below.
import * as THREE from 'three';

/** Shared (by reference) typed-array uniform values.  The app updates them every frame from app.env. */
export const fogShared = {
  sunDir: new Float32Array([0.3, 0.5, 0.8]),     // world-space unit vector toward the sun (or moon at night)
  sunColor: new Float32Array([1.0, 0.85, 0.65]), // fog colour when looking toward the sun
  params: new Float32Array([1 / 1800, 0, 6, 1]), // x: height falloff (1/m)  y: reference height (m)  z: sun glow exponent  w: max opacity
};

/**
 * OPTIONAL cloud-shadow hook (backward compatible: until a clouds system fills it in, strength is 0 and every
 * lookup returns 1).  The sun / moon DirectionalLight of every built-in lit material is multiplied by
 * phCloudShadow(); custom ShaderMaterials built with app.makeUniforms() + FRAG_PARS and `fog: true` may call
 * `phCloudShadow(vFogViewPos)` on their own direct-light term.  Two small static textures (cloud cover map,
 * tiling column-density mask) + four vec4s; the clouds system (src/systems/sky/clouds.js) documents the values.
 */
const blackTex = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
export const cloudShadow = {
  weather: { value: blackTex() },          // uniform objects shared by every shader library entry: set .value before materials compile
  tile: { value: blackTex() },
  a: new Float32Array([0, 0, 0, 0]),       // xy: cover-map origin in render space (m), z: 1 / cover-map span, w: strength (0 = off)
  b: new Float32Array([0, 0, 1350, 0]),    // xy: horizontal run of the light ray per metre of height, z: mid-cloud altitude (m), w: 1 / tile size
  c: new Float32Array([0, 0, 0, 0]),       // xy: tile offset (origin + drift, in tiles), z: lowland growth, w: darkness (optical depth scale)
  d: new Float32Array([0, 300, 0, 0]),     // x: warp of the tile lookup by the cover map's alpha, y: fade height below the layer (m),
                                           // w: distance (m) beyond which no shadow is drawn (0 = 190 km, how far the clouds are marched)
};

/**
 * Smoke-shadow hook (the fx system's map of what the oil-smoke pall takes out of the sun / moon light; see
 * src/systems/fx/smokeshadow.js).  Same pattern as the cloud shadow: until fx fills it in, strength a.w is 0 and every
 * lookup returns 1.  fx sets tex.value to its map at module evaluation, before any material compiles, and re-uploads it
 * after each rebuild.  Every material that takes the cloud shadow takes the smoke shadow too, because phCloudShadow()
 * returns cloud x smoke; phCloudShadowOnly() is the cloud alone (smoke particles use it with phSmokeShadowAbove()).
 */
const whiteTex = () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; };
export const smokeShadow = {
  tex: { value: whiteTex() },
  a: new Float32Array([0, 0, 0, 0]),       // xy: map origin in render space (m), z: 1 / map span, w: strength (0 = off)
  b: new Float32Array([0, 0, 0, 0]),       // xy: horizontal run of the light ray per metre of height, w: map origin y
};
/** GLSL of the smoke shadow: phSmokeShadowAt(renderPos), phSmokeShadowAbove(renderPos, gap), and with fog phSmokeShadow(vFogViewPos). Guarded. */
export const GLSL_SMOKE_SHADOW = /* glsl */`
#ifndef PH_SMOKE_SHADOW
#define PH_SMOKE_SHADOW
uniform sampler2D phSmokeTex;
uniform vec4 phSmokeA;
uniform vec4 phSmokeB;
vec4 phSmokeLook( vec3 p, out float edge ) {
  vec2 uv = ( p.xz + phSmokeB.xy * ( p.y + phSmokeB.w ) - phSmokeA.xy ) * phSmokeA.z;
  vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.14 ), uv ) * smoothstep( vec2( 1.0 ), vec2( 0.86 ), uv );
  edge = e.x * e.y;
  return texture2D( phSmokeTex, clamp( uv, 0.0, 1.0 ) );
}
float phSmokeShadowAt( vec3 p ) {
  if ( phSmokeA.w <= 0.0 ) return 1.0;
  float edge;
  vec4 T = phSmokeLook( p, edge );
  float y = p.y + phSmokeB.w;
  vec4 w = clamp( ( vec4( 150.0, 450.0, 1100.0, 1.0e5 ) - y ) / vec4( 150.0, 300.0, 650.0, 1.0e5 ), 0.0, 1.0 );   // share of each band above y
  vec4 Tw = pow( max( T, vec4( 0.004 ) ), w );
  return mix( 1.0, Tw.x * Tw.y * Tw.z * Tw.w, phSmokeA.w * edge );
}
float phSmokeShadowAbove( vec3 p, float gap ) {
  if ( phSmokeA.w <= 0.0 ) return 1.0;
  float edge;
  vec4 T = phSmokeLook( p, edge );
  float y = p.y + phSmokeB.w + gap;
  vec4 w = clamp( ( vec4( 150.0, 450.0, 1100.0, 1.0e5 ) - y ) / vec4( 150.0, 300.0, 650.0, 1.0e5 ), 0.0, 1.0 );
  vec4 Tw = pow( max( T, vec4( 0.004 ) ), w );
  return mix( 1.0, Tw.x * Tw.y * Tw.z * Tw.w, phSmokeA.w * edge );
}
#ifdef USE_FOG
float phSmokeShadow( vec3 vp ) { return phSmokeShadowAt( cameraPosition + vp * mat3( viewMatrix ) ); }
#endif
#endif
`;

let installed = false;

export function installAtmosphere() {
  if (installed) return;
  installed = true;

  const add = (u) => {
    u.fogSunDir = { value: fogShared.sunDir };
    u.fogSunColor = { value: fogShared.sunColor };
    u.fogParams = { value: fogShared.params };
    u.phCloudWeather = cloudShadow.weather;
    u.phCloudTile = cloudShadow.tile;
    u.phCloudA = { value: cloudShadow.a };
    u.phCloudB = { value: cloudShadow.b };
    u.phCloudC = { value: cloudShadow.c };
    u.phCloudD = { value: cloudShadow.d };
    u.phSmokeTex = smokeShadow.tex;
    u.phSmokeA = { value: smokeShadow.a };
    u.phSmokeB = { value: smokeShadow.b };
  };
  add(THREE.UniformsLib.fog);
  for (const k in THREE.ShaderLib) {
    const u = THREE.ShaderLib[k].uniforms;
    if (u && u.fogColor) add(u);
  }

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogViewPos;
#endif`;

  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogViewPos = mvPosition.xyz;
#endif`;

  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogViewPos;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  uniform vec3 fogSunDir;
  uniform vec3 fogSunColor;
  uniform vec4 fogParams;
  // returns vec4(fog colour, fog amount) for a fragment at view-space position vp
  vec4 phFog( vec3 vp ) {
    float dist = length( vp );
    vec3 dirW = normalize( vp ) * mat3( viewMatrix );         // view -> world direction
    #ifdef FOG_EXP2
      float k = fogParams.x;
      float camH = max( cameraPosition.y - fogParams.y, -200.0 );
      float a = k * dirW.y * dist;
      float integ = abs( a ) > 1e-3 ? ( 1.0 - exp( - a ) ) / a : 1.0 - 0.5 * a;
      float od = fogDensity * exp( - k * camH ) * dist * integ;
      float amount = 1.0 - exp( - od );
    #else
      float amount = smoothstep( fogNear, fogFar, dist );
    #endif
    float sunAmt = pow( max( dot( dirW, fogSunDir ), 0.0 ), fogParams.z );
    return vec4( mix( fogColor, fogSunColor, sunAmt ), clamp( amount, 0.0, 1.0 ) * fogParams.w );
  }
  // optional cloud shadows (see cloudShadow above): fraction of the direct sun / moon light reaching a fragment
  #define PH_CLOUD_SHADOW
  uniform sampler2D phCloudWeather;
  uniform sampler2D phCloudTile;
  uniform vec4 phCloudA;
  uniform vec4 phCloudB;
  uniform vec4 phCloudC;
  uniform vec4 phCloudD;
  float phCloudShadowOnly( vec3 vp ) {
    if ( phCloudA.w <= 0.0 ) return 1.0;
    // no shadow of a cloud that is not drawn: the clouds are marched to 190 km, so far views (the island from 100-300 km, the
    // sea under the tactical plates) showed the repeating shadow mask without any cloud above it
    float phFar = phCloudD.w > 0.0 ? phCloudD.w : 190000.0;
    float phFade = 1.0 - smoothstep( 0.6 * phFar, phFar, length( vp ) );
    if ( phFade <= 0.0 ) return 1.0;
    vec3 wp = cameraPosition + vp * mat3( viewMatrix );
    float rise = phCloudB.z - wp.y;
    vec2 q = wp.xz + phCloudB.xy * max( rise, 0.0 );          // where the ray toward the light crosses the middle of the cloud layer
    vec4 w = texture2D( phCloudWeather, ( q - phCloudA.xy ) * phCloudA.z );
    float c = w.r;
    c += phCloudC.z * ( 1.0 - c ) * smoothstep( 0.75, 0.3, c );
    vec4 t = texture2D( phCloudTile, q * phCloudB.w - phCloudC.xy + ( w.a - 0.5 ) * phCloudD.x );
    float x = c * 5.0 - 1.0;                                    // the mask's channels hold cover 0.2, 0.4, 0.6, 0.8
    float tau = x < 0.0 ? t.r * ( x + 1.0 ) : ( x < 1.0 ? mix( t.r, t.g, x ) : ( x < 2.0 ? mix( t.g, t.b, x - 1.0 ) : mix( t.b, t.a, min( x - 2.0, 1.0 ) ) ) );
    return mix( 1.0, exp( - tau * phCloudC.w ), phCloudA.w * smoothstep( 0.0, phCloudD.y, rise ) * phFade );
  }
  // the smoke shadow (see smokeShadow above) and the light that reaches a fragment through cloud AND smoke
${GLSL_SMOKE_SHADOW}
  #define PH_CLOUD_SHADOW_HAS_SMOKE
  float phCloudShadow( vec3 vp ) { return phCloudShadowOnly( vp ) * phSmokeShadow( vp ); }
#endif`;

  // the hook itself: the directional (sun / moon) light of built-in materials.  If this three.js build words the
  // chunk differently nothing is patched and the scene simply has no cloud shadows.
  const DIR = 'getDirectionalLightInfo( directionalLight, directLight );';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if ( typeof chunk === 'string' && chunk.split( DIR ).length === 2 ) {
    THREE.ShaderChunk.lights_fragment_begin = chunk.replace( DIR, DIR + `
		#if defined( USE_FOG ) && defined( PH_CLOUD_SHADOW )
		directLight.color *= phCloudShadow( vFogViewPos );
		#endif` );
  }

  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  {
    vec4 phF = phFog( vFogViewPos );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, phF.rgb, phF.a );
  }
#endif`;
}

// ---------------------------------------------------------------------------------------
// GLSL boilerplate for custom ShaderMaterials (NOT RawShaderMaterial).
// Use them so custom shaders work with the logarithmic depth buffer, the global fog and
// both render paths (post-processing HDR target and direct-to-screen).
//
//   vertexShader:   `${VERT_PARS}  ...  void main(){ ...; vec4 mvPosition = modelViewMatrix * vec4(p,1.0);
//                      gl_Position = projectionMatrix * mvPosition;  ${VERT_END} }`
//   fragmentShader: `${FRAG_PARS}  ...  void main(){ ${FRAG_BEGIN} ...; gl_FragColor = vec4(col, a);  ${FRAG_END} }`
//   material:       new THREE.ShaderMaterial({ uniforms: app.makeUniforms({...}), fog: true, ... })
// ---------------------------------------------------------------------------------------
export const VERT_PARS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
`;
export const VERT_END = /* glsl */`
#include <logdepthbuf_vertex>
#include <fog_vertex>
`;
export const FRAG_PARS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
`;
export const FRAG_BEGIN = /* glsl */`
#include <logdepthbuf_fragment>
`;
export const FRAG_END = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
`;
/** Same as FRAG_END without fog (emissive / additive effects, sky). */
export const FRAG_END_NOFOG = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/**
 * Scene lighting for custom shaders, matching what built-in PBR materials receive.
 * All colours already include the 1/PI Lambert factor:  diffuse = albedo * phIrradiance(n).
 * Requires the shared uniforms from app.makeUniforms().
 */
export const GLSL_LIGHTING = /* glsl */`
#ifndef PH_LIGHTING
#define PH_LIGHTING
uniform vec3 uSunDir;        // world space, toward the sun
uniform vec3 uSunColor;      // sun radiance scale (x 1/PI)
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uAmbientSky;    // hemisphere ambient from above (x 1/PI)
uniform vec3 uAmbientGround; // hemisphere ambient from below (x 1/PI)
vec3 phAmbient( vec3 n ) { return mix( uAmbientGround, uAmbientSky, n.y * 0.5 + 0.5 ); }
vec3 phIrradiance( vec3 n ) {
  return uSunColor * max( dot( n, uSunDir ), 0.0 ) + uMoonColor * max( dot( n, uMoonDir ), 0.0 ) + phAmbient( n );
}
// wrap-lit variant for soft volumes (smoke, foliage, cloth): w in 0..1
vec3 phIrradianceWrap( vec3 n, float w ) {
  float s = max( ( dot( n, uSunDir ) + w ) / ( 1.0 + w ), 0.0 );
  float m = max( ( dot( n, uMoonDir ) + w ) / ( 1.0 + w ), 0.0 );
  return uSunColor * s + uMoonColor * m + phAmbient( n );
}
#endif
`;
