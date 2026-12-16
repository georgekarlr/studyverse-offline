# 11 · Offline application

[Align binary asset policy and runtime limits](../../11-format-parity.md) · [Shared progress](../../README.md#progress)

[Offline](11-offline-repo.md) · [Backend](11-backend-repo.md) · [Supabase SQL](11-supabase-update.sql) · [Cloudflare](11-cloudflare.md)

[Full files for step 11](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Use the same declared format and bounded metadata for local inspection and installation. Keep browser decoding in the client. Mirror portable policy changes only after reviewing the corresponding Worker revision.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/runtimeLimits.ts#L1-L18)

```ts
import {marketplaceBinaryPackageEnabled} from './releasePolicy';
import {isRuntimeFingerprint,type RuntimeFingerprint,type RuntimeFormat} from './domain';
export const MARKETPLACE_MAX_HTML_BYTES=14*1024*1024;
export const RUNNABLE_PACKAGE_MAX_BYTES=269*1024*1024;
export function marketplaceRuntimeByteLimit():number{return marketplaceBinaryPackageEnabled()?RUNNABLE_PACKAGE_MAX_BYTES:MARKETPLACE_MAX_HTML_BYTES;}
/** Metadata and terminal cleanup remain readable after a format rollback. */
export function isRuntimeWithinFormatLimit(runtime:RuntimeFingerprint):boolean{
 if(!isRuntimeFingerprint(runtime))return false;
 return runtime.byteLength<=(runtime.format==='binary-v1'?RUNNABLE_PACKAGE_MAX_BYTES:MARKETPLACE_MAX_HTML_BYTES);
}
export function isSupportedRuntime(runtime:RuntimeFingerprint):boolean{
 return isRuntimeWithinFormatLimit(runtime)&&(runtime.format!=='binary-v1'||marketplaceBinaryPackageEnabled());
}
/** Used only on locally prepared bytes to declare the format. Installation
 * and server validation use the declared immutable fingerprint instead. */
export async function preparedRuntimeFormat(bytes:Blob):Promise<RuntimeFormat>{
 return new TextDecoder().decode(await bytes.slice(0,8).arrayBuffer())==='SVRUN001'?'binary-v1':'html-v1';
}
```

### [src/marketplace/runtimeValidation.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/runtimeValidation.ts#L64-L87)

```ts
export async function inspectPreparedArtifact(bytes:Blob,expected:RunnableDescriptor,revision:string,signal?:AbortSignal,reusePrepared=true):Promise<InspectedPreparedArtifact>{
 const prefix=new TextDecoder().decode(await bytes.slice(0,8).arrayBuffer());
 if(prefix!==RUNNABLE_PACKAGE_MAGIC)return {kind:'html',...await inspectManagedRunnable(bytes,expected)};
 const p=await (reusePrepared?openPreparedRunnablePackage:openRunnablePackage)(bytes,revision,signal),m=p.metadata;
 if(m.category!==expected.category||m.framework!==expected.framework||
  [...m.supportedTypes].sort().join(',')!==[...expected.supportedTypes].sort().join(','))
  throw new Error('Runnable package does not match its marketplace metadata.');
 const manifest:RunnableManifestMetadata={name:m.name,bundle_name:m.bundleName,description:m.description,framework:m.framework,
  supported_types:m.supportedTypes,state_version:m.stateVersion,...(m.sessionRequirements?{session_requirements:m.sessionRequirements}:{})};
 return {kind:'package',package:p,manifest,descriptor:{category:m.category,framework:m.framework,supportedTypes:m.supportedTypes}};
}

/** Both the wire ceiling and the actual byte format are gated. Small binary
 * packages cannot masquerade as HTML to bypass the release boundary.
 * Verify the entire immutable Blob on every inspection, including playback:
 * package-internal hashes alone cannot authenticate the outer header. */
export async function inspectInstallableRuntime(bytes:Blob,expected:RunnableDescriptor,runtime:RuntimeFingerprint,signal?:AbortSignal):Promise<InspectedPreparedArtifact>{
 if(!isSupportedRuntime(runtime)||bytes.size!==runtime.byteLength||await preparedRuntimeFormat(bytes)!==(runtime.format??'html-v1'))
  throw new Error('The runtime format or size does not match the authorized fingerprint.');
 if(await sha256Blob(bytes,signal)!==runtime.sha256)
  throw new Error('The runtime integrity does not match the authorized fingerprint.');
 if((runtime.format??'html-v1')==='html-v1')return {kind:'html',...await inspectManagedRunnable(bytes,expected)};
 return inspectPreparedArtifact(bytes,expected,runtime.sha256,signal,false);
}
```

### [src/marketplace/binaryPackagePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/binaryPackagePolicy.ts#L21-L38)

```ts
export function prechargePackage(guestLength:number,assets:readonly Descriptor[],budget:BinaryWorkBudget):void{
 try{
  budget.charge('textBytes',guestLength);
  for(const a of assets){
   const spec=getUniversalAssetFormatSpec(a.path);
   if(spec.isText)budget.charge('textBytes',a.byteLength);
   if(spec.extension==='wasm'){
    if(a.byteLength>BINARY_WIRE_LIMITS.wasm)fail();
    budget.charge('wasmBytes',a.byteLength);
   }
   const dimensions=dimensionFormats.has(spec.extension);
   if(dimensions?(a.width===undefined||a.height===undefined):(a.width!==undefined||a.height!==undefined))fail();
   if(a.width!==undefined&&a.height!==undefined)budget.charge('imagePixels',a.width*a.height);
  }
 }catch{return fail();}
}
/** Inspect exact already-hashed asset bytes with the pinned Worker policy.
 * This does not replace the browser-specific decoder or server verification. */
```
