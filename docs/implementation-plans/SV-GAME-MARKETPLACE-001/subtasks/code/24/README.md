# 24 · Record the actual production outcome

[Guide](../../24-release-record.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Record deployed versions and the release outcome after actual delivery. A source commit does not establish production availability.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 24 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/releasePolicy.ts)

[Application notes](24-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)

[Backend notes](24-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](24-supabase-update.sql) · [Step configuration](24-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
