import type {RecoveryCheckpoint} from './recoveryStore';
import {checkpointBytesWithStateSize,measureCheckpointStateSync} from './sessionCheckpointSize';
import {digestSessionQueues,sessionQueueKey,splitSessionQueues,canReuseSessionQueueOverhead,type StoredSessionQueues} from './sessionRecoveryQueues';

export const SESSION_RECOVERY_DB='studyverse_recovery_v1';
export const SESSION_RECOVERY_STORE='checkpoints';
const LIMIT=10*1024*1024;
export interface QueueReceipt {ref:string;overhead:number}
export type SessionWriteRequest={
  key:string;ownerId:string;activityId:string;schemaVersion:number;expectedRevision:number;
  writeId:string;state:unknown;queue?:QueueReceipt;
};
export type SessionWriteReceipt={revision:number;updatedAt:number;queue:QueueReceipt|null};
type Row=RecoveryCheckpoint<unknown>&{key:string;sessionQueueRef?:string;sessionWriteId?:string;sessionQueueOverhead?:number};
export class SessionWriteError extends Error {
  constructor(readonly code:'conflict'|'invalid'|'missing_queues',message:string,readonly actualRevision?:number){super(message);this.name='SessionWriteError';}
}
const invalid=(message:string)=>new SessionWriteError('invalid',message);
function openDb():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(SESSION_RECOVERY_DB,1);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(SESSION_RECOVERY_STORE)){const store=db.createObjectStore(SESSION_RECOVERY_STORE,{keyPath:'key'});store.createIndex('ownerId','ownerId',{unique:false});store.createIndex('updatedAt','updatedAt',{unique:false});}};
    req.onerror=()=>reject(req.error??Error('Unable to open recovery database.'));
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
  });
}
function readFloor(raw:unknown,key:string):number{
  if(raw===undefined)return 0;
  const row=raw as {key?:unknown;floor?:unknown}|null;
  if(!row||row.key!=='::revision-floor::'+key||typeof row.floor!=='number'||!Number.isSafeInteger(row.floor)||row.floor<1)throw invalid('Recovery revision metadata is invalid.');
  return row.floor;
}
function checkedRow(raw:unknown,request:SessionWriteRequest):Row|undefined{
  if(raw===undefined)return undefined;
  const r=raw as Row|null;
  if(!r||typeof r!=='object'||r.key!==request.key||r.checkpointId!==request.key||r.ownerId!==request.ownerId||r.activityId!==request.activityId||r.activityType!=='session_study'||!Number.isSafeInteger(r.revision)||r.revision<1||!Number.isSafeInteger(r.schemaVersion)||r.schemaVersion<1||!Number.isFinite(r.updatedAt)||!('state' in r))throw invalid('The existing recovery checkpoint is invalid and has been retained.');
  return r;
}
/** Both worker and fallback execute the same transaction and revision fence. */
export async function commitSessionRecovery(request:SessionWriteRequest):Promise<SessionWriteReceipt>{
  if(request.key!==request.ownerId+'::session_study::'+request.activityId||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<0||!Number.isSafeInteger(request.schemaVersion)||request.schemaVersion<1)throw invalid('Recovery checkpoint header is invalid.');
  const split=request.queue?null:splitSessionQueues(request.state);
  let receipt=request.queue??null;
  let compact=split?.state??request.state;
  let fullBytes:number;
  if(request.queue){
    if(!/^[a-f0-9]{64}$/.test(request.queue.ref)||!Number.isSafeInteger(request.queue.overhead)||request.queue.overhead<0||!canReuseSessionQueueOverhead(request.state))throw invalid('Invalid immutable queue reference.');
    fullBytes=measureCheckpointStateSync(compact)+request.queue.overhead;
  }else{
    fullBytes=measureCheckpointStateSync(request.state);
    if(split){
      const digest=await digestSessionQueues(split.queues);
      receipt={ref:digest??'write-'+request.writeId,overhead:fullBytes-measureCheckpointStateSync(compact)};
    }
  }
  if(fullBytes>LIMIT)throw invalid('Draft checkpoint exceeds the 10 MiB metadata limit. Large binary files are stored separately.');
  const db=await openDb();
  try{return await new Promise<SessionWriteReceipt>((resolve,reject)=>{
    const tx=db.transaction(SESSION_RECOVERY_STORE,'readwrite'),store=tx.objectStore(SESSION_RECOVERY_STORE);
    const get=store.get(request.key),floor=store.get('::revision-floor::'+request.key),side=receipt?store.getKey(sessionQueueKey(request.key)):null;
    let failure:unknown,result:SessionWriteReceipt|undefined,handled=false;
    function read(){
      if(handled||get.readyState!=='done'||floor.readyState!=='done'||(side&&side.readyState!=='done'))return;
      handled=true;
      try{
        const existing=checkedRow(get.result,request),high=readFloor(floor.result,request.key),current=existing?.revision??0;
        if(existing&&current<=high)throw invalid('A previous application version reused a discarded recovery revision. The saved data has been retained.');
        // A lost worker reply may be retried, but an accepted write is never applied twice.
        if(existing?.sessionWriteId===request.writeId&&(!receipt||(existing.sessionQueueRef===receipt.ref&&side?.result!==undefined))){
          result={revision:current,updatedAt:existing.updatedAt,queue:receipt};return;
        }
        if(current!==request.expectedRevision)throw new SessionWriteError('conflict','This draft or session was updated in another view or tab. Choose whether to recover or discard.',current);
        const revision=Math.max(current,high)+1;
        if(!Number.isSafeInteger(revision))throw invalid('Recovery revision limit reached.');
        const updatedAt=Date.now(),row:Row={key:request.key,checkpointId:request.key,ownerId:request.ownerId,activityId:request.activityId,activityType:'session_study',schemaVersion:request.schemaVersion,revision,updatedAt,state:request.state};
        if(checkpointBytesWithStateSize(row,fullBytes)>LIMIT)throw invalid('Draft checkpoint exceeds the 10 MiB metadata limit. Large binary files are stored separately.');
        if(receipt){
          const reusable=existing?.sessionQueueRef===receipt.ref&&existing.sessionQueueOverhead===receipt.overhead&&side?.result!==undefined;
          if(!reusable){
            if(!split)throw new SessionWriteError('missing_queues','The saved queue reference needs a complete snapshot.');
            const queues:StoredSessionQueues={key:sessionQueueKey(request.key),checkpointKey:request.key,ref:receipt.ref,...split.queues};
            store.put(queues);
          }
          store.put({...row,state:compact,sessionQueueRef:receipt.ref,sessionQueueOverhead:receipt.overhead,sessionWriteId:request.writeId});
        }else{
          store.delete(sessionQueueKey(request.key));store.put({...row,sessionWriteId:request.writeId});
        }
        result={revision,updatedAt,queue:receipt};
      }catch(error){failure=error;tx.abort();}
    }
    get.onsuccess=read;floor.onsuccess=read;if(side)side.onsuccess=read;
    tx.oncomplete=()=>result?resolve(result):reject(failure??Error('Failed to commit recovery checkpoint.'));
    tx.onabort=()=>reject(failure??tx.error??Error('Failed to save recovery checkpoint.'));
  });}finally{db.close();}
}
