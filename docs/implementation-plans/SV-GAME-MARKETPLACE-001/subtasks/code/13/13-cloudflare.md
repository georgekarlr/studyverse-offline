# 13 · Cloudflare

[Complete My Publications in each category](../../13-my-publications.md) · [Shared progress](../../README.md#progress)

[Offline](13-offline-repo.md) · [Backend](13-backend-repo.md) · [Supabase SQL](13-supabase-update.sql) · [Cloudflare](13-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Delete through the authenticated API. Never publish a cloud object directly or manually clear its bucket entry.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
