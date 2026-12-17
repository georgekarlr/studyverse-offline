# 09 · Register isolated Cloudflare maintenance

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 08](08-private-storage.md) · [Next · 10](10-prepare-runnable.md)

**Parent phase** P04 · P10 &nbsp; · &nbsp; **Depends on** [03](03-private-schema.md), [05](05-reserve-retention.md), [08](08-private-storage.md)

**Targets** Worker + Cloudflare + Supabase  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/09/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/09/09-offline-repo.md) · [Backend](code/09/09-backend-repo.md) · [Supabase SQL](code/09/09-supabase-update.sql) · [Cloudflare](code/09/09-cloudflare.md)

## What changes

The maintenance adapter exists. The current Worker scheduled entry runs QR expiry only. Replacing that entry indiscriminately would interrupt billing.

## Implementation reference

1. **Supabase** — Agree the restricted login with the database owner. The candidate `studyverse_game_maintenance` must match [`src/offline-game-marketplace/maintenance-schedule.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/maintenance-schedule.ts). Constrain profile locking, row visibility, column grants and transition guards to the operations in [`recovery.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/recovery.ts). Reject privileged fallback.

2. **Cloudflare** — Prepare a dedicated uncached primary Hyperdrive connection for that login. Use the proposed `MARKETPLACE_MAINTENANCE_HYPERDRIVE` binding. Keep its identifier environment-specific. No connection string in Git. Keep provisioning and activation in the authorized release order.

3. **Worker** — Update [`src/types.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/types.ts) to reuse `OfflineGameMaintenanceBindings`. In [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) retain `*/5 * * * *` for QR expiry and add the approved marketplace schedule separately. The adapter currently proposes `*/10 * * * *`. Keep config and `OFFLINE_GAME_MAINTENANCE_CRON` aligned.

4. In [`src/index.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/index.ts) compose the scheduled entry by matching `controller.cron`. Preserve `runQrExpirySchedule` from [`src/qrph-expiry-sweep.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/qrph-expiry-sweep.ts) on its existing expression. Route only the marketplace expression to `runOfflineGameMaintenanceSchedule`. No HTTP maintenance endpoint.

5. Keep `offlineGameMaintenanceEnabled` independent and off during construction. Bound work in [`recovery.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/recovery.ts) against Worker duration limits and provider deadlines. Record aggregate counts only. Document deferral, retries and shutdown handling in [`docs/offline-game-marketplace-operations.md`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md). **Offline** needs no scheduler changes.

## Current outcome

The dispatcher and private permissions are present. The dedicated role cannot log in and lacks the approved profile lock. Provision its isolated connection and register the separate ten-minute trigger only after authorization. Preserve the existing QR schedule.

[Return to the shared tracker](README.md#progress).
