# 18 · Connect all four launch and teardown paths

[Guide](../../18-category-launch.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Standard and Session use the Practice path. Adventure and Independent use their existing players. All four resolve managed generations and use scoped teardown.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 18 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src/marketplace/launch.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/launch.ts)
- [src/marketplace/useManagedPracticeLaunch.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/useManagedPracticeLaunch.ts)
- [src/marketplace/playbackTeardown.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/playbackTeardown.ts)
- [src/marketplace/selection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/selection.ts)
- [src/marketplace/ManagedPlayerBoundary.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/ManagedPlayerBoundary.tsx)
- [src/components/player/PracticeSetupModal.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/player/PracticeSetupModal.tsx)
- [src/components/games/GeneralModuleGames.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/games/GeneralModuleGames.tsx)
- [src/components/player/SessionGamePracticeView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/player/SessionGamePracticeView.tsx)
- [src/marketplace/standardPackageGuest.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/standardPackageGuest.ts)
- [src/components/player/AdventureLaunchModal.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/player/AdventureLaunchModal.tsx)
- [src/components/player/IndependentLaunchModal.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/player/IndependentLaunchModal.tsx)
- [src/components/player/AdventurePlayView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/player/AdventurePlayView.tsx)
- [src/components/player/IndependentPlayView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/player/IndependentPlayView.tsx)
- [src/engine/runtime/preparedSessionSandbox.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/preparedSessionSandbox.ts)
- [src/engine/runtime/preparedAdventureSandbox.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/preparedAdventureSandbox.ts)
- [src/engine/runtime/preparedIndependentSandbox.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/preparedIndependentSandbox.ts)
- [src/engine/runtime/runtimeMessageGate.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/runtimeMessageGate.ts)
- [src/engine/runtime/sandboxPolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/sandboxPolicy.ts)

[Application notes](18-offline-repo.md)

## Worker · stage-1

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/contracts.ts)

[Backend notes](18-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](18-supabase-update.sql) · [Step configuration](18-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
