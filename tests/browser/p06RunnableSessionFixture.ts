import {buildPreparedSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableBuilder';
import {mountImportedSessionSandbox} from '../../src/engine/runtime/sessionSandbox';
import {createSessionSampleQueue} from '../../src/engine/runtime/sessionAuthoring';
import {createSessionStarter} from '../../src/engine/runtime/sessionAuthoring';
import {SESSION_FRAMEWORKS} from '../../src/engine/runtime/sessionFrameworkPolicy';
import {parseRunnableAppHtml} from '../../src/engine/runnableAppBuilder';
function check(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;while(Date.now()<end){const result=read();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);
}
export async function verifyRunnableSessionFixture(stage:HTMLElement){
  for(const {id:framework} of SESSION_FRAMEWORKS){
    const types=['flashcard','multiple_choice'] as const,starter=createSessionStarter(types,framework);
    const html=await buildPreparedSessionRunnableApp({name:'Session '+framework,framework,supportedTypes:types,sourceCode:starter.files[0].content,...starter});
    check(!parseRunnableAppHtml(html).ok,'Session artifact accepted as Standard');
    const outer=document.createElement('iframe');
    // Only the exact locally generated trusted document is loaded here.
    // Its custom game still runs in its own opaque nested sandbox.
    outer.style.cssText='width:640px;height:420px';
    outer.srcdoc=html;stage.append(outer);
    try{
      const doc=await wait(()=>outer.contentDocument?.getElementById('sv-session-progress')?outer.contentDocument:null,framework+' standalone host missing');
      const button=(id:string)=>doc.getElementById(id) as HTMLButtonElement;
      const text=()=>doc.getElementById('sv-session-progress')?.textContent??'';
      const frame=await wait(()=>!button('sv-session-next').disabled&&doc.querySelector('iframe'),framework+' guest startup: '+text());
      check(frame.getAttribute('sandbox')==='allow-scripts'&&frame.contentDocument===null,'Guest was not isolated');
      button('sv-session-next').click();await wait(()=>text().includes('Item 2 of 2'),framework+' navigation');
      check(doc.querySelector('iframe')===frame,'Standalone game remounted');
      button('sv-session-finish').click();check(!doc.getElementById('sv-session-confirm')?.hidden,'Finish confirmation missing');
      button('sv-session-confirm-no').click();check(doc.querySelector('iframe')===frame,'Cancel remounted');
      button('sv-session-finish').click();button('sv-session-confirm-yes').click();
      await wait(()=>text().includes('Sample session complete'),framework+' review missing');
      await wait(()=>!frame.isConnected,framework+' cleanup missing');
      button('sv-session-again').click();
      const fresh=await wait(()=>!button('sv-session-next').disabled&&doc.querySelector('iframe'),framework+' replay missing');
      check(fresh!==frame&&text().includes('Item 1 of 2'),'Play Again did not reset session');
      const cfg=JSON.parse(doc.getElementById('sv-session-config')!.textContent!);
      check(cfg.manifest.game_type==='study_session'&&cfg.manifest.framework===framework&&cfg.queue.length===2,'Incorrect standalone manifest');
      check(!cfg.guestDocument.includes('"answer_key":'),'Synthetic grading key embedded in guest');
    }finally{outer.remove();}
    // Never mount the imported outer HTML. Deliberately poison it and its
    // sample queue; the trusted caller supplies a fresh queue and evaluator.
    const poisoned=html.replace('StudyVerseSessionStandalone.startStandaloneSession();','throw Error("Untrusted outer host executed");');
    let error='',completed=0;
    const imported=mountImportedSessionSandbox(stage,poisoned,{session:{queue:createSessionSampleQueue(types),supportedTypes:types,moduleName:'Imported session',checkMode:'review_at_end'},onError:e=>{error=e;},onComplete:()=>{completed++;}});
    try{
      await wait(()=>{if(error)throw Error(error);return imported.getPhase()==='active';},framework+' imported guest startup');
      check(imported.frame.getAttribute('sandbox')==='allow-scripts'&&imported.frame.contentDocument===null,'Imported guest not isolated');
      check(imported.navigate(1)&&imported.getState().index===1,'Imported navigation failed');
      check(imported.finish()?.attempts.length===2&&Number(completed)===1,'Trusted imported completion failed');
      await imported.dispose();check(!imported.frame.isConnected,'Imported cleanup failed');
    }finally{await imported.dispose();}
  }
}
