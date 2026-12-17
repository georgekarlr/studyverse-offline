# 16 · Resume and cancel without losing receipts

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 15](15-managed-storage.md) · [Next · 17](17-swap-and-uninstall.md)

**Parent phase** P10 &nbsp; · &nbsp; **Depends on** [06](06-authenticated-api.md), [08](08-private-storage.md), [12](12-ide-submission.md), [14](14-owned-games.md), [15](15-managed-storage.md)

**Targets** Offline + Worker  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/16/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/16/16-offline-repo.md) · [Backend](code/16/16-backend-repo.md) · [Supabase SQL](code/16/16-supabase-update.sql) · [Cloudflare](code/16/16-cloudflare.md)

## What changes

A paused transfer, a missing begin receipt and a successful remote operation awaiting local commit must recover differently.

## Implementation reference

1. **Offline** — In [`src/marketplace/publicationDrafts.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/publicationDrafts.ts) and [`localStore.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/localStore.ts), save the request key, account, operation, publication target, fingerprint and expected generation before beginning. Use [`management.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/management.ts) to bind the recovered session to that exact intent.

2. Pair [`src/marketplace/transferDriver.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/transferDriver.ts) and [`transferState.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/transferState.ts) with Worker [`src/offline-game-marketplace/transfer-status.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transfer-status.ts) and [`coordinator.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/coordinator.ts). Read `GET /transfers/:id` before resuming. Upload one-based `PUT /transfers/:id/parts/:part` chunks. Download `GET /transfers/:id/content?start=…&end=…` with inclusive bounds. Use the current 8 MiB maximum and a shorter final chunk.

3. Advance upload progress after server acknowledgement and download progress after durable local storage. Pause through the abort signal and keep the journal. Reauthorize on reconnect. Reject mixed revisions, expired sessions and invalid offsets while keeping the existing installation.

4. For explicit cancellation use `DELETE /transfers/:id` for a known live session. For an ambiguous begin, reconcile `POST /requests/abandon` with the original key via [`request-reconciliation.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/request-reconciliation.ts). Preserve uncertain state. Handle an already committed receipt without creating a replacement intent.

5. Complete through `POST /transfers/:id/complete`. Revalidate bytes and the final receipt before 17. **Supabase** retains receipts and fences per 05. **Cloudflare** schedules expiry through 09. No new public download URL.

## Current outcome

A missing begin response uses the request key. Uploads use acknowledged offsets, downloads use stored offsets and a lost final receipt is reconciled before local commit.

[Return to the shared tracker](README.md#progress).
