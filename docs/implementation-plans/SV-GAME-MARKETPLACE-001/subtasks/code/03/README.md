# 03 · Give the backend access to the existing game tables

**Start here. The first two queries only read the production database.** Your production app can be online while its marketplace is disabled. The eight game tables, row security and private maintenance policies already exist. Skip the old setup SQL.

**Where** — Open the production Supabase project used by the backend, then **SQL Editor → New query**. Keep the result private. No IDE file edits or Cloudflare changes in this step.

## A. Find out which changes are already present

Paste this block and click **Run**.

```sql
SELECT
  (SELECT count(*) FROM pg_class c
   WHERE c.relnamespace='studyverse_private'::regnamespace AND c.relkind='r'
     AND c.relname LIKE 'offline_game_%' AND c.relrowsecurity) AS protected_tables,
  (SELECT count(*) FROM pg_class c
   WHERE c.relnamespace='studyverse_private'::regnamespace AND c.relkind='r'
     AND c.relname LIKE 'offline_game_%'
     AND has_any_column_privilege('studyverse_runtime',c.oid,'SELECT,INSERT,UPDATE')) AS request_tables,
  EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.profiles'::regclass
         AND tgname='00_game_deny_profile_write' AND tgenabled='A') AS profile_guard,
  to_regprocedure('studyverse_private.game_locked_meter(uuid)') IS NOT NULL AS shared_meter,
  (SELECT rolcanlogin FROM pg_roles WHERE rolname='studyverse_game_maintenance') AS maintenance_login;
```

| Result | What you do |
| --- | --- |
| 8 protected tables, 0 request tables, guard false, meter false and login false | Matches the earlier inventory. Continue to B. |
| 8 request tables and guard true | Check the recorded migration. If this exact 03 change was applied, skip C. The meter belongs to 04. |
| Partial grants, missing roles, unexpected table count or a login already enabled without a recorded setup | Stop before making changes. Compare the live permissions with [the proposed change](03-request-and-profile.sql) and the production change record. Never replay the installer to fix a mismatch. |

## B. Identify the maintenance blocker

Run this in a separate SQL Editor tab.

```sql
WITH role_id AS (SELECT 'studyverse_game_maintenance'::regrole::oid AS id),
grants AS (
 SELECT 'database' AS kind,d.datname AS object_name,a.grantee,a.privilege_type
 FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
 WHERE d.datname=current_database() AND a.privilege_type IN ('TEMPORARY','CREATE')
 UNION ALL
 SELECT 'routine',p.oid::regprocedure::text,a.grantee,a.privilege_type
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 WHERE n.nspname NOT IN ('information_schema','pg_catalog')
 AND p.oid IS DISTINCT FROM to_regprocedure('studyverse_private.game_locked_meter(uuid)')
)
SELECT kind,object_name,privilege_type,
 CASE WHEN grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(grantee) END AS granted_to
FROM grants CROSS JOIN role_id
WHERE CASE WHEN grantee=0 THEN true ELSE pg_has_role(id,grantee,'USAGE') END
ORDER BY 1,2;
```

The earlier inventory found temporary database access and unrelated routines. Any returned row needs review before the maintenance login in 09. If `granted_to` is `PUBLIC`, that permission is shared with other apps. Removing it from one user will not isolate this role. Have the database owner preserve the other apps’ access before changing shared permissions. Do not revoke permissions globally or turn on the login here. An empty result covers only the privileges listed in this query.

## C. Apply the missing access change once

**Live database change.** Only proceed when the database owner accepts the request permissions and shared profile lock, the trusted backend is the only holder of the request login, and the production change window is open. Otherwise keep the result of A and B and gather the inputs in 05 and 08. Leave 03 open.

1. In **Offline** open [03-request-and-profile.sql](03-request-and-profile.sql) beside this README. Ignore `03-supabase-update.sql` for this change.
2. Select the entire file from `BEGIN` through `COMMIT` and paste into a fresh **Supabase SQL Editor** tab as the approved database owner. Run once. This grants scoped access to the existing backend role and limits maintenance to locking profile IDs. It does not enable login.
3. If Supabase reports an error, stop and preserve the message privately. Do not bypass the preconditions. Record the successful change in the private database change history.

**Done when** the access migration is recorded and profile updates by the maintenance role are denied. Leave the marketplace switches as they are. The backend code for this access is applied once in 07.

**Next** — [05 · collect the storage limits](../05/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../03-private-schema.md) · [Original SQL reference](03-supabase-update.sql) · [Configuration notes](03-cloudflare.md)

### Offline sources

- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/migrations.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](03-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transactions.ts)
- [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/maintenance-schedule.ts)
- [sql/review/offline_game_marketplace_foundation.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_foundation.sql)

[Backend notes](03-backend-repo.md)

</details>
