# Phase 8 — Rendering and loading across the WASM games

## Goals and decisions

Apply the Phase 7 rendering work to six separately importable games. Keep the original editions, Crystal Boss Arena, game rules, authored models and WebAssembly binaries unchanged. Reuse WebGPU in both Crystal Arena modes because they share compatible vertex and material layouts. Retain the custom WebGL 2 pipelines for the three study environments and Boss Arena.

## Before and after

| Cause | Change |
| --- | --- |
| Asset pages were mostly read in series or requested together without a concurrency limit | Use two cancellable loading lanes and verified 256 KiB ranges when supported. Check all page sizes and model formats before exposing the scene. |
| Parking, Cargo and Maze resubmitted entire instance arrays | Keep the previous array and upload the span from the first to the last changed float. Reset validity when a GPU buffer grows. |
| Boss Arena cycles between three buffers to avoid overwriting recent frames | Compare each upload against the contents of that exact GPU slot, including character and effect palettes. |
| Crystal Arena allocated three batches per mesh and sampled ambient poses each frame | Reserve only needed batch types, reuse pose rows, and schedule ambient ornaments separately. Use compute filtering and indirect draws for repeated floor details when available. |
| A graphics interruption could trigger a terminal dialog during recovery | Separate recovery status from the display message. Keep the same encounter, answer labels and controls while changing renderers. |

## Architecture and general logic

```mermaid
flowchart TD
  Source[Packaged assets] --> Read[Bounded reads]
  Read --> Validate[Game-specific validation]
  Validate --> Crystal[Crystal Arena modes]
  Validate --> Study[Parking, Cargo and Maze]
  Validate --> Boss[Boss Arena]
  Crystal --> GPU[WebGPU]
  GPU -->|Failure| GL[Crystal WebGL 2]
  Crystal --> GL
  Study --> Mesh[Instanced WebGL 2]
  Boss --> Composite[Character and shield passes]
  GPU --> Panel[StudyVerse diagnostics]
  GL --> Panel
  Mesh --> Panel
  Composite --> Panel
```

## Specific logic and implementation sequence

1. Distribute the shared asset reader and keep each package self-contained. Cancel the sibling request on failure, preserve authored ordering and keep the original whole-file path for older players.
2. In Parking, Cargo and Maze, adapt optional texture and geometry detail in Auto. Evict inactive high-detail groups after 240 rendered frames. Preserve Maze's software fallback.
3. In Boss Arena, cache changed ranges by buffer slot. Sample only ambient motes at a lower rate. Keep shield attachments, damage and enemy telegraphs on their existing clocks.
4. In both Crystal Arena editions, bound simulation catch-up to three 60 Hz steps and preserve fractional time. Keep per-mode labels and picking. Submit scenery bounds to the GPU and use the existing WASM classifier for moving actors and their detail variants.
5. Select WebGPU for eligible launches. Use BC4 on compatible devices and R8 elsewhere. On failure use the original input canvas for WebGL 2 and discard any late WebGPU result.
6. Report supported timing and allocation data using the existing diagnostics channel. Synchronize shared modules into the six packages, then publish the source revision. Marketplace updates require separate preparation and Live Test confirmation.

## Interface

Reuse the current StudyVerse interface. Keep the final graphics configuration step, local presets and in-game controls. Display recovery through the existing notice. Keep the WebGPU canvas outside the tab order and pointer handling. Use the existing Performance panel for troubleshooting. Treat graphics memory as an estimate and missing GPU time as unknown.
