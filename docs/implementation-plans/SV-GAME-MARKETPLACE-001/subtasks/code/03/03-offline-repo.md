# 03 · Offline application

[Prepare the private schema and role boundaries](../../03-private-schema.md) · [Shared progress](../../README.md#progress)

[Offline](03-offline-repo.md) · [Backend](03-backend-repo.md) · [Supabase SQL](03-supabase-update.sql) · [Cloudflare](03-cloudflare.md) · [Review-only DDL](03-review-only.sql)

[Full files for step 03](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Keep schema installation outside the application. Send requests through the account-bound API. The following migration belongs to local SQLite only. Never paste it into the Supabase editor.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/persistence/migrations.ts#L357-L363)

```ts
  {
    id:'020_marketplace_runtime_format',
    sql:`
      ALTER TABLE marketplace_installations ADD COLUMN runtime_format TEXT NOT NULL DEFAULT 'html-v1'
        CHECK(runtime_format IN ('html-v1','binary-v1') AND byte_length<=CASE runtime_format WHEN 'html-v1' THEN 14680064 ELSE 282066944 END);
    `,
  },
```

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L120-L138)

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
```
