import type {StudyQueueItem} from '../../types/study';
const owned=new WeakSet<object>();
export function isImmutableSessionQueue(value:unknown):boolean{return Boolean(value&&typeof value==='object'&&owned.has(value));}
function deepFreeze(value:unknown){
  if(!value||typeof value!=='object'||Object.isFrozen(value))return;
  for(const child of Object.values(value))deepFreeze(child);
  Object.freeze(value);
}
export function immutableSessionQueue(queue:StudyQueueItem[]):StudyQueueItem[]{
  if(owned.has(queue))return queue;
  const copy=structuredClone(queue);deepFreeze(copy);owned.add(copy);return copy;
}
