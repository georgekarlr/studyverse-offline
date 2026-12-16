# 14 · Cloudflare

[Separate Owned Games from installed copies](../../14-owned-games.md) · [Shared progress](../../README.md#progress)

[Offline](14-offline-repo.md) · [Backend](14-backend-repo.md) · [Supabase SQL](14-supabase-update.sql) · [Cloudflare](14-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Owned metadata and download authorization stay on the existing authenticated path. Do not cache entitlement responses at the edge.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
