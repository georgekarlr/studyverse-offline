# Crystal Arena 3D — Study Session Edition: Implementation Plan

Status: approved design, implementation pending.
Target branch: main. Commit directly to main; no feature branches or unrelated merges.
Source baseline: 1fa821ed95dca0776f9e7ad8ce36df048e047a63 (working asset-first Standard Study Crystal Arena).
Source: standard-study-games/crystal-arena-3d/
Destination: study-session-games/crystal-arena-3d/

## 1. Scope, goals and constraints

Copy the entire working source folder into the destination, then modify only the copy. Keep the Standard Study Crystal Arena byte-for-byte unchanged. Do not modify Boss Arena, other games, or StudyVerse Offline. The new game must be independently installable, with local copies of its runtime assets and modules; no runtime imports from sibling games. Preserve the source's WebGL 1281 fix and asset-first renderer. No legacy compatibility path, no procedural geometry or runtime skeletal construction, and no arbitrary asset size target (actual host limits still apply). Make code composable, with a distinct game identity and no internal filenames in the application UI. Maintain a separate Crystal Arena Session user manual in the repository documentation directory; update it when user-facing logic changes, not for unchanged behavior.

Goals: all seven question types; persistent arena, camera and player; physical crystal-based answers; compatible session configuration support; host-authoritative evaluation and advancement; existing visual design; fully baked new assets, one logical object per asset.

## 2. Approved decisions

1. All seven question types: multiple choice, multiple select, matching, ordering, flashcard, fill in the blank, short answer (Question and Answer).
2. Persistent arena with question-specific objects and mechanics.
3. Question-specific hazard penalties.
4. Single crystal carrying capacity, automatic pickup.
5. Original passive golem behavior and five-hit sequence.
6. Separate Interact button, universal crystal holders for every question type; central Energy Crystal for progression.
7. Question-specific holder arrangements.
8. Retain original hazard behavior.
9. Adapt original Crystal Arena interface, not a new design system.
10. Adaptive arena, preserve valid player position.
11. Final golden Energy Crystal activation.
12. Baked Energy Crystal transformation between questions.
13. Question-specific automatic opening of reference modals.
14. Host-authoritative feedback and progression.
15. Unrestricted mobility and voluntary crystal return.
16. Automatic targeting with manual override.
17. Forward-only in-game navigation; respect mandatory host navigation.
18. Interactive carried-crystal indicator with return confirmation.

Latest refinement: the carried-crystal indicator is a small crystal-letter square, minimized like a skill button, never a full-width panel. Tap/click it to open the return confirmation.

## 3. Before and after

| System | Standard Study (unchanged) | Session copy |
|---|---|---|
| Lifecycle | One question | Entire session |
| Questions | Multiple Select | Seven types |
| Collection | Automatic core deposit | Pickup, carry, holder placement |
| Ownership | World/core | Golem/carried/holder |
| Controls | Attack/Dash/Blink | Add Interact and compact return square |
| Submission | Review selection | Central Energy Crystal |
| Layout | Fixed at startup | Adaptive resident environment variants |
| Renderer | One round | Persistent across questions |
| Feedback | Single-question submission | Host-configured session feedback |
| Completion | Submit selection | Golden Energy Crystal |
| Navigation | Standard module lifecycle | Forward-only, host-directed |

## 4. Architecture and responsibilities

```mermaid
flowchart TD
  H[StudyVerse host: public state, timer, grading, progression] --> A[Session adapter: validated revision-bound requests]
  A --> S[Persistent session controller]
  S --> Q[Question mode registry]
  Q --> M[MC / MS / Matching / Ordering]
  Q --> T[Flashcard / Fill Blank / Short Answer]
  M --> G[Shared gameplay systems]
  T --> G
  G --> O[Crystal ownership and holders]
  G --> L[Adaptive layout and mobility]
  G --> R[Targeting and recovery]
  S --> E[Energy Crystal and transition state]
  O --> V[Presentation snapshot]
  L --> V
  R --> V
  E --> V
  V --> P[Persistent asset-first renderer]
  V --> U[Original-style HUD and study modals]
  U --> S
  S --> A
```

