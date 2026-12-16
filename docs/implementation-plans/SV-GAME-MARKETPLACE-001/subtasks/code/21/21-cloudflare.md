# 21 · Cloudflare

[Update only changed manual instructions](../../21-manual.md) · [Shared progress](../../README.md#progress)

[Offline](21-offline-repo.md) · [Backend](21-backend-repo.md) · [Supabase · no SQL](21-supabase-update.sql) · [Cloudflare](21-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Manual text ships with the application. No separate Worker documentation host or configuration change is required.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
