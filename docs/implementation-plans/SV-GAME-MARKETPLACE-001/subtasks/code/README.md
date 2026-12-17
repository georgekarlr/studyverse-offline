# Finish the marketplace from your local IDE

**[Start in 01 · use your two existing projects](01/README.md)** or go straight to **[03 · read the current database permissions](03/README.md)** if both terminals are open. Stay on the current production connections. No branch changes, source export or repeat installation are needed.

The folder numbers identify parts of the original plan. Follow this order because the reserve and provider decisions in 05 and 08 are inputs to the SQL in 04. Each linked README contains its own steps, where to paste commands, what can be skipped and what comes next.

| Open this README | Where you work | What to do |
| --- | --- | --- |
| [03 · check the existing database access](03/README.md) | Supabase SQL Editor | Read existing access first. Apply only missing permissions after approval. |
| [05 · collect the storage limits](05/README.md) | Private note | Collect four limits and the retention decision before 04. |
| [08 · confirm storage recovery](08/README.md) | Backblaze and private operations notes | Confirm exact-version recovery before relying on the reserve. |
| [04 · apply the shared quota migration](04/README.md) | Supabase SQL Editor | Use the approved reserve and save the meter fingerprint. |
| [07 · prepare the backend code](07/README.md) | Offline terminal → backend files | Apply the backend edits once with the limits and fingerprint. |
| [09 · connect scheduled cleanup](09/README.md) | Database owner, Cloudflare and Offline terminal | Prepare the dedicated connection and the ten-minute job. |
| [22 · desktop delivery](22/README.md) | Desktop release owner | Confirm signing and distribution for each target. Icons are included. |
| [23 · release in order](23/README.md) | Offline terminal and production deployments | Deliver recovery, requests and approved formats. The Offline UI is enabled in source. |
| [24 · record the actual delivery](24/README.md) | Offline plan history | Only after an actual release attempt. |

