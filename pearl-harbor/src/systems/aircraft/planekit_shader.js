// Materials for the procedural aircraft: one MeshStandardMaterial program (patched through onBeforeCompile) shared by
// every type and level of detail, plus the hero glazing variant, the shadow-depth variant, the spinning-propeller
// disc and the far "speck" impostor.  Lights, shadows, environment reflections, log depth and the global fog all
// come from three.js' own chunks (ARCHITECTURE section 5).
//
// Per-vertex inputs   aA = (part, upper/lower field, line X, line Y)   aB = (shade, joint, visibility group, flag)
// Per-instance inputs iA = (scheme row, seed 0..1, visibility bit mask, wreck 0|1|2)
//                     iB = (gear, flap, brake, canopy)   iC = (hook, prop angle 0..1, aux, unused)
//                     iD = (code glyphs 1-4, code glyphs 5-8, second-line glyphs 1-4, marking bits)
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { GLSL_NOISE } from '../../core/noise.js';
import { MAX_JOINTS, PART } from './planekit.js';
import { buildPaletteTexture, buildGlyphTexture, packGlyphs, PAL_COL_PARAMS, PAL_COL_MOTTLE } from './planekit_atlas.js';
import { MARK_COLORS, INSIGNIA, COLORS } from './palette.js';

export const MAX_SLOTS = 12;
export const SLOT_KIND = { roundel: 1, text1: 2, text2: 3, const: 4, bands: 5, stripes: 6, rudder: 7 };
/** Marking bit layout of iD.w (see packMarks). */
export const MARK_BIT = { RUDDER: 15, RING: 16, NO_FUSE_ROUNDEL: 17, EDGE: 18 };

export function packMarks({ nat = 0, bands = 0, bandColor = 0, stripes = 0, stripeColor = 0, codeColor = 0, rudder = false, ring = false, noFuseRoundel = false, edge = false }) {
  return (nat & 3) | ((bands & 3) << 2) | ((bandColor & 7) << 4) | ((stripes & 3) << 7) | ((stripeColor & 7) << 9) | ((codeColor & 7) << 12)
    | (rudder ? 1 << 15 : 0) | (ring ? 1 << 16 : 0) | (noFuseRoundel ? 1 << 17 : 0) | (edge ? 1 << 18 : 0);
}

// ---------------------------------------------------------------------------------------------------------------
// shared uniforms (textures and colour tables are built once, on first use)
// ---------------------------------------------------------------------------------------------------------------
let shared = null;
export function sharedUniforms(app) {
  if (!shared) {
    const lin = (hex) => new THREE.Color(hex);
    shared = {
      uPal: { value: buildPaletteTexture() },
      uGlyph: { value: buildGlyphTexture() },
      uMarkCol: { value: MARK_COLORS.map(lin) },
      uInsig: { value: [lin(INSIGNIA.hinomaru), lin(INSIGNIA.usBlue), lin(INSIGNIA.usWhite), lin(INSIGNIA.usRed)] },
      uBurn: { value: [lin(COLORS.char), lin(COLORS.ash), lin(COLORS.scorchedMetal), lin(COLORS.rust)] },
      // stand-ins until an App is bound (models can then still be built and inspected without the app)
      uSkyZenith: { value: new THREE.Color(0.18, 0.36, 0.75) },
      uSkyHorizon: { value: new THREE.Color(0.62, 0.74, 0.86) },
      uAmbientGround: { value: new THREE.Color(0.08, 0.075, 0.065) },
      uAmbientSky: { value: new THREE.Color(0.17, 0.22, 0.3) },
      uSimTime: { value: 0 },
      uFine: { value: new THREE.Vector2(0.0006, 0.02) },
    };
  }
  if (app && !shared._bound) {
    shared._bound = true;
    for (const k of ['uSkyZenith', 'uSkyHorizon', 'uAmbientGround', 'uAmbientSky', 'uSimTime']) if (app.uniforms[k]) shared[k] = app.uniforms[k];
  }
  return shared;
}

/** Pack a type's marking slots (see README "Marking slots") into the three uniform arrays. */
export function packSlots(marks = []) {
  const A = [], B = [], C = [];
  for (let i = 0; i < MAX_SLOTS; i++) { A.push(new THREE.Vector4()); B.push(new THREE.Vector4()); C.push(new THREE.Vector4()); }
  if (marks.length > MAX_SLOTS) throw new Error('aircraft: too many marking slots');
  marks.forEach((m, i) => {
    const proj = { top: 0, bottom: 1, side: 2 }[m.proj];
    const side = { both: 0, left: 1, right: 2 }[m.side || 'both'];
    let mask = 0;
    for (const p of m.parts) mask |= 1 << p;
    const kind = SLOT_KIND[m.kind];
    const n = m.kind === 'const' ? m.text.length : (m.n ?? 0);
    A[i].set(kind, proj + 4 * side, mask, n);
    if (m.kind === 'roundel') B[i].set(m.c[0], m.c[1], m.r, m.r);
    else if (m.kind === 'bands') B[i].set(m.z, 0, m.w / 2, m.pitch ?? m.w * 1.9);
    else if (m.kind === 'stripes') B[i].set(m.y, m.below ?? m.y, m.h / 2, m.pitch ?? m.h * 2);
    else if (m.kind === 'rudder') B[i].set(m.zHinge, m.y0, m.zBlue, m.y1);
    else { const hh = m.h / 2; B[i].set(m.c[0], m.c[1], (n * m.h * (m.adv ?? 0.86)) / 2, hh); }
    if (m.kind === 'const') C[i].set(packGlyphs(m.text.slice(0, 4)), packGlyphs(m.text.slice(4, 8)), m.color ?? -1, m.offBit ?? 0);
    else C[i].set(0, 0, m.color ?? -1, m.offBit ?? 0);
  });
  return { uSlotA: { value: A }, uSlotB: { value: B }, uSlotC: { value: C }, uSlotN: { value: marks.length } };
}

