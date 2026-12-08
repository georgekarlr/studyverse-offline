# Full implementation plan — Session Games IDE parity and Boss Arena compatibility

Status: Active · 2026-12-08
Baseline: feature branch feat/boss-arena-3d-starter at 451778ea18a81cc55d0c998e9306de4c85d61f37 (PR #5). The prior exact revision passed Cloudflare typecheck, full npm tests, production/PWA build and preview deployment; isolated browser gameplay passed, but signed-in persistence, offline restart and physical-device acceptance were not established. New owner-reported issues reopen only this enhancement, not the completed earlier roadmap.

## Planning lifecycle (required)
- FULL_IMPLEMENTATION_PLAN.md is the durable overall roadmap, phase decisions, dependencies and cumulative progress ledger.
- CURRENT_IMPLEMENTATION_PLAN.md contains exactly one active phase, with goals, design, concrete logic, implementation steps, tests and completion gates.
- IMPLEMENTATION_PROGRESS.md contains only that phase's actual work, evidence, blockers and outstanding checklist. Never mark unexecuted checks passed.
- On phase closure: verify its exit criteria (or explicitly record an owner-authorized deferral), record commit/evidence/outcome in this full plan, and in one guarded commit replace both current and progress documents with the next phase. Preserve prior detailed progress through commit references or dated archives. Do not append all phases into the active progress file. At final closure, replace current/progress with a concise closure record and keep this overall ledger.
- Historical progress preserved verbatim in [archive](IMPLEMENTATION_PROGRESS_ARCHIVE_2026-12-08.md). Legacy IMPLEMENTATION_PLAN.md remains empty; these three are authoritative.

## Goals and decisions
1. Make a compatible Boss Arena launch work without manual discovery of hidden prerequisites. Keep user choice of Completion or Mastery; default newly selected compatible Boss Arena to Completion and Check after answering. Do not change ordinary session defaults or grading authority.
2. Make Session Games authoring visually and operationally consistent with the existing Standard Study Games IDE. Reuse HoloSpace design/components; no new design language, no duplicate standard runtime, no converting multi-item sessions into single-item modules.
3. Generic new projects start empty after choosing framework and study item support; no generated files, folders, tabs or preview. Explicit starter actions (Boss Arena or a separately named session starter) still populate their source intentionally. Existing saved projects remain intact.
4. Unify workbench presentation, file lifecycle and preview controls through composable common primitives with separate category adapters. Keep all supported session item types and supported session frameworks; no implied support for Standard-only frameworks or binary asset pipelines.
5. Deliver working category-aware Import/Pull/Push GitHub, editable source export/import, and offline sample Download App with correct session compatibility metadata. Reuse the existing authorized broker and validation boundaries. No filename as game title; filenames appear only where needed in the developer explorer, tabs, diagnostics and download filenames.

## Confirmed causes and before / after

| Area | Before / specific cause | After / specific solution |
|---|---|---|
| Boss Arena preview | SessionLiveTest initializes review_at_end + standard; guest canUse() requires after_answering and encounter state | Resolve declared requirements before runtime starts; atomic compatible defaults, explicit supported mode controls, no invalid intermediate mount |
| Installed gameplay | PracticeSetupModal resets encounterMode to standard on module selection; sessionGameEligibility checks queue/layout but not game-specific requirements | Shared typed compatibility resolver in setup, eligibility and launch; display valid options and actionable preflight, not a dead-end guest warning |
| Offline standalone | SessionRunnableBuilder offers generic checking options; v1 manifest has no requirements field and parser uses exact keys | Versioned compatible metadata, validated legacy import path and compatible standalone defaults |
| IDE actions | SessionAuthoringWorkspace invokes GameWorkspaceHeader without GitHub callbacks, canPushFiles=false; editor has simplified local toolbar/grid | Same Standard header/actions/stepper/toolbar/layout and keyboard interactions using category adapter; real actions, not placeholders |
| Empty project | newDraft and framework selection call buildStarterProject; apply opens every file tab; sessionProjectFiles rejects any tree without valid entry and auto-opens entry | Empty draft allowed in editor only, zero files/folders/tabs/active/entry; explicit starter and validated import; choose entry on first eligible file; save/run/export/install remain strict |
| Preview | SessionLiveTest owns separate window layout, defaults, run effect and fixed 360px docked height | Shared Standard presentation shell, device presets, focus/dock, second window/fullscreen, source revision/run behavior; persistent Session adapter retains one iframe across items and presentation changes |

## Architecture

```mermaid
flowchart TD
  A[Shared Game IDE shell: Standard visual reference] --> B[Category authoring adapter]
  B --> C[Standard single-item policy]
  B --> D[Session multi-item policy]
  A --> E[Shared explorer, editor, toolbar, details and preview shell]
  D --> F[Empty draft or explicit starter / import]
  D --> G[Validated session requirements and source metadata]
  G --> H[Common compatibility resolver]
  H --> I[Live Test sample host]
  H --> J[Configure Study Session and installed launch]
  H --> K[Standalone sample host]
  I --> L[Persistent opaque Session sandbox]
  J --> L
  K --> L
  L <--> M[Trusted session controller: grading, scheduling, revisions]
  M --> N[Existing account-local completion recorder]
  E --> O[Category-aware GitHub and source/runnable transfer]
```

## Overall phases and progress
Progress = completed phase exit gates / total; planning is not implementation. 0/5 complete.

| Phase | Scope and ordered steps | Status |
|---|---|---|
| S01 — Configuration compatibility | Define validated requirements → persist/restore/export and legacy resolution → shared resolver → setup/launch, Live Test and standalone integration → tests/manual | Active · plan prepared |
| S02 — Empty project and file lifecycle | Empty editor state → guarded first/last-entry transitions → framework/type selection without source generation → explicit starter/import → empty UI and tests | Pending |
| S03 — Shared IDE and preview renderer | Extract common Standard workbench/presentation components without regression → connect Session adapter → shared toolbar, details, editor modes and preview snapshot semantics → real browser matrix | Pending |
| S04 — GitHub and transfer parity | Reuse authorization/import/pull/push dialogs → category-aware source validation and staged transfers → editable source import/export → IDE Download App and install/retain/delete safety → tests | Pending |
| S05 — Release acceptance | Full exact-revision checks, real installed flows, offline restart, accessibility/device matrix, documentation and release handoff | Pending |

### S01 — Configuration compatibility
See [current phase](CURRENT_IMPLEMENTATION_PLAN.md). Do not change ordinary Standard/per-item/Adventure/Independent behavior. Requirements are declarative configuration constraints, not authority to grade, award completion or access private content. Handle source and runnable formats, backup/restore, dirty/CAS signatures, legacy unmarked projects and sample-only exports. No recognition by mutable name, filename or untrusted guest requests. Validate persisted metadata or select explicit requirements for unknown legacy games. Boss Arena remains a study_session game. 

### S02 — Empty project and file lifecycle
Use Standard's observed empty-tree behavior as reference. Separate editable draft validity from runnable/savable validity. A new Session draft may be empty; no phantom default entry, starter, tab, console or stale iframe. Framework and study type selection change metadata without populating files; do not silently replace custom code. Allow folders with no files and deletion of the last entry/folder to an empty draft; when other eligible scripts remain, choose deterministically or require explicit selection, matching Standard where safe. Reject unsupported paths, traversal, duplicates and malformed imports atomically. Reopen actual saved tree; define explicit-folder lifetime matching Standard (do not imply durable empty directories if storage lacks them). Reset/replace actions guarded; preserve prior saved revision and installation until explicit save. Test create/rename/duplicate/delete/drop/entry, no-files errors, dirty guards, cancellation and stale async reads. 

### S03 — Shared IDE and preview renderer
Reference layout: header actions Import from GitHub / Pull from GitHub / Push to GitHub / AI Prompt Guide / New Game Module / Configure Study Session; Installed Modules (installed/total) and Game Module IDE; 1.Web Framework / 2.Study Item Support / 3.Code & Live Test; framework and supported types summary, Module Name, Change / Change Type, Run Stage / Save Module; Explorer / Focus / Dock, Quick Open / Details, Export Source / Download App / Second Window / Full Screen. Reuse Standard spacing, colors, Holo cards, responsive split panes and accessibility. Adapt Study Type label to multiple supported types, session sample controls to session semantics. Extract toolbar, workbench layout, details and preview presentation rather than cloning large view. Common presentation includes viewport presets, custom dimensions, orientation, resize, auto/manual run, stale snapshot status, focus restoration, console/Problems, minimize/restore, dock/fullscreen. No iframe reparenting/restart on display changes, timer ticks, feedback, item change; restart only explicit Run or validated autorun source/config changes. Empty/invalid sources show clear placeholder and dispose previous preview. Keep category runtimes separate: Standard LiveTestPlayer/GeneralModulePlayer, Session mountSessionSandbox; render through category-specific adapter, not Standard single-item renderer. Preserve host pause/confirm, session sample isolation and cleanup; no account writes from preview.

### S04 — GitHub and transfer parity
Wire existing GitHub folder import/pull/push controls with real category-aware adapter, explicit remote target and reviewed snapshot, current permission/ticket checks and no automatic sync. Import new draft vs pull into current draft; never overwrite saved project or switch category without guard. Validate session frameworks/extensions, entry export and all supported types; ask user to declare types/requirements if not safely inferable (never Standard single-type guess). No secret keys, study queue or personal data in transfers; unsupported/binary files clearly reported, no new asset capability. Export editable category-tagged source project JSON with metadata, reimport round trip, and Download App from current validated draft with explicit unsaved-source distinction and synthetic samples only. Existing compiled imports and library install/uninstall/Delete Code & Keep App use version-aware manifest and CAS. Test public/private paths with disposable fixtures or explicit authorized account; do not create real remote pushes without user's reviewed target. 

### S05 — Release acceptance
Run repository policy: npm install --include=dev --no-package-lock; npm run typecheck; npm run test; npm run build. Verify exact branch revision in manual Cloudflare preview without restoring retired CI, changing production config or merging prematurely. Exercise real Standard and Session flows in browser: empty new project, explicit Boss starter, source imports, Run, save/install/reopen, both progression modes, all seven types, wrong-answer repeats, timer/pause, feedback visibility, exit/finish, one recorded latest response per item; offline after verified PWA readiness and reload, standalone sample, responsive desktop/portrait/landscape, keyboard/focus and GPU capability. Use disposable account/fixtures or owner acceptance; no real production study record mutations without authorization. Verify other categories unchanged. Update USER_MANUAL.md and ManualView.tsx only for changed workflows. Record exact evidence and limitations; obtain explicit release decision for any unresolved gates.

## Global invariants
No weakening opaque iframe/CSP, no allow-forms addition, no answer keys/future items in guest, no guest-controlled grades or eligibility. Preserve trusted revision/message checks, timers, pause/confirmation, existing account-local records, project CAS and category validation. No new dependency, schema or manifest revision unless the active phase demonstrates need; requirements metadata may require a compatible migration and versioned manifest, explicitly document and test it. Existing backups, saved modules and compiled apps must remain readable. No new GitHub CI or production deployment changes. No phase is complete just because a plan is written.
