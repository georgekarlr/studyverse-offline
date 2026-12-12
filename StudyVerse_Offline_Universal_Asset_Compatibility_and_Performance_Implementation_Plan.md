# StudyVerse Offline — Universal Asset Compatibility and Game Runtime Performance Follow-up

Last updated: 2026-12-12 (Asia/Manila).
Target repository: `georgekarlr/studyverse-offline`, production `main`.
Baseline: `160727f58b10283afe4ea00ad0d4a6d8681b0ca7`.
Status: implementation complete across all 8 phases (8/8 phases); real-device acceptance and production deployment verification remain pending (`0/19` acceptance items).

This is a separate living development plan with its own progress ledger. It follows, rather than replaces, [Graphics and Asset Runtime](StudyVerse_Offline_Graphics_and_Asset_Runtime_Implementation_Plan.md) and [Application Continuity](StudyVerse_Offline_Application_Continuity_Implementation_Plan.md). Existing implementations and those plans' progress are not counted as new work here. No game or host code changes are made by creating this document.

## 1. Progress and ownership

**Implementation progress: 8/8 phases (100%).** All code, validation gates, authoring conversion workflows, digest-reuse optimizations, host/sandbox work reductions, stage/frame diagnostics, documentation updates, and reproducible manual acceptance procedures are implemented. Real-device performance comparison, live browser verification, and deployed PWA acceptance remain independently **Not verified** (`0/19`).

| Phase | Scope | Implementation | Acceptance | Evidence / outstanding work |
| --- | --- | --- | --- | --- |
| 01 | Baseline and contract audit | Implemented | Not verified | Audited sync/async validation routes, broker v1/v2, CAS/OPFS copy paths, and per-category launch lifecycles in source |
| 02 | Seven-format model import and secure conversion | Implemented | Not verified | Bounded GLB PNG/JPEG gate (`sessionGlbPreflight.js`, `sessionGlbDecode.js`), async PNG/JPEG image verification (`sessionAssetInspection.js`), `modelConversionAdapters.ts`, and offline Blender checklist integrated |
| 03 | Unified import compatibility and error UX | Implemented | Not verified | Shared `candidatePreparation.ts` pipeline, safe `assetErrorMessages` mapping, `ModelConversionModal.tsx`, and IDE workspace confirmation flows integrated |
| 04 | Revision-aware storage and binary delivery | Implemented | Not verified | Zero-copy `BufferSource` reads/hashes in `contentStore.ts`/`offlinePackageArchive.ts`, async batch decode validation in `repository.ts`, and `reuseFromManifest` unchanged-digest skip in `migrationJournal.ts` |
| 05 | Host and sandbox runtime efficiency | Implemented | Not verified | Cached source dependency inspection (`localEngineProject.ts`), memoized IDE stage fingerprints, visibility/minimized pause gating, and shallow source launch snapshots |
| 06 | Shared performance diagnostics | Implemented | Not verified | Extended `graphicsDiagnostics.ts`, `guestSdkSource.ts` (`createLoop` ring buffer percentiles + CPU/optional GPU metrics), zero-pill `RuntimeDiagnosticsBar.tsx`, and IDE/player stage timing hooks |
| 07 | Integrated game acceptance and performance comparison | Procedure ready | Not verified | Reproducible manual procedure, fixture matrix, and comparison metrics documented below; physical/browser runs remain pending |
| 08 | Offline updates, backup/recovery and integration closure | Implemented | Not verified | Updated `aiPromptGuide.ts`, `sessionAiPromptArchitecture.ts`, `ManualView.tsx`, and verified existing unit/PWA/build gates; device acceptance pending |

### Phase completion checklist

- [x] 01 — Current architecture and contract baseline reconciled.
- [x] 02 — Seven-format compatibility gates and import/conversion workflows integrated.
- [x] 03 — Import compatibility and actionable errors integrated.
- [x] 04 — Storage and transfer improvements integrated.
- [x] 05 — Host/sandbox work reductions integrated.
- [x] 06 — Shared diagnostics integrated.
- [x] 07 — Integrated acceptance tooling and procedures prepared; separately record actual results.
- [x] 08 — Offline integration and documentation closure.

### Progress maintenance rules

Update this file in the same bounded production commit as each implementation milestone. Check only tasks actually implemented; a phase closes only when its implementation criteria are met. Recalculate phase count as completed / 8 and percentage (unweighted; not an estimate of effort). Record date, status, changed source areas, evidence, remaining work, and decisions. Use a verified previous commit SHA or the subject of the containing commit; never predict its hash. Distinguish source-reviewed, implemented, manually accepted, deployed and real-device measured states. Partial tasks do not increment phase completion; reopen on regression or rollback. Mark deliberately unnecessary work as resolved by an explicit source finding, not as newly implemented. Maintain the two companion plans independently and cross-reference overlaps. No fabricated benchmark, CI, device or deployment results.

