# 05 · Cloudflare

[Bound recovery space and account retention](../../05-reserve-retention.md) · [Shared progress](../../README.md#progress)

[Offline](05-offline-repo.md) · [Backend](05-backend-repo.md) · [Supabase SQL](05-supabase-update.sql) · [Cloudflare](05-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

The approved reserve and retention rules belong in database enforcement. Never create a scheduled account purge or a retention secret here.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
