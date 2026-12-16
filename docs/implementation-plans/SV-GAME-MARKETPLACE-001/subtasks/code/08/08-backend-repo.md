# 08 · Backend Worker

[Pin Backblaze objects and recover ambiguous writes](../../08-private-storage.md) · [Shared progress](../../README.md#progress)

[Offline](08-offline-repo.md) · [Backend](08-backend-repo.md) · [Supabase SQL](08-supabase-update.sql) · [Cloudflare](08-cloudflare.md)

[Full files for step 08](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep single-attempt provider calls behind the durable guard. Persist the version returned after multipart completion. On a lost response, use the operator procedure before retrying any provider mutation.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/object-storage-backblaze.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/object-storage-backblaze.ts#L12-L20)

```ts
export interface ObjectStorageBindings {
  STORAGE_PROVIDER?: string;
  STORAGE_BUCKET?: string;
  STORAGE_REGION?: string;
  STORAGE_ENDPOINT?: string;
  STORAGE_ACCESS_KEY_ID?: string;
  STORAGE_SECRET_ACCESS_KEY?: string;
}
```

### [src/offline-game-marketplace/storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/storage.ts#L72-L97)

```ts
export async function completeMultipart(storage:ObjectStorage,upload:UploadReference,expectedBytes:number):Promise<VersionedObject>{
  const parts=await listStoredParts(storage,upload);
  const count=Math.ceil(expectedBytes/UPLOAD_PART_BYTES);
  if(!Number.isSafeInteger(expectedBytes)||expectedBytes<1||count>MAX_UPLOAD_PARTS||parts.length!==count
    ||parts.some((p,i)=>p.partNumber!==i+1||p.byteLength!==Math.min(UPLOAD_PART_BYTES,expectedBytes-i*UPLOAD_PART_BYTES)))integrity();
  const r=await storage.client.send(new CompleteMultipartUploadCommand({Bucket:storage.bucket,Key:upload.objectKey,
    UploadId:upload.uploadId,MultipartUpload:{Parts:parts.map(p=>({PartNumber:p.partNumber,ETag:p.etag}))}}));
  // Never substitute a mutable current-key read if the provider lacks version identity.
  if(!isPersistableGameProviderReference(r.VersionId,'version'))throw new Error('Version-pinned storage completion unavailable; reconcile before retrying.');
  return {objectKey:upload.objectKey,objectVersion:r.VersionId};
}

export async function abortMultipart(storage:ObjectStorage,upload:UploadReference):Promise<void>{
  assertKey(upload.objectKey);
  await storage.client.send(new AbortMultipartUploadCommand({Bucket:storage.bucket,Key:upload.objectKey,UploadId:upload.uploadId}));
}

/** The cleanup coordinator must first prove this exact version is unreferenced and no longer needed. */
export async function deleteUnreferencedVersion(storage:ObjectStorage,object:VersionedObject):Promise<void>{
  assertKey(object.objectKey);
  if(!object.objectVersion||object.objectVersion==='null')throw new Error('Exact object version required.');
  await storage.client.send(new DeleteObjectCommand({Bucket:storage.bucket,Key:object.objectKey,VersionId:object.objectVersion}));
}

/** Required format-validation port. Implement using the actual runnable package contract.
 * It must independently verify the immutable version and reject invalid source/asset manifests.
```

### [src/offline-game-marketplace/storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/storage.ts#L102-L141)

```ts
export async function verifyStoredRuntime(storage:ObjectStorage,object:VersionedObject,expected:GameRuntimeFingerprint,
  validateFormat:ValidateStoredRuntime):Promise<VerifiedStagedRuntime>{
  assertKey(object.objectKey);
  if(!object.objectVersion||object.objectVersion==='null')integrity();
  const r=await storage.get(object.objectKey,{VersionId:object.objectVersion});
  if(!r.Body||r.VersionId!==object.objectVersion||r.ContentLength!==expected.byteLength)integrity();
  const reader=r.Body.transformToWebStream().getReader();
  const hash=createHash('sha256');
  let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(!value)integrity();
      size+=value.byteLength;
      if(size>expected.byteLength)integrity();
      hash.update(value);
    }
  }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
  const sha256=hash.digest('hex');
  if(size!==expected.byteLength||sha256!==expected.sha256)integrity();
  const descriptor=await validateFormat(object,expected);
  return {...object,sha256,byteLength:size,descriptor};
}

/** Deliver bounded, revision-pinned bytes, never the object key or a presigned public URL. */
export async function readAuthorizedRange(storage:ObjectStorage,range:AuthorizedDownloadRange):Promise<Response>{
  assertKey(range.objectKey);
  const length=range.end-range.start+1;
  if(!Number.isSafeInteger(length)||length<1||length>8*1024*1024||range.start<0||range.end>=range.runtime.byteLength)integrity();
  const contentRange='bytes '+range.start+'-'+range.end+'/'+range.runtime.byteLength;
  const r=await storage.get(range.objectKey,{VersionId:range.objectVersion,Range:'bytes='+range.start+'-'+range.end});
  if(!r.Body||r.VersionId!==range.objectVersion||r.ContentLength!==length||r.ContentRange!==contentRange)integrity();
  return new Response(r.Body.transformToWebStream(),{status:206,headers:{
    'Content-Type':'application/octet-stream','Content-Length':String(length),'Content-Range':contentRange,
    'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  }});
}

/** Exact-key reconciliation only, bounded listing; never use a mutable latest object as evidence. */
```

### [src/offline-game-marketplace/provider-operation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/provider-operation.ts#L97-L137)

```ts
  async lockHeldForFinalization(transactionId){
   if(!active||pending||!finalizing||consumed||purpose!=='cleanup'||!/^\d+$/.test(transactionId))busy();
   const held=await query(`SELECT token FROM studyverse_private.offline_game_provider_operations
     WHERE object_key=$1 AND token=$2 AND purpose=$3 AND state='held'
       AND pg_current_xact_id_if_assigned()::text=$4 FOR UPDATE`,[key,token,purpose,transactionId]);
   if(held.rowCount!==1||held.rows[0]?.token!==token)throw new GameDatabaseOutcomeUnknown();
  },
  async mutate(name,call){
   if(!active||pending||finalizing||consumed||!ALLOWED_MUTATIONS[purpose].includes(name))busy();
   // Treat an uncertain database transition as uncertain even before provider IO.
   pending=true;
   const begun=await ownerWrite(`UPDATE studyverse_private.offline_game_provider_operations
     SET state='mutating',mutation=$3,updated_at=clock_timestamp()
     WHERE object_key=$1 AND token=$2 AND state='held' AND purpose=$4 AND mutation IS NULL
     RETURNING token`,[key,token,name,purpose]);
   if(begun.rowCount!==1||begun.rows[0]?.token!==token)throw new GameDatabaseOutcomeUnknown();
   const result=await call();
   const settled=await ownerWrite(`UPDATE studyverse_private.offline_game_provider_operations
     SET state='held',mutation=NULL,updated_at=clock_timestamp()
     WHERE object_key=$1 AND token=$2 AND state='mutating' AND purpose=$3 AND mutation=$4
     RETURNING token`,[key,token,purpose,name]);
   if(settled.rowCount!==1||settled.rows[0]?.token!==token)throw new GameDatabaseOutcomeUnknown();
   pending=false;
   return result;
  }
 };
 let result:T;
 try{result=await work(operation);}
 catch(error){
  active=false;
  // An ambiguous SQL result may leave the connection inside a transaction.
  // Retain the durable guard and let the owning caller discard the client.
  if(error instanceof GameDatabaseOutcomeUnknown)throw error;
  if(pending){
   const marked=await ownerWrite(`UPDATE studyverse_private.offline_game_provider_operations
     SET state='uncertain',updated_at=clock_timestamp()
     WHERE object_key=$1 AND token=$2 AND state='mutating' AND purpose=$3 RETURNING token`,[key,token,purpose]);
   if(marked.rowCount!==1||marked.rows[0]?.token!==token)throw new GameDatabaseOutcomeUnknown();
  }else if(!consumed)await release();
  throw error;
 }
```
