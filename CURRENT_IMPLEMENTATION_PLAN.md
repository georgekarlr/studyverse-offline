# P06 — Study Session Games

**Completed implementation target:** P06 continuous study-session games. **Status:** released to production, automated acceptance passed on the enabled registry; physical-device and live-account testing explicitly deferred, not passed. P07 and Independent Games remain gated. P05 automated acceptance passed; its manual checks were also deferred. See [P05 checkpoint](docs/P05_IMPLEMENTATION_CHECKPOINT.md) and [device checklist](docs/P05_DEVICE_ACCEPTANCE.md).

## Goals and decisions

- One persistent session game across the configured queue, selected at session level. Host owns item progression, timing, answer normalization, grading, finish confirmation and official study records.
- Preserve Standard per-item assignments, Paper Mode, grading, SQLite/IndexedDB, source/runnable compatibility and account gate. No database migration or external dependency in the foundation.
- Reuse HoloSpace and shared editor; no new design system. Initially keep study_session readiness false. Only enable after actual sandbox transport, IDE, installation and Practice all pass.
- Initial protocol v1 uses current-item-only public payload, per-instance token and revision, bounded known request types. One accepted answer per queue entry in the foundation; subsequent retry/edit policy must be explicitly designed to preserve grading-mode parity before activation. Host decides finish/exit. Review at End defers evaluator until completion; immediate feedback is host-generated.
- Host monotonic deadline; no guest time or score authority. Future browser bridge handles readiness, error, diagnostics, resize and cleanup without remounting the game for item changes.

## Before and after / cause and solution

| Specific cause | Before | Planned solution |
|---|---|---|
| Legacy runtime bound to one item | Frame remount on item change | Persistent session stage receives versioned current-item updates |
| Single-item submission lock | One answer then runtime submitted | Host controller tracks accepted answers per queue entry and rejects stale revision |
| Per-item module policy | Practice chooses games per item | Session-level choice requires all included item types supported; incompatible selection rejected |
| Existing timer / finish and grading tied to PracticePlayerView | Local React state + host persistence | Reuse host evaluator and existing recording service with one completion snapshot and durable recording guard |
| Untrusted guest can propose results | Legacy gate only accepts item proposals | Strict session protocol, current-item projection, source/token/revision checks; no private key, database or score channel |

## Architecture

```mermaid
flowchart TD
  A[Existing Practice Setup / shared IDE] --> B[Host queue snapshot and session controller]
  B --> C[Versioned current-item projection]
  C --> D[Persistent sandbox stage]
  D --> E[Validated answer and navigation requests]
  E --> B
  B --> F[Host evaluator]
  B --> G[Host deadline and finish confirmation]
  G --> H[Existing repository / official study history]
  F --> H
```

## UI details

Use existing HoloSpace tokens, sidebar, category heading, responsive editor panels and library cards. When ready, show Games / Study Session Games; multi-select supported active types, existing framework choices only when their session adapter is verified, disposable multi-item Live Test with both check modes. Practice Setup offers Standard versus a compatible installed session game; queue edits revalidate eligibility. Session stage uses existing timer, previous/next, answered count, finish/exit confirmation, accessible controls and fallback. Keep display names, never filenames as application labels. No new visible UI until implementation is usable.

## Step-by-step implementation

1. Implement isolated host-only controller and strict versioned request validation; tests cover all seven types, no grading leak, navigation, replay, timeouts and one completion. **This increment.**
2. Prepare a session-specific compiler/SDK adapter on existing sandbox foundation; actual browser probe persistent instance, strict source/token/phase and feedback messages, no hidden keys, same CSP, error/resize/dispose and local engine compatibility. Preserve legacy item protocol.
3. Wire host Practice session state, monotonic timeout, trusted finish/exit and fallback, retry/edit decisions; use existing durable repository record operation and test single successful record and recovery on failure.
4. Adapt shared IDE policy, multi-type authoring, starter/prompt and disposable session Live Test; test dirty transitions, layout and both grading modes.
5. Connect saved installation and session-level Practice selection; verify entire queue supported, native import/export and Delete Code policy only if format/adapter support is proven; otherwise fail closed. No reinterpretation of legacy runnable v1.
6. Verify automated regression, browser/offline recovery, responsive UI and applicable physical-device/live-account checks; update both manuals only for actual behavior, then enable category. P07 remains gated.

## Acceptance

Both check modes preserve host grading and no premature correctness/reward leaks; one frame survives navigation; only eligible installed games launch; one completion recorded once; preview never persists; invalid/stale/duplicate messages rejected; no regressions in Standard, all P05 tests and backups. No assertion of public readiness until end-to-end verified. Production npm install without a lockfile, npm run typecheck, npm run test and npm run build remain mandatory. The owner has explicitly chosen npm without committed lockfiles; keep the existing checks and verify real npm dependency resolution before switching production deployment settings. No manual change for this internal increment.


