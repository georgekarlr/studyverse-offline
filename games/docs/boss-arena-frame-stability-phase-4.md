# Phase 4 — asset-first rendering workload

## Goals and decisions
Preserve High default, Auto/Medium/High/Ultra, silence, existing controls, appearance, authoritative study and simulation logic. Direct stage-1 update. Reduce repeated frame work without reducing selected resolution or particle budgets.

## Before / after
| Cause | Before | After |
| --- | --- | --- |
| Rigid armor pairs | Separate per-side transforms | Seven more offline merged same-material pairs (36 base meshes) |
| Invariant local transforms | Trigonometry and temporary matrix per part | 110 offline matrices, 97 static part call sites use direct indices |
| Dynamic instance streams | Full buffer write each frame | Exact unchanged-batch reuse, dirty-record ranges on rotating buffers |
| Opaque shader | Retained alpha/translucency calculations | Opaque output only |
| Floor grid | Per-fragment procedural grid | Authored mipmapped fifth texture layer, analytic fallback if optional upload fails |
| Visibility | All triangles double-sided | Verified closed-mesh winding, conservative two-sided fallback |
| Camera math | Arrays and general vector operations | Frame-pool view/projection calculation |
| Cast pose | Repeated identical sample | Exact input-key reuse |

## Architecture
```text
Offline GLB groups + local matrices + authored material/grid atlas
       -> validated/prewarmed persistent assets
60 Hz simulation -> interpolated state -> dynamic joint pose + fixed local matrices
       -> cull + batch -> unchanged reuse / dirty range upload
       -> opaque WebGL2 renderer (closed mesh winding checked)
       -> existing accessible HUD
```

## Steps and UI
1. Consolidate only compatible same-material mirrored rigid details; retain independent animated joints and high-detail variants.
2. Author invariant local matrices and retain dynamic walk/cast state. Use fast zero-rotation matrix path and cache unchanged cast samples.
3. Bake floor texture layer; preserve the old grid if material upload fails. Remove transparency shader path.
4. Check winding once on closed known meshes; open or ambiguous meshes remain double-sided. Batches containing reflected transforms remain two-sided.
5. Compare instance records exactly; reuse unchanged GPU buffer and rotate only changed streams. Upload contiguous dirty ranges. Cache camera matrix temporaries.
6. Retain current menu and add upload calls/bytes and unchanged batches to Display diagnostics. Do not show filenames. Update manual.
7. Regenerate assets, test math/winding/upload behavior, launch Chromium and verify production CI. Compare scripted workload counters, not physical-device FPS.

## Limitations
Seven merged groups may add draw calls even as instance counts and transform work decline. Local material-grain and grid line thickness can differ slightly. Dynamic joint animation is still runtime; no full skeletal clip baking. Exact comparison costs CPU and must be benchmarked. Active frame skipping is not introduced because it risks repeating earlier cadence glitches; idle throttling remains. No claims about actual phone frame timing without measurement.
