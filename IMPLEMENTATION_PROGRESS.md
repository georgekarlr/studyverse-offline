# Implementation progress — S01: Offline session configuration compatibility

Status: Host compatibility and persistent requirements implemented in feature branch; test failure investigation ongoing · 2026-12-08
Active plan: [CURRENT_IMPLEMENTATION_PLAN.md](CURRENT_IMPLEMENTATION_PLAN.md)
Overall ledger: [FULL_IMPLEMENTATION_PLAN.md](FULL_IMPLEMENTATION_PLAN.md)
Historical archive: [IMPLEMENTATION_PROGRESS_ARCHIVE_2026-12-08.md](IMPLEMENTATION_PROGRESS_ARCHIVE_2026-12-08.md)

## Repository scope

These documents govern only [studyverse-offline](https://github.com/georgekarlr/studyverse-offline): the application IDE, file/draft engine, sandbox and preview integration, study configuration, persistence, transfers, and release verification. [studyverse-games](https://github.com/georgekarlr/studyverse-games) is a separate repository with its own game-development roadmap and progress. No game content, gameplay design, level, asset, boss, or upstream game-development implementation tasks belong here. Boss Arena is referenced solely as an existing compatibility fixture for the Offline host; any upstream game changes belong in the separate games repository.

## Baseline and findings (completed investigation)
- Owner reported Boss Arena warning about immediate checking and continuous encounter; Session IDE differs from Standard and generic project tree/preview should start empty.
- Inspected SessionAuthoringWorkspace, SessionLiveTest, PracticeSetupModal, SessionGamePracticeView, sessionGameEligibility, sessionProjectFiles, gameProjectDraft, GameModulesIdeView, shared header/explorer and runnable contract/builder/import.
- Confirmed incompatible defaults in Live Test and Normal reset on module selection; missing explicit persisted game requirements and final compatibility guard. Confirmed pre-populated starter generation and entry invariant; separate workbench/preview and missing GitHub callbacks. Later phase items recorded in full roadmap.
- Prior implementation revision 451778ea18a81cc55d0c998e9306de4c85d61f37: successful Cloudflare preview 6ddd641f-49cf-48bd-9209-58a58f9edcd6, full npm suite/typecheck/build; isolated browser 12 checks, seven question types, 3,382 draw calls. This is baseline evidence only, not S01 completion or authenticated persistence.
- Full/current/progress plan files established. Previous progress preserved as the identical Git blob in dated archive. No application logic, schema, CI, deployment settings or user manual edits in this planning commit.

## Owner clarification (planning update)
- Owner requested one Standard-derived IDE implementation, including the file-management and rendering logic, not just identical styling. Full roadmap revised: share workbench/controller, draft/file reducer, preview renderer infrastructure, GitHub/export/save orchestration. Title/category context and necessary runtime/policy differences only.
- Further inspected Standard buildNewWizardBaseline and framework/type/proceed handlers: Standard also generates starter files, despite supporting an empty tree after deletion. The shared empty-start rule is therefore an intentional workflow change in both categories; generated templates remain explicit actions.
- S01 remains active; compatibility policy must be consumable by the future shared workbench without duplicating IDE state. S02–S04 implement consolidation. No code or acceptance changes.

## Active phase checklist
- [ ] S01.1 Map all metadata, schema and launch callsites; write failing compatibility regressions.
- [x] S01.2 Implement requirements validator and shared resolver (code and regression tests; full verification pending).
- [ ] S01.3 Persist declared requirements; legacy/source/compiled/backup compatibility (implemented, verification pending).
- [ ] S01.4 Apply compatible defaults atomically in Live Test (initial exact-source and generic invalid-combination fix implemented; persisted declarations pending).
- [ ] S01.5 Apply setup and installed launch compatibility checks (initial exact-source guard implemented; persisted declarations pending).
- [ ] S01.6 Apply standalone/export compatibility and version-aware validation (implemented, verification pending).
- [ ] S01.7 Update both manuals for changed workflow.
- [ ] S01.8 Exact npm tests/typecheck/build and browser evidence; close phase and rotate current/progress.

## Evidence, blockers and next action
S01.1 traced SQL row mapping/migration 013, saveEditableProject, compiled import/retain, backup schema and restore, draft serialization, manifest v1 exact parser, standalone host and final launch. New tests reproduce the incompatible configuration via pure selection and validate exact source identity. S01.2 adds a strict host-only requirements validator and UI preference resolver; explicit final configuration fails rather than repairing invalid launch. The controller uses the same guard. Preview and setup resolve both fields together, disable incompatible choices, restore generic check preference, and default the exact bundled Boss Arena source to Completion; installed launch rechecks it. Manuals describe this initial workflow. Exact legacy detection compares all seven paths and contents plus framework/entry, independent of module title or ordering. Edited or compiled source has no durable declaration yet; S01.3 must persist metadata and S01.6 must handle standalone/versioning. No app schema or IDE redesign in this slice. New regression cases committed; exact npm/Cloudflare verification pending. Prior preview does not verify these changes. Signed-in practice, storage/offline restart and device evidence remain open; no owner deferral inferred. Next: verify current revision, finish S01.3 persistence and remaining S01 gates; use active plan and preserve existing security/persistence boundaries. On completion move phase result into full ledger, replace these active documents with S02, and preserve history in Git.


## Persistent requirements slice
- Prior revision 346d595: Cloudflare preview c6792fcf-3709-4835-8488-5df6369ca4b9 succeeded; exact typecheck/full test/build chain and the three new regressions passed.
- Added migration 014 nullable session_requirements_json; validated host-only metadata travels through source save, draft dirty state, row/CAS, backup schema and restore, compiled import/retain, and versioned runnable manifests. Generic artifacts remain v1; declared requirements use v2. Old v1 remains strictly readable. Starter declares its requirements before editing; existing exact source resolves legacy defaults; older edited/compiled projects without reliable identity require explicit selection/rebuild. Metadata control uses existing Holo form; no separate workbench introduced. Standalone mode choices and launch guard use manifest constraints. Added source/draft/backup round-trip and strict v2 parsing regressions, updated both manuals. New revision not yet tested. Full S01 closure still requires exact verification and browser evidence; S02 remains pending.

## Verification repair
- Preview 394fa762-9e32-4eef-97b1-487c4eae63c5 for f803ee6 failed at typecheck: TS7022, sessionRunnableImport.test.ts line 19 (`info` inferred from spread of discriminated manifest union). Explicitly annotated the fixture as SessionRunnableManifest. Tests/build did not run on failed revision. Added compiled v2 storage/install/reopen/backup regression, mismatched metadata rejection and v1 legacy compatibility. New exact-revision verification pending; no phase closure claimed.

- Preview 72298a95 failed immediately after checkout without command output; same-revision retry e709d34d reached npm tests (typecheck passed) but build failed. Logs stop at successful test 161 (1,000-line API limit); no failing test is visible, and pagination queries return the same log window. Set the npm test reporter to spec to make the complete suite results visible within the diagnostic budget, without changing the test list, coverage, or CI/deployment settings. Failure cause remains unconfirmed; next exact preview must expose the remaining diagnostics.

## Repository separation and publication
- Scope restricted to Offline application development. The existing game is an integration fixture only. No upstream game roadmap, source changes, or game-development phase is included.
- Latest diagnostic code revision: db131741d0b7eb8ac2bf00729020c1c5660e440a; Cloudflare preview 4daf0485-6d67-4cf5-a991-0398b415d1ea last observed active at build. No new test pass or phase closure claimed.
- Publish these three planning documents on Offline main independently of PR #5's unverified code. The main branch document publication does not mean feature code is merged or deployed. Keep phase plan and progress synchronized with the development branch while work continues.
