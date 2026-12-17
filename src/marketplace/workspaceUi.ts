import {useEffect,useState} from 'react';
import type {StudyRepository} from '../persistence/repository';
import {getAppLifecycleCoordinator} from '../runtime/lifecycleCoordinator';

/** A same-owner repository replacement is still a different local workspace.
 * Remount operation state rather than reactivating old async closures. */
export function useMarketplaceWorkspaceKey(repo:StudyRepository|undefined,owner:string|undefined,scope:string):number{
 const [identity,setIdentity]=useState(()=>({repo,owner,scope,epoch:0}));
 if(identity.repo===repo&&identity.owner===owner&&identity.scope===scope)return identity.epoch;
 const next={repo,owner,scope,epoch:identity.epoch+1};
 setIdentity(next);
 return next.epoch;
}

/** Browser connectivity is a hint only; the existing authenticated API
 * remains authoritative. The library refreshes on entry and reconnect without polling. */
export function useMarketplaceConnection():boolean{
 const [online,setOnline]=useState(()=>getAppLifecycleCoordinator().getSnapshot().online);
 useEffect(()=>{
  const lifecycle=getAppLifecycleCoordinator();
  const unsubscribe=lifecycle.subscribeState(snapshot=>setOnline(snapshot.online));
  setOnline(lifecycle.getSnapshot().online);
  return unsubscribe;
 },[]);
 return online;
}
