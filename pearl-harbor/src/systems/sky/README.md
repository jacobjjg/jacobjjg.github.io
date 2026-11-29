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
`fogHazeTint` / `fogHazeMix`.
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

### Limitations

- The clear-sky model does not know about the clouds: sky light under the deck is not reduced, and the environment map shows a
  cloudless sky plus a uniform horizon band of cloud light (reflections on glossy steel are of blue sky). `LOOK.skyGain` 1.25 and
  `LOOK.cloudLight` stand in for the light of the cumulus all round, the same for the whole film.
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
scene's transparent queue that writes its own logarithmic depth.**

- *Why a volume and not impostor particles.* The camera has to be below the layer, inside it and above a solid deck that
  stretches to the horizon. Billboard clusters cannot make a deck without enormous overdraw, pop when flown through, and are lit
  per particle. A density field gives flat bases, cauliflower tops, self-shadowing, silver linings and a fly-through for free, and
  is trivially stateless: the field is a function of position and sim time.
- *Why off-screen at reduced resolution.* Cloud is low-frequency; marching at 16-25 % of the pixels is what makes the cost fit.
  The march offsets its start by a 2 x 2 ordered pattern (each quarter jittered inside itself) and the composite takes four taps
  half a march-texel out on each diagonal: that tent weights the four phases equally, i.e. four times the sampling density along
  the ray with no visible noise and no temporal filter (nothing to rebuild after a cut).
- *Why its own depth instead of the scene's.* The post system does not expose the scene depth and the composite runs inside the
  scene pass. The march returns, per pixel, the distance of the front of the cloud and of its opacity-weighted back; the composite
  writes `gl_FragDepth` (same log-depth formula as every material) at a distance chosen between the two by ordered dither. The
  ordinary depth test then does the rest: an aircraft in front of a cloud is untouched, one behind is hidden, and one *inside* is
  covered in proportion to the cloud in front of it (as a fine dither that the grain absorbs). MSAA edges of ships and aircraft stay
  correct because the test is per sample.
- *Mountains.* The weather map carries the mean terrain height; rays stop there, so cloud behind a ridge is never accumulated into
  a pixel whose front is in front of the ridge.
- *Earth curvature.* The layer follows the curved Earth (`alt = y + d^2 / 2R`): cloud sinks toward the horizon and the deck seen
  from 3000 m has a horizon of its own, instead of converging on eye level for ever.

Density = `clamp((shape - 1 + cover x profile(h) + erosion) x edge)`:
`cover`, base and terrain from the weather map (static, anchored to the island); `shape` from a 12 km tileable volume (Worley
peaks = separate puffs, closed cells with clear lanes at high cover; a Perlin term groups them into families and open patches;
equalised so that `cover` is an area fraction) drifting with the wind aloft; `profile` 1 at the flat base, narrowing to the top; `erosion` from a 2 km Worley volume that drifts a little faster
and veered (the edges evolve), which also ruffles the base by a few tens of metres.

Light: a short march toward the key light (sun, or the moon when it is brighter) for self-shadowing; direct light with a
two-lobe phase function (silver lining toward the sun) plus two broader, deeper-reaching octaves for multiple scattering; sky
light from above and sea / land light from below by height in the cloud. The **sun is evaluated at cloud altitude** (1.5 km): it
clears the horizon about six minutes before sea-level sunrise and is not hidden by the mountains, so the cloud turns pink before
the harbor is lit; in twilight a share of the horizon glow lights the cloud like a broad low sun. Before that the cloud is lit by
the moon and the twilight sky only: dark blue-grey against the glow. The result is fogged with the scene's own height fog at the
cloud's mean distance, so distant cloud melts into the same haze as distant land.

### Composition rules

- Opaque things: depth test, as above.
- Other transparent things (smoke, flak, tracers, wakes, propeller discs, canopy glass) do not write depth, so the cloud is
  drawn **first** of the transparent queue after the sea (`renderOrder` -50; the ocean is -100 and writes depth) and a second
  full-screen pass (`clouds.depth`, -49, colour writes off) puts the cloud's depth into the depth buffer, stippled by its
  opacity. Whatever is drawn later is then hidden by cloud in front of it and not by cloud behind it, whichever side the camera
  is on: smoke under the deck seen from above disappears behind cloud and shows in the gaps, a smoke column or a propeller disc
  in front of cloud is drawn over it. `CLOUDS.occludeTransparents = false` drops the second pass.
- The march runs in `update()` (order 22), from the camera the director / controls set in the same frame.

### Cloud shadows (optional hook in `src/core/atmosphere.js`)