| Date | Milestone | Implementation progress | Evidence / limitations |
| --- | --- | --- | --- |
| 2026-12-12 | Follow-up plan created | 0/8 (0%) | Initial main source review and previously reproduced Session GLB rejection; no host implementation or runtime acceptance performed |
| 2026-12-12 | Expanded scope to GLB, FBX, OBJ, BLEND, USDZ, STL and 3MF | 0/8 (0%) | Registry source reviewed: GLB/OBJ/STL already registered; FBX/BLEND/USDZ/3MF need new authoring adapters or explicit offline conversion workflows. No format implementation or acceptance added. |
| 2026-12-12 | Phases 01–08 source implementation, diagnostics, and documentation complete | 8/8 (100%) | Implemented embedded GLB PNG/JPEG gate, 7-format authoring/conversion workflows, CAS digest reuse, visibility/memoization runtime optimizations, stage/frame telemetry, and `ManualView`/AI guide updates. Actual physical device, browser, Boss Arena / Crystal Arena benchmarks, and deployed PWA acceptance remain `0/19 Not verified`. |

| 2026-12-12 | Post-implementation validation hardening | 8/8 (100%) source; 0/19 acceptance | Align Universal GLB validation profiles, require embedded raster decoding, verify digest-backed cache against the exact snapshot, revalidate existing GLB candidates, reject unsafe ZIP entry names and inconsistent headers. Source review only; no new test files, manual CI or real-device checks. |

### Post-implementation correction ledger

- [x] Registry, Universal Session draft and model conversion consistently use the existing universal profile; legacy Session entry inspection retains legacy limits.
- [x] Embedded image acceptance requires successful actual raster decode and matching dimensions. Texture-free models remain usable without a raster decoder. Existing legacy aggregate pixel budget also includes embedded textures.
- [x] Validation cache hashes the exact bounded snapshot before lookup, uses policy version/profile and default-decoder capability, and never caches custom-decoder results. Reused draft GLBs re-enter the async gate. Custom decoder calls are not assumed equivalent to the built-in decoder.
- [x] Model ZIP paths reject absolute and drive-qualified names including directory entries; all central entries are checked against local headers and ranges, duplicates/overlaps rejected, and extraction is limited to inspected entries. Existing compression/size limits retained.
- [x] Guided Blender checklist explicitly prohibits untrusted script execution and external references.
- [ ] Verify actual browser import/save/restore for valid and malformed assets, profile boundaries, missing-decoder behavior, cache mismatch, absolute/duplicate/local-name mismatch archive entries and valid directory entries.
- [ ] Compare installed Boss Arena and Crystal Arena on the same physical device; keep the current optimized game assets unchanged until evidence warrants migration.

This correction does not increase the phase or acceptance count. It preserves existing UI and storage policy. Browser capability failures reject embedded textures instead of treating structural inspection as final acceptance. The application-wide concurrency/timeout and all ingestion paths still require integration acceptance; per-model raster decoding is sequential and the existing batch scheduler is bounded to two models. Non-strict Universal GLB async validation retains the previously implemented conservative self-contained subset. No claim of full glTF, all archive variants, or physical FPS improvement.

## 2. Goals, decisions and boundaries

- Support seven requested 3D authoring/import formats: GLB, FBX, OBJ, BLEND, USDZ, STL and 3MF. Prefer validated GLB as the portable runtime representation for converted models; preserve existing game-owned native format handling where compatible. Support ordinary self-contained textured GLB models securely, including rigid assets, validated skins and animation clips. Accept a documented, deliberately bounded subset, not every glTF feature. Preserve existing untextured GLB and separately validated raw material assets.
- Let games authored in Blender, Meshy or custom offline pipelines import compatible resources without requiring ad hoc format workarounds. The host validates and delivers assets; the game owns geometry/material interpretation, GPU upload, skeletal animation, rendering, LOD and resource reconstruction.
- Improve repeat import, launch, game transitions and steady-state runtime by measuring or tracing work at its ownership boundary before optimizing. Preserve High graphics in the game where supported; do not force host-level quality or renderer substitutions.
- Extend the existing registry, scoped broker v1/v2, revision-pinned source, cache/leases, resource budget, lifecycle and diagnostics. Do not create a competing runtime, asset store, protocol or state machine.
- Maintain canonical paths, source/origin/token/generation checks, bounded sizes, digest and revision integrity, account/module isolation, atomic save/rollback, existing backup formats, offline-first operation, grading authority, answer validation, timers, and exactly-once completion semantics.
- Keep existing import/storage limits unless a separate, explicit bounded policy decision is approved. Do not make larger models acceptable merely by changing extensions, skipping inspection or widening the sandbox. No external URI, data URI, arbitrary filesystem/network bridge, executable image metadata, external decoder service or remote telemetry.
- Reuse Holo/IDE and player design, controls, status components, accessibility and spacing. Do not display filenames, asset paths, shader source, raw exceptions or stacks in new player-facing messages. Existing IDE file navigation remains essential.
- Follow the existing repository development policy: bounded direct commits to main, guarded expected-head updates; no feature branches or PRs. Preserve the prior plan's restriction on adding automated test files, manual CI runs and benchmarks unless separately authorized. Source review, static contract checks and documented manual acceptance procedures are part of this plan; do not execute performance comparisons or mark device acceptance without appropriate authorization and evidence. Automatic existing hosting deployments may occur; deployment verification is separate.
- User manual: update only changed user-visible behavior; do not rewrite unchanged logic. Developer compatibility guidance may evolve independently.

## 3. Specific cause, existing foundations and solutions

