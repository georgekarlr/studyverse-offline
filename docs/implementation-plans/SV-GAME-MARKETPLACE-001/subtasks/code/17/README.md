# 17 · Commit replacements and retire local generations

[Task steps](../../17-swap-and-uninstall.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](17-offline-repo.md) · [Worker instructions](17-backend-repo.md) · [SQL Editor](17-supabase-update.sql) · [Cloudflare](17-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 17 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/lifecycleLock.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/lifecycleLock.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/localStore.ts)
- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/management.ts)
- [src/marketplace/managedLifecycle.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/managedLifecycle.ts)
- [src/persistence/gameSaveService.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/gameSaveService.ts)
- [src/persistence/recoveryStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/recoveryStore.ts)
- [src/marketplace/retiredCheckpointReferences.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/retiredCheckpointReferences.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transfer-status.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](17-supabase-update.sql).

[Step configuration](17-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../17-swap-and-uninstall.md#finish-this-step) before updating progress.
