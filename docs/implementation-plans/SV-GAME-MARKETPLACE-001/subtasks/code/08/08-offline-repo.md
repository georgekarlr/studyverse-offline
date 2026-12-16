# 08 · Offline application

[Pin Backblaze objects and recover ambiguous writes](../../08-private-storage.md) · [Shared progress](../../README.md#progress)

[Offline](08-offline-repo.md) · [Backend](08-backend-repo.md) · [Supabase SQL](08-supabase-update.sql) · [Cloudflare](08-cloudflare.md)

[Full files for step 08](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

The application requests bounded bytes through the Worker. Keep provider endpoints, upload IDs, signed URLs and credentials out of the application.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L171-L198)

```ts
  async transfer(session:string,signal?:AbortSignal){return transferStatus(await jsonRequest(transferPath(session),'GET',undefined,signal));},
  async uploadPart(session:string,part:number,blob:Blob,signal?:AbortSignal){
   if(!Number.isInteger(part)||part<1||part>10000||blob.size<1||blob.size>MARKETPLACE_CHUNK_BYTES)throw new Error('Invalid transfer part.');
   const res=await request(transferPath(session)+'/parts/'+part,'PUT',blob,'application/octet-stream',signal);
   const raw=record(await res.json());return {...receipt(raw),acknowledgedBytes:count(raw.acknowledgedBytes)};
  },
  async completePublication(session:string,signal?:AbortSignal){return receipt(await jsonRequest(transferPath(session)+'/complete','POST',{},signal));},
  async downloadRange(session:string,target:RuntimeFingerprint,start:number,end:number,signal?:AbortSignal):Promise<Blob>{
   if(!isSupportedRuntime(target)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>=target.byteLength||end-start+1>MARKETPLACE_CHUNK_BYTES)throw new Error('Invalid transfer range.');
   const res=await request(transferPath(session)+'/content?start='+start+'&end='+end,'GET',undefined,undefined,signal);
   const expected=end-start+1;
   if(res.status!==206||res.headers.get('Content-Range')!=='bytes '+start+'-'+end+'/'+target.byteLength
    ||res.headers.get('Content-Length')!==String(expected)){await res.body?.cancel().catch(()=>undefined);return invalid();}
   const reader=res.body?.getReader();if(!reader)return invalid();
   const chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
   try{
    while(true){const {done,value}=await reader.read();if(done)break;
     if(!value||size+value.byteLength>expected)invalid();
     size+=value.byteLength;chunks.push(Uint8Array.from(value));}
   }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
   if(size!==expected)invalid();
   await liveToken(owner);checkAbort(signal);
   return new Blob(chunks,{type:'application/octet-stream'});
  },
  async acknowledgeDownload(session:string,target:RuntimeFingerprint,signal?:AbortSignal){
   return transferStatus(await jsonRequest(transferPath(session)+'/complete','POST',{sha256:target.sha256,byteLength:target.byteLength},signal));
  },
  async cancelTransfer(session:string,signal?:AbortSignal){
```
