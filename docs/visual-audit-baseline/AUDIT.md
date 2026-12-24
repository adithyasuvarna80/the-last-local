# Train lighting audit — Phase 1

Branch: `audit-train-night-visuals`, created from `my-lighting-branch` at `9fef25e9b78b03800e3aabe991e62c2dac0704b8`. Existing uncommitted source changes and GLBs are part of this baseline and were preserved. No game source, geometry, materials, lights, controls, physics or story logic were edited. Only this evidence directory was added; the build regenerated ignored dist output.

## Baseline

Local Vite server, headed Chrome 159.0.8154.113, isolated browser context, 1280 × 720, DPR approximately 1, default **medium** quality, bloom enabled. GPU: AMD Radeon 610M through ANGLE/D3D11. Browser audio muted. Build/typecheck passed; Vite reports a large bundle warning.

Each view was reached using real keyboard input from a fresh New Game. The player remained stationary during a six-second sample. Camera sway, character animation and moving exterior remained active. Exact camera/player transforms and input timings are saved in `metrics.json` and `capture-plan.json`. These are stationary player viewpoints, not artificially frozen world snapshots. Timed inputs alone will not reproduce exact transforms at a different FPS; use recorded transforms for a separate visual comparison fixture and real inputs for gameplay verification.

| View | Average FPS | Full-frame draw calls, range | Full-frame triangles, range |
|---|---:|---:|---:|
| 01 Aisle | 20.09 | 228–232 | 132,053–132,273 |
| 02 Closer to friends | 22.05 | 194–197 | 128,909–129,081 |
| 03 Oblique window | 22.16 | 178–183 | 127,741–128,033 |
| 04 Side window | 22.99 | 51–54 | 117,305–117,489 |

Mean of the four view averages: **21.83 FPS**. The corresponding 5% lower bound is **20.73 FPS**. This is a short-sample baseline, not a hardware-independent performance promise. Repeat the same settings and camera transforms, preferably with multiple samples on both versions, before accepting Phase 2. Do not compare high quality against this medium baseline.

Counters were reset around the entire existing PostFX.render call with renderer.info.autoReset temporarily disabled; counts include scene, shadow and fullscreen post-processing work. Default renderer.info at the end of the composer would only describe the final pass. Instrumentation was restored after each sample and did not change scene rendering or gameplay.

Errors: six resource-error console entries across the initial run and four captures; a follow-up isolated reproduction identified `/favicon.ico` returning 404. No JavaScript exceptions observed. Warning: `PCFSoftShadowMap has been removed. Using PCFShadowMap instead.` Full logs are in `browser-log.json`. Scene 1 completion and zero-error acceptance remain Phase 3 work.

Screenshots: [aisle](01-aisle.png), [friends](02-friends.png), [oblique window](03-window.png), [side window](04-side-window.png). All four images were visually inspected.

## Current pipeline and assets

- Installed project targets Three.js r187; retain it.
- ACESFilmic is already enabled; exposure **1.15**. Runtime output is correctly **sRGB**, inherited from the renderer default. Explicitly assigning it would document intent, not fix an existing color-space fault.
- Existing chain: RenderPass → UnrealBloomPass → custom grade → OutputPass. No missing output conversion. Bloom: strength **0.3 medium / 0.4 high**, threshold **0.82**, radius **0.7**. Constructor strength 0.32 is overridden by quality settings.
- Grade: grain 0.07, vignette 0.55, static chromatic aberration 0.0012 plus story-driven additions, cold tint and power 1.06. Train fog density 0.028. No environment map or hemisphere fill in the train.
- Four ceiling point lights: color 0xd9f0eb, intensity **25** with GLB / **15** fallback, range **7** with GLB, decay **1.7**, positions (0, 2.72, -7/-2.3/2.3/7). None cast shadows. Seven moving exterior lamps: orange, intensity 70, range 22, decay 1.8, no shadows. Zero-intensity story and flashlight lights are also present.
- Player flashlight casts shadows at 512 medium / 1024 high but is off during Scene 1. Exterior moon uses 1024 medium / **2048 high**, outside the requested default budget; exterior group is hidden during the train scene.
- Scripted ceiling multiplier: steady 1, dim 0.55, flicker 0.12/0.7, off 0. Tube GLB emissive intensity = **0.45 × multiplier**. Preserve all event timing, switches and multiplier behavior.
- GLBs genuinely load: `mumbai_local_exterior.glb` for playable train and exterior, `rail_track_10m.glb` for exterior. Procedural train is hidden. Train GLB has 14 meshes/materials; track has 3. Both are glTF 2, with no declared compression extensions, animations or embedded images. No decoder or mixer work is needed. All 14 loaded train meshes have normal attributes; flatShading is false. This is structural inspection, not a formal glTF validator run.
- GLB surfaces have no color/normal texture maps. Blender Noise/Bump node detail is absent from the runtime material. Generated scenery color textures inspected at runtime are tagged sRGB.