// ---------------------------------------------------------------------------------------------------------------
// GLSL
// ---------------------------------------------------------------------------------------------------------------
const VERT_DECL = /* glsl */`
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
attribute vec4 iD;
uniform vec4 uJ[${MAX_JOINTS * 3}];
uniform vec4 uWreck;    // x belly drop, y wing-root half width, z burnt zone start, w break station
uniform vec3 uGround;   // parked attitude: height above ground = p.y * x + p.z * y + z
uniform vec2 uWreck2;   // x half span, y half undercarriage track
uniform vec2 uFine;     // x: metres per pixel at 1 m distance, y: largest pixel footprint (m) at which wires are still drawn
vec3 phRot( vec3 v, vec3 k, float a ) { float c = cos( a ), s = sin( a ); return v * c + cross( k, v ) * s + k * dot( k, v ) * ( 1.0 - c ); }
float phHash1( float n ) { return fract( sin( n * 12.9898 ) * 43758.5453 ); }
void phDeform( inout vec3 p, inout vec3 n ) {
  // visibility groups
  int g = int( aB.z + 0.5 );
  if ( g > 0 && ( ( int( iA.z + 0.5 ) >> ( g - 1 ) ) & 1 ) == 0 ) { p = vec3( 0.0 ); return; }
  // wires and other hair-thin details vanish beyond a few tens of metres instead of aliasing
  if ( aB.w > 1.5 ) {
    vec4 pv = modelViewMatrix * ( instanceMatrix * vec4( p, 1.0 ) );
    if ( - pv.z * uFine.x > uFine.y ) { p = vec3( 0.0 ); return; }
  }
  // joints (up to three levels of hierarchy)
  int j = int( aB.y + 0.5 );
  for ( int it = 0; it < 3; it ++ ) {
    if ( j <= 0 ) break;
    vec4 JA = uJ[ ( j - 1 ) * 3 ], JB = uJ[ ( j - 1 ) * 3 + 1 ], JC = uJ[ ( j - 1 ) * 3 + 2 ];
    int ch = int( JA.w + 0.5 );
    bool slide = ch >= 8;
    if ( slide ) ch -= 8;
    float cv = ch < 4 ? iB[ ch ] : iC[ ch - 4 ];
    float t = clamp( ( cv - JC.z ) / max( JC.w - JC.z, 1e-4 ), 0.0, 1.0 );
    float a = mix( JC.x, JC.y, t );
    if ( slide ) p += JB.xyz * a;
    else { p = JA.xyz + phRot( p - JA.xyz, JB.xyz, a ); n = phRot( n, JB.xyz, a ); }
    j = int( JB.w + 0.5 );
  }
  // wrecks (the instance is expected in its parked attitude)
  float mode = iA.w;
  if ( mode > 0.5 ) {
    float seed = iA.y * 97.0;
    vec3 up = vec3( 0.0, uGround.x, uGround.y );
    float h = dot( p.yz, uGround.xy ) + uGround.z;
    if ( mode < 1.5 ) {
      // burnt out: undercarriage gone, belly on the ground, centre section collapsed, wings and tail sagging
      float side = p.x > 0.0 ? 1.0 : 0.0;
      float ax = max( abs( p.x ) - uWreck.y, 0.0 );
      float sag = ax * mix( 0.06, 0.26, phHash1( seed * 7.0 + side ) );
      float c = smoothstep( uWreck.z - 0.5, uWreck.z + 0.4, p.z ) * ( 1.0 - smoothstep( uWreck.w - 0.2, uWreck.w + 0.9, p.z ) );
      c *= 1.0 - smoothstep( uWreck.y, uWreck.y * 3.0 + 1.0, abs( p.x ) );
      float h2 = h - uWreck.x;
      // the burnt-out centre section slumps into a low heap of ash and melted skin
      float heap = 0.05 + 0.16 * phHash1( floor( p.x * 1.7 ) * 3.0 + floor( p.z * 1.7 ) * 11.0 + seed ) + 0.1 * max( h2, 0.0 );
      h2 = mix( h2, min( h2, heap ), smoothstep( 0.15, 0.75, c ) );
      h2 -= sag;
      h2 -= max( p.z - uWreck.w, 0.0 ) * mix( 0.02, 0.16, phHash1( seed * 3.0 ) );
      h2 = max( h2, 0.03 + 0.06 * phHash1( floor( p.x * 2.5 ) + floor( p.z * 2.5 ) * 7.0 + seed ) );
      p += up * ( h2 - h );
      n = normalize( mix( n, up * sign( dot( n, up ) + 1e-4 ), 0.35 * c ) );
    } else {
      // broken ("destroyed"): one undercarriage leg has collapsed, so the aircraft lies on that wing tip; the rear
      // fuselage has separated behind the wing and lies skewed on the ground
      if ( p.z > uWreck.w ) {
        float sgn = phHash1( seed * 9.0 ) > 0.5 ? 1.0 : - 1.0;
        float yaw = mix( 0.12, 0.42, phHash1( seed * 5.0 ) ) * sgn;
        float roll = mix( 0.15, 0.55, phHash1( seed * 11.0 ) ) * sgn;
        vec3 pivot = vec3( 0.0, 0.0, uWreck.w );
        vec3 d = p - pivot;
        d = phRot( d, vec3( 0.0, 0.0, 1.0 ), roll ); d = phRot( d, vec3( 0.0, 1.0, 0.0 ), yaw );
        n = phRot( phRot( n, vec3( 0.0, 0.0, 1.0 ), roll ), vec3( 0.0, 1.0, 0.0 ), yaw );
        p = pivot + d + vec3( 0.25 * sgn, 0.0, 0.45 );
        float hh = dot( p.yz, uGround.xy ) + uGround.z - uWreck.x;
        p += up * ( max( hh, 0.03 ) - ( hh + uWreck.x ) );
      } else if ( mode < 2.5 ) {
        float sg2 = phHash1( seed * 13.0 ) > 0.5 ? 1.0 : - 1.0;
        float a2 = atan( ( uGround.z * 0.9 + 0.05 * uWreck2.x ) / ( uWreck2.x + uWreck2.y ) ) * mix( 0.8, 1.0, phHash1( seed * 17.0 ) );
        vec2 foot = vec2( - sg2 * uWreck2.y, - uGround.z / max( uGround.x, 0.5 ) );      // where the leg that still stands meets the ground
        vec3 d = vec3( p.xy - foot, 0.0 );
        d = phRot( d, vec3( 0.0, 0.0, 1.0 ), - sg2 * a2 );
        n = phRot( n, vec3( 0.0, 0.0, 1.0 ), - sg2 * a2 );
        p.xy = foot + d.xy;
        float hh = dot( p.yz, uGround.xy ) + uGround.z;
        p += up * ( max( hh, 0.03 ) - hh );
      }
    }
  }
}
`;

