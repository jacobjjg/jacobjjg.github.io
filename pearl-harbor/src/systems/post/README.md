# Post

System id `post`, update order 90. The final image pipeline: it sets `app.renderFn` in `init` and renders
`app.view.scene` with `app.view.camera` (never `app.scene` directly, so the map system's `setView` works).

```
scene ──► HDR target (RGBA16F, MSAA = quality.msaa, depth; the scene's log-depth shaders run unchanged)
      ──► bloom (only when quality.bloom, or ?bloom=1):
            bright pass + 13-tap downsample to 1/2 (Karis-weighted 2x2 groups, soft-knee threshold on EXPOSED radiance)
            13-tap downsample 1/4, 1/8, 1/16, 1/32  ──►  9-tap tent upsample chain, per-level weights
      ──► composite (one full-screen pass to the canvas):
            exposure (app.env.exposure) · + bloom · lens vignette · flash · ACES filmic (identical to
            THREE.ACESFilmicToneMapping) · sRGB encode · documentary grade · newsreel emulation ·
            film grain · letterbox / pillarbox mattes · fade · triangular dither
      ──► FXAA (round 7; medium / high / ultra): the composite renders into an 8-bit target (luma in alpha, taken before
            the grain), one more full-screen pass anti-aliases the graded picture onto the canvas. Low: no target, no pass.
```

| file | what |
|---|---|
| `index.js` | everything: shaders, targets, adaptive resolution, director looks |
| `../../../dev/scenes/pa_post.js` | test chart: HDR emitters 0.5..64, glitter-sized hot points, grey ramp, dark gradient, colour chart |

If the half-float target cannot be created (no `EXT_color_buffer_float` / incomplete framebuffer), with `?nopost=1`,
or when `app.quality.post === false`, `app.renderFn` stays `null` and core renders directly (a warning is logged).

## Public API (`app.getSystem('post')`)

| member | meaning |
|---|---|
| `enabled` | `false` = render the view straight to the canvas with the renderer's own tone mapping (A/B comparison) |
| `tuning` | the live parameter set below (plain numbers, change at any time) |
| `override` | `null` or `{ fade, letterbox, look, lookAmount, flash }` - replaces the director's values (tests, explore-mode effects) |
| `scale` / `setScale(s, keepAdaptive = false)` | internal resolution of the HDR target relative to the drawing buffer (0.25..1). Setting it by hand turns adaptation off |
| `adaptive` | adaptive resolution on / off (always off in `?manual=1` / `?capture=1`) |
| `getState()` | `{ enabled, bloom, samples, scale, fps, fade, letterbox, news, flash, passes, adaptive, aa }` (`aa`: `'fxaa5'` / `'fxaa8'` / `'fxaa10'` or `'none'`, round 7) |
| `render(app)` | what `app.renderFn` calls |

URL parameters: `nopost=1`, `bloom=0|1` (override the tier), `scale=0.75` (fixed internal scale, no adaptation),
`fxaa=0|1` (round 7: force the FXAA pass off / on whatever the tier). Module exports: `TUNING`, `FXAA_TIERS`.

### Director contract (all optional, read every frame from `app.getSystem('director').state` in doc mode)

| field | effect |
|---|---|
| `fade` 0..1 | to black (after the grade, so black is black; dither stays on to keep the ramp smooth) |
| `letterbox` 0..1 | 2.39:1 bars drawn in the shader; no bars when the window is already wider than 2.39. On portrait screens the matte ratio eases to 4:5 (ratio = mix(0.8, 2.39, smoothstep(0.6, 1.2, aspect))): a 390 x 844 phone gets a 488 px picture with 178 px of black above and below for the HUD (was a 163 px band) |
| `look` `'colour'` \| `'newsreel'` | newsreel emulation. It snaps on cuts / seeks / in capture mode and eases over 0.4 s if it changes inside a shot |
| `lookAmount` 0..1 | explicit newsreel amount (overrides `look`; lets the director key a transition) |
| `flash` 0..1 | white-out on scene light before tone mapping (`hdr * (1 + 6f) + 10 f²`) |
| `dissolve` | nothing to do here: the director's `director-dissolve` quad (camera child, HDR texture, falling opacity) is part of the scene, so it is blended in linear HDR inside the scene target and then goes through bloom, tone mapping and grade like everything else. Verified with `dev/scenes/dir_demo.js` at mix 0.5 |

## The grade (`post.tuning`)

Applied after ACES, on sRGB-encoded values. Deliberately small: the picture should look like well-exposed film, not like a filter.

| parameter | default | meaning |
|---|---|---|
| `bloomThreshold` | 1.35 | exposed radiance where bloom starts (a sunlit white hull is about 1.0, so only glitter, fire, flashes and the sun disc pass) |
| `bloomKnee` | 0.45 | soft knee |
| `bloomClamp` | 48 | per-texel clamp before blurring (sun disc, fireflies) |
| `bloomStrength` | 0.55 | gain of the summed pyramid |
| `bloomWeights` | `[0.42, 0.27, 0.17, 0.09, 0.05]` | weights of the 1/2 .. 1/32 levels: tight core, short skirt, no frame-wide haze |
| `lift` | 0.014 | black level (1.4 % grey) |
| `shoulder` | 0.05 | highlight roll-off: display white ends at 0.975 |
| `contrast` | 1.035 | around 0.45 |
| `saturation` | 0.93 | |
| `split` | 0.018 | warm highlights / cool shadows (per-channel offset at the extremes; fades out toward pure black) |
| `splitShadow` | 0.4 | share of `split` on the cool (shadow) side. Round 2: at 1 it pushed every dark grey in sky light toward navy (a ship's shadow side, wing undersides) |
| `nightSaturation` | 0.55 | day-for-night: saturation is multiplied by this at `app.env.nightGrade` 1 (moonlight, deep twilight; the sky system ramps it to 0 by sunrise + 3 deg). Without it the moonlit sea was a saturated royal blue |
| `shadowSaturation` | 1.0 (off) | saturation of the deepest tones (display luminance 0.02 -> 0.3 ramps it back to 1). Tried at 0.65: it also greyed the open sea, which sits at the same display level as a dark hull in shade |
| `nightShadowSaturation` | 0.7 | round 4: `shadowSaturation` x mix(1, this, `env.nightGrade`) - the deepest tones lose colour first by night (mesopic vision); day frames untouched. The navy of the sea under the launch deck at 05:58 was still saturated after the overcast light |
| `toe` / `toeKnee` | 0.3 / 0.3 | round 4: display-space toe lift for dim displays - display luminance l x (1 + toe (1 - l / knee)^2) below the knee (black stays at `lift`, mid grey and above unchanged, monotonic for toe < 3, hue kept); scaled by 1 - 0.6 x `env.nightGrade`. The shadow side of a 5-D sphere at 07:55 (lit-probe, 960x540 medium): (20,25,30) -> (23,28,34), its underside 16 -> 19, 18 % grey and lit sides unchanged. 0 = round 3 |
| `stock` | 1.0 | round 7: period colour stock - a luminance-preserving channel response after the 16 mm Kodachrome of the day's colour record: reds / oranges keep their saturation, foliage greens lean olive, sea and sky blues deepen slightly toward cyan. Rows of the matrix sum to 1 and the result is renormalised to the input luminance, so greys, exposure and `tools/lit-check.mjs` do not move; off under the newsreel look. 0 = the round-6 grade |
| `fxaa` | null | round 7: null = by tier (`FXAA_TIERS` low 0, medium 5, high 8, ultra 10 edge-search steps per side), true / false = forced |
| `fxaaContrast` / `fxaaRelative` / `fxaaSubpix` | 0.0312 / 0.125 / 0.75 | FXAA thresholds on display luma (an edge is processed above max(contrast, relative x brightest neighbour)) and the sub-pixel blend |
| `vignette` | 0.2 | corner darkening, applied to scene light |
| `grain` | 0.02 | amplitude at mid grey; strongest in mid-tones; 1 grain = 1 px at 1080p |
| `dither` | 1.0 | triangular dither in 8-bit LSBs |
| `newsGrain` `newsFlicker` `newsWeave` `newsDust` `newsScratch` `newsContrast` `newsVignette` `newsFps` | 0.075, 0.07, 0.0014, 1, 1, 1.14, 0.55, 18 | newsreel: grain, exposure flicker, gate weave (fraction of the frame), dust and scratch amounts, curve, vignette, cadence of the defects |
| `targetFps` `minScale` `scaleStep` | 55, 0.6, 0.1 | adaptive resolution |

Newsreel look: 4:3 pillarbox with rounded gate corners, panchromatic black-and-white (R 0.27, G 0.56, B 0.17), S-curve with
milky blacks, a 4-tap softening, stronger halation (bloom x1.7), flicker, weave, coarse grain, a few white / black dust specks
per frame and one or two short-lived vertical scratches. Everything is hashed from a film-frame counter.

**Determinism.** Live: grain is seeded by `app.time.frame`, the newsreel cadence by accumulated real time. In
`?manual=1` / `?capture=1` both are derived from the timeline (`time.doc` in doc mode, `time.sim` otherwise), so the same
time gives the same file whatever was rendered before (checked: identical md5 for the chart before / after a round of other looks and scale changes).

### The tone curve and the night grade (round 2)

Per pixel: scene-linear HDR x `env.exposure` -> shadow lift (strength `env.shadowLift`, pivot 0.03, mid grey 0.18 held; see
`tone.js`) -> ACES filmic -> sRGB -> grade (saturation x the night factor, contrast, toe (round 4), split, shoulder, black lift).
`tone.js displayValue()` includes the toe at its day strength (the shader scales it down at night), so `tools/lit-check.mjs`'s
display columns rose by 2-3 levels at the dark end in round 4. Exposure itself
is folded into the lights by the sky system (`LOOK.adapt`, a function of the key light's level only); `env.exposure`,
`env.shadowLift` and `env.nightGrade` are pure functions of the sun's elevation, so a cut or seek gives the same frame. Key values
(`tools/lit-check.mjs`, display 0..255 of an 18 % card facing the key light / lit by the sky alone):

| time | sun elev. | exposure | lift S | night | card -> key | card -> sky |
|---|---|---|---|---|---|---|
| 03:45 moonlight | -37 | 1.70 | 3.0 | 1 | 58 | 21 |
| 05:58 nautical twilight (moon key) | -7 | 1.47 | 2.6 | 0.9 | 22 | 33 |
| 06:27 sunrise | -0.2 | 1.25 | 1.85 | 0.4 | 37 | 54 |
| 07:02 | 6.6 | 1.10 | 1.65 | 0 | 138 | 60 |
| 07:55 - 12:00 | 17 - 46 | 1.0 - 0.92 | 1.5 | 0 | 121 - 124 | 47 |
| 17:10 low sun | 1.6 | 1.22 | 1.82 | 0 | 113 | 65 |

Day value of the lift 1.5 (round 1: 1.0): a 6 % dark grey paint in shade (-4.2 stops under mid grey) prints at about 24 / 255
instead of 17-21, mid grey and everything brighter unchanged. Night is graded the way day-for-night was printed: lifted toe
(S 3), raised exposure, desaturated (0.55), the moonlight tinted blue by the sky system (`LOOK.moonTint`).

## Anti-aliasing (round 7)

The HDR target is multisampled (`quality.msaa`: medium 2, high / ultra 4), but the resolve averages **scene-linear** radiance:
a dark mast, hull or wing against a bright sky, cloud or sun glitter resolves to a mid value that the tone curve maps back near
white, so the edge prints as a staircase again (the capsized hulls of g3-02, masts and rigging, aircraft against cloud). FXAA
runs after the grade on display-referred values, where that does not happen. It is purely spatial (no history, no jitter), so
a seek and playback draw the same frame (THE STATELESS RULE). The luma it searches on is written to the alpha of the 8-bit
target before the grain is added, so it follows the picture and not the noise; the matte and fade are applied to it.
Cost: one 8-bit full-resolution target (8.3 MB at 1080p) and one pass of 5 taps per pixel plus, on edge pixels only, 4 more
and 2 x the search length (medium 5, high 8, ultra 10). At 'low' nothing changes (phone budget). No sharpening is applied:
without a temporal filter a sharpen of the FXAA result would shimmer on rigging and sea glitter.

## Adaptive resolution

Only the internal HDR target is scaled (0.6 .. 1.0 of the drawing buffer); the canvas, the HUD and the bloom pyramid keep
their size and the composite upsamples bilinearly. `app.uniforms.uResolution` is set to the HDR target size while the scale is
not 1 so `gl_FragCoord`-based shaders stay correct. Rule: smoothed fps below 50 for 1 s -> one step (0.1) down; above 57 for
3 s -> half a step up; after an up-step that had to be undone within 6 s the wait doubles (max 60 s); 1.2 - 1.5 s cool-down
after every change; frames longer than 99 ms and hidden tabs are ignored. Simulated: 30 fps reaches 0.6 in about 9 s,
60 fps returns to 1.0 in about 40 s, 57 fps holds.

## Performance

- Draw calls: 1 (composite) + 9 for bloom = 10 full-screen triangles; measured +10 calls, +10 triangles in `app.stats`.
  Round 7: + 1 for FXAA at medium / high / ultra. Measured (full film frames doc 450.2 / 1065.6 / 1229.8, 1280x720,
  software GL with a readPixels after each frame, round-6 vs round-7 code in one session): low 0.91 / 1.02 / 1.00 (no pass
  added), medium 1.09 / 0.98 / 1.00, high 1.05 / 1.07 / 0.96 of the round-6 frame time, sky, clouds and post changes together.
- Fragment load: 1.0 full-resolution pass (composite: 1 scene fetch + 1 bloom fetch, 5 scene fetches with the newsreel on)
  + about 0.67 of a pass for the whole bloom pyramid (13-tap at 1/4 area and below, 9-tap up) = **1.7 full-screen-pass
  equivalents** against the budget of 6.
- Memory at 1080p: HDR target 16.6 MB (x4 colour samples + depth with MSAA 4), bloom pyramid about 11 MB.
- **GPU time is not measured**: the only GPU available to the build was software GL (SwiftShader), where timings mean nothing.
  The 3 ms / 1080p budget is expected to hold on a mid-range GPU (two texture fetches in the big pass) but must be confirmed on hardware.

## Testing

```
node tools/shot.mjs --sys post --scene dev/scenes/pa_post.js --query "bloom=1" --out chart.png          # low tier has bloom off by default
node tools/shot.mjs --sys sky,ocean,terrain,post --t 07:55 --cam "-600,80,400,1887,0,2077,40" --q high --out after.png
# in --shots files:  "eval": "app.getSystem('post').override = { look: 'newsreel' }"   |   "... .enabled = false"  (before / after in one session)
```

## Limitations

- No depth of field, motion blur, lens flare, chromatic aberration or auto-exposure (exposure is the sky system's `env.exposure`).
- The newsreel pillarbox crops the sides of the frame; it does not re-frame the shot.
- During a director cross-dissolve at an internal scale below 1 the outgoing image is rendered at full drawing-buffer size while
  `uResolution` holds the scaled size: screen-space effects in that pre-pass are slightly off for the length of the dissolve.
- With post off (`?nopost=1`) built-in materials receive their fog AFTER tone mapping (three.js chunk order kept by
  `core/atmosphere.js`), so haze is more saturated than with post on, where fog is mixed in linear HDR and tone-mapped with the
  rest (the contract's colour pipeline). Looks tuned without post will shift; see the report's requests for core.
- Transparent canvas / alpha output is not supported (alpha is forced to 1).

## Reconstruction notes

The period colour stock (round 7) is a hand-set approximation of how 1940s reversal colour film (16 mm Kodachrome, the stock of
the colour footage and photographs of the day) renders hues, not a measured characteristic curve: it changes hue and
saturation only, never luminance (`"basis": "interpolated"`).

The newsreel look is an emulation, not a measurement: the spectral weights approximate a 1940s panchromatic negative, and the
grain, flicker, weave, dust and scratch amounts were set by eye against period newsreel footage as remembered, not sampled
from a scan (`"basis": "interpolated"`). No footage of the attack is reproduced.
