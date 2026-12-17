# 17 · Commit replacements and retire local generations

[Guide](../../17-swap-and-uninstall.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Replacement retires the previous generation in the installation transaction. Cleanup handles saves and retired checkpoints while retaining global settings and study history.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 17 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/lifecycleLock.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/lifecycleLock.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/localStore.ts)
- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/management.ts)
- [src/marketplace/managedLifecycle.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/managedLifecycle.ts)
- [src/persistence/gameSaveService.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/gameSaveService.ts)
- [src/persistence/recoveryStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/recoveryStore.ts)
- [src/marketplace/retiredCheckpointReferences.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/retiredCheckpointReferences.ts)

[Application notes](17-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-status.ts)

[Backend notes](17-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](17-supabase-update.sql) · [Step configuration](17-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
