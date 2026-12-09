# Full implementation plan — Offline Session Games default continuous progression

Status: C01–C03 implementation present; C02–C04 verification remains open. A06 integration repair is active (2026-12-09). Historical planning sections retained.
Repository: studyverse-offline only
Baseline: main at 7c1724ea9857692c4630e0bccc89da327e7fd04e
Previous completed S01–S05 roadmap: [full plan](https://github.com/georgekarlr/studyverse-offline/blob/7c1724ea9857692c4630e0bccc89da327e7fd04e/FULL_IMPLEMENTATION_PLAN.md), [closure record](https://github.com/georgekarlr/studyverse-offline/blob/7c1724ea9857692c4630e0bccc89da327e7fd04e/CURRENT_IMPLEMENTATION_PLAN.md), [progress evidence](https://github.com/georgekarlr/studyverse-offline/blob/7c1724ea9857692c4630e0bccc89da327e7fd04e/IMPLEMENTATION_PROGRESS.md). Preserve these records in Git; do not reopen the entire shared IDE consolidation.

## 1. Goals and decisions

- Make Continuous Completion the default whenever a Session Game is opened/run in the shared IDE or selected in Configure Study Session, including imported and older unmarked Session Games. Check after answering is the corresponding automatic checking mode.
- Expose Continuous Completion and Continuous Mastery visibly in the Session IDE's normal Live Test controls and Configure Study Session. Do not require visiting Details or manually setting requirements just to obtain a valid default launch.
- Remove the incompatible Normal session game choice for the default continuous Session Game workflow and any continuous-only project. Keep a narrowly scoped, explicit legacy/normal-compatible authoring declaration for modules verified to support Normal; do not silently delete old modules or reinterpret their declared restrictions. A genuinely Mastery-only or Normal-only module must not be forced into an unsupported mode. Completion is preferred whenever allowed; valid deliberate Mastery choices remain usable within the current selection.
- Treat unmarked Session Games as continuous by default in the two requested entry points; this is an intentional Offline application policy change, not inference from game title or arbitrary source. Audit legacy session fixtures for compatibility; provide explicit authoring opt-in to normal-compatible behavior for genuinely ordinary modules and surface incompatibilities before launch. No implicit fallback to Normal if metadata is absent or invalid.
- Preserve one Standard-derived IDE, one file/draft engine, and one Live Test shell. Only the Session category gets the progression selector and policy. Study Standard / per-item modules, Adventure and Independent stay unchanged. Use existing HoloSpace controls, responsive design and accessibility; no new theme or separate IDE.
- Keep actual trusted answer submission/feedback/advancement functional under default Completion and Mastery, with focused browser integration verification. Do not weaken the opaque iframe, grading or revision gates. Boss Arena is an existing compatibility fixture only. No separate game content, gameplay mechanics, asset work or game roadmap belongs here; a confirmed guest-source defect is an external dependency tracked in studyverse-games, not a platform source change.

## 2. Specific causes and evidence

Owner report: IDE does not visibly offer Completion/Mastery; it shows the guest warning “Choose continuous encounter”. Study configuration offers “Normal session game” even for a continuous-required game. Prior report also included non-submitting answers. Inspection of exact main baseline:

| Area | Confirmed cause / uncertainty | Target solution |
|---|---|---|
| Shared compatibility policy | sessionCompatibility.ts: missing requirements yields allowed [standard, completion, mastery] and fallback standard. preferDefault uses this fallback. | One context-aware effective Session Game policy; unmarked sessions default to Completion, require immediate checking, show both continuous choices; explicit valid restrictions take precedence. |
| IDE initialization | SessionLiveTestStage initializes review_at_end + standard, resolves with preferDefault, and mounts based on requirements. | Resolve one effective config before first iframe mount. Do not launch incompatible settings while props change. |
| IDE controls visibility | Source already contains conditional Completion/Mastery options inside SessionLiveTestStage. LiveTestWindow renders that stage in the preview body; focus, minimized, device or stale snapshot state could affect visibility. Exact reported screen/deployed version not yet reproduced. | Inspect actual browser and loaded version; place a visible category-gated selector in shared preview controls, including docked and expanded modes, rather than duplicate or assume controls are absent from all source. |
| Study configuration | PracticeSetupModal initializes encounterMode standard and selects resolver default on module change; unmarked game receives Normal. Raw state goes into eligibility and onLaunch. | New game selection resolves Completion and After Answering atomically; use effective selection consistently in controls, summary, validation and final payload. |
| Import and saved metadata | Shared transfer confirmation is currently triggered only by missing supported types. Missing requirements may survive an import even with declared types; saved older projects can be unmarked. | Apply same effective policy at imports, existing saved modules and new drafts without destructive writes. Confirm explicit incompatible/legacy choices; preserve declared allowed modes and validate malformed data. |
| Submission and advancement | Existing trusted controller rejects invalid envelopes, paused state, stale revisions, invalid responses and invalid next requests. Separate external game source uses native form submission in a sandbox with allow-scripts only. | Keep sandbox constraints. Verify trusted ctx.submit/ctx.next path in an Offline-owned synthetic session fixture, report bounded actionable failures, and distinguish platform failure from guest handler not sending an event. Track external game fix separately; no claim default selection fixes native form submission. |

## 3. Before and after

| Workflow | Before | After |
|---|---|---|
| New or unmarked Session Game first Live Test | Normal / Review at End possible | Completion / After Answering before mount |
| IDE mode controls | Conditional stage controls; owner reports missing options | Visible Session Progression selector in shared preview toolbar; Completion selected, Mastery available when permitted |
| Select installed Session Game | Normal default if requirements absent | Completion default, immediate checking; allowed mode restrictions enforced |
| Continuous-only game | Missing declaration can allow Normal | Default policy covers unmarked continuous workflow; no incompatible Normal option |
| Explicit legacy normal-compatible game | Existing generic normal behavior | Explicit authoring compatibility preserved; clear mode restrictions and safe exception if Completion not supported |
| Invalid final launch | May use stale/raw settings | Fail preflight with useful guidance; do not silently rewrite explicit invalid requests |
| Study Standard (per-item) | Existing settings | Unchanged |

## 4. Architecture and general logic

```mermaid
flowchart TD
  A[Shared Standard-derived IDE] --> B[Shared Session selection controls]
  C[Configure Study Session] --> B
  D[Saved / imported declared requirements] --> E[Effective session compatibility policy]
  F[Unmarked Session Game] --> E
  E --> B
  B --> G[Atomic resolved check + progression]
  G --> H[Live Test sample launch]
  G --> I[Eligibility and final practice launch]
  H --> J[Trusted persistent Session controller]
  I --> J
  J <--> K[Opaque guest iframe: current public item, submit, feedback, next]
  J --> L[Existing official recorder for real practice only]
  E --> M[Source / runnable transfer compatibility]
```

Specific logic: distinguish stored declaration (optional) from effective host defaults. Reuse sessionCompatibility.ts; introduce a single explicit default policy for IDE and study configuration rather than scattered initial-state literals. Prefer Completion when it is permitted, otherwise honor the declared allowed/default mode; preserve valid Mastery selection during normal rerenders, device changes and the same active module. On new module/draft identity, reset to that module's effective default. For absent metadata, effective allowed modes are Completion and Mastery; checkMode is after_answering. Explicit any/normal-compatible declarations may expose Normal only where supported, never as the default if Completion is allowed. Invalid metadata blocks launch rather than being treated as missing. Keep no-session (Study Standard) path separate. Derive displayed configuration, preflight and run payload from the same resolved object; no asynchronous setter race. Verify first accepted response, feedback and next item revision in continuous mode. Do not change scheduler, mastery rules, repeat-incorrect policy, timer, reveal answers, private grading or recorder.

Persistence: reuse existing session_requirements schema, SQL migration 014, validation and CAS. No new database migration merely for a default. Don't overwrite saved projects during read/preview/import review. Save explicit declaration through existing draft dirty tracking. For old manifests and compiled apps, keep strict v1/v2 parsing; resolve host defaults separately from actual manifest equality. Newly exported samples should carry the effective supported modes or a documented compatible declaration through existing v2 contract. Audit standalone behavior; do not retroactively modify downloaded legacy HTML. Distinguish existing explicit Normal-only compatibility from absent metadata. Handle pull/import confirmation if either required declaration is missing; no arbitrary source scanning or title-based Boss Arena special cases.

## 5. UI specification

Adapt existing Holo design. Shared IDE: expose compact Session Progression control beside Run Stage/Live Test tools, not only a collapsed Details section or guest viewport; both docked and expanded/floating layout display it. Options: Continuous Completion (default), Continuous Mastery; disable or omit unsupported options. For explicitly compatible legacy modules only, show a clearly described Normal option. Show Answer checking: After Answering as locked when continuous. Details contains a separate authoring requirements field with a clear default and explicit compatibility choices; changing preview mode alone must not silently change saved requirements. Keep the game title as display title. No additional filename in application chrome. Keep empty new project behavior, keyboard access, device controls, focus restoration and iframe lifetime.

Configure Study Session: when a game is selected, show Session Progression directly adjacent to the game selector, default Completion and lock After Answering in the existing checking control. Explain Completion vs Mastery in concise helper text. Preserve other study preferences and restore the user's previous ordinary checking choice on switching back to Study Standard. Selecting a different game recomputes policy; no stale mode. An unavailable game, malformed metadata, unsupported item type or Paper Mode blocks Start with useful message. Use same existing Holo cards and labels, no new modal for valid selections.

## 6. Overall ordered implementation plan and progress

Progress: C01 shared policy implemented at f8470419; current baseline db97c08 passed full unit tests/typecheck/build. C02 and C03 source implementation present; browser/restart failures keep C02–C04 acceptance open. A06 repair active; see asset plan and current evidence.

| Phase | Scope | Status |
|---|---|---|
| C01 — Effective Completion-first policy | Shared default resolver, mode matrix, legacy/invalid declarations, preview and launch contract unit tests | Implemented; owner baseline tests/typecheck passed |
| C02 — IDE and study configuration integration | Visible shared controls, atomic defaults, module transitions, launch preflight, no duplicate workbench, real browser regression | Implemented; browser integration repair/verification open |
| C03 — Persistence, transfers and submission-path verification | Import/save/reopen/backup/runnable compatibility, fixture answer/feedback/next verification and bounded diagnostics; separate external dependency reporting | Implementation present; continuous starter repaired; full exact verification open |
| C04 — Acceptance and documentation | Full exact tests/typecheck/build, focused browser and deployed-version verification, update manuals and close ledger | Manual updated; acceptance open |

### C01 — Effective Completion-first policy
1. Inventory resolver call sites and actual stored requirements representations; establish baseline tests for missing, valid explicit, invalid and legacy requirements, no-session vs Session Game contexts.
2. Add pure effective policy resolver using existing contract. For unmarked session: allowed completion/mastery, default completion, immediate checking; declared restrictions remain authoritative. Prefer completion on new selection if allowed; preserve deliberate allowed selection for same module.
3. Use a single resolution/validation contract across preview and final launch; preserve strict validation of explicit incompatible requests, queue/layout/type eligibility. No implicit standard mode in selected default continuous sessions.
4. Add parameterized tests covering defaults and transitions, allowed modes, legacy exceptions, invalid metadata, explicit rejection, and Standard non-regression. Record actual test evidence. C01 exit: policy tests and typecheck pass; no UI completion claim.

### C02 — IDE and Configure Study Session
1. Reproduce reported UI in an actual browser or isolated local fixture, check deployed build/version and capture initial state/controls. Inspect preview tools placement in LiveTestWindow and SessionLiveTestStage, including collapsed/focus modes; move/reuse the existing selector in shared toolbar where necessary.
2. Wire one session selection state into shared IDE and runtime adapter. First valid Run mounts only the resolved compatible config. Prevent stale config during module switches; retain manual Run/autorun source snapshot semantics and persistent iframe across presentation changes.
3. Wire PracticeSetupModal to same policy and options; use effective values for UI, eligibility, summary and onLaunch. Restore ordinary preferences when deselected; final launch revalidates the chosen module and config. Keep repeat policy/timer/reveal options unchanged.
4. Test new unmarked and imported/saved module selection, Mastery switch, normal-compatible explicit exception, switching category and module, missing metadata and invalid declared values; verify docked/floating/fullscreen/mobile controls visible. No warning on first compatible run. C02 exit: UI integration and focused browser evidence, no second IDE.

### C03 — Persistent metadata, transfers and answer lifecycle
1. Audit save/load, draft comparison, CAS, source JSON, folder/GitHub imports and pull, backup/restore, compiled v1/v2 import and retain, standalone export; apply effective defaults consistently without changing stored legacy manifest equality or silently overwriting data. Add explicit normal-compatible declaration path and helper guidance. Test old unmarked records and explicit restrictions.
2. Verify source and compiled runtime mounts use the same resolved config, without exposing private keys or future items. Test synthetic Offline-owned guest using regular JS action to ctx.submit for all active answer types, trusted acknowledgement, feedback and ctx.next; include completion/mode restrictions, Mastery retry, stale/paused/invalid request rejection, and actual recording only for real practice. Do not substitute unit tests for browser interaction. Add limited host-side diagnostics for legitimate rejected submissions if needed, without leaking answers, tokens or private data.
3. Boss Arena is an integration fixture; if its guest form submission remains incompatible, record verified failure and separate upstream dependency. No gameplay edits, no copying games plans, no allow-forms or other sandbox permission expansion. C03 exit: source/compiled/backup/legacy round-trips and trusted submit/continue path verified, external dependencies explicitly documented.

### C04 — Acceptance and release
Run npm install --include=dev --no-package-lock; npm run typecheck; npm test; npm run build. Verify exact code revision; focus on actual first-run and submit/continue interaction for IDE and real Configure Study Session using disposable data, both modes, visible controls across desktop/mobile and existing Standard workflow. Verify installed old/unmarked modules, reopen, exports and offline PWA behavior; validate deployed build revision/cache if relevant. Existing baseline records 286 passing tests, not evidence for this new plan. Update USER_MANUAL.md and ManualView.tsx only for changed workflows; no filename chrome; use existing Holo UI. No real account mutation, production config change, release or merging obsolete PR #5 without authorization. If browser, deploy or device checks unavailable, record blockers and request explicit deferral rather than claim success. Record exact commands, results, revision and remaining limitations in full ledger.

## 7. Planning lifecycle and invariants
FULL_IMPLEMENTATION_PLAN.md is the cumulative roadmap. CURRENT_IMPLEMENTATION_PLAN.md is exactly one active phase. IMPLEMENTATION_PROGRESS.md records actual work/evidence for that phase only. On verified closure, update full ledger and rotate current/progress to the next phase in the same guarded commit; keep past versions in Git. On final closure, replace active docs with closure record. Do not copy or alter studyverse-games planning documents. No implementation completion based solely on a plan, no unverified result claimed, no sandbox relaxation, no duplicate IDE, no loss of existing source or study data.

## Separate authorized asset workstream

See [Session Games local binary assets — staged implementation plan](SESSION_ASSET_IMPLEMENTATION_PLAN.md). This workstream is distinct from C01–C04 and preserves the existing plan and verification history. Public binary assets remain disabled pending complete lifecycle gates.

## Latest integrated checkpoint

Owner db97c08 implemented the restricted Session PNG/GLB lifecycle. A06 repair is now the active cross-cutting verification increment; see [asset roadmap](SESSION_ASSET_IMPLEMENTATION_PLAN.md) and [current plan](CURRENT_IMPLEMENTATION_PLAN.md). Earlier C01–C03 source work is retained. No phase with failed or unrun integration gates is marked fully verified.

## A06 follow-up verification checkpoint

Prior revision 92967d0 passed 326/326 tests, typecheck, production/PWA builds and four-framework continuous host coverage. Browser failures decreased to three, but restart variants still failed. Follow-up repair and new mixed asset lifecycle fixture recorded in [current plan](CURRENT_IMPLEMENTATION_PLAN.md) and [asset roadmap](SESSION_ASSET_IMPLEMENTATION_PLAN.md). Isolated real WebGL/PNG and Canvas checks passed; exact-current full verification remains open. No phase marked release-verified.
