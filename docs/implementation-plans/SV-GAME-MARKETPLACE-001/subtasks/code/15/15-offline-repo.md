# 15 · Offline application

[Protect managed storage and ordinary backups](../../15-managed-storage.md) · [Shared progress](../../README.md#progress)

[Offline](15-offline-repo.md) · [Backend](15-backend-repo.md) · [Supabase · no SQL](15-supabase-update.sql) · [Cloudflare](15-cloudflare.md)

[Full files for step 15](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Use the common backup guard for ordinary imports, restorations and exports. Preserve the protected generation registry and the account-specific byte store. Reject identity collisions before staging binary data.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/ordinaryStorageBoundary.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/ordinaryStorageBoundary.ts#L63-L99)

```ts
export function assertOrdinaryBackupStorage(db: Database): void {
  const inconsistentLifecycle = hasRow(db,`
    WITH valid AS (
      SELECT g.id AS module_id,i.session_id ${managedProjectionFromSql}
      WHERE ${managedProjectionIntegritySql}
    )
    SELECT 1 FROM game_modules g
    WHERE NOT (${ordinaryModuleSql('g.id')})
      AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.module_id=g.id)
    UNION ALL SELECT 1 FROM marketplace_module_generations m
    WHERE m.state<>'retired' AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.module_id=m.module_id)
    UNION ALL SELECT 1 FROM marketplace_installations i
    WHERE NOT EXISTS(SELECT 1 FROM valid v WHERE v.module_id=i.module_id AND v.session_id=i.session_id)
    UNION ALL SELECT 1 FROM marketplace_local_transfers t
    WHERE t.state='installed' AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.session_id=t.session_id)
    LIMIT 1`);
  const invalidSaveOrReceipt = hasRow(db, `
    SELECT 1 FROM (
      SELECT module_id FROM game_saves
      UNION ALL SELECT module_id FROM activity_completion_receipts
    ) r WHERE NOT (${ordinaryModuleSql('r.module_id')})
    AND NOT EXISTS(
      SELECT 1 ${managedProjectionFromSql}
      WHERE g.id=r.module_id AND ${managedProjectionIntegritySql}
    ) LIMIT 1`);
  const unexpectedEditableAssets = hasUnexpectedManagedAssetRecords(db);
  if (inconsistentLifecycle || invalidSaveOrReceipt || unexpectedEditableAssets) {
    throw new Error('Managed game storage needs recovery before a library backup or restore. Existing data was preserved.');
  }
}

/** Check incoming asset identities before staged replacement clears old refs. */
export function assertOrdinaryBackupAssetIdentity(db: Database, moduleId: string): void {
  if (isProtectedMarketplaceStorageId(db,moduleId)) {
    throw new Error('Managed game assets cannot be transferred through a library backup. Existing data was preserved.');
  }
}
```

### [src/marketplace/managedBytes.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/managedBytes.ts#L74-L107)

```ts
 async getOffset(t:TransferTarget):Promise<number>{
  this.requireStaging(t);
  return this.access(t,'readonly',v=>{this.requireStaging(t);return v===undefined?0:assertRecord(v,t).length;});
 }
 async append(t:TransferTarget,offset:number,chunk:Blob):Promise<void>{
  this.requireStaging(t);validateTarget(this.owner,t);
  if(!Number.isSafeInteger(offset)||offset<0||offset%MARKETPLACE_CHUNK_BYTES!==0
   ||offset>=t.runtime.byteLength||chunk.size!==Math.min(MARKETPLACE_CHUNK_BYTES,t.runtime.byteLength-offset))
   throw new Error('Invalid managed transfer chunk.');
  await assertQuotaForStagedBytes(chunk.size);
  await this.access(t,'readwrite',(v,put)=>{
   this.requireStaging(t);
   const s=v===undefined?empty(t):assertRecord(v,t);
   if(s.state!=='staging'||s.length!==offset)throw new Error('Transfer progress changed. Resume from the saved position.');
   put({...s,chunks:[...s.chunks,chunk],length:offset+chunk.size,version:crypto.randomUUID()});
  });
 }
 async getBlob(t:TransferTarget):Promise<Blob>{
  this.requireStaging(t);
  return this.access(t,'readonly',v=>{this.requireStaging(t);const s=assertRecord(v,t);return new Blob([...s.chunks],{type:'application/octet-stream'});});
 }
 /** Seal only the exact fully hashed durable bytes. Later writes cannot replace them. */
 async seal(t:TransferTarget):Promise<void>{
  this.requireStaging(t);
  const s=await this.access(t,'readonly',v=>assertRecord(v,t));
  if(s.length!==t.runtime.byteLength||await sha256Blob(new Blob([...s.chunks]))!==t.runtime.sha256)
   throw new Error('Managed game integrity verification failed.');
  await this.access(t,'readwrite',(v,put)=>{
   this.requireStaging(t);const current=assertRecord(v,t);
   if(current.version!==s.version)throw new Error('Transfer changed during verification.');
   if(current.state!=='sealed')put({...current,state:'sealed'});
  });
 }
 /** Internal runtime loader. Call only with an authorized installed pointer. */
```