`cloudShadow` in core holds two small static textures (the cover map and a 128 x 128 tiling mask of the shape volume's vertical
optical depth for cover 0.2 / 0.4 / 0.6 / 0.8) and four vec4s that this system rewrites every frame (origin, light slant, drift,
growth, darkness). The fog chunk declares `float phCloudShadow(vec3 viewPos)`; the `lights_fragment_begin` chunk multiplies the
**directional light of every built-in lit material** by it, so terrain, ships, buildings and aircraft below the layer get
drifting cloud shadows that match the clouds above them (two texture fetches per lit fragment; nothing above the layer is
shadowed; strength fades out below a light elevation of 2.5-8 degrees, when shadows are endless anyway).
Backward compatible: without the clouds system the strength is 0 and the function returns 1; if three.js words the chunk
differently nothing is patched.
**Custom ShaderMaterials are not reached automatically** (ocean, particles, crowds): one built with `app.makeUniforms()` +
`FRAG_PARS` and `fog: true` can multiply its own sun term by `phCloudShadow(vFogViewPos)`.

### Public API (`app.getSystem('clouds')`)

| member | meaning |
|---|---|
| `enabled` | false = no march, no composite, no shadows |
| `weatherAt(x, z, t?)` | `{ cover, baseM, topM, terrainM }` of the weather map at a world position (cover includes the growth at sim time `t`) |
| `growAt(t)` | lowland growth 0..0.33 at a sim time |
| `driftAt(t, out)` | displacement of the layer since `CLOUDS.epoch` (07:55), metres |
| `wind`, `windFromDeg` | drift of the layer (m/s toward; from `weather.oahu.windAloft` 1000-2000 m: 047.5 deg, 15 kn) |
| `CLOUDS`, `WEATHER`, `REGIONS` | tunables, map constants, the dossier regions used by the check |
| `debug()` | tier, target size, steps, drift offsets, key light, ambient, render order |

Module exports: `CLOUDS` (also as `LOOK`), `readWindAloft(json)`, `buildShadowTile(base, nx, ny)`; `clouds_weather.js`:
`buildWeather(height)`, `WEATHER`, `REGIONS`, `cloudTop(cover)`, `grownCover(cover, grow)`; `clouds_noise.js`: `buildBaseNoise`,
`buildDetailNoise`.

### Cloud tunables (`CLOUDS`, live)

