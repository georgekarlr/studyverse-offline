import {installStandalonePresentation} from './standalonePresentation';
import {mountPreparedSessionSandbox,type MountedSessionSandbox} from './preparedSessionSandbox';
import {instantiateSessionGuest,type SessionStandaloneConfig} from './sessionRunnableContract';
import {getStandaloneSessionModeOptions,resolveStandaloneSessionLaunchMode} from './sessionCompatibility';
import {buildSessionReviewPresentation} from '../sessionReviewModel';
import type {PublicSessionState,SessionCompletion} from './sessionController';
import {SESSION_DEFEAT_TITLE,SESSION_DEFEAT_MESSAGE} from './sessionDefeatPresentation';
import {createLaunchGenerationCoordinator} from './launchGeneration';
import {sanitizePlayerRuntimeMessage} from './graphicsDiagnostics';

/** This entry is compiled from trusted app code. It never executes the
 * embedded guest source in its own document or reads a user's library. */
export function startStandaloneSession(){
  const menu=installStandalonePresentation();
  const config=JSON.parse(document.getElementById('sv-session-config')!.textContent!) as SessionStandaloneConfig;
  const byId=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
  const host=byId<HTMLDivElement>('sv-session-stage'),progress=byId<HTMLParagraphElement>('sv-session-progress'),feedback=byId<HTMLParagraphElement>('sv-session-feedback'),review=byId<HTMLDivElement>('sv-session-review');
  const mode=byId<HTMLSelectElement>('sv-session-mode'),prev=byId<HTMLButtonElement>('sv-session-prev'),next=byId<HTMLButtonElement>('sv-session-next'),edit=byId<HTMLButtonElement>('sv-session-edit'),finish=byId<HTMLButtonElement>('sv-session-finish'),again=byId<HTMLButtonElement>('sv-session-again');
  const confirmation=byId<HTMLDivElement>('sv-session-confirm'),confirmText=byId<HTMLParagraphElement>('sv-session-confirm-text'),yes=byId<HTMLButtonElement>('sv-session-confirm-yes'),no=byId<HTMLButtonElement>('sv-session-confirm-no');
  // A dedicated trusted modal keeps defeat separate from voluntary replay.
  const defeatDialog=document.createElement('dialog');defeatDialog.id='sv-session-defeat';
  defeatDialog.setAttribute('aria-labelledby','sv-session-defeat-title');defeatDialog.setAttribute('aria-describedby','sv-session-defeat-message');
  const defeatTitle=document.createElement('h2');defeatTitle.id='sv-session-defeat-title';defeatTitle.textContent=SESSION_DEFEAT_TITLE;
  const defeatMessage=document.createElement('p');defeatMessage.id='sv-session-defeat-message';defeatMessage.textContent=SESSION_DEFEAT_MESSAGE;
  const defeatConfirm=document.createElement('button');defeatConfirm.type='button';defeatConfirm.textContent='Finish & Review';
  defeatDialog.append(defeatTitle,defeatMessage,defeatConfirm);document.getElementById('sv-standalone-root')!.append(defeatDialog);
  defeatDialog.addEventListener('cancel',event=>event.preventDefault());
  const modeSpec=getStandaloneSessionModeOptions(config.manifest.session_requirements);
  if(Array.from(mode.options).some(o=>!modeSpec.options.some(opt=>opt.value===o.value))){
    mode.replaceChildren(...modeSpec.options.map(opt=>{const o=document.createElement('option');o.value=opt.value;o.textContent=opt.label;return o;}));
  }
  if(!modeSpec.options.some(opt=>opt.value===mode.value))mode.value=modeSpec.defaultValue;
  let runtime:MountedSessionSandbox|null=null,state:PublicSessionState|null=null,active=false,busy=false,action:'finish'|'restart'|null=null;
  const launches=createLaunchGenerationCoordinator();
  const resumeButton=byId<HTMLButtonElement>('sv-standalone-resume');
  const menuButton=byId<HTMLButtonElement>('sv-standalone-menu-open');
  const defeatPending=()=>Boolean(active&&state?.encounter?.defeatPending);
  function refresh(){
    resumeButton.hidden=!active||defeatPending();
    menuButton.hidden=defeatPending();
    prev.disabled=!active||!state||Boolean(state.encounter)||state.index===0;
    next.disabled=!active||!state||Boolean(state.encounter)||state.index>=state.total-1;
    edit.disabled=!active||!state?.answer||Boolean(state.encounter)||state.editing;
    finish.disabled=!active;
    again.disabled=busy||runtime?.getPhase()==='loading'||runtime?.getPhase()==='starting';
    mode.disabled=active||busy||runtime?.getPhase()==='loading'||runtime?.getPhase()==='starting';
    confirmation.hidden=action===null;
    runtime?.setPaused(defeatDialog.open||Boolean(document.getElementById('sv-standalone-menu')?.hasAttribute('open')));
  }
  function request(kind:'finish'|'restart'){
    if(defeatPending()){requestDefeat();return;}
    action=kind;confirmText.textContent=kind==='finish'?'Finish and review the sample session?':'Discard this sample session and start again?';refresh();menu.open();
  }
  function requestDefeat(){
    if(!active||defeatDialog.open)return;
    action=null;runtime?.setPaused(true);menu.close();defeatDialog.showModal();defeatConfirm.focus();refresh();
  }
  defeatConfirm.onclick=()=>{
    if(!defeatDialog.open||defeatConfirm.disabled)return;
    defeatConfirm.disabled=true;
    try{runtime?.finish('defeat');}finally{defeatConfirm.disabled=false;}
  };
  function onState(s:PublicSessionState){
    const before=state;
    state=s;progress.textContent='Item '+(s.index+1)+' of '+s.total+' · '+s.answeredCount+' answered';
    feedback.textContent=s.feedback?.feedback??'';
    edit.textContent=s.checkMode==='review_at_end'?'Edit Answer':'Retry Item';
    refresh();
    if(!s.encounter&&s.feedback&&before&&before.index===s.index&&(!before.answer||before.editing)&&!s.editing)menu.open();
  }
  function onComplete(result:SessionCompletion){
    if(defeatDialog.open)defeatDialog.close();
    active=false;action=null;host.hidden=true;feedback.textContent='';progress.textContent='Sample session complete';review.replaceChildren();
    const presentation=buildSessionReviewPresentation({
      title:config.manifest.name,
      reason:result.reason,
      attempts:result.attempts,
      showCorrectAnswer:true,
      gameName:config.manifest.name,
      encounter:result.encounter,
      isSample:true,
    });
    const heading=document.createElement('h2');heading.textContent=presentation.kicker;review.append(heading);
    const metrics=document.createElement('p');
    metrics.textContent=`${presentation.summary.completedCount} completed · ${presentation.accuracyDisplay} graded accuracy · ${presentation.summary.missedCount} need review`;
    review.append(metrics);
    if(presentation.encounter){
      const enc=document.createElement('p');
      enc.textContent=`${presentation.encounter.headline} ${presentation.encounter.detail}`;
      review.append(enc);
    }
    const list=document.createElement('div');
    for(const item of presentation.rows){
      const row=document.createElement('p');
      row.textContent=`${item.index}. ${item.itemSummary} (${item.itemTypeLabel}) — ${item.statusLabel}: ${item.feedback}${item.expectedAnswer?` · Expected: ${item.expectedAnswer}`:''}`;
      list.append(row);
    }
    review.append(list);
    if(presentation.saveStatusMessage){
      const note=document.createElement('p');note.textContent=presentation.saveStatusMessage;review.append(note);
    }
    const replay=document.createElement('button');replay.type='button';replay.textContent='Play Again';replay.onclick=()=>void start();review.append(replay);
    refresh();menu.open();
  }
  async function start(){
    if(defeatPending())return;
    menu.close();
    const handle=launches.beginLaunch();
    busy=true;active=false;action=null;refresh();
    try{
      await handle.previousDisposed;
      if(!handle.isCurrent())return;
      runtime=null;state=null;host.hidden=false;review.replaceChildren();feedback.textContent='';progress.textContent='Loading game resources…';
      const resolved=resolveStandaloneSessionLaunchMode(mode.value,config.manifest.session_requirements);
      mode.value=resolved.value;
      // getRandomValues works for local files without requiring randomUUID.
      const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      const mounted=mountPreparedSessionSandbox(host,{srcdoc:instantiateSessionGuest(config.guestDocument,token),token,assets:config.assets,session:{queue:config.queue,supportedTypes:config.manifest.supported_types,moduleName:config.manifest.name,checkMode:resolved.checkMode,encounterMode:resolved.encounterMode,repeatIncorrect:resolved.repeatIncorrect},
        onState:s=>{if(handle.isCurrent())onState(s);},
        onStarted:()=>{if(handle.isCurrent()){active=true;refresh();}},
        onRequest:k=>{if(handle.isCurrent()){if(k==='defeat_requested')requestDefeat();else request(k==='finish_requested'?'finish':'restart');}},
        onComplete:r=>{if(handle.isCurrent())onComplete(r);},
        onError:e=>{if(handle.isCurrent()){if(defeatDialog.open)defeatDialog.close();active=false;action=null;host.hidden=true;progress.textContent='Unable to start or continue sample session.';feedback.textContent=sanitizePlayerRuntimeMessage(e);refresh();menu.open();}},
      });
      handle.onCleanup(async()=>{if(runtime===mounted)runtime=null;await mounted.dispose();});
      if(!handle.isCurrent()){await handle.dispose();return;}
      runtime=mounted;
    }catch(e){if(handle.isCurrent()){progress.textContent='Unable to start sample session.';feedback.textContent=sanitizePlayerRuntimeMessage(e instanceof Error?e.message:String(e));menu.open();}}
    finally{if(handle.isCurrent()){busy=false;refresh();}}
  }
  prev.onclick=()=>{menu.close();runtime?.navigate((state?.index??0)-1);};
  next.onclick=()=>{menu.close();runtime?.navigate((state?.index??0)+1);};
  edit.onclick=()=>{menu.close();runtime?.reopenAnswer();};
  finish.onclick=()=>request('finish');
  again.onclick=()=>{if(active)request('restart');else void start();};
  no.onclick=()=>{if(defeatPending()){requestDefeat();return;}action=null;menu.close();refresh();};
  yes.onclick=()=>{if(defeatPending()){requestDefeat();return;}const pending=action;action=null;menu.close();refresh();if(pending==='finish')runtime?.finish();else if(pending==='restart')void start();};
  mode.onchange=()=>{if(!active)void start();};
  const dialog=document.getElementById('sv-standalone-menu');
  const observer=new MutationObserver(()=>{runtime?.setPaused(defeatDialog.open||Boolean(dialog?.hasAttribute('open')));});
  if(dialog)observer.observe(dialog,{attributes:true,attributeFilter:['open']});
  const onPageHide=(event:PageTransitionEvent)=>{if(event.persisted)return;window.removeEventListener('pagehide',onPageHide);observer.disconnect();void launches.disposeAll();};
  window.addEventListener('pagehide',onPageHide);
  void start();
}
