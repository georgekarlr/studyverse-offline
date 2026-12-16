# 06 · Offline application

[Connect publication and ownership routes](../../06-authenticated-api.md) · [Shared progress](../../README.md#progress)

[Offline](06-offline-repo.md) · [Backend](06-backend-repo.md) · [Supabase SQL](06-supabase-update.sql) · [Cloudflare](06-cloudflare.md)

[Full files for step 06](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Wire the client through the existing API factory. Reuse live-token resolution, cache suppression and account-switch handling. Preserve the HTTP method and resource path on each call.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L120-L163)

```ts
export function createMarketplaceApi(owner:string){
 id(owner);
 async function request(path:string,method:string,body?:BodyInit,contentType?:string,signal?:AbortSignal):Promise<Response>{
  checkAbort(signal);
  const token=await liveToken(owner);checkAbort(signal);
  const headers=new Headers({Authorization:'Bearer '+token});
  if(contentType)headers.set('Content-Type',contentType);
  const timeout=AbortSignal.timeout(120000);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;
  const res=await fetch(BASE+path,{method,headers,body,cache:'no-store',signal:combined});
  if(!res.ok){
   const v=await res.json().catch(()=>null);
   throw new MarketplaceApiError(res.status,typeof v?.error?.code==='string'?v.error.code:'marketplace_request_failed',
    typeof v?.error?.message==='string'?v.error.message:'StudyVerse marketplace request failed.');
  }
  // Detect an account switch while the request was in flight before exposing the response.
  try{await liveToken(owner);checkAbort(signal);}catch(e){await res.body?.cancel().catch(()=>undefined);throw e;}
  return res;
 }
 async function jsonRequest(path:string,method='GET',value?:unknown,signal?:AbortSignal):Promise<unknown>{
  const res=await request(path,method,value===undefined?undefined:JSON.stringify(value),value===undefined?undefined:'application/json',signal);
  return res.json();
 }
 const transferPath=(session:string)=>'/transfers/'+id(session);
 function paging(cursor:string|null){return '?limit=100'+(cursor?'&cursor='+encodeURIComponent(id(cursor)):'');}
 return {
  owner,
  async publications(cursor:string|null=null,signal?:AbortSignal){return page(await jsonRequest('/publications'+paging(cursor),'GET',undefined,signal),v=>publication(v,owner));},
  async owned(cursor:string|null=null,signal?:AbortSignal){return page(await jsonRequest('/owned'+paging(cursor),'GET',undefined,signal),v=>owned(v,owner));},
  async beginPublication(publicationId:string|null,input:PublicationInput,signal?:AbortSignal){
   return receipt(await jsonRequest(publicationId===null?'/publications':'/publications/'+id(publicationId)+'/update','POST',input,signal));
  },
  async editMetadata(publicationId:string,generation:number,value:PublicationInput['metadata'],signal?:AbortSignal){
   const r=record(await jsonRequest('/publications/'+id(publicationId),'PATCH',{expectedMetadataGeneration:generation,metadata:value},signal));
   return count(r.metadataGeneration,1);
  },
  async deletePublication(publicationId:string,signal?:AbortSignal){
   const r=record(await jsonRequest('/publications/'+id(publicationId),'DELETE',undefined,signal));if(r.deleted!==true)invalid();
  },
  async beginDownload(publicationId:string,expectedRevision:number,installedRevision:number,requestKey:string,signal?:AbortSignal){
   return receipt(await jsonRequest('/owned/'+id(publicationId)+'/install','POST',{expectedRevision,installedRevision,requestKey},signal));
  },
  /** Explicit cancellation reconciliation: absence is authoritative only
   * after the server has durably fenced the original begin request. */
```
