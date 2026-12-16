# 07 · Cloudflare

[Reconcile object quota and staging](../../07-object-quota.md) · [Shared progress](../../README.md#progress)

[Offline](07-offline-repo.md) · [Backend](07-backend-repo.md) · [Supabase SQL](07-supabase-update.sql) · [Cloudflare](07-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Reuse the private provider configuration in 08. Keep database bytes separate from object bytes. No change to provider credentials or reserved capacity settings.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
