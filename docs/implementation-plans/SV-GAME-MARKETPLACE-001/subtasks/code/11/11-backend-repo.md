# 11 · Backend Worker

[Align binary asset policy and runtime limits](../../11-format-parity.md) · [Shared progress](../../README.md#progress)

[Offline](11-offline-repo.md) · [Backend](11-backend-repo.md) · [Supabase SQL](11-supabase-update.sql) · [Cloudflare](11-cloudflare.md)

[Full files for step 11](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep the supplied runtime validator and size rules synchronized. Provider deadlines stay on the server. Record the source revision in the Offline policy mirror only when updating it.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/release-policy.ts#L10-L27)

```ts

export const MAX_MARKETPLACE_HTML_BYTES=14*1024*1024;
export const MAX_MARKETPLACE_BINARY_BYTES=269*1024*1024;
export function offlineGameBinaryEnabled():boolean{return false;}
/** Format activation is independent of metadata and terminal cleanup. */
export function assertRuntimeFormatEnabled(format:GameRuntimeFormat):void{
 if(format==='binary-v1'&&!offlineGameBinaryEnabled())
  throw new HttpError(409,'Runnable asset packages are not available yet.','offline_game_binary_unavailable');
 if(format!=='html-v1'&&format!=='binary-v1')
  throw new HttpError(422,'Unsupported runnable format.','offline_game_runtime_format');
}
export function assertRuntimeFormatSize(format:GameRuntimeFormat,bytes:number):void{
 if(format!=='html-v1'&&format!=='binary-v1')
  throw new HttpError(422,'Unsupported runnable format.','offline_game_runtime_format');
 const max=format==='html-v1'?MAX_MARKETPLACE_HTML_BYTES:MAX_MARKETPLACE_BINARY_BYTES;
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>max)
  throw new HttpError(413,'This runnable exceeds its supported size limit.','offline_game_runtime_size');
}
```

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
