import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryPersistenceBackend,OfflineSqliteDatabase } from '../persistence/sqliteDatabase';
import { StudyRepository } from '../persistence/repository';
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
