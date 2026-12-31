# Crystal Boss Arena 3D WASM performance guide

## Get the updated game

In StudyVerse Offline, open Games → Study Session Games. Use GitHub Import and select the Crystal Boss Arena 3D WASM folder on the main branch of [StudyVerse Games](https://github.com/georgekarlr/studyverse-games/tree/main/study-session-games/crystal-boss-arena-3d-wasm). If you have local edits, save a copy before pulling changes. Save the complete project with all its assets.

Choose Completion or Mastery with Check After Answering. Start with Automatic graphics. For a marketplace update, rebuild the playable game, confirm that version in Live Test and update the existing publication. Previously installed copies keep their packaged runtime until updated.

## What changes while playing

On compatible devices the arena tries WebGPU. Low-tier profiles use WebGL 2. If WebGPU cannot start within five seconds or the device is lost, the arena switches to WebGL 2 when available. A brief recovery message can appear. The game keeps your encounter and accepted answers. If both graphics paths are unavailable, close the session and try a browser with accelerated 3D enabled.

The arena uses the graphics settings in StudyVerse. Automatic quality can reduce decorative echoes and adjust resolution under load. Fixed presets and explicit shadow and edge-filter controls still apply. Reduced motion suppresses movement echoes. Every projectile, tower warning, attack marker and protection indicator remains available.

## Adjust floor and shadow detail

The floor stays matte as you turn the camera. Distant tile lines fade automatically. If the ground appears to ripple behind the guardian, try **Shadows → Off** and look from the same angle. This removes cast shadows and dark patches under characters while leaving tower warnings and attack markers visible. Choose **Low** for a smaller shadow map or **Medium** for shadows that refresh every frame.

## Read the performance overlay

Enable Show performance overlay in the session configuration. In Live Test, open Performance to see more detail.

- Physics covers movement, collision checks and encounter updates. Simulation runs at 60 steps per second of game time with up to three steps per frame. Pauses reset timing.
- Effects covers camera updates and draw command preparation.
- Animation covers pose sampling. A deferred decoration keeps its last pose while its position continues to move.
- Render CPU covers graphics submission. GPU time is sampled only when the device provides timing support. On WebGPU the sample covers graphics passes from the first shadow or scene pass to the final scene or edge pass. It excludes culling compute and presentation.
- Game workload shows available counters. GPU bounds checks count scenery instances examined, including those kept. Streamed bytes count verified range transfers. Inline assets can show zero. The arena keeps projectile collision in local WASM, so zero worker activity is expected.

For stutters, compare the slowest frames and p95 frame time during the same encounter at the same graphics settings. A lower p95 means fewer slow frames at that percentile. No benchmark result is implied by the update.
