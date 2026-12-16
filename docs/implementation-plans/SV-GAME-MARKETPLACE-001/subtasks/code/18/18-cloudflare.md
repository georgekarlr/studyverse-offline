# 18 · Cloudflare

[Connect all four launch and teardown paths](../../18-category-launch.md) · [Shared progress](../../README.md#progress)

[Offline](18-offline-repo.md) · [Backend](18-backend-repo.md) · [Supabase · no SQL](18-supabase-update.sql) · [Cloudflare](18-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

The local sandbox runs the game. Keep the existing content security policy. No remotely hosted game execution, token or streaming endpoint is required.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
