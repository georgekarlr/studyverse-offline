# 05 · Bound recovery space and account retention

[Task steps](../../05-reserve-retention.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](05-offline-repo.md) · [Worker instructions](05-backend-repo.md) · [SQL Editor](05-supabase-update.sql) · [Cloudflare](05-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path. The helper is a prepared transaction wrapper. The locked reader and authorized policy still belong to the shared meter owner.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 05 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/publicationDrafts.ts)

## Worker · stage-1

The generated private files include their imports and unchanged surrounding code. Use the full files under `changes/backend/` in the local output. Do not upload that directory to the public repository.

- `changes/backend/src/offline-game-marketplace/quota.ts`

**Full baseline files for reference**

- [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/request-reconciliation.ts)
- [sql/review/offline_game_marketplace_accounting_candidate.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/sql/review/offline_game_marketplace_accounting_candidate.sql)
- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/accounting.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/recovery.ts)

## Supabase and Cloudflare

Read the inventory first. The persistent SQL below requires separate approval. [Open the step SQL](05-supabase-update.sql).

[05-reserve-policy.sql](05-reserve-policy.sql) — Install the owner-only quota calculation after 04. This function has no table access. It cannot choose a budget or authorize a cleanup operation. The shared write path must supply authenticated, owner-locked measurements and an approved reserve ceiling.

[Step configuration](05-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../05-reserve-retention.md#finish-this-step) before updating progress.
