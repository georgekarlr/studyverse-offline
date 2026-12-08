# StudyVerse Offline — Full Implementation Plan

**Final status (2026-12-08): CLOSED — P01–P09 including P07A implemented and accepted for roadmap closure with explicit owner deferrals.** See [final acceptance](docs/P09_RELEASE_ACCEPTANCE.md), [release matrix](docs/P09_RELEASE_MATRIX.md), and [progress](IMPLEMENTATION_PROGRESS.md). This document retains the original scope and acceptance criteria as historical requirements; it is not a claim that deferred checks passed. No active roadmap phase remains. New requests are separate maintenance/enhancements.

Status: approved design direction; implementation is tracked separately. Baseline: main at 15d3ff515c6a596160a4043e351b32325ebeba6a (sidebar merge, PR #4).

## 1. Planning workflow and document authority

| Document | Responsibility | Update rule |
|---|---|---|
| [FULL_IMPLEMENTATION_PLAN.md](FULL_IMPLEMENTATION_PLAN.md) | Complete product scope, architecture, constraints, phase dependencies and acceptance criteria | Change only when scope, architecture or an approved decision changes |
| [CURRENT_IMPLEMENTATION_PLAN.md](CURRENT_IMPLEMENTATION_PLAN.md) | One active phase: exact cause, solution, UI, code touchpoints, migration, tests and implementation sequence | Replace in full when advancing to another phase; never use as historical log |
| [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md) | Durable implementation history, current phase, decisions, verification and unresolved blockers | Append evidence and update status after each implementation; do not erase history |

**When preparing the next current implementation plan:** read only the full plan and progress document as planning inputs; choose the first unaccepted dependency-ready phase recorded in progress. Replace the entire current plan with that phase's specific plan. Do not carry forward the old current plan as a source of requirements. Record scope changes in this full plan first; transfer completed work, decisions, test evidence and blockers to progress before replacing the current plan. Actual source-code inspection is still required before executing a plan, and can refine file/line details in the current plan. Do not infer that a proposed or merged feature has passed testing.

The existing IMPLEMENTATION_PLAN.md is retained as historical project documentation, not an authority for this expansion. Existing docs/UNIVERSAL_GAME_RENDERER.md, docs/SIDEBAR_NAVIGATION.md, README and user manuals describe legacy contracts or actual behavior; use them to verify implementation, not to reintroduce superseded scope.

## 2. Goals and fixed decisions

- Extend the existing React/TypeScript/Tailwind/Vite application, HoloSpace design, SQLite/IndexedDB persistence and sandboxed browser runtime. Do not rebuild the app or add a separate studio.
- Keep the existing Game Module IDE, code editor, file explorer, GitHub import/pull/push, AI Prompt Guide, local compiler, Live Test, device previews, diagnostics, native runnable-app import/export and installation workflows.
- Introduce four dedicated integration types; game type is independent of genre, framework, rendering engine and source origin.
- One shared editor, one game library/installation infrastructure, one sandboxed rendering foundation and dedicated adapters for integration-specific behavior.
- All games must be playable offline after local preparation. No connectivity selector or new online gameplay services. Preserve existing first sign-in/membership verification and existing explicitly online operations such as GitHub import.
- Preserve all current 2D runtimes; add verified WebGL, Three.js and Babylon.js support incrementally. Load engines and binary assets only when required. Other engines are not initial commitments.
- Use native browser files. Do not require a new proprietary package, signed game manifest, game encryption or separate compilation server. Preserve existing runnable HTML and portable-format compatibility; do not reinterpret old formats or remove their import paths.
- Production delivery is a web frontend hosted on Cloudflare Pages: build static assets into dist; do not add or deploy a separate backend for this expansion. Preserve existing account/membership and GitHub integration paths, including existing Pages Functions, unless separately directed. Web hosting does not remove the agreed offline PWA/gameplay capability.
- No new marketplace/distribution/storage-provider/DRM/purchase/entitlement infrastructure in this plan. No multiplayer, cloud saves, leaderboards or online gameplay. Future networking may be designed separately if explicitly requested; do not add placeholders now.
- Treat portrait and landscape as first-class modes of the entire platform and every supported game integration, not merely IDE device presets. The application must reflow on live rotation; all game adapters must offer a viewport-filling immersive stage comparable to existing Standard Module Gaming. Use capability-aware native fullscreen and a CSS immersive fallback; preserve runtime instance, timers, answers, study records and saves across orientation/fullscreen changes. Do not force orientation lock, add rotate-to-play blockers or rotate the entire application with CSS.
- Preserve existing study records, account isolation, module IDs, backups, grading, timing, offline behavior and renderer performance. No filename as an app title, navigation label or game display name; keep filenames in the existing file explorer, import controls and relevant developer diagnostics only.

## 3. Existing baseline and gaps

| Current behavior | Required outcome |
|---|---|
| Sidebar merged; Games → Standard Study Games only | Responsive sidebar remains; enable each category only when its adapter and UI are usable |
| One GameModuleRecord and single-item custom game contract | Stable game-type discriminator and registry; compatibility policies specific to each type |
| Existing editor initializes one supported item type | Same editor with category context and type-specific configuration/test data |
| Existing framework compiler and multi-file text bundler | Legacy path unchanged; browser-ready native multi-file assets and local 3D runtime |
| Existing game host remounts per item where intended | Session and adventure adapters preserve the appropriate instance |
| Study queue assigns installed modules per item | Only Standard modules eligible; session games selected at session level |
| Existing SQLite module metadata and backups | Additive migration, legacy restore compatibility, safe isolated game saves and binary storage |
| Existing practice results and legacy game score tables | Dedicated save lifecycle for new games; host still owns official learning records |
| Existing responsive sidebar, portrait/landscape IDE presets and immersive Standard custom-module host; Session and Adventure player stages still use minimum-height clamped cards | Whole-platform portrait/landscape reflow plus shared immersive, safe-area-aware game presentation; real rotation/fullscreen continuity and short-landscape controls, not merely static device emulation |

Existing supported Study Item types: Flashcard, Multiple Choice, Multiple Select, Question and Answer, Fill in the Blank, Matching and Ordering. Math Numeric and Connect Dots are retired and must remain recoverable through existing archival/backup behavior, not reactivated.

## 4. Integration types and policies

Proposed stable identifiers (use the same IDs in all layers, not display labels):

| ID | User-facing name | Integration | Launch |
|---|---|---|---|
| standard_study | Standard Study Games | Single-item alternative to Study Standard; existing custom games support one active type; built-in Standard supports all seven | Item assignment in practice setup |
| study_session | Study Session Games | Replaces the session UI; one persistent instance across the configured queue; host-owned navigation, timer, answers, completion | Session-level choice in practice setup |
| study_adventure | Study Adventure / RPG | Persistent game world with selected local Study Sets, host-issued study activities and verified learning reward events | Game library Play/Continue; optional study selection |
| independent | Independent Games | No Study Set, question, answer or official learning-record access; optional persistent world | Game library Play/Continue |

The IDs and minimum policies are architectural decisions; exact session/adventure event schemas are designed in their respective current plans. A project has one integration type; genre and framework are not integration types. Initially prevent changing a saved project's type in place; a later explicit conversion workflow can be proposed if needed.

Host grading is authoritative. Only learner-visible study payloads cross the sandbox boundary; no answer keys, privileged database handles or auth secrets. Review at End must not leak correctness through feedback, rewards, timings or equivalent signals before release. After Answering may disclose permitted feedback. Independent games never write study attempts. Rewards in adventure games are host-issued, replay-safe and separate from official scores. Any unknown/unregistered type fails closed, not silently reclassified.

## 5. General architecture

```mermaid
flowchart TD
  A[Existing AppShell and Games navigation] --> B[Game type registry]
  B --> C[Shared GameModulesIdeView and library]
  C --> D[Shared source import / native runnable import]
  C --> E[Type-specific Live Test context]
  D --> F[Validate and prepare locally]
  F --> G[Installation manager]
  G --> H[Launch dispatcher]
  E --> H
  H --> I[Standard adapter]
  H --> J[Session adapter]
  H --> K[Adventure adapter]
  H --> L[Independent adapter]
  I --> M[Shared sandboxed renderer]
  J --> M
  K --> M
  L --> M
  M --> N[Local 2D or 3D runtime]
  I --> O[Host evaluator / practice services]
  J --> O
  K --> O
  K --> P[Scoped game save service]
  L --> P
  G --> Q[SQLite metadata and local asset storage]
  P --> Q
```

### Specific responsibility boundaries

- Registry is pure metadata/capability policy; avoid importing UI or heavyweight engine dependencies into it. An adapter's readiness controls launch and navigation. Do not introduce fake runtime implementations.
- AppShell owns navigation visibility and selected category; the existing workspace owns routes and study state. Sidebar resizing must not remount a preview/game or reset a timer. Protect unsaved edits when deliberately changing project/category.
- Shared IDE owns editing, import, diagnostics and test UI; adapter provides configuration, starter template, prompt guide, sample context and runtime capability definitions.
- Runtime preparation distinguishes editable source (compile locally as needed) from browser-ready runnable files (validate and load without recompiling). Legacy runtime and portable import remain intact.
- Sandbox owns execution and isolation. Host mediates versioned messages, instance identity, schema validation and least-privilege capabilities; no unrestricted network, storage or database bridge. Keep frame loops independent of host state updates. Review CSP, asset resolution and origin isolation for new native runtimes.
- Installation and save services handle local state transitions, atomicity, quota/limits, recovery and account scoping. No direct untrusted game access to app origin storage. Keep saves separate from learning records; test mode uses disposable saves.
- Preserve existing legacy metadata and export format where possible; extend/version only when actual new behavior requires it. Legacy backups without type map to Standard; explicit unknown types rejected rather than silently dropped. Do not add unused services or tables.

## 6. General UI and specific target behavior

Adapt existing HoloSpace colors, surface tokens, gradients, type, Lucide icons, rounded cards, light/dark modes, focus styles and accessibility. No wholesale visual redesign. Sidebar desktop 240px expanded, 64px collapsed, hidden takes no space; below current xl breakpoint drawer. Existing header retains account/app install. Study focus keeps existing session controls.

```text
Dashboard
Library
Games (expandable)
  Standard Study Games
  Study Session Games
  Study Adventure / RPG
  Independent Games
Manual
Settings
```

Each enabled category opens the same shared Games workspace (category-specific list and editor context), not a new IDE. Use breadcrumb Games / category, category heading, existing Installed Modules and Game Module IDE tabs or category-appropriate equivalents. Existing Standard flow should remain familiar. Keep Create/Import, source vs runnable distinctions, preview and install actions; installed runnable artifacts remain noneditable when they have no source. No additional generic connectivity controls. Do not show unsupported framework options or unfinished play routes. Future categories appear only after their phase meets launch/authoring readiness.

| Category | Editor configuration | Live Test | Installed launch |
|---|---|---|---|
| Standard | Current framework and single Study Item type | Existing sample or permitted local item | Per-item selection |
| Session | Framework, supported active item types, session capabilities | Disposable queue and session state, both grading modes | Practice setup session game choice |
| Adventure | Framework, supported types, local study integration, save contract | Sample world/activities/rewards and temporary saves | Library Play/Continue, study set selection where needed |
| Independent | Framework and optional save capabilities; no study fields | Disposable game state without Study Sets | Library Play/Continue |

Use in-app labels and display names, not filenames. Existing file explorer may show actual file paths as developer tools. New UI must support keyboard, touch, screen reader naming, visible focus, responsive layout, safe-area handling and reduced motion.

## 7. Phase roadmap (ordered dependencies)

| Phase | Scope and implementation approach | Exit criteria |
|---|---|---|
| P01 Sidebar | AppShell, shared nav, mobile dialog, preferences, documentation | Merged PR #4; full build/browser/regression verification still required |
| P02 Game type registry | Stable IDs, capabilities, additive SQLite migration, backups, Standard-only compatibility gates | Legacy metadata intact, unknown types rejected, existing imports and practice pass tests; only Standard enabled |
| P03 Shared IDE adaptation | Category context, category-specific configuration policies, filtered lists, composable editor pieces, templates/test context interface | Standard workflow unchanged; category changes guarded against data loss; ready adapters can plug in without duplicated editor |
| P04 Universal runtime foundation | Shared sandbox lifecycle, capability-validated message bridge, native runnable loader, preserve legacy renderer path | Legacy rendering and grading parity; malicious/invalid messages rejected; no reset on layout changes; offline runtime tests |
| P05 3D engines and binary assets | Native WebGL then Three.js/Babylon.js, lazy local dependencies, local binary asset resolver, quotas, offline install/recovery | Small offline test games for each engine, no mandatory external requests, memory/GPU cleanup, no legacy performance regression |
| P06 Study Session Games | Continuous session instance, host queue/timer/navigation/answer lifecycle, IDE test context, installed session selection | Both grading modes, no correctness leaks, one instance across items, completion recorded once; enable category |
| P07 Study Adventure / RPG | Local save service (shared with P08), study activity selection, validated and replay-safe reward events, progression, Play/Continue | Save/reload/backup round trip, test isolation, reward timing and host grading; enable category |
| P07A Platform orientation and immersive game rendering | Cross-platform portrait/landscape layout hardening, shared fullscreen presentation and viewport contracts for Standard, Session, Adventure, Live Test and standalone games; Independent consumes this foundation in P08 | Both orientations work throughout real app routes; game stage fills available viewport with native fullscreen when supported and CSS fallback; live rotation/fullscreen preserves active runtime and host state; browser matrix plus recorded physical-device acceptance or explicit P07A-specific deferral |
| P08 Independent Games | Study-free adapter, independent game launch and saves, shared editor configuration | Works with empty Study Library, no study privileges, save/reload and offline verification; enable category |
| P09 Unified installation and release validation | Cross-type import/install/update/uninstall, native runnable exports, backup/recovery, consistent UI and full regression/performance checks | All supported types and runtimes install, test and play offline, no data loss, accessibility/device checks, documentation accurate |

P02–P09 must not be implemented all at once. P07A is an explicit cross-cutting prerequisite inserted after verified P07 and before P08; it does not renumber existing phases. P08 must adopt the verified orientation/immersive foundation and P09 must rerun its cross-category acceptance matrix including Independent. Every phase includes its own verification and manual updates for changed actual behavior; P09 is cross-feature hardening, not a substitute for earlier checks. Build the earliest dependency-ready phase; resolve recorded blockers first.

## 7A. P07A — Whole-platform portrait/landscape and fullscreen game presentation

**Scope decision (2026-12-04):** the owner requests complete landscape and portrait support for the whole application, including Study Standard, Study Sessions, Games and all game rendering, with immersive fullscreen comparable to existing Module Gaming. Portrait is an equally supported mode, not a fallback. Landscape is the prioritized suspected coverage gap, not an assertion that all other functionality is verified. This phase follows P07 release closure and precedes P08. The prior P06/P07 manual deferrals do not waive P07A acceptance.

### Goals and specific causes / solutions

Source inspection at f191ec3 is a planning baseline, not a reproduced browser defect. Reinspect current source and measure actual clipping/overflow before making fixes; preserve behavior that already works.

| Area / observed baseline | Before / specific cause | After / specific solution |
|---|---|---|
| Full application: index.html, manifest, App.tsx, AppShell.tsx, index.css | Viewport is width=device-width; manifest standalone without an orientation restriction; shell mixes min-h-screen, width-based sidebar breakpoint and dynamic viewport heights. Short wide screens, browser chrome, keyboard and notches need explicit verification. | Reusable viewport/safe-area layout primitives; dynamic available height with fallback, min-width/min-height zero where necessary, width AND height/content-driven reflow, reachable scroll regions and navigation. Adopt viewport-fit=cover only with verified safe-area handling. No forced manifest orientation; portrait and landscape allowed in browser and installed PWA. |
| Study Standard: PracticePlayerView.tsx, ItemPlayer.tsx, PracticeSetupModal.tsx | Standard built-in question/paper flows use ordinary document layout; custom per-item games already have ImmersiveGameHost. Short landscape may crowd instructions, choices, matching/ordering controls, timer, feedback and action bars; not yet proven on all types. | Adaptive one-/two-pane layouts where space permits, scroll question/answer content without hiding controls; compact reachable session actions; preserve paper mode and all seven item types. Keep existing immersive custom-module behavior, including per-item intentional remounts only. |
| SessionGamePracticeView.tsx | Game host height clamp(380px,58dvh,560px), plus controls; on a 390px-high viewport a 380px minimum leaves little or no room for surrounding controls. | Shared full-viewport game shell, compact floating/overlay host controls, native fullscreen and CSS fallback; keep one session iframe and queue/timer/drafts across rotation, fullscreen, overlays and Previous/Next. |
| AdventurePlayView.tsx, AdventureLaunchModal.tsx | World stage height clamp(420px,65dvh,680px) exceeds a 390px-high viewport before headers; fixed activity/exit/reward dialogs need short-height and fullscreen containment checks. | Full-viewport world with overlay Study Activity, Save, Save & Exit and Exit; keep same guest world when rotating/opening activities, preserve save revisions, pending rewards and exact official history. Keep optional study setup reachable in both orientations. |
| Games/IDE: gameViewport.ts, LiveTestWindow.tsx, LiveTestViewportControls.tsx, SessionLiveTest.tsx, AdventureLiveTest.tsx, GameModulesIdeView.tsx | Existing portrait/landscape presets, rotation controls and Standard native fullscreen; Session/Adventure expanded preview retains fixed height/toolbar calculations. Device preview is not proof of actual app rotation or full-viewport gameplay. | Reuse one presentation controller for dock/window/expand/immersive/native fullscreen while keeping the same mounted preview host. Available-space mode fills viewport; explicit device presets retain simulated aspect/dimensions and can rotate independently of physical device. Accessible compact tools/console and return-to-editor controls; preserve dirty draft and preview lifecycle. |
| Source, compiled imports, downloaded runnable HTML and local 2D/3D runtimes | Standard has viewport/safe-area bridge; Session/Adventure have separate persistent runtime protocols and standalone hosts. Responsive support of arbitrary authored content is not guaranteed by iframe size alone. | Shared bounded viewport presentation contract or compatible adapter-specific resize mechanism; actual guest dimensions update on rotation/fullscreen. Responsive starter code, canvas/WebGL drawing buffer/camera aspect and touch/pointer coordinates resize correctly; source/compiled/standalone parity. Preserve artifact versions and compatibility; no arbitrary guest code rewrite or new privilege. |
| Dashboard, Library/editor, Games libraries, Manual, Settings, account/access/membership, confirmations, import/export/restore and results | Mixed width breakpoints, long forms and fixed-height content; complete short-landscape coverage not established. | Route-by-route height/width audit, compact header/sidebar/drawer, fluid grid/list/forms, scrollable modal body and reachable footer, long text wrapping, keyboard-safe inputs and focus restoration. No blanket clipping or horizontal page scroll; intentional editor/preview canvas scrolling only. |

### General logic and architectural boundaries

- Extend existing HoloSpace design rather than replacing it. Maintain theme, typography, iconography, spacing and component hierarchy; portrait keeps comfortable vertical flow, wide landscape uses available columns only if content remains readable. On short screens navigation becomes compact/drawer; no mandatory desktop sidebar merely because the phone is wide.
- Compose a reusable responsive application shell/layout primitive and an immersive game presentation primitive (extract reusable presentation from ImmersiveGameHost; retain Standard grading/navigation logic in its adapter). Keep viewport measurement and fullscreen lifecycle separate from session/game logic, shared by adapters where compatible. Use CSS layout first and bounded ResizeObserver/visualViewport/window resize/fullscreenchange handling as needed; clean up observers/listeners. Avoid orientation-based React keys, duplicated iframe trees, recompile/remount or database writes on resize; coalesce unchanged geometry, no per-frame host traffic.
- Game stage fills actual available width and height with no outer card margins, reserved page header/footer or fixed minimum taller than viewport in immersive play. Normal browser/PWA immersive mode works without Fullscreen API. Native fullscreen is user-initiated on a trusted host root containing iframe AND trusted overlays, never an untrusted guest permission. If API is absent, rejected or exited, CSS immersive presentation remains usable; no claim that every browser can hide OS/browser chrome. Do not automatically request orientation lock, force landscape/portrait, use CSS 90-degree rotation, or disable pinch zoom. Preserve visible Exit/return control and Escape/back behavior; scroll locking applies only while immersive and restores prior app scroll/focus on exit.
- Keep safe-area insets, actual visual viewport, dynamic browser chrome and soft keyboard in view; fullscreen overlays/dialogs belong inside the fullscreen root and remain scrollable with reachable primary/cancel controls. Game canvas/background may extend edge-to-edge; controls/interactive areas respect safe areas. No stretched aspect ratios: responsive starters reflow, fixed-aspect legacy content may letterbox within a full-size host rather than crop or distort. Distinguish host fullscreen capability from individual third-party game layout; no promise arbitrary fixed-size imported code becomes responsive.
- Treat CSS width/height, device pixel ratio, safe-area and optional orientation labels as presentation only. If adding versioned messages, validate finite bounded values, source/token/instance and existing protocol boundaries; guest cannot control host fullscreen, grading, timers, storage, identity or privileges. Existing iframe isolation/CSP and no-answer-key guarantees remain. Canvas2D/WebGL/Three.js/Babylon.js update resolution, aspect/camera and input mapping without recreating world solely for rotation; only verified category/engine combinations are offered. No new engines or separate dependencies required.
- Host controllers keep authoritative queue/timer/answers, completion, world and receipts separate from presentation. Rotation, viewport shrink/expand and fullscreen enter/exit do not restart timers, discard draft input, submit an answer, duplicate attempts/receipts, alter saved revisions or replace active iframe. Only deliberate retry, next item where Standard contract calls for it, project replacement, launch/exit and explicit reset change lifecycle. Preserve offline behavior and PWA precache.

```mermaid
flowchart TD
  V[Viewport and safe area signals] --> P[Shared responsive presentation primitives]
  P --> A[AppShell and route layouts]
  P --> F[Immersive host root and fullscreen controller]
  P --> I[Shared IDE preview presentation]
  F --> S[Standard per-item adapter]
  F --> J[Session adapter]
  F --> K[Adventure adapter]
  F --> N[Independent adapter in P08]
  I --> R[Existing sandbox lifecycle and viewport bridge]
  S --> R
  J --> R
  K --> R
  N --> R
  R --> G[Responsive guest canvas DOM or local 3D]
  S --> H[Trusted host grading and timer]
  J --> H
  K --> H
  K --> D[Scoped durable save and receipt service]
  N --> D
```

### Specific UI and behavior requirements

| Surface | Portrait | Landscape / short-height | Fullscreen and continuity |
|---|---|---|---|
| Platform shell / Dashboard / Library / Games / Manual / Settings / account | Vertical reading flow, drawer and accessible forms | Fluid columns when useful; compact header/drawer based on height and width; no page-level clipping | Browser and standalone PWA reflow without losing navigation, draft, selections or scroll unexpectedly |
| Study Standard built-in, paper and results | Stacked prompt and response, accessible next/finish | Use side-by-side prompt/answer or compact stacked layout based on content; scroll long matching/ordering/feedback; timer and navigation reachable | Native game fullscreen is not required for ordinary non-game forms; preserve Study Standard focus mode, answer, grading and timer |
| Standard custom module, Session, Adventure, future Independent | Edge-to-edge stage with compact safe-area controls | Edge-to-edge stage uses actual width/height; compact floating menu/overlays rather than tall permanent header | Explicit fullscreen/exit affordance plus CSS immersive fallback; host controls/feedback, timer, cancel, save, finish remain accessible; no unintended remount |
| Setup, study activity, confirmations, grading and rewards | Single-column form and scrollable content | Height-aware modal/drawer, optional two columns; body scrolls, footer reachable without dragging page | In fullscreen, dialogs are descendants of trusted root, trap/restore focus and disable unintended guest interaction |
| Shared IDE / Live Test | Dock, window or expand; scroll code/tools as appropriate | Compact toolbars, editor panes adapt; game stage takes remaining space | Expand/immersive/native fullscreen preserve guest identity; device presets simulate portrait/landscape separately; console optional and reachable |
| Downloaded runnable app | Responsive sample play and controls | Same usable full available stage and compact host overlays | Native fullscreen where supported; fallback works offline file://; standalone state remains disposable as before |

### Step-by-step execution and dependencies

1. **P07A.1 — baseline and detailed plan.** After P07 exact release evidence is recorded, inspect all public routes, built-in seven-type Standard and paper modes, all game adapters, shared IDE, standalone templates and runtime resize contracts. Reproduce short-landscape issues using real DOM bounds and screenshots; inventory scroll, safe areas, clipping, focus, frame IDs, timer/drafts/save revisions and current performance. Write specific causes/solutions in CURRENT_IMPLEMENTATION_PLAN.md; do not redesign working portrait paths.
2. **P07A.2 — whole-platform responsive foundation.** Implement reusable viewport/safe-area and adaptive shell/form/dialog layouts, verify browser and installed-PWA viewport configuration; cover all ordinary routes, navigation, library editor, account/settings, backup/restore, results and confirmations before changing runtime.
3. **P07A.3 — Study Standard and immersive shell.** Improve built-in/paper/feedback layouts for all seven item types; extract shared fullscreen presentation without changing Standard grading; preserve current per-item Module Gaming, legacy artifacts and local 3D support. Test native fullscreen and fallback, controls, resizing and exit.
4. **P07A.4 — Session and Adventure full-viewport play.** Replace constrained stage cards with shared immersive presentation; adapt existing trusted overlays, persistent runtime lifecycle, timer and study/reward controls. Test active live rotation with drafts, deferred/immediate grading, pending receipts and Save & Exit; no new storage or grading contracts unless essential and explicitly reviewed.
5. **P07A.5 — IDE and standalone parity.** Apply shared presentation to all available Live Test modes, device presets and runnable export/import/standalone hosts; adapt responsive starters and supported canvas/3D resize; preserve artifact compatibility and offline distribution. Independent design must reuse these primitives in P08, not implement a parallel shell.
6. **P07A.6 — cross-route verification/release.** Update maintained Chromium/ChromeDriver probes and workflow paths (no reintroduced Playwright scripts), retain all existing tests and isolation. Review before/after visual evidence and performance, exact commit typecheck/test/build and all required browser/CI jobs, canonical Cloudflare deployment. Update both manuals only for changed actual workflows. Record physical-device acceptance or an explicit P07A-specific deferral; never mark deferred checks passed. Close P07A before P08.

### Required acceptance matrix

- Baseline and after at representative CSS viewport pairs: 320×568 / 568×320, 390×844 / 844×390, 430×932 / 932×430, 768×1024 / 1024×768, desktop 1440×900 plus short desktop window. Check both initial load and real in-place portrait → landscape → portrait resize on the same route and active game, repeated; square/intermediate widths, dynamic toolbar/visual viewport and keyboard shrink where testable. Include browser and installed PWA, offline after complete restart, light/dark/reduced-motion, touch/keyboard/focus, readable controls and zoom. Emulation alone does not establish physical-device/notch/native fullscreen support.
- Platform matrix: Dashboard, Library, create/edit items and imports, Study/Practice setup, all seven Standard item types and paper mode, both checking modes, timers/navigation/finish/results, Games category/library/install/import/delete, shared IDE controls, Manual, Settings/account/membership/access and backup review/confirmation. Assert no unintended document horizontal overflow; actual hit-test/click and keyboard navigation of primary and cancel controls, not merely DOM existence; modal and content scroll region checks.
- Game matrix: Standard custom modules (source/compiled/legacy portable and supported Vanilla/React/Canvas2D/Web Components/native WebGL/Three.js/Babylon.js), Session and Adventure source/compiled four-framework fixtures and actual downloaded files. Only use supported engine/category combinations. Test real guest dimensions/canvas resize/pointer coordinate mapping, stage edge bounds against available viewport, fullscreen controls inside root, native API success where supported plus rejection/unavailable fallback, Escape/back/exit and correct scroll restoration. Fixed-aspect legacy compatibility is accepted as letterboxed if playable; document incompatible third-party content rather than claim universal responsive code.
- Assert same frame identity and mount count across orientation, fullscreen and preview mode transitions where persistence is required, no duplicate resize listeners/frames, no stale tokens, no answer/draft/timer loss, official attempt counts, exact Adventure save/receipt digests/revisions unchanged by presentation alone. Test interrupted reward recovery and offline Continue after rotation; no new permissions/network or untrusted host control. Keep signed-out offline barrier and prior P05/P06/P07 tests.
- Compare baseline and after with same synthetic workload, viewport and browser/device; capture mount/resize/disposal samples, frame intervals and heap only when supported, listener/iframe counts, visual viewport and hit-test evidence. No unsupported performance/FPS/device claims. Manual representative phones/tablets/desktops (including iOS Safari/PWA and Android Chrome/PWA where available), actual rotations/notches, native fullscreen capability/fallback, keyboard, offline reconnect and touch. Explicitly record unsupported capabilities and exact deferred tests, not blanket P07 deferral.
- P09 reruns unified acceptance including Independent with no study privileges. Rollback restores presentation changes without reverting migrations, deleting saves, altering study history or weakening existing readiness and storage protections.

## 8. Storage, safety, performance and acceptance

- SQLite migrations are additive and transactional. Preserve IDs, source text, file paths, installed flags, timestamps, existing compiled HTML and portable data. Account workspaces remain isolated. Restore validates before replacing data. Older backups with no discriminator are recognized; new backup content is validated and never silently converted.
- Binary asset implementation must inspect actual browser/Tauri support, quota, persistent storage, path normalization, size/count bounds, atomic install, orphan cleanup, migration and export/restore. Evaluate IndexedDB/OPFS based on capability; do not commit to an unverified storage option or hard-coded size promise. Existing 10 MB runnable HTML import and portable preview limits are not automatically lifted.
- Network-independent game play after required local preparation. Validate dependencies and offline access; preserve existing application authentication. Game runtime is untrusted; no hidden answers, tokens, unrestricted host storage, arbitrary external networking or execution on the host.
- Keep existing 2D code path fast; no per-frame grading, authorization, hashing, database calls or unnecessary compilation. Measure time-to-preview, installation, FPS/frame times, memory, GPU cleanup and responsiveness with representative existing and new games, using comparable devices and builds. Establish baseline before setting numerical budgets; do not promise 60 FPS or identical speed without evidence.
- Test migration, old/new backup round trip, existing Standard workflows for all seven item types and both grading modes, native imports, sandbox/SDK errors, offline reload, session continuity, saved games, mobile/desktop/light/dark/reduced-motion/accessibility. P07A orientation/fullscreen matrix is mandatory across existing categories and reused in P08/P09; do not equate static mobile emulation with live rotation or physical-device acceptance.
- Owner decision: npm is the package manager and the repository intentionally has no committed lockfile. Use npm install --include=dev --no-package-lock, then npm run typecheck, npm run test and npm run build for local/CI/Cloudflare verification. Project .npmrc sets package-lock=false; dependency ranges may resolve differently on fresh installs. Keep exact engine versions, validate real peer compatibility and do not use --force or --legacy-peer-deps to bypass npm dependency checks. Cloudflare Pages target build command: npm install --include=dev --no-package-lock && npm run typecheck && npm run test && npm run build. A failed check must stop publication. Verify npm CI before changing the existing production build settings.
- Run repository tests, typecheck and production PWA build per phase; perform targeted production browser and offline PWA checks. Tauri is optional and is not a release blocker for the web-only production target. Record exact commands, result and commit in progress. If unavailable, distinguish committed to main from verified and do not claim completion.
- Update USER_MANUAL.md and src/components/views/ManualView.tsx only when actual learner/developer-facing behavior changes; retain unchanged instructions. No future feature instructions in current manuals.

## 9. Release criteria and ownership

A phase is accepted only when code and relevant docs are reviewed, required checks pass, behavior is verified and blockers are resolved or explicitly accepted. Commit implementation directly to the production main branch; do not create feature branches or pull requests. Inspect the latest main head, test changes before committing when possible, use coherent commits and non-force updates, and record verification gaps explicitly. Do not imply successful deployment merely from a main commit. The progress log is the source for actual status. No feature from outside this roadmap should be silently added.
