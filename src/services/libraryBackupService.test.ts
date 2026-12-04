import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryPersistenceBackend,OfflineSqliteDatabase } from '../persistence/sqliteDatabase';
import { StudyRepository } from '../persistence/repository';
import {createSessionStarter} from '../engine/runtime/sessionAuthoring';
import {SESSION_FRAMEWORKS} from '../engine/runtime/sessionFrameworkPolicy';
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

test('v1 and v2 roundtrip retain every session framework and mixed types without exposing installed session games',async()=>{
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
      assert.equal(target.repo.listGameModules().some(m=>m.game_type==='study_session'),false);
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
    // Reinstall only the exact restored revision, then validate it is still gated.
    const installed=await target.repo.setSessionSourceProjectInstalled(target.repo.getProjectAssetSaveToken(saved[0].id)!,true);
    assert.equal(installed.installed,true);
    assert.equal(target.repo.listGameModules().some(m=>m.id===installed.id),false);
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
    const asset=await addAsset(source.repo),v2=JSON.parse(await exportLibraryBackupJson(source.repo));
    v2.game_assets.find((p:{moduleId:string})=>p.moduleId===asset.module.id).moduleId=game.id;
    await assert.rejects(()=>prepareLibraryBackup(JSON.stringify(v2)),/editable Standard project/);
    assert.equal(target.repo.listSessionSourceProjects()[0].id,old.id);
  }finally{source.db.close();target.db.close();}
});
