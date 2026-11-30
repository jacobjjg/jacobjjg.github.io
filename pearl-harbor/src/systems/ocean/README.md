# Ocean

The sea surface everywhere: the open Pacific at the launch point, the reef-fringed coast of Oahu, the calm turbid water of
Pearl Harbor. One draw call: a camera-following geometry clipmap (`clipmap.js`) displaced by a deterministic Gerstner field
(`waves.js`) whose amplitude follows a baked shelter / fetch map (`seastate.js`), shaded (`shaders.js`) with analytic Gerstner
normals + four cascades of a looping FFT detail texture (`detail.js`), Cox-Munk sun / moon glitter, depth-dependent body colour
and transparency over the sea bed, foam, oil and dry docks. Everything is a pure function of `time.visual` (waves) and
`time.sim` (oil, dry docks).

## Public API (`app.getSystem('ocean')`)

| member | meaning |
|---|---|
| `GLSL_OCEAN_DISPLACE`, `getOceanUniforms()` | the wave field in GLSL (`phOceanDisplace(xzGlobal, time)`, `phOceanDisplaceRS(xzRender, time)`): wakes, spray and floating things follow the same surface. Spread the uniforms into your material |
| `heightAt(x, z, t)`, `normalAt(x, z, t, out)`, `displaceAt(x, z, t, out)` | the true (unfiltered) surface at global (x, z), visual time t |
| `seaStateAt(x, z)` | `{ wind, swell, enclosure, hs, depth }` |
| `setOilPatches([{ x, z, radius, strength }])` | oil on the water (max 16), supplied as a pure function of sim time |
| `setDryRects([...])`, `dryLevelAt(x, z, t)` | graving docks: the sea is shut out of up to 4 rectangles; level inside or null (see the header of `index.js`) |
| `params` | live tunables (below) |
| `hooks` | `{ sky, clouds, shadows }`: which optional hooks compiled (sky radiance from the sky system, cloud shadows / cloud mirror from the core hook, the key light's shadow map) |

## Light (round 2)

- **Downwelling light** = sun x facet term x shadow + moon x shadow + the sky system's ambient. The shadow of the key light
  (sun, or the moon at night) is the core cloud-shadow hook `phCloudShadow(vFogViewPos)` times one hardware-filtered tap of the
  sun's shadow map (ships, quays and hulls shadow the water; `?oceannoshadow=1` turns the tap off; falls back without it if the
  shader does not link). The facet weight is 0.9: the wave relief is what the sea shows from altitude.
- **Body colour** (`OPTICS` in `config.js`, linear diffuse albedos): deep ocean `bodyDeep` (research appearance "#0E3E73"),
  island shelf `bodyCoast`, harbor `bodyTurbid` (research "#4A5F58" grey-green), and two shallow-water tints blended in by depth:
  `bodyReef` (turquoise over reef flats and coral sand, e-folding 7 m, research "#2FA39B") and `bodyShoal` (pale olive over the
  harbor's mud flats, 3.2 m). Depth comes from `app.height`. A km-scale mottle, wave-group noise and windrows (streaks along the
  wind) modulate it (`params.bodyMottle`).
- **Reflection**: the sky system's `phSkyRadiance` along the mirror direction (lifted at grazing angles by the slope spread), mean
  rough-sea Fresnel, and the morning's cumulus in the mirror: two lookups of the core cloud mask spread along the line of sight
  by the slope spread, opacity capped at `OPTICS.cloudMirror.max` (0.75), lit sides toward the horizon. Skipped where the
  Fresnel weight is below 0.03 (steep views from above).
- **Whitecaps**: resolved crests close up; world-anchored short-lived specks at the expected coverage once a pixel covers more
  than 1.2-3.6 m (from about 500 m up at 1080p), converging to the mean far away.

## Under a cloud deck (round 4)

`params.overcastMirror` (1.0) x `env.overcast` (the sky system's overcast weight, 0 in the open harbor) mixes the mirrored clear
sky toward the sky system's CIE overcast sky (`env.overcastZenith`, `Lz (1 + 2 sin el) / 3`, melting into the haze colour
`phSkyFog` toward the horizon); the cloud mirror is still drawn over it. Uniform `uOcOvercast` (rgb Lz, a weight), set in
`_prime` every frame. The water body follows `uAmbientSky`, which the sky greys under a deck. Under the launch deck before
sunrise the sea went from royal blue to slate (ln_first, display (30,44,73) sat 0.59 -> (38,46,64) sat 0.40); the open harbor
does not change.

