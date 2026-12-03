# StudyVerse Offline — Full Implementation Plan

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
| P08 Independent Games | Study-free adapter, independent game launch and saves, shared editor configuration | Works with empty Study Library, no study privileges, save/reload and offline verification; enable category |
| P09 Unified installation and release validation | Cross-type import/install/update/uninstall, native runnable exports, backup/recovery, consistent UI and full regression/performance checks | All supported types and runtimes install, test and play offline, no data loss, accessibility/device checks, documentation accurate |

P02–P09 must not be implemented all at once. Every phase includes its own verification and manual updates for changed actual behavior; P09 is cross-feature hardening, not a substitute for earlier checks. Build the earliest dependency-ready phase; resolve recorded blockers first.

## 8. Storage, safety, performance and acceptance

- SQLite migrations are additive and transactional. Preserve IDs, source text, file paths, installed flags, timestamps, existing compiled HTML and portable data. Account workspaces remain isolated. Restore validates before replacing data. Older backups with no discriminator are recognized; new backup content is validated and never silently converted.
- Binary asset implementation must inspect actual browser/Tauri support, quota, persistent storage, path normalization, size/count bounds, atomic install, orphan cleanup, migration and export/restore. Evaluate IndexedDB/OPFS based on capability; do not commit to an unverified storage option or hard-coded size promise. Existing 10 MB runnable HTML import and portable preview limits are not automatically lifted.
- Network-independent game play after required local preparation. Validate dependencies and offline access; preserve existing application authentication. Game runtime is untrusted; no hidden answers, tokens, unrestricted host storage, arbitrary external networking or execution on the host.
- Keep existing 2D code path fast; no per-frame grading, authorization, hashing, database calls or unnecessary compilation. Measure time-to-preview, installation, FPS/frame times, memory, GPU cleanup and responsiveness with representative existing and new games, using comparable devices and builds. Establish baseline before setting numerical budgets; do not promise 60 FPS or identical speed without evidence.
- Test migration, old/new backup round trip, existing Standard workflows for all seven item types and both grading modes, native imports, sandbox/SDK errors, offline reload, session continuity, saved games, mobile/desktop/light/dark/reduced-motion/accessibility.
- Owner decision: npm is the package manager and the repository intentionally has no committed lockfile. Use npm install --include=dev --no-package-lock, then npm run typecheck, npm run test and npm run build for local/CI/Cloudflare verification. Project .npmrc sets package-lock=false; dependency ranges may resolve differently on fresh installs. Keep exact engine versions, validate real peer compatibility and do not use --force or --legacy-peer-deps to bypass npm dependency checks. Cloudflare Pages target build command: npm install --include=dev --no-package-lock && npm run typecheck && npm run test && npm run build. A failed check must stop publication. Verify npm CI before changing the existing production build settings.
- Run repository tests, typecheck and production PWA build per phase; perform targeted production browser and offline PWA checks. Tauri is optional and is not a release blocker for the web-only production target. Record exact commands, result and commit in progress. If unavailable, distinguish committed to main from verified and do not claim completion.
- Update USER_MANUAL.md and src/components/views/ManualView.tsx only when actual learner/developer-facing behavior changes; retain unchanged instructions. No future feature instructions in current manuals.

## 9. Release criteria and ownership

A phase is accepted only when code and relevant docs are reviewed, required checks pass, behavior is verified and blockers are resolved or explicitly accepted. Commit implementation directly to the production main branch; do not create feature branches or pull requests. Inspect the latest main head, test changes before committing when possible, use coherent commits and non-force updates, and record verification gaps explicitly. Do not imply successful deployment merely from a main commit. The progress log is the source for actual status. No feature from outside this roadmap should be silently added.
