import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {SessionAuthoringWorkspace} from '../../src/components/ide/SessionAuthoringWorkspace';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {createSessionStarter} from '../../src/engine/runtime/sessionAuthoring';
import {SESSION_FRAMEWORKS} from '../../src/engine/runtime/sessionFrameworkPolicy';

// Never included in the production application entry or route. This page
// uses only disposable synthetic records and the actual internal library UI.
async function start(){
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  for(const {id:framework} of SESSION_FRAMEWORKS){
    const starter=createSessionStarter(['flashcard','multiple_choice'],framework);
    await repo.saveSessionSourceProject({name:'P06-'+framework,description:'Synthetic standalone file fixture',framework,supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
  }
  const root=createRoot(document.getElementById('stage')!);
  root.render(createElement(SessionAuthoringWorkspace,{repo}));
  document.getElementById('fixture-ready')!.textContent='Ready';
  window.addEventListener('pagehide',()=>{root.unmount();db.close();},{once:true});
}
void start().catch(error=>{document.getElementById('fixture-ready')!.textContent='Failed: '+String(error);});
