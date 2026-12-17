# 20 · Finish keyboard, narrow-screen and progress states

[Guide](../../20-accessible-layout.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Library controls, named cards, narrow dialogs and a shared progress component cover uploads, resumes and downloads. Finalizing remains separate from completion.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 20 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/components/ide/GameModuleLibrary.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/GameModuleLibrary.tsx)
- [src/components/ide/PublicationDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PublicationDialog.tsx)
- [src/components/ide/PendingPublicationPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PendingPublicationPanel.tsx)
- [src/components/ide/MarketplaceLibraryPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceLibraryPanel.tsx)
- [src/components/ui/TopLayerDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ui/TopLayerDialog.tsx)
- [src/components/ui/ConfirmDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ui/ConfirmDialog.tsx)
- [src/components/ide/MarketplaceTransferPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceTransferPanel.tsx)

[Application notes](20-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-status.ts)

[Backend notes](20-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](20-supabase-update.sql) · [Step configuration](20-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
