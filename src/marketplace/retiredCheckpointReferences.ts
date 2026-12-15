/** Only inspect known host checkpoint fields, never arbitrary guest save data.
 * A retired generation invalidates a pinned run, including mixed study queues. */
export function referencesRetiredGeneration(value:unknown,retired:ReadonlySet<string>):boolean{
 const object=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
 const retiredId=(v:unknown)=>typeof v==='string'&&retired.has(v);
 const s=object(value);if(!s)return false;
 const config=object(s.config),controller=object(s.controllerSnapshot);
 const pinned=object(s.pinnedModules),single=object(s.pinnedModule);
 if(retiredId(s.moduleId)||retiredId(single?.moduleId)||retiredId(config?.sessionModuleId))return true;
 if(pinned&&Object.keys(pinned).some(retiredId))return true;
 return [s.queue,s.initialQueue,s.reviewQueue,config?.queue,controller?.queue].some(q=>
  Array.isArray(q)&&q.some(item=>retiredId(object(item)?.moduleId)));
}
