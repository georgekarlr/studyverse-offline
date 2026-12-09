# Session Game Platform Review and Guided Session Setup — Implementation Plan

Status: Proposed; implementation not started.
Scope: StudyVerse Offline platform and maintained Study Session game sources.
Baseline: platform main dc2d671e137fce1a64bb83153f7014a7348c8bc4; Boss Arena stage-1 da89d03084c2b7982b798d945f2cf9b192a7a9d3.
Companion tracker: IMPLEMENTATION_PROGRESS.md.

## 1. Goals and decisions

- One official result/review experience owned by the StudyVerse host. A Session Game may animate its fictional victory or completion, but must not render a second academic results screen.
- Select the whole-session game or Study Standard FIRST, then configure only settings that apply to that path.
- Preserve all supported Standard features, existing continuous Completion/Mastery semantics, legacy Normal Session Game support, offline grading, accepted-response saving, asset handling and import compatibility.
- Reuse existing StudyVerse Holo components, light/dark tokens, modal sizing, typography and accessible controls. New wizard organization; not a new platform design system. Leave the Arena's celestial UI and game settings intact.
- Proposed product rule: newly configured whole-session games are untimed. The host currently supports timed sessions; therefore this is a deliberate configuration policy, not a runtime limitation. Preserve timers for Study Standard, existing/in-flight timed launches and host timeout handling. Do not add manifest timer capability in this release. A later explicit capability could enable supported timed game modes if required.
- Keep the existing sandbox protocol, finish request, revision/token/source validation and trusted evaluator. No guest-provided grades, completion snapshots, persistence or automatic unconfirmed saves.
- Implement directly on main. Do not create branches or restore CI/test infrastructure unless explicitly requested. This plan defines future verification, not executed evidence. Do not recreate unrelated Markdown files.
- Update the in-app manual only for changed workflows. Do not display internal file names in the user interface.

## 2. Current implementation and specific causes

| Area | Observed current behavior | Cause | Proposed solution |
| --- | --- | --- | --- |
| Arena end | Guest shows its own completion summary and Finish & Review; platform then asks for confirmation and renders official results. | Arena main.js calls showCompletion and arena-presentation.js renderCompletionSummary. | Replace guest academic summary with a short visual victory state and host finish-request handoff. |
| Platform review | SessionGamePracticeView renders official result summary, attempts, save status and exit; PracticePlayerView renders a separate Standard results view. IDE and standalone have host sample review paths. | Separate presentation implementations over trusted results. | Extract reusable host review model and React presentation; adapt IDE/standalone using host-only data and their persistence rules. |
| Setup sequence | PracticeSetupModal renders sets, modes, layout, order, timer and checking before whole-session selection. | One large form mixes incompatible modes, and eligibility uses the ordinary layout before game selection. | Game-first wizard, capability-derived effective configuration, validation by step. |
| Paper Mode | sessionGameEligibility rejects any layout other than one_at_a_time for Session Games; game selector can be disabled because the ordinary layout is Paper Mode. | Shared mutable layout influences selection eligibility. | Keep separate Standard draft; normalize game candidate to one_at_a_time before validation. Hide layout and items-per-page fields on game path. |
| Timer | Setup forwards timerEnabled/timerSeconds for games, and SessionGamePracticeView forwards timerSeconds to sandbox. Host supports timeout. | No new-launch policy to distinguish game vs Standard duration. | Hide duration and normalize game launch to untimed; retain timeout compatibility for old/in-flight configurations. |
| Check/progression | sessionCompatibility resolves allowed encounter modes and forces after_answering for continuous modes; ordinary check value partly restored on deselection. | Current selection policy is intertwined with form handlers. | Use existing resolver as single source, maintain distinct drafts and explain required settings only where relevant. |
| Queue | Per-item assignment controls are displayed but disabled in Session Game mode. | Shared queue UI is not capability-aware. | Hide module assignment, retain inclusion/order/filtering, preserve ordinary assignments in draft. |
| Saving | Existing createSessionCompletionRecorder coalesces saves; sandbox completes and disposes before/around callback. | Already correctly host-owned. | Reuse recorder and cleanup; do not create new write path. |

