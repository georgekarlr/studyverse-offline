# 02 · Align client and Worker contracts

[Task steps](../../02-contracts.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](02-offline-repo.md) · [Worker instructions](02-backend-repo.md) · [SQL Editor](02-supabase-update.sql) · [Cloudflare](02-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 02 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/domain.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/api.ts)
- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/runtimeLimits.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/contracts.ts)
- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/metadata.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/routes.ts)
- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/release-policy.ts)

## Supabase and Cloudflare

Use the read-only SQL file only when its stated prerequisites are present. [Open the step SQL](02-supabase-update.sql).

[Step configuration](02-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../02-contracts.md#finish-this-step) before updating progress.
