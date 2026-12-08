import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryPersistenceBackend,OfflineSqliteDatabase } from '../persistence/sqliteDatabase';
import { StudyRepository } from '../persistence/repository';
import {createSessionStarter} from '../engine/runtime/sessionAuthoring';
import {SESSION_FRAMEWORKS} from '../engine/runtime/sessionFrameworkPolicy';
import {buildSessionSandboxDocument} from '../engine/runtime/sessionSandboxDocument';
import {SESSION_MANIFEST_TAG,SESSION_CONFIG_TAG,SESSION_GUEST_TOKEN_SLOT,type SessionRunnableManifest} from '../engine/runtime/sessionRunnableContract';
import {LocalLibraryConflictError} from '../persistence/sqliteDatabase';
import { createAdventureStarter } from '../engine/runtime/adventureAuthoring';
import { createIndependentStarter } from '../engine/runtime/independentAuthoring';
import { buildIndependentSandboxDocument } from '../engine/runtime/independentSandboxDocument';
import {
  INDEPENDENT_CONFIG_TAG,
  INDEPENDENT_TOKEN_SLOT,
  INDEPENDENT_MANIFEST_TAG,
  type IndependentRunnableManifest,
} from '../engine/runtime/independentRunnableContract';
import { buildAdventureSandboxDocument } from '../engine/runtime/adventureSandboxDocument';
import {
  ADVENTURE_CONFIG_TAG,
  ADVENTURE_MANIFEST_TAG,
  ADVENTURE_TOKEN_SLOT,
  type AdventureRunnableManifest,
} from '../engine/runtime/adventureRunnableContract';
import type {FullLibraryBackup,GameModuleRecord} from '../types/study';
import { exportLibraryBackupJson,prepareLibraryBackup,readLibraryBackupFile,restoreReviewedLibraryBackup,LIBRARY_BACKUP_LIMITS } from './libraryBackupService';
async function setup(){
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();return {db,repo,backend};
}
async function addAsset(repo:StudyRepository){
  const bytes=new Uint8Array(33);bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  return repo.saveCustomGameModuleWithAssets({name:'Protected project',description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'},{expected:null,inputs:[{path:'texture.png',bytes}],budget:LIBRARY_BACKUP_LIMITS.project});
}
test('public backup preserves v1 compatibility and reviews without replacing library',async()=>{
  const {db,repo}=await setup();const raw=await exportLibraryBackupJson(repo);
  assert.equal(JSON.parse(raw).backup_version,1);
  const review=await prepareLibraryBackup(raw);
  assert.equal(review.review.version,1);
  await repo.savePreferences({...repo.getPreferences(),theme:'light'});
  assert.equal(repo.getPreferences().theme,'light');
  await restoreReviewedLibraryBackup(repo,review);
  assert.equal(repo.getPreferences().theme,'dark');db.close();
});
test('public v2 roundtrip includes all assets and confirmed complete v1 can replace them',async()=>{
  const source=await setup(),target=await setup();
  const legacy=await exportLibraryBackupJson(target.repo);
  const saved=await addAsset(source.repo);
  const raw=await exportLibraryBackupJson(source.repo);
  const reviewed=await prepareLibraryBackup(raw);
  assert.equal(reviewed.review.version,2);assert.equal(reviewed.review.assetFiles,1);
  assert.deepEqual(target.repo.listAssetBearingModuleIds(),[]);
  await restoreReviewedLibraryBackup(target.repo,reviewed);
  assert.deepEqual(target.repo.listAssetBearingModuleIds(),[saved.module.id]);
  assert.deepEqual((await target.db.readProjectAssets(saved.module.id,LIBRARY_BACKUP_LIMITS.project))?.assets,saved.revision?.assets);
  assert.equal(JSON.parse(await exportLibraryBackupJson(target.repo)).backup_version,2);
  await restoreReviewedLibraryBackup(target.repo,await prepareLibraryBackup(legacy));
  assert.deepEqual(target.repo.listAssetBearingModuleIds(),[]);
  assert.equal(JSON.parse(await exportLibraryBackupJson(target.repo)).backup_version,1);
  source.db.close();target.db.close();
});
test('unsupported version and disguised v1 assets are rejected; restored binary install flags reset',async()=>{
  const {db,repo}=await setup();
  const v1=JSON.parse(await exportLibraryBackupJson(repo));
  for(const value of [{...v1,backup_version:3},{...v1,game_assets:[]},{...v1,game_modules:[{...v1.game_modules[0],assets:[]}]}])await assert.rejects(()=>prepareLibraryBackup(JSON.stringify(value)));
  const saved=await addAsset(repo),v2=JSON.parse(await exportLibraryBackupJson(repo));
  v2.library.game_modules.find((m:{id:string})=>m.id===saved.module.id).installed=true;
  const reviewed=await prepareLibraryBackup(JSON.stringify(v2));
  await restoreReviewedLibraryBackup(repo,reviewed);
  assert.equal(repo.listGameModules().find(m=>m.id===saved.module.id)?.installed,false);
  assert.deepEqual(repo.listAssetBearingModuleIds(),[saved.module.id]);db.close();
});
test('file size and malformed UTF-8 rejected before confirmation',async()=>{
  let reads=0;
  await assert.rejects(()=>readLibraryBackupFile({size:LIBRARY_BACKUP_LIMITS.maxJsonBytes+1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0);}}),/20 MiB/i);
  assert.equal(reads,0);
  await assert.rejects(()=>readLibraryBackupFile({size:2,arrayBuffer:async()=>Uint8Array.of(0xc0,0xaf).buffer}),/UTF-8/i);
});
test('old v1 backup without game modules cannot erase asset-bearing projects',async()=>{
  const {db,repo}=await setup();
  const legacy=JSON.parse(await exportLibraryBackupJson(repo));delete legacy.game_modules;
  const saved=await addAsset(repo);
  await assert.rejects(()=>restoreReviewedLibraryBackup(repo,preparePlaceholder(legacy)),/asset restore/i);
  assert.deepEqual(repo.listAssetBearingModuleIds(),[saved.module.id]);db.close();
});
function preparePlaceholder(value:unknown){return {raw:JSON.stringify(value),review:{version:1 as const,studySets:0,gameModules:null,assetProjects:0,assetFiles:0}};}

