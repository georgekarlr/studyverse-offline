# 19 · Isolate account changes and network recovery

**Implemented · No action needed.**

Account changes already close dialogs and cancel stale requests. The app checks connectivity again before online actions and still allows offline removal.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

Tasks 10–21 already have their source changes. If you have not finished the backend work, return to [the action list](../README.md).

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../19-workspace-lifecycle.md) · [Original SQL reference](19-supabase-update.sql) · [Configuration notes](19-cloudflare.md)

### Offline sources

- [src/components/ide/MarketplaceLibraryPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceLibraryPanel.tsx)
- [src/marketplace/workspaceUi.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/workspaceUi.ts)
- [src/auth/AuthProvider.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/auth/AuthProvider.tsx)
- [src/persistence/accountWorkspace.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/accountWorkspace.ts)
- [src/runtime/lifecycleCoordinator.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/runtime/lifecycleCoordinator.ts)
- [src/components/views/GameModulesIdeView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/views/GameModulesIdeView.tsx)
- [src/components/ide/GameModuleLibrary.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/GameModuleLibrary.tsx)
- [src/components/ide/MarketplaceMetadataDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceMetadataDialog.tsx)
- [src/components/ide/PublicationDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PublicationDialog.tsx)
- [src/components/ide/PendingPublicationPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PendingPublicationPanel.tsx)
- [src/components/ide/MarketplaceTransferPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceTransferPanel.tsx)

[Application notes](19-offline-repo.md)

### Backend sources

- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-status.ts)

[Backend notes](19-backend-repo.md)

</details>
