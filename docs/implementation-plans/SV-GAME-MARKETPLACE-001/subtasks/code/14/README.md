# 14 · Separate Owned Games from installed copies

[Guide](../../14-owned-games.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The account cache updates after all pages arrive. Fetch, explicit install, revision comparison and reset consent are separate operations.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 14 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/domain.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/localStore.ts)
- [src/components/ide/MarketplaceLibraryPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceLibraryPanel.tsx)
- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/management.ts)

[Application notes](14-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-access.ts)

[Backend notes](14-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](14-supabase-update.sql) · [Step configuration](14-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