### Persistent sandbox increment

Reuse compileMultiFileRuntime with opaque IDs, strict Vanilla JS/CSS/JSON entry and the existing verified local engine bundle capabilities; separate renderSession(ctx) entry. A single opaque-origin frame receives only the versioned current public state after a source/token-validated ready handshake. The SDK exposes getState, subscribe, submit, previous/next and requestFinish/requestExit with explicit revision; no legacy item submission or storage privileges. Mount once; update subscribers; host rejects stale proposals and owns completion. Host disposes via message with a bounded removal fallback; errors and navigation away fail closed. The initial adapter remains internal, no production React integration, PNG assets, other frameworks, compiled/portable transports, console or viewport integration yet. Add those only with tests. Browser fixture tests both grading modes and native/Three/Babylon on the same frame across two items, real WebGL context, blocked parent/fetch, stale revision, finish request and cleanup. npm CI pending.


### Gated Practice host increment

CI run 47179514977 passed 161/161 tests and all prior browser probes plus the six persistent session scenarios. Add a composable Practice host using existing HoloSpace surfaces, host navigation, finish/exit ConfirmDialog and completion review; a sessionModuleId route remains registry-gated. Host-only Edit Answer (Review at End) and Retry Item (After Answering) reopen the current response with a new revision, preserve last accepted answer until a valid replacement and suppress feedback during edit. Guest cannot unlock it. On runtime error preserve a host-only completion snapshot and offer explicit Finish & Review or discard/restart Standard. A single in-memory recorder snapshots host attempts, coalesces concurrent saves, and retries after real staged SQLite failure without duplicating history. No cross-restart idempotency claim. Test actual component with disposable SQLite and injected CAS failure, cancel, replace, complete and retry; no public selector or authoring yet. Remaining: integrate shared results/retry experience, installed source/PNG and full distribution before category activation. Cloudflare npm command confirmed but latest deployment failed at clone_repo for obsolete commit 480d267; canonical still a18fc28, deployment linkage needs verification after repository recreation. No manual change.


### Shared authoring foundation

Prior run 47180680170: offline-restart passed, disposable-browser stopped at TS2367 in test counter (not a product error). Correct fixture narrowing with Number conversions. Extract existing HoloSpace type card picker for Standard single selection and internal session multi-selection. Add validated distinct active type policy, disposable canonical sample queue (at least two entries), multi-file Vanilla renderSession starter with all seven answer controls, stable per-revision input rendering and isolated SessionLiveTest with explicit Run Session and grading mode. Compose internal authoring workspace with shared CodeEditorPane; no public route/save/install or existing Standard policy change. Browser fixture checks selection and persistent preview navigation/completion. Full existing IDE file lifecycle, metadata, import/export, dirty navigation, starter engine controls, console and viewport integration remain pending. CI pending. No user manual changes.


### Gated saved session project lifecycle

Run 47182150858 passed 165/165 tests, P05 regression/offline checks, and P06 persistent sandbox, Practice recording and mixed-type authoring probes. Reuse existing repository staged source-save transaction with explicit internal session source entry point, exact source token and type validation. Keep generic catalog/authoring/backup/import gates unchanged. Source save always uninstalls; installation compiles the saved source under session CSP and verifies the same revision before committing. This is static validation, not proof of successful guest execution. No new schema, asset support or framework. Internal workbench uses shared draft snapshot/dirty file helpers, project name/bundle/description, saved library, reopen, save and install/uninstall, discard/cancel and navigation guard. Browser probe checks saved mixed metadata, preview non-persistence, install and guarded reopen; unit test checks stale revisions and restart. Public category remains disabled; do not expose internal methods to user workflows until compatible backup/distribution and Practice selection. No user manual change. CI pending.


### Session-level Practice selection

Run 47183049183 passed 166/166 tests, both CI jobs and all previous P06/P05 probes. Shared eligibility checks installed editable Vanilla source, exact supported active types, included nonempty unique queue, one-at-a-time layout and no unsupported assets. Existing Practice Setup gets a session-level selector only if the host supplies eligible category records; retains selection on queue/layout changes with a blocking explanation, preserves Standard per-item assignments but disables bulk/per-item controls when selected. App provides session records only through the existing gated catalog. Launch reads the current saved row, fails visibly rather than silently choosing Standard, and validates exact saved token around asynchronous engine preparation. Explicit Standard fallback discards session and uses Standard assignments. Tests cover mixed queue exclusion/reinclusion, Paper Mode, actual setup launch, uninstalled stale selection and real saved source in the Practice recorder fixture. Registry remains false; no manual change. Next backup/runnable distribution and shared IDE integration; no binary support yet. CI pending.


### Category-specific authoring contracts and answer-key boundary