Separate persistent session resources, replaceable encounter state, and host-owned study state. The session controller orchestrates rather than duplicates mechanics. Each question mode supplies object specifications, structural readiness, response serialization, recovery policy, reference/answer UI and introduction behavior. Shared systems own movement, attacks, crystal ownership, holder operations, targeting, layout and presentation. Do not expose private answer keys or queued items to gameplay; use only public host projection.

Suggested module organization (development paths only):
- src/main.js: renderSession(ctx), initialization and synchronous idempotent cleanup.
- src/session/: session-adapter.js, session-controller.js, session-progression.js, question-transition.js.
- src/questions/: mode-registry.js, multiple-choice.js, multiple-select.js, matching.js, ordering.js, flashcard.js, fill-blank.js, short-answer.js. Share a four-energy-holder strategy among the last three modes.
- src/gameplay/: crystal-ownership.js, crystal-holders.js, crystal-system.js, energy-crystal.js, interaction-targets.js; adapt arena-layout.js, player-mobility.js, arena-hazards.js, arena-recovery.js, golem-movement.js.
- src/rendering/: extend the copied asset loader, manifest, complete-object scene, GPU backend, animation playback and presentation clock rather than replacing the renderer.
- src/ui/: adapt controls, HUD, dialogs, preferences; add composable question references, input and official feedback components.
- The importable game folder contains only assets/, src/ and studyverse.game.json. The game remains self-contained at runtime. Keep the dedicated user guide and architecture notes in repository-level docs/, tests in tests/, and asset-authoring tools in tools/ to match StudyVerse Offline's Vanilla Session import restrictions.

## 5. Question-specific logic and layouts

Common loop: identify objects, defeat golem, automatically carry its crystal, interact with a holder, activate central Energy Crystal when structural requirements are met. All holders are within the wave boundary. Do not use gameplay readiness as a correctness indicator.

| Type | Golems | Holders / arrangement | Readiness | Submission |
|---|---|---|---|---|
| Multiple Choice | One per choice | One near center | One occupied | single_choice |
| Multiple Select | One per choice | One per choice, concentric positions | At least one occupied | multiple_select |
| Matching | One per source | One per destination, distributed labeled positions | Complete unique mapping | matching_pairs |
| Ordering | One per item | Numbered sequential positions | All positions occupied | sequence_order |
| Flashcard | Four | Four symmetric energy holders | Four occupied, card reviewed | flashcard |
| Fill in the Blank | Four | Four symmetric energy holders | Four occupied, valid input | exact_text |
| Short Answer | Four | Four symmetric energy holders | Four occupied, valid input | exact_text |

### Multiple Choice
Show the question and option identity reference automatically. Each option has its own golem and immutable answer ID. Defeat and collect, then deposit in the single holder. Retrieve or swap to change the choice; return a displaced crystal when needed. Central activation submits the one placed answer, not a carried or merely defeated answer.

### Multiple Select
Show question/options automatically. Holders are generic selection slots; identity of placed crystals determines selected choice IDs, not holder order. Select any nonempty set; retrieve unwanted selections, swap, or return. Keep IDs unique and deterministic in serialization.

### Matching
Show source and destination references automatically. Golems represent source IDs, destination holders represent right-side IDs; use Cargo Crane's identity placement principle, not its controls or renderer. Allow arbitrary structurally valid placements, including incorrect ones, and swaps. Require every source to be assigned once and each destination at most once. Support extra destinations if the host permits them; do not require filling more holders than sources. Map holder/crystal identities to {left,right} pairs. Shuffle/arrange public destination identities as needed without leaking correct matches through presentation.

### Ordering
Show item reference automatically. Golems represent item IDs, holders indicate sequence positions (1..N), not correct answers. Shuffle initial item presentation where appropriate so it cannot reveal the solution. Collect, deposit, retrieve or swap. Require every position filled and serialize in numbered holder order.

