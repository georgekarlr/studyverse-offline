# 03 · Prepare the private schema and role boundaries

[Progress and step guide](README.md) · [Previous · 02](02-contracts.md) · [Next · 04](04-shared-meter.md)

**Parent phase** P02 &nbsp; · &nbsp; **Depends on** [01](01-scope-and-ownership.md), [02](02-contracts.md)

**Targets** Worker + Supabase  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/03/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/03/03-offline-repo.md) · [Backend](code/03/03-backend-repo.md) · [Supabase SQL](code/03/03-supabase-update.sql) · [Cloudflare](code/03/03-cloudflare.md) · [Review-only DDL](code/03/03-review-only.sql)

The first SQL file is read-only. The separate review candidate contains persistent DDL and requires explicit database approval.

## What changes

The eight-table foundation is review SQL. Request access and maintenance access still need separate, approved database paths.

## Steps

1. **Worker** — Read [`sql/review/offline_game_marketplace_foundation.sql`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/sql/review/offline_game_marketplace_foundation.sql) alongside [`src/offline-game-marketplace/transactions.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transactions.ts) and [`maintenance-schedule.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/maintenance-schedule.ts). Classify each statement by request, maintenance or owner-only use. Keep the review file as a candidate.

2. **Supabase** — Under authorized catalog access, inventory existing `studyverse_private` objects, `public.profiles` dependencies, owners, grants, row policies and triggers. Record differences before preparing an additive, timestamped migration under Worker [`sql/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/sql). Do not execute the review folder as a migration.

3. In the migration, preserve the `offline_game_` tables for `publications`, `revisions`, `entitlements`, `transfers`, `transfer_parts`, `cleanup`, `abandoned_requests` and `provider_operations`. Keep the current pointer tied to one immutable revision, owner-scoped request uniqueness, part ordering and immutable owner attribution. Preserve restrictive profile references.

4. Define explicit request privileges and row policies for the authenticated Worker path. Narrow maintenance to its reviewed columns, transitions and profile lock. Resolve direct profile locking versus a narrowly scoped lock procedure with the database owner. Deny browser roles, inherited broad access and public RPC exposure. Keep diagnostics owner-only.

5. **Cloudflare** — Map those role names to the request path and the proposed dedicated maintenance binding in 09. Keep provisioning separate from schema authoring. **Offline** keeps using the authenticated API. No client SQL or direct table reads.

## Finish this step

Link the reviewed migration, role-to-operation mapping and chosen profile lock approach. Record live application separately in 21.

[Update row 03 in the shared tracker](README.md#progress).
