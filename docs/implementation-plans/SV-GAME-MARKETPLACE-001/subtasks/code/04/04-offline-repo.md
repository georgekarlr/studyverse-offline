# 04 · Offline application

[Integrate shared PostgreSQL usage and enforcement](../../04-shared-meter.md) · [Shared progress](../../README.md#progress)

[Offline](04-offline-repo.md) · [Backend](04-backend-repo.md) · [Supabase SQL](04-supabase-update.sql) · [Cloudflare](04-cloudflare.md) · [Review-only DDL](04-review-only.sql)

[Full files for step 04](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Surface the existing typed quota error through the application API. Do not create a second PostgreSQL counter in browser storage.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L47-L50)

```ts
export class MarketplaceApiError extends Error {
 constructor(readonly status:number,readonly code:string,message:string){super(message);this.name='MarketplaceApiError';}
}
function invalid():never{throw new Error('Invalid marketplace response. Refresh and try again.');}
```

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L129-L138)

```ts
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
