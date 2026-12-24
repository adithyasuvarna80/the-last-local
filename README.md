# The Last Local — The Building Between Stations

A short first-person horror story for the browser. You are Aarav, on the 11:00 PM Dahisar–Mira Road local. A power failure strands the train, five friends step off toward an abandoned building, and the building remembers them.

Built with **Three.js + TypeScript + Vite**, **Rapier** physics, **Howler** audio and an **EffectComposer** post-processing chain, following the tech-stack notes in `docs/tech_stack_notes.txt` and the narrative in `docs/The_Last_Local_Game_Design_and_Script.docx`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build
```

Requires Node 20+ and a browser with WebGL2 (any recent Chrome, Edge, Firefox or Safari). Headphones recommended.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | W A S D / arrows | on-screen W A S D buttons |
| Look | mouse (click to capture) | drag on the view |
| Interact | E | on-screen INTERACT button |
| Flashlight | F | on-screen button |
| Journal | Tab | on-screen / HUD button |
| Jog (escape scene) | Shift | not available |
| Skip subtitle line | Enter | not available |
| Menu / settings | Esc | HUD button |

Touch support is basic and has not been tested on a real device.

## The game

Scenes 0–11 from the design document are all playable.

- **Train (scenes 0–3):** meet the five friends, the PA announcement, the window, and the first choices that set the `SANA_TRUST` / `MEERA_TRUST` flags.
- **Exterior (4–5):** a cinematic approach through the mangroves and tracks to the building's arch.
- **Building (6–8):** knocking from above, a records room with three key clues (ticket, photograph, register) plus three optional memories, and a sealed door that opens only with all three clues.
- **Clock puzzle and Meera's memory (9):** set the stopped clock from the evidence; take the brass bell.
- **Escape (10):** follow your friends' calls, not the Watchman's. Going the wrong way loops you back.
- **Final choice (11):** three endings — **Good** (break the bell; needs all clues and the bell unrung), **Bad** (run), **Secret** (answer the Watchman).

Progress is checkpointed in `localStorage` (Continue on the title screen). Settings: volume, look sensitivity, subtitle size, reduced flashing, camera shake, optional browser text-to-speech "temporary voices", quality.

## Project layout

```
index.html              DOM: HUD, modals, title, endings, touch controls
src/main.ts             boot
src/game.ts             renderer, camera director, player, interaction, main loop
src/core/               state/flags/saves, audio engine, physics, post-fx, input, UI, procedural textures
src/world/              train, exterior (tracks, mangroves, ruin), building, characters, shared helpers
src/story/              script.ts (all dialogue), dialogue queue, director (scene flow + endings), memory flashback
public/audio/           drop real audio files here (see README inside)
public/models/          drop GLB models here (see README inside)
docs/                   original design doc, prototype and tech-stack notes
```

The story lives in `src/story/script.ts` (text) and `src/story/director.ts` (flow). Edit dialogue there without touching engine code.

## What is real and what is a stand-in

Be aware of these when planning production:

- **Art is in transition.** The Blender Mumbai local is now used for both the playable carriage and the exterior train, with a Blender track section outside. The mangroves, building and characters still use procedural geometry and textures. The characters are articulated stylised humanoids, not final models (`public/models/README.md`).
- **Audio is synthesised** with Web Audio and routed through Howler's master gain. Real recordings can be added to `public/audio/` (`public/audio/README.md`). Voices are text-to-speech only if the player enables it; there are no voice recordings.
- **WebGPU is not implemented.** The renderer is WebGL2 only. The tech notes suggest WebGPU as an optional later path.
- **No backend.** No Supabase or Node server; saves are local to the browser. Add one later only if you want cloud saves.
- **Extra lines.** A few connective dialogue lines and exploration hints were added beyond the design document. The exploration hints are marked in `script.ts` and easy to remove.
- The document's "Quit" menu item is omitted because it has no meaning in a browser.
- **Tuning.** Light intensities and post-processing were tuned in a software-rendered headless browser. Expect to adjust exposure, grain and bloom on real GPUs.

## Deploy

Vercel: import the repository, framework preset Vite, build command `npm run build`, output `dist`. `vercel.json` is included. Any static host also works since the build uses relative paths.

## Performance notes

The production bundle is about 5 MB (1.9 MB gzipped), mostly Three.js and Rapier's embedded WASM. Settings → Quality lowers the pixel ratio, flashlight and moon shadows, and bloom. Draw calls are kept down with merged geometry and instancing for sleepers, window frames and mangrove roots.
