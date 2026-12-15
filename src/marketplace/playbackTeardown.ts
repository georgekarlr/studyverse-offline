import {createContext,useContext,useLayoutEffect} from 'react';
import type {LaunchGenerationCoordinator} from '../engine/runtime/launchGeneration';

/** Per-acquired-playback-lease teardown barrier. No global registry, no
 * timeout that releases a lease while accepted work is still outstanding.
 * Coordinators keep their own generation and LIFO disposal semantics. */
export interface ManagedPlaybackTeardown {
 readonly closed:boolean;
 register(coordinator:LaunchGenerationCoordinator):()=>void;
 track<T>(work:Promise<T>):Promise<T>;
 close():Promise<void>;
}
export function createManagedPlaybackTeardown():ManagedPlaybackTeardown{
 const coordinators=new Set<LaunchGenerationCoordinator>();
 const pending=new Set<Promise<void>>();
 let closed=false,drain:Promise<void>|undefined;
 function track<T>(work:Promise<T>):Promise<T>{
  const task=Promise.resolve(work).then(()=>{},()=>{});
  pending.add(task);
  void task.then(()=>pending.delete(task));
  return work;
 }
 function dispose(coordinator:LaunchGenerationCoordinator){
  track(coordinator.disposeAll());
 }
 return {
  get closed(){return closed;},
  register(coordinator){
   if(closed){dispose(coordinator);return ()=>{};}
   coordinators.add(coordinator);
   return ()=>{
    if(coordinators.delete(coordinator))dispose(coordinator);
   };
  },
  track,
  close(){
   if(drain)return drain;
   closed=true;
   // Abort synchronously before waiting for already accepted setup/cleanup.
   for(const coordinator of coordinators)dispose(coordinator);
   coordinators.clear();
   drain=(async()=>{
    while(pending.size)await Promise.all([...pending]);
   })();
   return drain;
  },
 };
}
export const ManagedPlaybackTeardownContext=createContext<ManagedPlaybackTeardown|null>(null);
export function useManagedPlaybackScope(){return useContext(ManagedPlaybackTeardownContext);}
export function trackPlaybackWork<T>(scope:ManagedPlaybackTeardown|null,work:Promise<T>):Promise<T>{
 return scope?scope.track(work):work;
}

/** Registered before the caller's launch effect. Ordinary players have no
 * scope and retain the original lifecycle. Keep pending disposal tracked even
 * when a child unmounts before the parent lease boundary. */
export function useManagedPlaybackTeardown(coordinator:LaunchGenerationCoordinator):ManagedPlaybackTeardown|null{
 const scope=useContext(ManagedPlaybackTeardownContext);
 useLayoutEffect(()=>scope?.register(coordinator),[scope,coordinator]);
 return scope;
}
