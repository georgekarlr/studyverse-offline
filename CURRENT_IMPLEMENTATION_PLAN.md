# Current implementation plan — C01: Shared Completion-first session policy

Status: Planned · 2026-12-08
Parent: [Full implementation plan](FULL_IMPLEMENTATION_PLAN.md) · Phase 1 of 4
Repository: studyverse-offline only
Baseline: main 7c1724ea9857692c4630e0bccc89da327e7fd04e

## Goals and decisions
Make the first Session Game selection in both IDE and Configure Study Session resolve to Continuous Completion + After Answering, with Mastery available. Unmarked Session Games must not default to Normal. Preserve explicitly declared compatibility restrictions; a Normal-only or Mastery-only declaration is a safe exception rather than an unsupported launch. Normal remains an explicit legacy-compatible authoring path, not a default continuous option. Standard per-item practice is unchanged. C01 implements pure shared policy and tests; visible UI integration is C02. Do not create another IDE or change game source.

## Specific cause and solution
sessionCompatibility.ts currently gives absent requirements all three modes and fallback standard; preferDefault therefore resolves Normal even when the imported game needs continuous mode. SessionLiveTestStage initializes review_at_end + standard; PracticeSetupModal uses standard state and resolver defaults. The code contains conditional Completion/Mastery options, but the owner's missing-controls report needs actual browser reproduction in C02. The new default must be explicit application policy rather than name/source guessing.

| Before | After |
|---|---|
| Missing requirements -> standard | Missing requirements in selected Session Game -> completion |
| Normal, Completion, Mastery by default | Completion and Mastery by default |
| Immediate checking depends on later user selection | Immediate checking derives from effective continuous mode |
| Stored declaration and fallback treated interchangeably | Effective launch policy derived without rewriting persisted metadata |
| Raw state may differ from resolved configuration | One resolved selection and one strict launch validator |

## Architecture and logic
```mermaid
flowchart LR
  A[Session Game context + optional stored declaration] --> B[Validated effective policy]
  B --> C[Resolve new selection or retain valid explicit mode]
  C --> D[Completion / Mastery + After Answering]
  D --> E[Preview / practice adapter in C02]
  B --> F[Strict launch preflight]
```

General: use existing SessionRequirements type and parser. Separate effective default from stored metadata; no migration for this policy. Specific: absent declaration -> allowed completion/mastery, prefer completion, lock after_answering. Valid explicit declarations remain authoritative; prefer completion if supported, otherwise safe declared default. Preserve a deliberate Mastery choice within same module; reset on new module/draft identity. Explicit normal-compatible modules may offer Normal; only fall back to it when explicitly supported and continuous completion is unavailable. Invalid declarations fail clearly, never silently normalize to unmarked. Explicit invalid final launch (Normal for continuous-only/default continuous, Review at End for continuous) rejects. No-session Study Standard keeps its existing ordinary preferences. Do not alter standalone manifest parsing or guest scheduler; audit those callers and plan C03 integration separately.

## UI design decisions for downstream integration
Reuse HoloSpace existing shared preview toolbar and practice configuration controls. C01 returns allowed modes, resolved selection, lock state and useful rejection reason so C02 can show the selector visibly without duplicating policy or JSX workbench. Completion default, Mastery selectable; hide incompatible Normal. After Answering locked while continuous. No new theme, no additional filename in game title. No actual UI change in C01 unless necessary for type-safe policy call sites.

## Step-by-step implementation
1. Trace all uses of resolveSessionSelectionDefaults, resolveModuleSessionRequirements, validateSessionLaunchConfiguration, getStandaloneSessionModeOptions and sessionGameEligibility; separate selected-session and no-session contexts. Reproduce old resolver output in regression.
2. Add reusable effective policy and default-selection function; normalize validated declarations using existing parser, avoid implicit normal on missing metadata. Define explicit legacy declaration semantics and test restrictions; no migration or destructive metadata writes.
3. Add atomic selection contract for new selection vs retain valid current choice and strict launch validation using same effective policy. Keep source/compiled manifest matching and existing grading, timing, repeat, reveal and layout checks untouched.
4. Parameterized tests: unmarked first selection, explicit Completion/Mastery, Mastery-only, Normal-compatible and Normal-only, malformed metadata, Normal/review-at-end rejection, no-session ordinary mode, module-change and same-selection retention. Verify compatibility fixtures and avoid altering Standard/Adventure/Independent behavior.
5. Execute targeted tests and typecheck (full suite if available); record exact command/revision/results. Do not mark phase complete before gates pass. Update full ledger and replace current/progress with C02 on closure.

## Exit criteria
- One composable policy with deterministic default Completion and After Answering for unmarked Session Games.
- Existing declarations validated, allowed modes honored, invalid final requests rejected, no accidental Normal launch in default continuous workflow.
- Tests demonstrate before/after and safe exceptions; targeted tests and typecheck actually pass.
- No new independent IDE, no guest changes, no weakened sandbox. Current progress records remaining C02 UI/real browser verification and C03 data/answer integration separately.