Run 47185642442 passed 167/167 tests and both CI jobs, including saved session selection. Owner identified copied Standard runtime descriptions in a separate working UI. Main was still gated; correct the actual common framework card by extracting shared presentation, separate session policy and verified framework metadata (Vanilla only), session framework stage, and common AI Prompt Guide with session-specific multi-type public schemas, revision-bound renderSession contract and no actual grading data. Standard four-framework policy and study-item JSON generation remain unchanged. Flashcard back intentionally public. Review at End never evaluates on submission, no raw private answer key to guest; After Answering only host feedback permitted. Test all active type projections, prompt distinction, shared cards/guide and mixed Live Test. No premature framework support claim or public activation; React, Canvas 2D adapter, Web Components, full distribution remain pending. No manual change because category remains gated. CI pending.


### React persistent session candidate

Run 47189058486 passed 169/169 tests and both CI jobs, including category-specific contracts and privacy. Reuse existing bundled React/ReactDOM, offline JSX compiler and opaque module IDs. Internal compiler candidate accepts React JS/JSX/CSS/JSON, named SessionGame({state,submit,next,previous,requestFinish,requestExit}), creates one root and sends started only after React commit, renders cloned public snapshots through stable component identity, requires explicit revision, reports uncaught errors and unmounts on disposal. Public and internal authoring/installation/Practice eligibility remain Vanilla-only until candidate unit/browser tests pass; no React framework card, starter, AI contract or saved project support yet. Test both check modes, hook state, real JSX, stale requests, no grading key, completion and effect cleanup. Existing P05 and P06 regression gates unchanged. No new dependencies/lockfiles, schema, manual changes or public activation. Next verify then wire candidate to full policy/source lifecycle/starter/guide; Canvas 2D and Web Components remain pending.


### Verified React authoring integration

Run 47194040750 passed 170/170 tests and both CI jobs, including persistent React root, hooks, grading modes, stale revision, cleanup and previous regression gates. Advertise React in the internal session framework policy, generate named SessionGame JSX starter with shared public answer controls and revision-scoped effects, use framework-specific AI guide, diagnostics and safe source paths. Framework changes explicitly replace starter after dirty confirmation; no silent source conversion. Save/install/eligibility use verified framework policy and existing exact revision checks. Native engine bundles remain Vanilla-only. Added repository reopen and mixed-type browser editor/guide/live/save/install checks. Public registry still gated; no dependencies, schema, lockfiles or manual changes. CI pending. Canvas 2D and Web Components next.


### Persistent Canvas 2D candidate

Run 47267104379 passed 172/172 tests and both CI jobs including React authoring/source lifecycle. Add isolated guest-only canvas helper, one canvas and 2D context per session, CSS-pixel coordinates, capped DPR 3, 4096 side and 4 Mi-pixel backing-buffer budget, responsive ResizeObserver plus animation resize checks, bounded dt 0.05s, onFrame/onResize/onPointer/onKey subscriptions with unsubscribe, focus-scoped keyboard and canvas-local pointer events. Use existing renderSession(ctx) and host grading/revision contract; extend only candidate compiler, not verified framework policy. Explicit cleanup cancels RAF, disconnects observer, removes listeners and canvas on session disposal, even if user cleanup throws. Browser probe both checking modes, actual green pixel, synthetic pointer/key dispatch, resize, canvas identity, stale response, host grading and cleanup. No physical touch/performance claim. New CI pending; after pass integrate selector, starter, AI guide, save/install. Web Components and distribution pending. No dependency, migration, lockfile or user manual changes; public category remains gated.


### Verified Canvas 2D authoring integration

Run 47268464784 passed 173/173 tests and both CI jobs including real Canvas 2D pixels, persistence, resize, synthetic pointer/key events and cleanup. Advertise Canvas 2D in the gated framework policy, use shared revision-scoped public answer controls plus persistent decorative progress drawing. AI contract describes exact callback/viewport shapes and bounded drawing; no grading data or fixed frame rate promise. Shared saved-source and eligibility policy now recognizes Canvas 2D without separate persistence paths. Unit compilation and source reopen checks plus browser framework selection, AI guide, mixed preview, save/install coverage. Public category remains gated; Web Components, distribution and real-device acceptance pending. No dependencies, lockfiles, schema or manual changes. New CI pending.


### Persistent Web Components candidate

Run 47268961069 passed 175/175 tests and both CI jobs including Canvas authoring, previous framework and offline regressions. Add guest-only Web Components adapter for named StudySessionElement extends HTMLElement, reserve one tag per opaque document, assign read-only ctx before connectedCallback, maintain one element and public revision-bound subscription across items, remove on disposal to invoke disconnectedCallback. Shadow DOM style scoping is not an extra security boundary. Reject legacy Standard class entry. Test actual Shadow DOM styles against conflicting document CSS, local state retention, connected/disconnected lifecycle, both checking modes, stale revision, host confirmation and isolation. Keep selector/authoring/saved lifecycle gated to previously verified frameworks pending CI. No dependencies, migrations, lockfiles or manuals changes; public category remains disabled. Next verify then integrate starter/AI guide and source lifecycle. Distribution, final shared IDE route and real-device acceptance remain pending.