`slabBottom` / `slabTop`, `maxDistance`, `tileBase` / `tileDetail`, `sigma` (extinction of full cloud, 1/m), `edge` (boundary
sharpness), `erode`, `baseRuffle`, `warp` (breaks the tiling with the map's alpha), `sunGain`, `ambientGain`, `glowGain`,
`cloudAltKm`, `epoch`, `detailDrift` / `detailVeer`, `minStep`, `lightStep`, `coarseStep`, `coarseBias`,
`shadowStrength` (0 = no cloud shadows), `shadowMidAlt`, `shadowFade`, `shadowTauMax`, `shadowMinElevation` /
`shadowFullElevation`, and `tiers`. `WEATHER`: map extent, encodings, tops, `windFromDeg` / `windKn` (fallback), `growStart`
/ `growEnd` / `growMax`. Changing `tileBase`, the noise or the weather constants needs a reload (they are baked at init).

### Quality tiers and cost

| tier | march target | steps (budget) | light steps | volumes |
|---|---|---|---|---|
| low | 0.25 x drawing buffer (1/16 of the pixels) | 44 | 4 | 96^2 x 16, 48^3 |
| medium | 0.32 | 52 | 4 | 128^2 x 24, 64^3 |
| high | 0.40 | 64 | 5 | same |
| ultra | 0.50 | 96 | 6 | same |

Measured here (software GL, so only the CPU side means anything): `clouds.update` 0.1-0.4 ms; +2 draw calls / +2 triangles in the
scene (colour composite + depth composite) and one off-screen draw (the march); init (weather map 0.17 s + noise volumes) 0.7 s at
low and about 1 s at medium and above in the browser on the loaded build machine.

**GPU cost is an estimate from fill-rate arithmetic, not a measurement** (only SwiftShader was available). Texture fetches per
ray: 2 per empty-space step (cover map + shape volume), 3 per fine step, +2 per light step on a lit sample.
At `high`, 1080p: 768 x 432 = 332 k rays.
- from the ground, half the frame sky: 166 k rays x about 126 fetches = 21 M
- above the deck, every ray hits cloud and goes opaque quickly: 332 k x about 110 = 36 M
- worst case, inside the layer in clear air looking level (the whole 64-step budget): 332 k x about 290 = 97 M
- composite: 4 + 4 bilinear fetches on covered pixels at full resolution, + 4 for the depth pass: up to 25 M

Taking 15 G filtered fetches a second as the sustained rate of a mid-range discrete GPU in a shader like this one (about a tenth of a
GTX 1660's nominal texel rate): **1.5-2.5 ms typical plus 1-1.5 ms for the two composite passes, about 6 ms in the worst case**. If hardware
shows the worst case matters, drop `CLOUDS.tiers.high.scale` to 0.33 (cost scales with its square).
At `low`, 720p: 320 x 180 = 58 k rays x about 110 = 6 M fetches, plus up to 11 M for the composites: 6-9 ms on integrated graphics at
2-3 G fetches a second, inside a 33 ms frame. The cloud-shadow hook adds two fetches to every lit fragment (4-8 M a frame at 1080p).

### Testing

```
node --import ./tools/node-three.mjs tools/cld-check.mjs
node tools/shot.mjs --query "script=demo" --nosys hud,controls,audio --t 07:10 --look w1_akagi_level_01,70,350,12,50 --q high --out chase.png
node tools/shot.mjs --query "script=demo" --nosys hud,controls,audio --scene dev/scenes/cld_sort.js --t 07:20 --cam "5200,2500,-112500,6000,1500,-110000,45" --out sort.png
# in --shots files:  "eval": "app.getSystem('clouds').enabled = false"   (sky only)   |   "return app.getSystem('clouds').debug()"
```

### Limitations

- No temporal filter by design; at `low` the layer is soft (a 4-pixel march texel) and near cloud lacks fine detail.
- A cloud entered by the camera fades to a uniform fog; there is no precipitation, no virga, no anvil or high cloud (cirrus) layer.
- Cloud does not dim the sky light or the environment map (see the sky's limitations); it only shadows the sun / moon light of
  built-in materials. The sea and the smoke are not shadowed until their shaders call `phCloudShadow`.
- The shadow mask uses the layer's column density at mid height: at a very low sun the shadows are approximate, and they are faded out.
- Only the first passage of a ray through the layer is marched (a level ray that leaves through the bottom and re-enters beyond the
  horizon is cut short); nothing is marched beyond 190 km.
- A director dissolve that renders the outgoing shot from a second camera inside one frame gets the cloud of the incoming camera.
- The depth dither is visible as a fine pattern on an object sitting exactly inside a cloud boundary, and on smoke seen through thin cloud.
- The 12 km shape tile is broken up by the map's warp and by its mesoscale cover variation; from very high above an even deck a
  faint regularity can still be found.
- Under a solid deck lit from the horizon (dawn at the launch point) the closed cells of the shape volume read as a rather
  even "mackerel" pattern, about 2 km apart: the Worley lattice is only jittered, not randomised.
- Clouds are not in the environment map and are not reflected by the sea (optional item of the brief, not done).

### Reconstruction notes (interpolated)

- **The cover map between the dossier's areas** is interpolated: a "windward" term (0.30 -> 0.68 from the lee to the north-east
  side of the island), a "north of the north shore" term (-> 0.8), an orographic term from the terrain (cloud on slopes that rise
  downwind and 1-2 km over the crest), a lee-side reduction behind the ranges, +0.07 on the high central plateau.
- **Harbor basin 0.18 instead of 0.25** at 07:55: the dossier's own text ("mostly clear over the Pearl Harbor basin", Japanese
  photographs of about 08:00 with clear air over the ships and cumulus beyond) was followed inside the table's tolerance.
- **The Kahuku break**: the dossier says Fuchida found the coast through a break and saw the surf line; its position (centred on
  Kahuku Point), size (about 6 km) and permanence through the morning are assumed.
- **Growth of the lowland cumulus** from 08:10 to 08:55 (toward the dossier's 0.5 for the second wave) is applied to every
  low-cover area, not only the harbor.
- **Cloud tops** follow the cover (1800 m scattered .. 2100 m banked); the dossier itself marks tops as estimates.
- **Drift**: the dossier's winds aloft (045-050 deg, 15 kn at 1000-2000 m) are low-confidence estimates; the layer moves
  4.6 km in 10 minutes toward the south-west while the map stays put (orographic cloud re-forms on the ridge).
- **Mesoscale variation** (+-0.16 of cover at 14-50 km scales, damped near the harbor) and every individual cloud are noise:
  no cloud in the film is a particular cloud of that morning. Fuchida's bombing run "spoiled by a drifting cloud" is not staged.
- Launch area: the map is clamped at its northern edge (cover 0.69, base 1200 m), matching the dossier's low-confidence 0.7.
