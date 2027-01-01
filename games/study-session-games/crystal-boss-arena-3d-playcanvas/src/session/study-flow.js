import {renderQuestion,renderFeedback,clearStudyPresentation} from './questions.js';

/** Guest-only study UI. Only host snapshots acknowledge answers and advancement. */
export function createStudyFlow({ctx,encounter,panel,getState,open,close,notice,exit,
  onFeedback=()=>{},schedule=(fn,ms)=>window.setTimeout(fn,ms),cancel=id=>window.clearTimeout(id),timeoutMs=1500}){
  let openedRevision=null,advanceRevision=null,disposed=false;
  const pending={answer:null,next:null};
  const compatible=s=>s?.checkMode==='after_answering'&&['completion','mastery'].includes(s.encounter?.mode);
  function clear(kind){
    const request=pending[kind];pending[kind]=null;
    if(request?.timer!==undefined)cancel(request.timer);
  }
  function lock(controls){
    const prior=controls.map(control=>[control,control.disabled]);
    prior.forEach(([control])=>{control.disabled=true;});
    return ()=>prior.forEach(([control,disabled])=>{control.disabled=disabled;});
  }
  function issue(kind,revision,send,restore,status){
    const request={revision,timer:undefined};pending[kind]=request;
    status.dataset.pending='true';status.textContent=kind==='answer'?'Submitting answer…':'Loading next question…';
    function retry(message){
      if(disposed||pending[kind]!==request)return;
      clear(kind);restore();delete status.dataset.pending;status.textContent=message;status.scrollIntoView({block:'nearest'});
    }
    let sent=false;
    try{sent=send()===true;}catch{/* Keep the learner's input available for retry. */}
    if(!sent){retry('The session could not receive this request. Try again.');return false;}
    if(pending[kind]===request){
      request.timer=schedule(()=>retry(kind==='answer'
        ?'No acceptance received. Check your response and try again.'
        :'Next question was not acknowledged. Try Continue again.'),timeoutMs);
    }
    return true;
  }
  function question(){
    const s=getState();
    if(disposed||!compatible(s)||s.encounter.paused||s.answer||encounter.view().phase!=='question'||openedRevision===s.revision)return;
    clear('answer');openedRevision=s.revision;
    const revision=s.revision;
    renderQuestion(panel,s.item,(answer,group,status)=>{
      const current=getState();
      if(disposed||pending.answer)return;
      if(!compatible(current)||current.revision!==revision||current.answer){status.textContent='Question changed. Please try again.';return;}
      if(current.encounter.paused){status.textContent='Resume the study session before submitting.';return;}
      const restoreControls=lock(Array.from(group.querySelectorAll('button,input,select')));group.dataset.locked='true';group.setAttribute('aria-busy','true');
      const restore=()=>{group.dataset.locked='false';group.removeAttribute('aria-busy');restoreControls();};
      issue('answer',revision,()=>ctx.submit(answer,revision),restore,status);
    },s);
    open();panel.scrollTop=0;panel.setAttribute('aria-label','Study question');
  }
  function resumeFeedback(action,status){
    const s=getState();
    if(disposed||pending.next||!compatible(s)||encounter.view().phase!=='feedback')return;
    if(s.encounter.paused){status.textContent='Resume the study session before continuing.';return;}
    if(s.encounter.eligible){
      clear('next');advanceRevision=null;openedRevision=null;encounter.advance();close();return;
    }
    if(!s.encounter.canAdvance){
      notice('Review limit reached','Your accepted answers are preserved. Use the StudyVerse menu to finish and review.',[['Exit session',exit]]);return;
    }
    const before=advanceRevision;advanceRevision=s.revision;
    const sent=issue('next',s.revision,()=>ctx.next(s.revision),lock([action]),status);
    if(!sent&&advanceRevision===s.revision)advanceRevision=before;
  }
  function onState(s){
    if(disposed||!compatible(s)||s.encounter.paused)return;
    // A next acknowledgement may arrive while paused, or after the retry timer
    // expired. Compare with the revision actually requested, not the last tick.
    if(advanceRevision!==null&&s.revision>advanceRevision&&!s.answer&&encounter.view().phase==='feedback'){
      clear('next');advanceRevision=null;openedRevision=null;
      encounter.advance();close();return;
    }
    if(encounter.view().phase!=='question')return;
    if(openedRevision!==null&&s.revision>openedRevision&&s.answer&&s.feedback&&encounter.outcome(s.feedback)){
      clear('answer');onFeedback(s.feedback);
      const card=renderFeedback(panel,s.feedback,resumeFeedback,s.encounter.eligible?'Return to arena':s.encounter.limitReached?'Review options':'Continue');
      open();panel.setAttribute('aria-label','Study response feedback');card?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest'});
    }else if(!s.answer)question();
  }
  function restoreAnswer(s){
    if(!s.answer||s.editing||s.encounter?.eligible||!encounter.restoreAnswer())return false;
    if(s.feedback){
      panel.replaceChildren();
      renderFeedback(panel,s.feedback,resumeFeedback,s.encounter.limitReached?'Review options':'Continue');
      panel.setAttribute('aria-label','Study response feedback');open();
    }else{
      const status=document.createElement('p'),action=document.createElement('button');
      status.setAttribute('role','status');action.textContent='Continue';action.type='button';
      action.className='cb-option';action.onclick=()=>resumeFeedback(action,status);
      panel.replaceChildren(status,action);panel.setAttribute('aria-label','Resume study session');open();
    }
    return true;
  }
  function dispose(){disposed=true;clear('answer');clear('next');clearStudyPresentation(panel);advanceRevision=null;openedRevision=null;}
  return {question,onState,restoreAnswer,dispose};
}