### Flashcard, Fill in the Blank, Short Answer
Four golems and four symmetric energy holders, no question-answer modal until all four are filled and central crystal activated. Energy IDs are local and are never graded. Flashcard uses Study Standard front/back reveal and reviewed action. Fill in the Blank uses the public prompt with correctly ordered input fields and available placeholders. Short Answer uses public prompt and text entry. Preserve drafts if the learner closes the unlocked modal; require host-compatible validation and explicit confirmation before submitting. No grading in the game. Question button can display instructions/progress before unlocking, not the locked study content.

### Response contracts
Confirm exact shapes with host types and existing Boss Arena reference before implementation:
- {kind:'single_choice',choiceId}
- {kind:'multiple_select',choiceIds}
- {kind:'matching_pairs',pairs:[{left,right}]}
- {kind:'sequence_order',order:[itemId,...]}
- {kind:'flashcard',reviewed:true}
- {kind:'exact_text',answers:[...]} (one text for Short Answer; ordered blanks for Fill in the Blank).
Submit only canonical host IDs/values, not coordinates, holder IDs, hit counts or local energy IDs.

## 6. Crystal ownership, input and targeting

The original crystal-system.js assumes world/core ownership and auto-deposits on fifth hit. Replace that assumption with an authoritative transactional store: one immutable identity, one owner at a time. Owner is original golem, player, or holder. A holder owns at most one crystal; player owns at most one. Rendering is a projection, not a second authority.

| Action | Result |
|---|---|
| Defeat golem while empty-handed | Crystal becomes carried |
| Interact empty holder while carrying | Deposit |
| Interact occupied holder empty-handed | Retrieve |
| Interact occupied holder while carrying | Atomic swap, displaced crystal becomes carried |
| Tap compact letter square and confirm | Return carried crystal to original golem |
| Cancel return | No mutation |
| Hazard contact | Apply active mode recovery policy |
| New acknowledged encounter | Dispose old ownership and target state |

No extra independently selectable crystal during transfer effects. Guard attacks and queued attacks so a fifth hit cannot create another carried crystal; proposed behavior is to allow non-final hits while carrying but block final pickup until hands are free. Verify the UX and make the restriction clear. Return re-forms only the original golem, with its original identity and spawn; preserve unrelated golem progress/holder assignments. Use a single transaction for swap/recovery. Clear invalid queued attacks and transfer effects on encounter replacement.

Preserve original movement speed (5.2), Dash (3-second cooldown, .22s travel), Blink (8-second cooldown, .32s effect), passive patrol/flee and five-hit combo. Carrying does not slow or disable skills.

Attack and Interact have independent target locks. Default nearest eligible target, manual tap/click override within range. Release when invalid/out of range, or on encounter change. Attack only golems; Interact only holders/central crystal. Proposed ranges: original attack 3.4, holder 1.8, central crystal 2.5 local arena units. Use projected hit testing with occlusion/overlap behavior appropriate to existing camera; avoid accidental target overrides by joystick or skill pointers. Preserve independent multi-touch pointers and keyboard/assistive activation. Choose nonconflicting new keyboard shortcuts after auditing existing bindings.

## 7. Hazard behavior and recovery

Retain original wave interval 8s, warning .85s, travel 2.2s; tower interval 3s, warning .65s; original orb motion and passive golem rules; START return, 1s protection and .18s stagger. Keep authoritative accepted study answers unaffected by hazards.

| Mode | Placed crystals | Carried crystal |
|---|---|---|
| Multiple Choice / Multiple Select | Reset to original golems | Return |
| Matching / Ordering | Preserve | Return |
| Flashcard / Fill Blank / Short Answer | Preserve filled energy holders | Return |

Partially hit world golems preserve progress. A returned carried/placed crystal restores its own golem; for energy modes, this means an unplaced carried crystal may need to be collected again, while already placed progress is preserved. Delegate recovery to the question policy instead of directly calling resetDeposits. Clear stale attack effects and protect against repeated contacts. Pause local simulation during modals, host pause, pending submissions and transformations; the host owns the study deadline and may continue counting during a local modal.

