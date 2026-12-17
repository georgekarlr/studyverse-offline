# 11 · Align binary asset policy and runtime limits

**Implemented · No action needed.**

The client and backend already have matching format limits and validators. Task 23 controls when binary packages become available.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

Tasks 10–21 already have their source changes. If you have not finished the backend work, return to [the action list](../README.md).

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../11-format-parity.md) · [Original SQL reference](11-supabase-update.sql) · [Configuration notes](11-cloudflare.md)

### Offline sources

- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runtimeLimits.ts)
- [src/marketplace/runtimeValidation.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runtimeValidation.ts)
- [src/marketplace/binaryPackagePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPackagePolicy.ts)
- [src/marketplace/runnablePackage.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runnablePackage.ts)
- [src/marketplace/binaryPolicy/policy-lock.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/policy-lock.json)
- [src/marketplace/binaryPolicy/README.md](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/README.md)
- [src/marketplace/binaryGuestCapabilities.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryGuestCapabilities.ts)
- [src/engine/runtime/sandboxPolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/engine/runtime/sandboxPolicy.ts)
- [src/marketplace/binaryPolicy/binary-asset-references.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-asset-references.ts)
- [src/marketplace/binaryPolicy/binary-glb-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-glb-inspection.ts)
- [src/marketplace/binaryPolicy/binary-glb-session-scene.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-glb-session-scene.ts)
- [src/marketplace/binaryPolicy/binary-glb-session-values.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-glb-session-values.ts)
- [src/marketplace/binaryPolicy/binary-image-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-image-inspection.ts)
- [src/marketplace/binaryPolicy/binary-json-budget.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-json-budget.ts)
- [src/marketplace/binaryPolicy/binary-prefix-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-prefix-inspection.ts)
- [src/marketplace/binaryPolicy/binary-stl-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-stl-inspection.ts)
- [src/marketplace/binaryPolicy/binary-svg-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-svg-inspection.ts)
- [src/marketplace/binaryPolicy/binary-texture-budget.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-texture-budget.ts)
- [src/marketplace/binaryPolicy/binary-validation-budget.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-validation-budget.ts)
- [src/marketplace/binaryPolicy/binary-wasm-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-wasm-inspection.ts)
- [src/marketplace/binaryPolicy/binary-wavefront-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/binaryPolicy/binary-wavefront-inspection.ts)

[Application notes](11-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)
- [src/offline-game-marketplace/runtime-format.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/runtime-format.ts)
- [src/offline-game-marketplace/binary-runtime.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-runtime.ts)
- [src/offline-game-marketplace/binary-asset-references.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-asset-references.ts)
- [src/offline-game-marketplace/binary-read-deadline.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-read-deadline.ts)
- [src/offline-game-marketplace/binary-glb-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-glb-inspection.ts)
- [src/offline-game-marketplace/binary-glb-session-scene.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-glb-session-scene.ts)
- [src/offline-game-marketplace/binary-glb-session-values.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-glb-session-values.ts)
- [src/offline-game-marketplace/binary-image-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-image-inspection.ts)
- [src/offline-game-marketplace/binary-json-budget.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-json-budget.ts)
- [src/offline-game-marketplace/binary-stl-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-stl-inspection.ts)
- [src/offline-game-marketplace/binary-svg-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-svg-inspection.ts)
- [src/offline-game-marketplace/binary-texture-budget.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-texture-budget.ts)
- [src/offline-game-marketplace/binary-validation-budget.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-validation-budget.ts)
- [src/offline-game-marketplace/binary-wasm-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-wasm-inspection.ts)
- [src/offline-game-marketplace/binary-wavefront-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/binary-wavefront-inspection.ts)

[Backend notes](11-backend-repo.md)

</details>
