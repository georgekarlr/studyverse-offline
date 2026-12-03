import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';
import type {StudyQueueItem} from '../../src/types/study';
import {mountSessionSandbox} from '../../src/engine/runtime/sessionSandbox';
import {loadLocalThreeBundle} from '../../src/engine/runtime/localThreeBundle';
import {loadLocalBabylonBundle} from '../../src/engine/runtime/localBabylonBundle';
import type {PublicSessionState,SessionCompletion} from '../../src/engine/runtime/sessionController';

function check(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message);}
async function wait<T>(get:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;
  while(Date.now()<end){const v=get();if(v)return v;await new Promise(r=>setTimeout(r,30));}
  throw Error(label);
}
export async function verifyPersistentSessionFixture(host:HTMLElement){
  const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice')!;
  if(item.item_type!=='multiple_choice')throw Error('Missing sample');
  const queue:StudyQueueItem[]=[0,1].map(i=>({queueKey:'private-queue-'+i,studySetId:'private-set',studySetTitle:'Fixture',included:true,moduleId:'standard',item:{id:'private-item-'+i,study_set_id:'private-set',position:i,item_type:item.item_type,data:structuredClone(item),created_at:'',updated_at:''}}));
  for(const mode of ['review_at_end','after_answering'] as const){
    for(const engine of ['native','three','babylon'] as const){
      // Reuse the real pinned engine factories. A small WebGL context on the
      // persistent canvas tests identity through item updates and resizing.
      const imports=engine==='three'?"import * as T from 'three';":engine==='babylon'?"import {Engine} from '@babylonjs/core';":'';
      const setup=engine==='three'?"const renderer=new T.WebGLRenderer({canvas,context:gl});const release=()=>{renderer.dispose();renderer.forceContextLoss();};":engine==='babylon'?"const renderer=new Engine(gl,false);const release=()=>renderer.dispose();":"const release=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();";
      const code=imports+`
export function renderSession(ctx){
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;ctx.container.append(canvas);
  const gl=canvas.getContext('webgl2');if(!gl)throw Error('Missing WebGL2');
  ${setup}
  const identity=crypto.randomUUID?crypto.randomUUID():String(Math.random());
  const emit=(type,fields={})=>parent.postMessage({type,identity,...fields},'*');
  let latest,firstRevision;
  const unsub=ctx.subscribe(s=>{
    latest=s;if(firstRevision===undefined)firstRevision=s.revision;
    if(JSON.stringify(s).includes('answer_key')||JSON.stringify(s).includes('private-queue'))throw Error('Private session payload');
    gl.clearColor(0,.6,0,1);gl.clear(gl.COLOR_BUFFER_BIT);
    emit('P06_STATE',{state:s,canvas:canvas.isConnected,gl:!gl.isContextLost()});
  });
  const receive=event=>{
    if(event.source!==parent||!event.data)return;
    if(event.data.type==='P06_SUBMIT')ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},latest.revision);
    if(event.data.type==='P06_STALE')emit('P06_STALE_RESULT',{rejected:!ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},firstRevision)});
    if(event.data.type==='P06_NEXT')ctx.next(latest.revision);
    if(event.data.type==='P06_PREV')ctx.previous(latest.revision);
    if(event.data.type==='P06_FINISH')ctx.requestFinish(latest.revision);
  };
  window.addEventListener('message',receive);
  let blocked=false;try{void parent.document.body;}catch{blocked=true;}
  fetch('data:text/plain,denied').then(()=>emit('P06_ISOLATION',{blocked:false}),()=>emit('P06_ISOLATION',{blocked}));
  return ()=>{unsub();window.removeEventListener('message',receive);release();emit('P06_CLEANED');};
}`;
      const bundles=engine==='three'?{threeBundle:await loadLocalThreeBundle()}:engine==='babylon'?{babylonBundle:await loadLocalBabylonBundle()}:{};
      let state:PublicSessionState|undefined,error:string|undefined,requested=0,completed:SessionCompletion|undefined;
      const messages:Record<string,unknown>[]=[];
      const mounted=mountSessionSandbox(host,{source:{framework:'vanilla',sourceCode:code,...bundles},session:{queue,supportedTypes:['multiple_choice'],moduleName:'P06 session fixture',checkMode:mode,timerSeconds:60},onState:s=>{state=s;},onRequest:kind=>{if(kind==='finish_requested')requested++;},onComplete:c=>{completed=c;},onError:e=>{error=e;}});
      const frame=mounted.frame,original=frame.contentWindow;
      const listener=(e:MessageEvent)=>{if(e.source===frame.contentWindow&&e.origin==='null'&&typeof e.data?.type==='string'&&e.data.type.startsWith('P06_'))messages.push(e.data);};
      window.addEventListener('message',listener);
      const send=(type:string)=>frame.contentWindow?.postMessage({type},'*');
      const until=<T>(get:()=>T|undefined|null|false,label:string)=>wait(()=>{if(error)throw Error(error);return get();},engine+' '+mode+' '+label);
      const guestState=(index:number,answered:number)=>messages.find(m=>m.type==='P06_STATE'&&(m.state as PublicSessionState).index===index&&(m.state as PublicSessionState).answeredCount===answered);
      try{
        await until(()=>mounted.getPhase()==='active'&&guestState(0,0),'start');
        const initial=guestState(0,0)!;
        check(frame.getAttribute('sandbox')==='allow-scripts'&&!frame.srcdoc.includes('private-queue-0')&&!frame.srcdoc.includes('private-item-0')&&!frame.srcdoc.includes('\"answer_key\":'),'Incorrect session isolation');
        await until(()=>messages.find(m=>m.type==='P06_ISOLATION'&&m.blocked===true),'isolation');
        send('P06_SUBMIT');await until(()=>guestState(0,1),'answer one');
        check(mode==='review_at_end'?state?.feedback===null:state?.feedback!==null,'Feedback mode mismatch');
        send('P06_NEXT');await until(()=>guestState(1,1),'navigation');
        frame.style.width='75%';
        send('P06_STALE');await until(()=>messages.find(m=>m.type==='P06_STALE_RESULT'&&m.rejected===true),'stale revision');
        check(mounted.getState().answeredCount===1,'Stale answer changed queue');
        send('P06_SUBMIT');await until(()=>guestState(1,2),'answer two');
        send('P06_PREV');await until(()=>guestState(0,2),'revisit');
        check(frame.contentWindow===original&&messages.filter(m=>m.type==='P06_STATE').every(m=>m.identity===initial.identity&&m.canvas===true&&m.gl===true),'Session remounted or lost its canvas');
        send('P06_FINISH');await until(()=>requested===1,'finish request');
        check(!completed&&mounted.getPhase()==='active','Guest finished host session');
        const result=mounted.finish();
        check(result?.attempts.length===2&&completed===result&&mounted.finish()===null,'Completion not exactly once');
        await mounted.dispose();
        check(messages.some(m=>m.type==='P06_CLEANED')&&!frame.isConnected&&mounted.getPhase()==='disposed','Cleanup not acknowledged');
      }finally{await mounted.dispose();window.removeEventListener('message',listener);}
    }
  }
}
