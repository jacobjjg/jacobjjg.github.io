# Sky and clouds

Two systems live in this directory.

| system | id | order | file | what |
|---|---|---|---|---|
| sky | `sky` | 20 | `index.js` | sky dome, sun / moon / stars, all natural light, fog, exposure, shadows, environment map (`app.envProvider`) |
| clouds | `clouds` | 22 | `clouds.js` | the trade-wind cloud of the morning: ray-marched layer, composited in the scene, cloud shadows |

| file | what |
|---|---|
| `skymodel.js` | physically based clear-sky model (spherical Rayleigh + maritime Mie + ozone, single + multiple scattering). The same integrator exists in JS (`SkyModel`) and GLSL (`LUT_FRAG`); `ATMOS` holds the constants |
| `skyenv.js` | `SkyState`: sun / moon height + camera altitude -> every lighting number in `app.env` (pure function, no WebGL). `LOOK` = calibration and art direction |
| `skylib.js` | what other systems import: `GLSL_SKY` (`phSkyRadiance`, `phSkyFog`) + `getSkyUniforms()` |
| `dome.js` | the visible sky in one draw call (full-screen triangle + one quad per star), sun and moon discs, lens glare, Milky Way; the sky-view LUT pass |
| `envmap.js` | `scene.environment`: a prefiltered radiance cube of the analytic sky, regenerated incrementally |
| `stars.js` | bright-star catalogue, planets of the night, faint field, precession, equatorial -> world |
| `clouds.js` | the clouds system: march shader, composite, light, tiers, shadow hook values |
| `clouds_weather.js` | the weather map: where cloud is and how high, from `research/environment.md` + the terrain (renderer-free) |
| `clouds_noise.js` | shape and erosion volumes, generated on the CPU at boot (renderer-free, deterministic) |
| `../../../tools/cld-check.mjs` | node check: weather map against the dossier, noise statistics, drift |
| `../../../dev/scenes/cld_sort.js` | fixture: opaque spheres in, below and above the layer (depth sorting) |
| `../../../dev/scenes/sky_fixture.js` | fixture: calibration spheres, grey cards and shadow casters |

---

## Sky

### What it writes (`app.env`, every frame)

`sunColor`, `moonColor` (DirectionalLight colour x intensity), `ambientSky`, `ambientGround`, `skyZenith`, `skyHorizon`,
`fogColor`, `fogSunColor`, `fogDensity`, `fogHeightFalloff`, `fogSunPower`, `wind`, `exposure`, plus `preExposure` and
`horizontalIrradiance` for the curious, and (additive, round 2) `shadowLift` and `nightGrade` for the post system's tone curve and
day-for-night grade, `ambientSkyClear` + `cloudLight` (the two parts of `ambientSky`). All light values are **pre-exposed**: a cinematic auto exposure (`LOOK.adapt`) is folded
into the lights, so emissive effects keep their meaning and `env.exposure` is only a gentle lift (1.7 at night .. 0.9 at noon).
A 0.18 grey card facing the sun at 07:55 is mid grey at exposure 1.

It also owns one `DirectionalLight` (`sky.keyLight`: the sun, or the moon when it is the brighter of the two) with a fitted,
texel-snapped shadow map, a `HemisphereLight` (black when the environment map carries the ambient) and `scene.environment`.

### Public API (`app.getSystem('sky')`, or module imports from `sky/index.js`)

| member | meaning |
|---|---|
| `GLSL_SKY`, `getSkyUniforms()` | GLSL chunk + its uniforms (spread them into your material). `vec3 phSkyRadiance(vec3 dirWorld)`: the clear sky toward a direction, exactly what the dome draws minus discs, glare and stars (HDR, pre-exposed). `vec3 phSkyFog(vec3 dirWorld)`: what distance fades to. 3 fetches by day, 6 on moonlit nights. Safe before / without the sky system (plain gradient) |
| `sampleSky(dir, out)` | the JS twin (direct integration, ~10 microseconds a call) |
| `setShadowFocus(center, radius)` / `setShadowFocus(null)` | override the automatic shadow fit (director, long lenses) |
| `state` | the `SkyState` of this frame (`sunColor`, `K`, `preExposure`, `model`, ...) |
| `LOOK`, `ATMOS`, `SHADOW` | live tunables (below) |
| `keyIsMoon` | true when the key light is the moon |
| `debug()` | numbers for tests: elevations, colours, exposure, shadow fit, env-map generation, wind, dossier status |
| `readDossier(json)`, `terrainHorizon(app, pos, dir)` | helpers (exported from the module) |

From `research/environment.json` the sky takes the surface wind (Oahu and the launch area, blended by distance) and the visibility
(40 km -> fog extinction 3.912 / range). Mountains toward a low sun delay the first direct light (`terrainHorizon`).

### Tunables

`LOOK` (in `skyenv.js`): `calibElevation`, `adapt` (exposure curve), `keySky`, `keyDirect`, `skyKneeTwilight` / `skyKneeDay`
(highlight roll-off of the visible sky), `exposureKeys`, `skyGain`, `moonRel`, `moonBoost`, `nightFloor`, `twilightComp`,
`whiteBalance`, `moonTint`, `sunDiscMax`, `moonDiscMax`, **`sunGlare` / `sunGlareRadius`** (lens glare around the sun: peak as a
fraction of the rolled-off disc radiance, core radius in degrees), `moonSurface`, `starFlux`, `starGain`, `starSigma`,
`starTwinkle`, `milkyWay`, `environmentMap`, `ambientGroundAlbedo`, `fogDensity`, `fogHazeExtra`, `fogHeightFalloff`,
`fogProbeDistance`, `fogGlowMax`, and since round 2 `cloudLight` / `cloudLightWhite`, `shadowLiftKeys`, `nightGradeKeys`,
`fogHazeTint` / `fogHazeMix`; round 4 `cloudLightWhiteKeys` and `overcast` { `coverFrom`, `coverTo`, `gainKeys`, `white`,
`whiteNight`, `groundSun`, `fogMix`, `glowCut`, `skyMix`, `footprintMin`, `footprintMax` }.
`ATMOS` (in `skymodel.js`): planet radius, Rayleigh / Mie / ozone coefficients and scale heights, ground albedo.
`SHADOW` (in `index.js`): radius limits, bias in texels, PCF radius.

### Changes of the polish round

