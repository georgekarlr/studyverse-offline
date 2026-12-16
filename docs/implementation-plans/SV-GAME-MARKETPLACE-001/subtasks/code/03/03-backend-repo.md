# 03 · Backend Worker

[Prepare the private schema and role boundaries](../../03-private-schema.md) · [Shared progress](../../README.md#progress)

[Offline](03-offline-repo.md) · [Backend](03-backend-repo.md) · [Supabase SQL](03-supabase-update.sql) · [Cloudflare](03-cloudflare.md) · [Review-only DDL](03-review-only.sql)

[Full files for step 03](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Use the foundation candidate linked in this task. Its tables are deny-only. Derive the request and maintenance role requirements from these actual calls. The profile lock and grants require an approved role design before any grant migration can be written.

## Database source

The [review candidate](03-review-only.sql) contains the full text from [the pinned Worker SQL](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/sql/review/offline_game_marketplace_foundation.sql). Keep the Worker SQL authoritative. Require a coordinated delta if the live objects differ.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/transactions.ts#L69-L96)

```ts
export async function withGameOwnerTransaction<T>(
  db:Client,ownerId:string,mode:OwnerTransactionMode,work:(xid:string)=>Promise<T>,
):Promise<T>{
  const owner=requireUuid(ownerId).toLowerCase();
  if(mode!=='request'&&mode!=='guard'&&mode!=='maintenance')
    throw new Error('Invalid game transaction mode.');
  const maintenance=mode==='maintenance';
  return withGameTransaction(db,async()=>{
    const context=await checkedGameDatabaseStep(()=>db.query(
      'SELECT pg_current_xact_id()::text AS xid'+(maintenance?' WHERE '+MAINTENANCE_CONTEXT:'')));
    const xid=context.rows[0]?.xid;
    if(context.rowCount!==1||typeof xid!=='string'||!/^\d+$/.test(xid))
      throw new GameDatabaseOutcomeUnknown();
    const profile=await checkedGameDatabaseStep(()=>db.query(
      'SELECT id'+(mode==='request'?',account_status':'')+
      ' FROM public.profiles WHERE id=$1 AND pg_current_xact_id_if_assigned()::text=$2 FOR UPDATE',[owner,xid]));
    if(profile.rowCount!==1||profile.rows[0]?.id!==owner){
      if(mode==='request')throw new HttpError(403,'Account is not active','forbidden');
      throw new Error('Game transaction owner unavailable.');
    }
    if(mode==='request'&&profile.rows[0].account_status!=='active')
      throw new HttpError(403,'Account is not active','forbidden');
    const value=await work(xid);
    const final=await checkedGameDatabaseStep(()=>db.query(
      'SELECT pg_current_xact_id_if_assigned()::text AS xid'+(maintenance?' WHERE '+MAINTENANCE_CONTEXT:'')));
    if(final.rowCount!==1||final.rows[0]?.xid!==xid)throw new GameDatabaseOutcomeUnknown();
    return value;
  });
```

### [src/offline-game-marketplace/maintenance-schedule.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/maintenance-schedule.ts#L20-L49)

```ts
const MAINTENANCE_COLUMNS = {
 offline_game_publications:{
  select:['id','creator_account_id','status','current_object_key'],
  insert:[],update:['status','deleted_at','updated_at'],delete:false,
 },
 offline_game_transfers:{
  select:['id','account_id','creator_account_id','publication_id','operation','status','expires_at','staging_object_key',
   'completed_object_version','provider_upload_id','target_bytes','net_reserved_bytes','staged_reserved_bytes',
   'object_cleanup_confirmed_at','metadata_compacted_at','expiry_retry_not_before'],
  insert:[],update:['status','net_reserved_bytes','staged_reserved_bytes','updated_at','object_cleanup_confirmed_at','expiry_retry_not_before'],delete:false,
 },
 offline_game_cleanup:{
  select:['id','creator_account_id','publication_id','object_key','object_bytes','transfer_id','not_before'],
  insert:['id','creator_account_id','publication_id','object_key','object_version','multipart_upload_id','object_bytes','reason','transfer_id','not_before'],
  update:['not_before'],delete:true,
 },
 offline_game_provider_operations:{
  // Exact held/mutation predicates in provider-operation also require SELECT.
  select:['object_key','token','purpose','state','mutation'],
  insert:['object_key','creator_account_id','token','purpose','state'],
  update:['state','mutation','updated_at'],delete:true,
 },
 offline_game_revisions:{select:[],insert:[],update:[],delete:false},
 offline_game_entitlements:{select:[],insert:[],update:[],delete:false},
 offline_game_transfer_parts:{select:[],insert:[],update:[],delete:false},
 offline_game_abandoned_requests:{select:[],insert:[],update:[],delete:false},
} as const;

/** Fail closed on known privilege drift. Catalog checks are not a proof of
 * effective row-level policy, other-schema/function safety or connection
```
