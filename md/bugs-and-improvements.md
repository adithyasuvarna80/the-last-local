# The Last Local — Bugs & Code Improvements Audit

Full code audit of `src/` and `index.html` (Three.js + TypeScript + Rapier + Howler).

> Companion file: see [update.md](./update.md) for narrative, script, puzzle, and horror design improvements.

---

## Critical Bugs

### 1. Player Cannot Climb the Stairs Normally (Confirmed)
- **Where:**
  - `src/world/building.ts` (lines 113–128)
  - `src/core/physics.ts` (lines 45–51, 99–121)
- **Root Cause:**
  1. **Discrete high-rise box colliders with no smooth ramp:** Each staircase flight is built from **14 separate solid box colliders** with `RISE = 3.8 / 14 = 0.2714m` and tread depth `0.5m` (~28.5° effective slope, **57°+ riser corners**).
  2. **Capsule geometry vs. step height:** `PLAYER_RADIUS = 0.30m` and `teleport()` adds a `+0.03m` vertical offset, so the capsule hits each `0.2714m` vertical step corner almost at its equator (`0.24m` up a `0.30m` radius hemisphere). The contact normal is very steep (~79°), exceeding `maxSlopeClimbAngle = 50°`.
  3. **Fragile Rapier autostep interaction:** Relying on `enableAutostep(0.42, 0.12, false)` with `enableSnapToGround(0.35)`, `setSlideEnabled(true)`, and a downward velocity bias (`this.vy = -1.5` while grounded) causes the player to **snag, stall, jitter, or slide sideways** off step seams — especially when approaching diagonally, moving slowly, or playing at high refresh rates (small per-frame `dx/dz`).
  4. **Corner snag at the top of Flight B:** The F3 north-edge railing collider (`phys.addBox(-1.5, Y3 + 1.0, -7.0, 4.0, 2.0, 0.1, B)`) meets the Flight B west railing at `(x = 0.5, z = -7.0)`, clipping a `0.3m`-radius player capsule exiting near the left edge of Flight B.
- **Recommended Fix:**
  - Keep the 14 visible step meshes **without** individual box colliders.
  - Place **one smooth invisible rotated box (ramp) collider** spanning each flight from bottom edge to top landing (plus matching ground/landing transition overlap).
  - Lower `enableAutostep` (or keep it purely as a small curb safety, e.g. `0.22m`) and increase `maxSlopeClimbAngle` slightly if needed, so walking straight, diagonally, backward, or slowly up and down both flights is completely smooth at any FPS.
  - Slightly widen or offset the F3 railing corner so exiting Flight B cannot snag on `(0.5, -7.0)`.
  - Also verify `this.phys.step(dt)` uses the **same clamped `dt`** as `movePlayer()` (`Math.min(dt, 1/30)`).

---

### 2. Replaying After the Good Ending Leaves the Building Permanently Pitch Black
- **Where:** `src/story/director.ts` (line 658) & `src/world/building.ts` (`reset()`, lines 451–463)
- **Root Cause:** In `endGood()`, each lamp's base intensity is mutated directly to zero:
  ```ts
  for (let i = 0; i < g.bld.lamps.length; i++) { g.bld.lamps[i].base = 0; ... }
  ```
  `BuildingEnv.reset()` resets `this.lampMode = 'flicker'`, **but never restores `l.base` to its original intensity**. Starting a New Game after achieving the Good Ending breaks all interior building lighting for the rest of the session.
- **Fix:** Store `initialBase` on each lamp object in `BuildingEnv`, and restore `l.base = l.initialBase` (and `l.light.intensity = l.initialBase`) inside `BuildingEnv.reset()`.

---

### 3. `reducedFlashing` Permanently Disables Flicker Even After Turning It Off
- **Where:** `src/game.ts` (line 334) & `src/world/building.ts` (lines 380–385)
- **Root Cause:**
  ```ts
  if (settings.reducedFlashing) this.bld.setLampMode(this.bld['lampMode'] === 'flicker' ? 'steady' : this.bld['lampMode']);
  ```
  Turning `reducedFlashing` ON overwrites `lampMode` from `'flicker'` to `'steady'` permanently. Turning it back OFF never restores flicker. Meanwhile `building.ts` has a dead local variable `const reduce = false;`.
