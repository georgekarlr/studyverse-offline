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
  stage.append(title,progress,panel,feedback);ctx.container.append(stage);
  let latest=null,lastRevision=-1,continuation=null;
  const unsubscribe=ctx.subscribe(state=>{
    latest=state;title.textContent='Study Session';
    progress.textContent='Item '+(state.index+1)+' of '+state.total+' · '+state.answeredCount+' answered';
    if(state.remainingSeconds!==null)progress.textContent+=' · '+state.remainingSeconds+'s';
    // Timer ticks and pause-only updates keep the same revision and preserve unsubmitted input.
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
  return ()=>{continuation?.dispose();continuation=null;unsubscribe();stage.remove();};
}
`;
  const css='.session-stage{padding:16px;display:grid;gap:12px}.session-stage h2,.session-stage p{margin:0}.session-controls{display:grid;gap:10px}.session-controls button{min-height:44px;padding:10px;border:1px solid #64748b;border-radius:8px;background:#312e81;color:white;cursor:pointer}.session-controls button:disabled{opacity:.55;cursor:not-allowed}.session-controls label{display:flex;align-items:center;gap:8px}';
  if(framework==='react')return {entryFile:'src/SessionGame.jsx',files:[{path:'src/SessionGame.jsx',content:"import React, {useEffect,useRef,useState} from 'react';\nimport {mountAnswer,mountContinuation} from './answer-controls.js';\nexport function SessionGame({state,submit,next,requestFinish}){\n  const panel=useRef(null),continuation=useRef(null);\n  const [handoffNote,setHandoffNote]=useState('');\n  useEffect(()=>{\n    const node=panel.current;\n    continuation.current?.dispose();continuation.current=null;\n    node.replaceChildren();setHandoffNote('');\n    if(!state.answer||state.editing){\n      const revision=state.revision;\n      mountAnswer(state.item,node,answer=>submit(answer,revision),state.answer);\n    }else continuation.current=mountContinuation(node,state,next,requestFinish,msg=>setHandoffNote(msg||''));\n    return ()=>{continuation.current?.dispose();continuation.current=null;node.replaceChildren();};\n  },[state.revision]);\n  useEffect(()=>{continuation.current?.sync(state);},[state.revision,state.encounter?state.encounter.paused:false]);\n  const feedback=handoffNote||state.feedback?.feedback||(state.answer&&!state.editing?(state.encounter?'Response recorded.':'Response recorded. Use host navigation to continue.'):'');\n  return <section className=\"session-stage\">\n    <h2>Study Session</h2>\n    <p>Item {state.index+1} of {state.total} · {state.answeredCount} answered</p>\n    <p>{state.remainingSeconds===null?'':state.remainingSeconds+'s remaining'}</p>\n    <div ref={panel} className=\"session-controls\"></div>\n    <p role=\"status\">{feedback}</p>\n  </section>;\n}"},{path:'src/answer-controls.js',content:controls},{path:'src/styles.css',content:css}]};
  if(framework==='web_components')return {entryFile:'src/StudySessionElement.js',files:[{path:'src/StudySessionElement.js',content:"import {renderSession} from './session-controls.js';\nimport css from './styles.css';\nexport class StudySessionElement extends HTMLElement {\n  connectedCallback(){\n    if(this.cleanup)return;\n    const root=this.shadowRoot||this.attachShadow({mode:'open'});\n    const style=document.createElement('style');\n    style.textContent=':host{display:block;color:inherit;font:inherit}'+css;\n    const stage=document.createElement('div');\n    root.replaceChildren(style,stage);\n    const stop=renderSession({...this.ctx,container:stage});\n    this.cleanup=()=>{stop();root.replaceChildren();};\n  }\n  disconnectedCallback(){\n    const cleanup=this.cleanup;\n    this.cleanup=null;\n    cleanup?.();\n  }\n}"},{path:'src/session-controls.js',content:main},{path:'src/answer-controls.js',content:controls},{path:'src/styles.css',content:css}]};
  if(framework==='canvas2d'){
    const canvasMain=main.replace('  let latest=null,lastRevision=-1,continuation=null;','  let latest=null,lastRevision=-1,continuation=null;\n  const stopDrawing=ctx.onFrame((dt,elapsed)=>{\n    const {width,height}=ctx.getViewport();\n    const g=ctx.g;\n    g.clearRect(0,0,width,height);\n    g.fillStyle=\"#172554\";g.fillRect(0,0,width,height);\n    const progress=latest?latest.answeredCount/Math.max(1,latest.total):0;\n    g.fillStyle=\"#38bdf8\";g.fillRect(12,height/2,Math.max(0,width-24)*progress,12);\n    g.fillStyle=\"#e2e8f0\";g.font=\"16px system-ui\";\n    g.fillText(\"Study progress\",12,height/2-12);\n  });').replace('continuation?.dispose();continuation=null;unsubscribe();stage.remove();','stopDrawing();continuation?.dispose();continuation=null;unsubscribe();stage.remove();');
    return {entryFile:'src/main.js',files:[{path:'src/main.js',content:canvasMain},{path:'src/answer-controls.js',content:controls},{path:'src/styles.css',content:css}]};
  }
  return {entryFile:'src/main.js',files:[{path:'src/main.js',content:main},{path:'src/answer-controls.js',content:controls},{path:'src/styles.css',content:css}]};
}
