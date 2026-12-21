# Audio

The game synthesises all of its sound at runtime, so it works with this folder empty.

To use real recordings, put files here (mp3/ogg/wav) and play them through `AudioEngine.playFile(name, volume)` in `src/core/audio.ts`, e.g. replace the synthesised `knock()` with `playFile('knock.ogg')`. Suggested files from the design document: train ambience loop, rain, distant knock, bell, Watchman voice, footsteps (concrete, metal, wet ground), PA chime, Meera's motif.