- **Fix:** Pass `settings.reducedFlashing` directly into `this.bld.update(dt, t, settings.reducedFlashing)` and remove the mutating override in `game.ts` and the dead `reduce = false` variable.

---

### 4. HUD "Flashlight [F]" Button Does Nothing
- **Where:** `index.html` (line 27), `src/core/ui.ts`, `src/core/input.ts`
- **Root Cause:** `#btn-flash-hud` is rendered in the top-right HUD, but **no click event listener is attached to it anywhere in `src/`**. Also, the button stays visible during `TRAIN_1` and `TRAIN_2` when `toggleFlashlight()` is intentionally ignored.
- **Fix:** Wire `#btn-flash-hud` to call `onFlashlight()` in `UI`/`Director`, and hide or disable it during train scenes (before entering the building).

---

### 5. Meera's `vanished` State Leaks Across Restarts / New Games
- **Where:** `src/game.ts` (lines 76–78, 426, 444–461) & `src/story/director.ts` (`cancel()`, lines 69–86)
- **Root Cause:** `this.vanished` and `this.vanishTimer` live inside `Game` and are **never reset** when `Director.cancel()` runs on Restart / New Game / Title Screen. If Meera happens to be vanished when the player restarts or enters Scene 9, `updateCast()` skips visibility checks oddly and her opacity/timer can stay out of sync.
- **Fix:** Add a `resetQuirks()` method on `Game` (resetting `vanished = false`, `vanishTimer = 40`, `vanishBack = 0`) and call it from `Director.cancel()`.

---

## Gameplay & Logic Bugs

### 6. Photograph Prompt Never Updates After Lifting the Cloth
- **Where:** `src/story/director.ts` (line 440)
- **Root Cause:** In `registerBuildingHots()`, the label is computed once eagerly as a plain string:
  ```ts
  hot('photo', flags.clothLifted ? '[E] Examine the old photograph' : '[E] Lift the dusty cloth', ...)
  ```
  After lifting the cloth and closing the modal, looking at the table still prompts **`[E] Lift the dusty cloth`**.
- **Fix:** Support `label: string | (() => string)` on `Interactable`, or update `hot.label` inside `usePhoto()` once `flags.clothLifted = true`.

---

### 7. Flipping the Photograph Repeatedly Re-adds Clue & Spams Toast
- **Where:** `src/story/director.ts` (line 480) & `src/core/ui.ts` (line 230)
- **Root Cause:** `onFlip` calls `this.addClue('photo_back')` every single time the user flips the photo to its reverse side — even after `photo_back` is already in `flags.CLUES`. This repeatedly fires the `"Journal updated — evidence X/3"` toast and resets `progress.idleSeconds`.
- **Fix:** Guard with `if (!flags.CLUES.has('photo_back')) this.addClue('photo_back');` inside `onFlip`.

---

### 8. Exterior Facade Collider Extends Past the Arch Steps
- **Where:** `src/world/exterior.ts` (line 368 vs line 289)
- **Root Cause:** The invisible facade wall collider is placed at `z = -9.35` (`phys.addBoxMinMax(-30, -1, -9.35, 30, 12, -12, F)`), which cuts in front of the ruin facade (`ARCH_Z = -10`) and blocks the player from actually walking up to the arched entrance steps (`z = -9.1` to `-8.1`).
- **Fix:** Align the facade collider with `ARCH_Z` (e.g., `-10.0` to `-12.0`), or split it around the arch opening if you want players to step up right under the arch before pressing `E`.

---

### 9. Scene 4 Walking Wait Condition Has a Fragile `0.02m` Tolerance
- **Where:** `src/story/director.ts` (lines 240, 246) & `src/world/characters.ts` (lines 253, 270)
- **Root Cause:** Aarav walks to `[0, -6.8]` using `walkTo`, which stops when distance `d <= 0.08`. Scene 4 then waits on `g.until(() => A.root.position.z < -6.7)`. If Aarav stops at `-6.72` (barely passing by `0.02m`) or frame timing nudges it, Scene 4 can **softlock**.
- **Fix:** Await the `walkTo(...)` promise directly (e.g. `const walkDone = A.walkTo(...); ... await w(walkDone);`) instead of polling a magic coordinate threshold.

