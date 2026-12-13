import {isImmutableSessionQueue} from '../engine/runtime/immutableSessionQueue';
import {commitSessionRecovery,SessionWriteError,type SessionWriteRequest,type SessionWriteReceipt,type QueueReceipt} from './sessionRecoveryCommit';
import {splitSessionQueues,canReuseSessionQueueOverhead} from './sessionRecoveryQueues';
let worker:Worker|null=null,sequence=0,failed=false,idle:ReturnType<typeof setTimeout>|undefined;
type Job={fallback:()=>void;resolve:(receipt:SessionWriteReceipt)=>void;reject:(error:unknown)=>void;timer:ReturnType<typeof setTimeout>};
const pending=new Map<number,Job>();
function stop(){clearTimeout(idle);worker?.terminate();worker=null;for(const job of pending.values()){clearTimeout(job.timer);job.fallback();}pending.clear();}
function fail(){failed=true;stop();}
function armIdle(){clearTimeout(idle);if(!pending.size)idle=setTimeout(stop,30000);}
let listening=false;
function run(request:SessionWriteRequest):Promise<SessionWriteReceipt>{
  if(typeof Worker==='undefined'||failed||pending.size>=2||(typeof document!=='undefined'&&document.hidden))return commitSessionRecovery(request);
  try{
    if(!worker){
      worker=new Worker(new URL('./sessionRecoveryCommit.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=event=>{
        const {id,receipt,error}=event.data??{},job=pending.get(id);if(!job)return;
        pending.delete(id);clearTimeout(job.timer);
        if(receipt&&Number.isSafeInteger(receipt.revision)&&Number.isFinite(receipt.updatedAt))job.resolve(receipt);
        else if(error){
          if(error.code==='conflict'||error.code==='invalid'||error.code==='missing_queues')job.reject(new SessionWriteError(error.code,error.message,error.actualRevision));
          else if(error.name==='QuotaExceededError'||error.name==='NS_ERROR_DOM_QUOTA_REACHED'){const e=new Error(error.message);e.name=error.name;job.reject(e);}
          else{failed=true;job.fallback();}
        }else job.fallback();
        armIdle();
      };
      worker.onerror=fail;worker.onmessageerror=fail;
      if(!listening&&typeof document!=='undefined'){listening=true;document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});}
    }
    clearTimeout(idle);const target=worker,id=++sequence;
    return new Promise((resolve,reject)=>{
      const fallback=()=>{void commitSessionRecovery(request).then(resolve,reject);};
      // A worker can die after commit but before replying. Retry with the same writeId.
      const timer=setTimeout(fail,5000);pending.set(id,{fallback,resolve,reject,timer});
      try{target.postMessage({id,request});}catch{fail();}
    });
  }catch{failed=true;return commitSessionRecovery(request);}
}
// Only explicitly frozen queue arrays from the trusted round writer are
// eligible for identity-based caching. Mutable or legacy callers send full state.
const cached=new WeakMap<object,WeakMap<object,QueueReceipt>>();
export async function writeOwnedSessionRecovery(input:Omit<SessionWriteRequest,'writeId'|'queue'>):Promise<SessionWriteReceipt>{
  const split=splitSessionQueues(input.state),a=split?.queues.configQueue,b=split?.queues.controllerQueue;
  const stable=Boolean(split&&canReuseSessionQueueOverhead(split.state)&&isImmutableSessionQueue(a)&&isImmutableSessionQueue(b));
  const queue=stable?cached.get(a!)?.get(b!):undefined;
  const writeId=globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2)+'-'+(++sequence);
  const full={...input,writeId};
  let receipt:SessionWriteReceipt;
  if(queue&&split){
    try{receipt=await run({...full,state:split.state,queue});}
    catch(error){if(!(error instanceof SessionWriteError)||error.code!=='missing_queues')throw error;receipt=await run(full);}
  }else receipt=await run(full);
  if(stable&&receipt.queue&&/^[a-f0-9]{64}$/.test(receipt.queue.ref)){
    let byController=cached.get(a!);if(!byController){byController=new WeakMap();cached.set(a!,byController);}byController.set(b!,receipt.queue);
  }
  return receipt;
}
