import {isSupportedRuntime,isRuntimeWithinFormatLimit} from './runtimeLimits';
import { LIBRARY_IDB_NAME, LIBRARY_IDB_VERSION } from '../persistence/sqliteDatabase';
import { assertQuotaForStagedBytes, normalizeStorageError } from '../persistence/projectContent/quotaManager';
import { MARKETPLACE_CHUNK_BYTES } from './api';
import { sha256Blob } from './preparedRuntime';
import { matchesTransferTarget, type TransferTarget } from './transferState';
import type { DownloadStage } from './transferDriver';

/** Uses the existing library IndexedDB, but never an editable project, backup
 * asset reference or shared CAS digest. Each session key is never reused.
 * This intentionally avoids cross-origin deduplication and whole SQLite
 * snapshot rewrites containing large runtime bytes.
 */
const STORE='database';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface BinaryStage {
 readonly target:TransferTarget;
 readonly chunks:readonly Blob[];
 readonly length:number;
 readonly version:string;
 readonly state:'staging'|'sealed';
}
interface RetiredStage { readonly state:'retired' }
type StoredStage=BinaryStage|RetiredStage;

export function openMarketplaceLibrary():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(new Error('Local game storage is unavailable.'));return;}
  const request=indexedDB.open(LIBRARY_IDB_NAME,LIBRARY_IDB_VERSION);
  let blocked=false;
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
  request.onblocked=()=>{blocked=true;reject(new Error('Close other StudyVerse tabs and retry.'));};
  request.onerror=()=>reject(request.error??new Error('Local game storage unavailable.'));
  request.onsuccess=()=>{const db=request.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
 });
}
function validateTarget(owner:string,t:TransferTarget,cleanupOnly=false){
 if(t.accountId!==owner||!UUID.test(owner)||!UUID.test(t.sessionId)||!UUID.test(t.publicationId)
  ||!['install','update'].includes(t.operation)||!(cleanupOnly?isRuntimeWithinFormatLimit(t.runtime):isSupportedRuntime(t.runtime)))
  throw new Error('Invalid managed game transfer.');
}
function key(owner:string,session:string){return 'marketplace:account:'+owner+':runtime:'+session;}
function assertRecord(value:StoredStage|undefined,t:TransferTarget):BinaryStage{
 if(!value||value.state==='retired'||!matchesTransferTarget(value.target,t)
  ||!Array.isArray(value.chunks)||!Number.isSafeInteger(value.length)||value.length<0||value.length>t.runtime.byteLength
  ||value.chunks.some(c=>!(c instanceof Blob)||c.size<1||c.size>MARKETPLACE_CHUNK_BYTES)
  ||value.chunks.reduce((n,c)=>n+c.size,0)!==value.length)
  throw new Error('Managed game transfer is unavailable or inconsistent.');
 return value;
}
function empty(t:TransferTarget):BinaryStage{return {target:structuredClone(t),chunks:[],length:0,version:crypto.randomUUID(),state:'staging'};}

export class ManagedBinaryStore implements DownloadStage {
 constructor(private readonly owner:string,private readonly requireWorkspace:()=>void,private readonly requireStaging:(t:TransferTarget)=>void,private readonly requireRetired:(t:TransferTarget)=>void){}
 private async access<T>(target:TransferTarget,mode:IDBTransactionMode,fn:(value:StoredStage|undefined,put:(v:StoredStage)=>void)=>T,cleanupOnly=false):Promise<T>{
  this.requireWorkspace();validateTarget(this.owner,target,cleanupOnly);
  const db=await openMarketplaceLibrary();
  try{
   this.requireWorkspace();
   return await new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE),k=key(this.owner,target.sessionId);
    let result:T;let failure:unknown;
    const get=store.get(k);
    get.onsuccess=()=>{
     try{this.requireWorkspace();result=fn(get.result as StoredStage|undefined,v=>{store.put(v,k);});}
     catch(e){failure=e;tx.abort();}
    };
    tx.oncomplete=()=>resolve(result);
    tx.onerror=tx.onabort=()=>reject(failure??tx.error??new Error('Local game storage transaction failed.'));
   });
  }catch(e){throw normalizeStorageError(e,'saving managed games');}
  finally{db.close();}
 }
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
 async readSealed(t:TransferTarget):Promise<Blob>{
  return this.access(t,'readonly',v=>{
   const s=assertRecord(v,t);
   if(s.state!=='sealed'||s.length!==t.runtime.byteLength)throw new Error('Installed game data is unavailable.');
   return new Blob([...s.chunks],{type:'application/octet-stream'});
  });
 }
 /** Called only after a durable SQLite retirement transaction. Tombstone
  * prevents a stale tab or delayed write from recreating canceled bytes.
  */
 async retire(t:TransferTarget):Promise<void>{
  this.requireRetired(t);
  await this.access(t,'readwrite',(v,put)=>{
   this.requireRetired(t);
   if(v&&v.state!=='retired')assertRecord(v,t);
   put({state:'retired'});
  },true);
 }
}
