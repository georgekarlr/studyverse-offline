# StudyVerse Game Marketplace — Offline and Backend Implementation Plan

**Plan ID:** SV-GAME-MARKETPLACE-001  
**Date:** 2026-12-14 (Asia/Manila)  
**Status** · Source integration recorded. [Remaining work and progress](subtasks/README.md#progress) covers database authorization, shared accounting, provider recovery, scheduling and delivery.  
**Delivery:** Direct production on existing branches only; complete product construction, final production release first, then optional modular verification, targeted error correction and full-application testing. Additional CI is optional; existing mandatory native deployment controls remain intact.

## 1. Goals, scope and ownership

StudyVerse is an educational platform; games support learning rather than being the primary product. Prioritize smooth gameplay, compatibility, reliable distribution, privacy, maintainability, efficient storage and the existing application design. Keep implementation composable and avoid advanced DRM.

| Repository | Existing branch | Scope |
|---|---|---|
| [studyverse-offline](https://github.com/georgekarlr/studyverse-offline) | main | Primary implementation and canonical home of this plan: IDE, publication, ownership, installation, transfers, persistence, runtime and manual |
| [studyverse-hyperdrive-worker](https://github.com/georgekarlr/studyverse-hyperdrive-worker) | stage-1 | Dedicated marketplace module, database integration, shared account quota, authorization, private object storage |
| [studyverse-games](https://github.com/georgekarlr/studyverse-games) | Existing branch, confirm when needed | Read reference games for optional post-release compatibility verification; no source edits by default |
| [CStudyVerse](https://github.com/georgekarlr/CStudyVerse) | main | Independent Online planning and implementation; outside this plan's scope |

**Hard scope boundary:** Implement Offline and its required backend support only. Do not modify Online application code, public storefront, payment flows, Online gameplay, existing Online plans, portfolio indexes, other agents' claims, or their assigned tasks under this plan. The Online agent independently decides and implements its future storefront/acquisition work. Share compatible contracts through normal coordination when needed; do not assume authority over its work. The existing retired Online game runtime and public locks remain intact. Backend changes must preserve unrelated Study Set, Course, Classroom, authentication, billing, storage and API behavior.

Offline supports creator publication (Only me/Public metadata) and legitimate account-owned games. Future Online discovery, YouTube preview presentation, free acquisition and paid acquisition are architectural boundaries, not deliverables. No public browsing or purchasing inside Offline. No Online game/demo execution or public runnable download. Creator ownership supplies an initial legitimate end-to-end path without fabricated third-party purchases. Paid metadata is designed now; actual paid publication/acquisition remains subject to existing financial eligibility and independently authorized payment integration. See [existing marketplace acceptance](https://github.com/georgekarlr/CStudyVerse/blob/main/docs/implementation-plans/SV-MARKETPLACE-001/IMPLEMENTATION_PLAN.md). Do not bypass provider or account eligibility.

## 2. Confirmed architecture decisions

| ID | Decision | Required behavior |
|---|---|---|
| G01 | Runnable-only distribution; current version only | Submit exact tested runnable and required runtime assets, never editable source projects or source maps. Keep one permanent current cloud runtime. Fetch metadata only until explicit Install/Update. |
| G02 | Manual updates | Never automatically download or force updates. Current local version stays usable subject to account access. |
| G03 | Online/Offline separation | Online is future discovery/acquisition surface, owned by separate agent. Offline publishes, fetches owned metadata, installs, updates and plays. |
| G04 | Existing account lifecycle | Reuse authentication, account identity and access policies; live authorization for fetch/install/update and cached authorized offline access. No new per-game timer. |
| G05 | Immediate publication | Publish automatically after successful technical validation and eligibility checks, without routine manual approval. Retain applicable moderation/suspension safeguards. |
| G06 | Complete publication deletion | Remove listing and cloud runtime even if previously acquired. No subsequent reinstall/update. Preserve creator local source and necessary historical transaction/ownership records. |
| G07 | Shared account cloud quota | Current runtime and required assets consume creator's existing account storage quota. One cloud copy serves all entitled users. |
| G08 | Protected local namespace | Reuse account-scoped SQLite/IndexedDB/CAS infrastructure with managed origin/capability boundaries; no editable or exportable marketplace project. |
| G09 | Reset saves on update | Reset all game-local saves only on successful runtime replacement; no archive or migration. Failed/canceled updates preserve old runtime and saves. |
| G10 | Complete local uninstall | Delete installed runtime, unreferenced assets, saves, checkpoints, preferences and install record; keep account ownership. Reinstall current available runtime with fresh progress. |
| G11 | Full metadata without images | Require title, detailed description, tags, YouTube gameplay URL (even private), visibility, Free/Paid, price if paid, version label and release notes. No cover-image upload. |
| G12 | Hybrid version management | Creator-facing version label plus automatic internal revision and SHA-256 integrity hash. Metadata-only edits do not advance runtime revision. |
| G13 | My Publications per category | Tab inside each of the four existing game categories. |
| G14 | Separate tab responsibilities | Owned Games fetches/installs/updates; Installed Modules launches/uninstalls; IDE develops/submits; My Publications manages cloud publications. |
| G15 | Standard security, minification only | Safe minification, no obfuscation, DRM, anti-debugging or additional runtime encryption. Keep existing sandbox, authentication, privacy, quota, integrity and export restrictions. Supersedes original obfuscation requirement. |
| G16 | Dedicated module inside existing backend | Reuse Worker, shared authentication, database, quota and private object storage; no separate backend. |
| G17 | Safe replacement with resumable transfers | Stage, resume, verify, commit then clean up. Preserve old runtime and saves until success. Bounded temporary storage, no permanent old runtime archive. |
| G18 | Shared architecture first; production-first release with optional modular verification | Complete construction across all phases, update changed documentation, release directly to production on existing refs, then optionally verify one feature/module at a time, correct discovered defects, reverify affected dependencies and finally perform optional full-application integration/regression verification. No mandatory per-phase tests or additional pre-release/final CI gates. Preserve existing required native builds and release controls. |

**Subsequent owner decision:** Direct production only, no new branches. This supersedes the earlier isolated-branch suggestion. All future implementation commits use existing native production refs.

## 3. Current anchors, specific causes and solutions

Earlier read-only repository inspection identified the following integration anchors. Refresh actual HEADs, paths and contracts at P00; do not assume these references or proposed API names are unchanged.

| Existing area | Specific gap or risk | Proposed solution |
|---|---|---|
| Offline: src/components/ide/GameModuleLibrary.tsx; src/types/study.ts (GameModuleRecord) | Local project/install/export model does not distinguish account ownership from managed installation | Separate entitlement and installation models; managed origin/capabilities enforced by shared policy |
| Offline: src/components/views/GameModulesIdeView.tsx; src/engine/sharedIdeTransfers.ts | Existing builders/importers need marketplace-specific exact-runtime publication flow | Reuse category builders; immutable prepared artifact, safe minification, Live Test digest and submission |
| Offline: src/components/ui/AppShell.tsx | Ownership and publication need dedicated interfaces | Add shared views to existing category navigation |
| Offline: src/auth/AuthProvider.tsx; src/persistence/accountWorkspace.ts | Live ownership and local account workspaces have different lifecycles | Integrate account token/access policies, account-scoped cache and workspace; handle logout/switch/reconnect |
| Offline: src/persistence/projectContent/contentStore.ts; quotaManager.ts; src/services/libraryBackupService.ts | CAS references and backups could leak managed runtimes or delete shared assets | Managed namespace, reference-aware cleanup, policy checks at UI and service boundaries |
| Offline: GeneralModuleGames.tsx; preparedSessionSandbox.ts; preparedAdventureSandbox.ts; preparedIndependentSandbox.ts; sandboxPolicy.ts; runtimeMessageGate.ts | Third-party runtime code needs isolation; separate engine would add complexity | Reuse existing sandbox, CSP, capability/message gates, host study logic and all four runtime adapters |
| Worker: src/marketplace-learning-grants.ts; marketplace-learning-listings.ts; billing.ts; public-catalog.ts | Existing learning marketplace supports different products | Dedicated game domain; preserve current product gates and existing retired Online runtime locks |
| Worker: src/object-storage-backblaze.ts; account-storage.ts; account-database-storage.ts; account-storage-inventory.ts; media.ts | Replacements could double-count quota, lose current objects or leave orphan data | Staged transfer, delta accounting, transactional pointer change, idempotent cleanup/reconciliation |
| Offline: src/components/views/ManualView.tsx | Existing legacy Online download/import instructions may become misleading | Correct changed behavior only; retain valid local/manual workflows |

These are design gaps or potential failures, not assertions that all failures exist in production.

### Before and after

| Area | Before | After |
|---|---|---|
| IDE | Local development and transfer tools | Exact-tested runnable submission |
| Publications | No new dedicated distribution lifecycle | My Publications per category |
| Ownership | No new game entitlement integration | Owned Games metadata cache and explicit installation |
| Installed modules | Existing local games | Existing local games plus managed marketplace runtime |
| Updates | Local project workflow | Manual replacement, save reset only on success |
| Storage | Existing persistence and quotas | Same infrastructure, managed namespace/current runtime pointer |
| Gameplay | Existing category engines | Same engines and sandbox; no new protection overhead |
| Development | Existing native production workflow | Existing branches, complete construction, final production release, optional feature-by-feature verification/fixes, then optional full-application verification |
| Online | Retired game runtime and independently owned work | Unchanged by this plan |

## 4. Architecture

```mermaid
flowchart TD
 subgraph OFF["Offline — main"]
 IDE["Game Module IDE / editable local project"]
 PREP["Build, minify, Live Test exact artifact"]
 PUB["My Publications"]
 OWN["Owned Games / metadata"]
 X["Shared transfer and lifecycle services"]
 LOC["Account-scoped managed SQLite / IndexedDB / CAS"]
 INST["Installed Modules"]
 RUN["Existing four category runtimes and sandbox"]
 IDE --> PREP --> PUB
 OWN --> X --> LOC --> INST --> RUN
 end
 subgraph API["Existing Hyperdrive Worker — stage-1"]
 AUTH["Shared authentication and access lifecycle"]
 GAME["Dedicated game marketplace module"]
 DB["Existing PostgreSQL / metadata and entitlements"]
 Q["Shared storage quota and accounting"]
 OBJ["Private Backblaze storage / current runtime + bounded staging"]
 AUTH --> GAME --> DB
 GAME --> Q --> OBJ
 GAME --> OBJ
 end
 PUB <--> GAME
 OWN <--> GAME
 X <--> GAME
 FUT["Future Online acquisition — separate agent, out of scope"] -. future contract .-> GAME
```

Compose UI → application services → domain policies → existing infrastructure adapters. Share networking, transfer state, storage capabilities and lifecycle logic across categories; use a small category registry for supported study types, runnable builder, save policy and launch adapter. No duplicate engines or account systems.

## 5. General and specific logic

### 5.1 Publication

1. Start from a local editable IDE project. Reuse existing category builder and runnable/package format. Keep original source unchanged.
2. Safely minify creator runtime code; avoid reprocessing already optimized engine dependencies unnecessarily. Preserve public SDK identifiers, object properties, callbacks and messaging contracts. No obfuscation, eval-based transforms, anti-debugging, DRM or new runtime encryption.
3. Exclude source maps (including inline maps), editable project, credentials and development-only resources. Include necessary runtime JavaScript and assets. Validate archive paths, supported format/manifest, entry counts and expanded size.
4. Hash exact distributable bytes using SHA-256. Live Test that immutable artifact with existing category sandbox; record digest and creator confirmation. Any changed executable bytes invalidate the test. This is product functionality, not phase-by-phase development testing and not proof that uploaded code is safe.
5. Collect metadata; require live authenticated account and quota preflight. Create resumable publication intent tied to owner, hash, size and expected base revision.
6. Server checks identity, eligibility, metadata, supported format, completeness, actual hash/size and quota. Do not trust supplied identity or eligibility; do not execute arbitrary uploaded JavaScript on server.
7. Commit publication/current pointer and quota effect; create creator entitlement idempotently. Publish immediately on successful validation. Retain existing publication on failure.
8. For runtime update, choose compatible local project and explicit target publication; repeat preparation and Live Test. Cloud source recovery unavailable. Reject stale concurrent base revision and serialize updates/deletion. Same-hash redundant update is proposed as no-op.
9. Metadata edits affect listing only, not runtime revision, runtime transfer or saves. Release version and release notes belong to runtime submission.

| Creator metadata | Validation |
|---|---|
| Title, detailed description, tags | Required; bounded text/counts; safe rendering |
| YouTube gameplay URL | Required even private; validate recognized video URL and store canonical video ID; do not fetch arbitrary URLs |
| Visibility | Only me / Public |
| Pricing | Free / Paid; validated price and currency if Paid, subject to existing eligibility |
| Version label and release notes | Required per runtime submission |
| Cover image | No upload; reuse generic category icon if needed |

Automatic fields: stable game ID, authenticated creator identity, category, supported study types, runtime framework/capability manifest, save schema where applicable, size, digest, internal revision, created/updated timestamps. Creator labels are display values, not revision ordering.

### 5.2 Ownership and installation

Fetch Games uses current live authentication, returns only entitled metadata, availability and revision; no executable bytes, public URLs or storage keys. Cache per account with last successful fetch. Creator can fetch their own private/public publication. Other-account entitlements must come from legitimate authorized acquisition; Online flows are outside scope.

Join owned metadata to local install by stable publication ID. States: not installed, installed/current, update available, unavailable/deleted, access restricted, transferring, paused, failed. Network failure is not revocation. Explicit Install/Update verifies entitlement, account state, target revision, compatibility and local capacity. Authorize bounded managed transfer, verify full size/hash/manifest and commit runtime refs/install record before exposing game. No editable project created.

Use existing account lifecycle for offline gameplay and cached authorization; no new game-specific timer or constant connection. Explicit revoked access should restrict play without silently deleting data (proposed). Preserve host-controlled study scoring, completed study history and existing message validation.

### 5.3 Manual update and uninstall

Compare internal revisions; display current and available version labels and release notes. Warn and require confirmation that successful update permanently resets game-local progress. Stage new runtime without touching old runtime/saves. Coordinate active gameplay before commit; prevent late writes from old runtime using installation generation or equivalent. Atomically commit new runtime and reset saves, or use a durable recoverable journal when stores differ. Failed or canceled updates retain old runtime/saves. Metadata edits never reset saves. No archived saves, migration, permanent rollback binaries or auto-update.

Uninstall confirmation explains local progress loss and unavailable reinstall when creator deleted publication. Remove runtime, unreferenced assets, saves, preferences, checkpoints and install record; recover interrupted cleanup. Retain ownership, purchase history, cached metadata and completed study history (proposed safeguard). Reinstall latest available runtime with fresh saves. Ordinary local game lifecycle remains unchanged.

### 5.4 Deletion and moderation

Confirm creator deletion consequences for existing users. Remove listing, disable new transfers, revoke affected transfer authorization and clean current cloud object/staging with reconciled quota release. Preserve minimal necessary historical ownership/order records; distinguish deletion from revoked entitlement. Existing installed copies may remain playable under account access policies (proposed clarification); no reinstall/update. Creator local source remains unaffected.

Immediate validation is not manual moderation or security certification. Preserve existing applicable reporting, suspension and account controls. Paid deletion, refunds and purchaser-rights policy remains unresolved and blocks real paid checkout; no financial action or data destruction under this plan.

## 6. Proposed backend and persistence contracts

Names/routes are proposed, to be reconciled with actual code in P00. Additive schema changes only where possible. Server derives account identity from verified authentication. Apply existing least-privilege database/Worker access policies; never expose private object keys through client-readable tables.

| Logical record | Essential fields/invariants |
|---|---|
| GamePublication | id, creator_account_id, category, title, description, tags, youtube_video_id, visibility, pricing_type, price/currency if eligible, status, current_revision, private object reference, current_hash, current_size, version_label, release_notes, created/updated/deleted dates; one current pointer |
| GameEntitlement | account_id, publication_id, origin (creator/free/paid), status, legitimate source reference, timestamps; unique account/publication |
| RuntimeRevisionMetadata | publication_id, internal revision, hash, size, display label, release notes, created_at; history metadata only, not historical binaries |
| TransferSession | id, account, operation, publication/intent, expected base/target revision, size/hash, acknowledged parts, state, expiration, reservation, idempotency key; private staging references |
| ManagedInstallation | account/publication key, installed revision/hash, category, runtime/CAS refs, install date, generation, state |
| LocalTransferJournal | account/session, revision/hash/size, verified byte ranges/parts, state and cleanup/commit markers |
| ManagedGameSave | account/publication/installation generation, current saves in existing schema; host study history separate |

Proposed prefix: /v1/game-marketplace. Preserve legacy /v1/game-sdk retirement.

| Method / path | Purpose and authorization |
|---|---|
| GET /publications | Creator-only metadata list |
| POST /publications | Begin publication intent; eligibility/quota; idempotent |
| PATCH /publications/:id | Creator-only metadata change; optimistic concurrency |
| POST /publications/:id/update | Begin runtime replacement; creator and expected revision |
| DELETE /publications/:id | Creator-only tombstone/deletion; idempotent |
| GET /owned | Account-owned metadata only; pagination |
| POST /owned/:id/install | Live entitlement and revision authorization |
| GET /transfers/:id | Authorized progress/resume status |
| PUT /transfers/:id/parts/:part | Bounded authenticated upload part; deduplicate retries |
| GET /transfers/:id/content | Authenticated bounded content/range; revision pinned; managed transfer only |
| POST /transfers/:id/complete | Integrity verification and commit/acknowledgment; idempotent |
| DELETE /transfers/:id | Cancel, release reservations, cleanup |

Adapt chunk/range details to verified storage capabilities. Reuse established API conventions, rate limits and consistent typed errors for auth required, restricted access, not entitled, unavailable, stale revision, incompatible format, quota, expired session, integrity, conflict, network retry and unexpected failure. No tokens or private URLs in logs.

Backend modules: routing, publications, metadata validation, entitlements, distribution, transfer coordinator, quota/storage adapter, runtime validation, cleanup/reconciliation. Offline modules: API client, preparation/Live Test, ownership cache, managed storage, transfer journal/service, lifecycle, capability policy, category registry, shared UI. Prefer small composable modules, no giant category-specific duplicate services.

## 7. Storage accounting and resumable recovery

Cloud: current runtime and required assets count against existing creator account quota. Replacement net change = new size minus old size. Reserve against final quota plus a separately bounded physical staging budget; cap bytes, session count and duration, expire abandoned transfers and reconcile inventory. Recheck quotas against concurrent writes at commit. One object copy for all owners. Object store and SQL are not one atomic transaction: upload immutable staged object, validate, commit DB pointer/accounting transaction, then delete old unreferenced object through retryable cleanup. Never delete old runtime first. Bounded temporary retention for valid active transfers only; no permanent version stacking.

Local: use existing account-scoped SQLite/IndexedDB/CAS and quota handling. Logical isolation is not added encryption. Enforce no IDE source edit, export, Download App, package extraction, runnable backup or republishing from managed installations at both UI and service/persistence boundaries. Ordinary local project transfers/backups remain unchanged. Shared CAS references must not leak managed-only resources into project exports or delete still-referenced objects. Existing account encryption/privacy remains.

```mermaid
stateDiagram-v2
 [*] --> Preflight
 Preflight --> Staging
 Staging --> Paused: interrupted
 Paused --> Staging: authorized resume
 Staging --> Verifying: complete
 Verifying --> Committing: valid
 Verifying --> Failed: invalid
 Committing --> Cleanup: committed
 Cleanup --> Complete
 Staging --> Canceled: cancel
 Paused --> Canceled: cancel
 Preflight --> Failed: reject
 Failed --> [*]
 Canceled --> [*]
 Complete --> [*]
```

Use verified provider multipart/range support or compatible bounded chunk protocol. Resume acknowledged parts, not restart masquerading as resume. Every part is pinned to exact session/account/revision/hash/size. Reauthorize on reconnect; if target revision unavailable, discard incompatible staging and offer restart on current revision. Never mix revisions.

| Failure | Behavior |
|---|---|
| Interrupted upload | Preserve prior cloud runtime; resume acknowledged parts |
| Interrupted initial install | No partial playable install; resume/cancel |
| Interrupted update | Preserve old runtime and saves |
| Invalid integrity/format | Reject replacement, discard corrupt staging |
| Insufficient storage | Reject without deleting existing user data |
| Unexpected closure | Durable journal recovers pending operation/cleanup |
| Concurrent revision | Conflict; refresh/reauthorize |
| Cancel | Clean temporary resources and release reservations |
| Successful update | Commit new runtime, reset saves, clean old refs |
| Interrupted uninstall/delete | Idempotent cleanup; retain ownership/history |
| Account switch | Suspend transfer; isolate state; no cross-account resumption |
| Cleanup failure after commit | Preserve valid new pointer; retry cleanup and reconcile quota |

## 8. General and specific UI design

**Adapt existing environment; no new visual design system.** Reuse current theme tokens, responsive layouts, dark/slate/indigo styling where applicable, accessible tab/card/dialog controls, focus and touch behavior. No global marketplace sidebar. Do not show underlying filenames, object keys, internal paths or raw tokens in application UI.

```text
Games
  Standard Study Games
  Study Session Games
  Study Adventure / RPG
  Independent Games

Every category:
  Installed Modules | Game Module IDE | Owned Games | My Publications
```

| View | Specific UI and actions |
|---|---|
| Game Module IDE | Existing editor/project tools; Prepare/Build, safe minification, exact-artifact Live Test, Submit to Marketplace; show invalidated test after rebuild; metadata form with required fields and no image picker |
| My Publications | Category-filtered metadata; Fetch Publications, name/version/size/visibility/pricing/status, storage usage, Edit Metadata, View Details, Publish Update (select local compatible project and retest), Delete Publication |
| Owned Games | Fetch Games (metadata only), account-scoped cached list, last fetch, current/installed versions, status, details/release notes, Install/Update; no public catalog, purchasing or gameplay launch controls |
| Installed Modules | Existing local plus installed managed games; Play/Use through category's existing launch flow, installation details, Uninstall; no marketplace export/source/republish controls |
| Shared transfer UI | Progress by verified bytes, paused/reconnecting/failed states, Resume/Retry/Cancel, accessible announcements; never report installation complete before commit |

Update confirmation: "Updating this game permanently resets its saved game progress. Your existing version and progress remain until the update succeeds." Uninstall confirmation explains complete local deletion, ownership retained, reinstall limitations. Publication deletion confirmation explains cloud loss and affected users. Use clear offline, sign-in required, empty, quota exceeded, stale revision, incompatible runtime, restricted and deleted states. Existing locally created/manual-import game operations remain unchanged.

Standard Study and Study Session retain existing Practice integration. Adventure/RPG and Independent retain their existing runtime launch/save flows. Category filters share a single authoritative account/install state.

## 9. Direct production and product-first delivery

Owner explicitly requires **no new branches, no branching workflow, no separate staging deployment, and direct production delivery**. Offline main and Worker stage-1 are existing native refs; CStudyVerse main is outside the implementation and documentation scope for this Offline plan. Follow existing repository deployment mechanisms; do not create branches, PR-based workflow or new staging environment. Consult [shared agent protocol](https://github.com/georgekarlr/CStudyVerse/blob/main/AGENTS.md), [direct production rules](https://github.com/georgekarlr/CStudyVerse/blob/main/docs/DIRECT_PRODUCTION_RELEASE.md) and current coordination before implementation; preserve live peer ownership and obtain any required exact claims for cross-repo/shared contracts. This document is not a claim.

Build the complete product first. No phase-by-phase unit/integration/E2E tests, additional typecheck gates, performance benchmarks, security scans or manually initiated CI are required during construction. Record nonblocking defects and fix blockers necessary to finish the product or satisfy existing native deployment requirements. Source inspection and implementation reasoning are allowed. Complete all feature integration and changed documentation, then deliver the final production release directly on existing production refs. Do not impose an additional comprehensive testing or CI gate before that release.

**Revised G18 (owner decision, 2026-12-14):** After production release, optional verification is modular rather than a single mandatory testing event. Select a feature, verify its defined behavior and dependencies, record actual results, correct discovered defects in that scope and reverify affected behavior before marking that feature VERIFIED and moving to the next selected module. A full-application integration, regression and performance pass may follow the selected module checks; comprehensive testing and additional CI remain optional, not a condition of production release. Known serious defects require appropriate scoped correction or containment; optional testing is not permission to knowingly expose users to data loss, authorization failures or unsafe behavior.

Direct production does not mean bypassing authentication, provider protections or mandatory native build/deployment mechanisms. Automatic build/deploy triggers may execute when production refs change; inspect existing configuration and do not globally disable CI, alter peer workflows or bypass existing required controls. Keep unfinished features inaccessible while construction is incomplete using existing release controls where applicable. Use additive/backward-compatible DB/API ordering and scoped forward corrections; do not destructively roll back peer work. Mandatory creator Live Test, backend integrity validation, account/entitlement checks, quota checks and sandbox protections remain product functionality, not optional developer tests. Delaying optional tests may reduce interruptions but does not guarantee faster total delivery and increases the risk of production defects.

A successful native deployment establishes RELEASED status for the deployed source, not VERIFIED behavior. Record actual release revision and native deployment outcome. Optional feature verification records should distinguish NOT RUN, PASS, FAIL, BLOCKED and SKIPPED, along with the exact deployed revision, module, evidence and unresolved issue. A module is VERIFIED only after its selected acceptance checks pass; full application verification is a separate result and cannot be inferred from individual module passes. Mark skipped coverage honestly. Use legitimate authorized accounts, isolated creator-owned fixtures and nondestructive checks on production; never test destructive lifecycle actions against real user data or initiate unauthorized payments. Do not fabricate acceptance.

```mermaid
flowchart TD
 A[Complete shared architecture and feature construction] --> B[Update changed manual sections]
 B --> C[Native production build and deployment on existing refs]
 C --> D[Final production release]
 D --> E{Optional verification selected?}
 E -->|No| F[Released - not fully verified]
 E -->|Yes| G[Select feature module]
 G --> H[Verify feature and dependencies]
 H --> I{Actual checks pass?}
 I -->|No| J[Scoped correction or record blocker]
 J --> K[Reverify affected behavior]
 K --> I
 I -->|Yes| L[Record feature verified]
 L --> M{More selected modules?}
 M -->|Yes| G
 M -->|No| N[Optional full application verification]
 N --> O[Record coverage and remaining defects]
```

## 10. Step-by-step implementation

### Stage A — Build the complete product (no per-phase testing/CI)

| Phase | Construction work and expected output |
|---|---|
| P00 | Refresh Offline main/Worker stage-1 actual heads; inspect repo rules, active claims, APIs, builder formats, category contracts, quota/storage and local persistence; coordinate exact shared scope. No runtime changes to Online. |
| P01 | Define shared marketplace types, entitlement/install state, category adapters, capability policies, error contracts and module boundaries. |
| P02 | Implement additive database schema, access boundaries, metadata/entitlement constraints, transaction and idempotency invariants. |
| P03 | Build dedicated Worker routes, publication/ownership services and eligibility integration; retain legacy locks. |
| P04 | Integrate Backblaze/private storage and existing account quota; staged uploads, reservations, current pointer, reconciliation and bounded cleanup. |
| P05 | Reuse runnable builders; safe minification, source map/dev exclusion, immutable digest and exact-artifact Live Test evidence. |
| P06 | Add IDE submission UI, required metadata, authorized upload and immediate eligible publication. |
| P07 | Build shared My Publications tab: fetch, metadata editing, runtime update from local source, deletion and storage state. |
| P08 | Build account-scoped Owned Games metadata cache, category filtering, revision comparison, Install/Update controls. |
| P09 | Implement managed local namespace, install records, CAS references, existing quota integration and export/backup restrictions. |
| P10 | Implement resumable upload/download, durable journals, progress, cancel/retry, expiration and recovery on app closure. |
| P11 | Implement atomic/recoverable replacement, successful-only save resets, complete uninstall and reference-aware cleanup. |
| P12 | Integrate all four game category launch adapters and existing sandbox/host study contracts. Preserve local workflows. |
| P13 | Finish responsive UI, error/empty/loading/offline states, account switching and remaining product integration. All feature construction complete before direct production release in Stage B. |

### Stage B — Documentation and final direct production release

| Phase | Work |
|---|---|
| P14 | Update only affected Offline user manual sections; preserve unchanged behavior documentation. |
| P15 | Complete native production build/deployment requirements on existing Offline main and Worker stage-1; resolve release-blocking errors, preserve mandatory controls and compatible migration/API ordering. No additional developer test or CI gate. |
| P16 | Deliver final direct production release; record actual deployed versions and deployment outcome, plus any known limitations. Release does not depend on optional Stage C/D verification. |

### Stage C — Optional post-release modular verification and correction

Perform selected verification modules individually. The sequence below is the recommended dependency order, not a mandatory release gate. For each selected module, establish expected behavior, execute appropriate checks on the released revision using authorized fixtures, record evidence, fix discovered defects within scope, deploy scoped forward corrections directly on existing refs if needed, reverify impacted behavior, and record PASS/FAIL/BLOCKED/SKIPPED before advancing. A failed or blocked module is not verified; dependent checks may be blocked or limited. Unselected modules remain NOT RUN or SKIPPED. Reopen affected verified modules after changes.

| Phase | Feature module and optional verification scope |
|---|---|
| P17 | Backend and storage foundation: schema/API authorization, entitlement, metadata, idempotency, concurrency, private storage and shared quota. |
| P18 | Publication preparation and IDE: safe minification, exact Live Test digest, metadata, upload, immediate eligible publication, My Publications edits and deletion using creator-owned fixtures. |
| P19 | Owned Games and managed installation: metadata-only fetch, account isolation, entitlement, install, protected storage, export/backup restrictions and offline access. |
| P20 | Transfer recovery and game lifecycle: interruption, resume after reopen, cancellation, stale revision, low storage, integrity, cleanup, manual update and successful-only save reset, uninstall/reinstall. |
| P21 | Runtime category modules: verify Standard Study, Study Session, Adventure/RPG and Independent separately, including assets, existing launch flow, sandbox/message gates and host study results; verify gameplay performance where selected. |
| P22 | Remaining UI and shared integration modules: responsive/navigation states, account switching, local IDE/import/export/backups, existing study/account workflows and unrelated backend compatibility. |

### Stage D — Optional full-application verification

| Phase | Work |
|---|---|
| P23 | After selected module checks, optionally run full end-to-end creator publication → fetch → install → play → update → uninstall → reinstall → delete, cross-module regression, performance checks and additional CI where useful. This is not a release gate. |
| P24 | Record actual verification coverage and full-application results separately from released status; perform scoped error correction and reverify affected modules/integration as necessary. Report pass/fail/not run/skipped/blocked and remaining dependencies honestly. |

No intermediate construction phase, comprehensive developer test suite or additional CI is a mandatory release gate. Existing automated native build/deployment requirements may be unavoidable. No Online development phases, online storefront/purchase implementation or peer task modifications.

## 11. Optional post-release verification matrix

The following remain expected product behavior and define optional verification coverage after final production release. Group checks by the feature modules in Stage C, verify each selected module separately, and optionally perform full-application checks in Stage D. This matrix is not an additional release gate. Mark only actual verified results, not planned outcomes; untested items remain unchecked and explicitly NOT RUN or SKIPPED.

- [ ] All four category tabs expose the agreed responsibilities and adapt the existing UI.
- [ ] Local IDE project remains unchanged; only minified runnable and required assets published; no source maps or obfuscation.
- [ ] Live Test matches exact submitted hash and changes invalidate prior confirmation.
- [ ] Eligible private/public-metadata creator publication commits immediately; creator can fetch it.
- [ ] Metadata-only fetch and edit never transfer runtime or reset saves.
- [ ] Account entitlement, category, revision and storage checks enforced on install/update.
- [ ] Installed managed game launches offline under existing lifecycle; no new per-game timer.
- [ ] Manual update succeeds and resets all game-local saves; failed/canceled update preserves old runtime/saves.
- [ ] Resume after interruption/reopen continues verified compatible parts; no mixed revisions.
- [ ] Complete uninstall retains ownership; reinstall current version with fresh progress.
- [ ] Publication deletion removes cloud listing/runtime and blocks future reinstall/update; creator local source unaffected.
- [ ] Current-only cloud runtime and shared quota reconcile; staging expires; no per-buyer copies.
- [ ] Managed origin prevents IDE editing/export/backup through app services; local project exports/backups remain valid.
- [ ] Account switch, revocation and offline network failure handled distinctly; no cross-account data.
- [ ] Existing sandbox, CSP, capability messaging and host study records preserved.
- [ ] Standard Study, Study Session, Adventure/RPG and Independent all run with existing adapters.
- [ ] Unrelated backend products, legacy Online locks, account/billing behavior and peer contracts unchanged.
- [ ] User manual reflects changed behavior; actual native deployment outcome and any optional module tests, full-application checks or additional CI evidence recorded honestly.

Reference games: Boss Arena, Crystal Arena, Car Parking 3D, Cargo Crane 3D, Maze Quest and suitable Adventure/RPG/Independent fixtures; verify actual category/availability from source first. No measured benchmarks yet. Third-party acquisition/payment acceptance is deferred, not an initial Offline implementation requirement; do not manufacture grants or real charges.

## 12. Manual, dependencies and rollback

Update Offline ManualView and associated actual manual source only for changed behavior: exact Live Test and submission, required metadata, My Publications, Fetch Games versus installation, owned versus installed, manual update and irreversible game-save reset, uninstall/ownership, deletion, quota and resumable recovery. Preserve unchanged local IDE, imports, exports and gameplay instructions. Never expose internal filenames in application UI. Do not edit Online manual; its agent owns that scope.

Technical details awaiting P00 confirmation: existing runnable formats and safe minifier compatibility, resumable provider multipart/range support, local atomic/journal semantics, quota staging limits and TTL, entitlement tombstones, previous-install behavior after deletion, peer API/DB contracts, actual native deployment and automatic CI triggers. Proposed record/route names, same-hash no-op, deletion-vs-revocation handling, completed-study-history retention and staging limits are implementation refinements, not separately confirmed grills. Resolve without weakening confirmed decisions. If actual paid publishing cannot be supported under existing eligibility, keep it unavailable and report blocker.

Recovery: preserve working runtime pointers and data, use additive schema and recoverable state transitions, forward-fix scoped production changes on existing refs, reconcile orphan objects/reservations and retain legitimate historical financial/ownership records. No destructive schema rollback or peer revert. Keep current operational safeguards, privacy and release locks. If direct-production or optional post-release verification conflicts with mandatory repository/platform constraints, record the exact conflict and coordinate resolution; do not bypass them.

This plan is maintained in the Offline repository as the canonical plan for Offline and its required Worker integration. Online maintains its own implementation plans independently; no duplicate marketplace plan is kept in Online. Existing Online portfolio/progress and agent registers remain untouched. Shared backend contracts still require coordination where applicable. This document does not create an active agent assignment. No application code, production database, cloud storage, CI configuration, deployment or user manual has been changed by creating this document.
