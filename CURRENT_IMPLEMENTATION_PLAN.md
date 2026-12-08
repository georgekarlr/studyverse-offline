# Current implementation plan — A06: Session asset and continuous IDE integration repair

Status: Targeted source repair implemented; isolated starter fixture passed; full integration verification open.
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