Source anchors (baseline): platform src/components/player/PracticeSetupModal.tsx (selection ~665–711, launch ~965–978); SessionGamePracticeView.tsx (finish/save ~63–89, sandbox ~115–125, results ~176–189); PracticePlayerView.tsx (results ~301–425); src/engine/runtime/sessionCompatibility.ts, sessionEligibility.ts, sessionController.ts (finish and messages ~125–178), preparedSessionSandbox.ts (complete/dispose), sessionStandaloneHost.ts (onComplete), src/components/ide/SessionLiveTestStage.tsx (onComplete and sample results); src/services/sessionCompletionRecorder.ts; src/types/study.ts. Game: study-session-games/boss-arena-3d/src/main.js, arena-presentation.js and arena-ux.js.

## 3. Before and after

Before: Configure sets → Standard layout/timer/checks → select game late → resolve incompatibility → launch → guest completion summary → host confirmation → host results.

After: Choose experience → choose study content → configure applicable rules → inspect queue and review → launch → game visual completion → host confirmation → official host results → save/review/library.

Guest completion must not imply official study success. A guardian can be visually resolved only when existing gameplay and host eligibility rules permit it. Early host finish, timeout and recovery can produce results without a study victory.

## 4. Architecture

```mermaid
flowchart TD
  A[Game-first setup wizard] --> B[Experience + separate drafts]
  B --> C[Capability and effective configuration resolver]
  C --> D[Queue compatibility and launch validation]
  D --> E{Experience}
  E -->|Standard| F[PracticePlayerView]
  E -->|Whole-session game| G[SessionGamePracticeView]
  G --> H[Prepared sandbox and trusted session controller]
  H <--> I[Untrusted game guest: input, visuals, requestFinish]
  H --> J[Host confirmation and immutable completion]
  F --> K[Host review model]
  J --> K
  K --> L[Shared official results presentation]
  J --> M[Existing completion recorder]
  M --> N[Local study repository]
  K --> O[IDE / standalone sample review adapters]
```

Trust boundary: only public session data and existing request messages cross the sandbox. The guest never receives hidden answer keys or the full host completion snapshot. The final review is built from trusted host attempts; samples never write study history. Standalone builds embed the host review logic offline; existing packaged HTML is immutable until rebuilt.

## 5. General and specific wizard UI

Four steps, with a short stepper, Back/Next, Cancel and final Start Study Session. Header stays compact; body scrolls, footer remains accessible. Use existing app-setup-overlay, app-setup-panel, holo-modal, holo-card, holo-input and Holo button classes. No large illustrations, unnecessary new dependencies, file names, or additional in-game header. Support 320px portrait, landscape and desktop. Use native radios/selects/checkboxes where useful, 44px touch targets, clear focus, announced step title and inline errors; no color-only validation.

### Step 1 — Choose study experience

- Two paths: Study Standard / per-item game modules; Whole-session game.
- Installed eligible Session Game choices show display name, description, supported item types and supported progression (Completion, Mastery, legacy Normal). Exclude adventure/independent modules; explain when none installed. A missing/uninstalled/invalid selection cannot advance.
- Do not block a valid game merely because the Standard draft is Paper Mode or its current queue has unsupported types. Show a compatibility preview if sets are known; actual queue decision is Step 2. Untrusted names/descriptions rendered as text.
- Selecting a game applies its declared progression default through the compatibility resolver (preserve current established Completion preference unless separately approved); Standard defaults and per-item assignments are retained separately.

### Step 2 — Choose study content

- Select one or more sets, Study Mode (Standard Practice, Mixed Practice, Flashcard Review, Review Incorrect, By Item Type, Custom), inclusion filters and optional shuffled order.
- Show included count, unsupported item-type count, actual incompatibility reasons. Give explicit actions to exclude incompatible items or change game; never silently remove study items.
- Use queueKey to preserve order, inclusion and per-item settings when sets change. Existing mode shortcuts operate predictably; switching experience must not erase draft settings. Empty queue blocks Next.

### Step 3 — Study rules

