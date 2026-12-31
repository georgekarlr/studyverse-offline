# Phase 9 — Lighting, shadows and terrain in the seven WASM editions

## Goals and decisions

Keep the ground stable as the camera turns, limit overdraw and make the existing StudyVerse shadow control consistent. Reuse each game's rendering path and the current graphics panel. Preserve attack cues, answer colors, collision geometry, study rules and the original editions. The update ships in each game package and needs no new player API.

## Before and after

| Cause | Solution and resulting behavior |
| --- | --- |
| Fine repeating lines can form shifting bands as distant tiles fall below a pixel. Gloss and distance tint can also move across the ground. | Measure screen coverage before wrapping floor coordinates. Fade thin lines separately along each axis. Keep the Crystal floor and inlays matte while retaining highlights and fog on raised objects. |
| Crystal shadow passes included the platform itself and high quality used nine depth comparisons per fragment. | Keep the slab as a receiver, use slope and texel size for bias, and select one, two or four filtered comparison samples. |
| WebGL 2 drew complete groups of Crystal floor ornaments even when some were outside the view. | Reuse WASM visibility results and upload a new group only when its visible membership changes. WebGPU retains its compute path. |
| Boss Arena uploaded the entire material array with optional detail disabled. | Upload only the 256 by 256 single-channel floor mask in that mode. Keep the full material path for detailed rendering. |
| Some contact patches ignored the platform setting. Separate pieces also added work for flat borders and seams. | Route Shadows to each renderer. Render Maze borders and Cargo joints on the existing surfaces and keep painted Parking markers readable. |

## Architecture and general logic

Each game reads the platform preference and its local detail profile. Only rendering consumes these decisions. Gameplay continues to supply the same positions, colors and warning times.

```mermaid
flowchart TD
  Controls[StudyVerse graphics] --> Profile[Game quality and shadow choice]
  Profile --> Crystal[Three Crystal editions]
  Profile --> Boss[Boss Arena]
  Profile --> Study[Parking, Cargo and Maze]
  Crystal --> GL[WebGL 2 with WASM culling]
  Crystal --> GPU[WebGPU with compute culling]
  Boss --> Mask[Floor mask and contact shadows]
  Study --> Mesh[Instanced surfaces and markings]
  Study --> Fallback[Maze software drawing]
```

## Specific logic and implementation steps

1. Tag the platform, inlays and contact patches separately from raised models. Carry the tag through existing instance data in both Crystal backends.
2. Choose a 512, 1024 or 1536 pixel shadow map for Low, Medium or High. Allow reduced refresh frequency on Low. Refresh when the player moves at least one world unit from the last shadow update. Explicit Off removes both the map contribution and contact patches.
3. Filter repeated ground lines using derivatives of world coordinates. For WebGL 2, cache the view projection and a visibility mask per authored floor group. Reset the cache on a layout rebuild.
4. Select the Boss Arena mask layer at upload time and bound contact shadows around the actors. Keep the encounter clock independent of detail.
5. Register the shadow control in Parking, Cargo and Maze, including Maze's fallback. Separate unlit markings from matte ground and shaded models. Draw one quad per Maze floor tile and evaluate Cargo joints in the slab shader.
6. Synchronize the shared modules into every importable folder. Save each complete project when importing. Prepare and confirm a new playable version separately for each marketplace update.

## UI and design

Reuse the existing graphics panel and performance overlay. Players can choose **Shadows → Off** to remove dark contact patches or **Low** for lighter shadows. The Crystal games also vary shadow resolution and filtering. Leave answer markings and timed attack indicators visible at every level. No new screen or prompt is needed.

See the [player guide](wasm-3d-games.md#lighting-and-shadows) for the controls. Device-specific frame times and any remaining moving bands need observation in a running game.
