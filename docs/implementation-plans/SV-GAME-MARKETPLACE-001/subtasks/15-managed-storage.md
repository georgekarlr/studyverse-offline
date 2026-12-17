# 15 · Protect managed storage and ordinary backups

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 14](14-owned-games.md) · [Next · 16](16-resumable-transfers.md)

**Parent phase** P09 &nbsp; · &nbsp; **Depends on** [02](02-contracts.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/15/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/15/15-offline-repo.md) · [Backend](code/15/15-backend-repo.md) · [Supabase · no SQL](code/15/15-supabase-update.sql) · [Cloudflare](code/15/15-cloudflare.md)

## What changes

Managed runtimes share account storage infrastructure with editable projects. A hidden export button alone cannot prevent a protected identity from entering an ordinary backup.

## Implementation reference

1. **Offline** — In [`src/persistence/migrations.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/migrations.ts) preserve 017 namespace, 018 lifecycle, 019 download intent and 020 format compatibility. Use a subsequent additive migration for any missing field. Keep historical HTML defaults and generation identities intact.

2. In [`src/marketplace/localStore.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/localStore.ts), [`managedBytes.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/managedBytes.ts) and [`src/persistence/accountWorkspace.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/accountWorkspace.ts) bind bytes, journals and cleanup to the active account. Include staged and retired blobs in capacity decisions alongside [`src/persistence/projectContent/quotaManager.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/projectContent/quotaManager.ts).

3. Trace mutation, import, export and restore entry points through [`src/persistence/repository.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/repository.ts), [`src/marketplace/ordinaryStorageBoundary.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/ordinaryStorageBoundary.ts), [`managedAssetGuard.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/managedAssetGuard.ts) and [`capabilities.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/capabilities.ts). Reject reserved and retired identities even when the caller bypasses the UI.

4. In [`src/services/libraryBackupService.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/services/libraryBackupService.ts), [`src/engine/runtime/assetLibraryBackup.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/assetLibraryBackup.ts), [`gameSaveLibraryBackup.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/gameSaveLibraryBackup.ts) and [`universalLibraryBackup.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/universalLibraryBackup.ts) exclude managed-only content before staging or serialization. Preserve valid ordinary JSON and ZIP workflows. Consult [`src/persistence/projectContent/contentStore.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/projectContent/contentStore.ts) references before reclaiming shared assets.

5. **Worker, Supabase and Cloudflare** — No changes. Keep private installation bytes local and outside normal project sync or export.

## Current outcome

The protected namespace and repository guards cover ordinary backup, restore, managed identities and asset references.

[Return to the shared tracker](README.md#progress).
