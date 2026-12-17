# 12 · Finish IDE submission and pending drafts

[Guide](../../12-ide-submission.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The IDE and pending panel preserve uncertain requests, confirm discard and cancellation, and report a publication only with a committed outcome.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 12 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/components/ide/PendingPublicationPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PendingPublicationPanel.tsx)
- [src/components/ide/PublicationDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PublicationDialog.tsx)
- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)
- [src/components/ide/EditorPublicationAction.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/EditorPublicationAction.tsx)
- [src/components/ui/ConfirmDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ui/ConfirmDialog.tsx)
- [src/components/ide/MarketplaceTransferPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceTransferPanel.tsx)

[Application notes](12-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/request-reconciliation.ts)
- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/metadata.ts)

[Backend notes](12-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](12-supabase-update.sql) · [Step configuration](12-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
