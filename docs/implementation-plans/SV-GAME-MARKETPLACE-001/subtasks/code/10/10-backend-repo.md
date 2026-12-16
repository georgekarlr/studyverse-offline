# 10 · Backend Worker

[Seal the exact creator runnable](../../10-prepare-runnable.md) · [Shared progress](../../README.md#progress)

[Offline](10-offline-repo.md) · [Backend](10-backend-repo.md) · [Supabase · no SQL](10-supabase-update.sql) · [Cloudflare](10-cloudflare.md)

[Full files for step 10](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Preserve independent server-side inspection of the uploaded artifact. A creator confirmation belongs to the publication flow and cannot authorize bytes by itself.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/runtime-format.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/runtime-format.ts#L102-L126)

```ts
export function createRunnableValidator(storage:ObjectStorage):ValidateStoredRuntime{
 return async(object:VersionedObject,expected:GameRuntimeFingerprint)=>{
  assertRuntimeFormatEnabled(expected.format);
  assertRuntimeFormatSize(expected.format,expected.byteLength);
  if(expected.format==='binary-v1')return validateStoredBinaryRuntime(storage,object,expected);
  if(expected.format!=='html-v1')invalid();
  const r=await storage.get(object.objectKey,{VersionId:object.objectVersion});
  if(!r.Body||r.VersionId!==object.objectVersion||r.ContentLength!==expected.byteLength)invalid();
  const bytes=new Uint8Array(expected.byteLength);
  const reader=r.Body.transformToWebStream().getReader();
  let offset=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(!value||offset+value.byteLength>bytes.length)invalid();
    bytes.set(value,offset);offset+=value.byteLength;
   }
  }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
  if(offset!==bytes.length||createHash('sha256').update(bytes).digest('hex')!==expected.sha256)invalid();
  let html:string;
  try{html=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return invalid();}
  return parseMarketplaceRunnable(html);
 };
}
```
