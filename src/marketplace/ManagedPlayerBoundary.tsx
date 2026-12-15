import {useEffect,useState,type ComponentProps,type ReactNode} from 'react';
import {PracticePlayerView} from '../components/player/PracticePlayerView';
import {AdventurePlayView} from '../components/player/AdventurePlayView';
import {IndependentPlayView} from '../components/player/IndependentPlayView';
import type {StudyRepository} from '../persistence/repository';
import {collectCheckpointModuleIds} from './retiredCheckpointReferences';
import {marketplaceUiEnabled} from './releasePolicy';
import {acquireManagedPlayback} from './lifecycleLock';
import {createManagedPlaybackTeardown,ManagedPlaybackTeardownContext,type ManagedPlaybackTeardown} from './playbackTeardown';
import {assertExistingAccountAccess} from './launch';
import {getAppLifecycleCoordinator} from '../runtime/lifecycleCoordinator';

type Props={repo:StudyRepository;owner:string;moduleIds:readonly string[];onExit:()=>void;children:ReactNode};
type State={key:string;repo:StudyRepository;error:string|null;teardown?:ManagedPlaybackTeardown};

/** Account-wide shared playback lease for the mounted run. A separate
 * exclusive mutation lease rejects concurrent install/replace/uninstall.
 * No locks are acquired by ordinary local-only runs; no network polling.
 */
function ManagedPlayerBoundary(props:Props){
 const ids=[...new Set(props.moduleIds.filter(id=>props.repo.isProtectedGameModule(id)))].sort();
 if(!ids.length)return <>{props.children}</>;
 const scope=JSON.stringify([props.owner,ids]);
 // A different scope remounts the lease owner. Returning to an earlier
 // scope cannot reuse its former ready state while acquiring a new lease.
 return <ManagedLeaseBoundary key={scope} {...props} moduleIds={ids} scope={scope}/>;
}
function ManagedLeaseBoundary({repo,owner,moduleIds:ids,onExit,children,scope:key}:Props&{scope:string}){
 const [state,setState]=useState<State|null>(null);
 useEffect(()=>{
  setState(null);
  const controller=new AbortController();
  // Acquisition abort is separate from runtime cancellation: after acquiring
  // the lease only the teardown barrier may release it.
  const acquisition=new AbortController();
  const teardown=createManagedPlaybackTeardown();
  let release:(()=>void)|undefined,unsubscribe:(()=>void)|undefined;
  let checking=false,failed=false,pending=false;
  const closeLease=()=>{
   controller.abort();unsubscribe?.();
   if(!release)acquisition.abort();
   else void teardown.close().then(release);
  };
  void (async()=>{
   if(!marketplaceUiEnabled())throw new Error('The game marketplace is not available.');
   release=await acquireManagedPlayback(owner,acquisition.signal);
   if(controller.signal.aborted){release();return;}
   const access=await assertExistingAccountAccess(owner);
   if(controller.signal.aborted)return;
   async function check(){
    await assertExistingAccountAccess(owner,access);
    if(controller.signal.aborted)return;
    await repo.assertManagedWorkspaceDurable(owner);
    if(controller.signal.aborted)return;
    const authorized=new Set(repo.listAuthorizedManagedSelections(owner).map(m=>m.id));
    if(ids.some(id=>!authorized.has(id)))throw new Error('A selected managed game is no longer authorized or installed.');
   }
   // Register before initial validation; a resume during an in-flight
   // check is coalesced into another check instead of silently dropped.
   const drain=async()=>{
    if(checking||failed||controller.signal.aborted)return;
    checking=true;
    try{
     do{pending=false;await check();}while(pending&&!controller.signal.aborted);
     if(!controller.signal.aborted&&!teardown.closed)setState({key,repo,error:null,teardown});
    }catch(error){
     if(controller.signal.aborted)return;
     failed=true;
     void teardown.close();
     setState({key,repo,error:'Managed game access or local installation changed. Return to the library and reopen the game.'});
    }finally{checking=false;}
   };
   unsubscribe=getAppLifecycleCoordinator().onResume(()=>{pending=true;void drain();});
   await drain();
  })().catch(error=>{
   if(!controller.signal.aborted){
    if(release)void teardown.close().then(release);
    setState({key,repo,error:error instanceof Error?error.message:'Unable to protect this managed run.'});
   }
  });
  return closeLease;
 },[key,repo,owner]);
 const current=state?.key===key&&state.repo===repo?state:null;
 if(current&&!current.error&&current.teardown&&!current.teardown.closed)
  return <ManagedPlaybackTeardownContext.Provider value={current.teardown}>{children}</ManagedPlaybackTeardownContext.Provider>;
 return <section className="holo-card mx-auto max-w-xl rounded-2xl p-5 space-y-3">
  <h2 className="font-semibold">{current?.error?'Unable to open managed game':'Preparing managed run…'}</h2>
  <p role={current?.error?'alert':'status'} className="text-sm">{current?.error??'Checking the installation and coordinating local storage.'}</p>
  <button type="button" className="holo-btn-secondary rounded-xl px-3 py-2 text-sm" onClick={onExit}>Return to library</button>
 </section>;
}
export function ManagedPracticePlayerView(props:ComponentProps<typeof PracticePlayerView>){
 const ids=[...collectCheckpointModuleIds(props.config),
  ...collectCheckpointModuleIds(props.initialStandardCheckpoint?.state),
  ...collectCheckpointModuleIds(props.initialSessionCheckpoint?.state)];
 return <ManagedPlayerBoundary repo={props.repo} owner={props.owner} moduleIds={ids} onExit={props.onExit}><PracticePlayerView {...props}/></ManagedPlayerBoundary>;
}
export function ManagedAdventurePlayView(props:ComponentProps<typeof AdventurePlayView>){
 return <ManagedPlayerBoundary repo={props.repo} owner={props.owner} moduleIds={[props.module.id,...collectCheckpointModuleIds(props.initialCheckpoint?.state)]} onExit={props.onExit}><AdventurePlayView {...props}/></ManagedPlayerBoundary>;
}
export function ManagedIndependentPlayView(props:ComponentProps<typeof IndependentPlayView>){
 return <ManagedPlayerBoundary repo={props.repo} owner={props.owner} moduleIds={[props.module.id,...collectCheckpointModuleIds(props.initialCheckpoint?.state)]} onExit={props.onExit}><IndependentPlayView {...props}/></ManagedPlayerBoundary>;
}
