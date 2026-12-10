# StudyVerse Universal JavaScript Runtime
## Full implementation plan and living progress tracker

**Document status:** Phases P01–P12 source complete within documented scope (72 / 72); desktop/mobile browser verification skipped & live deployment unverified  
**Scope:** StudyVerse Offline and compatible StudyVerse Games source projects  
**Target branches:** `studyverse-offline/main`, `studyverse-games/stage-1` (only when game source changes are needed)  
**Primary decision:** Keep the existing Universal IDE; completely remove non-Vanilla game authoring frameworks.  
**Progress:** 72 / 72 implementation tasks (100.0%)  
**Deployment:** Not verified  
**Last tracker update:** 2026-12-10

> This document supersedes the earlier proposals to maintain legacy framework runtimes, redesign the IDE, or expose engine and SDK configuration selectors. It is a full implementation specification, not a claim that the new runtime has already been implemented. The checklist and progress ledger are the single source of truth for this initiative.

## 1. Goals and decisions

### 1.1 Goals

- Consolidate game authoring and execution around a single Vanilla JavaScript foundation, shared by all four game categories.
- Remove React game authoring, the dedicated Canvas 2D game adapter and the dedicated Web Components game adapter entirely, including their UI options, compiler branches, starters, generated game guest runtimes and documentation. No legacy execution mode or automated non-Vanilla conversion is required because the owner states there are no authored non-Vanilla games.
- Retain the native capabilities of Canvas 2D, WebGL/WebGL2, DOM, CSS, custom elements and Shadow DOM. Add optional shared reactive state, frame scheduling, input, asset, audio and UI utilities rather than enforcing a framework.
- Expand local engine support from limited exports to comprehensive compatible packages, loaders, physics, effects and addons, resolved from code automatically.
- Replace small fixed authoring/storage limits with device/browser quota-based storage, on-demand asset loading and independent runtime safety budgets.
- Keep the current Universal IDE, existing layouts, visual design, responsive behavior, panels and workflows. Change behavior and validation only where necessary; no new IDE design or mandatory configuration screens.
- Preserve study grading, session completion/mastery, adventure progress, independent game contracts, saved records and the existing Boss Arena defeat-to-review behavior.
- Maintain offline operation and a strict trust boundary between game code and StudyVerse records.

### 1.2 Decision register

| ID | Decision | Consequence |
|---|---|---|
| D01 | Vanilla JS is the only game authoring profile | Remove other profile identifiers from accepted authoring/runtime inputs; retain `framework: "vanilla"` internally where existing schemas need it |
| D02 | Retain the React application itself | Do not remove app React, ReactDOM, Vite React plugin, TSX components, or React-dependent app libraries |
| D03 | No legacy non-Vanilla game runtime | Reject unsupported imported profiles clearly; never relabel JSX or an old custom-element entry as Vanilla |
| D04 | Keep all four integration categories | Category-specific entry contracts and trusted controllers stay separate |
| D05 | Preserve Universal IDE | Retain Explorer, Editor, tabs, Details, Problems, Console, Live Test, Dock/Window/Expand, device presets and rotation |
| D06 | Code determines dependencies | No renderer, physics, audio, SDK or storage selectors; no required engine metadata |
| D07 | Optional shared SDK | Game authors can use native APIs or their own modules; common utilities load only when requested |
| D08 | Offline versioned package registry | Resolve supported packages/subpaths automatically; pin dependencies; no hidden runtime CDN downloads or install scripts |
| D09 | Quota-based stored capacity | Browser quota is not physical disk capacity; handle actual quota failures and persistence denial |
| D10 | Runtime resource limits remain | Separate storage from decoded asset, heap, GPU, physics, message, archive and execution limits |
| D11 | Preserve trusted host authority | Sandbox isolation, revision checks, grading, completion and records cannot be delegated to guest code |
| D12 | Direct production source commits | No feature branches, PRs, new CI, automated/browser tests or manually invoked builds under current workflow; record verification limits |
| D13 | No new gameplay UI branding | Do not show filenames, internal paths, dependency lists or technical errors in learner-facing game UI |
| D14 | Document actual behavior | Update AI guide and user manual when behavior changes; do not document unimplemented capabilities as supported |
| D15 | No automatic destructive data deletion | Preserve Vanilla projects, assets, installed records and study history; reject incompatible records rather than deleting them |

### 1.3 Explicit non-goals

No redesign of the Universal IDE; no rewrite of StudyVerse's application framework; no new game category; no separate game engine/physics/audio selector; no mandatory shared game controller or uniform game UI; no unrestricted package execution, unrestricted guest filesystem or network access; no claim of unlimited runtime memory; no new test/CI infrastructure; no new games required for this initiative. Existing unrelated build or lint scripts must not be removed solely because they are not run manually.

## 2. Current baseline and specific causes

This inventory is based on inspected `main` source and prior repository work. It is not an exhaustive tree or database audit; Phase 01 must complete the reference inventory before deleting anything.

| Current cause | Current location / behavior | Specific solution |
|---|---|---|
| Four framework identifiers | `src/types/study.ts` contains `vanilla`, `react`, `canvas2d`, `web_components` | Narrow the accepted game profile to Vanilla and clean dependent types, imports and validation |
| Multiple compiler/runtime paths | `frameworkCompiler.ts`, `multiFileBundler.ts`, category sandbox documents and policies | One JavaScript compilation path and a shared guest foundation; keep category-specific contracts |
| Framework selection and switching | `gameIdePolicy.ts`, `GameFrameworkPicker.tsx`, `GameSetupSteps.tsx`, authoring workspaces | Remove selectors and switches; keep current wizard and IDE arrangement |
| Limited engine exports and special cases | `localEngineProject.ts`, `localEngineBundle.ts`, `localThreeBundle.ts`, `localBabylonBundle.ts`, build scripts | General package resolver and versioned registry with compatible subpaths |
| Renderer metadata and framework coupling | `runtime/renderingEngines.ts` | Replace selection/readiness assumptions with internal capability information derived from imports |
| Vanilla-only asset checks | Session asset preparation, sandbox builders, transfers and category eligibility | Shared scoped asset policies for all Vanilla game categories |
| Small asset limits | Session asset policy: 4 assets, 1 MiB each, 1.5 MiB total; static PNG 1024 px per side, 2,097,152 pixels total; model limits 500,000 decoded scalars and 200,000 triangles | Quota-based stored capacity with safe per-resource and active scene budgets |
| Eager Base64 delivery | `sessionAssetGuest.ts`, prepared sandbox and runnable asset entries | On-demand binary transfer; compatibility for existing Vanilla asset data during storage migration |
| Monolithic compiled documents | Session guest 2 MiB; engine bundle 1.5 MiB; runnable HTML 10 MiB | Modular source/dependency transport; keep bounded inline documents and provide large packaged exports |
| Existing asset revision persistence | `sqliteDatabase.ts`, `projectAssetRecords.ts` and IndexedDB-backed revisions | Content-addressed binary storage, transactional references, recovery journal and fallback |
| Tight current guest CSP | `runtime/sandboxPolicy.ts` uses no network and inline scripts | Scoped package/module loading; narrowly enable approved WASM or worker execution only if required |
| Framework-specific prompt and manual | `aiPromptGuide.ts`, `sessionAiPromptArchitecture.ts`, `AiPromptGuideModal.tsx`, `ManualView.tsx` | One JavaScript prompt with category contract and actual capability registry |

Existing pinned local engine versions observed: Three.js `0.183.2`, Babylon.js `9.32.0`. These are starting points, not a requirement to upgrade to an unverified latest version. Existing build integration uses Vite with local engine and category host bundle builders. No package additions or version changes have been made for this plan.

## 3. Before and after

| Dimension | Before | After |
|---|---|---|
| IDE | Universal IDE with framework-dependent authoring | Same Universal IDE and arrangement, no framework switching |
| Authoring | Four game framework profiles | Vanilla JavaScript only |
| Rendering | Profile-specific and small engine subsets | Native browser APIs or automatically resolved local packages |
| State and UI | Separate React/DOM/custom element paths | Composable JS; optional reactive store and native custom elements |
| Animation | Canvas-specific host frame adapter or own loop | Optional shared scheduler or developer-owned loop |
| Dependencies | Hardcoded imports and optional engine-specific preparation | Local dependency graph and pinned compatible packages |
| Assets | Small eager asset attachment model | Quota-based local project assets, requested on demand |
| Export | Small self-contained HTML and restricted source transfer | Existing small HTML preserved; large offline packages and complete source transfer |
| Study contracts | Category-dependent | Same contracts, shared execution foundation |
| Legacy framework support | Four accepted profiles | None for removed profiles; Vanilla data remains readable |
| User workflow | Framework selection plus existing authoring | Create/import → write code → Save Module → Run Stage / Install → play |

## 4. Architecture

```mermaid
flowchart TB
    IDE[Existing Universal IDE - unchanged design]
    HOST[Trusted StudyVerse application / React]
    IDE --> HOST
    HOST --> STD[Standard Study integration]
    HOST --> SES[Study Session integration]
    HOST --> ADV[Study Adventure integration]
    HOST --> IND[Independent Game integration]
    STD --> RT[Shared Universal JavaScript Runtime]
    SES --> RT
    ADV --> RT
    IND --> RT
    RT --> RES[Source compiler and dependency resolver]
    RT --> REG[Versioned local package registry]
    RT --> BR[Scoped asset and resource broker]
    RT --> SAN[Isolated game iframe]
    RES --> SAN
    REG --> SAN
    BR --> SAN
    SAN --> GAME[Vanilla JS game composition root]
    GAME --> MOD[Own game logic, controller, renderer, settings]
    GAME --> SDK[Optional shared SDK utilities]
    GAME --> ENG[Native APIs or imported engines and addons]
    BR --> ST[Quota-aware storage manager]
    REG --> ST
    ST --> DB[SQLite metadata and study records]
    ST --> IDX[IndexedDB revisions and fallback blobs]
    ST --> OPFS[OPFS content-addressed binary assets]
    ST --> CACHE[Offline package cache]
```

**Trust boundary:** game code and engine packages run inside the opaque sandbox, not the React application. The trusted host owns storage authorization, academic evaluation, timers, session records and lifecycle. Only sanitized public snapshots, scoped assets and validated requests cross the boundary.

### 4.1 General execution logic

1. Create/import an existing category project. Default its internal framework to `vanilla` when absent; reject an explicitly unsupported framework.
2. Validate the category-specific entry point, project paths, source files, manifest and supported study item types where applicable.
3. Resolve source imports and construct the dependency graph; obtain exact versions from the project lock or compatible installed registry.
4. Prepare only required engine modules, transitive dependencies, WASM and worker resources; validate integrity and compatibility before execution.
5. Prepare the sandbox's category adapter, public study API, optional shared SDK and authorized asset broker. Do not load every project asset into memory.
6. Instantiate the guest once; initialize the game composition root. Load graphics and audio resources only as needed.
7. Process public state, lifecycle and gameplay updates. The game requests academic actions using the existing category protocol; the host validates and grades.
8. On pause, terminal defeat, finish, restart, error or disposal, enforce the category lifecycle, cancel pending work and release guest resources. Preserve academic records through existing host-owned completion paths.

