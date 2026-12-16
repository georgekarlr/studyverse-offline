# 16 · Backend Worker

[Resume and cancel without losing receipts](../../16-resumable-transfers.md) · [Shared progress](../../README.md#progress)

[Offline](16-offline-repo.md) · [Backend](16-backend-repo.md) · [Supabase SQL](16-supabase-update.sql) · [Cloudflare](16-cloudflare.md)

[Full files for step 16](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Preserve the bounded authenticated part, range and completion handlers. Reconcile an unknown begin through the original request key before clearing local state.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/routes.ts#L81-L108)

```ts
 const session=/^\/transfers\/([^/]+)(?:\/(content|complete|parts\/([1-9][0-9]{0,4})))?$/.exec(suffix);
 if(session){
  const id=requireUuid(session[1]),action=session[2];
  if(!action&&method==='GET')return json(await getGameTransferStatus(db,identity,id));
  if(!action&&method==='DELETE'){await cancelGameTransfer(db,identity,id);return json({canceled:true});}
  if(session[3]&&method==='PUT'){
   if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/octet-stream')throw new HttpError(415,'Use application/octet-stream.');
   const part=await boundedBody(request,UPLOAD_PART_BYTES);
   return json(await uploadGamePart(db,identity,createBackblazeStorage(env,{singleAttempt:true}),id,Number(session[3]),part));
  }
  if(action==='content'&&method==='GET'){
   const parse=(v:string|null)=>{if(v===null||!/^\d{1,16}$/.test(v))throw new HttpError(416,'Invalid range.');return integer(Number(v));};
   const response=await downloadGameRange(db,identity,createBackblazeStorage(env,{singleAttempt:true}),id,parse(url.searchParams.get('start')),parse(url.searchParams.get('end')));
   const headers=new Headers(response.headers);headers.set('Access-Control-Expose-Headers','Content-Range, Content-Length');
   return new Response(response.body,{status:response.status,headers});
  }
  if(action==='complete'&&method==='POST'){
   const current=await getGameTransferStatus(db,identity,id);
   if(current.operation==='install'||current.operation==='update'){
    const b=await body(request);return json(await acknowledgeGameDownload(db,identity,id,str(b.sha256),integer(b.byteLength)));
   }
   if(current.status==='complete'||current.status==='cleanup')return json(current);
   const storage=createBackblazeStorage(env,{singleAttempt:true});
   return json(await completeGameUpload(db,identity,storage,id,quota,createRunnableValidator(storage)));
  }
 }
 throw new HttpError(404,'Game marketplace route not found.','not_found');
}
```

### [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/request-reconciliation.ts#L16-L30)

```ts
export async function reconcileAbandonedRequest(db:Client,identity:Identity|null,input:unknown){
 const key=idempotencyKey(input);
 return withAccountTransaction(db,identity,async owner=>{
  const transfer=(await db.query(`SELECT ${GAME_TRANSFER_RECEIPT_COLUMNS} FROM studyverse_private.offline_game_transfers WHERE account_id=$1 AND idempotency_key=$2`,[owner,key])).rows[0];
  if(transfer)return {kind:'transfer' as const,transfer:statusReceipt(transfer)};
  const prior=await db.query('SELECT 1 FROM studyverse_private.offline_game_abandoned_requests WHERE account_id=$1 AND idempotency_key=$2',[owner,key]);
  if(!prior.rowCount){
   // Conservative source-only abuse bound. Never evict old keys to make room.
   const count=await db.query('SELECT count(*)::int AS total FROM studyverse_private.offline_game_abandoned_requests WHERE account_id=$1',[owner]);
   if(Number(count.rows[0]?.total)>=4096)throw new HttpError(409,'Request recovery limit reached. Contact support.','offline_game_recovery_limit');
   await db.query('INSERT INTO studyverse_private.offline_game_abandoned_requests(account_id,idempotency_key) VALUES($1,$2)',[owner,key]);
  }
  return {kind:'abandoned' as const};
 });
}
```
