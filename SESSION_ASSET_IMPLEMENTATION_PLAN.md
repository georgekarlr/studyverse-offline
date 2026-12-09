# Session Games local binary assets — staged implementation plan

Status: A01–A05 source implemented at the restricted local PNG/GLB scope (A05 source/GitHub binary transfer remains intentionally unsupported); public capability enabled by owner revision db97c08; A06 integration repair and verification active. Historical audit sections below describe their original baseline, not current capability.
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
| A01 | Audit gates, conservative GLB structural preflight and candidate fixture | Implemented; 36 isolated checks passed; owner baseline typecheck/tests/build passed |
| A02 | Unified prepared asset revision, actual PNG decoder and bounded model decoding/validation, framework selection | Implemented at restricted subset; 72 combined isolated checks; owner baseline full tests passed |
| A03 | Atomic repository save/read/install/uninstall/delete, backup/restore and revision conflict handling | Owner implementation present; unit tests passed at db97c08; binary restart acceptance pending |
| A04 | Scoped Session guest asset delivery, preview/runtime lifecycle and disposal, local engine model loading | Owner guest API and delivery implemented; actual asset-bearing session/browser and model-renderer acceptance pending |
| A05 | Shared IDE asset import/preview/manage, transfer policy, runnable export/import and offline verification | Owner PNG/GLB panel, backup and v3 runnable path implemented; source/GitHub transfer requires saved asset removal; full browser verification pending |
| A06 | Integration repair, privacy/security, real-device/offline tests and docs/manual | Active; capability already enabled by owner; previous browser/restart run failed; targeted repair candidate checks passed, full rerun outstanding |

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


## Current owner implementation and A06 repair checkpoint

