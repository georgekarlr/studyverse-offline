import {createSessionSampleQueue} from '../../src/engine/runtime/sessionAuthoring';
import {mountSessionSandbox} from '../../src/engine/runtime/sessionSandbox';
import type {PublicSessionState} from '../../src/engine/runtime/sessionController';
function check(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;while(Date.now()<end){const result=read();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);
}
export async function verifyElementSessionFixture(host:HTMLElement){
  const queue=createSessionSampleQueue(['multiple_choice']);
  const source={framework:'web_components' as const,sourceCode:"export class StudySessionElement extends HTMLElement{\n  connectedCallback(){\n    this.identity=Math.random();\n    this.count=0;\n    this.attachShadow({mode:'open'});\n    const style=document.createElement('style');style.textContent='button { color: rgb(0, 128, 0); }';\n    const heading=document.createElement('h2'),button=document.createElement('button');\n    button.textContent='Increment';\n    this.shadowRoot.append(style,heading,button);\n    const emit=(type,fields={})=>parent.postMessage({type,identity:this.identity,...fields},'*');\n    let latest,firstRevision;\n    const update=()=>{heading.textContent='Item '+(latest.index+1);emit('P06_ELEMENT_STATE',{state:latest,count:this.count,heading:heading.textContent,shadow:heading.getRootNode()===this.shadowRoot,scoped:getComputedStyle(button).color==='rgb(0, 128, 0)'});};\n    button.addEventListener('click',()=>{this.count++;update();});\n    this.unsubscribe=this.ctx.subscribe(s=>{latest=s;if(firstRevision===undefined)firstRevision=s.revision;update();});\n    this.receive=e=>{\n      if(e.source!==parent)return;\n      if(e.data?.type==='P06_ELEMENT_INCREMENT')button.click();\n      if(e.data?.type==='P06_ELEMENT_SUBMIT')this.ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},latest.revision);\n      if(e.data?.type==='P06_ELEMENT_NEXT')this.ctx.next(latest.revision);\n      if(e.data?.type==='P06_ELEMENT_STALE')emit('P06_ELEMENT_STALE_RESULT',{rejected:!this.ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},firstRevision)});\n      if(e.data?.type==='P06_ELEMENT_FINISH')this.ctx.requestFinish(latest.revision);\n    };\n    window.addEventListener('message',this.receive);\n    let blocked=false;try{void parent.document.body;}catch{blocked=true;}\n    emit('P06_ELEMENT_CONNECTED',{blocked,readOnly:Object.getOwnPropertyDescriptor(this,'ctx').writable===false});\n  }\n  disconnectedCallback(){\n    this.unsubscribe?.();window.removeEventListener('message',this.receive);\n    parent.postMessage({type:'P06_ELEMENT_DISCONNECTED',identity:this.identity,count:this.count},'*');\n  }\n}",files:[{path:'src/StudyGameElement.js',content:"export class StudySessionElement extends HTMLElement{\n  connectedCallback(){\n    this.identity=Math.random();\n    this.count=0;\n    this.attachShadow({mode:'open'});\n    const style=document.createElement('style');style.textContent='button { color: rgb(0, 128, 0); }';\n    const heading=document.createElement('h2'),button=document.createElement('button');\n    button.textContent='Increment';\n    this.shadowRoot.append(style,heading,button);\n    const emit=(type,fields={})=>parent.postMessage({type,identity:this.identity,...fields},'*');\n    let latest,firstRevision;\n    const update=()=>{heading.textContent='Item '+(latest.index+1);emit('P06_ELEMENT_STATE',{state:latest,count:this.count,heading:heading.textContent,shadow:heading.getRootNode()===this.shadowRoot,scoped:getComputedStyle(button).color==='rgb(0, 128, 0)'});};\n    button.addEventListener('click',()=>{this.count++;update();});\n    this.unsubscribe=this.ctx.subscribe(s=>{latest=s;if(firstRevision===undefined)firstRevision=s.revision;update();});\n    this.receive=e=>{\n      if(e.source!==parent)return;\n      if(e.data?.type==='P06_ELEMENT_INCREMENT')button.click();\n      if(e.data?.type==='P06_ELEMENT_SUBMIT')this.ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},latest.revision);\n      if(e.data?.type==='P06_ELEMENT_NEXT')this.ctx.next(latest.revision);\n      if(e.data?.type==='P06_ELEMENT_STALE')emit('P06_ELEMENT_STALE_RESULT',{rejected:!this.ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},firstRevision)});\n      if(e.data?.type==='P06_ELEMENT_FINISH')this.ctx.requestFinish(latest.revision);\n    };\n    window.addEventListener('message',this.receive);\n    let blocked=false;try{void parent.document.body;}catch{blocked=true;}\n    emit('P06_ELEMENT_CONNECTED',{blocked,readOnly:Object.getOwnPropertyDescriptor(this,'ctx').writable===false});\n  }\n  disconnectedCallback(){\n    this.unsubscribe?.();window.removeEventListener('message',this.receive);\n    parent.postMessage({type:'P06_ELEMENT_DISCONNECTED',identity:this.identity,count:this.count},'*');\n  }\n}"},{path:'src/styles.css',content:'button { color: rgb(255, 0, 0); }'}],entryFile:'src/StudyGameElement.js'};
  for(const mode of ['review_at_end','after_answering'] as const){
    let error:string|undefined,requests=0,completed=0;
    const mounted=mountSessionSandbox(host,{source,session:{queue,supportedTypes:['multiple_choice'],moduleName:'Web Components fixture',checkMode:mode},onError:e=>{error=e;},onRequest:k=>{if(k==='finish_requested')requests++;},onComplete:()=>{completed++;}});
    const frame=mounted.frame,original=frame.contentWindow;
    type Msg={type:string;identity:number;state?:PublicSessionState;count?:number;heading?:string;shadow?:boolean;scoped?:boolean;blocked?:boolean;readOnly?:boolean;rejected?:boolean};
    const messages:Msg[]=[];
    const listener=(e:MessageEvent)=>{if(e.source===frame.contentWindow&&e.origin==='null'&&typeof e.data?.type==='string'&&e.data.type.startsWith('P06_ELEMENT_'))messages.push(e.data);};
    window.addEventListener('message',listener);
    const send=(type:string)=>frame.contentWindow?.postMessage({type},'*');
    const until=<T>(read:()=>T|undefined|null|false,label:string)=>wait(()=>{if(error)throw Error(error);return read();},mode+' '+label);
    const state=(index:number,answered:number,count:number)=>messages.find(m=>m.type==='P06_ELEMENT_STATE'&&m.state?.index===index&&m.state.answeredCount===answered&&m.count===count);
    try{
      const initial=await until(()=>mounted.getPhase()==='active'&&state(0,0,0),'Element startup');
      await until(()=>messages.some(m=>m.type==='P06_ELEMENT_CONNECTED'&&m.blocked&&m.readOnly),'SDK assignment or isolation');
      check(initial.shadow&&initial.scoped,'Shadow style scope missing');
      send('P06_ELEMENT_INCREMENT');await until(()=>state(0,0,1),'Local state update missing');
      send('P06_ELEMENT_SUBMIT');const first=await until(()=>state(0,1,1),'First response');
      check(mode==='review_at_end'?first.state?.feedback===null:first.state?.feedback!==null,'Feedback mode mismatch');
      send('P06_ELEMENT_NEXT');const second=await until(()=>state(1,1,1),'Navigation or local state missing');
      check(second.identity===initial.identity&&second.heading==='Item 2'&&second.shadow&&second.scoped&&frame.contentWindow===original,'Element remounted or lost Shadow DOM');
      send('P06_ELEMENT_STALE');await until(()=>messages.some(m=>m.type==='P06_ELEMENT_STALE_RESULT'&&m.rejected),'Stale revision accepted');
      send('P06_ELEMENT_SUBMIT');await until(()=>state(1,2,1),'Second response missing');
      check(messages.filter(m=>m.type==='P06_ELEMENT_CONNECTED').length===1,'Element connected twice');
      check(messages.filter(m=>m.state).every(m=>!JSON.stringify(m.state).includes('answer_key')&&!JSON.stringify(m.state).includes('preview-0')),'Private grading data leaked');
      send('P06_ELEMENT_FINISH');await until(()=>requests===1,'Finish request missing');
      check(Number(completed)===0&&mounted.getPhase()==='active','Guest completed host session');
      check(mounted.finish()?.attempts.length===2,'Trusted completion failed');
      await mounted.dispose();
      check(Number(completed)===1&&messages.filter(m=>m.type==='P06_ELEMENT_DISCONNECTED').length===1&&!frame.isConnected,'Disconnected cleanup missing');
    }finally{await mounted.dispose();window.removeEventListener('message',listener);}
  }
  // Wrong Standard contract must fail without silently remounting a legacy game.
  let rejected='';
  const legacy=mountSessionSandbox(host,{source:{framework:'web_components',sourceCode:'export default class StudyGameElement extends HTMLElement {}'},session:{queue,supportedTypes:['multiple_choice'],moduleName:'Wrong contract fixture',checkMode:'review_at_end'},onError:e=>{rejected=e;}});
  try{await wait(()=>rejected,'Legacy contract not rejected');check(rejected.includes('StudySessionElement'),'Wrong entry error');}finally{await legacy.dispose();}
}