| Setting | Standard / per-item | Continuous Session Game | Explicit legacy Normal Session Game |
| --- | --- | --- | --- |
| How should Study Items appear? | One at a time or Paper Mode (existing restrictions) | Hidden; effective one_at_a_time | Hidden; effective one_at_a_time |
| Items per page | Only Paper Mode | Hidden; irrelevant neutral default | Hidden; irrelevant neutral default |
| Test duration | Existing Untimed/Timed + presets/custom | Hidden; untimed for new launches | Hidden; untimed for new launches |
| Item order / shuffle | Available | Available | Available |
| Answer checking | Existing choices | Required after_answering; short explanation, no irrelevant choice | Allowed by resolver; lock if continuous mode chosen |
| Show correct answer | Available | Available, projected by host | Available |
| Repeat incorrect | Existing repeat rounds | Completion: optional one review pass; Mastery: hidden/false, built-in repetition | Existing ordinary round option |
| Progression | Not shown | Allowed Completion/Mastery only; if single option show fixed text | Allowed declared modes only |
| Per-item module assignment | Available when compatible | Hidden; preserve draft, not used | Hidden; preserve draft, not used |

For Completion preserve current optional repeat-incorrect default behavior; Mastery always retries misses under existing attempt-limit policy. Do not confuse gameplay Hard difficulty with academic Mastery. Fixed settings should be communicated in a short relevant explanatory note, not a disabled full control. Proposed timer policy means no duration row in the final game summary. Standard timers remain untouched. No new difficulty configuration in host: game-specific settings stay inside the game.

### Step 4 — Review and launch

- Queue inspector: include/exclude, search, item-type filtering, reorder; Standard-only bulk/per-item game assignment. Revalidate after edits.
- Compact summary: selected experience/game, set and item count, study mode, order, progression/checking, answer visibility and applicable review policy. Show duration/layout only on Standard route.
- Start Study Session only when final effective config is valid. On missing project or changed assets/supported types, show actionable error and allow Back. Prevent double launch.
- On back/forward preserve all drafts; on close preserve existing modal lifecycle semantics; reopen with correct initial set IDs. Do not share stale state between launches.

Wireframe:
```text
Configure Study Session                         [Close]
1 Experience ── 2 Content ── 3 Rules ── 4 Review
-----------------------------------------------------
[ Study Standard / per-item ]  [ Session Game ]
  If game: [ Boss Arena 3D ] [Other installed game]
  Supports: applicable types and progression
-----------------------------------------------------
[Cancel]                                     [Next]

Rules (Boss Arena)
Progression        [Completion | Mastery]
Answer checking    Check after answering (required)
Order              [Original | Shuffle]
Show correct answer [ ]
Completion only: Repeat incorrect [ ]
-----------------------------------------------------
[Back]                                       [Next]
```

## 6. Host-owned finish and results design

### General logic

1. Retain the existing visual victory animation (including reduced-motion behavior); do not calculate academic scores in the game.
2. At the end of the animation, use current trusted state and the existing requestFinish(revision) call, once per victory. Set pending before sending; handle false/throw and revision changes. No automatic grading or save.
3. Host displays its existing Finish & Review confirmation. Accepted request uses current controller eligibility, message token/source/revision and lifecycle checks; host early-finish menu remains distinct and explicitly warns when incomplete.
4. On confirm, host completes once, stops timers, disposes iframe/asset URLs/listeners, exits immersive/native fullscreen as appropriate, creates immutable completion and displays official review. Record via existing recorder, expose saving/saved/error/retry and avoid double save.
5. On cancel, resume the mounted guest victory state and show one simple retry control (Continue to results / Finish & Review) with Exit via existing host path. Never re-open automatically in a loop; no full guest summary. If request fails because state is stale, allow explicit retry at latest revision. Menu/exit controls must remain accessible.
6. Host timeout, error recovery, early finish, legacy normal sessions and duplicate messages use existing trusted paths. No change to grade calculations or what counts as recordable.

### Specific platform result UI

Propose a composable host-only review model (summary, attempts, visibility policy, encounter metadata, finish reason, save status, review actions). Extract presentational React components from existing Standard and Session Game results, sharing Holo cards, responsive stats, per-item review list, appropriate score/flashcard labels, answer/explanation projection, empty states, save feedback and actions. Use existing summarizeSessionAttempts and projectAnswerFeedback; avoid recalculating a different grade. Preserve Standard-specific retry-missed and repeat rounds and Session Game-specific eligible/perfect/pass/attempt counts. Existing result order and answer visibility remain unchanged; game name is display metadata only.

