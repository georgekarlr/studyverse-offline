# 09 · Cloudflare

[Register isolated Cloudflare maintenance](../../09-maintenance.md) · [Shared progress](../../README.md#progress)

[Offline](09-offline-repo.md) · [Backend](09-backend-repo.md) · [Supabase SQL](09-supabase-update.sql) · [Cloudflare](09-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new Worker secret. A separate Hyperdrive connection requires an approved restricted login.

Use the proposed binding and expression only after approval. The Worker source patch and configuration below are a pair. Keep the payment trigger untouched.

## Generate the complete configuration

[Copy the command and enter the real binding ID](../CLOUDFLARE.md#09--dedicated-maintenance-connection). The generator outputs a complete Worker configuration file and keeps the private binding array local. Use this instead of hand-editing the sample below.

## Binding and trigger contract

Use `MARKETPLACE_MAINTENANCE_HYPERDRIVE` with an approved, dedicated, uncached primary connection. The existing `*/5 * * * *` expression remains dedicated to QR expiry. The proposed `*/10 * * * *` expression calls the maintenance adapter only under its separate source switch. [Open the exact Worker files](README.md#worker--stage-1).
