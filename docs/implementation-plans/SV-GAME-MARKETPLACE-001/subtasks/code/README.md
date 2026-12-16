# Marketplace code by task

[Step-by-step guide and single progress tracker](../README.md#progress) · [Parent plan](../../IMPLEMENTATION_PLAN.md)

[Full files and copy-paste commands](COMPLETE.md) · [SQL Editor sequence](DATABASE.md) · [Cloudflare setup](CLOUDFLARE.md)

Choose a row, then open the column for the system you are working on. **Source** shows existing code with a link to the complete file. **Proposed diff** shows changes to make in that repository after earlier dependencies. These pages are implementation instructions. They do not update production.

| Task | Offline · `main` | Worker · `stage-1` | Supabase | Cloudflare |
| --- | --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](../01-scope-and-ownership.md) | [Source](01/01-offline-repo.md) | [Source](01/01-backend-repo.md) | [Read only](01/01-supabase-update.sql) | [Configuration](01/01-cloudflare.md) |
| [02 · Align client and Worker contracts](../02-contracts.md) | [Source](02/02-offline-repo.md) | [Source](02/02-backend-repo.md) | [Read only](02/02-supabase-update.sql) | [No change](02/02-cloudflare.md) |
| [03 · Prepare the private schema and role boundaries](../03-private-schema.md) | [Source](03/03-offline-repo.md) | [Source](03/03-backend-repo.md) | [Read only](03/03-supabase-update.sql) · [DDL candidate](03/03-review-only.sql) | [Configuration](03/03-cloudflare.md) |
| [04 · Integrate shared PostgreSQL usage and enforcement](../04-shared-meter.md) | [Source](04/04-offline-repo.md) | [Source](04/04-backend-repo.md) | [Read only](04/04-supabase-update.sql) · [DDL candidate](04/04-review-only.sql) · [Owner query](04/04-owner-comparison.sql) | [Configuration](04/04-cloudflare.md) |
| [05 · Bound recovery space and account retention](../05-reserve-retention.md) | [Source](05/05-offline-repo.md) | [Quota helper](05/05-backend-repo.md) | [Read only](05/05-supabase-update.sql) · [DDL](05/README.md#supabase-and-cloudflare) | [No change](05/05-cloudflare.md) |
| [06 · Connect publication and ownership routes](../06-authenticated-api.md) | [Source](06/06-offline-repo.md) | [Source](06/06-backend-repo.md) | [Read only](06/06-supabase-update.sql) | [Configuration](06/06-cloudflare.md) |
| [07 · Reconcile object quota and staging](../07-object-quota.md) | [Source](07/07-offline-repo.md) | [Source](07/07-backend-repo.md) | [Read only](07/07-supabase-update.sql) · [DDL](07/README.md#supabase-and-cloudflare) | [No change](07/07-cloudflare.md) |
| [08 · Pin Backblaze objects and recover ambiguous writes](../08-private-storage.md) | [Source](08/08-offline-repo.md) | [Source](08/08-backend-repo.md) | [Read only](08/08-supabase-update.sql) | [B2 credentials](08/08-cloudflare.md) |
| [09 · Register isolated Cloudflare maintenance](../09-maintenance.md) | [Source](09/09-offline-repo.md) | [Proposed diff](09/09-backend-repo.md) | [Read only](09/09-supabase-update.sql) · [DDL](09/README.md#supabase-and-cloudflare) | [Binding and cron](09/09-cloudflare.md) |
| [10 · Seal the exact creator runnable](../10-prepare-runnable.md) | [Proposed diff](10/10-offline-repo.md) | [Source](10/10-backend-repo.md) | [No SQL](10/10-supabase-update.sql) | [No change](10/10-cloudflare.md) |
| [11 · Align binary asset policy and runtime limits](../11-format-parity.md) | [Source](11/11-offline-repo.md) | [Source](11/11-backend-repo.md) | [Read only](11/11-supabase-update.sql) | [No change](11/11-cloudflare.md) |
| [12 · Finish IDE submission and pending drafts](../12-ide-submission.md) | [Proposed diff](12/12-offline-repo.md) | [Source](12/12-backend-repo.md) | [No SQL](12/12-supabase-update.sql) | [No change](12/12-cloudflare.md) |
| [13 · Complete My Publications in each category](../13-my-publications.md) | [Proposed diff](13/13-offline-repo.md) | [Source](13/13-backend-repo.md) | [Read only](13/13-supabase-update.sql) | [No change](13/13-cloudflare.md) |
| [14 · Separate Owned Games from installed copies](../14-owned-games.md) | [Source](14/14-offline-repo.md) | [Source](14/14-backend-repo.md) | [Read only](14/14-supabase-update.sql) | [No change](14/14-cloudflare.md) |
| [15 · Protect managed storage and ordinary backups](../15-managed-storage.md) | [Source](15/15-offline-repo.md) | [Source](15/15-backend-repo.md) | [No SQL](15/15-supabase-update.sql) | [No change](15/15-cloudflare.md) |
| [16 · Resume and cancel without losing receipts](../16-resumable-transfers.md) | [Source](16/16-offline-repo.md) | [Source](16/16-backend-repo.md) | [Read only](16/16-supabase-update.sql) | [No change](16/16-cloudflare.md) |
| [17 · Commit replacements and retire local generations](../17-swap-and-uninstall.md) | [Source](17/17-offline-repo.md) | [Source](17/17-backend-repo.md) | [No SQL](17/17-supabase-update.sql) | [No change](17/17-cloudflare.md) |
| [18 · Connect all four launch and teardown paths](../18-category-launch.md) | [Source](18/18-offline-repo.md) | [Source](18/18-backend-repo.md) | [No SQL](18/18-supabase-update.sql) | [No change](18/18-cloudflare.md) |
| [19 · Isolate account changes and network recovery](../19-workspace-lifecycle.md) | [Proposed diff](19/19-offline-repo.md) | [Source](19/19-backend-repo.md) | [No SQL](19/19-supabase-update.sql) | [No change](19/19-cloudflare.md) |
| [20 · Finish keyboard, narrow-screen and progress states](../20-accessible-layout.md) | [Proposed diff](20/20-offline-repo.md) | [Source](20/20-backend-repo.md) | [No SQL](20/20-supabase-update.sql) | [No change](20/20-cloudflare.md) |
| [21 · Update only changed manual instructions](../21-manual.md) | [Proposed diff](21/21-offline-repo.md) | [Source](21/21-backend-repo.md) | [No SQL](21/21-supabase-update.sql) | [No change](21/21-cloudflare.md) |
| [22 · Resolve native packaging and hosting gaps](../22-native-readiness.md) | [Build entry](22/22-offline-repo.md) | [Source](22/22-backend-repo.md) | [No SQL](22/22-supabase-update.sql) | [Configuration](22/22-cloudflare.md) |
| [23 · Sequence database, Worker and client activation](../23-release-order.md) | [Source](23/23-offline-repo.md) | [Proposed diff](23/23-backend-repo.md) | [Read only](23/23-supabase-update.sql) | [Configuration](23/23-cloudflare.md) |
| [24 · Record the actual production outcome](../24-release-record.md) | [Record](24/24-offline-repo.md) | [Record](24/24-backend-repo.md) | [Read only](24/24-supabase-update.sql) | [Configuration](24/24-cloudflare.md) |

## SQL Editor order

1. Confirm the authorized project and database using 01. Read the header of each SQL file. Use read-only files in full so their transaction settings apply. Keep query results private.
2. Run the inventory for 03 before any change. **All DDL candidates persist changes. Follow the [full SQL order](DATABASE.md).** Use only the owner-approved version from the Worker release process. The 03 candidate is for an initial installation with the approved prerequisites. If any objects exist, prepare a reviewed delta instead of replaying it.
3. Review 04 against the current shared definitions. Its DDL creates diagnostic functions after the foundation exists. Only use the owner comparison and 05 after those functions are available. Replace the owner marker in your private editor.
4. Keep authorization, private-schema enforcement, reserve limits and account-removal policy in their coordinated migrations. The candidates do not grant runtime access or complete shared accounting. Never execute the whole directory in bulk.

## Configuration ownership

Current client builds use a public API origin. The Worker manages private credentials. The [09 generator](CLOUDFLARE.md#09--dedicated-maintenance-connection) requires a real, dedicated Hyperdrive ID for configuration output. Preserve the existing QR trigger. Record actual deployment outcomes in the parent history only when available.
