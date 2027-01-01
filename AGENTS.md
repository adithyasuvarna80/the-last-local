# Project guide

## Game
The Last Local - The Building Between Stations is a short first-person
browser horror game. Aarav and his friends leave a stranded Mumbai local
train and explore an abandoned building, uncovering clues and branching endings.
Stack: TypeScript, Three.js, Vite, Rapier physics, and Howler/Web Audio.
Progress and settings are saved locally in the browser.

## Run and build
- `npm install` - install dependencies.
- `npm run dev` - start the Vite development server (normally localhost:5173).
- `npm run typecheck` - check TypeScript without emitting files.
- `npm run build` - type-check and build production files into `dist/`.
- `npm run preview` - serve the production build locally after building.
- Use a browser with WebGL2 support.

## Relevant files
- Story overview: `STORY.md`; original design: `docs/The_Last_Local_Game_Design_and_Script.docx`.
- Story text: `src/story/script.ts`; dialogue playback: `src/story/dialogue.ts`.
- Scene progression, choices, and endings: `src/story/director.ts`.
- Player controls: `src/core/input.ts` (keyboard, mouse, touch),
  `src/game.ts` (movement, camera, interactions), `src/core/physics.ts` (collision).
- Lighting: `src/world/train.ts`, `src/world/exterior.ts`, and
  `src/world/building.ts`; flashlight and renderer setup: `src/game.ts`;
  post-processing: `src/core/postfx.ts`.
- UI: `index.html` (markup), `src/styles.css` (styles), `src/core/ui.ts` (behavior);
  object inspection: `src/core/object-inspection.ts`.
- Audio: `src/core/audio.ts`; audio assets and guidance: `public/audio/`.
- Cutscenes: `src/story/director.ts` (sequences), `src/game.ts` (camera transitions),
  `src/story/memory.ts` (flashback).
- Boot: `src/main.ts`; flags, saves, and settings: `src/core/state.ts`.

## Working rules
- Open only files relevant to the current task; use targeted searches first.
- Do not refactor unrelated code or overwrite existing user changes.
- Keep replies brief and focused on the result and any relevant verification.
