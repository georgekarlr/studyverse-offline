# 10 · Seal the exact creator runnable

[Guide](../../10-prepare-runnable.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Shared preparation rejects protected projects and binds confirmation to the saved runnable.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 10 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/publicationPreparation.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationPreparation.ts)
- [src/persistence/repository.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/repository.ts)
- [src/marketplace/preparedRuntime.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/preparedRuntime.ts)
- [src/engine/sharedIdeTransfers.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/sharedIdeTransfers.ts)
- [src/engine/runnableAppBuilder.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runnableAppBuilder.ts)
- [src/marketplace/codeOptimization.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/codeOptimization.ts)
- [src/marketplace/packagePreparation.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/packagePreparation.ts)
- [src/components/ide/PublicationLiveTest.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/PublicationLiveTest.tsx)
- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)

[Application notes](10-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/runtime-format.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/runtime-format.ts)

[Backend notes](10-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](10-supabase-update.sql) · [Step configuration](10-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
