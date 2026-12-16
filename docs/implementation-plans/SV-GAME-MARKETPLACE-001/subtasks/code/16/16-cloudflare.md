# 16 · Cloudflare

[Resume and cancel without losing receipts](../../16-resumable-transfers.md) · [Shared progress](../../README.md#progress)

[Offline](16-offline-repo.md) · [Backend](16-backend-repo.md) · [Supabase SQL](16-supabase-update.sql) · [Cloudflare](16-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

The Worker owns ranges and multipart access. Keep provider reads private and the existing byte bounds in code. No additional upload proxy or public bucket.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