- Practice: real results saved via existing recorder; Back to Library, Continue Review/Retry Missed only under existing applicable policy. Save error retains snapshot and retry.
- IDE Live Test: host review uses sample data, clearly labeled no study records saved; retain rerun/exit controls.
- Standalone: host-owned sample results and Play Again, no account history or actual library data. Reuse pure review model where compatible; use existing safe DOM rendering, not React dependency in standalone. Regenerate host bundle and new exports only during implementation; keep v1/v2/v3 import support.
- Legacy compiled guest: cannot erase its internal UI from a trusted host without rebuilding its code. Preserve finish protocol and allow legacy display until maintainer rebuild. Inventory maintained Session Games and generated starters; migrate owned sources, not arbitrary imported code.

## 7. Proposed implementation architecture and specific file plan

Proposed new modules (names provisional):
- src/engine/practiceSetupPolicy.ts: pure derive/normalize/validate function; discriminated experience and effective config; call existing sessionCompatibility/sessionEligibility. Split candidate readiness from queue validation rather than duplicating requirements parser. Keep strict manifest parsing.
- src/components/player/setup/: WizardStepper, ExperienceStep, ContentStep, RulesStep, ReviewStep; shared queue inspector, reusable choice components. PracticeSetupModal owns draft state + step navigation. Reuse gameRegistry queue helpers and current prop contract.
- src/components/player/SessionResultsView.tsx and pure result presentation model: render official review only; adapters supply explicit callbacks and save state. Standard result adapter preserves current behavior.
- Existing SessionGamePracticeView, PracticePlayerView, SessionLiveTestStage, sessionStandaloneHost and standalonePresentation: adopt model and adapters; retain persistence, host confirmation, sandbox lifecycle, fullscreen/fallback and synthetic sample constraints.
- Existing PracticeLaunchConfig in src/types/study.ts: prefer additive internal draft/effective types rather than breaking saved configs. Existing public launch shape stays compatible. Normalize at wizard boundary and verify new launch entry paths (including programmatic paths) consistently; legacy existing timed launches remain honored. Inventory callers before finalizing scope.
- Boss Arena main.js / arena-presentation.js / arena-ux.js: remove renderCompletionSummary and its import, replace with visual handoff + explicit retry; update in-game guide only where completion changes. Retain all recent UI, animation, Hard preset, repeating Aegis and offline assets. Audit other maintained game guests and starter templates for duplicate review.
- src/components/views/ManualView.tsx: update instructions for game-first wizard, applicable options, host review and legacy package behavior. Do not expose internal paths in the app.

```text
Wizard drafts -> derive capabilities -> normalize effective config
              -> validate included queue -> existing launch route
Guest local victory -> existing requestFinish -> host confirmation
                    -> controller completion -> review model
                    -> host UI + existing persistence adapter
```

## 8. Step-by-step delivery

### S01 — Baseline and contracts
Inventory all configuration callers, session game templates and maintained guests, existing results paths and persisted config assumptions. Confirm rules matrix and timer policy. Record baseline revisions and actual host/guest capability scope. No runtime changes. Acceptance: approved matrix and migration inventory.

### S02 — Effective configuration policy
Introduce pure resolver and separate Standard/game drafts. Resolve candidate readiness independent of layout/queue, then validate actual queue and normalized launch. Force only effective game layout one_at_a_time, neutral itemsPerPage, untimed (timerEnabled false, timerSeconds neutral valid default not used), allowed encounter/checking; Mastery repeatIncorrect false. Keep ordinary timer/layout values. Validate new launch at boundary and preserve legacy inputs. Acceptance: no incompatible hidden setting leaks; no silently removed items.

### S03 — Four-step setup
Extract composable components and wire navigation/focus, conditional controls and queue validation. Retain existing Holo design and responsive patterns. Review summary generated from effective config, not stale draft. Acceptance: choose game even after Paper Mode, switch back restores Standard; mobile keyboard/scroll and correct empty/error handling.