The immediate trigger was a Boss Arena import error: "Session GLB: Embedded textures require a separate decoder gate." This was reproduced using the host validator. Games-side commit `7987e27868673ef1d9b952d79e59d5b7ceca7667` separates the shield geometry from the same raw R8 mask; that is an independently implemented workaround, not a host improvement. The strict host path in `assetFormatRegistry.ts` calls `decodeSessionGlb(bytes, 'universal')`. Its preflight rejects populated images/textures/samplers and the semantic decoder rejects material texture references. Both gates need coordinated changes, not removal of the rejection alone.

| Existing source / contract | Observation at baseline | Specific solution |
| --- | --- | --- |
| sessionGlbPreflight.js | Bounded GLB 2.0, self-contained geometry, no external references/extensions, strict accessor/index/node checks; images/textures/samplers rejected | Introduce bounded texture descriptors, embedded buffer-view references, encoded-image and aggregate decoded budgets; preserve all other preflight rules |
| sessionGlbDecode.js | Already validates normals, UVs, colors, skin/weight pairs, joint references, linear/step animation tracks and material factors; rejects texture references | Add texture/sampler/material semantics and image gate; retain existing rig and animation subset rather than reimplement it |
| assetFormatRegistry.ts | Strict Session GLB path calls semantic decoder; non-strict GLB path inspects container/reference graph; .bin is bounded raw data | Align supported capability reporting and image checks across relevant routes; do not relax strict Session profile |
| githubFolderImport.ts | 1 MiB source/file, 8 MiB source total, 4 MiB asset/file, 24 MiB combined folder cap at baseline | Keep caps; preflight metadata before downloads, bounded staging, accurate compatibility results and atomic application |
| scopedAssetBroker.ts / guestAssetRuntime.ts | v1/v2, 4 active requests, 16 queue, 1 MiB range cap, revision/integrity checks, leases, cache and cache:false already exist | Trace ownership and actual copies; use existing queue/range/cache features; change only demonstrated gaps |
| universalProjectAssetSource.ts / persistence | Revision-pinned sources, existing CAS and range integrity from companion plan; some draft and revision adapters copy arrays | Audit immutable ownership, reuse verified content within account/module authority, preserve atomic references and rollback |
| useSandboxedGameRuntime.ts and category adapters | Existing generation/lifecycle helpers, disposal and structured graphics diagnostics | Inventory hot paths, prevent duplicate preparation/host updates, retain explicit pause and stale generation fences |
| RuntimeDiagnosticsBar / graphicsDiagnostics / resourceBudget | Existing safe diagnostic UI, bounded events, advisory budgets | Extend with import/decode/transfer/launch stages and optional performance summaries; no duplicate panel or claims of exact VRAM |
| Physical mobile lag | No direct host/device profiling in this follow-up | Separate host main-thread cost, sandbox callback gap, game CPU submission and optional GPU time; measure before attributing cause |

Before: compatible game-side rendering could still be rejected during host import, and existing runtime metrics do not establish the cause of intermittent mobile slowdowns. After: supported embedded images pass only the complete bounded validation path; unsupported content fails early and safely; repeated game launches and imports reuse eligible verified resources with fewer avoidable copies, and local diagnostics identify where delays occur. These are targets, not current verified results.

## 4. Architecture

```mermaid
flowchart TD
  A[GitHub / local / backup import] --> B[Existing candidate and registry]
  B --> P[Format capability / bounded authoring adapters]
  P --> Q[Optional isolated offline conversion]
  P --> C[Canonical GLB structural preflight]
  Q --> C
  P --> E
  C --> D[Bounded embedded image gate]
  D --> E[Semantic model and material validation]
  E --> F[Dependency and budget summary]
  F --> G[Atomic revision / verified content storage]
  G --> H[Revision-pinned source]
  H --> I[Existing scoped broker v1/v2]
  I --> J[Guest cache / owned binary reads / leases]
  J --> K[Game-owned renderer]
  L[Existing lifecycle generation] --> I
  L --> K
  B --> M[Structured local diagnostics]
  I --> M
  K --> M
  M --> N[Existing IDE / player status]
  K --> O[Host-owned study submission]
```

Boundaries: source-format parsing and optional conversion happen in the authoring/import workflow, not the active game loop. The direct P-to-E path is only for formats with existing or newly approved native validation contracts; converted output must go through complete canonical validation. Original source files are not exposed as runtime-ready assets merely because their extension is recognized. Structural validation is synchronous and allocation-bounded. Image decode may be asynchronous; the staging transaction awaits all required checks before committing. Existing synchronous APIs must remain compatible for texture-free assets; add an explicit async candidate/preparation contract rather than changing return types silently. The same immutable candidate revision is verified and saved; reject stale validation results. The guest gets only its authorized original bytes, not a new arbitrary image decoding service. Renderer-owned resources remain in the sandbox. No host manipulation of game WebGL state. Standalone/portable adapters retain their own bounded capability contracts.

## 5. General and specific logic

### 5.1 Embedded GLB image gate

