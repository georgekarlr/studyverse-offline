# 19 · Cloudflare

[Isolate account changes and network recovery](../../19-workspace-lifecycle.md) · [Shared progress](../../README.md#progress)

[Offline](19-offline-repo.md) · [Backend](19-backend-repo.md) · [Supabase · no SQL](19-supabase-update.sql) · [Cloudflare](19-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Retain the existing authentication policy and split database routing. Do not extend membership expiry or mint an Offline-only credential.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