### Verified Web Components authoring integration

Run 47270216921 passed 176/176 tests and both CI jobs, including actual persistent custom element, scoped Shadow DOM styles, state retention, read-only ctx, lifecycle cleanup, both checking modes and legacy entry rejection. Add fourth verified framework card, named StudySessionElement starter composing existing revision-scoped answer controls inside Shadow DOM, exact this.ctx prompt contract and shared source/installation/eligibility support. Unit tests compile every active type, repository reopen and browser authoring/guide/preview/save/install verification. Shared architecture remains category-specific contracts atop existing UI and trusted grading. Public category still gated; backup/distribution, Delete Code & Keep App and final shared IDE routing, physical acceptance and production linkage remain pending. No dependencies, migrations, lockfiles or user manual changes. CI pending.


### Session source backup compatibility

Run 47270725171 passed 178/178 tests and both CI jobs; all four session frameworks and authoring/installation verified. Existing backup v1 and v2 already preserve explicit game_type/framework, source tree and supported types. Introduce shared session source shape/static validator (canonical unique source paths, exact entry content, active unique types, supported framework and local engine rules). Apply to internal source save, backup review and repository restore; reset restored session installation flags in both versions; preserve Standard and binary asset behavior, reject compiled/portable session entries and session binary refs until distribution support. Backup restoration does not execute guest code or prove entry runtime behavior. Public category remains gated, so no manual change. Unit integration tests v1/v2 mixed-framework source roundtrip, restored reinstall, persistence reopen, invalid records before mutation and asset association rejection. No version/schema/dependency/lockfile changes. CI pending. Next runnable distribution and separate Delete Code & Keep App, final IDE route and offline acceptance.


### Standalone session runnable candidate

Run 47272586153 offline restart passed; disposable browser stopped at TS7034/TS7005 in the backup fixture, corrected by explicit GameModuleRecord[] annotation in 78ccf61. Introduce a distinct session runnable format/version (not legacy Standard markers) with embedded opaque guest document and trusted local standalone host bundle built with existing esbuild and precached by existing PWA build guard. Split existing mount adapter into prepared-document lifecycle and source wrapper; both use same controller, source/origin/token/revision checks. Fresh token per Play Again; sample queue only, canonical answer keys remain in the outer trusted sample host (not secret from the file owner), never copy actual library data. CSP early, all guest code JSON-escaped in outer document; no guest code executed in host. Standalone HoloSpace-like controls for navigation, edit/retry, finish confirmation, results and replay, no account/persistence. Internal candidate only; no public download/import, compiled backup, source deletion or asset support yet. Browser fixture tests generated documents for four frameworks, opaque nested frame, stable navigation, confirmation, replay and rejection by Standard parser. This is srcdoc browser verification, not actual offline file restart or full grading acceptance; extend file://, response submission and local engines after CI. New CI pending, no dependencies/schema/lockfiles/manual changes. Cloudflare linkage unresolved.


### Standalone build dependency isolation

Run 47275523085 completed typecheck and 180/180 tests (including backup), but both builds failed the generic standalone host size/content guard. The host's session helpers imported deterministicShuffle from the broad gameRegistry, whose eager default starter construction brings editor/compiler code into the standalone graph. Extract the pure shuffle unchanged to a dependency-free module and retain the registry re-export. Add esbuild metafile rejection for editor, guest compiler and persistence modules, distinct size/marker diagnostics and byte/input metrics; retain all safety limits. Prevent replay/mode changes during startup. CI pending; do not enable import or Delete Code until standalone browser verification passes. No manual or public activation change.


### Session runnable import validation foundation

Run 47276047339 passed 180/180 tests, both CI jobs and generated standalone four-framework browser checks; host 22,522 bytes. Introduce bounded text-only parser for exact distinct session manifest/config, matching metadata, strict framework/type/category/version and guest early CSP/token slot/document cap. Never parse imported HTML as a live DOM or execute outer host/sample queue; return only immutable manifest and untrusted guest, use existing prepared sandbox with new token and trusted caller's queue/evaluator. Legacy Standard parser rejects session metadata. Tests cover all frameworks, malformed envelope, oversized payload, duplicate slots, cross-format rejection and real imported isolated guest lifecycle with poisoned outer script. Validation is structural, not signature/authentication or proof of gameplay; in-app guest remains untrusted. Storage, compiled backup, actual Practice selection, user import UI, Delete Code and offline file verification remain gated. No new dependencies/schema/lockfiles/manual changes. CI pending.


