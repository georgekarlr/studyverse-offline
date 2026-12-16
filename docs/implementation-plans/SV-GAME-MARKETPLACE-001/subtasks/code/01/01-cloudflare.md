# 01 · Cloudflare

[Confirm scope and shared ownership](../../01-scope-and-ownership.md) · [Shared progress](../../README.md#progress)

[Offline](01-offline-repo.md) · [Backend](01-backend-repo.md) · [Supabase SQL](01-supabase-update.sql) · [Cloudflare](01-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Read the target Worker name, entry point and binding names from configuration. Match the deployment account with the owner in row 01. Keep the client origin and database project paired.

## Existing configuration

Read these fields in [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc). This excerpt omits other bindings and variables. Keep the full file intact.

```json
{
  "name": "studyverse-hyperdrive-worker",
  "main": "src/index.ts",
  "vars": { "DB_CONNECTION_MODE": "split" },
  "triggers": { "crons": ["*/5 * * * *"] }
}
```

Record the actual account and project owner privately. Keep only environment names and a coordination reference in the tracker. The proposed maintenance binding is described in [09](../09/09-cloudflare.md).
