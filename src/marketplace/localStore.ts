import {isSupportedRuntime} from './runtimeLimits';
import type { Database } from 'sql.js';
import { LIBRARY_IDB_NAME, type OfflineSqliteDatabase } from '../persistence/sqliteDatabase';
import { assertQuotaForStagedBytes } from '../persistence/projectContent/quotaManager';
import { isGameIntegrationType } from '../engine/gameIntegrationTypes';
import type { OwnedGame, ManagedInstallation, RuntimeFingerprint } from './domain';
import { isRuntimeFingerprint, sameRuntime } from './domain';
import type { MarketplaceApi, MarketplacePage, PublicationSummary, TransferStatusReceipt } from './api';
import { matchesTransferTarget, type TransferTarget } from './transferState';
import { ManagedBinaryStore } from './managedBytes';
import type { DownloadStage } from './transferDriver';
import { inspectInstallableRuntime, type RunnableDescriptor } from './runtimeValidation';
import { managedGameLifecycle } from './managedLifecycle';
import {hasConsistentManagedProjection} from './ordinaryStorageBoundary';
import {referencesRetiredGeneration} from './retiredCheckpointReferences';
import {withManagedLifecycleLock,withManagedPlaybackMutation} from './lifecycleLock';

type Row=Record<string,unknown>;
type Param=string|number|null;
function rows(db:Database,sql:string,params:Param[]=[]):Row[]{
 const stmt=db.prepare(sql,params);
 try{const result:Row[]=[];while(stmt.step())result.push(stmt.getAsObject());return result;}
 finally{stmt.free();}
}
const one=(db:Database,sql:string,params:Param[]=[])=>rows(db,sql,params)[0]??null;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const now=()=>new Date().toISOString();
type CacheKind='owned'|'publications';
interface Cache<T>{readonly generation:string;readonly fetchedAt:string;readonly items:readonly T[];}
export interface LocalManagedInstallation extends ManagedInstallation{
 readonly sessionId:string;
 readonly descriptor:RunnableDescriptor;
 readonly installedAt:string;
}
export interface DownloadIntent {
 readonly accountId:string;
 readonly publicationId:string;
 readonly requestKey:string;
 readonly runtime:RuntimeFingerprint;
 readonly descriptor:RunnableDescriptor;
 readonly expectedInstallGeneration:string|null;
 readonly installedRevision:number;
 readonly confirmReset:boolean;
 readonly sessionId:string|null;
}
function parseIntent(r:Row):DownloadIntent{
 const v=JSON.parse(String(r.intent_json)) as DownloadIntent;
 if(v.accountId!==r.account_id||v.publicationId!==r.publication_id||v.requestKey!==r.request_key||
    !isRuntimeFingerprint(v.runtime)||!isGameIntegrationType(v.descriptor.category))
  throw new Error('Managed download request is inconsistent.');
 return {...v,sessionId:r.session_id===null?null:String(r.session_id)};
}
export interface LocalDownloadJournal {
 readonly target:TransferTarget;
 readonly expectedInstallGeneration:string|null;
 readonly expiresAt:string;
 readonly state:'staging'|'installed'|'retired';
}
function parseJournal(r:Row):LocalDownloadJournal{
 const target=JSON.parse(String(r.target_json)) as TransferTarget;
 if(target.accountId!==r.account_id||target.sessionId!==r.session_id||target.publicationId!==r.publication_id
  ||!isRuntimeFingerprint(target.runtime)||!['install','update'].includes(target.operation)
  ||!['staging','installed','retired'].includes(String(r.state))||(r.state!=='retired'&&r.cleaned_at!==null))throw new Error('Managed transfer journal is inconsistent.');
 return {target,expectedInstallGeneration:r.expected_install_generation===null?null:String(r.expected_install_generation),
  expiresAt:String(r.expires_at),state:r.state as LocalDownloadJournal['state']};
}
function installation(r:Row):LocalManagedInstallation{
 const format=r.runtime_format;
 if(format!=='html-v1'&&format!=='binary-v1')throw new Error('Managed runtime format is invalid.');
 const runtime:RuntimeFingerprint={revision:Number(r.revision),sha256:String(r.sha256),byteLength:Number(r.byte_length),format};
 if(!isGameIntegrationType(r.category)||!isRuntimeFingerprint(runtime))throw new Error('Managed game record is invalid.');
 const descriptor=JSON.parse(String(r.descriptor_json)) as RunnableDescriptor;
 if(descriptor.category!==r.category||descriptor.framework!=='vanilla')throw new Error('Managed game category is inconsistent.');
 return {accountId:String(r.account_id),publicationId:String(r.publication_id),category:r.category,runtime,
  generation:String(r.generation),moduleId:String(r.module_id),sessionId:String(r.session_id),descriptor,installedAt:String(r.installed_at)};
}

