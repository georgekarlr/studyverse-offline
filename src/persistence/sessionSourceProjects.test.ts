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


import {BOSS_ARENA_REQUIREMENTS} from '../engine/runtime/sessionRequirements';
import {createBossArena3dStarter} from '../engine/runtime/bossArena3dStarter';
import {createDraftSnapshotFromModule,isGameProjectDraftDirty} from '../engine/gameProjectDraft';
import {FullLibraryBackupSchema} from '../engine/schemas';

test('session requirements persist through edited source, CAS, reopen and validated backup restore',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);
  try{
    const starter=createBossArena3dStarter();
    const saved=await repo.saveSessionSourceProject({name:'Renamed arena',description:'',framework:starter.framework,supported_types:starter.supportedTypes,installed:false,files:starter.files,entry_file:starter.entryFile,source_code:starter.files.find(f=>f.path===starter.entryFile)!.content},null);
    assert.deepEqual(saved.session_requirements,BOSS_ARENA_REQUIREMENTS);
    const token=repo.getProjectAssetSaveToken(saved.id)!;
    const draft=createDraftSnapshotFromModule(saved);
    assert.deepEqual(draft.sessionRequirements,BOSS_ARENA_REQUIREMENTS);
    assert.ok(isGameProjectDraftDirty({...draft,sessionRequirements:{...BOSS_ARENA_REQUIREMENTS,defaultMode:'mastery'}},draft));
    const files=starter.files.map(f=>f.path===starter.entryFile?{...f,content:f.content+'\n// edited'}:f);
    const revised=await repo.saveSessionSourceProject({...saved,files,source_code:files.find(f=>f.path===starter.entryFile)!.content,session_requirements:{...BOSS_ARENA_REQUIREMENTS,defaultMode:'mastery'}},token);
    assert.equal(revised.session_requirements?.defaultMode,'mastery');
    await assert.rejects(repo.saveSessionSourceProject({...revised,name:'Stale'},token),LocalLibraryConflictError);
    const reopened=await OfflineSqliteDatabase.open({backend});try{assert.deepEqual(new StudyRepository(reopened).getSavedSessionProject(saved.id)?.session_requirements,revised.session_requirements);}finally{reopened.close();}
    const parsed=FullLibraryBackupSchema.parse(repo.exportFullBackup());
    assert.deepEqual(parsed.game_modules?.find(m=>m.id===saved.id)?.session_requirements,revised.session_requirements);
    const restored=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});try{const target=new StudyRepository(restored);await target.restoreFullBackup(parsed as ReturnType<typeof repo.exportFullBackup>);assert.deepEqual(target.getSavedSessionProject(saved.id)?.session_requirements,revised.session_requirements);assert.equal(target.getSavedSessionProject(saved.id)?.installed,false);}finally{restored.close();}
    const cleared=await repo.saveSessionSourceProject({...revised,session_requirements:null},repo.getProjectAssetSaveToken(saved.id)!);
    assert.equal(cleared.session_requirements,undefined);
  }finally{db.close();}
});


import {SESSION_MANIFEST_TAG,SESSION_CONFIG_TAG,SESSION_GUEST_TOKEN_SLOT,type SessionRunnableManifest} from '../engine/runtime/sessionRunnableContract';
import {buildSessionSandboxDocument} from '../engine/runtime/sessionSandboxDocument';
import {assertSessionRunnableRecord} from '../engine/runtime/sessionSourceValidation';
import {getSessionRecordRequirements} from '../engine/runtime/sessionProjectRequirements';

test('compiled version 2 import persists validated requirements and legacy version 1 stays compatible',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);
  try{
    const source=createSessionStarter(['flashcard','multiple_choice']);
    const guestDocument=buildSessionSandboxDocument({framework:'vanilla',...source,sourceCode:source.files.find(f=>f.path===source.entryFile)!.content},SESSION_GUEST_TOKEN_SLOT);
    const base={format:'studyverse-session-runnable-app' as const,game_type:'study_session' as const,name:'Compiled requirements fixture',bundle_name:null,description:'',framework:'vanilla' as const,supported_types:['flashcard','multiple_choice'] as ('flashcard'|'multiple_choice')[],built_at:'2026-12-08T00:00:00Z'};
    const manifest:SessionRunnableManifest={...base,version:2,session_requirements:BOSS_ARENA_REQUIREMENTS};
    const rawFor=(m:SessionRunnableManifest)=>SESSION_MANIFEST_TAG+JSON.stringify(m)+'</script>'+SESSION_CONFIG_TAG+JSON.stringify({manifest:m,guestDocument,queue:[]})+'</script>';
    const saved=await repo.saveSessionRunnableProject(rawFor(manifest));
    assert.equal(saved.installed,false);
    assert.deepEqual(saved.session_requirements,BOSS_ARENA_REQUIREMENTS);
    assert.deepEqual(getSessionRecordRequirements(saved),BOSS_ARENA_REQUIREMENTS);
    assert.deepEqual(assertSessionRunnableRecord(saved).manifest,manifest);
    assert.throws(()=>assertSessionRunnableRecord({...saved,session_requirements:undefined}),/metadata/);
    assert.throws(()=>assertSessionRunnableRecord({...saved,session_requirements:{...BOSS_ARENA_REQUIREMENTS,defaultMode:'mastery'}}),/metadata/);
    const installed=await repo.setSessionRunnableProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.installed,true);
    const legacy=await repo.saveSessionRunnableProject(rawFor({...base,version:1}));
    assert.equal(legacy.session_requirements,undefined);
    assert.equal(getSessionRecordRequirements(legacy),undefined);
    assert.equal(assertSessionRunnableRecord(legacy).manifest.version,1);
    const reopened=await OfflineSqliteDatabase.open({backend});
    try{
      const fresh=new StudyRepository(reopened);
      assert.deepEqual(fresh.getSavedSessionProject(saved.id)?.session_requirements,BOSS_ARENA_REQUIREMENTS);
      assert.equal(fresh.getSavedSessionProject(legacy.id)?.session_requirements,undefined);
    }finally{reopened.close();}
    const backup=FullLibraryBackupSchema.parse(repo.exportFullBackup());
    await repo.restoreFullBackup(backup as ReturnType<typeof repo.exportFullBackup>);
    const restored=repo.getSavedSessionProject(saved.id)!;
    assert.equal(restored.installed,false);
    assert.deepEqual(assertSessionRunnableRecord(restored).manifest,manifest);
  }finally{db.close();}
});
