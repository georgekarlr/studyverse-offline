# Current implementation plan — A06: Session asset and continuous IDE integration repair

Status: Second A06 repair increment implemented; previous revision passed 326 tests and 4-framework continuous host tests, with three browser failures; new isolated mixed rendering passed; full acceptance remains open.
Baseline owner revision: db97c084724e552374a42ac05741942b0f5ace88
Prior C01 plan and history: [pinned plan](https://github.com/georgekarlr/studyverse-offline/blob/db97c084724e552374a42ac05741942b0f5ace88/CURRENT_IMPLEMENTATION_PLAN.md).
Parent: [full roadmap](FULL_IMPLEMENTATION_PLAN.md) · [asset roadmap](SESSION_ASSET_IMPLEMENTATION_PLAN.md).
Scope: Studyverse Offline only; preserve owner PNG/GLB capability and C01 Completion-first policy. No Boss Arena changes.

## Goals and decisions
Resolve actual shared validation and continuous starter defects, align old explicit Normal fixtures with the current contract, retain existing shared HoloSpace design and asset workflow. Preserve source, saved assets, authoritative study grading, opaque sandbox, revision gates, exact engine selection and offline limits. Do not add a new engine or bypass validation. Public capability is already enabled by the owner; do not call it release-verified.

## Causes, logic and UI
Before: engine diagnostics and save/export differed; New Game was disabled during an unfinished draft read; generated continuous starters lacked guest continuation; browser fixtures assumed unrestricted host Next. After: shared local-engine diagnostics, guarded discard while pending (actual saves stay locked), shared starter continuation bound to accepted answer and eligible/canAdvance, legacy-only fixture metadata and separate continuous tests. No saved authored source is silently regenerated. General UI and specific actions remain within existing header, wizard, Live Test and starter answer controls. See detailed before/after table and architecture in the asset roadmap A06 checkpoint.

```mermaid
flowchart LR
 A[IDE source] --> B[Shared local-engine diagnostics]
 B --> C[Save / export]
 D[Current public encounter] --> E[Starter Continue / Finish]
 E -->|Current revision| F[Trusted session controller]
 G[Pending draft asset read] --> H[Guarded discard and epoch invalidation]
```

## Steps and exit criteria
- [x] Inspect exact owner commit and failed workflow; distinguish source bugs from legacy fixtures.
- [x] Implement common diagnostics, guarded new-project transition and continuous starter controls; update legacy fixtures and manuals.
- [x] Add real-host continuous fixture across frameworks and modes; run isolated exact Vanilla templates (26 assertions passed).
- [ ] Run full exact-current typecheck/test/build and browser suite.
- [ ] Verify offline restart and release variants; repair remaining failures.
- [ ] Verify actual asset-bearing Session save/install/Practice/runnable/backup/offline restart with validated model and PNG, quota/rollback and disposal.
- [ ] Real installed account, devices, model rendering and privacy/resource acceptance; update ledgers only with exact evidence.

Existing workflow 48150969620 passed 323 unit tests and build at the previous owner revision, not this repair. It failed nine browser checks and Three durable-save restart. Candidate 002e141a62bd98cdbc7b0305b6eb4cf2fde6fa23 isolated tests use synthetic host; all new TypeScript and four-framework full integration tests remain unexecuted. No manual CI rerun/deployment.

## A06 follow-up — exact prior-run evidence and remaining fixture repairs

Prior published revision 92967d018759eca27bb28e3998b995b5a1cf539c, [workflow 48154488408](https://github.com/georgekarlr/studyverse-offline/actions/runs/48154488408): dependency audit, production typecheck, 301+25 tests (326 total), production and PWA build passed. Development browser failures decreased from nine to three (AI guide assertion, icon-only Keyboard Shortcuts selector, Canvas pixel timeout). Actual source-only Three/Babylon starter save/install, asset draft editor, legacy Practice and compiled Practice, real host continuous starters in Completion/Mastery across four frameworks, source conversion, distribution, React, Web Components and standalone tests passed. All three restart/release variants still failed: closed-gate trusted Practice stage timeout; release and Adventure variant Session Live Test timeout. These are prior-revision results, not evidence of a full pass on the new candidate.

Specific causes and decisions: old restart seeds omit explicit legacy compatibility while tests require host-driven Next/edit/retry; mark those fixtures explicitly Normal-only, keeping separate real-host continuous coverage. Shared Session preview uses an accessible panel label rather than old visible title and uses shared expand/dock/device controls; update test selectors, retain real frame/opaque/geometry/focus assertions. Fix Session native fullscreen accessible name (previously Standard). Wait for all required prompt text after selected type synchronization; keep all contract assertions; use aria-label for icon-only shortcut; fix async predicate and ready-frame capture. Canvas timeout is plausibly due to offscreen opaque frame throttling, not proven; scroll real fixture into view and retain actual pixel and frame checks. Correct AI guide public encounter fields and revision-bound continuation. Existing HoloSpace UI, sandbox, study grading, Completion default, user workflow and saved source remain intact.

Added mixed Session PNG/GLB development-browser lifecycle fixture in existing P05 suite: real disposable IndexedDB-backed SQLite save/install/reopen, byte equality, v3 export/import/install, backup restore with uninstalled flags and exact asset bytes, source and compiled actual Practice, decoded geometry WebGL rendering colored from PNG pixels, guest media/path/copy checks, trusted flashcard completion/recording and identity retention. This is a synthetic library, not installed-account/device acceptance or network-off restart. Existing quota/stale/rollback coverage is retained; mixed-specific failure injection and true offline restart remain pending.

Exact candidate 65a32d38ccd2a69d7eadd4ea83a1cb6781a9ccfc: isolated Chromium Browser Rendering using extracted actual Session asset guest, Canvas adapter and mixed fixture renderer in opaque allow-scripts iframe. Actual WebGL pixel green=148 from decoded 1px PNG, WebGL no error, both scoped paths, Canvas green=255 across three RAF frames, disposed asset store empty. No host compiler/persistence/actual Practice run in this isolated check. New full browser lifecycle and repaired fixtures have NOT been executed; exact-current typecheck/test/build and restart suites outstanding. No manual CI rerun or deployment initiated; configured push triggers may run. No new dependencies or Games repository changes. User manual unchanged because no workflow change.
