# Boss Arena 3D: asset-first frame stability implementation

## Goal and decisions

Remove intermittent slowdowns rather than merely lower visual quality. Keep native WebGL 2, the current environment and UI design, host-owned study progression, controls and encounter rules. Generate static data offline and reuse bounded resources. Preserve the 60 Hz authoritative simulation and maximum walking speed; interpolate only presentation. Retain the cap of six simulation steps per callback to avoid runaway catch-up and measure discarded time.

## Specific causes and solutions

| Source-code risk | Previous | Implemented |
| --- | --- | --- |
| Long stalls | 100 ms catch-up cap; no accounting | Explicit dropped-time metric, bounded authoritative clock |
| Frame pacing | Independent 60 Hz deadline | Refresh-aware integer display divisor, no catch-up draws |
| Position sampling | Latest discrete positions | Previous/current presentation snapshots with blink/reset snapping |
| Input | 50% joystick radius, 15% dead zone | 34% radius, 9% smoothly remapped dead zone; preserved camera-relative input |
| CPU allocations | Fresh matrices, repeated views | Reusable matrix pool, affine multiplication, shared frame snapshots, cached gesture bounds |
| Resource churn | Mesh eviction after 180 frames, repeated texture changes | Prewarmed bounded persistent buffers and retained material data; dispose/context recovery only |
| Static scene | Runtime placement; visibility-list packing | 236 offline-authored instance transforms, tier-packed group data, uploads only on change |
| Rigid geometry | Individual same-material parts | Six offline-consolidated mesh groups (29 base, 7 detail); independent animated joints retained |
| Animation | Runtime clip construction | Packed pre-authored walk and five cast tracks with exact smoothstep sampling |
| Culling | Scenery only | Conservative per-mesh dynamic sphere culling; no simulation mutation |
| UI | Existing SVG icons and control art; CSS meter surfaces | Existing layout plus authored HUD surface/charge atlas, transform-based live fills |
| Default quality | High | Auto with render-cadence-aware pressure detection |

These are plausible source-level contributors, not a measured attribution of the original phone's lag.

## Architecture

```text
Offline authoring tools
  ├── validated GLB libraries (rigid groups)
  ├── material, control and HUD artwork
  ├── packed scene instances
  └── packed animation tracks
                  │ load and validate once
                  ▼
       persistent renderer resources
                  ▲
Input → fixed 60 Hz authoritative simulation → previous/current snapshots
                  │                          │
                  │ study events             └→ interpolated presentation
                  ▼                              → reusable matrices / LOD / culling
         StudyVerse host                         → tier-packed static + rotating instances
                                                → WebGL 2 + lightweight DOM HUD
```

## General and specific implementation logic

1. Keep simulation, input and rendering separable; use a fixed simulation clock and record discarded time.
2. Apply the new joystick curve independently of quality, preserve input camera coordinates and retain direct action/keyboard handling.
3. Snap presentation on teleports and pause boundaries; interpolate continuous position and shortest heading without changing authoritative actor positions.
4. Align rendering to display callbacks. A 90 Hz screen uses a stable 45 Hz divisor; a 120 Hz screen uses 60 Hz. This is a deliberate stability tradeoff, not a promise of native refresh performance.
5. Move fixed scenery, compatible rigid pairs, animation tracks and static HUD artwork into reproducible offline output.
6. Warm the bounded mesh/instance working set before enabling play. Use persistent rotating GPU buffers and prepacked static groups. Retain optional resources to reduce reallocation, with fallback to packaged base detail on optional allocation failure.
7. Cull only presentation meshes outside conservative bounds and share read-only frame snapshots.
8. Use existing Menu → Display and Controller layout. Default to Auto; display local rolling timing metrics. Keep the existing visual design, control sizes, ARIA labels, menu interaction and reduced-motion preference. Do not expose asset filenames in the interface.
9. Update the user-facing graphics documentation and add regression checks; import the complete updated game package when testing.

## Verification and acceptance

- Reproduce all generated resources; validate all GLB meshes and animation tracks.
- Test 60/90/120 Hz cadence, pause resets, stall accounting, interpolation, instant blinks, movement response, culling and matrix reuse.
- Render at least 240 frames across quality changes; no additional GPU buffer creation or storage allocation in the steady-state tested workload.
- Confirm launch, Auto default, Low/resume, existing study state and lifecycle disposal.
- On physical mobile, compare Low versus Auto under the same camera and phases, including shield transitions, summons and sustained walking; capture p95 and worst frame intervals, CPU submission and discarded simulation time. Aim for stable device-appropriate cadence and fewer long frames. Do not promise a measured FPS gain before physical-device profiling.

The architecture remains asset-first; dynamic joint transforms, live effects and HTML interaction necessarily remain runtime work. Consolidated parts use the same geometry and material colors, though grain coordinates on merged surfaces can differ slightly. The GPU residency tradeoff is intentional and should be monitored on memory-constrained devices.
