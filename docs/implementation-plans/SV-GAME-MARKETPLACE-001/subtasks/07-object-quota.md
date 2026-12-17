# 07 · Reconcile object quota and staging

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 06](06-authenticated-api.md) · [Next · 08](08-private-storage.md)

**Parent phase** P04 &nbsp; · &nbsp; **Depends on** [04](04-shared-meter.md), [05](05-reserve-retention.md), [06](06-authenticated-api.md)

**Targets** Worker + Supabase  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/07/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/07/07-offline-repo.md) · [Backend](code/07/07-backend-repo.md) · [Supabase SQL](code/07/07-supabase-update.sql) · [Cloudflare](code/07/07-cloudflare.md)

## What changes

Current runtime bytes, growth reservations and temporary multipart data have different lifetimes. Totals and inventory must describe the same owner obligations.

## Implementation reference

1. **Worker** — Keep [`src/offline-game-marketplace/accounting.ts#gameChargedRowsSql`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/accounting.ts) as the common source for [`src/account-storage.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/account-storage.ts) and [`src/account-storage-inventory.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/account-storage-inventory.ts). Charge the creator once regardless of entitlement count. Exclude only the current transfer reservation during its own commit calculation.

2. In [`src/offline-game-marketplace/quota.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/quota.ts) and [`publication-writes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/publication-writes.ts), reserve positive growth above the previous runtime. A replacement of 20 MiB with 25 MiB reserves 5 MiB of permanent growth. Budget the full incoming staged object and provider overhead separately. Preserve capacity for existing cleanup.

3. In [`coordinator.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/coordinator.ts) and [`transactions.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transactions.ts) reacquire owner and publication locks, re-evaluate capacity and expected revision, then commit pointer, entitlement, accounting and cleanup obligation together. Keep the prior pointer on failure.

4. **Supabase** — Keep current, staged, replaced, canceled and deleted states distinguishable. Keep deleted current bytes charged until provider cleanup is confirmed. Release superseded temporary exposure only after its own cleanup. Preserve the independent SQL meter from 04.

5. **Cloudflare** — Maintain accounting for existing obligations if access is suspended. Resolve the shared use of `offlineGameAccountingEnabled` by dispatch and totals before rollout in 21. **Offline** shows actionable capacity feedback without exposing object names.

## Current outcome

Net growth and peak staging calculations are present. Confirm the physical staging limit and provider accounting for current, pending and retained deletion bytes before admitting uploads.

[Return to the shared tracker](README.md#progress).
