// SKY - atmosphere and all natural lighting, from the night of 6/7 December 1941 through noon.
//
//   dome        one draw call: physically based sky (LUT), sun, moon with the right phase, stars, Milky Way
//   app.env     sun / moon / ambient / fog / exposure, written every frame (this system is app.envProvider)
//   lights      one DirectionalLight (sun, or the moon at night) with a fitted, texel-snapped shadow map,
//               one HemisphereLight (ambient when the environment map is off)
//   environment scene.environment: prefiltered radiance cube of the sky, regenerated incrementally
//   exports     GLSL_SKY + getSkyUniforms() + sampleSky() for other systems (see README.md)
//
// Everything is a pure function of app.time.sim and the camera (stateless rule): the only history is the
// environment map, which is rebuilt at once when time jumps and is otherwise at most a few frames old.
import * as THREE from 'three';
import * as geo from '../../core/geo.js';
import { SkyModel, ATMOS } from './skymodel.js';
import { SkyState, LOOK, overcastWeight } from './skyenv.js';
import { WEATHER, mirror, grownCover, cloudTop } from './clouds_weather.js';
import { GLSL_SKY, skyUniforms, getSkyUniforms, LUT_W, LUT_H } from './skylib.js';
import { SkyDome, SkyLut } from './dome.js';
import { SkyEnvMap } from './envmap.js';
import { equatorialToWorld, precessionMatrix, GALACTIC, BRIGHT, PLANETS } from './stars.js';

const DEG = Math.PI / 180;
const SUN_SOLID_ANGLE = 6.794e-5;          // sr (angular radius 0.2665 deg)
const SUN_RADIUS = 0.2665 * DEG, MOON_RADIUS = 0.259 * DEG;

