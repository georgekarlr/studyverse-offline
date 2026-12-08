# Session Games local binary assets — staged implementation plan

Status: A01–A02 staged preparation source implemented; isolated fixtures passed; full adapter verification and public asset lifecycle pending.
Baseline: f8470419e91853efd87dafd30728ab43013f43a5. Scope: Studyverse Offline, not Boss Arena gameplay.
Existing Completion-first C01–C04 roadmap retained; this is a separate workstream. The owner approved proceeding with binary asset support after the Boss Arena source-authored mesh milestone.

## Goals and decisions
Reuse the shared Standard-derived IDE, local storage, project revision/compare-and-swap checks, backup codec, bounded PNG decoder and trusted session adapter wherever applicable. Initial deliverable is offline local PNG textures and a conservative self-contained GLB 2.0 subset, with later extension and format support only after decoder verification. No remote model dependencies, new network permissions, arbitrary asset reads or executable asset formats. Preserve study privacy, host grading, Completion/Mastery and existing source-only projects. No filenames in the game chrome; project explorer may identify actual files. Do not activate a public toggle before all required paths pass.

## Current causes and solutions
| Before / observed cause | After / required solution |
|---|---|
| gameIdePolicy.ts Session binaryAssets=false; session source policy accepts JS/CSS/JSON | Shared asset-specific UI only after category readiness |
| sharedIdeTransfers source save/export branches previously ignore supplied texture arrays | A01 explicit fail-closed rejection before write/build; replace with actual asset path in later phases |
| assetPreflight.ts checks headers only; nativeWebGlPreview.ts decodes static PNG only for Standard Vanilla | Reuse header/hash/path preflight and actual PNG decode; staged GLB structural validator plus dedicated model decoder verification |
| repository.ts session source save excludes coordinated assets; install rejects assetRevision | Category-scoped atomic source + asset revision, validated installation and rollback |
| assetLibraryBackup.ts accepts editable Standard assets only | Versioned validated category-aware backup/restore with device-local installation status |
| sessionEligibility.ts excludes asset-bearing IDs | Eligibility depends on verified saved revision and supported renderer, not presence alone |
| sessionSandboxDocument.ts 2 MiB document limit; session runnable 10 MiB | Explicit bounded transport/package design; account for encoding overhead and local engine bundle; do not bypass limits |
| preparedSessionSandbox.ts uses opaque allow-scripts iframe | Preserve opaque sandbox, revision protocol and CSP; grant only project-scoped local asset API |
| GitHub/source JSON transfers filter source paths | Explicit validated binary transfer and clear unsupported-format errors; preserve source and assets on cancellation or failure |

## Architecture target
```mermaid
flowchart TD
  A[Shared IDE asset selection and preview] --> B[Path and size checks, digest]
  B --> C[PNG decode / GLB preflight and decoder]
  C --> D[Atomic source and asset revision]
  D --> E[Verified installed bundle]
  E --> F[Isolated project-local asset API]
  F --> G[Persistent Session Game renderer]
  D --> H[Versioned backup and runnable export]
  H --> I[Validated import and restore]
  I --> D
  J[Trusted study controller] <-->|Existing revision protocol| G
```

## UI and logic
Use existing HoloSpace workbench and project explorer, asset panel, Live Test shell and status messages. Extend existing texture panel into a shared asset panel only when model preview is supported; show type, size, validation/installation state, preview, replace/remove and bounded progress. Keep user assets separate from study data. General: snapshot source and selected assets before async validation; prepare and validate bounded bytes, bind to exact project revision, commit atomically, load only local assets, dispose resource lifetimes. Specific: reject collisions, traversal, malformed UTF-8/GLB chunks, external URIs, unapproved extensions, oversized decoded resources, stale CAS, incompatible category, incomplete backups, stale preview and ambiguous imports. Never infer successful validation from a header. Keep existing Standard asset behavior unchanged.

## Implementation order and gates
| Phase | Work | Current status |
|---|---|---|
| A01 | Audit gates, conservative GLB structural preflight, fail-closed save/export, candidate fixture | Source implemented; 36 isolated checks passed. Full adapter tests/typecheck pending |
| A02 | Unified prepared asset revision, actual PNG decoder and bounded model decoding/validation, framework selection | Staged source implemented; 36 new decoding checks and 36 A01 checks passed. TypeScript integration, engine loading and full verification pending |
| A03 | Atomic repository save/read/install/uninstall/delete, backup/restore and revision conflict handling | Pending |
| A04 | Scoped Session guest asset delivery, preview/runtime lifecycle and disposal, local engine model loading | Pending |
| A05 | Shared IDE asset import/preview/manage, GitHub and source transfer policy, runnable export/import and offline verification | Pending |
| A06 | Full integration, privacy/security, real-device/offline tests, docs/manual, activate capability only after gates pass | Pending |

