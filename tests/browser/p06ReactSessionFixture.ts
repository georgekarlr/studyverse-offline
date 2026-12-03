import {createSessionSampleQueue} from '../../src/engine/runtime/sessionAuthoring';
import {mountSessionSandbox} from '../../src/engine/runtime/sessionSandbox';
import type {PublicSessionState} from '../../src/engine/runtime/sessionController';
function check(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;while(Date.now()<end){const result=read();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);
}
export async function verifyReactSessionFixture(host:HTMLElement){
  const queue=createSessionSampleQueue(['multiple_choice']);
  const source={framework:'react' as const,entryFile:'src/SessionGame.jsx',sourceCode:"import React,{useState,useEffect,useRef} from 'react';\nexport function SessionGame({state,submit,next,requestFinish}){\n  const identity=useRef(Math.random()),first=useRef(state.revision),[count,setCount]=useState(0);\n  useEffect(()=>{\n    parent.postMessage({type:'P06_REACT_MOUNT',identity:identity.current},'*');\n    return ()=>parent.postMessage({type:'P06_REACT_CLEANUP',identity:identity.current},'*');\n  },[]);\n  useEffect(()=>{\n    parent.postMessage({type:'P06_REACT_STATE',identity:identity.current,count,state,rendered:document.querySelector('h2').textContent},'*');\n    const receive=e=>{\n      if(e.source!==parent)return;\n      if(e.data?.type==='P06_REACT_INCREMENT')setCount(v=>v+1);\n      if(e.data?.type==='P06_REACT_SUBMIT')submit({kind:'single_choice',choiceId:state.item.content.options[0].id},state.revision);\n      if(e.data?.type==='P06_REACT_STALE')parent.postMessage({type:'P06_REACT_STALE_RESULT',rejected:!submit({kind:'single_choice',choiceId:state.item.content.options[0].id},first.current)},'*');\n      if(e.data?.type==='P06_REACT_NEXT')next(state.revision);\n      if(e.data?.type==='P06_REACT_FINISH')requestFinish(state.revision);\n    };\n    window.addEventListener('message',receive);\n    return ()=>window.removeEventListener('message',receive);\n  },[state,count]);\n  return <section><h2>Item {state.index+1}</h2><button onClick={()=>setCount(v=>v+1)}>Count {count}</button></section>;\n}"};
  for(const mode of ['review_at_end','after_answering'] as const){
    let error:string|undefined,requests=0,completions=0;
    const mounted=mountSessionSandbox(host,{source,session:{queue,supportedTypes:['multiple_choice'],moduleName:'React session fixture',checkMode:mode},onError:e=>{error=e;},onRequest:k=>{if(k==='finish_requested')requests++;},onComplete:()=>{completions++;}});
    const frame=mounted.frame,original=frame.contentWindow;
    type Message={type:string;identity?:number;count?:number;state?:PublicSessionState;rendered?:string;rejected?:boolean};
    const messages:Message[]=[];
    const listener=(e:MessageEvent)=>{if(e.source===frame.contentWindow&&e.origin==='null'&&typeof e.data?.type==='string'&&e.data.type.startsWith('P06_REACT_'))messages.push(e.data);};
    window.addEventListener('message',listener);
    const send=(type:string)=>frame.contentWindow?.postMessage({type},'*');
    const until=<T>(read:()=>T|undefined|null|false,label:string)=>wait(()=>{if(error)throw Error(error);return read();},mode+' '+label);
    const state=(index:number,answered:number,count:number)=>messages.find(m=>m.type==='P06_REACT_STATE'&&m.state?.index===index&&m.state.answeredCount===answered&&m.count===count);
    try{
      await until(()=>mounted.getPhase()==='active'&&state(0,0,0),'React commit missing');
      send('P06_REACT_INCREMENT');await until(()=>state(0,0,1),'Hook state update missing');
      send('P06_REACT_SUBMIT');const first=await until(()=>state(0,1,1),'Answer missing');
      check(mode==='review_at_end'?first.state?.feedback===null:first.state?.feedback!==null,'Wrong feedback mode');
      send('P06_REACT_NEXT');const second=await until(()=>state(1,1,1),'Next item or retained hook state missing');
      check(second.rendered==='Item 2'&&second.identity===first.identity&&frame.contentWindow===original,'React root remounted');
      send('P06_REACT_STALE');await until(()=>messages.some(m=>m.type==='P06_REACT_STALE_RESULT'&&m.rejected),'Stale revision accepted');
      send('P06_REACT_SUBMIT');await until(()=>state(1,2,1),'Second answer missing');
      check(messages.filter(m=>m.type==='P06_REACT_MOUNT').length===1,'Component mounted more than once');
      check(messages.filter(m=>m.state).every(m=>!JSON.stringify(m.state).includes('answer_key')&&!JSON.stringify(m.state).includes('preview-0')),'Private state leaked');
      send('P06_REACT_FINISH');await until(()=>requests===1,'Finish request missing');
      check(Number(completions)===0&&mounted.getPhase()==='active','Guest completed session');
      check(mounted.finish()?.attempts.length===2,'Host completion failed');
      await mounted.dispose();
      check(messages.filter(m=>m.type==='P06_REACT_CLEANUP').length===1&&!frame.isConnected&&Number(completions)===1,'React effect cleanup or completion mismatch');
    }finally{await mounted.dispose();window.removeEventListener('message',listener);}
  }
}
