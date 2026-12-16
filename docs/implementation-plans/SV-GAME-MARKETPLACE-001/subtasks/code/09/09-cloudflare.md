# 09 · Cloudflare

[Register isolated Cloudflare maintenance](../../09-maintenance.md) · [Shared progress](../../README.md#progress)

[Offline](09-offline-repo.md) · [Backend](09-backend-repo.md) · [Supabase SQL](09-supabase-update.sql) · [Cloudflare](09-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new Worker secret. A separate Hyperdrive connection requires an approved restricted login.

Use the proposed binding and expression only after approval. The Worker source patch and configuration below are a pair. Keep the payment trigger untouched.

## Proposed configuration change

1. Coordinate the restricted database login and policies in 03 and 09. The candidate login is **studyverse_game_maintenance**. Use a dedicated uncached connection to the approved primary. Keep database credentials inside its Hyperdrive configuration.

2. Add the following single object to the existing **hyperdrive** array of [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc). Replace the placeholder with the actual approved Hyperdrive configuration ID. Do not replace any existing array entry.

```json
{
  "binding": "MARKETPLACE_MAINTENANCE_HYPERDRIVE",
  "id": "REPLACE_WITH_APPROVED_UNCACHED_HYPERDRIVE_ID"
}
```

3. Pair the [Worker dispatcher patch](09-backend-repo.md) with the approved trigger list. Preserve any additional schedules that have appeared since this baseline.

```diff
-  "triggers": { "crons": ["*/5 * * * *"] },
+  "triggers": { "crons": ["*/5 * * * *", "*/10 * * * *"] },
```

4. Preserve five-minute QR expiry. Route the separate ten-minute expression by the exact cron string. The expressions can coincide in time. Do not dispatch by wall-clock minutes. Keep **offlineGameMaintenanceEnabled** false during construction. Registration and activation belong to the authorized release in 23.

No new raw database secret is required in the Worker. The binding ID is a configuration reference. Resource availability and the production account have not been established by this guide.

[Hyperdrive configuration](https://developers.cloudflare.com/hyperdrive/configuration/connect-to-postgres/) · [Cron triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
