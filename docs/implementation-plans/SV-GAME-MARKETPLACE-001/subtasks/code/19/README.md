# 19 · Isolate account changes and network recovery

[Guide](../../19-workspace-lifecycle.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Workspace changes invalidate dialogs and requests. Confirmations recheck network requirements and local uninstall stays available offline.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 19 ../studyverse-hyperdrive-worker
```

## Offline · main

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

## Worker · stage-1

- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-status.ts)

[Backend notes](19-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](19-supabase-update.sql) · [Step configuration](19-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