A01 accepts only a narrow uncompressed, self-contained GLB subset: one JSON chunk and embedded BIN, bounded references and accessors, triangle primitives, node hierarchy, skin/animation structural checks. Embedded images, external URIs, extensions, morph targets, sparse accessors, CUBICSPLINE and other unsupported cases are rejected. The default 1 MiB model / 256 KiB JSON bounds are candidate-test limits, not a production quota. Preflight is not a full schema/semantic decoder, GPU safety proof or runtime loader. Existing shared PNG validation remains Standard-only until A02/A04. Do not advertise GLTF/GLB import yet. A01 helper is staged, not invoked by a public import flow; only the reject guard is connected to current save/export adapters. Separate review of model decoding, animation values, material/attribute semantics, aggregate resources and actual renderer support is mandatory before activation.

## Verification and rollout
A01 browser evidence: source a8cabe09d14740de36d8ff63936f21b8d780b702, exact JavaScript preflight and fixture loaded in Browser Rendering; 36 checks passed. Added Node test wrapper to existing test script and TypeScript shared-adapter regression tests at f99fe68e6833ce3b95329935f1c9f28f5aa6bd6f; these were not executed in the isolated run. No full repository dependency install, typecheck, build, CI, deployed preview, or actual Offline session verification performed. Public binaryAssets remains false; no schema migration or user library mutation. User manual remains unchanged until workflow changes. Preserve the existing roadmap's unverified C-phase evidence; do not claim those gates closed.

For later phases run targeted and complete test/typecheck/build suites, verify Standard parity, model/PNG decode, atomic failures, export/import and offline restart, renderer disposal, both Completion and Mastery, official host grading, real physical-device performance, and a suitable authored/licensed asset pack. Never treat a synthetic header or model preflight as a verified installed asset. 

## A02 implementation record — mixed asset preparation

Goals: reuse Standard PNG validation and prepare exact project-scoped PNG/GLB candidates without activating public importing. Before: structural GLB header/reference validation only; PNG decoder tied to Standard preview; no unified Session asset candidate. After: shared static PNG inspection/decode, bounded semantic GLB accessor decoding and aggregate mixed-media inspection, then a typed candidate bound to canonical source, compatibility metadata, renderer selection and an asset revision. Existing shared HoloSpace UI is unchanged. No public controls, storage migration, guest delivery, CSP or study protocol changes.

Specific logic: shared asset preflight/backup encoder verifies path collisions, SHA-256 and byte lengths before mixed inspection. Actual browser image decode verifies dimensions after all candidate pixel bounds are checked; Standard preview delegates to the extracted same PNG helper. GLB decoder consumes a byte snapshot, reuses A01 container preflight, reads bounded numeric accessors, checks finite values, declared bounds, supported vertex attribute formats, skin joints/weights, node transforms, material factors and animation timestamps/values. Reject unsupported embedded textures, morphs, extensions and remote URIs. The candidate stores immutable encoded entries and metadata, never mutable decoded arrays or GPU objects. A private in-process WeakSet and exact source/revision match reject forged or stale candidates. Only editable Vanilla Session Games are considered; native/Three/Babylon selection reflects existing source imports, not a declaration of verified model loader support. Runtime engine decoder/render integration remains A04 work.

Candidate limits (not production quotas): four files, 1 MiB per file, 1.5 MiB total raw bytes, 1024 pixels per PNG dimension, 2 Mi pixels total, 500,000 decoded model scalars and 200,000 instanced triangles in aggregate, 2,100,000 encoded characters. The existing 2 MiB guest document limit remains unchanged; transport budgeting belongs to A04. A02 is a deliberately restricted semantic decoder, not general glTF conformance validation or full renderer acceptance.

```mermaid
flowchart LR
  A[Canonical source and asset revision] --> B[Shared hash and backup codec]
  B --> C[Static PNG decode]
  B --> D[GLB numeric decode]
  C --> E[Aggregate resource budget]
  D --> E
  E --> F[Immutable staged asset candidate]
  F --> G[Future atomic repository and runtime integration]
```

Steps completed: (1) extract shared PNG decoder, (2) add bounded GLB semantic decoder, (3) validate mixed-media aggregate budgets, (4) bind staged candidate to exact source and asset revision, (5) add fixture and typed adapter tests. Exact candidate aba936b15163756634cb22abb1bc650d9530bb0e passed 36 prior structural and 36 new decoding checks in Browser Rendering using JavaScript module factories and a real canvas-generated PNG / createImageBitmap decode. Checks cover finite/bounded geometry, valid and invalid animation/skin fixtures, material and attribute rejection, mixed entries, decoder dimension mismatch, aggregate pixel/scalar caps, immutable metadata and async mutation isolation. TypeScript adapter tests, Node wrapper, existing Standard regression suite, typecheck and build were not run. No engine/model rendering, real Offline account storage, device measurement or deployed acceptance. A01–A02 verification remains partial; next implementation A03 atomic persistence, without enabling the public capability. Full acceptance A06 is required. User manual unchanged because workflow unchanged.