## 8. Persistent arena and adaptive layout

Current arena-layout.js and mobility capture the initial radius/START. Current rendering caches static commands and shadow projection for initial layout. Recreating those systems on every question would reset movement state and allocate unnecessary graphics resources.

Separate persistent player position, heading, camera, cooldowns, settings, session subscription, GPU geometry, pose palettes and audio from replaceable golems, holders, ownership, bounds, START, static placement, target locks and Energy Crystal state.

Add layout update to mobility (new radius/START), arena hazards (new tower/wave geometry), and renderer (new static commands, shadow matrix, culling bounds and invalidated shadow caches). Preserve player coordinates if valid and unobstructed; otherwise find nearest valid position with clearance for holders, tower and central crystal. Preserve heading/cooldowns, halt obsolete movement trajectories, release stale input. Snap presentation interpolation at relocation and encounter boundaries.

Choose layout using both holder and golem counts, object footprints, reachability, interaction distance and wave boundary. Multiple choice near-center holder; multiple select concentric; matching distributed; ordering sequential numbered; four energy holders symmetric. Avoid overlap between spawn, holder and player paths. Existing baked platform/ambient variants cover radii 11–20; verify actual required capacities including large sets (original supports 2–100 choices). Author larger complete variants offline if needed; no runtime procedural platform geometry. All required variants resident before gameplay. Reset or retire old in-flight hazard visuals at transformation boundary and update hazard positions without retaining invalid coordinates. Preserve hazard timing rules; exact phase continuity across layout changes is an implementation decision to verify.

## 9. Host session lifecycle and progression

Use the existing StudyVerse session API, not the Standard Study single-item SDK. Export renderSession(ctx), mount once into ctx.container, subscribe to public state (immediate delivery), return synchronous idempotent cleanup even during async loading. Dispose RAF, subscriptions, listeners, audio and GPU resources on exit; prevent late initialization from reviving disposed instances. Reuse lifecycle principles from Boss Arena without modifying it.

Manifest target: game_type study_session; name Crystal Arena 3D — Session; framework vanilla; entry src/main.js; all seven supported_types (flashcard, multiple_choice, multiple_select, fill_blank, short_answer, matching, ordering); session_requirements progressionPolicy any, allowedEncounterModes [standard, completion, mastery], defaultEncounterMode standard. No requiredCheckMode; confirm schema at implementation. Current host resolver may prefer completion when available despite the declared default; do not change host behavior to force a default.

| Configuration | Behavior |
|---|---|
| Standard / After Answering | Host feedback modal, then continue |
| Standard / Review at End | Acknowledgment, no correctness, then advance |
| Continuous Completion | Follow host canAdvance/eligible/repetition |
| Continuous Mastery | Follow host mastered/pending/pass/eligible |
| Time limit | Host authoritative deadline and results |
| Host pause/resume/exit | Respect public state and official workflow |
| Completion | Golden Energy Crystal requests Finish & Review |

Host limitations: Continuous Completion/Mastery require after_answering; Paper Mode is not supported by this session game. Support permitted combinations only. Do not independently grade, infer correct answers, schedule mastery, or write official records.

```mermaid
flowchart TD
  A[Mount and load resident assets] --> B[Receive current question]
  B --> C[Prepare encounter and optional reference modal]
  C --> D[Active gameplay]
  D --> E{Structural requirements met?}
  E -->|No| D
  E -->|Yes| F[Interact with Energy Crystal]
  F --> G{Modal-based type?}
  G -->|Yes| H[Study Standard response modal]
  G -->|No| I[Submit revision-bound response]
  H --> I
  I --> J[Await host acknowledgment]
  J -->|Rejected or timeout| D
  J -->|Accepted| K{Host-authorized immediate feedback?}
  K -->|Yes| L[Official feedback and Continue]
  K -->|No| M{Host permits final completion?}
  L --> M
  M -->|No| N[Request next and await acknowledgment]
  N --> O[Baked Energy Crystal transformation]
  O --> C
  M -->|Yes| P[Golden Energy Crystal]
  P --> Q[Request Finish and Review]
```

