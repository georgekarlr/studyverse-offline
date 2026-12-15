/** Inspect only known host checkpoint/config fields, never arbitrary guest
 * save data. Share the same reference set between lease, recovery and cleanup. */
export function collectCheckpointModuleIds(value:unknown):string[]{
 const object=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
 const ids=new Set<string>();
 const add=(v:unknown)=>{if(typeof v==='string'&&v)ids.add(v);};
 const s=object(value);if(!s)return [];
 const config=object(s.config),controller=object(s.controllerSnapshot);
 const pinned=object(s.pinnedModules),single=object(s.pinnedModule);
 add(s.moduleId);add(s.sessionModuleId);add(single?.moduleId);
 add(config?.moduleId);add(config?.sessionModuleId);
 if(pinned)for(const [id,revision] of Object.entries(pinned)){add(id);add(object(revision)?.moduleId);}
 for(const q of [s.queue,s.initialQueue,s.reviewQueue,config?.queue,controller?.queue]){
  if(Array.isArray(q))for(const item of q)add(object(item)?.moduleId);
 }
 return [...ids];
}

export function referencesRetiredGeneration(value:unknown,retired:ReadonlySet<string>):boolean{
 return collectCheckpointModuleIds(value).some(id=>retired.has(id));
}
