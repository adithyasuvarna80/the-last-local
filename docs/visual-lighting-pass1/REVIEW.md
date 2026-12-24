# First lighting pass — feedback checkpoint

Branch: `audit-train-night-visuals`. This pass stops before surface-material tuning and the separate shadow-light experiment. No mesh geometry, normals, controls, physics or story logic changed. Existing scripted ceiling multipliers and event timing remain unchanged.

## FPS diagnosis

WebGL renderer string: `ANGLE (AMD, AMD Radeon(TM) 610M (0x00001506) Direct3D11 vs_5_0 ps_5_0, D3D11)`.

This is hardware rendering, not SwiftShader. Headed Chrome 159, isolated context, medium quality, 1280 × 720, DPR 1. All measurements use the same fixed aisle camera (0, 1.57, 3.4), zero rotation, FOV 68. A test-only wrapper fixes the camera at render time; it does not modify game source or story state. Each fresh New Game is warmed up before an eight-second sample. World animation remains active.

| Configuration | FPS |
|---|---:|
| Original lighting, bloom on | 15.71 |
| Original lighting, bloom off | 21.16 |
| Original lighting, bloom on, 640 × 360 drawing buffer | 60.00 |
| Original lighting, bloom on, repeat | 16.48 |
| First lighting pass, full resolution | 15.87 |
| First lighting pass, full resolution, repeat | 16.63 |

Baseline mean 16.10 FPS; first-pass mean 16.25 FPS: approximately **+1%**, within the 5% regression limit. Raw frame timings and full-frame renderer counters are in `performance.json`.

Bloom off improves FPS by about 31% relative to the two-run baseline mean. Halving each rendering dimension reduces pixel count by 75% and reaches approximately 60 FPS. This strongly indicates pixel/shading/render-target cost, including bloom, as the main bottleneck in this test. It does not isolate GPU timings for every pass. Four-sample HDR render targets and multiple active point lights are additional potential contributors, not separately measured causes.

The earlier audit averaged 21.83 FPS across four different views and a different session. The current original-lighting aisle measurements are lower. Hardware acceleration is confirmed in both sessions; background load/power conditions were not controlled, so the discrepancy cannot be attributed definitively. This fresh before/after comparison is the relevant regression test for this pass. Do not claim that lowering bloom strength itself reduces bloom's computational cost: the pass still performs its blur work. No permanent resolution, MSAA or quality reduction was made.

## Reference images

[Before](reference-before.png) · [After](reference-after.png)

Both are captured at 1012 × 813 with identical camera position (0, 1.57, 3.4), X rotation 0.15 radians, FOV 68, DPR 1. This reproduces the attached screenshot's composition closely; exact original camera metadata was unavailable. UI scale differs slightly. World animation and moving lamps are not frozen. Screenshots are separate from the 1280 × 720 performance test.

## Complete setting ledger for this pass

| File | Setting | Before | After |
|---|---|---|---|
| src/game.ts | Train fog color | 0x0a1119 | 0x030609 |
| src/game.ts | Train fog density | 0.028 | 0.045 |
| src/game.ts | Train exposure | 1.15 | 0.9; other environments retain 1.15 |
| src/game.ts | Output color space | implicit sRGB default | explicit SRGBColorSpace |
| src/game.ts | Shadow-map type | PCFSoftShadowMap, deprecated and falling back | PCFShadowMap |
| src/core/postfx.ts | Train bloom strength | 0.3 medium / 0.4 high | 0.08 |
| src/core/postfx.ts | Train bloom threshold | 0.82 | 1.3 |
| src/core/postfx.ts | Train bloom radius | 0.7 | 0 |
| src/world/train.ts | GLB ceiling light Y | 2.72 | 2.35 |
| src/world/train.ts | GLB ceiling light range | 7 | 5.4 |
| src/world/train.ts | GLB ceiling light base intensities, Z -7/-2.3/2.3/7 | 25 each | 2.4 / 5.5 / 6.5 / 3.2 |
| src/world/train.ts | Fallback ceiling light base intensity | 15 | 5.5 |
| src/world/train.ts | Tube emissive intensity base | 0.45 | 2.8 |
| src/world/train.ts | Passing orange lamp intensity in train environment | 70 | 12 |
| index.html | Favicon declaration | absent | base-aware favicon.svg link |
| public/favicon.svg | Favicon asset | absent | new small train icon |

Tube emissive intensity rises while direct light and bloom drop: the visible tubes retain their glow rather than having the whole ceiling provide the apparent glow. All bases continue to use the existing steady/dim/flicker/off multiplier. Exterior/building bloom values are retained. Orange spill was reduced because it dominated the dimmed interior; lamp motion and timing are unchanged. Ceiling light positions were offset farther below the roof to reduce near-surface hotspots. No new post-processing passes or lights were added.

The fog was already dark in the original; the white wash was principally bloom and illumination, not white fog. Its darker color and increased density now help the far end recede. Broad ceiling illumination still exists because the current lights are unshadowed point sources. Faces are dimmer, and their readability is an explicit feedback item. Occlusion/contact shadows are intentionally deferred to the separately benchmarked shadow experiment.

Source snapshots ending in `.before` preserve the exact uncommitted input to this pass, so later reviews can distinguish these changes from pre-existing user edits. Audit artifacts are the only other files added.

## Validation and next step

Build/typecheck and `git diff --check` passed. The existing large-bundle build warning remains. Scene 1 completed naturally in the built preview on port 4173, without dialogue skipping or state forcing. The observed transition entered TRAIN_2 with flicker, then dim lighting and the train stopped. No game console errors or warnings were observed. See `scene1-result.json` and `scene1-complete.png`. An earlier development-server run was discarded after a reload. The automation lost its detailed polling array at the end; the result file explicitly records that limitation and the milestones preserved in tool output rather than claiming a complete per-line trace.

Await feedback on this image before material work or shadow-light work. The eventual shadow experiment must compare its own enabled/disabled FPS and remove the light if its cost exceeds 5%. High-quality performance, the procedural fallback, full exterior traversal and mobile layouts are not covered by this pass.
