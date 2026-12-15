import {useEffect,useState,type ComponentProps,type ReactNode} from 'react';
import {PracticePlayerView} from '../components/player/PracticePlayerView';
import {AdventurePlayView} from '../components/player/AdventurePlayView';
import {IndependentPlayView} from '../components/player/IndependentPlayView';
import type {StudyRepository} from '../persistence/repository';
import {isReservedMarketplaceModuleId} from './managedLifecycle';
import {marketplaceUiEnabled} from './releasePolicy';
import {acquireManagedPlayback} from './lifecycleLock';
import {assertExistingAccountAccess} from './launch';
import {getAppLifecycleCoordinator} from '../runtime/lifecycleCoordinator';

type Props={repo:StudyRepository;owner:string;moduleIds:readonly string[];onExit:()=>void;children:ReactNode};
type State={key:string;repo:StudyRepository;error:string|null};

/** Account-wide shared playback lease for the mounted run. A separate
 * exclusive mutation lease rejects concurrent install/replace/uninstall.
 * No locks are acquired by ordinary local-only runs; no network polling.
 */
function ManagedPlayerBoundary({repo,owner,moduleIds,onExit,children}:Props){
 const ids=[...new Set(moduleIds.filter(isReservedMarketplaceModuleId))].sort();
 const key=ids.length?JSON.stringify([owner,ids]):'';
 const [state,setState]=useState<State|null>(null);
 useEffect(()=>{
  if(!key)return;
  const controller=new AbortController();
  let release:(()=>void)|undefined,unsubscribe:(()=>void)|undefined;
  let checking=false,failed=false;
  void (async()=>{
   if(!marketplaceUiEnabled())throw new Error('The game marketplace is not available.');
   release=await acquireManagedPlayback(owner,controller.signal);
   if(controller.signal.aborted){release();return;}
   const access=await assertExistingAccountAccess(owner);
   async function check(){
    await assertExistingAccountAccess(owner,access);
    await repo.assertManagedWorkspaceDurable(owner);
    const authorized=new Set(repo.listAuthorizedManagedSelections(owner).map(m=>m.id));
    if(ids.some(id=>!authorized.has(id)))throw new Error('A selected managed game is no longer authorized or installed.');
   }
   await check();
   if(controller.signal.aborted)return;
   // Reuse the existing app lifecycle; no network polling or new expiry timer.
   // On failure unmount the player, keeping the playback lease until exit.
   unsubscribe=getAppLifecycleCoordinator().onResume(()=>{
    if(checking||failed||controller.signal.aborted)return;
    checking=true;
    void check().catch(()=>{
     if(controller.signal.aborted)return;
     failed=true;
     setState({key,repo,error:'Managed game access or local installation changed. Return to the library and reopen the game.'});
    }).finally(()=>{checking=false;});
   });
   setState({key,repo,error:null});
  })().catch(error=>{
   release?.();
   if(!controller.signal.aborted)setState({key,repo,error:error instanceof Error?error.message:'Unable to protect this managed run.'});
  });
  return()=>{controller.abort();unsubscribe?.();release?.();};
 },[key,repo,owner]);
 if(!key)return <>{children}</>;
 const current=state?.key===key&&state.repo===repo?state:null;
 if(current&&!current.error)return <>{children}</>;
 return <section className="holo-card mx-auto max-w-xl rounded-2xl p-5 space-y-3">
  <h2 className="font-semibold">{current?.error?'Unable to open managed game':'Preparing managed run…'}</h2>
  <p role={current?.error?'alert':'status'} className="text-sm">{current?.error??'Checking the installation and coordinating local storage.'}</p>
  <button type="button" className="holo-btn-secondary rounded-xl px-3 py-2 text-sm" onClick={onExit}>Return to library</button>
 </section>;
}
export function ManagedPracticePlayerView(props:ComponentProps<typeof PracticePlayerView>){
 const ids=[...props.config.queue.map(q=>q.moduleId)];
 if(props.config.sessionModuleId)ids.push(props.config.sessionModuleId);
 const standard=props.initialStandardCheckpoint?.state;
 if(standard){
  ids.push(...standard.queue.map(q=>q.moduleId),...standard.initialQueue.map(q=>q.moduleId),...standard.reviewQueue.map(q=>q.moduleId),...Object.keys(standard.pinnedModules));
 }
 if(props.initialSessionCheckpoint)ids.push(props.initialSessionCheckpoint.state.moduleId);
 return <ManagedPlayerBoundary repo={props.repo} owner={props.owner} moduleIds={ids} onExit={props.onExit}><PracticePlayerView {...props}/></ManagedPlayerBoundary>;
}
export function ManagedAdventurePlayView(props:ComponentProps<typeof AdventurePlayView>){
 return <ManagedPlayerBoundary repo={props.repo} owner={props.owner} moduleIds={[props.module.id]} onExit={props.onExit}><AdventurePlayView {...props}/></ManagedPlayerBoundary>;
}
export function ManagedIndependentPlayView(props:ComponentProps<typeof IndependentPlayView>){
 return <ManagedPlayerBoundary repo={props.repo} owner={props.owner} moduleIds={[props.module.id]} onExit={props.onExit}><IndependentPlayView {...props}/></ManagedPlayerBoundary>;
}