Use ctx.getState/subscribe, ctx.submit(answer,revision), ctx.next, ctx.requestFinish, ctx.requestExit as appropriate to actual API. No previous button. Respect host-mandated navigation and editing; reconstruct accepted response when required, but create fresh encounter for new scheduled attempt (including repeat of same item ID). Identify encounter using host item/index/pass and acknowledged progression, not revision alone. Timer-only/pause-only updates do not recreate objects. Lock submitted snapshot until acknowledgment, prevent double submission, reject stale revisions, reconcile latest host state before retry; do not duplicate accepted answers if acknowledgment arrives late. Retry/recover without losing unaccepted learner choices. Honor host navigation, timer expiry, mandatory completion and eligibility over local animations. Standard final completion should be distinguished from ordinary host permission to finish early. Continuous final completion follows host rules and eligibility; if early eligible but more work remains, follow permitted finish/continue policy, verify with host. Golden crystal stops hazards; no extra collection challenge.

Energy Crystal visual states: locked, ready, submitting, feedback, transforming, complete/golden. These signal workflow, never local correctness. Official feedback displayed only when permitted. Review at End must not leak correctness through labels, sounds, animation or tint.

Transition after acknowledged next: pause movement/actions/hazards, play baked central pulse, retire old objects, switch resident layout, introduce new golems/holders, update question UI, restore valid player position/camera/cooldowns. Reduced motion uses simplified baked transition. No forced cinematic camera. Open reference automatically for MC/MS/Matching/Ordering. Modal-based types remain locked until four filled holders.

## 10. Asset-first authoring and renderer integration

Reuse copied hero, golem, environment, ring/tower/wave, mobility, material, audio and effect packages. Preserve existing strict decode, RGBA32F palette texture allocation/validation, WebGL 1281 fix, instanced draws, quality presets and reduced-motion variants. Add complete logical object assets and offline-baked clips:

| Asset / owning package | Required authored content |
|---|---|
| Crystal holder | Complete geometry, empty/occupied/interaction states |
| Central Energy Crystal | Complete geometry, locked/ready/pending/transform/golden states |
| Answer/energy collectible | Complete geometry, carried float and transfer clips |
| Transfer presentation | Pickup/deposit/retrieve/return/swap baked effects, attached to owning packages where appropriate |
| Interaction indicator | Baked target/highlight presentation |
| Question transformation | Energy pulse and emergence/retirement clips |
| Environment variants | Complete larger platform/perimeter variants if required |
| UI artwork | Interact and compact letter-square treatment consistent with original |

One logical object per asset with baked geometry, poses, normal transforms and material presentation. No procedural geometry, runtime skeletal hierarchy, fixed-part mesh assembly or legacy fallback. Runtime selects/samples/interpolates authored clips, places whole objects, and renders dynamic identity labels. Keep authoritative ownership independent of animation completion. Use the existing offline authoring pipeline where practical; verify pinned source history and deterministic outputs. Extend manifest/loader to validate all mandatory packages before launch; optional audio remains optional. Check GPU limits and per-batch instance capacity for all modes; do not silently omit holders or crystals. Reuse GPU resources across layout changes; handle context loss and disposal using the session copy. Actual host limits must be validated (file count/size, bundle/archive size and GPU texture capacity), rather than imposing an arbitrary asset size goal.

## 11. General and specific UI design

Adapt the original Crystal Arena UI/CSS, including joystick, Attack, Dash, Blink, settings, question/help buttons, hazard timers, identity letters, hit counts, accessibility and graphics preferences. No new design system. Replace the former review/submit action with central activation, add Interact and compact progress. No Previous button. Keep labels legible, touch controls safe-area-aware, and no filename paths in user-visible errors. Host timer and progress reflect public state; no false correctness indicators.

Conceptual compact HUD and controls:

