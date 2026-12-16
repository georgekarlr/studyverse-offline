# 04 · Integrate shared PostgreSQL usage and enforcement

[Task steps](../../04-shared-meter.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](04-offline-repo.md) · [Worker instructions](04-backend-repo.md) · [SQL Editor](04-supabase-update.sql) · [Cloudflare](04-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 04 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/api.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Keep shared live edits pending the decisions in the database guide. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transactions.ts)
- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/quota.ts)
- [sql/review/offline_game_marketplace_accounting_candidate.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/sql/review/offline_game_marketplace_accounting_candidate.sql)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transfer-access.ts)
- [src/account-database-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/account-database-storage.ts)
- [src/classroom-b1-accounting-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/classroom-b1-accounting-status.ts)

## Supabase and Cloudflare

Read the inventory first. The persistent SQL below requires separate approval. [Open the step SQL](04-supabase-update.sql).

[Full accounting diagnostics migration candidate](04-review-only.sql) · [Execution order and stop conditions](../DATABASE.md)

[Owner comparison after the diagnostic functions exist](04-owner-comparison.sql)

[Step configuration](04-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../04-shared-meter.md#finish-this-step) before updating progress.
