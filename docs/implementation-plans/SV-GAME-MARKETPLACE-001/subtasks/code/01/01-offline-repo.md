# 01 · Offline application

[Confirm scope and shared ownership](../../01-scope-and-ownership.md) · [Shared progress](../../README.md#progress)

[Offline](01-offline-repo.md) · [Backend](01-backend-repo.md) · [Supabase SQL](01-supabase-update.sql) · [Cloudflare](01-cloudflare.md)

[Full files for step 01](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Read the local release gates and the two wire limits. Record branch identity and ownership in the existing tracker. No app edit is required for this inventory.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/releasePolicy.ts#L1-L7)

```ts
/** Keep incomplete marketplace UI and routes inaccessible until the product
 * and existing account/backend release dependencies are complete. */
export function marketplaceUiEnabled():boolean{return false;}

/** Separate format gate: do not enable without matching server validation,
 * negotiated format contract, quota and native release compatibility. */
export function marketplaceBinaryPackageEnabled():boolean{return false;}
```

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
