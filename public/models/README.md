# Models

Reserved for Blender GLB exports (train car, tracks, mangroves, building, characters).

The game currently builds all geometry procedurally in `src/world/`. No GLB loader is wired in yet. To adopt models, load them with Three's `GLTFLoader`, add them to the relevant environment group in `src/world/*.ts`, and keep the Rapier colliders in `src/core/physics.ts` as the walkable surface. Keep stair steps and walls as separate colliders so the character controller keeps working.
