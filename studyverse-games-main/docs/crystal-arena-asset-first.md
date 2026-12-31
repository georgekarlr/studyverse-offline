# Crystal Arena 3D — complete asset-first graphics

## Goals and decisions
Preserve the Standard Study contract, the existing celestial design, controls, accessible HTML HUD, optional offline audio, quality options and native WebGL 2 renderer. No size optimization target, runtime geometry generation, procedural body hierarchy, fixed-part assembly, legacy format or graphics fallback. Dynamic arena dimensions and world placement remain authoritative gameplay inputs. One complete logical object owns its geometry and all motion/quality/layout variants.

## Before / after
| Cause | Before | After |
| --- | --- | --- |
| Character geometry | Individual meshes assembled on every frame | Complete indexed hero/golem geometry with actor-local sampled part palettes |
| Animation | Runtime limb and gait calculations | Offline sampled full-body palettes; live selection, interpolation and blending only |
| Temple objects | Runtime composition of pillars, altar, tower, base and ornaments | Complete baked object geometry and authored layout/detail variants |
| Effects | Runtime creation of repeated component commands | Complete effect assets with authored normal/reduced-motion clips |
| Renderer | Instanced component mesh submissions | Instanced complete objects with independent per-instance palette texture rows in both color and depth passes |
| Graphics resources | Lazy mesh acquisition/eviction and repeated uploads | Required resident geometry, preallocated bounded batches and exact unchanged-data reuse |
| Presentation | Render on simulation revision | Interpolated actor placement on browser callbacks, unchanged fixed 60 Hz simulation |
| Interface | Existing loading and Display UI | Same design, mandatory package progress and expanded diagnostics; no filenames |

## Architecture
```text
Pinned production source geometry + original offline authoring poses
  -> composed indexed objects + offline sampled palette clips
  -> 30 logical packages / 66 complete authored variants / 32 transport pages
  -> strict page, header, range and clip validation
  -> resident geometry and bounded instance/palette buffers
Fixed simulation + variable layout -> whole-object placement / clip sampling
  -> culling, authored LOD, independent instance palette rows
  -> WebGL 2 color and depth rendering -> existing canvas, HUD and labels
```

## Specific implementation
1. Generate complete hero/golem packages, baked gait, breathing, dash, recovery, five cast stages, reduced-motion variants and crystal transfer motion. The original body-pose calculations are authoring inputs only, accessed from the pinned previous commit by the offline generator.
2. Bake complete altar, tower, pillars (height/color variants), platforms for all ten arena radii, ornaments and rings. Keep only layout-controlled placement/orientation/scale live.
3. Bake complete magical wave, warning, fireball, mobility, transfer and ambient effect assets. World-dependent positions and time selection remain live. All quality and motion variants belong to their logical object; transport pages are split at the existing 1 MiB convention, not compressed or substituted.
4. Validate every required page and contained variant before play. Reuse its owned backing bytes. No former GLB-library or procedural rendering path remains in the game.
5. Submit shared indexed geometry in instanced batches with an independent sampled palette for every actor. Preserve material atlas, authored detail selection, culling, shadows, context restoration and optional audio. The palette texture is sampled in the same vertex shader for color and shadow passes.
6. Interpolate visual positions separately from authoritative state, snapping Blink, recovery and ownership changes. Keep gameplay and study rules untouched. Extend existing performance diagnostics; keep the UI layout and controls.
7. Regenerate from a full repository clone: `node tools/generate-crystal-arena-composed.mjs`. Run the reproducible structural regression suite with Node 22+: `node --test tests/crystal-arena-assets.test.mjs`.

## Verification and limits
The connector-side deterministic checks regenerated the packages from the pinned source, compared all 32 stored Git blob hashes, validated every complete variant, checked 198 layout/motion cases (2–100 options, normal/reduced motion), exercised transfer/ownership and interpolation, and rejected a corrupted object. The Node regression test is included to reproduce these checks locally. Independent baked layer blending and periodic effect tracks may differ visually from the previous analytic joint/effect calculations; composed shadow membership is at object granularity. No physical-device FPS, exact pixel parity, full hosted import/SDK integration or real-device memory benchmark is claimed. No changes to the StudyVerse Offline host repository or study rules.

A mocked host/WebGL integration check loaded all 32 required pages plus synthetic material/UI resources, rejected a missing page, submitted 100 independent golems in both color and shadow passes, reused all unchanged instance/palette uploads on the second identical frame (0 upload bytes), and rebuilt resources after simulated context loss. The mock validates JavaScript resource and submission logic only. A Chromium shader/readback smoke was attempted but blocked by EGL/ANGLE display initialization in the test environment; no actual shader execution or browser rendering result is asserted.

## Hosted module startup correction
StudyVerse's current module compiler exposes only the first name in a comma-separated named variable declaration, although native ESM exposes all names. The original composite format declaration exposed the vertex stride but left the imported palette constants undefined in the host. The resulting non-finite palette texture width could produce WebGL 1281 on startup. Each graphics format constant now has its own export declaration, as do the existing cast timing constants. Required palette dimensions are validated before any allocation, and startup diagnostics distinguish vertex/index upload, vertex/instance setup and palette allocation. The numeric GPU diagnostic is retained instead of being overwritten by a generic startup event. No geometry, asset package, shader rendering algorithm, or study rule was replaced. The hosted export contract and dimension checks are covered by a focused regression test; actual device launch still requires verification.
