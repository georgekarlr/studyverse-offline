# 07 · Reconcile object quota and staging

[Task steps](../../07-object-quota.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](07-offline-repo.md) · [Worker instructions](07-backend-repo.md) · [SQL Editor](07-supabase-update.sql) · [Cloudflare](07-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 07 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/publicationDrafts.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Keep shared live edits pending the decisions in the database guide. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/accounting.ts)
- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/quota.ts)
- [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/account-storage-inventory.ts)
- [src/account-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/account-storage.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/coordinator.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/coordinator.ts)
- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transactions.ts)

## Supabase and Cloudflare

Read the inventory first. The persistent SQL below requires separate approval. [Open the step SQL](07-supabase-update.sql).

[07-object-exposure.sql](07-object-exposure.sql) — Install the private object-byte breakdown after 03. It separates current objects, growth and pending deletion. Staging space and PostgreSQL row charges remain separate. This is an owner accounting function. Preserve the existing Worker query until the shared owner approves a coordinated cutover.

[Step configuration](07-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../07-object-quota.md#finish-this-step) before updating progress.
