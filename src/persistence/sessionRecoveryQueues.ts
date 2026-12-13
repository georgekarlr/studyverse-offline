// Storage-only format; callers always see the original hydrated checkpoint.
type RecordValue=Record<string,unknown>;
const record=(v:unknown):v is RecordValue=>Boolean(v&&typeof v==='object'&&!Array.isArray(v));
export const sessionQueueKey=(key:string)=>'::session-queues::'+key;
export interface SessionQueueBundle {configQueue:unknown[];controllerQueue:unknown[]}
export interface StoredSessionQueues extends SessionQueueBundle {key:string;checkpointKey:string;ref:string}
export function splitSessionQueues(state:unknown):{state:RecordValue;queues:SessionQueueBundle}|null{
  if(!record(state)||!record(state.config)||!record(state.controllerSnapshot))return null;
  const {queue:configQueue,...config}=state.config;
  const {queue:controllerQueue,...controllerSnapshot}=state.controllerSnapshot;
  if(!Array.isArray(configQueue)||!Array.isArray(controllerQueue))return null;
  return {state:{...state,config,controllerSnapshot},queues:{configQueue,controllerQueue}};
}
export async function digestSessionQueues(queues:SessionQueueBundle):Promise<string|null>{
  // Fail closed to writing the whole sidecar again if hashing is unavailable.
  if(!globalThis.crypto?.subtle)return null;
  try{
    const bytes=new TextEncoder().encode(JSON.stringify(queues));
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  }catch{return null;}
}
export function restoreSessionQueues(state:unknown,raw:unknown,key:string,ref:string):RecordValue{
  if(!record(state)||!record(state.config)||!record(state.controllerSnapshot)||
     Object.hasOwn(state.config,'queue')||Object.hasOwn(state.controllerSnapshot,'queue')||
     !record(raw)||raw.key!==sessionQueueKey(key)||raw.checkpointKey!==key||raw.ref!==ref||
     !Array.isArray(raw.configQueue)||!Array.isArray(raw.controllerQueue))throw Error('Saved session queue data is missing or invalid. The checkpoint has been retained.');
  return {...state,config:{...state.config,queue:raw.configQueue},controllerSnapshot:{...state.controllerSnapshot,queue:raw.controllerQueue}};
}

/** Compact objects must have at least one serialized field alongside each queue.
 * This keeps the queue property separators included in the cached size exact. */
export function canReuseSessionQueueOverhead(state:unknown):boolean{
  if(!record(state)||!record(state.config)||!record(state.controllerSnapshot))return false;
  const valid=(v:RecordValue)=>!Object.hasOwn(v,'queue')&&Object.values(v).some(x=>x!==undefined&&typeof x!=='function'&&typeof x!=='symbol');
  return valid(state.config)&&valid(state.controllerSnapshot);
}
