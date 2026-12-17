# 03 · Give the backend access to the existing game tables

**03A is installed. Do not replay it.** The [policy migration](03-request-and-profile.sql) installed the profile guard and 15 request policies. The request login has no access to the eight tables yet. The following two queries read the catalog only.

The owner-only PostgreSQL 17 role administration grant is accepted only for the database administrator when the bootstrap role granted it without inheritance or permission to switch roles. All other memberships still block maintenance.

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
| 8 protected tables, 0 request tables, guard true, meter false and login false | 03A installed. Review B before maintenance and C for request access. |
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

## C. Grant request access once

The backend sets the account identity inside each transaction. Anyone with the raw login could set that identity too. The observed Worker binding and connections cannot establish whether a credential was copied elsewhere. Confirm the login is held only by the trusted backend using the private credential inventory. If custody is uncertain, coordinate a managed credential replacement with the backend owner. Never put credentials into this guide.

1. Confirm the installed 03A migration in private change history and the expected catalog result above. Leave maintenance disabled.
2. Once credential custody and the production change are approved, apply [03-request-grants.sql](03-request-grants.sql) as the database owner in a single transaction. It checks the installed policy fingerprint, role, guard and absence of existing grants. A mismatch requires review. Do not remove a guard or repeat the policy installation.
3. Record the migration privately. Request admission still depends on quota, recovery and maintenance. Continue with the backend integration in 07 after those decisions.

**Done when** the request grants have been recorded and the guard is active.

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
