# 09 · Backend Worker

[Guide](../../09-maintenance.md) · [Current status](../../README.md#progress) · [Local export](../COMPLETE.md)

The dispatcher and private permissions are present. The dedicated role cannot log in and lacks the approved profile lock. Provision its isolated connection and register the separate ten-minute trigger only after authorization. Preserve the existing QR schedule.

## Committed Worker · stage-1

- [src/types.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/types.ts)
- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/maintenance-schedule.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)
- [src/qrph-expiry-sweep.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/qrph-expiry-sweep.ts)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)
- [sql/review/offline_game_marketplace_maintenance_role.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_maintenance_role.sql)
- [sql/review/offline_game_marketplace_maintenance_permissions.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_maintenance_permissions.sql)

Copy the complete source only when restoring the corresponding revision. These edits are already present. Do not apply the original proposed patch again.
