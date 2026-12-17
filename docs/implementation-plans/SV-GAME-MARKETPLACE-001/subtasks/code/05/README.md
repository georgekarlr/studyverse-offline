# 05 · Bound recovery space and account retention

[Guide](../../05-reserve-retention.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The SQL exposure function and Worker helper exist. Agree the reserve ceiling, authenticated obligation rules, terminal history retention and account removal behavior before connecting the locked reader.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 05 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)

[Application notes](05-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/quota.ts)
- [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/request-reconciliation.ts)
- [sql/review/offline_game_marketplace_accounting_candidate.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_accounting_candidate.sql)
- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/accounting.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [sql/review/offline_game_marketplace_reserve_policy.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_reserve_policy.sql)

[Backend notes](05-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](05-supabase-update.sql) · [Step configuration](05-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

The initial setup is present. Do not replay existing objects. See the [database inventory and remaining access decisions](../DATABASE.md).
