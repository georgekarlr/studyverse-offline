# Finish the Offline game marketplace

[Single progress tracker](../README.md#progress) · [Offline main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Worker stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Start here. Keep the marketplace closed.** The earlier files captured source that already exists. The live request role still cannot access the game tables, the shared meter omits the private records, and the maintenance connection is missing. A completed source file does not establish a working release.

**No action needed** on 01, 02, 06, 10–21, the eight existing RLS tables, diagnostic functions, private maintenance policies, B2 secrets, Pages settings or QR schedule. Skip the old installers and source exports. The scripts below are new, unapplied changes for review. They have not been run. Do not deploy an intermediate state.

| When | Action | Output |
| --- | --- | --- |
| Now | [Prepare the desktop package](#1-prepare-desktop-icons-22) | Local icon files and Tauri configuration |
| Now | [Identify the access blockers and obtain decisions](#2-resolve-the-live-blockers-03-05-07-08-09) | Approved limits, retention policy and isolation plan |
| Coordinated change window | [Apply only the two SQL changes](#3-apply-the-database-changes-03-04-05-07-09) | Scoped access, accounting, removal guard and function fingerprints |
| After SQL | [Apply the Worker code](#4-apply-the-worker-code-03-04-05-07) | Local edits on the private backend branch |
| Before opening | [Resolve uncertain storage writes](#5-handle-uncertain-storage-writes-08) and [connect maintenance](#6-connect-maintenance-09) | Recovery procedure, dedicated binding and schedule |
| Authorized release only | [Open in order](#7-release-in-order-23) and [record delivery](#8-record-delivery-24) | Deployed versions and remaining limitations |

Use Bash and Node 20+ with both repositories checked out side by side. From the Offline root, keep this terminal open for the later commands.

```bash
export OFFLINE="$PWD"
export WORKER="$(dirname "$OFFLINE")/studyverse-hyperdrive-worker"
export GUIDE="$OFFLINE/docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code"
```

## 1. Prepare desktop icons (22)

On Offline `main`, use the existing application artwork and installed Tauri CLI. This creates icons in a new directory and preserves the window, CSP and `../dist` settings. It stops if a previous icon selection exists. Use the approved square master instead of the manifest PNG if the release owner requires higher resolution.

```bash
(
  set -eu
  cd "$OFFLINE"
  [ ! -e src-tauri/icons ] || { echo 'Existing icons need review. No files changed.'; exit 1; }
  npm run tauri -- icon public/pwa-512x512.png --output src-tauri/icons
  node --input-type=module <<'NODE'
import {readFileSync,writeFileSync,accessSync} from 'node:fs';
const path='src-tauri/tauri.conf.json';
const cfg=JSON.parse(readFileSync(path,'utf8'));
if(cfg.bundle.icon!==undefined)throw Error('Preserve the existing bundle icon selection');
const icons=['32x32.png','128x128.png','128x128@2x.png','icon.icns','icon.ico'].map(n=>'icons/'+n);
for(const icon of icons)accessSync('src-tauri/'+icon);
cfg.bundle.icon=icons;
writeFileSync(path,JSON.stringify(cfg,null,2)+'\n');
NODE
)
```

Keep the generated bundle assets with the config. Record each selected OS, signing owner and delivery channel in step 8. Icon generation alone does not produce a signed installer. [Tauri icon options](https://v2.tauri.app/develop/icons/)

## 2. Resolve the live blockers (03, 05, 07, 08, 09)

On 17 December 2026 the maintenance role was `NOLOGIN`, lacked the profile lock and had effective `TEMPORARY` plus execute access to three routines across the two application schemas. No dedicated binding or ten-minute trigger was configured. The Worker rejects unrelated rights, including rights inherited from `PUBLIC`.

In the private Supabase SQL Editor, select the same primary as the Worker and run this **read-only** query to identify grant sources. Keep results private.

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

1. **Database owner** — Remove unnecessary direct grants on the restricted principal. For shared grants, first identify the roles that depend on them and migrate those grants explicitly under a separate owner-approved change. Revoking a direct grant cannot cancel a `PUBLIC` grant. Do not globally revoke defaults as a shortcut. If the managed database cannot isolate the role, stop here for a revised connection design. Preserve all checks in `assertOfflineGameMaintenanceIsolation`. This query covers two known blockers only.
2. **Storage owner** — Supply a positive recovery ceiling in bytes per account, a simultaneous staging limit in bytes per account, and maximum outstanding uploads and active downloads. Include paused uploads, provider guards and pending cleanup in the estimate. Confirm the existing 24-hour transfer expiry and cleanup grace periods or revise them before release. No production limits are guessed here.
3. **Database and provider owners** — Confirm the maximum encoded reference sizes and every cancellation, expiry, withdrawal and cleanup transition fit the installed journal and recovery bounds. A sampled estimate cannot establish the worst case. If any transition exceeds the bound, keep step 3 blocked until the envelope is corrected. Decide how long to retain receipts, replay fences and cross-account references. The supplied conservative policy retains them and blocks profile deletion while any remain. It does not purge data or intercept a separate soft-delete workflow.
4. **Shared quota and Classroom owners** — Coordinate the shared definition changes and profile triggers with their existing pins. Approve the trusted Worker identity boundary. The transaction variable scopes reads for the authenticated Worker and can be set by a database login. Only trusted server code may hold that login. The maintenance lock exposes profile IDs across accounts, denies all profile updates and requires a separate isolated credential.

## 3. Apply the database changes (03, 04, 05, 07, 09)

During the approved window, open each linked file, use **Copy raw file**, paste the entire transaction into **Supabase → SQL Editor → New query** on the selected primary as its owner and run once in this order. Keep admission disabled. Save the predecessor definitions and grants in private change history before touching shared objects.

1. [03-request-and-profile.sql](03/03-request-and-profile.sql) grants Worker operations by column and actor, covers owned downloads, limits creator entitlement creation and installs the profile statement guard. Leave the existing maintenance principal disabled. A failed precondition means the baseline changed. Stop and reconcile it.
2. [04-meter-and-retention.sql](04/04-meter-and-retention.sql) merges game metadata into the existing games category once, protects recovery headroom from other growing writes, supplies account inventory and defers profile deletion. **Edit exactly one line in your private copy**. Replace `VALUES(true,NULL,false)` with `VALUES(true,APPROVED_BYTES,true)`, replacing `APPROVED_BYTES` with the approved integer. The untouched file deliberately fails. Only set the final value to true after the bound review in step 2.
3. Save the three SHA-256 results privately. Use the `game_locked_meter` result below. Coordinate the other two values with the owners of any definition pins that use the same hash format. Preserve existing historical migrations. A product that pins a different representation needs its own approved successor migration.

If the second transaction fails, the first remains installed. Keep all switches closed, reconcile the error and resume at the failed transaction. Never rerun the original tables, role or diagnostic installers.

## 4. Apply the Worker code (03, 04, 05, 07)

Use a clean private `stage-1` checkout at [c6655f6](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/c6655f69acc3bb9c129f33175188f71571644580). [apply-worker.mjs](apply-worker.mjs) prepares edits locally. It stops on a different revision, a dirty tree or an unrecognized edit location. Do not reset newer work. Port the same edits onto the new revision if the branch advanced.

```bash
(
  set -eu
  cd "$WORKER"
  read -rp 'Approved temporary bytes per account: ' GAME_STAGING_BYTES
  read -rp 'Approved outstanding uploads per account: ' GAME_UPLOAD_LIMIT
  read -rp 'Approved active downloads per account: ' GAME_DOWNLOAD_LIMIT
  read -rp 'Reviewed game_locked_meter SHA-256: ' GAME_METER_SHA256
  export GAME_STAGING_BYTES GAME_UPLOAD_LIMIT GAME_DOWNLOAD_LIMIT GAME_METER_SHA256
  node "$GUIDE/apply-worker.mjs"
  git diff --stat
)
```

The script edits `src/offline-game-marketplace/` in the private checkout. Keep the resulting diff in the backend repository.

| Files | Result |
| --- | --- |
| `transactions.ts`, `routes.ts`, `coordinator.ts` | Bind the authenticated account within each transaction. Lock policy then profile. Sample before and after writes. Finish database reads before B2 calls. |
| `publication-writes.ts`, `transfer-access.ts` | Use the existing-obligation path for withdrawal and cancellation. It cannot increase combined exposure. |
| `quota.ts`, `accounting.ts` | Limit concurrency and staging. The existing account total and inventory readers use the same game rows, including deleted objects pending cleanup. |
| `maintenance-schedule.ts` | Permit only the exact added meter signature, owner, ACL scope and definition digest within the routine isolation check. Unrelated permissions still block the job. |

**Implementation boundary.** This proposal relies on the Worker for metering private writes. Keep direct client writes prohibited. Approval of the shared locks, peer definition changes, provider bounds and account-removal policy is still required. The scripts make no changes to the Offline UI or user manual.

## 5. Handle uncertain storage writes (08)

Keep the existing private B2 key and secrets. Have the provider owner establish support for listing multipart uploads and object versions, reading an exact version, aborting a specific upload and deleting a specific version. Record the responder and evidence source in the [private operations guide](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md). If there is no incident, **no guard mutation is needed**.

For a lost response, pause new requests using step 7. Run this query in the private SQL Editor. It derives the affected accounts from the existing guards, with no account IDs to paste.

```sql
SELECT r.transfer_id,r.purpose,r.guard_state,r.mutation_kind,r.transfer_status,
       r.has_upload_reference,r.has_completed_version,r.has_current_reference,
       r.has_cleanup_journal,r.cleanup_confirmed,r.origin_consistent,r.review_class
FROM (SELECT DISTINCT creator_account_id FROM studyverse_private.offline_game_provider_operations
      WHERE state IN ('mutating','uncertain')) owners
CROSS JOIN LATERAL studyverse_private.offline_game_guard_reconciliation_review(
 owners.creator_account_id,50,NULL::uuid) r
WHERE r.guard_state IN ('mutating','uncertain');
```

Match the transfer to the exact provider version or multipart upload and durable receipt. A timed-out operation can still finish. Keep the guard and charge until the provider confirms the original writer stopped. If evidence conflicts, retain the guard and escalate to the provider owner. A provider-confirmed resolution requires a case-specific transaction against the saved operation token. There is no safe generic force-unlock command.

## 6. Connect maintenance (09)

1. **Only after isolation and the SQL changes are approved**, use an authorized private PostgreSQL owner session. In `psql`, set a new dedicated credential with the interactive prompt. Do not paste a password into SQL Editor, Git or a client variable. The existing role already has its own connection defaults.

```text
\password studyverse_game_maintenance
```

2. Once the credential is stored securely and all effective privileges are approved, enable only that principal on the selected primary.

```sql
DO $activate$
DECLARE m oid;
BEGIN
 SELECT oid INTO STRICT m FROM pg_roles WHERE rolname='studyverse_game_maintenance'
 AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls);
 IF EXISTS(SELECT FROM pg_auth_members WHERE roleid=m OR member=m)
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

3. In **Cloudflare → Hyperdrive → Create configuration**, select PostgreSQL, name it `studyverse-game-maintenance`, use the approved primary or Supabase session endpoint, its actual port, database and TLS requirements, and the dedicated role and password. Disable query caching. Copy the new Hyperdrive configuration ID. Preserve the request binding and [existing secret names](CLOUDFLARE.md). No additional Worker secret is needed.
4. From the same terminal, apply the following once. [release-source.mjs](release-source.mjs) inserts the distinct binding and the ten-minute schedule into `wrangler.jsonc` while keeping the five-minute QR job. Keep this file private. The command does not register anything until deployment.

```bash
(
  set -eu
  cd "$WORKER"
  read -rp 'Dedicated uncached Hyperdrive configuration ID: ' GAME_HYPERDRIVE_ID
  export GAME_HYPERDRIVE_ID
  node "$GUIDE/release-source.mjs" binding
)
```

The deployed binding must be `MARKETPLACE_MAINTENANCE_HYPERDRIVE`. Register `*/10 * * * *` through the Worker configuration only. Do not duplicate it in the dashboard. Keep `*/5 * * * *` for QR expiry. If the dedicated login cannot be isolated, leave it disabled and do not use the request connection as a fallback.

## 7. Release in order (23)

**No activation now.** Each command edits local source only. Use one command per approved release, deploy that revision through the existing authorized channel and record its actual outcome before proceeding. The stage variable prevents accidental invocation. It does not grant authorization or confirm live state.

```mermaid
flowchart TD
  DB["Approved database changes"] --> Jobs["Worker accounting and recovery"]
  Storage["Private B2 recovery and isolated Hyperdrive"] --> Jobs
  Jobs --> Requests["Authenticated requests"]
  Requests --> UI["Offline marketplace UI"]
  Desktop["Desktop packaging"] --> UI
  UI --> Record["Release record"]
```

**First**, deploy the private Worker with accounting and maintenance enabled. Keep admission closed. Confirm the deployed version has the dedicated binding and both schedules and that existing operational records show no isolation or recovery blocker.

```bash
(cd "$WORKER" && GAME_AUTHORIZED_STAGE=worker-recovery node "$GUIDE/release-source.mjs" worker-recovery)
```

**Second**, after recovery is available and the release owner has approved requests, prepare the Worker admission change and deploy it from `stage-1`.

```bash
(cd "$WORKER" && GAME_AUTHORIZED_STAGE=worker-open node "$GUIDE/release-source.mjs" worker-open)
```

**Third**, for an approved binary package release, prepare and deploy the Worker format change first. Only after that delivery, prepare the matching Offline change. Skip both for an explicitly HTML-only rollout. Record a deferred binary release as outstanding.

```bash
(cd "$WORKER" && GAME_AUTHORIZED_STAGE=worker-binary node "$GUIDE/release-source.mjs" worker-binary)
```

```bash
(cd "$OFFLINE" && GAME_AUTHORIZED_STAGE=client-binary node "$GUIDE/release-source.mjs" client-binary)
```

**Last**, expose the existing marketplace UI in Offline `main` and deliver the agreed Pages and desktop releases. Keep the current app design, API origin and Pages output directory. UI access remains subject to authentication, membership and ownership.

```bash
(cd "$OFFLINE" && GAME_AUTHORIZED_STAGE=client-open node "$GUIDE/release-source.mjs" client-open)
```

**Only if delivery must stop**, deploy the Worker pause first, then the client pause. These edits preserve accounting, cleanup, stored records and the existing binary compatibility setting.

```bash
(cd "$WORKER" && node "$GUIDE/release-source.mjs" worker-pause)
(cd "$OFFLINE" && node "$GUIDE/release-source.mjs" client-pause)
```

## 8. Record delivery (24)

**No action until a release attempt.** Append this record to [the plan history](../../PROGRESS.md) for each actual delivery. Use the deployed revision and version shown by the provider. A local commit is insufficient.

```md
### Marketplace delivery — YYYY-MM-DD HH:mm Asia/Manila

- Database migrations and shared approval references —
- Worker source revision and deployment version —
- Dedicated binding present and effective schedules —
- Accounting / maintenance / admission / server binary —
- Pages deployment / UI / client binary —
- Desktop OS / signed build / channel / owner —
- Provider recovery owner and procedure reference —
- Result, deferred targets, remaining blockers and owners —
```

Update the [single tracker](../README.md#progress) only for outcomes actually delivered. Exclude credentials, private connection IDs, provider keys, user IDs and tokens.

<details>
<summary>Original 01–24 source index · reference only · no action</summary>

[Source export](COMPLETE.md) · [Database inventory](DATABASE.md) · [Cloudflare settings](CLOUDFLARE.md)

| Guide | Offline | Worker | Supabase | Cloudflare |
| --- | --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](01/README.md) | [Code](01/01-offline-repo.md) | [Code](01/01-backend-repo.md) | [SQL reference](01/01-supabase-update.sql) | [Settings](01/01-cloudflare.md) |
| [02 · Align client and Worker contracts](02/README.md) | [Code](02/02-offline-repo.md) | [Code](02/02-backend-repo.md) | [SQL reference](02/02-supabase-update.sql) | [Settings](02/02-cloudflare.md) |
| [03 · Prepare the private schema and role boundaries](03/README.md) | [Code](03/03-offline-repo.md) | [Code](03/03-backend-repo.md) | [SQL reference](03/03-supabase-update.sql) | [Settings](03/03-cloudflare.md) |
| [04 · Integrate shared PostgreSQL usage and enforcement](04/README.md) | [Code](04/04-offline-repo.md) | [Code](04/04-backend-repo.md) | [SQL reference](04/04-supabase-update.sql) | [Settings](04/04-cloudflare.md) |
| [05 · Bound recovery space and account retention](05/README.md) | [Code](05/05-offline-repo.md) | [Code](05/05-backend-repo.md) | [SQL reference](05/05-supabase-update.sql) | [Settings](05/05-cloudflare.md) |
| [06 · Connect publication and ownership routes](06/README.md) | [Code](06/06-offline-repo.md) | [Code](06/06-backend-repo.md) | [SQL reference](06/06-supabase-update.sql) | [Settings](06/06-cloudflare.md) |
| [07 · Reconcile object quota and staging](07/README.md) | [Code](07/07-offline-repo.md) | [Code](07/07-backend-repo.md) | [SQL reference](07/07-supabase-update.sql) | [Settings](07/07-cloudflare.md) |
| [08 · Pin Backblaze objects and recover ambiguous writes](08/README.md) | [Code](08/08-offline-repo.md) | [Code](08/08-backend-repo.md) | [SQL reference](08/08-supabase-update.sql) | [Settings](08/08-cloudflare.md) |
| [09 · Register isolated Cloudflare maintenance](09/README.md) | [Code](09/09-offline-repo.md) | [Code](09/09-backend-repo.md) | [SQL reference](09/09-supabase-update.sql) | [Settings](09/09-cloudflare.md) |
| [10 · Seal the exact creator runnable](10/README.md) | [Code](10/10-offline-repo.md) | [Code](10/10-backend-repo.md) | [SQL reference](10/10-supabase-update.sql) | [Settings](10/10-cloudflare.md) |
| [11 · Align binary asset policy and runtime limits](11/README.md) | [Code](11/11-offline-repo.md) | [Code](11/11-backend-repo.md) | [SQL reference](11/11-supabase-update.sql) | [Settings](11/11-cloudflare.md) |
| [12 · Finish IDE submission and pending drafts](12/README.md) | [Code](12/12-offline-repo.md) | [Code](12/12-backend-repo.md) | [SQL reference](12/12-supabase-update.sql) | [Settings](12/12-cloudflare.md) |
| [13 · Complete My Publications in each category](13/README.md) | [Code](13/13-offline-repo.md) | [Code](13/13-backend-repo.md) | [SQL reference](13/13-supabase-update.sql) | [Settings](13/13-cloudflare.md) |
| [14 · Separate Owned Games from installed copies](14/README.md) | [Code](14/14-offline-repo.md) | [Code](14/14-backend-repo.md) | [SQL reference](14/14-supabase-update.sql) | [Settings](14/14-cloudflare.md) |
| [15 · Protect managed storage and ordinary backups](15/README.md) | [Code](15/15-offline-repo.md) | [Code](15/15-backend-repo.md) | [SQL reference](15/15-supabase-update.sql) | [Settings](15/15-cloudflare.md) |
| [16 · Resume and cancel without losing receipts](16/README.md) | [Code](16/16-offline-repo.md) | [Code](16/16-backend-repo.md) | [SQL reference](16/16-supabase-update.sql) | [Settings](16/16-cloudflare.md) |
| [17 · Commit replacements and retire local generations](17/README.md) | [Code](17/17-offline-repo.md) | [Code](17/17-backend-repo.md) | [SQL reference](17/17-supabase-update.sql) | [Settings](17/17-cloudflare.md) |
| [18 · Connect all four launch and teardown paths](18/README.md) | [Code](18/18-offline-repo.md) | [Code](18/18-backend-repo.md) | [SQL reference](18/18-supabase-update.sql) | [Settings](18/18-cloudflare.md) |
| [19 · Isolate account changes and network recovery](19/README.md) | [Code](19/19-offline-repo.md) | [Code](19/19-backend-repo.md) | [SQL reference](19/19-supabase-update.sql) | [Settings](19/19-cloudflare.md) |
| [20 · Finish keyboard, narrow-screen and progress states](20/README.md) | [Code](20/20-offline-repo.md) | [Code](20/20-backend-repo.md) | [SQL reference](20/20-supabase-update.sql) | [Settings](20/20-cloudflare.md) |
| [21 · Update only changed manual instructions](21/README.md) | [Code](21/21-offline-repo.md) | [Code](21/21-backend-repo.md) | [SQL reference](21/21-supabase-update.sql) | [Settings](21/21-cloudflare.md) |
| [22 · Resolve native packaging and hosting gaps](22/README.md) | [Code](22/22-offline-repo.md) | [Code](22/22-backend-repo.md) | [SQL reference](22/22-supabase-update.sql) | [Settings](22/22-cloudflare.md) |
| [23 · Sequence database, Worker and client activation](23/README.md) | [Code](23/23-offline-repo.md) | [Code](23/23-backend-repo.md) | [SQL reference](23/23-supabase-update.sql) | [Settings](23/23-cloudflare.md) |
| [24 · Record the actual production outcome](24/README.md) | [Code](24/24-offline-repo.md) | [Code](24/24-backend-repo.md) | [SQL reference](24/24-supabase-update.sql) | [Settings](24/24-cloudflare.md) |

</details>