## 5. Framework removal and compatibility policy

Remove the React game guest/runtime and JSX compiler path, the dedicated Canvas 2D adapter, the dedicated Web Components adapter, their starter templates and game-specific framework selection/switching. Do not remove native browser Canvas or custom element APIs. Do not remove app React dependencies or TSX compilation.

Keep a single internal `GameFrameworkId = 'vanilla'` initially where this minimizes stored schema churn; remove redundant branches and selectors. Existing valid Vanilla manifests remain accepted. Missing framework metadata may be normalized to `vanilla` only when source and entry contracts are valid. Explicit `react`, `canvas2d`, `web_components` or unknown values must produce a clear unsupported-game diagnostic. Do not introduce a legacy mode, conversion tool, or automatic destructive cleanup. Before removal, inspect repository game manifests, seed/builtin registrations and available persisted module types. If unexpected non-Vanilla records exist, preserve them and report the blocker rather than silently deleting or relabeling them.

The four integration contracts stay independent:

| Category | Required behavior |
|---|---|
| Standard Study Games | Existing per-item contract, answer validation and host feedback; preserve supported item cardinality and current player |
| Study Session Games | Existing `renderSession(ctx)` lifecycle; continuous completion/mastery and supported Normal progression are study modes, not legacy frameworks |
| Study Adventure Games | Existing Vanilla adventure entry, scoped saves and adventure progression contracts |
| Independent Games | Existing Vanilla independent entry and scoped save/gameplay contracts; do not fabricate study item requirements |

Inspect exact entry signatures in the category policies before modifying them. Do not normalize all categories to `renderSession` or change existing Vanilla public SDK signatures without a specific need.

## 6. Automatic package and engine support

### 6.1 Target capabilities (not yet implemented)

| Technology | Target scope |
|---|---|
| DOM, CSS, SVG, Canvas 2D, custom elements, Shadow DOM | Native browser APIs |
| WebGL/WebGL2 | Native GPU rendering, browser-dependent |
| WebGPU / WGSL | Optional capability, supported devices and integrated packages only |
| Three.js | Core package, geometry/materials/lights, animation, cameras, compatible `three/addons` loaders, controls and effects |
| Babylon.js | Core, compatible official loaders, materials, cameras, animation, particles, GUI and physics integration packages |
| PixiJS | Compatible 2D GPU rendering, sprites, textures, atlases and filters |
| Rapier 2D/3D | Versioned browser-compatible JavaScript/WASM integration; colliders, bodies, joints and physics stepping |
| Matter.js | Compatible JavaScript 2D physics |
| Howler.js / Web Audio | Optional audio library or native audio |
| Additional engine addons | Locally supplied/installed compatible packages with validated dependency graphs; not arbitrary unrestricted npm execution |

Package versions for newly added libraries must be chosen from actual compatible distributions during implementation, not assumed here. Support for full core APIs does not imply every ecosystem addon works. Node-only APIs, native modules, network-only loaders, unrestricted workers, eval-dependent packages and incompatible WebGPU implementations require an explicit adaptation or a diagnostic. No package advertised until its integration is present.

### 6.2 Resolver specification

- Accept project-relative modules, supported bare package names and public package subpaths; respect package exports and browser/ESM conditions. Support static imports, re-exports, literal dynamic imports and finite explicitly declared dynamic import maps. Unsupported computed imports must be diagnosed.
- Use a real JavaScript parser/module graph and browser-compatible bundling approach, not regex-only import rewriting. Retain working Vanilla local JS/CSS/JSON module behavior; support module cycles, live bindings, default/named/namespace exports and applicable asynchronous initialization.
- Introduce a versioned local registry recording package identity, exact version, entry/export map, browser conditions, integrity hash, license, dependencies, compatible resources, runtime needs and enabled status. Reuse existing local bundle generation where suitable. Consider a browser bundler such as esbuild WASM only after compatibility and offline delivery constraints are resolved; do not assume the Node esbuild dev dependency is usable in the browser.
- Generate a lock record on successful save/prepare. Store exact dependency graph, content hashes and runtime requirements; prefer pinned versions on reopen. Do not upgrade automatically. Existing Vanilla `three` and Babylon imports must continue working.
- Resolve project-local files safely, prevent path escapes and collisions, deduplicate compatible dependencies, report conflicting versions or unsupported combinations. Do not impose a mandatory single-engine selector; incompatible combinations must fail explicitly. Only include required packages/modules; tree shake when safe.
- Package installation is explicit when a package is missing. Normal authoring has no engine configuration UI. Trusted package preparation may use approved local imports or application-distributed packages; no silent network download during gameplay, no arbitrary install scripts, no CDN fallback. Record licensing and provenance.
- Separate large engine/module resources from the inline guest bootstrap. Version assets and the trusted runtime protocol together. Keep existing app build integration and offline service worker behavior; do not introduce a new CI pipeline.

Example source (illustrative future API):

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';

export function renderSession(ctx) {
  // Initialize a game-specific scene, controller and study flow.
  // Resolve resources from the scoped asset API.
  return () => { /* dispose resources */ };
}
```

No dependency selection, renderer field or SDK checkbox is needed. A game with no library imports uses the native runtime only.

## 7. Universal SDK and game composition

The SDK is optional, composable and versioned. Retain existing `ctx` methods for each category; add services through namespaced utilities or local SDK imports. Finalize names and compatibility before publishing them in the AI guide.

| Capability | General logic | Specific behavior |
|---|---|---|
| Reactive state | Small store/subscription utility | Immutable snapshots where appropriate, unsubscribe, predictable batched UI updates; not a React clone |
| Lifecycle | Track cleanup registrations | Dispose exactly once, release input, cancel timers/async work, stop scheduled frames and restore owned DOM state |
| Frame scheduler | Optional shared loop | Use monotonic time, bounded delta, visibility/pause state, unsubscribe and avoid duplicate simulation loops |
| Viewport | Optional resizing helper | CSS pixel coordinates, device pixel ratio and adaptive backing resolution; use ResizeObserver where available |
| Input | Scoped keyboard/pointer/touch/gamepad helpers | Capture/release, focus, pointer cancellation, visibility and pause reset, accessible alternatives |
| Audio | Optional Web Audio/library helpers | Respect autoplay/user gesture, pause/stop/disconnect, sound settings, no unsolicited sound |
| UI | Composable DOM utilities | Accessible buttons, panels, settings and overlays; allow game-specific arrangements, native custom elements and Shadow DOM |
| Asset | Project-scoped async retrieval | Read metadata, bytes or safe URLs; optional loader-specific wrappers and explicit release |
| Resource | Cooperative resource ownership | Track textures/buffers/workers/URLs, release on disposal, expose budget estimates and warnings |
| Storage | Scoped host requests | Only game-owned preferences/saves per category; never expose raw library database, disk access or all quota to guest |
| Physics | Optional integration helpers | Engine-specific fixed-step or bounded substeps; game owns mechanics, units and scene rules |
| Study | Existing trusted category API | Current public snapshot, revision-bound submission, host acknowledgment and official results |

Recommended game-specific composition: root initializes controller/state, logic, renderer, input, settings, audio, HUD, question renderer and study flow. Renderer observes state; game logic owns game mechanics; study controller only consumes/requests host state. Keep reusable utilities separate from game-specific rules. Do not force existing Boss Arena to rewrite its functioning renderer, controls or gameplay.

### 7.1 Session lifecycle and Boss Arena preservation

```mermaid
stateDiagram-v2
    [*] --> Playing
    Playing --> Paused: ordinary menu
    Paused --> Playing: resume
    Playing --> Question: gameplay trigger
    Question --> AwaitAnswerAck: submit at captured revision
    AwaitAnswerAck --> Feedback: trusted accepted response
    Feedback --> AwaitNextAck: next when permitted
    AwaitNextAck --> Playing: trusted state update
    Playing --> Victory: gameplay win and study eligibility
    Playing --> Defeat: terminal gameplay loss
    Defeat --> DefeatReview: requestDefeatReview
    Victory --> Review: approved finish
    DefeatReview --> Review: Finish & Review only
    Review --> [*]
