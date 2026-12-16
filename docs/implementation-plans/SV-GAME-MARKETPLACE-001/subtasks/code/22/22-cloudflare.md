# 22 · Cloudflare

[Resolve native packaging and hosting gaps](../../22-native-readiness.md) · [Shared progress](../../README.md#progress)

[Offline](22-offline-repo.md) · [Backend](22-backend-repo.md) · [Supabase · no SQL](22-supabase-update.sql) · [Cloudflare](22-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Identify the existing Offline delivery target before configuring client values. The client API origin is public build configuration. Never place database or B2 secrets in Vite.

## Existing build input

The client reads this public origin in [api.ts](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/api.ts). The value below is the existing fallback. If the correct origin is already resolved, leave it alone.

```dotenv
VITE_STUDYVERSE_API_URL=https://studyapi.ceintelly.com
```

The client appends the marketplace path itself. Keep the variable free of tokens and paths. Confirm the actual Offline host with its owner before changing any production build environment. This input belongs to the client build, outside the Worker secret list.
