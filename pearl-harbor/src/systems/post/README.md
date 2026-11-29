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
| `getState()` | `{ enabled, bloom, samples, scale, fps, fade, letterbox, news, flash, passes, adaptive }` |
| `render(app)` | what `app.renderFn` calls |

URL parameters: `nopost=1`, `bloom=0|1` (override the tier), `scale=0.75` (fixed internal scale, no adaptation).

### Director contract (all optional, read every frame from `app.getSystem('director').state` in doc mode)

| field | effect |
|---|---|
| `fade` 0..1 | to black (after the grade, so black is black; dither stays on to keep the ramp smooth) |
| `letterbox` 0..1 | 2.39:1 bars drawn in the shader; no bars when the window is already wider than 2.39 |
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

## Adaptive resolution

Only the internal HDR target is scaled (0.6 .. 1.0 of the drawing buffer); the canvas, the HUD and the bloom pyramid keep
their size and the composite upsamples bilinearly. `app.uniforms.uResolution` is set to the HDR target size while the scale is
not 1 so `gl_FragCoord`-based shaders stay correct. Rule: smoothed fps below 50 for 1 s -> one step (0.1) down; above 57 for
3 s -> half a step up; after an up-step that had to be undone within 6 s the wait doubles (max 60 s); 1.2 - 1.5 s cool-down
after every change; frames longer than 99 ms and hidden tabs are ignored. Simulated: 30 fps reaches 0.6 in about 9 s,
60 fps returns to 1.0 in about 40 s, 57 fps holds.

## Performance

- Draw calls: 1 (composite) + 9 for bloom = 10 full-screen triangles; measured +10 calls, +10 triangles in `app.stats`.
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

The newsreel look is an emulation, not a measurement: the spectral weights approximate a 1940s panchromatic negative, and the
grain, flicker, weave, dust and scratch amounts were set by eye against period newsreel footage as remembered, not sampled
from a scan (`"basis": "interpolated"`). No footage of the attack is reproduced.
