# 08 · Cloudflare

[Pin Backblaze objects and recover ambiguous writes](../../08-private-storage.md) · [Shared progress](../../README.md#progress)

[Offline](08-offline-repo.md) · [Backend](08-backend-repo.md) · [Supabase SQL](08-supabase-update.sql) · [Cloudflare](08-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** Existing B2 credentials only. Provision only if missing under authorized ownership.

Use the existing private B2 connection. Compare configured names with the interface below. Only the existing credential owners may provision missing values. No marketplace-specific key is required.

## Existing B2 contract

Read [the transport](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/object-storage-backblaze.ts) and preserve the current shared bucket selection.

```ts
export interface ObjectStorageBindings {
  STORAGE_PROVIDER?: string;
  STORAGE_BUCKET?: string;
  STORAGE_REGION?: string;
  STORAGE_ENDPOINT?: string;
  STORAGE_ACCESS_KEY_ID?: string;
  STORAGE_SECRET_ACCESS_KEY?: string;
}
```

| Field | Storage | Change |
| --- | --- | --- |
| STORAGE_PROVIDER | Worker variable | Keep backblaze_b2 |
| STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_REGION | Existing Worker variables | Match the approved private bucket and region. Leave unrelated storage users intact. |
| STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY | Worker secrets | Reuse the existing authorized pair. Never paste credential values in Git, a client variable or a tracker. |

If a required value is absent, have the credential owner provision it through the existing Worker secret-management path. Do not rotate a shared credential just for this task. Keep listing, version-pinned reads and cleanup blocked until the provider contract is approved. See [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).
