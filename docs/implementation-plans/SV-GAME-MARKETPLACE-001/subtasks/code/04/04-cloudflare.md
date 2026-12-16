# 04 · Cloudflare

[Integrate shared PostgreSQL usage and enforcement](../../04-shared-meter.md) · [Shared progress](../../README.md#progress)

[Offline](04-offline-repo.md) · [Backend](04-backend-repo.md) · [Supabase SQL](04-supabase-update.sql) · [Cloudflare](04-cloudflare.md) · [Review-only DDL](04-review-only.sql)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

This is a shared database change. Preserve the current uncached request binding. Keep the existing account capacity source. Do not put account quotas in Worker variables.

## Existing database bindings

| Configuration | Required behavior |
| --- | --- |
| DB_CONNECTION_MODE | Keep the existing split selection |
| FRESH_HYPERDRIVE | Restricted, uncached authenticated request SQL |
| CATALOG_HYPERDRIVE | Existing anonymous catalog operations only |
| HYPERDRIVE | Never use as a privileged fallback for this namespace |

The [selector](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/db-routing.ts) already chooses the connection. The only relevant nonsecret mode entry is shown below. Preserve all other variables and binding IDs.

```jsonc
"DB_CONNECTION_MODE": "split"
```

The database credential belongs to the approved Hyperdrive connection. Do not introduce a second database URL in client configuration.
