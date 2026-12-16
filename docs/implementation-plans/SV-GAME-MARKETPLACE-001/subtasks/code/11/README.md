# 11 · Align binary asset policy and runtime limits

[Task steps](../../11-format-parity.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](11-offline-repo.md) · [Worker instructions](11-backend-repo.md) · [SQL Editor](11-supabase-update.sql) · [Cloudflare](11-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 11 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/runtimeLimits.ts)
- [src/marketplace/runtimeValidation.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/runtimeValidation.ts)
- [src/marketplace/binaryPackagePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPackagePolicy.ts)
- [src/marketplace/runnablePackage.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/runnablePackage.ts)
- [src/marketplace/binaryPolicy/policy-lock.json](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/policy-lock.json)
- [src/marketplace/binaryPolicy/README.md](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/README.md)
- [src/marketplace/binaryGuestCapabilities.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryGuestCapabilities.ts)
- [src/engine/runtime/sandboxPolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/engine/runtime/sandboxPolicy.ts)
- [src/marketplace/binaryPolicy/binary-asset-references.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-asset-references.ts)
- [src/marketplace/binaryPolicy/binary-glb-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-glb-inspection.ts)
- [src/marketplace/binaryPolicy/binary-glb-session-scene.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-glb-session-scene.ts)
- [src/marketplace/binaryPolicy/binary-glb-session-values.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-glb-session-values.ts)
- [src/marketplace/binaryPolicy/binary-image-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-image-inspection.ts)
- [src/marketplace/binaryPolicy/binary-json-budget.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-json-budget.ts)
- [src/marketplace/binaryPolicy/binary-prefix-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-prefix-inspection.ts)
- [src/marketplace/binaryPolicy/binary-stl-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-stl-inspection.ts)
- [src/marketplace/binaryPolicy/binary-svg-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-svg-inspection.ts)
- [src/marketplace/binaryPolicy/binary-texture-budget.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-texture-budget.ts)
- [src/marketplace/binaryPolicy/binary-validation-budget.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-validation-budget.ts)
- [src/marketplace/binaryPolicy/binary-wasm-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-wasm-inspection.ts)
- [src/marketplace/binaryPolicy/binary-wavefront-inspection.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/binaryPolicy/binary-wavefront-inspection.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/release-policy.ts)
- [src/offline-game-marketplace/runtime-format.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/runtime-format.ts)
- [src/offline-game-marketplace/binary-runtime.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-runtime.ts)
- [src/offline-game-marketplace/binary-asset-references.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-asset-references.ts)
- [src/offline-game-marketplace/binary-read-deadline.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-read-deadline.ts)
- [src/offline-game-marketplace/binary-glb-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-glb-inspection.ts)
- [src/offline-game-marketplace/binary-glb-session-scene.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-glb-session-scene.ts)
- [src/offline-game-marketplace/binary-glb-session-values.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-glb-session-values.ts)
- [src/offline-game-marketplace/binary-image-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-image-inspection.ts)
- [src/offline-game-marketplace/binary-json-budget.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-json-budget.ts)
- [src/offline-game-marketplace/binary-stl-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-stl-inspection.ts)
- [src/offline-game-marketplace/binary-svg-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-svg-inspection.ts)
- [src/offline-game-marketplace/binary-texture-budget.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-texture-budget.ts)
- [src/offline-game-marketplace/binary-validation-budget.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-validation-budget.ts)
- [src/offline-game-marketplace/binary-wasm-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-wasm-inspection.ts)
- [src/offline-game-marketplace/binary-wavefront-inspection.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/binary-wavefront-inspection.ts)

## Supabase and Cloudflare

Use the read-only SQL file only when its stated prerequisites are present. [Open the step SQL](11-supabase-update.sql).

[Step configuration](11-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../11-format-parity.md#finish-this-step) before updating progress.
