# 16 · Resume and cancel without losing receipts

[Guide](../../16-resumable-transfers.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

A missing begin response uses the request key. Uploads use acknowledged offsets, downloads use stored offsets and a lost final receipt is reconciled before local commit.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 16 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/transferDriver.ts)
- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/localStore.ts)
- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/management.ts)
- [src/marketplace/transferState.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/transferState.ts)

[Application notes](16-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/routes.ts)
- [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/request-reconciliation.ts)
- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-status.ts)
- [src/offline-game-marketplace/coordinator.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/coordinator.ts)

[Backend notes](16-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](16-supabase-update.sql) · [Step configuration](16-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