## Tunables

`params` (live): `skyGain`, `glitterGain`, `glitterClamp`, `bedTint`, `debugView` (1 exposure map, 2 depth / foam / oil,
3 normals, 4 roughness / Hs), `cloudMirror` (0 = clear sky only), `cloudMirrorMax`, `cloudMirrorLit`, `cloudMirrorBase`,
`cloudMirrorSky`, `cloudMirrorDepth`, `bodyMottle`. `SEA`, `WAVES`, `OPTICS`, `DETAIL`, `LOD` in `config.js`.

## Round 2 lighting changes

- Cloud mirror: was one lookup along a flattened normal at full opacity - the harbor showed hard white "ice floes" from every
  low camera (film co_row, br_az_close). Now smeared along the line of sight and capped (max 0.75, lit 0.36, base 0.13).
- `bodyDeep` 0.030 / 0.082 -> 0.038 / 0.118 (G / B): the open sea from straight above was a near-black navy (19, 29, 44 / 255).
- `bodyTurbid` (0.062, 0.088, 0.066) -> (0.052, 0.084, 0.078): read olive in the low morning sun; now the research's grey-green.
- Whitecap specks take over from resolved crests sooner (`capRes` 2.4-6 m -> 1.2-3.6 m footprint): between those sizes the
  resolved crests, without the shorter waves that steepen them, hardly broke, and the windward sea from 1-3 km had no whitecaps.
- Wave relief (facet weight 0.65 -> 0.9) and windrow mottling of the open sea.

## Cost

One draw call. Texture reads per fragment: height (2), sea state (2), detail cascades (2 x up to 4), foam (2), sky LUT (3, 6 on
moonlit nights), cloud shadow (2), shadow map (1), cloud mirror (4, only where the Fresnel weight exceeds 0.03).

## Limitations

- From straight above a calm sea in the island's lee is genuinely almost featureless (a dark ultramarine): the mirror holds the
  even zenith sky, glitter is far off-axis at a low sun, there are few whitecaps. Texture there comes from the wave relief and
  the mottle only.
- The cloud mirror uses the 2-D cloud mask, not the rendered cloud volume: shapes match the cloud shadows, not exactly the
  clouds seen in the sky above.
- The shadow-map tap is one hardware PCF sample (soft, no wider filter); outside the shadow map's fitted area there are no ship
  shadows on the water.

## Reconstruction notes

Water colours are appearance estimates from the environment dossier (`research/environment.json`, `weather.harbor.water`), turned
into albedos by eye; the shoal and reef tints and the mottle are interpolated (`"basis": "interpolated"`).

## Round 7 (sh7)

- **Whitecaps in the launch area** (`SEA.whitecapNorth` 1.3 -> 1.2, `config.js`): the crest threshold north of the transition is lower, so the
  Kido Butai's sea shows about 4 % whitecap cover instead of about 3 % (research/environment.json launchPoint: "rough (about
  Douglas 5) on a long heavy swell", wind 20-25 kn; kido_butai.md 5.1). The harbour and the sea round Oahu are unchanged.
- **Oil**: `setOilPatches()` is now fed every frame by the ships system (see the ships README, round 7): leaking wrecks and the
  burning-oil fires darken, calm and sheen the water round Battleship Row from about 08:00. The shading itself is the round-1 code.
- **Oil shading fixed (sh7b, regression of r7)**: once the ships system fed real patches (up to 260 m), the round-1 thin-film sheen
  (interference colours from 0.6 m and 3 m noise, over the whole slick since `4 oil (1 - oil)` peaks at the patch strength 0.62)
  aliased into grainy purple-blue speckle, and the calming (`1 - 0.94 oil`) left a dead sheet without ripples (br_utah_over,
  br_oil, sw_past_arizona). Now: interference colours only on the thin fringe of a slick (oil 0..0.4, peak near 0.1), bands of
  10 m and 2.5 m that are filtered by the pixel footprint (`fMaj`) and fade to no tint where sub-pixel; the oil damps the
  ripples by 55 % (was 94 %) and the micro-roughness by 60 % (was 85 %). The body of a slick stays the dark brown oil body with a
  glossier (F0 0.04) reflection.
- The hull-contact foam / slick ring (ships system) and the wakes (weapons/wakes.js) ride this surface through `GLSL_OCEAN_DISPLACE`.