### S04 — Shared trusted result presentation
Extract pure review projection and shared host component, migrate Standard and SessionGamePracticeView. Preserve recorder, existing retry and save semantics, early finish/timeout labels and host confirmation. Migrate IDE sample and standalone host presentation with appropriate adapters, not shared persistence. Acceptance: trusted academic results appear once in each surface; sample never saved, real practice saved once, save retry works.

### S05 — Guest completion handoff and migration
Implement exactly-once automatic finish request after Boss Arena's visual victory, with explicit retry after cancellation/rejection and no guest grade summary. Use existing protocol; confirm host actually pauses/resumes and revision logic works across all surfaces. Migrate maintained Session Games/templates identified in S01. Acceptance: finish/cancel/retry, stale revision, early exit, unsupported host, reduced motion and no duplicate results. Older compiled artifacts supported until rebuilt.

### S06 — Manual, packaging and acceptance
Update in-app guide/manual. Review new standalone packaging and local engine bundle, no remote requests. Prepare rebuilt Arena sample and platform candidate only after approval; do not deploy automatically. Record evidence and blockers. Acceptance: all agreed matrix cases pass when testing authorized; physical touch/fullscreen and authenticated history separately verified.

## 9. Verification and acceptance matrix (planned, not executed)

- Policy: Standard Paper/one-item, mixed per-item modules, timed/untimed, after-answering/review-at-end; continuous both modes and single-mode manifests; missing requirements default; legacy normal/combined modes; invalid/missing/uninstalled game; unsupported types, asset-bearing and compiled records; empty/duplicate queue; switching paths restores settings; imported older timed config.
- Wizard: Back/Next, Cancel, reopen, selected-set changes, filters, reorder, explicit exclusions, shuffle, review edit, launch double-click guard; keyboard navigation/focus/Escape, 320x568 portrait, 390x844, 640x360 landscape, desktop, light/dark/reduced motion.
- Finish: eligible/noneligible guest request, exact token/source/revision enforcement, confirmation cancel/explicit retry, duplicate request, host early finish, timeout legacy, error recovery, iframe disposal, fullscreen exit/fallback, save success/error/retry, one record or no record as applicable; correct answer hidden/shown; flashcard completion distinct from graded accuracy; partial/incorrect repeat semantics; Completion/Mastery pass counts.
- Surfaces: Practice real history, IDE sample no records, standalone file offline with synthetic queue and replay; editable and compiled games, v1/v2/v3 imports, local assets, no answer-key leakage.
- Regression: original Standard and game menus, Hard, Aegis timing, camera and controls unchanged; Study Adventure/Independent launch unaffected. Do not recreate removed tests. Dedicated automated tests and CI removed at the user's request; future verification is manual unless explicitly authorized; physical device and authenticated acceptance cannot be claimed from source inspection.

## 10. Risks, rollout, rollback and definition of done

Risks: old compiled packages retain guest summary; host cancellation can re-trigger requests if latch incorrect; removing timers from UI must not silently change old sessions; exposing results in guest breaks trust; mixed Standard/result refactor may alter retry behavior; stale queue/module changes; standalone bundle size and file import compatibility. Mitigation: version-independent protocol, immutable snapshots, explicit path-based normalization, incremental commits, retain old artifact import and host recovery paths, check manual and compatibility matrix.

Rollout: policy/wizard → host presentation → guest changes → manual/export → authorized acceptance. Keep changes composable; no schema migration required under proposed policy. Separate commits and review diffs. Rollback by reverting each scoped implementation commit in reverse order, retaining old imports and records; do not revert persisted learner records or rewrite production history.

Definition of done: game chosen first; only relevant options visible and effective; Standard path retains features; trusted host confirmation and official review only for migrated guests; no duplicate academic result screen; reliable cancel/retry/save/cleanup; manual accurate; compatibility/acceptance evidence recorded. Release remains unverified until authorized manual checks and real-device acceptance.

## 11. Decisions for user verification

The plan chooses four steps, untimed newly configured Session Games (including legacy Normal), no new manifest field, reuse of existing platform visual design, and a host confirmation after the brief game victory animation. These are proposed choices, not implemented behavior. The old packages and timer-capable runtime remain compatible. If a future game needs a timer, decide an explicit metadata capability and migration separately.
