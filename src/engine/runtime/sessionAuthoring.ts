import {CANONICAL_SEED_FIXTURE} from '../../data/seedStudySet';
import {ACTIVE_STUDY_ITEM_TYPES,isActiveStudyItemType,type StudyItemType,type StudyQueueItem} from '../../types/study';
import {STARTER_ANSWER_CONTROLS} from '../starterAnswerControls';
import type {GameModuleFile,GameFrameworkId} from '../../types/study';
import {isSessionFrameworkSupported} from './sessionFrameworkPolicy';

/** Internal authoring policy, independent of public readiness. */
export function validateSessionSupportedTypes(value:unknown):StudyItemType[]{
  if(!Array.isArray(value)||!value.length||value.length>ACTIVE_STUDY_ITEM_TYPES.length||!value.every(isActiveStudyItemType)||new Set(value).size!==value.length)throw Error('Choose one or more distinct active study item types.');
  return ACTIVE_STUDY_ITEM_TYPES.filter(t=>value.includes(t));
}
export function createSessionSampleQueue(types:readonly StudyItemType[]):StudyQueueItem[]{
  const selected=validateSessionSupportedTypes(types);
  const items=selected.map(t=>{
    const sample=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type===t);
    if(!sample)throw Error('Missing session sample.');
    return sample;
  });
  // Even a single supported type must exercise the persistent navigation path.
  if(items.length===1)items.push(items[0]);
  return items.map((data,index)=>({queueKey:'preview-'+index,studySetId:'session-preview',studySetTitle:'Sample session',included:true,moduleId:'session-preview',item:{id:'preview-'+index,study_set_id:'session-preview',position:index,item_type:data.item_type,data:structuredClone(data),created_at:'',updated_at:''}}));
}
export function createSessionStarter(types:readonly StudyItemType[],framework:GameFrameworkId='vanilla'):{entryFile:string;files:GameModuleFile[]}{
  validateSessionSupportedTypes(types);
  if(!isSessionFrameworkSupported(framework))throw Error('Unsupported session starter framework.');
  const controls=STARTER_ANSWER_CONTROLS+'\n' + `
// Continuous progression is driven by the trusted public encounter snapshot.
export function mountContinuation(root,state,next,finish,onStatus){
  if(!state.encounter||!state.answer)return null; // Pause-only updates keep the revision; the host rejects paused requests.
  const eligible=Boolean(state.encounter.eligible);
  const action=eligible?finish:state.encounter.canAdvance?next:null;
  if(!action)return null;
  const b=document.createElement('button');b.type='button';
  b.dataset.sessionContinuation='1';
  b.textContent=eligible?'Finish & Review':'Continue';
  let latestRevision=state.revision,pending=false,timer=0,disposed=false;
  const sync=nextState=>{
    if(disposed)return;
    const target=nextState||state;
    latestRevision=target.revision;
    const paused=Boolean(target.encounter&&target.encounter.paused);
    if(!paused&&pending){pending=false;b.removeAttribute('aria-busy');window.clearTimeout(timer);}
    b.disabled=pending||paused;
  };
  sync(state);
  b.onclick=()=>{
    if(pending||b.disabled)return;
    pending=true;b.disabled=true;b.setAttribute('aria-busy','true');onStatus?.('');
    let sent=false;
    try{sent=action(latestRevision)!==false;}catch{sent=false;}
    if(!sent){
      pending=false;b.removeAttribute('aria-busy');b.disabled=false;
      onStatus?.('Unable to send request right now. Try again.');
      return;
    }
    window.clearTimeout(timer);
    timer=window.setTimeout(()=>{
      pending=false;b.removeAttribute('aria-busy');
      if(!disposed&&b.isConnected)sync();
    },650);
  };
  root.append(b);
  return {sync,dispose(){disposed=true;window.clearTimeout(timer);}};
}
export function mountAnswer(item,root,submit,previous){
  const c=item.content;
  const button=(text,action)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;root.append(b);return b;};
  const heading=text=>{const h=document.createElement('h3');h.textContent=text;root.append(h);};
  if(item.item_type==='flashcard'){
    heading(c.front);
    const back=document.createElement('p');back.textContent=c.back;back.hidden=true;root.append(back);
    const done=button('Mark as Reviewed',()=>submit({kind:'flashcard',reviewed:true}));done.disabled=true;
    button('Reveal Answer',()=>{back.hidden=false;done.disabled=false;});
  }else if(item.item_type==='multiple_choice'){
    heading(c.question);for(const o of c.options)button(o.text,()=>submit({kind:'single_choice',choiceId:o.id}));
  }else if(item.item_type==='multiple_select'){
    heading(c.question);const chosen=new Set(previous?.kind==='multiple_select'?previous.choiceIds:[]);
    for(const o of c.options){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=chosen.has(o.id);input.onchange=()=>{if(input.checked)chosen.add(o.id);else chosen.delete(o.id);};label.append(input,document.createTextNode(o.text));root.append(label);}
    button('Submit Answer',()=>{if(chosen.size)submit({kind:'multiple_select',choiceIds:[...chosen]});});
  }else mountStudyAnswerControls(item,root,submit);
}
`;
  const main=`
import {mountAnswer,mountContinuation} from './answer-controls.js';
export function renderSession(ctx){
  const stage=document.createElement('section');stage.className='session-stage';
  const title=document.createElement('h2'),progress=document.createElement('p'),panel=document.createElement('div'),feedback=document.createElement('p');
  panel.className='session-controls';feedback.setAttribute('role','status');
  const count=document.createTextNode(''),clock=document.createTextNode('');
  progress.append(count,clock);
  stage.append(title,progress,panel,feedback);ctx.container.append(stage);
  const stopClock=ctx.subscribeClock(seconds=>{clock.data=seconds===null?'':' · '+seconds+'s';});
  let latest=null,lastRevision=-1,continuation=null;
  const unsubscribe=ctx.subscribe(state=>{
    latest=state;title.textContent='Study Session';
    count.data='Item '+(state.index+1)+' of '+state.total+' · '+state.answeredCount+' answered';
    // Pause-only updates keep the same revision and preserve unsubmitted input.
    if(lastRevision===state.revision){
      continuation?.sync(state);
      return;
    }
    lastRevision=state.revision;
    continuation?.dispose();continuation=null;
    panel.replaceChildren();
    feedback.textContent=state.feedback?.feedback||(state.answer&&!state.editing?(state.encounter?'Response recorded.':'Response recorded. Use host navigation to continue.'):'');
    if(!state.answer||state.editing){
      const revision=state.revision;
      mountAnswer(state.item,panel,answer=>ctx.submit(answer,revision),state.answer);
    }else continuation=mountContinuation(panel,state,ctx.next,ctx.requestFinish,msg=>{if(msg)feedback.textContent=msg;});
  });
  return ()=>{continuation?.dispose();continuation=null;stopClock();unsubscribe();stage.remove();};
}
`;
  const css='.session-stage{padding:16px;display:grid;gap:12px}.session-stage h2,.session-stage p{margin:0}.session-controls{display:grid;gap:10px}.session-controls button{min-height:44px;padding:10px;border:1px solid #64748b;border-radius:8px;background:#312e81;color:white;cursor:pointer}.session-controls button:disabled{opacity:.55;cursor:not-allowed}.session-controls label{display:flex;align-items:center;gap:8px}';
  return {entryFile:'src/main.js',files:[{path:'src/main.js',content:main},{path:'src/answer-controls.js',content:controls},{path:'src/styles.css',content:css}]};
}
