# 18 · Connect all four launch and teardown paths

[Task steps](../../18-category-launch.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](18-offline-repo.md) · [Worker instructions](18-backend-repo.md) · [SQL Editor](18-supabase-update.sql) · [Cloudflare](18-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 18 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/launch.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/launch.ts)
- [src/marketplace/useManagedPracticeLaunch.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/useManagedPracticeLaunch.ts)
- [src/marketplace/playbackTeardown.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/playbackTeardown.ts)
- [src/marketplace/selection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/selection.ts)
- [src/marketplace/ManagedPlayerBoundary.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/ManagedPlayerBoundary.tsx)
- [src/components/player/PracticeSetupModal.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/player/PracticeSetupModal.tsx)
- [src/components/games/GeneralModuleGames.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/games/GeneralModuleGames.tsx)
- [src/components/player/SessionGamePracticeView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/player/SessionGamePracticeView.tsx)
- [src/marketplace/standardPackageGuest.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/standardPackageGuest.ts)
- [src/components/player/AdventureLaunchModal.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/player/AdventureLaunchModal.tsx)
- [src/components/player/IndependentLaunchModal.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/player/IndependentLaunchModal.tsx)
- [src/components/player/AdventurePlayView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/player/AdventurePlayView.tsx)
- [src/components/player/IndependentPlayView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/player/IndependentPlayView.tsx)
- [src/engine/runtime/preparedSessionSandbox.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/preparedSessionSandbox.ts)
- [src/engine/runtime/preparedAdventureSandbox.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/preparedAdventureSandbox.ts)
- [src/engine/runtime/preparedIndependentSandbox.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/preparedIndependentSandbox.ts)
- [src/engine/runtime/runtimeMessageGate.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/runtimeMessageGate.ts)
- [src/engine/runtime/sandboxPolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/sandboxPolicy.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/contracts.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](18-supabase-update.sql).

[Step configuration](18-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../18-category-launch.md#finish-this-step) before updating progress.