Owner revision [db97c08](https://github.com/georgekarlr/studyverse-offline/commit/db97c084724e552374a42ac05741942b0f5ace88) adds the restricted PNG/GLB lifecycle across 35 files: shared DraftTexturePanel, category policy, atomic source/asset persistence, install/read/delete, backup restore, Live Test and saved Practice asset delivery, asset-bearing Session runnable v3 with trusted re-export, and guest-local StudyVerseAssets list/has/getMediaType/getImageUrl/getGlbBytes/getModelData. The opaque allow-scripts isolation and existing study protocol remain. Asset-bearing editable projects require Vanilla; source JSON/GitHub transfers still require removing and saving assets. No general glTF loader, embedded textures/extensions, automatic rig rendering or imported Boss Arena assets are claimed. The owner enabled the capability before all A06 gates passed; preserve their implementation and report the open acceptance risk.

Existing workflow [48150969620](https://github.com/georgekarlr/studyverse-offline/actions/runs/48150969620) on db97c08: dependency install, production typecheck, 298 + 25 tests (323 total), production build and offline PWA build passed. Development browser job reported nine failures; three restart/release variant jobs timed out at Three durable save. Exact failures: Draft texture editor disabled New Game action; Three and Babylon starter save reported unresolved bundled imports; editable and compiled P06 Practice rejected Normal-default fixtures; AI Prompt Guide expectation outdated; shared Session preview expected enabled Normal navigation; conversion expected old draft label; standalone startup expected enabled host Next. Some are fixture mismatches, not evidence of broken host runtime. Do not declare a fix from a changed assertion alone.

### Repair decisions and implementation

| Before / specific cause | After / specific solution |
|---|---|
| Shared save/run validation omitted the bundled local engine allowances; IDE diagnostics depended on starter-button visibility | One composable shared diagnostics helper for both categories; existing bundler enforces Vanilla JS, exact local modules and single engine; unknown/mixed imports remain rejected |
| Header disabled New Game while a draft asset read was pending, preventing guarded discard | Separate new-project busy flag for actual saves; existing dirty-confirmation and import epoch/ref cancellation handles unfinished reads; other asset-sensitive controls stay blocked |
| Generated Session starter instructed host navigation, which is disabled in default continuous modes | Shared generated mountContinuation uses only trusted state.answer, encounter.canAdvance and eligible, with rendered revision in next/finish; all four frameworks reuse it; no grading or host gate change |
| Legacy Normal browser fixtures assumed unmarked projects allowed Normal | Explicit legacy-only metadata/selection for old navigation/edit/deferred tests; separate default Completion/locked checking assertions and real-host continuous starter fixture for all four frameworks in both modes |
| Old Run Session button / draft-label assumptions | Use shared Run Stage and structural reset assertion; retain no-remount, history and isolation checks |

UI: retain the existing HoloSpace IDE, same asset panel, Progression and Checking controls. Generated starter adds a normal Continue or Finish & Review button after a host-accepted answer; existing authored games are not rewritten. No filenames introduced in application chrome. No new engine, dependency, CSP change, deployment config or Games repository change.

```mermaid
flowchart LR
 A[Shared IDE project tree] --> B[Shared diagnostics]
 B --> C[Existing bounded save / export]
 D[Validated project assets] --> E[Atomic persistence and local guest delivery]
 E --> F[Session renderer]
 G[Trusted public encounter snapshot] --> H[Starter continuation controls]
 H -->|Revision-bound request| G
```

Steps completed: audit actual workflow and implementation; unify validator; allow guarded discard; repair generated starter; align legacy fixtures and add continuous integration fixture; update manuals and plans. Exact candidate 002e141a62bd98cdbc7b0305b6eb4cf2fde6fa23: 26 isolated browser assertions passed against the extracted exact Vanilla starter JavaScript templates with a synthetic public host, in an opaque allow-scripts iframe. They cover both modes, no skip, reveal/review, revision binding, pause-only/timer updates, continuation, finish eligibility and cleanup. These are not full compiler/React/Canvas/Web Components or persistence checks. Added shared-validator unit cases and four-framework real-host continuous browser regression; not executed. Previous full test/build pass applies only to db97c08; do not transfer that result to this candidate.

### Open A06 exit gates

1. Run exact current full typecheck, Node tests and PWA build.
2. Run full development browser suite and all restart/release variants; investigate any remaining failures rather than relax assertions.
3. Add/execute real mixed PNG/GLB Session IDE -> save -> install -> Practice -> offline reopen -> runnable v3 -> backup/restore fixture, including rollback, quota, stale revision, guest path isolation, resource bounds and disposal.
4. Verify actual renderer consumption of decoded model geometry, skin/animation data and texture resources, and real installed account/device acceptance; Boss Arena remains separate.
5. Close C02–C04 and A03–A06 verification only on exact evidence. No manual CI rerun/deployment initiated in this repair; repository-configured triggers may run on push.

## A06 follow-up — exact prior-run evidence and remaining fixture repairs

Prior published revision 92967d018759eca27bb28e3998b995b5a1cf539c, [workflow 48154488408](https://github.com/georgekarlr/studyverse-offline/actions/runs/48154488408): dependency audit, production typecheck, 301+25 tests (326 total), production and PWA build passed. Development browser failures decreased from nine to three (AI guide assertion, icon-only Keyboard Shortcuts selector, Canvas pixel timeout). Actual source-only Three/Babylon starter save/install, asset draft editor, legacy Practice and compiled Practice, real host continuous starters in Completion/Mastery across four frameworks, source conversion, distribution, React, Web Components and standalone tests passed. All three restart/release variants still failed: closed-gate trusted Practice stage timeout; release and Adventure variant Session Live Test timeout. These are prior-revision results, not evidence of a full pass on the new candidate.

Specific causes and decisions: old restart seeds omit explicit legacy compatibility while tests require host-driven Next/edit/retry; mark those fixtures explicitly Normal-only, keeping separate real-host continuous coverage. Shared Session preview uses an accessible panel label rather than old visible title and uses shared expand/dock/device controls; update test selectors, retain real frame/opaque/geometry/focus assertions. Fix Session native fullscreen accessible name (previously Standard). Wait for all required prompt text after selected type synchronization; keep all contract assertions; use aria-label for icon-only shortcut; fix async predicate and ready-frame capture. Canvas timeout is plausibly due to offscreen opaque frame throttling, not proven; scroll real fixture into view and retain actual pixel and frame checks. Correct AI guide public encounter fields and revision-bound continuation. Existing HoloSpace UI, sandbox, study grading, Completion default, user workflow and saved source remain intact.

Added mixed Session PNG/GLB development-browser lifecycle fixture in existing P05 suite: real disposable IndexedDB-backed SQLite save/install/reopen, byte equality, v3 export/import/install, backup restore with uninstalled flags and exact asset bytes, source and compiled actual Practice, decoded geometry WebGL rendering colored from PNG pixels, guest media/path/copy checks, trusted flashcard completion/recording and identity retention. This is a synthetic library, not installed-account/device acceptance or network-off restart. Existing quota/stale/rollback coverage is retained; mixed-specific failure injection and true offline restart remain pending.

Exact candidate 65a32d38ccd2a69d7eadd4ea83a1cb6781a9ccfc: isolated Chromium Browser Rendering using extracted actual Session asset guest, Canvas adapter and mixed fixture renderer in opaque allow-scripts iframe. Actual WebGL pixel green=148 from decoded 1px PNG, WebGL no error, both scoped paths, Canvas green=255 across three RAF frames, disposed asset store empty. No host compiler/persistence/actual Practice run in this isolated check. New full browser lifecycle and repaired fixtures have NOT been executed; exact-current typecheck/test/build and restart suites outstanding. No manual CI rerun or deployment initiated; configured push triggers may run. No new dependencies or Games repository changes. User manual unchanged because no workflow change.

## A06 next increment — guide initialization and results-only restart verification

Exact main `baa7f109f0300465246042c575c8d0153ea99064`, [workflow 48219925302](https://github.com/georgekarlr/studyverse-offline/actions/runs/48219925302): dependency audit, typecheck, 301 application + 25 diagnostic tests (326 total), production/PWA build passed. Development browser suite reported one failure (React AI guide contract); mixed PNG/GLB lifecycle including IndexedDB reopen, source and v3 Practice WebGL pixels, trusted grading and backup restore passed. Offline restart and Session release candidate failed on the exact text "Correct answer." after retry; earlier offline Chrome restart, exact cached engine/WASM, Three/Babylon PNG reopen and all four deferred compiled Session runs passed in the closed-gate job. Adventure release candidate also failed on the same exact retry feedback timeout after passing the Standard rotation matrix, shared Session IDE navigation and four deferred compiled Session runs on the emulated mobile viewport.

Goals and causes: preserve existing HoloSpace workflow and privacy. The guide component previously remained mounted while closed, initializing framework from old props and synchronizing on open in an effect; the browser checked the first textarea before verifying synchronization. This is a source-supported race hypothesis, not a browser-reproduced causal proof. Synchronize guide selection before paint in a layout effect, preserving the existing concept text and profile across close/reopen, and require the complete framework-specific contract and continuous policy in the browser fixture. The restart failure is a confirmed assertion mismatch: Practice defaults to Results only (showCorrectAnswer=false); projectAnswerFeedback deliberately emits "Correct." instead of detailed "Correct answer.". Assert the unchanged default and exact trusted status inside the open controls dialog, with no Expected or Explanation paragraphs. Keep retry, frame identity, durable history, final accuracy, deferred checking and all existing checks.

Before → after: stale first guide paint → synchronized selection before paint; first textarea → complete contract predicate; detail-dependent retry assertion → exact redacted status and negative disclosure check. No new UI design, new visible control, filename display, change to grading, sandbox, persistence, saved projects or user workflow. User manual unchanged.

Architecture: shared IDE selection → pre-paint guide synchronization → framework contract; trusted controller → projectAnswerFeedback → existing host dialog → restart assertion. Implementation sequence: (1) synchronize guide selection before paint, (2) consolidate all four guide checks, (3) assert results-only configuration and exact incorrect/correct status, (4) run exact-revision typecheck/test/build and all browser/restart variants, (5) add remaining mixed failure/offline restart and device/account acceptance as applicable. Steps 1–3 implemented in candidate; 4–5 pending. No CI or release claim for candidate, no waiver or production merge.

## A06 follow-up — download-file matrix repair

[Workflow 48222708166](https://github.com/georgekarlr/studyverse-offline/actions/runs/48222708166) on verification-only revision db3ad96b5ce4975b44d0085dbdf19e79c78c3976 (identical application and fixture tree to PR #6 revision f7a6cb06705b5c2e30a4203313c006b808344820 except an isolated workflow branch trigger) passed four of five jobs: dependency audit, closed-gate restart, Session release candidate, Adventure release candidate. Production typecheck, 301+25 tests, build and all in-page development browser checks passed, including guide, continuous four-framework controls and mixed PNG/GLB Practice/backup. Disposable-browser job then failed in the separate real download/file matrix: "Open session library timed out." No actual file matrix results from this run.

Confirmed stale fixture selector: shared authoring workspace starts on the library (the passing distribution fixture directly finds its cards); the download driver still seeks the retired "Session Game Library" button. Replace it with an all-four-source-card readiness predicate requiring enabled real Download App buttons. The file matrix also uses host Next, edit and both checking modes; its seeds omitted explicit legacy Normal requirements. Mark only these synthetic seeds with LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS and assert the exact two supported standalone checking options. Retain actual download, file:// network-off, opaque guest, orientation, fullscreen, trusted grading, replacement, confirmation, disposal and replay checks. No production code, UI design, manual, runtime or policy changes. Architecture: disposable repository → existing shared library → real Download App → offline file host → existing matrix. Steps: align fixture and readiness; run full verification again; separately cover mixed asset restart/failure injection and real account/device acceptance. Candidate tests pending, A06 open.

## A06 follow-up — actual download filename contract

[Workflow 48224485543](https://github.com/georgekarlr/studyverse-offline/actions/runs/48224485543), verification-only revision bc91b60872bf309e697ba87a907893bd91e823b8, equivalent to PR head bd56c8d46bdc1b72ee28bb5a74ee25993449944b except the isolated branch trigger: dependency audit, closed-gate restart, Session/Adventure release variants, typecheck, 301+25 tests, production/PWA build and all in-page browser checks passed. Real file matrix reached the first actual Download App action, then failed ENOENT waiting for uppercase P06-vanilla.studyverse-app.html. No actual file execution evidence from this run.

Specific source-confirmed mismatch: the existing library export derives a lowercase slug with non-alphanumerics replaced by hyphens, so expected filenames for the four synthetic Session records are p06-vanilla, p06-react, p06-canvas2d and p06-web-components plus the runnable suffix. The driver previously used display names as filenames. Correct all four explicit disk expectations; require the actual library export success status before validating downloaded bytes. On failure report only disposable fixture directory entries and synthetic status/alerts. The log did not establish whether the actual browser download completed; this is a verified expectation mismatch, not proof of successful transfer. No production filename or UI change, no manual changes, no test removal. Architecture remains shared library → real export → expected file on disk → offline matrix; next exact verification run required, including full orientation/feedback/replay checks. Mixed asset-specific offline restart/failure and physical/account acceptance remain open.

## A06 increment — mixed asset transaction failure gate

[Workflow 48227105410](https://github.com/georgekarlr/studyverse-offline/actions/runs/48227105410), verification revision 880696a77d848db38bd922900f648f7fc9511eed (PR head 4790a95fe2a44da6ccd9d820361b7e9e785c90a0 with only isolated trigger difference), passed disposable browser, dependency audit, closed-gate offline restart and Session release candidate. Adventure job was still running at inspection. Browser evidence: 301+25 tests, production/PWA build, all in-page checks including mixed assets, actual four Session downloads and four Standard files with server stopped and Chrome offline, 96 orientation observations, 16 missing/rejected fullscreen trials and 16 native-disabled launches, trusted grading/replay.

Next goal: test failure of actual mixed PNG/GLB coordinated persistence, rather than infer it from Standard quota checks. Before: mixed lifecycle saved/reopened valid data but only Standard PNG had real quota failure. After: shared synthetic quota-control and PNG helpers, actual mixed save under Chrome quota override, exact durable SQLite and both media bytes preserved, independent reopen, same-request successful retry after reset, stale revision rejection, restore original fixture and run existing Practice rendering/backup checks. CI requires the new success marker. Architecture: disposable repository → coordinated SQLite/IndexedDB mixed transaction → quota rejection → exact reopen → retry → stale token rejection → existing install/Practice/backup. No production UI/logic, dependencies or manual changes. Steps: add test, run exact candidate CI, then cover mixed-asset network-off restart and physical/device/account acceptance. New mixed failure gate not yet executed; standalone matrix evidence applies to the earlier revision only. A06 remains open.

## A06 increment — built PWA mixed-asset network-off restart

[Workflow 48228362431](https://github.com/georgekarlr/studyverse-offline/actions/runs/48228362431) on d54e4338e1691aad80703bdbf53772616d8b114c (PR 9fc5d76c739097edb814c032e84b14c557ff9108 plus isolated trigger) passed disposable browser, dependency audit, offline restart and Session candidate. Adventure was still running at inspection. Exact evidence: 301+25 tests, full browser suite, real mixed quota failure preserved exact source/bytes, reopened and retried and rejected stale revision, mixed rendering/backup, eight offline files and existing orientation/fullscreen matrices passed.

Goal: prove actual mixed source and compiled v3 Practice after full Chrome restart under stopped HTTP server, and exact durable bytes/attempts across another restart. Before: valid mixed assets reopened only within development page; built PWA restart covered other projects. After: reuse same bounded synthetic asset and real WebGL renderer in a separate account-scoped disposable IndexedDB database reachable only via the existing synthetic loopback AuthProvider/AccessGate fixture hash. Seed source/install/export/import/install online; require opaque guest, decoded green pixel, trusted completion and finish confirmation on both formats offline; compare exact asset/source/artifact and history digests across two Chrome restarts; reject signed-out fixture access. Keep main account history, release/Adventure and matched performance matrices unchanged (additional workload in closed-gate job only). Architecture: loopback authenticated fixture → isolated IndexedDB SQLite → mixed source + v3 compiled → full offline browser restart → production Practice host → second restart/digest check. No production route, access bypass, manual change, UI redesign or dependency change. Steps: share fixture data, implement independent restart workload, enforce checks, execute exact CI. New checks not yet run. Physical device/live account, public mixed setup/IDE restart and broader renderer/asset acceptance remain open; no merge or release claim.
