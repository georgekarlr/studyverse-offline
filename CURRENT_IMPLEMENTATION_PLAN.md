# P08 — Independent Games

**Active increment: P08.5 CI compatibility and final acceptance.** P07A accepted with its own explicit deferral. Owner implementation at 4b13d0b completes Independent runtime, authoring, standalone, optional saves, public navigation and both manuals. Independent ready=true. Owner progress records skipping new desktop/mobile Independent browser flow verification; this does not waive pre-existing automated regression jobs, exact CI, canonical deployment or unrelated P08 acceptance. P09 remains planned pending P08 acceptance.

## 1. Goals and decisions

- Preserve study-free play, host-controlled optional bounded saves, shared immersive presentation, offline PWA and HoloSpace workspace. No Study Set, question, grading or official learning-record capability.
- Preserve the owner's implementation and activation. No production runtime, UI, dependency, database, or manual change in this compatibility increment.
- Maintain pre-existing CI rollback and public Session/Adventure regressions. Do not introduce new Independent interactive browser flows against the recorded skip. Do not mark skipped checks passed.
- Keep pinned pre-P07A baseline and matched measurements, explicit expected readiness for each variant, and full existing workload/geometry/durability assertions.

## 2. Specific cause and solution

Exact 4b13d0b run 47973632388: disposable-browser passed 240 application + 25 targeted tests, typecheck and production PWA build; dependency audit passed; closed-gate, Session-only and Adventure candidate jobs failed at the old source registry assertion (Unexpected committed release readiness registry). P06/P07 fixture and public-nav checks also encoded Independent=false. These are pre-P08 assumptions, not evidence that the new Independent runtime failed.

| Before | After |
|---|---|
| Committed Independent=false required | Committed Independent=true required for this release |
| Rollback variants assume future categories closed | Explicitly close Independent and Adventure, and Session for fully closed variant |
| Fixture unconditionally rejects Independent | Snapshot actual readiness; driver asserts expected explicit variant |
| Public library asserts Independent label absent | Assert navigation presence exactly matches variant; preserve module isolation |
| Baseline has no Independent snapshot field | Instrument only disposable pinned baseline to report actual existing readiness, retaining its gated assertion |

## 3. Architecture and logic

```mermaid
flowchart TD
 A[Committed registry: Session Adventure Independent enabled] --> B[Production candidate unchanged]
 A --> C[Disposable Session-only / closed-gate builds]
 C --> D[Restore original source before browser]
 B --> E[Existing CI driver: expected readiness explicit]
 D --> E
 F[Pinned baseline fixture instrumentation] --> E
 E --> G[Existing regression and matched performance assertions]
```

General/specific UI: no design change. Preserve existing HoloSpace Independent library and authoring from 4b13d0b, including display names, optional saves and immersive controls. Existing Session/Adventure checks verify readiness and prevent unrelated module leakage; no new Independent play interaction. General/specific logic: temporary rollback builds keep later categories disabled, restore original source in finally; committed candidate passes explicit Independent-enabled flag. Driver checks all three actual snapshot booleans and public navigation; baseline retains false and its original fail-closed assertion. Pinned baseline instrumentation uses guarded unique anchors, no app/runtime modifications. Existing report workload comparisons and package manifest equality except test command unchanged.

## 4. Step-by-step implementation

1. Confirm exact main and three CI failure logs.
2. Update rollback script, snapshot, driver and candidate performance invocation.
3. Extend baseline fixture instrumentation and existing targeted test to cover new snapshot field.
4. Update active plan/progress to reflect owner implementation and outstanding verification.
5. Guard direct main update. Verify all five jobs and canonical production deployment; expected 265 total (240 application + 25 targeted). Inspect remaining failures, if any.
6. Record remaining P08 browser-flow skip and actual physical/live-account/accessibility status separately; no P08 deferral inferred from P07A. Do not claim P08 closure until requirements resolved or explicitly accepted. Then plan P09.

## 5. Acceptance status

P08 implemented and enabled at 4b13d0b; reported local 240/240 tests confirmed by exact CI disposable job, plus 25 targeted tests. Final compatibility revision CI/deployment pending. Independent interactive browser flows intentionally not tested per recorded owner request. No new functionality or manual change in this increment.

### P08.5 — Nested Adventure fixture compatibility (2026-12-08)

Exact ffab615 [run 47974363604](https://github.com/georgekarlr/studyverse-offline/actions/runs/47974363604): four of five jobs passed (dependency audit, Session-only, closed-gate offline restart, disposable-browser). Adventure job 147167996686 passed production build, prepared Standard 3D and eight Session projects, then timed out waiting for Adventure snapshot. Synthetic UI alert identifies the remaining stale nested fixture assertion `Independent Games must remain gated.` Cause: P07 restart fixture duplicated the old global readiness requirement even after parent P06 snapshot/driver became variant-aware. Before → after: unconditional Independent=false inside Adventure snapshot → single explicit three-category readiness validation in parent snapshot/driver, retaining Adventure catalog, save and receipt assertions in nested fixture. Existing public navigation checks remain strict. No baseline edits, application/UI, dependency, schema, manual or runtime changes; no new Independent interactive browser tests. Steps: remove redundant stale assertion, guard direct main update, verify all five exact CI jobs and canonical deployment. P08 acceptance remains open. No P08 physical/live-account/actual accessibility deferral inferred.
