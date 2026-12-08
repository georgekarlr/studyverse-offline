# Full implementation plan — Studyverse Offline shared IDE and session compatibility

Status: Implemented (S01–S05 code, tests, manuals, and production/PWA build complete) · 2026-12-08
Baseline: feature branch feat/boss-arena-3d-starter at 451778ea18a81cc55d0c998e9306de4c85d61f37 (PR #5). This plan covers the shared empty-by-default IDE consolidation and declarative session compatibility architecture across S01–S05. Live interactive desktop/mobile browser verification and manual Cloudflare preview deployment were omitted per explicit user instruction.

## Repository scope

These documents govern only [studyverse-offline](https://github.com/georgekarlr/studyverse-offline): the application IDE, file/draft engine, sandbox and preview integration, study configuration, persistence, transfers, and release verification. [studyverse-games](https://github.com/georgekarlr/studyverse-games) is a separate repository with its own game-development roadmap and progress. No game content, gameplay design, level, asset, boss, or upstream game-development implementation tasks belong here. Boss Arena is referenced solely as an existing compatibility fixture for the Offline host; any upstream game changes belong in the separate games repository.

## Planning lifecycle (required)
- FULL_IMPLEMENTATION_PLAN.md is the durable overall roadmap, phase decisions, dependencies and cumulative progress ledger.
- CURRENT_IMPLEMENTATION_PLAN.md contains exactly one active phase, with goals, design, concrete logic, implementation steps, tests and completion gates.
- IMPLEMENTATION_PROGRESS.md contains only that phase's actual work, evidence, blockers and outstanding checklist. Never mark unexecuted checks passed.
- On phase closure: verify its exit criteria (or explicitly record an owner-authorized deferral), record commit/evidence/outcome in this full plan, and in one guarded commit replace both current and progress documents with the next phase. Preserve prior detailed progress through commit references or dated archives. Do not append all phases into the active progress file. At final closure, replace current/progress with a concise closure record and keep this overall ledger.
- Historical progress preserved verbatim in [archive](IMPLEMENTATION_PROGRESS_ARCHIVE_2026-12-08.md). Legacy IMPLEMENTATION_PLAN.md remains empty; these three are authoritative.

## Goals and decisions
1. Make the Offline host resolve declared session requirements before mounting a game. Keep user choice of Completion or Mastery; default continuous-only modules to their declared mode and Check after answering. Do not change ordinary session defaults or grading authority.
2. Use the existing Standard Study Games IDE as the single shared implementation for both Standard Study Games and Session Games. This is code and behavior consolidation, not visual imitation or duplicated workspaces. Keep the category title/breadcrumb and library filtering category-specific; expose only genuinely required capability controls. Reuse existing HoloSpace design; do not convert multi-item sessions into single-item modules.
3. Generic new projects in BOTH categories start empty after choosing framework and study item support; no generated files, folders, tabs or preview. Explicit starter actions (Boss Arena or a separately named session starter) still populate their source intentionally. Existing saved projects remain intact.
4. Unify the actual workbench controller, file operations, draft lifecycle, GitHub operations, compiler orchestration, preview renderer/presentation, and shared run/save/export/install state machines in one code path. Category adapters are narrow runtime/contract/persistence policies only, not separate IDEs. Keep all supported session item types and supported session frameworks; no implied support for Standard-only frameworks or binary asset pipelines.
5. Deliver working category-aware Import/Pull/Push GitHub, editable source export/import, and offline sample Download App with correct session compatibility metadata. Reuse the existing authorized broker and validation boundaries. No filename as game title; filenames appear only where needed in the developer explorer, tabs, diagnostics and download filenames.

## Owner clarification — one IDE, not two similar IDEs

The owner explicitly wants the Standard Study Games IDE design **and its logic**, including file management and rendering, shared by Session Games. `GameModulesIdeView` currently dispatches to `StandardGameModulesIdeView` versus `SessionGameModulesIdeView`/`SessionAuthoringWorkspace`, so sharing only header/explorer components does not achieve that. Adopt the Standard implementation as the source of truth, generalize it in place or extract a common workbench from it, and route both categories into that same workbench. A category-specific wrapper may supply title, policy and route context, but must contain no independent workbench state, toolbar, file manager, render lifecycle or preview window. Do not keep the old Session workspace as an alternate production path after cutover; remove obsolete duplicate logic only after auditing fixture/standalone callers and migrating them. Standard's code also builds starters in buildNewWizardBaseline and framework/type/proceed handlers; the common empty-start behavior is therefore an intentional shared workflow change, not a claim that Standard already always starts empty. Keep explicit Generate Starter/Reset Starter actions; protect saved projects.

### Shared vs category-specific boundaries

| One shared implementation (Standard source of truth) | Necessary policy differences only |
|---|---|
| Route/workbench layout, header, stepper, module title/details, explorer/editor/console, keyboard shortcuts, responsive behavior | Category display title/breadcrumb, module filter and permitted category actions |
| Draft baseline/dirty state, folder/file tree reducer, tabs, active/entry state, first/last file, imports, paths, diagnostics, run snapshot and async cancellation | Permitted framework/extension/entry and supported-item cardinality policies |
| Save/installation transaction orchestration, stale-token handling, guarded transitions, source export and GitHub review workflows | Existing validated category repository APIs, source/runnable manifest schema, category-specific capability checks |
| Same preview renderer infrastructure: stage, host element, size/device, dock/window/fullscreen, run/stop/restart, autorun/manual, console, error/empty state and disposal | Standard per-item player vs Session persistent controller and guest protocol; sample item vs sample queue |

A shared IDE does not require changing the underlying game runtime contract. Keep Standard's existing grading and Session's continuous controller separate behind the same renderer adapter interface. Do not make Standard-only binary/asset or framework controls appear functional in Session until their compatibility is separately established; use the same capability-based control behavior, not a second UI. Visible title and category-specific study/runtime controls are the only intended distinctions; all common IDE interactions use identical implementation and presentation.

## Confirmed causes and before / after

| Area | Before / specific cause | After / specific solution |
|---|---|---|
| Continuous-only session preview | SessionLiveTest initializes review_at_end + standard; guest canUse() requires after_answering and encounter state | Resolve declared requirements before runtime starts; atomic compatible defaults, explicit supported mode controls, no invalid intermediate mount |
| Installed gameplay | PracticeSetupModal resets encounterMode to standard on module selection; sessionGameEligibility checks queue/layout but not game-specific requirements | Shared typed compatibility resolver in setup, eligibility and launch; display valid options and actionable preflight, not a dead-end guest warning |
| Offline standalone | SessionRunnableBuilder offers generic checking options; v1 manifest has no requirements field and parser uses exact keys | Versioned compatible metadata, validated legacy import path and compatible standalone defaults |
| IDE actions | SessionAuthoringWorkspace invokes GameWorkspaceHeader without GitHub callbacks, canPushFiles=false; editor has simplified local toolbar/grid | Same Standard header/actions/stepper/toolbar/layout and keyboard interactions using category adapter; real actions, not placeholders |
| Empty project | Both Standard wizard and Session newDraft/framework handlers generate starters; Session file reducer rejects missing entry and opens all tabs | One shared empty draft and tree reducer for both; zero files/folders/tabs/active/entry; explicit starter and validated import; choose entry on first eligible file; save/run/export/install remain strict |
| Preview | SessionLiveTest owns separate window layout, defaults, run effect and fixed 360px docked height | Shared Standard presentation shell, device presets, focus/dock, second window/fullscreen, source revision/run behavior; persistent Session adapter retains one iframe across items and presentation changes |

## Architecture

```mermaid
flowchart TD
  A[One Standard-derived Game IDE: UI and workbench controller] --> B[Narrow category policy and runtime adapter]
  B --> C[Standard single-item policy]
  B --> D[Session multi-item policy]
  A --> E[Shared draft, file reducer, editor, toolbar, preview renderer and lifecycle]
  A --> F[Shared empty draft or explicit starter / import]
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
Progress = 5/5 phases implemented (`typecheck`, full `npm test` 286/286, and PWA production `npm run build` verified). Live interactive desktop/mobile browser checks and Cloudflare preview deployment explicitly omitted per user instruction.

| Phase | Scope and ordered steps | Status |
|---|---|---|
| S01 — Configuration compatibility | Define validated requirements → persist/restore/export and legacy resolution → shared resolver → setup/launch, Live Test and standalone integration → tests/manual | Done · `sessionCompatibility.ts` + tests, SQL migration 014, v1/v2 runnable & Practice integration |
| S02 — Shared file and draft engine | Extract Standard file/draft logic → common empty editor state and guarded first/last-entry transitions → use one reducer/controller in both categories → explicit starter/import → parity tests | Done · `sharedIdeProject.ts` + `.test.ts`, `sessionProjectFiles.ts` delegated cleanly |
| S03 — Single Standard-derived IDE and renderer | Generalize Standard workbench/controller and presentation → narrow category adapters → route Standard and Session through one component → migrate obsolete Session UI callers → shared renderer lifecycle and parity tests | Done · unified `GameModulesIdeView.tsx`, `LiveTestWindow.tsx`, `SessionLiveTestStage.tsx`, thin delegates `SessionAuthoringWorkspace.tsx`/`SessionLiveTest.tsx`, `sharedIdeParity.test.ts` |
| S04 — Shared operations and transfer engine | Generalize Standard authorization/import/pull/push and save/install/export controllers → category validation adapters → source/runnable round trips and CAS → tests | Done · `sharedIdeTransfers.ts` + `.test.ts`, `githubRepoParser.ts`, GitHub Import/Pull/Push & Session missing-manifest confirmation, CAS Library, sample-only `Download App` |
| S05 — Release acceptance & documentation | Update manuals (`USER_MANUAL.md`, `ManualView.tsx`), test registry, P06 fixtures (`p06AuthoringFixture.ts`), progress logs, and run full `typecheck`, `npm test`, and `npm run build` | Done (code/test/build/manuals verified; interactive browser/Cloudflare checks omitted per user request) |

### S01 — Configuration compatibility
See [current phase](CURRENT_IMPLEMENTATION_PLAN.md). Do not change ordinary Standard/per-item/Adventure/Independent behavior. Requirements are declarative configuration constraints, not authority to grade, award completion or access private content. Handle source and runnable formats, backup/restore, dirty/CAS signatures, legacy unmarked projects and sample-only exports. No recognition by mutable name, filename or untrusted guest requests. Validate persisted metadata or select explicit requirements for unknown legacy games. Continuous-only requirements are host metadata; the existing Boss Arena module is a regression fixture, not a game-development milestone. 

### S02 — Shared file and draft engine
Extract Standard's file tree operations, folder lifecycle and editor transitions into a single composable reducer/controller with injected category validation. Replace Session's independent mutateSessionFileTree implementation with delegation to that common engine; migrate Standard itself to the same engine, not a new Session-only copy. Use Standard's existing delete-to-empty behavior as reference. Separate editable draft validity from runnable/savable validity. A new Standard or Session draft is empty by default; no phantom default entry, starter, tab, console or stale iframe. Framework and study type selection change metadata without populating files; do not silently replace custom code. Allow folders with no files and deletion of the last entry/folder to an empty draft; when other eligible scripts remain, choose deterministically or require explicit selection, matching Standard where safe. Reject unsupported paths, traversal, duplicates and malformed imports atomically. Reopen actual saved tree; define explicit-folder lifetime matching Standard (do not imply durable empty directories if storage lacks them). Reset/replace actions guarded; preserve prior saved revision and installation until explicit save. Test create/rename/duplicate/delete/drop/entry, no-files errors, dirty guards, cancellation and stale async reads. 

### S03 — Single Standard-derived IDE and preview renderer
Implementation order: (1) inventory Standard view state, handlers, layout and preview lifecycle and characterize existing behavior with tests; (2) extract/reuse the single common workbench controller and components with category policy hooks; (3) add Standard and Session runtime adapters; (4) change both routes to mount the same workbench implementation, with category-keyed state and existing dirty/navigation guard; (5) remove duplicate Session workbench/preview presentation and migrate direct callers, retaining only session runtime-specific adapter code; (6) verify same components/handlers/DOM layout and file/preview transitions in both categories. No duplicated JSX trees, file reducers, run controllers or GitHub/export state machines. A thin compatibility wrapper is acceptable only when it delegates completely to the shared workbench.

Reference layout: header actions Import from GitHub / Pull from GitHub / Push to GitHub / AI Prompt Guide / New Game Module / Configure Study Session; Installed Modules (installed/total) and Game Module IDE; 1.Web Framework / 2.Study Item Support / 3.Code & Live Test; framework and supported types summary, Module Name, Change / Change Type, Run Stage / Save Module; Explorer / Focus / Dock, Quick Open / Details, Export Source / Download App / Second Window / Full Screen. Reuse Standard spacing, colors, Holo cards, responsive split panes and accessibility. Adapt Study Type label to multiple supported types, session sample controls to session semantics. Reuse the Standard toolbar, workbench layout, details and LiveTestWindow implementation as the common renderer shell; extract shared compile/run snapshot orchestration and renderer lifecycle rather than copying Standard JSX into Session. Common presentation includes viewport presets, custom dimensions, orientation, resize, auto/manual run, stale snapshot status, focus restoration, console/Problems, minimize/restore, dock/fullscreen. No iframe reparenting/restart on display changes, timer ticks, feedback, item change; restart only explicit Run or validated autorun source/config changes. Empty/invalid sources show clear placeholder and dispose previous preview. Keep category runtimes separate: Standard LiveTestPlayer/GeneralModulePlayer, Session mountSessionSandbox; render through category-specific adapter, not Standard single-item renderer. Preserve host pause/confirm, session sample isolation and cleanup; no account writes from preview.

### S04 — Shared operations and transfer engine
Generalize the existing Standard GitHub, source transfer, save/install and download action controllers so both categories invoke the same orchestration. Wire existing GitHub folder import/pull/push controls with real category-aware adapter, explicit remote target and reviewed snapshot, current permission/ticket checks and no automatic sync. Import new draft vs pull into current draft; never overwrite saved project or switch category without guard. Validate session frameworks/extensions, entry export and all supported types; ask user to declare types/requirements if not safely inferable (never Standard single-type guess). No secret keys, study queue or personal data in transfers; unsupported/binary files clearly reported, no new asset capability. Export editable category-tagged source project JSON with metadata, reimport round trip, and Download App from current validated draft with explicit unsaved-source distinction and synthetic samples only. Existing compiled imports and library install/uninstall/Delete Code & Keep App use version-aware manifest and CAS. Test public/private paths with disposable fixtures or explicit authorized account; do not create real remote pushes without user's reviewed target. 

### S05 — Release acceptance
Run repository policy: npm install --include=dev --no-package-lock; npm run typecheck; npm run test; npm run build. Verify exact branch revision in manual Cloudflare preview without restoring retired CI, changing production config or merging prematurely. Exercise real Standard and Session flows in browser: empty new project, explicit Boss starter, source imports, Run, save/install/reopen, both progression modes, all seven types, wrong-answer repeats, timer/pause, feedback visibility, exit/finish, one recorded latest response per item; offline after verified PWA readiness and reload, standalone sample, responsive desktop/portrait/landscape, keyboard/focus and GPU capability. Use disposable account/fixtures or owner acceptance; no real production study record mutations without authorization. Verify both category routes use the same workbench component and common file, draft, run and transfer handlers, with parameterized parity tests and no second Session renderer shell. Check Standard existing saved projects and gameplay remain compatible; verify Adventure/Independent unchanged. The intentional shared empty-start change must be reflected in both manuals. Update USER_MANUAL.md and ManualView.tsx only for changed workflows. Record exact evidence and limitations; obtain explicit release decision for any unresolved gates.

## Global invariants
No weakening opaque iframe/CSP, no allow-forms addition, no answer keys/future items in guest, no guest-controlled grades or eligibility. Preserve trusted revision/message checks, timers, pause/confirmation, existing account-local records, project CAS and category validation. No new dependency, schema or manifest revision unless the active phase demonstrates need; requirements metadata may require a compatible migration and versioned manifest, explicitly document and test it. Existing backups, saved modules and compiled apps must remain readable. No new GitHub CI or production deployment changes. No phase is complete just because a plan is written.