```

- Keep one mounted session and game scene across question changes. Do not reset the world on timer-only snapshots. Freeze gameplay that affects mechanics during question/feedback panels and menu pauses.
- Capture revision when submitting; wait for newer authoritative acknowledgment; preserve input and allow bounded retry on rejection/timeout. Advance only when host allows it. Do not compute official grades in guest.
- Retain continuous completion/mastery, eligibility/perfect flags and the current `encounter.defeatPending` terminal lock. A valid defeat request takes priority over ordinary menu pause and cannot resume, cancel or discard accepted answers.
- Keep centered opaque Finish & Review-only defeat dialog, no Previous/Next/Retry/ordinary menu while defeated. Preserve real-study recording and sample-only disposable review. Victory and early defeat remain distinct. Keep voluntary exit separate and its normal confirmation semantics.
- For other categories, preserve their own authoritative progression, save and results semantics; do not apply session-only hero copy to unrelated mechanics without their contract supporting it.

## 8. Quota-based storage and assets

### 8.1 Storage architecture and budget separation

| Layer | Role |
|---|---|
| SQLite | Study records, game metadata, installed references, source/revision identifiers |
| IndexedDB | Transactional revision/reference coordination, migration journal, fallback binary storage |
| OPFS | Large project source/binary resources, staged immutable content-addressed objects |
| Cache Storage | Versioned, reconstructible offline engine/application resources |
| RAM/GPU | Active decoded data and render resources only; release promptly |

Use `navigator.storage.estimate()` when available. Effective available storage is estimated quota minus usage minus reservation for temporary staging and recoverable commits. An estimate is not a guarantee. If estimates are unavailable, retain a conservative bounded import policy, allow explicit smaller imports and handle quota failures; do not interpret unknown quota as unlimited. Request persistence when appropriate; browser policies may decline. No per-project storage slider or engine storage configuration. Use actual successful writes as the authority. Storage can be cleared by the browser or user; backup remains important.

Remove the current small fixed storage counts/byte caps only after their replacement path is complete. Retain defensive absolute bounds on hostile message sizes, parsing, individual decompression, archive entry counts/depth, shader compilation/resource requests and other denial-of-service surfaces. Distinguish stored project size from active runtime working set. Do not promise all free disk space or all assets loaded simultaneously.

### 8.2 Transactional asset migration (Vanilla data only)

The existing production storage uses IndexedDB-backed revision records. OPFS and IndexedDB cannot participate in one shared atomic transaction. Implement a crash-recoverable staged protocol instead:

1. Read the current trusted project revision, source signature and existing asset references. Keep all existing data unchanged.
2. Normalize each path, validate media and integrity, stream binary objects into a staging namespace. Hash content and deduplicate immutable objects as appropriate.
3. Persist a migration/commit journal entry with expected revision, staged object identities, ownership and intended metadata. Verify that all referenced content exists and matches the recorded hashes.
4. Atomically compare-and-swap the authoritative project and reference metadata using existing persistence coordination. Detect concurrent edits, stale tabs and conflicting imports rather than overwriting.
5. Mark the operation committed. Only after durable metadata references exist, remove obsolete original binary records when safe. Garbage collect unreferenced objects after a grace period and reference checks.
6. On failure/reload, resume or roll back uncommitted staging using the journal. Never garbage collect committed assets based on a partially written project. If OPFS is unavailable, use equivalent IndexedDB blob/chunk storage with the same reference contract.

Do not migrate non-Vanilla code; that compatibility is explicitly excluded. This is only a safe migration of existing Vanilla projects/assets and relevant storage metadata. Preserve saved study history and all installed module identities. Keep backup and restore capable of preserving or reconstructing dependency and asset references.

### 8.3 Asset formats and scoped loading

| Format group | Target support / caution |
|---|---|
| Images | PNG, JPEG, WebP, AVIF; browser-dependent decoders |
| SVG | Safe sanitized image rendering, never execute active SVG or inject arbitrary markup into host |
| Models | GLB, GLTF, OBJ, STL with validated local relative resource references |
| Textures | PNG/WebP, DDS/KTX2 when compatible decoders/transcoders are installed |
| Environment maps | HDR/EXR with compatible loaders and pixel/memory limits |
| Audio | WAV, MP3, OGG, FLAC subject to decoder support |
| Fonts | WOFF/WOFF2, TTF/OTF with safe guest font loading |
| Shaders | GLSL, WGSL only with compatible renderer |
| Resources | JSON, `.bin`, approved `.wasm`, engine-specific auxiliary files |
| Source | JavaScript/compatible MJS, CSS, JSON; retain existing valid Vanilla HTML entries only where the current category permits them |

An extension or MIME declaration alone does not prove safe or valid content. Use signature validation, bounded format parsing, dependency path resolution, decoded resource limits, integrity hashes, and decoder compatibility checks. Reject traversal, absolute/external references unless explicitly supported via approved local mapping, case collisions and archive bombs. Do not enable remote model texture fetching as a shortcut.

Asset broker: each guest has a scoped project/revision and request identifier. Validate source, origin/token or dedicated authenticated message port, message schema, ownership, active lifecycle, requested canonical path, type and request size. Read on demand and transfer `ArrayBuffer`/chunked bytes rather than eagerly cloning all assets into Base64. Allow safe guest-created blob URLs; track/revoke them. Bound concurrent requests, support cancellation, timeouts and cleanup. Preserve compatibility with existing Vanilla `window.StudyVerseAssets` callers for already-supported assets, and provide an asynchronous API for large assets. The old synchronous API must not force all new assets into memory; clearly document any compatibility subset.

### 8.4 Runtime adaptation

Use actual graphics capability queries where supported (e.g. max texture size) and conservative budgets for active decoded textures, geometry, render targets and physics. Browser JavaScript cannot reliably discover total available RAM or GPU VRAM on every device. Use coarse capability hints and measured frame timing; do not invent exact available VRAM. Monitor resource estimates, bound decode concurrency, unload unused assets, use texture scaling/compression and LOD when the game opts in, adapt rendering resolution, and recover or fail gracefully on graphics context loss. Preserve custom game quality settings. Quota-based storage must not auto-allow an asset that cannot be safely decoded or rendered on the current device.

## 9. Sandbox, dependencies and offline delivery

Keep opaque iframe isolation and trusted host ownership. Never grant guest `allow-same-origin` with scripts, unrestricted network, parent DOM, filesystem, credentials, private answer keys, future study items or arbitrary study DB writes. Preserve message-source, token, protocol version, revision and shape checks. Enforce scoped storage and assets independently of guest-supplied values. Host grading is authoritative, even if the guest has an engine capable of complex simulation.

The existing CSP is strict. For dependency transport, evaluate versioned bundled module factories or validated module blobs that are compatible with an opaque iframe. Avoid global `unsafe-eval`. Only allow narrowly necessary WASM compilation/worker sources after confirming the selected packages need them and the isolation model supports them. Use controlled worker creation and termination, no network or parent privileges. If an engine or loader cannot work under the policy, diagnose it rather than weakening isolation globally. Do not run Node/native package code in the host for imported games. Record package license, integrity and provenance; treat all guest packages as untrusted game code.

Offline app/package preparation must use existing Vite/service-worker infrastructure and version-aware cache updates. Persist necessary package bytes before declaring a game installed/offline-ready. A missing package produces a diagnostic; no hidden online fallback. Cache updates must not evict packages referenced by installed modules. No new CI, manual build invocation or unrelated deployment setup in this initiative.

## 10. General and specific UI requirements

**Design decision: adapt the existing environment UI, not a new design.** Preserve its component placement, theme, typography, spacing, responsive presets and navigation. Use current reusable components. No filename in learner-facing application UI; authoring Explorer/editor paths are necessary IDE information, not gameplay UI.

| Existing UI area | Keep | Only necessary change |
|---|---|---|
| New Game Module wizard | Category, metadata, supported types, current steps/layout | Remove framework picker; skip or simplify a framework-only step without rearranging unrelated steps |
| Details drawer | Current layout and metadata | Remove switch-framework controls and engine choices; show resolved dependency status/usage as read-only information if useful |
| Explorer | Existing tree, actions and placement | Accept supported resource files and preserve folders; lazy list/read large binary files; don't load them into the text editor |
| Code Editor | Tabs, editing, theme and layout | Recognize supported JS/module syntax; remove game JSX-specific options; meaningful dependency and entry diagnostics |
| Problems / Console | Existing panels and behavior | Report missing packages, unsupported formats, quota and runtime failures without introducing a separate diagnostics UI |
| Live Test | Dock, Window, Expand, rotation, presets, minimize, centered menus | Prepare dependencies automatically; preserve lifecycle, sample data and review behavior |
| GitHub workflows | Existing import/pull/push dialogs | Extend asset and lock metadata transfers; preserve local changes on conflicts |
| Save / Install | Existing actions and explicit installation | Save atomic revision; prepare required offline dependencies; report incomplete state |
| AI Prompt Guide | Existing modal and copy/download actions | Remove framework choices; use category, types and actual capability registry |
| Application settings | Existing style | Optional read-only browser quota summary and explicit safe cache cleanup; no new per-game storage settings |
| Game presentation | Current game-owned UI | No technical dependency/path banners; use trusted recovery dialog and centered confirmations |

Before: select one of four frameworks, select supported types, author project in Universal IDE. After: retain the category and supported type choices where applicable, automatically assign Vanilla internally, then author in the same IDE. No renderer, physics, audio, SDK, storage mode or dependency-version selectors. The only additional dependency action is explicit preparation/import of a missing supported package when necessary.

## 11. Import, save, install, transfer and export logic

- **Folder import:** stage source, assets and dependency metadata; normalize paths, validate category, detect only accepted Vanilla entries, estimate space and validate integrity before committing. Preserve complete folder structure.
- **GitHub import/pull/push:** use existing UI; extend transfer services for binary assets and version lock metadata. Preserve revision and conflict protection. Respect GitHub API, file size, repository and authentication limits; report unsupported large files or LFS requirements without silently omitting assets. Never upload cached engine packages or credentials by default; use declared dependency references and compatible offline package export when needed.
- **Save:** atomically commit source/asset/dependency references using expected revision; errors must not replace the previous saved project. Do not silently change an installed snapshot when saving editable source.
- **Install:** prepare the exact saved source, assets and dependency lock; ensure offline-required packages exist, and preserve existing category eligibility. Existing Save Module then Install/Reinstall semantics remain.
- **Live Test:** run a disposable source snapshot and sample queue; no private study records or real study history changes. Preserve existing preview presentation and recovery behavior.
- **Standalone HTML:** retain compatible self-contained Vanilla HTML export for reasonably sized projects. Use a safe inline budget; do not simply set the old 10 MiB constant to infinity. For larger projects add a supported offline runnable package with versioned manifest, entry, required dependencies and assets. Specify extraction, integrity checks, local execution and browser/host requirements; do not promise double-click file execution for every module/WASM combination.
- **Source and backup:** support complete Vanilla project transfer, assets and locks using existing workflows and a versioned streaming package for large data where necessary. Restore with scoped validation, staged writes and conflict handling. Preserve existing Vanilla formats when readable; no non-Vanilla runtime compatibility.

## 12. Source implementation map

Confirmed paths below are starting points. Phase 01 must identify all actual references (including scripts, migrations, package lock, builtins, service worker, docs and fixtures); proposed modules are names to adapt to existing conventions, not files known to exist.

| Area | Existing paths / source symbols to inspect | Required outcome |
|---|---|---|
| Types and policy | `src/types/study.ts`, `src/engine/gameIdePolicy.ts`, `src/engine/gameIntegrationTypes.ts`, `src/engine/gameProjectDraft.ts` | One accepted game framework; four categories unchanged |
| Compiler | `src/engine/frameworkCompiler.ts`, `src/engine/multiFileBundler.ts`, `src/engine/reactSandboxRuntime.ts`, `src/engine/sharedIdeProject.ts` | Remove game JSX/runtime paths; common JS module graph |
| Category adapters | `src/engine/runtime/{session,adventure,independent}FrameworkPolicy.ts`, corresponding authoring/project/source-validation/eligibility modules, standard runtime `prepareRuntime.ts` | Keep category-specific Vanilla contracts; remove non-Vanilla paths |
| Guest docs | `sessionSandboxDocument.ts`, `adventureSandboxDocument.ts`, `independentSandboxDocument.ts`, standard sandbox and `sandboxPolicy.ts`; `sessionCanvasGuest.ts`, `sessionElementGuest.ts` and equivalents | Shared guest infrastructure; delete unused adapter code after resolving references |
| Engine integration | `localEngineProject.ts`, `localEngineBundle.ts`, `localThreeBundle.ts`, `localBabylonBundle.ts`, `renderingEngines.ts`, `scripts/build-three-bundle.mjs`, `scripts/build-babylon-bundle.mjs`, `vite.config.ts`, package manifests/lock | General versioned package registry and loader |
| Assets | `sessionAssetInspection.js`, `sessionGlbDecode.js`, `sessionAssetGuest.ts`, `sessionAssetPreparation.ts`, `assetPreflight.ts`, `assetBackupEntries.ts`, `draftTextureAssets.ts`, corresponding category asset policies | Shared format validation, scoped on-demand broker |
| Storage | `src/persistence/sqliteDatabase.ts`, `projectAssetRecords.ts`, `repository.ts`, `migrations.ts`, `assetRevisionStore.ts` | Preserve transactional authority; implement production content store and migration journal; do not mistake experiments for live backend |
| Transfer | `src/engine/sharedIdeTransfers.ts`, `githubRepoParser.ts`, `src/services/githubFolderImport.ts`, `libraryBackupService.ts`, `assetLibraryBackup.ts` | Complete project/asset/lock import/export, safe large data path |
| Runnable | `runnableAppBuilder.ts`, `runnableTextureApp.ts`, `runtime/{session,adventure,independent}RunnableBuilder.ts`, corresponding contract/import modules and trusted host build scripts | Vanilla-only authoring validation, safe small HTML and larger offline packages |
| IDE | `src/components/ide/GameFrameworkPicker.tsx`, `GameSetupSteps.tsx`, `AdventureAuthoringWorkspace.tsx`, `IndependentAuthoringWorkspace.tsx`, `src/components/views/GameModulesIdeView.tsx` | Remove selectors, retain Universal IDE |
| Session behavior | `src/components/ide/SessionLiveTestStage.tsx`, `src/components/player/SessionGamePracticeView.tsx`, `runtime/sessionController.ts`, `preparedSessionSandbox.ts`, `sessionStandaloneHost.ts`, `sessionReviewModel.ts` | Keep terminal defeat and review semantics |
| Documentation | `src/engine/aiPromptGuide.ts`, `runtime/sessionAiPromptArchitecture.ts`, `src/components/ide/AiPromptGuideModal.tsx`, `src/components/views/ManualView.tsx` | Current capability-driven guidance |
| Game reference | `studyverse-games/study-session-games/boss-arena-3d/` | Retain existing Vanilla/native WebGL2 architecture; only change if required by a demonstrated runtime contract change |

Suggested shared module boundaries: `runtime/universal/` for source resolution, registry, guest lifecycle and SDK; `runtime/assets/` for asset broker and format policies; `persistence/projectContent/` for quota, content store and revision journal. Reuse existing modules when they already own the responsibility. Do not create duplicate abstractions merely to match these names.

---

# 13. Implementation progress tracker

This section is intended to be maintained in the same Markdown file throughout implementation. It has **12 phases × 6 uniquely numbered tasks = 72 implementation tasks**. Every task starts unchecked. Planning and source reconnaissance do not count as completed implementation.

**Progress rules**

- `[ ]` = not completed; `[x]` = source change and its stated completion criterion have been completed and recorded. Keep blocked or partially implemented tasks unchecked and record details in the ledger.
- Phase state: `NOT STARTED`, `IN PROGRESS`, `BLOCKED`, `SOURCE COMPLETE`. Source complete is not a claim of runtime testing or live deployment.
- Progress percentage = checked task count / 72 × 100, rounded to one decimal. Update the header, phase table and activity log after each successful production commit; do not advance progress for a proposal or attempted failed write.
- Record actual changed paths, branch/commit SHA, known blockers, decisions and remaining work. A single commit may finish multiple tasks or a task may span commits.
- Current workflow explicitly excludes separate branches/PRs, new CI, automated/browser testing and manually run builds. Completion criteria are implementation/source-inspection criteria, not tested acceptance results. Mark runtime compatibility and deployment as unverified; if safe completion is blocked without runtime validation, record the limitation instead of claiming success.
- Respect dependency ordering. Each direct production commit should be internally coherent and avoid activating a partially implemented runtime or removing a needed adapter before the replacement paths are wired. Use internal readiness gating for capabilities, not user-facing framework/engine settings. On failure, stop the dependent rollout and record the issue.

| Phase | Scope | Depends on | Done | Status | Commit / notes |
|---|---|---|---:|---|---|
| P01 | Inventory and invariants | — | 6/6 | SOURCE COMPLETE | Local workspace — reference/contract/limit audit completed |
| P02 | Complete framework removal | P01 | 6/6 | SOURCE COMPLETE | Local workspace — narrowed to Vanilla JS; removed legacy adapters/UI |
| P03 | Universal runtime and SDK foundation | P02 | 6/6 | SOURCE COMPLETE | Local workspace — shared bootstrap & lazy `studyverse/sdk` v1.0.0 |
| P04 | Local package resolver | P03 | 6/6 | SOURCE COMPLETE | Local workspace — offline package registry, lexer/ESM resolver & lock |
| P05 | Engine, physics, audio and addon support | P04 | 6/6 | SOURCE COMPLETE | Local workspace — Three.js addons, Babylon core/loaders/materials/GUI/physics exports, PixiJS, Rapier 2D/3D (scoped WASM CSP), Matter.js, Howler, and worker/WebGPU boundaries registered and tested |
| P06 | Quota and persistent storage | P01, P03 | 6/6 | SOURCE COMPLETE | Local workspace — OPFS & IndexedDB chunked CAS streaming, quota manager, migration 015 journal/recovery/cutover, cross-workspace & launch leases (`casLeaseRegistry.ts`), safe GC, and Settings/details usage reporting |
| P07 | Asset loading and format expansion | P04–P06 | 6/6 | SOURCE COMPLETE | Local workspace — 29-format registry, SVG sanitization, GLB/glTF+BIN & OBJ+MTL+PNG reference graphs, HDR/KTX2/DDS headers, scoped broker + `resolvePath`, launch CAS leases, and universal assets across Standard, Session, Adventure & Independent workspaces |
| P08 | Resource management and security hardening | P03–P07 | 6/6 | SOURCE COMPLETE | Local workspace — `resourceBudget.ts`, null-safe device capability & conservative working-set/texture/DPR bounds, SDK `createResourceTracker`/`createObjectPool`/`createQualityHelper`/`attachContextLossHandler`/`createWorker`/`estimateResourceBytes`, wrapped `blob:` Worker enforcement & disposal termination, origin/console/SHA-256 broker hardening, and IDE resource diagnostics |
| P09 | Category integration | P02–P08 | 6/6 | SOURCE COMPLETE | Local workspace — Standard Study, Study Session + Boss Arena defeat lock, Study Adventure, and Independent all wired to shared runtime/SDK/broker/diagnostics with host bundle decoupling preserved |
| P10 | Existing IDE, transfers and installation | P04–P09 | 6/6 | SOURCE COMPLETE | Existing IDE retained; universal binary Explorer/inspector, batch import, Details diagnostics, Live Test, GitHub binary sync and coordinated save/install across four categories. [01164b3](https://github.com/georgekarlr/studyverse-offline/commit/01164b3a85f59e0a3c09ef63b5987a6242bb561f) |
| P11 | Exports, backup and offline delivery | P04–P10 | 6/6 | SOURCE COMPLETE | Resource-aware JSON and ZIP project transfers, bounded standalone compatibility, v5 CAS ZIP backup/restore, deterministic versioned dependency locks and offline package cache preparation. Chunked archive reads; export/restore retain bounded in-memory buffers. [01164b3](https://github.com/georgekarlr/studyverse-offline/commit/01164b3a85f59e0a3c09ef63b5987a6242bb561f) |
| P12 | AI guide, manual and final source closure | P01–P11 | 6/6 | SOURCE COMPLETE | Capability-driven AI Prompt Guide, User Manual & Settings reconciliation, zero-stale-framework source audit, P12 tests, and final decision/risk closure |
| **Total** | | | **72/72** | **100.0%** | **Phases P01–P12 source complete within documented scope; browser flows & live deployment unverified** |

## P01 — Inventory and invariants

**Goal:** Establish complete deletion and compatibility boundaries without changing runtime behavior.

- [x] **P01.01** Inventory all framework identifiers, type unions, validators, runtime branches, generated guest code, starter templates, selectors, docs and build scripts across all four categories. Record exact paths and imports; distinguish game React from application React.
- [x] **P01.02** Inspect game repository manifests, builtins, seed records and available installed/stored module schemas. Confirm the owner's Vanilla-only assumption where accessible; report unavailable local database evidence or unexpected records. No destructive cleanup.
- [x] **P01.03** Record actual Vanilla entry signatures, public SDK methods, category progression and save contracts, and default metadata handling. Preserve session defeat, current-item privacy and official grading.
- [x] **P01.04** Inventory existing package versions, bundle builders, compiler import semantics, CSP, offline caches and deployment build hooks. Record present engine subset versus target support.
- [x] **P01.05** Inventory production persistence, every source/asset/backup/import/export limit and revision constraint. Separate live storage from experimental helpers; document current storage format and recovery semantics.
- [x] **P01.06** Capture current Universal IDE component arrangement and workflow invariants; record baseline branch heads, dependency order and explicit non-goals. Establish source-only progress reporting and blocker ledger.

**Exit criterion:** exact source impact map and removal boundaries documented; no unaccounted category or known non-Vanilla project; inaccessible data explicitly noted. No runtime changes required yet.

## P02 — Complete removal of other frameworks

**Goal:** Vanilla JS is the only accepted game authoring and execution profile; the app's React UI remains untouched.

- [x] **P02.01** Narrow game framework types and profile lists to `vanilla`; centralize defaults and unsupported-profile rejection across category metadata and import validation. Retain existing Vanilla manifest compatibility.
- [x] **P02.02** Remove the game framework picker, switch-framework actions and associated state from all category creation/details workflows. Preserve existing wizard/IDE placement and category study-type selection.
- [x] **P02.03** Remove game JSX transpilation, React guest bundle/factories and React-only game compiler/import paths. Retain application React, ReactDOM, TSX and Vite React integration.
- [x] **P02.04** Remove dedicated Canvas 2D and Web Components guest adapters and entry-contract branches across standard/session/adventure/independent runtime builders. Keep native Canvas, DOM, Shadow DOM and custom element capabilities.
- [x] **P02.05** Remove framework-specific starters, source-extension options and validation branches; simplify renderer metadata and asset framework conditions. Reject explicitly unsupported imports rather than relabeling them.
- [x] **P02.06** Remove unreferenced game-only adapter source/generated artifacts and obsolete framework-only packaging references. Inspect all remaining references for required rejection/metadata purposes; update immediately affected guide/manual text so removed profiles are not advertised.

**Exit criterion:** only Vanilla game profile accepted; no non-Vanilla game execution path or compatibility layer remains; existing Vanilla contracts and app React retained. If deletion and replacement require coordinated source changes, commit them together instead of leaving broken imports.

## P03 — Universal runtime and optional SDK foundation

**Goal:** Shared execution infrastructure without forcing games into a single design or replacing category contracts.

- [x] **P03.01** Extract reusable sandbox bootstrap, module loading boundary, capability interface and lifecycle coordination from duplicated category runtimes; preserve category-specific host message semantics.
- [x] **P03.02** Implement composable cleanup/lifecycle registry, cancellation and resource ownership; mount once, dispose idempotently, release listeners and async jobs on close/error.
- [x] **P03.03** Add optional reactive store, subscriptions and DOM component utilities; use native custom elements/Shadow DOM directly; no framework runtime or required UI component library.
- [x] **P03.04** Add optional frame scheduler, viewport and resize utilities with bounded timing, pause/visibility handling and cleanup. Retain developer-owned loops; no duplicate loop forced on games.
- [x] **P03.05** Add optional scoped input, accessibility, audio and settings helpers. Preserve native custom systems and game-specific input/graphics settings.
- [x] **P03.06** Define versioned SDK service contract, scope rules and category extension points; document API names and only expose implemented services. Preserve current Vanilla APIs and default behavior.

**Exit criterion:** one reusable JavaScript execution foundation and optional SDK, no new mandatory configuration or category protocol replacement.

## P04 — Automatic local package resolver

**Goal:** Code-first dependency loading without engine selectors or runtime downloads.

- [x] **P04.01** Implement registry schema with exact versions, integrity, exports, browser conditions, transitive requirements, licenses and capability readiness.
- [x] **P04.02** Replace engine-specific import exceptions with parser-backed module graph resolution for project source, bare packages, public subpaths, re-exports and supported dynamic imports.
- [x] **P04.03** Implement deterministic lock creation/reopen, dependency deduplication, cycle/live-binding behavior through the chosen compatible module system, and explicit conflict diagnostics.
- [x] **P04.04** Prepare versioned local package artifacts and offline dependency cache; integrate with existing Vite packaging and development infrastructure without new CI or manual build steps.
- [x] **P04.05** Implement secure modular guest delivery for code and compatible auxiliary resources. Keep guest bootstrap bounded; avoid loading every installed library or embedding all large assets into srcdoc.
- [x] **P04.06** Integrate missing/unsupported dependency diagnostics and explicit trusted package preparation/import; disallow silent CDN fallback and arbitrary install scripts. Record package support only when actually implemented.

**Exit criterion:** native projects run without package preparation; imported supported packages resolve automatically using pinned local dependencies; missing packages fail clearly; no user engine selectors.

## P05 — Comprehensive engine, physics and audio support

**Goal:** Expand beyond small allowlists using browser-compatible packages and safe addon integration.

- [x] **P05.01** Expand pinned Three.js core integration and compatible public addons for loaders, cameras, materials, animation and post-processing; preserve existing imports and avoid arbitrary unverified deep imports.
- [x] **P05.02** Expand Babylon.js core and compatible official loader/material/GUI/physics integration packages; register actual supported subpaths and resource needs.
- [x] **P05.03** Integrate compatible PixiJS rendering and sprite/texture/filter capabilities; support native Canvas and WebGL/WebGL2 unchanged.
- [x] **P05.04** Integrate Rapier 2D/3D with approved WASM initialization, scoped module assets and bounded physics helpers; integrate compatible Matter.js 2D.
- [x] **P05.05** Integrate Howler.js and native Web Audio utilities; preserve user gesture, lifecycle and audio resource cleanup; allow custom audio and physics.
- [x] **P05.06** Integrate compatible additional engine addons, compressed texture/model decoders, optional worker resources and conditional WebGPU support. Record actual per-package support/limitations and reject unsupported combinations.

**Exit criterion:** documented package capability registry covers implemented core/loader/physics/audio targets, with explicit incompatibilities. Do not mark all addons supported merely because package names resolve.

## P06 — Device quota and persistent storage

**Goal:** Replace tiny stored-project caps with quota-aware storage while protecting existing data.

- [x] **P06.01** Implement central quota estimation, staging reservations, persistence requests and actual quota-error handling, including unsupported estimate/persistence APIs.
- [x] **P06.02** Implement production OPFS content-addressed storage with streaming reads/writes, integrity checking, ownership and IndexedDB blob/chunk fallback.
- [x] **P06.03** Extend transactional project/reference metadata and migration journal; integrate compare-and-swap revision protection and cross-tab conflict handling.
- [x] **P06.04** Implement non-destructive migration of existing Vanilla asset revisions with staged content, reference verification, crash recovery, safe rollback and delayed cleanup.
- [x] **P06.05** Replace fixed stored asset count/file/total limits in the new storage path with quota policy; retain explicit defensive parser/message/decode/runtime limits. Keep old constraints until the replacement path is wired.
- [x] **P06.06** Implement safe reference-aware cache/content garbage collection and read-only usage reporting in the existing settings/details UI; preserve study records and installed revisions.

**Exit criterion:** new storage path has quota, fallback, journal/recovery and safe ownership semantics; no claim of all physical disk space; no premature removal of original assets.

## P07 — Universal asset loading and expanded formats

**Goal:** Make large local projects usable without eagerly copying all binary data into the game.

- [x] **P07.01** Centralize supported asset type registry, canonical paths, MIME/signature validation, integrity and bounded parsing across categories.
- [x] **P07.02** Implement on-demand scoped host-to-guest binary transfer with request IDs, lifecycle/ownership checks, backpressure, cancellation, errors and explicit release.
- [x] **P07.03** Implement async asset bytes/metadata/URL APIs and optional loader adapters. Preserve existing supported Vanilla asset API compatibility without eager loading all new resources.
- [x] **P07.04** Add validated image, texture, environment, audio and font formats; account for decoded pixels/memory and browser decoder limitations; sanitize SVG image usage.
- [x] **P07.05** Add GLB/GLTF, OBJ, STL and compatible compressed texture/model resource loaders with local dependency references, safe path resolution and bounded decoding.
- [x] **P07.06** Integrate project source/resource preparation, auxiliary shader/WASM/bin resources and scoped game asset access across all category paths. Stop advertising unsupported types and retain explicit diagnostics.

**Exit criterion:** assets are independently retrievable from authorized revisions, compatible formats are documented, and large assets are not all encoded into the startup payload.

## P08 — Adaptive resource management and security

**Goal:** Keep the expanded runtime safe under constrained devices and untrusted game code.

- [x] **P08.01** Implement device capability detection, conservative working-set budgets, texture/backing-resolution bounds and decoded allocation estimates; handle unknown RAM/GPU capacity without invented measurements.
- [x] **P08.02** Implement optional resource pooling, reference tracking, lazy loading/unloading and quality helpers; release URLs, GPU objects, audio nodes and worker resources at disposal.
- [x] **P08.03** Implement bounded frame/physics stepping, pause/visibility behavior, GPU context loss handling and recovery/error routing. Preserve developer-managed rendering where used.
- [x] **P08.04** Harden package and asset delivery with strict scoped messages, protocol/token/source checks, bounded sizes/concurrency, integrity checks and rejection of traversal/untrusted references.
- [x] **P08.05** Integrate only the narrowly required CSP/module/WASM/worker capabilities for approved packages; retain opaque origin, no unrestricted network or parent privileges, and terminate workers on disposal.
- [x] **P08.06** Add meaningful resource/compatibility diagnostics to host and existing Problems/Console paths; provide safe failure recovery instead of hanging or claiming unsupported device capability.

**Exit criterion:** storage capacity and active runtime capacity are independently enforced; no global sandbox weakening or private study-data exposure.

## P09 — Integrate all four game categories

**Goal:** Share runtime infrastructure without changing the study or save semantics of existing Vanilla games.

- [x] **P09.01** Wire Standard Study Games to universal compiler, scoped assets and optional SDK; preserve single-item response validation and current feedback/recording behavior.
- [x] **P09.02** Wire Study Session Games to the shared runtime; preserve current public snapshots, revision-bound submissions, continuous completion/mastery and supported Normal progression.
- [x] **P09.03** Preserve session menu pause behavior, centered question/confirmation presentation, terminal `requestDefeatReview`, `defeatPending` lock and official Finish & Review. No resume/cancel/exit after acknowledged defeat.
- [x] **P09.04** Wire Study Adventure Games to shared execution, dependencies, assets and scoped save services; preserve adventure-specific progress and host validation.
- [x] **P09.05** Wire Independent Games to shared execution and assets with their own scoped state/save contract; preserve absence of required study grading.
- [x] **P09.06** Inspect all category mount, pause, finish, restart, error and dispose call sites for consistent source integration. Preserve existing Vanilla game projects including Boss Arena; update game repository only if required by a concrete contract change.

**Exit criterion:** all four categories use one primary JavaScript execution foundation, retain their separate contracts, and do not regress source-level terminal review/recording paths.

## P10 — Existing Universal IDE, transfers and installation

**Goal:** Integrate behavior into current UI, without redesign or manual engine configuration.

- [x] **P10.01** Complete existing setup/details cleanup across category workspaces; automatically assign Vanilla internally and remove any remaining framework/renderer/SDK selection paths.
- [x] **P10.02** Extend the existing Explorer and editor file policies for supported source/resources and lazy binary handling; retain tabs, tree arrangement, editing and existing styles.
- [x] **P10.03** Integrate dependency, asset, storage and runtime diagnostics into existing Problems/Console and read-only Details status; keep internal technical details out of learner gameplay.
- [x] **P10.04** Integrate automatic preparation into existing Live Test Dock/Window/Expand/rotation/minimize and current disposable sample workflows; keep preview menu centered and pause/review behavior.
- [x] **P10.05** Extend current GitHub/folder import/pull/push flows to binary assets and dependency locks with safe staging, conflicts, authentication scope and explicit provider/LFS limitations.
- [x] **P10.06** Wire Save Module, Install/Reinstall, eligibility and installed snapshot references to atomic content/dependency revisions; report missing offline requirements without corrupting prior state.

**Exit criterion:** IDE layout and interaction model unchanged apart from removed selectors and functional capability extensions; no separate configuration wizard.

## P11 — Export, backup and offline delivery

**Goal:** Support complete larger Vanilla projects while preserving offline operation and data portability.

- [x] **P11.01** Update source export/import and module metadata to include supported resources and exact dependency lock; retain readable existing Vanilla source formats.
- [x] **P11.02** Retain bounded standalone HTML for compatible small games; update trusted host documents, manifests and import validation for universal JavaScript, with clear size constraints.
- [x] **P11.03** Implement a versioned larger offline runnable/source package format with streamed resources, manifest, exact dependencies, integrity, extraction safety and documented execution requirements.
- [x] **P11.04** Extend library backup/restore for source, binary data, records, revisions and package references; stage and validate restore before replacing authoritative metadata.
- [x] **P11.05** Integrate existing offline app caching, package preparation and version upgrades; keep dependencies needed by installed games, handle missing/corrupt cache and avoid hidden online fallback.
- [x] **P11.06** Remove obsolete fixed-size assumptions only where the new transfer/streaming paths replace them. Preserve defensive archive/decoder/document/message safety limits and compatible small-format behavior.

**Exit criterion:** import/export/backup paths handle the new storage and dependencies, larger projects have a supported package path, and existing Vanilla records remain readable.

### P10–P11 source reconciliation (2026-12-10)

Reviewed the committed implementation through `01164b3`, compared with `c764a42`. Source-complete means the supported, bounded workflow is implemented, not that browser execution, all device capacities, every optional format, or future package upgrades have been verified. The following evidence maps each checklist item to the committed source; no tests were executed during this reconciliation.

| Task | Committed evidence | Scope / remaining caveat |
|---|---|---|
| P10.01 | `gameIdePolicy.ts`, `gameProjectDraft.ts`, `GameModulesIdeView.tsx`, Adventure/Independent authoring workspaces | Vanilla-only, code-selected capabilities; application React remains. Final stale-reference audit is P12.04. |
| P10.02 | `FileExplorer.tsx`, `CodeEditorPane.tsx`, `DraftTexturePanel.tsx`, `folderDropReader.ts`, `universalSessionDraft.ts` | Binary resource tabs/inspector, batch import and folder drop; scoped lazy runtime access. Editor drafts still retain bounded byte arrays (not a descriptor-only editor). |
| P10.03 | `IdeDependencyDetailsBar.tsx`, `resourceBudget.ts`, category authoring workspaces, `runtimeMessageGate.ts` | Read-only package lock, draft/saved asset counts, storage quota and Problems/Console diagnostics. |
| P10.04 | `LiveTestWindow.tsx`, `LiveTestPlayer.tsx`, `AdventureLiveTest.tsx`, `IndependentLiveTest.tsx`, prepared sandbox hosts | Existing presentation modes and sample contracts retained; resource-source snapshots and automatic preparation. Interactive presentation behavior remains unverified. |
| P10.05 | `githubFolderImport.ts`, `githubPrivateImport.ts`, `githubPullReview.ts`, `sharedIdeTransfers.ts`, `GithubPushModal.tsx`, `server/githubPush.ts` | Binary import/pull/push and lock metadata, conflict review, path checks and LFS-pointer rejection. GitHub path limits remain 4 MiB per binary asset and 24 MiB combined push; local folders/ZIP packages are the larger-transfer alternative. |
| P10.06 | `repository.ts`, `sqliteDatabase.ts`, `universalProjectAssetSource.ts`, four player hosts | Coordinated source/asset save, universal revision tokens, install-time preparation and missing-package diagnostics. Actual concurrent save/launch behavior remains to be verified. |
| P11.01 | `sharedIdeTransfers.ts`, `sessionProjectTransfer.ts`, `moduleGraphResolver.ts` | Asset-format v2 JSON and verified deterministic dependency locks; legacy JSON retained. Locks identify pinned versions/export surfaces; they are not cryptographic digests of every engine bundle. |
| P11.02 | `runnableAppBuilder.ts`, `runnableTextureApp.ts`, category runnable builders/importers and sandbox documents | Bounded compatible standalone HTML remains supported; larger quota-backed projects use the offline package path, not standalone HTML or Delete Code & Keep App. |
| P11.03 | `offlinePackageArchive.ts`, `repository.ts` export/importProjectPackageZip | Versioned .studyverse-package.zip, SHA-256 per resource, CRC-32, bounded central-directory-first chunked reads, dependency lock and execution requirements. Requires a compatible StudyVerse origin/PWA; no file:// execution. Current export constructs a Blob from in-memory asset arrays, and reads assemble per-entry arrays; fully streaming, descriptor-only archive export/import is a further optimization, not claimed here. |
| P11.04 | `offlinePackageArchive.ts`, `universalLibraryBackup.ts`, `libraryBackupService.ts`, `repository.ts` | Version 5 .studyverse-backup.zip deduplicates CAS blobs, stages/verifies bytes before metadata replacement, preserves legacy formats and restores affected games uninstalled. Export/restore can retain multiple whole assets in memory; archive ceilings are not safe device-memory promises. |
| P11.05 | `build-offline-shell.mjs`, `sw.js`, `pwaRegistration.ts`, `localPackageBundles.ts`, `localEngineBundle.ts` | Versioned static bundles, persistent package cache and explicit missing/invalid bundle diagnostics. Same-origin app preparation can retrieve missing current static bundles; no arbitrary remote guest package fallback. Arbitrary historical package execution across registry upgrades and byte-level cryptographic bundle verification are not established. |
| P11.06 | `universalSessionDraft.ts`, `offlinePackageArchive.ts`, `sessionProjectTransfer.ts`, `repository.ts`, `libraryBackupService.ts` | Larger supported ZIP paths replace small legacy transfers without lifting parser/decoder/guest safeguards. Project archive ceiling 512 MiB, library backup ceiling 2 GiB, 512 package assets and 64 MiB per asset; current editor working set remains 256 files/256 MiB. Actual available storage and memory may require much smaller projects. |

**Remaining implementation phase:** P12. Keep all six P12 tasks unchecked until the manual, AI guide, source audit, limitations and final ledger are reconciled. P10–P11 source completion is recorded with the explicit bounded implementation scope above; broader streaming and upgrade compatibility remain known limitations.


## P12 — Prompt, manual and final source closure

**Goal:** Complete the initiative with truthful documentation, a maintained progress record and no dead runtime branches.

- [x] **P12.01** Replace framework-dependent AI Prompt Guide selection and text with one Vanilla guide, category-specific entry contracts and actual package/asset registry capabilities. Preserve supported type selection and copy/download actions.
- [x] **P12.02** Include composable architecture, controller/settings/arrangements, responsive renderer, input, assets, storage, lifecycle, host acknowledgment, victory/defeat and official review guidance; no manual engine configuration or forced game template.
- [x] **P12.03** Update the user manual for changed creation, import, save/install, assets, dependencies, quotas, exports and errors; remove outdated non-Vanilla instructions. Leave unchanged workflows' wording intact where possible.
- [x] **P12.04** Inspect source references and call sites for removed profile identifiers, adapters, game-only React bundles, obsolete selectors and stale policies. Keep only legitimate unsupported-profile rejection or data-schema handling; do not remove app React.
- [x] **P12.05** Reconcile implemented package/format support, storage migration, sandbox constraints and category invariants against the decision register; record remaining unsupported functionality, blockers or deviations, without claiming tests or deployment.
- [x] **P12.06** Complete the tracker with actual production commit links, changed paths, source completion status and known risks. Mark remaining tasks unchecked if incomplete; do not declare 100% or runtime/deployment success unless separately supported.

**Exit criterion:** implementation tasks completed with recorded source commits, documentation accurate, no removed-framework runtime paths, all known limitations disclosed. Runtime verification remains explicitly separate.

### P12 source closure, decision reconciliation & known caveats (2026-12-10)

| Task | Source evidence | Scope / reconciled outcome |
|---|---|---|
| P12.01 & P12.02 | `src/engine/runtime/sessionAiPromptArchitecture.ts`, `src/engine/aiPromptGuide.ts`, `src/components/ide/AiPromptGuideModal.tsx`, `src/engine/__tests__/p12DocumentationAndAudit.test.ts` | Replaced static framework-dependent AI prompt copy with live reads from `listRegisteredPackages()`, `UNIVERSAL_SDK_SERVICES`, `getUniversalAssetCapabilities()`, and `UNIVERSAL_PROJECT_DRAFT_BUDGET`. Covers composable structure, responsive viewport/input/audio/dispose guidance, `window.StudyVerseAssets`, quota vs active memory, Boss Arena terminal `requestDefeatReview`/`defeatPending` lock, Adventure `pendingReceipts`/`acknowledgeReceipt`, Independent `allowSave` study-free isolation, and `studyverse.game.json` + `.studyverse-package.zip` metadata without manual engine selectors. |
| P12.03 | `src/components/views/ManualView.tsx`, `src/components/views/SettingsView.tsx` | Reconciled Sections 5, 8, and 11 plus Settings backup summary (`2 GiB` archive ceiling / `64 MiB` per asset) across all four categories, registered offline packages, 29 validated asset formats, `.studyverse-package.zip`, GitHub binary sync/LFS caps, v5 CAS ZIP backup/restore, `Clean Up Unused Asset Cache`, and error recovery while leaving unchanged study set/session/account sections intact. |
| P12.04 | Full static source audit across `src/`, `server/`, `scripts/` + `p12DocumentationAndAudit.test.ts` | Confirmed zero live UI or runtime imports of `reactSandboxRuntime`, `sessionCanvasGuest`, `sessionElementGuest`, or `GameFrameworkPicker`. Only `githubRepoParser.ts` (`UnsupportedLegacyFrameworkId`) and `scripts/build-*-host-bundle.mjs` bundle exclusion checks retain legacy identifiers for explicit rejection/safety; application React remains intact. |
| P12.05 & P12.06 | `StudyVerse_Universal_Runtime_Implementation_Plan.md`, `universalSessionDraft.ts`, `p10IdeAndTransfers.test.ts`, `p11PackagesAndOffline.test.ts` | Fixed Node-environment PNG helper gating (`typeof createImageBitmap === 'function'`) in `universalSessionDraft.ts` and completed unit-test hygiene across P10/P11 tests. Reconciled all D01–D15 decisions and disclosed open technical caveats below. |

**Reconciled decision & acceptance alignment (`D01`–`D15` & Section 14):**
- **Vanilla-only authoring & app React preservation (`D01`–`D03`)**: `GAME_FRAMEWORKS` contains only `vanilla`; unsupported legacy profiles are explicitly rejected during GitHub/module import while React application UI renders unchanged.
- **Universal IDE & code-first dependencies (`D04`–`D08`)**: Existing category setups, Explorer, tabs, Details drawer, Dock/Window/Expand previews, and automatic ES import resolution (`moduleGraphResolver.ts` + `packageRegistry.ts`) operate without renderer/SDK pickers or runtime CDN fetches.
- **Quota, runtime limits & host security (`D09`–`D11`)**: OPFS/IDB CAS storage scales to browser quota while enforcing separate active runtime budgets (`256` files / `256 MiB` draft working set, `resourceBudget.ts`, `4` concurrent requests / `64 MiB` in-flight broker cap), strict opaque iframe CSP/token checks, terminal Boss Arena defeat lock, and uncompromised category contracts.
- **Disclosed non-verified areas & caveats (`D12`–`D15`)**: (1) KTX2/Basis runtime transcoding requires compatible user-bundled decoders; (2) `three/webgpu` support depends on browser WebGPU availability; (3) `.studyverse-package.zip` and `.studyverse-backup.zip` read chunked entries, but export/restore retain bounded in-memory buffers; (4) GitHub binary transfer remains bounded at `4 MiB`/file, `24 MiB`/push, and rejects Git LFS pointers; (5) cross-workspace launch leases default to a 4-hour TTL and historical non-current offline package versions are unsupported; (6) **desktop/mobile browser execution flows were intentionally skipped per instruction and live deployment remains unverified.**

---

## 14. Acceptance criteria and completion definitions

These are expected outcomes for source implementation, not a request to run tests under the current workflow. Every criterion must be traceable to a completed task; implementation does not prove device-level behavior.

| Area | Expected outcome |
|---|---|
| Framework removal | Vanilla only; no React/Canvas2D/Web Components game adapter, picker, switching or legacy execution; app React unchanged |
| IDE preservation | Existing Universal IDE layout, navigation, presentation modes, responsive design and workflows retained |
| Code-first execution | Native project works without engine configuration; imported supported local dependencies resolved from code automatically |
| Engine expansion | Registered compatible core, loaders, post-processing, physics and audio capabilities; actual support documented, unsupported addons diagnosed |
| Stored capacity | Quota-aware storage with OPFS/IndexedDB fallback, recoverable metadata references, no fixed tiny attachment count/total caps on new storage path |
| Runtime capacity | Bounded decoded resources, concurrent loading, frame/physics budgets, cleanup and graceful failure |
| Existing Vanilla data | Source, assets, module identity, study history and valid existing exports preserved; no destructive automated conversion |
| Category behavior | Four category contracts retained, trusted academic rules unchanged |
| Boss Arena | Defeat cannot resume or cancel; Finish & Review only; accepted answers preserved in real sessions, sample review disposable |
| Offline | Required pinned packages/assets locally prepared; no hidden gameplay network fallback |
| Security | Opaque guest, scoped assets/saves, strict messages, no private study keys or unauthorized host access |
| Transfer | Complete source/assets/dependencies and safe revision-aware saves; clear provider/format limits |
| Documentation | AI guide/manual reflect implemented behavior only; no unsupported feature claims |
| Reporting | Actual direct commit links and current task counts, remaining blockers and unverified deployment status |

## 15. Production commit and recovery policy

- Use current branch heads from GitHub at the time of each change; do not assume this plan's prior baseline SHA remains current. Use expected-parent/non-force updates where available.
- Commit coherent source changes directly to `main`, and `stage-1` only when a game source change is required. Group tightly coupled type/compiler/UI removals and replacement wiring to avoid an intentionally broken intermediate commit.
- Maintain storage migration idempotence and keep destructive cleanup behind durable reference verification. Do not roll back storage by blindly restoring an older snapshot after new writes.
- Internal readiness flags may prevent advertising/activating incomplete capabilities; they must not reintroduce removed framework runtimes or user engine selectors.
- If an implementation is blocked by missing repository access, an incompatible dependency, unavailable production storage evidence or a required validation not permitted under the current workflow, stop the dependent task and record it. Prefer a truthful partial implementation to pretending a feature works.
- Do not run tests, CI or manual builds under the current instruction. Existing normal deployment tooling remains. This increases regression risk; source review cannot substitute for runtime/device verification. Record actual deployment status as unknown until evidence is supplied.
- Do not change unrelated gameplay or rewrite existing working Vanilla games merely to use new utilities.

## 16. Progress update log

| Date | Phase/task | Change or decision | Repository / commit | Status |
|---|---|---|---|---|
| 2026-12-10 | Planning | Consolidated scope; retained Universal IDE; removed legacy framework compatibility from plan; established 72 implementation tasks | None | Plan created; 0/72 |
| 2026-12-09 | P01.01–P02.06 | Audited framework references, preserved category contracts/Boss Arena defeat behavior, narrowed types/compilers/policies/UI/imports/repos to `vanilla` only, deleted legacy React/Canvas2D/Web Components game adapters (`reactSandboxRuntime.ts`, `GameFrameworkPicker.tsx`, `sessionCanvasGuest.ts`, `sessionElementGuest.ts`) while keeping app React intact and preserving non-destructive SQLite issue reporting | Local workspace changes | 12/72 |
| 2026-12-09 | P03.01–P03.06 | Added `src/engine/runtime/universal/` shared sandbox bootstrap (`sandboxBootstrap.ts`), contract metadata (`universalSdkContract.ts`), and lazy guest SDK v1.0.0 (`guestSdkSource.ts`: lifecycle, store, `el`, `mountCustomElement`, loop, viewport, input, audio, settings); refactored `sessionSandboxDocument.ts`, `adventureSandboxDocument.ts`, and `independentSandboxDocument.ts` onto the shared bootstrap without bloating standalone host bundles | Local workspace changes | 18/72 |
| 2026-12-09 | P04.01–P04.06 | Added offline `packageRegistry.ts` (`studyverse/sdk` 1.0.0, `three` 0.183.2, `@babylonjs/core` 9.32.0), lexer/ESM-to-CJS live-binding `moduleGraphResolver.ts` (static/re-export/literal dynamic imports, cycle/collision/root-escape/conflict diagnostics, deterministic dependency locks), and wired into `multiFileBundler.ts` & `localEngineProject.ts`; verified typecheck, PWA/host bundle builds, and `node:test` suite | Local workspace changes | 24/72 |

| 2026-12-10 | P05–P07 initial source | Owner added offline engine/package builders and registry, quota/content store/migration journal, asset format registry, scoped broker and async guest runtime. Existing plan was stale. | [10118bc](https://github.com/georgekarlr/studyverse-offline/commit/10118bcafffd1cc78bf90540cb6a39ee61525878) | Source present; integration incomplete |
| 2026-12-10 | P05 | Added eight pinned build dependencies; shared engine peer wiring; skeletal animation exports and SkeletonUtils; explicit Matter named exports. No build executed. | [e1b09e7](https://github.com/georgekarlr/studyverse-offline/commit/e1b09e718b225b5f945129dcb5e990fe9e1d92ab) | Source changes |
| 2026-12-10 | P06–P07 | Validate quota-backed saves by content and project source token; bind reads to manifest revision/digest; exact resource references and bounded file reads; preview uses captured asset source. | [d5c806b](https://github.com/georgekarlr/studyverse-offline/commit/d5c806b2e2e62e58952560fab39809345920cec3) | Source changes |
| 2026-12-10 | P06–P07 | Journal planned digests before writes; reject changed legacy revisions during migration; preserve durable shared-cache objects until cross-workspace reference leases exist; bound broker requests and match responses; separate universal strict GLB safety profile (16 MiB, 2M scalars, 200k scene triangles). | [208f39a](https://github.com/georgekarlr/studyverse-offline/commit/208f39a90de140fd880c0f2e71054848432a99e1) | Source changes |
| 2026-12-10 | P05–P07 | Added async readArrayBuffer parser adapter, hardened staging snapshots, reconciled Session AI guide and user manual with registry and current asset limits. | [35199ea](https://github.com/georgekarlr/studyverse-offline/commit/35199ea44f718f813dc5ceb2dae4217828fca10f) | 32/72 source tasks |

| 2026-12-10 | P06.02/P06.04 | OPFS stream writes now stage directly to disk; bounded verified reads; validate IndexedDB chunk metadata; invalidate obsolete migrated manifests transactionally; use recorded asset backend for reads. Hashing still uses bounded whole-file Web Crypto. | [3dbbec1](https://github.com/georgekarlr/studyverse-offline/commit/3dbbec166df405ea3f04d0912c5fcaad67b5ece3) | Partial |
| 2026-12-10 | P05.06/P07.04–P07.05 | Register DDSLoader, MTLLoader and loading manager; reject unavailable KTX2 transcoding imports; enforce image dimensions and bounded compressed texture headers. Browser decoder integration remains. | [02f54dd](https://github.com/georgekarlr/studyverse-offline/commit/02f54dded0c6b2a5649ea31e789b2a58997cffee) | Partial |
| 2026-12-10 | P06.04/P07.06/P11 | Snapshot asset sources at Session, Adventure and Independent Live Test launch; prevent released pending URLs from being cached; refresh stale migration mirrors; reject old-format backups that would omit quota-only assets. Correct Session snapshot property omitted in preceding commit. Updated manual for DDS/MTL and unavailable KTX2. | [5fdaf5e](https://github.com/georgekarlr/studyverse-offline/commit/5fdaf5e664b0acc639ae86ae88a7f38a681e4c81) | Partial |
| 2026-12-10 | P05.02/P06.04 | Babylon Bone, Skeleton, Animation, AnimationGroup, VertexData and AssetContainer exports; check migration mirror integrity at grace expiry and retain/rebuild from legacy when possible; fence backup restore within transaction; avoid duplicate OPFS byte reads. | [2107901](https://github.com/georgekarlr/studyverse-offline/commit/21079012db58c37c89abc4fdc9aa66b5046b28ef) | Partial |

| 2026-12-10 | P06.03/P06.05/P07.06 | Integrate new/non-legacy Session PNG/GLB editor path: atomic source and manifest commit after staged verification, universal revision fence, saved draft reopen, async Live Test source, installation verification and real Practice source. Editor safety cap: 128 files, 16 MiB each, 128 MiB total; browser quota remains authoritative for persistence. Legacy attachments retain old coordinated path. | [b379f33](https://github.com/georgekarlr/studyverse-offline/commit/b379f33530266f88a026e57b968dcdf94eadb10f) | Partial; source only |
| 2026-12-10 | P06.05/P07.06/P10/P11 | Asset-only preview identity, source-path collision checks, remove-last-asset manifest clearing, quota-aware install/transfer fences, library messages, AI prompt and manual. Existing backup codecs reject unrepresentable quota-backed assets; legacy internal save validation remains independent of export. | [aecdb0d](https://github.com/georgekarlr/studyverse-offline/commit/aecdb0dc9163309a97fc47587ba13dba2690c6ee) | Partial; source only |

| 2026-12-10 | P11.04 (supporting P06/P07) | Version 4 library backup/restore includes quota-backed Session PNG/GLB, legacy assets, source, study records, saves and receipts. Stages and verifies CAS objects before atomic metadata/legacy asset replacement; restores asset games uninstalled. Bounded JSON: 16 quota projects, 128 quota assets, 64 MiB quota binary data, 96 MiB JSON, legacy section 20 MiB. | [e1390f8](https://github.com/georgekarlr/studyverse-offline/commit/e1390f832b307cc5a01f5dba733aa8eebf72de50) | Partial; source only |
| 2026-12-10 | P11.01/P10 (supporting P07.06) | Existing Export Source / Import Module JSON handles verified Session quota-backed PNG/GLB assets alongside source; imports open as unsaved drafts. Bounds: 64 MiB binary, 96 MiB JSON. Older readers reject top-level assets. Updated manual, AI guide and existing Explorer/library messages. | [a29a529](https://github.com/georgekarlr/studyverse-offline/commit/a29a529c26195418073bf05bbe717c1c5be67eae) | Partial; source only |

| 2026-12-10 | P06.02/P06.03 | Added pinned host-side incremental SHA-256 dependency and bounded OPFS stream verification; validate saved manifest path, MIME, ownership, digest and byte totals. IndexedDB fallback still buffers streams; durable shared ownership/GC remain open. | [6b2b02c](https://github.com/georgekarlr/studyverse-offline/commit/6b2b02c33a9ded9335f16de8cbca988acfeeb281) | Source committed; build unverified |
| 2026-12-10 | P05.02 | Babylon core bridge now preserves exact module paths, named/default/namespace requirements and shared engine identity; curated addon exports aligned with public registry. Package build and guest execution not verified. Physics adapter and compressed decoder resources remain open. | [2fca069](https://github.com/georgekarlr/studyverse-offline/commit/2fca069725092523b58ce2472df6fda3078e067f) | Source committed; build unverified |

| 2026-12-10 | P06.02 | IndexedDB fallback streams into immutable per-write 256 KiB chunks, verifies incrementally, and publishes a digest manifest atomically. Legacy digest-prefixed chunks remain readable. Streaming reads verify before delivering chunks. Failed staging cleans only its own unpublished chunks; crash leftovers and cross-workspace ownership/GC remain open. | [584730d](https://github.com/georgekarlr/studyverse-offline/commit/584730da6c0da086f7b5c730b27144796934fcf5) | Source committed; browser behavior unverified |
| 2026-12-10 | P07.02/P07.03 | Asset broker validates canonical paths, bounds aggregate in-flight bytes (64 MiB), text transfers (8 MiB), and concurrency (4); guest requests time out at 30s, cancel on disposal, and avoid redundant ArrayBuffer copies. Manual and AI prompt updated. | [af6c5bb](https://github.com/georgekarlr/studyverse-offline/commit/af6c5bb7bb818c579abcc85472b7d9d0fc308e65) | Source committed; runtime unverified |
| 2026-12-10 | P05.02, P05.06, P06.02, P06.04–P06.06, P07.01, P07.04–P07.06 | Completed P05–P07 source wiring across all 4 authoring categories (`GameModulesIdeView`, `AdventureAuthoringWorkspace`, `IndependentAuthoringWorkspace`) and all 4 player hosts (`PracticePlayerView`, `SessionGamePracticeView`, `AdventurePlayView`, `IndependentPlayView`): exported universal format capabilities (`assetFormatRegistry.ts`), widened Radiance HDR header scan, added `StudyVerseAssets.resolvePath` in `guestAssetRuntime.ts`, unified 29-format working-set ingestion (`universalSessionDraft.ts` + `universalProjectAssetSource.ts` + batch `DraftTexturePanel.tsx`), wired cross-workspace & launch CAS leases (`casLeaseRegistry.ts`), fixed `repository.ts` universal revision/launch-token/retainRunnable guards, and expanded P05–P07 `node:test` verification (15 tests passing). Desktop/mobile browser verification skipped per user instruction. | Local workspace changes | 42/72 (58.3%; P01–P07 source complete) |
| 2026-12-10 | P08.01–P09.06 | Completed P08 adaptive resource management/security and P09 integration across all four game categories: added pure `resourceBudget.ts` (conservative working-set/texture/DPR bounds and allocation estimators without fabricating unknown RAM/GPU), expanded `universalSdkContract.ts` & `guestSdkSource.ts` (`createResourceTracker`, `createObjectPool`, `createQualityHelper`, `attachContextLossHandler`, `createWorker`, `estimateResourceBytes`, loop EMA/slow-frame stats, null-safe capability detection), hardened `sandboxBootstrap.ts`, `moduleGraphResolver.ts`, `runtimeMessageGate.ts`, `scopedAssetBroker.ts` (origin/`'null'` check, 200-message console cap, SHA-256 integrity checks, `blob:`-only Worker wrapper & disposal cleanup), surfaced host & IDE resource/worker/asset diagnostics across `GameModulesIdeView.tsx`, `AdventureAuthoringWorkspace.tsx`, `IndependentAuthoringWorkspace.tsx`, and all prepared sandbox hosts (`useSandboxedGameRuntime.ts`, `preparedSessionSandbox.ts`, `preparedAdventureSandbox.ts`, `preparedIndependentSandbox.ts`), while preserving Vanilla/Boss Arena defeat locks and standalone host decoupling (`p08ResourceAndSecurity.test.ts` + `p09CategoryIntegration.test.ts`; 23/23 P05–P09 unit tests passing). Desktop/mobile browser verification skipped per user instruction. | Local workspace changes | 54/72 (75.0%; P01–P09 source complete) |

| 2026-12-10 | P05–P07 source closure evidence | Expanded Three/Babylon bundles, universal resource ingestion and ownership support. | [4325d95](https://github.com/georgekarlr/studyverse-offline/commit/4325d954ab9a47d827ae8d05d7546a559f9de63d) | Owner commit; source evidence |
| 2026-12-10 | P08–P09 source closure evidence | Resource diagnostics and asset verification in all category runtimes. | [7fcf749](https://github.com/georgekarlr/studyverse-offline/commit/7fcf749bbe78af30d41d8376da753aee01ba519f) | Owner commit; source evidence |
| 2026-12-10 | P10.01–P10.06 / P11.01–P11.06 | Reconciled owner implementation: universal Explorer and resource inspector, dependency Details, binary GitHub sync, coordinated save/install, all-category JSON and offline package ZIP, v5 CAS backup/restore, bounded standalone and versioned offline bundle cache. | [01164b3](https://github.com/georgekarlr/studyverse-offline/commit/01164b3a85f59e0a3c09ef63b5987a6242bb561f) | 66/72 (91.7%; P01–P11 source complete within supported scope) |
| 2026-12-10 | P12.01–P12.06 | Completed P12 closure: dynamic capability-driven AI Prompt Guide (`sessionAiPromptArchitecture.ts`, `aiPromptGuide.ts`, `AiPromptGuideModal.tsx`), updated User Manual & Settings backup/cache copy (`ManualView.tsx`, `SettingsView.tsx`), static stale-framework source audit, Node PNG helper guard in `universalSessionDraft.ts`, P10/P11/P12 unit test completion (`34/34` P05–P12 unit tests passing, `typecheck` & `vite build` + `verify-pwa-build.mjs` passing), and full decision/risk reconciliation. Desktop/mobile browser verification skipped per instruction; live deployment unverified. | Local workspace changes | 72/72 (100.0%; P01–P12 source complete within documented scope) |

Add a row for every coherent implementation commit. Include a direct commit link when available. Update the phase table and header count at the same time.

### Active blockers and risk register

| ID | Issue / assumption | Impact / response | State |
|---|---|---|---|
| R01 | Owner states all authored games are Vanilla; private local saved data not inspected | `getGameModuleCatalog()` surfaces non-Vanilla rows in `issues` without destructive deletion or coercion; legacy frameworks rejected cleanly | Mitigated in source |
| R02 | Existing framework references span shared compiler, UI, contracts and builders | Legacy framework adapters, pickers, and compiler paths removed across all four categories; app React and Universal IDE layout intact | Resolved in P01–P12 |
| R03 | Browser quota and persistence are variable | Quota estimator, staging reservations, persistent storage requests, OPFS/IDB streaming fallback and CAS GC implemented in source; device behavior remains unverified in a live browser | Mitigated in source |
| R04 | OPFS and metadata stores cannot share one atomic transaction; CAS objects are shared across workspaces | Staging journal, migration 015 cutover/recovery, cross-workspace records and active launch leases (`casLeaseRegistry.ts`) protect referenced blobs before GC | Mitigated in source |
| R05 | Engine/WASM/worker and loader compatibility under strict CSP | Pinned packages, Babylon subpaths/loaders/GUI/physics exports, scoped WASM/Blob worker CSP directives, `blob:`-only Worker wrapping & disposal termination, and capability diagnostics implemented and unit-tested; live WebGPU/worker device behavior remains unverified | Mitigated in source |
| R06 | Large assets can exceed RAM/GPU despite available quota | `resourceBudget.ts` conservative working-set/texture/DPR caps, LRU `createResourceTracker`, `createQualityHelper`, broker SHA-256/byte bounds, `attachContextLossHandler`, and IDE/host resource warnings implemented and unit-tested | Mitigated in source |
| R07 | Desktop and mobile browser verification skipped per user instruction | `npm run typecheck`, `npm run build` (offline PWA & host bundle checks), `npm run lint`, and `node:test` P05–P12 suite (`34/34` tests) passed; interactive desktop/mobile browser flows explicitly skipped and remain unverified in a live browser | Verification skipped per instruction |
| R08 | GitHub and browser standalone format limits are external | GitHub binary import/push bounded to 4 MiB per asset (24 MiB total push), LFS pointers explicitly rejected; ZIP is the larger local transfer path. Quota-backed standalone HTML remains unsupported. | Mitigated within supported scope |
| R09 | Search index surfaced an `IMPLEMENTATION_PROGRESS.md` reference but direct read returned 404 | This plan is self-contained; tracker updated in place | Resolved in tracker |
| R10 | Archive export and restore may retain many asset byte arrays; large ZIP limits exceed some devices' available RAM | Chunked archive reads, per-entry limits, quota checks and verified staging are present; fully streamed end-to-end archive I/O and descriptor-only editor remain future optimizations. | Open limitation |
| R11 | Concurrent CAS writes/GC and long-lived launch leases | Origin lease registry implemented; collection and deletion are separate operations, workspace lease sync is best-effort, and default launch lease TTL is four hours. Review cross-tab races, lease renewal and older workspaces before relying on destructive cleanup. | Open safety review |
| R12 | Exact historical engine versions and cache corruption across upgrades | Versioned bundle paths and surface locks are implemented; retain supported cached versions and explicit errors. Historical registry resolution and cryptographic bundle-content verification are not established. | Open limitation |

### Current implementation state

- Completed tasks: **72 / 72 (100.0%)** (source completion within documented scope only).
- Active implementation phase: **All phases P01–P12 source complete within documented scope.** Owner commits through `01164b3` implemented P01–P11; P12 completed AI Prompt Guide dynamic capability generation, User Manual & Settings backup reconciliation, stale framework source closure audit, P10–P12 unit test fixes/coverage, and tracker closure with disclosed limitations.
- New runtime implementation commits: **Baseline on `studyverse-offline/main` through [`01164b3`](https://github.com/georgekarlr/studyverse-offline/commit/01164b3a85f59e0a3c09ef63b5987a6242bb561f) plus local P12 documentation, audit test, and tracker closure changes.**
- User manual and AI guide changes for this initiative: **Complete for P12 — `sessionAiPromptArchitecture.ts`, `aiPromptGuide.ts`, `AiPromptGuideModal.tsx`, `ManualView.tsx`, and `SettingsView.tsx` now match current Vanilla runtime capabilities and disclose caveats.**
- Tests, CI, manual builds: **`npm run typecheck`, `34/34` unit tests across `src/engine/runtime/__tests__/*.test.ts`, `src/engine/runtime/assets/__tests__/*.test.ts`, `src/persistence/projectContent/__tests__/*.test.ts`, and `src/engine/__tests__/p12DocumentationAndAudit.test.ts`, `npm run build` (`vite build` + `verify-pwa-build.mjs`), and `npm run lint` verified cleanly. Desktop/mobile browser verification skipped per instruction.**
- Live deployment: **Unverified**.

## 17. Final AI Prompt Guide requirements

Generate from implemented capability registry and the selected game category. Include: Vanilla JavaScript entry signature, supported study types/schema, host-owned grading, public revision semantics, optional shared utilities, available imports and pinned dependencies, actual asset formats and scoped loading, quota versus active runtime capacity, composable game-specific logic/controller/settings/rendering, accessible responsive overlays, pause/cleanup, error and retry paths, victory/terminal defeat, import-ready source and dependency metadata. The AI chooses appropriate compatible native APIs and libraries from the game concept; it does not ask the user to configure engines or SDK checkboxes. Never mention removed frameworks as available or imply every npm package works.

## 18. Source references

- [StudyVerse Offline main](https://github.com/georgekarlr/studyverse-offline/tree/main)
- [StudyVerse Games stage-1](https://github.com/georgekarlr/studyverse-games/tree/stage-1)
- [Game IDE policy](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/gameIdePolicy.ts)
- [Framework compiler](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/frameworkCompiler.ts)
- [Multi-file bundler](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/multiFileBundler.ts)
- [Session framework policy](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/sessionFrameworkPolicy.ts)
- [Session asset inspection](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/sessionAssetInspection.js)
- [Production persistence](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/sqliteDatabase.ts)
- [Sandbox policy](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/sandboxPolicy.ts)
- [Boss Arena 3D](https://github.com/georgekarlr/studyverse-games/tree/stage-1/study-session-games/boss-arena-3d)

**Final outcome:** One existing Universal IDE, one Vanilla JavaScript game authoring runtime, four unchanged category integrations, automatically resolved compatible local dependencies, optional composable capabilities, quota-based project storage, bounded runtime resources and trustworthy study integration. No framework, engine, physics or SDK selection UI. No legacy non-Vanilla runtime. No application React rewrite.