**No action needed** in 01, 02, 06 or 10–21. Their code is already present. [One progress tracker](../README.md#progress) records the status. The production app is already connected. Marketplace settings and delivery are tracked separately.

### What changes production

- The [local IDE command](local-ide.mjs) runs the [backend edits](apply-worker.mjs) or [release settings editor](release-source.mjs) from your Offline terminal. It asks for a local backend path as needed. It runs no migrations and never commits, pushes or deploys.
- Supabase migrations, login changes, creating a Hyperdrive connection and production deployments affect live services. Read the stop conditions in each folder first. A production push may deploy immediately.
- Keep secrets out of both Git repositories. No new application secret is needed for the existing B2 configuration.

```mermaid
flowchart TD
  DB["Approved database changes"] --> Jobs["Worker accounting and recovery"]
  Storage["Private B2 recovery and isolated Hyperdrive"] --> Jobs
  Jobs --> Requests["Authenticated requests"]
  Requests --> UI["Offline marketplace UI"]
  Desktop["Desktop packaging"] --> UI
  UI --> Record["Release record"]
```

<details>
<summary>Links from the previous guide</summary>

## 1. Prepare desktop icons (22)

[Desktop packaging](22/README.md)

## 2. Resolve the live blockers (03, 05, 07, 08, 09)

[Access](03/README.md) · [Limits](05/README.md) · [Provider](08/README.md)

## 3. Apply the database changes (03, 04, 05, 07, 09)

[Permissions](03/README.md) · [Quota](04/README.md)

## 4. Apply the Worker code (03, 04, 05, 07)

[Local backend changes](07/README.md)

## 5. Handle uncertain storage writes (08)

[Recovery](08/README.md)

## 6. Connect maintenance (09)

[Maintenance login, binding and cron](09/README.md)

## 7. Release in order (23)

[Production release and pause](23/README.md)

## 8. Record delivery (24)

[Record delivery](24/README.md)

</details>

<details>
<summary>Original 01–24 source index · reference only · no action</summary>

[Source export](COMPLETE.md) · [Database inventory](DATABASE.md) · [Cloudflare settings](CLOUDFLARE.md)

| Guide | Offline | Worker | Supabase | Cloudflare |
| --- | --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](01/README.md) | [Code](01/01-offline-repo.md) | [Code](01/01-backend-repo.md) | [SQL reference](01/01-supabase-update.sql) | [Settings](01/01-cloudflare.md) |
| [02 · Align client and Worker contracts](02/README.md) | [Code](02/02-offline-repo.md) | [Code](02/02-backend-repo.md) | [SQL reference](02/02-supabase-update.sql) | [Settings](02/02-cloudflare.md) |
| [03 · Prepare the private schema and role boundaries](03/README.md) | [Code](03/03-offline-repo.md) | [Code](03/03-backend-repo.md) | [SQL reference](03/03-supabase-update.sql) | [Settings](03/03-cloudflare.md) |
| [04 · Integrate shared PostgreSQL usage and enforcement](04/README.md) | [Code](04/04-offline-repo.md) | [Code](04/04-backend-repo.md) | [SQL reference](04/04-supabase-update.sql) | [Settings](04/04-cloudflare.md) |
| [05 · Bound recovery space and account retention](05/README.md) | [Code](05/05-offline-repo.md) | [Code](05/05-backend-repo.md) | [SQL reference](05/05-supabase-update.sql) | [Settings](05/05-cloudflare.md) |
| [06 · Connect publication and ownership routes](06/README.md) | [Code](06/06-offline-repo.md) | [Code](06/06-backend-repo.md) | [SQL reference](06/06-supabase-update.sql) | [Settings](06/06-cloudflare.md) |
| [07 · Reconcile object quota and staging](07/README.md) | [Code](07/07-offline-repo.md) | [Code](07/07-backend-repo.md) | [SQL reference](07/07-supabase-update.sql) | [Settings](07/07-cloudflare.md) |
| [08 · Pin Backblaze objects and recover ambiguous writes](08/README.md) | [Code](08/08-offline-repo.md) | [Code](08/08-backend-repo.md) | [SQL reference](08/08-supabase-update.sql) | [Settings](08/08-cloudflare.md) |
| [09 · Register isolated Cloudflare maintenance](09/README.md) | [Code](09/09-offline-repo.md) | [Code](09/09-backend-repo.md) | [SQL reference](09/09-supabase-update.sql) | [Settings](09/09-cloudflare.md) |
| [10 · Seal the exact creator runnable](10/README.md) | [Code](10/10-offline-repo.md) | [Code](10/10-backend-repo.md) | [SQL reference](10/10-supabase-update.sql) | [Settings](10/10-cloudflare.md) |
| [11 · Align binary asset policy and runtime limits](11/README.md) | [Code](11/11-offline-repo.md) | [Code](11/11-backend-repo.md) | [SQL reference](11/11-supabase-update.sql) | [Settings](11/11-cloudflare.md) |
| [12 · Finish IDE submission and pending drafts](12/README.md) | [Code](12/12-offline-repo.md) | [Code](12/12-backend-repo.md) | [SQL reference](12/12-supabase-update.sql) | [Settings](12/12-cloudflare.md) |
| [13 · Complete My Publications in each category](13/README.md) | [Code](13/13-offline-repo.md) | [Code](13/13-backend-repo.md) | [SQL reference](13/13-supabase-update.sql) | [Settings](13/13-cloudflare.md) |
| [14 · Separate Owned Games from installed copies](14/README.md) | [Code](14/14-offline-repo.md) | [Code](14/14-backend-repo.md) | [SQL reference](14/14-supabase-update.sql) | [Settings](14/14-cloudflare.md) |
| [15 · Protect managed storage and ordinary backups](15/README.md) | [Code](15/15-offline-repo.md) | [Code](15/15-backend-repo.md) | [SQL reference](15/15-supabase-update.sql) | [Settings](15/15-cloudflare.md) |
| [16 · Resume and cancel without losing receipts](16/README.md) | [Code](16/16-offline-repo.md) | [Code](16/16-backend-repo.md) | [SQL reference](16/16-supabase-update.sql) | [Settings](16/16-cloudflare.md) |
| [17 · Commit replacements and retire local generations](17/README.md) | [Code](17/17-offline-repo.md) | [Code](17/17-backend-repo.md) | [SQL reference](17/17-supabase-update.sql) | [Settings](17/17-cloudflare.md) |
| [18 · Connect all four launch and teardown paths](18/README.md) | [Code](18/18-offline-repo.md) | [Code](18/18-backend-repo.md) | [SQL reference](18/18-supabase-update.sql) | [Settings](18/18-cloudflare.md) |
| [19 · Isolate account changes and network recovery](19/README.md) | [Code](19/19-offline-repo.md) | [Code](19/19-backend-repo.md) | [SQL reference](19/19-supabase-update.sql) | [Settings](19/19-cloudflare.md) |
| [20 · Finish keyboard, narrow-screen and progress states](20/README.md) | [Code](20/20-offline-repo.md) | [Code](20/20-backend-repo.md) | [SQL reference](20/20-supabase-update.sql) | [Settings](20/20-cloudflare.md) |
| [21 · Update only changed manual instructions](21/README.md) | [Code](21/21-offline-repo.md) | [Code](21/21-backend-repo.md) | [SQL reference](21/21-supabase-update.sql) | [Settings](21/21-cloudflare.md) |
| [22 · Resolve native packaging and hosting gaps](22/README.md) | [Code](22/22-offline-repo.md) | [Code](22/22-backend-repo.md) | [SQL reference](22/22-supabase-update.sql) | [Settings](22/22-cloudflare.md) |
| [23 · Sequence database, Worker and client activation](23/README.md) | [Code](23/23-offline-repo.md) | [Code](23/23-backend-repo.md) | [SQL reference](23/23-supabase-update.sql) | [Settings](23/23-cloudflare.md) |
| [24 · Record the actual production outcome](24/README.md) | [Code](24/24-offline-repo.md) | [Code](24/24-backend-repo.md) | [SQL reference](24/24-supabase-update.sql) | [Settings](24/24-cloudflare.md) |

</details>
