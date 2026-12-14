# Offline Game Marketplace — implementation checkpoint

Status: IN PROGRESS; construction underway. No final production release or functional verification.

## Current construction scope

| Phase | State | Current scope |
|---|---|---|
| P00 | IN PROGRESS | Reviewed current Offline category contracts, existing Worker authentication, dispatch, retired Game locks, shared object and database quota services, Backblaze transport and peer coordination. Remaining: artifact formats, persistence transaction/CAS adapters, actual live database role/metering and provider multipart capabilities. |
| P01 | IN PROGRESS | Offline domain, capability policy, immutable artifact digest/Live Test confirmation and resumable transfer state helpers committed in 13b6798. Worker metadata DTOs now mirror the Offline domain; wire/persistence integration still pending. |
| P02 | IN PROGRESS | Deny-only SQL source candidate for six dedicated private marketplace tables, revision metadata, entitlements, resumable transfers and cleanup journal. Not executed. |
| P03 | IN PROGRESS | Dedicated Worker contracts, bounded metadata/YouTube/category validation, free-only initial publication gate, account-scoped metadata repository reads and pagination. Not registered in live routing. Mutation, authorization and transfer services unfinished. |
| P04 | IN PROGRESS | Pure replacement reservation/staging quota calculation prepared. Actual shared accounting, storage inventory, provider I/O, quota locking and recovery integration remain unfinished. |
| P05–P16 | NOT STARTED | Remaining product construction and direct production release. |
| P17–P24 | NOT RUN | Optional post-release verification only. |

## Current source and coordination

- Worker source commit [008f6e7](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/008f6e707251ee061f22a73b92915fd869a5ebea) on existing stage-1: new isolated src/offline-game-marketplace modules and sql/review/offline_game_marketplace_foundation.sql.
- Exact shared preparation claim SV-OFFLINE-MARKETPLACE-20261215-01 in canonical cross-repository register; initial CAS commit [167ddab](https://github.com/georgekarlr/CStudyVerse/commit/167ddab2806761f8c6388e43d1b187c55a5412cb). Scope is new isolated files and own register row, not live DDL, role grants, shared dispatcher or quota changes.
- Next: complete artifact-format and local-persistence inspection; coordinate expanded exact scopes for actual backend write/transfer handlers, shared metering/inventory and routing. Complete publication intent/commit, transfer recovery, cleanup and managed storage before enabling marketplace access. Verify actual DB/provider contract before applying any schema. Preserve unrelated services, historical data and retired Online locks.
- Proposed metadata bounds, PHP price representation, deny-only private schema and non-growing replacements while over quota are implementation refinements; reconcile with final shared quota and product contracts before activation. Paid publication/checkout remains unavailable pending authorized eligibility.
- Existing Offline native build contains PWA checks; preserve native requirements. No new branches, manually initiated CI or per-phase tests. Optional verification remains after final production release.
- No production database execution, object-storage writes, live route activation, Online application code changes, deployment-settings changes or User Manual changes. No user-facing feature change yet. Native deployment status, functional tests and real account acceptance have not been established.

See [implementation plan](IMPLEMENTATION_PLAN.md). Source checkpoints are recoverable through Git history.
