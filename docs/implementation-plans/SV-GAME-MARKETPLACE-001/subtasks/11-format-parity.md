# 11 · Align binary asset policy and runtime limits

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 10](10-prepare-runnable.md) · [Next · 12](12-ide-submission.md)

**Parent phase** P05 · P12 &nbsp; · &nbsp; **Depends on** [02](02-contracts.md), [10](10-prepare-runnable.md)

**Targets** Offline + Worker  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/11/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/11/11-offline-repo.md) · [Backend](code/11/11-backend-repo.md) · [Supabase SQL](code/11/11-supabase-update.sql) · [Cloudflare](code/11/11-cloudflare.md)

## What changes

The browser reads local bytes while the Worker validates a pinned remote object. They need one structural contract and separate environment-specific resource limits.

## Implementation reference

1. **Worker** — Map [`src/offline-game-marketplace/binary-runtime.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/binary-runtime.ts), [`runtime-format.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/runtime-format.ts) and [`binary-asset-references.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/binary-asset-references.ts) to the package manifest and final dependency resolution. Keep read deadlines and provider budgets in [`binary-read-deadline.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/binary-read-deadline.ts). Never execute uploaded code on the server.

2. **Offline** — Reconcile [`src/marketplace/runnablePackage.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/runnablePackage.ts), [`binaryPackagePolicy.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/binaryPackagePolicy.ts) and [`runtimeValidation.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/runtimeValidation.ts) with the server on entry paths, text ceilings, supported assets, Session requirements, hashes and package-wide budgets. Keep the browser decoder requirement separate.

3. Pair portable `binary-*.ts` changes with [`src/marketplace/binaryPolicy/`](https://github.com/georgekarlr/studyverse-offline/tree/main/src/marketplace/binaryPolicy). Update the extracted prefix inspector only from the matching Worker source. Update [`policy-lock.json`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/binaryPolicy/policy-lock.json) and [`README.md`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/binaryPolicy/README.md) there together with exact provenance when the mirrored policy changes.

4. Align [`src/marketplace/binaryGuestCapabilities.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/binaryGuestCapabilities.ts) with [`src/engine/runtime/sandboxPolicy.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/engine/runtime/sandboxPolicy.ts) and the Worker declaration rules. Restrict WebAssembly capability to declared needs. Keep format-disabled metadata, cancellation, cleanup and uninstall accessible.

5. **Cloudflare** — Document constraints on streamed reads and memory for the deployed Worker. **Supabase** keeps the format in the immutable fingerprint. Leave both binary switches off while differences remain.

## Current outcome

The twelve mirrored validator blobs and prefix source match the pinned policy. Binary exposure remains a separate decision in 23.

[Return to the shared tracker](README.md#progress).