test('v1 and v2 roundtrip retain every session framework and mixed types with restored session games uninstalled',async()=>{
  const source=await setup(),target=await setup();
  try{
    const saved:GameModuleRecord[]=[];
    for(const framework of SESSION_FRAMEWORKS.map(f=>f.id)){
      const starter=createSessionStarter(['flashcard','multiple_choice'],framework);
      const game=await source.repo.saveSessionSourceProject({name:'Session '+framework,description:'Fixture',framework,supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
      saved.push(await source.repo.setSessionSourceProjectInstalled(source.repo.getProjectAssetSaveToken(game.id)!,true));
    }
    const verify=()=>{
      const restored=target.repo.listSessionSourceProjects();
      assert.equal(restored.length,4);
      for(const before of saved){
        const after=restored.find(m=>m.id===before.id)!;
        assert.equal(after.game_type,'study_session');assert.equal(after.framework,before.framework);
        assert.deepEqual(after.supported_types,before.supported_types);assert.deepEqual(after.files,before.files);
        assert.equal(after.entry_file,before.entry_file);assert.equal(after.source_code,before.source_code);assert.equal(after.installed,false);
      }
      assert.equal(target.repo.listGameModules({integrationType:'study_session'}).length,4);
      assert.ok(target.repo.listGameModules({integrationType:'study_session'}).every(m=>!m.installed));
    };
    const v1=await exportLibraryBackupJson(source.repo);
    assert.equal(JSON.parse(v1).backup_version,1);
    const legacy=JSON.parse(v1) as FullLibraryBackup;
    for(const module of legacy.game_modules??[])if(module.game_type==='study_session')module.installed=true;
    await restoreReviewedLibraryBackup(target.repo,await prepareLibraryBackup(JSON.stringify(legacy)));verify();
    const asset=await addAsset(source.repo);
    const v2=await exportLibraryBackupJson(source.repo);
    const reviewed=await prepareLibraryBackup(v2);assert.equal(reviewed.review.version,2);
    await restoreReviewedLibraryBackup(target.repo,reviewed);verify();
    assert.deepEqual((await target.db.readProjectAssets(asset.module.id,LIBRARY_BACKUP_LIMITS.project))?.assets,asset.revision?.assets);
    const reopened=await OfflineSqliteDatabase.open({backend:target.backend});
    try{assert.equal(new StudyRepository(reopened).listSessionSourceProjects().length,4);}finally{reopened.close();}
    // Reinstall only the exact restored revision, then validate it is publicly listed and installed.
    const installed=await target.repo.setSessionSourceProjectInstalled(target.repo.getProjectAssetSaveToken(saved[0].id)!,true);
    assert.equal(installed.installed,true);
    assert.equal(target.repo.listGameModules().some(m=>m.id===installed.id&&m.installed),true);
  }finally{source.db.close();target.db.close();}
});
test('malformed session backup is rejected in review and direct restore before existing records are replaced',async()=>{
  const source=await setup(),target=await setup();
  try{
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const game=await source.repo.saveSessionSourceProject({name:'Session',description:'',framework:'vanilla',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const raw=await exportLibraryBackupJson(source.repo);
    const old=await target.repo.saveSessionSourceProject({name:'Keep existing',description:'',framework:'vanilla',supported_types:['flashcard'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const mutations:Array<(m:NonNullable<FullLibraryBackup['game_modules']>[number])=>void>=[
      m=>{m.supported_types=['flashcard','flashcard'];},
      m=>{m.is_compiled_app=true;m.compiled_html='<html></html>';},
      m=>{m.entry_file='missing.js';},
      m=>{m.source_code='different entry';},
      m=>{m.files?.push({...m.files[0]});},
      m=>{m.files?.push({path:'../outside.js',content:''});},
      m=>{m.files?.push({path:'unsupported.html',content:'<p></p>'});},
      m=>{m.files?.push({path:'src/bad.json',content:'{'});},
      m=>{m.is_builtin=true;},
    ];
    for(const mutate of mutations){
      const backup=JSON.parse(raw) as FullLibraryBackup;mutate(backup.game_modules!.find(m=>m.id===game.id)!);
      await assert.rejects(()=>prepareLibraryBackup(JSON.stringify(backup)));
      await assert.rejects(()=>target.repo.restoreFullBackup(backup,{replaceAssetProjects:true}));
      assert.equal(target.repo.listSessionSourceProjects()[0].id,old.id);
    }
    const reactStarter=createSessionStarter(['flashcard','multiple_choice'],'react');
    const reactGame=await source.repo.saveSessionSourceProject({name:'Session React',description:'',framework:'react',supported_types:['flashcard','multiple_choice'],installed:false,source_code:reactStarter.files[0].content,files:reactStarter.files,entry_file:reactStarter.entryFile},null);
    const asset=await addAsset(source.repo),v2=JSON.parse(await exportLibraryBackupJson(source.repo));
    v2.game_assets.find((p:{moduleId:string})=>p.moduleId===asset.module.id).moduleId=reactGame.id;
    await assert.rejects(()=>prepareLibraryBackup(JSON.stringify(v2)),/editable Standard or Vanilla Session project/);
    assert.equal(target.repo.listSessionSourceProjects()[0].id,old.id);
  }finally{source.db.close();target.db.close();}
});


function compiledSessionFixture(framework:GameModuleRecord['framework']):string{
  const manifest:SessionRunnableManifest={format:'studyverse-session-runnable-app',version:1,game_type:'study_session',name:'Compiled '+framework,bundle_name:'Fixture bundle',description:'Fixture',framework,supported_types:['flashcard','multiple_choice'],built_at:'2026-12-04T00:00:00Z'};
  const starter=createSessionStarter(manifest.supported_types,framework);
  const guestDocument=buildSessionSandboxDocument({framework,sourceCode:'',...starter},SESSION_GUEST_TOKEN_SLOT);
  const json=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c');
  return SESSION_MANIFEST_TAG+json(manifest)+'</script>'+SESSION_CONFIG_TAG+json({manifest,guestDocument,queue:[]})+'</script><script>throw Error("Untrusted outer host");</script>';
}

test('compiled session import persists all four frameworks, uses exact revision installation and survives v1/v2 backup with explicit reinstallation',async()=>{
  const source=await setup(),target=await setup();
  try{
    const saved:GameModuleRecord[]=[];
    for(const {id:framework} of SESSION_FRAMEWORKS){
      const raw=compiledSessionFixture(framework);
      const module=await source.repo.saveSessionRunnableProject(raw);
      assert.equal(module.installed,false);assert.equal(module.is_compiled_app,true);
      assert.equal(module.compiled_html,raw);assert.equal(module.source_code,'');assert.equal(module.files,undefined);
      const token=source.repo.getProjectAssetSaveToken(module.id)!;
      saved.push(await source.repo.setSessionRunnableProjectInstalled(token,true));
      await assert.rejects(()=>source.repo.setSessionRunnableProjectInstalled(token,false),LocalLibraryConflictError);
    }
    assert.equal(source.repo.listSessionSourceProjects().length,0);
    assert.equal(source.repo.listGameModules({integrationType:'study_session'}).length,4);
    const verify=()=>{
      const restored=target.repo.listSessionRunnableProjects();
      assert.equal(restored.length,4);
      for(const before of saved){
        const after=restored.find(m=>m.id===before.id)!;
        assert.equal(after.compiled_html,before.compiled_html);assert.equal(after.framework,before.framework);
        assert.deepEqual(after.supported_types,before.supported_types);assert.equal(after.installed,false);
        assert.equal(after.source_code,'');assert.equal(after.files,undefined);
      }
      assert.equal(target.repo.listGameModules({integrationType:'study_session'}).length,4);
      assert.ok(target.repo.listGameModules({integrationType:'study_session'}).every(m=>!m.installed));
    };
    const v1=await exportLibraryBackupJson(source.repo);
    assert.equal(JSON.parse(v1).backup_version,1);
    await restoreReviewedLibraryBackup(target.repo,await prepareLibraryBackup(v1));verify();
    await addAsset(source.repo);
    const v2=await exportLibraryBackupJson(source.repo);
    assert.equal(JSON.parse(v2).backup_version,2);
    await restoreReviewedLibraryBackup(target.repo,await prepareLibraryBackup(v2));verify();
    const reopened=await OfflineSqliteDatabase.open({backend:target.backend});
    try{assert.equal(new StudyRepository(reopened).listSessionRunnableProjects().length,4);}finally{reopened.close();}
    assert.equal((await target.repo.setSessionRunnableProjectInstalled(target.repo.getProjectAssetSaveToken(saved[0].id)!,true)).installed,true);
    assert.equal(target.repo.listGameModules().some(m=>m.id===saved[0].id&&m.installed),true);
  }finally{source.db.close();target.db.close();}
});

test('compiled session import and restore reject malformed or mismatched records without mutating the library',async()=>{
  const source=await setup(),target=await setup();
  try{
    const raw=compiledSessionFixture('vanilla'),saved=await source.repo.saveSessionRunnableProject(raw);
    const prior=await target.repo.saveSessionRunnableProject(raw);
    await assert.rejects(()=>target.repo.saveSessionRunnableProject('<html></html>'),/metadata/);
    const backup=await exportLibraryBackupJson(source.repo);
    const mutations:Array<(m:NonNullable<FullLibraryBackup['game_modules']>[number])=>void>=[
      m=>{m.name='Different';},m=>{m.framework='react';},m=>{m.supported_types=['flashcard'];},
      m=>{m.source_code='editable source';},m=>{m.files=[];},m=>{m.portable_package='other';},
      m=>{m.compiled_html='<html></html>';},m=>{m.is_compiled_app=false;},
    ];
    for(const mutate of mutations){
      const invalid=JSON.parse(backup) as FullLibraryBackup;mutate(invalid.game_modules!.find(m=>m.id===saved.id)!);
      await assert.rejects(()=>prepareLibraryBackup(JSON.stringify(invalid)));
      await assert.rejects(()=>target.repo.restoreFullBackup(invalid,{replaceAssetProjects:true}));
      assert.deepEqual(target.repo.listSessionRunnableProjects().map(m=>m.id),[prior.id]);
    }
  }finally{source.db.close();target.db.close();}
});

test('v3 source/save/receipt roundtrip and v1/v2 protection against silent save loss',async()=>{
  const source=await setup(),target=await setup();
  try{
    const legacyV1Raw=await exportLibraryBackupJson(source.repo);
    const legacyNoModules=JSON.parse(legacyV1Raw) as FullLibraryBackup;
    delete legacyNoModules.game_modules;

    const starter=createAdventureStarter(['multiple_choice']);
    const adv=await target.repo.saveAdventureSourceProject({
      name:'Adventure World',
      description:'Fixture',
      framework:'vanilla',
      supported_types:['multiple_choice'],
      state_version:2,
      installed:false,
      source_code:starter.files.find(f=>f.path===starter.entryFile)?.content||'',
      files:starter.files,
      entry_file:starter.entryFile,
    },null);

    await assert.rejects(async()=>target.repo.exportFullBackup(),/v1\/v2 backup/i);

    const set=await target.repo.createStudySet({
      title:'Backup Guard Set',
      description:'',
      subject:'General',
      tags:[],
      items:[{
        item_type:'multiple_choice',
        content:{question:'2+2',options:[{id:'a',text:'3'},{id:'b',text:'4'}]},
        answer_key:{grading_policy:'auto',evaluator:{strategy:'single_choice',correct_choice_id:'b'}},
      }],
    });
    const launchToken=target.repo.getAdventureLaunchToken(adv.id);
    const savePort=target.repo.createScopedGameSavePort(launchToken);
    await savePort.write({
      scope:{moduleId:adv.id,integrationType:'study_adventure'},
      expectedRevision:null,
      stateVersion:2,
      state:{xp:15},
      expectedLaunchToken:launchToken,
    });
    await target.repo.recordAdventureActivityCompletion({
      activityId:'act_backup_guard',
      moduleId:adv.id,
      studySetId:set.id,
      completionFingerprint:'fp_backup_guard',
      startedAt:'2026-12-04T00:00:00.000Z',
      attempts:[{
        studySetId:set.id,
        studyItemId:set.items[0].id,
        itemType:'multiple_choice',
        strategy:'single_choice',
        userResponse:{kind:'single_choice',choiceId:'b'},
        isCorrect:true,
        isCompletionOnly:false,
        score:1,
      }],
      summary:{
        completedCount:1,
        gradedCount:1,
        correctCount:1,
        avgAccuracy:100,
        completionUnits:1,
        gradedUnits:1,
      },
    });

    await assert.rejects(async()=>target.repo.exportFullBackup(),/v1\/v2 backup/i);

    const asset=await addAsset(target.repo);
    const raw=await exportLibraryBackupJson(target.repo),reviewed=await prepareLibraryBackup(raw);
    assert.equal(reviewed.review.version,3);assert.equal(reviewed.review.gameSaves,1);assert.equal(reviewed.review.activityReceipts,1);assert.equal(reviewed.review.assetFiles,1);
    await restoreReviewedLibraryBackup(source.repo,reviewed);
    assert.equal(source.repo.getSavedAdventureProject(adv.id)?.state_version,2);
    assert.equal(source.repo.getSavedAdventureProject(adv.id)?.installed,false);
    assert.deepEqual(await source.repo.readGameSave({moduleId:adv.id,integrationType:'study_adventure'}),await savePort.read({moduleId:adv.id,integrationType:'study_adventure'}));
    assert.deepEqual(source.repo.listActivityReceipts(adv.id),target.repo.listActivityReceipts(adv.id));
    assert.deepEqual(source.repo.listAssetBearingModuleIds(),[asset.module.id]);
    assert.equal(source.repo.getStorageStats().studySessions,1);
    for(const mutate of [
      (v:any)=>v.game_saves.push(v.game_saves[0]),
      (v:any)=>{v.game_saves[0].moduleId='missing';},
      (v:any)=>{v.activity_receipts[0].summary.gradedUnits=99;},
      (v:any)=>{v.library.game_modules.find((m:any)=>m.id===adv.id).source_code='wrong';},
    ]){
      const invalid=JSON.parse(raw);mutate(invalid);
      await assert.rejects(()=>prepareLibraryBackup(JSON.stringify(invalid)));
      await assert.rejects(()=>source.repo.restoreSaveLibraryBackupJson(JSON.stringify(invalid),LIBRARY_BACKUP_LIMITS));
      assert.equal(source.repo.listActivityReceipts(adv.id).length,1);
    }
    // The existing binary backup contract blocks module-omitting restores
    // when asset projects exist. Remove only the added fixture to exercise
    // the legacy save-preservation path below.
    await target.repo.deleteCustomGameModuleWithAssets(target.repo.getProjectAssetSaveToken(asset.module.id)!);
    // v1 backup with game_modules must refuse replacement when saves/receipts/adventure exist
    const preparedLegacy=await prepareLibraryBackup(legacyV1Raw);
    await assert.rejects(()=>restoreReviewedLibraryBackup(target.repo,preparedLegacy),/discard existing game saves/i);

    // v1 backup omitting game_modules preserves existing adventure modules, saves, and receipts
    await restoreReviewedLibraryBackup(target.repo,await prepareLibraryBackup(JSON.stringify(legacyNoModules)));
    assert.equal(target.repo.listAdventureProjects().length,1);
    const preservedSave=await savePort.read({moduleId:adv.id,integrationType:'study_adventure'});
    assert.equal(preservedSave?.revision,1);
    assert.deepEqual(preservedSave?.state,{xp:15});
    assert.equal(target.repo.listActivityReceipts(adv.id).length,1);
  }finally{source.db.close();target.db.close();}
});

test('v3 backup preserves independent source, compiled apps, and saves with zero study sets and rejects malformed independent entries', async () => {
  const source = await setup();
  const target = await setup();
  try {
    assert.equal(source.repo.listStudySets().length, 0);
    const starter = createIndependentStarter('vanilla');
    const srcGame = await source.repo.saveIndependentSourceProject(
      {
        name: 'Independent Source',
        description: 'Zero-study game',
        framework: 'vanilla',
        supported_types: [],
        installed: false,
        state_version: 3,
        source_code: starter.files.find((f) => f.path === starter.entryFile)?.content || '',
        files: starter.files,
        entry_file: starter.entryFile,
      },
      null
    );
    await source.repo.setIndependentProjectInstalled(source.repo.getProjectAssetSaveToken(srcGame.id)!, true);

    const manifest: IndependentRunnableManifest = {
      format: 'studyverse-independent-runnable-app',
      version: 1,
      game_type: 'independent',
      name: 'Compiled Independent',
      bundle_name: 'Standalone bundle',
      description: 'Compiled arcade',
      framework: 'vanilla',
      supported_types: [],
      state_version: 2,
      built_at: '2026-12-08T00:00:00Z',
    };
    const guestDoc = buildIndependentSandboxDocument({ framework: 'vanilla', sourceCode: '', ...starter }, INDEPENDENT_TOKEN_SLOT);
    const escapeScriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
    const compiledRaw =
      INDEPENDENT_MANIFEST_TAG +
      escapeScriptJson(manifest) +
      '</script>' +
      INDEPENDENT_CONFIG_TAG +
      escapeScriptJson({ manifest, guestDocument: guestDoc }) +
      '</script><script>throw Error("Untrusted outer host");</script>';
    const compiledGame = await source.repo.saveIndependentRunnableProject(compiledRaw);
    await source.repo.setIndependentProjectInstalled(source.repo.getProjectAssetSaveToken(compiledGame.id)!, true);

    const token = source.repo.getAdventureLaunchToken(srcGame.id);
    const saveRes = await source.repo.createScopedGameSavePort(token).write({
      scope: { moduleId: srcGame.id, integrationType: 'independent' },
      expectedRevision: null,
      stateVersion: 3,
      state: { highScore: 777 },
      expectedLaunchToken: token ?? undefined,
    });
    assert.equal(saveRes.ok, true);

    const raw = await exportLibraryBackupJson(source.repo);
    const reviewed = await prepareLibraryBackup(raw);
    assert.equal(reviewed.review.version, 3);
    assert.equal(reviewed.review.gameSaves, 1);
    assert.equal(reviewed.review.studySets, 0);

    await restoreReviewedLibraryBackup(target.repo, reviewed);
    assert.equal(target.repo.listStudySets().length, 0);
    assert.equal(target.repo.listIndependentSourceProjects().length, 1);
    assert.equal(target.repo.listIndependentRunnableProjects().length, 1);
    assert.equal(target.repo.getSavedIndependentProject(srcGame.id)?.installed, false);
    assert.equal(target.repo.getSavedIndependentProject(srcGame.id)?.state_version, 3);
    assert.equal(target.repo.getSavedIndependentProject(compiledGame.id)?.installed, false);
    assert.deepEqual(
      (await target.repo.readGameSave({ moduleId: srcGame.id, integrationType: 'independent' }))?.state,
      { highScore: 777 }
    );

    const invalidMutations: Array<(b: any) => void> = [
      (b) => {
        b.library.game_modules.find((m: any) => m.id === srcGame.id).supported_types = ['multiple_choice'];
      },
      (b) => {
        b.library.game_modules.find((m: any) => m.id === compiledGame.id).source_code = 'extra';
      },
      (b) => {
        b.game_saves[0].integrationType = 'study_adventure';
      },
    ];
    for (const mutate of invalidMutations) {
      const broken = JSON.parse(raw);
      mutate(broken);
      await assert.rejects(() => prepareLibraryBackup(JSON.stringify(broken)));
      await assert.rejects(() => target.repo.restoreSaveLibraryBackupJson(JSON.stringify(broken), LIBRARY_BACKUP_LIMITS));
    }
  } finally {
    source.db.close();
    target.db.close();
  }
});

test('P09.3 mixed 4-category v3 backup round-trip preserves PNG assets, legacy multi-type, retired built-ins, saves, and pending/acked receipts across reopen', async () => {
  const source = await setup();
  const target = await setup();
  try {
    const studySet = await source.repo.createStudySet({
      title: 'Unified Library Set',
      description: 'Backup fidelity check',
      subject: 'Science',
      tags: ['p09'],
      items: [{
        item_type: 'multiple_choice',
        content: { question: 'H2O is?', options: [{ id: 'a', text: 'Water' }, { id: 'b', text: 'Salt' }] },
        answer_key: { grading_policy: 'auto', evaluator: { strategy: 'single_choice', correct_choice_id: 'a' } },
      }],
    });

    // Legacy multi-type Standard module + retired built-in in SQLite
    const now = '2026-12-07T00:00:00.000Z';
    source.db.raw.run(
      `INSERT INTO game_modules (
        id, name, bundle_name, description, game_type, framework, supported_types_json,
        installed, is_builtin, source_code, files_json, entry_file, created_at, updated_at
      ) VALUES (?, ?, NULL, '', 'standard_study', 'vanilla', ?, 1, 0, ?, NULL, NULL, ?, ?)`,
      ['legacy_std_multi', 'Legacy Std Multi', JSON.stringify(['flashcard', 'multiple_choice']), 'export function renderGame() {}', now, now]
    );
    source.db.raw.run(
      `INSERT INTO game_modules (
        id, name, bundle_name, description, game_type, framework, supported_types_json,
        installed, is_builtin, source_code, files_json, entry_file, created_at, updated_at
      ) VALUES (?, ?, NULL, '', 'standard_study', 'vanilla', ?, 0, 1, '', NULL, NULL, ?, ?)`,
      ['car_parking', 'Archived Car Parking', JSON.stringify(['multiple_choice']), now, now]
    );

    // Binary PNG-asset Standard project
    const pngMod = await addAsset(source.repo);

    // Session source (react) + Session compiled (vanilla)
    const sessReactStarter = createSessionStarter(['flashcard', 'multiple_choice'], 'react');
    const sessSrc = await source.repo.saveSessionSourceProject({
      name: 'Session React',
      description: '',
      framework: 'react',
      supported_types: ['flashcard', 'multiple_choice'],
      installed: false,
      source_code: sessReactStarter.files[0].content,
      files: sessReactStarter.files,
      entry_file: sessReactStarter.entryFile,
    }, null);
    await source.repo.setSessionSourceProjectInstalled(source.repo.getProjectAssetSaveToken(sessSrc.id)!, true);
    const sessCompiled = await source.repo.saveSessionRunnableProject(compiledSessionFixture('vanilla'));
    await source.repo.setSessionRunnableProjectInstalled(source.repo.getProjectAssetSaveToken(sessCompiled.id)!, true);

    // Adventure compiled with save + pending & acknowledged receipts
    const advManifest: AdventureRunnableManifest = {
      format: 'studyverse-adventure-runnable-app',
      version: 1,
      game_type: 'study_adventure',
      name: 'Adventure Compiled',
      bundle_name: null,
      description: '',
      framework: 'vanilla',
      supported_types: ['multiple_choice'],
      state_version: 2,
      built_at: '2026-12-07T00:00:00Z',
    };
    const advStarter = createAdventureStarter(advManifest.supported_types, 'vanilla');
    const advGuest = buildAdventureSandboxDocument({ framework: 'vanilla', sourceCode: '', ...advStarter }, ADVENTURE_TOKEN_SLOT);
    const escJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
    const advRaw = ADVENTURE_MANIFEST_TAG + escJson(advManifest) + '</script>' + ADVENTURE_CONFIG_TAG + escJson({ manifest: advManifest, guestDocument: advGuest, queue: [] }) + '</script>';
    const advMod = await source.repo.saveAdventureRunnableProject(advRaw);
    await source.repo.setAdventureProjectInstalled(source.repo.getProjectAssetSaveToken(advMod.id)!, true);
    const advLaunch = source.repo.getAdventureLaunchToken(advMod.id)!;

    await source.repo.recordAdventureActivityCompletion({
      activityId: 'act_acked',
      moduleId: advMod.id,
      studySetId: studySet.id,
      completionFingerprint: 'fp_acked',
      startedAt: '2026-12-07T01:00:00.000Z',
      attempts: [{
        studySetId: studySet.id,
        studyItemId: studySet.items[0].id,
        itemType: 'multiple_choice',
        strategy: 'single_choice',
        userResponse: { kind: 'single_choice', choiceId: 'a' },
        isCorrect: true,
        isCompletionOnly: false,
        score: 1,
      }],
      summary: { completedCount: 1, gradedCount: 1, correctCount: 1, avgAccuracy: 100, completionUnits: 1, gradedUnits: 1 },
    });
    const advSaveWrite = await source.repo.createScopedGameSavePort(advLaunch).write({
      scope: { moduleId: advMod.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 2,
      state: { appliedReceiptIds: ['act_acked'], coins: 40 },
      expectedLaunchToken: advLaunch,
    });
    assert.equal(advSaveWrite.ok, true);
    if (advSaveWrite.ok) {
      const acked = await source.repo.acknowledgeActivityReceipt(advMod.id, 'act_acked', {
        expectedLaunchToken: advLaunch,
        committedRevision: advSaveWrite.record.revision,
      });
      assert.ok(acked?.acknowledgedAt);
    }
    await source.repo.recordAdventureActivityCompletion({
      activityId: 'act_pending',
      moduleId: advMod.id,
      studySetId: studySet.id,
      completionFingerprint: 'fp_pending',
      startedAt: '2026-12-07T02:00:00.000Z',
      attempts: [{
        studySetId: studySet.id,
        studyItemId: studySet.items[0].id,
        itemType: 'multiple_choice',
        strategy: 'single_choice',
        userResponse: { kind: 'single_choice', choiceId: 'a' },
        isCorrect: true,
        isCompletionOnly: false,
        score: 1,
      }],
      summary: { completedCount: 1, gradedCount: 1, correctCount: 1, avgAccuracy: 100, completionUnits: 1, gradedUnits: 1 },
    });

    // Independent source with save
    const indStarter = createIndependentStarter('vanilla');
    const indMod = await source.repo.saveIndependentSourceProject({
      name: 'Independent Source',
      description: '',
      framework: 'vanilla',
      supported_types: [],
      state_version: 4,
      installed: false,
      source_code: indStarter.files.find((f) => f.path === indStarter.entryFile)!.content,
      files: indStarter.files,
      entry_file: indStarter.entryFile,
    }, null);
    await source.repo.setIndependentProjectInstalled(source.repo.getProjectAssetSaveToken(indMod.id)!, true);
    const indLaunch = source.repo.getAdventureLaunchToken(indMod.id)!;
    assert.equal(
      (await source.repo.createScopedGameSavePort(indLaunch).write({
        scope: { moduleId: indMod.id, integrationType: 'independent' },
        expectedRevision: null,
        stateVersion: 4,
        state: { wave: 9 },
        expectedLaunchToken: indLaunch,
      })).ok,
      true
    );

    const raw = await exportLibraryBackupJson(source.repo);
    const prepared = await prepareLibraryBackup(raw);
    assert.equal(prepared.review.version, 3);
    assert.equal(prepared.review.studySets, 1);
    assert.equal(prepared.review.assetProjects, 1);
    assert.equal(prepared.review.assetFiles, 1);
    assert.equal(prepared.review.gameSaves, 2);
    assert.equal(prepared.review.activityReceipts, 2);

    await restoreReviewedLibraryBackup(target.repo, prepared);

    // Reopen durable backend and verify all 4 categories, retired built-in, legacy multi-type, saves, and receipt ack states
    const reopened = await OfflineSqliteDatabase.open({ backend: target.backend });
    try {
      const fresh = new StudyRepository(reopened);
      await fresh.ensureBuiltinGameModules();
      assert.equal(fresh.listStudySets().length, 1);
      const stdMods = fresh.listGameModules({ integrationType: 'standard_study' });
      assert.ok(stdMods.some((m) => m.id === 'legacy_std_multi' && m.supported_types.length === 2 && m.installed));
      assert.ok(stdMods.some((m) => m.id === pngMod.module.id && !m.installed));
      assert.equal(stdMods.some((m) => m.id === 'car_parking'), false);

      assert.equal(fresh.getSavedSessionProject(sessSrc.id)?.installed, false);
      assert.equal(fresh.getSavedSessionProject(sessCompiled.id)?.installed, false);
      assert.equal(fresh.getSavedAdventureProject(advMod.id)?.installed, false);
      assert.equal(fresh.getSavedIndependentProject(indMod.id)?.installed, false);
      assert.deepEqual(await fresh.readGameSave({ moduleId: advMod.id, integrationType: 'study_adventure' }), await source.repo.readGameSave({ moduleId: advMod.id, integrationType: 'study_adventure' }));
      assert.deepEqual(await fresh.readGameSave({ moduleId: indMod.id, integrationType: 'independent' }), await source.repo.readGameSave({ moduleId: indMod.id, integrationType: 'independent' }));
      assert.ok(fresh.getActivityReceipt('act_acked')?.acknowledgedAt);
      assert.equal(fresh.getActivityReceipt('act_pending')?.acknowledgedAt, null);
      assert.deepEqual((await reopened.readProjectAssets(pngMod.module.id, LIBRARY_BACKUP_LIMITS.project))?.assets, pngMod.revision?.assets);

      // Build a v2-only library and verify it cannot overwrite existing save-bearing records
      const v2Source = await setup();
      try {
        await addAsset(v2Source.repo);
        const v2Raw = await exportLibraryBackupJson(v2Source.repo);
        const v2Prepared = await prepareLibraryBackup(v2Raw);
        assert.equal(v2Prepared.review.version, 2);
        await assert.rejects(() => restoreReviewedLibraryBackup(fresh, v2Prepared), /discard existing game saves/i);
        assert.equal(fresh.listIndependentSourceProjects().length, 1);
      } finally {
        v2Source.db.close();
      }
    } finally {
      reopened.close();
    }
  } finally {
    source.db.close();
    target.db.close();
  }
});

function makeValidGlbBytes(): Uint8Array {
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  const bin = new Uint8Array(36);
  const f32 = new Float32Array(bin.buffer);
  f32.set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const j = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(28 + j + 36);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, j, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.fill(32, 20, 20 + j);
  out.set(json, 20);
  view.setUint32(20 + j, 36, true);
  view.setUint32(24 + j, 0x004e4942, true);
  out.set(bin, 28 + j);
  return out;
}

const PNG_1X1 = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

test('v2 and v3 backups roundtrip Vanilla Session PNG + GLB assets, preserve 1.5 MiB Session budget, reset install flags, and reject corrupt GLB', async () => {
  const source = await setup();
  const target = await setup();
  const prevBitmap = globalThis.createImageBitmap;
  (globalThis as unknown as { createImageBitmap?: unknown }).createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  try {
    const starter = createSessionStarter(['flashcard', 'multiple_choice'], 'vanilla');
    const saved = await source.repo.saveSessionSourceProjectWithAssets(
      {
        name: 'Session 3D Asset Pack',
        description: 'PNG + GLB backup test',
        framework: 'vanilla',
        supported_types: ['flashcard', 'multiple_choice'],
        installed: false,
        source_code: starter.files[0].content,
        files: starter.files,
        entry_file: starter.entryFile,
      },
      {
        expected: null,
        inputs: [
          { path: 'assets/tile.png', bytes: PNG_1X1 },
          { path: 'assets/trophy.glb', bytes: makeValidGlbBytes() },
        ],
        budget: LIBRARY_BACKUP_LIMITS.sessionProject!,
        backupLimits: LIBRARY_BACKUP_LIMITS,
      }
    );
    await source.repo.setSessionSourceProjectInstalled(source.repo.getProjectAssetSaveToken(saved.module.id)!, true);

    const v2Raw = await exportLibraryBackupJson(source.repo);
    const v2Parsed = JSON.parse(v2Raw);
    assert.equal(v2Parsed.backup_version, 2);
    const v2Reviewed = await prepareLibraryBackup(v2Raw);
    assert.equal(v2Reviewed.review.assetProjects, 1);
    assert.equal(v2Reviewed.review.assetFiles, 2);

    // Corrupt GLB in backup must fail during review
    const corruptBackup = JSON.parse(v2Raw);
    corruptBackup.game_assets[0].entries[1].dataBase64 = btoa('not-a-glb-bytes!');
    await assert.rejects(() => prepareLibraryBackup(JSON.stringify(corruptBackup)));

    // Restore v2 into clean target DB
    await restoreReviewedLibraryBackup(target.repo, v2Reviewed);
    const restoredSession = target.repo.getSavedSessionProject(saved.module.id)!;
    assert.equal(restoredSession.installed, false);
    const loadedAssets = await target.repo.readSavedProjectAssets(saved.module.id, LIBRARY_BACKUP_LIMITS.sessionProject!);
    assert.deepEqual(loadedAssets.revision?.assets, saved.revision?.assets);

    // Add an adventure project to trigger v3 backup envelope and roundtrip again
    const advStarter = createAdventureStarter(['multiple_choice']);
    await source.repo.saveAdventureSourceProject({
      name: 'Adv v3 Coexist',
      description: '',
      framework: 'vanilla',
      supported_types: ['multiple_choice'],
      installed: false,
      state_version: 1,
      source_code: advStarter.files[0].content,
      files: advStarter.files,
      entry_file: advStarter.entryFile,
    }, null);
    const v3Raw = await exportLibraryBackupJson(source.repo);
    assert.equal(JSON.parse(v3Raw).backup_version, 3);
    const v3Reviewed = await prepareLibraryBackup(v3Raw);
    assert.equal(v3Reviewed.review.version, 3);
    assert.equal(v3Reviewed.review.assetFiles, 2);
    await restoreReviewedLibraryBackup(target.repo, v3Reviewed);
    assert.equal(target.repo.getSavedSessionProject(saved.module.id)?.installed, false);
    assert.deepEqual(
      (await target.repo.readSavedProjectAssets(saved.module.id, LIBRARY_BACKUP_LIMITS.sessionProject!)).revision?.assets,
      saved.revision?.assets
    );
  } finally {
    if (prevBitmap === undefined) delete (globalThis as unknown as { createImageBitmap?: unknown }).createImageBitmap;
    else (globalThis as unknown as { createImageBitmap?: unknown }).createImageBitmap = prevBitmap;
    source.db.close();
    target.db.close();
  }
});


