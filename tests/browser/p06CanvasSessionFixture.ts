import {createSessionSampleQueue} from '../../src/engine/runtime/sessionAuthoring';
import {mountSessionSandbox} from '../../src/engine/runtime/sessionSandbox';
import type {PublicSessionState} from '../../src/engine/runtime/sessionController';
function check(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;while(Date.now()<end){const result=read();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);
}
export async function verifyCanvasSessionFixture(host:HTMLElement){
  const queue=createSessionSampleQueue(['multiple_choice']);
  const source={framework:'canvas2d' as const,sourceCode:"export function renderSession(ctx){\n  const canvas=ctx.canvas,g=ctx.g,identity=Math.random();\n  let latest,firstRevision,frames=0;\n  const emit=(type,fields={})=>parent.postMessage({type,identity,...fields},'*');\n  const unsub=ctx.subscribe(s=>{latest=s;if(firstRevision===undefined)firstRevision=s.revision;emit('P06_CANVAS_STATE',{state:s});});\n  ctx.onResize(v=>emit('P06_CANVAS_SIZE',{viewport:v,same:ctx.canvas===canvas}));\n  ctx.onFrame((dt,elapsed)=>{\n    frames++;\n    const v=ctx.getViewport();\n    g.fillStyle='#00ff00';g.fillRect(0,0,v.width,v.height);\n    if(frames===1||frames%12===0){\n      const pixel=g.getImageData(0,0,1,1).data;\n      emit('P06_CANVAS_DRAW',{frames,dt,elapsed,green:pixel[1],same:ctx.canvas===canvas});\n    }\n  });\n  ctx.onPointer((x,y,info)=>emit('P06_CANVAS_POINTER',{x,y,eventType:info.type}));\n  ctx.onKey((key,info)=>emit('P06_CANVAS_KEY',{key,pressed:info.pressed}));\n  const receive=e=>{\n    if(e.source!==parent)return;\n    if(e.data?.type==='P06_CANVAS_INPUT'){\n      const r=canvas.getBoundingClientRect();\n      canvas.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+12,clientY:r.top+18,pointerId:1,pointerType:'touch',isPrimary:true,buttons:1}));\n      canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));\n      canvas.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight'}));\n    }\n    if(e.data?.type==='P06_CANVAS_SUBMIT')ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},latest.revision);\n    if(e.data?.type==='P06_CANVAS_STALE')emit('P06_CANVAS_STALE_RESULT',{rejected:!ctx.submit({kind:'single_choice',choiceId:latest.item.content.options[0].id},firstRevision)});\n  };\n  window.addEventListener('message',receive);\n  let blocked=false;try{void parent.document.body;}catch{blocked=true;}\n  emit('P06_CANVAS_ISOLATION',{blocked});\n  return ()=>{unsub();window.removeEventListener('message',receive);emit('P06_CANVAS_CLEANUP',{frames});};\n}"};
  for(const mode of ['review_at_end','after_answering'] as const){
    let error:string|undefined,completed=0;
    const mounted=mountSessionSandbox(host,{source,session:{queue,supportedTypes:['multiple_choice'],moduleName:'Canvas session fixture',checkMode:mode},onError:e=>{error=e;},onComplete:()=>{completed++;}});
    const frame=mounted.frame,original=frame.contentWindow;
    frame.style.width='480px';frame.style.height='360px';
    // Chromium throttles animation in offscreen cross-origin frames. This is
    // a rendering test, so expose the actual frame without changing its sandbox.
    const previousScroll={x:window.scrollX,y:window.scrollY};
    frame.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    type Msg={type:string;identity:number;state?:PublicSessionState;frames?:number;green?:number;same?:boolean;dt?:number;elapsed?:number;viewport?:{width:number;height:number;pixelWidth:number;pixelHeight:number;scaleX:number;scaleY:number};x?:number;y?:number;eventType?:string;key?:string;pressed?:boolean;rejected?:boolean;blocked?:boolean};
    const messages:Msg[]=[];
    const listener=(e:MessageEvent)=>{if(e.source===frame.contentWindow&&e.origin==='null'&&e.data?.type?.startsWith('P06_CANVAS_'))messages.push(e.data);};
    window.addEventListener('message',listener);
    const send=(type:string)=>frame.contentWindow?.postMessage({type},'*');
    const until=<T>(read:()=>T|undefined|null|false,label:string)=>wait(()=>{if(error)throw Error(error);return read();},mode+' '+label);
    const state=(index:number,answered:number)=>messages.find(m=>m.type==='P06_CANVAS_STATE'&&m.state?.index===index&&m.state.answeredCount===answered);
    try{
      const initial=await until(()=>mounted.getPhase()==='active'&&state(0,0),'Canvas startup');
      const size=await until(()=>messages.find(m=>m.type==='P06_CANVAS_SIZE'&&(m.viewport?.width??0)>100),'Initial size');
      await until(()=>{const r=frame.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight;},'Visible Canvas fixture');
      const draw=await until(()=>messages.find(m=>m.type==='P06_CANVAS_DRAW'&&m.green===255),'Actual canvas pixels');
      await until(()=>messages.some(m=>m.type==='P06_CANVAS_ISOLATION'&&m.blocked),'Isolation');
      send('P06_CANVAS_INPUT');
      await until(()=>messages.some(m=>m.type==='P06_CANVAS_POINTER'&&Math.abs((m.x??0)-12)<2&&Math.abs((m.y??0)-18)<2&&m.eventType==='pointerdown'),'Pointer coordinates');
      await until(()=>messages.some(m=>m.type==='P06_CANVAS_KEY'&&m.key==='ArrowRight'&&m.pressed===true)&&messages.some(m=>m.type==='P06_CANVAS_KEY'&&m.pressed===false),'Keyboard events');
      send('P06_CANVAS_SUBMIT');const answer=await until(()=>state(0,1),'First answer');
      check(mode==='review_at_end'?answer.state?.feedback===null:answer.state?.feedback!==null,'Feedback mode mismatch');
      check(mounted.navigate(1),'Host navigation failed');
      await until(()=>state(1,1),'Second question');
      frame.style.width='300px';
      const resized=await until(()=>messages.find(m=>m.type==='P06_CANVAS_SIZE'&&m.viewport&&m.viewport.width<size.viewport!.width-20&&m.viewport.width>100),'Resize missing');
      check(resized.viewport!.pixelWidth*resized.viewport!.pixelHeight<=4194304&&resized.viewport!.pixelWidth<=4096&&resized.viewport!.pixelHeight<=4096,'Backing buffer exceeded budget');
      send('P06_CANVAS_STALE');await until(()=>messages.some(m=>m.type==='P06_CANVAS_STALE_RESULT'&&m.rejected),'Stale answer not rejected');
      send('P06_CANVAS_SUBMIT');await until(()=>state(1,2),'Second answer');
      await until(()=>messages.some(m=>m.type==='P06_CANVAS_DRAW'&&(m.frames??0)>(draw.frames??0)&&m.green===255),'Animation stopped on navigation');
      check(messages.every(m=>m.identity===initial.identity&&m.same!==false)&&frame.contentWindow===original,'Canvas remounted');
      check(messages.filter(m=>m.dt!==undefined).every(m=>m.dt!>=0&&m.dt!<=.05),'Animation step not bounded');
      check(messages.filter(m=>m.state).every(m=>!JSON.stringify(m.state).includes('answer_key')),'Private grading data leaked');
      check(mounted.finish()?.attempts.length===2,'Trusted finish missing');
      await mounted.dispose();
      check(Number(completed)===1&&messages.filter(m=>m.type==='P06_CANVAS_CLEANUP').length===1&&!frame.isConnected,'Canvas cleanup missing');
    }finally{await mounted.dispose();window.removeEventListener('message',listener);window.scrollTo(previousScroll.x,previousScroll.y);}
  }
}
