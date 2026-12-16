# 07 · Offline application

[Reconcile object quota and staging](../../07-object-quota.md) · [Shared progress](../../README.md#progress)

[Offline](07-offline-repo.md) · [Backend](07-backend-repo.md) · [Supabase SQL](07-supabase-update.sql) · [Cloudflare](07-cloudflare.md)

[Full files for step 07](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Capacity denial must leave a pending submission recoverable. Use the existing input and receipt journal. Never mark publication complete on a successful begin request.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/publicationDrafts.ts#L123-L147)

```ts
 async function submit(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal):Promise<PublicationDraft>{
  return exclusive(draft,current=>submitCurrent(current,metadata,progress,signal));
 }
 async function submitCurrent(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal):Promise<PublicationDraft>{
  if(draft.outcome)return draft;
  let current=draft;
  if(!current.input){
   await assertSubmissionRuntime(draft.prepared,draft.confirmation);
   await assertPublicationSourceCurrent(repo,current.projectId,current.sourceFingerprint);
   // Freeze the intent before ANY network write. Retries reuse the same key and fields.
   current=await change(current,{input:{expectedBaseRevision:current.destination.expectedBaseRevision,
    expectedMetadataGeneration:current.destination.expectedMetadataGeneration,requestKey:current.requestKey,
    metadata:normalizePublicationDetails(metadata),descriptor:current.descriptor}});
  }
  const api=createMarketplaceApi(owner);
  if(!current.target){
   const r=await startPublication(api,current.destination.publicationId,current.input!,current.prepared,current.confirmation,signal);
   const target:TransferTarget={accountId:owner,publicationId:r.publicationId,sessionId:r.transferId,
    operation:current.destination.publicationId===null?'publish':'publish_update',runtime:r.runtime};
   current=await change(current,{target});
  }
  const receipt=await continuePublication(api,current.target!,current.prepared,current.confirmation,progress,signal);
  if(!sameRuntime(receipt.runtime,current.target!.runtime))conflict();
  return change(current,{outcome:receipt});
 }
```
