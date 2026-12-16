# 05 · Offline application

[Bound recovery space and account retention](../../05-reserve-retention.md) · [Shared progress](../../README.md#progress)

[Offline](05-offline-repo.md) · [Backend](05-backend-repo.md) · [Supabase SQL](05-supabase-update.sql) · [Cloudflare](05-cloudflare.md)

[Full files for step 05](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Keep the submitted draft until the cancellation request returns a terminal outcome. Preserve the original request fingerprint while a response is uncertain.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/publicationDrafts.ts#L148-L206)

```ts
 async function discard(draft:PublicationDraft):Promise<void>{
  // Do not discard an uncertain/live intent. Resume it first or use the explicit
  // server cancellation workflow (to be connected in publication management).
  if(draft.input&&!draft.outcome)throw new Error('Resume the existing publication before discarding this draft.');
  await access(draft.projectId,'readwrite',(current,put)=>{
   if(!current||current.generation!==draft.generation||current.revision!==draft.revision)conflict();
   put(null);
  });
 }
 /** A missing begin receipt is reconciled without replaying begin or
  * creating a reservation. Only an authoritative fence or a terminal
  * transfer receipt permits clearing the local journal. */
 async function cancel(draft:PublicationDraft,signal?:AbortSignal):Promise<PublicationDraft|null>{
  return exclusive(draft,async current=>{
   if(!current.input||current.outcome)throw new Error('No pending publication transfer.');
   const api=createMarketplaceApi(owner);
   const clear=()=>access(current.projectId,'readwrite',(saved,put)=>{
    if(!saved||saved.generation!==current.generation||saved.revision!==current.revision)conflict();
    put(null);return null;
   });
   if(!current.target){
    const result=await api.abandonRequest(current.requestKey,signal);
    if(result.kind==='abandoned')return clear();
    const r=result.transfer;
    const operation=current.destination.publicationId===null?'publish':'publish_update';
    const expected={revision:current.destination.expectedBaseRevision+1,sha256:current.prepared.sha256,byteLength:current.prepared.byteLength,format:await preparedRuntimeFormat(current.prepared.bytes)};
    if(r.operation!==operation||!sameRuntime(r.runtime,expected)||
       (current.destination.publicationId!==null&&r.publicationId!==current.destination.publicationId))conflict();
    current=await change(current,{target:{accountId:owner,publicationId:r.publicationId,sessionId:r.transferId,operation,runtime:r.runtime}});
   }
   const target=current.target!;
   const verify=async()=>{
    const s=await api.transfer(target.sessionId,signal);
    if(s.transferId!==target.sessionId||s.publicationId!==target.publicationId||s.operation!==target.operation||
       !sameRuntime(s.runtime,target.runtime))conflict();
    return s;
   };
   let status=await verify();
   if(status.status==='complete'||status.status==='cleanup'){
    assertCommittedPublicationReceipt(status,target);
    return change(current,{outcome:status});
   }
   if(status.status!=='failed'&&status.status!=='canceled'){
    // Even expired staging/verifying requests may be canceled by the server.
    // If completion won the race, reconcile its receipt instead of guessing.
    try{await api.cancelTransfer(target.sessionId,signal);}
    catch(error){
     status=await verify();
     if(!['complete','cleanup','failed','canceled'].includes(status.status))throw error;
    }
    status=await verify();
   }
   if(status.status==='complete'||status.status==='cleanup'){
    assertCommittedPublicationReceipt(status,target);
    return change(current,{outcome:status});
   }
   if(status.status!=='failed'&&status.status!=='canceled')throw new Error('Cancellation is not yet confirmed. Retain the saved request.');
   return clear();
  });
```
