# 10 · Cloudflare

[Seal the exact creator runnable](../../10-prepare-runnable.md) · [Shared progress](../../README.md#progress)

[Offline](10-offline-repo.md) · [Backend](10-backend-repo.md) · [Supabase · no SQL](10-supabase-update.sql) · [Cloudflare](10-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Local preparation and the creator preview use the existing sandbox. No hosted bundle, remote compiler or secret is required.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