## Ranked findings and proposed changes — not applied

1. **Severe bloom haze and broad white highlights.** Ceiling details disappear and white wall panels bloom like light sources. Reduce existing bloom strength from 0.3/0.4 toward 0.10–0.18, raise threshold from 0.82 toward 1.1–1.3, reduce radius from 0.7 toward 0.35–0.5. Tune tube emissive base from 0.45 only as needed after controlling direct light. Preserve its scripted multiplier. No new passes.
2. **Interior is too bright and lacks spatial contrast.** The floor, walls and seats read as broadly illuminated daylight; ceiling point lights overlap across the carriage. Start testing ceiling base intensity around 6–10 instead of 25 and exposure around 0.85–1.0 instead of 1.15. Build a restrained source-aligned key/fill/rim arrangement using the existing tube positions, asymmetric intensity and restrained reach. Any added fill must follow the existing ceiling multiplier and go dark with it. Keep windows dark; do not use a bright global environment. Exact final values require image comparisons.
3. **Missing contact shadows and light leaking through fixtures/walls.** No active ceiling source casts shadows; benches and passengers lack grounding. Test one tightly fitted, tube-motivated shadow-casting spotlight at 1024 and retain cheaper non-shadow fill/rim sources. Avoid point-light cube shadows. With the existing flashlight, aim for at most two enabled shadow casters in the relevant scene. Accept this only if measured FPS remains within budget; reduce light/shadow coverage before increasing resolution. Reduce exterior high moon map 2048 → 1024 unless an exterior comparison demonstrates a visible need for 2048.
4. **Surface response is too uniform; material detail is missing.** Runtime GLB values (roughness / metalness): aged steel **0.48 / 0.75**, blue seats **0.66 / 0.05**, rubber floor **0.88 / 0.04**, upper paint **0.80 / 0.04**, lower paint **0.83 / 0.08**. Proposed starting targets: steel **0.35–0.45 / 0.9–1.0** with a restrained cool highlight; seats **0.70–0.80 / 0**; floor **0.88–0.95 / 0**; paint **0.72–0.85 / 0**. Scope overrides to the playable train instance so shared exterior assets retain their current appearance. The hidden procedural fallback has separate materials and requires separate verification if tuned. Baked texture work would be a separate asset task; scalar PBR changes cannot recover the Blender noise detail.
5. **Faceted straps and simplified silhouettes are partly mesh-related.** Angular handles and character forms remain visible. Existing normal attributes are present; switching material flatShading is not a demonstrated fix. Leave geometry and normals unchanged and report the limitation.
6. **Baseline rendering hygiene.** Change removed PCFSoftShadowMap to PCFShadowMap (runtime already falls back to it); set sRGB output explicitly; add a favicon declaration or asset to eliminate the confirmed 404. These do not require gameplay changes. The large bundle warning is outside this visual audit's proposed scope.

## Approval boundary and verification still required

Await user approval before Phase 2. Proposed values are tuning starting ranges, not claimed improvements. No new post-processing passes, mesh edits, normal edits, model exports or gameplay/story changes are proposed. Preserve scene transitions and all scripted light events.

After approval: maintain a setting-by-setting old/new ledger; compare identical recorded views; repeat same-machine performance measurements; play Scene 1 through the natural transition to Scene 2 with real input; capture scripted light behavior and console/network logs. The fallback interior, high-quality performance, full exterior, mobile layouts and complete Scene 1 were not verified in this Phase 1 audit.