### Gated compiled session storage and backup

Run 47276957893 passed both CI jobs on 70df1158, including isolated imported guest browser checks. Introduce separate internal compiled import/list/install methods; validated immutable manifest supplies metadata, new ID per import, uninstalled by default, no replacement or editable source deletion. Existing staged SQLite transaction and exact saved-revision token prevent stale installation. Shared compiled record validation requires exact metadata and no source/portable package; existing v1/v2 backup review and direct restore validate session artifacts, reset install flags and continue rejecting session asset associations. No schema, dependency, lockfile, public UI or manual changes. Tests exercise four frameworks, v1/v2 roundtrip, restart, stale install and malformed rollback. Practice stays source-only; compiled launch, actual offline file acceptance, Delete Code & Keep App and shared IDE route remain pending. New CI pending; Cloudflare linkage and physical/live-account acceptance remain open.


### Gated compiled session Practice integration

Run 47277604230 passed both CI jobs on 4aeee182. Extend the existing session eligibility and actual Practice launch path to validated compiled records, not a new player. Read the exact requested saved record and compare its token at mount, reject malformed metadata, source contamination, asset references and incompatible queue/layout. Compiled imports use the existing isolated imported guest mount; no outer executable/sample queue or remote engine preparation, fresh token and trusted current-library grading/recording. Source path retains existing async local engine preparation and revision recheck. Existing setup controls, HoloSpace host confirmation, retry/fallback and completion UI are reused; category remains gated. Extend unit eligibility and real browser setup/Practice probes to saved compiled games, both grading modes, poisoned outer host, distinct real library question, persistent navigation, exact replacement, failed-save retry, stale uninstall. No new schema, dependencies, public UI or manuals changes. New CI pending; Download/Import UI, same-ID atomic Delete Code, actual offline file acceptance and final IDE integration remain pending. Cloudflare linkage and device/live-account evidence remain open.


### Gated session distribution UI

Run 47279024818 passed both CI jobs on 0b3df0a. Adapt the existing HoloSpace GameModuleLibrary to a narrow shared presentation contract with session-specific import accept/labels and optional unsupported GitHub/Delete Code actions. Internal session workbench exposes a library view without discarding editor drafts; source and compiled records use their existing saved revision lifecycle. Download saved source compiles a standalone sample session; re-export of imported records rebuilds trusted local host and sample queue from validated manifest/guest only, never republishes imported outer HTML. Import reads bounded fatal UTF-8, validates text, creates separate uninstalled ID and never shows the filename. Install/uninstall and delete use exact tokens; dirty same-project installation blocked and deletion guarded. Add actual browser card export capture, malformed and poisoned import, explicit install/uninstall and trusted re-export. No public route activation or manual/schema/dependency changes; CI pending. Next atomic Delete Code & Keep App, offline file verification and final IDE integration. Cloudflare linkage and device acceptance open.


### Gated atomic Delete Code & Keep App

Run 47281423248 passed both jobs on 43a50aa. Add separate session conversion repository method: snapshot exact token, require editable nonbinary session source, compile through existing trusted standalone builder, validate manifest/guest and metadata before staging, recheck exact saved token inside existing durable SQLite CAS transaction, update same row to compiled and clear source/files/entry together. Keep ID, created timestamp, metadata, supported types and installation state; no new schema. Compilation is structural validation, not proof of arbitrary gameplay; recommend prior Live Test and editable backup. Shared library Delete Code supports mixed session types; confirmation distinguishes full deletion, blocks dirty same-project draft, preserves editor on failure and resets it only after successful conversion. Extend actual browser UI cancel/dirty/install/convert coverage and four-framework real staged failure/rollback, reopen, retained sandbox startup/navigation, backup roundtrip; unit stale/non-session rejection. Public gate unchanged, no manual/dependency/lockfile changes. CI pending; actual file:// offline acceptance and final shared IDE route remain pending; Cloudflare/device/live-account gates open.


### Actual standalone session file acceptance fixture

Run 47282022265 completed both jobs successfully on de92997, including atomic conversion. Extend developer-only disposable-browser job with actual four-framework library-card filesystem downloads, using a separate synthetic workbench page (never production route). Stop the owned Vite process, verify loopback is unreachable and enable Chrome offline conditions before opening each real file:// path. Through WebDriver inspect opaque guest (including Web Components shadow root), submit flashcard and incorrect choice, replace with correct choice, verify both answer-check modes, persistent navigation, finish/cancel, trusted 100% final grading, cleanup and Play Again. Require existing distribution/compiled Practice/conversion report markers. No production app route, dependencies, schema or manuals changed. This verifies standalone downloads from the development workbench, not installed session recovery in the built PWA, physical hardware or live-account acceptance. New CI pending; final shared IDE integration and public activation remain gated; Cloudflare linkage unresolved.


