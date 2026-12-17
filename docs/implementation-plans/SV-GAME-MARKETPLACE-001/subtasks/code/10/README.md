# 10 · Seal the exact creator runnable

**Implemented · No action needed.**

The IDE already prepares the saved game and prevents publication of protected projects. The confirmation applies to the exact saved version.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

Tasks 10–21 already have their source changes. If you have not finished the backend work, return to [the action list](../README.md).

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../10-prepare-runnable.md) · [Original SQL reference](10-supabase-update.sql) · [Configuration notes](10-cloudflare.md)

### Offline sources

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

### Backend sources

- [src/offline-game-marketplace/runtime-format.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/runtime-format.ts)

[Backend notes](10-backend-repo.md)

</details>
