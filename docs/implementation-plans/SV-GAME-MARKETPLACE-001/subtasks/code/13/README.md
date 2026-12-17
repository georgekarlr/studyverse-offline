# 13 · Complete My Publications in each category

[Guide](../../13-my-publications.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Category listings, connectivity-aware editing, explicit replacement and confirmed deletion are integrated.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 13 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/components/ide/MarketplaceMetadataDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceMetadataDialog.tsx)
- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/management.ts)
- [src/marketplace/publicationDetails.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDetails.ts)
- [src/components/ide/MarketplaceLibraryPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceLibraryPanel.tsx)
- [src/components/ide/MarketplaceTransferPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceTransferPanel.tsx)

[Application notes](13-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)

[Backend notes](13-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](13-supabase-update.sql) · [Step configuration](13-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
