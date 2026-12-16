# 06 · Cloudflare

[Connect publication and ownership routes](../../06-authenticated-api.md) · [Shared progress](../../README.md#progress)

[Offline](06-offline-repo.md) · [Backend](06-backend-repo.md) · [Supabase SQL](06-supabase-update.sql) · [Cloudflare](06-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Keep authenticated requests off the catalog cache. Do not add a public route or an anonymous cache rule for the marketplace. Retain the correct existing client origin.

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
