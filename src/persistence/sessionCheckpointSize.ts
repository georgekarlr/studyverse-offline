// Off-main-thread serialization for detached Session Study checkpoints only.
export function measureCheckpointStateSync(state:unknown):number {
  return new TextEncoder().encode(JSON.stringify({state})).byteLength;
}
export function checkpointBytesWithStateSize(header:object,stateBytes:number):number {
  // Join the two JSON objects exactly, including the separator only when
  // both contain fields. This also handles a state omitted by JSON.stringify.
  const {state:_state,...metadata}=header as Record<string,unknown>;
  const headerBytes=new TextEncoder().encode(JSON.stringify(metadata)).byteLength;
  return headerBytes+(stateBytes>2?stateBytes-2+(headerBytes>2?1:0):0);
}
let worker:Worker|null=null,sequence=0,workerFailed=false,idle:ReturnType<typeof setTimeout>|undefined;
type Job={resolve:(value:number)=>void;fallback:()=>void;timer:ReturnType<typeof setTimeout>};
const pending=new Map<number,Job>();
function stop(){
  clearTimeout(idle);worker?.terminate();worker=null;
  for(const job of pending.values()){clearTimeout(job.timer);job.fallback();}
  pending.clear();
}
function armIdle(){clearTimeout(idle);if(!pending.size)idle=setTimeout(stop,30000);}
export function measureOwnedSessionCheckpointState(state:unknown):Promise<number>{
  if(typeof Worker==='undefined'||workerFailed||pending.size>=2||(typeof document!=='undefined'&&document.hidden))return Promise.resolve().then(()=>measureCheckpointStateSync(state));
  try{
    if(!worker){
      worker=new Worker(new URL('./sessionCheckpointSize.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=event=>{
        const {id,bytes}=event.data??{},job=pending.get(id);if(!job)return;
        pending.delete(id);clearTimeout(job.timer);
        if(Number.isSafeInteger(bytes)&&bytes>=0)job.resolve(bytes);else job.fallback();
        armIdle();
      };
      worker.onerror=()=>{workerFailed=true;stop();};worker.onmessageerror=()=>{workerFailed=true;stop();};
    }
    clearTimeout(idle);
    const target=worker,id=++sequence;
    return new Promise<number>((resolve,reject)=>{
      const fallback=()=>{try{resolve(measureCheckpointStateSync(state));}catch(error){reject(error);}};
      const timer=setTimeout(()=>{workerFailed=true;stop();},1000);
      pending.set(id,{resolve,fallback,timer});
      try{target.postMessage({id,state});}catch{workerFailed=true;stop();}
    });
  }catch{workerFailed=true;return Promise.resolve().then(()=>measureCheckpointStateSync(state));}
}
