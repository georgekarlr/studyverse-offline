# Implementation progress — S01: Boss Arena configuration compatibility

Status: S01 compatibility foundation and first launch slice implemented; verification pending · 2026-12-08
Active plan: [CURRENT_IMPLEMENTATION_PLAN.md](CURRENT_IMPLEMENTATION_PLAN.md)
Overall ledger: [FULL_IMPLEMENTATION_PLAN.md](FULL_IMPLEMENTATION_PLAN.md)
Historical archive: [IMPLEMENTATION_PROGRESS_ARCHIVE_2026-12-08.md](IMPLEMENTATION_PROGRESS_ARCHIVE_2026-12-08.md)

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
- [ ] S01.3 Persist declared requirements; legacy/source/compiled/backup compatibility.
- [ ] S01.4 Apply compatible defaults atomically in Live Test (initial exact-source and generic invalid-combination fix implemented; persisted declarations pending).
- [ ] S01.5 Apply setup and installed launch compatibility checks (initial exact-source guard implemented; persisted declarations pending).
- [ ] S01.6 Apply standalone/export compatibility and version-aware validation.
- [ ] S01.7 Update both manuals for changed workflow.
- [ ] S01.8 Exact npm tests/typecheck/build and browser evidence; close phase and rotate current/progress.

## Evidence, blockers and next action
S01.1 traced SQL row mapping/migration 013, saveEditableProject, compiled import/retain, backup schema and restore, draft serialization, manifest v1 exact parser, standalone host and final launch. New tests reproduce the incompatible configuration via pure selection and validate exact source identity. S01.2 adds a strict host-only requirements validator and UI preference resolver; explicit final configuration fails rather than repairing invalid launch. The controller uses the same guard. Preview and setup resolve both fields together, disable incompatible choices, restore generic check preference, and default the exact bundled Boss Arena source to Completion; installed launch rechecks it. Manuals describe this initial workflow. Exact legacy detection compares all seven paths and contents plus framework/entry, independent of module title or ordering. Edited or compiled source has no durable declaration yet; S01.3 must persist metadata and S01.6 must handle standalone/versioning. No app schema or IDE redesign in this slice. New regression cases committed; exact npm/Cloudflare verification pending. Prior preview does not verify these changes. Signed-in practice, storage/offline restart and device evidence remain open; no owner deferral inferred. Next: verify current revision, finish S01.3 persistence and remaining S01 gates; use active plan and preserve existing security/persistence boundaries. On completion move phase result into full ledger, replace these active documents with S02, and preserve history in Git.