### Shared gated Games & IDE route

Run 47282555381 passed both jobs on 8eb1ea7, including actual offline file tests. Introduce the production category dispatcher with registry readiness check and separate keyed Standard/session workspaces. Keep registry false; no public bypass or hidden route. Session candidate reuses existing GameWorkspaceHeader, library cards, multi-type-aware GameSetupStepper, editor and isolated Live Test. Shared header accepts narrow presentation policy and optional unsupported GitHub actions, adds busy controls without changing Standard behavior. Route candidate starts on library, keeps editor drafts across tabs, registers existing navigation guard and warns on browser unload while dirty or busy. Configure Study Session delegates to existing host callback only with installed records and study items. Test production fail-closed gate, candidate shared header/stepper, dirty tab preservation, cancel navigation, save/install callbacks and Standard route isolation. New CI pending; full production PWA recovery with session fixtures, file lifecycle parity and remaining applicable device/live-account checks still required. No public route activation or manuals/dependencies/schema changes.


### Shared session File Explorer

Run 47283039995 passed both jobs on a0c1bb3. Replace session flat file buttons with existing HoloSpace FileExplorer, search and editor line jump. Extract pure session tree mutations reusing folder helpers, validated framework extensions, case-insensitive path and file/folder collision checks, no silent import overwrite, protect current entry from deletion. Preserve tab/entry identity on moves, keep baseline unchanged until save. Strict session folder reads use fatal UTF-8, 2 MiB per file, 10 MiB total and 256 entries; stale async results rejected by draft identity and operation revision. Standard reader behavior unchanged. Empty folders are temporary editor organization (no persistence schema change); rename does not rewrite imports, fix diagnostics before save. Hide unsupported standalone module JSON import and use session-specific entry predicate. Unit mutations and actual shared route Explorer browser probe. New CI pending; further shared IDE tooling and built-PWA recovery before activation. No public/manual/schema/dependency changes.


### Shared session IDE console and shortcuts

Run 47285517913 passed both jobs on 0e7307b. Reuse existing Quick Open, keyboard shortcut guide, Problems/Console and File Explorer search focus. Workspace shortcuts active only in code view and outside dialogs/busy states; existing editor handles find/comment/duplicate/indent/save/run, defaultPrevented avoids double actions. Diagnostic file links jump to real source paths. Optional preview-only console bridge wraps log/info/warn/error in the opaque guest; bounded primitive text, object placeholders without JSON serialization, independently validate exact envelope/source/origin/version/token/phase and cap 200 messages per run, strip controls, no grading or persistence channel. Normal console.error is nonfatal; uncaught runtime/prepare errors appear in console and existing error UI, new run clears output. Existing compiled format and Practice/standalone runtime do not opt in. Browser route tests Quick Open, search focus, shortcut guide, real logs, nonfatal/fatal recovery, wrong-source rejection and Clear. No public activation/manual/dependency/schema changes. New CI pending; built PWA session recovery and remaining optional IDE tooling before activation.


### Persistent session Live Test display controls

Run 47290813377 passed both jobs on d56d070. Extract common device preset selector and custom dimension control from Standard LiveTestWindow, reuse existing preset sizes/clamp. Session preview offers available space, phone/landscape/tablet/desktop/custom and rotate; fixed-size CSS-pixel viewport uses scroll rather than scale when oversized. Display docked, floating anchored panel, minimize/restore and CSS expanded view with Escape to dock; keep exact same iframe/DOM location and effect dependencies independent of display dimensions. No portal/reparent or new session on display changes. Explicit Run and grading mode changes still restart; editor Run no longer remounts viewport controls. No native fullscreen or draggable/resizable floating window parity in this increment. Browser probe checks actual dimensions, clamp and unchanged frame/item through all transitions. No real device emulation beyond CSS viewport, no production activation or manual/schema/dependency changes. New CI pending; production PWA session recovery next.


### Built-PWA session restart acceptance

Run 47291442958 passed both jobs on 06c42c8. Extend existing production loopback synthetic account restart harness with an explicitly build-flagged acceptance page, included only when all three loopback fixture environment values match; normal deployment build must exclude page and its precache path. Page uses actual AuthProvider/AccessGate, exact disposable owner, real account IndexedDB/SQLite, existing internal source/compiled storage and actual Practice Setup/SessionPracticeLaunchView. Before closing Chrome, seed four framework source plus compiled projects (poison outer host, import uninstalled then explicitly install) and distinct two-item library queue. Compare exact record and queue digests after server stop/offline profile restart; verify each saved game via actual selection, isolated guest controls, both check modes across source/compiled, answer replacement, stable frame, host finish/cancel and durable result counts. Second offline restart checks 8 sessions/16 attempts/8 correct choice results and unchanged records. Existing Standard PWA and standalone probes remain required; host bundle cache digest added. No runtime feature flag, production route or auth bypass; test page never built in ordinary deployment. CI pending; actual device/live-account and Cloudflare deployment linkage remain open, no public activation/manual change.


