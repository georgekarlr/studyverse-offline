# 09 · Connect the existing maintenance job

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**First check what is already connected.** Open **Cloudflare → Workers & Pages → studyverse-hyperdrive-worker → Settings → Bindings**. If `MARKETPLACE_MAINTENANCE_HYPERDRIVE` already points to the approved uncached maintenance connection and both schedules are in the backend configuration, skip creation. Do not create a second binding, login or schedule.

## 1. Database owner only · separate maintenance login

Before enabling login, resolve the permissions reported in [03](../03/README.md), complete [04](../04/README.md), confirm [08](../08/README.md) and preserve all isolation checks in [07](../07/README.md). If unrelated permissions remain, **stop here**. The maintenance job rejects those permissions even with a valid password.

The role already exists. If it lacks a credential, open an authorized private **psql** session on the production database. This is a PostgreSQL client command. It does not run in the Supabase web editor or a normal IDE shell. If you only have the SQL Editor, the database owner handles this step.

```text
\password studyverse_game_maintenance
```

Store the password in your approved secret manager. If the login is still disabled and isolation is approved, run the following once in the production **Supabase SQL Editor** as the owner. This is a live permission change. If it stops, resolve the reported permissions instead of bypassing the guard.

```sql
DO $activate$
DECLARE m oid;
BEGIN
 SELECT oid INTO STRICT m FROM pg_roles WHERE rolname='studyverse_game_maintenance'
 AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls);
 IF EXISTS(SELECT FROM pg_auth_members a
     WHERE a.member=m OR (a.roleid=m AND NOT (
       a.member='postgres'::regrole AND a.grantor=10 AND a.admin_option
       AND NOT a.inherit_option AND NOT a.set_option)))
 OR has_database_privilege(m,current_database(),'CREATE,TEMPORARY,CONNECT WITH GRANT OPTION')
 OR NOT has_column_privilege(m,'public.profiles','id','SELECT')
 OR NOT has_column_privilege(m,'public.profiles','id','UPDATE')
 OR has_table_privilege(m,'public.profiles','SELECT,UPDATE,INSERT,DELETE')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.profiles'::regclass
   AND tgname='00_game_deny_profile_write' AND tgenabled='A')
 OR NOT has_function_privilege(m,'studyverse_private.game_locked_meter(uuid)','EXECUTE')
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname NOT IN ('information_schema','pg_catalog')
   AND p.oid<>'studyverse_private.game_locked_meter(uuid)'::regprocedure
   AND has_function_privilege(m,p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Maintenance access is still blocked'; END IF;
 ALTER ROLE studyverse_game_maintenance LOGIN;
END
$activate$;
```

## 2. Create the connection only if missing

In **Cloudflare → Hyperdrive → Create configuration**, fill these fields.

| Field | Value |
| --- | --- |
| Name | `studyverse-game-maintenance` |
| Database | PostgreSQL, using the same approved primary as the existing fresh connection |
| Host, port, database and TLS | The connection details from the database owner. Use the approved session endpoint if using a Supabase pooler. |
| User | Dedicated `studyverse_game_maintenance` login in the endpoint’s required format |
| Password | Dedicated credential from step 1, entered only in the private connection form |
| Query caching | Disabled |

Save the configuration and copy its **Hyperdrive configuration ID**. Keep the existing `FRESH_HYPERDRIVE` and B2 secrets. No new client variable or Worker secret is required.

## 3. Edit the backend configuration locally

From the **Offline terminal**, run this once if both the dedicated binding and ten-minute schedule are absent from the backend’s `wrangler.jsonc`. If only one is present, reconcile the existing configuration before adding anything.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs 09
```

Paste the backend folder path from [07](../07/README.md) and then the new configuration ID. Never enter a password or connection string here.

In the backend Source Control panel, review `wrangler.jsonc`. [The editor](../release-source.mjs) preserves the QR job at `*/5 * * * *` and adds `*/10 * * * *` for marketplace cleanup plus the dedicated binding. Do not separately register the same cron in the dashboard.

**Done when** the isolated connection exists and the local binding and schedule are ready. They become effective when the backend revision is deployed in 23.

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../09-maintenance.md) · [Original SQL reference](09-supabase-update.sql) · [Configuration notes](09-cloudflare.md)

### Offline sources

- [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/transferDriver.ts)

[Application notes](09-offline-repo.md)

### Backend sources

- [src/types.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/types.ts)
- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/maintenance-schedule.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)
- [src/qrph-expiry-sweep.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/qrph-expiry-sweep.ts)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)
- [sql/review/offline_game_marketplace_maintenance_role.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_maintenance_role.sql)
- [sql/review/offline_game_marketplace_maintenance_permissions.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_maintenance_permissions.sql)

[Backend notes](09-backend-repo.md)

</details>
