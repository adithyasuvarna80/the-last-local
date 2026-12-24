# Rendering cost diagnosis

No source or permanent settings were changed for this task. Tests used the already-built first-lighting-pass version at http://127.0.0.1:4173 in an isolated, headed Chrome 159.0.8154.113 session. All toggles were temporary in-memory diagnostic overrides; the baseline was restored before closing the test browser.

WebGL unmasked renderer: **ANGLE (AMD, AMD Radeon(TM) 610M (0x00001506) Direct3D11 vs_5_0 ps_5_0, D3D11)**. This is hardware rendering, not SwiftShader/software.

## Method

Medium quality, 1280 × 720 CSS viewport and drawing buffer at DPR 1. Same camera throughout: position (0, 1.57, 3.4), rotation (0, 0, 0), FOV 68. New Game was started with a real click. For this rendering benchmark only, the story director update callback was paused and camera pose was fixed immediately before rendering. The main game loop, physics, characters, moving exterior and renderer continued running. This is a controlled rendering diagnostic, not a story-completion playtest.

Each condition restores all other settings to baseline, warms up for 2.5 seconds, then samples actual frame completion intervals for eight seconds. Each requested variant was run twice, with later tests in reverse order. Baseline ran four times interspersed throughout. Frame counts cover the complete composer, including shadows and fullscreen passes. Measurements are saved in `measurements.json`; aggregates and renderer information are in `summary.json`.

## Results

| Single changed factor | Mean FPS | Observed FPS range | Runs |
|---|---:|---:|---:|
| Baseline | **17.05** | 15.68–18.41 | 4 |
| Bloom off | 17.67 | 16.99–18.36 | 2 |
| Other artistic post-processing off: grade/grain/vignette/chromatic aberration | 17.06 | 16.56–17.56 | 2 |
| Entire post-processing pipeline bypassed | 22.52 | 18.23–26.82 | 2 |
| Shadows off | 16.92 | 16.24–17.61 | 2 |
| Seven extra passing-lamp lights off | 17.83 | 15.31–20.35 | 2 |
| Half width and height: 640 × 360 drawing buffer | **50.03** | 40.05–60.01 | 2 |
| Additional isolation test: HDR target MSAA off, all passes retained | **22.12** | 22.02–22.22 | 2 |

Bloom-off retains the grade and OutputPass. Grade-off retains bloom and OutputPass. Entire-post-off renders the scene directly to the canvas with ACES and sRGB still enabled; it also bypasses the composer's multisampled HDR targets, so that result cannot be attributed solely to artistic effects. MSAA-off changes only the two composer target sample counts from 4 to 0, retaining HDR and all passes. Half resolution halves both dimensions (75% fewer pixels); it does not change CSS/UI size or geometry.

The extra-light isolation removes only the seven non-ceiling, nonzero-intensity passing lamps, retaining all four ceiling lights and the inactive flashlights. An earlier exploratory test removed *all* ancillary lights and reached 26.53 FPS once, but also removed the zero-intensity flashlight's shadow rendering. It is recorded separately as `all-ancillary-lights-off`, is confounded, and must not be used as an isolated light-cost result.

## Findings

1. **Pixel work and HDR/MSAA target cost are the strongest demonstrated causes.** Half resolution gives approximately 2.94× baseline FPS. MSAA-off gives approximately 30% higher mean FPS and was consistent in both samples. This indicates substantial GPU pixel/render-target cost; no GPU timestamp profiling was performed, so bandwidth versus shader time cannot be separated precisely.
2. **Bloom alone is not demonstrated to be the dominant cause.** Its approximately 4% mean improvement is within the session's baseline variation. The other artistic pass showed effectively no change. Lower bloom strength/threshold tuning does not remove the blur passes and should not be presented as a performance optimization.
3. **Shadow work is wasted in Scene 1, but not the main measured FPS bottleneck.** Turning shadows off drops full-frame draws from 228–232 to 159–163 and triangles from roughly 132,000 to 68,600. The zero-intensity player spotlight still has castShadow enabled. It renders geometry even when its visible illumination is off. Despite this, the shadow-off FPS samples overlap baseline and show no reliable gain.
4. **Extra lights are not proven to be the main problem.** The isolated lamp test varies from 15.31 to 20.35 FPS, overlapping baseline. Removing them also changes the image. Do not remove visible lighting based on the exploratory combined result.
5. **Results vary across and within sessions.** This session's baseline is 15.68–18.41 FPS, versus earlier reported values around 16–22 depending on view and session. The GPU is hardware-accelerated in all tests. Background GPU load, thermal/power conditions and presentation timing were not controlled. Small differences cannot establish causality; the table includes ranges for that reason. No game console exceptions/errors were captured.

## Proposed fixes — not applied

1. Test composer target samples **4 → 0** on medium quality first. It is the strongest isolated candidate, with all effects retained. Compare edge aliasing; optionally test 2 samples as a visual/performance compromise, but 2 samples were not measured here. No new anti-aliasing pass is proposed.
2. If more FPS is needed, test a rendering pixel ratio around **0.75**, with UI at native resolution. Only 0.5 was measured, so no FPS promise is made for 0.75. Offer an explicit resolution setting rather than silently reducing it. Keep the first visual pass's full-resolution baseline for regression comparisons.
3. Gate the player's shadow rendering while its light is off. This removes confirmed unused work without changing flashlight/story behavior. Benchmark it independently; do not promise an FPS improvement based on these samples.
4. Keep the existing bloom and grade appearance for now. If necessary, separately benchmark lower bloom processing resolution or a quality-tier bloom toggle. Do not disable story-driven grading or add passes without approval.
5. Keep the four ceiling sources and defer lamp culling until a repeatable benefit is demonstrated. No mesh/normal edits, triangle reduction or gameplay changes are proposed.

Before accepting a fix, repeat paired tests with the same camera and settings on a stable power profile, then replay Scene 1 with the unmodified director. Any new shadow light remains a separate later experiment with its own 5% cost limit.
