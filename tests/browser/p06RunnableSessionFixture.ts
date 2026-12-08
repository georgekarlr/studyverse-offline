import {LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS} from '../../src/engine/runtime/sessionCompatibility';
import {buildPreparedSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableBuilder';
import {mountImportedSessionSandbox,mountSessionSandbox} from '../../src/engine/runtime/sessionSandbox';
import {createSessionSampleQueue} from '../../src/engine/runtime/sessionAuthoring';
import {createSessionStarter} from '../../src/engine/runtime/sessionAuthoring';
import {SESSION_FRAMEWORKS} from '../../src/engine/runtime/sessionFrameworkPolicy';
import {parseRunnableAppHtml} from '../../src/engine/runnableAppBuilder';
import {parseSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableImport';
import {MemoryPersistenceBackend,OfflineSqliteDatabase,LocalLibraryConflictError} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {exportLibraryBackupJson,prepareLibraryBackup,restoreReviewedLibraryBackup} from '../../src/services/libraryBackupService';
function check(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;while(Date.now()<end){const result=read();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);
}
export async function verifyRunnableSessionFixture(stage:HTMLElement){
  for(const {id:framework} of SESSION_FRAMEWORKS){
    const types=['flashcard','multiple_choice'] as const,starter=createSessionStarter(types,framework);
    const html=await buildPreparedSessionRunnableApp({name:'Session '+framework,framework,supportedTypes:types,sourceCode:starter.files[0].content,...starter,sessionRequirements:LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS});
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


export async function verifySessionSourceConversionFixture(stage:HTMLElement){
  class Backend extends MemoryPersistenceBackend{
    fail=false;
    override async compareAndSwapBytes(expected:Uint8Array|null,bytes:Uint8Array){if(this.fail)throw Error('Controlled conversion storage failure');return super.compareAndSwapBytes(expected,bytes);}
  }
  const backend=new Backend(),db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);
  try{
    for(const {id:framework} of SESSION_FRAMEWORKS){
      const types=['flashcard','multiple_choice'] as const,starter=createSessionStarter(types,framework);
      const saved=await repo.saveSessionSourceProject({name:'Retain '+framework,bundle_name:'Retained bundle',description:'Fixture',framework,supported_types:[...types],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
      const installed=framework!=='canvas2d'?await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true):saved;
      const expected=repo.getProjectAssetSaveToken(saved.id)!;
      const before=JSON.stringify(installed);
      backend.fail=true;
      let failed=false;try{await repo.retainSessionRunnableAndDeleteSource(expected);}catch(e){failed=e instanceof Error&&e.message.includes('Controlled conversion storage failure');}finally{backend.fail=false;}
      check(failed&&JSON.stringify(repo.getSavedSessionProject(saved.id))===before,'Failed conversion did not preserve exact source');
      const retained=await repo.retainSessionRunnableAndDeleteSource(expected);
      check(retained.id===saved.id&&retained.name===saved.name&&retained.bundle_name===saved.bundle_name&&retained.created_at===saved.created_at&&retained.installed===installed.installed&&retained.framework===framework,'Conversion changed identity or metadata');
      check(retained.is_compiled_app&&retained.source_code===''&&!retained.files&&!retained.entry_file&&retained.compiled_html,'Conversion did not remove editable source');
      const parsed=parseSessionRunnableApp(retained.compiled_html);
      check(parsed.manifest.supported_types.length===2,'Conversion lost mixed item types');
      let stale=false;try{await repo.retainSessionRunnableAndDeleteSource(expected);}catch(e){stale=e instanceof LocalLibraryConflictError;}
      check(stale,'Stale source conversion accepted');
      const reopened=await OfflineSqliteDatabase.open({backend});
      try{check(new StudyRepository(reopened).getSavedSessionProject(saved.id)?.compiled_html===retained.compiled_html,'Durable reopen lost artifact');}finally{reopened.close();}
      let error='';
      const runtime=mountImportedSessionSandbox(stage,retained.compiled_html,{session:{queue:createSessionSampleQueue(types),supportedTypes:types,moduleName:retained.name,checkMode:'review_at_end'},onError:e=>{error=e;}});
      try{
        await wait(()=>{if(error)throw Error(error);return runtime.getPhase()==='active';},framework+' retained game did not start');
        check(runtime.navigate(1)&&runtime.getState().index===1,'Retained game navigation failed');
        check(runtime.finish()?.attempts.length===2,'Retained game review failed');
      }finally{await runtime.dispose();}
    }
    const raw=await exportLibraryBackupJson(repo);
    await restoreReviewedLibraryBackup(repo,await prepareLibraryBackup(raw));
    check(repo.listSessionSourceProjects().length===0&&repo.listSessionRunnableProjects().length===4&&repo.listSessionRunnableProjects().every(m=>!m.installed),'Converted backup lost records or failed to reset installation');
    check(repo.listGameModules({integrationType:'study_session'}).length===4&&repo.listGameModules({integrationType:'study_session'}).every(m=>!m.installed),'Public compiled catalog did not preserve uninstalled restored records');
  }finally{db.close();}
}

/** Exercise generated controls under the real trusted continuous controller. */
export async function verifyContinuousStarterFixture(stage:HTMLElement){
 for(const {id:framework} of SESSION_FRAMEWORKS){
  for(const mode of ['completion','mastery'] as const){
   const types=['flashcard'] as const,starter=createSessionStarter(types,framework);
   // Test-only input driver, scoped to the opaque guest. No grading data or authority.
   const probe="\nwindow.addEventListener('message',e=>{if(e.source!==parent||e.data?.type!=='P06_STARTER_CLICK')return;const root=document.querySelector('study-session-game')?.shadowRoot||document;const b=[...root.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent===e.data.label);if(b)b.click();});";
   const files=starter.files.map(f=>f.path===starter.entryFile?{...f,content:f.content+probe}:f);
   let error='',requests=0;
   const runtime=mountSessionSandbox(stage,{source:{framework,...starter,files,sourceCode:files.find(f=>f.path===starter.entryFile)!.content},session:{queue:createSessionSampleQueue(types),supportedTypes:types,moduleName:'Continuous starter',checkMode:'after_answering',encounterMode:mode,repeatIncorrect:mode==='completion'},onError:e=>{error=e;},onRequest:kind=>{if(kind==='finish_requested')requests++;}});
   try{
    const read=()=>{if(error)throw Error(error);return runtime.getState();};
    await wait(()=>runtime.getPhase()==='active'||(error&&(()=>{throw Error(error);})()),framework+' '+mode+' startup');
    check(!runtime.navigate(1)&&read().index===0,'Continuous host must not allow skipping');
    const click=(label:string)=>runtime.frame.contentWindow?.postMessage({type:'P06_STARTER_CLICK',label},'*');
    async function answer(count:number){
     click('Reveal Answer');click('Mark as Reviewed');
     await wait(()=>read().answeredCount===count,framework+' '+mode+' reviewed answer missing');
    }
    await answer(1);check(read().encounter?.canAdvance,'Trusted continuation missing');
    click('Continue');await wait(()=>read().index===1,framework+' '+mode+' continuation missing');
    await answer(2);check(read().encounter?.eligible,'Trusted eligibility missing');
    click('Finish & Review');await wait(()=>requests===1,'Finish request missing');
    const result=runtime.finish();check(result?.encounter?.eligible&&result.attempts.length===2,'Trusted final review missing');
   }finally{await runtime.dispose();}
  }
 }
}
