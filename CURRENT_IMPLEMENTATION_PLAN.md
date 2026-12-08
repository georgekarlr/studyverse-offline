# Current implementation plan — S01: Offline session configuration compatibility

Status: Implemented in feature branch; verification and failure investigation ongoing · 2026-12-08
Parent: [Full implementation plan](FULL_IMPLEMENTATION_PLAN.md) · Phase 1 of 5.
Baseline: PR #5, code revision 451778e. Initial host resolver and exact-source launch correction verified at 346d595. Durable metadata and standalone compatibility implemented in the feature branch; typecheck passed at 908a314, subsequent tests failed beyond the available log window. Compact test-reporting revision db13174 is undergoing verification; phase acceptance remains open. See active progress for evidence.

## Repository scope

These documents govern only [studyverse-offline](https://github.com/georgekarlr/studyverse-offline): the application IDE, file/draft engine, sandbox and preview integration, study configuration, persistence, transfers, and release verification. [studyverse-games](https://github.com/georgekarlr/studyverse-games) is a separate repository with its own game-development roadmap and progress. No game content, gameplay design, level, asset, boss, or upstream game-development implementation tasks belong here. Boss Arena is referenced solely as an existing compatibility fixture for the Offline host; any upstream game changes belong in the separate games repository.

## 1. Goal, scope and decisions
Remove the configuration dead end in both Live Test and real practice. Selecting Boss Arena should immediately create a valid session: Check after answering + Continuous Completion by default; user can switch to Mastery. Keep the existing guest warning only as a defensive fallback for malformed/external launches. Ordinary unmarked Session games retain current normal defaults and explicit compatible continuous options. Do not change the trusted study evaluator, attempt scheduling, correct-answer visibility, repeat policy, time limit, or official recorder. Use existing Holo UI, not a new visual theme. Empty workspace and complete IDE consolidation belong to S02–S04, not this phase. Owner clarified that both categories must use the actual Standard-derived IDE design AND logic (files, draft, rendering, run and transfer), not just matching visuals. S01 must expose the compatibility resolver as a narrow policy reusable by that future single workbench, not create additional Session-only editor state or presentation. Keep the current SessionLiveTest patch limited to configuration integration so S03 can replace its presentation with the shared renderer.

## 2. Confirmed specific cause
- SessionLiveTest.tsx: default checkMode=review_at_end, encounter=standard. Separate setters and run effect can temporarily initialize an incompatible controller. Boss Arena main.js canUse() refuses absent encounter or non-immediate checking.
- PracticeSetupModal.tsx: selecting any session module executes setEncounterMode('standard'); no module requirements are consulted. sessionGameEligibility only validates installed category, framework, queue and layout; it does not validate progression compatibility.
- SessionGamePracticeView.tsx passes config directly to the controller. Standalone sample builder has a generic mode dropdown. SessionRunnableManifest v1 uses strict exact keys; neither it nor GameProjectDraftSnapshot declares progression requirements.
- Current starter button merely advises choosing settings. Renaming the game, editing source, exporting/importing or restoring a backup must not lose configuration constraints.

## 3. Before / after
| Before | After |
|---|---|
| Guest launches and asks user to choose settings elsewhere | Host resolves requirements before launch, displays compatible settings immediately |
| Review at End / Normal available for Boss Arena | Incompatible options disabled/omitted for declared continuous-only games; visible explanation |
| Preview and production select independently with no shared contract | Same pure resolver applied in preview, setup, final launch and standalone |
| Requirements implied by source or user knowledge | Versioned, validated declarative metadata preserved with source/runnable project |
| Unknown old game may require manual discovery | Explicit compatibility setting for unknown legacy games; exact known starter recognition only where reliably verifiable |

## 4. Architecture and logic

```mermaid
flowchart TD
  A[Explicit Boss Arena starter metadata or author-declared requirements] --> B[Validated session requirements]
  C[Saved source / compiled manifest / backup] --> B
  B --> D[Pure compatibility resolver]
  E[Requested checking and progression] --> D
  D --> F[Effective valid configuration or actionable rejection]
  F --> G[IDE Live Test]
  F --> H[Study configuration and launch revalidation]
  F --> I[Standalone sample mode]
  G --> J[Opaque Session sandbox]
  H --> J
  I --> J
  J <--> K[Existing trusted session controller]
```

General logic: declare requirements as a small allowlisted, versioned host metadata contract (proposed sessionRequirements with progression policy and default; exact names to align with existing type conventions). Normal legacy games have no required continuous-only constraint. Boss Arena declares continuous-only, immediate checking, allowed Completion/Mastery, default Completion. A required immediate mode is derived from continuous-only, not duplicated as inconsistent independent state. Resolve a module selection atomically, preserving valid user choices where appropriate; explicit invalid launch requests fail preflight, rather than silently changing a user's submitted launch. Switching to ordinary module restores valid generic preferences. No guest authority changes.

Specific persistence logic: audit GameModuleRecord, stored module, draft serialization, save tokens/CAS, SQL row mapping/migrations, source validation, backup validation and runnable builder/parser/import before choosing storage shape. If a dedicated optional field is needed, add backward-compatible migration/defaults; do not hide requirements in name, description, filename, code regex or unrelated stateVersion. Include requirements in snapshot, dirty comparison, source signature, save/install, compile/retain, backup and restore. Existing v1 runnable parser remains strict; introduce a supported version with requirements if needed, parse both independently with exact field allowlists, compare outer/inner manifests and stored metadata. Legacy source may be recognized only by exact vetted Boss Arena source fingerprint, never mutable label. For renamed/modified or legacy compiled projects without reliable identity, expose explicit requirements selection/rebuild path instead of guessing; document any limits. Existing guest protocol v1 can remain unchanged since requirements are host-only.

Resolver cases: continuous-only + unspecified mode → after_answering/Completion; continuous-only + Mastery → after_answering/Mastery; incompatible explicit mode on final launch → reject; generic + Normal → existing normal behavior; generic + explicit continuous + Review at End → reject or prevent at UI, no invalid mount. Repeat incorrect, reveal-answer and timer remain independent. Review at End must not be forced to reveal answers. Trust boundaries remain unchanged.

## 5. UI details
General: adapt existing Standard HoloSpace controls, cards, typography, select components and responsive spacing. No new theme, no extra blocking modal on valid selection. Module display uses user-visible game title, not source filename.
- Starter selection: show short description "Immediate checking · Completion or Mastery"; no instruction to fix settings manually.
- Session Live Test: when selected Boss Arena opens, show After Answering and Continuous Completion already selected; Mastery selectable. Hide/disable incompatible choices with helper text; initialize configuration and run snapshot together. Generic game controls unchanged. Do not restart on ordinary state updates; configuration changes explicitly reset sample run with clear behavior.
- Configure Study Session: after selecting installed Boss Arena, checking becomes Check after answering, progression defaults to Continuous Completion, Mastery available. Existing queue/type/layout validation stays. If previously selected module becomes unavailable or metadata invalid, block Start with a useful message before mounting.
- Authoring Details: compact Session progression requirements control for explicitly declaring compatibility for custom/legacy games; distinguish required policy from sample run choice. Save requires valid metadata; no hidden automatic project overwrite.
- Downloaded sample: display only supported mode choices, default compatible mode, retain Play Again, no real study history.
- Defensive guest warning remains for invalid external environments; ordinary user workflow must not encounter it.

## 6. Step-by-step implementation
1. Reproduce baseline in regression tests and map all source/compiled/backup/launch callsites; confirm existing schema and manifest versions. Record before state.
2. Add composable pure requirements validator/resolver, typed optional metadata and tests for invalid values, default resolution and explicit rejection.
3. Integrate starter declaration, draft dirty/CAS, repository persistence, source/backup import/export and version-aware standalone manifest; verify migration and old projects. Add explicit legacy/manual declaration path.
4. Integrate atomic selection state in SessionLiveTest; derive effective configuration before mount and preserve ordinary mode behavior. No initial incompatible guest start.
5. Integrate PracticeSetupModal and shared session eligibility/final launch checks in SessionGamePracticeView; handle module changes, stale imports, paper mode and missing supported types.
6. Integrate standalone builder/host/import with same compatibility policy; verify v1 fixtures, new metadata round trip and trusted controller use.
7. Adapt existing UI labels/help and update both manuals only for the changed settings workflow.
8. Run unit/regression suite, exact TypeScript/build and manual Cloudflare preview; perform real browser checks for starter selection and configured practice if authorized. Record evidence in IMPLEMENTATION_PROGRESS.md. Close only on gates; replace current/progress with S02 plan and initial log in same guarded commit.

## 7. Tests and exit criteria
- Required resolver unit matrix: default, explicit Mastery, invalid combinations, generic compatibility, metadata tampering, stale selection.
- Starter first Run opens arena instead of warning; switching Completion/Mastery is valid; renamed saved starter retains requirements.
- Saved/reopened, backup/restored, compiled/exported/imported and Delete Code & Keep App preserve requirements; old v1 artifact and ordinary session remain compatible.
- Real Configure Study Session selects compatible defaults and rejects invalid configs before mounting; unsupported queue/layout still rejected.
- Standalone sample uses valid defaults, does not touch real history; guest cannot bypass host grading, token/revision checks or victory gates.
- Full npm install --include=dev --no-package-lock, npm run typecheck, npm run test, npm run build pass on exact code revision; preview build and focused browser evidence recorded. No use of npm ci, restored CI or production config changes.
- Both manuals describe changed workflow; S01 completion documented in full ledger. The next phase must implement the common Standard-derived file/draft controller for BOTH categories and preserve the owner-confirmed empty-start behavior. Any real account/device check unavailable remains open unless owner explicitly authorizes deferral.
