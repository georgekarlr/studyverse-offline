# 06 · Connect publication and ownership routes

[Task steps](../../06-authenticated-api.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](06-offline-repo.md) · [Worker instructions](06-backend-repo.md) · [SQL Editor](06-supabase-update.sql) · [Cloudflare](06-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 06 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/api.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/index.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/routes.ts)
- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/db-routing.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transfer-access.ts)

## Supabase and Cloudflare

Use the read-only SQL file only when its stated prerequisites are present. [Open the step SQL](06-supabase-update.sql).

[Step configuration](06-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../06-authenticated-api.md#finish-this-step) before updating progress.
