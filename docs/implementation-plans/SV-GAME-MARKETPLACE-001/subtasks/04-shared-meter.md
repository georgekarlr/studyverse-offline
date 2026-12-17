# 04 · Integrate shared PostgreSQL usage and enforcement

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 03](03-private-schema.md) · [Next · 05](05-reserve-retention.md)

**Parent phase** P02 · P04 &nbsp; · &nbsp; **Depends on** [03](03-private-schema.md)

**Targets** Worker + Supabase  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/04/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/04/04-offline-repo.md) · [Backend](code/04/04-backend-repo.md) · [Supabase SQL](code/04/04-supabase-update.sql) · [Cloudflare](code/04/04-cloudflare.md) · [Review-only DDL](code/04/04-review-only.sql)

The SQL inventory is read-only. The original installation already exists. Do not rerun its DDL.

## What changes

The shared quota trigger expects public tables. Classroom also pins shared definitions. A separate games total would allow concurrent writes to exceed one account limit.

## Implementation reference

1. **Supabase** — Obtain the exact current shared usage, breakdown, owner resolver and quota enforcement definitions with their grants and peer pins. Use `offline_game_shared_meter_review` from Worker [`sql/review/offline_game_marketplace_accounting_candidate.sql`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/sql/review/offline_game_marketplace_accounting_candidate.sql) as a comparison specification. Stop on unknown drift.

2. Prepare a coordinated additive migration in Worker [`sql/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/sql). Feed `offline_game_postgres_table_breakdown` into `offline_game_postgres_breakdown` and add its result once to the existing `games` category and shared total. Keep other products and their pins synchronized.

3. Attribute publication, revision, cleanup and provider-guard rows to the creator. Attribute entitlement, request, part and abandonment rows to the requesting account. Charge stored logical row bytes only. Runtime payloads belong to 07.

4. **Worker** — Align [`src/offline-game-marketplace/transactions.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transactions.ts), [`publication-writes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/publication-writes.ts) and [`transfer-access.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transfer-access.ts) with the agreed policy-before-profile lock order. Enforce private-schema growth under the same owner lock using current capacity and post-write usage. Avoid waiting for a policy lock after acquiring the profile lock.

5. Reconcile [`src/account-database-storage.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/account-database-storage.ts) and [`src/classroom-b1-accounting-status.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/classroom-b1-accounting-status.ts) with the existing shared breakdown shape. Include the bounded reserve from 05 in the admission design. **Offline and Cloudflare** require no new meter or binding.

## Current outcome

The diagnostic functions exist. The shared usage, breakdown and enforcement functions still need the games contribution, peer definition updates and a common policy-before-profile lock order.

[Return to the shared tracker](README.md#progress).
