# 02 · Cloudflare

[Align client and Worker contracts](../../02-contracts.md) · [Shared progress](../../README.md#progress)

[Offline](02-offline-repo.md) · [Backend](02-backend-repo.md) · [Supabase SQL](02-supabase-update.sql) · [Cloudflare](02-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Paths and sizes are application contracts. Keep the existing Worker route and client origin. No extra environment variable should duplicate a size limit.

## Existing build input

The client reads this public origin in [api.ts](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/api.ts). The value below is the existing fallback. If the correct origin is already resolved, leave it alone.

```dotenv
VITE_STUDYVERSE_API_URL=https://studyapi.ceintelly.com
```

The client appends the marketplace path itself. Keep the variable free of tokens and paths. Confirm the actual Offline host with its owner before changing any production build environment. This input belongs to the client build, outside the Worker secret list.
