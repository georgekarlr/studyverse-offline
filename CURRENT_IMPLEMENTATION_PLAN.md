# P09 — Unified installation and release verification

**Active increment:** P09.1 shared catalog installation boundary. P08 accepted at 7ce726d with explicit P08-only deferral, not passed for deferred checks. [P08 acceptance](docs/P08_RELEASE_ACCEPTANCE.md). Scope authority: [Full plan](FULL_IMPLEMENTATION_PLAN.md), [progress](IMPLEMENTATION_PROGRESS.md).

## 1. Goals and decisions

- Unify cross-category install/update/uninstall/import/export without merging incompatible game contracts. Preserve all four categories, local data, study records, saves, native runnable compatibility, legacy Standard and assets.
- Adapt existing HoloSpace and shared library; no redesign or filename-derived display names. Preserve category-specific preparation, offline account scope, exact revision CAS and durable assets.
- Re-evaluate P09 cross-category acceptance including Independent; P08 deferred checks are not P09 passes. Respect recorded skip of new Independent interactive flows unless revised; record gaps.

## 2. Specific cause and solution

| Before | After |
|---|---|
| Standard library toggles by ID, acquiring current token without checking displayed record | Shared catalog API checks displayed row and exact token |
| Other three library handlers dispatch separately | One entry point delegates to existing category validators |
| Missing ID can silently update zero rows | Missing project rejects with conflict error |
| CAS protects mutations after token acquisition | Stale card or supplied revision rejected before preparation; CAS retained |

Built-in Standard remains installed; legacy built-in ID path is a no-op. Catalog entry rejects built-ins and disabled types. Existing editor save/install paths retain their exact-token APIs. No new workflow, labels, layout or manual changes.

## 3. Architecture

```mermaid
flowchart TD
 A[Existing library cards] --> B[Shared catalog installation]
 B --> C[Displayed record and revision validation]
 C --> D[Category readiness and dispatch]
 D --> E[Standard existing runtime / asset checks]
 D --> F[Session source / runnable checks]
 D --> G[Adventure checks]
 D --> H[Independent checks]
 E --> I[Transactional CAS]
 F --> I
 G --> I
 H --> I
 I --> J[Committed record and existing UI refresh]
```

## 4. General and specific logic / UI

One revision-bound library API, separate category validators, no guest execution during installation. Reject missing or mismatched records and optional supplied token, reject built-ins and disabled categories, dispatch by trusted saved metadata. Return committed record. Preserve draft guards, busy state, existing conflict message, installation status and refresh. Adapt existing design, no new UI or manual workflow.

## 5. Step-by-step implementation

1. P09.1: shared repository method and four public library handlers; two tests for stale Standard card/token, built-in/missing protections and other category source installs/uninstalls in an empty Study Library. Expected 242 application + 25 targeted = 267. Verify exact CI and deployment.
2. P09.2: inspect native runnable import/export and update/delete consistency; unify demonstrated gaps, preserve source/runnable and asset CAS, test malformed/cross-type artifacts and save retention.
3. P09.3: backup/recovery, cross-category save isolation, migration/restore atomicity and legacy formats; target missing negative and round-trip cases.
4. P09.4: consolidated release matrix for supported runtimes, offline, orientation, fullscreen, accessibility and performance; distinguish synthetic, physical and skipped checks. Preserve existing regression jobs and manual accuracy.
5. P09.5: exact CI, canonical deployment, evidence and P09-specific acceptance. No inherited deferral.

P09.1 implementation verification pending. No new dependencies, schema, UI layout or manual changes.

## Follow-up — persistent PWA installation action

Goal: make Settings → Offline App & Device Installation discoverable across supported environments while preserving the verified cache gate and browser-controlled install process.

| Before | After |
|---|---|
| Route-local prompt could be missed or reused after dismissal | App-lifetime capture and one-use consumption with shared subscriptions |
| Install button hidden during preparation or without a native prompt | Settings always offers Install App or a detected installed badge; inline manual guidance when needed |
| Acceptance could mark installed before confirmation | Browser appinstalled event or standalone detection confirms installed state |

Architecture: browser install events → app-lifetime install state → shared hook → Settings card / compact header control → native prompt or manual guide. Verified service-worker cache state remains separate. Existing HoloSpace design adapted, no new visual system. Steps: 1. Capture before rendering, retain across navigation. 2. Guard and consume prompts once, handle dismissal/failure. 3. Show responsive Settings guide and retain compact header modal. 4. Update both manuals and add deterministic tests. 5. Verify exact CI, production deployment, and actual supported-device installation separately. P09 previous exact automated evidence remains da780fd; no implicit P09 manual acceptance.
