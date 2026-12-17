# 18 · Connect all four launch and teardown paths

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 17](17-swap-and-uninstall.md) · [Next · 19](19-workspace-lifecycle.md)

**Parent phase** P12 &nbsp; · &nbsp; **Depends on** [11](11-format-parity.md), [15](15-managed-storage.md), [17](17-swap-and-uninstall.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/18/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/18/18-offline-repo.md) · [Backend](code/18/18-backend-repo.md) · [Supabase · no SQL](code/18/18-supabase-update.sql) · [Cloudflare](code/18/18-cloudflare.md)

## What changes

A selection card contains metadata only. Resolve the authorized active generation at launch, then retain the existing player and host scoring logic.

## Implementation reference

1. **Offline** — In [`src/marketplace/selection.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/selection.ts), [`launch.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/launch.ts) and [`ManagedPlayerBoundary.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/ManagedPlayerBoundary.tsx) keep the metadata projection separate from runtime bytes. Recheck account access, category, active generation, format and fingerprint inside `resolveManagedLaunch`.

2. For Standard and Session, connect [`src/components/player/PracticeSetupModal.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/player/PracticeSetupModal.tsx) and [`src/marketplace/useManagedPracticeLaunch.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/useManagedPracticeLaunch.ts) to [`src/components/games/GeneralModuleGames.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/games/GeneralModuleGames.tsx) and [`src/components/player/SessionGamePracticeView.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/player/SessionGamePracticeView.tsx). Preserve supported study types and host grading. Keep Standard package injection in [`src/marketplace/standardPackageGuest.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/standardPackageGuest.ts).

3. For Adventure and Independent, re-resolve the selected generation in [`src/components/player/AdventureLaunchModal.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/player/AdventureLaunchModal.tsx) and [`IndependentLaunchModal.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/player/IndependentLaunchModal.tsx) integration paths. Pass the resolved package through [`AdventurePlayView.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/player/AdventurePlayView.tsx) and [`IndependentPlayView.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/player/IndependentPlayView.tsx) without exposing editable source.

4. Keep [`src/engine/runtime/preparedSessionSandbox.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/preparedSessionSandbox.ts), [`preparedAdventureSandbox.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/preparedAdventureSandbox.ts), [`preparedIndependentSandbox.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/preparedIndependentSandbox.ts), [`runtimeMessageGate.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/runtimeMessageGate.ts) and [`sandboxPolicy.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/sandboxPolicy.ts) authoritative. In [`src/marketplace/playbackTeardown.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/playbackTeardown.ts) drain accepted saves, checkpoints and broker cleanup before releasing the play lease. Protect against late startup after navigation.

5. **Worker, Supabase and Cloudflare** — No new launch API, runtime engine, direct cloud stream or per-game access timer. Reuse the existing account policy.

## Current outcome

Standard and Session use the Practice path. Adventure and Independent use their existing players. All four resolve managed generations and use scoped teardown.

[Return to the shared tracker](README.md#progress).
