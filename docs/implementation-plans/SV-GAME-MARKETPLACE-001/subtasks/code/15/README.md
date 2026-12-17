# 15 · Protect managed storage and ordinary backups

[Guide](../../15-managed-storage.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The protected namespace and repository guards cover ordinary backup, restore, managed identities and asset references.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 15 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/ordinaryStorageBoundary.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/ordinaryStorageBoundary.ts)
- [src/marketplace/managedBytes.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/managedBytes.ts)
- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/migrations.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/localStore.ts)
- [src/persistence/accountWorkspace.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/accountWorkspace.ts)
- [src/persistence/projectContent/quotaManager.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/projectContent/quotaManager.ts)
- [src/persistence/repository.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/repository.ts)
- [src/marketplace/managedAssetGuard.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/managedAssetGuard.ts)
- [src/marketplace/capabilities.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/capabilities.ts)
- [src/services/libraryBackupService.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/services/libraryBackupService.ts)
- [src/engine/runtime/assetLibraryBackup.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/assetLibraryBackup.ts)
- [src/engine/runtime/gameSaveLibraryBackup.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/gameSaveLibraryBackup.ts)
- [src/engine/runtime/universalLibraryBackup.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/universalLibraryBackup.ts)
- [src/persistence/projectContent/contentStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/projectContent/contentStore.ts)

[Application notes](15-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/contracts.ts)

[Backend notes](15-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](15-supabase-update.sql) · [Step configuration](15-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