- **Sun glare.** The disc is 5 pixels wide in a normal lens and was a white dot without bloom (the low tier has none). The
  dome now adds a veiling-glare lobe around the sun (`LOOK.sunGlare`, `sunGlareRadius`): a blown core about 2 degrees wide in the
  disc's own colour (orange at sunrise, white later). It is part of the sky, so mountains, clouds and smoke cut it off.
- **Milky Way** now fades in between sun elevation -12 and -17 degrees (it was at full strength at -13, which drew streaks across
  a still-bright dusk sky, where the exposure is high because there is no moon).
- **Bright planets / stars** have a round footprint (the Gaussian was cut off by its square quad once the peak saturated).
- Reviewed, no change needed: horizon brightness and banding (the composite dithers), twilight colours at 05:30 / 06:10 /
  06:26, sun glitter direction, the waning gibbous moon, pre-dawn exposure (silhouettes read against the glow, blacks hold detail).

### Changes of round 2 (lighting, exposure)

- **Ambient at the source.** The clear-sky model alone gave a diffuse light of 0.09 of the sun's normal irradiance at 07:55 with
  B/R 2.8 (navy shadows everywhere; terrain and aircraft had compensated locally). `LOOK.cloudLight` (0.13 of the beam on a level
  surface, colour pulled half-way to neutral by `cloudLightWhite`) adds the light of the sunlit cumulus all round the horizon, and
  the environment cube holds it horizon-weighted; `ambientGroundAlbedo` (0.16) lights undersides with the ground and sea bounce.
  Measured in the browser at 07:55: ambientSky (0.502, 0.561, 0.693) against sunColor (2.765, 2.381, 1.589) - ratio 0.225, B/R
  1.38 (target 0.18-0.30, about 1.5). Every built-in material reads the same cube; terrain and aircraft compensations are gone
  (terrain `uGndLight` (1, 0, 0.35), `uAlbedoGain` back to 0.86; aircraft local fill 0). By orientation (`tools/lit-irr.mjs`,
  E / sun normal irradiance, B/R): up 0.23 / 1.4, side away from the sun 0.19 / 1.2, down 0.08 / 0.75.
- **Tone.** `shadowLiftKeys` day value 1.0 -> 1.5 (the shadow side of a dark grey ship sat in the ACES toe); night 3.0. New
  `nightGradeKeys` -> `env.nightGrade` drives the post system's day-for-night desaturation. Table of the curve: post README.
- **Fog.** (`fogHeightFalloff` 1/1300 was tried and reverted: it took the blue air light out of the views from 35 km and
  more, which the single fog layer also stands for.) `fogHazeTint` / `fogHazeMix` pull the base fog's hue toward a grey-blue haze by
  day (the model's air light at a low sun is olive, R ~ G > B: 06:40-07:20 views from altitude had a yellow-green cast). The warm
  glow toward the sun is kept.
- **Cloud shadows end where the clouds end.** `phCloudShadow()` (core `atmosphere.js`) fades out between 0.6 and 1 x 190 km
  from the camera (`cloudShadow.d[3]` overrides the distance): the clouds are marched to 190 km, and the tactical plates from
  100-300 km (op_overlay, --doc 460) showed the repeating shadow mask over the sea with no cloud above it. Fragments beyond
  skip the two texture reads.
- Measured: `tools/lit-check.mjs` (numbers per film time), `tools/lit-irr.mjs` (ambient by surface orientation),
  `tools/lit-probe.mjs` (grey / 5-D / white spheres in the browser), `tools/lit-matrix.mjs` (the 9 x 8 review matrix).

### Changes of round 4 (light under a cloud deck)

- **Overcast weight.** `overcastWeight(cover, base, top, x, y, z)` (skyenv.js): the clouds' weather map is averaged over a
  footprint around the camera (centre 0.4 + six points 0.1 on a ring of radius 1.2 x the height of the base above the camera,
  600-3000 m) and mapped by `smoothstep(LOOK.overcast.coverFrom 0.35, coverTo 0.85)`; above the base it fades out (smoothstep)
  to 0 at the tops. The sky reads the map's Float32 cover / base channels and `clouds.growAt(t)` directly (no allocation), so
  w is a pure function of the camera position and sim time with no step at a cover boundary. Film values: launch area 05:58-06:20
  (cover 0.65-0.67) w 0.64-0.71, ln_second_spot 06:55 0.74, Kaneohe 07:49 / 08:14 (cover 0.61-0.63) 0.49-0.55, the harbor
  at 07:55 (cover 0.13) **0** - the open-harbor frames are pixel-identical (co_row checked), above the deck (ln_sunrise,
  ln_kgmb) 0.
- **`SkyState.overcast(w)`** (pure; writes `state.oc`): `ambientSky = lerp(partly-cloudy ambient, white x its luminance x gain, w)`
  with `gainKeys` 1.0 in twilight -> 1.35 by day (diffuse under broken cumulus 6/8 at a low sun is 0.3-0.4 of the beam's normal
  irradiance against 0.2-0.25 for 2/8; in twilight there is no beam to scatter) and `white` (0.93, 1, 1.10) by day, `whiteNight`
  (0.80, 1, 1.32) in twilight / moonlight (the base is lit by the blue sky above it), blended by `env.nightGrade`. Ground bounce
  recomputed with half the ground out of the sun (`groundSun`). Base fog colour and the sky zenith / horizon colours go
  toward grey (`fogMix` 0.6, `skyMix` 0.7); the sun's glow in the haze keeps its colour (sunlight scattered where the sun
  reaches under the deck) and is cut by `glowCut` 0.35 x w. The direct sun is not
  touched: the cloud-shadow hook takes it away where shadows fall.
- **Environment map**: the upper hemisphere mixes toward the CIE overcast sky `Lz (1 + 2 sin el) / 3` (`Lz = 9 E / 7 pi`, so a
  level surface receives `oc.ambientSky`), melting into the haze colour toward the horizon (smoothstep 0..0.5 of sin el); the
  map is regenerated when w moves by more than 0.04. The ocean mirrors the same overcast sky (`ocean.params.overcastMirror`).
- Measured (05:58, launch area, w 0.66): ambientSky B/R 4.95 -> 2.46 at the same luminance; Kaneohe 07:49 (w 0.49): ratio to the
  sun 0.235 -> 0.275, B/R 1.36 -> 1.26. ln_first sea (display) (30,44,73) sat 0.59 -> (38,46,64) sat 0.40; deck whites lose the
  navy cast (sat 0.36 -> 0.15).