```text
 Question 3/20 · Matching          [?] [i] [settings]
 Wave 5s                       Fireball 2s
 Placed [A] [C]  2/4                       [ B ]
 ------------------------------------------------
                  Arena view
 ------------------------------------------------
                                              Dash Blink
 Joystick                              Interact  Attack
```

**Carried crystal return: required compact letter square, not full-width.** It is a fixed-size rounded square, like a minimized skill button, showing the crystal letter (e.g. B); approximate 40–44 CSS px, with sufficient accessible touch target, and shrink text for AA/AB rather than stretching. It occupies only a small slot within the existing HUD/control cluster. No large carrying card, banner, full-width bar or persistent return text. Show only when carrying. Tap/click (or keyboard accessible activation) opens a compact confirmation: Return Crystal B? Cancel / Return. On confirm restore only its original golem, clear carried identity, hide square. On cancel leave ownership unchanged. Accessible label identifies action and crystal. Disable while pending/transforming/host-paused and revalidate identity at confirmation to avoid stale actions. Use original modal visual styling. Keep placement strip independent, informational, and compact.

Question reference modal for MC/MS/Matching/Ordering: public prompt plus identity reference, no direct answer input bypassing arena; reopen through Question. For Flashcard/Short Answer/Fill Blank: Study Standard-style modal after unlock; preserve prompt, input behavior and reveal/validation. Feedback modal uses only host feedback, correct-answer display/explanation where authorized. Pause local gameplay while modal is open, restore focus/controls on close. Support keyboard/touch and reduced motion. Prevent double activation.

## 12. Specific causes and solutions

| Cause in original copy | Specific solution |
|---|---|
| Single-item SDK mount | Persistent renderSession entry and lifecycle |
| world/core ownership and auto-deposit | Transactional golem/carried/holder store |
| No holder mechanics | Shared holder system and complete baked assets |
| Fixed initial mobility radius/START | Mutable validated layout, preserve state |
| Static scene/shadow projection tied to layout | Rebuild placement commands and invalidate shadows only |
| Recovery directly resets all deposits | Mode-specific recovery callback |
| Attack-only targeting | Independent interact lock and manual override |
| Multiple Select-specific review HUD | Mode-aware compact HUD and central crystal action |
| No carry control | Small fixed letter-square return confirmation |
| No session revision acknowledgment | Pending-state lock, host reconciliation, idempotent cleanup |
| Repeated item may share ID | Distinguish attempt by host progression/acknowledgment |
| Larger holder counts | Capacity-aware spatial solver and baked radius variants |
| Host module compiler named-export limitations | Individual named exports, avoid unsupported transforms, test actual host compilation |
| Prior WebGL 1281 | Preserve palette dimension guard and validated upload paths |

## 13. Step-by-step implementation

### Phase 1 — Isolation and baseline
- [ ] Confirm main HEAD and source tree; record source commit and subtree hash.
- [ ] Copy entire source folder to destination; compare initial copied blobs.
- [ ] Assign separate session manifest and identity.
- [ ] Confirm original Standard Study Crystal Arena and all unrelated files unchanged.

### Phase 2 — Session lifecycle
- [ ] Inspect actual host manifest schema, public item projection, response normalization, revision and finish/next rules.
- [ ] Implement adapter, persistent mount, async-init cancellation, synchronous cleanup.
- [ ] Implement host state subscriptions, pending requests, feedback/next/finish/exit, timeout and recovery.
- [ ] Test fake host and actual host compiler integration early.

### Phase 3 — Shared gameplay
- [ ] Build ownership invariants, pickup/deposit/retrieve/swap/return transactions.
- [ ] Extend attack combo guard, retain passive golems and mobility.
- [ ] Build holders, independent Interact targeting and central readiness.
- [ ] Test conservation of identities and stale/queued input.

### Phase 4 — All question modes
- [ ] Implement MC and MS using shared selection strategy.
- [ ] Implement Matching and Ordering, labeled/numbered holder rules.
- [ ] Implement shared four-energy-holder strategy and three Study Standard input modes.
- [ ] Implement public-only references and canonical serializers; test against host normalization.