// ---- shadow tunables ---------------------------------------------------------------------------------
export const SHADOW = {
  minRadius: 250,          // m: radius of the shadowed area when the camera is near the ground
  maxRadius: 8000,         // m: from high altitude
  overrideMinRadius: 20,   // m: smallest radius the director may ask for
  heightFactor: 2.5,       // radius = height above ground x this when the view does not hit the ground nearby
  viewFactor: 1.15,        // radius = (half diagonal of the view at the ground hit) x this
  casterHeight: 90,        // m: tallest thing that must still cast into the area (masts, cranes, low aircraft)
  reliefFactor: 0.12,      // extra caster height per metre of radius (hills inside large areas), capped below
  reliefMax: 700,
  normalBiasTexels: 2.6,   // receiver offset along its normal, in shadow texels (kills acne at any sun height)
  depthBiasTexels: 0.6,    // constant depth bias, in shadow texels
  pcfRadius: 1.4,          // texels
  minSunElevation: 1.2,    // deg: depth range is computed as if the light were at least this high
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _tmp = [0, 0, 0];
const lum3 = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = THREE.MathUtils.clamp;

const sky = {
  id: 'sky',
  order: 20,
  LOOK, ATMOS, SHADOW,
  GLSL_SKY,
  getSkyUniforms,

  async init(app) {
    this.app = app;
    const q = app.quality;
    this.model = new SkyModel();
    this.state = new SkyState(this.model);
    const tex = this.model.textures();

    // ---- dome + LUT ----
    const starCount = Math.round(clamp(7000 * (q.tier === 'low' ? 0.45 : q.tier === 'medium' ? 0.7 : 1), 1500, 9000));
    this.dome = new SkyDome({ uniforms: app.uniforms, atmosTextures: tex, starCount, starLimit: q.tier === 'low' ? 5.9 : 6.5 });
    app.world.add(this.dome.mesh);
    this.lut = new SkyLut(tex);
    skyUniforms.uSkyLut.value = this.lut.target.texture;
    skyUniforms.uSkySunDir.value = app.env.sunDir;
    skyUniforms.uSkyMoonDir.value = app.env.moonDir;
    skyUniforms.uSkyFogColor.value = app.env.fogColor;
    skyUniforms.uSkyFogSunColor.value = app.env.fogSunColor;
    this._galPole = GALACTIC.pole.clone().applyMatrix3(precessionMatrix());
    this._galCentre = GALACTIC.centre.clone().applyMatrix3(precessionMatrix());

    // ---- lights ----
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1);
    this.keyLight.name = 'sky.key';
    this.keyLight.castShadow = !!q.shadows;
    const sh = this.keyLight.shadow;
    sh.mapSize.set(q.shadowMap || 2048, q.shadowMap || 2048);
    sh.radius = SHADOW.pcfRadius;
    app.world.add(this.keyLight, this.keyLight.target);
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.hemiLight.name = 'sky.ambient';
    this.hemiLight.position.set(0, 1, 0);
    app.scene.add(this.hemiLight);          // in the scene, not the floating-origin world: its direction must stay "up"
    this.shadow = { focus: new THREE.Vector3(), focusRadius: SHADOW.minRadius, center: new THREE.Vector3(), radius: SHADOW.minRadius, texel: 0, override: null };

    // ---- environment map ----
    this.envMap = (LOOK.environmentMap && q.envMapSize > 0) ? new SkyEnvMap(app.renderer, q.envMapSize) : null;
    this._envFront = null; this._envPending = null;

    // ---- wind + visibility: core defaults unless the environment dossier says otherwise ----
    this.windOahu = app.env.wind.clone();
    this.windLaunch = null;
    this.dossier = 'not found (core default wind, LOOK.fogDensity)';
    try {
      const url = app.asset('research/environment.json');
      const res = await fetch(url);                     // one GET (no HEAD probe: some hosts refuse HEAD)
      if (res.ok) {
        const d = readDossier(await res.json());
        if (d.windOahu) this.windOahu.copy(d.windOahu);
        if (d.windLaunch) this.windLaunch = d.windLaunch;
        if (d.fogDensity) LOOK.fogDensity = d.fogDensity;
        this.dossier = `research/environment.json (wind ${d.windOahu ? 'yes' : 'no'}, launch wind ${d.windLaunch ? 'yes' : 'no'}, visibility ${d.visibilityKm || 'no'})`;
      }
    } catch (e) { /* keep the defaults */ }

    this._key = null;
    app.envProvider = this;
    this.update(app);
  },

  // ---------------------------------------------------------------------------------------------------
  update(app) {
    const env = app.env, cam = app.camera, time = app.time, st = this.state, L = LOOK;
    const alt = Math.max(1, cam.position.y);

    // 1. solve the sky state (skipped while nothing moved: paused playback, static camera)
    // mountains on the horizon delay the first direct light (Ford Island gets the sun ~10 min after sea-level sunrise)
    this._focus(app);
    const focus = this.shadow.focus;
    const sunTer = env.sunElevation < 6 && env.sunElevation > -2 ? terrainHorizon(app, focus, env.sunDir) : -90;
    const moonTer = env.moonElevation < 6 && env.moonElevation > -2 ? terrainHorizon(app, focus, env.moonDir) : -90;
    const k = this._key;
    const moved = !k || Math.abs(k.s - env.sunDir.y) > 5e-5 || Math.abs(k.m - env.moonDir.y) > 2e-4 || Math.abs(k.i - env.moonIllumination) > 1e-3
      || Math.abs(k.a - alt) > 0.004 * k.a + 0.5 || Math.abs(k.st - sunTer) > 0.02 || Math.abs(k.mt - moonTer) > 0.05 || k.fd !== L.fogDensity;
    if (moved) {
      st.update(env.sunDir.y, env.moonDir.y, env.moonIllumination, alt, sunTer, moonTer);
      this._key = { s: env.sunDir.y, m: env.moonDir.y, i: env.moonIllumination, a: alt, st: sunTer, mt: moonTer, fd: L.fogDensity };
    }

    // 1b. the light under a cloud deck (round 4): overcast weight from the cloud map around the camera (0 without clouds)
    const oc = st.overcast(this._overcastWeight(app), env.sunDir.y, env.moonDir.y);

    // 2. app.env
    env.sunColor.setRGB(st.sunColor[0], st.sunColor[1], st.sunColor[2]);
    env.moonColor.setRGB(st.moonColor[0], st.moonColor[1], st.moonColor[2]);
    env.ambientSky.setRGB(oc.ambientSky[0], oc.ambientSky[1], oc.ambientSky[2]);
    env.ambientGround.setRGB(oc.ambientGround[0], oc.ambientGround[1], oc.ambientGround[2]);
    // additive (round 4): the overcast weight, the light of the open (partly cloudy) sky it replaces - what the cloud tops
    // receive whatever the camera is under - and the zenith radiance of the overcast (CIE overcast sky, see SkyState.overcast)
    env.overcast = oc.w;
    (env.ambientSkyOpen || (env.ambientSkyOpen = new THREE.Color())).setRGB(st.ambientSky[0], st.ambientSky[1], st.ambientSky[2]);
    (env.overcastZenith || (env.overcastZenith = new THREE.Color())).setRGB(oc.zenith[0], oc.zenith[1], oc.zenith[2]);
    // the two parts of ambientSky (additive fields): the clear-sky model's own light and the light of the morning's cloud
    (env.ambientSkyClear || (env.ambientSkyClear = new THREE.Color())).setRGB(st.ambientSkyClear[0], st.ambientSkyClear[1], st.ambientSkyClear[2]);
    (env.cloudLight || (env.cloudLight = new THREE.Color())).setRGB(st.cloudLight[0], st.cloudLight[1], st.cloudLight[2]);
    env.skyZenith.setRGB(oc.skyZenith[0], oc.skyZenith[1], oc.skyZenith[2]);
    env.skyHorizon.setRGB(oc.skyHorizon[0], oc.skyHorizon[1], oc.skyHorizon[2]);
    env.fogColor.setRGB(oc.fogColor[0], oc.fogColor[1], oc.fogColor[2]);
    env.fogSunColor.setRGB(oc.fogSunColor[0], oc.fogSunColor[1], oc.fogSunColor[2]);
    env.fogDensity = st.fogDensity;
    env.fogHeightFalloff = st.fogHeightFalloff;
    env.fogSunPower = st.fogSunPower;
    env.exposure = st.exposure;
    env.shadowLift = st.shadowLift;            // strength of the post system's shadow lift (post/tone.js)
    env.nightGrade = st.nightGrade;            // 0 day .. 1 night: the post system's day-for-night desaturation
    env.preExposure = st.preExposure;          // extra, for the curious: natural light = physical x this
    env.horizontalIrradiance = st.horizontalIrradiance;
    // wind: the Oahu trade wind near the island, the fresher easterly of the launch area far to the north
    if (this.windLaunch) {
      const w = THREE.MathUtils.smoothstep(Math.hypot(cam.position.x, cam.position.z), 90000, 260000);
      env.wind.copy(this.windOahu).lerp(this.windLaunch, w);
    } else env.wind.copy(this.windOahu);

    // 3. shared sky uniforms
    const glow = env.sunElevation > -8 ? env.sunDir : env.moonDir;      // same rule as core's fog glow
    skyUniforms.uSkyA.value.set(st.horizonAngle, st.skyKnee, st.fogMatch, 1);
    const moonOn = st.moonLutScale[0] + st.moonLutScale[1] + st.moonLutScale[2] > 0;
    skyUniforms.uSkyB.value.set(st.floorRadiance[0], st.floorRadiance[1], st.floorRadiance[2], moonOn ? 1 : 0);
    skyUniforms.uSkyFogDir.value.set(glow.x, glow.y, glow.z, st.fogSunPower);

    // 4. sky-view LUT (re-rendered only when its inputs changed)
    const lu = this.lut.uniforms;
    if (moved || this.lut.renders === 0) {
      lu.uCamH.value = st.altitudeKm;
      lu.uHorizon.value = st.horizonAngle;
      lu.uSunLut.value.set(st.sunLutScale[0], st.sunLutScale[1], st.sunLutScale[2], env.sunDir.y);
      lu.uMoonLut.value.set(st.moonLutScale[0], st.moonLutScale[1], st.moonLutScale[2], env.moonDir.y);
      lu.uMsGain.value.set(st.sunMsGain, 1);
      this.lut.render(app.renderer);
    }

    // 5. dome uniforms
    const du = this.dome.uniforms, KB = st.K * st.preExposure, wb = L.whiteBalance;
    const resY = Math.max(1, app.uniforms.uResolution.value.y);
    const pixelAngle = 2 * Math.tan(cam.fov * DEG / 2) / resY;
    du.uCamH.value = st.altitudeKm;
    du.uSunDisc.value.set(KB * wb[0] / SUN_SOLID_ANGLE, KB * wb[1] / SUN_SOLID_ANGLE, KB * wb[2] / SUN_SOLID_ANGLE, L.sunDiscMax);
    du.uMoonDisc.value.set(KB * L.moonSurface[0], KB * L.moonSurface[1], KB * L.moonSurface[2], L.moonDiscMax);
    du.uDiscGeom.value.set(Math.cos(SUN_RADIUS), Math.sin(SUN_RADIUS), Math.sin(MOON_RADIUS), pixelAngle);
    const ll = geo.toLatLon(cam.position.x, cam.position.z);
    const M = equatorialToWorld(geo.simToJulianDate(time.sim), ll.lat, ll.lon, du.uEqToWorld.value);
    du.uGalPole.value.copy(this._galPole).applyMatrix3(M);
    du.uGalCentre.value.copy(this._galCentre).applyMatrix3(M);
    _v.set(0, 0, 1).applyMatrix3(M);                                    // celestial north pole in world space
    du.uMoonNorth.value.copy(_v).addScaledVector(env.moonDir, -_v.dot(env.moonDir)).normalize();
    const sigma = L.starSigma * Math.max(1, resY / 1080);
    du.uStarA.value.set(KB * L.starFlux * L.starGain / (pixelAngle * pixelAngle), sigma, L.starTwinkle, time.visual);
    du.uNight.value.x = L.milkyWay * (1 - THREE.MathUtils.smoothstep(st.sunElevation, -17, -12));     // not before the end of nautical twilight
    du.uNight.value.y = L.sunGlare; du.uNight.value.z = (L.sunGlareRadius * DEG) ** 2;
    const tsd = L.twilightSkyDesat;      // round 7: twilight desaturation of the high sky (dome only)
    du.uNight.value.w = tsd ? tsd.amount * THREE.MathUtils.smoothstep(st.sunElevation, tsd.from, tsd.full) * (1 - THREE.MathUtils.smoothstep(st.sunElevation, tsd.fade, tsd.to)) : 0;

    // 6. lights
    const useMoon = lum3(st.moonColor) > lum3(st.sunColor);
    const lightDir = useMoon ? env.moonDir : env.sunDir, lightCol = useMoon ? env.moonColor : env.sunColor;
    this.keyLight.color.copy(lightCol);
    this.keyLight.intensity = 1;
    this.keyIsMoon = useMoon;
    this._fitShadow(app, lightDir, lightCol);
    const hemiShare = this.envMap ? 0 : 1;
    this.hemiLight.color.copy(env.ambientSky).multiplyScalar(hemiShare);
    this.hemiLight.groundColor.copy(env.ambientGround).multiplyScalar(hemiShare);

    // 7. environment map
    this._updateEnvMap(app, moved);
  },

  // ---- the light under a cloud deck --------------------------------------------------------------------
  /**
   * Overcast weight at the camera (skyenv.js overcastWeight): the clouds system's weather map (cover with the lowland growth
   * of this sim time, base, tops) read without allocating; 0 when there are no clouds or the world is not shown.
   */
  _overcastWeight(app) {
    const clouds = app.getSystem ? app.getSystem('clouds') : null;
    const wm = clouds && !clouds.failed && clouds.enabled !== false ? clouds.weather : null;
    if (!wm || !wm.cover || !wm.base || app.worldVisible === false) { this._ocCover = 0; return 0; }
    this._ocMap = wm; this._ocGrow = clouds.growAt(app.time.sim);
    const cover = this._coverFn || (this._coverFn = (x, z) => grownCover(mapBilinear(this._ocMap, this._ocMap.cover, x, z), this._ocGrow));
    const p = app.camera.position, c0 = cover(p.x, p.z);
    this._ocCover = c0;
    return overcastWeight(cover, mapBilinear(wm, wm.base, p.x, p.z), cloudTop(c0), p.x, p.y, p.z);
  },

  // ---- shadows -----------------------------------------------------------------------------------------
  /**
   * Override the shadow focus (e.g. the director framing a ship from far away with a long lens).
   * @param {THREE.Vector3|null} center  global position to centre the shadowed area on; null restores the automatic fit
   * @param {number} [radius]            radius in metres of the area that receives shadows (>= 20)
   */
  setShadowFocus(center, radius = SHADOW.minRadius) {
    if (!center) { this.shadow.override = null; return; }
    const o = this.shadow.override || (this.shadow.override = { center: new THREE.Vector3(), radius: 0 });
    o.center.copy(center);
    o.radius = Math.max(SHADOW.overrideMinRadius, radius);
  },

  /** Where the shadows (and the terrain-horizon test) are centred: pure function of the camera, or the director's override. */
  _focus(app) {
    const S = SHADOW, cam = app.camera, s = this.shadow, center = s.focus;
    let radius;
    if (s.override) { center.copy(s.override.center); radius = s.override.radius; }
    else {
      const p = cam.position;
      const g0 = Math.max(0, app.height ? app.height.at(p.x, p.z) : 0), hAbove = Math.max(2, p.y - g0);
      _fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
      let hit = false;
      if (_fwd.y < -0.03) {
        // where the view axis meets the ground (one refinement with the terrain height there)
        let t = (p.y - g0) / -_fwd.y;
        if (app.height) {
          const g1 = Math.max(0, app.height.at(p.x + _fwd.x * t, p.z + _fwd.z * t));
          t = Math.max(1, (p.y - g1) / -_fwd.y);
        }
        if (t < 25000) {
          const tanH = Math.tan(cam.fov * DEG / 2) * Math.hypot(1, cam.aspect);
          radius = t * tanH * S.viewFactor;
          center.set(p.x + _fwd.x * t, p.y + _fwd.y * t, p.z + _fwd.z * t);
          hit = true;
        }
      }
      if (!hit) {
        radius = hAbove * S.heightFactor;
        const r = clamp(radius, S.minRadius, S.maxRadius);
        const fl = Math.hypot(_fwd.x, _fwd.z) || 1;
        center.set(p.x + (_fwd.x / fl) * r * 0.65, g0, p.z + (_fwd.z / fl) * r * 0.65);
      }
      radius = clamp(radius, S.minRadius, S.maxRadius);
    }
    s.focusRadius = radius;
  },

  _fitShadow(app, dir, col) {
    const light = this.keyLight, sh = light.shadow, S = SHADOW, s = this.shadow, center = s.center.copy(s.focus);
    let radius = s.focusRadius;
    // quantise the radius (half-octave steps) so the texel grid does not breathe with every camera move
    radius = S.overrideMinRadius * Math.pow(2, Math.ceil(Math.log2(radius / S.overrideMinRadius) * 2 - 1e-6) / 2);
    const mapSize = sh.mapSize.x, texel = (2 * radius) / mapSize;
    // snap the centre to the texel grid of the light's view (same axes three.js derives in lookAt)
    _right.set(0, 1, 0).cross(dir);
    if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
    _right.normalize();
    _up.copy(dir).cross(_right);
    const cx = center.dot(_right), cy = center.dot(_up);
    center.addScaledVector(_right, Math.round(cx / texel) * texel - cx).addScaledVector(_up, Math.round(cy / texel) * texel - cy);
    // depth range: everything up to casterHeight above the area must be able to cast into it, however low the sun
    const el = Math.max(Math.asin(clamp(dir.y, -1, 1)), S.minSunElevation * DEG);
    const hc = S.casterHeight + Math.min(S.reliefMax, radius * S.reliefFactor);
    const dist = radius * Math.cos(el) + hc / Math.sin(el) + 100;
    light.target.position.copy(center);
    light.position.copy(center).addScaledVector(dir, dist);
    light.target.updateMatrixWorld();
    const c = sh.camera;
    if (c.right !== radius || c.far !== dist * 2) {
      c.left = -radius; c.right = radius; c.top = radius; c.bottom = -radius;
      c.near = 1; c.far = dist * 2;
      c.updateProjectionMatrix();
    }
    sh.normalBias = texel * S.normalBiasTexels;
    sh.bias = -(texel * S.depthBiasTexels) / (c.far - c.near);
    // no light, no shadow pass (castShadow itself is never toggled: that would recompile every material)
    const lit = col.r + col.g + col.b > 1e-4;
    sh.autoUpdate = lit;
    if (lit) sh.needsUpdate = true;
    s.radius = radius; s.texel = texel;
  },

  // ---- environment map ---------------------------------------------------------------------------------
  _updateEnvMap(app, moved) {
    const em = this.envMap, env = app.env, st = this.state, scene = app.scene;
    if (!em) { if (scene.environment && scene.environment.name === 'sky.env') scene.environment = null; return; }
    const oc = st.oc;
    const snapshot = () => ({ sun: env.sunDir.clone(), moon: env.moonDir.clone(), amb: Math.max(lum3(oc.ambientSky), 1e-9), alt: st.altitudeKm, sunOn: st.sunLutScale[1] > 0, moonOn: st.moonLutScale[1] > 0, w: oc.w });
    const prime = () => {
      const g = oc.ambientGround;
      em.uniforms.uEnvGround.value.set(g[0] / Math.PI, g[1] / Math.PI, g[2] / Math.PI, clamp(st.altitudeKm * 1000, 30, 4000));
      em.uniforms.uEnvFog.value = st.fogDensity;
      em.uniforms.uEnvCloud.value.set(st.cloudLight[0] / 1.44, st.cloudLight[1] / 1.44, st.cloudLight[2] / 1.44);
      em.uniforms.uEnvOvercast.value.set(oc.zenith[0], oc.zenith[1], oc.zenith[2], oc.w);
    };
    const f = this._envFront;
    if (app.time.jumped || !f) {
      prime(); this._envPending = snapshot();
      em.begin(); em.advance(true);
      this._envFront = this._envPending; this._envPending = null;
    } else {
      if (!em.busy) {
        const stale = (f.sunOn && f.sun.dot(env.sunDir) < 0.999962)            // 0.5 deg
          || (f.moonOn && f.moon.dot(env.moonDir) < 0.999962)
          || Math.abs(Math.log(st.altitudeKm / f.alt)) > 0.3 && Math.abs(st.altitudeKm - f.alt) > 0.3
          || Math.abs(Math.log2(Math.max(lum3(oc.ambientSky), 1e-9) / f.amb)) > 0.22
          || Math.abs(oc.w - (f.w || 0)) > 0.04
          || f.sunOn !== (st.sunLutScale[1] > 0) || f.moonOn !== (st.moonLutScale[1] > 0);
        if (stale) { prime(); this._envPending = snapshot(); em.begin(); }
      }
      if (em.busy && em.advance(false)) { this._envFront = this._envPending; this._envPending = null; }
    }
    scene.environment = em.texture;
    // between regenerations the map follows the changing light level exactly (only its colour lags a little)
    scene.environmentIntensity = clamp(Math.max(lum3(oc.ambientSky), 1e-9) / this._envFront.amb, 0.25, 4);
  },

  // ---- public helpers ----------------------------------------------------------------------------------
  /**
   * Radiance of the sky toward a unit world direction (same quantity as GLSL phSkyRadiance: no discs, no stars).
   * @param {THREE.Vector3} dir  @param {THREE.Color} out  @returns {THREE.Color}
   */
  sampleSky(dir, out = new THREE.Color()) {
    const env = this.app ? this.app.env : null;
    if (!env) return out.setRGB(0.3, 0.42, 0.6);
    this.state.sample(dir.x, dir.y, dir.z, env.sunDir, env.moonDir, _tmp);
    return out.setRGB(_tmp[0], _tmp[1], _tmp[2]);
  },

  /** Diagnostics for dev tools / tests. */
  debug() {
    const st = this.state, r = (a) => a.map((x) => +x.toPrecision(4));
    const key = this.keyIsMoon ? st.moonColor : st.sunColor, kl = Math.max(lum3(key), 1e-12);
    return {
      // diffuse light on a horizontal surface relative to the key light's normal irradiance, and its blue / red ratio
      ambientRatio: +(lum3(st.oc.ambientSky) / kl).toFixed(3), ambientBR: +(st.oc.ambientSky[2] / Math.max(st.oc.ambientSky[0], 1e-12)).toFixed(2),
      ambientClearRatio: +(lum3(st.ambientSkyClear) / kl).toFixed(3), ambientClearBR: +(st.ambientSkyClear[2] / Math.max(st.ambientSkyClear[0], 1e-12)).toFixed(2),
      ambientSkyClear: r(st.ambientSkyClear), cloudLight: r(st.cloudLight), shadowLift: +(this.app.env.shadowLift || 0).toFixed(3),
      sunElevation: +st.sunElevation.toFixed(2), moonElevation: +st.moonElevation.toFixed(2), keyIsMoon: !!this.keyIsMoon,
      preExposure: +st.preExposure.toPrecision(4), exposure: +st.exposure.toFixed(3), K: +st.K.toFixed(3),
      sunColor: r(st.sunColor), moonColor: r(st.moonColor), ambientSky: r(st.oc.ambientSky), ambientGround: r(st.oc.ambientGround),
      skyZenith: r(st.oc.skyZenith), skyHorizon: r(st.oc.skyHorizon), fogColor: r(st.oc.fogColor), fogSunColor: r(st.oc.fogSunColor),
      fogDensity: st.fogDensity, fogSunPower: +st.fogSunPower.toFixed(2), fogMatch: +st.fogMatch.toFixed(2),
      overcast: { w: +st.oc.w.toFixed(3), gain: +st.oc.gain.toFixed(3), cover: +(this._ocCover || 0).toFixed(3), ambientSkyOpen: r(st.ambientSky), ambientSky: r(st.oc.ambientSky), zenith: r(st.oc.zenith) },
      shadow: { radius: this.shadow.radius, texel: +this.shadow.texel.toFixed(3), center: this.shadow.center.toArray().map((x) => +x.toFixed(1)), override: !!this.shadow.override },
      env: this.envMap ? { size: this.envMap.size, generation: this.envMap.generation, busy: this.envMap.busy, intensity: +this.app.scene.environmentIntensity.toFixed(3), draws: this.envMap.drawCalls } : null,
      lutRenders: this.lut.renders, stars: this.dome.stars.length, brightStars: BRIGHT.length, planets: PLANETS.length,
      dossier: this.dossier, wind: this.app.env.wind.toArray().map((x) => +x.toFixed(2)), sunDiscFraction: +st.sunDiscFraction.toFixed(3),
    };
  },

  dispose(app) {
    app.world.remove(this.dome.mesh, this.keyLight, this.keyLight.target);
    app.scene.remove(this.hemiLight);
    if (app.scene.environment === (this.envMap && this.envMap.texture)) app.scene.environment = null;
    this.dome.dispose(); this.lut.dispose(); if (this.envMap) this.envMap.dispose();
    this.keyLight.dispose();
    skyUniforms.uSkyA.value.w = 0;
    if (app.envProvider === this) app.envProvider = null;
  },
};

