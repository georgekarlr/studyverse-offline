# 15 · Cloudflare

[Protect managed storage and ordinary backups](../../15-managed-storage.md) · [Shared progress](../../README.md#progress)

[Offline](15-offline-repo.md) · [Backend](15-backend-repo.md) · [Supabase · no SQL](15-supabase-update.sql) · [Cloudflare](15-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Local IndexedDB, SQLite and asset references require no Worker binding, KV namespace or storage secret.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
