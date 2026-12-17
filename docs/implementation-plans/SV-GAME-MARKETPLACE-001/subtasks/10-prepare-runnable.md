# 10 · Seal the exact creator runnable

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 09](09-maintenance.md) · [Next · 11](11-format-parity.md)

**Parent phase** P05 &nbsp; · &nbsp; **Depends on** [02](02-contracts.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/10/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/10/10-offline-repo.md) · [Backend](code/10/10-backend-repo.md) · [Supabase · no SQL](code/10/10-supabase-update.sql) · [Cloudflare](code/10/10-cloudflare.md)

## What changes

Each category already builds runnable content. Publication must bind the saved project, prepared bytes and creator confirmation without changing ordinary exports.

## Implementation reference

1. **Offline** — In [`src/marketplace/publicationPreparation.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/publicationPreparation.ts) call the existing builders through [`src/engine/sharedIdeTransfers.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/sharedIdeTransfers.ts). Keep Standard on [`src/engine/runnableAppBuilder.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runnableAppBuilder.ts) and the Session, Adventure and Independent builders in [`src/engine/runtime/`](https://github.com/georgekarlr/studyverse-offline/tree/main/src/engine/runtime). Reject protected sources before reading project content.

2. Apply [`src/marketplace/codeOptimization.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/codeOptimization.ts) only to supported creator content before sealing. Preserve SDK names and callbacks. Keep trusted engines and ordinary export paths outside this pass. Exclude editable source trees, source maps, credentials and development resources.

3. In [`src/marketplace/preparedRuntime.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/preparedRuntime.ts) and [`packagePreparation.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/packagePreparation.ts), hash the final bytes and bind the category, format, size and digest. Reuse the same immutable artifact for preview and upload. Invalidate prior confirmation if the generation or executable changes.

4. In [`src/components/ide/PublicationLiveTest.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PublicationLiveTest.tsx) retain the existing creator preview and confirmation flow through the category sandbox. In [`src/marketplace/publicationDrafts.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/publicationDrafts.ts) persist the destination and confirmation together. Recheck `assertPublicationSourceCurrent` before creating an intent.

5. **Worker** consumes the descriptor through [`src/offline-game-marketplace/runtime-format.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/runtime-format.ts). **Supabase and Cloudflare** require no configuration changes.

## Current outcome

Shared preparation rejects protected projects and binds confirmation to the saved runnable.

[Return to the shared tracker](README.md#progress).