const VERT_PARS_MAIN = /* glsl */`
${VERT_DECL}
varying vec4 vA;
varying vec3 vRest;
varying vec3 vRestN;
varying vec2 vSh;
flat varying vec4 vIA;
flat varying vec4 vID;
`;
const VERT_NORMAL = /* glsl */`
vec3 objectNormal = vec3( normal );
vec3 phP = vec3( position );
phDeform( phP, objectNormal );
vA = aA; vRest = position; vRestN = normal; vSh = aB.xw; vIA = iA; vID = iD;
`;
const VERT_BEGIN = /* glsl */`
vec3 transformed = phP;
`;

const FRAG_PARS_MAIN = /* glsl */`
${GLSL_NOISE}
uniform sampler2D uPal;
uniform sampler2D uGlyph;
uniform vec4 uSlotA[${MAX_SLOTS}];
uniform vec4 uSlotB[${MAX_SLOTS}];
uniform vec4 uSlotC[${MAX_SLOTS}];
uniform int uSlotN;
uniform vec3 uMarkCol[8];
uniform vec3 uInsig[4];
uniform vec3 uBurn[4];
uniform vec4 uWreck;
uniform vec3 uPanel;
uniform vec4 uExh;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uAmbientGround;
uniform vec3 uAmbientSky;
varying vec4 vA;
varying vec3 vRest;
varying vec3 vRestN;
varying vec2 vSh;
flat varying vec4 vIA;
flat varying vec4 vID;

float phLine( float f, float target ) { float d = abs( f - target ) / max( fwidth( f ), 1e-6 ); return 1.0 - smoothstep( 0.6, 1.5, d ); }
// line of half-width w pixels (canopy frames keep their true width close up)
float phLineW( float f, float target, float w ) { float d = abs( f - target ) / max( fwidth( f ), 1e-6 ); return 1.0 - smoothstep( w - 0.5, w + 0.6, d ); }
float phPeriodic( float f ) { float d = abs( fract( f + 0.5 ) - 0.5 ) / max( fwidth( f ), 1e-6 ); return 1.0 - smoothstep( 0.6, 1.5, d ); }
// signed distance to a regular five-pointed star of outer radius 1, one point up (after Inigo Quilez)
float phStar( vec2 p ) {
  const vec2 k1 = vec2( 0.809016994375, - 0.587785252292 );
  const vec2 k2 = vec2( - 0.809016994375, - 0.587785252292 );
  p.x = abs( p.x );
  p -= 2.0 * max( dot( k1, p ), 0.0 ) * k1;
  p -= 2.0 * max( dot( k2, p ), 0.0 ) * k2;
  p.x = abs( p.x );
  p.y -= 1.0;
  vec2 ba = 0.381966 * vec2( 0.587785252292, 0.809016994375 ) - vec2( 0.0, 1.0 );
  float h = clamp( dot( p, ba ) / dot( ba, ba ), 0.0, 1.0 );
  return length( p - ba * h ) * sign( p.y * ba.x - p.x * ba.y );
}
int phGlyphAt( float packed, int i ) { return ( int( packed + 0.5 ) >> ( 6 * i ) ) & 63; }
// coverage of a line of block lettering; q in -1..1 over the text rectangle
float phText( vec2 q, float n, float codeA, float codeB ) {
  float uu = ( q.x * 0.5 + 0.5 ) * n;
  int ci = int( floor( uu ) );
  int g = ci < 4 ? phGlyphAt( codeA, ci ) : phGlyphAt( codeB, ci - 4 );
  if ( g == 0 ) return 0.0;
  vec2 px = vec2( 12.0 + fract( uu ) * 40.0, 8.0 + ( q.y * 0.5 + 0.5 ) * 48.0 );
  vec2 cell = vec2( float( g % 8 ), float( g / 8 ) ) * 64.0;
  float sd = texture2D( uGlyph, ( cell + px ) / 512.0 ).r;
  float tpp = fwidth( q.y ) * 24.0;                       // atlas texels per screen pixel
  float w = clamp( tpp * 0.047, 0.004, 0.5 );
  float a = smoothstep( 0.5 - w, 0.5 + w, sd );
  return mix( a, 0.3, smoothstep( 5.0, 12.0, tpp ) );     // dissolve to its mean coverage when it gets tiny
}
vec3 phSkyReflect( vec3 dirW, float rough ) {
  float up = clamp( dirW.y, - 1.0, 1.0 );
  // stand-in radiance, kept below the level of sunlit surfaces
  vec3 sky = mix( uSkyHorizon, uSkyZenith, pow( max( up, 0.0 ), 0.55 ) ) * 0.5;
  vec3 gnd = mix( uSkyHorizon * 0.3, uAmbientGround * 3.14159 * 0.6, smoothstep( 0.0, 0.3, - up ) );
  vec3 c = mix( sky, gnd, smoothstep( 0.04, - 0.04, up ) );
  vec3 avg = ( uSkyHorizon + uSkyZenith ) * 0.2 + gnd * 0.3;
  return mix( c, avg, rough * rough );
}

float phAlpha;
float phFrameA;
void phPaint( out vec3 albedo, out float rough, out float metal ) {
  int part = int( vA.x + 0.5 );
  int row = int( vIA.x + 0.5 ) * 3;
  vec4 cU = texelFetch( uPal, ivec2( part, row ), 0 );
  vec4 cL = texelFetch( uPal, ivec2( part, row + 1 ), 0 );
  vec4 pm = texelFetch( uPal, ivec2( part, row + 2 ), 0 );
  vec4 sp = texelFetch( uPal, ivec2( ${PAL_COL_PARAMS}, row ), 0 );       // wear, dirt, soft, mottle strength
  float seed = vIA.y * 53.0;
  vec3 rp = vRest;
  float pxm = length( fwidth( rp ) ) * 0.7 + 1e-5;                        // metres per pixel
  bool camo = part <= ${PART.COWL} || part == ${PART.FLOAT} || part == ${PART.PERF} || part == ${PART.FABRIC};
  float n1 = phFbm3( rp * 1.6 + seed );
  float upv = vA.y + ( camo ? ( n1 - 0.5 ) * 0.10 * sp.z : 0.0 );
  float e = max( fwidth( vA.y ) * 0.75, 0.012 * sp.z ) + 1e-4;
  float isUp = smoothstep( 0.5 - e, 0.5 + e, upv );
  albedo = mix( cL.rgb, cU.rgb, isUp );
  rough = mix( pm.z, pm.x, isUp );
  metal = mix( pm.w, pm.y, isUp );
  phAlpha = 1.0;
  phFrameA = 0.0;
  float decal = 0.0;

  if ( camo ) {
    // blotches of a second upper colour
    bool paintTop = part != ${PART.COWL} && part != ${PART.ANTIGLARE};
    if ( sp.w > 0.0 && paintTop ) {
      vec3 mot = texelFetch( uPal, ivec2( ${PAL_COL_MOTTLE}, row ), 0 ).rgb;
      float mm = smoothstep( 0.5, 0.56, phFbm3( rp * vec3( 0.75, 0.9, 0.75 ) + seed + 7.3 ) ) * isUp;
      albedo = mix( albedo, mot, mm * 0.92 );
    }
    // thin, chipped field-applied paint showing the finish underneath
    if ( sp.x > 0.0 && paintTop ) {
      // wear concentrates where crews walk and along leading edges; elsewhere only scattered scuffs
      float area = smoothstep( 0.35, 0.75, phFbm3( rp * vec3( 0.9, 0.9, 0.5 ) + seed * 3.1 ) );
      float fleck = phNoise3( rp * vec3( 26.0, 26.0, 9.0 ) + seed ) * 0.65 + phNoise3( rp * 60.0 ) * 0.35;
      float thr = 0.9 - sp.x * 2.2 * area;
      float chip = smoothstep( thr, thr + 0.03, fleck ) * isUp * clamp( 0.02 / pxm, 0.0, 1.0 );
      albedo = mix( albedo, cL.rgb * 0.75, chip ); rough = mix( rough, 0.5, chip ); metal = mix( metal, pm.w * 0.6, chip );
      albedo *= 1.0 - 0.25 * area * sp.x * 4.0 * isUp * ( 1.0 - chip ) * ( n1 - 0.3 );      // thin, uneven coat
    }

    // ---- markings -------------------------------------------------------------------------------------
    int marks = int( vID.w + 0.5 );
    int nat = marks & 3;
    bool edged = ( ( marks >> ${MARK_BIT.EDGE} ) & 1 ) == 1;
    vec3 gn = normalize( vRestN ) * ( gl_FrontFacing ? 1.0 : - 1.0 );
    for ( int i = 0; i < uSlotN; i ++ ) {
      vec4 SA = uSlotA[ i ];
      if ( ( ( int( SA.z + 0.5 ) >> part ) & 1 ) == 0 ) continue;
      vec4 SB = uSlotB[ i ], SC = uSlotC[ i ];
      int offBit = int( SC.w + 0.5 );
      if ( offBit > 0 && ( ( marks >> offBit ) & 1 ) == 1 ) continue;
      int kind = int( SA.x + 0.5 ), pj = int( SA.y + 0.5 );
      int proj = pj & 3, sm = pj >> 2;
      if ( sm == 1 && rp.x > 0.0 ) continue;
      if ( sm == 2 && rp.x < 0.0 ) continue;
      if ( kind == ${SLOT_KIND.bands} ) {
        int nb = ( marks >> 2 ) & 3;
        for ( int b = 0; b < nb; b ++ ) {
          float zc = SB.x + ( float( b ) - float( nb - 1 ) * 0.5 ) * SB.w;
          float a = 1.0 - smoothstep( SB.z - pxm, SB.z + pxm, abs( rp.z - zc ) );
          if ( edged ) { float ae = ( 1.0 - smoothstep( SB.z + 0.028 - pxm, SB.z + 0.028 + pxm, abs( rp.z - zc ) ) ) * clamp( 0.05 / pxm, 0.0, 1.0 ); albedo = mix( albedo, uMarkCol[ 0 ], ae ); decal = max( decal, ae ); }
          albedo = mix( albedo, uMarkCol[ ( marks >> 4 ) & 7 ], a ); decal = max( decal, a );
        }
        continue;
      }
      if ( kind == ${SLOT_KIND.stripes} ) {
        int ns = ( marks >> 7 ) & 3;
        for ( int b = 0; b < ns; b ++ ) {
          float yc = b < 2 ? SB.x + float( b ) * SB.w : SB.y;
          float a = 1.0 - smoothstep( SB.z - pxm, SB.z + pxm, abs( rp.y - yc ) );
          if ( edged ) { float ae = ( 1.0 - smoothstep( SB.z + 0.02 - pxm, SB.z + 0.02 + pxm, abs( rp.y - yc ) ) ) * clamp( 0.04 / pxm, 0.0, 1.0 ); albedo = mix( albedo, uMarkCol[ 0 ], ae ); decal = max( decal, ae ); }
          albedo = mix( albedo, uMarkCol[ ( marks >> 9 ) & 7 ], a ); decal = max( decal, a );
        }
        continue;
      }
      if ( kind == ${SLOT_KIND.rudder} ) {
        if ( ( ( marks >> ${MARK_BIT.RUDDER} ) & 1 ) == 0 || rp.z < SB.x ) continue;
        float t = ( rp.y - SB.y ) / ( SB.w - SB.y );
        vec3 c = rp.z < SB.z ? uInsig[ 1 ] : ( mod( floor( t * 13.0 ), 2.0 ) < 0.5 ? uInsig[ 3 ] : uInsig[ 2 ] );
        albedo = c; decal = 1.0; metal = 0.0; rough = 0.6;
        continue;
      }
      // projected rectangles
      vec2 d;
      if ( proj == 2 ) {
        if ( abs( gn.x ) < 0.18 ) continue;
        d = vec2( ( rp.z - SB.x ) * ( rp.x < 0.0 ? 1.0 : - 1.0 ), rp.y - SB.y );
      } else {
        bool top = proj == 0;
        bool upSide = ( part == ${PART.WING} || part == ${PART.TAILH} ) ? vA.y > 0.5 : gn.y > 0.0;
        if ( top != upSide ) continue;
        float xx = sm == 0 ? abs( rp.x ) : rp.x;
        d = vec2( ( xx - SB.x ) * ( top ? 1.0 : - 1.0 ), - ( rp.z - SB.y ) );
      }
      vec2 q = d / SB.zw;
      if ( abs( q.x ) > 1.15 || abs( q.y ) > 1.15 ) continue;
      if ( kind == ${SLOT_KIND.roundel} ) {
        if ( nat == 0 ) continue;
        float aa = pxm / SB.z;
        float r = length( q );
        float disc = 1.0 - smoothstep( 1.0 - aa, 1.0 + aa, r );
        if ( nat == 1 ) {
          if ( ( ( marks >> ${MARK_BIT.RING} ) & 1 ) == 1 ) { float ring = 1.0 - smoothstep( 1.09 - aa, 1.09 + aa, r ); albedo = mix( albedo, uMarkCol[ 2 ], ring ); decal = max( decal, ring ); }
          albedo = mix( albedo, uInsig[ 0 ], disc );
        } else {
          vec3 c = uInsig[ 1 ];
          c = mix( c, uInsig[ 2 ], 1.0 - smoothstep( - aa, aa, phStar( q ) ) );
          c = mix( c, uInsig[ 3 ], 1.0 - smoothstep( 0.381966 - aa, 0.381966 + aa, r ) );
          albedo = mix( albedo, c, disc );
        }
        decal = max( decal, disc );
      } else {
        if ( abs( q.x ) > 1.0 || abs( q.y ) > 1.0 ) continue;
        float a;
        if ( kind == ${SLOT_KIND.text1} ) a = phText( q, SA.w, vID.x, vID.y );
        else if ( kind == ${SLOT_KIND.text2} ) a = phText( q, SA.w, vID.z, 0.0 );
        else a = phText( q, SA.w, SC.x, SC.y );
        int ci = SC.z < - 0.5 ? ( marks >> 12 ) & 7 : int( SC.z + 0.5 );
        albedo = mix( albedo, uMarkCol[ ci ], a ); decal = max( decal, a );
      }
    }
    rough = mix( rough, 0.6, decal ); metal *= 1.0 - decal;
    // tonal variation, grime
    float n2 = phNoise3( rp * 9.0 + seed * 1.3 );
    albedo *= 1.0 + ( ( n1 - 0.5 ) * 0.5 + ( n2 - 0.5 ) * 0.16 ) * sp.y;
    rough = clamp( rough + ( n1 - 0.5 ) * 0.25 * sp.y, 0.05, 1.0 );
  }

  // r7: exhaust staining - soot and lead streaks from the stubs of a radial back along the lower fuselage sides (single-engine
  // types; uExh = one stub in model space, w = strength); widening and fading aft, streaky, matte
  if ( uExh.w > 0.0 && ( part == ${PART.FUSE} || part == ${PART.ANTIGLARE} ) ) {
    // a band over the lower fuselage side from just below the stub to about half a metre above it, widening aft, on the
    // sides only (the narrow height band of the first version lay on the curve of the belly and was not seen from the side)
    float dz = rp.z - uExh.z, dzp = max( dz, 0.0 );
    float sideN = smoothstep( 0.5, 0.9, abs( rp.x ) / max( abs( uExh.x ), 0.2 ) );
    float band = 1.0 - smoothstep( 0.18 + 0.06 * dzp, 0.42 + 0.1 * dzp, abs( rp.y - ( uExh.y + 0.14 + 0.05 * dzp ) ) );
    float st = smoothstep( -0.05, 0.25, dz ) * exp( - dzp / 2.4 ) * sideN * band;
    st *= 0.55 + 0.9 * phNoise3( vec3( rp.x * 2.0, rp.y * 18.0, rp.z * 1.2 ) + seed );
    st = clamp( st * uExh.w, 0.0, 1.0 );
    albedo = mix( albedo, albedo * vec3( 0.36, 0.34, 0.33 ), st ); rough = mix( rough, 0.92, st * 0.7 ); metal *= 1.0 - st * 0.6;
  }

  // ---- panel and control-surface lines -------------------------------------------------------------------
  float sx = max( phLine( vA.z, 1.0 ), phLine( vA.w, 1.0 ) );
  float wk = max( phLine( vA.z, 2.0 ), phLine( vA.w, 2.0 ) );
  // ribs / frames at a regular pitch: across the span on wings and tailplanes, along the fuselage, up the fin
  if ( part == ${PART.WING} || part == ${PART.TAILH} || part == ${PART.FABRIC} ) wk = max( wk, phPeriodic( rp.x / uPanel.x ) );
  else if ( part == ${PART.FUSE} || part == ${PART.FLOAT} ) wk = max( wk, phPeriodic( rp.z / uPanel.z ) );
  else if ( part == ${PART.FIN} ) wk = max( wk, phPeriodic( rp.y / uPanel.y ) );
  if ( part == ${PART.GLASS} ) {
    vec3 fr = texelFetch( uPal, ivec2( ${PART.FRAME}, row ), 0 ).rgb;
    float fw = clamp( 0.021 / pxm, 0.75, 8.0 );
    // frames: line field value 1 (and 2 along the canopy); a field that is constant over a panel is not a line
    float gz = step( 2e-5, fwidth( vA.z ) ), gw = step( 2e-5, fwidth( vA.w ) );
    float a = max( phLineW( vA.z, 1.0, fw ) * gz, max( phLineW( vA.w, 1.0, fw ), phLineW( vA.w, 2.0, fw ) ) * gw ) * clamp( 0.09 / pxm, 0.0, 1.0 );
    albedo = mix( albedo, fr, a ); rough = mix( rough, 0.6, a ); phFrameA = a;
  } else {
    float dark = max( sx * clamp( 0.016 / pxm, 0.0, 1.0 ) * 0.78, wk * clamp( 0.006 / pxm, 0.0, 1.0 ) * 0.5 );
    albedo *= 1.0 - dark * ( 1.0 - decal * 0.5 );
  }
  albedo *= vSh.x;

  // perforated dive flaps
  if ( part == ${PART.PERF} ) {
    if ( vSh.y > 0.5 ) { albedo = uInsig[ 3 ] * 0.9; metal = 0.0; rough = 0.6; }
    vec2 gq = fract( rp.xz / 0.082 ) - 0.5;
    float hole = 1.0 - smoothstep( 0.27, 0.33, length( gq ) );
    if ( pxm < 0.03 ) { if ( hole > 0.5 ) discard; } else albedo *= 1.0 - 0.3 * hole;
  }

  // ---- burnt-out / broken wrecks ---------------------------------------------------------------------------
  float wreck = vIA.w;
  if ( wreck > 0.5 ) {
    float nb = phFbm3( rp * 1.25 + seed * 5.0 );
    float nf = phNoise3( rp * 5.0 + seed * 2.0 );
    float burn;
    if ( wreck < 1.5 ) {
      float cz = ( uWreck.z + uWreck.w ) * 0.5, hz = ( uWreck.w - uWreck.z ) * 0.5 + 1.0;
      float core = 1.0 - smoothstep( 0.5, 1.5, length( vec2( ( rp.z - cz ) / hz, rp.x / ( uWreck.y * 2.5 + 2.0 ) ) ) );
      burn = clamp( core * 1.7 + ( nb - 0.5 ) * 1.5, 0.0, 1.0 );
      bool skin = part <= ${PART.ANTIGLARE} || ( part >= ${PART.GLASS} && part <= ${PART.HEAD} ) || part == ${PART.FABRIC} || part == ${PART.SKIN};
      if ( skin && core * 0.95 + ( nf - 0.5 ) * 1.0 + ( nb - 0.5 ) * 0.9 > 1.02 ) discard;      // skin burnt through
      if ( part == ${PART.GLASS} && burn > 0.25 ) discard;
    } else {
      // 2: scorched at the break;  3: burnt in two - the fire ate the fuselage from the break aft and forward to the wing
      float reach = wreck > 2.5 ? ( rp.z > uWreck.w ? 4.5 : 2.2 ) : 1.6;
      burn = clamp( ( 1.0 - smoothstep( 0.0, reach, abs( rp.z - uWreck.w ) ) ) * 1.3 + ( nb - 0.55 ) * 1.2, 0.0, 1.0 );
      if ( wreck > 2.5 && part <= ${PART.FIN} && abs( rp.x ) < uWreck.y * 1.6 && ( 1.0 - smoothstep( 0.0, reach * 0.55, abs( rp.z - uWreck.w ) ) ) + ( nf - 0.5 ) * 0.9 > 0.62 ) discard;
      if ( abs( rp.z - uWreck.w ) < 0.12 + 0.25 * nf && part <= ${PART.FIN} ) discard;            // ragged edge of the break
    }
    vec3 ashc = mix( uBurn[ 0 ], uBurn[ 1 ], smoothstep( 0.45, 0.7, nf ) * 0.7 );
    ashc = mix( ashc, uBurn[ 3 ], smoothstep( 0.6, 0.8, phNoise3( rp * 2.3 + seed ) ) * 0.5 );
    float edge = smoothstep( 0.25, 0.6, burn ) * ( 1.0 - smoothstep( 0.6, 0.95, burn ) );
    albedo = mix( albedo, ashc, smoothstep( 0.3, 0.75, burn ) );
    albedo = mix( albedo, uBurn[ 2 ], edge * 0.35 * ( 1.0 - metal ) );
    albedo *= 1.0 - 0.35 * smoothstep( 0.05, 0.4, burn ) * ( 1.0 - smoothstep( 0.4, 0.8, burn ) );   // soot halo
    rough = mix( rough, 0.95, smoothstep( 0.2, 0.6, burn ) );
    metal *= 1.0 - smoothstep( 0.2, 0.6, burn );
  }
}
`;

