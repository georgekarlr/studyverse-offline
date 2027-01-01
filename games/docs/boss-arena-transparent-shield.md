# Transparent shield — implementation and verification

> Historical design record. The current production requirements supersede the optional/fallback behavior described below. Transparent shield assets and shaders are now mandatory at every graphics tier, with no opaque substitute. See [current architecture](boss-arena-asset-driven-animation.md) and [graphics guide](boss-arena-graphics.md).

## Goals and decisions
One shared asset, cyan hero barrier and violet guardian Aegis, real transparency rather than the current opaque arcs. Preserve 3s active/2s recharge, hero protection, charge, cooldowns, HUD, study authority, High default, silent play and settings freeze. Retain old arcs only as a low-cost fallback. Do not integrate the separate character/environment prototypes as part of this change.

## Before / after
| Specific cause | Before | After |
| --- | --- | --- |
| Shield depiction | Two opaque rotating arcs per protected actor | One open-bottom transparent hemisphere, scaled per actor |
| Transparent overdraw | Former layered shells could raise pixel cost | One front-facing surface; depth testing, no depth writes, capped alpha |
| Artwork | Shared arc geometry | One authored GLB, one mesh/primitive/material, 152 vertices and 240 triangles, separate 256² R8 alpha mask; texture-free GLB |
| Motion | Rotating arcs | Texture flow, slight pulse and existing hit flash; reduced motion stops flow/pulse |
| GPU work | Existing opaque batching | Separate prewarmed shader, VAO and texture, at most one extra draw per shell; no gameplay geometry/texture allocation |
| Fallback | Always arcs | Medium, constrained Auto, extreme camera coverage/near shell, missing or unavailable asset |
| Display | General graphics counters | Shield availability and last-frame transparent/fallback counts |

## Architecture
```text
Offline shell authoring -> texture-free GLB (mesh) + separate R8 mask
   -> optional bounded asset decode -> resident GPU resources
Existing gameplay shield state -> visual plan (size/tint/coverage)
   -> opaque arcs if constrained | shared transparent shell if supported
   -> existing opaque draw pass -> sorted front-face blended shell pass
   -> restore opaque state -> existing HUD and diagnostics
```

## Implementation steps and UI
1. Generate and package the shell offline; validate bounded geometry, outward triangle winding, UVs, material, mask and resource views. No runtime geometry generation.
2. Load the optional sixth asset, keep previous five required assets, retain fallback if unavailable. Scope GPU resources per graphics context.
3. Select hero/guardian shell independently from current state, apply conservative screen-pressure hysteresis, tint and scale. Sort at most two shells by distance. Keep depth test and front-face culling, premultiplied alpha, no depth writes, restore opaque winding and depth/blend state.
4. Use existing menu and guide design; show descriptive status only, not asset filenames. Update user manual because the visual behavior changes.
5. Test deterministic generation, separate mask validation and texture-free GLB compatibility, bounds and fallback policy. Exercise High/Medium/Ultra, both shields, inactive state, resource reuse and missing optional art in actual WebGL2. Preserve historic opaque-workload benchmark. Publish directly to stage-1.

## Limits
Transparency still costs fragment work and may be slower on real mobile GPUs. Screen coverage is an estimate with hysteresis, not device profiling. Back surfaces are intentionally omitted; intersecting shells use approximate distance ordering, so overlapping edges can differ visually. The original embedded PNG was removed because the Session host rejects embedded GLB textures. The unchanged R8 mask is stored as separately validated raw material data; the renderer still uploads the identical R8 texture. No host validation rule changes. Optional asset increases tracked GPU memory by about 92 KiB. No physical-phone FPS guarantee.

## Host import compatibility correction

The host GLB preflight accepts geometry and material factors but rejects embedded images/textures/samplers. Split the logical shield into one ordinary texture-free GLB and one fixed-size raw R8 mask. The mask has exactly 65,536 bytes, with validated alpha values. Both geometry and mask must pass validation before the optional shield is used; missing/invalid resources retain the original arcs. The host security gate and all gameplay rules are unchanged. The loading indicator counts each resource separately. Existing menu and guide behavior are unchanged.
