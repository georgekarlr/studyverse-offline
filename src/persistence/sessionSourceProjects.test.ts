import test from 'node:test';
import assert from 'node:assert/strict';
import {StudyRepository} from './repository';
import {MemoryPersistenceBackend,OfflineSqliteDatabase,LocalLibraryConflictError} from './sqliteDatabase';
import {createSessionStarter} from '../engine/runtime/sessionAuthoring';

test('public session source lifecycle saves multiple types, requires exact revision, reinstalls and reopens',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db);
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const input={name:'Session source',description:'Fixture',game_type:'study_session' as const,framework:'vanilla' as const,supported_types:['flashcard','multiple_choice'] as ('flashcard'|'multiple_choice')[],installed:true,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile};
    await assert.rejects(repo.saveCustomGameModule(input),/Unsupported game integration/);
    const saved=await repo.saveSessionSourceProject(input,null);
    assert.equal(saved.installed,false);assert.equal(saved.supported_types.length,2);
    assert.equal(repo.listGameModules({integrationType:'study_session'}).some(m=>m.id===saved.id&&!m.installed),true);
    assert.equal(repo.listInstalledGameModules().some(m=>m.id===saved.id),false);
    await repo.setGameModuleInstalled(saved.id,true);
    assert.equal(repo.getSavedSessionProject(saved.id)?.installed,true);
    await repo.setGameModuleInstalled(saved.id,false);
    const token=repo.getProjectAssetSaveToken(saved.id)!;
    const installed=await repo.setSessionSourceProjectInstalled(token,true);
    assert.equal(installed.installed,true);
    await assert.rejects(repo.saveSessionSourceProject({...input,id:saved.id,name:'Stale'},token),LocalLibraryConflictError);
    const revised=await repo.saveSessionSourceProject({...input,id:saved.id,name:'Revised'},repo.getProjectAssetSaveToken(saved.id)!);
    assert.equal(revised.id,saved.id);assert.equal(revised.installed,false);
    await assert.rejects(repo.saveSessionSourceProject({...input,id:saved.id,supported_types:['flashcard','flashcard']},repo.getProjectAssetSaveToken(saved.id)!),/distinct/);
    const reopened=await OfflineSqliteDatabase.open({backend});
    try{
      const recovered=new StudyRepository(reopened).listSessionSourceProjects();
      assert.equal(recovered.length,1);assert.equal(recovered[0].name,'Revised');assert.deepEqual(recovered[0].files,revised.files);assert.equal(recovered[0].installed,false);
    }finally{reopened.close();}
  }finally{db.close();}
});


test('verified React source project retains framework and multi-type metadata across install and reopen',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db),starter=createSessionStarter(['flashcard','multiple_choice'],'react');
    const saved=await repo.saveSessionSourceProject({name:'React fixture',description:'',framework:'react',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const installed=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.framework,'react');assert.equal(installed.installed,true);
    const reopened=await OfflineSqliteDatabase.open({backend});try{const project=new StudyRepository(reopened).listSessionSourceProjects()[0];assert.equal(project.framework,'react');assert.deepEqual(project.files,installed.files);}finally{reopened.close();}
  }finally{db.close();}
});


test('Canvas source project retains verified framework through save install and reopen',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db),starter=createSessionStarter(['flashcard','multiple_choice'],'canvas2d');
    const saved=await repo.saveSessionSourceProject({name:'Canvas fixture',description:'',framework:'canvas2d',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const installed=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.framework,'canvas2d');assert.equal(installed.installed,true);
    const reopened=await OfflineSqliteDatabase.open({backend});try{const project=new StudyRepository(reopened).listSessionSourceProjects()[0];assert.equal(project.framework,'canvas2d');assert.deepEqual(project.files,installed.files);}finally{reopened.close();}
  }finally{db.close();}
});


test('Web Components source project retains framework, scoped CSS and types through save install and reopen',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db),starter=createSessionStarter(['flashcard','multiple_choice'],'web_components');
    const saved=await repo.saveSessionSourceProject({name:'Element fixture',description:'',framework:'web_components',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const installed=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.framework,'web_components');assert.equal(installed.installed,true);
    const reopened=await OfflineSqliteDatabase.open({backend});try{const project=new StudyRepository(reopened).listSessionSourceProjects()[0];assert.equal(project.framework,'web_components');assert.deepEqual(project.files,installed.files);}finally{reopened.close();}
  }finally{db.close();}
});


test('session source deletion rejects stale tokens and non-session records before compiling',async()=>{
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  try{
    await repo.ensureBuiltinGameModules();
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const saved=await repo.saveSessionSourceProject({name:'Original',description:'',framework:'vanilla',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const stale=repo.getProjectAssetSaveToken(saved.id)!;
    const revised=await repo.saveSessionSourceProject({...saved,name:'Revised'},stale);
    await assert.rejects(()=>repo.retainSessionRunnableAndDeleteSource(stale),LocalLibraryConflictError);
    await assert.rejects(()=>repo.retainSessionRunnableAndDeleteSource(repo.getProjectAssetSaveToken('standard')!),/editable session/);
    assert.deepEqual(repo.getSavedSessionProject(saved.id),revised);
    assert.equal(repo.listSessionRunnableProjects().length,0);
  }finally{db.close();}
});

import {CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS} from '../engine/runtime/sessionCompatibility';
import {buildSavedSessionRunnableApp} from '../engine/runtime/sessionRunnableBuilder';
import {parseSessionRunnableApp} from '../engine/runtime/sessionRunnableImport';

test('session_requirements persist across reopen, retain-as-runnable v2 conversion, and full library backup/restore',async()=>{
  const prevFetch=globalThis.fetch;
  globalThis.fetch=async(input:RequestInfo|URL)=>{
    if(String(input)==='/assets/studyverse-session-host-v1.js'){
      return new Response('/* stub */window.StudyVerseSessionStandalone={startStandaloneSession(){}};');
    }
    throw new Error('Unexpected fetch: '+String(input));
  };
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const saved=await repo.saveSessionSourceProject({
      name:'Continuous Source',
      description:'Requires continuous encounter',
      framework:'vanilla',
      supported_types:['flashcard','multiple_choice'],
      installed:false,
      session_requirements:CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      source_code:starter.files[0].content,
      files:starter.files,
      entry_file:starter.entryFile,
    },null);
    assert.deepEqual(saved.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);

    const backup=repo.exportFullBackup();
    const html=await buildSavedSessionRunnableApp(saved);
    const parsed=parseSessionRunnableApp(html);
    assert.equal(parsed.manifest.version,2);
    assert.deepEqual(parsed.manifest.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);

    const retained=await repo.retainSessionRunnableAndDeleteSource(repo.getProjectAssetSaveToken(saved.id)!);
    assert.equal(retained.is_compiled_app,true);
    assert.deepEqual(retained.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);

    const restoredDb=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});
    try{
      const restoredRepo=new StudyRepository(restoredDb);
      await restoredRepo.restoreFullBackup(backup);
      const restored=restoredRepo.getSavedSessionProject(saved.id);
      assert.deepEqual(restored?.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
    }finally{restoredDb.close();}
  }finally{
    globalThis.fetch=prevFetch;
    db.close();
  }
});
