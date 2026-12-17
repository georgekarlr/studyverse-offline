# 04 · Integrate shared PostgreSQL usage and enforcement

[Guide](../../04-shared-meter.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The diagnostic functions exist. The shared usage, breakdown and enforcement functions still need the games contribution, peer definition updates and a common policy-before-profile lock order.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 04 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](04-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transactions.ts)
- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/quota.ts)
- [sql/review/offline_game_marketplace_accounting_candidate.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_accounting_candidate.sql)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-access.ts)
- [src/account-database-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-database-storage.ts)
- [src/classroom-b1-accounting-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/classroom-b1-accounting-status.ts)

[Backend notes](04-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](04-supabase-update.sql) · [Step configuration](04-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

The initial setup is present. Do not replay existing objects. See the [database inventory and remaining access decisions](../DATABASE.md).
