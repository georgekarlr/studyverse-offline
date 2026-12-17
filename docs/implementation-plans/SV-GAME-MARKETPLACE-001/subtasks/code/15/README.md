# 15 · Protect managed storage and ordinary backups

**Implemented · No action needed.**

Managed game data is already separated from ordinary backups, restores and editable projects.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

Tasks 10–21 already have their source changes. If you have not finished the backend work, return to [the action list](../README.md).

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../15-managed-storage.md) · [Original SQL reference](15-supabase-update.sql) · [Configuration notes](15-cloudflare.md)

### Offline sources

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

### Backend sources

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/contracts.ts)

[Backend notes](15-backend-repo.md)

</details>
