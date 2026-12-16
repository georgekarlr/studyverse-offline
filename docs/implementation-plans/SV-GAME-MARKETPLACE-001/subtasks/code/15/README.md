# 15 · Protect managed storage and ordinary backups

[Task steps](../../15-managed-storage.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](15-offline-repo.md) · [Worker instructions](15-backend-repo.md) · [SQL Editor](15-supabase-update.sql) · [Cloudflare](15-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 15 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/ordinaryStorageBoundary.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/ordinaryStorageBoundary.ts)
- [src/marketplace/managedBytes.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/managedBytes.ts)
- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/migrations.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/localStore.ts)
- [src/persistence/accountWorkspace.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/accountWorkspace.ts)
- [src/persistence/projectContent/quotaManager.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/projectContent/quotaManager.ts)
- [src/persistence/repository.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/repository.ts)
- [src/marketplace/managedAssetGuard.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/managedAssetGuard.ts)
- [src/marketplace/capabilities.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/capabilities.ts)
- [src/services/libraryBackupService.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/services/libraryBackupService.ts)
- [src/engine/runtime/assetLibraryBackup.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/assetLibraryBackup.ts)
- [src/engine/runtime/gameSaveLibraryBackup.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/gameSaveLibraryBackup.ts)
- [src/engine/runtime/universalLibraryBackup.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/universalLibraryBackup.ts)
- [src/persistence/projectContent/contentStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/projectContent/contentStore.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/contracts.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](15-supabase-update.sql).

[Step configuration](15-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../15-managed-storage.md#finish-this-step) before updating progress.
