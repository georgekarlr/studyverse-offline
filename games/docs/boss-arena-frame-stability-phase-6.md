# Phase 6 — measured rendering work

## Goals and decisions
Preserve High default, no Low/audio, packaged assets, paused settings transition, existing UI and study mechanics. Previous fixed Chromium workload: 7104 to 7584 moving draws, 1,964,000 to 1,911,680 upload bytes, CPU submission p95 0.4 to 1.7 ms. These are synthetic measurements, not phone FPS. Reduce extra batches and repeated scans before expanding the architecture.

## Before / after
| Cause | Before | After |
| --- | --- | --- |
| Seven rigid ornaments | Separate consolidated mesh types | Existing facet batches, baked per-side local transforms |
| Changed data | Last-slot comparison plus dirty-range scan/copy for rotating slot | Single exact CPU revision with ownership-swapped scratch buffers; changed records uploaded together |
| Immutable groups | Per-frame group reconstruction and dirty comparisons | Group identity revision; rebuild only when membership or tier changes |
| Opaque instances | 80 bytes including unused opacity and padding | 72 bytes with identical used values |
| Draw state | Interleaved winding changes | Group opaque draws by validated winding; retain two-sided fallback |
| Stats | Traverse all resident buffers each frame | Incremental resource totals |
| Scenery | Re-evaluate visibility every frame | Exact camera/actor input key, invalidates on any change |
| Culling | General hypot over nine scalars | Equivalent squared-norm bound |
| Diagnostics | Total CPU submission | Rolling visibility, assembly and upload/draw CPU maxima |

## Architecture
```text
Offline meshes + 124 local matrices -> interpolated actor poses
  -> exact visibility key / conservative culling -> shared mesh batches
  -> immutable group identity + dynamic revision
  -> reuse unchanged GPU slots / rotate changed full uploads
  -> winding-grouped opaque draws -> existing canvas and HUD
                           |
                    rolling stage telemetry
```

## Implementation
1. Restore previous verified base GLB and six original consolidated groups; extend offline local matrix table for all fourteen restored placements.
2. Retain dynamic joints/cast cache; specialize diagonal local matrix multiplication; use single-pass exact revision with scratch-buffer swapping, skip unchanged buffers, restore simple full changed uploads; do not rely on approximate hashes.
3. Cache exact visibility inputs and resource counts; group opaque submissions by winding, retain reflected/open fallback.
4. Add rolling stage measurements to existing Display text; no new UI or filenames.
5. Verify offline regeneration, regression checks and settings freeze. Compare the preceding production commit with the candidate in a repeated reversed-order Chromium workload. Gate deterministic draw-count reduction and unchanged-upload reuse; report timing and memory tradeoffs rather than claim physical FPS.
6. Publish direct to stage-1 without a feature branch. Keep prior resolution limits and frame cadence; do not add experimental skipping without device evidence.

## Limits
Exact dynamic record comparison is still needed to establish revisions safely. Full changing uploads can use more bytes than dirty ranges. Drawing order changes may affect exactly coplanar surfaces. Visibility key only helps unchanged camera and actor inputs. Full skeletal baking, broad snapshot changes and cadence caps are deferred to avoid unmeasured complexity. Chromium uses a mocked SDK and software rendering, not actual phone or host integration.
