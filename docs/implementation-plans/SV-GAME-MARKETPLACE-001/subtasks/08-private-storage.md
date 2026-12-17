# 08 · Pin Backblaze objects and recover ambiguous writes

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 07](07-object-quota.md) · [Next · 09](09-maintenance.md)

**Parent phase** P04 · P10 &nbsp; · &nbsp; **Depends on** [06](06-authenticated-api.md), [07](07-object-quota.md)

**Targets** Worker + Cloudflare  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/08/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/08/08-offline-repo.md) · [Backend](code/08/08-backend-repo.md) · [Supabase SQL](code/08/08-supabase-update.sql) · [Cloudflare](code/08/08-cloudflare.md)

## What changes

The provider may finish a write before the Worker can save its receipt. Unconditional retries could create an extra version or delete the wrong object.

## Implementation reference

1. **Cloudflare** — Match the existing private Backblaze B2 configuration in [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) to the approved bucket and provider contract. Resolve version identifiers, multipart listing and abort support, exact-version ranges, timeouts and bounded cleanup permissions. Keep credentials in existing secret bindings only. Do not introduce a public bucket.

2. **Worker** — In [`src/object-storage-backblaze.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/object-storage-backblaze.ts) and [`src/offline-game-marketplace/storage.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/storage.ts) isolate marketplace single-attempt calls. Require exact version identity, consistent part receipts, bounded ranges and full SHA-256 and length validation on the stored bytes. Leave other products’ retry policies alone.

3. In [`src/offline-game-marketplace/provider-operation.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/provider-operation.ts) persist the exact key, token, purpose and mutation state before provider mutation. In [`coordinator.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/coordinator.ts) retain uncertain guards across failures. Reconcile known receipts against matching inventory. Never expire a guard solely by age.

4. In [`recovery.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/recovery.ts) use the original immutable upload key, recheck live references, and delete only an unreferenced version or abort the intended multipart upload. Follow [`docs/offline-game-marketplace-operations.md`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md) for ambiguous guards. Require owner review and evidence that no mutation is still running.

5. **Supabase** — Keep guard, cleanup and confirmation changes atomic under the matching creator lock. **Offline** receives a resumable or pending state until authoritative resolution. No direct provider request from the client.

## Current outcome

Exact-version reads, receipts and ambiguous-operation guards are in source. Obtain the provider capability and recovery decision for version listing, abort and quiescence before enabling transfers.

[Return to the shared tracker](README.md#progress).
