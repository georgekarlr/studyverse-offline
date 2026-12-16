# 03 · Prepare the private schema and role boundaries

[Task steps](../../03-private-schema.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](03-offline-repo.md) · [Worker instructions](03-backend-repo.md) · [SQL Editor](03-supabase-update.sql) · [Cloudflare](03-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 03 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/migrations.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/api.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Keep shared live edits pending the decisions in the database guide. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transactions.ts)
- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/maintenance-schedule.ts)
- [sql/review/offline_game_marketplace_foundation.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/sql/review/offline_game_marketplace_foundation.sql)

## Supabase and Cloudflare

Read the inventory first. The persistent SQL below requires separate approval. [Open the step SQL](03-supabase-update.sql).

[Full foundation migration candidate](03-review-only.sql) · [Execution order and stop conditions](../DATABASE.md)

[Step configuration](03-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../03-private-schema.md#finish-this-step) before updating progress.
