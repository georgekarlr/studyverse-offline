# 06 · Connect publication and ownership routes

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 05](05-reserve-retention.md) · [Next · 07](07-object-quota.md)

**Parent phase** P03 &nbsp; · &nbsp; **Depends on** [02](02-contracts.md), [03](03-private-schema.md)

**Targets** Worker + Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/06/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/06/06-offline-repo.md) · [Backend](code/06/06-backend-repo.md) · [Supabase SQL](code/06/06-supabase-update.sql) · [Cloudflare](code/06/06-cloudflare.md)

## What changes

The dispatcher already handles the marketplace prefix behind a release switch. Finish the authenticated contract in place. Preserve existing Online locks.

## Implementation reference

1. **Worker** — In [`src/index.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/index.ts) retain `isOfflineGameMarketplacePath`, membership enforcement and `handleOfflineGameMarketplace`. Keep [`src/db-routing.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/db-routing.ts) on the uncached authenticated path. Keep legacy `/v1/game-sdk` and public catalog behavior unchanged.

2. In [`src/offline-game-marketplace/routes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/routes.ts) map creator list/create to `GET/POST /publications`, edits/deletion to `PATCH/DELETE /publications/:id` and replacement to `POST /publications/:id/update`. In [`publication-writes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/publication-writes.ts) enforce owner identity, request idempotency, revision and metadata-generation preconditions. Keep paid publishing unavailable until eligibility is separately authorized.

3. In [`reads.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/reads.ts) and [`transfer-access.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transfer-access.ts) bind `GET /owned` and `POST /owned/:id/install` to live account entitlement and the selected revision. Establish creator entitlement exactly once on publication commit. Prevent new downloads after deletion and preserve required historical records.

4. **Offline** — In [`src/marketplace/api.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/api.ts) map unavailable, stale, restricted, quota, network and expiry outcomes to distinct recoverable states. Pass the active workspace abort signal. Use the transfer endpoints in 16.

5. **Supabase** — Use 03 policies and 04–05 accounting for writes. **Cloudflare** — Preserve `DB_CONNECTION_MODE` split routing and `FRESH_HYPERDRIVE`. Never add this namespace to anonymous caching. Leave the gate closed.

## Current outcome

Authenticated metadata, publication and transfer handlers are wired through the Worker dispatcher. Effective access is tracked in 03.

[Return to the shared tracker](README.md#progress).
