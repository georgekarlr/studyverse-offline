# 09 · Register isolated Cloudflare maintenance

[Task steps](../../09-maintenance.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](09-offline-repo.md) · [Worker instructions](09-backend-repo.md) · [SQL Editor](09-supabase-update.sql) · [Cloudflare](09-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path. Include the dedicated connection ID using the [configuration command](../CLOUDFLARE.md#09--dedicated-maintenance-connection) to generate the full Wrangler file.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 09 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/transferDriver.ts)

## Worker · stage-1

The generated private files include their imports and unchanged surrounding code. Use the full files under `changes/backend/` in the local output. Do not upload that directory to the public repository.

- `changes/backend/src/types.ts`
- `changes/backend/src/index.ts`

**Full baseline files for reference**

- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/maintenance-schedule.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/recovery.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/wrangler.jsonc)
- [src/qrph-expiry-sweep.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/qrph-expiry-sweep.ts)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/docs/offline-game-marketplace-operations.md)

## Supabase and Cloudflare

Read the inventory first. The persistent SQL below requires separate approval. [Open the step SQL](09-supabase-update.sql).

[09-maintenance-role.sql](09-maintenance-role.sql) — Prepare the isolated maintenance role with login disabled. Existing roles require a reviewed delta. This step sets no password and grants no table privileges. Leave login closed until the database owner approves the role, profile lock, scoped permissions and dependency isolation.

[Private column permissions and policies](09-private-permissions.sql) follow the disabled-role migration. Leave login disabled pending the shared profile and role isolation decision.

[Step configuration](09-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../09-maintenance.md#finish-this-step) before updating progress.
