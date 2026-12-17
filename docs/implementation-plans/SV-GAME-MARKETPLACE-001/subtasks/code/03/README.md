# 03 · Prepare the private schema and role boundaries

[Guide](../../03-private-schema.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The eight private tables have row security. The maintenance role and its private policies exist. The request role still lacks table access. The database owner must approve the narrow request policies and profile-lock design. Do not rerun setup.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 03 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/migrations.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](03-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transactions.ts)
- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/maintenance-schedule.ts)
- [sql/review/offline_game_marketplace_foundation.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_foundation.sql)

[Backend notes](03-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](03-supabase-update.sql) · [Step configuration](03-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

The initial setup is present. Do not replay existing objects. See the [database inventory and remaining access decisions](../DATABASE.md).
