# 18 · Connect all four launch and teardown paths

**Implemented · No action needed.**

Standard and Session games already launch through Practice. Adventure and Independent games use their existing players and clean up on exit.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

Tasks 10–21 already have their source changes. If you have not finished the backend work, return to [the action list](../README.md).

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../18-category-launch.md) · [Original SQL reference](18-supabase-update.sql) · [Configuration notes](18-cloudflare.md)

### Offline sources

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

### Backend sources

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/contracts.ts)

[Backend notes](18-backend-repo.md)

</details>
