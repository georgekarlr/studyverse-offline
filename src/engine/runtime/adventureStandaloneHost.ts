import {installStandalonePresentation} from './standalonePresentation';
import { ADVENTURE_PROTOCOL_VERSION } from './adventureProtocol';
import {mountPreparedAdventureSandbox,type MountedAdventureSandbox} from './preparedAdventureSandbox';
import {instantiateAdventureGuest,type AdventureStandaloneConfig} from './adventureRunnableContract';
import {InMemoryGameSaveStore,InMemoryActivityReceiptStore} from '../../persistence/inMemoryGameSaveStore';
import type {PublicAdventureState} from './adventureProtocol';
import type {AnswerCheckMode} from '../../types/study';
import {createLaunchGenerationCoordinator} from './launchGeneration';
import {sanitizePlayerRuntimeMessage} from './graphicsDiagnostics';

/** Trusted sample host. No account, storage, or real library dependency. */
export function startStandaloneAdventure(){
  const menu=installStandalonePresentation();
  const config=JSON.parse(document.getElementById('sv-adventure-config')!.textContent!) as AdventureStandaloneConfig;
  const byId=<T extends HTMLElement>(id:string)=>document.getElementById('sv-adv-'+id) as T;
  const stage=byId('stage'),status=byId('status'),feedback=byId('feedback'),review=byId('review'),mode=byId<HTMLSelectElement>('mode');
  const buttons=Object.fromEntries(['activity','approve','decline','previous','next','edit','review-button','claim','cancel','save','continue','reset'].map(key=>[key,byId<HTMLButtonElement>(key)]));
  const scope={moduleId:'adventure-preview',integrationType:'study_adventure' as const};
  let saves=new InMemoryGameSaveStore(),receipts=new InMemoryActivityReceiptStore();
  let runtime:MountedAdventureSandbox|null=null,state:PublicAdventureState|null=null,active=false,busy=false;
  const launches=createLaunchGenerationCoordinator();
  function refresh(){
    const phase=state?.phase,act=state?.activity;
    for(const b of Object.values(buttons))b.disabled=true;
    buttons.continue.disabled=busy;buttons.reset.disabled=busy;mode.disabled=busy;
    if(!active||busy)return;
    buttons.activity.disabled=phase!=='world';buttons.save.disabled=phase!=='world';
    buttons.approve.disabled=buttons.decline.disabled=phase!=='activity_requested';
    buttons.previous.disabled=phase!=='activity_active'||!act||act.currentIndex===0;
    buttons.next.disabled=phase!=='activity_active'||!act||act.currentIndex+1===act.total;
    buttons.edit.disabled=phase!=='activity_active'||!act?.answer||act.editing;
    buttons['review-button'].disabled=phase!=='activity_active'||!act?.answeredCount;
    buttons.claim.disabled=phase!=='review_pending'&&phase!=='completion_saving';
    buttons.cancel.disabled=phase!=='activity_active'&&phase!=='review_pending';
  }
  function update(s:PublicAdventureState){
    const before=state;
    state=s;status.textContent='World · '+s.phase.replaceAll('_',' ')+' · Save '+(s.saveRevision??'New')+' · '+s.saveStatus+' · Rewards pending: '+s.pendingReceipts.length+(s.activity?' · Item '+(s.activity.currentIndex+1)+' of '+s.activity.total:'');
    feedback.textContent=s.saveError??s.activity?.feedback?.feedback??'';
    review.replaceChildren();
    if(s.phase==='review_pending'||s.phase==='completion_saving'){
      for(const attempt of runtime?.getActiveActivityEvaluationPreview()??[]){
        const row=document.createElement('p');row.textContent=attempt.itemType.replaceAll('_',' ')+': '+(attempt.isCompletionOnly?'Reviewed':Math.round(attempt.score*100)+'%');review.append(row);
      }
    }
    refresh();
    if(s.phase!==before?.phase&&(s.phase==='activity_requested'||s.phase==='review_pending'||s.phase==='completion_saving'))menu.open();
    else if(s.activity?.feedback&&before?.activity&&before.activity.currentIndex===s.activity.currentIndex&&(!before.activity.answer||before.activity.editing)&&!s.activity.editing)menu.open();
  }
  async function start(reset=false){
    menu.close();busy=true;active=false;const handle=launches.beginLaunch();refresh();
    try{
      await handle.previousDisposed;
      if(!handle.isCurrent())return;
      runtime=null;state=null;
      if(reset){saves=new InMemoryGameSaveStore();receipts=new InMemoryActivityReceiptStore();}
      saves.registerModule(scope.moduleId,scope.integrationType,config.manifest.state_version,null);
      const saved=await saves.read(scope);
      if(!handle.isCurrent())return;
      const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      const mounted=mountPreparedAdventureSandbox(stage,{srcdoc:instantiateAdventureGuest(config.guestDocument,token),token,savePort:saves,
        adventure:{moduleId:scope.moduleId,moduleName:config.manifest.name,checkMode:mode.value as AnswerCheckMode,supportedTypes:config.manifest.supported_types,stateVersion:config.manifest.state_version,resumedFromSave:!!saved,initialSavedState:saved?.state??null,initialSaveRevision:saved?.revision??null,pendingReceipts:receipts.listPendingReceipts(scope.moduleId),availableQueue:config.queue},
        onState:s=>{if(handle.isCurrent())update(s);},onStarted:()=>{if(handle.isCurrent()){active=true;refresh();}},
        onCancelRequested:()=>runtime?.cancelActivity(),
        onExitRequested:()=>runtime?.cancelExitConfirm(),
        onAckReceipt:async id=>Boolean(await receipts.acknowledgeReceipt(scope.moduleId,id)),
        onError:e=>{if(handle.isCurrent()){active=false;feedback.textContent=sanitizePlayerRuntimeMessage(e);refresh();menu.open();}}
      });
      const disconnect=menu.bind(mounted.frame,token,ADVENTURE_PROTOCOL_VERSION);
      handle.onCleanup(async()=>{disconnect();if(runtime===mounted)runtime=null;await mounted.dispose();});
      if(!handle.isCurrent()){await handle.dispose();return;}
      runtime=mounted;
    }catch(e){if(handle.isCurrent()){feedback.textContent=sanitizePlayerRuntimeMessage(e instanceof Error?e.message:String(e));menu.open();}}
    finally{if(handle.isCurrent()){busy=false;refresh();}}
  }
  buttons.activity.onclick=()=>{menu.close();runtime?.requestHostActivity();};
  buttons.approve.onclick=()=>{menu.close();runtime?.approveActivityRequest();};buttons.decline.onclick=()=>{menu.close();runtime?.declineActivityRequest();};
  buttons.previous.onclick=()=>{menu.close();runtime?.navigateActivity((state?.activity?.currentIndex??0)-1);};
  buttons.next.onclick=()=>{menu.close();runtime?.navigateActivity((state?.activity?.currentIndex??0)+1);};
  buttons.edit.onclick=()=>{menu.close();runtime?.reopenActivityAnswer();};buttons['review-button'].onclick=()=>runtime?.finishHostActivityToReview();
  buttons.cancel.onclick=()=>{menu.close();runtime?.cancelActivity();};
  buttons.claim.onclick=async()=>{
    if(busy||!runtime)return;const sb=runtime,snapshot=sb.confirmFinishActivity();if(!snapshot)return;
    busy=true;refresh();try{
      const receipt=await receipts.recordCompletion(snapshot);
      sb.applyCompletionCommitted(receipt);feedback.textContent='Sample reward recorded · '+receipt.summary.completionUnits+' completion units · '+receipt.summary.gradedUnits+' graded units.';
    }catch(e){feedback.textContent=e instanceof Error?e.message:String(e);}finally{busy=false;refresh();}
  };
  buttons.save.onclick=async()=>{if(busy||!runtime)return;busy=true;refresh();try{const result=await runtime.saveNow();feedback.textContent=result.ok?'Sample checkpoint saved.':result.error;}catch(e){feedback.textContent=String(e);}finally{busy=false;refresh();}};
  buttons.continue.onclick=()=>{if(window.confirm('Reload the last sample checkpoint?'))void start();};
  buttons.reset.onclick=()=>{if(window.confirm('Reset this disposable sample world?'))void start(true);};
  mode.onchange=()=>{void start();};
  const onPageHide=(event:PageTransitionEvent)=>{if(event.persisted)return;window.removeEventListener('pagehide',onPageHide);void launches.disposeAll();};
  window.addEventListener('pagehide',onPageHide);
  void start();
}
