# 16 · Offline application

[Resume and cancel without losing receipts](../../16-resumable-transfers.md) · [Shared progress](../../README.md#progress)

[Offline](16-offline-repo.md) · [Backend](16-backend-repo.md) · [Supabase SQL](16-supabase-update.sql) · [Cloudflare](16-cloudflare.md)

[Full files for step 16](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Use the persisted request identity during resume. Advance only to acknowledged bytes. Keep committed upload state and download approval separate from local installation.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/transferDriver.ts#L53-L100)

```ts
export async function continuePublication(api:MarketplaceApi,target:TransferTarget,prepared:PreparedRuntime,
 confirmation:LiveTestConfirmation|null,onProgress:TransferProgress,signal?:AbortSignal):Promise<TransferReceipt>{
 assertOwner(api,target);
 if(!['publish','publish_update'].includes(target.operation)||!matchesLiveTest(prepared,confirmation)||
    !sameRuntime(await uploadRuntime(prepared,target.runtime.revision,false),target.runtime))
  throw new Error('Choose the exact runnable used for this submission.');
 const s=await api.transfer(target.sessionId,signal);assertReceipt(s,target);
 if(s.operation!==target.operation)throw new Error('Invalid publication transfer.');
 if(s.status==='complete'||s.status==='cleanup'){
  assertCommittedPublicationReceipt(s,target);onProgress(target.runtime.byteLength,target.runtime.byteLength);return s;
 }
 if(s.status!=='staging'&&s.status!=='verifying')throw new Error('This publication cannot be resumed.');
 if(!isSupportedRuntime(target.runtime))throw new Error('This runtime format is temporarily unavailable. Cancel the pending request or wait for support to return.');
 await assertSubmissionRuntime(prepared,confirmation);abort(signal);
 if(target.runtime.format==='binary-v1'){
  const {openPreparedRunnablePackage}=await import('./runnablePackage');
  const checked=await openPreparedRunnablePackage(prepared.bytes,prepared.sha256,signal);
  if(checked.metadata.category!==prepared.category)throw new Error('The runnable category changed.');
 }
 abort(signal);
 let offset=s.acknowledgedBytes;
 const total=target.runtime.byteLength;
 if(offset!==total&&offset%MARKETPLACE_CHUNK_BYTES!==0)throw new Error('Invalid acknowledged upload position.');
 onProgress(offset,total);
 while(offset<total){
  abort(signal);
  if(s.status==='verifying')throw new Error('The upload is incomplete.');
  const end=Math.min(total,offset+MARKETPLACE_CHUNK_BYTES);
  const result=await api.uploadPart(target.sessionId,Math.floor(offset/MARKETPLACE_CHUNK_BYTES)+1,prepared.bytes.slice(offset,end),signal);
  assertReceipt(result,target);
  if(result.acknowledgedBytes<end||result.acknowledgedBytes>total||(result.acknowledgedBytes!==total&&result.acknowledgedBytes%MARKETPLACE_CHUNK_BYTES!==0))
   throw new Error('Invalid acknowledged upload position.');
  offset=result.acknowledgedBytes;onProgress(offset,total);
 }
 const result=await api.completePublication(target.sessionId,signal);assertReceipt(result,target);
 if(result.status!=='complete'&&result.status!=='cleanup')throw new Error('The publication was not committed.');
 // The mutation response does not always carry operation and byte progress.
 // Persist only the authoritative, fully matched status receipt.
 const committed=await api.transfer(target.sessionId,signal);
 assertCommittedPublicationReceipt(committed,target);
 return committed;
}

/** Account-scoped durable staging port, to be implemented using existing local
 * persistence. append must be atomic with the expected offset and target;
 * getBlob must return exactly the durable acknowledged prefix. Never store
 * marketplace bytes in editable or exportable project records.
 */
```

### [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/transferDriver.ts#L111-L141)

```ts
export async function continueManagedDownload(api:MarketplaceApi,target:TransferTarget,stage:DownloadStage,
 validate:ValidateDownloadedRuntime,onProgress:TransferProgress,signal?:AbortSignal):Promise<{bytes:Blob;acknowledgment:TransferStatusReceipt}>{
 assertOwner(api,target);
 if(!['install','update'].includes(target.operation)||!isSupportedRuntime(target.runtime))throw new Error('Invalid installation transfer.');
 const status=await api.transfer(target.sessionId,signal);assertReceipt(status,target);
 if(status.operation!==target.operation||!['staging','paused','complete'].includes(status.status))throw new Error('This installation cannot be resumed.');
 const total=target.runtime.byteLength;
 let offset=await stage.getOffset(target);
 if(!Number.isSafeInteger(offset)||offset<0||offset>total||(offset!==total&&offset%MARKETPLACE_CHUNK_BYTES!==0))throw new Error('Invalid local transfer position.');
 if(status.status==='complete'&&offset!==total)throw new Error('Start a new transfer to restore the incomplete local application.');
 onProgress(offset,total);
 while(offset<total){
  abort(signal);
  const end=Math.min(total,offset+MARKETPLACE_CHUNK_BYTES);
  const chunk=await api.downloadRange(target.sessionId,target.runtime,offset,end-1,signal);
  abort(signal);
  await stage.append(target,offset,chunk);
  offset=end;onProgress(offset,total);
 }
 const bytes=await stage.getBlob(target);
 if(bytes.size!==total||await sha256Blob(bytes)!==target.runtime.sha256)throw new Error('Runtime integrity verification failed.');
 await validate(bytes,target);abort(signal);
 // A lost acknowledgment response or interrupted local commit may leave a
 // completed remote receipt. Revalidate local bytes above; do not replay the
 // completion mutation when the exact authoritative receipt already exists.
 const acknowledged=status.status==='complete'?status:await api.acknowledgeDownload(target.sessionId,target.runtime,signal);
 assertReceipt(acknowledged,target);
 if(acknowledged.status!=='complete'||acknowledged.operation!==target.operation||acknowledged.acknowledgedBytes!==total)
  throw new Error('The download was not acknowledged.');
 return {bytes,acknowledgment:acknowledged};
}
```