/** Bilinear read of one channel of the clouds' weather map (clouds_weather.js layout, mirrored beyond the edges); no allocation. */
function mapBilinear(wm, f, x, z) {
  const N = wm.size;
  const fx = clamp(mirror((x - WEATHER.x0) / WEATHER.span) * N - 0.5, 0, N - 1.001), fz = clamp(mirror((z - WEATHER.z0) / WEATHER.span) * N - 0.5, 0, N - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * N + i;
  return (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + N] * (1 - u) + f[o + N + 1] * u) * v;
}

/**
 * What the sky takes from research/environment.json:
 *   weather.oahu.windFromDeg / windKn, weather.launchPoint.windFromDeg / windKn  -> wind vectors (m/s, direction the air moves TOWARD)
 *   weather.oahu.visibilityKm                                                     -> fog extinction = 3.912 / visual range
 */
export function readDossier(json) {
  const out = {};
  const wind = (o) => (o && Number.isFinite(+o.windFromDeg) && Number.isFinite(+o.windKn) && +o.windKn >= 0 && +o.windKn < 60
    ? geo.headingToVec(+o.windFromDeg + 180).multiplyScalar(+o.windKn * geo.KT) : null);
  const w = json && json.weather;
  if (w) {
    out.windOahu = wind(w.oahu);
    out.windLaunch = wind(w.launchPoint);
    const v = w.oahu && +w.oahu.visibilityKm;
    if (Number.isFinite(v) && v >= 15 && v <= 150) { out.visibilityKm = v; out.fogDensity = 3.912 / (v * 1000); }
  }
  return out;
}

