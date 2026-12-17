# 07 · Reconcile object quota and staging

[Guide](../../07-object-quota.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Net growth and peak staging calculations are present. Confirm the physical staging limit and provider accounting for current, pending and retained deletion bytes before admitting uploads.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 07 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)

[Application notes](07-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/accounting.ts)
- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/quota.ts)
- [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage-inventory.ts)
- [src/account-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/coordinator.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/coordinator.ts)
- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transactions.ts)
- [sql/review/offline_game_marketplace_object_exposure.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_object_exposure.sql)

[Backend notes](07-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](07-supabase-update.sql) · [Step configuration](07-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

The initial setup is present. Do not replay existing objects. See the [database inventory and remaining access decisions](../DATABASE.md).
