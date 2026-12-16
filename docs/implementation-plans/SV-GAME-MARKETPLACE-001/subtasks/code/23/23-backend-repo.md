# 23 · Backend Worker

[Sequence database, Worker and client activation](../../23-release-order.md) · [Shared progress](../../README.md#progress)

[Offline](23-offline-repo.md) · [Backend](23-backend-repo.md) · [Supabase SQL](23-supabase-update.sql) · [Cloudflare](23-cloudflare.md)

[Full files for step 23](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Generate complete private files** from the Offline checkout root using the authorized Worker checkout.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 23 ../studyverse-hyperdrive-worker
```

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Introduce a separate request gate while preserving object accounting in both account queries. This patch denies the entire request namespace when closed. Keep the independent maintenance path for outstanding work. Do not enable the switches as part of this patch.

## Proposed source change

This assumes the scheduled dispatcher from 09. The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/offline-game-marketplace/release-policy.ts
+++ b/src/offline-game-marketplace/release-policy.ts
@@ -8,6 +8,12 @@
   return false;
 }
 
+// Request admission can stop while accounting remains active.
+const allowMarketplaceRequests:boolean=false;
+export function offlineGameRequestsEnabled():boolean {
+  return offlineGameAccountingEnabled() && allowMarketplaceRequests;
+}
+
 export const MAX_MARKETPLACE_HTML_BYTES=14*1024*1024;
 export const MAX_MARKETPLACE_BINARY_BYTES=269*1024*1024;
 export function offlineGameBinaryEnabled():boolean{return false;}
--- a/src/index.ts
+++ b/src/index.ts
@@ -11,7 +11,7 @@
 import {handleCourseFileGateway} from './course-file-gateway.ts';
 import {handleStorageRoute} from './account-storage.ts';
 import {isOfflineGameMarketplacePath,handleOfflineGameMarketplace} from './offline-game-marketplace/routes.ts';
-import {offlineGameAccountingEnabled} from './offline-game-marketplace/release-policy.ts';
+import {offlineGameRequestsEnabled} from './offline-game-marketplace/release-policy.ts';
 import { handleAdminSubscriptionPricingRoute } from './subscription-pricing.ts';
 import { getStaffAccess } from './staff-access.ts';
 import { handleAdminReadRoute } from './admin.ts';
@@ -88,7 +88,7 @@
   const identity = await authenticate(request, env, requiresAuth,
     path==='/v1/ops/db-connections'&&method==='GET'?
       capture=>{nativeDiagnostic.capture=capture;}:undefined);
-  if(offlineGamePath&&!offlineGameAccountingEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
+  if(offlineGamePath&&!offlineGameRequestsEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
   retiredSocialRoute(path);
   // One database client per request, closed before return: no leaked IO context.
   const db = new Client({ connectionString: selectDatabase(env, method, path, identity).connectionString, connectionTimeoutMillis: 6000, query_timeout: 9000 });
--- a/src/offline-game-marketplace/routes.ts
+++ b/src/offline-game-marketplace/routes.ts
@@ -3,7 +3,7 @@
 import {json,requireUuid,takeLimit,objectField} from '../http.ts';
 import {accountStorageSnapshot} from '../account-storage.ts';
 import {createBackblazeStorage} from '../object-storage-backblaze.ts';
-import {offlineGameAccountingEnabled} from './release-policy.ts';
+import {offlineGameAccountingEnabled,offlineGameRequestsEnabled} from './release-policy.ts';
 import {createLockedGameQuotaReader} from './accounting.ts';
 import {listOwnGamePublications,listOwnedOfflineGames} from './reads.ts';
 import {beginGamePublication,editGamePublicationMetadata,deleteOwnGamePublication} from './publication-writes.ts';
@@ -43,7 +43,7 @@
 function pageCursor(v:string|null){return v===null?null:requireUuid(v);}
 
 export async function handleOfflineGameMarketplace(request:Request,env:Env,db:Client,identity:Identity,path:string,method:string):Promise<Response>{
- if(!offlineGameAccountingEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
+ if(!offlineGameRequestsEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
  if(!identity)throw new HttpError(401,'Authentication required','unauthorized');
  const url=new URL(request.url),suffix=path.slice(ROOT.length);
  const quota=createLockedGameQuotaReader(accountStorageSnapshot,offlineGameAccountingEnabled);
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/release-policy.ts#L1-L32)

```ts
import {HttpError} from '../types.ts';
import type {GameRuntimeFormat} from './contracts.ts';
/** Shared release switch. Do not enable until DB privileges, quota, inventory,
 * provider recovery, authenticated routes and Offline integration are ready.
 * A deployed intermediate source commit must not expose the unfinished feature.
 */
export function offlineGameAccountingEnabled(): boolean {
  return false;
}

export const MAX_MARKETPLACE_HTML_BYTES=14*1024*1024;
export const MAX_MARKETPLACE_BINARY_BYTES=269*1024*1024;
export function offlineGameBinaryEnabled():boolean{return false;}
/** Format activation is independent of metadata and terminal cleanup. */
export function assertRuntimeFormatEnabled(format:GameRuntimeFormat):void{
 if(format==='binary-v1'&&!offlineGameBinaryEnabled())
  throw new HttpError(409,'Runnable asset packages are not available yet.','offline_game_binary_unavailable');
 if(format!=='html-v1'&&format!=='binary-v1')
  throw new HttpError(422,'Unsupported runnable format.','offline_game_runtime_format');
}
export function assertRuntimeFormatSize(format:GameRuntimeFormat,bytes:number):void{
 if(format!=='html-v1'&&format!=='binary-v1')
  throw new HttpError(422,'Unsupported runnable format.','offline_game_runtime_format');
 const max=format==='html-v1'?MAX_MARKETPLACE_HTML_BYTES:MAX_MARKETPLACE_BINARY_BYTES;
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>max)
  throw new HttpError(413,'This runnable exceeds its supported size limit.','offline_game_runtime_size');
}

/** Independent from market access so retained obligations can eventually drain
 * after rollout reversal. Requires maintenance role, native scheduling and
 * provider reconciliation approval; never enable this intermediate source. */
export function offlineGameMaintenanceEnabled():boolean{return false;}
```

### [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/accounting.ts#L12-L33)

```ts
export function gameChargedRowsSql(exclude:'$2'|'NULL::uuid'):string{
  return `SELECT 'game'::text AS category,p.id::text AS object_id,
    'application/octet-stream'::text AS mime_type,p.current_bytes::bigint AS size_bytes,
    'stored'::text AS state,p.updated_at AS created_at,NULL::text AS material_usage_id,
    'game'::text AS location_kind,p.id::text AS location_id,p.title::text AS location_title
    FROM studyverse_private.offline_game_publications p
    WHERE p.creator_account_id=$1 AND p.current_bytes IS NOT NULL
    UNION ALL
    SELECT 'game'::text,s.id::text,'application/octet-stream'::text,s.net_reserved_bytes::bigint,
    'reserved'::text,s.created_at,NULL::text,'game'::text,p.id::text,p.title::text
    FROM studyverse_private.offline_game_transfers s JOIN studyverse_private.offline_game_publications p
    ON p.id=s.publication_id WHERE s.creator_account_id=$1
    AND s.operation IN ('publish','publish_update') AND s.status IN ('staging','paused','verifying','committing')
    AND s.net_reserved_bytes>0 AND (${exclude}::uuid IS NULL OR s.id<>${exclude}::uuid)
    UNION ALL
    SELECT 'game'::text,c.id::text,'application/octet-stream'::text,c.object_bytes::bigint,
    'stored'::text,c.created_at,NULL::text,'game'::text,p.id::text,p.title::text
    FROM studyverse_private.offline_game_cleanup c JOIN studyverse_private.offline_game_publications p
    ON p.id=c.publication_id WHERE c.creator_account_id=$1 AND c.reason='deleted' AND c.object_bytes>0`;
}

/** Call only for a new request, under the requester profile lock.
```