export class MarketplaceLocalStore {
 private readonly binaries:ManagedBinaryStore;
 readonly downloads:DownloadStage;
 constructor(private readonly sqlite:OfflineSqliteDatabase,readonly owner:string){
  this.requireWorkspace();
  this.binaries=new ManagedBinaryStore(owner,()=>this.requireWorkspace(),t=>{this.requireStaging(t);},t=>{
   const j=this.journal(this.sqlite.raw,t.sessionId);
   if(!j||j.state!=='retired'||!matchesTransferTarget(j.target,t)
    ||one(this.sqlite.raw,'SELECT session_id FROM marketplace_installations WHERE session_id=?',[t.sessionId]))
    throw new Error('Managed game data is still referenced.');
  });
  // Expose only the staging port; no public raw retirement/read-sealed methods.
  this.downloads=Object.freeze({
   getOffset:(target:TransferTarget)=>this.binaries.getOffset(target),
   append:(target:TransferTarget,offset:number,chunk:Blob)=>this.binaries.append(target,offset,chunk),
   getBlob:(target:TransferTarget)=>this.binaries.getBlob(target),
  });
 }
 assertWorkspaceCurrent():void{this.requireWorkspace();}
 private requireWorkspace():void{
  if(!UUID.test(this.owner)||this.sqlite.workspaceId!==LIBRARY_IDB_NAME+':account:'+this.owner)
   throw new Error('Open your StudyVerse account library first.');
  void this.sqlite.raw; // Existing closed-workspace guard.
 }
 private journal(db:Database,id:string):LocalDownloadJournal|null{
  const r=one(db,'SELECT * FROM marketplace_local_transfers WHERE account_id=? AND session_id=?',[this.owner,id]);
  return r?parseJournal(r):null;
 }
 private requireStaging(t:TransferTarget):LocalDownloadJournal{
  this.requireWorkspace();
  const j=this.journal(this.sqlite.raw,t.sessionId);
  if(!j||j.state!=='staging'||!matchesTransferTarget(j.target,t))throw new Error('Managed transfer is no longer active.');
  this.requireBoundIntent(this.sqlite.raw,t,j.expectedInstallGeneration);
  return j;
 }
 private findInstallation(db:Database,id:string):LocalManagedInstallation|null{
  const r=one(db,'SELECT * FROM marketplace_installations WHERE account_id=? AND publication_id=?',[this.owner,id]);
  return r?installation(r):null;
 }
 getInstallation(id:string):LocalManagedInstallation|null{this.requireWorkspace();return this.findInstallation(this.sqlite.raw,id);}
 getInstallationForModule(moduleId:string):LocalManagedInstallation|null{
  this.requireWorkspace();
  const r=one(this.sqlite.raw,'SELECT * FROM marketplace_installations WHERE account_id=? AND module_id=?',[this.owner,moduleId]);
  return r?installation(r):null;
 }
 /** Cached entitlement permits offline play, including already-installed deleted
  * publications. Missing, restricted, revoked or suspended access fails closed.
  * No per-game expiry timer is added to the existing account policy. */
 assertInstalledEntitlement(id:string,generation:string):void{
  this.requireWorkspace();
  const installed=this.getInstallation(id);
  if(!installed||installed.generation!==generation)throw new Error('The game installation changed.');
  if(!isSupportedRuntime(installed.runtime))throw new Error('This installed game format is temporarily unavailable. Your installation and saves are retained.');
  const game=this.readOwned()?.items.find(g=>g.publicationId===id);
  if(!game||game.accountId!==this.owner||game.category!==installed.category||
     game.entitlement!=='active'||(game.availability!=='available'&&game.availability!=='deleted'))
   throw new Error('This managed game is not currently authorized for your account.');
 }
 listInstallations():LocalManagedInstallation[]{
  this.requireWorkspace();
  return rows(this.sqlite.raw,'SELECT * FROM marketplace_installations WHERE account_id=? ORDER BY installed_at DESC',[this.owner]).map(installation);
 }
 listStagedDownloads():LocalDownloadJournal[]{
  this.requireWorkspace();
  return rows(this.sqlite.raw,"SELECT * FROM marketplace_local_transfers WHERE account_id=? AND state='staging' ORDER BY created_at DESC",[this.owner]).map(parseJournal);
 }
 private readCache<T>(kind:CacheKind):Cache<T>|null{
  this.requireWorkspace();
  const r=one(this.sqlite.raw,'SELECT generation,fetched_at,items_json FROM marketplace_metadata_cache WHERE account_id=? AND kind=?',[this.owner,kind]);
  if(!r)return null;
  const items=JSON.parse(String(r.items_json));
  if(!Array.isArray(items))throw new Error('Managed game metadata cache is invalid.');
  return {generation:String(r.generation),fetchedAt:String(r.fetched_at),items};
 }
 readOwned(){return this.readCache<OwnedGame>('owned');}
 readPublications(){return this.readCache<PublicationSummary>('publications');}
 /** Replace the entire cache only after every page succeeds. Stale responses
  * and concurrent refreshes never overwrite a newer committed snapshot.
  */
 private async refresh<T extends {publicationId:string}>(kind:CacheKind,load:(cursor:string|null)=>Promise<MarketplacePage<T>>):Promise<Cache<T>>{
  const previous=this.readCache<T>(kind);
  const items:T[]=[];const seen=new Set<string>();const cursors=new Set<string>();
  let cursor:string|null=null;
  do{
   this.requireWorkspace();
   const page=await load(cursor);
   for(const item of page.items){
    if(seen.has(item.publicationId)||items.length>=10000)throw new Error('Marketplace metadata changed or exceeds the local page budget.');
    seen.add(item.publicationId);items.push(item);
   }
   cursor=page.nextCursor;
   if(cursor!==null){if(cursors.has(cursor)||cursors.size>=100)throw new Error('Marketplace pagination is inconsistent.');cursors.add(cursor);}
  }while(cursor!==null);
  this.requireWorkspace();
  const snapshot:Cache<T>={generation:crypto.randomUUID(),fetchedAt:now(),items};
  await this.sqlite.runInTransaction(db=>{
   const current=one(db,'SELECT generation FROM marketplace_metadata_cache WHERE account_id=? AND kind=?',[this.owner,kind]);
   if((current?.generation??null)!==(previous?.generation??null))throw new Error('A newer marketplace refresh is available.');
   db.run(`INSERT INTO marketplace_metadata_cache(account_id,kind,generation,fetched_at,items_json) VALUES(?,?,?,?,?)
    ON CONFLICT(account_id,kind) DO UPDATE SET generation=excluded.generation,fetched_at=excluded.fetched_at,items_json=excluded.items_json`,
    [this.owner,kind,snapshot.generation,snapshot.fetchedAt,JSON.stringify(snapshot.items)]);
  });
  return snapshot;
 }
 fetchOwned(api:MarketplaceApi,signal?:AbortSignal){
  if(api.owner!==this.owner)throw new Error('Account changed.');
  return this.refresh('owned',cursor=>api.owned(cursor,signal));
 }
 fetchPublications(api:MarketplaceApi,signal?:AbortSignal){
  if(api.owner!==this.owner)throw new Error('Account changed.');
  return this.refresh('publications',cursor=>api.publications(cursor,signal));
 }
 private intent(db:Database,id:string):DownloadIntent|null{
  const r=one(db,'SELECT * FROM marketplace_download_intents WHERE account_id=? AND publication_id=?',[this.owner,id]);
  return r?parseIntent(r):null;
 }
 /** Durable request is the authority for the session, base generation and reset intent. */
 private requireBoundIntent(db:Database,target:TransferTarget,expectedGeneration:string|null):DownloadIntent{
  const intent=this.intent(db,target.publicationId);
  if(!intent||intent.accountId!==this.owner||target.accountId!==this.owner||intent.sessionId!==target.sessionId||
     !sameRuntime(intent.runtime,target.runtime)||intent.expectedInstallGeneration!==expectedGeneration||
     target.operation!==(intent.installedRevision?'update':'install')||
     (target.operation==='update'&&(!intent.confirmReset||expectedGeneration===null))||
     (target.operation==='install'&&expectedGeneration!==null))
   throw new Error('The saved download request changed. Resume or cancel the current request.');
  return intent;
 }
 listDownloadIntents():DownloadIntent[]{
  this.requireWorkspace();
  return rows(this.sqlite.raw,'SELECT * FROM marketplace_download_intents WHERE account_id=? ORDER BY created_at',[this.owner]).map(parseIntent);
 }
 getDownloadIntent(id:string):DownloadIntent|null{this.requireWorkspace();return this.intent(this.sqlite.raw,id);}
 /** Persist the immutable request BEFORE contacting the backend. No lost begin
  * response may silently create a different request key. */
 async createDownloadIntent(game:OwnedGame,confirmReset:boolean,expectedGeneration:string|null):Promise<DownloadIntent>{
  this.requireWorkspace();
  if(game.accountId!==this.owner||game.entitlement!=='active'||game.availability!=='available'||
     !game.runtime||!isSupportedRuntime(game.runtime)||game.framework!=='vanilla')
   throw new Error('Refresh Owned Games before installing.');
  const runtime=game.runtime;
  await assertQuotaForStagedBytes(runtime.byteLength);
  return this.sqlite.runInTransaction(db=>{
   if(this.intent(db,game.publicationId))throw new Error('Resume or cancel the existing download first.');
   if(one(db,"SELECT session_id FROM marketplace_local_transfers WHERE account_id=? AND publication_id=? AND state='staging'",[this.owner,game.publicationId]))
    throw new Error('Resolve the previous staged download first.');
   const old=this.findInstallation(db,game.publicationId);
   if((old?.generation??null)!==expectedGeneration)throw new Error('The selected installation changed.');
   const cached=one(db,"SELECT items_json FROM marketplace_metadata_cache WHERE account_id=? AND kind='owned'",[this.owner]);
   const latest=(cached?JSON.parse(String(cached.items_json)) as OwnedGame[]:[]).find(g=>g.publicationId===game.publicationId);
   if(!latest||latest.accountId!==this.owner||latest.entitlement!=='active'||latest.availability!=='available'||!latest.runtime||!sameRuntime(latest.runtime,runtime)||latest.category!==game.category||latest.framework!==game.framework||JSON.stringify(latest.supportedTypes)!==JSON.stringify(game.supportedTypes))
    throw new Error('The selected ownership metadata changed. Fetch Games and choose again.');
   if(old&&(old.category!==game.category||old.runtime.revision>=runtime.revision||!confirmReset))
    throw new Error('Confirm the current game update and progress reset.');
   const v:DownloadIntent={accountId:this.owner,publicationId:game.publicationId,requestKey:crypto.randomUUID(),runtime,
    descriptor:{category:game.category,framework:'vanilla',supportedTypes:[...game.supportedTypes]},
    expectedInstallGeneration:old?.generation??null,installedRevision:old?.runtime.revision??0,confirmReset,sessionId:null};
   db.run('INSERT INTO marketplace_download_intents(account_id,publication_id,request_key,intent_json,session_id,created_at) VALUES(?,?,?,?,NULL,?)',
    [this.owner,v.publicationId,v.requestKey,JSON.stringify(v),now()]);
   return v;
  });
 }
 async bindDownloadIntent(intent:DownloadIntent,target:TransferTarget):Promise<DownloadIntent>{
  this.requireWorkspace();
  if(target.accountId!==this.owner||target.publicationId!==intent.publicationId||!sameRuntime(target.runtime,intent.runtime)||
     target.operation!==(intent.installedRevision?'update':'install')||!UUID.test(target.sessionId))
    throw new Error('Download target changed.');
  return this.sqlite.runInTransaction(db=>{
   const current=this.intent(db,intent.publicationId);
   if(!current||current.requestKey!==intent.requestKey||(current.sessionId&&current.sessionId!==target.sessionId))
    throw new Error('Download request changed.');
   db.run('UPDATE marketplace_download_intents SET session_id=? WHERE account_id=? AND publication_id=? AND request_key=?',
    [target.sessionId,this.owner,intent.publicationId,intent.requestKey]);
   return {...current,sessionId:target.sessionId};
  });
 }
 /** Only after server-confirmed terminal state or delivery completion.
  * Retire staged bytes, never the current installation. */
 /** Only after the server has fenced the request key and confirmed that no
  * transfer exists. Never clear a bound or staged request here. */
 async clearUnboundDownloadIntent(intent:DownloadIntent):Promise<void>{
  this.requireWorkspace();
  await this.sqlite.runInTransaction(db=>{
   const current=this.intent(db,intent.publicationId);
   if(!current||current.requestKey!==intent.requestKey||current.sessionId!==null||intent.sessionId!==null||
      current.accountId!==this.owner||!sameRuntime(current.runtime,intent.runtime))
    throw new Error('Download request changed.');
   if(one(db,"SELECT session_id FROM marketplace_local_transfers WHERE account_id=? AND publication_id=? AND state='staging'",[this.owner,intent.publicationId]))
    throw new Error('A staged transfer still exists.');
   db.run('DELETE FROM marketplace_download_intents WHERE account_id=? AND publication_id=? AND request_key=? AND session_id IS NULL',[this.owner,intent.publicationId,intent.requestKey]);
  });
 }
 async abandonDownloadIntent(intent:DownloadIntent,target:TransferTarget):Promise<void>{
  this.requireWorkspace();
  await this.sqlite.runInTransaction(db=>{
   const current=this.intent(db,intent.publicationId);
   if(!current||current.requestKey!==intent.requestKey||current.sessionId!==target.sessionId||
      target.accountId!==this.owner||target.publicationId!==current.publicationId||!sameRuntime(current.runtime,target.runtime))
    throw new Error('Download request changed.');
   const j=this.journal(db,target.sessionId);
   if(j&&(!matchesTransferTarget(j.target,target)||j.state==='installed'))throw new Error('Installation already committed or changed.');
   if(j?.state==='staging')db.run("UPDATE marketplace_local_transfers SET state='retired',updated_at=? WHERE account_id=? AND session_id=?",[now(),this.owner,target.sessionId]);
   db.run('DELETE FROM marketplace_download_intents WHERE account_id=? AND publication_id=? AND request_key=?',[this.owner,intent.publicationId,intent.requestKey]);
  });
 }
 /** Record the exact authorized transfer before downloading any bytes. */
 async beginDownload(target:TransferTarget,expectedInstallGeneration:string|null,expiresAt:string):Promise<void>{
  this.requireWorkspace();
  if(target.accountId!==this.owner||!UUID.test(target.sessionId)||!UUID.test(target.publicationId)||!isSupportedRuntime(target.runtime)
   ||!['install','update'].includes(target.operation)
   ||!Number.isFinite(Date.parse(expiresAt)))throw new Error('Invalid local installation request.');
  this.requireBoundIntent(this.sqlite.raw,target,expectedInstallGeneration);
  const existing=this.journal(this.sqlite.raw,target.sessionId);
  if(existing){
   if(existing.state!=='staging'||!matchesTransferTarget(existing.target,target)||existing.expectedInstallGeneration!==expectedInstallGeneration)
    throw new Error('This transfer cannot be reused.');
   return;
  }
  if(Date.parse(expiresAt)<=Date.now())throw new Error('The installation request expired.');
  await assertQuotaForStagedBytes(target.runtime.byteLength);
  await this.sqlite.runInTransaction(db=>{
   const intent=this.requireBoundIntent(db,target,expectedInstallGeneration);
   const current=this.journal(db,target.sessionId);
   if(current){
    if(current.state!=='staging'||!matchesTransferTarget(current.target,target)||current.expectedInstallGeneration!==expectedInstallGeneration)
     throw new Error('This transfer cannot be reused.');
    return;
   }
   const old=this.findInstallation(db,target.publicationId);
   if((old?.runtime.revision??0)!==intent.installedRevision||(old?.generation??null)!==expectedInstallGeneration||(target.operation==='install')!==!old
    ||(old&&target.runtime.revision<=old.runtime.revision))throw new Error('The installed game changed.');
   const cached=one(db,"SELECT items_json FROM marketplace_metadata_cache WHERE account_id=? AND kind='owned'",[this.owner]);
   const game=(cached?JSON.parse(String(cached.items_json)) as OwnedGame[]:[]).find(g=>g.publicationId===target.publicationId);
   if(!game||game.accountId!==this.owner||game.entitlement!=='active'||game.availability!=='available'||!game.runtime||!sameRuntime(game.runtime,target.runtime))
    throw new Error('Refresh Owned Games before installing.');
   const stamp=now();
   db.run(`INSERT INTO marketplace_local_transfers(session_id,account_id,publication_id,target_json,expected_install_generation,expires_at,state,created_at,updated_at)
    VALUES(?,?,?,?,?,?,'staging',?,?)`,[target.sessionId,this.owner,target.publicationId,JSON.stringify(target),expectedInstallGeneration,expiresAt,stamp,stamp]);
  });
 }
 /** Require the exact installed journal before retiring a generation. A missing
  * or inconsistent journal must not turn a successful uninstall into orphaned bytes. */
 private retireInstalledJournal(db:Database,old:LocalManagedInstallation):void{
  const j=this.journal(db,old.sessionId);
  if(!j||j.state!=='installed'||j.target.publicationId!==old.publicationId||!sameRuntime(j.target.runtime,old.runtime))
   throw new Error('Installed game storage is inconsistent. Reopen the library before changing this installation.');
  db.run("UPDATE marketplace_local_transfers SET state='retired',updated_at=? WHERE account_id=? AND session_id=? AND state='installed'",[now(),this.owner,old.sessionId]);
  if(db.getRowsModified()!==1)throw new Error('Installed game retirement changed.');
 }
 /** Atomic installation pointer swap with required existing save lifecycle adapter.
  * The old bytes remain until the committed retirement is cleaned.
  */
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
 async retireDownload(target:TransferTarget):Promise<void>{
  this.requireStaging(target);
  await this.sqlite.runInTransaction(db=>{
   const j=this.journal(db,target.sessionId);
   if(!j||j.state!=='staging'||!matchesTransferTarget(j.target,target))throw new Error('Transfer changed.');
   db.run("UPDATE marketplace_local_transfers SET state='retired',updated_at=? WHERE account_id=? AND session_id=?",[now(),this.owner,target.sessionId]);
  });
 }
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
 async drainRetiredBytes(limit=20):Promise<number>{
  this.requireWorkspace();
  if(!Number.isInteger(limit)||limit<1||limit>20)throw new Error('Invalid cleanup batch.');
  return withManagedLifecycleLock(this.owner,'exclusive',async()=>{
   await this.sqlite.assertDurableSnapshotCurrent();
   const due=rows(this.sqlite.raw,`SELECT t.* FROM marketplace_local_transfers t WHERE t.account_id=? AND t.state='retired'
    AND t.cleaned_at IS NULL AND NOT EXISTS(SELECT 1 FROM marketplace_installations i WHERE i.session_id=t.session_id)
    ORDER BY t.updated_at,t.session_id LIMIT ?`,[this.owner,limit]);
   let count=0;
   for(const r of due){
    this.requireWorkspace();
    await this.sqlite.assertDurableSnapshotCurrent();
    const j=parseJournal(r);
    await this.binaries.retire(j.target);
    await this.sqlite.runInTransaction(db=>{
     const current=this.journal(db,j.target.sessionId);
     if(!current||current.state!=='retired'||!matchesTransferTarget(current.target,j.target)||
        one(db,'SELECT session_id FROM marketplace_installations WHERE session_id=?',[j.target.sessionId]))
      throw new Error('Managed game data is still referenced.');
     db.run("UPDATE marketplace_local_transfers SET cleaned_at=? WHERE account_id=? AND session_id=? AND state='retired'",[now(),this.owner,j.target.sessionId]);
    });
    count++;
   }
   return count;
  });
 }
 /** Includes inconsistent referenced retirements so the UI never reports them
  * as reclaimed. Does not enumerate or touch unjournaled storage. */
 hasPendingRetiredBytes():boolean{
  this.requireWorkspace();
  return Boolean(one(this.sqlite.raw,"SELECT session_id FROM marketplace_local_transfers WHERE account_id=? AND state='retired' AND cleaned_at IS NULL LIMIT 1",[this.owner]));
 }
 /** Post-commit cleanup of obsolete host-run checkpoints. The generation
  * tombstone is authoritative; never delete a checkpoint for a current or
  * unrelated module. This is repeatable, and never changes completed study
  * sessions or attempts. Managed recovery writers take the shared lifecycle
  * lock and check current generations before committing.
  */
 async drainRetiredRunCheckpoints(limit=20):Promise<{removed:number;deferred:number}>{
  this.requireWorkspace();
  if(!Number.isInteger(limit)||limit<1||limit>20)throw new Error('Invalid cleanup batch.');
  const {listRecoveryCheckpoints,deleteRecoveryCheckpoint}=await import('../persistence/recoveryStore');
  return withManagedLifecycleLock(this.owner,'exclusive',async()=>{
   await this.sqlite.assertDurableSnapshotCurrent();
   this.requireWorkspace();
   const retired=new Set(rows(this.sqlite.raw,"SELECT g.module_id FROM marketplace_module_generations g WHERE g.account_id=? AND g.state='retired' AND NOT EXISTS(SELECT 1 FROM marketplace_installations i WHERE i.module_id=g.module_id) AND NOT EXISTS(SELECT 1 FROM game_modules m WHERE m.id=g.module_id)",[this.owner]).map(r=>String(r.module_id)));
   if(!retired.size)return {removed:0,deferred:0};
   const checkpoints=await listRecoveryCheckpoints<unknown>(this.owner);
   const due=checkpoints.filter(c=>['standard_study','session_study','adventure_run','independent_run'].includes(c.activityType)&&referencesRetiredGeneration(c.state,retired)).sort((a,b)=>a.updatedAt-b.updatedAt||a.checkpointId.localeCompare(b.checkpointId));
   let removed=0,deferred=Math.max(0,due.length-limit);
   for(const checkpoint of due.slice(0,limit)){
    this.requireWorkspace();
    await this.sqlite.assertDurableSnapshotCurrent();
    try{
     await deleteRecoveryCheckpoint(this.owner,checkpoint.activityType,checkpoint.activityId,checkpoint.revision);
     removed++;
    }catch{deferred++;}
   }
  return {removed,deferred};
  });
 }
 /** Internal launch only. The caller supplies the current existing account
  * lifecycle and entitlement check; cached metadata alone is not authority.
  */
 async readInstalledRuntime(id:string,generation:string,assertAccess:()=>void):Promise<Blob>{
  this.requireWorkspace();assertAccess();
  const installed=this.getInstallation(id);
  if(!installed||installed.generation!==generation)throw new Error('The game installation changed.');
  const j=this.journal(this.sqlite.raw,installed.sessionId);
  if(!hasConsistentManagedProjection(this.sqlite.raw,installed.moduleId,this.owner)||
     !j||j.state!=='installed'||j.target.publicationId!==installed.publicationId||!sameRuntime(j.target.runtime,installed.runtime))
   throw new Error('Installed runtime is unavailable.');
  const blob=await this.binaries.readSealed(j.target);
  this.requireWorkspace();assertAccess();
  const current=this.getInstallation(id),journal=this.journal(this.sqlite.raw,installed.sessionId);
  if(!current||current.generation!==generation||current.moduleId!==installed.moduleId||current.sessionId!==installed.sessionId
   ||!sameRuntime(current.runtime,installed.runtime)||!journal||journal.state!=='installed'||!matchesTransferTarget(journal.target,j.target)
   ||!hasConsistentManagedProjection(this.sqlite.raw,installed.moduleId,this.owner))throw new Error('The game installation changed.');
  return blob;
 }
}
