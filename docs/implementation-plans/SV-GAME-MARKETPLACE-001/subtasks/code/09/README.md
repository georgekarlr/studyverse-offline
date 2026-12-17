# 09 · Register isolated Cloudflare maintenance

[Guide](../../09-maintenance.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

The dispatcher and private permissions are present. The dedicated role cannot log in and lacks the approved profile lock. Provision its isolated connection and register the separate ten-minute trigger only after authorization. Preserve the existing QR schedule.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 09 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/transferDriver.ts)

[Application notes](09-offline-repo.md)

## Worker · stage-1

- [src/types.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/types.ts)
- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/maintenance-schedule.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)
- [src/qrph-expiry-sweep.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/qrph-expiry-sweep.ts)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)
- [sql/review/offline_game_marketplace_maintenance_role.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_maintenance_role.sql)
- [sql/review/offline_game_marketplace_maintenance_permissions.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_maintenance_permissions.sql)

[Backend notes](09-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](09-supabase-update.sql) · [Step configuration](09-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

The initial setup is present. Do not replay existing objects. See the [database inventory and remaining access decisions](../DATABASE.md).