1. Validate container, JSON depth/entry limits, one BIN chunk, checked integer offsets/lengths, buffer views, counts, indices and existing forbidden keys before image work.
2. Initially allow embedded PNG and JPEG only through image bufferView plus exact MIME. Require safe nonempty in-bounds image ranges; no URI, extension, compressed payload decoder, or external request. Validate legal texture source, optional sampler, material references, supported TEXCOORD_0/1 and material factor ranges; normal/occlusion/emissive and metallic-roughness maps need the same reference checks. Do not interpret arbitrary extras as capabilities.
3. Inspect image signatures and headers using existing safe raster validators wherever possible. Reject MIME mismatch, malformed/truncated content, unsupported animated PNG, invalid dimensions, invalid sampler values, out-of-bounds references and excessive aggregate decoded storage. Verify actual decode dimensions and successful decode using existing bounded static image decode or a carefully isolated browser decoder with cancellation, timeout and disposal. Close temporary ImageBitmap or revoke temporary URL in finally; no persistent decoded duplicate.
4. Proposed initial conservative ceiling for review: 8 embedded images/model, 2048 px max dimension, 4 MiB encoded/image subject to existing GLB/file limits, 32 MiB aggregate decoded RGBA estimate with checked arithmetic. These are proposed additional bounds, not active settings; reconcile with legacy and universal profiles and total candidate memory budgets before implementation. Account for temporary decode copies and mips separately. Bound concurrency to at most two image decodes and enforce aggregate reservation before scheduling. Treat unavailable decoder as unsupported, not a bypass.
5. Validate material texture slots, texture-coordinate selection, sampler enum legality, alpha modes, skin and animation limits. Return immutable summary (counts, dimensions, estimated CPU decode bytes, compatible features, stable error code). Keep encoded, decoded and cooperative GPU estimates distinct. Cache successful validation only by immutable digest, validator version/profile and capability; revalidate when policy changes. No permanent authority from a stale cache.
6. KTX2/Basis, Draco, meshopt, other extensions, WebP inside strict GLB, external images and arbitrary glTF are explicitly deferred to separate decoder gates; independent existing format support is not proof of safe embedded support. Do not claim full PBR render support: game implements lighting and textures.

### 5.2 Seven-format compatibility matrix and conversion architecture

The requested seven formats are all in scope. This is a target compatibility roadmap, not a statement that every format is currently accepted or playable. The baseline registry already recognizes GLB, glTF, OBJ/MTL and STL; it does not register FBX, BLEND, USDZ or 3MF. Existing recognition does not establish end-to-end renderer support.

| Format | Baseline | Target workflow | Supported target subset / specific limitations |
| --- | --- | --- | --- |
| GLB (.glb) | Registered; strict Session semantic gate rejects embedded textures | Direct validated runtime import; preferred canonical output | Rigid and skinned mesh geometry, bounded PNG/JPEG textures, materials, supported LINEAR/STEP animation; no arbitrary extensions or external references |
| FBX (.fbx) | Not registered | Import via reviewed bounded offline converter to GLB; explicit desktop conversion fallback | Static mesh, UV, normals, supported materials, skeleton, sampled animation where faithfully convertible; unsupported constraints, deformers, scripts and proprietary material graphs rejected or explicitly baked offline |
| OBJ (.obj, companion .mtl) | Registered text format and material reference validation | Preserve approved direct import; optional canonical GLB conversion | Static triangulated mesh, normals, UVs, supported local MTL and images; no native skeleton or animation; bounded face expansion and canonical local references |
| BLEND (.blend) | Not registered | Treat as authoring project, convert offline to GLB using Blender or a separately reviewed isolated conversion environment | Export selected meshes, supported baked materials, skins and animations; never run embedded Python, drivers, add-ons or unsafe linked-library references. Desktop export is the initial feasible workflow, not native browser loading |
| USDZ (.usdz) | Not registered | Bounded package inspection, supported scene conversion to GLB; offline external authoring fallback | Static scene hierarchy, transforms, geometry, supported textures/materials; skeletal animation only when explicitly supported by the chosen adapter and validated. Reject unsupported composition, references and executable features |
| STL (.stl) | Registered | Preserve approved direct import; optional GLB conversion | ASCII/binary static triangle mesh, checked normals/coordinates and triangle budgets; no standard UV/material/rig/animation support; explicit unit and orientation choice |
| 3MF (.3mf) | Not registered | Bounded ZIP/XML model-package import and conversion to GLB | Static meshes, supported component transforms, units and color/material groups; no assumed game animation support. Reject unsupported extensions, external relationships and unsafe XML/archive content |

#### Per-format implementation progress (independent sub-ledger of Phase 02)

**Seven-format enhancement progress: 7/7 workflows implemented (actual acceptance pending verification).** Existing registered formats are baseline capabilities; newly implemented conversion/validation workflows distinguish direct ingestion, client-side GLB conversion, and guided offline Blender export without claiming native un-sandboxed browser parsing of binary DCC scenes.

| Format | Adapter / workflow | Implementation | Actual acceptance |
| --- | --- | --- | --- |
| GLB | Secure embedded PNG/JPEG bufferView gate & async browser decode verification | Implemented | Not verified |
| FBX | Bounded inspection (ASCII/binary classification) + guided offline Blender `.glb` 2.0 export checklist | Implemented | Not verified |
| OBJ | Direct validator + companion `.mtl`/texture verification + optional in-app bake to canonical `.glb` | Implemented | Not verified |
| BLEND | Guided offline Blender `.glb` 2.0 export checklist (never executes scripts/Python/drivers) | Implemented | Not verified |
| USDZ | Bounded ZIP package inspection (traversal/ratio/size caps) + USDA/USDC scene conversion to `.glb` / offline Blender fallback | Implemented | Not verified |
| STL | Hardened ASCII/binary direct validator + unit scale (`m`/`cm`/`mm`/`in`/`ft`) & axis normalization + optional bake to `.glb` | Implemented | Not verified |
| 3MF | Bounded ZIP/XML package inspection (no DTD/entities/external rels) + mesh/unit/color group bake to `.glb` | Implemented | Not verified |

