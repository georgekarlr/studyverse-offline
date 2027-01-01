# Phase 7 — Crystal Boss Arena 3D WASM

## Goals and decisions

Apply the StudyVerse Offline Phase 6 rendering tools to one game. Preserve study progression, hit timing, camera framing, controls, reduced motion and the authored scene. Keep all other editions unchanged. Select the backend at launch using browser capabilities and the platform profile. Keep simulation authoritative in one place.

## Causes and changes

| Before and cause | After and solution |
| --- | --- |
| Sequential model and motion reads could hold up the next asset | Two loading lanes overlap work. Large assets use bounded verified ranges where available. Publish the scene only after all validation succeeds. |
| WebGL allocated static, dynamic and off-screen batches for every mesh | Allocate only the required batch types. Off-screen shadow batches are reserved for moving shadow casters. |
| A whole ring of repeated scenery passed a single visibility check | The optional WebGPU pipeline filters each floor instance and draws the compacted IDs indirectly. Direct instancing remains available if culling cannot be prepared. |
| Repeated effects were sampled on each draw | Schedule poses before submission and cache by actor. Reserve priority for the player, Warden, impact and tower cues. |
| Projectiles advanced in visible steps on high-refresh displays | Interpolate only the visual position and age within the last simulation step. |
| A full-resolution grayscale atlas was always resident | Generate layer-aware mipmaps and use BC4 on supporting WebGPU devices. Keep R8 elsewhere and halve the base dimensions on low-tier WebGL launches. |
| An interrupted final hit could leave progression waiting for another frame | Recheck the encounter phase when presentation recovers before resuming input. |

## Architecture and general logic

```mermaid
flowchart TD
  Assets[Offline assets] --> Decode[Validate models and clips]
  Decode --> Select{Renderer available}
  Select --> GPU[WebGPU]
  Select --> GL[WebGL 2]
  GPU -->|Device loss| GL
  Sim[Fixed WASM simulation] --> State[Encounter and presentation]
  State --> UI[Existing HUD and questions]
  State --> Poses[Pose scheduler]
  Poses --> GPU
  Poses --> GL
  GPU --> Metrics[StudyVerse diagnostics]
  GL --> Metrics
```

## Implementation steps and specific logic

1. Read model data in two lanes, slicing large verified transfers into 128 KiB requests. Cancel the other lane on failure and keep authored ordering.
2. Interpolate projectile presentation by at most one 60 Hz step. Leave the bounded batch of 16 interacting projectiles in the existing synchronous collision routine.
3. Assign stable actor keys, reuse pose arrays and use a 1.5 ms soft budget for optional animation. Initialize every new effect immediately. Keep warnings and simulation independent of deferrals.
4. Choose WebGPU for eligible launches. Bound adapter, device and pipeline preparation together to five seconds. Use a separate graphics surface with input retained on the original canvas.
5. Share the model format, camera and lighting matrices. Convert depth to WebGPU clip space, cull repeated scenery, submit changed buffer spans and retain off-screen casters during shadow refreshes.
6. Apply player graphics preferences through the platform. Sample render-pass timing asynchronously every twelfth frame where available. Avoid waiting for results inside the game loop.
7. Dispose failed resources before resuming with WebGL 2. Keep existing WebGL recovery. Reset presentation clocks and restore pending study transitions.
8. Release the source in the game repository. Rebuilding, Live Test confirmation and marketplace publication are separate from the source update.

## Interface

Reuse the existing StudyVerse design, controls, HUD, loading status and Performance panel. Show recovery through the existing status line. Keep the graphics surface outside the focus order and leave pointer events on the original controls. Show animation separately from rendering. Missing GPU time stays unknown. No additional settings screen is required.