### P06 restart acceptance harness corrections

Run 47292432904 failed before recovery: disposable-browser TS2741 missing installed in fixture SaveCustomGameModuleInput; offline-restart built fixture successfully but old main-entry-only environment guard failed because shared auth configuration moved into a modulepreload chunk. Explicitly save source uninstalled then install via existing repository method. Verify both fixture markers across each built HTML entry and its referenced JS/preload chunks, still refuse non-fixture builds. Wait for trusted host to accept replacement before navigation. Register existing sessionProjectFiles.test.ts in explicit npm test command (previously typechecked but not executed by npm test). Keep all recovery assertions and public readiness gate; no manual changes. Corrective CI pending; no claim of completed PWA acceptance.


### P06 offline guest DOM acceptance correction

Run 47293423997 on ae55489: disposable-browser completed typecheck, unit tests, normal production build and all browser probes. Offline-restart successfully built the isolated multi-entry PWA, seeded eight installed projects, verified complete cache, stopped HTTP server, restarted Chrome, recovered offline account and exact engine/WASM bytes, reopened Standard Three/Babylon source and reached the first restored compiled Canvas 2D practice session after matching exact record/item digests. It then timed out on Reveal Answer: guestAction fell back to Document.textContent (always null) instead of rendered game-root text. Keep the exact actual-library question assertion, but select visible h3 in game-root or Web Components shadow root and only visible enabled buttons; log bounded synthetic guest headings/buttons on failure. Log explicit digest checkpoint and correct synthetic arithmetic explanation. No runtime/security/production readiness change. All eight gameplay completions and second restart remain unverified until corrective CI passes; physical-device/live-account/deployment acceptance remain open.


### P06 automated recovery accepted; public-route candidate verification

Run 47295713342 on 146e7c4 passed both jobs (188/188 tests, all disposable browser probes, eight actual source/compiled offline completions and 16 attempts after second restart; Standard PWA/standalone checks retained). Prior fixture bypassed only registry readiness at explicit internal component boundary; close the actual public-route evidence gap with a separate CI-only temporary readiness literal patch, exact loopback environment required, original source restored before test, no published artifact or runtime flag. Normal gated job remains required. Candidate uses AppShell navigation, public catalog, actual shared source Live Test, Standard isolation, source-only actions and real Configure Study Session/PracticePlayerView for eight restored games; fixture used only for seeding/read-only digest and result checks. See docs/P06_RELEASE_ACCEPTANCE.md for evidence and manual/live/deployment gates. New CI pending. Production registry false, no public or manual changes. Four moderate npm audit warnings reported, not yet triaged; physical/live-account and Cloudflare linkage remain open.


### P06 public-route acceptance passed; release preflight

Run 47297212407 passed all three jobs including actual public candidate navigation, shared IDE, all eight offline Practice sessions and second-restart 16 attempts. Automated readiness evidence complete. Cloudflare Pages still points to studyverse-offline1 (different repo ID) and canonical a18fc28; attempted source-only API correction returned but independent read-back unchanged, so no linkage repair or deployment claim. Preserve domains/settings; reauthorize canonical GitHub repository and verify source ID before release. Added separate disposable npm lock-only audit job (full/production-only, no scripts/fixes, temporary lock removed; independent resolution), to identify prior four moderate advisories. Public flag remains false pending audit triage and owner physical-device/live-account decision; see docs/P06_RELEASE_ACCEPTANCE.md. No user manual, dependency or schema changes.


### P06 build-tool audit remediation

Run 47297940944 passed all four jobs. Independent npm audit: 4 moderate dev-only findings through vite-plugin-pwa -> workbox-build -> glob/minimatch, 0 production-only. Replace only the unused external build-time generator, not runtime caching: native Node deterministic SHA-256 revision list of public dist assets after copy, static equivalent manifest and explicit link, same self-contained service worker/registration, fail closed missing/oversize/symlink/fixture contamination. No new dependencies or lockfile; remove PWA plugin client type reference. Register build-shell and existing offlineState tests, run all previous CI jobs, expect a one-time shell revision refresh. New audit and regression evidence pending. Cloudflare still linked to old repository; physical/live-account acceptance open; public readiness false, manuals unchanged.


### P06 security remediation and source linkage verified

Run 47298697272 on e233819 passed all four jobs: 195/195 tests, both audit scopes zero known findings, ordinary build, all standalone probes and both gated/public-route eight-session offline recovery and second-restart persistence. Cloudflare dedicated Git source disconnect/reconnect repaired replacement repository linkage; read-back verified canonical repo ID 1482519509 (previous 1470561567). Existing project, custom domains, main branch, npm build command and dist unchanged. Canonical deployed commit was still a18fc28 at read-back, so successful deployment remains unverified. No explicit deployment trigger; subsequent main push may automatically build. Manual physical-device/live-account gates remain open or require explicit owner deferral before public activation. Registry remains false; no user manual, runtime or schema changes.


