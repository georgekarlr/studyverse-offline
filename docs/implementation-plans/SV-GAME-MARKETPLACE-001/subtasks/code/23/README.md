# 23 · Sequence database, Worker and client activation

[Task steps](../../23-release-order.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](23-offline-repo.md) · [Worker instructions](23-backend-repo.md) · [SQL Editor](23-supabase-update.sql) · [Cloudflare](23-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path. The Worker entry point includes step 09. Preserve the earlier dedicated binding and scheduler configuration.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 23 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/releasePolicy.ts)

## Worker · stage-1

The generated private files include their imports and unchanged surrounding code. Use the full files under `changes/backend/` in the local output. Do not upload that directory to the public repository.

- `changes/backend/src/offline-game-marketplace/release-policy.ts`
- `changes/backend/src/index.ts`
- `changes/backend/src/offline-game-marketplace/routes.ts`

**Full baseline files for reference**

- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/accounting.ts)
- [src/account-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/account-storage.ts)
- [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/account-storage-inventory.ts)

## Supabase and Cloudflare

Use the read-only SQL file only when its stated prerequisites are present. [Open the step SQL](23-supabase-update.sql).

[Step configuration](23-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../23-release-order.md#finish-this-step) before updating progress.
