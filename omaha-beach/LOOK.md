# Omaha Beach - the look, taken from reference frames

Every shot is built against a reference frame and judged side by side with it. The references are stills of the
landing sequence of *Saving Private Ryan* (1998) and production photographs of it. They are not in this repository
(they are copyrighted): `python3 omaha-beach/tools/fetch_refs.py` downloads them into the local cache
(`$OMAHA_CACHE/refs`, default `~/.cache/omaha-film/refs`). We take the craft of those frames - lens, distance,
density, light, colour, grain - not their shots: every set-up here is our own, at a real place and time of the day.

## What the reference frames have in common

Measured on the stills (display values): luminance p10 0.10-0.12, median 0.29-0.37 on the beach (0.5-0.6 when the
sky or sea fills the frame), p90 0.67-0.76; mean saturation 0.14-0.20; mean colour about (0.36, 0.39, 0.42).

1. **The camera is in the fight.** Head height or lower, 1-60 m from the men, never a clean high view during the
   assault. Men fill 10-60 % of the frame height. A wide view exists only afterwards (the beachhead, hours later).
2. **Long lenses, shallow focus, something close in the foreground.** A gun, a hedgehog beam, a helmet or a
   shoulder, soft and dark, takes a quarter to a half of the frame; the subject is behind it.
3. **Haze eats the distance.** At 100 m contrast is already half gone; at 300 m shapes are pale blue-grey
   silhouettes; the horizon is not visible - sea, smoke and sky merge into one pale field. Nothing far away is dark.
4. **The sky is a bright, flat, pale blue-grey**, the brightest thing in the frame except fire. The sea and the
   sheets of water on the sand mirror it, so water reads *light*, not dark.
5. **Wet sand.** Brown-grey, dark where it is only damp, mirror-bright where water stands in the ripples and
   runnels. The flat is a patchwork of the two.
6. **Density.** A frame holds 15-40 men and 10-25 obstacles, with packs, helmets, rifles, ammunition boxes,
   lifebelts and bodies between them. Obstacles overlap each other in depth.
7. **Colour.** Bleach bypass: about 60 % of the colour gone, hard mid-tone contrast, milky blacks. Uniforms are
   near-black olive, steel is dark with rust, sand is brown-grey. Only fire, blood and rust keep any warmth.
8. **Grain and shutter.** Coarse grain everywhere. A narrow shutter (45-90 degrees): moving men and flying sand are
   sharp, staccato, not smeared. Splashes of water and sand hang in the air as distinct drops and clods.
9. **Smoke is pale and thin**, grey-white drifting veils that lower contrast; black oil smoke only directly above
   something burning, and soft-edged.
10. **Fire** is yellow-white at the core, orange at the edge, with a glow on the wet sand below it.

## Rules for our shots

- Lens 50-135 mm; camera height 0.3-1.8 m above the ground or deck, or a real firing position looking down at no
  more than 15 degrees. Wide (24-35 mm) only inside a landing craft.
- Always a foreground element within 3 m of the lens, out of focus.
- The subject distance sets the time and place, not the other way round: choose the tide, the sector and the
  position so that the men are 5-120 m from the lens.
- Faces only in passing and never the subject (ours do not hold up); backs, helmets, hands, silhouettes do.
- Haze: visibility about 1.5-2.5 km in the render (denser where smoke drifts), pale blue-grey, not brown.
- Render neutral (no look in the render); the look is `tools/grade.py --look beach` on the frames.
- Motion blur shutter 0.25 (90 degrees) for battle; 0.5 only for calm shots.
- Every shot script names its reference frame; `tools/compare.py` writes the side-by-side that is the review.

## Reference frames and what each is for

| id | file in the cache | what it shows | used for |
|----|-------------------|---------------|----------|
| R1 | spr/spr014.jpg | over an MG 42 on a Lafette onto the flat: hedgehogs in the shallows, men on wet sand | `r01_mg_view` |
| R2 | spr/spr006.jpg | hedgehogs from the sand against the bright sky, surf behind | obstacle close-ups |
| R3 | spr/spr011.jpg | a landing craft burning in the surf, fire reflected in wet sand | burning craft |
| R4 | spr/spr013.jpg, spr016.jpg | men behind hedgehogs at ground level, medics, sand kicked up | the flat at ground level |
| R5 | spr/spr020.jpg | the water's edge afterwards | aftermath |
| R6 | spr/spr025.jpg | the beachhead hours later from the bluff | the closing wide view |
| R7 | dday/barge.jpg | inside the landing craft as the ramp drops, from behind the men | ramp drop |
| R8 | spr/spr007.jpg, spr008.jpg | faces in the craft on the run-in | the run-in (backs and helmets in ours) |
| R9 | dday/mitrailleuse.jpg | the MG 42 firing, muzzle flash and gas | muzzle flash, gun smoke |