### P06 verified deployment and responsive acceptance

Cloudflare canonical deployment fd179e5 succeeded 2026-12-04T08:39:45Z from corrected main source, no fixture env flag. Automated readiness and security already passed on e233819. Improve Practice Setup responsive footer (long summary and two actions previously forced into one row; now mobile stacked/wrapping with dynamic max-height and shrinkable scroll body) using existing design. Extend public-route candidate for Vanilla compiled portrait 390x844 and source landscape 844x390; real drawer, category active/close, trusted host touch controls with hit tests, footer bounds, no horizontal page overflow, confirm initial focus, both check modes, second restart exact eight sessions/16 attempts. Guest actions remain DOM based; emulation is not representative physical-device or live-account evidence. CI pending. Public flag false; no manual change, explicit owner deferral still required for untested manual gates.


### P06 responsive acceptance passed; final synthetic access-denial verification

Run 47300547878 passed all four jobs, including actual public-route emulated portrait/landscape touch checks, and Cloudflare production deploy 03ee937 succeeded 08:48:01 UTC. Add distinct never-signed-in browser profile with cached public shell, server-stopped offline restart and denial of both normal workspace and cached isolated fixture; verify disabled sign-in and no account data, no auth/billing calls, cleanup. No app logic change. Final CI pending; if passing, remaining physical-device/live-account gates require actual authorized observations or explicit owner deferral. Do not activate merely from generic continuation or equate CI with live evidence. Manuals unchanged.


### P06 final automated acceptance complete

Run 47303441363 at 6274ce5: all four jobs green, 195/195 tests, zero known npm findings in both audit scopes, gated and actual public-route offline restart, emulated portrait/landscape, eight projects/16 attempts, never-authenticated cached profile denied both normal and fixture routes offline in both builds. Cloudflare canonical/latest 6274ce5 deployed successfully at 09:07:36 UTC, correct repo ID/main, no fixture flag. No known automated blocker remains. Await actual representative physical-device and live-account acceptance or explicit owner authorization to defer those manual gates and activate. No new implementation milestone solely to avoid that decision; production readiness remains false; P07 stays gated. No user manual change.


## P06 public activation — 2026-12-04

Owner explicitly authorized deferring physical-device and live-account testing and activating P06, with P07 gated. Prior final run 47303441363 passed all four jobs, 195/195 tests, both audit scopes zero findings, real public-route and mobile-emulated offline recovery, exact 16 attempts and denied never-authenticated offline access. Cloudflare deployed 6274ce5 successfully. Manual checks are DEFERRED, not passed. Activate only study_session; Standard unchanged, study_adventure/independent false. Reuse current HoloSpace shared workspace and distinct persistent session runtime. Catalog validates source/artifact contract and excludes asset associations, generic install delegates to session-specific exact revision validation, generic Standard save/import remains separate. Registry/navigation, backup and editor tests now assert public visibility and explicit install; CI tests the committed enabled registry and an isolated temporary closed-gate rollback build restored before tests, no production fixture. Both manuals document the new workflow and constraints. No schema or dependency changes. New activation CI and deployment verification pending; continue manual follow-up when authorized device/account is available. P07 remains gated.


## P06 release verified — 2026-12-04 UTC

Activation [40ffe23](https://github.com/georgekarlr/studyverse-offline/commit/40ffe23be4020b627935f01e930dfdb1ecfec34e) passed [CI 47307625498](https://github.com/georgekarlr/studyverse-offline/actions/runs/47307625498) in all four jobs. 195/195 tests, typecheck and ordinary 66-asset production build; independently resolved full and production-only audits report zero known findings. Disposable browser verifies the actual enabled shared IDE and library, source/compiled distribution, standalone files and persistent preview. Public-route recovery tests the committed registry, all four frameworks in source and compiled form, emulated 390x844 portrait and 844x390 landscape, trusted grading, replacement, eight sessions and 16 attempts retained across second server-stopped restart, and never-authenticated offline denial. Separate isolated closed-gate rollback build passed; registry source restored. Cloudflare canonical and latest production deploy 8ac29a1e-556f-4506-accc-9b0f77c8a40a succeeded at 09:34:26 UTC from 40ffe23, correct repo ID 1482519509/main and fixture env flag absent. Both manuals updated in activation. P06 is live with explicit manual acceptance deferral; no known automated blocker. Real physical-device/live-account checks remain deferred and should be performed when available. P07 and Independent Games remain gated. This evidence-only commit does not change user-facing behavior or start another phase.
