# Complete asset-first composition — Phase 7–11

> Historical design record. The current production requirements supersede the optional/fallback behavior described below. Complete required actor-local palette playback replaces the prior procedural body and shared-mesh fallback paths. See [current architecture](boss-arena-asset-driven-animation.md) and [graphics guide](boss-arena-graphics.md).

## Goals and decisions
Convert all suitable character, scenery and effect compositions to reusable packaged assets, preserving current armor, phase silhouettes, animation timing, shield appearance, camera obstruction, gameplay authority, offline compatibility, silent mode and High default. Use the existing production meshes rather than replacing them with the earlier prototype GLBs. One active body primitive per actor, one asset per type; independently moving effects and UI indicators stay separate. Direct stage-1 update. Adapt the existing menu and guide design, not a new UI.

## Specific cause and solution
| Component | Before | After |
| --- | --- | --- |
| Hero and guardian | Assemble many shared mesh instances every frame | One composed body asset per character, one selected indexed draw |
| Four familiar types | Articulated component instances | One composed body per type; instances share resident geometry |
| Fixed local transforms | Multiply parent by local matrix per part | Bake fixed local geometry offline; upload parent transform |
| Environment | 236 individually placed shared instances | One environment asset with two bounded chunks; retain the same obstruction groups and coalesce adjacent visible index ranges |
| Spell art | Multiple component instances | Shared composed effect library for cast, recharge, orb/warning, arc/spark and phase accents |
| Repeated identical effects | Instanced primitives | Retain existing shared instancing when it is more efficient |
| GPU preparation | Repeated shared instance packing | Resident 18-byte vertices, 16-bit indices and bounded, rotating uniform palettes; exact unchanged-palette reuse |
| Compatibility | Existing packaged renderer | Original renderer remains available for missing/invalid assets, limits or topology mismatch |
| UI | Graphics diagnostics | Existing Display adds composed-resource/draw/palette/fallback counts; no filenames |

## Architecture
```text
Existing offline mesh library + authored placements + pose tracks
    -> offline composite author (quantize, stable slots, index ranges)
    -> 6 actor packages + 1 environment package + 1 effect package
                  |
       bounded optional decode / prewarm
                  |
60 Hz simulation -> interpolated existing pose -> parent / dynamic palette
Existing camera -> original obstruction groups -> visible static ranges
Existing magical state -> composed effects or shared instances
                  |
  shared opaque renderer + composed rigid-skin indexed draw pass
                  |
  shared transparent shield pass -> existing accessible HUD
```

## Implementation sequence
1. Capture exact production body topology per LOD, quality, ascension and phase; separate contact shadows, health indicators, protection cues and transient cast effects.
2. Bake fixed local positions and normals offline. Encode position at 8-unit scale, unit normals and original material UV in signed normalized 16-bit channels plus a stable part slot. Preserve source triangles; share vertices across variants and use bounded 16-bit index ranges.
3. Generate one package each for hero, guardian, Crystal Minion, Astral Wisp, Stone Familiar and Solar Wisp. Preserve dynamic joints, existing cast/gait curves and gameplay state; no new animation timing or root motion.
4. Compose scenery into two static uniform-palette chunks using the original 236 placements and exact obstruction groups. Preserve visibility/camera behavior; merge adjacent visible index ranges.
5. Author a shared effect library with 14 variants. Use composed clusters where useful, retain instancing for repeated identical effects or multiple mobility echoes/projectiles. Keep transparent shield unchanged.
6. Validate every binary, prepare optional buffers through existing GPU ownership scope, draw selected body with a bounded uniform palette, reuse unchanged slots and restore GL state. Replay original parts on unexpected topology; use fallback for unsupported resources.
7. Extend existing diagnostics, guide and manual. Test exact asset regeneration, position precision, scenery group coverage, all actor types, state/quality/camera changes, effects, missing model fallback, unchanged upload reuse, no active resource allocations and pixel-level fidelity.
8. Compare the same scripted scene with and without composition in Chromium. Preserve previous opaque/shield-specific regression tests by selecting their original visual paths. Publish to stage-1.

## Limits and measured trade-offs
The custom binary packages are runtime-ready for this renderer, not general-purpose GLBs; the earlier standalone GLB prototypes remain separate. One selected body draw does not include separately rendered effects and indicators. Existing dynamic joint animation still runs; this is rigid-skin palette composition, not fully baked skeletal animation playback. Mixed winding requires double-sided composed geometry; conservative whole-body culling can submit more triangles when partly offscreen. Quantization may slightly change edges/material grain. Extra resident geometry and uniform buffers trade memory and startup work for fewer draw calls; palette upload bytes are not guaranteed to decline. The isolated prepublication six-actor 180-frame workload before expanded effects measured 5,352 -> 2,998 draws, identical 8,345,856 submitted triangles, 1,905,408 -> 1,923,632 upload bytes, 0.4 -> 0.3 ms CPU p95, and approximately 4.6 MiB additional tracked graphics memory. Pixel comparison mean RGB error 0.029/255. These are synthetic WebGL measurements, not a guarantee of physical-phone FPS. The actual StudyVerse host and physical device remain separate validation targets.

The expanded prepublication browser test (all six actors, three quality tiers, phase/ascension changes, spell states and camera modes) measured **5,352 → 3,125 draws (-41.6%)**, identical **8,355,840 submitted triangles**, **1,879,992 → 1,934,240 upload bytes (+2.9%)**, and CPU submission P95 **0.5 → 0.3 ms** over 180 scripted frames. The composed path issued 1,080 actor draws and 448 composed-effect draws, no topology fallbacks, no active buffer reallocations or texture uploads, and no WebGL errors. Static-scene pixel mean RGB error was 0.029/255; 0.022% of pixels differed by more than 45 summed RGB levels. All camera modes and an individual missing hero asset fallback passed. Tracked GPU allocation increase was about 4.65 MiB; CPU timings are environment-dependent.

## Installed-host launch compatibility correction

The host's current named-import lowering preserves entire template literals without rewriting interpolation expressions. The composed vertex shader formerly interpolated an imported palette constant directly, causing an undefined binding during module initialization in installed StudyVerse games. Calculate the shader row count in module-local JavaScript before interpolating it. This preserves 128 palette entries, 640 vec4 rows, 10,240 bytes per palette, shader output and every authored asset. The targeted regression reproduces the host's named-import behavior; ordinary native ESM browser smoke alone did not expose this problem. No user-facing workflow changes, so the existing user manual is unchanged. Actual installed-host acceptance remains pending.
