import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {SessionAuthoringWorkspace} from '../../src/components/ide/SessionAuthoringWorkspace';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {createSessionStarter} from '../../src/engine/runtime/sessionAuthoring';
import {SESSION_FRAMEWORKS} from '../../src/engine/runtime/sessionFrameworkPolicy';
import {LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS} from '../../src/engine/runtime/sessionCompatibility';
import {generateModuleStarterFiles} from '../../src/engine/multiFileBundler';
import {buildRunnableAppHtml,injectItemIntoCompiledAppHtml} from '../../src/engine/runnableAppBuilder';

// Never included in the production application entry or route. This page
// uses only disposable synthetic records and the actual internal library UI.
async function start(){
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  for(const {id:framework} of SESSION_FRAMEWORKS){
    const starter=createSessionStarter(['flashcard','multiple_choice'],framework);
    await repo.saveSessionSourceProject({name:'P06-'+framework,description:'Synthetic standalone file fixture',framework,supported_types:['flashcard','multiple_choice'],session_requirements:LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
  }
  const root=createRoot(document.getElementById('stage')!);
  root.render(createElement(SessionAuthoringWorkspace,{repo}));
  // Generate Standard files with the production v1 builder; separate from
  // the public saved Three/Babylon download path already tested in restart CI.
  const exports=document.createElement('section');exports.setAttribute('aria-label','Standard export verification');document.body.append(exports);
  for(const {id:framework} of SESSION_FRAMEWORKS){
    const starter=generateModuleStarterFiles(framework,'multiple_choice');
    const html=buildRunnableAppHtml({name:'P07A Standard '+framework,framework,supportedType:'multiple_choice',files:starter.files,entryFile:starter.entryFile,sourceCode:''});
    const button=document.createElement('button');button.textContent='Download Standard '+framework;button.type='button';
    button.onclick=()=>{const url=URL.createObjectURL(new Blob([html],{type:'text/html'}));const a=document.createElement('a');a.href=url;a.download='P07A-standard-'+framework+'.studyverse-app.html';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    exports.append(button);
    // Observe the presentation boundary in an actual opaque imported guest.
    // The appended probe is synthetic test-only code, not part of the download.
    const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.style.cssText='width:390px;height:320px';
    const config=JSON.parse(html.split('<script id="studyverse-runtime-config" type="application/json">')[1].split('</script>')[0]);
    const token='p07a-import-'+framework;
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>{window.removeEventListener('message',receive);frame.remove();reject(Error('Standard imported presentation probe timed out: '+framework));},10000);
      function receive(event:MessageEvent){
        if(event.source!==frame.contentWindow||event.data?.type!=='P07A_IMPORT_PRESENTATION'||event.data?.token!==token)return;
        clearTimeout(timer);window.removeEventListener('message',receive);
        const ok=event.origin==='null'&&frame.contentDocument===null&&event.data.menuAbsent&&event.data.classAbsent&&event.data.rootPresent;
        frame.remove();if(ok)resolve();else reject(Error('Imported Standard presentation escaped boundary: '+framework));
      }
      window.addEventListener('message',receive);
      frame.srcdoc=injectItemIntoCompiledAppHtml(html,config.item,token).replace('</body>','<script>parent.postMessage({type:"P07A_IMPORT_PRESENTATION",token:'+JSON.stringify(token)+',menuAbsent:!document.getElementById("sv-standard-menu-open"),classAbsent:!document.documentElement.classList.contains("sv-standalone"),rootPresent:!!document.getElementById("game-root")},"*");</script></body>');
      exports.append(frame);
    });
  }
  document.getElementById('fixture-ready')!.textContent='Ready';
  window.addEventListener('pagehide',()=>{root.unmount();db.close();},{once:true});
}
void start().catch(error=>{document.getElementById('fixture-ready')!.textContent='Failed: '+String(error);});
