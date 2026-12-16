# 11 · Cloudflare

[Align binary asset policy and runtime limits](../../11-format-parity.md) · [Shared progress](../../README.md#progress)

[Offline](11-offline-repo.md) · [Backend](11-backend-repo.md) · [Supabase SQL](11-supabase-update.sql) · [Cloudflare](11-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

The format switches are source functions. Keep both disabled until the policy and runtime obligations are resolved. Do not create a BINARY_ENABLED secret.

## Configuration decision

Keep [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) unchanged for this step. Continue with the linked application or backend code. The only proposed new maintenance binding and trigger are in [09](../09/09-cloudflare.md).