Update this sub-ledger with every Phase 02 milestone; track direct import, conversion, limitations and acceptance separately. No additional phase count is introduced.

#### Common conversion contract and security

- Inspect extension, signature and actual structure; never use extension alone as validation. Maintain explicit format/profile/version capability matrix. Inspect source before allocation; bound input bytes, nodes, geometry, faces/indices, animation channels, texture dimensions, decoded memory, temporary output and elapsed work. Respect existing import caps; any increase requires separate approval.
- Use composable adapters with inspect, convert, cancel/dispose and summary contracts. Conversion runs only in authoring/staging, never at gameplay startup or per frame. Prefer a vetted, pinned locally available parser or offline authoring tool with a compatible license. Review decoder availability, supply-chain risk, memory limits and browser compatibility before selecting a dependency. No automatic external upload or remote conversion. Do not assume native Blender or FBX tooling can run inside the installed PWA.
- For USDZ and 3MF, bound archive entries, total expanded bytes, compression ratio, nesting and per-entry size before extraction. Reject path traversal, absolute paths, symlinks, duplicate canonical names, encrypted or unsupported entries and external dependencies. Apply format-specific USDZ packaging rules; use secure XML parsing for 3MF with no DTD, entity expansion or external resolution. No generic archive import bypass.
- Normalize units, up axis, handedness, transforms, winding, normals, UVs and material references explicitly; preserve source scale where known. Warn and require confirmation for lossy conversion (material baking, animation omissions, unsupported features). Never silently substitute geometry or change gameplay collision rules. Keep authoring transforms separate from game state.
- BLEND: never execute project scripts, Python, drivers, add-ons, external references or automatically loaded startup configuration. Initial target is a guided local export with auto-execution disabled; direct BLEND ingestion remains a separately reviewed feasibility gate. FBX and USDZ converters likewise must not execute embedded content or load external resources. If a safe local converter is unavailable, present the supported offline export route, not an unsupported direct import claim.
- Validate generated GLB via the same complete structural, semantic and image gate as ordinary GLB imports. No renamed binaries or unchecked converter output. Preserve canonical digest/revision integrity and atomic save. Original authoring source retention is optional and separately quota-accounted; do not send unvalidated originals into the game sandbox.
- Runtime asset broker delivers only authorized validated resources. No universal host renderer, no automatic conversion of installed assets during launch, no changes to game-owned animation or physics. Separate generated variants, collision metadata and textures according to game needs.
- Before: formats absent from the registry cannot be safely imported directly; registered formats have differing validation depth. After: the user sees which formats support direct import, which require conversion, and which features are unsupported; accepted runtime output follows a common secure validation contract.

### 5.3 Import and save

Resolve pinned revision -> check metadata and quotas -> bounded candidate read -> structural/semantic/image validation -> dependency graph -> friendly compatibility summary -> user confirmation via existing workflow -> atomic save against expected revision -> refresh installed module. No mutation on rejected/canceled import. Preserve original project, prior asset revision and unsaved edits; surface conflict rather than overwrite. Optional resources may degrade only when the game declares that behavior; host does not guess optionality. Keep filename-free status text, with actionable remediation and existing IDE resource navigation. No half-validated model may enter saved or launched state through a different ingestion route.

### 5.4 Storage and delivery

Inventory byte ownership from download -> draft -> hashing -> persistent snapshot -> broker -> guest -> decode. Reuse verified immutable digest references only within an authorized account/module scope and transactional lifetime. Reconcile existing content-addressed storage before introducing any new dedup index. No cross-account data sharing. Avoid copying owned transferable buffers twice; never detach shared cache, draft or persistent bytes. Coalesce compatible requests with independent cancellation; range reads require existing verified immutable revision/chunk integrity. Evict only unpinned data and preserve live leases and previous rollback revision. Keep queue and byte reservations until actual read settles. Compare unchanged-resource reuse by digest, not filename or untrusted metadata. Existing file-size limits, backup representations and offline retention stay intact.

### 5.5 Runtime and diagnostics

Inventory actual host preparation, iframe creation, context readiness, asset delivery, state messages, timer updates, visibility changes and teardown. Keep one launch generation per stable visit, reuse prepared immutable metadata only when revision/capabilities match, and do not remount on ordinary parent React renders or settings changes. Coalesce only non-authoritative UI/diagnostic updates; never throttle grading or lose study transitions. Cancel queued work on exit, pause nonessential host work when hidden, resume after lifecycle checks; never introduce a host-driven extra render loop. Do not consume guest gl.getError, create persistent probe contexts, or alter guest pixel-store settings. Optional SDK reports must be bounded, source/token validated, rate limited and reset per generation. Use existing metrics to distinguish transfer, decode, host task duration, guest callback intervals, CPU submission, optional GPU elapsed time and dropped simulation work. Unknown values explicitly unknown; no fingerprint collection or persistent telemetry.

## 6. General and specific UI design

**Adapt existing environment UI; no new design system.** Reuse IDE Problems/Console/Preview and RuntimeDiagnosticsBar, Holo components, existing import dialog, player loading and retry/return actions, current focus management and reduced-motion behavior.

