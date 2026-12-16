# 20 · Cloudflare

[Finish keyboard, narrow-screen and progress states](../../20-accessible-layout.md) · [Shared progress](../../README.md#progress)

[Offline](20-offline-repo.md) · [Backend](20-backend-repo.md) · [Supabase · no SQL](20-supabase-update.sql) · [Cloudflare](20-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Responsive styling, accessible names and local progress states require no new deployment setting, script or secret.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
