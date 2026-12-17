# Cloudflare configuration in implementation order

> **Historical reference.** The [HTML production record](../../PROGRESS.md#html-marketplace-production) supersedes the setup and revision details below. Requests and cleanup use separate, uncached connections. Do not replay the original rollout or grant game table access to the general application login.

[Complete files](COMPLETE.md) · [09 Worker](09/09-backend-repo.md) · [09 binding](09/09-cloudflare.md) · [23 release sequence](../23-release-order.md)

## 01 and 22 · Offline client

Open **Workers & Pages → studyverse-offline → Settings**. Keep the production project attached to the existing Offline repository. These values describe the existing production target. Do not start a build or replace a working deployment to follow this guide.

| Field | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `/` |
| Output directory | `dist` |
| Public API origin under production variables | `VITE_STUDYVERSE_API_URL=https://studyapi.ceintelly.com` |
| Build settings | Pages automatically runs `npm install --include=dev --no-package-lock && npm exec -- vite build` on eligible pushes to main. This builds the offline shell without a separate CI job, typecheck or automated tests. Local development scripts remain available. |

Enter the variable name and value in separate fields. The client adds the API prefix once. Keep all private credentials out of client variables. [Pages configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)

## 03, 06 and 08 · Existing Worker

1. Open **Workers & Pages → studyverse-hyperdrive-worker → Settings**. Repository changes belong on `stage-1`. Keep the existing entry point `src/index.ts` and `DB_CONNECTION_MODE=split`.
2. Under bindings preserve `FRESH_HYPERDRIVE` for noncached authenticated operations and `CATALOG_HYPERDRIVE` for its existing catalog workload. Never reuse a general or payment connection for maintenance.
3. In **Variables and Secrets** retain the existing private B2 configuration. Keep `STORAGE_PROVIDER=backblaze_b2`, `STORAGE_ENDPOINT`, `STORAGE_BUCKET` and `STORAGE_REGION` unchanged. Check the names and types only. The credential names are `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY`, both **Secret**. No extra marketplace secret or credential rotation is required. If a shared value is missing, use the credential owner's approved delivery path. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
4. Keep the provider contract restricted to the approved private objects and exact versions. A configured secret alone does not demonstrate that version-specific reads, aborts, cleanup and inventory are supported.

## 09 · Dedicated maintenance connection

This action depends on the approved isolated login. The [SQL preparation](DATABASE.md) leaves it disabled. Wait for the database owner to supply the approved restricted connection. Do not substitute a privileged login.

1. Open the Cloudflare account that owns the existing Worker, then **Hyperdrive → Create configuration**. Suggested name is `studyverse-game-maintenance`. Select PostgreSQL. Use the same approved primary as the fresh route and a distinct `studyverse_game_maintenance` login. Use the host, port, database, user format and TLS details supplied for that connection by the database owner. For a Supabase pooler, use the approved session endpoint. Do not infer a password or reuse an application credential.
2. Disable query caching for this configuration. Preserve TLS requirements. Keep the credential inside the Hyperdrive connection. Save only under deployment authorization and copy the new configuration ID. This ID is different from a Worker ID, project ref or database URL.
3. From the Offline checkout root, use the following POSIX shell block. Enter **only the new configuration ID** at the prompt. This produces a complete `wrangler.jsonc` alongside the committed dispatcher and environment types in a new local folder. It performs no deployment.

```sh
printf 'Dedicated maintenance Hyperdrive ID > '
IFS= read -r maintenance_id
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 09 ../studyverse-hyperdrive-worker "$maintenance_id"
unset maintenance_id
```

4. The dispatcher and environment type are already integrated. Review the generated `configuration/backend/wrangler.jsonc` against the current Worker checkout before any approved configuration change. Reconcile later configuration changes first. The generator preserves the existing binding array and QR expiry schedule and adds the distinct maintenance entry below.

| Binding or trigger | Exact value | Handler |
| --- | --- | --- |
| Hyperdrive | `MARKETPLACE_MAINTENANCE_HYPERDRIVE` | Dedicated restricted primary |
| QR expiry | `*/5 * * * *` | `runQrExpirySchedule` |
| Marketplace | `*/10 * * * *` | `runOfflineGameMaintenanceSchedule` |

5. Keep `offlineGameMaintenanceEnabled()` false until the approved activation. Do not register a duplicate schedule manually if Wrangler manages it. An omitted ID leaves the configuration unchanged. The source export still runs without a binding ID.

[Hyperdrive setup](https://developers.cloudflare.com/hyperdrive/get-started/) · [Query caching](https://developers.cloudflare.com/hyperdrive/configuration/query-caching/) · [Cron triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## 23 and 24 · Delivery

Use the existing deployment controls. Keep admission independent of accounting so retained objects stay charged during containment. Record the actual version, migration IDs and activation decisions after delivery. The remaining steps need no additional Cloudflare resource, public bucket, API token or secret.
