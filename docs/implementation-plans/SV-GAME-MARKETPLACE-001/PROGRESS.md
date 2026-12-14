# Offline Game Marketplace — implementation checkpoint

Status: IN PROGRESS; construction underway. No final production release or functional verification.

## Current construction scope

| Phase | State | Current scope |
|---|---|---|
| P00 | IN PROGRESS | Reviewed current Offline category contracts, existing Worker authentication, dispatch, retired Game locks, shared object and database quota services, Backblaze transport and peer coordination. Remaining: artifact formats, persistence transaction/CAS adapters, actual live database role/metering and provider multipart capabilities. |
| P01 | IN PROGRESS | Offline domain, capability policy, immutable artifact digest/Live Test confirmation and resumable transfer state helpers committed in 13b6798. Worker metadata DTOs now mirror the Offline domain; wire/persistence integration still pending. |
| P02 | IN PROGRESS | Deny-only six-table SQL candidate extended with request-digest idempotency, metadata generation, pending publication payload, exact provider-version identity and multipart cleanup references. Not executed. |
| P03 | IN PROGRESS | Creator-scoped publication intent, optimistic metadata edits, verified runtime pointer replacement, entitlement insertion and deletion tombstone transactions added to isolated metadata/read foundation. Download intents and bounded live entitlement/revision authorization implemented in source. Not registered in live routes. |
| P04 | IN PROGRESS | Private Backblaze adapter source for multipart open/upload/list/complete/abort, exact version deletion, streaming SHA-256 and bounded version-pinned reads. Publication transactions require a locked quota reader and trusted format validator; actual shared accounting, inventory, provider reconciliation and cleanup execution remain unfinished. |
| P05–P09 | NOT STARTED | Runnable preparation, IDE/publication UI, ownership UI and managed local storage integration. |
| P10 | IN PROGRESS | Backend upload-session authorization, provider upload attachment, contiguous durable part acknowledgment, completion-version receipt, cancellation and cleanup journal source. Provider orchestration, resumable client, expiry and recovery execution pending. |
| P11–P16 | NOT STARTED | Remaining lifecycle, category integration, product completion and release. |
| P17–P24 | NOT RUN | Optional post-release verification only. |

## Current source and coordination

- Worker source commit [008f6e7](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/008f6e707251ee061f22a73b92915fd869a5ebea) on existing stage-1: new isolated src/offline-game-marketplace modules and sql/review/offline_game_marketplace_foundation.sql.
- Exact shared preparation claim SV-OFFLINE-MARKETPLACE-20261215-01 in canonical cross-repository register; initial CAS commit [167ddab](https://github.com/georgekarlr/CStudyVerse/commit/167ddab2806761f8c6388e43d1b187c55a5412cb). Scope is new isolated files and own register row, not live DDL, role grants, shared dispatcher or quota changes.
- Worker transaction/adapter commits [8bee9be](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/8bee9bebacef5d065cb13971c71eeaba01d6655a) and [1e08b7b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/1e08b7b3ee755ab0f722db2539078e354921220b) are on stage-1. The same claim was expanded by [a4b1a9b](https://github.com/georgekarlr/CStudyVerse/commit/a4b1a9b45bd8df4aaec1baf98c27482f11f4e6b0) to cover these isolated transaction/transfer/storage files. No shared runtime changes or activation authority.
- Next: complete actual locked quota/inventory integration (including current pointers, outstanding net reservations and physical cleanup obligations without double counting), provider coordinator/uncertain completion and orphan reconciliation, expiration/cleanup execution, required artifact-format validation, and authenticated route dispatch. Then Offline client, local persistence, minification, IDE and UI integration. Verify live role/metering and provider capabilities before applying schema; retain Online retirement locks.
- Implementation refinements: proposed metadata bounds, PHP prices, deny-only private schema, non-growing replacement quota policy, 8 MiB bounded upload/download chunks, 24-hour session expiry, exact immutable provider-version requirement, two-minute cleanup grace. Provider capability and physical staging accounting must be reconciled before activation. Paid publication/checkout remains unavailable pending authorized eligibility.
- Existing Offline native build contains PWA checks; preserve native requirements. No new branches, manually initiated CI or per-phase tests. Optional verification remains after final production release.
- No production database execution, object-storage writes, live route activation, Online application code changes, deployment-settings changes or User Manual changes. No user-facing feature change yet. Native deployment status, functional tests and real account acceptance have not been established.

See [implementation plan](IMPLEMENTATION_PLAN.md). Source checkpoints are recoverable through Git history.