- **Cloud light at a low sun** (`cloudLightWhiteKeys`): the cumulus light is pulled further toward neutral with the sun under 17
  degrees (0.8 at 2 deg, 0.72 at 8, 0.5 from 17.2 up - 07:55 and later unchanged). The very orange beam of 07:00 made the cloud
  light warm and the shade of 06:40-07:20 yellow-neutral (ambient B/R 1.16 at 07:02): green land in shade read olive from
  altitude. Now 1.30 (06:45: 1.07 -> 1.28). The sun itself is left as the research gives it (`#FFB66E` at 07:00, warmer still
  than the model's): the low golden light on the land at 07:02 is right; the shade now leans slightly cool against it, as in
  colour photographs of a low sun.
- **No green sky** (`skylib.js phSkyDegreen`, JS twin `skyenv.js degreen`): three-wavelength scattering turned the low-sun
  sky away from the sun green-tinged (06:46, 5 deg up, 90 deg from the sun: (0.82, 1, 0.81)) and the air light of 06:40-07:20
  green-grey - the "yellow-olive" veil from altitude and green blotches between distant cumulus (fs_first). G is held near
  max(R, B) (85 % of the way to 1.04 x it), luminance kept; applied to the dome / LUT sky (`phSkyRadiance`, so the
  environment cube and the sea's mirror too), the fog and glow colours and the sky colours. Blue and warm skies are untouched:
  co_row (07:48) changed by at most 1 / 255; fs_first's green-dominant pixels 3386 -> 235. What remains of the 07:02 veil is
  warm (R = G > B), the low sun's colour, judged right against the research (`#FFB66E` at 07:00).
- New env fields (additive): `env.overcast` (w), `env.ambientSkyOpen` (the partly-cloudy light the cloud tops receive whatever
  the camera is under), `env.overcastZenith` (Lz). `debug().overcast` lists w, gain, cover and both ambients.

### Limitations

- The clear-sky model does not know about the clouds. Round 4 greys and raises the diffuse light under a deck by the weight
  above, but the weight is the cover around the CAMERA: a sunlit break inside a deck (Kaneohe's keep-clear) gets the deck's
  whiter fill too (physically fair: the deck is all round), and a camera in the open looking at a distant overcast sees its own
  sky's light. `LOOK.skyGain` 1.25 and `LOOK.cloudLight` stand in for the light of the cumulus all round elsewhere.
- The clouds system lit its cumulus from above with `env.ambientSky`, which is camera-dependent under a deck (whiter, up to
  1.35x); since round 5 it reads `env.ambientSkyOpen` (the open-sky light, before the deck adjustment) when present.
- The sun's light is cut by cloud only through the cloud-shadow hook below; the sky's exposure does not react to an overcast.
- The flat scene's horizon is at eye level whatever the altitude; the sky converges to the fog colour there by design.

---

## Clouds

### What the record says (research/environment.md, section 2)

"Averaging partly cloudy, with clouds mostly over the mountains. Cloud base at 3,500 feet. Visibility good. Wind north, 10 knots"
(the Honolulu radio report as Fuchida recalled it). The dossier's table, which the weather map reproduces (`node --import
./tools/node-three.mjs tools/cld-check.mjs` prints the comparison and fails when a region drifts out of tolerance):

| area | cover | base m | top m | modelled cover |
|---|---|---|---|---|
| Koolau range (banked on the windward ridge) | 0.7 | 800 | 2100 | 0.67 |
| Waianae range, cap on Mt Kaala | 0.5 | 1000 | 2000 | 0.50 |
| North shore, Kahuku | 0.7 | 1000 | 2000 | 0.63 |
| Central plateau, Wheeler | 0.3 | 1070 | 1800 | 0.26 |
| Pearl Harbor 07:55 | 0.25 | 1070 | 1800 | 0.18 (see notes) |
| Pearl Harbor 08:54-09:45 | 0.5 | 1070 | 2000 | 0.45 |
| Kaneohe, windward coast | 0.6 | 900 | 2000 | 0.70 |
| Honolulu, Hickam | 0.2 | 1070 | 1800 | 0.25 |
| Ocean north of Oahu (the deck the first wave flew over) | 0.8 | 1200 | 2000 | 0.77 |
| Launch area | 0.7 | 1200 | 2000 | 0.69 |
| The break near Kahuku Point | - | - | - | 0.10 |

### Technique, and why

**A ray-marched volume rendered once per frame into a small off-screen target, composited by one full-screen triangle in the
scene's transparent queue that writes its own logarithmic depth.** (Round 2 replaced the cloud *shape*; the frame of the
technique is the predecessor's.)

- *Why a volume and not impostor particles.* The camera has to be below the layer, inside it and above a solid deck that
  stretches to the horizon. Billboard clusters cannot make a deck without enormous overdraw, pop when flown through, and are lit
  per particle. A density field gives flat bases, cauliflower tops, self-shadowing, silver linings and a fly-through for free, and
  is trivially stateless: the field is a function of position and sim time.
- *Why off-screen at reduced resolution.* Marching at 16-25 % of the pixels is what makes the cost fit. The march offsets its
  start by a 2 x 2 ordered pattern (each quarter jittered by interleaved gradient noise, a stable blue-noise-like pattern tied to
  the pixel, not to the frame) and the composite takes four taps half a march-texel out on each diagonal: that tent weights the
  four phases equally, i.e. four times the sampling density along the ray with no visible noise and no temporal filter (nothing to
  rebuild after a cut).
- *Why its own depth instead of the scene's.* The post system does not expose the scene depth and the composite runs inside the
  scene pass. The march returns, per pixel, the distance of the front of the cloud and of its opacity-weighted back; the composite
  writes `gl_FragDepth` (same log-depth formula as every material) at a distance chosen between the two by ordered dither.
- *Mountains.* The weather map carries the mean terrain height; rays stop there.
- *Earth curvature.* The layer follows the curved Earth (`alt = y + d^2 / 2R`).

**The cumulus field (round 2, `clouds_field.js`).** The predecessor's 12 km Perlin-Worley shape volume made smooth clumps
2-5 km across and an even "mackerel" lattice under a deck. The shape is now a **2-D field** (1024^2 over a 10 km tile, 9.8 m
texels), built at boot in about 0.3 s, as a *sparse convolution of cone kernels*: about 1,000 parent clouds per tile at random
places (0-3 per 380 m cell, no lattice), radius 100-800 m with many more small than large, amplitude growing with size, loosely
grouped by a 3.5 km noise; every parent over 220 m gets 2-5 smaller turret lobes on its flanks (lobed outline, multi-domed top);
a weak background noise shapes the lanes of a deck; a 150 m domain warp frays every outline; histogram equalisation makes the
weather map's `cover` the exact area fraction at the cloud base (`tools/cl2-check.mjs` measures 1.1-1.5 separate clouds per km2
at cover 0.2-0.25, 90 % of them under 700 m, a few complexes of 1.5-3 km).

Density = `clamp((n - 1 + cover x g(h) + erosion) x edge) x fade(h)`: `n` the field (drifting with the wind aloft), `g(h)` the
vertical profile (rounded underside edge, widest at 12 % of the depth, then a dome `1 - 0.95 k^1.8` to a narrow top), so each
cloud is a **flat-based dome** whose height follows its field value; `fade` gives a 25 m-sharp flat base. The erosion is the 3-D
Worley volume (2 km tile, billows of 500 / 250 / 125 m, drifting faster and veered so edges evolve) plus a **4x finer octave
within 7 km of the camera** at the cloud boundary only (31 m billows for aircraft close-ups). `edge` 22 makes the boundary
about 40 m thick: crisp. Tops lean 120 m downwind (shear).

**Far field.** Where a march pixel covers more than 320-750 m of ground (from orbit-like heights and near the horizon), puffs are
sub-pixel: the field is replaced by a **far layer** with the field's exact mean column opacity for the local cover (one
`vec4` uniform, no texture: nothing can repeat), densest near the base, lit analytically (no light march, one fetch per step).
Steps are bounded by the layer's own crossing (at least 12 fine samples per crossing), so a view straight down from 94 km samples
the 1.3 km layer properly instead of jumping 3 km at a time (the predecessor's "square tiles"), and the 190 km limit is now a
**horizontal** range: a camera 300 km up still sees the layer under it. The tile's repeat is hidden by two non-periodic terms
of the weather map: a 2.5-6 km cover jitter (+-0.11: puffs come and go differently in every repeat, clouds clump in families)
and a 5 km component of the lookup warp (+-600 m: every repeat is displaced differently). The core shadow hook reads the same
channels, so shadows still match clouds.

Light: a short march toward the key light (sun, or the moon when it is brighter): 3-5 steps from 32 m growing x2-2.6 (the
nearest steps resolve the billows: self-shadowed cauliflower), one 2-D fetch per step with the sample's weather reused; deep
inside an opaque cloud (transmittance < 0.3) the last light value is reused. Direct light with a two-lobe phase function
(silver lining toward the sun) plus two broader, deeper-reaching octaves for multiple scattering; sky light from above
(occluded toward the base) and sea / land light from below. The **sun is evaluated at cloud altitude** (1.5 km). The result is
fogged with the scene's height fog at the cloud's mean distance (integrated in a form that stays finite from orbit).

### Composition rules

- Opaque things: depth test, as above.
- Other transparent things (smoke, flak, tracers, wakes, propeller discs, canopy glass) do not write depth, so the cloud is
  drawn **first** of the transparent queue after the sea (`renderOrder` -50; the ocean is -100 and writes depth) and a second
  full-screen pass (`clouds.depth`, -49, colour writes off) puts the cloud's depth into the depth buffer, stippled by its
  opacity. Whatever is drawn later is then hidden by cloud in front of it and not by cloud behind it, whichever side the camera
  is on. `CLOUDS.occludeTransparents = false` drops the second pass.
- The march runs in `update()` (order 22), from the camera the director / controls set in the same frame.

### Cloud shadows (optional hook in `src/core/atmosphere.js`)

`cloudShadow` in core holds two small static textures and four vec4s that this system rewrites every frame. Since round 2 the
tile is the cumulus field's **column optical depth** for cover 0.2 / 0.4 / 0.6 / 0.8 (256^2 over the 10 km tile, 39 m texels,
box-filtered: soft edges) with a **hand-made mip chain that stores the effective optical depth `-ln(mean(exp(-tau)))`**: seen
from far away the ground is darkened by the cover fraction, not by the mean optical depth (which made the island read black from
the overhead plates). Strength: `shadowStrength` 0.87 - a thick core cuts the direct sun by 87 %, a thin edge (optical depth
0.3-0.7) by 22-45 %; **the sky light is never touched**, so a shadowed field is lit by the full sky (about 0.23 of the sun's
irradiance at 07:55). Shadows are drawn to 450 km (`shadowDistance`, the hook's `d[3]`), since the layer is now drawn under the
overhead plates. `lights_fragment_begin` multiplies the directional light of every built-in lit material; custom
ShaderMaterials call `phCloudShadow(vFogViewPos)` (the ocean does, and mirrors the same mask).

**Keep-clear areas** (`KEEP_CLEAR` in `clouds_weather.js`): the weather map is static and the field drifts through it, so a
scene's shadow is decided by the cover at the point where the sun's ray from the scene crosses the middle of the layer. For each
of the film's key ground scenes (Opana 06:55-07:42, Wheeler 07:45-08:05, Hickam 07:50-08:20 and 08:55-09:15, Battleship Row
07:45-08:30, Kaneohe 07:45-08:20, Ewa 07:55-08:10, Navy Yard 08:55-09:35) that point is computed from the real sun every 5
minutes and the cover is cut around it (gaussian, 1.3-1.6 km, by 60-90 %). Small clouds still drift through, so shadows pass
nearby. `tools/cl2-check.mjs` prints the share of time each scene is in cloud shadow: 6-15 % in the first wave, 22-23 % in
the second (the lowland growth adds cover everywhere; the core hook's growth law cannot be masked).
Entries with `points` clear the cover **where a film camera flies inside the layer**: a scan of all 130 shots with
`clouds.insideAt` (camera and 150 m around it, 3 samples per shot) found ln_sunrise (camera at 1,550 m in the launch-area deck),
tr_toto (1,160 m off the Waianae coast) and br_bomb_fall (1,092 m over Battleship Row) inside cloud; their paths are now in a
break of the cloud (cover 0.04-0.14), so the shots are framed against cloud instead of in fog. Re-run the scan after a camera
change: `node --import ./tools/node-three.mjs tools/f5-cloudscan.mjs [--table] [--lens]` (round 5; also run by
`tools/script-check.mjs`) samples every shot at 24 fps in about a second through the same law in node (`tools/f5-cloudlib.mjs`):
camera inside cloud, cloud within 150 m of the camera, more than 100 m of cloud between the camera and the shot's subject,
optionally cloud within 400 m of the lens across the picture, and the record's clear lines of sight (`SIGHTLINES`).
Round 5 extended `cam_br_bomb_fall` over the first 1.5 s of the fall (a puff stood 150 m from the lens at the cut) and added
**`los_hiryu_bombsight`**, a corridor along the line where the Hiryu level formation's line of sight to Arizona (08:05:27-50)
crosses the layer over the southern harbor: that line ran through 600 - 840 m of cumulus, which contradicts the record's visual
drop; it now crosses at most about 65 m (a thin cloud edge). The corridor is held narrow (r 440 m) because the weather map's
500 m texels spread any cut over a kilometre, and a wider one took the second-wave cover at Ford Island under
`tools/cld-check.mjs`'s 0.33 (now 0.33; 07:55 0.17 there, the dossier's harbor region mean 0.25 +- 0.08 still holds). The 3 % cover floor of the map is cut with the
rest inside keep-clear areas (`clamp(c, 0.03 x (1 - cut), 0.9)`), so a break or corridor is clear rather than holding the field's highest 3 % of puffs.

**Overview fade** (round 5, `CLOUDS.overview { from: 20000, to: 80000, keep: 0.2, shadowKeep: 0.35 }`): seen from tens of km up
(the film's tactical plates: tr_routes, op_lost, op_overlay, af_map, sw_routes, 70 - 480 km) the cumulus field is a fine white
speckle of sub-pixel puffs that hides the island the narration points at. Between `from` and `to` metres above the layer's top
the cloud's opacity (and radiance) falls to `keep` and its shadow strength to `shadowKeep`: uniform `uPlate`, a pure function of
the camera height (`clouds.overviewAt(y)` 0..1). No film camera flies between 4 and 70 km, so the ramp is only crossed in
explore mode. This is an editorial choice for maps, not physics: from orbit the trade cumulus are as opaque as anywhere.

### Public API (`app.getSystem('clouds')`)

| member | meaning |
|---|---|
| `enabled` | false = no march, no composite, no shadows |
| `coverAt(x, z, t?)` | cloud cover 0..1 (area fraction at the base) at a world position and sim time (default: now) |
| `baseAt(x, z, t?)` | altitude (m) of the flat cloud base there |
| `topAt(x, z, t?)` | altitude (m) of the highest tops there (1800 m scattered .. 2100 m banked) |
| `insideAt(pos, t?)` | cloud density 0..1 at a GLOBAL point (Vector3 or [x, y, z]): the march's law without the erosion and the 3-D warp, which move the boundary by up to about 150 m. **Cameras: keep `insideAt` at 0 at the camera and at points 150 m around it, or stay below `baseAt - 30` / above `topAt + 30`** |
| `layer` | `{ bottom: 780, top: 2115 }`: no cloud anywhere outside this slab |
| `weatherAt(x, z, t?)` | `{ cover, baseM, topM, terrainM }` in one call |
| `growAt(t)` | lowland growth 0..0.2 at a sim time |
| `driftAt(t, out)` | displacement of the layer since `CLOUDS.epoch` (07:55), metres |
| `overviewAt(y)` | overview fade 0..1 for a camera at altitude y (`CLOUDS.overview`, round 5) |
| `wind`, `windFromDeg` | drift of the layer (m/s toward; from `weather.oahu.windAloft` 1000-2000 m: 047.5 deg, 15 kn) |
| `CLOUDS`, `WEATHER`, `REGIONS`, `KEEP_CLEAR` | tunables, map constants, dossier regions, keep-clear areas |
| `debug()` | tier, target size, steps, far-field numbers, drift offsets, key light, ambient |

Module exports: `clouds.js`: `CLOUDS` (also as `LOOK`), `readWindAloft(json)`, `buildShadowTile` (legacy, for the old
volume), `grownCover`, `KEEP_CLEAR`; `clouds_field.js`: `buildCumulusField(opts)`, `buildFieldTextures(field, n, law)`,
`FIELD`, `PROFILE`, `profileG(h)`, `columnTau(...)`; `clouds_weather.js`: `buildWeather(height, opts)`, `WEATHER`, `REGIONS`,
`KEEP_CLEAR`, `shadowPoint(x, z, ground, t)`, `mirror(u)`, `cloudTop(cover)`, `grownCover(cover, grow)`; `clouds_noise.js`:
`buildDetailNoise` (and the legacy `buildBaseNoise`, no longer drawn).

**Robustness.** `resize()` is safe at any time (before `init`, on a zero-size canvas: it skips; on a live tier change the march
is re-sized and its step counts recompiled). The march target follows `app.quality.dyn.cloud` (the frame-time governor's
live multiplier, 0.25..1).

### Cloud tunables (`CLOUDS`, live)

`slabBottom` / `slabTop`, `maxDistance` (horizontal), `tileBase` (= `FIELD.tile`) / `tileDetail`, `sigma` (0.016 1/m), `edge`
(22), `erode` (0.2), `erodeHi` / `hiDetailDist` (fine octave), `baseRuffle` (0.03), `warp`, `shear`, `sunGain`, `ambientGain`,
`glowGain`, `cloudAltKm`, `epoch`, `detailDrift` / `detailVeer`, `minStep` (30 m), `lightStep` (32 m), `coarseStep`,
`slabSamples`, `farStart` / `farEnd` (far-layer footprint), `shadowStrength`, `shadowMidAlt`, `shadowFade`, `shadowTauMax`,
`shadowMinElevation` / `shadowFullElevation`, `shadowDistance`, `overview` (round 5: `from` / `to` m above the tops, `keep`,
`shadowKeep`), and `tiers`. Round 7: `occludeMin` (0.4, cloud opacity from which the depth pass writes), `erodeFine` / `fineDist`
(0.45 / 3000 m, the third erosion octave), `tiers[*].lightErode` and `tiers[*].octaves`, `maxDistance` 300 km. Round 7b:
`budgetRamp` (0.3, share of the step budget after which steps also lengthen with the loop index) and `farStep` ([3000, 6000] m,
fine-step length over which the far layer takes over). `FIELD` (field generator), `PROFILE` (vertical
profile), `WEATHER` (map extent, encodings, tops, `growStart` / `growEnd` / `growMax`, `jitter`, `warpFine`) are baked at init.

### Quality tiers and cost

| tier | march target | steps (budget) | light steps (growth) | erosion volume | light steps with erosion (r7) | erosion octaves (r7) |
|---|---|---|---|---|---|---|
| low | 0.25 x drawing buffer (1/16 of the pixels) | 40 | 3 (x2.6) | 48^3 | 0 | 2 |
| medium | 0.32 | 48 | 4 (x2.3) | 64^3 | 0 | 2 |
| high | 0.40 | 52 | 4 (x2.3) | 64^3 | 1 | 3 (third within 3 km) |
| ultra | 0.50 | 80 | 5 (x2.0) | 64^3 | 2 | 3 (third within 3 km) |

All tiers share the cumulus field (1024^2 RG8 + mips, 2.8 MB), the shadow tile (256^2 RGBA8 + mips, 0.35 MB) and the
weather map (1024^2 RGBA8, 4 MB: it now spans 512 km and includes the launch area).

**GPU cost is an estimate from fetch counts, not a measurement** (only SwiftShader was available). Texture fetches per sample,
before (round 1) and now; in brackets the same weighted 2 for a 3-D trilinear fetch and 1 for a 2-D one:

| sample | round 1 | round 2 |
|---|---|---|
| empty-space step | 2 (3): cover map + shape volume | 2 (2): weather + field max mip |
| fine step, no cloud | 3 (5) | 3 (4): weather + erosion (3-D, RG) + field |
| lit sample | 3 + 5 x 2 = 13 (20): every light step re-read the weather and the 3-D shape | 3 + 4 x 1 = 7 (8): 2-D field only, weather reused |
| deep inside (transmittance < 0.3) or after `lightMax` light marches | 13 (20) | 3 (4): light term reused |
| far layer (footprint > 320-750 m) | - | 1 (1): weather only, analytic opacity, no light march |
| fine erosion octave (boundary, < 7 km) | - | +1 (+2) |

At `high`, 1080p, the march target is 768 x 432 = 332 k rays (52 steps, 4 light steps, at most 12 light marches per ray):

| case | round 1 | round 2 |
|---|---|---|
| from the ground, half the frame sky | 166 k x ~126 = 21 M | 166 k x ~70 = 12 M (14 M weighted) |
| above the deck (every ray goes opaque fast) | 332 k x ~110 = 36 M | 332 k x ~42 = 14 M (17 M weighted) |
| worst case: inside the layer, clear air, level view, whole budget | 332 k x ~290 = 97 M (148 M weighted) | 332 k x ~176 = 58 M (68 M weighted): 16 coarse + 12 lit + 24 held / empty |
| composite (4 + 4 taps colour / depth, + 4 depth pass) at full resolution | up to 25 M | unchanged |

At the predecessor's assumed 15 G filtered fetches a second (a mid-range discrete GPU in a shader like this): **typical 0.9-1 ms
(was 1.4-2.4) plus 1-1.5 ms for the two composite passes; worst case about 3.9 ms (was 6.5)** - still above the 3 ms target in
the worst case if hardware confirms the estimate; `CLOUDS.tiers.high.scale` 0.36 would cut it by a fifth. At `low`, 720p:
320 x 180 = 58 k rays x ~50 = 3 M fetches plus up to 11 M for the composites. The cloud-shadow hook is unchanged: two fetches per
lit fragment (its mip chain makes far fragments cheaper on cache). CPU: `update()` 0.1-0.4 ms; init builds the field (0.25-0.3 s
in node, 0.3-0.6 s in the loaded browser), its textures (0.15 s), the weather map (0.4-0.5 s, it is 4x larger) and the erosion
volume (0.1 s); the old 3-D shape volume (0.5 s) is no longer built. Scene: +2 draw calls / +2 triangles, one off-screen draw.

### Testing

```
node --import ./tools/node-three.mjs tools/cl2-check.mjs   # field sizes / equalisation / tiling, shadow + far mips, keep-clear areas
node --import ./tools/node-three.mjs tools/cld-check.mjs   # weather map against the dossier, wind, drift (and the legacy volume)
node tools/shot.mjs --query "script=demo" --nosys hud,controls,audio --t 07:10 --look w1_akagi_level_01,70,350,12,50 --q high --out chase.png
node tools/shot.mjs --nosys hud,controls,audio --doc 568 --q medium --out plate.png      # an overhead tactical plate
# in --shots files:  "eval": "app.getSystem('clouds').enabled = false"   |   "return app.getSystem('clouds').debug()"
```

### Round 7 (detail and quality pass)

- **Box-like edges, square billows, stair steps, comb-like streaked tops on near cumulus (g2-19: op_echo, fb_takeoff, af_sbd,
  tr_dive_lead).** Found by A/B frames (full-resolution march, erosion off, warp off, field mip 0). Five causes, all fixed:
  (a) **The 3-D warp folded the field.** The +-110 m warp of the 2-D lookup was read from the 31 m erosion texels: a warp whose
  gradient exceeds 1 folds the field into thin vertical slivers - the comb / barcode tops. At high / ultra (`tiers[*].warpLF`)
  the warp now comes from its own 4x coarser lookup (500 m - 2 km bulges, +-110 m) plus +-25 m of the fine one; at low / medium
  (one fetch, no extra cost) the fine warp's amplitude is `warp3dNear` (45 m). (b) **Steps sliced the cloud.** The step growth
  toward the end of the budget was a function of the LOOP INDEX, so neighbouring rays that had taken one more empty-space step
  marched with different step lengths: terraces and blocks. It is now a function of the distance along the segment.
  (c) **Flat-cut tops.** The strongest cells of a deck ran into the layer's top and were cut flat by the fade (mesas from above,
  boxes from the side). Over the top 30 % of the layer the threshold now rises by `topRound` (0.09) x cover: domes. Shader only:
  it only removes cloud, so `insideAt`, the shadow tile, `tools/f5-cloudscan.mjs` and the keep-clear areas stay valid (scan
  re-run: clean). (d) and (e) below.
  (d) The erosion volume (31 m texels, its fine octave 8 m) was read on the world axes: trilinear interpolation of a thresholded
  volume creases along its texel planes, and from a level camera those are the screen's verticals and horizontals, so billows
  printed as squares and edges as stairs. It is now read in a rotated frame (`ER1`), its finer octaves in another (`ER2`):
  the creases run at odd angles and no two octaves share them. The statistics and the drift are unchanged; `insideAt` (no
  erosion) is unchanged. (e) The empty-space skip read one bilinear tap of the field's max mip at the START of the step and
  ignored the +-110 m 3-D warp of the lookup, so warped cloud outside it could be skipped in boxes (vertical prisms on the mip
  grid). The test is now conservative: four point fetches (`fieldMax`) of the max mip whose 2 x 2 block covers the step's
  horizontal reach, the warp and the lean of the tops, at the step's middle.
- **Vertical streaks on sunlit flanks.** The light march read the 2-D field without the sample's warp, so a flank's
  self-shadow came from a cloud up to 110 m away and the field's columns printed as streaks. The light march now uses the
  sample's warp offset (free), and at high (1 step) / ultra (2) its first steps add the erosion volume (cauliflower
  self-shadowing; `tiers[*].lightErode`).
- **Finer edges at high / ultra.** A third erosion octave, 4x finer again (about 8 m billows), on the boundary of clouds
  within `fineDist` (3 km) at share `erodeFine` (0.45): aircraft close-ups against cloud (`tiers[*].octaves`).
- **Smoke stipple through the deck (g5-12, sw_attack_order).** The cloud depth pass wrote depth where opacity > a per-pixel
  ordered dither, so smoke behind thin cloud printed a dot screen. It now writes the middle of the cloud's depth where the
  opacity exceeds `occludeMin` (0.4): no pattern; smoke behind cloud thinner than that is drawn over it.
- **Band of dawn sky between the deck and the sea (g2-20, ln_stream).** The march cut rays at a FLAT sea (`y0 / -b`), so
  rays between the true (curved) sea horizon and eye level ended before reaching the deck, 120-200 km out, and the dawn glow
  of the sky dome showed as a 1-4 px orange line along the horizon. The sea is now curved like the layer (the ray meets it
  only below the sea horizon) and `maxDistance` is 300 km (was 190) so a grazing ray from a few hundred metres up still crosses
  the deck.
- **Pre-dawn gaps (g2-20, ln_first).** `LOOK.twilightSkyDesat` (sky system): in nautical twilight the visible high sky (the dome
  only; light and environment map unchanged) is desaturated by 0.5 (luminance kept, from sun elevation -14 deg, full at -9.5,
  gone again between -5 and -1), so the zenith seen through gaps in the pre-dawn deck reads as dawn rather than a midday blue.
  The horizon glow band (below about 15 deg) keeps its colour. `dome.js` uses the free `uNight.w`.

- **Round 7b (fixes of three regressions the round-7 review found).** All three came from (b) above, found by A/B evals
  (single reverts of every round-7 change, then leave-one-in) and a debug output of the rays that end the loop with
  `t < t1` and transmittance left: (1) **Flat salmon planes between the domes** (ln_sunrise 400-404, high; faint at medium):
  with the step growth a function of distance only, rays that grazed over dome tops into a valley ran out of `MARCH_STEPS`
  before reaching the cloud below, and the fogged sea showed through. (2) **A vertical blue slit through the near cloud**
  (af_sbd 996.25): the same budget exhaustion on rays that spend many short steps inside a near cloud. Fix: steps also grow
  with the loop index, but only after `budgetRamp` (0.3) of the budget is spent: `fat = 1 + 3 max(f^2, g^2)`, f = distance
  share of the segment, g = (i / N - 0.3) / 0.7. Near cumulus are resolved in the first 30 % of the budget, so the terraces
  stay fixed (fb_takeoff 1065.6 and tr_dive_lead 553 at high are within 250 pixels of the round-7 frames). (3) **Single-texel
  specks above the sea horizon** (ln_stream 380.47, medium / low): rays 120-200 km out that crossed the whole deck with
  transmittance left - holes. Two causes: the empty-space margin `mh` used `rd.y`, not the slope of the CURVED ray
  (`b + 2 a t`, plus `a ds^2`), so a long coarse step could jump from below the base to above the top; and fine steps several
  km long point-sampled the 1 km puffs, so a ray could land every sample in a gap. The margin now follows the curved ray, and
  the far layer (mean opacity, smooth) also takes over where the fine step is longer than `farStep` (3 -> 6 km). The
  maxDistance (300 km), the curved sea, `topRound`, the skip bound, the warps and the light march are unchanged (each was
  shown not to cause these). Cost: one smoothstep per sample, no extra fetch; long grazing rays now end in the cheaper far
  layer. Full-frame time, round-7 vs round-7b shader in one session, interleaved, 1280x720 software GL, doc 450.2 / 1065.6 /
  1229.8: low 0.77 (noisy) / 1.00 / 1.01, medium 1.06 / 0.97 / 1.02, high 1.01 / 0.98 / 0.97; draw calls and triangles
  unchanged. Frames re-rendered after other seeks are identical (stateless).
- **Cost (round 7).** Low / medium: no extra fetch per sample (the warp's amplitude changes, the skip test reads four point
  texels instead of one trilinear tap). High / ultra: + one 3-D fetch per fine sample (the coarse warp), + one on the first
  1 / 2 light steps, + one on boundary samples within 3 km (third octave). Full-frame time, round-6 vs round-7 code in one
  session (software GL, sky + clouds + post together): low 0.91 / 1.02 / 1.00, medium 1.09 / 0.98 / 1.00, high 1.05 / 1.07 / 0.96 at doc 450.2 /
  1065.6 / 1229.8; draw calls and triangles unchanged (post's FXAA adds one call at medium and above).
- **Not changed:** the march resolution (0.25 / 0.32 / 0.40 / 0.50), the cloud field, the weather map and everything the
  node checks read; `tools/cld-check.mjs`, `cl2-check.mjs` and `f5-cloudscan.mjs` pass unchanged.

### Limitations

- No temporal filter by design; at `low` the layer is soft (a 4-pixel march texel). At 1080p `high` the flanks of the nearest
  cloud (1-3 km behind an aircraft close-up) show a faint fine hatch where the 2 x 2 interleaved march phases disagree on a crisp
  boundary; `erodeHi` 0.3 and the step-dependent edge reduced it, a wider composite filter or more steps would remove it.
- From the overhead plates (60-100 km up) the field reads as a busy, fairly even scatter of small puffs (apparent cover a little
  above the map's, more uniform than photographs show over the lowlands); the orographic bank over the Koolau stands out only
  moderately.
- A cloud entered by the camera fades to a uniform fog; there is no precipitation, no virga, no anvil or cirrus layer.
- Cloud does not dim the sky light or the environment map (the sky system owns them); the sea mirrors the cloud through the
  shadow mask (ocean system), not the rendered volume.
- The shadow mask uses the layer's column density at mid height without the erosion and the lean of the tops: shadow edges are
  soft and match the clouds to within about 50-100 m; at a very low sun the shadows are approximate, and they are faded out.
- Only the first passage of a ray through the layer is marched; nothing is marched beyond 300 km horizontally (round 7; was 190).
- The field is periodic (10 km); its repeat is broken by the map's cover jitter and lookup warp, not removed: a regular pattern
  can still be found by a careful eye from straight above a uniform deck.
- The far layer (footprint over 320-750 m) is a smooth mean: from 250-300 km up the cumulus read as a translucent mottled veil,
  not as individual puffs.
- The depth dither is visible as a fine pattern on an opaque object sitting exactly inside a cloud boundary. Transparent
  effects (smoke, flak) are cut by the cloud at opacity `occludeMin` (round 7, no stipple): smoke behind a thinner cloud is drawn
  over it at full strength, and a smoke column crossing the layer is sorted against the cloud as a whole, not interleaved.
- A director dissolve that renders the outgoing shot from a second camera inside one frame gets the cloud of the incoming camera.
- Round 7: seen from just below the base (af_sbd), the sides of a cumulus near its flat base are still straight vertical
  silhouettes (the 2-D field is extruded; the erosion is weakest near the base), and distant bases read as flat slabs.
- Round 7: under a deck at dawn the farthest row of the sea mirrors the clear-sky horizon glow (ocean shader): a faint 1-px line
  at the sea horizon in ln_stream.

### Reconstruction notes (interpolated)

- **The cover map between the dossier's areas** is interpolated: a "windward" term (0.30 -> 0.68 from the lee to the north-east
  side of the island), a "north of the north shore" term (-> 0.8), an orographic term from the terrain (cloud on slopes that rise
  downwind and 1-2 km over the crest), a lee-side reduction behind the ranges, +0.07 on the high central plateau.
- **Harbor basin about 0.20 at 07:55** (dossier 0.25, "mostly clear over the Pearl Harbor basin"): the predecessor's basin cut
  (-0.07) is now -0.02, and the film's scenes are kept sunlit by the keep-clear areas instead, which act where the sun's ray
  crosses the layer (a few km south-east of each scene), not over the scene itself.
- **Keep-clear areas** (and the three camera breaks) are a film decision, not a record: no source says that Opana, Wheeler, Hickam, Ford Island, Kaneohe, Ewa or
  the Navy Yard were in sunshine at the minute of each shot; the photographs show them mostly sunlit and the record says the
  harbor was largely clear.
- **The Hiryu bombsight corridor** (`los_hiryu_bombsight`, round 5): the record says the formation bombed Arizona visually; that
  the line of sight was clear at exactly these points (a gap of about 1.5 km over the southern harbor at 1,100 - 2,100 m) is
  interpolated to agree with it. Fuchida's own run "spoiled by a drifting cloud" (dossier) is still not staged.
- **The overview fade** of the tactical plates (opacity 0.2, shadows 0.35 from 80 km up; 0.4 still left a grey veil over op_lost) is a legibility choice for maps, not a
  record or physics.
- **The Kahuku break**: position (centred on Kahuku Point), size (about 6 km) and permanence through the morning are assumed.
- **Growth of the lowland cumulus** from 08:10 to 08:55: +0.2 x (1 - cover) on low-cover areas (harbor 0.20 -> 0.37 for the second
  wave). The dossier's 0.5 (low confidence) is kept lower because the photographs and the brief keep the harbor largely clear.
- **Cloud sizes and shapes** (100-800 m parent radius, turrets, 1-1.5 clouds per km2 at 0.25 cover) are typical of trade-wind
  cumulus humilis / mediocris, not measurements of that morning. Tops follow the cover (1800 m scattered .. 2100 m banked).
- **Drift**: the dossier's winds aloft (045-050 deg, 15 kn at 1000-2000 m) are low-confidence estimates; the layer moves
  4.6 km in 10 minutes toward the south-west while the map stays put (orographic cloud re-forms on the ridge).
- **Mesoscale variation** (+-0.16 of cover at 14-50 km, damped near the harbor), the 2.5-6 km jitter (+-0.11) and every individual
  cloud are noise: no cloud in the film is a particular cloud of that morning. Fuchida's bombing run "spoiled by a drifting cloud"
  is not staged.
- **Launch area**: the map now reaches 432 km north, so the launch area has its own cover (0.72 mean over 12 km, the dossier's
  low-confidence 0.7) from the same "north of the north shore" term instead of a clamped edge; beyond the map the cover is mirrored.
- **Weather-map filtering (fa5).** The shader samples the 500 m weather map with a five-tap Catmull-Rom cubic (`weatherTex`) and
  `clouds_weather.js` `sample()` mirrors it (4 x 4 Catmull-Rom): the cover passes through every texel value (keep-clear corridors
  and the checks' numbers unchanged) and has no creases along the texel lines, which drew walls, square holes and stair steps
  (op_echo) and a blocky speckle from the plates. A B-spline (smoother, but a low-pass) filled the narrow hiryu_bombsight
  corridor and was rejected. Cost: four more texture taps per march step. On the plates (`uPlate` < 1) the composite writes the
  cloud's front depth (no ordered dither) and the stippled depth pass is skipped, so the faded veil no longer punches a dot
  lattice into the transparent overlays drawn after it (op_lost).
  The plates now fade the layer to 0 (`CLOUDS.overview.keep` 0, was 0.2); the cloud shadows stay (`shadowKeep` 0.35).
