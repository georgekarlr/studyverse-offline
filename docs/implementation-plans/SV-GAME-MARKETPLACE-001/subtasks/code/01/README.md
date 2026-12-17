# 01 · Confirm scope and shared ownership

[Guide](../../01-scope-and-ownership.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Both source revisions, repository scope and service inventory reconciled. Shared ownership recorded in the coordination register.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 01 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/releasePolicy.ts)
- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runtimeLimits.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)
- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/migrations.ts)

[Application notes](01-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)
- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/db-routing.ts)
- [AGENTS.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/AGENTS.md)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)

[Backend notes](01-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](01-supabase-update.sql) · [Step configuration](01-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
