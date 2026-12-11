# StudyVerse Offline — Application Continuity, Routing, Recovery and PWA Update Implementation Plan

Last updated: 2026-12-11 (Asia/Manila). Target: `georgekarlr/studyverse-offline`, production `main`. This is a living development document, not an application screen. Companion: [Graphics and Asset Runtime Implementation Plan](StudyVerse_Offline_Graphics_and_Asset_Runtime_Implementation_Plan.md). Preserve that plan; this plan covers application continuity, not a renderer redesign.

## 1. Implementation progress

**10/10 original phases have source implementations; corrective review is in progress. Only Phases 01–02 remain closed (2/10, 20% by phase count).** Code implementation across Phases 03–10 is complete alongside the previously committed Phases 01–02; device acceptance (Section 17, 0/13) and production deployment verification remain tracked separately. No automated test files, CI runs, or benchmarks were added or executed.

| Phase | Scope | Implementation | Evidence |
| --- | --- | --- | --- |
| 01 | Standard Study game launch stability | Complete | [8e5fcaa](https://github.com/georgekarlr/studyverse-offline/commit/8e5fcaac0916c24b86023842c40f71507bc56444) |
| 02 | Shared compact Session Game menu | Complete | [6a6a06c](https://github.com/georgekarlr/studyverse-offline/commit/6a6a06c038c50beb95ec9a4b0d522f1ccb369e5a) |
| 03 | Application lifecycle coordinator | Hardening / acceptance pending | Source implemented (`src/runtime/lifecycleCoordinator.ts`); build verified |
| 04 | Non-blocking account verification | Hardening / acceptance pending | Source implemented (`src/auth/AuthProvider.tsx`, `src/auth/AccessGate.tsx`); build verified |
| 05 | Persistent router and navigation guards | Hardening / acceptance pending | Source implemented (`src/routing/appRouter.ts`, `src/App.tsx`); build verified |
| 06 | Account-scoped recovery storage | Hardening / acceptance pending | Source implemented (`src/persistence/recoveryStore.ts`, `src/persistence/repository.ts`); build verified |
| 07 | Study progress and completion recovery | Hardening / acceptance pending | Source implemented (`src/services/studyRecovery.ts`, host players & completion recorder); build verified |
| 08 | Study editor and Game IDE recovery | Hardening / acceptance pending | Source implemented (`StudySetEditorView`, `GameModulesIdeView`, authoring workspaces); build verified |
| 09 | Independent PWA deployment updates | Hardening / acceptance pending | Source implemented (`updateManager.ts`, `pwaRegistration.ts`, `sw.js`, `SettingsView`, `_headers`, `build-meta.json`); build verified |
| 10 | Final integration and user manual | Hardening / acceptance pending | Source integrated, `ManualView` updated, `npm run build` / `tsc` clean |

- [x] Phase 01 — Standard Study runtime stabilization committed.
- [x] Phase 02 — Compact Session Game menu committed.
- [ ] Phase 03 — Application lifecycle.
- [ ] Phase 04 — Background account verification.
- [ ] Phase 05 — Persistent URL routing.
- [ ] Phase 06 — Recovery storage.
- [ ] Phase 07 — Study progress recovery.
- [ ] Phase 08 — Editor and IDE recovery.
- [ ] Phase 09 — PWA updates.
- [ ] Phase 10 — Integration and manual.

### Progress maintenance rule

Update this document in each bounded production implementation commit: update phase status, check only implemented tasks, recalculate completed/total phase count, record date and commit evidence (use previous commit references or a descriptive commit subject for the containing commit; never predict its hash), identify outstanding work and unresolved limitations. Keep implementation, deployment and device verification distinct. If only some tasks are implemented, mark the phase In progress and do not increment the completed count. A regression or rollback reopens affected tasks and phases. Preserve the acceptance checklist until actual user/device evidence exists; never mark it passed solely because source was committed. Do not add test files or run manual CI, automated tests or benchmarks. Source review and GitHub ref verification are permitted. Do not misrepresent unverified behavior.

### Baseline and completed work

- Offline baseline before this plan: `6a6a06c038c50beb95ec9a4b0d522f1ccb369e5a`.
- Phase 01: fixed launch snapshot per Standard Study question visit, asset source and lease stability, duplicate frame load detection, manual update. User reported desktop and mobile games worked after repeated browser refreshes; exact original reload trigger and all runtime paths remain unverified. Repository assets still validate current revisions; this is not an immutable historical asset API.
- Phase 02: shared compact trigger matches Study Standard: menu icon, current item/total and optional timer. Title, pass/round, answered count and session-specific controls remain in expanded dialog. PR #9 merged; no new PR required. Source committed; device appearance unverified.
- Related but out-of-scope Games baseline: [bf175c0](https://github.com/georgekarlr/studyverse-games/commit/bf175c01f9f0cd701e91b7ada20048b35be650e6) on `stage-1`, Crystal Arena selected crystals open the existing review/submit confirmation; bottom actions only Attack, Dash and Blink. Game re-import/pull needed for that independent change. Do not count it in this plan.

## 2. Goals, decisions and constraints

- Resume an existing game or editing workspace when a mobile browser/PWA process survives suspension; recover durable work when it does not.
- Account verification should not block an already authorized workspace merely because a network request is pending. Preserve secure account isolation, revocation, membership expiry, clock rollback protection, existing encrypted storage and authoritative verification.
- Add real URL routes, history navigation and per-account last-location recovery. A route is not a session checkpoint; both are required.
- Preserve authoritative study order, answers, results, progress, review passes and timing across refresh; protect incomplete work and avoid duplicate official records.
- Make installed PWA update detection independent of a browser tab. Retain offline-first launch, verified shell replacement and user-controlled restart.
- Keep existing Holo styles, layout, colors, touch targets and accessibility; reuse controls and dialogs. Do not display implementation filenames or raw internal errors in new player-facing UI. Do not change essential existing IDE file navigation.
- Use composable pure policies, storage adapters and narrow lifecycle hooks. No new external dependency unless separately justified. Use browser History API and centralized route codec by default.
- Keep StudyVerse Games, WebGL renderers, host grading, SDK compatibility and the recent game restart fix unchanged. No blanket fallback renderer or automatic retry loop.
- Direct production commits to `main`, bounded phases, no new branches/PRs, manual CI, automated tests, test files or benchmarks. Automatic hosting deployments may occur. Preserve data and update only user-manual sections whose user-facing behavior changes.

## 3. Source observations, specific causes and solutions

| Source area | Existing behavior / risk | Specific solution |
| --- | --- | --- |
| AuthProvider / AccessGate | Connection events publish checking mode; access gate hides eligible workspace during checking. Focus/visibility can trigger verification. Cold boot starts checking with no record. | Separate verification activity from authorization. Keep valid same-owner workspace visible, stable and mounted. Verify cached record securely at cold boot, revalidate when due; actual denial/expiry remains blocking. |
| App Workspace / navigationState | Route initialized to dashboard; selected set, category and launch configs are in React memory; main keyed by route. | Typed route descriptors, History API, validated restoration after account workspace opens; explicit resource/session IDs and guards. |
| PracticePlayerView | Queue, index, answers, checked results, rounds, timer and completion recorder are in memory. | Versioned host-owned checkpoints; rehydrate once before mount; stable visit keys; explicit timer policy. |
| SessionGamePracticeView / sessionController | Per-round launch and authoritative controller state held in memory; public state insufficient for full reconstruction. | Trusted snapshot/restore contract for controller, queue, mastery/review and completion. Fresh runtime token after process loss. |
| sessionCompletionRecorder | Deduplicates repeated saves within one process only. | Durable activity/round completion ID and SQLite uniqueness/transaction; retry from existing receipt. |
| StudySetEditorView / studyService | Autosave and local draft buffer already exist; draft key uses set ID; selected UI and pending raw edits may be lost. | Extend existing draft recovery, owner-scope keys, preserve selection/mode and valid raw drafts; migrate legacy drafts only when ownership can be verified. |
| GameModulesIdeView | Dirty tracking and beforeunload guard, but in-memory source edits and candidate assets. | Account/project draft checkpoints with bounded asset staging, baseline revision checks, recovery/merge decision and persisted UI state. |
| Adventure / Independent | Existing persistent game save contracts; route launch configurations in memory. | Restore host launch descriptors, use existing compatible saves/receipts and existing explicit continuation semantics; no invented guest snapshot capability. |
| pwaRegistration / service worker | Cache-first navigation; focus checks readiness, not freshness; update state tied to controller transitions. Offline-ready does not prove running build latest. | Build metadata, foreground/network/periodic/manual checks, worker version handshake and explicit safe restart; preserve old shell until replacement complete. |
| Cloudflare hosting | Deployment cache rules and exact production URL not yet verified. | Inspect actual configuration, set revalidation for shell/metadata/worker, immutable only for content-hashed assets, SPA fallback; verify origin consistency before assuming staleness. |

Mobile observations support these source risks; they do not prove a specific OS termination or Cloudflare cache cause.

## 4. Architecture

```mermaid
flowchart TD
  A[Desktop or mobile browser] --> C[Shared lifecycle coordinator]
  B[Installed PWA] --> C
  C --> D[Account authorization and background verification]
  C --> E[Persistent router and history guards]
  C --> F[PWA version and update manager]
  D --> G[Stable account workspace]
  E --> G
  G --> H[Standard and Session study hosts]
  G --> I[Study editor and Game IDE]
  G --> J[Adventure and Independent hosts]
  H --> K[Versioned recovery service]
  I --> K
  J --> K
  K --> L[Account-scoped IndexedDB and existing CAS assets]
  K --> M[SQLite official completion transactions]
  F --> N[Verified service worker shell]
  N --> O[Safe update restart]
  O --> E
```

Each subsystem owns its state: authorization owns entitlement and identity; router owns location; activity controllers own authoritative work; recovery store owns durable versioning; update manager owns application builds and cache transitions. Lifecycle coordinator dispatches events, not a monolithic global state machine. No auth/update/viewport event may replace a game iframe or its launch token just because metadata changed. Actual logout, revocation, deliberate exit, navigation and explicit runtime retry remain controlled lifecycle boundaries.

## 5. Phase 01 — Standard Study stability (complete)

- [x] Pin launch configuration and universal asset source for the current question visit.
- [x] Retain stable attempt inputs and best-effort asset lease.
- [x] Detect unexpected same-session iframe reload and surface safe interruption.
- [x] Preserve existing renderer and manual guidance.

Before: changed input identities could regenerate runtime document. After: ordinary renders retain the same visit snapshot. Do not undo this behavior in later routing or recovery phases. Device observation: user reported gameplay working after update; no universal browser verification.

## 6. Phase 02 — Compact Session Game menu (complete)

- [x] Share Study Standard compact floating trigger and its CSS.
- [x] Show current item/total and optional timer, not a long title or full progress string.
- [x] Retain title, pass/round, answered count, session controls and accessibility in expanded menu.
- [x] Preserve pause/resume and existing gameplay instance.
- [x] Update manual.

Before: large floating panel with game name, item/pass and answered count. After: compact icon and current item/total at existing safe-area position, minimum 44px touch target, same Standard design; detailed dialog remains. No device visual confirmation.

## 7. Phase 03 — Application lifecycle coordinator (complete)

Goal: retain live instances through ordinary app switching; distinguish suspension from destruction.

Before: overlapping focus, visibility and network events can trigger work independently. After: coherent foreground/background transitions; background events do not imply a new launch.

- [x] Build composable event subscription with cleanup and coalescing for visibility, focus, blur, online/offline, pagehide/pageshow (including persisted BFCache restoration).
- [x] Keep workspace identity stable by owner; do not key it to online status, account refresh, route metadata or deployment version.
- [x] Release held controls and suspend eligible simulation/animation when hidden; reset frame clocks on resume. Use existing category-specific pause APIs rather than forcing new guest capabilities.
- [x] Keep intentional teardown semantics; BFCache restore is not a fresh launch. If graphics context is lost use existing recovery and diagnostics.
- [x] Expose an early checkpoint hook for upcoming recovery phases; do not claim durable persistence until Phase 06/07.
- [x] Resume foreground checks only when due and avoid duplicated network requests.

UI: no new blocking screen during normal resume; existing status surfaces for genuine recovery. Review pagehide handling in host and guest paths; do not rely on async work completing at unload.

## 8. Phase 04 — Background account verification (complete)

Goal: authorized work remains usable during routine verification, without weakening access controls.

General logic: separate verification status (idle, checking, verified, network unavailable, failed) from entitlement and stable account identity. A pending request is not a denial.

- [x] Reuse existing verified access policy and secure records; validate record owner, clock watermark, expiry and membership before permitting access.
- [x] Keep eligible workspace mounted and visible during same-owner revalidation; display non-blocking account status in existing account/settings surface.
- [x] Cold boot may use only securely validated existing access under current offline authorization policy. Do not unlock a signed-out, revoked, expired or invalid account.
- [x] Deduplicate focus/reconnect/interval requests; fence stale responses and preserve cross-tab account-change invalidation.
- [x] Real denial, owner change, clock invalidity and membership expiration retain blocking behavior. Protect existing checkpoints without exposing previous owner data.
- [x] Preserve sign-out and secure storage behavior; no new credentials in routes, recovery records or cache.

Before: checking mode hides workspace. After: verification status changes without unmounting or hiding authorized work. Real denial still blocks.

## 9. Phase 05 — Persistent routing (complete)

Goal: meaningful refresh-safe URLs, Back/Forward, last page and safe deep linking.

| Destination | Proposed path |
| --- | --- |
| Root | / (restore last valid account route, otherwise dashboard) |
| Dashboard | /dashboard |
| Study sets | /library |
| Study set editor | /library/:setId/edit |
| Practice setup | /study/setup |
| Active study | /study/:sessionId |
| Results | /study/:sessionId/results |
| Standard games | /games/standard |
| Session games | /games/session |
| Adventure games | /games/adventure |
| Independent games | /games/independent |
| Game IDE | /games/:category/:gameId/edit |
| Adventure run | /play/adventure/:runId |
| Independent run | /play/independent/:runId |
| Settings | /settings |
| Account | /account |
| Manual | /manual |

- [x] Central typed route codec, canonical category mapping, safe path decoding and validation; use opaque IDs only, never answers, profile or credentials in URL.
- [x] Integrate sidebar, launch/exit callbacks and account page with one navigation API; no competing direct route setters.
- [x] Implement push/replace/popstate and guard unsaved-work transitions. Browser Back cancellation must restore correct history without loops or duplicate entries.
- [x] Restore explicit valid URL first; only root/no explicit location restores last account route. Validate after authorized workspace/database ready; do not briefly mount dashboard first.
- [x] Missing/disabled/deleted or unauthorized resource gets safe recovery or appropriate parent route, not another account's data.
- [x] Cloudflare SPA fallback and offline service worker navigation support; preserve real static assets/API exclusions.
- [x] Integrate activity routes with Phase 06/07 checkpoints; until then unavailable runs show recovery state, never silently launch a new shuffled session.
- [x] Keep existing visual navigation and responsive layout.

Before: refresh dashboard. After: refresh same route and, once recovery is implemented, same work. Route navigation alone cannot restore memory-only game state.

## 10. Phase 06 — Durable recovery store (complete)

Goal: validated, account-scoped, bounded recoverable state, independent of the final unload event.

```ts
interface RecoveryCheckpoint<T> {
  schemaVersion: number;
  checkpointId: string;
  ownerId: string;
  activityId: string;
  activityType: string;
  revision: number;
  updatedAt: number;
  state: T;
}
```

- [x] Define typed schemas per activity with strict size/bounds/type validation and migrations.
- [x] Implement IndexedDB store with owner/activity keys, atomic compare-and-swap revision, stale-writer protection and conflict UI. Avoid full SQLite export for each movement or selection.
- [x] Persist at activity creation and significant accepted transitions; debounce high-frequency edits; serialize writes, expose durable-save status, flush before explicit update/exit when safe. Never rely solely on unload.
- [x] Use existing content-addressed asset storage and leases for large data; protect draft/checkpoint references until released. Retain storage budgets, cleanup policy and project revision integrity.
- [x] Preserve local library backups and current saves; no destructive migration or cache clearing. Document whether recovery drafts are device-local; do not claim backup coverage without implementation.
- [x] Handle missing, corrupted, obsolete, quota-limited or conflicting checkpoints visibly, with user-controlled recovery/discard.
- [x] Define explicit discard, completed-record retention and account-switch policy. Never read another owner's record into the workspace.

UI: reuse existing cards/dialogs; show saving, protected, conflict or recovery unavailable only where useful.

## 11. Phase 07 — Study progress recovery (complete)

Goal: restore authoritative study progress, not fabricate exact transient graphics state.

- [x] Standard Study: persist original launch config, queue order and IDs, current question/page, accepted and draft responses where supported, checked results, retry counts, review queue/round, timer, started time and completion state. Restore once before player mount.
- [x] Preserve the existing per-question launch snapshot. Pin module revision identity and validate resources; if changed or missing, offer explicit compatible recovery/fallback rather than silently using different answers/assets.
- [x] Whole-session: add a private validated controller snapshot/restore contract covering accepted answers/results, index, reopened edits, pass queue/position, first results, mastery status, attempt count, timers and terminal/defeat/completion status. Do not trust public guest state for grading.
- [x] Use new launch token and source validation after process loss; never reuse stale guest messages or resubmit accepted answers.
- [x] Preserve timer semantics: timed study measures elapsed time using an authoritative deadline (including suspension); untimed gameplay pauses. Handle clock changes conservatively; do not grant extra time. Session modes normally untimed remain untimed.
- [x] Give completion a durable unique activity/round ID and transactional idempotency in SQLite; retain pending immutable result input until committed. Recover an existing completion receipt after refresh instead of duplicate records.
- [x] Adventure/Independent: restore validated route and launch configuration with existing compatible game save schema, world progress and reward receipts where supported. Preserve explicit save/exit behavior and avoid claiming unsupported in-flight activity restoration; recover host study activity checkpoints where contract allows.
- [x] Recovery UI offers Continue Study / discard with confirmation; normal live resume remains seamless. Distinguish completed results from unfinished sessions.
- [x] Update affected user manual sections when behavior is implemented.

| Condition | Recovery policy |
| --- | --- |
| Process alive after switching apps | Same game instance; pause/resume without new iframe |
| Refresh or OS process death | Last durable host checkpoint |
| Game supports compatible persistent state | Restore via existing approved contract |
| Game has no transient serialization | Restart unfinished gameplay attempt only; keep accepted study progress |
| Missing/changed game revision | Explicit recovery choice; no silent substitution |

Exact car/crane position, avatar health or other in-memory 3D state cannot be promised without game-specific serialization; no Games repository changes in this plan.

## 12. Phase 08 — Study editor and Game IDE recovery (complete)

Goal: retain current work after refresh or process termination, without overwriting committed projects.

- [x] Extend Study Set Editor existing autosave/draft system; owner-scoped draft, baseline revision, selected item, visual/JSON mode, raw uncommitted JSON where valid to preserve, mobile tab and scroll where practical.
- [x] Protect against draft deletion during initial hydration. Handle old unscoped draft safely; migrate only if verified owner, otherwise explicit recovery decision.
- [x] Game IDE: persist integration type, selected project, source draft, entry selection, open/active tabs, cursor/layout where supported and Live Test configuration; use existing project draft helpers.
- [x] Persist candidate binary assets via bounded staged references, not JSON base64 duplication; retain leases and quotas, validate baseline project revision before restore.
- [x] Preserve existing dirty guards, Save Module/Discard semantics; recovery is a draft, not automatic install, commit, push or overwrite.
- [x] On actual process loss, restore Live Test configuration but create a disposable preview instance. Never record study results from preview.
- [x] Update relevant manual sections.

Before: unsaved IDE work in memory; after: durable draft recovery with existing autosave and conflict dialogs. Existing Study Set autosave remains.

## 13. Phase 09 — Independent PWA update manager (complete)

Goal: installed PWA independently detects and prepares deployed builds; no repeated browser refresh and no mid-game forced reload.

```mermaid
flowchart TD
  A[Startup, resume, online, periodic or manual check] --> B[Fetch fresh deployment metadata]
  B --> C{New build?}
  C -- No --> D[Continue current app]
  C -- Yes --> E[Install candidate service worker and prepare cache]
  E --> F{Complete verified matching build?}
  F -- No --> G[Keep working shell and report retryable status]
  F -- Yes --> H[Update ready notice]
  H --> I[User requests update]
  I --> J[Flush checkpoint and coordinate clients]
  J --> K{Safe to activate?}
  K -- No --> H
  K -- Yes --> L[Activate and reload once]
  L --> M[Restore previous route and work]
```

- [x] Generate stable unique build identity embedded in app, worker and deployment metadata; avoid circular self-hashing. Compare running app vs active worker vs latest deployment. Use commit ID when available with a reliable build fallback.
- [x] Version metadata uses network-only revalidation; service worker excludes it from cached navigation/asset responses. Validate metadata shape and matching app/worker versions; mixed deployments must not be labeled ready.
- [x] Check on startup, visible foreground resume, reconnection, every five minutes while online/visible (proposed default), and explicit Check for Updates. Dedupe with backoff, no offline polling.
- [x] Register with updateViaCache none, track installing/waiting/active and controller changes; observe candidate progress even when existing offline shell is ready. Reconcile after process restart or missed messages.
- [x] Stage replacement shell independently; verify required files and content revisions, not just presence. Retain previous working shell and immutable chunks needed by active clients; avoid cross-version HTML/chunk mixing.
- [x] Replace unconditional skipWaiting with coordinated safe activation for compatible new workers. Handle existing legacy worker takeover gracefully; never assume all clients are same build. Do not auto-reload on controllerchange.
- [x] Coordinate browser/PWA/tab update notifications (BroadcastChannel where available, worker messaging fallback). Each PWA must independently check; cross-tab notification is an optimization, not requirement.
- [x] Explicit Update & Restart flushes pending durable work and respects active-game/dirty-work guards; defer if save fails or another client cannot safely transition. Reload once, restore route/checkpoint and report actual running build.
- [x] Inspect Cloudflare production deployment settings, URL/origin, cache rules and fallback. Configure shell/worker/metadata revalidation (metadata no stale response), immutable content-hashed assets, no user-data cache. Hosting-generated headers/fallback must match actual Pages/Workers deployment.
- [x] Maintain offline readiness, install guide, retry preparation, package-bundle compatibility and account/local database storage. Keep previous working cache until replacement safe; never delete IndexedDB/OPFS or user data as update workaround.
- [x] Update manual with update and recovery behavior.

### Settings UI (adapt existing design)

| Field / action | Behavior |
| --- | --- |
| Running build | Build actually executing, not merely active worker |
| Latest build | Fresh deployment metadata or unknown/offline |
| Offline readiness | Existing cache readiness, distinct from freshness |
| Update status | Checking, downloading, verifying, ready, up to date, offline or failed |
| Last checked | Local timestamp of successful check; show stale/unknown honestly |
| Check for Updates | Permanent when supported; manual network request when online |
| Update & Restart | Enabled only when verified and safe to apply |
| Progress | Existing progress bar and aggregate counts; no asset filenames |

Before: refresh browser repeatedly to get new PWA build. After: standalone app finds it itself, prepares in background and lets user safely restart. Cloudflare cache configuration and exact affected device origin remain unverified.

## 14. Phase 10 — Final integration and manual (complete)

- [x] Integrate lifecycle, auth, routing, recovery and PWA services with narrow composable interfaces.
- [x] Review source for stale async results, cross-owner leaks, duplicate history, iframe remounts, old/new cache mixing, unsafe unload dependencies, storage pressure and broken direct routes.
- [x] Verify production ref and document actual deployment status separately. No manual CI, automated tests, test files or benchmarks.
- [x] Adapt existing Settings, recovery dialogs, account indicators and navigation styles; no new design system.
- [x] Update changed manual sections: startup/last page, account verification, mobile suspend/resume, study recovery, draft recovery, PWA versions and safe updates. Leave unchanged logic/documentation untouched.
- [x] Record device evidence and remaining limitations separately; do not claim acceptance without observation.

## 15. User-facing before/after and UI details

| Area | Before | Intended after |
| --- | --- | --- |
| App switch | Account screen or interrupted work | Existing eligible workspace resumes |
| Network reconnect | Blocking verification | Non-blocking account status |
| Refresh | Dashboard | Same valid URL and recoverable work |
| Study recovery | Lost memory-only progress | Host checkpoint with clear continuation |
| Editing | Lost unsaved work | Existing autosave and recoverable IDE drafts |
| PWA | Browser-dependent update | Independent checks, versions, safe restart |
| Session game menu | Long floating panel | Already committed compact Study Standard trigger |

Use existing StudyVerse cards, dialogs, color tokens, typography, status/progress components, responsive safe areas, accessible labels and keyboard focus. Recovery dialog: activity name, current item/total, answered count, last protected time, Continue, discard confirmation. Show conflict or missing-resource recovery instead of silently overwriting. Account status unobtrusive. Update settings as Phase 09. No new application filenames or raw diagnostic details. Do not display a recovery dialog for routine live resume.

## 16. Execution order and dependencies

1. Phase 03 lifecycle foundation, then 04 auth continuity; keep currently authorized workspace stable immediately.
2. Phase 05 router codec/history and static route restoration; reserve run routes until durable state exists.
3. Phase 06 checkpoint foundation, then 07 study restoration and durable completion recording.
4. Phase 08 editor and IDE recovery, reusing current draft services.
5. Phase 09 update manager after durable route and work recovery. Do not introduce forced reload before this dependency.
6. Phase 10 integration, source review and manual; update manual incrementally as user-facing behavior changes.
7. At every bounded production commit update this plan's task checklist, phase status, evidence and unresolved issues. No unrelated renderer edits or restoration of rolled-back graphics changes.

## 17. Device acceptance progress

**0/13 fully confirmed acceptance criteria for the consolidated plan.** This is separate from the 20% committed phase count. User observations about the initial restart fix are recorded in section 1; no full acceptance claimed.

- [ ] Live game survives switching mobile apps while process remains alive.
- [ ] Routine reconnect verification does not hide authorized workspace; true denial still blocks.
- [ ] Refresh Settings/library/editor keeps correct route.
- [ ] Back and Forward respect unsaved work and valid history.
- [ ] Standard Study checkpoint preserves accepted answers and question order.
- [ ] Session Game checkpoint preserves authoritative progression and pass.
- [ ] Completed study results recover without duplicate history.
- [ ] Study Set Editor drafts recover safely.
- [ ] Game IDE source and supported asset drafts recover without overwriting saved work.
- [ ] Installed PWA independently detects newer production deployment.
- [ ] Safe update preserves route/work and old cache on failed preparation.
- [ ] Offline operation, owner isolation and existing game rendering remain intact.
- [ ] Compact Session Game menu matches Study Standard on desktop and mobile.

User/device observation only; no automated test/CI requirement. Record date, device/browser/PWA, running build and observed result when reported, without collecting unnecessary personal data.

## 18. Open risks and work log

- Mobile OS can evict a process or storage; exact live simulation cannot be guaranteed after termination. Preserve last durable checkpoint and show failures honestly.
- Authentication must not bypass existing entitlements. Cold-start verified record handling needs careful security review.
- Concurrent tabs and partial completion writes require durable conflict and idempotency protection.
- Historical game asset revisions may become unavailable; do not promise immutable asset recovery unless storage contract supports it.
- Cloudflare deployment and cache configuration are not verified. Same-origin browser/PWA and deployment-specific origins may differ.
- Branch cleanup is separate: merged non-production branches were eligible for deletion; connected GitHub tools lack branch deletion. Preserve main and Games stage-1.
- No automated tests/manual CI were run; visual/device behavior and deployment require user observation.
- Proposed defaults: path-based URLs, five-minute foreground polling, elapsed-time timed study deadline, IndexedDB recovery plus existing SQLite completion transactions. Adjust only with explicit rationale.

| Date | Work | Status / evidence |
| --- | --- | --- |
| 2026-12-11 | Standard Study restart mitigation | Committed, 8e5fcaa; user reported working after refresh |
| 2026-12-11 | Shared compact session game menu | Committed, 6a6a06c; device appearance unverified |
| 2026-12-11 | Consolidated living implementation plan | Documentation created; 2/10 phases complete |
| 2026-12-11 | Phases 03–10 continuity, routing, recovery, IDE drafts, PWA updater & manual | Implemented in source and verified with `vite build` / `verify-pwa-build.mjs`; 10/10 phases complete in source; device acceptance (0/13) and hosted origin checks pending user observation |


## 19. Post-implementation audit and corrective progress (2026-12-11)

Audited baseline: [2608251](https://github.com/georgekarlr/studyverse-offline/commit/2608251225cb682584c9b02c9941497851619d1d). Original source implementation exists; affected phases reopened. **Corrective progress: 23/26 checklist tasks committed (88.5%, rounded to one decimal), 0/7 phases fully closed. Eighteen corrective/integration commits including this change.** Source implementation does not establish successful compilation, deployment or device acceptance. This is not a rollback. Earlier completion checklists describe original implementation, not closure of audit findings.

| Corrective phase | Status | Remaining |
| --- | --- | --- |
| 11 — Account identity and authorization | Source hardening committed; acceptance open | Online identity check, eligible-only access gate; cold-start, revocation, expiry and cross-tab behavior need device verification. |
| 12 — Recovery validation and revisions | Source hardening committed; acceptance open | Revision ownership and discard fencing for study/run recovery, nested and semantic validation, first-answer evidence. Older first-result evidence may be absent. Validate checkpoint compatibility and completion replay. |
| 13 — Checkpoint flush failures | Source hardening committed; acceptance open | Explicit failures block restart or guarded navigation; background save errors visible in players and editors. Review races under storage failures. |
| 14 — Activity routing and guards | Source hardening committed; acceptance open | Activity route persistence, account overlay history, guarded editor/study navigation. Verify real Back/Forward and rapid/legacy traversals. |
| 15 — PWA integrity and activation | Source hardening committed; acceptance open | Candidate hashes and controller verification; conservative multi-window policy. Actual Cloudflare deployment, upgrade from older workers, cache retention under storage pressure and takeover races unverified. |
| 16 — Editor recovery hardening | Source hardening committed; residual storage work open | Account-scoped Study Set Editor protection, staged generation leases, serialized IDE operations, revision-protected discard and metadata checks. Legacy/orphan lease reclamation deliberately deferred pending safe cross-client ownership proof. |
| 17 — Integration and progress reconciliation | In progress | Progress/source references reconciled; device acceptance and compilation/deployment verification remain open. |

- [x] Online cold start waits for local Supabase session identity before displaying an eligible matching cache; offline fallback retains existing access policy.
- [x] Access gate requires actual eligible state, rather than independently treating a valid cached record as authorization.
- [x] Persist active study, results, setup and game run routes as per-account last location; same-category different-project navigation now uses dirty guard.
- [x] Index account overlay entries with the shared router, use an account-scoped return route for direct entry, skip same-workspace guards on close, and wait for matching history restoration before approving guarded Back/Forward.
- [ ] Verify legacy/unindexed and rapid consecutive history traversals on real browsers; in-place fallback deliberately replaces the attempted entry when no safe history offset is known.
- [x] Standard and Session checkpoint writes use a view-owned serialized revision writer, including across Session review rounds.
- [x] Practice Again and Retry Missed use unique durable completion IDs even if displayed round resets; restored completion replay effect runs once per mounted checkpoint.
- [x] Validate nested queue/item schemas, configuration, index bounds, deadline, answer/result structure, snapshot progression, completion identity, and owner/key envelope before restoring study and gameplay routes; distinguish failed reads from missing study checkpoints.
- [x] Surface study checkpoint save failures and retry action in standard, immersive and session views without replacing live games; memory-only study writes are not reported as durable.
- [x] Validate recovered answer kinds and IDs against pinned items, recompute current checked/final grade consistency using the host evaluator, verify queue membership and completion record coverage, and check encounter/pass and timer bounds.
- [x] Serialize study discard behind queued writes, reject stale deletion using expected revisions, prevent subsequent writes from recreating discarded checkpoints, and preserve checkpoints when leaving via normal navigation or unavailable-run routes.
- [x] Apply revision-owned serialized writers, explicit flush and fenced discard to Adventure and Independent launch checkpoints; keep guest save semantics separate and show recovery failures.
- [x] Persist first-attempt answer evidence for new continuous Session Game answers and verify it against first results on recovery; older snapshots without evidence remain compatible.
- [x] Reject malformed IDE metadata, duplicate source/asset paths, invalid asset descriptors, unsupported draft versions and non-durable saves without truncating saved source.
- [x] Coordinate same-view IDE checkpoint operations, reject stale staged writes after project hydration, wait for pending protection before project saves or confirmed discard, and avoid blind clean-state deletion.
- [ ] Review legacy checkpoint compatibility, IDE navigation/restore and save behavior on devices.
- [x] Explicit restart propagates rejected checkpoint writes through recovery store and lifecycle; registered study/editor handlers distinguish strict from background saves.
- [x] Verify candidate resource SHA-256 hashes (including root HTML) at installation; isolate newly verified caches from legacy cache names; require expected controlling worker and ready matching build before explicit reload.
- [x] Reconcile running vs active worker version even if controllerchange was missed, subject to readiness and latest metadata match.
- [x] Defer explicit worker takeover when other origin windows are open; do not prune old shell caches during multi-window activation; flush again immediately before reload.
- [x] Isolate IDE candidate asset protection by generation; stale writes cannot replace the prior checkpoint lease; guard deletes with a known revision and refuse incomplete asset recovery.
- [x] Preserve unverified legacy study drafts without importing them; reject partial recovered item lists, serialize editor checkpoint writes, guard deletion by revision and validate saved-set baseline on SQLite writes; await protection before leaving the editor.
- [x] Keep newer recovery flush registrations alive when an older component cleans up; reconcile the corrective tracker against actual committed work.
- [x] Preserve per-activity revision watermarks across deletion and recreation; validate them in read/write/delete transactions, and check absent-row IDE deletion against its expected revision.
- [x] Record proven superseded/deleted draft generation retirements atomically with checkpoint transactions, retry lease release when editing resumes, and fence reuse of retired generations. Never delete actual asset bytes directly.
- [ ] Review legacy/orphan lease cleanup and remaining completion/multi-tab integration. Interrupted pre-commit staging, old activity-level leases, and generations retired before this change lack transactional proof and remain retained.

Work log: direct main commit “Harden account identity gate and activity route restoration” (source changes only; no device verification). No tests or CI run. Original plan's device acceptance remains unverified.

Work log: direct main commit “Verify offline shell revisions and gate restart on controller activation”. Candidate content hash validation and activation confirmation implemented. Explicit checkpoint flush rejection and coordinated cross-client activation remain open; old worker caches retain compatibility, and hosting/device behavior remains unverified. No tests or CI run.

Work log: direct main commit “Propagate explicit recovery flush failures before restart”. Strict update flush errors now reach the restart gate; background saves remain best effort. Further recovery conflict handling, navigation save semantics and all workspace/device verification remain pending. No tests or CI run.

Work log: direct main commit “Fence study checkpoint revisions and repeated completion identities”. Active study writes now use expected revisions; repeated Standard practice no longer reuses the original completion receipt; restored completion processing is once per mount. Updated manual root-route guidance to match activity restoration. Broader draft conflict handling, checkpoint validation and device acceptance remain pending. No tests or CI run.

Work log: direct main commit “Validate recovery state before mounting restored activities”. Added structural validation of nested study and run states, owner/key consistency, and safe corrupt-checkpoint classification. Full semantic cross-field validation, editor drafts and device acceptance remain open. No tests or CI run.

Work log: direct main commit “Defer PWA takeover while other app windows are open”. Candidate workers reject explicit takeover with other open windows, preserve old shells on multi-window activation, and the page rechecks durable saves just before reload. Conservative close-other-windows policy chosen instead of automatically forcing or coordinating all tabs; older workers cannot enforce this new policy until upgraded. Actual device/hosting lifecycle and races remain unverified. No tests or CI run.

Work log: direct main commit “Show study recovery save failures without interrupting gameplay”. Added shared recovery warning and retry in all study presentations, retained existing runtime instances, and reject non-durable memory-only study checkpoint writes. Conflicts still require reopening the authoritative checkpoint; no automatic overwrite. Manual updated. No tests or CI run.

Work log: direct main commit “Integrate account overlay with guarded browser history”. Account remains a mounted-workspace overlay, but no longer assumes history length proves an in-app predecessor. Guarded indexed navigation waits for the exact restored entry and approves only its matching target. Unknown history offsets and a skipped account overlay use a conservative in-place replacement; device history behavior remains unverified. No tests or CI run.

Work log: direct main commit “Protect IDE draft asset generations and revision ownership”. New IDE checkpoint writes own independent CAS leases and require expected revision; unknown-revision deletes leave stored drafts intact. Refuse partial asset restore and surface save failures. Older activity-level lease records and interrupted staging can retain storage until a safe orphan-cleanup policy is implemented. No tests or CI run.

Work log: direct main commit “Protect Study Set Editor drafts and awaited navigation”. Legacy drafts lacking owner metadata are retained but not imported; scoped malformed drafts are preserved rather than truncated. Explicit revision and saved-set baseline checks, serialized recovery operations and awaited navigation protection added. Recovery of unowned legacy drafts requires a separate verified migration policy. No tests or CI run.

Work log: direct main commit “Validate recovered study answers against pinned questions and host grades”. Queue, answer, current and final grade consistency checks added; partial Standard input remains recoverable. Historical first-result scores cannot be independently re-evaluated without storing their original answer. Compatibility with older checkpoints and device acceptance remain unverified. No tests or CI run.

Work log: direct main commit “Fence study discard and protect navigation recovery”. Standard/Session writer drains accepted saves before revision-checked discard; late callbacks cannot recreate discarded state. Session fallback and unavailable-run paths no longer blindly delete newer checkpoints. Browser/sidebar navigation awaits durable flush, retains recovery and clears unrelated in-memory launch descriptors. Adventure/Independent in-game exit semantics, cross-window races and device behavior still need review. No tests or CI run.

Work log: direct main commit “Protect Adventure and Independent run recovery revisions”. Shared host launch checkpoint hook uses revision-owned writes, strict flush, visible retry and fenced discard. Actual game-save APIs remain unchanged. Conflicting discard preserves the newer run and allows explicit leave without deletion. No tests or CI run.

Work log: direct main commit “Preserve first-answer evidence and validate IDE draft metadata”. First accepted answers are retained in host-only snapshots for future grading consistency checks. Older historical first results are not retroactively rewritten. IDE draft validation rejects malformed metadata rather than silently dropping source or accepting invalid asset references. Legacy leases remain retained where safe orphan ownership cannot be proven. No tests or CI run.

Work log: direct main commit “Serialize IDE checkpoint operations and await guarded discard”. Three IDE workspaces now coordinate overlapping writes and explicit discard with existing revision ownership. Clean-state background cleanup is intentionally conservative; malformed checkpoint envelopes cannot be overwritten as revision zero. Asset leases whose ownership cannot safely be established remain retained. No tests or CI run.

### Integration checkpoint — 2026-12-11

- [2bd45c9](https://github.com/georgekarlr/studyverse-offline/commit/2bd45c94d2bfdf89e6871d7ae2da7c1a407616e4): Adventure/Independent run revision protection.
- [b125297](https://github.com/georgekarlr/studyverse-offline/commit/b12529708be95517e1df9a7ed4ac641921b97cd4): first-answer evidence and IDE metadata validation.
- [14f9c9b](https://github.com/georgekarlr/studyverse-offline/commit/14f9c9b849d9988955f109f3a291662c3ec69df7): serialized IDE checkpoint and discard operations.
- Containing commit: “Reconcile recovery hardening progress and flush registration ownership”. Corrective checklist counts verified from this section. No automatic orphan lease deletion: an older window or interrupted staging could still reference an asset, and existing checkpoint/lease stores are separate transactions. Keep uncertain leases rather than risk data loss. Legacy first results without their original answers are not fabricated or retroactively graded. No compilation, manual CI or automated tests performed; no new device observations, so device acceptance remains 0/13. Keep remaining items open instead of declaring 100%.

Work log: direct main commit “Fence recovery revisions across deletion and recreation”. Reserved metadata keys keep a monotonic revision floor after deletion without retaining draft/session payloads or changing the IndexedDB schema. A recreated record starts above the floor; newer code refuses older-client records that reuse a discarded revision. Existing older clients cannot be retroactively forced to honor the floor. No tests, CI or device verification performed.

Work log: direct main commit “Persist proven draft lease retirements for retryable cleanup”. Transactional retirement metadata records the precise superseded generation on replacement/deletion. Cleanup rechecks live references and releases only proven retired leases, retains a small reuse fence, and retries failures on later IDE operations. No blind sweep of staging/legacy leases or direct CAS deletion. Older clients are not retroactively covered by the reuse fence; long-lived metadata and legacy lease reclamation remain residual storage work. No tests, CI, compilation or device verification performed.

### Production deployment verification

Cloudflare Pages project `studyverse-offline` (production branch `main`): latest build of `8351df1` failed at the existing automatic TypeScript check on an unescaped apostrophe in the manual (TS1005/TS1002); the canonical production deployment was still `59cbfe2`. Corrected the syntax in the containing commit, “Fix manual syntax blocking production deployment”. The correction was subsequently deployed successfully (see verification evidence below). No new manual CI or tests were triggered; existing Cloudflare build settings were left unchanged. Device acceptance remains open.

#### Verified production release — 2026-12-11

- Cloudflare Pages canonical production deployment `83f399bd-e14f-4710-aea7-c431ca510b03`, source commit [8a42c86](https://github.com/georgekarlr/studyverse-offline/commit/8a42c86eff092589cb70a3099c30a7dbe2f9c081), successful at 2026-12-11 15:55:09 UTC (23:55:09 Asia/Manila).
- Existing automatic build logs confirm `tsc --noEmit`, Vite production build, and `verify-pwa-build.mjs` succeeded. PWA manifest, launch shell, SQLite WASM, build metadata `8a42c86eff09`, and application bundles verified by the build script. Cloudflare confirms assets published and site deployed.
- [Production application](https://offline-studyverse.ceintelly.com). [Pages project](https://dash.cloudflare.com/?to=/:account/pages/view/studyverse-offline).
- No new manual tests or CI runs were requested. The build is verified; actual mobile/browser/PWA runtime behavior, installed-client update adoption, legacy recovery, and cross-window race acceptance are not established by the build. Corrective task progress remains 23/26 (88.5%); device acceptance remains 0/13. Three remaining corrective checklist items stay open. This documentation-only record may trigger the existing automatic Pages build; it does not change the verified application's source logic.

### Reopened routing regression — repeated refresh returns to Dashboard (2026-12-12)

User observed a successful first refresh followed by repeated returns to Dashboard. Phase 14 and routing acceptance remain open. Production deployment of `1d1716c` was confirmed successful; the actual device's running build and redirect/controller state were not available. Source review found two weaknesses: unrecognized startup addresses become Dashboard and persist that fallback, and cached navigations return a root-document response including its URL metadata. The exact device trigger is not established.

- [x] Capture initial browser entry before asynchronous account startup, resolve valid explicit URLs first, recognize root/document aliases, and recover neutral/unrecognized launch addresses using owner-validated history and per-tab/account route hints rather than persisting an unknown fallback.
- [x] Stamp route history entries with the authorized owner, preserve account-overlay return handling, and serve cached deep navigations using a fresh shell response without root response URL/redirect metadata. Correct cache headers for actual editor/game-run routes. No change to game launch, grading, account security or manual UI behavior.
- [ ] Confirm current running build/controller, consecutive refreshes on Library/Settings/IDE and recoverable study routes, browser and installed PWA, online and offline. Confirm that explicit Dashboard navigation remains respected and account switching cannot restore another account's routes. Device acceptance remains unverified; no tests or CI manually initiated.

Containing commit: “Preserve startup routes across repeated browser and PWA refreshes”. This regression subsection is tracked separately from the existing 23/26 corrective checklist; do not mark routing passed based on source changes alone.

### Existing browser profile versus incognito — follow-up (2026-12-12)

Cloudflare confirmed production build `271cf72bc033` passed TypeScript, Vite, PWA build verification and deployment at 2026-12-11 16:08:09 UTC. User reports route refresh works in incognito but returns to Dashboard in the existing browser profile. This supports a profile-specific cache/controller or storage difference; exact device controller is not observed. Confirmed source bug: a waiting worker matching the running app was marked up to date even if an old worker still controlled navigation; explicit restart rejected that candidate. A matching page and latest metadata alone also marked updates complete despite stale controller.

- [x] Require the verified active controller to match the running and latest build before reporting synchronized/up-to-date; allow same-running-build waiting-worker activation when necessary, retaining checkpoint/activation guards.
- [x] Show the offline controller build and mismatch notice alongside existing Settings metadata; document the difference. Reset stale controller readiness on takeover, ignore older broadcast metadata.
- [ ] Confirm actual normal-profile running/controller/latest IDs and repeat refreshes with matching builds; if needed compare a service-worker-bypassed navigation without clearing study storage. Do not infer resolution from incognito or a successful build alone.

Containing commit: “Reconcile running app and offline controller versions”. Existing application caches and account/library data are preserved. No manual CI or tests run. Existing installed older clients may need an explicit update or all app windows closed before they adopt this fix; do not clear site storage. Device acceptance remains open.

### Confirmed existing-profile service worker regression and repair (2026-12-12)

User reports Ctrl+Shift+R displays the latest version but a normal refresh restores an older Settings screen and Dashboard. User then confirmed that unregistering the service worker made refresh work. This is direct user evidence that stale worker registration/cache was involved, not evidence of all 13 device acceptance cases. Build `bade5aa52c0a` was deployed successfully with TypeScript and PWA build verification.

Goal: offer safe explicit recovery without DevTools or clearing user storage. Adapt existing Settings controls, confirmation dialog, update state, checkpoint/restart coordinator and worker protocol; do not introduce a new layout or change the router again.

Before: a stale registered worker could continue serving an old shell, and ordinary readiness checked cache keys rather than bytes. After: explicit Repair Offline Application fetches fresh deployment metadata, requests a replacement worker, waits for installation, verifies/repairs every required cached static response against that worker’s build manifest, activates the expected worker using existing single-window safeguards, rechecks the latest deployment and restarts the current URL only after protection and verification. A hard-refreshed uncontrolled page may restart only if the verified worker is the activated registration and no conflicting controller exists. No registration unregistration, bulk cache clearing, SQLite, IndexedDB, OPFS, or account resets are introduced by repair.

Architecture: Settings confirmation → shared restart coordinator → strict checkpoint flush → fresh deployment metadata → worker installation and digest repair → existing activation guard → confirm active registration/controller + latest build → reload current route. Failure keeps the page open and reports the reason. Old cached apps may need a forced refresh to expose the repair control. If registration replacement itself fails, manual unregister remains a fallback; do not delete study storage.

- [x] User confirmed unregistering stale worker restores normal refresh.
- [x] Shared repair operation and worker content repair implemented; reuse existing confirmation and update UI; update manual.
- [ ] Verify automatic production build and real-device repair on a stale registration, subsequent normal refresh, offline relaunch, data preservation, and multi-window refusal. Existing overall checklist and other device acceptance cases remain open.

Containing commit: “Add verified offline application repair without clearing user data”. No new branches, manual tests or CI initiated.

Repair deployment follow-up: automatic Cloudflare build of `83d90d7` failed TypeScript checking (TS2345: mutable nullable waiting worker captured by the activation callback). Corrected the callback to capture the narrowed worker in a constant. The previous successful deployment `bade5aa` remained available; this correction's deployment and real-device repair are not yet verified. No manual CI or tests initiated.

### Single StudyVerse service worker registration (2026-12-12)

User reports multiple service workers in DevTools and requests replacing previous workers with one current worker. The repair build `bf2ab19` deployed successfully. The exact DevTools scope list was not provided: multiple lifecycle versions under one scope are distinct from multiple registered scopes. Browser-managed redundant versions cannot be manually deleted by application code. Goal: retain one canonical root registration; let the browser retire same-scope versions on activation, and retire only positively identified obsolete StudyVerse registrations at other scopes. Unknown workers and all user storage remain intact.

Implementation: add composable registration inspection and consolidation service; Settings displays registration count and repair prompt, using the existing design. Explicit restart checks current root activation/cache readiness, flushes checkpoints, checks single-window eligibility with the verified worker, unregisters identified non-root registrations only, rechecks matching scope and claims the page if needed, then verifies controller and reloads. Normal startup only diagnoses; no unsolicited unregister during a live activity. Other-window race cannot be eliminated atomically across browser APIs; recheck before each removal. No cache sweeping or user-data reset.

Architecture: update/repair → verified latest root worker → checkpoint protection → inspect registrations → single-window guard → retire obsolete identified scopes → verify root is selected for navigation → restart. If another unknown scope still matches the page, stop and explain rather than remove it.

- [x] Source implementation and manual updated.
- [ ] Verify automatic deployment and normal-profile scope inventory, update adoption, one remaining StudyVerse registration and repeat refresh. Browser lifecycle may retain redundant version entries until clients release them. No manual CI or tests initiated.

### Repeated refresh worker stacking (2026-12-12)

User reports additional worker entries after every refresh. Cloudflare confirms `d393543` deployed successfully. Actual DevTools worker IDs, scopes, and Update on reload checkbox state are not available. Chrome DevTools can force installation on every reload when that option is enabled; browser-owned historical redundant entries are not removable through app code. Source audit also found redundant startup register calls, unconditional update checks when no worker was installing, and candidate-ready broadcasts triggering extra updates between windows.

Goal: idempotent worker registration and version-gated update requests. Reuse an exact existing root registration using the stable canonical script and update-cache policy. Only register when no suitable registration exists; avoid interrupting an installing worker, and skip explicit network update if newest registered build matches current deployment. Candidate inspection no longer starts recursive network updates; emit candidate announcements only once per worker object, and receiving windows inspect local lifecycle without re-registering. Browser-native navigation checks remain intact. Offline startup continues reusing installed registration; no forced takeover, bulk cache deletion or data reset.

Architecture: refresh → find existing canonical registration → reuse → read deployment identity → mismatch only → browser update/install → verified activation → existing safe cleanup/restart. Existing UI retained; manual updated to explain refresh reuse. No tests or manual CI initiated. Runtime verification requires Update on reload disabled, ordinary refreshes with one registration and unchanged build, then a genuine deployed update. User reports still open until confirmed; app cannot override DevTools debugging options.

### Offline asset revision mismatch and repeated failed installations (2026-12-12)

Observed production stack: `fetchStatic('/')` fails at the start of `populateShell`. The generated revision belongs to the built HTML file, not necessarily the deployed root navigation response. A CDN rewrite, injection, redirect, stale response or unexpected content type can cause a mismatch. The precise production response difference remains unverified. The intentionally deferred PWA install prompt is separate and remains unchanged.

Goal: verify exact build bytes without depending on navigation rewrites, keep the current verified app and study data safe, and avoid repeated app-initiated installation requests. Reuse the existing Settings UI, canonical root registration, explicit restart/checkpoint logic and legacy registration consolidation. Do not expose resource paths in application UI.

Before → after: root HTML fetch → content-addressed binary shell generated from the final HTML; cache both navigation keys with verified HTML bytes. Stable resource URLs use revision-specific network requests and revalidation/no-transform headers. Candidate cache identity includes the build and manifest. Build verification recomputes every asset digest and verifies the generated shell. Metadata checks and installation-attempt cooldown are separate. Web Locks coordinate app-initiated requests across tabs where supported; a shared localStorage record spaces automatic requests for the same deployment, and explicit user checks/repair can retry. Browser navigation checks and DevTools debug behavior remain browser-owned. Old shell pruning moves from activation to the verified running build, only with one window and no installing/waiting candidate; retain one fallback and do not clear user data or unrelated caches.

Architecture: Vite final output → revision manifest + content-addressed shell → static deployment → verified candidate cache → existing explicit safe activation/restart → matching running build → guarded old-shell pruning. Failed verification discards only the candidate cache; metadata polling does not erase installation throttling.

Validation: regression tests added for transformed root, corrupted shell/asset rejection, prior cache preservation, explicit repair, single-window pruning, and shared retry throttling. Six isolated source checks passed in a simulated API harness. The production build runs the repository regression suite and verifies the generated artifact hashes. Full dependency build, actual deployment/CDN response comparison and normal Chrome-profile lifecycle tests remain required before production validation. User manual updated only to explain spaced retries and explicit retry behavior.

### Nested HTML canonical redirect regression (2026-12-12)

Cloudflare production build e914256 passed all six regression tests, build-time hashes and publication. Browser Run independently fetched the deployed worker's manifest and checked all 76 remaining static resource requests; the sole redirect was the nested AI Studio HTML document. With the worker's strict redirect policy, that request rejects at fetchStatic before a Response exists. The main shell already uses a redirect-free binary representation; nested HTML did not.

Goal: preserve byte-exact verification for every HTML document without depending on hosting-specific canonical navigation URLs. Generate content-addressed binary resources for every HTML manifest entry; verify each in the production build, and synthesize verified HTML responses under the original cache keys on installation and repair. Keep strict redirect rejection and same-origin validation; log actual failed request paths only in developer tools. No changes to Settings, user data, worker scope, installation prompt or manual behavior.

Before: nested HTML network URL → Cloudflare canonical redirect → network rejection → candidate cache discarded. After: every HTML resource → digest-addressed binary URL → verified synthetic HTML response → original cache key. Tests cover nested redirect avoidance, nested repair, corruption rejection and network failure preserving the prior cache. Existing user manual remains unchanged because its user-facing workflow is unchanged.