const FRAG_COLOR = /* glsl */`
vec3 phAlbedo; float phRough, phMetal;
phPaint( phAlbedo, phRough, phMetal );
diffuseColor.rgb = phAlbedo;
`;
const FRAG_ENV_FALLBACK = /* glsl */`
#include <lights_fragment_maps>
{
  // Under surfaces see the bright horizon band and the sunlit ground / sea / apron around them: a fill the two-colour
  // hemisphere light does not give (without it the pale underside of an aircraft overhead renders almost black).
  vec3 phNw = inverseTransformDirection( geometryNormal, viewMatrix );
  vec3 phSkyA = uAmbientSky * 3.14159;
  irradiance += mix( phSkyA, vec3( dot( phSkyA, vec3( 0.2126, 0.7152, 0.0722 ) ) ) * vec3( 1.04, 1.0, 0.9 ), 0.85 ) * 0.0 * saturate( - phNw.y * 1.4 );   // local fill 0.34 -> 0 (lighting round 2: the sky's ground bounce + cloud light now light undersides for every material)
}
#ifndef USE_ENVMAP
{
  vec3 phRv = reflect( - geometryViewDir, geometryNormal );
  phRv = normalize( mix( phRv, geometryNormal, material.roughness * material.roughness ) );
  radiance += phSkyReflect( inverseTransformDirection( phRv, viewMatrix ), material.roughness );
}
#endif
`;
const FRAG_GLASS_ALPHA = /* glsl */`
#ifdef PH_GLASS
{
  float phF = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
  diffuseColor.a = clamp( max( 0.26 + 0.6 * phF + dot( totalSpecular, vec3( 0.3333 ) ) * 1.6, phFrameA ), 0.0, 1.0 );
}
#endif
#include <opaque_fragment>
`;

