# 17 · Offline application

[Commit replacements and retire local generations](../../17-swap-and-uninstall.md) · [Shared progress](../../README.md#progress)

[Offline](17-offline-repo.md) · [Backend](17-backend-repo.md) · [Supabase · no SQL](17-supabase-update.sql) · [Cloudflare](17-cloudflare.md)

[Full files for step 17](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Use the existing exclusive mutation lease. Commit the new generation and retire the old generation together. Keep deferred cleanup safe to resume. Uninstall remains a local operation.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/lifecycleLock.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/lifecycleLock.ts#L22-L45)

```ts
function playbackKey(owner:string):string{return 'studyverse:marketplace:playback:'+owner;}
export async function withManagedPlaybackMutation<T>(owner:string,work:()=>Promise<T>):Promise<T>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed games require browser storage coordination support.');
 return navigator.locks.request(playbackKey(owner),{mode:'exclusive',ifAvailable:true},lock=>{
  if(!lock)throw new Error('Close the active managed game in every StudyVerse tab before changing installations.');
  return work();
 });
}
export async function acquireManagedPlayback(owner:string,signal:AbortSignal):Promise<()=>void>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed games require browser storage coordination support.');
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason??new DOMException('Aborted','AbortError'));return;}
  void navigator.locks.request(playbackKey(owner),{mode:'shared',ifAvailable:true},async lock=>{
   if(!lock)throw new Error('A managed installation is changing. Reopen the game when ready.');
   if(signal.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
   await new Promise<void>(release=>{
    const close=()=>{signal.removeEventListener('abort',close);release();};
    signal.addEventListener('abort',close,{once:true});
    resolve(close);
    if(signal.aborted)close();
   });
  }).catch(reject);
 });
}
```

### [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/localStore.ts#L329-L372)

```ts
 async commitInstallation(target:TransferTarget,descriptor:RunnableDescriptor,ack:TransferStatusReceipt,
  confirmReset:boolean):Promise<LocalManagedInstallation>{
  const j=this.requireStaging(target);
  if(ack.status!=='complete'||ack.operation!==target.operation||ack.transferId!==target.sessionId
   ||ack.publicationId!==target.publicationId||!sameRuntime(ack.runtime,target.runtime)||ack.acknowledgedBytes!==target.runtime.byteLength)
   throw new Error('The verified download has not been acknowledged.');
  if(target.operation==='update'&&!confirmReset)throw new Error('Confirm the saved-progress reset before updating.');
  const blob=await this.downloads.getBlob(target);
  const parsed=await inspectInstallableRuntime(blob,descriptor,target.runtime);
  await this.binaries.seal(target);
  return withManagedPlaybackMutation(this.owner,()=>withManagedLifecycleLock(this.owner,'exclusive',()=>this.sqlite.runInTransaction(db=>{
   const current=this.journal(db,target.sessionId),old=this.findInstallation(db,target.publicationId);
   if(!current||current.state!=='staging'||!matchesTransferTarget(current.target,target)
    ||current.expectedInstallGeneration!==j.expectedInstallGeneration||(old?.generation??null)!==j.expectedInstallGeneration)
    throw new Error('Installation changed. Refresh and try again.');
   const intent=this.requireBoundIntent(db,target,j.expectedInstallGeneration);
   if((old?.runtime.revision??0)!==intent.installedRevision||intent.descriptor.category!==descriptor.category||
      intent.descriptor.framework!==descriptor.framework||
      [...intent.descriptor.supportedTypes].sort().join(',')!==[...descriptor.supportedTypes].sort().join(','))
    throw new Error('The saved download request or game descriptor changed.');
   if(old&&(old.category!==descriptor.category||target.runtime.revision<=old.runtime.revision))throw new Error('Game version or category changed.');
   const cached=one(db,"SELECT items_json FROM marketplace_metadata_cache WHERE account_id=? AND kind='owned'",[this.owner]);
   const game=(cached?JSON.parse(String(cached.items_json)) as OwnedGame[]:[]).find(g=>g.publicationId===target.publicationId);
   if(!game||game.accountId!==this.owner||game.entitlement!=='active'||game.availability!=='available'||!game.runtime
    ||!sameRuntime(game.runtime,target.runtime)||game.category!==descriptor.category||game.framework!==descriptor.framework
    ||[...game.supportedTypes].sort().join(',')!==[...descriptor.supportedTypes].sort().join(','))
    throw new Error('Owned game metadata changed. Refresh before installing.');
   const generation=crypto.randomUUID();
   const next:LocalManagedInstallation={accountId:this.owner,publicationId:target.publicationId,category:descriptor.category,
    runtime:target.runtime,generation,moduleId:'marketplace_'+generation,sessionId:target.sessionId,descriptor,installedAt:now()};
   // Must reset old game-local progress and update the runtime projection atomically.
   managedGameLifecycle.replace(db,old,next,parsed.manifest);
   if(old)this.retireInstalledJournal(db,old);
   db.run(`INSERT INTO marketplace_installations(account_id,publication_id,category,revision,sha256,byte_length,runtime_format,generation,module_id,session_id,descriptor_json,installed_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,publication_id) DO UPDATE SET
    category=excluded.category,revision=excluded.revision,sha256=excluded.sha256,byte_length=excluded.byte_length,runtime_format=excluded.runtime_format,generation=excluded.generation,
    module_id=excluded.module_id,session_id=excluded.session_id,descriptor_json=excluded.descriptor_json,installed_at=excluded.installed_at`,
    [this.owner,next.publicationId,next.category,next.runtime.revision,next.runtime.sha256,next.runtime.byteLength,next.runtime.format??'html-v1',next.generation,next.moduleId,next.sessionId,JSON.stringify(next.descriptor),next.installedAt]);
   db.run("UPDATE marketplace_local_transfers SET state='installed',updated_at=? WHERE account_id=? AND session_id=?",[now(),this.owner,target.sessionId]);
   db.run('DELETE FROM marketplace_download_intents WHERE account_id=? AND publication_id=? AND session_id=?',[this.owner,target.publicationId,target.sessionId]);
   return next;
  })));
 }
 /** Local retirement only; caller must cancel the corresponding live request when possible. */
```

### [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/localStore.ts#L381-L395)

```ts
 async uninstall(id:string,expectedGeneration:string):Promise<void>{
  this.requireWorkspace();
  await withManagedPlaybackMutation(this.owner,()=>withManagedLifecycleLock(this.owner,'exclusive',()=>this.sqlite.runInTransaction(db=>{
   const old=this.findInstallation(db,id);
   if(!old||old.generation!==expectedGeneration)throw new Error('Installation changed.');
   if(this.intent(db,id))throw new Error('Cancel the pending update before uninstalling.');
   managedGameLifecycle.uninstall(db,old);
   db.run('DELETE FROM marketplace_installations WHERE account_id=? AND publication_id=?',[this.owner,id]);
   this.retireInstalledJournal(db,old);
   // Ownership metadata intentionally preserved.
  })));
 }
 /** Never retire an object until the SQLite transaction has durably made it
  * unreachable. A retired session cannot be reused even after cleanup.
  */
```
