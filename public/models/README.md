# Models

`mumbai_local_exterior.glb` is the Blender train used in both the playable carriage and the exterior scene. `rail_track_10m.glb` is used outside. Their editable source is `tools/train_assets.blend`; `tools/build_rail_assets.py` can regenerate both using Blender. The car is a 22 m model with a furnished interior; the 10 m track section repeats along both railway lines. The game keeps its original code-built train as a fallback if the asset fails to load.

The playable train uses model-aligned Rapier colliders and Three.js lights for story-driven flicker. The building, mangroves and characters still build their geometry in `src/world/`. For future models, add them to the relevant environment group and keep the Rapier colliders aligned with walkable surfaces.