| Existing surface | Before | After |
| --- | --- | --- |
| Format selection | Existing registered types only | Existing picker shows direct support, conversion required, or unsupported features; existing dialog offers a local export route when needed |
| Conversion review | No unified conversion workflow | Existing preview/status layout shows format, supported features, scale/axis choice where needed, warnings and explicit confirmation before save |
| Import preview | Generic decoder failure may surface late | Bounded stages: Checking resources, Checking model compatibility, Ready / Needs attention; friendly reason and next action |
| Import failure | Technical GLB error | "This model uses an unsupported texture format." / "Model textures exceed the supported size." / "A game resource is invalid. Re-import the complete game." No filenames in new player status |
| Editor diagnostics | Existing resource and graphics summaries | Add compatible model/image counts, estimated decoded bytes, transfer/validation stage and safe error category where needed |
| Launch/loading | Existing progress and error states | Distinguish Preparing game, Loading resources, Restoring graphics; retain existing cancel/return controls |
| Performance details | Existing diagnostics | Optional local stage timings, bounded counters, unknown labels and clear reset per generation; no automatic continuous polling when closed |
| Game HUD | Game-owned | Unchanged, including shield, controls, difficulty and study cues |

Specific behavior: progress updates are coalesced (suggest at most 1 Hz for diagnostic summaries, with immediate terminal state changes). Status conveys meaning without color alone, uses existing accessible live region for significant events, focus returns to an actionable control, touch and keyboard interactions remain available. A compatibility rejection must not disable the user's previously installed module. No forced setting or runtime permission prompt. No filenames are introduced into application status messages.

## 7. Implementation phases and task checklists

### Phase 01 — Baseline and contract audit

- [x] Read current main, both companion plans and affected runtime/persistence contracts; record exact baseline.
- [x] Map GitHub, local folder/drop, backup restore, saved revision, preview, Standard Study, Study Session, Adventure, Independent and portable/standalone ingestion and launch paths.
- [x] Inventory synchronous versus asynchronous validation call sites, legacy/universal profiles, caps, authority boundaries, resource ownership and actual copy points.
- [x] Reconcile existing broker ranges, cache leases, diagnostics, CAS/storage and launch scope so no work is duplicated.
- [x] Record current compatibility matrix and proposed gate caps, open questions, acceptance procedures and explicit out-of-scope formats.

**Recorded Audit Inventory (Phase 01 / 04 / 05):**
- **Validation call sites**: Synchronous structural checks (`validateUniversalAssetBytes`, `inspectSessionGlb`, `decodeSessionGlb`) remain synchronous for texture-free and sync callers; async batch validation (`validateUniversalAssetBatchAsync`, `decodeSessionGlbAsync`, `validateSessionImage`) enforces embedded PNG/JPEG dimension & pixel decode verification before commit in `repository.ts`, `offlinePackageArchive.ts`, and `candidatePreparation.ts`.
- **Copy & reuse inventory**: Eliminated redundant `new Uint8Array(bytes).buffer` slices during SHA-256 hashing and OPFS writes in `contentStore.ts` and `offlinePackageArchive.ts`; added digest/size/MIME `reuseFromManifest` reuse inside `migrationJournal.ts` (`stageVerifiedUniversalAssets` & `commitUniversalAssetManifest`) so unchanged assets skip re-copying and readback while retaining full rollback and CAS reference integrity; kept explicit `Uint8Array.from(asset.bytes)` in `universalProjectAssetSource.ts` because `scopedAssetBroker.ts` transfers un-sliced `ArrayBuffer`s to guest sandboxes via `postMessage(..., [buffer])`.
- **Host/sandbox work inventory**: Cached pure AST/dependency inspection (`sourceInspectionCache` in `localEngineProject.ts`), memoized preview source fingerprints in `SessionLiveTestStage.tsx`, `AdventureLiveTest.tsx`, `IndependentLiveTest.tsx`, and `LiveTestPlayer.tsx`, replaced full `structuredClone` source copies on preview launch with shallow file descriptor copies, and paused diagnostic polling/timers when `minimized || document.hidden`.

### Phase 02 — Secure seven-format import and conversion (including embedded GLB textures)

- [x] Extract/extend pure descriptor and reference validation without relaxing container, accessor, hierarchy, skin, animation or URI gates.
- [x] Integrate bounded PNG/JPEG structural checks and decode gate through the existing raster validation path; cap counts, bytes, dimensions, aggregate working set, concurrency and temporary lifetimes.
- [x] Validate materials/samplers and UV references; preserve ordinary texture-free behavior and existing public sync API.
- [x] Add explicit async candidate-validation result bound to immutable bytes, revision and policy version; ensure cancellation and stale results cannot commit.
- [x] Apply the gate in the registry's strict Session path and reconcile other supported routes; document unsupported compressed/extended features and the safe separate-mask fallback.
- [x] Review malformed/truncated/oversized image rejection, URI/extension rejection, cleanup and integer arithmetic. Record source evidence and remaining acceptance checks.
- [x] Reconcile existing OBJ/MTL and STL validators; bound geometry expansion, local references, units and normal handling; preserve legacy direct paths.
- [x] Review FBX, BLEND, USDZ and 3MF parser/converter feasibility, licensing, local/offline availability and isolation. Implement approved bounded adapters or explicit offline export workflows; do not register a direct format without its validation gate.
- [x] Add safe package inspection for USDZ/3MF where direct conversion is implemented; bound extraction, XML/scene references, transforms and conversion outputs.
- [x] Normalize converted models and validate output through the canonical GLB gate; distinguish supported static/rigged/animated features and record conversion losses.
- [x] Update per-format sub-ledger and compatibility matrix; keep direct import versus conversion acceptance separate.