/**
 * Elevation (deg) of the terrain horizon seen from a ground point toward a light direction: the highest
 * ridge along that azimuth out to 40 km, with the Earth's curvature.  Pure function of position + direction.
 */
export function terrainHorizon(app, pos, dir) {
  const H = app.height;
  if (!H || !H.rasters || !H.rasters.island) return -90;
  const hl = Math.hypot(dir.x, dir.z);
  if (hl < 1e-4) return -90;
  const ux = dir.x / hl, uz = dir.z / hl;
  const y0 = Math.max(0, H.at(pos.x, pos.z)) + 8;
  let best = -90;
  for (let i = 1; i <= 48; i++) {
    const d = 250 * Math.pow(1.112, i);                       // 280 m .. 40 km
    const h = H.at(pos.x + ux * d, pos.z + uz * d);
    if (h <= 0) continue;
    const el = Math.atan2(h - y0 - (d * d) / (2 * 6.36e6), d) / DEG;
    if (el > best) best = el;
  }
  return best;
}

/** Module-level alias so other systems can `import { sampleSky } from '../sky/index.js'`. */
export function sampleSky(dir, out) { return sky.sampleSky(dir, out); }

export { GLSL_SKY, getSkyUniforms, LOOK, ATMOS, LUT_W, LUT_H };
export default sky;
