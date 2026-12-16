# 10 · Seal the exact creator runnable

[Task steps](../../10-prepare-runnable.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](10-offline-repo.md) · [Worker instructions](10-backend-repo.md) · [SQL Editor](10-supabase-update.sql) · [Cloudflare](10-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 10 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src/marketplace/publicationPreparation.ts](complete/src/marketplace/publicationPreparation.ts.txt)

**Full baseline files for reference**

- [src/persistence/repository.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/repository.ts)
- [src/marketplace/preparedRuntime.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/preparedRuntime.ts)
- [src/engine/sharedIdeTransfers.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/sharedIdeTransfers.ts)
- [src/engine/runnableAppBuilder.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runnableAppBuilder.ts)
- [src/marketplace/codeOptimization.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/codeOptimization.ts)
- [src/marketplace/packagePreparation.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/packagePreparation.ts)
- [src/components/ide/PublicationLiveTest.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/PublicationLiveTest.tsx)
- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/publicationDrafts.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/runtime-format.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/runtime-format.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](10-supabase-update.sql).

[Step configuration](10-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../10-prepare-runnable.md#finish-this-step) before updating progress.
