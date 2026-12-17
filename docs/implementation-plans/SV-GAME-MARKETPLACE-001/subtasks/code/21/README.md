# 21 · Update only changed manual instructions

[Guide](../../21-manual.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Manual sections 5 and 8 preserve local import help. Marketplace instructions follow feature availability.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 21 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/components/views/ManualView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/views/ManualView.tsx)

[Application notes](21-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/metadata.ts)

[Backend notes](21-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](21-supabase-update.sql) · [Step configuration](21-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
