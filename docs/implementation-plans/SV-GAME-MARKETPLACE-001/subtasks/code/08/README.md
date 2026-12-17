# 08 · Pin Backblaze objects and recover ambiguous writes

[Guide](../../08-private-storage.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Exact-version reads, receipts and ambiguous-operation guards are in source. Obtain the provider capability and recovery decision for version listing, abort and quiescence before enabling transfers.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 08 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](08-offline-repo.md)

## Worker · stage-1

- [src/object-storage-backblaze.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/object-storage-backblaze.ts)
- [src/offline-game-marketplace/storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/storage.ts)
- [src/offline-game-marketplace/provider-operation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/provider-operation.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)
- [src/offline-game-marketplace/coordinator.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/coordinator.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)

[Backend notes](08-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](08-supabase-update.sql) · [Step configuration](08-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