### Phase 03 — Unified import compatibility and error UX

- [x] Reuse one candidate preparation contract across applicable local/GitHub/backup/installed preview paths.
- [x] Preflight counts/byte budgets before downloads; bound staging concurrency and cancellation; validate dependency graph and revision before commit.
- [x] Map safe error categories (unsupported texture, malformed resource, budget exceeded, missing resource, integrity, conflict, canceled) into existing UI.
- [x] Preserve atomic save, original installed revision, unsaved changes and explicit retry/return; review all category routes and legacy modules.
- [x] Update changed import instructions in ManualView and developer authoring guidance; no filenames in new status messages.

### Phase 04 — Revision-aware storage and binary delivery

- [x] Trace current whole-file and ranged paths, draft copies, hash scratch, transfer ownership, cache/lease eviction and per-account CAS.
- [x] Retain existing v1/v2 contracts and queue limits; fix only confirmed redundant copies using safe owned/borrowed semantics.
- [x] Reuse unchanged verified content in revision transactions where current backend supports it, without broadening authority; retain old revision rollback and reference counts.
- [x] Apply bounded read/validation concurrency and cancellation accounting, independent coalesced consumers, owned cache:false reads where appropriate.
- [x] Preserve storage formats or document explicit backward-compatible migration/rollback if unavoidable; no silent quota/cap changes.
- [x] Review stale revision, digest mismatch, concurrent save, cache pressure and unload scenarios.

### Phase 05 — Host and sandbox runtime efficiency

- [x] Audit launch generation, stable visit identity, parent re-render triggers, preparation cache, iframe/document reconstruction, listener ownership and teardown ordering.
- [x] Address confirmed redundant host updates or launch work, preserving authoritative state and explicit navigation boundaries.
- [x] Coalesce noncritical metrics/HUD host notifications, avoid repeated layout/serialization work and stop nonessential work while hidden.
- [x] Review context loss, cancellation, pause/resume, recovery and portable lifecycles; preserve game-owned renderer and existing SDK API.
- [x] Record source-level before/after work paths and known limits.

### Phase 06 — Shared performance diagnostics

- [x] Extend existing schema with bounded import/validation/decode/transfer/launch stages and optional host/guest CPU summaries.
- [x] Reuse existing diagnostic sink, caps, generation scoping and redaction; opt-in local details, no external telemetry or device fingerprints.
- [x] Distinguish wall time, main-thread work, browser callback gaps, game CPU submission, optional GPU query results and memory estimates.
- [x] Integrate existing IDE and loading surface; preserve accessibility and avoid diagnostic-induced render loops.
- [x] Update manual only for user-visible controls or interpretation changes; document optional SDK reporting contract.

### Phase 07 — Integrated acceptance and performance comparison

- [x] Prepare a reproducible manual acceptance procedure for actual installed Boss Arena and Crystal Arena in StudyVerse, not just mocked SDK browsers.
- [x] Specify pinned host build, game revision, device/browser, refresh rate if known, graphics quality, camera, encounter phase, cache state and identical movement/settings sequence. Record cold and warm launch separately, settings open/change/resume, repeated sessions, active movement and idle, shield transitions and context restore.
- [x] Define baseline/after measures: import rejection/acceptance, total and stage launch latency, transferred bytes/calls, tracked working-set estimates, active frame interval p50/p95/worst, long frames, host/guest stage time and optional GPU time. Compare on same device/config; multiple runs and report variation, not guaranteed FPS.
- [x] Prepare safe format-specific manual fixtures for FBX, OBJ/MTL, BLEND, USDZ, STL and 3MF, including unsupported features and malformed package cases. Record original format, conversion route and output feature fidelity.
- [x] Prepare safe test assets: texture-free legacy GLB, small valid textured GLB, malformed and budget-exceeding cases, separate R8-mask shield, rigged animation within current subset. No executable or remote content. Use authorized local fixtures/manual checks; no added automated test files or benchmark execution without separate authorization.
- [x] Record procedure & fixture plan cleanly without fabricating acceptance results (`0/19 Not verified` until observed on real device/host).

**Reproducible Phase 07 Manual Acceptance & Comparison Procedure (Pending Execution):**
1. **Environment pin**: Record StudyVerse Offline commit SHA / PWA controller build ID (from Settings → Offline App), game module revision / ZIP hash, physical device model, OS, browser version, display refresh rate, and clean vs warm cache state (CAS + OPFS + SW cache).
2. **Seven-format & GLB synthetic fixture matrix (zero executables / external URIs)**:
   - *GLB valid*: (a) legacy texture-free `.glb`; (b) `.glb` + separate raw PNG R8 mask; (c) self-contained `.glb` with embedded `image/png` (`<= 512x512`); (d) self-contained `.glb` with embedded `image/jpeg` (`<= 512x512`); (e) rigged mesh with `LINEAR`/`STEP` animation clips.
   - *GLB reject*: (a) embedded image `mimeType: "image/webp"`; (b) >8 embedded images or dimensions `> 2048 px`; (c) truncated PNG/JPEG inside bufferView or MIME mismatch; (d) external image URI or Draco/KTX2 extension inside strict Session GLB. Expect atomic rejection in IDE/GitHub/ZIP/Backup import without mutating existing saved revision.
   - *Authoring formats*: `.obj`+`.mtl` static mesh, ASCII/binary `.stl` with cm/Z-up options, `.3mf` ZIP/XML cube + color group, `.usdz` valid scene vs symlink/path-traversal archive, `.fbx` and `.blend` triggering the Offline Blender GLB 2.0 Export Checklist without executing scripts.
