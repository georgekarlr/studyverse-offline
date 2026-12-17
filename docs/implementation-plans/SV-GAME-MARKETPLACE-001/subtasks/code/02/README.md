# 02 · Align client and Worker contracts

[Guide](../../02-contracts.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Client and Worker use the same account/publication identity, runtime format, revision, byte count and SHA-256. Missing historical format maps to HTML.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 02 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/domain.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)
- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runtimeLimits.ts)

[Application notes](02-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/contracts.ts)
- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/metadata.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/routes.ts)
- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)

[Backend notes](02-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](02-supabase-update.sql) · [Step configuration](02-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
