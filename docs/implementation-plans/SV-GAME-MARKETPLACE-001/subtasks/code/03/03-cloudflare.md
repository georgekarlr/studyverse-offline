# 03 · Cloudflare

[Prepare the private schema and role boundaries](../../03-private-schema.md) · [Shared progress](../../README.md#progress)

[Offline](03-offline-repo.md) · [Backend](03-backend-repo.md) · [Supabase SQL](03-supabase-update.sql) · [Cloudflare](03-cloudflare.md) · [Review-only DDL](03-review-only.sql)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Keep active request SQL on FRESH_HYPERDRIVE. The catalog reader cannot serve authenticated requests. Do not put passwords, role credentials or a Supabase service key in the application.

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