---

### 10. Toast Notifications Prematurely Cancel Each Other
- **Where:** `src/core/ui.ts` (lines 174–178)
- **Root Cause:** `toast()` calls `setTimeout(() => { t.style.opacity = '0'; }, ms)` without clearing any previously scheduled timeout. When two events happen close together (e.g., collecting the 3rd clue and unlocking the sealed room), the first timer fades out the second toast almost immediately.
- **Fix:** Store `private toastTimer: number | null = null;` and call `clearTimeout(this.toastTimer)` before scheduling a new one.

---

### 11. Two Script `fx` Triggers Are Never Handled
- **Where:** `src/story/script.ts` (lines 24, 153, 159) & `src/story/director.ts` (`fx()`, lines 771–786)
- **Root Cause:**
  - `fx: 'ruinFlash'` (Scene 1 — Kabir's line) is missing from `Director.fx()`.
  - `fx: 'friendsCall'` (Scene 10 & `LOOPED`) is missing from `Director.fx()`.
  - Conversely, `case 'watchmanR'` in `Director.fx()` is never used in `script.ts`.
- **Fix:** Implement `'ruinFlash'` (briefly flash the train exterior silhouette / window) and `'friendsCall'` (directional audio cue toward the entrance beacon), or remove unused `fx` strings.

---

### 12. Duplicate Colliders on Furniture & Train Benches
- **Where:**
  - `src/world/train.ts` (lines 67–69): `mkBox` adds a collider for the bench seat and line 69 adds an overlapping `phys.addBox` right below.
  - `src/world/building.ts` (lines 222–224, 229–231): `mkBox` adds thin tabletop colliders with `{ collide: col }` AND immediately adds a second full-height `phys.addBox` covering the exact same desk/table volume.
- **Fix:** Keep one clean collider per piece of furniture to avoid double collision checks and edge-catching.

---

### 13. Checkpoint Coverage Is Too Sparse in the Records Room
- **Where:** `src/story/director.ts` (lines 330, 505)
- **Root Cause:** `saveCheckpoint('building')` runs on entering Scene 6/records room and again when all 3 clues unlock the sealed room, **but not** after picking up clue 1, clue 2, or optional collectibles. Refreshing the tab mid-search loses progress.
- **Fix:** Call `saveCheckpoint('building')` inside `addClue()` and `examineOptional()`, and restore `this.photoSeen` properly.

---

### 14. Audio Timers Keep Running While Paused
- **Where:** `src/core/audio.ts` (lines 165–176)
- **Root Cause:** `startTicking()` and `setHeartbeat()` use `window.setInterval(...)` independently of `ui.modalOpen`, so ticking and heartbeat sounds keep firing while the game is paused or a modal is open.
- **Fix:** Drive clock ticks and heartbeat pulses from `AudioEngine.update(dt)` (or gate them on `!paused`).

---

### 15. Escape / Settings / `choice-modal` Edge Cases
- **Where:** `src/core/ui.ts` (lines 304–310) & `src/story/director.ts` (lines 740–749)
- **Issues:**
  - `endSecret()` checks `while (this.run && this.strangers?.[0].root.visible)` — `this.run` is a numeric ID (`>= 1`), so it's always truthy instead of comparing against the captured run ID (`const id = this.run`).
  - `Director.toTitle()` calls `g.ui.hideEnding(); g.ui.hideTitle(); g.ui.showTitle();` (redundant `hideTitle` right before `showTitle`).
  - `Director.cancel()` doesn't reset `this.wm.cool` or `this.bellResolve` (`this.bellResolve` is only cleared inside `beginPlay()`), and `this.triggers` keeps growing if `escape()` is entered again without full cancel.
  - `src/world/train.ts` line 37 (`emptySeatCreak`), `src/world/building.ts` line 76 (`wasMeshes`), and `src/world/exterior.ts` lines 405–406 (`this.ruinWinGlow.material = this.ruinWinGlow.material; ... opacity *= 1;`) are dead code.
  - `src/world/building.ts` (line 206): Decorative landing wall clock is hardcoded to `3:15` (either remove it or tie it to the `11:00` / `11:30` mystery so it doesn't confuse players solving the clock puzzle).
  - `src/story/director.ts` (lines 235–237): Scene 4 yaw turn-back uses a manual `for` loop with `wait(0.04)`, which looks choppy at 60/120fps compared to a smooth camera tween.
  - `src/core/audio.ts` (line 198): Entering `'silence'` allocates a dangling unconnected `GainNode`.
  - `src/core/physics.ts` (line 119): `movePlayer()` runs with raw `dt`, while `step()` clamps `this.world.timestep = Math.min(dt, 1 / 30)` — clamp `dt` consistently in one place so physics never desyncs on lag spikes.
  - `src/world/building.ts` (lines 110–111): Roof and records-room ceiling have `cast: false` and no colliders (fine), and the building entrance `doorPivot` has a permanent invisible wall at `z = 5.75` preventing walking back out (intentional, but visually jarring before the slam — add a clear audio/visual cue when trying to push it).
  - `src/world/building.ts` (`moveChair` / `applyFlags`): `chairTarget` is lerped toward every frame once `chairAnim > 0`, forever, without snapping/stopping when close enough.
  - `src/core/ui.ts` (`btn-replay` / `onReplay`): `ui.showTitle()` disables `#btn-continue` cleanly, and `#btn-flash-hud` is missing a handler as noted in Bug #4.

---

## Code-Level Improvement Opportunities

1. **Extract a single `clampDt` constant** (`Math.min(dt, 1 / 30)`) shared between `Game.update()`, `Physics.movePlayer()`, and `Physics.step()`.
2. **Add a clean `dispose()` / resource cleanup pass** for `shadow.map` / `CanvasTexture` if environments ever hot-reload during dev.
3. **Add a small debug overlay toggle** (behind a dev flag or `?debug=1` query param) showing player `(x, y, z)`, floor, grounded state, `flags`, and collider wireframes — hugely speeds up verifying stairs, triggers, and lighting on real GPUs.
4. **Move `script.ts` `fx` names to a TypeScript union type** (`type FxName = 'meeraMotif' | 'pa' | ...`) so TypeScript catches unhandled `fx` names like `'ruinFlash'` and `'friendsCall'` at compile time.
5. **Fix real-GPU lighting tuning pass:** As noted in `README.md`, intensities were tuned under headless software rendering — verify exposure, flashlight cone, bloom strength, and grain on an actual GPU once the stair bug is fixed.
6. **Improve `useClock()` UX:** Allow arrow keys / mouse wheel or clicking clock buttons cleanly, and render the `11:30` / `11:00` clues visually right inside the Journal when unlocked so players don't have to memorize text.
7. **Bundle / load time:** Currently ~5 MB JS (~1.9 MB gzipped) because Three.js + Rapier WASM are in one chunk; consider lazy-loading or code-splitting Rapier if initial load feels slow on mobile/slow connections.

---

## Priority Fix Order

1. **Staircase smooth ramp colliders + `dt` sync** (Bug #1 — biggest gameplay blocker)
2. **Lamp `initialBase` reset on replay** (Bug #2)
3. **`reducedFlashing` non-destructive toggle** (Bug #3)
4. **Wire `#btn-flash-hud` & hide during train scenes** (Bug #4)
5. **Reset `vanished` state & `bellResolve` in `cancel()`** (Bug #5, #15)
6. **Photo prompt dynamic label + `photo_back` duplicate toast guard** (Bugs #6, #7)
7. **Exterior facade collider & Scene 4 `walkTo` await** (Bugs #8, #9)
8. **Missing `ruinFlash` / `friendsCall` fx + typed `FxName`** (Bug #11)
9. **Toast timer clearing, pause-aware audio intervals, checkpoints** (Bugs #10, #13, #14)
