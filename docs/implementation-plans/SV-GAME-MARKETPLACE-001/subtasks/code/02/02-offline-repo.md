# 02 · Offline application

[Align client and Worker contracts](../../02-contracts.md) · [Shared progress](../../README.md#progress)

[Offline](02-offline-repo.md) · [Backend](02-backend-repo.md) · [Supabase SQL](02-supabase-update.sql) · [Cloudflare](02-cloudflare.md)

[Full files for step 02](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Keep identity and the runtime fingerprint in the domain module. Use the API decoder before persisting a receipt. Retain the legacy HTML default only for a missing format in old local records.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/domain.ts#L5-L18)

```ts
export interface MarketplaceIdentity {
  readonly accountId: string;
  readonly publicationId: string;
}

export type RuntimeFormat='html-v1'|'binary-v1';
export interface RuntimeFingerprint {
  /** Older local journals omit the field and represent HTML only. */
  readonly format?:RuntimeFormat;
  readonly revision: number;
  readonly sha256: string;
  readonly byteLength: number;
}
```

### [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/domain.ts#L60-L74)

```ts
export function sameMarketplaceIdentity(a: MarketplaceIdentity, b: MarketplaceIdentity): boolean {
  return a.accountId === b.accountId && a.publicationId === b.publicationId;
}

export function isRuntimeFingerprint(value: RuntimeFingerprint): boolean {
  return Number.isSafeInteger(value.revision) && value.revision > 0
    && Number.isSafeInteger(value.byteLength) && value.byteLength > 0
    && (value.format===undefined||value.format==='html-v1'||value.format==='binary-v1')
    && /^[a-f0-9]{64}$/.test(value.sha256);
}

export function sameRuntime(a: RuntimeFingerprint, b: RuntimeFingerprint): boolean {
  return a.revision === b.revision && a.sha256 === b.sha256 && a.byteLength === b.byteLength && (a.format??'html-v1')===(b.format??'html-v1');
}
```

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L26-L45)

```ts
export interface PublicationInput {
 readonly expectedBaseRevision:number;
 readonly expectedMetadataGeneration:number|null;
 readonly requestKey:string;
 readonly metadata:Omit<PublicationMetadata,'youtubeVideoId'>&{readonly youtubeUrl:string};
 readonly descriptor:{readonly category:GameIntegrationType;readonly framework:'vanilla';readonly supportedTypes:readonly StudyItemType[]};
 readonly runtime:RuntimeFingerprint;
}
export interface TransferReceipt {
 readonly transferId:string;
 readonly publicationId:string;
 readonly runtime:RuntimeFingerprint;
 readonly status:TransferStatus;
}
export interface TransferStatusReceipt extends TransferReceipt {
 readonly operation:TransferOperation;
 readonly acknowledgedBytes:number;
 readonly expiresAt:string;
}
export interface MarketplacePage<T>{readonly items:readonly T[];readonly nextCursor:string|null;}
```

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L58-L64)

```ts
function runtime(v:unknown):RuntimeFingerprint{
 const r=record(v),format=r.format===undefined?'html-v1':r.format;
 if(format!=='html-v1'&&format!=='binary-v1')invalid();
 const out:RuntimeFingerprint={revision:count(r.revision,1),sha256:text(r.sha256),byteLength:count(r.byteLength,1),format};
 if(!isRuntimeWithinFormatLimit(out))invalid();
 return out;
}
```

### [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/api.ts#L97-L114)

```ts
function page<T>(v:unknown,decode:(x:unknown)=>T):MarketplacePage<T>{
 const r=record(v);
 if(!Array.isArray(r.items)||r.items.length>100)invalid();
 return {items:r.items.map(decode),nextCursor:r.nextCursor===null?null:id(r.nextCursor)};
}
function receipt(v:unknown):TransferReceipt{
 const r=record(v),status=text(r.status) as TransferStatus;
 if(!STATUSES.includes(status))invalid();
 return {transferId:id(r.transferId),publicationId:id(r.publicationId),runtime:runtime(r.runtime),status};
}
function transferStatus(v:unknown):TransferStatusReceipt{
 const r=record(v),base=receipt(r),operation=text(r.operation) as TransferOperation,acknowledgedBytes=count(r.acknowledgedBytes);
 if(!OPERATIONS.includes(operation)||acknowledgedBytes>base.runtime.byteLength)invalid();
 const expiresAt=text(r.expiresAt);
 if(!Number.isFinite(Date.parse(expiresAt)))invalid();
 return {...base,operation,acknowledgedBytes,expiresAt};
}
```
