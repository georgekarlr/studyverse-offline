# 17 · Commit replacements and retire local generations

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 16](16-resumable-transfers.md) · [Next · 18](18-category-launch.md)

**Parent phase** P11 &nbsp; · &nbsp; **Depends on** [15](15-managed-storage.md), [16](16-resumable-transfers.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/17/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/17/17-offline-repo.md) · [Backend](code/17/17-backend-repo.md) · [Supabase · no SQL](code/17/17-supabase-update.sql) · [Cloudflare](code/17/17-cloudflare.md)

## What changes

A remote completion receipt can arrive while an older generation is playing. Existing saves must survive until local replacement succeeds.

## Implementation reference

1. **Offline** — In [`src/marketplace/lifecycleLock.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/lifecycleLock.ts) coordinate the shared play lease with exclusive install, update, restore and uninstall. Return a clear busy state when another tab owns playback. Preserve the existing generation until the exclusive lease succeeds.

2. In [`src/marketplace/management.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/management.ts) and [`localStore.ts#commitInstallation`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/localStore.ts) recheck account, entitlement, target receipt, exact local bytes and update consent. Couple the new installation pointer with retirement of the previous generation through [`managedLifecycle.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/managedLifecycle.ts).

3. Inventory saves, preferences and pending checkpoints in [`src/persistence/gameSaveService.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/gameSaveService.ts), [`recoveryStore.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/recoveryStore.ts) and [`src/marketplace/retiredCheckpointReferences.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/retiredCheckpointReferences.ts). Reject late writes to retired generations. Keep global settings and completed study history. On failure retain the previous playable runtime and progress.

4. In [`localStore.ts#uninstall`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/localStore.ts) require explicit local-loss confirmation. Retire the selected installation only. Resume `drainRetiredBytes` and `drainRetiredRunCheckpoints` after interruption with reference checks and bounded batches. Preserve ownership and the creator project.

5. **Worker, Supabase and Cloudflare** — Local uninstall sends no publication deletion or entitlement revocation. Reinstallation requires current availability and a new authorization.

## Current outcome

Replacement retires the previous generation in the installation transaction. Cleanup handles saves and retired checkpoints while retaining global settings and study history.

[Return to the shared tracker](README.md#progress).