function patchVertex(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_PARS_MAIN}`)
    .replace('#include <beginnormal_vertex>', VERT_NORMAL)
    .replace('#include <begin_vertex>', VERT_BEGIN);
}
function patchFragment(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAG_PARS_MAIN}`)
    .replace('#include <color_fragment>', FRAG_COLOR)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = phRough;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = phMetal;')
    .replace('#include <lights_fragment_maps>', FRAG_ENV_FALLBACK)
    .replace('#include <opaque_fragment>', FRAG_GLASS_ALPHA);
}
// NOTE: these are plain functions (not closures) so that every per-type material hashes to the same program.
function onCompileBody(shader) { Object.assign(shader.uniforms, this.userData.u); patchVertex(shader); patchFragment(shader); }
function onCompileDepth(shader) {
  Object.assign(shader.uniforms, this.userData.u);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_DECL}`)
    .replace('#include <begin_vertex>', 'vec3 transformed = vec3( position ); vec3 phN = vec3( 0.0, 1.0, 0.0 ); phDeform( transformed, phN );');
}

/**
 * Materials for one aircraft type.
 * @param built   result of Kit.finish() for any level of detail of the type (joints are identical across levels)
 * @param info    { marks: slot list, wreck: { drop, rootX, zA, zB }, ground: { y, pitch } }
 * @returns { body, glass, depth }   (glass: transparent hero glazing; depth: customDepthMaterial for shadows)
 */
export function makeTypeMaterials(app, built, info) {
  const sh = sharedUniforms(app);
  const g = info.ground || { y: 1.5, pitch: 0 };
  const th = (g.pitch * Math.PI) / 180;
  const jv = [];
  for (let i = 0; i < MAX_JOINTS * 3; i++) jv.push(new THREE.Vector4(built.joints[i * 4], built.joints[i * 4 + 1], built.joints[i * 4 + 2], built.joints[i * 4 + 3]));
  const w = info.wreck;
  const u = {
    ...sh,
    ...packSlots(info.marks),
    uJ: { value: jv },
    uWreck: { value: new THREE.Vector4(w.drop, w.rootX, w.zA, w.zB) },
    uWreck2: { value: new THREE.Vector2(w.halfSpan ?? 6, w.halfTrack ?? 1.5) },
    uGround: { value: new THREE.Vector3(Math.cos(th), -Math.sin(th), g.y) },
    uPanel: { value: new THREE.Vector3(...(info.panel || [0.6, 0.42, 0.52])) },
    uExh: { value: new THREE.Vector4(...(info.exh || [0, 0, 0, 0])) },   // r7: exhaust stain source (model space, strength)
  };
  delete u._bound;
  const body = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
  body.userData.u = u;
  body.onBeforeCompile = onCompileBody;
  body.name = 'aircraft';
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false });   // r7: DoubleSide - frames and glass seen from inside the cockpit (g2-17)
  glass.userData.u = u;
  glass.defines = { PH_GLASS: 1 };
  glass.onBeforeCompile = onCompileBody;
  glass.name = 'aircraft-glass';
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.userData.u = u;
  depth.onBeforeCompile = onCompileDepth;
  return { body, glass, depth, uniforms: u };
}

// ---------------------------------------------------------------------------------------------------------------
// Spinning propeller discs: one instanced quad per running engine, all types in one draw call.
//   instanceMatrix = the aircraft's matrix;  iHub = (hub xyz in model space, radius);  iTint = (rgb, opacity);  iTip = (rgb, blades)
// ---------------------------------------------------------------------------------------------------------------
export function makePropDiscMaterial(app) {
  return new THREE.ShaderMaterial({
    name: 'aircraft-prop-disc', fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: app.makeUniforms({}),
    vertexShader: /* glsl */`${VERT_PARS}
      attribute vec4 iHub; attribute vec4 iTint; attribute vec4 iTip;
      varying vec2 vQ; varying vec4 vTint; varying vec4 vTip; varying vec3 vNw; varying vec3 vPw;
      void main() {
        vQ = position.xy; vTint = iTint; vTip = iTip;
        vec4 wp = modelMatrix * instanceMatrix * vec4( iHub.xyz + vec3( position.xy * iHub.w, 0.0 ), 1.0 );
        vNw = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * vec3( 0.0, 0.0, - 1.0 ) );
        vPw = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        ${VERT_END}
      }`,
    fragmentShader: /* glsl */`${FRAG_PARS} ${GLSL_LIGHTING}
      uniform float uSimTime;
      varying vec2 vQ; varying vec4 vTint; varying vec4 vTip; varying vec3 vNw; varying vec3 vPw;
      void main() {
        ${FRAG_BEGIN}
        float r = length( vQ );
        if ( r > 1.0 ) discard;
        float nb = floor( vTip.w + 0.01 );
        bool darkBack = fract( vTip.w ) > 0.25;
        // blurred blade: fraction of the circumference swept by the blade at this radius (round shank at the
        // root, widest near 60 % radius, narrowing to the tip) - a film frame shows a faint veil, not a plate
        float chord = mix( 0.06, 0.19, smoothstep( 0.14, 0.52, r ) ) * ( 1.0 - smoothstep( 0.78, 1.0, r ) * 0.6 );
        float cov = clamp( nb * chord / ( 6.2832 * max( r, 0.14 ) ), 0.0, 1.0 );
        // stroboscopic blade ghosts, as a film camera records them
        float ang = atan( vQ.y, vQ.x ) + uSimTime * 9.0 + vTint.r * 40.0;
        float ghost = pow( abs( cos( ang * nb * 0.5 ) ), 14.0 );
        // a faint uniform veil (long exposure) plus soft blade ghosts (what a 1/200 s shutter leaves of each blade)
        float a = ( cov * 0.55 + ghost * 0.36 * smoothstep( 0.1, 0.24, r ) * ( 1.0 - smoothstep( 0.9, 1.0, r ) * 0.5 ) ) * vTint.a;
        a *= 1.0 - smoothstep( 0.95, 1.0, r );
        vec3 n = normalize( vNw );
        vec3 v = normalize( cameraPosition - vPw );
        float facing = dot( n, v );
        vec3 base = vTint.rgb;
        // Japanese naval propellers: polished faces, backs painted dark against glare
        if ( darkBack && facing < 0.0 ) base = vec3( 0.045, 0.035, 0.03 );
        vec3 col = mix( base, vTip.rgb, smoothstep( 0.9, 0.925, r ) * ( 1.0 - smoothstep( 0.955, 0.98, r ) ) );
        if ( facing < 0.0 ) n = - n;
        vec3 lit = col * phIrradianceWrap( n, 0.5 );
        // sun flash on the disc (polished faces only)
        float fl = pow( max( dot( reflect( - uSunDir, n ), v ), 0.0 ), 90.0 ) * ( darkBack && facing < 0.0 ? 0.15 : 1.0 );
        lit += uSunColor * 3.14159 * fl * 0.35;
        a = clamp( a + fl * cov * 1.5, 0.0, 0.62 );
        gl_FragColor = vec4( lit, a );
        ${FRAG_END}
      }`,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Far specks: aircraft too small for geometry are drawn as a tiny oriented cross (wing bar + fuselage bar), so a
// distant formation still banks and turns correctly.  One draw call.
//   iPos (xyz relative to the mesh, alpha)   iRight (half-span vector, unused)   iFwd (half-length vector, unused)   iCol (rgb)
// ---------------------------------------------------------------------------------------------------------------
/** r7: share of the height fog a far speck takes when it is seen against the sky (1 = full fog, as before). */
export const SPECK_SKY_FOG = 0.62;
export function makeSpeckMaterial(app) {
  return new THREE.ShaderMaterial({
    name: 'aircraft-speck', fog: true, transparent: true, depthWrite: true, side: THREE.DoubleSide,   // depth is written so that the cloud composite and smoke sort against specks like against geometry;     // the screen-space basis is mirrored when seen from below
    uniforms: app.makeUniforms({}),
    vertexShader: /* glsl */`${VERT_PARS}
      attribute vec4 iPos; attribute vec3 iRight; attribute vec3 iFwd; attribute vec3 iCol;
      uniform vec2 uResolution;
      varying vec2 vQ; varying vec4 vCol; varying vec2 vHalf;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4( iPos.xyz, 1.0 );
        vec4 pc = projectionMatrix * mvPosition;
        vec4 pr = projectionMatrix * ( modelViewMatrix * vec4( iPos.xyz + iRight, 1.0 ) );
        vec4 pf = projectionMatrix * ( modelViewMatrix * vec4( iPos.xyz + iFwd, 1.0 ) );
        vec2 hr = uResolution * 0.5;
        vec2 dR = ( pr.xy / pr.w - pc.xy / pc.w ) * hr, dF = ( pf.xy / pf.w - pc.xy / pc.w ) * hr;   // pixels
        float lR = length( dR ), lF = length( dF );
        const float MINH = 1.0;   // r7: 0.8 -> 1.0 px half size
        vec2 uR = lR > 1e-3 ? dR / lR : ( lF > 1e-3 ? vec2( - dF.y, dF.x ) / lF : vec2( 1.0, 0.0 ) );
        vec2 uF = lF > 1e-3 ? dF / lF : vec2( - uR.y, uR.x );
        // keep the two bars from collapsing onto one another
        if ( abs( dot( uR, uF ) ) > 0.97 ) uF = vec2( - uR.y, uR.x );
        float hR = max( lR, MINH ), hF = max( lF, MINH );
        vec2 off = uR * position.x * hR + uF * position.y * hF;
        gl_Position = pc;
        gl_Position.xy += off / hr * pc.w;
        vQ = position.xy; vHalf = vec2( hR, hF );
        float cover = clamp( ( lR + 0.3 ) / MINH, 0.0, 1.0 ) * clamp( ( max( lF, lR * 0.2 ) + 0.3 ) / MINH, 0.3, 1.0 );
        vCol = vec4( iCol, iPos.w * cover );
        ${VERT_END}
      }`,
    fragmentShader: /* glsl */`${FRAG_PARS} ${GLSL_LIGHTING}
      varying vec2 vQ; varying vec4 vCol; varying vec2 vHalf;
      void main() {
        ${FRAG_BEGIN}
        // wing bar along x, fuselage bar along y; sub-pixel widths are drawn half a pixel wide and faded instead
        vec2 p = abs( vQ ) * vHalf;
        float tw = vHalf.y * 0.28, tf = vHalf.x * 0.085;
        float wing = ( 1.0 - smoothstep( 0.0, 0.9, p.y - max( tw, 0.45 ) + 0.45 ) ) * ( 1.0 - smoothstep( vHalf.x - 0.7, vHalf.x, p.x ) ) * clamp( tw / 0.45, 0.45, 1.0 );
        float fus = ( 1.0 - smoothstep( 0.0, 0.9, p.x - max( tf, 0.4 ) + 0.45 ) ) * ( 1.0 - smoothstep( vHalf.y - 0.7, vHalf.y, p.y ) ) * clamp( tf / 0.4, 0.35, 1.0 );
        float a = max( wing, fus ) * vCol.a;
        if ( a < 0.12 ) discard;
        vec3 col = vCol.rgb * ( phIrradiance( vec3( 0.0, 1.0, 0.0 ) ) * 0.6 + phAmbient( vec3( 1.0, 0.0, 0.0 ) ) * 0.4 );
        gl_FragColor = vec4( col, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef USE_FOG
        {
          // r7 (g2-11): a speck seen against the sky keeps SPECK_SKY_FOG of its silhouette through the haze (an aircraft at 5-8 km
          // reads as a dark point against a bright sky, which the full height fog washed out); against the ground or the sea the fog is unchanged
          vec4 phF = phFog( vFogViewPos );
          vec3 dW = normalize( vFogViewPos ) * mat3( viewMatrix );
          gl_FragColor.rgb = mix( gl_FragColor.rgb, phF.rgb, phF.a * mix( 1.0, ${SPECK_SKY_FOG.toFixed(3)}, smoothstep( -0.03, 0.04, dW.y ) ) );
        }
        #endif
      }`,
  });
}