### Phase 5 — Adaptive arena and hazards
- [ ] Capacity-aware layout, holder clearance, spawn reachability and wave boundaries.
- [ ] Update player mobility radius/START, preserve valid position and cooldowns.
- [ ] Apply mode-specific recovery policy, pause and resize hazard handling.
- [ ] Test small-to-large-to-small transitions, obstructed relocation and same-item repeats.

### Phase 6 — Offline assets
- [ ] Author complete holder and central Energy Crystal packages.
- [ ] Bake carry, pickup, placement, retrieval, swap, return, transformation and golden completion clips.
- [ ] Extend environment variants if required; author reduced-motion alternatives.
- [ ] Validate manifest, decoding, deterministic assets, host resource limits.

### Phase 7 — Renderer
- [ ] Extend complete-object draw commands, holder/crystal identity presentation and baked animation sampling.
- [ ] Keep all required GPU resources resident, update static placement, shadow/culling bounds.
- [ ] Prevent duplicate visible crystals and stale interpolations.
- [ ] Test graphics quality, palette limits, context recovery and disposal.

### Phase 8 — UI and progression presentation
- [ ] Add Interact and compact letter-square return action; retain original styles.
- [ ] Adapt progress/target/holder indicators and question/help/settings.
- [ ] Implement references, locked question input modals, official feedback.
- [ ] Implement acknowledged transformation and golden final activation; reduced-motion handling.
- [ ] Test multi-touch, keyboard focus, screen reader labels and small-screen layout.

### Phase 9 — Verification, documentation and direct-main delivery
- [ ] Run structural, unit, integration and graphics tests.
- [ ] Test all permitted session configurations and all seven types.
- [ ] Verify real host compiler and actual WebGL startup, transitions and gameplay where available.
- [ ] Create new game user manual and asset/session architecture notes, documenting all changed behavior; leave original manual untouched.
- [ ] Confirm diff allowlist (new session folder and this plan only), no source game or host modifications.
- [ ] Commit directly to main and verify final branch contents; report unverified real-device tests explicitly.

## 14. Regression and acceptance criteria

Gameplay: one crystal identity and owner at all times; one carried crystal; single choice replacement; multiple select add/remove; matching one-to-one mapping and swaps; ordering exact positions; four-energy unlock cannot be bypassed; return restores only relevant golem; mode-specific hazard recovery; no stale target or queued action after transition; no incorrectly forced relocation; original movement cooldowns preserved.

Session: test 7 types x 4 configurations (Standard After Answering, Standard Review at End, Continuous Completion, Continuous Mastery) as 28 baseline candidates, subject to actual host compatibility for each type. Also mixed sessions, repeated same item, early/late acknowledgment, rejection, timeout, revision changes, pause/resume, deadline, host navigation/reopened answers, final completion, exit during load, and repeated cleanup. No independent grading or correctness leakage; no duplicate submission. Official host response and state authoritative.

Graphics: verify actual hosted module compilation, real WebGL shader startup and palette allocation, baked asset integrity, deterministic authoring, repeated question transitions without GPU resource growth or reload, no duplicate crystal visuals, high-count layouts, all quality presets, reduced motion, context recovery, mobile and desktop frame pacing. Structural/mocked tests do not substitute for real-device tests.

Isolation: original standard-study-games/crystal-arena-3d subtree hash unchanged; Boss Arena and other game subtrees unchanged; StudyVerse Offline unchanged. All implementation changes confined to new session folder (and plan updates as necessary). No feature branch.

## 15. Implementation details to validate

Exact animation durations, final holder spacing and range tuning, keyboard bindings, actual host manifest defaults and supported item sizes, instance capacities, extra baked radii, hazard phase behavior on resize, mandatory host finish/navigation behavior, and real mobile performance remain to be verified. Proposed module names, 40–44px square size, generic MS slots, non-final attack allowance while carrying and detailed recovery/transition edge handling are implementation defaults, not separately approved new gameplay decisions. Preserve the approved design and report any necessary departures. No game code is implemented by this planning document.
