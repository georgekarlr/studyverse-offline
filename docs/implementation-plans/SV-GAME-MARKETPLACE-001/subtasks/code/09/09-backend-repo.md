# 09 · Backend Worker

[Register isolated Cloudflare maintenance](../../09-maintenance.md) · [Shared progress](../../README.md#progress)

[Offline](09-offline-repo.md) · [Backend](09-backend-repo.md) · [Supabase SQL](09-supabase-update.sql) · [Cloudflare](09-cloudflare.md)

[Full files for step 09](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Generate complete private files** from the Offline checkout root using the authorized Worker checkout.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 09 ../studyverse-hyperdrive-worker
```

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Apply the dispatcher and Env change together after the maintenance contract is agreed. The QR handler remains on its existing schedule. The new adapter checks its own release gate before opening a connection. Keep that switch false during construction.

## Proposed source change

The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/types.ts
+++ b/src/types.ts
@@ -1,8 +1,9 @@
+import type {OfflineGameMaintenanceBindings} from './offline-game-marketplace/maintenance-schedule.ts';
 import type {ObjectStorageBindings} from './object-storage-backblaze.ts';
 
 import type {UnifiedAuthRouteEnv} from './unified-auth-route.ts';
 
-export interface Env extends ObjectStorageBindings, UnifiedAuthRouteEnv {
+export interface Env extends ObjectStorageBindings, UnifiedAuthRouteEnv, OfflineGameMaintenanceBindings {
   /** Optional new-upload admission pause for a coordinated storage migration. */
   STORAGE_WRITE_DRAIN?: 'open' | 'draining';
   CATALOG_HYPERDRIVE?: { connectionString: string };
--- a/src/index.ts
+++ b/src/index.ts
@@ -28,7 +28,9 @@
 import {handleCreatorStudySetList} from './creator-study-set-list.ts';
 import { handlePublicCatalogRoute } from './public-catalog.ts';
 import { handleBillingRoute, requireMembership } from './billing.ts';
-import {runQrExpirySchedule} from './qrph-expiry-sweep.ts';
+import {QR_EXPIRY_CRON,runQrExpirySchedule} from './qrph-expiry-sweep.ts';
+import {OFFLINE_GAME_MAINTENANCE_CRON,runOfflineGameMaintenanceSchedule}
+  from './offline-game-marketplace/maintenance-schedule.ts';
 import { Client } from 'pg';
 import { selectDatabase } from './db-routing.ts';
 import { inspectDatabaseConnections } from './db-connectivity.ts';
@@ -446,7 +448,11 @@
 }
 
 export default {
-  scheduled:runQrExpirySchedule,
+  async scheduled(controller:ScheduledController,env:Env) {
+    if(controller.cron===QR_EXPIRY_CRON) return runQrExpirySchedule(controller,env);
+    if(controller.cron===OFFLINE_GAME_MAINTENANCE_CRON)
+      return runOfflineGameMaintenanceSchedule(controller,env);
+  },
   async fetch(request: Request, env: Env): Promise<Response> {
     // Dedicated broker responses never pass through wildcard bearer CORS.
     const incomingPath=new URL(request.url).pathname;
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/maintenance-schedule.ts#L9-L13)

```ts
export interface OfflineGameMaintenanceBindings extends ObjectStorageBindings {
 MARKETPLACE_MAINTENANCE_HYPERDRIVE?:{connectionString:string};
}
export const OFFLINE_GAME_MAINTENANCE_CRON='*/10 * * * *';
export const OFFLINE_GAME_MAINTENANCE_ROLE='studyverse_game_maintenance';
```

### [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/maintenance-schedule.ts#L431-L445)

```ts
export async function runOfflineGameMaintenanceSchedule(controller:ScheduledController,env:OfflineGameMaintenanceBindings):Promise<void>{
 if(controller.cron!==OFFLINE_GAME_MAINTENANCE_CRON||!offlineGameMaintenanceEnabled())return;
 const connectionString=env.MARKETPLACE_MAINTENANCE_HYPERDRIVE?.connectionString;
 if(!connectionString)throw new Error('Marketplace maintenance connection unavailable.');
 const db=new Client({connectionString,connectionTimeoutMillis:6000,query_timeout:9000});
 try{
  await db.connect();
  await assertOfflineGameMaintenancePermissions(db);
  const result=await runOfflineGameMaintenance(db,env);
  console.info('Offline game maintenance',result);
 }catch{
  // Do not emit object keys, owner identifiers, credentials or provider errors.
  throw new Error('Offline game maintenance did not complete.');
 }finally{await db.end();}
}
```

### [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/recovery.ts#L240-L246)

```ts
export async function runOfflineGameMaintenance(db:Client,env:ObjectStorageBindings):Promise<{enabled:boolean;expired:number;expiryDeferred:number;completed:number;deferred:number}>{
 if(!offlineGameMaintenanceEnabled())return {enabled:false,expired:0,expiryDeferred:0,completed:0,deferred:0};
 const expiry=await expireGameTransferBatch(db,20);
 const storage=createBackblazeStorage(env,{singleAttempt:true});
 const cleanup=await reconcileGameCleanup(db,storage,5,10);
 return {enabled:true,...expiry,...cleanup};
}
```