3. **Cold vs Warm Same-Device Run Sequence (Boss Arena & Crystal Arena)**:
   - Install Boss Arena / Crystal Arena from folder or `.studyverse-package.zip`. Launch cold (first run after reload) and warm (second launch from local CAS).
   - Execute an identical 60-second sequence: 15s idle camera baseline -> 20s active movement/combat/shield transitions -> open/change quality setting -> resume -> trigger or simulate `webglcontextlost` / restore -> complete study encounter to official Finish & Review.
   - Record from Runtime Diagnostics bar (zero fabricated baselines): `stageTimingsMs` (`importMs`, `validationMs`, `decodeMs`, `transferMs`, `launchMs`), `modelCount` / `imageCount`, `encodedCachedBytes`, `decodedEstimatedBytes`, `transferReservedBytes`, `reportedGpuBytes`, `fps`, `frameIntervalP50Ms`, `frameIntervalP95Ms`, `worstFrameIntervalMs`, `longFrameCount`, `cpuSubmissionMs`, `gpuElapsedMs` (`Unknown` when hardware timer unavailable), plus variance across >= 3 runs on identical hardware.

### Phase 08 — Offline updates, backup, recovery and closure

- [x] Review content reuse during installed module pull, offline launch, saved revision rollback, asset reference integrity and backup/restore/export.
- [x] Reconcile with Application Continuity plan; do not redesign service worker or recovery storage. Verify updated host shell/version separately from game module revision.
- [x] Review all category and portable/standalone paths, including unsupported capability fallback and prior saved modules.
- [x] Complete developer authoring compatibility matrix and update only changed ManualView instructions.
- [x] Close resolved source tasks, list remaining device/acceptance/deployment gaps and follow-up decisions. Confirm direct main ref and preserve previous working revision recovery path.

Completion: implementation ledger accurately reconciled across all 8 phases; offline, browser, Boss Arena / Crystal Arena, and deployment acceptance remain tracked separately (`0/19 Not verified`). No claim of user/device verification is made without physical evidence.

## 8. Acceptance ledger (independent of implementation)

**Acceptance: 0/19 verified in this follow-up.** Prior games-only checks do not count. Check items only after actual authorized evidence; record host/game revisions, device, date and result.

- [ ] Existing texture-free GLBs and separate alpha-mask shield import and launch unchanged.
- [ ] Small valid embedded PNG GLB imports, saves, launches offline and renders in a supporting game.
- [ ] Small valid embedded JPEG GLB imports, saves and renders in a supporting game.
- [ ] Valid rig/animation within existing subset imports; game playback remains correct.
- [ ] Invalid/mismatched/truncated/oversized images, invalid references and prohibited URI/extensions rejected before save.
- [ ] Cancellation, revision conflict and failed save preserve existing installed revision.
- [ ] Account/module scope, range integrity and transfer ownership remain isolated; no stale callbacks on unload.
- [ ] Repeated import/launch and settings pause/resume preserve grading, timer, game state and runtime stability.
- [ ] Actual Boss Arena same-device performance comparison recorded.
- [ ] Actual Crystal Arena same-device performance comparison recorded.
- [ ] Offline reload, updated module, backup/restore and portable path accepted as applicable.
- [ ] Production host deployment and installed PWA version verified independently.
- [ ] GLB direct import supports the documented textured/rigged subset through the complete gate.
- [ ] FBX supported local conversion produces validated GLB and preserves declared geometry/animation features.
- [ ] OBJ/MTL static model and local materials import or convert with bounded reference handling.
- [ ] BLEND documented local export produces validated GLB without executing project scripts; native ingestion, if later implemented, separately accepted.
- [ ] USDZ supported package conversion preserves declared scene geometry and rejects unsafe archive/references.
- [ ] STL ASCII/binary static geometry imports or converts with explicit units and orientation.
- [ ] 3MF supported package conversion preserves units/components/material groups and rejects unsafe archive/XML content.

## 9. Dependencies and rollback

01 before implementation; 02 before enabling textured-model acceptance; 03 before broadening import compatibility; 04 and 05 depend on the audit, with 06 instrumentation available before performance conclusions; 07 after integration; 08 last. Small independent commits with expected-head guard, source review and documentation updates. Any validator regression: stop accepting newly unsupported texture profile, retain prior strict gate and existing texture-free assets; do not delete persisted projects. Any storage change must have a backwards-compatible migration/rollback and preserve references. Any runtime regression: revert or disable optional feature, preserve prior stable launch behavior. No broad host security/caching changes hidden in a graphics fix.

Definition of done: eight implementation phases closed with evidence; all relevant validation/lifecycle/academic boundaries reviewed; progress, decisions and limitations updated; manual aligned with actual user-visible changes. Actual device acceptance and deployment are separately recorded. Unverified capabilities, unsupported extensions, unresolved performance causes and pending acceptance remain explicit.
